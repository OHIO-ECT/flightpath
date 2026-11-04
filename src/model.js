/* =====================================================================
   model: the network the student is working on. The generated network
   (gen.js) is the starting point and never changes; the student's edits
   ride on top of it and are all that is saved, one record per code in
   localStorage (flightpath.progress), so reopening a code picks up where
   the student left off.

   Edits are per router: its static routes (the default route is the
   0.0.0.0/0 entry, which the Configuration tab shows as the gateway), its
   interface addresses and its DNS server, plus every device's position on
   the canvas and where its name sits (U2: an offset from the icon, so the
   name travels with it).

   G1: in a grid network (codes.OPT_GRID) the generated grid is only the
   answer key. The student's IP Grid entries, kept as typed, decide each
   LAN's network and gateway; the routers' addresses on it (the gateway
   router takes the gateway, the router below it the first usable address,
   or the last if the gateway took the first), the PCs' leases and each
   inner router's default route follow from them. The default route keeps
   following the grid, static routes or not, until the student sets one
   (the gateway field, or adding or deleting 0.0.0.0/0); from then on it is
   theirs (edits.ownGw). A row that does not make
   a usable subnet leaves its LAN unplanned: its interfaces get no address
   and nothing crosses it, which is how a wrong grid shows up. The WAN is
   the ISP's and stays as generated.

   O1: every router may carry an OSPF configuration (edits.ospf): its
   network statements (area and network), passive interfaces, whether it
   originates a default route, and a router ID. In an OSPF network
   (codes.OPT_OSPF) only the edge router starts with a route, its default
   to the ISP; the engine works out what OSPF learns. PCs are never edited: each takes its address, gateway and
   DNS from the router on its LAN, as DHCP would, so changing a router's
   LAN address moves its PC with it.

   V1: in an IPv6 network (codes.OPT_V6) every router also has IPv6 static
   routes (edits.routes6, saved as text, the default route among them), and
   effective().v6 is the network's IPv6 face: the same devices, LANs and
   wires with the IPv6 addresses in the address fields, each router's IPv6
   routes, each PC's SLAAC address and its default route by way of its
   router's link-local address (as a Router Advertisement gives it), and
   family 6. The engine runs on either face unchanged. IPv6 addresses are
   not edited; the IPv4 Grid and OSPF options leave IPv6 as generated.

   V2: in an IPv6 only network (codes.OPT_V6ONLY with OPT_V6) effective()
   is that IPv6 face itself (family 6, no .v6), with the IPv6 DNS server
   (2001:4860:4860::8888) on every router and PC; the IPv4 numbers gen made
   stay out of sight, and IPv4 routes are refused.

   effective() builds the network the engine runs on and caches it until
   the next edit. Saved edits come back through validEdits(), the one place
   outside input is vetted: unknown routers, interfaces and malformed
   addresses are dropped rather than trusted.

   Public API:
     NS.model.load(decoded, opts)  -> { resumed } (decoded: codes.decode of an FP1 code); opts.base, a
                                      network gen.build made, is loaded in a sandbox: no saved work
                                      is read and nothing is saved (the Scenario Builder's check, A1)
     NS.model.code(), base(), info()
     NS.model.effective()          -> the network for the engine and the renderer
     NS.model.routes(rid)          -> the router's static routes [{ network, prefix, via }]
     NS.model.addRoute(rid, dest, via)   -> { ok, error, warn }
     NS.model.removeRoute(rid, network, prefix, via)
     NS.model.setGateway(rid, text)       -> { ok, error }  ('' removes the default route)
     NS.model.setIface(rid, ifname, text) -> { ok, error }  (a.b.c.d/p, or '' to clear)
     NS.model.setDns(rid, text)           -> { ok, error }
     NS.model.move(id, x, y), resetLayout(), resetAll()
     NS.model.moveLabel(id, x, y, anchor) -> pin a device's name at x, y from its icon
     NS.model.resetLabel(id)       -> back to the automatic spot (resetLayout clears them all)
     NS.model.addedAt(rid, network, prefix) -> when a route was added this session (ms) or null (an IPv6
                                      one too: its network is a BigInt)
     NS.model.ipGrid()             -> { block, rows: [{ label, kind, network, prefix, gateway, used }], wan }
                                      or, in a grid network, { block, grid: true, rows: gridRows(), wan }
     NS.model.gridMode()           -> true in a grid network
     NS.model.gridRows()           -> [{ lan, kind, need, netText, gwText, network, prefix, gateway,
                                       netError, gwError, warn, done }], one per LAN but the WAN
     NS.model.setGrid(lanId, 'net' | 'gw', text) -> { ok } or { error }
     NS.model.ospfMode()           -> true in an OSPF network
     NS.model.v6Mode()             -> true in an IPv6 network, dual stack or IPv6 only (V1)
     NS.model.v6Only()             -> true in an IPv6 only network (V2): effective() is family 6
     NS.model.routes6(rid)         -> the router's IPv6 static routes [{ network, prefix, via }] (BigInt)
     NS.model.addRoute6(rid, dest, via) -> { ok, error, warn }; removeRoute6(rid, network, prefix)
     NS.model.parseDest6(text)     -> { network, prefix } or { error }
     NS.model.ipGrid6()            -> { block, rows: [{ label, kind, network, prefix, gateway }], wan }
     NS.model.ospfConfig(rid)      -> { nets: [{ area, network, prefix }], passive: [ifname], originate: '' | 'on' | 'always', rid }
     NS.model.ospfNet(rid, area, cidr, on), ospfPassive(rid, ifname, on), ospfOriginate(rid, mode),
       ospfRouterId(rid, text), ospfClear(rid)  -> { ok } or { error }
     NS.model.onChange(fn)         -> fn(kind) with kind 'routing' | 'layout' | 'load'
     NS.model.parseDest(text)      -> { network, prefix } or { error }
     NS.model.hubFirst(members, devById) -> a LAN's members with its gateway (or the ISP) first, when
                                      there are three or more: the wires are a star from it (A1)
     NS.model.KEY                  -> the localStorage key
   ===================================================================== */
