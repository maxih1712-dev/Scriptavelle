// Läuft vor allem anderen (synchron im <head>): Entscheidet, ob die Eröffnungsanimation
// gezeigt wird, und deckt die Seite bis dahin schwarz ab, damit nichts durchscheint.
// Muss eine eigene Datei sein – die Content-Security-Policy erlaubt keine Inline-Skripte.
(function () {
  try {
    var d = document.documentElement;
    if (/[?&]nointro\b/.test(location.search)) return;
    if (/access_token|refresh_token|error_description|type=recovery|^#\/auth/.test(location.hash)) return;
    var p = {};
    try {
      p = JSON.parse(localStorage.getItem('scriptavelle.prefs.v1') || '{}') || {};
    } catch (e) {}
    var mode = p.introMode;
    if (mode !== 'auto' && mode !== 'full' && mode !== 'short' && mode !== 'first' && mode !== 'off') mode = p.intro === false ? 'off' : 'auto';
    // früher war „full“ nur der Standard (siehe src/data/prefs.ts)
    if (mode === 'full' && p.introV !== 2) mode = 'auto';
    // ohne eigene Wahl gilt die Vorgabe des Owners (zuletzt geladene Betriebskonfiguration)
    if (!p.introSet) {
      try {
        var rc = JSON.parse(localStorage.getItem('scriptavelle.remoteConfig.v1') || '{}') || {};
        if (rc.introDefault === 'full' || rc.introDefault === 'short' || rc.introDefault === 'off') mode = rc.introDefault;
      } catch (e) {}
    }
    if (mode === 'off') return;
    if (sessionStorage.getItem('scriptavelle.intro.shown')) return;
    var seen = localStorage.getItem('scriptavelle.intro.seen');
    if (mode === 'first' && seen) return;
    // automatisch: beim ersten Besuch vollständig, danach die Kurzfassung
    if (mode === 'auto') mode = seen ? 'short' : 'full';
    sessionStorage.setItem('scriptavelle.intro.shown', '1');
    try {
      localStorage.setItem('scriptavelle.intro.seen', '1');
    } catch (e) {}
    d.setAttribute('data-intro', mode === 'short' ? 'short' : 'full');
    // Notbremse, falls die App gar nicht startet
    setTimeout(function () {
      if (!document.querySelector('.cine-intro')) d.removeAttribute('data-intro');
    }, 15000);
  } catch (e) {}
})();
