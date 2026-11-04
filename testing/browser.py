"""
Shared browser launch for the tools in testing/. A kept dev tool, not scratch.

Playwright's own Chromium goes missing whenever Playwright is upgraded
without `playwright install`, so this falls back to the Edge and Chrome
already on the machine rather than failing the run.
"""


def launch(p):
    errors = []
    for kw in ({}, {"channel": "msedge"}, {"channel": "chrome"}):
        try:
            return p.chromium.launch(**kw)
        except Exception as e:  # noqa: BLE001
            errors.append("%s: %s" % (kw.get("channel", "bundled chromium"), str(e).splitlines()[0]))
    raise RuntimeError("no browser could be launched:\n  " + "\n  ".join(errors))
