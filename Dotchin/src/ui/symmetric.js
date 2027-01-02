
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
