#!/usr/bin/env python3
"""Check finite-solution proofs through the engine, async editor and offline pack."""

import argparse
from functools import partial
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Thread

from playwright.sync_api import sync_playwright
from verify_membership import QuietHandler

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]


def check(browser, url, *, benchmark=False, build=None):
    page = browser.new_page(reduced_motion="reduce")
    requests, errors = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("request", lambda request: requests.append(request.url))
    page.add_init_script(path=HERE / "async_proof_fixture.js")
    if build:
        def serve(route):
            if route.request.url == url:
                route.fulfill(path=build, content_type="text/html; charset=utf-8")
            else:
                route.abort()
        page.route("**/*", serve)
    try:
        page.goto(url)
        page.wait_for_function("Matchin.physics.store.status === 'ready'")
        report = page.evaluate((HERE / "solution_set_cases.js").read_text(), {"benchmark": benchmark})
        if errors:
            report["cases"].append({"id": "PAGE-ERRORS", "status": "FAIL", "error": errors})
        if build and requests != [url]:
            report["cases"].append({"id": "OFFLINE-PACK", "status": "FAIL", "error": requests})
        return report
    finally:
        page.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--chromium", default=shutil.which("chromium"))
    parser.add_argument("--benchmark", action="store_true", help="Compare both routes on the modular build")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=ROOT))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with TemporaryDirectory() as directory, sync_playwright() as playwright:
            build = Path(directory) / "Matchin.html"
            subprocess.run([sys.executable, ROOT / "Matchin/pack.py", build], check=True)
            browser = playwright.chromium.launch(executable_path=args.chromium)
            reports = {
                "chromium": browser.version,
                "modular": check(browser, f"http://127.0.0.1:{server.server_port}/Matchin/?solutionSets=1", benchmark=args.benchmark),
                "pack": check(browser, "http://matchin.test/standalone?solutionSets=1", build=build),
            }
    finally:
        server.shutdown()
        server.server_close()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(reports, ensure_ascii=False, indent=2) + "\n")
    failures = 0
    for name in ("modular", "pack"):
        cases = reports[name]["cases"]
        failed = [case for case in cases if case["status"] != "PASS"]
        print(f"{name} {len(cases) - len(failed)}/{len(cases)} PASS")
        for case in failed:
            print(case)
        failures += len(failed)
    return bool(failures)


if __name__ == "__main__":
    raise SystemExit(main())
