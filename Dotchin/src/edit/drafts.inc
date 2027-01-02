  // Present scope is projected from the nearest waiting block. It is not
  // the inverse patch and does not confer authority over its descendants.
  draftZones(p, builder = this.builder, obligations = builder.obligations()) {
    const nodes = new Map([...walk(builder.top.root)].map(n => [n.id, n]));
    const symbols = new Map(p.map.map(t => [t.id, t]));
    const profile = obligations.map(o => {
      const fallback = symbols.get(o.causes[0]);
      const own = p.ranges.get(o.owner);
      const slot = o.side === 'left' ? fallback?.start : fallback?.end;
      const range = o.vacancy && slot !== undefined ? { start: slot === p.text.length ? fallback.start : slot, end: slot } : own?.ids.length ? { start: own.start, end: own.end }
        : fallback ? { start: fallback.start, end: fallback.end } : null;
      const ancestors = fallback?.ancestors.slice(0, -1) || [];
      if (!range || !o.direction) return { ...o, range, depth: ancestors.length };
      const maximum = { start: 0, end: p.text.length };
      let fence = null, quantitySlotEnd = null;
      for (const id of ancestors.slice().reverse()) {
        const node = nodes.get(id);
        if (quantitySlotEnd === null && node.kind === 'compound_unit') quantitySlotEnd = p.ranges.get(id)?.end ?? null;
        if (quantitySlotEnd === null && node.kind === 'quantity') {
          const slot = children(node).find(child => p.ranges.get(child.id)?.ids.includes(fallback.id));
          quantitySlotEnd = p.ranges.get(slot?.id)?.end ?? null;
        }
        const open = node.parts.find(t => t.role === 'open');
        const close = node.parts.find(t => t.role === 'close' && open && t.pairedWith === open.id);
        const left = symbols.get(open?.id), right = symbols.get(close?.id);
        if (!fence && left && right) fence = { open: left, close: right, owner: node.id };
        for (const part of node.parts) {
          if (!['open', 'close', 'separator', 'comparison', 'logical', 'decimal'].includes(part.role)) continue;
          const slot = symbols.get(part.id);
          if (!slot) continue;
          if (slot.end <= range.start) maximum.start = Math.max(maximum.start, slot.end);
          if (slot.start >= range.end) maximum.end = Math.min(maximum.end, slot.start);
        }
      }
      const stop = symbols.get(p.entries.find(t => t.id === fallback.id)?.rightStop);
      if (stop) maximum.end = Math.min(maximum.end, stop.start);
      if (quantitySlotEnd !== null) maximum.end = Math.min(maximum.end, quantitySlotEnd);
      if (fence && (o.direction === 'right' ? fence.close.start > maximum.end : fence.open.end < maximum.start)) fence = null;
      const waiting = o.direction === 'right'
        ? { start: fallback.start, end: maximum.end }
        : { start: maximum.start, end: fallback.end };
      return { ...o, range: waiting, content: range, maximum, fence, quantitySlotEnd, depth: ancestors.length };
    });
    return profile.filter(z => z.range).sort((a,b) => b.depth - a.depth ||
      (a.range.end - a.range.start) - (b.range.end - b.range.start));
  }
  preservesReplay(before, after, changed) {
    const afterById = new Map(after.tokens.map(t => [t.id, t]));
    const alreadyDraft = new Set(before.drafts.map(d => d.token.id));
    if (before.tokens.some(t => {
      const result = afterById.get(t.id);
      return !result || result.char !== t.char || !changed.has(t.id) && t.pairedWith && result.pairedWith !== t.pairedWith;
    })) return false;
    return after.drafts.every(d => alreadyDraft.has(d.token.id));
  }
