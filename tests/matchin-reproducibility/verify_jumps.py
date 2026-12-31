"""Reproduce the corpus audit using the real Matchin registry and proof engine."""
import argparse
import json
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright
from verify_membership import QuietHandler

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--out', type=Path, required=True)
parser.add_argument('--build', choices=['module','standalone'], default='standalone')
parser.add_argument('--chromium', default='/usr/bin/chromium')
groups = ['education','functional','operations','trig','physics','geometry','transfer']
parser.add_argument('--groups', nargs='+', choices=groups, default=groups)
parser.add_argument('--parameters',action='store_true',help='Enumerate fixed-template parameter tuples and check distinct goal shapes')
parser.add_argument('--full-search', action='store_true', help='Use default proof budgets even for adversarial formula probes')
args = parser.parse_args()
# Reuse the independent acceptance oracles rather than computing answers with the prover.
tasks = (HERE/'task_cases.js').read_text()
oracle = tasks[tasks.index('  function rational'):tasks.index('  const sources')]
trig = (ROOT/'tests/projection/trigonometry-rules.test.cjs').read_text()
identities = json.loads(trig.split('const explicitTrigonometry = ')[1].split('};')[0]+'}')
script = (HERE/('parameter_cases.js' if args.parameters else 'jump_cases.js')).read_text().replace('/* oracle */', oracle)
server = ThreadingHTTPServer(('127.0.0.1',0),partial(QuietHandler,directory=ROOT))
Thread(target=server.serve_forever,daemon=True).start()
try:
    with sync_playwright() as pw, args.out.open('w') as stream:
        browser = pw.chromium.launch(executable_path=args.chromium)
        page = browser.new_page()
        suffix = 'build/Matchin.html' if args.build=='standalone' else ''
        if args.build == 'standalone':
            page.route('**/*',lambda route: route.continue_() if route.request.is_navigation_request() else route.abort())
        page.goto(f'http://127.0.0.1:{server.server_port}/Matchin/{suffix}')
        page.wait_for_function("Matchin.tasks.catalog && Matchin.physics.store.status === 'ready'")
        def save(row):
            print(json.dumps(row,ensure_ascii=False),file=stream,flush=True)
        page.expose_function('save',save)
        failures = page.evaluate(script,dict(groups=args.groups,identities=identities,fullSearch=args.full_search))
        print('FAIL', failures)
        browser.close()
        raise SystemExit(int(bool(failures)))
finally:
    server.shutdown()
    server.server_close()
