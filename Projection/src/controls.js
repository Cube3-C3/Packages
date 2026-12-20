function openAuthor(id){
 dismissAuthors();
 fromPost(()=>{
  author=id;view='feed';filter.author='';filter.type='all';filter.period='all';
  filter.search='';$('search').value='';$('searchPanel').hidden=true;$('searchToggle').setAttribute('aria-pressed','false');
  limit=18;render();window.scrollTo(0,0);revealTopicBar();
  $('authorHead').focus({preventScroll:true});
 });
}
function initials(id){
 const names=personName(id).trim().split(/\s+/);
 return (names[0][0]+(names.length>1?names.at(-1)[0]:'')).toLocaleUpperCase();
}
function personLink(id){
 const link=button(null,()=>openAuthor(id),'person-link');
 const badge=make('span',initials(id),'author-avatar');
 badge.setAttribute('aria-hidden','true');link.dataset.person=id;
 link.append(badge,make('span',personName(id)));
 return link;
}
function renderResearchers(records){
 const rail=$('researchers'),query=normalizeSearch(filter.search);
 const ids=new Set();
 if(query){
  for(const row of records){
   for(const {person_id:id} of history(row).allCredits){
    const names=people[id]?.name||personName(id);
    if(normalizeSearch(names).includes(query))ids.add(id);
   }
  }
 }
 rail.hidden=!ids.size;rail.setAttribute('aria-label',t('Исследователи','Researchers'));
 rail.replaceChildren(...[...ids].sort((a,b)=>personName(a).localeCompare(personName(b),state.lang)).map(personLink));
}
const authorMenu=$('authorMenu');
let authorTrigger=null;
function dismissAuthors(restoreFocus=false){
 if(!authorTrigger)return;
 const anchor=authorTrigger;authorTrigger=null;
 anchor.setAttribute('aria-expanded','false');authorMenu.hidden=true;
 if(restoreFocus&&anchor.isConnected)anchor.focus({preventScroll:true});
}
function showAuthors(anchor,credits){
 if(authorTrigger===anchor){dismissAuthors(true);return;}
 dismissAuthors();
 authorTrigger=anchor;anchor.setAttribute('aria-expanded','true');
 authorMenu.setAttribute('aria-label',t('Исследователи','Researchers'));
 authorMenu.replaceChildren(...credits.map(c=>personLink(c.person_id)));
 authorMenu.hidden=false;
 const rect=anchor.getBoundingClientRect();
 const bottom=document.querySelector('.dock').getBoundingClientRect().top-10;
 const below=bottom-rect.bottom-8,above=rect.top-20;
 const upwards=below<authorMenu.scrollHeight&&above>below;
 authorMenu.style.maxHeight=Math.max(60,upwards?above:below)+'px';
 authorMenu.style.top=(upwards?rect.top-8-authorMenu.offsetHeight:rect.bottom+8)+'px';
 authorMenu.style.left=Math.max(12,Math.min(rect.left,document.documentElement.clientWidth-authorMenu.offsetWidth-12))+'px';
 authorMenu.style.transformOrigin=upwards?'24px bottom':'24px top';
 authorMenu.firstElementChild.focus({preventScroll:true});
}
function authorAvatar(hist){
 const {credits}=hist;
 if(!credits.length){
  const blank=make('span',null,'author-avatar');blank.setAttribute('aria-hidden','true');return blank;
 }
 const multi=credits.length>1,id=credits[0].person_id;
 const avatar=button(initials(id),()=>multi?showAuthors(avatar,credits):openAuthor(id),'author-avatar');
 avatar.setAttribute('aria-label',multi?t('Выбрать исследователя','Choose researcher'):personName(id));
 if(multi){
  avatar.classList.add('multiple');avatar.setAttribute('aria-controls','authorMenu');
  avatar.setAttribute('aria-expanded','false');
 }
 return avatar;
}
function outsideAuthors(e){
 if(authorTrigger&&!authorMenu.contains(e.target)&&!authorTrigger.contains(e.target))dismissAuthors();
}
document.addEventListener('pointerdown',outsideAuthors,true);
document.addEventListener('focusin',outsideAuthors);
document.addEventListener('scroll',e=>{
 if(authorTrigger&&!authorMenu.contains(e.target))dismissAuthors();
},true);
window.addEventListener('resize',()=>dismissAuthors());
document.addEventListener('keydown',e=>{
 if(!authorTrigger)return;
 if(e.key==='Escape'){
  e.preventDefault();e.stopImmediatePropagation();dismissAuthors(true);
 }else if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){
  e.preventDefault();
  const links=[...authorMenu.children],i=links.indexOf(document.activeElement);
  const next=e.key==='Home'?0:e.key==='End'?links.length-1:i+(e.key==='ArrowDown'?1:-1);
  links[(next+links.length)%links.length].focus();
 }
},true);
function setTopics(key){if(key!=='all'&&!topicDefs().some(t=>t.key===key&&subjects.has(t.group)))return;if(key==='all')topics.clear();else if(topics.has(key))topics.delete(key);else topics.add(key);author='';view='feed';scheduleContext();}
function toggleSubject(group){if(subjects.has(group)){subjects.delete(group);for(const key of [...topics])if(key.startsWith(group+':'))topics.delete(key);}else subjects.add(group);author='';view='feed';}
let topicSignature='';
function topicBarHidden(previous,y,hidden,threshold=10){
 if(y<=8)return false;
 if(y-previous>=threshold)return true;
 if(previous-y>=threshold)return false;
 return hidden;
}
let topicScrollAnchor=window.scrollY,topicBarIsHidden=false;
function syncTopicBar(){
 if(opened)return;
 const y=window.scrollY,next=!$('searchPanel').contains(document.activeElement)&&topicBarHidden(topicScrollAnchor,y,topicBarIsHidden);
 if(next!==topicBarIsHidden||Math.abs(y-topicScrollAnchor)>=10||y<=8)topicScrollAnchor=y;
 topicBarIsHidden=next;
 $('topicBar').classList.toggle('is-hidden',next);
}
window.addEventListener('scroll',syncTopicBar,{passive:true});
function revealTopicBar(){
 topicScrollAnchor=window.scrollY;topicBarIsHidden=false;$('topicBar').classList.remove('is-hidden');
}
function renderTopics(){const rail=$('topics'),defs=topicDefs().filter(x=>subjects.has(x.group)),chosen=defs.filter(d=>topics.has(d.key));const signature=JSON.stringify([state.lang,filter.grade||'all',defs.map(d=>d.key+':'+d.name),chosen.map(d=>d.key),[...subjects]]);if(signature===topicSignature)return;topicSignature=signature;const focused=document.activeElement?.dataset.topicKey;rail.replaceChildren();rail.setAttribute('aria-label',t('Темы выбранных предметов','Topics for selected subjects'));const all={key:'all',name:t('Все разделы','All sections')};const add=d=>{const b=button(d.name,()=>setTopics(d.key),'topic');b.dataset.topicKey=d.key;b.setAttribute('aria-pressed',String(d.key==='all'?!chosen.length:topics.has(d.key)));rail.append(b);};if(chosen.length){chosen.forEach(add);const sep=make('span',null,'topic-separator');sep.setAttribute('aria-hidden','true');rail.append(sep);add(all);}else add(all);defs.filter(d=>!topics.has(d.key)).forEach(add);rail.scrollLeft=0;if(focused){const next=[...rail.querySelectorAll('button')].find(b=>b.dataset.topicKey===focused);if(next)next.focus({preventScroll:true});}}
// One scroll surface: native touch, wheel and drag for desktop. Drag is not a selection.
{const rail=$('topics');let drag=null,suppress=false;rail.addEventListener('wheel',e=>{if(e.ctrlKey||rail.scrollWidth<=rail.clientWidth)return;const d=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;if(!d)return;e.preventDefault();rail.scrollLeft+=d*(e.deltaMode===1?16:e.deltaMode===2?rail.clientWidth:1);},{passive:false});rail.addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse'||e.button!==0)return;suppress=false;drag={id:e.pointerId,x:e.clientX,left:rail.scrollLeft,moved:false};});rail.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;if(!(e.buttons&1)){drag=null;rail.classList.remove('dragging');return;}const dx=e.clientX-drag.x;if(!drag.moved&&Math.abs(dx)<6)return;if(!drag.moved){drag.moved=true;rail.setPointerCapture(e.pointerId);rail.classList.add('dragging');}rail.scrollLeft=drag.left-dx;});function finish(){if(drag?.moved)suppress=true;drag=null;rail.classList.remove('dragging');}rail.addEventListener('pointerup',finish);rail.addEventListener('pointercancel',finish);rail.addEventListener('lostpointercapture',finish);rail.addEventListener('click',e=>{if(suppress&&e.detail!==0){e.preventDefault();e.stopImmediatePropagation();suppress=false;}},true);rail.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();rail.scrollBy({left:(e.key==='ArrowRight'?1:-1)*rail.clientWidth*.65,behavior:motionEnabled(rail)?'smooth':'instant'});});}
function selectField(container,name,values,value,change){const l=make('label',name),s=make('select');s.setAttribute('aria-label',name);for(const [v,n] of values){const o=make('option',n);o.value=v;s.append(o);}s.value=value;s.onchange=()=>{change(s.value);scheduleContext()};l.append(s);container.append(l)}
function unitSystemOptions(){const opts=snapshot?.data.filters?.subjects?.find(s=>s.id==='physics')?.unit_systems||[];return opts.filter(x=>x.value==='SI'||x.value==='CGS'&&snapshot?.data.units?.groups?.cgs?.scale_ids?.length).map(x=>[x.value,label(x.label)]);}
function rebuildUnits(){try{unitEngine=ProjectionUnits.create(snapshot.data,registry,filter.unit_sys)}catch{unitEngine=null}}
function setSettings(open){
 $('settings').hidden=!open;$('menu').setAttribute('aria-expanded',String(open));
 if(open){setContextMenu(false);revealTopicBar();}
}
function setContextMenu(open){
 if(open)setSettings(false);
 $('contextMenu').hidden=!open;$('contextBackdrop').hidden=!open;
 $('contextToggle').setAttribute('aria-expanded',String(open));
 if(!open){
  $('gradeOptions').hidden=true;$('gradeToggle').setAttribute('aria-expanded','false');
 }
}
function inMainFeed(){
 return view==='feed'&&!author&&!filter.author&&!filter.search&&!normalizeSearch($('search').value)&&$('searchPanel').hidden;
}
function returnToMainFeed(){
 setContextMenu(false);
 if(inMainFeed())return;
 view='feed';author='';filter.author='';
 filter.search='';$('search').value='';$('searchPanel').hidden=true;$('searchToggle').setAttribute('aria-pressed','false');
 limit=18;render();window.scrollTo(0,0);revealTopicBar();
}
function fromPost(action){
 if(opened){if(!afterClose)closePost(action);return;}
 action();
}
function activateC3(){
 if(!ProjectionContentPolicy)return;
 if(opened||!inMainFeed()){fromPost(returnToMainFeed);return;}
 const open=$('contextMenu').hidden;setContextMenu(open);
 if(open)renderContextMenu();
}
function selectContextGrade(grade){
 filter.grade=grade;filter.sort=grade==='all'?'old':'relevance';
 $('gradeOptions').hidden=true;$('gradeToggle').setAttribute('aria-expanded','false');
 scheduleContext();revealTopicBar();
 $('gradeToggle').focus({preventScroll:true});
}
function renderContextMenu(){
 const subjectBox=$('contextSubjects'),gradeBox=$('gradeOptions'),focused=document.activeElement?.dataset.contextChoice;
 gradeBox.replaceChildren();
 const visibleSubjects=globalSubjects();subjectBox.dataset.count=String(visibleSubjects.length);
 const sameLayout=visibleSubjects.length===subjectBox.children.length&&
  visibleSubjects.every(([id,name],i)=>subjectBox.children[i].dataset.subject===id&&subjectBox.children[i].textContent===name);
 if(!sameLayout)subjectBox.replaceChildren();
 for(const [i,[id,name]] of visibleSubjects.entries()){
  const b=subjectBox.children[i]||button(name,()=>{toggleSubject(id);scheduleContext();},'context-subject');
  b.dataset.subject=id;b.dataset.contextChoice='subject:'+id;
  b.setAttribute('aria-pressed',String(subjects.has(id)));if(!sameLayout)subjectBox.append(b);
 }
 const selected=filter.grade||'all';
 for(const id of ['all',...Array.from({length:ProjectionContentPolicy.school.max_grade-ProjectionContentPolicy.school.min_grade+1},(_,i)=>String(i+ProjectionContentPolicy.school.min_grade))]){
  const b=button(id==='all'?t('Все','All'):id,()=>selectContextGrade(id),'context-grade');
  b.dataset.contextChoice='grade:'+id;b.setAttribute('aria-pressed',String(id===selected));
  b.setAttribute('aria-label',id==='all'?t('Все классы','All grades'):t(id+' класс','Grade '+id));gradeBox.append(b);
 }
 const label=selected==='all'?t('Все классы','All grades'):t(selected+' класс','Grade '+selected);
 const toggle=$('gradeToggle');
 if(toggle.dataset.gradeLabel!==label){
  toggle.dataset.gradeLabel=label;
  toggle.textContent=label;
  const arrow=make('span','⌃','context-chevron');arrow.setAttribute('aria-hidden','true');toggle.append(arrow);
  if(toggle.animate&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
   toggle.animate([{opacity:.45,translate:'0 -4px'},{opacity:1,translate:'0 0'}],{duration:230,easing:'ease-out'});
  }
 }
 if(focused)[...subjectBox.children,...gradeBox.children].find(b=>b.dataset.contextChoice===focused)?.focus({preventScroll:true});
}
function renderFilters(){const box=$('filters');const focused=document.activeElement?.dataset.filterOption;box.replaceChildren();
 function group(id,name,options,selected,change){const col=make('section',null,'filter-group');col.dataset.filterGroup=id;col.setAttribute('aria-label',name);col.append(make('h3',name));for(const [value,caption] of options){const b=button(caption,()=>{change(value);scheduleContext(false)},'filter-choice');b.dataset.filterOption=id+':'+value;if(id==='type')b.title=t('Повторное нажатие: оба типа','Press again: both types');b.setAttribute('aria-pressed',String(selected(value)));col.append(b);}box.append(col);}
 group('units',t('Системы единиц','Unit systems'),unitSystemOptions(),v=>filter.unit_sys===v,v=>{filter.unit_sys=v;rebuildUnits()});
 group('type',t('Тип контента','Content type'),[['etudes',t('Этюды','Études')],['laws',t('Формулы','Formulas')],['elements',t('Элементы','Elements')],
  ...['statements','resources'].filter(source=>rows.some(r=>r.source===source)).map(source=>[source,source==='resources'?t('Ресурсы','Resources'):t('Утверждения','Statements')])],v=>filter.type==='all'||filter.type===v,v=>{filter.type=filter.type===v?'all':v;});
 group('sort',t('Сортировка','Sorting'),[...((filter.grade||'all')==='all'?[]:[['relevance',t('По релевантности','By relevance')]]),['old',t('Историческая ↑','Chronological ↑')],['new',t('Историческая ↓','Chronological ↓')]],v=>filter.sort===v,v=>filter.sort=v);
 group('view',t('Вид величин','Quantity view'),[['general',t('Общий','General')],['scalar',t('Скалярный','Scalar')]],v=>filter.contentView===v,v=>{filter.contentView=v;});
 if(focused)[...box.querySelectorAll('button')].find(b=>b.dataset.filterOption===focused)?.focus({preventScroll:true});
}
