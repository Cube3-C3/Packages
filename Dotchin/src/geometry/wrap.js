
// Wrap only the projection. Every editable glyph is moved once and retains
// its unit, ID and selection binding. Continuation signs have no source slot.
function wrapField(field,v){
  const {formula,viewport,content}=field, original=formula.firstElementChild;
  const style=getComputedStyle(content);
  const width=Math.floor(parseFloat(getComputedStyle(viewport).maxWidth)-
    parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)-10);
  if(!v.text||!original||!(width>0)||rect(original).width<=width)return;
  const parents=new Map(),restores=[];
  const cells=[...original.querySelectorAll('mtable[data-logic] > mtr > mtd')].filter(c=>!c.querySelector('[data-logic]'));
  const tokens=new Map(v.map.map(t=>['glyph:'+t.id,t])),blocks=new Map();
  const collect=n=>{blocks.set(n.id,n);for(const p of n.parts)if(isNode(p))collect(p);};
  collect(v.tree);
  const ranks={'⇔':0,'⇒':0,'∨':1,'⊕':1,'∧':2,'&':2};
  const em=parseFloat(getComputedStyle(original).fontSize);
  function flow(dom,width,cell=false){
  const items=[];
  function add(element,rank=null,mark=null){
    const r=rect(element);
    items.push({element,rank,mark,left:r.left,right:r.right});
  }
  function split(element,kind){
    const block=blocks.get(element.getAttribute('data-block'));
    const token=tokens.get(element.getAttribute('data-unit'));
    if(element.localName==='mo'&&token){
      if(kind==='collection'&&token.role==='logical')return add(element,ranks[token.char]??0,element.textContent);
      if(kind==='relation'&&(token.role==='comparison'||cell&&/[=<>≤≥≠]/.test(token.char)))return add(element,3,element.textContent);
      if(kind==='binod'&&token.role==='operator')return add(element,'+-−±'.includes(token.char)?4:5,element.textContent);
    }
    if(cell&&!block&&element.localName==='mrow'){
      for(const child of element.children)split(child,'relation');
      return;
    }
    if(!block||block.meta.grouped||element.localName!=='mrow')return add(element);
    const parts=[...element.children];
    if(['number','integer','fractional','variable','variable_base','unit_name','function_name'].includes(block.kind)){
      const glyphs=[...element.querySelectorAll('[data-unit]')];
      if(glyphs.length<7||!glyphs.every(g=>['mn','mi'].includes(g.localName)||
         tokens.get(g.getAttribute('data-unit'))?.role==='decimal'))return add(element);
      glyphs.forEach((g,i)=>add(g,i+1<glyphs.length?6:null,i+1<glyphs.length?'…':null));
      return;
    }
    if(!['expression','binod','relation','collection'].includes(block.kind))return add(element);
    let operands=0;
    for(const child of parts){
      if(block.kind==='binod'&&blocks.has(child.getAttribute('data-block'))){
        const gap=operands++;
        if(gap&&(block.meta.implicit||block.meta.implicitGaps?.includes(gap))){
          const x=rect(child).left;
          items.push({left:x,right:x,mark:'·',rank:5});
        }
      }
      split(child,block.kind);
    }
  }
  for(const child of dom.children)split(child);
  const lines=[];
  let start=0,previous=null;
  while(start<items.length){
    const left=items[start].left, room=width-(previous?1.35*em:0);
    let best=null,overflow=false;
    for(let i=start;i<items.length;i++){
      const item=items[i],size=item.right-left;
      if(size>room)overflow=true;
      if(item.rank!==null&&i+1<items.length&&(i>start||item.rank===6)){
        const extra=item.rank===6?1.1*em:item.element?0:em;
        if(size+extra<=room){
          // Prefer the last three operator opportunities, as in Matchin.
          if(item.rank<6)(best??={ops:[]}).ops.push(i);
          else (best??={ops:[]}).content=i;
        }else if(!best&&item.rank!==6){best={ops:[i]};overflow=true;}
      }
      if(overflow&&best)break;
    }
    const cut=overflow&&best ? (cell?best.ops:best.ops.slice(-3)).reduce((a,i)=>
      a==null||items[i].rank<=items[a].rank?i:a,null)??best.content : null;
    lines.push({start,end:cut??items.length-1,previous,next:cut==null?null:items[cut]});
    if(cut==null)break;
    previous=items[cut];start=cut+1;
  }
  if(lines.length<2)return;
  const mark=char=>{
    const m=math('mo');m.textContent=char;m.setAttribute('data-continuation',char);
    m.setAttribute('aria-hidden','true');m.setAttribute('lspace','0');m.setAttribute('rspace','0');
    return m;
  };
  // Keep the original skeleton for a tail edit or resize. Do not copy
  // draggable/interactive math or manufacture duplicate data-unit IDs.
  for(const {element} of items)if(element&&!parents.has(element.parentNode))
    parents.set(element.parentNode,[...element.parentNode.childNodes]);
  const top=[...dom.childNodes];
  const rows=lines.map(({start,end,previous,next},i)=>{
    const row=math('mrow'),line=cell?math('mtd'):i?dom.cloneNode(false):dom;
    if(previous)row.append(mark(previous.mark));
    for(let j=start;j<=end;j++)if(items[j].element)row.append(items[j].element);
    if(next&&(!next.element||next.rank===6))row.append(mark(next.mark));
    line.replaceChildren(row);line.classList.add('input-line');
    return line;
  });
  if(cell){
    const table=math('mtable',...rows.map(line=>math('mtr',line)));
    table.setAttribute('data-wrap','');
    dom.replaceChildren(table);
    restores.push(()=>dom.replaceChildren(...top));
  }else{
    formula.replaceChildren(...rows);
    restores.push(()=>{dom.replaceChildren(...top);dom.classList.remove('input-line');formula.replaceChildren(dom);});
  }
  }
  if(cells.length){
    const bounds=rect(original);
    const plans=cells.map(c=>[c,width-(rect(c).left-bounds.left)-em*.85]);
    for(const [cell,room] of plans)if(rect(cell).width>room)flow(cell,Math.max(2*em,room),true);
  }else flow(original,width);
  if(!restores.length)return;
  field.unwrap=()=>{
    for(const [parent,nodes] of parents)parent.replaceChildren(...nodes);
    for(const restore of restores)restore();
    field.unwrap=null;
  };
  settleEnclosures(field);
}
