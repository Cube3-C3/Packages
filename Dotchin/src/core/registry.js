

// module: registry.js

// Canonical symbols are placed by the same law as the directly typed result.
// The two source identities survive in provenance for replay and inverse edits.
const contextIntegrations = [
  { id: 'unary.plus-minus', scale: 'symbol', source: ['+', '-'], trigger: 'second-symbol',
    roles: ['prefix operator', 'prefix operator'], result: '±', law: 'unary.prefix', owner: 'unod',
    allows: ({ offers }) => offers.some(offer => offer.law === 'unary.prefix' &&
      offer.match('+') && offer.match('-')), reverse: { when: 'offer-unavailable' } },
  { id: 'logic.comma-space', scale: 'symbol', source: [',', ' '], trigger: 'second-symbol',
    roles: ['relation end','separator modifier'], result: '∧', law: 'collection.link', owner: 'collection',
    provisional: true, reverse: { when: 'offer-unavailable', fallback: 'number.decimal' } },
  { id: 'binary.plus-minus', scale: 'symbol', source: ['+', '-'], trigger: 'second-symbol',
    roles: ['binary operator','alternative'], result: '±', law: 'binary.link', owner: 'binod',
    allows: ({frame}) => frame.frameKind==='root' || !!frame.relation?.meta.comparison, reverse: { when: 'offer-unavailable' } },
  { id: 'arguments.comma-space', scale: 'symbol', source: [',', ' '], trigger: 'second-symbol',
    roles: ['decimal or argument separator', 'separator modifier'], result: ';', law: 'arguments.separator', owner: 'argument_list',
    allows: ({ offers }) => offers.some(offer => offer.match(',') &&
      ['number.decimal', 'arguments.separator'].includes(offer.law)), reverse: { when: 'offer-unavailable', fallback: 'number.decimal' } },
  { id: 'arguments.dot-comma', scale: 'symbol', source: ['.', ','], trigger: 'second-symbol',
    roles: ['decimal or separator prefix', 'separator modifier'], result: ';', law: 'arguments.separator', owner: 'argument_list',
    provisional: true, reverse: { when: 'offer-unavailable', fallback: 'number.decimal' } },
  { id: 'logic.implication', scale: 'symbol', source: ['=', '>'], trigger: 'second-symbol',
    roles: ['implication prefix', 'logical completion'], result: '⇒', law: 'collection.link', owner: 'collection',
    provisional: true, reverse: { when: 'offer-unavailable' } },
  { id: 'relation.not-equal', scale: 'symbol', source: ['\\', '='], trigger: 'second-symbol',
    roles: ['comparison prefix', 'comparison completion'], result: '≠', law: 'relation.link', owner: 'relation',
    provisional: true, reverse: { when: 'offer-unavailable' } },
  ...[['<', '=', '≤'], ['>', '=', '≥'], ['!', '=', '≠'], ['=', '=', '=']].map(([head, tail, result]) => ({
    id: `relation.extend.${head}${tail}`, scale: 'symbol', source: [head, tail], trigger: 'second-symbol',
    roles: ['comparison', 'comparison'], result, law: 'relation.extend', owner: 'relation', projection: 'source',
    reverse: { when: 'comparison-shape-changed' } })),
  { id: 'number.closed-integer-period', scale: 'structure', source: ['fractional number', 'closed group'], trigger: 'group.close',
    roles: ['implicit left factor', 'implicit right group containing one integer number'], result: 'periodic', owner: 'fractional',
    allows: ({ builder, frame, closing }) => builder.periodCandidate(frame, closing),
    apply: (builder, candidate) => builder.moveGroupIntoPeriod(candidate),
    reverse: { when: 'group-shape-or-neighbor-changed' } }
];

const sourceSymbols = token => token.integration
  ? token.integration.source.map(part => ({ ...part, integrationOrigin: token.integration.id, integrationAnchor: token.id })) : [token];
const hasSource = (token, id) => sourceSymbols(token).some(part => part.id === id);

