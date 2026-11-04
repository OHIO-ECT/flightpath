/* =====================================================================
   gen: a decoded FP1 code in, the network's starting point out. Pure and
   deterministic: the same code always builds the same network, which is
   what lets a faculty member hand a class one code.

   Addressing follows the ITS 2300 exercises:
   - The LANs are carved from one parent block, largest first, so the
     block reads as a Visual Subnet Calculator division (the IP Grid).
     Sometimes the block is one size bigger than it has to be, and the
     spare half shows in the grid as unused, as it does on the handouts.
   - The WAN is the ISP's network, separate from the block and always
     public; the ISP's gateway is its last usable address and the edge
     router gets a low one, as if by DHCP from the ISP.
   - A LAN's gateway is its last usable address (A1), a router reached
     through it takes the first usable (B), and a PC gets an address from
     the router's DHCP pool, between the two (C).
   - Every router starts with its default route (its gateway) pointing
     up the tree. The routes to the networks below it are the student's
     job; solution() writes them, for the tests and the answer key.

   Each pass draws only from its own rng stream (rng.STREAM), in a fixed
   order, so a later pass can change without moving earlier numbers.

   G1: every LAN also carries its need, the usable addresses it must have
   (the gateway counts). A PC LAN's need is one its own prefix holds and
   the next prefix down does not, so the generated grid is the tightest
   plan; an interconnect needs 2, its two routers. Basic levels never show
   it; a grid network (codes.OPT_GRID) gives the student the block and the
   needs, and the student's grid replaces the generated one.

   A2: in a ring or a mesh, a LAN that closes a loop has a cross link
   ('link') where a router below would have its uplink. It is addressed as
   that router would be (first usable), and no default route uses it.
   solution() then routes by the shortest paths instead of down the tree.

   A1: a scenario from the builder can put more than one router below a
   gateway on a LAN, or more than one PC on it. The roles' rules give them
   all the same address, so unclash() then moves each later one to the
   next free address, routers first; it draws nothing, so a network where
   nothing clashes (every level and exercise before A1) is unchanged.

   V1: a code with the IPv6 bit (codes.OPT_V6) gets IPv6 beside IPv4, from a
   stream of its own (rng.STREAM.v6), so the IPv4 draws are untouched. The
   bit is part of the seed (codes.seedFor), so as with Grid and OSPF the
   IPv6 code has IPv4 numbers of its own. The site is a /48 from
   2001:db8::/32, the documentation range; each LAN is a /64 numbered as the
   LAN is (LAN3 is 2001:db8:site:3::/64), and the WAN is the ISP's own /64
   (2001:db8:ffff:n::/64, the ISP ::1 and the edge router ::2). A LAN's
   gateway router is ::1 and the routers below it ::2 up; every port has a
   MAC (gen.mac), a link-local address (fe80:: and its EUI-64) and, on a PC,
   a SLAAC address (the LAN's /64 and the same EUI-64). Default routes climb
   the tree as IPv4's do, and the ISP routes the site's /48 to the edge
   router: there is no NAT66, so the edge router needs routes down for the
   replies. Fields: lan.network6, lan.prefix6, iface.ip6, iface.ll,
   iface.mac, device.routes6, base.block6. project6() gives the network's
   IPv6 face in IPv4's field names, which solution() reads unchanged.

   S3: a handout exercise (a decoded FPX code, kind 'fixed') is built from
   the template's printed networks instead of the seed. Its routers take the
   same roles' addresses on those networks, a PC the tenth address of its
   LAN (where a DHCP pool would start), and its block is the smallest one
   holding every inside LAN (the engine's test of inside versus Internet).

   Public API:
     NS.gen.build(info, def)   -> base network (see the shape below); def, when
                                  given, is the template to build instead of the
                                  level's or the exercise's (the Scenario Builder's draft)
     NS.gen.solution(base)     -> { R1: [{ network, prefix, via }], ... }, the
                                  plain answer: one route per LAN below each router
     NS.gen.DNS                -> the DNS server every device is given (8.8.8.8)
     NS.gen.mac(devId, ifname) -> a port's MAC (52:54:00 and a hash), the one ip a prints and
                                  a SLAAC address's EUI-64 is made from
     NS.gen.project6(base)     -> V1: the network's IPv6 face (ip, network, prefix, routes are
                                  the IPv6 ones, family 6), for solution() and the tests
   Base network:
     { code, level, opts, fixed (the exercise number, or absent), def, block: { network, prefix }, private,
       lans: [{ id, kind, color, box, info, title, network, prefix, need }],
       devices: [{ id, type, name, x, y, color, edge, dns,
                   ifaces: [{ name, lan, role, ip, prefix }],
                   routes: [{ network, prefix, via }] }] }
   ===================================================================== */
