// Layout and hit testing use the final geometry, even during interrupted edits.
const destinations=new WeakMap();
function rect(n){
  const goal=destinations.get(n);
  if(!goal)return n.getBoundingClientRect();
  const base=goal.content.getBoundingClientRect();
  return box(base.left+goal.x,base.top+goal.y,goal.w,goal.h);
}
