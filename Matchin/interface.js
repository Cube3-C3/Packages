'use strict';

const startMatchinInterface = (core, physicsHistory, equivalence, proofQueue, tasks) => {
const experimentalSolutionSets=new URLSearchParams(location.search).get('solutionSets');
const {legacy,nodes,dotchin,fields:fieldsEditor,registry:measurementRegistry,coreRegistry,physics,units,expansion,implicitAdapters,measurements}=core;
const {Editor}=legacy;
const {isNode,isToken}=nodes;
const {characters,argumentSlots,isSymbolOffset}=dotchin;
const {FieldsEditor,dotchinRegistry,projectDotchin}=fieldsEditor;
// A registry profile owns an operator slot and one operand expression.
// Both mini input and application use the ordinary Editor and EDIT route.
const systemAutopilot=(()=>{
  const profiles=new WeakMap();
  const registryFor=base=>{
    if(profiles.has(base))return profiles.get(base);
    const operators=Object.fromEntries(Object.entries(base.arithmetic).filter(([,v])=>['+','-','*','/'].includes(v.key)));
    const profile={...base,version:base.version+' / operation-pair-1',rootKind:'operation_pair',
      limits:{...base.limits,symbols:Math.min(base.limits.symbols,128),nodes:Math.min(base.limits.nodes,64),depth:Math.min(base.limits.depth,12),digits:Math.min(base.limits.digits,24),name:Math.min(base.limits.name,24)},
      blocks:{...base.blocks,operation_pair:{name:'Операция к обеим частям',family:'operation',slots:['operator','operand'],operators}},
      arithmetic:Object.fromEntries(Object.entries(base.arithmetic).filter(([,v])=>['/','*'].includes(v.key))),
      comparison:[],comparisonExtensions:{},logical:{},disabledLaws:['variable.indices','variable.call','number.period','relation.link','relation.extend','collection.link'],enclosures:{group:base.enclosures.group,module:base.enclosures.module},auto:{...base.auto,period:false,arguments:false,freeGroup:false,module:false},
      executor:{...base.executor,
        offers(){
          const root=this.top.root;
          if(root.kind==='operation_pair'&&root.parts[0]?.hole){
            const out=[];this.denials=[];
            this.offer(out,'operation.operator',root,'operator',Object.keys(this.R.blocks.operation_pair.operators).join(' '),c=>Object.hasOwn(this.R.blocks.operation_pair.operators,c),t=>{root.parts[0]=this.token(t,root,'operator');root.meta.operator=this.R.blocks.operation_pair.operators[t.char].key;});
            return out;
          }
          return base.executor.offers.call(this).filter(p=>!this.R.disabledLaws.includes(p.law)).map(p=>p.law==='binary.link'?{...p,match:c=>base.arithmetic[c]?.key==='/'&&p.match(c)}:p);
        },
        complete(n){if(n?.kind==='operation_pair')return n.parts[0]?.role==='operator'&&n.parts.length===2&&this.complete(n.parts[1]);return base.executor.complete.call(this,n);}
      }};
    profiles.set(base,profile);return profile;
  };
  const create=registry=>new Editor({registry:registryFor(registry||measurementRegistry)});
  const read=editor=>{
    if(!editor||editor.disposed)return {ok:false,reason:'Операция недоступна'};
    const v=editor.view(),root=v.tree;
    if(v.rejection||!v.complete||v.drafts.length||v.rollback||root.kind!=='operation_pair'||!editor.builder.complete(root))return {ok:false,reason:'Завершите пару оператор — операнд'};
    const operator=root.meta.operator,expression=root.parts[1],nodes=expression.parts.filter(isNode),node=nodes[0];
    if(!operator||nodes.length!==1)return {ok:false,reason:'Завершите операнд'};
    const operand=[...characters(expression)].map(t=>t.char).join('');
    return {ok:true,operator,operand,kind:node.kind,grouped:!!expression.meta.grouped||!!node.meta.grouped,text:operator+operand,tree:structuredClone(expression),sourceTokenIds:v.map.map(m=>m.id),registryVersion:editor.registry.version};
  };
  const parse=(text,registry=measurementRegistry)=>{
    const editor=create(registry),input=String(text).replace(/\s/gu,'');
    try{editor.dispatch({type:'INSERT',position:0,text:input,origin:'PASTE'});const result=read(editor);return result.ok&&editor.view().text===input?result:{ok:false,reason:editor.view().rejection?.reason||result.reason||'Недопустимая операция'};}catch(error){return {ok:false,reason:error.message};}finally{editor.dispose();}
  };
  const parts=editor=>{
    if(!editor||editor.disposed)return null;const view=editor.view();if(!view.complete||view.rejection||!view.text)return null;
    let relation=view.tree;
    while(relation){const nodes=relation.parts.filter(isNode);if((relation.kind==='expression'||relation.kind==='collection'&&relation.meta.grouped)&&nodes.length===1)relation=nodes[0];else break;}
    if(relation?.kind!=='relation'||relation.meta.comparison!=='=')return null;
    const sides=relation.parts.filter(isNode);if(sides.length!==2)return null;
    const positions=new Map(view.map.map(m=>[m.id,m]));
    const spans=sides.map(side=>{const entries=[...characters(side)].map(t=>positions.get(t.id)).filter(Boolean);return entries.length?{id:side.id,start:entries[0].start,end:entries.at(-1).end}:null;});
    return spans.every(Boolean)?{left:spans[0],right:spans[1],view}:null;
  };
  const apply=(editor,source)=>{
    const operation=typeof source==='string'?parse(source,editor instanceof FieldsEditor?measurementRegistry:editor.registry):read(source);if(!operation.ok)return operation;
    const pair=parts(editor);if(!pair)return {ok:false,reason:'Нужно завершённое уравнение с одним знаком ='};
    const protect=!operation.grouped&&(operation.kind==='unod'||operation.kind==='binod'&&['*','/'].includes(operation.operator));
    const suffix=operation.operator+(protect?'('+operation.operand+')':operation.operand),insert=(position,text)=>({type:'INSERT',position,text,origin:'SYSTEM'}),wrap=operation.operator==='*'||operation.operator==='/';
    const edits=wrap?[insert(pair.right.start,'('),insert(pair.right.end+1,')'+suffix),insert(pair.left.start,'('),insert(pair.left.end+1,')'+suffix)]:[insert(pair.right.end,suffix),insert(pair.left.end,suffix)];
    let expected=pair.view.text;for(const edit of edits)expected=expected.slice(0,edit.position)+edit.text+expected.slice(edit.position);
    const original=new Map(pair.view.map.map(m=>[m.id,m.char]));
    const events=[{type:'FOCUS',position:edits[0].position},...edits,{type:'FOCUS',position:expected.length}];
    const result=editor.applyEdits(events,view=>{
      if(view.text!==expected||!parts(editor))throw Error('Не удалось применить операцию к обеим частям');
      const after=new Map(view.map.map(m=>[m.id,m.char]));for(const [id,char] of original)if(after.get(id)!==char)throw Error('Исходные блоки должны сохраниться');
    });
    if(result.ok)editor.journal.push({type:'SYSTEM_OPERATION',route:'EDIT',operator:operation.operator,operand:operation.operand,operandTree:operation.tree,sourceTokenIds:operation.sourceTokenIds,registryVersion:operation.registryVersion,sides:[pair.left.id,pair.right.id],events:edits.map(e=>({type:e.type,position:e.position,text:e.text})),preservedTokenIds:[...original.keys()]});
    return {...result,operation,edits};
  };
  return {registryFor,create,read,parse,parts,apply};
})();

// Both-side operations annotate a manual record. Their actual structural
// snapshots stay available for duplicate checks and undo/redo reconciliation.
const transformationRecords=(()=>{
  const snapshot=view=>structuredClone({text:view.text,tree:view.tree,expressionTree:view.expressionTree,map:view.map,entries:view.entries,ranges:view.ranges,states:view.states,complete:true,drafts:[]});
  const freeze=value=>{
    if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}
    return value;
  };
  const entry=(snapshot,proof)=>({key:equivalence.recordKey(snapshot.expressionTree),snapshot,proof:structuredClone(proof),operations:[],operationCount:0});
  const active=record=>(record.operations||[]).slice(0,record.operationCount??record.operations?.length??0);
  const lastKey=record=>active(record).at(-1)?.key||record.key;
  const changed=session=>{session.recordRevision=(session.recordRevision||0)+1;};
  const reconcile=(session,tree)=>{
    const record=session.entries.at(-1);if(!record?.operations?.length)return false;
    const key=equivalence.recordKey(tree),cursor=key===record.key?0:record.operations.findLastIndex(operation=>operation.key===key)+1;
    if(!cursor&&key!==record.key||cursor===record.operationCount)return false;
    record.operationCount=cursor;changed(session);return true;
  };
  const appendOperation=(session,beforeTree,snapshot,notation,operation,proof)=>{
    const record=session.entries.at(-1);
    if(!proof.accepted||!record||lastKey(record)!==equivalence.recordKey(beforeTree))return false;
    const operations=active(record);
    operations.push({key:equivalence.recordKey(snapshot.expressionTree),snapshot,notation,operation:structuredClone(operation),proof:structuredClone(proof)});
    record.operations=operations;record.operationCount=operations.length;changed(session);return true;
  };
  const appendManual=(session,view,proof,revisit=false)=>{
    if(!proof.accepted)return false;
    const userConfirmed=proof.method==='user-confirmed'&&proof.userConfirmation?.criterion==='trees';
    // Revisiting an older form can itself be a new, explicitly confirmed
    // reference. A repeated click on the current reference adds nothing.
    if(userConfirmed||revisit?lastKey(session.entries.at(-1))===equivalence.recordKey(view.expressionTree):equivalence.hasRecord(session.entries,view.expressionTree))return false;
    const record=entry(view,proof);session.entries.push(record);
    if(userConfirmed)session.treeReferenceIndex=session.entries.length-1;
    changed(session);return true;
  };
  const latest=session=>session?.entries?.length?(active(session.entries.at(-1)).at(-1)||session.entries.at(-1)):null;
  return {snapshot,entry,active,latest,reconcile,appendOperation,appendManual,freeze};
})();

const workspace=document.querySelector('#workspace'),hint=document.querySelector('#workspace-hint');
const fields=[];let active=null,serial=0,layer=0,gesture=null,drag=null,lastTap=null,touchCreatedUntil=0;
const MATH='http://www.w3.org/1998/Math/MathML';
const clean=text=>String(text).replace(/[\r\n\t]/gu,'');
const clamp=(n,a,b)=>Math.min(Math.max(n,a),Math.max(a,b));
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
const math=(tag,...children)=>{const n=document.createElementNS(MATH,tag);for(const c of children)if(c)n.append(c);return n;};
const box=(left,top,width,height)=>({left,top,right:left+width,bottom:top+height,width,height});
const rect=n=>n.getBoundingClientRect();
const point=(x,r)=>({x,y:r.top,height:Math.max(14,r.height)});

// Animation proxies never participate in MathML layout or caret hit testing.
function visualSnapshot(field) {
  const origin=field.content.getBoundingClientRect(), points=new Map();
  for(const node of field.formula.querySelectorAll('[data-motion-id]')){
    const rule=node.localName==='mfrac';
    const r=node.getBoundingClientRect(), style=getComputedStyle(node);
    if(!r.width || !r.height)continue;
    const y=rule?(node.firstElementChild.getBoundingClientRect().bottom+
      node.lastElementChild.getBoundingClientRect().top)/2:r.top;
    points.set(node.getAttribute('data-motion-id'),{node,rule,x:r.left-origin.left,y:y-origin.top,
      w:r.width,h:rule?1:r.height,text:rule?'':node.textContent,color:style.color,
      font:style.fontSize+' '+style.fontFamily,state:node.getAttribute('data-state'),
      system:node.hasAttribute('data-auto'),group:node.getAttribute('data-membership')||''});
  }
  return points;
}

function transitionVisuals(field,before,action){
  const after=visualSnapshot(field), running=field.visualFlights??=new Map();
  const base=field.content.getBoundingClientRect();
  for(const [id,flight] of running){
    const r=flight.ghost.getBoundingClientRect(),old=before.get(id);
    if(old)Object.assign(old,{x:r.left-base.left,y:r.top-base.top,w:r.width,h:r.height});
    flight.animation.cancel();flight.ghost.remove();flight.node?.classList.remove('in-flight');
  }
  running.clear();
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const run=(id,from,to,vanish=false)=>{
    const item=to||from,ghost=document.createElement('span');
    ghost.className='visual-proxy';ghost.setAttribute('aria-hidden','true');ghost.textContent=item.text;
    const dx=from.x-item.x,dy=from.y-item.y,dist=Math.hypot(dx,dy);
    Object.assign(ghost.style,{left:item.x+'px',top:item.y+'px',width:item.w+'px',height:item.h+'px',
      color:item.color,font:item.font,background:item.rule?'currentColor':'transparent'});
    if(!item.rule){
      const glyph=item.node.cloneNode(false);glyph.removeAttribute('class');glyph.textContent=item.text;
      const inline=math('math',glyph);inline.style.font=item.font;inline.style.color='inherit';
      ghost.replaceChildren(inline);
    }
    field.content.append(ghost);to?.node.classList.add('in-flight');
    const scale=item.w?from.w/item.w:1;
    const spread=to && from.group!==to.group ? Math.min(65,Math.max(0,item.x)*.23) : 0;
    const animation=ghost.animate([{transform:'translate('+dx+'px,'+dy+'px) scaleX('+scale+')',
      opacity:from.enter?.25:1,color:from.enter?'#89908e':from.color},
      {transform:vanish?'translate(-5px,-2px) scaleX(.75)':'none',opacity:vanish?0:1,color:item.color}],
      {delay:spread,fill:'backwards',duration:vanish?170:Math.min(350,155+dist*1.2+Math.abs(dx)*.45),easing:'cubic-bezier(.22,.65,.24,1)'});
    running.set(id,{ghost,node:to?.node,animation});
    animation.onfinish=()=>{if(running.get(id)?.animation!==animation)return;ghost.remove();to?.node.classList.remove('in-flight');running.delete(id);};
  };
  let released=[];
  for(const [id,old] of before){
    const next=after.get(id);
    if(!next){if(old.system||old.rule){run(id,old,null,true);released.push(old);}continue;}
    const moved=Math.abs(next.x-old.x)+Math.abs(next.y-old.y)>1;
    if(moved || next.rule&&Math.abs(next.w-old.w)>1)run(id,old,next);
    if(old.group&&old.group!==next.group||old.state==='waiting'&&next.state!=='waiting')released.push(next);
  }
  for(const [id,next] of after)if(!before.has(id)&&(next.system||next.rule))
    run(id,{...next,enter:true,w:next.rule?1:next.w},next);
  field.content.querySelector('.reverse-wave')?.remove();
  if(released.length && ['DELETE','UNDO','CANCEL_PENDING','FOCUS'].includes(action)){
    const mark=document.createElement('span');mark.className='reverse-wave';mark.textContent='‹  ‹  ‹';mark.setAttribute('aria-hidden','true');
    const left=Math.min(...released.map(p=>p.x)),right=Math.max(...released.map(p=>p.x+p.w));
    Object.assign(mark.style,{left:left+'px',top:Math.min(...released.map(p=>p.y))+'px'});
    field.content.append(mark);const a=mark.animate([{transform:'translateX('+Math.max(8,right-left-15)+'px)',opacity:0},{opacity:.28,offset:.3},{transform:'none',opacity:0}],{duration:245});a.onfinish=()=>mark.remove();
  }
}

