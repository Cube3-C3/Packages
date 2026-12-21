'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const core=fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8');
const C=new Function('structuredClone',core+';return dotchinCore')(structuredClone);
const cases=[['1/(2/3)','((1)/((((2)/(3)))))'],['1/(2/3)+4','((1)/((((2)/(3)))))+4'],['1/(2/3/4)','((1)/((((((2)/(3)))/(4)))))'],['(1/2)','(((1)/(2)))'],['1/2/3','((((1)/(2)))/(3))'],['1/(2+3)','((1)/((2+3)))'],['(1/2)/(3/4)','(((((1)/(2))))/((((3)/(4)))))']];
for(const [input,expected] of cases){
 const e=new C.Editor({fractionShells:true});
 for(const c of input){
  let v=e.dispatch({type:'REPLACE',start:e.caret,end:e.selectionEnd,text:c,origin:'USER'});
  assert.ok(!v.rejection,input+' '+c+' '+v.rejection?.reason);
  for(const a of v.fractionRoute.points)assert.equal(v.map.filter(m=>m.autoGroup?.kind==='fraction-shell'&&m.autoGroup.operator===a.operator).length,2);
  if(!v.spatial&&!v.fractionAddress&&!v.pending&&!v.rejection){const edge=v.fractionRoute.points.filter(a=>a.edge==='after'&&a.position===v.caret).at(-1);if(edge)v=e.dispatch({type:'FRACTION_FOCUS',key:edge.key});}
 }
 assert.equal(e.view().text,expected,input);assert.ok(e.view().complete);
}
console.log('PASS: '+cases.length+' incomplete fraction route / interface input cases');
