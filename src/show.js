/* =====================================================================
   show: the text a device prints about itself, shared by the terminals
   and the hover tooltips so the two can never disagree. Routers speak
   VyOS (show ip route as FRR prints it, the lab handout's screenshot);
   PCs speak Linux (ip a, ip route, ifconfig).

   V1: in an IPv6 network (nw.v6, the network's IPv6 face) the listings
   carry it as the real ones do: show ipv6 route (with a link-local
   fe80::/64 on every port, as FRR lists them), an IPv6 address under each
   interface, the route6 and router-advert lines in the configuration, and
   on a PC inet6 lines (its SLAAC and link-local addresses) and ip -6 route
   (the prefix and the default route a Router Advertisement gave it).
   V2: an IPv6 only network (family 6) lists IPv6 alone: show ip route has
   nothing under its legend, the interfaces and the configuration carry the
   IPv6 addresses and routes, and a PC has no inet line.

   Every function returns lines as { text, cls } where cls is a terminal
   colour class ('', 'dim', 'info', 'ok', 'warn', 'err', 'accent').

   Public API:
     NS.show.ipRoute(nw, rid, opts)   -> show ip route; opts.legend (default true)
     NS.show.ipRoute6(nw, rid, opts)  -> show ipv6 route (V1); opts.legend, opts.local (fe80::/64, default true)
     NS.show.ipRoute6Linux(nw, id)    -> ip -6 route (V1)
     NS.show.interfaces(nw, rid)      -> show interfaces
     NS.show.config(nw, rid)          -> show configuration commands
     NS.show.routeCommands(nw, rid)   -> its routing lines alone, OSPF, static and static6 (R1, the VyOS tab)
     NS.show.ipAddr(nw, id)           -> ip a
     NS.show.ipRouteLinux(nw, id)     -> ip route
     NS.show.ifconfig(nw, id)         -> ifconfig
     NS.show.resolvConf(nw, id)       -> cat /etc/resolv.conf
     NS.show.mac(devId, ifname)       -> a stable locally administered MAC (gen.mac)
     NS.show.uptime(ms)               -> 'hh:mm:ss' as FRR prints a route's age
     NS.show.cidr(n, p), NS.show.addr(n)
   ===================================================================== */
