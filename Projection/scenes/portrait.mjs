import {createScene,seek,scenario,VIEW_MODES,bodies,ballKeys,clampNum} from './model.mjs';
import {graphOptions,contextOptions} from './graphs.mjs';
import {drawScene} from './renderer.mjs';
import {createChart} from './chart.mjs';
import {palette,BALL_COLORS} from './visual-style.mjs';
import {GestureRouter,createTimeHold,createFeedPlayback,GESTURE} from './router.mjs';
import {portraitStyle} from './portrait-style.mjs';

export function createSession(){
 return {states:new Map(),playback:createFeedPlayback(!matchMedia('(prefers-reduced-motion:reduce)').matches)};
}
function make(tag,text,cls){
 const n=document.createElement(tag);
 if(cls)n.className=cls;
 if(text!=null)n.textContent=text;
 return n;
}
function control(label,text,fn,cls){
 const b=make('button',text,cls);
 b.type='button';b.title=label;b.setAttribute('aria-label',label);
 b.onclick=fn;
 return b;
}
function slot(name){const n=make('slot');n.name=name;return n}
function selectControl(options,value,aria,onChange,kind){
 const s=make('select',null,'scene-select');s.dataset.control=kind;s.setAttribute('aria-label',aria);
 for(const o of options){const opt=make('option',o.label.replace('Среда vs Вакуум','Среда и вакуум').replace('Сравнение: центр vs край','Центр и край'));opt.value=o.id;s.append(opt)}s.value=value;s.addEventListener('change',()=>onChange(s.value));return s;
}
const fmt=v=>v==null?'—':Math.abs(v)>=100?v.toFixed(0):v.toFixed(1);

