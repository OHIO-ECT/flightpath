/* =====================================================================
   sniff: a packet capture on one LAN, Wireshark's columns, ENE's idea.
   It listens to the packet balls (packets.onHop): every packet whose
   ball crosses the captured wire becomes a row, with its header as it
   was on that wire, so on the WAN the edge router's NAT shows (the PC's
   address on the inside, the router's on the outside) and the TTL counts
   down from one LAN to the next.

   What a packet is comes from the meta the terminal's animation passes
   along: { proto: 'ICMP', type: 'echo', id, seq } for a ping, { proto:
   'UDP', sport, dport } for a traceroute probe, { proto: 'DNS', qid,
   name, answer } for a lookup; the ball's kind ('request', 'reply',
   'error', 'ttl') says which way and, for errors, meta.err says which one.
   B1: { proto: 'OSPF', type } for OSPF's packets and { proto: 'DHCP',
   type, xid, yiaddr } for a lease (traffic.js).

   V1: a packet whose addresses are IPv6 (BigInts) is described as
   Wireshark does ICMPv6 (Echo, Destination Unreachable, Time Exceeded,
   with the hop limit) and its detail is an IPv6 header; { proto: 'ND',
   type, mac } is a Router Solicitation or Advertisement (traffic.js). A
   DNS lookup's meta.qtype is 'AAAA' when the question was for IPv6.

   Public API:
     NS.sniff.create(lanId, nameOf) -> { content, lan, rows(), clear(), dispose() }
                                       nameOf(devId) gives a device's name for the Way column
     NS.sniff.describe(hop, kind, meta) -> { proto, len, info }
   ===================================================================== */
