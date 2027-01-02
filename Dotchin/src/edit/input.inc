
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
