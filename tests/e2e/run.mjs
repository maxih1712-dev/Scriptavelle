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

  // Exportdialog öffnen (breit: Knopf „Export …“, schmal ebenfalls in der Leiste)
  const openExport = async () => {
    const btn = page.getByRole('button', { name: /^Export/ });
    if (await btn.isVisible()) await btn.click();
    else {
      await page.getByRole('button', { name: /Mehr|Weitere Aktionen/ }).first().click();
      await page.getByRole('menuitem', { name: /Export/ }).click();
    }
    const dlg = page.getByRole('dialog', { name: 'Exportieren' });
    await dlg.waitFor({ timeout: 5000 });
    return dlg;
  };
  const closeDialog = async (dlg) => {
    await dlg.getByRole('button', { name: /Schließen|Fertig/ }).first().click().catch(() => page.keyboard.press('Escape'));
    await dlg.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  };
  // PDF des ganzen Dokuments: breit über den PDF-Knopf, schmal (2.1: kein eigener Knopf) über den Exportdialog
  const downloadPdf = async (timeout) => {
    const quick = page.locator('.topbar .btn-pdf');
    if (await quick.isVisible()) {
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout }), quick.click()]);
      return dl;
    }
    const dlg = await openExport();
    await dlg.getByRole('button', { name: 'PDF', exact: true }).click();
    const all = dlg.getByRole('button', { name: /^Alle \(/ });
    if (await all.count()) await all.click();
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout }), dlg.getByRole('button', { name: /^(Herunterladen|Speichern)$/ }).click()]);
    await closeDialog(dlg);
    return dl;
  };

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

  await check('Startseite: Goodnotes-Texte und Radierer-Demo (nur Tinte, Linien bleiben)', async () => {
    const lead = await page.locator('.hero-lead').innerText();
    assert(/In Goodnotes kannst du einzelne Buchstaben radieren\.|In Goodnotes radierbar\./.test(lead), `Hero: ${lead}`);
    assert((await page.getByText('Scriptavelle erstellt ein PDF').count()) === 0, 'veraltete FAQ-Antwort');
    await page.locator('#ipad').scrollIntoViewIfNeeded();
    const tryBtn = page.getByRole('button', { name: 'Radierer ausprobieren' });
    await tryBtn.waitFor({ timeout: 15000 });
    assert((await page.locator('[data-eraser-canvas]').count()) === 0, 'Radierer vor Aktivierung aktiv');
    await tryBtn.click();
    const cv = page.locator('[data-eraser-canvas]');
    await cv.waitFor({ timeout: 10000 });
    const ink = () => cv.evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 2] > 100 && d[i] < 90 && d[i + 1] < 110) n++; return n; });
    const before = await ink();
    await page.getByRole('button', { name: 'Ein Wort radieren' }).click();
    const after = await ink();
    assert(after < before && after > 0, `Wort nicht radiert: ${before} → ${after}`);
    await page.getByRole('button', { name: 'Rückgängig' }).click();
    assert(Math.abs((await ink()) - before) <= 2, 'Rückgängig wirkt nicht');
    await page.getByRole('button', { name: 'Fertig' }).click();
    await tryBtn.waitFor();
    assert((await page.locator('[data-eraser-canvas]').count()) === 0, 'Radierer nach „Fertig“ noch aktiv');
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
      const dl = await downloadPdf(30000);
      const path = await dl.path();
      const { readFileSync } = await import('node:fs');
      const head = readFileSync(path).subarray(0, 5).toString();
      assert(head === '%PDF-', `Kein PDF (${head})`);
      assert(dl.suggestedFilename().endsWith('.pdf'), 'Dateiname ohne .pdf');
    });
  }

  if (editorText) {
    await check('Export: PNG, JPG, mehrseitig als ZIP, Goodnotes, 20 Seiten als PDF', async () => {
      const { readFileSync } = await import('node:fs');
      const sig = async (dl) => readFileSync(await dl.path()).subarray(0, 4);
      const isPng = (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
      const isJpg = (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
      const isZip = (b) => b[0] === 0x50 && b[1] === 0x4b;
      const ta = page.locator('#text');
      const previewTab = page.getByRole('tab', { name: 'Vorschau' });
      const narrow = (await previewTab.count()) > 0;
      // langes Dokument (≈ 20 Seiten) mit Formeln
      const para = 'Heute im Unterricht: Die Photosynthese wandelt Licht in chemische Energie um. \\(x_{1,2} = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}\\)';
      await ta.fill(`# Langer Export\n\n${Array.from({ length: 230 }, (_, i) => `${i + 1}. ${para}`).join('\n\n')}`);
      if (narrow) await previewTab.click();
      await page.waitForFunction(() => /von\s*(\d+)/.test(document.body.innerText) && Number(/von\s*(\d+)/.exec(document.body.innerText)[1]) >= 18, null, { timeout: 30000 });
      const pages = Number(/von\s*(\d+)/.exec(await page.locator('body').innerText())[1]);
      if (narrow) await page.getByRole('tab', { name: 'Text' }).click();
      // PDF mit allen Seiten
      const t0 = Date.now();
      const pdf = await downloadPdf(60000);
      const pdfBytes = readFileSync(await pdf.path());
      assert(pdfBytes.subarray(0, 5).toString() === '%PDF-', 'kein PDF');
      const { PDFDocument } = await import('pdf-lib');
      const pdfPages = (await PDFDocument.load(pdfBytes)).getPageCount();
      assert(pdfPages === pages, `PDF hat ${pdfPages} statt ${pages} Seiten`);
      const pdfMs = Date.now() - t0;
      // Exportdialog: PNG (aktuelle Seite), JPG, PNG alle Seiten (ZIP)
      const exportAs = async (fmt, pagesMode) => {
        const dlg = await openExport();
        await dlg.getByRole('button', { name: fmt, exact: true }).click();
        await dlg.getByRole('button', { name: pagesMode === 'all' ? /^Alle \(/ : /^Seite \d+$/ }).click();
        const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), dlg.getByRole('button', { name: /^(Herunterladen|Speichern)$/ }).click()]);
        const b = await sig(dl);
        await closeDialog(dlg);
        return { b, name: dl.suggestedFilename() };
      };
      const png = await exportAs('PNG', 'current');
      assert(isPng(png.b) && png.name.endsWith('.png'), `PNG ungültig (${png.name})`);
      const jpg = await exportAs('JPG', 'current');
      assert(isJpg(jpg.b) && jpg.name.endsWith('.jpg'), `JPG ungültig (${jpg.name})`);
      const zip = await exportAs('PNG', 'all');
      assert(isZip(zip.b) && zip.name.endsWith('.zip'), `ZIP ungültig (${zip.name})`);
      // Goodnotes-Schnellteilen: ohne Teilen-Menü (Testbrowser) → Download des ganzen mehrseitigen Dokuments als radierbare .goodnotes-Datei
      const [gq] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.locator('[data-action="goodnotes-share"]').click()]);
      assert(isZip(await sig(gq)) && gq.suggestedFilename().endsWith('.goodnotes'), `Goodnotes-Schnellteilen liefert keine .goodnotes-Datei (${gq.suggestedFilename()})`);
      await page.getByText(/Öffne die Datei in Goodnotes/).first().waitFor({ timeout: 5000 });
      // Formatwahl im Goodnotes-Fenster
      await page.getByRole('button', { name: /^Format für Goodnotes wählen/ }).click();
      const gn = page.getByRole('dialog', { name: 'In Goodnotes öffnen' });
      await gn.waitFor({ timeout: 5000 });
      const [g1] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), gn.locator('[data-gn="doc"]').click()]);
      assert((await sig(g1)).subarray(0, 4).toString() === '%PDF', 'Goodnotes-PDF ungültig');
      const [g2] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), gn.locator('[data-gn="transparent"]').click()]);
      assert(isPng(await sig(g2)), 'Goodnotes-PNG ungültig');
      // Radierbare Handschrift: native .goodnotes-Datei (ZIP) – auch für das lange Dokument
      const gt0 = Date.now();
      const [g3] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), gn.locator('[data-gn="native"]').click()]);
      assert(isZip(await sig(g3)) && g3.suggestedFilename().endsWith('.goodnotes'), 'Radierbare Goodnotes-Datei ungültig');
      console.log(`      (radierbare .goodnotes, ${pages} Seiten, in ${Date.now() - gt0} ms)`);
      await page.keyboard.press('Escape');
      await gn.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
      console.log(`      (${pages} Seiten, PDF in ${pdfMs} ms)`);
      // kurzer Text für die folgenden Prüfungen
      await ta.fill('# E2E Test\n\nDiese Zeile muss gespeichert bleiben. \\(x^2+1\\)');
      await page.waitForTimeout(300);
      await page.locator('.sync-badge[data-save="saved"]').first().waitFor({ timeout: 8000 });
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

  await check('Wiederkehr: neue Sitzung startet ohne Intro direkt in der Übersicht', async () => {
    const again = await browser.newContext({ ...ctxOpts, storageState: await ctx.storageState() });
    const p = await again.newPage();
    try {
      await p.goto(BASE);
      await p.waitForURL(/#\/start/, { timeout: 8000 });
      await p.waitForTimeout(500);
      assert((await p.locator('.cine-intro').count()) === 0, 'Intro erscheint für wiederkehrende Nutzer erneut');
      await p.getByRole('heading', { level: 1, name: /Willkommen zurück/ }).waitFor({ timeout: 8000 });
      await p.goto(BASE + '#/willkommen');
      await p.locator('.land-hero').waitFor({ timeout: 8000 });
    } finally {
      await again.close();
    }
  });

  await check('Übersicht: „Text einfügen“ → Schnellstart; Abbrechen hinterlässt nichts, Editor übernimmt genau einen Text', async () => {
    await page.goto(BASE + '#/start');
    const countDocs = () => page.evaluate(() => new Promise((res) => {
      const r = indexedDB.open('schreibblatt');
      r.onsuccess = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('docs')) return res(-1);
        const c = db.transaction('docs').objectStore('docs').count();
        c.onsuccess = () => res(c.result);
      };
      r.onerror = () => res(-1);
    }));
    const before = await countDocs();
    const openSheet = async (text) => {
      await page.locator('[data-action="paste"]').click();
      // Testbrowser erlauben keinen Zwischenablage-Zugriff → Einfügefeld
      const sheet = page.getByRole('dialog', { name: 'Text einfügen' });
      await sheet.waitFor({ timeout: 5000 });
      const submit = sheet.locator('[data-action="paste-submit"]');
      assert(await submit.isDisabled(), '„Übernehmen“ ist ohne Text aktiv');
      await sheet.locator('#paste-field').fill(text);
      await submit.click();
      const quick = page.locator('.quick-sheet');
      await quick.waitFor({ timeout: 8000 });
      await quick.locator('.qs-thumb canvas').waitFor({ timeout: 15000 });
      return quick;
    };
    let quick = await openSheet('# Verworfen\n\nDas wird abgebrochen.');
    assert((await quick.locator('[data-quick-title]').textContent()) === 'Verworfen', 'Titel in der Vorschau fehlt');
    await quick.locator('[data-quick="cancel"]').click();
    await quick.waitFor({ state: 'detached', timeout: 5000 });
    assert((await countDocs()) === before, 'Abbrechen hat ein Dokument angelegt');
    quick = await openSheet('# Eingefügt\n\nAus der Zwischenablage.');
    const edit = quick.locator('[data-quick="editor"]');
    await Promise.all([edit.click(), edit.click({ timeout: 500 }).catch(() => undefined)]);
    await page.waitForURL(/#\/doc\//, { timeout: 10000 });
    await page.waitForTimeout(300);
    assert((await countDocs()) === (before < 0 ? -1 : before + 1), 'Doppeltes Antippen hat mehr als ein Dokument angelegt');
    await page.locator('#text').waitFor({ state: 'attached', timeout: 15000 }); // Smartphone: Ansicht „Vorschau“ bleibt erhalten
    assert((await page.locator('#text').inputValue()).includes('Aus der Zwischenablage.'), 'Eingefügter Text fehlt');
  });

  await check('Testfall 2: Chemie-Tabelle aus HTML einfügen – Tabelle, Wortzahl, mehrere Seiten', async () => {
    // eigenes Dokument, damit die übrigen Prüfungen unberührt bleiben
    await page.goto(BASE + '#/start');
    await page.locator('[data-action="new-sheet"]').click();
    await page.waitForURL(/#\/doc\//, { timeout: 10000 });
    const ta = page.locator('#text');
    await ta.waitFor({ state: 'attached', timeout: 15000 });
    const rows = Array.from({ length: 60 }, (_, i) => `<tr><td>Natrium ${i}</td><td>Natriumion ${i}</td></tr>`).join('');
    const html = `<table><thead><tr><th><b>Atom</b></th><th><b>Ion</b></th></tr></thead><tbody>${rows}</tbody></table>`;
    const plain = ['Atom\tIon', ...Array.from({ length: 60 }, (_, i) => `Natrium ${i}\tNatriumion ${i}`)].join('\n');
    await ta.evaluate((el, d) => {
      el.focus();
      const dt = new DataTransfer();
      dt.setData('text/html', d.html);
      dt.setData('text/plain', d.plain);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, { html, plain });
    await page.waitForFunction(() => document.querySelector('#text')?.value.includes('Natriumion 59'), null, { timeout: 8000 });
    const v = await ta.inputValue();
    assert(/\|\s*\*{0,2}Atom\*{0,2}\s*\|\s*\*{0,2}Ion\*{0,2}\s*\|/.test(v) && /\|\s*-{3,}/.test(v), `keine Markdown-Tabelle: ${v.slice(0, 80)}`);
    // Wortzähler: Kopf 2 + 60 Zeilen × 4 Wörter
    const footer = page.locator('.text-footer span').first();
    await page.waitForFunction(() => /242 Wörter · ([2-9]|\d\d) Seiten/.test(document.querySelector('.text-footer span')?.textContent ?? ''), null, { timeout: 15000 }).catch(async () => {
      throw new Error(`Fußzeile: ${await footer.textContent()}`);
    });
    // Markdown-Variante: Überschrift und Trennzeile zählen nicht mit
    if (!(await ta.isVisible())) await page.getByRole('tab', { name: 'Text', exact: true }).first().click();
    await ta.fill('# Öl und Wasser\n\n| Atom | Ion |\n| --- | --- |\n| Natrium | Natriumion |');
    await page.waitForFunction(() => /^7 Wörter/.test(document.querySelector('.text-footer span')?.textContent ?? ''), null, { timeout: 8000 }).catch(async () => {
      throw new Error(`Fußzeile: ${await footer.textContent()}`);
    });
  });

  await check('Testfall 3: Werkzeugleiste – höchstens zwei Zeilen, Schriftknopf mit Namen, Tippziele, kein Überlauf', async () => {
    // Das Dokument aus Testfall 2 ist noch offen
    for (const w of [320, 375, 390, 430, 834, 1024]) {
      await page.setViewportSize({ width: w, height: w > 500 ? 900 : 760 });
      await page.waitForTimeout(250);
      const r = await page.evaluate(() => {
        const kids = [...document.querySelectorAll('.topbar > *')].filter((e) => e.getBoundingClientRect().width > 0);
        // Zeilen = Gruppen sich senkrecht überlappender Elemente (unterschiedlich hohe Knöpfe zählen zusammen)
        let rows = 0, rowBottom = -1;
        for (const q of kids.map((e) => e.getBoundingClientRect()).filter((q) => q.height > 0).sort((a, b) => a.top - b.top)) {
          if (q.top >= rowBottom - 2) rows++;
          rowBottom = Math.max(q.top >= rowBottom - 2 ? 0 : rowBottom, q.bottom);
        }
        const touch = matchMedia('(pointer: coarse)').matches || innerWidth <= 430;
        const fb = document.querySelector('.topbar .font-btn');
        const small = [...document.querySelectorAll('.topbar button, .topbar a')].filter((e) => {
          const q = e.getBoundingClientRect();
          return touch && q.width > 0 && (q.height < 40 || q.width < 40);
        }).map((e) => (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 24));
        const over = kids.some((e) => e.getBoundingClientRect().right > innerWidth + 1) || document.documentElement.scrollWidth > innerWidth + 1;
        return { rows, label: fb?.getAttribute('aria-label') ?? '', shown: !!fb && fb.getBoundingClientRect().width > 0, small, over };
      });
      assert(r.rows <= 2, `${w} px: Leiste hat ${r.rows} Zeilen`);
      assert(r.shown && /^Schrift wählen – aktuell \S/.test(r.label), `${w} px: Schriftknopf „${r.label}“`);
      assert(!r.small.length, `${w} px: kleine Tippziele ${r.small.join(', ')}`);
      assert(!r.over, `${w} px: waagerechter Überlauf`);
    }
    await page.setViewportSize(ctxOpts.viewport);
  });

  await check('Fachordner: Profil „Mathematik“ gilt für neue Blätter, vorhandene bleiben', async () => {
    await page.setViewportSize(ctxOpts.viewport);
    await page.goto(BASE + '#/start');
    const docSettings = (id) =>
      page.evaluate(
        (docId) =>
          new Promise((res, rej) => {
            const r = indexedDB.open('schreibblatt');
            r.onerror = () => rej(r.error);
            r.onsuccess = () => {
              const g = r.result.transaction('docs').objectStore('docs').get(docId);
              g.onsuccess = () => (res(g.result?.settings ?? null), r.result.close());
              g.onerror = () => rej(g.error);
            };
          }),
        id,
      );
    await page.getByRole('button', { name: '+ Neuer Ordner', exact: true }).first().click();
    let dlg = page.getByRole('dialog', { name: 'Neuer Ordner' });
    await dlg.getByRole('textbox', { name: 'Name' }).fill('Mathematik E2E');
    await dlg.locator('[data-field="folder-profile"]').selectOption('');
    await dlg.getByRole('button', { name: 'Speichern' }).click();
    await page.waitForURL(/ordner/);
    // Blatt vor der Zuweisung
    await page.getByRole('button', { name: '+ Neues Dokument' }).click();
    await page.waitForURL(/#\/doc\//);
    const beforeId = decodeURIComponent(page.url().split('#/doc/')[1]);
    const before = await docSettings(beforeId);
    await page.goBack();
    await page.waitForURL(/ordner/);
    await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
    dlg = page.getByRole('dialog', { name: 'Ordner bearbeiten' });
    await dlg.locator('[data-field="folder-profile"]').selectOption('subject:mathe');
    await dlg.getByRole('button', { name: 'Speichern' }).click();
    await page.locator('.folder-profile', { hasText: 'Mathematik' }).waitFor({ timeout: 5000 });
    await page.getByRole('button', { name: '+ Neues Dokument' }).click();
    await page.waitForURL(/#\/doc\//);
    const id = decodeURIComponent(page.url().split('#/doc/')[1]);
    await page.waitForTimeout(300);
    const s = await docSettings(id);
    assert(s && s.paperPreset === 'kariert5' && s.stylePreset === 'math' && s.inkColor === '#16161c', `neues Blatt: ${JSON.stringify(s && { p: s.paperPreset, st: s.stylePreset, c: s.inkColor })}`);
    const after = await docSettings(beforeId);
    assert(JSON.stringify(after?.paperPreset) === JSON.stringify(before?.paperPreset) && after?.stylePreset === before?.stylePreset, 'vorhandenes Blatt wurde verändert');
    await page.goto(BASE + '#/start');
  });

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

  await check('Datensicherheit: Dokument aus älterer Datenbankversion bleibt erhalten', async () => {
    const old = await browser.newContext(ctxOpts);
    const p = await old.newPage();
    try {
      // Gleiche Herkunft, aber ohne App-Code: alte Datenbank (Version 2, ohne Ordner/Meta) mit V1-Einstellungen anlegen
      await p.goto(BASE + 'manifest.webmanifest');
      await p.evaluate(
        () =>
          new Promise((resolve, reject) => {
            localStorage.setItem('scriptavelle.intro.seen', '1');
            localStorage.setItem('scriptavelle.migrated.v1', '1');
            const req = indexedDB.open('schreibblatt', 2);
            req.onupgradeneeded = () => {
              const db = req.result;
              db.createObjectStore('fonts', { keyPath: 'id' });
              db.createObjectStore('hands', { keyPath: 'id' });
              db.createObjectStore('docs', { keyPath: 'id' });
            };
            req.onsuccess = () => {
              const t = req.result.transaction('docs', 'readwrite');
              t.objectStore('docs').put({
                id: 'alt-1',
                title: 'Altes Referat',
                text: 'Mein altes Referat über Vulkane\nÄußerst wichtig: 3 ≤ 4',
                settings: { fontId: 'caveat', handPreset: 'schnell', naturalness: 140, seed: 42 },
                createdAt: 1700000000000,
                updatedAt: 1700000000000,
              });
              t.oncomplete = () => resolve();
              t.onerror = () => reject(t.error);
            };
            req.onerror = () => reject(req.error);
          }),
      );
      await p.goto(BASE + '#/bibliothek');
      await p.getByText('Altes Referat').first().waitFor({ timeout: 8000 });
      await p.getByText('Altes Referat').first().click();
      await p.waitForURL(/#\/doc\/alt-1/, { timeout: 8000 });
      const text = await p.locator('textarea').first().inputValue();
      assert(text.startsWith('Mein altes Referat über Vulkane') && text.includes('Äußerst'), 'Text verändert: ' + text.slice(0, 60));
      const stored = await p.evaluate(
        () =>
          new Promise((resolve) => {
            const req = indexedDB.open('schreibblatt');
            req.onsuccess = () => {
              const g = req.result.transaction('docs').objectStore('docs').get('alt-1');
              g.onsuccess = () => resolve({ v: req.result.version, s: g.result?.settings });
            };
          }),
      );
      assert(stored.v >= 3, 'Datenbank nicht aktualisiert: v' + stored.v);
      assert(stored.s && stored.s.naturalness <= 100 && stored.s.handPreset === 'eigen' && stored.s.seed === 42, 'Einstellungen nicht sauber übernommen: ' + JSON.stringify(stored.s).slice(0, 120));
    } finally {
      await old.close();
    }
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