// Normative order: Dochin 01, 24.10.2026 → the supplied 15-block notation.
// Symbol vocabulary and numerical budgets are an editable implementation profile.
const block = (name, family, slots, extra = {}) => ({ name, family, slots, ...extra });
const registry = {
  executor,
  version: 'Dochin 1.5 / profile-3-dimensional-flow',
  limits: { interpretations:128, symbols:128, boundaries:32, floors:5, groups:8, collections:3,
    functions:3, powers:3, roots:3, indices:3, digits:128, name:128, index:128, members:128,
    nodes:768, depth:40, sourceTokens:4096 },
  blocks: {
    unod: block('УНОД', 'operation', ['operator', 'operand'], { prefix: ['+', '-', '−', '√', '¬', '±'], postfix: ['!', '%', '‰'], scales: {'%':1/100, '‰':1/1000}, circumfix: ['|', '|'], priority: 30 }),
    binod: block('БИНОД', 'operation', ['left', 'operator', 'right']),
    integer: block('Целая часть', 'numeric', ['digits'], { alphabet: 'digit', limit: 'digits' }),
    fractional: block('Дробная часть', 'numeric', ['digits', 'periodic?'], { alphabet: 'digit', limit: 'digits' }),
    periodic: block('Периодическая часть', 'numeric', ['open', 'digits', 'close'], { alphabet: 'digit', limit: 'digits' }),
    number: block('Число', 'operand', ['integer', 'decimal?', 'fractional?']),
    variable_base: block('Имя', 'named', ['name'], { alphabet: 'letter', limit: 'name' }),
    variable: block('Переменная', 'operand', ['base', 'index_list?']),
    function_name: block('Имя функции', 'named', ['name'], { alphabet: 'letter', limit: 'name' }),
    function: block('Функция', 'operand', ['name', 'argument_list']),
    unit_name: block('Единица измерения', 'named', ['name'], { alphabet: 'letter', limit: 'name' }),
    compound_unit: block('Составной ЕИ', 'collection', ['unit_expression']),
    quantity: block('Величина', 'operand', ['scalar_operand', 'unit_name | compound_unit'], { revise: 'reviseQuantity' }),
    index_list: block('Список индексов', 'list', ['index…'], { alphabet: 'index', separator: ',', min: 1 }),
    argument_list: block('Список аргументов', 'list', ['open', 'argument…', 'close'], { separator: [',', ';'], min: 1 }),
    expression: block('Выражение', 'expression', ['operand', 'group?']),
    relation: block('Отношение', 'relation', ['expression | argument_list', 'comparison', 'expression | domain']),
    domain: block('ОДЗ', 'list', ['set_name | open, argument…, close']),
    collection: block('Коллекция', 'collection', ['relation…', 'logical…'], { min: 1 })
  },
  arithmetic: {
    '±': { priority: 10, associativity: 'left' }, '+': { priority: 10, associativity: 'left' }, '-': { priority: 10, associativity: 'left' }, '−': { priority: 10, associativity: 'left' },
    '*': { priority: 20, associativity: 'left' }, '×': { priority: 20, associativity: 'left' }, '·': { priority: 20, associativity: 'left' },
    ':': { priority: 20, associativity: 'left', inline:true }, '/': { priority: 20, associativity: 'left' }, '÷': { priority: 20, associativity: 'left' },
    '^': { priority: 40, associativity: 'right' }
  },
  comparison: ['=', '≠', '<', '>', '≤', '≥'],
  membership: {
    operator:'∈', separator:',', maxArity:5,
    named:{N:'ℕ', 'ℕ':'ℕ', Z:'ℤ', 'ℤ':'ℤ', Q:'ℚ', 'ℚ':'ℚ', R:'ℝ', 'ℝ':'ℝ'},
    ranges:{'(':[')',']'], '[':[']',')'], '{':['}']}
  },
  integrations: contextIntegrations,
  logicalWords: { 'И':'∧', 'ИЛИ':'∨', AND:'∧', OR:'∨' },
  logical: ['∧', '∨', '⊕', '⇒', '⇔', '&'],
  decimal: [',', '.'],
  enclosures: {
    group:{family:'group',label:'группа',domain:'expression-or-collection',kinds:['expression','collection'],flag:['grouped',true],symbols:'groups',frame:'group',openLaw:'group.open',closeLaw:'group.close',laws:['group.open','group.close']},
    module:{family:'module',label:'модуль',domain:'expression',kinds:['unod'],flag:['position','circumfix'],symbols:{'|':'|'},frame:'module',openLaw:'module.open',closeLaw:'module.close',laws:['module.open','module.close']},
    period:{family:'period',label:'период',domain:'period',kinds:['periodic'],symbols:{'(':')'},frame:'period',closeLaw:'period.close',autoKey:'period',autoRequires:'digits',laws:['number.period','period.close']},
    arguments:{family:'arguments',label:'список аргументов',domain:'list',kinds:['argument_list'],symbols:{'(':')'},frame:'arguments',closeLaw:'arguments.close',autoKey:'arguments',autoRequires:'operand',separators:[',',';'],laws:['variable.call','arguments.close']},
    domain:{family:'domain',label:'ОДЗ',domain:'domain',kinds:['domain'],flag:['enclosed',true],symbols:'domain',frame:'domain',separators:[','],laws:['domain.open','domain.close']},
    indices:{family:'indices',label:'список индексов',domain:'list',kinds:['index_list'],optional:true,symbols:'indices',frame:'indices',closeLaw:'indices.close',separators:[','],laws:['indices.open','indices.close']}
  },
  groups: { '(': ')', '[': ']', '{': '}' },
  // Registered function signatures are executable arity constraints.
  // Unregistered identifiers may still become generic functions when called.
  functions: {
    sin: { arity: 1 }, cos: { arity: 1 }, tan: { arity: 1 }, cot: { arity: 1 }, sec: { arity: 1 }, csc: { arity: 1 },
    arcsin: { arity: 1 }, arccos: { arity: 1 }, arctan: { arity: 1 }, arccot: { arity: 1 },
    sinh: { arity: 1 }, cosh: { arity: 1 }, tanh: { arity: 1 }, ln: { arity: 1 }, lg: { arity: 1 }, log: { arity: 2, lanes: { lower: 0, center: 1 } }, exp: { arity: 1 },
    root: { arity: 2, minArity: 1, lanes: { center: 0, upper: 1 }, defaults: { 1: 2 } }, sqrt: { arity: 2, minArity: 1, lanes: { center: 0, upper: 1 }, defaults: { 1: 2 } }, abs: { arity: 1 }, sign: { arity: 1 }, floor: { arity: 1 }, ceil: { arity: 1 },
    pow: { arity: 2 }
  },
  // Bootstrap aliases. The reference dataset units.json can replace this profile later.
  unitPrefixes: { 'мк': { radix: 10, exponent: -6 } },
  units: {
    m: 'metre', м: 'metre', км: 'kilometre', km: 'kilometre', см: 'centimetre', cm: 'centimetre', мм: 'millimetre', mm: 'millimetre',
    с: 'second', s: 'second', сек: 'second', мин: 'minute', min: 'minute', ч: 'hour', h: 'hour', час: 'hour',
    кг: 'kilogram', kg: 'kilogram', г: 'gram', g: 'gram', кмч: 'kilometre_per_hour', 'м/с': 'metre_per_second',
    k: 'kelvin', K: 'kelvin', К: 'kelvin', С: 'celsius_interval', '°C': 'celsius_interval', '°С': 'celsius_interval', '°F': 'fahrenheit_interval', '°Ф': 'fahrenheit_interval', A: 'ampere', mol: 'mole', моль: 'mole', N: 'newton', Н: 'newton', Па: 'pascal', Pa: 'pascal',
    кДж: 'kilojoule', kJ: 'kilojoule', Дж: 'joule', J: 'joule', Вт: 'watt', W: 'watt', В: 'volt', V: 'volt', Ом: 'ohm', Ω: 'ohm'
  },
  // Final-distribution profile. Prefix powers are retained by radix so that
  // decimal (10) and sexagesimal (60) conversions remain independently visible.
  unitDefinitions: {
    metre: { canonical: 'м', dimensions: { L: 1 } },
    kilometre: { canonical: 'м', dimensions: { L: 1 }, prefix: { radix: 10, exponent: 3 } },
    centimetre: { canonical: 'м', dimensions: { L: 1 }, prefix: { radix: 10, exponent: -2 } },
    millimetre: { canonical: 'м', dimensions: { L: 1 }, prefix: { radix: 10, exponent: -3 } },
    second: { canonical: 'с', dimensions: { T: 1 } },
    minute: { canonical: 'с', dimensions: { T: 1 }, prefix: { radix: 60, exponent: 1 } },
    hour: { canonical: 'с', dimensions: { T: 1 }, prefix: { radix: 60, exponent: 2 } },
    kilogram: { canonical: 'кг', dimensions: { M: 1 } },
    gram: { canonical: 'кг', dimensions: { M: 1 }, prefix: { radix: 10, exponent: -3 } },
    kelvin: { canonical: 'К', dimensions: { Θ: 1 } },
    celsius_interval: { canonical: 'К', dimensions: { Θ: 1 }, temperatureInterval: true, scale: 1 },
    fahrenheit_interval: { canonical: 'К', dimensions: { Θ: 1 }, temperatureInterval: true, scale: 5 / 9 },
    metre_per_second: { canonical: 'м/с', dimensions: { L: 1, T: -1 } },
    kilometre_per_hour: { canonical: 'м/с', dimensions: { L: 1, T: -1 }, scale: 5 / 18, exactScale: { numerator: '5', denominator: '18' } },
    joule: { canonical: 'Дж', dimensions: { M: 1, L: 2, T: -2 } },
    kilojoule: { canonical: 'Дж', dimensions: { M: 1, L: 2, T: -2 }, prefix: { radix: 10, exponent: 3 } },
    newton: { canonical: 'Н', dimensions: { M: 1, L: 1, T: -2 } },
    pascal: { canonical: 'Па', dimensions: { M: 1, L: -1, T: -2 } },
    watt: { canonical: 'Вт', dimensions: { M: 1, L: 2, T: -3 } },
    volt: { canonical: 'В', dimensions: { M: 1, L: 2, T: -3, I: -1 } },
    ampere: { canonical: 'А', dimensions: { I: 1 } },
    mole: { canonical: 'моль', dimensions: { N: 1 } },
    ohm: { canonical: 'Ом', dimensions: { M: 1, L: 2, T: -3, I: -2 } }
  },
  implicitMultiplication: true, indexBoundaryExit:true,
  auto: { period: false, arguments: false, freeGroup: false, module: false },
  alphabets: {
    digit: c => /^[0-9]$/u.test(c),
    letter: c => /^[\p{L}\p{M}]$/u.test(c),
    index: c => /^[\p{L}\p{M}0-9]$/u.test(c)
  }
};
const names = Object.fromEntries(Object.entries(registry.blocks).map(([k, v]) => [k, v.name]));

