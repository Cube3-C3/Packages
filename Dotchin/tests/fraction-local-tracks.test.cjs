'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const C=new Function('structuredClone',fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8')+';return dotchinCore')(structuredClone);
const run=text=>{const e=new C.Editor({fractionShells:true});for(const c of text){const v=e.dispatch({type:'INSERT',text:c});assert.ok(!v.rejection,text+' '+c);}return e;};
const move=(e,direction)=>e.dispatch({type:'SPATIAL',direction});
const focus=(e,edge)=>{const a=e.view().fractionRoute.points.find(q=>q.edge===edge);assert.ok(a);e.dispatch({type:'FRACTION_FOCUS',key:a.key});return a;};
let count=0;
for(const [edge,direction,char,role,expected] of [
 ['numerator-end','up','2','exponent','((x^2)/(y))'],
 ['denominator-end','up','3','exponent','((x)/(y^3))'],
 ['numerator-end','down','i','indices','((x_[i])/(y))'],
 ['denominator-end','down','j','indices','((x)/(y_[j]))']
]){
 for(const mode of ['edge','active','interior']){
  const e=run('x/y'),a=focus(e,edge);
  if(mode==='active'){e.fractionCursor=null;e.spatial={division:a.operator,lane:a.role==='numerator'?'upper':'lower'};}
  if(mode==='interior')e.dispatch({type:'FOCUS',position:a.position,exit:true});
  const before=e.view(),history=e.history.length,ids=before.map.map(m=>m.id);
  const v=move(e,direction);assert.equal(v.spatial?.role,role,edge+' '+mode);assert.equal(v.text,before.text);assert.deepEqual(v.map.map(m=>m.id),ids);assert.equal(e.history.length,history);
  const edited=e.dispatch({type:'INSERT',text:char});assert.ok(!edited.rejection);assert.equal(edited.text,expected);assert.ok(edited.complete);
  assert.ok(ids.every(id=>edited.map.some(m=>m.id===id)));
  const back=move(e,direction==='up'?'down':'up');assert.equal(back.spatial?.role,'content');assert.equal(back.text,expected);
  assert.equal(e.dispatch({type:'UNDO'}).text,before.text);assert.equal(e.dispatch({type:'REDO'}).text,expected);count++;
 }
}
const ui=fs.readFileSync(path.join(__dirname,'../interface.js'),'utf8');
const ink=new Function(ui.slice(ui.indexOf('function selectionInk('),ui.indexOf('function enclosureMetrics('))+';return selectionInk')();
const dom=localName=>({localName,hasAttribute:()=>false});
const root=dom('mroot'),degree=dom('mn'),body=dom('mi');
const units=[{kind:'prefix',dom:root,start:0,end:5,implicitDegree:degree,rootRange:[0,7]},{kind:'glyph',dom:body,start:5,end:6}];
assert.ok(ink(units,0,7).has(degree));assert.ok(!ink(units,0,6).has(degree));assert.ok(!ink(units,5,6).has(degree));assert.ok(!ink(units,0,7,new Set()).has(degree));count+=4;
console.log('PASS: '+count+' fraction-local tracks and virtual radical degree selection checks');
