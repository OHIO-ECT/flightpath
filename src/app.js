/* =====================================================================
   app: boot and the address bar. Last in load order; nothing else calls
   init. The URL fragment is the network code (#FP1-...), so a link names
   a network, the back button moves between networks, and a reload keeps
   the student on theirs.

   An assignment code (#FPO-..) is never loaded as such: it mints a fresh
   FP1 code at its level and puts that in the address bar, so each student
   who opens the posted link gets a network of their own, and their own
   reloads keep it.

   A1: #edit is not a network but the Scenario Builder (builder.js), which
   takes the page over; moving to or from it reloads the page. At ?try the
   network list is the builder's draft (levels.js), and a banner says so.

   Public API:
     NS.app.init()        -> boot (wired to DOMContentLoaded by the guard below)
     NS.app.go(code)      -> load a code (FP1 or FPO) and put it in the address bar
   ===================================================================== */
(function (NS) {
  'use strict';

  var current = null;

  function setHash(code, replace) {
    var url = location.href.split('#')[0] + '#' + code;
    try {
      if (replace) history.replaceState(null, '', url); else history.pushState(null, '', url);
    } catch (e) { location.hash = code; }
  }

  function go(code, opts) {
    var d = NS.codes.decode(code);
    if (d.error) { NS.ui.banner(NS.render.esc(d.error), 'err', 0); return false; }
    var fresh = false;
    if (d.kind === 'assign') {
      d = NS.codes.decode(NS.codes.random(d.level, d.opts));
      fresh = true;
    }
    if (d.code !== location.hash.slice(1).toUpperCase()) setHash(d.code, (opts && opts.replace) || fresh);
    if (d.code === current) return true;
    current = d.code;
    var res = NS.model.load(d);
    NS.ui.loaded(res);
    if (fresh) {
      var grid = NS.model.gridMode(), ospf = NS.model.ospfMode();
      NS.ui.banner('This is your own ' + NS.render.esc(NS.levels.get(d.level).short) + (grid ? ' + Grid' : '') + (ospf ? ' + OSPF' : '') + ' network, <code>' + d.code +
                   '</code>. Its link is in the address bar; reopen it to come back to your work.' +
                   (grid ? ' Plan each LAN in the <button type="button" class="link-btn" data-action="open-grid">IP Grid</button> first.' : '') +
                   (ospf ? ' Its routers learn their routes by OSPF, once you turn it on.' : ''), 'info', 0);
    }
    return true;
  }

  function init() {
    NS.theme.init();
    if (/^#edit$/i.test(location.hash) && NS.builder) { NS.builder.init(); return; }
    NS.ui.init();
    var hash = location.hash.slice(1);
    if (!hash || !go(hash, { replace: true })) go(NS.codes.random(1, 0), { replace: true });
    if (NS.levels.trying) {
      NS.ui.banner('Trying the Scenario Builder\'s draft. Everything here reads the draft instead of the scenarios file, in this tab only.', 'info', 0);
    } else {
      // A first visit (an assignment link included) opens Getting Started.
      NS.ui.gettingStarted(false);
    }
    window.addEventListener('hashchange', function () {
      var h = location.hash.slice(1);
      if (/^edit$/i.test(h)) { location.reload(); return; }
      if (h && h.toUpperCase() !== current) go(h, { replace: true });
    });
  }

  NS.app = { init: init, go: go };

  if (!window.__skipAppInit) document.addEventListener('DOMContentLoaded', init);
})(window.FlightPath = window.FlightPath || {});
