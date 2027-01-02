  moveRootHorizontal(direction){
    const target=this.rootHorizontal(direction);if(!target||target.stay)return this.view();
    this.fractionCursor=null;
    if(target.key)return this.setSpatialAddress(this.spatialProfile(),{key:target.key,lane:target.lane,at:target.position,trail:[]},direction);
    if(target.external)return this.setSpatialAddress(this.spatialProfile(),{key:target.external,lane:'center',trail:[]},direction);
    this.spatial=null;return this.focus(target.position);
  }
  detachRoot(origin,p=this.projection()){
    if(this.caret!==this.selectionEnd)return null;
    const profile=this.spatialProfile(p),active=profile.read(this.spatial);
    if(active?.lane==='upper'||this.fractionAddress(p))return null;
    const row=profile.rows.filter(r=>r.kind==='function'&&(r.list||r.legacyRadical)&&(r.lanes.center.start===this.caret||r.lanes.lower?.role==='base'&&r.lanes.lower.start===this.caret||p.map.find(m=>m.owner===r.list&&m.role==='open')?.end===this.caret))
      .sort((a,b)=>b.depth-a.depth)[0];
    if(!row)return null;
    if(row.legacyRadical)return this.replace(row.start,row.nameEnd,'',origin,row.anchor,null,{leave:true});
    const open=p.map.find(m=>m.owner===row.list&&m.role==='open'),close=p.map.find(m=>m.owner===row.list&&m.role==='close');
    if(!open||!close)return null;
    const owner=profile.nodes.get(row.owner),name=children(owner).find(n=>n.kind==='function_name');
    const names=[...characters(name)],atomic=row.lanes.upper.role==='degree';
    const keep=atomic?[]:names.slice(0,-1),remove=new Set((atomic?names:names.slice(-1)).map(t=>t.id));
    if(!remove.size)return null;
    const tokens=this.divisionMembers(p,row.start,close.end).filter(t=>!remove.has(t.id)).map(t=>t.id===open.id?{...t,detachedArguments:true,detachedNameIds:keep.map(n=>n.id),detachedSymbol:row.symbol,detachedLeft:p.map.findLast(m=>m.end<=row.start)?.id,detachedAnchor:row.anchor,enclosureFamily:'arguments'}:t);
    return this.replace(row.start,close.end,tokens.map(t=>t.char).join(''),origin,row.anchor,tokens,{caretAnchor:keep.at(-1)?.id||open.id,leave:true,
      validate:b=>[...walk(b.top.root)].some(n=>n.kind==='argument_list'&&(n.meta.detached||n.meta.awaitingName||n.meta.registration==='registered')&&n.parts[0]?.id===open.id)});
  }
  finishRootDegree() {
    const exit=this.rootDegreeExit();if(!exit)return null;
    this.fractionCursor=null;
    if(exit.key)return this.setSpatialAddress(this.spatialProfile(),{key:exit.key,lane:exit.lane,trail:[]},'right');
    this.spatial=null;return this.focus(exit.position);
  }
