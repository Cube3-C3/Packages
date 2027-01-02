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
