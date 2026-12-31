'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const C=new Function(fs.readFileSync(__dirname+'/../../editor-core.js','utf8')+';return dotchinCore')();

const shape=v=>v.map.filter(t=>t.pairedWith).map(t=>[v.map.findIndex(a=>a.id===t.pairedWith),v.map.indexOf(t),[...C.walk(v.tree)].find(n=>n.id===t.owner)?.kind]);
const ids=v=>v.map.map(t=>[t.id,t.pairedWith]);
function suite(profile=()=>C.registry){
const rows=[];
function run(group,text,detail,check){
  const trace=[],row={group,text,detail,trace};
  rows.push(row);
  const e=new C.Editor({fractionShells:true,registry:group==='auto'?{...C.registry,auto:{...C.registry.auto,period:true,arguments:true}}:profile(group,text,detail)});
  function step(event){
    const record={event};trace.push(record);
    const v=e.dispatch(event);
    Object.assign(record,{text:v.text,caret:v.caret,complete:v.complete,pairs:shape(v),zones:v.states.zones.map(z=>z.kind),rejection:v.rejection?.reason});
    assert.equal(e.invariant(e.builder),null);
    assert.equal(v.map.map(t=>t.char).join(''),v.text);
    assert.equal(new Set(v.map.map(t=>t.id)).size,v.map.length);
    assert.ok(C.isSymbolOffset(v.text,v.caret));
    return v;
  }
  try{
    const v=step({type:'INSERT',text,origin:'PASTE'});
    assert.ok((group==='auto'||v.complete)&&!v.rejection,'seed');
    check(v,step,e);
  }catch(err){row.error=err.message;row.stack=err.stack;}
}
const erase=(start,end=start+1)=>({type:'DELETE_SELECTION',start,end});
const put=(start,text,end=start)=>({type:'REPLACE',start,end,text,origin:'USER'});
function restored(v,w){
  assert.ok(w.complete&&!w.rejection,'incomplete');
  assert.equal(w.text,v.text);
  assert.deepEqual(shape(w),shape(v));
}
function report(file){
  if(file)fs.writeFileSync(file,JSON.stringify(rows));
  for(const g of new Set(rows.map(r=>r.group))){
    const cases=rows.filter(r=>r.group===g),fails=cases.filter(r=>r.error);
    console.log(g,cases.length,fails.length,fails.slice(0,3).map(r=>[r.text,r.detail,r.error.slice(0,40)]));
    if(fails.length)process.exitCode=1;
  }
}
return {C,assert,shape,ids,run,erase,put,restored,report};
}
module.exports=suite;
