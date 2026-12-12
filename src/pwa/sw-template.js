/* Scriptavelle Service Worker – wird beim Build erzeugt (siehe vite.config.ts).
 * App-Hülle wird vorab gespeichert; Schriften werden beim ersten Gebrauch
 * gespeichert oder auf Wunsch alle auf einmal („Offline verfügbar machen“).
 * Supabase-Anfragen laufen nie über den Cache. */
const VERSION = '__VERSION__';
const SHELL = __SHELL__;
const FONTS = __FONTS__;
const SHELL_CACHE = `scriptavelle-shell-${VERSION}`;
const FONT_CACHE = 'scriptavelle-fonts-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL.map((p) => new Request(p, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Die vorherige App-Hülle bleibt einen Versionswechsel lang erhalten: Noch offene Tabs der
      // alten Version können so nachgeladene Programmteile weiter laden (kein Absturz beim Update).
      const meta = await caches.open('scriptavelle-meta');
      const prevRes = await meta.match('active-version');
      const prev = prevRes ? await prevRes.text() : null;
      if (prev !== VERSION) await meta.put('active-version', new Response(VERSION));
      const keep = new Set([SHELL_CACHE]);
      if (prev && prev !== VERSION) keep.add(`scriptavelle-shell-${prev}`);
      const keys = await caches.keys();
      // Erste Aktivierung nach 2.0 (Vorversion unbekannt): alte Hüllen dieses eine Mal behalten,
      // beim nächsten Versionswechsel werden sie aufgeräumt.
      if (prev) await Promise.all(keys.filter((k) => k.startsWith('scriptavelle-shell-') && !keep.has(k)).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (msg.type === 'skip-waiting') self.skipWaiting();
  if (msg.type === 'cache-fonts') {
    event.waitUntil(
      (async () => {
        const c = await caches.open(FONT_CACHE);
        let done = 0;
        for (const f of FONTS) {
          if (!(await c.match(f))) {
            try {
              const r = await fetch(f);
              if (r.ok) await c.put(f, r);
            } catch (e) {
              /* später erneut */
            }
          }
          done++;
          event.source && event.source.postMessage({ type: 'cache-fonts-progress', done, total: FONTS.length });
        }
      })(),
    );
  }
  if (msg.type === 'font-status') {
    event.waitUntil(
      (async () => {
        const c = await caches.open(FONT_CACHE);
        let n = 0;
        for (const f of FONTS) if (await c.match(f)) n++;
        event.source && event.source.postMessage({ type: 'font-status', cached: n, total: FONTS.length });
      })(),
    );
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase & Co. nie zwischenspeichern
  const scope = new URL(self.registration.scope);
  const path = url.pathname.startsWith(scope.pathname) ? url.pathname.slice(scope.pathname.length) : url.pathname;

  // Seitenaufruf: Netz zuerst (neue Version), sonst gespeicherte App-Hülle
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req);
          return fresh;
        } catch (e) {
          const c = await caches.open(SHELL_CACHE);
          return (await c.match('./index.html')) || (await c.match('./')) || Response.error();
        }
      })(),
    );
    return;
  }

  // Schriften: Cache zuerst, beim ersten Abruf speichern
  if (path.startsWith('fonts/')) {
    event.respondWith(
      (async () => {
        const c = await caches.open(FONT_CACHE);
        const hit = (await c.match(req, { ignoreVary: true })) || (await caches.match(req, { ignoreVary: true }));
        if (hit) return hit;
        const r = await fetch(req);
        if (r.ok) c.put(req, r.clone());
        return r;
      })(),
    );
    return;
  }

  // App-Dateien (mit Hash im Namen, unveränderlich): Cache zuerst
  event.respondWith(
    (async () => {
      const hit = await caches.match(req, { ignoreVary: true });
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok && path.startsWith('assets/')) {
        const c = await caches.open(SHELL_CACHE);
        c.put(req, r.clone());
      }
      return r;
    })(),
  );
});
