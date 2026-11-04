/* =====================================================================
   packets: the balls that ride the wires, in ENE's colours. The engine
   has already decided what happens; this replays a trip (a list of hops
   from engine.js) so a student can watch where a packet goes and where
   it stops.

     request      blue      #79C0FF   (yellow #F2C744 once NAT has
     reply        green     #3FB950    rewritten it; orange #FF8C42 for a
     ICMP error   red       #F85149    reply still carrying the translated
     TTL expired  amber     #E3B341    address, before the edge router
     ospf         gold      #FFB454    turns it back; B1: OSPF's own
                                       packets, ENE's gold)

   A ball travels centre to centre along each wire and is drawn under the
   icons, so it slips into a device and comes out the other side. A trip
   that ends in the Internet sinks into the cloud; a lost packet fades
   where it died; a router that refuses one flashes red.

   Every animation belongs to a job ({ aborted }); aborting the job (the
   terminal's Ctrl+C) ends its balls at once.

   W5: colour is not a ball's only mark. A request is a dot, a reply a
   ring, an ICMP error a diamond, a TTL expiry a triangle and OSPF a
   square; one NAT has rewritten wears a dashed ring; every shape has a dark
   outline in Light (--ball-stroke). W4: setMotion('reduced') shows a ball
   on each wire in turn rather than sliding it, and the puffs without
   growing; 'off' draws nothing and only keeps the hops' order and a short
   beat each. The onHop listeners hear every hop either way, so a sniffer
   lists the same rows.

   Public API:
     NS.packets.init(layer)                         -> the SVG group the balls go in
     NS.packets.fly(nw, hops, kind, job, meta)      -> Promise; kind 'request' | 'reply' | 'error' | 'ttl' | 'ospf';
                                                       meta describes the packet for listeners (a sniffer)
     NS.packets.onHop(fn)                           -> fn({ hop, kind, meta }) as each hop's ball sets off
     NS.packets.lost(nw, devId, job)                -> Promise, a fading puff at a device
     NS.packets.flash(nw, devId, cls)               -> a ring that pulses once ('err' | 'ok')
     NS.packets.sink(nw, devId, kind, job)          -> Promise, a ball sinking into the cloud
     NS.packets.setMotion(mode)                     -> 'full' | 'reduced' | 'off' (W4)
     NS.packets.MS_PER_HOP, NS.packets.COLORS, NS.packets.SHAPES
   ===================================================================== */
