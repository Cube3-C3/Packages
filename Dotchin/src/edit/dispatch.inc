  dispatch(event) {
    event=this.logicalInput(event);
    if(!event)return this.view();

    if(!isEditingEvent(event.type))return this.#execute(event);
    const navigation=this.#navigation(), revision=this.revision, rejection=this.lastRejection;
    this.#editNavigation=navigation;
    try {
      const result=this.#execute(event);
      if(this.revision!==revision&&!this.lastRejection){
        const full=event.type==='REPLACE'&&event.start===0&&event.end===this.history.at(-1)?.assembly.tokens.reduce((n,t)=>n+t.char.length,0);
        if(!this.tokens.length||full&&!event.preserveConditions)this.conditions=[];
        if(event.type==='REPLACE'&&event.conditions?.length)
          this.conditions=[...new Set([...this.conditions,...event.conditions])];
        result.conditions=[...this.conditions];
      }
      if(this.lastRejection&&this.lastRejection!==rejection&&this.revision===revision){
        Object.assign(this,navigation);
        return this.view();
      }
      return result;
    } finally {
      this.#editNavigation=null;
    }
  }
  #execute(event) {
    const {type} = event;
    if(type==='FRACTION_FOCUS')return this.focusFraction(event);
    if(type==='FRACTION_DELETE'){
      const result=this.deleteFractionBoundary(event.direction);if(result)return result;
      const a=this.fractionAddress();if(a&&a.role!=='outside')this.spatial={division:a.operator,lane:a.role==='numerator'?'upper':'lower'};
      this.fractionCursor=null;
      return this.#execute({...event,type:'DELETE'});
    }
    if(type==='UNWRAP_SELECTION')return this.unwrapSelection(event.start,event.end);
    if(type==='WRAP_SELECTION')return this.wrapSelection(event.start,event.end,event.kind);
    if(type==='DELETE_SELECTION'){
      const {start,end}=event;
      if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||start>=end||end>this.projection().text.length)return this.view();
      return this.replace(start,end,'','USER',null,null,{leave:true});
    }
    if(type==='ROOT_DEGREE_FOCUS'){
      const profile=this.spatialProfile(),row=profile.rows.find(r=>r.owner===event.owner&&r.lanes.upper.role==='degree');
      if(!row)return this.view();
      this.fractionCursor=null;
      return this.setSpatialAddress(profile,{key:row.key,lane:'upper',trail:[]},'up');
    }
    if(type==='ROOT_DEGREE_EXIT')return this.finishRootDegree()||this.view();
    if(type==='RADICAL_CONTACT'){
      const profile=this.spatialProfile(),row=profile.rows.find(r=>r.key===event.key);
      if(!row||!(row.legacyRadical||row.kind==='root-external'))return this.view();
      this.fractionCursor=null;
      return this.setSpatialAddress(profile,{key:row.key,lane:'center',trail:[]},event.outside?'right':'left');
    }
    if(type==='ROOT_HORIZONTAL')return this.moveRootHorizontal(event.direction);
    if (type === 'SPATIAL') return this.moveSpatial(event.direction, !!event.repeat);
    if (type === 'SET_SIMPLIFIED_ARGUMENTS') { this.simplifiedArguments = !!event.enabled; return this.view(); }
    if (type === 'SELECT') {
      const {start,end,backward}=event, p=this.projection();
      if(!isSymbolOffset(p.text,start)||!isSymbolOffset(p.text,end)||start>end)return this.view();
      if(start!==this.caret||end!==this.selectionEnd){
        const slot=this.spatialAddress(p);
        if(!slot||start<slot.start||end>slot.end)this.spatial=null;
        this.fractionCursor=this.focusHint=null;
        this.caret=start;this.selectionEnd=end;this.lastAddress=this.addressAt(start);
      }
      this.selectionBackward=start<end&&!!backward;
      return this.view();
    }
    if (type === 'FOCUS') {
      const position=event.position??this.caret;
      if(!isSymbolOffset(this.projection().text,position))return this.view();
      this.fractionCursor=null;
      event={...event,position:this.fractionShells?this.mixedCaretPosition(position):position};
      const slot = this.spatialAddress();
      if (!slot || ['content','outside-division'].includes(slot.role) || event.exit || event.hint || event.position < slot.start || event.position > slot.end)
        this.spatial = null;
      return this.focus(event.position,event.hint,event.exit);
    }
    if (type === 'CLEAR_REJECTION') { this.lastRejection = null; return this.view(); }
    if (type === 'UNDO' || type === 'REDO') {
      const [from,to] = type === 'UNDO' ? [this.history,this.future] : [this.future,this.history];
      if (from.length) { to.push(this.historyEntry(this.#navigation())); this.#restoreHistory(from.pop()); }
      return this.view();
    }
    if (!['REPLACE','INSERT','AUTO','DELETE'].includes(type)) throw Error(`Unknown EDIT event ${type}`);
    const origin = type==='AUTO'?'AUTO':event.origin||'USER';
    const p=this.projection();
    let start = event.start ?? event.position ?? this.caret;
    let end = event.end ?? event.position ?? this.selectionEnd;
    if(type==='DELETE'&&start===end&&event.start==null&&event.end==null&&event.position==null){
      const {map}=p;
      if(event.direction==='forward')end=map.find(m=>m.start===start)?.end??start;
      else start=map.findLast(m=>m.end===end)?.start??end;
    }
    const {text}=p;
    if(start>end||!isSymbolOffset(text,start)||!isSymbolOffset(text,end)){
      this.lastRejection={char:'',reason:'Правка должна начинаться и заканчиваться на границе символа'};
      return this.view();
    }
    if(start===end&&(type==='DELETE'||!event.text))return this.view();
    // Enter only the owned lower lane. Keep the pre-contact navigation
    // snapshot for Undo and perform one ordinary deletion in that lane.
    if(type==='DELETE'&&event.direction!=='forward'&&this.caret===this.selectionEnd&&end===this.caret){
      const close=p.map.find(t=>t.start===start&&t.end===end&&t.role==='close');
      if(close){
        const profile=this.spatialProfile(p);
        const row=profile.rows.find(({lanes:{lower:l}})=>l?.role==='indices'&&
          l.node===close.owner&&l.close===close.id&&l.end===close.start);
        if(row){
          this.fractionCursor=null;
          this.setSpatialAddress(profile,{key:row.key,lane:'lower',at:close.start,trail:[]},'down');
          end=close.start;
          start=p.map.findLast(t=>t.end===end&&t.owner===close.owner)?.start??end;
          if(start===end)return this.view();
        }
      }
    }
    // In sin(x)^2 the visible right edge of ')' belongs to the whole
    // powered call. The exponent's own right edge remains a distinct stop.
    if(start===end&&type!=='DELETE'&&event.text&&text[start-1]===')'&&text[start]==='^'){
      const close=p.map.find(t=>t.end===start&&t.role==='close');
      const row=close&&this.spatialProfile(p).rows.find(r=>r.kind==='function'&&r.list===close.owner&&
        r.lanes.upper.role==='exponent'&&r.lanes.upper.present&&r.lanes.upper.operator===p.map.find(m=>m.start===start)?.id);
      if(row?.power&&this.builder.complete([...walk(this.tree)].find(n=>n.id===row.power))){
        this.spatial=this.fractionCursor=null;
        // A new factor must not merge with the last digit or letter of the
        // exponent. Use the existing power-before-list spelling in one edit.
        if(this.registry.alphabets.digit(event.text[0])||this.registry.alphabets.letter(event.text[0])||event.text[0]==='('){
          const open=p.map.find(t=>t.owner===row.list&&t.role==='open');
          const added=Array.from(event.text,c=>this.fresh(c,origin));
          const parts=[...this.divisionMembers(p,start,row.end),...this.divisionMembers(p,open.start,start),...added];
          return this.replace(open.start,row.end,parts.map(t=>t.char).join(''),origin,null,parts,{caretAnchor:added.at(-1).id,leave:true});
        }
        return this.replace(row.end,row.end,event.text,origin);
      }
    }
    if(type==='DELETE'&&event.direction!=='forward'&&end===this.caret&&start<end){const detached=this.detachRoot(origin);if(detached)return detached;}
    if(this.fractionShells&&this.caret===this.selectionEnd){
      const ghosts=this.mixedGhosts(p);
      if(type==='DELETE'){
        const join=ghosts.joins.find(m=>m.start===this.caret);
        if(join&&start===join.start&&end===join.end&&event.direction==='forward'){
          const next=this.fractionRoute(p).points.find(q=>q.left===join.end&&q.edge==='numerator-start');
          if(next)return this.focusFraction({key:next.key});
        }
        if(join&&end===join.start&&p.entries.some(t=>t.id===join.id&&t.mixedJoin)){
          const open=p.map.find(m=>m.autoGroup?.operator===join.id&&m.autoGroup.side==='left');
          if(open?.end===start){
            const shell=p.map.find(t=>t.start===join.end&&t.autoGroup?.kind==='fraction-shell');
            const v=this.replace(start,join.end,'',origin,null,null,{leave:true});
            const before=v.fractionRoute.points.find(q=>q.operator===shell?.autoGroup.operator&&q.edge==='before');
            return before&&!v.rejection?this.focusFraction({key:before.key}):v;
          }
        }
        const open=ghosts.openings.find(m=>m.start===start&&m.end===end&&this.caret===end);
        if(open){
          const previous=p.map.findLast(m=>m.end===open.start);
          if(!previous||previous.autoGroup?.mandatory||previous.autoGroup?.kind==='mixed-number')return this.view();
          start=previous.start;end=previous.end;
        }
      }else if(start===end){
        const open=ghosts.openings.find(m=>m.end===start);
        // A prefix operator at the beginning of a mixed number is external
        // to its sum, not a sign on its whole part alone.
        if(open&&/^[+\-−±√]$/u.test(event.text||''))start=end=open.start;
      }
    }
    // A provisional explicit product to the right of a newly typed prefix
    // can be replaced by an actual operator; normal authored stars cannot.
    if(this.fractionShells&&type!=='DELETE'&&start===end&&Object.hasOwn(this.registry.arithmetic,event.text||'')){
      const m=p.map.find(t=>t.start===start),token=p.entries.find(t=>t.id===m?.id);
      if(token?.fractionJoin&&['*','+'].includes(token.char)||token?.char==='+'&&this.mixedGhosts(p).joins.some(j=>j.id===token.id)){
        this.fractionCursor=null;this.spatial=null;
        const op=this.fresh(event.text,origin,token.cause);
        if(op.char==='+')op.explicitJoin=true;
        if(['/','÷'].includes(op.char))op.fractionPrepend=true;
        const result=this.replace(m.start,m.end,event.text,origin,null,[op],{caretAnchor:op.id,leave:true});
        const entry=result.fractionRoute.points.find(q=>q.operator===op.id&&q.edge==='denominator-start');
        return entry&&!result.rejection?this.focusFraction({key:entry.key}):result;
      }
    }
    // An authored underscore explicitly declares an isolated index lane.
    // The pair is structural even though the presentation hides it.
    if(type!=='DELETE'&&event.text==='_'&&start===end&&start===this.caret){
      const gaps=this.builder.fenceRoute?.gaps;
      if(gaps?.some(g=>g.sign.char==='_' && this.tokenIndex(start,p.entries)===g.from))
        return this.replace(start,end,event.text,origin);
      const row=this.indexTarget(this.spatialProfile(p),start);
      const slot=this.builder.fenceRoute?.slots?.find(s=>s.end===start);
      const anchor=row?.anchor || (slot && slot.end===start && slot.indexAnchor);
      if(anchor&&this.spatialAddress(p)?.role!=='indices'){
        const marker=this.fresh('_',origin,anchor),pair=pairedFrame('[',']',[],c=>this.fresh(c,'AUTO',anchor));
        const next=row && {key:row.key,lane:'lower',trail:[]};
        return this.replace(start,end,'_[]',origin,anchor,[marker,...pair],{caretAnchor:pair[0].id,next});
      }
      this.lastRejection={char:'_',reason:'Нижний регистр доступен только у переменной без списка индексов'};return this.view();
    }
    if(type!=='DELETE'&&event.text===')'&&start===end&&start===this.caret){
      const finished=this.finishRootDegree();if(finished)return finished;
    }
    const fraction=this.fractionAddress(p);
    if(fraction&&type!=='DELETE'&&event.text&&start===end&&start===this.caret){const result=this.insertAtFraction(fraction,event.text,origin);if(result)return result;}
    this.fractionCursor=null;
    const localEnd=start===end && this.builder.fenceRoute?.slots?.some(s=>s.end===start);
    if(!localEnd&&type!=='DELETE'&&event.text==='^'&&start===end&&(!this.spatial||this.spatialAddress(p)?.role==='outside-division')){
      const result=this.externalFractionPower(p,start,origin);if(result)return result;
    }
    if(start===end&&event.text&&type!=='DELETE'&&event.text!=='^'&&!/^[=<>≤≥≠]$/u.test(event.text)){
      const root=this.spatialProfile(p).rows.find(r=>['root','sqrt'].includes(r.symbol)&&!r.list&&r.nameEnd===start);
      if(root&&(!this.spatial||this.spatial.key!==root.key))this.spatial={key:root.key,lane:'center'};
    }
    if (!this.spatial && start === end && event.text && !localEnd) {
      const startsBase = /^\d$/u.test(event.text) && text.slice(0,start).endsWith('log');
      const opensArgument = event.text === '(' || event.text === ';';
      if (startsBase || opensArgument) {
        const profile = this.spatialProfile(p);
        const row = profile.rows.find(r => r.symbol === 'log' && (startsBase && r.nameEnd === start && !r.list ||
          opensArgument && r.list && r.lanes.lower.present && r.lanes.lower.end === start));
        if (row) this.spatial = {key:row.key,lane:'lower'};
      }
    }
    // A pointer contact has the same exit as a keyboard lane. Determine
    // ownership from the actual list, not the shape of its closing glyph.
    if(type!=='DELETE'&&start===end&&event.text&&p.map.some(m=>m.start===start&&m.role==='close')){
      const row=this.spatialProfile(p).rows.find(r=>r.lanes.lower?.role==='indices'&&r.lanes.lower.end===start);
      if(row){
        const exit=this.spatialExit({...row.lanes.lower,owner:row.owner,componentEnd:row.end},start,end,p);
        if(exit?.operators?.includes(event.text[0]))return this.replace(exit.operatorAt,exit.operatorAt,event.text,origin,null,null,{leave:true});
      }
    }
    if (this.spatial && type !== 'DELETE' && event.text) {
      const slot = this.spatialAddress(p);
      if (slot && (['content','outside-division'].includes(slot.role) && start === end && start === this.caret || start >= slot.start && end <= slot.end))
        return this.inputSpatial(event.text, origin, start, end);
    }
    if (this.spatial && type === 'DELETE' && (start === this.caret || end === this.caret)) {
      const slot = this.spatialAddress();
      // The optional root degree disappears back to its registered default.
      if(slot?.role==='degree'&&this.caret===this.selectionEnd&&event.direction!=='forward'&&end===this.caret){
        const active=this.spatialProfile(p).read(this.spatial);
        const sep=p.map.find(m=>m.owner===active?.row.list&&m.role==='separator');
        if(sep&&(slot.present&&start===slot.start&&end===slot.end||!slot.present&&start===sep.start&&end===sep.end))
          return this.replace(sep.start,slot.end,'',origin,sep.id,null,{next:this.spatial});
      }
      // Backspace at an empty script removes its own separator and empty
      // enclosure as a single edit, without erasing the base.
      if(!this.spatial.division&&slot&&['exponent','indices'].includes(slot.role)&&!slot.present&&
         this.caret===this.selectionEnd&&event.direction!=='forward'&&end===this.caret&&start<end){
        const marker=p.map.find(m=>slot.role==='exponent'?m.id===slot.operator:
          m.owner===slot.node&&m.role==='base_separator'&&m.char==='_');
        const open=p.map.find(m=>m.id===slot.open),close=p.map.find(m=>m.id===slot.close);
        if(marker&&slot.start===slot.end){
          const bare=!open&&!close&&start===marker.start&&end===marker.end&&end===slot.start;
          const emptyPair=open&&close&&marker.end===open.start&&open.end===close.start&&
            slot.start===open.end&&start===open.start&&end===open.end;
          if(bare||emptyPair)return this.replace(marker.start,emptyPair?close.end:marker.end,'',origin,marker.id,null,{leave:true});
        }
      }
      // A vacant fraction lane has no completed-fraction route. Its owned
      // fences still stand between the caret and the division operator.
      if(this.fractionShells&&this.spatial.division&&slot&&this.caret===this.selectionEnd&&start<end){
        const back=event.direction!=='forward';
        const fence=p.map.find(m=>m.start===start&&m.end===end&&m.autoGroup?.mandatory);
        const row=this.divisionProfile(p).rows.find(r=>r.id===this.spatial.division);
        if(row&&fence&&(back?end===this.caret:start===this.caret)){
          const toward=back?slot.role==='denominator':slot.role==='numerator';
          if(toward&&!slot.present&&slot.start===slot.end&&this.caret>=slot.outerStart&&this.caret<=slot.outerEnd&&
            fence.autoGroup.operator===row.id&&(fence.id===slot.open||fence.id===slot.close)){
            const right=back?[]:p.map.filter(m=>m.start>=row.operator.end&&m.end<=row.fullLowerEnd&&m.autoGroup?.operator!==row.id).map(m=>m.id);
            const v=this.replace(row.operator.start,row.operator.end,'',origin,row.id,null,{leave:true});
            if(v.rejection)return v;
            if(!back){
              const next=right.map(id=>v.map.find(m=>m.id===id)).find(Boolean);
              if(next){this.caret=this.selectionEnd=next.start;this.lastAddress=this.addressAt(this.caret);}
            }
            const edge=back?'after':'numerator-start';
            const position=this.mixedCaretPosition(this.caret);
            const q=v.fractionRoute.points.filter(a=>a.position===position&&a.edge===edge).at(-1);
            if(q)return this.focusFraction({key:q.key});
            return this.view();
          }
          // Enter an enclosed fraction before attempting to erase its
          // mandatory outer fence. The transition is not a history edit.
          if(fence.autoGroup.kind==='fraction-shell'&&fence.autoGroup.operator!==row.id&&
             fence.autoGroup.side===(back?'right':'left')&&start>=slot.start&&end<=slot.end){
            const q=this.fractionRoute(p).points.find(a=>a.operator===fence.autoGroup.operator&&a.edge===(back?'denominator-end':'numerator-start'));
            if(q)return this.focusFraction({key:q.key});
          }
        }
      }
      if (slot && !['content','outside-division'].includes(slot.role) && (!slot.present || start < slot.start || end > slot.end)) return this.view();
    }
    return this.replace(start,end,type==='DELETE'?'':event.text||'',origin,event.cause);
  }
