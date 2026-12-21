(async () => {
  const {tasks, equivalence} = Matchin;
  const cases = [];
  const catalog = tasks.catalog;
  const status = () => Matchin.fields.find(field => field.task)?.taskNotice || tasks.lastError;
  const exit = () => Matchin.fields.filter(field => field.task).forEach(field => field.destroy());
  const assert = (condition, message) => { if (!condition) throw Error(message); };
  const same = (left, right, message) => assert(JSON.stringify(left) === JSON.stringify(right), message);
  const numberSequence = (...values) => () => {
    assert(values.length, 'Генератор запросил лишнее значение');
    return values.shift();
  };
  const seeded = seed => () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2**32;
  };
  const start = async (id, random = () => 0) => {
    const field = await tasks.start({id}, random);
    assert(field, id + ' · ' + status());
    return field;
  };
  async function record(id, run) {
    try {
      cases.push({id, status: 'PASS', ...await run()});
    } catch (error) {
      cases.push({id, status: 'FAIL', error: error.message});
    } finally {
      exit();
    }
  }
  function read(text) {
    const editor = new Mathin.Editor({cache: false});
    try {
      const view = editor.dispatch({type: 'INSERT', text, origin: 'PASTE'});
      assert(view.complete && !view.rejection && !view.pending && view.text === text, 'Редактор отклонил ' + text);
      return view.expressionTree;
    } finally {
      editor.dispose();
    }
  }
  async function settled(field) {
    const deadline = performance.now() + 30000;
    while (field.proofPending) {
      assert(performance.now() < deadline, 'История не получила результат для ' + field.editor.view().text);
      await new Promise(resolve => setTimeout(resolve, 10));
    }
  }
  async function write(field, text) {
    field.act({type: 'REPLACE', start: 0, end: field.editor.view().text.length, text, origin: 'PASTE'});
    await settled(field);
    return field.transformationHistory.lastResult;
  }
  async function accept(field, text, completed = false) {
    const proof = await write(field, text);
    assert(proof.accepted && proof.fullyVerified, 'История не подтвердила ' + text);
    assert(!!field.taskCompleted === completed, 'Неверный статус цели для ' + text);
    return proof;
  }
  async function withTemplate(overrides, test) {
    const row = {
      id: 'TEST', name: 'Проверка', category: 'expressions', family: 'arithmetic',
      structure: 'a', parameters: {a: {integer: [1, 3]}},
      goal: {structure: '?', slots: {'?': {type: 'exact_number'}}}, ...overrides
    };
    catalog.tasks.push(row);
    try {
      return await test(row);
    } finally {
      catalog.tasks.pop();
    }
  }

  await record('CATALOG-DECLARATIVE', async () => {
    assert(catalog.task_count === 44 && catalog.tasks.length === 44, 'Число шаблонов');
    for (const row of [...catalog.tasks,...catalog.legacyFractions]) {
      same(Object.keys(row).sort(), ['category', 'family', 'goal', 'id', 'name', 'parameters', 'related_rules', 'structure'],
        'Посторонние поля в ' + row.id);
      assert(Object.keys(row.goal).every(key => ['structure', 'slots', 'requirements'].includes(key)), 'Поля цели');
      assert(Object.keys(row.goal.slots['?']).every(key => ['type', 'exclude'].includes(key)), 'Поля позиции');
      assert(Object.values(row.parameters).every(spec =>
        Object.keys(spec).every(key => ['integer', 'values', 'weights'].includes(key))), 'Поля параметра');
      read(row.structure.replace(/\s+/gu, ''));
    }
    const row = tasks.select(catalog, {category: 'expressions', family: 'rational'}, () => .999);
    assert(row.id === 'FR003', 'Отбор по категории и семейству');
    assert(tasks.select(catalog, {id: 'EQ010'}).category === 'equations', 'Отбор по ID');
    assert(tasks.select(catalog, {category: 'expressions'}, () => .999).id === 'EX022', 'Отбор по категории');
  });

  await record('SUBSTITUTION-ONCE', async () => {
    const samples = [-2, 's', 'y', 'z', 'x+y'];
    const synthetic = {
      id: 'TEST', structure: 'log(2; x) + sin(s) + a*x^a + t^2',
      parameters: Object.fromEntries(['a', 'x', 's', 'log', 't'].map((name, index) => [name, {values: [samples[index]]}])),
      goal: {structure: 'log(2; ?) + sin(s) + x', slots: {'?': {type: 'expression', exclude: ['x', 's']}}}
    };
    let draws = 0;
    const instance = tasks.generate(synthetic, () => { draws++; return 0; });
    same(draws, 5, 'Число выборок');
    same(instance.structure, 'log(2; s) + sin(y) + (-2)*s^(-2) + (x+y)^2', 'Одновременная замена операндов');
    same(instance.goal.structure, 'log(2; ?) + sin(y) + s', 'Связанная цель');
    same(instance.goal.exclude, ['s', 'y'], 'Связанный exclude');
    read(instance.structure.replace(/\s+/gu, ''));
    assert(tasks.matches(instance.goal, read('log(2;1+z)+sin(y)+s')), 'Допустимая свободная позиция');
    assert(tasks.matches(instance.goal, read('log(2;sin(x)+1)+sin(y)+s')), 'Проверка целых идентификаторов');
    assert(!tasks.matches(instance.goal, read('log(2;s+1)+sin(y)+s')), 'Пропущено исключение связанного символа');
    assert(!tasks.matches(instance.goal, read('log(2;y+1)+sin(y)+s')), 'Пропущено второе исключение');
    same(synthetic.structure, 'log(2; x) + sin(s) + a*x^a + t^2', 'Изменена справочная формула');
  });

  await record('RANDOM-BOUNDARIES', async () => {
    const row = tasks.select(catalog, {id: 'EQ001'});
    const min = tasks.generate(row, () => 0).substitutions;
    const max = tasks.generate(row, () => 1 - Number.EPSILON).substitutions;
    same(min, {a: 2, b: 1, c: 1, x: 'x'}, 'Нижние границы');
    same(max, {a: 9, b: 20, c: 60, x: 'z'}, 'Верхние границы');
    same([.699, .7, .899, .9].map(p => tasks.generate(row, numberSequence(0, 0, 0, p)).substitutions.x),
      ['x', 'y', 'y', 'z'], 'Границы относительных весов');
    const powers = tasks.select(catalog, {id: 'EQ006'});
    same([0, .12, .999].map(p => tasks.generate(powers, numberSequence(p, 0)).substitutions.a), [1, 4, 81],
      'Равномерный конечный список');
  });

  await record('ADMISSION-AND-RETRY', async () => {
    const freeFields = Matchin.fields.length;
    await withTemplate({}, async () => {
      let draws = 0;
      const field = await tasks.start({id: 'TEST'}, () => { draws++; return 0; });
      assert(!field && draws === 8 && status().includes('уже удовлетворяет'), 'Предел повтора для готовой цели');
      assert(Matchin.fields.length === freeFields, 'Осталась каретка неудачного экземпляра');
    });
    await withTemplate({structure: 'x/a', parameters: {a: {values: [0, 2]}}}, async () => {
      const field = await start('TEST', numberSequence(0, .99));
      same(field.transformationHistory.entries.map(row => row.snapshot.text), ['x/2'], 'Неудачная выборка в истории');
      assert(field.task.substitutions.a === 2, 'Первая недопустимая выборка сохранилась');
    });
    exit();
    await withTemplate({structure: 'x+?'}, async () => {
      assert(!await tasks.start({id: 'TEST'}, () => 0) && status().startsWith('TEST'), 'Диагностика блочного импорта');
      assert(Matchin.fields.length === freeFields, 'Осталась каретка отклонённого импорта');
    });
  });

  await record('EQ001-HISTORY-AND-EXACT-NUMBER', async () => {
    const field = await start('EQ001', numberSequence(.14, 0, .02, .75));
    const session = field.transformationHistory;
    same(field.task.goal.structure, 'y = ?', 'Буква цели');
    same(session.entries[0].snapshot.text, '3*y+1=2', 'Нулевая строка');
    assert(Object.isFrozen(session.entries[0].snapshot.expressionTree), 'Изменяемый снимок нулевой строки');
    field.act({type: 'UNDO'});
    same(field.editor.view().text, '3y+1=2', 'Отмена импорта');
    assert(!(await write(field, 'y=1')).accepted && !field.taskCompleted, 'Принят неверный ответ');
    assert(!(await write(field, 'y=1/')).accepted && session.entries.length === 1, 'Записан черновик');
    assert(!(await write(field, 'y=?')).accepted && field.editor.view().rejection, 'Wildcard вошёл в обычный ввод');
    await accept(field, '3*y=1');
    await accept(field, 'y=(2-1)/3');
    await accept(field, 'y=2/6');
    assert(!tasks.matches(field.task.goal, read('x=1/3')), 'Подменена связанная буква');
    assert(!tasks.matches(field.task.goal, read('1/3=y')), 'Подменены стороны цели');
    assert(tasks.matches(field.task.goal, read('y=1/3')), 'Отклонена несократимая дробь');
    await accept(field, 'y=0,(3)', true);
    same(session.entries[0].snapshot.text, '3*y+1=2', 'Изменена нулевая строка');
    const count = session.entries.length;
    await write(field, 'y=2');
    assert(session.entries.length === count && field.editor.view().text === 'y=0,(3)', 'Финальная строка изменилась');
  });

  await record('EQ006-BOTH-BRANCHES', async () => {
    const field = await start('EQ006', numberSequence(.15, .75));
    for (const text of ['y=2', 'y=2∨y=2']) {
      const proof = await write(field, text);
      assert(!proof.accepted && proof.statementProof.classification === 'backward-only' &&
        !await field.confirmTransformation() && !field.taskCompleted, 'Засчитано одностороннее следствие ' + text);
    }
    assert(tasks.matches(field.task.goal, read('y=2∨y=-2')), 'Порядок ветвей');
    await accept(field, 'y=-2∨y=2', true);
  });

  for (const [id, solution] of [['EX007', '81+z*90+(z^2)*25'], ['EX008', '81+((z^2)*25-z*90)']]) {
    await record(id + '-EXPANDED', async () => {
      const field = await start(id, () => .999);
      assert(!tasks.matches(field.task.goal, field.editor.view().expressionTree), 'Квадрат засчитан как развёрнутый');
      await accept(field, solution, true);
    });
  }

  await record('EX003-REDUCED', async () => {
    const field = await start('EX003');
    await accept(field, '2/4');
    assert(!tasks.matches(field.task.goal, read('(-1)/(-2)')), 'Нарушена положительность знаменателя');
    await accept(field, '1/2', true);
  });

  await record('EX019-BOUND-BASE', async () => {
    const field = await start('EX019', numberSequence(.99, .56, .3));
    const {goal} = field.task;
    assert(tasks.matches(goal, read('log(9;24)')), 'Отклонена форма с исходным основанием');
    for (const text of ['log(3;24)', 'log(4+5;24)', 'log(9;6*4)']) {
      assert(!tasks.matches(goal, read(text)), 'Допущена другая структура ' + text);
    }
    const proof = await write(field, 'log(9;24)');
    assert(!!field.taskCompleted === proof.fullyVerified, 'Цель подменила решение штатной истории');
    return {goal_verdict: field.taskCompleted ? 'completed' : 'unconfirmed'};
  });

  await record('EX022-BASE-TEN', async () => {
    const field = await start('EX022', numberSequence(.15, .42));
    await accept(field, 'log(5;5)/log(5;3)');
    assert(!tasks.matches(field.task.goal, read('log(10;5)/log(5;3)')), 'Проверено только одно основание');
    await accept(field, 'log(10;5)/log(10;3)', true);
  });

  await record('MANUAL-UNCONFIRMED', async () => {
    const field = await start('EX022', numberSequence(.15, .42));
    proofFixture.forceUnknown = true;
    try {
      const proof = await write(field, 'log(10;5)/log(10;3)');
      assert(!proof.accepted && equivalence.canConfirmTrees(proof) && !field.historyConfirm.hidden, 'Ручное подтверждение недоступно');
      assert(await field.confirmTransformation(), 'История не приняла ручное подтверждение');
      const manual = field.transformationHistory.entries.at(-1).proof;
      assert(manual.accepted && manual.method === 'user-confirmed' && !manual.fullyVerified &&
        !field.taskCompleted && status().includes('требует подтверждения'), 'Доверие засчитано как доказательство');
    } finally {
      proofFixture.forceUnknown = false;
    }
    await accept(field, 'log(10;(5))/log(10;3)');
    assert(status().includes('требует подтверждения'), 'Следующий шаг скрыл неподтверждённую запись');
  });

  await record('DIMENSION-AND-DOMAIN-BLOCKS', async () => {
    let field = await start('EX005');
    const dimensions = await write(field, '2*x+2м');
    assert(dimensions.factors.some(factor => factor.id === 'dimensionalClasses' && factor.status === 'different') &&
      !dimensions.accepted && !await field.confirmTransformation() && !field.taskCompleted, 'Размерностное несоответствие принято');
    exit();
    field = await start('EX009');
    field.autoODZControl.checked = false;
    field.autoODZControl.dispatchEvent(new Event('change'));
    const domain = await write(field, 'x^5/x');
    assert(domain.factors.some(factor => factor.id === 'solutionRanges' && !factor.ok) &&
      !domain.accepted && !await field.confirmTransformation(), 'Сужение ОДЗ принято без АвтоОДЗ');
    assert(field.transformationHistory.entries.length === 1, 'Отклонённые шаги попали в историю');
    await accept(field, 'x^4', true);
  });

  await record('CONDITIONAL-CHAIN', async () => {
    const field = await start('EX009');
    const first = await write(field, 'x^5/x');
    assert(first.accepted && first.conditional && first.domainHistory.narrowedThisStep, 'Пропущено условие АвтоОДЗ');
    assert((await write(field, 'x^4')).accepted && !field.taskCompleted && status().includes('требует подтверждения'),
      'Условная цепочка объявлена доказанной');
  });

  await record('PRESERVE-SOURCE-DOMAIN', async () => {
    const field = await start('EX010');
    const session = field.transformationHistory;
    const initial = JSON.stringify(session.initialDomain);
    const proof = await accept(field, 'x^4', true);
    assert(proof.preservedSemanticDomain.conditions.some(condition => condition.relation === '≠'), 'Утрачена исходная ОДЗ');
    same(JSON.stringify(session.initialDomain), initial, 'Исходная ОДЗ изменена после сокращения');
    const next = await tasks.start({id: 'EX010'}, () => .999, field);
    same(next.transformationHistory.entries.map(entry => entry.snapshot.text), ['z^10/z^4'], 'История следующего экземпляра');
    assert(next.transformationHistory.initialDomain !== session.initialDomain && !next.taskCompleted, 'Унаследована исходная область');
  });

  await record('EDIT-DURING-TASK-ADMISSION', async () => {
    const field = Matchin.createField(100,300);
    try {
      proofFixture.hold = true;
      const launched = tasks.start({id:'EQ001'}, () => 0, field);
      await new Promise(resolve => setTimeout(resolve, 0));
      field.act({type:'INSERT',text:'1+1',origin:'PASTE'});
      assert(field.editor.view().text === '1+1' && Matchin.fields.includes(field), 'Проверка задания остановила ввод');
      proofFixture.release();
      assert(!await launched && !field.removed && field.editor.view().text === '1+1', 'Допуск задания заменил более новую правку');
    } finally {
      proofFixture.release();
      field.destroy();
    }
  });

  await record('LATE-GOAL-DOES-NOT-ADVANCE', async () => {
    const field = await start('EQ001');
    proofFixture.hold = true;
    const goal = write(field, 'x=0');
    await new Promise(resolve => setTimeout(resolve, 0));
    const continuation = write(field, '2*x=0');
    proofFixture.release();
    await goal;
    await continuation;
    assert(!field.taskCompleted && field.editor.view().text === '2*x=0', 'Ответ старой проверки переключил каретку');
    await accept(field, 'x=0', true);
  });

  await record('BOTH-SIDE-OPERATION', async () => {
    const field = await start('EQ001');
    const first = field.transformationHistory.entries[0];
    assert(field.toggleOperation(), 'Не открылась штатная операция');
    field.operationSurface.act({type: 'INSERT', position: 0, text: '-1', origin: 'PASTE'});
    assert(field.applyBothSides(), 'Не применена штатная операция');
    await settled(field);
    assert(first.operations.length === 1 && first.operations[0].proof.fullyVerified && !field.taskCompleted,
      'Штатная операция не попала в историю');
    same(first.snapshot.text, '2*x+1=1', 'Операция переписала нулевую строку');
    await accept(field, 'x=0', true);
  });

  function rational(n, d) {
    let a = Math.abs(n), b = d;
    while (b) [a, b] = [b, a % b];
    return d === a ? String(n / a) : n / a + '/' + d / a;
  }

  // Mathematical references live in the acceptance suite.
  function solution(id, {a, b, c, d, x, y, m, n, p, u, r, v}) {
    if(id.startsWith('IN')){
      const index=Number(id.slice(2))-1;
      const flip={'<':'>','>':'<','≥':'≤','≤':'≥','≠':'≠'};
      const bound=(num,den)=>rational(num*Math.sign(den),Math.abs(den));
      const linear=(a,b,c,op)=>x+(a<0?flip[op]:op)+bound(c-b,a);
      const sign='><≥≤≠'[index%5];
      if(index<5)return [linear(a,b,c,sign)];
      if(index>=10)return [linear(a,b,c,'>')+(index===10?'∧':'∨')+linear(d,m,n,'≤')];
      const op=a<0?flip[sign]:sign,lo=bound(p,u),hi=bound(r,v);
      const outside=['>','≥'].includes(op);
      return [x+flip[op]+lo+(outside?'∨':'∧')+x+op+hi];
    }
    switch (id) {
      case 'EQ001': return [x + '=' + rational(c - b, a)];
      case 'EQ002': return [x + '=' + rational(d - b, a - c)];
      case 'EQ003': return [x + '=' + rational(c - a*b, a)];
      case 'EQ004': return [x + '=' + a*(c - b)];
      case 'EQ005': return [x + '=' + rational(a, b)];
      case 'EQ006': return [x + '=' + Math.sqrt(a) + '∨' + x + '=' + (-Math.sqrt(a))];
      case 'EQ007': return [
        x + '=' + (Math.sqrt(b) - a) + '∨' + x + '=' + (-Math.sqrt(b) - a),
        x + '+' + a + '=' + Math.sqrt(b) + '∨' + x + '+' + a + '=' + (-Math.sqrt(b))
      ];
      case 'EQ008': return [x + '=' + a + '∨' + x + '=' + (-a)];
      case 'EQ009': return [x + '=' + (a + b) + '∨' + x + '=' + (a - b), x + '-' + a + '=' + b + '∨' + x + '-' + a + '=' + (-b)];
      case 'EQ010': return [x + '=' + a**b];
      case 'EQ011': return [x + '=' + (c - b)];
      case 'EQ012': return [x + '=' + (b*b - a), 'sqrt(' + x + '+' + a + ')^2=' + b + '^2', x + '+' + a + '=' + b*b];
      case 'EX001': return [String(a*(b + c) - d)];
      case 'EX002': return [rational(a*d + c*b, b*d)];
      case 'EX003': return [b + '/' + c];
      case 'EX004': return [(a + b) + '*' + x];
      case 'EX005': return [a + '*' + x + '+' + a*b];
      case 'EX006': return [a + '*(' + x + '+' + y + ')'];
      case 'EX007': return [a*a + '*' + x + '^2+' + 2*a*b + '*' + x + '+' + b*b];
      case 'EX008': return [a*a + '*' + x + '^2-' + 2*a*b + '*' + x + '+' + b*b];
      case 'EX009': return [x + '^' + (m + n)];
      case 'EX010': return [x + '^' + (m - n)];
      case 'EX011': return [x + '^' + m*n];
      case 'EX012': return ['1/' + x + '^' + n];
      case 'EX013': return [String(Math.sqrt(a))];
      case 'EX014': return ['|' + a + '*' + x + '+' + b + '|'];
      case 'EX015': return [a + '*' + x + '+' + b];
      case 'EX016': return [String(b - a)];
      case 'EX017': return ['1'];
      case 'EX018': return [String(b)];
      case 'EX019': return ['log(' + a + ';' + b*c + ')', 'log(' + a + ';' + b + '*' + c + ')'];
      case 'EX020': return ['log(' + a + ';' + rational(b, c) + ')', 'log(' + a + ';' + b + '/' + c + ')'];
      case 'EX021': return ['log(' + a + ';' + b**n + ')', 'log(' + a + ';' + b + '^' + n + ')'];
      case 'EX022': return ['log(10;' + b + ')/log(10;' + a + ')'];
      default: throw Error('Эталон отсутствует для ' + id);
    }
  }

  const sources = [() => () => 0, () => () => .75, () => () => .999,
    () => seeded(42), () => seeded(314159)];
  const verdict = proof => proof.statementProof?.classification ||
    (proof.fullyVerified ? proof.method : proof.factors.filter(factor => !factor.ok).map(factor => factor.id + '=' + factor.status).join(', '));
  for (const row of [...catalog.tasks,...catalog.legacyFractions]) {
    await record(row.id, async () => {
      const instances=[];
      for(const [index,makeRandom] of sources.entries()){
        const instance = tasks.generate(row, makeRandom());
        const field = await start(row.id, makeRandom());
        try {
          const first = field.transformationHistory.entries[0];
          same(first.snapshot.text, instance.structure.replace(/\s+/gu, ''), 'Воспроизводимость импорта');
          same(field.task.goal.structure, instance.goal.structure, 'Воспроизводимость цели');
          same(field.task.substitutions, instance.substitutions, 'Воспроизводимость подстановок');
          assert(first.proof.fullyVerified && field.transformationHistory.entries.length === 1, 'Начальное состояние истории');
          assert(!tasks.matches(field.task.goal, first.snapshot.expressionTree), 'Цель выполнена на старте');
          const [target] = solution(row.id, instance.substitutions);
          const targetTree = read(target);
          assert(tasks.matches(field.task.goal, targetTree), 'Эталон не удовлетворяет структуре цели: ' + target);
          const proof = await write(field, target);
          assert(field.taskCompleted && proof.fullyVerified && !proof.userConfirmation,
            row.id + ' не завершён: ' + first.snapshot.text + ' → ' + target + ' (' + verdict(proof) + ')');
          const reverse = equivalence.evaluate(targetTree,first.snapshot.expressionTree,undefined,{
            registry:Mathin.registry,solutionSets:true,autoODZ:false,initialSemanticDomain:first.proof.preservedSemanticDomain
          });
          assert(reverse.fullyVerified,`${target} → ${first.snapshot.text} (${verdict(reverse)})`);
          instances.push({
            sample:index,source:first.snapshot.text,goal:instance.goal.structure,tested_result:target,
            direct:verdict(proof),final:verdict(proof),goal_verdict:'completed',
            rules:proof.factors.find(factor=>factor.id==='trees')?.proof?.rule_ids||[],
            reverse:verdict(reverse),reverse_verified:reverse.fullyVerified
          });
        } finally {
          exit();
        }
      }
      return {instances};
    });
  }
  for (const [id,chain] of [
    ['INEQUALITY',['-2*x+3>8','-2*x>5','x<-5/2']],
    ['QUADRATIC-ORDER',['x^2-5*x+6≤0','(x-2)*(x-3)≤0','x≥2∧x≤3','x∈[2,3]']],
    ['LINEAR',['3*(x+2)-5=16','3*x+6-5=16','3*x+1=16','3*x=15','x=5']],
    ['QUADRATIC',['(x+5)^2=16','x+5=4∨x+5=-4','x=4-5∨x=-4-5','x=-1∨x=-9']],
    ['ABSOLUTE',['|x-5|=9','x-5=9∨x-5=-9','x=9+5∨x=-9+5','x=14∨x=-4']],
    ['RADICAL',['sqrt(x+5)=4','sqrt(x+5)^2=4^2','x+5=4^2','x+5=16','x=11']],
    ['LOG-EQUATION',['log(2;x+1)=3','2^3=x+1','8=x+1','x=8-1','x=7']],
    ['FRACTION',['12*(3/4+5/6)-1','12*(9/12+10/12)-1','12*19/12-1','19-1','18']],
    ['LOG-EXPRESSION',['2*(log(5;2)+log(5;3))-log(5;4)','2*log(5;6)-log(5;4)',
      'log(5;36)-log(5;4)','log(5;9)']]
  ]) {
    await record(`JUMP-${id}`,() => {
      const trees=chain.map(read);
      const initialSemanticDomain=equivalence.deriveRestrictions(trees[0],Mathin.registry);
      const compare=(i,j)=>equivalence.evaluate(trees[i],trees[j],undefined,{
        registry:Mathin.registry,solutionSets:true,autoODZ:false,initialSemanticDomain
      });
      const adjacent=trees.slice(1).map((_,i)=>compare(i,i+1));
      for (const [i,proof] of adjacent.entries())
        assert(proof.fullyVerified,`${chain[i]} → ${chain[i+1]} (${verdict(proof)})`);
      const forward=compare(0,trees.length-1), backward=compare(trees.length-1,0);
      assert(forward.fullyVerified && backward.fullyVerified,`Пропуск ${chain.length-2} шагов: ${verdict(forward)} / ${verdict(backward)}`);
      return {chain,forward:verdict(forward),backward:verdict(backward)};
    });
  }
  return {cases, templates: catalog.task_count+catalog.legacyFractions.length, samples_per_template: sources.length};
})()
