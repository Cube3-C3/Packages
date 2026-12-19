import {bindings,selectScenes} from './handbook-adapter.mjs';

export const schemaVersion=2;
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
  const matches=new Map();
  for(const formId of law.formIds){
   for(const match of selectScenes({...law,id:lawId,formId})){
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
