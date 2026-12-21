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
 for(const row of records){
  const c=bothSidesCase(row);if(!c||!favs.has(row.key))continue;
  favs.delete(row.key);favs.add(bothSidesCollectionKey(c.collection));changed=true;
 }
 if(changed)save('projection-feed-favorites-v1',[...favs]);
}

const contextKey='projection-context-v1';
function saveContext(){
 if(!snapshot)return;
 const {grade,type,unit_sys,contentView,sort}=filter;
 save(contextKey,{grade,type,unit_sys,contentView,sort,subjects:[...subjects],topics:[...topics]});
}
function restoreContext(firstLoad){
 const saved=firstLoad?store(contextKey,null):null;
 const source={...(saved||filter),grade:globalThis.educationProfile?.grade??(saved||filter).grade},defaults=defaultFilters();
 const {min_grade,max_grade}=ProjectionContentPolicy.school;
 const grades=Array.from({length:max_grade-min_grade+1},(_,i)=>String(min_grade+i));
 const types=['all','laws','elements','etudes',...['statements','resources'].filter(id=>rows.some(r=>r.source===id))];
 const choices={grade:grades,type:types,unit_sys:unitSystemOptions().map(([id])=>id),sort:['relevance','old','new'],contentView:['general','scalar']};
 for(const [key,allowed] of Object.entries(choices)){
  filter[key]=allowed.includes(source[key])?source[key]:defaults[key];
 }
 const groups=contextGroups().map(g=>g.id);
 const selected=firstLoad?saved?.subjects:[...subjects];
 subjects=new Set(Array.isArray(selected)?groups.filter(id=>selected.includes(id)):groups);
 if(selected?.length&&!subjects.size)subjects=new Set(groups);
 const valid=new Set(topicDefs(true).filter(t=>subjects.has(t.group)).map(t=>t.key));
 const keys=firstLoad?saved?.topics:[...topics];
 topics=new Set(Array.isArray(keys)?keys.filter(key=>valid.has(key)):[]);
 if(saved||!firstLoad)saveContext();
}
