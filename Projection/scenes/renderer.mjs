import {MAX_INDEX,cylinder,clampNum,pt,add,scenario,ballModel,ballKeys,ballLane,ballSample,ballFrame,ballWorld,spin,motion,impact,impactBodyShape,rotor} from './model.mjs';
import {rotatePoint3D,createShapeMesh} from './mesh.mjs';
import {BALL_COLORS, AXIS_COLORS, palette, stepSize} from './visual-style.mjs';
const {cyan,pink,gold,mint,purple}=palette;
let ctx=null,state=null;
const fmt=v=>Math.abs(v)>=100?v.toFixed(0):v.toFixed(1);
// Each row lists compatible secondary layers. All other layers are suppressed.
const related={
 ballistics:{path:['measure'],measure:['path'],forces:['path'],energy:['measure']},
 rotational:{rotation:['radius'],radius:['rotation'],speed:['radius','rotation'],acceleration:['radius','speed']},
 translational:{path:[],speed:['path'],acceleration:['path','speed']},
 impulse:{impulse:['distance'],distance:['impulse'],change:['distance']},
 inertia:{torque:['rotation'],rotation:['torque']}
};
const activeMode=s=>s.projection;
function level(s,id){
 const main=activeMode(s);
 if(id===main)return 1;
 if(!related[s.category][main]?.includes(id))return 0;
 return s.selected?.has(id) ? .44 : 0
}
function layerDraw(id,draw){
 const a=level(state,id);if(!a)return;
 ctx.save();ctx.globalAlpha*=a;draw();ctx.restore()
}
        function projectWorldToScreen(worldPt, cx, cy, baseScale) {
            const cyaw = Math.cos(state.camYaw);
            const syaw = Math.sin(state.camYaw);
            const x1 = worldPt.x * cyaw + worldPt.z * syaw;
            const z1 = -worldPt.x * syaw + worldPt.z * cyaw;
            const y1 = worldPt.y;

            const cp = Math.cos(state.camPitch);
            const sp = Math.sin(state.camPitch);
            const y2 = y1 * cp - z1 * sp;
            const z2 = y1 * sp + z1 * cp;
            const x2 = x1;

            const fov = 560;
            const denom = Math.max(180, fov - z2 * 0.65);
            const perspFactor = 1 + state.camPersp * ((fov / denom) - 1);

            return {
                x: cx + x2 * baseScale * perspFactor,
                y: cy - y2 * baseScale * perspFactor,
                depth: z2,
                scale: perspFactor
            };
        }

        function hexToRgba(hex, alpha) {
            const clean = (hex || '#8be9fd').replace('#', '');
            const num = parseInt(clean, 16);
            if (!Number.isFinite(num)) return `rgba(139, 233, 253, ${alpha})`;
            return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
        }

        function drawPerpendicularSymbol(x, y, isTowardViewer, color, label = '', labelOffset = { x: 11, y: -7 }, alpha = 1.0) {
            if (!ctx) return;
            const r = 7.5;
            ctx.save();
            ctx.globalAlpha *= Math.max(0, Math.min(1, alpha));
            ctx.strokeStyle = color;
            ctx.fillStyle = color;
            ctx.lineWidth = 1.8;
            ctx.shadowColor = hexToRgba(color, 0.55);
            ctx.shadowBlur = 8;

            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(9, 9, 23, 0.88)';
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = color;
            if (isTowardViewer) {
                ctx.beginPath();
                ctx.arc(x, y, 2.3, 0, Math.PI * 2);
                ctx.fill();
            } else {
                const d = r * 0.62;
                ctx.beginPath();
                ctx.moveTo(x - d, y - d);
                ctx.lineTo(x + d, y + d);
                ctx.moveTo(x + d, y - d);
                ctx.lineTo(x - d, y + d);
                ctx.stroke();
            }

            if (label) {
                ctx.shadowBlur = 0;
                ctx.font = '700 12px "JetBrains Mono", monospace';
                ctx.fillText(label, x + labelOffset.x, y + labelOffset.y);
            }
            ctx.restore();
        }

        function draw3DArrow(fromWorld, toWorld, color, cx, cy, baseScale, label = '', labelOffset = { x: 8, y: -6 }) {
            if (!ctx) return;
            const worldLen = Math.hypot(
                toWorld.x - fromWorld.x,
                toWorld.y - fromWorld.y,
                toWorld.z - fromWorld.z
            );
            if (worldLen < 1) return;

            const p1 = projectWorldToScreen(fromWorld, cx, cy, baseScale);
            const p2 = projectWorldToScreen(toWorld, cx, cy, baseScale);
            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;
            const len = Math.hypot(dx, dy);
            const dz = p2.depth - p1.depth;

            if (len < 10 && Math.abs(dz) > worldLen * 0.45) {
                drawPerpendicularSymbol(p1.x, p1.y, dz >= 0, color, label, labelOffset, 1.0);
                return;
            }
            if (len < 5) return;

            const angle = Math.atan2(dy, dx);
            const headLen = Math.min(13, Math.max(7, len * 0.34));

            ctx.save();
            ctx.strokeStyle = color;
            ctx.fillStyle = color;
            ctx.lineWidth = 2.5;
            ctx.shadowColor = hexToRgba(color, 0.65);
            ctx.shadowBlur = 10;

            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(p2.x, p2.y);
            ctx.lineTo(p2.x - headLen * Math.cos(angle - 0.42), p2.y - headLen * Math.sin(angle - 0.42));
            ctx.lineTo(p2.x - headLen * Math.cos(angle + 0.42), p2.y - headLen * Math.sin(angle + 0.42));
            ctx.closePath();
            ctx.fill();

            if (label) {
                ctx.shadowBlur = 0;
                ctx.font = '700 13px "JetBrains Mono", monospace';
                ctx.fillStyle = color;
                ctx.fillText(label, p2.x + labelOffset.x, p2.y + labelOffset.y);
            }
            ctx.restore();
        }

        function draw3DBody(options) {
            if (!ctx) return;
            const {
                shapeType,
                pos = { x: 0, y: 0, z: 0 },
                rot = { x: 0, y: 0, z: 0 },
                scale = 1.0,
                cx,
                cy,
                baseScale,
                accentColor = '#64748b',
                fillAlpha = 0.035,
                showCenterOfMass = true
            } = options;

            const mesh = createShapeMesh(shapeType, scale);
            const projectedVerts = mesh.vertices.map(v => {
                const rv = rotatePoint3D(v, rot.x, rot.y, rot.z);
                return projectWorldToScreen({ x: rv.x + pos.x, y: rv.y + pos.y, z: rv.z + pos.z }, cx, cy, baseScale);
            });

            const sortedFaces = mesh.faces.map(faceIndices => {
                let avgDepth = 0;
                for (let idx of faceIndices) avgDepth += projectedVerts[idx].depth;
                return { faceIndices, avgDepth: avgDepth / faceIndices.length };
            }).sort((a, b) => a.avgDepth - b.avgDepth);

            ctx.save();
            for (const f of sortedFaces) {
                if (f.faceIndices.length < 3) continue;
                ctx.beginPath();
                ctx.moveTo(projectedVerts[f.faceIndices[0]].x, projectedVerts[f.faceIndices[0]].y);
                for (let k = 1; k < f.faceIndices.length; k++) {
                    ctx.lineTo(projectedVerts[f.faceIndices[k]].x, projectedVerts[f.faceIndices[k]].y);
                }
                ctx.closePath();
                const shade = Math.max(0.015, Math.min(0.065, fillAlpha + (f.avgDepth / 900) * 0.02));
                ctx.fillStyle = hexToRgba(accentColor, shade);
                ctx.fill();
            }

            ctx.strokeStyle = hexToRgba(accentColor, 0.34);
            ctx.lineWidth = 1.05;
            ctx.shadowBlur = 0;
            ctx.beginPath();
            for (const [i1, i2] of mesh.edges) {
                ctx.moveTo(projectedVerts[i1].x, projectedVerts[i1].y);
                ctx.lineTo(projectedVerts[i2].x, projectedVerts[i2].y);
            }
            ctx.stroke();
            ctx.restore();

            if (showCenterOfMass) {
                const cmScr = projectWorldToScreen(pos, cx, cy, baseScale);
                const pulse = 1 + 0.2 * Math.sin(state.simTime * 4);
                ctx.save();
                ctx.beginPath();
                ctx.arc(cmScr.x, cmScr.y, 7.5 * pulse, 0, Math.PI * 2);
                ctx.fillStyle = hexToRgba('#ffd43b', 0.24);
                ctx.fill();

                ctx.beginPath();
                ctx.arc(cmScr.x, cmScr.y, 3.8, 0, Math.PI * 2);
                ctx.fillStyle = '#fde047';
                ctx.shadowColor = '#ffd43b';
                ctx.shadowBlur = 12;
                ctx.fill();
                ctx.restore();
            }
        }


