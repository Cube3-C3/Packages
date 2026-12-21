"""Verify history layout and binary continuation in the normal Matchin UI."""
import argparse
import shutil
from playwright.sync_api import sync_playwright
from verify_solution_sets import ROOT

parser = argparse.ArgumentParser()
parser.add_argument("--chromium", default=shutil.which("chromium"))
args = parser.parse_args()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=args.chromium)
    page = browser.new_page(viewport={"width": 430, "height": 800}, reduced_motion="reduce")
    # Exercise the packed document with no external requests, including on
    # managed browsers which disallow file: URLs. verify_tasks also tests file:.
    url = "http://127.0.0.1/Matchin/build/Matchin.html"
    page.route("**/*", lambda route: route.fulfill(path=ROOT / "Matchin/build/Matchin.html",
               content_type="text/html; charset=utf-8") if route.request.url == url else route.abort())
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    for expression, glyph in [("+".join(["x"] * 22), "+"), ("(x)" * 22, "·"),
                              ("+".join(["x"] * 10) + "=" + "+".join(["x"] * 10), "=")]:
        page.goto(url)
        page.wait_for_function("Matchin.physics.store.status === 'ready'")
        original = page.evaluate("""async text => {
          const field = Matchin.fields[0];
          field.act({type:'INSERT',text,origin:'PASTE'});
          if (!await field.startTransformationHistory()) throw Error(field.state.title);
          return field.transformationHistory.entries[0].snapshot.text;
        }""", expression)
        panel = page.locator(".history-panel")
        lines = panel.locator(".history-line")
        assert lines.count() >= 2, expression
        first, second = lines.nth(0).text_content(), lines.nth(1).text_content()
        assert first.endswith(glyph) and second.startswith(glyph), (first, second)
        box = panel.bounding_box()
        assert box["x"] >= 8 and box["x"] + box["width"] <= 422
        assert panel.evaluate("el => el.scrollWidth <= el.clientWidth + 2")
        page.set_viewport_size({"width": 1400, "height": 800})
        assert panel.bounding_box()["width"] > 390
        assert lines.count() == 0
        assert panel.locator(".history-formula").get_attribute("title") == original
        page.set_viewport_size({"width": 430, "height": 800})

    page.reload()
    page.wait_for_function("Matchin.physics.store.status === 'ready'")
    assert page.evaluate("""async () => {
      const field=Matchin.fields[0];
      field.act({type:'INSERT',text:'x=1',origin:'PASTE'});
      if(!await field.startTransformationHistory())return false;
      for(let i=1;i<=5;i++){
        field.act({type:'REPLACE',start:0,end:field.editor.view().text.length,
          text:'x'+'+1'.repeat(i)+'='+String(i+1),origin:'PASTE'});
        const deadline=Date.now()+10000;
        while(field.proofPending&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));
      }
      const panel=field.historyPanel;
      field.move(50,550);
      return field.historyRows.children.length===6 && panel.scrollHeight>panel.clientHeight
        && panel.offsetHeight-field.root.clientHeight<=2*field.root.clientHeight+1
        && Math.abs(panel.getBoundingClientRect().bottom-field.root.getBoundingClientRect().bottom)<=2;
    }"""), "compact history"
    panel=page.locator(".history-panel")
    compact=panel.bounding_box()["height"]
    # Since bdc911d the bottom layer is under the carriage. Scrolling
    # reveals older records in the same viewport without resizing it.
    panel.evaluate("el=>el.scrollTop=0")
    page.wait_for_function("Matchin.fields[0].historyPanel.scrollTop===0")
    assert panel.bounding_box()["height"] == compact
    panel.hover(position={"x": 12, "y": 12})
    page.mouse.wheel(0,800)
    page.wait_for_function("""() => {
      const p=Matchin.fields[0].historyPanel;
      return p.scrollTop>0 && p.scrollHeight-p.scrollTop-p.clientHeight<=2;
    }""", timeout=3000)
    assert panel.bounding_box()["height"] == compact
    assert page.evaluate("""()=>{
      const f=Matchin.fields[0];
      f.move(20,8);
      const r=f.root.getBoundingClientRect(),h=f.historyPanel.getBoundingClientRect();
      return r.top===document.querySelector('#reference').getBoundingClientRect().bottom+10 &&
        Math.abs(h.bottom-r.bottom)<=2 && h.left>=8 && h.right<=innerWidth-8;
    }""")
    page.reload()
    page.wait_for_function("Matchin.physics.store.status === 'ready'")
    assert page.evaluate("""async()=>{
      const f=Matchin.fields[0],text=Array(12).fill('sqrt((x+1))').join('+');
      f.act({type:'INSERT',text,origin:'PASTE'});
      return await f.startTransformationHistory();
    }""")
    for width in [430,1100,430]:
        page.set_viewport_size({"width":width,"height":800})
        page.wait_for_timeout(150)
        assert page.locator('.history-formula [data-enclosure-part="root-hook"]').count()==12
        assert page.locator('.history-formula [data-enclosure-part="root-bar"]').count()==12
        assert page.locator('.history-formula [data-enclosure-part="fence"]').count()==24
    page.reload()
    page.wait_for_function("Matchin.tasks.catalog && Matchin.physics.store.status === 'ready'")
    assert page.evaluate("""async()=>{
      const f=await Matchin.tasks.start({id:'EX003'},()=>.5);
      const pairs=f.editor.view().entries.filter(t=>'()'.includes(t.char));
      return pairs.length===6 && pairs.every(t=>t.origin==='AUTO'&&t.autoGroup?.mandatory);
    }""")
    page.reload()
    page.wait_for_function("Matchin.tasks.catalog && Matchin.physics.store.status === 'ready'")
    assert page.evaluate("""async()=>{
      const f=await Matchin.tasks.start({id:'EQ001'},()=>.5);
      f.physicsSession.setContext({domains:Matchin.physics.store.catalogue.domains.slice(0,1)});
      f.act({type:'REPLACE',start:0,end:f.editor.view().text.length,text:'m+x=1',origin:'PASTE'});
      const rows=f.physicsSession.inspect(f.editor.view().expressionTree);
      return rows.length===2 && rows.every(r=>r.ordinary&&!r.selection);
    }""")
    assert not errors, errors
    browser.close()
print("PASS: binary continuations, viewport resizing, unchanged snapshots and compact history, scroll, movement and radicals")
