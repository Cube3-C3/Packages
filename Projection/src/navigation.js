const postLayer=make('section',null,'post-layer');postLayer.hidden=true;postLayer.setAttribute('role','dialog');postLayer.setAttribute('aria-modal','false');postLayer.setAttribute('aria-label','Пост');const postShell=make('div',null,'post-shell'),postBar=make('header',null,'post-bar'),postBack=button('‹',()=>closePost(),'post-back'),postTrail=make('span',null,'post-trail'),postContent=make('div',null,'feed');postBar.append(postBack,postTrail);postShell.append(postBar,postContent);postLayer.append(postShell);document.body.append(postLayer);const app=document.querySelector('.app');
postLayer.addEventListener('keydown',e=>{
 const move=opened?.node.navigateScene;
 if(e.defaultPrevented||!move||e.altKey||e.ctrlKey||e.metaKey)return;
 const step={ArrowLeft:['x',-1],ArrowRight:['x',1],ArrowUp:['y',-1],ArrowDown:['y',1]}[e.key];
 if(step){e.preventDefault();move(...step);}
});
function syncFavorite(key){
 const pressed=String(favs.has(key));
 const containers=[$('feed'),postBar,...[...frames.values()].map(frame=>frame.node)];
 for(const container of containers){
  for(const heart of container.querySelectorAll('[data-favorite-key]')){
   if(heart.dataset.favoriteKey===key)heart.setAttribute('aria-pressed',pressed);
  }
 }
}
function saveFrame(){if(opened){opened.scroll=postLayer.scrollTop;opened.focus=document.activeElement;}}
function enterPanel(node,x,y){
 if(!motionEnabled(node))return;
 node.animate([{opacity:0,translate:x+'px '+y+'px'},{opacity:1,translate:'0 0'}],
  {duration:270,easing:'cubic-bezier(.22,.75,.22,1)'});
}
function showFrame(frame){
 // A forward history entry can outlive the profile or unit system that created it.
 if(frame.row.source==='etudes'&&!(frame.context?.studies
  ?(frame.context.collectionKey
    ?studyRecords().some(r=>r.key===frame.key&&matchesContext(r,true))
    :relatedStudies(frame.context.law,frame.context.form).some(r=>r.key===frame.key))
  :studyRecords().some(r=>r.key===frame.key&&matches(r)))){
  restoreFeed();
  return;
 }
 etudes?.suspend(!frame.node.querySelector('.etude-track'));
 dismissAuthors();
 const previous=opened;
 if(previous?.head)previous.node.prepend(previous.head);
 saveFrame();
 if(!previous){
  setContextMenu(false);setSettings(false);feedY=window.scrollY;feedOrigin=frame.rootOrigin;feedFocus=frame.entryOrigin;
  app.inert=true;document.body.classList.add('post-open');postLayer.hidden=false;
 }
 opened=frame;
 const vertical=frame.row.source==='etudes';
 postLayer.classList.toggle('vertical',vertical);
 postLayer.setAttribute('aria-label',vertical?title(frame.row):t('Пост','Post'));
 postBack.setAttribute('aria-label',t('Назад','Back'));
 postBack.slot=vertical?'back':'';
 if(vertical)(frame.node.querySelector('projection-scene-player,.series > header')||frame.node).prepend(postBack);
 else {
  const head=frame.node.querySelector(':scope > .card-head');
  postBar.replaceChildren(postBack,postTrail);
  if(head){
   frame.head=head;
   if(!head.querySelector('.category')){
    const row=frame.row;
    const tags=row.subject==='physics'&&row.raw?renderPhysicsTags(row)?.textContent:null;
    const domain=tags||(row.knowledgePost||row.operationMembers?title(row):category(row));
    head.prepend(make('span',domain,'category'));
   }
   postBar.append(head);
  }
 }
 postContent.replaceChildren(frame.node);
 const parent=frames.get(frame.parent);
 postTrail.textContent=parent?title(rows.find(r=>r.key===parent.key)||parent.row):t('Лента','Feed');
 settle(postContent);
 postLayer.scrollTop=frame.scroll||0;
 const focus=frame.focus?.isConnected&&frame.node.contains(frame.focus)?frame.focus:postBack;
 focus.focus?.({preventScroll:true});
 if(previous)enterPanel(postContent,frame.depth<previous.depth?-34:34,0);
 else enterPanel(postLayer,0,24);
}
function openPost(row,origin,push=true,context=null,preferredForm=null){if(!row)return;if(row.source==='formulas'&&!gradeVisible(row))return;if(row.source==='quantities'){if(!context?.lawKey&&(!gradeVisible(row)||context&&!roleContextVisible(row,context)))return;if(!context&&(filter.grade||'all')!=='all'){const u=relevanceUsages(row,feedUsages(row))[0]||gradeUsages(row)[0];if(!u)return;context={symbol:u.symbol,usageId:u.name_id||null,usageRole:u.role||null,name:u.name||null};}}
 const parent=opened;
 const rootOrigin=parent?.rootOrigin||origin?.closest('.knowledge')||origin||null;
 const node=card(row,true,context,preferredForm);
 const frame=frames.create(parent,row,context,preferredForm,rootOrigin,origin,node);
 showFrame(frame);if(parent&&origin?.isConnected===false)parent.focus=origin;if(push)window.history.pushState({...window.history.state,projectionPost:row.key,projectionEntry:frame.id},'');}
