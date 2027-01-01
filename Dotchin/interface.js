'use strict';

const dotchinUI=(() => {
const {authoredMixedJoin,Editor,characters,argumentSlots,isSymbolOffset}=dotchinCore;
const isNode=p=>!!p?.kind;
const isToken=p=>!!p?.char;

const MATH='http://www.w3.org/1998/Math/MathML';
const clean=text=>String(text).replace(/[\r\n\t]/gu,'');
const isWord=c=>/^[\p{L}\p{M}\p{N}_]$/u.test(c);
const clamp=(n,a,b)=>Math.min(Math.max(n,a),Math.max(a,b));
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
const math=(tag,...children)=>{const n=document.createElementNS(MATH,tag);for(const c of children)if(c)n.append(c);return n;};
const box=(left,top,width,height)=>({left,top,right:left+width,bottom:top+height,width,height});
// Layout and hit testing use the final geometry, even during interrupted edits.
const destinations=new WeakMap();
function rect(n){
  const goal=destinations.get(n);
  if(!goal)return n.getBoundingClientRect();
  const base=goal.content.getBoundingClientRect();
  return box(base.left+goal.x,base.top+goal.y,goal.w,goal.h);
}
function movingInk(field,points,origin){
  for(const {svg,anchor,key} of field.enclosureInk||[]){
    if(!svg.isConnected)continue;
    const r=svg.getBoundingClientRect(),part=svg.dataset.enclosurePart;
    const rootId=anchor.getAttribute('data-root-token');
    points.set('#'+(rootId?rootId+':'+part:key),{node:svg,part,rootId,x:r.left-origin.left,y:r.top-origin.top,w:r.width,h:r.height});
  }
}
function arrive(node){
  node?.animate?.([{opacity:.32},{opacity:1}],{duration:92,easing:'ease-out'});
}
function flowProjection(field,before,after){
  const timing={duration:185,easing:'cubic-bezier(.22,.68,.26,1)'};

  const names=new Set();
  for(const p of after.values())if(p.part==='root-hook'&&p.rootId&&!before.has('#'+p.rootId+':root-hook')){
    const ids=p.node.dataset.nameIds?.split(',')||[];
    for(const id of ids){
      const old=before.get(id);
      if(!old||!old.text||!/[a-z]/i.test(old.text))continue;
      names.add(p.rootId);
      const echo=el('span','root-name-exit',old.text);
      echo.setAttribute('aria-hidden','true');
      Object.assign(echo.style,{position:'absolute',pointerEvents:'none',userSelect:'none',fontFamily:'var(--math)',fontSize:old.size,
        color:'var(--ink)',lineHeight:old.h+'px',left:old.x+'px',top:old.y+'px'});
      field.content.append(echo);
      echo.animate([{opacity:1},{opacity:0}],{duration:58,fill:'forwards'}).onfinish=()=>echo.remove();
    }
  }
  for(const [id,p] of after){
    const n=p.node,old=before.get(id);
    if(p.rule||!p.w||!p.h)continue;
    if(!old||old.rule){
      if(p.part==='fraction-bar'||p.part==='root-bar'||p.part==='root-hook'){
        const hook=p.part==='root-hook',bar=p.part==='root-bar';
        const path=n.firstElementChild;
        path.setAttribute('pathLength','1');
        path.animate([{strokeDasharray:'1 1',strokeDashoffset:1},{strokeDasharray:'1 1',strokeDashoffset:0}],
          {duration:hook?70:bar?100:155,delay:(names.has(p.rootId)?58:0)+(bar?68:0),fill:'backwards',easing:hook?'linear':'ease-out'});
      }else arrive(n);
      continue;
    }
    const dx=old.x-p.x,dy=old.y-p.y,sx=old.w/p.w,sy=old.h/p.h;
    if(Math.max(Math.abs(dx),Math.abs(dy),Math.abs(old.w-p.w),Math.abs(old.h-p.h))<.45)continue;
    if(Math.abs(dy)>Math.max(120,4*p.h)&&!p.part)continue;
    const goal={content:field.content,x:p.x,y:p.y,w:p.w,h:p.h};
    destinations.set(n,goal);
    n.style.transformOrigin='0 0';
    const a=n.animate([{transform:'translate('+dx+'px,'+dy+'px) scale('+sx+','+sy+')'},{transform:'none'}],timing);
    a.oncancel=a.onfinish=()=>{if(destinations.get(n)===goal)destinations.delete(n);};
  }
}

const point=(x,r)=>({x,y:r.top,height:Math.max(14,r.height)});

// Keep selection and release effects independent of glyph geometry.
function visualSnapshot(field) {
  const origin=field.content.getBoundingClientRect(), points=new Map();
  for(const node of field.formula.querySelectorAll('[data-motion-id]')){
    const rule=node.localName==='mfrac';
    const r=node.getBoundingClientRect();
    if(!r.width || !r.height||node.hasAttribute('data-fence'))continue;
    points.set(node.getAttribute('data-motion-id'),{rule,x:r.left-origin.left,y:r.top-origin.top,w:r.width,h:r.height,node,text:node.textContent,size:/^[a-z]$/i.test(node.textContent)?getComputedStyle(node).fontSize:null,state:node.getAttribute('data-state'),
      system:node.hasAttribute('data-auto'),group:node.getAttribute('data-membership')||''});
  }
  movingInk(field,points,origin);
  return points;
}

function transitionVisuals(field,before,action){
  const after=visualSnapshot(field);
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  if(action!=='RESIZE'&&!field.composing)flowProjection(field,before,after);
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
// A single projection of the child session. Decimal separators have their
// own columns; a periodic tail is shown as one common cycle, never truncated.
function workTable(w,table,cell){
  const p=w.plan,op=cell(p.op==='*'?'×':'÷','column-operator',{'data-column-close':p.operatorId});
  const blank=()=>cell(''),row=(cells,cls='')=>{
    const tr=math('mtr',...cells);tr.setAttribute('class',cls);table.append(tr);
  };
  const mark=i=>cell(w.marks.get(i)||'','column-mark'+(w.note===i?' column-current':''),{'data-column-carry':i});
  const digit=(d,active=false)=>cell(d,'column-digit'+(active&&w.note==null?' column-current':''));
  const span=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
  table.classList.add('column-work');table.dataset.phase=w.phase;
  if(p.op==='*'){
    const left=Math.max(w.total.split(',')[0].length,w.a.integer.length,w.b.integer.length)+1;
    const line=(lead,fn,cls)=>{
      const cells=[lead];
      for(let j=left-1;j>=-w.scale;j--){
        if(j===-1)cells.push(cell(cls==='column-marks'?'':',','column-separator'));
        cells.push(fn(j));
      }
      row(cells,cls);
    };
    line(blank(),j=>mark(left-1-j),'column-marks');
    for(const n of [w.a,w.b])line(n===w.b?op:blank(),j=>digit(j>=0?n.integer.at(-1-j):n.prefix[-1-j]),'column-operand');
    const parts=[...w.done,{right:w.right,text:w.typed}];
    parts.forEach(({text,right},i)=>line(i===1&&w.phase==='sum'&&i<w.done.length?cell('+'):blank(),j=>{
      const k=j-right;
      return digit(k>=0?text.at(-1-k):j>=0?'0':'',i===w.done.length&&j===w.cursor);
    },!i||i===w.done.length&&w.phase==='sum'?'column-result':''));
  }else{
    table.classList.add('column-division');
    const d=w.div,steps=d.steps,s=steps[w.step],a=p.answer;
    const left=w.index?d.left:dotchinColumn.shifted(w.a,w.shift);
    const right=w.index?d.right:dotchinColumn.shifted(w.b,w.shift);
    const L=Math.max(left.replace(',','').length,s.end+1),R=Math.max(right.replace(',','').length,w.step+1);
    const point=(side)=>cell(',','column-separator',w.index?{}:{'data-point':side});
    const number=(str,len,side)=>{
      const chars=str.replace(',',''),pos=str.split(',')[0].length;
      const cells=span(len,i=>digit(chars[i]));
      if(str.includes(','))cells.splice(pos,0,point(side));
      else cells.push(blank());
      return cells;
    };
    const pad=n=>span(n,blank);
    const marks=span(R,i=>i<right.replace(',','').length?mark(i):blank());
    marks.splice(right.split(',')[0].length,0,blank());
    row([...pad(L+2),blank(),...marks],'column-marks');
    op.classList.add('corner');
    row([blank(),...number(left,L,'left'),op,...number(right,R,'right')],'column-operand');
    const quotient=span(R,i=>{
      const active=i===w.step&&w.phase==='quotient';
      const td=digit(i<w.step||i===w.step&&!active?steps[i].q:'',active);
      if(a.period&&i>=a.integer.length+a.prefix.length)td.classList.add('column-repeated');
      return td;
    });
    quotient.splice(a.integer.length,0,w.step>=a.integer.length?cell(',','column-separator'):blank());
    quotient.unshift(blank());quotient.forEach(td=>td.classList.add('quotient'));
    for(let i=0;i<=w.step;i++){
      const t=steps[i],current=i===w.step;
      const work=(phase,text)=>{
        const active=current&&w.phase===phase;
        const cells=span(L,j=>{
          const k=t.end-j;
          const td=digit(k>=0?text.at(-1-k):phase==='rest'&&!current&&k===-1?steps[i+1].down:'',active&&k===w.cursor);
          if(phase==='rest'&&k>=0&&k<Math.max(t.product.length,t.rest.length))td.classList.add('difference');
          return td;
        });
        cells.splice(left.split(',')[0].length,0,blank());
        row([phase==='product'?cell('−'):blank(),...cells,...(!i&&phase==='product'?quotient:[])]);
      };
      work('product',!current||w.phase==='rest'?t.product:w.phase==='product'?w.typed:'');
      if(!current||w.phase==='rest')work('rest',current?w.typed:t.rest);
    }
  }
  return table;
}
function manualTable(w,table,cell){
  const p=w.plan,div=p.op==='/',mul=p.op==='*',blank=()=>cell('');
  const op=cell(({'+':'+','-':'−','*':'×','/':'÷'})[p.op],'column-operator',{'data-column-close':p.operatorId});
  table.classList.add('column-work','column-manual');table.dataset.phase=w.phase;
  const row=(cells,cls='')=>{
    const tr=math('mtr',...cells);tr.setAttribute('class',cls);table.append(tr);
  };
  // Coordinates count digits only. Punctuation occupies narrow shared gaps.
  const digits=s=>s.replace(/[^0-9 ]/g,'').length;
  function grid(lines){
    const keys=new Set();
    for(const l of lines){
      let x=l.x*4;l.map=new Map();
      for(const [i,c] of [...l.s].entries()){
        const k=x+({',':-3,'(':-2,')':-1}[c]??0);
        l.map.set(k,{c:c===' '?'':c,i});keys.add(k);
        if(/[0-9 ]/.test(c))x+=4;
      }
      if(w.edit||w.nav)l.active=l.track===(w.edit?'o'+w.edit.i:w.nav);
      if(l.active){
        const i=w.edit?w.edit.pos:w.pos-(l.track==='q'||w.phase==='down'&&!w.nav?0:1);
        l.cursor=i<0?(l.x-1)*4:i>=l.s.length?x:[...l.map].find(([,v])=>v.i===i)?.[0];
        keys.add(l.cursor);
      }
    }
    const min=Math.min(...keys,0),max=Math.max(...keys,0);
    for(let k=Math.ceil(min/4)*4;k<=max;k+=4)keys.add(k);
    const cols=[...keys].sort((a,b)=>a-b);
    return (l,marks=false)=>cols.map(k=>{
      const v=l?.map.get(k),sep=k%4!==0;
      const cls=sep?'column-separator':'column-digit';
      if(marks&&!sep){
        const i=(k-Math.ceil(min/4)*4)/4;
        return cell(w.marks.get(i)||'','column-mark'+(w.note===i?' column-current':''),{'data-column-carry':i});
      }
      const td=cell(v?.c||'',cls+(l?.cursor===k&&w.note==null?' column-current':''));
      if(l&&(v||l.cursor===k||!l.s&&k===l.x*4)){
        td.dataset.track=l.track;td.dataset.offset=String(v?.i??(k<l.x*4?0:l.s.length));
      }
      if(sep&&!v)td.firstElementChild.textContent=',';
      if(v?.c===','&&l.point&&!w.q&&!w.edit&&!w.rows.length)td.setAttribute('data-point',l.point);
      if(l?.bar&&k>=l.bar[0]*4&&k<=l.bar[1]*4)td.classList.add('difference');
      return td;
    });
  }
  const texts=w.edit?.texts||dotchinColumn.operandTexts(w);
  if(!div){
    const nums=mul?[w.a,w.b]:p.operands;
    const operands=texts.map((s,i)=>({s,x:1-digits(s.split(',')[0]),track:'o'+i}));
    const scale=mul?w.a.prefix.length+w.b.prefix.length:Math.max(...nums.map(n=>n.prefix.length+n.period.length));
    const lines=w.rows.map((r,i)=>({track:'r'+i,s:r.text,x:r.text.includes(',')?1-digits(r.text.split(',')[0]):1+scale-r.offset-digits(r.text),active:r===w.line}));
    const cells=grid([...operands,...lines]);
    row([blank(),...cells(null,true)],'column-marks');
    operands.forEach((l,i)=>row([i===nums.length-1?op:blank(),...cells(l)],'column-operand'));
    lines.forEach((l,i)=>row([i&&w.rows[i].phase==='partial'?cell(w.rows[i].sign==='-'?'−':'+'):blank(),...cells(l)],!i||w.rows[i].phase==='sum'?'column-result':''));
  }else{
    table.classList.add('column-division');op.classList.add('corner');
    const left={track:'o0',s:texts[0],x:0,point:'left'};
    const right={track:'o1',s:texts[1],x:0,point:'right'};
    const q={track:'q',s:w.q,x:0,active:w.phase==='quotient'};
    const lines=w.rows.map((r,i)=>{
      const x=r.end+1+Number(!!r.down)-digits(r.text);
      return {track:'r'+i,s:r.text,x,active:r===w.line&&w.phase!=='quotient',
        bar:r.phase==='rest'?[Math.min(x,r.end+1-digits(w.rows[i-1].text)),r.end]:null};
    });
    const L=grid([left,...lines]),R=grid([right,q]);
    row([blank(),...L(null),blank(),...R(null,true)],'column-marks');
    row([blank(),...L(left),op,...R(right)],'column-operand');
    const quotient=[blank(),...R(q)];quotient.forEach(n=>n.classList.add('quotient'));
    if(!lines.length)row([blank(),...L(null),...quotient]);
    lines.forEach((l,i)=>row([w.rows[i].phase==='product'?cell('−'):blank(),...L(l),...(!i?quotient:[])],w.rows[i].phase));
  }
  return table;
}
function columnTable(session){
  const p=session.plan,table=math('mtable');
  table.classList.add('column-arithmetic');
  table.setAttribute('data-column-owner',p.owner);
  table.setAttribute('align','baseline 2');
  table.setAttribute('columnspacing','0em');
  table.setAttribute('rowspacing','.10em');
  const cell=(value,cls='',attrs={})=>{
    // An invisible digit reserves the exact same glyph box before entry.
    // NBSP collapses to a short or zero-height MathML result row.
    const token=math('mtext');token.textContent=value||'0';
    const td=math('mtd',token);if(cls)td.setAttribute('class',cls);
    td.classList.toggle('column-empty',!value);
    for(const [k,v] of Object.entries(attrs))td.setAttribute(k,String(v));return td;
  };
  if(session.edit&&!session.manual){
    const draft=new dotchinColumn.Manual(p);draft.edit=session.edit;
    return manualTable(draft,table,cell);
  }
  if(session.manual)return manualTable(session,table,cell);
  if(p.work)return workTable(session,table,cell);
  const makeRow=(lead,items,cls)=>{
    const tr=math('mtr',lead);
    items.forEach((item,i)=>{
      if(i===p.width&&p.fraction)tr.append(cell(cls==='column-marks'?'':',','column-separator'));
      tr.append(item);
    });
    tr.setAttribute('class',cls);table.append(tr);return tr;
  };
  makeRow(cell('','column-margin'),p.columns.map((_,i)=>cell('','column-mark',{'data-column-carry':i,'aria-label':'Перенос или заём, разряд '+p.columns[i]})),'column-marks');
  p.rows.forEach((digits,j)=>{
    const n=p.operands[j],last=j===p.rows.length-1;
    makeRow(cell(last?(p.op==='+'?'+':'−'):'',last?'column-operator':'column-margin',last?{'data-column-close':p.operatorId,'aria-label':'Свернуть вычисление'}:{}),
      digits.map((d,i)=>cell(d===' '?'':d,'column-digit'+(n.period&&i>=p.width+n.prefix.length?' column-repeated':''),{'data-column-address':j+':'+p.columns[i]})),'column-operand');
  });
  const result=makeRow(cell('','column-result-sign',{'data-column-result':-1}),p.columns.map((_,i)=>cell('','column-result-cell'+(p.periodStart!=null&&i>=p.width+p.periodStart?' column-repeated':''),{'data-column-result':i})),'column-result');
  result.setAttribute('aria-label','Ответ справа налево');
  updateColumnTable(table,session);return table;
}
function updateColumnTable(table,session){
  if(session.manual||session.edit)return;
  if(session.plan.work){table.classList.toggle("column-rejected",session.rejected!=null);return;}
  const set=(n,value)=>{n.firstElementChild.textContent=value||'0';n.classList.toggle('column-empty',!value);};
  for(const n of table.querySelectorAll('[data-column-carry]')){
    const value=session.marks.get(Number(n.getAttribute('data-column-carry')));
    set(n,value?value<0?'−'+(-value):String(value):'');
  }
  for(const n of table.querySelectorAll('[data-column-result]')){
    const i=Number(n.getAttribute('data-column-result'));
    const value=session.cells.get(i);set(n,value==='-'?'−':value);
    n.classList.toggle('column-current',i===session.cursor);
  }
  table.classList.toggle('column-rejected',session.rejected!=null);
}
// A closed authored (a + b/c) is an additive group, not a new
// arithmetic operation. The sole plus may be folded in its projection.
function presentDotchin(field,v,{tail=null}={}){
  field??={};
  // During an insertion the assembler may suspend an entire fraction tail.
  // Reuse its last intact layout only while every original token survives
  // in order, and all additions are inside its owned operand fences.
  let suspended=null;
  if(v.complete)field.stableProjection=v.map.some(m=>m.autoGroup?.kind==='fraction-shell')?
    {tree:v.tree,map:v.map,ranges:v.ranges}:null;
  const prior=field.stableProjection;
  if(prior&&v.drafts.length&&v.map.some(m=>m.draft&&m.autoGroup?.kind==='fraction-shell')){
    const current=new Map(v.map.map(m=>[m.id,m])),ids=new Set(prior.map.map(m=>m.id));
    const added=v.map.filter(m=>!ids.has(m.id));
    const fences=v.map.filter(m=>m.autoGroup?.side==='left'&&['numerator','denominator'].includes(m.autoGroup.kind));
    if(added.length&&prior.map.every((m,i)=>current.get(m.id)?.char===m.char&&
       (!i||current.get(prior.map[i-1].id).start<current.get(m.id).start))&&
       added.every(m=>!m.autoGroup&&fences.some(a=>a.end<=m.start&&v.map.some(b=>b.autoGroup?.id===a.autoGroup.id&&b.autoGroup.side==='right'&&b.start>=m.end)))){
      const ranges=new Map();
      for(const [id,r] of prior.ranges)ranges.set(id,r.ids.length?
        {...r,start:current.get(r.ids[0]).start,end:current.get(r.ids.at(-1)).end}:r);
      suspended=new Set(added.map(m=>m.id));
      v={...v,tree:prior.tree,ranges};
    }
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
  for(const t of v.entries.filter(t=>suspended?suspended.has(t.id):maps.get(t.id).draft)){
    const m=maps.get(t.id),draft=v.drafts.find(d=>d.token?.id===t.id);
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
      for(const [key,value] of Object.entries({stretchy:'false',symmetric:'true',lspace:'0em',rspace:'0em',fence:'true'}))n.setAttribute(key,value);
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
    if(mobile&&group.parts[0]?.autoGroup?.kind!=='mixed-number'&&group.parts[0]?.origin==='AUTO'&&!group.parts[0]?.autoGroup?.mandatory&&group.parts[0]?.autoGroup?.kind!=='fraction-shell')return;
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
      const brace=math('mspace');
      brace.setAttribute('width','.48em');
      brace.setAttribute('data-logic-brace',union?'[':'{');
      breaks.forEach((op,i)=>syntax(rows[i+1],[op],'line-break',{inkDom:brace}));
      return math('mrow',brace,table);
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
    if(extra&&!spatialExtra&&['variable','function','unod','collection','quantity','relation'].includes(n.kind)){
      // Preserve the owner's register and attach suspended tokens to its nearest child.
      extras.delete(n.id);
      const dom=renderNode(n);
      extras.set(n.id,extra);
      for(const t of extra){
        const at=maps.get(t.id).start;
        const leaves=units.filter(u=>u.kind==='glyph'&&dom.contains(u.dom)&&u.dom.parentElement?.localName==='mrow');
        const next=leaves.filter(u=>u.start>at).sort((a,b)=>a.start-b.start)[0];
        const prev=leaves.filter(u=>u.end<=at).sort((a,b)=>b.end-a.end)[0];
        const mark=glyph([t]);
        if(next)next.dom.before(mark);
        else if(prev)prev.dom.after(mark);
        else return math('mrow',dom,mark,...extra.slice(extra.indexOf(t)+1).map(x=>glyph([x])));
      }
      return dom;
    }
    if(extra&&!spatialExtra&&n.kind!=='index_list'){
      parts=[...parts];for(const t of extras.get(n.id)){const at=parts.findIndex(p=>(extent(p)?.[0]??Infinity)>maps.get(t.id).start);parts.splice(at<0?parts.length:at,0,t);}
      return row(parts,n.id);
    }
    const children=parts.filter(p=>isNode(p)||p?.hole),tokens=role=>parts.filter(p=>isToken(p)&&p.role===role);
    switch(n.kind){
      case 'column-local':return columnTable(field.column);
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
        for(const t of extra||[]){
          const i=members.findIndex(p=>p.role!=='open'&&(extent(p)?.[0]??Infinity)>maps.get(t.id).start);
          members.splice(i<0?members.length:i,0,t);
        }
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
        const local=field.column;
        if(local?.plan.owner===n.id){
          const p=local.plan;
          return row([...parts.slice(0,p.first),{kind:'column-local',id:'column:'+p.operatorId,parts:[],meta:{}},...parts.slice(p.last+1)],n.id);
        }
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
          // A single MathML script pair shares the base's right edge.
          // Keep the variable and power as separately addressable blocks.
          if(op==='^'&&wrapped.kind==='variable'&&left.localName==='msub'){
            const [base,index]=left.children;
            const both=math('msubsup',base,index,right);
            both.setAttribute('data-block',wrapped.id);
            for(const u of units){
              if(u.dom===left){u.dom=both;both.setAttribute('data-unit',u.key);}
              if(u.zoneOuter===left)u.zoneOuter=both;
            }
            const group=math('mrow',both);
            addZones(group,base);
            for(const u of units)if(u.zoneSlot===right)u.zoneOuter=group;
            return syntax(group,operator,'join',{before:base,after:right});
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
          out.setAttribute('data-root-token',tokens('operator')[0].id);
          syntax(out,tokens('operator'),'prefix',{body,legacyAnchor:tokens('operator')[0].id,implicitDegree:degree,rootRange:extent(n)});zones.push({slot:body,outer:out,main:body,owner:n.id,node:children[0]?.id,role:'argument'},{slot:degree,outer:out,main:body,owner:n.id,role:'degree'});return wrapper;
        }
        return row(parts,n.id);
      }
      case 'function':{
        const name=children.find(p=>p.kind==='function_name'),list=children.find(p=>p.kind==='argument_list');
        const label=name?.parts.filter(isToken).map(t=>t.char).join(''),args=list?.parts.filter(p=>isNode(p)||p?.hole)||[];
        const open=list?.parts.filter(p=>isToken(p)&&p.role==='open')||[],close=list?.parts.filter(p=>isToken(p)&&p.role==='close')||[],sep=list?.parts.filter(p=>isToken(p)&&p.role==='separator')||[];
        if(['root','sqrt'].includes(label)&&args.length>=1&&args.length<=2){
          let body=child(args[0],list.id,maps.get(open[0]?.id)?.end);
          let degree=args[1]&&!args[1].hole?child(args[1],list.id,maps.get(sep[0]?.id)?.end):defaultDegree();
          for(const t of extras.get(list.id)||[]){
            const at=maps.get(t.id).start;
            if(sep.length&&at>=maps.get(sep[0].id).end){
              degree=at<(extent(args[1])?.[0]??Infinity)?math('mrow',glyph([t]),degree):math('mrow',degree,glyph([t]));
            }else body=at<(extent(args[0])?.[0]??Infinity)?math('mrow',glyph([t]),body):math('mrow',body,glyph([t]));
          }
          const {root:out,wrapper}=radical(body,degree);
          out.setAttribute('data-root-token',name.parts[0].id);
          out.setAttribute('data-name-ids',name.parts.map(t=>t.id).join(','));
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
  const powerFences=new Set();
  const scan=(n,parent=null)=>{
    if(!isNode(n))return;
    const operands=n.parts.filter(isNode);
    if(parent?.meta.operator==='^'&&parent.parts[0]===n&&n.parts[0]?.autoGroup?.kind==='fraction-shell'&&n.meta.closed){
      powerFences.add(n.parts[0].id);powerFences.add(n.parts.at(-1).id);
    }
    const powerBase=parent?.kind==='binod'&&parent.meta.operator==='^'&&parent.parts[0]===n;
    const mixed=foldedGroups.has(n.id)||n.parts[0]?.autoGroup?.kind==='mixed-number'&&operands.length===1&&operands[0].parts.some(t=>t.mixedJoin);
    if(n.kind==='expression'&&n.meta.grouped&&operands.length===1&&!powerBase&&(mixed||fractionNode(operands[0])&&(!v.fractionShells||n.parts[0]?.autoGroup?.kind==='fraction-shell'))){
      const slot=[...result.querySelectorAll('[data-block]')].find(el=>el.getAttribute('data-block')===operands[0].id);
      if(slot)hideRoundGroup(n,slot,slot);
    }
    for(const p of operands)scan(p,n);
  };
  scan(root);
  // A detached draft token can bypass productChain. Never paint it as a
  // free-standing parenthesis, including during selection and animation.
  for(const u of units){
    if(u.zoneSlot||!u.dom.hasAttribute('data-fence'))continue;
    const m=maps.get(u.key.slice(6));
    if(m?.autoGroup?.mandatory&&!powerFences.has(m.id)){
      u.dom.classList.add('zone-fence');u.zoneSlot=u.dom.parentElement||result;u.zoneEdge=m.role;
    }
  }
  return {dom:result,units,zones};
}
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
function enclosureMetrics(axis,top,bottom,em,stacked=false){
  const step=em*.14,minimum=em*.56,pad=em*.055;
  const snap=n=>Math.ceil(Math.max(0,n-minimum)/step-1e-8)*step+minimum;
  let up=snap(axis-top+pad),down=snap(bottom-axis+pad);
  if(!stacked)up=down=Math.max(up,down);
  return {axis,top:axis-up,bottom:axis+down,height:up+down,up,down};
}
// MathML rows include struts, hidden fences and script padding. Measure
// the visible edge of the contents after settling each inner fraction.
function fractionInk(row,outline){
  const selector='mi,mn,mo,mtext,.math-hole,.enclosure-root,[data-fence],[data-logic-brace],[data-column-owner]';
  const leaves=row.matches(selector)?[row]:Array.from(row.querySelectorAll(selector));
  const boxes=leaves.filter(n=>!n.closest('.zone-fence,[data-default-degree]'))
    .map(n=>outline(n)||rect(n)).filter(r=>r.bottom>r.top);
  if(!boxes.length)return rect(row);
  return {top:Math.min(...boxes.map(r=>r.top)),bottom:Math.max(...boxes.map(r=>r.bottom))};
}
// Sample the local math axis with the same operator font and register.
// The temporary row leaves no token, caret stop or width in the editor.
function fractionTrack(n){
  const sign=math('mo'),line=math('mrow');
  sign.textContent='+';
  sign.setAttribute('stretchy','false');
  n.replaceWith(line);
  line.append(n,sign);
  const r=rect(sign),offset=(r.top+r.bottom)/2-rect(n).top;
  line.replaceWith(n);
  return rect(n).top+offset;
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
  if(n.hasAttribute?.('data-column-owner')){
    const r=rect(n.querySelector('.column-operand')||n);
    return {axis:(r.top+r.bottom)/2,stacked:true};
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
  const structural=content.filter(n=>n.matches?.('mfrac,msup,msub,msubsup,mroot,msqrt,mover,mpadded,[data-column-owner]')||
    n.querySelector?.('mfrac,msup,msub,msubsup,mroot,msqrt,mover,[data-fence],[data-column-owner]'));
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
  // Read every outline in its current coordinate space, including after
  // a containing numerator or denominator has changed position.
  const outline=n=>{
    const metric=radicals.get(n);
    if(metric){
      const base=rect(metric.probe).bottom;
      return {top:base-metric.above,bottom:base+metric.below};
    }
    if(n.hasAttribute('data-logic-brace'))return rect(n.nextElementSibling);
    if(!visibleFence(n))return null;
    const r=rect(n),body=nativeBodies.get(n);
    return body?enclosureFor(body,emOf(n),(r.top+r.bottom)/2):r;
  };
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
      const axis=fractionTrack(n),gap=emOf(n)*.14;
      const [a,b]=n.children,upper=fractionInk(a,outline),lower=fractionInk(b,outline);
      a.inkBottom=upper.bottom-rect(a).bottom;
      b.inkTop=lower.top-rect(b).top;
      const up=axis-gap-upper.bottom,down=axis+gap-lower.top;
      a.style.setProperty('--fraction-offset',up+'px');
      b.style.setProperty('--fraction-offset',down+'px');
      const bounds=rect(n);
      n.style.paddingBlock=Math.max(0,bounds.top-upper.top-up)+'px '+Math.max(0,lower.bottom+down-bounds.bottom)+'px';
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
    if(part==='root-hook')svg.dataset.nameIds=anchor.getAttribute('data-name-ids')||'';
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
  for(const n of root.querySelectorAll('[data-fence],[data-logic-brace]')){
    const m=outline(n);if(!m)continue;
    const r=rect(n),logic=n.getAttribute('data-logic-brace'),h=m.bottom-m.top;
    draw(n,logic?'logic-brace':'fence',r.left,m.top,r.width,h,fencePath(logic||n.getAttribute('data-fence'),r.width,h));
  }
  for(const n of root.querySelectorAll('.enclosure-root')){
    const metric=radicals.get(n);if(!metric)continue;
    const b=rect(n.firstElementChild),em=emOf(n),w=em*.49;
    const {top:y,bottom}=outline(n),h=bottom-y;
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
    const b=rect(u.body),outer=rect(u.outer);return {...u,rect:box(b.right,b.top,Math.max(3,outer.right-b.right+4),b.height),left:at(b.right,b,u.body),right:at(outer.right+6,b,u.outer)};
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
  const mixedFences=new Set(route.mixedFenceIds||[]),aliases={...route.mixedAliases};
  const protectedPositions=new Set(route.points.map(a=>a.position));
  for(const u of field.units){
    if(u.zoneSlot&&u.zoneEdge==='open'&&!protectedPositions.has(u.start)&&!route.hidden.includes(u.start))aliases[u.start]=u.end;
    if(u.dom.hasAttribute('data-mixed-join'))aliases[u.end]=u.start;
  }
  const canonical=position=>{const seen=new Set();while(Object.hasOwn(aliases,position)&&!seen.has(position)){seen.add(position);position=aliases[position];}return position;};
  for(const u of field.units){
    if(mixedFences.has(u.key.split(':').at(-1))||u.dom.hasAttribute('data-mixed-join'))continue;
    if(u.zoneSlot){
      if(u.zoneEdge==='close'&&['msup','msub','msubsup'].includes(u.zoneOuter?.localName)&&!protectedPositions.has(u.end)){
        const r=rect(u.zoneOuter);
        all.push({position:canonical(u.end),x:r.right-base.left+2,y:r.top-base.top,height:r.height,key:'exit:'+u.key,edge:'right',kind:'exit',ustart:u.end,uend:u.end,depth:depthOf(field,u.zoneOuter),el:u.zoneOuter});
      }
      continue;
    }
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
  // One offset can carry two editable contacts at the end of √x.
  for(const u of field.units)if(u.legacyAnchor&&u.rootRange){
    const pos=u.rootRange[1],list=byPosition.get(pos);
    if(!list||protectedPositions.has(pos)||!u.body.querySelector('mi,mn,mo')&&!u.body.matches('mi,mn,mo'))continue;
    const inside=list.find(p=>p.members.some(m=>u.body.contains(m.el)&&m.edge==='right'));
    if(!inside)continue;
    inside.radical={key:'radical:'+u.legacyAnchor,outside:false};
    const outer=rect(u.dom),x=outer.right-base.left+6;
    const outside=list.find(p=>p!==inside&&p.members.some(m=>!u.dom.contains(m.el)));
    if(outside)outside.radical={key:'root-external:'+u.legacyAnchor,outside:true};
    else list.push({...inside,x,minX:x,maxX:x,depth:depthOf(field,u.dom),
      radical:{key:'root-external:'+u.legacyAnchor,outside:true},
      members:[{...inside.members[0],x,el:u.dom,key:'exit:'+u.legacyAnchor}]});
  }
  const ordered=[...byPosition.keys()].sort((a,b)=>a-b).flatMap(pos=>byPosition.get(pos));
  return field.layout={units,places:ordered,byPosition};
}
const centre=p=>p.y+p.height/2;
const closest=(list,x,y)=>{let best=null,score=Infinity;for(const p of list){const s=Math.hypot(p.x-x,centre(p)-y);if(s<score){best=p;score=s;}}return best;};
function resolvePlace(field,position=field.head,view=null){
  const L=measure(field,view),list=L.byPosition.get(position);
  if(!list){let best=null;for(const p of L.places)if(!best||Math.abs(p.position-position)<Math.abs(best.position-position))best=p;return best;}
  const activeKey=field.editor.spatial?.key;
  const radical=list.find(p=>p.radical&&p.radical.key===activeKey);
  if(radical)return radical;
  if(!activeKey&&list.some(p=>p.radical))return list.find(p=>p.radical&&!p.radical.outside)||list[0];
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
  return {x:r.right+(s.component==='root-external'?6:2),y:axis-h/2,height:h,structural:true,inkAnchor:component||zone?.outer||anchor};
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
  const flight=c.animate(caretMotionFrames(from,target),{duration:Math.abs(from.top-target.top)<1?88:165,easing:'cubic-bezier(.22,.65,.24,1)'});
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
    const own=mid(rect(n));
    const peers=[...parent.children].filter(c=>c!==n).map(c=>({c,d:sign*(mid(rect(c))-own)})).filter(o=>o.d>2).sort((a,b)=>a.d-b.d);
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

// Drag and selection buttons share the same trial layout and spacing.
function mountTrial(field,trial,next){
  const {content,viewport,formula}=field;
    const ghost=el('div','formula object-ghost');
    ghost.setAttribute('aria-hidden','true');
    ghost.style.left=formula.offsetLeft+'px';ghost.style.top=formula.offsetTop+'px';
    const f={formula:ghost,content,viewport,editor:trial,units:[]};
    const view=presentDotchin(f,next);ghost.append(view.dom);f.units=view.units;f.zones=view.zones||[];
    content.append(ghost);settleEnclosures(f);wrapField(f,next);
    content.style.minHeight=ghost.offsetHeight+2*formula.offsetTop+'px';
    content.style.minWidth=Math.max(130,ghost.offsetWidth+2*formula.offsetLeft)+'px';
    content.classList.add('object-preview');
  return f;
}
function unmountTrial(field,f){
  if(!f)return;
  f.formula.remove();
  field.content.classList.remove('object-preview');
  field.content.style.minHeight='';field.content.style.minWidth='';
}

function operationDraft(field,trial,next,placeholder){
  const draft=mountTrial(field,trial,next);
  draft.formula.classList.add('operation-draft');
  if(placeholder){
    const original=new Set(field.editor.view().map.map(m=>m.id));
    const slots=new Set(next.map.filter(m=>m.char===placeholder&&!original.has(m.id)).map(m=>'glyph:'+m.id));
    for(const u of draft.units)if(slots.has(u.key))u.dom.textContent='…';
  }
  return ()=>unmountTrial(field,draft);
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
  let draft=null;
  const action=(kind,start,end)=>({type:kind==='delete'?'DELETE_SELECTION':kind==='unwrap'?'UNWRAP_SELECTION':'WRAP_SELECTION',kind,start,end});
  const motion=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches;
  function dismiss(animate=false){
    if(!draft)return;
    const before=animate&&motion()?visualSnapshot(draft):null;
    unmountTrial(field,draft);draft=null;
    if(before)flowProjection(field,before,visualSnapshot(field));
  }
  field.dismissSelectionDraft=()=>{dismiss();field.selectionPreview=null};
  function showWrap(v,kind,start,end,plan){
    const key=field.selectionPlan.key+':'+kind;
    if(draft?.key===key)return;
    dismiss();
    const trial=new field.editor.constructor({registry:field.editor.registry,fractionShells:true});
    trial.restore(editor.snapshot());
    const next=trial.dispatch(action(kind,start,end));
    if(next.rejection||next.text===v.text)return;
    const before=visualSnapshot(field);
    draft=mountTrial(field,trial,next);draft.key=key;
    // Keep existing operands green. Only the newly drawn enclosure floats.
    const ids=new Set(v.map.filter(t=>t.start>=plan.start&&t.end<=plan.end).map(t=>t.id));
    const selected=next.map.filter(t=>ids.has(t.id));
    if(selected.length)paintSymbolSelection(draft,selected[0].start,selected.at(-1).end,'selection');
    const after=visualSnapshot(draft);
    for(const [id,p] of after)if(p.part&&!before.has(id))p.node.classList.add('floating-ink');
    if(motion())flowProjection(draft,before,after);
  }
  const selectionBounds=(start,end)=>{
    const rs=measure(field).units.filter(u=>u.end>start&&u.start<end).map(u=>u.rect);
    if(!rs.length)return null;
    return {left:Math.min(...rs.map(r=>r.left)),right:Math.max(...rs.map(r=>r.right)),top:Math.min(...rs.map(r=>r.top)),bottom:Math.max(...rs.map(r=>r.bottom))};
  };
  const paintActions=(v,start,end,base)=>{
    const show=isActive()&&document.activeElement===input&&start!==end&&!field.composing&&!isBusy();
    const bounds=show?selectionBounds(start,end):null;
    field.syncSym?.(v,start,end,base,bounds);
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
    field.positionSym?.(Math.max(right,safeX+upper.offsetWidth/2)+5,y1,rr);
    const y2=Math.min(vr.bottom,base.top+bounds.bottom)+6;
    upper.style.left=lower.style.left=(safeX-rr.left-root.clientLeft)+'px';
    upper.style.top=(Math.max(upper.offsetHeight+2,y1)-rr.top-root.clientTop)+'px';
    lower.style.top=(Math.min(bottomLimit()-lower.offsetHeight-2,y2)-rr.top-root.clientTop)+'px';
  };
  for(const [kind,button] of Object.entries(buttons)){
    button.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();});
    const hover=e=>{
      const at=field.groupRelease;
      if(at&&Math.hypot(e.clientX-at.x,e.clientY-at.y)<4)return;
      field.groupRelease=null;
      if(button.disabled||field.selectionPreview===kind)return;
      field.selectionPreview=kind;field.paint();
    };
    button.addEventListener('pointerenter',hover);
    button.addEventListener('pointermove',e=>{if(field.groupRelease)hover(e)});
    button.addEventListener('pointerleave',()=>{field.selectionPreview=null;field.paint();});
    button.addEventListener('click',e=>{
      e.stopPropagation();
      if(button.disabled||!isActive()||isBusy())return;
      const [start,end]=range();if(start===end)return;
      const before=draft&&motion()?visualSnapshot(draft):null;
      field.dismissSelectionDraft();
      field.committingPreview=!!before;
      try{field.act(action(kind,start,end))}finally{field.committingPreview=false}
      if(before)flowProjection(field,before,visualSnapshot(field));
      field.focus();
    });
  }
  return (v,start,end,base)=>{
    paintActions(v,start,end,base);
    const preview=field.selectionPreview,plan=field.selectionPlan?.plan;
    const wrap=['group','module','root'].includes(preview)&&plan&&!lower.hidden;
    const unwrap=preview==='unwrap'?field.selectionPlan?.unwrap:null;
    const only=unwrap?new Set(['glyph:'+unwrap.open,'glyph:'+unwrap.close]):null;
    paintSymbolSelection(field,isActive()?start:0,isActive()?end:0,preview,only);
    if(wrap)showWrap(v,preview,start,end,plan);
    else dismiss(isActive()&&start!==end);

  };
}

function objectPlan(v,from,to,pos,overflow=0){
  const S=v.text, nodes=new Map(), parents=new Map();
  function visit(n,p){if(!n?.parts)return;nodes.set(n.id,n);parents.set(n,p);for(const c of n.parts)visit(c,n)}
  visit(v.tree);
  // Input spans are in editor coordinates. Only replay authored text.
  const fractionShells=v.map.some(m=>m.autoGroup?.kind==='fraction-shell');
  const slice=(a,b)=>fractionShells?dotchinCore.Editor.rangeText(v,a,b):S.slice(a,b);
  const kids=n=>n?.parts?.filter(c=>c.parts)||[], parent=n=>parents.get(n),
    range=n=>v.ranges.get(n?.id)||n, lo=n=>range(n).start, hi=n=>range(n).end,
    raw=n=>slice(lo(n),hi(n)), between=(a,b)=>slice(hi(a),lo(b)),
    path=m=>{const p=m.ancestors.map(id=>nodes.get(id)).filter(Boolean).reverse();return m.operandId&&p.some(n=>n.id===m.operandId)?p.slice(p.findIndex(n=>n.id===m.operandId)):p;},
    op=n=>n?.kind==='binod'?n.parts.find(p=>p.role==='operator')?.char||'*':null,
    sum=n=>['+','-','−'].includes(op(n)), mul=n=>n?.kind==='binod'&&n.parts.every(p=>p.parts||['*','·','×'].includes(p.char)),
    div=n=>['/','÷',':'].includes(op(n))&&kids(n).length===2,
    group=n=>n?.kind==='expression'&&n.parts[0]?.role==='open'&&n.parts.at(-1)?.role==='close',
    root=n=>n?.kind==='unod'&&n.parts[0].char==='√'||n?.kind==='function'&&['root','sqrt'].includes(raw(kids(n)[0])),
    body=n=>n.kind==='function'?kids(kids(n)[1])[0]:kids(n)[0],
    inner=n=>group(n)?kids(n)[0]:n,
    replace=(a,b,text,caret=a+text.length)=>({start:a,end:b,text,caret}),
    edit=(n,text)=>replace(lo(n),hi(n),text);
  const strip=n=>group(n)&&n.parts[0].autoGroup?.mandatory?inner(n):n;
  const shellOf=n=>strip(parent(n))===n?parent(n):n;
  const onDivider=m=>m.role==='operator'&&['/','÷',':'].includes(m.char);
  const onEdge=m=>onDivider(m)||['open','close'].includes(m.role);
  if(!from||!to)return;
  const A=path(from),B=path(to),owner=A[0];
  if(from.fractionEdge&&div(owner)&&v.complete){
    const left=from.fractionEdge==='left',shell=shellOf(owner);
    let scope=shell;
    while(sum(parent(scope))||mul(parent(scope)))scope=parent(scope);
    const flat=n=>sum(n)||mul(n)?kids(n).flatMap(flat):[n];
    const outside=flat(scope),idx=outside.indexOf(shell);
    if(idx<0)return;
    const [a,b]=kids(owner).map(strip),side=left?a:b;
    const innerParts=flat(inner(side));
    const list=left?[...outside.slice(0,idx),...innerParts]:[...innerParts,...outside.slice(idx+1)];
    const old=left?idx:innerParts.length-1;
    const dest=left?Math.min(list.length-1,list.filter(n=>pos>=(lo(n)+hi(n))/2).length):
      Math.max(0,list.filter(n=>pos>=(lo(n)+hi(n))/2).length-1);
    if(dest===old)return;
    const join=(i,j)=>list.slice(i,j+1).map((n,k)=>{
      if(!k)return raw(n);
      const prev=list[i+k-1];
      return slice(!left&&i+k===old+1?hi(shell):hi(prev),left&&i+k===old?lo(shell):lo(n))+raw(n);
    }).join('');
    const bound=(i,j)=>i===j?raw(list[i]):'('+join(i,j)+')';
    const gap=i=>slice(!left&&i===old+1?hi(shell):hi(list[i-1]),left&&i===old?lo(shell):lo(list[i]));
    if(left)return replace(lo(scope),hi(shell),(dest?join(0,dest-1)+gap(dest):'')+bound(dest,list.length-1)+op(owner)+raw(b));
    return replace(lo(shell),hi(scope),raw(a)+op(owner)+bound(0,dest)+(dest+1<list.length?gap(dest+1)+join(dest+1,list.length-1):''));
  }
  if(!owner||from.role==='operator'&&from.char!=='√')return;
  if((from.operandId||!['decimal','open','close'].includes(from.role))&&from.char!=='√'){
    const cancel=symmetricModel(v).cancellation(from,to);
    if(cancel!==undefined)return cancel||undefined;
  }
  if(!from.operandId&&(from.role==='decimal'||owner.kind==='periodic')){
    const number=A.find(n=>n.kind==='number');if(!number)return;
    const start=lo(number),end=hi(number),s=raw(number),period=s.indexOf('(');
    if(from.role==='decimal'){
      const at=from.start-start,rest=s.slice(0,at)+s.slice(at+1);
      const i=Math.max(1,Math.min(period<0?rest.length:period-1,pos-start-(pos>from.start?1:0)));
      return replace(start,end,rest.slice(0,i)+from.char+rest.slice(i),start+i+1);
    }
    if(from.role==='open'||from.role==='close'){
      const digits=s.slice(0,period)+s.slice(period+1,-1);
      const i=from.role==='close'?(pos<=start+period+1?digits.length:period):
        Math.max(kids(number).length?hi(kids(number)[0])-start+1:1,Math.min(digits.length,pos-start-(pos>start+period?1:0)));
      return edit(number,i===digits.length?digits:digits.slice(0,i)+'('+digits.slice(i)+')');
    }
  }
  const fence=!from.operandId&&['open','close'].includes(from.role);
  const fn=from.operandId?null:owner.kind==='argument_list'?parent(owner):owner.kind==='function_name'?parent(owner):
    root(owner)?owner:group(owner)&&root(parent(owner))?parent(owner):null;
  if(root(fn)&&!fence&&!from.rootEnd&&body(fn)){
    const target=B.find(root),p=parent(fn);
    const signature=n=>n.kind==='unod'?'√':raw(kids(n)[0])+slice(hi(body(n)),hi(n));
    const radical=(n,t)=>n.kind==='unod'?'√('+t+')':raw(kids(n)[0])+'('+t+slice(hi(body(n)),hi(n));
    const quotient=A.find(n=>div(n)&&B.includes(n));
    if(quotient&&target&&target!==fn&&body(target)&&signature(fn)===signature(target)&&
       (to.char==='√'||B[0].kind==='function_name')){
      const [u,w]=kids(quotient).map(strip);
      if((u===fn&&w===target)||(u===target&&w===fn)){
        const operand=n=>{
          const arg=body(n),part=inner(arg);
          if(!group(arg))return arg.kind==='binod'&&op(arg)!=='^'?'('+raw(arg)+')':raw(arg);
          return part.kind==='binod'||div(strip(part))?raw(arg):raw(part);
        };
        return edit(shellOf(quotient),radical(u,operand(u)+op(quotient)+operand(w)));
      }
    }
    if(target&&body(target)&&target!==fn&&parent(target)===p&&mul(p)&&signature(fn)===signature(target)&&
        (to.char==='√'||B[0].kind==='function_name')){
      const [x,y]=lo(fn)<lo(target)?[fn,target]:[target,fn],L=kids(p);
      return replace(lo(x),hi(y),radical(x,raw(body(x))+'*'+raw(body(y)))+slice(hi(x),hi(L[L.indexOf(y)-1])));
    }
    const x=strip(inner(body(fn)));
    if(target===fn&&div(x)&&onEdge(to))
      return edit(fn,kids(x).map(n=>radical(fn,raw(inner(strip(n))))).join(op(x)));
    if(target===fn&&mul(x)&&(['open','close'].includes(to.role)||to.id===from.id&&pos>=hi(x)))
      return edit(fn,kids(x).map(n=>radical(fn,raw(n))).join('*'));
  }
  if(fence||fn){
    const block=fn||owner;if(!fn&&!group(block))return;
    const arg=fn?body(fn):block;if(!arg||!kids(block).length)return;
    const flat=n=>n?.kind==='binod'&&(sum(n)||mul(n))?kids(n).flatMap(flat):n?[n]:[];
    const inside=flat(inner(arg));if(!inside.length)return;
    let scope=block;
    while(sum(parent(scope))||mul(parent(scope)))scope=parent(scope);
    const outer=flat(scope),idx=outer.indexOf(block);if(idx<0)return;
    const parts=outer.slice();parts.splice(idx,1,...inside);
    let l=idx,r=idx+inside.length-1;
    const left=from.role==='open'&&!fn;
    let dest=parts.findIndex(n=>pos<(lo(n)+hi(n))/2);if(dest<0)dest=parts.length;
    const off=left?dest===parts.length&&(overflow>0||pos>hi(scope)):dest===0&&(overflow<0||pos<lo(scope));
    if(left){l=Math.min(parts.length-1,dest);r=Math.max(l,r)}
    else {r=Math.max(fn?idx:0,dest-1);if(!fn)l=Math.min(l,r)}
    const remove=!fn&&off;
    if(fn&&l===idx&&r===idx+inside.length-1)return;
    const prefix=fn?(fn.kind==='function'?raw(kids(fn)[0]):'√')+'(':raw(block)[0];
    const suffix=fn?(fn.kind==='function'&&kids(kids(fn)[1]).length>1?slice(hi(arg),hi(fn)):')'):raw(block).at(-1);
    const gaps=parts.map((n,i)=>i===0?'':slice(i===idx+inside.length?hi(block):hi(parts[i-1]),i===idx?lo(block):lo(n)));
    return edit(scope,parts.map((n,i)=>gaps[i]+(i===l&&!remove?prefix:'')+raw(n)+(i===r&&!remove?suffix:'')).join(''));
  }
  const atom=(P,m)=>objectOperand(P,m);
  const power=A.find(n=>op(n)==='^'&&A.includes(kids(n)[1])&&B.includes(kids(n)[0]));
  if(power&&onEdge(to)){
    const [base,exponent]=kids(power),q=strip(inner(base));
    if(div(q))
      return edit(power,kids(q).map(n=>wrap(strip(n))+'^'+raw(exponent)).join(op(q)));
  }
  function wrap(n){return n.kind==='binod'?'('+raw(n)+')':raw(n)}
  const a=atom(A,from),b=atom(B,to);if(!a||!b)return;
  // A group is targeted only through its own visible author fence.
  const targetFence=g=>B[0]===g&&['open','close'].includes(to.role)&&!to.autoGroup?.mandatory&&to.fenceContact!==false;
  const contact=(plan,target,start=0,end=plan.text.length)=>({...plan,contact:{
    oldStart:lo(target),oldEnd:hi(target),start,end,
    edge:targetFence(target)?to.role==='open'?'left':'right':null
  }});
  const product=(a,b)=>a+(/^[0-9]/.test(b)?'*':'')+b;
  // Drop on a fence expands the common object over that group.
  for(const g of B.filter(group)){
    const p=parent(g),x=inner(g);if(!x||!p)continue;
    const list=kids(p),i=list.indexOf(g),j=list.indexOf(a);
    const spread=f=>kids(x).map((n,k,L)=>(k?between(L[k-1],n):'')+f(n)).join('');
    if(mul(p)&&sum(x)&&j>=0&&Math.abs(i-j)===1&&targetFence(g)){
      let out=spread(n=>product(raw(a),raw(n)));
      return contact(replace(Math.min(lo(g),lo(a)),Math.max(hi(g),hi(a)),list.length>2?'('+out+')':out),g);
    }
    if(op(p)==='^'&&mul(x)&&list[1]===a&&targetFence(g))return contact(edit(p,kids(x).map(n=>wrap(n)+'^'+raw(a)).join('*')),g);
    if(div(p)&&list[1]===a&&sum(x)&&targetFence(g))return contact(edit(p,spread(n=>raw(n)+op(p)+raw(a))),g);
  }

  const fraction=A.find(div);
  if(fraction&&A.includes(kids(fraction)[1])&&B.includes(kids(fraction)[0])&&['open','close'].includes(to.role)){
    const [num,den]=kids(fraction).map(strip),x=inner(num);
    if(sum(x)&&targetFence(num)){
      const shell=parent(fraction);
      return contact(edit(strip(shell)===fraction?shell:fraction,kids(x).map((n,i,L)=>
        (i?between(L[i-1],n):'')+raw(n)+'/'+raw(den)).join('')),num);
    }
  }
  // The numerator always supplies the first exponent, regardless of drag direction.
  const scope=A.find(n=>B.includes(n)&&(mul(n)||div(n)));
  if(scope){
    const terms=kids(scope),pair=terms.filter(t=>A.includes(t)||B.includes(t));
    if(pair.length===2){
      const [u,w]=pair.map(strip);
      if(op(u)==='^'&&op(w)==='^'){
        const [x,m]=kids(u),[y,n]=kids(w);
        if(div(scope)&&m&&n&&raw(m)===raw(n)&&((A.includes(m)&&B.includes(n))||(A.includes(n)&&B.includes(m))))
          return edit(shellOf(scope),'('+raw(x)+op(scope)+raw(y)+')^'+raw(m));
        if(m&&n&&raw(x)===raw(y)&&((A.includes(x)&&B.includes(y))||(A.includes(y)&&B.includes(x)))){
          const combined=raw(x)+'^('+raw(m)+(div(scope)?'-':'+')+raw(n)+')';
          if(div(scope)){
            const shell=parent(scope);
            return edit(strip(shell)===scope?shell:scope,combined);
          }
          return replace(lo(pair[0]),hi(pair[1]),combined+slice(hi(pair[0]),hi(terms[terms.indexOf(pair[1])-1])));
        }
      }
    }
  }
  const common=A.find(n=>B.includes(n)&&(sum(n)||mul(n)));
  if(common){
    const terms=kids(common),first=terms.find(n=>A.includes(n)),second=terms.find(n=>B.includes(n));
    if(first&&second&&first!==second){
      const [u,w]=[first,second].sort((a,b)=>lo(a)-lo(b)),i=terms.indexOf(u),j=terms.indexOf(w);
      const sign=k=>k?between(terms[k-1],terms[k]):'+';
      const join=sum(common)?(sign(i)===sign(j)?'+':'-'):sign(j);
      const pair=t=>replace(lo(u),hi(w),t+slice(hi(u),hi(terms[j-1])));
      if(sum(common)&&div(strip(u))&&div(strip(w))&&A.includes(kids(strip(first))[1])&&B.includes(kids(strip(second))[1])){
        const [m,d]=kids(strip(u)).map(strip),[n,e]=kids(strip(w)).map(strip);
        return pair(raw(d)===raw(e)?'('+raw(m)+join+raw(n)+')/'+raw(d):
          '('+product(raw(m),raw(e))+join+product(raw(n),raw(d))+')/('+product(raw(d),raw(e))+')');
      }
      if(sum(common)){
        const factors=n=>mul(n)?kids(n):[n];
        const f=factors(first).find(n=>A.includes(n)),g=factors(second).find(n=>B.includes(n));
        if(f&&g&&raw(f)===raw(g)){
          const rest=n=>factors(n).filter(k=>k!==f&&k!==g).map(raw).join('*')||'1';
          return pair(raw(f)+'('+rest(u)+join+rest(w)+')');
        }
      }
      if(mul(common)&&op(u)==='^'&&op(w)==='^'&&A.includes(kids(first)[1])&&B.includes(kids(second)[1])&&raw(kids(u)[1])===raw(kids(w)[1]))
        return pair('('+product(raw(kids(u)[0]),raw(kids(w)[0]))+')^'+raw(kids(u)[1]));
    }
  }
  if(to.role==='operator'||to.fenceContact===false)return;
  if(hi(a)<=lo(b)||hi(b)<=lo(a)){
    if(raw(a)===raw(b))return;
    const [x,y]=lo(a)<lo(b)?[a,b]:[b,a],left=raw(y),gap=between(x,y),right=raw(x);
    const start=a===x?left.length+gap.length:0;
    return contact(replace(lo(x),hi(y),left+gap+right),b,start,start+raw(a).length);
  }
}

// The same address resolves the dragged ink and the operand used by the
// planner. Clicking a number selects the whole number, not a single digit;
// a quantity's unit addresses the quantity, a value addresses its own node.
function objectOperand(path,token){
  if(token.operandId)return path.find(n=>n.id===token.operandId);
  const own=path[0];
  if(['open','close'].includes(token.role)&&own?.kind==='expression'&&own.meta.grouped&&!token.autoGroup?.mandatory)return own;
  return path.find(n=>['variable','number','function','quantity','dimension_unit'].includes(n.kind))||
    path.find(n=>n.kind==='binod'||n.kind==='expression'&&n.meta.grouped);
}

// Position the incoming preview contact at the cursor. The source layout
// is untouched; the two coordinates can differ in both axes.
function objectContactDelta(old,target,e,edge){
  const limit=(v,min,max)=>Math.min(max,Math.max(min,v));
  const rx=edge==='left'?0:edge==='right'?1:limit((e.clientX-old.left)/old.width,0,1);
  const ry=limit((e.clientY-old.top)/old.height,0,1);
  const wanted=edge?{x:e.clientX,y:e.clientY}:{x:limit(e.clientX,old.left,old.right),y:limit(e.clientY,old.top,old.bottom)};
  return {x:wanted.x-(target.left+rx*target.width),y:wanted.y-(target.top+ry*target.height)};
}
function objectDragPoint(e,origin,current){
  return {clientX:e.clientX+current.left-origin.left,clientY:e.clientY+current.top-origin.top};
}

// Plan from the editor's actual AST. Automatic fraction wrappers carry
// ownership but are never copied into authored replacement strings.
function symmetricModel(v){
  const nodes=[...dotchinCore.walk(v.tree)],parents=new Map(),index=new Map();
  const kids=n=>n.parts.filter(p=>p.kind),range=n=>v.ranges.get(n.id);
  for(const n of nodes){index.set(n.id,n);for(const k of kids(n))parents.set(k,n)}
  const raw=n=>dotchinCore.Editor.rangeText(v,range(n).start,range(n).end);
  const op=n=>n.kind==='binod'?n.meta.operator:'';
  const div=n=>['/',':','÷'].includes(op(n))&&kids(n).length===2;
  const sum=n=>['+','-','−'].includes(op(n));
  const mul=n=>['*','·','×'].includes(op(n))&&n.parts.every(p=>p.kind||['*','·','×'].includes(p.char));
  const group=n=>n.kind==='expression'&&n.meta.grouped&&kids(n).length===1;
  const peel=n=>group(n)?peel(kids(n)[0]):n;
  const auto=n=>group(n)&&n.parts[0].autoGroup?.mandatory?kids(n)[0]:n;
  const shell=n=>parents.get(n)?.parts[0]?.autoGroup?.kind==='fraction-shell'?parents.get(n):n;
  const sign=(n,k)=>['-','−'].includes(n.parts[n.parts.indexOf(k)-1]?.char)?-1:1;
  const binary=n=>div(n)||sum(n)&&kids(n).length===2&&sign(n,kids(n)[1])===-1;
  const plain=n=>['number','variable'].includes(n.kind)||mul(n)&&kids(n).every(plain)||
    op(n)==='^'&&kids(n).length===2&&plain(kids(n)[0])&&/^\d+$/.test(raw(kids(n)[1]));
  const zero=t=>/^[+−-]?0+(?:[.,]0*(?:\(0+\))?)?$/.test(t);
  const known=t=>/^[-+−]?\d+(?:[.,]\d*(?:\(\d+\))?)?$/.test(t);
  const condition=t=>known(t)?[]:[t+' ≠ 0'];
  const factorText=n=>sum(n)||div(n)?'('+raw(n)+')':raw(n);
  const factors=n=>mul(n)?kids(n).flatMap(factors):[n];
  const terms=(n,s=1)=>{
    if(group(n))return terms(peel(n),s);
    if(sum(n))return kids(n).flatMap(k=>terms(k,s*sign(n,k)));
    if(n.kind==='unod'&&['-','−','+'].includes(n.parts[0].char))return terms(kids(n)[0],s*(n.parts[0].char==='+'?1:-1));
    return [{n,s}];
  };
  const make=(node,text,conditions=[],strike=[])=>{
    const target=shell(node),{start,end}=range(target),parent=parents.get(target);
    if(!text||text===raw(target))return;
    if(div(node)&&parent&&((mul(parent)&&parent.meta.implicit)||parent.kind==='unod'||op(parent)==='^')&&text!=='1')text='('+text+')';
    if(div(node)&&text==='1'&&parent&&mul(parent)&&parent.meta.implicit)text='(1)';
    return {start,end,text,caret:start+text.length,conditions:[...new Set(conditions)],symmetric:true,strike:strike.map(range)};
  };
  const contains=(node,t)=>t.ancestors.includes(node.id)&&(!t.operandId||range(index.get(t.operandId)).start>=range(node).start&&range(index.get(t.operandId)).end<=range(node).end);
  // Zero guards are local to arithmetic trees. Unresolved expressions
  // remain explicit nonzero hypotheses rather than proven identities.
  function zeroNode(node,view=v){
    const spelling=k=>{const r=view.ranges.get(k.id);return dotchinCore.Editor.rangeText(view,r.start,r.end)};
    function rational(k){
      const a=peel(k),items=kids(a);
      if(a.kind==='number'){
        const s=spelling(a);
        if(zero(s))return [0n,1n];
        if(typeof dotchinColumn==='undefined')return null;
        const q=dotchinColumn.parse(s)?.value;
        return q?[q.n,q.d]:null;
      }
      if(a.kind==='unod'&&['-','−','+'].includes(a.parts[0].char)){
        const q=rational(items[0]);return q&&[a.parts[0].char==='+'?q[0]:-q[0],q[1]];
      }
      if(!sum(a)&&!div(a)&&!mul(a))return null;
      if(sum(a)&&items.length===2&&sign(a,items[1])===-1&&spelling(items[0])===spelling(items[1]))return [0n,1n];
      const values=items.map(rational);
      if(mul(a)&&values.some(q=>q?.[0]===0n))return [0n,1n];
      if(values.some(q=>!q))return null;
      return values.reduce(([x,y],[z,w],i)=>sum(a)?[x*w+BigInt(sign(a,items[i]))*z*y,y*w]:
        mul(a)?[x*z,y*w]:[x*w,y*z]);
    }
    const q=rational(node);
    return !!q&&(q[0]===0n||q[1]===0n);
  }
  function cancellation(from,to){
    if(!v.complete||!from||!to||from.id===to.id||to.role==='operator'||to.fenceContact===false)return;
    for(const n of nodes.slice().reverse()){
      if(!contains(n,from)||!contains(n,to))continue;
      if(div(n)){
        const [a,b]=kids(n).map(auto);
        const [u,w]=contains(a,from)&&contains(b,to)?[from,to]:contains(b,from)&&contains(a,to)?[to,from]:[];
        if(!u)continue;
        const left=peel(a),right=peel(b);
        const whole=raw(left)===raw(right)&&
          (['number','variable'].includes(left.kind)||u.operandId===a.id||u.operandId===left.id||u.ancestors.at(-1)===a.id)&&
          (['number','variable'].includes(right.kind)||w.operandId===b.id||w.operandId===right.id||w.ancestors.at(-1)===b.id);
        const l=factors(left),r=factors(right);
        const x=l.find(k=>contains(k,u)),y=r.find(k=>contains(k,w));
        const allowed=(k,t)=>k&&(plain(k)||group(k)&&(t.operandId===k.id||['open','close'].includes(t.role)));
        if(!whole&&(!allowed(x,u)||!allowed(y,w)||raw(x)!==raw(y)))continue;
        if(!whole&&(!mul(left)&&sum(left)||!mul(right)&&sum(right)))continue;
        const cancelled=whole?left:x;
        if(zeroNode(cancelled)||zeroNode(right))return null;
        const rest=(list,cut)=>list.filter(k=>k!==cut).map(factorText).join('*')||'1';
        const top=whole?'1':rest(l,x),bottom=whole?'1':rest(r,y);
        const conditions=r.flatMap(k=>condition(factorText(k)));
        for(const k of dotchinCore.walk(cancelled))if(div(k))conditions.push(...condition(factorText(auto(kids(k)[1]))));
        return make(n,bottom==='1'?top:top+'/'+(r.length>2?'('+bottom+')':bottom),conditions,whole?[a,b]:[x,y]);
      }
      if(sum(n)){
        const rows=terms(n),a=rows.find(k=>contains(k.n,from)),b=rows.find(k=>contains(k.n,to));
        if(!a||!b||a===b||!plain(a.n)||!plain(b.n)||a.s===b.s||raw(a.n)!==raw(b.n))continue;
        const rest=rows.filter(k=>k!==a&&k!==b);
        const text=rest.map(({n:k,s},i)=>(s<0?'-':i?'+':'')+raw(k)).join('')||'0';
        return make(n,text,[],[a.n,b.n]);
      }
    }
  }
  function selected(start,end){
    if(!v.complete||start>=end)return;
    const hidden=new Set([...(v.fractionRoute?.mixedJoinIds||[]),...(v.fractionRoute?.mixedFenceIds||[])]);
    const visible=(a,b)=>v.map.filter(m=>!m.autoGroup?.mandatory&&!hidden.has(m.id)&&m.start>=a&&m.end<=b).map(m=>m.id).join(',');
    const ids=visible(start,end);
    return nodes.find(n=>binary(n)&&ids&&visible(range(n).start,range(n).end)===ids);
  }
  function change(n,operation,value,draft=false){
    if(!n||!binary(n)||!v.complete||!(div(n)?['*','/']:['+','-']).includes(operation))return;
    const t=value.trim().replaceAll('−','-');
    if(!t||t.length>128)return;
    const probe=new dotchinCore.Editor({fractionShells:true});
    const p=probe.dispatch({type:'INSERT',text:t,origin:'USER'});
    if(p.rejection||!p.complete||!p.text||[...dotchinCore.walk(p.tree)].some(k=>['relation','collection','quantity','domain','function'].includes(k.kind)))return;
    const [arg]=kids(p.tree);
    if([...dotchinCore.walk(p.tree)].some(k=>div(k)&&zeroNode(kids(k)[1],p)))return;
    if(!arg||!['number','variable','binod','unod','expression'].includes(arg.kind))return;
    const [a,b]=kids(n).map(auto),frac=div(n);
    const operand=known(t)||arg.kind==='variable'?t:'('+t+')';
    if(frac&&(zeroNode(arg,p)||zeroNode(b)))return;
    if(draft){
      const side=k=>'('+factorText(k)+(operation==='/'?':':operation)+(operand.startsWith('-')?'('+operand+')':operand)+')';
      return make(n,side(a)+(frac?'/':'-')+side(b));
    }
    const numeric=s=>{
      const q=dotchinColumn.parse(s.replace(/^[-+]/,''));
      return q&&{n:s.startsWith('-')?-q.value.n:q.value.n,d:q.value.d};
    };
    function side(k){
      const x=numeric(raw(k)),y=numeric(t);
      if(x&&y){
        let num,den;
        if(frac){
          num=x.n*(operation==='*'?y.n:y.d);den=x.d*(operation==='*'?y.d:y.n);
        }else {num=x.n*y.d+(operation==='+'?1n:-1n)*x.d*y.n;den=x.d*y.d;}
        if(!den)return null;
        const d=dotchinColumn.decimal({n:den<0n?-num:num,d:den<0n?-den:den},128);
        return d&&(d.negative?'('+d.raw+')':d.raw);
      }
      return '('+factorText(k)+operation+(operand.startsWith('-')?'('+operand+')':operand)+')';
    }
    const l=side(a),r=side(b);if(!l||!r)return;
    const conditions=frac?[...condition(factorText(b)),...condition(operand)]:[];
    for(const k of dotchinCore.walk(p.tree))if(div(k)){
      const r=p.ranges.get(auto(kids(k)[1]).id);
      conditions.push(...condition(dotchinCore.Editor.rangeText(p,r.start,r.end)));
    }
    return make(n,l+(frac?'/':'-')+r,conditions);
  }
  return {cancellation,selected,change,div};
}

function installSymmetricActions(field,parsePair){
  const {root,editor,input}=field;
  const note=el('div','domain-note'),panel=el('form','sym-panel'),value=el('input'),apply=el('button',null,'✓');
  note.hidden=panel.hidden=true;note.setAttribute('role','status');
  value.autocomplete='off';value.spellcheck=false;value.maxLength=128;
  value.setAttribute('aria-label','Операция и общий компонент');
  apply.setAttribute('aria-label','Применить');apply.disabled=true;
  panel.append(value,apply);root.append(panel,note);
  field.showConditions=list=>{
    note.hidden=!list?.length;
    note.textContent=note.hidden?'':'При условии '+list.join(', ');
  };
  let session,ignored,accepted='';
  const normalize=s=>s.replace(/[×·]/gu,'*').replace(/[÷:]/gu,'/').replaceAll('−','-');
  function close(){
    session?.clearDraft?.();
    session=null;panel.hidden=true;accepted=value.value='';apply.disabled=true;
  }
  field.hideSym=close;
  field.syncSym=(v,start,end,base,bounds)=>{
    const key=[v.revision,start,end].join('/');
    if(key!==ignored)ignored=null;
    if(!bounds&&session?.key===key&&panel.contains(document.activeElement)&&!field.column&&!field.taskCompleted)return;
    if(!bounds||field.column||ignored===key)return close();
    if(session?.key===key)return;
    close();
    const model=symmetricModel(v),node=model.selected(start,end);
    if(!node)return;
    session={model,node,key,revision:v.revision,ops:model.div(node)?'*/':'+-'};
    value.placeholder=model.div(node)?'×  ÷':'+  −';
    panel.hidden=false;
  };
  field.positionSym=(x,y,r)=>{
    if(!session)return;
    const w=panel.offsetWidth,h=panel.offsetHeight;
    if(x+w>innerWidth-4){x=innerWidth-w-4;y-=h+5;}
    panel.style.left=Math.max(3,x)-r.left-root.clientLeft+'px';
    panel.style.top=(y<h+4?Math.min(innerHeight-h-4,r.bottom+4):y-h)-r.top-root.clientTop+'px';
  };
  function update(){
    apply.disabled=true;
    if(!session)return;
    session.clearDraft?.();session.clearDraft=null;session.event=null;
    const raw=normalize(value.value),op=raw[0],t=raw.slice(1);
    if(!raw){accepted='';return;}
    if(!session.ops.includes(op)){value.value=accepted;return update();}
    if(t){
      const probe=new dotchinCore.Editor({fractionShells:true});
      const v=probe.dispatch({type:'INSERT',text:t,origin:'USER'});
      const denied=v.rejection||v.rollback||[...dotchinCore.walk(v.tree)].some(n=>['relation','collection','quantity','domain','function','periodic','variable_index'].includes(n.kind)||n.kind==='binod'&&n.meta.operator!=='/'&&!n.meta.implicit);
      if(denied||v.complete&&parsePair&&!parsePair(raw).ok){
        if(value.value===accepted)return;
        value.value=accepted;return update();
      }
    }
    accepted=value.value;
    if(editor.revision!==session.revision||field.column||field.taskCompleted)return;
    const slot=!t&&[...'zyxwvutsrqponmlkjihgfedcba'].find(c=>!editor.view().text.includes(c));
    const preview=session.model.change(session.node,op,t||slot||'',true);
    const plan=session.model.change(session.node,op,t);
    if(!preview&&!plan)return;
    const {start,end}=plan||preview;
    const event={type:'REPLACE',origin:'USER',start,end,preserveConditions:true};
    const trial=new editor.constructor({fractionShells:true,registry:editor.registry});
    try{
      trial.restore(editor.snapshot());
      if(plan){
        const commit={...event,text:plan.text,conditions:plan.conditions};
        const next=trial.dispatch(commit);
        if(next.rejection||!next.complete||next.text===editor.view().text)return;
        session.event=commit;apply.disabled=false;
        if(!preview)return;
        trial.restore(editor.snapshot());
      }else if(!slot)return;
      const view=trial.dispatch({...event,text:preview.text});
      if(view.complete&&!view.rejection)session.clearDraft=operationDraft(field,trial,view,slot);
    }finally{trial.dispose?.();}
  }
  for(const name of ['pointerdown','mousedown'])panel.addEventListener(name,e=>e.stopPropagation());
  value.addEventListener('input',update);
  const redirect=e=>{
    if(!session||e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return;
    const c=e.type==='keydown'?e.key:e.data;
    if(!c||!session.ops.includes(normalize(c)[0]))return;
    e.preventDefault();e.stopImmediatePropagation();value.focus({preventScroll:true});value.value=c;update();
  };
  input.addEventListener('keydown',redirect,true);
  input.addEventListener('beforeinput',redirect,true);
  panel.addEventListener('keydown',e=>{
    e.stopPropagation();
    if(e.key==='Escape'){e.preventDefault();ignored=session?.key;close();field.focus();}
  });
  panel.addEventListener('submit',e=>{
    e.preventDefault();update();if(!session?.event)return;
    const event=session.event;close();field.act(event);field.focus();
  });
}

function installObjectDrag(field,viewport){
  let drag,operatorPress,lastFenceTap,touch;
  const dot=el('span','scope-dot');dot.hidden=true;field.content.append(dot);
  function near(e){
    for(const {svg,anchor} of field.enclosureInk||[]){
      const part=svg.dataset.enclosurePart;
      if(part!=='fraction-bar'&&part!=='root-bar')continue;
      const r=rect(svg),y=r.top+r.height/2;
      for(const side of part==='root-bar'?['right']:['left','right']){
        const x=r[side];
        if(Math.hypot(e.clientX-x,e.clientY-y)>Math.min(9,r.width*.37))continue;
        const u=field.units.find(u=>u.dom===anchor&&(part==='root-bar'?u.rootRange:u.kind==='fraction'));
        if(u)return {x,y,u,side,part};
      }
    }
  }
  viewport.addEventListener('pointermove',e=>{
    const edge=!drag&&!field.column&&!e.buttons&&near(e);dot.hidden=!edge;
    if(edge){const r=rect(field.content);dot.style.left=edge.x-r.left+'px';dot.style.top=edge.y-r.top+'px';}
  });
  viewport.addEventListener('pointerleave',()=>dot.hidden=true);
  const stopTouch=()=>{clearTimeout(touch?.timer);touch=null;};
  for(const name of ['pointerup','pointercancel','lostpointercapture'])viewport.addEventListener(name,stopTouch);
  viewport.addEventListener('pointermove',e=>{if(touch&&Math.hypot(e.clientX-touch.x,e.clientY-touch.y)>7)stopTouch();});
  viewport.addEventListener('pointerdown',e=>{
    dot.hidden=true;stopTouch();
    if(e.pointerType!=='touch'||!field.openColumn||field.column||field.composing)return;
    const v=field.editor.view(),m=pick(e,v);
    if(!m||m.role!=='operator'||!dotchinColumn.plan(v,m.id))return;
    const u=field.units.find(u=>u.start===m.start);
    const ink=field.enclosureInk?.find(o=>o.anchor===u?.dom&&o.svg.dataset.enclosurePart==='fraction-bar');
    if(!u)return;
    const r=rect(ink?.svg||u.dom);
    if(e.clientX<r.left-3||e.clientX>r.right+3||e.clientY<r.top-4||e.clientY>r.bottom+4)return;
    e.preventDefault();e.stopImmediatePropagation();
    viewport.setPointerCapture(e.pointerId);
    touch={x:e.clientX,y:e.clientY,timer:setTimeout(()=>{
      stopTouch();if(field.editor.revision===v.revision){field.focus();field.openColumn(m.id);}
    },460)};
  },true);
  const pick=(e,v)=>{
    const x=e.clientX,y=e.clientY;
    // The end of the radical resizes its scope. The hook acts on the radical.
    for(const {svg,anchor} of field.enclosureInk||[]){
      const part=svg.dataset.enclosurePart;
      if(part!=='root-bar'&&part!=='fraction-bar')continue;
      const r=rect(svg);
      if(x<r.left-2||x>r.right+4||y<r.top-3||y>r.bottom+3)continue;
      const u=field.units.find(u=>u.dom===anchor&&(part==='root-bar'?u.rootRange:u.kind==='fraction'));
      const m=u&&v.map.find(m=>m.start===u.start);
      if(m)return part==='root-bar'?{...m,rootEnd:x>=r.right-9}:m;
    }
    for(const u of field.units)if(u.kind==='prefix'&&u.rootRange){
      const r=rect(u.dom);
      if(x>=r.left-3&&x<=r.right+4&&y>=r.top-5&&y<=r.bottom&&
         (y<=r.top+5||x<rect(u.body).left))return v.map.find(m=>m.start===u.start);
    }
    // Fractions and exponents fold one authored pair into the slot.
    // Its two edge contacts remain addressable even though the MathML
    // fence itself has zero height. Do not expose generated shells.
    for(const slot of field.units){
      if(!slot.zoneSlot||!slot.dom.hasAttribute('data-fence'))continue;
      const t=v.map.find(t=>t.start===slot.start);
      if(!t||t.autoGroup||!['(',')'].includes(t.char)||!t.owner?.startsWith('expression:group:'))continue;
      const r=rect(slot.zoneSlot),edge=slot.zoneEdge==='open'?r.left:r.right;
      if(Math.abs(x-edge)<=3&&y>=r.top-1&&y<=r.bottom+1)
        return {...t,fenceContact:true,slotBottom:r.bottom};
    }
    const u=unitAt(field,x,y),m=u&&v.map.find(m=>m.start===u.start);
    if(m&&['open','close'].includes(m.role)&&!m.autoGroup?.mandatory){
      const unit=field.units.find(u=>u.start===m.start);
      const ink=field.enclosureInk?.find(o=>o.anchor===unit?.dom&&o.svg.dataset.enclosurePart==='fence')?.svg||unit?.dom;
      const r=ink&&rect(ink);
      return {...m,fenceContact:!!r&&x>=r.left-3&&x<=r.right+3&&y>=r.top-3&&y<=r.bottom+3};
    }
    return m;
  };
  const {content,formula}=field;
  const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  // REPLACE allocates new token IDs. Keep surviving IDs first, then match
  // the remaining glyphs in source order, including painted SVG fences.
  function frame(f){
    const points=visualSnapshot(f);
    for(const {svg,anchor} of f.enclosureInk||[])svg.dataset.sign=anchor.getAttribute('data-fence')||'';
    return points;
  }
  function correspond(before,after){
    const rest=new Map(before),mapped=new Map(),bins=new Map();
    const key=p=>p.part?p.part+p.node.dataset.sign:p.rule?'rule':'text:'+p.text;
    for(const [id,p] of after){
      const q=rest.get(id);
      if(q&&key(q)===key(p)){mapped.set(id,q);rest.delete(id)}
    }
    for(const q of rest.values()){
      const k=key(q);if(!bins.has(k))bins.set(k,[]);bins.get(k).push(q);
    }
    for(const [id,p] of after)if(!mapped.has(id)){
      const q=bins.get(key(p))?.shift();if(q)mapped.set(id,q);
    }
    return mapped;
  }
  // The press records one immutable coordinate system. Translate the
  // *field*, not the semantic target, during a trial. Hit testing still
  // addresses the original expression even when the visible field moves.
  const authored=m=>!m.autoGroup?.mandatory;
  const authoredOffset=(v,pos)=>v.map.filter(m=>authored(m)&&m.end<=pos).reduce((n,m)=>n+m.char.length,0);
  function rangeBox(f,start,end){
    const units=f.units.filter(u=>u.start>=start&&u.end<=end&&!u.zoneSlot&&u.kind!=='hole');
    const boxes=units.flatMap(u=>{
      const ink=(f.enclosureInk||[]).filter(o=>o.anchor===u.dom).map(o=>rect(o.svg));
      if(ink.length)return ink;
      const r=unitGeometry(u)?.rect;return r?[r]:[];
    }).filter(r=>r.width>0&&r.height>0);
    if(!boxes.length)return null;
    const left=Math.min(...boxes.map(r=>r.left)),top=Math.min(...boxes.map(r=>r.top));
    return box(left,top,Math.max(...boxes.map(r=>r.right))-left,Math.max(...boxes.map(r=>r.bottom))-top);
  }
  function authoredRange(v,start,end){
    let offset=0,first=null,last=null;
    for(const m of v.map)if(authored(m)){
      const next=offset+m.char.length;
      if(next>start&&offset<end){first??=m.start;last=m.end;}
      offset=next;
    }
    return first===null?null:[first,last];
  }
  function screenFrame(f){
    const origin=rect(content);
    return new Map([...frame(f)].map(([id,p])=>[id,{...p,x:p.x+origin.left,y:p.y+origin.top}]));
  }
  function localFrame(before){
    const origin=rect(content);
    return new Map([...before].map(([id,p])=>[id,{...p,x:p.x-origin.left,y:p.y-origin.top}]));
  }
  function projectBack(before){
    if(!before||reduced())return;
    const after=frame(field),mapped=correspond(localFrame(before),after);
    // Returning to the original operand is not a second move: it has
    // remained in its structural slot, in a held/draft state.
    for(const [id,p] of after)if(drag?.lifted.includes(p.node))mapped.set(id,p);
    flowProjection(field,mapped,after);
  }
  function discard(){
    drag.preview?.stopStrike?.();
    unmountTrial(field,drag.preview);drag.preview=null;field.showConditions(drag.v.conditions);
    field.root.style.translate=drag.translate;
    viewport.scrollLeft=drag.scrollLeft;viewport.scrollTop=drag.scrollTop;
  }
  function clear(commit=false){
    if(!drag)return;
    const {id,lifted,preview}=drag;
    const before=preview&&!reduced()?screenFrame(preview):null;
    discard();viewport.classList.remove('object-hold');field.root.classList.remove('object-drag-active');
    if(before&&commit!==true)projectBack(before);
    for(const n of lifted)n.classList.remove('lifted');
    field.objectDragActive=false;
    const picked=drag.groupGesture;drag=null;
    if(picked)field.paint();
    if(viewport.hasPointerCapture(id))viewport.releasePointerCapture(id);
    return before;
  }
  function anchoredRange(plan,to,next){
    const start=authoredOffset(drag.v,plan.start);
    if(plan.contact)return authoredRange(next,start+plan.contact.start,start+plan.contact.end);
    const same=next.map.find(m=>m.id===to?.id&&!m.autoGroup?.mandatory);
    if(same)return [same.start,same.end];
    if(!plan.text.length)return null;
    // A non-swap transformation may consume its target. Keep the
    // corresponding contact inside the reconstructed replacement span.
    const length=authoredOffset(drag.v,plan.end)-start;
    const ratio=length?clamp((authoredOffset(drag.v,to?.start??plan.start)-start)/length,0,1):0;
    const at=Math.min(plan.text.length-1,Math.floor(ratio*plan.text.length));
    return authoredRange(next,start+at,start+at+1);
  }
  function preview(plan,to,e){
    if(!plan){
      if(drag.preview){
        const before=screenFrame(drag.preview);discard();projectBack(before);
      }
      drag.plan=null;return;
    }
    const {v}=drag;
    const expected=v.text.slice(0,plan.start)+plan.text+v.text.slice(plan.end);
    const event={type:'REPLACE',start:plan.start,end:plan.end,text:plan.text,origin:'USER',conditions:plan.conditions,preserveConditions:true};
    const trial=new field.editor.constructor({registry:field.editor.registry,fractionShells:true});trial.restore(drag.snapshot);
    const next=trial.dispatch(event);
    const requested=v.map.filter(m=>authored(m)&&m.end<=plan.start).map(m=>m.char).join('')+plan.text+
      v.map.filter(m=>authored(m)&&m.start>=plan.end).map(m=>m.char).join('');
    if(next.rejection||next.text===v.text||plan.symmetric&&!next.complete||next.text!==expected&&next.map.filter(authored).map(m=>m.char).join('')!==requested)return preview(null);
    const before=screenFrame(drag.preview||field);
    discard();
    const old=to&&rangeBox(field,plan.contact?.oldStart??to.start,plan.contact?.oldEnd??to.end);
    const range=anchoredRange(plan,to,next);
    const f=mountTrial(field,trial,next);
    if(plan.symmetric){f.formula.dataset.symmetric='cancel';field.showConditions(next.conditions);}
    const target=range&&rangeBox(f,...range);
    if(old&&target&&!plan.strike?.length&&!drag.from.fractionEdge){
      const edge=plan.contact?.edge;
      const delta=objectContactDelta(old,target,e,edge);
      field.root.style.translate=delta.x+'px '+delta.y+'px';
      f.formula.dataset.objectContact=edge||'operand';
    }
    const after=frame(f),original=correspond(drag.original,after),mapped=correspond(localFrame(before),after);
    const stable=range?new Set(selectionInk(f.units,...range)):new Set();
    for(const {svg,anchor} of f.enclosureInk||[])if(stable.has(anchor))stable.add(svg);
    let phase=0;
    for(const [id,p] of after){
      const old=original.get(id);
      if(stable.has(p.node))mapped.set(id,p); // the cursor contact never flies away
      if(p.rule||old&&Math.abs(old.x-p.x)<.5&&Math.abs(old.y-p.y)<.5&&Math.abs(old.h-p.h)<.5&&!drag.lifted.includes(old.node))continue;
      p.node.classList.add('floating-ink');
      p.node.style.setProperty('--phase',phase++%2?'-1.6s':'0s');
    }
    if(!reduced()&&plan.strike?.length){
      const base=rect(field.content);
      const lines=plan.strike.map(({start,end})=>rangeBox(field,start,end)).filter(Boolean).map(r=>{
        const line=el('span','cancellation-stroke');
        Object.assign(line.style,{left:r.left-base.left+'px',top:r.top-base.top+'px',
          width:Math.hypot(r.width,r.height)+'px',rotate:Math.atan2(r.height,r.width)+'rad'});
        field.content.append(line);
        return line;
      });
      const fade=(node,a,b)=>node.animate([{opacity:a},{opacity:a,offset:.67},{opacity:b}],320);
      const animations=[fade(field.formula,1,0),fade(f.formula,0,1)];
      f.stopStrike=()=>{for(const line of lines)line.remove();for(const a of animations)a.cancel();};
      animations[0].onfinish=f.stopStrike;
    }else if(!reduced())flowProjection(f,mapped,after);
    drag.preview=f;drag.plan={event,caret:plan.caret,expected};
  }
  function move(e){
    if(!drag||drag.id!==e.pointerId)return;
    const {x,y,v,from}=drag;
    if(field.editor.revision!==v.revision)return clear();
    if(drag.groupGesture)return;
    const dx=e.clientX-x,dy=e.clientY-y;
    if(drag.group&&Math.hypot(dx,dy)>=4){
      drag.moved=true;lastFenceTap=null;
      if(Math.abs(dx)>10&&Math.abs(dx)>Math.abs(dy))drag.horizontal=true;
      if(!drag.horizontal&&dy>=7&&e.clientY>drag.group.bottom+3&&Math.abs(dx)<=Math.max(10,dy*.6)){
        preview(null);drag.groupGesture=true;
        const {start,end}=drag.group;
        for(const n of drag.lifted)n.classList.remove('lifted');
        paintSymbolSelection(field,start,end,'group');
        return;
      }
    }
    const r=drag.bounds;
    if(e.clientX<r.left-14||e.clientX>r.right+14||e.clientY<r.top-10||e.clientY>r.bottom+10){
      drag.key=null;return preview(null);
    }
    if(Math.hypot(e.clientX-x,e.clientY-y)<4){drag.key=null;return preview(null)}
    const base=rect(content),original=drag.origin;
    const at=objectDragPoint(e,original,base);
    const to=pick(at,v)||((from.fractionEdge||from.rootEnd)?from:null);
    let pos=hit(field,at.clientX,at.clientY).position;
    if(from.fractionEdge){
      const left=from.fractionEdge==='left';
      const u=field.units.find(u=>u.start===from.start);
      const side=u?.dom.children[left?0:1];
      if(side&&(left?at.clientX>x:at.clientX<x)){
        const r=rect(side);pos=hit(field,at.clientX,r.top+r.height/2).position;
      }
    }
    const distance=e.clientX-x;
    let overflow=0;
    if(!from.operandId&&(from.role==='open'||from.role==='close')){
      const right=from.role==='open',dir=right?1:-1;
      const edge=measure(field).places.filter(p=>p.position===pos).sort((a,b)=>Math.abs(a.y+base.top-at.clientY)-Math.abs(b.y+base.top-at.clientY))[0];
      if(edge&&dir*distance>12&&dir*(at.clientX-base.left-edge.x)>8)overflow=dir;
      if(dir*distance>12&&to?.id===from.pairedWith&&dir*distance>Math.abs(x-drag.otherEdge)+8)overflow=dir;
    }
    const key=[to?.id,pos,overflow].join(':');
    if(key===drag.key)return;
    drag.key=key;
    const plan=objectPlan(v,from,to,pos,overflow);
    preview(plan&&v.text.slice(plan.start,plan.end)!==plan.text?plan:null,to,e);
  }
  viewport.addEventListener('contextmenu',e=>e.preventDefault());
  viewport.addEventListener('pointerdown',e=>{
    field.groupRelease=null;
    if(e.button!==2){operatorPress=null;lastFenceTap=null;return;}
    if(field.taskCompleted||field.composing||field.removed||field.softDeleted||drag)return;
    e.preventDefault();field.focus();
    const v=field.editor.view(),edge=near(e);let from=pick(e,v);
    if(edge){
      const token=v.map.find(t=>t.start===edge.u.start);
      if(token)from=edge.part==='root-bar'?{...token,rootEnd:true}:{...token,fractionEdge:edge.side};
    }
    if(!from)return;
    if(!['open','close'].includes(from.role))lastFenceTap=null;
    if(!from.fractionEdge&&from.role==='operator'&&from.char!=='√'){
      const unit=field.units.find(u=>u.key==='glyph:'+from.id||u.kind==='fraction'&&u.start===from.start);
      const bar=field.enclosureInk?.find(o=>o.anchor===unit?.dom&&o.svg.dataset.enclosurePart==='fraction-bar');
      const r=unit&&rect(bar?.svg||unit.dom);
      if(field.openColumn&&['+','-','−','*','×','·',':','/','÷'].includes(from.char)&&r&&e.clientX>=r.left-2&&e.clientX<=r.right+2&&e.clientY>=r.top-2&&e.clientY<=r.bottom+2){
        operatorPress={id:e.pointerId,operator:from.id,x:e.clientX,y:e.clientY,revision:v.revision};
      }
      return;
    }
    field.dismissSelectionDraft?.();
    const nodes=new Map([...dotchinCore.walk(v.tree)].map(n=>[n.id,n]));
    const path=from.ancestors.map(id=>nodes.get(id)).filter(Boolean).reverse();
    const start=Math.min(field.anchor,field.head),end=Math.max(field.anchor,field.head);
    // An already selected, exact structural operand can be picked as a
    // whole, including an explicit group. A bare fence keeps its resize role.
    const selected=start<end&&path.find(n=>{
      const r=v.ranges.get(n.id);
      return r?.start===start&&r.end===end&&
        (['number','variable','quantity','function','unod'].includes(n.kind)||n.kind==='expression'&&n.meta.grouped)&&
        !r.ids.some(id=>v.map.find(m=>m.id===id)?.draft);
    });
    const selection=selected&&field.editor.selectionOperands(start,end);
    if(selection?.start===start&&selection.end===end)from={...from,operandId:selected.id};
    const other=field.units.find(u=>u.key==='glyph:'+from.pairedWith);
    const unit=field.units.find(u=>u.start===from.start);if(!unit)return;
    const owner=path[0],pair=owner&&v.ranges.get(owner.id);
    const group=from.fenceContact&&!from.autoGroup&&v.complete&&
      (owner?.kind==='expression'&&owner.meta.grouped||owner?.kind==='unod'&&owner.meta.position==='circumfix')&&
      owner.parts[0].role==='open'&&owner.parts.at(-1).pairedWith===owner.parts[0].id&&
      !owner.parts[0].autoGroup&&pair&&{start:pair.start,end:pair.end,bottom:from.slotBottom??rect(field.enclosureInk?.find(o=>o.anchor===unit.dom)?.svg||unit.dom).bottom};
    const special=!from.operandId&&(from.fractionEdge||from.role==='decimal'||['open','close'].includes(from.role)||from.char==='√'||from.rootEnd||
      path[0]?.kind==='function_name'||path[0]?.kind==='argument_list');
    const operand=!special&&objectOperand(path,from);
    const range=operand&&v.ranges.get(operand.id);
    const ink=range?selectionInk(field.units,range.start,range.end):new Set([unit.dom]);
    const lifted=new Set(ink);
    for(const {svg,anchor} of field.enclosureInk||[])if(ink.has(anchor)){
      lifted.add(svg);
      if(!range)lifted.delete(anchor); // a bare boundary keeps only its own ink
    }
    drag={from,v,group,id:e.pointerId,x:e.clientX,y:e.clientY,lifted:[...lifted],bounds:rect(viewport),origin:rect(content),
      scrollLeft:viewport.scrollLeft,scrollTop:viewport.scrollTop,translate:field.root.style.translate,
      original:frame(field),snapshot:field.editor.snapshot(),otherEdge:other?rect(other.dom).left:NaN};
    field.objectDragActive=true;field.root.classList.add('object-drag-active');viewport.classList.add('object-hold');
    for(const n of lifted)n.classList.add('lifted');
    if(e.isTrusted)viewport.setPointerCapture(e.pointerId);
  });
  viewport.addEventListener('pointermove',e=>{
    if(operatorPress?.id===e.pointerId&&Math.hypot(e.clientX-operatorPress.x,e.clientY-operatorPress.y)>=4){
      operatorPress=null;
    }
    move(e);
  });
  viewport.addEventListener('pointerup',e=>{
    if(operatorPress?.id===e.pointerId){
      const p=operatorPress;operatorPress=null;
      if(e.button!==2||Math.hypot(e.clientX-p.x,e.clientY-p.y)>=4||field.editor.revision!==p.revision){return;}
      field.openColumn(p.operator);
      return;
    }
    if(!drag||e.pointerId!==drag.id)return;
    move(e);if(!drag)return;
    const {plan,v,group,from}=drag;
    if(drag.groupGesture){field.groupRelease={x:e.clientX,y:e.clientY};clear();field.select(group.start,group.end,null,false);return;}
    if(group&&!drag.moved&&e.button===2){
      const t=Date.now(),twice=lastFenceTap?.id===from.id&&lastFenceTap.revision===v.revision&&t-lastFenceTap.t<450;
      lastFenceTap=twice?null:{id:from.id,revision:v.revision,t};
      clear();if(twice)field.select(group.start,group.end,null,false);return;
    }
    if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4){
      if(from.fractionEdge){clear();field.openColumn?.(from.id);return;}
      const start=Math.min(v.caret,v.selectionEnd),end=Math.max(v.caret,v.selectionEnd);
      if(start<end&&from.start>=start&&from.end<=end){
        const op=v.map.find(t=>t.role==='operator'&&t.start>=start&&t.end<=end&&'+*×·'.includes(t.char));
        if(op){clear();field.openColumn?.(op.id);return;}
      }
    }
    if(!plan||field.editor.revision!==v.revision)return clear();
    const before=clear(true);
    field.committingPreview=true;
    try{field.act(plan.event)}finally{field.committingPreview=false}
    if(field.editor.projection().text===plan.expected)field.select(plan.caret,plan.caret,null,false);
    if(before){
      const after=frame(field),mapped=correspond(localFrame(before),after);
      flowProjection(field,mapped,after);
      for(const [id,p] of after)if(mapped.get(id)?.node.classList.contains('floating-ink'))
        p.node.animate([{color:'var(--draft)'},{color:'var(--ink)'}],{duration:145});
    }
  });
  for(const name of ['pointercancel','lostpointercapture'])viewport.addEventListener(name,e=>{if(operatorPress?.id===e.pointerId){operatorPress=null;}if(drag?.id===e.pointerId)clear()});
  field.cancelObjectDrag=()=>{dot.hidden=true;stopTouch();clear();};
  field.input.addEventListener('blur',clear);
  field.input.addEventListener('keydown',e=>{if(drag&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();lastFenceTap=null;clear()}},true);
}
// Local calculation is a transaction. Only successful completion takes
// the common Editor REPLACE route, which also supplies undo/redo.
let guidedColumn=false;
try{guidedColumn=sessionStorage.getItem('dotchin.guided')==='1';}catch{}
function installColumnMode(field,signal){
  const {root,editor,content,formula,viewport,input,caret,state}=field;
  const authored=v=>v.map.filter(t=>!t.autoGroup?.mandatory).map(t=>t.char).join('');
  let closeTap=0,press=null,refuseTimer;
  const message=text=>{state.title=text;state.setAttribute('aria-label',text);};
  const control=el('button','column-control'),feedback=el('span','column-feedback');
  control.type='button';control.tabIndex=-1;feedback.setAttribute('role','status');
  root.append(control,feedback);
  // Capture viewport coordinates before layout. Only the ink travels, so
  // measurement, pointer targets and input always use the new geometry.
  const motion=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches;
  const shots=nodes=>nodes.map(node=>({node,r:rect(node),text:node.textContent}));
  const operandInk=()=>shots([...formula.querySelectorAll('.column-operand [data-track]:not(.column-empty) mtext')]);
  function sourceInk(p){
    const ids=new Set(p.operands.flatMap(n=>n.range?.ids||[]));
    return shots([...formula.querySelectorAll('[data-motion-id]')].filter(n=>
      n.localName!=='mfrac'&&n.dataset.motionId.split(',').some(id=>ids.has(id))));
  }
  function fly(old,next,kind){
    if(!motion()||!old?.length||!next.length)return;
    const base=rect(content);
    next.forEach(({node,r,text},i)=>{
      const prev=old[Math.min(old.length-1,Math.floor(i*old.length/next.length))].r;
      const dx=prev.left-r.left,dy=prev.top-r.top;
      if(Math.abs(dx)+Math.abs(dy)<.4||!r.width)return;
      const ghost=el('span','column-flight',text);
      ghost.dataset.flight=kind;ghost.setAttribute('aria-hidden','true');
      Object.assign(ghost.style,{left:r.left-base.left+'px',top:r.top-base.top+'px',width:r.width+'px',
        lineHeight:r.height+'px',fontSize:getComputedStyle(node).fontSize});
      content.append(ghost);
      const duration=kind==='point'?120:235;
      const a=ghost.animate([{transform:'translate('+dx+'px,'+dy+'px)'},{transform:'none'}],
        {duration,easing:'cubic-bezier(.22,.68,.26,1)'});
      const mask=node.animate([{opacity:0},{opacity:0}],{duration});
      a.oncancel=a.onfinish=()=>{ghost.remove();mask.cancel();};
    });
  }
  function rules(open=false){
    const groups=[];
    for(const row of formula.querySelectorAll('.column-arithmetic mtr')){
      for(const selector of ['.quotient','.difference','.column-result > mtd']){
        const cells=[...row.querySelectorAll(selector)];
        if(cells.length)groups.push(cells);
      }
    }
    const seen=open?0:field.drawnRules||0;field.drawnRules=groups.length;
    if(!motion())return;
    const base=rect(content);
    const draw=(cells,vertical)=>{
      const a=rect(cells[0]),b=rect(cells.at(-1)),ink=el('span','column-stroke');
      const side=vertical?'borderLeftColor':'borderTopColor';
      Object.assign(ink.style,{left:a.left-base.left+'px',top:a.top-base.top+'px',
        width:vertical?'1.5px':b.right-a.left+'px',height:vertical?a.height+'px':'1.5px'});
      content.append(ink);
      const time={duration:165,delay:open?85:0,fill:'backwards',easing:'ease-out'};
      const masks=cells.map(c=>c.animate([{[side]:'transparent'},{[side]:'transparent'}],time));
      const flight=ink.animate([{transform:vertical?'scaleY(0)':'scaleX(0)'},{transform:'none'}],time);
      flight.oncancel=flight.onfinish=()=>{ink.remove();masks.forEach(a=>a.cancel());};
    };
    groups.slice(seen).forEach(cells=>draw(cells,false));
    const corner=formula.querySelector('.column-division .corner');
    if(open&&corner)draw([corner],true);
  }
  function clearMotion(){
    for(const n of content.querySelectorAll('.column-flight,.column-stroke')){
      n.getAnimations().forEach(a=>a.cancel());n.remove();
    }
  }
  function pointInk(){
    return ['o0','o1'].map(key=>shots([...formula.querySelectorAll('[data-track="'+key+'"] mtext')]));
  }
  function shiftInk(before){
    pointInk().forEach((list,i)=>{
      const was=before[i],comma=n=>n.text===',',number=n=>!comma(n);
      const from=was.find(comma),to=list.find(comma);
      fly(was.filter(number),list.filter(number),'point');
      if(from&&to)fly([from],[to],'point');
      else if(from&&list.length&&motion()){
        const end=list.at(-1).r;
        const echo=el('span','column-flight',','),base=rect(content);
        Object.assign(echo.style,{left:from.r.left-base.left+'px',top:from.r.top-base.top+'px',lineHeight:from.r.height+'px'});
        content.append(echo);
        const a=echo.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateX('+(end.right-from.r.left)+'px)'}],{duration:140});
        a.onfinish=a.oncancel=()=>echo.remove();
      }
    });
  }
  // Operand edits are local drafts until the caret leaves the operand.
  // Validate both the arithmetic plan and the surrounding expression.
  function replacement(p,v=editor.view()){
    const event={type:'REPLACE',start:p.start,end:p.end,text:p.replacement,origin:'USER',preserveConditions:true};
    const trial=new editor.constructor({registry:editor.registry,fractionShells:editor.fractionShells});
    trial.restore(editor.snapshot());
    const next=trial.dispatch(event),visible=t=>!t.autoGroup?.mandatory;
    const expected=v.map.filter(t=>visible(t)&&t.end<=p.start).map(t=>t.char).join('')+
      p.replacement+v.map.filter(t=>visible(t)&&t.start>=p.end).map(t=>t.char).join('');
    return !next.rejection&&next.complete&&authored(next)===expected?event:null;
  }
  function finishEdit(){
    const w=field.column,e=w.edit;
    if(!e)return true;
    if(e.texts.some((t,i)=>t!==dotchinColumn.operandTexts(w)[i])){
      const next=dotchinColumn.revise(w,e.texts);
      const event=!next.error&&replacement(next.plan);
      if(!event){
        e.error=next.error||'Результат не помещается в выражение';showMode();return false;
      }
      field.column=next;field.columnEvent=event;
    }
    delete w.edit;return true;
  }
  function focusCell(key,pos){
    const w=field.column;
    w.note=null;
    if(key.startsWith('o')){
      w.edit??={texts:dotchinColumn.operandTexts(w)};
      w.edit.i=Number(key.slice(1));w.edit.pos=clamp(pos,0,w.edit.texts[w.edit.i].length);
    }else{
      if(!finishEdit())return;
      const m=field.column;
      if(m.manual){
        const i=key==='q'?-1:Number(key.slice(1));
        if(i>=m.rows.length)return field.renderColumn();
        m.nav=i===-1?m.phase==='quotient'?null:key:i===m.rows.length-1&&m.phase!=='quotient'?null:key;
        m.pos=clamp(pos,0,i===-1?m.q.length:m.rows[i].text.length);
      }
    }
    field.renderColumn();
  }
  function editKey(c){
    const w=field.column,e=w.edit;
    if(!e&&!w.nav)return false;
    if(c==='Escape'){
      delete w.edit;w.nav=null;w.pos=w.phase==='quotient'?w.q.length:0;
      field.renderColumn();return true;
    }
    if(!e&&w.nav==='q'&&c==='Enter'){w.nav=null;w.pos=0;return false;}
    if(c==='Enter'){
      if(finishEdit()){field.column.nav=null;field.column.pos=field.column.phase==='quotient'?field.column.q.length:0;field.renderColumn();}
      return true;
    }
    if(!e&&w.nav==='q'&&(c==='-'||c==='−')&&w.line.phase==='rest'){
      w.nav=null;w.phase='quotient';w.pos=w.q.length;return false;
    }
    const row=e?null:w.nav==='q'?null:w.rows[Number(w.nav.slice(1))];
    const s=e?e.texts[e.i]:row?row.text:w.q;
    let pos=e?e.pos:w.pos,at=pos,next;
    if(c==='Backspace'||c==='Delete'){
      at=pos-(c==='Backspace'?1:0);
      if(at<0||at>=s.length)return true;
      next=s.slice(0,at)+s.slice(at+1);pos=at;
    }else if(/^[0-9.,()]$/.test(c)&&s.length<260){
      next=s.slice(0,pos)+(c==='.'?',':c)+s.slice(pos);if(!row)pos++;
    }else return true;
    if(e){e.texts[e.i]=next;e.pos=pos;e.error=null;}
    else{
      w.save();if(row)row.text=next;else w.q=next;w.pos=pos;
      if(w.acceptAnswer()&&w.complete){field.closeColumn(true);return true;}
    }
    field.renderColumn();return true;
  }
  // Guided rows are inspectable without moving the validation cursor.
  // Data entry resumes at the next required digit.
  function guidedArrow(w,key){
    const current=w.inspect?.isConnected?w.inspect:formula.querySelector('.column-current');
    if(!current)return false;
    const div=w.plan.op==='/',q=current.matches('.quotient'),tr=current.closest('mtr');
    const horizontal=key==='ArrowLeft'||key==='ArrowRight',dir=key==='ArrowUp'||key==='ArrowLeft'?-1:1;
    const cells=row=>[...row?.children||[]].filter(td=>td.matches('.column-digit,.column-result-cell,.column-current,[data-track]')&&
      (!td.classList.contains('column-empty')||td.matches('.column-current')));
    const side=td=>td.matches('.quotient,[data-track="o1"]');
    const table=tr.closest('mtable'),rows=[...table.children];
    let next;
    if(horizontal){
      if(w.phase==='partial'&&!w.typed&&!w.inspect)return false;
      const line=cells(tr).filter(td=>!div||side(td)===q);
      next=line[line.indexOf(current)+dir];
      if(!next&&div){
        if(!q&&dir>0)next=cells(rows[2]).find(side);
        if(q&&dir<0)next=rows.slice(2).reverse().flatMap(r=>cells(r).filter(td=>!side(td)).reverse())[0];
      }
    }else{
      const x=rect(current).left;
      for(let i=rows.indexOf(tr)+dir;i>0&&i<rows.length;i+=dir){
        const line=cells(rows[i]).filter(td=>!div||side(td)===q);
        next=line.sort((a,b)=>Math.abs(rect(a).left-x)-Math.abs(rect(b).left-x))[0];
        if(next)break;
      }
    }
    if(!next)return true;
    if(next.dataset.track){
      w.inspect=null;focusCell(next.dataset.track,Number(next.dataset.offset));return true;
    }
    w.inspect=next.matches('.column-current')?null:next;field.paintColumn(true);return true;
  }
  function navigate(key){
    const w=field.column,e=w.edit,div=w.plan.op==='/',texts=e?.texts||dotchinColumn.operandTexts(w);
    if(!w.manual&&!e)return guidedArrow(w,key);
    const active=e?'o'+e.i:w.nav||(w.phase==='quotient'?'q':'r'+(w.rows?.length-1));
    const pos=e?e.pos:w.pos;
    const right=key==='ArrowRight',up=key==='ArrowUp';
    const rows=w.manual?w.rows:[];
    const last='r'+(rows.length-1);
    const len=k=>k==='q'?w.q.length:k.startsWith('o')?texts[+k.slice(1)].length:rows[+k.slice(1)].text.length;
    if(right||key==='ArrowLeft'){
      if(div){
        if(active==='o0'&&right&&pos===len(active))return focusCell('o1',0),true;
        if(active==='o1'&&!right&&!pos)return focusCell('o0',len('o0')),true;
        if(active==='q'&&!right&&!pos&&rows.length)return focusCell(last,len(last)),true;
        if(active.startsWith('r')&&right&&pos===len(active))return focusCell('q',0),true;
      }
      if(!e&&!w.nav)return false;
      focusCell(active,pos+(right?1:-1));return true;
    }
    const seq=div?active==='q'||active==='o1'?['o1','q']:['o0',...rows.map((_,i)=>'r'+i)]:
      [...texts.map((_,i)=>'o'+i),...rows.map((_,i)=>'r'+i)];
    let dest=seq[seq.indexOf(active)+(up?-1:1)];
    if(!dest){
      if(e&&!up&&finishEdit())field.renderColumn();
      return true;
    }
    if(!w.manual&&!dest.startsWith('o')){if(finishEdit())field.renderColumn();return true;}
    const current=formula.querySelector('.column-current');
    const cells=[...formula.querySelectorAll('[data-track="'+dest+'"]')];
    const x=current?rect(current).left:0;
    const nearest=cells.sort((a,b)=>Math.abs(rect(a).left-x)-Math.abs(rect(b).left-x))[0];
    focusCell(dest,nearest?Number(nearest.dataset.offset):len(dest));return true;
  }
  function showMode(){
    const w=field.column;
    control.textContent=w.manual?'○':'●';
    control.setAttribute('aria-label','Проверка по шагам');
    control.setAttribute('aria-pressed',String(!w.manual));
    control.title='F2 · Сменить режим до начала ввода';
    control.disabled=!!(w.index||w.edit);
    feedback.textContent=w.edit?.error||(w.rejected==='answer'?'Ответ неверен':'');
    feedback.classList.toggle('wrong',!!w.edit?.error||w.rejected==='answer');
  }
  function toggle(){
    const w=field.column;if(!w||w.index||w.edit)return;
    guidedColumn=!!w.manual;
    try{sessionStorage.setItem('dotchin.guided',guidedColumn?'1':'0');}catch{}
    field.column=guidedColumn?new dotchinColumn.Session(w.plan):new dotchinColumn.Manual(w.plan);
    field.renderColumn();
  }
  input.addEventListener('blur',()=>{if(field.column?.manual)field.closeColumn(false,false);});
  field.openColumn=id=>{
    if(field.column||field.composing||field.taskCompleted)return false;
    const v=editor.view(),p=dotchinColumn.plan(v,id,editor.registry.limits.digits);
    if(!p)return false;
    if(p.error){message(p.error);return false;}
    const event=replacement(p,v);
    if(!event){message('Эта область не допускает безопасную замену результата');return false;}
    field.cancelObjectDrag?.();field.dismissSelectionDraft?.();
    const before=sourceInk(p);
    field.columnSource=p;field.drawnRules=0;
    field.column=guidedColumn?new dotchinColumn.Session(p):new dotchinColumn.Manual(p);field.columnEvent=event;
    root.classList.add('column-mode');field.renderColumn();input.focus({preventScroll:true});
    fly(before,operandInk(),v.map.find(t=>t.id===id)?.char==='/'?'fraction':p.op==='/'?'division':'stack');
    message(field.column.manual?'Самостоятельное вычисление':'Проверка по шагам');
    return true;
  };
  field.renderColumn=()=>{
    if(!field.column)return;
    clearMotion();field.unwrap?.();field.rowFlight?.cancel();field.rowFlight=null;
    field.hideSym?.();selectionCleanup();
    const view=presentDotchin(field,editor.view());
    formula.replaceChildren(view.dom);field.units=view.units;field.zones=view.zones||[];
    settleEnclosures(field);field.layout=null;field.renderRevision=null;
    field.move(field.x,field.y);field.paintColumn(true);rules(!field.drawnRules);
  };
  function selectionCleanup(){
    field.selection.replaceChildren();formula.classList.remove('selection-active');field.selectionStyled=new Set();
    root.querySelectorAll('.selection-actions').forEach(n=>n.hidden=true);
    field.composition.textContent='';
    field.selectionPreview=null;field.selectionPlan=null;
  }
  field.paintColumn=(reveal=false)=>{
    const table=formula.querySelector('[data-column-owner]');if(!table||!field.column)return;
    showMode();updateColumnTable(table,field.column);
    if(!field.column.manual&&!field.column.edit){
      let i=0;
      for(const row of table.querySelectorAll('.column-operand')){
        let j=0;
        for(const td of row.children){
          if(td.classList.contains('corner')){i++;j=0;continue;}
          if(td.matches('.column-empty,.column-operator,.column-margin'))continue;
          td.dataset.track='o'+i;td.dataset.offset=String(j++);
        }
        i++;
      }
    }
    const cell=field.column.inspect?.isConnected?field.column.inspect:table.querySelector('.column-current');
    caret.hidden=!cell||document.activeElement!==input;
    if(!cell)return;
    const r=rect(cell),base=rect(content),pos={left:((field.column.edit||field.column.nav==='q'||!field.column.nav&&field.column.phase==="quotient")&&field.column.note==null?r.left:r.right-2)-base.left,top:r.top-base.top,height:Math.max(14,r.height)};
    drawCaret(field,pos,false);
    caret.dataset.role='column-result';caret.dataset.position=String(field.column.cursor);
    Object.assign(input.style,{left:pos.left+'px',top:pos.top+'px'});
    if(reveal){const vr=rect(viewport);if(r.left<vr.left+8)viewport.scrollLeft-=vr.left+8-r.left;
      else if(r.right>vr.right-8)viewport.scrollLeft+=r.right-vr.right+8;
      if(r.bottom>vr.bottom-8)viewport.scrollTop+=r.bottom-vr.bottom+8;
      else if(r.top<vr.top+8)viewport.scrollTop-=vr.top+8-r.top;}
  };
  field.closeColumn=(commit=false,focus=true)=>{
    const local=field.column;if(!local)return false;
    const p=local.plan,event=field.columnEvent;
    if(commit&&(!local.complete||editor.revision!==p.revision||editor.projection().text!==p.source))return false;
    if(commit&&!local.manual&&motion())field.renderColumn();
    const before=commit?shots([...formula.querySelectorAll(p.op==='/'?'.quotient:not(.column-empty) mtext':'.column-result:last-child mtd:not(.column-empty) mtext')]):operandInk();
    clearMotion();clearTimeout(refuseTimer);field.column=null;field.columnEvent=null;press=null;closeTap=0;
    root.classList.remove('column-mode');field.renderRevision=null;
    if(commit)field.act(event);else field.render('COLUMN_CLOSE');
    if(commit){
      const ids=new Set(editor.view().map.filter(m=>m.start>=p.start&&m.start<p.start+p.replacement.length).map(m=>m.id));
      const result=shots([...formula.querySelectorAll('[data-motion-id]')].filter(n=>n.localName!=='mfrac'&&n.dataset.motionId.split(',').some(id=>ids.has(id))));
      fly(before,result,'result');
    }else fly(before,sourceInk(field.columnSource),'return');
    field.columnSource=null;
    if(focus)input.focus({preventScroll:true});return true;
  };
  const enter=text=>{
    const local=field.column;if(!local)return;
    if(local.manual){
      for(const c of text){
        const answering=local.note==null&&/^[0-9.,()]$/.test(c)&&
          (local.plan.op!=='/'||local.phase==='quotient');
        if(local.enter(c)&&answering)local.acceptAnswer();
        if(local.complete){field.closeColumn(true);return;}
      }
      refresh();return;
    }
    // The local caret is a digit address; separators and cycle marks are
    // projected automatically. A rejected digit does not move that address.
    for(const char of text){
      if(!local.enter(char)){
        message('Неверный разряд');clearTimeout(refuseTimer);
        field.paintColumn();refuseTimer=setTimeout(()=>{if(field.column===local){local.rejected=null;field.paintColumn();}},280);return;
      }
      if(local.complete){field.closeColumn(true);return;}
    }
    refresh();
  };
  const refresh=()=>field.column.manual||field.column.plan.work?field.renderColumn():field.paintColumn(true);
  const halt=e=>{if(e.cancelable)e.preventDefault();e.stopImmediatePropagation();};
  root.addEventListener('pointerdown',e=>{
    if(!field.column)return;
    halt(e);input.focus({preventScroll:true});
    const target=e.target.closest('.column-control,[data-column-close],[data-column-carry],[data-point],[data-track]');
    press={target,button:e.button,x:e.clientX,y:e.clientY};
    if(target?.hasAttribute('data-point')&&e.button===0){
      press.size=rect(target.closest('mtable').querySelector('.column-operand .column-digit')).width;
      press.origin=field.column.shift;
      root.setPointerCapture?.(e.pointerId);
    }
  },{capture:true,signal});
  root.addEventListener('pointermove',e=>{
    if(!press?.size||!field.column)return;
    const w=field.column,next=dotchinColumn.pointShift(w,press.origin+Math.round((e.clientX-press.x)/press.size)-w.shift);
    if(w.shift===next)return;
    const before=pointInk();w.shift=next;field.renderColumn();shiftInk(before);
  },{capture:true,signal});
  root.addEventListener('pointerup',e=>{
    if(!field.column)return;halt(e);const p=press;press=null;
    const target=e.target.closest('.column-control,[data-column-close],[data-column-carry],[data-point],[data-track]');
    if(p?.target?.hasAttribute('data-point')&&e.button===0){
      const w=field.column,shown=w.shift,old=pointInk();
      w.shift=p.origin;w.movePoint(Math.round((e.clientX-p.x)/p.size));
      if(shown!==w.shift){refresh();shiftInk(old);}
      return;
    }
    if(!p||!target||p.target!==target||p.button!==e.button||Math.hypot(e.clientX-p.x,e.clientY-p.y)>=4){closeTap=0;return;}
    if(e.button===0&&target.dataset.track){
      const r=rect(target);focusCell(target.dataset.track,Number(target.dataset.offset)+(e.clientX>r.left+r.width/2?1:0));return;
    }
    if(e.button===0&&target===control){toggle();return;}
    if(e.button===0&&target.hasAttribute('data-column-carry')){
      if(!finishEdit())return;field.column.nav=null;field.column.mark(Number(target.getAttribute('data-column-carry')));refresh();closeTap=0;
    }else if(e.button===2&&target.hasAttribute('data-column-close')){
      const now=Date.now();if(now-closeTap<450)field.closeColumn();else closeTap=now;
    }
  },{capture:true,signal});
  for(const name of ['pointermove','pointercancel','dblclick','click','contextmenu','mousedown']){
    root.addEventListener(name,e=>{if(field.column){if(name==='pointercancel'){if(press?.size){field.column.shift=press.origin;refresh();}press=null;}halt(e);}},{capture:true,signal});
  }
  input.addEventListener('keydown',e=>{
    if(!field.column)return;halt(e);
    if(e.key==='F2'){toggle();return;}
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.key.startsWith('Arrow')&&navigate(e.key))return;
    field.column.inspect=null;
    if(editKey(e.key))return;
    if(field.column.manual){
      if(e.key==='Enter'){enter(['Enter']);return;}
      if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&/^[0-9.,()+−=-]$/.test(e.key)){enter(e.key);return;}
    }
    if(field.column.manual||field.column.plan.work){
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){field.column.move(e.key==='ArrowLeft'?1:-1);refresh();return;}
      if(e.key==='Enter'&&field.column.phase==='partial'){enter(['Enter']);return;}
    }
    if(e.key==='Escape'){field.closeColumn();return;}
    if(e.key==='Backspace'){field.column.backspace();refresh();return;}
    if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&/^[0-9−-]$/.test(e.key))enter(e.key);
  },{capture:true,signal});
  input.addEventListener('beforeinput',e=>{
    if(!field.column)return;halt(e);
    if(editKey(e.inputType==='deleteContentBackward'?'Backspace':e.data||''))return;
    if(e.inputType==='deleteContentBackward'){field.column.backspace();refresh();}
    else if(field.column.manual&&e.inputType==='insertLineBreak')enter(['Enter']);
    else if(e.inputType==='insertText'&&e.data&&(field.column.manual?/^[0-9.,()+−=-]+$/:/^[0-9−-]$/).test(e.data))enter(e.data);
  },{capture:true,signal});
  for(const name of ['paste','cut','copy','compositionstart','compositionupdate','compositionend','input']){
    input.addEventListener(name,e=>{if(field.column)halt(e);},{capture:true,signal});
  }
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
    if(field.removed||field.softDeleted||field.column||root.contains(document.activeElement)||drag?.field===field||field.composing)return;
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
        if(next?.classList.contains('input-line')&&!here.members[0].el.closest('msup,msub,msubsup,mroot,mfrac'))return moveKey(e);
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

// Plan against the immutable projection captured at pointerdown.
function createField(x,y,permanent=false){
  const id=++serial,editor=new Editor({fractionShells:true}),root=el('section','field'),grip=el('button','grip'),viewport=el('div','math-viewport'),content=el('div','math-content'),formula=el('div','formula'),selection=el('div','selection-layer'),caret=el('div','math-caret'),composition=el('span','composition-preview'),input=el('textarea','input-proxy'),state=el('span','state'),description=el('span','sr-only');
  root.dataset.field=String(id);root.setAttribute('aria-label','Математическое поле '+id);grip.type='button';grip.tabIndex=-1;grip.setAttribute('aria-label','Переместить поле');grip.title='Переместить поле';grip.innerHTML='<svg viewBox="0 0 12 20" aria-hidden="true"><g fill="currentColor"><circle cx="3" cy="4" r="1.2"/><circle cx="9" cy="4" r="1.2"/><circle cx="3" cy="10" r="1.2"/><circle cx="9" cy="10" r="1.2"/><circle cx="3" cy="16" r="1.2"/><circle cx="9" cy="16" r="1.2"/></g></svg>';
  input.id='source-'+id;input.rows=1;input.spellcheck=false;input.setAttribute('autocapitalize','off');input.setAttribute('autocomplete','off');input.setAttribute('autocorrect','off');input.setAttribute('aria-label','Ввод выражения '+id);description.id='expression-'+id;input.setAttribute('aria-describedby',description.id);state.setAttribute('role','status');
  caret.setAttribute('aria-hidden','true');
  content.append(selection,formula,caret,composition,input);viewport.append(content);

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
    if(field.removed||field.softDeleted||field.objectDragActive)return;
    if(field.column){field.paintColumn(reveal);return;}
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
    field.cancelObjectDrag?.();field.dismissSelectionDraft?.();
    if(field.removed||field.softDeleted)return;
    if(field.column){field.renderColumn();return;}
    v??=editor.view();
    if(field.renderRevision!==v.revision)taps.reset();
    // Complete expressions have no caret-dependent hole or draft projection.
    // Keep the settled MathML and its geometry on address-only events.
    const same=action!=='RESIZE'&&(v.complete&&field.renderComplete||v.rejection&&action!=='FOCUS')&&
      v.revision===field.renderRevision&&v.text===field.renderText;
    const wasWrapped=!!field.unwrap;
    const previousHeight=!same&&(field.logicCount||v.map.some(t=>t.role==='logical'))?rect(viewport).height:0;
    if(!same){field.rowFlight?.cancel();field.rowFlight=null;}
    if(!same){
      content.querySelectorAll('.root-name-exit').forEach(n=>n.remove());
      field.unwrap?.();
    }
    const tail=!same&&action!=='RESIZE'&&plainTail(field,v);
    const beforeLength=field.units?.length||0;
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
    const edit=!same&&action!=='RESIZE'&&field.caretTarget&&field.renderRevision!=null&&!field.composing;
    if(edit&&!wasWrapped&&!field.unwrap)field.animateCaret=true;
    field.showConditions?.(v.conditions);
    updateWorkspaceHint();field.move(field.x,field.y);field.paint(false,v);
    if(tail&&beforeLength<v.map.length&&!matchMedia('(prefers-reduced-motion: reduce)').matches)arrive(field.units.at(-1)?.dom);
    if(!field.committingPreview&&!same&&!tail&&!wasWrapped&&!field.unwrap)transitionVisuals(field,before,action);field.schedule(true);
  };
  field.act=event=>{
    if(field.removed||field.softDeleted||field.column)return;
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
    if(field.removed||field.softDeleted||field.column)return;
    const {text}=editor.projection();
    anchor=clamp(anchor,0,text.length);head=clamp(head,0,text.length);
    if(!isSymbolOffset(text,anchor)||!isSymbolOffset(text,head)){field.paint();return;}
    // End and selection collapse pass an offset without a pointer contact.
    // Recover the same structural edge that horizontal motion would use.
    if(anchor===head&&!place&&structural){
      const contacts=measure(field).byPosition.get(head);
      if(contacts?.length===1&&contacts[0].fraction)place=contacts[0];
    }
    const hint=structural&&anchor===head?focusHintForPlace(field,head,place):null;
    const start=Math.min(anchor,head),end=Math.max(anchor,head),previous=field.head;
    let v;
    if(anchor===head&&structural&&place?.radical){
      v=editor.dispatch({type:'RADICAL_CONTACT',...place.radical});field.animateCaret=true;
    }else if(anchor===head&&structural&&place?.fraction){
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
  installColumnMode(field);
  installSymmetricActions(field);
  installObjectDrag(field,viewport);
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
return {operationDraft,installColumnMode,installSymmetricActions,moveCollectionRow,installObjectDrag,wrapField,startDotchin,el,math,clamp,rect,box,point,clean,isWord,nativeReplacement,visualSnapshot,transitionVisuals,
  presentDotchin,settleEnclosures,paintSymbolSelection,installSelectionActions,gripTaps,
  measure,resolvePlace,centre,caretPoint,focusHintForPlace,drawCaret,hit,unitAt,verticalPeer,pinOf};
})();

const dotchinWorkspace=document.querySelector('#workspace[data-dotchin]');
if(dotchinWorkspace)dotchinUI.startDotchin(dotchinWorkspace);
