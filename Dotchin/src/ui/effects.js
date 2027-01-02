function movingInk(field,points,origin){
  for(const {svg,anchor,key} of field.enclosureInk||[]){
    if(!svg.isConnected)continue;
    const r=svg.getBoundingClientRect(),part=svg.dataset.enclosurePart;
    const rootId=anchor.getAttribute('data-root-token');
    points.set('#'+(rootId?rootId+':'+part:key),{node:svg,part,rootId,x:r.left-origin.left,y:r.top-origin.top,w:r.width,h:r.height});
  }
}
function arrive(node){
  node?.animate?.([{opacity:.32},{opacity:1}],{duration:92,easing:'ease-out'});
}
function flowProjection(field,before,after){
  const timing={duration:185,easing:'cubic-bezier(.22,.68,.26,1)'};

  const names=new Set();
  for(const p of after.values())if(p.part==='root-hook'&&p.rootId&&!before.has('#'+p.rootId+':root-hook')){
    const ids=p.node.dataset.nameIds?.split(',')||[];
    for(const id of ids){
      const old=before.get(id);
      if(!old||!old.text||!/[a-z]/i.test(old.text))continue;
      names.add(p.rootId);
      const echo=el('span','root-name-exit',old.text);
      echo.setAttribute('aria-hidden','true');
      Object.assign(echo.style,{position:'absolute',pointerEvents:'none',userSelect:'none',fontFamily:'var(--math)',fontSize:old.size,
        color:'var(--ink)',lineHeight:old.h+'px',left:old.x+'px',top:old.y+'px'});
      field.content.append(echo);
      echo.animate([{opacity:1},{opacity:0}],{duration:58,fill:'forwards'}).onfinish=()=>echo.remove();
    }
  }
  for(const [id,p] of after){
    const n=p.node,old=before.get(id);
    if(p.rule||!p.w||!p.h)continue;
    if(!old||old.rule){
      if(p.part==='fraction-bar'||p.part==='root-bar'||p.part==='root-hook'){
        const hook=p.part==='root-hook',bar=p.part==='root-bar';
        const path=n.firstElementChild;
        path.setAttribute('pathLength','1');
        path.animate([{strokeDasharray:'1 1',strokeDashoffset:1},{strokeDasharray:'1 1',strokeDashoffset:0}],
          {duration:hook?70:bar?100:155,delay:(names.has(p.rootId)?58:0)+(bar?68:0),fill:'backwards',easing:hook?'linear':'ease-out'});
      }else arrive(n);
      continue;
    }
    const dx=old.x-p.x,dy=old.y-p.y,sx=old.w/p.w,sy=old.h/p.h;
    if(Math.max(Math.abs(dx),Math.abs(dy),Math.abs(old.w-p.w),Math.abs(old.h-p.h))<.45)continue;
    if(Math.abs(dy)>Math.max(120,4*p.h)&&!p.part)continue;
    const goal={content:field.content,x:p.x,y:p.y,w:p.w,h:p.h};
    destinations.set(n,goal);
    n.style.transformOrigin='0 0';
    const a=n.animate([{transform:'translate('+dx+'px,'+dy+'px) scale('+sx+','+sy+')'},{transform:'none'}],timing);
    a.oncancel=a.onfinish=()=>{if(destinations.get(n)===goal)destinations.delete(n);};
  }
}

const point=(x,r)=>({x,y:r.top,height:Math.max(14,r.height)});

// Keep selection and release effects independent of glyph geometry.
function visualSnapshot(field) {
  const origin=field.content.getBoundingClientRect(), points=new Map();
  for(const node of field.formula.querySelectorAll('[data-motion-id]')){
    const rule=node.localName==='mfrac';
    const r=node.getBoundingClientRect();
    if(!r.width || !r.height||node.hasAttribute('data-fence'))continue;
    points.set(node.getAttribute('data-motion-id'),{rule,x:r.left-origin.left,y:r.top-origin.top,w:r.width,h:r.height,node,text:node.textContent,size:/^[a-z]$/i.test(node.textContent)?getComputedStyle(node).fontSize:null,state:node.getAttribute('data-state'),
      system:node.hasAttribute('data-auto'),group:node.getAttribute('data-membership')||''});
  }
  movingInk(field,points,origin);
  return points;
}

