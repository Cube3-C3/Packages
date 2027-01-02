// Paint only visible source glyphs and native MathML operators. A native
// fraction/radical has its own ink; its children retain independent colours.
// Hidden syntax (power joins, log separators, invisible fences) is not a glyph.
function selectionInk(units,start,end,only=null){
  const selected=new Set();
  if(start>=end)return selected;
  for(const u of units){
    if(u.start>=end||u.end<=start||u.kind==='hole'||u.zoneSlot||u.dom.hasAttribute('data-mixed-join')||only&&!only.has(u.key))continue;
    const tag=u.dom?.localName;
    const ink=u.inkDom||(u.kind==='glyph'&&(['mi','mn','mo','mtext'].includes(tag)||u.dom?.hasAttribute?.('data-fence'))?u.dom:
      u.kind==='fraction'&&tag==='mfrac'?u.dom:
      u.kind==='prefix'&&['msqrt','mroot'].includes(tag)?u.dom:null);
    if(ink)selected.add(ink);
    // The virtual degree belongs to the radical but has no editable token.
    if(!only&&u.implicitDegree&&u.rootRange&&start<=u.rootRange[0]&&end>=u.rootRange[1])selected.add(u.implicitDegree);
  }
  return selected;
}
function paintSymbolSelection(field,start,end,preview,only=null){
  const selected=selectionInk(field.units,start,end,only),previous=field.selectionStyled||new Set();
  field.formula.classList.toggle('selection-active',start<end);
  field.formula.dataset.selectionPreview=preview||'selection';
  for(const node of previous)if(!selected.has(node))node.classList.remove('selection-symbol');
  for(const node of selected)node.classList.add('selection-symbol');
  field.selectionStyled=selected;
  paintEnclosureInk(field);
}
// Structural-axis metrics, independent of individual glyph heights.
