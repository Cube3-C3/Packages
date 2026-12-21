'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const C=new Function('structuredClone',fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8')+';return dotchinCore')(structuredClone);
function run(t,pos,seq){const e=new C.Editor({fractionShells:true});for(const ch of t)e.dispatch({type:'INSERT',text:ch});e.dispatch({type:'FOCUS',position:pos,exit:true});
 const ids=e.view().map.map(m=>m.id),h=e.history.length;
 for(const ch of seq){const v=e.dispatch(ch==='↑'||ch==='↓'?{type:'SPATIAL',direction:ch==='↑'?'up':'down'}:ch==='→'?{type:'ROOT_HORIZONTAL',direction:'right'}:{type:'INSERT',text:ch});assert.ok(!v.rejection,t+' '+seq);}
 if(!/[^↑↓→]/u.test(seq)){assert.deepEqual(e.view().map.map(m=>m.id),ids);assert.equal(e.history.length,h);}
 return e.view();}
let count=0;
for(const [name,spec] of Object.entries(C.registry.functions)){
 if(spec.lanes?.upper!=null)continue;
 const args=spec.arity===2?'2;x':'x',t=name+'('+args+')',end=t.length-1;
 for(const [seq,expected,role,component] of [
 ['↑2',name+'('+args+'^2)','exponent','variable'],
 ['↑↑2',name+'^2('+args+')','exponent',name],
 ['↑2↑3↓↓↓',name+'('+args+'^2^3)','argument',name],
 ['↑↓',t,'argument',name],
 ['↑↑2↓',name+'^2('+args+')','argument',name]]){
  const v=run(t,end,seq);assert.equal(v.text,expected,t+' '+seq);assert.equal(v.spatial?.role,role,t+' '+seq);assert.equal(v.spatial?.component,component,t+' '+seq);count++;
 }
 for(const pos of [0,t.length]){const v=run(t,pos,'↑2↓');assert.equal(v.text,name+'^2('+args+')');assert.equal(v.caret,pos===0?0:v.text.length);count++;}
}
for(const [t,pos,seq,expected,at,role] of [
 ['sin(x+y)',5,'↑↑2↓','sin^2(x+y)',7,'argument'],
 ['sin(x+y)',5,'↑2↓','sin(x^2+y)',7,'argument'],
 ['log(2;8)',5,'↑↑2↓','log^2(2;8)',7,'base'],
 ['log(2;8)',7,'↑↑2↓','log^2(2;8)',9,'argument'],
 ['pow(2;8)',5,'↑↑3↓','pow^3(2;8)',7,'argument'],
 ['sin(x)',6,'↑2→','sin^2(x)',8,null],
 ['sin',3,'↑2→','sin^2',5,'argument'],
 ['log',3,'↑2→','log^2',5,'base'],
 ['sin(x)',0,'↑2↑3↓↓↓','sin^2^3(x)',0,null]
]){const v=run(t,pos,seq);assert.equal(v.text,expected,t+' '+seq);assert.equal(v.caret,at,t+' '+seq);assert.equal(v.spatial?.role??null,role,t+' '+seq);count++;}
console.log('PASS: '+count+' shared function vertical routes and reverse contacts');
