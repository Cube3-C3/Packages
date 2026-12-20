function card(row,post=false,context=null,preferredForm=null){if(row.knowledgePost)return knowledgeCard(row,post);if(row.operationMembers)return bothSidesCard(row,post);if(row.source==='unit-filter')return unitFilterPage(row);if(row.source==='collection')return collectionPage(row);const hist=history(row),el=make('article',null,'knowledge');el.dataset.key=row.key;el.dataset.format=row.source==='etudes'?(row.series||row.circuitPairs?'construction':'video'):'object';const top=postHeader(el,row,post);if(row.source==='etudes')return studyCard(el,top,row,post);if(post&&row.subject==='physics'){const tags=renderPhysicsTags(row);if(tags)el.append(tags);}if(post&&isQuantity(row)){el.classList.add('quantity-detail');el.append(quantitySelector(row,context,el,hist));el.append(details(row,hist,context,null,true));return el;}const zone=make('div',null,'formula-zone');const f=activeForm(row,post,preferredForm);renderMath(row,zone,{post,context,form:f});if(context&&row.source==='quantities'){const glyph=zone.querySelector('mi');if(glyph)glyph.classList.add('quantity-symbol');}el.append(zone);if(f?.notation==='axis')el.append(make('div',label(f.name),'projection-axis-label'));const bottom=make('div',null,'card-bottom');if(isQuantity(row)){el.classList.add('quantity-detail');bottom.append(make('h1',context?contextTitle(row,context):title(row),'knowledge-title'));el.append(bottom);el.append(details(row,hist,context,f,post));return el;}const identity=make('div',null,'knowledge-identity');if(!post&&hist.credits.length)identity.append(authorAvatar(hist));else identity.classList.add('no-credits');const info=make('div',null,'identity-text');const toggle=post?make('h1',context?contextTitle(row,context):title(row),'knowledge-title'):button(title(row),()=>openPost(row,el),'knowledge-title');if(!post)toggle.setAttribute('aria-haspopup','dialog');info.append(toggle);if(!post&&hist.credits.length){const authors=make('div',null,'authors');hist.credits.forEach((c,i)=>{if(i)authors.append(document.createTextNode(' · '));authors.append(button(personName(c.person_id),()=>openAuthor(c.person_id)));});if(hist.context)authors.append(make('span',t(' · исторический контекст',' · historical context'),'context-credit'));info.append(authors);}identity.append(info);if(hist.date){const year=make('span',dateText(hist.date),'year');year.setAttribute('aria-label',dateText(hist.date));identity.append(year);}bottom.append(identity);el.append(bottom);if(post)el.append(details(row,hist,context,f,post));if(!post){el.dataset.openable='';el.addEventListener('click',e=>{if(e.target.closest('button,a,input,select,summary,details,[data-component-link],[data-component-container]')||getSelection()?.toString())return;openPost(row,el)})}return el;}
function settleComponentHits(el){
 for(const hit of el.querySelectorAll('.component-hit'))hit.remove();
 if(!matchMedia('(max-width: 600px), (pointer: coarse)').matches)return;
 for(const formula of el.querySelectorAll('.formula')){
  const origin=formula.getBoundingClientRect();if(!origin.width||!origin.height)continue;
  for(const glyph of formula.querySelectorAll('math [data-component-link]')){
   const r=glyph.getBoundingClientRect();if(!r.width||!r.height)continue;
   const hit=make('span',null,'component-hit');hit.setAttribute('aria-hidden','true');hit.dataset.quantity=glyph.dataset.quantity;hit.dataset.symbol=glyph.dataset.symbol;
   // Match the visible letter, not the surrounding fraction, index or root.
   Object.assign(hit.style,{left:(r.left-origin.left)+'px',top:(r.top-origin.top)+'px',width:r.width+'px',height:r.height+'px'});
   hit.addEventListener('pointerdown',()=>glyph.classList.add('touch-selected'));
   for(const event of ['pointerup','pointercancel','pointerleave'])hit.addEventListener(event,()=>glyph.classList.remove('touch-selected'));
   hit.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();glyph.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,clientX:e.clientX,clientY:e.clientY}));});formula.append(hit);
  }
 }
}
// Études have a fixed-width display, not a horizontally scrollable formula box.
// Fit width and, in the fixed summary band, height by adjusting actual math
// font sizes (rather than clipping or CSS transforms),
// so Matchin's enclosure geometry is settled again in the final size.
function fitStudyFormulas(el){
 let changed=false;
 for(const zone of el.querySelectorAll('.study-view :is(.formula-zone,.knowledge-context-formula),.study-view .series-body > .rule-projection')){
  const directRule=zone.classList.contains('rule-projection');
  const content=directRule?zone:zone.querySelector('.formula-lines,.rule-projection,.matchin-line,.formula');
  if(!content)continue;
  const frame=directRule?zone.parentElement:zone;
  const cs=getComputedStyle(frame),width=frame.clientWidth-parseFloat(cs.paddingLeft||0)-parseFloat(cs.paddingRight||0)-4;
  if(width<=0)continue; // collapsed panel: fitted when it opens
  const summary=zone.parentElement?.classList.contains('study-summary');
  const height=summary?frame.clientHeight-parseFloat(cs.paddingTop||0)-parseFloat(cs.paddingBottom||0)-4:Infinity;
  if(height<=0)continue;
  const items=[...zone.querySelectorAll('.formula')];
  if(!items.length)continue;
  const bases=items.map(f=>{f.style.removeProperty('--fs');return parseFloat(getComputedStyle(f).fontSize)});
  const natural=content.getBoundingClientRect();
  const scale=r=>Math.min(1,width/r.width,summary?height/r.height:1);
  let ratio=scale(natural);
  // Height is unbounded for ordinary law lists and construction formulas.
  if(ratio<1){
   for(let pass=0;pass<3;pass++){
    items.forEach((f,i)=>f.style.setProperty('--fs',Math.max(1,bases[i]*ratio)+'px'));
    const measured=content.getBoundingClientRect();
    if(measured.width<=width+1&&(!summary||measured.height<=height+1))break;
    ratio*=scale(measured);
   }
  }
  changed=true;
 }
 return changed;
}
function settle(el){for(const ink of el.querySelectorAll('.enclosure-ink,.component-hit'))ink.remove();try{MatchinML.settle(el);if(fitStudyFormulas(el))MatchinML.settle(el)}catch{for(const n of el.querySelectorAll('.formula')){if(!n.querySelector('math')||n.querySelector('[data-component-link]'))continue;const fallback=mathFallback(n.getAttribute('aria-label')||n.textContent);n.replaceWith(fallback)}}settleComponentHits(el);}

