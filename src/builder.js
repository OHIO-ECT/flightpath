/* =====================================================================
   builder: the Scenario Builder (A1). FlightPath opened at #edit
   (index.html#edit) becomes an editor for the drawn scenarios in
   src/scenarios.js, instead of a network to route; nothing in the menus
   leads here, so students never meet it.

   The author picks a scenario (or starts one) and works on the canvas:
   drag an icon, a name, a port label, a LAN box (its corners resize it),
   its name or its Network Number lines; add routers, PCs and LANs; wire a
   device to a LAN. The side panel edits what the canvas cannot show:
   names, colours, port names, a practice level's prefix choices, an
   exercise's networks. Roles and LAN kinds follow from the wiring
   (scenfile.derive), every edit is checked at once (scenfile.check), and
   a scenario that passes is built as FlightPath would build it and routed
   with its answer: every path must fail before the answer routes and
   work after them. That is the preview on the canvas, with real numbers.

   Download writes the whole file (scenfile.serialize) for the author to
   put in place of src/scenarios.js; the page cannot write it itself. The
   draft lives in localStorage (flightpath.builder) until then, so a
   reload keeps it, and Try It opens FlightPath on the draft in a new tab
   (index.html?try, which levels.js honours).

   W14: each row of chips or swatches in the panel is a group named by its
   heading, the port fields and Unwire buttons are named for their ports,
   Enter (or Space) on a device selects it, and the arrow keys move what is
   selected (Shift for a bigger step), each step undoable.

   Public API:
     NS.builder.init()      -> take the page over (app.js calls it for #edit)
     NS.builder.state()     -> { data, cur, sel, tool, wireFrom, seed, view } (tests)
     NS.builder.shown()     -> { nw, base, probs, answer } for the scenario on screen (tests)
     NS.builder.act(name, arg) -> run a toolbar or panel action by name (tests)
     NS.builder.KEY         -> the localStorage key
   ===================================================================== */
