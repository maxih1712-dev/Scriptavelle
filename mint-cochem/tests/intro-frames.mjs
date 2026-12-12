// Einzelbilder des Intros zu festen Zeitpunkten + Messung der Bildrate bei echter Wiedergabe.
//   BASE=http://localhost:5300 OUT=docs/intro-frames node tests/intro-frames.mjs [desktop,smartphone,...]
// Die Animationen laufen über die Web Animations API; für die Einzelbilder werden alle
// Animationen angehalten und auf denselben Zeitpunkt gesetzt (deterministisch).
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
const BASE = process.env.BASE ?? 'http://localhost:4300';
const OUT = process.env.OUT ?? 'docs/intro-frames';
mkdirSync(OUT, { recursive: true });
const VIEWS = {
  desktop: { viewport: { width: 1440, height: 900 } },
  'ipad-quer': { viewport: { width: 1180, height: 820 }, isMobile: true, hasTouch: true },
  'ipad-hoch': { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true },
  smartphone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};
const TIMES = (process.env.TIMES ?? '0,500,1800,2100,3000,3450,3550,4000,4650,4800,5200,5600,6100').split(',').map(Number);
const only = process.argv[2]?.split(',');
const engine = process.env.ENGINE === 'webkit' ? pw.webkit : pw.chromium;
const browser = await engine.launch();

for (const [name, opts] of Object.entries(VIEWS)) {
  if (only && !only.includes(name)) continue;
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();

  // 1) echte Wiedergabe: Bildabstände messen
  await page.goto(BASE + '/?intro=1');
  await page.waitForFunction(() => document.getElementById('intro')?.dataset.state === 'laeuft', null, { timeout: 5000 });
  const stats = await page.evaluate(
    () =>
      new Promise((res) => {
        const d = [];
        let last = performance.now();
        const t0 = last;
        const tick = (t) => {
          d.push(t - last);
          last = t;
          if (t - t0 < 6200) requestAnimationFrame(tick);
          else res({ frames: d.length, worst: Math.max(...d.slice(1)).toFixed(1), over50: d.filter((x) => x > 50).length });
        };
        requestAnimationFrame(tick);
      }),
  );
  await page.waitForFunction(() => !['none', 'running'].includes(window.__mintIntro?.state), null, { timeout: 4000 });
  const ende = await page.evaluate(() => window.__mintIntro.state);
  console.log(name, 'Wiedergabe:', JSON.stringify(stats), 'Ende:', ende);

  // 2) Einzelbilder
  for (const t of TIMES) {
    await page.goto(BASE + '/?intro=1');
    await page.waitForFunction(() => document.getElementById('intro')?.dataset.state === 'laeuft', null, { timeout: 5000 });
    await page.evaluate((t) => document.getAnimations().forEach((a) => (a.pause(), (a.currentTime = t))), t);
    await page.screenshot({ path: `${OUT}/${name}-${String(t).padStart(4, '0')}.png` });
  }
  await ctx.close();
}
await browser.close();