const TILE_DWELL_MS=500;
const tileCarousels=new WeakMap();
let mobileTileCursor=0,tileTouchActive=false;
function nextTileIndex(index,count,direction=1){return count>1&&index>=0?(index+direction+count)%count:-1;}
function tileOnScreen(tile){
 if(!tile.isConnected||tile.closest('[hidden],[inert]'))return false;
 const r=tile.getBoundingClientRect();
 if(r.width<=0||r.height<=0||r.bottom<=0||r.top>=window.innerHeight||r.right<=0||r.left>=window.innerWidth)return false;
 const track=tile.closest('.quantity-track');
 if(!track)return true;
 const b=track.getBoundingClientRect();
 return Math.min(r.right,b.right)-Math.max(r.left,b.left)>=r.width/2;
}
function rotateMobileTile(){
 if(document.hidden||tileTouchActive||!window.matchMedia('(hover: none) and (pointer: coarse)').matches)return;
 const tiles=[...document.querySelectorAll('.quantity-tile')].filter(tile=>tileCarousels.has(tile)&&tileOnScreen(tile));
 if(!tiles.length){mobileTileCursor=0;return;}
 const i=mobileTileCursor%tiles.length;mobileTileCursor=(i+1)%tiles.length;
 tileCarousels.get(tiles[i])(1);
}
document.addEventListener('touchstart',()=>{tileTouchActive=true;},{passive:true});
for(const event of ['touchend','touchcancel'])document.addEventListener(event,e=>{tileTouchActive=e.touches.length>0;},{passive:true});
setInterval(rotateMobileTile,TILE_DWELL_MS);
function quantityTile(entry){
 const {row}=entry;
 const tile=button(null,()=>openPost(row,tile,true,entry.context),'quantity-tile');
 tile.dataset.key=row.key;tile.dataset.format='object';tile.setAttribute('aria-haspopup','dialog');
 function paint(direction=0){
  const ctx=entry.context,name=contextTitle(row,ctx);
  tile.setAttribute('aria-label',ctx.symbol+' · '+name);
  tile.dataset.usage=ctx.usageId||'';tile.title=name;
  const symbol=make('span',null,'tile-symbol'),caption=make('span',name,'tile-name');
  try{symbol.append(MatchinML.render(ctx.symbol,registry,{physics:true,symbolic:true}));}
  catch{symbol.textContent=ctx.symbol;}
  tile.replaceChildren(symbol,caption);
  if(!direction)return;
  settle(tile);
  enterPanel(symbol,0,direction*15);
  enterPanel(caption,0,direction*5);
 }
 paint();
 if(row.usages.length<2)return tile;
 let timer;
 function disarm(){clearTimeout(timer);delete tile.dataset.rotatable;}
 function turn(direction){
  const choices=feedUsages(row),index=choices.findIndex(u=>u.name_id===entry.context.usageId);
  const next=nextTileIndex(index,choices.length,direction);
  if(next<0)return false;
  const u=choices[next];
  entry.context={...entry.context,symbol:u.symbol,usageId:u.name_id,usageRole:u.role,name:u.name};
  paint(direction);return true;
 }
 if(feedUsages(row).length>1)tileCarousels.set(tile,turn);
 function tick(){
  if(document.hidden||!tileOnScreen(tile)||!tile.matches(':hover')){disarm();return;}
  if(!turn(1)){disarm();return;}
  tile.dataset.rotatable='';
  timer=setTimeout(tick,TILE_DWELL_MS);
 }
 tile.addEventListener('pointerenter',e=>{
  if(e.pointerType!=='mouse'||e.buttons||!tileCarousels.has(tile))return;
  disarm();timer=setTimeout(tick,TILE_DWELL_MS);
 });
 for(const event of ['pointerleave','pointerdown','pointercancel'])tile.addEventListener(event,disarm);
 tile.addEventListener('keydown',e=>{
  if(!['ArrowUp','ArrowDown'].includes(e.key))return;
  if(feedUsages(row).length<2)return;
  e.preventDefault();disarm();turn(e.key==='ArrowDown'?1:-1);
 });
 return tile;
}
let shelfEntries=[],shelfSignature='';
function collectionPage(row){const page=make('section',null,'collection-page');page.dataset.key=row.key;page.append(make('h1',title(row)));const grid=make('div',null,'quantity-grid');grid.append(...row.entries.map(quantityTile));page.append(grid);return page;}
function renderQuantityShelf(entries){const shelf=$('quantityShelf'),old=shelf.querySelector('.quantity-track'),oldScroll=old?.scrollLeft||0;const signature=JSON.stringify(entries.map(x=>[x.row.key,x.context.symbol]));const preserve=signature===shelfSignature;shelfSignature=signature;shelfEntries=entries;shelf.hidden=!entries.length;shelf.replaceChildren();if(!entries.length)return;const heading=make('h2',null,'collection-heading');const open=button(null,()=>openPost({source:'collection',key:'collection:quantities',entries:shelfEntries.map(entry=>({...entry}))},open),'collection-open');open.setAttribute('aria-haspopup','dialog');open.append(make('span',t('Величины','Quantities')),make('span','›','collection-chevron'));heading.append(open);const track=make('div',null,'quantity-track');track.tabIndex=0;track.setAttribute('aria-label',t('Горизонтальная подборка величин','Horizontal quantity collection'));track.append(...entries.map(quantityTile));shelf.append(heading,track);if(preserve)track.scrollLeft=oldScroll;
wireHorizontalTrack(track);}
// Native touch scrolling; mouse dragging and arrow keys for desktop.
function wireHorizontalTrack(track){let drag=null,suppress=false;track.addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse'||e.button!==0)return;drag={x:e.clientX,left:track.scrollLeft,id:e.pointerId,moved:false};suppress=false;});track.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;if(!(e.buttons&1)){drag=null;track.classList.remove('dragging');return;}const dx=e.clientX-drag.x;if(!drag.moved&&Math.abs(dx)<6)return;if(!drag.moved){drag.moved=true;track.setPointerCapture(e.pointerId);track.classList.add('dragging');}track.scrollLeft=drag.left-dx;});function finish(){if(drag?.moved)suppress=true;drag=null;track.classList.remove('dragging');}track.addEventListener('pointerup',finish);track.addEventListener('pointercancel',finish);track.addEventListener('click',e=>{if(suppress){e.preventDefault();e.stopImmediatePropagation();suppress=false;}},true);track.addEventListener('keydown',e=>{if(e.target!==track||!['ArrowRight','ArrowLeft'].includes(e.key))return;e.preventDefault();track.scrollBy({left:(e.key==='ArrowRight'?1:-1)*(track.clientWidth*.8),behavior:motionEnabled(track)?'smooth':'instant'});});}
function renderAuthor(){const h=$('authorHead');h.hidden=!author;h.replaceChildren();$('backAuthor').hidden=!author;if(author){h.append(make('h1',personName(author)),make('p',t('Знания, связанные с исследователем','Knowledge associated with this researcher')+' · '+hits.length));}}
// Keep the full ordered queue in hits; append only the next slice.
