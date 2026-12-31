'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const readJson = file => JSON.parse(read(file));

const transformations = require('./law-registry.fixture.cjs').transformations;
const contexts = readJson('math_data/knowledge.contexts.json');
const post = contexts.posts.find(p => p.id === 'trigonometric-operations');
const ids = transformations.rules.filter(r=>/^T\d{3}$/.test(r.legacy_id)&&Number(r.legacy_id.slice(1))>=6).map(r=>r.rule_id);
const registered = transformations.rules.filter(r => ids.includes(r.rule_id));

assert.deepEqual(post.groups.map(g => g.rules.length), [6,3,2,4,3,8]);
assert.deepEqual(post.groups.flatMap(g => g.rules.map(r => r.id)), ids);
assert.deepEqual(registered.map(r => r.rule_id), ids);
assert.ok(registered.every(r => r.mode === 'manual_only' && !/[±∓]/u.test(r.rewrite)));
assert.ok(post.groups.every(g => g.rules.every(r => r.source === 'transformations' && r.min_grade === 10)));

// The expanded spellings are independent reference fixtures for the 31 rules.
const explicitTrigonometry = {
  "T039": ["sin(−x) ⇔ −sin(x)", "x ∈ R"],
  "T040": ["cos(−x) ⇔ cos(x)", "x ∈ R"],
  "T041": ["tan(x) ⇔ sin(x) / cos(x)", "cos(x) ≠ 0"],
  "T042": ["cot(x) ⇔ cos(x) / sin(x)", "sin(x) ≠ 0"],
  "T043": ["sin(x) ^ 2 + cos(x) ^ 2 ⇔ 1", "x ∈ R"],
  "T044": ["sin(a + b) ⇔ sin(a) * cos(b) + cos(a) * sin(b)", "a ∈ R ∧ b ∈ R"],
  "T045": ["sin(a − b) ⇔ sin(a) * cos(b) − cos(a) * sin(b)", "a ∈ R ∧ b ∈ R"],
  "T046": ["cos(a + b) ⇔ cos(a) * cos(b) − sin(a) * sin(b)", "a ∈ R ∧ b ∈ R"],
  "T047": ["cos(a − b) ⇔ cos(a) * cos(b) + sin(a) * sin(b)", "a ∈ R ∧ b ∈ R"],
  "T048": ["tan(a + b) ⇔ (tan(a) + tan(b)) / (1 − tan(a) * tan(b))", "a ∈ R ∧ b ∈ R ∧ cos(a) ≠ 0 ∧ cos(b) ≠ 0 ∧ cos(a + b) ≠ 0"],
  "T049": ["tan(a − b) ⇔ (tan(a) − tan(b)) / (1 + tan(a) * tan(b))", "a ∈ R ∧ b ∈ R ∧ cos(a) ≠ 0 ∧ cos(b) ≠ 0 ∧ cos(a − b) ≠ 0"],
  "T050": ["sin(2 * x) ⇔ 2 * sin(x) * cos(x)", "x ∈ R"],
  "T051": ["cos(2 * x) ⇔ cos(x) ^ 2 − sin(x) ^ 2", "x ∈ R"],
  "T052": ["tan(2 * x) ⇔ 2 * tan(x) / (1 − tan(x) ^ 2)", "x ∈ R ∧ cos(x) ≠ 0 ∧ cos(2 * x) ≠ 0"],
  "T053": ["sin(x) ^ 2 ⇔ (1 − cos(2 * x)) / 2", "x ∈ R"],
  "T054": ["cos(x) ^ 2 ⇔ (1 + cos(2 * x)) / 2", "x ∈ R"],
  "T055": ["sin(a) + sin(b) ⇔ 2 * sin((a + b) / 2) * cos((a − b) / 2)", "a ∈ R ∧ b ∈ R"],
  "T056": ["sin(a) − sin(b) ⇔ 2 * cos((a + b) / 2) * sin((a − b) / 2)", "a ∈ R ∧ b ∈ R"],
  "T057": ["cos(a) + cos(b) ⇔ 2 * cos((a + b) / 2) * cos((a − b) / 2)", "a ∈ R ∧ b ∈ R"],
  "T058": ["cos(a) − cos(b) ⇔ −2 * sin((a + b) / 2) * sin((a − b) / 2)", "a ∈ R ∧ b ∈ R"],
  "T059": ["sin(a) * sin(b) ⇔ (cos(a − b) − cos(a + b)) / 2", "a ∈ R ∧ b ∈ R"],
  "T060": ["cos(a) * cos(b) ⇔ (cos(a − b) + cos(a + b)) / 2", "a ∈ R ∧ b ∈ R"],
  "T061": ["sin(a) * cos(b) ⇔ (sin(a + b) + sin(a − b)) / 2", "a ∈ R ∧ b ∈ R"],
  "T062": ["sin(π / 2 + x) ⇔ cos(x)", "x ∈ R"],
  "T063": ["sin(π / 2 − x) ⇔ cos(x)", "x ∈ R"],
  "T064": ["cos(π / 2 + x) ⇔ −sin(x)", "x ∈ R"],
  "T065": ["cos(π / 2 − x) ⇔ sin(x)", "x ∈ R"],
  "T066": ["sin(π + x) ⇔ −sin(x)", "x ∈ R"],
  "T067": ["sin(π − x) ⇔ sin(x)", "x ∈ R"],
  "T068": ["cos(π + x) ⇔ −cos(x)", "x ∈ R"],
  "T069": ["cos(π − x) ⇔ −cos(x)", "x ∈ R"]
};

