#!/usr/bin/env python3
"""Replay task generation, structural goals and their browser history."""

import argparse
from collections import Counter
from functools import partial
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Thread

from playwright.sync_api import Error as BrowserError, expect, sync_playwright

from verify_membership import QuietHandler


ROOT = Path(__file__).resolve().parents[2]
CASES = Path(__file__).with_name("task_cases.js")
EDITOR = "#workspace > .field:visible > .math-viewport textarea"


def ready(page):
    page.wait_for_function("Matchin.tasks.catalog && Matchin.physics.store.status === 'ready'")


def enter(page, value):
    editor = page.locator(EDITOR)
    editor.focus()
    editor.press("Control+a")
    page.keyboard.insert_text(value)


def ui_lifecycle(page):
    expect(page.locator("#workspace > .field:visible")).to_have_count(1)
    enter(page, "1+1")
    page.evaluate("Math.random = () => .75")
    page.select_option("#task-template", "EQ001")
    page.click("#task-start")
    expect(page.locator("#workspace > .field:visible")).to_have_count(1)
    expect(page.locator("#task-goal math")).to_have_attribute("aria-label", "y = ?")
    expect(page.locator("[data-task=EQ001] .history-formula")).to_have_attribute("title", "8*y+16=46")
    page.mouse.dblclick(5, 245)
    expect(page.locator("#workspace > .field:visible")).to_have_count(1)

    enter(page, "y=3,75")
    expect(page.locator("#task-status")).to_have_text("Выполнено")
    expect(page.get_by_role("button", name="Следующий экземпляр")).to_be_visible()
    expect(page.locator(EDITOR)).not_to_be_editable()
    expect(page.locator("[data-task=EQ001] .history-formula").last).to_have_attribute("title", "y=3,75")
    previous = page.locator(".field[data-task]").get_attribute("data-field")
    page.evaluate("Math.random = () => .999")
    page.click("#task-start")
    expect(page.locator("#task-goal math")).to_have_attribute("aria-label", "z = ?")
    expect(page.locator("#task-status")).to_have_text("В работе")
    expect(page.locator("[data-task=EQ001] .history-formula")).to_have_attribute("title", "9*z+20=60")
    expect(page.locator(f".field[data-field='{previous}']")).to_have_count(0)
    expect(page.locator("#workspace > .field:visible")).to_have_count(1)
    page.click("#task-exit")
    expect(page.locator(EDITOR)).to_have_value("1+1")
    page.mouse.dblclick(5, 245)
    expect(page.locator("#workspace > .field:visible")).to_have_count(2)


def mobile_layout(browser, url):
    page = browser.new_page(viewport={"width": 390, "height": 844},
                            is_mobile=True, has_touch=True, reduced_motion="reduce")
    try:
        page.goto(url)
        ready(page)
        page.select_option("#task-template", "EX022")
        page.click("#task-start")
        field = page.locator(".field[data-task]")
        box = field.bounding_box()
        header = page.locator(".task-controls").bounding_box()
        history = field.locator(".history-panel").bounding_box()
        assert abs(box["x"] + box["width"] / 2 - 195) < 3, "Каретка смещена от центра"
        assert history["y"] >= header["y"] + header["height"], "История перекрывает цель"
        expect(page.locator("#task-goal math mfrac")).to_be_visible()
        page.touchscreen.tap(4, 225)
        page.touchscreen.tap(4, 225)
        expect(page.locator("#workspace > .field:visible")).to_have_count(1)
    finally:
        page.close()


def packed_browser(browser, build):
    page = browser.new_page(reduced_motion="reduce")
    pack_url = "http://matchin.test/standalone"
    requests = []
    errors = []

    def serve(route):
        url = route.request.url
        requests.append(url)
        if url == pack_url:
            route.fulfill(path=build, content_type="text/html; charset=utf-8")
        else:
            route.abort()

    try:
        page.route("**/*", serve)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(pack_url)
        ready(page)
        ui_lifecycle(page)
        assert not errors, errors
        assert requests == [pack_url], requests
    finally:
        page.close()

    offline = browser.new_context(offline=True)
    file_page = offline.new_page()
    try:
        try:
            file_page.goto(build.as_uri())
        except BrowserError as error:
            if "ERR_BLOCKED_BY_ADMINISTRATOR" in str(error):
                return {"id": "PACK-FILE", "status": "BLOCKED", "error": "ERR_BLOCKED_BY_ADMINISTRATOR"}
            raise
        ready(file_page)
        expect(file_page.locator("#task-start")).to_be_enabled()
        return {"id": "PACK-FILE", "status": "PASS"}
    finally:
        offline.close()


def check(cases, case_id, action):
    try:
        extra = action()
    except (AssertionError, BrowserError) as error:
        cases.append({"id": case_id, "status": "FAIL", "error": str(error)})
        return None
    cases.append({"id": case_id, "status": "PASS"})
    return extra


def run(chromium, build):
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=ROOT))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=chromium)
            page = browser.new_page(reduced_motion="reduce")
            failures = []
            page.on("pageerror", lambda error: failures.append(str(error)))
            url = f"http://127.0.0.1:{server.server_port}/Matchin/"
            page.goto(url)
            ready(page)
            results = page.evaluate(CASES.read_text())
            page.reload()
            ready(page)
            cases = results["cases"]
            check(cases, "MODULAR-UI", lambda: ui_lifecycle(page))
            check(cases, "MOBILE-UI", lambda: mobile_layout(browser, url))
            file_result = check(cases, "PACK-OFFLINE-UI", lambda: packed_browser(browser, build))
            cases.append(file_result or {"id": "PACK-FILE", "status": "NOT RUN"})
            assert not failures, failures
            results["chromium"] = browser.version
            return results
    finally:
        server.shutdown()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--chromium", default=shutil.which("chromium"))
    args = parser.parse_args()
    with TemporaryDirectory() as tmp:
        build = Path(tmp) / "Matchin-tasks.html"
        subprocess.run([sys.executable, ROOT / "Matchin/pack.py", build], check=True)
        results = run(args.chromium, build)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(results, ensure_ascii=False, indent=2) + "\n")
    for row in results["cases"]:
        outcomes = Counter(instance["goal_verdict"] for instance in row.get("instances", []))
        print(row["status"], row["id"], dict(outcomes) if outcomes else row.get("error", row.get("goal_verdict", "")))
    if any(row["status"] == "FAIL" for row in results["cases"]):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
