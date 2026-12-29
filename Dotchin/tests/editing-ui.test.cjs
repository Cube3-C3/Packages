'use strict';
const assert=require('node:assert/strict');
const {Editor,walk}=new Function(require('fs').readFileSync(__dirname+'/../editor-core.js','utf8')+';return dotchinCore')();
const make=()=>new Editor({fractionShells:true});
const put=(e,text,origin='USER')=>e.dispatch({type:'INSERT',text,origin});
for(const [raw,index,expected] of [['--x',0,'-x'],['--x',2,'-x'],['---x',0,'-(-x)'],['-(-x)',0,'(-x)']]){
  const e=make(),old=put(e,raw,'PASTE');
  const v=e.dispatch({type:'DELETE',start:index,end:index+1,direction:'forward'});
  assert.equal(v.text,expected);assert.equal(e.invariant(e.builder),null);
  assert.deepEqual(e.dispatch({type:'UNDO'}).map,old.map);
  assert.deepEqual(e.dispatch({type:'REDO'}).map,v.map);
}
for(const [word,symbol] of [['и','∧'],['или','∨']]){
  const e=make(),base=put(e,'x=1','PASTE'),h=e.history.length;
  for(const c of ' '+word){
    const v=put(e,c);assert.equal(v.text,base.text);assert.equal(e.history.length,h);
  }
  assert.equal(e.view().logicalDraft,word);
  assert.equal(e.dispatch({type:'CLEAR_REJECTION'}).logicalDraft,null);
  for(const c of ' '+word)put(e,c);
  assert.equal(put(e,' ').text,base.text+symbol);
  assert.equal(e.dispatch({type:'UNDO'}).text,base.text);
}
const e=make();put(e,'log(2;x)^2','PASTE');
const edit=e.dispatch({type:'REPLACE',start:5,end:5,text:'^',origin:'USER'});
const powers=[...walk(edit.tree)].filter(n=>n.meta.operator==='^');
assert.equal(powers.length,2);
assert.equal(edit.map.find(t=>t.char==='x').ancestors.includes(powers[1].id),true);
console.log('PASS: unary ownership, logical drafts and exponent ancestry');
