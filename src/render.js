/* =====================================================================
   render: pure. The effective network in, SVG and HTML out. No handlers,
   no state; ui.js owns interaction and calls draw() again after every
   change. The look is ENE's: pastel LAN boxes behind the wires, the
   wires behind the icons (so a packet ball slips under an icon as it
   arrives), interface names beside each router port, and each device's
   name on top of everything (U2), where nothing can cover it.

   Everything drawn into the SVG is ASCII (the Izzy rule, so a PNG or PDF
   export survives), which is why a range reads "a to b".

   V1: in an IPv6 network (nw.v6) a router's port label has a third line,
   its IPv6 interface ID (::1 is the LAN's prefix and ::1), a LAN's usual
   text has an IPv6 Network line (and its box grows to hold it), and the
   cards and the IP Grid carry the IPv6 numbers. The fields {cidr6} and
   {gateway6} put them in a LAN's own text; a line with one shows only in
   an IPv6 network. V2: in an IPv6 only network (family 6) a port's second
   line is its interface ID, a LAN's usual text is its IPv6 network and
   gateway, and the IPv4 fields ({first}, {mask} and the rest) are empty.

   W3: for a screen reader each device is named with what it is (R1, edge
   router; PC3, PC) and described by a <desc> of its ports, each LAN is an
   image labelled with its name and its lines, and the wires, the balls and
   the labels (drawn again in the names) are hidden from it. W16: each wire
   also takes focus, after the devices (layers.wires, drawn last), named
   "Wire from R2 eth5 to PC3 eth0, on LAN3".

   Public API:
     NS.render.svgEl(tag, attrs)        -> an SVG element
     NS.render.draw(layers, nw, opts)   -> fills layers { lans, links, devices, labels, wires };
                                           opts { selected, highlight, sniffed (LAN ids) };
                                           wires (W16) is optional (the Scenario Builder has none)
     NS.render.wireName(nw, link)       -> a wire's name for a screen reader (W16)
     NS.render.kindOf(nw, dev)          -> what a device is, in words ('edge router', 'PC' ...)
     NS.render.center(nw, id)           -> { x, y } of a device's icon
     NS.render.nameSpots(nw)            -> { devId: { x, y, anchor } } where each name is drawn,
                                           from the icon: the student's spot, the scenario's (nameAt),
                                           or the automatic one
     NS.render.lanName(lan)             -> { x, y, anchor, ty } where a LAN's name (and its title, at ty) is drawn
     NS.render.TEXT                     -> { POS, FONTS, SIZES, NAME_SIZE, LAN_SIZE, FIELDS, INFO_SIZES, INFO_SIZE,
                                           ALIGNS }: the name positions, fonts and sizes a scenario's text
                                           may take (A4, ENE's pickers), and a LAN's number fields (A6)
     NS.render.lanTemplate(lan)         -> the LAN's text lines, fields in braces ({cidr}, {first} ...)
     NS.render.fill(line, values)       -> a template line with its fields filled in
     NS.render.bounds(nw)               -> { x, y, w, h } around everything drawn
     NS.render.iconFor(dev)             -> the image URL for a device
     NS.render.tipHtml(nw, id)          -> the hover card's HTML for a device
     NS.render.lanTipHtml(nw, lanId)    -> the hover card's HTML for a wire
     NS.render.gridHtml(grid, grid6)    -> the IP Grid tables (model.ipGrid()); in a grid network
                                           (G1) the student's editable grid; grid6 (model.ipGrid6(), V1)
                                           adds the IPv6 table, and with grid null (V2) is the only one
     NS.render.esc(text)                -> HTML-escaped text
     NS.render.SIZE                     -> icon sizes by device type
   ===================================================================== */