const restrictionsDock=el('aside','components-dock'),restrictionsTitle=el('div','components-dock-title','Величины и ограничения'),restrictionSections=el('div','component-sections');
restrictionsTitle.hidden=true;restrictionsDock.setAttribute('aria-label','Обозначения выражений и уравнений');restrictionsDock.hidden=true;restrictionsDock.append(restrictionsTitle,restrictionSections);document.body.append(restrictionsDock);
let restrictionsDockHeight=-1;
function workspaceHeight(){return Math.max(80,window.innerHeight-(restrictionsDock.hidden?0:restrictionsDock.offsetHeight));}
function renumberFields(){for(const f of fields)f.relabel?.();}
function syncRestrictionsDock(){
  renumberFields();
  restrictionsDock.refreshDomains?.();
  restrictionsDock.hidden=!restrictionSections.children.length;
  const height=restrictionsDock.hidden?0:restrictionsDock.offsetHeight;if(height===restrictionsDockHeight)return;
  restrictionsDockHeight=height;document.documentElement.style.setProperty('--restrictions-dock-height',height+'px');
  for(const f of fields)if(f.move){f.move(f.x,f.y);f.schedule();}
}
if(window.ResizeObserver)new ResizeObserver(syncRestrictionsDock).observe(restrictionsDock);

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
    if(ready)target.setAttribute('aria-label',drag.field.historyPanel&&!drag.field.historyPanel.hidden?'Удалить историю при отпускании':'Удалить каретку при отпускании');
    if(!ready){target.classList.remove('hot');proximity(Infinity);}
  };
  const finishDrag=()=>{
    const current=drag;if(!current){render();return;}
    current.field.root.classList.remove('drop-delete-field');current.field.historyPanel?.classList.remove('drop-delete-history');current.dropKind=null;
    drag=null;clearTimeout(current.deleteDelay);current.field.root.classList.remove('dragging');
    if(current.field.grip.hasPointerCapture(current.id))current.field.grip.releasePointerCapture(current.id);
    if(!current.field.softDeleted&&!current.field.removed){current.field.paint();taskControls.resume(current.field);}render();
  };
  const finalize=tx=>{
    const field=tx.field;
    if(tx.whole)field.destroy();
    else if(!field.removed&&field.transformationHistory===tx.history){field.transformationHistory=null;field.historyRows.replaceChildren();field.refreshTransformationUI();field.move(field.x,field.y);field.paint();}
    tx.history=null;tx.field=null;
  };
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
    if(!tx){tx={field,history:null,whole:false,origin:{x:drag?.field===field?drag.x:field.x,y:drag?.field===field?drag.y:field.y}};pending.set(field,tx);}
    return tx;
  };
  const removeHistory=field=>{
    const session=field.transformationHistory;if(!session||session.pendingDeletion)return false;
    field.invalidateProofs?.();const tx=transaction(field);tx.history=session;tx.collapsed=session.collapsed;session.pendingDeletion=true;
    field.refreshTransformationUI();field.move(field.x,field.y);field.paint();notice.textContent='История удалена. Undo доступно пять секунд.';arm(tx);return true;
  };
  const removeField=field=>{
    const tx=transaction(field);tx.whole=true;
    finishDrag();field.softDeleted=true;field.invalidateProofs?.();if(field.raf){cancelAnimationFrame(field.raf);field.raf=0;}
    if(active===field)active=null;field.root.classList.remove('active');
    field.root.remove();field.restrictionsPanel.remove();const at=fields.indexOf(field);if(at>=0)fields.splice(at,1);
    syncRestrictionsDock();hint.hidden=fields.some(f=>f.editor.view().text)||fields.length>1;
    notice.textContent='Каретка удалена. Undo доступно пять секунд.';arm(tx);return true;
  };
  const geometry=()=>{const r=rect(visual);return {x:(r.left+r.right)/2,y:(r.top+r.bottom)/2,radius:Math.min(r.width,r.height)/2};};
  const hitHistory=(panel,circle)=>{
    const r=rect(panel);if(!r.width||!r.height)return false;
    const x=clamp(circle.x,r.left,r.right),y=clamp(circle.y,r.top,r.bottom);
    return Math.hypot(x-circle.x,y-circle.y)<=circle.radius;
  };
  const track=pointer=>{
    const current=drag;if(!current||!current.moved||!current.deletionReady)return;
    sweep();render();
    const field=current.field,openHistory=!field.task&&!!field.transformationHistory&&!field.transformationHistory.pendingDeletion&&!field.historyPanel.hidden;
    const center=rect(target),x=(center.left+center.right)/2,y=(center.top+center.bottom)/2;
    let distance=Math.hypot(pointer.clientX-x,pointer.clientY-y);
    if(openHistory){const r=rect(field.historyPanel);if(r.width&&r.height)distance=Math.min(distance,Math.hypot(clamp(x,r.left,r.right)-x,clamp(y,r.top,r.bottom)-y));}
    proximity(distance);
    const circle=geometry(),slop=pointer.pointerType==='touch'?8:0;
    const inside=Math.hypot(pointer.clientX-circle.x,pointer.clientY-circle.y)<=circle.radius+slop;
    const overHistory=openHistory&&hitHistory(field.historyPanel,circle);target.classList.toggle('hot',inside||overHistory);
    // Hover only arms the drop; a single action is committed on pointerup.
    current.dropKind=openHistory&&(overHistory||inside)?'history':inside?'field':null;
    field.root.classList.toggle('drop-delete-field',current.dropKind==='field');
    field.historyPanel?.classList.toggle('drop-delete-history',current.dropKind==='history');
    label.textContent=current.dropKind==='history'?'Историю':current.dropKind==='field'?'Каретку':'Удалить';
    target.setAttribute('aria-label',current.dropKind?'Отпустите, чтобы удалить '+(current.dropKind==='history'?'историю':'каретку'):'Область удаления');
  };
  const begin=event=>{
    const current=drag;current.moved=false;current.deletionReady=false;current.dropKind=null;current.lastPointer={pointerId:event.pointerId,pointerType:event.pointerType,clientX:event.clientX,clientY:event.clientY};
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
    if(current.dropKind==='history'){
      removeHistory(current.field);
      current.field.move(current.x,current.y);
    }else if(current.dropKind==='field')removeField(current.field);
    finishDrag();
  };
  const restoreField=tx=>{
    const field=tx.field;field.softDeleted=false;
    const at=fields.findIndex(f=>f.id>field.id),index=at<0?fields.length:at;fields.splice(index,0,field);
    const next=fields[index+1];workspace.insertBefore(field.root,next?.root||null);restrictionSections.insertBefore(field.restrictionsPanel,next?.restrictionsPanel||null);
    field.move(tx.origin.x,tx.origin.y);syncRestrictionsDock();
  };
  const undoLatest=()=>{
    sweep();const tx=latest();if(!tx){tick();return false;}pending.delete(tx.field);finishDrag();
    const field=tx.field;if(tx.history){tx.history.pendingDeletion=false;tx.history.collapsed=tx.collapsed;}
    if(tx.whole){restoreField(tx);taskControls.resume(field);}
    field.focus();field.processTransformation?.({type:'CHECK_HISTORY'});field.refreshTransformationUI();field.paint();hint.hidden=fields.some(f=>f.editor.view().text)||fields.length>1;
    notice.textContent='Удаление отменено.';tx.history=null;tx.field=null;tick();return true;
  };
  undo.addEventListener('pointerdown',e=>e.preventDefault());undo.addEventListener('click',undoLatest);
  window.addEventListener('blur',finishDrag);document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick();});
  return {begin,move,end,undo:undoLatest,target,undoButton:undo,tray};
})();

