// Konto- und Sync-Tests gegen die lokale Testumgebung (kein echtes Supabase nötig).
//
//   bash scripts/local-backend.sh            # Terminal 1: Datenbank + Emulator
//   npm run test:e2e:account                 # Terminal 2
//
// Baut die App mit .env.local.example nach dist-local/, startet `vite preview`
// auf Port 4331 und spielt zwei Geräte durch: ein „iPad“ (WebKit) und einen
// „Mac“ (Chromium) mit getrennten Speichern.
import { execSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium, webkit, devices } = require('playwright');
const API = process.env.EMU_URL ?? 'http://localhost:54321';
const PORT = 4331;
const BASE = `http://localhost:${PORT}/`;
const ANON = readFileSync(new URL('../../.env.local.example', import.meta.url), 'utf8').match(/VITE_SUPABASE_ANON_KEY=(\S+)/)[1];

try {
  const r = await fetch(`${API}/auth/v1/health`);
  if (!r.ok) throw new Error(String(r.status));
} catch {
  console.error(`Lokale Testumgebung nicht erreichbar (${API}). Zuerst: bash scripts/local-backend.sh`);
  process.exit(2);
}

if (!process.env.SKIP_BUILD) {
  execSync('npx vite build --outDir dist-local', {
    stdio: 'inherit',
    env: { ...process.env, VITE_SUPABASE_URL: API, VITE_SUPABASE_ANON_KEY: ANON },
  });
}
const server = spawn('npx', ['vite', 'preview', '--outDir', 'dist-local', '--port', String(PORT), '--strictPort', '--bypass-lock'], { stdio: 'pipe' });
const stop = () => server.kill('SIGTERM');
process.on('exit', stop);
for (let i = 0; i < 60; i++) {
  try {
    if ((await fetch(BASE)).ok) break;
  } catch {
    /* noch nicht da */
  }
  await new Promise((r) => setTimeout(r, 250));
}
try {
  await fetch(BASE);
} catch {
  console.error(`vite preview auf Port ${PORT} startet nicht.`);
  process.exit(2);
}

let failed = 0;
const results = [];
let aborted = false;
async function check(name, fn, critical = false) {
  if (aborted) {
    results.push(`  – ${name} (übersprungen)`);
    return;
  }
  const t = Date.now();
  try {
    await fn();
    results.push(`  ✓ ${name} (${Date.now() - t} ms)`);
  } catch (e) {
    failed++;
    if (critical) aborted = true;
    const at = String(e.stack ?? '').match(/account\.mjs:(\d+)/);
    results.push(`  ✗ ${name}\n      ${String(e.message ?? e).split('\n')[0]}${at ? ` (Zeile ${at[1]})` : ''}`);
    if (process.env.E2E_SHOTS) {
      for (const [i, d] of devicesOpen.entries()) await d.page.screenshot({ path: `${process.env.E2E_SHOTS}/fail-${failed}-${i}.png` }).catch(() => undefined);
    }
  }
}
const assert = (ok, msg) => {
  if (!ok) throw new Error(msg);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function lastMail(to, kind) {
  for (let i = 0; i < 40; i++) {
    const list = await (await fetch(`${API}/__dev/mail?to=${encodeURIComponent(to)}`)).json();
    const m = list.filter((x) => !kind || x.kind === kind).at(-1);
    if (m) return m;
    await sleep(150);
  }
  throw new Error(`Keine ${kind}-Mail an ${to}`);
}

async function skipIntro(page) {
  const intro = page.locator('.cine-intro');
  if (await intro.count()) {
    await page.getByRole('button', { name: 'Überspringen' }).click().catch(() => undefined);
    await intro.waitFor({ state: 'detached', timeout: 4000 }).catch(() => undefined);
  }
}

const devicesOpen = [];

async function device(type, opts) {
  const browser = await type.launch();
  const ctx = await browser.newContext({ ...opts, acceptDownloads: true });
  // Intro auf Testgeräten aus (es wird separat geprüft)
  await ctx.addInitScript(() => {
    try {
      const k = 'scriptavelle.prefs.v1';
      const p = JSON.parse(localStorage.getItem(k) ?? '{}');
      if (p.introMode !== 'off') localStorage.setItem(k, JSON.stringify({ ...p, introMode: 'off' }));
    } catch {
      /* egal */
    }
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', (e) => {
    if (/access control checks|Load failed|Failed to fetch|NetworkError/.test(e.message)) return;
    errors.push(e.message);
  });
  const d = { browser, ctx, page, errors };
  devicesOpen.push(d);
  return d;
}

const nudge = (page) => page.evaluate(() => window.dispatchEvent(new Event('focus')));
async function cloud(page, timeout = 15000) {
  await page.locator('.sync-badge[data-kind="cloud"]').first().waitFor({ timeout });
}
async function docTitle(page, text, timeout = 15000) {
  const loc = page.locator('.doc-name', { hasText: text }).first();
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    if (await loc.count()) return loc;
    await nudge(page);
    await sleep(800);
  }
  throw new Error(`Dokument „${text}“ erscheint nicht`);
}
async function writeDoc(page, text) {
  const ta = page.locator('#text');
  await ta.waitFor();
  await ta.fill(text);
  await page.locator('.sync-badge[data-save="saved"]').waitFor({ timeout: 15000 });
}

const stamp = Date.now().toString(36);
const userA = { name: 'Testnutzer', user: `anna.${stamp}`, email: `e2e-a-${stamp}@example.test`, pw: 'Geheim123' };
const userB = { user: `bert.${stamp}`, email: `e2e-b-${stamp}@example.test`, pw: 'Anders456', pw2: 'Neues789x' };
const userC = { user: `lena.${stamp}`, pw: 'Ohne-Mail-2026', pw2: 'Neu-ohne-Mail-7', email: `e2e-c-${stamp}@example.test` };

