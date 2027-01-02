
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
