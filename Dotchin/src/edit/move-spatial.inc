  moveSpatial(direction, repeat = false) {
    if (direction !== 'up' && direction !== 'down') return this.view();
    const address=this.fractionAddress(), state=this.spatial;
    this.fractionCursor=null;
    // Once a fraction has its complete structural route, its two lanes
    // are containers, not substitutes for the tracks of their components.
    const div=this.divisionProfile(), parent=div.read(state);
    const complete=new Set(this.fractionRoute().points.map(q=>q.operator));
    const at=this.caret;
    let lane=address?.role==='numerator'?'upper':address?.role==='denominator'?'lower':parent&&state.lane!=='center'?state.lane:null;
    let owner=address&&lane?div.rows.find(r=>r.id===address.operator):parent;
    if(!state&&!address){
      // A click between source glyphs may have no dedicated fraction edge.
      const containing=div.rows.flatMap(row=>['upper','lower'].filter(l=>complete.has(row.id)&&row[l].start<at&&at<=row[l].end).map(l=>({row,l})))
        .sort((a,b)=>(a.row[a.l].end-a.row[a.l].start)-(b.row[b.l].end-b.row[b.l].start))[0];
      if(containing){owner=containing.row;lane=containing.l;}
    }
    if(owner&&lane&&complete.has(owner.id)){
      const slot=owner[lane], profile=this.spatialProfile();
      const within=r=>r.start>=slot.start&&r.end<=slot.end;
      const global=profile.near(at);
      const local=global&&within(global.row)?global:profile.near(at,slot);
      const nested=div.near(direction,at,slot);
      const rollback=parent&&direction!==(lane==='upper'?'up':'down')&&slot.bounded&&slot.open===state.unfold&&
        !this.projection().map.find(m=>m.id===slot.open)?.autoGroup?.mandatory;
      if(local&&at>local.row.start&&!rollback&&!(nested&&nested.row.id!==owner.id&&nested.row.operator.end===at)){
        const key=local.row.key;
        const next=profile.move({key,lane:local.lane,trail:[]},direction);
        if(next&&(next.lane!==local.lane||next.key!==key))
          return this.setSpatialAddress(profile,next,direction);
      }
    }
    const radicalProfile=this.spatialProfile(),radical=radicalProfile.read(this.spatial);
    if(direction==='up'&&!this.spatial&&!this.fractionAddress()){
      const before=radicalProfile.rows.filter(r=>r.kind==='function'&&(r.list||r.legacyRadical)&&r.start===this.caret).sort((a,b)=>b.depth-a.depth)[0];
      if(before)return this.setSpatialAddress(radicalProfile,{key:before.key,lane:'upper',trail:[{key:before.key,functionReturn:true,outside:'before'}],rootBefore:true},direction);
      const after=radicalProfile.rows.filter(r=>r.kind==='function'&&r.list&&r.lanes.upper.role==='exponent'&&this.projection().map.some(m=>m.owner===r.list&&m.role==='close'&&m.end===this.caret)).sort((a,b)=>b.depth-a.depth)[0];
      if(after)return this.setSpatialAddress(radicalProfile,{key:after.key,lane:'upper',trail:[{key:after.key,functionReturn:true,outside:'after'}]},direction);
    }
    const back=this.spatial?.trail?.at(-1);
    if(direction==='down'&&radical?.lane==='upper'&&(this.spatial?.rootBefore||back?.functionReturn&&back.outside&&back.key===radical.row.key)){
      const at=this.spatial?.rootBefore||back?.outside==='before'?radical.row.start:this.projection().map.find(m=>m.owner===radical.row.list&&m.role==='close')?.end;
      this.spatial=null;this.fractionCursor=null;return this.focus(at??radical.row.end);
    }
    if (direction === 'down' && !this.spatial?.division) {
      const profile = this.spatialProfile(), active = profile.read(this.spatial) || profile.near(this.caret);
      if (active?.lane === 'upper' && active.row.symbol === 'log' && active.row.lanes.upper.present && !back?.functionReturn)
        return this.setSpatialAddress(profile, {key:active.row.key,lane:'lower',trail:[]}, direction);
    }
    const fraction = this.moveDivision(direction, repeat);
    if (fraction) return fraction;
    const profile = this.spatialProfile(), next = profile.move(this.spatial, direction);
    if (!next || next === this.spatial) return this.view();
    return this.setSpatialAddress(profile,next,direction);
  }
