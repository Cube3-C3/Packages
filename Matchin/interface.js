'use strict';

const startMatchinInterface = (core, physicsHistory, equivalence, proofQueue, tasks) => {
const experimentalSolutionSets=new URLSearchParams(location.search).get('solutionSets');
const {legacy,nodes,dotchin,fields:fieldsEditor,registry:measurementRegistry,coreRegistry,physics,units,expansion,implicitAdapters,measurements}=core;
const {Editor}=legacy;
const {isNode,isToken}=nodes;
const {characters,isSymbolOffset,isEditingEvent}=dotchin;
const {FieldsEditor,dotchinRegistry,projectDotchin}=fieldsEditor;
// Filter only the input vocabulary. Catalogue imports and tasks keep their registry.
const latinUnits=document.getElementById('latin-units');
const preference='matchin.latin-units.v1';
const inTour=document.documentElement.classList.contains('tour-stage');
if(!inTour && latinUnits){
  try{latinUnits.checked=localStorage.getItem(preference)!=='off';}catch{}
  latinUnits.addEventListener('change',()=>{
    try{localStorage.setItem(preference,latinUnits.checked?'on':'off');}catch{}
  });
}
const filteredAliases=new WeakMap();
function inputAliases(source){
  if(!source || latinUnits?.checked!==false)return source;
  if(!filteredAliases.has(source)){
    filteredAliases.set(source,Object.fromEntries(Object.entries(source).filter(([alias])=>!/^[a-z]/i.test(alias))));
  }
  return filteredAliases.get(source);
}
// The catalogue replaces its alias and definition tables after asynchronous loading.
const inputRegistry={
  ...dotchinRegistry,
  get units(){return inputAliases(dotchinRegistry.units);},
  get unitPrefixes(){return inputAliases(dotchinRegistry.unitPrefixes);},
  get unitDefinitions(){return dotchinRegistry.unitDefinitions;}
};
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
    if(relation?.kind!=='relation'||!['=','<','>','≤','≥'].includes(relation.meta.comparison))return null;
    const sides=relation.parts.filter(isNode);if(sides.length!==2)return null;
    const positions=new Map(view.map.map(m=>[m.id,m]));
    const spans=sides.map(side=>{const entries=[...characters(side)].map(t=>positions.get(t.id)).filter(Boolean);return entries.length?{id:side.id,start:entries[0].start,end:entries.at(-1).end}:null;});
    return spans.every(Boolean)?{left:spans[0],right:spans[1],comparison:relation.meta.comparison,view}:null;
  };
  const functions=()=>physics.store.catalogue?.proofInputs?.bundle?.content_policy?.collections?.functional_both_sides;
  const glyph={eq:'=',lt:'<',le:'≤',gt:'>',ge:'≥'};
  const opposite={'<':'>','>':'<','≤':'≥','≥':'≤'};
  function family(rule){
    const [op,a,b]=rule.rhs[1];
    if(op==='pow'&&a==='$a')return 'exponential';
    if(op==='pow'||op==='root')return (op==='pow'?'power':'root')+(b[0]==='add'?'-odd':'-even');
    return {abs:'absolute',div:'reciprocal',log:'logarithm'}[op];
  }
  function readExpression(text){
    const editor=new FieldsEditor({registry:dotchinRegistry,cache:false});
    try{
      const v=editor.dispatch({type:'INSERT',text,origin:'PASTE'});
      if(v.complete&&!v.rejection&&!v.pending&&!v.rollback&&!v.drafts.length&&v.text)
        return v;
    }finally{editor.dispose();}
    throw Error('Завершите ввод параметра');
  }
  const parameterAST=text=>equivalence.mathRuntime.toAST(readExpression(text).expressionTree);
  function plan(pair,request,options){
    const {id}=request,definition=functions()?.operations[id];
    if(!definition)throw Error('Нет операции в справочнике');
    const rt=equivalence.mathRuntime,cat=physics.store.catalogue.math;
    const [relation,left,right]=rt.toAST(pair.view.expressionTree);
    const context={...options,mathCatalogue:cat,registry:measurementRegistry};
    const bindings=new Map([['$l',left],['$r',right]]);
    const degree=id.startsWith('power-')||id.startsWith('root-');
    const base=id==='exponential'||id==='logarithm';
    let value=String(request.parameter??'').trim();
    if(degree){
      const odd=id.endsWith('-odd');
      if(!/^[1-9]\d*$/u.test(value)||value.length>24||BigInt(value)<2n||Boolean(BigInt(value)%2n)!==odd)
        throw Error(odd?'Нужна нечётная степень от 3':'Нужна чётная степень от 2');
      bindings.set('$n',['int',String(BigInt(value)/2n)]);
    }else if(base){
      if(!value||value.length>64||/[;=<>≤≥≠]/u.test(value))throw Error('Введите основание');
      bindings.set('$a',parameterAST(value));
    }else value='';
    const rules=cat.transformations.rules.filter(r=>/^FBS\d+$/.test(r.legacy_id??r.id)&&r.lhs[0]===relation&&family(r)===id);
    const valid=rule=>rule.guards.every(g=>rt.prove(rt.logic.bind(g,bindings),context)===true);
    const rule=rules.find(r=>r.connection==='equivalence'&&valid(r))||rules.find(r=>r.connection==='implication'&&valid(r));
    if(!rule)throw Error(base?'Проверьте основание и область определения':id==='reciprocal'?'Нужны ненулевые части с известным знаком':'Не доказаны условия знака обеих частей');
    const expected=rt.logic.bind(rule.rhs,bindings);
    if(degree)for(const side of expected.slice(1))side[2]=['int',value];
    // Use the reference template for the spelling, and verify the assembled
    // subtrees against the bound rule before committing the editor transaction.
    let template=definition.expression.replace(/\s/gu,'');
    if(degree)template=template.replace(/\(2\*n(?:\+1)?\)|2\*n(?:\+1)?/u,value);
    if(base)template=template.replace('a','('+value+')');
    const [prefix,suffix]=template.split('{x}');
    return {ok:true,id,operator:id,operand:value,text:template.replace('{x}','x'),prefix:prefix+'(',suffix:')'+suffix,
      comparison:glyph[expected[0]],expected,rule:rule.id,connection:rule.connection,sourceTokenIds:[],registryVersion:cat.source.revision};
  }
  const apply=(editor,source,options={})=>{
    const pair=parts(editor);if(!pair)return {ok:false,reason:'Нужно уравнение или неравенство с одним знаком сравнения'};
    let operation,notation,comparison=pair.comparison;
    const functional=typeof source==='object'&&source?.id&&typeof source.view!=='function';
    try{
      operation=functional?plan(pair,source,options):typeof source==='string'?parse(source,editor instanceof FieldsEditor?measurementRegistry:editor.registry):read(source);
      if(!operation.ok)return operation;
      if(functional){comparison=operation.comparison;notation=readExpression(operation.text);}
      else if(comparison!=='='&&['*','/'].includes(operation.operator)){
        const operand=parameterAST(operation.operand),rt=equivalence.mathRuntime;
        if(rt.prove(['lt',operand,['int','0']],options)===true)comparison=opposite[comparison];
        else if(rt.prove(['gt',operand,['int','0']],options)!==true)throw Error('Нужен известный ненулевой знак операнда');
      }
    }catch(error){return {ok:false,reason:error.message};}
    const protect=!operation.grouped&&(operation.kind==='unod'||operation.kind==='binod'&&['*','/'].includes(operation.operator));
    const wrap=['*','/'].includes(operation.operator);
    const prefix=functional?operation.prefix:wrap?'(':'';
    const suffix=functional?operation.suffix:(wrap?')':'')+operation.operator+(protect?'('+operation.operand+')':operation.operand);
    const edits=[],original=new Map(pair.view.map.map(m=>[m.id,m.char]));
    const insert=(position,text)=>{if(text)edits.push({type:'INSERT',position,text,origin:'SYSTEM'});};
    const enclose=side=>{insert(side.start,prefix);insert(side.end+prefix.length,suffix);};
    enclose(pair.right);
    if(comparison!==pair.comparison){
      const sign=pair.view.map.find(m=>m.start>=pair.left.end&&m.end<=pair.right.start&&opposite[m.char]);
      if(!sign)return {ok:false,reason:'Не найден знак неравенства'};
      original.delete(sign.id);
      edits.push({type:'REPLACE',position:sign.start,start:sign.start,end:sign.end,text:opposite[sign.char],origin:'SYSTEM'});
    }
    enclose(pair.left);
    let expected=pair.view.text;for(const edit of edits)expected=expected.slice(0,edit.position)+edit.text+expected.slice(edit.end??edit.position);
    const events=[{type:'FOCUS',position:edits[0].position},...edits,{type:'FOCUS',position:expected.length}];
    const result=editor.applyEdits(events,view=>{
      const authored=view.map.filter(m=>!m.autoGroup?.mandatory||original.has(m.id)).map(m=>m.char).join('');
      if(functional&&JSON.stringify(equivalence.mathRuntime.toAST(view.expressionTree))!==JSON.stringify(operation.expected))throw Error('Запись не совпала с правилом справочника');
      if(authored!==expected||parts(editor)?.comparison!==comparison)throw Error('Не удалось применить операцию к обеим частям');
      const after=new Map(view.map.map(m=>[m.id,m.char]));for(const [id,char] of original)if(after.get(id)!==char)throw Error('Исходные блоки должны сохраниться');
    });
    if(result.ok)editor.journal.push({type:'SYSTEM_OPERATION',route:'EDIT',operator:operation.operator,...(operation.rule?{rule:operation.rule,connection:operation.connection}:{}),operand:operation.operand,operandTree:operation.tree,sourceTokenIds:operation.sourceTokenIds,registryVersion:operation.registryVersion,sides:[pair.left.id,pair.right.id],events:edits.map(e=>({...e})),preservedTokenIds:[...original.keys()]});
    return {...result,operation,edits,notation};
  };
  const label=(editor,applying=false)=>{
    const subject=editor.view().expressionTree?.operator==='='?'уравнения':'неравенства';
    return (applying?'Применить':'Операция')+' к обеим частям '+subject;
  };
  return {registryFor,create,read,parse,parts,apply,functions,label};
})();

// Both-side operations annotate a manual record. Their actual structural
// snapshots stay available for duplicate checks and undo/redo reconciliation.
const transformationRecords=(()=>{
  const snapshot=(view,text=view.text)=>structuredClone({text,tree:view.tree,expressionTree:view.expressionTree,
    map:view.map,entries:view.entries,ranges:view.ranges,states:view.states,fractionShells:view.fractionShells,complete:true,drafts:[]});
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

const reference=document.querySelector('#reference');
if(!document.querySelector('#task-catalog').dataset.src)reference.href='../../Projection/';
if(location.protocol==='file:')reference.href+='index.html';
let pausedAt=null,pausedDuration=0;
const lessonNow=()=>(pausedAt??Date.now())-pausedDuration;
const workspace=document.querySelector('#workspace'),hint=document.querySelector('#workspace-hint');
const fields=[];let active=null,serial=0,layer=0,gesture=null,drag=null,lastTap=null,touchCreatedUntil=0;
const {el,math,clamp,rect,clean,isWord,nativeReplacement,visualSnapshot,transitionVisuals,presentDotchin,
  settleEnclosures,installObjectDrag,wrapField,paintSymbolSelection,installSelectionActions,gripTaps,
  measure,resolvePlace,centre,caretPoint,focusHintForPlace,drawCaret,hit,unitAt,verticalPeer,pinOf}=dotchinUI;

// Keep the editor's live selection (including a structural fraction address).
// The palette never blurs the proxy or reconstructs a caret from plain text.
function installSymbolLibrary(registry){
  const rail=el('nav','symbol-library'),list=el('div','symbol-list'),ghost=el('span','symbol-ghost');
  rail.setAttribute('aria-label','Математические символы');
  list.hidden=ghost.hidden=true;
  list.id='symbol-list';ghost.setAttribute('aria-hidden','true');
  const greek=Array.from('αβγδεζηθικλμνξοπρστυφχψωΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩςϕϑϵϱ').filter(registry.alphabets.letter);
  const operators=[...Object.keys(registry.arithmetic),...registry.comparison,registry.membership.operator,...registry.logical];
  let category=null,pinned=false,pointer=null;
  function close(){
    category?.setAttribute('aria-expanded','false');
    category=null;pinned=false;list.hidden=true;
  }
  function insert(field,text,event){
    if(!field||field.removed||field.softDeleted||field.composing||field.input.readOnly)return;
    if(event){
      const target=hit(field,event.clientX,event.clientY);
      field.focus();
      field.select(target.position,target.position,target.place);
    }else if(document.activeElement!==field.input)field.focus();
    field.insertSymbol(text);
  }
  const current=()=>active?.operationSurface?.input===document.activeElement?active.operationSurface:active;
  for(const [icon,label,values] of [['π','Греческие буквы',greek],['log','Функции',Object.keys(registry.functions)],['∈','Математические операторы',operators]]){
    const button=el('button','symbol-category',icon);
    button.type='button';button.title=label;button.setAttribute('aria-label',label);
    button.setAttribute('aria-controls',list.id);button.setAttribute('aria-expanded','false');
    const open=()=>{
      if(pointer||category===button)return;
      close();category=button;button.setAttribute('aria-expanded','true');
      list.replaceChildren();
      for(const value of values){
        const tile=el('button','symbol-tile',value);
        tile.type='button';tile.dataset.symbol=value;
        // Start the registered argument list through the normal input route.
        tile.inputText=Object.hasOwn(registry.functions,value)?value+'(':value;
        tile.addEventListener('click',e=>{if(!e.detail)insert(current(),tile.inputText);});
        list.append(tile);
      }
      list.hidden=false;list.scrollTop=0;
    };
    button.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')open();});
    button.addEventListener('click',()=>{
      if(category===button&&pinned)close();
      else{open();pinned=true;}
    });
    rail.append(button);
  }
  rail.append(list);document.body.append(rail,ghost);
  rail.addEventListener('pointerdown',e=>{
    e.preventDefault();
    if(e.button!==0||pointer)return;
    const tile=e.target.closest('.symbol-tile');
    if(!tile)return;
    pointer={id:e.pointerId,x:e.clientX,y:e.clientY,value:tile.dataset.symbol,text:tile.inputText,field:current()};
    tile.setPointerCapture(e.pointerId);
  });
  const dropTarget=e=>{
    const root=document.elementFromPoint(e.clientX,e.clientY)?.closest('.math-viewport');
    if(!root)return;
    for(const f of fields){
      if(f.viewport===root)return f;
      if(f.operationSurface?.viewport===root)return f.operationSurface;
    }
  };
  rail.addEventListener('pointermove',e=>{
    if(pointer?.id!==e.pointerId)return;
    if(ghost.hidden&&Math.hypot(pointer.x-e.clientX,pointer.y-e.clientY)<5)return;
    ghost.hidden=false;ghost.textContent=pointer.value;
    ghost.style.left=e.clientX+'px';ghost.style.top=e.clientY+'px';
    rail.classList.add('carrying');
    const target=dropTarget(e);
    pointer.target?.root.classList.remove('symbol-target');
    pointer.target=target;target?.root.classList.add('symbol-target');
  });
  function finish(e){
    if(pointer?.id!==e.pointerId)return;
    const {text,field,target}=pointer,dragged=!ghost.hidden;
    target?.root.classList.remove('symbol-target');
    pointer=null;ghost.hidden=true;
    if(e.type==='pointerup'){
      if(dragged)insert(dropTarget(e),text,e);
      else insert(field,text);
    }
    rail.classList.remove('carrying');
    if(dragged)close();
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])rail.addEventListener(type,finish);
  rail.addEventListener('pointerleave',()=>{if(!pointer&&!pinned)close();});
  document.addEventListener('pointerdown',e=>{if(!rail.contains(e.target)&&!pointer)close();},true);
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||!category)return;
    // Escape closes the palette before the editor can exit a live slot.
    e.preventDefault();e.stopPropagation();
    if(pointer)finish({pointerId:pointer.id});
    close();
    if(rail.contains(document.activeElement))active?.focus();
  },true);
}
installSymbolLibrary(dotchinRegistry);