// TOTP (RFC 6238) für die Zwei-Faktor-Prüfung im Test
function totp(secret) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of secret.toUpperCase()) bits += A.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const c = Buffer.alloc(8);
  c.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = crypto.createHmac('sha1', key).update(c).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1000000).padStart(6, '0');
}
const sql = (q) => execSync(`psql -q -At -d ${process.env.EMU_DB ?? 'scriptavelle_dev'} -c ${JSON.stringify(q)}`, { encoding: 'utf8' }).trim();

async function fillRegister(p, u) {
  await p.goto(BASE + '?nointro#/konto/registrieren');
  await p.getByLabel('Benutzername').fill(u.user);
  await p.getByText('ist frei').waitFor({ timeout: 8000 });
  await p.getByLabel('Passwort', { exact: true }).fill(u.pw);
  await p.getByLabel('Passwort wiederholen').fill(u.pw);
  if (u.email || u.name) await p.locator('details[data-more] > summary').click();
  if (u.email) await p.getByLabel('E-Mail-Adresse').fill(u.email);
  if (u.name) await p.getByLabel('Anzeigename').fill(u.name);
  await p.getByLabel(/Datenschutzerklärung/).check();
  await p.getByLabel(/16 Jahre/).check();
  await p.getByRole('button', { name: 'Kostenlos registrieren' }).click();
}
async function login(p, ident, pw) {
  await p.goto(BASE + '?nointro#/konto/anmelden');
  await p.getByLabel('Benutzername oder E-Mail-Adresse').fill(ident);
  await p.getByLabel('Passwort', { exact: true }).fill(pw);
  await p.locator('form.auth-card').getByRole('button', { name: 'Anmelden', exact: true }).click();
}
async function logout(p) {
  await p.goto(BASE + '?nointro#/start');
  await p.getByRole('button', { name: /Kontomenü/ }).click();
  await p.getByRole('menuitem', { name: 'Abmelden' }).click();
  await p.waitForURL(/#\/start/);
  await p.getByRole('button', { name: 'Anmelden' }).first().waitFor();
  await sleep(1200);
}

const ipad = await device(webkit, { ...devices['iPad Pro 11 landscape'] });
const mac = await device(chromium, { viewport: { width: 1440, height: 900 } });
results.push('\nKonto & Synchronisierung (iPad = WebKit, Mac = Chromium)');

await check('Gast legt auf dem iPad ein Dokument an', async () => {
  const p = ipad.page;
  await p.goto(BASE + '?nointro#/start');
  await p.locator('[data-action="new-sheet"]').click();
  await p.waitForURL(/#\/doc\//);
  await writeDoc(p, '# Gastnotiz\n\nAuf dem iPad ohne Konto geschrieben. \\(a^2+b^2=c^2\\)');
  await p.goto(BASE + '?nointro#/start');
  await docTitle(p, 'Gastnotiz');
});

await check('Registrierung schickt Bestätigungsmail, Login vorher gesperrt', async () => {
  const p = ipad.page;
  await fillRegister(p, userA);
  await p.getByText('Fast geschafft').waitFor({ timeout: 8000 });
  await lastMail(userA.email, 'signup');
  await login(p, userA.email, userA.pw);
  await p.getByText('Bitte bestätige zuerst').waitFor({ timeout: 8000 });
  // auch per Benutzername erst nach Bestätigung
  await login(p, userA.user, userA.pw);
  await p.getByText('Bitte bestätige zuerst').waitFor({ timeout: 8000 });
}, true);

await check('Bestätigungslink meldet an und bietet Übernahme der Gastdaten an', async () => {
  const p = ipad.page;
  const m = await lastMail(userA.email, 'signup');
  await p.goto(m.link);
  await skipIntro(p);
  await p.getByRole('button', { name: 'In mein Konto übernehmen' }).click({ timeout: 15000 });
  await p.goto(BASE + '?nointro#/start');
  await p.getByRole('heading', { name: /Willkommen zurück/ }).first().waitFor();
  await cloud(p, 20000);
  await docTitle(p, 'Gastnotiz');
}, true);

await check('Begrüßung mit Namen und Avatar-Menü', async () => {
  const p = ipad.page;
  await p.getByRole('heading', { name: new RegExp(`, ${userA.name}\\.`) }).waitFor();
  await p.getByRole('button', { name: /Kontomenü/ }).click();
  await p.getByRole('menuitem', { name: 'Konto & Profil' }).waitFor();
  await p.keyboard.press('Escape');
});

await check('Mac: Anmeldung zeigt das Dokument vom iPad', async () => {
  const p = mac.page;
  await login(p, userA.email, userA.pw);
  await p.waitForURL(/#\/start/);
  const d = await docTitle(p, 'Gastnotiz');
  // Beispiel-Dokument darf nicht doppelt auftauchen
  const samples = await p.locator('.dash-docs .doc-name', { hasText: 'Beispiel' }).count();
  assert(samples <= 1, `Beispiel-Dokument ${samples}× vorhanden`);
  await d.click();
  await p.waitForURL(/#\/doc\//);
  const v = await p.locator('#text').inputValue();
  assert(v.includes('Auf dem iPad ohne Konto geschrieben'), 'Text vom iPad fehlt');
}, true);

await check('Mac bearbeitet weiter, iPad sieht die Änderung', async () => {
  await writeDoc(mac.page, '# Gastnotiz vom Mac\n\nAuf dem iPad begonnen, am Mac weitergeschrieben.');
  await cloud(mac.page);
  await ipad.page.goto(BASE + '?nointro#/start');
  await docTitle(ipad.page, 'Gastnotiz vom Mac', 20000);
});

await check('Favorit und Schreibprofil werden synchronisiert', async () => {
  const p = mac.page;
  // Schreibprofil im Editor speichern
  const name = p.getByLabel('Name des neuen Presets');
  if (!(await name.isVisible())) {
    const sum = p.locator('summary', { hasText: /Stil|Handschrift/ }).first();
    if (await sum.count()) await sum.click();
  }
  await name.fill('E2E-Profil');
  await name.press('Enter');
  await p.goto(BASE + '?nointro#/start');
  await p.getByRole('button', { name: 'Zu Favoriten hinzufügen' }).first().click();
  await sleep(4500); // Einstellungen werden gesammelt übertragen
  await cloud(p, 15000);
  const ip = ipad.page;
  const until = Date.now() + 20000;
  while (Date.now() < until) {
    await nudge(ip);
    await sleep(1000);
    if ((await ip.getByRole('button', { name: 'E2E-Profil' }).count()) && (await ip.locator('.icon-btn.heart.on').count())) return;
  }
  throw new Error('Profil oder Favorit kommt auf dem iPad nicht an');
});

await check('Gleichzeitig: iPad entfernt Favorit, Mac ändert Einstellungen – Favorit bleibt entfernt', async () => {
  const ip = ipad.page;
  const p = mac.page;
  await ip.goto(BASE + '?nointro#/start');
  await ip.locator('.icon-btn.heart.on').first().waitFor({ timeout: 10000 });
  // beide ändern ihre Einstellungen, bevor das jeweils andere Gerät abgleicht
  await p.goto(BASE + '?nointro#/einstellungen');
  await ip.locator('.icon-btn.heart.on').first().click();
  await p.getByRole('radio', { name: /Dunkel/ }).or(p.getByRole('button', { name: /Dunkel/ })).first().click();
  await sleep(6000);
  const until = Date.now() + 25000;
  while (Date.now() < until) {
    await nudge(ip);
    await nudge(p);
    await sleep(1200);
    const favs = await p.evaluate(() => JSON.parse(localStorage.getItem('scriptavelle.prefs.v1') || '{}').favoriteFonts ?? []);
    const favsIpad = await ip.evaluate(() => JSON.parse(localStorage.getItem('scriptavelle.prefs.v1') || '{}').favoriteFonts ?? []);
    const themeIpad = await ip.evaluate(() => JSON.parse(localStorage.getItem('scriptavelle.prefs.v1') || '{}').theme);
    if (favs.length === 0 && favsIpad.length === 0 && themeIpad === 'dark') return;
  }
  const favs = await p.evaluate(() => JSON.parse(localStorage.getItem('scriptavelle.prefs.v1') || '{}').favoriteFonts ?? []);
  throw new Error(`Favoriten auf dem Mac nach Abgleich: ${JSON.stringify(favs)}`);
});

await check('Offline bearbeiten, beim Wiederverbinden hochladen', async () => {
  const p = ipad.page;
  await ipad.ctx.setOffline(true);
  await p.evaluate(() => window.dispatchEvent(new Event('offline')));
  await (await docTitle(p, 'Gastnotiz vom Mac')).click();
  await p.waitForURL(/#\/doc\//);
  await writeDoc(p, '# Gastnotiz offline\n\nIm Zug ohne Netz geschrieben.');
  await p.locator('.sync-badge[data-kind="offline"]').waitFor({ timeout: 8000 });
  await ipad.ctx.setOffline(false);
  await p.evaluate(() => window.dispatchEvent(new Event('online')));
  await cloud(p, 20000);
  await mac.page.goto(BASE + '?nointro#/start');
  await docTitle(mac.page, 'Gastnotiz offline', 20000);
});

await check('Gleichzeitige Änderung: nichts geht verloren (Konfliktkopie)', async () => {
  const ip = ipad.page;
  const mp = mac.page;
  await ipad.ctx.setOffline(true);
  await ip.evaluate(() => window.dispatchEvent(new Event('offline')));
  await writeDoc(ip, '# Gastnotiz iPad-Fassung\n\nÄnderung auf dem iPad.');
  await (await docTitle(mp, 'Gastnotiz offline')).click();
  await mp.waitForURL(/#\/doc\//);
  await writeDoc(mp, '# Gastnotiz Mac-Fassung\n\nÄnderung am Mac.');
  await cloud(mp);
  await ipad.ctx.setOffline(false);
  await ip.evaluate(() => window.dispatchEvent(new Event('online')));
  await sleep(3000);
  await ip.goto(BASE + '?nointro#/start');
  await docTitle(ip, 'Mac-Fassung', 20000);
  await docTitle(ip, 'Konflikt', 20000);
});

const other = await device(chromium, { viewport: { width: 1280, height: 860 } });
await check('Zweites Konto sieht keine fremden Dokumente', async () => {
  const r = await fetch(`${API}/auth/v1/signup`, { method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json' }, body: JSON.stringify({ email: userB.email, password: userB.pw }) });
  assert(r.ok, `Signup ${r.status}`);
  const m = await lastMail(userB.email, 'signup');
  await fetch(m.link, { redirect: 'manual' });
  const p = other.page;
  await login(p, userB.email, userB.pw);
  await p.waitForURL(/#\/start/);
  await cloud(p, 15000);
  assert((await p.locator('.doc-name', { hasText: 'Gastnotiz' }).count()) === 0, 'Fremdes Dokument sichtbar');
});

await check('Abmelden, Passwort vergessen, mit neuem Passwort anmelden', async () => {
  const p = other.page;
  await p.getByRole('button', { name: /Kontomenü/ }).click();
  await p.getByRole('menuitem', { name: 'Abmelden' }).click();
  await p.waitForURL(/#\/start/);
  await p.getByRole('button', { name: 'Anmelden' }).first().waitFor();
  await sleep(1500); // lokale Kontodaten werden noch entfernt
  await p.goto(BASE + '?nointro#/konto/passwort-vergessen');
  await p.getByRole('tab', { name: 'Per E-Mail' }).click();
  await p.getByLabel('E-Mail-Adresse').fill(userB.email);
  await p.getByRole('button', { name: 'Link senden' }).click();
  await p.getByText('Falls ein Konto').waitFor();
  const m = await lastMail(userB.email, 'recovery');
  await p.goto(m.link);
  await skipIntro(p);
  await p.getByRole('heading', { name: 'Neues Passwort festlegen' }).waitFor({ timeout: 15000 });
  await p.getByLabel('Neues Passwort', { exact: true }).fill(userB.pw2);
  await p.getByLabel('Neues Passwort wiederholen').fill(userB.pw2);
  await p.getByRole('button', { name: 'Passwort speichern' }).first().click();
  await p.getByText('Neues Passwort gespeichert').waitFor();
  await logout(p);
  await login(p, userB.email, userB.pw);
  await p.getByText('stimmt nicht').waitFor();
  await p.getByLabel('Passwort', { exact: true }).fill(userB.pw2);
  await p.getByRole('button', { name: 'Anmelden', exact: true }).click();
  await p.waitForURL(/#\/start/);
});

await check('Profilbild hochladen', async () => {
  const p = other.page;
  await p.goto(BASE + '?nointro#/konto/profil');
  // 64×64-PNG im Browser erzeugen
  const png = await p.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#1f2d78';
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#fff';
    g.fillRect(16, 16, 32, 32);
    return c.toDataURL('image/png').split(',')[1];
  });
  await p.locator('.avatar-editor input[type=file]').setInputFiles({ name: 'avatar.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await p.getByText('Profilbild gespeichert').waitFor({ timeout: 10000 });
  assert((await p.locator('img.avatar').count()) > 0, 'Avatar-Bild fehlt');
});

await check('Kontodaten exportieren und Konto löschen', async () => {
  const p = other.page;
  await p.goto(BASE + '?nointro#/konto/profil');
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.getByRole('button', { name: 'Daten exportieren (JSON)' }).click()]);
  const { readFileSync } = await import('node:fs');
  const data = JSON.parse(readFileSync(await dl.path(), 'utf8'));
  for (const k of ['account', 'profile', 'settings', 'folders', 'documents', 'document_versions', 'handwritings']) assert(k in data, `Export ohne „${k}“`);
  assert(data.profile?.avatar_path, 'Export ohne Profilbild-Verweis');
  await p.getByRole('button', { name: 'Konto löschen …' }).click();
  const dlg = p.getByRole('dialog');
  const final = dlg.getByRole('button', { name: 'Endgültig löschen' });
  assert(await final.isDisabled(), 'Löschen ohne Bestätigung möglich');
  await dlg.getByLabel('Tippe LÖSCHEN zur Bestätigung').fill('löschen');
  await final.click();
  await p.waitForURL(/#\/start/, { timeout: 15000 });
  await p.getByRole('button', { name: 'Anmelden' }).first().waitFor();
  // Anmeldung mit dem gelöschten Konto schlägt fehl
  const r = await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json' }, body: JSON.stringify({ email: userB.email, password: userB.pw2 }) });
  assert(!r.ok, `Gelöschtes Konto kann sich noch anmelden (${r.status})`);
});

// ---------- Konto ohne E-Mail-Adresse ----------
const third = await device(webkit, { ...devices['iPad Pro 11'] });
results.push('\nKonto ohne E-Mail-Adresse (iPad hochkant = WebKit)');

async function confirmCode(p) {
  const dlg = p.getByRole('dialog', { name: 'Dein Wiederherstellungscode' });
  await dlg.waitFor({ timeout: 15000 });
  const code = (await dlg.locator('.recovery-code').innerText()).trim();
  assert(/^[0-9A-Z]{5}(-[0-9A-Z]{5}){3}$/.test(code), `Codeformat: ${code}`);
  const weiter = dlg.getByRole('button', { name: 'Weiter' });
  assert(await weiter.isDisabled(), '„Weiter“ ohne Bestätigung möglich');
  await dlg.getByLabel('Ich habe den Code sicher aufbewahrt.').check();
  await weiter.click();
  await dlg.waitFor({ state: 'detached' });
  return code;
}
async function closeClaim(p, wait = 0) {
  const keep = p.getByRole('button', { name: 'Nur auf diesem Gerät lassen' });
  if (wait) await keep.waitFor({ timeout: wait }).catch(() => undefined);
  if (await keep.isVisible().catch(() => false)) await keep.click();
}

await check('Registrierung auf dem iPad hochkant: Seite scrollt bis zum Absenden-Knopf', async () => {
  const p = third.page;
  await p.goto(BASE + '?nointro#/konto/registrieren');
  await p.getByLabel('Benutzername').waitFor();
  const r = await p.evaluate(() => {
    const a = document.querySelector('.auth-page');
    const before = a.scrollHeight > a.clientHeight && /(auto|scroll)/.test(getComputedStyle(a).overflowY);
    a.scrollTop = a.scrollHeight;
    const btn = [...document.querySelectorAll('button')].find((b) => /Kostenlos registrieren/.test(b.textContent));
    const br = btn.getBoundingClientRect();
    return { before, visible: br.top >= 0 && br.bottom <= innerHeight };
  });
  assert(r.before && r.visible, `Anmeldeseite nicht scrollbar: ${JSON.stringify(r)}`);
});

await check('Registrierung nur mit Benutzername, Wiederherstellungscode wird gezeigt', async () => {
  const p = third.page;
  await fillRegister(p, { user: userC.user, pw: userC.pw });
  userC.code = await confirmCode(p);
  await p.getByRole('heading', { name: 'Anmeldung und Sicherheit' }).waitFor();
  // keine Ersatz-E-Mail-Adresse, kein E-Mail-Konto, Passwort nur als bcrypt-Hash
  const row = sql(`select coalesce(a.auth_user_id::text,'-') || '|' || left(c.password_hash, 4) || '|' || (select count(*) from auth.users u where u.email is not null and u.id in (select auth_user_id from private.auth_links l where l.account_id = a.id)) from public.accounts a join private.credentials c on c.account_id = a.id where a.username = '${userC.user}'`);
  assert(row === '-|$2a$|0', `Kontodaten unerwartet: ${row}`);
}, true);

await check('Profilring auf der öffentlichen Startseite ist rund (angemeldet)', async () => {
  const p = third.page;
  await p.goto(BASE + '?nointro#/willkommen');
  const btn = p.locator('.land-top .account-btn.signed-in');
  await btn.waitFor({ timeout: 15000 });
  const r = await btn.evaluate((b) => {
    const q = b.getBoundingClientRect();
    const hit = [[-21, 0], [21, 0], [0, -21], [0, 21]].every(([dx, dy]) => b.contains(document.elementFromPoint(q.x + q.width / 2 + dx, q.y + q.height / 2 + dy)));
    return { w: q.width, h: q.height, radius: getComputedStyle(b).borderRadius, hit };
  });
  assert(Math.abs(r.w - r.h) <= 1 && r.w >= 30, `Profilring nicht rund: ${JSON.stringify(r)}`);
  assert(r.radius === '50%', `Radius: ${r.radius}`);
  assert(r.hit, 'Tippfläche kleiner als 44 × 44');
  await btn.click();
  await p.locator('.account-pop[role=menu]').waitFor({ timeout: 3000 });
  await p.keyboard.press('Escape');
});

await check('Benutzername bereits vergeben wird sofort angezeigt', async () => {
  const p = other.page;
  await p.goto(BASE + '?nointro#/konto/registrieren');
  await p.getByLabel('Benutzername').fill(userC.user.toUpperCase());
  await p.getByText('bereits vergeben').waitFor({ timeout: 8000 });
});

await check('Dokument ohne E-Mail-Konto wird in die Cloud synchronisiert', async () => {
  const p = third.page;
  await p.goto(BASE + '?nointro#/start');
  await closeClaim(p);
  await p.locator('[data-action="new-sheet"]').click();
  await p.waitForURL(/#\/doc\//);
  await writeDoc(p, '# Ohne-Mail-Notiz\n\nKonto nur mit Benutzername.');
  await cloud(p, 20000);
}, true);

await check('Anmeldung per Benutzername auf einem anderen Gerät', async () => {
  const p = other.page;
  await login(p, userC.user.toUpperCase(), userC.pw);
  await p.waitForURL(/#\/start/);
  await closeClaim(p);
  await docTitle(p, 'Ohne-Mail-Notiz', 20000);
}, true);

await check('Kein Zugang zur Verwaltung für normale Konten', async () => {
  const p = other.page;
  await p.goto(BASE + '?nointro#/admin');
  await p.getByRole('heading', { name: 'Kein Zugang' }).waitFor();
});

await check('Angemeldete Geräte: andere Geräte abmelden', async () => {
  const p = other.page;
  await p.goto(BASE + '?nointro#/konto/profil');
  await p.getByRole('heading', { name: 'Angemeldete Geräte' }).waitFor();
  await p.locator('.session-list li').nth(1).waitFor({ timeout: 8000 });
  await p.getByRole('button', { name: 'Alle anderen Geräte abmelden' }).click();
  await p.getByText('Alle anderen Geräte wurden abgemeldet').waitFor();
  const t = third.page;
  await t.goto(BASE + '?nointro#/start');
  await t.reload();
  await t.getByRole('button', { name: 'Anmelden' }).first().waitFor({ timeout: 15000 });
});

await check('Passwort vergessen: neues Passwort mit Wiederherstellungscode', async () => {
  const p = third.page;
  await p.goto(BASE + '?nointro#/konto/passwort-vergessen');
  await p.getByLabel('Benutzername').fill(userC.user);
  await p.getByLabel('Wiederherstellungscode').fill('AAAAA-BBBBB-CCCCC-DDDDD');
  await p.getByLabel('Neues Passwort', { exact: true }).fill(userC.pw2);
  await p.getByLabel('Neues Passwort wiederholen').fill(userC.pw2);
  await p.getByRole('button', { name: 'Neues Passwort festlegen' }).click();
  await p.getByText('Wiederherstellungscode stimmt nicht').waitFor();
  await p.getByLabel('Wiederherstellungscode').fill(userC.code.toLowerCase().replace(/-/g, ' '));
  await p.getByRole('button', { name: 'Neues Passwort festlegen' }).click();
  const next = await confirmCode(p);
  assert(next !== userC.code, 'Neuer Code erwartet');
  userC.code = next;
  // anderes Gerät wurde abgemeldet, altes Passwort gilt nicht mehr
  await other.page.reload();
  await other.page.getByRole('button', { name: 'Anmelden' }).first().waitFor({ timeout: 15000 });
  await login(other.page, userC.user, userC.pw);
  await other.page.getByText('Benutzername oder Passwort stimmt nicht').waitFor();
}, true);

await check('E-Mail-Adresse nachträglich hinzufügen und damit anmelden', async () => {
  const p = third.page;
  await p.goto(BASE + '?nointro#/konto/profil');
  await p.getByRole('heading', { name: 'E-Mail-Adresse hinzufügen (optional)' }).waitFor();
  await p.getByLabel('E-Mail-Adresse', { exact: true }).fill(userC.email);
  await p.getByLabel('Dein Passwort zur Bestätigung').fill(userC.pw2);
  await p.getByRole('button', { name: 'Bestätigungslink senden' }).click();
  await p.getByText('Fast geschafft').waitFor();
  const m = await lastMail(userC.email, 'email_change');
  await p.goto(m.link);
  await skipIntro(p);
  // WebKit unter Linux bricht ein Neuladen direkt nach der Auth-Rückleitung gelegentlich intern ab: einmal wiederholen
  await sleep(500);
  for (let i = 0; ; i++) {
    try {
      await p.goto(BASE + '?nointro#/konto/profil', { waitUntil: 'domcontentloaded' });
      await p.reload({ waitUntil: 'domcontentloaded' });
      break;
    } catch (e) {
      if (i) throw e;
      await sleep(1000);
    }
  }
  await p.getByRole('heading', { name: 'E-Mail-Adresse ändern' }).waitFor({ timeout: 15000 });
  const row = sql(`select left(c.password_hash, 1) is null and a.auth_user_id is not null from public.accounts a join private.credentials c on c.account_id = a.id where a.username = '${userC.user}'`);
  assert(row === 't', 'Passwort nicht auf die E-Mail-Identität übertragen');
  await login(other.page, userC.email, userC.pw2);
  await other.page.waitForURL(/#\/start/);
  await logout(third.page);
  await login(third.page, userC.user, userC.pw2); // Benutzername funktioniert weiterhin
  await third.page.waitForURL(/#\/start/);
}, true);

// ---------- Verwaltung ----------
results.push('\nVerwaltung (Owner mit Zwei-Faktor, Mac = Chromium)');

await check('Owner ohne Zwei-Faktor sieht nur die Checkliste', async () => {
  sql(`update public.accounts set role = 'owner' where username = '${userA.user}'`);
  const p = mac.page;
  await p.goto(BASE + '?nointro#/admin');
  await p.reload();
  await p.getByRole('heading', { name: 'Zusätzliche Bestätigung nötig' }).waitFor({ timeout: 15000 });
  // Server lehnt Verwaltungsfunktionen ohne aal2 ab
  const denied = await p.evaluate(async () => {
    const raw = localStorage.getItem('scriptavelle.auth') ?? sessionStorage.getItem('scriptavelle.auth');
    return raw ? JSON.parse(raw).access_token : null;
  });
  const r = await fetch(`${API}/rest/v1/rpc/admin_stats`, { method: 'POST', headers: { apikey: ANON, authorization: `Bearer ${denied}`, 'content-type': 'application/json' }, body: '{}' });
  assert(!r.ok, `admin_stats ohne 2FA erlaubt (${r.status})`);
}, true);

await check('Zwei-Faktor einrichten öffnet die Verwaltung', async () => {
  const p = mac.page;
  await p.goto(BASE + '?nointro#/konto/profil');
  await p.getByRole('heading', { name: 'Zwei-Faktor-Bestätigung' }).waitFor();
  await p.getByRole('button', { name: 'Einrichten' }).click();
  const secret = (await p.locator('.mfa-secret').innerText()).trim();
  await p.getByLabel('Sechsstelliger Code').fill('000000');
  await p.getByRole('button', { name: 'Bestätigen' }).click();
  await p.getByText('Der Code stimmt nicht').waitFor();
  await p.getByLabel('Sechsstelliger Code').fill(totp(secret));
  await p.getByRole('button', { name: 'Bestätigen' }).click();
  await p.getByText('Zwei-Faktor-Bestätigung ist eingerichtet').waitFor();
  mac.secret = secret;
  await p.goto(BASE + '?nointro#/admin');
  await p.getByRole('heading', { name: 'Verwaltung' }).waitFor({ timeout: 15000 });
  await p.getByRole('heading', { name: 'Kennzahlen' }).waitFor();
  await p.getByRole('heading', { name: 'Systemstatus' }).waitFor();
}, true);

await check('Benutzer sperren meldet alle Geräte ab, Entsperren gibt frei', async () => {
  const p = mac.page;
  await p.getByRole('tab', { name: 'Benutzer' }).click();
  await p.getByLabel(/Suchen/).fill(userC.user);
  const row = p.locator('.user-list li', { hasText: userC.user });
  await row.waitFor({ timeout: 8000 });
  await row.getByRole('button', { name: 'Sperren …' }).click();
  const dlg = p.getByRole('dialog', { name: `${userC.user} sperren` });
  await dlg.getByLabel(/Grund/).fill('E2E-Test');
  await dlg.getByRole('button', { name: 'Sperren', exact: true }).click();
  await p.getByText(`${userC.user} gesperrt.`).waitFor();
  const t = third.page;
  await t.reload();
  await t.getByText('Diese Sitzung wurde beendet').waitFor({ timeout: 15000 });
  assert((await t.getByRole('button', { name: /Kontomenü/ }).count()) === 0, 'Gesperrtes Konto noch angemeldet');
  await login(t, userC.user, userC.pw2);
  await t.getByText(/gesperrt bis .*Grund: E2E-Test/).waitFor();
  await row.getByRole('button', { name: 'Entsperren' }).click();
  await p.getByText('Sperre aufgehoben.').waitFor();
  await login(t, userC.user, userC.pw2);
  await t.waitForURL(/#\/start/);
}, true);

await check('Audit-Protokoll enthält die Aktionen', async () => {
  const p = mac.page;
  await p.getByRole('tab', { name: 'Protokoll' }).click();
  await p.getByRole('heading', { name: 'Audit-Protokoll' }).waitFor();
  await p.locator('.audit-table').getByText('Konto gesperrt').first().waitFor({ timeout: 8000 });
  await p.locator('.audit-table').getByText('Sperre aufgehoben').first().waitFor();
});

await check('Neue Anmeldung des Owners fragt den zweiten Faktor ab', async () => {
  const p = mac.page;
  await logout(p);
  await login(p, userA.user, userA.pw); // Benutzername → nur normale Rechte
  await p.waitForURL(/#\/start/);
  await p.goto(BASE + '?nointro#/admin');
  await p.getByRole('heading', { name: 'Zusätzliche Bestätigung nötig' }).waitFor({ timeout: 15000 });
  await logout(p);
  await login(p, userA.email, userA.pw);
  await p.getByLabel('Bestätigungscode').fill(totp(mac.secret));
  await p.getByRole('button', { name: 'Bestätigen' }).click();
  await p.waitForURL(/#\/start/);
  await p.goto(BASE + '?nointro#/admin');
  await p.getByRole('heading', { name: 'Kennzahlen' }).waitFor({ timeout: 15000 });
}, true);

await check('Abmelden entfernt Kontodaten vom geteilten Gerät', async () => {
  const p = mac.page;
  await p.goto(BASE + '?nointro#/start');
  await p.getByRole('button', { name: /Kontomenü/ }).click();
  await p.getByRole('menuitem', { name: 'Abmelden' }).click();
  await p.waitForURL(/#\/start/);
  await sleep(500);
  assert((await p.locator('.doc-name', { hasText: 'Gastnotiz' }).count()) === 0, 'Kontodokumente nach Abmelden noch sichtbar');
});

// ---------- 2.1: Kontextwechsel, Auswahl beim Übernehmen, geteiltes Schul-iPad ----------
const school = await device(webkit, { ...devices['iPad Pro 11'] });
results.push('\nKontextwechsel und geteiltes Schul-iPad (iPad hochkant = WebKit)');
const userD = { user: `dora.${stamp}`, pw: 'Schule2026x' };
const userE = { user: `emil.${stamp}`, pw: 'Schule2026y' };
let schoolDoc = '';

await check('Registrierungsformular: Benutzername und Passwort zuerst, Optionales aufklappbar, nichts vorausgewählt', async () => {
  const p = school.page;
  await p.goto(BASE + '?nointro#/konto/registrieren');
  await p.getByLabel('Benutzername').waitFor();
  assert(!(await p.getByLabel('E-Mail-Adresse').isVisible()), 'E-Mail-Feld ist sofort sichtbar');
  const ac = await p.evaluate(() => [...document.querySelectorAll('form.auth-card input')].map((i) => `${i.name || '-'}:${i.autocomplete || '-'}`).join(' '));
  for (const want of ['username:username', 'new-password:new-password', 'confirm-password:new-password']) assert(ac.includes(want), `Autofill fehlt: ${want} (${ac})`);
  assert(!(await p.getByLabel(/Datenschutzerklärung/).isChecked()) && !(await p.getByLabel(/16 Jahre/).isChecked()), 'Erklärung vorausgewählt');
  await p.locator('details[data-more] > summary').click();
  await p.getByLabel('E-Mail-Adresse').waitFor();
  await p.getByText('jederzeit unter „Mein Konto“').waitFor();
});

await check('Aus dem Editor zur Registrierung und zurück: Entwurf bleibt, Ziel bleibt', async () => {
  const p = school.page;
  await p.goto(BASE + '?nointro#/start');
  await p.locator('[data-action="new-sheet"]').click();
  await p.waitForURL(/#\/doc\//);
  schoolDoc = p.url().split('#/doc/')[1];
  await writeDoc(p, '# Referat Photosynthese\n\nEntwurf vor der Registrierung.');
  await p.locator('.topbar .account-guest').click();
  await p.waitForURL(/#\/konto\/anmelden/);
  await p.getByText('„Referat Photosynthese“ ist auf diesem Gerät gespeichert').waitFor();
  await p.getByRole('link', { name: 'Kostenlos registrieren' }).click();
  await p.waitForURL(/#\/konto\/registrieren/);
  await p.getByText('„Referat Photosynthese“ ist auf diesem Gerät gespeichert').waitFor();
  await p.locator('[data-action="auth-cancel"]').click();
  await p.waitForURL(new RegExp(`#/doc/${schoolDoc}`));
  assert((await p.locator('#text').inputValue()).includes('Entwurf vor der Registrierung.'), 'Entwurf verloren');
});

await check('Fehlgeschlagene Registrierung und falsches Passwort: lokales Dokument bleibt', async () => {
  const p = school.page;
  await p.locator('.topbar .account-guest').click();
  await p.getByRole('link', { name: 'Kostenlos registrieren' }).click();
  await p.getByLabel('Benutzername').fill(userC.user);
  await p.getByText('bereits vergeben').waitFor({ timeout: 8000 });
  await p.getByLabel('Passwort', { exact: true }).fill('Langgenug12');
  await p.getByLabel('Passwort wiederholen').fill('Langgenug13');
  await p.getByRole('button', { name: 'Kostenlos registrieren' }).click();
  await p.locator('.form-msg.error').getByText('verfügbaren Benutzernamen').waitFor();
  await login(p, userC.user, 'FalschesPasswort1');
  await p.locator('.form-msg.error, [role="alert"]').first().waitFor({ timeout: 8000 });
  assert(/#\/konto\/anmelden/.test(p.url()), 'Falsches Passwort hat weitergeleitet');
  await p.goto(BASE + '?nointro#/start');
  await docTitle(p, 'Referat Photosynthese');
});

await check('Registrierung aus dem Editor: nach dem Code zurück ins Dokument', async () => {
  const p = school.page;
  await p.goto(BASE + `?nointro#/doc/${schoolDoc}`);
  await p.locator('#text').waitFor();
  // zweites Gastdokument und ein Favorit für die Auswahl beim Übernehmen
  await p.evaluate(() => {
    const k = 'scriptavelle.prefs.v1';
    const v = JSON.parse(localStorage.getItem(k) ?? '{}');
    localStorage.setItem(k, JSON.stringify({ ...v, favoriteFonts: ['gast-favorit'], updatedAt: Date.now() }));
  });
  await p.goto(BASE + '?nointro#/start');
  await p.reload();
  await p.locator('[data-action="new-sheet"]').click();
  await p.waitForURL(/#\/doc\//);
  await writeDoc(p, '# Privater Einkaufszettel\n\nBleibt auf dem Gerät.');
  await p.goto(BASE + `?nointro#/doc/${schoolDoc}`);
  await p.locator('#text').waitFor();
  await p.locator('.topbar .account-guest').click();
  await p.getByRole('link', { name: 'Kostenlos registrieren' }).click();
  await p.getByLabel('Benutzername').fill(userD.user);
  await p.getByText('ist frei').waitFor({ timeout: 8000 });
  await p.getByLabel('Passwort', { exact: true }).fill(userD.pw);
  await p.getByLabel('Passwort wiederholen').fill(userD.pw);
  await p.getByLabel(/Datenschutzerklärung/).check();
  await p.getByLabel(/16 Jahre/).check();
  await p.getByRole('button', { name: 'Kostenlos registrieren' }).click();
  await confirmCode(p);
  await p.waitForURL(new RegExp(`#/doc/${schoolDoc}`), { timeout: 15000 });
  assert(!p.url().includes('code') && !p.url().includes('password'), 'Geheimnis in der Adresse');
}, true);

await check('Übernahme zeigt den Umfang und überträgt nur die Auswahl', async () => {
  const p = school.page;
  const dlg = p.getByRole('dialog', { name: /Inhalte von diesem Gerät/ });
  await dlg.waitFor({ timeout: 15000 });
  await dlg.getByText('Referat Photosynthese').waitFor();
  await dlg.getByText('Privater Einkaufszettel').waitFor();
  await dlg.getByText('Favoriten, Schreibprofile und Papiervorlagen').waitFor();
  await dlg.getByLabel(/Privater Einkaufszettel/).uncheck();
  await dlg.getByRole('button', { name: 'In mein Konto übernehmen' }).click();
  await dlg.waitFor({ state: 'detached' });
  await cloud(p, 20000);
  const rows = sql(`select string_agg(d.title, '|' order by d.title) from public.documents d join public.accounts a on a.auth_user_id = d.user_id or a.id = d.user_id where a.username = '${userD.user}' and not d.purged`);
  assert(rows.includes('Referat Photosynthese') && !rows.includes('Einkaufszettel'), `Cloud enthält: ${rows}`);
}, true);

await check('Erneute Anmeldung legt keine Duplikate an', async () => {
  const p = school.page;
  await logout(p);
  await login(p, userD.user, userD.pw);
  await p.waitForURL(/#\/start/);
  await cloud(p, 20000);
  await closeClaim(p);
  await p.goto(BASE + '?nointro#/start/dokumente');
  await docTitle(p, 'Referat Photosynthese');
  await sleep(800);
  const names = await p.locator('.doc-name').allTextContents();
  assert(names.filter((x) => x.includes('Referat Photosynthese')).length === 1, `Dokument doppelt: ${names.join(' | ')}`);
  const n = sql(`select count(*) from public.documents d join public.accounts a on a.auth_user_id = d.user_id or a.id = d.user_id where a.username = '${userD.user}' and not d.purged`);
  assert(n === '1', `Cloud-Dokumente: ${n}`);
});

await check('Speicherstatus ehrlich: offline, dann „Synchronisiert“', async () => {
  const p = school.page;
  await p.goto(BASE + `?nointro#/doc/${schoolDoc}`);
  await p.locator('#text').waitFor();
  await school.ctx.setOffline(true);
  await p.locator('#text').fill('# Referat Photosynthese\n\nOffline ergänzt.');
  const badge = p.locator('.sync-badge[data-kind="offline"]');
  await badge.waitFor({ timeout: 10000 });
  const t = await badge.getAttribute('title');
  assert(/Du bist offline\. Deine Änderungen sind auf diesem Gerät gespeichert/.test(t ?? ''), `Offline-Text: ${t}`);
  await school.ctx.setOffline(false);
  await p.locator('.sync-badge[data-kind="cloud"]').waitFor({ timeout: 20000 });
  assert(((await p.locator('.sync-badge').first().textContent()) ?? '').includes('Synchronisiert'), 'Statustext');
});

await check('Geteiltes iPad: nach Abmelden und Kontowechsel keine fremden Titel oder Profile', async () => {
  const p = school.page;
  // Favorit des Kontos anlegen
  await p.evaluate(() => {
    const k = 'scriptavelle.prefs.v1';
    const v = JSON.parse(localStorage.getItem(k) ?? '{}');
    localStorage.setItem(k, JSON.stringify({ ...v, favoriteFonts: [...(v.favoriteFonts ?? []), 'dora-favorit'], handPresets: [{ id: 'p-dora', name: 'Doras Profil', values: {}, createdAt: 1 }], updatedAt: Date.now() }));
  });
  await p.reload();
  await p.locator('.sync-badge[data-kind="cloud"]').first().waitFor({ timeout: 20000 }).catch(async (e) => {
    const b = p.locator('.sync-badge').first();
    throw new Error(`${e.message.split('\n')[0]} – Status: ${await b.getAttribute('data-kind').catch(() => '?')} / ${await b.getAttribute('title').catch(() => '?')} / ${p.url()}`);
  });
  await logout(p);
  const prefs = await p.evaluate(() => JSON.parse(localStorage.getItem('scriptavelle.prefs.v1') ?? '{}'));
  assert(!JSON.stringify(prefs).includes('dora-favorit') && !JSON.stringify(prefs).includes('Doras Profil'), `Kontoprofile nach Abmelden sichtbar: ${JSON.stringify(prefs.favoriteFonts)}`);
  assert((await p.locator('.doc-name', { hasText: 'Referat Photosynthese' }).count()) === 0, 'Kontodokument nach Abmelden sichtbar');
  // nicht übernommene Gastdaten bleiben dem Gast
  await docTitle(p, 'Privater Einkaufszettel');
  // anderes Konto auf demselben Gerät
  await fillRegister(p, { user: userE.user, pw: userE.pw });
  await confirmCode(p);
  await p.goto(BASE + '?nointro#/start');
  await closeClaim(p, 5000);
  await cloud(p, 20000);
  const prefsE = await p.evaluate(() => JSON.parse(localStorage.getItem('scriptavelle.prefs.v1') ?? '{}'));
  assert(!JSON.stringify(prefsE).includes('dora-favorit'), 'Profil des vorherigen Kontos sichtbar');
  assert((await p.locator('.doc-name', { hasText: 'Referat Photosynthese' }).count()) === 0, 'Fremdes Dokument sichtbar');
  const n = sql(`select count(*) from public.documents d join public.accounts a on a.auth_user_id = d.user_id or a.id = d.user_id where a.username = '${userE.user}'`);
  assert(n === '0', `Fremde Daten im neuen Konto: ${n}`);
  // und Doras Favoriten sind in ihrem Konto erhalten
  const fav = sql(`select s.prefs->>'favoriteFonts' from public.user_settings s join public.accounts a on a.auth_user_id = s.user_id or a.id = s.user_id where a.username = '${userD.user}'`);
  assert(fav.includes('dora-favorit') && fav.includes('gast-favorit'), `Kontoeinstellungen: ${fav}`);
});

await check('keine unbehandelten Fehler', async () => {
  const all = [...ipad.errors, ...mac.errors, ...other.errors, ...third.errors, ...school.errors];
  assert(all.length === 0, all.join(' | '));
});

for (const d of [ipad, mac, other, third, school]) await d.browser.close();
console.log(results.join('\n'));
console.log(failed ? `\n${failed} Prüfung(en) fehlgeschlagen.` : '\nAlle Konto-Prüfungen bestanden.');
stop();
process.exit(failed ? 1 : 0);
