export {createSession} from './portrait.mjs';
import {mountPortrait} from './portrait.mjs';
import {camera} from './gestures.mjs';
import {createScene,seek,categories,bodies,VIEW_MODES,clampNum,scenario,impactBodyShape} from './model.mjs';
import {graphOptions,contextOptions} from './graphs.mjs';
import {drawScene} from './renderer.mjs';
import {createChart} from './chart.mjs';
const css=`
:host{display:block;color:#e4eefc;font:14px/1.35 system-ui;contain:content;color-scheme:dark;min-width:0}
*{box-sizing:border-box} .player{display:grid;gap:8px;min-width:0;border:1px solid #414758;border-radius:12px;padding:10px;background:#101522}
.controls{display:flex;gap:6px;flex-wrap:wrap;align-items:center} button,select,input{max-width:100%;font:inherit;color:inherit}button,select{background:#202938;border:1px solid #445065;border-radius:7px;min-height:34px;padding:4px 8px}button{cursor:pointer}button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid #83e6ff}
.stage{height:clamp(210px,35vh,420px);min-width:0;border-radius:8px;background:radial-gradient(ellipse at 50% 34%,#252745,#11121f 75%);overflow:hidden}
canvas{display:block;width:100%;height:100%;touch-action:none;cursor:grab}svg{width:100%;display:block;overflow:visible}svg text{fill:#aeb8cc;font:11px system-ui}
.legend{display:flex;flex-wrap:wrap;gap:8px;font-size:12px;min-height:1.3em} .legend span{display:inline-flex;gap:4px;align-items:center}.line{width:20px;border-top:2px solid currentColor}
.time{display:grid;grid-template-columns:auto minmax(0,1fr) 64px;gap:8px;align-items:center}.time output{text-align:right;font-variant-numeric:tabular-nums} input{width:100%;accent-color:#83e6ff}
:host([compact]) .stage{height:220px}
`;
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n};
function select(items,value,label,onChange){const e=el('select');e.setAttribute('aria-label',label);for(const x of items){const o=el('option',x.label);o.value=x.id;e.append(o)}e.value=value;e.onchange=()=>onChange(e.value);return e}
class ScenePlayer extends HTMLElement{
 configure(opts){if(this.isConnected)throw Error('Configure before mounting');this.options={...opts};return this}
 connectedCallback(){
  if(this.cleanup||!this.options)return;
  const o=this.options,root=this.shadowRoot??this.attachShadow({mode:'open'});root.replaceChildren();
  if(o.session){this.cleanup=mountPortrait(this,root,o);return}
  let s=createScene(o.sceneId,o),playing=false,raf=0,previous=0,chart,valueLabels=[],graphId=o.graphId??graphOptions(s)[0].id,active=true;
  const allowed=()=>[...graphOptions(s),...contextOptions(s)].filter(g=>!o.graphIds||o.graphIds.includes(g.id));
  if(!allowed().some(g=>g.id===graphId))throw Error('Graph not allowed: '+graphId);
  const style=el('style',css),shell=el('div',null,'player'),controls=el('div',null,'controls'),stage=el('div',null,'stage'),canvas=el('canvas'),svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),legend=el('div',null,'legend'),timeRow=el('div',null,'time'),play=el('button','▶'),time=el('input'),out=el('output');
  play.type='button';play.setAttribute('aria-label','Пуск');time.type='range';time.min=0;time.max=s.duration;time.step=.01;time.setAttribute('aria-label','Время, с');stage.append(canvas);timeRow.append(play,time,out);shell.append(controls,stage,svg,legend,timeRow);root.append(style,shell);
  const cat=categories.find(c=>c.id===o.sceneId);
  const pickers=el('div',null,'controls');
  let contextId;
  function choose(context,preferred){
   const options=allowed();
   const groups=o.zones?.(scenario(s),options);
   const linked=!context&&o.preferLinked?groups?.find(g=>g.functions.some(f=>f.laws?.length)):null;
   const group=groups?.find(g=>g.contextId===context)??linked??groups?.[0];
   const choices=group?.functions??options;
   contextId=group?.contextId;
   graphId=(choices.find(g=>g.id===preferred)??(linked?choices.find(g=>g.laws?.length):undefined)??choices[0]).id;
   pickers.replaceChildren();
   if(group)pickers.append(select(groups.map(g=>({id:g.contextId,label:o.contextLabel(g.contextId)})),
    contextId,o.contextTitle,id=>{choose(id);rebuild();paint()}));
   pickers.append(select(choices.map(g=>({id:g.id,label:g.static?g.name:g.symbol+'(t) · '+g.name})),graphId,'График',v=>{
    graphId=v;rebuild();paint();
   }));
  }
  choose(o.contextId,graphId);
  if(!o.lockScenario)controls.append(select(cat.phenomena,scenario(s),'Сценарий',v=>{
   s.phenomenonByCategory[s.category]=v;if(s.category==='impulse')s.shape=impactBodyShape(v);choose(contextId,graphId);rebuild();paint();
  }));
  controls.append(pickers,select(VIEW_MODES,s.viewMode,'Ракурс',v=>{const f=VIEW_MODES.find(x=>x.id===v);Object.assign(s,{viewMode:f.id,camYaw:f.yaw,camPitch:f.pitch,camPersp:f.persp,targetYaw:f.yaw,targetPitch:f.pitch,targetPersp:f.persp,panX:0,panY:0,zoom:1});paint()}));
  const shape=select(bodies(s.category),s.shape,'Форма',v=>{s.shape=v;rebuild();paint()});
  if(!o.compact&&s.category!=='impulse')controls.append(shape);
  function rebuild(){shape.hidden=s.category==='inertia'&&scenario(s)==='compare';const g=allowed().find(x=>x.id===graphId);o.onSelection?.({sceneId:s.category,phenomenon:scenario(s),contextId,functionId:g.id});s.projection=g.mode;s.graphId=g.id;s.selected=new Set([g.mode]);svg.style.display=g.static?'none':'';chart=g.static?{series:[],paint(){}}:createChart(svg,s,g.id);valueLabels=chart.series.map(ser=>{const span=el('span'),sample=el('i',null,'line'),label=document.createTextNode('');sample.style.color=ser.color;if(ser.dash)sample.style.borderTopStyle='dashed';span.append(sample,label);return {span,label}});legend.replaceChildren(...valueLabels.map(v=>v.span))}
  function paint(){if(!active)return;const t=s.simTime;drawScene(canvas,s);chart.paint(t);time.value=t;out.textContent=t.toFixed(2)+' с';chart.series.forEach((ser,i)=>{const v=ser.value(t);valueLabels[i].label.nodeValue=ser.label+' · '+(Number.isFinite(v)?v.toFixed(2)+' '+chart.graph.unit:'—')})}
  function frame(now){raf=0;if(!active||!playing)return;const dt=previous?Math.min(.1,(now-previous)/1000):0;previous=now;seek(s,(s.simTime+dt*rate)%s.duration);paint();raf=requestAnimationFrame(frame)}
  function setPlaying(v){playing=v;previous=0;if(raf)cancelAnimationFrame(raf);raf=0;play.textContent=v?'Ⅱ':'▶';play.setAttribute('aria-label',v?'Пауза':'Пуск');if(v&&active)raf=requestAnimationFrame(frame)}
  play.onclick=()=>setPlaying(!playing);time.oninput=()=>{setPlaying(false);seek(s,Number(time.value));paint()};
  svg.addEventListener('pointerdown',e=>{const r=svg.getBoundingClientRect();setPlaying(false);seek(s,clampNum((640*(e.clientX-r.left)/r.width-53)/(640-53-20),0,1)*s.duration);paint()});
  let rate=1;
  const release=camera(canvas,s,paint,()=>setPlaying(!playing),slow=>{rate=slow ? 0.2 : 1});
  const ro=new ResizeObserver(paint);ro.observe(canvas);
  const io=new IntersectionObserver(entries=>{if(!entries[0].isIntersecting&&playing)setPlaying(false)},{threshold:.1});io.observe(this);
  const visibility=()=>{if(document.hidden){release();setPlaying(false)}};document.addEventListener('visibilitychange',visibility);
  rebuild();paint();
  this.control={play:()=>setPlaying(true),pause:()=>setPlaying(false),seek:t=>{seek(s,t);paint()},getState:()=>({sceneId:s.category,time:s.simTime,graphId,phenomenon:scenario(s),playing})};
  this.cleanup=()=>{Object.assign(o,{time:s.simTime,phenomenon:scenario(s),graphId,contextId,shape:s.shape});active=false;release();setPlaying(false);ro.disconnect();io.disconnect();document.removeEventListener('visibilitychange',visibility);root.replaceChildren();this.control=null;this.cleanup=null};
 }
 disconnectedCallback(){this.cleanup?.()}
}
if(!customElements.get('projection-scene-player'))customElements.define('projection-scene-player',ScenePlayer);
export function createPlayer(config){return document.createElement('projection-scene-player').configure(config)}
