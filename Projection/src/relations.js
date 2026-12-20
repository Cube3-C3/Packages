function componentsIn(edge,form){
 return edge.forms.get(form.components?form.id:'source')||[];
}
const symbolKey=s=>MatchinML.normalize(String(s??''),true);
// A component is expressed only when it occupies a complete left-hand side
// in the selected presentation, not merely when it occurs somewhere on the left.
function directlyExpressed(law,c,form=activeForm(law,true)){
 if(!form)return false;
 const strip=s=>symbolKey(s).replace(/^vec\((.*)\)$/u,'$1');
 const aliases=new Map(Object.entries(form.components?{}:form.component_aliases||{}).map(([k,v])=>[strip(k),Array.isArray(v)?v:[v]]));
 return form.lines.some(line=>splitTopLogic(stripOuterGroup(line),'∧∨').some(atom=>{
  const sides=splitTopLogic(stripOuterGroup(atom),'=');
  if(sides.length!==2)return false;
  const left=strip(stripOuterGroup(sides[0]));
  const mapped=aliases.get(left);
  return mapped?mapped.length===1&&strip(mapped[0])===strip(c.symbol):left===strip(c.symbol);
 }));
}
const representationLabel=v=>state.lang==='en'?v:(ProjectionContentPolicy.labels.representations_ru[v]||v||'');
const roleNames=()=>ProjectionContentPolicy.labels.roles_ru;
function roleLabel(q,c){if(c.context_name)return notationName(c.context_name);const u=q?.usages?.find(u=>u.role===c.role);return u?notationName(u.name):state.lang==='ru'?(roleNames()[c.role]||c.role||''):String(c.role||'').replaceAll('_',' ');}
const unvector=s=>String(s??'').replace(/^vec\((.*)\)$/u,'$1').replace(/_+$/u,'');
const baseSymbol=s=>unvector(s).replace(/_.*$/u,'');
function usageContext(q,components){const c=components[0],source=unvector(c?.symbol||'');const us=q.usages||[],matches=us.filter(u=>symbolKey(unvector(u.symbol))===symbolKey(source));const base=baseSymbol(source);const pool=matches.length?matches:us.filter(u=>symbolKey(unvector(u.symbol))===symbolKey(base));const usage=us.find(u=>u.name_id===c?.usage_id)||pool.find(u=>u.role===c?.role)||pool[0]||null;return {symbol:usage?.symbol||base||q.id,usageId:usage?.name_id||null,usageRole:usage?.role||null,name:usage?.name||null};}
function contextTitle(q,context){return notationName(context?.name)||title(q);}
function contextFor(law,components,form,q){return {lawKey:law.key,formId:form?.id||'source',...usageContext(q,components)};}
function navigateComponent(law,components,form,symbol,origin){if(!opened||opened.key!==law.key)return;const q=quantityIndex.get(components[0]?.ref_id);if(!q||!components.every(c=>c.ref_id===q.id))return;const ctx=contextFor(law,components,form,q);openPost(q,origin,true,ctx);}
// Resolve the full catalog component first, but attach the action only to its base letter.
function baseGlyph(el){if(!el)return null;if(el.localName==='mi')return el;if(['msub','msup','msubsup','mover','munder','munderover'].includes(el.localName))return baseGlyph(el.firstElementChild);return el.querySelector('mi');}
function bindFormulaComponents(law,zone,form){const components=(form?.components||law.raw.components||[]).filter(c=>quantityIndex.has(c.ref_id));if(!components.length)return;const used=new Set();
 function candidates(symbol,relaxed=false){const key=symbolKey(symbol);const strip=x=>x.replace(/^vec\((.*)\)$/u,'$1');const exact=components.filter(c=>symbolKey(c.symbol)===key);if(exact.length||!relaxed)return exact;return components.filter(c=>strip(symbolKey(c.symbol))===strip(key));}
 function select(symbol,relaxed=false){const a=candidates(symbol,relaxed);if(!a.length)return null;const fresh=a.find(c=>!used.has(c));const c=fresh||(a.length===1?a[0]:null);if(!c)return null;used.add(c);return [c];}
 function bind(el,cs,symbol){if(!cs?.length||!cs.every(c=>c.ref_id===cs[0].ref_id))return false;const q=quantityIndex.get(cs[0].ref_id),context=usageContext(q,cs);const name=contextTitle(q,context);const glyph=el.localName==='span'?el:baseGlyph(el);if(!glyph)return false;if(el!==glyph)el.setAttribute('data-component-container','');glyph.setAttribute('data-component-link','');glyph.setAttribute('data-quantity',q.id);glyph.setAttribute('data-symbol',context.symbol);if(context.usageId)glyph.setAttribute('data-usage',context.usageId);glyph.setAttribute('aria-label',context.symbol+' · '+name);glyph.setAttribute('title',name+' · '+t('Открыть величину','Open quantity'));glyph.setAttribute('role','link');glyph.setAttribute('tabindex','0');const go=e=>{e.preventDefault();e.stopPropagation();navigateComponent(law,cs,form,symbol,glyph);};glyph.addEventListener('click',go);glyph.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){go(e)}});return true;}
 const aliases=new Map(Object.entries(form?.components?{}:form?.component_aliases||{}).map(([key,value])=>[symbolKey(key),value]));
 for(const el of zone.querySelectorAll('[data-component-symbol]')){
  if(el.closest('[data-component-container]')||el.querySelector('[data-component-link]'))continue;
  const symbol=el.getAttribute('data-component-symbol');
  const alias=aliases.get(symbolKey(symbol));
  const refs=Array.isArray(alias)?alias:null;
  const cs=refs?refs.flatMap(ref=>candidates(ref,true)):select(alias||symbol,true);
  if(cs)bind(el,cs,symbol);
 }
}

