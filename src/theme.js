/* =====================================================================
   theme: light / dark / auto, the house cycle (auto to dark to light and
   back), following ENE's Layout module: auto tracks the OS
   prefers-color-scheme, and the applied scheme rides on body.dark so the
   token overrides in styles.css take effect. The first-run default is
   LIGHT; a stored choice of any of the three wins.

   The only module besides model.js and builder.js that touches localStorage, and only
   flightpath.-prefixed keys, so the Izzy rule (a Firefox reload resets the
   application's preferences to their defaults) can never wipe a sibling
   tool on the shared docroot origin.

   Public API:
     NS.theme.init()          -> Firefox reset, then apply the stored theme
     NS.theme.theme()         -> 'auto' | 'light' | 'dark'
     NS.theme.cycle()         -> the new mode
     NS.theme.label(mode)     -> 'Auto' | 'Dark' | 'Light'
     NS.theme.isDark()        -> what body.dark should be right now
     NS.theme.clearLocal()    -> removes FlightPath's keys, back to defaults
     NS.theme.motion()        -> 'full' | 'reduced' | 'off' (W4): 'full' until one is chosen,
                                 whatever the system says (the user, 2026-11-03)
     NS.theme.cycleMotion()   -> full to reduced to off and round; the new one
     NS.theme.traffic()       -> 'on' | 'off' (W4): the background traffic; toggleTraffic()
     NS.theme.KEY, NS.theme.DEFAULT_THEME
   ===================================================================== */
(function (NS) {
  'use strict';

  var KEY = 'flightpath.theme', MOTION_KEY = 'flightpath.motion', TRAFFIC_KEY = 'flightpath.traffic';
  var MOTIONS = ['full', 'reduced', 'off'];
  var DEFAULT_THEME = 'light';
  var CYCLE = ['auto', 'dark', 'light'];
  var LABELS = { auto: 'Auto', dark: 'Dark', light: 'Light' };
  var cur = DEFAULT_THEME;

  function read() {
    try { var v = window.localStorage.getItem(KEY); return CYCLE.indexOf(v) >= 0 ? v : DEFAULT_THEME; } catch (e) { return DEFAULT_THEME; }
  }

  function write(v) { try { window.localStorage.setItem(KEY, v); } catch (e) { /* private window */ } }

  function isDark() {
    if (cur === 'dark') return true;
    if (cur === 'light') return false;
    try { return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); } catch (e) { return false; }
  }

  function apply() {
    document.body.classList.toggle('dark', isDark());
    var badges = document.querySelectorAll('[data-role="theme-state"]');
    for (var i = 0; i < badges.length; i++) badges[i].textContent = LABELS[cur];
  }

  function cycle() {
    cur = CYCLE[(CYCLE.indexOf(cur) + 1) % CYCLE.length];
    write(cur);
    apply();
    return cur;
  }

  // ---- W4: animations and the background traffic ---------------------------------------
  function get(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* private window */ } }

  function motion() {
    var v = get(MOTION_KEY);
    return MOTIONS.indexOf(v) >= 0 ? v : 'full';
  }

  function cycleMotion() { var v = MOTIONS[(MOTIONS.indexOf(motion()) + 1) % MOTIONS.length]; put(MOTION_KEY, v); return v; }

  function traffic() { return get(TRAFFIC_KEY) === 'off' ? 'off' : 'on'; }

  function toggleTraffic() { var v = traffic() === 'on' ? 'off' : 'on'; put(TRAFFIC_KEY, v); return v; }

  function clearLocal() {
    try {
      window.localStorage.removeItem(KEY);
      window.localStorage.removeItem(MOTION_KEY);
      window.localStorage.removeItem(TRAFFIC_KEY);
      if (NS.model) window.localStorage.removeItem(NS.model.KEY);
      if (NS.builder) window.localStorage.removeItem(NS.builder.KEY);
    } catch (e) { /* storage off */ }
    cur = DEFAULT_THEME;
    apply();
  }

  function isFirefox() { return /Firefox\//.test(navigator.userAgent); }

  // The Firefox rule resets preferences, never a student's work: the
  // saved routes survive the reload. Clear Local Data removes both.
  function init() {
    if (isFirefox()) {
      try { [KEY, MOTION_KEY, TRAFFIC_KEY].forEach(function (k) { window.localStorage.removeItem(k); }); } catch (e) { /* storage off */ }
    }
    cur = read();
    apply();
    try {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { if (cur === 'auto') apply(); });
    } catch (e) { /* old browser: auto just follows the first paint */ }
  }

  NS.theme = {
    init: init, theme: function () { return cur; }, cycle: cycle,
    label: function (m) { return LABELS[m || cur]; }, isDark: isDark, clearLocal: clearLocal,
    motion: motion, cycleMotion: cycleMotion, traffic: traffic, toggleTraffic: toggleTraffic,
    KEY: KEY, DEFAULT_THEME: DEFAULT_THEME
  };
})(window.FlightPath = window.FlightPath || {});
