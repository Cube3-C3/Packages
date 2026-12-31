#!/usr/bin/env python3
"""Exercise the shared editor on both sites and in both standalone builds."""

import argparse
from functools import partial
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import shutil
from threading import Thread

from playwright.sync_api import sync_playwright

from verify_membership import QuietHandler


ROOT = Path(__file__).resolve().parents[2]
EDITOR = "#workspace > .field > .math-viewport textarea"


def state(page):
    return page.evaluate("""() => {
        const {editor,input}= (window.Dotchin || window.Matchin).fields[0];
        const v=editor.view();
        function unit(n) {
            if(n.kind==='dimension_unit')return n.registration;
            return n.children?.map(unit).find(Boolean);
        }
        return {
            text:v.text,value:input.value,complete:v.complete,rejected:!!v.rejection,
            ids:v.map.map(m=>m.id),history:editor.history.length,
            spatial:v.spatial?.role,registration:v.expressionTree&&unit(v.expressionTree),
            fractionEdge:v.fractionAddress?.edge,
            selection:[input.selectionStart,input.selectionEnd,input.selectionDirection],
            fractions:document.querySelectorAll('.formula mfrac').length,
            fences:document.querySelectorAll('.formula [data-fence]:not(.zone-fence)').length
        };
    }""")


def enter(page, value):
    page.locator(EDITOR).focus()
    page.keyboard.press("Control+a")
    page.keyboard.insert_text(value)


def open_site(page, path):
    page.goto(path)
    page.wait_for_function("(window.Dotchin || window.Matchin)?.fields.length === 1")
    if "/Matchin/" in path:
        page.wait_for_function("Matchin.tasks.catalog && Matchin.physics.store.status === 'ready'")


def local_cases(page, path):
    open_site(page, path)
    for text in ("1/2", "1/(2/3)", "(1+2)/(3+4)", "(1/2)^3"):
        enter(page, text)
        before = state(page)
        assert before["complete"] and before["fractions"] > 0, (text, before)
        page.keyboard.press("Control+a")
        page.keyboard.press("Control+c")
        assert page.evaluate("navigator.clipboard.readText()") == text
        page.keyboard.press("Control+v")
        after = state(page)
        assert after["text"] == before["text"] == after["value"]
        assert after["fractions"] == before["fractions"], (text, before, after)
        assert after["fences"] == before["fences"], (text, before, after)

    for alias in ("°С", "°C", "°Ф", "°F"):
        enter(page, "20")
        page.keyboard.insert_text("°")
        waiting = state(page)
        assert waiting["text"] == "20°" and not waiting["complete"]
        page.keyboard.insert_text(alias[-1])
        valid = state(page)
        assert valid["complete"] and valid["text"] == "20" + alias
        assert valid["ids"][:-1] == waiting["ids"]
        if "/Matchin/" in path:
            registration = valid["registration"]
            assert registration["dimensions"] == {"Θ": 1}, registration
            scale = {"numerator": "1", "denominator": "1"} if alias[-1] in "СC" else {"numerator": "5", "denominator": "9"}
            assert registration["scale"] == scale, registration
        page.keyboard.press("Control+z")
        assert state(page)["ids"] == waiting["ids"] and not state(page)["complete"]
        page.keyboard.press("Control+y")
        assert state(page)["ids"] == valid["ids"] and state(page)["complete"]
        page.keyboard.press("Control+a")
        page.evaluate("value => navigator.clipboard.writeText(value)", "-2,5" + alias)
        page.keyboard.press("Control+v")
        pasted = state(page)
        assert pasted["complete"] and pasted["text"] == "-2,5" + alias

    enter(page, "sin")
    waiting = state(page)
    assert not waiting["complete"] and waiting["text"] == "sin"
    page.keyboard.press("Control+z")
    page.keyboard.press("Control+y")
    restored = state(page)
    assert restored["ids"] == waiting["ids"] and not restored["complete"]

    enter(page, "112")
    page.keyboard.press("Home")
    page.keyboard.press("ArrowRight")
    before = state(page)
    page.evaluate("""() => {
        const {input}=(window.Dotchin || window.Matchin).fields[0];
        input.dispatchEvent(new InputEvent('beforeinput',{inputType:'insertReplacementText',data:'1',cancelable:false}));
        input.setRangeText('1',1,1,'end');
        input.dispatchEvent(new InputEvent('input',{inputType:'insertReplacementText',data:'1'}));
    }""")
    after = state(page)
    assert after["text"] == "1112" and after["history"] == before["history"] + 1
    assert [after["ids"][0], *after["ids"][2:]] == before["ids"]

    enter(page, "a+2")
    page.keyboard.press("Home")
    page.keyboard.press("Shift+ArrowRight")
    before = state(page)
    cdp = page.context.new_cdp_session(page)
    try:
        cdp.send("Input.imeSetComposition", {"text": "я", "selectionStart": 1, "selectionEnd": 1})
        assert state(page)["ids"] == before["ids"]
        cdp.send("Input.insertText", {"text": "я"})
    finally:
        cdp.detach()
    after = state(page)
    assert after["text"] == "я+2" and after["history"] == before["history"] + 1
    page.keyboard.press("Control+z")
    restored = state(page)
    assert restored["ids"] == before["ids"] and restored["selection"] == before["selection"]


def cross_site(page, source, target):
    open_site(page, source)
    enter(page, "(1/2)^3")
    page.keyboard.press("Control+a")
    page.keyboard.press("Control+c")
    assert page.evaluate("navigator.clipboard.readText()") == "(1/2)^3"
    open_site(page, target)
    page.keyboard.press("Control+v")
    pasted = state(page)
    assert pasted["complete"] and pasted["fractions"] == 1, pasted
    assert page.locator(".formula msup mfrac").count() == 1


