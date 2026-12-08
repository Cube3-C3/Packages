'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const C=new Function('structuredClone',fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8')+';return dotchinCore')(structuredClone);
const ui=fs.readFileSync(path.join(__dirname,'../interface.js'),'utf8');
const fold=new Function('isNode',ui.slice(ui.indexOf('function authoredMixedJoin('),ui.indexOf('  const states=new Map(',ui.indexOf('function authoredMixedJoin(')))+';return authoredMixedJoin')(p=>!!p?.kind);
function run(t){const e=new C.Editor({fractionShells:true});for(const ch of t)e.dispatch({type:'INSERT',text:ch});return e;}
function folded(v){const complete=new Set(v.states.blocks.filter(b=>b.state==='chill').map(b=>b.id));return [...C.walk(v.tree)].map(n=>fold(n,b=>complete.has(b.id))).filter(Boolean);}
const fixtures=[["(a+b/c)",1],["a+b/c",0],["(1+2/3)",1],["(a+b/c+d)",0],["(a-b/c)",0],["(a+(b/c))",0],["(a+b/c)^2",1],["(a+b/c)(d)",1],["(a+b/c/d)",1],["(a+b/c+d/e)",0],["(a+b)/(c+d)",0],["(a+b/)",0],["(a+b/c",0],["(a+b/c)+(d+e/f)",2],["(a+b/c)+",1],["(a+b÷c)",1]];
for(const [t,n] of fixtures){const e=run(t),v=e.view(),before=JSON.stringify(v.tree),ids=v.map.map(m=>m.id),h=e.history.length;
 const joins=folded(v);assert.equal(joins.length,n,t);assert.ok(joins.every(j=>j.char==='+'&&j.role==='operator'),t);
 assert.equal(JSON.stringify(e.view().tree),before);assert.deepEqual(e.view().map.map(m=>m.id),ids);assert.equal(e.history.length,h);
}
const e=run('(a+b/c)'),v=e.view(),plus=v.map.find(m=>m.char==='+');
e.dispatch({type:'FOCUS',position:plus.end,exit:true});
const changed=e.dispatch({type:'REPLACE',start:plus.start,end:plus.end,text:'-',origin:'USER'});
assert.ok(!changed.rejection);assert.equal(folded(changed).length,0);
assert.equal(folded(e.dispatch({type:'UNDO'})).length,1);assert.equal(folded(e.dispatch({type:'REDO'})).length,0);
console.log('PASS: '+(fixtures.length+1)+' authored additive fraction folding and reversible projection scenarios');
