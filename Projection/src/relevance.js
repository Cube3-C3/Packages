// A single relative-grade profile. Zero is the visibility boundary, not a decay over time.
let relevanceSeed=Math.floor(Math.random()*4294967296)>>>0;
function relevanceActive(){return filter.sort==='relevance'&&(filter.grade||'all')!=='all'&&view==='feed'&&!author&&!normalizeSearch(filter.search);}
function relevanceRandom(key,seed){
 let h=(2166136261^seed)>>>0;
 for(const c of String(key)){h=Math.imul(h^c.codePointAt(0),16777619)>>>0;}
 h^=h>>>16;h=Math.imul(h,0x7feb352d);h^=h>>>15;h=Math.imul(h,0x846ca68b);h^=h>>>16;
 return ((h>>>0)+.5)/4294967296;
}
// Exponential race = weighted sampling without replacement; all positive-weight items survive.
function weightedSequence(items,weight,key,seed=relevanceSeed){
 return items.map(item=>{const w=weight(item),id=String(key(item));return {item,id,rank:w>0?-Math.log(relevanceRandom(id,seed))/w:Infinity};})
 .filter(x=>Number.isFinite(x.rank)).sort((a,b)=>a.rank-b.rank||a.id.localeCompare(b.id)).map(x=>x.item);
}
function schoolUsageVisible(usage,grade=filter.grade||'all'){return classWeight(usage.min_grade,grade)>0;}
function gradeUsages(row){return (row.usages||[]).filter(u=>schoolUsageVisible(u)).map(u=>u.domain_min_grade?{...u,domains:u.domains.filter(d=>classWeight(u.domain_min_grade[d],filter.grade||'all')>0)}:u);}
function roleContextVisible(row,context){if((filter.grade||'all')==='all')return true;return gradeUsages(row).some(u=>context?.usageId?u.name_id===context.usageId:u.symbol===context?.symbol&&u.role===context?.usageRole);}
const rowDomains=row=>new Set(row.source==='quantities'?gradeUsages(row).flatMap(u=>u.domains||[]):[row.raw.domain,row.raw.family,...(row.raw.domains||[])] .filter(Boolean));
// Only the active catalog is retained. Domain sets are shared read-only.
let cachedCatalog,domainSets,topicLists;
function contextCache(){
 if(cachedCatalog!==snapshot){
  cachedCatalog=snapshot;
  domainSets=new Map();
  topicLists=new Map();
 }
}
function domainClosure(ids){
 contextCache();
 const key=JSON.stringify(ids);
 if(!domainSets.has(key))domainSets.set(key,expandDomains(ids));
 return domainSets.get(key);
}
function expandDomains(ids){const registry=snapshot.data.domains?.domains||{},out=new Set(ids);let changed=true;while(changed){changed=false;for(const [id,d] of Object.entries(registry)){if(out.has(d.parent)&&!out.has(id)){out.add(id);changed=true;}if(out.has(id))for(const child of d.children||[])if(!out.has(child)){out.add(child);changed=true;}}}return out;}
function belongs(row,group){
 if(group==='physics')return row.subject==='physics';
 if(row.source==='quantities'&&group==='geometry')return [...rowDomains(row)].some(d=>domainClosure(['geometry','graphs']).has(d));
 if(row.subject!=='mathematics')return false;
 if(row.source==='blocks'){
  if(row.definition?.feed_group)return group===row.definition.feed_group;
  if(['numeric','operation'].includes(row.raw.family))return group==='arithmetic';
  return group==='algebra';
 }
 const ds=rowDomains(row),def=contextGroups().find(g=>g.id===group);
 const matches=[...(def?.match_domains||[])].some(id=>id==='mathematics'?ds.has(id):[...ds].some(d=>domainClosure([id]).has(d)));
 if(matches)return true;
 return row.source==='quantities'&&group==='arithmetic'&&ds.has('mathematics');
}
function topicDefs(includeHidden=false){
 contextCache();
 const key=[state.lang,filter.grade||'all',includeHidden].join(':');
 if(!topicLists.has(key))topicLists.set(key,buildTopicDefs(includeHidden));
 return topicLists.get(key);
}
function buildTopicDefs(includeHidden){
 const out=[],ontology=feedOntology();
 for(const g of contextGroups()){
  const tags=g.topics_source==='physics.feed_tags'?snapshot.data.filters.subjects.find(s=>s.id==='physics')?.feed_tags||[]:g.topics||[];
  for(const tag of tags){
   if(!includeHidden&&(!groupVisible(g.id)||!strictSchoolVisible(tag.min_grade)))continue;
   const key=g.id+':'+tag.id;
   out.push({key,group:g.id,subject:g.id==='physics'?'physics':'mathematics',section:tag.id,allowed:domainClosure(tag.match_domains||[tag.id]),name:label(tag.label)||tag.id,min_grade:tag.min_grade});
  }
 }
 const order=ontology?.ranking?.[filter.grade||'all']||[];
 const rank=new Map(order.map((key,i)=>[key,i]));
 return out.sort((a,b)=>(rank.get(a.key)??Infinity)-(rank.get(b.key)??Infinity)||0);
}
function domainSchoolVisible(domain){
 const grade=filter.grade||'all';
 if(grade==='all')return true;
 const physical=snapshot?.data.filters?.subjects?.find(s=>s.id==='physics');
 const sections=(physical?.sections||[]).filter(s=>(s.match_domains||[]).includes(domain));
 if(sections.length)return sections.some(s=>strictSchoolVisible(s.min_grade,grade));
 const tags=(physical?.feed_tags||[]).filter(s=>(s.match_domains||[]).includes(domain));
 return !tags.length||tags.some(s=>strictSchoolVisible(s.min_grade,grade));
}
function groupDomainMatch(group,domains,picked=[]){
 const ds=[...domains].filter(domainSchoolVisible);
 if(domains.size&&!ds.length)return false;
 const all=topicDefs(true).filter(t=>t.group===group),matched=all.filter(t=>ds.some(d=>t.allowed.has(d)));
 if(matched.length&&!matched.some(t=>strictSchoolVisible(t.min_grade)))return false;
 return !picked.length||picked.some(t=>ds.some(d=>t.allowed.has(d)));
}
