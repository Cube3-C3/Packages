'use strict';

const dotchinUI=(() => {
const {Editor,characters,argumentSlots,isSymbolOffset}=dotchinCore;
const isNode=p=>!!p?.kind;
const isToken=p=>!!p?.char;

const MATH='http://www.w3.org/1998/Math/MathML';
const clean=text=>String(text).replace(/[\r\n\t]/gu,'');
const isWord=c=>/^[\p{L}\p{M}\p{N}_]$/u.test(c);
const clamp=(n,a,b)=>Math.min(Math.max(n,a),Math.max(a,b));
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
const math=(tag,...children)=>{const n=document.createElementNS(MATH,tag);for(const c of children)if(c)n.append(c);return n;};
const box=(left,top,width,height)=>({left,top,right:left+width,bottom:top+height,width,height});
const rect=n=>n.getBoundingClientRect();
const point=(x,r)=>({x,y:r.top,height:Math.max(14,r.height)});

// Keep selection and release effects independent of glyph geometry.
function visualSnapshot(field) {
  const origin=field.content.getBoundingClientRect(), points=new Map();
  for(const node of field.formula.querySelectorAll('[data-motion-id]')){
    const rule=node.localName==='mfrac';
    const r=node.getBoundingClientRect();
    if(!r.width || !r.height||node.hasAttribute('data-fence'))continue;
    points.set(node.getAttribute('data-motion-id'),{rule,x:r.left-origin.left,y:r.top-origin.top,w:r.width,state:node.getAttribute('data-state'),
      system:node.hasAttribute('data-auto'),group:node.getAttribute('data-membership')||''});
  }
  return points;
}

function transitionVisuals(field,before,action){
  const after=visualSnapshot(field);
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  let released=[];
  for(const [id,old] of before){
    const next=after.get(id);
    if(!next){if(old.system||old.rule)released.push(old);continue;}
    if(old.group&&old.group!==next.group||old.state==='waiting'&&next.state!=='waiting')released.push(next);
  }
  field.content.querySelector('.reverse-wave')?.remove();
  if(released.length && ['DELETE','UNDO','CLEAR_REJECTION','FOCUS'].includes(action)){
    const mark=document.createElement('span');mark.className='reverse-wave';mark.textContent='‹  ‹  ‹';mark.setAttribute('aria-hidden','true');
    const left=Math.min(...released.map(p=>p.x)),right=Math.max(...released.map(p=>p.x+p.w));
    Object.assign(mark.style,{left:left+'px',top:Math.min(...released.map(p=>p.y))+'px'});
    field.content.append(mark);const a=mark.animate([{transform:'translateX('+Math.max(8,right-left-15)+'px)',opacity:0},{opacity:.28,offset:.3},{transform:'none',opacity:0}],{duration:245});a.onfinish=()=>mark.remove();
  }
}

// Pair identity comes from the editor, including re-pairing at a stable ID.
function editingEffects(field,v,previousHeight,action){
  const {root,formula,viewport}=field;
  const old=field.fences||new Map(),next=new Map(),partners=new Map();
  const animate=action!=='RESIZE'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
  for(const t of v.map)if(t.pairedWith){
    partners.set(t.id,t.pairedWith);partners.set(t.pairedWith,t.id);
  }
  for(const {anchor,svg} of field.enclosureInk||[]){
    const id=anchor.getAttribute('data-motion-id');
    if(!id||!visibleFence(anchor))continue;
    const mate=partners.get(id),prior=old.get(id);
    next.set(id,{svg,mate,auto:anchor.hasAttribute('data-auto')});
    if(!animate)continue;
    if(mate&&mate!==prior?.mate)svg.classList.add('pair-on');
    else if(prior?.mate&&!mate&&anchor.classList.contains('is-draft'))svg.classList.add('pair-off');
  }
  field.fences=next;
  root.querySelectorAll('.released-fence').forEach(n=>n.remove());
  if(animate)for(const [id,f] of old){
    if(!f.auto||!f.mate||next.has(id)||next.has(f.mate))continue;
    const echo=f.svg.cloneNode(true);
    echo.classList.remove('pair-on','pair-off');
    echo.classList.add('released-fence');echo.removeAttribute('data-enclosure-key');
    formula.append(echo);
    echo.animate([{opacity:1,filter:'drop-shadow(0 0 3px white)'},{opacity:0,transform:'scaleY(.65)'}],
      {duration:185,easing:'ease-out'}).onfinish=()=>echo.remove();
  }
  const lines=[...formula.querySelectorAll('mtable[data-logic]')];
  const count=lines.reduce((n,t)=>n+t.children.length-1,0);
  const delta=count-(field.logicCount||0);field.logicCount=count;
  if(!delta||!animate)return;
  field.animateCaret=true;
  const h=rect(viewport).height;
  if(Math.abs(h-previousHeight)>1){
    field.rowFlight=viewport.animate([{height:previousHeight+'px'},{height:h+'px'}],
      {duration:180,easing:'ease-out'});
    field.rowFlight.onfinish=()=>field.schedule(true);
  }
  if(delta>0)for(const table of lines){
    table.previousElementSibling?.classList.add('logic-open');
  }
}
function rejectedInput(field,text){
  const {root,content,caretTarget:p}=field;
  if(!p)return;
  const mark=el('span','refused-input',String.fromCodePoint(text.codePointAt(0)));
  mark.setAttribute('aria-hidden','true');
  const r=rect(root),b=rect(content);
  Object.assign(mark.style,{left:b.left-r.left+p.left-root.clientLeft+'px',
    top:b.top-r.top+p.top-root.clientTop+'px',fontSize:p.height/1.18+'px',lineHeight:p.height+'px'});
  root.append(mark);
  field.refusalTimer=setTimeout(()=>mark.remove(),330);
}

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
// A closed authored (a + b/c) is an additive group, not a new
// arithmetic operation. The sole plus may be folded in its projection.
function presentDotchin(field,v,{tail=null}={}){
function authoredMixedJoin(group,complete){
  if(group?.kind!=='expression'||!group.meta.grouped||!group.meta.closed||!complete(group))return null;
  const [open,sum,close]=group.parts;
  if(group.parts.length!==3||open?.char!=='('||close?.char!==')'||open.autoGroup||close.autoGroup||close.pairedWith!==open.id)return null;
  if(sum?.kind!=='binod'||sum.meta.operator!=='+'||sum.parts.length!==3)return null;
  const [whole,join,right]=sum.parts;
  if(!isNode(whole)||join?.char!=='+'||join.role!=='operator'||join.mixedJoin)return null;
  // Only the executor's fraction shell is transparent here. An extra
  // authored group around the right operand is not silently discarded.
  const fraction=right?.kind==='expression'&&right.parts[0]?.autoGroup?.kind==='fraction-shell'
    ? right.parts.filter(isNode)[0]:right;
  return fraction?.kind==='binod'&&['/','÷'].includes(fraction.meta.operator)&&complete(fraction)?join:null;
}
  const states=new Map(v.states.symbols.map(s=>[s.id,s.state]));
  const causes=new Set(v.states.zones.flatMap(z=>z.causes));
  const memberships=new Map(),depths=new Map();
  function groups(node,path,depth){
    depths.set(node.id,depth);
    const scope=node.meta.grouped?[...path,node.id]:path;
    const spatial=node.kind==='binod'&&['/','÷','^'].includes(node.meta.operator);
    for(const part of node.parts){
      if(isNode(part))groups(part,spatial?[...scope,part.id]:scope,depth+1);
      else if(isToken(part))memberships.set(part.id,scope.join('/'));
    }
  }
  groups(v.tree,[],0);
  const maps=new Map(v.map.map(t=>[t.id,t])),units=[],zones=[];
  const root=v.tree;
  const completed=new Set(v.states.blocks.filter(b=>b.state==='chill').map(b=>b.id));
  const foldedJoins=new Set(),foldedGroups=new Set();
  const collectMixed=n=>{
    const join=authoredMixedJoin(n,b=>completed.has(b.id));
    if(join){foldedJoins.add(join.id);foldedGroups.add(n.id);}
    for(const child of n.parts.filter(isNode))collectMixed(child);
  };
  collectMixed(root);
  const extras=new Map(),ranges=v.ranges;
  for(const t of v.entries.filter(t=>maps.get(t.id).draft)){
    const m=maps.get(t.id),draft=v.drafts.find(d=>d.root===t.id);
    let owner=ranges.has(draft?.presentationOwner)?draft.presentationOwner:root.id,best=-1;
    if(owner===root.id)for(const [id,r] of ranges)if(r.ids.length&&r.start<=m.start&&r.end>=m.end&&depths.get(id)>best){owner=id;best=depths.get(id);}
    const list=extras.get(owner)||[];list.push(t);extras.set(owner,list);
  }
  const mapped=parts=>parts.flatMap(p=>isNode(p)?[...characters(p)]:isToken(p)?[p]:[]).map(t=>maps.get(t.id)).filter(Boolean);
  const attach=(dom,parts,kind='glyph',details={})=>{
    const ms=mapped(parts);if(!ms.length)return dom;
    const key=kind+':'+ms.map(m=>m.id).join(',');
    dom.setAttribute('data-unit',key);
    if((kind==='glyph'&&(dom.localName!=='mspace'||dom.hasAttribute('data-fence')))||kind==='fraction'){
      dom.setAttribute('data-motion-id',ms.map(m=>m.id).join(','));
      const auto=ms.some(m=>m.origin==='AUTO'),waiting=ms.some(m=>m.draft||causes.has(m.id)||states.get(m.id)==='draft');
      if(auto)dom.setAttribute('data-auto','');
      dom.setAttribute('data-state',waiting?'waiting':'complete');
      dom.setAttribute('data-membership',memberships.get(ms[0].id)||'');
    }
    if(ms.some(m=>m.draft||causes.has(m.id)||states.get(m.id)==='draft')){
      const ink=details.inkDom||dom;
      if(kind==='join'){
        // A power/index separator has no ink. Dim the adjacent base glyph.
        const base=details.before,leaves=base?.querySelectorAll('mn,mi,mo');
        (leaves?.[leaves.length-1]||base)?.classList.add('is-draft');
      }else if(kind!=='close')ink.classList.add('is-draft');
    }
    units.push({key,dom,kind,start:ms[0].start,end:ms.at(-1).end,...details});return dom;
  };
  const mobile=typeof matchMedia==='function'&&matchMedia('(max-width:600px), (pointer:coarse)').matches;
  const fence=(text,role='')=>{
    const n=math(mobile?'mo':'mspace');n.setAttribute('data-fence',text);n.setAttribute('data-fence-role',role);
    n.classList.add('fence-glyph');
    if(mobile){
      n.textContent=text;
      for(const [key,value] of Object.entries({stretchy:'true',symmetric:'true',lspace:'0em',rspace:'0em',fence:'true'}))n.setAttribute(key,value);
      return n;
    }
    n.setAttribute('width','0.32em');n.setAttribute('height','0px');n.setAttribute('depth','0px');return n;
  };
  const defaultDegree=()=>{const n=math('mn');n.textContent='2';n.setAttribute('opacity','0');n.setAttribute('data-default-degree','');return n;};
  const radical=(body,degree=defaultDegree())=>{
    const probe=math('mspace');probe.setAttribute('width','0px');probe.setAttribute('height','0px');probe.setAttribute('depth','0px');probe.setAttribute('data-axis-probe','');
    const pad=math('mpadded',math('mrow',body,probe)),root=math(degree?'mroot':'msqrt',pad,...(degree?[degree]:[]));
    root.classList.add('enclosure-root');
    return {root,wrapper:math('mpadded',root),pad};
  };
  const glyph=(parts,tag='mo',text=null)=>{
    const visible=parts.filter(t=>maps.has(t.id));if(!visible.length)return null;
    if(visible.length===1&&(visible[0].mixedJoin||foldedJoins.has(visible[0].id))){
      const gap=math('mspace');gap.setAttribute('width','0.12em');gap.setAttribute('data-mixed-join','');if(foldedJoins.has(visible[0].id))gap.setAttribute('data-authored-mixed-join','');return attach(gap,visible);
    }
    const n=math(tag);n.textContent=text??visible.map(t=>(tag==='mn'?({'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9'})[t.char]:null)??({'*':'·','-':'−','⁻':'−','⁺':'+'}[t.char]||t.char)).join('');
    if(tag==='mi')n.setAttribute('mathvariant','normal');
    if(tag==='mo'&&(/^[()\[\]{}]$/.test(n.textContent)||/^[|‖]$/.test(n.textContent)&&visible.some(t=>t.role==='open'||t.role==='close')))
      return attach(fence(n.textContent,visible[0].role),visible);
    if(tag==='mo'&&visible[0].role==='operator'&&['+','−','·','×','±'].includes(n.textContent)){
      const gap=maps.get(visible[0].id)?.owner?.kind==='unod'?'0em':'0.18em';
      n.setAttribute('lspace',gap);n.setAttribute('rspace',gap);
    }
    if(tag==='mo'&&n.textContent===':'){
      n.setAttribute('lspace','.18em');n.setAttribute('rspace','.18em');
    }
    if(tag==='mo'&&['%','‰'].includes(n.textContent)){
      n.setAttribute('form','postfix');n.setAttribute('lspace','.04em');n.setAttribute('rspace','0em');
    }
    if(visible.every(t=>['decimal','separator'].includes(t.role))){n.setAttribute('lspace','0.08em');n.setAttribute('rspace','0.08em');}
    return attach(n,visible);
  };
  const content=(parts,tag)=>{
    const clusters=[];for(const t of parts.filter(t=>maps.has(t.id))){if(/^\p{M}$/u.test(t.char)&&clusters.length)clusters.at(-1).push(t);else clusters.push([t]);}
    return math('mrow',...clusters.map(ts=>glyph(ts,tag)));
  };
  const extent=p=>{
    const range=isNode(p)?ranges.get(p.id):isToken(p)?maps.get(p.id):null;
    return range&&range.ids?.length!==0?[range.start,range.end]:null;
  };
  const hole=(p,owner,position)=>{
    const anchor=v.map.find(m=>p.id?.split(':').includes(m.id));position=position??anchor?.end??v.caret;
    const n=math('mspace');n.setAttribute('width','.18em');n.setAttribute('height','.75em');n.setAttribute('depth','.2em');n.classList.add('math-hole');
    const key='hole:'+p.id;n.setAttribute('data-unit',key);units.push({key,dom:n,kind:'hole',start:position,end:position,owner});return n;
  };
  const row=(parts,owner)=>math('mrow',...parts.map((p,i)=>{
    if(isNode(p))return node(p);
    if(p?.hole){const after=parts.slice(i+1).map(extent).find(Boolean),before=parts.slice(0,i).reverse().map(extent).find(Boolean);return hole(p,owner,after?.[0]??before?.[1]);}
    if(['spacing','quantity_separator'].includes(p.role)){const gap=math('mspace');gap.setAttribute('width','0.22em');return attach(gap,[p]);}
    return glyph([p],p.role==='digits'?'mn':['name','unit_name'].includes(p.role)||p.role?.startsWith('index:')?'mi':'mo');
  }));
  const child=(p,owner,position)=>p?.hole?hole(p,owner,position):node(p);
  const syntax=(dom,parts,kind,details)=>attach(dom,parts,kind,details);
  const logarithm = (name,list,exponent=null) => {
    const [basePart,argPart]=argumentSlots(list);
    const open=list.parts.find(t=>t.role==='open'), close=list.parts.find(t=>t.role==='close');
    const separator=list.parts.find(t=>t.role==='separator');
    const base=child(basePart,list.id,maps.get(open?.id)?.end);
    const head=math(exponent?'msubsup':'msub',name,base,exponent);
    head.setAttribute('class','log-head');
    const body=argPart?child(argPart,list.id,maps.get(separator?.id)?.end):null;
    if(open)syntax(base,[open],'prefix',{body:base});
    if(separator && !isNode(argPart) && v.spatial?.role==='base' && v.caret===maps.get(separator.id)?.start){
      const edge=syntax(math('mspace'),[separator],'prefix',{body:base});
      return math('mrow',head,edge);
    }
    const opening=separator?glyph([separator],'mo','('):null;
    if(opening){
      opening.setAttribute('data-fence-role','open');
    }
    const result=math('mrow',head,opening,body,close&&separator?glyph([close]):null);
    return result;
  };

  const divisionToken=t=>isToken(t)&&t.role==='operator'&&['/','÷'].includes(t.char);
  const fractionNode=n=>n?.kind==='binod'&&divisionToken(n.parts.at(-2));
  function hideRoundGroup(group,slot,outer=slot){
    if(!group?.meta?.grouped||!group.meta.closed)return;
    if(mobile&&group.parts[0]?.origin==='AUTO'&&!group.parts[0]?.autoGroup?.mandatory&&group.parts[0]?.autoGroup?.kind!=='fraction-shell')return;
    const open=group.parts.find(t=>t.role==='open'),close=group.parts.findLast(t=>t.role==='close');
    if(open?.char!=='('||close?.char!==')')return;
    for(const t of [open,close]){
      const u=units.find(u=>u.key==='glyph:'+t.id);
      if(u){u.dom.classList.add('zone-fence');u.zoneSlot=slot;u.zoneEdge=t.role;u.zoneOuter=outer;}
    }
  }
  // The executor keeps same-priority operations as a flat left-associative
  // BINOD. Project every division as a genuine mfrac, including intermediate
  // fractions, without inventing tokens or changing the tree.
  function productChain(n){
    let left=child(n.parts[0],n.id),leftNode=n.parts[0];
    for(let i=1;i<n.parts.length;i+=2){
      const op=n.parts[i],rightNode=n.parts[i+1],right=child(rightNode,n.id,maps.get(op.id)?.end);
      if(divisionToken(op)){
        const out=math('mfrac',left,right),operator=maps.get(op.id),lowerRange=v.ranges.get(rightNode?.id);
        hideRoundGroup(leftNode,left,out);hideRoundGroup(rightNode,right,out);
        for(const [group,slot,role,end] of [[leftNode,left,'numerator',operator?.start],[rightNode,right,'denominator',lowerRange?.end??operator?.end]]){
          const close=group?.meta?.grouped&&group.parts.findLast(t=>t.role==='close');
          zones.push({slot,outer:out,main:left,owner:n.id,node:group?.id,operator:op.id,
            end:maps.get(close?.id)?.start??end,outerEnd:lowerRange?.end??operator?.end,role,fraction:true});
        }
        left=syntax(out,[op],'fraction',{before:left,after:right});
      }else left=math('mrow',left,glyph([op]),right);
      leftNode=null;
    }
    return left;
  }
  function node(n){const dom=renderNode(n);if(dom)dom.setAttribute('data-block',n.id);return dom;}
    // Keep source offsets across a line break. Conjunction binds tighter.
    function stack(items,ops){
      if(!ops.length)return items[0];
      const union=ops.some(t=>t.char==='∨'),rows=[],breaks=[];
      let first=0;
      for(let i=0;i<=ops.length;i++){
        if(i<ops.length&&union&&ops[i].char!=='∨')continue;
        rows.push(stack(items.slice(first,i+1),ops.slice(first,i)));
        if(i<ops.length)breaks.push(ops[i]);
        first=i+1;
      }
      const table=math('mtable',...rows.map(r=>math('mtr',math('mtd',r))));
      table.setAttribute('data-logic',union?'∨':'∧');
      breaks.forEach((op,i)=>syntax(rows[i+1],[op],'line-break',{}));
      return table;
    }

  // The parser can temporarily absorb the following relation into the
  // preceding operand. Partition by surviving link IDs before painting.
  function pendingRows(){
    const links=v.map.filter(m=>['∧','&','∨'].includes(m.char)&&(m.draft||m.role==='logical'));
    if(!links.length||!v.drafts.length||v.map.some(m=>m.role==='logical'&&!links.includes(m)))return;
    if(!links.some(m=>m.draft)&&root.kind==='collection'&&!extras.has(root.id))return;
    const entries=new Map(v.entries.map(t=>[t.id,t]));
    const pieces=new Map();
    function collect(n){
      const r=ranges.get(n.id);
      if(!r?.ids.length)return;
      if(!extras.has(n.id)&&!links.some(m=>m.start>=r.start&&m.start<r.end)&&
         !v.map.some(m=>m.draft&&m.start>=r.start&&m.start<r.end)){
        pieces.set(r.start,{n,end:r.end});return;
      }
      n.parts.filter(isNode).forEach(collect);
    }
    collect(root);
    const rows=[],parts=[];
    let skip=0,start=0;
    function flush(){
      rows.push(parts.length?row(parts,root.id):hole({id:'empty-row-'+rows.length},root.id,start));
      parts.length=0;
    }
    for(const m of v.map){
      if(m.start<skip)continue;
      if(links.includes(m)){flush();start=m.end;continue;}
      const piece=pieces.get(m.start);
      if(piece){parts.push(piece.n);skip=piece.end;}
      else parts.push(entries.get(m.id));
    }
    flush();
    return stack(rows,links.map(m=>entries.get(m.id)));
  }
  function renderNode(n){
    let parts=n.parts;
    // A suspended token between the operator and its operand belongs
    // beside that operand. Flattening the owner would erase its register.
    const extra=extras.get(n.id);
    const spatialExtra=extra&&n.kind==='binod'&&['^','/','÷'].includes(n.meta.operator)&&
      parts.length===3&&parts[1].role==='operator'&&maps.has(parts[1].id);
    if(extra&&!spatialExtra){
      parts=[...parts];for(const t of extras.get(n.id)){const at=parts.findIndex(p=>(extent(p)?.[0]??Infinity)>maps.get(t.id).start);parts.splice(at<0?parts.length:at,0,t);}
      return row(parts,n.id);
    }
    const children=parts.filter(p=>isNode(p)||p?.hole),tokens=role=>parts.filter(p=>isToken(p)&&p.role===role);
    switch(n.kind){
      case 'integer':return content(tokens('digits'),'mn');
      case 'dimension_unit':return content(tokens('unit_name'),'mi');
      case 'quantity':{
        const value=child(children[0],n.id),dimension=child(children[1],n.id),gap=math('mspace');gap.setAttribute('width','0.22em');
        syntax(gap,tokens('quantity_separator'),'glyph');
        const scalar=children[0];
        if(scalar?.kind==='binod'&&scalar.meta.operatorKey!=='^'&&n.meta.expanded){const l=fence('(','open'),r=fence(')','close');return math('mrow',l,value,r,gap,dimension);}
        return math('mrow',value,gap,dimension);
      }
      case 'variable_base':case 'function_name':return content(tokens('name'),'mi');
      case 'periodic':return row(parts,n.id);
      case 'variable':{
        if(children.length!==2)return row(parts,n.id);
        const base=child(children[0],n.id),index=child(children[1],n.id),out=math('msub',base,index);
        for(const u of units)if(u.zoneSlot===index)u.zoneOuter=out;
        syntax(out,children[1].parts.filter(p=>isToken(p)&&p.role==='base_separator'),'join',{before:base,after:index});return out;
      }
      case 'index_list':{
        const members=parts.filter(p=>!isToken(p)||p.role!=='base_separator');
        const visible=members.filter(p=>!isToken(p)||!['open','close'].includes(p.role));
        const last=visible.at(-1),needsHole=!last||isToken(last)&&last.role==='separator';
        if(needsHole){
          const at=members.findIndex(p=>isToken(p)&&p.role==='close');
          members.splice(at<0?members.length:at,0,{hole:true,id:'index-vacancy:'+n.id.replaceAll(':','_')});
        }
        const out=row(members,n.id);
        for(const t of [...tokens('open'),...tokens('close')]){
          const u=units.find(u=>u.key==='glyph:'+t.id);
          if(u){u.dom.classList.add('zone-fence');u.zoneSlot=out;u.zoneEdge=t.role;}
        }
        return out;
      }
      case 'binod':{
        const op=n.meta.operator,operator=tokens('operator');
        if(op==='^' && children.length===3 && children[2].kind==='argument_list' &&
            children[2].meta.function==='log'){
          const name=child(children[0],n.id), exponent=child(children[1],n.id);
          const out=logarithm(name,children[2],exponent);
          return syntax(out,operator,'join',{before:name,after:exponent});
        }
        if(n.parts.length>3&&n.parts.length%2===1&&n.parts.some(divisionToken)&&n.parts.every((p,i)=>i%2===0?isNode(p)||p?.hole:isToken(p)&&p.role==='operator'&&['*','×','·',':','/','÷'].includes(p.char)))return productChain(n);
        if(children.length===2&&(['/','÷'].includes(op)||op==='^')){
          let left=child(children[0],n.id,extent(children[0])?.[0]??maps.get(operator[0]?.id)?.start);let right=child(children[1],n.id,maps.get(operator[0]?.id)?.end);
          if(spatialExtra){
            const sign=maps.get(operator[0].id);
            const beside=(slot,items,boundary)=>{
              if(!items.length)return slot;
              const prefix=items.filter(t=>maps.get(t.id).start<boundary);
              return math('mrow',...prefix.map(t=>glyph([t])),slot,...items.slice(prefix.length).map(t=>glyph([t])));
            };
            left=beside(left,extra.filter(t=>maps.get(t.id).end<=sign.start),extent(children[0])?.[0]??sign.start);
            right=beside(right,extra.filter(t=>maps.get(t.id).start>=sign.end),extent(children[1])?.[0]??sign.end);
          }
          if(op==='^'&&(fractionNode(children[0])||children[0]?.kind==='function'&&['root','sqrt'].includes(children[0].meta.symbol)||(n.meta.derived||children[0]?.meta?.derived)&&['binod','unod','quantity'].includes(children[0]?.kind))){const l=fence('(','open'),r=fence(')','close');left=math('mrow',l,left,r);}
          const slots=op==='^'?[[children[1],right]]:[[children[0],left],[children[1],right]];
          for(const [group,slot] of slots){
            if(op==='^')hideRoundGroup(group,slot);
            else{
              hideRoundGroup(group,slot);
              // The bar itself groups one authored pair on each side.
              // Keep the source tokens so undo and editing retain their addresses.
              if(group?.parts?.[0]?.autoGroup?.mandatory&&group.parts.length===3)
                hideRoundGroup(group.parts[1],slot);
            }
          }
          const wrapped=children[0], call=wrapped.kind==='function'?wrapped:
            wrapped.meta?.grouped && wrapped.parts.filter(isNode).length===1?wrapped.parts.find(isNode):null;
          const addZones = (outer,main=left) => {
            const outerRange=v.ranges.get(n.id);
            for(const [group,slot] of slots){
              const slotRange=v.ranges.get(group.id);
              if(!slotRange?.ids.length || !outerRange?.ids.length)continue;
              const close=group.meta?.grouped&&group.parts.findLast(t=>t.role==='close');
              zones.push({slot,outer,main,owner:n.id,node:group.id,operator:operator[0]?.id,end:maps.get(close?.id)?.start??slotRange.end,
                outerEnd:outerRange.end,role:op==='^'?'exponent':slot===left?'numerator':'denominator',
                fraction:op!=='^'});
            }
          };
          if(op==='^' && call?.kind==='function' && call.meta.registration==='registered'){
            const name=left.querySelector('[data-block="'+call.parts[0].id+'"]');
            if(name){
              if(name.parentElement.classList.contains('log-head')){
                const script=name.parentElement;
                const combined=math('msubsup');combined.classList.add('log-head');
                script.replaceWith(combined);
                combined.append(...script.children,right);
              }else{
                const power=math('msup');name.replaceWith(power);power.append(name,right);
              }
              for(const t of wrapped.kind==='function'?[]:wrapped.parts.filter(isToken)){
                const u=units.find(u=>u.key==='glyph:'+t.id);
                if(u){u.dom.classList.add('zone-fence');u.zoneSlot=left;u.zoneEdge=t.role;}
              }
              addZones(left,name);
              return syntax(left,operator,'join',{before:name,after:right});
            }
          }
          const out=math(['/','÷'].includes(op)?'mfrac':'msup',left,right);
          addZones(out);
          for(const u of units)if(slots.some(([,slot])=>slot===u.zoneSlot))u.zoneOuter=out;
          return syntax(out,operator,['/','÷'].includes(op)?'fraction':'join',{before:left,after:right});
        }
        if(n.meta.implicit&&children.length===2&&!operator.length)return math('mrow',child(children[0],n.id),child(children[1],n.id));
        if(n.meta.derived&&children.length===2&&operator.length){const values=children.map(c=>{const dom=child(c,n.id);if(c.kind==='binod'&&(c.meta.priority||0)<(n.meta.priority||0)){const l=fence('(','open'),r=fence(')','close');return math('mrow',l,dom,r);}return dom;});return math('mrow',values[0],glyph(operator),values[1]);}
        return row(parts,n.id);
      }
      case 'collection':{
        const links=tokens('logical');
        if(!links.length||links.some(t=>!['∧','&','∨'].includes(t.char)))return row(parts,n.id);
        const table=stack(children.map(node),links);
        const outer=math('mrow',glyph(tokens('open')),table,glyph(tokens('close')));
        for(const t of [...tokens('open'),...tokens('close')]){
          const u=units.find(u=>u.key==='glyph:'+t.id);
          if(u){u.dom.classList.add('zone-fence');u.zoneSlot=table;u.zoneEdge=t.role;u.zoneOuter=outer;}
        }
        return outer;
      }
      case 'relation':return !n.meta.comparison?row(parts,n.id):math('mrow',child(children[0],n.id),glyph(tokens('comparison'),'mo',n.meta.comparison),child(children[1],n.id));
      case 'domain':{
        const out=n.meta.mode==='named'?glyph(tokens('name'),'mi',n.meta.set):row(parts,n.id);
        out.setAttribute('data-domain-mode',n.meta.mode);
        return out;
      }
      case 'unod':{
        if(n.meta.position==='prefix'&&tokens('operator')[0]?.char==='√'){
          const body=child(children[0],n.id,maps.get(tokens('operator')[0].id)?.end),degree=defaultDegree(),{root:out,wrapper}=radical(body,degree);
          syntax(out,tokens('operator'),'prefix',{body,implicitDegree:degree,rootRange:extent(n)});zones.push({slot:body,outer:out,main:body,owner:n.id,node:children[0]?.id,role:'argument'},{slot:degree,outer:out,main:body,owner:n.id,role:'degree'});return wrapper;
        }
        return row(parts,n.id);
      }
      case 'function':{
        const name=children.find(p=>p.kind==='function_name'),list=children.find(p=>p.kind==='argument_list');
        const label=name?.parts.filter(isToken).map(t=>t.char).join(''),args=list?.parts.filter(p=>isNode(p)||p?.hole)||[];
        const open=list?.parts.filter(p=>isToken(p)&&p.role==='open')||[],close=list?.parts.filter(p=>isToken(p)&&p.role==='close')||[],sep=list?.parts.filter(p=>isToken(p)&&p.role==='separator')||[];
        if(['root','sqrt'].includes(label)&&args.length>=1&&args.length<=2){
          const body=child(args[0],list.id,maps.get(open[0]?.id)?.end);
          const degree=args[1]&&!args[1].hole?child(args[1],list.id,maps.get(sep[0]?.id)?.end):defaultDegree();
          const {root:out,wrapper}=radical(body,degree);
          syntax(out,[...name.parts,...open],'prefix',{body,implicitDegree:degree.hasAttribute('data-default-degree')?degree:null,rootRange:extent(n)});syntax(out,close,'close',{body,outer:out});
          if(sep.length)syntax(degree,sep,'degree-separator',{before:body,after:degree});
          zones.push({slot:body,outer:out,main:body,owner:n.id,node:args[0]?.id,role:'argument'},
            {slot:degree,outer:out,main:body,owner:n.id,node:args[1]?.id,role:'degree'});
          return wrapper;
        }
        if(label==='log'&&list&&args.length)
          return logarithm(child(name,n.id),list);
        return row(parts,n.id);
      }
      default:return row(parts,n.id);
    }
  }
  if(tail){
    const {parent,leaf,digits}=tail;
    if(v.map.length>field.units.length){
      const last=leaf.parts.at(-1);
      parent.append(digits?glyph([last],'mn'):node(last));
      field.units.push(...units);
    }else{
      parent.lastElementChild.remove();
      field.units.pop();
    }
    return;
  }
  const result=math('math');result.setAttribute('display','inline');result.setAttribute('displaystyle','true');result.setAttribute('aria-hidden','true');
  if(!v.text){const placeholder=math('mtext');placeholder.textContent='Введите выражение';placeholder.classList.add('placeholder');result.append(placeholder);}
  else result.append(pendingRows()||node(root));
  // An authored round group containing just a fraction needs no visual
  // parentheses unless it is the base of a power. Its source pair survives.
  const scan=(n,parent=null)=>{
    if(!isNode(n))return;
    const operands=n.parts.filter(isNode);
    const powerBase=parent?.kind==='binod'&&parent.meta.operator==='^'&&parent.parts[0]===n;
    const mixed=foldedGroups.has(n.id)||n.parts[0]?.autoGroup?.kind==='mixed-number'&&operands.length===1&&operands[0].parts.some(t=>t.mixedJoin);
    if(n.kind==='expression'&&n.meta.grouped&&operands.length===1&&!powerBase&&(mixed||fractionNode(operands[0])&&(!v.fractionShells||n.parts[0]?.autoGroup?.kind==='fraction-shell'))){
      const slot=[...result.querySelectorAll('[data-block]')].find(el=>el.getAttribute('data-block')===operands[0].id);
      if(slot)hideRoundGroup(n,slot,slot);
    }
    for(const p of operands)scan(p,n);
  };
  scan(root);
  return {dom:result,units,zones};
}
// Paint only visible source glyphs and native MathML operators. A native
// fraction/radical has its own ink; its children retain independent colours.
// Hidden syntax (power joins, log separators, invisible fences) is not a glyph.
function selectionInk(units,start,end,only=null){
  const selected=new Set();
  if(start>=end)return selected;
  for(const u of units){
    if(u.start>=end||u.end<=start||u.kind==='hole'||u.zoneSlot&&!only||only&&!only.has(u.key))continue;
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
function enclosureMetrics(axis,top,bottom,em,stacked=false){
  const step=em*.14,minimum=em*.56,pad=em*.055;
  const snap=n=>Math.ceil(Math.max(0,n-minimum)/step-1e-8)*step+minimum;
  let up=snap(axis-top+pad),down=snap(bottom-axis+pad);
  if(!stacked)up=down=Math.max(up,down);
  return {axis,top:axis-up,bottom:axis+down,height:up+down,up,down};
}
// MathML rows include struts, hidden fences and script padding. Measure
// the visible edge of the contents after settling each inner fraction.
function fractionInk(row){
  const boxes=Array.from(row.querySelectorAll('mi,mn,mo,mtext,.math-hole,.enclosure-root>mpadded'))
    .filter(n=>!n.closest('.zone-fence,[data-default-degree]')).map(rect).filter(r=>r.height&&r.width);
  if(!boxes.length)return rect(row);
  return {top:Math.min(...boxes.map(r=>r.top)),bottom:Math.max(...boxes.map(r=>r.bottom))};
}
function fractionMid(a,b){
  return (rect(a).bottom+(a.inkBottom??0)+rect(b).top+(b.inkTop??0))/2;
}
function visibleFence(n){return n?.hasAttribute?.('data-fence')&&!n.classList.contains('zone-fence');}
function enclosureAxis(n){
  if(!n||visibleFence(n)||n.localName==='mspace')return null;
  if(n.localName==='mfrac'&&n.firstElementChild&&n.lastElementChild){
    return {axis:fractionMid(n.firstElementChild,n.lastElementChild),stacked:true};
  }
  if(['msub','msup','msubsup','mroot','msqrt','mover'].includes(n.localName))return enclosureAxis(n.firstElementChild);
  if(['mi','mn','mo','mtext'].includes(n.localName)){
    const r=rect(n);return r.height?{axis:(r.top+r.bottom)/2,stacked:false}:null;
  }
  const axes=[...n.children||[]].map(enclosureAxis).filter(Boolean);
  return axes.find(a=>a.stacked)||axes[0]||null;
}
function enclosureFor(nodes,em,axisHint=null){
  const content=nodes.filter(n=>!visibleFence(n)&&!n.classList?.contains('zone-fence'));
  const axes=content.map(enclosureAxis).filter(Boolean),a=axes.find(x=>x.stacked)||axes[0];
  const axis=a?.stacked?a.axis:axisHint??a?.axis??0;
  // Only structures can expand the nominal register. Ordinary glyphs cannot.
  const structural=content.filter(n=>n.matches?.('mfrac,msup,msub,msubsup,mroot,msqrt,mover,mpadded')||
    n.querySelector?.('mfrac,msup,msub,msubsup,mroot,msqrt,mover,[data-fence]'));
  const extent=structural.map(rect).filter(r=>r.height>0);
  const top=Math.min(axis-em*.45,...extent.map(r=>r.top));
  const bottom=Math.max(axis+em*.45,...extent.map(r=>r.bottom));
  return enclosureMetrics(axis,top,bottom,em,!!a?.stacked);
}
// Radicals share the quantized structural register of paired fences.
// Only their roof has an additional clearance; no glyph-dependent padding.
function radicalMetrics(body,em,baseline){
  const m=enclosureFor([body],em,baseline-em*.25),roofGap=em*.10;
  const top=m.top-roofGap,bottom=m.bottom;
  return {...m,top,bottom,height:bottom-top,roofGap,above:baseline-top,below:bottom-baseline};
}
function fenceSide(n,stack){
  const t=n.getAttribute('data-fence'),role=n.getAttribute('data-fence-role');
  if(role==='open'||role==='close')return role;
  if('([{'.includes(t))return 'open';
  if(')]}'.includes(t))return 'close';
  return stack.at(-1)?.getAttribute('data-fence')===t?'close':'open';
}
function fencePairs(children){
  const stack=[],pairs=[];
  const compatible=(a,b)=>a==='('&&[')',']'].includes(b)||a==='['&&[')',']'].includes(b)||({'{':'}','|':'|','‖':'‖'})[a]===b;
  children.forEach((n,i)=>{
    if(!visibleFence(n))return;
    if(fenceSide(n,stack.map(x=>x.n))==='open'){stack.push({n,i});return;}
    const last=stack.at(-1);
    if(last&&compatible(last.n.getAttribute('data-fence'),n.getAttribute('data-fence'))){
      stack.pop();pairs.push({left:last.n,right:n,body:children.slice(last.i+1,i)});
    }else pairs.push({left:null,right:n,body:children.slice(0,i)});
  });
  for(const a of stack.reverse())pairs.push({left:a.n,right:null,body:children.slice(a.i+1)});
  return pairs;
}
function fencePath(t,w,h){
  const a=w*.22,b=w*.78,m=h/2,k=Math.min(h*.18,w*.8);
  if(t==='|')return 'M '+w/2+' 1 V '+(h-1);
  if(t==='‖')return 'M '+w*.33+' 1 V '+(h-1)+' M '+w*.67+' 1 V '+(h-1);
  if(t==='['||t===']'){const x=t==='['?a:b,y=t==='['?b:a;return 'M '+y+' 1 H '+x+' V '+(h-1)+' H '+y;}
  if(t==='{'||t==='}'){const x=t==='{'?b:a,y=w*.5,tip=t==='{'?a:b;return 'M '+x+' 1 Q '+y+' 1 '+y+' '+k+' V '+(m-k)+' Q '+y+' '+m+' '+tip+' '+m+' Q '+y+' '+m+' '+y+' '+(m+k)+' V '+(h-k)+' Q '+y+' '+(h-1)+' '+x+' '+(h-1);}
  const x=t==='('?b:a,y=t==='('?a:b;
  return 'M '+x+' 1 C '+y+' '+(h*.20)+' '+y+' '+(h*.80)+' '+x+' '+(h-1);
}
function enclosureKey(n,part){
  const id=n.getAttribute('data-motion-id')||n.getAttribute('data-unit');
  if(id)return id+':'+part;
  const owner=n.closest('[data-block]')?.getAttribute('data-block')||'root';
  return owner+':'+part+':'+[...n.parentElement.children].indexOf(n)+':'+(n.getAttribute('data-fence')||n.localName);
}
function paintEnclosureInk(field){
  const active=field.formula.classList.contains('selection-active');
  for(const o of field.enclosureInk||[]){
    const selected=o.anchor.classList.contains('selection-symbol');
    const ink=active?(selected?'var(--selected)':'var(--context)'):
      o.anchor.classList.contains('is-draft')?'var(--draft)':'var(--ink)';
    o.svg.style.color=ink;
  }
}
function settleEnclosures(field){
  const formula=field.formula,roots=formula.querySelectorAll('math');if(!roots.length)return;
  const root=formula;
  for(const o of field.enclosureInk||[])o.svg.remove();
  field.enclosureInk=[];
  for(const n of root.querySelectorAll('[data-fence]')){
    if(n.localName==='mo'){n.classList.remove('svg-covered');continue;}
    n.setAttribute('height','0px');n.setAttribute('depth','0px');
    n.setAttribute('width',n.classList.contains('zone-fence')?'0px':(n.getAttribute('data-fence')==='|'?'0.23em':'0.32em'));
  }
  for(const n of root.querySelectorAll('.enclosure-root')){
    n.style.removeProperty('--degree-shift');n.style.removeProperty('--degree-x');
    for(const a of ['height','depth'])n.firstElementChild.removeAttribute(a);
    for(const a of ['width','lspace','height','depth'])n.parentElement.removeAttribute(a);
  }
  const emOf=n=>parseFloat(getComputedStyle(n).fontSize)||parseFloat(getComputedStyle(formula).fontSize)||34;
  // Postorder: nested structure is settled before its enclosing pair.
  const radicals=new Map(),nativeBodies=new Map();
  for(const frac of root.querySelectorAll('mfrac')){
    frac.setAttribute('linethickness','0px');
    frac.style.paddingBlock='0px';
    for(const child of frac.children)child.style.setProperty('--fraction-offset','0px');
  }
  const visit=n=>{
    for(const child of [...n.children])visit(child);
    if(n.localName==='mfrac'){
      // Equal clearance on both sides, independent of native numerator
      // shifts, glyph ascenders and nesting. Settle inner fractions first.
      const [a,b]=n.children,upper=fractionInk(a),lower=fractionInk(b);
      a.inkBottom=upper.bottom-rect(a).bottom;
      b.inkTop=lower.top-rect(b).top;
      const shift=(lower.top-upper.bottom)/2-emOf(n)*.14;
      a.style.setProperty('--fraction-offset',shift+'px');
      b.style.setProperty('--fraction-offset',-shift+'px');
      const bounds=rect(n);
      n.style.paddingBlock=Math.max(0,bounds.top-upper.top-shift)+'px '+Math.max(0,lower.bottom-shift-bounds.bottom)+'px';
      return;
    }
    if(n.classList.contains('enclosure-root')){
      const pad=n.firstElementChild,row=pad.firstElementChild,body=row.firstElementChild,em=emOf(n);
      const probe=row.lastElementChild,baseline=rect(probe).bottom,m=radicalMetrics(body,em,baseline);
      radicals.set(n,{above:m.above,below:m.below,probe});
      // Absolute ascent/descent, as for the fences, not positive increments
      // on top of a browser's glyph-dependent native MathML box.
      pad.setAttribute('height',Math.max(0,m.above).toFixed(2)+'px');
      pad.setAttribute('depth',Math.max(0,m.below).toFixed(2)+'px');
      if(n.localName==='mroot'){
        // Keep the degree's own structural axis on a single upper track.
        // Native mroot otherwise raises the whole degree when it is a fraction.
        const degree=n.lastElementChild,i=rect(degree),base=rect(probe).bottom;
        const axis=enclosureAxis(degree)?.axis??(i.top+i.bottom)/2;
        const target=base-m.above+m.height*.20;
        n.style.setProperty('--degree-shift',(target-axis).toFixed(2)+'px');
        // Mirror the exponent contact: the right edge faces the radical stem.
        const edge=rect(pad).left-em*.29;
        n.style.setProperty('--degree-x',(edge-i.right).toFixed(2)+'px');
        const d=rect(degree),top=Math.min(base-m.above,d.top),bottom=Math.max(base+m.below,d.bottom);
        // Reserve the actual shifted envelope, not the native high placement.
        n.parentElement.setAttribute('height',Math.max(0,base-top).toFixed(2)+'px');
        n.parentElement.setAttribute('depth',Math.max(0,bottom-base).toFixed(2)+'px');
      }
      const native=rect(n),b=rect(pad),degree=n.localName==='mroot'?rect(n.lastElementChild):null;
      const reserve=Math.max(em*.52,degree?degree.width+em*.31:0),delta=Math.max(0,reserve-(b.left-native.left));
      n.parentElement.setAttribute('lspace',delta.toFixed(2)+'px');
      n.parentElement.setAttribute('width',Math.max(0,native.width+delta).toFixed(2)+'px');
      return;
    }
    const pairs=fencePairs([...n.children]);
    for(const pair of pairs){
      const anchor=pair.left||pair.right;
      if(anchor.localName==='mo'){
        for(const f of [pair.left,pair.right])if(f)nativeBodies.set(f,pair.body);
        continue;
      }
      const em=emOf(anchor),baseline=rect(anchor).bottom;
      const m=enclosureFor(pair.body,em,baseline-em*.25);
      const reservations=[pair.left,pair.right].filter(Boolean).map(f=>({f,base:rect(f).bottom}));
      for(const {f,base} of reservations){
        f.setAttribute('height',Math.max(0,base-m.top).toFixed(2)+'px');
        f.setAttribute('depth',Math.max(0,m.bottom-base).toFixed(2)+'px');
      }
    }
  };
  roots.forEach(visit);
  const origin=rect(formula),ns='http://www.w3.org/2000/svg';
  function draw(anchor,part,x,y,w,h,d){
    if(w<=0||h<=0)return;
    const svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path'),key=enclosureKey(anchor,part);
    svg.classList.add('enclosure-ink');svg.setAttribute('aria-hidden','true');svg.setAttribute('viewBox','0 0 '+w+' '+h);svg.setAttribute('preserveAspectRatio','none');
    svg.dataset.enclosurePart=part;svg.dataset.enclosureKey=key;
    p.setAttribute('d',d);p.setAttribute('fill','none');p.setAttribute('stroke','currentColor');p.setAttribute('stroke-width','1.65');p.setAttribute('vector-effect','non-scaling-stroke');p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');svg.append(p);
    const target={left:(x-origin.left)+'px',top:(y-origin.top)+'px',width:w+'px',height:h+'px'};
    Object.assign(svg.style,target);formula.append(svg);field.enclosureInk.push({svg,anchor,key});
    if(anchor.localName==='mo')anchor.classList.add('svg-covered');
  }
  for(const n of root.querySelectorAll('mfrac')){
    const r=rect(n),axis=fractionMid(n.firstElementChild,n.lastElementChild);
    draw(n,'fraction-bar',r.left,axis-1,r.width,2,'M 0 1 H '+r.width);
  }
  for(const n of root.querySelectorAll('[data-fence]')){
    if(!visibleFence(n))continue;
    const r=rect(n),body=nativeBodies.get(n);
    const m=body&&enclosureFor(body,emOf(n),(r.top+r.bottom)/2);
    const top=m?Math.min(r.top,m.top):r.top,h=(m?Math.max(r.bottom,m.bottom):r.bottom)-top;
    draw(n,'fence',r.left,top,r.width,h,fencePath(n.getAttribute('data-fence'),r.width,h));
  }
  for(const n of root.querySelectorAll('.enclosure-root')){
    const metric=radicals.get(n);if(!metric)continue;
    const b=rect(n.firstElementChild),em=emOf(n),w=em*.49,baseline=rect(metric.probe).bottom;
    const y=baseline-metric.above,h=metric.above+metric.below;
    const x=b.left-w,hook='M 1 '+(h*.67)+' L '+(w*.22)+' '+(h*.61)+' L '+(w*.42)+' '+(h-1)+' L '+(w-1)+' 1';
    draw(n,'root-hook',x,y,w,h,hook);
    const bar=b.width+1;draw(n,'root-bar',b.left-1,y,bar,2,'M 0 1 H '+bar);
  }
  paintEnclosureInk(field);
}

// ── Места каретки ─────────────────────────────────────────────────────────────
// Текстовая позиция — это промежуток между символами. На экране у одного промежутка
// может быть несколько допустимых «мест» (конец знаменателя и точка после дроби на
// строке; начало числителя и точка после «+»). Раньше выбор между ними делал
// жёсткий приоритет и сбрасывался при каждой правке, отсюда прыжки.
// Теперь: стопы одной строки сливаются в одно место (каретка в середине зазора
// оператора), разные строки остаются разными местами, а выбор между ними задаёт
// (1) явное действие — клик, вертикальная стрелка, ввод символа — иначе
// (2) близость к предыдущему положению каретки.
const DEPTH_TAGS=new Set(['mfrac','msup','msub','msubsup','msqrt','mroot','mover']);
const MERGE_X=28,MERGE_OVERLAP=.3,STICKY=40;
const depthOf=(field,node)=>{let d=0;for(let n=node?.parentElement;n&&n!==field.formula;n=n.parentElement)if(DEPTH_TAGS.has(n.localName))d++;return d;};
const pinOf=place=>({position:place.position,keys:new Set(place.members.map(m=>m.key+'|'+m.edge))});
function unitGeometry(u){
  if(u.kind==='degree-separator')return null;
  if(u.zoneSlot){
    const inner=rect(u.zoneSlot),outer=rect(u.zoneOuter||u.zoneSlot),open=u.zoneEdge==='open';
    const inside={...point(open?inner.left:inner.right,inner),el:u.zoneSlot};
    const outside={...point(open?outer.left:outer.right,box(outer.left,(outer.top+outer.bottom)/2-10,outer.width,20)),el:u.zoneOuter||u.zoneSlot};
    return {rect:box(inside.x,inside.y,0,inside.height),left:open?outside:inside,right:open?inside:outside};
  }
  const r=rect(u.dom);if(!r.width&&!r.height)return null;
  const at=(x,box,el)=>({...point(x,box),el});
  // The adjacent glyphs (or the draft hole) already supply both stops.
  if(u.kind==='line-break')return null;
  if(u.kind==='fraction'||u.kind==='join'){
    const a=rect(u.before),b=rect(u.after),h=Math.max(4,Math.min(a.height,b.height)*.14);
    const paint=u.kind==='fraction'?box(r.left,fractionMid(u.before,u.after)-h/2,r.width,h):box(Math.min(a.right,b.left)-2,b.top,5,Math.max(8,b.height));
    return {...u,rect:paint,left:at(a.right,a,u.before),right:at(b.left,b,u.after)};
  }
  if(u.kind==='prefix'){
    const b=rect(u.body),paint=box(r.left,r.top,Math.max(5,b.left-r.left),r.height);
    return {...u,rect:paint,left:at(r.left-2,r,u.dom),right:at(b.left,b,u.body)};
  }
  if(u.kind==='close'){
    const b=rect(u.body),outer=rect(u.outer);return {...u,rect:box(b.right,b.top,Math.max(3,outer.right-b.right+4),b.height),left:at(b.right,b,u.body),right:at(outer.right+4,b,u.outer)};
  }
  return {...u,rect:r,left:at(r.left,r,u.dom),right:at(r.right,r,u.dom)};
}
// Раскладка считается один раз на отрисовку и хранится относительно .math-content,
// поэтому не зависит ни от прокрутки, ни от положения поля.
function fractionPlace(field,address,base=rect(field.content)){
  const zone=field.zones.find(z=>z.operator===address.operator&&z.role==='numerator');
  const lower=field.zones.find(z=>z.operator===address.operator&&z.role==='denominator');
  if(!zone||!lower)return null;
  const outer=zone.outer,slot=address.role==='numerator'?zone.slot:address.role==='denominator'?lower.slot:outer;
  const r=rect(slot),isOutside=address.role==='outside',left=address.edge==='before'||address.edge.endsWith('start');
  const axis=isOutside?fractionMid(zone.slot,lower.slot):caretLineAxis(slot)??(r.top+r.bottom)/2;
  const height=Math.max(16,parseFloat(getComputedStyle(field.formula).fontSize)||34);
  const x=(left?r.left:r.right)-base.left+(isOutside?(left?-3:3):0),y=axis-base.top-height/2;
  const member={position:address.position,x,y,height,key:address.key,edge:left?'left':'right',kind:'fraction-address',ustart:address.position,uend:address.position,depth:depthOf(field,slot),el:slot};
  return {position:address.position,x,y,height,depth:member.depth,members:[member],fraction:address,top:y,bottom:y+height,minX:x,maxX:x,exit:!left};
}
function measure(field,view=null){
  if(field.layout)return field.layout;
  const base=rect(field.content),units=[],all=[],route=view?.fractionRoute??field.editor.fractionRoute?.()??{points:[],hidden:[]};
  const mixedFences=new Set(route.mixedFenceIds||[]),aliases=route.mixedAliases||{};
  const canonical=position=>{const seen=new Set();while(Object.hasOwn(aliases,position)&&!seen.has(position)){seen.add(position);position=aliases[position];}return position;};
  for(const u of field.units){
    if(mixedFences.has(u.key.split(':').at(-1)))continue;
    const g=unitGeometry(u);if(!g)continue;
    const stop=(s,edge,position)=>({position:canonical(position),x:s.x-base.left,y:s.y-base.top,height:s.height,key:u.key,edge,kind:u.kind,ustart:u.start,uend:u.end,depth:depthOf(field,s.el),el:s.el});
    units.push({key:u.key,kind:u.kind,start:u.start,end:u.end,rect:box(g.rect.left-base.left,g.rect.top-base.top,g.rect.width,g.rect.height)});
    all.push(stop(g.left,'left',u.start));
    if(u.kind!=='hole')all.push(stop(g.right,'right',u.end));
  }
  if(!all.length){const r=rect(field.formula);all.push({position:0,x:r.left+2-base.left,y:r.top+2-base.top,height:36,key:'empty',edge:'left',kind:'hole',ustart:0,uend:0,depth:0});}
  const byPosition=new Map(),places=[],overlap=(g,s)=>Math.min(g.bottom,s.y+s.height)-Math.max(g.top,s.y);
  for(const s of all)(byPosition.get(s.position)||byPosition.set(s.position,[]).get(s.position)).push(s);
  const order=[...byPosition.keys()].sort((a,b)=>a-b);
  for(const position of order){
    const groups=[];
    for(const s of byPosition.get(position).sort((a,b)=>a.x-b.x)){
      const g=groups.find(g=>g.depth===s.depth&&overlap(g,s)>=MERGE_OVERLAP*Math.min(g.height,s.height)&&s.x-g.maxX<=MERGE_X);
      if(g){g.members.push(s);g.maxX=Math.max(g.maxX,s.x);g.top=Math.min(g.top,s.y);g.bottom=Math.max(g.bottom,s.y+s.height);g.height=g.bottom-g.top;}
      else groups.push({position,depth:s.depth,members:[s],minX:s.x,maxX:s.x,top:s.y,bottom:s.y+s.height,height:s.height});
    }
    // Порядок мест внутри одного промежутка — порядок обхода слева направо: сначала выходы
    // (правые края, от самой вложенной строки наружу), затем входы (левые края, снаружи внутрь).
    const done=groups.map(g=>({...g,x:(g.minX+g.maxX)/2,y:g.top,hole:g.members.some(m=>m.kind==='hole'),exit:g.members.some(m=>m.edge==='right')}));
    done.sort((a,b)=>a.exit!==b.exit?(a.exit?-1:1):a.exit?b.depth-a.depth||a.x-b.x:a.depth-b.depth||a.x-b.x);
    byPosition.set(position,done);
    places.push(...byPosition.get(position));
  }
  // At the invisible opening use the actual first whole-part glyph,
  // not a second contact inherited from the preceding sign.
  for(const pos of route.mixedOpenings||[]){
    const list=byPosition.get(pos)||[],actual=list.find(p=>p.members.some(m=>m.edge==='left'&&m.ustart===pos));
    if(actual)byPosition.set(pos,[actual]);
  }
  const hidden=new Set(route.hidden),grouped=new Map();
  for(const a of route.points){const place=fractionPlace(field,a,base);if(place)(grouped.get(a.position)||grouped.set(a.position,[]).get(a.position)).push(place);}
  // At division boundaries only the executor's ordered addresses survive.
  // Normal positions elsewhere keep their existing geometric stops.
  for(const pos of hidden)byPosition.delete(pos);
  for(const [pos,ps] of grouped)byPosition.set(pos,ps);
  const ordered=[...byPosition.keys()].sort((a,b)=>a-b).flatMap(pos=>byPosition.get(pos));
  return field.layout={units,places:ordered,byPosition};
}
const centre=p=>p.y+p.height/2;
const closest=(list,x,y)=>{let best=null,score=Infinity;for(const p of list){const s=Math.hypot(p.x-x,centre(p)-y);if(s<score){best=p;score=s;}}return best;};
function resolvePlace(field,position=field.head,view=null){
  const L=measure(field,view),list=L.byPosition.get(position);
  if(!list){let best=null;for(const p of L.places)if(!best||Math.abs(p.position-position)<Math.abs(best.position-position))best=p;return best;}
  const address=view?view.fractionAddress:field.editor.fractionAddress?.();
  if(address&&address.position===position){const p=list.find(p=>p.fraction?.key===address.key);if(p)return p;}
  if(list.length===1)return list[0];
  const pin=field.pin;
  if(pin?.position===position){
    // Только что введённый символ: каретка остаётся у его правого края.
    if(pin.hug){const found=list.filter(p=>p.members.some(m=>m.edge==='right'&&m.ustart<=pin.hug.start&&m.uend===pin.hug.end));
      if(found.length)return found.sort((a,b)=>Math.min(...a.members.map(m=>m.uend-m.ustart))-Math.min(...b.members.map(m=>m.uend-m.ustart)))[0];}
    if(pin.keys){const found=list.find(p=>p.members.some(m=>pin.keys.has(m.key+'|'+m.edge)));if(found)return found;}
  }
  // Structural contacts can disambiguate a source offset before geometry is used.
  if(view && position===view.caret && view.address?.owner){
    const matches=list.filter(p=>p.members.some(m=>blockAncestors(field,m.el).includes(view.address.owner)));
    if(matches.length===1)return matches[0];
  }
  // Иначе — место, ближайшее к тому, где каретка только что была.
  return field.lastPoint?closest(list,field.lastPoint.x,field.lastPoint.y):list.find(p=>p.hole)||list[0];
}
// Structural address -> geometry. The source offset alone cannot distinguish
// the end of a power/denominator from the central line at the same offset.
function blockAncestors(field,node){
  const ids=[];for(let n=node;n&&n!==field.formula;n=n.parentElement){const id=n.getAttribute?.('data-block');if(id)ids.push(id);}return ids;
}
function blockDom(field,id){
  return id?[...field.formula.querySelectorAll('[data-block]')].find(n=>n.getAttribute('data-block')===id):null;
}
function tokenUnit(field,id){
  if(!id)return null;
  return field.units.find(u=>u.key==='glyph:'+id)||field.units.find(u=>u.key.split(':').at(-1).split(',').includes(id));
}
function roleZone(field,s){
  return field.zones.find(z=>z.role===s.role&&s.operator&&z.operator===s.operator)||
    field.zones.find(z=>z.role===s.role&&(s.node&&z.node===s.node||z.owner===s.componentNode));
}
// Caret size belongs to the typographic register, not to the hit glyph.
const CARET_SCRIPTS=new Set(['msup','msub','msubsup','mroot']);
function caretRegister(node,formula){
  let level=0;
  for(let n=node;n&&n!==formula;n=n.parentElement){
    const p=n.parentElement;
    if(p&&CARET_SCRIPTS.has(p.localName)&&p.firstElementChild!==n)level++;
  }
  return Math.min(level,2);
}
function caretRegisterHeight(fs,s1,s2,level){
  return Math.round(fs*1.18*(level===0?1:level===1?s1:s2)*10)/10;
}
// Numerator and denominator are separate rows, not smaller script registers.
// The base of a power or root belongs to its surrounding line.
function caretLine(node,formula){
  let n=node;
  while(n?.parentElement&&n.parentElement!==formula){
    const p=n.parentElement;
    if(p.localName==='mtd'||p.localName==='mfrac'||CARET_SCRIPTS.has(p.localName)&&p.firstElementChild!==n||
       p.localName==='mover'&&p.firstElementChild!==n)break;
    n=p;
  }
  return n;
}
function caretLineAxis(node){
  if(!node)return null;
  const r=rect(node),middle=(r.top+r.bottom)/2,tag=node.localName;
  if(tag==='mfrac'&&node.firstElementChild&&node.lastElementChild)
    return fractionMid(node.firstElementChild,node.lastElementChild);
  if(CARET_SCRIPTS.has(tag)||tag==='msqrt'||tag==='mover')
    return node.firstElementChild?caretLineAxis(node.firstElementChild):middle;
  if(['mi','mn','mtext','mo'].includes(tag)){
    if(node.classList?.contains('zone-fence')||node.classList?.contains('fence-glyph')||
       tag==='mo'&&/^[|‖]$/.test(node.textContent))return null;
    return r.height?middle:null;
  }
  // Prefer alphabetic/numeric ink to tall fences or a native operator.
  const children=[...node.children||[]];
  const ordinary=children.filter(c=>!['mfrac','mo'].includes(c.localName));
  for(const c of [...ordinary,...children.filter(c=>!ordinary.includes(c))]){
    const axis=caretLineAxis(c);if(Number.isFinite(axis))return axis;
  }
  return null;
}
function standardCaretPoint(field,p){
  const style=getComputedStyle(field.formula),fs=parseFloat(style.fontSize)||34;
  const s1=parseFloat(style.getPropertyValue('--s1'))||.72,s2=parseFloat(style.getPropertyValue('--s2'))||.56;
  const anchor=p.inkAnchor||null;
  const level=Math.min(2,caretRegister(anchor,field.formula)+(p.virtualScript?1:0));
  const height=caretRegisterHeight(fs,s1,s2,level);
  const rawAxis=p.y+p.height/2;
  let axis=p.virtualScript?rawAxis:caretLineAxis(caretLine(anchor,field.formula));
  if(!Number.isFinite(axis))axis=rawAxis;
  return {...p,y:axis-height/2,height,register:level};
}
function mainLinePoint(field,s){
  const zone=roleZone(field,s)||field.zones.find(z=>s.operator&&z.operator===s.operator)||field.zones.find(z=>z.owner===s.componentNode);
  const component=s.component==='division'?(zone?.outer||blockDom(field,s.componentNode)):(blockDom(field,s.componentNode)||zone?.outer);
  const owner=blockDom(field,s.owner);
  const unit=tokenUnit(field,s.anchor);
  const anchor=unit?.dom||owner||component;
  if(!anchor&&!zone)return null;
  const r=rect(component||zone?.outer||anchor),a=rect(anchor||zone.main);
  const fs=parseFloat(getComputedStyle(field.formula).fontSize)||34;
  let axis=a.top+a.height/2,h=Math.max(16,Math.min(a.height,fs*1.1));
  if(zone?.fraction){
    const frac=zone.outer;
    if(frac.firstElementChild&&frac.lastElementChild)axis=fractionMid(frac.firstElementChild,frac.lastElementChild);
    h=clamp(fs*.82,16,56);
  }
  return {x:r.right+2,y:axis-h/2,height:h,structural:true,inkAnchor:component||zone?.outer||anchor};
}
function spatialPoint(field,view){
  const s=view.spatial;
  if(!s||field.head!==view.caret||field.anchor!==field.head)return null;
  if(s.role==='content'||s.role==='outside-division')return mainLinePoint(field,s);
  const zone=roleZone(field,s),node=blockDom(field,s.node);
  const slot=s.component==='division'?(zone?.slot||node):(node||zone?.slot);
  if(s.role==='degree'&&slot?.hasAttribute('data-default-degree')){
    const r=rect(slot);
    return {...point(r.right,r),structural:true,inkAnchor:slot};
  }
  if(slot&&s.present){
    const base=rect(field.content),places=measure(field,view).byPosition.get(view.caret)||[];
    const leftEdge=s.role==='argument'&&view.caret===s.start;
    const candidates=places.flatMap(p=>p.members.map(m=>({m,p}))).filter(({m})=>m.el&&(m.el===slot||slot.contains(m.el))&&m.edge===(leftEdge?'left':'right'));
    if(candidates.length){
      // A closer source edge within the same semantic slot is legitimate;
      // geometry must never select a different owner or lane.
      const r=rect(slot),targetX=leftEdge?r.left-base.left:field.preferredX??r.right-base.left;
      candidates.sort((a,b)=>Math.abs(a.m.x-targetX)-Math.abs(b.m.x-targetX)||b.m.depth-a.m.depth);
      const {m,p}=candidates[0];
      return {x:base.left+m.x,y:base.top+m.y,height:m.height,place:p,structural:true,inkAnchor:slot};
    }
    const r=rect(slot);
    // Hidden grouping fences have no visual width; use the actual slot edge.
    return {...point(leftEdge?r.left:r.right+1,r),structural:true,inkAnchor:slot};
  }
  const holes=field.units.filter(u=>u.kind==='hole'&&u.start===view.caret&&
    (u.owner===s.list||u.owner===s.componentNode||slot&&slot.contains(u.dom)));
  if(holes.length===1){const r=rect(holes[0].dom);return {...point(r.left,r),structural:true,inkAnchor:holes[0].dom};}
  if(slot&&!s.present){const r=rect(slot);return {...point(r.left,r),structural:true,inkAnchor:slot};}
  const nameToken=view.map.findLast(t=>t.end<= (s.nameEnd??view.caret));
  const anchor=tokenUnit(field,nameToken?.id)?.dom||tokenUnit(field,s.anchor)?.dom||blockDom(field,s.owner);
  if(!anchor)return null;
  const r=rect(anchor),h=clamp(r.height*.7,14,32);
  if(s.lane==='upper')return {x:r.right+2,y:r.top-h*.55,height:h,structural:true,inkAnchor:anchor,virtualScript:true};
  if(s.lane==='lower')return {x:r.right+2,y:r.bottom-h*.45,height:h,structural:true,inkAnchor:anchor,virtualScript:true};
  return {...point(r.right+2,r),structural:true,inkAnchor:anchor};
}
function caretPoint(field,position=field.head,view=field.editor.view()){
  const a=position===view.caret&&field.anchor===field.head?view.fractionAddress:null;
  if(a&&a.key){const p=fractionPlace(field,a);if(p){const base=rect(field.content);return standardCaretPoint(field,{x:base.left+p.x,y:base.top+p.y,height:p.height,place:p,inkAnchor:p.members[0].el,structural:true});}}
  const exact=position===view.caret?spatialPoint(field,view):null;
  if(exact)return standardCaretPoint(field,exact);
  const place=resolvePlace(field,position,view),base=rect(field.content);
  const member=[...place.members].filter(m=>m.el).sort((a,b)=>Math.abs(a.y+a.height/2-centre(place))-Math.abs(b.y+b.height/2-centre(place)))[0];
  return standardCaretPoint(field,{x:base.left+place.x,y:base.top+place.y,height:Math.max(14,place.height),place,inkAnchor:member?.el});
}
function alternateZonePoint(field,view,primary){
  const route=view.caretExit;
  if(!route||!view.spatial)return null;
  const raw=mainLinePoint(field,view.spatial),outside=raw&&standardCaretPoint(field,raw);
  if(!outside||Math.hypot(outside.x-primary.x,outside.y+outside.height/2-primary.y-primary.height/2)<6)return null;
  return outside;
}
// Only an explicit, distinguishable structural contact may select another
// address at the same source offset; geometry never silently changes it.
function focusHintForPlace(field,position,place){
  if(!place)return null;
  const places=measure(field).byPosition.get(position)||[];
  if(places.length<2)return null;
  const owners=p=>new Set(p.members.flatMap(m=>blockAncestors(field,m.el)));
  const own=owners(place),other=new Set(places.filter(p=>p!==place).flatMap(p=>[...owners(p)]));
  const address=field.editor.addressAt(position);
  const contact=address.contacts.find(c=>own.has(c.owner)&&!other.has(c.owner));
  return contact?{owner:contact.owner}:null;
}
// Two edges, not a translating rectangle: the leading edge reaches the next
// lane first. Any necessary horizontal correction occurs at the end.
function caretMotionFrames(from,to){
  const f=(x,t,b,offset)=>({left:x+'px',top:t+'px',height:Math.max(2,b-t)+'px',offset});
  const a=from.top,b=a+from.height,c=to.top,d=c+to.height;
  if(Math.abs((a+b)-(c+d))<2)return [f(from.left,a,b,0),f(to.left,c,d,1)];
  const up=(c+d)<(a+b),top=Math.min(a,c),bottom=Math.max(b,d);
  return [f(from.left,a,b,0),f(from.left,top,bottom,.43),f(from.left,c,d,.77),f(to.left,c,d,1)];
}
function drawCaret(field,target,animate){
  const c=field.caret,previous=field.caretTarget;
  const same=previous&&['left','top','height'].every(k=>Math.abs(previous[k]-target[k])<.25);
  if(same&&!c.hidden)return;
  const base=rect(field.content),r=rect(c);
  const from=field.caretFlight&&r.height?{left:r.left-base.left,top:r.top-base.top,height:r.height}:previous;
  field.caretFlight?.cancel();field.caretFlight=null;c.classList.remove('in-motion');
  field.caretTarget=target;
  Object.assign(c.style,{left:target.left+'px',top:target.top+'px',height:target.height+'px'});
  if(!animate||!from||c.hidden||same||matchMedia('(prefers-reduced-motion: reduce)').matches||!c.animate)return;
  c.classList.add('in-motion');
  const flight=c.animate(caretMotionFrames(from,target),{duration:165,easing:'cubic-bezier(.22,.65,.24,1)'});
  field.caretFlight=flight;
  flight.onfinish=()=>{if(field.caretFlight===flight){field.caretFlight=null;c.classList.remove('in-motion');}};
}
// Клик и перетаскивание: ближайшее место с учётом вертикали. Нет «зон» по юнитам,
// поэтому тонкая черта дроби, «^», знак корня больше не нужно попадать точно.
// Для перетаскивания можно передать текущее место: оно удерживается, пока другое
// не станет заметно ближе (гистерезис).
function hit(field,cx,cy,sticky=null){
  const base=rect(field.content),x=cx-base.left,y=cy-base.top,L=measure(field);
  const gap=p=>{const dx=Math.abs(x-p.x),dy=y<p.y?p.y-y:y>p.y+p.height?y-p.y-p.height:0;return dx*dx+dy*dy*2;};
  let best=null,score=Infinity;for(const p of L.places){const s=gap(p);if(s<score){best=p;score=s;}}
  const held=sticky&&L.places.find(p=>p.position===sticky.position&&p.members.some(m=>sticky.members.some(n=>n.key===m.key&&n.edge===m.edge)));
  if(held&&held!==best&&gap(held)<=score+STICKY)best=held;
  return {position:best.position,place:best};
}
function unitAt(field,cx,cy){
  const base=rect(field.content),x=cx-base.left,y=cy-base.top;let found=null,score=Infinity;
  for(const u of measure(field).units){
    const r=u.rect,dx=Math.max(r.left-x,0,x-r.right),dy=Math.max(r.top-y,0,y-r.bottom),s=dx*dx+dy*dy*5+(u.kind==='glyph'||u.kind==='hole'?0:.4);
    if(s<score){found=u;score=s;}
  }
  return found;
}

// Вертикаль внутри конструкции: из числителя вниз — знаменатель, из знаменателя вверх — числитель,
// из основания вверх — показатель и т.д. Берём соседний блок той же конструкции и в нём ближайший столбец.
const PAIRED=new Set(['mfrac','msup','msub','msubsup','mroot']);
function verticalPeer(field,current,sign,x){
  const places=measure(field).places,mid=r=>(r.top+r.bottom)/2;
  for(let n=current.members[0].el;n&&n!==field.formula;n=n.parentElement){
    const parent=n.parentElement;if(!parent||parent===field.formula)break;if(!PAIRED.has(parent.localName))continue;
    const own=mid(n.getBoundingClientRect());
    const peers=[...parent.children].filter(c=>c!==n).map(c=>({c,d:sign*(mid(c.getBoundingClientRect())-own)})).filter(o=>o.d>2).sort((a,b)=>a.d-b.d);
    for(const {c} of peers){
      const inside=places.filter(p=>p.members.some(m=>m.el&&c.contains(m.el)));
      if(inside.length)return inside.sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x))[0];
    }
  }
  return null;
}
// Native input (IME, autofill, and browsers with non-cancelable beforeinput)
// reports a changed textarea. Recover the splice at the original selection
// before falling back to a code-point diff. Repeated glyphs otherwise move the
// edit to a different token with the same spelling.
function nativeReplacement(before,value,caret){
  const {text,start,end}=before;
  if(text===value)return null;
  const splice=(from,to)=>{
    const tail=value.length-(text.length-to);
    if(tail>=from&&isSymbolOffset(text,from)&&isSymbolOffset(text,to)&&isSymbolOffset(value,tail)&&
      value.startsWith(text.slice(0,from))&&value.endsWith(text.slice(to))){
      return {start:from,end:to,text:value.slice(from,tail)};
    }
    return null;
  };
  const atSelection=splice(start,end);
  if(atSelection)return atSelection;
  const removed=text.length-value.length;
  if(removed>0&&start===end&&caret<=start&&start<=caret+removed){
    const atCaret=splice(caret,caret+removed);
    if(atCaret)return atCaret;
  }
  const old=Array.from(text),next=Array.from(value);
  let first=0,last=old.length,newLast=next.length;
  while(first<last&&first<newLast&&old[first]===next[first])first++;
  while(last>first&&newLast>first&&old[last-1]===next[newLast-1]){last--;newLast--;}
  return {start:old.slice(0,first).join('').length,end:old.slice(0,last).join('').length,text:next.slice(first,newLast).join('')};
}

// Only two separate taps on the same revision can erase the input.
function gripTaps(field){
  const {grip,editor}=field;
  const label=grip.getAttribute('aria-label'),title=grip.title;
  let armed=null,timer;
  function reset(){
    clearTimeout(timer);armed=null;grip.classList.remove('clear-armed');
    grip.title=title;grip.setAttribute('aria-label',label||title);
  }
  function begin(){
    const at=performance.now(),revision=editor.view().revision;
    const deadline=armed?.revision===revision?armed.until:0;
    reset();
    return {at,revision,deadline};
  }
  function finish(tap){
    const now=performance.now(),v=editor.view();
    if(tap.moved||now-tap.at>320||tap.revision!==v.revision||!v.text||field.taskCompleted||field.removed||field.softDeleted)return;
    if(now<tap.deadline){
      field.act({type:'REPLACE',start:0,end:v.text.length,text:'',origin:'USER'});
      field.focus();return;
    }
    armed={revision:v.revision,until:now+1000};
    grip.classList.add('clear-armed');
    grip.title='Коснитесь ещё раз, чтобы очистить поле';
    grip.setAttribute('aria-label',grip.title);
    timer=setTimeout(reset,1000);
  }
  return {begin,finish,reset};
}

function installSelectionActions(field,{isActive,isBusy,bottomLimit=()=>window.innerHeight}){
  const {root,viewport,input,editor}=field;
  const range=()=>[Math.min(field.anchor,field.head),Math.max(field.anchor,field.head)];
  // Overlay outside the scrolling MathML viewport: no layout or hit-test changes.
  const upper=el('div','selection-actions selection-actions-top'),lower=el('div','selection-actions selection-actions-bottom');
  const buttons={};
  for(const [kind,label,title,parent] of [['delete','×','Удалить выделенное',upper],['unwrap','−( )','Снять границы группы',upper],['group','( )','Группировать скобками',lower],['module','| |','Группировать модулем',lower],['root','√','Взять квадратный корень',lower]]){
    const button=el('button','selection-action '+kind,label);button.type='button';button.title=title;button.setAttribute('aria-label',title);button.dataset.selectionAction=kind;
    if(kind==='root')button.innerHTML='<svg width="20" height="18" viewBox="0 0 20 18" aria-hidden="true"><path d="M1 9h3l3 7 4-14h8" stroke="currentColor" fill="none" stroke-width="1.6"/></svg>';
    parent.append(button);buttons[kind]=button;
  }
  upper.hidden=lower.hidden=true;
  root.append(upper,lower);
  const outline=el('span','wrap-outline');
  outline.hidden=true;
  outline.setAttribute('aria-hidden','true');
  outline.innerHTML='<svg viewBox="0 0 18 32" preserveAspectRatio="none"><path d="M0 17h4l5 13L17 1h1" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>';
  root.append(outline);
  const selectionBounds=(start,end)=>{
    const rs=measure(field).units.filter(u=>u.end>start&&u.start<end).map(u=>u.rect);
    if(!rs.length)return null;
    return {left:Math.min(...rs.map(r=>r.left)),right:Math.max(...rs.map(r=>r.right)),top:Math.min(...rs.map(r=>r.top)),bottom:Math.max(...rs.map(r=>r.bottom))};
  };
  const paintActions=(v,start,end,base)=>{
    const show=isActive()&&document.activeElement===input&&start!==end&&!field.composing&&!isBusy();
    const bounds=show?selectionBounds(start,end):null;
    upper.hidden=lower.hidden=!bounds;
    if(!bounds){field.selectionPreview=null;field.selectionPlan=null;return;}
    const key=v.revision+':'+start+':'+end;
    if(field.selectionPlan?.key!==key){field.selectionPlan={key,plan:editor.selectionOperands(start,end),unwrap:editor.unwrapSelectionPlan(start,end)};field.selectionPreview=null;}
    const plan=field.selectionPlan.plan;
    buttons.group.disabled=!plan;
    buttons.unwrap.disabled=!field.selectionPlan.unwrap;
    buttons.unwrap.hidden=buttons.unwrap.disabled;
    buttons.root.disabled=buttons.module.disabled=!plan||plan.level==='logic';
    lower.dataset.selectionLevel=plan?.level||'none';
    const rr=rect(root),vr=rect(viewport);
    // Keep both rows on the original selection centre, even on hover.
    // At the screen edges only, keep the controls reachable.
    const left=Math.max(vr.left,base.left+bounds.left),right=Math.min(vr.right,base.left+bounds.right);
    if(right<left||base.top+bounds.bottom<vr.top||base.top+bounds.top>vr.bottom){upper.hidden=lower.hidden=true;return;}
    const x=(left+right)/2;
    const half=Math.max(upper.offsetWidth,lower.offsetWidth)/2;
    const safeX=clamp(x,half+3,window.innerWidth-half-3);
    const y1=Math.max(vr.top,base.top+bounds.top)-6;
    const y2=Math.min(vr.bottom,base.top+bounds.bottom)+6;
    upper.style.left=lower.style.left=(safeX-rr.left-root.clientLeft)+'px';
    upper.style.top=(Math.max(upper.offsetHeight+2,y1)-rr.top-root.clientTop)+'px';
    lower.style.top=(Math.min(bottomLimit()-lower.offsetHeight-2,y2)-rr.top-root.clientTop)+'px';
  };
  for(const [kind,button] of Object.entries(buttons)){
    button.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();});
    button.addEventListener('pointerenter',()=>{if(button.disabled)return;field.selectionPreview=kind;field.paint();});
    button.addEventListener('pointerleave',()=>{field.selectionPreview=null;field.paint();});
    button.addEventListener('click',e=>{
      e.stopPropagation();
      if(button.disabled||!isActive()||isBusy())return;
      const [start,end]=range();if(start===end)return;
      field.selectionPreview=null;
      field.act(kind==='delete'?{type:'DELETE_SELECTION',start,end}:kind==='unwrap'?{type:'UNWRAP_SELECTION',start,end}:{type:'WRAP_SELECTION',kind,start,end});
      field.focus();
    });
  }
  return (v,start,end,base)=>{
    paintActions(v,start,end,base);
    const preview=field.selectionPreview,plan=field.selectionPlan?.plan;
    const narrowed=['group','module','root'].includes(preview)&&plan;
    const box=narrowed&&selectionBounds(plan.start,plan.end);
    outline.hidden=!box;
    if(box){
      const rr=rect(root);
      outline.dataset.kind=preview;
      Object.assign(outline.style,{
        left:base.left+box.left-rr.left-root.clientLeft-6+'px',
        top:base.top+box.top-rr.top-root.clientTop-3+'px',
        width:box.right-box.left+12+'px',height:box.bottom-box.top+6+'px'
      });
    }
    const lo=narrowed?plan.start:start,hi=narrowed?plan.end:end;
    const unwrap=preview==='unwrap'?field.selectionPlan?.unwrap:null;
    const only=unwrap?new Set(['glyph:'+unwrap.open,'glyph:'+unwrap.close]):null;
    paintSymbolSelection(field,isActive()&&!box?lo:0,isActive()&&!box?hi:0,preview,only);
  };
}

