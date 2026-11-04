/* =====================================================================
   summary: the Topology Summary (W15), ENE's (C101) list of every device,
   its ports and its LANs, shown as the dock's second mode, so a screen
   reader or keyboard user can walk the network instead of the canvas.

   A treegrid in two groups. "Devices" has a row per device (its name, what
   it is, its addresses and the LANs it is on) that opens to a row per port
   (the port's addresses and who else is on its LAN); "LANs" has a row per
   LAN (what it is, its network and who is on it). Routers come first, then
   the PCs, then the Internet, each by name (PC2 before PC10).

   The rows take focus one at a time (a roving tabindex), so a screen reader
   reads each as the keyboard reaches it. Up and Down (Home, End) move;
   Right opens a device or a group, or steps into it, and Left closes it or
   goes up to its parent; Enter (or Space) opens what the row names (a
   device's window, or the sniffer on a port's or a LAN's wire); Shift+F10
   or the Menu key opens its canvas menu. A click picks a row, a double-click
   opens it and a right-click is its menu. What a row stands for is picked
   on the canvas as the keyboard reaches it (onPick), and a device picked on
   the canvas becomes the current row.

   Public API:
     NS.summary.init(o)       o { host, nw(), selected(), onPick(row), onOpen(row), onMenu(row, x, y) }
                              row { key, kind: 'group' | 'dev' | 'port' | 'lan', dev, port, lan }
     NS.summary.show(on)      -> starts or stops drawing (the dock's mode)
     NS.summary.refresh(force) -> redraws when what it shows has changed, else
                                 just marks the selection; keeps focus on its row
     NS.summary.rowEl(key)    -> the row element for a key, or null
     NS.summary.focus()       -> focus on the current row
     NS.summary.model(nw)     -> { devs, lans }: what the rows say (for the tests)
   ===================================================================== */
