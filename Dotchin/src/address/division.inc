  divisionAddress(p = this.projection()) {
    const state = this.spatial, row = this.divisionProfile(p).read(state);
    if (!row) return null;
    const outerEnd=this.divisionExit(row,p);
    const center = {role:'outside-division',start:outerEnd,end:outerEnd,at:outerEnd,present:true};
    const slot = state.lane === 'center' ? center : row[state.lane];
    const partial = state.lane === 'upper' ? slot.outerStart > row.leftStart : state.lane === 'lower' && slot.outerEnd < row.fullLowerEnd;
    return {...slot,lane:state.lane,owner:row.owner,anchor:row.id,division:row.id,component:'division',
      available:['upper','center','lower'],roles:{upper:'numerator',center:'outside-division',lower:'denominator'},
      partial,canUnfold:!!(slot.bounded && state.unfold === slot.open),componentNode:row.owner,componentEnd:outerEnd,operator:row.id};
  }
  divisionExit(row,p) {
    const shell=p.map.find(m=>m.autoGroup?.kind==='fraction-shell'&&m.autoGroup.operator===row.id&&m.autoGroup.side==='right');
    return shell ? this.mixedCaretPosition(shell.end,this.mixedGhosts(p)) : row.fullLowerEnd;
  }
  setDivision(row, lane, parent = null, unfold = null, closeAfter = null) {
    this.spatial = {division:row.id,lane,parent,unfold,closeAfter};
    this.caret = this.selectionEnd = lane === 'center' ? this.divisionExit(row,this.projection()) : row[lane].at;
    this.focusHint = null;
    this.lastAddress = this.addressAt(this.caret);
    this.log({type:'SPATIAL',lane,anchor:row.id,position:this.caret});
    return this.view();
  }
