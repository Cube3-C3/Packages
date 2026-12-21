"""Task filters, role contexts and admission of distributed values in both builds."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from verify_tasks import ROOT, QuietHandler, ready, enter


def check(page, url):
    ev = page.evaluate

    def load():
        page.goto(url)
        ready(page)
        ev("window.f=Matchin.fields[0]; true")

    def put(value):
        enter(page, value)
        page.wait_for_function("!f.proofPending")

    load()
    assert ev("""() => {
        const {catalog,select}=Matchin.tasks;
        const ids=catalog.classes.flatMap(c=>c.subclasses.flatMap(s=>s.ids));
        const pool=Array.from({length:48},(_,i)=>select(catalog,{},()=>(i+.5)/48).id);
        let emptyRejected=false;
        try { select(catalog,{ids:[]}) } catch(e) { emptyRejected=e.message==='Шаблон задания не найден' }
        return emptyRejected && new Set(ids).size===48 && ids.includes('V001') &&
            pool.sort().join()===ids.sort().join() &&
            select(catalog,{},()=>(12.5/48)).id==='V001';
    }""")
    title = page.locator(".component-title")
    title.click()
    label = page.locator(".context-label")
    expect(label).to_contain_text("48 из 48")
    expect(page.locator('.task-disclosure[aria-expanded=false]')).to_have_count(9)
    expect(page.locator(".task-example")).to_have_count(9)
    assert [int(t.split()[0]) for t in page.locator(".task-count").all_text_contents()] == [4,5,8,4,4,3,7,1,12]
    page.get_by_role("checkbox", name="Все задания").uncheck()
    expect(label).to_contain_text("0 из 48")
    expect(page.locator(".history-start")).to_be_disabled()
    page.locator(".task-disclosure").nth(2).click()
    page.get_by_role("checkbox", name="Квадратные уравнения").check()
    group = page.get_by_role("checkbox", name="Уравнения", exact=True)
    assert group.evaluate("box=>box.indeterminate")
    expect(label).to_contain_text("3 из 48")
    trig = page.get_by_role("checkbox", name="Тригонометрия")
    trig.check()
    expect(label).to_contain_text("4 из 48")
    group.click()
    expect(label).to_contain_text("9 из 48")
    group.click()
    expect(label).to_contain_text("1 из 48")
    page.get_by_role("checkbox", name="Квадратные уравнения").check()
    # Select Vieta from the weighted quadratic group, alongside trigonometry.
    ev("""() => {
        const {catalog,weights,select}=Matchin.tasks;
        const ids=catalog.classes.flatMap(c=>c.subclasses).filter(s=>
            s.ids.includes('V001')).flatMap(s=>s.ids);
        const trig=catalog.classes.find(c=>c.name==='Тригонометрия').subclasses.flatMap(s=>s.ids);
        const group=[...ids,...trig];
        for(let i=0;i<1000;i++){
            const r=(i+.5)/1000;
            if(select(catalog,{ids:group,weights},()=>r).id==='V001'){Math.random=()=>r;return;}
        }
        throw Error('V001 unavailable');
    }""")
    title.click()
    page.locator(".history-start").click()
    expect(page.locator(".field[data-task=V001]")).to_be_visible()
    title.click()
    expect(label).to_contain_text("4 из 48")
    expect(page.locator(".task-class")).to_have_count(9)

    load()
    put("e+e")
    assert ev("f.startTransformationHistory()")
    expect(title).to_contain_text("Контекст")
    title.click()
    options = page.locator(".context-option")
    expect(options).to_have_count(8)
    assert options.all_inner_texts() == ["Арифметика и алгебра", "Геометрия", "Механика",
        "Электромагнетизм", "Теплопроцессы", "Оптика", "Гравитация", "Квантовая"]
    options.first.click()
    page.wait_for_function("!f.proofPending")
    assert ev("f.physicsResult.occurrences.map(r=>r.selection?.quantity_id)") == ["M002","M002"]
    assert ev("f.componentRestrictions.components.length") == 1
    assert "2,71828" in page.locator(".domain-current").text_content()
    put("2e")
    assert ev("Matchin.debugProof().accepted")
    title.click()
    options.first.click()
    page.wait_for_function("!f.proofPending")
    assert ev("f.physicsSession.context.domains.length===0 && !f.physicsResult.occurrences[0].selection")
    load()
    put("π+e")
    ev("f.physics.setDomain('algebra')")
    page.wait_for_function("!f.proofPending")
    assert ev("f.componentRestrictions.components.map(c=>c.registeredValue.value).sort()") == [2.718281828459045, 3.141592653589793]
    put("e=3")
    assert not ev("f.startTransformationHistory()")
    assert "констант" in ev("f.state.title")
    put("e=2,718281828459045")
    assert not ev("f.startTransformationHistory()")
    put("i")
    assert ev("f.componentRestrictions.components[0].domain") == "ℂ"
    assert not ev("f.startTransformationHistory()")
    load()
    put("v")
    for group, key in [("mechanics","kinematics"),("thermal","thermodynamics"),
                       ("electromagnetism","circuit_theory"),("quantum","particle_physics"),
                       ("gravitation","general_relativity"),("optics","wave_optics")]:
        title.click()
        page.locator(f'[data-domain="{group}"]').click()
        page.wait_for_function("!f.proofPending")
        assert key in ev("f.physicsSession.context.domains")
    load()
    for value in ["|x|=-2", "|x|=+-2", "|x|=+-x", "+-2=|x|"]:
        put(value)
        assert not ev("f.startTransformationHistory()"), value
    put("|x|=2")
    assert ev("f.startTransformationHistory()")
    put("|x|=+-2")
    assert not ev("Matchin.debugProof().accepted")
    put("x=+-2")
    assert ev("Matchin.debugProof().accepted")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--chromium")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1",0),partial(QuietHandler,directory=ROOT))
    Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=args.chromium)
            for path in ["index.html","build/Matchin.html"]:
                page = browser.new_page(reduced_motion="reduce")
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.set_default_timeout(10000)
                check(page,f"http://127.0.0.1:{server.server_port}/Matchin/{path}")
                assert not errors, errors
                print(path, "PASS 48 templates, mixed selection, V001, 8 contexts, constants, history, modulus")
                page.close()
            browser.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