(function (NS) {
  'use strict';

  var net = NS.net, N6 = NS.net6;
  var T0 = Date.now();

  function addr(n) { return n === null || n === undefined ? '-' : typeof n === 'bigint' ? N6.format(n) : net.formatAddr(n); }
  function cidr(n, p) { return addr(n) + '/' + p; }
  function L(text, cls) { return { text: text, cls: cls || '' }; }
  function pad(s, n) { s = String(s); while (s.length < n) s += ' '; return s; }

  function uptime(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m + ':' + (x < 10 ? '0' : '') + x;
  }

  function age(rid, r) {
    var t = (r.type === 'S' && NS.model && NS.model.addedAt(rid, r.network, r.prefix)) || T0;
    return uptime(Date.now() - t);
  }

  var LEGEND = [
    'Codes: K - kernel route, C - connected, S - static, R - RIP,',
    '       O - OSPF, I - IS-IS, B - BGP, E - EIGRP, N - NHRP,',
    '       T - Table, v - VNC, V - VNC-Direct, A - Babel, F - PBR,',
    '       f - OpenFabric,',
    '       > - selected route, * - FIB route, q - queued, r - rejected, b - backup',
    ''
  ];

  function ipRoute(nw, rid, opts) {
    var out = [];
    if (!opts || opts.legend !== false) LEGEND.forEach(function (t) { out.push(L(t, 'dim')); });
    if (only6(nw)) return out;
    NS.engine.table(nw, rid).forEach(function (r) {
      // '>*' marks the route in use; O1: an OSPF route that a connected or
      // static route to the same prefix outranks is listed without it.
      var dest = cidr(r.network, r.prefix), mark = r.selected ? '>* ' : '   ';
      if (r.type === 'C') {
        out.push(L('C' + mark + dest + ' is directly connected, ' + r.ifc + ', ' + age(rid, r), 'info'));
      } else if (r.type === 'O') {
        out.push(L('O' + mark + dest + ' [110/' + r.metric + '] via ' + addr(r.via) + ', ' + r.ifc + ', weight 1, ' + age(rid, r), r.selected ? 'ok' : 'dim'));
      } else if (r.active) {
        out.push(L('S' + mark + dest + ' [1/0] via ' + addr(r.via) + ', ' + r.ifc + ', weight 1, ' + age(rid, r), r.selected ? 'ok' : 'dim'));
      } else {
        out.push(L('S   ' + dest + ' [1/0] via ' + addr(r.via) + ' inactive, weight 1, ' + age(rid, r), 'warn'));
      }
    });
    return out;
  }

  // ---- V1: IPv6 ------------------------------------------------------------------
  var LEGEND6 = [
    'Codes: K - kernel route, C - connected, S - static, R - RIPng,',
    '       O - OSPFv3, I - IS-IS, B - BGP, N - NHRP, T - Table,',
    '       v - VNC, V - VNC-Direct, A - Babel, F - PBR,',
    '       f - OpenFabric,',
    '       > - selected route, * - FIB route, q - queued, r - rejected, b - backup',
    ''
  ];

  function only6(nw) { return nw.family === 6; }
  function six(nw, id) { return nw.v6 ? nw.v6.devById[id] : only6(nw) ? nw.devById[id] : null; }
  function port6(nw, id, name) {
    var d = six(nw, id);
    if (!d) return null;
    for (var i = 0; i < d.ifaces.length; i++) if (d.ifaces[i].name === name) return d.ifaces[i];
    return null;
  }

  function ipRoute6(nw, rid, opts) {
    var out = [], n6 = nw.v6 || nw;
    if (!opts || opts.legend !== false) LEGEND6.forEach(function (t) { out.push(L(t, 'dim')); });
    NS.engine.table(n6, rid).forEach(function (r) {
      var dest = cidr(r.network, r.prefix), mark = r.selected ? '>* ' : '   ';
      if (r.type === 'C') {
        out.push(L('C' + mark + dest + ' is directly connected, ' + r.ifc + ', ' + age(rid, r), 'info'));
      } else if (r.active) {
        out.push(L('S' + mark + dest + ' [1/0] via ' + addr(r.via) + ', ' + r.ifc + ', weight 1, ' + age(rid, r), r.selected ? 'ok' : 'dim'));
      } else {
        out.push(L('S   ' + dest + ' [1/0] via ' + addr(r.via) + ' inactive, weight 1, ' + age(rid, r), 'warn'));
      }
    });
    // Every port has a link-local address, so FRR lists fe80::/64 once a port, one of them selected.
    if (!opts || opts.local !== false) {
      n6.devById[rid].ifaces.forEach(function (f, i) {
        out.push(L('C' + (i === 0 ? '>* ' : ' * ') + 'fe80::/64 is directly connected, ' + f.name + ', ' + uptime(Date.now() - T0), 'dim'));
      });
    }
    return out;
  }

  function lanName(nw, f) {
    var l = nw.lanById[f.lan];
    return l ? l.id : '';
  }

  function interfaces(nw, rid) {
    var d = nw.devById[rid], out = [], w = 21;
    // The address column is as wide as its longest address, an IPv6 one included.
    d.ifaces.forEach(function (f) { if (f.ip !== null) w = Math.max(w, cidr(f.ip, f.prefix).length + 2); });
    out.push(L('Codes: S - State, L - Link, u - Up, D - Down, A - Admin Down', 'dim'));
    out.push(L(pad('Interface', 13) + pad('IP Address', w) + pad('S/L', 5) + 'Description'));
    out.push(L(pad('---------', 13) + pad('----------', w) + pad('---', 5) + '-----------'));
    d.ifaces.forEach(function (f) {
      var g = port6(nw, rid, f.name);
      out.push(L(pad(f.name, 13) + pad(f.ip === null ? '-' : cidr(f.ip, f.prefix), w) + pad('u/u', 5) + lanName(nw, f)));
      if (g && !only6(nw)) out.push(L(pad('', 13) + cidr(g.ip, g.prefix)));
    });
    out.push(L(pad('lo', 13) + pad('127.0.0.1/8', w) + pad('u/u', 5)));
    if (nw.v6 || only6(nw)) out.push(L(pad('', 13) + '::1/128'));
    return out;
  }

  // R1: the routing part of the configuration as set commands, OSPF, then
  // the static routes, then the IPv6 ones (VyOS lists its configuration in
  // order, so ospf comes before static). The router window's VyOS tab
  // lists these, and show configuration commands has them in its middle,
  // so the two always agree.
  function routeCommands(nw, rid) {
    var d = nw.devById[rid], out = [];
    if (d.ospf) {
      d.ospf.nets.forEach(function (n) { out.push(L('set protocols ospf area ' + n.area + ' network ' + cidr(n.network, n.prefix))); });
      if (d.ospf.originate) out.push(L('set protocols ospf default-information originate' + (d.ospf.originate === 'always' ? ' always' : '')));
      d.ospf.passive.forEach(function (f) { out.push(L('set protocols ospf interface ' + f + ' passive')); });
      if (d.ospf.rid !== null) out.push(L("set protocols ospf parameters router-id '" + addr(d.ospf.rid) + "'"));
    }
    (only6(nw) ? [] : d.routes).slice().sort(function (a, b) { return (a.network - b.network) || (a.prefix - b.prefix); }).forEach(function (r) {
      out.push(L('set protocols static route ' + cidr(r.network, r.prefix) + ' next-hop ' + addr(r.via)));
    });
    var d6 = six(nw, rid);
    if (d6) {
      d6.routes.slice().sort(function (a, b) { return (a.network < b.network ? -1 : a.network > b.network ? 1 : 0) || (a.prefix - b.prefix); }).forEach(function (r) {
        out.push(L('set protocols static route6 ' + cidr(r.network, r.prefix) + ' next-hop ' + addr(r.via)));
      });
    }
    return out;
  }

  function config(nw, rid) {
    var d = nw.devById[rid], out = [];
    d.ifaces.forEach(function (f) {
      if (f.ip !== null && !only6(nw)) out.push(L("set interfaces ethernet " + f.name + " address '" + cidr(f.ip, f.prefix) + "'"));
      var g = port6(nw, rid, f.name);
      if (g) out.push(L("set interfaces ethernet " + f.name + " address '" + cidr(g.ip, g.prefix) + "'"));
      out.push(L("set interfaces ethernet " + f.name + " description '" + lanName(nw, f) + "'"));
    });
    out = out.concat(routeCommands(nw, rid));
    var d6 = six(nw, rid);
    if (d6) {
      // The Router Advertisements a LAN's PCs take their addresses and default route from.
      d6.ifaces.forEach(function (f) {
        var l = (nw.v6 || nw).lanById[f.lan];
        if (f.role === 'gw' && l && l.kind === 'lan') out.push(L('set service router-advert interface ' + f.name + ' prefix ' + cidr(l.network, l.prefix)));
      });
    }
    if (d.dns !== null && d.dns !== undefined) out.push(L("set system name-server '" + addr(d.dns) + "'"));
    out.push(L("set system host-name '" + d.name + "'"));
    return out;
  }

  function mac(devId, ifname) { return NS.gen.mac(devId, ifname); }

  function bcast(f) { return net.align(f.ip, f.prefix) + net.totalCount(f.prefix) - 1; }

  function ipAddr(nw, id) {
    var d = nw.devById[id], f = d.ifaces[0], out = [];
    out.push(L('1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 qdisc noqueue state UNKNOWN group default qlen 1000'));
    out.push(L('    link/loopback 00:00:00:00:00:00 brd 00:00:00:00:00:00', 'dim'));
    out.push(L('    inet 127.0.0.1/8 scope host lo'));
    var g = port6(nw, id, f.name);
    if (g) out.push(L('    inet6 ::1/128 scope host noprefixroute'));
    out.push(L('2: ' + f.name + ': <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 qdisc fq_codel state UP group default qlen 1000'));
    out.push(L('    link/ether ' + mac(id, f.name) + ' brd ff:ff:ff:ff:ff:ff', 'dim'));
    if (f.ip !== null && !only6(nw)) {
      out.push(L('    inet ' + cidr(f.ip, f.prefix) + ' brd ' + addr(bcast(f)) + ' scope global dynamic ' + f.name, 'info'));
      out.push(L('       valid_lft 86134sec preferred_lft 86134sec', 'dim'));
    }
    if (g) {
      out.push(L('    inet6 ' + cidr(g.ip, g.prefix) + ' scope global dynamic mngtmpaddr noprefixroute', 'info'));
      out.push(L('       valid_lft 86325sec preferred_lft 14325sec', 'dim'));
      out.push(L('    inet6 ' + cidr(g.ll, 64) + ' scope link', 'info'));
      out.push(L('       valid_lft forever preferred_lft forever', 'dim'));
    }
    return out;
  }

  // V1: ip -6 route. The prefix and the default route come from the router's advertisement (proto ra).
  function ipRoute6Linux(nw, id) {
    var g = port6(nw, id, nw.devById[id].ifaces[0].name), d6 = six(nw, id), out = [];
    if (!g) return out;
    out.push(L(cidr(N6.align(g.ip, g.prefix), g.prefix) + ' dev ' + g.name + ' proto ra metric 100 expires 86325sec pref medium'));
    out.push(L('fe80::/64 dev ' + g.name + ' proto kernel metric 256 pref medium'));
    if (d6.gateway !== null && d6.gateway !== undefined) {
      out.push(L('default via ' + addr(d6.gateway) + ' dev ' + g.name + ' proto ra metric 100 expires 1785sec pref medium'));
    }
    return out;
  }

  function ipRouteLinux(nw, id) {
    var d = nw.devById[id], f = d.ifaces[0], out = [];
    if (f.ip === null || only6(nw)) return out;
    if (d.gateway !== null && d.gateway !== undefined) {
      out.push(L('default via ' + addr(d.gateway) + ' dev ' + f.name + ' proto dhcp src ' + addr(f.ip) + ' metric 100'));
    }
    out.push(L(cidr(net.align(f.ip, f.prefix), f.prefix) + ' dev ' + f.name + ' proto kernel scope link src ' + addr(f.ip) + ' metric 100'));
    return out;
  }

  function ifconfig(nw, id) {
    var d = nw.devById[id], f = d.ifaces[0], out = [];
    out.push(L(f.name + ': flags=4163<UP,BROADCAST,RUNNING,MULTICAST>  mtu 1500'));
    if (f.ip !== null && !only6(nw)) {
      out.push(L('        inet ' + addr(f.ip) + '  netmask ' + net.maskDotted(f.prefix) + '  broadcast ' + addr(bcast(f)), 'info'));
    }
    var g = port6(nw, id, f.name);
    if (g) {
      out.push(L('        inet6 ' + addr(g.ip) + '  prefixlen ' + g.prefix + '  scopeid 0x0<global>', 'info'));
      out.push(L('        inet6 ' + addr(g.ll) + '  prefixlen 64  scopeid 0x20<link>', 'info'));
    }
    out.push(L('        ether ' + mac(id, f.name) + '  txqueuelen 1000  (Ethernet)', 'dim'));
    out.push(L(''));
    out.push(L('lo: flags=73<UP,LOOPBACK,RUNNING>  mtu 65536'));
    out.push(L('        inet 127.0.0.1  netmask 255.0.0.0', 'dim'));
    if (g) out.push(L('        inet6 ::1  prefixlen 128  scopeid 0x10<host>', 'dim'));
    return out;
  }

  function resolvConf(nw, id) {
    var d = nw.devById[id];
    var out = [L('# Generated by dhclient', 'dim')];
    if (d.dns !== null && d.dns !== undefined) out.push(L('nameserver ' + addr(d.dns)));
    return out;
  }

  // ---- O1: OSPF, in FRR's formats ------------------------------------------------
  function area(a) { return net.formatAddr(Number(a) >>> 0); }

  function ospfNeighbor(nw, rid) {
    var st = NS.engine.ospf(nw), d = nw.devById[rid], out = [];
    if (!st.ifs[rid] || !st.ifs[rid].length) {
      out.push(L('OSPF is not running on ' + d.name + ': no interface is in a network statement.', 'dim'));
      out.push(L('Try: configure, set protocols ospf area 0 network <network>/<prefix>, commit', 'dim'));
      return out;
    }
    out.push(L(''));
    out.push(L(pad('Neighbor ID', 16) + pad('Pri', 4) + pad('State', 16) + pad('Up Time', 16) + pad('Dead Time', 10) + pad('Address', 16) +
               pad('Interface', 33) + 'RXmtL RqstL DBsmL'));
    st.nbrs[rid].forEach(function (n) {
      var mine = null;
      d.ifaces.forEach(function (f) { if (f.name === n.ifc) mine = f; });
      // On a shared LAN the higher router ID is the designated router.
      var state = 'Full/' + (n.rid > st.rid[rid] ? 'DR' : 'Backup');
      out.push(L(pad(addr(n.rid), 16) + pad('  1', 4) + pad(state, 16) + pad('4m12s', 16) + pad('33.104s', 10) + pad(addr(n.addr), 16) +
                 pad(n.ifc + ':' + addr(mine && mine.ip), 33) + '    0     0     0', 'ok'));
    });
    out.push(L(''));
    return out;
  }

  function ospfRoute(nw, rid) {
    var st = NS.engine.ospf(nw), d = nw.devById[rid], out = [], ext = [];
    if (!st.ifs[rid] || !st.ifs[rid].length) return ospfNeighbor(nw, rid);
    out.push(L('============ OSPF network routing table ============'));
    var rows = [];
    st.ifs[rid].forEach(function (x) {
      rows.push({ network: net.align(x.f.ip, x.f.prefix), prefix: x.f.prefix, cost: 10, area: x.area, how: 'directly attached to ' + x.f.name });
    });
    NS.engine.table(nw, rid).forEach(function (r) {
      if (r.type !== 'O') return;
      if (r.ext) { ext.push(r); return; }
      rows.push({ network: r.network, prefix: r.prefix, cost: r.metric, area: r.area, how: 'via ' + addr(r.via) + ', ' + r.ifc });
    });
    rows.sort(function (a, b) { return (a.network - b.network) || (a.prefix - b.prefix); }).forEach(function (r) {
      out.push(L(pad('N    ' + cidr(r.network, r.prefix), 27) + pad('[' + r.cost + ']', 9) + 'area: ' + area(r.area)));
      out.push(L(pad('', 27) + r.how, 'dim'));
    });
    out.push(L(''));
    out.push(L('============ OSPF external routing table ==========='));
    ext.forEach(function (r) {
      out.push(L(pad('N E2 ' + cidr(r.network, r.prefix), 27) + pad('[' + (r.dist || 0) + '/' + r.metric + ']', 9) + 'tag: 0'));
      out.push(L(pad('', 27) + 'via ' + addr(r.via) + ', ' + r.ifc, 'dim'));
    });
    out.push(L(''));
    return out;
  }

  NS.show = {
    ospfNeighbor: ospfNeighbor, ospfRoute: ospfRoute,
    ipRoute: ipRoute, ipRoute6: ipRoute6, interfaces: interfaces, config: config, routeCommands: routeCommands, ipAddr: ipAddr, ipRouteLinux: ipRouteLinux,
    ipRoute6Linux: ipRoute6Linux,
    ifconfig: ifconfig, resolvConf: resolvConf, mac: mac, uptime: uptime, cidr: cidr, addr: addr
  };
})(window.FlightPath = window.FlightPath || {});
