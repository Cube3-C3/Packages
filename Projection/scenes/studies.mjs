import {createScene,scenario} from './model.mjs';
import {graphOptions,contextOptions} from './graphs.mjs';
export {bindings,selectScenes} from './handbook-adapter.mjs';
import {data} from './scene-data.mjs';
import {bindings,selectScenes} from './handbook-adapter.mjs';

export const schemaVersion=2;
function study({id,sceneId=id,name,domains,phenomenon,shape,min_grade,description,feed_priority}){
 const model=createScene(sceneId,{phenomenon,shape});
 phenomenon=scenario(model);shape=model.shape;
 if(!id||!Array.isArray(name)||!name.length||!Array.isArray(domains))
  throw Error('Invalid study: '+id);
 return {source:'etudes',key:'etudes:'+id,id,level:'etude',subject:'physics',
  raw:{name,domains,min_grade,description,feed_priority},sceneId,phenomenon,shape};
}
// A curated set, not a Cartesian product of view/shape options. Each item
// owns a distinct educational context; the underlying model IDs stay stable.
const selected=[
 ['ballistics','vacuum_only','sphere','Ballistics in vacuum','Баллистика в вакууме'],
 ['ballistics','compare','sphere','Ballistics in air and vacuum','Баллистика в среде и вакууме'],
 ['translational','straight','box','Straight-line translation','Прямолинейное поступательное движение'],
 ['translational','circle','box','Circular translation','Поступательное движение по окружности'],
 ['rotational','z','dumbbell','Rotation about the Z axis','Вращение вокруг оси Z'],
 ['impulse','elastic','sphere','Elastic collision','Упругий удар'],
 ['impulse','transfer','sphere','Momentum transfer','Передача импульса'],
 ['impulse','inelastic','box','Inelastic collision','Неупругий удар'],
 ['inertia','compare','cylinder','Moment of inertia: solid and hollow cylinders','Момент инерции: сплошной и полый цилиндры']
];
export const studies=selected.map(([sceneId,phenomenon,shape,en,ru])=>{
 const category=data.categories.find(c=>c.id===sceneId);
 return study({...category.study,id:[sceneId,phenomenon,shape].join('-'),sceneId,phenomenon,shape,name:[en,ru]});
});
// Poster assets are tied to the original model configurations, not to the
// retired generic post IDs. Other configurations get exact lazy stills.
const embeddedPosters=new Map(data.categories.map(c=>{
 const model=createScene(c.id,c.study);return [c.id,{phenomenon:scenario(model),shape:model.shape}];
}));
export function hasEmbeddedPoster(row){
 const base=embeddedPosters.get(row.sceneId);
 return !!base&&base.phenomenon===row.phenomenon&&base.shape===row.shape;
}

// Build a new registry per snapshot. Never mutate the embedded defaults on refresh.
export function studyCatalog(contexts,laws){
 const all=studies.concat((contexts.studies||[]).map(study));
 const ids=all.map(s=>s.id).concat(contexts.posts.filter(p=>p.scene?.triangles||p.scene?.kind==='diagram'||p.scene?.kind==='angle_pairs'||p.static_series).map(p=>p.id));
 const known=new Set(ids);
 if(known.size!==ids.length)throw Error('Duplicate study ID');
 for(const collection of contexts.study_collections||[])for(const id of collection.studies){
  if(!known.has(id))throw Error('Missing study: '+collection.id+' → '+id);
 }
 const registry=Object.assign(Object.create(null),bindings);
 for(const law of laws){
  if(!law.scene_bindings)continue;
  const id=law.law_id??law.id;
  for(const b of law.scene_bindings){
   const scene=createScene(b.sceneId,b);
   const graphs=new Set([...graphOptions(scene),...contextOptions(scene)].map(g=>g.id));
   const forms=new Set(['source',...(law.forms?.variants||[]).map(f=>f.id)]);
   if(!b.phenomenon||!b.graphIds?.length||!b.forms?.length||
      !b.graphIds.every(g=>graphs.has(g))||!b.forms.every(f=>forms.has(f)))
    throw Error('Invalid scene binding: '+id);
  }
  registry[id]=law.scene_bindings.map(b=>({objects:'',...b,graphId:b.graphIds[0]}));
 }
 return {studies:all,bindings:registry,links:(id,resolve)=>links(id,resolve,registry)};
}

// The host supplies only currently eligible, registered forms, in policy order.
export function links(sceneId,resolve,registry=bindings){
 return Object.entries(registry).flatMap(([lawId,entries])=>{
  if(!entries.some(b=>b.sceneId===sceneId))return [];
  const law=resolve(lawId);
  if(!law)return [];
  const matches=new Map();
  for(const formId of law.formIds){
   for(const match of selectScenes({...law,registry,id:lawId,formId})){
    if(match.sceneId!==sceneId)continue;
    const key=[match.phenomenon,match.graphIds.join(','),match.objects,match.shape].join(':');
    if(!matches.has(key))matches.set(key,{...match,weight:law.weight});
   }
  }
  return [...matches.values()];
 });
}

export function zones(sceneId,phenomenon,graphs,available,rank=items=>items,shape){
 const groups=new Map();
 for(const g of graphs){
  const laws=available.filter(b=>b.sceneId===sceneId&&b.phenomenon===phenomenon&&(!b.shape||b.shape===shape)&&b.graphIds.includes(g.id));
  if(!groups.has(g.mode))groups.set(g.mode,[]);
  groups.get(g.mode).push({...g,functionId:g.id,laws:rank(laws.map(b=>({...b,key:b.lawId+':'+b.formId}))),
   key:[sceneId,g.mode,g.id].join(':'),weight:peak(laws)});
 }
 return rank([...groups].map(([contextId,items])=>({
  contextId,key:sceneId+':'+contextId,functions:rank(items),weight:peak(items)
 })));
}
function peak(items){return items.length?Math.max(...items.map(x=>x.weight??0))||undefined:undefined}
