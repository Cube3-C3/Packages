'use strict';
const assert=require('node:assert/strict');
const {Editor,registry}=Function(require('node:fs').readFileSync(__dirname+'/../editor-core.js','utf8')+';return dotchinCore')();
const frac=(a,b,op='/')=>'(('+a+')'+op+'('+b+'))';
let checks=0;
function sample(source,whole='45'){
  const e=new Editor({fractionShells:true});
  const step=(type,data={})=>{
    const v=e.dispatch({type,...data});
    assert.equal(e.invariant(e.builder),null);
    assert.ok(!v.rejection,JSON.stringify([source,whole,type,data,v.rejection]));
    return v;
  };
  const focus=edge=>step('FRACTION_FOCUS',{key:e.view().fractionRoute.points.filter(q=>q.edge===edge).at(edge==='after'?-1:0).key});
  step('INSERT',{text:source});focus('before');
  for(const text of whole)step('INSERT',{text});
  return {e,step,focus};
}
for(const op of Object.keys(registry.arithmetic)){
  const {e,step,focus}=sample('2/3');
  const before=focus('before'),n=e.history.length;
  assert.equal(before.caret,3);
  const v=step('REPLACE',{start:3,end:3,text:op,origin:'USER'});
  const expected=['/','÷'].includes(op)?frac(frac('45','2',op),'3'):'45'+op+frac('2','3');
  assert.equal(v.text,expected);assert.ok(v.complete);
  assert.equal(v.fractionRoute.mixedJoinIds.length,0);
  assert.equal(e.history.length,n+1);
  assert.equal(step('UNDO').fractionAddress.key,before.fractionAddress.key);
  assert.equal(step('REDO').text,expected);checks++;
}
for(const op of ['/','÷'])for(let floors=2;floors<=5;floors++){
  const source=Array.from({length:floors},(_,i)=>String(i+1)).join(op);
  const {step,e,focus}=sample(source);
  const v=focus('before'),r=v.fractionRoute;
  assert.equal(r.points.length,6*(floors-1));
  assert.equal(r.points[0].position,3);assert.ok(r.hidden.includes(4));
  assert.equal(step('FOCUS',{position:4}).caret,3);
  assert.equal(step('DELETE',{direction:'forward'}).fractionAddress.edge,'numerator-start');
  assert.equal(step('FRACTION_DELETE',{direction:'backward'}).caret,3);
  const w=step('FRACTION_DELETE',{direction:'backward'});
  assert.equal(w.text,v.text.replace('45','4'));
  const last=step('DELETE',{direction:'backward'});
  assert.equal(last.caret,0);assert.equal(last.fractionAddress.edge,'before');
  assert.equal(last.text,source.split(op).reduce((a,b)=>frac(a,b,op)));
  step('UNDO');step('UNDO');const initial=e.view();
  assert.equal(initial.text,v.text);
  assert.equal(e.clipboardText(3,v.text.length),source);
  assert.equal(e.clipboardText(1,3),'45');
  assert.equal(e.clipboardText(0,v.text.length),'(45+'+source+')');
  step('SELECT',{start:3,end:v.text.length});
  assert.equal(step('DELETE_SELECTION',{start:3,end:v.text.length}).text,'45');
  step('UNDO');
  const first=v.map.find(t=>t.start>=4&&!t.autoGroup),lastDigit=v.map.findLast(t=>!t.autoGroup);
  for(const type of ['DELETE','DELETE_SELECTION']){
    const span={start:first.start,end:lastDigit.end};
    step('SELECT',span);
    assert.equal(step(type,span).text,'45');
    assert.equal(step('UNDO').text,v.text);
  }
  focus('after');
  for(let f=floors;f>=2;f--){
    const old=e.view(),history=e.history.length;
    const enter=step('FRACTION_DELETE',{direction:'backward'});
    assert.equal(enter.text,old.text);assert.equal(enter.fractionAddress.edge,'denominator-end');
    assert.equal(e.history.length,history);
    const draft=step('FRACTION_DELETE',{direction:'backward'});
    assert.equal(draft.spatial.role,'denominator');assert.ok(!draft.complete);
    const reduced=step('DELETE',{direction:'backward'});
    assert.equal(reduced.map.filter(m=>m.autoGroup?.mandatory).length,6*(f-2));
    if(f>2)assert.equal(reduced.fractionAddress?.edge,'after',JSON.stringify([source,reduced.text,reduced.caret,reduced.fractionRoute.points.map(q=>q.position)]));
    assert.equal(step('UNDO').text,draft.text);assert.equal(step('REDO').text,reduced.text);
  }
  checks++;
}
console.log('PASS',checks,'mixed boundary templates');
