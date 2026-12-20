function circuitSelector(row,post){
 const pairs=row.circuitPairs,root=make('section',null,'circuit-selector'),rail=make('div',null,'circuit-rail'),track=make('div',null,'circuit-track');
 root.setAttribute('aria-label',circuitTitle());rail.setAttribute('role','group');rail.setAttribute('aria-label',t('Величины: выбрать или пролистать','Quantities: select or swipe'));
 track.tabIndex=0;track.setAttribute('aria-label',t('Сравнение: горизонтальное пролистывание','Comparison: horizontal swipe'));
 const preferred=row.circuitActive||(row.matchedPairs?.includes(circuitChoice)?circuitChoice:row.matchedPairs?.[0]||circuitChoice);
 let index=Math.max(0,pairs.findIndex(p=>p.id===preferred)),drag=null,suppress=0,wheelCarry=0,wheelTime=0;
 const buttons=[],pages=[];
 for(const [i,pair] of pairs.entries()){
  const b=button(pair.symbol,()=>go(i),'circuit-quantity');b.title=circuitPairName(pair);b.setAttribute('aria-label',b.title+' · '+pair.symbol);b.dataset.quantity=pair.id;rail.append(b);buttons.push(b);
  const page=make('div',null,'circuit-page');page.dataset.quantity=pair.id;page.setAttribute('aria-label',circuitPairName(pair));
  for(const [topology,law] of [['series',pair.series],['parallel',pair.parallel]]){
   const line=make('div',null,'circuit-row');line.dataset.topology=topology;line.dataset.law=law.id;
   const title=make('div',topology==='series'?t('Последовательно','Series'):t('Параллельно','Parallel'),'circuit-topology');
   const zone=make('div',null,'formula-zone circuit-formula');renderFormula(law,zone,activeForm(law,post),false);
   line.append(title,zone);page.append(line);
  }
  track.append(page);pages.push(page);
 }
 const detailsZone=make('div',null,'circuit-context');root.append(rail,track);
 if(post)root.append(detailsZone);
 function updateDetails(){
  if(!post)return;detailsZone.replaceChildren();const pair=pairs[index],q=quantityIndex.get(pair.id);
  if(q){const u=q.usages?.find(v=>v.symbol===pair.symbol),ctx={symbol:pair.symbol,usageId:u?.name_id||null,usageRole:u?.role||null,name:u?.name||null};if(roleContextVisible(q,ctx)){const b=button(circuitPairName(pair),()=>openPost(q,b,true,ctx),'component-reference');detailsZone.append(b);}}
  for(const [topology,law] of [['series',pair.series],['parallel',pair.parallel]]){
   const item=make('details',null,'circuit-source');item.append(make('summary',(topology==='series'?t('Последовательно','Series'):t('Параллельно','Parallel'))+' · '+t('Условия','Conditions')));
   item.append(details(law,history(law),null,activeForm(law,true),true));detailsZone.append(item);
  }
 }
 function paint(){
  row.circuitActive=pairs[index].id;root.dataset.quantity=pairs[index].id;buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
  pages.forEach((p,i)=>{p.setAttribute('aria-hidden',String(i!==index));});
  updateDetails();if(root.isConnected)settle(pages[index]);
 }
 function activate(i,broadcast=true){
  i=Math.max(0,Math.min(pairs.length-1,i));if(i!==index||!root.dataset.quantity){index=i;paint();}
  if(broadcast&&circuitChoice!==pairs[i].id){
   circuitChoice=pairs[i].id;
   document.querySelectorAll('.circuit-selector').forEach(el=>{if(el!==root)el.dispatchEvent(new Event('circuit-choice'));});
  }
 }
 let scrollingTo=null;
 function go(i,broadcast=true){
  activate(i,broadcast);
  const left=index*track.clientWidth;
  scrollingTo=null;
  if(!track.clientWidth)return;
  if(broadcast&&track.scrollTo&&motionEnabled(track)){
   scrollingTo=left;
   track.scrollTo({left,behavior:'smooth'});
  }else track.scrollLeft=left;
 }
 root.addEventListener('circuit-choice',()=>{const i=pairs.findIndex(p=>p.id===circuitChoice);if(i>=0)go(i,false);});
 // Programmatic scrolling crosses intermediate pages. Keep the requested quantity selected.
 track.addEventListener('scroll',()=>{
  if(drag||!track.clientWidth)return;
  if(scrollingTo!==null&&Math.abs(track.scrollLeft-scrollingTo)>1)return;
  scrollingTo=null;activate(Math.round(track.scrollLeft/track.clientWidth));
 },{passive:true});
 track.addEventListener('pointerdown',()=>{scrollingTo=null;});
 track.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();go(index+(e.key==='ArrowRight'?1:-1));});
 track.addEventListener('wheel',e=>{
  if(e.ctrlKey||e.metaKey||!e.deltaX&&!e.shiftKey)return;
  const d=e.shiftKey?(e.deltaY||e.deltaX):e.deltaX;if(!d||!e.shiftKey&&Math.abs(e.deltaY)>Math.abs(d))return;
  e.preventDefault();e.stopPropagation();const now=performance.now();if(now-wheelTime>180)wheelCarry=0;wheelTime=now;wheelCarry+=d*(e.deltaMode===1?16:e.deltaMode===2?80:1);
  if(Math.abs(wheelCarry)>=35){go(index+Math.sign(wheelCarry));wheelCarry=0;}
 },{passive:false});
 track.addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse'||e.button!==0)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:track.scrollLeft,moved:false};suppress=0;});
 track.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.moved){if(Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx)){drag=null;return;}if(Math.abs(dx)<9)return;drag.moved=true;track.classList.add('dragging');try{track.setPointerCapture(e.pointerId)}catch{}}
  e.preventDefault();track.scrollLeft=drag.left-dx;
 });
 function finish(e){if(!drag||e.pointerId!==drag.id)return;const d=drag;drag=null;track.classList.remove('dragging');if(!d.moved)return;suppress=performance.now()+400;
  const dx=e.clientX-d.x,delta=Math.abs(dx)>Math.min(60,track.clientWidth*.2)?(dx<0?1:-1):0;go(index+delta);}
 track.addEventListener('pointerup',finish);track.addEventListener('pointercancel',e=>{if(!drag||e.pointerId!==drag.id)return;drag=null;track.classList.remove('dragging');go(index,false);});
 track.addEventListener('lostpointercapture',e=>{if(drag?.id===e.pointerId){drag=null;track.classList.remove('dragging');go(index,false);}});
 track.addEventListener('click',e=>{if(performance.now()<suppress){e.preventDefault();e.stopImmediatePropagation();}},true);
 rail.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();go(index+(e.key==='ArrowRight'?1:-1));buttons[index].focus({preventScroll:true});});
 paint();requestAnimationFrame(()=>{if(root.isConnected)go(index,false);});
 return root;
}
function circuitCard(row,post){
 const el=make('article',null,'knowledge circuit-card');el.dataset.key=row.key;
 const top=make('div',null,'card-head'),heart=button(null,()=>{
  if(favs.has(row.key))favs.delete(row.key);else favs.add(row.key);
  save('projection-feed-favorites-v1',[...favs]);heart.setAttribute('aria-pressed',String(favs.has(row.key)));
  if(post)syncFavorite(row.key);else if(view==='favorites')render();
 },'icon-btn heart');heart.setAttribute('aria-label',t('В избранное','Favorite'));heart.setAttribute('aria-pressed',String(favs.has(row.key)));heart.append(heartIcon());top.append(heart);el.append(top);
 if(post){const tags=renderPhysicsTags(row);if(tags)el.append(tags);}
 el.append(circuitSelector(row,post));
 const bottom=make('div',null,'card-bottom'),heading=post?make('h1',circuitTitle(),'knowledge-title'):button(circuitTitle(),()=>openPost(row,el),'knowledge-title');
 if(!post)heading.setAttribute('aria-haspopup','dialog');bottom.append(heading);el.append(bottom);
 if(!post){el.dataset.openable='';el.addEventListener('click',e=>{if(e.target.closest('button,a,input,select,summary,details')||getSelection()?.toString())return;openPost(row,el);});}
 return el;
}

