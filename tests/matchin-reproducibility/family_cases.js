async()=>{
  const results=[],field=Matchin.fields[0],Editor=field.editor.constructor;
  const check=(id,ok,details)=>results.push({id,ok:!!ok,details:ok?null:details});
  const read=(text,split=false)=>{
    const editor=new Editor({fractionShells:true});
    for(const part of split?text:[text]){
      const v=editor.dispatch({type:'INSERT',text:part});
      if(v.rejection)throw Error(text+': '+v.rejection.reason);
    }
    const view=editor.view();
    if(!view.complete)throw Error(text+' incomplete '+view.text);
    return view.expressionTree;
  };
  const evaluate=(a,b,opts={})=>Matchin.equivalence.evaluate(read(a),read(b),undefined,opts);
  const eq='x^2-5x+6=0',system='x_1+x_2=5∧x_1*x_2=6',pair='x_1=2∧x_2=3',solutions='x=2∨x=3';
  for(const [a,b] of [[eq,system],[eq,pair],[eq,solutions],[system,pair],[system,solutions],
    [eq,'x_j=3∧x_i=2'],['2x^2-5x+2=0','x_1=1/2∧x_2=2'],['x^2=2','x=+-√2'],
    ['x^2-4x+1=0','x=2+-√3'],['x^2-4x+4=0','x_1=2∧x_2=2'],['y^2-y=0','y_i=0∧y_j=1'],
    ['(x-2)*(x-3)=0',pair],[eq,'x=(5+-1)/2'],['x^2-2=0','x_i=√2∧x_j=-√2']]){
    for(const [l,r] of [[a,b],[b,a]]){
      const v=evaluate(l,r);
      check(l+' → '+r,v.fullyVerified&&v.method==='V001',[v.method,v.statementProof?.forward?.reason]);
    }
  }
  for(const [a,b] of [[eq,'x=2∧x=3'],[eq,'x_1=2'],[eq,'x_1=2∧x_1=3'],[eq,'x_1=1∧x_2=4'],
    [eq,'y_1=2∧y_2=3'],['x^2+1=0','x_1+x_2=0∧x_1*x_2=1'],['x_1=x_2','x=x'],
    ['x_1+x_2','2x_1'],['x_i','x_j'],['x_1','x'],['(x^2-5x+6)/(x-2)=0',pair],
    ['x^2-4x+4=0','x_1=2∧x_2=3']]){
    const v=evaluate(a,b);check('reject '+a+' → '+b,!v.accepted,v.method);
  }
  const previousTree=read(pair);
  check('skip to alternatives',evaluate(eq,solutions,{previousTree}).fullyVerified);
  check('permuted pair in context',evaluate(eq,'x_2=2∧x_1=3',{previousTree}).fullyVerified);
  check('wrong coordinates',!evaluate(eq,'x_3=2∧x_4=3',{previousTree}).accepted);
  check('independent pairs',!evaluate(pair,'x_2=2∧x_1=3').accepted);
  const key=t=>JSON.stringify(Matchin.equivalence.mathRuntime.toAST(t));
  for(const text of ['x_1+x_2=5','x_i*x_j=6','x_[i,j]=2'])check(text,key(read(text))===key(read(text,true)));
  const e=new Editor();
  e.dispatch({type:'INSERT',text:'x'});e.dispatch({type:'SPATIAL',direction:'down'});
  e.dispatch({type:'INSERT',text:'i'});const spatial=e.dispatch({type:'INSERT',text:'='});
  check('spatial',spatial.text==='x_[i]=',spatial.text);
  const replace=text=>field.act({type:'REPLACE',start:0,end:field.editor.view().text.length,text,origin:'PASTE'});
  replace(eq);check('start',await field.startTransformationHistory());
  for(const text of [system,pair,solutions]){
    replace(text);
    const until=Date.now()+15000;
    while(field.proofPending&&Date.now()<until)await new Promise(r=>setTimeout(r,20));
    const h=field.transformationHistory;
    check('worker '+text,h.entries.at(-1).snapshot.text===field.editor.view().text,[h.lastResult?.method,h.lastResult?.statementProof?.forward?.reason,h.entries.length]);
  }
  const task=await Matchin.tasks.start({id:'V001'},()=>0);
  check('generated',task?.task?.id==='V001',Matchin.tasks.lastError);
  if(task){
    task.act({type:'REPLACE',start:0,end:task.editor.view().text.length,text:'x_1+x_2=-5∧x_1*x_2=1',origin:'PASTE'});
    const until=Date.now()+15000;
    while(task.proofPending&&Date.now()<until)await new Promise(r=>setTimeout(r,20));
    check('task goal',task.taskCompleted,[task.task.structure,task.transformationHistory.lastResult?.method,task.taskNotice]);
  }
  return results;
}
