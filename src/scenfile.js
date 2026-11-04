/* =====================================================================
   scenfile: the scenarios file (src/scenarios.js) and the rules a
   scenario in it keeps. The drawn scenarios, L1 to L4 and the handout
   exercises with anything the Scenario Builder (A1) adds, live in that
   file as data, and the builder's Download writes a new copy of it;
   serialize() is the one writer, so the data and the text always round
   trip.

   The text is plain JavaScript that sets window.FlightPath.SCENARIOS to a
   JSON value, so it loads from file:// as well as over http. Every
   scenario is a few header lines, then one line per LAN and one per
   device, keys in a fixed order and empty fields left out, so a diff of
   two versions reads as what changed. Everything outside ASCII is
   escaped.

   The author draws and wires; the roles follow from the wiring, as the
   hand-written ones always did. The router on the WAN is the edge router
   (its WAN port 'wan'); a router's ports other than its uplink are 'gw',
   the gateway for that LAN; any other router on such a LAN is below it,
   its port there 'peer' and its uplink; PCs are 'dhcp' and the cloud
   'isp'. A LAN with a PC on it is a 'lan', one with only routers on it
   an interconnect ('transit'). A router with no way up and a LAN with PCs
   and no router are errors. A LAN that joins two routers already in the
   tree closes a loop (a ring, a mesh): the first router to reach it is
   its gateway and the other's port is a cross link ('link'), addressed as
   a router below would be but never its way up, so its default route
   still climbs the tree (A2, the topology scenarios).

   Public API:
     NS.scenfile.serialize(data)       -> the file's text for { version, practice, exercises }
     NS.scenfile.derive(s)             -> sets every port's role and every LAN's kind from the
                                          wiring; returns the topology's problems
     NS.scenfile.check(s, kind, data)  -> every problem with scenario s ('practice' | 'exercises'),
                                          derive()'s included: [{ level: 'error' | 'warn' | 'note', text, ref }]
                                          (ref { t: 'lan' | 'dev' | 'scen', id }), data the whole file
     NS.scenfile.signature(s)          -> what decides the numbers a practice level's codes open
     NS.scenfile.nextId(taken, prefix) -> the first prefix + n not in taken
     NS.scenfile.DEFAULT_SIZES         -> { lan, transit } prefix choices for a new LAN of each kind
     NS.scenfile.LAN_COLORS, DEV_COLORS -> the colours a LAN box and a PC icon come in
     NS.scenfile.GROUPS                -> the Scenarios flyouts a practice level may go in ('Topologies')
     NS.scenfile.FILE                  -> 'scenarios.js', the name the Download gives it
   ===================================================================== */