(function (NS) {
  'use strict';

  var net = NS.net;
  var DNS = net.parseAddr('8.8.8.8');

  function blk(a, p) { return { network: net.parseAddr(a), prefix: p }; }

  // Kept clear of every generated network: Ohio University's own space and
  // the Internet hosts a student pings, so an exercise never shadows them.
  var AVOID = [
    blk('132.235.0.0', 16),
    blk('8.8.8.0', 24), blk('8.8.4.0', 24), blk('1.1.1.0', 24), blk('9.9.9.0', 24),
    blk('142.250.0.0', 15), blk('72.14.192.0', 18), blk('108.170.192.0', 18)
  ];

  function overlaps(a, b) {
    var p = Math.min(a.prefix, b.prefix);
    return net.align(a.network, p) === net.align(b.network, p);
  }

  function clear(b, others) {
    for (var i = 0; i < others.length; i++) if (overlaps(b, others[i])) return false;
    return true;
  }

  function publicBlock(r, prefix, avoid) {
    for (var t = 0; t < 500; t++) {
      var a = r.int(1, 223);
      var addr = ((a * 256 + r.int(0, 255)) * 256 + r.int(0, 255)) * 256 + r.int(0, 255);
      var b = { network: net.align(addr >>> 0, prefix), prefix: prefix };
      if (net.inList(b.network, net.RESERVED)) continue;
      if (!clear(b, AVOID) || !clear(b, avoid)) continue;
      return b;
    }
    throw new Error('gen: no public block found');
  }

  function privateBlock(r, prefix) {
    var space = r.pick(net.PRIVATE);
    var room = net.totalCount(space.prefix);
    var addr = space.network + Math.floor(r() * room);
    return { network: net.align(addr >>> 0, prefix), prefix: prefix };
  }

  function lanById(def, id) {
    for (var i = 0; i < def.lans.length; i++) if (def.lans[i].id === id) return def.lans[i];
    return null;
  }

  // Default routes: each router's uplink LAN's gateway (or the ISP's).
  function addDefaults(devices) {
    devices.forEach(function (d) {
      if (d.type !== 'router') return;
      d.ifaces.forEach(function (f) {
        if (f.role === 'wan') d.edge = true;
        if (f.role !== 'wan' && f.role !== 'peer') return;
        var up = null;
        devices.forEach(function (o) {
          o.ifaces.forEach(function (g) {
            if (g.lan === f.lan && (g.role === 'gw' || g.role === 'isp')) up = g.ip;
          });
        });
        if (up !== null) d.routes.push({ network: 0, prefix: 0, via: up });
      });
    });
  }

  // A1: the second router below a gateway on a LAN, or the second PC,
  // steps to the next address nobody on that LAN has.
  function unclash(devices, lans) {
    var range = {};
    lans.forEach(function (l) { if (l.network !== null) range[l.id] = net.range({ network: l.network, prefix: l.prefix }); });
    var used = {};
    function free(lan, ip) {
      var rg = range[lan], u = used[lan] || (used[lan] = {});
      if (!rg || !(ip in u)) { u[ip] = true; return ip; }
      for (var k = 1; k <= rg.usable; k++) {
        var c = rg.usableFirst + ((ip - rg.usableFirst + k) % rg.usable + rg.usable) % rg.usable;
        if (!(c in u)) { u[c] = true; return c; }
      }
      return ip;
    }
    [['isp', 'wan', 'gw'], ['peer', 'link'], ['dhcp']].forEach(function (roles) {
      devices.forEach(function (d) {
        d.ifaces.forEach(function (f) { if (roles.indexOf(f.role) >= 0 && f.ip !== null) f.ip = free(f.lan, f.ip); });
      });
    });
  }

  // G1: an interconnect needs an address for each router on it.
  function routersOn(def, lanId) {
    var n = 0;
    def.devices.forEach(function (d) { if (d.type === 'router') d.ifaces.forEach(function (f) { if (f.lan === lanId) n++; }); });
    return n;
  }

  function devicesFrom(def, addrFor, prefixOf) {
    return def.devices.map(function (d) {
      return {
        id: d.id, type: d.type, name: d.name, x: d.x, y: d.y, color: d.color || null, icon: d.icon || null, nameAt: d.nameAt || null,
        namePos: d.namePos || null, fontFamily: d.fontFamily || null, fontSize: d.fontSize || null,
        edge: false, dns: DNS,
        ifaces: d.ifaces.map(function (f) {
          return { name: f.name, lan: f.lan, role: f.role, labelDy: f.labelDy || null, labelAt: f.labelAt || null,
                   ip: addrFor(f.role, f.lan), prefix: prefixOf(f.lan) };
        }),
        routes: []
      };
    });
  }

  function buildFixed(info, given) {
    var def = given || NS.levels.exercise(info.scenario);
    if (!def) throw new Error('gen: no exercise ' + info.scenario);
    var assigned = {};
    Object.keys(def.fixed).forEach(function (id) {
      var b = net.parseCidr(def.fixed[id]);
      assigned[id] = { network: b.network, prefix: b.prefix };
    });
    var wr = net.range(assigned.WAN);
    var isp = def.isp ? net.parseAddr(def.isp) : wr.usableLast;
    var edge = def.edge ? net.parseAddr(def.edge) : wr.usableFirst;
    var inside = Object.keys(assigned).filter(function (id) { return id !== 'WAN'; }).map(function (id) { return assigned[id]; });
    var p = Math.min.apply(null, inside.map(function (b) { return b.prefix; }));
    while (p > 0 && !inside.every(function (b) { return net.align(b.network, p) === net.align(inside[0].network, p); })) p--;
    var block = { network: net.align(inside[0].network, p), prefix: p };
    var lans = def.lans.map(function (l) {
      var a = assigned[l.id];
      return { id: l.id, kind: l.kind, color: l.color, box: l.box.slice(), info: l.info.slice(),
               title: l.title || null, nameLeft: !!l.nameLeft, nameBottom: !!l.nameBottom, nameAt: l.nameAt || null,
               namePos: l.namePos || null, fontFamily: l.fontFamily || null, fontSize: l.fontSize || null,
               infoLines: l.infoLines || null, infoFont: l.infoFont || null, infoSize: l.infoSize || null,
               infoBold: !!l.infoBold, infoItalic: !!l.infoItalic, infoAlign: l.infoAlign || null,
               network: a.network, prefix: a.prefix, need: null };
    });
    var devices = devicesFrom(def, function (role, lanId) {
      var rg = net.range(assigned[lanId]);
      if (role === 'isp') return isp;
      if (role === 'wan') return edge;
      if (role === 'gw') return rg.usableLast;
      if (role === 'peer' || role === 'link') return rg.usableFirst;
      return rg.usable > 20 ? rg.usableFirst + 9 : rg.usableFirst;
    }, function (lanId) { return assigned[lanId].prefix; });
    unclash(devices, lans);
    addDefaults(devices);
    return {
      code: info.code || NS.codes.exerciseCode(def.n), level: null, opts: 0, fixed: def.n, def: def,
      block: block, private: net.inList(block.network, net.PRIVATE), lans: lans, devices: devices
    };
  }

  function build(info, given) {
    if (info.kind === 'fixed') return buildFixed(info, given);
    var def = given || NS.levels.get(info.level);
    if (!def) throw new Error('gen: no level ' + info.level);
    var seed = NS.codes.seedFor(info);
    var S = NS.rng.STREAM;
    var rBlock = NS.rng.derive(seed, S.block);
    var rSizes = NS.rng.derive(seed, S.sizes);
    var rWan = NS.rng.derive(seed, S.wan);
    var rHosts = NS.rng.derive(seed, S.hosts);
    var rNeeds = NS.rng.derive(seed, S.needs);
    // G2: a generated level grows its drawing first, from a stream of its own.
    if (def.generated) def = NS.levels.shape(def, NS.rng.derive(seed, S.shape));

    // Sizes first, so the block can be sized to fit them.
    var inner = [], need = 0;
    def.lans.forEach(function (l, idx) {
      if (l.kind === 'wan') return;
      var p = rSizes.pick(l.sizes);
      inner.push({ def: l, prefix: p, order: idx });
      need += net.totalCount(p);
    });
    var blockPrefix = 32 - Math.ceil(Math.log(need) / Math.LN2);
    if (rSizes.chance(0.35) && blockPrefix > 16) blockPrefix -= 1;

    var isPrivate = rBlock.chance(0.5);
    var block = isPrivate ? privateBlock(rBlock, blockPrefix) : publicBlock(rBlock, blockPrefix, []);

    // Largest first keeps every LAN on its own boundary inside the block.
    inner.sort(function (a, b) { return a.prefix - b.prefix || a.order - b.order; });
    var cursor = block.network, assigned = {};
    inner.forEach(function (x) {
      assigned[x.def.id] = { network: cursor >>> 0, prefix: x.prefix };
      cursor += net.totalCount(x.prefix);
    });

    var wanDef = lanById(def, 'WAN');
    var wan = publicBlock(rWan, rWan.pick(def.wan), [block]);
    var wr = net.range(wan);
    var edgeIp = wr.usable >= 6 ? wr.usableFirst + rWan.int(1, Math.min(10, wr.usable - 4)) : wr.usableFirst;
    assigned.WAN = wan;

    var lans = def.lans.map(function (l) {
      var a = assigned[l.id], need = null;
      if (l.kind === 'transit') need = Math.max(2, routersOn(def, l.id));
      else if (l.kind === 'lan') need = rNeeds.int(net.usableCount(a.prefix + 1) + 1, net.usableCount(a.prefix));
      return { id: l.id, kind: l.kind, color: l.color, box: l.box.slice(), info: l.info.slice(),
               title: l.title || null, nameLeft: !!l.nameLeft, nameBottom: !!l.nameBottom, nameAt: l.nameAt || null,
               namePos: l.namePos || null, fontFamily: l.fontFamily || null, fontSize: l.fontSize || null,
               infoLines: l.infoLines || null, infoFont: l.infoFont || null, infoSize: l.infoSize || null,
               infoBold: !!l.infoBold, infoItalic: !!l.infoItalic, infoAlign: l.infoAlign || null,
               network: a.network, prefix: a.prefix, need: need };
    });

    function addrFor(role, lanId) {
      var b = assigned[lanId], rg = net.range(b);
      if (role === 'isp') return wr.usableLast;
      if (role === 'wan') return edgeIp;
      if (role === 'gw') return rg.usableLast;
      if (role === 'peer' || role === 'link') return rg.usableFirst;
      // dhcp: inside the pool, clear of the gateway at the top
      if (rg.usable > 20) return rg.usableFirst + rHosts.int(9, Math.min(49, rg.usable - 3));
      return rg.usableFirst;
    }

    var devices = devicesFrom(def, addrFor, function (lanId) { return assigned[lanId].prefix; });
    unclash(devices, lans);
    addDefaults(devices);

    var out = {
      code: info.code || NS.codes.encode(info), level: info.level, opts: info.opts || 0, def: def,
      block: block, private: isPrivate, lans: lans, devices: devices
    };
    if ((info.opts || 0) & NS.codes.OPT_V6) addV6(out, NS.rng.derive(seed, S.v6));
    return out;
  }

  // ---- V1: IPv6 -------------------------------------------------------------------
  function hex(n) { return n.toString(16); }

  function mac(devId, ifname) {
    var h = NS.rng.fnv1a(devId + '/' + ifname);
    var b = [(h >>> 16) & 255, (h >>> 8) & 255, h & 255].map(function (x) { return (x < 16 ? '0' : '') + x.toString(16); });
    return '52:54:00:' + b.join(':');
  }

  function addV6(b, r) {
    var N6 = NS.net6, site = r.int(0x100, 0xfeff), isp = r.int(0x1000, 0xfffe);
    var block6 = N6.parse('2001:db8:' + hex(site) + '::'), used = {}, next = 1, k = {};
    b.block6 = { network: block6, prefix: 48 };
    b.lans.forEach(function (l) { var m = /^LAN(\d+)$/.exec(l.id); if (m && +m[1] >= 1 && +m[1] <= 0xffff) used[+m[1]] = true; });
    b.lans.forEach(function (l) {
      l.prefix6 = 64;
      if (l.kind === 'wan') { l.network6 = N6.parse('2001:db8:ffff:' + hex(isp) + '::'); return; }
      var m = /^LAN(\d+)$/.exec(l.id), n = m && +m[1] >= 1 && +m[1] <= 0xffff ? +m[1] : null;
      if (n === null) { while (used[next]) next++; n = next; used[n] = true; }
      l.network6 = block6 | (BigInt(n) << BigInt(64));
    });
    var lan = {};
    b.lans.forEach(function (l) { lan[l.id] = l; });
    b.devices.forEach(function (d) {
      d.routes6 = [];
      d.ifaces.forEach(function (f) {
        var m = mac(d.id, f.name), net6 = lan[f.lan].network6, iid = N6.eui64(m);
        f.mac = m;
        f.ll = N6.join(N6.LINK_LOCAL, iid);
        if (f.role === 'gw' || f.role === 'isp') f.ip6 = net6 | BigInt(1);
        else if (f.role === 'wan') f.ip6 = net6 | BigInt(2);
        else if (f.role === 'peer' || f.role === 'link') { k[f.lan] = (k[f.lan] || 0) + 1; f.ip6 = net6 | BigInt(1 + k[f.lan]); }
        else f.ip6 = N6.join(net6, iid);
        f.prefix6 = 64;
      });
    });
    // Default routes up the tree, as addDefaults does for IPv4.
    b.devices.forEach(function (d) {
      if (d.type !== 'router') return;
      d.ifaces.forEach(function (f) {
        if (f.role !== 'wan' && f.role !== 'peer') return;
        b.devices.forEach(function (o) {
          o.ifaces.forEach(function (g) {
            if (g.lan === f.lan && (g.role === 'gw' || g.role === 'isp')) d.routes6.push({ network: BigInt(0), prefix: 0, via: g.ip6 });
          });
        });
      });
    });
    // The ISP routes the site to the edge router.
    var edge = null;
    b.devices.forEach(function (d) { d.ifaces.forEach(function (f) { if (f.role === 'wan') edge = f.ip6; }); });
    b.devices.forEach(function (d) { if (d.type === 'cloud' && edge !== null) d.routes6.push({ network: block6, prefix: 48, via: edge }); });
  }

  function project6(b) {
    return {
      code: b.code, level: b.level, opts: b.opts, family: 6, def: b.def, block: b.block6,
      lans: b.lans.map(function (l) {
        var o = {};
        for (var key in l) o[key] = l[key];
        o.network = l.network6; o.prefix = l.prefix6;
        return o;
      }),
      devices: b.devices.map(function (d) {
        var o = {};
        for (var key in d) o[key] = d[key];
        o.routes = d.routes6 || [];
        o.ifaces = d.ifaces.map(function (f) {
          var g = {};
          for (var kk in f) g[kk] = f[kk];
          g.ip = f.ip6; g.prefix = f.prefix6;
          return g;
        });
        return o;
      })
    };
  }

  // The plain answer, one route per LAN: a router needs a route to each
  // LAN below it (in the subtree of each router it is the gateway for),
  // via that router's address on their shared LAN. Everything above it is
  // covered by its default route. Summarized answers work too; this is
  // just the one the answer sheets list first.
  function solution(base) {
    var loops = base.devices.some(function (d) { return d.ifaces.some(function (f) { return f.role === 'link'; }); });
    if (loops) return shortest(base);
    var byId = {};
    base.devices.forEach(function (d) { byId[d.id] = d; });

    function downstream(r) {
      var out = [];
      r.ifaces.forEach(function (f) {
        if (f.role !== 'gw') return;
        base.devices.forEach(function (o) {
          if (o.type !== 'router' || o.id === r.id) return;
          o.ifaces.forEach(function (g) {
            if (g.lan === f.lan && g.role === 'peer') out.push({ router: o, via: g.ip });
          });
        });
      });
      return out;
    }

    function subtreeLans(r) {
      var lans = [];
      r.ifaces.forEach(function (f) { if (f.role === 'gw') lans.push(f.lan); });
      downstream(r).forEach(function (c) { lans = lans.concat(subtreeLans(c.router)); });
      return lans;
    }

    var lanOf = {};
    base.lans.forEach(function (l) { lanOf[l.id] = l; });
    var sol = {};
    base.devices.forEach(function (r) {
      if (r.type !== 'router') return;
      var routes = [];
      downstream(r).forEach(function (c) {
        subtreeLans(c.router).forEach(function (lid) {
          routes.push({ network: lanOf[lid].network, prefix: lanOf[lid].prefix, via: c.via });
        });
      });
      sol[r.id] = routes;
    });
    return sol;
  }

  // A2: with a loop, each router routes every LAN it is not on along a
  // shortest path (counted in routers), and leaves out a route its default
  // already covers, one whose next hop is the router above it on its
  // uplink. A tie goes to the router above, then to device order, so every
  // hop is a step nearer and nothing loops.
  function shortest(base) {
    var routers = base.devices.filter(function (d) { return d.type === 'router'; });
    var onLan = {};
    routers.forEach(function (r) { r.ifaces.forEach(function (f) { (onLan[f.lan] = onLan[f.lan] || []).push({ r: r, f: f }); }); });
    function nbrs(r) {
      var out = [];
      r.ifaces.forEach(function (f) {
        if (f.role === 'wan') return;
        onLan[f.lan].forEach(function (m) { if (m.r !== r && m.f.ip !== null) out.push({ id: m.r.id, lan: f.lan, via: m.f.ip }); });
      });
      return out;
    }
    var hops = {};
    routers.forEach(function (r) {
      var d = {}, q = [r];
      d[r.id] = 0;
      while (q.length) {
        var c = q.shift();
        nbrs(c).forEach(function (n) {
          if (n.id in d) return;
          d[n.id] = d[c.id] + 1;
          q.push(routers.filter(function (x) { return x.id === n.id; })[0]);
        });
      }
      hops[r.id] = d;
    });
    function toLan(from, lanId) {
      var best = Infinity;
      onLan[lanId].forEach(function (m) { if (m.r.id in hops[from] && hops[from][m.r.id] < best) best = hops[from][m.r.id]; });
      return best;
    }
    var sol = {};
    routers.forEach(function (r) {
      var mine = {}, up = null, routes = [];
      r.ifaces.forEach(function (f) {
        mine[f.lan] = true;
        if (f.role !== 'peer') return;
        onLan[f.lan].forEach(function (m) { if (m.f.role === 'gw') up = { id: m.r.id, lan: f.lan }; });
      });
      base.lans.forEach(function (l) {
        if (l.kind === 'wan' || mine[l.id] || !onLan[l.id] || l.network === null) return;
        var best = toLan(r.id, l.id);
        if (best === Infinity) return;
        var steps = nbrs(r).filter(function (n) { return toLan(n.id, l.id) === best - 1; });
        if (!steps.length) return;
        var pick = (up && steps.filter(function (n) { return n.id === up.id && n.lan === up.lan; })[0]) || steps[0];
        if (up && pick.id === up.id && pick.lan === up.lan) return;
        routes.push({ network: l.network, prefix: l.prefix, via: pick.via });
      });
      sol[r.id] = routes;
    });
    return sol;
  }

  NS.gen = { build: build, solution: solution, project6: project6, mac: mac, DNS: DNS };
})(window.FlightPath = window.FlightPath || {});
