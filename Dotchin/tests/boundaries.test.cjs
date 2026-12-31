'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const fixture=require('./boundaries/fixtures.json');
const {generate,actions,state}=require('./boundaries/patterns.cjs');
const sourcePath=path.join(__dirname,'../editor-core.js');
const source=fs.readFileSync(sourcePath,'utf8');
const C=new Function(source+'\nreturn dotchinCore;')();
const results=[];
for(const [i,spec] of [...generate(fixture)].entries()){
  const editor=new C.Editor({fractionShells:true});
  const trace=[],diagnostics={};
  const ctx={C,editor,diagnostics,step(event){
    // Snapshot before executing so even throws carry the triggering event.
    const record={event,before:state(editor.view())};trace.push(record);
    const view=editor.dispatch(event);record.after=state(view);
    assert.equal(new Set(view.map.map(t=>t.id)).size,view.map.length,'unique token IDs');
    assert.equal(view.map.map(t=>t.char).join(''),view.text,'map reconstructs text');
    assert.ok(C.isSymbolOffset(view.text,view.caret),'caret on symbol boundary');
    assert.ok(C.isSymbolOffset(view.text,view.selectionEnd),'selection on symbol boundary');
    assert.equal(editor.invariant(editor.builder),null,'internal invariant (secondary check)');
    return view;
  }};
  let error;
  try{actions[spec.pattern](ctx,spec);}catch(e){error={message:e.message,stack:e.stack};}
  results.push({id:i+1,spec,status:error?'FAIL':'PASS',diagnostics,error,trace});
}
const summary={};for(const r of results){const s=summary[r.spec.pattern]??={PASS:0,FAIL:0};s[r.status]++;if(r.diagnostics.incompatibleInput){const k=r.spec.side+':'+r.diagnostics.incompatibleInput;s[k]=(s[k]??0)+1;}}
const report={node:process.version,source:path.basename(sourcePath),sourceSha256:crypto.createHash('sha256').update(source).digest('hex'),summary,results};
if(process.env.DOTCHIN_REPORT)fs.writeFileSync(process.env.DOTCHIN_REPORT,JSON.stringify(report,null,2));
console.log(JSON.stringify(summary,null,2), '\nTotal:',results.length,'cases;',results.filter(r=>r.status==='FAIL').length,'failures');
for(const r of results.filter(r=>r.error)) console.error(r.id,r.spec,r.error.message);
if(results.some(r=>r.status==='FAIL'))process.exitCode=1;
