// Läuft vor allem anderen (synchron im <head>): zentrale Startentscheidung.
// Muss eine eigene Datei sein – die Content-Security-Policy erlaubt keine Inline-Skripte.
//
// Priorität (Scriptavelle 2.1):
//  1. Explizite Routen (#/doc/…, #/konto/…, Auth-Rückleitungen …) bleiben unangetastet,
//     ohne Intro und ohne Weiterleitung.
//  2. Neutraler Start als Web-App (Home-Bildschirm) → direkt die Übersicht.
//  3. Neutraler Start im Browser mit eigener Arbeit, früherem Editorstart oder
//     gespeicherter Sitzung → Übersicht.
//  4. Echter Erstbesuch im Browser → Intro höchstens einmal pro Speicherbereich.
// Die Gegenstücke in der App liegen in src/start.ts (Marker setzen, asynchrone Prüfung).
(function () {
  var d = document.documentElement;
  var ls = null;
  var ss = null;
  try {
    ls = window.localStorage;
  } catch (e) {}
  try {
    ss = window.sessionStorage;
  } catch (e) {}
  var get = function (s, k) {
    try {
      return s ? s.getItem(k) : null;
    } catch (e) {
      return null;
    }
  };
  var put = function (s, k, v) {
    try {
      if (s) s.setItem(k, v);
    } catch (e) {}
  };
  try {
    var hash = location.hash.replace(/^#\/?/, '');
    if (/access_token|refresh_token|error_description|type=recovery/.test(hash)) return;
    var neutral = hash === '' || hash.charAt(0) === '?';
    if (!neutral) return;

    var standalone = false;
    try {
      standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    } catch (e) {}
    var returning = !!(get(ls, 'scriptavelle.used') || get(ls, 'scriptavelle.auth') || get(ss, 'scriptavelle.auth') || get(ls, 'schreibblatt.v1'));

    var intro = function () {
      if (/[?&]nointro\b/.test(location.search)) return;
      var p = {};
      try {
        p = JSON.parse(get(ls, 'scriptavelle.prefs.v1') || '{}') || {};
      } catch (e) {}
      var mode = p.introMode;
      if (mode !== 'auto' && mode !== 'full' && mode !== 'short' && mode !== 'first' && mode !== 'off') mode = p.intro === false ? 'off' : 'auto';
      // „vollständig/kurz“ gilt nur als bewusste Wahl (introSet); sonst einmaliges Intro
      var chosen = p.introSet === true && p.introV === 2 && (mode === 'full' || mode === 'short');
      var variant = mode === 'short' ? 'short' : 'full';
      if (!p.introSet) {
        // Vorgabe des Owners (zuletzt geladene Betriebskonfiguration): nur aus/kurz/voll für den Erstbesuch
        try {
          var rc = JSON.parse(get(ls, 'scriptavelle.remoteConfig.v1') || '{}') || {};
          if (rc.introDefault === 'off') mode = 'off';
          else if (rc.introDefault === 'short') variant = 'short';
        } catch (e) {}
      }
      if (mode === 'off') return;
      if (get(ss, 'scriptavelle.intro.shown')) return;
      if (!chosen && (returning || get(ls, 'scriptavelle.intro.seen'))) return;
      put(ss, 'scriptavelle.intro.shown', '1');
      put(ls, 'scriptavelle.intro.seen', '1');
      // Ohne beschreibbaren Speicher nur zeigen, wenn wenigstens die Sitzung es sich merkt
      if (!get(ss, 'scriptavelle.intro.shown') && !get(ls, 'scriptavelle.intro.seen')) return;
      d.setAttribute('data-intro', variant);
      // Notbremse, falls die App gar nicht startet
      setTimeout(function () {
        if (!document.querySelector('.cine-intro')) d.removeAttribute('data-intro');
      }, 15000);
    };
    if (!standalone) intro();
    if (standalone || returning) {
      // Übersicht ohne zusätzlichen Verlaufseintrag
      try {
        history.replaceState(null, '', location.pathname + location.search + '#/start');
      } catch (e) {
        location.hash = '#/start';
      }
      return;
    }

  } catch (e) {}
})();
