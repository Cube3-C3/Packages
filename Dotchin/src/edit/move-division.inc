  moveDivision(direction, repeat) {
    const p = this.projection(), profile = this.divisionProfile(p), state = this.spatial;
    if (!profile.rows.length) return null;
    const row = profile.read(state);
    if (row) {
      const slot = row[state.lane];
      const nestedAfterSign = slot && profile.near(direction,this.caret,slot);
      if (nestedAfterSign && nestedAfterSign.row.id !== row.id && nestedAfterSign.row.operator.end === this.caret) {
        return this.activateDivision(p,nestedAfterSign,repeat,state);
      }
      if (state.lane === 'center') {
        if (repeat) return this.view();
        if (state.parent) {
          const parent = profile.read(state.parent);
          if (parent) return this.setDivision(parent,state.parent.lane,state.parent.parent,state.parent.unfold,state.parent.closeAfter);
          this.spatial = state.parent;
          return this.view();
        }
        return this.setDivision(row,direction === 'up' ? 'upper' : 'lower');
      }
      const outward = direction === (state.lane === 'upper' ? 'up' : 'down');
      if (!outward) {
        if (slot.bounded && slot.open === state.unfold && !p.map.find(m=>m.id===slot.open)?.autoGroup?.mandatory) return this.unfoldDivision(p,row,slot);
        return this.setDivision(row,'center',state.parent);
      }
      const nested = profile.near(direction,slot.at,slot) || (direction === 'up' ? profile.near(direction,slot.start,slot) : null);
      if (nested && nested.row.id !== row.id) return this.activateDivision(p,nested,repeat,state);
      return this.view();
    }
    let near = profile.near(direction,this.caret);
    if (direction === 'down' && !near?.forced) {
      const spatial = this.spatialProfile(p);
      // When extending to a term within an exponent or argument, that term's
      // lower lane has priority over the surrounding component's lanes.
      const active = spatial.read(state) || spatial.near(this.caret,near?.endpoint);
      if (active?.lane === 'lower') {
        const slot = active.row.lanes.lower;
        if (!state && near && this.caret > slot.end)
          return this.setSpatialAddress(spatial,{key:active.row.key,lane:'lower',trail:[]},direction);
        // The base or index moved the caret into the component. Use its main
        // right edge to recover the intended end of the denominator.
        near = profile.near(direction,active.row.end) || near;
      } else if (active?.row.lanes.lower) {
        if (!state && near?.endpoint)
          return this.setSpatialAddress(spatial,{key:active.row.key,lane:'lower',trail:[]},direction);
        return null;
      } else if (state && !state.division) return null;
    } else if (state && !state.division && direction === 'up' && this.caret !== near?.row.operator.end) return null;
    if (!near) return null;
    const parent = state?.division ? null : state;
    return this.activateDivision(p,near,repeat && state?.lane !== 'lower',parent);
  }
  activateDivision(p,target,repeat,parent) {
    if (!repeat && target.lane === 'upper' && target.from !== target.row.upper.outerStart && target.from < target.row.operator.start)
      return this.expandNumerator(p,target.row,target.from,parent);
    if (!repeat && target.lane === 'lower' && target.endpoint && target.endpoint.end !== target.row.lower.outerEnd)
      return this.expandDenominator(p,target.row,target.endpoint.end,parent);
    return this.setDivision(target.row,target.lane,parent);
  }
