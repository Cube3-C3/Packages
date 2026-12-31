'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8'),json=p=>JSON.parse(read(p));
const html=read('Projection/index.html'),catalog=require('./formula-catalog.fixture.cjs');
const {usages}=require('./physical-registry.fixture.cjs').usage,applicability=json('Fis_data/applicability.contexts.json').records;
const laws=catalog.formulas.filter(l=>l.domain==='geometry');
assert.equal(laws.length,49);assert.equal(catalog.formula_count,172);
const ids=new Map(Object.entries(usages).flatMap(([qid,list])=>list.map(u=>[u.name_id,{qid,u}])));
assert.equal(ids.size,116);
assert.deepEqual(usages.Q008.filter(u=>u.symbol==='P').map(u=>u.name_id),['S202']);
assert.ok(!usages.Q008.some(u=>['a','b','c','p'].includes(u.symbol)));
const end='return Object.freeze({registryFrom,normalize,compile,parts,render,settle});';
const ML=new Function(html.slice(html.indexOf('const MatchinML ='),html.indexOf(end)+end.length)+'\n})();return MatchinML;')();
const registry=ML.registryFrom(json('math_data/block_registry.json'));
const core=new Function('URLSearchParams','location',read('Matchin/algebra.js')+'\n'+read('Dotchin/editor-core.js')+'\n'+read('Matchin/editor-core.js')+'\nreturn createMatchinEditorCore(()=>({}));')(URLSearchParams,{search:'',href:'https://matchin.test/'});
const bundle={physicalLaws:catalog.formulas,applicability};
const txt=n=>n.kind?n.parts.map(txt).join(''):n.char||'';
const children=n=>n.parts.filter(x=>x.kind);
const tokens=expr=>[...expr.replace(/sqrt|sin|cos/g,'').matchAll(/[a-zA-Zαπ](?:_\[[^\]]+\])?/gu)].map(m=>m[0]);
function evaluate(n,vals){
 const args=children(n);
 if(n.kind==='number')return Number(txt(n));
 if(n.kind==='variable')return vals[txt(n)];
 if(n.kind==='function')return Math[n.meta.symbol](evaluate(args.at(-1),vals));
 const v=args.map(x=>evaluate(x,vals)),op=n.meta.operator;
 if(n.kind==='binod'){
  if(op==='^')return v[0]**v[1];
  if(['*','×','·'].includes(op))return v.reduce((a,b)=>a*b,1);
  if(op==='/')return v.reduce((a,b)=>a/b);
  if(op==='+')return v.reduce((a,b)=>a+b,0);
  if(op==='−'||op==='-')return v.reduce((a,b)=>a-b);
  assert.fail('Unexpected operator '+op);
 }
 assert.equal(v.length,1,n.kind);return v[0];
}
function close(a,b,context){
 assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(b)),context+': '+a+' != '+b);
}
const parsed=new Map();let forms=0,checks=0,components=0;
for(const law of laws){
 assert.ok(applicability.some(r=>r.target.id===law.law_id),law.law_id);
 for(const form of [{id:'source',lines:[law.expression],components:law.components},...law.forms.variants]){
  const expr=form.lines[0],key=law.law_id+'/'+form.id;
  assert.ok(!expr.includes('*'),key+' must use implicit multiplication');
  assert.equal(form.lines.length,1,key);
  const c=form.components;
  assert.deepEqual(c.map(x=>x.symbol),tokens(expr),key);
  for(const x of c){const ref=ids.get(x.usage_id);assert.ok(ref&&ref.qid===x.ref_id,key+' '+x.symbol);if(ref.u.role!==x.role)assert.ok(x.context_name,key+' '+x.symbol);}
  const tree=ML.compile(expr,registry,{physics:true,symbolic:true}).tree;
  const [lhs,rhs]=children(tree);assert.equal(tree.kind,'relation',key);
  const match=core.physics.readPhysicalForm(law.law_id,form.id,bundle),symbols=[];
  function inspect(n){if(n.kind==='variable'){const [base,index]=n.children;symbols.push(base.value+(index?'_'+index.items.map(i=>i.value).join(','):''));}else n.children?.forEach(inspect);}
  match.trees.forEach(inspect);
  assert.deepEqual(symbols,c.map(x=>x.symbol.replace(/[\[\]]/g,'')),key);
  for(let sample=0;sample<3;sample++){
   const vals=Object.fromEntries([...new Set(tokens(expr))].map((s,i)=>[s,s==='π'?Math.PI:s==='p'?7+sample:s==='n'?5+sample:s==='α'?0.7+sample*0.2:s==='R'?6+sample:s==='r'?2+sample/2:1+(i%4)+sample/3]));
   const direct=s=>new Function('return '+s.replace(/ +/g,'*').replace(/sqrt|sin|cos|[a-zA-Zαπ](?:_\[[^\]]+\])?/gu,m=>['sqrt','sin','cos'].includes(m)?'Math.'+m:'('+vals[m]+')').replaceAll('−','-').replaceAll('^','**'))();
   const [a,b]=expr.split('=');close(evaluate(lhs,vals),direct(a),key);close(evaluate(rhs,vals),direct(b),key);checks++;
  }
  parsed.set(key,rhs);forms++;components+=c.length;
 }
}
assert.equal(forms,77);assert.equal(components,279);assert.equal(checks,231);
const examples=[
 ['P132/heron',{p:6,a:3,b:4,c:5},6],
 ['P132/circumradius',{a:3,b:4,c:5,R:2.5},6],
 ['P132/sine',{a:3,b:4,α:Math.PI/2},6],
 ['P136/side',{n:4,a:2,π:Math.PI},4],
 ['P138/source',{π:Math.PI,R:3},6*Math.PI],
 ['P141/source',{π:Math.PI,R:2,α:90},Math.PI],
 ['P146/source',{a:3},27],
 ['P151/right',{'P_[осн]':12,h:5,'S_[осн]':9},78],
 ['P158/source',{h:3,'S_[1]':16,'S_[2]':4},28],
 ['P161/source',{π:Math.PI,R:2,h:3},12*Math.PI],
 ['P164/source',{π:Math.PI,R:2,h:3},4*Math.PI],
 ['P167/source',{π:Math.PI,h:3,R:3,r:1},13*Math.PI],
 ['P169/source',{π:Math.PI,R:3},36*Math.PI]
];
for(const [key,vals,expected] of examples)close(evaluate(parsed.get(key),vals),expected,key);
console.log('PASS',laws.length,'geometry laws,',forms,'forms in Projection and Matchin,',checks,'numeric parser cases,',examples.length,'known-value examples');
