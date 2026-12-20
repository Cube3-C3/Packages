function composeCards(ordinary,records){
 const laws=ordinary.filter(row=>!isQuantity(row)).sort(compare);
 const posts=collapseKnowledgePosts(laws);
 const operations=collapseBothSides(posts);
 return collapseCircuitPairs(operations,records);
}

function composeFeed(records,studies){
 const ordinary=records.filter(matches);
 return {
  ordinary,
  quantities:composeQuantities(ordinary),
  studies:composeStudies(studies),
  hits:relevanceRows(composeCards(ordinary,records))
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
