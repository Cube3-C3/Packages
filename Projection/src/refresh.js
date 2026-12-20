async function refresh(){if($('refresh').disabled)return false;$('refresh').disabled=true;$('status').textContent=t('Загрузка…','Loading…');try{
 if(!etudes){
  etudes=await globalThis.ProjectionSceneBundle.load('feed.mjs').catch(()=>null);etudesLoadError=!etudes;
 }
 const params=new URLSearchParams(location.search);
 const local=(location.hostname.endsWith('.github.io')||params.has('local'))&&!params.has('ref');
 const next=await D.load(branch,globalThis.fetch,snapshot,local);
 const nextRegistry=MatchinML.registryFrom(next.data.blocks);
 const records=D.records(next.data),edges=validateContent(records,next.data.knowledgeContexts);
 const catalog=etudes?.studyCatalog(next.data.knowledgeContexts,next.data.formulas.formulas);
 const oldGroups=new Set(contextGroups().map(g=>g.id));
 ProjectionContentPolicy=next.data.contentPolicy;snapshot=next;rows=records;neighbors=edges;
 if(catalog)etudes={...etudes,...catalog};
 for(const group of contextGroups())if(!oldGroups.has(group.id))subjects.add(group.id);
 frames.clear();
 relevanceSeed=Math.floor(Math.random()*4294967296)>>>0;
 if(rows.some(r=>favs.has(r.key)&&bothSidesCase(r))){for(const r of rows)if(bothSidesCase(r))favs.delete(r.key);favs.add(bothSidesKey);save('projection-feed-favorites-v1',[...favs]);}if(rows.some(r=>favs.has(r.key)&&circuitMeta(r))){for(const r of rows)if(circuitMeta(r))favs.delete(r.key);favs.add(circuitKey);save('projection-feed-favorites-v1',[...favs]);}indexKnowledge();people={};for(const d of Object.values(next.data))Object.assign(people,d.history_people||{});
 registry=nextRegistry;
 if(!unitSystemOptions().some(([v])=>v===filter.unit_sys))filter.unit_sys='SI';rebuildUnits();const valid=new Set(topicDefs(true).map(x=>x.key));topics=new Set([...topics].filter(x=>valid.has(x)));$('status').textContent=Object.keys(next.data).length+'/'+Object.keys(D.FILES).length+' JSON · '+(next.local?'Pages':branch+' @ '+next.revision.slice(0,9))+ (registry?' · MatchinML '+registry.version:' · MatchinML недоступен');$('files').replaceChildren();for(const [k,path] of Object.entries(D.FILES)){const p=make('p',(next.data[k]?'✓ ':'× ')+path+(next.errors[k]?' · '+next.errors[k]:''));$('files').append(p)}render();return true;}catch(e){$('status').textContent=e.message;if(!snapshot){$('modeLabel').textContent=t('Не удалось загрузить данные','Data loading failed');$('feed').replaceChildren(make('p',t('Проверь подключение к GitHub и повтори загрузку.','Check GitHub connectivity and retry.'),'empty'),button(t('Повторить','Retry'),refresh,'small-btn'));}return false;}finally{$('refresh').disabled=false}}
refresh();
})();
