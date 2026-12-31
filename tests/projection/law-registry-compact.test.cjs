'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {test}=require('node:test');
const root=path.resolve(__dirname,'../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const baseline='51d3de37e8f35bf6e6ae67e724b36a6f7e5de7c8';
const before=p=>JSON.parse(require('node:child_process').execFileSync('git',['show',baseline+':'+p],{cwd:root,maxBuffer:4*1024*1024}));
const {formulas,transformations,inference,raw,policy,domains,usage,quants}=require('./law-registry.fixture.cjs');
const {expandLawFormulas,expandMathLaws}=require('../../shared/law_registry.cjs');
const {hydrateFormulaCatalog}=require('../../shared/formula_catalog.cjs');
const ids=policy.law_registry.formulas.legacy_ids;
const rename=x=>Array.isArray(x)?x.map(rename):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,rename(v)])):typeof x==='string'?(ids[x]??(/^G\d{3}\//.test(x)?ids[x.split('/')[0]]+x.slice(4):x)):x;
test('all 172 formula identities and 403 contextual forms round-trip exactly from dev baseline',()=>{
 const old=hydrateFormulaCatalog(before('Fis_data/physi_formulas.catalog.json'),usage);
 assert.deepEqual(hydrateFormulaCatalog(formulas,usage).formulas,rename(old.formulas));
 assert.equal(Object.keys(raw.laws).length,172);
 assert.ok(Object.keys(raw.laws).every((id,i)=>id==='P'+String(i+1).padStart(3,'0')));
 const all=Object.values(raw.laws).flatMap(r=>[r,...Object.values(r.forms?.variants||{})]);
 assert.equal(all.length,403);assert.equal(all.filter(r=>r.symbols).length,4);
 assert.equal(all.reduce((n,r)=>n+Object.keys(r.bindings||{}).length,0),672);
 assert.ok(all.every(r=>!('components'in r)));
});
test('all law IDs, rule direction, guards, source order, parameter binding and AC strategies match baseline compiler',()=>{
 const oldT=before('math_data/transformations.catalog.json'),oldE=before('math_data/inference.catalog.json');
 for(const [old,current,prefix] of [[oldT,transformations,'T'],[oldE,inference,'E']]){
  assert.equal(old.rules.length,current.rules.length);
  for(const [i,row] of current.rules.entries()){
   assert.equal(row.rule_id,prefix+String(i+1).padStart(3,'0'));
   const base=old.rules[i],{parameters,...expected}=base;
   const {legacy_id,...actual}=row;
   assert.equal(legacy_id,base.rule_id);
   expected.rule_id=row.rule_id;
   if(expected.presentation_alias_of)expected.presentation_alias_of=current.rules.find(r=>r.legacy_id===expected.presentation_alias_of).rule_id;
   assert.deepEqual(actual,expected);
  }
 }
 const html=read('Matchin/build/Matchin.html');
 const scripts=[...html.matchAll(/<script data-proof-runtime>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
 const prefix=scripts.slice(0,scripts.findIndex(s=>s.includes('const statementLaws ='))+1).join('\n');
 const bundled=JSON.parse(html.match(/const bundledV484=(\{[^\n]*\});/)[1]);
 const bundles=[{constraints:bundled.constraints,transformations_catalog:oldT,inference_catalog:oldE},{constraints:bundled.constraints,transformations_catalog:transformations,inference_catalog:inference}];
 const results=vm.runInNewContext(prefix+`
 const core=createMatchinEditorCore((data,source)=>reader.buildCatalogue(data,source));
 const algebra=createMatchinAlgebra({registry:core.registry,expand:core.expansion.expand,projectUnits:core.projectUnits});
 const syntax=createMatchinSyntax({algebra:options=>new algebra.Algebra(options),projectUnits:tree=>core.projectUnits(tree,core.registry.measurements),expandScalar:core.expansion.scalar});
 const reader=createMatchinRegistryReader(core,syntax);
 bundles.map(bundle=>reader.buildCatalogue(bundle,{revision:'test'}))
 `,{bundles,console,structuredClone,setTimeout,clearTimeout,performance,URL,URLSearchParams,location:{search:'',href:'file:///Matchin.html'}});
 const [prior,current]=JSON.parse(JSON.stringify(results));
 const compare=(a,b)=>{assert.equal(a.length,b.length);for(const [i,r] of b.entries()){const {id,legacy_id,source,...actual}=r,{id:oldId,source:oldSource,...expected}=a[i];assert.equal(legacy_id,oldId);assert.deepEqual(actual,expected,oldId);}};
 compare(prior.transformations.rules,current.transformations.rules);
 compare(prior.inference.rules,current.inference.rules);
 compare(prior.automatic,current.automatic);compare(prior.manual,current.manual);
 assert.equal(current.automatic.length,54);assert.equal(current.inference.rules.length,61);
 assert.deepEqual(current.operatorLaws,prior.operatorLaws);
 assert.deepEqual(current.patternMatching,prior.patternMatching);
});
test('new source data is consumed by both mirrors; unknown binding fails closed',()=>{
 const source=read('shared/law_registry.cjs').split('module.exports=')[0].replace(/^'use strict';\n/,'').trim();
 for(const file of ['Projection/index.html','Matchin/editor-core.js','Matchin/build/Matchin.html']){
  const text=read(file),a=text.indexOf('// BEGIN LAW REGISTRY CODEC'),b=text.indexOf('// END LAW REGISTRY CODEC',a);
  assert.ok(a>=0&&b>a,file);
  const mirror=text.slice(text.indexOf('\n',a)+1,b).split('\n').map(l=>l.startsWith('  ')?l.slice(2):l).join('\n').trim();
  assert.equal(mirror,source,file);
 }
 const bad=structuredClone(raw);bad.laws.P001.bindings[1].usage='missing';assert.throws(()=>expandLawFormulas(bad,usage,domains,quants,policy),/Unresolved formula binding/);
 const broken=structuredClone(require('../../math_data/transforms.json'));broken.laws.T001.rule='x + 0';assert.throws(()=>expandMathLaws(broken,policy,'transforms'),/Invalid transition/);
 const task=require('../../Matchin/tasks.catalog.json'),valid=new Set([...transformations.rules,...inference.rules].map(r=>r.rule_id));
 // V001 belongs to the independent structural statement registry.
 valid.add('V001');
 for(const t of task.tasks)for(const id of t.related_rules||[])assert.ok(valid.has(id),t.id+'/'+id);
});
test('favorite ID collisions are migrated once, without rewriting legacy branch favorites',()=>{
 const storage=new Map([['projection-feed-favorites-v1',JSON.stringify(['transformations:T005','transformations:E002','inference:EQ001','formulas:G001','formulas:P001'])]]);
 const api=new Function('localStorage','policy',read('Projection/src/state.js')+`
 const circuitKey='collection:circuits',knowledgePosts=()=>[],bothSidesCase=()=>null;
 return {use(p){snapshot={data:{contentPolicy:p}};migrateFavorites([]);return [...favs];}};
 `)({getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},policy);
 const expected=['transformations:'+transformations.rules.find(r=>r.legacy_id==='T005').rule_id,'transformations:'+transformations.rules.find(r=>r.legacy_id==='E002').rule_id,'inference:E001','formulas:P124','formulas:P001'];
 assert.deepEqual(api.use(policy),expected);
 assert.deepEqual(api.use(policy),expected);
 assert.deepEqual(api.use({}),['transformations:T005','transformations:E002','inference:EQ001','formulas:G001','formulas:P001']);
 assert.deepEqual(api.use(policy),expected);
});
