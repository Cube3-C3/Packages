#!/usr/bin/env python3
"""Exercise new 2- and 3-step chains. Uses the real editor, task catalogue and proof worker."""

import argparse
from collections import Counter
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import subprocess
from threading import Thread
from time import monotonic, sleep

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
EDITOR = '#workspace > .field > .math-viewport > .math-content textarea'
START = """async ({id, parameters}) => {
  const {catalog,weights}=Matchin.tasks;
  const templates=[...catalog.tasks,...catalog.legacyFractions];
  const template=templates.find(row=>row.id===id);
  const draws=Object.entries(template.parameters).map(([name,spec])=>{
    const value=parameters[name];
    if(spec.integer)return (value-spec.integer[0]+.5)/(spec.integer[1]-spec.integer[0]+1);
    const i=spec.values.indexOf(value);
    if(i<0)throw Error('Value outside task catalogue: '+name);
    const weights=spec.weights||spec.values.map(()=>1), sum=arr=>arr.reduce((a,b)=>a+b,0);
    return (sum(weights.slice(0,i))+weights[i]/2)/sum(weights);
  });
  const field=await Matchin.tasks.start({id},()=>{
    if(!draws.length)throw Error('Unexpected repeat of task generation');
    return draws.shift();
  }, Matchin.fields[0]);
  if(!field)throw Error(Matchin.tasks.lastError||'Task did not open');
  const total=[...weights.values()].reduce((a,b)=>a+b,0);
  let before=0;
  for(const [key,weight] of weights){if(key==='EX018')break;before+=weight;}
  const next=(before+weights.get('EX018')/2)/total;
  let first=true;
  Math.random=()=>first?(first=false,next):.37;
  return field.task.substitutions;
}"""
SPY = """(() => {
  window.proofJobs=[];
  const postMessage=Worker.prototype.postMessage;
  Worker.prototype.postMessage=function(message,...args){
    if(message.request){
      const {mode, reference, candidate, options}=message.request;
      const key=tree=>tree?Matchin.equivalence.recordKey(tree):null;
      proofJobs.push({mode,source:key(reference),previous:key(options?.previousTree),candidate:key(candidate)});
    }
    return postMessage.call(this,message,...args);
  };
})();"""
STATE = """() => {
  const f=Matchin.fields[0], s=f.transformationHistory, v=f.editor.view();
  const key=Matchin.equivalence.recordKey;
  const proof=p=>p&&({accepted:!!p.accepted, verified:!!p.fullyVerified, userConfirmation:!!p.userConfirmation,
    method:p.method, classification:p.statementProof?.classification, narrowed:!!p.domainHistory?.narrowedThisStep,
    factors:p.factors?.filter(f=>!f.ok).map(f=>[f.id,f.status,f.reason]),
    conditions:p.preservedSemanticDomain?.conditions?.map(c=>c.text ?? c.relation)});
  const summary=record=>({text:record.snapshot.text,key:record.key,proof:proof(record.proof)});
  return {id:f.id, task:f.task?.id, pending:!!f.proofPending, done:!!f.taskCompleted,
    readOnly:f.input.readOnly, solvedStyle:f.root.classList.contains('task-solved'), notice:f.taskNotice,
    text:f.editor.clipboardText(0,v.text.length), liveKey:key(v.expressionTree), complete:v.complete,
    rejection:v.rejection?.reason, fatal:f.root.dataset.error, inputSynced:v.text===f.input.value,
    initialDomain:s?.initialSemanticDomain?.conditions?.map(c=>c.text ?? c.relation) || [],
    goal:s&&Matchin.tasks.matches(f.task.goal,v.expressionTree), proof:proof(s?.lastResult),
    entries:s?.entries.map(e=>({...summary(e),operations:e.operations.slice(0,e.operationCount).map(summary)})),
    shown:f.historyRows&&[...f.historyRows.querySelectorAll('.history-formula')].map(e=>e.title),
    archive:f.taskArchive&&[...f.taskArchive.querySelectorAll('.history-formula')].map(e=>e.title),
    archiveOperations:f.taskArchive&&[...f.taskArchive.querySelectorAll('.history-operation')].map(e=>e.title),
    separators:f.taskArchive?.querySelectorAll('.task-separator').length,
    jobs:proofJobs.filter(j=>j.mode==='check')};
}"""


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def wait_state(page, predicate, reason):
    until = monotonic() + 8
    while True:
        state = page.evaluate(STATE)
        if predicate(state):
            return state
        if monotonic() >= until:
            raise AssertionError(f'{reason}: {state["notice"]}, {state["text"]}')
        sleep(.02)


