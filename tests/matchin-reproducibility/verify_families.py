"""Run the same family corpus in the modular page and isolated HTML."""
import argparse
import json
import shutil
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright
from verify_solution_sets import HERE, ROOT, QuietHandler

parser = argparse.ArgumentParser()
parser.add_argument('--chromium',default=shutil.which('chromium'))
args=parser.parse_args()
server=ThreadingHTTPServer(('127.0.0.1',0),partial(QuietHandler,directory=ROOT))
Thread(target=server.serve_forever,daemon=True).start()
failed=False
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=args.chromium)
    for path in ('','build/Matchin.html'):
        page=browser.new_page()
        page.on('pageerror',lambda e: print('ERROR',e))
        page.goto(f'http://127.0.0.1:{server.server_port}/Matchin/'+path)
        page.wait_for_function("Matchin.tasks.catalog && Matchin.physics.store.status==='ready'")
        report=page.evaluate((HERE/'family_cases.js').read_text())
        print(path or 'module',len(report),'tests')
        for case in report:
            if not case['ok']:
                failed=True
                print(json.dumps(case,ensure_ascii=False))
        page.close()
    browser.close()
server.shutdown()
raise SystemExit(failed)
