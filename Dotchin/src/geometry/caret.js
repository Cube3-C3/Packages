const centre=p=>p.y+p.height/2;
const closest=(list,x,y)=>{let best=null,score=Infinity;for(const p of list){const s=Math.hypot(p.x-x,centre(p)-y);if(s<score){best=p;score=s;}}return best;};
function resolvePlace(field,position=field.head,view=null){
  const L=measure(field,view),list=L.byPosition.get(position);
  if(!list){let best=null;for(const p of L.places)if(!best||Math.abs(p.position-position)<Math.abs(best.position-position))best=p;return best;}
  const activeKey=field.editor.spatial?.key;
  const radical=list.find(p=>p.radical&&p.radical.key===activeKey);
  if(radical)return radical;
  if(!activeKey&&list.some(p=>p.radical))return list.find(p=>p.radical&&!p.radical.outside)||list[0];
  const address=view?view.fractionAddress:field.editor.fractionAddress?.();
  if(address&&address.position===position){const p=list.find(p=>p.fraction?.key===address.key);if(p)return p;}
  if(list.length===1)return list[0];
  const pin=field.pin;
  if(pin?.position===position){
    // Только что введённый символ: каретка остаётся у его правого края.
    if(pin.hug){const found=list.filter(p=>p.members.some(m=>m.edge==='right'&&m.ustart<=pin.hug.start&&m.uend===pin.hug.end));
      if(found.length)return found.sort((a,b)=>Math.min(...a.members.map(m=>m.uend-m.ustart))-Math.min(...b.members.map(m=>m.uend-m.ustart)))[0];}
    if(pin.keys){const found=list.find(p=>p.members.some(m=>pin.keys.has(m.key+'|'+m.edge)));if(found)return found;}
  }
  // Structural contacts can disambiguate a source offset before geometry is used.
  if(view && position===view.caret && view.address?.owner){
    const matches=list.filter(p=>p.members.some(m=>blockAncestors(field,m.el).includes(view.address.owner)));
    if(matches.length===1)return matches[0];
  }
  // Иначе — место, ближайшее к тому, где каретка только что была.
  return field.lastPoint?closest(list,field.lastPoint.x,field.lastPoint.y):list.find(p=>p.hole)||list[0];
}
// Structural address -> geometry. The source offset alone cannot distinguish
// the end of a power/denominator from the central line at the same offset.
function blockAncestors(field,node){
  const ids=[];for(let n=node;n&&n!==field.formula;n=n.parentElement){const id=n.getAttribute?.('data-block');if(id)ids.push(id);}return ids;
}
function blockDom(field,id){
  return id?[...field.formula.querySelectorAll('[data-block]')].find(n=>n.getAttribute('data-block')===id):null;
}
function tokenUnit(field,id){
  if(!id)return null;
  return field.units.find(u=>u.key==='glyph:'+id)||field.units.find(u=>u.key.split(':').at(-1).split(',').includes(id));
}
function roleZone(field,s){
  return field.zones.find(z=>z.role===s.role&&s.operator&&z.operator===s.operator)||
    field.zones.find(z=>z.role===s.role&&(s.node&&z.node===s.node||z.owner===s.componentNode));
}
// Caret size belongs to the typographic register, not to the hit glyph.
const CARET_SCRIPTS=new Set(['msup','msub','msubsup','mroot']);
function caretRegister(node,formula){
  let level=0;
  for(let n=node;n&&n!==formula;n=n.parentElement){
    const p=n.parentElement;
    if(p&&CARET_SCRIPTS.has(p.localName)&&p.firstElementChild!==n)level++;
  }
  return Math.min(level,2);
}
function caretRegisterHeight(fs,s1,s2,level){
  return Math.round(fs*1.18*(level===0?1:level===1?s1:s2)*10)/10;
}
// Numerator and denominator are separate rows, not smaller script registers.
// The base of a power or root belongs to its surrounding line.
function caretLine(node,formula){
  let n=node;
  while(n?.parentElement&&n.parentElement!==formula){
    const p=n.parentElement;
    if(p.localName==='mtd'||p.localName==='mfrac'||CARET_SCRIPTS.has(p.localName)&&p.firstElementChild!==n||
       p.localName==='mover'&&p.firstElementChild!==n)break;
    n=p;
  }
  return n;
}
function caretLineAxis(node){
  if(!node)return null;
  const r=rect(node),middle=(r.top+r.bottom)/2,tag=node.localName;
  if(tag==='mfrac'&&node.firstElementChild&&node.lastElementChild)
    return fractionMid(node.firstElementChild,node.lastElementChild);
  if(CARET_SCRIPTS.has(tag)||tag==='msqrt'||tag==='mover')
    return node.firstElementChild?caretLineAxis(node.firstElementChild):middle;
  if(['mi','mn','mtext','mo'].includes(tag)){
    if(node.classList?.contains('zone-fence')||node.classList?.contains('fence-glyph')||
       tag==='mo'&&/^[|‖]$/.test(node.textContent))return null;
    return r.height?middle:null;
  }
  // Prefer alphabetic/numeric ink to tall fences or a native operator.
  const children=[...node.children||[]];
  const ordinary=children.filter(c=>!['mfrac','mo'].includes(c.localName));
  for(const c of [...ordinary,...children.filter(c=>!ordinary.includes(c))]){
    const axis=caretLineAxis(c);if(Number.isFinite(axis))return axis;
  }
  return null;
}
function standardCaretPoint(field,p){
  const style=getComputedStyle(field.formula),fs=parseFloat(style.fontSize)||34;
  const s1=parseFloat(style.getPropertyValue('--s1'))||.72,s2=parseFloat(style.getPropertyValue('--s2'))||.56;
  const anchor=p.inkAnchor||null;
  const level=Math.min(2,caretRegister(anchor,field.formula)+(p.virtualScript?1:0));
  const height=caretRegisterHeight(fs,s1,s2,level);
  const rawAxis=p.y+p.height/2;
  let axis=p.virtualScript?rawAxis:caretLineAxis(caretLine(anchor,field.formula));
  if(!Number.isFinite(axis))axis=rawAxis;
  return {...p,y:axis-height/2,height,register:level};
}
function mainLinePoint(field,s){
  const zone=roleZone(field,s)||field.zones.find(z=>s.operator&&z.operator===s.operator)||field.zones.find(z=>z.owner===s.componentNode);
  const component=s.component==='division'?(zone?.outer||blockDom(field,s.componentNode)):(blockDom(field,s.componentNode)||zone?.outer);
  const owner=blockDom(field,s.owner);
  const unit=tokenUnit(field,s.anchor);
  const anchor=unit?.dom||owner||component;
  if(!anchor&&!zone)return null;
  const r=rect(component||zone?.outer||anchor),a=rect(anchor||zone.main);
  const fs=parseFloat(getComputedStyle(field.formula).fontSize)||34;
  let axis=a.top+a.height/2,h=Math.max(16,Math.min(a.height,fs*1.1));
  if(zone?.fraction){
    const frac=zone.outer;
    if(frac.firstElementChild&&frac.lastElementChild)axis=fractionMid(frac.firstElementChild,frac.lastElementChild);
    h=clamp(fs*.82,16,56);
  }
  return {x:r.right+(s.component==='root-external'?6:2),y:axis-h/2,height:h,structural:true,inkAnchor:component||zone?.outer||anchor};
}
function spatialPoint(field,view){
  const s=view.spatial;
  if(!s||field.head!==view.caret||field.anchor!==field.head)return null;
  if(s.role==='content'||s.role==='outside-division')return mainLinePoint(field,s);
  const zone=roleZone(field,s),node=blockDom(field,s.node);
  const slot=s.component==='division'?(zone?.slot||node):(node||zone?.slot);
  if(s.role==='degree'&&slot?.hasAttribute('data-default-degree')){
    const r=rect(slot);
    return {...point(r.right,r),structural:true,inkAnchor:slot};
  }
  if(slot&&s.present){
    const base=rect(field.content),places=measure(field,view).byPosition.get(view.caret)||[];
    const leftEdge=s.role==='argument'&&view.caret===s.start;
    const candidates=places.flatMap(p=>p.members.map(m=>({m,p}))).filter(({m})=>m.el&&(m.el===slot||slot.contains(m.el))&&m.edge===(leftEdge?'left':'right'));
    if(candidates.length){
      // A closer source edge within the same semantic slot is legitimate;
      // geometry must never select a different owner or lane.
      const r=rect(slot),targetX=leftEdge?r.left-base.left:field.preferredX??r.right-base.left;
      candidates.sort((a,b)=>Math.abs(a.m.x-targetX)-Math.abs(b.m.x-targetX)||b.m.depth-a.m.depth);
      const {m,p}=candidates[0];
      return {x:base.left+m.x,y:base.top+m.y,height:m.height,place:p,structural:true,inkAnchor:slot};
    }
    const r=rect(slot);
    // Hidden grouping fences have no visual width; use the actual slot edge.
    return {...point(leftEdge?r.left:r.right+1,r),structural:true,inkAnchor:slot};
  }
  const holes=field.units.filter(u=>u.kind==='hole'&&u.start===view.caret&&
    (u.owner===s.list||u.owner===s.componentNode||slot&&slot.contains(u.dom)));
  if(holes.length===1){const r=rect(holes[0].dom);return {...point(r.left,r),structural:true,inkAnchor:holes[0].dom};}
  if(slot&&!s.present){const r=rect(slot);return {...point(r.left,r),structural:true,inkAnchor:slot};}
  const nameToken=view.map.findLast(t=>t.end<= (s.nameEnd??view.caret));
  const anchor=tokenUnit(field,nameToken?.id)?.dom||tokenUnit(field,s.anchor)?.dom||blockDom(field,s.owner);
  if(!anchor)return null;
  const r=rect(anchor),h=clamp(r.height*.7,14,32);
  if(s.lane==='upper')return {x:r.right+2,y:r.top-h*.55,height:h,structural:true,inkAnchor:anchor,virtualScript:true};
  if(s.lane==='lower')return {x:r.right+2,y:r.bottom-h*.45,height:h,structural:true,inkAnchor:anchor,virtualScript:true};
  return {...point(r.right+2,r),structural:true,inkAnchor:anchor};
}
function caretPoint(field,position=field.head,view=field.editor.view()){
  const a=position===view.caret&&field.anchor===field.head?view.fractionAddress:null;
  if(a&&a.key){const p=fractionPlace(field,a);if(p){const base=rect(field.content);return standardCaretPoint(field,{x:base.left+p.x,y:base.top+p.y,height:p.height,place:p,inkAnchor:p.members[0].el,structural:true});}}
  const exact=position===view.caret?spatialPoint(field,view):null;
  if(exact)return standardCaretPoint(field,exact);
  const place=resolvePlace(field,position,view),base=rect(field.content);
  const member=[...place.members].filter(m=>m.el).sort((a,b)=>Math.abs(a.y+a.height/2-centre(place))-Math.abs(b.y+b.height/2-centre(place)))[0];
  return standardCaretPoint(field,{x:base.left+place.x,y:base.top+place.y,height:Math.max(14,place.height),place,inkAnchor:member?.el});
}
// Only an explicit, distinguishable structural contact may select another
// address at the same source offset; geometry never silently changes it.
function focusHintForPlace(field,position,place){
  if(!place)return null;
  const places=measure(field).byPosition.get(position)||[];
  if(places.length<2)return null;
  const owners=p=>new Set(p.members.flatMap(m=>blockAncestors(field,m.el)));
  const own=owners(place),other=new Set(places.filter(p=>p!==place).flatMap(p=>[...owners(p)]));
  const address=field.editor.addressAt(position);
  const contact=address.contacts.find(c=>own.has(c.owner)&&!other.has(c.owner));
  return contact?{owner:contact.owner}:null;
}
// Two edges, not a translating rectangle: the leading edge reaches the next
// lane first. Any necessary horizontal correction occurs at the end.
function caretMotionFrames(from,to){
  const f=(x,t,b,offset)=>({left:x+'px',top:t+'px',height:Math.max(2,b-t)+'px',offset});
  const a=from.top,b=a+from.height,c=to.top,d=c+to.height;
  if(Math.abs((a+b)-(c+d))<2)return [f(from.left,a,b,0),f(to.left,c,d,1)];
  const up=(c+d)<(a+b),top=Math.min(a,c),bottom=Math.max(b,d);
  return [f(from.left,a,b,0),f(from.left,top,bottom,.43),f(from.left,c,d,.77),f(to.left,c,d,1)];
}
function drawCaret(field,target,animate){
  const c=field.caret,previous=field.caretTarget;
  const same=previous&&['left','top','height'].every(k=>Math.abs(previous[k]-target[k])<.25);
  if(same&&!c.hidden)return;
  const base=rect(field.content),r=rect(c);
  const from=field.caretFlight&&r.height?{left:r.left-base.left,top:r.top-base.top,height:r.height}:previous;
  field.caretFlight?.cancel();field.caretFlight=null;c.classList.remove('in-motion');
  field.caretTarget=target;
  Object.assign(c.style,{left:target.left+'px',top:target.top+'px',height:target.height+'px'});
  if(!animate||!from||c.hidden||same||matchMedia('(prefers-reduced-motion: reduce)').matches||!c.animate)return;
  c.classList.add('in-motion');
  const flight=c.animate(caretMotionFrames(from,target),{duration:Math.abs(from.top-target.top)<1?88:165,easing:'cubic-bezier(.22,.65,.24,1)'});
  field.caretFlight=flight;
  flight.onfinish=()=>{if(field.caretFlight===flight){field.caretFlight=null;c.classList.remove('in-motion');}};
}
