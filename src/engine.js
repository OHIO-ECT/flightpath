/* =====================================================================
   engine: IP forwarding over the effective network (model.js builds it
   from the generated network plus the student's edits). Pure and
   synchronous: it answers what would happen, and the terminal and the
   packet balls replay the answer.

   Forwarding is hop by hop, the way the lecture draws it. Each device
   looks the destination up in its own table (longest prefix wins, and a
   connected network beats a static route of the same length), finds the
   next hop on the LAN that route leaves by, and hands the packet over.
   Nothing is assumed about the way back: a reply, or an ICMP error, is a
   packet of its own and makes its own trip, so a missing return route
   shows up the way it does on the lab VMs, as silence.

   A static route is active only while its next hop sits on one of the
   router's connected networks (FRR would otherwise mark it inactive, and
   so does this). The edge router (the one with an interface on the WAN)
   always does source NAT out of that interface, as the lab's VyOS-1 does,
   so the Internet never needs routes to the exercise's networks; the
   reply comes back to the edge router's WAN address and is translated to
   the inside host there.

   The cloud is the ISP: its gateway address is on the WAN, and past it
   lie two core hops (TAIL) and the Internet hosts in HOSTS. Addresses on
   the Internet that are not in HOSTS swallow pings silently.

   O1: OSPF. A router's OSPF interfaces are those whose address falls in
   one of its network statements (the most specific statement gives the
   area). Two routers on a LAN are neighbours when both have their
   interface there in OSPF, in the same area, on the same subnet, and
   neither is passive on it. Every router floods the networks of its OSPF
   interfaces (passive ones included), and a router told to originate a
   default floods 0.0.0.0/0 as an external route when it has a default
   route of its own, or always. Each router runs SPF over its neighbours, a
   link costing 10 (FRR's reference bandwidth on a 1 Gb/s port), and
   installs for each network it is not connected to the cheapest path's
   first hop. Areas are not joined: a link whose ends are in different
   areas forms no adjacency, which is the lesson. A connected network beats
   a static route beats OSPF for the same prefix (distances 0, 1, 110).

   V1: IPv6. The same code runs on the network's IPv6 face (model's
   effective().v6, family 6), whose addresses are BigInts; every helper here
   takes either kind, telling them apart by type. What differs: no NAT (the
   ISP routes the site's /48 to the edge router, so the cloud looks a site
   address up in its table), a PC's default route is its router's link-local
   address on the PC's own port, a link-local address answers on its LAN as
   the global one does, the Internet's hosts and core hops are their IPv6
   ones (HOSTS' ip6, TAIL6), and 2001:db8::/32 outside the exercise is
   nobody's. DNS still travels over IPv4, as a dual-stack PC's would:
   resolve() with six true answers with the name's AAAA address. goals()
   adds the IPv6 trips when the network has an IPv6 face; an IPv6 only
   network (V2) is that face alone, and its trips are the only ones.

   Public API:
     NS.engine.table(net, devId)        -> routes: { type 'C'|'S'|'O', network, prefix, via,
                                           ifc, active, reason, selected (O1: false when a
                                           closer kind has the same prefix), metric, ext, from }, display order
     NS.engine.ospf(net)                -> { ifs, nbrs, rid } per router: OSPF interfaces, neighbours
                                           ({ dev, ifc, addr, rid, area }) and router IDs
     NS.engine.lookup(net, devId, ip)   -> the route used, or null
     NS.engine.sourceFor(net, devId, ip) -> the address a device sends from, or null
     NS.engine.ping(net, fromId, ip)    -> { status, from, ttl, rtt, fwd, rev, natAt }
         status: 'reply' | 'no-route' | 'local-host-unreach' | 'net-unreach'
                 | 'host-unreach' | 'ttl' | 'timeout'
     (a goal whose far PC has no address has status 'no-address')
     NS.engine.trace(net, fromId, ip)   -> { status, hops: [{ ttl, ip, mark, ok, probe, back }] }
     NS.engine.resolve(net, fromId, name, six) -> { ip } | { error }  (net is the IPv4 face; six asks for AAAA)
     NS.engine.goals(net)               -> [{ from, to, label, ip, ok, status, family }] (family 6 for the
                                           IPv6 trips, which run on net.v6)
     NS.engine.hostName(ip)             -> an Internet host's name, or null
     NS.engine.fmt(ip)                  -> either family's address as text
     NS.engine.HOSTS (each with ip and ip6), NS.engine.TAIL, NS.engine.TAIL6
   A hop, in fwd / rev / probe / back: { from, to, lan, nat, src, dst, ttl }:
   nat is true on the legs that carry a translated address, and src, dst
   and ttl are the packet's header as it crosses that wire (what a sniffer
   on that LAN would see).
   ===================================================================== */