// Every law is assigned to its best matching category exactly once.
function relatedLawGroups(q,context,edges=reverseIndex.get(q.id)||[]){
 const current=context||quantityTileContext(q);
 const sameRole=u=>current.usageId?u.usageId===current.usageId:
  u.symbol===current.symbol&&(!current.usageRole||u.usageRole===current.usageRole);
 const groups=[[],[],[],[]];
 for(const edge of edges){
  const law=edge.law;
  if(!gradeVisible(law))continue;
  let best=null;
  for(const form of availableForms(law)){
   const components=componentsIn(edge,form);
   for(const c of components){
    const u=usageContext(q,[c]);
    if(!roleContextVisible(q,u))continue;
    const rank=(sameRole(u)?0:2)+(directlyExpressed(law,c,form)?0:1);
    if(!best||rank<best.rank)best={law,components,form,rank};
   }
   if(best?.rank===0)break;
  }
  if(best)groups[best.rank].push(best);
 }
 return groups.map(group=>(filter.grade||'all')!=='all'&&filter.sort==='relevance'
  ?weightedSequence(group,edge=>relevanceWeight(edge.law),edge=>edge.law.key)
  :group.sort((a,b)=>compare(a.law,b.law)));
}
function relatedLaws(q,context,previous=null){
 const section=make('section',null,'related-laws'),groups=relatedLawGroups(q,context);
 // A notation change only changes rank. Keep the existing math and hit targets.
 const saved=new Map();
 if(previous){
  section.classList.add('reordered');
  for(const entry of previous.querySelectorAll('.related-law'))saved.set(entry.dataset.law+":"+entry.dataset.form,entry);
 }
 const headings=ProjectionContentPolicy.labels.related_law_groups.map(([en,ru])=>t(ru,en));
 const count=groups.reduce((sum,g)=>sum+g.length,0);
 let ordinal=0;
 section.append(make('h2',t('Связанные формулы','Related formulas')+' · '+count));
 if(!count){section.append(make('p',t('В выбранном контексте нет связанных формул.','No related formulas in this context.'),'caption'));return section;}
 for(const [rank,group] of groups.entries()){
  if(!group.length)continue;
  const category=make('section',null,'related-category');
  category.dataset.relatedCategory=String(rank);
  category.append(make('h3',headings[rank]));
  for(const {law,form} of group){
   let entry=saved.get(law.key+":"+form.id);
   if(!entry){
    entry=make('div',null,'related-law');
    entry.style.setProperty('--delay',Math.min(ordinal++,6)*38+'ms');
    entry.dataset.law=law.key;entry.dataset.form=form.id;
    const zone=make('div',null,'formula-zone');
    renderMath(law,zone,{post:false,form});entry.append(zone);
    const b=button(title(law),()=>openPost(law,b,true,null,form),'related-open');
    entry.append(b);
    entry.addEventListener('click',e=>{if(e.target.closest('button,a,[data-component-link],[data-component-container]')||getSelection()?.toString())return;openPost(law,entry,true,null,form)});
   }
   entry.dataset.expressed=String(rank%2===0);
   entry.dataset.sameRole=String(rank<2);
   category.append(entry);
  }
  section.append(category);
 }
 return section;
}

