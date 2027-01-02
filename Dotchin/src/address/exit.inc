  statementEnd(position,p=this.projection()){
    // Cross only contiguous system closures. Authored pairs keep their scope.
    for(const m of p.map){
      if(m.end<=position)continue;
      if(m.start!==position||m.role!=='close'||!m.autoGroup)break;
      position=m.end;
    }
    return position;
  }
  // Same boundary rule serves both dispatch and the presentation. No speculative edits.
  spatialExit(slot, start, end, p = this.projection()) {
    if(!slot||start!==end||start!==slot.end||slot.componentEnd<end)return null;
    if(slot.role==='indices'){
      const close=p.map.find(t=>t.id===slot.close&&t.owner===slot.node&&t.role==='close');
      const list=close&&[...walk(this.tree)].find(n=>n.id===slot.node&&n.kind==='index_list');
      if(!slot.present||!list)return null;
      const filled=this.builder.complete(list)&&list.meta.items.every(item=>item.ids.length);
      const R=this.registry;
      const operators=filled&&R.indexBoundaryExit?[...Object.keys(R.arithmetic),...R.blocks.unod.postfix]:[];
      return {position:this.statementEnd(close.end,p),operatorAt:close.end,operators,owner:slot.owner,role:'outside',close:null,
        relations:[...statementOperators(R),...operators].join('')};
    }
    const arithmetic=['numerator','denominator','exponent'].includes(slot.role);
    if(!arithmetic&&(!slot.present||!slot.bounded&&slot.argIndex==null))return null;
    const close=p.map.find(t=>t.id===slot.close);
    const R=this.registry;
    return {position:this.statementEnd(slot.componentEnd,p),owner:slot.componentNode,role:'outside',
      relations:statementOperators(R).join(''),close:arithmetic?close?.char||null:null};
  }
