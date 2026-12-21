"""Browser checks for the start grid and touch gestures."""
import argparse
import shutil
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import sync_playwright, expect
from verify_tasks import ROOT, QuietHandler, ready, enter


def check(page, url):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(url)
    ready(page)
    tiles = page.locator(".task-tile")
    expect(tiles).to_have_count(12)
    start = page.locator('[data-mode="task"]')
    for tile in tiles.all():
        tile.tap()
        expect(tile).to_have_attribute("aria-pressed", "false")
    expect(start).to_be_disabled()
    tiles.filter(has_text="Смешанные дроби").tap()
    expect(start).to_be_enabled()
    enter(page, "x+2")
    expect(tiles.first).to_be_hidden()
    page.keyboard.press("Control+a")
    page.locator('[data-selection-action="root"]').tap()
    text = lambda: page.evaluate("Matchin.fields[0].editor.view().text")
    assert text() == "root(x+2)"
    expect(page.locator("[data-default-degree]")).to_have_attribute("opacity", "0")
    grip = page.locator(".grip").first
    grip.tap()
    expect(page.locator(".clear-armed")).to_have_count(1)
    page.wait_for_timeout(1100)
    expect(page.locator(".clear-armed")).to_have_count(0)
    cdp = page.context.new_cdp_session(page)
    for move in [False, True]:
        grip.tap()
        box = grip.bounding_box()
        point = dict(x=box["x"]+10, y=box["y"]+20)
        cdp.send("Input.dispatchTouchEvent", dict(type="touchStart", touchPoints=[point]))
        if move:
            point["y"] += 35
            cdp.send("Input.dispatchTouchEvent", dict(type="touchMove", touchPoints=[point]))
        else:
            page.wait_for_timeout(450)
        cdp.send("Input.dispatchTouchEvent", dict(type="touchEnd", touchPoints=[]))
        assert text() == "root(x+2)"
        expect(page.locator(".clear-armed")).to_have_count(0)
    grip.tap()
    grip.tap()
    expect(tiles.first).to_be_visible()
    assert text() == ""
    expect(tiles.filter(has_text="Смешанные дроби")).to_have_attribute("aria-pressed", "true")
    start.tap()
    expect(page.locator('.field[data-task="FR002"]')).to_be_visible()
    expect(tiles).to_have_count(0)
    assert page.evaluate("Matchin.fields[0].task.composition.target") == "mixed"
    assert not errors, errors
    print(url, "PASS")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--chromium", default=shutil.which("chromium"))
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=ROOT))
    Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chromium)
        for path in ["index.html", "build/Matchin.html"]:
            page = browser.new_page(has_touch=True, viewport={"width": 360, "height": 700})
            check(page, f"http://127.0.0.1:{server.server_port}/Matchin/{path}")
            page.close()
        browser.close()
    server.shutdown()
