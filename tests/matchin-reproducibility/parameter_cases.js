async ()=>{
  /* oracle */
  const t=Matchin.tasks, catalog=t.catalog;
  const rows=[...catalog.tasks,...catalog.legacyFractions,t.select(catalog,{id:'V001'})];
  function choices(spec){
    const values=spec.values||Array.from({length:spec.integer[1]-spec.integer[0]+1},(_,i)=>spec.integer[0]+i);
    const weights=spec.weights||values.map(()=>1);
    const total=weights.reduce((a,b)=>a+b,0);
    let sum=0;
    return values.map((value,i)=>{
      const draw=(sum+weights[i]/2)/total;
      sum+=weights[i];
      return {value,draw};
    });
  }
  function* product(entries,index=0,args=[]){
    if(index===entries.length){yield args;return;}
    for(const choice of entries[index])yield* product(entries,index+1,[...args,choice]);
  }
  let failures=0;
  for(const row of rows){
    const id=row.id, keys=Object.keys(row.parameters);
    const entries=Object.values(row.parameters).map(choices);
    const checked=new Set(), report={id,count:0,expected:entries.reduce((a,b)=>a*b.length,1),failures:0,examples:[]};
    for(const args of product(entries)){
      report.count++;
      try{
        let at=0;
        const task=t.generate(row,()=>args[at++].draw);
        const s=task.substitutions;
        if(at!==keys.length||keys.some((k,i)=>s[k]!==args[i].value))throw Error('Incorrect substitution');
        const target=id==='V001'?'x_1+x_2='+rational(-s.b,s.a)+'∧x_1*x_2='+rational(s.c,s.a):solution(id,s)[0];
        const key=JSON.stringify([task.goal.structure,task.goal.exclude,target]);
        if(checked.has(key))continue;
        const editor=new Mathin.Editor({cache:false,fractionShells:true});
        try{
          const view=editor.dispatch({type:'INSERT',text:target,origin:'PASTE'});
          if(!view.complete||view.rejection||view.pending||view.rollback||view.drafts.length||
             !t.matches(task.goal,view.expressionTree))throw Error('Unreachable reference shape '+target);
        }finally{editor.dispose();}
        checked.add(key);
      }catch(error){
        report.failures++;
        if(report.examples.length<5)report.examples.push({parameters:args.map(a=>a.value),error:error.message});
      }
    }
    report.uniqueTargets=checked.size;
    report.status=report.count===report.expected&&!report.failures?'PASS':'FAIL';
    failures+=Number(report.status==='FAIL');
    await save(report);
  }
  return failures;
}