(function (NS) {
  'use strict';

  var net = NS.net;
  var KEY = 'flightpath.progress';
  var MAX_SAVED = 25;

  var info = null, base = null, edits = null, cache = null, gridCache = null, subs = [], added = {}, saveTimer = null, sandbox = false;

  function emptyEdits() { return { v: 1, routes: {}, ifaces: {}, dns: {}, pos: {}, labels: {}, grid: {}, ownGw: {}, ospf: {}, routes6: {} }; }

  // O1: an OSPF area is a number (0) or the dotted form (0.0.0.0), stored as the number.
  var ORIGINATE = ['', 'on', 'always'];
  function parseArea(text) {
    var s = String(text === undefined || text === null ? '' : text).trim();
    if (/^\d{1,10}$/.test(s) && Number(s) <= 4294967295) return String(Number(s));
    var a = parseAddr(s);
    return a === null ? null : String(a >>> 0);
  }

  // G1: an entry in the student's grid is kept as typed, up to this long.
  var GRID_MAX = 40;

  // U2: a name stays within this distance of its icon, so a stale or forged
  // save cannot park it out of sight.
  var LABEL_REACH = 600, ANCHORS = ['start', 'middle', 'end'];

  function readStore() {
    try {
      var s = JSON.parse(window.localStorage.getItem(KEY) || 'null');
      if (s && s.byCode && s.order) return s;
    } catch (e) { /* storage off or corrupt: start empty */ }
    return { order: [], byCode: {} };
  }

  function writeStore(s) {
    try { window.localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private window */ }
  }

  function fmt(n) { return net.formatAddr(n); }
  function cidr(n, p) { return fmt(n) + '/' + p; }

  function parseAddr(text) {
    try { return net.parseAddr(String(text).trim()); } catch (e) { return null; }
  }

  function parseDest(text) {
    var s = String(text || '').trim();
    if (s === 'default') s = '0.0.0.0/0';
    var b;
    try { b = net.parseCidr(s); } catch (e) {
      return { error: 'Enter the destination as a network number and prefix, like 172.16.5.0/24.' };
    }
    var a = net.alignCheck(b.network, b.prefix);
    if (!a.aligned) {
      return { error: s + ' is not a network number. The network that address is in is ' + cidr(a.expectedNetwork, b.prefix) + '.' };
    }
    return { network: b.network, prefix: b.prefix };
  }

  // A host address on a network: not the network number, not the
  // broadcast, and a prefix that leaves room for hosts.
  function parseHost(text) {
    var s = String(text || '').trim();
    var b;
    try { b = net.parseCidr(s); } catch (e) {
      return { error: 'Enter the address with its prefix, like 172.16.5.254/24.' };
    }
    if (b.prefix > 30 || b.prefix < 1) return { error: 'Use a prefix from /1 to /30; a /31 or /32 has no host addresses.' };
    var nw = net.align(b.network, b.prefix), bc = nw + net.totalCount(b.prefix) - 1;
    if (b.network === nw) return { error: fmt(b.network) + ' is the network number of ' + cidr(nw, b.prefix) + ', not a host address.' };
    if (b.network === bc) return { error: fmt(b.network) + ' is the broadcast address of ' + cidr(nw, b.prefix) + ', not a host address.' };
    return { ip: b.network, prefix: b.prefix };
  }

  // ---- V1: IPv6 parsing -------------------------------------------------------------
  var N6 = NS.net6;
  function fmt6(n) { return N6.format(n); }
  function cidr6(n, p) { return fmt6(n) + '/' + p; }
  function parseAddr6(text) {
    try { return N6.parse(String(text).trim()); } catch (e) { return null; }
  }

  function parseDest6(text) {
    var s = String(text || '').trim();
    if (s === 'default') s = '::/0';
    var b;
    try { b = N6.parseCidr(s); } catch (e) {
      return { error: 'Enter the destination as an IPv6 prefix, like 2001:db8:4a2c:3::/64.' };
    }
    if (N6.align(b.network, b.prefix) !== b.network) {
      return { error: s + ' is not a network prefix. The prefix that address is in is ' + cidr6(N6.align(b.network, b.prefix), b.prefix) + '.' };
    }
    return { network: b.network, prefix: b.prefix };
  }

  function baseDev(id) {
    for (var i = 0; i < base.devices.length; i++) if (base.devices[i].id === id) return base.devices[i];
    return null;
  }

  function baseLan(id) {
    for (var i = 0; i < base.lans.length; i++) if (base.lans[i].id === id) return base.lans[i];
    return null;
  }

  function baseIface(d, name) {
    for (var i = 0; i < d.ifaces.length; i++) if (d.ifaces[i].name === name) return d.ifaces[i];
    return null;
  }

  // The one gate for saved edits.
  function validEdits(raw) {
    var e = emptyEdits();
    if (!raw || typeof raw !== 'object') return e;
    Object.keys(raw.routes || {}).forEach(function (rid) {
      var d = baseDev(rid);
      if (!d || d.type !== 'router' || !Array.isArray(raw.routes[rid])) return;
      var list = [];
      raw.routes[rid].forEach(function (r) {
        if (!Array.isArray(r) || r.length !== 2) return;
        var dst = parseDest(r[0]), via = parseAddr(r[1]);
        if (dst.error || via === null) return;
        list.push({ network: dst.network, prefix: dst.prefix, via: via });
      });
      e.routes[rid] = list;
    });
    Object.keys(raw.ifaces || {}).forEach(function (rid) {
      var d = baseDev(rid);
      if (!d || d.type !== 'router') return;
      Object.keys(raw.ifaces[rid] || {}).forEach(function (fname) {
        if (!baseIface(d, fname)) return;
        var v = raw.ifaces[rid][fname];
        if (v === '') { (e.ifaces[rid] = e.ifaces[rid] || {})[fname] = ''; return; }
        var h = parseHost(v);
        if (!h.error) (e.ifaces[rid] = e.ifaces[rid] || {})[fname] = cidr(h.ip, h.prefix);
      });
    });
    Object.keys(raw.dns || {}).forEach(function (rid) {
      var d = baseDev(rid);
      if (d && d.type === 'router' && (raw.dns[rid] === '' || parseAddr(raw.dns[rid]) !== null)) e.dns[rid] = raw.dns[rid];
    });
    Object.keys(raw.pos || {}).forEach(function (id) {
      var p = raw.pos[id];
      if (baseDev(id) && Array.isArray(p) && isFinite(p[0]) && isFinite(p[1])) e.pos[id] = [Math.round(p[0]), Math.round(p[1])];
    });
    Object.keys(raw.labels || {}).forEach(function (id) {
      var d = baseDev(id), l = raw.labels[id];
      if (!d || d.type === 'cloud' || !Array.isArray(l) || typeof l[0] !== 'number' || typeof l[1] !== 'number') return;
      if (!isFinite(l[0]) || !isFinite(l[1]) || Math.abs(l[0]) > LABEL_REACH || Math.abs(l[1]) > LABEL_REACH) return;
      e.labels[id] = [Math.round(l[0]), Math.round(l[1]), ANCHORS.indexOf(l[2]) >= 0 ? l[2] : 'start'];
    });
    Object.keys(raw.grid || {}).forEach(function (id) {
      var l = baseLan(id), g = raw.grid[id], o = {};
      if (!l || l.kind === 'wan' || !g || typeof g !== 'object') return;
      ['net', 'gw'].forEach(function (k) { if (typeof g[k] === 'string' && g[k].length <= GRID_MAX && g[k].trim()) o[k] = g[k].trim(); });
      if (o.net !== undefined || o.gw !== undefined) e.grid[id] = o;
    });
    Object.keys(raw.ospf || {}).forEach(function (id) {
      var d = baseDev(id), o = raw.ospf[id], c = { nets: [], passive: [], originate: '', rid: '' };
      if (!d || d.type !== 'router' || !o || typeof o !== 'object') return;
      (Array.isArray(o.nets) ? o.nets : []).forEach(function (n) {
        if (typeof n !== 'string' || n.length > 40) return;
        var parts = n.split(' '), area = parseArea(parts[0]), dst = parseDest(parts[1] || '');
        if (parts.length === 2 && area !== null && !dst.error && c.nets.indexOf(area + ' ' + cidr(dst.network, dst.prefix)) < 0) c.nets.push(area + ' ' + cidr(dst.network, dst.prefix));
      });
      (Array.isArray(o.passive) ? o.passive : []).forEach(function (f) { if (typeof f === 'string' && baseIface(d, f) && c.passive.indexOf(f) < 0) c.passive.push(f); });
      if (ORIGINATE.indexOf(o.originate) >= 0) c.originate = o.originate;
      if (typeof o.rid === 'string' && parseAddr(o.rid) !== null) c.rid = fmt(parseAddr(o.rid));
      if (c.nets.length || c.passive.length || c.originate || c.rid) e.ospf[id] = c;
    });
    Object.keys(raw.routes6 || {}).forEach(function (rid) {
      var d = baseDev(rid);
      if (!d || d.type !== 'router' || !Array.isArray(raw.routes6[rid])) return;
      var list = [];
      raw.routes6[rid].forEach(function (r) {
        if (!Array.isArray(r) || r.length !== 2 || typeof r[0] !== 'string' || typeof r[1] !== 'string' || r[0].length > 50 || r[1].length > 45) return;
        var dst = parseDest6(r[0]), via = parseAddr6(r[1]);
        if (dst.error || via === null) return;
        list.push({ network: dst.network, prefix: dst.prefix, via: via });
      });
      e.routes6[rid] = list;
    });
    Object.keys(raw.ownGw || {}).forEach(function (id) {
      var d = baseDev(id);
      if (d && d.type === 'router' && raw.ownGw[id] === true) e.ownGw[id] = true;
    });
    return e;
  }

  function serialize() {
    var out = { v: 1, routes: {}, ifaces: edits.ifaces, dns: edits.dns, pos: edits.pos, labels: edits.labels, grid: edits.grid, ownGw: edits.ownGw, ospf: edits.ospf };
    Object.keys(edits.routes).forEach(function (rid) {
      out.routes[rid] = edits.routes[rid].map(function (r) { return [cidr(r.network, r.prefix), fmt(r.via)]; });
    });
    if (Object.keys(edits.routes6).length) {
      out.routes6 = {};
      Object.keys(edits.routes6).forEach(function (rid) {
        out.routes6[rid] = edits.routes6[rid].map(function (r) { return [cidr6(r.network, r.prefix), fmt6(r.via)]; });
      });
    }
    return out;
  }

  function hasWork(e) {
    return Object.keys(e.routes).length + Object.keys(e.ifaces).length + Object.keys(e.dns).length + Object.keys(e.grid).length + Object.keys(e.ospf).length +
           Object.keys(e.routes6 || {}).length > 0;
  }

  // Saving waits a moment so a drag is one write, not hundreds; load()
  // writes a pending save first, so switching networks never loses the last
  // change or files it under the next network's code.
  function save() {
    if (sandbox) return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(writeNow, 250);
  }

  function writeNow() {
    saveTimer = null;
    var s = readStore(), code = base.code;
    s.order = s.order.filter(function (c) { return c !== code; });
    var empty = !hasWork(edits) && !Object.keys(edits.pos).length && !Object.keys(edits.labels).length;
    if (empty) { delete s.byCode[code]; }
    else { s.byCode[code] = serialize(); s.order.unshift(code); }
    while (s.order.length > MAX_SAVED) delete s.byCode[s.order.pop()];
    writeStore(s);
  }

  function changed(kind) {
    cache = null; gridCache = null;
    save();
    subs.forEach(function (fn) { try { fn(kind); } catch (e) { if (window.console) console.error(e); } });
  }

  function load(decoded, opts) {
    if (saveTimer && base) { clearTimeout(saveTimer); writeNow(); }
    info = decoded;
    sandbox = !!(opts && opts.base);
    base = sandbox ? opts.base : NS.gen.build(decoded);
    edits = sandbox ? emptyEdits() : validEdits(readStore().byCode[base.code]);
    cache = null; gridCache = null; added = {};
    subs.forEach(function (fn) { try { fn('load'); } catch (e) { if (window.console) console.error(e); } });
    return { resumed: hasWork(edits) };
  }

  // What a router starts with: its generated routes, the grid's default in a
  // grid network, and in an OSPF network nothing but the edge router's default.
  function baseRoutes(d) {
    if (ospfMode() && !d.edge) return [];
    return gridMode() ? gridDefault(d) : d.routes;
  }

  function routerRoutes(rid) {
    var d = baseDev(rid);
    if (!d) return [];
    if (!gridMode()) return edits.routes[rid] || baseRoutes(d);
    var mine = edits.routes[rid] || [];
    if (edits.ownGw[rid]) return mine;
    return mine.filter(function (r) { return r.prefix !== 0; }).concat(baseRoutes(d));
  }

  // ---- O1: OSPF ------------------------------------------------------------------
  function ospfMode() { return !!(base && (base.opts & NS.codes.OPT_OSPF)); }

  // ---- V1: IPv6 routes and the network's IPv6 face ----------------------------------------
  function v6Mode() { return !!(base && (base.opts & NS.codes.OPT_V6) && base.block6); }
  function v6Only() { return v6Mode() && !!(base.opts & NS.codes.OPT_V6ONLY); }
  // The network the IPv6 engine runs on: effective().v6, or effective() itself when there is no IPv4.
  function face6() { var e = effective(); return v6Only() ? e : e.v6; }

  function routerRoutes6(rid) {
    var d = baseDev(rid);
    if (!d || !v6Mode()) return [];
    return edits.routes6[rid] || d.routes6 || [];
  }

  function editRoutes6(rid) {
    if (!edits.routes6[rid]) edits.routes6[rid] = routerRoutes6(rid).map(function (r) { return { network: r.network, prefix: r.prefix, via: r.via }; });
    return edits.routes6[rid];
  }

  function addRoute6(rid, destText, viaText) {
    var d = baseDev(rid);
    if (!d || d.type !== 'router') return { error: 'No router ' + rid + '.' };
    if (!v6Mode()) return { error: 'This network has no IPv6.' };
    var dst = parseDest6(destText);
    if (dst.error) return { error: dst.error };
    var via = parseAddr6(viaText);
    if (via === null) return { error: 'Enter the next hop as an IPv6 address, like 2001:db8:4a2c:2::2.' };
    if (N6.isLinkLocal(via)) return { error: 'Use the next router\'s global address (like 2001:db8:4a2c:2::2): a link-local next hop needs its interface named, which FlightPath does not take.' };
    var list = routerRoutes6(rid);
    for (var i = 0; i < list.length; i++) {
      if (list[i].network === dst.network && list[i].prefix === dst.prefix) {
        return { error: rid + ' already has an IPv6 route to ' + cidr6(dst.network, dst.prefix) + ' (via ' + fmt6(list[i].via) +
                 '). Delete that one first to change where it goes.' };
      }
    }
    editRoutes6(rid).push({ network: dst.network, prefix: dst.prefix, via: via });
    added[rid + ' 6 ' + cidr6(dst.network, dst.prefix)] = Date.now();
    changed('routing');
    var t = NS.engine.table(face6(), rid).filter(function (r) { return r.type === 'S' && r.network === dst.network && r.prefix === dst.prefix; })[0];
    return { ok: true, warn: t && !t.active ? 'Added, but it is inactive: ' + t.reason + '.' : null };
  }

  function removeRoute6(rid, network, prefix) {
    var list = editRoutes6(rid);
    for (var i = 0; i < list.length; i++) {
      if (list[i].network === network && list[i].prefix === prefix) { list.splice(i, 1); changed('routing'); return true; }
    }
    return false;
  }

  function effective6(e4) {
    var byId = {}, lanById = {};
    var devices = base.devices.map(function (d) {
      var p = e4.devById[d.id], o = {};
      for (var k in p) o[k] = p[k];
      o.ifaces = d.ifaces.map(function (f, i) {
        var g = {};
        for (var kk in p.ifaces[i]) g[kk] = p.ifaces[i][kk];
        g.ip = f.ip6; g.prefix = f.prefix6; g.ll = f.ll; g.mac = f.mac;
        return g;
      });
      o.routes = [];
      delete o.ospf;
      if (d.type === 'router') o.routes = routerRoutes6(d.id).map(function (r) { return { network: r.network, prefix: r.prefix, via: r.via }; });
      if (d.type === 'cloud') o.routes = (d.routes6 || []).slice();
      byId[d.id] = o;
      return o;
    });
    // SLAAC: a PC's default route is its router's link-local address.
    devices.forEach(function (d) {
      if (d.type !== 'client') return;
      var f = d.ifaces[0];
      devices.forEach(function (o) {
        if (o.type !== 'router') return;
        o.ifaces.forEach(function (g) {
          if (g.lan === f.lan && g.role === 'gw') { d.routes = [{ network: BigInt(0), prefix: 0, via: g.ll, ifc: f.name }]; d.gateway = g.ll; d.dhcpServer = o.id; }
        });
      });
    });
    var lans = e4.lans.map(function (l) {
      var b = baseLan(l.id), o = {};
      for (var k in l) o[k] = l[k];
      o.network = b.network6; o.prefix = b.prefix6;
      lanById[o.id] = o;
      return o;
    });
    // V2: with no IPv4 the routers and PCs ask an IPv6 DNS server.
    if (v6Only()) devices.forEach(function (d) { if (d.type !== 'cloud') d.dns = NS.engine.HOSTS[0].ip6; });
    return { family: 6, code: base.code, level: base.level, opts: base.opts, grid: false, ospf: false, def: base.def, block: base.block6,
             only6: v6Only(), lans: lans, lanById: lanById, devices: devices, devById: byId, links: e4.links };
  }

  function ipGrid6() {
    if (!v6Mode()) return null;
    var nw = face6(), rows = [];
    nw.lans.forEach(function (l) {
      if (l.kind === 'wan') return;
      rows.push({ label: l.id + (l.kind === 'transit' ? ' (interconnect)' : ''), kind: l.kind, network: l.network, prefix: l.prefix, gateway: gatewayOf(nw, l) });
    });
    rows.sort(function (a, b) { return a.network < b.network ? -1 : a.network > b.network ? 1 : 0; });
    var w = nw.lanById.WAN;
    return { block: base.block6, rows: rows, wan: { label: 'WAN (the ISP\'s network)', kind: 'wan', network: w.network, prefix: w.prefix, gateway: gatewayOf(nw, w) } };
  }

  function ospfEdit(rid) {
    var d = baseDev(rid);
    if (!d || d.type !== 'router') return null;
    return edits.ospf[rid] || (edits.ospf[rid] = { nets: [], passive: [], originate: '', rid: '' });
  }

  function ospfTidy(rid) {
    var c = edits.ospf[rid];
    if (c && !c.nets.length && !c.passive.length && !c.originate && !c.rid) delete edits.ospf[rid];
  }

  function ospfConfig(rid) {
    var c = edits.ospf[rid];
    if (!c) return null;
    return {
      nets: c.nets.map(function (n) { var p = n.split(' '), dst = parseDest(p[1]); return { area: p[0], network: dst.network, prefix: dst.prefix }; }),
      passive: c.passive.slice(), originate: c.originate, rid: c.rid ? parseAddr(c.rid) : null
    };
  }

  function ospfNet(rid, areaText, cidrText, on) {
    var c = ospfEdit(rid);
    if (!c) return { error: 'No router ' + rid + '.' };
    var area = parseArea(areaText);
    if (area === null) return { error: 'An OSPF area is a number, like 0, or 0.0.0.0.' };
    var dst = parseDest(cidrText);
    if (dst.error) return { error: dst.error };
    var key = area + ' ' + cidr(dst.network, dst.prefix), i = c.nets.indexOf(key);
    if (on && i < 0) c.nets.push(key);
    if (!on) {
      if (i < 0) { ospfTidy(rid); return { error: 'There is no OSPF network ' + cidr(dst.network, dst.prefix) + ' in area ' + area + ' on ' + rid + '.' }; }
      c.nets.splice(i, 1);
    }
    ospfTidy(rid);
    changed('routing');
    return { ok: true };
  }

  function ospfPassive(rid, fname, on) {
    var c = ospfEdit(rid), d = baseDev(rid);
    if (!c) return { error: 'No router ' + rid + '.' };
    if (!baseIface(d, fname)) { ospfTidy(rid); return { error: 'There is no ' + fname + ' on ' + rid + '.' }; }
    var i = c.passive.indexOf(fname);
    if (on && i < 0) c.passive.push(fname);
    if (!on && i >= 0) c.passive.splice(i, 1);
    ospfTidy(rid);
    changed('routing');
    return { ok: true };
  }

  function ospfOriginate(rid, mode) {
    var c = ospfEdit(rid);
    if (!c) return { error: 'No router ' + rid + '.' };
    if (ORIGINATE.indexOf(mode) < 0) { ospfTidy(rid); return { error: 'default-information originate takes nothing or always.' }; }
    c.originate = mode;
    ospfTidy(rid);
    changed('routing');
    return { ok: true };
  }

  function ospfRouterId(rid, text) {
    var c = ospfEdit(rid);
    if (!c) return { error: 'No router ' + rid + '.' };
    var s = String(text || '').trim();
    if (s && parseAddr(s) === null) { ospfTidy(rid); return { error: 'A router ID is written as an address, like 1.1.1.1.' }; }
    c.rid = s ? fmt(parseAddr(s)) : '';
    ospfTidy(rid);
    changed('routing');
    return { ok: true };
  }

  function ospfClear(rid) {
    if (!baseDev(rid)) return { error: 'No router ' + rid + '.' };
    delete edits.ospf[rid];
    changed('routing');
    return { ok: true };
  }

  // G1: the student takes the default route over, starting from the one
  // the grid gives, the first time they touch it.
  function takeGateway(rid) {
    if (!gridMode() || edits.ownGw[rid]) return;
    var d = baseDev(rid), list = editRoutes(rid);
    baseRoutes(d).forEach(function (r) { if (r.prefix === 0) list.unshift({ network: r.network, prefix: r.prefix, via: r.via }); });
    edits.ownGw[rid] = true;
  }

  // ---- G1: the student's IP Grid ---------------------------------------------
  function gridMode() { return !!(base && (base.opts & NS.codes.OPT_GRID)); }

  function gridRows() {
    if (gridCache) return gridCache;
    var blk = base.block, bEnd = blk.network + net.totalCount(blk.prefix) - 1;
    var rows = base.lans.filter(function (l) { return l.kind !== 'wan'; }).map(function (l) {
      var g = edits.grid[l.id] || {};
      var r = { lan: l.id, kind: l.kind, need: l.need, netText: g.net || '', gwText: g.gw || '',
                network: null, prefix: null, gateway: null, netError: null, gwError: null, warn: null, done: false };
      var t = r.netText, b = null;
      if (!t) return r;
      try { b = net.parseCidr(t); } catch (e) { b = null; }
      if (!b) r.netError = 'Enter a network number and prefix, like ' + cidr(blk.network, Math.min(30, blk.prefix + 2)) + '.';
      else if (b.prefix > 30) r.netError = 'A /' + b.prefix + ' has no room for hosts; use /30 or shorter.';
      else if (b.prefix < blk.prefix) r.netError = 'A /' + b.prefix + ' is bigger than your whole block, ' + cidr(blk.network, blk.prefix) + '.';
      else if (net.align(b.network, b.prefix) !== b.network) {
        r.netError = fmt(b.network) + ' is not a network number. The /' + b.prefix + ' it is in starts at ' + fmt(net.align(b.network, b.prefix)) + '.';
      } else if (b.network < blk.network || b.network + net.totalCount(b.prefix) - 1 > bEnd) {
        r.netError = 'It is outside your block, ' + cidr(blk.network, blk.prefix) + '.';
      } else { r.network = b.network; r.prefix = b.prefix; }
      return r;
    });
    // Two LANs cannot share addresses: both rows are wrong until one moves.
    rows.forEach(function (a) {
      if (a.network === null) return;
      rows.forEach(function (o) {
        if (o === a || o.network === null || a.netError) return;
        var p = Math.min(a.prefix, o.prefix);
        if (net.align(a.network, p) === net.align(o.network, p)) a.netError = 'It overlaps ' + o.lan + ' (' + cidr(o.network, o.prefix) + ').';
      });
    });
    rows.forEach(function (r) {
      if (r.netError) { r.network = null; r.prefix = null; return; }
      if (r.network === null) return;
      var rg = net.range({ network: r.network, prefix: r.prefix });
      // Too small still works on the wire, so it is applied, but the row is not done.
      if (rg.usable < r.need) r.warn = r.lan + ' needs ' + r.need + ' addresses; a /' + r.prefix + ' has ' + rg.usable + '.';
      if (r.gwText) {
        var ip = parseAddr(r.gwText);
        if (ip === null) r.gwError = 'Enter the gateway as an address, like ' + fmt(rg.usableLast) + '.';
        else if (ip < rg.usableFirst || ip > rg.usableLast) {
          r.gwError = fmt(ip) + ' is not a usable address on ' + cidr(r.network, r.prefix) + ' (' + fmt(rg.usableFirst) + ' to ' + fmt(rg.usableLast) + ').';
        } else r.gateway = ip;
      }
      r.done = !r.warn && r.gateway !== null;
    });
    gridCache = rows;
    return rows;
  }

  function gridIndex() {
    var by = {};
    gridRows().forEach(function (r) { by[r.lan] = r; });
    return by;
  }

  // A router interface's address from its LAN's row: the gateway router
  // takes the gateway, the router below takes the first usable address (the
  // last, if the gateway took the first). The WAN has no row and keeps the
  // generated addresses. A1: a second router below the same gateway (k, from
  // 0) takes the next address up that is not the gateway's.
  function gridAddr(f, row, k) {
    if (!row) return;
    f.ip = null; f.prefix = null;
    if (row.network === null) return;
    var rg = net.range({ network: row.network, prefix: row.prefix });
    if (f.role === 'gw' && row.gateway !== null) { f.ip = row.gateway; f.prefix = row.prefix; }
    if (f.role === 'peer' || f.role === 'link') {
      var first = row.gateway === rg.usableFirst ? rg.usableLast : rg.usableFirst, ip = first, i = 0;
      for (var c = rg.usableFirst; k && i < k && c <= rg.usableLast; c++) {
        if (c !== row.gateway && c !== first) { ip = c; i++; }
      }
      if (k && i < k) ip = null;   // no room left on the LAN
      f.ip = ip; f.prefix = ip === null ? null : row.prefix;
    }
  }

  // Until the student edits a router's routes, its default route follows
  // the grid: the gateway of the LAN above it, or the ISP for the edge router.
  function gridDefault(d) {
    var out = [], rows = gridIndex();
    d.ifaces.forEach(function (f) {
      if (f.role === 'wan') d.routes.forEach(function (r) { if (r.prefix === 0) out.push(r); });
      if (f.role === 'peer' && rows[f.lan] && rows[f.lan].gateway !== null) out.push({ network: 0, prefix: 0, via: rows[f.lan].gateway });
    });
    return out;
  }

  function setGrid(lanId, field, text) {
    var l = baseLan(lanId);
    if (!l || l.kind === 'wan' || (field !== 'net' && field !== 'gw')) return { error: 'There is no grid entry ' + lanId + ' ' + field + '.' };
    var t = String(text === null || text === undefined ? '' : text).trim().slice(0, GRID_MAX);
    var g = edits.grid[lanId] || (edits.grid[lanId] = {});
    if (t) g[field] = t; else delete g[field];
    if (!Object.keys(g).length) delete edits.grid[lanId];
    changed('routing');
    return { ok: true };
  }

  function editRoutes(rid) {
    if (!edits.routes[rid]) {
      // In a grid network the default route stays out of the copy until the student owns it.
      var start = gridMode() && !edits.ownGw[rid] ? routerRoutes(rid).filter(function (r) { return r.prefix !== 0; }) : routerRoutes(rid);
      edits.routes[rid] = start.map(function (r) { return { network: r.network, prefix: r.prefix, via: r.via }; });
    }
    return edits.routes[rid];
  }

  function effective() {
    if (cache) return cache;
    var grid = gridMode() ? gridIndex() : null, peers = {};
    var devices = base.devices.map(function (d) {
      var e = {
        id: d.id, type: d.type, name: d.name, x: d.x, y: d.y, color: d.color, icon: d.icon, edge: d.edge, dns: d.dns, nameAt: d.nameAt,
        namePos: d.namePos, fontFamily: d.fontFamily, fontSize: d.fontSize,
        ifaces: d.ifaces.map(function (f) { return { name: f.name, lan: f.lan, role: f.role, labelDy: f.labelDy, labelAt: f.labelAt, ip: f.ip, prefix: f.prefix }; }),
        routes: []
      };
      if (edits.pos[d.id]) { e.x = edits.pos[d.id][0]; e.y = edits.pos[d.id][1]; }
      var lb = edits.labels[d.id];
      e.label = lb ? { x: lb[0], y: lb[1], anchor: lb[2] } : null;
      if (d.type === 'router') {
        e.routes = routerRoutes(d.id).map(function (r) { return { network: r.network, prefix: r.prefix, via: r.via }; });
        if (grid) e.ifaces.forEach(function (f) {
          var k = 0;
          if (f.role === 'peer' || f.role === 'link') { k = peers[f.lan] || 0; peers[f.lan] = k + 1; }
          gridAddr(f, grid[f.lan], k);
        });
        var fo = edits.ifaces[d.id] || {};
        e.ifaces.forEach(function (f) {
          if (!(f.name in fo)) return;
          if (fo[f.name] === '') { f.ip = null; f.prefix = null; return; }
          var h = parseHost(fo[f.name]);
          f.ip = h.ip; f.prefix = h.prefix;
        });
        if (d.id in edits.dns) e.dns = edits.dns[d.id] === '' ? null : parseAddr(edits.dns[d.id]);
        e.ospf = ospfConfig(d.id);
      }
      return e;
    });
    var byId = {};
    devices.forEach(function (d) { byId[d.id] = d; });

    // DHCP: each PC follows the gateway interface of the router on its LAN.
    devices.forEach(function (d) {
      if (d.type !== 'client') return;
      var f = d.ifaces[0], bf = baseIface(baseDev(d.id), f.name), gw = null, server = null;
      devices.forEach(function (o) {
        if (o.type !== 'router') return;
        o.ifaces.forEach(function (g) { if (g.lan === f.lan && g.role === 'gw') { gw = g; server = o; } });
      });
      d.gateway = null; d.dns = null;
      if (!gw || gw.ip === null) { f.ip = null; f.prefix = null; return; }
      var nwk = net.align(gw.ip, gw.prefix), rg = net.range({ network: nwk, prefix: gw.prefix });
      var ip = bf.ip;
      if (net.align(ip, gw.prefix) !== nwk || ip === gw.ip || rg.usable < 2) {
        var off = bf.ip - net.align(bf.ip, bf.prefix);
        ip = rg.usableFirst + Math.min(Math.max(off - 1, 0), rg.usable - 1);
        if (ip === gw.ip) ip = ip === rg.usableFirst ? ip + 1 : ip - 1;
      }
      // A1: never a router's address on the LAN, or another PC's.
      var taken = {};
      devices.forEach(function (o) {
        if (o === d) return;
        o.ifaces.forEach(function (g) { if (g.lan === f.lan && g.ip !== null && (o.type === 'router' || o.dhcpServer)) taken[g.ip] = true; });
      });
      for (var step = 0; taken[ip] && step < rg.usable; step++) ip = ip >= rg.usableLast ? rg.usableFirst : ip + 1;
      f.ip = ip; f.prefix = gw.prefix;
      d.gateway = gw.ip; d.dns = server.dns;
      d.dhcpServer = server.id;
      d.routes = [{ network: 0, prefix: 0, via: gw.ip }];
    });

    var lans = base.lans.map(function (l) {
      var o = { id: l.id, kind: l.kind, color: l.color, box: l.box, info: l.info, title: l.title, nameLeft: l.nameLeft, nameBottom: l.nameBottom, nameAt: l.nameAt,
                namePos: l.namePos, fontFamily: l.fontFamily, fontSize: l.fontSize, infoLines: l.infoLines, infoFont: l.infoFont,
                infoSize: l.infoSize, infoBold: l.infoBold, infoItalic: l.infoItalic, infoAlign: l.infoAlign,
                network: l.network, prefix: l.prefix, need: l.need, members: [] };
      if (grid && grid[l.id]) { o.network = grid[l.id].network; o.prefix = grid[l.id].prefix; }
      devices.forEach(function (d) {
        d.ifaces.forEach(function (f) { if (f.lan === l.id) o.members.push({ dev: d.id, ifc: f.name }); });
      });
      return o;
    });
    var lanById = {}, links = [];
    lans.forEach(function (l) {
      lanById[l.id] = l;
      var ms = hubFirst(l.members, byId);
      for (var i = 1; i < ms.length; i++) {
        links.push({ id: l.id + ':' + i, lan: l.id, a: ms[0].dev, ai: ms[0].ifc, b: ms[i].dev, bi: ms[i].ifc });
      }
    });
    cache = { code: base.code, level: base.level, opts: base.opts, grid: !!grid, ospf: ospfMode(), def: base.def, block: base.block, private: base.private,
              lans: lans, lanById: lanById, devices: devices, devById: byId, links: links };
    if (v6Only()) cache = effective6(cache);
    else if (v6Mode()) cache.v6 = effective6(cache);
    return cache;
  }

  // A1: a LAN of three or more is drawn as a star from its gateway (or the
  // ISP), whatever order its devices come in. Two members are one wire
  // either way, so every network drawn before A1 draws as it did.
  function hubFirst(members, devById) {
    if (members.length < 3) return members;
    for (var i = 0; i < members.length; i++) {
      var d = devById[members[i].dev], ifc = members[i].ifc;
      var f = d && d.ifaces.filter(function (x) { return x.name === ifc; })[0];
      if (f && (f.role === 'gw' || f.role === 'isp')) return i === 0 ? members : [members[i]].concat(members.slice(0, i), members.slice(i + 1));
    }
    return members;
  }

  function sameRoute(r, network, prefix, via) {
    return r.network === network && r.prefix === prefix && (via === undefined || r.via === via);
  }

  function addRoute(rid, destText, viaText) {
    var d = baseDev(rid);
    if (!d || d.type !== 'router') return { error: 'No router ' + rid + '.' };
    if (v6Only()) return { error: 'This network is IPv6 only: add IPv6 routes.' };
    var dst = parseDest(destText);
    if (dst.error) return { error: dst.error };
    var via = parseAddr(viaText);
    if (via === null) return { error: 'Enter the next hop as an address, like 172.16.4.1.' };
    var list = routerRoutes(rid);
    for (var i = 0; i < list.length; i++) {
      if (sameRoute(list[i], dst.network, dst.prefix)) {
        return { error: rid + ' already has a route to ' + cidr(dst.network, dst.prefix) + ' (via ' + fmt(list[i].via) +
                 '). Delete that one first to change where it goes.' };
      }
    }
    if (dst.prefix === 0) takeGateway(rid);
    editRoutes(rid).push({ network: dst.network, prefix: dst.prefix, via: via });
    added[rid + ' ' + dst.network + '/' + dst.prefix] = Date.now();
    changed('routing');
    var t = NS.engine.table(effective(), rid).filter(function (r) { return r.type === 'S' && sameRoute(r, dst.network, dst.prefix, via); })[0];
    return { ok: true, warn: t && !t.active ? 'Added, but it is inactive: ' + t.reason + '.' : null };
  }

  function removeRoute(rid, network, prefix, via) {
    if (prefix === 0) takeGateway(rid);
    var list = editRoutes(rid);
    for (var i = 0; i < list.length; i++) {
      if (sameRoute(list[i], network, prefix, via)) { list.splice(i, 1); changed('routing'); return true; }
    }
    return false;
  }

  function setGateway(rid, text) {
    var s = String(text || '').trim();
    takeGateway(rid);
    var list = editRoutes(rid);
    var idx = -1;
    for (var i = 0; i < list.length; i++) if (list[i].network === 0 && list[i].prefix === 0) idx = i;
    if (s === '') {
      if (idx >= 0) { list.splice(idx, 1); changed('routing'); }
      return { ok: true };
    }
    var via = parseAddr(s);
    if (via === null) return { error: 'Enter the gateway as an address, like 172.16.4.254.' };
    if (idx >= 0) list[idx].via = via; else list.unshift({ network: 0, prefix: 0, via: via });
    added[rid + ' 0/0'] = Date.now();
    changed('routing');
    return { ok: true };
  }

  function setIface(rid, fname, text) {
    var d = baseDev(rid);
    if (!d || d.type !== 'router' || !baseIface(d, fname)) return { error: 'No interface ' + fname + ' on ' + rid + '.' };
    var s = String(text || '').trim();
    var fo = edits.ifaces[rid] = edits.ifaces[rid] || {};
    if (s === '') { fo[fname] = ''; changed('routing'); return { ok: true }; }
    var h = parseHost(s);
    if (h.error) return { error: h.error };
    var b = baseIface(d, fname);
    if (h.ip === b.ip && h.prefix === b.prefix) delete fo[fname]; else fo[fname] = cidr(h.ip, h.prefix);
    if (!Object.keys(fo).length) delete edits.ifaces[rid];
    changed('routing');
    return { ok: true };
  }

  function setDns(rid, text) {
    var s = String(text || '').trim();
    if (s !== '' && parseAddr(s) === null) return { error: 'Enter the DNS server as an address, like 8.8.8.8.' };
    var b = baseDev(rid);
    if (s !== '' && parseAddr(s) === b.dns) delete edits.dns[rid]; else edits.dns[rid] = s;
    changed('routing');
    return { ok: true };
  }

  function move(id, x, y) {
    if (!baseDev(id)) return;
    edits.pos[id] = [Math.round(x), Math.round(y)];
    changed('layout');
  }

  function moveLabel(id, x, y, anchor) {
    var d = baseDev(id);
    if (!d || d.type === 'cloud' || !isFinite(x) || !isFinite(y)) return;
    var c = function (v) { return Math.max(-LABEL_REACH, Math.min(LABEL_REACH, Math.round(v))); };
    edits.labels[id] = [c(x), c(y), ANCHORS.indexOf(anchor) >= 0 ? anchor : 'start'];
    changed('layout');
  }

  function resetLabel(id) {
    if (!edits.labels[id]) return;
    delete edits.labels[id];
    changed('layout');
  }

  function resetLayout() { edits.pos = {}; edits.labels = {}; changed('layout'); }

  function resetAll() { edits = emptyEdits(); added = {}; changed('routing'); }

  function addedAt(rid, network, prefix) {
    if (typeof network === 'bigint') return added[rid + ' 6 ' + cidr6(network, prefix)] || null;
    var k = rid + ' ' + (network === 0 && prefix === 0 ? '0/0' : network + '/' + prefix);
    return added[k] || null;
  }

  // The parent block as the Visual Subnet Calculator would divide it: the
  // LANs where gen put them, and the spare space split into the largest
  // aligned blocks that fit, so every row is a valid subnet.
  function ipGrid() {
    var nw = effective();
    if (gridMode()) {
      var w = nw.lanById.WAN;
      return { block: base.block, grid: true, rows: gridRows(),
               wan: { label: 'WAN (the ISP\'s network)', kind: 'wan', network: w.network, prefix: w.prefix, gateway: gatewayOf(nw, w), used: true } };
    }
    var rows = [];
    nw.lans.forEach(function (l) {
      if (l.kind === 'wan') return;
      rows.push({ label: l.id + (l.kind === 'transit' ? ' (interconnect)' : ''), kind: l.kind, network: l.network,
                  prefix: l.prefix, gateway: gatewayOf(nw, l), used: true });
    });
    rows.sort(function (a, b) { return a.network - b.network; });
    // S3: a handout exercise's LANs are not one carved block, so no spare rows.
    if (base.fixed) {
      var wn = nw.lanById.WAN;
      return { block: base.block, fixed: true, rows: rows,
               wan: { label: 'WAN (the ISP\'s network)', kind: 'wan', network: wn.network, prefix: wn.prefix, gateway: gatewayOf(nw, wn), used: true } };
    }
    var blk = base.block, end = blk.network + net.totalCount(blk.prefix), cursor = blk.network, filled = [];
    rows.forEach(function (r) {
      gaps(cursor, r.network).forEach(function (g) { filled.push(g); });
      filled.push(r);
      cursor = r.network + net.totalCount(r.prefix);
    });
    gaps(cursor, end).forEach(function (g) { filled.push(g); });
    var wan = nw.lanById.WAN;
    return { block: blk, rows: filled,
             wan: { label: 'WAN (the ISP\'s network)', kind: 'wan', network: wan.network, prefix: wan.prefix, gateway: gatewayOf(nw, wan), used: true } };
  }

  function gaps(from, to) {
    var out = [];
    while (from < to) {
      var p = 32;
      while (p > 0) {
        var size = net.totalCount(p - 1);
        if (net.align(from, p - 1) !== from || from + size > to) break;
        p--;
      }
      out.push({ label: 'Unused', kind: 'unused', network: from >>> 0, prefix: p, gateway: null, used: false });
      from += net.totalCount(p);
    }
    return out;
  }

  // A LAN's gateway: the ISP on the WAN, otherwise the router that is the
  // gateway for it.
  function gatewayOf(nw, l) {
    var gw = null;
    nw.devices.forEach(function (d) {
      d.ifaces.forEach(function (f) {
        if (f.lan === l.id && (f.role === 'gw' || f.role === 'isp')) gw = f.ip;
      });
    });
    return gw;
  }

  function onChange(fn) { subs.push(fn); }

  NS.model = {
    load: load, code: function () { return base && base.code; }, base: function () { return base; },
    info: function () { return info; }, effective: effective, routes: routerRoutes,
    addRoute: addRoute, removeRoute: removeRoute, setGateway: setGateway, setIface: setIface, setDns: setDns,
    move: move, moveLabel: moveLabel, resetLabel: resetLabel, resetLayout: resetLayout, resetAll: resetAll,
    addedAt: addedAt, ipGrid: ipGrid, gridMode: gridMode, gridRows: gridRows, setGrid: setGrid,
    ospfMode: ospfMode, ospfConfig: ospfConfig, ospfNet: ospfNet, ospfPassive: ospfPassive, ospfOriginate: ospfOriginate,
    ospfRouterId: ospfRouterId, ospfClear: ospfClear,
    v6Mode: v6Mode, v6Only: v6Only, routes6: routerRoutes6, addRoute6: addRoute6, removeRoute6: removeRoute6, parseDest6: parseDest6, ipGrid6: ipGrid6,
    onChange: onChange, parseDest: parseDest, parseHost: parseHost, hubFirst: hubFirst, KEY: KEY
  };
})(window.FlightPath = window.FlightPath || {});
