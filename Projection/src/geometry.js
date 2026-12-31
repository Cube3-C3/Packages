// A knowledge post references existing rows; use each row's normal projection.
function knowledgeMemberProjection(member){
 if(['statements','resources'].includes(member.source))return make('p',title(member)+' · '+label(member.raw.description),'caption');
 if(member.source==='geometry')return make('div',member.raw.conclusion,'geometry-conclusion');
 if(!['formulas','blocks'].includes(member.source))return ruleProjection(member);
 const zone=make('div',null,'knowledge-context-formula');
 renderMath(member,zone,{post:false,form:member.source==='formulas'?activeForm(member):null});
 return zone;
}
function knowledgeMemberConditions(member){
 if(member.source!=='formulas')return member.raw.conditions?[member.raw.conditions]:[];
 const form=activeForm(member),base=presentationText(member,'conditions',form),extra=form?.conditions;
 return [form?.condition_scope==='replace'?null:base,extra].filter(Boolean).filter((v,i,a)=>a.findIndex(x=>JSON.stringify(x)===JSON.stringify(v))===i);
}
// Scene data describes the geometric objects; a rule's givens are the sole source of both equations and highlights.
// The same semantic vertex tokens drive static notation, live formulas and SVG labels.
function geometryNotationTokens(scene,rule){
 const objects=new Map(scene.objects.map(o=>[o.id,o]));
 const literal=text=>({text}),vertex=id=>({vertex:id});
 function notation(id){
  const o=objects.get(id);
  return o.kind==='angle'?[literal('∠'),vertex(o.points[1])]:o.points.map(vertex);
 }
 function join(parts,separator){return parts.flatMap((part,i)=>i?[literal(separator),...part]:part);}
 const premises=rule.givens.map(g=>({
  key:JSON.stringify([g.objects,g.value||'']),
  tokens:join([...g.objects.map(notation),...(g.value?[[literal(g.value)]]:[])],' = ')
 }));
 return {premises,conclusion:[literal('⇒ '),...join(scene.triangles.map(ids=>[literal('△'),...ids.map(vertex)]),' '+scene.relation.text+' ')]};
}
function geometryTokenText(tokens,names){return tokens.map(t=>t.vertex?names[t.vertex]:t.text).join('');}
function geometryPremises(scene,rule,names){
 if(!names)names=Object.fromEntries(scene.vertices.map(v=>[v.id,v.label]));
 return geometryNotationTokens(scene,rule).premises.map(p=>geometryTokenText(p.tokens,names));
}
function triangleConclusion(scene,names){
 return scene.triangles.map(ids=>'△'+ids.map(id=>names[id]).join('')).join(' '+scene.relation.text+' ');
}
// The outgoing and incoming glyph share a single timeline. Only the glyph moves,
// never its equation, punctuation, or the surrounding description.
function geometryGlyphPhase(node,phase){
 if(!node.style)return;
 if(!phase){
  node.style.removeProperty('translate');node.style.removeProperty('opacity');
  if(!node.getAttribute('style'))node.removeAttribute('style');
  return;
 }
 const {offset,opacity}=phase;
 node.style.translate='0 '+offset.toFixed(3)+'em';
 node.style.opacity=String(opacity);
}
function geometryRollPhase(t,direction){
 if(t<=.25||t>=.75)return null;
 const p=(t-.25)/.5, incoming=p>=.5,progress=incoming?(p-.5)*2:p*2;
 return {offset:direction*.85*(incoming?1-progress:-progress),opacity:incoming?progress:1-progress};
}
function geometryNotationView(scene,premises,conclusion){
 const rows=new Map();
 let active=[],lastRule=null,conclusionView=null;
 function build(root,tokens,names){
  const glyphs=[];
  for(const token of tokens){
   if(token.vertex){
    const node=make('span',names[token.vertex],'geometry-glyph');
    node.dataset.vertexToken=token.vertex;
    if(names[token.vertex].endsWith('′'))node.dataset.primed='true';
    root.append(node);glyphs.push({node,id:token.vertex});
   }else root.append(make('span',token.text,'geometry-operator'));
  }
  return {root,glyphs};
 }
 function update(view,names,phase,changing){
  for(const {node,id} of view.glyphs){
   if(node.textContent!==names[id])node.textContent=names[id];
   geometryGlyphPhase(node,changing?.has(id)?phase:null);
  }
 }
 return {
  paint(rule,names,phase=null,changing=null){
   if(lastRule!==rule.id){
    const spec=geometryNotationTokens(scene,rule);
    active=spec.premises.map((p,i)=>{
     let view=rows.get(p.key);
     if(!view){view=build(make('span',null,'geometry-notation'),p.tokens,names);rows.set(p.key,view);}
     view.root.className='geometry-notation scene-mark-'+(i+1);
     return view;
    });
    const wanted=new Set(active.map(v=>v.root));
    for(const node of [...premises.children])if(!wanted.has(node))node.remove();
    active.forEach(({root},i)=>{if(premises.children[i]!==root)premises.insertBefore(root,premises.children[i]||null);});
    if(!conclusionView)conclusionView=build(conclusion,spec.conclusion,names);
    lastRule=rule.id;
   }
   for(const view of [...active,conclusionView])update(view,names,phase,changing);
  }
 };
}
// Mulberry32. Each history position has its own stream, independent of the selected rule.
function triangleConfiguration(scene,type,seed){
 let state=seed>>>0;
 function random(){
  let z=state=(state+0x6D2B79F5)>>>0;
  z=Math.imul(z^z>>>15,z|1);
  z^=z+Math.imul(z^z>>>7,z|61);
  return ((z^z>>>14)>>>0)/4294967296;
 }
 const pick=random(),letters=pick<.4?'ABC':pick<.7?'KLM':'DEF';
 const clockwise=random()<.5,reflected=random()<.25,category=random();
 const names={},rad=Math.PI/180;
 scene.triangles.forEach((ids,i)=>ids.forEach((id,j)=>names[id]=letters[j]+(i?'′':'')));
 for(let attempt=0;attempt<8;attempt++){
  const scale=.85+.35*random(),length=112*scale;
  const rotations=[36*random()-18,36*random()-18];
  let shape;
  if(type==='general'){
   // B is largest. Split the remaining angle so neither base angle exceeds B.
   const b=category<.45?62+22.99*random():category<.8?95.01+34.98*random():85+10*random();
   const min=Math.max(25,180-2*b),a=min+(180-b-2*min)*random();
   const ab=length*Math.sin((180-a-b)*rad)/Math.sin(b*rad);
   shape=[[0,0],[ab*Math.cos(a*rad),-ab*Math.sin(a*rad)],[length,0]];
  }else if(type==='right'){
   const ratio=category<.3?1+.2*random():category<.75?1.2+.4*random():1.6+.4*random();
   const leg=length/Math.hypot(1,ratio);
   shape=[[0,0],[0,-leg],[leg*ratio,0]];
  }else{
   shape=[[0,0],[length/2,-length*Math.sqrt(3)/2],[length,0]];
  }
  const points={},offsets={};
  scene.triangles.forEach((ids,i)=>{
   const sign=clockwise!==(i===1&&reflected)?1:-1;
   const cos=Math.cos(rotations[i]*rad),sin=Math.sin(rotations[i]*rad);
   const coords=shape.map(([x,y])=>[sign*x*cos-y*sin,sign*x*sin+y*cos]);
   const center=[94+i*202,85].map((c,k)=>{
    const values=coords.map(p=>p[k]);
    return c-(Math.max(...values)+Math.min(...values))/2;
   });
   ids.forEach((id,j)=>{
    const p=coords[j];
    points[id]=p.map((x,k)=>x+center[k]);
    // Place text on the exterior angle bisector, including after reflection.
    const delta=[0,0];
    for(const q of coords)if(q!==p){
     const d=Math.hypot(p[0]-q[0],p[1]-q[1]);
     for(let k=0;k<2;k++)delta[k]+=(p[k]-q[k])/d;
    }
    offsets[id]=delta.map(x=>16*x/Math.hypot(...delta));
   });
  });
  const fits=scene.triangles.every((ids,i)=>ids.every(id=>{
   const [x,y]=points[id].map((v,k)=>v+offsets[id][k]);
   return Math.abs(x-94-i*202)<84&&Math.abs(y-85)<85;
  }));
  if(fits)return {points,offsets,names,scale,rotations,clockwise,reflected,seed};
 }
 // The catalog contains a validated static pair for every family.
 const offsets=Object.fromEntries(scene.vertices.map(v=>[v.id,v.offset]));
 const points=Object.fromEntries(Object.entries(scene.configurations[type].points)
  .map(([id,[x,y]])=>[id,[x,y+(seed%2?2:-2)]]));
 return {points,offsets,names,seed,fallback:true};
}
// Interpolate one intrinsic shape and place two congruent copies in their own frames.
function triangleMorph(scene,from,to,t){
 if(t<=0)return from;if(t>=1)return to;
 const mix=(a,b)=>a+(b-a)*t;
 function frame(layout,ids){
  const [a,b,c]=ids.map(id=>layout.points[id]),dx=c[0]-a[0],dy=c[1]-a[1],length=Math.hypot(dx,dy),ux=dx/length,uy=dy/length;
  const bx=b[0]-a[0],by=b[1]-a[1],height=ux*by-uy*bx;
  return {length,x:(ux*bx+uy*by)/length,y:Math.abs(height)/length,sign:Math.sign(height),angle:Math.atan2(dy,dx),
   center:[0,1].map(k=>(Math.min(a[k],b[k],c[k])+Math.max(a[k],b[k],c[k]))/2)};
 }
 const a=frame(from,scene.triangles[0]),b=frame(to,scene.triangles[0]);
 const length=mix(a.length,b.length),x=mix(a.x,b.x),y=mix(a.y,b.y),points={},offsets={},opacity=[];
 scene.triangles.forEach((ids,i)=>{
  const p=frame(from,ids),q=frame(to,ids),flip=p.sign!==q.sign,sign=t<.5?p.sign:q.sign;
  const angle=p.angle+Math.atan2(Math.sin(q.angle-p.angle),Math.cos(q.angle-p.angle))*t,cos=Math.cos(angle),sin=Math.sin(angle);
  const coords=[[0,0],[length*x,length*y*sign],[length,0]].map(([x,y])=>[x*cos-y*sin,x*sin+y*cos]);
  const center=p.center.map((v,k)=>mix(v,q.center[k])-(Math.min(...coords.map(z=>z[k]))+Math.max(...coords.map(z=>z[k])))/2);
  ids.forEach((id,j)=>{
   const p=coords[j],delta=[0,0];points[id]=p.map((v,k)=>v+center[k]);
   for(const q of coords)if(q!==p){const d=Math.hypot(p[0]-q[0],p[1]-q[1]);for(let k=0;k<2;k++)delta[k]+=(p[k]-q[k])/d;}
   offsets[id]=delta.map(v=>16*v/Math.hypot(...delta));
  });
  // A reflection cannot be continuous in the plane without degeneracy.
  opacity.push(flip?Math.min(1,Math.abs(t-.5)/.17):1);
 });
 return {points,offsets,names:t<.5?from.names:to.names,opacity};
}
function geometrySceneModel(scene,rule=null){
 const configuration=rule?.configuration||scene.default_configuration;
 const cfg=scene.configurations[configuration];
 if(!cfg)throw Error('Unknown geometry configuration '+configuration);
 const marks=new Map();
 (rule?.givens||[]).forEach((g,i)=>g.objects.forEach(id=>marks.set(id,i+1)));
 return {configuration,points:cfg.points,rightAngles:new Set(cfg.right_angles||[]),marks};
}
const geoSvgNS='http://www.w3.org/2000/svg';
function geometrySvg(tag,attrs={},text=null){
 const node=document.createElementNS(geoSvgNS,tag);
 for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));
 if(text!==null)node.textContent=text;return node;
}
function geometryAnglePath(points,r,right=false){
 const [p,v,q]=points,unit=a=>{const x=a[0]-v[0],y=a[1]-v[1],d=Math.hypot(x,y);return [x/d,y/d];},u=unit(p),w=unit(q);
 const a=[v[0]+u[0]*r,v[1]+u[1]*r],b=[v[0]+w[0]*r,v[1]+w[1]*r];
 if(right){const k=[v[0]+(u[0]+w[0])*r,v[1]+(u[1]+w[1])*r];return 'M '+a.join(' ')+' L '+k.join(' ')+' L '+b.join(' ');}
 const sweep=u[0]*w[1]-u[1]*w[0]>0?1:0;
 return 'M '+a.join(' ')+' A '+r+' '+r+' 0 0 '+sweep+' '+b.join(' ');
}
function geometryScene(scene,layout,rule,root=null,phase=null,changing=null){
 if(!root){
  root=make('figure',null,'geometry-scene');
  const svg=geometrySvg('svg',{viewBox:scene.view_box.join(' '),role:'img',preserveAspectRatio:'xMidYMid meet'});
  const groups=scene.triangles.map(()=>geometrySvg('g'));svg.append(...groups);root.append(svg);
  root.geometryNodes={svg,groups,nodes:new Map()};
 }
 const {svg,groups,nodes}=root.geometryNodes,seen=new Set(),counts=new Map(),orders=new Map();
 const description=label(rule.name)+' · '+triangleConclusion(scene,layout.names);
 if(root.geometryLabel!==description){svg.setAttribute('aria-label',description);root.geometryLabel=description;}
 function emit(parent,tag,attrs,text=null){
  const base=tag+'|'+(attrs['data-object']||attrs['data-mark-for']||attrs['data-vertex']||'relation');
  const i=counts.get(base)||0;counts.set(base,i+1);const key=base+'|'+i;seen.add(key);
  let node=nodes.get(key);
  if(!node){node=geometrySvg(tag,attrs,text);nodes.set(key,node);parent.append(node);}
  else{
   for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));
   if(text!==null&&node.textContent!==text)node.textContent=text;
  }
  if(attrs['data-vertex'])geometryGlyphPhase(node,changing?.has(attrs['data-vertex'])?phase:null);
  if(!orders.has(parent))orders.set(parent,[]);orders.get(parent).push(node);
  return node;
 }
 const model=geometrySceneModel(scene,rule);
 model.points=layout.points;
 root.dataset.case=rule.id;root.dataset.configuration=model.configuration;
 const shortest=Math.min(...scene.objects.filter(o=>o.kind==='segment').map(o=>{
  const [a,b]=o.points.map(id=>model.points[id]);return Math.hypot(a[0]-b[0],a[1]-b[1]);
 }));
 const radius=Math.min(1,shortest/78);
 const groupFor=id=>groups[scene.triangles.findIndex(ids=>ids.includes(id))];
 groups.forEach((g,i)=>g.setAttribute('opacity',String(layout.opacity?.[i]??1)));
 for(const o of scene.objects){
  const parts=groupFor(o.points[0]);
  const points=o.points.map(id=>model.points[id]),mark=model.marks.get(o.id),cls=mark?' scene-mark-'+mark:'';
  if(o.kind==='segment'){
   const [a,b]=points;
   emit(parts,'line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],class:'scene-segment'+(mark?' scene-highlight'+cls:''),'data-object':o.id});
   if(mark){const dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy),ux=dx/d,uy=dy/d,nx=-uy,ny=ux;
    for(let k=0;k<mark;k++){const shift=(k-(mark-1)/2)*6,x=(a[0]+b[0])/2+ux*shift,y=(a[1]+b[1])/2+uy*shift;emit(parts,'line',{x1:x-nx*6,y1:y-ny*6,x2:x+nx*6,y2:y+ny*6,class:'scene-mark'+cls,'data-mark-for':o.id});}
   }
  }else if(o.kind==='angle'&&(mark||model.rightAngles.has(o.id))){
   const right=model.rightAngles.has(o.id),count=right?1:(mark||1);
   for(let i=0;i<count;i++)emit(parts,'path',{d:geometryAnglePath(points,(right?12:14+5*i)*radius,right),class:'scene-mark'+(cls||' scene-mark-1'),'data-object':o.id,'data-mark-for':o.id});
  }
 }
 for(const v of scene.vertices){const p=model.points[v.id];emit(groupFor(v.id),'text',{x:p[0]+layout.offsets[v.id][0],y:p[1]+layout.offsets[v.id][1],'data-vertex':v.id},layout.names[v.id]);}
 if(scene.relation)emit(svg,'text',{x:scene.relation.x,y:scene.relation.y,class:'scene-relation'},scene.relation.text);
 for(const [key,node] of nodes)if(!seen.has(key)){node.remove();nodes.delete(key);}
 for(const parent of groups){const order=orders.get(parent)||[];order.forEach((node,i)=>{if(parent.children[i]!==node)parent.insertBefore(node,parent.children[i]||null);});}
 return root;
}
// Axis lock belongs to a pointer or a wheel burst, never to the next gesture.
function bindSceneNavigation(stage,move,preview){
 let drag=null;
 const axis=(x,y)=>Math.abs(x)>Math.abs(y)?'x':'y';
 stage.addEventListener('pointerdown',e=>{
  if(drag||!e.isPrimary||e.button!==0||e.target?.closest?.('button,a,input,select'))return;
  stage.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,x:e.clientX,y:e.clientY};
 });
 stage.addEventListener('pointermove',e=>{
  if(drag?.id!==e.pointerId)return;
  const x=e.clientX-drag.x,y=e.clientY-drag.y;
  if(!drag.axis&&Math.max(Math.abs(x),Math.abs(y))<9)return;
  drag.axis??=axis(x,y);
  drag.distance=drag.axis==='x'?x:y;
  preview?.(drag.axis,drag.distance);

 });
 function finish(e){
  if(drag?.id!==e.pointerId)return;
  const {axis:a,distance}=drag;drag=null;
  if(e.type==='pointerup'&&a&&Math.abs(distance)>=34)move(a,-Math.sign(distance));
  else if(a&&preview)move(a,0);
 }
 for(const event of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(event,finish);
 let last=-Infinity,total=0,locked,spent;
 stage.addEventListener('wheel',e=>{
  if(e.ctrlKey)return;
  e.preventDefault();
  const now=performance.now(),x=e.shiftKey&&!e.deltaX?e.deltaY:e.deltaX,y=e.shiftKey?0:e.deltaY;
  if(now-last>170){locked=axis(x,y);total=0;spent=false;}
  last=now;
  if(spent||drag)return;
  total+=(locked==='x'?x:y)*(e.deltaMode===1?16:e.deltaMode===2?100:1);
  if(Math.abs(total)>=32){spent=true;move(locked,Math.sign(total));}
 },{passive:false});
}