// Use the actual Fields compiler from the standalone Matchin build, with its
// bundled domain predicates (not a second formula parser).
const html = read('Matchin/build/Matchin.html');
const scripts = [...html.matchAll(/<script data-proof-runtime>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const prefix = scripts.slice(0, scripts.findIndex(s => s.includes('const statementLaws =')) + 1).join('\n');
const bundled = JSON.parse(html.match(/const bundledV484=(\{[^\n]*\});/)[1]);
const bundle = {constraints:bundled.constraints, transformations_catalog:transformations,
  inference_catalog:require('./law-registry.fixture.cjs').inference};
const context = {console, structuredClone, setTimeout, clearTimeout, performance, URL, URLSearchParams,
  location:{search:'',href:'file:///Matchin.html'}, bundle, ids, explicitTrigonometry};
const {result, baseline, expanded, readTree, fieldTree} = vm.runInNewContext(prefix + `
  const core = createMatchinEditorCore((data,source) => reader.buildCatalogue(data,source));
  const algebra = createMatchinAlgebra({registry:core.registry,expand:core.expansion.expand,projectUnits:core.projectUnits});
  const syntax = createMatchinSyntax({algebra:options=>new algebra.Algebra(options),
    projectUnits:tree=>core.projectUnits(tree,core.registry.measurements),expandScalar:core.expansion.scalar});
  const reader = createMatchinRegistryReader(core,syntax);
  const old = structuredClone(bundle);
  old.transformations_catalog.rules = old.transformations_catalog.rules.filter(r=>!ids.includes(r.rule_id));
  old.transformations_catalog.rule_count = old.transformations_catalog.rules.length;
  const explicit = structuredClone(bundle);
  for(const row of explicit.transformations_catalog.rules)
    if(explicitTrigonometry[row.rule_id]) [row.rewrite,row.conditions]=explicitTrigonometry[row.rule_id];
  ({result:reader.buildCatalogue(bundle,{revision:'test'}),
    baseline:reader.buildCatalogue(old,{revision:'test'}),
    expanded:reader.buildCatalogue(explicit,{revision:'test'}),
    readTree:text=>syntax.toAST(reader.read(text)),
    fieldTree:text=>{
      const e=new core.fields.FieldsEditor({cache:false});
      try{
        const v=e.dispatch({type:'INSERT',text:text.replace(/\\s+/gu,''),origin:'PASTE'});
        if(!v.complete||v.pending||v.rejection||v.drafts.length||v.rollback) throw Error(text);
        return syntax.toAST(v.expressionTree);
      }finally{e.dispose();}
    }
  });
`, context);

assert.equal(result.compiledRuleIds.length, transformations.rule_count);
assert.deepEqual(JSON.parse(JSON.stringify(result.automatic)), JSON.parse(JSON.stringify(baseline.automatic)));
const rules = result.manual.filter(r => ids.includes(r.id));
assert.deepEqual(Array.from(rules, r => r.id), ids);

// Compact and explicit spellings must have identical compiled sides,
// predicates, execution modes and rule identities, not just numeric results.
const semantic = ({catalog_rewrite,catalog_conditions,...rule}) => JSON.parse(JSON.stringify(rule));
assert.deepEqual(Array.from(result.transformations.rules,semantic),Array.from(expanded.transformations.rules,semantic));
assert.deepEqual(Array.from(result.inference.rules,semantic),Array.from(expanded.inference.rules,semantic));
const MatchinML=new Function(read('Projection/src/matchin.js')+'\nreturn MatchinML;')();
const registry=MatchinML.registryFrom(readJson('math_data/block_registry.json'));
function projectionSignature(n){
  const children=n.parts.filter(p=>p.kind);
  if(n.kind==='expression'&&children.length===1)return projectionSignature(children[0]);
  if(n.kind==='binod')return children.map(projectionSignature).slice(1).reduce((a,b)=>['binod',n.meta.operator,a,b],projectionSignature(children[0]));
  const tokens=n.parts.filter(p=>p.char&&!['open','close'].includes(p.role)).map(p=>p.char);
  return [n.kind,n.meta.operator||n.meta.symbol||'',...tokens,...children.map(projectionSignature)];
}
const proj = s => projectionSignature(MatchinML.compile(s,registry,{symbolic:true}).tree);
for(const [id,[rewrite,conditions]] of Object.entries(explicitTrigonometry)){
  const current=transformations.rules.find(row=>row.rule_id===id);
  assert.notEqual(current.rewrite,rewrite,'Compact spelling '+id);
  const oldParts=[...rewrite.split(' ⇔ '),conditions],newParts=[...current.rewrite.split(' ⇔ '),current.conditions];
  for(let i=0;i<oldParts.length;i++){
    const expected=JSON.stringify(readTree(oldParts[i]));
    assert.equal(JSON.stringify(fieldTree(newParts[i])),expected,id+' Fields');
    assert.deepEqual(proj(newParts[i]),proj(oldParts[i]),id+' Projection');
  }
}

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
  ['T048',[{$a:Math.PI/2,$b:0.2},{$a:0.2,$b:Math.PI/2},{$a:Math.PI/4,$b:Math.PI/4}]],
  ['T049',[{$a:Math.PI/2,$b:0.2},{$a:0.2,$b:Math.PI/2},{$a:Math.PI/4,$b:-Math.PI/4}]],
  ['T052',[{$x:Math.PI/2},{$x:Math.PI/4}]]
]){
  const rule=rules.find(r=>r.id===id);
  for(const env of envs)assert.ok(!rule.guards.every(g=>evaluate(g,env)),id);
}
console.log(`31 compact/explicit AST pairs in Mathin and Projection; 26 standalone compiled identities, ${probes} finite probes, 8 singular tangent scenarios, unchanged automatic rules`);