(function (NS) {
  'use strict';

  var layer = null, listeners = [], motion = 'full';
  var MS_PER_HOP = 230, OFF_MS = 60;
  var SHAPES = { request: 'dot', reply: 'ring', error: 'diamond', ttl: 'triangle', ospf: 'square' };
  var COLORS = {
    request: '#79C0FF', requestNat: '#F2C744',
    reply: '#3FB950', replyNat: '#FF8C42',
    error: '#F85149', ttl: '#E3B341', ospf: '#FFB454'
  };

  function init(g) { layer = g; }

  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  function colorFor(kind, nat) {
    if (kind === 'request') return nat ? COLORS.requestNat : COLORS.request;
    if (kind === 'reply') return nat ? COLORS.replyNat : COLORS.reply;
    return COLORS[kind] || COLORS.request;
  }

  function setMotion(m) { motion = m === 'reduced' || m === 'off' ? m : 'full'; }

  // W5: the shape says the kind, a dashed ring says NAT; the colour says both again.
  function shape(g, kind, nat) {
    var S = NS.render.svgEl, c = colorFor(kind, nat), sh = SHAPES[kind] || 'dot';
    while (g.firstChild) g.removeChild(g.firstChild);
    if (nat) g.appendChild(S('circle', { r: 10, cx: 0, cy: 0, fill: 'none', stroke: c, 'stroke-width': 2, 'stroke-dasharray': '3 2.5', 'class': 'packet-nat' }));
    if (sh === 'diamond') g.appendChild(S('polygon', { points: '0,-7.5 7.5,0 0,7.5 -7.5,0', fill: c, 'class': 'packet-dot' }));
    else if (sh === 'triangle') g.appendChild(S('polygon', { points: '0,-7.5 7,5.5 -7,5.5', fill: c, 'class': 'packet-dot' }));
    else if (sh === 'square') g.appendChild(S('rect', { x: -5.5, y: -5.5, width: 11, height: 11, rx: 1.5, fill: c, 'class': 'packet-dot' }));
    else {
      g.appendChild(S('circle', { r: 6, cx: 0, cy: 0, fill: c, 'class': 'packet-dot' }));
      if (sh === 'ring') g.appendChild(S('circle', { r: 2.4, cx: 0, cy: 0, 'class': 'packet-hole' }));
    }
    g.setAttribute('data-kind', kind + (nat ? ' nat' : ''));
  }

  function ball(kind, nat) {
    var g = NS.render.svgEl('g', { 'class': 'packet-ball' });
    shape(g, kind, nat);
    layer.appendChild(g);
    return g;
  }

  // A beat with no drawing (W4), which a job's abort still ends.
  function wait(ms, job) {
    return new Promise(function (resolve) {
      var t0 = now();
      (function tick() {
        if (job && job.aborted) { resolve(false); return; }
        if (now() - t0 >= ms) { resolve(true); return; }
        setTimeout(tick, 20);
      })();
    });
  }

  function animate(dur, step, job) {
    return new Promise(function (resolve) {
      var t0 = now();
      function frame() {
        if (job && job.aborted) { resolve(false); return; }
        var t = Math.min(1, (now() - t0) / dur);
        step(t);
        if (t < 1) window.requestAnimationFrame(frame); else resolve(true);
      }
      window.requestAnimationFrame(frame);
    });
  }

  function onHop(fn) { listeners.push(fn); }

  function fly(nw, hops, kind, job, meta) {
    if (!layer || !hops || !hops.length) return Promise.resolve(true);
    var b = motion === 'off' ? null : ball(kind, hops[0].nat), worn = !!hops[0].nat;
    var i = 0;
    function next(ok) {
      if (!ok || i >= hops.length) { if (b && b.parentNode) b.parentNode.removeChild(b); return Promise.resolve(ok !== false); }
      var h = hops[i++];
      if (b && !!h.nat !== worn) { worn = !!h.nat; shape(b, kind, worn); }
      listeners.forEach(function (fn) { try { fn({ hop: h, kind: kind, meta: meta || {} }); } catch (e) { if (window.console) console.error(e); } });
      if (!b) return wait(OFF_MS, job).then(next);
      var p = NS.render.center(nw, h.from), q = NS.render.center(nw, h.to);
      if (motion === 'reduced') {
        // Held at the wire's middle: a device's centre is under its icon.
        b.setAttribute('transform', 'translate(' + (p.x + q.x) / 2 + ',' + (p.y + q.y) / 2 + ')');
        return wait(MS_PER_HOP, job).then(next);
      }
      return animate(MS_PER_HOP, function (t) {
        b.setAttribute('transform', 'translate(' + (p.x + (q.x - p.x) * t) + ',' + (p.y + (q.y - p.y) * t) + ')');
      }, job).then(next);
    }
    return next(true);
  }

  function puff(nw, devId, cls, ms, job) {
    if (!layer) return Promise.resolve(true);
    if (motion === 'off') return wait(OFF_MS, job);
    var c = NS.render.center(nw, devId);
    var g = NS.render.svgEl('g', { 'class': cls, transform: 'translate(' + c.x + ',' + c.y + ')' });
    var ring = NS.render.svgEl('circle', { r: 8, cx: 0, cy: 0 });
    g.appendChild(ring);
    layer.appendChild(g);
    if (motion === 'reduced') {
      ring.setAttribute('r', 24);
      return wait(ms, job).then(function (ok) { if (g.parentNode) g.parentNode.removeChild(g); return ok; });
    }
    return animate(ms, function (t) {
      ring.setAttribute('r', 8 + t * 34);
      g.setAttribute('opacity', String(1 - t));
    }, job).then(function (ok) { if (g.parentNode) g.parentNode.removeChild(g); return ok; });
  }

  function lost(nw, devId, job) { return puff(nw, devId, 'packet-lost', 520, job); }

  function flash(nw, devId, cls) { return puff(nw, devId, 'packet-flash ' + (cls || 'err'), 650, null); }

  // Into the cloud: the ball shrinks to nothing at the cloud's centre.
  function sink(nw, devId, kind, job) {
    if (!layer) return Promise.resolve(true);
    if (motion === 'off') return wait(OFF_MS, job);
    var c = NS.render.center(nw, devId);
    var b = ball(kind, true);
    b.setAttribute('transform', 'translate(' + c.x + ',' + c.y + ')');
    if (motion === 'reduced') return wait(320, job).then(function (ok) { if (b.parentNode) b.parentNode.removeChild(b); return ok; });
    return animate(320, function (t) {
      b.setAttribute('transform', 'translate(' + c.x + ',' + c.y + ') scale(' + Math.max(0.01, 1 - t) + ')');
    }, job).then(function (ok) { if (b.parentNode) b.parentNode.removeChild(b); return ok; });
  }

  NS.packets = { init: init, fly: fly, onHop: onHop, lost: lost, flash: flash, sink: sink, setMotion: setMotion,
                  motion: function () { return motion; }, MS_PER_HOP: MS_PER_HOP, COLORS: COLORS, SHAPES: SHAPES };
})(window.FlightPath = window.FlightPath || {});
