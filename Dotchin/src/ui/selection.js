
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
