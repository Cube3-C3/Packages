"""Lesson deadline, persisted attempts and field-relative descriptions in both builds."""
import shutil
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import sync_playwright
from verify_tasks import ROOT, QuietHandler, drop_carriage, ready


def check(page, url):
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.goto(url)
    ready(page)
    ev = page.evaluate
    ev("""() => {
        window.center=el=>{const r=el.getBoundingClientRect();return r.left+r.width/2};
        window.aligned=f=>Math.abs(center(f.root)-center(f.restrictionsPanel))<1.5;
        window.positions=()=>Matchin.fields.map(f=>[f.root.offsetLeft,f.root.offsetTop]);
        window.a=Matchin.fields[0];
        a.move(8,150);
        a.act({type:'INSERT',text:'F=ma'});
        for(let i=1;i<7;i++){
            const f=Matchin.createField(i*190,100+i*55);
            if(i<6)f.act({type:'INSERT',text:'p=mv'});
        }
    }""")
    assert ev("Matchin.createField(400,200)===null && Matchin.fields.length===7")
    assert ev("Matchin.tasks.start({id:'EQ001'},()=>.75)") is None
    assert ev("Matchin.fields.at(-1).operationSurface!=null")
    ev("Matchin.fields.at(-1).destroy()")
    before = ev("positions()")
    for idx in [0, 5, 1, 4, 2, 0]:
        assert ev("i=>{const f=Matchin.fields[i]; f.focus(); return aligned(f)}", idx)
        assert ev("positions()") == before
    assert ev("a.move(700,300);aligned(a)")
    page.clock.install(time=datetime(2026, 1, 1, tzinfo=timezone.utc))
    page.clock.pause_at(datetime(2026, 1, 1, 0, 1, tzinfo=timezone.utc))
    start = """async()=>{window.t=await Matchin.tasks.start({id:'EQ001'},()=>.75);
        return !!t&&aligned(t)}"""
    assert ev(start)
    assert ev("Matchin.fields.length===7 && Matchin.createField(50,150)===null")
    drop_carriage(page)
    assert ev("t.softDeleted && Matchin.fields.length===6 && Matchin.createField(50,150)===null")
    ev("document.querySelector('.deletion-undo').click()")
    assert ev("!t.softDeleted && Matchin.fields.length===7 && aligned(t)")
    assert ev("a.focus();aligned(a)")
    page.clock.fast_forward(899999 - ev("Date.now()-t.startedAt"))
    assert ev("Matchin.fields.includes(t)")
    page.clock.fast_forward(1)
    assert ev("t.removed && Matchin.fields.length===6 && !document.querySelector('[data-task]')")
    assert ev("document.activeElement===a.input && aligned(a)")
    show = "document.querySelector('#show-statistics').click()"
    rows = "Array.from(document.querySelectorAll('#statistics tbody tr'),r=>Array.from(r.cells,c=>c.textContent))"
    ev(show)
    assert ev(rows) == [["УравненияТайм-ауты · 1", "0", "15:00"]], ev(rows)
    ev(show)
    assert ev(start)
    page.clock.fast_forward(60000)
    ev("t.act({type:'REPLACE',start:0,end:t.editor.view().text.length,text:'y=3,75',origin:'PASTE'})")
    page.wait_for_function("t.taskCompleted", polling=100)
    ev(show)
    assert ev(rows) == [["УравненияТайм-ауты · 1", "1+1", "08:00−420 с"]], ev(rows)
    ev(show)
    page.reload()
    ready(page)
    ev(show)
    assert ev(rows) == [["УравненияТайм-ауты · 1", "1", "08:00"]], ev(rows)
    assert not errors, errors
    print("PASS",url)


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=ROOT)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
            for path in ["index.html", "build/Matchin.html"]:
                page = browser.new_page(reduced_motion="reduce", viewport={"width": 1200, "height": 800})
                check(page, f"http://127.0.0.1:{server.server_port}/Matchin/{path}")
                page.close()
            browser.close()
        server.shutdown()
