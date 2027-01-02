
function installObjectDrag(field,viewport){
  let drag,operatorPress,lastFenceTap,touch;
  const dot=el('span','scope-dot');dot.hidden=true;field.content.append(dot);
