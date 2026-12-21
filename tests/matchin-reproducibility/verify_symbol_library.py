"""Palette, live caret, single lesson and fixed description geometry."""
import shutil
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from verify_tasks import ROOT, QuietHandler, ready


def check(page, url):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url)
    ready(page)
    ev = page.evaluate
    ev("window.f=Matchin.fields[0]; true")
    categories = page.locator(".symbol-category")
    page.keyboard.insert_text("1/2")
    fraction = page.locator(".formula mfrac").first.bounding_box()
    page.mouse.click(fraction["x"] - 3, fraction["y"] + fraction["height"]/2)
    for _ in range(3):
        page.keyboard.press("ArrowRight")
    address = ev("f.editor.view().fractionAddress")
    assert address["edge"] == "denominator-start"
    categories.first.hover()
    page.locator('[data-symbol="β"]').hover()
    assert ev("document.activeElement===f.input && !f.caret.hidden")
    assert ev("f.editor.view().fractionAddress") == address
    page.keyboard.press("Escape")
    assert ev("document.activeElement===f.input && !f.caret.hidden")
    assert ev("f.editor.view().fractionAddress") == address
    page.keyboard.press("Control+a")
    page.keyboard.insert_text("1+2")
    page.keyboard.press("ArrowLeft")
    page.keyboard.press("Shift+ArrowRight")
    before = ev("[f.anchor,f.head,f.editor.view().revision]")
    categories.first.hover()
    alpha = page.locator('[data-symbol="α"]')
    expect(alpha).to_be_visible()
    categories.first.click()
    assert ev("document.activeElement===f.input")
    assert ev("[f.anchor,f.head,f.editor.view().revision]") == before
    alpha.click()
    assert ev("document.activeElement===f.input && f.editor.view().text==='1+α'")
    categories.last.click()
    page.locator('[data-symbol="+"]').click()
    categories.nth(1).click()
    page.locator('[data-symbol="sin"]').click()
    assert ev("f.editor.view().text.startsWith('1+α+sin(') && document.activeElement===f.input")
    ev("window.g=Matchin.createField(765,100);true")
    categories.first.click()
    alpha.drag_to(page.locator('.field[data-field="2"] > .math-viewport'))
    assert ev("document.activeElement===g.input && g.editor.view().text==='α'")
    page.keyboard.insert_text("+1")
    assert ev("g.editor.view().text==='α+1'")
    title = page.locator('.component-panel[data-field="2"] .component-title')
    height = ev("document.querySelector('.components-dock').offsetHeight")
    title.click()
    assert ev("document.querySelector('.components-dock').offsetHeight") == height
    page.locator('.context-option', has_text="Механика").click()
    expect(title).to_contain_text("Механика")
    assert ev("document.querySelector('.components-dock').offsetHeight") == height
    assert ev("""async()=>{
      const starts=await Promise.all([1,2].map(()=>Matchin.tasks.start({id:'EQ001'},()=>.75)));
      window.lessonField=starts[0];
      return !!lessonField && !starts[1];
    }""")
    expect(page.locator('.field[data-task]')).to_have_count(1)
    expect(page.locator('.component-panel[data-task]')).to_contain_text("Пример 1")
    expect(page.locator(".example-time")).not_to_have_text("00:00")
    ev("window.h=Matchin.createField(60,300);h.focus()")
    expect(page.locator('.task-tiles:visible,[data-mode=task]:visible')).to_have_count(0)
    assert ev("h.useRoleMenu()")
    assert ev("Matchin.tasks.start({id:'EQ001'},()=>.75,h)") is None
    for width in [1200, 390, 1000]:
        page.set_viewport_size({"width": width, "height": 780})
        page.wait_for_timeout(200)
        box = page.locator(".field[data-task]").bounding_box()
        assert abs(box["x"] + box["width"]/2 - width/2) < 2, box
        assert ev("""() => {
            const center = el => {const r=el.getBoundingClientRect();return r.left+r.width/2};
            return Math.abs(center(h.root)-center(h.restrictionsPanel))<2;
        }""")
    page.set_viewport_size({"width": 390, "height": 780})
    categories.first.tap()
    alpha.tap()
    assert ev("document.activeElement===h.input && h.editor.view().text==='α'")
    page.locator(".symbol-category").first.tap()
    ev("lessonField.focus()")
    page.keyboard.press("Control+a")
    page.keyboard.insert_text("y=3,75")
    expect(page.locator(".component-panel[data-task] strong")).to_have_text("Пример 2", timeout=15000)
    assert ev("document.querySelectorAll('.field[data-task]').length===1")
    assert not errors, errors
    print("PASS", url)


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=ROOT)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
            for path in ["index.html", "build/Matchin.html"]:
                page = browser.new_page(has_touch=True, viewport={"width": 1200, "height": 780})
                check(page, f"http://127.0.0.1:{server.server_port}/Matchin/{path}")
                page.close()
            browser.close()
        server.shutdown()
