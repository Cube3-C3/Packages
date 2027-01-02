  unwrapSelection(start,end){
    const p=this.projection(),plan=this.unwrapSelectionPlan(start,end,p);
    if(!plan)return this.view();
    const from=this.tokenIndex(plan.start,p.entries),to=this.tokenIndex(plan.end,p.entries),body=p.entries.slice(from+1,to-1);
    // Keep an explicit separation when releasing an implicit product.
    // In particular, 2(3) must not fuse into the number 23.
    const semantic=t=>t.origin!=='AUTO';
    const original=p.entries.filter(t=>t.id!==plan.open&&t.id!==plan.close);
    const expected=original.filter(semantic).map(t=>t.id);
    const validate=builder=>{
      const q=this.projection(builder);
      return this.valid(builder)&&!q.entries.some(t=>t.id===plan.open||t.id===plan.close)&&
        q.entries.filter(semantic).map(t=>t.id).join('|')===expected.join('|')&&
        (!this.fractionShells||p.map.filter(t=>t.autoGroup?.mandatory).every(t=>q.map.some(m=>m.id===t.id)));
    };
    let replacement=body;
    const nodes=[...walk(this.tree)];
    const implicit=nodes.some(n=>n.kind==='binod'&&n.meta.implicit&&n.parts.some((part,i)=>part.id===plan.owner&&isNode(n.parts[i-1])));
    const after=nodes.some(n=>n.kind==='binod'&&n.meta.implicit&&n.parts.some((part,i)=>part.id===plan.owner&&isNode(n.parts[i+1])));
    if(implicit)replacement=[this.fresh('*','AUTO',plan.open),...replacement];
    if(after)replacement=[...replacement,this.fresh('*','AUTO',plan.close)];
    // Releasing the sole authored denominator barrier exposes a bare
    // division chain again. Reuse the same left-associative rotation.
    const slot=nodes.find(n=>n.parts[0]?.autoGroup?.mandatory&&n.parts[0].autoGroup.kind==='denominator'&&n.parts[1]?.id===plan.owner);
    const rotate=slot?[slot.parts[0].autoGroup.operator]:[];
    return this.replace(plan.start,plan.end,replacement.map(t=>t.char).join(''),'USER',plan.owner,replacement,{caretAnchor:replacement.at(-1)?.id,leave:true,validate,rotate});
  }
  wrapSelection(start,end,kind) {
    if(!['group','module','root'].includes(kind))return this.view();
    const p=this.projection(),plan=this.selectionOperands(start,end,p);
    if(!plan||kind!=='group'&&plan.level==='logic')return this.view();
    const from=this.tokenIndex(plan.start,p.entries),to=this.tokenIndex(plan.end,p.entries),source=p.entries;
    const crossing=new Set();
    if(this.fractionShells){
      const inside=new Set(source.slice(from,to).map(t=>t.id)),pairs=new Map();
      for(const t of source)if(t.autoGroup?.mandatory){
        const key=t.autoGroup.id,rec=pairs.get(key)||{operator:t.autoGroup.operator,count:0};
        if(inside.has(t.id))rec.count++;pairs.set(key,rec);
      }
      for(const q of pairs.values())if(q.count===1)crossing.add(q.operator);
    }
    const retain=t=>!t.autoGroup?.mandatory||!crossing.has(t.autoGroup.operator);
    const body=source.slice(from,to).filter(retain);
    const open=kind==='module'?'|':'(',close=kind==='module'?'|':')';
    const frame=pairedFrame(open,close,body,(char,side)=>{
      const t=this.fresh(char,'USER',plan.owner);
      if(kind!=='root'||plan.quantity){
        const type=kind==='root'?'group':kind;
        t.choice=type+'.'+(side==='left'?(type==='group'&&plan.implicit?'implicit-open':'open'):'close');
      }
      return t;
    });
    const first=frame[0],last=frame.at(-1);
    let replacement=frame;
    if(kind==='root'){
      if(plan.quantity){
        // Registered quantity scalars exclude function nodes. A unary
        // radical enclosed as a scalar stays inside the same quantity.
        const radicand=[this.fresh('√','USER',plan.owner),...frame];
        replacement=pairedFrame('(',')',radicand,(char,side)=>{
          const t=this.fresh(char,'USER',plan.owner);
          t.choice='group.'+(side==='left'?(plan.implicit?'implicit-open':'open'):'close');
          return t;
        });
      }else frame.unshift(...Array.from('root',c=>this.fresh(c,'USER',plan.owner)));
    }
    const combined=[...source.slice(0,from).filter(retain),...replacement,...source.slice(to).filter(retain)];
    const semantic=t=>!this.fractionShells||!t.autoGroup?.mandatory;
    const expected=combined.filter(semantic).map(t=>t.id);
    const validate=builder=>{
      const q=this.projection(builder),actual=q.entries.filter(semantic);
      if(actual.length!==expected.length||actual.some((t,i)=>t.id!==expected[i]))return false;
      const wrapped=[...walk(builder.top.root)].find(n=>n.parts.some(t=>t.id===first.id&&t.role==='open')&&n.parts.some(t=>t.id===last.id&&t.role==='close'));
      if(!wrapped||!builder.complete(wrapped)||
        !(kind==='root'?(plan.quantity?wrapped.kind==='expression'&&wrapped.meta.grouped:wrapped.kind==='argument_list'):kind==='group'?wrapped.kind===(plan.level==='logic'?'collection':'expression')&&wrapped.meta.grouped:wrapped.kind==='unod'&&wrapped.meta.position==='circumfix'))return false;
      if(plan.quantity){
        const old=[...walk(this.tree)].find(n=>n.id===plan.quantity);
        const unit=children(old).find(n=>['unit_name','compound_unit'].includes(n.kind));
        const ids=[...characters(unit)].map(t=>t.id).join('|');
        // The new wrapper must actually belong to the scalar of the
        // quantity with precisely the original dimension tokens.
        return [...walk(builder.top.root)].some(n=>{
          if(n.kind!=='quantity'||!builder.complete(n))return false;
          const u=children(n).find(k=>['unit_name','compound_unit'].includes(k.kind)),scalar=children(n).find(k=>k!==u);
          return u&&[...characters(u)].map(t=>t.id).join('|')===ids&&[...walk(scalar)].some(k=>k.id===wrapped.id);
        });
      }
      return true;
    };
    // Preserve original selection in Undo; insert a single paired transaction.
    if(crossing.size)return this.replace(0,p.text.length,combined.map(t=>t.char).join(''),'USER',plan.owner,combined,{caretAnchor:last.id,leave:true,validate});
    return this.replace(plan.start,plan.end,replacement.map(t=>t.char).join(''),'USER',plan.owner,replacement,{caretAnchor:replacement.at(-1).id,leave:true,validate});
  }
