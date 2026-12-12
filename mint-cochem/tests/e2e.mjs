// End-to-End-Prüfung: Intro, Überspringen, Navigation, Direktlink, reduzierte Bewegung, Mobilmenü.
//   npm test                      (baut, startet die Vorschau auf :4300 und prüft)
//   BASE=http://localhost:5300 node tests/e2e.mjs   (gegen einen laufenden Server)
// ENGINE=webkit prüft mit WebKit (Safari/iPad-Engine).
import { createRequire } from 'node:module';
import { execSync, spawn } from 'node:child_process';

const require = createRequire(import.meta.url);
let pw;
try {
  pw = require('playwright');
} catch {
  pw = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright');
}

let server;
let BASE = process.env.BASE;
if (!BASE) {
  BASE = 'http://localhost:4300';
  server = spawn('npx', ['vite', 'preview', '--port', '4300', '--strictPort'], { stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(BASE)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
}

const engine = process.env.ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const browser = await engine.launch();
const desktop = { viewport: { width: 1440, height: 900 } };
const phone = { viewport: { width: 390, height: 844 }, isMobile: process.env.ENGINE !== 'webkit' ? true : undefined, hasTouch: true };

let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed++;
    console.log(`  ✗ ${name}\n      ${e.message.split('\n')[0]}`);
  }
}
const assert = (c, msg) => {
  if (!c) throw new Error(msg);
};
const introState = (page) => page.evaluate(() => window.__mintIntro?.state);
const waitEnd = (page, ms = 9000) => page.waitForFunction(() => { const s = window.__mintIntro?.state; return !!s && !['none', 'running'].includes(s); }, null, { timeout: ms });

console.log(`E2E gegen ${BASE} (${process.env.ENGINE ?? 'chromium'})`);

await test('Erstbesuch: Intro startet, „Intro überspringen“ ist sofort bedienbar', async () => {
  const ctx = await browser.newContext(desktop);
  const page = await ctx.newPage();
  await page.goto(BASE + '/');
  await page.waitForSelector('#intro .intro__skip', { state: 'visible', timeout: 3000 });
  await page.click('#intro .intro__skip');
  await waitEnd(page, 1500);
  assert((await introState(page)) === 'skip', `Zustand ${await introState(page)}`);
  await page.waitForSelector('#intro', { state: 'detached', timeout: 1500 });
  // direkt danach: Navigation funktioniert
  await page.click('.site-nav a[href="#mhl-foundation"]');
  await page.waitForFunction(() => Math.abs(document.getElementById('mhl-foundation').getBoundingClientRect().top) < 80, null, { timeout: 3000 });
  // gleicher Sitzung: kein zweites Intro
  await page.goto(BASE + '/');
  await page.waitForTimeout(300);
  assert((await page.$('#intro')) === null, 'Intro lief in derselben Sitzung erneut');
  await ctx.close();
});

await test('Intro läuft vollständig durch und endet ohne Sprung auf der Titelansicht', async () => {
  const ctx = await browser.newContext(desktop);
  const page = await ctx.newPage();
  await page.goto(BASE + '/');
  const t0 = Date.now();
  await waitEnd(page, 10000);
  const dt = Date.now() - t0;
  assert((await introState(page)) === 'complete', `Zustand ${await introState(page)}`);
  assert(dt < 8500, `Intro dauerte ${dt} ms`);
  assert((await page.$('#intro')) === null, 'Intro-Ebene nicht entfernt');
  assert(await page.isVisible('.hero__logo svg'), 'Titel-Logo nicht sichtbar');
  assert((await page.evaluate(() => window.scrollY)) === 0, 'Seite ist gesprungen');
  await ctx.close();
});

await test('Scrollen mit dem Mausrad überspringt das Intro und scrollt sofort', async () => {
  const ctx = await browser.newContext(desktop);
  const page = await ctx.newPage();
  await page.goto(BASE + '/');
  await page.waitForFunction(() => document.getElementById('intro')?.dataset.state === 'laeuft', null, { timeout: 3000 });
  await page.mouse.move(700, 450);
  await page.mouse.wheel(0, 600);
  await waitEnd(page, 1500);
  assert((await introState(page)) === 'skip', `Zustand ${await introState(page)}`);
  await page.mouse.wheel(0, 600);
  await page.waitForFunction(() => window.scrollY > 200, null, { timeout: 2000 });
  await ctx.close();
});

