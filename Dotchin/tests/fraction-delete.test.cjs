'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const C=new Function('structuredClone',fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8')+';return dotchinCore')(structuredClone);
const run=(text,ui=false)=>{
 const e=new C.Editor({fractionShells:true});
 for(const c of text){
  let v=e.dispatch({type:ui?'REPLACE':'INSERT',start:e.caret,end:e.selectionEnd,text:c,origin:'USER'});
  assert.ok(!v.rejection,text+' '+c);
  if(ui&&!v.spatial&&!v.fractionAddress&&!v.pending){const a=v.fractionRoute.points.filter(q=>q.edge==='after'&&q.position===v.caret).at(-1);if(a)e.dispatch({type:'FRACTION_FOCUS',key:a.key});}
 }
 return e;
};
const focus=(e,edge)=>{
 const a=e.view().fractionRoute.points.filter(q=>q.edge===edge).sort((a,b)=>(b.right-b.left)-(a.right-a.left))[0];
 assert.ok(a,edge);e.dispatch({type:'FRACTION_FOCUS',key:a.key});return a;
};
const erase=(e,back)=>{
 const v=e.view(),p=v.caret;
 return e.dispatch({type:v.fractionAddress?'FRACTION_DELETE':'DELETE',start:back?(v.map.findLast(m=>m.end<=p)?.start??p):p,end:back?p:(v.map.find(m=>m.start>=p)?.end??p),direction:back?'backward':'forward'});
};
const state=v=>[v.text,v.caret,v.fractionAddress?.key,v.spatial?.division,v.spatial?.role];
let count=0;
for(const back of [true,false]){
 const e=run('1/2',true),a=focus(e,back?'after':'before'),id=a.operator;
 const initial=e.view(),kept=initial.map.find(m=>m.char===(back?'1':'2')).id,h=e.history.length;
 let v=erase(e,back);assert.equal(v.text,initial.text);assert.equal(e.history.length,h);
 v=erase(e,back);assert.equal(v.text,back?'((1)/())':'(()/(2))');assert.equal(v.spatial.role,back?'denominator':'numerator');
 assert.equal(v.fractionRoute.points.length,0);
 const draft=state(v),draftHistory=e.history.length;
 v=erase(e,back);assert.equal(v.text,back?'1':'2');assert.equal(v.caret,back?1:0);assert.equal(v.map[0].id,kept);
 assert.ok(!v.map.some(m=>m.id===id||m.autoGroup?.operator===id));assert.equal(e.history.length,draftHistory+1);
 assert.deepEqual(state(e.dispatch({type:'UNDO'})),draft);assert.equal(e.dispatch({type:'REDO'}).text,back?'1':'2');
 assert.equal(erase(e,back).text,'');count++;
}
for(const [input,back] of [
 ['1/2',true],['1÷2',true],['1÷2',false],['1/2/3',true],['1/(2/3)',true],['1/(2+3)',true],['1/(-2)',true],['-1/2',true],
 ['1/-2',true],['(1+2)/3',true],['(1/2)/(3/4)',true],
 ['1/2/3',false],['1/(2/3)',false],['(1+2)/3',false],['1/(2+3)',false],['(1/2)/(3/4)',false]
]){
 const e=run(input);focus(e,back?'after':'before');
 for(let i=0;e.view().text&&i<40;i++){
  const before=state(e.view()),v=erase(e,back);
  assert.ok(!v.rejection,input+' '+v.rejection?.reason);
  assert.notDeepEqual(state(v),before,input+' '+(back?'Backspace':'Delete')+' stalled');
 }
 assert.equal(e.view().text,'',input);count++;
}
// Normal editing and opposite-direction protection remain available.
for(const back of [true,false]){
 const e=run('1/2');focus(e,back?'after':'before');erase(e,back);erase(e,back);
 const before=e.view().text;assert.equal(erase(e,!back).text,before);
 const v=e.dispatch({type:'INSERT',text:'7'});assert.ok(v.complete);assert.ok(v.map.some(m=>m.char==='/'));count++;
}
// Reproduce the actual automatic external address chosen by the interface.
const e=run('1/2',true);assert.equal(e.view().fractionAddress.edge,'after');
for(let i=0;i<4;i++)erase(e,true);assert.equal(e.view().text,'');count++;
console.log('PASS: '+count+' fraction deletion / draft / history scenarios');
