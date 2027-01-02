  divisionMembers(p,start,end) {
    return p.entries.slice(this.tokenIndex(start,p.entries),this.tokenIndex(end,p.entries));
  }
  divisionFrame(row, role, content) {
    const group = {kind:role,operator:row.id};
    return pairedFrame('(',')',content,c => this.fresh(c,'AUTO',row.id),group);
  }
  replaceDivision(start,end,tokens,origin,row,caretAnchor,next) {
    return this.replace(start,end,tokens.map(t => t.char).join(''),origin,row.id,tokens,{caretAnchor,next});
  }
  expandNumerator(p,row,start,parent = null) {
    const end = row.operator.start, members = this.divisionMembers(p,start,end);
    if (!members.length || p.map.some(t => t.draft && t.start >= start && t.end <= end)) return this.view();
    const wrapped = this.divisionFrame(row,'numerator',members);
    const next = {division:row.id,lane:'upper',unfold:wrapped[0].id,parent};
    return this.replaceDivision(start,end,wrapped,'USER',row,members.at(-1).id,next);
  }
  expandDenominator(p,row,end,parent) {
    const start = row.operator.end, members = this.divisionMembers(p,start,end);
    if (!members.length || p.map.some(t => t.draft && t.start >= start && t.end <= end)) return this.view();
    const last = members.at(-1).id;
    const open = members.find(t => t.id === row.lower.open), close = members.find(t => t.id === row.lower.close);
    // Extending our own pair only moves its closing boundary. User-supplied
    // parentheses stay together inside the newly selected range.
    const reusable = open?.autoGroup?.kind === 'denominator' && close?.pairedWith === open.id;
    const closeAfter = reusable ? members[members.indexOf(close)-1]?.id : null;
    const wrapped = reusable ? [...members.filter(t => t.id !== close.id),close] : this.divisionFrame(row,'denominator',members);
    const next = {division:row.id,lane:'lower',parent,unfold:wrapped[0].id,closeAfter};
    return this.replaceDivision(start,end,wrapped,'USER',row,last,next);
  }
  unfoldDivision(p,row,slot) {
    const {parent,closeAfter} = this.spatial;
    let members = this.divisionMembers(p,slot.start,slot.end);
    if (closeAfter) {
      const previous = members.findIndex(t => t.id === closeAfter);
      if (previous < 0) return this.setDivision(row,'center',parent);
      const open = p.entries.find(t => t.id === slot.open), close = p.entries.find(t => t.id === slot.close);
      members = [open,...members.slice(0,previous+1),close,...members.slice(previous+1)];
    }
    const next = {division:row.id,lane:'center',parent:this.spatial.parent,unfold:null};
    const rightEdge = slot.role === 'numerator' ? p.map.findLast(t => t.end === row.fullLowerEnd)?.id : members.at(-1)?.id;
    return this.replaceDivision(slot.outerStart,slot.outerEnd,members,'USER',row,rightEdge || row.id,next);
  }
  editDivision(text,origin,start,end) {
    const p = this.projection(), state = this.spatial, profile = this.divisionProfile(p), row = profile.read(state);
    if (!row) { this.spatial = null; return this.replace(start,end,text,origin); }
    const letters = Array.from(text), R = this.registry;
    if (state.lane === 'center') {
      // A new main-line operand must not grow the denominator by adjacency.
      const first = letters[0];
      const separate = row.lower.present && (R.alphabets.digit(first) || R.alphabets.letter(first) || Object.hasOwn(R.groups,first));
      const tokens = letters.map(c => this.fresh(c,origin,row.id));
      if (separate) tokens.unshift(this.fresh('*','AUTO',row.id));
      return this.replace(start,end,tokens.map(t => t.char).join(''),origin,row.id,tokens,{caretAnchor:tokens.at(-1).id,leave:true});
    }
    const slot = row[state.lane];
    const authored = letters.map(c => ({...this.fresh(c,origin,row.id),spatialCause:{anchor:row.id,lane:state.lane,role:slot.role,explicitGroup:true}}));
    const atom = letters.every(R.alphabets.digit) || letters.length === 1 && R.alphabets.letter(letters[0]);
    const operand = profile.nodes.get(slot.node);
    const continuingNumber = operand?.kind === 'number' && letters.every(c => R.alphabets.digit(c) || R.decimal.includes(c));
    const staysAtomic = (!slot.present || start === slot.start && end === slot.end) && atom || continuingNumber;
    const opening = p.entries.find(t => t.id === slot.open);
    const afterUnary = opening?.autoGroup?.kind === 'unary' && slot.bounded && start === end && end === slot.end;
    let input = authored, next = state;
    const authoredFence = !slot.present && oneEnclosure(letters,R.groups);
    if (afterUnary || !staysAtomic && !authoredFence && !slot.bounded && !slot.open) {
      const members = afterUnary ? [...this.divisionMembers(p,slot.outerStart,slot.outerEnd),...authored]
        : [...this.divisionMembers(p,slot.start,start),...authored,...this.divisionMembers(p,end,slot.end)];
      input = this.divisionFrame(row,slot.role,members);
      next = {...state,unfold:input[0].id,closeAfter:null};
      start = slot.outerStart; end = slot.outerEnd;
    }
    return this.replaceDivision(start,end,input,origin,row,authored.at(-1).id,next);
  }
