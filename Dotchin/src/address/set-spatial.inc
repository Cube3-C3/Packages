  setSpatialAddress(profile,next,direction) {
    const {at,...state}=next;
    // A multi-argument function has a central contact for the argument at
    // the retained source position, not necessarily its final argument.
    if(Number.isInteger(at)&&next.lane==='center'){
      profile=new SpatialAddresses({...this.projection(),tree:this.tree,caret:at},this.registry);
    }
    const target = profile.read(next);
    if (!target) return this.view();
    const slot=target.row.lanes[target.lane];
    this.spatial = state;
    this.caret = this.selectionEnd = Number.isInteger(at)&&at>=slot.start&&at<=slot.end?at:slot.at;
    this.focusHint = null;
    this.lastAddress = this.addressAt(this.caret);
    this.log({type:'SPATIAL', direction, lane:target.lane, anchor:target.row.anchor, position:this.caret});
    return this.view();
  }