def snapshot(state):
    last=state['entries'][-1]
    return last['operations'][-1] if last['operations'] else last


def available(state, expected):
    require(state['complete'] and state['inputSynced'] and not state.get('rejection') and not state.get('fatal'),
            'Editor has incomplete or rejected input')
    require((state['done'],state['readOnly'],state['solvedStyle']) == (expected,)*3,
            'Incorrect task completion or editor state')


def verify(proof):
    require(proof and proof['accepted'] and proof['verified'] and not proof['userConfirmation'] and not proof['narrowed'],
            f'Proof not fully accepted: {proof}')


def edit(page, text):
    editor=page.locator(EDITOR)
    editor.focus()
    page.keyboard.press('Control+a')
    page.keyboard.insert_text(text)


def perform(page, step):
    if isinstance(step,str):
        edit(page,step)
        return
    page.get_by_role('button',name='Операция к обеим частям уравнения',exact=True).click()
    page.keyboard.insert_text(step['operation'])
    page.keyboard.press('Enter')


def run(page, url, case, variant, record, reuse=False):
    if reuse and page.url == url:
        # Keep the actual proof worker alive across independent tasks. Clear the
        # previous field, including pending timers, and the per-scenario spy.
        page.evaluate("""() => {
          for (const field of [...Matchin.fields]) field.destroy();
          proofJobs.length = 0;
          Math.random = window.originalRandom;
          Matchin.createField(0,130,true).focus();
        }""")
    else:
        page.goto(url)
        if reuse:
            page.evaluate("window.originalRandom = Math.random")
    page.wait_for_function("window.Matchin?.tasks.catalog && Matchin.physics.store.status === 'ready'")
    given=page.evaluate(START, {k:case[k] for k in ('id','parameters')})
    first=page.evaluate(STATE)
    # Clipboard omits implicit products. History keeps the literal template.
    clipboard=case.get('clipboard',case['source'])
    require(given == case['parameters'] and first['text'] == clipboard, f'Unexpected task source: {first["text"]}')
    available(first,False)
    verify(first['entries'][0]['proof'])
    require(first['shown'] == [case['source']], 'Incorrect initial history')
    domain=set(first['initialDomain'])
    if case.get('domain'):
        require(domain, 'Original domain is missing')
    archive=[case['source']]
    annotations=[]
    anchor=first['liveKey']
    previous=first
    steps=case['steps']
    indices=range(len(steps)) if variant=='chain' else range(1,len(steps)) if variant=='jump-2' else [2]
    for i in indices:
        if variant=='chain' and i==2 and case.get('invalid'):
            edit(page,case['invalid'])
            rejected=wait_state(page,lambda s:not s['pending'],'Waiting for rejection')
            record['steps'].append({'depth':3,'input':case['invalid'],'expected':'reject','actual':rejected['proof'], 'history':rejected['shown']})
            available(rejected,False)
            require(rejected['goal']==case.get('invalidGoal',True) and not rejected['proof']['accepted'] and not rejected['proof']['verified'],
                    'Wrong candidate accepted or unexpected goal shape')
            require(rejected['shown']==archive and snapshot(rejected)==snapshot(previous), 'Rejected candidate changed history')
            require(rejected['jobs'][-1]['previous']==previous['liveKey'], 'Wrong source for rejection')
        step=steps[i]
        text=step if isinstance(step,str) else step['text']
        perform(page,step)
        state=wait_state(page,lambda s:not s['pending'],'Waiting for proof')
        record['steps'].append({'depth':i+1,'input':text,'expected':'accept','actual':state['proof'],
                                'editorText':state['text'],'goal':state['goal'],'history':state['shown'],
                                'done':state['done'],'rejection':state.get('rejection'),'fatal':state.get('fatal')})
        verify(state['proof'])
        available(state,i==len(steps)-1)
        require(state['text']==text, f'Input changed: {state["text"]} != {text}')
        require(state['goal'] == (i==len(steps)-1), 'Wrong goal status')
        require(snapshot(state)['key']==state['liveKey'] and snapshot(state)['text']==text, 'Accepted input is missing from history')
        verify(snapshot(state)['proof'])
        jobs=state['jobs']
        last=jobs[-1]
        require(last['source']==anchor and last['previous']==previous['liveKey'] and last['candidate']==state['liveKey'],
                'Worker did not compare the expected source, previous state and candidate')
        if isinstance(step,dict):
            annotations.append(step['operation'])
            require(len(jobs)==len(previous['jobs'])+1,'The both-sides operation was split in the worker')
        else:
            archive.append(text)
        if domain:
            require(domain <= set(snapshot(state)['proof'].get('conditions') or ()), 'Original domain was lost')
        require(state['shown']==archive, 'Wrong visible history order')
        previous=state
    after=wait_state(page,lambda s:s['task']=='EX018' and not s['pending'],'Next task did not open')
    available(after,False)
    require(first['id']==after['id'] and after['separators']==1, 'Expected one task transition in the same field')
    require(archive==after['archive'] and annotations==after['archiveOperations'], 'Archived history differs from accepted history')
    require(len(after['entries'])==1 and after['shown']==[after['text']], 'Next task inherited active history')
    verify(after['entries'][0]['proof'])
    record['nextTask']=after['text']


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('repository',type=Path)
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--variants',nargs='+',choices=['chain','jump-2','jump-3'], default=['chain','jump-2','jump-3'])
    parser.add_argument('--builds',nargs='+',choices=['module','standalone'],default=['module','standalone'])
    parser.add_argument('--reuse-page',action='store_true',help='Reuse the worker and create a fresh field per case')
    parser.add_argument('--ids',nargs='+')
    args=parser.parse_args()
    cases=json.loads((HERE/'cases.json').read_text())
    if args.ids:
        cases=[c for c in cases if c['id'] in args.ids]
    root=args.repository.resolve()
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(QuietHandler,directory=root))
    Thread(target=server.serve_forever,daemon=True).start()
    origin=f'http://127.0.0.1:{server.server_port}'
    outcomes=[]
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
            for build in args.builds:
                url=origin+('/Matchin/' if build=='module' else '/Matchin/build/Matchin.html')
                page=browser.new_page(reduced_motion='reduce')
                errors=[]
                page.on('pageerror',lambda error:errors.append(str(error)))
                page.add_init_script(SPY)
                page.set_default_timeout(8000)
                for case in cases:
                    for variant in args.variants:
                        if variant=='jump-3' and len(case['steps'])==2:
                            continue
                        result={'build':build,'variant':variant,'id':case['id'],'source':case['source'],'steps':[]}
                        try:
                            run(page,url,case,variant,result,args.reuse_page)
                            require(not errors,'Uncaught browser error: '+', '.join(errors))
                            result['status']='PASS'
                        except Exception as error:
                            result.update(status='FAIL',error=str(error))
                        outcomes.append(result)
                        print(result['status'],build,variant,case['id'],result.get('error',''),flush=True)
                        errors.clear()
                page.close()
            report={'reusePage':args.reuse_page,'commit':subprocess.check_output(['git','-C',str(root),'rev-parse','HEAD'],text=True).strip(),
                    'chromium':browser.version,
                    'standaloneSHA256':sha256((root/'Matchin/build/Matchin.html').read_bytes()).hexdigest(),
                    'counts':dict(Counter(result['status'] for result in outcomes)), 'cases':outcomes}
            args.out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
            print('TOTAL',report['counts'],flush=True)
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    if report['counts'].get('FAIL'):
        raise SystemExit(1)


if __name__=='__main__':
    main()
