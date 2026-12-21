'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const C=new Function('structuredClone',fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8')+';return dotchinCore')(structuredClone);
function run(t){const e=new C.Editor({fractionShells:true});for(const ch of t)e.dispatch({type:'INSERT',text:ch});return e;}
function remove(e,row){e.dispatch({type:'FOCUS',position:row.lanes.center.start});return e.dispatch({type:'DELETE',start:e.caret-1,end:e.caret,direction:'backward'});}
let count=0;
for(const [name,spec] of Object.entries(C.registry.functions)){
 const t=spec.arity===2&&!spec.defaults?name+'(2;8)':name+'(x)',e=run(t),row=e.spatialProfile().rows.find(r=>r.kind==='function'&&r.symbol===name&&r.list);
 assert.ok(row,t);const before=e.view(),list=[...C.walk(before.tree)].find(n=>n.kind==='argument_list'),ids=[...C.characters(list)].map(x=>x.id);
 const confirmed=before.confirmed,atomic=!!spec.defaults,short=name.slice(0,-1),a=remove(e,row),preserved=[...C.walk(a.tree)].find(n=>n.id===list.id);
 assert.ok(!a.rejection,t);assert.equal(a.text,(atomic?'':short)+t.slice(name.length),t);
 assert.ok(preserved,t);assert.deepEqual([...C.characters(preserved)].map(x=>x.id),ids,t);
 assert.equal(a.complete,!atomic&&Object.hasOwn(C.registry.functions,short),t);
 if(!a.complete){assert.deepEqual(a.confirmed,confirmed,t);assert.ok(a.obligations.some(o=>o.kind==='function-name'),t);}
 assert.equal(e.dispatch({type:'UNDO'}).text,t);assert.equal(e.dispatch({type:'REDO'}).text,a.text);
 if(atomic)e.dispatch({type:'FOCUS',position:0});
 const restored=e.dispatch({type:'INSERT',text:atomic?name:name.at(-1)});
 assert.equal(restored.text,t);assert.ok(restored.complete,t);
 assert.deepEqual([...C.characters([...C.walk(restored.tree)].find(n=>n.id===list.id))].map(x=>x.id),ids,t);count++;
}
for(const [input,expected,pos] of [["sin(x)","si(x)",2],["log(2;8)","lo(2;8)",2],["pow(2;8)","po(2;8)",2],["sin^2(x)","si^2(x)",2],["log^2(2;8)","lo^2(2;8)",2],["root(x;3)","(x;3)",1]]){
 const e=run(input),row=e.spatialProfile().rows.find(r=>r.kind==='function'&&r.list),v=remove(e,row);
 assert.equal(v.text,expected);assert.equal(v.caret,pos);assert.ok(!v.complete&&!v.rejection);count++;
}
for(const [expr,from,direction,to] of [["sin(x)",3,"right",4],["sin(x)",4,"left",3],["sin(x)",5,"right",6],["sin(x)",6,"left",5],["log(2;8)",3,"right",6],["log(2;8)",6,"left",3],["log(2;8)",7,"right",8],["log(2;8)",8,"left",7],["pow(2;8)",3,"right",4],["pow(2;8)",4,"left",3]]){
 const e=run(expr);e.dispatch({type:'FOCUS',position:from,exit:true});const v=e.dispatch({type:'ROOT_HORIZONTAL',direction});assert.equal(v.caret,to,expr+' '+direction);count++;
}
// The list remains owned by a waiting function, including after erasing
// a hidden name. Re-entry is character by character, preserving ownership.
for(const expr of ['root(x;3)','sqrt(x)','2+root(x;3)','rroot(x;3)']){
 const e=run(expr),row=e.spatialProfile().rows.find(r=>r.kind==='function'&&r.list),a=remove(e,row);
 const check=v=>{const owner=[...C.walk(v.tree)].find(n=>n.kind==='function'&&n.parts.some(p=>p.id===row.list));assert.ok(owner,expr);assert.ok(!v.complete,expr);};
 check(a);e.dispatch({type:'FOCUS',position:row.start});
 for(const ch of row.symbol.slice(0,-1)){check(e.dispatch({type:'INSERT',text:ch}));}
 const restored=e.dispatch({type:'INSERT',text:row.symbol.at(-1)});
 assert.equal(restored.text,expr);assert.ok(restored.complete,expr);count++;
}
const literal=run('(x;3)').view();assert.ok(![...C.walk(literal.tree)].some(n=>n.kind==='argument_list'&&n.meta.detached));
console.log('PASS: '+(count+1)+' function navigation, waiting name and reconstruction scenarios');
