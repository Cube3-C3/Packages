
function authoredMixedJoin(group,complete){
  if(group?.kind!=='expression'||!group.meta.grouped||!group.meta.closed||group.parts.length!==3||!complete(group))return null;
  const [open,sum,close]=group.parts;
  if(group.parts.length!==3||open?.char!=='('||close?.char!==')'||open.autoGroup||close.autoGroup||close.pairedWith!==open.id)return null;
  if(sum?.kind!=='binod'||sum.meta.operator!=='+'||sum.parts.length!==3)return null;
  const [whole,join,right]=sum.parts;
  if(!isNode(whole)||join?.char!=='+'||join.role!=='operator'||join.mixedJoin||join.explicitJoin)return null;
  // Only the executor's fraction shell is transparent here. An extra
  // authored group around the right operand is not silently discarded.
  const fraction=right?.kind==='expression'&&right.parts[0]?.autoGroup?.kind==='fraction-shell'
    ? right.parts.filter(isNode)[0]:right;
  return fraction?.kind==='binod'&&['/','÷'].includes(fraction.meta.operator)&&complete(fraction)?join:null;
}
