/* =====================================================================
   ui: every handler and all interaction state. Render is pure; this
   module decides when to call it and wires the canvas, the windows (the
   router window, PC terminals and sniffers), the dock, the goal meter,
   the banners and the dialogs.

   Canvas gestures work the same for a mouse, a pen and a finger, through
   pointer events: drag an icon to move it, drag a device's name to move
   just the name (U2), drag empty space to pan, wheel or pinch to zoom,
   double-click or double-tap a device to open it and a wire to sniff it. A mouse shows a device's card on hover and a menu on
   right-click; a finger gets both from a long press (the card on a
   device, the menu on a wire). The windows float over the canvas, as
   ENE's consoles do, so the packet balls stay in view, and a terminal or
   a sniffer can be docked along the bottom.

   W1, accessibility: opening a router or a sniffer puts focus in it, and a
   redraw puts it back on the device that had it; a dialog makes the rest of
   the page inert while it is open; the router window's tabs take Left,
   Right, Home and End; Escape puts the hover card away first, and the card
   stays while the pointer moves onto it; the Paths count, each banner and
   an IP Grid row's problem are announced (#sr-status); the menus, the
   Scenarios drawer and the Paths list close when focus leaves them, and
   opened from the keyboard they put focus on their first item; the canvas
   menu takes the arrow keys. Clear All Local Data asks first.

   W2 to W12, the rest of the audit: closing a dialog, a window, a drawer, a
   flyout or the canvas menu gives focus back to what opened it (a device
   by its id, a hidden drawer's item by the drawer's button); the canvas and
   its LANs and devices are named for a screen reader; Settings has
   Animations (Full, Reduced, Off) and Background Traffic (On, Off); a device
   that takes focus under a window is panned clear of it; the canvas pans
   with the arrow keys and the pan buttons, a focused device moves with the
   arrow keys, its menu's Move places it with the next click or tap, and a
   window's title bar moves it with the arrow keys; a banner holding a
   button stays until it is closed, and any other pauses while the pointer
   or focus is on it.

   W16: each wire takes focus after the devices; Enter sniffs it, Shift+F10
   opens its menu, and focus shows its card. W15: the dock has two modes,
   Consoles (the docked windows) and the Topology Summary (summary.js); a
   row the keyboard reaches picks its device (or lights its LAN's wires) on
   the canvas, panned into view, and opens it or its menu as the canvas does.

   R1: the router window's VyOS tab lists the commands that give the router
   the routes it has now (show.routeCommands, inside configure, commit and
   save), follows every routing change, and copies them.

   Public API:
     NS.ui.init()                -> wire the page (once)
     NS.ui.loaded(result)        -> after model.load: redraw, fit, close the windows
     NS.ui.banner(html, kind, ms) -> show a message over the canvas
     NS.ui.openRouter(id, tab), closeRouter(), openPc(id), openSniffer(lanId)
     NS.ui.fit()                 -> zoom to show the whole network
     NS.ui.copy(text, what)      -> clipboard, with a banner either way
     NS.ui.modal(id, open)       -> show or hide a dialog
     NS.ui.openGrid()            -> the IP Grid dialog (the student's editor in a grid network)
     NS.ui.gettingStarted(force) -> the Getting Started card (first visit, or forced)
     NS.ui.statusText(status)    -> what a goal's ping status means, in words
     NS.ui.terms(), sniffers()   -> the open terminals and captures (tests)
   ===================================================================== */
