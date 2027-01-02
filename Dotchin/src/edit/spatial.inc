  inputSpatial(text, origin, start = this.caret, end = start) {
    const p = this.projection();
    const exit=this.spatialExit(this.spatialAddress(p),start,end,p);
    if(exit){
      const rules=this.registry.integrations.filter(r=>r.law==='collection.link'&&r.scale==='symbol');
      // Keep a decimal separator local until the second symbol disambiguates it.
      const prev=p.map.findLast(t=>t.end===start);
      const fused=rules.find(r=>r.source[1]===text&&r.source[0]===prev?.char);
      if(fused&&start<exit.position){
        const fences=this.divisionMembers(p,start,exit.position);
        const tokens=[...fences,this.fresh(fused.result,origin,prev.id)];
        return this.replace(prev.start,exit.position,tokens.map(t=>t.char).join(''),origin,null,tokens,
          {caretAnchor:tokens.at(-1).id,leave:true});
      }
      const prefix=rules.some(rule=>{
        if(rule.source[0]!==text[0]||!this.proposalsAt(exit.position).some(p=>p.law===rule.law))return false;
        if(text.startsWith(rule.source.join('')))return true;
        const decimal=this.registry.decimal.includes(text[0])&&this.registry.alphabets.digit(prev?.char||'');
        return !decimal&&!this.proposalsAt(start).some(p=>p.role==='separator'&&p.accepts.includes(text[0]));
      });
      if(prefix||text===exit.close||exit.relations.includes(text[0])){
        this.spatial=null;
        return text===exit.close ? this.focus(exit.position) : this.replace(exit.position,exit.position,text,origin);
      }
    }
    if (this.spatial?.division) return this.editDivision(text,origin,start,end);
    const active = this.spatialProfile(p).read(this.spatial);
    if (!active) { this.spatial = null; return this.replace(start,end,text,origin); }
    const {row, lane} = active, slot = row.lanes[lane];
    // A simple exponent entered from the end of a call returns to the
    // main line at an operator. Explicitly grouped exponents stay editable.
    if(slot.role==='exponent'&&slot.present&&!slot.bounded&&start===end&&start===slot.end&&
       (Object.hasOwn(this.registry.arithmetic,text[0])&&text[0]!=='^'||this.registry.blocks.unod.postfix.includes(text[0])||
        this.registry.alphabets.letter(text[0])&&row.kind==='function'&&this.spatial.trail?.at(-1)?.outside==='after')){
      const host=this.spatialProfile(p).rows.find(r=>r.kind==='function'&&
        (r.key===row.key&&r.list&&p.map.some(m=>m.owner===r.list&&m.role==='close')||
         r.lanes.center.end===end&&r.start<row.start&&r.end===end&&!p.map.some(m=>m.owner===r.list&&m.role==='open')));
      if(host){
        this.spatial=null;
        return this.replace(host.end,host.end,text,origin);
      }
    }
    // A shorthand radical has no closing token. Materialize its boundary
    // only when the user explicitly exits and continues on the outer line.
    if(row.kind==='root-external'&&lane==='center'&&start===end&&end===row.nameEnd&&
       p.map.some(m=>m.id===row.anchor&&m.char==='√')&&text&&!/^[=<>≤≥≠∧∨&),;]/u.test(text)){
      const body=this.spatialProfile(p).rows.find(r=>r.legacyRadical&&r.owner===row.owner)?.lanes.center;
      if(body?.present){
        const name=[...'root'].map(c=>this.fresh(c,'AUTO',row.anchor));
        const args=pairedFrame('(',')',this.divisionMembers(p,body.start,body.end),c=>this.fresh(c,'AUTO',row.anchor));
        const tail=[...text].map(c=>this.fresh(c,origin,row.anchor));
        const tokens=[...name,...args,...tail];
        return this.replace(row.start,end,tokens.map(t=>t.char).join(''),origin,row.anchor,tokens,
          {caretAnchor:tail.at(-1).id,leave:true});
      }
    }
    if(row.kind==='root-external'&&lane==='upper'&&!slot.operator&&p.map.find(m=>m.id===row.anchor)?.char==='√'){
      // An exterior power must bind to the entire unary radical, not its
      // last operand. Promote the shorthand in the same authored edit.
      const body=this.spatialProfile(p).rows.find(r=>r.legacyRadical&&r.owner===row.owner)?.lanes.center;
      if(body?.present){
        const name=[...'root'].map(c=>this.fresh(c,'AUTO',row.anchor)),members=this.divisionMembers(p,body.start,body.end);
        const args=pairedFrame('(',')',members,c=>this.fresh(c,'AUTO',row.anchor));
        const op=this.fresh('^','AUTO',row.anchor),authored=[...text].map(c=>this.fresh(c,origin,row.anchor));
        const atom=[...text].every(this.registry.alphabets.digit)||[...text].length===1&&this.registry.alphabets.letter(text);
        const power=atom?authored:pairedFrame('(',')',authored,c=>this.fresh(c,'AUTO',row.anchor));
        const tokens=[...name,...args,op,...power],next={key:'root-external:'+name[0].id,lane:'upper',trail:[]};
        return this.replace(row.start,row.nameEnd,tokens.map(t=>t.char).join(''),origin,row.anchor,tokens,{caretAnchor:authored.at(-1).id,next});
      }
    }
    if(row.legacyRadical){
      // A shorthand root is promoted only on authoring an explicit degree.
      // Its radicand identities and the undo snapshot survive.
      if(lane==='upper'){
        const name=[...'root'].map(c=>this.fresh(c,'AUTO',row.anchor)),members=this.divisionMembers(p,row.lanes.center.start,row.lanes.center.end);
        const sep=this.fresh(';','AUTO',row.anchor),authored=[...text].map(c=>this.fresh(c,origin,row.anchor));
        const args=pairedFrame('(',')',[...members,sep,...authored],c=>({...this.fresh(c,'AUTO',row.anchor),spatialCause:{role:'arguments'}}));
        const next={key:'function:'+name[0].id,lane:'upper',trail:[],rootBefore:this.spatial.rootBefore};
        const tokens=[...name,...args];
        return this.replace(row.start,row.end,tokens.map(t=>t.char).join(''),origin,row.anchor,tokens,{caretAnchor:authored.at(-1).id,next});
      }
      if(text===')'&&start===end&&end===slot.end&&slot.present){
        const external=this.spatialProfile(p).rows.find(r=>r.kind==='root-external'&&r.owner===row.owner);
        if(external)return this.setSpatialAddress(this.spatialProfile(p),{key:external.key,lane:'center',trail:[]},'right');
      }
      return this.replace(start,end,text,origin,row.anchor,null,{next:this.spatial});
    }
    const base = slot.role === 'base' && slot.present && [...walk(this.tree)].find(n => n.id === slot.node);
    if (base && (text === '(' || text === ';') && start === end && end === slot.end && this.builder.complete(base)) {
      const next = {...this.spatial, lane:'center'};
      if (!row.lanes.center.needsSeparator) return this.setSpatialAddress(this.spatialProfile(p),next,'argument');
      const separator = {...this.fresh(';',origin,row.anchor),
        spatialCause:{anchor:row.anchor, lane:'center', role:'argument'}};
      return this.replace(slot.end,slot.end,';',origin,row.anchor,[separator],{caretAnchor:separator.id,next});
    }
    if((slot.role==='argument' && ['log','root','sqrt'].includes(row.symbol)) && text===')' && start===end && end===slot.end){
      const close=p.map.find(t=>t.owner===row.list&&t.role==='close');
      if(close){this.spatial=null;return this.focus(close.end);}
    }
    if(slot.role==='indices'){
      const open=p.map.find(t=>t.id===slot.open),close=p.map.find(t=>t.id===slot.close);
      if(start===end&&close&&text===close.char&&start===slot.end)
        return this.setSpatialAddress(this.spatialProfile(p),{...this.spatial,lane:'center'},'up');
      if(!slot.present&&open&&close&&start===end&&start===slot.start&&['[','{'].includes(text)){
        const pair=pairedFrame(text,this.registry.groups[text],[],c=>this.fresh(c,c===text?origin:'AUTO',row.anchor));
        return this.replace(open.start,close.end,pair.map(t=>t.char).join(''),origin,row.anchor,pair,{caretAnchor:pair[0].id,next:this.spatial});
      }
      if(![...text].every(c=>this.registry.alphabets.index(c)||c===',')){
        this.lastRejection={char:text,reason:'В нижнем регистре допустимы только индексы и разделители'};return this.view();
      }
    }
    if (slot.role === 'content') {
      const upper = row.lanes.upper;
      const first = [...text][0];
      if (start === end && upper.present && !upper.bounded && upper.end === start &&
          (this.registry.alphabets.digit(first) || this.registry.decimal.includes(first)))
        return this.editSpatialTokens(p, row, lane, slot, text, origin, {wrapExponent:upper,start,end});
      return this.editSpatialTokens(p, row, lane, slot, text, origin, {start,end});
    }
    if (slot.role === 'argument' && !row.list && text === '(') {
      this.spatial = null;
      return this.replace(start,end,text,origin);
    }
    return this.editSpatialTokens(p, row, lane, slot, text, origin, {start,end});
  }
  editSpatialTokens(p, row, lane, slot, text, origin, {wrapExponent = null,start=this.caret,end=start} = {}) {
    const cause = {anchor:row.anchor, lane, role:slot.role, explicitGroup:slot.role === 'argument' && text.startsWith('(')};
    const token = (char, source = 'AUTO', role = cause.role) => ({...this.fresh(char,source,row.anchor), spatialCause:{...cause,role}});
    const authored = Array.from(text, char => token(char,origin));
    const frame = (open, close, content, role = cause.role) => pairedFrame(open,close,content,c => token(c,'AUTO',role));
    const existing = (start,end) => p.entries.slice(this.tokenIndex(start,p.entries),this.tokenIndex(end,p.entries));
    let input = authored;
    if (wrapExponent) {
      start = wrapExponent.start;
      input = [...frame('(',')',existing(start,end),'exponent'),...authored];
    } else if (slot.role === 'indices' && !slot.node) {
      input = [token('_'),...frame('[',']',authored)];
    } else if (slot.role === 'exponent' && !slot.bounded) {
      const value = slot.node && [...walk(this.tree)].find(n => n.id === slot.node);
      const continuingNumber = value?.kind === 'number' && [...text].every(c => this.registry.alphabets.digit(c) || this.registry.decimal.includes(c));
      const replacesWhole = !slot.present || start === slot.start && end === slot.end;
      const firstAtom = replacesWhole && ([...text].every(this.registry.alphabets.digit) || [...text].length === 1 && this.registry.alphabets.letter(text));
      if (!firstAtom && !continuingNumber) {
        const left = slot.present ? slot.start : start, right = slot.present ? slot.end : end;
        input = frame('(',')',[...existing(left,start),...authored,...existing(end,right)]);
        start = left; end = right;
      }
      if (!slot.operator) input.unshift(token('^'));
    } else if (slot.argIndex != null && !row.list) {
      const separator = row.lanes.lower || slot.role==='degree' ? token(';') : null;
      const args = separator ? slot.argIndex === 0 ? [...authored, separator] : [separator, ...authored] : authored;
      input = frame('(',')',args,'arguments');
      if (separator) {
        separator.role = 'separator';
        separator.owner = `argument_list:${input[0].id}`;
      }
    } else if (slot.argIndex != null && slot.needsSeparator) input = [token(';'), ...authored];
    return this.replace(start,end,input.map(t => t.char).join(''),origin,row.anchor,input,{caretAnchor:authored.at(-1).id,leave:slot.role === 'content'});
  }