function startDotchin(workspace){
const hint=workspace.querySelector('#workspace-hint');
const fields=[];let active=null,serial=0,layer=0,gesture=null,drag=null,lastTap=null,touchCreatedUntil=0;

// Chromium may synthesize a double click across fields after touch creation.
// A word selection needs both pointer presses in this viewport.
let previousViewport=null, doubleViewport=null;
workspace.addEventListener('pointerdown',e=>{
  const id=e.target.closest('.math-viewport')?.closest('[data-field]')?.dataset.field;
  doubleViewport=id && id===previousViewport ? id : null;
  previousViewport=id;
},true);

// Deletions keep the original live objects for five seconds. No expression
// text is parsed to restore a field, its confirmed structure, or its history.
const deletion=(()=>{
  const tray=el('aside','deletion-tray'),target=el('button','deletion-target'),undo=el('button','deletion-undo'),undoLabel=el('span',null,'Undo'),countdown=el('span','deletion-countdown'),notice=el('span','sr-only');
  const visual=el('span','deletion-target-visual'),label=el('span','deletion-target-label','Удалить');
  visual.setAttribute('aria-hidden','true');
  visual.innerHTML='<svg class="deletion-target-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7M14 10v7"/></svg>';
  visual.append(label);target.append(visual);
  const proximity=distance=>{
    const linear=clamp((220-distance)/140,0,1),progress=linear*linear*(3-2*linear);
    target.style.setProperty('--delete-size',(34+48*progress)+'px');
    target.style.setProperty('--delete-icon-size',(19+9*progress)+'px');
    target.style.setProperty('--delete-icon-lift',(-8*progress)+'px');
    target.style.setProperty('--delete-label-opacity',String(clamp((progress-.45)/.55,0,1)));
  };
  tray.hidden=true;target.hidden=true;undo.hidden=true;target.type=undo.type='button';target.tabIndex=-1;target.setAttribute('aria-label','Область удаления');notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');undo.append(undoLabel,countdown);tray.append(target,undo,notice);document.body.append(tray);
  const pending=new Map();let ticker=0,sequence=0;
  const latest=()=>[...pending.values()].sort((a,b)=>a.sequence-b.sequence).at(-1);
  const render=()=>{
    const ready=!!drag?.deletionReady&&!!drag?.moved;
    target.hidden=!ready;const tx=latest();undo.hidden=!tx;tray.hidden=!ready&&!tx;
    if(tx){const seconds=Math.max(1,Math.ceil((tx.deadline-Date.now())/1000));countdown.textContent=String(seconds);undo.setAttribute('aria-label','Отменить удаление. Осталось '+seconds+' секунд');}
    if(ready)target.setAttribute('aria-label','Удалить каретку при отпускании');
    if(!ready){target.classList.remove('hot');proximity(Infinity);}
  };
  const finishDrag=()=>{
    const current=drag;if(!current){render();return;}
    current.field.root.classList.remove('drop-delete-field');current.overTarget=false;
    drag=null;clearTimeout(current.deleteDelay);current.field.root.classList.remove('dragging');
    if(current.field.grip.hasPointerCapture(current.id))current.field.grip.releasePointerCapture(current.id);
    if(!current.field.softDeleted&&!current.field.removed){current.field.paint();}render();
  };
  const finalize=tx=>tx.field.destroy();
  const sweep=()=>{
    const now=Date.now();for(const [field,tx] of [...pending])if(tx.deadline<=now){pending.delete(field);finalize(tx);}
  };
  const tick=()=>{
    clearTimeout(ticker);ticker=0;sweep();render();
    if(pending.size){const remaining=Math.min(...[...pending.values()].map(tx=>tx.deadline-Date.now()));ticker=setTimeout(tick,Math.max(1,Math.min(100,remaining)));}
  };
  const arm=tx=>{tx.deadline=Date.now()+5000;tx.sequence=++sequence;pending.set(tx.field,tx);tick();};
  const transaction=field=>{
    let tx=pending.get(field);
    if(!tx){tx={field,origin:{x:drag?.field===field?drag.x:field.x,y:drag?.field===field?drag.y:field.y}};pending.set(field,tx);}
    return tx;
  };
  const removeField=field=>{
    const tx=transaction(field);
    finishDrag();field.softDeleted=true;if(field.raf){cancelAnimationFrame(field.raf);field.raf=0;}
    if(active===field)active=null;field.root.classList.remove('active');
    field.root.remove();const at=fields.indexOf(field);if(at>=0)fields.splice(at,1);
    updateWorkspaceHint();
    notice.textContent='Каретка удалена. Undo доступно пять секунд.';arm(tx);return true;
  };
  const geometry=()=>{const r=rect(visual);return {x:(r.left+r.right)/2,y:(r.top+r.bottom)/2,radius:Math.min(r.width,r.height)/2};};
  const track=pointer=>{
    const current=drag;if(!current||!current.moved||!current.deletionReady)return;
    sweep();render();
    const field=current.field,center=rect(target);
    proximity(Math.hypot(pointer.clientX-(center.left+center.right)/2,pointer.clientY-(center.top+center.bottom)/2));
    const circle=geometry(),slop=pointer.pointerType==='touch'?8:0;
    current.overTarget=Math.hypot(pointer.clientX-circle.x,pointer.clientY-circle.y)<=circle.radius+slop;
    target.classList.toggle('hot',current.overTarget);
    field.root.classList.toggle('drop-delete-field',current.overTarget);
    label.textContent=current.overTarget?'Каретку':'Удалить';
  };
  const begin=event=>{
    const current=drag;current.moved=false;current.deletionReady=false;current.overTarget=false;current.lastPointer={pointerId:event.pointerId,pointerType:event.pointerType,clientX:event.clientX,clientY:event.clientY};
    current.deleteDelay=0;render();
  };
  const move=event=>{
    const current=drag;if(!current||event.pointerId!==current.id)return;
    current.lastPointer={pointerId:event.pointerId,pointerType:event.pointerType,clientX:event.clientX,clientY:event.clientY};
    const dx=event.clientX-current.px,dy=event.clientY-current.py;
    if(!current.moved&&Math.hypot(dx,dy)>=4){current.moved=true;current.deleteDelay=setTimeout(()=>{if(drag!==current)return;current.deletionReady=true;render();track(current.lastPointer);},200);}
    current.field.move(current.x+dx,current.y+dy);current.field.paint();render();track(current.lastPointer);
  };
  const end=(event,cancelled=false)=>{
    const current=drag;if(!current||event.pointerId!==current.id)return;
    if(cancelled){finishDrag();return;}
    move(event);
    if(current.overTarget)removeField(current.field);
    finishDrag();
  };
  const restoreField=tx=>{
    const field=tx.field;field.softDeleted=false;
    const at=fields.findIndex(f=>f.id>field.id),index=at<0?fields.length:at;fields.splice(index,0,field);
    const next=fields[index+1];workspace.insertBefore(field.root,next?.root||null);
    field.move(tx.origin.x,tx.origin.y);
  };
  const undoLatest=()=>{
    sweep();const tx=latest();if(!tx){tick();return false;}pending.delete(tx.field);finishDrag();
    const field=tx.field;restoreField(tx);field.focus();
    updateWorkspaceHint();
    notice.textContent='Удаление отменено.';tick();return true;
  };
  undo.addEventListener('pointerdown',e=>e.preventDefault());undo.addEventListener('click',undoLatest);
  window.addEventListener('blur',finishDrag);document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick();});
  return {begin,move,end,undo:undoLatest,target,undoButton:undo,tray};
})();

