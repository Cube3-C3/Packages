"""Run with the repository server URL, e.g. http://localhost:3000."""
import os
import shutil
import sys
from playwright.sync_api import sync_playwright


def verify(page, url):
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.add_init_script("localStorage.setItem('matchin.tour.v1','1')")
    page.goto(url)

    def ready():
        page.wait_for_function("!!window.Matchin?.physics.store.catalogue")
        page.evaluate("window.field=Matchin.fields[0];true")

    def enter(value, keys=False):
        page.evaluate("field.focus()")
        page.keyboard.press("Control+a")
        if keys:
            for char in value:
                page.keyboard.insert_text(char)
        else:
            page.keyboard.insert_text(value)
        return page.evaluate("""() => {
          const v=field.editor.view(), parts=[];
          function visit(n){
            if(n.kind==='dimension_unit'||n.kind==='variable_base')parts.push(n.kind+' '+n.value);
            if(n.kind==='binod')parts.push(n.operator);
            n.children.forEach(visit);
          }
          visit(v.expressionTree);
          if(!v.complete||v.rejection)throw Error(v.text);
          return parts;
        }""")

    ready()
    setting = page.locator("#latin-units")
    assert setting.is_checked()
    assert enter("2m") == ["dimension_unit m"]
    page.locator("#input-settings").click()
    setting.uncheck()
    page.keyboard.press("Escape")
    assert enter("2m") == ["*", "variable_base m"]
    page.reload()
    ready()
    assert not setting.is_checked()
    assert enter("2kg") == ["*", "*", "variable_base k", "variable_base g"]
    assert enter("20°C") == ["dimension_unit °C"]
    assert enter("2м") == ["dimension_unit м"]
    assert enter("sin(x)") == ["variable_base x"]
    for count in (1, 2, 3, 7):
        enter("+".join(f"x_{n}" for n in range(count)))
        page.wait_for_function("!field.proofPending")
        sizes = page.locator(".physics-row").evaluate_all(
            "rows=>rows.map(r=>[r.offsetWidth,r.offsetHeight,r.offsetTop])")
        assert len(sizes) == count and all(s[:2] == [74, 74] for s in sizes), sizes
        assert len(set(s[2] for s in sizes[:3])) == 1
        assert page.locator(".physics-symbol sub").all_text_contents() == list(map(str, range(count)))
    for view in ("row", "list"):
        if view == "list":
            page.locator(".domain-toggle").click()
            page.wait_for_selector(".domain-current sub")
            assert page.locator(".domain-current sub").count() == 7
        assert page.locator(".physics-panel").evaluate(
            "p=>p.scrollWidth===p.clientWidth && p.scrollHeight>p.clientHeight")
    assert enter("F=ma", True) == ["variable_base F", "*", "variable_base m", "variable_base a"]
    assert page.evaluate("field.startTransformationHistory()")
    enter("F=am")
    page.wait_for_function("!field.proofPending")
    assert page.evaluate("field.transformationHistory.lastResult.accepted")
    assert not errors, errors
    print("PASS", url, flush=True)


with sync_playwright() as pw:
    for path, width in [("/Matchin/", 1280), ("/Matchin/build/Matchin.html", 390)]:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM", shutil.which("chromium")))
        page = browser.new_page(viewport={"width": width, "height": 800})
        verify(page, sys.argv[1].rstrip("/") + path)
        page.close()
        browser.close()
