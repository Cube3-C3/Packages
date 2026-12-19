import {createScene} from './model.mjs';
import {graphOptions,contextOptions} from './graphs.mjs';
export {bindings} from './handbook-adapter.mjs';
import {data} from './scene-data.mjs';
import {bindings,selectScenes} from './handbook-adapter.mjs';

export const schemaVersion=2;
function study({id,sceneId=id,name,domains,phenomenon,shape,min_grade,description,feed_priority}){
 createScene(sceneId,{phenomenon,shape});
 if(!id||!Array.isArray(name)||!name.length||!Array.isArray(domains))
  throw Error('Invalid study: '+id);
 return {source:'etudes',key:'etudes:'+id,id,level:'etude',subject:'physics',
  raw:{name,domains,min_grade,description,feed_priority},sceneId,phenomenon,shape};
}
export const studies=data.categories.slice().sort((a,b)=>Number(!!b.study?.first)-Number(!!a.study?.first))
 .map(c=>study({id:c.id,name:[c.label,c.label],domains:[],...c.study}));

// Build a new registry per snapshot. Never mutate the embedded defaults on refresh.
export function studyCatalog(contexts,laws){
 const all=studies.concat((contexts.studies||[]).map(study));
 const ids=all.map(s=>s.id).concat(contexts.posts.filter(p=>p.scene?.triangles||p.static_series).map(p=>p.id));
 if(new Set(ids).size!==ids.length)throw Error('Duplicate study ID');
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
