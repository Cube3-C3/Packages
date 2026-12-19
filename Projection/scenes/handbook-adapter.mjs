// Reviewed joins only. Form availability and ranking come from Projection.
const matrix={};
function bind(ids,sceneId,scenarios,graphs,forms='source',objects='',shape){
 for(const id of ids.split(' '))for(const phenomenon of scenarios.split(' ')){
  const graphIds=graphs.split(' ');
  (matrix[id]??=[]).push({sceneId,phenomenon,graphIds,graphId:graphIds[0],forms:forms.split(' '),objects,shape});
 }
}
const flight='vacuum_only medium_only compare',hits='elastic inelastic transfer',axes='x y z';
const displacement='source vector school_coordinate school_vector';
bind('P004','translational','straight','s',displacement);
bind('P002','translational','straight','a','source delta');
bind('P049','translational','straight','v','source vector');
bind('P001','translational','circle','s v');
bind('P051','translational','circle','a','source vector');
bind('P052','translational','circle','v T','source cross');
bind('P102','translational','circle','T');
bind('P004','ballistics','vacuum_only compare','y',displacement,'1');
bind('P049','ballistics','vacuum_only compare','vy','source vector','1');
bind('P056','ballistics',flight,'Fg','source vector');
bind('P007','ballistics',flight,'Ek balance','source dot');
bind('P062','ballistics',flight,'Ep balance');
bind('P064','ballistics','vacuum_only compare','E balance','source gravity','1');
bind('P117','rotational',axes,'phi omega');
bind('P118','rotational',axes,'omega eps');
bind('P119','rotational',axes,'eps R');
bind('P051','rotational',axes,'eps R','angular');
bind('P052','rotational',axes,'omega R','angular');
bind('P053','impulse',hits,'p1 p2 momenta','source vector');
bind('P055','impulse',hits,'p momenta','source vector','Σ');
bind('P054','impulse',hits,'delta delta2','impulse');
bind('P007','impulse',hits,'K1 K2 balance','source dot');
bind('P011','inertia','compare single','eps','source cross');
bind('P120','inertia','compare single','eps omega');
bind('P121','inertia','compare','eps','source','1');
bind('P122','inertia','compare','eps','source','2');
bind('P121','inertia','single','eps','source','1','cylinder');
bind('P122','inertia','single','eps','source','1','ring');
export const bindings=Object.freeze(matrix);
export function selectScenes({source,id,visible,formId,unitSystem}){
 if(source!=='formulas'||visible!==true||!formId||unitSystem!=='SI'||!Object.hasOwn(bindings,id))return [];
 return bindings[id].filter(b=>b.forms.includes(formId)).map(b=>({...b,graphIds:[...b.graphIds],lockScenario:true,compact:true,lawId:id,formId}));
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