function relatedContent(row,container){
 const url=row.raw.url||row.raw.reference_url;
 if(/^https?:\/\//i.test(url)){
  const a=make('a',t('Открыть источник','Open source'),'component-reference');
  a.href=url;a.target='_blank';a.rel='noopener noreferrer';container.append(a);
 }
 for(const target of neighbors.get(row.key)||[]){
  if(!gradeVisible(target)||!schoolTopicMatches(target,false)||!matchesContentView(target)||isQuantity(target)&&!feedUsages(target).length)continue;
  const link=button(title(target),()=>openPost(target,link),'component-reference');
  link.dataset.related=target.key;container.append(link);
 }
}
function details(row,hist,context=null,form=null,post=false){const e=make('div',null,'details'),r=row.raw,restrictedRoles=row.source==='quantities'&&gradeUsages(row).length<(row.usages||[]).length,description=restrictedRoles?'':label(row.source==='formulas'?presentationText(row,'description',form||activeForm(row)):r.description)||r.notes,conditions=label(row.source==='formulas'?presentationText(row,'conditions',form||activeForm(row)):r.conditions);if(description)e.append(make('p',description));if(conditions&&!['formulas','transformations','inference'].includes(row.source))e.append(make('p',t('Условия: ','Conditions: ')+conditions));if(row.source==='quantities'&&r.dimension){e.append(make('p',t('Размерность: ','Dimension: ')+r.dimension));const conversions=usConversions(row);if(conversions)e.append(conversions);}const components=form?.components||r.components;if(row.source==='formulas'&&components?.length){const d=make('details');d.append(make('summary',t('Компоненты · ','Components · ')+components.length));const list=make('ul');const seen=new Set();for(const c of components){const q=quantityIndex.get(c.ref_id);if(!q)continue;const ctx=usageContext(q,[c]),key=q.id+'|'+c.symbol+'|'+c.role;if(seen.has(key))continue;seen.add(key);const item=make('li');const display=unvector(c.symbol)||ctx.symbol,componentName=c.context_name?notationName(c.context_name):roleLabel(q,c);item.append(post?button(display+' · '+componentName,()=>navigateComponent(row,[c],form||activeForm(row),display,item),'component-reference'):make('span',display+' · '+componentName));if(q.subject==='physics'){const u=unitView(q,ctx.usageRole);if(u)item.append(u);}list.append(item);}d.firstElementChild.textContent=t('Компоненты · ','Components · ')+seen.size;d.append(list);e.append(d);}if(hist.h.notes||(!post&&hist.credits.length)||(hist.topics||[]).length||(hist.h.events||[]).length){const d=make('details');d.append(make('summary',t('История знания','History of knowledge')));if(hist.h.notes)d.append(make('p',hist.h.notes));if(hist.date)d.append(make('p',dateText(hist.date),'caption'));for(const c of post?[]:hist.credits){const p=make('p');p.append(button(personName(c.person_id),()=>openAuthor(c.person_id),'small-btn'),document.createTextNode(' · '+c.role+(c.year?' · '+c.year:'')));if(c.source_url&&/^https:\/\//.test(c.source_url)){const a=make('a',t('Источник','Source'));a.href=c.source_url;a.target='_blank';a.rel='noopener';p.append(document.createTextNode(' · '),a)}d.append(p);}for(const topic of hist.topics){const date=dateText(topic.date);d.append(make('p',label(topic.name)+(date?' · '+date:''),'caption'));}for(const ev of hist.h.events||[])d.append(make('p',dateText(ev),'caption'));e.append(d);}const f=form||activeForm(row);if(row.source==='formulas'){
 if(f?.id!=='source')e.append(make('p',label(f.name),'caption'));
 if(conditions&&f?.condition_scope!=='replace')e.append(make('p',t('Условия: ','Conditions: ')+conditions));
 const formConditions=label(f?.conditions);
 if(formConditions&&(f?.condition_scope==='replace'||formConditions!==conditions))e.append(make('p',formConditions,'caption'));
 const alternatives=post?distinctFormAlternatives(row,f):[];
 if(alternatives.length){
  const more=make('details',null,'law-variants');
  more.append(make('summary',t('Другие записи','Other forms')+' · '+alternatives.length));
  // Defer building hidden math, especially on posts with several long variants.
  more.addEventListener('toggle',()=>{
   if(!more.open||more.children.length>1)return;
   for(const variant of alternatives){
    const b=button(label(variant.name),()=>openPost(row,b,true,null,variant),'component-reference');
    b.dataset.form=variant.id;
    const zone=make('div',null,'formula-zone');
    renderFormula(row,zone,variant,true);
    more.append(b,zone);
    if(variant.conditions)more.append(make('p',label(variant.conditions),'caption'));
   }
   settle(more);
  });
  e.append(more);
 }
}if(post)relatedContent(row,e);if(row.source==='quantities')e.append(relatedLaws(row,context));
 // Scene availability is resolved by the canonical law and current presentation.
 if(post&&row.source==='formulas'&&etudes&&gradeVisible(row)&&f?.id){
  const sceneContext={registry:etudes.bindings,source:row.source,id:row.id,visible:true,formId:f.id,unitSystem:filter.unit_sys,lang:state.lang};
  globalThis.ProjectionSceneBundle.load('handbook-adapter.mjs').then(m=>{if(e.isConnected)m.attachHandbookScene(e,sceneContext)}).catch(()=>{});
 }
 return e;}
