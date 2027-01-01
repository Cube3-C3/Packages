"""Run Dotchin MANIPULATIONS §§5–8 in both Matchin distributions."""
import shutil
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from verify_tasks import QuietHandler, ROOT, enter, ready


def check(page, url):
    page.goto(url)
    ready(page)
    ev = page.evaluate
    ev("window.f = Matchin.fields[0]; f.move(320,300)")
    press = page.keyboard.press

    def read():
        return ev("f.editor.clipboardText(0,f.editor.view().text.length)")

    def select_all():
        ev("f.select(0,f.editor.view().text.length,null,false)")

    def point(char):
        return ev("""char => {
            const r=f.units.find(u=>u.dom.textContent===char).dom.getBoundingClientRect();
            return [r.x+r.width/2,r.y+r.height/2];
        }""", char)

    def verify_change(before, after, count):
        assert read() == after, (before, after, read())
        assert ev("f.editor.history.length") == count + 1
        press("Control+z")
        assert read() == before, read()
        press("Control+y")
        assert read() == after, read()

    for before, side, target, after in [
        ("a+b/c+d", -1, "a", "(a+b)/c+d"),
        ("a+b/c+d", 1, "d", "a+b/(c+d)"),
        ("(a+b)/c", -1, "b", "a+b/c"),
        ("a/(b+c)", 1, "b", "a/b+c"),
    ]:
        enter(page, before)
        bar = page.locator('[data-enclosure-part="fraction-bar"]').bounding_box()
        x, y = point(target)
        count = ev("f.editor.history.length")
        page.mouse.move(bar["x"] + (bar["width"] if side > 0 else 0), bar["y"] + 1)
        expect(page.locator(".scope-dot")).to_be_visible()
        page.mouse.down(button="right")
        page.mouse.move(x + side * 4, y, steps=4)
        assert read() == before
        page.mouse.up(button="right")
        verify_change(before, after, count)

    mini = page.locator(".sym-panel input")
    enter(page, "12/18")
    select_all()
    count = ev("f.editor.history.length")
    mini.fill("/0")
    expect(page.locator(".sym-panel button")).to_be_disabled()
    mini.press("Escape")
    assert read() == "12/18"
    ev("f.select(0,0,null,false)")
    select_all()
    mini.fill("/6")
    mini.press("Enter")
    verify_change("12/18", "2/3", count)

    enter(page, "a/b")
    select_all()
    mini.fill("*x")
    mini.press("Enter")
    conditions = ev("f.editor.view().conditions")
    assert "x ≠ 0" in conditions and "b ≠ 0" in conditions, conditions
    press("Control+z")
    assert ev("f.editor.view().conditions") == []
    press("Control+y")
    assert ev("f.editor.view().conditions") == conditions

    enter(page, "2+3+4")
    select_all()
    count = ev("f.editor.history.length")
    page.mouse.click(*point("+"), button="right")
    assert ev("f.column?.plan.operands.length") == 3
    page.keyboard.type("9")
    press("Enter")
    verify_change("2+3+4", "9", count)

    enter(page, "")
    assert read() == ""
    ev("async () => {window.f=await Matchin.tasks.start({id:'EQ001'},()=>.75,f)}")
    rows = page.locator(".history-formula")
    expect(rows).to_have_count(1)
    enter(page, "12/18")
    select_all()
    mini.fill("/6")
    mini.press("Enter")
    assert read() == "2/3"
    page.wait_for_function("!f.proofPending")
    expect(rows).to_have_count(1)
    assert not ev("!!f.taskCompleted")
    assert ev("Matchin.debugProof().accepted") is False
    print("PASS", url, flush=True)


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=ROOT)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
            for path in ["index.html", "build/Matchin.html"]:
                page = browser.new_page(reduced_motion="reduce")
                page.add_init_script("localStorage.setItem('matchin.tour.v1','1')")
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                check(page, f"http://127.0.0.1:{server.server_port}/Matchin/{path}")
                assert not errors, errors
                page.close()
            browser.close()
        server.shutdown()