function renderBallisticsScene(cat,cx,cy,baseScale,u){
 const model=ballModel(cat),keys=ballKeys(state),time=u*state.duration,mode=activeMode(state);
 const world=(x,y,z=0)=>ballWorld(state,{x,y,z});
 function line(a,b,color,width=1){const p=projectWorldToScreen(a,cx,cy,baseScale),q=projectWorldToScreen(b,cx,cy,baseScale);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke()}
 const {measure,arc,tag,dot}=ink(cx,cy,baseScale);
 layerDraw('measure',()=>{
  const z=ballLane(state,keys[0]),polar=a=>world(8*Math.cos(a),8*Math.sin(a),z);
  line(world(0,0,z),polar(model.alpha),'#ffd379');arc(polar,model.alpha,gold,2);tag(polar(model.alpha/2),'α',gold,12,4)
 });
 for(const key of keys){
  const sub=key==='vac'?'₁':'₂',track=model[key],cur=ballSample(state,key,time),color=BALL_COLORS[key],z=cur.z,p=ballWorld(state,cur);
  function trail(until,stroke,dash){
   ctx.save();ctx.strokeStyle=stroke;ctx.lineWidth=dash?1.3:2.6;if(dash)ctx.setLineDash([4,5]);ctx.beginPath();
   for(let i=0;i<=70;i++){const q=projectWorldToScreen(ballWorld(state,ballSample(state,key,until*i/70)),cx,cy,baseScale);i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y)}ctx.stroke();ctx.restore();
  }
  trail(track.end,color+'35',true);trail(Math.min(time,track.end),mode==='path'?color:color+'80',false);
  layerDraw('measure',()=>measure(world(cur.x,0,z),p,'h'+sub,color));
  if(mode==='energy'&&key==='med'){
   for(let j=1;j<=32;j++){
    const age=j*.018,q=track.sample(time-age);if(time<age||q.landed)continue;
    const power=q.Fd*q.v;ctx.save();ctx.globalAlpha=(1-j/33)*Math.min(.85,power/180);
    const ember=world(q.x,q.y,z);ember.y+=age*36*Math.sin(j*17);dot(ember,BALL_COLORS.loss,1.8);ctx.restore()
   }
  }
  draw3DBody({shapeType:state.shape,pos:p,rot:{x:0,y:0,z:0},scale:.35,cx,cy,baseScale,accentColor:color,fillAlpha:.13,showCenterOfMass:true});
  tag(p,key==='vac'?'1':'2',color,15,key==='vac'?-18:18);
  if(cur.landed)continue;
  layerDraw('path',()=>{draw3DArrow(p,{x:p.x+(state.graphId==='vy'?0:cur.vx*2.1),y:p.y+cur.vy*2.1,z:p.z},color,cx,cy,baseScale,state.graphId==='vy'?'v'+sub+'ᵧ':'v'+sub,{x:7,y:-7});});
  if(mode==='forces'){
   draw3DArrow(p,{x:p.x,y:p.y-42,z:p.z},BALL_COLORS.gravity,cx,cy,baseScale,'Fт'+sub,{x:7,y:10});
   if(key==='med'&&cur.Fd>.05){const m=cur.v,len=Math.min(62,cur.Fd*4.3);draw3DArrow(p,{x:p.x-cur.vx/m*len,y:p.y-cur.vy/m*len,z:p.z},BALL_COLORS.drag,cx,cy,baseScale,'Fс'+sub,{x:-18,y:-9});}
  }
  if(mode==='energy'){
   const q=projectWorldToScreen(p,cx,cy,baseScale),E0=model.mass*model.V**2/2;
   ctx.save();const w=57,h=4,x=q.x-w/2,y=q.y-27;ctx.fillStyle='#ffffff18';ctx.fillRect(x,y,w,h*4+9);
   ctx.fillStyle=BALL_COLORS.kinetic;ctx.fillRect(x,y,w*Math.max(0,cur.Ek/E0),h);
   ctx.fillStyle=BALL_COLORS.potential;ctx.fillRect(x,y+h+3,w*Math.max(0,cur.Ep/E0),h);ctx.fillStyle=BALL_COLORS.loss;ctx.fillRect(x,y+14,w*cur.loss/E0,h);ctx.fillStyle=BALL_COLORS.total;ctx.fillRect(x,y+21,w*cur.E/E0,h);ctx.restore();
  }
 }
}

