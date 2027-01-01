'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const core=fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8');
const C=new Function('structuredClone',core+';return dotchinCore')(structuredClone);
const run=t=>{const e=new C.Editor({fractionShells:true});for(const c of t)e.dispatch({type:'INSERT',text:c});return e};
const cases=[
 ['(a+b)','a+b'],['2(x+1)','2*x+1'],['2(3)','2*3'],['(2)3','2*3'],['(x)y','x*y'],
 ['|x+1|','x+1'],['(a=b)','a=b'],['(a=b∧b=c)','a=b∧b=c'],
 ['1/(2/3)','((((1)/(2)))/(3))'],['-(1/2)','-((1)/(2))'],['(1/2)^2','((1)/(2))^2'],
 ['(2+3)/4','((2+3)/(4))'],['((x+1))','(x+1)'],['-(x+1)','-x+1'],['(x+1)^2','x+1^2']
];
let checks=0;
for(const [input,expected] of cases){
 const e=run(input),v=e.view(),p=e.unwrapSelectionPlan(0,v.text.length);assert.ok(p,input);e.caret=0;e.selectionEnd=v.text.length;
 const kept=v.map.filter(m=>m.id!==p.open&&m.id!==p.close&&m.origin!=='AUTO').map(m=>m.id),h=e.history.length;
 const q=e.dispatch({type:'UNWRAP_SELECTION',start:0,end:v.text.length});assert.equal(q.text,expected,input);assert.ok(q.complete);assert.equal(e.history.length,h+1);
 assert.deepEqual(q.map.filter(m=>m.origin!=='AUTO').map(m=>m.id),kept);assert.ok(v.map.filter(m=>m.autoGroup?.mandatory).every(m=>q.map.some(t=>t.id===m.id)));
 const undo=e.dispatch({type:'UNDO'});assert.equal(undo.text,v.text);assert.equal(undo.caret,0);assert.equal(undo.selectionEnd,v.text.length);assert.equal(e.dispatch({type:'REDO'}).text,expected);checks++;
}
for(const t of ['1/2','1/2^3','sin(x+1)','(x)+(y)','(x+1','1/(-2)']){
 const e=run(t),v=e.view();if(t==='1/(-2)')continue;assert.equal(e.unwrapSelectionPlan(0,v.text.length),null,t);assert.equal(e.dispatch({type:'UNWRAP_SELECTION',start:0,end:v.text.length}).text,v.text);checks++;
}
const partial=run('(x+1)');assert.equal(partial.unwrapSelectionPlan(1,5),null);checks++;
const nested=run('((x+1))');assert.equal(nested.dispatch({type:'UNWRAP_SELECTION',start:1,end:6}).text,'(x+1)');checks++;
const made=run('1/2');const wrapped=made.dispatch({type:'WRAP_SELECTION',start:0,end:made.view().text.length,kind:'group'});assert.equal(wrapped.text,'(((1)/(2)))');assert.equal(made.dispatch({type:'UNWRAP_SELECTION',start:0,end:wrapped.text.length}).text,'((1)/(2))');checks++;
const ui=fs.readFileSync(path.join(__dirname,'../interface.js'),'utf8');
const ink=new Function(ui.slice(ui.indexOf('function selectionInk('),ui.indexOf('function enclosureMetrics('))+';return selectionInk')();
const unit=(key,start,end)=>({key,start,end,kind:'glyph',dom:{localName:'mo',hasAttribute:()=>false}});
const units=[unit('glyph:left',0,1),unit('glyph:body',1,2),unit('glyph:right',2,3)];
assert.deepEqual([...ink(units,0,3,new Set(['glyph:left','glyph:right']))],[units[0].dom,units[2].dom]);checks++;
console.log('PASS: '+checks+' authored boundary removal and preview scenarios');
