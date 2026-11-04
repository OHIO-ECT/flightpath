#!/usr/bin/env python
"""
FlightPath headless visual harness. A kept dev tool, not scratch. Lives in
testing/ and drives the application it sits in, so a scratch copy tests
itself.

Usage (from anywhere):
    /c/Python314/python w:/tools/flightpath/testing/shot.py [#CODE] [step ...]

A first argument beginning with '#' is the address-bar fragment (a network
or assignment code). Steps:
    size:<W>x<H>       viewport (default 1400x900)
    touch              emulate a touchscreen
    dark | light       set the theme
    click:<css>        click an element with the real mouse
    dbl:<id>           double-click a device by id (R1, PC3, NET)
    hover:<id>         rest the mouse on a device by id
    type:<text>        type into the focused element, then Enter
    fill:<css>=<text>  set an input's value
    key:<key>          press a key (Escape, Enter, Control+c)
    js:<code>          run JavaScript in the page and print the result
    wait:<ms>
    out:<name>         write <name>.png instead of fpshot.png

Loads index.html over file://, runs the steps, writes the PNG into the
sibling scratch folder (w:\\tools\\fpdev for the live app), never into the
public docroot, and prints every console message and page error. Then READ
the PNG to check the layout rather than asking for a screenshot.
"""
import sys
import pathlib

sys.dont_write_bytecode = True
from browser import launch

APP = pathlib.Path(__file__).resolve().parent.parent
OUT_DIR = APP.parent / "fpdev"


def device_point(page, dev_id):
    return page.evaluate(
        """(id) => { const g = document.querySelector('g.dev[data-id="' + id + '"] .dev-img');
                     const r = g.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }""",
        dev_id)


def main(argv):
    from playwright.sync_api import sync_playwright
    frag = ""
    if argv and argv[0].startswith("#"):
        frag, argv = argv[0], argv[1:]
    size = (1400, 900)
    touch = False
    for s in argv:
        if s.startswith("size:"):
            w, h = s[5:].split("x")
            size = (int(w), int(h))
        if s == "touch":
            touch = True
    out_name = "fpshot"
    logs = []
    with sync_playwright() as p:
        b = launch(p)
        ctx = b.new_context(viewport={"width": size[0], "height": size[1]}, has_touch=touch, is_mobile=touch,
                            device_scale_factor=1)
        page = ctx.new_page()
        page.on("console", lambda m: logs.append("console.%s: %s" % (m.type, m.text)))
        page.on("pageerror", lambda e: logs.append("pageerror: %s" % e))
        page.goto((APP / "index.html").as_uri() + frag)
        page.wait_for_timeout(600)
        for s in argv:
            if s.startswith("size:") or s == "touch":
                continue
            if s in ("dark", "light"):
                page.evaluate("(m) => { while (FlightPath.theme.theme() !== m) FlightPath.theme.cycle(); }", s)
            elif s.startswith("click:"):
                page.click(s[6:])
            elif s.startswith("dbl:"):
                x, y = device_point(page, s[4:])
                page.mouse.dblclick(x, y)
            elif s.startswith("hover:"):
                x, y = device_point(page, s[6:])
                page.mouse.move(x, y)
            elif s.startswith("fill:"):
                sel, val = s[5:].split("=", 1)
                page.fill(sel, val)
            elif s.startswith("key:"):
                page.keyboard.press(s[4:])
            elif s.startswith("type:"):
                page.keyboard.type(s[5:])
                page.keyboard.press("Enter")
            elif s.startswith("js:"):
                print("js:", page.evaluate(s[3:]))
            elif s.startswith("wait:"):
                page.wait_for_timeout(int(s[5:]))
            elif s.startswith("out:"):
                out_name = s[4:]
            page.wait_for_timeout(150)
        OUT_DIR.mkdir(exist_ok=True)
        path = OUT_DIR / (out_name + ".png")
        page.screenshot(path=str(path))
        print("wrote", path)
        print("code:", page.evaluate("() => FlightPath.model.code()"))
        for line in logs:
            print(line)
        b.close()


if __name__ == "__main__":
    main(sys.argv[1:])
