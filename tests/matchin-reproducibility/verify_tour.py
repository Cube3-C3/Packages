"""Run against the repository's HTTP server. Use CHROMIUM to override the binary."""
import os
import shutil
import sys
from playwright.sync_api import sync_playwright

EXPECTED = [
    "((1)/(2))", "(3+((1)/(2)))", "(3+((1)/(2)))", "0.5+0,5", "0,3(45)",
    "x_[2]^3", "x^4", "(x+1)", "y",
    "sinx+1", "sin(x)", "sin^2(x)", "log(2;x)", "log(2;x)^3", "log^3(2;x)", "sin(x",
    "x=1∧y=2", "x=1∧y=2", "x=1∨x=2", "x=1∨x=2",
    "3((м)/(с))", "3м^2", "(3м)^2", "1м", "2x", "x=3", "2x+3-3=7-3",
]
SEEN = "localStorage.getItem('matchin.tour.v1')"
WORK = """()=>{const f=Matchin.fields[0];return [Matchin.fields.length,f.editor.view().text,
  f.anchor,f.head,f.editor.history.length,f.transformationHistory?.entries.length,
  localStorage.getItem('matchin.attempts.v1')]}"""


def verify(page, url):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url)
    page.wait_for_selector("#tour[open]")
    assert not page.evaluate(SEEN)
    page.reload()
    page.wait_for_selector("#tour[open]")
    assert not page.evaluate(SEEN)
    page.evaluate("matchinTour.beat=55")
    for index, expected in enumerate(EXPECTED):
        page.wait_for_selector("#tour .next:enabled", timeout=35000)
        assert page.locator("#tour .next").inner_text() != "Повторить", page.locator("#tour p").inner_text()
        result = page.frames[1].evaluate("""()=>{
          const f=Matchin.fields[0], v=f.editor.view(), h=f.transformationHistory;
          return [v.text, v.complete, !!v.rejection, !!h?.lastResult?.accepted,
                  !!h?.recordRevision, !!f.proofPending];
        }""")
        assert result[:3] == [expected, index != 15, index == 15], (index, result)
        if index >= 23:
            assert result[3:] == [True, True, False], result
        assert not page.evaluate(SEEN)
        if index == 0:
            page.mouse.wheel(0, 100)
            page.wait_for_function("document.querySelector('#tour small').textContent.includes('2 из')")
        else:
            page.locator("#tour .next").click()
    assert page.evaluate(SEEN)
    page.reload()
    assert not page.locator("#tour").count()
    page.wait_for_function("!!Matchin.physics.store.catalogue")
    page.keyboard.insert_text("x+2=5")
    assert page.evaluate("Matchin.fields[0].startTransformationHistory()")
    page.keyboard.press("Control+a")
    before = page.evaluate(WORK)
    assert before[1:4] == ["x+2=5", 0, 5], before
    page.locator("#tour-launch").click()
    page.wait_for_selector("#tour .next:enabled")
    page.locator("#tour .leave").click()
    assert page.evaluate(WORK) == before
    page.evaluate("localStorage.removeItem('matchin.tour.v1')")
    page.reload()
    page.locator("#tour .leave").click()
    assert page.evaluate(SEEN)
    assert not errors, errors
    print("PASS", url, len(EXPECTED), "episodes and lifecycle", flush=True)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM", shutil.which("chromium")))
    for path in sys.argv[1:]:
        page = browser.new_page(viewport={"width":390 if path.endswith(".html") else 1280, "height":820})
        verify(page, path)
        page.close()
    browser.close()
