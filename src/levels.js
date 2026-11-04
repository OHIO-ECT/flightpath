/* =====================================================================
   levels: the network shapes, one template per level. A template fixes
   the topology, the interface names and the layout; gen.js fills in the
   addresses from a code's seed, so every code at a level has the same
   picture with different numbers.

   The drawn templates are data, in src/scenarios.js (A1), which the
   Scenario Builder writes: L1 to L4 and the handout's exercises, and
   any scenario added since. This module reads that file once and adds
   the generated sizes, which are code.

   The first four follow the ITS 2300 static routing exercises: L1 is the
   BASIC drawing (one edge router, one inner router, one LAN), L2 adds a
   LAN on the edge router, L3 is Exercise 1 (two LANs on the inner
   router), L4 is Exercise 4 (a third router below the second). Interface
   numbers match the drawings, which match the lab VMs' NICs.

   Template fields (scenarios.js holds them as they are listed here):
     id, name, short (the badge), blurb (the Scenarios row), wan (prefix
               choices for the ISP network); an exercise has n (its FPX
               number) and fixed, isp and edge instead of wan (below)
     lans[]    id, kind ('wan' | 'transit' | 'lan'), sizes (prefix choices,
               not on the WAN), color (a --lan-<color> token pair), box
               [x, y, w, h], info [x, y] (the Network Number lines), title,
               nameLeft (name in the top-left corner instead of the top-right),
               nameBottom (the bottom corner), namePos (A4: one of ENE's
               nine positions in the box), nameAt [dx, dy, anchor] (the
               name placed by hand, from the box's top-left corner; the
               title goes under it), fontFamily ('serif' | 'mono'; Sans
               when absent) and fontSize (the name's; the title keeps its
               proportion to it); A6: infoLines (the numbers' text, a line
               each, fields in braces such as {cidr} filled in with the
               network's numbers), infoFont, infoSize, infoBold, infoItalic
               and infoAlign ('center' | 'right') for the numbers
     devices[] id, type ('cloud' | 'router' | 'client'), x, y (icon
               centre), color (clients), icon ('server': a client drawn as
               a server, as L5's SRV1 and SRV2 are), namePos (A4: one of
               ENE's nine positions round the icon, 'center' on it), nameAt
               [dx, dy, anchor] (the name's spot from the icon, placed by
               hand; either holds until a student drags it), fontFamily and
               fontSize (the name's text style),
               ifaces[] { name, lan, role, labelDy, labelAt }
               (labelDy moves a vertical wire's port label further along
               it; labelAt [dx, dy, anchor] places it by hand, from the icon)
   Interface roles:
     isp   the ISP's gateway on the WAN (the cloud), last usable
     wan   the edge router's address from the ISP, a low address
     gw    a router that is the gateway for its LAN, last usable (A1)
     peer  a router reached through that gateway, first usable (B)
     dhcp  a PC, addressed by its router's DHCP pool
   A router's 'wan' or 'peer' interface is its uplink: its default route
   points at that LAN's 'isp' or 'gw' address.

   S3: the routing exercises handout ("ITS 2300 - Day 1.1 - Routing
   Excersices.pdf") as fixed networks. Each is a template like a level's,
   plus `fixed`, the handout's own network for every LAN, and `isp` and
   `edge` where the drawing gives the WAN's two addresses; the routers carry
   the handout's names (VyOS-1 and so on) and keep the ids R1 to R3.
   Exercises 1 and 4 began as copies of the L3 and L4 drawings; 2 and 3
   have their own.
   Two slips in the drawings are read the way their own numbers say:
   Exercise 1's WAN reads /24 but its usable range (.1 to .126) is a /25,
   and Exercise 4's LAN5 range ends at 10.76.7.254 where 10.76.6.0/24 ends at
   .6.254 (LAN6 is 10.76.7.0/24). The /30 WANs do not say which end is the
   ISP's, so FlightPath's rule decides: the ISP last, the edge router first.

   Public API:
     NS.levels.list           -> every template, in the Scenarios list's order
     NS.levels.get(n)         -> the template for level n, or null
     NS.levels.max            -> the highest level number
     NS.levels.exercises      -> the handout's exercises, in order
     NS.levels.exercise(n)    -> exercise n (FPX-n), or null
     NS.levels.GENERATED      -> the generated sizes' level numbers (8, 15, 6, 7), which a drawn level never takes
     NS.levels.trying         -> true at ?try, where the Scenario Builder's draft stands in for the file
     NS.levels.shape(def, r)  -> a generated level's (G2) concrete template, drawn from rng r

   G2: levels 15, 6 and 7 (Generated Small, Medium and Large) and 8 (Generated
   Simple, G3, listed first) have no drawing of
   their own. Their template is grown from the seed before the addresses
   are, in the exercises' grammar made larger: a chain of routers down the
   middle, each with a LAN to its left and one to its right and an
   interconnect to the router below, and sometimes a branch, a router of its
   own to the right of a chain router (in place of that router's right LAN)
   with one LAN behind it. A branch gives the router above it two different
   next hops. Every box, label and icon sits where the hand-drawn levels put
   them for a router in that place, so a generated network reads like the
   exercises at any size. LAN fields gain nameBottom (the name in the bottom
   corner, for a box whose top edge carries port labels).
   ===================================================================== */
