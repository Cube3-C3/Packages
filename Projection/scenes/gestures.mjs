// Only the full player's canvas owns pointers. The feed keeps native gestures.
export function camera(canvas,s,paint,toggle,slow){
 const points=new Map();
 let hold,origin,captured=false;
 function reset(){
  clearTimeout(hold);
  slow(false);
  points.clear();
  captured=false;
  canvas.style.cursor='grab';
 }
 const span=()=>{
  const [a,b]=points.values();
  return Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));
 };
 canvas.onpointerdown=e=>{
  if(e.button!==0)return;
  canvas.setPointerCapture(e.pointerId);
  origin={x:e.clientX,y:e.clientY};
  points.set(e.pointerId,origin);
  if(points.size===1){
   hold=setTimeout(()=>{captured=true;slow(true);canvas.style.cursor='grabbing'},320);
  }else captured=true;
 };
 canvas.onpointermove=e=>{
  const p=points.get(e.pointerId);
  if(!p)return;
  const x=e.clientX,y=e.clientY;
  if(!captured&&Math.hypot(x-origin.x,y-origin.y)<6)return;
  captured=true;
  const dx=x-p.x,dy=y-p.y,multi=points.size===2,before=multi&&span();
  points.set(e.pointerId,{x,y});
  if(multi){
   s.zoom=Math.max(.5,Math.min(4,(s.zoom||1)*span()/before));
   s.panX=(s.panX||0)+dx/2;s.panY=(s.panY||0)+dy/2;
  }else{
   s.viewMode='free';s.camYaw+=dx*.011;s.camPitch+=dy*.011;
  }
  paint();
 };
 canvas.onpointerup=e=>{
  if(!points.delete(e.pointerId)||points.size)return;
  if(!captured)toggle();
  reset();
 };
 canvas.onpointercancel=reset;
 canvas.onlostpointercapture=e=>{if(points.has(e.pointerId))reset()};
 return reset;
}
