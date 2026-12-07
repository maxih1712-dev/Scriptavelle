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
    if (mode !== 'full' && mode !== 'short' && mode !== 'first' && mode !== 'off') mode = p.intro === false ? 'off' : 'full';
    if (mode === 'off') return;
    if (sessionStorage.getItem('scriptavelle.intro.shown')) return;
    if (mode === 'first' && localStorage.getItem('scriptavelle.intro.seen')) return;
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
