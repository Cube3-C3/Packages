// Adapted from Projection Scenes 13. One router per mounted vertical viewer.
// Feed playback: only a manual pause (including seeking on the timeline)
// may arm a return. A single slot remembers only the immediately previous
// visit, and a return consumes it; implicit deactivation never arms it.
export function createFeedPlayback(autoplay=true){
 let active=null,stop=null;
 return {
  enter(id){
   if(id===active)return null;
   const saved=stop?.id===id?stop:null;
   if(saved||stop?.id!==active)stop=null;
   active=id;
   return {index:saved?saved.index:0,playing:!saved&&autoplay};
  },
  pause(id,index){
   if(id!==active)return;
   stop={id,index};
  },
  resume(id){
   if(id!==active)return false;
   if(stop?.id===id)stop=null;
   return true;
  },
  isActive:id=>id===active
 };
}

// Temporary time dilation is independent of play intent and the return slot.
// A quick touch has no effect; the long hold reaches zero by camera capture.
export function createTimeHold({holdMs,brakeDelay,resumeMs}){
 let started=null,released=null,from=1,releaseFactor=1;
 const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
 function factor(now){
  if(started!==null)return from*(1-smooth((now-started-brakeDelay)/Math.max(1,holdMs-brakeDelay)));
  if(released!==null)return releaseFactor+(1-releaseFactor)*smooth((now-released)/Math.max(1,resumeMs));
  return 1
 }
 return {
  factor,
  begin(now){if(started!==null)return;from=factor(now);started=now;released=null},
  end(now){if(started===null)return;releaseFactor=factor(now);started=null;released=now},
  reset(){started=released=null;from=releaseFactor=1}
 }
}

