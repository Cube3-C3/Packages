import {bindings,selectScenes} from './handbook-adapter.mjs';

export const schemaVersion=1;
export const studies=[
 ['ballistics','Баллистика','Ballistics',['mechanics','dynamics','kinematics'],'vacuum_only'],
 ['translational','Поступательное движение','Translation',['kinematics'],'straight'],
 ['rotational','Вращательное движение','Rotation',['kinematics']],
 ['impulse','Импульс','Momentum',['dynamics'],'elastic'],
 ['inertia','Момент инерции','Moment of inertia',['mechanics']]
].map(([sceneId,ru,en,domains,phenomenon])=>({
 source:'etudes',key:'etudes:'+sceneId,id:sceneId,level:'etude',subject:'physics',
 raw:{name:[en,ru],domains},sceneId,phenomenon
}));

// The host supplies only currently eligible, registered forms, in policy order.
export function links(sceneId,resolve){
 return Object.entries(bindings).flatMap(([lawId,entries])=>{
  if(!entries.some(b=>b.sceneId===sceneId))return [];
  const law=resolve(lawId);
  if(!law)return [];
  for(const formId of law.formIds){
   const match=selectScenes({...law,id:lawId,formId}).find(b=>b.sceneId===sceneId);
   if(match)return [{...match,weight:law.weight}];
  }
  return [];
 });
}

export function zones(sceneId,phenomenon,graphs,available,rank=items=>items){
 const groups=new Map();
 for(const g of graphs){
  const laws=available.filter(b=>b.sceneId===sceneId&&b.phenomenon===phenomenon&&b.graphIds.includes(g.id));
  if(!groups.has(g.mode))groups.set(g.mode,[]);
  groups.get(g.mode).push({...g,functionId:g.id,laws:rank(laws.map(b=>({...b,key:b.lawId+':'+b.formId}))),
   key:[sceneId,g.mode,g.id].join(':'),weight:peak(laws)});
 }
 return rank([...groups].map(([contextId,items])=>({
  contextId,key:sceneId+':'+contextId,functions:rank(items),weight:peak(items)
 })));
}
function peak(items){return items.length?Math.max(...items.map(x=>x.weight??0))||undefined:undefined}
