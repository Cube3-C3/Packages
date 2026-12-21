#!/usr/bin/env python3
"""Exercise numeric set inference and power domains through the browser build."""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import shutil
from threading import Thread

from playwright.sync_api import sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def run_cases(script, chromium):
    root = Path(__file__).resolve().parents[2]
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=root))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=chromium)
            page = browser.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(f"http://127.0.0.1:{server.server_port}/Matchin/")
            page.wait_for_function("Matchin.physics.store.status === 'ready'")
            results = page.evaluate(script.read_text())
            if errors:
                raise RuntimeError(errors)
            return {**results, "chromium": browser.version}
    finally:
        server.shutdown()


def verify(script):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--chromium", default=shutil.which("chromium"))
    args = parser.parse_args()
    results = run_cases(Path(__file__).with_name(script), args.chromium)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(results, ensure_ascii=False, indent=2) + "\n")
    for row in results["cases"]:
        print(row["status"], row["id"], row.get("error", ""))
    if any(row["status"] != "PASS" for row in results["cases"]):
        raise SystemExit(1)


if __name__ == "__main__":
    verify("membership_cases.js")