// Keep the slot reserved during admission and the five-second deletion undo.
let lesson=null,launching=false,completedExamples=0;
const statistics=installAttemptStatistics(el);
const notice=document.querySelector('#workspace-notice');
let noticeTimer;
function notifyWorkspace(message){
  clearTimeout(noticeTimer);
  notice.textContent=message;notice.hidden=false;
  noticeTimer=setTimeout(()=>{notice.hidden=true;},4500);
}
function hasFieldSlot(){
  // An undoable deletion still owns its slot. Operation inputs are not fields.
  if(fields.length+deletion.reserved()<7)return true;
  notifyWorkspace('Можно открыть до 7 полей. После удаления место освободится через 5 секунд.');
  return false;
}
function refreshLaunchers(){
  for(const field of fields){
    field.refreshTransformationUI?.();
    field.refreshMenu?.();
  }
}
const restrictionsDock=el('aside','components-dock'),restrictionsTitle=el('div','components-dock-title','Величины и ограничения'),restrictionSections=el('div','component-sections');
restrictionsTitle.hidden=true;restrictionsDock.setAttribute('aria-label','Обозначения выражений и уравнений');restrictionsDock.hidden=true;restrictionsDock.append(restrictionsTitle,restrictionSections);document.body.append(restrictionsDock);
let restrictionsDockHeight=-1;
function workspaceHeight(){return Math.max(80,window.innerHeight-(restrictionsDock.hidden?0:restrictionsDock.offsetHeight));}
function renumberFields(){
  let ordinary=0;
  for(const f of fields)f.relabel?.(f.task?0:++ordinary);
}
const placeDescriptions=installDescriptionLayout(restrictionSections);
function alignDescriptions(){
  if(!drag)placeDescriptions(fields,active);
}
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
    if(current.field.task)current.field.move(current.x,current.y);
    alignDescriptions();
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
    syncRestrictionsDock();alignDescriptions();hint.hidden=fields.some(f=>f.editor.view().text)||fields.length>1;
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
    field.move(tx.origin.x,tx.origin.y);syncRestrictionsDock();alignDescriptions();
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
  function forget(field){
    if(drag?.field===field)finishDrag();
    if(pending.delete(field))tick();
  }
  const reserved=()=>[...pending.values()].filter(tx=>tx.whole).length;
  return {begin,move,end,undo:undoLatest,target,undoButton:undo,tray,reserved,forget};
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
function presentation(field,v) {
  return v.states?presentDotchin(field,v):presentMatchin(field,v);
}

function staticFormula(field,view,className){
  const formula=el('span','formula '+className);
  const {dom}=presentation(field,view);
  dom.removeAttribute('aria-hidden');
  formula.append(dom);
  formula.dataset.source=view.text;
  if(view.entries?.some(token=>token.mixedJoin)){
    // Only the system-owned join is a space. Preserve explicit sums and fences.
    const entries=view.entries.map(t=>t.mixedJoin?{...t,char:' '}:
      t.autoGroup?.kind==='mixed-number'?{...t,char:''}:t);
    const mixed=field.editor.clipboardText.call({
      tree:view.tree,registry:field.editor.registry,projection:()=>({entries,map:view.map})
    },0,view.map.at(-1).end);
    // Keep an explicit sum if a non-numeric fraction has no mixed-number spelling.
    if([...mixed.matchAll(/\d+ \d+\/\d+(?![\d.,])/gu)].length===view.entries.filter(t=>t.mixedJoin).length)
      formula.dataset.source=mixed;
  }
  if(className==='history-formula'){
    formula.setAttribute('aria-label',view.text);
    historySources.set(formula,{view,dom});
  }
  return formula;
}

// History uses the same MathML as the editor. Only horizontal binary
// sequences are split. Fractions, scripts and explicitly grouped blocks
// keep their internal layout.
const historySources=new WeakMap();
const historyLayouts=new WeakMap();

function historySequence(view,dom){
  const blocks=new Map([...nodes.walk(view.tree)].map(block=>[block.id,block]));
  const tokens=new Map(view.map.map(token=>[token.id,token]));
  const operators=new Map([['⇔',0],['⇒',0],['∨',1],['⊕',1],['∧',2],['&',2]]);
  function split(element,kind){
    const block=blocks.get(element.getAttribute('data-block'));
    const token=tokens.get(element.getAttribute('data-unit')?.split(':')[1]);
    if(element.localName==='mo'&&token){
      if(token.role==='comparison'&&kind==='relation')return [{element,priority:3}];
      if(token.role==='logical'&&kind==='collection')return [{element,priority:operators.get(token.char)??0}];
      if(token.role==='operator'&&kind==='binod')return [{element,priority:['+','-','−','±'].includes(token.char)?4:5}];
    }
    if(element.localName!=='mrow'||!block||block.meta.grouped||
        !['expression','binod','relation','collection'].includes(block.kind))return [{element}];
    const children=[...element.children].map(child=>split(child,block.kind));
    if(block.kind==='binod'&&(block.meta.implicit||block.meta.implicitGaps?.length)){
      let operands=0;
      return children.flatMap((parts,index)=>{
        const child=element.children[index];
        if(!blocks.has(child.getAttribute('data-block')))return parts;
        const gap=operands++;
        if(!gap||!block.meta.implicit&&!block.meta.implicitGaps.includes(gap))return parts;
        const dot=math('mo');dot.textContent='·';
        return [{element:dot,priority:5,implicit:true},...parts];
      });
    }
    return children.flat();
  }
  return [...dom.children].flatMap(element=>split(element));
}

function wrapHistoryFormula(formula,width){
  const source=historySources.get(formula);
  if(!source||source.width===width)return;
  source.width=width;
  formula.replaceChildren(source.dom);
  if(source.dom.getBoundingClientRect().width<=width)return;
  const dom=source.view.states&&source.dom.querySelector('mtable[data-logic]')
    ? presentDotchin({},source.view,{linearCollections:true}).dom : source.dom;
  const items=historySequence(source.view,dom),lines=[];
  const measure=math('math',math('mrow'));
  measure.setAttribute('displaystyle','true');
  measure.setAttribute('aria-hidden','true');
  measure.classList.add('history-line','history-measure');
  formula.append(measure);
  const probe=measure.firstElementChild;
  let start=0,previous=null;
  while(start<items.length){
    probe.replaceChildren();
    if(previous)probe.append(previous.element.cloneNode(true));
    const candidates=[];
    let overflow=false;
    for(let i=start;i<items.length;i++){
      const item=items[i],binary=item.priority!==undefined;
      const glyph=item.element.cloneNode(true);
      probe.append(glyph);
      const fits=measure.getBoundingClientRect().width<=width;
      if(item.implicit)glyph.remove();
      if(binary&&i>start)candidates.push({i,priority:item.priority,fits});
      if(!fits&&!item.implicit){overflow=true;if(candidates.length)break;}
      if(overflow&&candidates.length)break;
    }
    const fitting=candidates.filter(point=>point.fits);
    const chosen=overflow
      ? fitting.slice(-3).reduce((best,point)=>!best||point.priority<=best.priority?point:best,null)??candidates[0]
      : null;
    const end=chosen?.i;
    const line=math('math',math('mrow'));
    line.setAttribute('displaystyle','true');
    line.classList.add('history-line');
    const row=line.firstElementChild;
    if(previous)row.append(previous.element.cloneNode(true));
    for(const item of items.slice(start,end===undefined?undefined:end+1)){
      if(!item.implicit||item===items[end])row.append(item.element.cloneNode(true));
    }
    lines.push(line);
    if(end===undefined)break;
    previous=items[end];start=end+1;
  }
  measure.remove();
  if(lines.length<2)return;
  for(const line of lines)line.setAttribute('aria-hidden','true');
  formula.replaceChildren(...lines);
}

