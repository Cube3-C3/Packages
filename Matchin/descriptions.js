'use strict';

// Fit the two sides independently. The focused card stays on the field's X.
// Where a readable card cannot fit, keep a narrow, selectable field tab.
function descriptionLayout(entries,focus,viewport){
  const gap=6,edge=6,ideal=264,minimum=152;
  const items=entries.slice().sort((a,b)=>a.x-b.x);
  const pivot=items.find(item=>item.field===focus)||items[Math.floor(items.length/2)];
  const span=viewport-2*edge,others=items.length-1;
  const tab=Math.min(34,Math.max(14,Math.floor((span-172)/Math.max(1,others))-gap));
  const width=Math.min(ideal,span-others*(tab+gap),
    2*Math.min(pivot.x-edge,viewport-edge-pivot.x));
  // Redistribute only the excess tabs when several fields share an edge.
  const space=tab+gap;
  const leftCount=Math.min(others,Math.max(0,Math.round((pivot.x-edge-width/2)/space)));
  const rightCount=Math.min(others,Math.max(0,Math.round((viewport-edge-pivot.x-width/2)/space)));
  const index=items.indexOf(pivot);
  const n=Math.max(others-rightCount,Math.min(index,leftCount));
  const neighbors=items.filter(item=>item!==pivot);
  const half=Math.min(width/2,pivot.x-edge-n*space,viewport-edge-pivot.x-(others-n)*space);
  const center=Math.max(edge+n*space+half,Math.min(pivot.x,viewport-edge-(others-n)*space-half));
  const result=[{field:pivot.field,left:center-half,width:2*half,compact:false}];
  function side(group,direction,room){
    if(!group.length)return;
    const full=Math.min(group.length,Math.floor((room-group.length*space)/(minimum-tab)));
    const size=Math.min(ideal,(room-(group.length-full)*space)/Math.max(1,full)-gap);
    let cursor=half;
    group.forEach(({field,x},i)=>{
      const compact=i>=full,w=compact?tab:size;
      const reserve=Math.max(0,full-i-1)*(size+gap)+(group.length-Math.max(full,i+1))*space;
      // Leave gaps between distant fields. Clamp only colliding neighbors.
      const offset=Math.max(cursor+gap,Math.min(direction*(x-center)-w/2,room+half-reserve-w));
      result.push({field,left:direction===1?center+offset:center-offset-w,width:w,compact});
      cursor=offset+w;
    });
  }
  side(neighbors.slice(0,n).reverse(),-1,center-edge-half);
  side(neighbors.slice(n),1,viewport-edge-center-half);
  return result.sort((a,b)=>a.left-b.left);
}

function installDescriptionLayout(section){
  let previous=[],signature='',lastWidth=0;
  return (fields,focus)=>{
    const entries=fields.filter(f=>f.restrictionsPanel?.isConnected).map(field=>({
      field,x:field.x+field.root.offsetWidth/2
    }));
    const key=[window.innerWidth,focus?.id,...entries.map(({field,x})=>field.id+'@'+x)].join('/');
    if(signature===key&&entries.every(({field})=>previous.includes(field.restrictionsPanel)))return;
    signature=key;
    if(!entries.length){previous=[];return;}
    const layout=descriptionLayout(entries,focus,section.clientWidth);
    const panels=layout.map(({field})=>field.restrictionsPanel);
    const sameOrder=lastWidth===section.clientWidth&&panels.every((p,i)=>previous[i]===p)&&previous.length===panels.length;
    const animate=previous.length&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
    for(const {field,left,width,compact} of layout){
      const panel=field.restrictionsPanel;
      const target={left:left+'px',width:width+'px'};
      if(panel.style.left===target.left&&panel.style.width===target.width&&
         panel.classList.contains('compact')===compact)continue;
      const before={left:getComputedStyle(panel).left,width:getComputedStyle(panel).width};
      panel.motion?.cancel();
      if(compact&&!panel.classList.contains('compact'))field.closeContext?.();
      panel.classList.toggle('compact',compact);
      Object.assign(panel.style,target);
      field.placeContext?.();
      if(animate){
        // A swap cannot slide through another card. Fade the new order in place.
        panel.motion=panel.animate(sameOrder?[before,target]:
          [{opacity:0},{opacity:1}],{duration:180,easing:'ease-out'});
      }
    }
    previous=panels;lastWidth=section.clientWidth;
  };
}
