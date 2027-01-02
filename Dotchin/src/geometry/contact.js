
// Position the incoming preview contact at the cursor. The source layout
// is untouched; the two coordinates can differ in both axes.
function objectContactDelta(old,target,e,edge){
  const limit=(v,min,max)=>Math.min(max,Math.max(min,v));
  const rx=edge==='left'?0:edge==='right'?1:limit((e.clientX-old.left)/old.width,0,1);
  const ry=limit((e.clientY-old.top)/old.height,0,1);
  const wanted=edge?{x:e.clientX,y:e.clientY}:{x:limit(e.clientX,old.left,old.right),y:limit(e.clientY,old.top,old.bottom)};
  return {x:wanted.x-(target.left+rx*target.width),y:wanted.y-(target.top+ry*target.height)};
}
function objectDragPoint(e,origin,current){
  return {clientX:e.clientX+current.left-origin.left,clientY:e.clientY+current.top-origin.top};
}
