import {graphOptions,graphSeries} from './graphs.mjs';
import {CHART,stepSize} from './visual-style.mjs';
const NS='http://www.w3.org/2000/svg';
function node(tag,attrs={},text){const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text!=null)n.textContent=text;return n}
export function createChart(svg,s,id,layout={}){
 const graph=graphOptions(s).find(x=>x.id===id),series=graphSeries(s,id);
 const {width:W=640,height:H=164,left:L=53}=layout,R=20,T=14,B=35;
 svg.setAttribute('viewBox',`0 0 ${W} ${H}`);svg.setAttribute('role','img');svg.setAttribute('aria-label',graph.name+' от времени · '+series.map(s=>s.label).join(', '));
 const X=t=>L+(W-L-R)*t/s.duration;
 const rows=series.map(ser=>{
  const end=Math.min(s.duration,ser.end??s.duration);
  const ts=[...Array.from({length:201},(_,i)=>end*i/200),...(ser.breaks??[]).filter(t=>t<end).flatMap(t=>[t-1e-8,t])].sort((a,b)=>a-b);
  return ts.map(t=>[t,ser.value(t)]).filter(x=>Number.isFinite(x[1]));
 });
 const vals=rows.flatMap(r=>r.map(x=>x[1]));const low=Math.min(0,...vals),high=Math.max(0,...vals),tick=stepSize((high-low||1)/4);
 const min=Math.floor(low/tick)*tick,max=Math.max(min+tick,Math.ceil(high/tick)*tick);
 const Y=v=>T+(max-v)/(max-min)*(H-T-B);
 svg.replaceChildren();
 const line=(x1,y1,x2,y2,stroke)=>svg.append(node('line',{x1,y1,x2,y2,stroke}));
 for(let i=Math.ceil(min/tick);i<=Math.floor(max/tick);i++){const v=i*tick,y=Y(v);line(L,y,W-R,y,CHART.grid);svg.append(node('text',{x:L-6,y:y+4,'text-anchor':'end'},String(+v.toPrecision(4))))}
 line(L,T,L,H-B,CHART.axis);line(L,Y(0),W-R,Y(0),CHART.axis);
 for(let i=0;i<=5;i++){const t=i*s.duration/5,x=X(t);svg.append(node('text',{x,y:H-10,'text-anchor':'middle'},String(t)));line(x,Y(0)-3,x,Y(0)+3,CHART.axis)}
 svg.append(node('text',{x:W-15,y:H-10},'t'),node('text',{x:8,y:12},graph.unit));
 rows.forEach((row,i)=>{const ser=series[i],d=row.map(([t,v],j)=>j?(ser.step?'H '+X(t)+' V '+Y(v):'L '+X(t)+' '+Y(v)):'M '+X(t)+' '+Y(v)).join(' ');
 if(d)svg.append(node('path',{d,fill:'none',stroke:ser.color,'stroke-width':ser.width,'stroke-dasharray':ser.dash,'vector-effect':'non-scaling-stroke','data-series':ser.key}));});
 const cursor=node('line',{y1:T,y2:H-B,stroke:CHART.cursor,'stroke-dasharray':'3 3'});svg.append(cursor);
 const dots=series.map(ser=>node('circle',{r:4.3,fill:ser.color}));svg.append(...dots);
 function paint(t){const x=X(t);cursor.setAttribute('x1',x);cursor.setAttribute('x2',x);series.forEach((ser,i)=>{const v=ser.value(t),d=dots[i];d.setAttribute('visibility',Number.isFinite(v)?'visible':'hidden');d.setAttribute('cx',x);d.setAttribute('cy',Number.isFinite(v)?Y(v):0)})}
 return {paint,series,graph,zero:Y(0)};
}
