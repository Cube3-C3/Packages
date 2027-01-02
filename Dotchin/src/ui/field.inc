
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
