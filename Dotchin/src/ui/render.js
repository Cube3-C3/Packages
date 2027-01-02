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