function updateWorkspaceHint(){
  hint.hidden=fields.length>1||fields.some(field=>field.editor.tokens.length);
}
function deactivate(field){
  if(active===field)active=null;
  field.root.classList.remove('active');
  field.paint();
}
function activate(field){
  const previous=active;active=field;
  if(previous&&previous!==field)deactivate(previous);
  if(previous===field)return;
  field.root.classList.add('active');field.root.style.zIndex=String(++layer);
}

function bindFieldInput(field,range,moveKey,wordStep){
  const {root,input,editor,composition}=field;
  const listeners=new AbortController();
  let composing=null,nativeBefore=null,compositionCommitted=false,blurAfterComposition=false;
  const readSelection=()=>({text:editor.projection().text,start:input.selectionStart,end:input.selectionEnd});
  const replace=(text,origin='USER',[start,end]=range())=>field.act({type:'REPLACE',start,end,text,origin});
  const applyNative=(before,origin)=>{
    const change=nativeReplacement(before,input.value,input.selectionStart);
    if(change)field.act({type:'REPLACE',...change,origin});
    else {syncNativeSelection();field.paint();}
  };
  const history=type=>field.act({type:type==='historyUndo'?'UNDO':'REDO'});
  const deleteInput=(backward,unit)=>{
    let [start,end]=range();
    const collapsed=start===end;
    if(collapsed){
      const {map,text}=editor.projection();
      if(unit==='word'){
        if(backward)start=wordStep(start,-1);else end=wordStep(end,1);
      }else if(unit==='line'){
        if(backward)start=0;else end=text.length;
      }else if(backward)start=map.findLast(m=>m.end<=start)?.start??start;
      else end=map.find(m=>m.start>=end)?.end??end;
    }
    field.act({type:collapsed&&editor.fractionAddress()?'FRACTION_DELETE':'DELETE',start,end,direction:backward?'backward':'forward'});
  };
  const settleBlur=()=>queueMicrotask(()=>{
    if(field.removed||field.softDeleted||root.contains(document.activeElement)||drag?.field===field||field.composing)return;
    field.act({type:'FOCUS',position:field.head,exit:true});
    deactivate(field);
    if(!editor.tokens.length)field.remove();
  });
  input.addEventListener('focus',()=>{activate(field);field.paint();});
  root.addEventListener('focusout',e=>{
    if(root.contains(e.relatedTarget))return;
    if(field.composing)blurAfterComposition=true;
    else settleBlur();
  });
  input.addEventListener('beforeinput',e=>{
    if(field.composing||e.isComposing)return;
    const type=e.inputType||'';
    const committed=type==='insertFromComposition'&&compositionCommitted;
    if(!committed)compositionCommitted=false;
    nativeBefore=null;
    if(!e.cancelable){nativeBefore=readSelection();return;}
    if(committed){e.preventDefault();return;}
    if(type==='historyUndo'||type==='historyRedo'){e.preventDefault();history(type);return;}
    if(type.startsWith('delete')){
      e.preventDefault();
      deleteInput(type.includes('Backward'),type.includes('Word')?'word':type.includes('Line')?'line':'symbol');return;
    }
    if(type==='insertLineBreak'||type==='insertParagraph'){
      e.preventDefault();if(editor.view().logicalDraft)replace(' ');else input.blur();return;
    }
    const text=e.data??e.dataTransfer?.getData('text/plain');
    if(text!=null){e.preventDefault();replace(text,type==='insertFromPaste'?'PASTE':'USER');}
    else nativeBefore=readSelection();
  });
  input.addEventListener('input',e=>{
    if(field.composing||e.isComposing)return;
    const [start,end]=range(),before=nativeBefore??{text:editor.projection().text,start,end};
    nativeBefore=null;
    const type=e.inputType;
    if(type==='insertFromComposition'&&compositionCommitted){compositionCommitted=false;field.paint();return;}
    compositionCommitted=false;
    if(type==='historyUndo'||type==='historyRedo'){history(type);return;}
    applyNative(before,type==='insertFromPaste'?'PASTE':'USER');
  });
  input.addEventListener('paste',e=>{
    if(field.composing||!e.clipboardData?.types.includes('text/plain'))return;
    const text=e.clipboardData.getData('text/plain');
    e.preventDefault();replace(text,'PASTE');
  });
  for(const name of ['copy','cut'])input.addEventListener(name,e=>{
    const [start,end]=range();
    if(field.composing||start===end||!e.clipboardData)return;
    e.preventDefault();e.clipboardData.setData('text/plain',editor.clipboardText(start,end));
    if(name==='cut')field.act({type:'DELETE_SELECTION',start,end});
  });
  input.addEventListener('compositionstart',()=>{
    composing=readSelection();nativeBefore=null;compositionCommitted=false;blurAfterComposition=false;
    field.composing=true;root.classList.add('composing');
  });
  input.addEventListener('compositionupdate',e=>{composition.textContent=e.data||'';field.paint();});
  input.addEventListener('compositionend',e=>{
    if(!composing)return;
    const {text,start,end}=composing;
    composing=null;field.composing=false;composition.textContent='';root.classList.remove('composing');
    compositionCommitted=!!e.data;
    if(!e.data)field.paint();
    else if(e.data===text.slice(start,end))field.select(end,end,null,false);
    else replace(e.data,'IME',[start,end]);
    if(blurAfterComposition){blurAfterComposition=false;settleBlur();}
  });
  const syncNativeSelection=()=>{
    if(field.removed||field.softDeleted||field.syncing||field.composing||document.activeElement!==input)return;
    const {selectionStart,selectionEnd,selectionDirection}=input;
    const [anchor,head]=selectionDirection==='backward'?[selectionEnd,selectionStart]:[selectionStart,selectionEnd];
    if(anchor!==field.anchor||head!==field.head)field.select(anchor,head,null,false);
  };
  input.addEventListener('select',syncNativeSelection);
  document.addEventListener('selectionchange',syncNativeSelection,{signal:listeners.signal});
  input.addEventListener('keydown',e=>{
    if(field.composing||e.isComposing)return;
    const command=(e.ctrlKey||e.metaKey)&&!e.altKey,k=e.key.toLowerCase();
    if(command&&(k==='z'||k==='y')){e.preventDefault();history(k==='y'||e.shiftKey?'historyRedo':'historyUndo');return;}
    if(command&&k==='a'){e.preventDefault();field.select(0,editor.projection().text.length);return;}
    if(!command&&!e.altKey&&!e.shiftKey&&['Backspace','Delete'].includes(e.key)&&field.anchor===field.head&&editor.fractionAddress()){
      e.preventDefault();deleteInput(e.key==='Backspace','symbol');return;
    }
    if(!command&&!e.altKey&&!e.shiftKey&&['ArrowUp','ArrowDown'].includes(e.key)){
      if(moveCollectionRow(field,e))return;
      if(field.unwrap&&!editor.spatial&&!editor.fractionAddress()){
        const here=resolvePlace(field),line=here.members[0]?.el?.closest('.input-line');
        const next=e.key==='ArrowUp'?line?.previousElementSibling:line?.nextElementSibling;
        if(next?.classList.contains('input-line')&&!here.members[0].el.closest('msup,msub,mroot,mfrac'))return moveKey(e);
      }
      e.preventDefault();field.act({type:'SPATIAL',direction:e.key==='ArrowUp'?'up':'down',repeat:e.repeat});return;
    }
    if(moveKey(e))return;
    if(e.key==='Enter'&&editor.view().logicalDraft){
      e.preventDefault();replace(' ');return;
    }
    if(e.key==='Escape'){
      e.preventDefault();
      const v=editor.view();
      if(v.logicalDraft!=null||v.rejection||v.drafts.length)field.act({type:'CLEAR_REJECTION'});else input.blur();
    }else if(e.key==='Enter'){e.preventDefault();input.blur();}
  });
  return ()=>listeners.abort();
}

