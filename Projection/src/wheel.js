const CHAIN_HOLD_MS=480;
function motionEnabled(node){
 return node.isConnected&&node.animate&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
// The same three positions describe notation, unit, relation and operation wheels.
function rollSlots(slots,delta,duration){
 if(!motionEnabled(slots[1])||Math.abs(delta)!==1)return;
 const center=slot=>slot.offsetTop+slot.offsetHeight/2;
 const pitch=(center(slots[2])-center(slots[0]))/2;
 for(const [index,slot] of slots.entries()){
  const glyph=slot.querySelector('.wheel-value')||slot;
  if(!glyph.textContent)continue;
  const from=index+delta;
  const tilt=(1-from)*43;
  glyph.animate([
   {transform:'translateY('+delta*pitch+'px) perspective(220px) rotateX('+tilt+'deg)',
    opacity:from===1?1:from<0||from>2?0:.48},
   {transform:'perspective(220px) rotateX('+((1-index)*43)+'deg)',opacity:index===1?1:.48}
  ],{duration,easing:'cubic-bezier(.36,.04,.22,1)'});
 }
}
function changeChain(root,update){
 if(!motionEnabled(root)){update();return;}
 const start=root.getBoundingClientRect();
 const active='.chain-option[aria-pressed=true],.both-sides-expanded-cell[aria-pressed=true]';
 const anchor=(root.querySelector(active)||root.querySelector('.role-main,.both-sides-current'))?.getBoundingClientRect();
 for(const animation of root.getAnimations())animation.cancel();
 update();
 const end=root.getBoundingClientRect();
 const options=root.querySelectorAll('.chain-option,.both-sides-expanded-row');
 const timing={duration:options.length?360:280,easing:'cubic-bezier(.32,.04,.2,1)'};
 const pivot=anchor?.height?anchor.top+anchor.height/2-start.top:start.height/2;
 const items=options.length?Array.from(options):Array.from(root.querySelectorAll('.wheel-slot,.both-sides-equation'));
 const selected=root.querySelector(active);
 const current=items.findIndex(item=>item.contains(selected));
 // Bend the two neighboring rows around the current value without scaling its type.
 const frames=items.map((item,i)=>{
  const rect=(item.querySelector('.both-sides-expanded-equation')||item).getBoundingClientRect();
  const offset=pivot-(rect.top+rect.height/2-end.top);
  const steps=options.length?current-i:item.matches('.wheel-slot')?1-i%3:0;
  const angle=Math.max(-72,Math.min(72,steps*43));
  const y=offset-Math.sin(angle*Math.PI/180)*63;
  return {transform:'translateY('+y+'px) perspective(450px) rotateX('+angle+'deg)',
   opacity:Math.abs(steps)>1.1?0:steps===0?1:.48};
 });
 root.animate([{height:start.height+'px',overflow:'clip'},{height:end.height+'px',overflow:'clip'}],timing);
 items.forEach((item,i)=>item.animate([frames[i],{transform:'translateY(0) perspective(450px) rotateX(0deg)',opacity:1}],timing));
}
// Buffer trackpad input, but only generate momentum for a pointer drag.
function wheelMotion(root,step,pitch){
 let frame=0,side=null,debt=0,lastInput=-Infinity,nextStep=0,collapsed=false;
 function stop(){
  if(frame)cancelAnimationFrame(frame);
  frame=0;debt=0;lastInput=-Infinity;nextStep=0;collapsed=false;
 }
 function pump(now){
  frame=0;
  if(!root.isConnected||!root.getClientRects().length||root.closest('[inert]')){stop();return;}
  if(now>=nextStep&&Math.abs(debt)>=pitch){
   const direction=Math.sign(debt);
   const duration=Math.max(108,235-32*(Math.floor(Math.abs(debt)/pitch)-1));
   if(!step(side,direction,duration)){stop();return;}
   debt-=direction*pitch;
   nextStep=motionEnabled(root)?now+duration*.85:now;
  }
  if(Math.abs(debt)>=pitch)frame=requestAnimationFrame(pump);
 }
 function wheel(e,target,expanded){
  const now=performance.now();
  if(target!==side||now-lastInput>190||debt*e.deltaY<0)stop();
  side=target;lastInput=now;
  if(expanded){
   stop();lastInput=now;collapsed=true;step(side,Math.sign(e.deltaY));return;
  }
  if(collapsed)return;
  // A discrete wheel tick is one step, small trackpad deltas accumulate.
  const amount=Math.sign(e.deltaY)*(e.deltaMode?pitch:Math.min(pitch,Math.abs(e.deltaY)*.55));
  debt=Math.max(-pitch*6,Math.min(pitch*6,debt+amount));
  if(!frame)pump(now);
 }
 function sample(g,y,now){
  g.samples.push({y,t:now});
  while(g.samples.length>1&&g.samples[0].t<now-125)g.samples.shift();
 }
 function release(g){
  const first=g.samples[0],last=g.samples.at(-1),elapsed=last.t-first.t;
  const v=elapsed>0&&performance.now()-last.t<90?(first.y-last.y)/elapsed:0;
  const extra=motionEnabled(root)&&Math.abs(v)>.18?v*115:0;
  const count=Math.max(-6,Math.min(6,Math.round((g.carry+extra)/pitch)));
  if(!count)return;
  side=g.side;debt=count*pitch;
  nextStep=g.lastStep+100;
  frame=requestAnimationFrame(pump);
 }
 return {wheel,stop,sample,release,moving:()=>!!frame};
}
function bothSidesRows(members,sign,op,expandedSide){
 const pairs=expandedSide==='sign'?relationSigns().map(s=>[s,op]):expandedSide==='op'?operationSigns(bothSidesCollection(members)).map(o=>[sign,o]):[[sign,op]];
 return pairs.map(([s,o])=>({sign:s,op:o,variants:bothSidesVariants(members,s,o)})).filter(r=>r.variants.length);
}
function bothSidesSelector(row,post){
 const members=row.operationMembers;
 const collection=row.operationCollection||bothSidesCollection(members);
 const selection=collection==='functional_both_sides'?functionalBothSidesSelection:bothSidesSelection;
 const signs=relationSigns().filter(s=>members.some(r=>bothSidesCase(r)?.sign===s));
 const opsFor=s=>operationSigns(collection).filter(op=>bothSidesVariants(members,s,op).length);
 const root=make('section',null,'rule-projection both-sides-selector');root.dataset.bothCollection=collection;
 const equation=make('div',null,'both-sides-equation'),result=make('div',null,'both-sides-results'),list=make('div',null,'both-sides-expanded');
 const relLabel=t('Знак сравнения','Comparison sign'),opLabel=t('Операция над обеими частями','Operation on both sides');
 let sign=signs.includes(selection.sign)?selection.sign:signs[0];
 let op=opsFor(sign).includes(selection.op)?selection.op:opsFor(sign)[0],expandedSide=null;
 const opText=v=>collection==='functional_both_sides'?ProjectionContentPolicy.collections[collection].operations[v].label:({'*':'·','/':':','-':'−','+':'+'}[v]||'')+'t';
 const labelFor=side=>side==='sign'?relLabel:opLabel;
 function zone(side){
  const node=make('div',null,'both-sides-chain '+(side==='sign'?'relation-chain':'operation-chain'));
  node.tabIndex=0;node.dataset.bothChain=side;node.setAttribute('role','group');
  node.setAttribute('aria-label',labelFor(side)+' · '+t('Колесо или свайп; удержание — все строки','Wheel or swipe; hold for all rows'));
  return node;
 }
 const relZone=zone('sign'),opZone=zone('op');
 function wheel(side,items,current,display){
  const node=make('div',null,'both-sides-wheel');
  const prev=button(null,()=>step(side,-1),'both-sides-neighbor'),mid=make('span',null,'both-sides-current'),next=button(null,()=>step(side,1),'both-sides-neighbor');
  prev.setAttribute('aria-label',labelFor(side)+' · '+t('Предыдущий','Previous'));next.setAttribute('aria-label',labelFor(side)+' · '+t('Следующий','Next'));mid.setAttribute('aria-live','polite');node.append(prev,mid,next);
  function paint(duration){
   const values=items(),i=values.indexOf(current()),previous=values.indexOf(node.dataset.value);
   prev.disabled=i<=0;next.disabled=i>=values.length-1;
   prev.textContent=i>0?display(values[i-1]):'';
   mid.textContent=display(current());
   next.textContent=i<values.length-1?display(values[i+1]):'';
   node.dataset.value=current();
   if(previous>=0&&duration)rollSlots([prev,mid,next],i-previous,duration);
  }
  paint();return {node,paint};
 }
 const rel=wheel('sign',()=>signs,()=>sign,v=>v);
 const operation=wheel('op',()=>opsFor(sign),()=>op,opText);
 relZone.append(make('span','l','both-sides-variable'),rel.node,make('span','r','both-sides-variable'));
 opZone.append(operation.node);equation.append(relZone,make('span','|','both-sides-bar'),opZone);root.append(equation,result,list);
 function select(s,o,duration){
  sign=s;const ops=opsFor(sign);op=ops.includes(o)?o:ops[0];Object.assign(selection,{sign,op});paint(duration);
  document.querySelectorAll('.both-sides-selector').forEach(el=>{if(el!==root&&el.dataset.bothCollection===collection)el.dispatchEvent(new Event('both-sides-change'));});
 }
 function focusSide(side){(side==='sign'?relZone:opZone).focus({preventScroll:true});}
 function close(side,focus=false){
  changeChain(root,()=>{expandedSide=null;paint();});
  if(focus)focusSide(side);
 }
 function expand(side,focus=false){
  if(expandedSide===side)return;
  motion.stop();changeChain(root,()=>{expandedSide=side;paint();});
  if(focus)list.querySelector('[data-both-chain="'+side+'"][aria-pressed="true"]')?.focus({preventScroll:true});
 }
 function step(side,delta,duration=230){
  if(expandedSide){close(side);return true;}
  const values=side==='sign'?signs:opsFor(sign),current=side==='sign'?sign:op,n=values.indexOf(current)+delta;
  if(n<0||n>=values.length)return false;
  if(side==='sign')select(values[n],op,duration);else select(sign,values[n],duration);return true;
 }
 function renderResults(target,entry){
  target.replaceChildren();
  for(const v of entry?.variants||[]){
   const line=make('div',null,'both-sides-result');
   line.append(make('span',v.connection,'rule-relation'),logicView(v.output||'l'+entry.op+'t'+v.end+'r'+entry.op+'t'));
   const caption=[v.condition,v.derived?t('Вывод из зарегистрированного правила','Derived from registered rule'):''].filter(Boolean).join(' · ');
   if(caption)line.append(make('span',caption,'both-sides-condition'));
   line.title=v.sources.map(s=>s.id).join(', ');target.append(line);
  }
 }
 function renderExpanded(entries){
  list.replaceChildren();
  for(const entry of entries){
   const item=make('div',null,'both-sides-expanded-row');item.dataset.sign=entry.sign;item.dataset.op=entry.op;
   const header=make('div',null,'both-sides-expanded-equation'),out=make('div',null,'both-sides-row-results');
   const current=entry.sign===sign&&entry.op===op;
   const choose=side=>{
    changeChain(root,()=>{expandedSide=null;select(entry.sign,entry.op);});
    focusSide(side);
   };
   const l=button(null,()=>choose('sign'),'both-sides-expanded-cell relation-chain'),r=button(opText(entry.op),()=>choose('op'),'both-sides-expanded-cell operation-chain');
   l.append(make('span','l','both-sides-variable'),make('span',entry.sign,'both-sides-expanded-sign'),make('span','r','both-sides-variable'));
   for(const [side,b] of [['sign',l],['op',r]]){
    b.dataset.bothChain=side;b.setAttribute('aria-label',labelFor(side)+': '+(side==='sign'?entry.sign:opText(entry.op))+' · '+t('Выбрать строку','Select row'));
    b.setAttribute('aria-pressed',String(current));b.setAttribute('aria-expanded',String(expandedSide===side));
   }
   header.append(l,make('span','|','both-sides-bar'),r);renderResults(out,entry);item.append(header,out);list.append(item);
  }
 }
 function paint(duration){
  rel.paint(duration);operation.paint(duration);
  root.dataset.expanded=expandedSide||'';
  relZone.setAttribute('aria-expanded',String(expandedSide==='sign'));opZone.setAttribute('aria-expanded',String(expandedSide==='op'));
  equation.hidden=!!expandedSide;result.hidden=!!expandedSide;list.hidden=!expandedSide;
  const entries=bothSidesRows(members,sign,op,expandedSide);
  if(expandedSide){renderExpanded(entries);result.replaceChildren();}
  else{list.replaceChildren();renderResults(result,entries[0]);}
  root.setAttribute('aria-label','l '+sign+' r | '+opText(op));
  if(root.isConnected)settle(expandedSide?list:result);
 }
 // Gesture ownership is local to either entire chain region, not just its glyph.
 const pitch=30,motion=wheelMotion(root,step,pitch);
 let gesture=null,holdTimer=null,suppressUntil=0;
 const sideAt=e=>e.target.closest?.('[data-both-chain]')?.dataset.bothChain||null;
 function stopTimer(){clearTimeout(holdTimer);holdTimer=null;}
 function capture(g){try{root.setPointerCapture(g.id)}catch{}}
 function unwatch(){
  document.removeEventListener('pointerdown',extraDown,true);document.removeEventListener('pointermove',move,true);
  document.removeEventListener('pointerup',finish,true);document.removeEventListener('pointercancel',finish,true);
 }
 function extraDown(e){if(gesture&&e.pointerId!==gesture.id){stopTimer();const id=gesture.id;gesture=null;suppressUntil=performance.now()+700;unwatch();try{root.releasePointerCapture(id)}catch{}}}
 function down(e){
  const side=sideAt(e);if(!side||gesture||e.isPrimary===false||e.pointerType==='mouse'&&e.button!==0)return;
  motion.stop();suppressUntil=0;
  gesture={id:e.pointerId,side,x:e.clientX,y:e.clientY,lastY:e.clientY,moved:false,held:false,vertical:false,
   carry:0,collapse:!!expandedSide,collapsed:false,lastStep:-Infinity,samples:[{y:e.clientY,t:performance.now()}]};
  document.addEventListener('pointerdown',extraDown,true);document.addEventListener('pointermove',move,{capture:true,passive:false});
  document.addEventListener('pointerup',finish,true);document.addEventListener('pointercancel',finish,true);
  holdTimer=setTimeout(()=>{const g=gesture;if(!g||g.moved||!root.isConnected)return;g.held=true;capture(g);suppressUntil=performance.now()+700;expand(g.side);},CHAIN_HOLD_MS);
 }
 function move(e){
  const g=gesture;if(!g||e.pointerId!==g.id||g.held)return;
  const dx=e.clientX-g.x,dy=e.clientY-g.y;
  if(!g.moved&&Math.hypot(dx,dy)>9){g.moved=true;g.vertical=Math.abs(dy)>Math.abs(dx)*1.15;stopTimer();capture(g);}
  if(!g.moved||!g.vertical)return;if(e.cancelable)e.preventDefault();
  g.carry+=g.lastY-e.clientY;g.lastY=e.clientY;
  if(g.collapse){if(!g.collapsed&&Math.abs(dy)>16){close(g.side);g.collapsed=true;}return;}
  const now=performance.now();motion.sample(g,e.clientY,now);
  if(Math.abs(g.carry)>=pitch&&now-g.lastStep>=85){
   const direction=Math.sign(g.carry);
   if(step(g.side,direction,130)){g.carry-=direction*pitch;g.lastStep=now;}
   else g.carry=0;
  }
 }
 function finish(e){
  const g=gesture;if(!g||e.pointerId!==g.id)return;gesture=null;stopTimer();unwatch();
  if(g.held||g.moved||e.type==='pointercancel')suppressUntil=performance.now()+450;
  if(g.vertical&&!g.held&&!g.collapse&&e.type==='pointerup')motion.release(g);
  try{if(root.hasPointerCapture?.(g.id))root.releasePointerCapture(g.id)}catch{}
 }
 root.addEventListener('pointerdown',down);root.addEventListener('lostpointercapture',finish);
 root.addEventListener('contextmenu',e=>{if(sideAt(e))e.preventDefault();});
 root.addEventListener('click',e=>{if(performance.now()<suppressUntil){e.preventDefault();e.stopImmediatePropagation();}},true);
 root.addEventListener('wheel',e=>{
  const side=sideAt(e);if(!side||gesture||e.ctrlKey||e.metaKey||!e.deltaY||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
  e.preventDefault();e.stopPropagation();motion.wheel(e,side,expandedSide);
 },{passive:false});
 root.addEventListener('keydown',e=>{
  const side=sideAt(e);if(!side)return;
  motion.stop();
  if(e.key==='Escape'&&expandedSide){e.preventDefault();e.stopPropagation();close(side,true);return;}
  if(['Enter',' '].includes(e.key)&&!e.target.closest('button')){e.preventDefault();if(expandedSide===side)close(side,true);else expand(side,true);return;}
  if(!['ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();e.stopPropagation();const wasExpanded=!!expandedSide;step(side,e.key==='ArrowDown'?1:-1);if(wasExpanded)focusSide(side);
 });
 root.addEventListener('both-sides-change',()=>{motion.stop();sign=signs.includes(selection.sign)?selection.sign:sign;const ops=opsFor(sign);op=ops.includes(selection.op)?selection.op:ops[0];paint();});
 paint();return root;
}

// A comparison post is a projection over existing law records. One page = one quantity, two topologies.
