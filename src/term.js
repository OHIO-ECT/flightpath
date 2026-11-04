/* =====================================================================
   term: a shell for one device. PCs answer like a Linux host; routers
   answer like VyOS, including configuration mode, so the commands on the
   exercise answer sheets work as typed:

     configure
     set protocols static route 172.16.3.0/24 next-hop 172.16.2.1
     commit
     save

   V1: in an IPv6 network, ping -6 and traceroute -6 (ping6, traceroute6)
   go over IPv6, as does a ping to an IPv6 address; a name is looked up
   over IPv4 as before and answered with its AAAA address. A PC has ip -6 a
   and ip -6 route, a router show ipv6 route and, in configuration mode,
   set and delete protocols static route6. Without -6 a name means IPv4,
   so the IPv4 lessons read as they did. V2: in an IPv6 only network every
   trip is IPv6, a name is looked up over IPv6, and the IPv4 configuration
   commands (and OSPF, which is IPv4's) are refused.

   W1: the screen is a log, so a screen reader reads what prints, and while
   a command runs the terminal itself holds focus (the input row is hidden
   then), so Ctrl+C still reaches it from the keyboard.

   Changes made here go through model.js exactly as the Routes tab's do,
   on commit, so the two views always agree. Output is printed as the
   matching packet ball comes home (the hooks), so the text and the
   animation stay in step; a long command shows no prompt until it ends,
   and Ctrl+C ends it early.

   Public API:
     NS.term.create(host, devId, hooks) -> { el, devId, focus(), run(line), text(), dispose() }
       hooks.animatePing(nw, result, job, meta)   -> Promise, plays one echo's (or DNS lookup's) trip
       hooks.animateTrace(nw, hopLine, job, meta) -> Promise, plays one traceroute probe
         meta describes the packet for a sniffer: { proto: 'ICMP', id, seq } | { proto: 'UDP', sport,
         dport, err } | { proto: 'DNS', qid, name, answer }
       hooks.onExit()                      -> optional, 'exit' in a PC's shell
     NS.term.parsePing(args)               -> { count, target, six } or { error }
   ===================================================================== */
