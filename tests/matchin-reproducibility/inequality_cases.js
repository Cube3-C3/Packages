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
  check('x^2>4','x>2',false,'refuted','established');
  check('x>0','x>0∧x≠1',false,'refuted','established');
  check('x≥0','x/x>0∧x≥0',false);
  for(const [answer,ok] of [['2*x>4',false],['x>2+3',false],['x>1/2',true],['x∈(0,3]',true],['x∈R',true]]){
    const actual=tasks.matches({type:'solution_set'},e.logic.read(answer));
    cases.push({id:'goal '+answer,status:actual===ok?'PASS':'FAIL'});
  }
  return {cases};
})()
