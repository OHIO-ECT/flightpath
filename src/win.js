/* =====================================================================
   win: floating windows and the dock, ENE's console model. A window
   opens floating over the canvas, where it can be dragged by its title
   bar, resized from its corner and raised by a click; its Dock button
   turns it into a tab in the dock along the bottom, and the tab's pop-out
   button floats it again where it last was. PC terminals and sniffers use
   it; the router window floats through raise() but never docks.

   A window's content is one element that moves between the two homes
   intact, so a terminal keeps its history and a sniffer its capture. The
   content fills its home (position: absolute; inset: 0).

   Public API:
     NS.win.init({ tabs, bodies, onDock, onFront, avoid })  -> the dock's tab strip and body area;
                                               onDock(n) hears the number of docked windows;
                                               onFront(key) hears a docked one brought to the front (W15);
                                               avoid() gives a rectangle new windows keep clear of
     NS.win.open(key, o)  -> a handle; o { title, sub, content, w, h, at, onClose, onShow, cls }
                             at 'right' opens it at the bottom right (the default is the bottom left)
                             reopening a key shows that window instead
     NS.win.get(key)      -> the handle, or null
     NS.win.close(key)
     NS.win.raise(el)     -> bring any floating element to the front
     NS.win.docked()      -> how many windows are in the dock
     NS.win.noFling(el)   -> make a touch drag on el end cleanly (U1, below)
     NS.win.leftFor(el, x) -> x, kept so el stays on the screen from side to side
   A handle: { key, content, setTitle(t, sub), show(), focus(), dock(), float(), close(), isDocked() }

   W1: a docked window's tab is a tab (the dock's strip is a tablist): its
   name, Float and Close are buttons, Left and Right move between the tabs,
   and a floating window takes focus (focus()) as a dialog.

   W6: a window opens clear of the area init's avoid() names (the canvas's
   zoom tools). W8: a window's title bar takes focus and the arrow keys move
   the window (Shift for a bigger step). W11: the title bar is a div, not a
   second banner landmark, and the window is named with its subtitle too.
   ===================================================================== */
