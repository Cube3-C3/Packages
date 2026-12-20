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
 return {
  ordinary,
  quantities:composeQuantities(ordinary),
  studies:visibleStudies,
  hits:relevanceRows(composeCards(ordinary,records,visibleStudies))
 };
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
