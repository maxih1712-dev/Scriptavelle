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
let currentPage = null;
async function check(name, fn) {
  const t = Date.now();
  try {
    await fn();
    results.push(`  ✓ ${name} (${Date.now() - t} ms)`);
  } catch (e) {
    failed++;
    const at = String(e.stack ?? '').match(/run\.mjs:(\d+)/)?.[1];
    results.push(`  ✗ ${name}\n      ${String(e.message ?? e).split('\n')[0]}${at ? ` (Zeile ${at})` : ''}`);
    if (process.env.E2E_SHOTS && currentPage) await currentPage.screenshot({ path: `${process.env.E2E_SHOTS}/fail-${failed}.png` }).catch(() => {});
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
  currentPage = page;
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

  if (editorText) {
    await check('Schriftauswahl: Kategorie, Auswahl bleibt offen, Favorit, Wiederherstellen', async () => {
      const fontBtn = page.locator('.topbar .font-btn');
      if (await fontBtn.isVisible()) await fontBtn.click();
      else {
        await page.getByRole('button', { name: /^Aa/ }).click();
        await page.getByRole('button', { name: /Alle Schriften durchsuchen/ }).click();
      }
      const fb = page.getByRole('dialog', { name: 'Schrift wählen' });
      await fb.waitFor({ timeout: 5000 });
      const vp = page.viewportSize();
      const expectSide = vp.width >= 900 && vp.width > vp.height;
      assert((await fb.getAttribute('class')).includes(expectSide ? 'fb-side' : 'fb-sheet'), `falsches Layout für ${vp.width}×${vp.height}`);
      await fb.getByRole('button', { name: /^Mathematik/ }).click();
      const cards = fb.locator('.fb-card-main[aria-pressed="false"]');
      await cards.first().waitFor({ timeout: 5000 });
      const id = await cards.first().getAttribute('data-font');
      await cards.first().click();
      await fb.locator(`.fb-card-main[data-font="${id}"][aria-pressed="true"]`).waitFor({ timeout: 3000 });
      assert(await fb.isVisible(), 'Schriftauswahl schließt nach Auswahl');
      const heart = fb.getByRole('button', { name: /zu Favoriten hinzufügen/ }).first();
      await heart.click();
      await fb.getByRole('button', { name: /^Favoriten\s*1/ }).waitFor({ timeout: 3000 });
      await fb.getByRole('button', { name: /^Fertig$/ }).click();
      await fb.waitFor({ state: 'detached', timeout: 3000 });
      await page.locator('.sync-badge[data-save="saved"]').waitFor({ timeout: 8000 });
      await page.reload();
      await page.locator('#text').waitFor({ state: 'attached' }); // Smartphone: Ansicht „Vorschau“ bleibt nach dem Neuladen erhalten
      // Nach dem Neuladen ist die Schriftauswahl wieder offen (Sitzung) oder lässt sich öffnen; die gewählte Schrift ist markiert
      if (!(await fb.isVisible())) {
        if (await fontBtn.isVisible()) await fontBtn.click();
        else {
          await page.getByRole('button', { name: /^Aa/ }).click();
          await page.getByRole('button', { name: /Alle Schriften durchsuchen/ }).click();
        }
      }
      await fb.getByRole('button', { name: /^Alle\s*\d/ }).click();
      await fb.locator(`.fb-card-main[data-font="${id}"][aria-pressed="true"]`).waitFor({ timeout: 5000 });
      await fb.getByRole('button', { name: /^Fertig$/ }).click();
      await fb.waitFor({ state: 'detached', timeout: 3000 });
    });
  }

  if (editorText) {
    await check('Handschrift: Voreinstellung, Schreibtempo, Variante bleibt gespeichert', async () => {
      const openStyle = async () => {
        const btn = page.getByRole('button', { name: /^Hektische Mitschrift/ });
        if (await btn.isVisible()) return btn;
        const styleTab = page.locator('.side-tabs [role="tab"]').nth(1);
        if (await styleTab.isVisible()) await styleTab.click();
        else await page.getByRole('button', { name: /^Aa/ }).click();
        await btn.waitFor({ timeout: 5000 });
        return btn;
      };
      const preset = await openStyle();
      await preset.scrollIntoViewIfNeeded();
      await preset.click();
      assert((await preset.getAttribute('aria-pressed')) === 'true', 'Preset nicht aktiv');
      // Karte passt in ihre Spalte (kein überlaufender Text)
      const fits = await page.evaluate(() => [...document.querySelectorAll('.hand-presets .style-preset')].every((b) => b.scrollWidth <= b.clientWidth + 1));
      assert(fits, 'Preset-Karte läuft über');
      const tempo = page.getByRole('slider', { name: /^Schreibtempo/ });
      await tempo.fill('20');
      assert((await preset.getAttribute('aria-pressed')) === 'false', 'Preset bleibt nach Regleränderung aktiv');
      const seed = page.getByRole('textbox', { name: 'Variante (Seed)' });
      await seed.scrollIntoViewIfNeeded();
      await seed.fill('4711');
      await seed.press('Enter');
      await page.locator('.sync-badge[data-save="saved"]').first().waitFor({ timeout: 8000 });
      await page.waitForTimeout(600);
      await page.reload();
      await page.locator('#text').waitFor({ state: 'attached' });
      await openStyle();
      const seed2 = page.getByRole('textbox', { name: 'Variante (Seed)' });
      assert((await seed2.inputValue()) === '4711', `Variante nicht gespeichert (${await seed2.inputValue()})`);
      assert((await page.getByRole('slider', { name: /^Schreibtempo/ }).inputValue()) === '20', 'Schreibtempo nicht gespeichert');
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

  await check('Bibliothek: Kontextmenü, Zuletzt, Vorlagen, Meta-Zeile', async () => {
    await page.goto(BASE + '#/start/zuletzt');
    const search = page.getByRole('searchbox').first();
    if (await search.count()) await search.fill(''); // Suche aus der vorigen Prüfung leeren
    await page.locator('.recent-label').first().waitFor({ timeout: 8000 }); // Datumsgruppen (Heute, Gestern …)
    const card = page.locator('.recent-group .doc-card').first();
    await card.locator('.doc-open').click({ button: 'right' });
    await page.locator('.menu[role="menu"]').waitFor({ timeout: 3000 });
    const r = await page.locator('.menu[role="menu"]').boundingBox();
    const vp = page.viewportSize();
    assert(r.x >= 0 && r.x + r.width <= vp.width + 1, 'Menü ragt aus dem Bild');
    await page.keyboard.press('Escape');
    await page.locator('.menu[role="menu"]').waitFor({ state: 'detached', timeout: 3000 });
    assert(/Heute|Gestern|\d/.test(await page.locator('.doc-sub').first().textContent()), 'Meta-Zeile fehlt');
    await page.goto(BASE + '#/start/vorlagen');
    await page.getByRole('heading', { name: 'Vorlagen' }).waitFor({ timeout: 5000 });
    assert((await page.locator('.starter').count()) >= 4, 'Vorlagen fehlen');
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
