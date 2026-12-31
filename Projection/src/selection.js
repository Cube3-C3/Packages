function selectedTopicDefs(){return topicDefs().filter(x=>subjects.has(x.group)&&topics.has(x.key));}
function schoolTopicMatches(row,selected=true,domains=rowDomains(row)){
 const defs=selected?selectedTopicDefs():[];
 const groups=selected?activeSubjectIds():contextGroups().filter(g=>groupVisible(g.id)).map(g=>g.id);
 return groups.some(group=>{
  if(row.source==='quantities'){
   const geometry=domainClosure(['geometry','graphs']);
   if(group==='geometry'&&![...domains].some(d=>geometry.has(d)))return false;
   if(group==='physics'&&domains.size&&[...domains].every(d=>geometry.has(d)))return false;
  }
  return belongs(row,group)&&groupDomainMatch(group,domains,defs.filter(x=>x.group===group));
 });
}
function topicMatches(row){return schoolTopicMatches(row,true);}
const normalizeSearch=value=>String(value??'').normalize('NFC').trim().toLocaleLowerCase();
function feedUsages(row){
 const usages=gradeUsages(row);
 const available=usages.filter(u=>schoolTopicMatches(row,!author&&view!=='favorites',new Set(u.domains||[])));
 if(filter.contentView!=='scalar'||D.pick(row.raw.math_kind,'en')==='scalar')return available;
 return available.filter(u=>['projection','scalar','magnitude'].includes(u.representation));
}
function matches(row){
 if(!matchesContext(row))return false;
 const query=normalizeSearch(filter.search);
 return !query||searchText(row).includes(query);
}
function matchesContext(row,ignoreFavorite=false){if(filter.type==='etudes'&&row.source!=='etudes')return false;if(!gradeVisible(row)||!schoolTopicMatches(row,false)||row.source==='quantities'&&!feedUsages(row).length)return false;if(ignoreFavorite!==true&&view==='favorites'&&!favs.has(row.key)&&!knowledgeRefs(row).some(p=>!p.scene&&!p.static_series&&favs.has(knowledgeKey(p)))&&!(bothSidesCase(row)&&favs.has(bothSidesCollectionKey(bothSidesCase(row).collection))))return false;if(!matchesContentView(row)||(!author&&view!=='favorites'&&!topicMatches(row)))return false;const hist=history(row),person=author||filter.author;if(person&&!hist.allCredits.some(c=>c.person_id===person))return false;if(filter.type==='constants'&&!(row.source==='quantities'&&!isQuantity(row)))return false;if(filter.type==='quantities'&&!(isQuantity(row)))return false;if(filter.type==='laws'&&(row.level!=='law'||['statements','resources'].includes(row.source)))return false;
 if(['statements','resources'].includes(filter.type)&&row.source!==filter.type)return false;if(filter.type==='blocks'&&row.source!=='blocks')return false;if(filter.type==='elements'&&row.level!=='element')return false;const y=dateYear(hist.date);if(filter.period==='unknown'&&y!==null||filter.period==='ancient'&&!(y!==null&&y<0)||filter.period==='early'&&!(y!==null&&y>0&&y<1600)||filter.period==='modern'&&!(y!==null&&y>=1600&&y<1800)||filter.period==='late'&&!(y!==null&&y>=1800))return false;
 return true;
}
function searchText(row){
 const hist=history(row);
 const restrictedRoles=row.source==='quantities'&&gradeUsages(row).length<(row.usages||[]).length;
 const fields=[category(row),row.id,row.raw.kind,row.raw.url,row.raw.reference_url,...(restrictedRoles?[]:[row.raw.name,row.raw.description,row.raw.conditions,row.raw.notes]),
  row.source==='formulas'?null:row.raw.expression,row.raw.rewrite,row.raw.input,row.raw.output,
  ...hist.allCredits.map(c=>people[c.person_id]?.name||personName(c.person_id))];
 if(row.source==='quantities')fields.push(...feedUsages(row).flatMap(u=>[u.name,u.symbol,u.notes,...(u.aliases||[])]));
 else fields.push(title(row),D.labelOf(row,state.lang),row.raw.domain);
 if(row.source==='formulas'){
  fields.push(...availableForms(row).flatMap(f=>[...f.lines,f.name,...(f.components||[]).map(c=>c.symbol)]));
  fields.push(...topicDefs().filter(d=>d.group==='physics'&&d.allowed.has(row.raw.domain)).map(d=>d.name));
 }
 const sides=bothSidesCase(row);
 if(sides)fields.push(bothSidesTitleFor(sides.collection),sides.collection==='functional_both_sides'?label(ProjectionContentPolicy.collections[sides.collection].search):t('уравнение неравенство сложение вычитание умножение деление','equation inequality addition subtraction multiplication division'));
 if(circuitMeta(row))fields.push(circuitTitle(),circuitMeta(row).symbol);
 for(const p of knowledgeRefs(row))fields.push(p.id,label(p.name),label(p.description),...p.groups.filter(g=>g.rules.some(r=>r.source===row.source&&r.id===row.id)).map(g=>label(g.name)));
 return fields.map(normalizeSearch).join('\n');
}
const priority=()=>ProjectionContentPolicy.feed.priority_overrides;
function feedPriority(row){
 return row.raw.feed_priority??priority()[row.key]??(row.level==='law'?ProjectionContentPolicy.feed.default_law_priority:ProjectionContentPolicy.feed.default_other_priority);
}
function compare(a,b){if(filter.sort==='old'||filter.sort==='new'){const x=dateYear(history(a).date),y=dateYear(history(b).date);if(x===null&&y!==null)return 1;if(y===null&&x!==null)return -1;if(x!==null&&y!==null&&x!==y)return filter.sort==='old'?x-y:y-x;}if(filter.sort==='name')return title(a).localeCompare(title(b),state.lang);return feedPriority(a)-feedPriority(b)||a.key.localeCompare(b.key);}
