import { defineConfig } from 'vite';
import { renderBody, renderHead } from './src/site/render';

// Die Seite wird beim Start und beim Bauen aus den Datendateien in src/data/
// erzeugt (statisches HTML, funktioniert auch ohne JavaScript). Änderungen an
// src/data/ oder src/site/ starten den Entwicklungsserver automatisch neu.
export default defineConfig({
  plugins: [
    {
      name: 'mint-render',
      transformIndexHtml: {
        order: 'pre',
        handler: (html) => html.replace('<!--app-head-->', renderHead()).replace('<!--app-body-->', renderBody()),
      },
    },
  ],
  server: { host: true, port: 5300 },
  preview: { host: true, port: 4300 },
  build: { target: 'es2020', assetsInlineLimit: 0 },
});