await test('Reduzierte Bewegung: kein Intro, Titelansicht sofort', async () => {
  const ctx = await browser.newContext({ ...desktop, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto(BASE + '/');
  await page.waitForTimeout(400);
  assert((await page.$('#intro')) === null, 'Intro trotz reduzierter Bewegung');
  assert(await page.isVisible('.hero__logo svg'), 'Titel-Logo nicht sichtbar');
  await ctx.close();
});

await test('Direktlink auf #mhl-foundation: kein Intro, Abschnitt im Blick', async () => {
  const ctx = await browser.newContext(desktop);
  const page = await ctx.newPage();
  await page.goto(BASE + '/#mhl-foundation');
  await page.waitForTimeout(500);
  assert((await page.$('#intro')) === null, 'Intro trotz Direktlink');
  const top = await page.evaluate(() => document.getElementById('mhl-foundation').getBoundingClientRect().top);
  assert(Math.abs(top) < 80, `Abschnitt nicht oben (top ${top})`);
  await ctx.close();
});

await test('Langsames erstes Bild: Intro entfällt, Titelansicht erscheint', async () => {
  const ctx = await browser.newContext(desktop);
  await ctx.route(/intro-kante/, async (route) => {
    await new Promise((r) => setTimeout(r, 4000));
    await route.continue().catch(() => {});
  });
  const page = await ctx.newPage();
  await page.goto(BASE + '/', { waitUntil: 'commit' });
  await waitEnd(page, 4000);
  assert((await introState(page)) === 'timeout', `Zustand ${await introState(page)}`);
  await page.waitForSelector('#intro', { state: 'detached', timeout: 1500 });
  await ctx.close();
});

await test('Inhalte: Navigation, Marken, Projekttitel und Scriptavelle-Link', async () => {
  const ctx = await browser.newContext(desktop);
  const page = await ctx.newPage();
  await page.goto(BASE + '/?intro=0');
  const nav = await page.$$eval('.site-nav__list a', (as) => as.map((a) => a.textContent.trim()));
  assert(JSON.stringify(nav) === JSON.stringify(['Die Gruppe', 'MHL-Foundation Inc.', 'MHL-Interactive']), `Navigation: ${nav}`);
  const link = page.getByRole('link', { name: /Scriptavelle öffnen/ }).first();
  assert((await link.getAttribute('href')) === 'https://scriptavelle.netlify.app/', 'Scriptavelle-Link falsch');
  const body = await page.textContent('main');
  for (const s of ['MHL-Foundation Inc.', 'MHL-Interactive', 'In Entwicklung', 'Scriptavelle']) assert(body.includes(s), `fehlt: ${s}`);
  assert(!/Jugend forscht/.test(body), '„Jugend forscht“ steht noch auf der Seite');
  // jedes Bild hat einen Alternativtext (leer nur, wenn dekorativ)
  const noAlt = await page.$$eval('main img', (is) => is.filter((i) => !i.hasAttribute('alt')).length);
  assert(noAlt === 0, `${noAlt} Bilder ohne alt`);
  await ctx.close();
});

await test('Tastatur: Sprunglink und sichtbarer Fokus', async () => {
  const ctx = await browser.newContext(desktop);
  const page = await ctx.newPage();
  await page.goto(BASE + '/?intro=0');
  await page.keyboard.press('Tab');
  assert((await page.evaluate(() => document.activeElement.className)) === 'skip-link', 'Sprunglink nicht zuerst');
  await page.keyboard.press('Tab');
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  assert(outline !== 'none', 'kein sichtbarer Fokus');
  await ctx.close();
});

await test('Smartphone: Menü öffnet, schließt mit Escape und navigiert', async () => {
  const ctx = await browser.newContext(phone);
  const page = await ctx.newPage();
  await page.goto(BASE + '/?intro=0');
  const toggle = page.locator('.site-nav__toggle');
  const box = await toggle.boundingBox();
  assert(box.height >= 44 && box.width >= 44, `Menüknopf zu klein (${box.width}×${box.height})`);
  await toggle.click();
  assert((await toggle.getAttribute('aria-expanded')) === 'true', 'Menü öffnet nicht');
  await page.keyboard.press('Escape');
  assert((await toggle.getAttribute('aria-expanded')) === 'false', 'Escape schließt nicht');
  await toggle.click();
  await page.click('.site-nav__list a[href="#mhl-interactive"]');
  await page.waitForFunction(() => Math.abs(document.getElementById('mhl-interactive').getBoundingClientRect().top) < 80, null, { timeout: 3000 });
  assert((await toggle.getAttribute('aria-expanded')) === 'false', 'Menü bleibt nach Klick offen');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflow <= 0, `waagerechter Überlauf ${overflow}px`);
  await ctx.close();
});

await browser.close();
server?.kill();
console.log(failed ? `\n${failed} Prüfung(en) fehlgeschlagen` : '\nAlle Prüfungen bestanden');
process.exit(failed ? 1 : 0);
