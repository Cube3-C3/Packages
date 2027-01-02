  deleteFractionBoundary(direction){
    const p=this.projection(),a=this.fractionAddress(p);if(!a)return null;
    const edge=a.edge,back=direction!=='forward',key=e=>a.operator+':'+e;
    if(back&&edge==='numerator-start')return this.focusFraction({key:key('before')});
    if(back&&edge==='after')return this.focusFraction({key:key('denominator-end')});
    if(!back&&edge==='before')return this.focusFraction({key:key('numerator-start')});
    if(!back&&edge==='denominator-end')return this.focusFraction({key:key('after')});
    if(back&&edge==='denominator-start'||!back&&edge==='numerator-end'){
      const row=this.divisionProfile(p).rows.find(r=>r.id===a.operator);
      this.spatial=null;
      this.replace(row.operator.start,row.operator.end,'','USER',row.id,null,{leave:true});
      this.fractionCursor=null;return this.view();
    }
    return null;
  }
  continueDenominator(operator,kind){
    // Navigation stays outside. Only matching text resumes the lower lane.
    const address=this.fractionRoute().points.find(point=>
      point.operator===operator&&point.edge==='after');
    if(!address)return this.view();
    this.focusFraction({key:address.key});
    this.fractionCursor={...this.fractionCursor,continuation:kind};
    return this.view();
  }
  insertAtFraction(a,text,origin){
    const p=this.projection(),row=this.divisionProfile(p).rows.find(r=>r.id===a.operator);
    if(!row)return null;
    // The left contact of a mixed fraction edits the whole part.
    if(a.edge==='before'&&a.position<a.left)return null;
    const continuation=this.fractionCursor?.continuation;
    if(continuation && a.edge==='after' && [...text].every(this.registry.alphabets[continuation])){
      const target=this.fractionRoute(p).points.find(point=>
        point.operator===row.id&&point.edge==='denominator-end');
      if(target){
        this.focusFraction({key:target.key});
        this.spatial={division:row.id,lane:'lower'};
        this.fractionCursor=null;
        const result=this.inputSpatial(text,origin,target.position,target.position);
        return result.rejection?result:this.continueDenominator(row.id,continuation);
      }
    }
    if(a.role==='numerator'||a.role==='denominator'){
      this.spatial={division:row.id,lane:a.role==='numerator'?'upper':'lower'};
      this.fractionCursor=null;
      return this.inputSpatial(text,origin,a.position,a.position);
    }
    if(a.edge==='after'){
      this.fractionCursor=null;
      if(this.fractionShells&&a.right>row.fullLowerEnd){
        const first=[...text][0],R=this.registry,separate=R.alphabets.digit(first)||R.alphabets.letter(first)||Object.hasOwn(R.groups,first);
        return this.replace(a.position,a.position,(separate?'*':'')+text,origin);
      }
      if(text==='^')return this.externalFractionPower(p,a.position,origin);
      this.spatial={division:row.id,lane:'center'};
      return this.editDivision(text,origin,a.position,a.position);
    }
    const first=[...text][0],R=this.registry;
    if(this.fractionShells&&a.edge==='before'&&a.left<row.leftStart){
      const unary=R.blocks.unod.prefix.includes(first);
      const factor=R.alphabets.digit(first)||R.alphabets.letter(first);
      this.fractionCursor=null;
      const authored=[...text].map(c=>this.fresh(c,origin,row.id));
      const last=authored.at(-1),join=factor&&!unary&&!['+','-','−','*','×','·',':','/','÷','^'].includes(last.char);
      if(['/','÷'].includes(last.char))last.fractionPrepend=true;
      if(!join){
        const result=this.replace(a.position,a.position,text,origin,row.id,authored,{caretAnchor:last.id,leave:true});
        const entry=result.fractionRoute.points.find(q=>q.operator===last.id&&q.edge==='denominator-start');
        return entry&&!result.rejection?this.focusFraction({key:entry.key}):result;
      }
      const op={...this.fresh('*','AUTO',row.id),fractionJoin:true};
      const tokens=[...authored,op];
      return this.replace(a.position,a.position,tokens.map(t=>t.char).join(''),origin,row.id,tokens,{caretAnchor:last.id,leave:true});
    }
    if(a.edge==='before'&&(R.alphabets.digit(first)||R.alphabets.letter(first))){
      const members=this.divisionMembers(p,row.leftStart,row.fullLowerEnd);
      const frame=pairedFrame('(',')',members,c=>this.fresh(c,'AUTO',row.id),{kind:'fraction-factor',operator:row.id});
      const authored=[...text].map(c=>this.fresh(c,origin,row.id)),op=this.fresh('*','AUTO',row.id);
      const tokens=[...authored,op,...frame];
      this.fractionCursor=null;
      return this.replace(row.leftStart,row.fullLowerEnd,tokens.map(t=>t.char).join(''),origin,row.id,tokens,{caretAnchor:authored.at(-1).id,leave:true});
    }
    this.fractionCursor=null;return this.replace(a.position,a.position,text,origin);
  }
