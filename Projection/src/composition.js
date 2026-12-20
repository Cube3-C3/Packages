const cleanRule=s=>s.trim().replace(/\s+/gu,'').replace(/−/g,'-');
// Recognise the actual source expressions, rather than invent operations from rule IDs.
function bothSidesOperation(before,after){const a=cleanRule(before),b=cleanRule(after);if(a==='x+a=b'&&b==='x=b-a')return ['−','a'];if(a==='a/b=c'&&b==='a=b*c')return ['·','b'];const rel=a.match(/^([a-z])([=<>≤≥])([a-z])$/);if(!rel)return null;const [,l,op,r]=rel,flip={'=':'=','<':'>','>':'<','≤':'≥','≥':'≤'}[op];for(const [raw,show] of [['+','+'],['-','−'],['*','·'],['/',':']]){if(b===l+raw+'t'+op+r+raw+'t'||(raw==='*'&&b===l+raw+'t'+flip+r+raw+'t'))return [show,'t'];}return null;}

// Relation and operation chains are a projection of registered rules, not a second catalog.
const bothSidesKey='collection:both-sides';
const relationSigns=()=>ProjectionContentPolicy.collections.both_sides.relation_order;
const operationSigns=()=>ProjectionContentPolicy.collections.both_sides.operation_order;
const relationFlip={'=':'=','>':'<','<':'>','≥':'≤','≤':'≥'};
function bothSidesCase(row){
 if(!['transformations','inference'].includes(row.source))return null;
 const r=row.raw;let before,after,connection;
 if(row.source==='transformations'){
  const parts=String(r.rewrite||'').split('⇔');if(parts.length!==2)return null;
  [before,after]=parts;connection='⇔';
 }else{before=r.input;after=r.output;connection=r.connection==='equivalence'?'⇔':'⇒';}
 if(typeof before!=='string'||typeof after!=='string')return null;
 const m=cleanRule(before).match(/^([a-z])([=<>≤≥])([a-z])$/u);if(!m)return null;
 const [,left,sign,right]=m, output=cleanRule(after);
 const condition=cleanRule(String(r.conditions||''));
 for(const op of operationSigns()){
  for(const end of new Set([sign,relationFlip[sign]])){
   if(output!==left+op+'t'+end+right+op+'t')continue;
   // Only the precise real-number equivalences used by this family are folded.
   if((op==='+'||op==='-')&&(condition||end!==sign))continue;
   if((op==='*'||op==='/')&&(sign==='='?condition!=='t≠0':!(condition==='t>0'&&end===sign||condition==='t<0'&&end===relationFlip[sign])))continue;
   return {row,sign,op,end,condition,connection};
  }
 }
 return null;
}
function bothSidesVariants(members,sign,op){
 const cases=members.map(bothSidesCase).filter(c=>c&&c.sign===sign);
 const direct=cases.filter(c=>c.op===op),derived=op==='-'?cases.filter(c=>c.op==='+'):op==='/'?cases.filter(c=>c.op==='*'):[];
 const variants=new Map();
 for(const c of [...direct,...derived]){
  const key=c.end+'|'+c.condition;
  const old=variants.get(key);
  if(old){if(!old.sources.some(s=>s.key===c.row.key))old.sources.push(c.row);if(c.op===op){if(old.derived)old.connection=c.connection;else if(c.connection==='⇔')old.connection='⇔';old.derived=false;}continue;}
  variants.set(key,{end:c.end,condition:c.condition,connection:c.connection,derived:c.op!==op,sources:[c.row]});
 }
 return [...variants.values()].sort((a,b)=>a.condition.localeCompare(b.condition));
}
function collapseBothSides(records){
 const members=records.filter(r=>bothSidesCase(r));if(!members.length)return records;
 const first=members[0],memberSet=new Set(members.map(r=>r.key));
 const group={...first,key:bothSidesKey,id:'both-sides',operationMembers:members};
 return records.flatMap(r=>r===first?[group]:memberSet.has(r.key)?[]:[r]);
}
function knowledgeKey(p){return 'knowledge-post:'+p.id;}
function knowledgePosts(){return snapshot?.data.knowledgeContexts?.posts||[];}
function knowledgeRefs(row){return knowledgePosts().filter(p=>p.groups.some(g=>g.rules.some(r=>r.source===row.source&&r.id===row.id)));}
function gradeVisible(row){const grade=filter.grade||'all';if(grade==='all')return true;if(row.operationMembers)return row.operationMembers.some(gradeVisible);if(row.raw?.min_grade!=null&&!['formulas','quantities'].includes(row.source))return classWeight(row.raw.min_grade,grade)>0;if(row.circuitPairs)return row.circuitPairs.some(p=>gradeVisible(p.series)&&gradeVisible(p.parallel));if(row.source==='formulas')return classWeight(row.raw.min_grade,grade)>0&&!!schoolFormId(row,grade);if(row.source==='quantities')return gradeUsages(row).length>0;const refs=knowledgeRefs(row).flatMap(p=>p.groups.flatMap(g=>g.rules.filter(r=>r.source===row.source&&r.id===row.id)));return !refs.length||refs.some(r=>r.min_grade==null||classWeight(r.min_grade,grade)>0);}
function relevanceWeight(row){
 if(row.source==='etudes')return row.weight;
 const grade=filter.grade||'all';
 if(row.operationMembers)return Math.max(...row.operationMembers.map(relevanceWeight),0);
 if(!['formulas','quantities'].includes(row.source)&&!row.knowledgeGroups&&row.raw?.min_grade!=null)return classWeight(row.raw.min_grade,grade);
 if(row.knowledgeGroups)return Math.max(...row.knowledgeGroups.flatMap(g=>g.members).map(relevanceWeight),0);
 if(row.circuitPairs)return Math.max(...row.circuitPairs.flatMap(p=>[p.series,p.parallel]).map(relevanceWeight),0);
 if(row.source==='formulas')return schoolFormId(row,grade)?classWeight(row.raw.min_grade,grade):0;
 if(row.source==='quantities')return Math.max(...feedUsages(row).map(u=>classWeight(u.min_grade,grade)),0);
 const refs=knowledgeRefs(row).flatMap(p=>p.groups.flatMap(g=>g.rules.filter(r=>r.source===row.source&&r.id===row.id)));
 // Existing unclassified content remains reachable; no invented grade.
 return refs.length?Math.max(...refs.map(r=>r.min_grade==null?ProjectionContentPolicy.school.unclassified_weight:classWeight(r.min_grade,grade))):ProjectionContentPolicy.school.unclassified_weight;
}
function relevanceRows(records){return relevanceActive()?weightedSequence(records,relevanceWeight,r=>r.key):records;}
function relevanceUsages(row,usages){return relevanceActive()?weightedSequence(usages,u=>classWeight(u.min_grade,filter.grade||'all'),u=>row.key+':'+u.name_id):usages;}
function distinctRulePresentations(records){
 const keys=new Set(records.map(r=>r.key));
 return records.filter(r=>!r.raw?.presentation_alias_of||!keys.has(r.source+':'+r.raw.presentation_alias_of));
}
function collapseKnowledgePosts(records){
 const byKey=new Map(records.map(r=>[r.key,r])),hidden=new Set(),at=new Map();
 for(const p of knowledgePosts()){
  if(p.scene||p.static_series)continue;
  if(view==='favorites'&&!favs.has(knowledgeKey(p)))continue;
  const groups=p.groups.map(g=>({...g,members:g.rules.map(r=>byKey.get(r.source+':'+r.id)).filter(Boolean)})).filter(g=>g.members.length);
  const members=new Set(groups.flatMap(g=>g.members));
  for(const g of groups)g.members=distinctRulePresentations(g.members);
  const first=records.find(r=>members.has(r));
  if(!first)continue;
  if(!p.keep_members)for(const m of members)hidden.add(m);
  if(!at.has(first))at.set(first,[]);
  at.get(first).push({...first,key:knowledgeKey(p),id:p.id,knowledgePost:p,knowledgeGroups:groups});
 }
 const visible=new Set(distinctRulePresentations(records.filter(r=>!hidden.has(r))));
 return records.flatMap(r=>[...(at.get(r)||[]),...(visible.has(r)?[r]:[])]);
}
function bothSidesTitle(){return t(ProjectionContentPolicy.collections.both_sides.title[1],ProjectionContentPolicy.collections.both_sides.title[0]);}
let bothSidesSelection={sign:'=',op:'+'};

// Both chains use the same hold threshold as the quantity selector.