function presentMatchin(field,v){
  const maps=new Map(v.map.map(t=>[t.id,t])),hitUnits=[];
  const root=v.complete?v.tree:field.editor.candidateBuilder.top.root;
  const represented=new Set([...characters(root)].map(t=>t.id)),extras=new Map();
  const ranges=new Map(),depths=new Map();
  const visit=(n,depth=0)=>{const ms=[...characters(n)].map(t=>maps.get(t.id)).filter(Boolean);ranges.set(n.id,ms.length?[ms[0].start,ms.at(-1).end]:null);depths.set(n.id,depth);for(const p of n.parts)if(isNode(p))visit(p,depth+1);};visit(root);
  for(const t of v.entries.filter(t=>!represented.has(t.id))){
    const m=maps.get(t.id),draft=v.drafts.find(d=>d.root===t.id);
    let owner=ranges.has(draft?.presentationOwner)?draft.presentationOwner:root.id,best=-1;
    if(owner===root.id)for(const [id,r] of ranges)if(r&&r[0]<=m.start&&r[1]>=m.end&&depths.get(id)>best){owner=id;best=depths.get(id);}
    const list=extras.get(owner)||[];list.push(t);extras.set(owner,list);
  }
  const mapped=parts=>parts.flatMap(p=>isNode(p)?[...characters(p)]:isToken(p)?[p]:[]).map(t=>maps.get(t.id)).filter(Boolean);
  const attach=(dom,parts,kind='glyph',details={})=>{
    const ms=mapped(parts);if(!ms.length)return dom;
    const key=kind+':'+ms.map(m=>m.id).join(',');
    dom.setAttribute('data-unit',key);if(ms.some(m=>m.draft))dom.classList.add('is-draft');
    hitUnits.push({key,dom,kind,start:ms[0].start,end:ms.at(-1).end,...details});return dom;
  };
  const glyph=(parts,tag='mo',text=null)=>{
    const visible=parts.filter(t=>maps.has(t.id));if(!visible.length)return null;
    const n=math(tag);n.textContent=text??visible.map(t=>(tag==='mn'?units.superscript[t.char]:null)??({'*':'·','-':'−','⁻':'−','⁺':'+'}[t.char]||t.char)).join('');
    if(tag==='mi')n.setAttribute('mathvariant','normal');
    if(tag==='mo'&&/^[()\[\]{}]$/.test(n.textContent))n.setAttribute('symmetric','false');
    if(visible.every(t=>['decimal','separator'].includes(t.role))){n.setAttribute('lspace','0.08em');n.setAttribute('rspace','0.08em');}
    return attach(n,visible);
  };
  const content=(parts,tag)=>{
    const clusters=[];for(const t of parts.filter(t=>maps.has(t.id))){if(/^\p{M}$/u.test(t.char)&&clusters.length)clusters.at(-1).push(t);else clusters.push([t]);}
    return math('mrow',...clusters.map(ts=>glyph(ts,tag)));
  };
  const extent=p=>isNode(p)?ranges.get(p.id):isToken(p)&&maps.has(p.id)?[maps.get(p.id).start,maps.get(p.id).end]:null;
  const hole=(p,owner,position)=>{
    const anchor=v.map.find(m=>p.id?.split(':').includes(m.id));position=anchor?.end??position??v.caret;
    const n=math('mtext');n.textContent='□';n.classList.add('math-hole');
    const key='hole:'+p.id;n.setAttribute('data-unit',key);hitUnits.push({key,dom:n,kind:'hole',start:position,end:position,owner});return n;
  };
  const row=(parts,owner)=>math('mrow',...parts.map((p,i)=>{
    if(isNode(p))return node(p);
    if(p?.hole){const after=parts.slice(i+1).map(extent).find(Boolean),before=parts.slice(0,i).reverse().map(extent).find(Boolean);return hole(p,owner,after?.[0]??before?.[1]);}
    if(['spacing','quantity_separator'].includes(p.role)){const gap=math('mspace');gap.setAttribute('width','0.22em');return attach(gap,[p]);}
    return glyph([p],p.role==='digits'?'mn':['name','unit_name'].includes(p.role)||p.role?.startsWith('index:')?'mi':'mo');
  }));
  const child=(p,owner,position)=>p?.hole?hole(p,owner,position):node(p);
  const syntax=(dom,parts,kind,details)=>attach(dom,parts,kind,details);
  function node(n){const dom=renderNode(n);if(dom)dom.setAttribute('data-block',n.id);return dom;}
  function renderNode(n){
    let parts=n.parts;
    if(extras.has(n.id)){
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
        if(scalar?.kind==='binod'&&scalar.meta.operatorKey!=='^'&&n.meta.expanded){const l=math('mo'),r=math('mo');l.textContent='(';r.textContent=')';return math('mrow',l,value,r,gap,dimension);}
        return math('mrow',value,gap,dimension);
      }
      case 'variable_base':case 'function_name':return content(tokens('name'),'mi');
      case 'periodic':{
        const body=content(tokens('digits'),'mn'),bar=math('mo');bar.textContent='¯';bar.setAttribute('stretchy','true');
        const out=math('mover',body,bar);out.setAttribute('accent','true');
        syntax(out,tokens('open'),'prefix',{body});syntax(out,tokens('close'),'close',{body,outer:out});return out;
      }
      case 'variable':{
        if(children.length!==2)return row(parts,n.id);
        const base=child(children[0],n.id),index=child(children[1],n.id),out=math('msub',base,index);
        syntax(out,children[1].parts.filter(p=>isToken(p)&&p.role==='base_separator'),'join',{before:base,after:index});return out;
      }
      case 'index_list':{
        const visible=parts.filter(p=>!isToken(p)||p.role!=='base_separator');
        const out=row(visible,n.id);
        if(!visible.length)out.append(hole({id:'index:'+n.id},n.id,tokens('base_separator').map(t=>maps.get(t.id)?.end).at(-1)));
        else if(isToken(visible.at(-1))&&visible.at(-1).role==='separator')out.append(hole({id:'index:'+visible.at(-1).id},n.id,maps.get(visible.at(-1).id)?.end));
        return out;
      }
      case 'binod':{
        const op=n.meta.operatorKey,operator=tokens('operator');
        if(children.length===2&&(op==='/'||op==='^')){
          let left=child(children[0],n.id,extent(children[0])?.[0]);const right=child(children[1],n.id,maps.get(operator[0]?.id)?.end);
          if(op==='^'&&(n.meta.derived||children[0]?.meta.derived)&&['binod','unod','quantity'].includes(children[0]?.kind)){const l=math('mo'),r=math('mo');l.textContent='(';r.textContent=')';left=math('mrow',l,left,r);}
          const out=math(op==='/'?'mfrac':'msup',left,right);
          return syntax(out,operator,op==='/'?'fraction':'join',{before:left,after:right});
        }
        if(n.meta.implicit&&children.length===2)return math('mrow',child(children[0],n.id),child(children[1],n.id));
        if(n.meta.derived&&children.length===2){const values=children.map(c=>{const dom=child(c,n.id);if(c.kind==='binod'&&(c.meta.priority||0)<(n.meta.priority||0)){const l=math('mo'),r=math('mo');l.textContent='(';r.textContent=')';return math('mrow',l,dom,r);}return dom;});return math('mrow',values[0],glyph(operator),values[1]);}
        return row(parts,n.id);
      }
      case 'relation':return math('mrow',child(children[0],n.id),glyph(tokens('comparison'),'mo',n.meta.comparison),child(children[1],n.id));
      case 'unod':{
        if(n.meta.position==='prefix'&&tokens('operator')[0]?.char==='√'){
          const body=child(children[0],n.id,maps.get(tokens('operator')[0].id)?.end),out=math('msqrt',body);return syntax(out,tokens('operator'),'prefix',{body});
        }
        return row(parts,n.id);
      }
      case 'function':{
        const name=children.find(p=>p.kind==='function_name'),list=children.find(p=>p.kind==='argument_list');
        const label=name?.parts.filter(isToken).map(t=>t.char).join(''),args=list?.parts.filter(p=>isNode(p)||p?.hole)||[];
        const open=list?.parts.filter(p=>isToken(p)&&p.role==='open')||[],close=list?.parts.filter(p=>isToken(p)&&p.role==='close')||[],sep=list?.parts.filter(p=>isToken(p)&&p.role==='separator')||[];
        if((label==='sqrt'&&args.length===1)||(label==='root'&&args.length===2)){
          const body=child(args[0],list.id,maps.get(open[0]?.id)?.end),degree=label==='root'?child(args[1]||{hole:true,id:'degree:'+n.id},list.id,maps.get(sep[0]?.id)?.end??extent(args[0])?.[1]):null;
          const out=math(degree?'mroot':'msqrt',body,...(degree?[degree]:[]));
          syntax(out,[...name.parts,...open],'prefix',{body});syntax(out,close,'close',{body,outer:out});if(degree)syntax(degree,sep,'join',{before:body,after:degree});return out;
        }
        if(label==='log'&&args.length===2){
          const base=child(args[1],list.id,maps.get(sep[0]?.id)?.end),body=child(args[0],list.id,maps.get(open[0]?.id)?.end);
          const out=math('mrow',math('msub',child(name,n.id),base),...open.map(t=>glyph([t])),body,...close.map(t=>glyph([t])));
          syntax(base,sep,'join',{before:body,after:base});return out;
        }
        return row(parts,n.id);
      }
      default:return row(parts,n.id);
    }
  }
  const result=math('math');result.setAttribute('display','inline');result.setAttribute('displaystyle','true');result.setAttribute('aria-hidden','true');
  if(!v.text&&!field.showEmptyTree){const placeholder=math('mtext');placeholder.textContent='Введите выражение';placeholder.classList.add('placeholder');result.append(placeholder);}
  else result.append(node(root));
  return {dom:result,units:hitUnits};
}
function presentDotchin(field,v){
  const states=new Map(v.states.symbols.map(s=>[s.id,s.state]));
  const memberships=new Map();
  function groups(n,path){if(!isNode(n))return;const scope=n.meta.grouped?[...path,n.id]:path;for(const p of n.parts){if(isNode(p))groups(p,n.kind==="binod"&&["/","÷","^"].includes(n.meta.operator)?[...scope,p.id]:scope);else if(p.char)memberships.set(p.id,scope.join("/"));}}
  groups(v.tree,[]);
  const maps=new Map(v.map.map(t=>[t.id,t])),units=[],zones=[];
  const root=v.tree;
  const represented=new Set([...characters(root)].map(t=>t.id)),extras=new Map();
  const ranges=new Map(),depths=new Map();
  const visit=(n,depth=0)=>{const ms=[...characters(n)].map(t=>maps.get(t.id)).filter(Boolean);ranges.set(n.id,ms.length?[ms[0].start,ms.at(-1).end]:null);depths.set(n.id,depth);for(const p of n.parts)if(isNode(p))visit(p,depth+1);};visit(root);
  for(const t of v.entries.filter(t=>!represented.has(t.id))){
    const m=maps.get(t.id),draft=v.drafts.find(d=>d.root===t.id);
    let owner=ranges.has(draft?.presentationOwner)?draft.presentationOwner:root.id,best=-1;
    if(owner===root.id)for(const [id,r] of ranges)if(r&&r[0]<=m.start&&r[1]>=m.end&&depths.get(id)>best){owner=id;best=depths.get(id);}
    const list=extras.get(owner)||[];list.push(t);extras.set(owner,list);
  }
  const mapped=parts=>parts.flatMap(p=>isNode(p)?[...characters(p)]:isToken(p)?[p]:[]).map(t=>maps.get(t.id)).filter(Boolean);
  const attach=(dom,parts,kind='glyph',details={})=>{
    const ms=mapped(parts);if(!ms.length)return dom;
    const key=kind+':'+ms.map(m=>m.id).join(',');
    dom.setAttribute('data-unit',key);
    if((kind==='glyph'&&dom.localName!=='mspace')||kind==='fraction'){
      dom.setAttribute('data-motion-id',ms.map(m=>m.id).join(','));
      const auto=ms.some(m=>m.origin==='AUTO'),waiting=ms.some(m=>states.get(m.id)==='draft');
      if(auto)dom.setAttribute('data-auto','');
      dom.setAttribute('data-state',waiting?'waiting':auto?'prepared':'complete');
      dom.setAttribute('data-membership',memberships.get(ms[0].id)||'');
    }
if(ms.some(m=>m.draft))dom.classList.add('is-draft');
    units.push({key,dom,kind,start:ms[0].start,end:ms.at(-1).end,...details});return dom;
  };
  const glyph=(parts,tag='mo',text=null)=>{
    const visible=parts.filter(t=>maps.has(t.id));if(!visible.length)return null;
    const n=math(tag);n.textContent=text??visible.map(t=>(tag==='mn'?({'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9'})[t.char]:null)??({'*':'·','-':'−','⁻':'−','⁺':'+'}[t.char]||t.char)).join('');
    if(tag==='mi')n.setAttribute('mathvariant','normal');
    if(tag==='mo'&&/^[()\[\]{}]$/.test(n.textContent)){
      n.setAttribute('symmetric','false');
      n.classList.add('fence-glyph');
      n.setAttribute('lspace','0em');n.setAttribute('rspace','0em');
    }
    if(visible.every(t=>['decimal','separator'].includes(t.role))){n.setAttribute('lspace','0.08em');n.setAttribute('rspace','0.08em');}
    return attach(n,visible);
  };
  const content=(parts,tag)=>{
    const clusters=[];for(const t of parts.filter(t=>maps.has(t.id))){if(/^\p{M}$/u.test(t.char)&&clusters.length)clusters.at(-1).push(t);else clusters.push([t]);}
    return math('mrow',...clusters.map(ts=>glyph(ts,tag)));
  };
  const extent=p=>isNode(p)?ranges.get(p.id):isToken(p)&&maps.has(p.id)?[maps.get(p.id).start,maps.get(p.id).end]:null;
  const hole=(p,owner,position)=>{
    const anchor=v.map.find(m=>p.id?.split(':').includes(m.id));position=anchor?.end??position??v.caret;
    const n=math('mtext');n.textContent='□';n.classList.add('math-hole');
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
      opening.setAttribute('fence','true');
      opening.removeAttribute('data-motion-id');
    }
    const result=math('mrow',head,opening,body,close&&separator?glyph([close]):null);
    return result;
  };

  function node(n){const dom=renderNode(n);if(dom)dom.setAttribute('data-block',n.id);return dom;}
  function renderNode(n){
    let parts=n.parts;
    if(extras.has(n.id)){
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
        if(scalar?.kind==='binod'&&scalar.meta.operatorKey!=='^'&&n.meta.expanded){const l=math('mo'),r=math('mo');l.textContent='(';r.textContent=')';return math('mrow',l,value,r,gap,dimension);}
        return math('mrow',value,gap,dimension);
      }
      case 'variable_base':case 'function_name':return content(tokens('name'),'mi');
      case 'periodic':{
        const body=content(tokens('digits'),'mn'),bar=math('mo');bar.textContent='¯';bar.setAttribute('stretchy','true');
        const out=math('mover',body,bar);out.setAttribute('accent','true');
        syntax(out,tokens('open'),'prefix',{body});syntax(out,tokens('close'),'close',{body,outer:out});return out;
      }
      case 'variable':{
        if(children.length!==2)return row(parts,n.id);
        const base=child(children[0],n.id),index=child(children[1],n.id),out=math('msub',base,index);
        syntax(out,children[1].parts.filter(p=>isToken(p)&&p.role==='base_separator'),'join',{before:base,after:index});return out;
      }
      case 'index_list':{
        const visible=parts.filter(p=>!isToken(p)||p.role!=='base_separator');
        const out=row(visible,n.id);
        if(!visible.length)out.append(hole({id:'index:'+n.id},n.id,tokens('base_separator').map(t=>maps.get(t.id)?.end).at(-1)));
        else if(isToken(visible.at(-1))&&visible.at(-1).role==='separator')out.append(hole({id:'index:'+visible.at(-1).id},n.id,maps.get(visible.at(-1).id)?.end));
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
        if(children.length===2&&(['/','÷'].includes(op)||op==='^')){
          let left=child(children[0],n.id,extent(children[0])?.[0]);const right=child(children[1],n.id,maps.get(operator[0]?.id)?.end);
          if(op==='^'&&(n.meta.derived||children[0]?.meta.derived)&&['binod','unod','quantity'].includes(children[0]?.kind)){const l=math('mo'),r=math('mo');l.textContent='(';r.textContent=')';left=math('mrow',l,left,r);}
          const slots=op==='^'?[[children[1],right]]:[[children[0],left],[children[1],right]];
          for(const [group,slot] of slots){
            if(!group?.meta?.grouped||!group.meta.closed)continue;
            for(const t of group.parts.filter(t=>t.role==='open'||t.role==='close')){
              const u=units.find(u=>u.key==='glyph:'+t.id);
              if(u){u.dom.classList.add('zone-fence');u.zoneSlot=slot;u.zoneEdge=t.role;}
            }
          }
          const wrapped=children[0], call=wrapped.kind==='function'?wrapped:
            wrapped.meta.grouped && wrapped.parts.filter(isNode).length===1?wrapped.parts.find(isNode):null;
          const addZones = (outer,main=left) => {
            const outerRange=v.ranges.get(n.id);
            for(const [group,slot] of slots){
              const slotRange=v.ranges.get(group.id);
              if(!slotRange?.ids.length || !outerRange?.ids.length)continue;
              const close=group.meta.grouped&&group.parts.findLast(t=>t.role==='close');
              zones.push({slot,outer,main,end:maps.get(close?.id)?.start??slotRange.end,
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
        if(n.meta.derived&&children.length===2&&operator.length){const values=children.map(c=>{const dom=child(c,n.id);if(c.kind==='binod'&&(c.meta.priority||0)<(n.meta.priority||0)){const l=math('mo'),r=math('mo');l.textContent='(';r.textContent=')';return math('mrow',l,dom,r);}return dom;});return math('mrow',values[0],glyph(operator),values[1]);}
        return row(parts,n.id);
      }
      case 'relation':return math('mrow',child(children[0],n.id),glyph(tokens('comparison'),'mo',n.meta.comparison),child(children[1],n.id));
      case 'domain':{
        const out=n.meta.mode==='named'?glyph(tokens('name'),'mi',n.meta.set):row(parts,n.id);
        out.setAttribute('data-domain-mode',n.meta.mode);
        return out;
      }
      case 'unod':{
        if(n.meta.position==='prefix'&&tokens('operator')[0]?.char==='√'){
          const body=child(children[0],n.id,maps.get(tokens('operator')[0].id)?.end),out=math('msqrt',body);return syntax(out,tokens('operator'),'prefix',{body});
        }
        return row(parts,n.id);
      }
      case 'function':{
        const name=children.find(p=>p.kind==='function_name'),list=children.find(p=>p.kind==='argument_list');
        const label=name?.parts.filter(isToken).map(t=>t.char).join(''),args=list?.parts.filter(p=>isNode(p)||p?.hole)||[];
        const open=list?.parts.filter(p=>isToken(p)&&p.role==='open')||[],close=list?.parts.filter(p=>isToken(p)&&p.role==='close')||[],sep=list?.parts.filter(p=>isToken(p)&&p.role==='separator')||[];
        if((label==='sqrt'&&args.length===1)||(label==='root'&&args.length===2)){
          const body=child(args[0],list.id,maps.get(open[0]?.id)?.end),degree=label==='root'?child(args[1]||{hole:true,id:'degree:'+n.id},list.id,maps.get(sep[0]?.id)?.end??extent(args[0])?.[1]):null;
          const out=math(degree?'mroot':'msqrt',body,...(degree?[degree]:[]));
          syntax(out,[...name.parts,...open],'prefix',{body});syntax(out,close,'close',{body,outer:out});if(degree)syntax(degree,sep,'join',{before:body,after:degree});return out;
        }
        if(label==='log'&&list&&args.length)
          return logarithm(child(name,n.id),list);
        return row(parts,n.id);
      }
      default:return row(parts,n.id);
    }
  }
  const result=math('math');result.setAttribute('display','inline');result.setAttribute('displaystyle','true');result.setAttribute('aria-hidden','true');
  if(!v.text&&!field.showEmptyTree){const placeholder=math('mtext');placeholder.textContent='Введите выражение';placeholder.classList.add('placeholder');result.append(placeholder);}
  else result.append(node(root));
  return {dom:result,units,zones};
}
function presentation(field,v) {
  return v.states?presentDotchin(field,v):presentMatchin(field,v);
}

// Степень корня поднимается ровно настолько, чтобы её нижний край (у дроби — вместе со знаменателем)
// не задевал «хвост» знака корня. Родная раскладка поднимает по базовой линии индекса, и у высокого индекса
// знаменатель оказывается на самом знаке. Внутренние корни обрабатываются раньше внешних.
function refreshMeasurementProjection(field,v){
  // v48.4: контейнер численного представления в СИ в нижней панели исключён.
  if(field.measurementProjection){field.measurementProjection.remove();field.measurementProjection=null;}
  return;
  if(!field.measurementProjection){const p=el('div','measurement-projection');p.setAttribute('aria-label','Численное представление в СИ');p.hidden=true;field.restrictionsPanel?.append(p);field.measurementProjection=p;}
  const surface=field.measurementProjection,rows=field.physicsResult?.occurrences||field.physicsSession?.inspect(v.expressionTree,field.editor.registry.measurements)||[];
  if(!v.complete||rows.some(row=>row.kind==='existing-unit'&&row.ordinary)){
    surface.hidden=true;surface.replaceChildren();return;
  }
  const hasQuantity=[...nodes.walk(v.tree)].some(n=>n.kind==='quantity'),hasConstant=rows.some(r=>r.selection?.coefficient_value&&!r.ordinary);
  if(!hasQuantity&&!hasConstant){surface.hidden=true;surface.replaceChildren();return;}
  try{
    const result=expansion.expand(v.tree,{representation:'blocks',measurements:field.editor.registry.measurements,physicsSession:field.physicsSession,rows,exactOnly:false}),tree=result.tree,entries=[...characters(tree)];let at=0;
    const map=entries.map(t=>{const start=at;at+=t.char.length;return {...t,start,end:at};});
    const projected=presentation(field,{...v,tree,entries,map,text:nodes.nodeText(tree),drafts:[],complete:true});
    const formula=el('div','numeric-projection-formula');if(!result.exact)formula.append(el('span','measurement-projection-label','≈ '));formula.append(projected.dom);
    surface.replaceChildren(formula);
    const values=result.expansions.filter(r=>['usage','constant'].includes(r.kind));
    if(values.length){
      const note=el('div','constant-provenance');note.textContent=[...new Set(values.map(r=>r.source?.edition).filter(Boolean))].join('; ');
      const uncertain=values.filter(r=>!r.exact);if(uncertain.length)note.textContent+='; приближённые значения, стандартная неопределённость: '+uncertain.map(r=>r.standard_uncertainty?r.standard_uncertainty.mantissa+'·10^'+r.standard_uncertainty.exponent:r.id).join('; ');
      surface.append(note);
    }
    surface.hidden=false;delete surface.dataset.error;
  }catch(error){surface.hidden=false;surface.dataset.error='true';surface.replaceChildren(el('span','constant-provenance','Раскрытие недоступно: '+error.message));}
}

// One semantic panel on the existing field; settings live in the bottom dock.
// Context is an action on one field; explicit symbol choices take precedence.
const inputContext=(()=>{
  const store=physics.store,status=el('span','input-context-status');
  status.setAttribute('role','status');restrictionsDock.append(status);
  const refresh=()=>{
    status.textContent=store.status==='loading'?'Загрузка справочников…':store.status==='stale'?'Каталоги GitHub недоступны. Используется загруженная версия.':store.status==='error'?'Справочники недоступны':'';
    status.hidden=!status.textContent;status.title=store.error||'';syncRestrictionsDock();
  };
  const apply=(session,domain='')=>session.setContext({domains:physics.contextDomains(domain)});
  const setDomain=(field,value,{reset=false}={})=>{
    field.physicsSession.resetSelections({includeExplicit:reset});apply(field.physicsSession,value||'');
    field.invalidateProofs();
    if(field.transformationHistory)field.transformationHistory.needsRealign=true;
    field.refreshPhysicsUI?.();refreshMeasurementProjection(field,field.editor.view());field.processTransformation?.({type:'CHECK_HISTORY'});field.refreshTransformationUI?.();field.schedule();syncRestrictionsDock();
  };
  const install=(field,title)=>{
    const panel=el('div','context-popover'),caption=el('div','context-label','Раздел предмета'),list=el('div','context-options');
    panel.hidden=true;panel.id='context-'+field.id;panel.setAttribute('role','group');panel.setAttribute('aria-label','Раздел предмета для '+field.id);list.setAttribute('role','menu');title.setAttribute('aria-controls',panel.id);title.setAttribute('aria-expanded','false');title.setAttribute('aria-haspopup','menu');
    const autoLabel=el('label','auto-odz-control'),autoCheck=el('input'),autoText=el('span',null,'АвтоОДЗ · принимать новые конструктивные ограничения');
    autoCheck.type='checkbox';autoCheck.checked=field.autoODZ!==false;
    autoCheck.setAttribute('aria-label','АвтоОДЗ для каретки '+field.id);
    autoLabel.append(autoCheck,autoText);
    const legacy=el('button','context-legacy-field','Новое поле с вводом Matchin v48.4');
    legacy.type='button';
    legacy.addEventListener('click',()=>{hide();createField(field.x+28,field.y+70,false,{legacy:true}).focus();});
    panel.append(caption,list,autoLabel,legacy);field.restrictionsPanel.append(panel);
    field.autoODZControl=autoCheck;
    autoCheck.addEventListener('change',()=>{
      field.autoODZ=autoCheck.checked;field.invalidateProofs();
      // A switch changes future proof policy, not past accepted snapshots.
      field.processTransformation?.({type:'CHECK_HISTORY'});
      field.refreshComponentRestrictions?.(field.editor.view());
      field.refreshTransformationUI?.();field.schedule();syncRestrictionsDock();
    });
    // Наведение открывает меню без захвата фокуса; нажатие закрепляет его.
    let pinned=false,hoverTitle=false,openTimer=0,closeTimer=0;
    const syncLinked=()=>field.root.classList.toggle('linked',hoverTitle||!panel.hidden);
    const place=()=>{
      const dock=restrictionsDock.getBoundingClientRect(),t=title.getBoundingClientRect(),w=panel.offsetWidth||340;
      panel.style.left=Math.max(12,Math.min(t.left-dock.left,dock.width-w-12))+'px';
    };
    const hide=()=>{clearTimeout(openTimer);clearTimeout(closeTimer);pinned=false;panel.hidden=true;title.setAttribute('aria-expanded','false');syncLinked();syncRestrictionsDock();};
    // Only pure algebra and the ~10 root physics sections from domains.json.
    // Nested and mathematics paths stay out of the UI; the root filter already
    // drives symbol→quantity ranking.
    const fill=()=>{
      autoCheck.checked=field.autoODZ!==false;
      list.replaceChildren();
      const records=store.catalogue?.domainRecords||[];
      const roots=records.filter(d=>!d.path.includes('mathematics')&&(d.parent==null||d.id==='general'));
      const current=field.physicsSession?.context?.domains?.[0]||'',active=roots.some(r=>r.id===current)?current:'';
      const add=(label,value)=>{
        const option=el('button','context-option',label);option.type='button';option.dataset.domain=value;option.setAttribute('role','menuitemradio');option.setAttribute('aria-checked',String(value===active));
        option.addEventListener('click',()=>{setDomain(field,value);hide();title.focus({preventScroll:true});});list.append(option);
      };
      add('Чистая алгебра','');
      for(const row of roots)add(row.name?.[1]||row.name?.[0]||row.id,row.id);
    };
    const open=({pin=false}={})=>{
      clearTimeout(closeTimer);
      if(panel.hidden){for(const f of fields)if(f!==field)f.closeContext?.();fill();panel.hidden=false;title.setAttribute('aria-expanded','true');place();}
      if(pin){pinned=true;activate(field);}
      syncLinked();syncRestrictionsDock();
    };
    const scheduleClose=()=>{clearTimeout(openTimer);if(pinned)return;clearTimeout(closeTimer);closeTimer=setTimeout(()=>{if(!pinned&&!hoverTitle)hide();},260);};
    title.addEventListener('click',()=>{
      if(!panel.hidden&&pinned){hide();return;}
      open({pin:true});(list.querySelector('[aria-checked=true]')||list.firstElementChild)?.focus({preventScroll:true});
    });
    title.addEventListener('pointerenter',e=>{
      hoverTitle=true;syncLinked();clearTimeout(closeTimer);
      if(e.pointerType==='mouse'&&panel.hidden){clearTimeout(openTimer);openTimer=setTimeout(()=>{if(hoverTitle)open();},160);}
    });
    title.addEventListener('pointerleave',()=>{hoverTitle=false;clearTimeout(openTimer);syncLinked();scheduleClose();});
    title.addEventListener('focus',()=>{hoverTitle=true;syncLinked();});title.addEventListener('blur',()=>{hoverTitle=false;syncLinked();});
    panel.addEventListener('pointerenter',()=>clearTimeout(closeTimer));panel.addEventListener('pointerleave',scheduleClose);
    panel.addEventListener('pointerdown',e=>e.stopPropagation());
    panel.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(e.key==='Escape'){hide();title.focus({preventScroll:true});return;}
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        const items=[...list.querySelectorAll('.context-option')],at=items.indexOf(document.activeElement);if(!items.length)return;e.preventDefault();
        items[(at+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus({preventScroll:true});
      }
    });
    field.closeContext=hide;
  };
  // Capture: секции гасят pointerdown, и обычный обработчик документа клик внутри другой секции не видел.
  document.addEventListener('pointerdown',event=>{for(const field of fields)if(!field.restrictionsPanel?.contains(event.target))field.closeContext?.();},true);
  store.subscribe(refresh);refresh();return {apply,setDomain,install};
})();
const domainDisplay=(()=>{
  const toggle=el('button','domain-toggle');
  toggle.type='button';toggle.setAttribute('aria-label','Показать компоненты списком');toggle.title='Показать компоненты списком';toggle.setAttribute('aria-pressed','false');toggle.setAttribute('aria-controls','component-sections');
  restrictionSections.id='component-sections';restrictionsDock.dataset.domainView='row';
  toggle.innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h2m3 0h9M3 10h2m3 0h9M3 15h2m3 0h9" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
  restrictionsDock.append(toggle);
  const symbol=component=>component.symbol||component.label.split(' (')[0];
  const find=(components,item)=>components?.find(c=>c.label===item.dataset.componentLabel)||components?.find(c=>symbol(c)===item.dataset.physicsSymbol);
  const bound=value=>value===null?null:value.d==='1'?value.n:value.n+'/'+value.d;
  const siUnit=component=>{
    const record=component.quantityConstraints?.find(c=>c.coefficient_value&&Array.isArray(c.dimension));if(!record)return '';
    const numerator=[],denominator=[],catalogue=physics.store.catalogue;
    for(let i=0;i<record.dimension.length;i++){
      const power=physics.arithmetic.rat(record.dimension[i]);if(!power.n)continue;
      const unit=catalogue?.units.find(u=>u.factor===1&&!u.offset&&u.dimension_vector.every((v,j)=>String(v)===String(i===j?1:0)));
      if(!unit)return ' СИ';
      const numeratorPower=power.n<0n?-power.n:power.n,exponent=numeratorPower===power.d?'':'^'+String(numeratorPower)+(power.d===1n?'':'/'+String(power.d));
      (power.n<0n?denominator:numerator).push(unit.symbols[0]+exponent);
    }
    return numerator.length||denominator.length?' '+(numerator.join('·')||'1')+(denominator.length?'/'+(denominator.length>1?'('+denominator.join('·')+')':denominator[0]):''):'';
  };
  const intervalText=component=>{
    if(component.domain==='∅'||!component.intervals?.length)return '∅';
    const text=component.intervals.map(part=>part.lo&&part.hi&&part.lc&&part.hc&&bound(part.lo)===bound(part.hi)?'{'+bound(part.lo)+'}':(part.lc&&part.lo?'[':'(')+(bound(part.lo)??'−∞')+'; '+(bound(part.hi)??'+∞')+(part.hc&&part.hi?']':')')).join(' ∪ ');
    return text;
  };
  const notation=component=>component?symbol(component)+' ∈ '+intervalText(component):'…';
  const refresh=()=>{
    const list=restrictionsDock.dataset.domainView==='list';
    for(const field of fields){
      if(field.removed||field.softDeleted)continue;
      const current=field.componentRestrictions,initial=field.initialComponentRestrictions;
      for(const item of field.physicsRows?.children||[]){
        if(!item.domainView){const box=el('div','component-domain'),now=el('div','domain-current'),before=el('del','domain-initial');box.append(now,before);item.append(box);item.domainView={box,now,before};}
        const component=find(current?.components,item),original=find(initial?.components,item),view=item.domainView;
        view.box.hidden=!list;item.children[0].hidden=list;item.children[1].hidden=list;
        const text=notation(component);if(view.now.textContent!==text)view.now.textContent=text;
        view.now.title='Текущая ОДЗ '+item.dataset.physicsSymbol+(current?.pending?' · ввод не завершён':'');view.now.setAttribute('aria-label',view.now.title+': '+text);
        const valueRecord=component?.quantityConstraints?.find(c=>c.coefficient_value);
        if(valueRecord)view.now.title+=(siUnit(component)?' · единица:'+siUnit(component):'')+' · '+(valueRecord.coefficient_value.exact?'точное значение СИ':'интервал по зарегистрированной стандартной неопределённости u')+' · '+(valueRecord.coefficient_value.source?.edition||'');
        const old=original?notation(original):'';
        view.before.hidden=!original||old===text;
        if(original){if(view.before.textContent!==old)view.before.textContent=old;view.before.title='Исходная ОДЗ первой записи';view.before.setAttribute('aria-label','Исходная ОДЗ '+item.dataset.physicsSymbol+': '+old);}
      }
      field.restrictionsPanel?.classList.toggle('impossible',!!current?.impossible);
    }
  };
  toggle.addEventListener('pointerdown',e=>e.preventDefault());toggle.addEventListener('click',()=>{
    const list=restrictionsDock.dataset.domainView!=='list';restrictionsDock.dataset.domainView=list?'list':'row';toggle.setAttribute('aria-pressed',String(list));
    const label=list?'Показать компоненты в строку':'Показать компоненты списком';toggle.setAttribute('aria-label',label);toggle.title=label;refresh();syncRestrictionsDock();
  });
  restrictionsDock.refreshDomains=refresh;return {refresh,toggle};
})();
function installPhysics(field){
  const session=field.editor.registry.semanticProviders?.fis_data?.createSession()||physics.createSession();inputContext.apply(session);
  const panel=el('div','physics-panel'),rows=el('div','physics-rows');panel.setAttribute('aria-label','Обозначения '+field.id);panel.append(rows);field.physicsSession=session;field.physicsPanel=panel;field.physicsRows=rows;
  const name=record=>Array.isArray(record.name)?record.name[1]||record.name[0]:record.name||'';
  const read=v=>{
    const checked=field.proofPresentation;
    if(checked?.tree===v.expressionTree&&checked.text===v.text)return checked.semantic;
    const scope=transformationRecords.latest(field.transformationHistory)?.proof.semanticSnapshot;
    return {occurrences:physicsHistory.inspect(v.expressionTree,{session,scope,registry:field.editor.registry}),
      criterion:{ok:false,status:'not-run'},quantityChoices:{decisions:[],assumptions:[],status:'pending'}};
  };
  let stamp=null;
  const choose=(nodeId,key)=>{
    field.act({type:'FOCUS',position:field.head,exit:true});
    const v=field.editor.view(),row=session.inspect(v.expressionTree,field.editor.registry.measurements).find(r=>r.id===nodeId);if(!row||row.kind==='existing-unit')return;
    const matches=session.inspect(v.expressionTree,field.editor.registry.measurements).filter(r=>r.kind===row.kind&&r.symbol===row.symbol);
    for(const target of matches)session.select(v.expressionTree,target.id,key,field.editor.registry.measurements);
    field.invalidateProofs();stamp=null;field.refreshPhysicsUI(v);activate(field);field.processTransformation?.({type:'CHECK_HISTORY'});field.refreshTransformationUI?.();field.schedule();
  };
  field.positionPhysicsChoices=()=>{};
  field.refreshPhysicsUI=(v=field.editor.view())=>{
    const result=read(v);field.physicsResult=result;
    const occurrences=v.text?(result.occurrences||physicsHistory.inspect(v.expressionTree,{session,registry:field.editor.registry})):[];
    const symbols=new Map(),history=field.transformationHistory,live=new Set(occurrences.map(row=>row.symbol));
    const remember=row=>{if(row.kind==='existing-unit'||row.kind==='compound'&&!row.candidates.some(c=>c.kind==='quantity'))return;if(!symbols.has(row.symbol))symbols.set(row.symbol,{...row,historical:!live.has(row.symbol)});};
    for(const row of history?.initialPhysics?.rows||[])remember(row);
    for(const row of occurrences){remember(row);if(symbols.has(row.symbol))symbols.set(row.symbol,row);}
    // A cancelled denominator can remove its symbol from the live AST. Its
    // original component and accumulated domain still belong to this section.
    for(const component of history?field.componentRestrictions?.components||[]:[]){const symbol=component.symbol||component.label.split(' (')[0];if(!symbols.has(symbol))symbols.set(symbol,{id:component.id,kind:'historical-variable',symbol,candidates:[],ordinary:true,historical:true});}
    const visible=[...symbols.values()],next=JSON.stringify(visible.map(row=>[row.id,row.selection?.key,row.ordinary,row.resolution,row.assumed,!!row.historical,row.candidates.filter(c=>c.kind==='quantity').map(c=>c.key)]));
    if(stamp!==next){
      const focusSymbol=document.activeElement?.dataset.physicsSymbol;stamp=next;rows.replaceChildren();
      for(const row of visible){
        const item=el('div','physics-row'),caption=el('span','physics-symbol',row.symbol),select=el('select','meaning-select');item.dataset.physicsSymbol=row.symbol;item.dataset.historical=String(!!row.historical);item.dataset.componentLabel=row.symbol+(row.selection?' ('+name(row.selection)+')':'');select.dataset.physicsNode=row.id;select.dataset.physicsSymbol=row.symbol;select.setAttribute('aria-label','Величина '+row.symbol+' в '+field.id);
        const ordinary=el('option','',row.kind==='compound'?'Произведение':'Переменная');ordinary.value='ordinary';select.append(ordinary);
        for(const record of row.candidates.filter(c=>c.kind==='quantity')){const option=el('option','',name(record));option.value=record.key;select.append(option);}
        select.value=row.selection?.kind==='quantity'?row.selection.key:'ordinary';select.title=row.symbol+' — '+(row.selection?.kind==='quantity'?name(row.selection):'переменная');select.dataset.assumed=String(!!row.assumed);
        const control=el('label','meaning-control'),role=el('span','meaning-role',select.selectedOptions[0]?.textContent||'Переменная');role.setAttribute('aria-hidden','true');control.append(role,select);select.addEventListener('change',()=>choose(row.id,select.value));select.addEventListener('pointerdown',e=>e.stopPropagation());select.addEventListener('keydown',e=>e.stopPropagation());if(row.historical){const remembered=el('span','meaning-control',row.selection?name(row.selection):'Переменная');remembered.title='Компонент сохранён из истории';item.append(caption,remembered);}else item.append(caption,control);rows.append(item);
      }
      if(focusSymbol)[...rows.querySelectorAll('select')].find(n=>n.dataset.physicsSymbol===focusSymbol)?.focus({preventScroll:true});
    }
    panel.hidden=!visible.length;panel.dataset.result=!v.complete||result.criterion.status==='not-run'?'pending':result.criterion.ok?'compatible':'unknown';refreshMeasurementProjection(field,v);syncRestrictionsDock();
  };
  panel.addEventListener('pointerdown',event=>{event.stopPropagation();activate(field);});panel.addEventListener('keydown',event=>event.stopPropagation());
  field.physics={choose,setDomain:(domain,options)=>inputContext.setDomain(field,domain,options),inspect(){return read(field.editor.view());}};
}

function settleRoots(formula){
  const math=formula.querySelector('math');if(!math)return;
  const roots=[...math.querySelectorAll('mroot')];if(!roots.length)return;
  const fs=parseFloat(getComputedStyle(formula).fontSize)||34;
  for(const r of roots)r.style.removeProperty('--lift');
  for(const r of roots.reverse()){
    const body=r.firstElementChild,index=r.lastElementChild;if(!body||!index||body===index)continue;
    const b=body.getBoundingClientRect(),i=index.getBoundingClientRect();if(!b.height||!i.height)continue;
    const top=b.top-.08*fs,allowed=b.bottom-(.5*(b.bottom-top)+.1*fs),lift=Math.max(0,i.bottom-allowed);
    if(lift>.5)r.style.setProperty('--lift',lift.toFixed(1)+'px');
  }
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
  if(u.zoneSlot){
    const inner=rect(u.zoneSlot),outer=rect(u.zoneOuter||u.zoneSlot),open=u.zoneEdge==='open';
    const inside={...point(open?inner.left:inner.right,inner),el:u.zoneSlot};
    const outside={...point(open?outer.left:outer.right,box(outer.left,(outer.top+outer.bottom)/2-10,outer.width,20)),el:u.zoneOuter||u.zoneSlot};
    return {rect:box(inside.x,inside.y,0,inside.height),left:open?outside:inside,right:open?inside:outside};
  }
  const r=rect(u.dom);if(!r.width&&!r.height)return null;
  const at=(x,box,el)=>({...point(x,box),el});
  if(u.kind==='fraction'||u.kind==='join'){
    const a=rect(u.before),b=rect(u.after),h=Math.max(4,Math.min(a.height,b.height)*.14);
    const paint=u.kind==='fraction'?box(r.left,(a.bottom+b.top)/2-h/2,r.width,h):box(Math.min(a.right,b.left)-2,b.top,5,Math.max(8,b.height));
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
function measure(field){
  if(field.layout)return field.layout;
  const base=rect(field.content),units=[],all=[];
  for(const u of field.units){
    const g=unitGeometry(u);if(!g)continue;
    const stop=(s,edge,position)=>({position,x:s.x-base.left,y:s.y-base.top,height:s.height,key:u.key,edge,kind:u.kind,ustart:u.start,uend:u.end,depth:depthOf(field,s.el),el:s.el});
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
  return field.layout={units,places,byPosition};
}
const centre=p=>p.y+p.height/2;
const closest=(list,x,y)=>{let best=null,score=Infinity;for(const p of list){const s=Math.hypot(p.x-x,centre(p)-y);if(s<score){best=p;score=s;}}return best;};
function resolvePlace(field,position=field.head){
  const L=measure(field),list=L.byPosition.get(position);
  if(!list){let best=null;for(const p of L.places)if(!best||Math.abs(p.position-position)<Math.abs(best.position-position))best=p;return best;}
  if(list.length===1)return list[0];
  const pin=field.pin;
  if(pin?.position===position){
    // Только что введённый символ: каретка остаётся у его правого края.
    if(pin.hug){const found=list.filter(p=>p.members.some(m=>m.edge==='right'&&m.ustart<=pin.hug.start&&m.uend===pin.hug.end));
      if(found.length)return found.sort((a,b)=>Math.min(...a.members.map(m=>m.uend-m.ustart))-Math.min(...b.members.map(m=>m.uend-m.ustart)))[0];}
    if(pin.keys){const found=list.find(p=>p.members.some(m=>pin.keys.has(m.key+'|'+m.edge)));if(found)return found;}
  }
  // Иначе — место, ближайшее к тому, где каретка только что была.
  return field.lastPoint?closest(list,field.lastPoint.x,field.lastPoint.y):list.find(p=>p.hole)||list[0];
}
function caretPoint(field,position=field.head){
  const place=resolvePlace(field,position),base=rect(field.content);
  return {x:base.left+place.x,y:base.top+place.y,height:Math.max(14,place.height),place};
}
function alternateZonePoint(field,view,primary){
  const spatial=view.spatial;
  if(spatial && !['numerator','denominator','exponent'].includes(spatial.role))return null;
  const candidates=field.zones.filter(zone=>
    spatial ? zone.role===spatial.role && zone.end===view.caret && spatial.end===view.caret :
      zone.end===view.caret || zone.outerEnd===view.caret);
  if(!candidates.length)return null;
  let best=null, nearest=Infinity;
  for(const zone of candidates){
    const inner=rect(zone.slot),outer=rect(zone.outer),main=rect(zone.main);
    const inside=point(inner.right,inner);
    const height=clamp(parseFloat(getComputedStyle(field.formula).fontSize)*.82,16,56);
    const axis=zone.fraction
      ? (rect(zone.outer.firstElementChild).bottom+rect(zone.outer.lastElementChild).top)/2
      : main.top+main.height/2;
    const outside={x:outer.right+3,y:axis-height/2,height};
    const distance=p=>Math.hypot(p.x-primary.x,p.y+p.height/2-primary.y-primary.height/2);
    const d=Math.min(distance(inside),distance(outside));
    if(d>=nearest)continue;
    nearest=d;
    best=spatial || distance(inside)<=distance(outside)?outside:inside;
  }
  return best&&Math.abs(best.y+best.height/2-primary.y-primary.height/2)>6?best:null;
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
function activate(field){
  if(active&&active!==field){active.root.classList.remove('active');active.setHistoryVisible?.(false);active.paint();}
  active=field;field.root.classList.add('active');field.root.style.zIndex=String(++layer);field.setHistoryVisible?.(true);
}
// Classify existing blocks, independently of the displayed equals separators.
function historyHasRelation(tree,equationOnly=false){
  if(!tree?.kind)return false;
  if(tree.kind==='relation'&&(!equationOnly||(tree.operator||tree.meta?.comparison)==='='))return true;
  return (tree.children||tree.parts||[]).some(child=>historyHasRelation(child,equationOnly));
}
function installTransformationHistory(field){
  const {root,editor}=field,button=el('button','history-start'),panel=el('section','history-panel'),rows=el('div','history-rows'),toggle=el('button','history-toggle'),confirm=el('button','history-toggle history-confirm'),status=el('span','sr-only');
  button.type='button';button.hidden=true;button.setAttribute('aria-label','Начать историю преобразований');button.setAttribute('aria-pressed','false');panel.hidden=true;panel.setAttribute('aria-label','История преобразований');panel.tabIndex=0;panel.id='history-panel-'+field.id;toggle.type='button';toggle.hidden=true;toggle.setAttribute('aria-controls',panel.id);toggle.innerHTML='<svg viewBox="0 0 12 8" aria-hidden="true"><path d="m2 6 4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';status.setAttribute('role','status');status.setAttribute('aria-live','polite');panel.append(rows);root.append(button,panel,toggle,status);
  confirm.type='button';confirm.hidden=true;confirm.setAttribute('aria-label','Подтвердить преобразование и сохранить новый образец дерева');confirm.title='Подтвердить деревья: размерности, ОДЗ и числовые коэффициенты проверены';confirm.innerHTML='<svg viewBox="0 0 12 8" aria-hidden="true"><path d="m2 4 2.5 2.5L10 1" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';root.append(confirm);
  field.historyStart=button;field.historyPanel=panel;field.historyRows=rows;field.historyToggle=toggle;field.historyConfirm=confirm;field.historyVisible=false;field.transformationHistory=null;
  if(field.task){
    field.taskArchive=el('div','task-archive');field.taskGoal=el('div','task-goal');
    panel.prepend(field.taskArchive);panel.append(field.taskGoal);
  }
  const pending=reason=>({accepted:false,fullyVerified:false,conditional:false,method:null,target:field.transformationHistory?.target||null,factors:['trees','solutionRanges','dimensionalClasses','numericIntegrity'].map(id=>({id,implemented:true,ok:false,status:'not-run',reason}))});
  const settled=v=>!!(v.text&&v.complete&&!v.rejection&&!v.pending&&!v.rollback&&!v.drafts.length);
  let observed=null,decision=null,starting=null;
  const observe=v=>({tree:v.expressionTree,text:v.text,ready:settled(v),rejection:v.rejection,rollback:!!v.rollback});
  const sameView=(input,v)=>input&&input.tree===v.expressionTree&&input.text===v.text&&input.ready===settled(v)&&
    input.rejection===v.rejection&&input.rollback===!!v.rollback;
  const isCurrent=input=>!field.removed&&!field.softDeleted&&input===observed&&sameView(input,editor.view());
  const setDecision=(result,inProgress=false)=>{
    decision=result;
    field.proofPending=inProgress;
    if(field.transformationHistory)field.transformationHistory.lastResult=result;
  };
  const confirmable=(session,v)=>!!session&&!session.pendingDeletion&&!field.removed&&!field.softDeleted&&!field.composing&&!field.operationComposing&&!field.taskCompleted&&
    !field.proofPending&&settled(v)&&sameView(observed,v)&&equivalence.canConfirmTrees(decision);
  field.invalidateProofs=()=>{
    proofQueue.cancel(field);
    starting=observed=null;
    field.proofPresentation=null;
    setDecision(null);
  };
  const profile=editor.registry===dotchinRegistry?'fields':editor.registry===measurementRegistry?'legacy':{
    version:editor.registry.version,measurements:editor.registry.measurements,
    blocks:Object.fromEntries(Object.entries(editor.registry.blocks).map(([kind,block])=>[kind,{domainRules:block.domainRules}]))
  };
  const liveHistory=session=>!field.removed&&!field.softDeleted&&field.transformationHistory===session&&!session?.pendingDeletion;
  const requestProof=(mode,candidate,complete,historyForJob,keep=()=>true)=>proofQueue.request(field,()=>{
    const session=historyForJob();
    if(session===undefined||!keep()||!liveHistory(session))return null;
    const previous=transformationRecords.latest(session);
    return {
      mode,profile,candidate,complete,reference:session?.entries[0].snapshot.expressionTree||candidate,
      selections:field.physicsSession.selectionState(),realign:session?.needsRealign,
      options:{target:session?.target,initialDomain:session?.initialDomain,initialPhysics:session?.initialPhysics,
        initialSemanticDomain:session?.initialSemanticDomain,previousTree:previous?.snapshot.expressionTree,
        previousPhysics:previous?.proof.semanticSnapshot,preservedSemanticDomain:previous?.proof.preservedSemanticDomain,
        autoODZ:field.autoODZ!==false,solutionSets:experimentalSolutionSets==='1'||experimentalSolutionSets!=='0'&&!!field.task}
    };
  });
  const applyReply=(reply,session,input)=>{
    field.physicsSession.restoreSelections(reply.selections);
    if(session?.needsRealign&&reply.anchor){
      Object.assign(session,reply.anchor);session.needsRealign=false;
    }
    if(isCurrent(input)){
      field.proofPresentation={tree:input.tree,text:input.text,semantic:reply.semantic};
      field.componentRestrictions=reply.restrictions;
      field.initialComponentRestrictions=session?.initialSemanticDomain||session?.initialDomain||null;
      field.refreshPhysicsUI?.();
    }
  };
  const reportFailure=(input,error)=>{
    if(!isCurrent(input))return;
    setDecision(pending(error.message||'Ошибка фоновой проверки'));
    draw();
  };
  let returnToLatest=false,renderedSession=null,renderedRevision=-1;
  field.layoutHistory=()=>{
    field.historyTopInset=8;
    if(toggle.hidden)return;
    const toggleHeight=toggle.offsetHeight||14;
    const phoneCap=390;
    if(!panel.hidden){
      // History sits fully above the main field, centered on it, capped at phone width.
      const style=getComputedStyle(panel),frameWidth=parseFloat(style.paddingLeft)+parseFloat(style.paddingRight);
      const limit=Math.max(1,Math.min(phoneCap,window.innerWidth-32));let chain=0,natural=0;
      for(const row of rows.children){
        const width=[...row.children].reduce((sum,child)=>{const css=getComputedStyle(child);return sum+Math.max(child.scrollWidth,child.getBoundingClientRect().width)+(parseFloat(css.marginLeft)||0)+(parseFloat(css.marginRight)||0);},4);
        if(row.dataset.kind==='relation'){natural=Math.max(natural,chain,width);chain=0;}
        else chain+=(chain?8:0)+width;
      }
      panel.style.width=Math.min(limit,Math.max(120,Math.ceil(Math.max(natural,chain,field.taskGoal?.scrollWidth||0)+frameWidth)))+'px';
      panel.style.left='50%';
      panel.style.transform='translateX(-50%)';
      // Veil on the main carriage matches history panel width and horizontal center.
      root.style.setProperty('--history-veil-left','50%');
      root.style.setProperty('--history-veil-width',panel.offsetWidth+'px');
      const lines=[];
      for(const row of rows.children){
        const r=row.getBoundingClientRect(),last=lines.at(-1);
        if(last&&r.top<last.bottom-.5){last.top=Math.min(last.top,r.top);last.bottom=Math.max(last.bottom,r.bottom);}
        else lines.push({top:r.top,bottom:r.bottom});
      }
      const last=lines.slice(-3),height=last.length?last.at(-1).bottom-last[0].top:0;
      const available=Math.max(40,workspaceHeight()-root.offsetHeight-toggleHeight-16);
      const frame=Math.max(0,panel.offsetHeight-panel.clientHeight);
      panel.style.maxHeight=Math.min(height+28+frame+(field.taskGoal?.offsetHeight||0),available)+'px';
      if(returnToLatest){panel.scrollTop=panel.scrollHeight;panel.scrollLeft=0;returnToLatest=false;}
      const under=panel.scrollHeight>panel.clientHeight+2&&panel.scrollTop+panel.clientHeight<panel.scrollHeight-4;
      root.dataset.historyUnder=under?'true':'false';
    }else{
      root.removeAttribute('data-history-under');
    }
    // Full stack above the field: no shared strip with the main contour.
    const rise=panel.hidden?0:panel.offsetHeight;
    toggle.style.bottom='calc(100% + '+(rise+6)+'px)';
    field.historyTopInset=rise+6+toggleHeight+8;
  };
  panel.addEventListener('scroll',()=>{
    if(panel.hidden){root.removeAttribute('data-history-under');return;}
    const under=panel.scrollHeight>panel.clientHeight+2&&panel.scrollTop+panel.clientHeight<panel.scrollHeight-4;
    root.dataset.historyUnder=under?'true':'false';
  },{passive:true});
  const visibility=()=>{
    const session=field.transformationHistory,show=field.historyVisible;
    const deleting=!!session?.pendingDeletion;
    const opening=panel.hidden&&show&&!!session&&!session.collapsed&&!deleting;
    const view=editor.view(),structure=view.complete?view.tree:(editor.candidateBuilder||editor.builder).top.root;
    button.hidden=!show||deleting||!field.taskRetry&&(field.taskCompleted||!!session&&!historyHasRelation(structure,true));toggle.hidden=!show||!session||deleting;
    confirm.hidden=!show||field.taskCompleted||!confirmable(session,view);
    panel.hidden=!show||!session||!!session.collapsed||deleting;
    root.classList.toggle('history-recording',!!session);root.classList.toggle('history-open',!panel.hidden);if(panel.hidden)root.removeAttribute('data-history-under');
    if(session){const expanded=!session.collapsed;toggle.setAttribute('aria-expanded',String(expanded));toggle.setAttribute('aria-label',expanded?'Свернуть историю':'Раскрыть историю');toggle.title=expanded?'Свернуть историю':'Раскрыть историю';}
    if(opening)returnToLatest=true;
  };
  const draw=()=>{
    const v=editor.view(),session=field.transformationHistory;visibility();field.refreshComponentRestrictions?.(v);
    const failed=decision?.factors.find(f=>!f.ok);
    const mode=field.taskRetry||!session&&!v.text?'task':session?'operation':'start';
    if(button.dataset.mode!==mode){button.dataset.mode=mode;button.innerHTML=mode!=='operation'?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 10 7-10 7Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6-6 6 6 6m6-12 6 6-6 6M3 12h18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';}
    const equation=!!systemAutopilot.parts(editor);button.disabled=mode==='task'?!taskControls.ready()||!!v.pending||field.composing||field.taskLaunching:session?!!session.pendingDeletion||!equation||field.operationComposing:!settled(v)||field.composing||!!starting||!!failed&&failed.status!=='not-run';
    button.setAttribute('aria-pressed',String(!!session));button.setAttribute('aria-label',mode==='task'?'Начать случайное задание':session?(field.operationPanel&&!field.operationPanel.hidden?'Применить к обеим частям уравнения':'Операция к обеим частям уравнения'):'Старт истории');
    button.title=mode==='task'?(field.taskNotice||'Начать случайное задание'):session?(equation?'Операция к обеим частям уравнения':'Нужно завершённое уравнение с одним знаком ='):failed?failed.reason:button.disabled?'Завершите выражение, чтобы начать историю':'Старт истории';
    if(session)button.setAttribute('aria-controls','operation-panel-'+field.id);else button.removeAttribute('aria-controls');
    field.refreshOperationUI?.();
    if(failed&&field.state){field.state.className='state '+(['unknown','not-run'].includes(failed.status)?'wait':'rejected');field.state.title=failed.reason;field.state.setAttribute('aria-label',failed.reason);field.input.setAttribute('aria-invalid',String(!!v.rejection||!field.proofPending&&failed.status!=='not-run'));}
    if(!session){status.textContent=failed?.reason||'';if(!failed&&!v.rejection&&field.state){const message=v.complete?'Выражение подтверждено':'Ожидается завершение';field.state.className='state '+(v.complete?'complete':'wait');field.state.title=message;field.state.setAttribute('aria-label',message);field.input.setAttribute('aria-invalid','false');}return;}
    if(renderedSession!==session||renderedRevision!==(session.recordRevision||0)||rows.children.length!==session.entries.length){
      renderedSession=session;renderedRevision=session.recordRevision||0;
      rows.replaceChildren();for(const [index,entry] of session.entries.entries()){
        const row=el('div','history-row'),formula=el('div','history-formula'),relation=historyHasRelation(entry.snapshot.tree);
        row.dataset.kind=relation?'relation':'expression';
        if(index&&!relation&&!historyHasRelation(session.entries[index-1].snapshot.tree)){
          const equals=el('span','history-equals','=');equals.setAttribute('aria-label','равно');row.append(equals);
        }
        row.setAttribute('aria-label',field.task&&index===0?'Исходная запись':'Запись '+(index+1));formula.title=entry.snapshot.text;const rendered=presentation(field,entry.snapshot);rendered.dom.removeAttribute('aria-hidden');rendered.dom.setAttribute('aria-label',entry.snapshot.text);formula.append(rendered.dom);row.append(formula);
        if(entry.proof?.userConfirmation){
          row.dataset.userConfirmed='true';
          row.title='Эта запись подтверждена пользователем; сохранён новый образец дерева';
          row.setAttribute('aria-label','Запись '+(index+1)+': подтверждена пользователем');
          if(index>0&&!session.entries[index-1]?.proof?.userConfirmation)row.dataset.manualBoundary='true';
        }
        const operations=transformationRecords.active(entry);
        if(operations.length){
          const annotations=el('div','history-operations'),divider=el('span','history-operation-divider','|');divider.setAttribute('aria-hidden','true');annotations.setAttribute('role','group');annotations.setAttribute('aria-label','Операции к обеим частям');annotations.append(divider);
          for(const operation of operations){const item=el('span','history-operation'),notation=presentation(field,operation.notation);item.title=operation.notation.text;notation.dom.removeAttribute('aria-hidden');notation.dom.setAttribute('aria-label',operation.notation.text);item.append(notation.dom);annotations.append(item);}
          row.append(annotations);
        }
        // Keep assumptions in the proof; do not attach an icon to the history row.
        rows.append(row);
      }
      returnToLatest=true;
    }
    const result=decision;
    status.textContent=field.taskNotice||result?.recording?.reason||(result?.userConfirmation?'Подтверждено пользователем: сохранён новый образец дерева':result?.duplicate?'Эта запись уже зафиксирована':result?.accepted?'Зафиксировано':failed?.reason||'');
    if(field.state&&result?.accepted){field.state.className='state complete';field.state.title=status.textContent;field.state.setAttribute('aria-label',status.textContent);field.input.setAttribute('aria-invalid','false');}
    if(field.historyVisible){field.move(field.x,field.y);field.schedule(true);}
  };
  field.refreshTransformationUI=draw;
  field.setHistoryVisible=show=>{field.historyVisible=!!show;visibility();draw();field.move(field.x,field.y);};
  field.toggleHistory=()=>{
    const session=field.transformationHistory;if(!session||session.pendingDeletion)return;
    session.collapsed=!session.collapsed;
    field.setHistoryVisible(true);
    if(session.collapsed&&panel.contains(document.activeElement))field.input.focus({preventScroll:true});
  };
  field.processTransformation=(event={})=>{
    if(field.removed||field.softDeleted||field.composing||field.taskCompleted)return;
    const v=editor.view(),session=field.transformationHistory;
    if(session?.pendingDeletion)return;
    const previousRollback=observed?.rollback;
    const undo=['UNDO','REDO'].includes(event.type);
    if(undo){
      field.invalidateProofs();
      if(session)transformationRecords.reconcile(session,v.expressionTree);
    }
    const suppression=['UNDO','REDO','CANCEL_PENDING'].includes(event.type);
    if(session){
      if(suppression)session.suppressRecording=true;
      else if(['INSERT','REPLACE','DELETE','AUTO','CHOOSE','SPATIAL','SYSTEM_OPERATION'].includes(event.type)&&!v.rejection)session.suppressRecording=false;
    }
    if(event.type!=='CHECK_HISTORY'&&!undo&&sameView(observed,v))return;
    const input=observed=observe(v),start=starting;
    const canRecord=input.ready&&!session?.suppressRecording&&!suppression&&!(event.type==='FOCUS'&&previousRollback);
    const reason=v.rejection?'Правка отклонена редактором':!v.text?'Введите следующее преобразование':'Ожидание завершения выражения';
    setDecision(pending(input.ready?'Проверка эквивалентности…':reason),input.ready);
    if(!v.text){
      field.componentRestrictions=field.initialComponentRestrictions;
      draw();
      return;
    }
    const snapshot=input.ready&&canRecord&&(session||start)?transformationRecords.snapshot(v):null;
    const candidate=snapshot?.expressionTree||structuredClone(v.expressionTree);
    const operation=event.type==='SYSTEM_OPERATION'?{
      beforeTree:structuredClone(event.beforeTree),view:transformationRecords.snapshot(event.operationView),details:event.operation
    }:null;
    const history=()=>start?start.session:session;
    const keep=()=>!!snapshot||isCurrent(input);
    draw();
    requestProof(input.ready?'check':'inspect',candidate,input.ready,history,keep).then(reply=>{
      const currentHistory=history();
      if(!reply||!liveHistory(currentHistory))return;
      if(!snapshot&&!isCurrent(input))return;
      applyReply(reply,currentHistory,input);
      const result=reply.proof;
      if(result&&currentHistory){
        result.duplicate=!operation&&equivalence.hasRecord(currentHistory.entries,candidate);
        if(result.accepted&&snapshot){
          const current=isCurrent(input)&&!field.composing;
          const revisit=current&&field.task&&result.fullyVerified&&taskControls.goalMatches(field,{snapshot,proof:result});
          const appended=operation
            ? transformationRecords.appendOperation(currentHistory,operation.beforeTree,snapshot,operation.view,operation.details,result)
            : transformationRecords.appendManual(currentHistory,snapshot,result,revisit);
          if(appended)result.duplicate=false;
          if(operation&&!appended)result.recording={appended:false,reason:'Операция не связана с последней записью истории'};
          const latest=transformationRecords.latest(currentHistory);
          if(field.task&&current&&
            (appended||latest.key===equivalence.recordKey(candidate)))taskControls.record(field,currentHistory);
        }
      }
      if(isCurrent(input))setDecision(result||pending(reason));
      draw();
    }).catch(error=>reportFailure(input,error));
  };
  field.confirmTransformation=async()=>{
    const session=field.transformationHistory,v=editor.view();
    if(!confirmable(session,v))return false;
    const input=observed,snapshot=transformationRecords.snapshot(v);
    setDecision(pending('Проверка перед подтверждением…'),true);draw();
    try{
      const reply=await requestProof('confirm',snapshot.expressionTree,true,()=>session,()=>isCurrent(input));
      if(!reply||!liveHistory(session)||!isCurrent(input))return false;
      const result=reply.proof;
      const appended=result.method==='user-confirmed'&&transformationRecords.appendManual(session,snapshot,result);
      if(appended){
        result.duplicate=false;session.suppressRecording=false;
        if(field.task)taskControls.record(field,session);
      }
      applyReply(reply,session,input);
      setDecision(result);draw();
      return appended;
    }catch(error){reportFailure(input,error);return false;}
  };
  field.startTransformationHistory=()=>{
    if(field.removed||field.softDeleted||field.composing)return Promise.resolve(false);
    if(starting)return starting.promise;
    const v=editor.view();
    if(!settled(v)||field.transformationHistory?.pendingDeletion)return Promise.resolve(false);
    if(field.transformationHistory){
      field.processTransformation({type:'CHECK_HISTORY'});field.setHistoryVisible(true);
      return Promise.resolve(true);
    }
    // Subsequent edits may be queued immediately. They will read the first
    // accepted history snapshot once this admission request has completed.
    proofQueue.cancel(field);
    const attempt=starting={session:undefined},input=observed=observe(v),snapshot=transformationRecords.snapshot(v);
    setDecision(pending('Проверка исходной записи…'),true);field.setHistoryVisible(true);
    attempt.promise=requestProof('start',snapshot.expressionTree,true,()=>null).then(reply=>{
      if(!reply||starting!==attempt||!liveHistory(null))return false;
      const {proof,anchor}=reply;
      if(!proof.accepted){
        applyReply(reply,null,input);
        if(isCurrent(input))setDecision(proof);
        return false;
      }
      const session=attempt.session=field.transformationHistory={
        ...anchor,collapsed:false,entries:[transformationRecords.entry(snapshot,proof)],treeReferenceIndex:0,
        recordRevision:0,lastResult:null,suppressRecording:false
      };
      if(field.task)Object.defineProperty(session.entries[0],'snapshot',{value:transformationRecords.freeze(snapshot),writable:false,configurable:false});
      applyReply(reply,session,input);
      if(isCurrent(input))setDecision(proof);
      return true;
    }).catch(error=>{reportFailure(input,error);return false;}).finally(()=>{
      if(starting!==attempt)return;
      starting=null;
      if(!attempt.session&&!isCurrent(input))field.processTransformation({type:'CHECK_HISTORY'});
      else draw();
    });
    return attempt.promise;
  };
  button.addEventListener('pointerdown',e=>e.preventDefault());button.addEventListener('click',()=>{if(button.dataset.mode==='task'){taskControls.start(undefined,Math.random,field);return;}if(field.transformationHistory&&!field.transformationHistory.pendingDeletion){field.toggleOperation();return;}field.focus();field.startTransformationHistory();field.paint();});
  toggle.addEventListener('pointerdown',e=>e.preventDefault());toggle.addEventListener('click',()=>field.toggleHistory());
  confirm.addEventListener('pointerdown',e=>e.preventDefault());confirm.addEventListener('click',()=>field.confirmTransformation());
  // Let native wheel, touch, horizontal scrolling and keyboard navigation work.
  panel.addEventListener('pointerdown',e=>e.stopPropagation());
  installBothSidesOperation(field,button);draw();
}
function installBothSidesOperation(field,button){
  const panel=el('section','operation-panel');
  panel.hidden=true;panel.id='operation-panel-'+field.id;panel.setAttribute('aria-label','Операция к обеим частям уравнения');field.root.append(panel);field.operationPanel=panel;field.operationComposing=false;
  const surface=createField(0,0,false,{owner:field,host:panel,registry:systemAutopilot.registryFor(field.editor instanceof FieldsEditor?measurementRegistry:field.editor.registry),onEnter:()=>field.applyBothSides(),onEscape:()=>{field.closeOperation();field.focus();},onEdit:()=>{panel.classList.remove('operation-error');}});
  field.operationSurface=surface;field.operationInput=surface.input;field.operationEditor=surface.editor;
  surface.input.id='operation-input-'+field.id;surface.input.setAttribute('aria-label','Оператор и операнд');surface.input.removeAttribute('aria-describedby');
  field.closeOperation=(clear=false)=>{
    const changed=!panel.hidden;panel.hidden=true;field.root.classList.remove('operation-open');button.setAttribute('aria-expanded','false');if(field.transformationHistory&&!field.transformationHistory.pendingDeletion){button.setAttribute('aria-label','Операция к обеим частям уравнения');button.title='Операция к обеим частям уравнения';}
    if(clear&&!surface.removed){surface.act({type:'REPLACE',start:0,end:surface.editor.view().text.length,text:''});surface.editor.history=[];surface.editor.future=[];panel.classList.remove('operation-error');surface.composing=false;field.operationComposing=false;}
    if(changed&&!field.removed&&!field.softDeleted)field.move(field.x,field.y);surface.paint();
  };
  field.refreshOperationUI=()=>{
    const session=field.transformationHistory;
    if(!session||session.pendingDeletion||field.taskCompleted||!field.historyVisible||!systemAutopilot.parts(field.editor))field.closeOperation();
    if(session)button.setAttribute('aria-expanded',String(!panel.hidden));else button.removeAttribute('aria-expanded');
  };
  field.applyBothSides=()=>{
    if(panel.hidden||field.taskCompleted||field.operationComposing||field.removed||field.softDeleted||!field.transformationHistory||field.transformationHistory.pendingDeletion)return false;
    if(!surface.editor.view().text&&!surface.editor.view().rejection){field.closeOperation();field.focus();return true;}
    const parsed=systemAutopilot.read(surface.editor);if(!parsed.ok){panel.classList.add('operation-error');surface.input.setAttribute('aria-invalid','true');surface.focus();return false;}
    const beforeTree=field.editor.view().expressionTree,operationView=surface.editor.view();
    const result=systemAutopilot.apply(field.editor,surface.editor);field.lastSystemOperation=result;
    if(!result.ok){panel.classList.add('operation-error');surface.input.setAttribute('aria-invalid','true');surface.focus();return false;}
    field.anchor=field.head=result.view.caret;field.pin=null;field.preferredX=null;
    field.render();field.processTransformation({type:'SYSTEM_OPERATION',origin:'SYSTEM',beforeTree,operationView,operation:result.operation});field.closeOperation(true);field.focus();return true;
  };
  field.toggleOperation=()=>{
    if(field.taskCompleted||field.operationComposing||field.removed||field.softDeleted||!field.transformationHistory||field.transformationHistory.pendingDeletion||!systemAutopilot.parts(field.editor))return false;
    if(!panel.hidden)return field.applyBothSides();
    field.focus();panel.hidden=false;field.root.classList.add('operation-open');button.setAttribute('aria-expanded','true');button.setAttribute('aria-label','Применить к обеим частям уравнения');button.title='Применить к обеим частям уравнения';field.move(field.x,field.y);surface.focus();return true;
  };
  panel.addEventListener('mousedown',e=>e.preventDefault());
  panel.addEventListener('pointerdown',e=>{
    e.stopPropagation();if(e.button!==0||surface.composing||e.target!==panel)return;
    e.preventDefault();surface.focus();const r=rect(surface.viewport),target=hit(surface,clamp(e.clientX,r.left+1,r.right-1),clamp(e.clientY,r.top+1,r.bottom-1));surface.select(target.position,target.position,target.place);
  });
}

function installComponentRestrictions(field){
  const panel=el('section','component-panel'),title=el('button','component-title');
  panel.dataset.field=String(field.id);if(field.task)panel.dataset.task=field.task.id;title.type='button';panel.append(title);
  // Номер — порядковый среди кареток, существующих сейчас на поле, а не счётчик создания.
  field.restrictionKind=field.restrictionKind||'Выражение ';
  field.relabel=()=>{const at=fields.indexOf(field);if(at<0||field.removed)return;const label=field.restrictionKind+(at+1);if(title.textContent!==label)title.textContent=label;title.setAttribute('aria-label','Раздел предмета: '+label);panel.setAttribute('aria-label',label);};
  field.relabel();if(field.physicsPanel)panel.append(field.physicsPanel);if(!field.staged)restrictionSections.append(panel);field.restrictionsPanel=panel;field.restrictionTitle=title;
  inputContext.install(field,title);
  field.refreshComponentRestrictions=v=>{
    const history=field.transformationHistory,latest=history&&!history.pendingDeletion?transformationRecords.latest(history):null,tree=latest?.snapshot.tree||(v.complete?v.tree:(field.editor.candidateBuilder||field.editor.builder).top.root);
    field.restrictionKind=historyHasRelation(tree,true)?'Уравнение ':'Выражение ';field.relabel();
    domainDisplay.refresh();syncRestrictionsDock();
  };
  panel.addEventListener('pointerdown',e=>e.stopPropagation());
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

function createField(x,y,permanent=false,options={}){
  const owner=options.owner||null;
  const id=owner?'operation-'+owner.id:options.id??++serial,InputEditor=owner||options.legacy?Editor:FieldsEditor,editor=new InputEditor({registry:options.registry}),root=el('section','field'),grip=el('button','grip'),viewport=el('div','math-viewport'),content=el('div','math-content'),formula=el('div','formula'),selection=el('div','selection-layer'),caret=el('div','math-caret'),composition=el('span','composition-preview'),input=el('textarea','input-proxy'),choices=el('div','choices'),state=el('span','state'),description=el('span','sr-only');
  root.dataset.field=String(id);if(options.task)root.dataset.task=options.task.id;root.setAttribute('aria-label',options.task?'Каретка задания':'Математическое поле '+id);grip.type='button';grip.tabIndex=-1;grip.setAttribute('aria-label','Переместить поле');grip.title='Переместить поле';grip.innerHTML='<svg viewBox="0 0 12 20" aria-hidden="true"><g fill="currentColor"><circle cx="3" cy="4" r="1.2"/><circle cx="9" cy="4" r="1.2"/><circle cx="3" cy="10" r="1.2"/><circle cx="9" cy="10" r="1.2"/><circle cx="3" cy="16" r="1.2"/><circle cx="9" cy="16" r="1.2"/></g></svg>';
  input.id='source-'+id;input.rows=1;input.spellcheck=false;input.setAttribute('autocapitalize','off');input.setAttribute('autocomplete','off');input.setAttribute('autocorrect','off');input.setAttribute('aria-label','Ввод выражения '+id);description.id='expression-'+id;input.setAttribute('aria-describedby',description.id);state.setAttribute('role','status');choices.setAttribute('role','group');choices.setAttribute('aria-label','Допустимые роли символа');
  const alternative=el('div','math-caret alternative');
  caret.setAttribute('aria-hidden','true');alternative.setAttribute('aria-hidden','true');alternative.hidden=true;
  content.append(selection,formula,caret,alternative,composition,input);viewport.append(content);

  if(owner){root.className='operation-surface';root.append(viewport,description);options.host.append(root);}else{root.append(grip,viewport,state,choices,description);if(!options.staged)workspace.append(root);}
  let selectionListener=null;
  const field={id,editor,root,grip,viewport,content,formula,selection,caret,composition,input,choices,state,description,permanent,task:options.task,staged:!!options.staged,autoODZ:true,x,y,anchor:0,head:0,pin:null,lastPoint:null,layout:null,units:[],syncing:false,composing:false,compositionBefore:null,removed:false,raf:0,preferredX:null,zones:[],owner,showEmptyTree:!!owner};if(!owner&&!field.staged)fields.push(field);
  const range=()=>[Math.min(field.anchor,field.head),Math.max(field.anchor,field.head)];
  const direction=()=>field.head<field.anchor?'backward':field.head>field.anchor?'forward':'none';
  field.move=(left,top)=>{
    field.layout=null;
    if(owner){owner.move(owner.x,owner.y);return;}
    if(field.staged)return;
    const panel=field.historyPanel,visible=panel&&!panel.hidden,operation=field.operationPanel,side=operation&&!operation.hidden?operation.offsetWidth+8:0,bottom=field.historyConfirm&&!field.historyConfirm.hidden?field.historyConfirm.offsetHeight+6:0,height=Math.max(root.offsetHeight+bottom,operation&&!operation.hidden?operation.offsetHeight:0),maxY=Math.max(8,workspaceHeight()-height-8);let minY=8,width=root.offsetWidth+side;
    field.layoutHistory?.();minY=Math.min(maxY,field.historyTopInset||8);
    field.x=clamp(left,8,Math.max(8,window.innerWidth-width-8));field.y=clamp(top,minY,maxY);root.style.left=field.x+'px';root.style.top=field.y+'px';if(visible){panel.style.left='50%';panel.style.transform='translateX(-50%)';}if(field.operationSurface)field.operationSurface.layout=null;
  };
  field.paint=(reveal=false)=>{
    if(field.removed||field.softDeleted)return;
    const v=editor.view(),[start,end]=range(),base=rect(content),p=caretPoint(field);
    field.pin=pinOf(p.place);field.lastPoint={x:p.place.x,y:centre(p.place)};
    selection.replaceChildren();
    if(start!==end)for(const u of measure(field).units)if(u.end>start&&u.start<end){const r=u.rect,mark=el('span','selection-mark');Object.assign(mark.style,{left:r.left+'px',top:r.top+'px',width:Math.max(3,r.width)+'px',height:Math.max(3,r.height)+'px'});selection.append(mark);}
    if(v.spatial?.role==='base' && !v.spatial.present){
      const name=formula.querySelector('[data-block="'+v.spatial.owner+'"]');
      if(name){
        const r=rect(name);p.x=r.right+2;p.y=r.bottom-8;p.height=18;
      }
    }
    const height=clamp(p.height,16,84),top=p.y+(p.height-height)/2-base.top;
    Object.assign(caret.style,{left:p.x-base.left+'px',top:top+'px',height:height+'px'});caret.hidden=active!==(owner||field)||start!==end||document.activeElement!==input;
    const secondary=caret.hidden||field.composing?null:alternateZonePoint(field,v,p);
    alternative.hidden=!secondary;
    caret.classList.toggle('at-zone-boundary',!!secondary);
    if(secondary){
      const size=clamp(secondary.height,16,84);
      Object.assign(alternative.style,{left:secondary.x-base.left+'px',
        top:secondary.y+(secondary.height-size)/2-base.top+'px',height:size+'px'});
    }
    Object.assign(input.style,{left:clamp(p.x-base.left,0,Math.max(content.offsetWidth-2,0))+'px',top:Math.max(0,top)+'px'});
    Object.assign(composition.style,{left:p.x-base.left+'px',top:top+'px'});
    if(reveal){const vr=rect(viewport);if(p.x<vr.left+12)viewport.scrollLeft-=vr.left+12-p.x;else if(p.x>vr.right-16)viewport.scrollLeft+=p.x-vr.right+16;if(p.y<vr.top+8)viewport.scrollTop-=vr.top+8-p.y;else if(p.y+height>vr.bottom-8)viewport.scrollTop+=p.y+height-vr.bottom+8;}
    field.positionPhysicsChoices?.();
    if(!choices.hidden){const r=rect(root);choices.style.left=clamp(p.x-r.left,8,Math.max(8,root.offsetWidth-80))+'px';choices.style.top=Math.max(0,p.y-r.top-choices.offsetHeight-8)+'px';}
    if(!field.composing){field.syncing=true;try{if(input.value!==v.text)input.value=v.text;if(input.selectionStart!==start||input.selectionEnd!==end||input.selectionDirection!==direction())input.setSelectionRange(start,end,direction());}finally{field.syncing=false;}}
  };
  field.schedule=(reveal=false)=>{if(field.removed||field.softDeleted)return;if(field.raf)cancelAnimationFrame(field.raf);field.raf=requestAnimationFrame(()=>{field.raf=0;field.paint(reveal);});};
  field.render=(action)=>{
    const before=visualSnapshot(field);
    if(field.removed||field.softDeleted)return;
    field.layout=null;const v=editor.view(),view=presentation(field,v);field.renderRevision=v.revision;formula.replaceChildren(view.dom);settleRoots(formula);field.units=view.units;field.zones=view.zones||[];field.refreshPhysicsUI?.(v);root.classList.toggle('empty',!v.text);root.classList.toggle('waiting',!v.complete);description.textContent=v.text||'Пустое выражение';
    choices.replaceChildren();for(const d of v.drafts)for(const o of d.choices||[]){const b=el('button','choice',o.label);b.type='button';b.dataset.choose=d.token.id;b.dataset.law=o.law;b.dataset.owner=o.owner;b.title=d.reason;choices.append(b);}for(const option of v.states?(v.pending?.choices||[]).map(o=>({...o,id:v.pending.id})):(v.argumentChoices||[])){const button=el('button','choice',option.label);button.type='button';button.dataset.choose=option.id;if(option.owner)button.dataset.owner=option.owner;button.dataset.law=option.law;choices.append(button);}choices.hidden=!choices.children.length;
    const message=v.rejection?`Правка отклонена: ${v.rejection.reason}`:v.pending?'Выберите допустимую роль символа':v.rollback?'Незавершённая правка':v.complete?'Выражение подтверждено':'Ожидается завершение';state.className='state '+(v.rejection?'rejected':v.complete?'complete':'wait');state.title=message;state.setAttribute('aria-label',message);input.setAttribute('aria-invalid',String(!!v.rejection));if(owner)root.classList.toggle('rejected',!!v.rejection);
    if(!owner)hint.hidden=fields.some(f=>f.editor.view().text)||fields.length>1;field.refreshTransformationUI?.();field.move(field.x,field.y);field.paint();transitionVisuals(field,before,action);field.schedule(true);
  };
  field.act=event=>{
    if(field.removed||field.softDeleted||field.taskCompleted&&event.type!=='FOCUS')return;
    if(event.text!=null){const text=clean(event.text);if(event.text.length&&!text){field.paint();return;}event={...event,text};}
    const inserting=!!event.text,known=inserting?new Set(editor.tokens.map(t=>t.id)):null;
    try{
      const v=editor.dispatch(event),backward=v.selectionBackward??(field.head<field.anchor);
      field.anchor=backward?v.selectionEnd:v.caret;field.head=backward?v.caret:v.selectionEnd;field.pin=null;field.preferredX=null;
      if(event.type==='SPATIAL' && v.spatial?.role==='base' && v.spatial.present)
        field.pin={position:v.caret,hug:{start:v.spatial.start,end:v.spatial.end}};
      if(inserting){const fresh=v.map.findLast(m=>!known.has(m.id));if(fresh&&fresh.end===field.head)field.pin={position:fresh.end,hug:{start:fresh.start,end:fresh.end}};}root.classList.remove('fatal');root.removeAttribute('data-error');field.render(event.type);field.processTransformation?.(event);options.onEdit?.(event);
    }catch(err){console.error(err);root.classList.add('fatal');root.dataset.error='Ошибка обработки правки. Отмените последнее действие.';field.paint();}
  };
  field.select=(anchor,head,place=null,structural=true)=>{
    if(field.removed||field.softDeleted)return;
    const {text}=editor.projection();
    anchor=clamp(anchor,0,text.length);head=clamp(head,0,text.length);
    if(!isSymbolOffset(text,anchor)||!isSymbolOffset(text,head)){field.paint();return;}
    const previous=field.head;
    field.anchor=anchor;field.head=head;field.pin=place?pinOf(place):null;
    if(anchor===head&&structural&&(head!==editor.caret||editor.selectionEnd!==head)){
      editor.dispatch({type:'FOCUS',position:head});const v=editor.view();field.anchor=field.head=v.caret;if(previous!==v.caret||v.revision!==field.renderRevision)field.render();field.processTransformation?.({type:'FOCUS'});
    }else if(editor instanceof FieldsEditor)editor.dispatch({type:'SELECT',start:Math.min(anchor,head),end:Math.max(anchor,head),backward:head<anchor});
    else{editor.caret=Math.min(anchor,head);editor.selectionEnd=Math.max(anchor,head);}
    field.paint(true);
  };
  field.focus=()=>{if(field.removed||field.softDeleted)return;activate(owner||field);input.focus({preventScroll:true});field.paint(true);};
  field.destroy=()=>{
    if(field.removed)return;field.removed=true;clearTimeout(field.taskTimer);field.invalidateProofs?.();if(field.raf){cancelAnimationFrame(field.raf);field.raf=0;}
    if(selectionListener)document.removeEventListener('selectionchange',selectionListener);
    root.remove();field.restrictionsPanel?.remove();const at=fields.indexOf(field);if(at>=0)fields.splice(at,1);
    field.taskArchive?.replaceChildren();field.closeOperation?.(true);field.operationSurface?.destroy();field.operationEditor=null;field.operationPanel?.replaceChildren();field.lastSystemOperation=null;field.transformationHistory=null;field.historyRows?.replaceChildren();formula.replaceChildren();choices.replaceChildren();input.value='';composition.textContent='';field.units=[];field.pin=null;field.lastPoint=null;field.layout=null;field.compositionBefore=null;field.composing=false;
    editor.dispose();field.editor=null;field.componentRestrictions=null;syncRestrictionsDock();if(active===field)active=null;
    hint.hidden=fields.some(f=>f.editor.view().text)||fields.length>1;
  };
  field.remove=()=>{if(permanent||field.removed||field.softDeleted||field.transformationHistory?.entries.length)return;field.destroy();};
  let nativeBefore=null, compositionCommitted=false, blurAfterComposition=false;
  const readSelection=()=>({text:editor.projection().text,start:input.selectionStart,end:input.selectionEnd});
  const replace=(text,origin='USER',[start,end]=range())=>field.act({type:'REPLACE',start,end,text,origin});
  const history=type=>field.act({type:type==='historyUndo'?'UNDO':'REDO'});
  const applyNative=(before,origin)=>{
    const change=nativeReplacement(before,input.value,input.selectionStart);
    if(change)field.act({type:'REPLACE',...change,origin});
    else{nativeSelection();field.paint();}
  };
  const nativeSelection=()=>{
    if(field.syncing||field.composing||document.activeElement!==input)return;
    const a=input.selectionDirection==='backward'?input.selectionEnd:input.selectionStart,b=input.selectionDirection==='backward'?input.selectionStart:input.selectionEnd;
    if(a!==field.anchor||b!==field.head)field.select(a,b,null,false);
  };
  const step=(position,delta)=>{const positions=[...new Set(measure(field).places.map(p=>p.position))].sort((a,b)=>a-b);return delta<0?positions.findLast(p=>p<position)??0:positions.find(p=>p>position)??editor.view().text.length;};
  const wordStep=(position,delta)=>{
    const text=editor.view().text,entries=editor.view().map,isWord=c=>/^[\p{L}\p{M}\p{N}_]$/u.test(c);
    if(delta<0){let i=entries.findLastIndex(m=>m.end<=position);if(i<0)return 0;const word=isWord(entries[i].char);while(i>0&&word&&isWord(entries[i-1].char))i--;return entries[i].start;}
    let i=entries.findIndex(m=>m.start>=position);if(i<0)return text.length;const word=isWord(entries[i].char);while(i<entries.length-1&&word&&isWord(entries[i+1].char))i++;return entries[i].end;
  };
  const moveKey=e=>{
    const [start,end]=range(),key=e.key,delta=key==='ArrowLeft'?-1:1;let target,place=null;
    if(key==='Home'||key==='End')target=key==='Home'?0:editor.view().text.length;
    else if((key==='ArrowLeft'||key==='ArrowRight')&&start===end&&!e.shiftKey&&!e.metaKey&&!e.ctrlKey&&!e.altKey){
      // Обход мест, а не только позиций: каждое видимое положение каретки посещается один раз в каждую сторону.
      const seq=measure(field).places,at=seq.indexOf(resolvePlace(field)),next=seq[at+delta];place=next||null;target=next?next.position:field.head;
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
  input.addEventListener('focus',()=>{activate(owner||field);if(owner)owner.paint();else field.operationSurface?.paint();field.paint();});
  const settleBlur=()=>queueMicrotask(()=>{
    if(owner||field.removed||field.softDeleted||root.contains(document.activeElement)||field.restrictionsPanel?.contains(document.activeElement)||drag?.field===field||field.composing)return;
    field.act({type:'FOCUS',position:field.head,exit:true});if(active===field)active=null;root.classList.remove('active');field.setHistoryVisible?.(false);field.paint();
    if(!editor.tokens.length&&!permanent&&!field.transformationHistory?.entries.length)field.remove();
  });
  if(!owner)root.addEventListener('focusout',e=>{
    if(root.contains(e.relatedTarget)||field.restrictionsPanel?.contains(e.relatedTarget))return;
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
      let [start,end]=range();
      const backward=type.includes('Backward');
      if(start===end){
        const {map,text}=editor.projection();
        if(type.includes('Word')){
          if(backward)start=wordStep(start,-1);else end=wordStep(end,1);
        }else if(type.includes('Line')){
          if(backward)start=0;else end=text.length;
        }else if(backward)start=map.findLast(m=>m.end<=start)?.start??start;
        else end=map.find(m=>m.start>=end)?.end??end;
      }
      field.act({type:'DELETE',start,end,direction:backward?'backward':'forward'});return;
    }
    if(type==='insertLineBreak'||type==='insertParagraph'){e.preventDefault();if(owner)options.onEnter?.();else input.blur();return;}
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
    e.preventDefault();replace(e.clipboardData.getData('text/plain'),'PASTE');
  });
  for(const name of ['copy','cut'])input.addEventListener(name,e=>{
    const [start,end]=range();
    if(field.composing||start===end||!e.clipboardData)return;
    e.preventDefault();
    e.clipboardData.setData('text/plain',editor.clipboardText?.(start,end)??editor.projection().text.slice(start,end));
    if(name==='cut')field.act({type:'DELETE',start,end});
  });
  function setComposing(value){
    field.composing=value;
    root.classList.toggle('composing',value);
    if(owner){owner.operationComposing=value;owner.refreshTransformationUI();}
    else field.refreshTransformationUI?.();
  }
  input.addEventListener('compositionstart',()=>{
    field.compositionBefore=readSelection();
    nativeBefore=null;compositionCommitted=false;blurAfterComposition=false;
    setComposing(true);
  });
  input.addEventListener('compositionupdate',e=>{composition.textContent=e.data||'';field.paint();});
  input.addEventListener('compositionend',e=>{
    if(!field.compositionBefore)return;
    const {text,start,end}=field.compositionBefore;
    field.compositionBefore=null;composition.textContent='';
    setComposing(false);compositionCommitted=!!e.data;
    if(!e.data)field.paint();
    else if(e.data===text.slice(start,end))field.select(end,end,null,false);
    else replace(e.data,'IME',[start,end]);
    if(blurAfterComposition){blurAfterComposition=false;settleBlur();}
  });
  input.addEventListener('select',nativeSelection);selectionListener=()=>{if(!field.removed&&!field.softDeleted)nativeSelection();};document.addEventListener('selectionchange',selectionListener);
  input.addEventListener('keydown',e=>{
    if(field.composing||e.isComposing)return;
    const command=(e.ctrlKey||e.metaKey)&&!e.altKey,k=e.key.toLowerCase();
    if(command&&(k==='z'||k==='y')){e.preventDefault();field.act({type:k==='y'||e.shiftKey?'REDO':'UNDO'});return;}
    if(command&&k==='a'){e.preventDefault();field.select(0,editor.view().text.length);return;}
    if(editor instanceof FieldsEditor&&!command&&!e.altKey&&!e.shiftKey&&['ArrowUp','ArrowDown'].includes(e.key)){
      e.preventDefault();field.act({type:'SPATIAL',direction:e.key==='ArrowUp'?'up':'down',repeat:e.repeat});return;
    }
    if(moveKey(e))return;
    if(e.key==='Escape'&&owner){e.preventDefault();options.onEscape?.();}
    else if(e.key==='Escape'){e.preventDefault();if(editor.pending||(editor.drafts||editor.builder.drafts).length)field.act({type:'CANCEL_PENDING'});else input.blur();}
    else if(e.key==='Enter'){e.preventDefault();if(owner)options.onEnter?.();else input.blur();}
  });
  viewport.addEventListener('pointerdown',e=>{
    if(e.button!==0||field.composing||e.target.closest('[data-physics-node]'))return;e.preventDefault();const target=hit(field,e.clientX,e.clientY);field.focus();
    const anchor=e.shiftKey?field.anchor:target.position;field.select(anchor,target.position,target.place);gesture={field,id:e.pointerId,anchor,place:target.place};viewport.setPointerCapture(e.pointerId);
  });
  viewport.addEventListener('pointermove',e=>{
    if(gesture?.field!==field||gesture.id!==e.pointerId)return;e.preventDefault();const r=rect(viewport);if(e.clientX<r.left+14)viewport.scrollLeft-=12;else if(e.clientX>r.right-14)viewport.scrollLeft+=12;
    const target=hit(field,e.clientX,e.clientY,gesture.place);gesture.place=target.place;field.select(gesture.anchor,target.position,target.place,false);
  });
  const endSelection=e=>{if(gesture?.field!==field||gesture.id!==e.pointerId)return;gesture=null;if(viewport.hasPointerCapture(e.pointerId))viewport.releasePointerCapture(e.pointerId);field.paint();};
  viewport.addEventListener('pointerup',endSelection);viewport.addEventListener('pointercancel',endSelection);
  viewport.addEventListener('dblclick',e=>{
    if(e.target.closest('[data-physics-node]'))return;e.preventDefault();const target=unitAt(field,e.clientX,e.clientY),entries=editor.view().map,t=target&&entries.find(m=>m.start>=target.start&&m.end<=target.end);if(!t)return;
    const isWord=c=>/^[\p{L}\p{M}\p{N}_]$/u.test(c);let a=entries.indexOf(t),b=a;
    if(isWord(t.char)){while(a>0&&isWord(entries[a-1].char))a--;while(b<entries.length-1&&isWord(entries[b+1].char))b++;}
    field.select(entries[a].start,entries[b].end,null,false);
  });
  viewport.addEventListener('scroll',()=>field.schedule());
  // Restore reference input on the carriage margins. Controls keep their own actions.
  root.addEventListener('mousedown',e=>{if(!e.target.closest('button,select,.history-panel,.operation-panel'))e.preventDefault();});
  root.addEventListener('pointerdown',e=>{
    if(e.button!==0||field.composing||field.removed||field.softDeleted||e.target.closest('button,select,.math-viewport,.history-panel')||(!owner&&e.target.closest('.operation-panel')))return;
    e.preventDefault();field.focus();const r=rect(viewport),target=hit(field,clamp(e.clientX,r.left+1,r.right-1),clamp(e.clientY,r.top+1,r.bottom-1));
    field.select(target.position,target.position,target.place);
  });
  choices.addEventListener('pointerdown',e=>{if(e.target.closest('[data-choose]'))e.preventDefault();});
  choices.addEventListener('click',e=>{const b=e.target.closest('[data-choose]');if(!b)return;field.act({type:'CHOOSE',id:b.dataset.choose,law:b.dataset.law,owner:b.dataset.owner});field.focus();});
  grip.addEventListener('pointerdown',e=>{if(e.button!==0||drag||gesture||field.composing||field.operationComposing||field.softDeleted||field.removed)return;e.preventDefault();field.focus();drag={field,id:e.pointerId,px:e.clientX,py:e.clientY,x:field.x,y:field.y};root.classList.add('dragging');grip.setPointerCapture(e.pointerId);deletion.begin(e);});
  grip.addEventListener('pointermove',e=>{if(drag?.field!==field||drag.id!==e.pointerId)return;e.preventDefault();deletion.move(e);});
  grip.addEventListener('pointerup',e=>deletion.end(e));
  grip.addEventListener('pointercancel',e=>deletion.end(e,true));
  grip.addEventListener('lostpointercapture',e=>deletion.end(e,true));
  if(!owner){installPhysics(field);installTransformationHistory(field);installComponentRestrictions(field);}field.render();return field;
}

const taskControls=(()=>{
  let catalog=null,lastError='';
  const ready=()=>!!catalog&&!!physics.store.catalogue;
  const report=(field,message)=>{
    lastError=message;
    if(field){field.taskNotice=message;field.refreshTransformationUI();}
  };
  function goalMatches(field,record){
    return tasks.matches(field.task.goal,record.snapshot.expressionTree,{
      physicsSession:field.physicsSession,resolvedCandidateRows:record.proof.semanticSnapshot?.rows
    });
  }
  function displayGoal(field){
    const goal=field.task.goal,formula=presentation(field,goal.view).dom;
    for(const symbol of formula.querySelectorAll('mi'))if(symbol.textContent===goal.marker)symbol.textContent='?';
    formula.removeAttribute('aria-hidden');
    formula.setAttribute('aria-label',goal.structure);
    field.taskGoal.replaceChildren(formula);
    field.taskGoal.title=tasks.describe(goal);
  }
  async function start(selection,random=Math.random,previous=null){
    if(previous&&(previous.removed||previous.softDeleted||previous.taskLaunching||
      !(previous.taskCompleted||!previous.transformationHistory&&!previous.editor.view().text)))return null;
    const revision=previous?.editor.view().revision;
    const canMount=()=>!previous||!previous.removed&&!previous.softDeleted&&drag?.field!==previous&&
      (previous.taskCompleted||!previous.composing&&!previous.transformationHistory&&
        previous.editor.view().revision===revision&&!previous.editor.view().text);
    if(previous){previous.taskLaunching=true;previous.refreshTransformationUI();}
    try{
      if(!ready())throw Error('Справочники заданий ещё недоступны');
      const row=tasks.select(catalog,selection,random);
      let error;
      for(let attempt=0;attempt<8&&canMount();attempt++){
        let next;
        try{
          const sourceCatalogue=physics.store.catalogue;
          next=createField(previous?.x??20,previous?.y??120,previous?.permanent,{
            id:previous?.id,task:tasks.generate(row,random),staged:true
          });
          const view=tasks.importFormula(next.editor,next.task.structure);
          next.anchor=next.head=view.caret;
          const accepted=await next.startTransformationHistory();
          if(!canMount()){next.destroy();return null;}
          if(sourceCatalogue!==physics.store.catalogue)throw Error('Справочники обновились');
          if(!accepted)throw Error(next.state.title||'Исходная запись не подтверждена');
          const first=next.transformationHistory.entries[0];
          if(!first.proof.fullyVerified)throw Error('Исходная запись требует дополнительных условий');
          if(goalMatches(next,first))throw Error('Исходная запись уже удовлетворяет цели');
          next.editor.history.length=0;
          next.editor.future.length=0;
        }catch(failure){
          next?.destroy();error=failure;continue;
        }
        const focused=!previous||active===previous;
        const index=previous?fields.indexOf(previous):fields.length;
        workspace.insertBefore(next.root,previous?.root||null);
        restrictionSections.insertBefore(next.restrictionsPanel,previous?.restrictionsPanel||null);
        if(previous?.task){
          next.taskArchive.append(...previous.taskArchive.children);
          const completed=el('div','history-rows');
          completed.append(...previous.historyRows.children);
          const separator=el('div','task-separator');separator.setAttribute('role','separator');
          next.taskArchive.append(completed,separator);
        }
        previous?.destroy();
        next.staged=false;fields.splice(index,0,next);
        lastError='';
        displayGoal(next);
        next.setHistoryVisible(focused);
        next.render();
        syncRestrictionsDock();
        if(focused)next.focus();
        return next;
      }
      if(error&&canMount())throw Error(row.id+' · '+error.message);
      return null;
    }catch(error){
      if(canMount()){
        if(previous?.taskCompleted)previous.taskRetry=true;
        report(previous,error.message);
      }
      return null;
    }finally{
      if(previous&&!previous.removed){
        previous.taskLaunching=false;
        if(!previous.softDeleted){previous.refreshTransformationUI();resume(previous);}
      }
    }
  }
  function resume(field){
    if(!field.taskCompleted||field.taskTimer||field.taskRetry||field.taskLaunching||field.removed||field.softDeleted||drag?.field===field)return;
    field.taskTimer=setTimeout(()=>{
      field.taskTimer=null;
      if(!field.removed&&!field.softDeleted&&drag?.field!==field)start(undefined,Math.random,field);
    },Math.max(0,field.taskDue-Date.now()));
  }
  function record(field,session){
    if(field.taskCompleted)return;
    field.taskNotice='';
    const latest=transformationRecords.latest(session);
    if(!goalMatches(field,latest))return;
    const verified=entry=>entry.proof.accepted&&entry.proof.fullyVerified&&!entry.proof.domainHistory?.narrowedThisStep;
    if(!session.entries.every(entry=>verified(entry)&&transformationRecords.active(entry).every(verified))){
      field.taskNotice='Форма цели достигнута. Цепочка требует подтверждения.';
      return;
    }
    field.taskCompleted=true;
    field.taskDue=Date.now()+500;
    field.input.readOnly=true;
    field.root.classList.add('task-solved');
    field.taskNotice='Выполнено';
    resume(field);
  }
  tasks.load(document.querySelector('#task-catalog')).then(data=>{
    catalog=data;
    for(const field of fields)field.refreshTransformationUI();
  }).catch(error=>{lastError=error.message;});
  return {start,resume,record,goalMatches,ready,get catalog(){return catalog;},get lastError(){return lastError;}};
})();

const free=e=>!e.composedPath().some(n=>n.classList?.contains('field'));
workspace.addEventListener('pointerdown',e=>{
  if(!free(e)){lastTap=null;workspace._touchStart=null;return;}if(active){active.input.blur();active.root.classList.remove('active');active.setHistoryVisible?.(false);active.paint();active=null;}
  if(e.pointerType==='touch')workspace._touchStart={id:e.pointerId,x:e.clientX,y:e.clientY};
});
workspace.addEventListener('pointerup',e=>{
  if(e.pointerType!=='touch'||!free(e))return;const start=workspace._touchStart;workspace._touchStart=null;if(!start||start.id!==e.pointerId||Math.hypot(start.x-e.clientX,start.y-e.clientY)>12){lastTap=null;return;}
  const now=Date.now();if(lastTap&&now-lastTap.time<360&&Math.hypot(lastTap.x-e.clientX,lastTap.y-e.clientY)<24){e.preventDefault();lastTap=null;touchCreatedUntil=now+700;createField(e.clientX-32,e.clientY-28).focus();}else lastTap={time:now,x:e.clientX,y:e.clientY};
});
workspace.addEventListener('dblclick',e=>{if(!free(e)||Date.now()<touchCreatedUntil)return;e.preventDefault();createField(e.clientX-32,e.clientY-28).focus();});
window.addEventListener('resize',()=>{for(const f of fields){settleRoots(f.formula);f.layout=null;f.move(f.x,f.y);f.schedule(true);if(f.operationSurface){settleRoots(f.operationSurface.formula);f.operationSurface.layout=null;f.operationSurface.schedule(true);}}});
document.fonts?.ready.then(()=>fields.forEach(f=>{settleRoots(f.formula);f.layout=null;f.move(f.x,f.y);f.schedule();if(f.operationSurface){settleRoots(f.operationSurface.formula);f.operationSurface.layout=null;f.operationSurface.schedule();}}));
let proofCatalogue=physics.store.catalogue;
physics.store.subscribe(()=>{
  if(proofCatalogue===physics.store.catalogue)return;
  proofCatalogue=physics.store.catalogue;
  for(const field of fields){
    field.invalidateProofs?.();field.refreshPhysicsUI?.();
    field.processTransformation?.({type:'CHECK_HISTORY'});field.move(field.x,field.y);
  }
});
globalThis.Matchin={physics,physicsHistory,...legacy,implicitAdapters,registry:measurementRegistry,coreRegistry,units,expansion,extendRegistry:measurements.extendRegistry,fields,createField,equivalence,systemAutopilot,
  tasks:{start:taskControls.start,generate:tasks.generate,select:tasks.select,matches:tasks.matches,get catalog(){return taskControls.catalog;},get lastError(){return taskControls.lastError;}},
  // Exact live verdict, without re-evaluating or changing the editor state.
  debugProof(fieldId=null){
    const field=fieldId===null?fields.find(f=>!f.removed):fields.find(f=>f.id===fieldId),history=field?.transformationHistory;
    if(!field)return {error:'field-not-found'};
    const result=history?.lastResult;
    return {field_id:field.id,source:history?.entries?.[0]?.snapshot?.text||null,
      latestAccepted:history?.entries?.at(-1)?.snapshot?.text||null,
      candidate:field.editor?.view()?.text||null,registryStatus:physics.store.status,
      registryRevision:physics.store.source?.revision||null,
      autoODZ:field.autoODZ!==false,domainHistory:result?.domainHistory||null,
      pending:!!field.proofPending,accepted:field.proofPending?null:result?.accepted??null,method:result?.method||null,pipeline:result?.pipeline||[],
      statementProof:result?.statementProof||null,
      factors:(result?.factors||[]).map(f=>({id:f.id,ok:f.ok,status:f.status,reason:f.reason,
        registryComparison:f.registryComparison?.reason||null,
        unknownGuards:f.registryComparison?.proof?.unknown_guards||[],
        originalDomain:f.id==='solutionRanges'?f.preparedReference:null,
        currentDomain:f.id==='solutionRanges'?f.preparedCandidate:null,
        numericWitness:f.id==='numericIntegrity'?f.proof?.numericWitness:null}))};
  }
};
globalThis.Mathin={...globalThis.Matchin,Editor:FieldsEditor,Assembler:dotchin.Assembler,registry:dotchinRegistry,
  buildExpressionTree:projectDotchin,characters:dotchin.characters,walk:dotchin.walk,nodeText:dotchin.nodeText,normalizeDimension:dotchin.normalizeDimension};
physics.store.load();
createField(Math.max(20,window.innerWidth*.055),Math.max(40,window.innerHeight*.16),true).focus();
};
