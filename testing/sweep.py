#!/usr/bin/env python
"""
FlightPath regression sweep. A kept dev tool, not scratch. Lives in the repo's
testing/, beside the harness pages it drives.

Usage (from anywhere):
    /c/Python314/python w:/tools/flightpath/testing/sweep.py [f1_codes_gen_test ...]

With no arguments runs DEFAULT_TESTS. Names may omit the .html suffix.
Drives a headless Chromium-family browser (Playwright's own, else the
installed Edge or Chrome, see browser.py) through every harness, polls
document.title for the "PASS n" / "FAIL n" summary each harness writes,
prints a fixed-width test / status / detail table ending in ALL PASS or
SOME FAILED, and exits 0 or 1. A new harness is added to DEFAULT_TESTS in
the same commit that creates it, or it never runs again.

Most harnesses load over file://, as the application itself must work
from disk. The ones marked "http" need an origin: f4 drives the booted
page inside an iframe, which a file:// page may not reach into, u2
measures the names it draws there, g1 drives the grid editor and s1 the
Scenarios pull-down. For those the
sweep serves the application folder on 127.0.0.1 at a port the system
picks, with address reuse off so it can never answer for another server's
port, and stops it when the run ends.
"""
import functools
import http.server
import re
import sys
import threading
import time
import pathlib

# This directory is the public docroot: never leave a __pycache__ here.
sys.dont_write_bytecode = True
from browser import launch

TESTING_DIR = pathlib.Path(__file__).resolve().parent
APP_DIR = TESTING_DIR.parent

DEFAULT_TESTS = [
    ("f1_codes_gen_test.html", "file"),
    ("f2_engine_test.html", "file"),
    ("f3_terminal_test.html", "file"),
    ("f4_ui_page_test.html", "http"),
    ("u2_device_names_test.html", "http"),
    ("g1_grid_levels_test.html", "http"),
    ("s1_scenarios_test.html", "http"),
    ("s3_exercises_test.html", "file"),
    ("g2_generated_test.html", "file"),
    ("o1_ospf_test.html", "http"),
    ("b1_background_traffic_test.html", "http"),
    ("a1_builder_test.html", "http"),
    ("a2_topologies_test.html", "http"),
    ("v1_ipv6_test.html", "http"),
    ("w1_access_test.html", "http"),
    ("w2_access_test.html", "http"),
    ("w3_access_test.html", "http"),
    ("r1_vyos_test.html", "http"),
]

POLL_S = 0.3
DEADLINE_S = 60


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class Server(http.server.ThreadingHTTPServer):
    allow_reuse_address = False
    daemon_threads = True


def serve():
    srv = Server(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(APP_DIR)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def run(tests):
    # Failure details quote page text (sniffer rows have arrows); never crash printing them.
    sys.stdout.reconfigure(encoding="utf-8", errors="backslashreplace")
    try:
        from playwright.sync_api import sync_playwright
    except Exception as e:  # noqa: BLE001
        print("PLAYWRIGHT-MISSING:", e)
        print("Install once with:  /c/Python314/python -m pip install playwright")
        return 2

    schemes = dict(DEFAULT_TESTS)
    srv = serve()
    base = "http://127.0.0.1:%d/testing/" % srv.server_address[1]
    results = []
    try:
        with sync_playwright() as p:
            browser = launch(p)
            page = browser.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append("pageerror: %s" % e))
            for tf in tests:
                if not tf.endswith(".html"):
                    tf += ".html"
                path = TESTING_DIR / tf
                if not path.exists():
                    results.append((tf, "MISSING", str(path)))
                    continue
                del errors[:]
                url = base + tf if schemes.get(tf) == "http" else path.as_uri()
                page.goto(url)
                end = time.time() + DEADLINE_S
                summary = None
                while time.time() < end:
                    title = page.title() or ""
                    m = re.match(r"^(PASS|FAIL)\s+(\d+)", title)
                    if m:
                        summary = (m.group(1), "title=" + title)
                        break
                    if errors:
                        summary = ("FATAL", errors[0][:160])
                        break
                    time.sleep(POLL_S)
                if not summary:
                    summary = ("TIMEOUT", "")
                if summary[0] != "PASS":
                    try:
                        out = page.evaluate(
                            "() => { var el = document.getElementById('out'); return el ? el.innerText : ''; }"
                        )
                        failing = [ln for ln in out.split("\n") if ln.startswith("FAIL")]
                        if failing:
                            summary = (summary[0], summary[1] + " | " + " ; ".join(failing[:6])[:900])
                    except Exception:  # noqa: BLE001
                        pass
                results.append((tf, summary[0], summary[1]))
            browser.close()
    finally:
        srv.shutdown()
        srv.server_close()

    all_pass = True
    print(f"{'test':<30} {'status':<8} detail")
    print("-" * 100)
    for tf, status, detail in results:
        print(f"{tf:<30} {status:<8} {detail}")
        if status != "PASS":
            all_pass = False
    print()
    print("ALL PASS" if all_pass else "SOME FAILED")
    return 0 if all_pass else 1


if __name__ == "__main__":
    sys.exit(run(sys.argv[1:] or [t for t, _ in DEFAULT_TESTS]))
