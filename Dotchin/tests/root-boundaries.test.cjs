'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const C=new Function('structuredClone',fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8')+';return dotchinCore')(structuredClone);
function step(e,ch){
 const v=e.view();
 return e.dispatch(ch==='←'||ch==='→'?{type:'ROOT_HORIZONTAL',direction:ch==='←'?'left':'right'}:ch==='↑'||ch==='↓'?{type:'SPATIAL',direction:ch==='↑'?'up':'down'}:ch==='⌫'?{type:'DELETE',start:v.map.findLast(m=>m.end<=v.caret)?.start??0,end:v.caret,direction:'backward'}:ch==='H'?{type:'FOCUS',position:0}:{type:'INSERT',text:ch});
}
function run(seq){
 const e=new C.Editor({fractionShells:true});
 for(const ch of seq){const v=step(e,ch);assert.ok(!v.rejection,seq+' '+ch+' '+v.rejection?.reason);}
 return e;
}
const cases=[
  [
    "root(x;3)H→",
    "root(x;3)",
    "argument",
    5
  ],
  [
    "root(x;3)H→←",
    "root(x;3)",
    null,
    0
  ],
  [
    "root(x;3)←",
    "root(x;3)",
    "argument",
    6
  ],
  [
    "root(x;3)←→",
    "root(x;3)",
    null,
    9
  ],
  [
    "root(x;3)H↑↓",
    "root(x;3)",
    null,
    0
  ],
  [
    "root(x;3)H↑→",
    "root(x;3)",
    null,
    9
  ],
  [
    "root(x)H↑2",
    "root(x;2)",
    "degree",
    8
  ],
  [
    "root(x)H↑2⌫",
    "root(x)",
    "degree",
    6
  ],
  [
    "root(x)H↑2⌫↓",
    "root(x)",
    null,
    0
  ],
  [
    "rootx↑↑3↓",
    "root(x;3)",
    "argument",
    6
  ],
  [
    "root↑1/2→x)",
    "root(x;((1)/(2)))",
    null,
    17
  ],
  [
    "root↑1/→",
    "root(;1/)",
    "degree",
    8
  ],
  [
    "sqrt(x)H↑3",
    "sqrt(x;3)",
    "degree",
    8
  ],
  [
    "sqrt(x)H↑↓",
    "sqrt(x)",
    null,
    0
  ],
  [
    "sqrt(x)H→←",
    "sqrt(x)",
    null,
    0
  ],
  [
    "√xH↑",
    "√x",
    "degree",
    1
  ],
  [
    "√xH↑↓",
    "√x",
    null,
    0
  ],
  [
    "√xH→",
    "√x",
    "argument",
    1
  ],
  [
    "√xH↑3",
    "root(x;3)",
    "degree",
    8
  ],
  [
    "√(x-1)H↑3",
    "root((x-1);3)",
    "degree",
    12
  ],
  [
    "√x←↑↑3",
    "root(x;3)",
    "degree",
    8
  ],
  [
    "√x↑2",
    "root(x)^2",
    "exponent",
    9
  ],
  [
    "√(x-1)↑2",
    "root((x-1))^2",
    "exponent",
    13
  ],
  [
    "√x←→",
    "√x",
    "content",
    2
  ],
  [
    "√xH→⌫",
    "x",
    null,
    0
  ],
  [
    "root(x;3)H→⌫",
    "(x;3)",
    null,
    1
  ],
  [
    "root(x)H→⌫",
    "(x)",
    null,
    1
  ],
  [
    "sqrt(x)H→⌫",
    "(x)",
    null,
    1
  ],
  [
    "root((x-1);3)H→⌫",
    "((x-1);3)",
    null,
    1
  ],
  [
    "root(1/2;3)H→⌫",
    "(((1)/(2));3)",
    null,
    1
  ]
];
let count=0;
for(const [seq,expected,role,pos] of cases){
 const v=run(seq).view();assert.equal(v.text,expected,seq);assert.equal(v.spatial?.role??null,role,seq);assert.equal(v.caret,pos,seq);count++;
}
for(const t of ['root(x;3)','root((x-1);3)','root(1/2;3)','sqrt(x)']){
 const e=run(t+'H→'),before=e.view(),history=e.history.length;
 const list=[...C.walk(before.tree)].find(n=>n.kind==='argument_list');
 const ids=[...C.characters(list)].map(x=>x.id),after=step(e,'⌫');
 assert.ok(!after.complete,t);assert.ok(after.obligations.some(o=>o.kind==='function-name'),t);assert.equal(after.drafts.length,0,t);
 const detached=[...C.walk(after.tree)].find(n=>n.kind==='argument_list'&&n.meta.detached);
 assert.equal(detached.id,list.id);assert.deepEqual([...C.characters(detached)].map(x=>x.id),ids);
 assert.equal(e.history.length,history+1);
 assert.equal(e.dispatch({type:'UNDO'}).text,before.text);assert.equal(e.view().caret,before.caret);
 assert.equal(e.dispatch({type:'REDO'}).text,after.text);count++;
}
for(const t of ['root(x)','sqrt(x)','√x']){
 const e=run(t+'H'),before=e.view(),history=e.history.length;
 const up=step(e,'↑');assert.equal(up.spatial.role,'degree');assert.equal(up.spatial.defaultValue,2);
 assert.equal(up.text,before.text);assert.equal(e.history.length,history);
 assert.deepEqual(up.map.map(m=>m.id),before.map.map(m=>m.id));
 assert.equal(step(e,'↓').caret,0);count++;
}
const short=run('√xH↑'),id=short.view().map.find(m=>m.char==='x').id,before=short.view();
const promoted=step(short,'3');assert.ok(promoted.map.some(m=>m.id===id));assert.equal(short.dispatch({type:'UNDO'}).text,before.text);count++;
const p=run('√x↑2').view();assert.equal(p.tree.parts[0].kind,'binod');assert.equal(p.tree.parts[0].meta.operator,'^');assert.equal(p.tree.parts[0].parts[0].meta.symbol,'root');count++;
console.log('PASS: '+count+' radical address, system degree, name removal and shorthand scenarios');
