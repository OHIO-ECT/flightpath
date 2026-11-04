/* =====================================================================
   traffic: the packets nobody typed (B1). Anything that would put a
   packet on a wire shows as a ball, ARP aside (the user's rule): DHCP as
   each PC, and the edge router on the WAN, get a lease; OSPF's hellos
   every ten seconds on each interface that sends them; the exchange when
   two routers become neighbours; and the updates flooded when what a
   router advertises changes. Each ball carries its meta, so a sniffer on
   the wire lists it as Wireshark would.

   V1: in an IPv6 network each PC, once it has its lease, sends a Router
   Solicitation and its router answers with a Router Advertisement (the
   prefix and the default route SLAAC builds from), link-local to the
   all-routers and all-nodes groups. The IPv6 addresses are never edited,
   so this plays when the network loads. V2: an IPv6 only network has no
   DHCP at all; its PCs solicit and are advertised to, and that is all.

   It watches the model. A new network gets its leases a moment after it
   draws; after every edit the leases and OSPF are compared with what they
   were, and only the difference plays. ENE is the model for the look:
   OSPF in warm gold, DHCP's client messages blue and the server's green.

   Public API:
     NS.traffic.init()      -> start (ui.init calls it)
     NS.traffic.helloNow()  -> every interface's hello at once (tests)
     NS.traffic.idle()      -> true when nothing is playing or waiting to (tests)
     NS.traffic.setEnabled(on) -> W4: Settings' Background Traffic; off stops what plays and plays nothing
   ===================================================================== */
