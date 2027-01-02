  const pick=(e,v)=>{
    const x=e.clientX,y=e.clientY;
    // The end of the radical resizes its scope. The hook acts on the radical.
    for(const {svg,anchor} of field.enclosureInk||[]){
      const part=svg.dataset.enclosurePart;
      if(part!=='root-bar'&&part!=='fraction-bar')continue;
      const r=rect(svg);
      if(x<r.left-2||x>r.right+4||y<r.top-3||y>r.bottom+3)continue;
      const u=field.units.find(u=>u.dom===anchor&&(part==='root-bar'?u.rootRange:u.kind==='fraction'));
      const m=u&&v.map.find(m=>m.start===u.start);
      if(m)return part==='root-bar'?{...m,rootEnd:x>=r.right-9}:m;
    }
    for(const u of field.units)if(u.kind==='prefix'&&u.rootRange){
      const r=rect(u.dom);
      if(x>=r.left-3&&x<=r.right+4&&y>=r.top-5&&y<=r.bottom&&
         (y<=r.top+5||x<rect(u.body).left))return v.map.find(m=>m.start===u.start);
    }
    // Fractions and exponents fold one authored pair into the slot.
    // Its two edge contacts remain addressable even though the MathML
    // fence itself has zero height. Do not expose generated shells.
    for(const slot of field.units){
      if(!slot.zoneSlot||!slot.dom.hasAttribute('data-fence'))continue;
      const t=v.map.find(t=>t.start===slot.start);
      if(!t||t.autoGroup||!['(',')'].includes(t.char)||!t.owner?.startsWith('expression:group:'))continue;
      const r=rect(slot.zoneSlot),edge=slot.zoneEdge==='open'?r.left:r.right;
      if(Math.abs(x-edge)<=3&&y>=r.top-1&&y<=r.bottom+1)
        return {...t,fenceContact:true,slotBottom:r.bottom};
    }
    const u=unitAt(field,x,y),m=u&&v.map.find(m=>m.start===u.start);
    if(m&&['open','close'].includes(m.role)&&!m.autoGroup?.mandatory){
      const unit=field.units.find(u=>u.start===m.start);
      const ink=field.enclosureInk?.find(o=>o.anchor===unit?.dom&&o.svg.dataset.enclosurePart==='fence')?.svg||unit?.dom;
      const r=ink&&rect(ink);
      return {...m,fenceContact:!!r&&x>=r.left-3&&x<=r.right+3&&y>=r.top-3&&y<=r.bottom+3};
    }
    return m;
  };