(function (NS) {
  'use strict';

  var net = NS.net, N6 = NS.net6;
  var A = net.parseAddr, A6 = N6.parse;

  var HOSTS = [
    { name: 'dns.google', ip: A('8.8.8.8'), ip6: A6('2001:4860:4860::8888') },
    { name: 'google.com', ip: A('142.250.191.46'), ip6: A6('2607:f8b0:4009:80b::200e'), aliases: ['www.google.com'] },
    { name: 'one.one.one.one', ip: A('1.1.1.1'), ip6: A6('2606:4700:4700::1111') },
    { name: 'dns.quad9.net', ip: A('9.9.9.9'), ip6: A6('2620:fe::fe') }
  ];
  var TAIL = [A('72.14.215.85'), A('108.170.252.129')];
  var TAIL6 = [A6('2001:4860:0:1::2a5c'), A6('2001:4860:0:1::2b31')];
  var DOC6 = A6('2001:db8::');
  var MAX_STEPS = 128;

  function six(ip) { return typeof ip === 'bigint'; }
  function al(ip, prefix) { return six(ip) ? N6.align(ip, prefix) : net.align(ip, prefix); }
  function fmt(ip) { return six(ip) ? N6.format(ip) : net.formatAddr(ip); }
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function tailOf(nw) { return nw.family === 6 ? TAIL6 : TAIL; }

  function hostName(ip) {
    for (var i = 0; i < HOSTS.length; i++) if (HOSTS[i].ip === ip || HOSTS[i].ip6 === ip) return HOSTS[i].name;
    return null;
  }

  function within(ip, network, prefix) { return al(ip, prefix) === network; }

  // A port answers for its link-local address too (V1).
  function ifaceOn(dev, ip) {
    if (ip === null || ip === undefined) return null;
    for (var i = 0; i < dev.ifaces.length; i++) if (dev.ifaces[i].ip === ip || dev.ifaces[i].ll === ip) return dev.ifaces[i];
    return null;
  }

  function hasIp(f) { return f.ip !== null && f.ip !== undefined && f.prefix !== null && f.prefix !== undefined; }

  // An address inside one of the exercise's networks (the block or the WAN).
  function isExercise(nw, ip) {
    if (within(ip, nw.block.network, nw.block.prefix)) return true;
    for (var i = 0; i < nw.lans.length; i++) {
      // A LAN the student has not planned yet (G1) has no number.
      if (nw.lans[i].network === null) continue;
      if (within(ip, nw.lans[i].network, nw.lans[i].prefix)) return true;
    }
    return false;
  }

  function isInternet(nw, ip) {
    if (six(ip)) return !isExercise(nw, ip) && !N6.special(ip) && N6.align(ip, 32) !== DOC6;
    return !isExercise(nw, ip) && !net.inList(ip, net.RESERVED);
  }

  // ---- O1: OSPF ------------------------------------------------------------------
  var OSPF_COST = 10, RANK = { C: 0, S: 1, O: 2 };

  function ospfIfaces(d) {
    var cfg = d.ospf, out = [];
    if (!cfg || !cfg.nets.length) return out;
    d.ifaces.forEach(function (f) {
      if (!hasIp(f)) return;
      var best = null;
      cfg.nets.forEach(function (n) { if (within(f.ip, n.network, n.prefix) && (!best || n.prefix > best.prefix)) best = n; });
      if (best) out.push({ f: f, area: best.area, passive: cfg.passive.indexOf(f.name) >= 0 });
    });
    return out;
  }

  // FRR's choice when none is set: the highest interface address.
  function routerIdOf(d) {
    if (d.ospf && d.ospf.rid !== null && d.ospf.rid !== undefined) return d.ospf.rid;
    var hi = null;
    d.ifaces.forEach(function (f) { if (hasIp(f) && (hi === null || f.ip > hi)) hi = f.ip; });
    return hi;
  }

  function staticDefault(d) {
    return (d.routes || []).some(function (r) {
      if (r.prefix !== 0 || ifaceOn(d, r.via)) return false;
      return d.ifaces.some(function (f) { return hasIp(f) && within(r.via, net.align(f.ip, f.prefix), f.prefix); });
    });
  }

  // Worked out once per effective network: model.effective() builds a new
  // one on every edit, so this never goes stale.
  function ospf(nw) {
    if (nw._ospf) return nw._ospf;
    var st = { ifs: {}, nbrs: {}, rid: {}, routes: {} }, adv = {};
    var routers = nw.devices.filter(function (d) { return d.type === 'router'; });
    routers.forEach(function (d) { st.ifs[d.id] = ospfIfaces(d); st.rid[d.id] = routerIdOf(d); st.nbrs[d.id] = []; st.routes[d.id] = []; });
    routers.forEach(function (a) {
      st.ifs[a.id].forEach(function (x) {
        if (x.passive) return;
        routers.forEach(function (b) {
          if (b === a) return;
          st.ifs[b.id].forEach(function (y) {
            if (y.passive || y.f.lan !== x.f.lan || y.area !== x.area || y.f.prefix !== x.f.prefix) return;
            if (net.align(y.f.ip, y.f.prefix) !== net.align(x.f.ip, x.f.prefix)) return;
            st.nbrs[a.id].push({ dev: b.id, ifc: x.f.name, addr: y.f.ip, rid: st.rid[b.id], area: x.area });
          });
        });
      });
    });
    routers.forEach(function (d) {
      adv[d.id] = st.ifs[d.id].map(function (x) { return { network: net.align(x.f.ip, x.f.prefix), prefix: x.f.prefix, area: x.area }; });
      var o = d.ospf && d.ospf.originate;
      if (o && st.ifs[d.id].length && (o === 'always' || staticDefault(d))) adv[d.id].push({ network: 0, prefix: 0, ext: true });
    });
    routers.forEach(function (src) {
      if (!st.ifs[src.id].length) return;
      var dist = {}, first = {}, done = {};
      dist[src.id] = 0;
      for (;;) {
        var u = null;
        Object.keys(dist).forEach(function (k) { if (!done[k] && (u === null || dist[k] < dist[u] || (dist[k] === dist[u] && k < u))) u = k; });
        if (u === null) break;
        done[u] = true;
        st.nbrs[u].forEach(function (n) {
          var nd = dist[u] + OSPF_COST;
          if (dist[n.dev] === undefined || nd < dist[n.dev]) {
            dist[n.dev] = nd;
            first[n.dev] = u === src.id ? { via: n.addr, ifc: n.ifc } : first[u];
          }
        });
      }
      var best = {};
      Object.keys(dist).forEach(function (x) {
        if (x === src.id) return;
        adv[x].forEach(function (p) {
          // Externals carry their E2 metric (1); the path to the advertiser breaks ties.
          var key = p.network + '/' + p.prefix, metric = p.ext ? 1 : dist[x] + OSPF_COST, tie = p.ext ? dist[x] : 0, cur = best[key];
          if (!cur || metric < cur.metric || (metric === cur.metric && (tie < cur.tie || (tie === cur.tie && first[x].via < cur.via)))) {
            best[key] = { network: p.network, prefix: p.prefix, metric: metric, tie: tie, via: first[x].via, ifc: first[x].ifc,
                          from: st.rid[x], ext: !!p.ext, area: p.area, dist: dist[x] };
          }
        });
      });
      Object.keys(best).forEach(function (k) {
        var r = best[k];
        var mine = src.ifaces.some(function (f) { return hasIp(f) && f.prefix === r.prefix && net.align(f.ip, f.prefix) === r.network; });
        if (!mine) {
          st.routes[src.id].push({ type: 'O', network: r.network, prefix: r.prefix, via: r.via, ifc: r.ifc, active: true, reason: null,
                                   metric: r.metric, ext: r.ext, from: r.from, area: r.area, dist: r.dist });
        }
      });
    });
    nw._ospf = st;
    return st;
  }

  function table(nw, devId) {
    var d = nw.devById[devId], out = [];
    if (!d) return out;
    d.ifaces.forEach(function (f) {
      if (!hasIp(f) || d.type === 'cloud') return;
      out.push({ type: 'C', network: al(f.ip, f.prefix), prefix: f.prefix, via: null,
                 ifc: f.name, active: true, reason: null });
    });
    if (d.type === 'cloud') {
      var w = d.ifaces[0];
      out.push({ type: 'C', network: al(w.ip, w.prefix), prefix: w.prefix, via: null, ifc: w.name, active: true, selected: true });
      // V1: the ISP's route to the site's /48; IPv4 gives the cloud none.
      if (!(d.routes || []).length) return out;
    }
    (d.routes || []).forEach(function (r) {
      var e = { type: 'S', network: r.network, prefix: r.prefix, via: r.via, ifc: null, active: false, reason: null };
      if (ifaceOn(d, r.via)) {
        e.reason = 'the next hop is this router\'s own address';
      } else if (r.ifc && six(r.via) && N6.isLinkLocal(r.via) && ifByName(d, r.ifc)) {
        // V1: a link-local next hop is on the port the route names (a PC's route from a Router Advertisement).
        e.ifc = r.ifc; e.active = true;
      } else {
        for (var i = 0; i < d.ifaces.length; i++) {
          var f = d.ifaces[i];
          if (hasIp(f) && within(r.via, al(f.ip, f.prefix), f.prefix)) { e.ifc = f.name; e.active = true; break; }
        }
        if (!e.active) e.reason = 'the next hop is not on any network this router is connected to';
      }
      out.push(e);
    });
    if (d.type === 'router') ospf(nw).routes[devId].forEach(function (r) { var c = {}; for (var k in r) c[k] = r[k]; out.push(c); });
    out.sort(function (a, b) {
      return cmp(a.network, b.network) || (a.prefix - b.prefix) || (RANK[a.type] - RANK[b.type]);
    });
    // Of the active routes to one prefix, the closest kind is selected.
    out.forEach(function (r, i) {
      r.selected = r.active && !out.some(function (o, j) { return j < i && o.active && o.network === r.network && o.prefix === r.prefix; });
    });
    return out;
  }

  function lookup(nw, devId, ip) {
    var best = null;
    table(nw, devId).forEach(function (r) {
      if (!r.selected || !within(ip, r.network, r.prefix)) return;
      if (!best || r.prefix > best.prefix) best = r;
    });
    return best;
  }

  function ifByName(dev, name) {
    for (var i = 0; i < dev.ifaces.length; i++) if (dev.ifaces[i].name === name) return dev.ifaces[i];
    return null;
  }

  function sourceFor(nw, devId, ip) {
    var d = nw.devById[devId];
    var own = ifaceOn(d, ip);
    if (own) return own.ip;
    var r = lookup(nw, devId, ip);
    if (!r) return null;
    var f = ifByName(d, r.ifc);
    return f ? f.ip : null;
  }

  // Who answers for `ip` on LAN `lanId`.
  function ownerOn(nw, lanId, ip) {
    for (var i = 0; i < nw.devices.length; i++) {
      var d = nw.devices[i];
      for (var j = 0; j < d.ifaces.length; j++) {
        var f = d.ifaces[j];
        if (f.lan === lanId && (f.ip === ip || f.ll === ip)) return d.id;
      }
    }
    return null;
  }

  // The address a device answers from on the LAN a packet arrived by.
  function addrOnLan(nw, devId, lanId) {
    var d = nw.devById[devId];
    for (var i = 0; i < d.ifaces.length; i++) if (d.ifaces[i].lan === lanId && hasIp(d.ifaces[i])) return d.ifaces[i].ip;
    return d.ifaces.length && hasIp(d.ifaces[0]) ? d.ifaces[0].ip : null;
  }

  /* One packet's trip. Returns { hops, end, src, dst, natAt, natInside, ttlLeft }:
     end.kind 'delivered' (end.at owns dst), 'internet' (a host in HOSTS
     answered, end.tail is how many TAIL hops it crossed), 'lost' (the
     Internet has no such host, or no route to an exercise network),
     'no-route' / 'local-host-unreach' (the sender could not send at all),
     'net-unreach' / 'host-unreach' / 'ttl' (end.at drops it and would
     answer; end.tail >= 0 when a TAIL hop's TTL ran out).
     natIn translates a reply back: { at, wan, inside }. */
  function walk(nw, startId, src, dst, ttl, natIn) {
    var hops = [], cur = startId, first = true, natAt = null, natInside = null, lastLan = null;
    var translated = !!natIn;
    for (var step = 0; step < MAX_STEPS; step++) {
      var d = nw.devById[cur];
      if (ifaceOn(d, dst)) {
        if (natIn && cur === natIn.at && dst === natIn.wan) {
          dst = natIn.inside; natIn = null; translated = false;
        } else {
          return { hops: hops, end: { at: cur, kind: 'delivered', lan: lastLan }, src: src, dst: dst,
                   natAt: natAt, natInside: natInside, ttlLeft: ttl };
        }
      }
      // Past the ISP lies the Internet, unless the ISP has a route for dst (V1: the site's /48).
      if (d.type === 'cloud' && !lookup(nw, cur, dst)) {
        var TL = tailOf(nw);
        if (!first) { ttl--; if (ttl <= 0) return { hops: hops, end: { at: cur, kind: 'ttl', lan: lastLan, tail: -1 }, src: src, dst: dst, natAt: natAt, natInside: natInside, ttlLeft: 0 }; }
        if (!isInternet(nw, dst)) return { hops: hops, end: { at: cur, kind: 'lost', lan: lastLan }, src: src, dst: dst, natAt: natAt, natInside: natInside, ttlLeft: ttl };
        for (var t = 0; t < TL.length; t++) {
          ttl--;
          if (ttl <= 0) return { hops: hops, end: { at: cur, kind: 'ttl', lan: lastLan, tail: t }, src: src, dst: dst, natAt: natAt, natInside: natInside, ttlLeft: 0 };
        }
        if (hostName(dst) === null) return { hops: hops, end: { at: cur, kind: 'lost', lan: lastLan }, src: src, dst: dst, natAt: natAt, natInside: natInside, ttlLeft: ttl };
        return { hops: hops, end: { at: cur, kind: 'internet', lan: lastLan, tail: TL.length }, src: src, dst: dst,
                 natAt: natAt, natInside: natInside, ttlLeft: ttl };
      }
      var r = lookup(nw, cur, dst);
      if (!r) {
        return { hops: hops, end: { at: cur, kind: first ? 'no-route' : 'net-unreach', lan: lastLan }, src: src, dst: dst,
                 natAt: natAt, natInside: natInside, ttlLeft: ttl };
      }
      var out = ifByName(d, r.ifc);
      var nh = r.via !== null ? r.via : dst;
      var next = ownerOn(nw, out.lan, nh);
      if (!next) {
        return { hops: hops, end: { at: cur, kind: first ? 'local-host-unreach' : 'host-unreach', lan: lastLan }, src: src, dst: dst,
                 natAt: natAt, natInside: natInside, ttlLeft: ttl };
      }
      if (!first) {
        ttl--;
        if (ttl <= 0) return { hops: hops, end: { at: cur, kind: 'ttl', lan: lastLan, tail: -1 }, src: src, dst: dst, natAt: natAt, natInside: natInside, ttlLeft: 0 };
      }
      if (d.edge && out.role === 'wan' && src !== out.ip && natAt === null && !natIn && nw.family !== 6) {
        natInside = src; src = out.ip; natAt = cur; translated = true;
      }
      hops.push({ from: cur, to: next, lan: out.lan, nat: translated, src: src, dst: dst, ttl: ttl });
      lastLan = out.lan;
      cur = next;
      first = false;
    }
    return { hops: hops, end: { at: cur, kind: 'ttl', lan: lastLan, tail: -1 }, src: src, dst: dst, natAt: natAt, natInside: natInside, ttlLeft: 0 };
  }

  function natBack(fw) {
    return fw.natAt ? { at: fw.natAt, wan: fw.src, inside: fw.natInside } : null;
  }

  // The address an ICMP error or a TTL expiry comes from.
  function reporter(nw, end) {
    var TL = tailOf(nw);
    if (end.tail >= 0 && end.tail < TL.length) return TL[end.tail];
    return addrOnLan(nw, end.at, end.lan);
  }

  function rttFor(hopsOut, hopsBack, internet) {
    var n = hopsOut + hopsBack;
    var base = 0.25 + n * (0.18 + Math.random() * 0.12);
    if (internet) base += 10 + Math.random() * 4;
    return Math.round(base * 1000) / 1000;
  }

  function ping(nw, fromId, dst) {
    var r = pingRaw(nw, fromId, dst);
    r.origin = fromId;
    return r;
  }

  function pingRaw(nw, fromId, dst) {
    var src = sourceFor(nw, fromId, dst);
    if (src === null) {
      var lr = lookup(nw, fromId, dst);
      return { status: lr ? 'local-host-unreach' : 'no-route', from: null, fwd: [], rev: [] };
    }
    var fw = walk(nw, fromId, src, dst, 64, null);
    var k = fw.end.kind;
    if (k === 'no-route' || k === 'local-host-unreach') {
      return { status: k, from: k === 'local-host-unreach' ? src : null, fwd: [], rev: [] };
    }
    if (k === 'delivered' || k === 'internet') {
      var responder = fw.end.at;
      var initTtl = k === 'internet' ? 120 : 64;
      var back = walk(nw, responder, dst, fw.src, initTtl, natBack(fw));
      var ok = back.end.kind === 'delivered' && back.end.at === fromId && back.dst === src;
      return { status: ok ? 'reply' : 'timeout', from: dst, ttl: ok ? back.ttlLeft : null,
               rtt: rttFor(fw.hops.length, back.hops.length, k === 'internet'),
               fwd: fw.hops, rev: back.hops, natAt: fw.natAt, endAt: fw.end.at, internet: k === 'internet',
               lostAt: ok ? null : back.end.at };
    }
    if (k === 'lost') {
      return { status: 'timeout', from: null, fwd: fw.hops, rev: [], natAt: fw.natAt, endAt: fw.end.at, lostAt: fw.end.at };
    }
    // net-unreach, host-unreach, ttl: an ICMP error that has to find its way back
    var rep = reporter(nw, fw.end);
    var eb = walk(nw, fw.end.at, rep, fw.src, 64, natBack(fw));
    var back2 = eb.end.kind === 'delivered' && eb.end.at === fromId;
    return { status: back2 ? k : 'timeout', from: rep, fwd: fw.hops, rev: eb.hops, natAt: fw.natAt,
             endAt: fw.end.at, errorAt: fw.end.at, lostAt: back2 ? null : eb.end.at,
             rtt: rttFor(fw.hops.length, eb.hops.length, false) };
  }

  function trace(nw, fromId, dst) {
    var src = sourceFor(nw, fromId, dst);
    if (src === null) return { status: lookup(nw, fromId, dst) ? 'local-host-unreach' : 'no-route', hops: [] };
    var out = [], silent = 0;
    for (var ttl = 1; ttl <= 30; ttl++) {
      var p = walk(nw, fromId, src, dst, ttl, null);
      var k = p.end.kind, line = { ttl: ttl, ip: null, mark: '', ok: false, probe: p.hops, back: [], at: p.end.at, internet: false,
                                   final: k === 'delivered' || k === 'internet', cloud: p.end.at === 'NET' && (k === 'internet' || k === 'lost' || (k === 'ttl' && p.end.tail >= 0)) };
      if (k === 'no-route' || k === 'local-host-unreach') return { status: k, hops: out };
      var answerFrom = null, answerAt = p.end.at, done = false;
      if (k === 'ttl') { answerFrom = reporter(nw, p.end); }
      else if (k === 'delivered' || k === 'internet') { answerFrom = dst; done = true; line.internet = k === 'internet'; }
      else if (k === 'net-unreach') { answerFrom = reporter(nw, p.end); line.mark = '!N'; done = true; }
      else if (k === 'host-unreach') { answerFrom = reporter(nw, p.end); line.mark = '!H'; done = true; }
      if (answerFrom !== null) {
        var b = walk(nw, answerAt, answerFrom, p.src, 64, natBack(p));
        line.back = b.hops;
        if (b.end.kind === 'delivered' && b.end.at === fromId) {
          line.ip = answerFrom; line.ok = true;
          // Past the ISP's gateway the times jump to Internet distances.
          var far = k === 'internet' || (k === 'ttl' && p.end.tail >= 0);
          line.rtt = [rttFor(p.hops.length, b.hops.length, far), rttFor(p.hops.length, b.hops.length, far),
                      rttFor(p.hops.length, b.hops.length, far)];
        }
      }
      out.push(line);
      if (line.ok) silent = 0; else silent++;
      if (done && line.ok) return { status: 'done', hops: out };
      if (done && !line.ok) return { status: 'silent', hops: out };
      if (silent >= 3) return { status: 'silent', hops: out };
    }
    return { status: 'max', hops: out };
  }

  function resolve(nw, fromId, name, v6) {
    var s = String(name || '').trim().toLowerCase();
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(s)) {
      if (v6) return { error: 'family' };
      try { return { ip: A(s) }; } catch (e) { return { error: 'bad' }; }
    }
    if (s.indexOf(':') >= 0 && /^[0-9a-f:]+$/.test(s)) {
      if (!v6) return { error: 'family' };
      try { return { ip: A6(s) }; } catch (e) { return { error: 'bad' }; }
    }
    var d = nw.devById[fromId];
    var dns = d && d.dns;
    if (dns === null || dns === undefined) return { error: 'nodns' };
    if (ping(nw, fromId, dns).status !== 'reply') return { error: 'unreachable', dns: dns };
    for (var i = 0; i < HOSTS.length; i++) {
      var h = HOSTS[i];
      if (h.name === s || (h.aliases && h.aliases.indexOf(s) >= 0)) return { ip: v6 ? h.ip6 : h.ip, name: h.name, dns: dns };
    }
    return { error: 'unknown', dns: dns };
  }

  // Everything a working network has to do: every PC reaches every other
  // PC, and every PC reaches 8.8.8.8 on the Internet; V1: the same again over
  // IPv6, to 2001:4860:4860::8888, when the network has an IPv6 face.
  function goals(nw) {
    if (nw.family === 6) return trips(nw, 6, '');
    var out = trips(nw, 4, '');
    return nw.v6 ? out.concat(trips(nw.v6, 6, ' (IPv6)')) : out;
  }

  function trips(nw, family, tag) {
    var pcs = nw.devices.filter(function (d) { return d.type === 'client'; });
    var out = [];
    for (var i = 0; i < pcs.length; i++) {
      for (var j = i + 1; j < pcs.length; j++) {
        var ip = pcs[j].ifaces[0].ip;
        // A PC with no lease cannot be reached, whatever the routes say.
        var st = ip === null ? 'no-address' : ping(nw, pcs[i].id, ip).status;
        out.push({ from: pcs[i].id, to: pcs[j].id, label: pcs[i].name + ' to ' + pcs[j].name + tag, ip: ip, ok: st === 'reply', status: st, family: family });
      }
    }
    pcs.forEach(function (p) {
      var g = family === 6 ? HOSTS[0].ip6 : HOSTS[0].ip;
      var r = ping(nw, p.id, g);
      out.push({ from: p.id, to: 'NET', label: p.name + ' to ' + fmt(g), ip: g, ok: r.status === 'reply', status: r.status, family: family });
    });
    return out;
  }

  NS.engine = {
    ospf: ospf,
    table: table, lookup: lookup, sourceFor: sourceFor, ping: ping, trace: trace, resolve: resolve,
    goals: goals, hostName: hostName, addrOnLan: addrOnLan, isInternet: isInternet, fmt: fmt,
    HOSTS: HOSTS, TAIL: TAIL, TAIL6: TAIL6
  };
})(window.FlightPath = window.FlightPath || {});