(function (NS) {
  'use strict';

  var net = NS.net;
  var HELLO_S = 10, GAP = 250, BOOT_MS = 700, STAGGER = 200;
  var ALL_OSPF = net.parseAddr('224.0.0.5'), BCAST = net.parseAddr('255.255.255.255');
  var ALL_ROUTERS6 = NS.net6.parse('ff02::2'), ALL_NODES6 = NS.net6.parse('ff02::1');
  var job = { aborted: false }, last = null, tick = 0, bootTimer = null, busy = 0, xid = 0x3903F326, enabled = true;

  function nw() { return NS.model.effective(); }
  function delay(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function hop(from, to, lan, src, dst, ttl) { return { from: from, to: to, lan: lan, nat: false, src: src, dst: dst, ttl: ttl }; }

  function fly(h, kind, meta) {
    if (job.aborted || !enabled) return Promise.resolve();
    return NS.packets.fly(nw(), [h], kind, job, meta);
  }

  // A whole sequence (a lease, an exchange, a flood) is one piece of work
  // from the moment it is scheduled until its last ball lands, so idle()
  // stays false through the pauses between its messages.
  function run(fn, ms) {
    busy++;
    var mine = job;
    function done() { busy--; }
    setTimeout(function () {
      if (mine.aborted) { done(); return; }
      Promise.resolve(fn()).then(done, done);
    }, ms || 0);
  }

  function then(p, ms, next) { return p.then(function () { return job.aborted ? null : delay(ms); }).then(function () { return job.aborted ? null : next(); }); }

  // ---- DHCP ----------------------------------------------------------------------
  // Every lease on the network: a PC's from its router, and the edge
  // router's WAN address from the ISP (the exercises' "eth0 (Client)").
  function leases(n) {
    var out = {};
    if (n.family === 6) return out;
    n.devices.forEach(function (d) {
      if (d.type === 'client') {
        var f = d.ifaces[0];
        if (f.ip !== null && d.dhcpServer) {
          out[d.id] = { client: d.id, server: d.dhcpServer, lan: f.lan, srv: d.gateway, ip: f.ip, sig: f.ip + '/' + f.prefix + ' ' + d.gateway };
        }
      }
      if (d.type === 'router' && d.edge) {
        d.ifaces.forEach(function (w) {
          if (w.role !== 'wan' || w.ip === null) return;
          var isp = n.devById.NET;
          out[d.id + ' ' + w.name] = { client: d.id, server: 'NET', lan: w.lan, srv: isp.ifaces[0].ip, ip: w.ip, sig: w.ip + '/' + w.prefix };
        });
      }
    });
    return out;
  }

  function dora(l) {
    xid = (Math.imul(xid, 1103515245) + 12345) >>> 0;
    var id = xid;
    function m(type) { return { proto: 'DHCP', type: type, xid: id, yiaddr: l.ip }; }
    var p = fly(hop(l.client, l.server, l.lan, 0, BCAST, 64), 'request', m('Discover'));
    p = then(p, GAP, function () { return fly(hop(l.server, l.client, l.lan, l.srv, BCAST, 64), 'reply', m('Offer')); });
    p = then(p, GAP, function () { return fly(hop(l.client, l.server, l.lan, 0, BCAST, 64), 'request', m('Request')); });
    return then(p, GAP, function () { return fly(hop(l.server, l.client, l.lan, l.srv, BCAST, 64), 'reply', m('ACK')); });
  }

  // ---- V1: Router Solicitation and Advertisement ---------------------------------
  function slaac(n6, pcId) {
    var pc = n6.devById[pcId], f = pc.ifaces[0], r = n6.devById[pc.dhcpServer], g = null;
    if (!r) return null;
    r.ifaces.forEach(function (x) { if (x.lan === f.lan && x.role === 'gw') g = x; });
    if (!g) return null;
    var p = fly(hop(pcId, r.id, f.lan, f.ll, ALL_ROUTERS6, 255), 'request', { proto: 'ND', type: 'Router Solicitation', mac: f.mac });
    return then(p, GAP, function () { return fly(hop(r.id, pcId, f.lan, g.ll, ALL_NODES6, 255), 'reply', { proto: 'ND', type: 'Router Advertisement', mac: g.mac }); });
  }

  // ---- OSPF ----------------------------------------------------------------------
  function ospfSnap(n) {
    var st = NS.engine.ospf(n), adj = {}, adv = {};
    Object.keys(st.nbrs).forEach(function (rid) {
      var d = n.devById[rid];
      st.nbrs[rid].forEach(function (x) {
        if (rid > x.dev) return;   // each pair once, from the lower id
        var mine = null;
        d.ifaces.forEach(function (f) { if (f.name === x.ifc) mine = f; });
        adj[rid + ' ' + x.dev + ' ' + mine.lan] = { a: rid, b: x.dev, lan: mine.lan, ipA: mine.ip, ipB: x.addr };
      });
      adv[rid] = st.ifs[rid].map(function (x) { return x.area + ' ' + net.align(x.f.ip, x.f.prefix) + '/' + x.f.prefix; }).sort().join(',') +
                 (d.ospf && d.ospf.originate ? ' +default' : '');
    });
    return { st: st, adj: adj, adv: adv };
  }

  function ospf(type, from, to, lan, src, dst, extra) {
    var meta = { proto: 'OSPF', type: type };
    for (var k in extra || {}) meta[k] = extra[k];
    return fly(hop(from, to, lan, src, dst, 1), 'ospf', meta);
  }

  // Two routers becoming neighbours: hellos, then each describes its
  // database, asks for what it lacks, gets it, and acknowledges it.
  function exchange(e) {
    function both(type, uni) {
      return Promise.all([ospf(type, e.a, e.b, e.lan, e.ipA, uni ? e.ipB : ALL_OSPF), ospf(type, e.b, e.a, e.lan, e.ipB, uni ? e.ipA : ALL_OSPF)]);
    }
    var p = both('Hello', false);
    p = then(p, GAP, function () { return both('DB Description', true); });
    p = then(p, GAP, function () { return both('LS Request', true); });
    p = then(p, GAP, function () { return both('LS Update', false); });
    return then(p, GAP, function () { return both('LS Acknowledge', false); });
  }

  // A router's news spreads neighbour by neighbour; each acknowledges it
  // and passes it on to the neighbours it has not reached yet.
  function flood(st, n, origin) {
    var seen = {};
    seen[origin] = true;
    function from(r, prev) {
      var d = n.devById[r];
      return Promise.all(st.nbrs[r].filter(function (x) { return x.dev !== prev && !seen[x.dev]; }).map(function (x) {
        seen[x.dev] = true;
        var mine = null;
        d.ifaces.forEach(function (f) { if (f.name === x.ifc) mine = f; });
        return ospf('LS Update', r, x.dev, mine.lan, mine.ip, ALL_OSPF).then(function () {
          if (job.aborted) return null;
          return Promise.all([ospf('LS Acknowledge', x.dev, r, mine.lan, x.addr, ALL_OSPF), from(x.dev, r)]);
        });
      }));
    }
    return from(origin, null);
  }

  function phase(key) { return NS.rng.fnv1a(key) % HELLO_S; }

  // Hellos go out on every OSPF interface that is not passive, to whoever
  // shares the LAN, neighbour or not (a PC on a LAN that should be passive
  // gets them too, which is the reason for passive).
  function hellos(force) {
    if (!enabled || (!force && typeof document !== 'undefined' && document.hidden)) return;
    if (!NS.model.base()) return;
    var n = nw(), st = NS.engine.ospf(n);
    Object.keys(st.ifs).forEach(function (rid) {
      st.ifs[rid].forEach(function (x) {
        if (x.passive) return;
        if (!force && (tick + phase(rid + ' ' + x.f.name)) % HELLO_S !== 0) return;
        (n.lanById[x.f.lan].members || []).forEach(function (m) {
          if (m.dev !== rid) run(function () { return ospf('Hello', rid, m.dev, x.f.lan, x.f.ip, ALL_OSPF, { rid: st.rid[rid], area: x.area }); });
        });
      });
    });
  }

  // ---- watching the model --------------------------------------------------------
  function snap(n) { var o = ospfSnap(n); return { leases: leases(n), adj: o.adj, adv: o.adv, st: o.st }; }

  function boot() {
    bootTimer = null;
    if (!NS.model.base()) return;
    last = snap(nw());
    var n = nw(), n6 = n.family === 6 ? n : n.v6;
    if (n.family === 6) n.devices.filter(function (d) { return d.type === 'client'; }).forEach(function (d, i) {
      run(function () { return slaac(n, d.id); }, i * STAGGER);
    });
    Object.keys(last.leases).forEach(function (k, i) {
      var l = last.leases[k];
      run(function () {
        var p = dora(l);
        return n6 && n6.devById[l.client].type === 'client' ? then(p, GAP, function () { return slaac(n6, l.client); }) : p;
      }, i * STAGGER);
    });
  }

  function diff() {
    if (!last) return;   // the network has just loaded: boot() takes the first look
    var n = nw(), now = snap(n), prev = last;
    last = now;
    var i = 0;
    Object.keys(now.leases).forEach(function (k) {
      if (prev.leases[k] && prev.leases[k].sig === now.leases[k].sig) return;
      var l = now.leases[k];
      run(function () { return dora(l); }, (i++) * STAGGER);
    });
    var fresh = {};
    Object.keys(now.adj).forEach(function (k) {
      if (prev.adj[k]) return;
      fresh[now.adj[k].a] = fresh[now.adj[k].b] = true;
      var e = now.adj[k];
      run(function () { return exchange(e); });
    });
    Object.keys(now.adv).forEach(function (rid) {
      if (prev.adv[rid] === now.adv[rid] || fresh[rid] || !now.st.nbrs[rid].length) return;
      run(function () { return flood(now.st, n, rid); });
    });
  }

  function onModel(kind) {
    if (kind === 'load') {
      job.aborted = true;
      job = { aborted: false };
      last = null;
      if (bootTimer) clearTimeout(bootTimer);
      bootTimer = setTimeout(boot, BOOT_MS);
      return;
    }
    if (kind === 'routing') diff();
  }

  function init() {
    NS.model.onChange(onModel);
    setInterval(function () { tick++; hellos(false); }, 1000);
  }

  function setEnabled(on) {
    on = !!on;
    if (on === enabled) return;
    enabled = on;
    if (!on) { job.aborted = true; job = { aborted: false }; }
  }

  NS.traffic = {
    init: init, setEnabled: setEnabled,
    helloNow: function () { hellos(true); },
    idle: function () { return busy === 0 && !bootTimer; }
  };
})(window.FlightPath = window.FlightPath || {});
