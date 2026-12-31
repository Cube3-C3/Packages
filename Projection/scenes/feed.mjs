export * from './studies.mjs';
import {hasEmbeddedPoster} from './studies.mjs';

const mobile=matchMedia('(hover:none), (pointer:coarse)');
const reduced=matchMedia('(prefers-reduced-motion:reduce)');
const cards=new Set(),paused=new Set();
let returning=null,current=null,hover=null,focus=null,manual=null,timer,events,suspended=false,posterObserver;
const posterCache=new Map();
function posterKey(c){return [c.sceneId,c.phenomenon,c.shape].join(':')}
const pendingPosters=new Map();
function resolvedPoster(config){
 const key=posterKey(config);
 if(posterCache.has(key))return Promise.resolve(posterCache.get(key));
 if(!pendingPosters.has(key))pendingPosters.set(key,import('./preview.mjs').then(({poster})=>{
  const result=poster(config);posterCache.set(key,result);return result;
 }).finally(()=>pendingPosters.delete(key)));
 return pendingPosters.get(key);
}
function posterImage(config,title){
 const img=new Image();
 img.loading='lazy';img.alt='';
 img.onerror=()=>{img.alt=title};
 if(hasEmbeddedPoster(config))img.src=new URL('./posters/'+config.sceneId+'.webp',import.meta.url);
 return img;
}
export function stillPoster(config,title){
 const img=posterImage(config,title);
 if(!img.src)resolvedPoster(config).then(src=>{img.src=src}).catch(()=>{img.alt=title});
 return img;
}
function watchPoster(card){
 if(card.img.src)return;
 const key=posterKey(card.config);
 if(posterCache.has(key)){card.img.src=posterCache.get(key);return}
 posterObserver??=new IntersectionObserver(entries=>{
  for(const entry of entries){
   if(!entry.isIntersecting)continue;
   const card=entry.target;posterObserver.unobserve(card);
   resolvedPoster(card.config).then(src=>{if(card.isConnected)card.img.src=src;})
    .catch(()=>{card.img.alt=card.stage.getAttribute('aria-label')});
  }
 },{rootMargin:'100px'});
 posterObserver.observe(card);
}

function stop(){
 const card=current;
 current=null;
 if(!card)return;
 card.cancel?.();
 card.cancel=null;
 card.canvas?.remove();
 card.canvas=null;
 card.toggle(false);
}

async function start(card){
 if(current===card)return;
 stop();
 if(!card)return;
 current=card;
 card.toggle(true);
 try{
  const {animate}=await import('./preview.mjs');
  if(current!==card||card.canvas)return;
  card.canvas=document.createElement('canvas');
  card.stage.append(card.canvas);
  card.cancel=animate(card.canvas,card.config);
 }catch{
  if(current!==card)return;
  paused.add(card.config.id??card.config.sceneId);
  stop();
  card.play.disabled=true;
  card.play.textContent=card.error;
 }
}

function distance(card,auto=false){
 if(!card?.isConnected||card.closest('[inert]'))return Infinity;
 const r=card.stage.getBoundingClientRect();
 const track=card.closest('.etude-track')?.getBoundingClientRect();
 const left=Math.max(0,track?.left??0),right=Math.min(innerWidth,track?.right??innerWidth);
 const visibleY=Math.min(innerHeight,r.bottom)-Math.max(0,r.top);
 const visibleX=Math.min(right,r.right)-Math.max(left,r.left);
 if(!r.height||!r.width||visibleY<.45*r.height||visibleX<.55*r.width)return Infinity;
 const dy=(r.top+r.bottom-innerHeight)/2;
 if(auto&&Math.abs(dy)>innerHeight*.38)return Infinity;
 const dx=(r.left+r.right-left-right)/2;
 return track?Math.hypot(dx,dy):Math.abs(dy);
}

