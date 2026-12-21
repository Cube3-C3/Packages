const circuitKey='etudes:series-parallel';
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
function circuitStudy(records){
 const pairs=circuitPairs(records.filter(r=>gradeVisible(r)&&matchesContentView(r)&&schoolTopicMatches(r,!author&&view!=='favorites')));
 if(!pairs.length)return null;
 const members=pairs.flatMap(p=>[p.series,p.parallel]);
 return {source:'etudes',key:circuitKey,id:'series-parallel',level:'etude',subject:'physics',
  circuitPairs:pairs,weight:Math.max(...members.map(relevanceWeight)),
  raw:{name:ProjectionContentPolicy.collections.series_parallel.title,
   domains:members.flatMap(r=>[...rowDomains(r)]),feed_priority:Math.min(...members.map(feedPriority)),
   description:members.map(r=>[r.id,title(r),circuitMeta(r).symbol,searchText(r)]).flat().join(' ')}};
}
function circuitTitle(){return t(ProjectionContentPolicy.collections.series_parallel.title[1],ProjectionContentPolicy.collections.series_parallel.title[0]);}
function circuitPairName(pair){
 const q=quantityIndex.get(pair.id),usage=q?.usages?.find(u=>u.symbol===pair.symbol);
 return notationName(usage?.name)||pair.symbol;
}