function settleHistoryFormulas(panel,layouts){
  for(const formula of panel.querySelectorAll('.formula')){
    const layout=layouts.get(formula)||{formula};
    const size=()=>{const r=rect(formula);return r.width+' '+r.height;};
    if(layout.dom!==formula.firstElementChild||layout.size!==size()||layout.enclosureInk?.some(item=>!item.svg.isConnected)){
      layout.dom=formula.firstElementChild;
      settleEnclosures(layout);
      layout.size=size();
      layouts.set(formula,layout);
    }
  }
}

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
  const contexts=[
    {id:'algebra',label:['','Арифметика и алгебра'],match_domains:['mathematics','algebra','arithmetic']},
    {id:'geometry',label:['','Геометрия'],match_domains:['geometry','graphs']}
  ];
  const ontology=document.querySelector('#role-ontology');
  const loaded=ontology.textContent.trim()?Promise.resolve(JSON.parse(ontology.textContent)):
    fetch(ontology.dataset.src).then(response=>response.json());
  loaded.then(data=>{
    contexts.push(...data.subjects.find(subject=>subject.id==='physics').feed_tags);
    for(const field of fields)field.refreshMenu?.();
  }).catch(()=>{status.hidden=false;status.textContent='Не удалось загрузить разделы физики';});
  const apply=(session,id='')=>{
    const group=contexts.find(row=>row.id===id);
    const domains=(group?.match_domains||(id?[id]:[])).filter(key=>store.catalogue?.domains.includes(key));
    session.setContext({domains,role:id==='algebra'?'arithmetic-algebra':null});
  };
  function availableContexts(field){
    const catalogue=store.catalogue;
    if(!catalogue)return contexts;
    const rows=field.physics.inspect().occurrences.filter(r=>r.kind==='variable'&&!r.ordinary);
    // Unbound letters can still denote any of their registered usages.
    // Mathematical constants and unknown parameters impose no subject.
    const groups=rows.map(r=>{
      const choices=r.selection?[r.selection]:r.candidates.filter(c=>c.kind==='quantity');
      return {symbol:r.symbol,choices,bound:!!r.selection};
    }).filter(g=>g.choices.length&&!g.choices.some(c=>c.quantity_id?.startsWith('M')));
    const matches=equivalence.matchingDomains(field.editor.view().expressionTree,rows,catalogue);
    if(!groups.length&&!matches.size)return contexts;
    return contexts.filter(group=>{
      if(group.id===field.contextId||group.id==='algebra')return true;
      const domains=group.match_domains;
      const permits=id=>catalogue.domainRecords.find(r=>r.id===id)?.path.some(d=>domains.includes(d));
      if(matches.size)return [...matches].some(permits);
      const laws=catalogue.physicalLaws.filter(law=>permits(law.domain));
      return groups.every(({choices,symbol,bound})=>
        choices.some(c=>catalogue.domainScore(c,{domains})>0)||
        laws.some(law=>[law,...(law.forms?.variants||[])].some(form=>
          form.components.some(c=>c.symbol.replace(/_\[([^,\]]+)\]/gu,'_$1')===symbol&&
            (!bound||choices.some(q=>q.quantity_id===c.ref_id&&(!c.usage_id||q.name_id===c.usage_id)))))));
    });
  }
  const setDomain=(field,value,{reset=false}={})=>{
    field.contextId=value;
    field.physicsSession.resetSelections({includeExplicit:reset});apply(field.physicsSession,value);
    field.invalidateProofs();
    if(field.transformationHistory)field.transformationHistory.needsRealign=true;
    field.refreshPhysicsUI?.();refreshMeasurementProjection(field,field.editor.view());field.processTransformation?.({type:'CHECK_HISTORY'});field.refreshTransformationUI?.();field.schedule();syncRestrictionsDock();
  };
  const install=(field,title)=>{
    const panel=el('div','context-popover'),caption=el('div','context-label','Виды заданий'),list=el('div','context-options');
    panel.hidden=true;panel.id='context-'+field.id;panel.setAttribute('role','group');panel.setAttribute('aria-label','Виды заданий для '+field.id);list.setAttribute('role','menu');title.setAttribute('aria-controls',panel.id);title.setAttribute('aria-expanded','false');title.setAttribute('aria-haspopup','menu');
    const autoLabel=el('label','auto-odz-control'),autoCheck=el('input'),autoText=el('span',null,'АвтоОДЗ · принимать новые конструктивные ограничения');
    autoCheck.type='checkbox';autoCheck.checked=field.autoODZ!==false;
    autoCheck.setAttribute('aria-label','АвтоОДЗ для каретки '+field.id);
    autoLabel.append(autoCheck,autoText);
    const legacy=el('button','context-legacy-field','Новое поле с вводом Matchin v48.4');
    legacy.type='button';
    legacy.addEventListener('click',()=>{hide();createField(field.x+28,field.y+70,false,{legacy:true})?.focus();});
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
      const left=parseFloat(field.restrictionsPanel.style.left)||0;
      const w=panel.offsetWidth||340;
      panel.style.left=clamp(left,12,window.innerWidth-w-12)-left+'px';
    };
    const hide=()=>{clearTimeout(openTimer);clearTimeout(closeTimer);pinned=false;panel.hidden=true;title.setAttribute('aria-expanded','false');syncLinked();syncRestrictionsDock();};
    const fill=()=>{
      autoCheck.checked=field.autoODZ!==false;
      list.replaceChildren();
      const roles=field.useRoleMenu();
      panel.setAttribute('aria-label',(roles?'Контекст':'Виды заданий')+' для '+field.id);
      if(roles){
        caption.textContent='Контекст обозначений';
        for(const group of availableContexts(field)){
          const option=el('button','context-option',group.label[1]);
          option.type='button';option.dataset.domain=group.id;
          option.setAttribute('role','menuitemradio');
          option.setAttribute('aria-checked',String(group.id===field.contextId));
          option.addEventListener('click',()=>{
            setDomain(field,field.contextId===group.id?'':group.id);
            hide();title.focus({preventScroll:true});
          });
          list.append(option);
        }
        return;
      }
      const selected=taskControls.selected,checks=[];
      const sync=()=>{
        caption.textContent='Виды заданий · выбрано '+selected.size+' из '+taskControls.total;
        for(const [box,ids] of checks){
          const count=ids.filter(id=>selected.has(id)).length;
          box.checked=count===ids.length;
          box.indeterminate=count>0&&!box.checked;
        }
      };
      const checkbox=(name,ids,scope)=>{
        const box=el('input','task-check');box.type='checkbox';box.setAttribute('aria-label',name);
        checks.push([box,ids]);
        box.addEventListener('change',()=>{
          pinned=true;
          taskControls.choose(scope,box.checked);
        });
        return box;
      };
      field.syncTaskChecks=sync;
      const option=(parent,name,ids,scope)=>{
        const label=el('label','task-option');
        label.append(checkbox(name,ids,scope),name);parent.append(label);
      };
      const groups=taskControls.view.classes;
      option(list,'Все задания',groups.flatMap(group=>group.subclasses.flatMap(sub=>sub.ids)),Object.keys(taskControls.catalog?.grades_by_id||{}));
      for(const group of groups){
        const ids=group.subclasses.flatMap(sub=>sub.ids);
        const row=el('div','task-class'),button=el('button','task-disclosure');
        const text=el('span','task-name',group.name),children=el('div','task-subclasses');
        children.hidden=true;button.type='button';button.setAttribute('aria-expanded','false');
        text.append(el('small','task-count',ids.length+' '+(ids.length===1?'шаблон':ids.length<5?'шаблона':'шаблонов')));
        button.append(text,el('span','task-example',group.example));
        button.addEventListener('click',()=>{
          pinned=true;children.hidden=!children.hidden;
          button.setAttribute('aria-expanded',String(!children.hidden));
        });
        row.append(checkbox(group.name,ids,group.scope),button);
        for(const sub of group.subclasses)option(children,sub.name,sub.ids,sub.scope);
        list.append(row,children);
      }
      sync();
    };
    field.refreshMenu=()=>{if(!panel.hidden)fill();};
    const open=({pin=false}={})=>{
      clearTimeout(closeTimer);
      if(panel.hidden){for(const f of fields)if(f!==field)f.closeContext?.();fill();panel.hidden=false;title.setAttribute('aria-expanded','true');place();}
      if(pin){pinned=true;activate(field);}
      syncLinked();syncRestrictionsDock();
    };
    const scheduleClose=()=>{clearTimeout(openTimer);if(pinned)return;clearTimeout(closeTimer);closeTimer=setTimeout(()=>{if(!pinned&&!hoverTitle)hide();},260);};
    title.addEventListener('click',()=>{
      if(!panel.hidden&&pinned){hide();return;}
      open({pin:true});(list.querySelector('[aria-checked=true]')||list.querySelector('input,button'))?.focus({preventScroll:true});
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
        const items=[...list.querySelectorAll('input,button')].filter(item=>item.offsetWidth),at=items.indexOf(document.activeElement);if(!items.length)return;e.preventDefault();
        items[(at+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus({preventScroll:true});
      }
    });
    field.placeContext=()=>{if(!panel.hidden)place();};
    field.closeContext=()=>{if(!panel.hidden||openTimer)hide();};
  };
  // Capture: секции гасят pointerdown, и обычный обработчик документа клик внутри другой секции не видел.
  document.addEventListener('pointerdown',event=>{if(pausedAt!==null||reference.contains(event.target))return;for(const field of fields)if(!field.restrictionsPanel?.contains(event.target))field.closeContext?.();},true);
  store.subscribe(refresh);refresh();return {apply,setDomain,install,label:id=>contexts.find(group=>group.id===id)?.label[1]};
})();
const valueLabel=record=>typeof record.value==='number'
    ?' ≈ '+String(record.value).replace('.',','):' = '+record.value;
// Keep the canonical symbol in datasets and proof records. Only the label is typeset.
function showIndexedText(node,text){
  if(node.dataset.source===text)return;
  node.dataset.source=text;
  node.replaceChildren();
  let end=0;
  for(const match of text.matchAll(/_(?:\[([^\]]+)\]|([\p{L}\p{M}\p{N}]+))/gu)){
    node.append(text.slice(end,match.index),el('sub','component-index',match[1]??match[2]));
    end=match.index+match[0].length;
  }
  node.append(text.slice(end));
}
const domainDisplay=(()=>{
  restrictionSections.id='component-sections';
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
  const notation=component=>{
    if(!component)return '…';
    if(component.registeredValue&&component.domain!=='∅')return symbol(component)+valueLabel(component.registeredValue);
    return symbol(component)+' ∈ '+intervalText(component);
  };
  const refresh=()=>{
    for(const field of fields){
      const list=field.restrictionsPanel?.dataset.domainView==='list';
      if(field.removed||field.softDeleted)continue;
      const current=field.componentRestrictions,initial=field.initialComponentRestrictions;
      for(const item of field.physicsRows?.children||[]){
        if(!item.domainView){const box=el('div','component-domain'),now=el('div','domain-current'),before=el('del','domain-initial');box.append(now,before);item.append(box);item.domainView={box,now,before};}
        const component=find(current?.components,item),original=find(initial?.components,item),view=item.domainView;
        view.box.hidden=!list;item.children[0].hidden=list;item.children[1].hidden=list;
        const text=notation(component);showIndexedText(view.now,text);
        view.now.title='Текущая ОДЗ '+item.dataset.physicsSymbol+(current?.pending?' · ввод не завершён':'');view.now.setAttribute('aria-label',view.now.title+': '+text);
        const valueRecord=component?.quantityConstraints?.find(c=>c.coefficient_value);
        if(valueRecord)view.now.title+=(siUnit(component)?' · единица:'+siUnit(component):'')+' · '+(valueRecord.coefficient_value.exact?'точное значение СИ':'интервал по зарегистрированной стандартной неопределённости u')+' · '+(valueRecord.coefficient_value.source?.edition||'');
        const old=original?notation(original):'';
        view.before.hidden=!original||old===text;
        if(original){showIndexedText(view.before,old);view.before.title='Исходная ОДЗ первой записи';view.before.setAttribute('aria-label','Исходная ОДЗ '+item.dataset.physicsSymbol+': '+old);}
      }
      field.restrictionsPanel?.classList.toggle('impossible',!!current?.impossible);
    }
  };
  function install(field,panel){
    const toggle=el('button','domain-toggle','ОДЗ');
    const body=field.physicsPanel;
    body.id='components-'+field.id;
    toggle.type='button';toggle.setAttribute('aria-controls',body.id);
    panel.dataset.domainView='row';
    const scroll={row:0,list:0};
    function label(){
      const list=panel.dataset.domainView==='list';
      toggle.textContent=list?'▦':'ОДЗ';
      toggle.title=list?'Показать обозначения':'Показать ОДЗ';
      toggle.setAttribute('aria-label',toggle.title+' · поле '+field.id);
      toggle.setAttribute('aria-pressed',String(list));
    }
    toggle.addEventListener('pointerdown',event=>event.preventDefault());
    toggle.addEventListener('click',()=>{
      const mode=panel.dataset.domainView;
      scroll[mode]=body.scrollTop;
      panel.dataset.domainView=mode==='row'?'list':'row';
      label();refresh();
      body.scrollTop=scroll[panel.dataset.domainView];
    });
    label();panel.append(toggle,body);
  }
  restrictionsDock.refreshDomains=refresh;return {refresh,install};
})();
function installPhysics(field){
  const session=field.editor.registry.semanticProviders?.fis_data?.createSession()||physics.createSession();inputContext.apply(session);
  session.setEducational(!!field.task);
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
    if(field.transformationHistory&&!field.task)field.transformationHistory.needsRealign=true;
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
    const visible=[...symbols.values()],next=JSON.stringify(visible.map(row=>[row.id,row.symbol,row.selection?.key,row.ordinary,row.resolution,row.assumed,!!row.historical,row.candidates.filter(c=>c.kind==='quantity').map(c=>c.key)]));
    if(stamp!==next){
      const focusSymbol=document.activeElement?.dataset.physicsSymbol;stamp=next;rows.replaceChildren();
      for(const row of visible){
        const item=el('div','physics-row'),caption=el('span','physics-symbol'),select=el('select','meaning-select');
        showIndexedText(caption,row.symbol);item.dataset.physicsSymbol=row.symbol;item.dataset.historical=String(!!row.historical);item.dataset.componentLabel=row.symbol+(row.selection?' ('+name(row.selection)+')':'');select.dataset.physicsNode=row.id;select.dataset.physicsSymbol=row.symbol;select.setAttribute('aria-label','Величина '+row.symbol+' в '+field.id);
        const ordinary=el('option','',row.kind==='compound'?'Произведение':'Переменная');ordinary.value='ordinary';select.append(ordinary);
        for(const record of row.candidates.filter(c=>c.kind==='quantity')){const option=el('option','',name(record));option.value=record.key;select.append(option);}
        select.value=row.selection?.kind==='quantity'?row.selection.key:'ordinary';select.title=row.symbol+' — '+(row.selection?.kind==='quantity'?name(row.selection):'переменная');select.dataset.assumed=String(!!row.assumed);
        const control=el('label','meaning-control'),role=el('span','meaning-role',(select.selectedOptions[0]?.textContent||'Переменная')+(row.selection?.registeredValue?valueLabel(row.selection.registeredValue):''));role.setAttribute('aria-hidden','true');control.append(role,select);select.addEventListener('change',()=>choose(row.id,select.value));select.addEventListener('pointerdown',e=>e.stopPropagation());select.addEventListener('keydown',e=>e.stopPropagation());if(row.historical){const remembered=el('span','meaning-control',row.selection?name(row.selection):'Переменная');remembered.title='Компонент сохранён из истории';item.append(caption,remembered);}else item.append(caption,control);rows.append(item);
      }
      if(focusSymbol)[...rows.querySelectorAll('select')].find(n=>n.dataset.physicsSymbol===focusSymbol)?.focus({preventScroll:true});
    }
    panel.hidden=!visible.length;panel.dataset.result=!v.complete||result.criterion.status==='not-run'?'pending':result.criterion.ok?'compatible':'unknown';refreshMeasurementProjection(field,v);syncRestrictionsDock();
  };
  panel.addEventListener('pointerdown',event=>{event.stopPropagation();activate(field);});panel.addEventListener('keydown',event=>event.stopPropagation());
  field.physics={choose,setDomain:(domain,options)=>inputContext.setDomain(field,domain,options),inspect(){return read(field.editor.view());}};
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
// Copy one source per formula, even when its visual layout repeats operators.
function copyHistory(event){
  const selection=getSelection();
  if(!event.clipboardData||!selection.rangeCount||selection.isCollapsed)return;
  const range=selection.getRangeAt(0),panel=event.currentTarget;
  if(!panel.contains(range.commonAncestorContainer))return;
  const whole=range.commonAncestorContainer;
  const formula=(whole.parentElement?.closest('.formula')||whole.closest?.('.formula'));
  if(formula){event.clipboardData.setData('text/plain',formula.dataset.source);event.preventDefault();return;}
  const fragment=range.cloneContents();
  if(!fragment.querySelector('.formula'))return;
  for(const node of fragment.querySelectorAll('.formula'))node.replaceWith(node.dataset.source);
  for(const line of fragment.querySelectorAll('.task-goal,.history-rows,.history-row[data-kind=relation]'))line.after('\n');
  event.clipboardData.setData('text/plain',fragment.textContent.trim());
  event.preventDefault();
}

