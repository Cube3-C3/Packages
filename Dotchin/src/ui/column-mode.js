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
