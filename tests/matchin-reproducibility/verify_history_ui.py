"""New history UI only. Run with python verify_history_ui.py [--chromium PATH]."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from verify_tasks import EDITOR, ROOT, QuietHandler, enter, ready


def load(page, url):
    page.goto(url)
    ready(page)
    page.evaluate("""() => {
        window.f = Matchin.fields[0];
        f.move(320,400);
        window.carriage = f.root;
    }""")


def copy_drag(page, selector):
    box = page.locator(selector).first.bounding_box()
    y = box["y"] + box["height"] / 2
    page.mouse.move(box["x"] + 1, y)
    page.mouse.down()
    page.mouse.move(box["x"] + box["width"] - 1, y, steps=12)
    page.mouse.up()
    page.keyboard.press("Control+c")
    return page.evaluate("navigator.clipboard.readText()")


def clipboard(page, url):
    page.emulate_media(reduced_motion="reduce")
    for value, expected, selector in [
        ("root(8)", "root(8)", "mroot [data-default-degree]"),
        ("root(8;3)", "root(8;3)", "mroot"),
        ("x^(2+3)", "x^(2+3)", "msup"),
        ("log(2;8)", "log(2;8)", "msub"),
        ("2/3", "1 2/3", "[data-mixed-join]"),
    ]:
        load(page, url)
        enter(page, value)
        if expected == "1 2/3":
            page.keyboard.press("Home")
            page.keyboard.insert_text("1")
        before = page.evaluate("f.editor.view().text")
        assert page.evaluate("f.startTransformationHistory()"), value
        expect(page.locator(".history-formula " + selector)).to_have_count(1)
        assert page.evaluate("getComputedStyle(f.historyRows.firstChild).animationName") == "none"
        copied = copy_drag(page, ".history-formula")
        assert copied == expected, (value, copied)
        enter(page, "7")
        page.locator(EDITOR).press("Control+a")
        page.keyboard.press("Control+v")
        assert page.evaluate("f.editor.view().text") == before, expected
        expect(page.locator(".math-viewport:visible .formula " + selector)).to_have_count(1)


def narrow_history(page, url):
    page.set_viewport_size({"width":390, "height":844})
    load(page, url)
    value = "+".join(["2x", "3x", "4x", "5x"] * 3)
    enter(page, value)
    assert page.evaluate("f.startTransformationHistory()")
    assert page.locator(".history-line").count() > 1
    page.locator(".history-formula").evaluate("""node => {
        node.closest('section').focus();
        getSelection().selectAllChildren(node);
    }""")
    page.keyboard.press("Control+c")
    assert page.evaluate("navigator.clipboard.readText()") == value
    for task_id, prompt in [("EX001", "Найдите значение"), ("EX009", "Упростите выражение"),
                            ("V001", "Запишите систему по теореме Виета")]:
        load(page, url)
        page.evaluate("async id=>{await Matchin.tasks.start({id},()=>.75,f)}", task_id)
        expect(page.locator(".task-instruction")).to_have_text(prompt)
        assert page.evaluate("document.querySelector('.task-goal').getBoundingClientRect().right<=390")
    page.set_viewport_size({"width":1280, "height":720})


def stream(page, url):
    page.emulate_media(reduced_motion="no-preference")
    load(page, url)
    page.evaluate("""async () => {
        window.task = await Matchin.tasks.start({id:'EQ001'},()=>.75,f);
        window.panel = task.historyPanel;
        window.sourceRow = task.historyRows.firstChild;
        window.promptRow = task.taskGoal;
        Math.random = () => .999;
    }""")
    page.wait_for_function("panel.getAnimations({subtree:true}).every(a=>a.playState!=='running')")
    assert copy_drag(page, ".task-instruction") == "Решите уравнение"
    assert copy_drag(page, ".history-formula") == "8y+16=46"
    assert page.evaluate("""() => carriage === task.root &&
        getComputedStyle(panel).backdropFilter === 'none' &&
        getComputedStyle(carriage,'::before').backdropFilter.includes('blur(') &&
        getComputedStyle(document.querySelector('.component-title')).color !== 'rgb(98, 183, 197)'""")
    enter(page, "8*y=30")
    expect(page.locator(".history-row.credited")).to_have_count(1)
    assert page.evaluate("""() => {
        const last=task.historyRows.lastChild;
        return task.historyRows.firstChild === sourceRow &&
            getComputedStyle(last).animationName === 'history-write' &&
            getComputedStyle(last.querySelector('math')).color === 'rgb(137, 219, 161)';
    }""")
    page.wait_for_function("!task.historyRows.lastChild.classList.contains('writing')")
    assert page.evaluate("getComputedStyle(task.historyRows.lastChild.querySelector('math')).color !== 'rgb(137, 219, 161)'")
    enter(page, "y=3,75")
    expect(page.locator(".task-solved .task-success")).to_have_text("Выполнено ✓")
    assert page.evaluate("getComputedStyle(carriage).animationName") == "task-glow"
    expect(page.locator(".task-archive .credited")).to_have_count(2)
    expect(page.locator(".history-panel > .task-goal .task-instruction")).to_have_text("Перейдите к основанию 10")
    assert page.evaluate("""() => {
        const next=Matchin.fields[0];
        return next.root===carriage && next.historyPanel===panel &&
            next.taskArchive.contains(sourceRow) && next.taskArchive.contains(promptRow) &&
            getComputedStyle(next.historyRows.firstChild).animationName==='history-write';
    }""")
    expect(page.locator(EDITOR)).to_be_editable()
    page.evaluate("panel.scrollTop=0")
    page.wait_for_function("panel.scrollTop===0")
    assert page.evaluate("""() => {
        const a=carriage.getBoundingClientRect(), b=panel.getBoundingClientRect();
        const c=Matchin.fields[0].historyRows.getBoundingClientRect();
        return panel.scrollHeight>panel.clientHeight && Math.abs(a.bottom-b.bottom)<=2 &&
            c.bottom>a.top && c.top<a.bottom && promptRow.getBoundingClientRect().top<=sourceRow.getBoundingClientRect().top;
    }""")
    for text in ["1/2", "x", "root(8;3)", "x^2", "x"]:
        enter(page, text)
        page.wait_for_function("""() => {
            const f=Matchin.fields[0], row=f.historyRows.lastElementChild;
            return !f.proofPending && row.getBoundingClientRect().bottom<=f.root.getBoundingClientRect().top
                && panel.scrollHeight-panel.clientHeight-panel.scrollTop<=2;
        }""")
    page.set_viewport_size({"width":390,"height":844})
    page.wait_for_function("panel.getBoundingClientRect().right<=390")
    assert page.evaluate("panel.getBoundingClientRect().left>=0")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--chromium")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=ROOT))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=args.chromium)
            for path in ["index.html", "build/Matchin.html"]:
                page = browser.new_page(permissions=["clipboard-read", "clipboard-write"])
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.set_default_timeout(10000)
                url = f"http://127.0.0.1:{server.server_port}/Matchin/{path}"
                clipboard(page, url)
                narrow_history(page, url)
                stream(page, url)
                assert not errors, errors
                print(path, "PASS clipboard x5, wrapping, prompts, selection, motion, credit, completion, DOM, glass, narrow viewport")
                page.close()
            browser.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
