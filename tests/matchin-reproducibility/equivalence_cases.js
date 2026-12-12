(() => {
  const {logic,evaluate} = Matchin.equivalence;
  const cases = [];
  function record(id,test) {
    try {
      const row=test();
      cases.push({id,status:row.error?'FAIL':'PASS',...row});
    } catch (error) {
      cases.push({id,status:'FAIL',error:error.message});
    }
  }

  function statements(id,left,right,expected,extra={}) {
    record(id,()=>{
      const reference=logic.read(left),candidate=logic.read(right);
      const proof=logic.compare(reference,candidate,extra);
      const answer={left,right,expected,proof};
      if(proof.classification!==expected)return {...answer,error:'Получено '+proof.classification};
      if(extra.check && !extra.check(proof))return {...answer,error:'Не выполнена проверка трассы'};
      const history=extra.standaloneOnly?null:evaluate(reference,candidate,undefined,{...extra,autoODZ:false});
      if(history&&(history.accepted!==(expected==='equivalent')||history.statementProof?.classification!==expected))
        return {...answer,history,error:'Штатная история расходится с логическим выводом'};
      return {...answer,history:history?{accepted:history.accepted,fullyVerified:history.fullyVerified,
        method:history.method,factors:history.factors.map(({id,ok,status})=>({id,ok,status}))}:null};
    });
  }

  for (const [id,expression,expected] of [
    ['DIMENSION-EXACT-POWER','x^(9-3)','6'],
    ['DIMENSION-RATIONAL-POWER','x^((1+2)/2)','3/2'],
    ['DIMENSION-EXACT-ROOT','root(x;1+2)','1/3']
  ]) {
    record(id,()=>{
      const {model}=Matchin.physicsHistory.capture(logic.read(expression),{registry:Mathin.registry});
      const exponents=Object.values(model.root.terms);
      return {expression,model,...((model.unsupported.length||exponents.length!==1||exponents[0]!==expected)&&
        {error:'Неверный размерностный показатель'})};
    });
  }
  record('DIMENSION-SYMBOLIC-POWER',()=>{
    const {model}=Matchin.physicsHistory.capture(logic.read('x^(n-3)'),{registry:Mathin.registry});
    return {model,...(!model.constraints.some(c=>c.operation==='dimensionless-base-for-symbolic-power')&&
      {error:'Символьный показатель обошёл требование к размерности основания'})};
  });

  record('FALSE-SELF-COMPARISON',()=>{
    const a=logic.read('1=2'),b=logic.read('1=2');
    const result=evaluate(a,b);
    const numeric=result.factors.find(f=>f.id==='numericIntegrity');
    if(!result.statementProof?.equivalent||result.accepted||numeric.truth?.status!=='false')
      return {error:'Самосравнение подменило истинность',result};
    return {equivalent:true,accepted:false};
  });

  statements('SQ-TWO','x^2=4','x=2∨x=−2','equivalent');
  statements('SQ-ONE','x^2=4','x=2','backward-only',{
    check:proof=>proof.forward.counterexample.assignment.some(row=>row.value[1]==='-2')
  });
  statements('EQUALITY-CHAIN','a=b∧b=c','a=c','forward-only');
  statements('STRICT-ORDER','x>2','x≥2','forward-only');
  statements('ORDER-SPLIT','x≥2','x>2∨x=2','equivalent',{
    check:proof=>proof.forward.trace.some(event=>event.rule==='ORD007')&&proof.backward.metrics.branches===2
  });
  statements('EQUALITY-AND-ORDER','x=y∧y>0','x=y∧x>0','equivalent');
  statements('SQ-SYMBOLIC','x^2=a','x=sqrt(a)∨x=−sqrt(a)','equivalent',{
    check:proof=>proof.forward.trace.some(event=>event.rule==='POW002')&&
      proof.backward.trace.filter(event=>event.kind==='context').length===2&&
      !proof.scope.domain.conditions.length
  });
  statements('LOG-BRANCHES','log(a;x)>log(a;y)','(a>1∧x>y)∨(0<a∧a<1∧x<y)','equivalent',{
    check:proof=>proof.scope.domain.conditions.length>=4&&
      proof.backward.trace.filter(event=>event.kind==='context').length===2&&
      proof.forward.trace.some(event=>event.rule==='LOG002')
  });

  statements('EMPTY-EQUIVALENCE','x>2∧x≤2','x^2=−1','equivalent',{
    check:proof=>[proof.forward,proof.backward].every(direction=>direction.trace.some(step=>step.kind==='contradiction'))
  });
  statements('EMPTY-AND-NONEMPTY','x^2=−1','x=2','forward-only');
  statements('EMPTY-DEFINEDNESS','1/0=1','x=2','unconfirmed');
  statements('ALTERNATIVES-LOCAL-ODZ','x=0∨(x≠0∧1/x=1)','x=0∨x=1','equivalent',{
    check:proof=>!proof.scope.domain.conditions.length&&proof.forward.metrics.branches===2
  });
  statements('NEGATED-ORDER','¬(x>2)','x≤2','equivalent');
  statements('NO-LEAK-OF-SET-MEMBERSHIP','n∈ℤ∨m∈ℤ','n∈ℤ','backward-only');
  statements('ABS-AND-ORDER','|x|=a∧a=b∧b>2','a>2∧(x=a∨x=−a)','forward-only',{
    check:proof=>proof.forward.trace.some(event=>event.rule==='ABS002')
  });
  statements('REGISTERED-ALGEBRA-AND-LOGIC','(sqrt(x))^2=y∧y=z','x=z','forward-only',{
    check:proof=>proof.forward.trace.some(event=>event.rule==='S002')
  });
  statements('GUARDED-LOG-POWER','log(a;x)=y','a^y=x','equivalent',{
    check:proof=>proof.forward.trace.some(event=>event.rule==='LOG001')
  });
  statements('NO-COUNTEREXAMPLE-IS-UNKNOWN','sin(x)>0','tan(x)>0','unconfirmed');
  statements('SEARCH-LIMIT','x^2=a','x=sqrt(a)∨x=−sqrt(a)','unconfirmed',{
    logicLimits:{max_states:10,max_transitions:3,max_depth:1},counterexamples:false,standaloneOnly:true,
    check:proof=>proof.forward.reason==='budget'&&proof.backward.reason==='budget'
  });
  statements('LOGIC-IMPLICATION','x>2⇒x≥2','x=x','equivalent');
  record('LOG-INDEPENDENT-SCOPE',()=>{
    const left=logic.read('log(a;x)>log(a;y)'),right=logic.read('(a>1∧x>y)∨(0<a∧a<1∧x<y)');
    const rt=Matchin.equivalence.mathRuntime;
    const dimensionless=['a','x','y'].map(name=>rt.toAST(logic.read(name)));
    const proof=logic.compare(left,right,{scope:'independent',dimensionless});
    return {proof,...((proof.equivalent||proof.backward.status==='established')&&
      {error:'Обратное следование без исходной ОДЗ принято'})};
  });
  statements('ALGEBRA-STRICT-SCOPE','x/x=1','x=x','equivalent',{
    check:proof=>proof.scope.domain.conditions.some(condition=>condition.relation==='≠')
  });

  function blocks(text) {
    const editor=new Mathin.Editor({registry:Mathin.registry,cache:false});
    try{
      const view=editor.dispatch({type:'INSERT',text,origin:'PASTE'});
      if(!view.complete||view.rejection)throw Error('Редактор отклонил '+text);
      return view.expressionTree;
    }finally{editor.dispose();}
  }
  record('NATIVE-BLOCK-INPUT',()=>{
    const result=evaluate(blocks('x^2=4'),blocks('x=2∨x=−2'),undefined,{autoODZ:false});
    return {accepted:result.accepted,proof:result.statementProof,
      ...(!result.fullyVerified&&{error:'Редакторский маршрут не доказал эквивалентность'})};
  });
  record('HISTORY-DOES-NOT-ACCEPT-ONE-WAY',()=>{
    const first=blocks('x^2=4'),previous=blocks('x=2∨x=−2'),next=blocks('x=2');
    const before=evaluate(first,previous,undefined,{autoODZ:false});
    const result=evaluate(first,next,undefined,{
      previousTree:previous,previousPhysics:before.semanticSnapshot,preservedSemanticDomain:before.preservedSemanticDomain,
      autoODZ:true,confirmTreeReference:true
    });
    return {previousAccepted:before.accepted,accepted:result.accepted,proof:result.statementProof,
      ...((!before.accepted||result.accepted||result.statementProof?.classification!=='backward-only')&&
        {error:'Одностороннее следование было принято историей'})};
  });
  record('AUTO-ODZ-CANNOT-ADMIT-NEW-SOLUTIONS',()=>{
    const result=evaluate(blocks('x=x'),blocks('x/x=1'),undefined,{autoODZ:true});
    return {accepted:result.accepted,history:result.domainHistory,proof:result.statementProof,
      ...((result.accepted||result.domainHistory.candidateAssumptionsCommitted)&&
        {error:'Требование x ≠ 0 добавлено к исходной области'})};
  });
  record('EXPRESSION-VALUES-ON-SOURCE-DOMAIN',()=>{
    const left=blocks('x/x'),right=blocks('1');
    const simplify=evaluate(left,right,undefined,{autoODZ:false});
    const narrow=evaluate(right,left,undefined,{autoODZ:false});
    return {simplify:simplify.accepted,narrow:narrow.accepted,retained:simplify.preservedSemanticDomain?.conditions,
      ...((!simplify.accepted||narrow.accepted)&&{error:'Изменено поведение эквивалентности выражений или допущено сужение'})};
  });
  record('MEASUREMENT-EQUIVALENCE',()=>{
    const original=blocks('1м=100см'),candidate=blocks('100см=1м');
    const result=evaluate(original,candidate,undefined,{autoODZ:false});
    return {accepted:result.accepted,proof:result.statementProof,
      factors:result.factors.map(({id,status,reason})=>({id,status,reason})),
      ...(!result.accepted&&{error:'Равные измерения не подтверждены'})};
  });
  record('MEASUREMENT-DIMENSION-MISMATCH',()=>{
    const original=blocks('1м=1м'),candidate=blocks('1м=1с');
    const result=evaluate(original,candidate,undefined,{autoODZ:true});
    return {accepted:result.accepted,proof:result.statementProof,
      factors:result.factors.map(({id,status,reason})=>({id,status,reason})),
      ...(result.accepted&&{error:'Приняты несовместимые размерности'})};
  });

  return {source:Matchin.physics.store.source,logic_version:Matchin.physics.store.catalogue.math.inference.schema_version,cases};
})()
