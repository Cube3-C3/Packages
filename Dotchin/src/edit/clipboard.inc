  clipboardText(start, end) {
    const p=this.projection(),ghosts=this.mixedGhosts(p);
    // A partial copy cannot carry an unmatched mixed fence or a leading
    // implicit plus. The entire sum still serializes with its grouping.
    const omit=new Set();
    for(const m of [...ghosts.openings,...ghosts.closings]){
      const mate=p.map.find(t=>t.id===m.pairedWith);
      if(mate&&(mate.start<start||mate.end>end))omit.add(m.id);
    }
    for(const join of ghosts.joins)if(start===join.start||end===join.end)omit.add(join.id);
    const entries=omit.size?p.entries.filter(t=>!omit.has(t.id)):p.entries;
    return Editor.rangeText({...p,entries,tree:this.tree},start,end,this.registry);
  }
  static rangeText({entries,map,tree},start,end,rules=registry) {
    const selected = new Set(map.filter(token => token.start >= start && token.end <= end).map(token => token.id));
    const omit = new Set();
    const fractionFences = new Set(['fraction-shell', 'numerator', 'denominator', 'fraction-factor']);
    const generatedPair = node => {
      if (node.kind !== 'expression' || node.parts.length !== 3 || !node.meta.closed) return null;
      const [open, body, close] = node.parts;
      return isNode(body) && open.char === '(' && close.char === ')' &&
        fractionFences.has(open.autoGroup?.kind) && close.pairedWith === open.id
        ? {open,body,close} : null;
    };
    const needsScope = (node, parent, index) => {
      if (node.kind !== 'binod' || !parent) return false;
      const contacts = parent.parts.filter(part => part.role === 'operator' && selected.has(part.id));
      if (parent.meta.implicit || parent.meta.implicitGaps?.length) {
        const adjacent = [parent.parts[index - 1], parent.parts[index + 1]];
        if (adjacent.some(part => isNode(part) && Array.from(characters(part)).some(token => selected.has(token.id)))) return true;
      }
      if (!contacts.length) return false;
      if (parent.kind === 'unod') return parent.meta.position !== 'circumfix';
      if (parent.kind !== 'binod') return false;
      const priority = node.meta.priority ?? rules.arithmetic[node.meta.operator]?.priority;
      const outer = parent.meta.priority ?? rules.arithmetic[parent.meta.operator]?.priority;
      return priority < outer || priority === outer &&
        (rules.arithmetic[parent.meta.operator]?.associativity === 'right' ? index === 0 : index > 0);
    };
    const visit = (node, parent = null, index = 0) => {
      // Consecutive system pairs around the same operand contribute at most
      // one textual pair. The receiving editor rebuilds its own scaffolding.
      const pairs = [];
      for (let pair = generatedPair(node); pair; pair = generatedPair(node)) {
        pairs.push(pair);
        node = pair.body;
      }
      const keep = needsScope(node,parent,index) && pairs.find(pair => selected.has(pair.open.id) && selected.has(pair.close.id));
      for (const pair of pairs) if (pair !== keep) {
        omit.add(pair.open.id);
        omit.add(pair.close.id);
      }
      node.parts.forEach((part,i) => {if (isNode(part)) visit(part,node,i);});
    };
    visit(tree);
    return entries.filter(token => selected.has(token.id) && !omit.has(token.id)).map(token => token.char).join('');
  }
