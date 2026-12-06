import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';
import type { Plugin } from 'vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/** Erzeugt nach dem Build den Service Worker mit Liste der vorab zu speichernden Dateien. */
function serviceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'scriptavelle-sw',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    writeBundle() {
      const files: string[] = [];
      const walk = (d: string) => {
        for (const f of readdirSync(d)) {
          const p = join(d, f);
          if (statSync(p).isDirectory()) walk(p);
          else files.push(relative(outDir, p).split('\\').join('/'));
        }
      };
      walk(outDir);
      const fonts = files.filter((f) => f.startsWith('fonts/') && /\.(ttf|otf|woff2?)$/.test(f)).map((f) => `./${f}`);
      // Grund- und Ersatzschrift gleich mitnehmen, damit der Editor offline startet
      const essential = fonts.filter((f) => /\/Mynerve\.ttf$/.test(f));
      const shell = ['./', './index.html', ...files.filter((f) => !f.startsWith('fonts/') && f !== 'sw.js' && f !== 'index.html' && !f.endsWith('.map')).map((f) => `./${f}`), ...essential];
      const hash = createHash('sha256');
      for (const f of files.filter((x) => x !== 'sw.js')) hash.update(f).update(readFileSync(join(outDir, f)));
      const version = hash.digest('hex').slice(0, 12);
      const tpl = readFileSync(new URL('./src/pwa/sw-template.js', import.meta.url), 'utf8');
      writeFileSync(
        join(outDir, 'sw.js'),
        tpl.replace('__VERSION__', version).replace('__SHELL__', JSON.stringify(shell)).replace('__FONTS__', JSON.stringify(fonts)),
      );
    },
  };
}

// Statisch hostbar (relative Pfade), alles läuft lokal im Browser.
export default defineConfig({
  base: './',
  plugins: [react(), serviceWorker()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
  },
  optimizeDeps: {
    exclude: ['harfbuzzjs'],
  },
  server: { host: true },
  preview: { host: true },
});