function createField(x,y,permanent=false){
  const id=++serial,editor=new Editor({fractionShells:true}),root=el('section','field'),grip=el('button','grip'),viewport=el('div','math-viewport'),content=el('div','math-content'),formula=el('div','formula'),selection=el('div','selection-layer'),caret=el('div','math-caret'),composition=el('span','composition-preview'),input=el('textarea','input-proxy'),state=el('span','state'),description=el('span','sr-only');
  root.dataset.field=String(id);root.setAttribute('aria-label','Математическое поле '+id);grip.type='button';grip.tabIndex=-1;grip.setAttribute('aria-label','Переместить поле');grip.title='Переместить поле';grip.innerHTML='<svg viewBox="0 0 12 20" aria-hidden="true"><g fill="currentColor"><circle cx="3" cy="4" r="1.2"/><circle cx="9" cy="4" r="1.2"/><circle cx="3" cy="10" r="1.2"/><circle cx="9" cy="10" r="1.2"/><circle cx="3" cy="16" r="1.2"/><circle cx="9" cy="16" r="1.2"/></g></svg>';
  input.id='source-'+id;input.rows=1;input.spellcheck=false;input.setAttribute('autocapitalize','off');input.setAttribute('autocomplete','off');input.setAttribute('autocorrect','off');input.setAttribute('aria-label','Ввод выражения '+id);description.id='expression-'+id;input.setAttribute('aria-describedby',description.id);state.setAttribute('role','status');
  const alternative=el('div','math-caret alternative');
  caret.setAttribute('aria-hidden','true');alternative.setAttribute('aria-hidden','true');alternative.hidden=true;
  content.append(selection,formula,caret,alternative,composition,input);viewport.append(content);

  root.append(grip,viewport,state,description);workspace.append(root);
  const field={id,editor,root,grip,viewport,content,formula,selection,caret,composition,input,state,description,x,y,anchor:0,head:0,pin:null,lastPoint:null,layout:null,units:[],syncing:false,composing:false,removed:false,raf:0,preferredX:null,zones:[]};
  fields.push(field);
  const range=()=>[Math.min(field.anchor,field.head),Math.max(field.anchor,field.head)];
  const paintSelection=installSelectionActions(field,{
    isActive:()=>active===field,
    isBusy:()=>gesture?.field===field||drag?.field===field
  });
  const direction=()=>field.head<field.anchor?'backward':field.head>field.anchor?'forward':'none';
  const updateSelection=v=>{
    field.anchor=v.selectionBackward?v.selectionEnd:v.caret;
    field.head=v.selectionBackward?v.caret:v.selectionEnd;
  };
  field.move=(left,top)=>{
    field.x=clamp(left,8,Math.max(8,window.innerWidth-root.offsetWidth-8));
    field.y=clamp(top,8,Math.max(8,window.innerHeight-root.offsetHeight-8));
    root.style.left=field.x+'px';root.style.top=field.y+'px';
  };
  field.paint=(reveal=false,v=null)=>{
    if(field.removed||field.softDeleted)return;
    v??=editor.view();
    const [start,end]=range(),base=rect(content),p=caretPoint(field,field.head,v);
    if(p.place&&!p.structural)field.pin=pinOf(p.place);
    field.lastPoint={x:p.x-base.left,y:p.y-base.top+p.height/2};
    selection.replaceChildren();
    paintSelection(v,start,end,base);
    const height=p.height,top=p.y-base.top;
    caret.hidden=active!==field||start!==end||document.activeElement!==input;
    drawCaret(field,{left:p.x-base.left,top,height},field.animateCaret===true);
    field.animateCaret=false;
    caret.dataset.register=String(p.register);
    caret.dataset.role=v.fractionAddress?.role||v.spatial?.role||v.address?.slot||'text';
    caret.dataset.fractionEdge=v.fractionAddress?.edge||'';
    caret.dataset.fractionOperator=v.fractionAddress?.operator||'';
    caret.dataset.owner=v.spatial?.owner||v.address?.owner||'';
    caret.dataset.position=String(v.caret);
    caret.dataset.resolution=p.structural?'structural':'text';
    const secondary=caret.hidden||field.composing?null:alternateZonePoint(field,v,p);
    alternative.hidden=!secondary;
    alternative.dataset.accepts=secondary?v.caretExit.relations+(v.caretExit.close||''):'';
    caret.classList.toggle('at-zone-boundary',!!secondary);
    if(secondary){
      const size=secondary.height;
      alternative.dataset.register=String(secondary.register);
      Object.assign(alternative.style,{left:secondary.x-base.left+'px',
        top:secondary.y+(secondary.height-size)/2-base.top+'px',height:size+'px'});
    }
    Object.assign(input.style,{left:clamp(p.x-base.left,0,Math.max(content.offsetWidth-2,0))+'px',top:Math.max(0,top)+'px'});
    const word=!field.composing&&!!v.logicalDraft;
    if(word!==composition.classList.contains('logic-word')){
      (word?root:content).append(composition);
    }
    composition.classList.toggle('logic-word',word);
    if(word){
      const line=p.inkAnchor?.closest('mtd,math')||formula,r=rect(line);
      const frame=rect(root);
      Object.assign(composition.style,{left:(r.left+r.right)/2-frame.left-root.clientLeft+'px',top:r.bottom-frame.top-root.clientTop+'px'});
    }else Object.assign(composition.style,{left:p.x-base.left+'px',top:top+'px'});
    if(reveal&&field.rowFlight?.playState!=='running'){const vr=rect(viewport);if(p.x<vr.left+12)viewport.scrollLeft-=vr.left+12-p.x;else if(p.x>vr.right-16)viewport.scrollLeft+=p.x-vr.right+16;if(p.y<vr.top+8)viewport.scrollTop-=vr.top+8-p.y;else if(p.y+height>vr.bottom-8)viewport.scrollTop+=p.y+height-vr.bottom+8;}
    if(!field.composing){field.syncing=true;try{if(input.value!==v.text)input.value=v.text;if(input.selectionStart!==start||input.selectionEnd!==end||input.selectionDirection!==direction())input.setSelectionRange(start,end,direction());}finally{field.syncing=false;}}
  };
  field.schedule=(reveal=false)=>{if(field.removed||field.softDeleted)return;if(field.raf)cancelAnimationFrame(field.raf);field.raf=requestAnimationFrame(()=>{field.raf=0;field.paint(reveal);});};
  field.render=(action,v=null)=>{
    if(field.removed||field.softDeleted)return;
    v??=editor.view();
    if(field.renderRevision!==v.revision)taps.reset();
    // Complete expressions have no caret-dependent hole or draft projection.
    // Keep the settled MathML and its geometry on address-only events.
    const same=action!=='RESIZE'&&(v.complete&&field.renderComplete||v.rejection&&action!=='FOCUS')&&
      v.revision===field.renderRevision&&v.text===field.renderText;
    const wasWrapped=!!field.unwrap;
    const previousHeight=!same&&(field.logicCount||v.map.some(t=>t.role==='logical'))?rect(viewport).height:0;
    if(!same){field.rowFlight?.cancel();field.rowFlight=null;}
    if(!same)field.unwrap?.();
    const tail=!same&&action!=='RESIZE'&&plainTail(field,v);
    const before=same||tail?null:visualSnapshot(field);
    if(tail){
      presentDotchin(field,v,{tail});
      field.layout=null;
    }else if(!same){
      const view=presentDotchin(field,v);
      formula.replaceChildren(view.dom);field.units=view.units;field.zones=view.zones||[];
      settleEnclosures(field);
      field.layout=null;
    }
    if(!same)wrapField(field,v);
    if(!same&&!tail)editingEffects(field,v,previousHeight,action);
    field.renderRevision=v.revision;field.renderComplete=v.complete;field.renderText=v.text;
    if(!field.composing)composition.textContent=v.logicalDraft??'';
    root.classList.toggle('empty',!v.text);root.classList.toggle('waiting',!v.complete);description.textContent=v.text||'Пустое выражение';
    const message=v.rejection?`Правка отклонена: ${v.rejection.reason}`:v.rollback?'Незавершённая правка':v.complete?'Выражение подтверждено':'Ожидается завершение';state.className='state '+(v.rejection?'rejected':v.complete?'complete':'wait');state.title=message;state.setAttribute('aria-label',message);input.setAttribute('aria-invalid',String(!!v.rejection));
    updateWorkspaceHint();field.move(field.x,field.y);field.paint(false,v);if(!same&&!tail&&!wasWrapped&&!field.unwrap)transitionVisuals(field,before,action);field.schedule(true);
  };
  field.act=event=>{
    if(field.removed||field.softDeleted)return;
    if(event.text!=null){const text=clean(event.text);if(event.text.length&&!text){field.paint();return;}event={...event,text};}
    if(field.refusalTimer){
      clearTimeout(field.refusalTimer);field.refusalTimer=null;
      root.querySelector('.refused-input')?.remove();
    }
    const inserting=!!event.text,known=inserting?new Set(editor.tokens.map(t=>t.id)):null;
    try{
      if(event.type==='SPATIAL')field.preferredX??=field.lastPoint?.x??null;
      else field.preferredX=null;
      let v=editor.dispatch(event);
      // Finishing a plain fraction leaves the caret on its outside line.
      // An explicitly active spatial slot is never overridden.
      if(inserting&&v.logicalDraft==null&&!v.spatial&&!v.fractionAddress&&!v.rejection){
        const edge=v.fractionRoute.points.filter(a=>a.edge==='after'&&a.position===v.caret).at(-1);
        if(edge)v=editor.dispatch({type:'FRACTION_FOCUS',key:edge.key});
      }
      updateSelection(v);field.pin=null;
      field.animateCaret=event.type==='SPATIAL'||event.type==='FRACTION_DELETE'||event.type==='ROOT_DEGREE_EXIT'||event.type==='ROOT_HORIZONTAL';
      if(inserting){const fresh=v.map.findLast(m=>!known.has(m.id));if(fresh&&fresh.end===field.head)field.pin={position:fresh.end,hug:{start:fresh.start,end:fresh.end}};}root.classList.remove('fatal');root.removeAttribute('data-error');field.render(event.type,v);
      if(inserting&&v.rejection)rejectedInput(field,event.text);
    }catch(err){console.error(err);root.classList.add('fatal');root.dataset.error='Ошибка обработки правки. Отмените последнее действие.';field.paint();}
  };
  field.select=(anchor,head,place=null,structural=true)=>{
    if(field.removed||field.softDeleted)return;
    const {text}=editor.projection();
    anchor=clamp(anchor,0,text.length);head=clamp(head,0,text.length);
    if(!isSymbolOffset(text,anchor)||!isSymbolOffset(text,head)){field.paint();return;}
    const hint=structural&&anchor===head?focusHintForPlace(field,head,place):null;
    const start=Math.min(anchor,head),end=Math.max(anchor,head),previous=field.head;
    let v;
    if(anchor===head&&structural&&place?.fraction){
      v=editor.dispatch({type:'FRACTION_FOCUS',key:place.fraction.key});field.animateCaret=true;
    }else if(anchor===head&&structural&&(head!==editor.caret||editor.selectionEnd!==head||hint||editor.fractionAddress())){
      v=editor.dispatch({type:'FOCUS',position:head,hint});
    }else v=editor.dispatch({type:'SELECT',start,end,backward:head<anchor});
    updateSelection(v);
    field.pin=place?.position===field.head?pinOf(place):null;
    if(v.revision!==field.renderRevision||!v.complete&&previous!==field.head)field.render(null,v);
    else field.paint(true,v);
  };
  field.focus=()=>{if(field.removed||field.softDeleted)return;activate(field);input.focus({preventScroll:true});field.paint(true);};
  field.destroy=()=>{
    if(field.removed)return;
    field.removed=true;
    if(field.raf)cancelAnimationFrame(field.raf);
    unbindInput();
    if(gesture?.field===field)gesture=null;
    root.remove();
    const at=fields.indexOf(field);if(at>=0)fields.splice(at,1);
    if(active===field)active=null;
    updateWorkspaceHint();
  };
  field.remove=()=>{if(!permanent&&!field.removed&&!field.softDeleted)field.destroy();};
  const step=(position,delta)=>{const positions=[...new Set(measure(field).places.map(p=>p.position))].sort((a,b)=>a-b);return delta<0?positions.findLast(p=>p<position)??0:positions.find(p=>p>position)??editor.view().text.length;};
  const wordStep=(position,delta)=>{
    const {text,map:entries}=editor.projection();
    if(delta<0){let i=entries.findLastIndex(m=>m.end<=position);if(i<0)return 0;const word=isWord(entries[i].char);while(i>0&&word&&isWord(entries[i-1].char))i--;return entries[i].start;}
    let i=entries.findIndex(m=>m.start>=position);if(i<0)return text.length;const word=isWord(entries[i].char);while(i<entries.length-1&&word&&isWord(entries[i+1].char))i++;return entries[i].end;
  };
  const moveKey=e=>{
    const [start,end]=range(),key=e.key,delta=key==='ArrowLeft'?-1:1;let target,place=null;
    if(key==='Home'||key==='End')target=key==='Home'?0:editor.view().text.length;
    else if((key==='ArrowLeft'||key==='ArrowRight')&&start===end&&!e.shiftKey&&!e.metaKey&&!e.ctrlKey&&!e.altKey){
      if(editor.rootHorizontal(delta<0?'left':'right')){e.preventDefault();field.act({type:'ROOT_HORIZONTAL',direction:delta<0?'left':'right'});return true;}
      // Обход мест, а не только позиций: каждое видимое положение каретки посещается один раз в каждую сторону.
      const seq=measure(field).places,at=seq.indexOf(resolvePlace(field));
      let next=seq[at+delta];
      // The two sides of a visual break share a single source offset.
      const line=p=>p?.members[0]?.el?.closest('.input-line');
      if(field.unwrap&&next?.position===field.head&&line(next)!==line(seq[at]))next=seq[at+2*delta];
      place=next||null;target=next?next.position:field.head;
    }
    else if(key==='ArrowLeft'||key==='ArrowRight')target=!e.shiftKey&&start!==end?(delta<0?start:end):e.metaKey?(delta<0?0:editor.view().text.length):e.ctrlKey||e.altKey?wordStep(field.head,delta):step(field.head,delta);
    else if(key==='ArrowUp'||key==='ArrowDown'){
      // Ближайшая строка в нужную сторону, а в ней — место с ближайшим столбцом.
      const current=resolvePlace(field),sign=key==='ArrowUp'?-1:1,x=field.preferredX??current.x;field.preferredX=x;
      // Строка засчитывается, только если в ней есть место рядом с нашим столбцом: из числителя «вниз»
      // — это знаменатель, а не строка слева от дроби. Нет такой строки — берём ближайшую.
      const dy=p=>sign*(centre(p)-centre(current)),reach=Math.max(16,current.height*.8),band=Math.max(8,current.height*.45);
      place=verticalPeer(field,current,sign,x);
      let rest=place?[]:measure(field).places.filter(p=>dy(p)>Math.max(4,current.height*.25)).sort((a,b)=>dy(a)-dy(b)),fallback=null;
      while(rest.length&&!place){
        const d0=dy(rest[0]),row=rest.filter(p=>dy(p)-d0<=band).sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x));
        rest=rest.filter(p=>!row.includes(p));fallback??=row[0];if(Math.abs(row[0].x-x)<=reach)place=row[0];
      }
      place||=fallback;target=place?.position??field.head;
    }else return false;
    e.preventDefault();if(!key.includes('Up')&&!key.includes('Down'))field.preferredX=null;field.select(e.shiftKey?field.anchor:target,target,place);return true;
  };
  const unbindInput=bindFieldInput(field,range,moveKey,wordStep);
  viewport.addEventListener('pointerdown',e=>{
    if(e.button!==0||field.composing)return;
    e.preventDefault();
    if(!e.shiftKey){
      const degree=field.zones.find(z=>{
        if(z.role!=='degree'||!z.slot.hasAttribute('data-default-degree'))return false;
        const d=rect(z.slot),body=rect(z.main),outer=rect(z.outer.parentElement);
        const mid=(d.top+d.bottom)/2;
        return e.clientX>=Math.max(outer.left-3,d.left-6)&&e.clientX<body.left-1&&
          e.clientY>=Math.max(outer.top-5,mid-13)&&e.clientY<=Math.min(mid+11,(body.top+body.bottom)/2);
      });
      if(degree){field.focus();field.act({type:'ROOT_DEGREE_FOCUS',owner:degree.owner});return;}
    }
    const target=hit(field,e.clientX,e.clientY);field.focus();
    const anchor=e.shiftKey?field.anchor:target.position;gesture={field,id:e.pointerId,anchor,place:target.place};field.select(anchor,target.position,target.place);viewport.setPointerCapture(e.pointerId);
  });
  viewport.addEventListener('pointermove',e=>{
    if(gesture?.field!==field||gesture.id!==e.pointerId)return;e.preventDefault();const r=rect(viewport);if(e.clientX<r.left+14)viewport.scrollLeft-=12;else if(e.clientX>r.right-14)viewport.scrollLeft+=12;
    const target=hit(field,e.clientX,e.clientY,gesture.place);gesture.place=target.place;field.select(gesture.anchor,target.position,target.place,false);
  });
  const endSelection=e=>{if(gesture?.field!==field||gesture.id!==e.pointerId)return;gesture=null;if(viewport.hasPointerCapture(e.pointerId))viewport.releasePointerCapture(e.pointerId);field.paint();};
  viewport.addEventListener('pointerup',endSelection);viewport.addEventListener('pointercancel',endSelection);
  viewport.addEventListener('lostpointercapture',endSelection);
  viewport.addEventListener('dblclick',e=>{
    e.preventDefault();
    if(doubleViewport!==root.dataset.field)return;
    const target=unitAt(field,e.clientX,e.clientY),entries=editor.view().map,t=target&&entries.find(m=>m.start>=target.start&&m.end<=target.end);if(!t)return;
    let a=entries.indexOf(t),b=a;
    if(isWord(t.char)){while(a>0&&isWord(entries[a-1].char))a--;while(b<entries.length-1&&isWord(entries[b+1].char))b++;}
    field.select(entries[a].start,entries[b].end,null,false);
  });
  viewport.addEventListener('scroll',()=>field.schedule());
  // Restore reference input on the carriage margins. Controls keep their own actions.
  root.addEventListener('mousedown',e=>{if(!e.target.closest('button'))e.preventDefault();});
  root.addEventListener('pointerdown',e=>{
    if(e.button!==0||field.composing||field.removed||field.softDeleted||e.target.closest('button,.math-viewport'))return;
    e.preventDefault();field.focus();const r=rect(viewport),target=hit(field,clamp(e.clientX,r.left+1,r.right-1),clamp(e.clientY,r.top+1,r.bottom-1));
    field.select(target.position,target.position,target.place);
  });
  const taps=gripTaps(field);
  grip.addEventListener('pointerdown',e=>{if(e.button!==0||drag||gesture||field.composing||field.softDeleted||field.removed)return;e.preventDefault();field.focus();drag={...taps.begin(),field,id:e.pointerId,px:e.clientX,py:e.clientY,x:field.x,y:field.y};root.classList.add('dragging');grip.setPointerCapture(e.pointerId);deletion.begin(e);});
  grip.addEventListener('pointermove',e=>{if(drag?.field!==field||drag.id!==e.pointerId)return;e.preventDefault();deletion.move(e);});
  grip.addEventListener('pointerup',e=>{
    const tap=drag;
    deletion.end(e);
    if(tap?.field===field&&tap.id===e.pointerId)taps.finish(tap);
  });
  grip.addEventListener('pointercancel',e=>deletion.end(e,true));
  grip.addEventListener('lostpointercapture',e=>deletion.end(e,true));
  field.render();return field;
}