(function (NS) {
  'use strict';

  var net = NS.net, SF = NS.scenfile;
  var KEY = 'flightpath.builder';
  var SNAP = 5, MIN_W = 120, MIN_H = 70, SLOP = 4;
  var $ = function (id) { return document.getElementById(id); };
  var PC_FOR_LAN = { purple: 'purple', green: 'green', orange: 'orange', blue: 'blue', gray: 'yellow', yellow: 'yellow', red: 'red',
                     pink: 'red', teal: 'green', lime: 'green', sky: 'blue', indigo: 'purple', tan: 'orange' };
  var NEW_LAN_COLORS = ['purple', 'green', 'orange', 'blue', 'gray', 'yellow', 'pink', 'teal', 'lime', 'sky', 'indigo', 'tan'];
  var SIZES_SHOWN = [20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30];
  // A4: ENE's pickers. The nine name positions with ENE's arrows, the fonts
  // each shown in its own typeface, and the sizes.
  var POS_GLYPH = { 'top-left': '&#8598;', top: '&#8593;', 'top-right': '&#8599;', left: '&#8592;', center: '&#8226;',
                    right: '&#8594;', 'bottom-left': '&#8601;', bottom: '&#8595;', 'bottom-right': '&#8600;' };
  var FONT_NAME = { sans: 'Sans', serif: 'Serif', mono: 'Mono' };
  var FONT_CSS = { sans: "'Segoe UI', Arial, sans-serif", serif: "Georgia, 'Times New Roman', serif", mono: "Consolas, 'Courier New', monospace" };
  // A6: what each field in a LAN's numbers text fills in with.
  var FIELD_HELP = { cidr: 'network/prefix', network: 'the network number', prefix: 'the prefix length', first: 'the first usable address',
                     last: 'the last usable address', broadcast: 'the broadcast address', mask: 'the mask, dotted', hosts: 'how many usable addresses',
                     gateway: "the gateway's address (the ISP's on the WAN)", name: "the LAN's name" };

  var file = null, fileText = '', data = null, cur = { kind: 'practice', i: 0 };
  var sel = null, tool = 'select', wireFrom = null, undo = [], redo = [], seed = 1, armed = null, note = null;
  var view = { k: 1, tx: 0, ty: 0 }, svg = null, vp = null, layers = null, edit = null;
  var shown = null, drag = null, booted = false;

  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function esc(s) { return NS.render.esc(s); }
  function scen() { return data[cur.kind][cur.i]; }
  function isEx(kind) { return (kind || cur.kind) === 'exercises'; }
  function snap(v) { return Math.round(v / SNAP) * SNAP; }
  function fmt(n) { return net.formatAddr(n); }
  function cidr(n, p) { return fmt(n) + '/' + p; }
  function isErr(p) { return p.level === 'error'; }
  function lanOf(s, id) { return s.lans.filter(function (l) { return l.id === id; })[0] || null; }
  function devOf(s, id) { return s.devices.filter(function (d) { return d.id === id; })[0] || null; }
  function title(s, kind) { return s.short || (isEx(kind) ? 'Exercise ' + s.n : 'L' + s.id); }
  function codeFor(s, kind) { return isEx(kind) ? NS.codes.exerciseCode(s.n) : NS.codes.encode({ level: s.id, opts: 0, seed: seed }); }
  function inFile(s, kind) {
    return file[kind].filter(function (o) { return isEx(kind) ? o.n === s.n : o.id === s.id; })[0] || null;
  }
  function hint(text) { $('b-hint').textContent = text || ''; }

  // ---- the draft: kept in this browser until it is downloaded ------------------------
  function snapshot() { return JSON.stringify({ data: data, cur: cur }); }

  function store() {
    try { window.localStorage.setItem(KEY, JSON.stringify({ v: 1, from: NS.rng.fnv1a(fileText), data: data, cur: cur })); } catch (e) { /* private window */ }
  }

  function restore() {
    try {
      var o = JSON.parse(window.localStorage.getItem(KEY) || 'null');
      if (o && o.v === 1 && o.data && o.data.version === 1 && Array.isArray(o.data.practice) && Array.isArray(o.data.exercises) &&
          o.data.practice.length && o.cur && o.data[o.cur.kind] && o.data[o.cur.kind][o.cur.i]) return o;
    } catch (e) { /* storage off or corrupt: start from the file */ }
    return null;
  }

  // Every change: a snapshot for Undo first, then the change, then commit().
  function begin() {
    undo.push(snapshot());
    if (undo.length > 80) undo.shift();
    redo.length = 0;
    armed = null;
  }

  function commit() { refresh(); store(); }

  function undoIt() {
    if (!undo.length) return;
    redo.push(snapshot());
    var o = JSON.parse(undo.pop());
    data = o.data; cur = o.cur; sel = null; wireFrom = null;
    commit();
  }

  function redoIt() {
    if (!redo.length) return;
    undo.push(snapshot());
    var o = JSON.parse(redo.pop());
    data = o.data; cur = o.cur; sel = null; wireFrom = null;
    commit();
  }

  // ---- building the preview ---------------------------------------------------------
  function infoFor(s, kind) {
    if (isEx(kind)) return { kind: 'fixed', code: NS.codes.exerciseCode(s.n), scenario: s.n, level: null, opts: 0 };
    return { kind: 'net', level: s.id, opts: 0, seed: seed, code: NS.codes.encode({ level: s.id, opts: 0, seed: seed }) };
  }

  // The answer, as a student would type it: every path should fail without
  // it and work with it.
  function answerCheck(info, base) {
    NS.model.load(info, { base: base });
    var before = NS.engine.goals(NS.model.effective());
    var sol = NS.gen.solution(base), bad = [];
    Object.keys(sol).forEach(function (rid) {
      sol[rid].forEach(function (r) {
        var res = NS.model.addRoute(rid, cidr(r.network, r.prefix), fmt(r.via));
        if (res && res.error) bad.push(res.error);
      });
    });
    return { before: before, after: NS.engine.goals(NS.model.effective()), sol: sol, bad: bad };
  }

  function addressChecks(out) {
    var nw = out.nw;
    nw.lans.forEach(function (l) {
      var seen = {};
      l.members.forEach(function (m) {
        var d = nw.devById[m.dev], f = d.ifaces.filter(function (x) { return x.name === m.ifc; })[0];
        if (!f || f.ip === null || f.ip === undefined) return;
        if (seen[f.ip]) out.probs.push({ level: 'error', text: l.id + ' has no address left for ' + d.name + ': give it a bigger prefix.', ref: { t: 'lan', id: l.id } });
        seen[f.ip] = true;
      });
      if (l.network === null) return;
      NS.engine.HOSTS.forEach(function (h) {
        if (net.align(h.ip, l.prefix) === l.network) {
          out.probs.push({ level: 'warn', text: l.id + ' holds ' + fmt(h.ip) + ' (' + h.name + '), an Internet host the PCs ping, which then cannot be reached.', ref: { t: 'lan', id: l.id } });
        }
      });
    });
  }

  // A practice level's codes stay put as long as its signature does.
  function movedCodes(s, probs) {
    var was = inFile(s, 'practice');
    if (!was) return;
    var a = clone(was);
    SF.derive(a);
    if (SF.signature(a) !== SF.signature(s)) {
      probs.push({ level: 'warn', ref: { t: 'scen' },
        text: 'Every L' + s.id + ' code opens a different network now, codes already handed out too: its LANs, devices, ports or prefix choices changed. Moving, renaming and recolouring never do this.' });
    }
  }

  // A scenario that does not build yet still draws, without numbers.
  function draft(s) {
    var devices = s.devices.map(function (d) {
      return { id: d.id, type: d.type, name: d.name, x: d.x, y: d.y, color: d.color, nameAt: d.nameAt || null, label: null, routes: [],
               ifaces: d.ifaces.map(function (f) { return { name: f.name, lan: f.lan, role: f.role, labelDy: f.labelDy || null, labelAt: f.labelAt || null, ip: null, prefix: null }; }) };
    });
    var byId = {};
    devices.forEach(function (d) { byId[d.id] = d; });
    var lanById = {}, links = [];
    var lans = s.lans.map(function (l) {
      var t = isEx() && s.fixed && s.fixed[l.id] ? s.fixed[l.id] : isEx() ? 'not set yet' : 'from the code', q = isEx() ? '?' : 'from the code';
      var v = { cidr: t, network: q, prefix: q, first: q, last: q, broadcast: q, mask: q, hosts: q, gateway: q, name: l.id };
      var o = { id: l.id, kind: l.kind, color: l.color, box: l.box, info: l.info, title: l.title || null, nameLeft: !!l.nameLeft, nameBottom: !!l.nameBottom,
                nameAt: l.nameAt || null, namePos: l.namePos || null, fontFamily: l.fontFamily || null, fontSize: l.fontSize || null,
                infoFont: l.infoFont || null, infoSize: l.infoSize || null, infoBold: !!l.infoBold, infoItalic: !!l.infoItalic, infoAlign: l.infoAlign || null,
                network: null, prefix: null, need: null, members: [], lines: NS.render.lanTemplate(l).map(function (x) { return NS.render.fill(x, v); }) };
      devices.forEach(function (d) { d.ifaces.forEach(function (f) { if (f.lan === l.id) o.members.push({ dev: d.id, ifc: f.name }); }); });
      return o;
    });
    lans.forEach(function (l) {
      lanById[l.id] = l;
      var ms = NS.model.hubFirst(l.members, byId);
      for (var i = 1; i < ms.length; i++) links.push({ id: l.id + ':' + i, lan: l.id, a: ms[0].dev, ai: ms[0].ifc, b: ms[i].dev, bi: ms[i].ifc });
    });
    return { lans: lans, lanById: lanById, devices: devices, devById: byId, links: links, grid: false, ospf: false, def: s };
  }

  function build() {
    var s = scen(), probs = SF.check(s, cur.kind, data), out = { probs: probs, nw: null, base: null, answer: null };
    if (!probs.some(isErr)) {
      try {
        var info = infoFor(s, cur.kind);
        out.base = NS.gen.build(info, s);
        out.answer = answerCheck(info, out.base);
        NS.model.load(info, { base: out.base });
        out.nw = NS.model.effective();
        addressChecks(out);
      } catch (e) {
        probs.push({ level: 'error', text: 'It does not build: ' + e.message, ref: null });
        out.nw = null; out.answer = null;
      }
    }
    if (!out.nw) out.nw = draft(s);
    if (!isEx()) movedCodes(s, probs);
    return out;
  }

  // ---- the canvas --------------------------------------------------------------------
  function applyView() { vp.setAttribute('transform', 'translate(' + view.tx + ',' + view.ty + ') scale(' + view.k + ')'); }

  function fit() {
    var b = NS.render.bounds(shown.nw), r = svg.getBoundingClientRect(), pad = 30;
    if (!r.width || !r.height) return;
    view.k = Math.max(0.25, Math.min((r.width - pad * 2) / b.w, (r.height - pad * 2) / b.h, 1.3));
    view.tx = (r.width - b.w * view.k) / 2 - b.x * view.k;
    view.ty = (r.height - b.h * view.k) / 2 - b.y * view.k;
    applyView();
  }

  function zoomAt(f, sx, sy) {
    var k = Math.max(0.25, Math.min(4, view.k * f));
    view.tx = sx - (sx - view.tx) * (k / view.k);
    view.ty = sy - (sy - view.ty) * (k / view.k);
    view.k = k;
    applyView();
  }

  function local(ev) { var r = svg.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; }
  function world(ev) { var p = local(ev); return { x: (p.x - view.tx) / view.k, y: (p.y - view.ty) / view.k }; }

  function highlight() {
    if (!sel) return [];
    if (sel.t === 'lan') return [sel.id];
    var d = shown.nw.devById[sel.id];
    return d ? d.ifaces.map(function (f) { return f.lan; }) : [];
  }

  function draw() {
    shown.nw.devices.forEach(function (d) { d.label = null; });
    NS.render.draw(layers, shown.nw, { selected: sel && sel.t === 'dev' ? sel.id : null, highlight: highlight() });
    drawEdit();
  }

  function drawEdit() {
    while (edit.firstChild) edit.removeChild(edit.firstChild);
    var el = NS.render.svgEl;
    if (sel && sel.t === 'lan') {
      var l = lanOf(scen(), sel.id);
      if (l) {
        var b = l.box;
        edit.appendChild(el('rect', { x: b[0] - 4, y: b[1] - 4, width: b[2] + 8, height: b[3] + 8, rx: 17, 'class': 'b-sel' }));
        [['tl', b[0], b[1]], ['tr', b[0] + b[2], b[1]], ['bl', b[0], b[1] + b[3]], ['br', b[0] + b[2], b[1] + b[3]]].forEach(function (c) {
          edit.appendChild(el('rect', { x: c[1] - 8, y: c[2] - 8, width: 16, height: 16, rx: 3, 'class': 'b-handle b-handle-' + c[0], 'data-corner': c[0] }));
        });
      }
    }
    if (wireFrom && shown.nw.devById[wireFrom]) {
      var d = shown.nw.devById[wireFrom];
      edit.appendChild(el('circle', { cx: d.x, cy: d.y, r: 46, 'class': 'b-wire-from' }));
    }
    if (drag && drag.rubber && drag.moved) {
      var r = rubberRect(drag);
      edit.appendChild(el('rect', { x: r.x, y: r.y, width: r.w, height: r.h, rx: 14, 'class': 'b-rubber' }));
    }
  }

  // While a drag is on, only positions change: they go straight into the
  // network on screen, and the whole preview is rebuilt when the drag ends.
  function drawFast() {
    var s = scen(), nw = shown.nw;
    nw.devices.forEach(function (d) {
      var o = devOf(s, d.id);
      if (!o) return;
      d.x = o.x; d.y = o.y; d.nameAt = o.nameAt || null;
      d.ifaces.forEach(function (f) {
        var g = o.ifaces.filter(function (x) { return x.name === f.name; })[0];
        if (g) { f.labelAt = g.labelAt || null; f.labelDy = g.labelDy || null; }
      });
    });
    nw.lans.forEach(function (l) {
      var o = lanOf(s, l.id);
      if (o) { l.box = o.box; l.info = o.info; l.nameAt = o.nameAt || null; }
    });
    draw();
  }

  function targetOf(node) {
    var c = node.closest('[data-corner]');
    if (c) return { t: 'corner', corner: c.getAttribute('data-corner'), id: sel && sel.id };
    var n = node.closest('.dev-label');
    if (n) return { t: 'name', id: n.getAttribute('data-id'), el: n };
    var p = node.closest('.if-label');
    if (p) return { t: 'port', id: p.getAttribute('data-id'), ifc: p.getAttribute('data-if'), el: p };
    var d = node.closest('.dev');
    if (d) return { t: 'dev', id: d.getAttribute('data-id') };
    var g = node.closest('.lan');
    if (g) {
      var id = g.getAttribute('data-lan');
      var cls = node.getAttribute('class') || '';
      if (/\blan-(name|title)\b/.test(cls)) return { t: 'lanname', id: id };
      if (/\blan-info\b/.test(cls)) return { t: 'laninfo', id: id };
      return { t: 'lan', id: id };
    }
    var w = node.closest('[data-lan]');
    if (w) return { t: 'wire', id: w.getAttribute('data-lan') };
    return { t: 'bg' };
  }

  function lanAt(s, p) {
    for (var i = s.lans.length - 1; i >= 0; i--) {
      var b = s.lans[i].box;
      if (s.lans[i].id !== 'WAN' && p.x >= b[0] && p.x <= b[0] + b[2] && p.y >= b[1] && p.y <= b[1] + b[3]) return s.lans[i];
    }
    return null;
  }

  function rubberRect(dr) {
    var a = dr.w0, b = dr.w1 || dr.w0;
    return { x: snap(Math.min(a.x, b.x)), y: snap(Math.min(a.y, b.y)), w: snap(Math.abs(b.x - a.x)), h: snap(Math.abs(b.y - a.y)) };
  }

  // Where a dragged thing started, read from the scenario or the drawing.
  function startOf(tg, s) {
    var d, l;
    if (tg.t === 'dev') { d = devOf(s, tg.id); return { x: d.x, y: d.y }; }
    if (tg.t === 'name') return { x: +tg.el.getAttribute('data-lx'), y: +tg.el.getAttribute('data-ly'), anchor: tg.el.getAttribute('data-anchor') };
    if (tg.t === 'port') {
      var t = tg.el.querySelector('text'), c = shown.nw.devById[tg.id];
      return { x: +t.getAttribute('x') - c.x, y: +t.getAttribute('y') - c.y, anchor: t.getAttribute('text-anchor') || 'start' };
    }
    l = lanOf(s, tg.id);
    if (tg.t === 'lanname') { var nm = NS.render.lanName(l); return { x: nm.x - l.box[0], y: nm.y - l.box[1], anchor: nm.anchor }; }
    if (tg.t === 'laninfo') return { info: l.info.slice() };
    var inside = [];
    if (tg.t === 'lan') {
      s.devices.forEach(function (o) {
        var b = l.box;
        if (o.type === 'client' && o.ifaces.some(function (f) { return f.lan === l.id; }) && o.x >= b[0] && o.x <= b[0] + b[2] && o.y >= b[1] && o.y <= b[1] + b[3]) {
          inside.push({ id: o.id, x: o.x, y: o.y });
        }
      });
    }
    return { box: l.box.slice(), info: l.info.slice(), inside: inside };
  }

  function applyDrag(tg, st, dx, dy, s) {
    var d, f, l;
    if (tg.t === 'dev') { d = devOf(s, tg.id); d.x = snap(st.x + dx); d.y = snap(st.y + dy); return; }
    if (tg.t === 'name') { d = devOf(s, tg.id); d.nameAt = [Math.round(st.x + dx), Math.round(st.y + dy), st.anchor]; return; }
    if (tg.t === 'port') {
      d = devOf(s, tg.id);
      f = d.ifaces.filter(function (x) { return x.name === tg.ifc; })[0];
      if (f) { f.labelAt = [Math.round(st.x + dx), Math.round(st.y + dy), st.anchor]; delete f.labelDy; }
      return;
    }
    l = lanOf(s, tg.id);
    if (!l) return;
    if (tg.t === 'lanname') { l.nameAt = [Math.round(st.x + dx), Math.round(st.y + dy), st.anchor]; return; }
    if (tg.t === 'laninfo') { l.info = [snap(st.info[0] + dx), snap(st.info[1] + dy)]; return; }
    if (tg.t === 'lan') {
      var mx = snap(st.box[0] + dx) - st.box[0], my = snap(st.box[1] + dy) - st.box[1];
      l.box = [st.box[0] + mx, st.box[1] + my, st.box[2], st.box[3]];
      l.info = [st.info[0] + mx, st.info[1] + my];
      st.inside.forEach(function (o) { var c = devOf(s, o.id); if (c) { c.x = o.x + mx; c.y = o.y + my; } });
      return;
    }
    if (tg.t === 'corner') {
      var b = st.box, x0 = b[0], y0 = b[1], x1 = b[0] + b[2], y1 = b[1] + b[3];
      if (/l/.test(tg.corner)) x0 = Math.min(snap(x0 + dx), x1 - MIN_W); else x1 = Math.max(snap(x1 + dx), x0 + MIN_W);
      if (/t/.test(tg.corner)) y0 = Math.min(snap(y0 + dy), y1 - MIN_H); else y1 = Math.max(snap(y1 + dy), y0 + MIN_H);
      l.box = [x0, y0, x1 - x0, y1 - y0];
      // The Network Number lines keep their place from the box's nearest corners.
      l.info = [st.info[0] + (/l/.test(tg.corner) ? x0 - b[0] : 0), st.info[1] + (/t/.test(tg.corner) ? 0 : y1 - (b[1] + b[3]))];
    }
  }

  function setupCanvas() {
    svg.addEventListener('pointerdown', function (ev) {
      if (ev.button > 0) return;
      var tg = targetOf(ev.target);
      if (tg.t === 'corner' && !tg.id) return;
      drag = { id: ev.pointerId, tg: tg, x0: ev.clientX, y0: ev.clientY, w0: world(ev), vx: view.tx, vy: view.ty, moved: false, began: false, st: null,
               rubber: tool === 'lan' && tg.t !== 'dev' && tg.t !== 'name' && tg.t !== 'port' && tg.t !== 'corner' };
      try { svg.setPointerCapture(ev.pointerId); } catch (e) { /* synthetic events */ }
      ev.preventDefault();
    });
    svg.addEventListener('pointermove', function (ev) {
      if (!drag || ev.pointerId !== drag.id) return;
      var dx = ev.clientX - drag.x0, dy = ev.clientY - drag.y0;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < SLOP) return;
      drag.moved = true;
      if (drag.rubber) { drag.w1 = world(ev); drawEdit(); return; }
      var tg = drag.tg, editable = tool === 'select' && ['dev', 'name', 'port', 'lan', 'lanname', 'laninfo', 'corner'].indexOf(tg.t) >= 0;
      if (!editable) { view.tx = drag.vx + dx; view.ty = drag.vy + dy; applyView(); return; }
      var s = scen();
      if (!drag.began) { begin(); drag.began = true; drag.st = startOf(tg, s); sel = selectFor(tg) || sel; }
      applyDrag(tg, drag.st, dx / view.k, dy / view.k, s);
      drawFast();
    });
    function end(ev) {
      if (!drag || ev.pointerId !== drag.id) return;
      var dr = drag;
      drag = null;
      if (dr.moved) {
        if (dr.rubber) { var r = rubberRect(dr); addLan(r.w >= 40 && r.h >= 40 ? r : { x: r.x, y: r.y }); }
        else if (dr.began) commit();
        return;
      }
      if (ev.type === 'pointerup') click(dr.tg, dr.w0);
    }
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
    svg.addEventListener('dblclick', function (ev) {
      var tg = targetOf(ev.target);
      if (tg.t !== 'laninfo' && tg.t !== 'lanname') return;
      sel = { t: 'lan', id: tg.id };
      refresh();
      var f = $('b-props').querySelector(tg.t === 'laninfo' ? '[data-f="infoLines"]' : '[data-f="lan-id"], [data-f="title"]');
      if (f) { f.focus(); if (f.select) f.select(); }
    });
    svg.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      var p = local(ev);
      zoomAt(ev.deltaY < 0 ? 1.12 : 1 / 1.12, p.x, p.y);
    }, { passive: false });
    if (NS.win && NS.win.noFling) NS.win.noFling(svg);
  }

  // W14: the keyboard's way to move what is selected, one step at a time (undoable).
  function nudge(dx, dy) {
    var s = scen(), tg = sel.t === 'dev' ? { t: 'dev', id: sel.id } : { t: 'lan', id: sel.id };
    if ((tg.t === 'dev' && !devOf(s, tg.id)) || (tg.t === 'lan' && !lanOf(s, tg.id))) return;
    begin();
    applyDrag(tg, startOf(tg, s), dx, dy, s);
    commit();
    refocus();
  }

  // Drawing replaces the canvas, so the selected device takes focus back.
  function refocus() {
    if (!sel || sel.t !== 'dev') return;
    var g = layers.devices.querySelector('g.dev[data-id="' + sel.id + '"]');
    if (g) g.focus({ preventScroll: true });
  }

  function selectFor(tg) {
    if (tg.t === 'dev' || tg.t === 'name' || tg.t === 'port') return { t: 'dev', id: tg.id };
    if (tg.t === 'lan' || tg.t === 'lanname' || tg.t === 'laninfo' || tg.t === 'wire') return { t: 'lan', id: tg.id };
    if (tg.t === 'corner' && sel) return sel;
    return null;
  }

  function click(tg, p) {
    var picked = selectFor(tg);
    if (tool === 'router') { addRouter(p); return; }
    if (tool === 'pc') { addPc(p); return; }
    if (tool === 'lan') { addLan({ x: snap(p.x), y: snap(p.y) }); return; }
    if (tool === 'wire') {
      if (picked && picked.t === 'dev') {
        var d = devOf(scen(), picked.id);
        if (d.type === 'cloud') { hint('The Internet stays on the WAN. Pick a router or a PC.'); return; }
        wireFrom = d.id; sel = picked;
        hint('Now click the LAN to wire ' + d.name + ' to.');
        refresh();
        return;
      }
      if (picked && picked.t === 'lan' && wireFrom) { connect(wireFrom, picked.id); return; }
      hint('Wire: click a router or a PC, then the LAN to wire it to.');
      return;
    }
    sel = picked;
    armed = null;
    refresh();
  }

  // ---- what the tools make ---------------------------------------------------------------
  function setTool(t) {
    tool = t;
    if (t !== 'wire') wireFrom = null;
    document.querySelectorAll('#b-tools [data-tool]').forEach(function (b) { b.classList.toggle('on', b.dataset.tool === t); b.setAttribute('aria-pressed', b.dataset.tool === t ? 'true' : 'false'); });
    hint({ select: 'Drag anything to move it: an icon, a name, a port label, a LAN box (its corners resize it), its name or its numbers.',
           router: 'Click where the new router goes.', pc: 'Click where the new PC goes; inside a LAN box, it is wired to that LAN.',
           lan: 'Drag out the new LAN box, or click for one of the usual size.', wire: 'Click a router or a PC, then the LAN to wire it to.' }[t]);
    if (svg) svg.setAttribute('data-tool', t);
  }

  function freePort(d) {
    for (var n = 0; ; n++) if (!d.ifaces.some(function (f) { return f.name === 'eth' + n; })) return 'eth' + n;
  }

  function addRouter(p) {
    begin();
    var s = scen(), id = SF.nextId(s.devices.map(function (d) { return d.id; }), 'R');
    s.devices.push({ id: id, type: 'router', name: isEx() ? 'VyOS-' + id.slice(1) : id, x: snap(p.x), y: snap(p.y), ifaces: [] });
    sel = { t: 'dev', id: id };
    setTool('wire');
    wireFrom = id;
    commit();
    hint('Now click the LAN to wire ' + id + ' to (its first is the one above it, toward the Internet).');
  }

  function addPc(p) {
    begin();
    var s = scen(), inside = lanAt(s, p), taken = s.devices.map(function (d) { return d.id; });
    var num = inside ? inside.id.replace(/^\D+/, '') : '';
    var id = num && taken.indexOf('PC' + num) < 0 ? 'PC' + num : SF.nextId(taken, 'PC');
    s.devices.push({ id: id, type: 'client', name: id, x: snap(p.x), y: snap(p.y), color: inside ? PC_FOR_LAN[inside.color] || 'blue' : 'blue',
                     ifaces: inside ? [{ name: 'eth0', lan: inside.id, role: 'dhcp' }] : [] });
    sel = { t: 'dev', id: id };
    if (inside) setTool('select'); else { setTool('wire'); wireFrom = id; }
    commit();
    hint(inside ? id + ' is on ' + inside.id + '.' : 'Now click the LAN to wire ' + id + ' to.');
  }

  function addLan(r) {
    begin();
    var s = scen(), id = SF.nextId(s.lans.map(function (l) { return l.id; }), 'LAN');
    var used = s.lans.map(function (l) { return l.color; });
    var color = NEW_LAN_COLORS.filter(function (c) { return used.indexOf(c) < 0; })[0] || NEW_LAN_COLORS[s.lans.length % NEW_LAN_COLORS.length];
    var w = r.w || 370, h = r.h || 150;
    s.lans.push({ id: id, kind: 'lan', color: color, box: [r.x, r.y, w, h], info: [r.x + 20, r.y + h - 40], sizes: SF.DEFAULT_SIZES.lan.slice() });
    if (isEx()) s.fixed = s.fixed || {};
    sel = { t: 'lan', id: id };
    setTool('select');
    commit();
    hint(id + ' is drawn. Wire a router to it (Wire, then the router, then ' + id + ').');
  }

  function connect(devId, lanId) {
    var s = scen(), d = devOf(s, devId), l = lanOf(s, lanId);
    if (!d || !l) return;
    if (d.type === 'client') {
      if (lanId === 'WAN') { hint('A PC cannot be on the WAN: only the edge router and the Internet are.'); return; }
      begin();
      d.ifaces = [{ name: d.ifaces[0] ? d.ifaces[0].name : 'eth0', lan: lanId, role: 'dhcp' }];
      d.color = PC_FOR_LAN[l.color] || d.color;
    } else {
      if (d.ifaces.some(function (f) { return f.lan === lanId; })) { hint(d.name + ' is on ' + lanId + ' already.'); return; }
      begin();
      d.ifaces.push({ name: freePort(d), lan: lanId, role: 'gw' });
    }
    wireFrom = null;
    sel = { t: 'dev', id: d.id };
    commit();
    hint('Wired ' + d.name + ' to ' + lanId + '. Click another router or PC to wire it, or pick Select.');
  }

  function deleteSel() {
    var s = scen();
    if (!sel) return;
    if (sel.t === 'dev') {
      var d = devOf(s, sel.id);
      if (!d || d.type === 'cloud') { hint('The Internet stays.'); return; }
      begin();
      s.devices = s.devices.filter(function (o) { return o !== d; });
    } else if (sel.t === 'lan') {
      if (sel.id === 'WAN') { hint('The WAN stays: every scenario has one.'); return; }
      begin();
      var id = sel.id;
      s.lans = s.lans.filter(function (l) { return l.id !== id; });
      s.devices.forEach(function (o) { o.ifaces = o.ifaces.filter(function (f) { return f.lan !== id; }); });
      if (s.fixed) delete s.fixed[id];
    } else return;
    sel = null;
    commit();
  }

  // ---- scenarios: new, copy, delete, revert -----------------------------------------------
  function starter(kind) {
    var ids = data[kind].map(function (o) { return isEx(kind) ? o.n : o.id; });
    var gen = NS.levels.GENERATED || [];
    var n = 1;
    while (ids.indexOf(n) >= 0 || (!isEx(kind) && gen.indexOf(n) >= 0)) n++;
    var s = {
      name: 'New Scenario', short: isEx(kind) ? 'Exercise ' + n : 'L' + n + ' New', blurb: '',
      lans: [{ id: 'WAN', kind: 'wan', color: 'red', box: [370, 90, 430, 145], info: [430, 155] }],
      devices: [{ id: 'NET', type: 'cloud', name: 'Internet', x: 400, y: 48, ifaces: [{ name: 'isp', lan: 'WAN', role: 'isp' }] },
                { id: 'R1', type: 'router', name: isEx(kind) ? 'VyOS-1' : 'R1', x: 400, y: 270, ifaces: [{ name: 'eth0', lan: 'WAN', role: 'wan' }] }]
    };
    if (isEx(kind)) { s.id = 'E' + n; s.n = n; s.fixed = {}; } else { s.id = n; s.wan = [25, 26, 27, 28, 29]; }
    return s;
  }

  function addScenario(kind, s) {
    begin();
    data[kind].push(s);
    cur = { kind: kind, i: data[kind].length - 1 };
    sel = null; seed = 1;
    setTool('select');
    commit();
    fit();
  }

  function copyScenario() {
    var s = clone(scen()), fresh = starter(cur.kind);
    s.id = fresh.id; if (isEx()) s.n = fresh.n;
    s.name = s.name + ' copy';
    s.short = fresh.short;
    addScenario(cur.kind, s);
  }

  function pick(value) {
    var parts = String(value).split(':');
    if (!data[parts[0]] || !data[parts[0]][+parts[1]]) return;
    cur = { kind: parts[0], i: +parts[1] };
    sel = null; wireFrom = null; armed = null; seed = 1;
    commit();
    fit();
  }

  function deleteScenario() {
    var s = scen(), key = cur.kind + ':' + (isEx() ? s.n : s.id);
    if (data[cur.kind].length <= 1) { note = { kind: 'err', text: 'The last ' + (isEx() ? 'exercise' : 'practice level') + ' stays.' }; refresh(); return; }
    if (armed !== key) { armed = key; refresh(); return; }
    begin();
    data[cur.kind].splice(cur.i, 1);
    cur = { kind: cur.kind, i: Math.max(0, cur.i - 1) };
    sel = null;
    commit();
    fit();
  }

  function revert() {
    var was = inFile(scen(), cur.kind);
    if (!was) return;
    begin();
    data[cur.kind][cur.i] = clone(was);
    sel = null;
    commit();
  }

  function restart() {
    begin();
    data = clone(file);
    cur = { kind: 'practice', i: 0 };
    sel = null; note = null;
    commit();
    fit();
  }

  // ---- the file ----------------------------------------------------------------------------
  function allProblems() {
    var bad = [];
    ['practice', 'exercises'].forEach(function (k) {
      data[k].forEach(function (s) { if (SF.check(s, k, data).some(isErr)) bad.push(title(s, k)); });
    });
    return bad;
  }

  function changes() {
    var out = [];
    ['practice', 'exercises'].forEach(function (k) {
      data[k].forEach(function (s) {
        var was = inFile(s, k);
        if (!was) out.push(title(s, k) + ' (new)');
        else if (JSON.stringify(SF.serialize({ practice: k === 'practice' ? [s] : [], exercises: k === 'exercises' ? [s] : [] })) !==
                 JSON.stringify(SF.serialize({ practice: k === 'practice' ? [was] : [], exercises: k === 'exercises' ? [was] : [] }))) out.push(title(s, k));
      });
      file[k].forEach(function (s) {
        if (!data[k].some(function (o) { return isEx(k) ? o.n === s.n : o.id === s.id; })) out.push(title(s, k) + ' (deleted)');
      });
    });
    return out;
  }

  function text() { return SF.serialize(data); }

  function download() {
    var bad = allProblems();
    if (bad.length) {
      note = { kind: 'err', text: 'Fix ' + bad.join(', ') + ' first. Download writes every scenario, and the file has to work for all of them.' };
      refresh();
      return null;
    }
    var t = text();
    try {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([t], { type: 'text/javascript' }));
      a.download = SF.FILE;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    } catch (e) { /* the text is still returned */ }
    note = { kind: 'ok', text: 'Downloaded ' + SF.FILE + '. Put it in the app\'s src folder (W:\\tools\\flightpath\\src) in place of the one there; FlightPath uses it from the next reload. Keep the old one beside it as a backup if you like.' };
    refresh();
    return t;
  }

  function tryIt() {
    var bad = allProblems();
    if (bad.length) { note = { kind: 'err', text: 'Fix ' + bad.join(', ') + ' first: FlightPath reads every scenario in the draft.' }; refresh(); return null; }
    store();
    var url = location.pathname + '?try#' + codeFor(scen(), cur.kind);
    window.open(url, '_blank');
    return url;
  }

  function leave() {
    var s = scen(), code = inFile(s, cur.kind) && !changes().length ? codeFor(s, cur.kind) : '';
    location.href = location.pathname + (code ? '#' + code : '');
  }

  // ---- the toolbar --------------------------------------------------------------------------
  function renderBar() {
    var opts = ['practice', 'exercises'].map(function (k) {
      return '<optgroup label="' + (k === 'practice' ? 'Practice levels' : 'Exercises (fixed addresses)') + '">' +
        data[k].map(function (s, i) {
          return '<option value="' + k + ':' + i + '"' + (k === cur.kind && i === cur.i ? ' selected' : '') + '>' + esc(title(s, k)) + '</option>';
        }).join('') + '</optgroup>';
    }).join('');
    $('b-pick').innerHTML = opts;
    var ch = changes();
    $('b-changes').textContent = ch.length ? ch.length + ' change' + (ch.length === 1 ? '' : 's') + ' to download' : 'Matches the file';
    $('b-changes').title = ch.length ? 'Changed since the file: ' + ch.join(', ') : 'Nothing has changed since src/scenarios.js';
    $('b-changes').classList.toggle('dirty', ch.length > 0);
    document.querySelector('[data-b="undo"]').disabled = !undo.length;
    document.querySelector('[data-b="redo"]').disabled = !redo.length;
  }

  // ---- the panel -----------------------------------------------------------------------------
  function field(label, f, value, extra) {
    return '<label class="b-field"><span>' + esc(label) + '</span><input type="text" data-f="' + f + '" value="' + esc(value === undefined || value === null ? '' : value) + '"' + (extra || '') + ' /></label>';
  }

  function chips(list, on, attr) {
    return '<div class="b-chips">' + list.map(function (p) {
      return '<button type="button" class="b-chip' + (on.indexOf(p) >= 0 ? ' on' : '') + '" ' + attr + '="' + p + '" aria-pressed="' + (on.indexOf(p) >= 0) + '">/' + p + '</button>';
    }).join('') + '</div>';
  }

  function swatches(list, on, attr, cls) {
    return '<div class="b-swatches">' + list.map(function (c) {
      var name = c.charAt(0).toUpperCase() + c.slice(1);
      return '<button type="button" class="b-swatch ' + cls + c + (c === on ? ' on' : '') + '" ' + attr + '="' + c + '" title="' + name + '" aria-label="' + name + '" aria-pressed="' + (c === on) + '"></button>';
    }).join('') + '</div>';
  }

  function posGrid(current, auto) {
    var T = NS.render.TEXT;
    return '<div class="b-posrow"><div class="b-posgrid" role="group" aria-label="Name position">' + T.POS.map(function (p) {
      return '<button type="button" class="b-pos' + (p === current ? ' on' : '') + '" data-npos="' + p + '" title="' + p.replace('-', ' ') +
             '" aria-label="' + p.replace('-', ' ') + '" aria-pressed="' + (p === current) + '">' + POS_GLYPH[p] + '</button>';
    }).join('') + '</div>' + (auto === undefined ? '' : '<button type="button" class="b-chip' + (auto ? ' on' : '') + '" data-nauto="1" aria-pressed="' + !!auto +
      '" title="Wherever nothing covers it">Automatic</button>') + '</div>';
  }

  // A6: the numbers' style: Font, Size, Bold, Italic, Align.
  function infoStyleHtml(l) {
    var T = NS.render.TEXT, font = l.infoFont || 'sans', size = l.infoSize || T.INFO_SIZE, align = l.infoAlign || 'left';
    function chip(attr, v, label, on, extra) {
      return '<button type="button" class="b-chip' + (on ? ' on' : '') + '" ' + attr + '="' + v + '" aria-pressed="' + !!on + '"' + (extra || '') + '>' + label + '</button>';
    }
    return '<div class="b-field"><span>Font</span><div class="b-chips">' +
        T.FONTS.map(function (f) { return chip('data-ifont', f, FONT_NAME[f], f === font, ' style="font-family:' + FONT_CSS[f] + '"'); }).join('') +
        chip('data-ibold', 1, '<strong>Bold</strong>', l.infoBold) + chip('data-iitalic', 1, '<em>Italic</em>', l.infoItalic) + '</div></div>' +
      '<div class="b-field"><span>Size</span><div class="b-chips">' +
        T.INFO_SIZES.map(function (z) { return chip('data-isize', z, z, z === size); }).join('') + '</div></div>' +
      '<div class="b-field"><span>Align</span><div class="b-chips">' +
        T.ALIGNS.map(function (a) { return chip('data-ialign', a, a.charAt(0).toUpperCase() + a.slice(1), a === align); }).join('') + '</div></div>';
  }

  function textStyle(o, base) {
    var T = NS.render.TEXT, font = o.fontFamily || 'sans', size = o.fontSize || base;
    return '<div class="b-field"><span>Font</span><div class="b-chips">' + T.FONTS.map(function (f) {
      return '<button type="button" class="b-chip' + (f === font ? ' on' : '') + '" data-font="' + f + '" style="font-family:' + FONT_CSS[f] +
             '" aria-pressed="' + (f === font) + '">' + FONT_NAME[f] + '</button>';
    }).join('') + '</div></div>' +
      '<div class="b-field"><span>Size</span><div class="b-chips">' + T.SIZES.map(function (z) {
        return '<button type="button" class="b-chip' + (z === size ? ' on' : '') + '" data-fsize="' + z + '" aria-pressed="' + (z === size) + '">' + z + '</button>';
      }).join('') + '</div></div>';
  }

  function roleText(f, s) {
    if (f.role === 'wan') return 'the WAN: up to the ISP';
    if (f.role === 'peer') {
      var up = null;
      s.devices.forEach(function (o) { if (o.type === 'router') o.ifaces.forEach(function (g) { if (g.lan === f.lan && g.role === 'gw') up = o.name; }); });
      return 'up, to ' + (up || 'the router above');
    }
    if (f.role === 'gw') return 'its gateway';
    if (f.role === 'link') return 'a cross link, closing a loop';
    return '';
  }

  function scenPanel(s) {
    var ex = isEx(), h = [];
    h.push('<h3>' + esc(title(s, cur.kind)) + '</h3>');
    h.push('<p class="b-kind">' + (ex ? 'An exercise: fixed addresses, the same for everyone, opened as <code>' + NS.codes.exerciseCode(s.n) + '</code>.'
                                      : 'A practice level: every code at this level (<code>FP1-' + NS.codes.encode({ level: s.id, opts: 0, seed: 0 }).charAt(4) + '...</code>) has these LANs with numbers of its own.') + '</p>');
    h.push(ex ? field('Exercise number (FPX-n)', 'n', s.n, ' inputmode="numeric"') : field('Level number (L)', 'id', s.id, ' inputmode="numeric"'));
    h.push(field('Name', 'name', s.name));
    h.push(field('Badge', 'short', s.short));
    if (!ex) {
      h.push(field('Badge on a phone', 'badge', s.badge || '', ' placeholder="L' + esc(s.id) + '"'));
      h.push('<label class="b-field"><span>Where it is in Scenarios</span><select data-f="group"><option value="">Practice networks</option>' +
             SF.GROUPS.map(function (g) { return '<option value="' + esc(g) + '"' + (s.group === g ? ' selected' : '') + '>The ' + esc(g) + ' flyout</option>'; }).join('') + '</select></label>');
    }
    h.push('<label class="b-field"><span>Description, in Scenarios</span><textarea data-f="blurb" rows="3">' + esc(s.blurb || '') + '</textarea></label>');
    if (ex) {
      h.push(field("ISP's WAN address", 'isp', s.isp, ' placeholder="the last usable"'));
      h.push(field("Edge router's WAN address", 'edge', s.edge, ' placeholder="the first usable"'));
      h.push('<p class="field-note">The WAN\'s network and every LAN\'s are set on each LAN: click its box.</p>');
    } else {
      h.push('<div class="b-field"><span>WAN prefix choices</span>' + chips([24, 25, 26, 27, 28, 29, 30], s.wan || [], 'data-wan') + '</div>');
      h.push('<p class="field-note">Previewed with the numbers of <code>' + esc(codeFor(s, 'practice')) + '</code>. <button type="button" class="link-btn" data-act="reseed">New numbers</button></p>');
    }
    var acts = [];
    if (inFile(s, cur.kind)) acts.push('<button type="button" class="btn-secondary" data-act="revert">Revert to the File</button>');
    acts.push('<button type="button" class="btn-secondary danger" data-act="delete-scen">' + (armed ? 'Delete ' + esc(title(s, cur.kind)) + ' for Good' : 'Delete This Scenario') + '</button>');
    h.push('<div class="b-acts">' + acts.join('') + '</div>');
    if (armed && inFile(s, cur.kind)) h.push('<p class="field-note">Codes for ' + esc(title(s, cur.kind)) + ' stop opening once the file without it is in place.</p>');
    return h.join('');
  }

  function lanPanel(s, l) {
    var h = [], wan = l.id === 'WAN';
    h.push('<h3>' + esc(l.id) + '</h3>');
    h.push('<p class="b-kind">' + (wan ? 'The WAN: the edge router and the ISP.' : l.kind === 'transit' ? 'An interconnect: routers only.' : 'A LAN, with its PCs.') + '</p>');
    if (!wan) h.push(field('Name', 'lan-id', l.id));
    h.push('<div class="b-field"><span>Colour</span>' + swatches(SF.LAN_COLORS, l.color, 'data-color', 'b-lc-') + '</div>');
    h.push(field('Title, under the name', 'title', l.title || '', ' placeholder="none"'));
    if (isEx()) h.push(field('Network (a.b.c.d/p)', 'fixed', (s.fixed && s.fixed[l.id]) || '', ' placeholder="172.16.1.0/24"'));
    else if (!wan) h.push('<div class="b-field"><span>Prefix choices (the code picks one)</span>' + chips(SIZES_SHOWN, l.sizes || [], 'data-size') + '</div>');
    var pos = l.nameAt ? null : l.namePos || (l.nameBottom ? 'bottom' : 'top') + (l.nameLeft ? '-left' : '-right');
    h.push('<div class="b-field"><span>Name position' + (l.nameAt ? ' (dragged: pick one to put it back)' : '') + '</span>' + posGrid(pos) + '</div>');
    h.push('<div class="b-sub">Name and title style</div>' + textStyle(l, NS.render.TEXT.LAN_SIZE));
    h.push('<div class="b-sub">Numbers</div>');
    h.push('<label class="b-field"><span>Text, a line each. A field in braces fills in with this LAN\'s numbers' + (isEx() ? '' : ', different in every code') +
           '.</span><textarea data-f="infoLines" rows="3" spellcheck="false">' + esc(NS.render.lanTemplate(l).join('\n')) + '</textarea></label>');
    h.push('<div class="b-field"><span>Insert a field</span><div class="b-chips">' + NS.render.TEXT.FIELDS.map(function (f) {
      return '<button type="button" class="b-chip b-field-chip" data-field="' + f + '" title="' + esc(FIELD_HELP[f]) + '">{' + f + '}</button>';
    }).join('') + '</div></div>');
    h.push(infoStyleHtml(l));
    if (l.infoLines || l.infoFont || l.infoSize || l.infoBold || l.infoItalic || l.infoAlign) {
      h.push('<div class="b-acts"><button type="button" class="btn-secondary" data-act="info-reset">Put the Numbers Back</button></div>');
    }
    var on = [];
    s.devices.forEach(function (d) { d.ifaces.forEach(function (f) { if (f.lan === l.id) on.push(esc(d.name) + (d.type === 'router' ? ' ' + esc(f.name) : '')); }); });
    h.push('<p class="field-note">Wired to it: ' + (on.length ? on.join(', ') : 'nothing yet') + '.</p>');
    if (!wan) h.push('<div class="b-acts"><button type="button" class="btn-secondary danger" data-act="delete">Delete ' + esc(l.id) + '</button></div>');
    return h.join('');
  }

  function devPanel(s, d) {
    var h = [];
    h.push('<h3>' + esc(d.name) + '</h3>');
    if (d.type === 'cloud') {
      h.push('<p class="b-kind">The Internet: the ISP\'s router and the hosts beyond it. It stays on the WAN; drag it wherever suits.</p>');
      return h.join('');
    }
    h.push('<p class="b-kind">' + (d.type === 'router' ? 'A router' : 'A PC, addressed by DHCP from its router') + ' (' + esc(d.id) + ').</p>');
    h.push(field('Name', 'dev-name', d.name));
    if (d.type === 'client') {
      h.push('<div class="b-field"><span>Colour</span>' + swatches(SF.DEV_COLORS, d.color, 'data-pccolor', 'b-pc-') + '</div>');
      h.push('<label class="b-field"><span>Drawn as</span><select data-f="icon"><option value="">A PC</option><option value="server"' +
             (d.icon === 'server' ? ' selected' : '') + '>A server</option></select></label>');
    }
    h.push('<div class="b-field"><span>Name position' + (d.nameAt ? ' (dragged)' : '') + '</span>' + posGrid(d.nameAt ? null : d.namePos || null, !d.nameAt && !d.namePos) + '</div>');
    h.push('<div class="b-sub">Text style</div>' + textStyle(d, NS.render.TEXT.NAME_SIZE));
    h.push('<div class="b-field"><span>Ports</span>' + (d.ifaces.length ? '<table class="b-ports">' + d.ifaces.map(function (f) {
      return '<tr><td><input type="text" data-port="' + esc(f.name) + '" value="' + esc(f.name) + '" aria-label="' + esc(d.name + ' port ' + f.name + ', its name') + '" /></td><td>' + esc(f.lan) +
        '<div class="field-note">' + esc(roleText(f, s)) + '</div></td><td><button type="button" class="btn-row" data-act="unwire" data-port="' + esc(f.name) +
        '" title="Unwire" aria-label="' + esc('Unwire ' + f.name + ' from ' + f.lan) + '">&#10005;</button></td></tr>';
    }).join('') + '</table>' : '<p class="field-note">Not wired yet.</p>') + '</div>');
    h.push('<p class="field-note">To wire it to a LAN, pick <strong>Wire</strong>, click ' + esc(d.name) + ', then the LAN.</p>');
    h.push('<div class="b-acts"><button type="button" class="btn-secondary" data-act="text-reset">Put Its Text Back</button>' +
           '<button type="button" class="btn-secondary danger" data-act="delete">Delete ' + esc(d.name) + '</button></div>');
    return h.join('');
  }

  function renderPanel() {
    var s = scen(), h = '';
    if (note) h += '<div class="b-note ' + note.kind + '">' + esc(note.text) + '</div>';
    if (sel && sel.t === 'lan' && lanOf(s, sel.id)) h += lanPanel(s, lanOf(s, sel.id));
    else if (sel && sel.t === 'dev' && devOf(s, sel.id)) h += devPanel(s, devOf(s, sel.id));
    else { sel = null; h += scenPanel(s); }
    var focus = document.activeElement && $('b-props').contains(document.activeElement) ? document.activeElement.getAttribute('data-f') || document.activeElement.getAttribute('data-port') : null;
    // W14: a row of chips or swatches is a group named by its heading.
    h = h.replace(/<div class="b-field"><span>([^<]*)<\/span><div class="b-(chips|swatches)">/g, function (m, label, k) {
      return '<div class="b-field"><span>' + label + '</span><div class="b-' + k + '" role="group" aria-label="' + label + '">';
    });
    $('b-props').innerHTML = h;
    if (focus) {
      var again = $('b-props').querySelector('[data-f="' + focus + '"], [data-port="' + focus + '"]');
      if (again && again.tagName !== 'BUTTON') again.focus();
    }
  }

  function renderChecks() {
    var p = shown.probs, errs = p.filter(isErr), warns = p.filter(function (x) { return x.level === 'warn'; }), h = [];
    warns = warns.concat(p.filter(function (x) { return x.level === 'note'; }));
    h.push('<h3>Check</h3>');
    function item(x) {
      var ref = x.ref && x.ref.id ? ' data-ref-t="' + x.ref.t + '" data-ref-id="' + esc(x.ref.id) + '"' : x.ref ? ' data-ref-t="scen"' : '';
      return '<li class="b-prob ' + x.level + '"' + ref + '>' + esc(x.text) + '</li>';
    }
    if (errs.length || warns.length) h.push('<ul class="b-probs">' + errs.concat(warns).map(item).join('') + '</ul>');
    var a = shown.answer;
    if (a) {
      var n = a.after.length, fb = a.before.filter(function (g) { return g.ok; }).length, ok = a.after.filter(function (g) { return g.ok; }).length;
      var good = ok === n && !a.bad.length;
      h.push('<p class="b-answer ' + (good ? 'ok' : 'bad') + '">' + (good ? 'Routed by its answer: ' : 'Its answer does not route it: ') +
             fb + ' of ' + n + ' paths work before the answer routes, ' + ok + ' of ' + n + ' with them.</p>');
      if (!good) {
        a.after.filter(function (g) { return !g.ok; }).slice(0, 4).forEach(function (g) { h.push('<p class="field-note">' + esc(g.label) + ': ' + esc(g.status) + '</p>'); });
        a.bad.slice(0, 3).forEach(function (t) { h.push('<p class="field-note">' + esc(t) + '</p>'); });
      }
      var rows = [];
      Object.keys(a.sol).forEach(function (rid) {
        var d = shown.nw.devById[rid];
        a.sol[rid].forEach(function (r) { rows.push('<tr><td>' + esc(d ? d.name : rid) + '</td><td>' + cidr(r.network, r.prefix) + '</td><td>' + fmt(r.via) + '</td></tr>'); });
      });
      h.push('<details class="b-sol"' + (rows.length <= 8 ? ' open' : '') + '><summary>The answer routes (' + rows.length + ')</summary>' +
             (rows.length ? '<table><thead><tr><th>Router</th><th>Network</th><th>Next hop</th></tr></thead><tbody>' + rows.join('') + '</tbody></table>' : '<p class="field-note">None: the default routes reach everything.</p>') +
             '</details>');
    } else if (!errs.length) {
      h.push('<p class="field-note">Nothing to check yet.</p>');
    }
    $('b-checks').innerHTML = h.join('');
  }

  function refresh() {
    shown = build();
    draw();
    renderBar();
    renderPanel();
    renderChecks();
  }

  // ---- panel edits -------------------------------------------------------------------------
  function renameLan(s, l, to) {
    if (!/^[A-Za-z][A-Za-z0-9]{0,11}$/.test(to) || to === 'WAN' || lanOf(s, to)) {
      note = { kind: 'err', text: to === l.id ? '' : 'A LAN name is a letter and up to 11 letters or digits, not WAN, and not one already used.' };
      if (!note.text) note = null;
      refresh();
      return;
    }
    begin();
    var from = l.id;
    l.id = to;
    s.devices.forEach(function (d) { d.ifaces.forEach(function (f) { if (f.lan === from) f.lan = to; }); });
    if (s.fixed && from in s.fixed) { s.fixed[to] = s.fixed[from]; delete s.fixed[from]; }
    sel = { t: 'lan', id: to };
    commit();
  }

  function onChange(ev) {
    var el = ev.target, s = scen(), f = el.getAttribute('data-f'), port = el.getAttribute('data-port'), v = el.value;
    note = null;
    if (port !== null && el.tagName === 'INPUT') {
      var d = devOf(s, sel.id), g = d && d.ifaces.filter(function (x) { return x.name === port; })[0];
      var to = v.trim();
      if (!g || to === port) return;
      if (!/^eth[0-9]{1,2}$/.test(to) || d.ifaces.some(function (x) { return x.name === to; })) {
        note = { kind: 'err', text: 'A port is named like eth0 to eth99, and ' + d.name + ' has one name per port.' };
        refresh();
        return;
      }
      begin(); g.name = to; commit();
      return;
    }
    if (!f) return;
    if (f === 'lan-id') { renameLan(s, lanOf(s, sel.id), v.trim()); return; }
    begin();
    if (f === 'id' || f === 'n') s[f] = /^\d+$/.test(v.trim()) ? parseInt(v, 10) : v.trim();
    else if (f === 'name' || f === 'short' || f === 'blurb') s[f] = v.trim();
    else if (f === 'badge' || f === 'group') { if (v.trim()) s[f] = v.trim(); else delete s[f]; }
    else if (f === 'isp' || f === 'edge') { if (v.trim()) s[f] = v.trim(); else delete s[f]; }
    else if (f === 'title') { var l = lanOf(s, sel.id); if (v.trim()) l.title = v.trim(); else delete l.title; }
    else if (f === 'fixed') { s.fixed = s.fixed || {}; s.fixed[sel.id] = v.trim(); }
    else if (f === 'infoLines') {
      var nl = lanOf(s, sel.id), rows = v.replace(/\r/g, '').split('\n').map(function (x) { return x.replace(/\s+$/, ''); });
      while (rows.length && !rows[rows.length - 1]) rows.pop();
      delete nl.infoLines;
      if (rows.length && rows.join('\n') !== NS.render.lanTemplate(nl).join('\n')) nl.infoLines = rows;
    } else if (f === 'dev-name') devOf(s, sel.id).name = v.trim();
    else if (f === 'icon') { var pc = devOf(s, sel.id); if (v) pc.icon = v; else delete pc.icon; }
    if (f === 'id' || f === 'n') {
      if (s.id && typeof s.id === 'string' && /^E/.test(s.id) && f === 'n') s.id = 'E' + s.n;
    }
    commit();
  }

  function toggleIn(list, v) {
    var i = list.indexOf(v);
    if (i >= 0) list.splice(i, 1); else list.push(v);
    list.sort(function (a, b) { return a - b; });
  }

  function onPanelClick(ev) {
    var el = ev.target.closest('button, [data-ref-t]');
    if (!el) return;
    var s = scen(), act = el.getAttribute('data-act');
    if (el.hasAttribute('data-ref-t')) {
      var t = el.getAttribute('data-ref-t'), id = el.getAttribute('data-ref-id');
      sel = t === 'scen' ? null : { t: t, id: id };
      refresh();
      return;
    }
    note = null;
    if (el.hasAttribute('data-wan')) { begin(); s.wan = s.wan || []; toggleIn(s.wan, +el.getAttribute('data-wan')); commit(); return; }
    if (el.hasAttribute('data-size')) { var l = lanOf(s, sel.id); begin(); l.sizes = l.sizes || []; toggleIn(l.sizes, +el.getAttribute('data-size')); commit(); return; }
    if (el.hasAttribute('data-color')) { begin(); lanOf(s, sel.id).color = el.getAttribute('data-color'); commit(); return; }
    if (el.hasAttribute('data-pccolor')) { begin(); devOf(s, sel.id).color = el.getAttribute('data-pccolor'); commit(); return; }
    // A4: a name position, as ENE sets one, drops a dragged spot; a LAN's
    // corner flags give way to it too.
    var o = sel && (sel.t === 'lan' ? lanOf(s, sel.id) : devOf(s, sel.id));
    if (o && el.hasAttribute('data-npos')) {
      begin(); o.namePos = el.getAttribute('data-npos'); delete o.nameAt; delete o.nameLeft; delete o.nameBottom; commit();
      return;
    }
    if (o && el.hasAttribute('data-nauto')) { begin(); delete o.namePos; delete o.nameAt; commit(); return; }
    // A6: the numbers' text: a field goes in at the caret; then their style.
    if (o && el.hasAttribute('data-field')) {
      var ta = $('b-props').querySelector('[data-f="infoLines"]');
      if (!ta) return;
      var at = typeof ta.selectionStart === 'number' ? ta.selectionStart : ta.value.length, put = '{' + el.getAttribute('data-field') + '}';
      ta.value = ta.value.slice(0, at) + put + ta.value.slice(typeof ta.selectionEnd === 'number' ? ta.selectionEnd : at);
      ta.focus();
      ta.selectionStart = ta.selectionEnd = at + put.length;
      ta.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    if (o && el.hasAttribute('data-ifont')) { begin(); if (el.getAttribute('data-ifont') === 'sans') delete o.infoFont; else o.infoFont = el.getAttribute('data-ifont'); commit(); return; }
    if (o && el.hasAttribute('data-isize')) {
      var iz = +el.getAttribute('data-isize');
      begin(); if (iz === NS.render.TEXT.INFO_SIZE) delete o.infoSize; else o.infoSize = iz; commit();
      return;
    }
    if (o && el.hasAttribute('data-ibold')) { begin(); if (o.infoBold) delete o.infoBold; else o.infoBold = true; commit(); return; }
    if (o && el.hasAttribute('data-iitalic')) { begin(); if (o.infoItalic) delete o.infoItalic; else o.infoItalic = true; commit(); return; }
    if (o && el.hasAttribute('data-ialign')) { begin(); if (el.getAttribute('data-ialign') === 'left') delete o.infoAlign; else o.infoAlign = el.getAttribute('data-ialign'); commit(); return; }
    if (o && act === 'info-reset') {
      begin(); ['infoLines', 'infoFont', 'infoSize', 'infoBold', 'infoItalic', 'infoAlign'].forEach(function (k) { delete o[k]; }); commit();
      return;
    }
    if (o && el.hasAttribute('data-font')) {
      begin(); if (el.getAttribute('data-font') === 'sans') delete o.fontFamily; else o.fontFamily = el.getAttribute('data-font'); commit();
      return;
    }
    if (o && el.hasAttribute('data-fsize')) {
      var z = +el.getAttribute('data-fsize'), base = sel.t === 'lan' ? NS.render.TEXT.LAN_SIZE : NS.render.TEXT.NAME_SIZE;
      begin(); if (z === base) delete o.fontSize; else o.fontSize = z; commit();
      return;
    }
    if (act === 'reseed') { seed = (seed * 48271 + 11) % 2176782336; refresh(); return; }
    if (act === 'revert') { revert(); return; }
    if (act === 'delete-scen') { deleteScenario(); return; }
    if (act === 'delete') { deleteSel(); return; }
    if (act === 'unwire') {
      var d = devOf(s, sel.id), port = el.getAttribute('data-port');
      begin(); d.ifaces = d.ifaces.filter(function (f) { return f.name !== port; }); commit();
      return;
    }
    if (act === 'text-reset') {
      var dv = devOf(s, sel.id);
      begin(); delete dv.nameAt; delete dv.namePos; dv.ifaces.forEach(function (f) { delete f.labelAt; }); commit();
    }
  }

  function act(name, arg) {
    switch (name) {
      case 'new-practice': addScenario('practice', starter('practice')); return;
      case 'new-exercise': addScenario('exercises', starter('exercises')); return;
      case 'copy': copyScenario(); return;
      case 'undo': undoIt(); return;
      case 'redo': redoIt(); return;
      case 'download': return download();
      case 'try': return tryIt();
      case 'leave': leave(); return;
      case 'fit': fit(); return;
      case 'delete': deleteSel(); return;
      case 'delete-scen': deleteScenario(); return;
      case 'revert': revert(); return;
      case 'restart': restart(); return;
      case 'pick': pick(arg); return;
      case 'tool': setTool(arg); return;
      case 'text': return text();
    }
  }

  // ---- taking the page over ------------------------------------------------------------------
  function init() {
    if (booted) return;
    booted = true;
    document.body.classList.add('editing');
    ['b-toolbar', 'b-tools', 'b-panel', 'b-hint'].forEach(function (id) { $(id).classList.remove('hidden'); });
    document.title = 'Scenario Builder | FlightPath | Interactive Zone @ ECT';
    svg = $('canvas'); vp = $('viewport');
    layers = { lans: $('layer-lans'), links: $('layer-links'), devices: $('layer-devices'), labels: $('layer-labels') };
    edit = NS.render.svgEl('g', { id: 'layer-edit' });
    vp.appendChild(edit);

    file = clone(NS.SCENARIOS);
    fileText = SF.serialize(file);
    var saved = restore();
    data = saved ? saved.data : clone(file);
    if (saved) cur = saved.cur;
    if (saved && saved.from !== NS.rng.fnv1a(fileText)) {
      note = { kind: 'warn', text: 'src/scenarios.js has changed since this draft was saved. The draft is kept; Start Over from the File (below the tools) drops it.' };
    }

    setupCanvas();
    document.querySelectorAll('#b-tools [data-tool]').forEach(function (b) { b.addEventListener('click', function () { setTool(b.dataset.tool); }); });
    document.querySelectorAll('[data-b]').forEach(function (b) { b.addEventListener('click', function () { act(b.getAttribute('data-b')); }); });
    $('b-pick').addEventListener('change', function () { pick($('b-pick').value); });
    $('b-props').addEventListener('change', onChange);
    $('b-props').addEventListener('click', onPanelClick);
    $('b-checks').addEventListener('click', onPanelClick);
    document.addEventListener('keydown', function (ev) {
      var typing = /^(INPUT|TEXTAREA|SELECT)$/.test((ev.target && ev.target.tagName) || '');
      if ((ev.ctrlKey || ev.metaKey) && !typing && (ev.key === 'z' || ev.key === 'Z')) { ev.preventDefault(); if (ev.shiftKey) redoIt(); else undoIt(); return; }
      if ((ev.ctrlKey || ev.metaKey) && !typing && (ev.key === 'y' || ev.key === 'Y')) { ev.preventDefault(); redoIt(); return; }
      if (typing) { if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') ev.target.blur(); return; }
      if (ev.key === 'Escape') { if (tool !== 'select' || wireFrom) setTool('select'); else { sel = null; } refresh(); return; }
      // W14: Enter (or Space) on a device selects it for the panel; the arrow keys move what is selected.
      var onDev = ev.target && ev.target.closest && ev.target.closest('#canvas .dev');
      if (onDev && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); sel = { t: 'dev', id: onDev.getAttribute('data-id') }; refresh(); refocus(); return; }
      var a = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
      if (a && sel && (onDev || ev.target === document.body || ev.target === svg)) { ev.preventDefault(); nudge(a[0] * (ev.shiftKey ? 50 : SNAP * 2), a[1] * (ev.shiftKey ? 50 : SNAP * 2)); return; }
      if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); deleteSel(); }
    });
    window.addEventListener('hashchange', function () { if (!/^#edit$/i.test(location.hash)) location.reload(); });
    setTool('select');
    refresh();
    fit();
  }

  NS.builder = {
    init: init,
    state: function () { return { data: data, cur: cur, sel: sel, tool: tool, wireFrom: wireFrom, seed: seed, view: view }; },
    shown: function () { return shown; },
    act: act,
    KEY: KEY
  };
})(window.FlightPath = window.FlightPath || {});
