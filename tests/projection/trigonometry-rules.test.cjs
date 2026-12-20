'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const readJson = file => JSON.parse(read(file));

const transformations = readJson('math_data/transformations.catalog.json');
const contexts = readJson('math_data/knowledge.contexts.json');
const post = contexts.posts.find(p => p.id === 'trigonometric-operations');
const ids = Array.from({length:26}, (_, index) => 'T' + String(index + 6).padStart(3, '0'));
const registered = transformations.rules.filter(r => ids.includes(r.rule_id));

assert.deepEqual(post.groups.map(g => g.rules.length), [6,3,2,4,3,8]);
assert.deepEqual(post.groups.flatMap(g => g.rules.map(r => r.id)), ids);
assert.deepEqual(registered.map(r => r.rule_id), ids);
assert.ok(registered.every(r => r.mode === 'manual_only' && !/[±∓]/u.test(r.rewrite)));
assert.ok(post.groups.every(g => g.rules.every(r => r.source === 'transformations' && r.min_grade === 10)));

// Use the actual Fields compiler from the standalone Matchin build, with its
// bundled domain predicates (not a second formula parser).
const html = read('Matchin/build/Matchin.html');
const scripts = [...html.matchAll(/<script data-proof-runtime>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const prefix = scripts.slice(0, scripts.findIndex(s => s.includes('const statementLaws =')) + 1).join('\n');
const bundled = JSON.parse(html.match(/const bundledV484=(\{[^\n]*\});/)[1]);
const bundle = {constraints:bundled.constraints, transformations_catalog:transformations,
  inference_catalog:readJson('math_data/inference.catalog.json')};
const context = {console, structuredClone, setTimeout, clearTimeout, performance, URL, URLSearchParams,
  location:{search:'',href:'file:///Matchin.html'}, bundle, ids};
const {result, baseline} = vm.runInNewContext(prefix + `
  const core = createMatchinEditorCore((data,source) => reader.buildCatalogue(data,source));
  const algebra = createMatchinAlgebra({registry:core.registry,expand:core.expansion.expand,projectUnits:core.projectUnits});
  const syntax = createMatchinSyntax({algebra:options=>new algebra.Algebra(options),
    projectUnits:tree=>core.projectUnits(tree,core.registry.measurements),expandScalar:core.expansion.scalar});
  const reader = createMatchinRegistryReader(core,syntax);
  const old = structuredClone(bundle);
  old.transformations_catalog.rules = old.transformations_catalog.rules.filter(r=>!ids.includes(r.rule_id));
  old.transformations_catalog.rule_count = old.transformations_catalog.rules.length;
  ({result:reader.buildCatalogue(bundle,{revision:'test'}),
    baseline:reader.buildCatalogue(old,{revision:'test'})});
`, context);

assert.equal(result.compiledRuleIds.length, transformations.rule_count);
assert.deepEqual(JSON.parse(JSON.stringify(result.automatic)), JSON.parse(JSON.stringify(baseline.automatic)));
const rules = result.manual.filter(r => ids.includes(r.id));
assert.deepEqual(Array.from(rules, r => r.id), ids);

// Numerically probe the compiled AST, including exact PI spelling, signs
// and denominator guards. Probes are not symbolic proofs.
const ops = {
  add:(a,b)=>a+b, sub:(a,b)=>a-b, mul:(a,b)=>a*b, div:(a,b)=>a/b,
  pow:(a,b)=>a**b, neg:a=>-a, sin:Math.sin, cos:Math.cos, tan:Math.tan,
  and:(a,b)=>a&&b, real:Number.isFinite, neq:(a,b)=>Math.abs(a-b)>1e-10
};
function evaluate(n, env) {
  if(typeof n==='string') { assert.ok(Object.hasOwn(env,n),n); return env[n]; }
  const [op,...a]=n;
  if(op==='int')return Number(a[0]);
  if(op==='rat')return Number(a[0])/Number(a[1]);
  if(op==='atom') { assert.deepEqual(JSON.parse(a[0]), ['var','π',[]]); return Math.PI; }
  assert.ok(Object.hasOwn(ops,op),op);
  return ops[op](...a.map(v=>evaluate(v,env)));
}
const samples = [-2.7,-1.2,-0.41,0,0.27,0.93,2.1,3.8];
let probes=0;
for(const rule of rules) {
  let checked=0;
  for(const a of samples)for(const b of samples){
    const env={$a:a,$b:b,$x:a};
    if(!rule.guards.every(g=>evaluate(g,env)))continue;
    const lhs=evaluate(rule.lhs,env),rhs=evaluate(rule.rhs,env);
    assert.ok(Number.isFinite(lhs)&&Number.isFinite(rhs),rule.id);
    assert.ok(Math.abs(lhs-rhs)<=1e-9*Math.max(1,Math.abs(lhs),Math.abs(rhs)),rule.id);
    checked++;
  }
  assert.ok(checked>0,rule.id); probes+=checked;
}
for(const [id,envs] of [
  ['T010',[{$a:Math.PI/2,$b:0.2},{$a:0.2,$b:Math.PI/2},{$a:Math.PI/4,$b:Math.PI/4}]],
  ['T011',[{$a:Math.PI/2,$b:0.2},{$a:0.2,$b:Math.PI/2},{$a:Math.PI/4,$b:-Math.PI/4}]],
  ['T014',[{$x:Math.PI/2},{$x:Math.PI/4}]]
]){
  const rule=rules.find(r=>r.id===id);
  for(const env of envs)assert.ok(!rule.guards.every(g=>evaluate(g,env)),id);
}
console.log(`26 standalone compiled identities, ${probes} finite probes, 8 singular tangent scenarios, unchanged automatic rules`);