function ink(cx,cy,baseScale){
 const project=p=>projectWorldToScreen(p,cx,cy,baseScale);
 function line(a,b,c,width=1.5,dash=[]){
  const A=project(a),B=project(b);ctx.save();ctx.strokeStyle=c;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.beginPath();ctx.moveTo(A.x,A.y);ctx.lineTo(B.x,B.y);ctx.stroke();ctx.restore()
 }
 function tag(p,str,c,dx=0,dy=-12){
  const q=project(p);ctx.save();ctx.textAlign='center';ctx.font='600 13px system-ui';ctx.lineWidth=4;ctx.strokeStyle='#101522';ctx.strokeText(str,q.x+dx,q.y+dy);ctx.fillStyle=c;ctx.fillText(str,q.x+dx,q.y+dy);ctx.restore()
 }
 function dot(p,c,r=4){
  const q=project(p);ctx.save();ctx.fillStyle=c;ctx.shadowColor=c;ctx.shadowBlur=10;ctx.beginPath();ctx.arc(q.x,q.y,r,0,Math.PI*2);ctx.fill();ctx.restore()
 }
 function measure(a,b,label,c=purple){
  const A=project(a),B=project(b),len=Math.hypot(B.x-A.x,B.y-A.y);if(len<8)return;
  line(a,b,c,1.7,[5,3]);const x=(A.y-B.y)/len,y=(B.x-A.x)/len;
  ctx.save();ctx.strokeStyle=c;ctx.beginPath();for(const q of [A,B]){ctx.moveTo(q.x-x*4,q.y-y*4);ctx.lineTo(q.x+x*4,q.y+y*4)}ctx.stroke();ctx.restore();
  if(len>22)tag(add(a,add(b,a,-1),.5),label,c,x*15,y*15+4)
 }
 function arc(fn,end,c,width=1.6){
  ctx.save();ctx.beginPath();for(let i=0;i<=96;i++){const p=project(fn(i*end/96));ctx.lineTo(p.x,p.y)}ctx.strokeStyle=c;ctx.lineWidth=width;ctx.stroke();ctx.restore()
 }
 function arrow(a,b,c,name){
  const A=project(a),B=project(b),dx=B.x-A.x,dy=B.y-A.y,len=Math.hypot(dx,dy);
  const offset=name==='aₙ'&&len>9?{x:-dy*19/len-7,y:dx*19/len+5}:name==='M'?{x:-20,y:-5}:{x:8,y:-6};
  draw3DArrow(a,b,c,cx,cy,baseScale,name,offset)
 }
 const body=(shapeType,pos,rot,scale,accentColor)=>draw3DBody({shapeType,pos,rot,scale,cx,cy,baseScale,accentColor,showCenterOfMass:false,fillAlpha:.055});
 return {line,tag,dot,measure,arc,arrow,body}
}
function renderActiveCategoryScene(cx,cy,k,u){
 const s=state,t=u*s.duration,id=scenario(s),{line,tag,dot,measure,arc,arrow,body}=ink(cx,cy,k),O=pt(),tau=Math.PI*2;
 if(s.category==='ballistics')return renderBallisticsScene(s.categories[0],cx,cy,k,u);
 if(s.category==='rotational'){
  const {rot,origin,turn,point,phi,omega,eps,R,radius}=rotor(s,t,id,s.shape,1.63);
  const along=n=>({...O,[id]:n}),radial=add(point,origin,-1),tan=add(turn(phi+Math.PI/2),origin,-1);
  line(along(-135),along(135),'#a7b9d985',1,[4,5]);
  arc(turn,tau,'#b3c5ed40');body(s.shape,O,rot,1.63,cyan);
  if(activeMode(s)==='rotation')line(origin,point,'#ecfbff66');dot(point,gold,5);
  layerDraw('radius',()=>measure(origin,point,'R = '+radius.toFixed(2)+' м',purple));
  layerDraw('rotation',()=>{
   line(origin,turn(0),gold,1,[3,4]);const a=phi%tau;
   arc(turn,a,gold,2.7);tag(turn(a*.5),'φ',gold,9,-9)
  });
  layerDraw('speed',()=>{arrow(point,add(point,tan,omega*23/R),mint,'v');arrow(O,along(omega*38),purple,'ω')});
  layerDraw('acceleration',()=>{arrow(point,add(point,radial,-.085*omega**2),gold,'aₙ');arrow(point,add(point,tan,eps*47/R),mint,'aₜ');arrow(O,along(eps*112),purple,'ε')});
 }else if(s.category==='translational'){
  const a=motion(s,t),circle=id==='circle',at=v=>circle?pt(96*Math.cos(v),96*Math.sin(v)):pt(-160+16*v,0),P=at(circle?a.angle:a.s);
  if(circle)arc(at,tau,'#94bfda50');else line(at(0),at(20),'#94bfda66');
  body(s.shape,P,O,.45,cyan);dot(P,cyan);
  layerDraw('path',()=>{if(circle){arc(at,a.angle,cyan,2.5);measure(O,P,'R',purple)}else measure(pt(-160,-50),add(P,pt(0,-50)),'s = '+fmt(a.s)+' м',cyan)});
  layerDraw('speed',()=>arrow(P,add(P,circle?pt(-96*Math.sin(a.angle),96*Math.cos(a.angle)):pt(96),a.v/11),mint,'v'));
  if(circle)layerDraw('period',()=>{arc(at,a.angle,cyan,3);tag(O,'T = '+s.duration+' с',gold,0,-12)});
  if(circle)layerDraw('acceleration',()=>{
   arrow(P,add(P,P,-.68),gold,'aₙ');
   arrow(P,add(P,pt(-Math.sin(a.angle),Math.cos(a.angle)),65),mint,'v');
  });
  if(!circle)layerDraw('acceleration',()=>arrow(add(P,pt(0,34)),add(P,pt(48,34)),gold,'a'))
 }else if(s.category==='impulse'){
  const a=impact(s,t),A=pt(a.x1*8),B=pt(a.x2*8);
  line(pt(-200),pt(210),'#9db5d944');
  // At impact the centres are 48 scene units apart. Both the spheres and
  // the flat faces of the inelastic blocks therefore touch without overlap.
  const form=impactBodyShape(id),scale=24/(form==='box'?50:44);
  [A,B].forEach((P,i)=>{
   const c=i?pink:cyan;body(form,P,O,scale,c);
   tag(P,String(i+1),c,0,6);
   layerDraw('energy',()=>tag(P,(i?'K₂ = ':'K₁ = ')+fmt(i?a.K2:a.K1)+' Дж',c,i?30:-30,-36));
   layerDraw('impulse',()=>arrow(P,add(P,pt((i?a.p2:a.p1)*9)),c,i?'p₂':'p₁'));
   layerDraw('change',()=>{if(t>=2)arrow(P,add(P,pt(a.change[i]*6)),c,i?'Δp₂':'Δp₁');else tag(P,i?'Δp₂ = 0':'Δp₁ = 0',c,0,-36)})
  });
  layerDraw('energy',()=>tag(O,'KΣ = '+fmt(a.K)+' Дж · ΔU = '+fmt(a.loss)+' Дж',mint,0,60));
  layerDraw('distance',()=>{for(const P of [A,B])line(P,add(P,pt(0,-56)),'#bc9aff88',1,[3,4]);measure(add(A,pt(0,-52)),add(B,pt(0,-52)),'d = '+fmt(a.d)+' м')});
  const flash=Math.max(0,1-Math.abs(t-2)*6);if(flash)dot(O,gold,9*flash)
 }else if(s.category==='inertia'){
  const compare=id==='compare';
  for(let i=0;i<(compare?2:1);i++){
   const sub=i?'₂':'₁',props=cylinder(s,i),shape=props.r?'ring':'cylinder';
   const C=pt(compare?(i?107:-107):0),{phi,omega,eps}=spin(s,t,i),c=i?pink:cyan;
   const at=a=>add(C,pt(56*Math.cos(a),0,-56*Math.sin(a))),P=at(phi);
   line(add(C,pt(0,-82)),add(C,pt(0,90)),'#ffffff45',1,[4,4]);
   body(shape,C,pt(0,phi),56/(props.r?46:40),c);
   tag(C,String(i+1),c,0,5);
   tag(C,'I'+sub+' = '+props.I.toFixed(2)+' кг·м²',c,0,64);
   line(C,P,c,2);dot(P,c);
   layerDraw('torque',()=>{measure(C,P,'R'+sub+' = 1 м');arrow(P,add(P,add(at(phi+Math.PI/2),C,-1),.7),gold,'F'+sub);arrow(C,add(C,pt(0,89)),mint,'M'+sub);if(s.graphId==='eps')arrow(C,add(C,pt(0,eps*35)),purple,'ε'+sub)});
   layerDraw('rotation',()=>{arc(at,phi%tau,c);tag(P,'φ'+sub,c);arrow(C,add(C,pt(0,omega*19)),purple,'ω'+sub)})
  }
 }
}

