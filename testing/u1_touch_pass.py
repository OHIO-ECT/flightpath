#!/usr/bin/env python
"""
FlightPath touch pass (U1). A kept dev tool, not scratch.

Usage (from anywhere):
    /c/Python314/python w:/tools/flightpath/testing/u1_touch_pass.py [phone|tablet|landscape ...]

Drives index.html (over file://) in Chromium's mobile emulation with REAL
touch input: Input.dispatchTouchEvent through the DevTools protocol, so the
browser itself turns touches into pointer events, decides what a long press
and a tap are, and fires its own contextmenu and click events, which the
synthetic PointerEvents of the HTML harnesses never do. It runs one checklist
on a phone (390x844), a tablet (820x1180) and a tablet on its side
(1180x820): Getting Started, the toolbar, double-taps on a router, a PC and
a wire, long presses, dragging an icon, a name, the view and a window,
pinch zoom, docking, the Scenarios list, the OSPF checkboxes, the IP Grid
editor and the terminal. Prints PASS / FAIL per check, writes screenshots
to the sibling scratch folder (w:\\tools\\fpdev), exits 0 or 1.

What it cannot stand in for: Safari's own gesture handling (WebKit is not
installed here), the on-screen keyboard, and fingers.
"""
import sys
import time
import pathlib

sys.dont_write_bytecode = True
from browser import launch

APP = pathlib.Path(__file__).resolve().parent.parent
OUT = APP.parent / "fpdev"
DEVICES = {
    "phone": {"viewport": {"width": 390, "height": 844}, "device_scale_factor": 3},
    "tablet": {"viewport": {"width": 820, "height": 1180}, "device_scale_factor": 2},
    "landscape": {"viewport": {"width": 1180, "height": 820}, "device_scale_factor": 2},
}
L3, L3_GRID, L3_OSPF = "FP1-30A7K3QZ", "FP1-31A7K3QZ", "FP1-32A7K3QZ"


class Touch:
    """Real touches through CDP. Coordinates are CSS pixels in the viewport."""

    def __init__(self, page, cdp):
        self.page, self.cdp = page, cdp

    def _send(self, kind, points):
        self.cdp.send("Input.dispatchTouchEvent", {
            "type": kind,
            "touchPoints": [{"x": x, "y": y, "id": i + 1, "radiusX": 4, "radiusY": 4, "force": 1} for i, (x, y) in enumerate(points)],
        })

    def tap(self, p):
        self._send("touchStart", [p])
        time.sleep(0.04)
        self._send("touchEnd", [])
        time.sleep(0.05)

    def double(self, p):
        self.tap(p)
        time.sleep(0.08)
        self.tap(p)
        time.sleep(0.15)

    def press(self, p, ms=800):
        self._send("touchStart", [p])
        time.sleep(ms / 1000.0)
        self._send("touchEnd", [])
        time.sleep(0.15)

    def press_hold(self, p, ms=800):
        """Press and keep the finger down; release() lifts it."""
        self._send("touchStart", [p])
        time.sleep(ms / 1000.0)

    def release(self):
        self._send("touchEnd", [])
        time.sleep(0.15)

    def drag(self, a, b, steps=10):
        self._send("touchStart", [a])
        time.sleep(0.03)
        for i in range(1, steps + 1):
            t = i / float(steps)
            self._send("touchMove", [(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)])
            time.sleep(0.02)
        self._send("touchEnd", [])
        time.sleep(0.15)

    def pinch(self, c, d0, d1, steps=10):
        def pts(d):
            return [(c[0] - d / 2.0, c[1]), (c[0] + d / 2.0, c[1])]
        self._send("touchStart", pts(d0))
        time.sleep(0.03)
        for i in range(1, steps + 1):
            self._send("touchMove", pts(d0 + (d1 - d0) * i / float(steps)))
            time.sleep(0.02)
        self._send("touchEnd", [])
        time.sleep(0.15)


JS_HELPERS = """
window.__u1 = {
  center: function (el) { var r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; },
  dev: function (id) { return this.center(document.querySelector('g.dev[data-id="' + id + '"] .dev-img')); },
  name: function (id) { return this.center(document.querySelector('g.dev-label[data-id="' + id + '"] .dev-label-hit')); },
  sel: function (css) { var el = document.querySelector(css); return el ? this.center(el) : null; },
  wire: function (lan) {
    var l = document.querySelector('#layer-links .link[data-lan="' + lan + '"]'), m = l.getScreenCTM(), svg = document.getElementById('canvas');
    var p = svg.createSVGPoint();
    p.x = (+l.getAttribute('x1') + +l.getAttribute('x2')) / 2; p.y = (+l.getAttribute('y1') + +l.getAttribute('y2')) / 2;
    var q = p.matrixTransform(m);
    return [q.x, q.y];
  },
  onScreen: function (el) {
    var r = el.getBoundingClientRect();
    return r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
  },
  shown: function (id) { var e = document.getElementById(id); return !!e && !e.classList.contains('hidden'); }
};
"""


