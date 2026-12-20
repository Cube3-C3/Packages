function knowledgeCard(row,post){
 const p=row.knowledgePost,el=make('article',null,'knowledge knowledge-context-card');el.dataset.key=row.key;
 const top=make('div',null,'card-head'),heart=button(null,()=>{
  if(favs.has(row.key))favs.delete(row.key);else favs.add(row.key);
  save('projection-feed-favorites-v1',[...favs]);heart.setAttribute('aria-pressed',String(favs.has(row.key)));
  if(post)syncFavorite(row.key);else if(view==='favorites')render();
 },'icon-btn heart');heart.setAttribute('aria-label',t('В избранное','Favorite'));heart.setAttribute('aria-pressed',String(favs.has(row.key)));heart.append(heartIcon());top.append(heart);el.append(top);
 const members=row.knowledgeGroups.flatMap(g=>g.members);
 const bottom=make('div',null,'card-bottom'),heading=post?make('h1',label(p.name),'knowledge-title'):button(label(p.name),()=>openPost(row,el),'knowledge-title');
 if(!post)heading.setAttribute('aria-haspopup','dialog');bottom.append(heading);
 if(p.scene?.triangles||p.scene?.vertices){
  geometryPostContent(el,row,post,bottom);
  if(!post){el.dataset.openable='';el.addEventListener('click',e=>{if(e.target.closest('button,a,input,select,summary,details')||getSelection()?.toString())return;openPost(row,el);});}
  return el;
 }
 if(post){
  el.append(bottom,make('p',label(p.description),'caption'));
  for(const g of row.knowledgeGroups){const section=make('section',null,'knowledge-context-section');section.append(make('h2',label(g.name)));
   for(const member of g.members){const line=make('div',null,'knowledge-context-rule');line.append(knowledgeMemberProjection(member));for(const condition of knowledgeMemberConditions(member))line.append(make('p',t('Условия: ','Conditions: ')+label(condition),'caption'));if(member.source==='formulas'){const link=button(title(member),()=>openPost(member,link),'component-reference');line.append(link);}else{const projection=line.firstElementChild,link=button(null,()=>openPost(member,link),'knowledge-rule-open');link.setAttribute('aria-label',t('Открыть правило','Open rule'));projection.replaceWith(link);link.append(projection);}section.append(line);}el.append(section);
  }
 }else{
  const ordered=relevanceActive()?relevanceRows(members):[...(p.preview||[]).map(id=>members.find(m=>m.id===id)).filter(Boolean),...members];
  const preview=ordered.filter((m,i,a)=>a.findIndex(v=>v.key===m.key)===i).slice(0,p.preview_count||2);
  const zone=make('div',null,'formula-zone');for(const m of preview)zone.append(knowledgeMemberProjection(m));el.append(zone,bottom);
  el.dataset.openable='';el.addEventListener('click',e=>{if(e.target.closest('button,a,input,select,summary,details')||getSelection()?.toString())return;openPost(row,el);});
 }
 return el;
}

function bothSidesCard(row,post){
 const el=make('article',null,'knowledge both-sides-card');el.dataset.key=row.key;
 const top=make('div',null,'card-head'),heart=button(null,()=>{
  if(favs.has(row.key))favs.delete(row.key);else favs.add(row.key);
  save('projection-feed-favorites-v1',[...favs]);heart.setAttribute('aria-pressed',String(favs.has(row.key)));
  if(post)syncFavorite(row.key);else if(view==='favorites')render();
 },'icon-btn heart');heart.setAttribute('aria-label',t('В избранное','Favorite'));heart.setAttribute('aria-pressed',String(favs.has(row.key)));heart.append(heartIcon());top.append(heart);el.append(top);
 const zone=make('div',null,'formula-zone');zone.append(bothSidesSelector(row,post));el.append(zone);
 const bottom=make('div',null,'card-bottom'),heading=post?make('h1',bothSidesTitle(),'knowledge-title'):button(bothSidesTitle(),()=>openPost(row,el),'knowledge-title');if(!post)heading.setAttribute('aria-haspopup','dialog');bottom.append(heading);el.append(bottom);
 if(post){
  const extra=make('div',null,'details'),source=make('details');source.append(make('summary',t('Правила преобразования','Transformation rules')));
  for(const member of row.operationMembers){
   const item=make('details'),r=member.raw;item.append(make('summary',r.rewrite||r.input+' ⇔ '+r.output));
   if(r.conditions)item.append(make('p',t('Условия: ','Conditions: ')+r.conditions));item.append(details(member,history(member),null,null,true));source.append(item);
  }
  extra.append(source);el.append(extra);
 }else{
  el.dataset.openable='';el.addEventListener('click',e=>{if(e.target.closest('button,a,input,select,summary,details,[data-both-chain]')||getSelection()?.toString())return;openPost(row,el);});
 }
 return el;
}