// Model coordinates, not camera coordinates. Exactly one zero and one scale
// for each scene, in all views, including the compact feed preview.
function sceneFrame(s){
 if(s.category==='ballistics')return ballFrame(s.categories[0]);
 if(s.category==='translational')return {origin:scenario(s)==='circle'?pt():pt(-160),unit:16,label:'м'};
 if(s.category==='impulse')return {origin:pt(),unit:8,label:'м'};
 return {origin:pt(),unit:s.category==='rotational'?80:56,label:'м'};
}
function axisBlend(s){
 if(!['xy','xz','yz'].includes(s.viewMode))return 0;
 // Same axes grow continuously as the camera approaches the chosen plane.
 return Math.max(0,Math.min(1,1-(Math.abs(s.camYaw-s.targetYaw)+Math.abs(s.camPitch-s.targetPitch)+s.camPersp)*.95));
}
function planeReady(s){
 return ['xy','xz','yz'].includes(s.viewMode)&&Math.abs(s.camYaw-s.targetYaw)+Math.abs(s.camPitch-s.targetPitch)+s.camPersp<.004;
}
function axisClip(o,d,w,h){
 let lo=-Infinity,hi=Infinity;
 for(const [a,b,size] of [[o.x,d.x,w],[o.y,d.y,h]]){
  if(Math.abs(b)<1e-8){if(a<0||a>size)return null;continue}
  const f=(0-a)/b,g=(size-a)/b;lo=Math.max(lo,Math.min(f,g));hi=Math.min(hi,Math.max(f,g))
 }
 return lo<=hi?[lo,hi]:null
}
function drawSceneAxes(s,w,h,scale){
 const f=sceneFrame(s),start=f.origin,panX=s.panX||0,panY=s.panY||0;
 const project=p=>{const q=projectWorldToScreen(p,w/2,h/2,scale);return {...q,x:q.x+panX,y:q.y+panY}};
 const world=(key,len)=>({...start,[key]:start[key]+len}),o=project(start),blend=axisBlend(s),stable=planeReady(s);
 const q=(key,len)=>project(world(key,len)),at=(d,t)=>({x:o.x+d.x*t,y:o.y+d.y*t});
 const line=(a,b,c,width=1)=>{ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.strokeStyle=c;ctx.lineWidth=width;ctx.stroke()};
 const text=(p,v,c)=>{ctx.fillStyle=c;ctx.fillText(v,p.x,p.y)};
 ctx.save();ctx.translate(-panX,-panY);ctx.textBaseline='middle';ctx.textAlign='center';ctx.font='11px system-ui';
 // In space, a faint ground plane uses the same zero; it fades out as
 // the orthographic grid, also anchored to that zero, becomes visible.
 if(blend<.99){
  ctx.save();ctx.globalAlpha*=1-blend;
  const plane='xz',step=stepSize(35/Math.max(.05,scale*f.unit)),span=step*f.unit;
  const offset=(a,b)=>{const p={...start};p[plane[0]]+=a;p[plane[1]]+=b;return project(p)};
  for(let i=-5;i<=5;i++){
   line(offset(i*span,-5*span),offset(i*span,5*span),'#ffffff0b');
   line(offset(-5*span,i*span),offset(5*span,i*span),'#ffffff0b')
  }
  ctx.restore()
 }
 // Only draw the plane grid when it is a true orthographic plane. Ticks
 // are derived from projected model units, never synthetic screen axes.
 if(stable){
  for(const key of s.viewMode){
   const p=q(key,f.unit),dx=p.x-o.x,dy=p.y-o.y,horiz=Math.abs(dx)>Math.abs(dy);
   const zero=horiz?o.x:o.y,px=horiz?dx:dy,span=horiz?w:h,cross=horiz?h:w,base=horiz?o.y:o.x;
   const step=stepSize(48/Math.abs(px)),gap=Math.abs(px)*step;
   const pos=(u,v)=>horiz?{x:u,y:v}:{x:v,y:u};
   for(let i=Math.ceil(-zero/gap);i<=(span-zero)/gap;i++){
    const u=zero+i*gap;
    if(i)line(pos(u,0),pos(u,cross),'#ffffff10');
    // Do not relocate graduations to a fake zero if the true axis is offscreen.
    if(!i||base<0||base>cross||u<14||u>span-14||Math.abs(u-(px>0?span:0))<(horiz?30:70))continue;
    line(pos(u,base-3),pos(u,base+3),AXIS_COLORS[key]);
    text(pos(u,base+(horiz?(base>cross-24?-14:15):(base<32?22:-22))),String(+((i*step*Math.sign(px)).toPrecision(5))),'#a6b6cc')
   }
  }
 }
 // A single set of XYZ axes. The same projected zero is shared by the
 // short vectors in space, the extended axes and the out-of-plane symbol.
 for(const key of ['x','y','z']){
  const color=AXIS_COLORS[key],p=q(key,34),dx=p.x-o.x,dy=p.y-o.y,len=Math.hypot(dx,dy),inPlane=s.viewMode.includes(key);
  if((stable&&!inPlane)||len<1.6){
   if(o.x>=8&&o.x<=w-8&&o.y>=8&&o.y<=h-8){
    ctx.save();ctx.textAlign='left';drawPerpendicularSymbol(o.x,o.y,p.depth>=o.depth,color,key,{x:10,y:-9},.8);ctx.restore()
   }
   continue
  }
  const d={x:dx/len,y:dy/len},clip=axisClip(o,d,w,h);if(!clip)continue;
  const [lo,hi]=clip;
  const growth=inPlane?blend:0,mini=Math.max(24,Math.min(64,len)),
   from=Math.max(lo,Math.min(0,lo)*growth),to=Math.min(hi,mini+(Math.max(mini,hi)-mini)*growth);
  if(to<from)continue;
  line(at(d,from),at(d,to),color,1.35);
  const end=at(d,to),tip=at(d,to-7),n={x:-d.y,y:d.x};
  for(const k of [-1,1])line(end,{x:tip.x+n.x*k*3.5,y:tip.y+n.y*k*3.5},color,1.4);
  const label=key+(stable&&f.label?', '+f.label:'');
  const labelAt=stable?at(d,to-(Math.abs(d.y)>.9?52:20)):at(d,to-3);
  text({x:clampNum(labelAt.x+n.x*12,18,w-18),y:clampNum(labelAt.y+n.y*12,11,h-11)},label,color)
 }
 if(o.x>12&&o.x<w-12&&o.y>12&&o.y<h-16&&stable)text({x:o.x-11,y:o.y+13},'0','#b9c9dd');
 ctx.restore()
}
function useScene(s,action){const old=state;state=s;try{return action()}finally{state=old}}
function drawScene(canvas,s,viewport){
 const w=viewport?.width??canvas.clientWidth,h=viewport?.height??canvas.clientHeight;if(!w||!h)return;
 const dpr=viewport?.dpr??Math.min(2,globalThis.devicePixelRatio||1),px=Math.round(w*dpr),py=Math.round(h*dpr);
 if(canvas.width!==px||canvas.height!==py){canvas.width=px;canvas.height=py;}
 const oldCtx=ctx;ctx=canvas.getContext('2d');
 try{useScene(s,()=>{
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  const scale=Math.min(1.8,w/(s.category==='ballistics'?392:525),h/285)*(s.zoom||1);ctx.translate(s.panX||0,s.panY||0);
  drawSceneAxes(s,w,h,scale);renderActiveCategoryScene(w/2,h/2,scale,s.currentIndex/MAX_INDEX);
 });}finally{ctx=oldCtx}
}

export {drawScene};
