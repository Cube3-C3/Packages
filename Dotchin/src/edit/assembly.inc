  assemble(tokens, incoming = new Set(), settle = false, strict = new Set()) {
    const sources = new Set(tokens.flatMap(t => [t.id, ...sourceSymbols(t).map(s => s.id)]));
    const families=new Map();
    if(this.fractionShells)for(const t of tokens)if(t.autoGroup?.mandatory){
      const id=t.autoGroup.operator;families.set(id,(families.get(id)||0)+1);
    }
    const retained = tokens.filter((t,i) => {
      // A synthesized product belongs to the contact between two factors.
      // Replay will recreate it if the edited neighbours still require it.
      const link=t.productLink;
      if(link&&t.fractionJoin&&t.char==='*'&&
         (!this.sameProductContact(t,tokens,i)||!link.operators.some(id=>sources.has(id))))return false;
      const group = t.autoGroup;
      if(this.fractionShells&&group?.mandatory&&families.get(group.operator)!==6)return false;
      return !group || sources.has(group.operator) && (group.kind !== 'unary' || sources.has(group.trigger));
    });
    const live = new Set(retained.map(t => t.id));
    const input = retained.map(t => {
      const group = t.autoGroup;
      if (group?.side !== 'right' || live.has(t.pairedWith) || !live.has(group.id)) return t;
      return {...t, pairedWith:group.id, leftStart:null, leftGlyph:null};
    });
    let primary = this.replay(input, incoming, settle, strict);
    const refusion = this.unaryRefusionGroups(primary.builder);
    if (refusion.size) primary = this.replay(input.filter(t => !refusion.has(t.autoGroup?.id)),incoming,settle,strict);
    if ([...primary.results.values()].some(step => !step.admitted) || primary.builder.replayBudgetExhausted) return primary;
    const decorated = this.signedOperandGroups(primary.builder);
    if (!decorated.added.size) return this.fractionShells?this.decorateFractionShells(primary,incoming,settle,strict):primary;
    const reject = (token, reason, entry = null) => {
      if (incoming.size) primary.results.set(token.id,{token,admitted:false,reason,entry});
      return primary;
    };
    const first = decorated.tokens.find(t => decorated.added.has(t.id));
    if (decorated.tokens.flatMap(sourceSymbols).length > this.registry.limits.sourceTokens)
      return reject(first,'Лимит числа символов');
    const replay = this.replay(decorated.tokens, new Set([...incoming, ...decorated.added]), settle, strict);
    const failed = [...replay.results.values()].find(step => !step.admitted);
    if (failed) return reject(failed.token,failed.reason,failed.entry);
    const violation = this.invariant(replay.builder);
    return violation ? reject(first,violation) : this.fractionShells?this.decorateFractionShells(replay,incoming,settle,strict):replay;
  }
  decorateFractionShells(primary,incoming,settle,strict){
    const b=primary.builder,openings=new Map(),closings=new Map(),added=new Set(),promoted=new Set();
    const existing=new Set(b.tokens.filter(t=>t.autoGroup?.kind==='fraction-shell').map(t=>t.autoGroup.operator));
    const insert=(index,id,t)=>{const a=index.get(id)||[];a.push(t);index.set(id,a);added.add(t.id);};
    const pair=(op,kind,first,last)=>{
      const [l,r]=pairedFrame('(',')',[],(char,side)=>({id:'fraction_'+op.id+'_'+kind+'_'+side,char,origin:'AUTO',cause:op.id}),{kind,operator:op.id,mandatory:true});
      insert(openings,first.id,l);insert(closings,last.id,r);
    };
    const promote=(n,op,kind)=>{
      const a=n?.parts?.[0],z=n?.parts?.at(-1);
      if(op.origin==='TASK'&&a?.origin==='TASK'&&a.char==='('&&z?.pairedWith===a.id&&n.meta.grouped){
        for(const [token,side] of [[a,'left'],[z,'right']]){
          token.origin='AUTO';
          token.autoGroup={kind,operator:op.id,id:a.id,side};
        }
        z.spatialFence=true;
      }
      if(a?.autoGroup?.kind!==kind||a.autoGroup.operator!==op.id||z?.pairedWith!==a.id)return false;
      promoted.add(a.id);promoted.add(z.id);return true;
    };
    for(const n of walk(b.top.root)){
      if(n.kind!=='binod')continue;
      for(let i=1;i<n.parts.length-1;i++){
        const op=n.parts[i],left=n.parts[0],right=n.parts[i+1];
        if(!divisionSign(op)||existing.has(op.id)||!isNode(left)||!isNode(right)||
          n.parts.slice(0,i+2).some(p=>p?.hole||isNode(p)&&!b.complete(p)))continue;
        // A naked leading sign owns the whole new fraction. An explicitly
        // grouped signed numerator is already a different operand.
        const first=signedPrefix(left)&&i===1?left.parts[1]:left;
        const a=[...characters(first)][0],z=[...characters(right)].at(-1),d=[...characters(right)][0],prev=[...characters(n.parts[i-1])].at(-1);
        if(!a||!z||!d||!prev)continue;
        pair(op,'fraction-shell',a,z);
        if(!(i===1&&promote(left,op,'numerator')))pair(op,'numerator',a,prev);
        if(!promote(right,op,'denominator'))pair(op,'denominator',d,z);
      }
    }
    if(!added.size)return this.explicitFractionProducts(primary,incoming,settle,strict);
    const positions=new Map(b.tokens.map((t,i)=>[t.id,i])),span=new Map();
    for(const [id,ts] of openings)for(const t of ts)span.set(t.autoGroup.id,{left:positions.get(id),right:0});
    for(const [id,ts] of closings)for(const t of ts)span.get(t.autoGroup.id).right=positions.get(id);
    // For equal spans the parent lane wraps the child fraction shell.
    // Open the lane first and close it last, as in incremental assembly.
    const rank=t=>t.autoGroup.kind==='fraction-shell'?1:0;
    const tokens=b.tokens.flatMap(t=>[...(openings.get(t.id)||[]).sort((a,b)=>span.get(b.autoGroup.id).right-span.get(a.autoGroup.id).right||rank(a)-rank(b)),promoted.has(t.id)?{...t,autoGroup:{...t.autoGroup,mandatory:true}}:t,...(closings.get(t.id)||[]).sort((a,b)=>span.get(b.autoGroup.id).left-span.get(a.autoGroup.id).left||rank(b)-rank(a))]);
    const reject=reason=>{if(incoming.size){const token=tokens.find(t=>added.has(t.id));primary.results.set(token.id,{token,admitted:false,reason});}return primary;};
    if(tokens.flatMap(sourceSymbols).length>this.registry.limits.sourceTokens)return reject('Лимит числа символов');
    const trial=this.replay(tokens,new Set([...incoming,...added]),settle,strict);
    if([...trial.results.values()].some(t=>!t.admitted))return reject('Не удалось собрать оболочку дроби');
    const violation=this.invariant(trial.builder);
    if(violation)return reject(violation);
    const reassociated=this.reassociateFractionPrefix(trial,incoming,settle,strict);
    if([...reassociated.results.values()].some(t=>!t.admitted))return reassociated;
    return this.explicitFractionProducts(reassociated,incoming,settle,strict);
  }
  // An incoming division before an ungrouped fraction continues its
  // left-associative chain. Rotate only the owned pairs, never authored groups.
  reassociateFractionPrefix(primary,incoming,settle,strict,forced=[]){
    let current=primary;
    const ids=current.builder.tokens.filter(t=>divisionSign(t)&&(forced.includes(t.id)||incoming.has(t.id)&&t.fractionPrepend)).map(t=>t.id);
    const unwrap=(n,kind,id=null)=>n?.kind==='expression'&&n.meta.grouped&&n.parts.length===3&&
      n.parts[0]?.autoGroup?.mandatory&&n.parts[0].autoGroup.kind===kind&&
      (!id||n.parts[0].autoGroup.operator===id)&&n.parts[2]?.pairedWith===n.parts[0].id?n.parts[1]:null;
    const read=n=>{
      const body=unwrap(n,'fraction-shell'),op=body?.parts?.[1];
      if(body?.kind!=='binod'||body.parts.length!==3||!divisionSign(op)||n.parts[0].autoGroup.operator!==op.id)return null;
      const up=body.parts[0],down=body.parts[2],left=unwrap(up,'numerator',op.id),right=unwrap(down,'denominator',op.id);
      return left&&right?{n,op,up,down,left,right}:null;
    };
    const tokens=n=>[...characters(n)],wrap=(n,body)=>[n.parts[0],...body,n.parts.at(-1)];
    const build=(f,left,right)=>wrap(f.n,[...wrap(f.up,left),f.op,...wrap(f.down,right)]);
    for(const id of ids){
      const b=current.builder,source=b.tokens;
      const node=[...walk(b.top.root)].find(n=>n.parts[0]?.autoGroup?.kind==='fraction-shell'&&n.parts[0].autoGroup.operator===id);
      const fresh=read(node),old=read(fresh?.right);
      if(!fresh||!old)continue;
      // Descend only through the numerator spine of a plain fraction.
      // A user group, exponent, radical or other operand stops the descent.
      const prepend=f=>{
        const nested=read(f.left);
        const left=nested?prepend(nested):build(fresh,tokens(fresh.left),tokens(f.left));
        return build(f,left,tokens(f.right));
      };
      const replacement=prepend(old),members=tokens(node),first=source.findIndex(t=>t.id===members[0].id);
      const reject=()=>{current.results.set(id,{token:fresh.op,admitted:false,reason:'Не удалось перестроить цепочку дробей'});return current;};
      if(first<0||source.slice(first,first+members.length).some((t,i)=>t.id!==members[i].id))return reject();
      const semantic=ts=>ts.filter(t=>!t.autoGroup?.mandatory).map(t=>t.id).join('|');
      if(semantic(members)!==semantic(replacement)||replacement.length!==members.length||
        new Set(replacement.map(t=>t.id)).size!==members.length||
        members.some(t=>!replacement.some(r=>r.id===t.id)))return reject();
      const trial=this.replay([...source.slice(0,first),...replacement,...source.slice(first+members.length)],incoming,settle,strict);
      if([...trial.results.values()].some(t=>!t.admitted)||this.invariant(trial.builder))return reject();
      current=trial;
    }
    return current;
  }
  // An implicit product touching a complete fraction is written explicitly.
  // Keep the automatically inserted sign distinguishable from authored '*'.
  explicitFractionProducts(primary,incoming,settle,strict){
    const b=primary.builder,joins=new Map(),added=new Set();
    const fraction=n=>{
      if(!isNode(n))return false;
      if(n.kind==='expression'&&n.meta.grouped){
        if(n.parts[0]?.autoGroup?.kind==='fraction-shell')return n.parts[0].autoGroup.operator;
        const body=n.parts.filter(isNode);return body.length===1&&fraction(body[0]);
      }
      return false;
    };
    for(const n of walk(b.top.root)){
      if(n.kind!=='binod'||!n.meta.implicit)continue;
      for(let i=1;i<n.parts.length;i++){
        const a=n.parts[i-1],z=n.parts[i];
        if(!isNode(a)||!isNode(z)||!b.complete(a)||!b.complete(z))continue;
        const operators=[fraction(a),fraction(z)].filter(Boolean);
        if(!operators.length)continue;
        const l=[...characters(a)].at(-1),r=[...characters(z)][0];if(!l||!r||joins.has(r.id))continue;
        const token={id:'fraction_join_'+l.id+'_'+r.id,char:'*',origin:'AUTO',cause:r.id,fractionJoin:true,productLink:{left:l.id,right:r.id,operators}};
        joins.set(r.id,token);added.add(token.id);
      }
    }
    if(!added.size)return this.mixedFractionGroups(primary,incoming,settle,strict);
    const tokens=b.tokens.flatMap(t=>joins.has(t.id)?[joins.get(t.id),t]:[t]);
    const reject=reason=>{if(incoming.size){const token=joins.values().next().value;primary.results.set(token.id,{token,admitted:false,reason});}return primary;};
    if(tokens.flatMap(sourceSymbols).length>this.registry.limits.sourceTokens)return reject('Лимит числа символов');
    const trial=this.replay(tokens,new Set([...incoming,...added]),settle,strict);
    if([...trial.results.values()].some(t=>!t.admitted)||this.invariant(trial.builder))return reject('Не удалось проявить умножение на дробь');
    return this.mixedFractionGroups(trial,incoming,settle,strict);
  }
  // An integer directly preceding a bare fraction is a mixed number.
  // The implicit plus is a real token; its pair is owned by that join alone.
  mixedFractionGroups(primary,incoming,settle,strict){
    const b=primary.builder,openings=new Map(),closings=new Map(),changes=new Map(),drop=new Set(),added=new Set();
    const integer=n=>n?.kind==='number'&&n.parts.length===1&&n.parts[0]?.kind==='integer'&&b.complete(n);
    const bare=n=>n?.kind==='expression'&&n.meta.grouped&&n.parts[0]?.autoGroup?.kind==='fraction-shell'&&b.complete(n);
    const push=(map,id,t)=>{const a=map.get(id)||[];a.push(t);map.set(id,a);added.add(t.id);};
    for(const n of walk(b.top.root)){
      if(n.kind!=='binod')continue;
      for(let i=1;i<n.parts.length-1;i++){
        const op=n.parts[i];if(!op?.fractionJoin||!['*','+'].includes(op.char))continue;
        const left=n.parts[i-1],right=n.parts[i+1],whole=signedPrefix(left)?left.parts[1]:left;
        const eligible=integer(whole)&&bare(right);
        const revise=(char,mixedJoin,fractionJoin=true)=>({...op,char,mixedJoin,fractionJoin,choice:undefined,choiceOwner:undefined,role:undefined,owner:undefined,address:undefined});
        if(op.mixedJoin&&!eligible){
          // A changed whole part is no longer an integer: return to product.
          // A changed fractional operand remains an explicit sum, with its
          // scope retained, rather than silently changing the operation.
          if(!integer(whole)){changes.set(op.id,revise('*',false));drop.add(op.id);}
          else if(b.complete(right)){
            changes.set(op.id,revise('+',false,false));
            // Once the last division is gone the top-level sum needs no
            // mixed-number frame. Keep grouping under signs and products.
            const top=b.top.root.parts[0];
            if(top?.parts?.[0]?.autoGroup?.operator===op.id&&top.parts[1]===n)drop.add(op.id);
          }
          continue;
        }
        if(op.char!=='*'||!eligible)continue;
        const a=[...characters(whole)][0],z=[...characters(right)].at(-1);if(!a||!z)continue;
        const pair=pairedFrame('(',')',[],(char,side)=>({id:'mixed_'+op.id+'_'+side,char,origin:'AUTO',cause:op.id}),{kind:'mixed-number',operator:op.id});
        push(openings,a.id,pair[0]);push(closings,z.id,pair[1]);
        changes.set(op.id,revise('+',true));
      }
    }
    if(!changes.size)return primary;
    const tokens=b.tokens.filter(t=>!(t.autoGroup?.kind==='mixed-number'&&drop.has(t.autoGroup.operator))).flatMap(t=>[...(openings.get(t.id)||[]),changes.get(t.id)||t,...(closings.get(t.id)||[]).reverse()]);
    const reject=reason=>{if(incoming.size){const token=changes.values().next().value;primary.results.set(token.id,{token,admitted:false,reason});}return primary;};
    if(tokens.flatMap(sourceSymbols).length>this.registry.limits.sourceTokens)return reject('Лимит числа символов');
    const trial=this.replay(tokens,new Set([...incoming,...added,...changes.keys()]),settle,strict);
    if([...trial.results.values()].some(t=>!t.admitted)||this.invariant(trial.builder))return reject('Не удалось собрать смешанное число');
    return trial;
  }
  unaryRefusionGroups(builder) {
    const release = new Set();
    const rule = this.registry.integrations.find(r => r.id === 'unary.plus-minus');
    if (!rule) return release;
    for (const n of walk(builder.top.root)) {
      if (!signedPrefix(n) || n.parts[0].char !== rule.source[0]) continue;
      const child = n.parts[1], opening = child?.parts?.[0], group = opening?.autoGroup;
      const operand = child?.parts?.[1], trigger = operand?.parts?.[0];
      if (group?.kind === 'unary' && group.operator === n.parts[0].id && signedPrefix(operand) &&
          trigger.id === group.trigger && trigger.char === rule.source[1]) release.add(group.id);
    }
    return release;
  }
  signedOperandGroups(builder) {
    const openings = new Map(), closings = new Map(), added = new Set();
    const insert = (index, id, token) => {
      const at = index.get(id) || [];
      at.push(token);
      index.set(id, at);
      added.add(token.id);
    };
    const groupOperand = (operator,operand) => {
      if (!signedPrefix(operand) || !builder.complete(operand)) return;
      const members = [...characters(operand)], sign = operand.parts[0];
      const group = {kind:'unary', operator:operator.id, trigger:sign.id};
      const [left,right] = pairedFrame('(',')',[],(char,side) => ({
        id:`auto_${operator.id}_${sign.id}_${side}`, char, origin:'AUTO', cause:operator.id
      }),group);
      insert(openings,members[0].id,left); insert(closings,members.at(-1).id,right);
    };
    for (const n of walk(builder.top.root)) {
      if (signedPrefix(n)) groupOperand(n.parts[0],n.parts[1]);
      if (n.kind !== 'binod') continue;
      for (let i=1;i<n.parts.length-1;i++) {
        const operator = n.parts[i];
        if (operator?.role !== 'operator' || !['+', '-', '−', '*', '×', '·', ':', '/', '÷', '^'].includes(operator.char)) continue;
        let operand = n.parts[i+1];
        while (productNode(operand)) operand = operand.parts[0];
        if (operator.char === '^' && !['-','−'].includes(operand?.parts?.[0]?.char)) continue;
        groupOperand(operator,operand);
      }
    }
    const tokens = added.size ? builder.tokens.flatMap(t => [...(openings.get(t.id) || []),t,...(closings.get(t.id) || []).reverse()]) : builder.tokens;
    return {tokens,added};
  }
  // One replay kernel. A rule can abandon a specific earlier offer, never a
  // token. Each extra pass adds at least one denial; the depth budget caps it.
