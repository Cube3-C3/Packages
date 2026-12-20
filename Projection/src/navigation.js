const postLayer=make('section',null,'post-layer');postLayer.hidden=true;postLayer.setAttribute('role','dialog');postLayer.setAttribute('aria-modal','false');postLayer.setAttribute('aria-label','Пост');const postShell=make('div',null,'post-shell'),postBar=make('header',null,'post-bar'),postBack=button('← Назад',()=>closePost(),'post-back'),postTrail=make('span',null,'post-trail'),postContent=make('div',null,'feed');postBar.append(postBack,postTrail);postShell.append(postBar,postContent);postLayer.append(postShell);document.body.append(postLayer);const app=document.querySelector('.app');let opened=null,afterClose=null,feedOrigin=null,feedFocus=null,feedY=0,serial=0;const frames=new Map();const session='projection-'+Date.now();
postLayer.addEventListener('keydown',e=>{
 const move=opened?.node.navigateScene;
 if(e.defaultPrevented||!move||e.altKey||e.ctrlKey||e.metaKey)return;
 const step={ArrowLeft:['x',-1],ArrowRight:['x',1],ArrowUp:['y',-1],ArrowDown:['y',1]}[e.key];
 if(step){e.preventDefault();move(...step);}
});
function syncFavorite(key){for(const el of [...$('feed').querySelectorAll('[data-key]'),...[...frames.values()].map(f=>f.node)])if(el?.dataset.key===key)el.querySelector('.heart')?.setAttribute('aria-pressed',String(favs.has(key)))}
function saveFrame(){if(opened){opened.scroll=postLayer.scrollTop;opened.focus=document.activeElement;}}
function enterPanel(node,x,y){
 if(!motionEnabled(node))return;
 node.animate([{opacity:0,translate:x+'px '+y+'px'},{opacity:1,translate:'0 0'}],
  {duration:270,easing:'cubic-bezier(.22,.75,.22,1)'});
}
function showFrame(frame){
 // A forward history entry can outlive the profile or unit system that created it.
 if(frame.row.source==='etudes'&&!studyRecords().some(r=>r.key===frame.key&&matches(r))){
  restoreFeed();
  return;
 }
 etudes?.suspend(true);
 dismissAuthors();
 const previous=opened;
 saveFrame();
 if(!previous){
  setContextMenu(false);setSettings(false);feedY=window.scrollY;feedOrigin=frame.rootOrigin;feedFocus=frame.entryOrigin;
  app.inert=true;document.body.classList.add('post-open');postLayer.hidden=false;
 }
 opened=frame;
 const vertical=frame.row.source==='etudes';
 postLayer.classList.toggle('vertical',vertical);
 postLayer.setAttribute('aria-label',vertical?title(frame.row):t('Пост','Post'));
 postBack.textContent=vertical?'‹':t('← Назад','← Back');
 postBack.setAttribute('aria-label',t('Назад','Back'));
 postBack.slot=vertical?'back':'';
 if(vertical)(frame.node.querySelector('projection-scene-player,.series > header')||frame.node).prepend(postBack);
 else postBar.prepend(postBack);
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
function openPost(row,origin,push=true,context=null,preferredForm=null){if(!row)return;if(row.source==='formulas'&&!gradeVisible(row))return;if(row.source==='quantities'){if(!context?.lawKey&&(!gradeVisible(row)||context&&!roleContextVisible(row,context)))return;if(!context&&(filter.grade||'all')!=='all'){const u=relevanceUsages(row,feedUsages(row))[0]||gradeUsages(row)[0];if(!u)return;context={symbol:u.symbol,usageId:u.name_id||null,usageRole:u.role||null,name:u.name||null};}}const parent=opened;const rootOrigin=parent?.rootOrigin||origin?.closest('.knowledge')||origin||null;const frame={id:session+'-'+(++serial),key:row.key,row,context,parent:parent?.id||null,depth:(parent?.depth||0)+1,rootOrigin,entryOrigin:parent?.entryOrigin||origin,form:preferredForm,scroll:0,node:null};frame.node=card(row,true,context,preferredForm);frames.set(frame.id,frame);showFrame(frame);if(parent&&origin?.isConnected===false)parent.focus=origin;if(push)window.history.pushState({...window.history.state,projectionPost:row.key,projectionEntry:frame.id},'');}
function restoreFeed(){if(!opened)return;opened.node.saveScene?.();dismissAuthors();saveFrame();opened=null;postLayer.hidden=true;postContent.replaceChildren();app.inert=false;document.body.classList.remove('post-open');if(view==='favorites'){for(const el of [...$('feed').children])if(el.dataset.key&&!favs.has(el.dataset.key))el.remove();hits=hits.filter(r=>favs.has(r.key));if(shelfEntries.some(e=>!favs.has(e.row.key)))renderQuantityShelf(rows.filter(matches));if(studyEntries.some(r=>!favs.has(r.key)))renderStudyShelf(studyRecords().filter(matches));updateFeedCount();if(!hits.length&&!shelfEntries.length&&!$('etudeShelf')&&!$('feed').querySelector('.empty'))$('feed').append(make('div',t('Нет знаний в выбранном контексте.','No knowledge in this context.'),'empty'));}settle($('feed'));window.scrollTo(0,feedY);revealTopicBar();const focus=feedFocus?.isConnected&&feedFocus.matches?.('button,[tabindex]')?feedFocus:feedOrigin?.isConnected?(feedOrigin.querySelector('.knowledge-title')||feedOrigin):null;focus?.focus?.({preventScroll:true});const cb=afterClose;afterClose=null;if(cb)cb();enterPanel(app,0,-12);etudes?.suspend(false);syncFeedEnd();}
function closePost(cb){if(!opened||afterClose)return;if(cb)afterClose=cb;const entry=window.history.state?.projectionEntry;if(entry===opened.id)window.history.go(cb?-opened.depth:-1);else if(!cb&&opened.parent&&frames.has(opened.parent))showFrame(frames.get(opened.parent));else restoreFeed();}
window.addEventListener('popstate',e=>{const frame=frames.get(e.state?.projectionEntry);if(frame&&!afterClose)showFrame(frame);else if(frame&&afterClose){window.history.go(-frame.depth)}else restoreFeed()});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&opened&&!e.defaultPrevented){e.preventDefault();closePost()}else if(e.key==='Escape'&&!$('settings').hidden){e.preventDefault();setSettings(false);$('menu').focus({preventScroll:true});}else if(e.key==='Escape'&&!$('contextMenu').hidden){e.preventDefault();setContextMenu(false);$('contextToggle').focus({preventScroll:true});}});

let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>settle(opened?postContent:$('feed')),100)});document.fonts?.ready.then(()=>settle(opened?postContent:$('feed')));document.addEventListener('toggle',e=>{if(e.target.localName==='details'&&e.target.open&&e.target.querySelector('.formula'))settle(e.target)},true);
