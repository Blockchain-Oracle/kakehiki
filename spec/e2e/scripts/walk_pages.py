"""Open each page like a first-time visitor, desktop and phone, dark and light, and report what a person would hit.

For live pages that poll (they never reach network idle): waits for load, then a settle, then reads
- the HTTP status of the page itself,
- sideways scroll (document wider than the viewport),
- broken images,
- console errors and failed requests (4xx/5xx) on the same origin.

    uv run --with playwright python context/e2e/scripts/walk_pages.py <base> "/,/markets,..." [--settle 2.5]
"""

import argparse
import sys

from playwright.sync_api import sync_playwright

VIEWS = [("desktop", 1440, 900, False), ("phone", 390, 844, True)]
SCHEMES = ["dark", "light"]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("base")
    ap.add_argument("routes")
    ap.add_argument("--settle", type=float, default=2.5)
    a = ap.parse_args()
    base = a.base.rstrip("/")
    routes = [r for r in a.routes.split(",") if r]
    problems = 0
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for view, w, h, mobile in VIEWS:
            for scheme in SCHEMES:
                ctx = browser.new_context(
                    viewport={"width": w, "height": h},
                    is_mobile=mobile,
                    has_touch=mobile,
                    color_scheme=scheme,
                )
                page = ctx.new_page()
                errors: list[str] = []
                failed: list[str] = []
                page.on("console", lambda m: errors.append(m.text[:160]) if m.type == "error" else None)
                page.on(
                    "response",
                    lambda r: failed.append(f"{r.status} {r.url[len(base):][:90]}")
                    if r.status >= 400 and r.url.startswith(base)
                    else None,
                )
                for route in routes:
                    errors.clear()
                    failed.clear()
                    try:
                        resp = page.goto(base + route, wait_until="load", timeout=45000)
                        status = resp.status if resp else 0
                    except Exception as e:  # noqa: BLE001
                        print(f"FAIL {view}/{scheme} {route}: {str(e).splitlines()[0][:140]}")
                        problems += 1
                        continue
                    page.wait_for_timeout(int(a.settle * 1000))
                    info = page.evaluate(
                        """() => ({
                          over: document.documentElement.scrollWidth - window.innerWidth,
                          broken: [...document.images].filter(i => i.complete && i.naturalWidth === 0 && i.src)
                            .map(i => i.src.slice(-60)),
                          title: document.title,
                        })"""
                    )
                    notes = []
                    expected_404 = "nope" in route
                    if status >= 400 and not expected_404:
                        notes.append(f"HTTP {status}")
                    if info["over"] > 1:
                        notes.append(f"sideways {info['over']}px")
                    if info["broken"]:
                        notes.append(f"broken img {info['broken'][:2]}")
                    errs = [e for e in errors if not (expected_404 and "404" in e)]
                    if errs:
                        notes.append(f"console {errs[:2]}")
                    bad = [f for f in failed if not (expected_404 and f.startswith("404"))]
                    if bad:
                        notes.append(f"requests {bad[:3]}")
                    if notes:
                        problems += 1
                        print(f"ISSUE {view}/{scheme} {route} [{info['title'][:40]}]: {'; '.join(notes)}")
                    else:
                        print(f"ok    {view}/{scheme} {route} [{info['title'][:40]}] {status}")
                ctx.close()
        browser.close()
    print(f"\n{problems} page views with issues")
    return 0


if __name__ == "__main__":
    sys.exit(main())
