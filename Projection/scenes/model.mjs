import {data} from './scene-data.mjs';
import {rotatePoint3D, createShapeMesh} from './mesh.mjs';
export const MAX_INDEX=data.maxIndex;
export const duration=data.duration;
export const clampNum=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
export const categories=data.categories;
export const shapes=data.shapes;
export const pt=(x=0,y=0,z=0)=>({x,y,z});
export const add=(a,b,k=1)=>pt(a.x+k*b.x,a.y+k*b.y,a.z+k*b.z);
export const scenario=s=>s.phenomenonByCategory[s.category];
const ballCache=new WeakMap();
function ballModel(cat){
 if(ballCache.has(cat))return ballCache.get(cat);
 const sp=cat.sceneParams,V=Number(sp.v0),alpha=Number(sp.angle_deg)*Math.PI/180,g=Number(sp.g??sp.gravity),k=Number(sp.drag_k),mass=1;
 const vx=V*Math.cos(alpha),vy=V*Math.sin(alpha),initial=[0,0,vx,vy,0];
 function integrate(drag){
  const dt=.005,points=[{t:0,a:initial.slice()}];let t=0,a=initial.slice();
  const deriv=([x,y,vx,vy,s])=>{const speed=Math.hypot(vx,vy);return [vx,vy,-drag*speed*vx,-g-drag*speed*vy,speed]};
  const add=(a,b,h)=>a.map((v,i)=>v+h*b[i]);
  while(t<20){
   const b=deriv(a),c=deriv(add(a,b,dt/2)),d=deriv(add(a,c,dt/2)),e=deriv(add(a,d,dt));
   let n=a.map((v,i)=>v+dt/6*(b[i]+2*c[i]+2*d[i]+e[i]));
   let nt=t+dt;
   if(n[1]<0&&t>0){const f=a[1]/(a[1]-n[1]);nt=t+dt*f;n=a.map((v,i)=>v+(n[i]-v)*f);n[1]=0;points.push({t:nt,a:n});break}
   points.push({t:nt,a:n});a=n;t=nt;
  }
  const exactEnd=drag===0?2*vy/g:points.at(-1).t;
  function sample(time){
   const t=Math.max(0,Math.min(time,exactEnd)),landed=time>exactEnd+1e-8;let lo=0,hi=points.length-1;
   while(hi-lo>1){let mid=(lo+hi)>>1;if(points[mid].t<=t)lo=mid;else hi=mid}
   const p=points[lo],q=points[hi],f=Math.max(0,Math.min(1,(t-p.t)/(q.t-p.t||1))),r=p.a.map((v,i)=>v+f*(q.a[i]-v));
   if(drag===0){r[0]=vx*t;r[1]=Math.max(0,vy*t-g*t*t/2);r[2]=vx;r[3]=vy-g*t}
   const [x,y,vx1,vy1,s]=r,speed=Math.hypot(vx1,vy1),ax=-drag*speed*vx1,ay=-drag*speed*vy1,Ek=mass*speed*speed/2,Ep=mass*g*y;
   return {x,y,vx:vx1,vy:vy1,s,v:speed,Fg:mass*g,Fd:mass*drag*speed*speed,ax,ay,Ek,Ep,loss:drag===0?0:Math.max(0,mass*V*V/2-Ek-Ep),E:Ek+Ep,landed,t};
  }
  return {end:exactEnd,sample};
 }
 const value={mass,V,alpha,g,k,vac:integrate(0),med:integrate(k)};
 ballCache.set(cat,value);return value;
}
function ballKeys(s){const id=s.phenomenonByCategory.ballistics;return id==='compare'?['vac','med']:id==='vacuum_only'?['vac']:['med']}
// Two parallel flight planes in the comparison. The lateral coordinate is
// independent of time and camera; all actual flight dynamics stay in XY.
function ballLane(s,key){return scenario(s)==='compare'?(key==='vac'?-5:5):0}
function ballSample(s,key,time){return {...ballModel(s.categories[0])[key].sample(time),z:ballLane(s,key)}}
function ballFrame(cat){return {origin:{x:-155,y:-65,z:0},unit:310/Math.max(ballModel(cat).vac.sample(ballModel(cat).vac.end).x,1),label:'м'}}
function ballWorld(s,p){const f=ballFrame(s.categories[0]);return {x:f.origin.x+p.x*f.unit,y:f.origin.y+p.y*f.unit,z:f.origin.z+(p.z||0)*f.unit}}
export function cylinder(s,i=0){
 const hollow=scenario(s)==='compare'?i===1:s.shape==='ring';
 const mass=2,R=1,r=hollow?26/46:0,torque=1.12;
 const I=mass*(R*R+r*r)/2;
 return {mass,R,r,torque,I,eps:torque/I};
}
export const impactBodyShape=phenomenon=>phenomenon==='inelastic'?'box':'sphere';
export function bodies(id){return id==='inertia'?shapes.filter(x=>['cylinder','ring'].includes(x.id)):shapes}
function spin(s,t,i=0){
 if(s.category==='inertia'){
  // Equal mass and outer radius, same applied torque. Annulus inner/outer radius 26/46.
  const {eps}=cylinder(s,i);
  return {phi:eps*t*t/2,omega:eps*t,eps}
 }
 const u=t/s.duration,k=4*Math.PI;
 return {phi:k*(.65*u+.35*u*u*(3-2*u)),omega:k*(.65+2.1*u*(1-u))/s.duration,eps:k*2.1*(1-2*u)/s.duration**2}
}
function motion(s,t){
 const circle=scenario(s)==='circle',R=6,w=2*Math.PI/s.duration;
 return circle?{s:R*w*t,v:R*w,a:R*w*w,angle:w*t,R}:{s:.8*t*t,v:1.6*t,a:1.6}
}
function impact(s,t){
 const type=scenario(s),dt=t-2;
 const m1=1,m2=1;
 const before=type==='elastic'?[6,-4]:[7,0],total=before[0]+before[1];
 const shared=total/(m1+m2);
 const after=type==='inelastic'?[m1*shared,m2*shared]:[before[1],before[0]];
 const [p1,p2]=dt<0?before:after,change=[p1-before[0],p2-before[1]];
 const K1=p1**2/(2*m1),K2=p2**2/(2*m2),K=K1+K2;
 const initial=before[0]**2/(2*m1)+before[1]**2/(2*m2);
 return {m1,m2,p1,p2,p:p1+p2,x1:-3+p1*dt/m1,x2:3+p2*dt/m2,d:6+(p2/m2-p1/m1)*dt,
  change,delta:change[0],delta2:change[1],K1,K2,K,loss:initial-K,initial};
}
function rotor(s,t,axis,shape,size){
 const mesh=createShapeMesh(shape,size),rad=v=>v.x*v.x+v.y*v.y+v.z*v.z-v[axis]**2;
 const pin=mesh.vertices.reduce((a,b)=>rad(b)>rad(a)+1e-6?b:a);
 const {phi,omega,eps}=spin(s,t),rot={...pt(),[axis]:phi},origin={...pt(),[axis]:pin[axis]};
 const turn=a=>rotatePoint3D(pin,axis==='x'?a:0,axis==='y'?a:0,axis==='z'?a:0);
 return {rot,origin,turn,pin,phi,omega,eps,point:turn(phi),radius:Math.sqrt(rad(pin))/80,R:Math.sqrt(rad(pin))}
}
const VIEW_MODES=[
 {id:'3d',label:'3D',title:'Пространственная проекция',yaw:-.62,pitch:.44,persp:1},
 {id:'xy',label:'XY',title:'Плоскость XY',yaw:0,pitch:0,persp:0},
 {id:'xz',label:'XZ',title:'Плоскость XZ',yaw:0,pitch:Math.PI/2-.0001,persp:0},
 {id:'yz',label:'YZ',title:'Плоскость YZ',yaw:-Math.PI/2,pitch:0,persp:0}
];

