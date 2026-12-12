// Screenshots aller Abschnitte auf Desktop, iPad (hoch/quer) und Smartphone.
//   BASE=http://localhost:5300 OUT=docs/screenshots node tests/screenshots.mjs [desktop,ipad-hoch,...]
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
let pw;
try {
  pw = require('playwright');
} catch {
  pw = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright');
}
const { chromium, webkit } = pw;
const BASE = process.env.BASE ?? 'http://localhost:4300';
const OUT = process.env.OUT ?? 'docs/screenshots';
const DSF = Number(process.env.DSF ?? 1);
mkdirSync(OUT, { recursive: true });

export const VIEWS = {
  desktop: { viewport: { width: 1440, height: 900 } },
  'ipad-quer': { viewport: { width: 1180, height: 820 }, isMobile: true, hasTouch: true },
  'ipad-hoch': { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true },
  smartphone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};
const only = process.argv[2]?.split(',');
const engine = process.env.ENGINE === 'webkit' ? webkit : chromium;
const browser = await engine.launch();
for (const [name, opts] of Object.entries(VIEWS)) {
  if (only && !only.includes(name)) continue;
  const ctx = await browser.newContext({ ...opts, deviceScaleFactor: DSF });
  const page = await ctx.newPage();
  await page.goto(BASE + '/?intro=0');
  await page.evaluate(() => document.fonts.ready);
  // alle Bilder laden (lazy) und Ruhezustand abwarten
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < total; y += 600) await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), y);
  await page.evaluate(() => Promise.race([new Promise((r) => setTimeout(r, 4000)), Promise.all([...document.images].map((i) => (i.complete ? 0 : new Promise((r) => (i.onload = i.onerror = r)))))]));
  const ids = ['start', 'inhalt', 'gruppe', 'mhl-foundation', 'mhl-interactive'];
  for (const id of ids) {
    await page.evaluate((id) => {
      const el = document.getElementById(id);
      window.scrollTo({ top: id === 'start' ? 0 : el.getBoundingClientRect().top + window.scrollY - (id === 'inhalt' ? 300 : 0), behavior: 'instant' });
    }, id);
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${OUT}/${name}-${id}.png` });
  }
  // weitere Bildschirme: Foundation-Text, Abschluss, Footer, Scriptavelle-Erklärung
  const extra = { 'foundation-text': '.foundation__body', 'foundation-bild': '.foundation__wide', 'interactive-text': '.interactive__body', 'formel': '.formula', abschluss: '.closing', footer: '.site-footer' };
  for (const [k, sel] of Object.entries(extra)) {
    await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 70, behavior: 'instant' });
    }, sel);
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${OUT}/${name}-${k}.png` });
  }
  if (process.env.FULL) await page.screenshot({ path: `${OUT}/${name}-ganz.png`, fullPage: true });
  await ctx.close();
}
await browser.close();
console.log('Screenshots in', OUT);
