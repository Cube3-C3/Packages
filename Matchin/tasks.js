'use strict';

const createMatchinTasks = ({toAST,Editor, functions, variableSymbol, readNumber, catalogue, scalarRealSafe}) => {
  const {gcd, q, sameQ} = matchinRationals;
  const identifiers = /[\p{L}\p{M}\p{N}_]+/gu;
  const atom = /^(?:\p{L}[\p{L}\p{M}\p{N}_]*|\d+)$/u;
  const types = Object.freeze({
    expression: 'выражение',
    solution_set: 'множество решений',
    exact_number: 'точное число',
    positive_integer: 'положительное целое число'
  });

  async function load(element) {
    const data = element.textContent.trim();
    const response = data ? null : await fetch(element.dataset.src);
    if (response && !response.ok) throw Error('Каталог заданий недоступен (HTTP ' + response.status + ')');
    const catalog = data ? JSON.parse(data) : await response.json();
    if (catalog.id !== 'matchin_task_catalog' || catalog.schema_version !== '0.1.0' ||
        !Array.isArray(catalog.tasks) || catalog.tasks.length !== catalog.task_count ||
        new Set(catalog.tasks.map(row => row.id)).size !== catalog.task_count) {
      throw Error('Несовместимый каталог заданий');
    }
    const registered=pool(catalog).map(row=>row.id);
    const grouped=catalog.classes.flatMap(group=>group.subclasses.flatMap(part=>part.ids));
    if(new Set(grouped).size!==registered.length||grouped.length!==registered.length||
        registered.some(id=>!grouped.includes(id)))throw Error('Классификация не соответствует каталогу заданий');
    return catalog;
  }

  function draw(random) {
    const value = random();
    if (!Number.isFinite(value) || value < 0 || value >= 1) throw Error('Источник случайности должен возвращать число из [0, 1)');
    return value;
  }

  // Structural laws supply templates through their own registry.
  function pool(catalog){
    return [...catalog.tasks.filter(row=>row.category==='equations'),
      ...statementLaws.map(law=>({...law.task,category:'equations',name:law.title})),
      ...catalog.tasks.filter(row=>!['equations','expressions'].includes(row.category)),
      ...catalog.tasks.filter(row=>row.category==='expressions')];
  }

  function select(catalog, {id, category, family, ids} = {}, random = Math.random) {
    const candidates = pool(catalog).filter(row =>
      (!ids?.length || ids.includes(row.id)) &&
      (!id || row.id === id) && (!category || row.category === category) && (!family || row.family === family));
    if (!candidates.length) throw Error('Шаблон задания не найден');
    return candidates.length === 1 ? candidates[0] : candidates[Math.floor(draw(random) * candidates.length)];
  }

  function sample({integer, values, weights}, random) {
    if (integer) {
      const [min, max] = integer;
      const count = max - min + 1;
      if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || !Number.isSafeInteger(count) || count < 1) {
        throw Error('Некорректный диапазон параметра');
      }
      return min + Math.floor(draw(random) * count);
    }
    if (!values?.length) throw Error('Пустой список значений параметра');
    if (!weights) return values[Math.floor(draw(random) * values.length)];
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    if (weights.length !== values.length || !Number.isFinite(total) ||
        weights.some(weight => !Number.isFinite(weight) || weight <= 0)) throw Error('Некорректные веса параметра');
    let position = draw(random) * total;
    for (const [index, weight] of weights.entries()) {
      if (position < weight) return values[index];
      position -= weight;
    }
    return values.at(-1);
  }

  function operand(value) {
    if (typeof value !== 'string' && !Number.isSafeInteger(value)) throw Error('Некорректный операнд параметра');
    const text = String(value).trim();
    if (!text || text.includes('?')) throw Error('Некорректный операнд параметра');
    return atom.test(text) ? text : '(' + text + ')';
  }

  const complete = view => !!(view.complete && view.text && !view.rejection &&
    !view.pending && !view.rollback && !view.drafts.length);

  // Check each omission with the same parser and algebra as the proof worker.
  function importTask(editor,formula){
    let text=formula.replace(/\s+/gu,'');
    const parse=value=>{
      const reader=new Editor({fractionShells:true});
      try{
        const view=reader.dispatch({type:'INSERT',text:value,origin:'PASTE'});
        if(!complete(view))return null;
        return JSON.stringify(toAST(view.expressionTree));
      }finally{reader.dispose();}
    };
    const expected=parse(text);
    if(!expected)throw Error('Не удалось прочитать условие задания');
    for(let i=text.length-2;i>0;i--){
      if(text[i]!=='*'||!/[\p{L}(]/u.test(text[i+1])||!/[\p{L}\d)]/u.test(text[i-1]))continue;
      const shorter=text.slice(0,i)+text.slice(i+1);
      if(parse(shorter)===expected)text=shorter;
    }
    const view=editor.dispatch({type:'INSERT',position:0,text,origin:'TASK'});
    if(!complete(view)||JSON.stringify(toAST(view.expressionTree))!==expected)
      throw Error('Изменилась структура условия');
    return view;
  }

  function importFormula(editor, formula) {
    const text = formula.replace(/\s+/gu, '');
    const view = editor.dispatch({type: 'INSERT', position: 0, text, origin: 'PASTE'});
    const source=view.map.filter(token=>!token.autoGroup?.mandatory).map(token=>token.char).join('');
    if (source !== text || !complete(view)) {
      throw Error(view.rejection?.reason || view.pending?.reason || 'Формула не собрана целиком');
    }
    return view;
  }

  function compileGoal(structure, {type, exclude = []}, requirements) {
    if (!Object.hasOwn(types, type) || requirements.some(rule => rule !== 'reduced_fraction')) {
      throw Error('Неизвестное ограничение цели');
    }
    // Read the template with the ordinary block reader. The temporary variable
    // becomes a wildcard only in this detached pattern.
    const marker = [...'ξϖψϡ'].find(letter => !structure.includes(letter));
    if (!marker) throw Error('Не удалось обозначить свободные позиции цели');
    const reader = new Editor({cache: false});
    try {
      const view = importFormula(reader, structure.replaceAll('?', marker));
      let slots = 0;
      const bind = node => {
        if (node.kind === 'variable' && variableSymbol(node) === marker) {
          slots++;
          return {kind: 'task_slot'};
        }
        return {...node, children: node.children.map(bind)};
      };
      const pattern = bind(view.expressionTree);
      if (!slots || slots !== structure.split('?').length - 1) throw Error('Не удалось собрать свободные позиции цели');
      return {structure, type, exclude, requirements, pattern, view, marker};
    } finally {
      reader.dispose();
    }
  }

  function generate(template, random = Math.random) {
    const substitutions = Object.fromEntries(Object.entries(template.parameters).map(([name, spec]) =>
      [name, sample(spec, random)]));
    if(template.category==='inequalities'&&template.family==='quadratic'){
      // Expand k(ux-p)(vx-r) with distinct rational roots p/u and r/v.
      const {k,p,u,r,v}=substitutions;
      Object.assign(substitutions,{a:k*u*v,b:-k*(p*v+r*u),c:k*p*r});
    }
    const bind = formula => formula.replace(identifiers, (name, offset) => {
      if (!Object.hasOwn(substitutions, name)) return name;
      // Preserve whole function names at call sites.
      if (Object.hasOwn(functions, name) && formula.slice(offset + name.length).trimStart().startsWith('(')) return name;
      return operand(substitutions[name]);
    });
    const {structure, slots, requirements = []} = template.goal;
    const slot = slots['?'];
    return {
      id: template.id,
      structure: bind(template.structure),
      substitutions,
      goal: compileGoal(bind(structure), {
        ...slot, exclude: (slot.exclude || []).map(name =>
          String(Object.hasOwn(substitutions, name) ? substitutions[name] : name).normalize('NFC'))
      }, requirements)
    };
  }

  function unwrap(node) {
    while (node?.children?.length === 1 && (node.kind === 'expression' || node.kind === 'collection' && node.grouped)) {
      node = node.children[0];
    }
    return node;
  }

  function signed(node) {
    node = unwrap(node);
    if (node?.kind === 'unod' && node.position === 'prefix' && ['+', '-', '−'].includes(node.operator)) {
      return [unwrap(node.children[0]), node.operator === '+' ? 1n : -1n];
    }
    return [node, 1n];
  }

  function integerLiteral(node) {
    const [value, sign] = signed(node);
    const leaf = value?.kind === 'number' && value.children.length === 1 ? value.children[0] : value;
    return leaf?.kind === 'integer' ? sign * BigInt(leaf.value) : null;
  }

  function fraction(node) {
    if (node?.kind !== 'binod' || node.operator !== '/') return null;
    const [n, d] = node.children.map(integerLiteral);
    return n === null || d === null || !d || gcd(n, d) !== 1n ? null : {n, d};
  }

  function exactNumber(node) {
    const [value, sign] = signed(node);
    const number = ['number', 'integer'].includes(value?.kind) ? readNumber(value) : fraction(value);
    return number && q(sign * number.n, number.d);
  }

  function containsExcluded(node, exclude) {
    const name = node.kind === 'variable' ? variableSymbol(node) : node.kind === 'function_name' ? node.value : null;
    return !!(name && exclude.includes(name.normalize('NFC'))) || node.children.some(child => containsExcluded(child, exclude));
  }

  function matchesSlot(node, goal) {
    if (goal.exclude.length && containsExcluded(node, goal.exclude)) return false;
    if (goal.type === 'expression') {
      return ['number', 'integer', 'variable', 'binod', 'unod', 'function', 'quantity'].includes(node.kind);
    }
    const value = exactNumber(node);
    return !!value && (goal.type === 'exact_number' || value.d === 1n && value.n > 0n);
  }

  function flatten(node, operator, kind) {
    node = unwrap(node);
    return node.kind === kind && node.operator === operator
      ? node.children.flatMap(child => flatten(child, operator, kind))
      : [node];
  }

  function permute(patterns, nodes, match) {
    if (patterns.length !== nodes.length) return false;
    const edges = patterns.map(pattern => nodes.map(node => match(pattern, node)));
    const owners = nodes.map(() => -1);
    // Each operand participates once. Slots never share a binding.
    const assign = (index, visited) => edges[index].some((compatible, at) => {
      if (!compatible || visited.has(at)) return false;
      visited.add(at);
      if (owners[at] >= 0 && !assign(owners[at], visited)) return false;
      owners[at] = index;
      return true;
    });
    return patterns.every((_, index) => assign(index, new Set()));
  }

  function matches(goal, tree, context = {}) {
    const root = unwrap(tree);
    const hasHole = node => node.kind === 'hole' || node.children.some(hasHole);
    if (!root || hasHole(root)) return false;
    if(goal.type==='solution_set'){
      // Only test the shape here. The history owns semantic equivalence.
      const isolated=n=>n?.[0]==='atom'&&JSON.parse(n[1])[0]==='var';
      const literal=n=>n?.[0]==='int'||n?.[0]==='rat'||
        n?.[0]==='neg'&&literal(n[1])||n?.[0]==='div'&&literal(n[1])&&literal(n[2]);
      const solved=n=>{
        if(n[0]?.startsWith('logic:'))return ['logic:group','logic:∧','logic:∨'].includes(n[0])&&n.slice(1).every(solved);
        if(n[0]==='membership')return n[5]===1&&isolated(n[6])&&n.slice(7).every(literal);
        return ['lt','gt','le','ge','neq','eq'].includes(n[0])&&
          (isolated(n[1])&&literal(n[2])||isolated(n[2])&&literal(n[1]));
      };
      return solved(toAST(root));
    }
    if (goal.requirements.includes('reduced_fraction') && !(fraction(root)?.d > 0n)) return false;
    const laws = catalogue(context)?.operatorLaws.properties;
    const match = (pattern, node) => {
      pattern = unwrap(pattern);
      node = unwrap(node);
      if (!node || node.kind === 'hole') return false;
      if (pattern.kind === 'task_slot') return matchesSlot(node, goal);
      if (pattern.kind !== node.kind || pattern.operator !== node.operator || pattern.position !== node.position) return false;
      if (pattern.kind === 'variable') return variableSymbol(pattern)?.normalize('NFC') === variableSymbol(node)?.normalize('NFC');
      if (pattern.kind === 'number') {
        const a = readNumber(pattern), b = readNumber(node);
        return !!a && !!b && sameQ(a, b);
      }
      if (pattern.value !== node.value) return false;
      const left = pattern.children, right = node.children;
      if (left.length === right.length && left.every((child, index) => match(child, right[index]))) return true;

      const operator = node.operator;
      const properties = node.kind === 'collection' && ['∨', '∧'].includes(operator)
        ? ['associative', 'commutative']
        : node.kind === 'binod' ? laws?.[{'+': 'add', '*': 'mul'}[operator]] : null;
      if (!properties?.includes('commutative') || node.kind === 'binod' && !scalarRealSafe(node, context)) return false;
      if (permute(left, right, match)) return true;
      return properties.includes('associative') &&
        permute(flatten(pattern, operator, node.kind), flatten(node, operator, node.kind), match);
    };
    return match(goal.pattern, root);
  }

  function describe(goal) {
    const hints = ['? — ' + types[goal.type]];
    if (goal.exclude.length) hints.push('исключить ' + goal.exclude.join(', '));
    if (goal.requirements.includes('reduced_fraction')) hints.push('несократимая дробь');
    return hints.join(' · ');
  }

  return {load, pool, select, generate, complete, importTask, importFormula, matches, describe};
};
