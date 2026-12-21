'use strict';
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {Editor,nodeText,walk}=new Function(readFileSync(join(__dirname,'../editor-core.js'),'utf8')+';return dotchinCore')();
function input(text,paste=false){
  const e=new Editor({fractionShells:true});
  for(const part of paste?[text]:text){
    const v=e.dispatch({type:'INSERT',text:part,origin:paste?'PASTE':'USER'});
    assert.ok(!v.rejection,text+' '+part+' '+v.rejection?.reason);
  }
  return e;
}
for(const paste of [true,false]){
  for(const [word,symbol] of Object.entries({'И':'∧','и':'∧','или':'∨','ИЛИ':'∨','ИлИ':'∨',AND:'∧',and:'∧',OR:'∨',or:'∨'})){
    const v=input('x=1 '+word+' y=2',paste).view();
    assert.equal(v.text,'x=1'+symbol+'y=2');
    assert.equal(v.tree.kind,'collection');
    assert.equal(v.tree.parts[1].role,'logical');
    assert.ok(v.complete);
  }
  for(const [source,expected] of [
    ['x=1,5, y=2, z=3','x=1,5∧y=2∧z=3'],
    ['x=log(2, 8), y=1','x=log(2;8)∧y=1'],
    ['x=y, л=2','x=y∧л=2'],
    ['x∈[1,2], y=3','x∈[1,2]∧y=3'],
    ['x=1/2, y=3','x=((1)/(2))∧y=3']
  ])assert.equal(input(source,paste).view().text,expected);
  for(const [source,expected] of [
    ['x=+-3','x=0+3∧x=0-3'],['x=2+-3','x=2+3∧x=2-3'],['x+-2=3','x+2=3∧x-2=3']
  ]){
    const v=input(source,paste).view(),tree=v.semanticTree;
    assert.equal(v.text,source.replace('+-','±'));
    assert.equal(tree.kind,'collection');
    assert.equal(tree.parts[1].char,'∧');
    assert.equal(nodeText(tree),expected);
    assert.deepEqual([...walk(tree)].filter(n=>n.kind==='binod').map(n=>n.meta.operator),['+','-']);
    assert.equal(nodeText(v.tree),v.text);
  }
}
const e=input('x=1, ');
assert.equal(e.view().complete,false);
assert.equal(e.dispatch({type:'UNDO'}).text,'x=1,');
assert.equal(e.dispatch({type:'REDO'}).text,'x=1∧');
assert.equal(e.dispatch({type:'DELETE',direction:'backward'}).text,'x=1');
const nested=input('x=+-3 OR y=2').view().semanticTree;
assert.equal(nested.parts[0].kind,'collection');
assert.equal(nested.parts[1].char,'∨');
assert.equal(nested.parts[2].kind,'relation');
console.log('PASS: logical aliases, comma contexts, implicit cases and history');
