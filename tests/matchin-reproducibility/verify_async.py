#!/usr/bin/env python3
"""Check asynchronous equivalence against actual editor input and worker replies."""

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


ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
CATALOGUE_REVISION = "e3a58c3da8042a8f6e285d67554adf77e4454c42"


def run(browser, url, build=None):
    page = browser.new_page(reduced_motion="reduce")
    errors = []
    requests = []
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
        report = page.evaluate((HERE / "async_proof_cases.js").read_text())
        if errors:
            report["cases"].append({"id": "BROWSER-ERRORS", "status": "FAIL", "error": errors})
        if build and requests != [url]:
            report["cases"].append({"id": "PACK-NETWORK", "status": "FAIL", "error": requests})
        return report["cases"]
    finally:
        page.close()


def live_catalogue(browser, url):
    page = browser.new_page(reduced_motion="reduce")
    page.add_init_script(path=HERE / "async_proof_fixture.js")
    # The first-run tour opens a second editor at the same revision. Measure
    # only the catalog requests of the editor whose worker is under test.
    page.add_init_script("localStorage.setItem('matchin.tour.v1','1')")
    prefix = f"https://raw.githubusercontent.com/Cube3-C3/Packages/{CATALOGUE_REVISION}/math_data/"
    loaded = []

    def serve(route):
        name = route.request.url.removeprefix(prefix)
        if name in {"transforms.json", "inference.json"}:
            loaded.append(name)
            route.fulfill(path=ROOT / "math_data" / name, content_type="application/json")
        else:
            route.abort()

    try:
        page.route(prefix.replace("math_data/", "Fis_data/*"),
                   lambda route: route.fulfill(path=ROOT / "Fis_data" / route.request.url.split("/")[-1],
                                               content_type="application/json"))
        page.route(prefix.replace("math_data/", "Projection/content-policy.json"),
                   lambda route: route.fulfill(path=ROOT / "Projection/content-policy.json",
                                               content_type="application/json"))
        page.route(prefix + "*", serve)
        page.goto(url + "?ref=" + CATALOGUE_REVISION)
        page.wait_for_function("Matchin.physics.store.status === 'ready'")
        actual = page.evaluate("""async () => {
          const field = Matchin.fields[0];
          field.act({type:'INSERT',text:'x^2=4',origin:'PASTE'});
          const admitted = await field.startTransformationHistory();
          field.act({type:'REPLACE',start:0,end:5,text:'x=2∨x=-2',origin:'PASTE'});
          while (field.proofPending) await new Promise(resolve => setTimeout(resolve, 10));
          return {
            admitted, accepted:field.transformationHistory?.lastResult.accepted,
            revisions:proofFixture.requests.flatMap(job => job.inputs ? [job.inputs.source.revision] : [])
          };
        }""")
        expected = {"admitted": True, "accepted": True, "revisions": [CATALOGUE_REVISION]}
        ok = actual == expected and sorted(loaded) == ["inference.json", "transforms.json"]
        return {"id": "LIVE-CATALOGUE", "status": "PASS" if ok else "FAIL", **({} if ok else {"error": actual})}
    finally:
        page.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--chromium", default=shutil.which("chromium"))
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=ROOT))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with TemporaryDirectory() as temp_dir, sync_playwright() as playwright:
            build = Path(temp_dir) / "Matchin.html"
            subprocess.run([sys.executable, ROOT / "Matchin/pack.py", build], check=True)
            browser = playwright.chromium.launch(executable_path=args.chromium)
            url = f"http://127.0.0.1:{server.server_port}/Matchin/"
            reports = {
                "modular": [*run(browser, url), live_catalogue(browser, url)],
                "pack": run(browser, "http://matchin.test/standalone", build),
            }
            version = browser.version
    finally:
        server.shutdown()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps({"chromium": version, **reports}, ensure_ascii=False, indent=2) + "\n")
    for mode, cases in reports.items():
        for case in cases:
            print(mode, case["status"], case["id"], case.get("error", ""))
    if any(case["status"] != "PASS" for cases in reports.values() for case in cases):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
