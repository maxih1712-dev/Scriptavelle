// End-to-End-Tests gegen den gebauten Stand (dist/) in echten Browsern:
// Chromium (Desktop + Smartphone) und WebKit (iPad, Safari-Engine).
//
//   npm run build && npm run test:e2e
//
// Startet selbst `vite preview` auf Port 4310. Nutzt das Paket „playwright“
// (npm i -D playwright && npx playwright install chromium webkit).
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let pw;
try {
  pw = require('playwright');
} catch {
  console.error('Playwright fehlt: npm i -D playwright && npx playwright install chromium webkit');
  process.exit(2);
}
const { chromium, webkit, devices } = pw;
const PORT = 4310;
const BASE = `http://localhost:${PORT}/`;
const only = process.env.E2E_BROWSERS?.split(',') ?? ['desktop', 'phone', 'ipad'];

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock'], { stdio: 'pipe' });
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

let failed = 0;
const results = [];
async function check(name, fn) {
  const t = Date.now();
  try {
    await fn();
    results.push(`  ✓ ${name} (${Date.now() - t} ms)`);
  } catch (e) {
    failed++;
    results.push(`  ✗ ${name}\n      ${String(e.message ?? e).split('\n')[0]}`);
  }
}
const assert = (ok, msg) => {
  if (!ok) throw new Error(msg);
};

async function suite(label, browserType, ctxOpts) {
  const editorText = true;
  results.push(`\n${label}`);
  const browser = await browserType.launch();
  const ctx = await browser.newContext({ ...ctxOpts, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => {
    // WebKit meldet beim Seitenwechsel abgebrochene Fetches als „access control checks“ – kein App-Fehler
    if (/due to access control checks/.test(e.message)) return;
    errors.push(e.message);
  });

  await check('Eröffnungsanimation erscheint und lässt sich überspringen', async () => {
    await page.goto(BASE + '#/');
    await page.locator('.cine-intro').waitFor({ timeout: 5000 });
    await page.getByRole('button', { name: 'Überspringen' }).click();
    await page.locator('.cine-intro').waitFor({ state: 'detached', timeout: 3000 });
    await page.reload();
    await page.waitForTimeout(400);
    assert((await page.locator('.cine-intro').count()) === 0, 'Intro erscheint in derselben Sitzung erneut');
  });

  await check('Landingpage zeigt echte Handschrift-Vorschau', async () => {
    await page.goto(BASE + '#/');
    await page.getByRole('heading', { level: 1 }).waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('.land-hero canvas')].some((c) => c.width > 50), null, { timeout: 15000 });
  });

  await check('„Jetzt losschreiben“ öffnet den Editor mit gerenderter Seite', async () => {
    await page.getByRole('button', { name: 'Jetzt losschreiben' }).first().click();
    await page.waitForURL(/#\/doc\//, { timeout: 10000 });
    await page.locator('#text').waitFor({ timeout: 15000 }); // Editor geladen (der Reiter erscheint erst danach)
    const previewTab = page.getByRole('tab', { name: 'Vorschau' });
    if (await previewTab.count()) await previewTab.click(); // Smartphone: Text und Vorschau getrennt
    await page.locator('canvas').first().waitFor({ timeout: 15000 });
    await page.waitForFunction(() => [...document.querySelectorAll('canvas')].some((c) => c.width > 100 && c.offsetParent), null, { timeout: 15000 });
    if (await previewTab.count()) await page.getByRole('tab', { name: 'Text' }).click();
  });

  if (editorText) {
    await check('Autosave: Text bleibt nach Neuladen erhalten', async () => {
      const ta = page.locator('#text');
      await ta.fill('# E2E Test\n\nDiese Zeile muss gespeichert bleiben. \\(x^2+1\\)');
      await page.locator('.sync-badge[data-save="saved"]').waitFor({ timeout: 8000 });
      await page.reload();
      await page.locator('#text').waitFor();
      const v = await page.locator('#text').inputValue();
      assert(v.includes('muss gespeichert bleiben'), 'Text nach Neuladen verloren');
    });

    await check('PDF-Export liefert eine echte PDF-Datei', async () => {
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: /^PDF/ }).click()]);
      const path = await dl.path();
      const { readFileSync } = await import('node:fs');
      const head = readFileSync(path).subarray(0, 5).toString();
      assert(head === '%PDF-', `Kein PDF (${head})`);
      assert(dl.suggestedFilename().endsWith('.pdf'), 'Dateiname ohne .pdf');
    });
  }

  await check('Bibliothek listet das Dokument und findet es per Suche', async () => {
    await page.goto(BASE + '#/start');
    await page.locator('.doc-card, .doc-row').first().waitFor({ timeout: 8000 });
    const search = page.getByRole('searchbox').first();
    if (await search.count()) {
      await search.fill('E2E');
      await page.waitForTimeout(300);
      if (editorText) assert((await page.locator('.doc-card, .doc-row').count()) >= 1, 'Suche findet Dokument nicht');
    }
  });

  await check('Konto ohne Server: ehrlicher Hinweis statt Schein-Login', async () => {
    await page.goto(BASE + '#/konto');
    await page.getByText('kein Konto-Server eingerichtet').waitFor({ timeout: 5000 });
  });

  await check('Rechtsseiten mit markierten Platzhaltern', async () => {
    for (const p of ['impressum', 'datenschutz', 'nutzungsbedingungen']) {
      await page.goto(BASE + '#/' + p);
      await page.getByRole('heading', { level: 1 }).waitFor();
      assert((await page.locator('.ph, mark').count()) > 0 || p === 'nutzungsbedingungen', `${p}: keine Platzhalter`);
    }
  });

  await check('Dunkelmodus lässt sich einschalten', async () => {
    await page.goto(BASE + '#/einstellungen');
    await page.getByRole('radio', { name: /Dunkel/ }).or(page.getByRole('button', { name: /Dunkel/ })).first().click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark', null, { timeout: 3000 });
  });

  await check('keine unbehandelten Fehler auf der Seite', async () => {
    assert(errors.length === 0, errors.join(' | '));
  });
  await browser.close();
}

if (only.includes('desktop')) await suite('Chromium · Desktop', chromium, { viewport: { width: 1280, height: 860 } });
if (only.includes('phone')) await suite('Chromium · Smartphone', chromium, { ...devices['Pixel 7'] });
if (only.includes('ipad')) await suite('WebKit · iPad', webkit, { ...devices['iPad Pro 11 landscape'] });

console.log(results.join('\n'));
console.log(failed ? `\n${failed} Prüfung(en) fehlgeschlagen.` : '\nAlle End-to-End-Prüfungen bestanden.');
stop();
process.exit(failed ? 1 : 0);
