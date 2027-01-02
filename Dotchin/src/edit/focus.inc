  focus(position=this.caret,hint=null,exit=false) {
    const q=this.projection(), oldCaret=this.caret;
    const right=q.map.find(t=>t.start>=position)?.id;
    const left=q.map.findLast(t=>t.end<=position)?.id;
    const inScope = (z, at) => {
      const scope = z.fence ? z.maximum : z.range;
      return at >= scope.start && at <= scope.end;
    };
    this.addressOverflow = false;
    const route=this.builder.fenceRoute,slots=route?.slots;
    if ((slots || route?.gaps) && exit) {
      let full=route.original.slice();
      for (const slot of [...(slots || [])].reverse()) {
        const local=this.assemble(slot.body,new Set(),true).builder;
        const pending=new Set(local.obligations().flatMap(o=>o.causes));
        const retained=slot.body.filter(t=>!pending.has(t.id) && !(t.origin==='AUTO' && pending.has(t.cause)));
        if (retained.length) full.splice(slot.at,slot.source.length,...retained);
      }
      const ends=(slots || []).map(s=>route.original[s.at+s.source.length]?.id).filter(Boolean);
      let settled=this.validateFenceTape(full,new Set(),true,false,ends);
      // Keep compatible deletions even if another sign is mandatory.
      for (const {sign} of route.gaps || []) {
        const next=full.filter(t=>t.id!==sign.id && t.autoGroup?.operator!==sign.id);
        const trial=this.validateFenceTape(next,new Set(),true,false,ends);
        if (trial) { full=next; settled=trial; }
      }
      if (settled) this.install(settled.builder);
    }
    const joint = !slots && !route?.gaps && this.jointBoundaryReplay(this.builder, [oldCaret, position], q);
    if (joint?.builder) {
      this.install(joint.builder);
      this.log({type:'RESOLVE_FOCUS', outcome:'JOINT_PAIRS', bindings:joint.bindings});
    } else if (joint?.deferred) {
      this.log({type:'RESOLVE_FOCUS', outcome:'WAIT_ADDRESS', reason:joint.deferred});
    } else if (!slots && !route?.gaps) {
      const exited = this.draftZones(q).filter(z => exit || inScope(z, oldCaret) && !inScope(z, position));
      const transferred = !exit && this.transferAlong(oldCaret, position);
      if (!this.addressOverflow && !transferred && (exit || exited.length)) this.resolve(exited, position, exit);
    }
    const live=this.projection(), r=live.map.find(t=>t.id===right),l=live.map.find(t=>t.id===left);
    this.caret=this.selectionEnd=r?.start ?? l?.end ?? Math.min(position,live.text.length);
    this.focusHint=hint; this.lastAddress=this.addressAt(this.caret,hint); return this.view();
  }
