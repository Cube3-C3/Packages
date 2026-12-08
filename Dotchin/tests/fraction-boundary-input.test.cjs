'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const C=new Function('structuredClone',fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8')+';return dotchinCore')(structuredClone);
const run=text=>{const e=new C.Editor({fractionShells:true});for(const c of text){const v=e.dispatch({type:'INSERT',text:c});assert.ok(!v.rejection,text+' '+c);}return e;};
const focus=(e,edge,index=0)=>{
 const a=e.view().fractionRoute.points.filter(q=>q.edge===edge).sort((a,b)=>(a.right-a.left)-(b.right-b.left))[index];
 assert.ok(a);e.dispatch({type:'FRACTION_FOCUS',key:a.key});return a;
};
const fence=(v,id,kind,side)=>v.map.find(m=>m.autoGroup?.operator===id&&m.autoGroup.kind===kind&&m.autoGroup.side===side);
let checks=0;
for(const [input,index] of [['1/2/3',0],['1/2/3/4',0],['1/2/3/4',1],['1/(2/3/4)',0],['1/(2/3)',0],['(1/2)/(3/4)',0],['(1/2)/(3/4)',1]]){
 for(const suffix of ['+7','-7','*7','^7','/7','÷7','+√7','+-7','^-7','7']){
  const e=run(input),a=focus(e,'after',index),old=e.view();
  const outer=old.fractionRoute.points.filter(q=>q.edge==='after'&&q.operator!==a.operator&&q.left<=a.left&&q.right>=a.right).sort((a,b)=>(a.right-a.left)-(b.right-b.left))[0];
  assert.ok(outer,input);
  const lane=['numerator','denominator'].find(k=>{const l=fence(old,outer.operator,k,'left'),r=fence(old,outer.operator,k,'right');return l&&r&&l.end<=a.left&&a.right<=r.start;});
  assert.ok(lane,input);
  const parentClose=fence(old,outer.operator,lane,'right'),innerClose=fence(old,a.operator,'fraction-shell','right');
  const existing=new Set(old.map.map(m=>m.id));
  let v;
  for(const c of suffix){
   v=e.dispatch({type:'INSERT',text:c});assert.ok(!v.rejection,input+' '+suffix+' '+v.rejection?.reason);
   const p=v.map.find(m=>m.id===parentClose.id),f=v.map.find(m=>m.id===innerClose.id);
   assert.ok(p&&f,input+' retained boundaries');
   assert.ok(v.caret<=p.start,input+' '+suffix+' caret escaped parent lane');
   for(const t of v.map.filter(m=>!existing.has(m.id)&&m.origin==='USER')){
    assert.ok(t.start>=f.end&&t.end<=p.start,input+' '+suffix+' token escaped lane: '+t.char);
   }
  }
  assert.ok(v.complete,input+' '+suffix+' incomplete');
  if(['+7','-7','*7','^7'].includes(suffix)){
   const op=v.map.find(m=>!existing.has(m.id)&&m.char===suffix[0]),arg=v.map.find(m=>!existing.has(m.id)&&m.char==='7');
   assert.ok(op&&arg&&arg.ancestors.includes(op.owner),input+' '+suffix+' wrong operator ownership');
  }
  checks++;
 }
}
const e=run('1/2/3');focus(e,'after');
let v=e.dispatch({type:'INSERT',text:'+'});assert.equal(v.text,'((((1)/(2))+)/(3))');assert.equal(v.caret,12);
v=e.dispatch({type:'INSERT',text:'7'});assert.equal(v.text,'((((1)/(2))+7)/(3))');assert.equal(v.caret,13);assert.ok(v.complete);
checks++;
// Preserve explicit in-lane edits and unary prefix at the external left address.
for(const [edge,suffix,expected] of [['numerator-end','+7','((((1+7)/(2)))/(3))'],['denominator-end','+7','((((1)/(2+7)))/(3))'],['before','-','((-((1)/(2)))/(3))'],['before','√','((√((1)/(2)))/(3))']]){
 const e=run('1/2/3');focus(e,edge);for(const c of suffix)e.dispatch({type:'INSERT',text:c});
 assert.equal(e.view().text,expected);assert.ok(e.view().complete);checks++;
}
console.log('PASS: '+checks+' nested fraction boundary / operator ownership scenarios');
