"""Exercise the actual context menu, editor, worker and history in both builds."""
from functools import partial
from http.server import ThreadingHTTPServer
import shutil
from threading import Thread

from playwright.sync_api import sync_playwright
from verify_tasks import ROOT, QuietHandler, ready, enter


def check(page, url):
    page.goto(url)
    ready(page)
    page.evaluate("window.f=Matchin.fields[0]; true")

    def put(text):
        enter(page, text)
        page.wait_for_function("!f.proofPending")

    def start(text, domain, expected):
        page.evaluate("f.destroy(); window.f=Matchin.createField(400,200,true); true")
        put(text)
        page.locator(".component-title").click()
        menu = page.locator(".context-option")
        options = menu.evaluate_all("buttons=>buttons.map(b=>b.dataset.domain)")
        print(text, options, flush=True)
        assert domain in options and 'algebra' in options, options
        if text == 'A=F*s*cos(α)':
            assert options == ['algebra', 'mechanics']
        page.locator(f'.context-option[data-domain="{domain}"]').click()
        page.wait_for_function("!f.proofPending")
        actual = page.evaluate("f.startTransformationHistory()")
        assert actual == expected, (text, actual, expected)
        if not expected:
            page.wait_for_function("""document.querySelector('.history-start').title.includes('коэффициенты')""")

    def step(text, expected):
        put(text)
        result = page.evaluate("""() => {
            const p=Matchin.debugProof()
            return [p.accepted,p.statementProof?.substitution,p.factors.at(-1).reason]
        }""")
        print(text, result, flush=True)
        assert result[0] == expected, (text, result)

    start('A=F*s*cos(α)', 'mechanics', True)
    step('A=m*a*s*cos(α)', True)
    step('A=3*m*a*s*cos(α)', False)
    start('A=m*a*s*cos(α)', 'mechanics', True)
    step('A=F*s*cos(α)', True)
    start('V=S*h', 'geometry', True)
    step('V=π*R^2*h', True)
    start('V=π*R^2*h', 'geometry', True)
    step('V=S*h', True)
    start('S=3*π*R^2', 'geometry', False)
    start('P=2*R', 'geometry', False)
    start('P=2*π*R', 'geometry', True)
    start('T=2*π*sqrt(l/g)', 'mechanics', True)
    start('T=3*π*sqrt(l/g)', 'mechanics', False)
    start('S=π*R^2', 'geometry', True)
    step('S=4*π*R^2', False)
    start('S=4*π*R^2', 'geometry', True)


if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=ROOT))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
            for entry in ['index.html', 'build/Matchin.html']:
                page = browser.new_page(reduced_motion="reduce")
                page.add_init_script("localStorage.setItem('matchin.tour.v1','1')")
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                check(page, f'http://127.0.0.1:{server.server_port}/Matchin/{entry}')
                assert not errors, errors
                print(entry, 'PASS')
                page.close()
            browser.close()
    finally:
        server.shutdown()