function installTransformationHistory(field){
  let panel=el('section','history-panel');
  const {root,editor}=field,button=el('button','history-start'),rows=el('div','history-rows'),toggle=el('button','history-toggle'),confirm=el('button','history-toggle history-confirm'),status=el('span','sr-only');
  const captureSnapshot=v=>transformationRecords.snapshot(v,editor.clipboardText?.(0,v.text.length)??v.text);
  button.type='button';button.hidden=true;button.setAttribute('aria-label','Начать историю преобразований');button.setAttribute('aria-pressed','false');panel.hidden=true;panel.setAttribute('aria-label','История преобразований');panel.tabIndex=0;panel.id='history-panel-'+field.id;toggle.type='button';toggle.hidden=true;toggle.setAttribute('aria-controls',panel.id);toggle.innerHTML='<svg viewBox="0 0 12 8" aria-hidden="true"><path d="m2 6 4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';status.setAttribute('role','status');status.setAttribute('aria-live','polite');panel.append(rows);root.append(button,panel,toggle,status);
  confirm.type='button';confirm.hidden=true;confirm.setAttribute('aria-label','Подтвердить преобразование и сохранить новый образец дерева');confirm.title='Подтвердить деревья: размерности, ОДЗ и числовые коэффициенты проверены';confirm.innerHTML='<svg viewBox="0 0 12 8" aria-hidden="true"><path d="m2 4 2.5 2.5L10 1" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';root.append(confirm);
  field.historyStart=button;field.historyPanel=panel;field.historyRows=rows;field.historyToggle=toggle;field.historyConfirm=confirm;field.historyVisible=false;field.transformationHistory=null;
  if(field.task){
    field.taskArchive=el('div','task-archive');field.taskGoal=el('div','task-goal');
    panel.prepend(field.taskArchive,field.taskGoal);
    field.continueHistory=previous=>{
      const completed=el('div','completed-task'),separator=el('div','task-separator');
      separator.setAttribute('role','separator');
      completed.append(previous.taskGoal,previous.historyRows);
      previous.taskArchive.append(completed,separator);
      panel=field.historyPanel=previous.historyPanel;
      field.taskArchive=previous.taskArchive;
      panel.append(field.taskGoal,rows);
    };
  }
  const pending=reason=>({accepted:false,fullyVerified:false,conditional:false,method:null,target:field.transformationHistory?.target||null,factors:['trees','solutionRanges','dimensionalClasses','numericIntegrity'].map(id=>({id,implemented:true,ok:false,status:'not-run',reason}))});
  const settled=v=>!!(v.text&&v.complete&&!v.rejection&&!v.pending&&!v.rollback&&!v.drafts.length);
  let observed=null,decision=null,starting=null,signTimer=null;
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
    clearTimeout(signTimer);
    proofQueue.cancel(field);
    starting=observed=null;
    field.proofPresentation=null;
    setDecision(null);
  };
  const profile=editor.registry===dotchinRegistry||editor.registry===inputRegistry?'fields':editor.registry===measurementRegistry?'legacy':{
    version:editor.registry.version,measurements:editor.registry.measurements,
    blocks:Object.fromEntries(Object.entries(editor.registry.blocks).map(([kind,block])=>[kind,{domainRules:block.domainRules}]))
  };
  const liveHistory=session=>!field.removed&&!field.softDeleted&&field.transformationHistory===session&&!session?.pendingDeletion;
  const historySteps=session=>session.entries.flatMap(entry=>[entry,...transformationRecords.active(entry)]);
  const requestProof=(mode,candidate,complete,historyForJob,keep=()=>true)=>proofQueue.request(field,()=>{
    const session=historyForJob();
    if(session===undefined||!keep()||!liveHistory(session))return null;
    const previous=transformationRecords.latest(session);
    return {
      mode,profile,candidate,complete,reference:session?.entries[0].snapshot.expressionTree||candidate,
      selections:field.physicsSession.selectionState(),
      realign:session?.needsRealign?historySteps(session).map(step=>step.snapshot.expressionTree):null,
      options:{target:session?.target,initialDomain:session?.initialDomain,initialPhysics:session?.initialPhysics,
        initialSemanticDomain:session?.initialSemanticDomain,previousTree:previous?.snapshot.expressionTree,
        previousPhysics:previous?.proof.semanticSnapshot,preservedSemanticDomain:previous?.proof.preservedSemanticDomain,
        autoODZ:field.autoODZ!==false,solutionSets:experimentalSolutionSets==='1'||experimentalSolutionSets!=='0'&&!!field.task}
    };
  });
  const applyReply=(reply,session,input)=>{
    field.physicsSession.restoreSelections(reply.selections);
    if(session?.needsRealign&&reply.anchor){
      Object.assign(session,reply.anchor);
      if(reply.replayed){
        historySteps(session).forEach((step,index)=>{step.proof=reply.replayed[index];});
        session.needsRealign=false;
        session.recordRevision++;
      }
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
    if(toggle.hidden)return;
    if(!panel.hidden){
      // Remember bottom alignment before the input changes the glass depth.
      const pinned=panel.scrollHeight-panel.clientHeight-panel.scrollTop<=2;
      settleHistoryFormulas(panel,historyLayouts);
      const style=getComputedStyle(panel);
      const frameWidth=parseFloat(style.paddingLeft)+parseFloat(style.paddingRight);
      const limit=window.innerWidth-32;
      const depth=field.root.clientHeight;
      panel.style.setProperty('--glass-depth',depth+'px');
      panel.style.maxHeight=3*depth+'px';
      let chain=0,natural=0,group=null;
      for(const row of panel.querySelectorAll('.history-row')){
        const formula=row.querySelector('.history-formula'),source=historySources.get(formula);
        if(source&&source.viewport!==window.innerWidth){
          formula.replaceChildren(source.dom);
          source.natural=source.dom.getBoundingClientRect().width;
          source.viewport=window.innerWidth;
          source.width=null;
        }
        const extra=[...row.children].filter(child=>child!==formula).reduce((sum,child)=>{
          const css=getComputedStyle(child);
          return sum+child.getBoundingClientRect().width+parseFloat(css.marginLeft)+parseFloat(css.marginRight);
        },4);
        if(group!==row.parentNode){natural=Math.max(natural,chain);chain=0;group=row.parentNode;}
        const width=(source?.natural||0)+extra;
        if(row.dataset.kind==='relation'){natural=Math.max(natural,chain,width);chain=0;}
        else chain+=(chain?8:0)+width;
        const equals=row.querySelector('.history-equals');
        wrapHistoryFormula(formula,Math.max(1,limit-frameWidth-20-(equals?equals.offsetWidth+8:0)));
      }
      panel.style.width=Math.max(1,Math.min(limit,Math.ceil(Math.max(natural,chain,...[...panel.querySelectorAll('.task-goal')].map(goal=>goal.offsetWidth))+frameWidth+6)))+'px';
      settleHistoryFormulas(panel,historyLayouts);
      if(pinned||returnToLatest)panel.scrollTop=panel.scrollHeight;
      if(returnToLatest)panel.scrollLeft=0;
      returnToLatest=false;
    }
    const height=panel.hidden?0:panel.offsetHeight-field.root.clientHeight;
    toggle.style.bottom='calc(100% + '+(height+6)+'px)';
  };
  const visibility=()=>{
    const session=field.transformationHistory,show=field.historyVisible;
    const deleting=!!session?.pendingDeletion;
    const opening=panel.hidden&&show&&!!session&&!session.collapsed&&!deleting;
    const view=editor.view(),structure=view.complete?view.tree:(editor.candidateBuilder||editor.builder).top.root;
    button.hidden=!show||deleting||!field.taskRetry&&(field.taskCompleted||!!session&&!historyHasRelation(structure));toggle.hidden=!show||!session||deleting;
    confirm.hidden=!show||field.taskCompleted||!confirmable(session,view);
    panel.hidden=!show||!session||!!session.collapsed||deleting;
    field.root.classList.toggle('history-recording',!!session);field.root.classList.toggle('history-open',!panel.hidden);
    if(session){const expanded=!session.collapsed;toggle.setAttribute('aria-expanded',String(expanded));toggle.setAttribute('aria-label',expanded?'Свернуть историю':'Раскрыть историю');toggle.title=expanded?'Свернуть историю':'Раскрыть историю';}
    if(opening)returnToLatest=true;
  };
  const draw=()=>{
    const v=editor.view(),session=field.transformationHistory;visibility();field.refreshTiles?.(v);field.refreshComponentRestrictions?.(v);
    const failed=decision?.factors.find(f=>!f.ok);
    const mode=field.taskRetry||!session&&!v.text?'task':session?'operation':'start';
    if(button.dataset.mode!==mode){button.dataset.mode=mode;button.innerHTML=mode!=='operation'?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 10 7-10 7Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6-6 6 6 6m6-12 6 6-6 6M3 12h18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';}
    if(mode==='task'&&lesson&&lesson!==field)button.hidden=true;
    const equation=!!systemAutopilot.parts(editor);button.disabled=mode==='task'?!taskControls.ready()||!!v.pending||field.composing||field.taskLaunching:session?!!session.pendingDeletion||!equation||field.operationComposing:!settled(v)||field.composing||field.proofPending||!!starting||!!failed&&failed.status!=='not-run';
    button.setAttribute('aria-pressed',String(!!session));button.setAttribute('aria-label',mode==='task'?'Начать случайное задание':session?(field.operationPanel&&!field.operationPanel.hidden?systemAutopilot.label(editor,true):systemAutopilot.label(editor)):'Старт истории');
    button.title=mode==='task'?(field.taskNotice||'Начать случайное задание'):session?(equation?systemAutopilot.label(editor):'Нужно уравнение или неравенство с одним знаком сравнения'):failed?failed.reason:button.disabled?'Завершите выражение, чтобы начать историю':'Старт истории';
    if(session)button.setAttribute('aria-controls','operation-panel-'+field.id);else button.removeAttribute('aria-controls');
    field.refreshOperationUI?.();
    if(failed&&field.state){field.state.className='state '+(['unknown','not-run'].includes(failed.status)?'wait':'rejected');field.state.title=failed.reason;field.state.setAttribute('aria-label',failed.reason);field.input.setAttribute('aria-invalid',String(!!v.rejection||!field.proofPending&&failed.status!=='not-run'));}
    if(!session){status.textContent=failed?.reason||'';if(!failed&&!v.rejection&&field.state){const message=v.complete?'Выражение подтверждено':'Ожидается завершение';field.state.className='state '+(v.complete?'complete':'wait');field.state.title=message;field.state.setAttribute('aria-label',message);field.input.setAttribute('aria-invalid','false');}return;}
    if(renderedSession!==session||renderedRevision!==(session.recordRevision||0)||rows.children.length!==session.entries.length){
      renderedSession=session;renderedRevision=session.recordRevision||0;
      while(rows.children.length>session.entries.length)rows.lastElementChild.remove();
      for(const [index,entry] of session.entries.entries()){
        const previous=rows.children[index],operations=transformationRecords.active(entry);
        const verified=item=>item.proof.fullyVerified&&!item.proof.domainHistory?.narrowedThisStep;
        const credited=!!(index||operations.length)&&verified(entry)&&operations.every(verified);
        if(previous?.snapshot===entry.snapshot&&previous.lastNotation===operations.at(-1)?.notation){
          previous.classList.toggle('credited',credited);
          continue;
        }
        const row=el('div','history-row'),formula=staticFormula(field,entry.snapshot,'history-formula'),relation=historyHasRelation(entry.snapshot.tree);
        row.dataset.kind=relation?'relation':'expression';
        if(index&&!relation&&!historyHasRelation(session.entries[index-1].snapshot.tree)){
          const equals=el('span','history-equals','=');equals.setAttribute('aria-label','равно');row.append(equals);
        }
        row.setAttribute('aria-label',field.task&&index===0?'Исходная запись':'Запись '+(index+1));
        if(!index&&field.task)formula.dataset.source=entry.snapshot.clipboard;
        formula.title=entry.snapshot.text;formula.firstElementChild.setAttribute('aria-label',entry.snapshot.text);row.append(formula);
        if(entry.proof?.userConfirmation){
          row.dataset.userConfirmed='true';
          row.title='Эта запись подтверждена пользователем; сохранён новый образец дерева';
          row.setAttribute('aria-label','Запись '+(index+1)+': подтверждена пользователем');
          if(index>0&&!session.entries[index-1]?.proof?.userConfirmation)row.dataset.manualBoundary='true';
        }
        row.snapshot=entry.snapshot;row.lastNotation=operations.at(-1)?.notation;
        row.classList.toggle('credited',credited);
        if(operations.length){
          const annotations=el('div','history-operations'),divider=el('span','history-operation-divider','|');divider.setAttribute('aria-hidden','true');annotations.setAttribute('role','group');annotations.setAttribute('aria-label','Операции к обеим частям');annotations.append(divider);
          for(const operation of operations){
            const item=staticFormula(field,operation.notation,'history-operation');
            item.title=operation.notation.text;item.firstElementChild.setAttribute('aria-label',operation.notation.text);annotations.append(item);
          }
          row.append(annotations);
        }
        // Keep assumptions in the proof; do not attach an icon to the history row.
        if(credited&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
          row.classList.add('writing');
          const end=event=>{
            if(event.target!==row)return;
            row.classList.remove('writing');
            row.removeEventListener('animationend',end);
            row.removeEventListener('animationcancel',end);
          };
          row.addEventListener('animationend',end);
          row.addEventListener('animationcancel',end);
        }
        if(previous)previous.replaceWith(row);
        else rows.append(row);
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
      else if((isEditingEvent(event.type)||['CHOOSE','SYSTEM_OPERATION'].includes(event.type))&&!v.rejection)session.suppressRecording=false;
    }
    if(event.type!=='CHECK_HISTORY'&&!undo&&sameView(observed,v))return;
    if(observed?.wholeLine&&event.wholeLine)observed.submitted=true;
    clearTimeout(signTimer);
    const input=observed=observe(v),start=starting;
    input.wholeLine=event.wholeLine;
    if(session&&isEditingEvent(event.type))returnToLatest=true;
    const canRecord=input.ready&&!session?.suppressRecording&&!suppression&&!(event.type==='FOCUS'&&previousRollback);
    const reason=v.rejection?'Правка отклонена редактором':!v.text?'Введите следующее преобразование':'Ожидание завершения выражения';
    setDecision(pending(input.ready?'Проверка эквивалентности…':reason),input.ready);
    if(!v.text){
      field.componentRestrictions=field.initialComponentRestrictions;
      draw();
      return;
    }
    const snapshot=input.ready&&canRecord&&(session||start)?captureSnapshot(v):null;
    const candidate=snapshot?.expressionTree||structuredClone(v.expressionTree);
    const operation=event.type==='SYSTEM_OPERATION'?{
      beforeTree:structuredClone(event.beforeTree),view:transformationRecords.snapshot(event.operationView),details:event.operation
    }:null;
    const history=()=>start?start.session:session;
    // Complete line submissions and operations are ordered steps. Single
    // keystrokes are provisional until the exact input revision is verified.
    const keep=()=>isCurrent(input)||!!snapshot&&!!(operation||input.submitted);
    draw();
    const check=()=>requestProof(input.ready?'check':'inspect',candidate,input.ready,history,keep).then(reply=>{
      const currentHistory=history();
      if(!reply||!liveHistory(currentHistory))return;
      if(!keep())return;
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
    // A plus before an existing operand can still become ± on the next key.
    if(snapshot&&event.text==='+'&&event.origin!=='PASTE')signTimer=setTimeout(check,220);
    else check();
  };
  field.confirmTransformation=async()=>{
    const session=field.transformationHistory,v=editor.view();
    if(!confirmable(session,v))return false;
    const input=observed,snapshot=captureSnapshot(v);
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
    const attempt=starting={session:undefined},input=observed=observe(v),snapshot=field.task
      ?{...transformationRecords.snapshot(v,field.task.structure.replace(/\s+/gu,'')),clipboard:editor.clipboardText(0,v.text.length)}
      :captureSnapshot(v);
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
  panel.addEventListener('copy',copyHistory);
  // Let native wheel, touch, horizontal scrolling and keyboard navigation work.
  panel.addEventListener('pointerdown',e=>e.stopPropagation());
  installBothSidesOperation(field,button);draw();
}
function installBothSidesOperation(field,button){
  const panel=el('section','operation-panel');
  panel.hidden=true;panel.id='operation-panel-'+field.id;panel.setAttribute('aria-label','Операция к обеим частям');field.root.append(panel);field.operationPanel=panel;field.operationComposing=false;
  let clearDraft,refreshDraft=()=>{};
  const surface=createField(0,0,false,{owner:field,host:panel,registry:systemAutopilot.registryFor(field.editor instanceof FieldsEditor?measurementRegistry:field.editor.registry),onEnter:()=>field.applyBothSides(),onEscape:()=>{field.closeOperation();field.focus();},onEdit:()=>{panel.classList.remove('operation-error');panel.querySelector('.operation-message')?.replaceChildren();refreshDraft();}});
  field.operationSurface=surface;field.operationInput=surface.input;field.operationEditor=surface.editor;
  surface.input.id='operation-input-'+field.id;surface.input.setAttribute('aria-label','Оператор и операнд');surface.input.removeAttribute('aria-describedby');
  const mode=el('select','operation-mode'),parameter=el('input','operation-parameter'),caption=el('label','operation-caption');
  const message=el('small','operation-message'),apply=el('button','operation-apply','Применить');
  mode.setAttribute('aria-label','Действие над обеими частями');
  apply.type='button';message.setAttribute('role','status');
  caption.append(parameter);panel.prepend(mode);panel.append(caption,message,apply);
  const names={'power-even':'Чётная степень','power-odd':'Нечётная степень','root-even':'Чётный корень','root-odd':'Нечётный корень',
    reciprocal:'Обратное число',absolute:'Модуль',exponential:'Показательная',logarithm:'Логарифм'};
  let catalogue;
  const refreshModes=()=>{
    const source=systemAutopilot.functions();
    if(mode.options.length&&source===catalogue)return;
    catalogue=source;
    mode.replaceChildren(new Option('+  −  ×  ÷',''));
    for(const id of source?.operation_order||[]){
      const label=source.operations[id].label;
      mode.add(new Option(label+'  '+names[id],id));
    }
  };
  refreshModes();
  const operation=()=>mode.value?{id:mode.value,parameter:parameter.value}:surface.editor;
  refreshDraft=()=>{
    clearDraft?.();clearDraft=null;
    if(panel.hidden||!field.transformationHistory||field.operationComposing)return;
    const trial=new field.editor.constructor({registry:field.editor.registry,fractionShells:field.editor.fractionShells,cache:false});
    try{
      trial.restore(field.editor.snapshot());
      const previous=transformationRecords.latest(field.transformationHistory);
      const raw=surface.editor.view().text;
      const pending=!mode.value&&/^[+*/-]$/.test(raw);
      const result=systemAutopilot.apply(trial,pending?raw+'1':operation(),{domain:previous?.proof.preservedSemanticDomain});
      if(result.ok)clearDraft=dotchinUI.operationDraft(field,trial,result.view,pending?'1':null);
    }finally{trial.dispose?.();}
  };
  const configure=()=>{
    const id=mode.value,degree=id.startsWith('power-')||id.startsWith('root-'),base=['exponential','logarithm'].includes(id);
    surface.root.hidden=!!id;caption.hidden=!degree&&!base;apply.hidden=!id;
    caption.replaceChildren(base?'Основание':id.startsWith('root-')?'Показатель корня':'Показатель',parameter);
    parameter.value=degree&&id.endsWith('-odd')?'3':'2';
    parameter.inputMode=base?'text':'numeric';parameter.maxLength=base?64:24;
    message.textContent=id==='power-even'||id==='absolute'?'Без условий знака возможны лишние решения.':'';panel.classList.remove('operation-error');
    if(!panel.hidden){
      refreshDraft();field.move(field.x,field.y);
      if(!id)surface.focus();
      else if(!caption.hidden){parameter.focus();parameter.select();}
      else apply.focus();
    }
  };
  configure();
  mode.addEventListener('change',configure);
  parameter.addEventListener('input',()=>{refreshDraft();message.textContent='';panel.classList.remove('operation-error');});
  apply.addEventListener('click',()=>field.applyBothSides());
  for(const control of [mode,parameter,apply])control.addEventListener('keydown',event=>{
    event.stopPropagation();
    if(event.isComposing)return;
    if(event.key==='Escape'){event.preventDefault();field.closeOperation();field.focus();}
    if(event.key==='Enter'&&control===parameter){event.preventDefault();field.applyBothSides();}
  });
  field.closeOperation=(clear=false)=>{
    clearDraft?.();clearDraft=null;
    const changed=!panel.hidden;panel.hidden=true;field.root.classList.remove('operation-open');button.setAttribute('aria-expanded','false');if(field.transformationHistory&&!field.transformationHistory.pendingDeletion){button.setAttribute('aria-label',button.title=systemAutopilot.label(field.editor));}
    if(clear){mode.value='';configure();}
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
    if(!mode.value&&!surface.editor.view().text&&!surface.editor.view().rejection){field.closeOperation();field.focus();return true;}
    const beforeTree=field.editor.view().expressionTree;
    clearDraft?.();clearDraft=null;
    const source=operation();
    const previous=transformationRecords.latest(field.transformationHistory);
    const result=systemAutopilot.apply(field.editor,source,{domain:previous?.proof.preservedSemanticDomain});
    field.lastSystemOperation=result;
    if(!result.ok){
      panel.classList.add('operation-error');message.textContent=result.reason;field.move(field.x,field.y);
      if(!mode.value){surface.input.setAttribute('aria-invalid','true');surface.focus();}
      else if(!caption.hidden)parameter.focus();
      return false;
    }
    const operationView=result.notation||surface.editor.view();
    field.anchor=field.head=result.view.caret;field.pin=null;field.preferredX=null;
    field.render();field.processTransformation({type:'SYSTEM_OPERATION',origin:'SYSTEM',beforeTree,operationView,operation:result.operation});field.closeOperation(true);field.focus();return true;
  };
  field.toggleOperation=()=>{
    if(field.taskCompleted||field.operationComposing||field.removed||field.softDeleted||!field.transformationHistory||field.transformationHistory.pendingDeletion||!systemAutopilot.parts(field.editor))return false;
    if(!panel.hidden)return field.applyBothSides();
    refreshModes();field.focus();panel.hidden=false;field.root.classList.add('operation-open');button.setAttribute('aria-expanded','true');button.setAttribute('aria-label',button.title=systemAutopilot.label(field.editor,true));refreshDraft();field.move(field.x,field.y);if(mode.value)mode.focus();else surface.focus();return true;
  };
  panel.addEventListener('mousedown',e=>{if(!e.target.closest('select,input,button,label'))e.preventDefault();});
  panel.addEventListener('pointerdown',e=>{
    e.stopPropagation();if(mode.value||e.button!==0||surface.composing||e.target!==panel)return;
    e.preventDefault();surface.focus();const r=rect(surface.viewport),target=hit(surface,clamp(e.clientX,r.left+1,r.right-1),clamp(e.clientY,r.top+1,r.bottom-1));surface.select(target.position,target.position,target.place);
  });
}

function installComponentRestrictions(field){
  const panel=el('section','component-panel'),title=el('button','component-title');
  panel.dataset.field=String(field.id);if(field.task)panel.dataset.task=field.task.id;title.type='button';panel.append(title);
  const tab=el('button','description-tab');
  tab.type='button';
  tab.addEventListener('pointerdown',event=>event.preventDefault());
  tab.addEventListener('click',()=>field.focus());
  panel.append(tab);
  const heading=el('strong'),subject=el('span','component-subject');
  title.append(heading,subject);
  field.restrictionKind='Выражение ';
  field.useRoleMenu=()=>!field.task&&!!(lesson||field.transformationHistory||field.editor.tokens.length);
  field.relabel=(number=field.number)=>{
    if(!(field.task?field.example:number))return;
    field.number=number;
    const label=field.task?'Пример '+field.example:field.restrictionKind+number;
    const context=field.task?field.topic:inputContext.label(field.contextId)||(field.useRoleMenu()?'Контекст · общий':'Выбор заданий');
    if(heading.textContent!==label||subject.textContent!==context){
      heading.textContent=label;subject.textContent=context;
      tab.textContent=label;tab.title=label+' · '+context;
      panel.setAttribute('aria-label',label+' · '+context);field.refreshMenu?.();
    }
    panel.classList.toggle('current',field.root.classList.contains('active'));
  };
  if(field.task){
    const clock=el('time','example-time');
    clock.setAttribute('aria-label','Время выполнения из 15 минут');clock.title='Лимит — 15 минут';panel.append(clock);
    field.updateClock=()=>{
      const elapsed=Math.max(0,(field.finishedAt??lessonNow())-field.startedAt);
      clock.textContent=statistics.time(Math.floor(elapsed/1000));
      tab.textContent='Пример '+field.example+' · '+clock.textContent;
    };
  }
  panel.addEventListener('pointerenter',()=>field.root.classList.add('description-hover'));
  panel.addEventListener('pointerleave',()=>field.root.classList.remove('description-hover'));
  if(!field.task)domainDisplay.install(field,panel);
  if(!field.staged)restrictionSections.append(panel);
  field.restrictionsPanel=panel;field.restrictionTitle=title;
  inputContext.install(field,title);
  field.refreshComponentRestrictions=v=>{
    const history=field.transformationHistory,latest=history&&!history.pendingDeletion?transformationRecords.latest(history):null,tree=latest?.snapshot.tree||(v.complete?v.tree:(field.editor.candidateBuilder||field.editor.builder).top.root);
    field.restrictionKind=historyHasRelation(tree,true)?'Уравнение ':historyHasRelation(tree)?'Неравенство ':'Выражение ';
    domainDisplay.refresh();syncRestrictionsDock();
  };
  panel.addEventListener('pointerdown',e=>e.stopPropagation());
}
function createField(x,y,permanent=false,options={}){
  const owner=options.owner||null,modern=!owner&&!options.legacy;
  if(!owner&&!options.staged&&!hasFieldSlot())return null;
  const id=owner?'operation-'+owner.id:options.id??++serial,InputEditor=modern?FieldsEditor:Editor,inputProfile=modern&&!options.task&&!inTour?inputRegistry:undefined,
    editor=new InputEditor({registry:options.registry||inputProfile,fractionShells:modern});
  let root=el('section','field');
  const grip=el('button','grip'),viewport=el('div','math-viewport'),content=el('div','math-content'),formula=el('div','formula'),selection=el('div','selection-layer'),caret=el('div','math-caret'),composition=el('span','composition-preview'),input=el('textarea','input-proxy'),choices=el('div','choices'),state=el('span','state'),description=el('span','sr-only');
  root.dataset.field=String(id);root.classList.toggle('dotchin-field',modern);if(options.task)root.dataset.task=options.task.id;root.setAttribute('aria-label',options.task?'Каретка задания':'Математическое поле '+id);grip.type='button';grip.tabIndex=-1;grip.setAttribute('aria-label','Переместить поле');grip.title='Переместить поле';grip.innerHTML='<svg viewBox="0 0 12 20" aria-hidden="true"><g fill="currentColor"><circle cx="3" cy="4" r="1.2"/><circle cx="9" cy="4" r="1.2"/><circle cx="3" cy="10" r="1.2"/><circle cx="9" cy="10" r="1.2"/><circle cx="3" cy="16" r="1.2"/><circle cx="9" cy="16" r="1.2"/></g></svg>';
  input.id='source-'+id;input.rows=1;input.spellcheck=false;input.setAttribute('autocapitalize','off');input.setAttribute('autocomplete','off');input.setAttribute('autocorrect','off');input.setAttribute('aria-label','Ввод выражения '+id);description.id='expression-'+id;input.setAttribute('aria-describedby',description.id);state.setAttribute('role','status');choices.setAttribute('role','group');choices.setAttribute('aria-label','Допустимые роли символа');
  caret.setAttribute('aria-hidden','true');
  content.append(selection,formula,caret,composition,input);viewport.append(content);

  if(owner){root.className='operation-surface';root.append(viewport,description);options.host.append(root);}else{root.append(grip,viewport,state,description);if(!modern)root.append(choices);if(!options.staged)workspace.append(root);}
  let selectionListener=null;
  const field={id,editor,root,grip,viewport,content,formula,selection,caret,composition,input,choices,state,description,permanent,task:options.task,staged:!!options.staged,autoODZ:true,x,y,anchor:0,head:0,pin:null,lastPoint:null,layout:null,units:[],syncing:false,composing:false,compositionBefore:null,removed:false,raf:0,preferredX:null,zones:[],owner,showEmptyTree:!!owner};if(!owner&&!field.staged)fields.push(field);
  const range=()=>[Math.min(field.anchor,field.head),Math.max(field.anchor,field.head)];
  const direction=()=>field.head<field.anchor?'backward':field.head>field.anchor?'forward':'none';
  const makeSelection=()=>modern?installSelectionActions(field,{
    isActive:()=>active===field,
    isBusy:()=>field.taskCompleted||gesture?.field===field||drag?.field===field,
    bottomLimit:workspaceHeight
  }):(_,start,end)=>paintSymbolSelection(field,active===(owner||field)?start:0,active===(owner||field)?end:0,null);
  let paintSelection=makeSelection();
  const updateSelection=v=>{
    const backward=v.selectionBackward??(field.head<field.anchor);
    field.anchor=backward?v.selectionEnd:v.caret;
    field.head=backward?v.caret:v.selectionEnd;
  };
  field.move=(left,top)=>{
    if(owner){owner.move(owner.x,owner.y);return;}
    if(field.staged)return;
    const panel=field.historyPanel,visible=panel&&!panel.hidden,operation=field.operationPanel,side=operation&&!operation.hidden?operation.offsetWidth+8:0,bottom=field.historyConfirm&&!field.historyConfirm.hidden?field.historyConfirm.offsetHeight+6:0,height=Math.max(root.offsetHeight+bottom,operation&&!operation.hidden?operation.offsetHeight:0),maxY=Math.max(8,workspaceHeight()-height-8);let minY=reference.getBoundingClientRect().bottom+10,width=root.offsetWidth+side;
    field.layoutHistory?.();
    if(field.task&&drag?.field!==field){
      left=(window.innerWidth-root.offsetWidth)/2;
      top=(workspaceHeight()-root.offsetHeight)/2;
    }
    field.x=clamp(left,8,Math.max(8,window.innerWidth-width-8));field.y=clamp(top,minY,maxY);root.style.left=field.x+'px';root.style.top=field.y+'px';
    if(field.tiles&&!field.tiles.hidden){
      const above=field.y-minY-12,below=workspaceHeight()-field.y-root.offsetHeight-20;
      const flip=below<320&&above>below;
      field.tiles.classList.toggle('above',flip);
      field.tiles.style.maxHeight=Math.max(54,flip?above:below)+'px';
    }
    if(visible){
      const half=panel.offsetWidth/2,center=clamp(field.x+root.offsetWidth/2,half+8,window.innerWidth-half-8);
      const offset=center-field.x-root.clientLeft+'px';
      panel.style.left=offset;
      panel.style.setProperty('--glass-left',(panel.offsetWidth/2-center+field.x+root.clientLeft)+'px');
      panel.style.setProperty('--glass-width',root.clientWidth+'px');
    }
    if(field.operationSurface)field.operationSurface.layout=null;
    if(!drag)alignDescriptions();
  };
  field.paint=(reveal=false,v=null)=>{
    if(field.removed||field.softDeleted)return;
    if(field.column)return field.paintColumn(reveal);
    v??=editor.view();
    const [start,end]=range(),base=rect(content),p=caretPoint(field,field.head,v);
    if(p.place&&!p.structural)field.pin=pinOf(p.place);
    field.lastPoint={x:p.x-base.left,y:p.y-base.top+p.height/2};
    selection.replaceChildren();
    paintSelection(v,start,end,base);
    const height=p.height,top=p.y-base.top;
    caret.hidden=active!==(owner||field)||start!==end||document.activeElement!==input;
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
    Object.assign(composition.style,{left:p.x-base.left+'px',top:top+'px'});
    if(reveal){const vr=rect(viewport);if(p.x<vr.left+12)viewport.scrollLeft-=vr.left+12-p.x;else if(p.x>vr.right-16)viewport.scrollLeft+=p.x-vr.right+16;if(p.y<vr.top+8)viewport.scrollTop-=vr.top+8-p.y;else if(p.y+height>vr.bottom-8)viewport.scrollTop+=p.y+height-vr.bottom+8;}
    field.positionPhysicsChoices?.();
    if(!choices.hidden&&!modern){
      const r=rect(root);
      choices.style.left=clamp(p.x-r.left,8,Math.max(8,root.offsetWidth-80))+'px';
      choices.style.top=Math.max(0,p.y-r.top-choices.offsetHeight-8)+'px';
    }
    if(!field.composing){field.syncing=true;try{if(input.value!==v.text)input.value=v.text;if(input.selectionStart!==start||input.selectionEnd!==end||input.selectionDirection!==direction())input.setSelectionRange(start,end,direction());}finally{field.syncing=false;}}
  };
  field.schedule=(reveal=false)=>{if(field.removed||field.softDeleted)return;if(field.raf)cancelAnimationFrame(field.raf);field.raf=requestAnimationFrame(()=>{field.raf=0;field.paint(reveal);});};
  field.render=(action,v=null)=>{
    if(field.removed||field.softDeleted)return;
    v??=editor.view();
    if(field.column)return field.renderColumn();
    field.showConditions?.(v.conditions);
    if(field.renderRevision!==v.revision)taps.reset();
    const same=v.complete&&field.renderComplete&&v.revision===field.renderRevision&&v.text===field.renderText;
    if(!same){field.cancelObjectDrag?.();field.dismissSelectionDraft?.();field.unwrap?.();}
    const before=same?null:visualSnapshot(field);
    if(!same){
      const view=presentation(field,v);
      formula.replaceChildren(view.dom);field.units=view.units;field.zones=view.zones||[];
      settleEnclosures(field);if(modern)wrapField(field,v);field.layout=null;
    }
    field.renderRevision=v.revision;field.renderComplete=v.complete;field.renderText=v.text;
    field.refreshPhysicsUI?.(v);
    root.classList.toggle('empty',!v.text);root.classList.toggle('waiting',!v.complete);
    description.textContent=v.text?(v.fractionShells?editor.clipboardText(0,v.text.length):v.text):'Пустое выражение';
    choices.replaceChildren();for(const d of v.drafts)for(const o of d.choices||[]){const b=el('button','choice',o.label);b.type='button';b.dataset.choose=d.token.id;b.dataset.law=o.law;b.dataset.owner=o.owner;b.title=d.reason;choices.append(b);}for(const option of v.states?(v.pending?.choices||[]).map(o=>({...o,id:v.pending.id})):(v.argumentChoices||[])){const button=el('button','choice',option.label);button.type='button';button.dataset.choose=option.id;if(option.owner)button.dataset.owner=option.owner;button.dataset.law=option.law;choices.append(button);}choices.hidden=!choices.children.length;
    const message=v.rejection?`Правка отклонена: ${v.rejection.reason}`:v.pending?'Выберите допустимую роль символа':v.rollback?'Незавершённая правка':v.complete?'Выражение подтверждено':'Ожидается завершение';state.className='state '+(v.rejection?'rejected':v.complete?'complete':'wait');state.title=message;state.setAttribute('aria-label',message);input.setAttribute('aria-invalid',String(!!v.rejection));if(owner)root.classList.toggle('rejected',!!v.rejection);
    if(!owner)hint.hidden=fields.length>1||fields.some(f=>f.editor.tokens.length);field.refreshTransformationUI?.();field.move(field.x,field.y);field.paint(false,v);if(!same&&!field.committingPreview&&!field.unwrap)transitionVisuals(field,before,action);field.schedule(true);
  };
  field.act=(event,template=null)=>{
    if(field.column||field.removed||field.softDeleted||field.taskCompleted&&event.type!=='FOCUS')return;
    if(event.text!=null){const text=clean(event.text);if(event.text.length&&!text){field.paint();return;}event={...event,text};}
    if(event.type==='REPLACE')event={...event,wholeLine:event.start===0&&event.end===editor.projection().text.length};
    const inserting=!!event.text,known=inserting?new Set(editor.tokens.map(t=>t.id)):null;
    try{
      if(event.type==='SPATIAL')field.preferredX??=field.lastPoint?.x??null;
      else field.preferredX=null;
      let v=template?editor.replace(event.start,event.end,event.text,'PASTE',null,template):editor.dispatch(event);
      if(inserting&&modern&&!v.spatial&&!v.fractionAddress&&!v.rejection){
        const edge=v.fractionRoute.points.filter(a=>a.edge==='after'&&a.position===v.caret).at(-1);
        if(edge)v=editor.dispatch({type:'FRACTION_FOCUS',key:edge.key});
      }
      updateSelection(v);field.pin=null;
      field.animateCaret=['SPATIAL','FRACTION_DELETE','ROOT_DEGREE_EXIT','ROOT_HORIZONTAL'].includes(event.type);
      if(inserting){
        const fresh=v.map.findLast(m=>!known.has(m.id));
        if(fresh&&fresh.end===field.head)field.pin={position:fresh.end,hug:{start:fresh.start,end:fresh.end}};
      }
      root.classList.remove('fatal');root.removeAttribute('data-error');field.render(event.type,v);
      field.processTransformation?.(event);options.onEdit?.(event);
    }catch(err){console.error(err);root.classList.add('fatal');root.dataset.error='Ошибка обработки правки. Отмените последнее действие.';field.paint();}
  };
  field.select=(anchor,head,place=null,structural=true)=>{
    if(field.removed||field.softDeleted)return;
    const {text}=editor.projection();
    anchor=clamp(anchor,0,text.length);head=clamp(head,0,text.length);
    if(!isSymbolOffset(text,anchor)||!isSymbolOffset(text,head)){field.paint();return;}
    const previous=field.head,collapsed=anchor===head;
    const hint=modern&&structural&&collapsed?focusHintForPlace(field,head,place):null;
    let v,focused=false;
    if(modern&&collapsed&&structural&&place?.fraction){
      v=editor.dispatch({type:'FRACTION_FOCUS',key:place.fraction.key});field.animateCaret=true;
    }else if(collapsed&&structural&&(head!==editor.caret||editor.selectionEnd!==head||hint||editor.fractionAddress?.())){
      v=editor.dispatch({type:'FOCUS',position:head,hint});focused=true;
    }else if(modern){
      v=editor.dispatch({type:'SELECT',start:Math.min(anchor,head),end:Math.max(anchor,head),backward:head<anchor});
    }else{
      editor.caret=Math.min(anchor,head);editor.selectionEnd=Math.max(anchor,head);
      field.anchor=anchor;field.head=head;
    }
    if(v)updateSelection(v);
    field.pin=place?.position===field.head?pinOf(place):null;
    if(v&&(v.revision!==field.renderRevision||!v.complete&&previous!==field.head))field.render(null,v);
    else field.paint(true,v);
    if(focused)field.processTransformation?.({type:'FOCUS'});
  };
  field.focus=()=>{if(field.removed||field.softDeleted)return;activate(owner||field);input.focus({preventScroll:true});field.paint(true);};
  field.destroy=(retain=false)=>{
    if(field.removed)return;field.removed=true;clearTimeout(field.taskTimer);clearTimeout(field.deadlineTimer);field.invalidateProofs?.();if(field.raf){cancelAnimationFrame(field.raf);field.raf=0;}
    if(selectionListener)document.removeEventListener('selectionchange',selectionListener);
    if(gesture?.field===field)gesture=null;
    rootEvents.abort();
    if(!retain){
      root.remove();
      field.taskArchive?.replaceChildren();
      field.historyRows?.replaceChildren();
    }
    field.restrictionsPanel?.remove();const at=fields.indexOf(field);if(at>=0)fields.splice(at,1);
    field.closeOperation?.(true);field.operationSurface?.destroy();field.operationEditor=null;field.operationPanel?.replaceChildren();field.lastSystemOperation=null;field.transformationHistory=null;formula.replaceChildren();choices.replaceChildren();input.value='';composition.textContent='';field.units=[];field.pin=null;field.lastPoint=null;field.layout=null;field.compositionBefore=null;field.composing=false;
    if(lesson===field){lesson=null;if(!retain)refreshLaunchers();}
    if(!owner&&!field.staged&&!retain)alignDescriptions();
    editor.dispose();field.editor=null;field.componentRestrictions=null;syncRestrictionsDock();if(active===field)active=null;
    hint.hidden=fields.some(f=>f.editor.view().text)||fields.length>1;
  };
  field.remove=()=>{if(permanent||field.removed||field.softDeleted||field.transformationHistory?.entries.length)return;field.destroy();};
  let nativeBefore=null, compositionCommitted=false, blurAfterComposition=false;
  const readSelection=()=>({text:editor.projection().text,start:input.selectionStart,end:input.selectionEnd});
  const replace=(text,origin='USER',[start,end]=range())=>field.act({type:'REPLACE',start,end,text,origin});
  field.insertSymbol=text=>replace(text);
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
    const {text,map:entries}=editor.projection();
    if(delta<0){let i=entries.findLastIndex(m=>m.end<=position);if(i<0)return 0;const word=isWord(entries[i].char);while(i>0&&word&&isWord(entries[i-1].char))i--;return entries[i].start;}
    let i=entries.findIndex(m=>m.start>=position);if(i<0)return text.length;const word=isWord(entries[i].char);while(i<entries.length-1&&word&&isWord(entries[i+1].char))i++;return entries[i].end;
  };
  const moveKey=e=>{
    const [start,end]=range(),key=e.key,delta=key==='ArrowLeft'?-1:1;let target,place=null;
    if(key==='Home'||key==='End')target=key==='Home'?0:editor.view().text.length;
    else if((key==='ArrowLeft'||key==='ArrowRight')&&start===end&&!e.shiftKey&&!e.metaKey&&!e.ctrlKey&&!e.altKey){
      const direction=delta<0?'left':'right';
      if(modern&&editor.rootHorizontal(direction)){e.preventDefault();field.act({type:'ROOT_HORIZONTAL',direction});return true;}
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
    const type=collapsed&&editor.fractionAddress?.()?'FRACTION_DELETE':'DELETE';
    field.act({type,start,end,direction:backward?'backward':'forward'});
  };
  const settleBlur=()=>queueMicrotask(()=>{
    if(pausedAt!==null||document.activeElement===reference||owner||field.removed||field.softDeleted||document.activeElement?.closest('.symbol-library')||root.contains(document.activeElement)||field.restrictionsPanel?.contains(document.activeElement)||drag?.field===field||field.composing)return;
    field.act({type:'FOCUS',position:field.head,exit:true});if(active===field)active=null;root.classList.remove('active');field.setHistoryVisible?.(false);field.paint();
    if(!editor.tokens.length&&!permanent&&!field.transformationHistory?.entries.length)field.remove();
  });
  const rootEvents=new AbortController();
  const listen=(name,fn)=>root.addEventListener(name,fn,{signal:rootEvents.signal});
  const bindRoot=()=>{
    if(!owner)listen('focusout',e=>{
      if(root.contains(e.relatedTarget)||field.restrictionsPanel?.contains(e.relatedTarget))return;
      if(field.composing)blurAfterComposition=true;
      else settleBlur();
    });
    // Restore reference input on the carriage margins. Controls keep their own actions.
    listen('mousedown',e=>{if(!e.target.closest('button,select,.history-panel,.operation-panel'))e.preventDefault();});
    listen('pointerdown',e=>{
      if(e.button!==0||field.composing||field.removed||field.softDeleted||e.target.closest('button,select,.math-viewport,.history-panel')||(!owner&&e.target.closest('.operation-panel')))return;
      e.preventDefault();field.focus();const r=rect(viewport),target=hit(field,clamp(e.clientX,r.left+1,r.right-1),clamp(e.clientY,r.top+1,r.bottom-1));
      field.select(target.position,target.position,target.place);
    });
  };
  bindRoot();
  // Admission runs offscreen. Keep the mounted carriage and scroll surface alive.
  field.mountTask=previous=>{
    const staged=root;
    if(previous.task)field.continueHistory(previous);
    previous.destroy(true);
    root=field.root=previous.root;
    for(const node of [...root.children])if(node!==field.historyPanel)node.remove();
    root.className=staged.className;
    root.dataset.task=field.task.id;
    root.setAttribute('aria-label',staged.getAttribute('aria-label'));
    for(const child of [...staged.children]){
      if(child.matches('.selection-actions,.wrap-outline')||previous.task&&child.classList.contains('history-panel'))continue;
      root.append(child);
    }
    bindRoot();
    paintSelection=makeSelection();
  };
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
      e.preventDefault();deleteInput(type.includes('Backward'),type.includes('Word')?'word':type.includes('Line')?'line':'symbol');return;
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
    e.preventDefault();
    const text=e.clipboardData.getData('text/plain');
    const matches=modern&&[...text.matchAll(/(?<![\d.,])(\d+) (\d+\/\d+)(?![\d.,])/gu)];
    if(!matches?.length||text.length>editor.registry.limits.symbols||/[\r\n\t]/u.test(text))return replace(text,'PASTE');
    // Build the fraction first, just as when the whole part is typed in front.
    const tokens=[],append=value=>tokens.push(...Array.from(value,c=>editor.fresh(c,'PASTE')));
    let offset=0;
    for(const match of matches){
      const fraction=new FieldsEditor({registry:editor.registry,fractionShells:true});
      try{
        const view=fraction.dispatch({type:'INSERT',text:match[2],origin:'PASTE'});
        if(!view.complete||view.rejection)return replace(text,'PASTE');
        append(text.slice(offset,match.index)+match[1]);
        tokens.push({...editor.fresh('*','AUTO'),fractionJoin:true},...view.entries);
        offset=match.index+match[0].length;
      }finally{fraction.dispose();}
    }
    append(text.slice(offset));
    const [start,end]=range();
    field.act({type:'REPLACE',start,end,text:tokens.map(t=>t.char).join(''),origin:'PASTE'},tokens);
  });
  for(const name of ['copy','cut'])input.addEventListener(name,e=>{
    const [start,end]=range();
    if(field.composing||start===end||!e.clipboardData)return;
    e.preventDefault();
    e.clipboardData.setData('text/plain',editor.clipboardText?.(start,end)??editor.projection().text.slice(start,end));
    if(name==='cut')field.act({type:modern?'DELETE_SELECTION':'DELETE',start,end});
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
    if(!command&&!e.altKey&&!e.shiftKey&&['Backspace','Delete'].includes(e.key)&&field.anchor===field.head&&editor.fractionAddress?.()){
      e.preventDefault();deleteInput(e.key==='Backspace','symbol');return;
    }
    if(modern&&!command&&!e.altKey&&!e.shiftKey&&['ArrowUp','ArrowDown'].includes(e.key)){
      if(dotchinUI.moveCollectionRow(field,e))return;
      e.preventDefault();field.act({type:'SPATIAL',direction:e.key==='ArrowUp'?'up':'down',repeat:e.repeat});return;
    }
    if(moveKey(e))return;
    if(e.key==='Escape'&&owner){e.preventDefault();options.onEscape?.();}
    else if(e.key==='Escape'){
      e.preventDefault();
      const v=editor.view();
      if(v.pending||v.rejection||v.drafts.length)field.act({type:modern?'CLEAR_REJECTION':'CANCEL_PENDING'});
      else input.blur();
    }
    else if(e.key==='Enter'){e.preventDefault();if(owner)options.onEnter?.();else input.blur();}
  });
  field.installArithmetic=()=>{
    if(!modern||field.openColumn)return;
    dotchinUI.installColumnMode(field,rootEvents.signal);
    dotchinUI.installSymmetricActions(field,text=>systemAutopilot.parse(text));
  };
  if(!field.staged)field.installArithmetic();
  if(modern)installObjectDrag(field,viewport);
  viewport.addEventListener('pointerdown',e=>{
    if(e.button!==0||field.composing||e.target.closest('[data-physics-node]'))return;e.preventDefault();const target=hit(field,e.clientX,e.clientY);field.focus();
    const anchor=e.shiftKey?field.anchor:target.position;gesture={field,id:e.pointerId,anchor,place:target.place};field.select(anchor,target.position,target.place);viewport.setPointerCapture(e.pointerId);
  });
  viewport.addEventListener('pointermove',e=>{
    if(gesture?.field!==field||gesture.id!==e.pointerId)return;e.preventDefault();const r=rect(viewport);if(e.clientX<r.left+14)viewport.scrollLeft-=12;else if(e.clientX>r.right-14)viewport.scrollLeft+=12;
    const target=hit(field,e.clientX,e.clientY,gesture.place);gesture.place=target.place;field.select(gesture.anchor,target.position,target.place,false);
  });
  const endSelection=e=>{if(gesture?.field!==field||gesture.id!==e.pointerId)return;gesture=null;if(viewport.hasPointerCapture(e.pointerId))viewport.releasePointerCapture(e.pointerId);field.paint();};
  viewport.addEventListener('pointerup',endSelection);viewport.addEventListener('pointercancel',endSelection);viewport.addEventListener('lostpointercapture',endSelection);
  viewport.addEventListener('dblclick',e=>{
    if(e.target.closest('[data-physics-node]'))return;e.preventDefault();const target=unitAt(field,e.clientX,e.clientY),entries=editor.view().map,t=target&&entries.find(m=>m.start>=target.start&&m.end<=target.end);if(!t)return;
    let a=entries.indexOf(t),b=a;
    if(isWord(t.char)){while(a>0&&isWord(entries[a-1].char))a--;while(b<entries.length-1&&isWord(entries[b+1].char))b++;}
    field.select(entries[a].start,entries[b].end,null,false);
  });
  viewport.addEventListener('scroll',()=>field.schedule());
  choices.addEventListener('pointerdown',e=>{if(e.target.closest('[data-choose]'))e.preventDefault();});
  choices.addEventListener('click',e=>{const b=e.target.closest('[data-choose]');if(!b)return;field.act({type:'CHOOSE',id:b.dataset.choose,law:b.dataset.law,owner:b.dataset.owner});field.focus();});
  const taps=gripTaps(field);
  grip.addEventListener('pointerdown',e=>{if(e.button!==0||drag||gesture||field.composing||field.operationComposing||field.softDeleted||field.removed)return;e.preventDefault();field.focus();drag={...taps.begin(),field,id:e.pointerId,px:e.clientX,py:e.clientY,x:field.x,y:field.y};root.classList.add('dragging');grip.setPointerCapture(e.pointerId);deletion.begin(e);});
  grip.addEventListener('pointermove',e=>{if(drag?.field!==field||drag.id!==e.pointerId)return;e.preventDefault();deletion.move(e);});
  grip.addEventListener('pointerup',e=>{
    const tap=drag;
    deletion.end(e);
    if(tap?.field===field&&tap.id===e.pointerId)taps.finish(tap);
  });
  grip.addEventListener('pointercancel',e=>deletion.end(e,true));
  grip.addEventListener('lostpointercapture',e=>deletion.end(e,true));
  if(!owner){if(!field.task)installTiles(field);installPhysics(field);installTransformationHistory(field);installComponentRestrictions(field);}field.render();if(!owner&&!field.staged)alignDescriptions();return field;
}

function installTiles(field){
  const grid=el('div','task-tiles');
  grid.setAttribute('role','group');
  grid.setAttribute('aria-label','Темы заданий');
  field.tiles=grid;
  field.root.append(grid);
  grid.addEventListener('pointerdown',e=>{e.stopPropagation();if(e.pointerType==='mouse')e.preventDefault();});
  field.refreshTiles=v=>{
    const {catalog,selected,view}=taskControls;
    grid.hidden=!!(lesson||v.text||field.transformationHistory||!catalog||field.composing);
    if(grid.hidden)return;
    if(field.tileView!==view){
      field.tileView=view;
      grid.replaceChildren();
      for(const {label,ids,scope} of view.tiles){
        const tile=el('button','task-tile',label);
        tile.type='button';
        tile.addEventListener('click',e=>{
          e.stopPropagation();
          const on=ids.every(id=>selected.has(id));
          taskControls.choose(scope,!on);
        });
        grid.append(tile);
      }
      const empty=el('span','task-empty','Нет доступных выбранных заданий');
      empty.setAttribute('role','status');
      grid.prepend(empty);
    }
    grid.firstElementChild.hidden=selected.size>0;
    view.tiles.forEach(({ids},i)=>{
      const count=ids.filter(id=>selected.has(id)).length;
      grid.children[i+1].setAttribute('aria-pressed',count===ids.length?'true':count?'mixed':'false');
      grid.children[i+1].disabled=!!field.taskLaunching;
    });
  };
}

const taskControls=(()=>{
  let catalog=null,lastError='';
  let school,view={weights:new Map(),tiles:[],classes:[]};
  const selected=new Set(),disabled=new Set();
  function choose(scope,enabled){
    for(const id of scope){
      if(enabled)disabled.delete(id);else disabled.add(id);
      if(enabled&&view.weights.has(id))selected.add(id);else selected.delete(id);
    }
    for(const field of fields){
      field.syncTaskChecks?.();
      field.refreshTransformationUI?.();
      if(selected.size)resume(field);
    }
  }
  function update(grade){
    if(!catalog)return;
    view=tasks.available(catalog,grade,school);
    selected.clear();
    for(const id of view.weights.keys())if(!disabled.has(id))selected.add(id);
    for(const field of fields){
      field.refreshMenu?.();field.refreshTransformationUI();field.move(field.x,field.y);
      if(selected.size)resume(field);
    }
  }
  educationProfile.subscribe(update);
  const ready=()=>!!catalog&&!!physics.store.catalogue&&selected.size>0;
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
    if(field.task.goal.prompt){
      field.taskGoal.append(el('span','task-instruction',field.task.goal.prompt));
      field.taskGoal.title=field.task.goal.prompt;
      return;
    }
    if(field.task.goal.type==='solution_set'){
      const prompt={IN011:'Решите систему неравенств',IN012:'Решите совокупность неравенств'}[field.task.id]||'Решите неравенство';
      field.taskGoal.append(el('span','task-instruction',prompt));
      field.taskGoal.title='Запишите множество решений через границы или принадлежность';
      return;
    }
    const goal=field.task.goal,formula=staticFormula(field,goal.view,'goal-formula');
    for(const symbol of formula.querySelectorAll('mi'))if(symbol.textContent===goal.marker)symbol.textContent='?';
    formula.firstElementChild.setAttribute('aria-label',goal.structure);
    const id=field.task.id;
    const prompt=({
      EX003:'Сократите дробь',EX004:'Приведите подобные слагаемые',
      EX005:'Раскройте скобки',EX006:'Вынесите общий множитель',
      EX007:'Раскройте скобки',EX008:'Раскройте скобки',
      EX019:'Объедините логарифмы',EX020:'Объедините логарифмы',
      EX021:'Внесите множитель под логарифм',EX022:'Перейдите к основанию 10',
      V001:'Запишите систему по теореме Виета'
    })[id]||(id.startsWith('EQ')?'Решите уравнение':goal.structure.trim()==='?'?'Найдите значение':'Упростите выражение');
    formula.dataset.source=goal.structure;
    field.taskGoal.append(el('span','task-instruction',prompt),' ',formula);
    field.taskGoal.title=tasks.describe(goal);
  }
  async function start(selection,random=Math.random,previous=null){
    if(launching||(lesson&&lesson!==previous)||(!previous&&!hasFieldSlot()))return null;
    if(previous&&(previous.removed||previous.softDeleted||previous.taskLaunching||
      !(previous.taskCompleted||!previous.transformationHistory&&!previous.editor.view().text)))return null;
    const revision=previous?.editor.view().revision;
    const canMount=()=>!previous?hasFieldSlot():!previous.removed&&!previous.softDeleted&&drag?.field!==previous&&
      (previous.taskCompleted||!previous.composing&&!previous.transformationHistory&&
        previous.editor.view().revision===revision&&!previous.editor.view().text);
    launching=true;
    if(previous){previous.taskLaunching=true;previous.refreshTransformationUI();}
    try{
      if(!catalog||!physics.store.catalogue)throw Error('Справочники заданий ещё недоступны');
      if(!selection&&!selected.size){
        report(previous,'Нет доступных выбранных заданий');
        return null;
      }
      // Exact IDs are reserved for reproducible low-level tests.
      const options=selection?.id?selection:{...selection,weights:view.weights,
        ids:[...selected].filter(id=>!selection?.ids||selection.ids.includes(id))};
      const row=tasks.select(catalog,options,random);
      let error;
      for(let attempt=0;attempt<8&&canMount();attempt++){
        let next;
        try{
          const sourceCatalogue=physics.store.catalogue;
          next=createField(previous?.x??20,previous?.y??120,previous?.permanent,{
            id:previous?.id,task:tasks.generate(row,random),staged:true
          });
          const view=tasks.importTask(next.editor,next.task.structure);
          next.anchor=next.head=view.caret;
          const accepted=await next.startTransformationHistory();
          if(!canMount()||(!selection?.id&&!selected.has(row.id))){next.destroy();return null;}
          if(sourceCatalogue!==physics.store.catalogue)throw Error('Справочники обновились');
          if(!accepted)throw Error(next.state.title||'Исходная запись не подтверждена');
          const first=next.transformationHistory.entries[0];
          if(!first.proof.fullyVerified)throw Error('Исходная запись требует дополнительных условий');
          if(goalMatches(next,first))throw Error('Исходная запись уже удовлетворяет цели');
          next.editor.history.length=0;
          next.editor.future.length=0;
        }catch(failure){
          next?.destroy();error=failure;if(row.profile&&!next)break;continue;
        }
        const focused=!previous||active===previous;
        const index=previous?fields.indexOf(previous):fields.length;
        restrictionSections.insertBefore(next.restrictionsPanel,previous?.restrictionsPanel||null);
        if(previous)next.mountTask(previous);
        else workspace.append(next.root);
        next.staged=false;next.installArithmetic();fields.splice(index,0,next);
        lesson=next;
        next.example=completedExamples+1;
        next.topic=catalog.classes.find(c=>c.subclasses.some(group=>group.ids.includes(row.id)))?.name||row.id;
        next.startedAt=lessonNow();next.updateClock();
        next.deadlineTimer=setTimeout(checkDeadline,statistics.limit);
        lastError='';
        displayGoal(next);
        next.setHistoryVisible(focused);
        next.render();
        syncRestrictionsDock();
        refreshLaunchers();alignDescriptions();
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
      launching=false;
      if(previous&&!previous.removed){
        previous.taskLaunching=false;
        if(!previous.softDeleted){previous.refreshTransformationUI();resume(previous);}
      }
    }
  }
  function resume(field){
    if(pausedAt!==null||!selected.size||!field.taskCompleted||field.taskTimer||field.taskRetry||field.taskLaunching||field.removed||field.softDeleted||drag?.field===field)return;
    field.taskTimer=setTimeout(()=>{
      field.taskTimer=null;
      if(!field.removed&&!field.softDeleted&&drag?.field!==field)start(undefined,Math.random,field);
    },Math.max(0,field.taskDue-lessonNow()));
  }
  function checkDeadline(){
    const field=lesson;
    if(!field||field.taskCompleted||field.removed||lessonNow()-field.startedAt<statistics.limit)return;
    field.finishedAt=field.startedAt+statistics.limit;
    completedExamples++;
    statistics.add(field,false);
    deletion.forget(field);
    field.destroy();
    notifyWorkspace('Время истекло. Попытка учтена за 15 минут без зачёта решения.');
  }
  function record(field,session){
    if(field!==lesson||field.taskCompleted)return;
    const finishedAt=lessonNow();
    // A worker can reply after the deadline before the timer callback runs.
    if(finishedAt-field.startedAt>=statistics.limit){queueMicrotask(checkDeadline);return;}
    field.taskNotice='';
    const latest=transformationRecords.latest(session);
    if(!goalMatches(field,latest))return;
    const verified=entry=>entry.proof.accepted&&entry.proof.fullyVerified&&!entry.proof.domainHistory?.narrowedThisStep;
    if(!session.entries.every(entry=>verified(entry)&&transformationRecords.active(entry).every(verified))){
      field.taskNotice='Форма цели достигнута. Цепочка требует подтверждения.';
      return;
    }
    field.taskCompleted=true;
    completedExamples++;
    clearTimeout(field.deadlineTimer);
    field.finishedAt=finishedAt;field.updateClock();
    statistics.add(field,true);
    field.taskDue=lessonNow()+950;
    field.input.readOnly=true;
    field.root.classList.add('task-solved');
    field.taskGoal.append(' ',el('span','task-success','Выполнено ✓'));
    field.taskNotice='Выполнено';
    resume(field);
  }
  const policy=document.querySelector('#school-policy');
  Promise.all([tasks.load(document.querySelector('#task-catalog')),
    policy.dataset.src?fetch(policy.dataset.src,{cache:'no-cache'}).then(r=>r.json()):JSON.parse(policy.textContent)
  ]).then(([data,content])=>{
    school=content.school;
    catalog=data;
    update(educationProfile.grade);
  }).catch(error=>{lastError=error.message;});

  return {checkDeadline,start,resume,record,goalMatches,ready,selected,choose,get view(){return view;},get total(){return view.weights.size;},get catalog(){return catalog;},get lastError(){return lastError;}};
})();

function updateLessonClock(){
  taskControls.checkDeadline();
  if(lesson&&!lesson.taskCompleted&&!lesson.softDeleted)lesson.updateClock();
}
setInterval(updateLessonClock,1000);
document.addEventListener('visibilitychange',updateLessonClock);
window.addEventListener('pageshow',updateLessonClock);
window.addEventListener('resize',()=>requestAnimationFrame(alignDescriptions));
const free=e=>!e.composedPath().some(n=>n.classList?.contains('field'));
workspace.addEventListener('pointerdown',e=>{
  if(!free(e)){lastTap=null;workspace._touchStart=null;return;}if(active){active.input.blur();active.root.classList.remove('active');active.setHistoryVisible?.(false);active.paint();active=null;renumberFields();}
  if(e.pointerType==='touch')workspace._touchStart={id:e.pointerId,x:e.clientX,y:e.clientY};
});
workspace.addEventListener('pointerup',e=>{
  if(e.pointerType!=='touch'||!free(e))return;const start=workspace._touchStart;workspace._touchStart=null;if(!start||start.id!==e.pointerId||Math.hypot(start.x-e.clientX,start.y-e.clientY)>12){lastTap=null;return;}
  const now=Date.now();if(lastTap&&now-lastTap.time<360&&Math.hypot(lastTap.x-e.clientX,lastTap.y-e.clientY)<24){e.preventDefault();lastTap=null;touchCreatedUntil=now+700;createField(e.clientX-32,e.clientY-28)?.focus();}else lastTap={time:now,x:e.clientX,y:e.clientY};
});
workspace.addEventListener('pointercancel',e=>{
  if(e.pointerId===workspace._touchStart?.id){workspace._touchStart=null;lastTap=null;}
});
workspace.addEventListener('dblclick',e=>{if(!free(e)||Date.now()<touchCreatedUntil)return;e.preventDefault();createField(e.clientX-32,e.clientY-28)?.focus();});
window.addEventListener('resize',()=>{for(const f of fields){settleEnclosures(f);f.layout=null;f.move(f.x,f.y);f.schedule(true);if(f.operationSurface){settleEnclosures(f.operationSurface);f.operationSurface.layout=null;f.operationSurface.schedule(true);}}});
document.fonts?.ready.then(()=>fields.forEach(f=>{settleEnclosures(f);f.layout=null;f.move(f.x,f.y);f.schedule();if(f.operationSurface){settleEnclosures(f.operationSurface);f.operationSurface.layout=null;f.operationSurface.schedule();}}));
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
  tasks:{get weights(){return new Map(taskControls.view.weights);},plan:tasks.plan,start:taskControls.start,generate:tasks.generate,select:tasks.select,matches:tasks.matches,get catalog(){return taskControls.catalog;},get lastError(){return taskControls.lastError;}},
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
const initial=createField(0,Math.max(130,workspaceHeight()*.16),true);
initial.move((window.innerWidth-initial.root.offsetWidth)/2,initial.y);initial.focus();

const pauseWorkspace=()=>{
  updateLessonClock();
  pausedAt=Date.now();
  if(lesson){
    clearTimeout(lesson.deadlineTimer);
    clearTimeout(lesson.taskTimer);lesson.taskTimer=null;
  }
};
const resumeWorkspace=()=>{
  pausedDuration+=Date.now()-pausedAt;pausedAt=null;
  updateLessonClock();
  if(!lesson)return;
  if(lesson.taskCompleted)taskControls.resume(lesson);
  else{
    clearTimeout(lesson.deadlineTimer);
    lesson.deadlineTimer=setTimeout(taskControls.checkDeadline,statistics.limit-(lessonNow()-lesson.startedAt));
  }
};
installReference(reference,pauseWorkspace,resumeWorkspace);
globalThis.installMatchinTour?.(pauseWorkspace,resumeWorkspace);
};
