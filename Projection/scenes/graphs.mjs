import {ballModel,ballKeys,ballSample,motion,spin,impact,scenario} from './model.mjs';
import {seriesStyle} from './visual-style.mjs';

const angular=[
 ['phi','φ','рад','Угол поворота','rotation'],
 ['omega','ω','рад/с','Угловая скорость','speed'],
 ['eps','ε','рад/с²','Угловое ускорение','acceleration']
];
const catalog={
 ballistics:[
  ['y','h','м','Высота','measure'],['vy','vᵧ','м/с','Вертикальная скорость','path'],
  ['Ek','Eₖ','Дж','Кинетическая энергия','energy'],['Ep','Eₚ','Дж','Потенциальная энергия','energy'],
  ['E','E','Дж','Механическая энергия','energy'],['loss','Eᵣ','Дж','Передано среде','energy'],
  ['balance','Энергии','Дж','Энергетический баланс','energy',['Ek','Ep','E','loss']]
 ],
 translational:[['s','s','м','Путь','path'],['v','v','м/с','Модуль скорости','speed'],['a','a','м/с²','Модуль ускорения','acceleration']],
 rotational:angular,
 inertia:angular.map(([id,symbol,unit,name])=>[id,symbol,unit,name,id==='eps'?'torque':'rotation']),
 impulse:[
  ['p1','p₁','Н·с','Импульс тела 1','impulse'],['p2','p₂','Н·с','Импульс тела 2','impulse'],
  ['p','pΣ','Н·с','Импульс системы','impulse'],['momenta','p₁, p₂, pΣ','Н·с','Импульсы','impulse',['p1','p2','p']],
  ['delta','Δp₁','Н·с','Изменение импульса тела 1','change'],['delta2','Δp₂','Н·с','Изменение импульса тела 2','change'],
  ['K1','K₁','Дж','Кинетическая энергия тела 1','energy'],['K2','K₂','Дж','Кинетическая энергия тела 2','energy'],
  ['K','KΣ','Дж','Кинетическая энергия системы','energy'],['loss','ΔU','Дж','Во внутреннюю энергию','energy'],
  ['balance','Энергии','Дж','Энергетический баланс','energy',['K1','K2','K','loss','initial']]
 ]
};
export function graphOptions(s){
 return catalog[s.category].map(([id,symbol,unit,name,mode,columns])=>({id,symbol,unit,name,mode,columns}));
}
export function contextOptions(s){
 const extras={ballistics:['Fg','Сила тяжести','forces'],rotational:['R','Радиус','radius'],
  impulse:['d','Расстояние','distance'],translational:scenario(s)==='circle'&&['T','Период','period']};
 const item=extras[s.category];
 return item?[{id:item[0],symbol:item[0],name:item[1],mode:item[2],static:true}]:[];
}
export function graphSeries(s,id){
 const options=graphOptions(s),g=options.find(x=>x.id===id);
 if(!g)throw Error('Unknown graph: '+id);
 const columns=g.columns||[id];
 const series=columns.flatMap(column=>{
  const symbol=options.find(x=>x.id===column)?.symbol||'KΣ+ΔU';
  if(s.category==='ballistics'){
   const model=ballModel(s.categories[0]);
   return ballKeys(s).map(key=>{
    const object=key==='vac'?1:2;
    return {key:column+':'+key,object,column,label:symbol+(object===1?'₁':'₂'),
     ...seriesStyle(s.category,column,key),end:model[key].end,
     value:t=>{const q=ballSample(s,key,t);return q.landed?null:q[column]}};
   });
  }
  if(s.category==='impulse'){
   const object=column.endsWith('2')?2:['p1','K1','delta'].includes(column)?1:null;
   return [{key:column,column,object,label:symbol,...seriesStyle(s.category,column,object===2?1:0),
    value:t=>impact(s,t)[column],step:true,breaks:[2]}];
  }
  const inertia=s.category==='inertia',compare=inertia&&scenario(s)==='compare';
  return (compare?[0,1]:[0]).map(i=>({key:i,column,object:inertia?i+1:null,
   label:symbol+(inertia?(i?'₂':'₁'):''),...seriesStyle(s.category,column,i),
   value:t=>s.category==='translational'?motion(s,t)[column]:spin(s,t,i)[column]}));
 });
 const patterns=['','7 4','2 3','9 3 2 3','12 5','4 3','10 3 3 3','1 4'];
 if(series.length>1)series.forEach((v,i)=>v.dash=patterns[i]);
 return series;
}
