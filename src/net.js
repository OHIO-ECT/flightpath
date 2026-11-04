/* =====================================================================
   net: IPv4 arithmetic, copied from Subnetris's net.js (itself adapted
   from SubAtlas), so FlightPath's IP Grid and Subnetris's table count
   addresses the same way: the ITS 2300 handout's N-2 rule, /30 has 2
   usable, /31 and /32 have none. DOM-free and Number-based: a 32-bit
   address fits a double exactly.

   Block representation everywhere: { network: <uint32 Number>, prefix: 0..32 }.

   Public API:
     NS.net.family, NS.net.maxPrefix
     NS.net.parseAddr(str)                 -> uint32; throws code PARSE_ERROR
     NS.net.formatAddr(n)                  -> 'a.b.c.d'
     NS.net.parseCidr(str)                 -> { network, prefix }, not forced aligned
     NS.net.formatCidr(block)              -> 'a.b.c.d/p'
     NS.net.totalCount(p)                  -> 2^(32-p)
     NS.net.usableCount(p)                 -> p <= 30 ? total - 2 : 0
     NS.net.netmask(p)                     -> uint32 mask
     NS.net.maskDotted(p)                  -> '255.255.255.128'
     NS.net.binary(n)                      -> '11111111.11111111.11111111.10000000'
     NS.net.alignCheck(network, p)         -> { aligned, expectedNetwork }
     NS.net.align(network, p)              -> the network number for any address
     NS.net.range(block)                   -> { first, last, count, usable, usableFirst, usableLast, gateway }
     NS.net.subdivide(block, childP, slot) -> child block
     NS.net.prefixFromHosts(hosts)         -> { hosts, prefix, total, usable } or null
     NS.net.expandShort(text, base)        -> uint32 from 'a.b.c.d', '.128', '.5.128', '128'
     NS.net.shortForm(addr, p)             -> '.128': the octets that vary under /p
     NS.net.varyingOctets(p)               -> 1..4
     NS.net.cheatSheet()                   -> [{ prefix, total, usable, mask }] for /22 to /32
     NS.net.inList(addr, list)             -> true when addr falls inside any listed block
     NS.net.RESERVED, NS.net.PRIVATE       -> block lists (RandoNet's avoid list, RFC 1918)
   V1, IPv6, addresses as BigInt:
     NS.net6.parse(str) -> BigInt; format(n) -> RFC 5952 text; mask(p), align(n, p)
     NS.net6.parseCidr(str) -> { network, prefix }; formatCidr(n, p)
     NS.net6.eui64(mac) -> the interface ID SLAAC makes from a MAC; join(prefix, iid)
     NS.net6.isLinkLocal(n), special(n) -> fe80::/10; anything not on the Internet
   ===================================================================== */
