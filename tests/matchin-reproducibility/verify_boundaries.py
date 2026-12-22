"""Enumerate every IN011/IN012 instance, including masked boundary errors."""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
from verify_tasks import ROOT, ready

CASES = """id => {
  const {tasks, equivalence:e}=Matchin;
  const row=tasks.select(tasks.catalog,{id});
  const specs=Object.values(row.parameters);
  const connect=id==='IN011'?'∧':'∨';
  const report={id,count:0,masked:0,failed:0,examples:[]};
  const cache=new Map();
  function read(text){
    if(!cache.has(text))cache.set(text,e.logic.read(text));
    return cache.get(text);
  }
  function visit(draws){
    if(draws.length<specs.length){
      const size=specs[draws.length].values.length;
      for(let i=0;i<size;i++)visit([...draws,(i+.5)/size]);
      return;
    }
    const task=tasks.generate(row,()=>draws.shift());
    const {a,b,c,d,m,n,x}=task.substitutions;
    const bound=(top,bottom)=>top*Math.sign(bottom)+'/'+Math.abs(bottom);
    const first=x+(a<0?'<':'>')+bound(c-b,a);
    const second=bound(n-m,d);
    const source=read(task.structure);
    const check=sign=>e.evaluate(source,read(first+connect+x+sign+second),undefined,
      {registry:Mathin.registry,solutionSets:true,autoODZ:false});
    const correct=check(d<0?'≥':'≤'),strict=check(d<0?'>':'<');
    report.count++;
    if(strict.statementProof?.equivalent)report.masked++;
    if(!correct.fullyVerified||strict.accepted||strict.fullyVerified){
      report.failed++;
      if(report.examples.length<5)report.examples.push({source:task.structure,correct:correct.accepted,strict:strict.accepted});
    }
  }
  visit([]);
  return report;
}"""

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chromium',default='/usr/bin/chromium')
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chromium)
        page = browser.new_page()
        page.add_init_script("localStorage.setItem('matchin.tour.v1','1')")
        page.route('**/*',lambda route: route.fulfill(path=ROOT/'Matchin/build/Matchin.html',
                   content_type='text/html; charset=utf-8') if route.request.is_navigation_request() else route.abort())
        page.goto('http://matchin.test/')
        ready(page)
        failed = False
        for task in ('IN011','IN012'):
            report = page.evaluate(CASES, task)
            print(json.dumps(report,ensure_ascii=False),flush=True)
            failed |= report['count'] != 2916 or report['failed'] != 0 or report['masked'] == 0
        browser.close()
        raise SystemExit(int(failed))
