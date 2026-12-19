import {ballModel,ballKeys,ballSample,motion,spin,impact,scenario,rotor} from './model.mjs';
import {seriesStyle} from './visual-style.mjs';
// Graphs identify visual observables, not formulas or curriculum records.
const catalog={
 ballistics:[['x','x','м','Координата','path'],['y','y','м','Высота','measure'],['s','s','м','Путь','path'],['v','v','м/с','Скорость','path'],['vy','vᵧ','м/с','Вертикальная скорость','path'],['Fg','Fₜ','Н','Сила тяжести','forces'],['Fd','Fс','Н','Сопротивление','forces'],['Ek','Eₖ','Дж','Кинетическая энергия','energy'],['Ep','Eₚ','Дж','Потенциальная энергия','energy'],['loss','Eᵣ','Дж','Передано среде','energy'],['E','E','Дж','Механическая энергия','energy']],
 translational:[['s','s','м','Путь','path'],['v','v','м/с','Скорость','speed'],['a','a','м/с²','Модуль ускорения','acceleration']],
 rotational:[['phi','φ','рад','Угол','rotation'],['omega','ω','рад/с','Угловая скорость','speed'],['eps','ε','рад/с²','Угловое ускорение','acceleration'],['R','R','ед.','Радиус','radius']],
 inertia:[['phi','φ','рад','Угол','rotation'],['omega','ω','рад/с','Угловая скорость','rotation'],['eps','ε','рад/с²','Угловое ускорение','torque']],
 impulse:[['p1','p₁','Н·с','Импульс первого тела','impulse'],['p2','p₂','Н·с','Импульс второго тела','impulse'],['d','d','м','Расстояние','distance'],['delta','Δp₁','Н·с','Изменение импульса','change']]
};
export function graphOptions(s){return catalog[s.category].map(([id,symbol,unit,name,mode])=>({id,symbol,unit,name,mode}))}
export function graphSeries(s,id){
 const g=graphOptions(s).find(x=>x.id===id);if(!g)throw Error('Unknown graph: '+id);
 const make=(key,label,value,extra={})=>({key,label,...seriesStyle(s.category,g.id,key),value,...extra});
 if(s.category==='ballistics'){
  const model=ballModel(s.categories[0]);
  return ballKeys(s).map(key=>make(key,key==='vac'?'Вакуум':'Среда',t=>{const cur=ballSample(s,key,t);return cur.landed?null:cur[id]}, {end:model[key].end}));
 }
 const compare=s.category==='inertia'&&scenario(s)==='compare';
 return (compare?[0,1]:[0]).map(i=>make(i,compare?(i?'Кольцо':'Цилиндр'):g.symbol,t=>{
  if(s.category==='impulse'){const q=impact(s,t);return id==='delta'?(t>=2?q.change[0]:0):q[id]}
  if(s.category==='translational')return motion(s,t)[id];
  if(id==='R')return rotor(s,0,scenario(s),s.shape,1.63).R;
  return spin(s,t,i)[id];
 },{step:s.category==='impulse'&&id!=='d',breaks:s.category==='impulse'&&id!=='d'?[2]:[]}));
}