(function (NS) {
  'use strict';

  var o = null, host = null, showing = false;
  var expanded = {};                            // device ids whose ports show
  var groupOpen = { 'g:devs': true, 'g:lans': true };
  var focusKey = null, lastSig = null, lastSel = null, picking = false;
  var COLS = ['Name', 'Type', 'Address', 'Connects to'];

  function fmt(ip, prefix) { return ip === null || ip === undefined ? '' : NS.engine.fmt(ip) + '/' + prefix; }
  function natural(a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  function typeOf(nw, d) { return d.type === 'cloud' ? 'Internet (ISP)' : cap(NS.render.kindOf(nw, d)); }
  function rank(d) { return d.type === 'router' ? 0 : d.type === 'client' ? 1 : 2; }
  function endName(nw, m) { var d = nw.devById[m.dev]; return !d ? m.dev : d.type === 'cloud' ? 'the Internet' : d.name + ' ' + m.ifc; }

  function lanWords(l) {
    if (l.title) return l.title;
    return l.kind === 'wan' ? 'WAN, from the ISP' : l.kind === 'transit' ? 'Between routers' : 'LAN';
  }

  // What every row says, as text only (no BigInts), so it doubles as the
  // signature that decides whether the table is drawn again.
  function model(nw) {
    var v6 = nw.v6 || null;
    var devs = nw.devices.slice().sort(function (a, b) { return rank(a) - rank(b) || natural(a.name, b.name); }).map(function (d) {
      var six = v6 && v6.devById[d.id], all = [], lans = [];
      var ports = d.ifaces.map(function (f, i) {
        var adr = [fmt(f.ip, f.prefix)];
        if (six && six.ifaces[i]) adr.push(fmt(six.ifaces[i].ip, six.ifaces[i].prefix));
        adr = adr.filter(Boolean);
        adr.forEach(function (x) { all.push(x); });
        var l = f.lan ? nw.lanById[f.lan] : null, others = [];
        if (l) {
          if (lans.indexOf(l.id) < 0) lans.push(l.id);
          l.members.forEach(function (m) { if (!(m.dev === d.id && m.ifc === f.name)) others.push(endName(nw, m)); });
        }
        return { name: f.name, address: adr.join(', ') || (l ? 'no address' : ''),
                 to: !l ? 'not wired' : l.id + ': ' + (others.length ? others.join(', ') : 'nothing else'), lan: l ? l.id : null };
      });
      return { id: d.id, name: d.name, type: typeOf(nw, d), address: all.length > 2 ? all.slice(0, 2).join(', ') + ' +' + (all.length - 2) : all.join(', '),
               to: lans.join(', '), ports: ports };
    });
    var lans = nw.lans.map(function (l) {
      var six = v6 && v6.lanById[l.id];
      var adr = [l.network === null || l.network === undefined ? 'not planned yet' : fmt(l.network, l.prefix)];
      if (six && six.network !== null && six.network !== undefined) adr.push(fmt(six.network, six.prefix));
      return { id: l.id, type: lanWords(l), address: adr.join(', '),
               to: l.members.map(function (m) { return endName(nw, m); }).join(', ') };
    });
    return { devs: devs, lans: lans };
  }

  // ---- drawing ----
  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) if (attrs[k] !== null && attrs[k] !== undefined) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function nameCell(level, twisty, name) {
    var td = el('td', { 'class': 'ts-name-cell ts-l' + level });
    td.appendChild(el('span', { 'class': 'ts-twisty', 'aria-hidden': 'true' }, twisty));
    td.appendChild(el('span', { 'class': 'ts-name' }, name));
    return td;
  }

  function row(attrs, cells) {
    var tr = el('tr', attrs);
    tr.setAttribute('role', 'row');
    tr.setAttribute('tabindex', '-1');
    cells.forEach(function (c) { tr.appendChild(typeof c === 'string' ? el('td', null, c) : c); });
    return tr;
  }

  function groupRow(key, label, n) {
    var open = !!groupOpen[key], td = nameCell(1, open ? '\u25BE' : '\u25B8', label + ' (' + n + ')');
    td.setAttribute('colspan', '4');
    return row({ 'class': 'ts-row ts-group', 'data-key': key, 'data-kind': 'group', 'aria-level': '1', 'aria-expanded': open ? 'true' : 'false' }, [td]);
  }

  function draw(m) {
    var had = host.contains(document.activeElement);
    var scroll = host.scrollTop;
    host.innerHTML = '';
    var table = el('table', { 'class': 'ts-table', role: 'treegrid', 'aria-label': 'Topology Summary' });
    var hr = el('tr');
    COLS.forEach(function (c) { hr.appendChild(el('th', { scope: 'col' }, c)); });
    var head = el('thead');
    head.appendChild(hr);
    table.appendChild(head);
    var body = el('tbody');
    body.appendChild(groupRow('g:devs', 'Devices', m.devs.length));
    if (groupOpen['g:devs']) m.devs.forEach(function (d) {
      var has = d.ports.length > 0, open = has && !!expanded[d.id];
      body.appendChild(row({ 'class': 'ts-row ts-dev', 'data-key': 'd:' + d.id, 'data-kind': 'dev', 'data-dev': d.id, 'aria-level': '2',
                             'aria-expanded': has ? (open ? 'true' : 'false') : null },
        [nameCell(2, has ? (open ? '\u25BE' : '\u25B8') : '', d.name), d.type, el('td', { 'class': 'ts-addr' }, d.address), d.to]));
      if (open) d.ports.forEach(function (p) {
        body.appendChild(row({ 'class': 'ts-row ts-port', 'data-key': 'p:' + d.id + ':' + p.name, 'data-kind': 'port', 'data-dev': d.id,
                               'data-port': p.name, 'data-lan': p.lan, 'aria-level': '3' },
          [nameCell(3, '', p.name), 'Port', el('td', { 'class': 'ts-addr' }, p.address), p.to]));
      });
    });
    body.appendChild(groupRow('g:lans', 'LANs', m.lans.length));
    if (groupOpen['g:lans']) m.lans.forEach(function (l) {
      body.appendChild(row({ 'class': 'ts-row ts-lan', 'data-key': 'l:' + l.id, 'data-kind': 'lan', 'data-lan': l.id, 'aria-level': '2' },
        [nameCell(2, '', l.id), l.type, el('td', { 'class': 'ts-addr' }, l.address), l.to]));
    });
    table.appendChild(body);
    host.appendChild(table);
    host.scrollTop = scroll;
    mark();
    if (had) focus();
  }

  // A row that went (a port of a device closed, a device of a closed group):
  // its parent's, or the first row.
  function fallback(key) {
    var p = parentKey(key);
    if (p && rowEl(p)) return p;
    var first = host.querySelector('tr.ts-row');
    return first ? first.getAttribute('data-key') : null;
  }

  function parentKey(key) {
    if (!key) return null;
    if (/^p:/.test(key)) return 'd:' + key.slice(2, key.lastIndexOf(':'));
    if (/^d:/.test(key)) return 'g:devs';
    if (/^l:/.test(key)) return 'g:lans';
    return null;
  }

  // The selection, the current row (the one Tab reaches, so there is always
  // one) and its tabindex.
  function mark() {
    if (!rowEl(focusKey)) focusKey = fallback(focusKey);
    var sel = o.selected ? o.selected() : null;
    Array.prototype.forEach.call(host.querySelectorAll('tr.ts-row'), function (tr) {
      var k = tr.getAttribute('data-key'), isDev = tr.getAttribute('data-kind') === 'dev';
      if (isDev) tr.setAttribute('aria-selected', sel && tr.getAttribute('data-dev') === sel ? 'true' : 'false');
      tr.classList.toggle('selected', isDev && !!sel && tr.getAttribute('data-dev') === sel);
      tr.setAttribute('tabindex', k === focusKey ? '0' : '-1');
    });
  }

  function refresh(force) {
    if (!host || !showing) return;
    var m = model(o.nw()), sig = JSON.stringify([m, expanded, groupOpen]);
    // A device picked on the canvas becomes the current row, in view.
    var sel = o.selected ? o.selected() : null, moved = false;
    if (sel !== lastSel) {
      lastSel = sel;
      if (sel && !picking && !host.contains(document.activeElement)) { focusKey = 'd:' + sel; moved = true; }
    }
    if (force || sig !== lastSig) { lastSig = sig; draw(m); }
    else mark();
    var tr = moved ? rowEl(focusKey) : null;
    if (tr && tr.scrollIntoView) tr.scrollIntoView({ block: 'nearest' });
  }

  function show(on) {
    showing = !!on;
    if (showing) refresh(true);
  }

  function rowEl(key) {
    if (!host || !key) return null;
    var rows = host.querySelectorAll('tr.ts-row');
    for (var i = 0; i < rows.length; i++) if (rows[i].getAttribute('data-key') === key) return rows[i];
    return null;
  }

  function focus() {
    var tr = rowEl(focusKey) || host.querySelector('tr.ts-row');
    if (!tr) return;
    focusKey = tr.getAttribute('data-key');
    mark();
    tr.focus({ preventScroll: true });
    if (tr.scrollIntoView) tr.scrollIntoView({ block: 'nearest' });
  }

  // ---- interaction ----
  function info(tr) {
    return { key: tr.getAttribute('data-key'), kind: tr.getAttribute('data-kind'), dev: tr.getAttribute('data-dev'),
             port: tr.getAttribute('data-port'), lan: tr.getAttribute('data-lan') };
  }

  function rowOf(ev) {
    var tr = ev.target && ev.target.closest ? ev.target.closest('tr.ts-row') : null;
    return tr && host.contains(tr) ? tr : null;
  }

  function pick(tr) {
    focusKey = tr.getAttribute('data-key');
    var r = info(tr);
    if (r.kind !== 'group' && o.onPick) {
      picking = true;
      try { o.onPick(r); } finally { picking = false; }
    }
    lastSel = o.selected ? o.selected() : null;
    focus();
  }

  function setOpen(tr, open) {
    var k = tr.getAttribute('data-key');
    if (tr.getAttribute('data-kind') === 'group') groupOpen[k] = open;
    else expanded[tr.getAttribute('data-dev')] = open;
    focusKey = k;
    refresh(false);
  }

  function openRow(tr) {
    var r = info(tr);
    if (r.kind === 'group') { setOpen(tr, tr.getAttribute('aria-expanded') !== 'true'); return; }
    if (o.onOpen) o.onOpen(r);
  }

  function menuFor(tr, x, y) {
    var r = info(tr);
    if (r.kind === 'group' || !o.onMenu) return;
    pick(tr);
    o.onMenu(r, x, y);
  }

  function onClick(ev) {
    var tr = rowOf(ev);
    if (!tr) return;
    var exp = tr.getAttribute('aria-expanded');
    if (tr.getAttribute('data-kind') === 'group' || (exp && ev.target.closest('.ts-twisty'))) { setOpen(tr, exp !== 'true'); focus(); return; }
    pick(tr);
  }

  function onDblClick(ev) {
    var tr = rowOf(ev);
    if (!tr || ev.target.closest('.ts-twisty') || tr.getAttribute('data-kind') === 'group') return;
    openRow(tr);
  }

  function onContextMenu(ev) {
    var tr = rowOf(ev);
    if (!tr) return;
    ev.preventDefault();
    ev.stopPropagation();
    menuFor(tr, ev.clientX, ev.clientY);
  }

  function onKey(ev) {
    var tr = rowOf(ev);
    if (!tr) return;
    var rows = Array.prototype.slice.call(host.querySelectorAll('tr.ts-row')), i = rows.indexOf(tr), k = ev.key;
    var exp = tr.getAttribute('aria-expanded');
    if (k === 'ArrowDown') { if (rows[i + 1]) pick(rows[i + 1]); }
    else if (k === 'ArrowUp') { if (i > 0) pick(rows[i - 1]); }
    else if (k === 'Home') pick(rows[0]);
    else if (k === 'End') pick(rows[rows.length - 1]);
    else if (k === 'ArrowRight' && exp) {
      if (exp === 'false') { setOpen(tr, true); focus(); } else if (rows[i + 1]) pick(rows[i + 1]);
    } else if (k === 'ArrowLeft') {
      if (exp === 'true') { setOpen(tr, false); focus(); }
      else { var p = rowEl(parentKey(tr.getAttribute('data-key'))); if (p) pick(p); }
    } else if ((k === 'Enter' || k === ' ') && !ev.repeat) openRow(tr);
    else if (k === 'ContextMenu' || (k === 'F10' && ev.shiftKey)) { var rc = tr.getBoundingClientRect(); menuFor(tr, rc.left + 24, rc.bottom); }
    else return;
    ev.preventDefault();
    ev.stopPropagation();
  }

  // Tab into the list lands on the current row; keep it current.
  function onFocusIn(ev) {
    var tr = rowOf(ev);
    if (tr && tr.getAttribute('data-key') !== focusKey) { focusKey = tr.getAttribute('data-key'); mark(); }
  }

  function init(opts) {
    o = opts;
    host = o.host;
    if (!host) return;
    host.addEventListener('click', onClick);
    host.addEventListener('dblclick', onDblClick);
    host.addEventListener('contextmenu', onContextMenu);
    host.addEventListener('keydown', onKey);
    host.addEventListener('focusin', onFocusIn);
  }

  NS.summary = { init: init, show: show, refresh: refresh, rowEl: rowEl, focus: focus, model: model,
                 shown: function () { return showing; } };
})(window.FlightPath = window.FlightPath || {});
