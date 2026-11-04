/* =====================================================================
   rng: seeded random. The house pipeline, copied from Subnetris (and
   Nightshift before it): FNV-1a
   32-bit of a code body into mulberry32, with derived streams spun off by
   XOR so one generation pass can never desync another.

   Public API:
     NS.rng.fnv1a(str)          -> 32-bit hash, the seed source for code bodies
     NS.rng.mulberry32(seed)    -> raw float generator
     NS.rng.make(seed)          -> a stream: rng(), rng.int, rng.pick, rng.chance, rng.shuffle
     NS.rng.derive(seed, k)     -> a stream on seed ^ k, for a named pass
     NS.rng.mix(seed, tier, f)  -> fold a tier index and a flag into a seed
     NS.rng.STREAM              -> the named XOR constants, one per pass

   THE DISCIPLINE: a pass may consume only its own stream, and its
   consumption must never depend on a later pass's output. Break that and
   adding one tier in a future milestone reshuffles every exercise at every
   code, which surfaces months later as a student whose posted code no
   longer matches the faculty answer.
   ===================================================================== */
(function (NS) {
  'use strict';

  function fnv1a(str) {
    var h = 2166136261, s = String(str), i;
    for (i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function make(seedUint) {
    var r = mulberry32(seedUint >>> 0);
    var rng = function () { return r(); };
    rng.seed = seedUint >>> 0;
    rng.int = function (lo, hi) { return lo + Math.floor(rng() * (hi - lo + 1)); };  // inclusive
    rng.pick = function (arr) { return arr[rng.int(0, arr.length - 1)]; };
    rng.chance = function (p) { return rng() < p; };
    rng.shuffle = function (arr) {                                                   // seeded Fisher-Yates, in place
      var i, j, t;
      for (i = arr.length - 1; i > 0; i--) {
        j = rng.int(0, i);
        t = arr[i]; arr[i] = arr[j]; arr[j] = t;
      }
      return arr;
    };
    return rng;
  }

  // One constant per generation pass. Adding a pass means adding a
  // constant here, never reusing one.
  var STREAM = {
    block:  0x5BD1E995,   // the parent block and private or public style
    sizes:  0x27D4EB2F,   // each LAN's prefix length
    wan:    0x85EBCA6B,   // the ISP network and the edge router's address on it
    hosts:  0x9E3779B9,   // where DHCP puts each PC in its LAN
    needs:  0xC2B2AE35,   // G1: how many addresses each LAN needs
    shape:  0x165667B1,   // G2: a generated level's routers, LANs and branches
    v6:     0xD3A2646C    // V1: the IPv6 site, the ISP's network and every port's MAC
  };

  function derive(seedUint, k) {
    return make(((seedUint >>> 0) ^ (k >>> 0)) >>> 0);
  }

  // Fold the level index and the option bits into the seed BEFORE
  // generation, so a code fully pins its network and the same seed at a
  // different level is an unrelated draw. The two imul-xorshift rounds are
  // avalanche: without them adjacent tier indices produce seeds that differ
  // in a handful of high bits and mulberry32's first draws come out
  // visibly correlated.
  function mix(seedUint, tierIdx, flag) {   // tierIdx = level, flag = option bits
    var a = ((seedUint >>> 0)
      ^ Math.imul((tierIdx | 0) + 1, 0x9E3779B1)
      ^ Math.imul((flag | 0) + 1, 0x85EBCA77)) >>> 0;
    a = Math.imul(a ^ (a >>> 16), 0x7FEB352D) >>> 0;
    a = Math.imul(a ^ (a >>> 15), 0x846CA68B) >>> 0;
    return (a ^ (a >>> 16)) >>> 0;
  }

  NS.rng = { fnv1a: fnv1a, mulberry32: mulberry32, make: make, derive: derive, mix: mix, STREAM: STREAM };
})(window.FlightPath = window.FlightPath || {});