(function (NS) {
  'use strict';

  var net = NS.net;
  var $ = function (id) { return document.getElementById(id); };
  var view = { k: 1, tx: 0, ty: 0 };
  var layers = null, svg = null, vp = null;
  var selected = null, routerId = null, routerTab = 'routes';
  var terms = {}, sniffs = {};
  var lastGoalsAllOk = null, bannerTimer = null, viewTouched = false;
  // U1: when a long press opened something, and how the last press began.
  var longPressAt = 0, ghostAt = 0, lastPointerType = 'mouse';
  // W1: whether the click being handled came from the keyboard (Enter or Space),
  // the card's grace timer, and the last Paths count announced.
  var keyClick = false, tipTimer = null, saidPaths = null, sayTimer = null;
  // W2: what had focus when each thing opened; W8: the device a Move is placing;
  // W12: the banner's time; and whether the last input was the keyboard.
  var cameFrom = {}, placing = null, bannerMs = 0, lastKey = false, scenFrom = null;
  // W15: what the dock shows, and the LAN whose wires a Topology Summary row lights.
  var dockMode = 'consoles', hlLan = null;
  // The Grid and OSPF options in the menu: the network on screen's, or for a
  // handout exercise (which has none) the ones the next new network gets.
  var prefOpts = 0;
  var DOUBLE_MS = 350, LONG_MS = 520, SLOP = 5;
  var WELCOME_KEY = 'flightpath.welcome';

  function nw() { return NS.model.effective(); }
  function addr(n) { return n === null || n === undefined ? '' : NS.engine.fmt(n); }
  function esc(s) { return NS.render.esc(s); }
  function nameOf(id) { var d = nw().devById[id]; return d ? d.name : id; }
  // V2: the IPv6 network: the dual stack one's IPv6 face, or the whole network when it is IPv6 only.
  function face6() { return NS.model.v6Only() ? nw() : nw().v6; }
  var V6_WORDS = { Off: 'IPv4 only', On: 'IPv6 only', Dual: 'IPv4 and IPv6, dual stack' };
  function v6State(o) { return !(o & NS.codes.OPT_V6) ? 'Off' : (o & NS.codes.OPT_V6ONLY) ? 'On' : 'Dual'; }

  // ---- W1: what a screen reader is told ------------------------------------------
  function announce(text) {
    var r = $('sr-status');
    if (!r) return;
    r.textContent = '';
    setTimeout(function () { r.textContent = text; }, 60);
  }

  function textOf(html) { var t = document.createElement('div'); t.innerHTML = html; return t.textContent; }

  // The first thing in el a keyboard user can press, shown.
  function focusFirst(el) {
    var all = el.querySelectorAll('button:not([disabled]), a[href], input:not([disabled])');
    for (var i = 0; i < all.length; i++) if (all[i].offsetParent !== null) { all[i].focus({ preventScroll: true }); return; }
  }

  // ---- W2: focus goes back where it came from ---------------------------------------
  function visible(el) { return !!el && el.offsetParent !== null; }

  function remember(key) {
    var a = document.activeElement, t = a && svg.contains(a) ? targetOf(a) : {};
    var row = a && a.closest && a.closest('#topo-summary tr.ts-row');
    cameFrom[key] = !a || a === document.body ? null :
      { el: a, dev: t.link ? null : t.dev || null, link: t.link || null, row: row ? row.getAttribute('data-key') : null };
  }

  // A device or a wire (W16) by its new node (a redraw replaces it), a
  // Topology Summary row (W15) by its key, an item of a drawer that has
  // closed by the drawer's button, anything else as it was.
  function backTo(r) {
    if (!r) return null;
    if (r.dev) return lastKey ? layers.devices.querySelector('g.dev[data-id="' + r.dev + '"]') : null;
    if (r.link) return lastKey ? layers.wires.querySelector('.wire-key[data-link="' + r.link + '"]') : null;
    var el = r.el;
    if (r.row && !document.contains(el)) return NS.summary.rowEl(r.row);
    if (!document.contains(el)) return null;
    if (el.closest('#menu') && $('menu').classList.contains('hidden')) return $('menu-btn');
    if (el.closest('#scen-drawer') && $('scen-drawer').classList.contains('hidden')) return visible($('scen-btn')) ? $('scen-btn') : $('level-badge');
    if (el.closest('#goals-pop') && $('goals-pop').classList.contains('hidden')) return $('goal-meter');
    return el;
  }

  // Only when focus was in what closed, or fell to the page: never taken from where it was moved.
  function giveBack(key, from) {
    var r = cameFrom[key], a = document.activeElement;
    delete cameFrom[key];
    if (a && a !== document.body && !(from && from.contains(a))) return;
    var t = backTo(r);
    if (t) t.focus({ preventScroll: true });
  }

  // ---- banner ----------------------------------------------------------------
  // W12: one holding a button stays until it is closed; any other pauses while the pointer or focus is on it.
  function banner(html, kind, ms) {
    announce(textOf(html));
    var b = $('banner');
    b.innerHTML = html + '<button type="button" class="banner-x" data-action="close-banner" aria-label="Close">&#10005;</button>';
    b.className = 'banner ' + (kind || 'info');
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = null;
    bannerMs = /<button/i.test(html) ? 0 : (ms || 0);
    if (bannerMs) bannerTimer = setTimeout(function () { bannerTimer = null; b.classList.add('hidden'); }, bannerMs);
  }

  function holdBanner(on) {
    var b = $('banner');
    if (on) { if (bannerTimer) { clearTimeout(bannerTimer); bannerTimer = null; } return; }
    if (bannerMs && !bannerTimer && !b.classList.contains('hidden')) bannerTimer = setTimeout(function () { bannerTimer = null; b.classList.add('hidden'); }, bannerMs);
  }

  // ---- clipboard -----------------------------------------------------------------
  // A block's copy (R1, the VyOS tab) names what it copied instead of
  // printing it, and where the browser will not copy, selects the block for
  // Ctrl+C.
  function copy(text, what, block) {
    function done(ok) {
      if (block) {
        if (!ok) {
          var r = document.createRange(), s = window.getSelection();
          r.selectNodeContents(block); s.removeAllRanges(); s.addRange(r);
        }
        banner(ok ? 'Copied ' + esc(what) + '.' : 'This browser would not copy ' + esc(what) + ', so they are selected: press Ctrl+C (Command+C on a Mac).',
               ok ? 'ok' : 'info', ok ? 4000 : 0);
        return;
      }
      banner(ok ? 'Copied ' + esc(what) + ': <code>' + esc(text) + '</code>' : 'Copy this ' + esc(what) + ': <code>' + esc(text) + '</code>', ok ? 'ok' : 'info', ok ? 4000 : 0);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallback(text)); });
    } else done(fallback(text));
  }

  function fallback(text) {
    var t = document.createElement('textarea');
    t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(t);
    return ok;
  }

  // ---- view (pan and zoom) -----------------------------------------------------
  function applyView() { vp.setAttribute('transform', 'translate(' + view.tx + ',' + view.ty + ') scale(' + view.k + ')'); }

  function fit() {
    var b = NS.render.bounds(nw()), r = svg.getBoundingClientRect(), pad = 24;
    if (!r.width || !r.height) return;
    var k = Math.min((r.width - pad * 2) / b.w, (r.height - pad * 2) / b.h, 1.4);
    view.k = Math.max(0.25, k);
    view.tx = (r.width - b.w * view.k) / 2 - b.x * view.k;
    view.ty = (r.height - b.h * view.k) / 2 - b.y * view.k;
    applyView();
  }

  function zoomAt(f, sx, sy) {
    viewTouched = true;
    var k = Math.max(0.25, Math.min(4, view.k * f));
    view.tx = sx - (sx - view.tx) * (k / view.k);
    view.ty = sy - (sy - view.ty) * (k / view.k);
    view.k = k;
    applyView();
  }

  function local(ev) { var r = svg.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; }

  // ---- drawing ---------------------------------------------------------------
  function redraw() {
    var hl = [];
    if (selected) {
      var d = nw().devById[selected];
      if (d) d.ifaces.forEach(function (f) { hl.push(f.lan); });
    }
    if (hlLan && hl.indexOf(hlLan) < 0) hl.push(hlLan);
    // W1: drawing replaces every device (and W16 every wire), so the one with focus gets it back.
    var a = document.activeElement, had = a && svg.contains(a) ? targetOf(a) : {};
    NS.render.draw(layers, nw(), { selected: selected, highlight: hl, sniffed: Object.keys(sniffs) });
    if ((had.dev || had.link) && (!document.activeElement || document.activeElement === document.body)) {
      var g = had.link ? layers.wires.querySelector('.wire-key[data-link="' + had.link + '"]') :
                         layers.devices.querySelector('g.dev[data-id="' + had.dev + '"]');
      if (g) g.focus({ preventScroll: true });
    }
    if (NS.summary) NS.summary.refresh(false);
  }

  function updateToolbar() {
    var b = NS.model.base();
    // The full name, and L1 to L4 alone on a phone, where the toolbar is tight.
    $('level-badge').innerHTML = '<span class="badge-full">' + esc(b.def.short) + '</span><span class="badge-short">' +
      (b.fixed ? 'Ex ' + b.fixed : b.def.badge || 'L' + b.level) + '</span>' + (NS.model.gridMode() ? ' + Grid' : '') +
      (NS.model.ospfMode() ? ' + OSPF' : '') + (NS.model.v6Only() ? ' + IPv6 Only' : NS.model.v6Mode() ? ' + Dual Stack' : '');
    $('code-chip').textContent = b.code;
    $('code-chip').setAttribute('aria-label', 'Copy code ' + b.code);
    svg.setAttribute('aria-label', 'The network, ' + b.def.short + ', code ' + b.code + '. Arrow keys pan it, plus and minus zoom; Tab goes to its devices, then its wires. The Topology Summary in the dock lists them all.');
    document.title = 'FlightPath ' + b.code + ' | Interactive Zone @ ECT';
  }

  // ---- goals -------------------------------------------------------------------
  var STATUS = {
    reply: 'works',
    timeout: 'no reply: a packet is lost on the way there or on the way back',
    'net-unreach': 'Destination Net Unreachable: a router has no route for it',
    'host-unreach': 'Destination Host Unreachable: a next hop nobody answers',
    'local-host-unreach': 'Destination Host Unreachable: its gateway does not answer',
    ttl: 'Time to live exceeded: the packet goes round in a loop',
    'no-route': 'the PC has no address (its router has none on that LAN)',
    'no-address': 'the other PC has no address (its router has none on that LAN)'
  };
  function statusText(s) { return STATUS[s] || s; }

  function ospfCount() {
    var n = 0;
    nw().devices.forEach(function (d) {
      if (d.type === 'router') NS.engine.table(nw(), d.id).forEach(function (r) { if (r.type === 'O' && r.selected) n++; });
    });
    return n;
  }

  function staticCount() {
    var n = 0;
    nw().devices.forEach(function (d) {
      if (d.type === 'router') d.routes.forEach(function (r) { if (r.prefix !== 0) n++; });
      if (d.type === 'router' && nw().v6) NS.model.routes6(d.id).forEach(function (r) { if (r.prefix !== 0) n++; });
    });
    return n;
  }

  // G1: in a grid network every LAN's row is a goal too, ahead of the paths.
  function gridGoals() {
    if (!NS.model.gridMode()) return [];
    return NS.model.gridRows().map(function (r) {
      var why = r.netError || r.warn || r.gwError ||
                (!r.netText ? 'not filled in yet' : r.gateway === null ? 'no gateway yet' : 'planned');
      return { label: r.lan + ' in the IP Grid', ok: r.done, why: why };
    });
  }

  function goalItem(x, attrs, why) {
    return '<li class="' + (x.ok ? 'ok' : 'bad') + '"><button type="button" ' + attrs + '>' +
      '<span class="goal-mark" aria-hidden="true">' + (x.ok ? '&#10003;' : '&#10007;') + '</span>' +
      '<span class="goal-label">' + esc(x.label) + '</span>' +
      '<span class="goal-why">' + esc(why) + '</span></button></li>';
  }

  function setGoals(open) {
    var p = $('goals-pop'), had = !p.classList.contains('hidden') && p.contains(document.activeElement);
    $('goals-pop').classList.toggle('hidden', !open);
    if (!open && had) $('goal-meter').focus({ preventScroll: true });
    $('goal-meter').setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function updateGoals(announce) {
    var grid = NS.model.gridMode(), gg = gridGoals(), g = NS.engine.goals(nw());
    var total = gg.length + g.length;
    var okN = gg.concat(g).filter(function (x) { return x.ok; }).length;
    var m = $('goal-meter');
    m.querySelector('[data-role="goal-text"]').textContent = (grid ? 'Goals ' : 'Paths ') + okN + ' of ' + total;
    m.classList.toggle('all', okN === total);
    m.classList.toggle('none', okN === 0);
    $('goals-head').textContent = (grid ? 'Plan every LAN in the IP Grid; then e' : 'E') + 'very PC has to reach every other PC and ' +
      (NS.model.v6Only() ? '2001:4860:4860::8888 (8.8.8.8\'s IPv6 address)' : '8.8.8.8') +
      (NS.model.ospfMode() ? ', by turning OSPF on' : '') + (nw().v6 ? ', over IPv4 and again over IPv6 (2001:4860:4860::8888 is 8.8.8.8\'s)' : '') +
      (grid ? '. Click a row to open it.' : '. Click a path to ping it.');
    $('goals-list').innerHTML = gg.map(function (x) { return goalItem(x, 'data-action="open-grid"', x.why); }).join('') +
      g.map(function (x, i) { return goalItem(x, 'data-action="replay-goal" data-goal="' + i + '"', statusText(x.status)); }).join('');
    var all = okN === total;
    // W1: a change in the count is announced, a moment after the edit; the banner says it when all work.
    var said = okN + '/' + total;
    if (announce && said !== saidPaths && !all) {
      if (sayTimer) clearTimeout(sayTimer);
      sayTimer = setTimeout(function () { sayTimer = null; announce_('Paths: ' + okN + ' of ' + total + ' work.'); }, 700);
    }
    saidPaths = said;
    if (announce && all && lastGoalsAllOk === false) {
      var n = staticCount(), o = ospfCount();
      banner('<strong>' + (grid ? 'Your IP Grid and every path work.' : 'Every path works.') + '</strong> ' +
             (o ? 'OSPF installed ' + o + ' route' + (o === 1 ? '' : 's') + ' across your routers' + (n ? ', beside ' + n + ' static' : '') + '. ' :
                  'Your routers use ' + n + ' static route' + (n === 1 ? '' : 's') + ' between them (default routes not counted). ') +
             'Try a traceroute to see the way each packet goes.', 'ok', 0);
    }
    lastGoalsAllOk = all;
    return gg.concat(g);
  }

  function announce_(t) { announce(t); }

  function replayGoal(i) {
    var g = NS.engine.goals(nw())[i];
    if (!g) return;
    setGoals(false);
    openPc(g.from);
    var t = terms[g.from];
    if (t && !t.busy()) t.run('ping ' + (g.family === 6 ? '-6 ' : '') + '-c 1 ' + addr(g.ip));
  }

  // ---- animation hooks for the terminals ---------------------------------------
  function delay(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function errMeta(meta, status) {
    var m = {};
    for (var k in meta) m[k] = meta[k];
    m.err = status === 'local-host-unreach' ? 'host-unreach' : status;
    return m;
  }

  function animatePing(n, res, job, meta) {
    var P = NS.packets;
    meta = meta || {};
    if (res.status === 'no-route') return Promise.resolve();
    if (res.status === 'local-host-unreach' && !res.fwd.length) { P.flash(n, res.origin, 'err'); return delay(300); }
    return P.fly(n, res.fwd, 'request', job, meta).then(function () {
      if (job.aborted) return;
      if (res.internet) return P.sink(n, 'NET', 'request', job);
    }).then(function () {
      if (job.aborted) return;
      if (res.status === 'reply') return P.fly(n, res.rev, 'reply', job, meta);
      if (res.status === 'timeout') {
        if (res.rev && res.rev.length) return P.fly(n, res.rev, 'reply', job, meta).then(function () { return P.lost(n, res.lostAt, job); });
        return P.lost(n, res.lostAt || res.endAt, job);
      }
      P.flash(n, res.errorAt, 'err');
      return P.fly(n, res.rev, 'error', job, errMeta(meta, res.status)).then(function () { if (res.lostAt) return P.lost(n, res.lostAt, job); });
    });
  }

  function animateTrace(n, h, job, meta) {
    var P = NS.packets;
    meta = meta || {};
    return P.fly(n, h.probe, 'request', job, meta).then(function () {
      if (job.aborted) return;
      if (h.cloud) return P.sink(n, 'NET', 'request', job);
    }).then(function () {
      if (job.aborted) return;
      if (!h.back.length) {
        if (!h.ok) return P.lost(n, h.at, job);
        return;
      }
      if (!h.final) P.flash(n, h.at, h.mark ? 'err' : 'ttl');
      var kind = h.mark ? 'error' : (h.final ? 'reply' : 'ttl');
      return P.fly(n, h.back, kind, job, meta).then(function () {
        if (!h.ok) return P.lost(n, h.back[h.back.length - 1].to, job);
      });
    });
  }

  var hooks = { animatePing: animatePing, animateTrace: animateTrace };

  // ---- the dock -------------------------------------------------------------------
  // The dock folds to its tab bar (the default); docking a window opens it,
  // and it folds again when the last docked window leaves. The view refits
  // when the canvas height changes, unless the student has panned or zoomed.
  function setDock(open) {
    var was = !document.body.classList.contains('bottom-collapsed');
    document.body.classList.toggle('bottom-collapsed', !open);
    var t = $('bottom-toggle');
    t.innerHTML = open ? '&#9662;' : '&#9652;';
    t.setAttribute('aria-expanded', open ? 'true' : 'false');
    t.title = open ? 'Fold the dock away' : 'Open the dock';
    if (was !== open && !viewTouched) window.requestAnimationFrame(fit);
  }

  // W15: the dock shows the docked windows (Consoles) or the Topology
  // Summary. Choosing the summary opens the dock; a docked window brought to
  // the front goes back to Consoles; the dock folds when the last docked
  // window leaves only while it shows Consoles.
  function setDockMode(m, open) {
    dockMode = m === 'summary' ? 'summary' : 'consoles';
    document.body.classList.toggle('dock-summary', dockMode === 'summary');
    $('topo-summary').classList.toggle('hidden', dockMode !== 'summary');
    Array.prototype.forEach.call(document.querySelectorAll('#bottom-mode [role="tab"]'), function (b) {
      var on = b.getAttribute('data-mode') === dockMode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    if (dockMode !== 'summary' && hlLan) { hlLan = null; redraw(); }
    NS.summary.show(dockMode === 'summary');
    if (open) setDock(true);
  }

  function setupDockModes() {
    var bar = $('bottom-mode');
    bar.addEventListener('click', function (ev) {
      var b = ev.target.closest('[role="tab"]');
      if (b) setDockMode(b.getAttribute('data-mode'), true);
    });
    // The tab pattern: Left and Right (Home, End) move between the two, and choose.
    bar.addEventListener('keydown', function (ev) {
      var tabs = Array.prototype.slice.call(bar.querySelectorAll('[role="tab"]')), i = tabs.indexOf(document.activeElement);
      if (i < 0) return;
      var j = ev.key === 'ArrowRight' ? (i + 1) % tabs.length : ev.key === 'ArrowLeft' ? (i + tabs.length - 1) % tabs.length :
              ev.key === 'Home' ? 0 : ev.key === 'End' ? tabs.length - 1 : -1;
      if (j < 0) return;
      ev.preventDefault();
      setDockMode(tabs[j].getAttribute('data-mode'), true);
      tabs[j].focus();
    });
    NS.summary.init({
      host: $('topo-summary'),
      nw: nw,
      selected: function () { return selected; },
      onPick: summaryPick,
      onOpen: function (r) {
        if (r.kind === 'dev') {
          if (nw().devById[r.dev].type === 'cloud') { var rc = NS.summary.rowEl(r.key).getBoundingClientRect(); showMenu({ dev: r.dev }, rc.left + 24, rc.bottom); }
          else openDevice(r.dev);
        } else if (r.lan) openSniffer(r.lan);
      },
      onMenu: function (r, x, y) { showMenu(r.kind === 'dev' ? { dev: r.dev } : { lan: r.lan }, x, y); }
    });
  }

  // A row's device is picked on the canvas and brought into view; a LAN's row
  // lights that LAN's wires instead.
  function summaryPick(r) {
    var dev = r.kind === 'lan' ? null : r.dev;
    hlLan = r.kind === 'lan' ? r.lan : null;
    selected = dev;
    redraw();
    if (dev) bringIntoView(dev);
  }

  function bringIntoView(id) {
    var g = layers.devices.querySelector('g.dev[data-id="' + id + '"]');
    if (!g) return;
    var r = g.getBoundingClientRect(), wr = svg.getBoundingClientRect();
    if (r.left < wr.left || r.right > wr.right || r.top < wr.top || r.bottom > wr.bottom) {
      pan(wr.left + wr.width / 2 - (r.left + r.right) / 2, wr.top + wr.height / 2 - (r.top + r.bottom) / 2);
    }
    reveal(g);
  }

  var dockedBefore = 0;
  function onDock(n) {
    if (n > dockedBefore) setDock(true);
    if (n === 0 && dockMode === 'consoles') setDock(false);
    dockedBefore = n;
  }

  // ---- PC terminals ------------------------------------------------------------
  function openPc(id) {
    var d = nw().devById[id];
    if (!d || d.type !== 'client') return;
    var key = 'pc:' + id;
    if (terms[id] && NS.win.get(key)) { NS.win.get(key).show(); terms[id].focus(); return; }
    remember('win:' + key);
    var content = document.createElement('div');
    content.className = 'win-content';
    var t = NS.term.create(content, id, {
      animatePing: animatePing, animateTrace: animateTrace,
      onExit: function () { NS.win.close(key); }
    });
    terms[id] = t;
    NS.win.open(key, {
      title: d.name, sub: 'terminal', content: content, w: 640, h: 330, cls: 'term-win',
      onShow: function () { t.focus(); },
      onClose: function () { t.dispose(); delete terms[id]; giveBack('win:' + key, null); }
    });
    t.focus();
  }

  // ---- sniffers ------------------------------------------------------------------
  function lanLabel(lanId) {
    var l = nw().lanById[lanId];
    if (!l) return lanId;
    return lanId + ' (' + (l.network === null ? 'not planned' : addr(l.network) + '/' + l.prefix) + ')';
  }

  function openSniffer(lanId) {
    if (!nw().lanById[lanId]) return;
    var key = 'sniff:' + lanId;
    if (sniffs[lanId] && NS.win.get(key)) { NS.win.get(key).show(); NS.win.get(key).focus(); return; }
    remember('win:' + key);
    var s = NS.sniff.create(lanId, nameOf);
    s.setLabel(lanLabel(lanId));
    sniffs[lanId] = s;
    NS.win.open(key, {
      title: 'Sniffer', sub: 'on ' + lanLabel(lanId), content: s.content, w: 720, h: 300, at: 'right', cls: 'sniff-win',
      onClose: function () { s.dispose(); delete sniffs[lanId]; redraw(); giveBack('win:' + key, null); }
    });
    redraw();
    NS.win.get(key).focus();
  }

  // ---- router window -------------------------------------------------------------
  function openRouter(id, tab) {
    var d = nw().devById[id];
    if (!d || d.type !== 'router') return;
    if ($('router-win').classList.contains('hidden')) remember('router');
    if (routerId !== id) {
      routerId = id;
      var host = $('router-term');
      while (host.firstChild) host.removeChild(host.firstChild);
      if (!terms[id]) {
        var wrap = document.createElement('div');
        wrap.className = 'win-content';
        terms[id] = NS.term.create(wrap, id, hooks);
        terms[id].wrap = wrap;
      }
      host.appendChild(terms[id].wrap);
      $('route-msg').textContent = '';
      $('config-msg').textContent = '';
      $('route6-msg').textContent = '';
      invalid(['route-dest', 'route-via', 'route6-dest', 'route6-via'], false);
    }
    var w = $('router-win');
    w.classList.remove('hidden');
    if (!w.dataset.placed) placeRouterWin();
    NS.win.raise(w);
    $('router-win-title').textContent = d.name;
    $('router-win-sub').textContent = d.edge ? (NS.model.v6Only() ? 'Edge router' : 'Edge router: NATs out to the Internet') : 'Router';
    showRouterTab(tab || routerTab);
    selected = id;
    redraw();
    // W1: focus goes into the window (the Terminal tab focuses its command line itself).
    if (routerTab !== 'terminal') $('rtab-' + routerTab).focus({ preventScroll: true });
  }

  function placeRouterWin() {
    var w = $('router-win'), wrap = $('canvas-wrap').getBoundingClientRect();
    var width = Math.min(560, window.innerWidth - 16);
    w.style.width = width + 'px';
    w.style.left = Math.max(8, wrap.right - width - 12) + 'px';
    w.style.top = Math.max(8, wrap.top + 12) + 'px';
    w.dataset.placed = '1';
  }

  function closeRouter() {
    $('router-win').classList.add('hidden');
    if (selected === routerId) selected = null;
    routerId = null;
    redraw();
    giveBack('router', $('router-win'));
  }

  function showRouterTab(tab) {
    routerTab = tab;
    document.querySelectorAll('#router-win [data-tab]').forEach(function (b) {
      var on = b.dataset.tab === tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    document.querySelectorAll('#router-win [data-pane]').forEach(function (p) { p.classList.toggle('hidden', p.dataset.pane !== tab); });
    if (tab === 'routes') { fillRoutes(); fillRoutes6(); fillOspf(); }
    if (tab === 'config') fillConfig();
    if (tab === 'vyos') fillVyos();
    if (tab === 'terminal' && terms[routerId]) terms[routerId].focus();
  }

  function fillRoutes() {
    if (!routerId) return;
    $('route4').classList.toggle('hidden', NS.model.v6Only());
    if (NS.model.v6Only()) return;
    var n = nw(), rows = NS.engine.table(n, routerId);
    $('route-rows').innerHTML = rows.map(function (r) {
      var dest = addr(r.network) + '/' + r.prefix, kind, via, status, del = '';
      if (r.type === 'C') { kind = 'Connected'; via = 'directly connected'; status = '<span class="st ok">in use</span>'; }
      else if (r.type === 'O') {
        // O1: learned, so there is nothing to delete here; the OSPF settings make it.
        kind = r.ext ? 'OSPF default' : 'OSPF';
        via = addr(r.via);
        var src = null, ids = NS.engine.ospf(n).rid;
        Object.keys(ids).forEach(function (k) { if (ids[k] === r.from) src = nameOf(k); });
        status = r.selected ? '<span class="st ok">learned from ' + esc((src ? src + ' (' : '') + addr(r.from) + (src ? ')' : '')) + '</span>'
                            : '<span class="st bad">not used: a connected or static route to it wins</span>';
      } else {
        kind = r.prefix === 0 ? 'Default' : 'Static';
        via = addr(r.via);
        status = r.active ? '<span class="st ok">in use</span>' : '<span class="st bad" title="' + esc(r.reason) + '">inactive: ' + esc(r.reason) + '</span>';
        del = '<button type="button" class="btn-row" data-action="del-route" data-net="' + r.network + '" data-prefix="' + r.prefix +
              '" data-via="' + r.via + '" aria-label="Delete the route to ' + esc(dest) + '">Delete</button>';
      }
      return '<tr class="' + (r.type === 'C' ? 'conn' : r.type === 'O' ? 'ospf' : (r.active ? '' : 'inactive')) + '"><td>' + kind + '</td><td class="mono">' + esc(dest) +
             '</td><td class="mono">' + esc(via) + '</td><td class="mono">' + esc(r.ifc || '') + '</td><td>' + status + '</td><td>' + del + '</td></tr>';
    }).join('');
  }

  // V1: the router's IPv6 routes, a table and a form of their own under the IPv4 ones.
  function fillRoutes6() {
    var box = $('route6'), n6 = routerId && face6(), only = NS.model.v6Only();
    box.classList.toggle('hidden', !n6);
    box.classList.toggle('only6', only);
    if (!n6) return;
    $('route6-note').textContent = (only ? 'A static route sends packets for a /64 this router is not connected to, toward the next router\'s global address' :
      'The same job for IPv6: a route to each /64 this router is not connected to, toward a next hop\'s global address') + ' (its ::1 or ::2, not its fe80:: one).';
    var blk = n6.block;
    $('route6-dest').placeholder = addr(blk.network | (BigInt(3) << BigInt(64))) + '/64';
    $('route6-via').placeholder = addr(blk.network | (BigInt(2) << BigInt(64)) | BigInt(2));
    $('route6-rows').innerHTML = NS.engine.table(n6, routerId).map(function (r) {
      var dest = addr(r.network) + '/' + r.prefix, kind, via, status, del = '';
      if (r.type === 'C') { kind = 'Connected'; via = 'directly connected'; status = '<span class="st ok">in use</span>'; }
      else {
        kind = r.prefix === 0 ? 'Default' : 'Static';
        via = addr(r.via);
        status = r.active ? '<span class="st ok">in use</span>' : '<span class="st bad" title="' + esc(r.reason) + '">inactive: ' + esc(r.reason) + '</span>';
        del = '<button type="button" class="btn-row" data-action="del-route6" data-net="' + r.network.toString() + '" data-prefix="' + r.prefix +
              '" aria-label="Delete the IPv6 route to ' + esc(dest) + '">Delete</button>';
      }
      return '<tr class="' + (r.type === 'C' ? 'conn' : (r.active ? '' : 'inactive')) + '"><td>' + kind + '</td><td class="mono">' + esc(dest) +
             '</td><td class="mono">' + esc(via) + '</td><td class="mono">' + esc(r.ifc || '') + '</td><td>' + status + '</td><td>' + del + '</td></tr>';
    }).join('');
  }

  function addRoute6FromForm() {
    var r = NS.model.addRoute6(routerId, $('route6-dest').value, $('route6-via').value);
    var m = $('route6-msg');
    invalid(['route6-dest', 'route6-via'], !!r.error);
    if (r.error) { m.textContent = r.error; m.className = 'form-msg err'; return; }
    m.textContent = r.warn || 'Added.';
    m.className = 'form-msg ' + (r.warn ? 'warn' : 'ok');
    $('route6-dest').value = ''; $('route6-via').value = '';
    $('route6-dest').focus();
  }

  function fillConfig() {
    if (!routerId) return;
    var d = nw().devById[routerId], d6 = nw().v6 && nw().v6.devById[routerId];
    // V2: an IPv6 only router's addresses are set for you, so they are listed, not edited.
    $('config-form').classList.toggle('only6', NS.model.v6Only());
    if (NS.model.v6Only()) {
      $('config-ifaces').innerHTML = d.ifaces.map(function (f) {
        return '<tr><td class="mono">' + esc(f.name) + '</td><td>' + esc(f.lan) + (f.role === 'wan' ? ' (from the ISP)' : '') + '</td><td class="mono">' +
               esc(addr(f.ip) + '/' + f.prefix) + '</td></tr>';
      }).join('');
      fillOspf();
      return;
    }
    $('config-ifaces').innerHTML = d.ifaces.map(function (f, i) {
      var v = f.ip === null ? '' : addr(f.ip) + '/' + f.prefix;
      return '<tr><td class="mono">' + esc(f.name) + '</td><td>' + esc(f.lan) + (f.role === 'wan' ? ' (from the ISP)' : '') +
             '</td><td><input type="text" class="mono" data-if="' + esc(f.name) + '" value="' + esc(v) +
             '" aria-label="' + esc(f.name) + ' address" aria-describedby="config-msg" spellcheck="false" autocomplete="off">' +
             (d6 ? '<div class="field-note mono" title="IPv6 addresses are set for you">' + esc(addr(d6.ifaces[i].ip) + '/' + d6.ifaces[i].prefix) + '</div>' : '') +
             '</td></tr>';
    }).join('');
    var gw = null;
    d.routes.forEach(function (r) { if (r.prefix === 0) gw = r.via; });
    $('config-gw').value = gw === null ? '' : addr(gw);
    $('config-dns').value = d.dns === null || d.dns === undefined ? '' : addr(d.dns);
    fillOspf();
  }

  // ---- R1: the VyOS tab ---------------------------------------------------------------
  // The commands that give this router the routes it has now, as typed on a
  // VyOS router (the user, 2026-11-05: "Add a new tab for routers called
  // VyOS"): configure, the set commands (show.routeCommands, the same lines
  // show configuration commands prints, OSPF and IPv6 included), commit and
  // save. It follows every routing change while it is open.
  function vyosLines() {
    var cmds = NS.show.routeCommands(nw(), routerId).map(function (l) { return l.text; });
    return cmds.length ? ['configure'].concat(cmds, ['commit', 'save']) : [];
  }

  function fillVyos() {
    if (!routerId) return;
    var d = nw().devById[routerId], lines = vyosLines(), ospf = !!d.ospf || NS.model.ospfMode();
    var what = ospf ? 'routes and OSPF settings' : 'routes';
    $('vyos-note').textContent = lines.length ?
      'The commands that give ' + d.name + ' the ' + what + ' it has now, as you would type them on a VyOS router. They change as its ' + what + ' do.' :
      d.name + ' has no static routes' + (ospf ? ' or OSPF settings' : '') + ' yet. Add a route on the Routes tab' +
      (ospf ? ', or put an interface in OSPF on the Configuration tab' : '') + ', and its command shows here.';
    $('vyos-cmds').classList.toggle('hidden', !lines.length);
    $('vyos-actions').classList.toggle('hidden', !lines.length);
    // Each word whole, so a long command wraps only at its spaces (never at
    // the hyphen in next-hop, or inside an address).
    $('vyos-cmds').innerHTML = lines.map(function (t) {
      return '<div class="vy-line' + (/^set /.test(t) ? '' : ' vy-mode') + '">' +
             t.split(' ').map(function (w) { return '<span class="vy-w">' + esc(w) + '</span>'; }).join(' ') + '</div>';
    }).join('');
  }

  function copyVyos() {
    var lines = vyosLines();
    if (lines.length) copy(lines.join('\n'), nw().devById[routerId].name + '\'s VyOS commands', $('vyos-cmds'));
  }

  // ---- O1: OSPF in the router window ------------------------------------------------
  // Shown in an OSPF network, or on any router the student has given OSPF
  // settings in its Terminal. Each change applies at once, as a commit would.
  function ospfNeighbours(rid) {
    var st = NS.engine.ospf(nw()), by = {};
    (st.nbrs[rid] || []).forEach(function (n) { (by[n.ifc] = by[n.ifc] || []).push(nameOf(n.dev)); });
    return by;
  }

  function fillOspf() {
    if (!routerId) return;
    var d = nw().devById[routerId], cfg = d.ospf, box = $('config-ospf'), note = $('route-ospf');
    var show = NS.model.ospfMode() || !!cfg;
    box.classList.toggle('hidden', !show);
    note.classList.toggle('hidden', !show);
    if (!show) return;
    var st = NS.engine.ospf(nw()), ifs = {}, nb = ospfNeighbours(routerId);
    (st.ifs[routerId] || []).forEach(function (x) { ifs[x.f.name] = x; });
    var names = Object.keys(nb).map(function (k) { return nb[k].join(', ') + ' on ' + k; });
    note.textContent = !(st.ifs[routerId] || []).length ? 'OSPF is off on this router: put an interface in OSPF on the Configuration tab.'
      : names.length ? 'OSPF neighbours: ' + names.join('; ') + '.' : 'OSPF is on, but this router has no neighbours yet.';
    var rows = d.ifaces.map(function (f) {
      var x = ifs[f.name], netw = f.ip === null ? null : addr(net.align(f.ip, f.prefix)) + '/' + f.prefix, cover = '';
      if (x && cfg) cfg.nets.forEach(function (n) { if (net.align(f.ip, n.prefix) === n.network && n.prefix !== f.prefix) cover = addr(n.network) + '/' + n.prefix; });
      var exact = x && !cover && x.area === '0';
      return '<tr><td class="mono">' + esc(f.name) + '</td><td class="mono">' + esc(netw || 'no address') + '</td>' +
        '<td><label class="ospf-chk"><input type="checkbox" data-ospf="net" data-if="' + esc(f.name) + '"' + (x ? ' checked' : '') +
        ' aria-label="' + esc(f.name + ' in OSPF' + (x ? ', area ' + x.area : '')) + '"' +
        (f.ip === null || (x && !exact) ? ' disabled' : '') + ' /> ' + (x ? (cover ? 'by ' + esc(cover) + ', ' : '') + 'area ' + esc(x.area) : 'no') + '</label></td>' +
        '<td><input type="checkbox" data-ospf="passive" data-if="' + esc(f.name) + '"' + (cfg && cfg.passive.indexOf(f.name) >= 0 ? ' checked' : '') +
        ' aria-label="' + esc(f.name) + ' passive" /></td>' +
        '<td>' + esc((nb[f.name] || []).join(', ') || (x && !(x.passive) ? 'none yet' : '')) + '</td></tr>';
    }).join('');
    box.innerHTML = '<h3 class="ospf-h">OSPF</h3>' +
      '<p class="pane-note">Put an interface in OSPF (area 0) to advertise its network and find neighbours on it. Passive advertises it without ' +
      'looking for neighbours, for a LAN with only PCs on it.</p>' +
      '<div class="table-scroll"><table class="config-table ospf-table"><thead><tr><th>Interface</th><th>Network</th><th>In OSPF</th><th>Passive</th>' +
      '<th>Neighbours</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      (d.edge ? '<label class="ospf-orig"><input type="checkbox" data-ospf="originate"' + (cfg && cfg.originate ? ' checked' : '') + ' /> ' +
                'Advertise the default route to the other routers (default-information originate)</label>' : '') +
      '<div class="field-note">Router ID ' + esc(addr(st.rid[routerId])) + (cfg && cfg.rid !== null ? ' (set)' : ' (its highest interface address)') + '</div>' +
      '<div id="ospf-msg" class="form-msg" role="status"></div>';
  }

  function ospfChange(el) {
    var d = nw().devById[routerId], f = null, r = { ok: true };
    d.ifaces.forEach(function (x) { if (x.name === el.dataset.if) f = x; });
    if (el.dataset.ospf === 'net' && f && f.ip !== null) r = NS.model.ospfNet(routerId, '0', addr(net.align(f.ip, f.prefix)) + '/' + f.prefix, el.checked);
    if (el.dataset.ospf === 'passive') r = NS.model.ospfPassive(routerId, el.dataset.if, el.checked);
    if (el.dataset.ospf === 'originate') r = NS.model.ospfOriginate(routerId, el.checked ? 'on' : '');
    fillOspf();
    if (r.error) { $('ospf-msg').textContent = r.error; $('ospf-msg').className = 'form-msg err'; }
  }

  function addRouteFromForm() {
    var r = NS.model.addRoute(routerId, $('route-dest').value, $('route-via').value);
    var m = $('route-msg');
    invalid(['route-dest', 'route-via'], !!r.error);
    if (r.error) { m.textContent = r.error; m.className = 'form-msg err'; return; }
    m.textContent = r.warn || 'Added.';
    m.className = 'form-msg ' + (r.warn ? 'warn' : 'ok');
    $('route-dest').value = ''; $('route-via').value = '';
    $('route-dest').focus();
  }

  // W1: a field whose entry was refused says so; its message is in the form's status line.
  function invalid(ids, on) {
    ids.forEach(function (id) { var e = typeof id === 'string' ? $(id) : id; if (e) { if (on) e.setAttribute('aria-invalid', 'true'); else e.removeAttribute('aria-invalid'); } });
  }

  function applyConfig() {
    var m = $('config-msg'), errs = [], bad = [];
    document.querySelectorAll('#config-ifaces input[data-if]').forEach(function (inp) {
      var d = nw().devById[routerId], f = d.ifaces.filter(function (x) { return x.name === inp.dataset.if; })[0];
      var cur = f.ip === null ? '' : addr(f.ip) + '/' + f.prefix;
      if (inp.value.trim() === cur) return;
      var r = NS.model.setIface(routerId, inp.dataset.if, inp.value);
      if (r.error) { errs.push(inp.dataset.if + ': ' + r.error); bad.push(inp.dataset.if); }
    });
    var d2 = nw().devById[routerId], gw = null;
    d2.routes.forEach(function (r) { if (r.prefix === 0) gw = r.via; });
    if ($('config-gw').value.trim() !== (gw === null ? '' : addr(gw))) {
      var g = NS.model.setGateway(routerId, $('config-gw').value);
      if (g.error) { errs.push('Gateway: ' + g.error); bad.push('gw'); }
    }
    if ($('config-dns').value.trim() !== (d2.dns === null || d2.dns === undefined ? '' : addr(d2.dns))) {
      var s = NS.model.setDns(routerId, $('config-dns').value);
      if (s.error) { errs.push('DNS: ' + s.error); bad.push('dns'); }
    }
    m.textContent = errs.length ? errs.join(' ') : 'Applied.';
    m.className = 'form-msg ' + (errs.length ? 'err' : 'ok');
    fillConfig();
    invalid(['config-gw'], bad.indexOf('gw') >= 0);
    invalid(['config-dns'], bad.indexOf('dns') >= 0);
    bad.forEach(function (f) { invalid([document.querySelector('#config-ifaces input[data-if="' + f + '"]')], true); });
  }

  function dragRouterWindow(ev) {
    if (ev.target.closest('button')) return;
    var w = $('router-win'), r = w.getBoundingClientRect(), dx = ev.clientX - r.left, dy = ev.clientY - r.top;
    var head = ev.currentTarget;
    try { head.setPointerCapture(ev.pointerId); } catch (e) { /* synthetic event */ }
    function move(e) {
      w.style.left = NS.win.leftFor(w, e.clientX - dx) + 'px';
      w.style.top = Math.max(0, Math.min(window.innerHeight - 40, e.clientY - dy)) + 'px';
    }
    function up() { head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up); head.removeEventListener('pointercancel', up); }
    head.addEventListener('pointermove', move);
    head.addEventListener('pointerup', up);
    head.addEventListener('pointercancel', up);
    ev.preventDefault();
  }

  // ---- hover card and context menu -------------------------------------------------
  function place(el, cx, cy) {
    var wrap = $('canvas-wrap').getBoundingClientRect();
    var tw = el.offsetWidth, th = el.offsetHeight;
    var x = cx - wrap.left + 18, y = cy - wrap.top + 14;
    if (x + tw > wrap.width - 6) x = Math.max(6, cx - wrap.left - tw - 18);
    if (y + th > wrap.height - 6) y = Math.max(6, wrap.height - th - 6);
    el.style.left = x + 'px'; el.style.top = y + 'px';
  }

  // tg is { dev } for a device's card or { lan } for a wire's.
  function showTip(tg, cx, cy) {
    if (tipTimer) { clearTimeout(tipTimer); tipTimer = null; }
    var t = $('tooltip');
    t.innerHTML = tg.dev ? NS.render.tipHtml(nw(), tg.dev) : NS.render.lanTipHtml(nw(), tg.lan);
    t.classList.remove('hidden');
    place(t, cx, cy);
  }

  function hideTip() {
    if (tipTimer) { clearTimeout(tipTimer); tipTimer = null; }
    $('tooltip').classList.add('hidden');
  }

  // W1: leaving a device hides its card after a moment, time enough to move onto it.
  function hideTipSoon() {
    if (tipTimer || $('tooltip').classList.contains('hidden')) return;
    tipTimer = setTimeout(function () { tipTimer = null; hideTip(); }, 300);
  }

  function menuItems(target) {
    var items = [];
    if (target.lan) {
      items.push({ label: 'Sniff ' + lanLabel(target.lan), act: function () { openSniffer(target.lan); } });
    } else if (target.dev) {
      var d = nw().devById[target.dev];
      if (target.name && d.label) items.push({ label: 'Reset Name Position', act: function () { NS.model.resetLabel(d.id); } });
      if (d.type === 'router') {
        items.push({ label: 'Routes', act: function () { openRouter(d.id, 'routes'); } });
        items.push({ label: 'Terminal', act: function () { openRouter(d.id, 'terminal'); } });
        items.push({ label: 'Configuration', act: function () { openRouter(d.id, 'config'); } });
        items.push({ label: 'VyOS', act: function () { openRouter(d.id, 'vyos'); } });
      } else if (d.type === 'client') {
        items.push({ label: 'Open Terminal', act: function () { openPc(d.id); } });
      }
      items.push({ label: 'Move', act: function () { startPlacing(d.id); } });
      d.ifaces.forEach(function (f) {
        if (d.type !== 'cloud' || f.lan) items.push({ label: 'Sniff ' + lanLabel(f.lan), act: function () { openSniffer(f.lan); } });
      });
    }
    return items;
  }

  function showMenu(target, cx, cy) {
    var items = menuItems(target);
    if (!items.length) return;
    hideTip();
    var m = $('ctx-menu');
    m.innerHTML = '';
    items.forEach(function (it) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'drawer-item'; b.textContent = it.label;
      b.setAttribute('role', 'menuitem');
      b.addEventListener('click', function () { hideMenu(); it.act(); });
      m.appendChild(b);
    });
    if (m.classList.contains('hidden')) remember('ctx');
    m.classList.remove('hidden');
    var w = m.offsetWidth, h = m.offsetHeight;
    m.style.left = Math.max(4, Math.min(window.innerWidth - w - 4, cx)) + 'px';
    m.style.top = Math.max(4, Math.min(window.innerHeight - h - 4, cy)) + 'px';
    var first = m.querySelector('button');
    if (first) first.focus();
  }

  function hideMenu() {
    var m = $('ctx-menu');
    if (m.classList.contains('hidden')) return;
    m.classList.add('hidden');
    giveBack('ctx', m);
  }

  // ---- W8: a device placed with a click or a tap, from its menu's Move ------------
  function startPlacing(id) {
    placing = id;
    banner('Click or tap where ' + esc(nameOf(id)) + ' should go. Escape cancels.', 'info', 0);
  }

  function stopPlacing() { if (placing) { placing = null; $('banner').classList.add('hidden'); } }

  // ---- W6: a focused device is panned clear of a window over it ---------------------
  function reveal(el) {
    var r = el.getBoundingClientRect(), over = null;
    document.querySelectorAll('.float-win').forEach(function (w) {
      if (w.classList.contains('hidden')) return;
      var b = w.getBoundingClientRect();
      if (b.width && r.left < b.right && b.left < r.right && r.top < b.bottom && b.top < r.bottom) over = b;
    });
    if (!over) return;
    var wr = svg.getBoundingClientRect(), cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
    var room = { left: over.left - wr.left, right: wr.right - over.right, top: over.top - wr.top, bottom: wr.bottom - over.bottom };
    var side = Object.keys(room).sort(function (a, b) { return room[b] - room[a]; })[0], dx = 0, dy = 0;
    if (side === 'left') dx = wr.left + room.left / 2 - cx;
    else if (side === 'right') dx = over.right + room.right / 2 - cx;
    else if (side === 'top') dy = wr.top + room.top / 2 - cy;
    else dy = over.bottom + room.bottom / 2 - cy;
    view.tx += dx; view.ty += dy; viewTouched = true;
    applyView();
  }

  function pan(dx, dy) { view.tx += dx; view.ty += dy; viewTouched = true; applyView(); }

  function openDevice(id) {
    var d = nw().devById[id];
    if (!d) return;
    hideTip();
    if (d.type === 'router') openRouter(id, 'routes');
    else if (d.type === 'client') openPc(id);
  }

  // ---- canvas pointer handling ----------------------------------------------------
  // A device's name is the device for hovering, opening and its menu, and
  // its own handle for dragging ({ dev, name: true }).
  function targetOf(node) {
    if (!node || !node.closest) return {};
    var nm = node.closest('g.dev-label');
    if (nm) return { dev: nm.getAttribute('data-id'), name: true, el: nm };
    var g = node.closest('g.dev');
    if (g) return { dev: g.getAttribute('data-id') };
    // W16: a wire's keyboard stop.
    var wk = node.closest('.wire-key');
    if (wk) return { lan: wk.getAttribute('data-lan'), link: wk.getAttribute('data-link') };
    var l = node.closest('.link-hit, .sniff-mark');
    if (l) return { lan: l.getAttribute('data-lan') };
    return {};
  }

  function setupCanvas() {
    var pointers = {}, gesture = null, lastTap = { key: null, t: 0 }, longTimer = null;

    svg.addEventListener('pointerdown', function (ev) {
      lastPointerType = ev.pointerType;
      hideMenu();
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      try { svg.setPointerCapture(ev.pointerId); } catch (e) { /* synthetic event */ }
      pointers[ev.pointerId] = local(ev);
      var ids = Object.keys(pointers);
      clearTimeout(longTimer);
      if (ids.length === 2) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        gesture = { kind: 'pinch', d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), k0: view.k, tx0: view.tx, ty0: view.ty,
                    m0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
        return;
      }
      var tg = targetOf(ev.target), p = pointers[ev.pointerId];
      var cx = ev.clientX, cy = ev.clientY;
      if (tg.name) {
        gesture = { kind: 'name', id: tg.dev, sx: p.x, sy: p.y, lx0: parseFloat(tg.el.getAttribute('data-lx')),
                    ly0: parseFloat(tg.el.getAttribute('data-ly')), anchor: tg.el.getAttribute('data-anchor'), moved: false, pt: ev.pointerType };
        // A moved name's long press offers Reset Name Position; any other is its device's card,
        // since a scenario may draw a name on its own icon (namePos center).
        if (ev.pointerType !== 'mouse') {
          longTimer = setTimeout(function () {
            if (!gesture || gesture.moved) return;
            gesture.long = true;
            if (nw().devById[tg.dev].label) showMenu(tg, cx, cy); else showTip({ dev: tg.dev }, cx, cy);
          }, LONG_MS);
        }
      } else if (tg.dev) {
        var d = nw().devById[tg.dev];
        gesture = { kind: 'dev', id: tg.dev, sx: p.x, sy: p.y, dx0: d.x, dy0: d.y, moved: false, pt: ev.pointerType };
        if (ev.pointerType !== 'mouse') {
          longTimer = setTimeout(function () { if (gesture && !gesture.moved) { gesture.long = true; showTip(tg, cx, cy); } }, LONG_MS);
        }
      } else {
        gesture = { kind: 'pan', sx: p.x, sy: p.y, tx0: view.tx, ty0: view.ty, moved: false, lan: tg.lan || null, pt: ev.pointerType };
        hideTip();
        if (tg.lan && ev.pointerType !== 'mouse') {
          longTimer = setTimeout(function () { if (gesture && !gesture.moved) { gesture.long = true; showMenu({ lan: tg.lan }, cx, cy); } }, LONG_MS);
        }
      }
      ev.preventDefault();
    });

    svg.addEventListener('pointermove', function (ev) {
      if (!pointers[ev.pointerId]) {
        if (ev.pointerType === 'mouse') {
          var tg = targetOf(ev.target);
          if ((tg.dev || tg.lan) && $('ctx-menu').classList.contains('hidden')) showTip(tg, ev.clientX, ev.clientY); else hideTipSoon();
        }
        return;
      }
      var p = pointers[ev.pointerId] = local(ev);
      if (!gesture) return;
      if (gesture.kind === 'pinch') {
        var ids = Object.keys(pointers);
        if (ids.length < 2) return;
        var a = pointers[ids[0]], b = pointers[ids[1]];
        var k = Math.max(0.25, Math.min(4, gesture.k0 * Math.hypot(a.x - b.x, a.y - b.y) / gesture.d0));
        var m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        var wx = (gesture.m0.x - gesture.tx0) / gesture.k0, wy = (gesture.m0.y - gesture.ty0) / gesture.k0;
        view.k = k; view.tx = m.x - wx * k; view.ty = m.y - wy * k;
        viewTouched = true;
        applyView();
        return;
      }
      var dx = p.x - gesture.sx, dy = p.y - gesture.sy;
      if (!gesture.moved && Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
      gesture.moved = true;
      clearTimeout(longTimer);
      if (gesture.kind === 'pan') { viewTouched = true; view.tx = gesture.tx0 + dx; view.ty = gesture.ty0 + dy; applyView(); return; }
      if (gesture.kind === 'dev') {
        hideTip();
        NS.model.move(gesture.id, gesture.dx0 + dx / view.k, gesture.dy0 + dy / view.k);
      }
      if (gesture.kind === 'name') {
        hideTip();
        NS.model.moveLabel(gesture.id, gesture.lx0 + dx / view.k, gesture.ly0 + dy / view.k, gesture.anchor);
      }
    });

    function end(ev) {
      if (!pointers[ev.pointerId]) return;
      delete pointers[ev.pointerId];
      clearTimeout(longTimer);
      var g = gesture;
      if (Object.keys(pointers).length) { gesture = null; return; }
      gesture = null;
      // U1: some browsers follow a long press with a click as the finger
      // lifts; it would close the menu or card the press just opened.
      if (g && g.long) { longPressAt = Date.now(); return; }
      if (!g || g.kind === 'pinch' || ev.type === 'pointercancel' || g.moved) return;
      if (placing) {
        var at = local(ev);
        NS.model.move(placing, (at.x - view.tx) / view.k, (at.y - view.ty) / view.k);
        stopPlacing();
        return;
      }
      var isDev = g.kind === 'dev' || g.kind === 'name';
      var key = isDev ? 'dev:' + g.id : (g.lan ? 'lan:' + g.lan : null);
      var t = Date.now();
      if (key && lastTap.key === key && t - lastTap.t < DOUBLE_MS) {
        lastTap = { key: null, t: 0 };
        // U1: the click a finger's lift sends would land on the window that just opened under it.
        if (g.pt !== 'mouse') ghostAt = t;
        if (isDev) openDevice(g.id); else openSniffer(g.lan);
        return;
      }
      lastTap = { key: key, t: t };
      hlLan = null;
      if (isDev) { selected = g.id; redraw(); if (g.pt !== 'mouse') hideTip(); }
      else if (selected) { selected = null; redraw(); hideTip(); }
    }
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
    svg.addEventListener('pointerleave', function (ev) { if (ev.pointerType === 'mouse' && !pointers[ev.pointerId]) hideTipSoon(); });

    svg.addEventListener('contextmenu', function (ev) {
      var tg = targetOf(ev.target);
      ev.preventDefault();
      // U1: on a touchscreen the long press is ours (a card for a device, a
      // menu for a wire or a name), whether or not the browser also sends
      // contextmenu for it.
      if (lastPointerType === 'touch') return;
      if (tg.dev || tg.lan) showMenu(tg, ev.clientX, ev.clientY);
    });

    svg.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      var p = local(ev);
      zoomAt(ev.deltaY < 0 ? 1.12 : 1 / 1.12, p.x, p.y);
    }, { passive: false });

    var ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    svg.addEventListener('keydown', function (ev) {
      var tw = targetOf(ev.target), id = tw.dev, a = ARROWS[ev.key];
      // W16: Enter sniffs a wire, Shift+F10 (or the Menu key) opens its menu.
      if (tw.link) {
        if ((ev.key === 'Enter' || ev.key === ' ') && !ev.repeat) { openSniffer(tw.lan); ev.preventDefault(); }
        else if (ev.key === 'ContextMenu' || (ev.shiftKey && ev.key === 'F10')) {
          var rw = ev.target.getBoundingClientRect(); showMenu({ lan: tw.lan }, rw.right, rw.top); ev.preventDefault();
        }
        return;
      }
      // W8: the canvas itself pans and zooms; a device moves.
      if (ev.target === svg) {
        var r0 = svg.getBoundingClientRect();
        if (a) { pan(-a[0] * (ev.shiftKey ? 160 : 40), -a[1] * (ev.shiftKey ? 160 : 40)); ev.preventDefault(); return; }
        if (ev.key === '+' || ev.key === '=') { zoomAt(1.2, r0.width / 2, r0.height / 2); ev.preventDefault(); return; }
        if (ev.key === '-') { zoomAt(1 / 1.2, r0.width / 2, r0.height / 2); ev.preventDefault(); return; }
      }
      if (id && a) {
        var dv = nw().devById[id], step = ev.shiftKey ? 50 : 10;
        NS.model.move(id, dv.x + a[0] * step, dv.y + a[1] * step);
        ev.preventDefault();
        return;
      }
      // W3: the Internet opens its menu, since it has no window.
      if (id && nw().devById[id].type === 'cloud' && (ev.key === 'Enter' || ev.key === ' ')) {
        var rc = ev.target.getBoundingClientRect(); showMenu({ dev: id }, rc.right, rc.top); ev.preventDefault(); return;
      }
      if (id && (ev.key === 'Enter' || ev.key === ' ')) { openDevice(id); ev.preventDefault(); }
      if (id && (ev.key === 'ContextMenu' || (ev.shiftKey && ev.key === 'F10'))) {
        var r = ev.target.getBoundingClientRect(); showMenu({ dev: id }, r.right, r.top); ev.preventDefault();
      }
    });
    svg.addEventListener('focusin', function (ev) {
      var tf = targetOf(ev.target);
      if (!tf.dev && !tf.link) return;
      reveal(ev.target);
      var r = ev.target.getBoundingClientRect();
      showTip(tf.link ? { lan: tf.lan } : { dev: tf.dev }, r.right, r.top);
    });
    svg.addEventListener('focusout', hideTip);
  }

  // ---- dialogs and menus ---------------------------------------------------------
  function modal(id, open) {
    var m = $(id), was = !m.classList.contains('hidden');
    if (open && !was) remember('modal:' + id);
    m.classList.toggle('hidden', !open);
    if (open) {
      // preventScroll keeps a tall card (Getting Started on a phone) at its top.
      var f = m.querySelector('[data-autofocus]') || m.querySelector('input, .btn-primary, button');
      if (f) f.focus({ preventScroll: true });
    }
    syncInert();
    if (!open && was) giveBack('modal:' + id, m);
  }

  // W1: while a dialog is open, everything else on the page is inert, so Tab
  // stays in the dialog; the live region stays reachable.
  function syncInert() {
    var open = document.querySelector('.modal:not(.hidden)');
    Array.prototype.forEach.call(document.body.children, function (c) {
      if (c.tagName === 'SCRIPT' || c.id === 'sr-status') return;
      c.inert = !!open && c !== open;
    });
  }

  function gettingStarted(force) {
    var seen = false;
    try { seen = !!window.localStorage.getItem(WELCOME_KEY); } catch (e) { seen = false; }
    if (force || !seen) { modal('gs-modal', true); return true; }
    return false;
  }

  function closeGettingStarted() {
    modal('gs-modal', false);
    // Recorded on dismissal, so a tab closed mid-read shows it again.
    try { window.localStorage.setItem(WELCOME_KEY, '1'); } catch (e) { /* storage off */ }
  }

  // ---- the IP Grid dialog --------------------------------------------------------
  // In a grid network (G1) it is the student's editor: an entry is saved as
  // it is committed (Enter, Tab or leaving the field), and the dialog is
  // redrawn from the model, keeping the field being typed in, its caret and
  // the scroll, so a row's computed columns and messages follow at once.
  function openGrid() {
    toggleMenu(false);
    setGoals(false);
    $('grid-modal-title').textContent = NS.model.gridMode() ? 'IP Grid: Plan Your LANs' : 'IP Grid';
    $('grid-body').innerHTML = NS.render.gridHtml(NS.model.v6Only() ? null : NS.model.ipGrid(), NS.model.ipGrid6());
    modal('grid-modal', true);
  }

  function refreshGrid() {
    if ($('grid-modal').classList.contains('hidden')) return;
    var body = $('grid-body'), a = document.activeElement, keep = null;
    var sc = body.querySelector('.grid-editor') ? body.querySelector('.grid-editor').parentNode.scrollLeft : 0, top = body.scrollTop;
    if (a && a.dataset && a.dataset.gridLan && body.contains(a)) {
      keep = { lan: a.dataset.gridLan, field: a.dataset.gridField, v: a.value, s: a.selectionStart, e: a.selectionEnd };
    }
    body.innerHTML = NS.render.gridHtml(NS.model.v6Only() ? null : NS.model.ipGrid(), NS.model.ipGrid6());
    body.scrollTop = top;
    if (body.querySelector('.grid-editor')) body.querySelector('.grid-editor').parentNode.scrollLeft = sc;
    if (!keep) return;
    var el = body.querySelector('input[data-grid-lan="' + keep.lan + '"][data-grid-field="' + keep.field + '"]');
    if (!el) return;
    el.value = keep.v;
    el.focus({ preventScroll: true });
    try { el.setSelectionRange(keep.s, keep.e); } catch (e) { /* not a text field */ }
  }

  function commitGrid(el) {
    if (!el || !el.dataset || !el.dataset.gridLan) return;
    var row = null;
    NS.model.gridRows().forEach(function (r) { if (r.lan === el.dataset.gridLan) row = r; });
    var cur = row ? (el.dataset.gridField === 'net' ? row.netText : row.gwText) : '';
    if (el.value.trim() === cur) return;
    NS.model.setGrid(el.dataset.gridLan, el.dataset.gridField, el.value);
    NS.model.gridRows().forEach(function (r) {
      if (r.lan !== el.dataset.gridLan) return;
      var msgs = [r.netError, r.warn, r.gwError].filter(Boolean);
      announce(r.lan + ': ' + (msgs.length ? msgs.join(' ') : r.done ? 'planned.' : 'saved.'));
    });
  }

  // ---- S1: the Scenarios pull-down ---------------------------------------------
  // ENE's drawer under its toolbar button, four flyouts (the practice levels,
  // the exercises, the topologies, the generated sizes), each a list of rows
  // with the name over a short description and a Link button beside it; the
  // flyout holding the network on screen is marked current. A practice or
  // generated row (S4) makes a fresh network at its level (Grid if ticked)
  // and its link is an assignment, one network per student; an exercise row
  // opens the handout's network, and its link is that same network for
  // everyone. The exercises end with the handout itself, a PDF to download
  // (the user, 2026-11-04: "For exercises provide a link to download this
  // PDF").
  var HANDOUT = 'docs/ipv4-static-routing-exercises.pdf';
  function handoutLink() {
    return '<div class="drawer-sep"></div>' +
      '<a class="drawer-item drawer-item-stacked scen-handout" href="' + HANDOUT + '" download="IPv4 Static Routing Exercises.pdf">' +
      '<span class="drawer-item-name">Download the Handout (PDF)</span>' +
      '<span class="drawer-item-desc">The four exercises on paper, each with a table for its routes</span></a>';
  }

  function scenRow(attrs, name, desc, current, linkAttrs, linkLabel) {
    return '<div class="scen-row">' +
      '<button type="button" class="drawer-item drawer-item-stacked scen-item' + (current ? ' current' : '') + '" ' + attrs + '>' +
      '<span class="drawer-item-name">' + esc(name) + (current ? ' <span class="level-now">current</span>' : '') + '</span>' +
      '<span class="drawer-item-desc">' + esc(desc) + '</span></button>' +
      '<button type="button" class="btn-icon scen-link" ' + linkAttrs + ' title="' + esc(linkLabel) + '" aria-label="' + esc(linkLabel) + '">Link</button></div>';
  }

  function renderScenarios() {
    var b = NS.model.base();
    syncOpts();
    function levelRow(l, name) {
      return scenRow('data-action="new-level" data-level="' + l.id + '"', name, l.blurb, !b.fixed && b.level === l.id,
        'data-action="copy-assignment" data-level="' + l.id + '"', 'Copy an assignment link for ' + l.short + ': each student who opens it gets a network of their own');
    }
    var now = b.fixed ? null : NS.levels.get(b.level);
    function levels(test, named) {
      return NS.levels.list.filter(test).map(function (l) { return levelRow(l, named ? l.name : l.short); }).join('');
    }
    // A topology or a generated size goes by its name alone in its flyout.
    [{ parent: 'scen-practice-parent', fly: 'scen-practice', name: 'Practice Networks', now: !!(now && !now.generated && !now.group),
       html: levels(function (l) { return !l.generated && !l.group; }) },
     { parent: 'scen-ex-parent', fly: 'scen-exercises', name: 'Exercises', now: !!b.fixed,
       html: NS.levels.exercises.map(function (e) {
         return scenRow('data-action="load-exercise" data-ex="' + e.n + '"', e.short, e.blurb, b.fixed === e.n,
           'data-action="copy-exercise" data-ex="' + e.n + '"', 'Copy a link to ' + e.short + ': the same network for everyone');
       }).join('') + (NS.levels.exercises.length ? handoutLink() : '') },
     { parent: 'scen-topo-parent', fly: 'scen-topologies', name: 'Topologies', now: !!(now && now.group === 'Topologies'),
       html: levels(function (l) { return l.group === 'Topologies'; }, true) },
     { parent: 'scen-fly-parent', fly: 'scen-generated', name: 'Generated Networks', now: !!(now && now.generated),
       html: levels(function (l) { return l.generated; }, true) }
    ].forEach(function (g) {
      $(g.fly).innerHTML = g.html;
      $(g.parent).classList.toggle('hidden', !g.html);
      var btn = $(g.parent).querySelector('.scen-fly-btn');
      btn.classList.toggle('current', g.now);
      btn.querySelector('.drawer-item-name').innerHTML = esc(g.name) + (g.now ? ' <span class="level-now">current</span>' : '');
      toggleFly(g.fly, false);
    });
  }

  // ---- flyouts: ENE's popouts --------------------------------------------------------
  // A row with a chevron (Generated Networks in Scenarios; Share, Settings and
  // Docs in the menu) opens a panel of its own: to its drawer's left where
  // there is room (both drawers hug the right edge), under its row where
  // there is not, as on a phone. A tap or a click toggles it; a mouse opens
  // it by hovering, and a click on one the hover just opened keeps it open.
  // One flyout at a time in a drawer, and a drawer opens with them shut.
  var flyTimer = null, flyHoverAt = 0;
  function toggleFly(id, force) {
    var panel = $(id), btn = panel.parentNode.querySelector('.fly-btn'), drawer = panel.closest('.dropdown-drawer');
    var open = force === undefined ? panel.classList.contains('hidden') : force, had = panel.contains(document.activeElement);
    if (flyTimer) { clearTimeout(flyTimer); flyTimer = null; }
    if (open) drawer.querySelectorAll('.fly').forEach(function (p) { if (p !== panel && !p.classList.contains('hidden')) toggleFly(p.id, false); });
    panel.classList.toggle('hidden', !open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.classList.toggle('open', open);
    if (!open) { if (had) btn.focus({ preventScroll: true }); return; }
    var dr = drawer.getBoundingClientRect(), br = btn.getBoundingClientRect();
    var w = Math.min(parseInt(panel.dataset.width || '260', 10), window.innerWidth - 16);
    var side = dr.left - w - 6 >= 8;
    panel.classList.toggle('inline', !side);
    if (!side) { panel.style.left = panel.style.top = panel.style.width = ''; return; }
    panel.style.width = w + 'px';
    panel.style.left = (dr.left - w - 6) + 'px';
    panel.style.top = Math.max(8, Math.min(window.innerHeight - panel.offsetHeight - 8, br.top - 6)) + 'px';
  }

  function closeFlies(drawer) {
    drawer.querySelectorAll('.fly').forEach(function (p) { if (!p.classList.contains('hidden')) toggleFly(p.id, false); });
  }

  function openFly() {
    var p = document.querySelector('.fly:not(.hidden)');
    return p ? p.id : null;
  }

  function hoverFly(id, on) {
    if (!(window.matchMedia && window.matchMedia('(hover: hover)').matches)) return;
    if (flyTimer) { clearTimeout(flyTimer); flyTimer = null; }
    if (on) { if ($(id).classList.contains('hidden')) { toggleFly(id, true); flyHoverAt = Date.now(); } return; }
    flyTimer = setTimeout(function () { flyTimer = null; toggleFly(id, false); }, 300);
  }

  // Under the toolbar button, or under the menu button on a phone, where
  // the toolbar button is hidden.
  function toggleScenarios(force) {
    var d = $('scen-drawer'), open = force === undefined ? d.classList.contains('hidden') : force;
    var had = !d.classList.contains('hidden') && d.contains(document.activeElement);
    if (open) {
      renderScenarios();
      toggleMenu(false);
      setGoals(false);
      // W2: the button that opened it (the level badge or the Scenarios button) gets focus back.
      if (d.classList.contains('hidden')) scenFrom = document.activeElement;
      var a = $('scen-btn').offsetParent ? $('scen-btn') : $('menu-btn'), r = a.getBoundingClientRect();
      d.style.top = (r.bottom + 4) + 'px';
      d.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
      d.style.left = 'auto';
    }
    d.classList.toggle('hidden', !open);
    if (!open) closeFlies(d);
    $('scen-btn').setAttribute('aria-expanded', open ? 'true' : 'false');
    $('level-badge').setAttribute('aria-expanded', open ? 'true' : 'false');
    if (!open && had) (visible(scenFrom) && !d.contains(scenFrom) ? scenFrom : visible($('scen-btn')) ? $('scen-btn') : visible($('level-badge')) ? $('level-badge') : $('menu-btn')).focus({ preventScroll: true });
  }

  function toggleMenu(force) {
    var m = $('menu'), was = !m.classList.contains('hidden'), open = force === undefined ? !was : force;
    closeFlies(m);
    var had = m.contains(document.activeElement);
    m.classList.toggle('hidden', !open);
    $('menu-btn').setAttribute('aria-expanded', open ? 'true' : 'false');
    if (was && !open && had) $('menu-btn').focus({ preventScroll: true });
  }

  function link(code) { return location.href.split('#')[0] + '#' + code; }

  function loadCode(text) {
    var d = NS.codes.decode(text);
    if (d.error) { $('load-msg').textContent = d.error; $('load-msg').className = 'form-msg err'; return false; }
    modal('load-modal', false);
    NS.app.go(d.code);
    return true;
  }

  function action(name, el) {
    switch (name) {
      case 'toggle-menu': toggleMenu(); if (keyClick && !$('menu').classList.contains('hidden')) focusFirst($('menu')); return;
      case 'toggle-goals':
        setGoals($('goals-pop').classList.contains('hidden')); updateGoals(false);
        if (keyClick && !$('goals-pop').classList.contains('hidden')) focusFirst($('goals-pop'));
        return;
      case 'replay-goal': replayGoal(parseInt(el.dataset.goal, 10)); return;
      case 'open-grid': openGrid(); return;
      case 'close-grid': modal('grid-modal', false); return;
      case 'toggle-scenarios': toggleScenarios(); if (keyClick && !$('scen-drawer').classList.contains('hidden')) focusFirst($('scen-drawer')); return;
      case 'open-load': toggleMenu(false); $('load-input').value = ''; $('load-msg').textContent = ''; modal('load-modal', true); return;
      case 'close-load': modal('load-modal', false); return;
      // A mouse that hovered it open and then clicks means open, not close.
      case 'toggle-generated':
      case 'toggle-fly': {
        var fid = el.getAttribute('aria-controls');
        if (Date.now() - flyHoverAt < 800 && !$(fid).classList.contains('hidden')) return;
        toggleFly(fid);
        if (keyClick && !$(fid).classList.contains('hidden')) focusFirst($(fid));
        return;
      }
      case 'toggle-grid': toggleOpt(NS.codes.OPT_GRID); return;
      case 'toggle-ospf': toggleOpt(NS.codes.OPT_OSPF); return;
      case 'cycle-v6': cycleV6(); return;
      case 'new-level': toggleScenarios(false); NS.app.go(NS.codes.random(parseInt(el.dataset.level, 10), chosenOpts())); return;
      case 'copy-assignment': {
        var opts = chosenOpts();
        toggleScenarios(false);
        copy(link(NS.codes.assignment(parseInt(el.dataset.level, 10), opts)),
             'assignment link (each student who opens it gets their own ' + (opts & NS.codes.OPT_GRID ? 'Grid ' : '') +
             (opts & NS.codes.OPT_OSPF ? 'OSPF ' : '') + (opts & NS.codes.OPT_V6 ? V6_WORDS[v6State(opts)].replace(', dual stack', '') + ' ' : '') + 'network)');
        return;
      }
      case 'load-exercise': toggleScenarios(false); NS.app.go(NS.codes.exerciseCode(parseInt(el.dataset.ex, 10))); return;
      case 'copy-exercise':
        toggleScenarios(false);
        copy(link(NS.codes.exerciseCode(parseInt(el.dataset.ex, 10))), 'link to Exercise ' + el.dataset.ex + ' (the same network for everyone)');
        return;
      case 'load-code': loadCode($('load-input').value); return;
      case 'copy-code': toggleMenu(false); copy(NS.model.code(), 'network code'); return;
      case 'copy-link': toggleMenu(false); copy(link(NS.model.code()), 'link to this network'); return;
      case 'copy-this-assignment':
        toggleMenu(false);
        // A handout exercise is one network for everyone, so its link is the assignment.
        if (NS.model.base().fixed) { copy(link(NS.model.code()), 'link to ' + NS.model.base().def.short + ' (the same network for everyone)'); return; }
        copy(link(NS.codes.assignment(NS.model.base().level, NS.model.base().opts)),
             'assignment link for ' + NS.model.base().def.short + (NS.model.gridMode() ? ' + Grid' : '') + (NS.model.ospfMode() ? ' + OSPF' : '') +
             (NS.model.v6Only() ? ' + IPv6 Only' : NS.model.v6Mode() ? ' + Dual Stack' : ''));
        return;
      case 'reset-network': toggleMenu(false); modal('reset-modal', true); return;
      case 'reset-confirm': modal('reset-modal', false); NS.model.resetAll(); banner('This network is back to its starting point.', 'info', 4000); return;
      case 'reset-cancel': modal('reset-modal', false); return;
      case 'reset-layout': toggleMenu(false); NS.model.resetLayout(); viewTouched = false; fit(); return;
      case 'cycle-theme': NS.theme.cycle(); return;
      case 'cycle-motion': NS.theme.cycleMotion(); syncSettings(); return;
      case 'toggle-traffic': NS.theme.toggleTraffic(); syncSettings(); return;
      case 'pan-left': pan(80, 0); return;
      case 'pan-right': pan(-80, 0); return;
      case 'pan-up': pan(0, 80); return;
      case 'pan-down': pan(0, -80); return;
      case 'clear-local': toggleMenu(false); modal('clear-modal', true); return;
      case 'clear-cancel': modal('clear-modal', false); return;
      case 'clear-confirm':
        modal('clear-modal', false);
        NS.theme.clearLocal(); syncSettings(); try { window.localStorage.removeItem(WELCOME_KEY); } catch (e) { /* storage off */ }
        banner('FlightPath\'s saved work and settings are cleared from this browser.', 'info', 5000); return;
      case 'open-gs': toggleMenu(false); gettingStarted(true); return;
      case 'close-gs': closeGettingStarted(); return;
      case 'gs-help': closeGettingStarted(); modal('help-modal', true); return;
      case 'open-help': toggleMenu(false); modal('help-modal', true); return;
      case 'close-help': modal('help-modal', false); return;
      case 'open-about': toggleMenu(false); openAbout(); return;
      case 'fit-view': viewTouched = false; fit(); return;
      case 'toggle-bottom': setDock(document.body.classList.contains('bottom-collapsed')); return;
      case 'zoom-in': { var r = svg.getBoundingClientRect(); zoomAt(1.2, r.width / 2, r.height / 2); return; }
      case 'zoom-out': { var r2 = svg.getBoundingClientRect(); zoomAt(1 / 1.2, r2.width / 2, r2.height / 2); return; }
      case 'close-router': closeRouter(); return;
      case 'router-tab': showRouterTab(el.dataset.tab); return;
      case 'copy-vyos': copyVyos(); return;
      case 'del-route':
        NS.model.removeRoute(routerId, parseInt(el.dataset.net, 10), parseInt(el.dataset.prefix, 10), parseInt(el.dataset.via, 10));
        $('route-msg').textContent = 'Deleted.'; $('route-msg').className = 'form-msg ok';
        return;
      case 'del-route6':
        NS.model.removeRoute6(routerId, BigInt(el.dataset.net), parseInt(el.dataset.prefix, 10));
        $('route6-msg').textContent = 'Deleted.'; $('route6-msg').className = 'form-msg ok';
        return;
      case 'revert-config': fillConfig(); $('config-msg').textContent = ''; return;
      case 'close-banner': $('banner').classList.add('hidden'); return;
    }
  }

  function chosenOpts() { return prefOpts; }

  // ---- the Grid, OSPF and IPv6 options, in the menu ------------------------------
  // On/Off toggles like the theme's, and IPv6 three ways (V2): Off, On (IPv6
  // only) and Dual (dual stack). IPv6 On turns Grid and OSPF off and greys
  // them out, since both are IPv4's. Flipping one switches the network on
  // screen to the same level and seed with the option changed (its own code,
  // so work on each version is saved apart), and every new practice or
  // generated network from Scenarios gets the same options. A handout
  // exercise keeps the handout's setup, so there a toggle only sets what the
  // next new network gets.
  function syncOpts() {
    var grid = !!(prefOpts & NS.codes.OPT_GRID), ospf = !!(prefOpts & NS.codes.OPT_OSPF), only6 = !!(prefOpts & NS.codes.OPT_V6ONLY);
    [['grid', grid], ['ospf', ospf]].forEach(function (o) {
      document.querySelectorAll('[data-role="' + o[0] + '-state"]').forEach(function (e) {
        e.textContent = o[1] ? 'On' : 'Off';
        e.classList.toggle('on', o[1]);
      });
      var btn = document.querySelector('[data-action="toggle-' + o[0] + '"]');
      if (btn) { btn.setAttribute('aria-pressed', o[1] ? 'true' : 'false'); btn.disabled = only6; }
    });
    var v6 = v6State(prefOpts);
    document.querySelectorAll('[data-role="v6-state"]').forEach(function (e) { e.textContent = v6; e.classList.toggle('on', v6 !== 'Off'); });
  }

  function toggleOpt(bit) {
    var what = bit === NS.codes.OPT_GRID ? 'Grid' : 'OSPF';
    setOpts(prefOpts ^ bit, what + ' is ' + (prefOpts & bit ? 'off' : 'on'));
  }

  // V2: Off, then On (IPv6 only), then Dual (dual stack), then Off again.
  function cycleV6() {
    var V = NS.codes.OPT_V6, O = NS.codes.OPT_V6ONLY, IPV4 = NS.codes.OPT_GRID | NS.codes.OPT_OSPF, now = v6State(prefOpts);
    var next = now === 'Off' ? (prefOpts & ~IPV4) | V | O : now === 'On' ? (prefOpts & ~O) | V : prefOpts & ~(V | O);
    var dropped = now === 'Off' && (prefOpts & IPV4) ? ' (Grid and OSPF are IPv4\'s, so they are off)' : '';
    setOpts(next, 'IPv6 is ' + v6State(next) + ', ' + V6_WORDS[v6State(next)] + dropped);
  }

  function setOpts(next, said) {
    prefOpts = next;
    syncOpts();
    var b = NS.model.base();
    if (b.fixed) {
      banner(said + ', for the next practice or generated network you choose in Scenarios. ' +
             'A handout exercise keeps the handout\'s own setup.', 'info', 7000);
      return;
    }
    NS.app.go(NS.codes.encode({ level: b.level, opts: prefOpts, seed: NS.model.info().seed }));
    // loaded() explains a fresh Grid, OSPF or IPv6 network; otherwise say what changed.
    if ($('banner').classList.contains('hidden')) {
      banner(said + ': this is <code>' + esc(NS.model.code()) + '</code>, the same level with its own numbers. ' +
             'Your work on the other version is kept under its own code.', 'info', 7000);
    }
  }

  // W4: Animations and Background Traffic, kept by theme.js.
  function syncSettings() {
    var m = NS.theme.motion(), t = NS.theme.traffic();
    NS.packets.setMotion(m);
    if (NS.traffic && NS.traffic.setEnabled) NS.traffic.setEnabled(t === 'on');
    document.querySelectorAll('[data-role="motion-state"]').forEach(function (e) { e.textContent = m.charAt(0).toUpperCase() + m.slice(1); });
    document.querySelectorAll('[data-role="traffic-state"]').forEach(function (e) { e.textContent = t === 'on' ? 'On' : 'Off'; e.classList.toggle('on', t === 'on'); });
  }

  function openAbout() {
    if (!window.IzAbout) return;
    window.IzAbout.show({
      name: 'FlightPath',
      sub: 'IPv4 static routing, one hop at a time',
      about: 'FlightPath teaches IPv4 static routing. Each network code builds a small network of routers, LANs and PCs with ' +
             'the addresses already assigned; students add the static routes that make every PC reach every other PC and the ' +
             'Internet, and watch each packet travel, hop by hop, in ping, traceroute and a sniffer on any wire.',
      logo: 'images/ducky-flightpath.png',
      ohioLogo: '../Ohio-Primary-Logo.png'
    });
  }

  // ---- model changes --------------------------------------------------------------
  function onModel(kind) {
    if (kind === 'load') return;
    redraw();
    if (kind === 'routing') {
      updateGoals(true);
      if (routerId && routerTab === 'routes') { fillRoutes(); fillRoutes6(); }
      if (routerId && routerTab === 'vyos') fillVyos();
      if (routerId) fillOspf();
      // After the browser has moved focus (a Tab out of a grid field).
      setTimeout(refreshGrid, 0);
    }
  }

  function loaded(res) {
    cameFrom = {}; placing = null;
    Object.keys(terms).forEach(function (id) { NS.win.close('pc:' + id); if (terms[id]) terms[id].dispose(); });
    Object.keys(sniffs).forEach(function (lan) { NS.win.close('sniff:' + lan); });
    terms = {}; sniffs = {}; routerId = null; selected = null; hlLan = null;
    $('router-term').innerHTML = '';
    $('router-win').classList.add('hidden');
    setGoals(false);
    hideMenu();
    // The last network's message is not about this one.
    $('banner').classList.add('hidden');
    if (bannerTimer) { clearTimeout(bannerTimer); bannerTimer = null; }
    lastGoalsAllOk = null; viewTouched = false;
    // W15: the Topology Summary stays open for the new network.
    setDock(dockMode === 'summary');
    if (!NS.model.base().fixed) prefOpts = NS.model.base().opts;
    syncOpts();
    updateToolbar();
    redraw();
    fit();
    updateGoals(false);
    var gridEmpty = NS.model.gridMode() && NS.model.gridRows().every(function (r) { return !r.netText && !r.gwText; });
    var ospfFresh = NS.model.ospfMode() && nw().devices.every(function (d) { return !d.ospf; });
    if (gridEmpty) {
      banner('<strong>This is a Grid network:</strong> you plan the subnets. Fill in each LAN in the IP Grid first, and the LAN boxes ' +
             'and the routers follow' + (ospfFresh ? '; then turn OSPF on' : '') + '. <button type="button" class="link-btn" data-action="open-grid">Open the IP Grid</button>', 'info', 0);
    } else if (ospfFresh && !(res && res.resumed)) {
      banner('<strong>This is an OSPF network:</strong> only the edge router starts with a route, its default to the ISP. Turn OSPF on for each ' +
             'router\'s interfaces (its Configuration tab, or <code>set protocols ospf area 0 network</code> in its Terminal), and have the edge ' +
             'router advertise its default route.', 'info', 0);
    } else if (NS.model.v6Only() && !(res && res.resumed)) {
      banner('<strong>This network is IPv6 only:</strong> every LAN is a /64 of the site\'s ' + esc(addr(nw().block.network) + '/48') +
             ', the PCs set themselves up from their router\'s advertisements (SLAAC), and the routers need IPv6 routes: the Routes tab, ' +
             'or <code>set protocols static route6</code> in a Terminal. There is no NAT, so the edge router needs routes down to every LAN.', 'info', 0);
    } else if (NS.model.v6Mode() && !(res && res.resumed)) {
      banner('<strong>This network has IPv6 too:</strong> every LAN also has a /64 of the site\'s ' + esc(addr(nw().v6.block.network) + '/48') +
             '. The PCs set themselves up from their router\'s advertisements (SLAAC), and each router needs IPv6 routes as well as IPv4 ones: ' +
             'the Routes tab\'s IPv6 Routes, or <code>set protocols static route6</code> in its Terminal. There is no NAT for IPv6.', 'info', 0);
    } else if (res && res.resumed) {
      banner('Picked up where you left off on <code>' + esc(NS.model.code()) + '</code>. ' +
             '<button type="button" class="link-btn" data-action="reset-network">Start this network over</button>', 'info', 9000);
    }
  }

  function init() {
    svg = $('canvas'); vp = $('viewport');
    layers = { lans: $('layer-lans'), links: $('layer-links'), devices: $('layer-devices'), labels: $('layer-labels'), wires: $('layer-wires') };
    NS.packets.init($('layer-packets'));
    NS.win.init({ tabs: $('dock-tabs'), bodies: $('dock-bodies'), onDock: onDock,
                  onFront: function () { if (dockMode !== 'consoles') setDockMode('consoles', true); },
                  avoid: function () { var t = document.querySelector('.canvas-tools'); return t && t.offsetParent ? t.getBoundingClientRect() : null; } });
    setupDockModes();
    if (NS.traffic) NS.traffic.init();
    setupCanvas();
    syncSettings();
    // W2: a device takes focus back only after keyboard use, so a mouse does not raise its card.
    document.addEventListener('keydown', function () { lastKey = true; }, true);
    document.addEventListener('pointerdown', function () { lastKey = false; }, true);
    // W12: a banner pauses while the pointer or focus is on it.
    $('banner').addEventListener('pointerenter', function () { holdBanner(true); });
    $('banner').addEventListener('pointerleave', function () { if (!$('banner').contains(document.activeElement)) holdBanner(false); });
    $('banner').addEventListener('focusin', function () { holdBanner(true); });
    $('banner').addEventListener('focusout', function (ev) { if (!$('banner').contains(ev.relatedTarget)) holdBanner(false); });
    // W8: the router window's title bar moves it with the arrow keys.
    $('router-head').addEventListener('keydown', function (ev) {
      var a = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
      if (!a || ev.target !== $('router-head')) return;
      var w = $('router-win'), r = w.getBoundingClientRect(), step = ev.shiftKey ? 80 : 20;
      w.style.left = NS.win.leftFor(w, r.left + a[0] * step) + 'px';
      w.style.top = Math.max(0, Math.min(window.innerHeight - 40, r.top + a[1] * step)) + 'px';
      ev.preventDefault();
    });
    // Before any button's own handler: a double-tap's trailing click is not a press of what opened under it.
    document.addEventListener('click', function (ev) {
      if (!ghostAt) return;
      var fresh = Date.now() - ghostAt < 500;
      ghostAt = 0;
      if (fresh && !svg.contains(ev.target)) { ev.preventDefault(); ev.stopPropagation(); }
    }, true);
    document.addEventListener('click', function (ev) {
      if (longPressAt && Date.now() - longPressAt < 700 && !ev.target.closest('#ctx-menu')) { longPressAt = 0; return; }
      longPressAt = 0;
      keyClick = ev.detail === 0;
      var a = ev.target.closest('[data-action]');
      if (!ev.target.closest('#scen-drawer') && !(a && /scenarios$/.test(a.dataset.action))) toggleScenarios(false);
      if (a) { action(a.dataset.action, a); return; }
      if (!ev.target.closest('#menu') && !ev.target.closest('#menu-btn')) toggleMenu(false);
      if (!ev.target.closest('#goals-pop') && !ev.target.closest('#goal-meter')) setGoals(false);
      if (!ev.target.closest('#ctx-menu')) hideMenu();
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape') return;
      if (placing) { stopPlacing(); return; }
      // W1 (11): the card goes first, unless a dialog is open, which Escape closes too.
      if (!$('tooltip').classList.contains('hidden')) { hideTip(); if (!document.querySelector('.modal:not(.hidden)')) return; }
      if (!$('ctx-menu').classList.contains('hidden')) { hideMenu(); return; }
      if (openFly()) { toggleFly(openFly(), false); return; }
      if (!$('scen-drawer').classList.contains('hidden')) { toggleScenarios(false); return; }
      if (!$('gs-modal').classList.contains('hidden')) { closeGettingStarted(); return; }
      var open = document.querySelector('.modal:not(.hidden)');
      if (open) { modal(open.id, false); return; }
      if (!$('menu').classList.contains('hidden')) { toggleMenu(false); return; }
      if (!$('goals-pop').classList.contains('hidden')) { setGoals(false); return; }
      if (!$('router-win').classList.contains('hidden') && !(terms[routerId] && terms[routerId].busy())) closeRouter();
    });
    document.querySelectorAll('.modal .modal-backdrop').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.parentNode.id === 'gs-modal') closeGettingStarted(); else modal(b.parentNode.id, false);
      });
    });
    // W1 (11): the card stays while the pointer is on it.
    $('tooltip').addEventListener('pointerenter', function () { if (tipTimer) { clearTimeout(tipTimer); tipTimer = null; } });
    $('tooltip').addEventListener('pointerleave', function (ev) { if (ev.pointerType === 'mouse') hideTipSoon(); });
    // W1 (7): the router window's tabs, the tab pattern's keys.
    document.querySelector('#router-win .win-tabs').addEventListener('keydown', function (ev) {
      var tabs = Array.prototype.slice.call(this.querySelectorAll('[role="tab"]')), i = tabs.indexOf(document.activeElement);
      if (i < 0) return;
      var j = ev.key === 'ArrowRight' ? (i + 1) % tabs.length : ev.key === 'ArrowLeft' ? (i + tabs.length - 1) % tabs.length :
              ev.key === 'Home' ? 0 : ev.key === 'End' ? tabs.length - 1 : -1;
      if (j < 0) return;
      ev.preventDefault();
      showRouterTab(tabs[j].dataset.tab);
      tabs[j].focus();
    });
    // W1 (13): the canvas menu's arrow keys; Tab leaves it, and it closes.
    $('ctx-menu').addEventListener('keydown', function (ev) {
      var items = Array.prototype.slice.call(this.querySelectorAll('button')), i = items.indexOf(document.activeElement), n = items.length;
      if (!n) return;
      if (ev.key === 'Tab') { hideMenu(); return; }
      var j = ev.key === 'ArrowDown' ? (i + 1) % n : ev.key === 'ArrowUp' ? (i + n - 1) % n : ev.key === 'Home' ? 0 : ev.key === 'End' ? n - 1 : -1;
      if (j < 0) return;
      ev.preventDefault();
      items[j].focus();
    });
    // W1 (13): a drawer closes when focus moves on past it.
    [['menu', ['menu-btn'], function () { toggleMenu(false); }],
     ['scen-drawer', ['scen-btn', 'level-badge', 'menu'], function () { toggleScenarios(false); }],
     ['goals-pop', ['goal-meter'], function () { setGoals(false); }]].forEach(function (x) {
      $(x[0]).addEventListener('focusout', function (ev) {
        var to = ev.relatedTarget;
        if (!to || $(x[0]).contains(to) || x[1].some(function (id) { return $(id).contains(to); })) return;
        x[2]();
      });
    });
    $('router-head').addEventListener('pointerdown', dragRouterWindow);
    // U1: no fling after a fast drag, so the next tap still clicks (win.js).
    NS.win.noFling($('router-head'));
    NS.win.noFling(svg);
    $('router-win').addEventListener('pointerdown', function () { NS.win.raise($('router-win')); }, true);
    $('route-form').addEventListener('submit', function (ev) { ev.preventDefault(); addRouteFromForm(); });
    $('route6-form').addEventListener('submit', function (ev) { ev.preventDefault(); addRoute6FromForm(); });
    $('config-form').addEventListener('submit', function (ev) { ev.preventDefault(); applyConfig(); });
    $('load-form').addEventListener('submit', function (ev) { ev.preventDefault(); loadCode($('load-input').value); });
    $('grid-body').addEventListener('change', function (ev) { commitGrid(ev.target); });
    $('config-ospf').addEventListener('change', function (ev) { if (ev.target.dataset && ev.target.dataset.ospf) ospfChange(ev.target); });
    document.querySelectorAll('.fly-parent').forEach(function (par) {
      var id = par.querySelector('.fly').id;
      par.addEventListener('mouseenter', function () { hoverFly(id, true); });
      par.addEventListener('mouseleave', function () { hoverFly(id, false); });
    });
    $('grid-body').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && ev.target.dataset && ev.target.dataset.gridLan) { commitGrid(ev.target); ev.preventDefault(); }
    });
    window.addEventListener('resize', function () { if (NS.model.base()) applyView(); });
    NS.model.onChange(onModel);
  }

  NS.ui = {
    init: init, loaded: loaded, banner: banner, openRouter: openRouter, openPc: openPc, openSniffer: openSniffer, openGrid: openGrid,
    closeRouter: closeRouter, fit: fit, copy: copy, modal: modal, gettingStarted: gettingStarted, statusText: statusText,
    terms: function () { return terms; }, sniffers: function () { return sniffs; },
    view: function () { return view; }, hooks: hooks
  };
})(window.FlightPath = window.FlightPath || {});
