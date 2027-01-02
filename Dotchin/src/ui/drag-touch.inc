  viewport.addEventListener('pointermove',e=>{
    const edge=!drag&&!field.column&&!e.buttons&&near(e);dot.hidden=!edge;
    if(edge){const r=rect(field.content);dot.style.left=edge.x-r.left+'px';dot.style.top=edge.y-r.top+'px';}
  });
  viewport.addEventListener('pointerleave',()=>dot.hidden=true);
  const stopTouch=()=>{clearTimeout(touch?.timer);touch=null;};
  for(const name of ['pointerup','pointercancel','lostpointercapture'])viewport.addEventListener(name,stopTouch);
  viewport.addEventListener('pointermove',e=>{if(touch&&Math.hypot(e.clientX-touch.x,e.clientY-touch.y)>7)stopTouch();});
  viewport.addEventListener('pointerdown',e=>{
    dot.hidden=true;stopTouch();
    if(e.pointerType!=='touch'||!field.openColumn||field.column||field.composing)return;
    const v=field.editor.view(),m=pick(e,v);
    if(!m||m.role!=='operator'||!dotchinColumn.plan(v,m.id))return;
    const u=field.units.find(u=>u.start===m.start);
    const ink=field.enclosureInk?.find(o=>o.anchor===u?.dom&&o.svg.dataset.enclosurePart==='fraction-bar');
    if(!u)return;
    const r=rect(ink?.svg||u.dom);
    if(e.clientX<r.left-3||e.clientX>r.right+3||e.clientY<r.top-4||e.clientY>r.bottom+4)return;
    e.preventDefault();e.stopImmediatePropagation();
    viewport.setPointerCapture(e.pointerId);
    touch={x:e.clientX,y:e.clientY,timer:setTimeout(()=>{
      stopTouch();if(field.editor.revision===v.revision){field.focus();field.openColumn(m.id);}
    },460)};
  },true);
