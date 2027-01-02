  // The press records one immutable coordinate system. Translate the
  // *field*, not the semantic target, during a trial. Hit testing still
  // addresses the original expression even when the visible field moves.
  const authored=m=>!m.autoGroup?.mandatory;
  const authoredOffset=(v,pos)=>v.map.filter(m=>authored(m)&&m.end<=pos).reduce((n,m)=>n+m.char.length,0);
  function rangeBox(f,start,end){
    const units=f.units.filter(u=>u.start>=start&&u.end<=end&&!u.zoneSlot&&u.kind!=='hole');
    const boxes=units.flatMap(u=>{
      const ink=(f.enclosureInk||[]).filter(o=>o.anchor===u.dom).map(o=>rect(o.svg));
      if(ink.length)return ink;
      const r=unitGeometry(u)?.rect;return r?[r]:[];
    }).filter(r=>r.width>0&&r.height>0);
    if(!boxes.length)return null;
    const left=Math.min(...boxes.map(r=>r.left)),top=Math.min(...boxes.map(r=>r.top));
    return box(left,top,Math.max(...boxes.map(r=>r.right))-left,Math.max(...boxes.map(r=>r.bottom))-top);
  }
  function authoredRange(v,start,end){
    let offset=0,first=null,last=null;
    for(const m of v.map)if(authored(m)){
      const next=offset+m.char.length;
      if(next>start&&offset<end){first??=m.start;last=m.end;}
      offset=next;
    }
    return first===null?null:[first,last];
  }
  function screenFrame(f){
    const origin=rect(content);
    return new Map([...frame(f)].map(([id,p])=>[id,{...p,x:p.x+origin.left,y:p.y+origin.top}]));
  }
  function localFrame(before){
    const origin=rect(content);
    return new Map([...before].map(([id,p])=>[id,{...p,x:p.x-origin.left,y:p.y-origin.top}]));
  }
