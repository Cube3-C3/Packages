  function near(e){
    for(const {svg,anchor} of field.enclosureInk||[]){
      const part=svg.dataset.enclosurePart;
      if(part!=='fraction-bar'&&part!=='root-bar')continue;
      const r=rect(svg),y=r.top+r.height/2;
      for(const side of part==='root-bar'?['right']:['left','right']){
        const x=r[side];
        if(Math.hypot(e.clientX-x,e.clientY-y)>Math.min(9,r.width*.37))continue;
        const u=field.units.find(u=>u.dom===anchor&&(part==='root-bar'?u.rootRange:u.kind==='fraction'));
        if(u)return {x,y,u,side,part};
      }
    }
  }
