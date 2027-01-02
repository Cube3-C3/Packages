  replay(tokens, incoming, settle, strict, preserveSlots = false) {
    if (this.cacheEnabled && tokens.length >= 8 && tokens.every(t => /^[0-9a-zA-Z]$/.test(t.char) && !t.integration)) {
      try { return this.replayPass(tokens,incoming,settle,strict,preserveSlots,true); }
      catch (error) { if (error !== retryWithSnapshots) throw error; }
    }
    return this.replayPass(tokens,incoming,settle,strict,preserveSlots,false);
  }
  replayPass(tokens, incoming, settle, strict, preserveSlots, disposable) {
    tokens = tokens.flatMap(sourceSymbols);
    const live = new Set(tokens.map(t => t.id));
    tokens = tokens.map(t => live.has(t.missingDomainOpen) ?
      {...t,pairedWith:t.missingDomainOpen,leftStart:null,leftGlyph:null} : t);
    // Only numeric arithmetic has no lookahead, alternative roles or pair reservations.
    const fusedSources = this.registry.integrations.filter(rule => rule.scale === 'symbol' && rule.projection !== 'source');
    // A plain integer has no contextual decisions after the first digit.
    // Reuse the accepted leaf up to the edit, including its original anchor.
    const plain = disposable && tokens.every(t=>/^[0-9]$/.test(t.char) && !t.hint && !t.choice);
    const cacheable = this.cacheEnabled && tokens.length >= 16 && tokens.every((t, i) =>
      /^[0-9+*/^-]$/u.test(t.char) && !fusedSources.some(rule => rule.source[0] === t.char && rule.source[1] === tokens[i + 1]?.char));
    const keys = cacheable && !plain ? tokens.map(t => JSON.stringify([t.id,t.char,t.origin,t.cause,t.choice,t.choiceOwner,t.hint,t.owner,t.role,t.placement,t.address,t.detachedArguments,t.detachedNameIds,t.detachedSymbol,t.detachedLeft,t.detachedAnchor,t.vacantAfter])) : [];
    if (cacheable && !plain) {
      const stamp = registryKey(this.registry);
      if (this.cacheStamp !== stamp) { this.prefixes = []; this.cacheStamp = stamp; }
    }
    const denied = new Set(), results = new Map(), revisions = [];
    const line = tokens.map(t=>t.char).join('');
    const reserved = new Map(tokens.filter(t => live.has(t.pairedWith)).map(t => [t.pairedWith, t.id]));
    const stops = new Map();
    for (const t of tokens) if (live.has(t.rightStop)) {
      const ids = stops.get(t.rightStop) || new Set();
      ids.add(t.id); stops.set(t.rightStop, ids);
    }
    const openWaits = new Set(tokens.filter(t => t.role === 'open' && !reserved.has(t.id)).map(t => t.id));
    const missingSides = new Map(tokens.filter(t => live.has(t.leftStart)).map(t => [t.id, { anchor: t.leftStart, glyph: t.leftGlyph }]));
    const leftTried = new Set(missingSides.keys());
    const failed = new Set();
    for (let pass = 0; ; pass++) {
      const b = new Assembler(this.registry,'root',denied);
      this.metrics.passes++;
      let offset = 0, startIndex = 0;
      if (plain && !pass && this.complete && this.tree.parts.length===1 &&
          this.tree.parts[0]?.kind==='number' && this.tree.parts[0].parts.length===1 &&
          this.tree.parts[0].parts[0]?.kind==='integer' && this.tokens.length===this.tree.parts[0].parts[0].parts.length &&
          this.integerStamp===registryKey(this.registry)) {
        while (startIndex<tokens.length && tokens[startIndex]===this.tokens[startIndex] &&
               !incoming.has(tokens[startIndex].id)) startIndex++;
        if(startIndex){
          const {top,stack}=clone({top:this.builder.top,stack:this.builder.stack});
          b.top=top;b.stack=stack;
          const leaf=top.last.parts[0];
          leaf.parts.length=startIndex;
          b.tokens=leaf.parts.slice();
          offset=startIndex;this.metrics.reused+=startIndex;
        }
      }
      if (cacheable && !pass && !startIndex && !plain) {
        const boundary = tokens.findIndex(t => incoming.has(t.id));
        const cp = this.prefixes.findLast(c => c.keys.length <= (boundary < 0 ? tokens.length : boundary) &&
          c.keys.every((key,i) => key === keys[i]));
        if (cp) { Object.assign(b, clone(cp.state)); startIndex = offset = cp.keys.length; this.metrics.reused += startIndex; }
      }
      results.clear();
      const starts = new Map();
      for (const t of tokens.slice().reverse()) {
        const side = missingSides.get(t.id);
        if (!side || failed.has(t.id)) continue;
        const start = starts.get(side.anchor) || [];
        start.push({ id: `left:${t.id}`, char: side.glyph, virtual: t.id });
        starts.set(side.anchor, start);
      }
      let retry = false;
      for (let index = startIndex; index < tokens.length; index++) {
        const token = tokens[index], nextToken = tokens[index + 1];
        offset += token.char.length;
        const options = { disposable, settleClose:(settle===true && strict.has(token.id)) || preserveSlots?.ends?.has(token.id), preserveSlots, remaining: line.slice(offset), nextToken, nextIsNew: incoming.has(nextToken?.id), simplifiedArguments:this.simplifiedArguments, reserved, leftTried, strict, openWaits, stops: stops.get(token.id) };
        for (const start of starts.get(token.id) || []) {
          if (!b.event(start, 'REPLAY', null, options).admitted) {
            failed.add(start.virtual); retry = true; break;
          }
        }
        if (retry) break;
        const t = { ...token }, side = missingSides.get(t.id);
        if (!live.has(t.pairedWith)) delete t.pairedWith;
        if (side && !failed.has(t.id)) { t.leftStart = side.anchor; t.leftGlyph = side.glyph; }
        else { delete t.leftStart; delete t.leftGlyph; }
        const isNew = incoming.has(t.id);
        this.metrics.events++;
        const step = b.event(t, isNew ? t.origin : 'REPLAY', t.cause, options);
        if (cacheable && !plain && !pass && step.admitted && offset % 16 === 0 && !b.drafts.length) {
          const {top,stack,tokens:placed,trace,blocked,drafts,revisions} = b;
          this.prefixes.push({keys:keys.slice(0,offset),state:clone({top,stack,tokens:placed,trace,blocked,drafts,revisions})});
          if (this.prefixes.length > 12) this.prefixes.shift();
        }
        if (step.leftRequest) {
          const { id, anchor, glyph } = step.leftRequest;
          missingSides.set(id, { anchor, glyph }); leftTried.add(id); retry = true; break;
        }
        if (step.integrationPrefix && options.nextIsNew) {
          results.set(nextToken.id, { admitted: false, token: nextToken, reason: step.entry.reason, entry: step.entry });
          break;
        }
        if (isNew) results.set(t.id, step);
        if (step.consumed) {
          if (incoming.has(step.consumed)) results.set(step.consumed, step);
          index++; offset += nextToken.char.length;
        } else if (step.entry?.integration && incoming.has(nextToken?.id)) {
          results.set(nextToken.id, step);
        }
        if (!step.admitted && (isNew || step.entry?.integration && incoming.has(nextToken?.id))) break;
      }
      if (retry && pass >= this.registry.limits.depth) {
        b.replayBudgetExhausted = true; b.replayRevisions = revisions;
        return { builder:b, results, denied };
      }
      if (retry) continue;
      const settles = id=>settle===true || settle?.has?.(id);
      if (settles(b.tokens.at(-1)?.id)) b.finalizeTrailingCandidates(true);
      const tail=b.frame;
      if(tail.frameKind==='arguments'&&tail.node.meta.implicit&&!tail.expecting&&
         tail.root.parts.some(isPower)&&b.complete(tail.root))b.finishImplicit(tail);
      for (const n of walk(b.top.root)) {
        const rule = this.registry.blocks[n.kind].revise;
        if (rule) b[rule](n,settles([...characters(n)].at(-1)?.id));
      }
      const next = b.revisions.filter(x=>!denied.has(x.law+':'+x.id));
      if (!next.length || pass >= this.registry.limits.depth) {
        b.replayRevisions = revisions; b.replayBudgetExhausted = !!next.length;
        return {builder:b, results, denied};
      }
      for (const change of next) {
        const key = change.law+':'+change.id;
        if (!denied.has(key)) { denied.add(key); revisions.push(change); }
      }
    }
  }
  invariant(b) {
    if (b.replayBudgetExhausted) return 'Исчерпан бюджет реконструкции';
    if(b.drafts.some(d=>d.choices?.length))return 'Неоднозначный адрес: уточните положение каретки';
    const placed = [...characters(b.top.root)], missing = new Set(b.drafts.map(d=>d.token.id));
    const expected = b.tokens.filter(t=>!missing.has(t.id));
    const sourceIds = b.tokens.flatMap(sourceSymbols).map(t => t.id);
    if (new Set(sourceIds).size !== sourceIds.length ||
        new Set(b.tokens.map(t=>t.id)).size!==b.tokens.length ||
        placed.length!==expected.length || placed.some((t,i)=>t.id!==expected[i].id))
      return 'Нарушен порядок или единственность размещения символов';
    for (const n of walk(b.top.root)) {
      if (n.parts.some(p => isToken(p) && (p.owner !== n.id || !p.role)))
        return 'Символу не назначены корректный владелец и роль';
      const open = n.parts.find(t => t.role === 'open');
      const close = n.parts.find(t => t.role === 'close');
      if (close?.pairedWith && close.pairedWith !== open?.id) return 'Биграницы пары должны принадлежать одному блоку';
      if(n.kind==='index_list'&&(!open||!close||close.pairedWith!==open.id))return 'Нижний регистр требует собственной пары границ';
    }
    if (!this.boundaries.pairs(b,false)) return 'Несогласованный граф пар';
    return b.resourceFailure() || rowFailure(b);
  }
