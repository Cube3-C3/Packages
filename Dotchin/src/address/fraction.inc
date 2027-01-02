  divisionProfile(p = this.projection()) { return new DivisionAddresses(p,this.tree); }
  // Division-owned addresses; invisible middle fences and slash are one bridge.
  // Both authored and automatic mixed pairs follow the same visibility rule.
  // A displayed power base or a revealed sum keeps ordinary bracket stops.
  mixedGhosts(p=this.projection()){
    const openings=[],closings=[],aliases={},joins=[];
    if(!this.fractionShells)return {openings,closings,aliases,joins};
    const visit=(n,parent=null)=>{
      if(!isNode(n))return;
      const body=n.parts.filter(isNode),first=n.parts[0],last=n.parts.at(-1);
      const powerBase=parent?.kind==='binod'&&parent.meta.operator==='^'&&parent.parts[0]===n;
      const auto=n.kind==='expression'&&n.meta.grouped&&first?.autoGroup?.kind==='mixed-number'&&
        last?.pairedWith===first.id&&body.length===1&&body[0].parts.some(t=>t.mixedJoin);
      const join=auto?body[0].parts.find(t=>t.mixedJoin):authoredMixedJoin(n,b=>this.builder.complete(b));
      if(join){
        const m=p.map.find(t=>t.id===join.id);
        if(m){joins.push(m);aliases[m.end]=m.start;}
      }
      if(!powerBase&&join){
        const open=p.map.find(m=>m.id===first.id),close=p.map.find(m=>m.id===last.id);
        if(open&&close){openings.push(open);closings.push(close);aliases[open.start]=open.end;aliases[close.start]=close.end;}
      }
      for(const child of body)visit(child,n);
    };
    visit(this.tree);
    return {openings,closings,aliases,joins};
  }
  mixedCaretPosition(position,ghosts=this.mixedGhosts()){
    const seen=new Set();
    while(Object.hasOwn(ghosts.aliases,position)&&!seen.has(position)){seen.add(position);position=ghosts.aliases[position];}
    return position;
  }
  fractionRoute(p=this.projection()){
    const points=[],hidden=new Set();
    for(const row of this.divisionProfile(p).rows){
      if(!row.upper.present||!row.lower.present)continue;
      const round=slot=>slot.bounded&&p.map.find(m=>m.id===slot.open)?.char==='('&&p.map.find(m=>m.id===slot.close)?.char===')';
      const u=row.upper,l=row.lower,ur=round(u),lr=round(l);
      const shell=p.map.filter(m=>m.autoGroup?.kind==='fraction-shell'&&m.autoGroup.operator===row.id);
      // A present slot may still be a draft (e.g. 1/(2). Do not assign
      // complete-fraction navigation to it before the owned pair exists.
      if(this.fractionShells&&shell.length!==2)continue;
      const left=shell.find(m=>m.autoGroup.side==='left')?.start??row.leftStart,right=shell.find(m=>m.autoGroup.side==='right')?.end??row.fullLowerEnd,us=ur?u.start:u.outerStart,ue=ur?u.end:u.outerEnd,ls=lr?l.start:l.outerStart,le=lr?l.end:l.outerEnd;
      for(let i=left+1;i<us;i++)hidden.add(i);for(let i=le+1;i<right;i++)hidden.add(i);
      for(const [edge,position,role] of [['before',left,'outside'],['numerator-start',us,'numerator'],['numerator-end',ue,'numerator'],['denominator-start',ls,'denominator'],['denominator-end',le,'denominator'],['after',right,'outside']])
        points.push({key:row.id+':'+edge,operator:row.id,owner:row.owner,edge,position,role,left,right});
      for(let i=ue+1;i<ls;i++)hidden.add(i);
    }
    const ghosts=this.mixedGhosts(p);
    for(const key of Object.keys(ghosts.aliases))hidden.add(Number(key));
    // The fractional tail and the mixed shell close in the same step.
    for(const q of points)if(q.edge==='after'||q.edge==='before')q.position=this.mixedCaretPosition(q.position,ghosts);
    const ending=q=>['numerator-end','denominator-end','after'].includes(q.edge);
    const order=['before','numerator-start','numerator-end','denominator-start','denominator-end','after'];
    points.sort((a,b)=>{
      if(a.position!==b.position)return a.position-b.position;
      if(a.operator===b.operator)return order.indexOf(a.edge)-order.indexOf(b.edge);
      if(a.left<=b.left&&a.right>=b.right)return ending(a)?1:-1;
      if(b.left<=a.left&&b.right>=a.right)return ending(b)?-1:1;
      return ending(a)!==ending(b)?(ending(a)?-1:1):a.left-b.left;
    });
    return {points,hidden:[...hidden].filter(i=>!points.some(q=>q.position===i)),mixedAliases:ghosts.aliases,mixedJoinIds:ghosts.joins.map(m=>m.id),mixedOpenings:ghosts.openings.map(m=>m.end),mixedFenceIds:[...ghosts.openings,...ghosts.closings].map(m=>m.id)};
  }
  fractionAddress(p=this.projection(),route=null){
    if(!this.fractionCursor||this.caret!==this.selectionEnd)return null;
    const q=(route||this.fractionRoute(p)).points.find(x=>x.key===this.fractionCursor.key);
    if(q&&q.position===this.caret)return q;
    const a=this.fractionCursor,row=this.divisionProfile(p).rows.find(r=>r.id===a.operator);
    if(a.edge==='interior'&&row&&a.position===this.caret&&['numerator','denominator'].includes(a.role)){
      const slot=a.role==='numerator'?row.upper:row.lower;
      if(slot.start<=a.position&&a.position<=slot.end)return a;
    }
    return null;
  }
  focusFraction(event){
    const p=this.projection(),points=this.fractionRoute(p).points;
    let q=points.find(a=>a.key===event.key);
    if(!q&&event.edge==='interior'){
      const row=this.divisionProfile(p).rows.find(r=>r.id===event.operator),slot=event.role==='numerator'?row?.upper:event.role==='denominator'?row?.lower:null;
      if(slot&&event.position>=slot.start&&event.position<=slot.end)q={key:null,operator:row.id,owner:row.owner,edge:'interior',role:event.role,position:event.position};
    }
    if(!q)return this.view();
    this.spatial=null;this.focusHint=null;
    this.caret=this.selectionEnd=q.position;this.fractionCursor=q;
    this.lastAddress=this.addressAt(this.caret);
    return this.view();
  }
