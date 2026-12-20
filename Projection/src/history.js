// Keep frame identity independent of rendering and browser history events.
function createPostHistory(session){
 const entries=new Map();
 let serial=0;
 return {
  create(parent,row,context,form,rootOrigin,origin,node){
   const frame={
    id:session+'-'+(++serial),key:row.key,row,context,form,node,
    parent:parent?.id||null,depth:(parent?.depth||0)+1,
    rootOrigin,entryOrigin:parent?.entryOrigin||origin,scroll:0
   };
   entries.set(frame.id,frame);
   return frame;
  },
  get:id=>entries.get(id),
  has:id=>entries.has(id),
  values:()=>entries.values(),
  // Older browser entries must never resolve to a newly created post.
  clear:()=>entries.clear()
 };
}
let opened=null,afterClose=null,feedOrigin=null,feedFocus=null,feedY=0;
const frames=createPostHistory('projection-'+Date.now());
