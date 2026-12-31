globalThis.educationProfile?.subscribe(grade=>{
 if(filter.grade===grade)return;
 filter.grade=grade;
 if(snapshot)scheduleContext();
});
async function refresh(){if($('refresh').disabled)return false;$('refresh').disabled=true;$('status').textContent=t('Загрузка…','Loading…');try{
 const scenes=etudes||await globalThis.ProjectionSceneBundle.load('feed.mjs').catch(()=>null);
 const params=new URLSearchParams(location.search);
 const local=(location.protocol!=='file:'&&/\/Projection\//.test(location.pathname)||params.has('local'))&&!params.has('ref');
 const next=await loadKnowledge(branch,globalThis.fetch,snapshot,local,scenes);
 const firstLoad=!snapshot;
 installKnowledge(next);
 restoreContext(firstLoad);
 frames.clear();
 relevanceSeed=Math.floor(Math.random()*4294967296)>>>0;
 migrateFavorites(rows);
 rebuildUnits();$('status').textContent=Object.keys(next.data).length+'/'+Object.keys(D.FILES).length+' JSON · '+(next.local?'Pages':branch+' @ '+next.revision.slice(0,9))+ (registry?' · MatchinML '+registry.version:' · MatchinML недоступен');$('files').replaceChildren();for(const [k,path] of Object.entries(D.FILES)){const p=make('p',(next.data[k]?'✓ ':'× ')+path+(next.errors[k]?' · '+next.errors[k]:''));$('files').append(p)}render();
 if(firstLoad&&params.has('collection')){
  const collection=hits.find(r=>r.studyMembers&&r.id===params.get('collection'));
  if(collection)openPost(collection,document.querySelector('[data-key="'+CSS.escape(collection.key)+'"] .knowledge-title'));
 }else if(firstLoad&&params.has('study')){
  const study=studyEntries.find(r=>r.id===params.get('study'));
  if(study)openPost(study,document.querySelector('[data-key="'+CSS.escape(study.key)+'"] .series-cover'));
 }
 return true;}catch(e){$('status').textContent=e.message;if(!snapshot){$('modeLabel').textContent=t('Не удалось загрузить данные','Data loading failed');$('feed').replaceChildren(make('p',t('Проверь подключение к GitHub и повтори загрузку.','Check GitHub connectivity and retry.'),'empty'),button(t('Повторить','Retry'),refresh,'small-btn'));}return false;}finally{$('refresh').disabled=false}}
refresh();
})();
