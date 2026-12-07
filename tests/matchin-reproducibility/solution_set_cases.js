(async ({benchmark}) => {
  const {logic,evaluate,mathRuntime,canConfirmTrees} = Matchin.equivalence;
  const method = 'solution-set-normalization';
  const cases = [], comparison = [];
  const assert = (condition,message) => { if (!condition) throw Error(message); };
  const same = (left,right,message) => assert(JSON.stringify(left) === JSON.stringify(right),message);
  const values = form => form?.values.map(({n,d}) => d === '1' ? n : `${n}/${d}`);
  const read = text => logic.read(text);
  function blocks(text) {
    const editor = new Mathin.Editor({registry:Mathin.registry,cache:false});
    try {
      const view = editor.dispatch({type:'INSERT',text,origin:'PASTE'});
      assert(view.complete && !view.rejection,`Неполная запись ${text}`);
      return view.expressionTree;
    } finally { editor.dispose(); }
  }
  const totals = (items) => Object.fromEntries(['states','transitions'].map(key => [key,items.reduce((sum,item) => sum+(item.metrics[key]||0),0)]));
  const median = samples => samples.sort((a,b) => a-b)[Math.floor(samples.length/2)];
  function measure(run) {
    const before = performance.now(), result = run();
    return {result,ms:performance.now()-before};
  }
  async function record(id,test) {
    try { cases.push({id,status:'PASS',...await test()}); }
    catch (error) { cases.push({id,status:'FAIL',error:error.message}); }
  }
  const extra = {solutionSets:true,solutionSetCache:false};
  const proof = (left,right,options={}) => logic.compare(read(left),read(right),{...extra,...options});
  const fixtures = [
    ['shifted-square','(x+5)^2=16','x=-1∨x=-9',['-9','-1'],['POW002']],
    ['zero-in-square','(x+1)^2=1','x=0∨x=-2',['-2','0'],['POW002']],
    ['absolute','|x-5|=9','x=14∨x=-4',['-4','14'],['ABS002']],
    ['square-root','sqrt(x+5)=4','x=11',['11'],['S002','POW002']],
    ['quadratic-collection','x^2-9=0','x∈{-3,3}',['-3','3'],[]],
    ['logarithm','log(2;x+1)=3','x=7',['7'],['LOG001']]
  ];
  for (const [id,a,b,expected,expectedRules] of fixtures) {
    for (const [direction,left,right] of [['forward',a,b],['reverse',b,a]]) {
      await record(`${id}-${direction}`,() => {
        const source = read(left), candidate = read(right);
        const run = options => evaluate(source,candidate,undefined,options);
        const {result:p} = measure(() => run(extra));
        assert(p.fullyVerified && p.method === method,`Маршрут ${p.method}, статус ${p.statementProof?.classification}`);
        const forms = p.statementProof.solutionSets;
        same(values(forms.initial.form),expected,'Опорная форма источника');
        same(values(forms.candidate.form),expected,'Опорная форма кандидата');
        const rules = [...new Set([forms.initial,forms.candidate].flatMap(form =>
          form.steps.flatMap(step => [step.rule,step.inverse?.rule].filter(Boolean))))];
        same(rules,expectedRules,'Свидетельства правил');
        if (benchmark) {
          const cold = Array.from({length:7},() => measure(() => run(extra)));
          const baseline = measure(() => run({}));
          const sourceStart = run({solutionSets:true});
          const warm = Array.from({length:7},() => measure(() => run({solutionSets:true})));
          assert(sourceStart.fullyVerified && warm.every(m => m.result.statementProof.solutionSets.reusedInitial),'Промах повторного использования');
          comparison.push({id,direction,left,right,values:expected,rules,baseline:{ms:baseline.ms,
            classification:baseline.result.statementProof.classification,
            ...totals([baseline.result.statementProof.forward,baseline.result.statementProof.backward])},
            experiment:{coldMs:median(cold.map(m => m.ms)),sourceMs:median(cold.map(m => m.result.statementProof.solutionSets.initial.ms)),
              candidateMs:median(cold.map(m => m.result.statementProof.solutionSets.candidate.ms)),
              subsequentMs:median(warm.map(m => m.ms)),...totals([forms.initial,forms.candidate]),
              subsequent:totals(warm[0].result.statementProof.solutionSets.built.map(name => warm[0].result.statementProof.solutionSets[name]))},
            evidence:forms.initial.steps});
        }
        return {values:expected,rules};
      });
    }
  }
  for (const [id,left,right,expected] of [
    ['set-order','x∈{-3,3}','x∈{3,-3,-3}',['-3','3']],
    ['intermediate','(x+5)^2=16','x+5=4∨x+5=-4',['-9','-1']],
    ['conjunction','(x+5)^2=16','(x=-1∧x>-2)∨x=-9',['-9','-1']],
    ['exact-rational','6*y=2','3*y=1',['1/3']],
    ['empty','x^2=-1','x^2=-2',[]]
  ]) {
    await record(id,() => {
      const p = proof(left,right);
      assert(p.equivalent && p.method === method,p.classification);
      same(values(p.solutionSets.candidate.form),expected,'Множество решений');
    });
  }
  for (const [id,left,right,classification,witness] of [
    ['missing-root','x^2=9','x=3','backward-only','-3'],
    ['extra-root','x^2=9','x∈{-3,3,7}','forward-only','7'],
    ['extraneous-square','sqrt(x+5)=x-1','x^2-3*x-4=0','forward-only','-1'],
    ['outside-original-domain','sqrt(x+5)=4','x=-6','backward-only','11']
  ]) {
    await record(id,() => {
      const p = evaluate(read(left),read(right),undefined,{...extra,autoODZ:true,confirmTreeReference:true});
      assert(!p.accepted && !canConfirmTrees(p) && p.method === method,p.statementProof.classification);
      same(p.statementProof.classification,classification,'Статус следования');
      const counterexample = p.statementProof[classification === 'forward-only' ? 'backward' : 'forward'].counterexample;
      same(counterexample.assignment[0].value,['int',witness],'Контрпример');
      assert(!p.domainHistory.candidateAssumptionsCommitted,'Изменена ОДЗ');
      return {counterexample};
    });
  }
  for (const [id,left,right] of [
    ['unknown-branch','x=1∨sin(x)=0','x=1'],
    ['unrepresented-irrational','x^2=2','x=1'],
    ['infinite-solution-set','x=x','x=1'],
    ['candidate-domain-narrowing','x=0','x=0∧0/x=0'],
    ['dimension-mismatch','1м=1м','1м=1с']
  ]) {
    await record(id,() => {
      const parse = id === 'dimension-mismatch' ? blocks : read;
      const [reference,output] = [left,right].map(parse);
      const limits = {logicLimits:{max_states:20,max_transitions:80}};
      const candidate = evaluate(reference,output,undefined,{...extra,...limits,confirmTreeReference:true});
      const baseline = evaluate(reference,output,undefined,limits);
      assert(!candidate.accepted && !canConfirmTrees(candidate) && candidate.method !== method,'Неподтверждённое множество засчитано');
      same(candidate.statementProof.classification,baseline.statementProof.classification,'Штатный резервный маршрут');
      for (const side of ['forward','backward']) same(candidate.statementProof[side],baseline.statementProof[side],'Штатное направление и бюджет');
      if (id === 'dimension-mismatch') assert(!candidate.factors.find(f => f.id === 'dimensionalClasses').ok,'Не сработал размерностный контроль');
      return {classification:candidate.statementProof.classification,reason:candidate.statementProof.solutionSets?.initial.reason};
    });
  }
  await record('cache-invalidated-by-context',() => {
    const left = '(x+17)^2=4', right = 'x=-15∨x=-19';
    const options = {solutionSetCache:true};
    const original = proof(left,right,options);
    assert(!original.solutionSets.reusedInitial,'Первый запуск использовал кэш');
    assert(proof(left,right,options).solutionSets.reusedInitial,'Форма не переиспользована');
    const atom = mathRuntime.toAST(read('x'));
    const assumptions = [['gt',atom,['int','-18']]];
    const changed = proof(left,right,{...options,assumptions});
    assert(changed.equivalent && !changed.solutionSets.reusedInitial,'Новая ОДЗ не учтена');
    same(values(changed.solutionSets.initial.form),['-15'],'Опорная форма после изменения ОДЗ');
    assert(proof(left,right,{...options,assumptions}).solutionSets.reusedInitial,'Контекст не переиспользован');
    const old = proof(left,right,options);
    same(values(old.solutionSets.initial.form),['-19','-15'],'Предыдущий контекст испорчен');
  });

  const traffic = window.proofFixture;
  function paste(field,text) {
    field.select(0,field.editor.view().text.length,null,false);
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain',text);
    field.input.dispatchEvent(new ClipboardEvent('paste',{clipboardData,cancelable:true,bubbles:true}));
  }
  async function until(predicate,message) {
    const deadline = performance.now()+10000;
    while (!predicate()) {
      assert(performance.now()<deadline,message);
      await new Promise(resolve => setTimeout(resolve,10));
    }
  }
  for (const [id,left,right,expected] of fixtures) {
    await record(`worker-${id}`,async () => {
      const field = Matchin.createField(100,320);
      try {
        paste(field,left);
        assert(await field.startTransformationHistory(),`История не началась для ${left}`);
        paste(field,right);
        await until(() => !field.proofPending,'Истёк срок проверки');
        const rows = field.transformationHistory.entries;
        assert(rows.length === 2,'Прямой переход не принят в истории');
        const proof = rows[1].proof;
        assert(proof.method === method && proof.fullyVerified,'Результат worker не стыкуется с историей');
        same(values(proof.statementProof.solutionSets.candidate.form),expected,'Связанная опорная форма');
      } finally { field.destroy(); }
    });
  }
  await record('worker-history-cache-and-version',async () => {
    const source = 'sqrt(x+5)=4', middle = 'x+5=16', last = 'x=11';
    const field = Matchin.createField(100,320);
    try {
      paste(field,source);
      assert(await field.startTransformationHistory(),'Старт истории');
      const offset = traffic.requests.length;
      traffic.hold = true;
      paste(field,middle);
      await until(() => traffic.requests.slice(offset).some(job => job.request.mode === 'check'),'Нет запроса в worker');
      paste(field,last);
      same(field.editor.view().text,last,'Ввод заблокирован');
      assert(field.transformationHistory.entries.length === 1,'Промежуточный снимок принят до ответа');
      traffic.release();
      await until(() => !field.proofPending,'История зависла');
      const entries = field.transformationHistory.entries;
      same(entries.map(entry => entry.snapshot.text),[source,middle,last],'Нарушена последовательность версий');
      for (const {proof} of entries.slice(1)) {
        assert(proof.fullyVerified && proof.statementProof.solutionSets.reusedInitial,'Исходная форма вычислена повторно');
        assert(proof.preservedSemanticDomain.conditions.some(row => row.relation === '≥'),'Потеряна ОДЗ радикала');
        same(proof.statementProof.solutionSets.built,['candidate'],'Повторно вычислен предыдущий шаг');
      }
      const offsetAfter = traffic.requests.length;
      traffic.hold = true;
      paste(field,'2*x=22');
      await until(() => traffic.requests.slice(offsetAfter).some(job => job.request.mode === 'check'),'Нет устаревающего запроса');
      field.act({type:'UNDO'});
      traffic.release();
      await until(() => !field.proofPending,'Отмена зависла');
      same(entries.map(entry => entry.snapshot.text),[source,middle,last],'Устаревший ответ принят');
    } finally { traffic.release(); field.destroy(); }
  });
  await record('worker-candidate-domain-stays-local',async () => {
    const field = Matchin.createField(100,320);
    try {
      paste(field,'x=11');
      assert(await field.startTransformationHistory(),'Старт истории');
      for (const candidate of ['sqrt(x+5)=4','x+5=16']) {
        paste(field,candidate);
        await until(() => !field.proofPending,'История зависла');
      }
      const entries = field.transformationHistory.entries;
      assert(entries.length === 3,'Шаг с локальным условием отклонён');
      for (const {proof} of entries.slice(1)) {
        assert(proof.method === method && proof.statementProof.solutionSets.reusedInitial,'Исходный контекст не переиспользован');
        assert(!proof.preservedSemanticDomain.conditions.some(row => row.relation === '≥'),'Условие кандидата попало в ОДЗ истории');
      }
    } finally { field.destroy(); }
  });
  return {cases,comparison};
})
