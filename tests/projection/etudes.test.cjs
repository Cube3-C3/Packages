const test=require('node:test');
const assert=require('node:assert/strict');
const load=id=>import('../../Projection/scenes/'+id+'.mjs');

test('zone A uses actual scene and poster IDs; B and C only expose model observables',async()=>{
 const {studies,zones,hasEmbeddedPoster}=await load('studies');
 const {previewScene}=await load('preview');
 const {graphOptions}=await load('graphs');
 const {categories,scenario,impactBodyShape}=await load('model');
 const configurations=studies.map(r=>[r.sceneId,r.phenomenon,r.shape].join(':'));
 assert.equal(studies.length,9);assert.equal(new Set(studies.map(x=>x.key)).size,9);
 assert.deepEqual(configurations,[
  'ballistics:vacuum_only:sphere','ballistics:compare:sphere',
  'translational:straight:box','translational:circle:box','rotational:z:dumbbell',
  'impulse:elastic:sphere','impulse:transfer:sphere','impulse:inelastic:box','inertia:compare:cylinder'
 ]);
 for(const row of studies){
  assert.equal(row.id,[row.sceneId,row.phenomenon,row.shape].join('-'));
  assert(!categories.some(c=>c.id===row.id),'retired generic post IDs are not feed entries');
  if(row.sceneId==='impulse')assert.equal(row.shape,impactBodyShape(row.phenomenon));
 }
 assert.equal(studies.filter(hasEmbeddedPoster).length,4);
 assert.equal(new Set(studies.map(r=>r.raw.name[1])).size,9);
 for(const row of studies){
  if(hasEmbeddedPoster(row))assert(require('node:fs').existsSync(require.resolve('../../Projection/scenes/posters/'+row.sceneId+'.webp')));
  const scene=previewScene(row),options=graphOptions(scene);
  assert.equal(scenario(scene),row.phenomenon);assert.equal(scene.shape,row.shape);
  const groups=zones(row.sceneId,row.phenomenon,options,[]);
  assert.deepEqual(groups.flatMap(g=>g.functions.map(f=>f.functionId)).sort(),options.map(o=>o.id).sort());
  assert(groups.every(g=>g.functions.every(f=>f.mode===g.contextId&&!f.laws.length)));
 }
});

test('D fails closed for missing catalogue, incompatible form, units, profile, context or scenario',async()=>{
 const {links,zones}=await load('studies');
 const {selectScenes}=await load('handbook-adapter');
 const {graphOptions}=await load('graphs');
 const scene='ballistics',options=graphOptions({category:scene});
 const law={source:'formulas',visible:true,unitSystem:'SI',formIds:['gravity'],weight:1};
 const resolve=entry=>links(scene,id=>id==='P064'?entry:null);
 const rows=resolve(law);
 assert.deepEqual(rows.map(r=>[r.phenomenon,r.objects]),[['vacuum_only','1'],['compare','1']]);
 for(const entry of [null,{visible:false},{unitSystem:'CGS'},{formIds:[]},{formIds:['spring','missing']}]){
  assert.deepEqual(resolve(entry&&{...law,...entry}),[]);
 }
 assert.deepEqual(selectScenes({...law,id:'P064',formId:'spring'}),[]);
 const rank=items=>items.slice().sort((a,b)=>(b.weight||0)-(a.weight||0));
 const [group]=zones(scene,'vacuum_only',options,rows,rank);
 assert.equal(group.contextId,'energy');
 assert.equal(group.functions[0].functionId,'E');
 assert.equal(group.functions[0].laws[0].formId,'gravity');
 assert.deepEqual(zones(scene,'medium_only',options,rows).flatMap(g=>g.functions.flatMap(f=>f.laws)),[]);
 assert.deepEqual(zones(scene,'vacuum_only',[],rows),[]);
});


test('curated études preserve every registered law, form and graph association by model',async()=>{
 const {studies,studyCatalog}=await load('studies');
 const {createScene}=await load('model');
 const {graphOptions,contextOptions}=await load('graphs');
 const contexts=require('../../math_data/knowledge.contexts.json');
 const catalog=require('./formula-catalog.fixture.cjs');
 const registry=studyCatalog(contexts,catalog.formulas).bindings;
 const all=new Set(),covered=new Set();
 for(const [law,entries] of Object.entries(registry))for(const b of entries){
  for(const graph of b.graphIds)for(const form of b.forms){
   const key=[law,b.sceneId,graph,form].join(':');all.add(key);
   for(const row of studies){
    if(row.sceneId!==b.sceneId||row.phenomenon!==b.phenomenon||b.shape&&row.shape!==b.shape)continue;
    const scene=createScene(row.sceneId,row);
    if([...graphOptions(scene),...contextOptions(scene)].some(g=>g.id===graph))covered.add(key);
   }
  }
 }
 assert.deepEqual([...all].filter(k=>!covered.has(k)),[],'no registered formula/form/observable is lost from the feed');
 assert(all.size>40);
});