function restoreFeed(){if(!opened)return;opened.node.saveScene?.();dismissAuthors();saveFrame();if(opened.head)opened.node.prepend(opened.head);opened=null;postLayer.hidden=true;postContent.replaceChildren();app.inert=false;document.body.classList.remove('post-open');if(view==='favorites'){for(const el of [...$('feed').children])if(el.dataset.key&&!favs.has(el.dataset.key))el.remove();hits=hits.filter(r=>favs.has(r.key));if(shelfEntries.some(e=>!favs.has(e.row.key)))renderQuantityShelf(composeQuantities(rows.filter(matches)));if(studyEntries.some(r=>!favs.has(r.key)))renderStudyShelf(composeStudies(studyRecords()));updateFeedCount();if(!hits.length&&!shelfEntries.length&&!$('etudeShelf')&&!$('feed').querySelector('.empty'))$('feed').append(make('div',t('Нет знаний в выбранном контексте.','No knowledge in this context.'),'empty'));}settle($('feed'));window.scrollTo(0,feedY);revealTopicBar();const focus=feedFocus?.isConnected&&feedFocus.matches?.('button,[tabindex]')?feedFocus:feedOrigin?.isConnected?(feedOrigin.querySelector('.knowledge-title')||feedOrigin):null;focus?.focus?.({preventScroll:true});const cb=afterClose;afterClose=null;if(cb)cb();if($('searchPanel').hidden)enterPanel(app,0,-12);etudes?.suspend(false);syncFeedEnd();}
function closePost(cb){if(!opened||afterClose)return;if(cb)afterClose=cb;const entry=window.history.state?.projectionEntry;if(entry===opened.id)window.history.go(cb?-opened.depth:-1);else if(!cb&&opened.parent&&frames.has(opened.parent))showFrame(frames.get(opened.parent));else restoreFeed();}
window.addEventListener('popstate',e=>{const frame=frames.get(e.state?.projectionEntry);if(frame&&!afterClose)showFrame(frame);else if(frame&&afterClose){window.history.go(-frame.depth)}else restoreFeed()});document.addEventListener('keydown',e=>{if(e.defaultPrevented)return;if(e.key==='Escape'&&opened&&!e.defaultPrevented){e.preventDefault();closePost()}else if(e.key==='Escape'&&!$('settings').hidden){e.preventDefault();setSettings(false);$('menu').focus({preventScroll:true});}else if(e.key==='Escape'&&!$('contextMenu').hidden){e.preventDefault();setContextMenu(false);$('contextToggle').focus({preventScroll:true});}});

let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>settle(opened?postContent:$('feed')),100)});document.fonts?.ready.then(()=>settle(opened?postContent:$('feed')));document.addEventListener('toggle',e=>{if(e.target.localName==='details'&&e.target.open&&e.target.querySelector('.formula'))settle(e.target)},true);

// Pointer-driven post transitions must not paint a keyboard focus ring.
document.addEventListener('pointerdown',()=>document.documentElement.setAttribute('data-projection-pointer-nav',''),true);
document.addEventListener('keydown',()=>document.documentElement.removeAttribute('data-projection-pointer-nav'),true);
