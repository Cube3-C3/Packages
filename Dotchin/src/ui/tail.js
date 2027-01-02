
// Retain the MathML row only for an unchanged prefix of complete glyphs.
// Any structural change, selection replacement or ambiguous address takes
// the ordinary projection path, including all enclosure and motion effects.
function plainTail(field,v){
  if(!v.complete||!field.renderComplete||!v.text||!field.renderText||
     field.enclosureInk?.length||field.composing||
     Math.abs(v.map.length-field.units.length)!==1)return null;
  const root=v.tree,body=root.parts[0],digits=body?.kind==='number'&&body.parts.length===1&&body.parts[0].kind==='integer';
  if(root.kind!=='expression'||root.parts.length!==1)return null;
  if(!digits&&!(body?.kind==='binod'&&body.meta.implicit&&body.parts.length===v.map.length&&
      body.parts.every(p=>p.kind==='variable'&&p.parts.length===1&&p.parts[0].kind==='variable_base'&&p.parts[0].parts.length===1)))return null;
  const leaf=digits?body.parts[0]:body;
  const row=field.formula.firstElementChild?.firstElementChild?.firstElementChild;
  const parent=digits?row?.firstElementChild:row;
  if(parent?.getAttribute('data-block')!==leaf.id||parent.childElementCount!==field.units.length||
      !v.map.every((m,i)=>!m.draft&&m.origin!=='AUTO'&&(digits?/^[0-9]$/:/^[a-zA-Z]$/).test(m.char)&&
        (i>=field.units.length||field.units[i].key==='glyph:'+m.id&&field.units[i].dom.textContent===m.char)))return null;
  return {parent,leaf,digits};
}
