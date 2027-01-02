  view() {
    const p=this.projection(), zones=this.draftZones(p);
    const causes=new Set(zones.flatMap(z=>z.causes));
    const states={symbols:p.map.map(m=>({id:m.id,state:m.draft||causes.has(m.id)?'draft':'chill',owner:m.owner,role:m.role})),
      blocks:[...walk(this.tree)].map(n=>({id:n.id,kind:n.kind,state:this.builder.complete(n)?'chill':'draft'})),zones};
    const powerRedistributions = Array.from(walk(this.tree), redistributeQuantityPower).filter(Boolean);
    const spatial=this.spatialAddress(p), fractionRoute=this.fractionRoute(p);
    return {...p,conditions:[...this.conditions],logicalDraft:this.logicalDraft?.word??null,semanticTree:distributeSigns(this.tree),states,powerRedistributions,spatial,fractionShells:this.fractionShells,fractionRoute,fractionAddress:this.fractionAddress(p,fractionRoute),caretExit:this.spatialExit(spatial,this.caret,this.selectionEnd,p),simplifiedArguments:this.simplifiedArguments,addressOverflow:!!this.addressOverflow,metrics:{...this.metrics},potentialAddresses:zones.filter(z=>z.direction).flatMap(z=>{const id=z.causes[0], t=p.map.find(m=>m.id===id); return this.boundaries.draftPartners(t.char,this.boundaries.partnershipContext(this,t.start,{root:id})).filter(o=>o.side===t.role).map(o=>({id,scope:o.scope,level:o.level,law:o.law,requires:o.requires}));}),confirmed:this.confirmed,tree:this.tree,complete:this.complete&&!this.logicalDraft,drafts:this.builder.drafts,obligations:zones,
      rollback:this.patches.findLast(p=>p.removed.length||p.disrupted.length)||null,rejection:this.lastRejection,
      caret:this.caret,selectionEnd:this.selectionEnd,selectionBackward:this.selectionEnd>this.caret&&!!this.selectionBackward,address:this.lastAddress,revision:this.revision,
      replay:{revisions:this.builder.replayRevisions||[],cap:this.builder.replayBudgetExhausted||false}};
  }
