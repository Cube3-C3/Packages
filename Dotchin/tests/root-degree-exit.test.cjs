'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const C=new Function('structuredClone',fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8')+';return dotchinCore')(structuredClone);
function run(seq){
 const e=new C.Editor({fractionShells:true});
 for(const c of seq){
  const v=e.dispatch(c==='→'?{type:'ROOT_DEGREE_EXIT'}:c==='↑'||c==='↓'?{type:'SPATIAL',direction:c==='↑'?'up':'down'}:{type:'INSERT',text:c});
  assert.ok(!v.rejection,seq+' '+v.rejection?.reason);
 }
 return e;
}
const cases=[
  [
    "root↑3→",
    "root(;3)",
    "argument",
    5
  ],
  [
    "root↑1/2→",
    "root(;((1)/(2)))",
    "argument",
    5
  ],
  [
    "root↑1/2)x)",
    "root(x;((1)/(2)))",
    undefined,
    17
  ],
  [
    "rootx↑↑1/2→+2",
    "root(x;((1)/(2)))+2",
    undefined,
    19
  ],
  [
    "rootx↑↑1/2)+2",
    "root(x;((1)/(2)))+2",
    undefined,
    19
  ],
  [
    "root↑→x",
    "root(x)",
    "argument",
    6
  ],
  [
    "rootx↑↑→",
    "root(x)",
    undefined,
    7
  ],
  [
    "root↑1/→",
    "root(;1/)",
    "degree",
    8
  ],
  [
    "root↑1/2→x)",
    "root(x;((1)/(2)))",
    undefined,
    17
  ]
];
for(const [seq,expected,role,pos] of cases){
 const v=run(seq).view();assert.equal(v.text,expected,seq);assert.equal(v.spatial?.role,role,seq);assert.equal(v.caret,pos,seq);
}
const e=run('rootx↑↑1/2'),before=e.view(),history=e.history.length;
const after=e.dispatch({type:'ROOT_DEGREE_EXIT'});
assert.equal(after.text,before.text);assert.deepEqual(after.map.map(m=>m.id),before.map.map(m=>m.id));assert.equal(e.history.length,history);assert.equal(after.caret,after.text.length);
console.log('PASS: '+(cases.length+1)+' root degree completion and fraction-fence ownership scenarios');
