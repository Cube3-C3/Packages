"""Registry selection, atomic edits and the live operation panel in both builds."""
from functools import partial
from http.server import ThreadingHTTPServer
import shutil
from threading import Thread

from playwright.sync_api import sync_playwright
from verify_tasks import ROOT, QuietHandler, ready, enter


def check(page, url):
    page.goto(url)
    ready(page)
    result = page.evaluate("""() => {
      const api=Matchin.systemAutopilot, seen=new Set(), errors=[];
      const groups=api.functions().operation_order;
      const opposite={'<':'>','>':'<','≥':'≤','≤':'≥'};
      const signs=['=','>','≥','≤','<'];
      function attempt(id,parameter,text,expected){
        const e=new Mathin.Editor({cache:false});
        try {
          const v=e.dispatch({type:'INSERT',text,origin:'PASTE'});
          const result=api.apply(e,{id,parameter});
          const after=e.view();
          if(expected===null){
            if(result.ok||after.text!==v.text)errors.push([id,text,'invalid edit',after.text]);
            return;
          }
          if(!result.ok||api.parts(e)?.comparison!==expected){
            errors.push([id,parameter,text,expected,result.reason,after.text]);return;
          }
          seen.add(result.operation.rule);
          if(e.dispatch({type:'UNDO'}).text!==v.text||e.dispatch({type:'REDO'}).text!==after.text)
            errors.push([id,text,'undo/redo']);
        } finally {e.dispose();}
      }
      for(const sign of signs){
        const flip=opposite[sign]||sign;
        for(const id of ['power-even','absolute']){
          attempt(id,'4','2'+sign+'3',sign);
          attempt(id,'4','-2'+sign+'-3',flip);
          if(sign==='=')attempt(id,'4','x=3',sign);
        }
        attempt('power-odd','5','x'+sign+'y',sign);
        attempt('root-even','4','2'+sign+'3',sign);
        attempt('root-odd','5','x'+sign+'y',sign);
        attempt('reciprocal','','2'+sign+'3',flip);
        if(sign!=='=')attempt('reciprocal','','2'+sign+'-3',sign);
        for(const id of ['exponential','logarithm']){
          attempt(id,'3','2'+sign+'3',sign);
          if(sign!=='=')attempt(id,'1/2','2'+sign+'3',flip);
        }
      }
      for(const args of [['power-even','3','2<3'],['root-odd','4','x=y'],['root-even','2','-2=-2'],
        ['absolute','','x<y'],['reciprocal','','0<2'],['logarithm','1','2=3'],
        ['exponential','-1','x=y'],['logarithm','2','-2<3'],['exponential','0','x<y']])attempt(...args,null);
      for(const [text,op,sign] of [['x≤3','*-2','≥'],['x<3','/-2','>'],['x>=3','*-2','≤'],
                                    ['x<3','*0',null],['x>3','/a',null]]){
        const e=new Mathin.Editor({cache:false});
        const v=e.dispatch({type:'INSERT',text,origin:'PASTE'});
        const r=api.apply(e,op);
        if(sign?(!r.ok||api.parts(e)?.comparison!==sign):(r.ok||e.view().text!==v.text))errors.push([text,op,r.reason]);
        e.dispose();
      }
      return {rules:seen.size,groups:groups.length,errors};
    }""")
    print(url, result, flush=True)
    assert result == dict(rules=64, groups=8, errors=[]), result

    for source, keys, expected in [('12*34', '804', '408'), ('156:12', '13', '13')]:
        page.evaluate("Matchin.fields[0].destroy(); window.f=Matchin.createField(400,200,true); true")
        enter(page, source)
        assert page.evaluate("f.openColumn(f.editor.view().map.find(m=>m.role==='operator').id)")
        page.keyboard.type(keys)
        assert page.evaluate("[!!f.column,f.editor.view().text]") == [False, expected]
        page.keyboard.press("Control+z")
        assert page.evaluate("f.editor.view().text") == source

    for source, keys, sign in [('x=1', '+2', '='), ('2<3', '*(-4)', '>')]:
        page.evaluate("Matchin.fields[0].destroy(); window.f=Matchin.createField(400,200,true); true")
        enter(page, source)
        assert page.evaluate("f.startTransformationHistory()")
        page.locator(".history-start").click()
        draft = page.locator(".operation-draft")
        page.keyboard.type(keys[0])
        assert draft.text_content(timeout=1500).count('…') == 2
        page.keyboard.type(keys[1:])
        shown = draft.text_content(timeout=1500)
        assert sign in shown and shown.count(keys[-1] if sign == '=' else '4') == 2, shown
        assert page.evaluate("f.editor.view().text") == source
        assert page.evaluate("f.transformationHistory.entries[0].operationCount") == 0
        page.keyboard.press("Escape")
        assert not draft.count() and page.evaluate("f.editor.view().text") == source

    def perform(source, mode, parameter, accepted):
        print(source, mode, flush=True)
        page.evaluate("Matchin.fields[0].destroy(); window.f=Matchin.createField(400,200,true); true")
        enter(page, source)
        assert page.evaluate("f.startTransformationHistory()"), source
        page.locator(".history-start").click()
        panel = page.locator(".operation-panel")
        panel.locator("select").select_option(mode)
        if parameter:
            panel.locator("input").fill(parameter)
            panel.locator("input").press("Enter")
        else:
            panel.locator(".operation-apply").click()
        page.wait_for_function("!f.proofPending")
        actual = page.evaluate("""() => [f.operationPanel.hidden, Matchin.debugProof().accepted,
          f.transformationHistory.entries[0].operationCount,document.activeElement===f.input]""")
        assert actual == [True, accepted, int(accepted), True], (source, mode, actual)
        if accepted:
            assert page.locator(".history-operation math").count() == 1
            page.keyboard.press("Control+z")
            page.wait_for_function("!f.proofPending && !f.transformationHistory.entries[0].operationCount")
            assert page.evaluate("f.editor.view().text") == source
            page.keyboard.press("Control+y")
            page.wait_for_function("!f.proofPending && f.transformationHistory.entries[0].operationCount===1")

    for args in [('x+1=y','power-odd','3'),('2≤3','power-even','2'),('4=4','root-even','2'),
                 ('x<y','root-odd','3'),('-1≥-2','absolute',''),('2<3','reciprocal',''),
                 ('2<3','logarithm','1/2'),('x≤y','exponential','0.5')]:
        perform(*args, True)
    perform('x=3','power-even','2',False)
    print(url, 'PASS panel and history', flush=True)


if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=ROOT))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
            for entry in ['index.html', 'build/Matchin.html']:
                page = browser.new_page(reduced_motion="reduce")
                page.add_init_script("localStorage.setItem('matchin.tour.v1','1')")
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                check(page, f'http://127.0.0.1:{server.server_port}/Matchin/{entry}')
                assert not errors, errors
                page.close()
            browser.close()
    finally:
        server.shutdown()