// Unit aliases are resolved from the right: a registered base unit may be
// preceded by a registered SI prefix (`мк` + `с` -> `мкс`). This prevents a
// shorter alias such as `м` from consuming the beginning of a longer unit.
function resolveUnitAlias(value, R = registry) {
  if (Object.hasOwn(R.units, value)) return { id: R.units[value], prefix: null };
  const prefixes = Object.keys(R.unitPrefixes || {}).sort((a, b) => b.length - a.length);
  for (const prefix of prefixes) {
    if (!value.startsWith(prefix)) continue;
    const baseAlias = value.slice(prefix.length);
    if (Object.hasOwn(R.units, baseAlias)) return { id: R.units[baseAlias], prefix: R.unitPrefixes[prefix] };
  }
  return null;
}
function unitAliasPrefix(value, R = registry) {
  if (Object.keys(R.units).some(alias => alias.startsWith(value))) return true;
  for (const prefix of Object.keys(R.unitPrefixes || {})) {
    if (prefix.startsWith(value)) return true;
    if (value.startsWith(prefix) && Object.keys(R.units).some(alias => alias.startsWith(value.slice(prefix.length)))) return true;
  }
  return false;
}

const isPower = n => n?.kind === 'binod' && (n.meta.operator || n.meta.op) === '^' && children(n).length === 2;
const closedGroup = n => n?.kind === 'expression' && n.meta.grouped && n.meta.closed && !n.meta.waitingContent;
const signedInteger = (n, unsigned = false) => {
  if (!isNode(n)) return false;
  if (n.kind === 'number') return children(n).length === 1 && children(n)[0].kind === 'integer' && /^\d+$/u.test(nodeText(n));
  const [body] = children(n);
  if (closedGroup(n)) return children(n).length === 1 && signedInteger(body, unsigned);
  const signs = unsigned ? ['+'] : ['+', '-', '−'];
  if (n.kind === 'unod' && n.meta.position === 'prefix' && signs.includes(n.parts[0]?.char))
    return children(n).length === 1 && (body?.kind === 'number' || isPower(body)) && signedInteger(body, unsigned);
  if (!isPower(n)) return false;
  const [base, exponent] = children(n);
  return signedInteger(base, unsigned) && signedInteger(exponent, true);
};
const quantityParts = n => {
  const parts = children(n), unit = parts.find(p => ['unit_name', 'compound_unit'].includes(p.kind));
  return { value: parts.find(p => p !== unit), unit };
};
function redistributeQuantityPower(n) {
  if (!isPower(n)) return null;
  const [group, exponent] = children(n);
  if (!signedInteger(exponent) || !closedGroup(group)) return null;
  let operands = children(group);
  while (operands.length === 1 && closedGroup(operands[0]))
    operands = children(operands[0]);
  if (operands.length !== 1) return null;
  const [base] = operands;
  const components = base.kind === 'quantity' ? quantityParts(base) : redistributeQuantityPower(base);
  if (!components?.value || !components.unit) return null;
  const operatorId = n.parts.find(p => p.role === 'operator')?.id;
  const derivedPower = (component, operand) => ({
    id: `${n.id}:derived:${component}`, kind: 'binod',
    meta: { operator: '^', priority: n.meta.priority, derived: true, sourceOperation: n.id, sourceOperator: operatorId, component },
    parts: [operand, exponent]
  });
  return { sourceOperation: n.id, sourceOperator: operatorId,
    value: derivedPower('value', components.value), unit: derivedPower('unit', components.unit) };
}
function* dimensionalScopes(n) {
  const redistribution = redistributeQuantityPower(n);
  if (redistribution || n.kind === 'quantity') yield { source: n, redistribution };
  else for (const child of children(n)) yield* dimensionalScopes(child);
}