(function (NS) {
  'use strict';

  var net = NS.net;
  var addr = function (n) { return n === null || n === undefined ? '?' : NS.engine.fmt(n); };
  function isV6Literal(s) { return s.indexOf(':') >= 0 && /^[0-9a-fA-F:]+$/.test(s); }
  var NO_V6 = 'IPv6 is off in this network. Set IPv6 to On or Dual in the menu for an IPv6 network.';
  var ONLY6 = 'This network is IPv6 only: FlightPath takes set and delete protocols static route6 <prefix>/<length> next-hop <address> here, and sets the IPv6 addresses itself.';

  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt !== undefined) e.textContent = txt;
    return e;
  }

  function parsePing(args) {
    var count = 4, target = null, six = false;
    for (var i = 0; i < args.length; i++) {
      if (args[i] === '-6') six = true;
      else if (args[i] === '-4') six = false;
      else if (args[i] === '-c') {
        var n = parseInt(args[++i], 10);
        if (!(n >= 1 && n <= 50)) return { error: 'ping: invalid count of packets to transmit: \'' + (args[i] || '') + '\'' };
        count = n;
      } else if (args[i].charAt(0) === '-') {
        return { error: 'ping: option ' + args[i] + ' is not supported here (try ping -c 4 8.8.8.8)' };
      } else if (target === null) target = args[i];
    }
    if (target === null) return { error: 'ping: usage error: Destination address required' };
    return { count: count, target: target, six: six || isV6Literal(target) };
  }

  var CLIENT_HELP = [
    'Commands on this PC:',
    '  ping <address or name>         4 echo requests (ping -c 10 ... for more)',
    '  traceroute <address or name>   the routers on the way',
    '  ip a                           this PC\'s address, from DHCP',
    '  ip route                       this PC\'s routes (its gateway is the default)',
    '  nslookup <name>                look a name up through the DNS server',
    '  cat /etc/resolv.conf           the DNS server DHCP handed out',
    '  clear                          clear the screen',
    'Try: ping 8.8.8.8, traceroute 8.8.8.8, ping google.com'
  ];
  var CLIENT_HELP6 = [
    'IPv6 (this network has it):',
    '  ping -6 <address or name>      echo requests over IPv6 (ping6 too)',
    '  traceroute -6 <address or name>  the routers on the way, over IPv6 (traceroute6 too)',
    '  ip -6 a                        this PC\'s IPv6 addresses: SLAAC and link-local',
    '  ip -6 route                    its IPv6 routes, from its router\'s advertisements',
    'Try: ping -6 2001:4860:4860::8888, traceroute -6 google.com'
  ];

  var ROUTER_HELP = [
    'Operational mode:',
    '  show ip route                  the route table (C connected, S static, > selected, * installed)',
    '  show interfaces                interface addresses',
    '  show configuration commands    this router\'s configuration as set commands',
    '  show ip ospf neighbor          OSPF neighbours, and whether OSPF is running',
    '  show ip ospf route             what OSPF has learned, and from where',
    '  ping / traceroute <dest>       as on a PC',
    '  configure                      enter configuration mode',
    'Configuration mode:',
    '  set protocols static route <network>/<prefix> next-hop <address>',
    '  delete protocols static route <network>/<prefix> [next-hop <address>]',
    '  set interfaces ethernet <ethN> address <address>/<prefix>',
    '  set system name-server <address>',
    '  set protocols ospf area 0 network <network>/<prefix>   put the interfaces on that network into OSPF',
    '  set protocols ospf default-information originate [always]   share this router\'s default route',
    '  set protocols ospf interface <ethN> passive   advertise it, but form no neighbours on it',
    '  set protocols ospf parameters router-id <address>',
    '  delete protocols ospf ...      (delete protocols ospf removes OSPF altogether)',
    '  commit                         apply the changes',
    '  save                           save them (to config.boot, as VyOS does)',
    '  compare                        what you have changed but not committed',
    '  exit                           leave configuration mode (exit discard drops uncommitted changes)',
    '  run <command>                  an operational command, like run show ip route'
  ];
  var ROUTER_HELP6 = [
    'IPv6 (this network has it):',
    '  show ipv6 route                the IPv6 route table',
    '  ping -6 / traceroute -6 <dest>  over IPv6',
    '  set protocols static route6 <prefix>/<length> next-hop <address>   (::/0 is the default route)',
    '  delete protocols static route6 <prefix>/<length> [next-hop <address>]',
    '  The IPv6 addresses are set for you: a router\'s ports are ::1 on its LANs, ::2 and up toward its uplink.'
  ];

  function create(host, devId, hooks) {
    var root = el('div', 'terminal');
    var screen = el('div', 'screen');
    var row = el('div', 'input-row');
    var prompt = el('span', 'prompt');
    var input = el('input', 'input');
    input.type = 'text';
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('spellcheck', 'false');
    input.setAttribute('aria-label', NS.model.effective().devById[devId].name + ' command line');
    screen.setAttribute('role', 'log');
    screen.setAttribute('aria-label', NS.model.effective().devById[devId].name + ' output');
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', NS.model.effective().devById[devId].name + ' terminal');
    row.appendChild(prompt); row.appendChild(input);
    root.appendChild(screen); root.appendChild(row);
    host.appendChild(root);

    var history = [], hIdx = -1, job = null;
    var cfg = false, pending = [];

    function nw() { return NS.model.effective(); }
    // V2: an IPv6 only network is IPv6's face itself; has6 is true in it and in a dual stack one.
    function only6() { return nw().family === 6; }
    function has6() { return only6() || !!nw().v6; }
    function dev() { return nw().devById[devId]; }
    function isRouter() { return dev().type === 'router'; }

    function print(text, cls) {
      var line = el('span', 'ln' + (cls ? ' ' + cls : ''), text === '' ? ' ' : text);
      screen.appendChild(line);
      screen.scrollTop = screen.scrollHeight;
    }
    function printLines(lines) { lines.forEach(function (l) { print(l.text, l.cls); }); }

    function promptParts() {
      var d = dev();
      if (d.type === 'router') return { user: 'vyos@' + d.name, path: cfg ? '' : ':~', sign: cfg ? '# ' : '$ ' };
      return { user: 'student@' + d.name, path: ':~', sign: '$ ' };
    }

    function drawPrompt() {
      var p = promptParts();
      prompt.textContent = '';
      prompt.appendChild(el('span', 'p-user', p.user));
      if (p.path) { prompt.appendChild(el('span', 'p-colon', ':')); prompt.appendChild(el('span', 'p-path', '~')); }
      prompt.appendChild(el('span', 'p-dollar', p.sign));
    }

    function echo(line) {
      var p = promptParts();
      if (cfg) print('[edit]', 'dim');
      print(p.user + (p.path ? p.path : '') + p.sign + line, 'prompt-line');
    }

    function busy(on) {
      var had = document.activeElement === input;
      root.classList.toggle('busy', on);
      root.setAttribute('aria-label', dev().name + ' terminal' + (on ? ', a command is running: Ctrl+C stops it' : ''));
      if (on && had) root.focus({ preventScroll: true });
      if (!on) { drawPrompt(); input.focus(); }
    }

    function sleep(ms, j) {
      return new Promise(function (res) {
        var t = setTimeout(function () { res(); }, ms);
        if (j) j.wake = function () { clearTimeout(t); res(); };
      });
    }

    function start() { job = { aborted: false }; busy(true); return job; }
    function finish() { job = null; busy(false); }

    // ---- name lookups, ping, traceroute ----------------------------------------
    // A name is looked up first, and the DNS query and its answer ride the
    // wires like any other packet (so a sniffer sees them). Resolves to the
    // address, or null once the failure has been printed.
    var ids = NS.rng.fnv1a(devId) & 0x7FFF;
    function nextId() { ids = (ids + 1) & 0xFFFF; return ids; }

    function lookup(cmd, target, j, six) {
      var n = nw(), r = NS.engine.resolve(n, devId, target, six);
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(target) || isV6Literal(target)) {
        if (r.error === 'family') { print(cmd + ': ' + target + ': Address family for hostname not supported', 'err'); return Promise.resolve(null); }
        if (r.ip === undefined) { print(cmd + ': ' + target + ': Name or service not known', 'err'); return Promise.resolve(null); }
        return Promise.resolve(r.ip);
      }
      var d = dev();
      var trip = (d.dns === null || d.dns === undefined) ? Promise.resolve()
        : hooks.animatePing(n, NS.engine.ping(n, devId, d.dns), j, { proto: 'DNS', qid: nextId(), name: target, answer: r.ip, qtype: six ? 'AAAA' : 'A' });
      return trip.then(function () {
        if (j.aborted) return null;
        if (r.ip !== undefined) return r.ip;
        if (cmd === 'nslookup') return { failed: r.error };
        if (r.error === 'unreachable' || r.error === 'nodns') print(cmd + ': ' + target + ': Temporary failure in name resolution', 'err');
        else print(cmd + ': ' + target + ': Name or service not known', 'err');
        return null;
      });
    }

    // V1: the face a trip runs on, the IPv6 one for an IPv6 trip.
    function face(six) { return only6() ? nw() : six ? nw().v6 : nw(); }

    function ping(args, six) {
      var p = parsePing(args);
      if (p.error) { print(p.error, 'err'); return Promise.resolve(); }
      six = six || p.six || only6();
      if (six && !has6()) { print('ping: ' + p.target + ': ' + NO_V6, 'err'); return Promise.resolve(); }
      var j = start();
      var id = nextId();
      var ip, tx = 0, rx = 0, errs = 0, times = [];
      function one(seq) {
        if (j.aborted || seq > p.count) return Promise.resolve();
        var n = face(six), res = NS.engine.ping(n, devId, ip);
        tx++;
        return hooks.animatePing(n, res, j, { proto: six ? 'ICMPv6' : 'ICMP', type: 'echo', id: id, seq: seq }).then(function () {
          if (j.aborted) return;
          if (res.status === 'reply') {
            rx++; times.push(res.rtt);
            print('64 bytes from ' + addr(ip) + ': icmp_seq=' + seq + ' ttl=' + res.ttl + ' time=' + res.rtt.toFixed(res.rtt < 10 ? 3 : 1) + ' ms', 'ok');
          } else if (res.status === 'net-unreach') {
            errs++; print('From ' + addr(res.from) + ' icmp_seq=' + seq + (six ? ' Destination unreachable: No route' : ' Destination Net Unreachable'), 'err');
          } else if (res.status === 'host-unreach' || res.status === 'local-host-unreach') {
            errs++; print('From ' + addr(res.from) + ' icmp_seq=' + seq + (six ? ' Destination unreachable: Address unreachable' : ' Destination Host Unreachable'), 'err');
          } else if (res.status === 'ttl') {
            errs++; print('From ' + addr(res.from) + ' icmp_seq=' + seq + (six ? ' Time exceeded: Hop limit' : ' Time to live exceeded'), 'warn');
          }
          return sleep(seq < p.count ? 260 : 0, j);
        }).then(function () { return one(seq + 1); });
      }
      return lookup('ping', p.target, j, six).then(function (found) {
        if (found === null) { finish(); return; }
        ip = found;
        if (NS.engine.ping(face(six), devId, ip).status === 'no-route') {
          print('ping: connect: Network is unreachable', 'err');
          finish();
          return;
        }
        print(six ? 'PING ' + p.target + ' (' + addr(ip) + ') 56 data bytes' : 'PING ' + p.target + ' (' + addr(ip) + ') 56(84) bytes of data.');
        return one(1).then(function () {
          if (j.aborted) print('^C');
          print('');
          print('--- ' + p.target + ' ping statistics ---');
          var loss = tx ? Math.round((tx - rx) * 100 / tx) : 0;
          print(tx + ' packets transmitted, ' + rx + ' received, ' + (errs ? '+' + errs + ' errors, ' : '') + loss +
                '% packet loss, time ' + Math.max(0, (tx - 1) * 1000 + 3) + 'ms', loss ? (rx ? 'warn' : 'err') : 'ok');
          if (rx) {
            var mn = Math.min.apply(null, times), mx = Math.max.apply(null, times);
            var avg = times.reduce(function (a, b) { return a + b; }, 0) / times.length;
            var md = Math.sqrt(times.reduce(function (a, b) { return a + (b - avg) * (b - avg); }, 0) / times.length);
            print('rtt min/avg/max/mdev = ' + [mn, avg, mx, md].map(function (x) { return x.toFixed(3); }).join('/') + ' ms');
          }
          finish();
        });
      });
    }

    function traceroute(args, six) {
      var target = args.filter(function (a) { return a.charAt(0) !== '-'; })[0];
      if (!target) { print('Usage: traceroute <host>', 'err'); return Promise.resolve(); }
      six = six || args.indexOf('-6') >= 0 || isV6Literal(target) || only6();
      if (six && !has6()) { print('traceroute: ' + target + ': ' + NO_V6, 'err'); return Promise.resolve(); }
      var j = start();
      var sport = 40000 + (nextId() % 20000);
      return lookup('traceroute', target, j, six).then(function (ip) {
        if (ip === null) { finish(); return; }
        print('traceroute to ' + target + ' (' + addr(ip) + '), 30 hops max, ' + (six ? '80' : '60') + ' byte packets');
        var n0 = face(six), res = NS.engine.trace(n0, devId, ip);
        if (res.status === 'no-route' || res.status === 'local-host-unreach') {
          print('connect: Network is unreachable', 'err');
          finish();
          return;
        }
        var i = 0;
        function next() {
          if (j.aborted || i >= res.hops.length) return Promise.resolve();
          var h = res.hops[i++];
          var meta = { proto: 'UDP', sport: sport, dport: 33434 + (h.ttl - 1) * 3,
                       err: h.mark === '!N' ? 'net-unreach' : h.mark === '!H' ? 'host-unreach' : 'ttl' };
          return hooks.animateTrace(n0, h, j, meta).then(function () {
            if (j.aborted) return;
            var num = (h.ttl < 10 ? ' ' : '') + h.ttl + '  ';
            if (!h.ok) print(num + '* * *', 'dim');
            else {
              var m = h.mark ? ' ' + h.mark : '';
              print(num + addr(h.ip) + ' (' + addr(h.ip) + ')  ' + h.rtt.map(function (t) { return t.toFixed(3) + ' ms' + m; }).join('  '),
                    h.mark ? 'err' : (h.ip === ip ? 'ok' : ''));
            }
            return next();
          });
        }
        return next().then(function () {
          if (j.aborted) print('^C');
          else if (res.status === 'silent') {
            print('(no answers from here on: FlightPath stops after three silent hops; a real traceroute keeps printing * * * up to hop 30)', 'dim');
          }
          finish();
        });
      });
    }

    function nslookup(args) {
      var name = args[0];
      if (!name) { print('Usage: nslookup <name>', 'err'); return Promise.resolve(); }
      var d = dev(), j = start();
      return lookup('nslookup', name, j, only6()).then(function (r) {
        if (j.aborted) { print('^C'); finish(); return; }
        if (r && r.failed && (r.failed === 'unreachable' || r.failed === 'nodns')) {
          print(';; communications error to ' + addr(d.dns) + '#53: timed out', 'err');
          print(';; no servers could be reached', 'err');
          finish();
          return;
        }
        print('Server:\t\t' + addr(d.dns));
        print('Address:\t' + addr(d.dns) + '#53');
        print('');
        if (r === null || (r && r.failed)) { print('** server can' + "'" + 't find ' + name + ': NXDOMAIN', 'err'); finish(); return; }
        print('Non-authoritative answer:');
        print('Name:\t' + name);
        print('Address: ' + addr(r), 'ok');
        var r6 = nw().v6 && NS.engine.resolve(nw(), devId, name, true);
        if (r6 && r6.ip !== undefined) { print('Name:\t' + name); print('Address: ' + addr(r6.ip), 'ok'); }
        finish();
      });
    }

    // ---- router configuration mode ---------------------------------------------
    // O1: the OSPF commands, in VyOS 1.4's form (1.3's passive-interface too).
    function ospfCmd(words, del) {
      var w = words.map(function (x) { return x.replace(/'/g, ''); }), text = words.join(' ');
      if (del && w.length === 3) return { op: 'ospf-clear', text: text };
      if (w[3] === 'area' && w[4] && w[5] === 'network' && w[6] && w.length === 7) {
        var d = NS.model.parseDest(w[6]);
        if (d.error) return { error: d.error };
        return { op: 'ospf-net', area: w[4], net: w[6], on: !del, text: text };
      }
      if (w[3] === 'default-information' && (del || (w[4] === 'originate' && (w.length === 5 || (w.length === 6 && w[5] === 'always'))))) {
        return { op: 'ospf-orig', mode: del ? '' : (w[5] ? 'always' : 'on'), text: text };
      }
      if (w[3] === 'interface' && w[4] && w[5] === 'passive' && w.length === 6) return { op: 'ospf-passive', ifc: w[4], on: !del, text: text };
      if (w[3] === 'passive-interface' && w[4] && w.length === 5) return { op: 'ospf-passive', ifc: w[4], on: !del, text: text };
      if (w[3] === 'parameters' && w[4] === 'router-id' && (del || (w[5] && w.length === 6))) return { op: 'ospf-rid', rid: del ? '' : w[5], text: text };
      return null;
    }

    function cfgSet(words) {
      if (only6() && !(words[1] === 'protocols' && words[2] === 'static' && words[3] === 'route6')) { print('  ' + ONLY6, 'err'); return; }
      if (words[1] === 'protocols' && words[2] === 'ospf') {
        var o = ospfCmd(words, false);
        if (o && o.error) { print('  Invalid value: ' + o.error, 'err'); return; }
        if (o) { pending.push(o); return; }
        print('  Configuration path: [' + words.slice(1).join(' ') + '] is not valid', 'err');
        print('  FlightPath knows: set protocols ospf area <n> network <net>/<p>, default-information originate [always], interface <ethN> passive, parameters router-id <addr>', 'dim');
        return;
      }
      // V1: set protocols static route6 X next-hop Y
      if (words[1] === 'protocols' && words[2] === 'static' && words[3] === 'route6') {
        if (!has6()) { print('  ' + NO_V6, 'err'); return; }
        if (words[5] !== 'next-hop' || !words[6] || words.length !== 7) {
          print('  Configuration path: [' + words.slice(1).join(' ') + '] is not valid', 'err');
          print('  FlightPath knows: set protocols static route6 <prefix>/<length> next-hop <address>', 'dim');
          return;
        }
        var d6 = NS.model.parseDest6(words[4]);
        if (d6.error) { print('  Invalid value: ' + d6.error, 'err'); return; }
        pending.push({ op: 'add6', dest: words[4], via: words[6], text: words.join(' ') });
        return;
      }
      // set protocols static route X next-hop Y
      if (words[1] === 'protocols' && words[2] === 'static' && words[3] === 'route' && words[5] === 'next-hop' && words[6] && words.length === 7) {
        var d = NS.model.parseDest(words[4]);
        if (d.error) { print('  Invalid value: ' + d.error, 'err'); return; }
        pending.push({ op: 'add', dest: words[4], via: words[6], text: words.join(' ') });
        return;
      }
      if (words[1] === 'interfaces' && words[2] === 'ethernet' && words[4] === 'address' && words[5] && isV6Literal(words[5].replace(/'/g, '').split('/')[0])) {
        print('  FlightPath sets the IPv6 addresses itself; set interfaces ... address takes an IPv4 address here.', 'err');
        return;
      }
      if (words[1] === 'interfaces' && words[2] === 'ethernet' && words[4] === 'address' && words[5] && words.length === 6) {
        var h = NS.model.parseHost(words[5].replace(/'/g, ''));
        if (h.error) { print('  Invalid value: ' + h.error, 'err'); return; }
        if (!dev().ifaces.some(function (f) { return f.name === words[3]; })) { print('  Configuration path: [interfaces ethernet ' + words[3] + '] is not valid: there is no ' + words[3] + ' on ' + dev().name, 'err'); return; }
        pending.push({ op: 'iface', ifc: words[3], addr: words[5].replace(/'/g, ''), text: words.join(' ') });
        return;
      }
      if (words[1] === 'system' && words[2] === 'name-server' && words[3] && words.length === 4) {
        pending.push({ op: 'dns', addr: words[3].replace(/'/g, ''), text: words.join(' ') });
        return;
      }
      print('  Configuration path: [' + words.slice(1).join(' ') + '] is not valid', 'err');
      print('  FlightPath knows: set protocols static route <net>/<p> next-hop <addr>, set protocols ospf ..., set interfaces ethernet <ethN> address <addr>/<p>, set system name-server <addr>' +
            (has6() ? ', set protocols static route6 <prefix>/<length> next-hop <addr>' : ''), 'dim');
    }

    function cfgDelete(words) {
      if (only6() && !(words[1] === 'protocols' && words[2] === 'static' && words[3] === 'route6')) { print('  ' + ONLY6, 'err'); return; }
      if (words[1] === 'protocols' && words[2] === 'ospf') {
        var o = ospfCmd(words, true);
        if (o && o.error) { print('  Invalid value: ' + o.error, 'err'); return; }
        if (o) { pending.push(o); return; }
        print('  Nothing to delete at [' + words.slice(1).join(' ') + ']', 'err');
        return;
      }
      if (words[1] === 'protocols' && words[2] === 'static' && words[3] === 'route6' && words[4] &&
          (words.length === 5 || (words[5] === 'next-hop' && words[6] && words.length === 7))) {
        if (!has6()) { print('  ' + NO_V6, 'err'); return; }
        var d6 = NS.model.parseDest6(words[4]);
        if (d6.error) { print('  Invalid value: ' + d6.error, 'err'); return; }
        pending.push({ op: 'del6', dest: words[4], via: words[6] || null, text: words.join(' ') });
        return;
      }
      if (words[1] === 'protocols' && words[2] === 'static' && words[3] === 'route' && words[4] &&
          (words.length === 5 || (words[5] === 'next-hop' && words[6] && words.length === 7))) {
        var d = NS.model.parseDest(words[4]);
        if (d.error) { print('  Invalid value: ' + d.error, 'err'); return; }
        pending.push({ op: 'del', dest: words[4], via: words[6] || null, text: words.join(' ') });
        return;
      }
      if (words[1] === 'interfaces' && words[2] === 'ethernet' && words[4] === 'address' && words[3]) {
        pending.push({ op: 'iface', ifc: words[3], addr: '', text: words.join(' ') });
        return;
      }
      print('  Nothing to delete at [' + words.slice(1).join(' ') + ']', 'err');
    }

    function commit() {
      if (!pending.length) { print('No configuration changes to commit', 'dim'); return; }
      var errors = 0;
      pending.forEach(function (c) {
        var r = { ok: true };
        if (c.op === 'add') {
          var dst = NS.model.parseDest(c.dest);
          if (dst.network === 0 && dst.prefix === 0 && NS.model.routes(devId).some(function (x) { return x.prefix === 0; })) {
            print('  ' + c.text, 'dim');
            print('  ' + dev().name + ' already has a default route. Delete it first: delete protocols static route 0.0.0.0/0', 'err');
            errors++; return;
          }
          r = NS.model.addRoute(devId, c.dest, c.via);
          if (r.warn) print('  ' + r.warn, 'warn');
        } else if (c.op === 'del') {
          var dd = NS.model.parseDest(c.dest), via = c.via ? net.parseAddr(c.via) : undefined, hit = 0;
          NS.model.routes(devId).slice().forEach(function (x) {
            if (x.network === dd.network && x.prefix === dd.prefix && (via === undefined || x.via === via)) {
              NS.model.removeRoute(devId, x.network, x.prefix, x.via); hit++;
            }
          });
          if (!hit) r = { error: 'Nothing to delete: there is no static route ' + c.dest + (c.via ? ' next-hop ' + c.via : '') };
        } else if (c.op === 'add6') {
          r = NS.model.addRoute6(devId, c.dest, c.via);
          if (r.warn) print('  ' + r.warn, 'warn');
        } else if (c.op === 'del6') {
          var d6 = NS.model.parseDest6(c.dest), via6, hit6 = 0;
          try { via6 = c.via ? NS.net6.parse(c.via) : undefined; } catch (e) { via6 = null; }
          NS.model.routes6(devId).slice().forEach(function (x) {
            if (x.network === d6.network && x.prefix === d6.prefix && (via6 === undefined || x.via === via6)) {
              NS.model.removeRoute6(devId, x.network, x.prefix); hit6++;
            }
          });
          if (!hit6) r = { error: 'Nothing to delete: there is no static route6 ' + c.dest + (c.via ? ' next-hop ' + c.via : '') };
        } else if (c.op === 'iface') {
          r = NS.model.setIface(devId, c.ifc, c.addr);
        } else if (c.op === 'dns') {
          r = NS.model.setDns(devId, c.addr);
        } else if (c.op === 'ospf-net') {
          r = NS.model.ospfNet(devId, c.area, c.net, c.on);
        } else if (c.op === 'ospf-orig') {
          r = NS.model.ospfOriginate(devId, c.mode);
        } else if (c.op === 'ospf-passive') {
          r = NS.model.ospfPassive(devId, c.ifc, c.on);
        } else if (c.op === 'ospf-rid') {
          r = NS.model.ospfRouterId(devId, c.rid);
        } else if (c.op === 'ospf-clear') {
          r = NS.model.ospfClear(devId);
        }
        if (r.error) { print('  ' + c.text, 'dim'); print('  ' + r.error, 'err'); errors++; }
      });
      pending = [];
      if (errors) print('Commit failed for ' + errors + ' change' + (errors > 1 ? 's' : '') + '; the rest were applied', 'err');
    }

    // ---- dispatch ------------------------------------------------------------------
    function runOp(words, line) {
      // 'run' belongs to configure mode, but students type it from habit.
      if (words[0] === 'run' && words.length > 1) { words = words.slice(1); line = words.join(' '); }
      var c = words[0], d = dev();
      if (c === 'ping') return ping(words.slice(1));
      if (c === 'ping6') return ping(words.slice(1), true);
      if (c === 'traceroute' || c === 'tracepath') return traceroute(words.slice(1));
      if (c === 'traceroute6' || c === 'tracepath6') return traceroute(words.slice(1), true);
      if (c === 'clear') { screen.textContent = ''; return; }
      if (c === 'history') { history.slice().reverse().forEach(function (h, i) { print('  ' + (i + 1) + '  ' + h); }); return; }
      if (c === 'help' || c === '?') {
        var help = d.type === 'router' ? ROUTER_HELP : CLIENT_HELP;
        // V2: with no IPv4, the IPv4 configuration lines and suggestions would only mislead.
        if (only6()) help = help.filter(function (t) { return !/^Try:|protocols static route |protocols ospf|show ip ospf|interfaces ethernet|name-server|delete protocols/.test(t.trim()); });
        if (has6()) help = help.concat(d.type === 'router' ? ROUTER_HELP6 : CLIENT_HELP6);
        help.forEach(function (t) { print(only6() && /^IPv6 \(/.test(t) ? 'IPv6 (this network is IPv6 only):' : t, 'info'); });
        return;
      }
      if (d.type === 'router') {
        if (c === 'show' && words[1] === 'ip' && words[2] === 'route') { printLines(NS.show.ipRoute(nw(), devId)); return; }
        if (c === 'show' && words[1] === 'ipv6' && words[2] === 'route') {
          if (!has6()) { print(NO_V6, 'err'); return; }
          printLines(NS.show.ipRoute6(nw(), devId)); return;
        }
        if (c === 'show' && words[1] === 'ip' && words[2] === 'ospf') {
          if (words[3] === 'route') { printLines(NS.show.ospfRoute(nw(), devId)); return; }
          printLines(NS.show.ospfNeighbor(nw(), devId)); return;
        }
        if (c === 'show' && (words[1] === 'interfaces' || words[1] === 'interface')) { printLines(NS.show.interfaces(nw(), devId)); return; }
        if (c === 'show' && words[1] === 'configuration') { printLines(NS.show.config(nw(), devId)); return; }
        if (c === 'configure' || c === 'conf') { cfg = true; return; }
        if (c === 'set' || c === 'delete' || c === 'commit') {
          print('Invalid command: ' + c + ' [' + (words[1] || '') + ']', 'err');
          print('Configuration commands work after: configure', 'dim');
          return;
        }
        if (c === 'exit') { print('Use the window\'s close button to leave ' + d.name + '.', 'dim'); return; }
        print('Invalid command: ' + line, 'err');
        print('Type help for the commands FlightPath knows.', 'dim');
        return;
      }
      // V1: ip -6 a, ip -6 route (ip -4 is the plain one).
      if (c === 'ip' && (words[1] === '-6' || words[1] === '-4')) {
        var v6 = words[1] === '-6';
        words = [c].concat(words.slice(2));
        if (v6 && !has6()) { print(NO_V6, 'err'); return; }
        if (v6 && (words[1] === 'r' || words[1] === 'route')) { printLines(NS.show.ipRoute6Linux(nw(), devId)); return; }
        if (v6 && (words[1] === 'a' || words[1] === 'addr' || words[1] === 'address')) {
          printLines(NS.show.ipAddr(nw(), devId).filter(function (l) { return !/^\s+(inet |link\/)/.test(l.text) && !/^ {7}valid_lft 86134/.test(l.text); }));
          return;
        }
      }
      if (c === 'ip' && (words[1] === 'a' || words[1] === 'addr' || words[1] === 'address')) { printLines(NS.show.ipAddr(nw(), devId)); return; }
      if (c === 'ip' && (words[1] === 'r' || words[1] === 'route')) { printLines(NS.show.ipRouteLinux(nw(), devId)); return; }
      if (c === 'ifconfig') { printLines(NS.show.ifconfig(nw(), devId)); return; }
      if ((c === 'route' && words[1] === '-n') || (c === 'netstat' && words[1] === '-rn')) {
        printLines(NS.show.ipRouteLinux(nw(), devId)); return;
      }
      if (c === 'nslookup' || c === 'dig' || c === 'host') return nslookup(words.slice(1));
      if (c === 'cat' && words[1] === '/etc/resolv.conf') { printLines(NS.show.resolvConf(nw(), devId)); return; }
      if (c === 'hostname') { print(d.name); return; }
      if (c === 'tracert') { print('tracert is the Windows name; on Linux it is traceroute.', 'dim'); return traceroute(words.slice(1)); }
      if (c === 'ipconfig') { print('ipconfig is the Windows name; on Linux use ip a.', 'dim'); printLines(NS.show.ipAddr(nw(), devId)); return; }
      if (c === 'exit') { if (hooks.onExit) hooks.onExit(); return; }
      print(c + ': command not found', 'err');
      print('Type help for the commands on this PC.', 'dim');
    }

    function runCfg(words, line) {
      var c = words[0];
      if (c === 'set') { cfgSet(words); return; }
      if (c === 'delete') { cfgDelete(words); return; }
      if (c === 'commit') { commit(); return; }
      if (c === 'save') { print('Saving configuration to \'/config/config.boot\'...'); print('Done', 'ok'); return; }
      if (c === 'compare') {
        if (!pending.length) { print('No changes between working and active configurations.', 'dim'); return; }
        pending.forEach(function (x) {
          var minus = x.op === 'del' || x.op === 'del6' || x.addr === '' || x.on === false || x.op === 'ospf-clear' || x.mode === '' || x.rid === '';
          print((minus ? '- ' : '+ ') + x.text, minus ? 'err' : 'ok');
        });
        return;
      }
      if (c === 'discard') { pending = []; print('Changes have been discarded', 'dim'); return; }
      if (c === 'exit') {
        if (words[1] === 'discard') { pending = []; cfg = false; return; }
        if (pending.length) { print('Cannot exit: configuration modified.', 'err'); print('Use \'exit discard\' to discard the changes and exit.', 'dim'); return; }
        cfg = false; print('exit'); return;
      }
      if (c === 'run') return runOp(words.slice(1), words.slice(1).join(' '));
      if (c === 'show' || c === 'ping' || c === 'traceroute' || c === 'ping6' || c === 'traceroute6') {
        print('(in configure mode VyOS wants: run ' + line + ')', 'dim');
        if (c === 'show' && words[1] !== 'ip' && words[1] !== 'ipv6' && words[1] !== 'interfaces') { printLines(NS.show.config(nw(), devId)); return; }
        return runOp(words, line);
      }
      if (c === 'help' || c === '?' || c === 'clear') return runOp(words, line);
      print('Invalid command: [' + line + ']', 'err');
    }

    function run(line) {
      line = String(line || '').trim();
      echo(line);
      if (!line) return Promise.resolve();
      history.unshift(line); if (history.length > 100) history.pop();
      hIdx = -1;
      var words = line.split(/\s+/);
      var r = cfg ? runCfg(words, line) : runOp(words, line);
      drawPrompt();
      return Promise.resolve(r);
    }

    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { var v = input.value; input.value = ''; run(v); ev.preventDefault(); return; }
      if (ev.key === 'ArrowUp') { if (hIdx < history.length - 1) { hIdx++; input.value = history[hIdx]; } ev.preventDefault(); return; }
      if (ev.key === 'ArrowDown') { if (hIdx > 0) { hIdx--; input.value = history[hIdx]; } else { hIdx = -1; input.value = ''; } ev.preventDefault(); return; }
      if (ev.key === 'c' && ev.ctrlKey && !input.value) { echo('^C'); ev.preventDefault(); return; }
      if (ev.key === 'l' && ev.ctrlKey) { screen.textContent = ''; ev.preventDefault(); }
    });
    root.addEventListener('keydown', function (ev) {
      if (job && ev.key === 'c' && ev.ctrlKey) { job.aborted = true; if (job.wake) job.wake(); ev.preventDefault(); }
    });
    root.setAttribute('tabindex', '-1');
    root.addEventListener('mouseup', function () {
      if (!window.getSelection || !String(window.getSelection())) { if (!job) input.focus(); else root.focus(); }
    });

    drawPrompt();
    print(dev().type === 'router'
      ? 'VyOS on ' + dev().name + '. Type help for the commands FlightPath knows.'
      : 'Linux on ' + dev().name + '. Type help for the commands, or try: ping ' + (only6() ? '2001:4860:4860::8888' : '8.8.8.8'), 'dim');

    return {
      el: root, devId: devId,
      focus: function () { if (job) root.focus(); else input.focus(); },
      run: run,
      busy: function () { return !!job; },
      abort: function () { if (job) { job.aborted = true; if (job.wake) job.wake(); } },
      text: function () { return Array.prototype.map.call(screen.children, function (c) { return c.textContent; }).join('\n'); },
      dispose: function () { if (job) job.aborted = true; if (root.parentNode) root.parentNode.removeChild(root); }
    };
  }

  NS.term = { create: create, parsePing: parsePing };
})(window.FlightPath = window.FlightPath || {});
