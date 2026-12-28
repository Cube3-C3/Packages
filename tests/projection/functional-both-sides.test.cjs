'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../..'),read=file=>fs.readFileSync(path.join(root,file),'utf8'),json=file=>JSON.parse(read(file));
const transformations=require('./law-registry.fixture.cjs').transformations,inference=require('./law-registry.fixture.cjs').inference;
const rules=transformations.rules.filter(r=>/^FBS\d{3}$/.test(r.legacy_id));
assert.equal(rules.length,64);
assert.equal(new Set(rules.map(r=>r.rule_id)).size,64);
assert.ok(rules.every(r=>r.mode==='manual_only'&&!/[±∓]/u.test(r.rewrite)));
const html=read('Matchin/build/Matchin.html');
const scripts=[...html.matchAll(/<script data-proof-runtime>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const prefix=scripts.slice(0,scripts.findIndex(s=>s.includes('const statementLaws ='))+1).join('\n');
const bundled=JSON.parse(html.match(/const bundledV484=(\{[^\n]*\});/)[1]);
const bundle={constraints:bundled.constraints,transformations_catalog:transformations,inference_catalog:inference};
const ids=rules.map(r=>r.rule_id);
const {compiled,baseline}=vm.runInNewContext(prefix+`
 const core=createMatchinEditorCore((data,source)=>reader.buildCatalogue(data,source));
 const algebra=createMatchinAlgebra({registry:core.registry,expand:core.expansion.expand,projectUnits:core.projectUnits});
 const syntax=createMatchinSyntax({algebra:options=>new algebra.Algebra(options),projectUnits:tree=>core.projectUnits(tree,core.registry.measurements),expandScalar:core.expansion.scalar});
 const reader=createMatchinRegistryReader(core,syntax);
 const prior=structuredClone(bundle);
 prior.transformations_catalog.rules=prior.transformations_catalog.rules.filter(r=>!ids.includes(r.rule_id));
 prior.transformations_catalog.rule_count=prior.transformations_catalog.rules.length;
 ({compiled:reader.buildCatalogue(bundle,{revision:'test'}),baseline:reader.buildCatalogue(prior,{revision:'test'})});
`,{console,structuredClone,setTimeout,clearTimeout,performance,URL,URLSearchParams,location:{search:'',href:'file:///Matchin.html'},bundle,ids});
assert.equal(compiled.compiledRuleIds.length,transformations.rule_count);
assert.deepEqual(JSON.parse(JSON.stringify(compiled.automatic)),JSON.parse(JSON.stringify(baseline.automatic)));
const newRules=compiled.transformations.rules.filter(r=>ids.includes(r.id));
assert.equal(newRules.length,64);
assert.equal(newRules.filter(r=>r.connection==='implication').length,2);
assert.equal(newRules.filter(r=>r.connection==='equivalence').length,62);
assert.ok(newRules.every(r=>r.kind==='statement'));
// Validate every actual source line against Projection's static block reader.
const ml=new Function(read('Projection/src/matchin.js')+';return MatchinML;')(),registry=ml.registryFrom(json('math_data/block_registry.json'));
for(const r of rules){
 for(const s of r.rewrite.split(/[⇔⇒]/u))assert.ok(ml.compile(s,registry,{symbolic:true}).tree,r.rule_id);
 if(r.conditions)assert.ok(ml.compile(r.conditions,registry,{symbolic:true}).tree,r.rule_id+' conditions');
}
const eq=(a,b)=>Math.abs(a-b)<1e-10*Math.max(1,Math.abs(a),Math.abs(b));
const ops={int:Number,add:(a,b)=>a+b,mul:(a,b)=>a*b,sub:(a,b)=>a-b,div:(a,b)=>a/b,
 pow:(a,b)=>a**b,root:(x,n)=>x<0&&n%2===1?-((-x)**(1/n)):x**(1/n),abs:Math.abs,log:(a,x)=>Math.log(x)/Math.log(a),
 eq,neq:(a,b)=>!eq(a,b),lt:(a,b)=>!eq(a,b)&&a<b,gt:(a,b)=>!eq(a,b)&&a>b,le:(a,b)=>eq(a,b)||a<b,ge:(a,b)=>eq(a,b)||a>b,
 and:(a,b)=>a&&b,positive_integer:n=>Number.isInteger(n)&&n>0};
function evalAST(n,e){
 if(typeof n==='string'){assert.ok(Object.hasOwn(e,n),n);return e[n];}
 const [op,...a]=n;assert.ok(Object.hasOwn(ops,op),op);
 if(op==='int')return Number(a[0]);
 const args=a.map(x=>evalAST(x,e));
 if(['eq','neq','lt','gt','le','ge'].includes(op))assert.ok(args.every(Number.isFinite),'Undefined side '+JSON.stringify(n));
 return ops[op](...args);
}
let probes=0,reverseCounterexamples=0;
for(const r of newRules){
 let count=0,hasTrue=false,hasFalse=false,reverse=false;
 for(const l of [-4,-2,-1,-.5,0,.5,1,2,4])for(const right of [-4,-2,-1,-.5,0,.5,1,2,4])
 for(const n of [1,2,3])for(const a of [-1,0,.25,.5,1,2,3]){
  const e={$l:l,$r:right,$n:n,$a:a};
  if(!r.guards.every(g=>evalAST(g,e)))continue;
  const before=evalAST(r.lhs,e),after=evalAST(r.rhs,e);
  hasTrue ||= before;hasFalse ||= !before;
  if(r.connection==='equivalence')assert.equal(after,before,r.id+' '+JSON.stringify(e));
  else{assert.ok(!before||after,r.id+' '+JSON.stringify(e));reverse ||= !before&&after;}
  count++;
 }
 assert.ok(count&&hasTrue,r.id+' nonvacuous');
 if(r.connection==='equivalence')assert.ok(hasFalse,r.id+' negative case');
 else{assert.ok(reverse,r.id+' reverse counterexample');reverseCounterexamples++;}
 probes+=count;
}
console.log('PASS 64 registered statement rules, '+probes+' conditioned numeric probes, '+reverseCounterexamples+' one-way counterexamples; existing automatic rules unchanged');
