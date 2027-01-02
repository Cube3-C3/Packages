

  indexTarget(profile,position) {
    return profile.rows.filter(r=>r.kind==='variable'&&r.lanes.lower&&!r.lanes.lower.node&&r.lanes.center.at===position)
      .sort((a,b)=>b.depth-a.depth)[0];
  }
  spatialProfile(p = this.projection()) {
    return new SpatialAddresses({...p,tree:this.tree,caret:this.caret}, this.registry);
  }
  spatialAddress(p = this.projection()) {
    if (!this.spatial) return null;
    if (this.spatial.division) return this.divisionAddress(p);
    const active = this.spatialProfile(p).read(this.spatial);
    if (!active) return null;
    const {row, lane} = active, slot = row.lanes[lane];
    const nextDown = lane === 'lower' && this.divisionProfile(p).near('down',row.end) ? 'denominator' : null;
    return {...slot, lane, nextDown, owner:row.owner, anchor:row.anchor, component:row.symbol || row.kind,
      available:Object.keys(row.lanes), roles:Object.fromEntries(Object.entries(row.lanes).map(([name,value]) => [name,value.role])), level:row.depth,
      componentNode:row.power||row.owner, componentEnd:row.end, nameEnd:row.nameEnd, list:row.list};
  }