function update(){
 clearTimeout(timer);
 if(suspended||document.hidden)return stop();
 if(!Number.isFinite(distance(manual)))manual=null;
 let candidate=manual;
 if(!candidate&&!reduced.matches){
  if(mobile.matches){
   let best=Infinity;
   for(const card of cards){
    const score=distance(card,true)-(card===current?48:0);
    if(score<best){best=score;candidate=card}
   }
   if(!Number.isFinite(distance(candidate)))candidate=null;
  }else candidate=[hover,focus].find(c=>Number.isFinite(distance(c)));
 }
 if(returning===candidate)return stop();
 returning=null;
 start(candidate&&!paused.has(candidate.config.id??candidate.config.sceneId)?candidate:null);
}

function schedule(){
 if(current&&!Number.isFinite(distance(current)))stop();
 clearTimeout(timer);
 timer=setTimeout(update,110);
}

export function suspend(value){
 if(value&&!suspended)returning=current;
 suspended=value;
 hover=focus=manual=null;
 stop();
 schedule();
}

function watch(){
 events=new AbortController();
 const opts={signal:events.signal,passive:true};
 document.addEventListener('scroll',schedule,{...opts,capture:true});
 window.addEventListener('resize',schedule,opts);
 window.addEventListener('pagehide',stop,opts);
 window.addEventListener('pageshow',schedule,opts);
 document.addEventListener('visibilitychange',update,opts);
 reduced.addEventListener('change',update,opts);
 mobile.addEventListener('change',update,opts);
}

class StudyPreview extends HTMLElement{
 connectedCallback(){
  if(!cards.size)watch();
  cards.add(this);watchPoster(this);
  const article=this.closest('article');
  this.listeners=new AbortController();
  const listen=(name,fn)=>article.addEventListener(name,fn,{signal:this.listeners.signal});
  listen('pointerenter',e=>{
   if(e.pointerType==='mouse'){hover=this;manual=null;update()}
  });
  listen('pointerleave',()=>{
   if(hover===this){hover=null;returning=null;if(manual===this)manual=null;update()}
  });
  listen('focusin',e=>{
   if(suspended||mobile.matches)return;
   if(e.target.matches(':focus-visible')||(e.target===this.stage&&hover!==this)){
    focus=this;hover=manual=null;returning=null;update();
   }
  });
  listen('focusout',e=>{
   if(!article.contains(e.relatedTarget)){
    if(focus===this)focus=null;
    if(manual===this&&!mobile.matches)manual=null;
    update();
   }
  });
  this.play.onclick=()=>{
   returning=null;
   if(current===this){paused.add(this.config.id??this.config.sceneId);manual=null;stop()}
   else{paused.delete(this.config.id??this.config.sceneId);manual=this;update()}
  };
  schedule();
 }
 disconnectedCallback(){
  this.listeners.abort();
  if(returning===this)returning=null;
  cards.delete(this);posterObserver?.unobserve(this);
  if(current===this)stop();
  if(hover===this)hover=null;
  if(focus===this)focus=null;
  if(manual===this)manual=null;
  if(cards.size)schedule();
  else{clearTimeout(timer);events.abort();posterObserver?.disconnect();posterObserver=null}
 }
 toggle(on){
  this.play.textContent=on?'Ⅱ':'▶';
  this.play.setAttribute('aria-label',on?this.pauseLabel:this.playLabel);
  this.toggleAttribute('playing',on);
 }
}
customElements.define('study-preview',StudyPreview);

export function preview(config,title,open,t){
 const card=document.createElement('study-preview');
 const stage=document.createElement('button'),play=document.createElement('button');
 stage.className='study-stage';
 stage.setAttribute('aria-label',title);
 stage.setAttribute('aria-haspopup','dialog');
 stage.onclick=open;
 const img=posterImage(config,title);
 stage.append(img);
 play.className='study-play';
 Object.assign(card,{config,stage,play,img,error:t('Недоступно','Unavailable'),
  playLabel:t('Пуск превью','Play preview'),pauseLabel:t('Пауза превью','Pause preview')});
 card.toggle(false);
 card.append(stage,play);
 return card;
}
