const store=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
const save=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value))}catch{}};
const favs=new Set(store('projection-feed-favorites-v1',[]));
function defaultFilters(){
 return {grade:'12',type:'all',author:'',period:'all',sort:'relevance',unit_sys:'SI',contentView:'general'};
}
let snapshot=null,rows=[],registry=null,unitEngine=null,people={},state={lang:'ru'},topics=new Set(),subjects=new Set(),view='feed',author='',limit=18,hits=[],filter=defaultFilters();

function toggleFavorite(key){
 if(favs.has(key))favs.delete(key);
 else favs.add(key);
 save('projection-feed-favorites-v1',[...favs]);
 return favs.has(key);
}
function migrateFavorites(records){
 let changed=false;
 const aliases=[['collection:series-parallel',circuitKey],...knowledgePosts().filter(p=>p.scene||p.static_series).map(p=>[knowledgeKey(p),'etudes:'+p.id])];
 for(const [old,key] of aliases)if(favs.delete(old)){favs.add(key);changed=true;}
 for(const [key,belongs] of [[bothSidesKey,bothSidesCase]]){
  for(const row of records){
   if(!favs.has(row.key)||!belongs(row))continue;
   favs.delete(row.key);
   favs.add(key);
   changed=true;
  }
 }
 if(changed)save('projection-feed-favorites-v1',[...favs]);
}