def run_device(p, name, results):
    dev = DEVICES[name]
    browser = launch(p)
    ctx = browser.new_context(viewport=dev["viewport"], device_scale_factor=dev["device_scale_factor"],
                              is_mobile=True, has_touch=True)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    cdp = ctx.new_cdp_session(page)
    t = Touch(page, cdp)

    def ok(label, cond, detail=""):
        results.append((name, label, bool(cond), detail))

    def js(code, *args):
        return page.evaluate(code, *args) if args else page.evaluate(code)

    def shot(tag):
        page.screenshot(path=str(OUT / ("u1_%s_%s.png" % (name, tag))))

    page.goto((APP / "index.html").as_uri() + "#" + L3)
    page.wait_for_timeout(700)
    js(JS_HELPERS)

    # -- first visit
    ok("Getting Started opens and fits the screen or scrolls", js("__u1.shown('gs-modal')") and
       js("(function(){var c=document.querySelector('#gs-modal .gs-card');return c.getBoundingClientRect().height<=innerHeight+1||c.scrollHeight>c.clientHeight;})()"))
    shot("gs")
    js("document.querySelector('#gs-modal .gs-card').scrollTop = 1e6")
    t.tap(js("__u1.sel('#gs-modal [data-action=\"close-gs\"].btn-primary')"))
    ok("a tap on Get Started closes it", not js("__u1.shown('gs-modal')"))

    # -- the toolbar
    ok("no sideways scrolling of the page", js("document.documentElement.scrollWidth <= innerWidth + 1"),
       js("document.documentElement.scrollWidth + ' > ' + innerWidth"))
    small = js("""Array.prototype.filter.call(document.querySelectorAll('#toolbar button'), function (b) {
                   var r = b.getBoundingClientRect(); return r.width > 0 && (r.height < 30 || r.width < 30); }).map(function (b) { return b.textContent.trim() || b.getAttribute('aria-label'); })""")
    ok("every toolbar button is at least 30px each way", not small, ", ".join(small))
    off = js("""Array.prototype.filter.call(document.querySelectorAll('#toolbar button'), function (b) {
                 var r = b.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1); }).map(function (b) { return b.textContent.trim(); })""")
    ok("every toolbar button is on the screen", not off, ", ".join(off))
    shot("canvas")

    # -- double-taps
    t.double(js("__u1.dev('R1')"))
    ok("double-tapping a router opens its window", js("__u1.shown('router-win')"))
    ok("the router window fits on the screen", js("__u1.onScreen(document.getElementById('router-win'))"),
       js("JSON.stringify(document.getElementById('router-win').getBoundingClientRect())"))
    t.tap(js("__u1.sel('#router-win [data-tab=\"terminal\"]')"))
    ok("a tap switches the router window's tab", js("document.querySelector('#router-win [data-tab=\"terminal\"]').classList.contains('active')"))
    shot("router")
    t.tap(js("__u1.sel('#router-win [data-action=\"close-router\"]')"))
    ok("a tap on the close button closes it", not js("__u1.shown('router-win')"))

    t.double(js("__u1.dev('PC3')"))
    ok("double-tapping a PC opens its terminal", js("!!document.querySelector('.app-win[data-key=\"pc:PC3\"]')"))
    ok("the terminal fits on the screen", js("__u1.onScreen(document.querySelector('.app-win[data-key=\"pc:PC3\"]'))"))
    t.tap(js("__u1.sel('.app-win[data-key=\"pc:PC3\"] .terminal .screen')"))
    page.keyboard.type("ping -c 1 8.8.8.8")
    page.keyboard.press("Enter")
    page.wait_for_timeout(2500)
    ok("a tap into the terminal lets you type, and the command runs", js("/ping statistics/.test(document.querySelector('.app-win[data-key=\"pc:PC3\"] .terminal').textContent)"))

    # -- the window: drag, resize, dock, float
    head = js("__u1.sel('.app-win[data-key=\"pc:PC3\"] .float-head h2')")
    before = js("JSON.stringify(document.querySelector('.app-win[data-key=\"pc:PC3\"]').getBoundingClientRect())")
    t.drag(head, (head[0] + 30, head[1] - 60))
    after = js("JSON.stringify(document.querySelector('.app-win[data-key=\"pc:PC3\"]').getBoundingClientRect())")
    ok("dragging a window's title bar moves it", before != after, before + " -> " + after)
    w0 = js("document.querySelector('.app-win[data-key=\"pc:PC3\"]').getBoundingClientRect().height")
    grip = js("__u1.sel('.app-win[data-key=\"pc:PC3\"] .float-grip')")
    t.drag(grip, (grip[0] - 20, grip[1] + 40))
    w1 = js("document.querySelector('.app-win[data-key=\"pc:PC3\"]').getBoundingClientRect().height")
    ok("dragging its corner grip resizes it", abs(w1 - w0) > 10 or w0 >= js("innerHeight") - 90, "%s -> %s" % (w0, w1))
    t.tap(js("__u1.sel('.app-win[data-key=\"pc:PC3\"] .win-dock')"))
    ok("a tap on Dock docks it and opens the dock", js("!!document.querySelector('#dock-tabs .tab-item[data-key=\"pc:PC3\"]') && !document.body.classList.contains('bottom-collapsed')"))
    shot("docked")
    t.tap(js("__u1.sel('#dock-tabs .tab-item[data-key=\"pc:PC3\"] .popout')"))
    ok("a tap on the tab's pop-out floats it again", js("!!document.querySelector('.app-win[data-key=\"pc:PC3\"]')"))
    t.tap(js("__u1.sel('.app-win[data-key=\"pc:PC3\"] .win-close')"))
    ok("a tap on its close button closes it", js("!document.querySelector('.app-win[data-key=\"pc:PC3\"]')"))

    # -- wires: double-tap and long press
    t.double(js("__u1.wire('LAN4')"))
    ok("double-tapping a wire opens a sniffer", js("!!document.querySelector('.app-win[data-key=\"sniff:LAN4\"]')"))
    if js("!!document.querySelector('.app-win[data-key=\"sniff:LAN4\"]')"):
        t.tap(js("__u1.sel('.app-win[data-key=\"sniff:LAN4\"] .win-close')"))
    t.press(js("__u1.wire('LAN3')"))
    menu = js("__u1.shown('ctx-menu') ? document.getElementById('ctx-menu').textContent : ''")
    ok("a long press on a wire opens its menu", "Sniff LAN3" in menu, menu)
    shot("wire_menu")
    if menu:
        t.tap(js("__u1.sel('#ctx-menu button')"))
        ok("a tap on the menu's item opens the sniffer", js("!!document.querySelector('.app-win[data-key=\"sniff:LAN3\"]')") and not js("__u1.shown('ctx-menu')"))
        if js("!!document.querySelector('.app-win[data-key=\"sniff:LAN3\"]')"):
            t.tap(js("__u1.sel('.app-win[data-key=\"sniff:LAN3\"] .win-close')"))

    # -- devices: long press for the card
    t.press_hold(js("__u1.dev('R2')"))
    tip = js("__u1.shown('tooltip') ? document.getElementById('tooltip').textContent : ''")
    ctxm = js("__u1.shown('ctx-menu')")
    t.release()
    ok("a long press on a router shows its route table card", "Route table" in tip and not ctxm, ("menu opened instead" if ctxm else tip[:60]))
    shot("card")
    t.tap(js("[5, innerHeight / 2]"))
    ok("a tap on empty canvas puts the card away", not js("__u1.shown('tooltip')"))

    # -- dragging an icon, a name, the view; pinch
    x0 = js("FlightPath.model.effective().devById.PC3.x")
    a = js("__u1.dev('PC3')")
    t.drag(a, (a[0] - 40, a[1] + 30))
    ok("dragging an icon moves it", js("FlightPath.model.effective().devById.PC3.x") != x0)
    a = js("__u1.name('R2')")
    t.drag(a, (a[0] + 30, a[1] + 25))
    ok("dragging a name moves the name alone", js("!!FlightPath.model.effective().devById.R2.label"))
    t.press(js("__u1.name('R2')"))
    menu = js("__u1.shown('ctx-menu') ? document.getElementById('ctx-menu').textContent : ''")
    ok("a long press on a moved name offers Reset Name Position", "Reset Name Position" in menu, menu)
    if menu:
        t.tap(js("__u1.sel('#ctx-menu button')"))
    tx0 = js("FlightPath.ui.view().tx")
    t.drag((8, js("innerHeight") * 0.45), (60, js("innerHeight") * 0.45 + 20))
    ok("dragging empty canvas pans", js("FlightPath.ui.view().tx") != tx0)
    k0 = js("FlightPath.ui.view().k")
    c = js("[innerWidth / 2, innerHeight * 0.45]")
    t.pinch(c, 80, 220)
    ok("a pinch zooms in", js("FlightPath.ui.view().k") > k0 * 1.3, "%s -> %s" % (k0, js("FlightPath.ui.view().k")))
    t.tap(js("__u1.sel('[data-action=\"fit-view\"]')"))

    # -- Scenarios
    t.tap(js("__u1.sel('#level-badge')"))
    ok("a tap on the level badge opens Scenarios", js("__u1.shown('scen-drawer')"))
    ok("the Scenarios list fits across the screen", js("(function(){var r=document.getElementById('scen-drawer').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1;})()"))
    shot("scenarios")
    code0 = js("FlightPath.model.code()")
    t.tap(js("__u1.sel('#scen-practice-parent .fly-btn')"))
    page.wait_for_timeout(250)
    ok("a tap on Practice Networks opens its list", js("__u1.shown('scen-practice')"))
    js("document.querySelector('#scen-practice [data-level=\"2\"]').scrollIntoView({block: 'center'})")
    t.tap(js("__u1.sel('#scen-practice [data-level=\"2\"]')"))
    ok("a tap on a practice row opens a new network and closes the list", js("FlightPath.model.base().level") == 2 and js("FlightPath.model.code()") != code0 and not js("__u1.shown('scen-drawer')"))

    # -- OSPF checkboxes
    js("FlightPath.app.go('%s')" % L3_OSPF)
    page.wait_for_timeout(300)
    t.double(js("__u1.dev('R2')"))
    t.tap(js("__u1.sel('#router-win [data-tab=\"config\"]')"))
    js("document.querySelector('#config-ospf input[data-ospf=\"net\"]').scrollIntoView({block: 'center'})")
    page.wait_for_timeout(150)
    t.tap(js("__u1.sel('#config-ospf input[data-ospf=\"net\"]')"))
    ok("a tap on an OSPF checkbox puts the interface in OSPF", js("!!FlightPath.model.ospfConfig('R2')"))
    shot("ospf")
    t.tap(js("__u1.sel('#router-win [data-action=\"close-router\"]')"))

    # -- the IP Grid editor
    js("FlightPath.app.go('%s')" % L3_GRID)
    page.wait_for_timeout(300)
    t.tap(js("__u1.sel('#banner [data-action=\"open-grid\"]')"))
    ok("the banner's IP Grid button opens the editor", js("__u1.shown('grid-modal')"))
    t.tap(js("__u1.sel('#grid-body input[data-grid-lan=\"LAN1\"][data-grid-field=\"net\"]')"))
    ok("a tap on a grid field focuses it", js("document.activeElement && document.activeElement.dataset.gridLan === 'LAN1'"))
    want = js("(function(){var l=FlightPath.gen.build(FlightPath.model.info()).lans.filter(function(x){return x.id==='LAN1';})[0];return FlightPath.net.formatAddr(l.network)+'/'+l.prefix;})()")
    page.keyboard.type(want)
    page.keyboard.press("Enter")
    page.wait_for_timeout(200)
    ok("typing and Enter fill the row in", js("FlightPath.model.gridRows()[0].network !== null"))
    shot("grid")
    t.tap(js("__u1.sel('[data-action=\"close-grid\"]')"))

    ok("no script errors", not errors, " | ".join(errors[:3]))
    browser.close()


def main():
    from playwright.sync_api import sync_playwright
    names = [a for a in sys.argv[1:] if a in DEVICES] or list(DEVICES)
    results = []
    with sync_playwright() as p:
        for n in names:
            try:
                run_device(p, n, results)
            except Exception as e:  # noqa: BLE001
                results.append((n, "the run itself", False, repr(e)[:300]))
    sys.stdout.reconfigure(encoding="utf-8")
    fails = [r for r in results if not r[2]]
    for dev, label, good, detail in results:
        print("%-10s %-5s %s%s" % (dev, "PASS" if good else "FAIL", label, ("  :: " + detail) if (detail and not good) else ""))
    print("\n%s (%d checks, %d failed)" % ("ALL PASS" if not fails else "SOME FAILED", len(results), len(fails)))
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
