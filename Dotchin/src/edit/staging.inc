  structuralSign(t) {
    return ['operator','comparison','logical','separator','base_separator','decimal'].includes(t?.role);
  }
  interruptSign(route,removed) {
    if (!route || removed.length!==1) return null;
    const original=route.original || route.full;
    const sign=original.find(t=>t.id===removed[0].id);
    if (!this.structuralSign(sign)) return null;
    return this.projectOperands(original,route.absent,route.slots,new Map(),false,
      [...(route.gaps || []),{sign}]);
  }
  insertBetween(route,from,incoming,ids) {
    const [token]=incoming;
    const gap=route.gaps?.find(g=>g.from===from);
    let full;
    if (gap) {
      if (incoming.length!==1) return null;
      // A replacement division owns new shells.
      full=route.original.filter(t=>t.autoGroup?.operator!==gap.sign.id);
      const at=full.findIndex(t=>t.id===gap.sign.id);
      if (at<0) return null;
      full[at]=token;
    } else {
      if (route.slots?.some(s=>from>=s.from && from<=s.from+s.body.length)) return null;
      // Two surviving adjacent tokens identify one unambiguous insertion site.
      const left=this.tokens[from-1],right=this.tokens[from];
      if (!left || !right) return null;
      full=(route.original || route.full).slice();
      const at=full.findIndex(t=>t.id===right.id);
      if (full[at-1]?.id!==left.id) return null;
      full.splice(at,0,...incoming);
    }
    return this.rebuildNeighbour(route,full,ids,false,gap,!route.slots||gap?token:null);
  }
  rebuildNeighbour(route,full,ids,settle,gap,sign) {
    // Rebuild outside the drafts first. Then relocate every draft by source ID.
    const trial=this.validateFenceTape(full.filter((t,i)=>this.sameProductContact(t,full,i)),ids,settle,true);
    if (!trial || sign && !this.structuralSign(trial.builder.tokens.find(t=>t.id===sign.id))) return null;
    const pending=route.gaps?.filter(g=>g!==gap);
    return pending?.length || route.slots
      ? this.projectOperands(trial.builder.tokens,route.absent,route.slots,trial.results,settle,pending)
      : this.projectFenceRoute(trial,route.absent,settle);
  }
  resumeSign(route,from,token,ids) {
    const {original,absent}=route;
    // A user may return the fences before the separator. Validate the
    // restored pair with the sign present, then project its absence again.
    let visible=0;
    for (const t of route.full) {
      if (!absent.has(t.id)) { visible++; continue; }
      if (visible!==from || t.char!==token.char) continue;
      const tape=original.map(w=>({...w,id:w.id===t.id?token.id:w.id,
        pairedWith:w.pairedWith===t.id?token.id:w.pairedWith}));
      const trial=this.validateFenceTape(tape,ids,false);
      if (!trial) return null;
      const rest=new Set(absent);
      rest.delete(t.id);
      return this.projectOperands(trial.builder.tokens,rest,route.slots,trial.results,false,route.gaps);
    }
    return null;
  }
  // Address each suspended operand by its original tokens. Recompute the
  // visible offsets after every edit, including edits to neighbours.
  projectOperands(original,absent,slots=[],results,settle=false,gaps=[]) {
    const next=original.slice(),located=[];
    const signs=new Set(gaps.map(g=>g.sign.id));
    const visible=t=>!signs.has(t.id) && !signs.has(t.autoGroup?.operator);
    for (const slot of slots) {
      const at=original.findIndex(t=>t.id===slot.source[0].id);
      if (at<0 || slot.source.some((t,i)=>original[at+i]?.id!==t.id)) return null;
      located.push({...slot,at});
    }
    located.sort((a,b)=>a.at-b.at);
    let shift=0,end=0;
    for (const slot of located) {
      if (slot.at<end) return null;
      end=slot.at+slot.source.length;
      const at=slot.at+shift;
      const prefix=next.slice(0,at).filter(t=>visible(t)&&!absent.has(t.id));
      slot.from=prefix.length;
      slot.end=prefix.concat(slot.body).reduce((n,t)=>n+t.char.length,0);
      next.splice(at,slot.source.length,...slot.body);
      shift+=slot.body.length-slot.source.length;

    }
    const pending=[],full=[];
    let from=0;
    for (const t of next) {
      if (signs.has(t.id)) pending.push({sign:t,from});
      if (!visible(t)) continue;
      full.push(t);
      if (!absent.has(t.id)) from++;
    }
    if (pending.length!==signs.size) return null;
    const state={original,prior:full,cuts:absent};
    if (located.length) state.slots=located;
    if (pending.length) state.gaps=pending;
    return this.projectFenceRoute({builder:{tokens:full},results},absent,settle,state);
  }
  stageOperand(tokens,ids,removed,from) {
    const route=this.builder.fenceRoute;
    if (!route) return null;
    const slots=route.slots || [],original=route.original || route.full;
    let slot=slots.find(s=>from>=s.from && from+removed.length<=s.from+s.body.length);
    if (!slot) {
      if (ids.size || !removed.length) return null;
      const at=original.findIndex(t=>t.id===removed[0].id);
      if (at<0 || removed.some((t,i)=>original[at+i]?.id!==t.id)) return null;
      const part=this.assemble(removed).builder;
      if (!this.valid(part) || this.invariant(part)) return null;
      // A whole block may disappear without leaving a vacant operand.
      // Test the join on the complete tape, away from unfinished neighbours.
      if (removed.length>1) {
        const joined=this.replayFenceEdits(tokens,ids,removed);
        if (joined) return joined;
      }
      slot={from,source:original.slice(at,at+removed.length),body:removed};
    }
    const length=slot.body.length+tokens.length-this.tokens.length;
    const trial=this.assemble(tokens.slice(slot.from,slot.from+length),ids);
    if ([...trial.results.values()].some(r=>!r.admitted) || this.invariant(trial.builder)) return null;
    const body=trial.builder.tokens,local=this.projection(trial.builder),caret=local.text.length;
    const profile=new SpatialAddresses({...local,tree:trial.builder.top.root,caret},this.registry);
    const updated={source:slot.source,body,ready:body.length>0&&this.valid(trial.builder),
      indexAnchor:this.indexTarget(profile,caret)?.anchor};
    return this.projectOperands(original,route.absent,[...slots.filter(s=>s!==slot),updated],trial.results,false,route.gaps);
  }
  // Align a partially restored tape against confirmed addresses. Only missing
  // authored fences may be skipped. Retained IDs cannot move. A replacement
  // of content must occupy its original slot and pass a full trial assembly.
  replayFenceEdits(tokens, ids, removed, settle = false) {
    const route = this.builder.fenceRoute;
    const prior = route?.prior || this.confirmed?.tokens;
    if (!prior) return null;
    // Replace a contiguous run in the full expression first. This gives
    // newly created blocks their own pairs, including generated shells.
    if (route && removed.length && (ids.size || removed.length>1)) {
      // Validate the neighbour before relocating suspended operands by ID.
      const full = (route.original || route.full).slice();
      const start = full.findIndex(t=>t.id===removed[0].id);
      if (start<0 || removed.some((t,i)=>full[start+i]?.id!==t.id)) return null;
      full.splice(start,removed.length,...tokens.filter(t=>ids.has(t.id)));
      return this.rebuildNeighbour(route,full,ids,settle);
    }
    if (tokens.length > prior.length || ids.size > 1) return null;
    const fence = t=>t.role==='open'||t.role==='close';
    const cuts = new Set(route?.cuts);
    for (const patch of this.patches) for (const t of patch.removed) cuts.add(t.id);
    for (const t of removed) cuts.add(t.id);
    const known = new Set(prior.map(t=>t.id));
    const live = new Set(tokens.map(t=>t.id));
    const absent = new Set(), tape = [], replacements = new Map();
    let at = 0, count = 0;
    for (const was of prior) {
      const t = tokens[at];
      if (t?.id !== was.id) {
        if (!cuts.has(was.id) || live.has(was.id) || was.autoGroup || was.origin==='AUTO') return null;
        if (fence(was)) {
          count++;
          if (!t || known.has(t.id) || t.char!==was.char) {
            absent.add(was.id);
            tape.push({...was});
            continue;
          }
        }
        if (!t || known.has(t.id) || t.origin==='AUTO') return null;
        replacements.set(was.id,t.id);
      } else if (was.char!==t.char) return null;
      tape.push({...was,id:t.id,char:t.char,origin:t.origin,cause:t.cause});
      at++;
    }
    if (at!==tokens.length || !count) return null;
    // Single-fence drafts retain their normal offers. A mandatory fraction
    // shell is the exception: replay can otherwise synthesize a product.
    if (count===1 && !route) {
      if (!absent.size || !prior.some(t=>t.autoGroup?.mandatory)) return null;
      const normal = this.assemble(tokens,ids,settle);
      if (!normal.builder.tokens.some(t=>t.fractionJoin && !live.has(t.id))) return null;
    }
    for (const t of tape) if (replacements.has(t.pairedWith)) t.pairedWith=replacements.get(t.pairedWith);
    const trial = this.validateFenceTape(tape,ids,settle);
    if (!trial) return null;
    return this.projectFenceRoute(trial,absent,settle,{prior,cuts});
  }
  projectFenceRoute(trial,absent,settle,route) {
    if (!absent.size && !route?.gaps && !route?.slots) return trial;
    const prior = trial.builder.tokens;
    let tokens = prior.filter(t=>!absent.has(t.id));
    for (const {sign} of route?.gaps || []) if (sign.char===this.registry.membership.operator)
      tokens=tokens.map(t=>t.owner==='domain:'+sign.id?{...t,pairedWith:null}:t);
    // Keep only real tokens. Missing partners remain drafts until their turn.
    const ends=new Set(),operandStarts=new Set();
    for (const slot of route?.slots || []) {
      if (slot.body.length) operandStarts.add(slot.body[0].id);
      const after=tokens[slot.from+slot.body.length];
      if (after) ends.add(after.id);
    }
    const partial = this.replay(tokens,new Set(),settle,new Set(),{operandStarts,ends});
    if (this.invariant(partial.builder) || partial.builder.tokens.length!==tokens.length ||
        partial.builder.tokens.some((t,i)=>t.id!==tokens[i].id)) return null;
    // A subset can be a valid expression itself. Keep that confirmation
    // intact while preserving the original addresses for the next edit.
    partial.builder.fenceRoute={full:prior,absent,...(route || {prior,cuts:absent})};
    partial.results=trial.results;
    return partial;
  }
  // A surviving fence may have changed role, or borrowed a partner on focus.
  // Match the confirmed sequence of fence IDs, allowing one new authored
  // fence at the deletion site. Keep current content and re-evaluate owners.
  recoverBoundaries(tokens, ids, settle = false) {
    const prior = this.confirmed?.tokens;
    if (!prior || ids.size > 1) return null;
    const fences = prior.filter(t=>t.role==='open'||t.role==='close');
    const known = new Set(fences.map(t=>t.id));
    const current = tokens.filter(t=>known.has(t.id)||ids.has(t.id)||t.role==='open'||t.role==='close');
    if (!fences.length || fences.length !== current.length) return null;
    const bindings = new Map();
    let fresh = null, lost = null;
    for (const [i,t] of current.entries()) {
      const was = fences[i];
      if (t.char !== was.char) return null;
      if (t.id !== was.id) {
        if (fresh || !ids.has(t.id) || was.origin === 'AUTO' || t.origin === 'AUTO' || was.autoGroup) return null;
        const patch = this.patches.findLast(p=>p.removed.some(r=>r.id===was.id));
        const at = tokens.indexOf(t);
        if (!patch || (tokens[at-1]?.id !== patch.left && tokens[at+1]?.id !== patch.right)) return null;
        fresh = t; lost = was.id;
      }
      bindings.set(t.id,was);
    }
    const tape = tokens.map(t => {
      const was = bindings.get(t.id);
      if (!was) return t;
      const partner = fresh && was.pairedWith === lost ? fresh.id : was.pairedWith;
      return {...t,role:was.role,pairedWith:partner,leftStart:null,leftGlyph:null,rightStop:null};
    });
    return this.validateFenceTape(tape,ids,settle);
  }
  validateFenceTape(tape,ids,settle,resize = false,ends=[]) {
    const strict = new Set(tape.filter(t=>t.pairedWith).map(t=>t.id));
    if (!strict.size) return null;
    for(const id of ends) strict.add(id);
    const trial = this.assemble(tape,ids,settle,strict);
    const b = trial.builder;
    const expected = resize ? new Set(tape.map(t=>t.id)) : null;
    const kept = resize ? b.tokens.filter(t=>expected.has(t.id)||t.origin!=='AUTO') : b.tokens;
    if (!this.valid(b) || this.invariant(b) || b.replayBudgetExhausted ||
        [...trial.results.values()].some(r=>!r.admitted) || kept.length !== tape.length ||
        kept.some((t,i)=>t.id !== tape[i].id || !ids.has(t.id) && t.pairedWith !== tape[i].pairedWith)) return null;
    return trial;
  }
