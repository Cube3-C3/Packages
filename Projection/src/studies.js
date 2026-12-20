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
  const track=make('div',null,'etude-track');track.tabIndex=0;track.setAttribute('aria-label',t('Горизонтальная подборка этюдов','Horizontal étude collection'));
  track.append(...studyEntries.map(row=>card(row)));shelf.append(track);wireHorizontalTrack(track);
 }
 // Place after two knowledge posts, or after the last if the filtered queue is shorter.
 feed.insertBefore(shelf,feed.children[2]||null);
 if(preserve){const track=shelf.querySelector('.etude-track');if(track)track.scrollLeft=oldScroll;}
}
function studyLinks(row){
 return etudes.links(row.sceneId,id=>{
  const law=lawIndex.get('formulas:'+id);
  if(!law||!gradeVisible(law)||!schoolTopicMatches(law,view!=='favorites'))return null;
  const form=activeForm(law);
  if(!form)return null;
  return {source:law.source,visible:true,unitSystem:filter.unit_sys,
   formIds:etudes.bindings[id].some(b=>b.sceneId===row.sceneId&&!b.forms.includes('source'))?availableForms(law).map(f=>f.id):[form.id],weight:relevanceWeight(law)};
 });
}
function staticStudies(){
 const index=new Map(rows.map(r=>[r.key,r]));
 return knowledgePosts().filter(p=>p.scene?.triangles||p.static_series).flatMap(post=>{
  const groups=post.groups.map(g=>({...g,members:g.rules.map(ref=>index.get(ref.source+':'+ref.id))
   .filter(r=>r&&gradeVisible(r)&&matchesContentView(r)&&schoolTopicMatches(r,!author&&view!=='favorites'))})).filter(g=>g.members.length);
  const members=groups.flatMap(g=>g.members);
  if(!members.length)return [];
  return [{source:'etudes',key:'etudes:'+post.id,id:post.id,level:'etude',subject:members[0].subject,
   series:{post,groups},weight:Math.max(...members.map(relevanceWeight)),
   raw:{name:post.name,domains:members.flatMap(r=>[...rowDomains(r)]),feed_priority:Math.min(...members.map(feedPriority)),
    description:['Études Etudes Этюды',label(post.description),...groups.map(g=>label(g.name)),...members.flatMap(r=>[r.id,title(r)])].join(' ')}}];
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
  node.after(other);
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
function studyTrack(el,index){
 return pageTrack(el,'Y',d=>{
  const row=studyEntries[index+d];
  if(!row)return null;
  const next=card(row,true);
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
function triangleSeries(el,row){
 const {post,groups}=row.series,scene=post.scene,heart=el.querySelector('.heart');
 const header=make('header'),stage=make('div',null,'series-stage'),bar=make('div',null,'series-bar');
 const contexts=make('nav',null,'series-contexts'),section=make('h2');
 const index=studyEntries.findIndex(r=>r.key===row.key);
 const selected=new Map();
 let page=0;
 function move(axis,d){trackFor(axis).finish(d)}
 function arrow(axis,d,text,name){
  const b=button(text,()=>move(axis,d),'series-arrow');
  b.setAttribute('aria-label',name);return b;
 }
 const left=arrow('x',-1,'‹',t('Предыдущий подраздел','Previous section'));
 const right=arrow('x',1,'›',t('Следующий подраздел','Next section'));
 const labelBox=make('div',null,'series-label');labelBox.append(section);
 bar.append(left,labelBox,right);
 header.append(make('h1',title(row)),heart);
 const controls=make('nav',null,'series-steps');
 for(const d of [-1,1]){
  const b=arrow('y',d,d<0?'↑':'↓',d<0?t('Предыдущая сцена','Previous scene'):t('Следующая сцена','Next scene'));
  b.disabled=!studyEntries[index+d];controls.append(b);
 }
 el.className='study-view series';
 el.replaceChildren(header,bar,stage,contexts,controls);
 stage.setAttribute('aria-live','polite');stage.tabIndex=0;
 const vertical=studyTrack(el,index);
 const body=make('div',null,'series-body');
 stage.append(body);
 const variants=new Map(groups.flatMap(g=>g.members.map(r=>[r.id,triangleVariants(scene,r.raw)])));
 const chosen=i=>selected.get(groups[i].id)||variants.get(groups[i].members[0].id)[0];
 function paint(container,rule){
  const statement=make('h3',label(rule.name));
  const given=make('div',geometryPremises(scene,rule).join(' · ')+' ⇒ '+rule.conclusion,'series-given');
  container.replaceChildren(statement,fixedTriangle(scene,rule),given);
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
   b.setAttribute('aria-label',label(b.nextRule.name)+' · '+geometryPremises(scene,b.nextRule).join(', '));
   const mini=fixedTriangle(scene,b.nextRule);
   mini.querySelector('svg').setAttribute('viewBox','8 12 174 148');
   b.replaceChildren(mini);
  }
 }
 function draw(){
  const group=groups[page];
  section.textContent=label(group.name);
  labelBox.replaceChildren(section,seriesPosition(groups.length,page));
  left.disabled=!page;right.disabled=page===groups.length-1;
  contexts.setAttribute('aria-label',section.textContent);
  contexts.replaceChildren(...group.members.map(({id})=>{
   const b=button(null,()=>choose(b.nextRule),'series-thumb');
   b.dataset.rule=id;return b;
  }));
  choose(chosen(page));
 }
 const horizontal=pageTrack(body,'X',d=>{
  if(!groups[page+d])return null;
  const next=make('div',null,'series-body');paint(next,chosen(page+d));return next;
 },d=>{page+=d;draw()});
 const trackFor=axis=>axis==='y'?vertical:horizontal;
 bindSceneNavigation(stage,move,(axis,delta)=>trackFor(axis).drag(delta));
 el.navigateScene=move;draw();
 return el;
}
function studyRecords(){
 const geometry=staticStudies();
 const circuit=circuitStudy(rows);if(circuit)geometry.push(circuit);
 if(!etudes||filter.unit_sys!=='SI')return geometry;
 return geometry.concat(etudes.studies.flatMap(row=>{
  const links=studyLinks(row);
  const laws=links.map(l=>lawIndex.get('formulas:'+l.lawId));
  const classified=Object.values(etudes.bindings).some(bs=>bs.some(b=>b.sceneId===row.sceneId));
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
 const frame=opened,row=studyEntries[index];
 if(!row||frame?.row.source!=='etudes'||row.key===frame.key)return;

 const node=card(row,true);
 if(row.series||row.circuitPairs)session?.playback.enter(row.id);
 node.studySession=session;
 Object.assign(frame,{node,row,key:row.key,scroll:0,focus:null});
 (node.querySelector('.series > header')||node).prepend(postBack);
 postContent.replaceChildren(node);
 postLayer.setAttribute('aria-label',title(row));
 window.history.replaceState({...window.history.state,projectionPost:row.key},'');
 postBack.focus({preventScroll:true});
}
function studyPost(el,row){
 const heart=el.querySelector('.heart'),laws=make('div',null,'study-laws'),summary=make('span',null,'study-summary');
 el.className='study-view';
 const loading=make('p',t('Загрузка…','Loading…'));
 el.replaceChildren(loading);
 const description=make('section',null,'study-overview');
 description.append(laws);
 const index=studyEntries.findIndex(r=>r.key===row.key);
 const vertical=studyTrack(el,index);
 heart.slot='favorite';description.slot='description';summary.slot='summary';
 const labels={period:['Период','Period'],path:['Траектория','Path'],measure:['Высота','Height'],forces:['Силы','Forces'],
  energy:['Энергия','Energy'],speed:['Скорость','Speed'],acceleration:['Ускорение','Acceleration'],
  rotation:['Вращение','Rotation'],radius:['Радиус','Radius'],torque:['Момент силы','Torque'],
  impulse:['Импульс','Momentum'],distance:['Расстояние','Distance'],change:['Изменение','Change']};
 const rank=items=>relevanceActive()?weightedSequence(items,
  x=>x.weight??ProjectionContentPolicy.school.unclassified_weight,x=>x.key):items;
 let groups;
 function zones(phenomenon,graphs,shape){
  groups=etudes.zones(row.sceneId,phenomenon,graphs,studyLinks(row),rank,shape);
  return groups;
 }
 function onSelection({contextId,functionId,selected,page}){
  // The chosen graph comes first, then the other laws for the highlighted layers.
  const functions=groups.filter(g=>selected.has(g.contextId)).flatMap(g=>g.functions);
  const primary=functions.find(g=>g.id===functionId&&g.mode===contextId);
  const ordered=[primary,...functions.filter(g=>g!==primary)].filter(Boolean);
  const seen=new Set(),entries=[];
  laws.replaceChildren();summary.replaceChildren();
  for(const g of ordered)for(const {lawId,formId,objects,phenomenon} of g.laws){
   const law=lawIndex.get('formulas:'+lawId),form=law&&activeForm(law,true,{id:formId});
   if(!form||form.id!==formId||seen.has(lawId))continue;
   seen.add(lawId);
   const link=make('div',null,'study-law');
   Object.assign(link.dataset,{lawId,formId});
   const name=(phenomenon==='compare'&&objects?objects+' · ':'')+(label(presentationText(law,'name',form))||law.id);
   const pick=button(null,()=>el.querySelector('projection-scene-player').control.select(g.id),'law-pick');
   pick.setAttribute('aria-pressed',String(g===primary));
   const zone=make('div',null,'formula-zone');
   renderFormula(law,zone,form,false);
   const short=Array.from(name);
   pick.append(zone,make('span',short.length>25?short.slice(0,24).join('')+'…':name));
   const go=button('›',()=>openPost(law,go,true,null,form),'law-open');
   go.setAttribute('aria-label',name);
   link.append(pick,go);
   laws.append(link);entries.push({law,form});
  }
  if(!entries.length){
   laws.append(make('p',t('Нет связанных формул','No linked formulas'),'caption'));
   summary.append(make('span',labels[contextId][state.lang==='en'?1:0]+' · '+t('Описание','Description')));
  }
  for(const {law,form} of entries.slice(page*2,page*2+2)){
   const zone=make('span',null,'formula-zone');
   renderFormula(law,zone,form,false);summary.append(zone);
  }
  if(laws.isConnected){settle(laws);settle(summary)}
  return Math.ceil(entries.length/2);
 }
 globalThis.ProjectionSceneBundle.load('player.mjs').then(({createPlayer,createSession})=>{
  const session=el.studySession??=createSession();
  const player=createPlayer({sceneId:row.sceneId,studyId:row.id,phenomenon:row.phenomenon,shape:row.shape,session,
   feedOrder:studyEntries.map(title),current:studyEntries.findIndex(r=>r.key===row.key),
   previewOnly:el.previewOnly,vertical,zones,onSelection,contextLabel:id=>t(...labels[id])});
  player.append(heart,summary,description);
  const back=el.querySelector('.post-back');if(back)player.prepend(back);
  loading.replaceWith(player);
  if(player.isConnected&&!el.previewOnly)postBack.focus({preventScroll:true});
 }).catch(()=>{loading.textContent=t('Сцена недоступна','Scene unavailable')});
}
function staticSeries(el,row){
 const members=row.series.groups.flatMap(g=>g.members);
 const header=make('header'),stage=make('div',null,'series-stage'),bar=make('nav',null,'series-bar');
 const body=make('section',null,'series-body'),footer=make('nav',null,'series-contexts');
 header.append(make('h1',title(row)),el.querySelector('.heart'));
 el.className='study-view series';
 stage.tabIndex=0;stage.ariaLive='polite';stage.append(body);
 el.replaceChildren(header,bar,stage,footer);
 let page=0;
 function paint(container,member){
  container.replaceChildren(make('p',label(row.series.post.description),'caption'),knowledgeMemberProjection(member));
 }
 function draw(){
  const member=members[page];
  paint(body,member);
  footer.replaceChildren(button(title(member),()=>openPost(member,footer.firstChild),'component-reference'));
  labelBox.replaceChildren(seriesPosition(members.length,page));
  left.disabled=page===0;right.disabled=page===members.length-1;
  settle(body);
 }
 const vertical=studyTrack(el,studyEntries.indexOf(row));
 const horizontal=members.length>1?pageTrack(body,'X',d=>{
  if(!members[page+d])return null;
  const next=make('section',null,'series-body');paint(next,members[page+d]);return next;
 },d=>{if(members[page+d]){page+=d;draw()}}):null;
 const trackFor=axis=>axis==='y'?vertical:horizontal;
 const move=(axis,d)=>trackFor(axis)?.finish(d);
 const left=button('←',()=>move('x',-1),'series-arrow'),right=button('→',()=>move('x',1),'series-arrow');
 const labelBox=make('div',null,'series-label');bar.append(left,labelBox,right);
 bindSceneNavigation(stage,move,(axis,delta)=>trackFor(axis)?.drag(delta));
 el.navigateScene=move;draw();
 return el;
}
function studyCard(el,top,row,post){
 if(post&&row.circuitPairs)return circuitSeries(el,row);
 if(post&&row.series?.post.static_series)return staticSeries(el,row);
 if(post&&row.series)return triangleSeries(el,row);
 if(post){studyPost(el,row);return el}
 el.classList.add('study');
 const name=title(row);
 const heading=button(name,()=>openPost(row,heading),'knowledge-title');
 top.prepend(heading);
 if(row.series||row.circuitPairs){
  const cover=button(null,()=>openPost(row,cover),'study-stage series-cover');
  cover.setAttribute('aria-label',name);
  cover.append(row.circuitPairs?circuitDiagram('series',row.circuitPairs[0]):row.series.post.static_series?knowledgeMemberProjection(row.series.groups[0].members[0]):fixedTriangle(row.series.post.scene,row.series.groups[0].members[0].raw));
  el.append(cover);return el;
 }
 top.append(make('span',t('Этюд · СИ','Study · SI'),'caption'));
 el.append(etudes.preview(row,name,e=>openPost(row,e.currentTarget),t));
 return el;
}
