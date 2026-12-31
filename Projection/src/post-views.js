function knowledgeCard(row,post){
 const p=row.knowledgePost,el=make('article',null,'knowledge knowledge-context-card');el.dataset.key=row.key;el.dataset.format='list';
 postHeader(el,row,post);
 const members=row.knowledgeGroups.flatMap(g=>g.members);
 const bottom=make('div',null,'card-bottom'),heading=post?make('h1',label(p.name),'knowledge-title'):button(label(p.name),()=>openPost(row,el),'knowledge-title');
 if(!post)heading.setAttribute('aria-haspopup','dialog');bottom.append(heading);
 if(post){
  el.append(bottom,make('p',label(p.description),'caption'));
  for(const g of row.knowledgeGroups){const section=make('section',null,'knowledge-context-section');section.append(make('h2',label(g.name)));
   for(const member of g.members){
    const line=make('div',null,'knowledge-context-rule');
    const link=button(null,()=>openPost(member,link),'knowledge-rule-open');
    link.dataset.member=member.key;link.setAttribute('aria-label',title(member));
    link.append(knowledgeMemberProjection(member));line.append(link);
    if(member.source==='formulas')line.append(make('p',title(member),'caption'));
    for(const condition of knowledgeMemberConditions(member))line.append(make('p',t('Условия: ','Conditions: ')+label(condition),'caption'));
    section.append(line);
   }el.append(section);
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
 const el=make('article',null,'knowledge both-sides-card');el.dataset.key=row.key;el.dataset.format='object';
 postHeader(el,row,post);
 const zone=make('div',null,'formula-zone');zone.append(bothSidesSelector(row,post));el.append(zone);
 const bottom=make('div',null,'card-bottom'),heading=post?make('h1',bothSidesTitleFor(row.operationCollection),'knowledge-title'):button(bothSidesTitleFor(row.operationCollection),()=>openPost(row,el),'knowledge-title');if(!post)heading.setAttribute('aria-haspopup','dialog');bottom.append(heading);el.append(bottom);
 if(!post){
  el.dataset.openable='';el.addEventListener('click',e=>{if(e.target.closest('button,a,input,select,summary,details,[data-both-chain]')||getSelection()?.toString())return;openPost(row,el);});
 }
 return el;
}

function studyCollectionCard(row,post){
 const el=make('article',null,'knowledge study-collection-card');
 el.dataset.key=row.key;el.dataset.format='list';
 postHeader(el,row,post);
 const name=title(row),members=row.studyMembers;
 const bottom=make('div',null,'card-bottom'),heading=post?make('h1',name,'knowledge-title'):button(name,()=>openPost(row,heading),'knowledge-title');
 if(!post)heading.setAttribute('aria-haspopup','dialog');
 bottom.append(heading,make('span',String(members.length)+' '+t('этюдов','studies'),'caption'));
 el.append(bottom);
 if(post)el.append(make('p',label(row.raw.description),'caption'));
 const grid=make('div',null,'study-collection-grid');
 const context={studies:members,collectionKey:row.key};
 for(const member of post?members:members.slice(0,3)){
  const tile=button(null,()=>post?openPost(member,tile,true,context):openPost(row,tile),'study-collection-tile');
  tile.dataset.member=member.key;
  tile.setAttribute('aria-haspopup','dialog');
  const cover=make('span',null,'study-collection-cover');
  cover.append(studyCoverContent(member));
  tile.append(cover,make('span',title(member),'study-collection-name'));
  tile.setAttribute('aria-label',post?title(member):name+' · '+title(member));
  grid.append(tile);
 }
 el.append(grid);
 if(!post){
  const expand=button(t('Открыть сборник','Open collection')+' ›',()=>openPost(row,expand),'study-collection-expand');
  expand.setAttribute('aria-haspopup','dialog');el.append(expand);bindPostOpen(el,row);
 }
 return el;
}
