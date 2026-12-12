(() => {
  const {evaluate,deriveRestrictions} = Matchin.equivalence;
  const {physics} = Matchin, {registry} = Mathin;
  const cases = [];
  const assert = (condition,message) => { if (!condition) throw Error(message); };
  function read(text) {
    const editor = new Mathin.Editor({cache:false});
    try {
      const view = editor.dispatch({type:'INSERT',text,origin:'PASTE'});
      assert(view.complete && !view.rejection,`Неполная запись ${text}`);
      return view.expressionTree;
    } finally { editor.dispose(); }
  }
  function ordinary(tree) {
    const session = physics.createSession(physics.store);
    for (const row of session.inspect(tree,registry.measurements).filter(row => row.kind === 'variable'))
      session.select(tree,row.id,'ordinary',registry.measurements);
    return session;
  }
  function check(reference,candidate,options={}) {
    const before = performance.now();
    const result = evaluate(reference,candidate,undefined,{registry,autoODZ:false,solutionSets:true,...options});
    const trees = result.factors.find(factor => factor.id === 'trees');
    const proof = trees?.proof || trees?.registryComparison?.proof;
    return {result,elapsed:performance.now()-before,rules:proof?.rule_ids || [],states:proof?.states,transitions:proof?.transitions};
  }
  function record(id,test) {
    try { cases.push({id,status:'PASS',...test()}); }
    catch (error) { cases.push({id,status:'FAIL',error:error.message}); }
  }
  function positive(id,source,target,expected=[],symbolic=false,conditionSource=source) {
    for (const [direction,left,right] of [['forward',source,target],['reverse',target,source]]) {
      record(`${id}-${direction}`,() => {
        const initial = read(symbolic ? conditionSource : source);
        const context = symbolic ? {physicsSession:ordinary(initial),initialSemanticDomain:deriveRestrictions(initial,registry)} : {};
        const reference = read(left), candidate = read(right);
        const evidence = check(reference,candidate,context);
        const {result,rules,states,transitions} = evidence;
        assert(result.fullyVerified && !result.userConfirmation,result.factors.filter(factor => !factor.ok).map(f => `${f.id} ${f.reason}`).join(' · '));
        assert(expected.every(id => rules.includes(id)),`Правила ${rules} вместо ${expected}`);
        const times = Array.from({length:5},() => check(reference,candidate,context).elapsed).sort((a,b) => a-b);
        return {source:left,target:right,rules,states,transitions,medianMs:times[2]};
      });
    }
  }
  for (const [id,expanded,authored,evaluated,rule] of [
    ['product','log(5;5)+log(5;5)','log(5;5*5)','log(5;25)','L010'],
    ['quotient','log(2;12)-log(2;8)','log(2;12/8)','log(2;3/2)','L011'],
    ['argument-power','3*log(5;4)','log(5;4^3)','log(5;64)','L012']
  ]) {
    positive(`${id}-raw`,expanded,authored,[rule]);
    positive(`${id}-exact`,expanded,evaluated,[rule]);
  }
  positive('decimal-product','lg(2)+lg(5)','lg(10)',['L010']);
  positive('decimal-power','lg(100)','2',['L014']);
  positive('natural-exp-reverse','exp(ln(3))','3',['L015']);
  positive('natural-identity','ln(exp(1))','1');
  positive('natural-log-base','ln(3)','log(exp(1);3)');
  positive('decimal-log-base','lg(3)','log(10;3)');
  positive('ln-product','ln(2)+ln(3)','ln(6)',['L010']);
  positive('ln-quotient','ln(12)-ln(8)','ln(3/2)',['L011']);
  positive('ln-power','2*ln(3)','ln(9)',['L012']);
  positive('ln-inverse','ln(exp(3))','3',['L014']);
  positive('base-power-raw','log(5^2;7)','log(5;7)/2');
  positive('base-power-exact','log(25;7)','log(5;7)/2',['L020']);
  positive('base-change','log(2;5)','log(10;5)/log(10;2)',['L017']);
  positive('natural-base-change','log(2;5)','ln(5)/ln(2)',['L017']);
  positive('change-between-quotients','log(5;5)/log(5;3)','lg(5)/lg(3)',['L017']);
  positive('reciprocal-change','log(2;5)','1/log(5;2)',['L016']);
  positive('negative-exponent','(-2)*log(3;4)','log(3;1/16)',['L012']);
  positive('fractional-exponent','log(3;16)/2','log(3;4)',['L012']);
  positive('negative-fractional-exponent','(-1/2)*log(3;16)','log(3;1/4)',['L012']);
  positive('base-less-than-one','log(1/2;4)+log(1/2;3)','log(1/2;12)',['L010']);
  positive('symbolic-product','log(a;b)+log(a;c)','log(a;b*c)',['L010'],true);
  positive('symbolic-quotient','log(a;b)-log(a;c)','log(a;b/c)',['L011'],true);
  positive('symbolic-power','x*log(a;b)','log(a;b^x)',['L012'],true);
  positive('symbolic-base-power','log(a;b)/x','log(a^x;b)',[],true);
  positive('symbolic-base-change','log(a;b)','log(10;b)/log(10;a)',['L017'],true);
  positive('symbolic-ln-power','x*ln(b)','ln(b^x)',['L012'],true);
  positive('skip-two','log(5;2)+log(5;3)+log(5;4)','log(5;24)',['L010']);
  positive('skip-three','2*(log(5;2)+log(5;3))-log(5;4)','log(5;9)',['L010','L011','L012']);
  positive('skip-through-exact-value','2*log(3;3)+log(3;9)','4',['L010','L012','L014']);
  positive('nested-exact-value','(1+log(2;8))/(2+log(2;6))','(1+3)/(2+log(2;6))',['L014']);
  positive('nested-base-change','log(6;8)','3/log(2;6)',['L014','L017']);
  positive('rebase-after-local-value','3/log(2;6)','log(10;8)/log(10;6)',['L014','L017']);

  for (const [id,left,right] of [
    ['invalid-factors','log(2;(-2)*(-3))','log(2;-2)+log(2;-3)'],
    ['invalid-base','log(1;4)','log(1;2)+log(1;2)'],
    ['non-positive-base','log(-2;4)','log(-2;2)+log(-2;2)'],
    ['zero-argument','log(5;0)','log(5;2)+log(5;0)'],
    ['false-equality','log(5;2)+log(5;3)','log(5;5)'],
    ['wrong-nested-exponent','log(6;8)','4/log(2;6)'],
    ['nested-zero-divisor','log(6;8)','3/log(2;1)'],
    ['nested-invalid-base','log(6;8)','3/log(1;6)'],
    ['nested-unproved-power','log(2;x)/(1+log(2;6))','3/(1+log(2;6))'],
    ['incomplete-conditions','log(a;b*c)','log(a;b)+log(a;c)'],
    ['dimensioned-symbol','log(2;l)+log(2;3)','log(2;3*l)'],
    ['lost-solution','(x+5)^2=16','x=-1'],
    ['log-extra-root','log(2;x+1)=3','x=7∨x=8']
  ]) {
    record(id,() => {
      const reference = read(left), candidate = read(right);
      const session = ordinary(reference);
      if (id === 'dimensioned-symbol') {
        const row = session.inspect(reference,registry.measurements).find(row => row.symbol === 'l');
        const choice = row.candidates.find(item => item.quantity_id === 'Q008');
        assert(choice,'Величина длины отсутствует');
        session.select(reference,row.id,choice.key,registry.measurements);
      }
      const {result} = check(reference,candidate,{physicsSession:session});
      assert(!result.accepted && !result.fullyVerified,`Допущено ${left} → ${right}`);
      assert(!result.domainHistory?.candidateAssumptionsCommitted,'Кандидат изменил исходную ОДЗ');
      if (id === 'dimensioned-symbol') assert(!result.factors.find(factor => factor.id === 'dimensionalClasses').ok,'Не сработали размерности');
      return {statuses:result.factors.map(({id,status}) => [id,status])};
    });
  }
  return {source:physics.store.source,cases};
})()
