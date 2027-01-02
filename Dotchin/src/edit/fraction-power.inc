  // A main-line power acts on the completed fraction. Explicit numerator /
  // denominator editing continues to use the normal spatial executor.
  externalFractionPower(p,position,origin) {
    const rows=this.divisionProfile(p).rows.filter(r=>r.fullLowerEnd===position&&r.lower.present);
    const row=rows.sort((a,b)=>a.leftStart-b.leftStart||b.operator.start-a.operator.start)[0];
    if(!row)return null;
    const owner=[...walk(this.tree)].find(n=>n.id===row.owner);
    if(!owner||p.map.some(t=>t.draft&&t.start>=row.leftStart&&t.end<=position))return null;
    const index=owner.parts.findIndex(t=>t.id===row.id);
    if(index<1||owner.parts.slice(0,index+2).some(t=>t.hole||isNode(t)&&!this.builder.complete(t)))return null;
    const members=this.divisionMembers(p,row.leftStart,position);
    if(!members.length)return null;
    const frame=pairedFrame('(',')',members,c=>this.fresh(c,'AUTO',row.id),{kind:'fraction-power',operator:row.id});
    const power=this.fresh('^',origin,row.id),tokens=[...frame,power];
    return this.replace(row.leftStart,position,tokens.map(t=>t.char).join(''),origin,row.id,tokens,{caretAnchor:power.id,leave:true});
  }