def spatial_cases(page, path):
    open_site(page, path)
    field = page.locator("#workspace > .field").first
    viewport = field.locator(":scope > .math-viewport")
    caret = viewport.locator(".math-caret:not(.alternative)")
    formula = viewport.locator(".formula")
    key = page.keyboard.press

    enter(page, "1/2")
    fraction = formula.locator("mfrac").bounding_box()
    page.mouse.click(fraction["x"] - 3, fraction["y"] + fraction["height"] / 2)
    edges = ("before", "numerator-start", "numerator-end", "denominator-start", "denominator-end", "after")
    assert caret.evaluate("caret => getComputedStyle(caret).width") == "1.5px"
    for edge in edges:
        assert state(page)["fractionEdge"] == caret.get_attribute("data-fraction-edge") == edge, (path, edge)
        if edge != "after":
            key("ArrowRight")
    key("Backspace")
    assert state(page)["fractionEdge"] == "denominator-end"
    key("ArrowLeft")
    before = state(page)
    key("Backspace")
    assert state(page)["text"] == "12"
    key("Control+z")
    assert state(page)["ids"] == before["ids"] and state(page)["fractionEdge"] == "denominator-start"

    enter(page, "2/3")
    key("Home")
    page.keyboard.insert_text("1")
    assert state(page)["text"] == "(1+((2)/(3)))"
    assert formula.locator("[data-mixed-join]").count() == 1

    enter(page, "root(8)")
    assert formula.locator("mroot [data-default-degree]").count() == 1
    hook = formula.locator('svg[data-enclosure-part="root-hook"]')
    assert hook.count() == 1 and hook.bounding_box()["height"] > 0
    key("Home")
    key("ArrowUp")
    assert state(page)["spatial"] == "degree"
    page.keyboard.insert_text("3")
    assert state(page)["text"] == "root(8;3)" and formula.locator("[data-default-degree]").count() == 0
    key("Backspace")
    assert state(page)["text"] == "root(8)" and formula.locator("[data-default-degree]").count() == 1
    enter(page, "root(8;3)")
    key("Home")
    key("ArrowRight")
    key("Backspace")
    assert state(page)["text"] == "(8;3)" and not state(page)["complete"]
    key("Control+z")
    assert state(page)["complete"] and state(page)["text"] == "root(8;3)"

    enter(page, "z")
    for char in "_i,j":
        page.keyboard.insert_text(char)
    assert state(page)["text"] == "z_[i,j]" and state(page)["spatial"] == "indices"
    assert formula.locator("msub .zone-fence").count() == 2
    page.keyboard.insert_text("+")
    assert state(page)["text"] == "z_[i,j]"
    key("ArrowUp")
    key("ArrowUp")
    page.keyboard.insert_text("2")
    assert state(page)["text"] == "z_[i,j]^2" and formula.locator("msubsup,msup").count() == 1


def selection_cases(page, path):
    open_site(page, path)
    field = page.locator("#workspace > .field").first
    formula = field.locator(":scope > .math-viewport .formula")

    def button(action):
        return field.locator(f'[data-selection-action="{action}"]')

    for action, expected in (("group", "2(z+1)"), ("module", "2|z+1|"), ("root", "2root(z+1)")):
        enter(page, "2z+1")
        page.keyboard.press("End")
        for _ in range(3):
            page.keyboard.press("Shift+ArrowLeft")
        before = state(page)
        assert before["selection"] == [1, 4, "backward"]
        button(action).hover()
        selected = formula.locator(".selection-symbol")
        assert selected.count() == 0
        assert field.locator(f'.wrap-outline[data-kind="{action}"]').is_visible()
        assert state(page)["ids"] == before["ids"]
        assert field.locator(":scope > .math-viewport .selection-layer > *").count() == 0
        button(action).click()
        assert state(page)["text"] == expected
        page.keyboard.press("Control+z")
        assert state(page)["ids"] == before["ids"] and state(page)["selection"] == before["selection"]

    enter(page, "(z+1)")
    page.keyboard.press("Control+a")
    button("unwrap").hover()
    assert formula.locator(".selection-symbol[data-fence]").count() == 2
    button("unwrap").click()
    assert state(page)["text"] == "z+1"
    page.keyboard.press("Control+a")
    button("delete").click()
    assert state(page)["text"] == ""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--chromium", default=shutil.which("chromium"))
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=ROOT))
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{server.server_port}"
    paths = ("/Dotchin/", "/Dotchin/build/Dotchin.html", "/Matchin/", "/Matchin/build/Matchin.html")
    cases = []
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=args.chromium)
            context = browser.new_context(permissions=["clipboard-read", "clipboard-write"], reduced_motion="reduce")
            context.add_init_script("localStorage.setItem('matchin.tour.v1','1')")
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            for path in paths:
                for name, run in (("input", local_cases), ("spatial", spatial_cases), ("selection", selection_cases)):
                    run(page, origin + path)
                    cases.append({"id": f"{path} {name}", "status": "PASS"})
            for source, target in ((paths[0], paths[2]), (paths[2], paths[0])):
                cross_site(page, origin + source, origin + target)
                cases.append({"id": f"{source} → {target}", "status": "PASS"})
            assert not errors, errors
            version = browser.version
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps({"chromium": version, "cases": cases}, indent=2, ensure_ascii=False) + "\n")
    for case in cases:
        print(case["status"], case["id"])


if __name__ == "__main__":
    main()
