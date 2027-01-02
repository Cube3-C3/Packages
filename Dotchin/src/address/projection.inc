  tokenIndex(position, entries = this.projection().entries) {
    let offset = 0, i = 0; for (const t of entries) { if (offset >= position) break; offset += t.char.length; i++; } return i;
  }
  addressAt(position, hint = null) {
    return this.boundaries.structuralAddress(this,position,hint);
  }
  projection(builder = this.builder) {
    const { tokens, top: { root } } = builder;
    const accepted = [...characters(root)], ancestry = new Map(), ranges = new Map();
    const visit = (n, parents = []) => {
      const path = [...parents,n.id];
      ranges.set(n.id,{ids:[],start:0,end:0});
      for (const p of n.parts) {
        if (isToken(p)) ancestry.set(p.id,path);
        else if (isNode(p)) visit(p,path);
      }
    }; visit(root);
    const inputOrder = new Map(tokens.map((t, i) => [t.id, i]));
    const acceptedSet = new Set(accepted.map(t => t.id));
    // Projection comes from the tree; only addressed draft fragments are overlaid.
    const entries = [...accepted];
    for (const t of tokens) if (!acceptedSet.has(t.id)) {
      const idx = entries.findIndex(x => inputOrder.get(x.id) > inputOrder.get(t.id)); entries.splice(idx < 0 ? entries.length : idx, 0, t);
    }
    let offset = 0;
    const map = entries.map(t => { const start = offset; offset += t.char.length; const ancestors = ancestry.get(t.id) || [];
      return { id: t.id, char: t.char, start, end: offset, owner: t.owner || t.address?.owner || root.id, role: t.role || 'draft', pairedWith: t.pairedWith, level: ancestors.length, ancestors, origin: t.origin, cause: t.cause, autoGroup:t.autoGroup, draft: !acceptedSet.has(t.id) }; });
    // Accumulate in source order, including when a function power splits
    // the source positions of the function name and its argument list.
    for (const member of map) for (const owner of member.ancestors) {
      const range = ranges.get(owner);
      if (!range.ids.length) range.start=member.start;
      range.ids.push(member.id);
      range.end=member.end;
    }
    return { text: entries.map(t => t.char).join(''), entries, map, ranges, acceptedOrder: accepted.map(t => t.id) };
  }
