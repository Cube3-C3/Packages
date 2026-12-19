// Display semantics, not knowledge or relevance. Role colors are shared by scene and graph.
export const palette=Object.freeze({cyan:'#83e6ff',pink:'#ff87bf',gold:'#ffd379',mint:'#65efbb',purple:'#c8a4ff'});
export const BALL_COLORS=Object.freeze({vac:'#8be9fd',med:'#ff79c6',gravity:'#ffd43b',drag:'#f59e0b',kinetic:'#8be9fd',potential:'#bf8bff',loss:'#ffad64',total:'#e4eefc'});
export const AXIS_COLORS=Object.freeze({x:'#ff7783',y:'#68ddea',z:'#ffd166'});
export const CHART=Object.freeze({axis:'#91a7be',grid:'#ffffff15',cursor:'#efaa46',width:2.2,secondaryDash:'6 4'});
export function stepSize(raw){const k=10**Math.floor(Math.log10(Math.max(raw,1e-12)));return [1,2,5,10].find(n=>n*k>=raw)*k}
export function seriesStyle(category,graph,key){
 const {cyan,pink,gold,mint,purple}=palette;
 let color;
 if(category==='ballistics'){
  color=({Fg:BALL_COLORS.gravity,Fd:BALL_COLORS.drag,Ek:BALL_COLORS.kinetic,Ep:BALL_COLORS.potential,loss:BALL_COLORS.loss,E:BALL_COLORS.total})[graph]??BALL_COLORS[key];
 }else if(category==='translational')color=({s:cyan,v:mint,a:gold})[graph];
 else if(category==='rotational')color=({phi:gold,omega:purple,eps:purple,R:purple})[graph];
 else if(category==='impulse')color=({p1:cyan,p2:pink,p:mint,d:purple,delta:cyan,delta2:pink,K1:cyan,K2:pink,K:mint,loss:gold,initial:purple})[graph];
 else if(category==='inertia')color=graph==='phi'?(key===1?pink:cyan):purple;
 if(!color)throw Error('Missing graph style: '+category+'/'+graph);
 return {color,dash:key==='med'||key===1?CHART.secondaryDash:'',width:CHART.width};
}
