const FEED_PAGE_SIZE=18,FEED_PREFETCH=600;
let feedLoadFrame=null;
function feedCardCount(feed){return Array.from(feed.children).filter(el=>el.id!=='etudeShelf'&&!el.classList?.contains('empty')).length;}
function syncFeedEnd(){
 $('feedEnd').hidden=feedCardCount($('feed'))>=hits.length;
 scheduleFeedLoad();
}
function appendFeedPage(){
 const feed=$('feed'),start=feedCardCount(feed);
 if(!snapshot||opened||start>=hits.length)return false;
 const end=Math.min(start+FEED_PAGE_SIZE,hits.length);
 const cards=hits.slice(start,end).map(row=>card(row));
 feed.append(...cards);limit=end;
 for(const node of cards)settle(node);
 syncFeedEnd();
 return true;
}
function scheduleFeedLoad(){
 if(feedLoadFrame!==null||!snapshot||opened||$('feedEnd').hidden)return;
 feedLoadFrame=requestAnimationFrame(()=>{
  feedLoadFrame=null;
  const end=$('feedEnd');
  if(!opened&&!end.hidden&&end.getBoundingClientRect().top<=window.innerHeight+FEED_PREFETCH)appendFeedPage();
 });
}
window.addEventListener('scroll',scheduleFeedLoad,{passive:true});
window.addEventListener('resize',scheduleFeedLoad);
if(typeof IntersectionObserver==='function'){
 const feedObserver=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))scheduleFeedLoad();},{rootMargin:'600px 0px'});
 feedObserver.observe($('feedEnd'));
}
function render(){if(!snapshot)return;dismissAuthors();document.documentElement.lang=state.lang;renderTopics();renderContextMenu();renderFilters();
 const all=rows.concat(studyRecords()).filter(matches);
 const ordinary=all.filter(r=>r.source!=='etudes');
 hits=relevanceRows(collapseCircuitPairs(collapseBothSides(collapseKnowledgePosts(ordinary.filter(r=>!isQuantity(r)).sort(compare))),rows));
 renderResearchers(ordinary);renderQuantityShelf(ordinary);renderAuthor();$('favToggle').setAttribute('aria-pressed',String(view==='favorites'));
 $('modeLabel').textContent=view==='favorites'?t('Избранное','Favorites'):author?t('Исследователь','Researcher'):t('Лента знаний','Knowledge feed');
 const feed=$('feed'),oldScroll=feed.querySelector('.etude-track')?.scrollLeft||0;
 feed.className='feed';feed.replaceChildren(...hits.slice(0,limit).map(row=>card(row)));
 renderStudyShelf(all.filter(r=>r.source==='etudes'),oldScroll);updateFeedCount();
 if(!hits.length&&!shelfEntries.length&&!$('etudeShelf'))feed.append(make('div',t('Нет знаний в выбранном контексте.','No knowledge in this context.'),'empty'));
 settle(feed);syncFeedEnd();$('language').textContent=state.lang==='ru'?'EN':'RU';
}
$('contextToggle').onclick=activateC3;
function pointNearRect(x,y,r,margin=30){return x>=r.left-margin&&x<=r.right+margin&&y>=r.top-margin&&y<=r.bottom+margin;}
function closeContextOnScroll(){if(!$('contextMenu').hidden)setContextMenu(false);}
document.addEventListener('pointermove',e=>{
 if(e.pointerType!=='mouse'||$('contextMenu').hidden)return;
 const menu=$('contextMenu'),trigger=$('contextToggle');
 if(!pointNearRect(e.clientX,e.clientY,menu.getBoundingClientRect())&&!pointNearRect(e.clientX,e.clientY,trigger.getBoundingClientRect()))setContextMenu(false);
},{passive:true});
window.addEventListener('scroll',closeContextOnScroll,{passive:true});
document.addEventListener('wheel',e=>{
 if(!$('contextMenu').hidden&&!$('contextMenu').contains(e.target)&&!e.target.closest('#topics')&&Math.abs(e.deltaY)>Math.abs(e.deltaX))closeContextOnScroll();
},{passive:true});

document.addEventListener('pointerdown',e=>{
 if(!$('contextMenu').hidden&&!$('contextMenu').contains(e.target)&&!$('contextToggle').contains(e.target))setContextMenu(false);
});
$('gradeToggle').onclick=()=>{const open=$('gradeOptions').hidden;$('gradeOptions').hidden=!open;$('gradeToggle').setAttribute('aria-expanded',String(open));};
$('menu').onclick=()=>{const open=$('settings').hidden;setSettings(open);if(open){window.scrollTo(0,0);revealTopicBar();}};$('searchToggle').onclick=()=>fromPost(()=>{setContextMenu(false);$('searchPanel').hidden=!$('searchPanel').hidden;$('searchToggle').setAttribute('aria-pressed',String(!$('searchPanel').hidden));if(!$('searchPanel').hidden){window.scrollTo(0,0);$('search').focus()}});$('search').oninput=()=>{limit=18;render()};$('clearSearch').onclick=()=>{$('search').value='';render()};$('favToggle').onclick=()=>fromPost(()=>{setContextMenu(false);view=view==='favorites'?'feed':'favorites';author='';filter={...filter,type:'all',author:'',period:'all'};$('search').value='';$('searchPanel').hidden=true;$('searchToggle').setAttribute('aria-pressed','false');limit=18;render();window.scrollTo(0,0)});$('backAuthor').onclick=()=>{author='';render()};$('language').onclick=()=>{state.lang=state.lang==='ru'?'en':'ru';render()};$('reset').onclick=()=>{topics=new Set();subjects=new Set(contextGroups().map(x=>x.id));author='';view='feed';filter={type:'all',author:'',period:'all',sort:'old',unit_sys:'SI',contentView:'general'};rebuildUnits();$('search').value='';limit=18;render()};$('refresh').onclick=refresh;

