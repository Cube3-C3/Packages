  boundaryOffers(zone, projection, builder) {
    const symbol = projection.map.find(t => t.id === zone.causes[0]);
    const scope = builder === this.builder ? this : { builder, tokens: builder.tokens, tree: builder.top.root };
    const context = this.boundaries.partnershipContext(scope, symbol.start, { root: symbol.id });
    return this.boundaries.draftPartners(symbol.char, context).filter(o => o.side === symbol.role);
  }
  compatiblePair(open, close) {
    const left = this.boundaries.familyOf(open), right = this.boundaries.familyOf(close);
    if (left && right && left !== right) return false;
    const family = left || right;
    const policy = this.registry.enclosures[family || 'group'];
    return !!policy && this.boundaries.boundaryMatch(policy.kinds[0], 'close', close.char, open.char);
  }
  replayPairs(source, bindings, tokens = source.tokens) {
    const closingIds = [...bindings].filter(([, opening]) => opening).map(([closing]) => closing);
    const tape = tokens.map(t => {
      if (!bindings.has(t.id)) return t;
      const pairedWith = bindings.get(t.id);
      return pairedWith ? { ...t, pairedWith, leftStart: null, leftGlyph: null } : { ...t, pairedWith };
    });
    const { builder } = this.assemble(tape, new Set(), false, new Set(closingIds));
    if (this.invariant(builder) || builder.tokens.length !== source.tokens.length ||
        !this.preservesReplay(source, builder, new Set(bindings.keys()))) return null;
    const map = new Map(builder.tokens.map(t => [t.id, t]));
    const owners = new Map([...walk(builder.top.root)].map(n => [n.id, n]));
    for (const [closing, opening] of bindings) {
      const t = map.get(closing);
      if ((t.pairedWith || null) !== opening || t.role !== 'close' ||
          opening && !builder.complete(owners.get(t.owner))) return null;
    }
    return builder;
  }
  jointBoundaryReplay(source, positions, projection = null) {
    const obligations = source.obligations();
    if (!obligations.some(o => o.direction === 'left') || !obligations.some(o => o.direction === 'right')) return null;
    projection ??= this.projection(source);
    const zones = this.draftZones(projection, source, obligations);
    const left = [], right = [], proposals = [];
    const symbols = new Map(projection.map.map(t => [t.id, t]));
    for (const zone of zones) {
      if (!zone.direction || !positions.some(at => at >= zone.maximum.start && at <= zone.maximum.end)) continue;
      (zone.direction === 'left' ? left : right).push(zone);
    }
    const limit = this.registry.limits.interpretations;
    const reaches = (zone, fence) => zone.fence?.owner === fence.owner ||
      fence.open.ancestors.includes(zone.owner) && fence.close.ancestors.includes(zone.owner) &&
      zone.maximum.start <= fence.open.start && fence.close.end <= zone.maximum.end;
    for (const close of left) for (const open of right) {
      const a = symbols.get(close.causes[0]), b = symbols.get(open.causes[0]);
      if (a.end < open.maximum.start || b.start > close.maximum.end) continue;
      const fences = [close.fence];
      if (open.fence?.owner !== close.fence?.owner) fences.push(open.fence);
      for (const fence of fences) {
        if (!fence || !reaches(close, fence) || !reaches(open, fence)) continue;
        const { open: first, close: last } = fence;
        // Swap partners only if the resulting intervals are disjoint or nested.
        if (first.end > a.start || b.end > last.start ||
            !this.compatiblePair(first, a) || !this.compatiblePair(b, last)) continue;
        const [laterOpen, earlierClose, laterClose] = first.start < b.start ? [b, a, last] : [first, last, a];
        if (laterOpen.start < earlierClose.end && earlierClose.end < laterClose.end) continue;
        proposals.push({ close, open, fence, a, b, gap: Math.abs(b.start - a.start), depth: Math.min(close.depth, open.depth) });
        if (proposals.length > limit) return { deferred: 'Бюджет совместных перестроений' };
      }
    }
    proposals.sort((a,b) => a.gap - b.gap || b.depth - a.depth);
    const originalOwners = new Map([...walk(source.top.root)].map(n => [n.id, n]));
    const pending = new Map(zones.filter(z => z.direction).map(z => [z.causes[0], z.direction]));
    const scopeOffers = new Map();
    let winner = null;
    for (const proposal of proposals) {
      const { close, open, fence, a, b, gap, depth } = proposal;
      if (winner && (winner.gap !== gap || winner.depth !== depth)) break;
      for (const zone of [close, open]) if (!scopeOffers.has(zone)) {
        const offers = this.boundaryOffers(zone, projection, source);
        if (offers.length > limit) return { deferred: 'Бюджет потенциальных адресов' };
        scopeOffers.set(zone, offers);
      }
      if ([close, open].some(zone => !scopeOffers.get(zone).some(o => o.scope === zone.owner || o.scope === fence.owner))) continue;
      const bindings = new Map([[a.id, fence.open.id], [fence.close.id, b.id]]);
      const builder = this.replayPairs(source, bindings);
      if (!builder) continue;
      const retained = new Map(builder.obligations().filter(o => o.direction).map(o => [o.causes[0], o.direction]));
      if (retained.size !== pending.size - 2 || retained.has(a.id) || retained.has(b.id) ||
          [...pending].some(([id, direction]) => id !== a.id && id !== b.id && retained.get(id) !== direction)) continue;
      // Keep specialized hosts and existing slot boundaries in their own domains.
      const byId = new Map(builder.tokens.map(t => [t.id,t]));
      const kind = [...walk(builder.top.root)].find(n => n.id === byId.get(a.id).owner)?.kind;
      if (kind !== originalOwners.get(fence.owner)?.kind ||
          source.tokens.some(t => ['separator','comparison','logical','decimal'].includes(t.role) &&
            byId.get(t.id)?.role !== t.role)) continue;
      if (winner) return { deferred: 'Равноправные совместные перестроения' };
      winner = { builder, bindings: [...bindings], gap, depth };
    }
    return winner;
  }
  transferBoundary(zone) {
    const { direction, fence, causes } = zone;
    const projection = this.projection();
    const options = this.boundaryOffers(zone, projection, this.builder);
    if (options.length > this.registry.limits.interpretations) {
      this.addressOverflow = true;
      this.log({type:'WAIT_ADDRESS',reason:'Бюджет потенциальных адресов',count:options.length});
      return false;
    }
    if (!options.some(o => o.scope === zone.owner || o.scope === fence.owner)) return false;
    const rightward = direction === 'right';
    const opening = rightward ? causes[0] : fence.open.id;
    const closing = rightward ? fence.close.id : causes[0];
    const released = rightward ? fence.open.id : fence.close.id;
    const byId = new Map(this.tokens.map(t => [t.id, t]));
    const open = byId.get(opening), close = byId.get(closing), free = byId.get(released);
    if (!this.compatiblePair(open, close)) return false;
    const prefix = fence.open.ancestors.slice(0, -1).reverse().map(id => projection.ranges.get(id))
      .find(range => range.start < fence.open.start && range.end === fence.close.end);
    const stop = rightward && zone.quantitySlotEnd !== null && projection.map.find(t => t.start >= zone.quantitySlotEnd);
    const start = prefix?.ids[0] || fence.open.id;
    const displaced = rightward ? new Set() : new Set(this.draftZones(projection)
      .filter(z => z.direction === 'left' && z.fence?.owner === fence.owner)
      .flatMap(z => z.causes));
    const tokens = this.tokens.map(t => {
      if (t.id === released && stop) return { ...t, rightStop: stop.id };
      if (t.id === released && !rightward) return {
        ...t, leftStart: start, leftGlyph: open.char
      };
      return displaced.has(t.id) ? { ...t, leftStart: start } : t;
    });
    const bindings = new Map([[closing, opening]]);
    if (!rightward) bindings.set(released, null);
    const builder = this.replayPairs(this.builder, bindings, tokens);
    if (!builder) return false;
    if (stop && builder.replayRevisions.some(r => r.law === 'unit.continuation' &&
        !this.builder.replayRevisions?.some(x => x.law === r.law && x.id === r.id))) return false;
    const newWait = builder.obligations().find(o => o.direction === direction && o.causes[0] === free.id);
    if (!newWait) return false;
    const cause = this.patches.findLast(p => p.waitingFor === causes[0] || p.added.includes(causes[0]));
    if (cause) {
      const prior = {};
      for (const t of this.tokens) if ([closing,released,...displaced].includes(t.id))
        prior[t.id] = {pairedWith:t.pairedWith,leftStart:t.leftStart,leftGlyph:t.leftGlyph,rightStop:t.rightStop};
      (cause.transfers ??= []).push({direction, released, waiting:causes[0], prior,
        open:fence.open.id, close:fence.close.id, opening, closing});
      cause.waitingFor = released;
      cause.originalBoundary ||= causes[0];
      cause.priorBindings ||= {};
      for (const [id, binding] of Object.entries(prior)) cause.priorBindings[id] ??= binding;
    }
    this.install(builder);
    this.log({ type: 'RESOLVE_FOCUS', outcome: 'TRANSFER_PAIR', direction, opening, closing, released });
    return true;
  }
  restoreTransfer(from, to) {
    // Retrace only live transfers. Old partners may have been edited or committed.
    if (!this.patches.some(p => p.transfers?.length)) return null;
    const projection = this.projection();
    const byId = new Map(projection.map.map(t => [t.id,t]));
    for (const patch of this.patches.slice().reverse()) {
      const step = patch.transfers?.at(-1);
      if (!step || step.released !== patch.waitingFor) continue;
      const a = byId.get(step.open), b = byId.get(step.close);
      if (!a || !b || byId.get(step.closing)?.pairedWith !== step.opening) continue;
      const right = step.direction === 'right';
      if (!(right ? from >= b.end && to <= b.start : from <= a.start && to >= a.end)) continue;
      if (!this.builder.obligations().some(o => o.direction === step.direction && o.causes[0] === step.released)) continue;
      const tape = this.tokens.map(t => step.prior[t.id] ? {...t,...step.prior[t.id]} : t);
      const {builder} = this.assemble(tape,new Set());
      if (this.invariant(builder) || builder.tokens.length !== this.tokens.length ||
          !this.preservesReplay(this.builder,builder,new Set([step.closing,step.released])) ||
          !builder.tokens.some(t => t.id === step.close && t.pairedWith === step.open) ||
          !builder.obligations().some(o => o.direction === step.direction && o.causes[0] === step.waiting)) continue;
      patch.transfers.pop();
      patch.waitingFor = step.waiting;
      this.install(builder);
      this.log({type:'RESOLVE_FOCUS',outcome:'RESTORE_PAIR',opening:step.open,closing:step.close});
      return right ? b.start : a.end;
    }
    return null;
  }
  transferAlong(from, to) {
    if (from === to) return false;
    const rightward = to > from, direction = rightward ? 'right' : 'left';
    let cursor = from, transferred = false;
    for (let pass = 0; pass < this.registry.limits.depth; pass++) {
      const restored = this.restoreTransfer(cursor,to);
      if (restored !== null) { cursor = restored; transferred = true; continue; }
      const zones = this.draftZones(this.projection()).filter(z => {
        if (z.direction !== direction || !z.fence || cursor < z.maximum.start || cursor > z.maximum.end) return false;
        return rightward ? to >= z.fence.close.end : to <= z.fence.open.start;
      });
      const edge = z => rightward ? z.fence.close.end : -z.fence.open.start;
      zones.sort((a,b) => edge(a) - edge(b) || (rightward ? b.content.start - a.content.start : a.content.end - b.content.end));
      const nearest = zones.find(z => !this.addressOverflow && this.transferBoundary(z));
      if (!nearest) break;
      cursor = Math.abs(edge(nearest));
      transferred = true;
    }
    return transferred;
  }
