function composeCards(ordinary,records,studies=[]){
 // A construction owns its presentation, not its underlying knowledge records.
 // Only suppress members when the actual study is available in this feed.
 const covered=new Set();
 if(view==='feed'&&!author&&filter.type==='all')for(const study of studies){
  if(study.circuitPairs)for(const p of study.circuitPairs)for(const law of [p.series,p.parallel])covered.add(law.key);
  if(study.series&&!study.series.post.keep_members)for(const g of study.series.groups)for(const member of g.members)covered.add(member.key);
 }
 const laws=ordinary.filter(row=>!isQuantity(row)&&!covered.has(row.key)).sort(compare);
 return collapseBothSides(collapseKnowledgePosts(laws));
}

function composeFeed(records,studies){
 const ordinary=records.filter(matches),visibleStudies=composeStudies(studies);
 const cards=relevanceRows(composeCards(ordinary,records,visibleStudies)),collections=studyCollections(studies);
 const hits=cards.slice();
 if(filter.sort==='relevance'){
  // Give visual collections room in the normal feed without replacing the shelf or laws.
  collections.forEach((collection,i)=>hits.splice(Math.min(i*4,hits.length),0,collection));
 }else if(collections.length)hits.push(...collections),hits.sort(compare);
 return {
  ordinary,
  quantities:composeQuantities(ordinary),
  studies:visibleStudies,
  hits
 };
}

function studyCollections(studies,query=normalizeSearch(filter.search)){
 if(author||filter.author||!['all','etudes'].includes(filter.type))return [];
 const byId=new Map(studies.filter(r=>matchesContext(r,true)).map(r=>[r.id,r]));
 return (snapshot?.data.knowledgeContexts?.study_collections||[]).flatMap(collection=>{
  const key='study-collection:'+collection.id;
  if(view==='favorites'&&!favs.has(key))return [];
  const eligible=collection.studies.map(id=>byId.get(id)).filter(Boolean);
  const own=normalizeSearch([collection.id,collection.name,collection.description]);
  const members=query&&!own.includes(query)?eligible.filter(row=>searchText(row).includes(query)):eligible;
  if(!members.length)return [];
  return [{source:'study-collection',key,id:collection.id,subject:members[0].subject,level:'etude',
   raw:{...collection,domains:[...new Set(members.flatMap(r=>[...rowDomains(r)]))]},
   studyMembers:members,weight:Math.max(...members.map(relevanceWeight))}];
 }).sort(compare);
}

function composeStudies(studies){
 return relevanceRows(studies.filter(matches).sort(compare));
}

function composeQuantities(records){
 const quantities=records.filter(isQuantity).sort((a,b)=>a.key.localeCompare(b.key));
 return relevanceRows(quantities).map(row=>({row,context:quantityTileContext(row)}));
}

function quantityTileContext(row){
 return quantityContextFor(row,normalizeSearch(filter.search));
}
function quantityContextFor(row,query){
 const usages=feedUsages(row);
 const found=query&&usages.find(u=>[u.symbol,u.name,u.notes,...(u.aliases||[])].some(value=>normalizeSearch(value).includes(query)));
 const u=found||relevanceUsages(row,usages)[0]||gradeUsages(row)[0];
 return {symbol:u?.symbol||row.id,usageId:u?.name_id||null,usageRole:u?.role||null,name:u?.name||null};
}