(function (NS) {
  'use strict';

  var CLIENT_LAN = [24, 25, 26];
  var LEFT = { nameLeft: true };   // a box left of the routers: its name goes top-left, clear of the port labels
  var TRANSIT = [26, 27, 28, 29, 30];

  function cloud(x, y) {
    return { id: 'NET', type: 'cloud', name: 'Internet', x: x, y: y,
             ifaces: [{ name: 'isp', lan: 'WAN', role: 'isp' }] };
  }

  function router(id, x, y, ifaces) {
    return { id: id, type: 'router', name: id, x: x, y: y, ifaces: ifaces };
  }

  function pc(id, x, y, color, lan) {
    return { id: id, type: 'client', name: id, x: x, y: y, color: color,
             ifaces: [{ name: 'eth0', lan: lan, role: 'dhcp' }] };
  }

  function lan(id, kind, color, box, info, extra) {   // extra: nameLeft, nameBottom, title
    var o = { id: id, kind: kind, color: color, box: box, info: info };
    if (kind === 'lan') o.sizes = CLIENT_LAN;
    if (kind === 'transit') { o.sizes = TRANSIT; o.title = 'Interconnect LAN'; }
    if (extra) for (var k in extra) o[k] = extra[k];
    return o;
  }

  // ---- the drawn scenarios: src/scenarios.js -------------------------------
  // A1: the Scenario Builder's Try It opens FlightPath at ?try, which reads
  // the builder's draft (flightpath.builder) in place of the file, in that
  // tab only. A missing file, or one of another version, is a broken
  // install: say so rather than draw nothing.
  var DATA = NS.SCENARIOS, trying = false;
  if (/[?&]try(?:[&=]|$)/.test(window.location.search)) {
    try {
      var draft = JSON.parse(window.localStorage.getItem('flightpath.builder') || 'null');
      if (draft && draft.data && draft.data.version === 1 && Array.isArray(draft.data.practice) && Array.isArray(draft.data.exercises) &&
          draft.data.practice.length) { DATA = draft.data; trying = true; }
    } catch (e) { /* no draft: the file */ }
  }
  if (!DATA || DATA.version !== 1 || !Array.isArray(DATA.practice) || !Array.isArray(DATA.exercises)) {
    throw new Error('FlightPath: src/scenarios.js is missing, or is not a version 1 scenarios file.');
  }
  var drawn = DATA.practice;
  var exercises = DATA.exercises;

  function exercise(n) {
    for (var i = 0; i < exercises.length; i++) if (exercises[i].n === n) return exercises[i];
    return null;
  }

  // ---- G2: generated shapes ------------------------------------------------------
  // combos are [chain routers, branches] pairs, one drawn per network.
  // G3: Simple (level 8, so no code at 5 to 7 moved) is L1 Basic's kind of
  // network: two routers and a LAN or two, placed by the seed. Its odds are
  // its own; the others keep the defaults, so their draws are unchanged.
  var G8 = {
    id: 8, name: 'Simple', short: 'Generated Simple', badge: 'Gen Simple', generated: true,
    blurb: 'Two routers and a LAN or two, like L1 Basic, placed by the seed.',
    wan: [25, 26, 27, 28, 29, 30], combos: [[2, 0]], minPcs: 1,
    odds: { edgeLeft: 0.3, edgeRight: 0.25, left: 0.6, right: 0.5 }
  };
  // Small was level 5 until L5 Many Routers took the number (2026-11-03,
  // before anyone had used FlightPath, so no code handed out moved).
  var G5 = {
    id: 15, name: 'Small', short: 'Generated Small', badge: 'Gen S', generated: true,
    blurb: 'Three routers in a shape of its own: a chain of three, or two with a branch.',
    wan: [26, 27, 28, 29, 30], combos: [[3, 0], [2, 1]]
  };
  var G6 = {
    id: 6, name: 'Medium', short: 'Generated Medium', badge: 'Gen M', generated: true,
    blurb: 'Four or five routers: a chain of three or four, with a branch or two.',
    wan: [26, 27, 28, 29, 30], combos: [[3, 1], [3, 2], [4, 0], [4, 1]]
  };
  var G7 = {
    id: 7, name: 'Large', short: 'Generated Large', badge: 'Gen L', generated: true,
    blurb: 'Six or seven routers: a chain of four or five with branches off it.',
    wan: [26, 27, 28, 29, 30], combos: [[4, 2], [4, 3], [5, 1], [5, 2]]
  };

  // The cell every router sits in: the chain's column, the row step, and how
  // far right a branch router sits from the chain.
  var CELL = { x: 400, y0: 270, row: 280, branch: 520 };
  var LAN_COLORS = ['purple', 'green', 'orange', 'blue', 'gray'];
  var PC_COLORS = { purple: 'purple', green: 'green', orange: 'orange', blue: 'blue', gray: 'yellow' };

  function shape(def, r) {
    var combo = r.pick(def.combos), chain = combo[0], nb = combo[1];
    var rows = [];
    for (var i = 0; i < chain; i++) rows.push(i);
    var branchRows = r.shuffle(rows.slice()).slice(0, nb);
    var plan = rows.map(function (i) {
      var branch = branchRows.indexOf(i) >= 0;
      var o = def.odds || { edgeLeft: 0.5, edgeRight: 0.4, left: 0.75, right: 0.6 };
      var left = r.chance(i === 0 ? o.edgeLeft : o.left);
      var right = !branch && r.chance(i === 0 ? o.edgeRight : o.right);
      // Every router below the edge serves at least one LAN, its own or a branch's.
      if (i > 0 && !left && !right && !branch) left = true;
      return { left: left, right: right, branch: branch };
    });
    // At least two PCs, or there is no path between PCs to route: the
    // deepest routers without a left LAN get one (no draw, so nothing moves).
    function pcCount() { return plan.reduce(function (n, p) { return n + (p.left ? 1 : 0) + (p.right || p.branch ? 1 : 0); }, 0); }
    for (var k = plan.length - 1; k >= 0 && pcCount() < (def.minPcs || 2); k--) plan[k].left = true;

    var lans = [lan('WAN', 'wan', 'red', [CELL.x - 30, 90, 430, 145], [CELL.x + 30, 155])];
    var devices = [cloud(CELL.x, 48)];
    var n = 0, colors = 0, branchId = chain, up = null;
    function nextLan() { n += 1; return 'LAN' + n; }
    function nextColor() { var c = LAN_COLORS[colors % LAN_COLORS.length]; colors += 1; return c; }

    plan.forEach(function (p, i) {
      var cx = CELL.x, cy = CELL.y0 + i * CELL.row, edge = i === 0, ifaces = [], id, c;
      ifaces.push(edge ? { name: 'eth0', lan: 'WAN', role: 'wan' } : { name: 'eth0', lan: up, role: 'peer' });
      if (p.left) {
        id = nextLan(); c = nextColor();
        lans.push(lan(id, 'lan', c, [cx - 370, cy - 65, 350, 162], [cx - 355, cy + 67], LEFT));
        ifaces.push({ name: edge ? 'eth6' : 'eth5', lan: id, role: 'gw' });
        devices.push(pc('PC' + n, cx - 250, cy - 2, PC_COLORS[c], id));
      }
      if (p.branch) {
        var t = nextLan(), bx = cx + CELL.branch, by = cy + 2;
        lans.push(lan(t, 'transit', 'yellow', [cx + 30, cy - 28, 460, 125], [cx + 50, cy + 45], { nameBottom: true }));
        ifaces.push({ name: 'eth3', lan: t, role: 'gw' });
        branchId += 1;
        id = nextLan(); c = nextColor();
        lans.push(lan(id, 'lan', c, [bx + 30, cy - 28, 370, 125], [bx + 50, cy + 72]));
        devices.push(router('R' + branchId, bx, by, [{ name: 'eth0', lan: t, role: 'peer' }, { name: 'eth7', lan: id, role: 'gw' }]));
        devices.push(pc('PC' + n, bx + 250, by + 2, PC_COLORS[c], id));
      } else if (p.right) {
        id = nextLan(); c = nextColor();
        lans.push(lan(id, 'lan', c, [cx + 30, cy - 28, 370, 125], [cx + 50, cy + 72]));
        ifaces.push({ name: edge ? 'eth4' : 'eth7', lan: id, role: 'gw' });
        devices.push(pc('PC' + n, cx + 250, cy + 2, PC_COLORS[c], id));
      }
      if (i < chain - 1) {
        up = nextLan();
        lans.push(lan(up, 'transit', 'yellow', [cx - 30, cy + 105, 430, 140], [cx + 30, cy + 170]));
        ifaces.push({ name: edge ? 'eth1' : 'eth2', lan: up, role: 'gw', labelDy: 112 });
      }
      devices.push(router('R' + (i + 1), cx, cy, ifaces));
    });

    return { id: def.id, name: def.name, short: def.short, badge: def.badge, blurb: def.blurb, generated: true,
             wan: def.wan, combos: def.combos, minPcs: def.minPcs, odds: def.odds, lans: lans, devices: devices };
  }

  // In the order the Scenarios list shows them: the drawn levels, then the
  // generated sizes smallest first.
  var generated = [G8, G5, G6, G7];
  var list = drawn.concat(generated);

  function get(n) {
    for (var i = 0; i < list.length; i++) if (list[i].id === n) return list[i];
    return null;
  }

  NS.levels = { list: list, get: get, max: Math.max.apply(null, list.map(function (l) { return l.id; })), exercises: exercises, exercise: exercise, shape: shape,
                GENERATED: generated.map(function (l) { return l.id; }), trying: trying };
})(window.FlightPath = window.FlightPath || {});
