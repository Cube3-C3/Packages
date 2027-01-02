
function moveCollectionRow(field,e){
  const {editor}=field;
  const edge=editor.fractionAddress()?.edge;
  const current=resolvePlace(field)?.members[0]?.el?.closest('mtd.input-line');
  if(current){
    const step=e.key==='ArrowUp'?'previousElementSibling':'nextElementSibling';
    const line=current.parentElement[step]?.firstElementChild;
    if(line){
      const x=field.preferredX??resolvePlace(field).x;
      const target=measure(field).places.filter(p=>p.members.some(m=>m.el&&line.contains(m.el)))
        .sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x))[0];
      if(target){e.preventDefault();field.select(target.position,target.position,target);field.preferredX=x;return true;}
    }
  }
  if(field.formula.querySelector('[data-logic]')&&(!edge||['before','after'].includes(edge))&&!editor.spatial){
    const links=field.units.filter(u=>u.kind==='line-break').sort((a,b)=>a.start-b.start);
    const row=links.filter(m=>m.end<=field.head).length+(e.key==='ArrowUp'?-1:1);
    if(row>=0&&row<=links.length){
      const start=links[row-1]?.end??0,end=links[row]?.start??Infinity;
      const x=field.preferredX??resolvePlace(field).x;
      const places=measure(field).places.filter(p=>p.position>=start&&p.position<=end);
      const target=places.sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x))[0];
      if(target){
        e.preventDefault();field.select(target.position,target.position,target);field.preferredX=x;return true;
      }
    }
  }
  return false;
}