const free=e=>!e.composedPath().some(n=>n.classList?.contains('field'));
workspace.addEventListener('pointerdown',e=>{
  if(!free(e)){lastTap=null;workspace._touchStart=null;return;}if(active){const field=active;field.input.blur();deactivate(field);}
  if(e.pointerType==='touch')workspace._touchStart={id:e.pointerId,x:e.clientX,y:e.clientY};
});
workspace.addEventListener('pointerup',e=>{
  if(e.pointerType!=='touch'||!free(e))return;const start=workspace._touchStart;workspace._touchStart=null;if(!start||start.id!==e.pointerId||Math.hypot(start.x-e.clientX,start.y-e.clientY)>12){lastTap=null;return;}
  const now=Date.now();if(lastTap&&now-lastTap.time<360&&Math.hypot(lastTap.x-e.clientX,lastTap.y-e.clientY)<24){e.preventDefault();lastTap=null;touchCreatedUntil=now+700;createField(e.clientX-32,e.clientY-28).focus();}else lastTap={time:now,x:e.clientX,y:e.clientY};
});
workspace.addEventListener('pointercancel',e=>{
  if(e.pointerId===workspace._touchStart?.id){workspace._touchStart=null;lastTap=null;}
});
workspace.addEventListener('dblclick',e=>{if(!free(e)||Date.now()<touchCreatedUntil)return;e.preventDefault();createField(e.clientX-32,e.clientY-28).focus();});
window.addEventListener('resize',()=>{for(const f of fields){f.render('RESIZE');}});
document.fonts?.ready.then(()=>fields.forEach(f=>{settleEnclosures(f);f.layout=null;f.move(f.x,f.y);f.schedule();}));

