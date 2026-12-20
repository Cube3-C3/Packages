const circuitKey='collection:series-parallel';
let circuitChoice=null;
function circuitMeta(row){const m=row?.raw?.comparison;return row?.source==='formulas'&&m?.id==='series-parallel'&&['series','parallel'].includes(m.topology)?m:null;}
function circuitPairs(records){
 const groups=new Map();
 for(const row of records){
  const m=circuitMeta(row);if(!m)continue;
  const g=groups.get(m.quantity_id)||{id:m.quantity_id,symbol:m.symbol,position:m.position};
  g[m.topology]=row;groups.set(g.id,g);
 }
 return [...groups.values()].filter(g=>g.series&&g.parallel).sort((a,b)=>a.position-b.position);
}
function collapseCircuitPairs(records,unfiltered=records){
 const pairs=circuitPairs(unfiltered.filter(gradeVisible)),complete=new Set(pairs.flatMap(p=>[p.series.key,p.parallel.key]));
 const present=records.filter(r=>complete.has(r.key));if(!present.length)return records;
 const first=present[0],matched=new Set(present.map(r=>circuitMeta(r).quantity_id));
 const row={...first,key:circuitKey,id:'series-parallel',circuitPairs:pairs,matchedPairs:[...matched]};
 return records.flatMap(r=>r===first?[row]:complete.has(r.key)?[]:[r]);
}
function circuitTitle(){return t(ProjectionContentPolicy.collections.series_parallel.title[1],ProjectionContentPolicy.collections.series_parallel.title[0]);}
function circuitPairName(pair){
 const q=quantityIndex.get(pair.id),usage=q?.usages?.find(u=>u.symbol===pair.symbol);
 return notationName(usage?.name)||pair.symbol;
}