function transitionVisuals(field,before,action){
  const after=visualSnapshot(field);
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  if(action!=='RESIZE'&&!field.composing)flowProjection(field,before,after);
  let released=[];
  for(const [id,old] of before){
    const next=after.get(id);
    if(!next){if(old.system||old.rule)released.push(old);continue;}
    if(old.group&&old.group!==next.group||old.state==='waiting'&&next.state!=='waiting')released.push(next);
  }
  field.content.querySelector('.reverse-wave')?.remove();
  if(released.length && ['DELETE','UNDO','CLEAR_REJECTION','FOCUS'].includes(action)){
    const mark=document.createElement('span');mark.className='reverse-wave';mark.textContent='‹  ‹  ‹';mark.setAttribute('aria-hidden','true');
    const left=Math.min(...released.map(p=>p.x)),right=Math.max(...released.map(p=>p.x+p.w));
    Object.assign(mark.style,{left:left+'px',top:Math.min(...released.map(p=>p.y))+'px'});
    field.content.append(mark);const a=mark.animate([{transform:'translateX('+Math.max(8,right-left-15)+'px)',opacity:0},{opacity:.28,offset:.3},{transform:'none',opacity:0}],{duration:245});a.onfinish=()=>mark.remove();
  }
}

// Pair identity comes from the editor, including re-pairing at a stable ID.
function editingEffects(field,v,previousHeight,action){
  const {root,formula,viewport}=field;
  const old=field.fences||new Map(),next=new Map(),partners=new Map();
  const animate=action!=='RESIZE'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
  for(const t of v.map)if(t.pairedWith){
    partners.set(t.id,t.pairedWith);partners.set(t.pairedWith,t.id);
  }
  for(const {anchor,svg} of field.enclosureInk||[]){
    const id=anchor.getAttribute('data-motion-id');
    if(!id||!visibleFence(anchor))continue;
    const mate=partners.get(id),prior=old.get(id);
    next.set(id,{svg,mate,auto:anchor.hasAttribute('data-auto')});
    if(!animate)continue;
    if(mate&&mate!==prior?.mate)svg.classList.add('pair-on');
    else if(prior?.mate&&!mate&&anchor.classList.contains('is-draft'))svg.classList.add('pair-off');
  }
  field.fences=next;
  root.querySelectorAll('.released-fence').forEach(n=>n.remove());
  if(animate)for(const [id,f] of old){
    if(!f.auto||!f.mate||next.has(id)||next.has(f.mate))continue;
    const echo=f.svg.cloneNode(true);
    echo.classList.remove('pair-on','pair-off');
    echo.classList.add('released-fence');echo.removeAttribute('data-enclosure-key');
    formula.append(echo);
    echo.animate([{opacity:1,filter:'drop-shadow(0 0 3px white)'},{opacity:0,transform:'scaleY(.65)'}],
      {duration:185,easing:'ease-out'}).onfinish=()=>echo.remove();
  }
  const lines=[...formula.querySelectorAll('mtable[data-logic]')];
  const count=lines.reduce((n,t)=>n+t.children.length-1,0);
  const delta=count-(field.logicCount||0);field.logicCount=count;
  if(!delta||!animate)return;
  field.animateCaret=true;
  const h=rect(viewport).height;
  if(Math.abs(h-previousHeight)>1){
    field.rowFlight=viewport.animate([{height:previousHeight+'px'},{height:h+'px'}],
      {duration:180,easing:'ease-out'});
    field.rowFlight.onfinish=()=>field.schedule(true);
  }
  if(delta>0)for(const table of lines){
    table.previousElementSibling?.classList.add('logic-open');
  }
}
function rejectedInput(field,text){
  const {root,content,caretTarget:p}=field;
  if(!p)return;
  const mark=el('span','refused-input',String.fromCodePoint(text.codePointAt(0)));
  mark.setAttribute('aria-hidden','true');
  const r=rect(root),b=rect(content);
  Object.assign(mark.style,{left:b.left-r.left+p.left-root.clientLeft+'px',
    top:b.top-r.top+p.top-root.clientTop+'px',fontSize:p.height/1.18+'px',lineHeight:p.height+'px'});
  root.append(mark);
  field.refusalTimer=setTimeout(()=>mark.remove(),330);
}