globalThis.Dotchin={...dotchinCore,fields,createField};
createField(Math.max(20,window.innerWidth*.055),Math.max(40,window.innerHeight*.16),true).focus();
}

function moveCollectionRow(field,e){
  const {editor}=field;
  const edge=editor.fractionAddress()?.edge;
  const current=resolvePlace(field)?.members[0]?.el?.closest('mtd.input-line');
  if(current){
    const step=e.key==='ArrowUp'?'previousElementSibling':'nextElementSibling';
    const line=current.parentElement[step]?.firstElementChild;
    if(line){
      const x=field.preferredX??resolvePlace(field).x;
      const target=measure(field).places.filter(p=>p.members.some(m=>m.el&&line.contains(m.el)))
        .sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x))[0];
      if(target){e.preventDefault();field.select(target.position,target.position,target);field.preferredX=x;return true;}
    }
  }
  if(field.formula.querySelector('[data-logic]')&&(!edge||['before','after'].includes(edge))&&!editor.spatial){
    const links=field.units.filter(u=>u.kind==='line-break').sort((a,b)=>a.start-b.start);
    const row=links.filter(m=>m.end<=field.head).length+(e.key==='ArrowUp'?-1:1);
    if(row>=0&&row<=links.length){
      const start=links[row-1]?.end??0,end=links[row]?.start??Infinity;
      const x=field.preferredX??resolvePlace(field).x;
      const places=measure(field).places.filter(p=>p.position>=start&&p.position<=end);
      const target=places.sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x))[0];
      if(target){
        e.preventDefault();field.select(target.position,target.position,target);field.preferredX=x;return true;
      }
    }
  }
  return false;
}
return {moveCollectionRow,startDotchin,el,math,clamp,rect,box,point,clean,isWord,nativeReplacement,visualSnapshot,transitionVisuals,
  presentDotchin,settleEnclosures,paintSymbolSelection,installSelectionActions,gripTaps,
  measure,resolvePlace,centre,caretPoint,alternateZonePoint,focusHintForPlace,drawCaret,hit,unitAt,verticalPeer,pinOf};
})();

const dotchinWorkspace=document.querySelector('#workspace[data-dotchin]');
if(dotchinWorkspace)dotchinUI.startDotchin(dotchinWorkspace);
