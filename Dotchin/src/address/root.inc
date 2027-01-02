  // A root degree exits to the vacant radicand or the exterior of the
  // completed call. Mandatory trailing fraction fences are transparent.
  rootDegreeExit(p=this.projection(),includeExponent=false) {
    if(this.caret!==this.selectionEnd)return null;
    const profile=this.spatialProfile(p),active=profile.read(this.spatial),fraction=this.fractionAddress(p);
    const eligible=r=>r.lanes.upper.role==='degree'||includeExponent&&r.kind==='function'&&r.lanes.upper.role==='exponent';
    let row=active?.lane==='upper'&&eligible(active.row)?active.row:null;
    const fractionOutside=fraction?.edge==='after'||this.spatial?.division&&this.spatial.lane==='center';
    if(!row&&(!this.spatial&&!fraction||fractionOutside))
      row=profile.rows.filter(r=>eligible(r)&&r.lanes.upper.present&&r.lanes.upper.start<=this.caret&&this.caret<=r.lanes.upper.end).sort((a,b)=>b.depth-a.depth)[0];
    if(!row)return null;
    const slot=row.lanes.upper;
    if(this.caret<slot.start||this.caret>slot.end)return null;
    const tail=p.map.filter(m=>m.start>=this.caret&&m.end<=slot.end);
    if(this.caret!==slot.end&&(!tail.length||tail[0].start!==this.caret||tail.at(-1).end!==slot.end||
       tail.some(m=>!m.autoGroup?.mandatory||m.autoGroup.side!=='right')))return null;
    const degree=slot.node&&[...walk(this.tree)].find(n=>n.id===slot.node);
    if(slot.present&&(!degree||!this.builder.complete(degree)))return null;
    if(slot.role==='degree'&&!slot.present&&p.map.some(t=>t.owner===row.list&&t.role==='separator'))return null;
    const center=row.lanes.center,close=p.map.find(t=>t.owner===row.list&&t.role==='close');
    if(row.lanes.lower?.role==='base'&&!row.lanes.lower.present)return {key:row.key,lane:'lower',position:row.lanes.lower.at};
    if(!center.present)return {key:row.key,lane:'center',position:center.at};
    const radicand=center.node&&[...walk(this.tree)].find(n=>n.id===center.node);
    if((!close&&!row.legacyRadical)||!radicand||!this.builder.complete(radicand))return null;
    return {position:close?.end??row.end};
  }
  rootHorizontal(direction,p=this.projection()){
    if(this.caret!==this.selectionEnd)return null;
    const profile=this.spatialProfile(p),active=profile.read(this.spatial),pos=this.caret;
    if(active?.row.kind==='function'&&active.lane==='upper'){
      if(direction==='right')return this.rootDegreeExit(p,true)||(pos===active.row.lanes.upper.end?{stay:true}:null);
      if(pos===active.row.lanes.upper.start)return {stay:true};
      return null;
    }
    const rows=profile.rows.filter(r=>r.kind==='function'&&(r.list||r.legacyRadical)).sort((a,b)=>b.depth-a.depth);
    const callEnd=r=>p.map.find(m=>m.owner===r.list&&m.role==='close')?.end??(r.legacyRadical?r.end:null);
    const inside=r=>active?.row.key===r.key&&active.lane==='center';
    const center=(r,at)=>({key:r.key,lane:'center',position:at});
    const outside=(r,at)=>({position:at,external:r.legacyRadical&&at===r.end?profile.rows.find(x=>x.kind==='root-external'&&x.owner===r.owner)?.key:null});
    for(const r of rows){
      const a=r.lanes.center,end=callEnd(r);
      const radical=r.lanes.upper.role==='degree',list=profile.nodes.get(r.list),first=argumentSlots(list||{parts:[]})[0];
      const left=radical||r.symbol==='log'?a.start:profile.range(first)?.start??a.start;
      const nameEdge=p.map.find(m=>m.owner===r.list&&m.role==='open')?.start??r.nameEnd;
      if(direction==='right'&&(radical?pos===r.start:pos===nameEdge))return left===a.start?center(r,left):outside(r,left);
      if(direction==='left'&&pos===left&&(inside(r)||!this.spatial&&left!==r.start&&left!==end))return outside(r,radical?r.start:nameEdge);
      if(direction==='right'&&end!=null&&a.present&&pos===a.end&&(inside(r)||!this.spatial))return outside(r,end);
      if(direction==='left'&&end!=null&&pos===end&&!inside(r)&&(!r.legacyRadical||!this.spatial||active?.row.kind==='root-external'))return center(r,a.end);
    }
    return direction==='right'?this.rootDegreeExit(p,true):null;
  }
