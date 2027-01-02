  const {content,formula}=field;
  const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  // REPLACE allocates new token IDs. Keep surviving IDs first, then match
  // the remaining glyphs in source order, including painted SVG fences.
  function frame(f){
    const points=visualSnapshot(f);
    for(const {svg,anchor} of f.enclosureInk||[])svg.dataset.sign=anchor.getAttribute('data-fence')||'';
    return points;
  }
  function correspond(before,after){
    const rest=new Map(before),mapped=new Map(),bins=new Map();
    const key=p=>p.part?p.part+p.node.dataset.sign:p.rule?'rule':'text:'+p.text;
    for(const [id,p] of after){
      const q=rest.get(id);
      if(q&&key(q)===key(p)){mapped.set(id,q);rest.delete(id)}
    }
    for(const q of rest.values()){
      const k=key(q);if(!bins.has(k))bins.set(k,[]);bins.get(k).push(q);
    }
    for(const [id,p] of after)if(!mapped.has(id)){
      const q=bins.get(key(p))?.shift();if(q)mapped.set(id,q);
    }
    return mapped;
  }
