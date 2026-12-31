"""Live Projection round trips, paused attempts and independent field cards."""
from functools import partial
from http.server import ThreadingHTTPServer
import shutil
from threading import Thread

from playwright.sync_api import sync_playwright
from verify_tasks import ROOT, QuietHandler, ready


def check(page, url):
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("dialog", lambda dialog: (errors.append(dialog.message), dialog.dismiss()))
    page.goto(url)
    ready(page)
    ev = page.evaluate
    ev("""() => {
        window.a=Matchin.fields[0];
        a.move(42,160);
        a.act({type:'INSERT',text:'a+b+c+d+f+g+h+i+j+k+l+m',origin:'PASTE'});
        a.physics.setDomain('algebra');
        window.b=Matchin.createField(860,260);
        b.act({type:'INSERT',text:'1/2',origin:'PASTE'});
        window.middle=el=>{const r=el.getBoundingClientRect();return r.left+r.width/2};
        window.centered=f=>Math.abs(middle(f.root)-middle(f.restrictionsPanel))<1.5;
        window.settled=async()=>{
          do {
            await new Promise(requestAnimationFrame);
            await Promise.all(Matchin.fields.map(f=>f.restrictionsPanel.motion?.finished.catch(()=>{})));
          } while(Matchin.fields.some(f=>f.restrictionsPanel.motion?.playState==="running"));
        };
    }""")
    ev("settled()")
    assert ev("centered(a)&&centered(b)")
    assert ev("a.physicsPanel.scrollHeight>a.physicsPanel.clientHeight")
    ev("a.physicsPanel.scrollTop=42")
    page.locator('.component-panel[data-field="2"] .domain-toggle').click()
    assert ev("a.physicsPanel.scrollTop===42 && a.restrictionsPanel.dataset.domainView==='row'")
    assert ev("b.restrictionsPanel.dataset.domainView==='list'")
    ev("a.autoODZControl.click();b.focus();b.move(middle(a.root)-60,330)")
    assert ev("b.restrictionsPanel.motion!=null")
    ev("settled()")
    assert ev("centered(b)&&Math.abs(b.restrictionsPanel.offsetLeft-a.restrictionsPanel.offsetLeft-a.restrictionsPanel.offsetWidth-6)<2")
    ev("b.move(860,260);settled()")
    assert ev("centered(a)&&centered(b)&&a.physicsPanel.scrollTop===42")
    assert ev("async()=>{window.t=await Matchin.tasks.start({id:'EQ001'},()=>.75);return !!t}")
    ev("""() => {
      window.proof=t.transformationHistory.entries[0].proof;
      b.focus();
    }""")
    fraction=page.locator('.field[data-field="2"] .formula mfrac').first.bounding_box()
    page.mouse.click(fraction["x"]-3,fraction["y"]+fraction["height"]/2)
    for _ in range(3):
        page.keyboard.press("ArrowRight")
    ev("settled()")
    snapshot="""() => Matchin.fields.map(f=>[f.id,f.x,f.y,f.editor.view().text,f.anchor,f.head,
        f.editor.view().fractionAddress,f.contextId,f.autoODZ,f.restrictionsPanel.dataset.domainView,
        f.physicsPanel.scrollTop,f.transformationHistory?.entries.length])"""
    ev("window.tree=b.editor.view().tree;true")
    before=ev(snapshot)
    assert before[1][6]["edge"]=="denominator-start"
    page.clock.install()
    page.clock.fast_forward(60000)
    for route in ["link","back","toolbar"]:
        page.locator("#reference").click()
        frame=page.frame_locator("#projection-view iframe")
        frame.locator(".matchin-link").wait_for(state="attached")
        elapsed=page.locator(".example-time").inner_text()
        page.clock.fast_forward(1200000)
        assert page.locator(".example-time").inner_text()==elapsed
        assert ev("!t.removed && t.transformationHistory.entries[0].proof===proof")
        if route=="link":
            ev("document.querySelector('iframe').contentDocument.querySelector('.matchin-link').click()")
        elif route=="back":
            page.go_back()
        else:
            ev("""() => {
                const child=document.querySelector('iframe').contentWindow;
                child.history.pushState({projectionPost:'example'},'');
            }""")
            page.locator("#projection-view > button").click()
        page.wait_for_function("!document.querySelector('#projection-view').open && !history.state?.matchinReference")
        assert ev(snapshot)==before, (route,ev(snapshot),before)
        assert ev("document.activeElement===b.input && b.editor.view().tree===tree")
    page.clock.fast_forward(841000)
    assert ev("t.removed && Matchin.fields.length===2")
    ev("document.querySelector('#show-statistics').click()")
    assert ev("document.querySelector('#statistics tbody').textContent.includes('Тайм-ауты · 1') && document.querySelector('#statistics tbody').textContent.endsWith('015:00')")
    ev("document.querySelector('#show-statistics').click()")
    ev("""() => {
        for(let i=0;i<5;i++){
            const f=Matchin.createField(100+i*100,300);
            f.act({type:'INSERT',text:'x+1'});
        }
        a.focus();
    }""")
    page.set_viewport_size({"width":390,"height":844})
    page.wait_for_timeout(350)
    assert ev("""() => {
        const cards=Matchin.fields.map(f=>f.restrictionsPanel.getBoundingClientRect()).sort((a,b)=>a.left-b.left);
        return cards.length===7 && cards.every((c,i)=>c.left>=0 && c.right<=innerWidth &&
          (!i||cards[i-1].right<=c.left)) && centered(a);
    }""")
    ev("b.restrictionsPanel.querySelector('.description-tab').click();settled()")
    assert ev("centered(b)&&b.restrictionsPanel.dataset.domainView==='list'")
    ev("a.focus();settled()")
    assert ev("a.physicsPanel.scrollTop===42 && centered(a)")
    assert not errors,errors
    print("PASS",url)


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1",0),partial(QuietHandler,directory=ROOT)) as server:
        Thread(target=server.serve_forever,daemon=True).start()
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=shutil.which("chromium"))
            for path in ["index.html","build/Matchin.html"]:
                page=browser.new_page(viewport={"width":1200,"height":800})
                check(page,f"http://127.0.0.1:{server.server_port}/Matchin/{path}")
                page.close()
            browser.close()
        server.shutdown()
