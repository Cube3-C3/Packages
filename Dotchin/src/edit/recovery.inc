  patchPoint(p, projection) {
    return projection.map.find(t=>t.id===p.right)?.start ??
      projection.map.find(t=>t.id===p.left)?.end ?? projection.map[p.at]?.start ?? projection.text.length;
  }
  causeMembers(z) {
    return z.causes.flatMap(id => {
      const token = this.tokens.find(candidate => candidate.id === id);
      return token ? sourceSymbols(token).map(part => part.id) : [id];
    });
  }
  fits(p,z,q) {
    const related = new Set([...p.added,...p.disrupted,...p.removed.flatMap(sourceSymbols).map(t=>t.id)]);
    if (this.causeMembers(z).some(id=>related.has(id)) || p.disrupted.some(id=>z.ids.includes(id))) return true;
    if (!p.removed.length || ['unplaced','ambiguity'].includes(z.kind)) return false;
    const pos = this.patchPoint(p,q);
    return pos>=z.range.start && pos<=z.range.end;
  }
  inverse(p, subset = null) {
    const drop = new Set(subset || p.added);
    if (subset?.length) for (const token of this.tokens) {
      if (token.autoGroup?.kind === 'denominator' && p.added.includes(token.id)) drop.add(token.id);
    }
    const ts = this.tokens.flatMap(t => t.integration && sourceSymbols(t).some(part => drop.has(part.id))
      ? sourceSymbols(t).filter(part => !drop.has(part.id)) : drop.has(t.id) ? [] : [t]);
    if (!subset && p.removed.length) {
      const r = ts.findIndex(t=>t.id===p.right), l = ts.findIndex(t=>t.id===p.left);
      if (r < 0 && l < 0 && ts.length && (p.left || p.right)) return null;
      const i = r>=0?r:l>=0?l+1:Math.min(p.at,ts.length);
      const present = new Set(ts.flatMap(sourceSymbols).map(t => t.id));
      const restored = p.removed.flatMap(t => {
        const members = sourceSymbols(t);
        const missing = members.filter(part => !present.has(part.id));
        return missing.length === members.length ? [t] : missing;
      });
      ts.splice(i, 0, ...restored);
    }
    return p.priorBindings ? ts.map(t=>({...t,...p.priorBindings[t.id]})) : ts;
  }
  resolve(exited,position,exit) {
    // First replay with the registry's final-context rules and auto offers.
    const settling = exit || new Set(exited.flatMap(z=>z.ids));
    const final = this.assemble(this.tokens,new Set(),settling).builder;
    if (!this.invariant(final)) this.install(final);
    this.autoClose(exit,position);
    for (let round=0; round<this.registry.limits.depth && !this.complete; round++) {
      const q = this.projection(), current = this.draftZones(q);
      const match = z=>exit || exited.some(e=>z.vacancy && e.vacancy
        ? e.vacancy===z.vacancy
        : e.owner===z.owner || e.causes.some(id=>z.causes.includes(id)));
      const candidates = current.filter(match);
      let corrected = false;
      for (const z of candidates) {
        const causes = this.causeMembers(z);
        // A newly entered list suffix is one provisional unit. Inverse edits
        // to an established relation still use the original deletion patch.
        const insertions = z.kind === 'membership' && this.patches.filter(p=>!p.removed.length && !p.disrupted.length);
        const atomic = insertions && causes.length && causes.every(id=>insertions.some(p=>p.added.includes(id)));
        const patch = (atomic ? {added:causes,removed:[],disrupted:[]} : null) ||
          this.patches.findLast(p=>causes.includes(p.waitingFor) || p.added.some(id=>causes.includes(id))) ||
          (z.vacancy && this.patches.findLast(p=>p.removed.length && z.causes.includes(z.side==='right' ? p.left : p.right))) ||
          this.patches.findLast(p=>this.fits(p,z,q));
        if (!patch) continue;
        const subset = patch.removed.length || patch.disrupted.length ? null : patch.added.filter(id=>causes.includes(id) || id===patch.originalBoundary && z.causes.includes(patch.waitingFor));
        if (subset && !subset.length) continue;
        const restored = this.inverse(patch,subset);
        if (!restored) { this.log({type:'RESOLVE_FOCUS',outcome:'WAIT_ANCHOR',owner:z.owner}); continue; }
        const recovery = patch.removed.some(t=>t.role==='open'||t.role==='close') &&
          this.recoverBoundaries(restored,new Set(),settling);
        const b = (recovery || this.assemble(restored,new Set(),settling)).builder;
        if (this.invariant(b)) continue;
        if (subset) {
          for (const target of atomic ? insertions : [patch]) {
            target.added = target.added.filter(id => !subset.includes(id) && b.tokens.some(t => hasSource(t,id)));
            if (!target.added.length) this.patches = this.patches.filter(p=>p!==target);
          }
        } else this.patches = this.patches.filter(p=>p!==patch);
        this.install(b);
        this.log({type:'RESOLVE_FOCUS',outcome:'INVERSE_PATCH',owner:z.owner,removed:subset||patch.added,restored:subset?[]:patch.removed.map(t=>t.id)});
        corrected = true; break;
      }
      if (!corrected) break;
    }
  }
