
  proposalsAt(position = this.caret) {
    const b = this.assemble(this.tokens.slice(0,this.tokenIndex(position))).builder;
    return b.offers().map(({law,owner,ownerKind,proposer,role,accepts})=>({law,owner,ownerKind,proposer,role,accepts}));
  }
  // Only fully selected operands or statements, at one structural level. No outward snapping.
  selectionOperands(start,end,p=this.projection()) {
    if(start>=end)return null;
    const candidates=[], allowed=new Set(['number','variable','quantity','function','unod','binod','expression']);
    const logicalKinds=new Set(['relation','collection']);
    const arithmetic=n=>n?.kind==='binod'&&['+','-','−','*','×','·',':','/','÷','^'].includes(n.meta.operator)&&
      !n.meta.grouped&&!n.meta.derived&&n.parts.every(t=>isNode(t)||t?.hole||isToken(t)&&t.role==='operator'&&['+','-','−','*','×','·',':','/','÷','^'].includes(t.char));
    const radical=n=>n?.kind==='unod'&&n.meta.position==='prefix'&&n.parts[0]?.char==='√';
    // Source-ordered arithmetic spine. Only partial transparent branches
    // are opened; complete operands and other block families remain atomic.
    const ghost=n=>this.fractionShells&&n?.kind==='expression'&&n.meta.grouped&&n.parts[0]?.autoGroup?.mandatory;
    const signedFraction=n=>signedPrefix(n)&&ghost(n.parts[1])&&n.parts[1].parts[0]?.autoGroup?.kind==='fraction-shell';
    const spine=function*(n){
      for(const part of n.parts){
        if(isToken(part)&&part.autoGroup?.mandatory)continue;
        if((arithmetic(part)||radical(part)||ghost(part)||signedFraction(part))&&!contained(p.ranges.get(part.id)))yield* spine(part);
        else yield part;
      }
    };
    const contained=r=>r?.ids.length&&r.start>=start&&r.end<=end;
    const add=(a,b,owner,ids,level='math')=>{
      if(a>=b||a<start||b>end)return;
      const slice=p.map.filter(m=>m.end>a&&m.start<b);
      if(!slice.length||slice.some(m=>m.draft||m.start<a||m.end>b)||slice[0].start!==a||slice.at(-1).end!==b)return;
      if(ids&&slice.some(m=>!ids.has(m.id)))return;
      candidates.push({start:a,end:b,owner,level});
    };
    const visit=n=>{
      if(!isNode(n))return;
      const r=p.ranges.get(n.id);
      if(!r?.ids.length||r.end<=start||r.start>=end)return;
      if(logicalKinds.has(n.kind)&&contained(r)&&this.builder.complete(n)){
        add(r.start,r.end,n.id,new Set(r.ids),'logic');return;
      }
      if(allowed.has(n.kind)&&(n.kind!=='expression'||n.meta.grouped)&&contained(r)&&this.builder.complete(n)){
        add(r.start,r.end,n.id,new Set(r.ids));return;
      }
      const logical=n.kind==='collection';
      if(logical||arithmetic(n)||radical(n)||ghost(n)||signedFraction(n)){
        let run=[];
        const flush=()=>{
          if(run.length){const a=p.ranges.get(run[0].id),b=p.ranges.get(run.at(-1).id);add(a.start,b.end,n.id,new Set(r.ids),logical?'logic':'math');}
          run=[];
        };
        for(const part of logical?n.parts:spine(n)){
          if(isNode(part)){
            if((!logical||logicalKinds.has(part.kind))&&contained(p.ranges.get(part.id))&&this.builder.complete(part))run.push(part);
            else {flush();visit(part);}
          }else if(!isToken(part)||part.role!==(logical?'logical':'operator'))flush();
        }
        flush();return;
      }
      // A quantity is atomic across its unit boundary, but its scalar is
      // itself an operand. Never descend into the dimension or across it.
      if(n.kind==='quantity'){
        const scalar=children(n).find(k=>!['unit_name','compound_unit'].includes(k.kind));
        const value=p.ranges.get(scalar?.id);
        if(value&&start>=value.start&&end<=value.end)visit(scalar);
        return;
      }
      if(['number','variable','unit_name','compound_unit','function_name','index_list','domain'].includes(n.kind))return;
      for(const child of children(n))visit(child);
    };
    visit(this.tree);
    // A selected complete statement wins over any internal arithmetic
    // candidate. A partial logical crossing is not an arithmetic operand.
    const logical=candidates.filter(c=>c.level==='logic');
    const crossesLogic=p.map.some(m=>m.end>start&&m.start<end&&['comparison','logical'].includes(m.role));
    if(!logical.length&&crossesLogic)return null;
    const pool=logical.length?logical:candidates;
    const unique=[...new Map(pool.map(c=>[c.start+':'+c.end,c])).values()];
    const maximal=unique.filter(c=>!unique.some(d=>d!==c&&d.start<=c.start&&d.end>=c.end));
    if(maximal.length!==1)return null;
    const plan=maximal[0];
    // An implicit product has adjacent operands without an intervening token.
    // Use its registered implicit-opening law rather than guessing from glyphs.
    const implicit=plan.level==='math'&&[...walk(this.tree)].some(n=>n.kind==='binod'&&n.meta.implicit&&n.parts.some((part,i)=>{
      const prior=n.parts[i-1];
      return isNode(part)&&isNode(prior)&&p.ranges.get(part.id)?.start===plan.start&&p.ranges.get(prior.id)?.end===plan.start;
    }));
    const quantity=[...walk(this.tree)].find(n=>{
      if(n.kind!=='quantity')return false;
      const scalar=children(n).find(k=>!['unit_name','compound_unit'].includes(k.kind)),r=p.ranges.get(scalar?.id);
      return r&&plan.start>=r.start&&plan.end<=r.end;
    });
    return {...plan,implicit,revision:this.revision,...(quantity?{quantity:quantity.id}:{})};
  }
  // A selected authored pair is removable, not its contents. A unique
  // outermost pair is required; disjoint selections are ambiguous.
  unwrapSelectionPlan(start,end,p=this.projection()){
    if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||start>=end||end>p.text.length)return null;
    const plans=[];
    for(const n of walk(this.tree)){
      if(!(n.meta.grouped&&['expression','collection'].includes(n.kind)||n.kind==='unod'&&n.meta.position==='circumfix')||!this.builder.complete(n))continue;
      const a=n.parts.find(t=>t.role==='open'),z=n.parts.findLast(t=>t.role==='close');
      if(!a||!z||z.pairedWith!==a.id||a.autoGroup||z.autoGroup||a.origin==='AUTO')continue;
      const l=p.map.find(t=>t.id===a.id),r=p.map.find(t=>t.id===z.id);
      if(!l||!r||l.start<start||r.end>end||p.map.some(m=>m.draft&&m.start>=l.start&&m.end<=r.end))continue;
      plans.push({start:l.start,end:r.end,owner:n.id,open:a.id,close:z.id,kind:n.kind==='unod'?'module':'group'});
    }
    const outer=plans.filter(a=>!plans.some(b=>a!==b&&b.start<=a.start&&b.end>=a.end));
    return outer.length===1?{...outer[0],revision:this.revision}:null;
  }
