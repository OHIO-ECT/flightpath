/* =====================================================================
   codes: the network-code grammar. A code names a network, never a
   network's state: gen.js rebuilds the whole network from it, so a code
   handed out by faculty is a known starting point that every student
   opens identically, and it stays short enough to read aloud.

     FP1-LOSSSSSS   a network. L = level (base 36), O = option bits
                    (base 36), S = six base-36 seed characters.
     FPX-N          a handout exercise (S3), 1 to 4: a fixed network with
                    the handout's own addresses, the same for everyone.
     FPO-LO         an assignment. Opening one mints a fresh FP1 code at
                    that level and options, so each student gets their own
                    numbers and nobody can copy a neighbour's routes
                    (Hostbound's HBO- codes, the same idea).

   "FP1" is the grammar version, not a level: a future grammar gets FP2-
   and this one keeps parsing. Letters are case-insensitive on the way in
   and upper case on the way out.

   Option bits change what the student is given. Bit 1 (OPT_GRID, G1)
   hands out the parent block and each LAN's need instead of a finished
   IP Grid: the student plans the grid, and the LAN boxes and the router
   addresses follow it. Bit 2 (OPT_OSPF, O1) starts the routers with no
   routes but the edge router's default, for the student to turn OSPF on.
   Bit 4 (OPT_V6, V1) adds IPv6 beside IPv4: a site /48, a /64 on every
   LAN, routes to add in both (the menu's IPv6 Dual). Bit 8 (OPT_V6ONLY,
   V2) with it takes IPv4 away (IPv6 On, IPv6 only), and goes with neither
   Grid nor OSPF, both of them IPv4's. The bits combine (3 is Grid and OSPF,
   7 those and IPv6 dual stack, 12 IPv6 only). Decode rejects an unknown
   bit, and bit 8 without 4 or with 1 or 2, rather than guessing.

   Public API:
     NS.codes.encode({ level, opts, seed })  -> 'FP1-...' (seed: 0..36^6-1)
     NS.codes.assignment(level, opts)        -> 'FPO-LO'
     NS.codes.decode(text)                   -> { kind: 'net' | 'assign', code, level, opts, seed }
                                                or { kind: 'fixed', code, scenario } for FPX-N
                                                or { error } (also accepts a URL ending #code)
     NS.codes.random(level, opts)            -> a fresh FP1 code
     NS.codes.exerciseCode(n)                -> 'FPX-n'
     NS.codes.seedFor(info)                  -> the 32-bit generation seed for a decoded FP1 code
     NS.codes.KNOWN_OPTS                     -> the option bits this version understands
     NS.codes.OPT_GRID                       -> 1: the student plans the IP Grid (G1)
     NS.codes.OPT_OSPF                       -> 2: the routers learn their routes by OSPF (O1)
     NS.codes.OPT_V6                         -> 4: IPv6 too, dual stack (V1)
     NS.codes.OPT_V6ONLY                     -> 8, with 4: IPv6 only (V2)
   ===================================================================== */
(function (NS) {
  'use strict';

  var B36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  var SEED_LEN = 6;
  var SEED_MAX = Math.pow(36, SEED_LEN);
  var OPT_GRID = 1, OPT_OSPF = 2, OPT_V6 = 4, OPT_V6ONLY = 8;
  var KNOWN_OPTS = OPT_GRID | OPT_OSPF | OPT_V6 | OPT_V6ONLY;

  function b36(n, len) {
    var s = '';
    for (var i = 0; i < len; i++) { s = B36.charAt(n % 36) + s; n = Math.floor(n / 36); }
    return s;
  }

  function unb36(s) {
    var n = 0;
    for (var i = 0; i < s.length; i++) {
      var d = B36.indexOf(s.charAt(i));
      if (d < 0) return -1;
      n = n * 36 + d;
    }
    return n;
  }

  function encode(o) {
    return 'FP1-' + B36.charAt(o.level) + B36.charAt(o.opts || 0) + b36(o.seed, SEED_LEN);
  }

  function assignment(level, opts) {
    return 'FPO-' + B36.charAt(level) + B36.charAt(opts || 0);
  }

  function checkLevelOpts(level, opts) {
    if (!(NS.levels && NS.levels.get(level))) return 'There is no level ' + level + ' in this version of FlightPath.';
    if (opts & ~KNOWN_OPTS) return 'This code was made by a newer FlightPath (option bits ' + opts + ').';
    if ((opts & OPT_V6ONLY) && !(opts & OPT_V6)) return 'This code\'s options are not ones FlightPath makes (IPv6 only without IPv6).';
    if ((opts & OPT_V6ONLY) && (opts & (OPT_GRID | OPT_OSPF))) return 'An IPv6 only network has no Grid or OSPF option: in FlightPath both are IPv4\'s.';
    return null;
  }

  function decode(text) {
    var s = String(text || '').trim();
    var hash = s.lastIndexOf('#');
    if (hash >= 0) s = s.slice(hash + 1);
    s = s.replace(/\s+/g, '').toUpperCase();
    var m = /^FP1-([0-9A-Z])([0-9A-Z])([0-9A-Z]{6})$/.exec(s);
    if (m) {
      var level = B36.indexOf(m[1]), opts = B36.indexOf(m[2]);
      var bad = checkLevelOpts(level, opts);
      if (bad) return { error: bad };
      return { kind: 'net', code: s, level: level, opts: opts, seed: unb36(m[3]) };
    }
    m = /^FPO-([0-9A-Z])([0-9A-Z])$/.exec(s);
    if (m) {
      var lv = B36.indexOf(m[1]), op = B36.indexOf(m[2]);
      var bad2 = checkLevelOpts(lv, op);
      if (bad2) return { error: bad2 };
      return { kind: 'assign', code: s, level: lv, opts: op };
    }
    m = /^FPX-(\d{1,2})$/.exec(s);
    if (m) {
      var n = parseInt(m[1], 10);
      if (!(NS.levels && NS.levels.exercise && NS.levels.exercise(n))) return { error: 'There is no handout exercise ' + n + ' in this version of FlightPath.' };
      return { kind: 'fixed', code: exerciseCode(n), scenario: n, level: null, opts: 0 };
    }
    return { error: 'That is not a FlightPath code. A network code looks like FP1-10A7K3QZ, an assignment code like FPO-30, a handout exercise like FPX-1.' };
  }

  function randomSeed() {
    var c = window.crypto || window.msCrypto;
    if (c && c.getRandomValues) {
      var a = new Uint32Array(2);
      c.getRandomValues(a);
      return (a[0] * 4096 + (a[1] & 4095)) % SEED_MAX;
    }
    return Math.floor(Math.random() * SEED_MAX);
  }

  function exerciseCode(n) { return 'FPX-' + n; }

  function random(level, opts) {
    return encode({ level: level, opts: opts || 0, seed: randomSeed() });
  }

  // The seed characters are hashed, not used as a number, so neighbouring
  // seeds are unrelated networks; level and options are folded in so the
  // same seed at another level is another draw.
  function seedFor(info) {
    var body = b36(info.seed, SEED_LEN);
    return NS.rng.mix(NS.rng.fnv1a('FP1-' + body), info.level, info.opts);
  }

  NS.codes = {
    encode: encode, assignment: assignment, decode: decode, random: random,
    seedFor: seedFor, exerciseCode: exerciseCode, KNOWN_OPTS: KNOWN_OPTS, OPT_GRID: OPT_GRID, OPT_OSPF: OPT_OSPF, OPT_V6: OPT_V6, OPT_V6ONLY: OPT_V6ONLY
  };
})(window.FlightPath = window.FlightPath || {});
