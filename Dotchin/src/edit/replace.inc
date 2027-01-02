  replace(start,end,text,origin='USER',cause=null,template=null,spatialEdit=null) {
    const old = this.projection(), src = old.entries;
    if(start>end||!isSymbolOffset(old.text,start)||!isSymbolOffset(old.text,end)){
      this.lastRejection={char:'',reason:'Правка должна начинаться и заканчиваться на границе символа'};
      return this.view();
    }
    // Different pointer/keyboard ranges can cover the exact same visible
    // operand. Retire the implicit join only when that operand is gone.
    if(this.fractionShells&&!text&&!template&&start<end&&src.some(t=>t.mixedJoin)){
      for(const token of src.filter(t=>t.mixedJoin)){
        const join=old.map.find(m=>m.id===token.id);
        const frame=old.map.filter(m=>m.autoGroup?.operator===token.id&&m.autoGroup.kind==='mixed-number');
        if(frame.length!==2)continue;
        const [open,close]=frame;
        if(start>=join.start&&end<=close.end){
          const body=old.map.filter(m=>m.start>=join.end&&m.end<=close.start&&!m.autoGroup?.mandatory);
          if(body.length&&start<=body[0].start&&end>=body.at(-1).end){
            start=join.start;end=close.start;break;
          }
        }else if(start>=open.start&&start<=open.end&&end===join.start){
          start=open.end;end=join.end;break;
        }
      }
    }
    const from = this.tokenIndex(start,src), to = this.tokenIndex(end,src);
    const cut = src.slice(from,to), retained = new Set(template?.map(t => t.id));
    const priorCut = new Set(cut.map(t => t.id));
    const removed = cut.filter(t => !retained.has(t.id));
    if (!removed.length && !text) return this.view();
    this.lastRejection = null;
    const input = Array.from(text);
    const ids = new Set(), incoming = [];
    if ((template?.flatMap(sourceSymbols).length ?? input.length) + src.flatMap(sourceSymbols).length - cut.flatMap(sourceSymbols).length > this.registry.limits.sourceTokens) {
      this.lastRejection = {char:input[0]||'',reason:'Лимит числа символов'};
      return this.view();
    }
    for (const [i,c] of input.entries()) {
      const token = template?.[i] || this.fresh(c,origin,cause);
      if (this.focusHint && i===0) token.hint = this.focusHint;
      incoming.push(token); if (!priorCut.has(token.id)) ids.add(token.id);
    }
    this.focusHint = null;
    // A surviving domain fence constrains its missing counterpart at the domain slot.
    if (incoming.length === 1 && !removed.length && Object.hasOwn(this.registry.membership.ranges, incoming[0].char) &&
        src.some(t => t.missingDomainOpen && !t.pairedWith && t.leftStart === src[from]?.id &&
          !this.boundaries.boundaryMatch('domain','close',t.char,incoming[0].char))) {
      this.lastRejection = {char:input[0], reason:'Несовместимые границы ОДЗ'};
      return this.view();
    }
    const removedDomainFences = new Map(removed.filter(t=>t.role==='open'&&t.enclosureFamily==='domain').map(t=>[t.id,t]));
    const compose = list => [...src.slice(0,from), ...list, ...src.slice(to)].map(t => {
      const lost = removedDomainFences.get(t.pairedWith);
      if (lost && !list.some(t=>Object.hasOwn(this.registry.membership.ranges,t.char))) {
        return {...t,pairedWith:null,leftStart:list[0]?.id || src[to]?.id || t.id,leftGlyph:lost.char,missingDomainOpen:lost.id};
      }
      if (!t.leftStart && !t.rightStop) return t;
      const left = !spatialEdit?.preserveAnchors && old.map.find(m => m.id === t.leftStart);
      const stop = !spatialEdit?.preserveAnchors && old.map.find(m => m.id === t.rightStop);
      const leftStart = left && start <= left.start && end > left.start
        ? list[0]?.id || old.map.find(m => m.start >= end && m.start <= old.map.find(x => x.id === t.id).start)?.id
        : t.leftStart;
      const rightStop = stop && start <= stop.start && end > stop.start
        ? list[0]?.id || old.map.find(m => m.start >= end)?.id : t.rightStop;
      return { ...t, leftStart, rightStop };
    });
    const composed = compose(incoming);
    let emptied=null;
    if(!incoming.length&&removed.length){
      // Record the surviving edge, never a placeholder token. The marker
      // itself owns the vacancy across replay, including history restores.
      for(const power of walk(this.tree)){
        if(power.kind!=='binod'||power.meta.operator!=='^')continue;
        const [base,op,upper]=power.parts;
        const marker=composed.findIndex(t=>t.id===op?.id);
        if(marker<0)continue;
        const lost=n=>{const r=old.ranges.get(n?.id);return r?.ids.length&&start<=r.start&&r.end<=end;};
        if(lost(base))composed[marker]={...composed[marker],vacantAfter:composed[marker-1]?.id??null};
        if(lost(upper))emptied=op.id;
      }
    }
    const route=this.builder.fenceRoute;
    let returning=false;
    if (route?.slots?.every(s=>s.ready) && !removed.length && incoming.length===1) {
      let visible=0;
      for (const t of route.full) {
        if (!route.absent.has(t.id)) visible++;
        else if (visible===from && t.char===incoming[0].char) { returning=true; break; }
      }
    }
    const resumed=route && !template && !removed.length && incoming.length &&
      ((incoming.length===1 && route.gaps && this.resumeSign(route,from,incoming[0],ids)) ||
       (incoming.length===1 || route.slots) && this.insertBetween(route,from,incoming,ids));
    const staged=resumed || (!incoming.length && this.interruptSign(route,removed)) ||
      (!returning && this.stageOperand(composed,ids,removed,from));
    const multi = staged || (!template || route && removed.length===1 && removed[0].productLink) && (this.builder.fenceRoute || this.patches.length || removed.some(t=>t.role==='open'||t.role==='close')) &&
      this.replayFenceEdits(composed,ids,removed);
    const recovered = multi || !this.complete && !removed.length && incoming.length === 1 && !template &&
      this.patches.some(p=>p.removed.some(t=>t.role==='open'||t.role==='close')) &&
      this.recoverBoundaries(composed,ids);
    let {builder,results} = recovered || this.assemble(composed,ids);
    if(this.fractionShells&&spatialEdit?.rotate?.length&&![...results.values()].some(t=>!t.admitted)){
      ({builder,results}=this.reassociateFractionPrefix({builder,results},ids,false,new Set(),spatialEdit.rotate));
    }
    const closingWaits = this.draftZones(old).filter(z => z.direction === 'left' && start >= z.maximum.start && end <= z.range.end);
    for (const zone of recovered ? [] : closingWaits) {
      const closing = src.find(t => t.id === zone.causes[0]);
      const opening = incoming.find(t => closing.enclosureFamily === 'domain' ?
        this.boundaries.boundaryMatch('domain','close',closing.char,t.char) :
        (this.registry.groups[t.char] ?? (t.char === closing.leftGlyph ? t.char : null)) === closing.char);
      if (!opening || removed.includes(closing)) continue;
      const trial = this.assemble(compose(incoming).map(t => t.id === closing.id
        ? { ...t, pairedWith: opening.id, leftStart: null, leftGlyph: null } : t), ids, false, new Set([closing.id]));
      if (trial.builder.tokens.find(t => t.id === closing.id)?.pairedWith === opening.id &&
          this.preservesReplay(builder, trial.builder, new Set([closing.id])) && !this.invariant(trial.builder)) {
        ({builder,results} = trial);
        break;
      }
    }
    const rejected = [...results.values()].find(x=>!x.admitted);
    if (rejected) {
      this.lastRejection = {char:rejected.token.char,reason:rejected.reason,entry:rejected.entry};
      this.log({type:'EDIT',...rejected.entry});
      return this.view();
    }
    const limit = builder.trace.find(e=>e.outcome==='REJECT_LIMIT' || e.outcome==='REJECT_CONSTRAINT' && /лимит/iu.test(e.reason||''));
    if (limit) {
      this.lastRejection = {char:limit.event.char,reason:limit.reason,entry:limit}; return this.view();
    }
    const boundaryInsertion = !removed.length && incoming.length && incoming.every(t =>
      ['open', 'close'].includes(builder.tokens.find(b => b.id === t.id)?.role));
    const insidePair = old.entries.some(t => t.pairedWith &&
      old.map.find(m => m.id === t.pairedWith).end <= start &&
      start <= old.map.find(m => m.id === t.id).start);
    if (boundaryInsertion && insidePair && !recovered && !this.preservesReplay(this.builder, builder, new Set())) {
      this.lastRejection = { char: input.at(-1), reason: 'Биграница нарушает действующий контекст' };
      return this.view();
    }
    if (incoming.length>1 && this.registry.alphabets.letter(incoming.at(-1).char)) builder.finalizeTrailingCandidates();
    const violation = builder.replayBudgetExhausted ? 'Исчерпан бюджет пересмотра предложений' : this.invariant(builder);
    if (violation) { this.lastRejection = {char:input.at(-1)||'',reason:violation}; return this.view(); }
    const joint = multi ? null : this.jointBoundaryReplay(builder, [start]);
    if (joint?.builder) builder = joint.builder;
    if (joint?.deferred) this.log({type:'RECONSTRUCT', outcome:'WAIT_ADDRESS', reason:joint.deferred});
    const reconstructedViolation=this.invariant(builder);
    if(reconstructedViolation){this.lastRejection={char:input.at(-1)||'',reason:reconstructedViolation};return this.view();}
    if(spatialEdit?.validate&&!spatialEdit.validate(builder)){
      this.lastRejection={char:input[0]||'',reason:'Выделение не образует допустимую оболочку'};return this.view();
    }
    const last = spatialEdit?.caretAnchor ? incoming.find(t => t.id === spatialEdit.caretAnchor) : incoming.at(-1);
    if (last && results.get(last.id)) this.log({type:'EDIT',...results.get(last.id).entry});
    const oldAddressed = new Set(old.map.filter(m=>!m.draft).map(m=>m.id));
    const patch = {
      added:[...ids, ...builder.tokens.filter(t => t.origin === 'AUTO' && !old.map.some(m => m.id === t.id) && !ids.has(t.id)).map(t => t.id)], removed:clone(removed),
      left:src[from-1]?.id, right:src[to]?.id, at:from,
      disrupted:builder.drafts.filter(d=>oldAddressed.has(d.token.id)).map(d=>d.token.id)
    };
    if (origin!=='AUTO') {
      const current=this.#navigation();
      const navigation=this.#editNavigation??(spatialEdit?current:{...current,caret:start,selectionEnd:end,selectionBackward:false});
      this.record(this.historyEntry(navigation));
    }
    this.patches.push(patch);
    this.fractionCursor=null;
    const accepted = this.projection(builder).map;
    const anchor = spatialEdit?.caretAnchor || last?.id || patch.left;
    let token = anchor && builder.tokens.find(candidate => hasSource(candidate, anchor));
    // Deleting a fraction can retire the join or shell just left of the cut.
    if(!token && !last && (src[from-1]?.productLink || src[from-1]?.autoGroup?.mandatory)){
      for(let i=from-2;i>=0 && !token;i--)token=builder.tokens.find(t=>hasSource(t,src[i].id));
    }
    this.caret = accepted.find(entry => entry.id === token?.id)?.end ?? Math.min(start, accepted.at(-1)?.end ?? 0);
    if (last) for (const t of accepted.filter(t => t.start >= this.caret)) {
      if (t.start !== this.caret || t.autoGroup?.kind !== 'unary' || t.autoGroup.side !== 'right') break;
      this.caret = t.end;
    }
    this.selectionEnd = this.caret;
    this.install(builder);
    if (joint?.builder) this.log({type:'RECONSTRUCT', outcome:'JOINT_PAIRS', bindings:joint.bindings});
    if (spatialEdit?.next) this.spatial = spatialEdit.next;
    if(emptied){
      const host=this.spatialProfile().rows.find(r=>r.lanes.upper?.operator===emptied&&!r.lanes.upper.present);
      if(host){
        this.spatial={key:host.key,lane:'upper',trail:[]};
        this.caret=this.selectionEnd=host.lanes.upper.at;
      }
    }
    if(removed.some(t=>t.char==='^'&&t.role==='operator')&&!incoming.length)this.spatial=null;
    if (spatialEdit?.leave&&!emptied || this.spatial && !this.spatialAddress()) this.spatial = null;
    if(this.fractionShells&&!this.spatial&&text&&this.caret===this.selectionEnd){
      const q=this.projection();let end=this.caret;
      for(const m of q.map.filter(m=>m.start>=end)){
        // Only fences created by this edit may be crossed automatically.
        // Existing parent lanes retain their boundary and the current input address.
        if(m.start!==end||!m.autoGroup?.mandatory||m.autoGroup.side!=='right'||old.map.some(t=>t.id===m.id))break;
        end=m.end;
      }
      end=this.mixedCaretPosition(end);
      if(end!==this.caret){
        this.caret=this.selectionEnd=end;
        const after=this.fractionRoute(q).points.find(a=>a.edge==='after'&&a.position===end);
        if(after){
          const last=q.map.find(item=>item.id===token?.id);
          const kind=['digit','letter'].find(name=>
            last&&[...text].length===1&&this.registry.alphabets[name](text));
          const denominator=this.fractionRoute(q).points.find(point=>
            point.operator===after.operator&&point.edge==='denominator-end');
          if(origin==='USER'&&kind&&denominator?.position===last.end)
            return this.continueDenominator(after.operator,kind);
          this.fractionCursor=after;
        }
        this.lastAddress=this.addressAt(end);
      }
    }
    return this.view();
  }
