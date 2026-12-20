// A knowledge post references existing rows; use each row's normal projection.
function knowledgeMemberProjection(member){
 if(['statements','resources'].includes(member.source))return make('p',title(member)+' · '+label(member.raw.description),'caption');
 if(member.source==='geometry')return make('div',member.raw.conclusion,'geometry-conclusion');
 if(member.source!=='formulas')return ruleProjection(member);
 const zone=make('div',null,'knowledge-context-formula');
 renderMath(member,zone,{post:false,form:activeForm(member)});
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
  if(drag||!e.isPrimary||e.button!==0)return;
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
const triangleSessions=new WeakMap();
function geometryPostContent(el,row,post,bottom){
 const source=row.knowledgePost.scene;
 // Cached scenes from the original release stored the same ordered IDs in vertices.
 const ids=source.vertices.map(v=>v.id);
 const scene=source.triangles?source:{...source,triangles:[ids.slice(0,3),ids.slice(3)],view_box:[0,-12,390,194]};
 // A search can match one member. Keep all groups available in the opened post.
 const byId=new Map(rows.filter(r=>r.source==='geometry'&&gradeVisible(r)).map(r=>[r.id,r.raw]));
 const eligible=row.knowledgePost.groups.map(g=>({...g,rules:g.rules.map(ref=>byId.get(ref.id)).filter(Boolean)})).filter(g=>g.rules.length);
 const groups=eligible.map(g=>g.rules);
 const rules=groups.flat();
 const triangleSession=triangleSessions.get(source)||{seed:Math.floor(Math.random()*4294967296),position:0,index:0};
 triangleSessions.set(source,triangleSession);
 const cursor={...triangleSession};
 if(!rules[cursor.index])cursor.index=0;
 el.classList.add('geometry-scene-card');
 function draw(){
  const rule=rules[cursor.index],seed=(cursor.seed+cursor.position)>>>0;
  const layout=triangleConfiguration(scene,rule.configuration,seed);
  const figure=geometryScene(scene,layout,rule);
  figure.dataset.seed=seed;
  return {rule,figure,names:layout.names,layout};
 }
 if(!post){el.append(draw().figure,bottom);return;}
 const stage=make('div',null,'triangle-stage'),nav=make('nav',null,'triangle-nav');
 stage.tabIndex=0;
 stage.setAttribute('aria-live','polite');
 const hint=t('↔ Признак   ·   ↕ Чертёж','↔ Criterion   ·   ↕ Drawing');
 stage.setAttribute('aria-label',hint);
 const tiles=[],titles=eligible.map(g=>label(g.short_name||g.name));
 groups.forEach((g,i)=>{
  const group=make('div',null,'triangle-group'),strip=make('div');
  for(const [j,m] of g.entries()){
   const index=tiles.length;
   const tile=button(String(j+1),()=>move('x',index-cursor.index),'geometry-criterion');
   tile.dataset.geometryRule=m.id;
   tile.setAttribute('aria-label',titles[i]+' · '+label(m.name));
   tiles.push(tile);strip.append(tile);
  }
  group.append(strip,make('span',titles[i]));nav.append(group);
 });
 const first=draw(),figure=first.figure,page=make('section',null,'triangle-page');
 const heading=make('h2',label(first.rule.name)),premises=make('div',null,'geometry-premises'),conclusion=make('div',null,'geometry-conclusion');
 page.append(heading,figure,premises,conclusion);stage.append(page);
 let layout=first.layout,rule=first.rule,frame=0,pending=null;
 const notation=geometryNotationView(scene,premises,conclusion);
 function writeNotation(r,names,phase=null,changing=null){
  const title=label(r.name);if(heading.textContent!==title)heading.textContent=title;
  notation.paint(r,names,phase,changing);
 }
 function paint(r,l,phase=null,changing=null){geometryScene(scene,l,r,figure,phase,changing);}
 function finish(){
  if(frame){cancelAnimationFrame(frame);frame=0;}
  if(pending){
   layout=pending.layout;rule=pending.rule;
   paint(rule,layout);writeNotation(rule,layout.names);pending=null;
  }
  delete stage.dataset.morphing;
 }
 function move(axis,delta){
  if(!delta||axis==='y'&&cursor.position+delta<0)return false;
  finish();
  if(axis==='x')cursor.index=(cursor.index+delta+rules.length)%rules.length;
  else cursor.position+=delta;
  const seed=(cursor.seed+cursor.position)>>>0,next=rules[cursor.index],target=triangleConfiguration(scene,next.configuration,seed);
  figure.dataset.seed=seed;
  tiles.forEach((tile,i)=>tile.setAttribute('aria-pressed',String(i===cursor.index)));
  if(axis==='x'||!motionEnabled(stage)){
   // Within a family, the same seed means the same layout: only emphasis changes.
   // Crossing families requires the corresponding valid geometry.
   layout=target;rule=next;paint(rule,layout);writeNotation(rule,layout.names);return true;
  }
  const startLayout=layout,direction=Math.sign(delta);
  pending={layout:target,rule:next};stage.dataset.morphing='true';
  let started=null;
  const changing=new Set(Object.keys(target.names).filter(id=>target.names[id]!==startLayout.names[id]));
  function tick(now){
   if(started===null)started=now;
   const raw=Math.min(1,(now-started)/340),t=raw*raw*(3-2*raw);
   const current=triangleMorph(scene,startLayout,target,t),phase=geometryRollPhase(t,direction);
   paint(next,current,phase,changing);
   writeNotation(next,current.names,phase,changing);
   if(raw<1)frame=requestAnimationFrame(tick);
   else{frame=0;layout=target;rule=next;pending=null;delete stage.dataset.morphing;}
  }
  frame=requestAnimationFrame(tick);
  return true;
 }
 writeNotation(rule,layout.names);tiles.forEach((tile,i)=>tile.setAttribute('aria-pressed',String(i===cursor.index)));
 bindSceneNavigation(stage,move);
 el.navigateScene=move;
 el.saveScene=()=>{
  finish();Object.assign(triangleSession,cursor);
  const preview=document.querySelector('#feed [data-key="'+CSS.escape(row.key)+'"] .geometry-scene');
  if(preview)preview.replaceWith(draw().figure);
 };
 el.append(bottom,stage,make('div',hint,'triangle-hint'),nav);
}