// A session stores plain model states. Only the connected scene owns input and a clock.
export function mountPortrait(host,root,o){
 const {sceneId:id,session,feedOrder,current}=o;
 const {states,playback}=session;
 const key=o.studyId??id;
 const s=states.get(key)??createScene(id,o);
 states.set(key,s);
 const reduced=matchMedia('(prefers-reduced-motion:reduce)');
 const entry=playback.enter(key);
 if(entry)seek(s,entry.index);
 let playing=!o.previewOnly&&!!entry?.playing&&!document.hidden&&!reduced.matches;
 const events=new AbortController(),{signal}=events;
 const router=new GestureRouter(root,signal),hold=createTimeHold(GESTURE);
 const frame=make('div',null,'frame'),header=make('header'),stage=make('div',null,'stage');
 const canvas=make('canvas'),legend=make('div',null,'legend'),tools=make('div',null,'tools'),rail=make('div',null,'rail');
 const drawer=make('div',null,'drawer'),tabs=make('div',null,'tabs'),details=make('div',null,'details');
 const graph=make('div',null,'graph'),strip=make('div',null,'strip'),plot=make('div',null,'function-chart');
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.classList.add('chart-svg');
 const values=make('div',null,'values'),timeline=make('div',null,'row'),track=make('div',null,'track');
 const play=control('Пуск','',toggle,'play'),progress=make('div',null,'progress'),time=make('span',null,'time');
 const fx=control('Графики','ƒ(x)',()=>panel('graph')),cam=control('Камера','',()=>camera(!captured),'camera-key');
 cam.innerHTML='<svg viewBox="0 0 24 24"><path d="M12 2 22 7V17L12 22 2 17V7ZM2 7 12 12 22 7M12 12V22"/></svg>';
 const lane=make('span',null,'exit-lane'),handle=control('Свернуть','',()=>panel('closed'),'handle');
 const eq=control('Описание и формулы','',()=>panel('laws'),'equations'),pager=make('div',null,'pager');
 const prev=control('Назад по формулам','‹',()=>step(-1),'arrow'),next=control('Далее по формулам','›',()=>step(1),'arrow');
 const list=make('dialog'),nav=make('nav');
 const name=Array.from(feedOrder[current]);
 const title=control(feedOrder[current],name.length>25?name.slice(0,24).join('')+'…':feedOrder[current],()=>list.showModal(),'name');
 const phen=selectControl(s.categories[0].phenomena,scenario(s),'Сценарий',v=>{
  s.phenomenonByCategory[id]=v;refresh();
 },'phenomenon');
 const shape=selectControl(bodies(id),s.shape,'Форма',v=>{s.shape=v;refresh()},'shape');
 for(const v of VIEW_MODES)tools.append(control(v.title,v.label,()=>{
  Object.assign(s,{viewMode:v.id,targetYaw:v.yaw,targetPitch:v.pitch,targetPersp:v.persp,zoom:1,panX:0,panY:0});
  paint();
 }));
 tools.append(shape);
 for(const d of [-1,1]){
  const b=control(d<0?'Предыдущая сцена':'Следующая сцена',d<0?'↑':'↓',()=>navigate(d));
  b.disabled=!feedOrder[current+d];nav.append(b);
 }
 feedOrder.forEach((name,i)=>list.append(control(name,name,()=>{list.close();navigate(i-current)},i===current?'on':'')));
 list.onclick=e=>{if(e.target===list)list.close()};
 header.append(slot('back'),title,phen,slot('favorite'));
 canvas.tabIndex=0;canvas.setAttribute('aria-label',feedOrder[current]);
 rail.append(lane,fx,cam);stage.append(canvas,legend,tools,rail);
 eq.append(slot('summary'));pager.append(prev,eq,next);details.append(slot('description'));
 plot.append(svg);graph.append(strip,plot);drawer.append(handle,tabs,pager,details,graph);
 track.append(progress,time);track.tabIndex=0;
 for(const [k,v] of Object.entries({role:'slider','aria-label':'Время, с','aria-valuemin':0,'aria-valuemax':s.duration}))track.setAttribute(k,v);
 frame.append(header,stage,drawer,timeline);
 root.append(make('style',portraitStyle),frame,nav,list);

 let raf=0,last=0,chart=null,captured=false,groups,options,page=0,pages=1;
 let kind=o.panel||'closed';
 const memory=s.graphMemory??=new Map();
 function refresh(){
  groups=o.zones(scenario(s),[...graphOptions(s),...contextOptions(s)],s.shape);
  for(const key of s.selected)if(!groups.some(g=>g.contextId===key))s.selected.delete(key);
  options=groups.flatMap(g=>g.functions);
  const primary=groups.find(g=>g.contextId===s.projection&&s.graphId)||
   groups.find(g=>g.functions.some(f=>f.laws.length))||groups[0];
  if(!s.graphId)s.selected.clear();
  shape.hidden=id==='impulse'||id==='inertia'&&scenario(s)==='compare';
  legend.replaceChildren();
  const keys=id==='ballistics'?ballKeys(s):id==='impulse'?['1','2']:
   id==='inertia'&&scenario(s)==='compare'?['1 · Сплошной','2 · Полый']:[];
  keys.forEach((k,i)=>{
   const item=make('span','●  '+({vac:'1 · Вакуум',med:'2 · Среда'}[k]||k));
   item.style.color=BALL_COLORS[k]||(i?palette.pink:palette.cyan);legend.append(item);
  });
  if(id==='translational'&&scenario(s)==='circle')legend.textContent='|v| = const · направление меняется';
  if(id==='inertia')legend.append(make('span','m = 2 кг · R = 1 м · M = 1,12 Н·м'));
  if(id==='impulse')legend.append(make('span','m₁ = m₂ = 1 кг'));
  tabs.replaceChildren(...groups.map(({contextId:key})=>{
   const name=o.contextLabel(key);
   const b=control(name,name,()=>{
    if(s.projection===key&&s.selected.size>1)s.selected.delete(key);
    else{s.selected.delete(key);s.selected.add(key)}
    choose(groups.find(g=>g.contextId===[...s.selected].at(-1)));
   });
   b.dataset.mode=key;return b;
  }));
  strip.replaceChildren(...options.filter(g=>!g.static).map(g=>{
   const chip=control(g.name,g.symbol+(g.columns?'':'(t)'),()=>selectGraph(g),'chip');
   chip.dataset.graph=g.id;return chip;
  }));
  choose(primary);
 }
 function choose(group){
  const choices=group.functions;
  selectGraph(choices.find(g=>g.id===memory.get(group.contextId))||choices.find(g=>g.laws.length)||choices[0]);
 }
 function selectGraph(g){
  if(kind==='graph'&&g.static)g=options.find(x=>!x.static&&x.id===s.lastChart)||options.find(x=>!x.static);
  if(!g.static)s.lastChart=g.id;
  memory.set(g.mode,g.id);s.graphId=g.id;s.projection=g.mode;s.selected.add(g.mode);
  for(const b of tabs.children){
   const key=b.dataset.mode;
   b.className=key===s.projection?'on primary':s.selected.has(key)?'on secondary':'';
   b.setAttribute('aria-pressed',s.selected.has(key));
  }
  for(const chip of strip.children){
   const active=chip.dataset.graph===g.id;
   chip.classList.toggle('picked',active);chip.setAttribute('aria-pressed',active);
   if(active){
    chip.append(values);
    strip.scrollLeft=chip.offsetLeft-(strip.clientWidth-chip.offsetWidth)/2;
   }
  }
  page=0;describe();rebuild();
 }
 function describe(){
  pages=o.onSelection({contextId:s.projection,functionId:s.graphId,selected:s.selected,page})||1;
  prev.disabled=next.disabled=pages<2;
 }
 function step(d){
  if(kind==='graph'){
   const charts=options.filter(g=>!g.static),i=charts.findIndex(g=>g.id===s.graphId);
   selectGraph(charts[(i+d+charts.length)%charts.length]);
  }else if(kind==='closed'){page=(page+d+pages)%pages;describe()}
 }
 function panel(value){
  kind=o.panel=value;
  drawer.className='drawer '+kind;
  handle.hidden=kind==='closed';pager.hidden=!handle.hidden;
  details.hidden=kind!=='laws';
  graph.hidden=kind!=='graph';fx.hidden=tabs.hidden=timeline.hidden=!graph.hidden;
  if(graph.hidden){timeline.append(play,track);track.style.top=''}
  else plot.append(track,play);
  selectGraph(options.find(g=>g.id===s.graphId));
 }
 function rebuild(){
  chart=null;
  if(kind==='graph'&&svg.clientWidth){
   chart=createChart(svg,s,s.graphId,{width:svg.clientWidth,height:svg.clientHeight,left:46});
   track.style.top=(chart.zero-16)+'px';
   values.style.gridTemplateColumns='repeat('+Math.min(3,Math.ceil(chart.series.length/2))+',max-content)';
   strip.classList.toggle('many',chart.series.length>6);
   values.replaceChildren(...chart.series.map(ser=>{
    const v=make('span');v.style.color=ser.color;v.style.borderBottom='2px '+(ser.dash?'dashed':'solid');return v;
   }));
  }
  paint();
 }
 function paint(){
  if(signal.aborted)return;
  drawScene(canvas,s);
  const t=s.simTime,pct=t/s.duration*100+'%';
  progress.style.width=pct;time.style.left='clamp(0px,'+pct+',calc(100% - 10px))';
  time.textContent=t.toFixed(2).replace('.',',')+' с';track.setAttribute('aria-valuenow',t.toFixed(2));
  if(play.classList.contains('playing')!==playing){
   play.classList.toggle('playing',playing);
   play.setAttribute('aria-label',playing?'Пауза':'Пуск');
  }
  if(chart){
   chart.paint(t);
   chart.series.forEach((ser,i)=>values.children[i].textContent=ser.label+' '+fmt(ser.value(t)).replace('.',',')+' '+chart.graph.unit);
  }
  const moving=Math.abs(s.camYaw-s.targetYaw)+Math.abs(s.camPitch-s.targetPitch)+Math.abs(s.camPersp-s.targetPersp)>.0006;
  if((playing||moving)&&!raf&&!document.hidden)raf=requestAnimationFrame(tick);
 }
 function tick(now){
  raf=0;
  const dt=last?Math.min(.08,(now-last)/1000):0;
  if(playing)seek(s,(s.simTime+dt*(hold.factor(now)+hold.factor(now-dt*1000))/2)%s.duration);
  const f=reduced.matches?1:Math.min(1,dt*11);
  s.camYaw+=(s.targetYaw-s.camYaw)*f;s.camPitch+=(s.targetPitch-s.camPitch)*f;s.camPersp+=(s.targetPersp-s.camPersp)*f;
  last=now;paint();if(!raf)last=0;
 }
 function setPlaying(value){
  playing=value;
  if(playing)playback.resume(key);else playback.pause(key,s.simTime);
  last=0;paint();
 }
 function toggle(){setPlaying(!playing)}
 function setTime(t){seek(s,t);setPlaying(false)}
 function camera(on){
  captured=on;tools.hidden=lane.hidden=!on;
  stage.classList.toggle('active',on);rail.classList.toggle('first',on&&current===0);
  cam.classList.toggle('on',on);cam.setAttribute('aria-pressed',on);
  cam.setAttribute('aria-label',on?'Выйти из камеры':'Камера');
 }
 function slide(d){
  const edge=current===0&&d>0||current===feedOrder.length-1&&d<0;
  const travel=Math.sign(d)*Math.min(edge?10:52,Math.abs(d)*(edge?.2:1));
  rail.classList.add('sliding');
  rail.style.setProperty('--shift',travel+'px');
  rail.style.setProperty('--lift',Math.min(0,travel)+'px');
  rail.style.setProperty('--stretch',Math.max(0,travel)+'px');
  rail.classList.toggle('ready',!edge&&Math.abs(d)>=GESTURE.exit)
 }
 function navigate(d){o.vertical.finish(d)}
 function clear(owner,finished){
  rail.classList.remove('sliding','ready');
  for(const name of ['--shift','--lift','--stretch'])rail.style.removeProperty(name);
  drawer.classList.remove('pulling');drawer.style.transform='';
  if(owner==='feed'&&!finished)navigate(0);
 }
 const cmd={
  enabled:()=>!list.open&&!signal.aborted,captured:()=>captured,capture:()=>camera(true),
  toggle,step,clear,slide,navigate,
  holdStart:()=>hold.begin(performance.now()),holdEnd:()=>hold.end(performance.now()),
  seek:x=>{const r=track.getBoundingClientRect();if(r.width)setTime(s.duration*(x-r.left)/r.width)},
  height:()=>frame.clientHeight,
  preview:dy=>o.vertical.drag(dy),
  close:()=>panel('closed'),panelHeight:()=>drawer.clientHeight,
  pull:d=>{drawer.classList.add('pulling');drawer.style.transform='translateY('+Math.min(d,drawer.clientHeight*.65)+'px)'},
  orbit:(x,y)=>{s.targetYaw+=x*.011;s.targetPitch+=y*.011;s.viewMode='free';paint()},
  pan:(x,y,k)=>{s.panX=(s.panX||0)+x;s.panY=(s.panY||0)+y;s.zoom=clampNum((s.zoom||1)*k,.4,4);paint()}
 };
 for(const [node,type] of [[canvas,'canvas'],[track,'track'],[eq,'summary'],[handle,'handle'],[cam,'exit']])router.bind(node,type,cmd);
 canvas.oncontextmenu=e=>e.preventDefault();
 frame.addEventListener('wheel',e=>{
  if(e.ctrlKey||e.composedPath().includes(details)||e.target.closest('select'))return;
  e.preventDefault();
  const bar=e.target.closest('.tabs,.strip,.tools');
  if(bar){bar.scrollLeft+=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;return}
  if(captured){if(e.target===canvas)cmd.pan(0,0,Math.exp(-e.deltaY*.001));return}
  if(router.g||e.target.closest('.function-chart,.track,.handle'))return;
  const now=performance.now();
  if(now-session.wheelTime>GESTURE.burst||!session.wheelTime){session.delta=0;session.switched=false}
  session.wheelTime=now;session.delta+=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?frame.clientHeight:1);
  if(!session.switched&&Math.abs(session.delta)>=GESTURE.wheel){session.switched=true;navigate(Math.sign(session.delta))}
 },{passive:false});
 host.addEventListener('keydown',e=>{
  const target=e.composedPath()[0],key=e.key;
  if(e.altKey||e.ctrlKey||e.metaKey||target.matches('select,input')||list.open)return;
  if(key==='Escape'){
   if(kind!=='closed')panel('closed');else if(captured)camera(false);else return;
   e.preventDefault();e.stopPropagation();return;
  }
  if(target===track){
   const d={ArrowLeft:-1,ArrowRight:1,ArrowUp:1,ArrowDown:-1}[key];
   if(d||key==='Home'||key==='End'){e.preventDefault();setTime(key==='Home'?0:key==='End'?s.duration:s.simTime+d*s.duration/100)}
   return;
  }
  if(target.closest('.details,.study-laws'))return;
  if(key===' '&&target===canvas){e.preventDefault();if(!e.repeat)toggle()}
  if(key==='ArrowLeft'||key==='ArrowRight'){e.preventDefault();step(key==='ArrowLeft'?-1:1)}
  if(key==='ArrowUp'||key==='ArrowDown'){
   e.preventDefault();if(!captured&&!e.repeat)navigate(key==='ArrowUp'?-1:1);
  }
 },{signal});
 const stop=()=>{playing=false;last=0;cancelAnimationFrame(raf);raf=0;hold.reset()};
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else paint()},{signal});
 window.addEventListener('pagehide',stop,{signal});
 reduced.addEventListener('change',()=>{if(reduced.matches){stop();paint()}},{signal});
 camera(false);refresh();panel(kind);
 const ro=new ResizeObserver(rebuild);ro.observe(canvas);ro.observe(svg);
 host.control={select:key=>selectGraph(options.find(g=>g.id===key)),play:()=>setPlaying(true),pause:()=>setPlaying(false),seek:setTime,
  getState:()=>({sceneId:id,time:s.simTime,graphId:s.graphId,phenomenon:scenario(s),playing,captured,kind})};
 return ()=>{stop();events.abort();ro.disconnect();root.replaceChildren();host.control=null;host.cleanup=null};
}
