let etudes=null,etudesLoadError=false,studyEntries=[],studyShelfSignature='';
function updateFeedCount(){
 $('count').textContent=(hits.length+shelfEntries.length+studyEntries.length)+' '+t('записей','records')+' · '+(filter.unit_sys==='CGS'?t('СГС','CGS'):t('СИ','SI'));
}
function renderStudyShelf(records,oldScroll=$('feed').querySelector('.etude-track')?.scrollLeft||0){
 const feed=$('feed');$('etudeShelf')?.remove();
 studyEntries=records;
 const signature=JSON.stringify(studyEntries.map(r=>r.key)),preserve=signature===studyShelfSignature;studyShelfSignature=signature;
 const unavailable=!studyEntries.length&&filter.type==='etudes'&&filter.unit_sys!=='SI';
 const failed=etudesLoadError&&groupVisible('physics')&&subjects.has('physics')&&filter.unit_sys==='SI'&&['all','etudes'].includes(filter.type)&&!author&&view==='feed';
 if(!studyEntries.length&&!unavailable&&!failed)return;
 const shelf=make('section',null,'etude-shelf');shelf.id='etudeShelf';shelf.setAttribute('aria-label',t('Этюды','Études'));
 shelf.append(make('h2',t('Этюды','Études'),'collection-heading'));
 if(unavailable)shelf.append(make('p',t('Этюды пока доступны только в СИ.','Études are currently available only in SI.'),'caption'));
 else if(failed)shelf.append(make('p',t('Не удалось загрузить этюды.','Could not load études.'),'caption'),button(t('Перезагрузить страницу','Reload page'),()=>location.reload(),'small-btn'));
 else{
  shelf.append(studyPreviews(studyEntries));
 }
 // Place after two knowledge posts, or after the last if the filtered queue is shorter.
 feed.insertBefore(shelf,feed.children[2]||null);
 if(preserve){const track=shelf.querySelector('.etude-track');if(track)track.scrollLeft=oldScroll;}
}
function studyPreviews(records,context=null){
 const track=make('div',null,'etude-track');
 track.tabIndex=0;
 track.setAttribute('aria-label',t('Горизонтальная подборка этюдов','Horizontal étude collection'));
 track.append(...records.map(row=>card(row,false,context)));
 wireHorizontalTrack(track);
 return track;
}
function relatedStudies(law,form){
 if(!etudes?.bindings[law.id]||!gradeVisible(law)||!availableForms(law).some(f=>f.id===form.id))return [];
 const bindings=etudes.selectScenes({registry:etudes.bindings,source:law.source,id:law.id,
  visible:true,formId:form.id,unitSystem:filter.unit_sys});
 return etudes.studies.filter(row=>gradeVisible(row)&&bindings.some(b=>studyBindingMatches(row,b)));
}
function appendRelatedStudies(container,law,form){
 const studies=relatedStudies(law,form);
 if(!studies.length)return;
 const shelf=make('section',null,'etude-shelf');
 shelf.append(make('h2',t('Связанные этюды','Related studies'),'collection-heading'),
  studyPreviews(studies,{studies,law,form}));
 container.append(shelf);
}
function studyLinks(row,context=null){
 return etudes.links(row.sceneId,id=>{
  const law=lawIndex.get('formulas:'+id);
  if(!law||!gradeVisible(law))return null;
  if(context?.law===law)return {source:law.source,visible:true,unitSystem:filter.unit_sys,
   formIds:[context.form.id],weight:relevanceWeight(law)};
  if(!schoolTopicMatches(law,view!=='favorites'))return null;
  const form=activeForm(law);
  if(!form)return null;
  return {source:law.source,visible:true,unitSystem:filter.unit_sys,
   formIds:etudes.bindings[id].some(b=>b.sceneId===row.sceneId&&!b.forms.includes('source'))?availableForms(law).map(f=>f.id):[form.id],weight:relevanceWeight(law)};
 }).filter(b=>studyBindingMatches(row,b));
}
function studyBindingMatches(row,b){return b.sceneId===row.sceneId&&(!row.phenomenon||b.phenomenon===row.phenomenon)&&(!row.shape||!b.shape||b.shape===row.shape)}
function staticStudies(){
 const index=new Map(rows.map(r=>[r.key,r]));
 return knowledgePosts().filter(p=>p.scene?.kind==='diagram'||p.scene?.triangles||p.scene?.kind==='angle_pairs'||p.static_series).flatMap(post=>{
  const groups=post.groups.map(g=>({...g,members:g.rules.map(ref=>index.get(ref.source+':'+ref.id))
   .filter(r=>r&&gradeVisible(r)&&matchesContentView(r)&&schoolTopicMatches(r,!author&&view!=='favorites'))})).filter(g=>g.members.length);
  const members=groups.flatMap(g=>g.members);
  if(!members.length)return [];
  return [{source:'etudes',key:'etudes:'+post.id,id:post.id,level:'etude',subject:members[0].subject,
   series:{post,groups},weight:Math.max(...members.map(relevanceWeight)),
   raw:{name:post.name,domains:members.flatMap(r=>[...rowDomains(r)]),feed_priority:Math.min(...members.map(feedPriority)),
    description:['Études Etudes Этюды',label(post.description),...groups.map(g=>label(g.name)),...members.flatMap(r=>[r.id,title(r),...(post.scene?.kind==='diagram'?[category(r),label(r.raw.description),r.raw.expression]:[])])].join(' ')}}];
 });
}
function fixedTriangle(scene,rule,figure){
 const layout={points:scene.configurations[rule.configuration].points,
  names:Object.fromEntries(scene.vertices.map(v=>[v.id,v.label])),
  offsets:Object.fromEntries(scene.vertices.map(v=>[v.id,v.offset]))};
 return geometryScene(scene,layout,rule,figure);
}
// Both pages follow the same displacement, including the release animation.
function pageTrack(node,axis,neighbor,commit){
 let other=null,side=0,offset=0,finishing=false;
 const transform=v=>'translate'+axis+'('+v+'px)';
 const size=()=>axis==='X'?node.offsetWidth:node.offsetHeight;
 function reset(){
  other?.remove();other=null;side=offset=0;finishing=false;node.style.transform='';
 }
 function prepare(d){
  if(side===d)return;
  reset();side=d;other=neighbor(d);
  if(!other)return;
  other.inert=true;other.classList.add('study-neighbor');
  node.after(other);settle(other);
 }
 function drag(delta){
  if(finishing||!motionEnabled(node))return;
  if(!delta){reset();return}
  prepare(-Math.sign(delta));
  const limit=other?size():20;
  offset=Math.max(-limit,Math.min(limit,delta));
  node.style.transform=transform(offset);
  if(other)other.style.transform=transform(offset+side*size());
 }
 function finish(d){
  if(finishing)return;
  if(!motionEnabled(node)||Math.abs(d)>1){reset();if(d&&neighbor(d))commit(d);return}
  if(d)prepare(d);
  if(!other)d=0;
  if(!offset&&!d){reset();return}
  finishing=true;
  const length=size(),end=-d*length;
  const opts={duration:Math.max(80,210*Math.abs(end-offset)/length),easing:'cubic-bezier(.2,.7,.25,1)',fill:'forwards'};
  const slide=(n,x)=>n.animate([{transform:transform(offset+x)},{transform:transform(end+x)}],opts);
  if(other)slide(other,side*length);
  const animation=slide(node,0);
  animation.onfinish=()=>{
   animation.cancel();reset();
   if(node.isConnected&&d)commit(d);
  };
 }
 return {drag,finish};
}
function studyTrack(el,index,context=null){
 return pageTrack(el,'Y',d=>{
  const row=(context?.studies||studyEntries)[index+d];
  if(!row)return null;
  const next=card(row,true,context);
  next.previewOnly=true;
  const back=postBack.cloneNode(true);
  (next.querySelector('.series > header')||next).prepend(back);
  return next;
 },d=>{if(opened?.node===el)changeStudy(index+d,el.studySession)});
}
// Permute both triangles together. Preserve right-angle vertices and discard
// permutations that only reorder the same set of givens.
function triangleVariants(scene,rule){
 const cfg=scene.configurations[rule.configuration],objects=scene.objects;
 const fixed=new Set(cfg.right_angles.map(id=>objects.find(o=>o.id===id).points[1]));
 const seen=new Set(),variants=[];
 for(const order of [[0,1,2],[1,2,0],[2,0,1],[0,2,1],[2,1,0],[1,0,2]]){
  const vertices=new Map(scene.triangles.flatMap(ids=>ids.map((v,i)=>[v,ids[order[i]]])));
  if([...fixed].some(v=>vertices.get(v)!==v))continue;
  const map=id=>{
   const obj=objects.find(o=>o.id===id),points=obj.points.map(v=>vertices.get(v));
   return objects.find(o=>o.kind===obj.kind&&(o.kind==='angle'?o.points[1]===points[1]:o.points.every(v=>points.includes(v)))).id;
  };
  const givens=rule.givens.map(g=>({...g,objects:g.objects.map(map)}));
  const key=givens.flatMap(g=>g.objects).sort().join('|');
  if(!seen.has(key)){seen.add(key);variants.push({...rule,givens})}
 }
 return variants;
}
function seriesPosition(count,page){
 const nav=make('div',null,'series-position');
 nav.setAttribute('role','status');
 for(let i=0;i<count;i++){
  const dot=make('span',null,'series-dot');dot.setAttribute('aria-hidden','true');
  dot.classList.toggle('active',i===page);nav.append(dot);
 }
 nav.setAttribute('aria-label',t('Модель ','Model ')+(page+1)+' / '+count);
 return nav;
}
// One layout and one pair of navigation axes for every construction renderer.
function seriesLayout(el,row,move,contextClass='series-contexts',context=null){
 const header=make('header'),bar=make('div',null,'series-bar'),stage=make('div',null,'series-stage');
 const body=make('section',null,'series-body'),contexts=make('nav',null,contextClass);
 const records=context?.studies||studyEntries,index=records.findIndex(r=>r.key===row.key);
 header.append(make('h1',title(row)),el.querySelector('.heart'));
 stage.setAttribute('aria-live','polite');stage.tabIndex=0;
 function arrow(axis,d,text,name,cls){
  const b=button(text,()=>move(axis,d),cls);
  b.setAttribute('aria-label',name);return b;
 }
 const left=arrow('x',-1,'‹',t('Предыдущая модель','Previous model'),'series-arrow series-prev');
 const right=arrow('x',1,'›',t('Следующая модель','Next model'),'series-arrow series-next');
 // These buttons are revealed by a mouse on their own edge, not by moving
 // anywhere over the model. The stage still accepts horizontal gestures.
 const leftEdge=make('div',null,'series-edge series-edge-left'),rightEdge=make('div',null,'series-edge series-edge-right');
 leftEdge.append(left);rightEdge.append(right);
 stage.append(body,leftEdge,rightEdge);
 const steps=make('nav',null,'series-steps');steps.setAttribute('aria-label',t('Этюды','Études'));
 for(const d of [-1,1]){
  const b=arrow('y',d,d<0?'↑':'↓',d<0?t('Предыдущая сцена','Previous scene'):t('Следующая сцена','Next scene'),'series-step');
  b.disabled=!records[index+d];steps.append(b);
 }
 el.className='study-view series';el.replaceChildren(header,bar,stage,contexts,steps);
 return {body,stage,contexts,index,position(count,page){
  bar.replaceChildren(seriesPosition(count,page));
  left.disabled=page===0;right.disabled=page===count-1;
 }};
}
function seriesPage(container,name,model,context){
 container.replaceChildren(make('h2',name,'series-model-title'),model,context);
}
function seriesContext(formula,description,root=make('div')){
 root.classList.add('series-context-info');
 root.append(formula,make('span',description,'series-context-description caption'));
 return root;
}
function triangleSeries(el,row,context){return constructionSeries(el,row,context)}
function constructionSeries(el,row,context){
 const {post,groups}=row.series,scene=post.scene,anglePairs=scene.kind==='angle_pairs';
 const variantsFor=anglePairs?anglePairVariants:triangleVariants;
 const figureFor=anglePairs?anglePairScene:fixedTriangle;
 const formulaFor=rule=>anglePairs?anglePairFormula(scene,rule):geometryPremises(scene,rule).join(' · ')+' ⇒ '+rule.conclusion;
 const previewFor=rule=>anglePairs?anglePairFormula(scene,rule):geometryPremises(scene,rule).join(', ');
 const {body,stage,contexts,index,position}=seriesLayout(el,row,move,undefined,context);
 const selected=new Map();
 let page=0;
 function move(axis,d){trackFor(axis).finish(d)}
 const vertical=studyTrack(el,index,context);
 const variants=new Map(groups.flatMap(g=>g.members.map(r=>[r.id,variantsFor(scene,r.raw)])));
 const chosen=i=>selected.get(groups[i].id)||variants.get(groups[i].members[0].id)[0];
 if(anglePairs&&typeof filter!=='undefined'&&filter.search){
  const hit=groups[0].members.find(m=>normalizeSearch(title(m)).includes(normalizeSearch(filter.search)));
  if(hit)selected.set(groups[0].id,variants.get(hit.id)[0]);
 }
 function paint(container,rule,i=page){
  const given=make('div',formulaFor(rule),'series-given');
  seriesPage(container,label(groups[i].name),figureFor(scene,rule),seriesContext(given,label(rule.name)));
 }
 function choose(rule){
  selected.set(groups[page].id,rule);
  paint(body,rule);
  if(motionEnabled(el))for(const mark of body.querySelectorAll('.scene-highlight,[data-mark-for]')){
   mark.animate([{opacity:.25},{opacity:1,filter:'brightness(2)',strokeWidth:9},{opacity:1}],{duration:420});
  }
  for(const b of contexts.children){
   const active=b.dataset.rule===rule.id,choices=variants.get(b.dataset.rule);
   b.setAttribute('aria-pressed',String(active));
   b.nextRule=choices[active?(choices.indexOf(rule)+1)%choices.length:0];
   b.setAttribute('aria-label',label(b.nextRule.name)+' · '+previewFor(b.nextRule));
   const mini=figureFor(scene,b.nextRule);
   if(!anglePairs)mini.querySelector('svg').setAttribute('viewBox','8 12 174 148');
   b.replaceChildren(mini);
  }
 }
 function draw(){
  const group=groups[page];
  position(groups.length,page);
  contexts.setAttribute('aria-label',label(group.name));
  contexts.replaceChildren(...group.members.map(({id})=>{
   const b=button(null,()=>choose(b.nextRule),'series-thumb');
   b.dataset.rule=id;return b;
  }));
  choose(chosen(page));
 }
 const horizontal=pageTrack(body,'X',d=>{
  if(!groups[page+d])return null;
  const next=make('section',null,'series-body');paint(next,chosen(page+d),page+d);return next;
 },d=>{page+=d;draw()});
 const trackFor=axis=>axis==='y'?vertical:horizontal;
 bindSceneNavigation(stage,move,(axis,delta)=>trackFor(axis).drag(delta));
 el.navigateScene=move;draw();
 return el;
}
function diagramSeries(el,row,context){
 const {groups}=row.series,selected=new Map();
 const {body,stage,contexts,index,position}=seriesLayout(el,row,move,undefined,context);
 el.classList.add('diagram-series');
 let page=0;
 const query=normalizeSearch(filter.search);
 if(query)for(const [i,g] of groups.entries()){
  const hit=g.members.find(m=>[title(m),m.raw.expression,label(m.raw.description)].some(v=>normalizeSearch(v).includes(query)));
  if(hit){page=i;selected.set(i,hit);break}
 }
 function paint(container,i){
  const g=groups[i],m=selected.get(i)||g.members[0];
  const formula=button(m.raw.expression,()=>openPost(m,formula),'series-given diagram-link');
  formula.setAttribute('aria-label',title(m)+' · '+m.raw.expression);
  const caption=(title(m)===label(g.name)?'':title(m)+' · ')+label(m.raw.description);
  seriesPage(container,label(g.name),diagramScene(g,m),seriesContext(formula,caption));
 }
 function draw(){
  const g=groups[page];position(groups.length,page);
  paint(body,page);
  contexts.replaceChildren();
  contexts.setAttribute('aria-label',label(g.name));
  if(g.members.length===1)return;
  for(const m of g.members){
   const b=button(null,()=>{
    selected.set(page,m);paint(body,page);
    for(const n of contexts.children)n.setAttribute('aria-pressed',String(n===b));
   },'series-thumb');
   b.dataset.rule=m.id;b.setAttribute('aria-label',category(m)+' · '+title(m));
   b.setAttribute('aria-pressed',String(m===(selected.get(page)||g.members[0])));
   const short=g.rules.find(r=>r.id===m.id).caption;
   b.append(diagramScene(g,m),make('span',short?label(short):g.members.every(x=>x.raw.kind===m.raw.kind)?title(m).split(' ')[0]:category(m)));contexts.append(b);
  }
 }
 const vertical=studyTrack(el,index,context);
 const horizontal=pageTrack(body,'X',d=>{
  if(!groups[page+d])return null;
  const next=make('section',null,'series-body');paint(next,page+d);return next;
 },d=>{page+=d;draw()});
 const track=axis=>axis==='y'?vertical:horizontal;
 function move(axis,d){track(axis).finish(d)}
 bindSceneNavigation(stage,move,(axis,delta)=>track(axis).drag(delta));
 el.navigateScene=move;draw();return el;
}
function studyRecords(){
 const geometry=staticStudies();
 const circuit=circuitStudy(rows);if(circuit)geometry.push(circuit);
 if(!etudes||filter.unit_sys!=='SI')return geometry;
 const sceneLinks=new Map();
 return geometry.concat(etudes.studies.flatMap(row=>{
  if(!sceneLinks.has(row.sceneId))sceneLinks.set(row.sceneId,studyLinks({sceneId:row.sceneId}));
  const links=sceneLinks.get(row.sceneId).filter(b=>studyBindingMatches(row,b));
  const laws=links.map(l=>lawIndex.get('formulas:'+l.lawId));
  const classified=Object.values(etudes.bindings).some(bs=>bs.some(b=>studyBindingMatches(row,b)));
  if(classified&&!laws.length)return [];
  const weight=row.raw.min_grade!=null?classWeight(row.raw.min_grade,filter.grade||'all'):laws.length?Math.max(...links.map(l=>l.weight)):ProjectionContentPolicy.school.unclassified_weight;
  const priorities=laws.map(feedPriority);
  const tags=topicDefs().filter(tag=>tag.group==='physics'&&row.raw.domains.some(d=>tag.allowed.has(d)));
  const raw={...row.raw,description:['Études Etudes Этюды',label(row.raw.description),...row.raw.name,...tags.map(tag=>tag.name),...laws.map(title)].join(' '),
   feed_priority:row.raw.feed_priority??(priorities.length?Math.min(...priorities):undefined)};
  return [{...row,raw,weight}];
 }));
}
// Scene changes replace the current history entry. The original shelf stays mounted.
function changeStudy(index,session){
 const frame=opened,row=(frame?.context?.studies||studyEntries)[index];
 if(!row||frame?.row.source!=='etudes'||row.key===frame.key)return;

 const node=card(row,true,frame.context);
 if(row.series||row.circuitPairs)session?.playback.enter(row.id);
 node.studySession=session;
 Object.assign(frame,{node,row,key:row.key,scroll:0,focus:null});
 (node.querySelector('.series > header')||node).prepend(postBack);
 postContent.replaceChildren(node);settle(node);
 postLayer.setAttribute('aria-label',title(row));
 window.history.replaceState({...window.history.state,projectionPost:row.key},'');
 postBack.focus({preventScroll:true});
}
// Context and formula ranks use a stable, profile-relative order. Unlike
// feed sampling, equal relevance keeps registered order; selection is not rank.
function rankStudyItems(items,grade=filter.grade||'all'){
 return grade==='all'?items:items.slice().sort((a,b)=>(b.weight??0)-(a.weight??0));
}
function studyLawEntries(groups,resolve){
 const index=new Map();
 for(const group of groups)for(const fn of group.functions)for(const ref of fn.laws){
  const {lawId,formId}=ref,key=lawId+':'+formId;
  let entry=index.get(key);
  if(!entry){
   const pair=resolve(lawId,formId);if(!pair)continue;
   entry={...pair,contexts:[],objects:new Set()};index.set(key,entry);
  }
  if(!entry.contexts.includes(group.contextId))entry.contexts.push(group.contextId);
  if(ref.phenomenon==='compare'&&ref.objects)entry.objects.add(ref.objects);
 }
 return [...index.values()];
}
function studyPost(el,row,context){
 const heart=el.querySelector('.heart'),laws=make('div',null,'study-laws'),summary=make('span',null,'study-summary');
 el.className='study-view';
 const loading=make('p',t('Загрузка…','Loading…'));
 el.replaceChildren(loading);
 const description=make('section',null,'study-overview');
 description.append(laws);
 const records=context?.studies||studyEntries;
 const index=records.findIndex(r=>r.key===row.key);
 const vertical=studyTrack(el,index,context);
 heart.slot='favorite';description.slot='description';summary.slot='summary';
 const labels={period:['Период','Period'],path:['Траектория','Path'],measure:['Высота','Height'],forces:['Силы','Forces'],
  energy:['Энергия','Energy'],speed:['Скорость','Speed'],acceleration:['Ускорение','Acceleration'],
  rotation:['Вращение','Rotation'],radius:['Радиус','Radius'],torque:['Момент силы','Torque'],
  impulse:['Импульс','Momentum'],distance:['Расстояние','Distance'],change:['Изменение','Change']};
 let groups,renderedGroups,entries=[],selectedContexts=new Set(),lawWidth=0;
 const linked=studyLinks(row,context);
 function zones(phenomenon,graphs,shape){
  groups=etudes.zones(row.sceneId,phenomenon,graphs,linked,rankStudyItems,shape);
  return groups;
 }
 function onSelection({contextId,selected,page}){
  selectedContexts=new Set(selected);
  if(renderedGroups!==groups){
   renderedGroups=groups;lawWidth=0;
   entries=studyLawEntries(groups,(lawId,formId)=>{
    const law=lawIndex.get('formulas:'+lawId),form=law&&activeForm(law,true,{id:formId});
    return form&&form.id===formId?{law,form}:null;
   });
   laws.replaceChildren();
   for(const entry of entries){
    const {law,form,contexts,objects}=entry;
    const link=make('div',null,'study-law');
    Object.assign(link.dataset,{lawId:law.id,formId:form.id,contexts:contexts.join(' '),context:contexts[0]});
    const name=(objects.size?[...objects].join(', ')+' · ':'')+(label(presentationText(law,'name',form))||law.id);
    // Hint the first applicable context in tile order (an already active one
    // if present); the formula never changes the graph/layer by itself.
    const pick=button(null,()=>{
     const target=contexts.find(c=>selectedContexts.has(c))||contexts[0];
     el.querySelector('projection-scene-player')?.control?.hintContext(target);
    },'law-pick');
    pick.setAttribute('aria-label',name+' · '+t('Показать контекст','Show context'));
    const zone=make('div',null,'formula-zone');renderFormula(law,zone,form,false);
    pick.append(zone,make('span',name));
    const go=button('›',()=>openPost(law,go,true,null,form),'law-open');
    go.setAttribute('aria-label',t('Открыть закон: ','Open law: ')+name);
    link.append(pick,go);laws.append(link);entry.node=link;
   }
   if(!entries.length)laws.append(make('p',t('Нет связанных формул','No linked formulas'),'caption'));
  }
  // Rows stay mounted and preserve order, scroll and keyboard focus while
  // context tiles are toggled. Only applicability/background changes.
  const active=entries.filter(entry=>{
   const on=entry.contexts.some(c=>selectedContexts.has(c));
   entry.node.dataset.active=String(on);return on;
  });
  summary.replaceChildren();
  if(!active.length)summary.append(make('span',labels[contextId][state.lang==='en'?1:0]+' · '+t('Описание','Description')));
  for(const {law,form} of active.slice(page*2,page*2+2)){
   const zone=make('span',null,'formula-zone');renderFormula(law,zone,form,false);summary.append(zone);
  }
  if(laws.isConnected){
   if(laws.offsetWidth&&laws.offsetWidth!==lawWidth){lawWidth=laws.offsetWidth;settle(laws)}
   settle(summary);
  }
  return Math.ceil(active.length/2);
 }
 globalThis.ProjectionSceneBundle.load('player.mjs').then(({createPlayer,createSession})=>{
  const session=el.studySession??=createSession();
  const player=createPlayer({sceneId:row.sceneId,studyId:row.id,phenomenon:row.phenomenon,shape:row.shape,session,
   feedOrder:records.map(title),current:index,initialLaw:context?.law?.id,
   previewOnly:el.previewOnly,vertical,zones,onSelection,contextLabel:id=>t(...labels[id])});
  player.append(heart,summary,description);
  const back=el.querySelector('.post-back');if(back)player.prepend(back);
  loading.replaceWith(player);
  if(player.isConnected&&!el.previewOnly)postBack.focus({preventScroll:true});
 }).catch(()=>{loading.textContent=t('Сцена недоступна','Scene unavailable')});
}
function staticSeries(el,row,context){
 const members=row.series.groups.flatMap(g=>g.members);
 const {body,stage,contexts:footer,index,position}=seriesLayout(el,row,move,undefined,context);
 let page=0;
 function paint(container,member){
  seriesPage(container,title(member),knowledgeMemberProjection(member),make('p',label(row.series.post.description),'series-context-description caption'));
 }
 function draw(){
  const member=members[page];
  paint(body,member);
  footer.replaceChildren(button(t('Открыть знание','Open knowledge'),()=>openPost(member,footer.firstChild),'component-reference'));
  position(members.length,page);settle(body);
 }
 const vertical=studyTrack(el,index,context);
 const horizontal=members.length>1?pageTrack(body,'X',d=>{
  if(!members[page+d])return null;
  const next=make('section',null,'series-body');paint(next,members[page+d]);return next;
 },d=>{if(members[page+d]){page+=d;draw()}}):null;
 const trackFor=axis=>axis==='y'?vertical:horizontal;
 function move(axis,d){trackFor(axis)?.finish(d)}
 bindSceneNavigation(stage,move,(axis,delta)=>trackFor(axis)?.drag(delta));
 el.navigateScene=move;draw();
 return el;
}
function studyCoverContent(row){
 if(row.circuitPairs)return circuitDiagram('series',row.circuitPairs[0]);
 if(!row.series)return etudes.stillPoster(row,title(row));
 const {post,groups}=row.series,g=groups[0],member=g.members[0];
 if(post.static_series)return knowledgeMemberProjection(member);
 if(post.scene.kind==='diagram')return diagramScene(g,member);
 return (post.scene.kind==='angle_pairs'?anglePairScene:fixedTriangle)(post.scene,member.raw);
}
function studyCard(el,top,row,post,context){
 if(post&&row.circuitPairs)return circuitSeries(el,row,context);
 if(post&&row.series?.post.static_series)return staticSeries(el,row,context);
 if(post&&row.series?.post.scene?.kind==="diagram")return diagramSeries(el,row,context);
 if(post&&row.series)return row.series.post.scene.kind==='angle_pairs'?constructionSeries(el,row,context):triangleSeries(el,row,context);
 if(post){studyPost(el,row,context);return el}
 el.classList.add('study');
 const name=title(row);
 const heading=button(name,()=>openPost(row,heading,true,context),'knowledge-title');
 top.prepend(heading);
 if(row.series||row.circuitPairs){
  const cover=button(null,()=>openPost(row,cover),'study-stage series-cover');
  cover.setAttribute('aria-label',name);
  cover.append(studyCoverContent(row));
  el.append(cover);return el;
 }
 top.append(make('span',t('Этюд · СИ','Study · SI'),'caption'));
 el.append(etudes.preview(row,name,e=>openPost(row,e.currentTarget,true,context),t));
 return el;
}
