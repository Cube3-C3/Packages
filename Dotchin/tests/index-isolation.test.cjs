'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const C=new Function('structuredClone',fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8')+';return dotchinCore')(structuredClone);
const field=()=>new C.Editor({fractionShells:true,isolatedIndices:true,interactiveChoices:false});
const step=(e,c)=>{const v=e.view();return c==='↑'||c==='↓'?e.dispatch({type:'SPATIAL',direction:c==='↑'?'up':'down'}):c==='⌫'?e.dispatch({type:'DELETE',start:v.map.findLast(m=>m.end<=v.caret)?.start??0,end:v.caret,direction:'backward'}):e.dispatch({type:'INSERT',text:c});};
function run(seq){const e=field();for(const c of seq){const v=step(e,c);assert.ok(!v.pending,seq);assert.ok(!v.rejection,seq+' '+c+' '+v.rejection?.reason);}return e;}
let count=0;
for(const [seq,expected,role] of [
 ['x_','x_[]','indices'],['x_ij','x_[ij]','indices'],['x_1,2','x_[1,2]','indices'],
 ['x_i,j,k','x_[i,j,k]','indices'],['x_[i,j]','x_[i,j]','content'],
 ['x_{i,j}','x_{i,j}','content'],['x_i↑+2','x_[i]+2',undefined],
 ['x_i↑a','x_[i]a',undefined],['x_i↑↑2','x_[i]^2','exponent'],
 ['x_i⌫⌫','x',undefined],['x_⌫','x',undefined],['x↓ij','x_[ij]','indices'],
 ['x↓i↑a','x_[i]a',undefined],['rootx_i↑+2','root(x_[i]+2)',undefined]
]){const v=run(seq).view();assert.equal(v.text,expected,seq);assert.equal(v.spatial?.role,role,seq);count++;}
for(const c of ['+','-','*','/','^','=','_','2','(']){
 const e=run('x_i'),before=e.view(),history=e.history.length;
 const v=step(e,c);assert.equal(v.text,before.text,c);assert.equal(v.caret,before.caret,c);
 assert.equal(v.spatial.role,'indices');assert.ok(v.rejection,c);assert.equal(v.pending,null);
 assert.deepEqual(v.map.map(m=>m.id),before.map.map(m=>m.id));assert.equal(e.history.length,history);
 assert.equal(step(e,'j').text,'x_[ij]');count++;
}
{
 const e=run('x_i↑a'),v=e.view(),list=[...C.walk(v.tree)].find(n=>n.kind==='index_list');
 assert.equal(C.nodeText(list),'_[i]');assert.ok(!v.map.find(m=>m.char==='a').ancestors.includes(list.id));count++;
}
{
 const e=run('x_i⌫'),before=e.view();step(e,'⌫');
 assert.equal(e.dispatch({type:'UNDO'}).text,before.text);assert.equal(e.view().spatial.role,'indices');assert.equal(e.dispatch({type:'REDO'}).text,'x');count++;
}
{
 const e=field(),v=e.dispatch({type:'INSERT',text:'x_ij',origin:'PASTE'});
 assert.equal(v.pending,null);assert.ok(v.rejection);assert.equal(v.text,'');
 assert.equal(step(e,'y').text,'y');count++;
}
const ui=fs.readFileSync(path.join(__dirname,'../interface.js'),'utf8');
assert.ok(!ui.includes("data-choose")&&!ui.includes("choices=el(")&&ui.includes('interactiveChoices:false'));count++;
console.log('PASS: '+count+' isolated index lane / no popup scenarios');
