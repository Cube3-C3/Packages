function heartIcon(){const s=svgEl('svg',{viewBox:'0 0 32 32','aria-hidden':'true'});s.append(svgEl('path',{d:'M16 28 4.5 16C-3 6 9 0 16 9 23 0 35 6 27.5 16Z'}));return s;}

// The two chains are presentation state only. Unit selection never changes the global SI/CGS basis.
function dimensionKey(d){try{return JSON.stringify(Object.entries(ProjectionUnits.parseDimension(d)).sort(([a],[b])=>a.localeCompare(b)));}catch{return null;}}
function registeredUnits(row){const U=snapshot?.data.units,dim=dimensionKey(row.raw.dimension);if(!U||dim===null)return [];const entries=Object.entries(U.units||{}).filter(([d])=>dimensionKey(d)===dim).flatMap(([,a])=>a);const all=new Map(Object.values(U.units||{}).flat().map(x=>[x.id,x]));const roles=new Set(gradeUsages(row).map(u=>u.role));
 const resolveLabel=(x,k,seen=new Set())=>{if(!x||seen.has(x.id))return '';if(x[k])return label(x[k]);if(x.composed?.scale_id){const base=all.get(x.composed.scale_id),prefix=(U.prefixes||[]).find(p=>p.factor===x.composed.prefix_factor||x.composed.prefix_symbol&&[].concat(p.symbol).includes(x.composed.prefix_symbol));return prefix?label(prefix[k])+resolveLabel(base,k,new Set([...seen,x.id])):'';}return '';};
 return entries.filter(x=>dim!=='[]'||!x.roles?.length||x.roles.some(r=>roles.has(r))).map(x=>({id:x.id,symbol:resolveLabel(x,'symbol'),name:resolveLabel(x,'name'),dimension:row.raw.dimension,registered:true})).filter(x=>x.symbol);
}
function unitChoices(row,ctx){const list=registeredUnits(row),res=unitFor(row,ctx?.usageRole);if(res&&!res.error&&res.parts){const sym=ProjectionUnits.format(res,state.lang),id=res.parts.length===1&&res.parts[0].power===1?res.parts[0].key:null;const preferred=list.find(x=>x.id===id)||list.find(x=>x.symbol===sym);if(preferred)return [preferred,...list.filter(x=>x!==preferred)];if(sym)return [{id:'derived:'+dimensionKey(row.raw.dimension)+':'+sym,symbol:sym,name:t('Расчётная единица','Derived unit'),dimension:row.raw.dimension,registered:false},...list];}return list;}
function quantityRoleChoices(row,context){const ctx=context||quantityTileContext(row);const list=(filter.contentView==='scalar'?feedUsages(row):gradeUsages(row)).map(u=>({symbol:u.symbol,usageId:u.name_id||null,usageRole:u.role||null,name:u.name||null}));if(((filter.grade||'all')==='all'||ctx.lawKey)&&!list.some(u=>ctx.usageId?u.usageId===ctx.usageId:u.symbol===ctx.symbol&&u.usageRole===ctx.usageRole))list.unshift({symbol:ctx.symbol||row.id,usageId:ctx.usageId||null,usageRole:ctx.usageRole||null,name:ctx.name||null});return list;}
function appendRoleSymbol(parent,symbol){const [base,...tail]=String(symbol||'').split('_');parent.append(document.createTextNode(base));if(tail.join('_'))parent.append(make('sub',tail.join('_').replace(/^\[|\]$/g,'')));}
function unitFilterPage(row){const page=make('section',null,'unit-filter-page');page.dataset.key=row.key;const u=row.unit;page.append(make('h1',t('Единицы: ','Units: ')+'['+u.symbol+']'),make('p',u.name+' · '+u.dimension,'caption'),make('p',t('Совместимые величины и формулы с их участием. Единица не подставляется в формулы.','Compatible quantities and formulas involving them. Units are not substituted into formulas.'),'caption'));const quantities=rows.filter(q=>isQuantity(q)&&gradeVisible(q)&&feedUsages(q).length&&unitChoices(q,quantityTileContext(q)).some(x=>x.id===u.id)).sort((a,b)=>a.key.localeCompare(b.key));const ids=new Set(quantities.map(q=>q.id));page.append(make('h2',t('Величины','Quantities')+' · '+quantities.length));const grid=make('div',null,'quantity-grid');grid.append(...quantities.map(q=>quantityTile({row:q,context:{...quantityTileContext(q),unitId:u.id}})));page.append(grid);const laws=rows.filter(r=>r.source==='formulas'&&gradeVisible(r)&&(r.raw.components||[]).some(c=>ids.has(c.ref_id))).sort(compare);page.append(make('h2',t('Формулы','Formulas')+' · '+laws.length));for(const law of laws){const f=activeForm(law,true),b=button(null,()=>openPost(law,b,true,null,f?.id),'unit-filter-law'),zone=make('div',null,'formula-zone');renderMath(law,zone,{post:false,form:f});b.append(zone,make('span',title(law)));page.append(b);}return page;}
function quantitySelector(row,context,article,hist){let ctx={...(context||quantityTileContext(row))};const roles=quantityRoleChoices(row,ctx);let ri=roles.findIndex(u=>ctx.usageId?u.usageId===ctx.usageId:u.symbol===ctx.symbol&&u.usageRole===ctx.usageRole);if(ri<0)ri=0;let units=unitChoices(row,ctx),ui=Math.max(0,units.findIndex(u=>u.id===ctx.unitId));let expandedSide=null;const root=make('section',null,'quantity-selector');root.setAttribute('aria-label',t('Обозначение и единица величины','Quantity notation and unit'));const center=make('div',null,'quantity-center'),roleWheel=make('div',null,'wheel-column role-wheel'),unitWheel=make('div',null,'wheel-column unit-wheel');roleWheel.dataset.wheel='role';unitWheel.dataset.wheel='unit';
 const rolePrev=make('span',null,'role-peek wheel-slot'),unitPrev=make('span',null,'unit-peek wheel-slot'),roleMain=make('div',null,'role-main wheel-slot'),unitMain=button(null,()=>{const u=units[ui];if(u)openPost({source:'unit-filter',key:'unit-filter:'+u.id,unit:u},unitMain);},'unit-main wheel-slot'),roleNext=make('span',null,'role-peek wheel-slot'),unitNext=make('span',null,'unit-peek wheel-slot');
 const roleOptions=make('div',null,'chain-options'),unitOptions=make('div',null,'chain-options');roleWheel.append(rolePrev,roleMain,roleNext,roleOptions);unitWheel.append(unitPrev,unitMain,unitNext,unitOptions);center.append(roleWheel,unitWheel);
 function zone(side){const z=make('div',null,'chain-zone');z.dataset.chain=side;z.tabIndex=0;z.setAttribute('role','group');z.setAttribute('aria-label',side==='role'?t('Обозначения: колесо мыши или свайп; удержание — список','Notations: mouse wheel or swipe; hold for list'):t('Единицы: колесо мыши или свайп; удержание — список','Units: mouse wheel or swipe; hold for list'));z.title=z.getAttribute('aria-label');return z;}
 const left=zone('role'),right=zone('unit');root.append(left,center,right);
 const short=(symbol,name,limit)=>[...String(symbol||'')].length>limit?(name||symbol):symbol||'';
 function value(el,v,role,active=false){el.replaceChildren();if(!v)return;const sym=short(v.symbol,role?notationName(v.name):v.name,role?9:10),span=make('span',null,'wheel-value'+(role&&active?' role-symbol':''));if(role&&sym===v.symbol)appendRoleSymbol(span,sym);else span.textContent=!role&&active?'['+sym+']':sym;el.append(span);el.title=role?notationName(v.name):v.name;return span;}
 let displayedRole,displayedUnit;
 function renderHeader(){
  const r=roles[ri],u=units[ui];
  root.dataset.role=r.symbol;root.dataset.unit=u?.id||'';root.dataset.expanded=expandedSide||'';
  if(displayedRole!==r){
   displayedRole=r;
   value(rolePrev,roles[ri-1],true);value(roleNext,roles[ri+1],true);
   value(roleMain,r,true,true);
   roleMain.append(make('span','– '+(notationName(r.name)||title(row)),'role-name'));
  }
  if(displayedUnit!==u||!u){
   displayedUnit=u;
   value(unitPrev,units[ui-1],false);value(unitNext,units[ui+1],false);
   value(unitMain,u,false,true);if(!u)unitMain.textContent='—';
   unitMain.disabled=!u;
   unitMain.title=u?u.symbol+' · '+u.name:t('Нет зарегистрированной единицы','No unit available');
   unitMain.setAttribute('aria-label',u?t('Фильтр по единице: ','Filter by unit: ')+u.symbol:unitMain.title);
  }
  left.setAttribute('aria-disabled',String(!roles.length));right.setAttribute('aria-disabled',String(!units.length));
  left.setAttribute('aria-expanded',String(expandedSide==='role'));right.setAttribute('aria-expanded',String(expandedSide==='unit'));
  renderExpanded();
 }
 function renderExpanded(){
  for(const [side,col,options,items,idx] of [['role',roleWheel,roleOptions,roles,ri],['unit',unitWheel,unitOptions,units,ui]]){
   const on=expandedSide===side;
   col.classList.toggle('is-expanded',on);options.replaceChildren();
   if(!on)continue;
   items.forEach((v,i)=>{
    const b=button(null,()=>{
     changeChain(root,()=>{expandedSide=null;select(side,i);});
     (side==='role'?left:right).focus({preventScroll:true});
    },'chain-option'+(side==='unit'?' unit-option':''));
    b.setAttribute('aria-pressed',String(i===idx));
    const sym=make('span',null,'option-symbol');
    if(side==='role')appendRoleSymbol(sym,v.symbol);else sym.textContent=v.symbol;
    b.append(sym,make('span',side==='role'?notationName(v.name)||title(row):v.name,'option-name'));options.append(b);
   });
  }
 }
 function toggle(side){
  if(!(side==='role'?roles:units).length)return;
  changeChain(root,()=>{expandedSide=expandedSide===side?null:side;renderHeader();});
  if(expandedSide)root.querySelector('.chain-option[aria-pressed=true]')?.focus({preventScroll:true});
 }
 function select(side,index,duration=230){
  const current=side==='role'?ri:ui;
  if(index===current){renderHeader();return;}
  if(side==='role'){
   const old=units[ui]?.id;ri=index;ctx={...ctx,...roles[ri]};
   units=unitChoices(row,ctx);ui=Math.max(0,units.findIndex(x=>x.id===old));
   const related=article.querySelector('.related-laws');
   if(related){
    const previous=new Map();
    if(motionEnabled(related)&&related.getBoundingClientRect().top<window.innerHeight){
     for(const el of related.querySelectorAll('.related-law'))previous.set(el,el.getBoundingClientRect().top);
    }
    related.replaceWith(relatedLaws(row,ctx,related));
    for(const [el,top] of previous){
     const y=el.getBoundingClientRect().top;
     if(y===top||y>=window.innerHeight)continue;
     const offset=Math.max(-42,Math.min(42,top-y));
     el.animate([{translate:'0 '+offset+'px',opacity:.55},{translate:'0 0',opacity:1}],{duration,easing:'ease-out'});
    }
   }
  }else ui=index;
  ctx.unitId=units[ui]?.id||null;
  if(opened?.node===article)opened.context={...ctx};
  renderHeader();
  const slots=side==='role'?[rolePrev,roleMain,roleNext]:[unitPrev,unitMain,unitNext];
  rollSlots(slots,index-current,duration);
 }
 function step(side,delta,duration=230){
  if(expandedSide){toggle(expandedSide);return true;}
  const index=(side==='role'?ri:ui)+delta,items=side==='role'?roles:units;
  if(index<0||index>=items.length)return false;
  select(side,index,duration);return true;
 }
 const pitch=43,motion=wheelMotion(root,step,pitch),pointers=new Set();
 let gesture=null,blocked=false,suppressUntil=0,timer=null,watching=false;
 function sideAt(e){const target=e.target.closest?.('[data-chain],[data-wheel]');if(target&&root.contains(target))return target.dataset.chain||target.dataset.wheel;const boundary=unitWheel.getBoundingClientRect().left;return e.clientX<boundary?'role':'unit';}
 function stopTimer(){clearTimeout(timer);timer=null;}
 function watch(){if(watching)return;watching=true;document.addEventListener('pointerdown',extraDown,true);document.addEventListener('pointermove',move,{capture:true,passive:false});document.addEventListener('pointerup',finish,true);document.addEventListener('pointercancel',finish,true);}
 function unwatch(){if(!watching)return;watching=false;document.removeEventListener('pointerdown',extraDown,true);document.removeEventListener('pointermove',move,true);document.removeEventListener('pointerup',finish,true);document.removeEventListener('pointercancel',finish,true);}
 function extraDown(e){if(pointers.has(e.pointerId)||e.pointerType==='mouse'&&e.button!==0)return;pointers.add(e.pointerId);blocked=true;stopTimer();motion.stop();gesture=null;suppressUntil=performance.now()+700;}
 function capture(g){try{root.setPointerCapture(g.id)}catch{}}
 function down(e){if(e.pointerType==='mouse'&&e.button!==0||blocked||watching)return;const side=sideAt(e);if(!(side==='role'?roles:units).length)return;const now=performance.now();const wasMoving=motion.moving();motion.stop();suppressUntil=wasMoving?now+350:0;pointers.add(e.pointerId);watch();gesture={id:e.pointerId,x:e.clientX,y:e.clientY,side,lastY:e.clientY,held:false,moved:false,vertical:false,carry:0,collapse:!!expandedSide,collapsed:false,samples:[{y:e.clientY,t:now}],lastStep:-Infinity,wasMoving};
  timer=setTimeout(()=>{if(!gesture||gesture.moved||blocked||!root.isConnected)return;gesture.held=true;capture(gesture);suppressUntil=performance.now()+700;if(expandedSide!==gesture.side)toggle(gesture.side);},CHAIN_HOLD_MS);
 }
 function move(e){const g=gesture;if(!g||e.pointerId!==g.id)return;const dx=e.clientX-g.x,dy=e.clientY-g.y,now=performance.now();if(!g.moved&&Math.hypot(dx,dy)>9){g.moved=true;g.vertical=Math.abs(dy)>Math.abs(dx)*1.15;stopTimer();capture(g);}if(!g.moved||g.held)return;if(e.cancelable)e.preventDefault();if(!g.vertical)return;
  motion.sample(g,e.clientY,now);g.carry+=g.lastY-e.clientY;g.lastY=e.clientY;
  if(g.collapse){if(!g.collapsed&&Math.abs(dy)>16){step(g.side,Math.sign(-dy));g.collapsed=true;}return;}
  if(Math.abs(g.carry)>=pitch&&now-g.lastStep>=75){const dir=Math.sign(g.carry);if(step(g.side,dir,145)){g.carry-=dir*pitch;g.lastStep=now;}else g.carry=0;}
 }
 function finish(e){
  pointers.delete(e.pointerId);
  if(gesture?.id===e.pointerId){
   const g=gesture;gesture=null;stopTimer();
   if(g.held||g.moved||blocked||g.wasMoving||e.type==='pointercancel')suppressUntil=performance.now()+450;
   if(!blocked&&!g.held&&g.vertical&&e.type==='pointerup'&&!g.collapse)motion.release(g);
  }
  if(!pointers.size){blocked=false;unwatch();}
 }
 root.addEventListener('pointerdown',down);root.addEventListener('lostpointercapture',e=>{if(e.target===root&&gesture?.id===e.pointerId)finish(e)});root.addEventListener('contextmenu',e=>e.preventDefault());root.addEventListener('click',e=>{if(performance.now()<suppressUntil){e.preventDefault();e.stopImmediatePropagation();}},true);
 root.addEventListener('wheel',e=>{
  if(e.ctrlKey||e.metaKey||blocked||watching||Math.abs(e.deltaX)>Math.abs(e.deltaY)||!e.deltaY)return;
  const side=sideAt(e);
  if(!(side==='role'?roles:units).length)return;
  e.preventDefault();motion.wheel(e,side,expandedSide);
 },{passive:false});
 for(const rail of [left,right])rail.addEventListener('keydown',e=>{
  const side=rail.dataset.chain;
  if(e.key==='Enter'||e.key===' '){e.preventDefault();motion.stop();toggle(side);return;}
  if(!['ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();motion.stop();step(side,e.key==='ArrowDown'?1:-1);
 });
 root.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&expandedSide){
   e.preventDefault();e.stopPropagation();
   const side=expandedSide;toggle(side);(side==='role'?left:right).focus({preventScroll:true});
  }
 });
 renderHeader();return root;
}
