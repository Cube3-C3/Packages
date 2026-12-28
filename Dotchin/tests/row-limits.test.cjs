'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {Editor,registry,walk}=new Function(require('fs').readFileSync(__dirname+'/../editor-core.js','utf8')+';return dotchinCore')();
const make=(options={})=>new Editor({fractionShells:true,...options});
const put=(e,text,origin='PASTE')=>e.dispatch({type:'INSERT',text,origin});
function accept(text,options){
  const e=make(options),v=put(e,text);
  assert.ok(!v.rejection&&v.complete,text+' '+v.rejection?.reason);
  assert.equal(e.invariant(e.builder),null);
  return e;
}
const shape=v=>[v.text,v.caret,v.selectionEnd,v.revision,v.map.map(t=>[t.id,t.owner,t.role,t.pairedWith]),v.complete,v.fractionAddress?.key];
function reject(e,event,reason){
  const before=shape(e.view()),history=e.history.length,future=e.future.length;
  const v=e.dispatch(event);
  assert.match(v.rejection?.reason||'',reason,JSON.stringify(event));
  assert.deepEqual(shape(v),before);
  assert.deepEqual([e.history.length,e.future.length],[history,future]);
}
const denied=(text,reason,options)=>reject(make(options),{type:'INSERT',origin:'PASTE',text},reason);
const wrap=(s,n,left='(',right=')')=>left.repeat(n)+s+right.repeat(n);
test('128 content symbols, independent fences and unchanged history on overflow',()=>{
  const number='7'.repeat(128), e=accept(number);
  for(const origin of ['USER','PASTE','IME'])reject(e,{type:'INSERT',text:'7',origin},/лимит/iu);
  accept('('+number+')');
  const pair='7'.repeat(64)+'+'+'7'.repeat(63);
  accept(pair);denied(pair+'8',/символов/);
  const old=e.view(),mid=e.dispatch({type:'REPLACE',start:63,end:64,text:'8'});
  assert.equal(mid.text,number.slice(0,63)+'8'+number.slice(64));
  assert.deepEqual(shape(e.dispatch({type:'UNDO'})).slice(0,3),shape(old).slice(0,3));
  assert.equal(e.dispatch({type:'REDO'}).text,mid.text);
  const many=n=>Array(n).fill('(x)').join('+');
  accept(many(16));denied(many(17),/биграниц/);
  const last=accept(many(15)+'+x');
  assert.ok(!put(last,'(').rejection);
  assert.ok(!put(last,'(').rejection);
  reject(last,{type:'INSERT',text:'('},/биграниц/);
});
test('limits follow ancestry, not siblings, and indices belong to one base',()=>{
  for(const [build,n,reason] of [
    [d=>wrap('x',d),8,/групп выражения/],
    [d=>wrap('x=1',d),3,/коллекции/],
    [d=>wrap('x',d,'sin('),3,/функций/],
    [d=>'x^'.repeat(d)+'x',3,/степеней/],
    [d=>'√'.repeat(d)+'x',3,/корней/],
    [d=>wrap('x',d,'root('),3,/корней/],
    [d=>'a_['+Array(d).fill('i').join(',')+']',3,/индексов/]
  ]){
    accept(build(n));denied(build(n+1),reason);
  }
  accept('sin(x)+sin(y)+sin(z)+sin(a)');
  accept('a_[i,j,k]+b_[i,j,k]');
  accept('x^2+y^2+z^2+a^2');
  accept('sin(root(sin(root(sin(root(x))))))');
  denied('√root(√sqrt(x))',/корней/);
  denied('sin(1+sin(2+sin(3+sin(x))))',/функций/);
});
test('fraction width, stacked floors, parallel fractions and hidden shells',()=>{
  const full='7'.repeat(128);
  for(const op of ['/','÷']){
    for(const fractionShells of [true,false]){
      const options={fractionShells};
      accept(full+op+full,options);
      denied(full+op+full+'+1',/символов/,options);
      accept(Array(5).fill('1').join(op),options);
      denied(Array(6).fill('1').join(op),/этажей/,options);
    }
    const five=Array(5).fill('1').join(op);
    for(const origin of ['USER','PASTE','IME']){
      const e=accept(five);
      reject(e,{type:'INSERT',origin,text:op+'1'},/этажей/);
    }
  }
  accept('(1/2)/(3/4/5)');
  denied('(1/2/3)/(4/5/6)',/этажей/);
  accept(Array(7).fill('1/2').join('+'));
});
test('optimized replay agrees with independent uncached replay through a structural edit',()=>{
  const view=v=>[v.text,v.complete,v.caret,v.selectionEnd,v.rejection?.reason,
    [...walk(v.tree)].map(n=>[n.kind,n.meta.operator]),v.map.map(t=>[t.char,t.role,t.draft])];
  for(const ch of ['7','x']){
    const e=make(),ref=make({cache:false});
    const step=event=>assert.deepEqual(view(e.dispatch(event)),view(ref.dispatch(event)));
    step({type:'INSERT',text:ch.repeat(32),origin:'PASTE'});
    step({type:'DELETE',start:31,end:32});
    if(ch==='7')assert.ok(e.metrics.reused>=31);
    step({type:'REPLACE',start:16,end:16,text:'+'});
    step({type:'DELETE',start:16,end:17});
    step({type:'UNDO'});step({type:'REDO'});
    step({type:'REPLACE',start:8,end:9,text:ch});
    step({type:'REPLACE',start:0,end:1,text:'9'});
  }
});