(function (NS) {
  'use strict';

  var net = NS.net;
  var SVGNS = 'http://www.w3.org/2000/svg';
  var SIZE = { router: { w: 66, h: 66 }, client: { w: 64, h: 64 }, cloud: { w: 124, h: 74 } };

  function svgEl(tag, attrs) {
    var e = document.createElementNS(SVGNS, tag);
    if (attrs) for (var k in attrs) if (attrs[k] !== null && attrs[k] !== undefined) e.setAttribute(k, attrs[k]);
    return e;
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function addr(n) { return n === null || n === undefined ? '?' : typeof n === 'bigint' ? NS.net6.format(n) : net.formatAddr(n); }

  function iconFor(d) {
    if (d.type === 'router') return 'images/router.png';
    if (d.type === 'cloud') return 'images/cloud.svg';
    var c = d.color === 'gray' ? 'blue' : d.color || 'blue';
    // A server is a PC in all but its look (ENE's server icons).
    if (d.icon === 'server') return 'images/server-' + c + '.svg';
    return 'images/client-' + c + '.png';
  }

  function center(nw, id) {
    var d = nw.devById[id];
    return { x: d.x, y: d.y };
  }

  function clear(g) { while (g.firstChild) g.removeChild(g.firstChild); }

  function text(parent, x, y, str, cls, anchor) {
    var t = svgEl('text', { x: x, y: y, 'class': cls || null, 'text-anchor': anchor || null });
    t.textContent = str;
    parent.appendChild(t);
    return t;
  }

  // ---- A6: a LAN's numbers, as text the author writes ---------------------------------
  // A LAN's lines are a template (infoLines), each field in braces filled in
  // with that network's numbers, so a code's own numbers still show; without
  // one they are the drawn levels' two lines (three on the WAN).
  var FIELDS = ['cidr', 'network', 'prefix', 'first', 'last', 'broadcast', 'mask', 'hosts', 'gateway', 'name', 'cidr6', 'gateway6'];
  var V6_FIELD = /\{(cidr6|gateway6)\}/;

  function lanTemplate(l) {
    if (l.infoLines && l.infoLines.length) return l.infoLines;
    var t = ['Network Number: {cidr}', 'Usable: {first} to {last}'];
    if (l.kind === 'wan') t.push('Gateway (ISP): {gateway}');
    return t;
  }

  function fill(line, v) { return line.replace(/\{(\w+)\}/g, function (m, k) { return k in v ? v[k] : m; }); }

  function lanValues(nw, l) {
    if (nw.family === 6) {
      var g = null;
      nw.devices.forEach(function (d) { d.ifaces.forEach(function (f) { if (f.lan === l.id && (f.role === 'gw' || f.role === 'isp')) g = f.ip; }); });
      var c = addr(l.network) + '/' + l.prefix;
      return { cidr: c, network: addr(l.network), prefix: String(l.prefix), first: '', last: '', broadcast: '', mask: '', hosts: '',
               gateway: addr(g), name: l.id, cidr6: c, gateway6: addr(g) };
    }
    var rg = net.range({ network: l.network, prefix: l.prefix }), gw = null;
    nw.devices.forEach(function (d) {
      d.ifaces.forEach(function (f) { if (f.lan === l.id && (f.role === 'gw' || f.role === 'isp') && f.ip !== null && f.ip !== undefined) gw = f.ip; });
    });
    var v = { cidr: addr(l.network) + '/' + l.prefix, network: addr(l.network), prefix: String(l.prefix), first: addr(rg.usableFirst),
              last: addr(rg.usableLast), broadcast: addr(rg.last), mask: net.maskDotted(l.prefix), hosts: String(rg.usable), gateway: addr(gw), name: l.id };
    var l6 = nw.v6 && nw.v6.lanById[l.id];
    if (l6) {
      var gw6 = null;
      nw.v6.devices.forEach(function (d) { d.ifaces.forEach(function (f) { if (f.lan === l.id && (f.role === 'gw' || f.role === 'isp')) gw6 = f.ip; }); });
      v.cidr6 = addr(l6.network) + '/' + l6.prefix;
      v.gateway6 = addr(gw6);
    }
    return v;
  }

  function lanLines(nw, l) {
    // A1: the Scenario Builder's draft of a network that does not build yet.
    if (l.lines) return l.lines;
    // G1: a LAN the student has not planned yet says what it needs.
    if (l.network === null || l.network === undefined) return ['Network Number: not planned yet', 'Needs ' + l.need + ' addresses'];
    var v = lanValues(nw, l), t = lanTemplate(l), own = !!(l.infoLines && l.infoLines.length), has6 = !!nw.v6 || nw.family === 6;
    if (nw.family === 6 && !own) t = ['IPv6 Network: {cidr6}', (l.kind === 'wan' ? 'Gateway (ISP): ' : 'Gateway: ') + '{gateway6}'];
    else if (nw.v6 && !own) t = t.concat(['IPv6 Network: {cidr6}']);
    return t.filter(function (x) { return has6 || !V6_FIELD.test(x); }).map(function (x) { return fill(x, v); });
  }

  // ---- A4: text style, as ENE's Text style picker sets it ---------------------------
  // A LAN's text or a device's name may carry a font and a size; without
  // them it is drawn as the stylesheet has it (the drawn levels' look). The
  // style goes inline, so it beats the stylesheet. Widths are estimated per
  // font, since this module never measures the DOM.
  var POS = ['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right'];
  var FONTS = { sans: null, serif: "Georgia, 'Times New Roman', serif", mono: "Consolas, 'Courier New', monospace" };
  var FONT_W = { sans: 1, serif: 1.02, mono: 1.18 };
  var SIZES = [12, 14, 17, 20, 24, 28, 32];
  var LAN_SIZE = 17;
  // A6: the numbers' own style: a font, a size, bold, italic, alignment.
  var INFO_SIZES = [11, 13, 15, 17, 20, 24], INFO_SIZE = 15;

  function infoStyle(l) {
    var size = l.infoSize || INFO_SIZE;
    return { font: l.infoFont || null, size: size, step: Math.round(size * 17 / INFO_SIZE), bold: !!l.infoBold, italic: !!l.infoItalic,
             anchor: l.infoAlign === 'center' ? 'middle' : l.infoAlign === 'right' ? 'end' : 'start' };
  }

  function styledInfo(t, st) {
    var css = '';
    if (st.font && FONTS[st.font]) css += 'font-family:' + FONTS[st.font] + ';';
    if (st.size !== INFO_SIZE) css += 'font-size:' + st.size + 'px;';
    if (st.bold) css += 'font-weight:bold;';
    if (st.italic) css += 'font-style:italic;';
    if (css) t.setAttribute('style', css);
    return t;
  }

  function styled(t, font, size, base) {
    var css = '';
    if (font && FONTS[font]) css += 'font-family:' + FONTS[font] + ';';
    if (size && size !== base) css += 'font-size:' + size + 'px;';
    if (css) t.setAttribute('style', css);
    return t;
  }

  function wide(font, size, glyph, base) { return glyph * (FONT_W[font] || 1) * (size || base) / base; }

  function lanScale(l) { return (l.fontSize || LAN_SIZE) / LAN_SIZE; }

  // A LAN's name sits in its top corner, or (nameBottom, G2) its bottom
  // corner with the title above it, where the top edge carries port labels;
  // or (namePos, A4) in one of ENE's nine positions in the box, which follow
  // it when it is resized; or (nameAt, A1) where the author dragged it. The
  // title goes under the name, but above it for nameBottom.
  function lanName(l) {
    var b = l.box, s = l.fontSize || LAN_SIZE, k = s / LAN_SIZE, line = Math.round(17 * k);
    var top = b[1] + 24 + Math.round((s - LAN_SIZE) * 0.9);
    if (l.nameAt) return { x: b[0] + l.nameAt[0], y: b[1] + l.nameAt[1], anchor: l.nameAt[2], ty: b[1] + l.nameAt[1] + line };
    if (l.namePos && POS.indexOf(l.namePos) >= 0) {
      var p = l.namePos, x, a, y;
      if (/left/.test(p)) { x = b[0] + 14; a = 'start'; } else if (/right/.test(p)) { x = b[0] + b[2] - 14; a = 'end'; } else { x = b[0] + b[2] / 2; a = 'middle'; }
      if (/^top/.test(p)) y = top;
      else if (/^bottom/.test(p)) y = b[1] + b[3] - 12 - (l.title ? line : 0);
      else y = b[1] + b[3] / 2 + Math.round(0.35 * s) - (l.title ? Math.round(line / 2) : 0);
      return { x: x, y: y, anchor: a, ty: y + line };
    }
    var ny = l.nameBottom ? b[1] + b[3] - 12 : top;
    return { x: l.nameLeft ? b[0] + 14 : b[0] + b[2] - 14, y: ny, anchor: l.nameLeft ? 'start' : 'end', ty: l.nameBottom ? ny - Math.round(19 * k) : ny + line };
  }

  function drawLans(g, nw) {
    nw.lans.forEach(function (l) {
      var b = l.box;
      var grp = svgEl('g', { 'class': 'lan lan-' + l.color + ' lan-' + l.kind, 'data-lan': l.id, role: 'img',
                             'aria-label': l.id + (l.title ? ', ' + l.title : '') + ': ' + lanLines(nw, l).join('; ') });
      var st = infoStyle(l), lines = lanLines(nw, l), h = b[3];
      // V1: the IPv6 line may run past the box the drawing gave the IPv4 text.
      if ((nw.v6 || nw.family === 6) && lines.length) h = Math.max(h, l.info[1] + (lines.length - 1) * st.step + 12 - b[1]);
      grp.appendChild(svgEl('rect', { x: b[0], y: b[1], width: b[2], height: h, rx: 14, ry: 14, 'class': 'lan-box' }));
      var nm = lanName(l), k = lanScale(l);
      styled(text(grp, nm.x, nm.y, l.id, 'lan-name', nm.anchor), l.fontFamily, l.fontSize, LAN_SIZE);
      if (l.title) styled(text(grp, nm.x, nm.ty, '(' + l.title + ')', 'lan-title', nm.anchor), l.fontFamily, Math.round(13 * k), 13);
      lines.forEach(function (ln, i) {
        styledInfo(text(grp, l.info[0], l.info[1] + i * st.step, ln, 'lan-info', st.anchor === 'start' ? null : st.anchor), st);
      });
      g.appendChild(grp);
    });
  }

  // Each wire is drawn twice: the line itself, and a wide invisible one
  // over it that takes the clicks, so a finger can find it. A wire with a
  // sniffer on it carries a magnifier at its middle, as in ENE.
  function drawLinks(g, nw, opts) {
    var sniffed = (opts && opts.sniffed) || [];
    nw.links.forEach(function (k) {
      var a = center(nw, k.a), b = center(nw, k.b);
      var hl = opts && opts.highlight && opts.highlight.indexOf(k.lan) >= 0;
      var on = sniffed.indexOf(k.lan) >= 0;
      g.appendChild(svgEl('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, 'class': 'link' + (hl ? ' hl' : '') + (on ? ' sniffed' : ''), 'data-lan': k.lan }));
      g.appendChild(svgEl('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, 'class': 'link-hit', 'data-lan': k.lan }));
      if (on) {
        var m = svgEl('g', { 'class': 'sniff-mark', 'data-lan': k.lan, transform: 'translate(' + (a.x + b.x) / 2 + ',' + (a.y + b.y) / 2 + ')' });
        m.appendChild(svgEl('circle', { r: 12, cx: 0, cy: 0, 'class': 'sniff-mark-bg' }));
        m.appendChild(svgEl('circle', { r: 4.5, cx: -1.5, cy: -1.5, 'class': 'sniff-mark-glass' }));
        m.appendChild(svgEl('line', { x1: 1.8, y1: 1.8, x2: 6, y2: 6, 'class': 'sniff-mark-glass' }));
        g.appendChild(m);
      }
    });
  }

  // W16: each wire is also a keyboard stop, in its own layer after the
  // devices, so Tab reaches the devices first. It is a line from icon edge
  // to icon edge that draws only as a focus ring (never over an icon) and
  // lets the pointer through to the hit line under it, named for its two
  // ends and its LAN, and described by the LAN's lines.
  function wireName(nw, k) {
    function end(id, ifc) { var d = nw.devById[id]; return d.type === 'cloud' ? 'the Internet' : d.name + ' ' + ifc; }
    return 'Wire from ' + end(k.a, k.ai) + ' to ' + end(k.b, k.bi) + ', on ' + k.lan;
  }

  function edgeOut(nw, id, ux, uy) {
    var s = SIZE[nw.devById[id].type], hx = s.w / 2 + 6, hy = s.h / 2 + 6;
    return Math.min(ux ? hx / Math.abs(ux) : Infinity, uy ? hy / Math.abs(uy) : Infinity);
  }

  function drawWireKeys(g, nw) {
    nw.links.forEach(function (k) {
      var a = center(nw, k.a), b = center(nw, k.b), dx = b.x - a.x, dy = b.y - a.y, len = Math.sqrt(dx * dx + dy * dy) || 1;
      var ux = dx / len, uy = dy / len, s = edgeOut(nw, k.a, ux, uy), e = len - edgeOut(nw, k.b, ux, uy);
      if (e - s < 12) { s = len / 2 - 6; e = len / 2 + 6; }
      var key = svgEl('line', { x1: a.x + ux * s, y1: a.y + uy * s, x2: a.x + ux * e, y2: a.y + uy * e, 'class': 'wire-key',
                                'data-lan': k.lan, 'data-link': k.id, tabindex: 0, role: 'button', 'aria-label': wireName(nw, k) });
      var l = nw.lanById[k.lan], desc = svgEl('desc', {});
      desc.textContent = l ? (l.title ? l.title + '. ' : '') + lanLines(nw, l).join('; ') + '.' : '';
      key.appendChild(desc);
      g.appendChild(key);
    });
  }

  // W3: what a device is, and its ports, in words.
  function kindOf(nw, d) {
    if (d.type === 'cloud') return 'the Internet, the ISP';
    if (d.type === 'router') return d.edge ? 'edge router' : 'router';
    return d.icon === 'server' ? 'server' : 'PC';
  }

  function describe(nw, d) {
    var six = nw.v6 && nw.v6.devById[d.id];
    var ports = d.ifaces.map(function (f, i) {
      var a = f.ip === null || f.ip === undefined ? 'no address' : addr(f.ip) + '/' + f.prefix;
      if (six) a += ' and ' + addr(six.ifaces[i].ip) + '/' + six.ifaces[i].prefix;
      return f.name + ' ' + a + (f.lan ? ' on ' + f.lan : '');
    });
    var more = d.type === 'client' && d.gateway !== null && d.gateway !== undefined ? '; gateway ' + addr(d.gateway) : '';
    return ports.join('; ') + more + '.';
  }

  function drawDevices(g, nw, opts) {
    nw.devices.forEach(function (d) {
      var s = SIZE[d.type];
      var grp = svgEl('g', { 'class': 'dev dev-' + d.type + (opts && opts.selected === d.id ? ' selected' : ''),
                             'data-id': d.id, transform: 'translate(' + d.x + ',' + d.y + ')', tabindex: 0,
                             role: 'button', 'aria-label': d.name + ', ' + kindOf(nw, d) });
      var desc = svgEl('desc', {});
      desc.textContent = describe(nw, d);
      grp.appendChild(desc);
      grp.appendChild(svgEl('rect', { x: -s.w / 2 - 6, y: -s.h / 2 - 6, width: s.w + 12, height: s.h + 12, rx: 10, 'class': 'dev-hit' }));
      grp.appendChild(svgEl('image', { href: iconFor(d), x: -s.w / 2, y: -s.h / 2, width: s.w, height: s.h, 'class': 'dev-img' }));
      if (d.type === 'cloud') text(grp, 0, 10, d.name, 'cloud-name', 'middle');
      g.appendChild(grp);
    });
  }

  // An interface's name and address beside its end of the wire, a little
  // way out from the icon, on the side away from the wire, unless the
  // scenario's author placed it (labelAt, A1: an offset from the icon).
  function ifSpots(nw) {
    var out = [];
    nw.links.forEach(function (k) {
      [[k.a, k.ai, k.b], [k.b, k.bi, k.a]].forEach(function (e) {
        var d = nw.devById[e[0]];
        if (d.type === 'cloud') return;
        var f = null;
        d.ifaces.forEach(function (x) { if (x.name === e[1]) f = x; });
        var p = center(nw, e[0]), q = center(nw, e[2]);
        var dx = q.x - p.x, dy = q.y - p.y, len = Math.sqrt(dx * dx + dy * dy) || 1;
        var ux = dx / len, uy = dy / len;
        var s = { dev: e[0], ifc: e[1], lines: [] };
        // A PC's end carries just the interface name, as the exercise
        // drawings do; its address comes from DHCP and shows on hover.
        if (d.type === 'client') {
          s.x = p.x + ux * 40; s.y = p.y + 20; s.anchor = ux > 0 ? 'start' : 'end';
          if (f.labelAt) { s.x = p.x + f.labelAt[0]; s.y = p.y + f.labelAt[1]; s.anchor = f.labelAt[2]; }
          s.lines.push({ text: f.name, cls: 'if-name', dy: 0 });
          out.push(s);
          return;
        }
        if (f.labelAt) {
          s.x = p.x + f.labelAt[0]; s.y = p.y + f.labelAt[1]; s.anchor = f.labelAt[2];
        } else if (Math.abs(dy) > Math.abs(dx)) {
          // Right of the line, a little way along it; a template can push
          // one further along (labelDy) where a box's text sits nearby.
          s.x = p.x + 10; s.anchor = 'start';
          s.y = uy > 0 ? p.y + (f.labelDy || 50) : p.y - (f.labelDy || 64);
        } else {
          s.x = p.x + ux * 44; s.anchor = ux > 0 ? 'start' : 'end';
          s.y = p.y - 26;
        }
        s.lines.push({ text: f.name, cls: 'if-name', dy: 0 });
        s.lines.push({ text: f.ip === null ? 'no address' : nw.family === 6 ? iid6(f.ip) : addr(f.ip), cls: 'if-ip' + (f.ip === null ? ' if-missing' : ''), dy: 15 });
        // V1: the IPv6 address's interface ID; the LAN's /64 is in its box.
        var g6 = nw.v6 && nw.v6.devById[e[0]].ifaces.filter(function (x) { return x.name === e[1]; })[0];
        if (g6) {
          s.lines.push({ text: iid6(g6.ip), cls: 'if-ip if-ip6', dy: 30 });
          // A label above the router grows upward, so its last line keeps its distance from the icon.
          if (s.y < p.y) s.y -= 15;
        }
        out.push(s);
      });
    });
    return out;
  }

  function iid6(ip) { return addr(ip & ((BigInt(1) << BigInt(64)) - BigInt(1))); }

  function drawLabels(g, nw, spots) {
    spots.forEach(function (s) {
      var grp = svgEl('g', { 'class': 'if-label', 'data-id': s.dev, 'data-if': s.ifc });
      s.lines.forEach(function (l) { text(grp, s.x, s.y + l.dy, l.text, l.cls, s.anchor); });
      g.appendChild(grp);
    });
  }

  // ---- U2: device names -------------------------------------------------------
  // A name goes where the student dragged it (an offset from its icon, so it
  // travels with the icon) or, until then, in the first of a few spots
  // round the icon that keeps clear of the interface labels, the wires, the
  // icons, the LAN boxes' text and the names already placed. Widths are
  // estimates, characters times an average glyph width for each font, since
  // this module never measures the DOM.
  var GLYPH = { name: 10, mono: 8, lanInfo: 8, lanName: 10.5, lanTitle: 8 };
  var NAME_SIZE = 17;
  var SPOTS = {
    router: [{ x: 41, y: -23, anchor: 'start' }, { x: -41, y: -23, anchor: 'end' }, { x: 41, y: 45, anchor: 'start' },
             { x: -41, y: 45, anchor: 'end' }, { x: 0, y: 54, anchor: 'middle' }, { x: 0, y: -42, anchor: 'middle' }],
    client: [{ x: 0, y: 50, anchor: 'middle' }, { x: 0, y: -40, anchor: 'middle' }, { x: 40, y: 6, anchor: 'start' },
             { x: -40, y: 6, anchor: 'end' }]
  };

  function textBox(x, y, str, glyph, size, anchor) {
    var w = String(str).length * glyph;
    var left = anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x;
    // The ascent and descent a browser measures for these fonts.
    return { x0: left, y0: y - size * 0.9, x1: left + w, y1: y + size * 0.22 };
  }

  // A pixel of grace: the estimates run a little large, and text that only
  // touches reads fine.
  function overlaps(a, b) { return a.x0 < b.x1 - 1 && b.x0 < a.x1 - 1 && a.y0 < b.y1 - 1 && b.y0 < a.y1 - 1; }

  // Does the segment p to q pass through box b? (Liang and Barsky's clip.)
  function crosses(b, p, q) {
    var t0 = 0, t1 = 1, dx = q.x - p.x, dy = q.y - p.y;
    var tests = [[-dx, p.x - b.x0], [dx, b.x1 - p.x], [-dy, p.y - b.y0], [dy, b.y1 - p.y]];
    for (var i = 0; i < 4; i++) {
      var pp = tests[i][0], qq = tests[i][1];
      if (pp === 0) { if (qq < 0) return false; continue; }
      var r = qq / pp;
      if (pp < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
      else { if (r < t0) return false; if (r < t1) t1 = r; }
    }
    return true;
  }

  function obstacles(nw, spots) {
    var boxes = [], segs = [];
    spots.forEach(function (s) {
      s.lines.forEach(function (l) { boxes.push(textBox(s.x, s.y + l.dy, l.text, GLYPH.mono, 14, s.anchor)); });
    });
    nw.devices.forEach(function (d) {
      var z = SIZE[d.type];
      boxes.push({ x0: d.x - z.w / 2, y0: d.y - z.h / 2, x1: d.x + z.w / 2, y1: d.y + z.h / 2 });
    });
    nw.lans.forEach(function (l) {
      var nm = lanName(l), k = lanScale(l), f = l.fontFamily;
      boxes.push(textBox(nm.x, nm.y, l.id, wide(f, 17 * k, GLYPH.lanName, 17), 17 * k, nm.anchor));
      if (l.title) boxes.push(textBox(nm.x, nm.ty, '(' + l.title + ')', wide(f, 13 * k, GLYPH.lanTitle, 13), 13 * k, nm.anchor));
      var st = infoStyle(l);
      lanLines(nw, l).forEach(function (ln, i) {
        boxes.push(textBox(l.info[0], l.info[1] + i * st.step, ln, wide(st.font, st.size, GLYPH.lanInfo, INFO_SIZE) * (st.bold ? 1.07 : 1), st.size, st.anchor));
      });
    });
    nw.links.forEach(function (k) { segs.push([center(nw, k.a), center(nw, k.b)]); });
    return { boxes: boxes, segs: segs };
  }

  function nameSize(d) { return d.fontSize || NAME_SIZE; }
  function nameBox(d, s) { return textBox(d.x + s.x, d.y + s.y, d.name, wide(d.fontFamily, nameSize(d), GLYPH.name, NAME_SIZE), nameSize(d), s.anchor); }

  // A4: ENE's nine name positions round an icon; the centre one is on it.
  function namePosSpot(d) {
    var z = SIZE[d.type], s = nameSize(d), p = d.namePos;
    var x = /left/.test(p) ? -(z.w / 2 + 6) : /right/.test(p) ? z.w / 2 + 6 : 0;
    var a = /left/.test(p) ? 'end' : /right/.test(p) ? 'start' : 'middle';
    var y = /^top/.test(p) ? -(z.h / 2 + 8) : /^bottom/.test(p) ? z.h / 2 + Math.round(0.9 * s) + 4 : Math.round(0.35 * s);
    return { x: x, y: y, anchor: a, pinned: false };
  }

  function nameSpots(nw, spots) {
    var obs = obstacles(nw, spots || ifSpots(nw)), out = {};
    nw.devices.forEach(function (d) {
      if (d.type === 'cloud') return;
      if (d.label) { out[d.id] = { x: d.label.x, y: d.label.y, anchor: d.label.anchor, pinned: true }; }
      else if (d.nameAt) { out[d.id] = { x: d.nameAt[0], y: d.nameAt[1], anchor: d.nameAt[2], pinned: false }; }
      else if (d.namePos && POS.indexOf(d.namePos) >= 0) { out[d.id] = namePosSpot(d); }
      else {
        var best = null, bestHits = Infinity;
        SPOTS[d.type].forEach(function (s) {
          if (bestHits === 0) return;
          var b = nameBox(d, s), hits = 0;
          obs.boxes.forEach(function (o) { if (overlaps(b, o)) hits++; });
          obs.segs.forEach(function (sg) { if (crosses(b, sg[0], sg[1])) hits++; });
          if (hits < bestHits) { best = s; bestHits = hits; }
        });
        out[d.id] = { x: best.x, y: best.y, anchor: best.anchor, pinned: false };
      }
      obs.boxes.push(nameBox(d, out[d.id]));
    });
    return out;
  }

  // Drawn last, into the labels layer, so nothing covers a name. Each name
  // has a padded hit box behind it, so a finger can pick it up.
  function drawNames(g, nw, names, opts) {
    nw.devices.forEach(function (d) {
      var s = names[d.id];
      if (!s) return;
      var grp = svgEl('g', { 'class': 'dev-label' + (s.pinned ? ' pinned' : '') + (opts && opts.selected === d.id ? ' selected' : ''),
                             'data-id': d.id, 'data-lx': s.x, 'data-ly': s.y, 'data-anchor': s.anchor });
      var b = nameBox(d, s);
      grp.appendChild(svgEl('rect', { x: b.x0 - 5, y: b.y0 - 4, width: b.x1 - b.x0 + 10, height: b.y1 - b.y0 + 8, rx: 4, 'class': 'dev-label-hit' }));
      styled(text(grp, d.x + s.x, d.y + s.y, d.name, 'dev-name', s.anchor), d.fontFamily, d.fontSize, NAME_SIZE);
      g.appendChild(grp);
    });
  }

  function draw(layers, nw, opts) {
    clear(layers.lans); clear(layers.links); clear(layers.devices); clear(layers.labels);
    drawLans(layers.lans, nw);
    drawLinks(layers.links, nw, opts);
    drawDevices(layers.devices, nw, opts);
    var spots = ifSpots(nw);
    drawLabels(layers.labels, nw, spots);
    drawNames(layers.labels, nw, nameSpots(nw, spots), opts);
    if (layers.wires) { clear(layers.wires); drawWireKeys(layers.wires, nw); }
  }

  function bounds(nw) {
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    function grow(a, b, c, d) { x0 = Math.min(x0, a); y0 = Math.min(y0, b); x1 = Math.max(x1, c); y1 = Math.max(y1, d); }
    nw.lans.forEach(function (l) { grow(l.box[0], l.box[1], l.box[0] + l.box[2], l.box[1] + l.box[3]); });
    nw.devices.forEach(function (d) {
      var s = SIZE[d.type];
      grow(d.x - s.w / 2 - 20, d.y - s.h / 2 - 10, d.x + s.w / 2 + 70, d.y + s.h / 2 + 26);
      // A name dragged away from its icon still fits in the view.
      if (d.label) grow(d.x + d.label.x - 60, d.y + d.label.y - 20, d.x + d.label.x + 60, d.y + d.label.y + 8);
    });
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  function lanTipHtml(nw, lanId) {
    var l = nw.lanById[lanId];
    if (!l) return '';
    var h = ['<div class="tip-title">' + esc(l.id) + ' <span class="tip-sub">' + esc(l.title || (l.kind === 'wan' ? 'from the ISP' : l.kind === 'transit' ? 'between routers' : 'a LAN')) + '</span></div>'];
    h.push('<table class="tip-table">');
    lanLines(nw, l).forEach(function (ln) {
      var i = ln.indexOf(': ');
      if (i < 0) h.push('<tr><td colspan="2">' + esc(ln) + '</td></tr>');
      else h.push('<tr><td>' + esc(ln.slice(0, i)) + '</td><td>' + esc(ln.slice(i + 2)) + '</td></tr>');
    });
    h.push('</table><div class="tip-foot">Double-click the wire, or press Enter on it, to sniff it.</div>');
    return h.join('');
  }

  function tipHtml(nw, id) {
    var d = nw.devById[id], h = [];
    if (d.type === 'router') {
      h.push('<div class="tip-title">' + esc(d.name) + ' <span class="tip-sub">' + (d.edge ? (nw.family === 6 ? 'edge router' : 'edge router, NATs to the Internet' + (nw.v6 ? ' (IPv4)' : '')) : 'router') + '</span></div>');
      h.push('<div class="tip-head">Route table</div><pre class="tip-pre">');
      (nw.family === 6 ? NS.show.ipRoute6(nw, id, { legend: false, local: false }) : NS.show.ipRoute(nw, id, { legend: false })).forEach(function (ln) {
        h.push('<span class="' + (ln.cls ? 't-' + ln.cls : '') + '">' + esc(ln.text.replace(/, weight 1, \d\d:\d\d:\d\d$/, '').replace(/, \d\d:\d\d:\d\d$/, '')) + '</span>\n');
      });
      h.push('</pre>');
      if (nw.v6) {
        h.push('<div class="tip-head">IPv6 route table</div><pre class="tip-pre">');
        NS.show.ipRoute6(nw, id, { legend: false, local: false }).forEach(function (ln) {
          h.push('<span class="' + (ln.cls ? 't-' + ln.cls : '') + '">' + esc(ln.text.replace(/, weight 1, \d\d:\d\d:\d\d$/, '').replace(/, \d\d:\d\d:\d\d$/, '')) + '</span>\n');
        });
        h.push('</pre>');
      }
      h.push('<div class="tip-head">Interfaces</div><table class="tip-table">');
      d.ifaces.forEach(function (f, i) {
        var g = nw.v6 && nw.v6.devById[id].ifaces[i];
        h.push('<tr><td>' + esc(f.name) + '</td><td>' + (f.ip === null ? '<em>no address</em>' : esc(addr(f.ip) + '/' + f.prefix)) +
               (g ? '<br>' + esc(addr(g.ip) + '/' + g.prefix) : '') + '</td><td>' + esc(f.lan) + '</td></tr>');
      });
      h.push('</table><div class="tip-foot">Double-click it, or press Enter, to edit its routes.</div>');
    } else if (d.type === 'client') {
      var f = d.ifaces[0];
      h.push('<div class="tip-title">' + esc(d.name) + ' <span class="tip-sub">PC, ' + (nw.family === 6 ? 'SLAAC' : 'DHCP') + ' from ' + esc(d.dhcpServer || 'its router') + '</span></div>');
      h.push('<table class="tip-table">');
      h.push('<tr><td>' + esc(f.name) + '</td><td>' + (f.ip === null ? '<em>no lease: its router has no address on ' + esc(f.lan) + '</em>' : esc(addr(f.ip) + '/' + f.prefix)) + '</td></tr>');
      h.push('<tr><td>Gateway</td><td>' + esc(addr(d.gateway)) + (nw.family === 6 ? ' <span class="tip-sub">its router\'s link-local address</span>' : '') + '</td></tr>');
      var p6 = nw.v6 && nw.v6.devById[id];
      if (p6) {
        h.push('<tr><td>IPv6</td><td>' + esc(addr(p6.ifaces[0].ip) + '/' + p6.ifaces[0].prefix) + ' <span class="tip-sub">SLAAC</span></td></tr>');
        h.push('<tr><td>IPv6 gateway</td><td>' + esc(addr(p6.gateway)) + ' <span class="tip-sub">its router\'s link-local address</span></td></tr>');
      }
      h.push('<tr><td>DNS</td><td>' + esc(addr(d.dns)) + '</td></tr>');
      h.push('</table><div class="tip-foot">Double-click it, or press Enter, to open its terminal.</div>');
    } else {
      h.push('<div class="tip-title">Internet <span class="tip-sub">the ISP</span></div>');
      h.push('<table class="tip-table"><tr><td>Gateway</td><td>' + esc(addr(d.ifaces[0].ip)) + '</td></tr>');
      if (nw.v6) h.push('<tr><td>IPv6 gateway</td><td>' + esc(addr(nw.v6.devById[id].ifaces[0].ip)) + '</td></tr>');
      h.push('<tr><td>Hosts</td><td>' + NS.engine.HOSTS.map(function (x) {
        return nw.family === 6 ? esc(x.name + ' ' + addr(x.ip6)) : esc(x.name + ' ' + addr(x.ip)) + (nw.v6 ? '<br>&nbsp;&nbsp;' + esc(addr(x.ip6)) : '');
      }).join('<br>') + '</td></tr></table>');
      if (nw.family === 6) h.push('<div class="tip-foot">IPv6 has no NAT: the ISP routes your site\'s ' + esc(addr(nw.block.network) + '/' + nw.block.prefix) +
                                   ' to the edge router, so the replies need routes down from there.</div>');
      else h.push('<div class="tip-foot">The ISP has no routes to your networks: replies come back to the edge router\'s WAN address, and it translates them (NAT).' +
             (nw.v6 ? ' IPv6 has no NAT: the ISP routes your site\'s ' + esc(addr(nw.v6.block.network) + '/' + nw.v6.block.prefix) + ' to the edge router, so the replies need routes down from there.' : '') + '</div>');
    }
    return h.join('');
  }

  // The ITS 2300 handout's columns, as Subnetris has them, less the two
  // subnet mask columns (the user, 2026-11-03: the prefix says it).
  var COLS = ['Label', 'Network #', 'Usable IPs', 'Broadcast Address', 'Hosts', 'Gateway'];

  function gridRow(r) {
    var rg = net.range({ network: r.network, prefix: r.prefix });
    return '<tr class="' + (r.used ? '' : 'unused') + '">' +
      '<td>' + esc(r.label) + '</td>' +
      '<td class="mono">' + esc(addr(r.network) + '/' + r.prefix) + '</td>' +
      '<td class="mono">' + esc(rg.usable ? addr(rg.usableFirst) + ' to ' + addr(rg.usableLast) : 'none') + '</td>' +
      '<td class="mono">' + esc(addr(rg.last)) + '</td>' +
      '<td class="num">' + rg.usable + '</td>' +
      '<td class="mono">' + (r.gateway === null ? '' : esc(addr(r.gateway))) + '</td></tr>';
  }

  // G1: the student's grid. Network # and Gateway are inputs; the other
  // columns fill in once the network is a real subnet of the block.
  var EDIT_COLS = ['Label', 'Needs', 'Network #', 'Gateway', 'Usable IPs', 'Broadcast Address', 'Hosts'];

  // W1: a field with a problem says so (aria-invalid) and names the row's message.
  function gridInput(r, field, value, hint) {
    var cls = (field === 'net' ? (r.netError ? ' bad' : r.warn ? ' warn' : '') : (r.gwError ? ' bad' : ''));
    var bad = field === 'net' ? !!r.netError : !!r.gwError, said = !!(r.netError || r.warn || r.gwError);
    return '<input type="text" class="mono grid-in' + cls + '" data-grid-lan="' + esc(r.lan) + '" data-grid-field="' + field + '" value="' + esc(value) +
           '" placeholder="' + esc(hint) + '" aria-label="' + esc(r.lan + ' ' + (field === 'net' ? 'network number and prefix' : 'gateway')) + '"' +
           (bad ? ' aria-invalid="true"' : '') + (said ? ' aria-describedby="gm-' + esc(r.lan) + '"' : '') +
           ' spellcheck="false" autocomplete="off" />';
  }

  function gridEditRow(r) {
    var ok = r.network !== null, rg = ok ? net.range({ network: r.network, prefix: r.prefix }) : null;
    var cls = r.done ? 'done' : (r.netError || r.gwError ? 'bad' : (r.warn ? 'warn' : ''));
    var msgs = [];
    if (r.netError) msgs.push('<span class="m-err">' + esc(r.netError) + '</span>');
    if (r.warn) msgs.push('<span class="m-warn">' + esc(r.warn) + '</span>');
    if (r.gwError) msgs.push('<span class="m-err">' + esc(r.gwError) + '</span>');
    return '<tr class="grid-edit ' + cls + '" data-lan="' + esc(r.lan) + '">' +
      '<td class="grid-label">' + esc(r.lan + (r.kind === 'transit' ? ' (interconnect)' : '')) + '</td>' +
      '<td class="num">' + esc(r.need) + '</td>' +
      '<td>' + gridInput(r, 'net', r.netText, 'network/prefix') + '</td>' +
      '<td>' + gridInput(r, 'gw', r.gwText, ok ? addr(rg.usableLast) : 'address') + '</td>' +
      '<td class="mono">' + (ok ? esc(addr(rg.usableFirst) + ' to ' + addr(rg.usableLast)) : '') + '</td>' +
      '<td class="mono">' + (ok ? esc(addr(rg.last)) : '') + '</td>' +
      '<td class="num">' + (ok ? rg.usable : '') + '</td></tr>' +
      (msgs.length ? '<tr class="grid-msg"><td></td><td colspan="6" id="gm-' + esc(r.lan) + '">' + msgs.join(' ') + '</td></tr>' : '');
  }

  function gridEditHtml(grid) {
    var blk = grid.block, total = net.totalCount(blk.prefix), used = 0, done = 0;
    grid.rows.forEach(function (r) { if (r.network !== null) used += net.totalCount(r.prefix); if (r.done) done++; });
    var head = '<tr>' + EDIT_COLS.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr>';
    var wanHead = '<tr>' + COLS.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr>';
    return '<div class="grid-intro"><p>Your block is <strong class="mono">' + esc(addr(blk.network) + '/' + blk.prefix) + '</strong> (' + total +
      ' addresses). Plan a subnet inside it for each LAN: a network number and prefix with at least the usable addresses it needs ' +
      '(the gateway counts as one), and its gateway, the router address its PCs use. The other columns fill in from what you enter, ' +
      'and the LAN boxes and the routers\' addresses follow your grid.</p>' +
      '<p class="grid-tally"><strong>' + done + ' of ' + grid.rows.length + '</strong> LANs planned. ' + used + ' of ' + total +
      ' addresses in use.</p></div>' +
      '<h3 class="grid-h">Your LANs</h3>' +
      '<div class="grid-scroll"><table class="grid-table grid-editor">' + head + grid.rows.map(gridEditRow).join('') + '</table></div>' +
      '<h3 class="grid-h">From the ISP</h3>' +
      '<div class="grid-scroll"><table class="grid-table">' + wanHead + gridRow(grid.wan) + '</table></div>';
  }

  function gridHtml(grid, grid6) {
    var v6 = grid6 ? gridHtml6(grid6) : '';
    if (!grid) return v6;
    if (grid.grid) return gridEditHtml(grid) + v6;
    var head = '<tr>' + COLS.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr>';
    return '<h3 class="grid-h">The LANs' + (grid.fixed ? '' : ': ' + esc(addr(grid.block.network) + '/' + grid.block.prefix)) + '</h3>' +
      '<div class="grid-scroll"><table class="grid-table">' + head + grid.rows.map(gridRow).join('') + '</table></div>' +
      '<h3 class="grid-h">From the ISP</h3>' +
      '<div class="grid-scroll"><table class="grid-table">' + head + gridRow(grid.wan) + '</table></div>' + v6;
  }

  // V1: every LAN's /64 in the site's /48. A /64 has 2^64 addresses, so the
  // columns are the prefix and the gateway, and PCs pick their own (SLAAC).
  var COLS6 = ['Label', 'IPv6 Network #', 'Gateway'];

  function gridRow6(r) {
    return '<tr><td>' + esc(r.label) + '</td><td class="mono">' + esc(addr(r.network) + '/' + r.prefix) + '</td>' +
      '<td class="mono">' + (r.gateway === null ? '' : esc(addr(r.gateway))) + '</td></tr>';
  }

  function gridHtml6(g) {
    var head = '<tr>' + COLS6.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr>';
    return '<h3 class="grid-h">IPv6: ' + esc(addr(g.block.network) + '/' + g.block.prefix) + '</h3>' +
      '<p class="grid-note">Each LAN is a /64 of the site\'s /48. The PCs make their own addresses from the prefix their router advertises (SLAAC), ' +
      'and their default route is the router\'s link-local address.</p>' +
      '<div class="grid-scroll"><table class="grid-table">' + head + g.rows.map(gridRow6).join('') + gridRow6(g.wan) + '</table></div>';
  }

  NS.render = {
    svgEl: svgEl, draw: draw, center: center, bounds: bounds, iconFor: iconFor, nameSpots: nameSpots, lanName: lanName,
    TEXT: { POS: POS, FONTS: Object.keys(FONTS), SIZES: SIZES, NAME_SIZE: NAME_SIZE, LAN_SIZE: LAN_SIZE,
            FIELDS: FIELDS, INFO_SIZES: INFO_SIZES, INFO_SIZE: INFO_SIZE, ALIGNS: ['left', 'center', 'right'] },
    lanTemplate: lanTemplate, fill: fill,
    tipHtml: tipHtml, lanTipHtml: lanTipHtml, gridHtml: gridHtml, esc: esc, SIZE: SIZE, COLS: COLS,
    wireName: wireName, kindOf: kindOf
  };
})(window.FlightPath = window.FlightPath || {});