(function (NS) {
  'use strict';

  var net = NS.net;
  var caps = [];
  var wired = false;

  function addr(n) { return n === null || n === undefined ? '?' : typeof n === 'bigint' ? NS.net6.format(n) : net.formatAddr(n); }
  function six(hop) { return typeof hop.src === 'bigint' || typeof hop.dst === 'bigint'; }
  function hex4(n) { var s = (n & 0xFFFF).toString(16); while (s.length < 4) s = '0' + s; return '0x' + s; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  var ERRORS = {
    'net-unreach': 'Destination unreachable (Network unreachable)',
    'host-unreach': 'Destination unreachable (Host unreachable)',
    'port-unreach': 'Destination unreachable (Port unreachable)',
    ttl: 'Time-to-live exceeded (Time to live exceeded in transit)'
  };

  var ERRORS6 = {
    'net-unreach': 'Destination Unreachable (no route to destination)',
    'host-unreach': 'Destination Unreachable (address unreachable)',
    'port-unreach': 'Destination Unreachable (port unreachable)',
    ttl: 'Time Exceeded (hop limit exceeded in transit)'
  };

  // B1: Wireshark's lengths and info column for the background traffic.
  var OSPF_LEN = { 'Hello': 94, 'DB Description': 66, 'LS Request': 70, 'LS Update': 118, 'LS Acknowledge': 78 };

  function describe(hop, kind, meta) {
    meta = meta || {};
    if (meta.proto === 'OSPF') {
      return { proto: 'OSPF', len: OSPF_LEN[meta.type] || 90, info: meta.type === 'Hello' ? 'Hello Packet' : meta.type };
    }
    if (meta.proto === 'DHCP') {
      return { proto: 'DHCP', len: 342, info: 'DHCP ' + meta.type + ', Transaction ID ' + '0x' + ('0000000' + (meta.xid >>> 0).toString(16)).slice(-8) +
               (meta.type === 'Offer' || meta.type === 'ACK' ? ', your address ' + addr(meta.yiaddr) : '') };
    }
    if (meta.proto === 'ND') {
      return { proto: 'ICMPv6', len: meta.type === 'Router Advertisement' ? 110 : 70, info: meta.type + ' from ' + meta.mac };
    }
    if (six(hop)) return describe6(hop, kind, meta);
    if (kind === 'error' || kind === 'ttl') {
      return { proto: 'ICMP', len: 126, info: ERRORS[meta.err || (kind === 'ttl' ? 'ttl' : 'net-unreach')] || 'ICMP error' };
    }
    if (meta.proto === 'UDP') {
      if (kind === 'reply') return { proto: 'ICMP', len: 126, info: ERRORS['port-unreach'] };
      return { proto: 'UDP', len: 74, info: meta.sport + ' → ' + meta.dport + ' Len=32' };
    }
    if (meta.proto === 'DNS') return dns(kind, meta, 0);
    var t = 'Echo (ping) ' + (kind === 'reply' ? 'reply  ' : 'request') + '  id=' + hex4(meta.id || 0) + ', seq=' + (meta.seq || 1) + '/' + ((meta.seq || 1) * 256) + ', ttl=' + hop.ttl;
    return { proto: 'ICMP', len: 98, info: t };
  }

  // A lookup's question and answer; over IPv6 (V2) its header is 20 bytes longer.
  function dns(kind, meta, extra) {
    var qt = meta.qtype || 'A';
    var q = 'Standard query ' + hex4(meta.qid || 0) + ' ' + qt + ' ' + meta.name;
    if (kind === 'reply') return { proto: 'DNS', len: 90 + extra + meta.name.length + (qt === 'AAAA' ? 12 : 0), info: 'Standard query response ' + hex4(meta.qid || 0) + ' ' + qt + ' ' + meta.name + (meta.answer ? ' ' + qt + ' ' + addr(meta.answer) : '') };
    return { proto: 'DNS', len: 70 + extra + meta.name.length, info: q };
  }

  // V1: an IPv6 packet, in Wireshark's ICMPv6 words; the lengths add the 40-byte IPv6 header.
  function describe6(hop, kind, meta) {
    if (kind === 'error' || kind === 'ttl') {
      return { proto: 'ICMPv6', len: meta.proto === 'UDP' ? 142 : 166, info: ERRORS6[meta.err || (kind === 'ttl' ? 'ttl' : 'net-unreach')] || 'ICMPv6 error' };
    }
    if (meta.proto === 'UDP') {
      if (kind === 'reply') return { proto: 'ICMPv6', len: 142, info: ERRORS6['port-unreach'] };
      return { proto: 'UDP', len: 94, info: meta.sport + ' → ' + meta.dport + ' Len=32' };
    }
    if (meta.proto === 'DNS') return dns(kind, meta, 20);
    return { proto: 'ICMPv6', len: 118, info: 'Echo (ping) ' + (kind === 'reply' ? 'reply  ' : 'request') + '  id=' + hex4(meta.id || 0) + ', seq=' + (meta.seq || 1) + ', hop limit=' + hop.ttl };
  }

  function wire() {
    if (wired || !NS.packets || !NS.packets.onHop) return;
    wired = true;
    NS.packets.onHop(function (e) {
      caps.forEach(function (c) { if (c.lan === e.hop.lan) c.add(e); });
    });
  }

  function create(lanId, nameOf) {
    wire();
    var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
    var rows = [], selected = -1;
    var root = document.createElement('div');
    root.className = 'win-content sniff';
    root.innerHTML =
      '<div class="sniff-bar"><span class="sniff-filter">Capturing on <strong></strong></span>' +
      '<span class="sniff-count">0 packets</span>' +
      '<button type="button" class="btn-secondary sniff-clear">Clear</button></div>' +
      '<div class="sniff-scroll"><table class="sniff-table"><thead><tr>' +
      '<th>No.</th><th>Time</th><th>Source</th><th>Destination</th><th>Protocol</th><th>Length</th><th>Way</th><th>Info</th>' +
      '</tr></thead><tbody></tbody></table>' +
      '<div class="sniff-empty">Waiting for packets. Ping across this wire from a PC or a router.</div></div>' +
      '<div class="sniff-detail hidden"></div>';
    var tbody = root.querySelector('tbody'), scroll = root.querySelector('.sniff-scroll');
    var detail = root.querySelector('.sniff-detail');

    function count() { root.querySelector('.sniff-count').textContent = rows.length + (rows.length === 1 ? ' packet' : ' packets'); }

    function showDetail(i) {
      selected = i;
      Array.prototype.forEach.call(tbody.children, function (tr, k) { tr.classList.toggle('sel', k === i); });
      var r = rows[i];
      if (!r) { detail.classList.add('hidden'); return; }
      detail.classList.remove('hidden');
      detail.innerHTML =
        '<div><strong>Frame ' + r.no + ':</strong> ' + r.len + ' bytes on the wire, from ' + esc(r.way) + '</div>' +
        (r.v6
          ? '<div><strong>Internet Protocol Version 6,</strong> Src: ' + esc(r.src) + ', Dst: ' + esc(r.dst) +
            ', Hop Limit: ' + r.ttl + ', Next Header: ' + (r.proto === 'UDP' || r.proto === 'DNS' ? 'UDP (17)' : 'ICMPv6 (58)') + '</div>'
          : '<div><strong>Internet Protocol Version 4,</strong> Src: ' + esc(r.src) + ', Dst: ' + esc(r.dst) +
            ', Time to Live: ' + r.ttl + ', Protocol: ' + esc(r.proto === 'DNS' || r.proto === 'UDP' || r.proto === 'DHCP' ? 'UDP (17)' :
                                                             r.proto === 'OSPF' ? 'OSPF (89)' : 'ICMP (1)') + '</div>') +
        '<div><strong>' + esc(r.proto) + ':</strong> ' + esc(r.info) + '</div>' +
        (r.nat ? '<div class="sniff-nat">The edge router has translated this packet\'s inside address (NAT).</div>' : '');
    }

    function add(e) {
      var d = describe(e.hop, e.kind, e.meta);
      var now = (window.performance && performance.now) ? performance.now() : Date.now();
      // W7: NAT is said in words, not by the row's stripe alone.
      var r = {
        no: rows.length + 1, time: ((now - t0) / 1000).toFixed(6), src: addr(e.hop.src), dst: addr(e.hop.dst),
        proto: d.proto, len: d.len, info: d.info + (e.hop.nat ? ' [NAT]' : ''), ttl: e.hop.ttl, nat: !!e.hop.nat, v6: six(e.hop),
        way: (nameOf ? nameOf(e.hop.from) : e.hop.from) + ' → ' + (nameOf ? nameOf(e.hop.to) : e.hop.to), kind: e.kind
      };
      rows.push(r);
      var tr = document.createElement('tr');
      tr.className = 'k-' + e.kind + (r.nat ? ' nat' : '');
      tr.innerHTML = '<td>' + r.no + '</td><td>' + r.time + '</td><td>' + esc(r.src) + '</td><td>' + esc(r.dst) + '</td><td>' +
        esc(r.proto) + '</td><td>' + r.len + '</td><td>' + esc(r.way) + '</td><td>' + esc(r.info) + '</td>';
      var idx = rows.length - 1;
      tr.addEventListener('click', function () { showDetail(idx); });
      var atBottom = scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 4;
      tbody.appendChild(tr);
      root.querySelector('.sniff-empty').classList.add('hidden');
      if (atBottom) scroll.scrollTop = scroll.scrollHeight;
      count();
    }

    function clear() {
      rows = []; selected = -1;
      tbody.innerHTML = '';
      detail.classList.add('hidden');
      root.querySelector('.sniff-empty').classList.remove('hidden');
      t0 = (window.performance && performance.now) ? performance.now() : Date.now();
      count();
    }

    root.querySelector('.sniff-clear').addEventListener('click', clear);
    var cap = { lan: lanId, add: add };
    caps.push(cap);
    return {
      content: root, lan: lanId,
      setLabel: function (t) { root.querySelector('.sniff-filter strong').textContent = t; },
      rows: function () { return rows.slice(); },
      clear: clear,
      dispose: function () { caps = caps.filter(function (c) { return c !== cap; }); }
    };
  }

  NS.sniff = { create: create, describe: describe };
})(window.FlightPath = window.FlightPath || {});