// Both the highlighted geometry and the displayed relation use the same pair.
// Angle labels are model-local; no duplicated per-variant equations.
function anglePairVariants(scene,rule){
 return rule.pairs.map(pair=>({...rule,pair}));
}
function anglePairFormula(scene,rule){
 const cfg=scene.configurations[rule.configuration];
 const [a,b]=(rule.pair||rule.pairs[0]).map(id=>'∠'+cfg.angles.find(o=>o.id===id).label);
 return rule.relation==='equal'?a+' = '+b:a+' + '+b+' = 180°';
}
function anglePairScene(scene,rule){
 const cfg=scene.configurations[rule.configuration],pair=rule.pair||rule.pairs[0],selected=new Set(pair);
 const figure=make('figure',null,'geometry-scene angle-pair-scene');
 figure.dataset.case=rule.id;figure.dataset.configuration=rule.configuration;
 const svg=geometrySvg('svg',{viewBox:scene.view_box.join(' '),role:'img',preserveAspectRatio:'xMidYMid meet',
  'aria-label':label(rule.name)+' · '+anglePairFormula(scene,rule)});
 figure.append(svg);
 const point=id=>cfg.points[id];
 for(const line of cfg.lines){
  const [a,b]=line.points.map(point);
  svg.append(geometrySvg('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],class:'angle-pair-line','data-line':line.id}));
  const dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy),ux=dx/d,uy=dy/d;
  if(cfg.parallel?.includes(line.id)){
   const x=a[0]+dx*.22,y=a[1]+dy*.22;
   svg.append(geometrySvg('path',{d:'M '+[x-5*ux+4*uy,y-5*uy-4*ux].join(' ')+' L '+[x+3*ux,y+3*uy].join(' ')+' L '+[x-5*ux-4*uy,y-5*uy+4*ux].join(' '),class:'angle-pair-parallel'}));
  }
  svg.append(geometrySvg('text',{x:b[0]+8*ux+6*uy,y:b[1]+8*uy-6*ux,class:'angle-pair-line-label'},line.label));
 }
 for(const angle of cfg.angles){
  const points=angle.points.map(point),[a,v,b]=points;
  const unit=p=>{const x=p[0]-v[0],y=p[1]-v[1],d=Math.hypot(x,y);return [x/d,y/d]};
  const u=unit(a),w=unit(b),bis=[u[0]+w[0],u[1]+w[1]],l=Math.hypot(...bis);
  if(selected.has(angle.id)){
   const arc=geometryAnglePath(points,20),mark=rule.relation==='supplementary'&&angle.id===pair[1]?'scene-mark-2':'scene-mark-1';
   svg.append(geometrySvg('path',{d:arc.replace('M ','M '+v.join(' ')+' L ')+' Z',class:'angle-pair-fill '+mark}));
   svg.append(geometrySvg('path',{d:arc,class:'scene-mark '+mark,'data-mark-for':angle.id,'data-object':angle.id}));
  }
  const r=30;
  svg.append(geometrySvg('text',{x:v[0]+r*bis[0]/l,y:v[1]+r*bis[1]/l,class:'angle-pair-number'+(selected.has(angle.id)?' angle-pair-selected '+(rule.relation==='supplementary'&&angle.id===pair[1]?'scene-mark-2':'scene-mark-1'):''),'data-angle':angle.id},angle.label));
 }
 return figure;
}

// A page owns coordinates. The active statement selects only its marks.
function diagramScene(group,member){
 const {points,edges,circles,extensions={}}=group;
 const rule=group.rules.find(r=>r.id===member.id),{marks}=rule;
 const fig=make('figure',null,'geometry-scene diagram');
 const svg=geometrySvg('svg',{viewBox:'0 0 320 240',role:'img','aria-label':title(member)+' · '+member.raw.expression});
 fig.append(svg);fig.dataset.case=member.id;
 const draw=(tag,attrs,text)=>svg.append(geometrySvg(tag,attrs,text));
 const visible=new Set(),coords=s=>[...s].map(k=>{visible.add(k);return points[k]});
 const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
 if(rule.fill&&rule.fill!=='disk')draw('polygon',{points:coords(rule.fill).map(p=>p.join(',')).join(' '),class:'geo-area'});
 for(const id of new Set([...circles,...(rule.circle?[rule.circle]:[])])){
  const [a,b]=coords(id);
  draw('circle',{cx:a[0],cy:a[1],r:dist(a,b),class:(rule.circle===id?'geo-active':'geo-base')+(rule.fill==='disk'?' geo-area':'')});
 }
 for(const id of [...edges,...marks.filter(k=>k.length===2&&!edges.includes(k))]){
  const [a,b]=coords(id),l=dist(a,b),x=(b[0]-a[0])/l,y=(b[1]-a[1])/l;
  const start=extensions[id]==='both'?24:0,end=extensions[id]?24:0;
  const A=[a[0]-x*start,a[1]-y*start],B=[b[0]+x*end,b[1]+y*end];
  draw('line',{x1:A[0],y1:A[1],x2:B[0],y2:B[1],class:marks.includes(id)?'geo-active':'geo-base'});
  function arrow([u,v],s){
   const wing=k=>[u-s*8*x+k*4*y,v-s*8*y-k*4*x].join(',');
   draw('polyline',{points:wing(1)+' '+u+','+v+' '+wing(-1),class:'geo-base'});
  }
  if(start)arrow(A,-1);if(end)arrow(B,1);
 }
 for(const id of marks){
  if(id.length===1)visible.add(id);
  if(id.length<3)continue;
  const arc=id.startsWith('~'),[a,v,b]=coords(arc?id.slice(1):id);
  const right=Math.abs((a[0]-v[0])*(b[0]-v[0])+(a[1]-v[1])*(b[1]-v[1]))<.01;
  draw('path',{d:geometryAnglePath([a,v,b],arc?dist(a,v):right?10:21,!arc&&right),class:'geo-active'});
 }
 for(const [x,y,text] of rule.labels||[])draw('text',{x,y,class:'geo-name geo-measure'},text);
 for(const k of visible){
  const [x,y]=points[k],dx=x-160,dy=y-120,l=Math.hypot(dx,dy);
  const offset=group.offsets?.[k]||(!l?[0,-14]:[dx*14/l,dy*14/l]);
  draw('circle',{cx:x,cy:y,r:3.1,class:'geo-dot'});
  draw('text',{x:x+offset[0],y:y+offset[1],class:'geo-name'},k);
 }
 return fig;
}