export const GESTURE=Object.freeze({hold:true,holdMs:280,brakeDelay:100,resumeMs:180,slop:9,ratio:1.2,max:70,fraction:.15,exit:40,wheel:32,burst:170,settle:135});
function gestureAxis(x,y){
 const a=Math.abs(x),b=Math.abs(y);
 if(Math.hypot(a,b)<GESTURE.slop)return null;
 return a>=GESTURE.ratio*b?'x':b>=GESTURE.ratio*a?'y':null
}
class GestureRouter{
 constructor(root,signal){
  this.cfg=GESTURE;this.zones=new WeakMap();this.g=null;this.block=new Map();this.extra=new Set();
  for(const name of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture','click']){
   root.addEventListener(name,e=>this.route(e),{capture:true,signal});
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)this.reset()},{signal});
  window.addEventListener('blur',()=>this.reset(),{signal});
  signal.addEventListener('abort',()=>this.reset(),{once:true});
 }
 bind(node,type,cmd){this.zones.set(node,{node,type,cmd});node.dataset.gesture=type}
 zone(e){
  for(const n of e.composedPath()){
   if(this.zones.has(n))return this.zones.get(n);
   if(n.matches?.('button,select,input,a,textarea,[contenteditable=true]'))return null
  }
 }
 endHold(g){if(g.holdArmed){g.holdArmed=false;g.cmd.holdEnd?.()}}
 reset(){
  const g=this.g;this.g=null;this.extra.clear();if(!g)return;
  clearTimeout(g.timer);this.endHold(g);g.cmd.clear?.(g.owner);
  for(const id of g.points.keys()){
   this.block.set(id,g.node);
   if(g.node.hasPointerCapture(id))g.node.releasePointerCapture(id)
  }
  g.points.clear()
 }
 route(e){
  const id=e.pointerId,p={x:e.clientX,y:e.clientY},g=this.g,c=this.cfg;
  if(e.type==='click'){
   if(!e.detail)return;
   for(const [k,n] of this.block)if((id==null||k===id||id<0)&&e.composedPath().includes(n)){this.block.delete(k);e.preventDefault();e.stopImmediatePropagation();break}
   return
  }
  if(e.type==='pointerdown'){
   if(e.button!==0)return;
   this.block.clear();
   const z=this.zone(e);
   if(g){
    if(g.owner==='camera'&&z?.node===g.node&&g.points.size===1){
     g.points.set(id,p);g.node.setPointerCapture(id);g.multi=true;return
    }
    if(g.type==='canvas'&&g.owner==='pending')this.reset();
    this.extra.add(id);if(e.cancelable)e.preventDefault();this.block.set(id,z?.node||e.target);return
   }
   if(!z||this.extra.size||!z.cmd.enabled())return;
   const a=this.g={...z,id,start:p,last:p,time:e.timeStamp,points:new Map([[id,p]]),axis:null,owner:z.type==='canvas'&&z.cmd.captured()?'camera':z.type==='track'?'seek':'pending',moved:false,committed:false};
   z.node.setPointerCapture(id);
   if(a.owner==='seek')a.cmd.seek(p.x);
   if(a.type==='canvas'&&(a.owner==='camera'||c.hold)){a.holdArmed=true;a.cmd.holdStart?.()}
   if(a.type==='canvas'&&a.owner==='pending'&&c.hold){

    a.timer=setTimeout(()=>{if(this.g!==a||a.moved||!a.cmd.enabled())return;
     a.owner='camera';a.committed=true;a.cmd.capture()
    },c.holdMs)
   }

   return
  }
  if(this.extra.has(id)){if(e.type!=='pointermove')this.extra.delete(id);return}
  if(!g||!g.points.has(id))return;
  if(e.type==='pointercancel'||e.type==='lostpointercapture'){this.reset();return}
  const up=e.type==='pointerup',old=g.points.get(id),dx=p.x-g.start.x,dy=p.y-g.start.y;
  g.points.set(id,p);g.last=p;
  if(g.owner==='camera'){
   const other=[...g.points].find(([k])=>k!==id)?.[1];
   if(other){
    const dist=q=>Math.hypot(q.x-other.x,q.y-other.y);
    g.cmd.pan((p.x-old.x)/2,(p.y-old.y)/2,dist(old)>2&&dist(p)>2?dist(p)/dist(old):1)
   }else if(e.shiftKey){if(p.x!==old.x||p.y!==old.y){g.moved=true;g.cmd.pan(p.x-old.x,p.y-old.y,1)}}
   else if(g.multi||g.committed||g.moved||Math.hypot(dx,dy)>=c.slop){g.moved=true;g.cmd.orbit(p.x-old.x,p.y-old.y)}
  }else if(g.owner==='seek')g.cmd.seek(p.x);
  else{
   if(Math.hypot(dx,dy)>=c.slop&&!g.moved){g.moved=true;clearTimeout(g.timer);this.endHold(g);}
   if(g.moved&&!g.axis){
    g.axis=gestureAxis(dx,dy);
    if(g.axis){
     const x=g.axis==='x';
     g.owner=g.type==='exit'&&!x&&g.cmd.captured()?'exit':g.type==='handle'&&!x?'handle':
      g.type==='summary'&&x?'formula':!x&&['canvas','summary'].includes(g.type)&&!g.cmd.captured()?'feed':'none'
    }
   }
   if(g.owner==='feed')g.cmd.preview(dy);
   if(g.owner==='exit')g.cmd.slide(dy);
   if(g.owner==='handle')g.cmd.pull(Math.max(0,dy));
  }
  if(!up)return;
  g.points.delete(id);if(g.points.size)return;
  clearTimeout(g.timer);this.g=null;
  const owner=g.owner,command=g.cmd;this.endHold(g);
  if(g.moved||owner!=='pending'||g.multi)this.block.set(id,g.node);
  const limit=size=>Math.min(c.max,c.fraction*size);
  command.clear?.(owner,true);
  if(g.committed)return;
  g.committed=true;
  if(owner==='feed')command.navigate(Math.abs(dy)>=limit(command.height())?-Math.sign(dy):0);
  else if(owner==='exit'&&Math.abs(dy)>=c.exit)command.navigate(-Math.sign(dy));
  else if(owner==='handle'&&dy>=limit(command.panelHeight()))command.close();
  else if(owner==='formula'&&Math.abs(dx)>=limit(g.node.clientWidth))command.step(-Math.sign(dx));
  else if(g.type==='canvas'&&!g.moved&&!g.multi&&(owner==='pending'||owner==='camera')){
   // The same short-tap transport command works in either view. A long
   // contact, including a stationary hold in camera mode, is only time dilation.
   if((owner==='pending'&&!c.hold)||e.timeStamp-g.time<c.holdMs)command.toggle()
  }
 }
}

export {GestureRouter};