(function (NS) {
  'use strict';

  var net = NS.net;
  var PRACTICE = ['id', 'name', 'short', 'badge', 'group', 'blurb', 'wan'];
  var GROUPS = ['Topologies'];
  var EXERCISE = ['id', 'n', 'name', 'short', 'blurb', 'fixed', 'isp', 'edge'];
  var LAN = ['id', 'kind', 'color', 'box', 'info', 'sizes', 'title', 'nameLeft', 'nameBottom', 'namePos', 'nameAt', 'fontFamily', 'fontSize',
             'infoLines', 'infoFont', 'infoSize', 'infoBold', 'infoItalic', 'infoAlign'];
  var DEV = ['id', 'type', 'name', 'x', 'y', 'color', 'icon', 'namePos', 'nameAt', 'fontFamily', 'fontSize', 'ifaces'];
  var IFACE = ['name', 'lan', 'role', 'labelDy', 'labelAt'];
  var DEFAULT_SIZES = { lan: [24, 25, 26], transit: [26, 27, 28, 29, 30] };
  var TRANSIT_TITLE = 'Interconnect LAN';

  var HEAD = [
    '/* =====================================================================',
    '   scenarios: the drawn networks, as data. L1 to L4 (the practice',
    '   levels, numbered by the code), the routing exercises handout (fixed',
    '   networks, FPX codes) and any scenario added since. levels.js reads',
    '   it; the field reference is in its header.',
    '',
    '   Written by the Scenario Builder (index.html#edit): edit there and',
    '   Download, then put the file in place of this one. A practice',
    '   level\'s LANs, devices, interfaces and prefix choices decide what',
    '   every one of its codes opens, so changing them changes networks',
    '   already handed out; moving things on the canvas does not.',
    '   ===================================================================== */',
    'window.FlightPath = window.FlightPath || {};'
  ].join('\n');

  // ---- the text ------------------------------------------------------------------
  function ascii(s) {
    return s.replace(/[^\x20-\x7e]/g, function (c) { return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4); });
  }

  function val(v) { return ascii(JSON.stringify(v)); }

  function empty(v) { return v === undefined || v === null || v === false || v === ''; }

  // An object as one line, its keys in order and empty ones left out.
  function line(o, keys, inner) {
    var parts = [];
    keys.forEach(function (k) {
      if (empty(o[k])) return;
      parts.push(val(k) + ':' + (inner && inner[k] ? inner[k](o[k]) : val(o[k])));
    });
    return '{' + parts.join(',') + '}';
  }

  function ifaces(list) { return '[' + list.map(function (f) { return line(f, IFACE); }).join(',') + ']'; }

  // An exercise's networks follow its LANs' order, whatever order they were set in.
  function fixedIn(s) {
    var out = {};
    s.lans.forEach(function (l) { if (s.fixed && s.fixed[l.id]) out[l.id] = s.fixed[l.id]; });
    return out;
  }

  function scenario(s, keys) {
    var rows = [];
    keys.forEach(function (k) {
      var v = k === 'fixed' ? fixedIn(s) : s[k];
      if (!empty(v)) rows.push('      ' + val(k) + ': ' + val(v) + ',');
    });
    rows.push('      "lans": [');
    rows.push(s.lans.map(function (l) { return '        ' + line(l, LAN); }).join(',\n'));
    rows.push('      ],');
    rows.push('      "devices": [');
    rows.push(s.devices.map(function (d) { return '        ' + line(d, DEV, { ifaces: ifaces }); }).join(',\n'));
    rows.push('      ]');
    return '    {\n' + rows.join('\n') + '\n    }';
  }

  function serialize(data) {
    return HEAD + '\nwindow.FlightPath.SCENARIOS = {\n' +
      '  "version": 1,\n' +
      '  "practice": [\n' + data.practice.map(function (s) { return scenario(s, PRACTICE); }).join(',\n') + '\n  ],\n' +
      '  "exercises": [\n' + data.exercises.map(function (s) { return scenario(s, EXERCISE); }).join(',\n') + '\n  ]\n' +
      '};\n';
  }

  // ---- the topology ----------------------------------------------------------------
  function problem(level, text, t, id) { return { level: level, text: text, ref: t ? { t: t, id: id } : null }; }
  function err(text, t, id) { return problem('error', text, t, id); }
  function warn(text, t, id) { return problem('warn', text, t, id); }
  function info(text, t, id) { return problem('note', text, t, id); }

  function sameList(a, b) { return !!a && !!b && a.length === b.length && a.every(function (x, i) { return x === b[i]; }); }

  function membersOf(s) {
    var by = {};
    s.lans.forEach(function (l) { by[l.id] = []; });
    s.devices.forEach(function (d) {
      d.ifaces.forEach(function (f) { if (by[f.lan]) by[f.lan].push({ d: d, f: f }); });
    });
    return by;
  }

  function names(list) {
    if (list.length <= 1) return list.join('');
    return list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];
  }

  function derive(s) {
    var out = [], by = membersOf(s), lanIds = {};
    s.lans.forEach(function (l) { lanIds[l.id] = true; });
    if (!lanIds.WAN) out.push(err('The scenario has no WAN.'));
    var clouds = s.devices.filter(function (d) { return d.type === 'cloud'; });
    if (clouds.length !== 1) out.push(err('A scenario has exactly one Internet cloud.'));

    s.devices.forEach(function (d) {
      var seen = {};
      d.ifaces.forEach(function (f) {
        f.role = d.type === 'client' ? 'dhcp' : d.type === 'cloud' ? 'isp' : null;
        if (!lanIds[f.lan]) out.push(err(d.name + "'s " + f.name + ' is wired to ' + f.lan + ', which is not in the scenario.', 'dev', d.id));
        if (seen[f.lan] && d.type === 'router') out.push(err(d.name + ' has two ports on ' + f.lan + '.', 'dev', d.id));
        seen[f.lan] = true;
      });
    });

    var wanRouters = (by.WAN || []).filter(function (m) { return m.d.type === 'router'; });
    (by.WAN || []).forEach(function (m) {
      if (m.d.type === 'client') out.push(err(m.d.name + ' is on the WAN, where only the edge router and the Internet are.', 'dev', m.d.id));
    });
    if (lanIds.WAN && !wanRouters.length) out.push(err('No router is wired to the WAN, so nothing reaches the Internet.', 'lan', 'WAN'));
    if (wanRouters.length > 1) {
      out.push(err('Only the edge router is on the WAN; ' + names(wanRouters.map(function (m) { return m.d.name; })) + ' all are.', 'lan', 'WAN'));
    }

    // Down the tree from the edge router: each router's ports but its
    // uplink are gateways, and every other router on those LANs hangs below.
    var up = {}, queue = [], loops = {}, joined = {};
    if (wanRouters.length) {
      wanRouters[0].f.role = 'wan';
      up[wanRouters[0].d.id] = 'WAN';
      queue.push(wanRouters[0].d);
    }
    while (queue.length) {
      var r = queue.shift();
      r.ifaces.forEach(function (f) {
        if (f.lan === up[r.id] || f.role === 'link' || !lanIds[f.lan]) return;
        f.role = 'gw';
        by[f.lan].forEach(function (m) {
          if (m.d === r || m.d.type !== 'router') return;
          if (m.d.id in up) {
            if (up[m.d.id] !== f.lan && !m.f.role) {
              m.f.role = 'link';
              loops[f.lan] = true;
              joined[f.lan] = [r.name, m.d.name];
            }
            return;
          }
          up[m.d.id] = f.lan;
          m.f.role = 'peer';
          queue.push(m.d);
        });
      });
    }
    Object.keys(loops).forEach(function (id) {
      out.push(info(id + ' closes a loop: ' + joined[id][0] + ' and ' + joined[id][1] + ' reach each other another way too, so there is more than one way to route.', 'lan', id));
    });
    s.devices.forEach(function (d) {
      if (d.type !== 'router' || d.id in up) return;
      d.ifaces.forEach(function (f) { if (!f.role) f.role = 'gw'; });
      out.push(err(d.name + ' has no way up to the Internet: wire it to a LAN of a router that has one.', 'dev', d.id));
    });

    var pcs = 0;
    s.devices.forEach(function (d) {
      if (d.type !== 'client') return;
      pcs++;
      if (!d.ifaces.length) out.push(err(d.name + ' is not wired to a LAN.', 'dev', d.id));
      if (d.ifaces.length > 1) out.push(err(d.name + ' has ' + d.ifaces.length + ' ports; a PC has one.', 'dev', d.id));
    });
    if (!pcs) out.push(err('There are no PCs, so there are no paths to route.'));

    s.lans.forEach(function (l) {
      if (l.id === 'WAN') { l.kind = 'wan'; return; }
      var rs = by[l.id].filter(function (m) { return m.d.type === 'router'; }).length;
      var ps = by[l.id].filter(function (m) { return m.d.type === 'client'; }).length;
      var kind = ps ? 'lan' : rs >= 2 ? 'transit' : 'lan';
      if (kind !== l.kind) {
        if (!l.sizes || sameList(l.sizes, DEFAULT_SIZES[l.kind])) l.sizes = DEFAULT_SIZES[kind].slice();
        if (kind === 'transit' && !l.title) l.title = TRANSIT_TITLE;
        if (kind === 'lan' && l.title === TRANSIT_TITLE) delete l.title;
        l.kind = kind;
      }
      if (!by[l.id].length) out.push(err(l.id + ' has nothing wired to it: wire a router to it, or delete it.', 'lan', l.id));
      else if (ps && !rs) out.push(err(l.id + ' has PCs but no router, so they cannot get an address.', 'lan', l.id));
      else if (rs === 1 && !ps) out.push(warn(l.id + ' has one router and no PCs, so nothing will ever cross it.', 'lan', l.id));
    });
    return out;
  }

  // ---- the rest of the rules -----------------------------------------------------------
  var LAN_ID = /^[A-Za-z][A-Za-z0-9]{0,11}$/, PORT = /^eth[0-9]{1,2}$/, TEXT = /^[\x20-\x7e]*$/;
  var DEV_COLORS = ['blue', 'green', 'orange', 'purple', 'red', 'yellow'];
  // The drawn levels' seven, then (the user, 2026-11-03: "more colors for LAN
  // squares") ENE's pink and teal and four more pastels of the same family.
  var LAN_COLORS = ['red', 'yellow', 'green', 'purple', 'blue', 'orange', 'gray', 'pink', 'teal', 'lime', 'sky', 'indigo', 'tan'];

  function isInt(v, lo, hi) { return typeof v === 'number' && Math.floor(v) === v && v >= lo && v <= hi; }

  function parse(cidr) {
    try {
      var b = net.parseCidr(cidr);
      return net.align(b.network, b.prefix) === b.network ? b : { bad: 'is not a network number: its host bits are not all 0' };
    } catch (e) { return { bad: 'is not a network in a.b.c.d/p form' }; }
  }

  function overlap(a, b) { var p = Math.min(a.prefix, b.prefix); return net.align(a.network, p) === net.align(b.network, p); }

  function check(s, kind, data) {
    var out = derive(s), by = membersOf(s);
    var label = kind === 'practice' ? 'L' + s.id : 'Exercise ' + s.n;
    if (!s.name || !TEXT.test(s.name)) out.push(err('The scenario needs a name, in plain ASCII.', 'scen'));
    if (!s.short || !TEXT.test(s.short) || s.short.length > 28) out.push(err('The badge needs a short label, up to 28 plain ASCII characters.', 'scen'));
    if (!TEXT.test(s.blurb || '')) out.push(err('The description must be plain ASCII (no dashes or curly quotes).', 'scen'));

    var devIds = {}, lanIds = {};
    s.lans.forEach(function (l) {
      if (lanIds[l.id]) out.push(err('Two LANs are called ' + l.id + '.', 'lan', l.id));
      lanIds[l.id] = true;
      if (!LAN_ID.test(l.id)) out.push(err('A LAN name is a letter and up to 11 letters or digits (' + JSON.stringify(l.id) + ' is not).', 'lan', l.id));
      if (LAN_COLORS.indexOf(l.color) < 0) out.push(err(l.id + ' has no colour.', 'lan', l.id));
      if (l.title && !TEXT.test(l.title)) out.push(err(l.id + "'s title must be plain ASCII.", 'lan', l.id));
      if (!(l.box && l.box.length === 4 && l.box[2] >= 40 && l.box[3] >= 40)) out.push(err(l.id + "'s box is too small.", 'lan', l.id));
      style(l, l.id, 'lan');
    });
    s.devices.forEach(function (d) {
      if (devIds[d.id]) out.push(err('Two devices have the id ' + d.id + '.', 'dev', d.id));
      devIds[d.id] = true;
      if (!d.name || !TEXT.test(d.name) || d.name.length > 16) out.push(err('A device name is 1 to 16 plain ASCII characters (' + d.id + "'s is not).", 'dev', d.id));
      if (d.type === 'client' && DEV_COLORS.indexOf(d.color) < 0) out.push(err(d.name + ' has no colour.', 'dev', d.id));
      if (d.icon && !(d.type === 'client' && d.icon === 'server')) out.push(err(d.name + "'s icon can only be a server's, and only on a PC.", 'dev', d.id));
      style(d, d.name, 'dev');
      var ports = {};
      d.ifaces.forEach(function (f) {
        if (d.type === 'cloud') return;
        if (!PORT.test(f.name)) out.push(err(d.name + "'s port " + JSON.stringify(f.name) + ' is not a name like eth0.', 'dev', d.id));
        if (ports[f.name]) out.push(err(d.name + ' has two ports called ' + f.name + '.', 'dev', d.id));
        ports[f.name] = true;
      });
    });

    // A4: name position and text style come from ENE's pickers' lists.
    function style(o, who, t) {
      var T = NS.render && NS.render.TEXT;
      if (!T) return;
      if (o.namePos && T.POS.indexOf(o.namePos) < 0) out.push(err(who + "'s name position is not one of the nine.", t, o.id));
      if (o.fontFamily && T.FONTS.indexOf(o.fontFamily) < 0) out.push(err(who + "'s font is not Sans, Serif or Mono.", t, o.id));
      if (o.fontSize && T.SIZES.indexOf(o.fontSize) < 0) out.push(err(who + "'s text size is not one of " + T.SIZES.join(', ') + '.', t, o.id));
      if (t !== 'lan') return;
      // A6: the numbers' text and its style.
      if (o.infoLines) {
        if (!Array.isArray(o.infoLines) || o.infoLines.length > 6) out.push(err(who + "'s numbers are up to six lines.", t, o.id));
        else o.infoLines.forEach(function (ln) {
          if (typeof ln !== 'string' || !TEXT.test(ln) || ln.length > 70) { out.push(err(who + "'s numbers text is plain ASCII, up to 70 characters a line.", t, o.id)); return; }
          (ln.match(/\{(\w+)\}/g) || []).forEach(function (m) {
            if (T.FIELDS.indexOf(m.slice(1, -1)) < 0) out.push(err(who + "'s numbers text has " + m + ', which is not one of {' + T.FIELDS.join('}, {') + '}.', t, o.id));
          });
        });
      }
      if (o.infoFont && T.FONTS.indexOf(o.infoFont) < 0) out.push(err(who + "'s numbers font is not Sans, Serif or Mono.", t, o.id));
      if (o.infoSize && T.INFO_SIZES.indexOf(o.infoSize) < 0) out.push(err(who + "'s numbers size is not one of " + T.INFO_SIZES.join(', ') + '.', t, o.id));
      if (o.infoAlign && T.ALIGNS.indexOf(o.infoAlign) < 0) out.push(err(who + "'s numbers align left, center or right.", t, o.id));
    }

    var siblings = data ? data[kind].filter(function (o) { return o !== s; }) : [];
    if (kind === 'practice') {
      var gen = (NS.levels && NS.levels.GENERATED) || [];
      if (!isInt(s.id, 1, 35) || gen.indexOf(s.id) >= 0) out.push(err('A practice level number is 1 to 35, and not ' + gen.join(', ') + ' (the generated sizes).', 'scen'));
      if (siblings.some(function (o) { return o.id === s.id; })) out.push(err('Another practice scenario is L' + s.id + ' too.', 'scen'));
      if (!(s.wan && s.wan.length && s.wan.every(function (p) { return isInt(p, 8, 30); }))) out.push(err('Choose at least one WAN prefix, /8 to /30.', 'scen'));
      if (s.group && GROUPS.indexOf(s.group) < 0) out.push(err('A practice level goes in the list itself, or in ' + GROUPS.join(', ') + '.', 'scen'));
      if (s.badge && (!TEXT.test(s.badge) || s.badge.length > 12)) out.push(err('The phone badge is up to 12 plain ASCII characters.', 'scen'));
      s.lans.forEach(function (l) {
        if (l.id === 'WAN') return;
        if (!(l.sizes && l.sizes.length && l.sizes.every(function (p) { return isInt(p, 8, 30); }))) { out.push(err('Choose at least one prefix for ' + l.id + ', /8 to /30.', 'lan', l.id)); return; }
        var small = Math.max.apply(null, l.sizes), n = by[l.id].length;
        if (net.usableCount(small) < n) out.push(err(l.id + "'s /" + small + ' holds ' + net.usableCount(small) + ' addresses, and ' + n + ' things are wired to it.', 'lan', l.id));
      });
    } else {
      if (!isInt(s.n, 1, 99)) out.push(err('An exercise number is 1 to 99.', 'scen'));
      if (siblings.some(function (o) { return o.n === s.n; })) out.push(err('Another exercise is FPX-' + s.n + ' too.', 'scen'));
      var blocks = {};
      s.lans.forEach(function (l) {
        var t = s.fixed && s.fixed[l.id];
        if (!t) { out.push(err(l.id + ' needs its network (a.b.c.d/p).', 'lan', l.id)); return; }
        var b = parse(t);
        if (b.bad) { out.push(err(l.id + "'s " + t + ' ' + b.bad + '.', 'lan', l.id)); return; }
        if (b.prefix < 8 || b.prefix > 30) { out.push(err(l.id + "'s prefix must be /8 to /30.", 'lan', l.id)); return; }
        if (net.usableCount(b.prefix) < by[l.id].length) out.push(err(l.id + ' holds ' + net.usableCount(b.prefix) + ' addresses, and ' + by[l.id].length + ' things are wired to it.', 'lan', l.id));
        Object.keys(blocks).forEach(function (o) {
          if (overlap(blocks[o], b)) out.push(err(l.id + ' overlaps ' + o + '.', 'lan', l.id));
        });
        blocks[l.id] = b;
      });
      ['isp', 'edge'].forEach(function (k) {
        if (!s[k]) return;
        var w = blocks.WAN, a = null;
        try { a = net.parseAddr(s[k]); } catch (e) { a = null; }
        var rg = w ? net.range(w) : null;
        if (a === null || !rg || a < rg.usableFirst || a > rg.usableLast) {
          out.push(err((k === 'isp' ? "The ISP's" : "The edge router's") + ' WAN address must be a usable address on the WAN.', 'scen'));
        }
      });
      if (s.isp && s.edge && s.isp === s.edge) out.push(err("The ISP and the edge router cannot share the WAN address.", 'scen'));
    }
    return out;
  }

  // What a practice level's codes depend on: the order and kind of its LANs
  // and their prefix choices, its devices and their ports, and the WAN's
  // choices. Positions, names, colours and text are not part of it.
  function signature(s) {
    return JSON.stringify({
      wan: s.wan || null,
      lans: s.lans.map(function (l) { return [l.id, l.kind, l.sizes || null]; }),
      devices: s.devices.map(function (d) { return [d.id, d.type, d.ifaces.map(function (f) { return [f.lan, f.role]; })]; })
    });
  }

  function nextId(taken, prefix) {
    for (var n = 1; ; n++) if (taken.indexOf(prefix + n) < 0) return prefix + n;
  }

  NS.scenfile = {
    serialize: serialize, derive: derive, check: check, signature: signature, nextId: nextId,
    DEFAULT_SIZES: DEFAULT_SIZES, DEV_COLORS: DEV_COLORS, LAN_COLORS: LAN_COLORS, GROUPS: GROUPS, FILE: 'scenarios.js'
  };
})(window.FlightPath = window.FlightPath || {});