(function (NS) {
  'use strict';

  var wins = {}, dockTabs = null, dockBodies = null, onDock = null, onFront = null, avoid = null;
  var topZ = 41, cascade = 0, activeDock = null;

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  function raise(node) { topZ += 1; node.style.zIndex = topZ; }

  function dockedCount() {
    var n = 0;
    for (var k in wins) if (wins[k].docked) n++;
    return n;
  }

  function notify() { if (onDock) onDock(dockedCount()); }

  // U1: a window stays on the screen from side to side, or its title bar's
  // Dock and close buttons and its grip end up out of reach. On a phone,
  // where a window is nearly as wide as the screen, any drag to the right
  // used to push them off (found by u1_touch_pass).
  function leftFor(f, x) { return Math.max(0, Math.min(window.innerWidth - f.getBoundingClientRect().width, x)); }

  function clamp(w) {
    var r = w.frame.getBoundingClientRect();
    var y = Math.max(0, Math.min(window.innerHeight - 40, r.top));
    w.frame.style.left = leftFor(w.frame, r.left) + 'px'; w.frame.style.top = y + 'px';
  }

  // U1: a fast touch drag that ends in a flick makes Chrome start a fling,
  // and the next tap anywhere only stops the fling: it never clicks, so the
  // button a student taps next does nothing (found by u1_touch_pass, with
  // real touch input). Cancelling touchmove on a drag surface means no fling
  // ever starts; taps there still click, since a tap has no touchmove.
  function noFling(el) {
    el.addEventListener('touchmove', function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false });
  }

  // Drag by the title bar and resize from the grip, with pointer events so
  // a finger works too.
  function track(handle, ev, move) {
    var sx = ev.clientX, sy = ev.clientY;
    handle.setPointerCapture && (function () { try { handle.setPointerCapture(ev.pointerId); } catch (e) { /* synthetic */ } })();
    function mv(e) { move(e.clientX - sx, e.clientY - sy); }
    function up() {
      handle.removeEventListener('pointermove', mv);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
    }
    handle.addEventListener('pointermove', mv);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
    ev.preventDefault();
  }

  function buildFrame(w) {
    var f = el('div', 'float-win app-win' + (w.o.cls ? ' ' + w.o.cls : ''));
    f.setAttribute('role', 'dialog');
    f.setAttribute('tabindex', '-1');
    f.dataset.key = w.key;
    var head = el('div', 'float-head',
      '<h2></h2><span class="float-sub"></span>' +
      '<button type="button" class="btn-icon win-dock" title="Dock it at the bottom" aria-label="Dock">Dock</button>' +
      '<button type="button" class="btn-icon win-close" title="Close" aria-label="Close">&#10005;</button>');
    var body = el('div', 'float-body');
    var grip = el('div', 'float-grip');
    grip.setAttribute('aria-hidden', 'true');
    head.setAttribute('tabindex', '0');
    head.setAttribute('role', 'group');
    f.appendChild(head); f.appendChild(body); f.appendChild(grip);
    noFling(head); noFling(grip);
    head.addEventListener('keydown', function (ev) { arrowMove(ev, head, f); });
    head.querySelector('.win-dock').addEventListener('click', function () { dock(w); });
    head.querySelector('.win-close').addEventListener('click', function () { close(w.key); });
    head.addEventListener('pointerdown', function (ev) {
      if (ev.target.closest('button')) return;
      var r = f.getBoundingClientRect();
      track(head, ev, function (dx, dy) {
        f.style.left = leftFor(f, r.left + dx) + 'px';
        f.style.top = Math.max(0, Math.min(window.innerHeight - 40, r.top + dy)) + 'px';
      });
    });
    grip.addEventListener('pointerdown', function (ev) {
      var r = f.getBoundingClientRect();
      track(grip, ev, function (dx, dy) {
        f.style.width = Math.max(300, Math.min(window.innerWidth - r.left - 4, r.width + dx)) + 'px';
        f.style.height = Math.max(170, Math.min(window.innerHeight - r.top - 4, r.height + dy)) + 'px';
      });
    });
    f.addEventListener('pointerdown', function () { raise(f); }, true);
    w.frame = f; w.frameBody = body;
    setTitle(w);
  }

  // W8: the arrow keys on a focused title bar move its window.
  function arrowMove(ev, head, f) {
    var a = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
    if (!a || ev.target !== head) return;
    var r = f.getBoundingClientRect(), step = ev.shiftKey ? 80 : 20;
    f.style.left = leftFor(f, r.left + a[0] * step) + 'px';
    f.style.top = Math.max(0, Math.min(window.innerHeight - 40, r.top + a[1] * step)) + 'px';
    ev.preventDefault();
  }

  function setTitle(w) {
    var name = w.title + (w.sub ? ' ' + w.sub : '');
    if (w.frame) {
      w.frame.querySelector('h2').textContent = w.title;
      w.frame.querySelector('.float-sub').textContent = w.sub || '';
      w.frame.setAttribute('aria-label', name);
      w.frame.querySelector('.float-head').setAttribute('aria-label', name + ' window: the arrow keys move it');
    }
    if (w.tab) {
      var name = w.title + (w.sub ? ' ' + w.sub : '');
      w.tab.querySelector('.tab-name').textContent = name;
      w.tab.querySelector('.popout').setAttribute('aria-label', 'Float ' + name);
      w.tab.querySelector('.close').setAttribute('aria-label', 'Close ' + name);
    }
  }

  function place(w) {
    var f = w.frame;
    var width = Math.min(w.o.w || 620, window.innerWidth - 16);
    var height = Math.min(w.o.h || 320, window.innerHeight - 80, Math.max(170, Math.round(window.innerHeight / 2)));
    f.style.width = width + 'px'; f.style.height = height + 'px';
    if (w.pos) { f.style.left = w.pos[0] + 'px'; f.style.top = w.pos[1] + 'px'; return; }
    var off = (cascade++ % 6) * 28;
    var x = w.o.at === 'right' ? window.innerWidth - width - 24 - off : 24 + off;
    var left = Math.max(8, Math.min(window.innerWidth - width - 8, x)), top = Math.max(60, window.innerHeight - height - 56 - off);
    // W6: clear of the canvas's tools, above them where there is room, else beside them.
    var keep = avoid && avoid();
    if (keep && keep.width && left < keep.right && keep.left < left + width && top < keep.bottom && keep.top < top + height) {
      if (keep.top - height - 8 >= 60) top = keep.top - height - 8;
      else left = Math.max(8, keep.left - width - 8);
    }
    f.style.left = left + 'px';
    f.style.top = top + 'px';
  }

  function floatIt(w) {
    if (w.tab) {
      var r = w.tab;
      w.tab = null;
      r.parentNode.removeChild(r);
      if (w.dockBody && w.dockBody.parentNode) w.dockBody.parentNode.removeChild(w.dockBody);
      w.dockBody = null;
      if (activeDock === w.key) { activeDock = null; showAnyDocked(); }
    }
    w.docked = false;
    buildFrame(w);
    document.body.appendChild(w.frame);
    place(w);
    w.frameBody.appendChild(w.content);
    raise(w.frame);
    notify();
    if (w.o.onShow) w.o.onShow();
  }

  function dock(w) {
    if (w.docked) return;
    if (w.frame) {
      var r = w.frame.getBoundingClientRect();
      w.pos = [r.left, r.top];
      w.o.w = r.width; w.o.h = r.height;
      w.frame.parentNode.removeChild(w.frame);
      w.frame = null;
    }
    w.docked = true;
    var id = 'dock-' + w.key.replace(/[^A-Za-z0-9]/g, '-');
    var tab = el('div', 'tab-item',
      '<button type="button" class="tab-name" role="tab" id="' + id + '-tab" aria-controls="' + id + '" aria-selected="false"></button>' +
      '<button type="button" class="popout" title="Float it over the canvas" aria-label="Float">&#10697;</button>' +
      '<button type="button" class="close" title="Close" aria-label="Close">&#10005;</button>');
    tab.setAttribute('role', 'none');
    tab.dataset.key = w.key;
    tab.addEventListener('click', function (ev) {
      if (ev.target.closest('.popout')) { floatIt(w); return; }
      if (ev.target.closest('.close')) { close(w.key); return; }
      showDocked(w.key);
      front(w.key);
    });
    var body = el('div', 'dock-body');
    body.id = id;
    body.setAttribute('role', 'tabpanel');
    body.setAttribute('aria-labelledby', id + '-tab');
    body.dataset.key = w.key;
    body.appendChild(w.content);
    dockTabs.appendChild(tab);
    dockBodies.appendChild(body);
    w.tab = tab; w.dockBody = body;
    setTitle(w);
    notify();
    showDocked(w.key);
    front(w.key);
  }

  // W15: a docked window brought to the front on purpose (docked, its tab
  // clicked or reached by the arrow keys, or opened again), not one shown
  // because another left the dock.
  function front(key) { if (onFront) onFront(key); }

  function showDocked(key) {
    activeDock = key;
    Array.prototype.forEach.call(dockTabs.children, function (t) {
      var on = t.dataset.key === key, b = t.querySelector('.tab-name');
      t.classList.toggle('active', on);
      if (b) { b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; }
    });
    Array.prototype.forEach.call(dockBodies.children, function (b) { b.classList.toggle('hidden', b.dataset.key !== key); });
    var w = wins[key];
    if (w && w.o.onShow) w.o.onShow();
  }

  function showAnyDocked() {
    for (var k in wins) if (wins[k].docked) { showDocked(k); return; }
  }

  function open(key, o) {
    var w = wins[key];
    if (w) { show(w); return handle(w); }
    w = wins[key] = { key: key, o: o, title: o.title, sub: o.sub || '', content: o.content, docked: false, frame: null, tab: null, pos: null };
    if (o.docked) dock(w); else floatIt(w);
    return handle(w);
  }

  function show(w) {
    if (w.docked) { notify(); showDocked(w.key); front(w.key); }
    else { raise(w.frame); clamp(w); if (w.o.onShow) w.o.onShow(); }
  }

  function close(key) {
    var w = wins[key];
    if (!w) return;
    delete wins[key];
    if (w.frame && w.frame.parentNode) w.frame.parentNode.removeChild(w.frame);
    if (w.tab && w.tab.parentNode) w.tab.parentNode.removeChild(w.tab);
    if (w.dockBody && w.dockBody.parentNode) w.dockBody.parentNode.removeChild(w.dockBody);
    if (activeDock === key) { activeDock = null; showAnyDocked(); }
    notify();
    if (w.o.onClose) w.o.onClose();
  }

  function handle(w) {
    return {
      key: w.key, content: w.content,
      setTitle: function (t, sub) { w.title = t; if (sub !== undefined) w.sub = sub; setTitle(w); },
      show: function () { show(w); },
      focus: function () {
        var t = w.docked ? (w.tab && w.tab.querySelector('.tab-name')) : w.frame;
        if (t) t.focus({ preventScroll: true });
      },
      dock: function () { dock(w); },
      float: function () { if (w.docked) floatIt(w); },
      close: function () { close(w.key); },
      isDocked: function () { return !!w.docked; }
    };
  }

  function get(key) { return wins[key] ? handle(wins[key]) : null; }

  function init(o) {
    dockTabs = o.tabs; dockBodies = o.bodies; onDock = o.onDock || null; onFront = o.onFront || null; avoid = o.avoid || null;
    // The tab pattern: Left and Right (Home, End) move between the docked windows.
    dockTabs.addEventListener('keydown', function (ev) {
      var tabs = Array.prototype.slice.call(dockTabs.querySelectorAll('.tab-name')), i = tabs.indexOf(document.activeElement);
      if (i < 0) return;
      var j = ev.key === 'ArrowRight' ? (i + 1) % tabs.length : ev.key === 'ArrowLeft' ? (i + tabs.length - 1) % tabs.length :
              ev.key === 'Home' ? 0 : ev.key === 'End' ? tabs.length - 1 : -1;
      if (j < 0) return;
      ev.preventDefault();
      showDocked(tabs[j].parentNode.dataset.key);
      front(tabs[j].parentNode.dataset.key);
      tabs[j].focus();
    });
    window.addEventListener('resize', function () { for (var k in wins) if (wins[k].frame) clamp(wins[k]); });
  }

  NS.win = { init: init, open: open, get: get, close: close, raise: raise, docked: dockedCount, noFling: noFling, leftFor: leftFor };
})(window.FlightPath = window.FlightPath || {});
