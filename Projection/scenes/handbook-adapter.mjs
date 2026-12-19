// The handbook owns eligibility, selected form, navigation, canonical text and ranking.
// Only reviewed links from existing law IDs to local illustrative scenes.
export const bindings=Object.freeze({
 P004:[{sceneId:'translational',phenomenon:'straight',graphId:'s',graphIds:['s']}],
 P049:[{sceneId:'translational',phenomenon:'straight',graphId:'v',graphIds:['v']}],
 P051:[{sceneId:'translational',phenomenon:'circle',graphId:'a',graphIds:['a']}],
 P052:[{sceneId:'translational',phenomenon:'circle',graphId:'v',graphIds:['v']}],
 P053:[{sceneId:'impulse',phenomenon:'elastic',graphId:'p1',graphIds:['p1','p2']}],
 P055:[{sceneId:'impulse',phenomenon:'elastic',graphId:'p1',graphIds:['p1','p2']}],
 P056:[{sceneId:'ballistics',phenomenon:'vacuum_only',graphId:'Fg',graphIds:['Fg']}],
 P007:[{sceneId:'ballistics',phenomenon:'vacuum_only',graphId:'Ek',graphIds:['Ek']}],
 P062:[{sceneId:'ballistics',phenomenon:'vacuum_only',graphId:'Ep',graphIds:['Ep']}],
 P064:[{sceneId:'ballistics',phenomenon:'vacuum_only',graphId:'E',graphIds:['E']}]
});
const reviewedForms={P004:['school_coordinate','school_vector'],P049:['vector'],P051:['vector'],P052:['cross'],P053:['vector'],P055:['vector'],P056:['vector'],P007:['dot'],P062:['gravity'],P064:['gravity']};
export function selectScenes({source,id,visible,formId,unitSystem}){
 if(source!=='formulas'||visible!==true||!formId||unitSystem!=='SI'||!Object.hasOwn(bindings,id))return [];
 if(formId!=='source'&&!reviewedForms[id]?.includes(formId))return [];
 return bindings[id].map(b=>({...b,graphIds:[...b.graphIds],lockScenario:true,compact:true,lawId:id,formId}));
}
export async function attachHandbookScene(container,context){
 const config=selectScenes(context)[0];if(!config)return false;
 const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent=context.lang==='en'?'Interactive scene (SI example)':'Интерактивная сцена (пример в СИ)';details.append(summary);container.append(details);
 let epoch=0;
 details.addEventListener('toggle',async()=>{
  const ticket=++epoch;
  if(!details.open){while(details.children.length>1)details.lastChild.remove();return}
  if(details.children.length>1)return;
  try{const {createPlayer}=await import('./player.mjs');if(ticket!==epoch||!details.open||!details.isConnected)return;const player=createPlayer(config);player.setAttribute('compact','');details.append(player)}
  catch(e){if(ticket!==epoch||!details.isConnected)return;const p=document.createElement('p');p.textContent=context.lang==='en'?'Scene unavailable.':'Сцена недоступна.';details.append(p)}
 });
 return true;
}
