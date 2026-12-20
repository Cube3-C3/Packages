const test=require('node:test');
const assert=require('node:assert/strict');
const load=id=>import('../../Projection/scenes/'+id+'.mjs');

test('zone A uses actual scene and poster IDs; B and C only expose model observables',async()=>{
 const {studies,zones,hasEmbeddedPoster}=await load('studies');
 const {previewScene}=await load('preview');
 const {graphOptions}=await load('graphs');
 assert.equal(new Set(studies.map(x=>x.key)).size,54);
 const {categories,bodies,scenario}=await load('model');
 const configurations=studies.map(r=>[r.sceneId,r.phenomenon,r.shape].join(':'));
 assert.equal(new Set(configurations).size,54);
 for(const c of categories)for(const ph of c.phenomena){
  const fixed=c.id==='impulse'||c.id==='inertia'&&ph.id==='compare';
  const actual=studies.filter(r=>r.sceneId===c.id&&r.phenomenon===ph.id);
  assert.equal(actual.length,fixed?1:bodies(c.id).length);
  if(!fixed)for(const form of bodies(c.id))assert(actual.some(r=>r.shape===form.id));
 }
 assert.equal(studies.filter(hasEmbeddedPoster).length,5);
 assert.equal(new Set(studies.map(r=>r.raw.name[1])).size,54);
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
