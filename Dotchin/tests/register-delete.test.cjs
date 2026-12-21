'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const C=new Function('structuredClone',fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8')+';return dotchinCore')(structuredClone);
const run=text=>{const e=new C.Editor({fractionShells:true});for(const c of text){const v=e.dispatch({type:'INSERT',text:c});assert.ok(!v.rejection,text+' '+c);}return e;};
const erase=(e,back=true)=>{const v=e.view(),p=v.caret;return e.dispatch({type:'DELETE',start:back?(v.map.findLast(m=>m.end<=p)?.start??0):p,end:back?p:(v.map.find(m=>m.start>=p)?.end??p),direction:back?'backward':'forward'});};
const state=v=>[v.text,v.caret,v.spatial?.role,v.spatial?.present];
let checks=0;
for(const [base,dir,body,empty] of [
 ['x','up','2','x^'],['x','up','2+3','x^()'],['x','up','-2','x^()'],
 ['x','down','i','x_[]'],['x','down','i,j','x_[]'],['x','down','12,3','x_[]'],
 ['sin','up','2','sin^'],['2см','up','2','2см^'],['(x+1)','up','2','(x+1)^'],
 ['1/2','up','2','((1)/(2))^']
]){
 const e=run(base),initial=e.view();
 e.dispatch({type:'SPATIAL',direction:dir});for(const c of body)e.dispatch({type:'INSERT',text:c});
 let v=e.view();assert.equal(v.spatial.role,dir==='up'?'exponent':'indices');
 for(let i=0;v.spatial.present&&i<20;i++){const before=state(v);v=erase(e);assert.notDeepEqual(state(v),before,base+' '+body+' stalled');}
 assert.equal(v.text,empty);assert.equal(v.spatial.present,false);
 const draft=state(v),h=e.history.length;
 assert.equal(erase(e,false).text,empty);
 v=erase(e);assert.equal(v.text,initial.text);assert.equal(v.spatial,null);assert.equal(e.history.length,h+1);
 assert.ok(initial.map.every(m=>v.map.some(n=>n.id===m.id)),base+' base identity');
 assert.deepEqual(state(e.dispatch({type:'UNDO'})),draft);
 assert.equal(e.dispatch({type:'REDO'}).text,initial.text);checks++;
}
for(const [base,body] of [['sin(3)','2'],['log(2;3)','2'],['sin(3)','2+3'],['log(2;3)','-2']]){
 const e=run(base),initial=e.view();
 e.dispatch({type:'SPATIAL',direction:'up'});for(const c of body)e.dispatch({type:'INSERT',text:c});
 for(let i=0;e.view().spatial&&i<20;i++){const before=state(e.view());assert.notDeepEqual(state(erase(e)),before,base+' stalled');}
 const v=e.view();assert.equal(v.text,base);assert.ok(v.complete);assert.ok(initial.map.every(m=>v.map.some(n=>n.id===m.id)),base+' argument identity');checks++;
}
// An empty register remains editable until its marker is removed.
for(const [dir,body] of [['up','2'],['down','i']]){
 const e=run('x');e.dispatch({type:'SPATIAL',direction:dir});e.dispatch({type:'INSERT',text:body});
 const v=erase(e);assert.equal(v.spatial.present,false);
 assert.equal(e.dispatch({type:'INSERT',text:body}).complete,true);checks++;
}
for(const [input,expected] of [['0.(3)','0.(3)'],['0,1(23)','0,1(23)'],['x_[i,j]','x_[i,j]'],['x_{i,j}','x_{i,j}']]){
 const v=run(input).view();assert.equal(v.text,expected);assert.ok(v.complete);checks++;
}
console.log('PASS: '+checks+' register removal / ownership / period and index grammar scenarios');
