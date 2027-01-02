  autoClose(exitAll = true, position = null) {
    // The external pilot selects a token/address; it cannot mutate a node.
    let rounds = 0;
    while (++rounds < this.registry.limits.depth) {
      const f = this.builder.frame;
      if (f.frameKind === 'arguments' && f.node.meta.implicit && !f.expecting && this.builder.complete(f.root)) {
        this.builder.finishImplicit(f);
        continue;
      }
      let glyph = null, anchor = null;
      if (f.frameKind === 'period' && this.registry.auto.period && digits(f.node).length) { glyph = ')'; anchor = f.node; }
      if (f.frameKind === 'arguments' && this.registry.auto.arguments && !f.expecting && this.builder.complete(f.root) && (children(f.node).length >= (f.node.meta.minArity ?? f.node.meta.arity ?? 1) && children(f.node).length <= (f.node.meta.maxArity ?? f.node.meta.arity ?? 5) && (f.node.meta.arity == null || children(f.node).length === f.node.meta.arity))) { glyph = ')'; anchor = f.node; }
      if (!glyph || this.builder.drafts.some(d => d.choices?.length)) break;
      const range = this.projection().ranges.get(anchor.id);
      if (!exitAll && range && position >= range.start && position <= range.end) break;
      const at = range?.end ?? this.projection().text.length;
      const beforeCount = this.tokens.length;
      this.replace(at, at, glyph, 'AUTO', [...characters(anchor)][0]?.id);
      this.log({ type: 'AUTO', char: glyph, position: at, cause: [...characters(anchor)][0]?.id });
      if (this.tokens.length <= beforeCount) break;
    }
  }
}
