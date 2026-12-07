// Konto- und Sync-Tests gegen die lokale Testumgebung (kein echtes Supabase nötig).
//
//   bash scripts/local-backend.sh            # Terminal 1: Datenbank + Emulator
//   npm run test:e2e:account                 # Terminal 2
//
// Baut die App mit .env.local.example nach dist-local/, startet `vite preview`
// auf Port 4331 und spielt zwei Geräte durch: ein „iPad“ (WebKit) und einen
// „Mac“ (Chromium) mit getrennten Speichern.
import { execSync, spawn } from 'node:child_process';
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
    results.push(`  ✗ ${name}\n      ${String(e.message ?? e).split('\n')[0]}`);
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
  await page.locator('.sync-badge[data-save="saved"]').waitFor({ timeout: 8000 });
}

const stamp = Date.now().toString(36);
const userA = { name: 'Testnutzer', email: `e2e-a-${stamp}@example.test`, pw: 'Geheim123' };
const userB = { email: `e2e-b-${stamp}@example.test`, pw: 'Anders456', pw2: 'Neues789x' };

const ipad = await device(webkit, { ...devices['iPad Pro 11 landscape'] });
const mac = await device(chromium, { viewport: { width: 1440, height: 900 } });
results.push('\nKonto & Synchronisierung (iPad = WebKit, Mac = Chromium)');

await check('Gast legt auf dem iPad ein Dokument an', async () => {
  const p = ipad.page;
  await p.goto(BASE + '?nointro#/start');
  await p.locator('[data-starter="blank"]').click();
  await p.waitForURL(/#\/doc\//);
  await writeDoc(p, '# Gastnotiz\n\nAuf dem iPad ohne Konto geschrieben. \\(a^2+b^2=c^2\\)');
  await p.goto(BASE + '?nointro#/start');
  await docTitle(p, 'Gastnotiz');
});

await check('Registrierung schickt Bestätigungsmail, Login vorher gesperrt', async () => {
  const p = ipad.page;
  await p.goto(BASE + '?nointro#/konto/registrieren');
  await p.getByLabel('Anzeigename').fill(userA.name);
  await p.getByLabel('E-Mail-Adresse').fill(userA.email);
  await p.getByLabel('Passwort', { exact: true }).fill(userA.pw);
  await p.getByLabel(/Datenschutzerklärung/).check();
  await p.getByLabel(/16 Jahre/).check();
  await p.getByRole('button', { name: 'Kostenlos registrieren' }).click();
  await p.getByText('Fast geschafft').waitFor({ timeout: 8000 });
  await lastMail(userA.email, 'signup');
  await p.goto(BASE + '?nointro#/konto/anmelden');
  await p.getByLabel('E-Mail-Adresse').fill(userA.email);
  await p.getByLabel('Passwort', { exact: true }).fill(userA.pw);
  await p.getByRole('button', { name: 'Anmelden', exact: true }).click();
  await p.getByText('Bitte bestätige zuerst').waitFor({ timeout: 8000 });
}, true);

await check('Bestätigungslink meldet an und bietet Übernahme der Gastdaten an', async () => {
  const p = ipad.page;
  const m = await lastMail(userA.email, 'signup');
  await p.goto(m.link);
  await skipIntro(p);
  await p.getByRole('button', { name: 'In mein Konto übernehmen' }).click({ timeout: 15000 });
  await p.goto(BASE + '?nointro#/start');
  await p.getByRole('heading', { name: /Guten/ }).first().waitFor();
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
  await p.goto(BASE + '?nointro#/konto/anmelden');
  await p.getByLabel('E-Mail-Adresse').fill(userA.email);
  await p.getByLabel('Passwort', { exact: true }).fill(userA.pw);
  await p.getByRole('button', { name: 'Anmelden', exact: true }).click();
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
  await p.goto(BASE + '?nointro#/konto/anmelden');
  await p.getByLabel('E-Mail-Adresse').fill(userB.email);
  await p.getByLabel('Passwort', { exact: true }).fill(userB.pw);
  await p.getByRole('button', { name: 'Anmelden', exact: true }).click();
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
  await p.getByLabel('E-Mail-Adresse').fill(userB.email);
  await p.getByRole('button', { name: 'Link senden' }).click();
  await p.getByText('Falls ein Konto').waitFor();
  const m = await lastMail(userB.email, 'recovery');
  await p.goto(m.link);
  await skipIntro(p);
  await p.getByRole('heading', { name: 'Neues Passwort festlegen' }).waitFor({ timeout: 15000 });
  await p.getByLabel('Neues Passwort').fill(userB.pw2);
  await p.getByLabel('Wiederholen').fill(userB.pw2);
  await p.getByRole('button', { name: 'Passwort speichern' }).first().click();
  await p.getByText('Dein Passwort wurde geändert').waitFor();
  await p.getByRole('button', { name: 'Zur Bibliothek' }).click();
  await p.waitForURL(/#\/start/);
  await p.getByRole('button', { name: /Kontomenü/ }).click();
  await p.getByRole('menuitem', { name: 'Abmelden' }).click();
  await p.waitForURL(/#\/start/);
  await p.getByRole('button', { name: 'Anmelden' }).first().waitFor();
  await sleep(1500); // lokale Kontodaten werden noch entfernt
  await p.goto(BASE + '?nointro#/konto/anmelden');
  await p.getByLabel('E-Mail-Adresse').fill(userB.email);
  await p.getByLabel('Passwort', { exact: true }).fill(userB.pw);
  await p.getByRole('button', { name: 'Anmelden', exact: true }).click();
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
  for (const k of ['profile', 'settings', 'folders', 'documents', 'document_versions', 'handwritings']) assert(k in data, `Export ohne „${k}“`);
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

await check('Abmelden entfernt Kontodaten vom geteilten Gerät', async () => {
  const p = mac.page;
  await p.goto(BASE + '?nointro#/start');
  await p.getByRole('button', { name: /Kontomenü/ }).click();
  await p.getByRole('menuitem', { name: 'Abmelden' }).click();
  await p.waitForURL(/#\/start/);
  await sleep(500);
  assert((await p.locator('.doc-name', { hasText: 'Gastnotiz' }).count()) === 0, 'Kontodokumente nach Abmelden noch sichtbar');
});

await check('keine unbehandelten Fehler', async () => {
  const all = [...ipad.errors, ...mac.errors, ...other.errors];
  assert(all.length === 0, all.join(' | '));
});

for (const d of [ipad, mac, other]) await d.browser.close();
console.log(results.join('\n'));
console.log(failed ? `\n${failed} Prüfung(en) fehlgeschlagen.` : '\nAlle Konto-Prüfungen bestanden.');
stop();
process.exit(failed ? 1 : 0);
