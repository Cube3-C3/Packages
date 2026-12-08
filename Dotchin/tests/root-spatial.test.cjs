'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const C=new Function('structuredClone',fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8')+';return dotchinCore')(structuredClone);
function run(seq){
 const e=new C.Editor({fractionShells:true});
 for(const c of seq){
  const v=e.view();
  const next=c==='↑'||c==='↓'?e.dispatch({type:'SPATIAL',direction:c==='↑'?'up':'down'}):
    c==='⌫'?e.dispatch({type:'DELETE',start:v.map.findLast(m=>m.end<=v.caret)?.start??0,end:v.caret,direction:'backward'}):
    e.dispatch({type:'INSERT',text:c});
  assert.ok(!next.rejection,seq+' '+c+' '+next.rejection?.reason);
 }
 return e;
}
const roots=v=>[...C.walk(v.tree)].filter(n=>n.kind==='function'&&n.meta.symbol==='root');
const shape=n=>n?.hole?'hole':n?.parts?[n.kind,n.meta.operator??n.meta.symbol??null,...n.parts.map(shape)]:n?.char;
let count=0;
for(const [seq,expected,role] of [
 ['root8','root(8)','argument'],['root↑3↓8','root(8;3)','argument'],
 ['root8↑↑3','root(8;3)','degree'],['root(8;3)','root(8;3)',undefined],
 ['root(8)','root(8)',undefined],['root8↑↑3)','root(8;3)',undefined],
 ['root8)↑3','root(8)^3','exponent'],['root↑3↓8)↑2','root(8;3)^2','exponent'],
 ['root8)^3','root(8)^3',undefined],['root8↑↑3⌫','root(8)','degree'],
 ['root8)↑3⌫⌫','root(8)',undefined],['root↑3⌫↓8','root(8)','argument'],
 ['root8+2','root(8+2)','argument'],['root↑3↓8+2','root(8+2;3)','argument'],
 ['root↑3↓8/2','root(((8)/(2));3)','argument'],['root8/2','root(((8)/(2)))','argument'],
 ['rootroot8','root(root(8))','argument'],['root↑3↓root8','root(root(8);3)','argument'],
 ['root(x)+1','root(x)+1',undefined],['root8↑↑23','root(8;23)','degree']
]){
 const v=run(seq).view();assert.equal(v.text,expected,seq);assert.equal(v.complete,true,seq);
 assert.equal(v.spatial?.role,role,seq);assert.ok(roots(v).length,seq);count++;
}
const a=run('root↑3↓8').view(),b=run('root8↑↑3').view();
assert.deepEqual(shape(a.tree),shape(b.tree));count++;
const defaultRoot=roots(run('root8').view())[0];
assert.equal(defaultRoot.meta.defaultArguments[1],2);
assert.equal(C.argumentSlots(defaultRoot.parts[1]).length,1);count++;
const explicitRoot=roots(run('root8↑↑3').view())[0];
assert.equal(explicitRoot.meta.defaultArguments[1],undefined);
assert.equal(C.argumentSlots(explicitRoot.parts[1]).length,2);count++;
const power=run('root8)↑3').view();
assert.ok([...C.walk(power.tree)].some(n=>n.kind==='binod'&&n.meta.operator==='^'&&n.parts[0].meta.symbol==='root'));count++;
const e=run('root8↑↑3'),before=e.view(),radicand=before.map.find(m=>m.char==='8');
let after=e.dispatch({type:'DELETE',start:before.caret-1,end:before.caret,direction:'backward'});
assert.equal(after.text,'root(8)');assert.equal(roots(after)[0].meta.defaultArguments[1],2);
assert.ok(after.map.some(m=>m.id===radicand.id));assert.equal(e.dispatch({type:'UNDO'}).text,before.text);assert.equal(e.dispatch({type:'REDO'}).text,'root(8)');count++;
const draft=run('root↑3').view();assert.equal(draft.text,'root(;3)');assert.equal(draft.complete,false);count++;
const name=run('root').view();assert.equal(name.complete,false);count++;
// A component in a radicand has its own upper track before the root degree.
for(const [seq,expected,role,component] of [
 ['rootx↑','root(x)','exponent','variable'],
 ['rootx↑↑','root(x)','degree','root'],
 ['rootx↑2','root(x^2)','exponent','variable'],
 ['rootx↑↑3','root(x;3)','degree','root'],
 ['rootx↑2↑3','root(x^2^3)','exponent','number'],
 ['rootx↑2↓+1','root(x^2+1)','argument','root'],
 ['rootx↑↓','root(x)','argument','root'],
 ['rootx↑↑3↓','root(x;3)','argument','root'],
 ['root↑3↓x↑2','root(x^2;3)','exponent','variable'],
 ['rootx↑2↑3↓↓↓','root(x^2^3)','argument','root'],
 ['rootroot8↑↑3','root(root(8;3))','degree','root']
]){
 const v=run(seq).view();assert.equal(v.text,expected,seq);assert.equal(v.spatial?.role,role,seq);
 assert.equal(v.spatial?.component,component,seq);assert.ok(v.complete,seq);count++;
}
{
 const e=run('rootx+y');e.dispatch({type:'FOCUS',position:6});
 e.dispatch({type:'SPATIAL',direction:'up'});e.dispatch({type:'INSERT',text:'2'});
 const v=e.dispatch({type:'SPATIAL',direction:'down'});
 assert.equal(v.text,'root(x^2+y)');assert.equal(v.caret,8);assert.equal(v.spatial.role,'argument');count++;
}
{
 const e=run('rootx'),ids=e.view().map.map(m=>m.id),h=e.history.length;
 e.dispatch({type:'SPATIAL',direction:'up'});const v=e.dispatch({type:'SPATIAL',direction:'up'});
 assert.deepEqual(v.map.map(m=>m.id),ids);assert.equal(e.history.length,h);assert.equal(v.spatial.role,'degree');count++;
}
console.log('PASS: '+count+' root registration, degree / power ownership and rollback scenarios');
