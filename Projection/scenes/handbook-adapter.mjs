import {data} from './scene-data.mjs';
// Reviewed joins only. Form availability and ranking come from Projection.
const matrix={};
function bind(ids,sceneId,scenarios,graphs,forms='source',objects='',shape){
 for(const id of ids.split(' '))for(const phenomenon of scenarios.split(' ')){
  const graphIds=graphs.split(' ');
  (matrix[id]??=[]).push({sceneId,phenomenon,graphIds,graphId:graphIds[0],forms:forms.split(' '),objects,shape});
 }
}
for(const entry of data.bindings)bind(...entry);
export const bindings=Object.freeze(matrix);
export function selectScenes({source,id,visible,formId,unitSystem,registry=bindings}){
 if(source!=='formulas'||visible!==true||!formId||unitSystem!=='SI'||!Object.hasOwn(registry,id))return [];
 return registry[id].filter(b=>b.forms.includes(formId)).map(b=>({...b,graphIds:[...b.graphIds],lockScenario:true,compact:true,lawId:id,formId}));
}
export async function attachHandbookScene(container,context){
 const configs=selectScenes(context);if(!configs.length)return false;
 const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent=context.lang==='en'?'Interactive scene (SI example)':'Интерактивная сцена (пример в СИ)';details.append(summary);container.append(details);
 let epoch=0;
 details.addEventListener('toggle',async()=>{
  const ticket=++epoch;
  if(!details.open){while(details.children.length>1)details.lastChild.remove();return}
  if(details.children.length>1)return;
  try{
   const {createPlayer}=await import('./player.mjs');
   const {categories}=await import('./model.mjs');
   if(ticket!==epoch||!details.open||!details.isConnected)return;
   const mount=config=>{
    details.querySelector('projection-scene-player')?.remove();
    const player=createPlayer(config);
    player.setAttribute('compact','');
    details.append(player);
   };
   if(configs.length>1){
    const select=document.createElement('select');
    select.setAttribute('aria-label',context.lang==='en'?'Study scenario':'Сценарий этюда');
    select.style.maxWidth='100%';
    configs.forEach((config,i)=>{
     const category=categories.find(c=>c.id===config.sceneId);
     const scenario=category.phenomena.find(p=>p.id===config.phenomenon);
     select.add(new Option(category.label+' · '+scenario.label,String(i)));
    });
    select.onchange=()=>mount(configs[select.selectedIndex]);
    details.append(select);
   }
   mount(configs[0]);
  }
  catch(e){if(ticket!==epoch||!details.isConnected)return;const p=document.createElement('p');p.textContent=context.lang==='en'?'Scene unavailable.':'Сцена недоступна.';details.append(p)}
 });
 return true;
}