// Converts an already assembled AST dimension subtree into canonical units.
// This is deliberately downstream of registration: it never reparses input text.
function normalizeDimension(tree, R = registry) {
  const unitByAlias = R.units, defs = R.unitDefinitions;
  const clean = obj => Object.fromEntries(Object.entries(obj).filter(([,v]) => v));
  const merge = (a, b, sign = 1) => {
    const out = { ...a };
    for (const [k,v] of Object.entries(b)) out[k] = (out[k] || 0) + sign * v;
    return clean(out);
  };
  const scalePrefix = (target, prefix, power) => {
    if (!prefix) return;
    target[prefix.radix] = (target[prefix.radix] || 0) + prefix.exponent * power;
    if (!target[prefix.radix]) delete target[prefix.radix];
  };
  const kids = n => (n?.parts || []).filter(p => p && typeof p === 'object' && p.kind);
  const textOf = n => (n?.parts || []).map(p => p?.char || (p?.kind ? textOf(p) : '')).join('');
  const opOf = n => n?.meta?.operator || n?.meta?.op || n?.parts?.find(p => p?.role === 'operator')?.char;
  const scaleOf=n=>n?.kind==='unod'&&n.meta.position==='postfix'
    ? R.blocks.unod.scales?.[opOf(n)] : undefined;
  const numeric = n => {
    if (!n) return NaN;
    if (n.kind === 'number' || n.kind === 'integer') return Number(textOf(n).replace(',', '.'));
    if (n.kind === 'expression' && kids(n).length === 1) return numeric(kids(n)[0]);
    if (isPower(n)) return Math.pow(numeric(kids(n)[0]), numeric(kids(n)[1]));
    if (n.kind === 'unod' && kids(n).length === 1) {
      const operator = n.parts.find(p => p?.role === 'operator')?.char;
      const value = numeric(kids(n)[0]);
      if(scaleOf(n)!=null)return value*scaleOf(n);
      return operator === '-' || operator === '−' ? -value : operator === '+' ? value : NaN;
    }
    return NaN;
  };
  const containsKind = (n, kind) => !!n && (n.kind === kind || kids(n).some(k => containsKind(k, kind)));
  const empty = () => ({ dimensions: {}, prefixes: {}, units: {}, scalarFactors: {}, coefficient: 1, affine: false });
  const combine = (a, b) => ({
    dimensions: merge(a.dimensions, b.dimensions),
    prefixes: merge(a.prefixes, b.prefixes),
    units: merge(a.units, b.units),
    scalarFactors: merge(a.scalarFactors, b.scalarFactors),
    coefficient: a.coefficient * b.coefficient,
    affine: a.affine || b.affine
  });
  const exponentOf = n => {
    const exponent = numeric(n);
    if (!signedInteger(n) || !Number.isInteger(exponent) || Math.abs(exponent) > 99)
      throw Error('Степень ЕИ должна быть целым числом не более двух знаков');
    return exponent;
  };
  const addScalar = (out, scalar, power) => {
    if(scaleOf(scalar)!=null){
      out.coefficient*=Math.pow(scaleOf(scalar),power);
      return addScalar(out,kids(scalar)[0],power);
    }
    if (scalar.meta?.derived && isPower(scalar)) {
      const [base, exponent] = kids(scalar);
      addScalar(out, base, power * exponentOf(exponent));
      return;
    }
    // Numeric groups and unary numeric values normalize as coefficients too;
    // compound symbolic values remain preserved as one scalar factor.
    const value = numeric(scalar);
    if (Number.isFinite(value)) {
      out.coefficient *= Math.pow(value, power);
      return;
    }
    if (containsKind(scalar, 'function')) throw Error('Функция не может быть скалярным операндом величины');
    const key = textOf(scalar);
    if (!key) throw Error('Пустой скалярный операнд величины');
    out.scalarFactors[key] = (out.scalarFactors[key] || 0) + power;
    if (!out.scalarFactors[key]) delete out.scalarFactors[key];
  };
  const walkQuantity = (n, scalarPower = 1, unitPower = 1) => {
    const {value: scalar, unit} = quantityParts(n);
    if (!unit || !scalar || containsKind(scalar, 'function')) throw Error('Величина требует скалярный операнд (не функцию) и ЕИ');
    const out = walk(unit, unitPower);
    addScalar(out, scalar, scalarPower);
    return out;
  };
  const walk = (n, power = 1) => {
    if (!n) throw Error('Пустой узел размерности');
    if (n.kind === 'expression') {
      const c = kids(n); if (c.length !== 1) throw Error('Неполная группа размерности');
      return walk(c[0], power);
    }
    if (n.kind === 'compound_unit') {
      const c = kids(n); if (c.length !== 1) throw Error('Составная ЕИ должна содержать одно выражение ЕИ');
      return walk(c[0], power);
    }
    if (n.kind === 'quantity') return walkQuantity(n, power, power);
    if (n.kind === 'number' || n.kind === 'integer' || n.kind === 'variable') {
      const out = empty();
      addScalar(out, n, power);
      return out;
    }
    if (n.kind === 'unit_name') {
      const resolved = resolveUnitAlias(textOf(n), R), id = resolved?.id, def = defs[id];
      if (!def) throw Error(`Нет данных нормализации для ЕИ: ${textOf(n)}`);
      const out = empty();
      for (const [k,v] of Object.entries(def.dimensions)) out.dimensions[k] = v * power;
      out.units[def.canonical] = power;
      scalePrefix(out.prefixes, def.prefix, power);
      scalePrefix(out.prefixes, resolved.prefix, power);
      out.coefficient *= Math.pow(def.scale ?? 1, power);
      out.affine = !!def.affine;
      return out;
    }
    if (n.kind === 'unod') {
      const c = kids(n);
      if (c.length !== 1) throw Error('Унарный скалярный операнд неполон');
      const out = walk(c[0], power);
      const operator = n.parts.find(p => p?.role === 'operator')?.char;
      if(scaleOf(n)!=null)out.coefficient*=Math.pow(scaleOf(n),power);
      if (operator === '-' || operator === '−') out.coefficient *= Math.pow(-1, power);
      return out;
    }
    if (n.kind === 'binod') {
      const c = kids(n), op = opOf(n);
      if (c.length < 2) throw Error('БИНОД размерности требует не менее двух операндов');
      if (op === '^' && c.length !== 2) throw Error('Степень требует ровно два операнда');
      if (op === '^') {
        const redistribution = redistributeQuantityPower(n);
        if (redistribution) {
          const out = walk(redistribution.unit, power);
          addScalar(out, redistribution.value, power);
          return out;
        }
        const exponent = exponentOf(c[1]);
        // In `2км^10`, exponentiation binds to the unit, not to the
        // numeric/scalar coefficient. Parenthesizing `(2км)^10` makes it
        // an exponent of the complete quantity instead.
        if (c[0].kind === 'quantity') return walkQuantity(c[0], power, power * exponent);
        return walk(c[0], power * exponent);
      }
      const explicitOps = n.parts.filter(p => p?.role === 'operator').map(p => p.char);
      let explicitIndex = 0;
      const chainOps = c.slice(1).map((_, i) => n.meta.implicit || n.meta.implicitGaps?.includes(i + 1) ? '*' : explicitOps[explicitIndex++]);
      if (chainOps.some(value => !['*','×','·','/',':','÷'].includes(value))) throw Error(`Недопустимый оператор размерности: ${chainOps.find(value => !['*','×','·','/',':','÷'].includes(value))}`);
      let out = walk(c[0], power);
      for (let i = 1; i < c.length; i++) out = combine(out, walk(c[i], ['*','×','·'].includes(chainOps[i - 1]) ? power : -power));
      return out;
    }
    throw Error(`Узел ${n.kind} не является допустимой частью размерности`);
  };
  const result = walk(tree);
  const formatPowers = obj => Object.entries(obj).sort((a,b) => Number(a[0])-Number(b[0])).map(([k,v]) => `${k}${v < 0 ? '^' + v : v > 1 ? '^' + v : ''}`).join('*') || '1';
  const formatFactors = obj => Object.entries(obj).sort((a,b) => a[0].localeCompare(b[0])).map(([k,v]) => `${k}${v === 1 ? '' : '^' + v}`).join('*');
  const formatUnits = obj => { const order = ['м','с','кг','К','моль','А','Дж','Н','Па','Вт','В','Ом']; const entries = Object.entries(obj).sort((a,b) => order.indexOf(a[0]) - order.indexOf(b[0])); const top = entries.filter(([,v]) => v > 0).map(([k,v]) => `${k}${v === 1 ? '' : '^' + v}`).join('*') || '1'; const down = entries.filter(([,v]) => v < 0).map(([k,v]) => `${k}${v === -1 ? '' : '^' + (-v)}`).join('*'); const bottom = down.includes('*') ? `(${down})` : down; return bottom ? `${top}/${bottom}` : top; };
  const prefixText = formatPowers(result.prefixes), scalarText = formatFactors(result.scalarFactors);
  const factors = [result.coefficient === 1 ? '' : String(result.coefficient), scalarText, prefixText === '1' ? '' : prefixText, formatUnits(result.units)].filter(Boolean);
  return {
    coefficient: result.coefficient,
    scalarFactors: result.scalarFactors,
    dimensions: result.dimensions,
    prefixPowers: result.prefixes,
    canonicalUnits: result.units,
    affine: result.affine,
    distribution: factors.join('*')
  };
}