export const modes=Object.freeze({
 ballistics:['path','measure','forces','energy'],
 translational:['path','speed','acceleration','period'],
 rotational:['rotation','speed','radius','acceleration'],
 impulse:['impulse','distance','change','energy'],
 inertia:['torque','rotation']
});
export function createScene(id, {phenomenon, mode, view, time=0, shape}={}){
 const cat=categories.find(c=>c.id===id);if(!cat)throw Error('Unknown scene: '+id);
 const ph=phenomenon??cat.phenomena[0].id;if(!cat.phenomena.some(x=>x.id===ph))throw Error('Unknown scenario: '+ph);
 const m=mode??modes[id][0];if(!modes[id].includes(m))throw Error('Unknown mode: '+m);
 const initialView=view??(id==='ballistics'?'xy':'3d'),v=VIEW_MODES.find(x=>x.id===initialView);if(!v)throw Error('Unknown view: '+initialView);
 const body=shape??(id==='ballistics'?'sphere':id==='inertia'?'cylinder':id==='impulse'?impactBodyShape(ph):'box');if(!bodies(id).some(x=>x.id===body))throw Error('Unknown shape: '+body);
 if(!Number.isFinite(time))throw Error('Invalid time');
 return {duration,categories:[cat],category:id,phenomenonByCategory:{[id]:ph},shape:body,viewMode:v.id,camYaw:v.yaw,camPitch:v.pitch,camPersp:v.persp,targetYaw:v.yaw,targetPitch:v.pitch,targetPersp:v.persp,simTime:clampNum(time,0,duration),currentIndex:clampNum(time,0,duration)*MAX_INDEX/duration,projection:m,selected:new Set([m])};
}
export function seek(s,time){if(!Number.isFinite(time))throw Error('Invalid time');s.simTime=clampNum(time,0,s.duration);s.currentIndex=s.simTime*MAX_INDEX/s.duration;return s;}
export {VIEW_MODES,ballModel,ballKeys,ballLane,ballSample,ballFrame,ballWorld,spin,motion,impact,rotor};
