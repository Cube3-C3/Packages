class Editor {
  #editNavigation = null;

  constructor({registry = defaultRegistry,cache = true,simplifiedArguments = false,fractionShells=false} = {}) {
    this.fractionShells=!!fractionShells;
    this.cacheEnabled = cache; this.prefixes = []; this.metrics = {passes:0,events:0,reused:0};
    this.boundaries = new BoundaryAddresses(); this.boundaries.R = registry;
    this.registry = registry; this.caret = this.selectionEnd = this.revision = 0;
    this.history = []; this.future = []; this.journal = []; this.patches = []; this.conditions = [];
    this.lastRejection = this.focusHint = this.spatial = null;
    this.simplifiedArguments = !!simplifiedArguments;
    this.install(new Assembler(registry));
  }
  fresh(char, origin, cause) { return {id: `s${++serial}`, char, origin, cause, createdAt: this.revision + 1}; }
  snapshot() { return clone({conditions:this.conditions,confirmed:this.confirmed,tokens:this.tokens, caret:this.caret, selectionEnd:this.selectionEnd, patches:this.patches, spatial:this.spatial, fractionCursor:this.fractionCursor||null, selectionBackward:this.selectionBackward}); }
  restore(s) {
    Object.assign(this,{conditions:[]}, clone(s)); this.lastRejection = this.focusHint = null;
    this.install(this.assemble(this.tokens).builder);
  }
  #navigation() {
    const {caret,selectionEnd,selectionBackward,spatial,fractionCursor,focusHint,lastAddress,addressOverflow} = this;
    return {caret,selectionEnd,selectionBackward,spatial,fractionCursor,focusHint,lastAddress,addressOverflow};
  }
  historyEntry(navigation = this.#navigation()) {
    // History retains the accepted assembly, including unfinished proposals
    // and lane ownership. Replaying text alone can settle a waiting name.
    const {top,stack,tokens,drafts,denied,revisions,blocked,replayRevisions,replayBudgetExhausted,fenceRoute} = this.builder;
    return clone({navigation, conditions:this.conditions, confirmed:this.confirmed, patches:this.patches,
      assembly:{top,stack,tokens,drafts,denied,revisions,blocked,replayRevisions,replayBudgetExhausted,fenceRoute}});
  }
  #restoreHistory({navigation,conditions=[],confirmed,patches,assembly}) {
    Object.assign(this,navigation,{conditions,confirmed,patches,lastRejection:null});
    this.install(Object.assign(new Assembler(this.registry),assembly));
    this.lastAddress=this.addressAt(this.caret,this.focusHint);
  }
  record(s) { this.history.push(s); if (this.history.length > 120) this.history.shift(); this.future = []; }
  log(entry) { this.journal.push(entry); if (this.journal.length > 160) this.journal.shift(); }
  valid(b) { return !b.tokens.length || b.complete(b.top.root) && !b.obligations().length; }
  install(b) {
    this.builder = b; this.tree = b.top.root; this.tokens = b.tokens; this.complete = this.valid(b);
    this.integerStamp = this.cacheEnabled && this.complete && this.tree.parts.length===1 &&
      this.tree.parts[0]?.kind==='number' && this.tree.parts[0].parts.length===1 &&
      b.top.last===this.tree.parts[0] && b.stack.length===1 && !b.fenceRoute &&
      this.tokens.every(t=>/^[0-9]$/.test(t.char)&&!t.hint&&!t.choice&&!t.integration)
      ? registryKey(this.registry) : null;
    if (this.complete) { this.patches = []; this.confirmed = clone({tree:this.tree,tokens:this.tokens}); }
    this.revision++;
    const length = this.tokens.reduce((n,t)=>n+t.char.length,0);
    this.caret = Math.min(this.caret,length);
    this.selectionEnd = Math.max(this.caret,Math.min(this.selectionEnd,length));
    this.lastAddress = this.addressAt(this.caret);
  }
  sameProductContact(t,tokens,i) {
    const link=t.productLink;
    return !link || !t.fractionJoin || t.char!=='*' ||
      tokens[i-1]?.id===link.left && tokens[i+1]?.id===link.right;
  }