(function (NS) {
  'use strict';

  function err(code, msg, extra) {
    var e = new Error(msg);
    e.code = code;
    if (extra) { for (var k in extra) e[k] = extra[k]; }
    return e;
  }

  function checkPrefix(p) {
    if (typeof p !== 'number' || p !== Math.floor(p) || p < 0 || p > 32) {
      throw err('INVALID_PREFIX', 'IPv4 prefix must be 0..32, got ' + p);
    }
  }

  // "a.b.c.d" -> unsigned 32-bit Number. Shift into place with multiply,
  // not <<, so the value stays unsigned instead of a signed 32-bit int.
  function parseAddr(str) {
    var m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(str).trim());
    if (!m) throw err('PARSE_ERROR', 'Not a dotted-quad IPv4 address: ' + str);
    var n = 0;
    for (var i = 1; i <= 4; i++) {
      var oct = parseInt(m[i], 10);
      if (oct > 255) throw err('PARSE_ERROR', 'Octet out of range in ' + str);
      n = n * 256 + oct;
    }
    return n >>> 0;
  }

  function octets(n) {
    n = n >>> 0;
    return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  }

  function formatAddr(n) { return octets(n).join('.'); }

  function parseCidr(str) {
    var parts = String(str).trim().split('/');
    if (parts.length !== 2 || !/^\d{1,2}$/.test(parts[1])) {
      throw err('PARSE_ERROR', 'Not a CIDR (a.b.c.d/p): ' + str);
    }
    var prefix = parseInt(parts[1], 10);
    if (prefix > 32) throw err('INVALID_PREFIX', 'IPv4 prefix must be 0..32, got ' + parts[1]);
    return { network: parseAddr(parts[0]), prefix: prefix };
  }

  function formatCidr(block) { return formatAddr(block.network) + '/' + block.prefix; }

  // Math.pow, not 1<<: a 32-bit signed shift overflows for p <= 1.
  function totalCount(prefix) { return Math.pow(2, 32 - prefix); }

  // The lecture's N-2 rule, applied everywhere: the first address (network
  // number) and the last (broadcast) cannot be hosts. The handout cheat
  // sheet gives /31 and /32 zero usable addresses; RFC 3021 point-to-point
  // /31s are mentioned in Help as an aside, not modelled here.
  function usableCount(prefix) {
    return prefix <= 30 ? totalCount(prefix) - 2 : 0;
  }

  // p === 0 is special because 0xFFFFFFFF << 32 is a no-op in JS.
  function netmask(prefix) {
    checkPrefix(prefix);
    if (prefix === 0) return 0;
    return (0xFFFFFFFF << (32 - prefix)) >>> 0;
  }

  function maskDotted(prefix) { return formatAddr(netmask(prefix)); }

  function bin8(v) {
    var s = v.toString(2);
    while (s.length < 8) s = '0' + s;
    return s;
  }

  function binary(n) {
    var o = octets(n);
    return bin8(o[0]) + '.' + bin8(o[1]) + '.' + bin8(o[2]) + '.' + bin8(o[3]);
  }

  function alignCheck(network, prefix) {
    checkPrefix(prefix);
    var mask = netmask(prefix);
    var expected = ((network >>> 0) & mask) >>> 0;
    return { aligned: (network >>> 0) === expected, expectedNetwork: expected };
  }

  function align(network, prefix) { return alignCheck(network, prefix).expectedNetwork; }

  function alignGuard(block) {
    var a = alignCheck(block.network, block.prefix);
    if (!a.aligned) {
      throw err('MISALIGNED',
        formatCidr(block) + ': the network address is not on a network boundary for this mask. ' +
        'Nearest valid base for /' + block.prefix + ' is ' + formatAddr(a.expectedNetwork) + '.',
        { expectedNetwork: a.expectedNetwork });
    }
  }

  // Convention A: the default gateway is the last usable address. It is
  // null where the lecture says nothing is usable (/31, /32).
  function range(block) {
    alignGuard(block);
    var count = totalCount(block.prefix);
    var first = block.network >>> 0;
    var last = first + count - 1;
    var usable = usableCount(block.prefix);
    var usableFirst = usable > 0 ? first + 1 : null;
    var usableLast = usable > 0 ? last - 1 : null;
    return { first: first, last: last, count: count, usable: usable,
             usableFirst: usableFirst, usableLast: usableLast, gateway: usableLast };
  }

  function subdivide(block, childPrefix, slotIndex) {
    if (!(childPrefix > block.prefix && childPrefix <= 32)) {
      throw err('INVALID_PREFIX', 'childPrefix /' + childPrefix + ' must be between /' +
        (block.prefix + 1) + ' and /32');
    }
    alignGuard(block);
    var slots = Math.pow(2, childPrefix - block.prefix);
    if (!(slotIndex >= 0 && slotIndex < slots)) {
      throw err('SLOT_OUT_OF_RANGE', 'slotIndex ' + slotIndex + ' is outside 0..' + (slots - 1));
    }
    var childSize = totalCount(childPrefix);
    return { network: (block.network + slotIndex * childSize) >>> 0, prefix: childPrefix };
  }

  // The SMALLEST block (largest prefix number) whose usable count covers the
  // need. usableCount falls as the prefix grows, so scan from /32 downward
  // and stop at the first fit. Null when even a /0 cannot hold it.
  function prefixFromHosts(hosts) {
    if (typeof hosts !== 'number' || !(hosts >= 0)) {
      throw err('PARSE_ERROR', 'hosts must be a non-negative number');
    }
    for (var p = 32; p >= 0; p--) {
      if (usableCount(p) >= hosts) {
        return { hosts: hosts, prefix: p, total: totalCount(p), usable: usableCount(p) };
      }
    }
    return null;
  }

  // Number of trailing octets that can differ inside a /p block: one under
  // a /24, two under a /22 or /16, three under a /8, four under a /0.
  function varyingOctets(prefix) {
    return Math.max(1, Math.ceil((32 - prefix) / 8));
  }

  // '.128' under a /24, '.149.0' under a /22: the handout shortens interior
  // labels to the octets that actually vary once the first cut is made.
  function shortForm(addr, prefix) {
    var k = varyingOctets(prefix);
    return '.' + octets(addr).slice(4 - k).join('.');
  }

  // The reverse of shortForm for typed input. Fewer than four octets
  // replace the trailing octets of `base`; a leading dot is optional.
  function expandShort(text, base) {
    var s = String(text).trim();
    if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(s)) return parseAddr(s);
    var m = /^\.?(\d{1,3})(?:\.(\d{1,3}))?(?:\.(\d{1,3}))?$/.exec(s);
    if (!m) throw err('PARSE_ERROR', 'Not an address or a trailing-octet shorthand: ' + text);
    var given = [];
    for (var i = 1; i <= 3; i++) if (m[i] !== undefined) given.push(parseInt(m[i], 10));
    var o = octets(base);
    var start = 4 - given.length;
    for (var j = 0; j < given.length; j++) {
      if (given[j] > 255) throw err('PARSE_ERROR', 'Octet out of range in ' + text);
      o[start + j] = given[j];
    }
    return (((o[0] * 256 + o[1]) * 256 + o[2]) * 256 + o[3]) >>> 0;
  }

  function cheatSheet() {
    var rows = [];
    for (var p = 22; p <= 32; p++) {
      rows.push({ prefix: p, total: totalCount(p), usable: usableCount(p), mask: maskDotted(p) });
    }
    return rows;
  }

  function block(str, prefix, name) {
    return { network: parseAddr(str), prefix: prefix, name: name };
  }

  // RandoNet's avoid list, so a random "public" network looks like one.
  // 224/3 rather than 224/4: RandoNet rejects any first octet of 224 or
  // above, which covers multicast and the reserved Class E space together.
  var RESERVED = [
    block('0.0.0.0', 8, 'this network'),
    block('10.0.0.0', 8, 'RFC 1918 private'),
    block('100.64.0.0', 10, 'carrier-grade NAT'),
    block('127.0.0.0', 8, 'loopback'),
    block('169.254.0.0', 16, 'link-local'),
    block('172.16.0.0', 12, 'RFC 1918 private'),
    block('192.168.0.0', 16, 'RFC 1918 private'),
    block('224.0.0.0', 3, 'multicast and reserved')
  ];

  var PRIVATE = [
    block('10.0.0.0', 8, 'RFC 1918'),
    block('172.16.0.0', 12, 'RFC 1918'),
    block('192.168.0.0', 16, 'RFC 1918')
  ];

  function inList(addr, list) {
    for (var i = 0; i < list.length; i++) {
      if (align(addr, list[i].prefix) === list[i].network) return true;
    }
    return false;
  }

  // ---- V1: IPv6 ------------------------------------------------------------------
  // A 128-bit address is a BigInt. format() writes RFC 5952's canonical
  // form: lower case, no leading zeros, the longest run of two or more zero
  // groups as ::. BigInt values never meet the IPv4 Numbers above; the
  // engine tells the families apart by typeof.
  var B0 = BigInt(0), B1 = BigInt(1), B16 = BigInt(16), B64 = BigInt(64), B128 = BigInt(128), FFFF = BigInt(0xffff);
  var ALL6 = (B1 << B128) - B1;

  function parse6(str) {
    var s = String(str).trim().toLowerCase();
    if (!/^[0-9a-f:]+$/.test(s) || s.indexOf(':::') >= 0 || (s.match(/::/g) || []).length > 1) throw err('PARSE_ERROR', 'Not an IPv6 address: ' + str);
    var halves = s.split('::'), head = halves[0] ? halves[0].split(':') : [], tail = halves.length > 1 && halves[1] ? halves[1].split(':') : [];
    var groups = halves.length > 1 ? head.concat(new Array(8 - head.length - tail.length + 1).join('0').split(''), tail) : head;
    if (halves.length > 1 && head.length + tail.length > 7) throw err('PARSE_ERROR', 'Not an IPv6 address: ' + str);
    if (groups.length !== 8) throw err('PARSE_ERROR', 'Not an IPv6 address: ' + str);
    var n = B0;
    for (var i = 0; i < 8; i++) {
      if (!/^[0-9a-f]{1,4}$/.test(groups[i])) throw err('PARSE_ERROR', 'Not an IPv6 address: ' + str);
      n = (n << B16) | BigInt(parseInt(groups[i], 16));
    }
    return n;
  }

  function format6(n) {
    var g = [];
    for (var i = 7; i >= 0; i--) g.push(Number((n >> BigInt(i * 16)) & FFFF).toString(16));
    var best = -1, bestLen = 1;
    for (var a = 0; a < 8; a++) {
      if (g[a] !== '0') continue;
      var b = a;
      while (b < 8 && g[b] === '0') b++;
      if (b - a > bestLen) { best = a; bestLen = b - a; }
      a = b;
    }
    if (best < 0) return g.join(':');
    return g.slice(0, best).join(':') + '::' + g.slice(best + bestLen).join(':');
  }

  function mask6(prefix) {
    if (typeof prefix !== 'number' || prefix !== Math.floor(prefix) || prefix < 0 || prefix > 128) throw err('INVALID_PREFIX', 'IPv6 prefix must be 0..128, got ' + prefix);
    return prefix === 0 ? B0 : (ALL6 << BigInt(128 - prefix)) & ALL6;
  }

  function align6(n, prefix) { return n & mask6(prefix); }

  function parseCidr6(str) {
    var parts = String(str).trim().split('/');
    if (parts.length !== 2 || !/^\d{1,3}$/.test(parts[1])) throw err('PARSE_ERROR', 'Not an IPv6 prefix (address/p): ' + str);
    var p = parseInt(parts[1], 10);
    if (p > 128) throw err('INVALID_PREFIX', 'IPv6 prefix must be 0..128, got ' + parts[1]);
    return { network: parse6(parts[0]), prefix: p };
  }

  // A 64-bit interface identifier from a MAC (modified EUI-64): ff:fe in
  // the middle and the universal/local bit flipped, as SLAAC builds one.
  function eui64(mac) {
    var b = String(mac).split(':').map(function (x) { return parseInt(x, 16); });
    var bytes = [b[0] ^ 2, b[1], b[2], 0xff, 0xfe, b[3], b[4], b[5]], n = B0;
    bytes.forEach(function (x) { n = (n << BigInt(8)) | BigInt(x); });
    return n;
  }

  var LINK_LOCAL = parse6('fe80::');
  function isLinkLocal6(n) { return align6(n, 10) === LINK_LOCAL; }
  // Not on the Internet: unspecified, loopback, link local, unique local, multicast.
  function special6(n) {
    return n === B0 || n === B1 || isLinkLocal6(n) || align6(n, 7) === parse6('fc00::') || align6(n, 8) === parse6('ff00::');
  }

  NS.net6 = {
    parse: parse6, format: format6, mask: mask6, align: align6, parseCidr: parseCidr6,
    formatCidr: function (n, p) { return format6(n) + '/' + p; },
    eui64: eui64, isLinkLocal: isLinkLocal6, special: special6,
    join: function (prefix, iid) { return align6(prefix, 64) | (iid & ((B1 << B64) - B1)); },
    LINK_LOCAL: LINK_LOCAL
  };

  NS.net = {
    family: 4,
    maxPrefix: 32,
    parseAddr: parseAddr,
    formatAddr: formatAddr,
    parseCidr: parseCidr,
    formatCidr: formatCidr,
    totalCount: totalCount,
    usableCount: usableCount,
    netmask: netmask,
    maskDotted: maskDotted,
    binary: binary,
    alignCheck: alignCheck,
    align: align,
    range: range,
    subdivide: subdivide,
    prefixFromHosts: prefixFromHosts,
    expandShort: expandShort,
    shortForm: shortForm,
    varyingOctets: varyingOctets,
    cheatSheet: cheatSheet,
    inList: inList,
    RESERVED: RESERVED,
    PRIVATE: PRIVATE
  };
})(window.FlightPath = window.FlightPath || {});
