// Night Shift for the page: by the reader's clock, blend day -> dusk -> night.
// Day is white; dusk is warm paper; night is warm charcoal (never black).
// Preview any hour with ?hour=22 (or 22.5).
(function () {
  var P = {
    day:   { bg: '#ffffff', fg: '#111111', soft: '#555555', faint: '#999999', rule: '#111111', hair: '#e3e3e3', link: '#1739c9', visited: '#6b2fa8' },
    dusk:  { bg: '#f6eddf', fg: '#2a2219', soft: '#6a5c4b', faint: '#a08f78', rule: '#2a2219', hair: '#e6d8c2', link: '#2f45a8', visited: '#7a3f8f' },
    eve:   { bg: '#38322b', fg: '#ece1ce', soft: '#bfb19a', faint: '#8f826f', rule: '#d2c4ac', hair: '#4b433a', link: '#b0bdea', visited: '#cfaedb' },
    night: { bg: '#2a2520', fg: '#e8dcc8', soft: '#b5a68f', faint: '#857867', rule: '#c9bba3', hair: '#3d362e', link: '#a9b6e6', visited: '#c9a6d6' },
  };
  // [hour, palette]. Between stops colours blend; two stops at the same hour are a clean switch
  // (light <-> dark), because blending light into dark passes through unreadable grey.
  var STOPS = [[0, 'night'], [5.5, 'night'], [5.5, 'dusk'], [7, 'day'], [17.5, 'day'], [19, 'dusk'],
               [21, 'dusk'], [21, 'eve'], [23, 'night'], [24, 'night']];

  function hex(c) { return [1, 3, 5].map(function (i) { return parseInt(c.slice(i, i + 2), 16); }); }
  function mix(a, b, t) {
    var x = hex(a), y = hex(b);
    return 'rgb(' + x.map(function (v, i) { return Math.round(v + (y[i] - v) * t); }).join(',') + ')';
  }
  function smooth(t) { return t * t * (3 - 2 * t); }

  function hourNow() {
    var q = new URLSearchParams(location.search).get('hour');
    if (q !== null && !isNaN(+q)) return ((+q % 24) + 24) % 24;
    var d = new Date();
    return d.getHours() + d.getMinutes() / 60;
  }

  function apply() {
    var h = hourNow(), i = 0;
    while (i < STOPS.length - 2 && h >= STOPS[i + 1][0]) i++;
    var a = STOPS[i], b = STOPS[i + 1];
    var t = b[0] === a[0] ? 1 : smooth(Math.min(1, Math.max(0, (h - a[0]) / (b[0] - a[0]))));
    var from = P[a[1]], to = P[b[1]], root = document.documentElement.style;
    for (var k in from) root.setProperty('--' + k, mix(from[k], to[k], t));
    // How "night" it is, 0..1, for images and the browser's own controls.
    var dark = { eve: 0.8, night: 1 };
    var n = (dark[a[1]] || 0) * (1 - t) + (dark[b[1]] || 0) * t;
    var w = n + ((a[1] === 'dusk' ? 1 - t : 0) + (b[1] === 'dusk' ? t : 0)) * 0.5;
    root.setProperty('--img', w > 0.01 ? 'brightness(' + (1 - 0.15 * n).toFixed(3) + ') sepia(' + (0.18 * w).toFixed(3) + ')' : 'none');
    root.setProperty('color-scheme', n > 0.5 ? 'dark' : 'light');
  }

  // ?hour=cycle: run through a whole day in ~24 s, with the hour shown in a corner.
  if (new URLSearchParams(location.search).get('hour') === 'cycle') {
    var start = performance.now(), tag;
    hourNow = function () { return ((performance.now() - start) / 1000 + 12) % 24; };
    (function tick() {
      apply();
      if (!tag && document.body) {
        tag = document.createElement('div');
        tag.style.cssText = 'position:fixed;right:12px;bottom:12px;font:12px/1 var(--sans);padding:6px 8px;background:var(--fg);color:var(--bg)';
        document.body.appendChild(tag);
      }
      if (tag) { var h = hourNow(); tag.textContent = String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.floor((h % 1) * 60)).padStart(2, '0'); }
      requestAnimationFrame(tick);
    })();
    return;
  }

  apply();
  setInterval(apply, 60 * 1000);
})();
