'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const core=new Function('structuredClone',fs.readFileSync(__dirname+'/../editor-core.js','utf8')+';return dotchinCore')(structuredClone);
function type(editor,text){
  for(const char of text){
    const v=editor.dispatch('↑↓'.includes(char)?{type:'SPATIAL',direction:char==='↑'?'up':'down'}:{type:'INSERT',text:char,origin:'USER'});
    assert.ok(!v.rejection,text+' at '+char+' in '+v.text);
  }
  return editor.view();
}
for(const [left,right] of [['1','=2'],['1','≤2'],['1','∈R'],['x=1','∧y=2'],['x=1','∨y=2'],['(x=1','∨y=2)']]){
  for(const op of ['/','^','+']){
    const e=new core.Editor({fractionShells:true});
    type(e,left+right);
    e.dispatch({type:'FOCUS',position:left.length});
    const draft=type(e,op);
    assert.equal(draft.text,left+op+right);
    assert.ok(!draft.complete);
    const v=type(e,'3');
    assert.equal(v.text,op==='/'?left.slice(0,-1)+'((1)/(3))'+right:left+op+'3'+right);
    assert.ok(v.complete);
  }
}
for(const [input,expected] of [
  ['x↓1,2=3','x_[1,2]=3'],['x=1/↓a↓1 OR y=2','x=((1)/(a_[1]))∨y=2'],
  ['x=1/↓a↓i,j∧y=2','x=((1)/(a_[i,j]))∧y=2'],['x=1/↓a↓i, y=2','x=((1)/(a_[i]))∧y=2'],
  ['1/↓=2','1/=2'],['1/↓2=3','((1)/(2))=3'],['1/↓2∈R','((1)/(2))∈R'],
  ['1/↓2↑3=4','((1)/(2^3))=4'],['x=1/↓2↑3 AND y=4','x=((1)/(2^3))∧y=4'],
  ['x=1/↓2+3∨y=4','x=((1)/(2+3))∨y=4'],['x=1/↓2, y=4','x=((1)/(2))∧y=4'],
  ['x=1/↓a, y=4','x=((1)/(a))∧y=4'],['x=1/↓2,5 OR y=4','x=((1)/(2,5))∨y=4']
]){
  const v=type(new core.Editor({fractionShells:true}),input);
  assert.equal(v.text,expected);
  assert.equal(!!v.complete,expected!=='1/=2');
}
