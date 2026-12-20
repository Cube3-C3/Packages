(async () => {
  const cases = [];
  const traffic = window.proofFixture;
  const assert = (condition, message) => { if (!condition) throw Error(message); };
  const same = (left, right, message) => assert(JSON.stringify(left) === JSON.stringify(right), message);
  const fields = Matchin.fields;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function until(predicate, description) {
    const deadline = performance.now() + 7000;
    while (!predicate()) {
      if (performance.now() > deadline) throw Error(description);
      await sleep(10);
    }
  }
  const done = field => until(() => !field.proofPending, 'Ожидание вердикта');
  const rows = field => field.transformationHistory?.entries.map(entry => entry.snapshot.text);
  const proofs = () => traffic.requests.filter(({request}) => request.mode !== 'inspect');
  const edit = (field, text) => field.act({type: 'REPLACE', start: 0, end: field.editor.view().text.length, text, origin: 'USER'});
  function paste(field, text) {
    field.select(0, field.editor.view().text.length, null, false);
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', text);
    field.input.dispatchEvent(new ClipboardEvent('paste', {clipboardData, cancelable: true, bubbles: true}));
  }
  async function start(source, options) {
    const field = Matchin.createField(100, 320, false, options);
    edit(field, source);
    assert(await field.startTransformationHistory(), 'Не принята исходная запись ' + source + ' · ' + field.state.title);
    return field;
  }
  async function record(id, run) {
    try {
      await run();
      cases.push({id, status:'PASS'});
    } catch (error) {
      cases.push({id, status:'FAIL', error:error.message});
    } finally {
      traffic.release();
      traffic.delay = 0;
      traffic.forceUnknown = false;
      fields.slice(1).forEach(field => field.destroy());
    }
  }
  const forbidden = () => { throw Error('Доказатель был запущен в потоке ввода'); };
  Matchin.equivalence.evaluate = forbidden;
  Matchin.physicsHistory.resolve = forbidden;
  Matchin.physicsHistory.compare = forbidden;
  Matchin.equivalence.accumulateDomains = forbidden;

  for(const [id,bad,answer] of [
    ['IN001','x>-1/4','x<-1/4'],
    ['IN006','x>-5','x∈(-5,1)'],
    ['IN011','x<-1/2','x<-1/2∧x≥-5/4'],
    ['IN012','x≠0','x∈R']
  ])await record('INTERVAL-TASK '+id,async()=>{
    const field=await Matchin.tasks.start({id},()=>0);
    assert(field,Matchin.tasks.lastError);
    edit(field,bad);await done(field);
    assert(!field.taskCompleted&&rows(field).length===1,'Зачтён неверный ответ');
    edit(field,answer);await done(field);
    assert(field.taskCompleted&&field.transformationHistory.lastResult.fullyVerified,field.state.title);
  });

  for(const [expected,inputs] of [
    [true,['1+1=2','1/2=2/4','0,1+0,2=0,3','√4=2','lg(100)=2','1м=100см',
      '1=1∧2=2','1=2∨2=2','1=1∧(2=2∨3=4)','x^2+1=0','0x=0','x-x=0','x=1∧x=2']],
    [false,['1=2','1/3=0,333','2<1','1м=2м','1м=1с','1/0=1/0',
      '1=1∧2=3','1=2∨2=3','1=1⇒2=3','1=1∧(2=3∨3=4)',
      '0x=1','x-x=1','x=x+1','0*(1/0)=0','x/x=2','0x>1']]
  ])for(const text of inputs)await record('ASSERTION '+text,async()=>{
    const field=Matchin.createField(100,320);
    edit(field,text);
    assert(field.editor.view().complete,'Структура должна быть завершена');
    await done(field);
    same(field.historyStart.disabled,!expected,'Предварительный допуск '+text+' '+field.historyStart.title);
    const admitted=await field.startTransformationHistory();
    same(!!admitted,expected,field.state.title);
    if(!expected)assert(!rows(field)?.length,'Недоказанное утверждение записано');
  });

  await record('LOG-BLOCK-ALIASES',async()=>{
    const field=Matchin.createField(100,320);
    for(const [text,base] of [['ln(x)','exp'],['lg(x)','10']]){
      edit(field,text);
      const fn=field.editor.view().expressionTree.children[0];
      const [name,list]=fn.children;
      same([name.value,list.children.length],['log',2],'Ожидался общий блок логарифма');
      const radix=list.children[1];
      same(radix.children[0].value,base,'Неверное основание');
      if(base==='exp')same(radix.children[1].children[0].children[0].value,'1','Основание не exp(1)');
    }
    for(const text of ['ln(0)','lg(-1)']){
      edit(field,text);
      assert(!await field.startTransformationHistory(),'Допущен неположительный аргумент '+text);
    }
    edit(field,'ln(e)');
    assert(await field.startTransformationHistory(),'Символьный логарифм');
    edit(field,'1');await done(field);
    assert(!field.transformationHistory.lastResult.accepted,'Свободная e принята за число Эйлера');
  });

  for(const [left,right] of [
    ['1','ln(e)'],['ln(e)','1'],['ln(e^3)','3'],['e^ln(3)','3'],['ln(2)','log(e;2)'],
    ['ln(x)=2','x=e^2'],['x=e^2','ln(x)=2'],['lg(x)=2','x=100']
  ])await record('LOG-ROLE '+left+' → '+right,async()=>{
    const field=Matchin.createField(100,320);
    field.physics.setDomain('algebra');
    edit(field,left);
    assert(await field.startTransformationHistory(),field.state.title);
    edit(field,right);await done(field);
    assert(field.transformationHistory.lastResult.fullyVerified,field.state.title);
  });

  for(const delayed of [false,true])await record(delayed?'SIGN-STALE-VERDICT':'SIGN-FAST-INPUT',async()=>{
    const field=await start('|x|=x');
    const before=proofs().length;
    traffic.hold=delayed;
    field.select(4,4);
    const type=text=>field.act({type:'REPLACE',start:field.head,end:field.head,text,origin:'USER'});
    type('+');
    if(delayed)await until(()=>proofs().length>before,'Нет запроса для унарного плюса');
    type('-');
    traffic.release();
    await done(field);
    same(field.editor.view().text,'|x|=±x','Оператор не собран');
    same(rows(field),['|x|=x'],'Зачтено устаревшее состояние знака');
    assert(!field.transformationHistory.lastResult.accepted,'Зачтена неподтверждённая ветвь');
  });

  await record('BATCH-PASTE-AND-FIFO', async () => {
    const field = await start('2*x+1=5');
    const before = proofs().length;
    traffic.hold = true;
    paste(field, '2*x=4');
    await until(() => proofs().length === before + 1, 'Вставка не отправлена в worker');
    paste(field, 'x=2');
    same(field.editor.view().text, 'x=2', 'Вторая вставка ждала доказательства');
    same(rows(field), ['2*x+1=5'], 'Принята ещё не проверенная запись');
    assert(field.proofPending, 'Нет статуса ожидающей проверки');
    traffic.release();
    await done(field);
    const sent = proofs().slice(before).map(job => job.request);
    const key = Matchin.equivalence.recordKey;
    same(sent.map(job => key(job.candidate)),
      field.transformationHistory.entries.slice(1).map(entry => entry.key), 'Отправлены промежуточные деревья вставки');
    same(key(sent[1].options.previousTree), key(sent[0].candidate), 'Нарушена последовательность опорных деревьев');
    same(rows(field), ['2*x+1=5','2*x=4','x=2'], 'Порядок записей');
  });

  await record('EDIT-WHILE-WORKER-BUSY', async () => {
    const field = await start('2*x+1=5');
    const before = proofs().length;
    traffic.delay = 650;
    edit(field, '2*x=4');
    await until(() => proofs().length === before + 1 && traffic.started.has(proofs().at(-1).id), 'Worker не начал длительное вычисление');
    const id = proofs().at(-1).id;
    edit(field, 'x=2');
    assert(!traffic.finished.has(id) && field.proofPending && field.editor.view().text === 'x=2' && field.input.value === 'x=2',
      'Правка не отрисовалась во время вычисления');
    await done(field);
    same(rows(field), ['2*x+1=5','2*x=4','x=2'], 'Потеряны шаги во время вычисления');
  });

  await record('SOURCE-ADMISSION-DURING-INPUT', async () => {
    const field = Matchin.createField(100,320);
    traffic.hold = true;
    edit(field, '2*x+1=5');
    const admitted = field.startTransformationHistory();
    paste(field, 'x=2');
    assert(!field.transformationHistory && field.editor.view().text === 'x=2', 'Начало истории заблокировало ввод или записало непроверенный источник');
    traffic.release();
    assert(await admitted, 'Потерян исходный снимок');
    await done(field);
    same(rows(field), ['2*x+1=5','x=2'], 'Перепутаны источник и новая правка');
  });

  await record('COMPOSITION-ONCE-AND-DRAFT', async () => {
    const field = await start('2*x+1=5');
    const before = proofs().length;
    field.select(0, field.editor.view().text.length, null, false);
    field.input.dispatchEvent(new CompositionEvent('compositionstart'));
    field.input.dispatchEvent(new CompositionEvent('compositionupdate', {data:'x'}));
    field.input.dispatchEvent(new CompositionEvent('compositionupdate', {data:'x='}));
    await sleep(40);
    same(proofs().length, before, 'Композиция IME запустила промежуточную проверку');
    field.input.dispatchEvent(new CompositionEvent('compositionend', {data:'x=2'}));
    // A canceled second composition must not strand the first committed reply.
    field.input.dispatchEvent(new CompositionEvent('compositionstart'));
    await done(field);
    field.input.dispatchEvent(new CompositionEvent('compositionend'));
    same(proofs().length, before + 1, 'Итог IME проверен более одного раза');
    same(rows(field), ['2*x+1=5','x=2'], 'Итог IME не записан');
    paste(field, 'x=2/');
    await sleep(40);
    same(proofs().length, before + 1, 'Незавершённое дерево передано доказателю');
    same(rows(field), ['2*x+1=5','x=2'], 'Черновик записан');
  });

  await record('UNDO-IGNORES-OLD-PROOF', async () => {
    const field = await start('2*x+1=5');
    const before = proofs().length;
    traffic.hold = true;
    edit(field, 'x=2');
    await until(() => proofs().length === before + 1, 'Проверка не была запланирована');
    field.act({type:'UNDO'});
    same(field.editor.view().text, '2*x+1=5', 'Отмена ждала подтверждения');
    traffic.release();
    await done(field);
    same(rows(field), ['2*x+1=5'], 'Отменённая строка попала в историю');
    field.act({type:'REDO'});
    await done(field);
    same(rows(field), ['2*x+1=5'], 'Повтор отменённой правки добавил запись');
  });

  await record('AUTO-ODZ-CANCELS-OLD-POLICY', async () => {
    const field = await start('x^2');
    const before = proofs().length;
    traffic.hold = true;
    edit(field, 'x^3/x');
    await until(() => proofs().length === before + 1, 'Проверка не была запланирована');
    field.autoODZControl.checked = false;
    field.autoODZControl.dispatchEvent(new Event('change'));
    traffic.release();
    await done(field);
    const proof = field.transformationHistory.lastResult;
    assert(!proof.accepted && proof.factors.some(f => f.id === 'solutionRanges' && !f.ok), 'Применён вердикт старой политики АвтоОДЗ');
    same(rows(field), ['x^2'], 'Сужение попало в строгую историю');
  });

  await record('SOURCE-DOMAIN-AND-REFUTATION', async () => {
    const expression = await start('x/x');
    paste(expression, '1');
    await done(expression);
    const latest = expression.transformationHistory.entries.at(-1);
    assert(latest.snapshot.text === '1' && latest.proof.preservedSemanticDomain.conditions.some(c => c.relation === '≠'),
      'Потеряна исходная ОДЗ');
    const statement = await start('x^2=4');
    paste(statement, 'x=2');
    await done(statement);
    const verdict = statement.transformationHistory.lastResult;
    assert(!verdict.accepted && verdict.statementProof.classification === 'backward-only' &&
      verdict.statementProof.forward.counterexample, 'Потерян контрпример');
    assert(!await statement.confirmTransformation(), 'Принято ручное подтверждение одностороннего следствия');
  });

  await record('SYSTEM-OPERATION-ONCE', async () => {
    const field = await start('2*x+1=5');
    assert(field.toggleOperation(), 'Мини-каретка операции недоступна');
    field.operationSurface.act({type:'INSERT', text:'-1', origin:'PASTE'});
    const before = proofs().length;
    assert(field.applyBothSides(), 'Не применена операция к обеим частям');
    assert(field.proofPending && field.editor.view().text === '2*x+1-1=5-1', 'Операция ждала доказательства');
    await done(field);
    same(proofs().length, before + 1, 'Промежуточный системный ввод попал в очередь');
    const operations = field.transformationHistory.entries[0].operations;
    assert(operations.length === 1 && operations[0].proof.fullyVerified, 'Операция не аннотирована');
  });

  await record('NORMALIZED-CONTRADICTION-AFTER-START',async()=>{
    const field=await start('x^2+1=0');
    edit(field,'0x=1');await done(field);
    assert(field.transformationHistory.lastResult.fullyVerified,field.state.title);
  });

  for(const operand of ['/0','/(1/0)','/1/0','/(0/2)','*0','/x'])await record('SYSTEM-OPERATION-GUARD '+operand,async()=>{
    const field=await start('2*x+1=5');
    const original=field.editor.view(),count=proofs().length;
    assert(field.toggleOperation(),'Нет мини-каретки');
    field.operationSurface.act({type:'INSERT',text:operand,origin:'PASTE'});
    assert(!field.applyBothSides(),'Применён недопустимый операнд '+operand);
    same(field.editor.view().text,original.text,'Изменено исходное выражение');
    same(field.editor.view().map.map(row=>row.id),original.map.map(row=>row.id),'Изменены исходные токены');
    same(rows(field),[original.text],'Изменена история');
    same(proofs().length,count,'Запущена проверка недопустимой операции');
  });
  for(const [source,operation] of [['2*x+1=5','/(2/3)'],['1/x=2','/x'],['2*x+1=5','+0']])await record('SYSTEM-OPERATION-DEFINED '+operation+' '+source,async()=>{
    const field=await start(source);
    assert(field.toggleOperation(),'Нет мини-каретки');
    field.operationSurface.act({type:'INSERT',text:operation,origin:'PASTE'});
    assert(field.applyBothSides(),field.lastSystemOperation?.reason||'Не применена допустимая операция');
    await done(field);
    assert(field.transformationHistory.lastResult.fullyVerified,field.state.title);
  });

  await record('FRACTION-SYSTEM-OPERATION-UNDO', async () => {
    const field = await start('x/2=1/3');
    const original = field.editor.view();
    const ids = view => view.map.map(token => token.id);
    const entry = field.transformationHistory.entries[0];
    same(entry.snapshot.text, 'x/2=1/3', 'Служебные оболочки попали в историю');
    same(field.historyRows.querySelectorAll('mfrac').length, 2, 'Потеряны дроби исходной записи');
    const before = proofs().length;
    assert(field.toggleOperation(), 'Мини-каретка операции недоступна');
    field.operationSurface.act({type:'INSERT',text:'/2',origin:'PASTE'});
    assert(field.applyBothSides(), field.lastSystemOperation?.reason || 'Не применено деление');
    const divided = field.editor.view();
    same(field.editor.clipboardText(0, divided.text.length), '(x/2)/2=(1/3)/2', 'Изменена область деления');
    same(ids(divided).filter(id => ids(original).includes(id)), ids(original), 'Потеряны исходные символы');
    await done(field);
    same(proofs().length, before + 1, 'Отправлено несколько снимков одной операции');
    assert(entry.operationCount === 1 && entry.operations[0].proof.fullyVerified, 'Расширение уравнения не доказано');
    field.act({type:'UNDO'});
    same(ids(field.editor.view()), ids(original), 'Undo не восстановил одну операцию');
    same(entry.operationCount, 0, 'Undo не снял аннотацию');
    field.act({type:'REDO'});
    same(ids(field.editor.view()), ids(divided), 'Redo изменил структуру дробей');
    same(entry.operationCount, 1, 'Redo не вернул аннотацию');
    await done(field);
  });

  await record('RADICAL-AND-SELECTION-HISTORY', async () => {
    const field = await start('root(8;3)=2');
    assert(field.historyRows.querySelector('mroot') &&
      field.historyRows.querySelector('[data-enclosure-part="root-hook"]').getBoundingClientRect().height > 0,
      'Радикал не отрисован в истории');
    edit(field, '2=2');
    await done(field);
    same(rows(field), ['root(8;3)=2','2=2'], 'Точный кубический корень не доказан');
    field.act({type:'UNDO'});
    field.select(0, 9);
    field.act({type:'WRAP_SELECTION',kind:'group',start:0,end:9});
    await done(field);
    assert(rows(field).includes('(root(8;3))=2'), 'Группировка после Undo не вошла в историю');
  });

  await record('EXPLICIT-CONTEXT-AND-LEGACY', async () => {
    const field = await start('x+1', {legacy:true});
    field.physics.setDomain('kinematics');
    await done(field);
    same(field.transformationHistory.initialPhysics.context.domains, ['kinematics'], 'Не обновлён исходный размерностный контекст');
    const row = field.physics.inspect().occurrences.find(item => item.symbol === 'x');
    assert(row && row.context.domains.includes('kinematics'), 'Панель получила устаревший контекст');
    field.physics.choose(row.id, 'ordinary');
    await done(field);
    assert(field.physics.inspect().occurrences.some(item => item.symbol === 'x' && item.ordinary), 'Утрачен явный выбор переменной');
  });

  await record('MANUAL-CONFIRMATION', async () => {
    const field = await start('log(3;5)');
    traffic.forceUnknown = true;
    paste(field, 'log(10;5)/log(10;3)');
    await done(field);
    const proof = field.transformationHistory.lastResult;
    assert(!proof.accepted && Matchin.equivalence.canConfirmTrees(proof), 'Тестовый результат не допускает ручное подтверждение');
    assert(await field.confirmTransformation(), 'Фоновое ручное подтверждение не записано');
    const accepted = field.transformationHistory.entries.at(-1).proof;
    assert(accepted.accepted && accepted.method === 'user-confirmed' && !accepted.fullyVerified, 'Доверие выдано за доказательство');
  });

  await record('DESTROY-AND-NEXT-FIELD', async () => {
    const first = await start('2*x+1=5');
    const second = await start('2*y+1=7');
    traffic.hold = true;
    const before = proofs().length;
    edit(first, 'x=2');
    await until(() => proofs().length === before + 1, 'Проверка первой каретки не была запланирована');
    edit(second, 'y=3');
    first.destroy();
    traffic.release();
    await done(second);
    assert(first.removed && first.transformationHistory === null, 'Закрытая каретка восстановлена ответом');
    same(rows(second), ['2*y+1=7','y=3'], 'Отмена первой каретки остановила очередь');
  });

  await record('WORKER-FAILURE-AND-RECOVERY', async () => {
    const field = await start('2*x+1=5');
    traffic.hold = true;
    const before = proofs().length;
    edit(field, '2*x=4');
    await until(() => proofs().length === before + 1, 'Проверка не была запланирована');
    traffic.worker.dispatchEvent(new ErrorEvent('error'));
    await done(field);
    assert(field.state.title.includes('Фоновая проверка недоступна') && field.editor.view().text === '2*x=4', 'Потеряна правка при ошибке worker');
    traffic.release();
    edit(field, 'x=2');
    await done(field);
    same(rows(field), ['2*x+1=5','x=2'], 'Повторное создание worker не восстановило проверку');
  });
  return {cases};
})()
