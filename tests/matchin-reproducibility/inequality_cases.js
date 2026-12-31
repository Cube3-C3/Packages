(()=>{
  const {equivalence:e,tasks}=Matchin,cases=[];
  function check(a,b,expected,forward,backward){
    const id=a+' → '+b;
    try{
      const left=e.logic.read(a),right=e.logic.read(b);
      const proof=e.evaluate(left,right);
      const trace=proof.statementProof;
      const directions=[trace.forward.status,trace.backward.status];
      if(proof.fullyVerified!==expected||proof.accepted!==expected||
         (expected&&!e.evaluate(right,left).fullyVerified)||
         (forward!==undefined&&directions.join()!==[forward,backward].join()))
        throw Error(JSON.stringify([proof.method,directions,proof.accepted]));
      cases.push({id,status:'PASS',directions,method:proof.method});
    }catch(error){cases.push({id,status:'FAIL',error:error.message});}
  }
  for(const [i,sign] of [...'><≥≤≠'].entries()){
    const reverse='<>≤≥≠'[i];
    for(const coefficient of [2,-2]){
      const source=coefficient+'*x+3'+sign+'8';
      const boundary=coefficient<0?'-5/2':'5/2';
      check(source,'x'+(coefficient<0?reverse:sign)+boundary,true);
      if(sign!=='≠')check(source,'x'+(coefficient<0?sign:reverse)+boundary,false);
    }
  }
  for(const [a,b] of [
    ['x^2>4','x>2∨x<-2'],['x^2≤4','x∈[-2,2]'],['x^2≠4','x≠2∧x≠-2'],
    ['x^2-2*x+1>0','x≠1'],['x^2-2*x+1≤0','x=1'],['x^2+1>0','x∈R'],
    ['x^2+1<0','x>1∧x<0'],['x^2≥0','x∈R'],['x^2<0','x<1∧x≥1'],
    ['x>0∧x≤3','x≤3∧x>0'],['x≥1∨x<2','x∈R'],['x>0∧x≤3','x∈(0,3]'],
    ['x<2∨x>2','x≠2'],['x>0','0<x'],['x>0∧x<3','x∈(0,3)']
  ])check(a,b,true);
  for(const [a,b] of [
    ['x>0','x≥0'],['x^2>4','x>2∨x<-2∨x=0'],['x≠2','x∈R'],['x>0∧x<3','x>0'],
    ['x^2<4','x∈[-2,2]']
  ]){
    check(a,b,false,'established','refuted');
    check(b,a,false,'refuted','established');
  }
  // Whole solution sets agree in these cases. History must also preserve
  // an endpoint hidden by another row of the same system or union.
  for(const [a,b] of [
    ['x<-2∧x≥-1/4','x<-2∧x>-1/4'],
    ['x<-2∧x≥-1/4','x≥-0.2∧x<-2'],
    ['x<2∧x≤3','x<2∧x<3'],
    ['x>1∨x≤2','x<2∨x>1'],
    ['x≥0∨x>-1','x>0∨x>-1'],
    ['x>0∧x≤2∧x≤5','x≤2∧x<5∧x>0']
  ]){
    check(a,b,false);
    check(b,a,false);
  }
  check('(-3)*x+1>7∧(-4)*x+5≤6','x≥-0.25∧x<-2',true);
  check('(-3)*x+1>7∧(-4)*x+5≤6','x<-2∧-1/4≤x',true);
  check('x>1∨x≤2','x∈R',true);
  check('x<2∧x≤3','x<2',true);
  check('x≥0∧x≤0','x=0',true);
  check('x^2>4','x>2',false,'refuted','established');
  check('x>0','x>0∧x≠1',false,'refuted','established');
  check('x≥0','x/x>0∧x≥0',false);
  for(const [answer,ok] of [['2*x>4',false],['x>2+3',false],['x>1/2',true],['x∈(0,3]',true],['x∈R',true]]){
    const actual=tasks.matches({type:'solution_set'},e.logic.read(answer));
    cases.push({id:'goal '+answer,status:actual===ok?'PASS':'FAIL'});
  }
  // Compare exact ranges, residual obligations and contradictions with
  // the uncached full projection, including narrowing between siblings.
  for(const expressions of [
    ['x^2-5*x+6≤0'],['x^2-2*x+1>0'],['x^2+1<0'],['x^2≥0','x<1'],
    ['x*y>0','x>0'],['x*y>0','y*z<0','z>0'],['x*y>0','x<0','y>0'],
    ['x/y>0','y<0'],['x^2≤4','x*y>0','y>0']
  ]){
    const id='projection '+expressions.join(' ∧ ');
    try{
      const conditions=expressions.map(text=>{
        let t=e.logic.read(text);
        while(t.kind==='expression')t=t.children[0];
        return {expression:t.children[0],bound:t.children[1],relation:t.operator,source:'comparison'};
      });
      const project=referenceProjection=>{
        const {projection,...facts}=e.deriveRestrictions(e.logic.read('1'),Mathin.registry,
          {referenceProjection,inheritedRestrictions:{conditions}});
        return JSON.stringify(facts);
      };
      if(project(false)!==project(true))throw Error('Различие областей');
      cases.push({id,status:'PASS'});
    }catch(error){cases.push({id,status:'FAIL',error:error.message});}
  }
  return {cases};
})()
