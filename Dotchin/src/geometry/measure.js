
// ── Места каретки ─────────────────────────────────────────────────────────────
// Текстовая позиция — это промежуток между символами. На экране у одного промежутка
// может быть несколько допустимых «мест» (конец знаменателя и точка после дроби на
// строке; начало числителя и точка после «+»). Раньше выбор между ними делал
// жёсткий приоритет и сбрасывался при каждой правке, отсюда прыжки.
// Теперь: стопы одной строки сливаются в одно место (каретка в середине зазора
// оператора), разные строки остаются разными местами, а выбор между ними задаёт
// (1) явное действие — клик, вертикальная стрелка, ввод символа — иначе
// (2) близость к предыдущему положению каретки.
const DEPTH_TAGS=new Set(['mfrac','msup','msub','msubsup','msqrt','mroot','mover']);
const MERGE_X=28,MERGE_OVERLAP=.3,STICKY=40;
const depthOf=(field,node)=>{let d=0;for(let n=node?.parentElement;n&&n!==field.formula;n=n.parentElement)if(DEPTH_TAGS.has(n.localName))d++;return d;};
const pinOf=place=>({position:place.position,keys:new Set(place.members.map(m=>m.key+'|'+m.edge))});
function unitGeometry(u){
  if(u.kind==='degree-separator')return null;
  if(u.zoneSlot){
    const inner=rect(u.zoneSlot),outer=rect(u.zoneOuter||u.zoneSlot),open=u.zoneEdge==='open';
    const inside={...point(open?inner.left:inner.right,inner),el:u.zoneSlot};
    const outside={...point(open?outer.left:outer.right,box(outer.left,(outer.top+outer.bottom)/2-10,outer.width,20)),el:u.zoneOuter||u.zoneSlot};
    return {rect:box(inside.x,inside.y,0,inside.height),left:open?outside:inside,right:open?inside:outside};
  }
  const r=rect(u.dom);if(!r.width&&!r.height)return null;
  const at=(x,box,el)=>({...point(x,box),el});
  // The adjacent glyphs (or the draft hole) already supply both stops.
  if(u.kind==='line-break')return null;
  if(u.kind==='fraction'||u.kind==='join'){
    const a=rect(u.before),b=rect(u.after),h=Math.max(4,Math.min(a.height,b.height)*.14);
    const paint=u.kind==='fraction'?box(r.left,fractionMid(u.before,u.after)-h/2,r.width,h):box(Math.min(a.right,b.left)-2,b.top,5,Math.max(8,b.height));
    return {...u,rect:paint,left:at(a.right,a,u.before),right:at(b.left,b,u.after)};
  }
  if(u.kind==='prefix'){
    const b=rect(u.body),paint=box(r.left,r.top,Math.max(5,b.left-r.left),r.height);
    return {...u,rect:paint,left:at(r.left-2,r,u.dom),right:at(b.left,b,u.body)};
  }
  if(u.kind==='close'){
    const b=rect(u.body),outer=rect(u.outer);return {...u,rect:box(b.right,b.top,Math.max(3,outer.right-b.right+4),b.height),left:at(b.right,b,u.body),right:at(outer.right+6,b,u.outer)};
  }
  return {...u,rect:r,left:at(r.left,r,u.dom),right:at(r.right,r,u.dom)};
}
// Раскладка считается один раз на отрисовку и хранится относительно .math-content,
// поэтому не зависит ни от прокрутки, ни от положения поля.
function fractionPlace(field,address,base=rect(field.content)){
  const zone=field.zones.find(z=>z.operator===address.operator&&z.role==='numerator');
  const lower=field.zones.find(z=>z.operator===address.operator&&z.role==='denominator');
  if(!zone||!lower)return null;
  const outer=zone.outer,slot=address.role==='numerator'?zone.slot:address.role==='denominator'?lower.slot:outer;
  const r=rect(slot),isOutside=address.role==='outside',left=address.edge==='before'||address.edge.endsWith('start');
  const axis=isOutside?fractionMid(zone.slot,lower.slot):caretLineAxis(slot)??(r.top+r.bottom)/2;
  const height=Math.max(16,parseFloat(getComputedStyle(field.formula).fontSize)||34);
  const x=(left?r.left:r.right)-base.left+(isOutside?(left?-3:3):0),y=axis-base.top-height/2;
  const member={position:address.position,x,y,height,key:address.key,edge:left?'left':'right',kind:'fraction-address',ustart:address.position,uend:address.position,depth:depthOf(field,slot),el:slot};
  return {position:address.position,x,y,height,depth:member.depth,members:[member],fraction:address,top:y,bottom:y+height,minX:x,maxX:x,exit:!left};
}
function measure(field,view=null){
  if(field.layout)return field.layout;
  const base=rect(field.content),units=[],all=[],route=view?.fractionRoute??field.editor.fractionRoute?.()??{points:[],hidden:[]};
  const mixedFences=new Set(route.mixedFenceIds||[]),aliases={...route.mixedAliases};
  const protectedPositions=new Set(route.points.map(a=>a.position));
  for(const u of field.units){
    if(u.zoneSlot&&u.zoneEdge==='open'&&!protectedPositions.has(u.start)&&!route.hidden.includes(u.start))aliases[u.start]=u.end;
    if(u.dom.hasAttribute('data-mixed-join'))aliases[u.end]=u.start;
  }
  const canonical=position=>{const seen=new Set();while(Object.hasOwn(aliases,position)&&!seen.has(position)){seen.add(position);position=aliases[position];}return position;};
  for(const u of field.units){
    if(mixedFences.has(u.key.split(':').at(-1))||u.dom.hasAttribute('data-mixed-join'))continue;
    if(u.zoneSlot){
      if(u.zoneEdge==='close'&&['msup','msub','msubsup'].includes(u.zoneOuter?.localName)&&!protectedPositions.has(u.end)){
        const r=rect(u.zoneOuter);
        all.push({position:canonical(u.end),x:r.right-base.left+2,y:r.top-base.top,height:r.height,key:'exit:'+u.key,edge:'right',kind:'exit',ustart:u.end,uend:u.end,depth:depthOf(field,u.zoneOuter),el:u.zoneOuter});
      }
      continue;
    }
    const g=unitGeometry(u);if(!g)continue;
    const stop=(s,edge,position)=>({position:canonical(position),x:s.x-base.left,y:s.y-base.top,height:s.height,key:u.key,edge,kind:u.kind,ustart:u.start,uend:u.end,depth:depthOf(field,s.el),el:s.el});
    units.push({key:u.key,kind:u.kind,start:u.start,end:u.end,rect:box(g.rect.left-base.left,g.rect.top-base.top,g.rect.width,g.rect.height)});
    all.push(stop(g.left,'left',u.start));
    if(u.kind!=='hole')all.push(stop(g.right,'right',u.end));
  }
  if(!all.length){const r=rect(field.formula);all.push({position:0,x:r.left+2-base.left,y:r.top+2-base.top,height:36,key:'empty',edge:'left',kind:'hole',ustart:0,uend:0,depth:0});}
  const byPosition=new Map(),places=[],overlap=(g,s)=>Math.min(g.bottom,s.y+s.height)-Math.max(g.top,s.y);
  for(const s of all)(byPosition.get(s.position)||byPosition.set(s.position,[]).get(s.position)).push(s);
  const order=[...byPosition.keys()].sort((a,b)=>a-b);
  for(const position of order){
    const groups=[];
    for(const s of byPosition.get(position).sort((a,b)=>a.x-b.x)){
      const g=groups.find(g=>g.depth===s.depth&&overlap(g,s)>=MERGE_OVERLAP*Math.min(g.height,s.height)&&s.x-g.maxX<=MERGE_X);
      if(g){g.members.push(s);g.maxX=Math.max(g.maxX,s.x);g.top=Math.min(g.top,s.y);g.bottom=Math.max(g.bottom,s.y+s.height);g.height=g.bottom-g.top;}
      else groups.push({position,depth:s.depth,members:[s],minX:s.x,maxX:s.x,top:s.y,bottom:s.y+s.height,height:s.height});
    }
    // Порядок мест внутри одного промежутка — порядок обхода слева направо: сначала выходы
    // (правые края, от самой вложенной строки наружу), затем входы (левые края, снаружи внутрь).
    const done=groups.map(g=>({...g,x:(g.minX+g.maxX)/2,y:g.top,hole:g.members.some(m=>m.kind==='hole'),exit:g.members.some(m=>m.edge==='right')}));
    done.sort((a,b)=>a.exit!==b.exit?(a.exit?-1:1):a.exit?b.depth-a.depth||a.x-b.x:a.depth-b.depth||a.x-b.x);
    byPosition.set(position,done);
    places.push(...byPosition.get(position));
  }
  // At the invisible opening use the actual first whole-part glyph,
  // not a second contact inherited from the preceding sign.
  for(const pos of route.mixedOpenings||[]){
    const list=byPosition.get(pos)||[],actual=list.find(p=>p.members.some(m=>m.edge==='left'&&m.ustart===pos));
    if(actual)byPosition.set(pos,[actual]);
  }
  const hidden=new Set(route.hidden),grouped=new Map();
  for(const a of route.points){const place=fractionPlace(field,a,base);if(place)(grouped.get(a.position)||grouped.set(a.position,[]).get(a.position)).push(place);}
  // At division boundaries only the executor's ordered addresses survive.
  // Normal positions elsewhere keep their existing geometric stops.
  for(const pos of hidden)byPosition.delete(pos);
  for(const [pos,ps] of grouped)byPosition.set(pos,ps);
  // One offset can carry two editable contacts at the end of √x.
  for(const u of field.units)if(u.legacyAnchor&&u.rootRange){
    const pos=u.rootRange[1],list=byPosition.get(pos);
    if(!list||protectedPositions.has(pos)||!u.body.querySelector('mi,mn,mo')&&!u.body.matches('mi,mn,mo'))continue;
    const inside=list.find(p=>p.members.some(m=>u.body.contains(m.el)&&m.edge==='right'));
    if(!inside)continue;
    inside.radical={key:'radical:'+u.legacyAnchor,outside:false};
    const outer=rect(u.dom),x=outer.right-base.left+6;
    const outside=list.find(p=>p!==inside&&p.members.some(m=>!u.dom.contains(m.el)));
    if(outside)outside.radical={key:'root-external:'+u.legacyAnchor,outside:true};
    else list.push({...inside,x,minX:x,maxX:x,depth:depthOf(field,u.dom),
      radical:{key:'root-external:'+u.legacyAnchor,outside:true},
      members:[{...inside.members[0],x,el:u.dom,key:'exit:'+u.legacyAnchor}]});
  }
  const ordered=[...byPosition.keys()].sort((a,b)=>a-b).flatMap(pos=>byPosition.get(pos));
  return field.layout={units,places:ordered,byPosition};
}
