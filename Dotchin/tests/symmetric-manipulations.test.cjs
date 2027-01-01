'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8'),ui=read('interface.js');
const {Editor,walk,model,plan}=Function(read('editor-core.js')+'\n'+read('column-arithmetic.js')+'\n'+ui.slice(ui.indexOf('function objectPlan'),ui.indexOf('function installObjectDrag'))+';return {...dotchinCore,plan:objectPlan,model:symmetricModel}')();
let count=0;
function init(text){
 const e=new Editor({fractionShells:true}),v=e.dispatch({type:'INSERT',text,origin:'USER'});
 assert.ok(!v.rejection&&v.complete,text);return {e,v,m:v.map.filter(t=>!t.autoGroup?.mandatory),s:model(v)};
}
function check({e,v},p,want,conditions=[]){
 assert.ok(p?.symmetric,v.text);const before=e.snapshot(),h=e.history.length;
 const event={type:'REPLACE',origin:'USER',start:p.start,end:p.end,text:p.text,conditions:p.conditions,preserveConditions:true};
 const trial=new Editor({fractionShells:true});trial.restore(before);
 const preview=trial.dispatch(event);
 assert.ok(!preview.rejection&&preview.complete,v.text+' → '+p.text);
 assert.deepEqual(e.snapshot(),before);assert.equal(e.history.length,h);
 const q=e.dispatch(event);assert.equal(q.text,init(want).v.text,v.text+' → '+p.text);assert.deepEqual(q.conditions,conditions,v.text);
 assert.equal(q.text,preview.text);assert.equal(e.history.length,h+1);assert.equal(e.invariant(e.builder),null);
 const undo=e.dispatch({type:'UNDO'});assert.equal(undo.text,v.text);assert.deepEqual(undo.conditions,v.conditions);
 assert.deepEqual(undo.map.map(t=>t.id),v.map.map(t=>t.id));
 const redo=e.dispatch({type:'REDO'});assert.equal(redo.text,q.text);assert.deepEqual(redo.conditions,conditions);count++;
}
for(const [text,want,c=[],letter='x'] of [
 ['x-x','0'],['(a+x)-(b+x)','a-b'],['(a-x)-(b-x)','a-b'],['(x-a)-(x-b)','-a+b'],
 ['a-x+x','a'],['x-(a+x)','-a'],['a-x-(b-x)','a-b'],['2x-2x','0'],['x^2-x^2','0'],
 ['a+3x-3x+b','a+b'],['x/x','1',['x ≠ 0']],['ax/(bx)','a/b',['b ≠ 0','x ≠ 0']],
 ['x/(bx)','1/b',['b ≠ 0','x ≠ 0']],['ax/x','a',['x ≠ 0']],['2x/(3x)','2/3',['x ≠ 0']],
 ['a*x*c/(b*x*d)','a*c/(b*d)',['b ≠ 0','x ≠ 0','d ≠ 0']],
 ['x*x/(b*x)','x/b',['b ≠ 0','x ≠ 0']],['3/3','1',[],'3'],['a+x/x','a+1',['x ≠ 0']],
 ['a+(x-x)','a+(0)'],['(x-x)*b','(0)*b'],['x^2/x^2','1',['x^2 ≠ 0']]
]){
 for(const reverse of [false,true]){
  const o=init(text),hits=o.m.filter(t=>t.char===letter);
  if(reverse)hits.reverse();
  const p=plan(o.v,hits[0],hits.at(-1),hits.at(-1).start);check(o,p,want,c);
 }
}
for(const text of ['ax-bx','x+x','(a+x)/(b+x)','(a+x)/(a+x)','x/(a+x)','(x+a)/x','(x+a)-(b-x)','2x-3x','x^2-x^3','a-x-(b+x)','sin(x)-sin(x)','(x+1)/(x+2)','x/(0*x)','x/(x^2)','0/0']){
 const o=init(text),hits=o.m.filter(t=>t.char===(text==='0/0'?'0':'x'));
 for(const reverse of [false,true]){
  if(reverse)hits.reverse();
  assert.ok(!o.s.cancellation(hits[0],hits.at(-1)),text);count++;
 }
}
for(const [text,op,value,want,conditions=[]] of [
 ['98-48','+','2','100-50'],['73-23','-','3','70-20'],['1-2','-','3','(-2)-(-1)'],
 ['0,1-0,2','+','0,3','0,4-0,5'],['0,(3)-0,2','+','0,(6)','1-0,8(6)'],
 ['a-b','+','x','(a+x)-(b+x)'],['a-b','-','x+y','(a-(x+y))-(b-(x+y))'],
 ['12/18','/','6','2/3'],['1/2','*','3','3/6'],['3/6','/','2','1,5/3'],
 ['a/b','*','x','(a*x)/(b*x)',['b ≠ 0','x ≠ 0']],
 ['a/b','/','2','(a/2)/(b/2)',['b ≠ 0']],['(a+b)/(c+d)','*','2','((a+b)*2)/((c+d)*2)',['(c+d) ≠ 0']]
]){
 const o=init(text),n=o.s.selected(0,o.v.text.length);check(o,o.s.change(n,op,value),want,conditions);
}
for(const text of ['a+b','a*b','a-b-c','a=b','a^b']){
 const o=init(text);assert.ok(!o.s.selected(0,o.v.text.length));count++;
}
for(const t of ['0','-0','0,000','(0)','0*x','x-x','1/0','x=3','2м','(','2+','', '0,(0)']){
 const o=init('a/b');for(const op of ['/','*']){assert.ok(!o.s.change(o.s.selected(0,o.v.text.length),op,t),t);count++;}
}
for(const [text,from,to,want] of [['z+(98-48)',3,8,'z+(100-50)'],['z+(12/18)',3,8,'z+(2/3)']]){
 const o=init(text),n=o.s.selected(o.m[from].start,o.m[to-1].end);assert.ok(n,text);
 check(o,o.s.change(n,o.s.div(n)?'/':'+',o.s.div(n)?'6':'2'),want);
}
for(const [text,a,b] of [['(a+b)/(a+b)',1,6],['(a+b)/(a+b)',7,0]]){
 const o=init(text),owner=[...walk(o.v.tree)].find(n=>n.meta.grouped&&!n.parts[0].autoGroup&&o.m[a].ancestors.includes(n.id));
 check(o,plan(o.v,{...o.m[a],operandId:owner.id},o.m[b],o.m[b].start),'1',['(a+b) ≠ 0']);
}
console.log('PASS:',count,'symmetric cases including both directions, signs, domains, invalid inputs, trial, history and nested scopes');
// Independent integer oracle. Check both the resulting values and the
// invariant by subtraction or cross multiplication, without using the UI parser.
let vectors=0;
for(const [a,b] of [[2,5],[19,3],[7,7],[0,9],[111,37],[98,48]]){
 for(const k of [1,2,3,7]){
  for(const op of ['+','-','*','/']){
   const frac=op==='*'||op==='/';
   const o=init(frac?(a*k)+'/'+(b*k):a+'-'+b);
   const p=o.s.change(o.s.selected(0,o.v.text.length),op,String(k));
   if(frac&&k===1){assert.equal(p,undefined);vectors++;continue;}
   const l=frac?op==='*'?a*k*k:a:a+(op==='+'?k:-k);
   const r=frac?op==='*'?b*k*k:b:b+(op==='+'?k:-k);
   const fmt=n=>n<0?'('+n+')':String(n);
   assert.equal(p?.text,fmt(l)+(frac?'/':'-')+fmt(r));
   if(frac)assert.equal(l*b,r*a);else assert.equal(l-r,a-b);
   vectors++;
  }
 }
}
for(const t of ['(1-1)','2-1-1','1/2-0,5','1/(2-2)','0/2','(-0)']){
 const o=init('a/b');
 for(const op of ['/','*']){assert.ok(!o.s.change(o.s.selected(0,o.v.text.length),op,t),t);vectors++}
}
{
 const o=init('x/x+y/y');
 for(const letter of ['x','y']){
  const v=o.e.view(),hits=v.map.filter(m=>m.char===letter);
  const p=model(v).cancellation(...hits);assert.ok(p);
  o.e.dispatch({...p,type:'REPLACE',preserveConditions:true});
 }
 assert.deepEqual(o.e.view().conditions,['x ≠ 0','y ≠ 0']);
 assert.deepEqual(o.e.dispatch({type:'UNDO'}).conditions,['x ≠ 0']);
 assert.deepEqual(o.e.dispatch({type:'REDO'}).conditions,['x ≠ 0','y ≠ 0']);
 const copy=new Editor({fractionShells:true});copy.restore(o.e.snapshot());
 assert.deepEqual(copy.view().conditions,o.e.view().conditions);
 const reset=copy.dispatch({type:'REPLACE',start:0,end:copy.view().text.length,text:'42'});
 assert.deepEqual(reset.conditions,[]);assert.deepEqual(copy.dispatch({type:'UNDO'}).conditions,o.e.view().conditions);vectors++;
}
console.log('PASS:',vectors,'independent arithmetic vectors, compound zero guards and accumulated conditions');
for(const text of ['(a+x)/(b+x)','x/(a+x)','x/(x+1)','(a+x)/(a+x)']){
 const o=init(text),hits=o.m.filter(t=>t.char==='x');
 for(const [a,b] of [hits,[...hits].reverse()])assert.equal(plan(o.v,a,b,b.start),undefined,text+' must not commit an identical swap');
}
console.log('PASS: 8 no-op swap routes across hidden fraction shells');
