
(()=>{
"use strict";
const dotchin=(()=>{
// module: model.js
const isNode = p => !!p?.kind;
const isToken = p => !!p?.char;
const hole = (anchor, role = 'operand') => ({ hole: true, id: `hole:${anchor}:${role}`, role });
const children = n => n.parts.filter(isNode);
const digits = n => n.parts.filter(p => isToken(p) && p.role === 'digits');
const walk = function* (n) { if (!isNode(n)) return; yield n; for (const p of n.parts) if (isNode(p)) yield* walk(p); };
// The function is the semantic base. Its argument symbols still follow the
// exponent on the input line, so the source traversal has its own order.
const characters = function* (n) {
  if (isToken(n)) yield n;
  else if (n?.meta?.powerOfFunction) {
    const [fn, operator, exponent] = n.parts;
    yield* characters(fn.parts[0]);
    yield* characters(operator);
    yield* characters(exponent);
    yield* characters(fn.parts[1]);
  } else if (isNode(n)) for (const p of n.parts) yield* characters(p);
};
const nodeText = n => [...characters(n)].map(t => t.char).join('');
const divisionSign = t => t?.role === 'operator' && ['/', '÷'].includes(t.char);
const productNode = n => n?.kind === 'binod' && ['*','×','·','/','÷'].includes(n.meta.operator);
const signedPrefix = n => n?.kind === 'unod' && n.meta.position === 'prefix' && ['+', '-', '−', '±'].includes(n.parts[0]?.char);

// Both source-driven and spatial groups propose ordinary paired symbols.
// The only difference is the cause that decides whether the pair still applies.
function pairedFrame(open, close, content, allocate, group = null) {
  const left = allocate(open, 'left'), right = allocate(close, 'right');
  if (group) {
    left.autoGroup = {...group, id:left.id, side:'left'};
    right.autoGroup = {...group, id:left.id, side:'right'};
  }
  right.pairedWith = left.id;
  right.spatialFence = true;
  return [left, ...content, right];
}
function oneEnclosure(chars, groups) {
  if (!Object.hasOwn(groups,chars[0])) return false;
  if (chars.length === 1) return true;
  const pending = [], closes = Object.values(groups);
  for (const [i,char] of chars.entries()) {
    if (Object.hasOwn(groups,char)) pending.push(groups[char]);
    else if (closes.includes(char) && pending.pop() !== char) return false;
    if (!pending.length) return i === chars.length-1;
  }
  return false;
}
const argumentSlots = list => list.parts.filter(part => isNode(part) || part?.hole);
const signatureOf = (R, name) => Object.hasOwn(R.functions, name) ? R.functions[name] : null;
const membershipList = n => n?.kind === 'argument_list' && n.meta.purpose === 'membership';


// module: laws.js

// Executable registry laws for the fifteen image types.
// They issue offers and perform the selected placement within the common route.
const executor = {
offers() {
    const out = [], R = this.R, f = this.frame;
    this.denials = [];
    const prospective = kind => ({ id: `new:${kind}:${f.target?.id || f.exp?.id}`, kind });
    const available = (n, role = 'digits') => {
      const allowed = n.parts.filter(p => isToken(p) && p.role === role).length < R.limits[R.blocks[n.kind].limit];
      if (!allowed) this.denials.push({ match: role === 'name' ? R.alphabets.letter : R.alphabets.digit, reason: 'Превышен лимит длины контента', owner: n.id });
      return allowed;
    };
    const add = (...a) => this.offer(out, ...a);
    const explicitArgumentStart = c => R.blocks.unod.prefix.includes(c) || c === R.blocks.unod.circumfix[0] || c !== '(' && Object.hasOwn(R.groups, c);
    if (f.frameKind === 'period') {
      if (available(f.node)) add('period.fill', f.node, 'digits', '0…9', c => R.alphabets.digit(c), t => this.fillLeaf(f.node, t));
      add('period.close', f.node, 'close', ')', c => c === ')', t => { this.append(t, f.node, 'close'); this.stack.pop(); });
      return out;
    }
    if (f.frameKind === 'indices') {
      const list = f.node, last = list.meta.items.at(-1);
      const first = last.ids.length ? this.tokens.find(t => t.id === last.ids[0])?.char : null;
      const contentAccepts = first ? (R.alphabets.digit(first) ? R.alphabets.digit : R.alphabets.letter) : R.alphabets.index;
      if (last.ids.length >= R.limits.index) this.denials.push({ match: contentAccepts, reason: 'Превышен лимит длины индекса', owner: list.id });
      if (last.ids.length < R.limits.index) add('indices.fill', list, `index:${last.id}`, first ? (R.alphabets.digit(first) ? '0…9' : 'буква') : 'буква / цифра', c => contentAccepts(c), t => {
        if (last.ids.length >= R.limits.index) return { reject: 'Лимит длины индекса' };
        const previous = last.ids.map(id => this.tokens.find(v => v.id === id)?.char || '').join('');
        if (previous && R.alphabets.digit(previous[0]) !== R.alphabets.digit(t.char)) return { reject: 'Цифровой и именной контент индекса не сливаются' };
        this.append(t, list, `index:${last.id}`); last.ids.push(t.id);
      });
      if (last.ids.length) add('indices.separator', list, 'separator', ',', c => c === ',', t => {
        this.append(t, list, 'separator'); list.meta.items.push({ id: t.id, ids: [] });
      }, { ambiguity: 'индекс', choice: 'Следующий индекс' });
      if (!last.ids.length && !list.meta.open && list.meta.items.length === 1) {
        add('indices.open', list, 'open', '[ или {', c => c === '[' || c === '{', t => { list.meta.open = t.id; list.meta.closeGlyph = R.groups[t.char]; this.append(t, list, 'open'); });
      }
      if (list.meta.open) add('indices.close', list, 'close', list.meta.closeGlyph, c => c === list.meta.closeGlyph, t => { this.append(t, list, 'close'); list.meta.close = t.id; this.stack.pop(); });
      else if (last.ids.length) {
        // A boundary may belong either to this list or a competent ancestor.
        const childDenials = this.denials; this.stack.pop(); const parentOffers = this.offers(); this.stack.push(f); this.denials = [...childDenials, ...this.denials];
        for (const o of parentOffers) {
          if (['number.fill', 'name.fill', 'variable.indices', 'variable.call'].includes(o.law)) continue;
          out.push({ ...o, apply: t => { this.stack.pop(); return o.apply(t); }, ascends: true });
        }
      }
      return out;
    }
    if (f.membershipDomain || !f.membershipLeft && membershipList(children(f.exp)[0])) {
      this.membershipOffers(out,f,prospective);
      return out;
    }
    const last = f.last;
    const unitLeaf = last?.kind === 'unit_name' ? last : last?.kind === 'quantity'
      ? [...walk(children(last).find(n => n.kind === 'compound_unit') || last)].filter(n => n.kind === 'unit_name').at(-1) : null;
    const previous = this.tokens.at(-1);
    const activeUnit = [...characters(unitLeaf)].at(-1)?.id === previous?.id ? unitLeaf : null;
    const number = last?.kind === 'number' ? last : !f.expecting && ['digits', 'decimal'].includes(previous?.role)
      ? [...walk(f.exp)].find(n => n.kind === 'number' && [...characters(n)].at(-1)?.id === previous.id)
      : null;
    let directPeriod = false;
    if (number && !f.expecting) {
      const frac = children(number).find(n => n.kind === 'fractional');
      const integer = children(number).find(n => n.kind === 'integer');
      const period = frac && children(frac).find(n => n.kind === 'periodic');
      if (!period && available(frac || integer)) add('number.fill', frac || integer, 'digits', '0…9', c => R.alphabets.digit(c), t => this.fillLeaf(frac || integer, t));
      if (!frac) add('number.decimal', number, 'decimal', R.decimal.join(' '), c => R.decimal.includes(c), t => {
        this.append(t, number, 'decimal'); number.parts.push(this.make('fractional', t.id));
      }, { ambiguity: 'дробь', choice: 'Десятичная запятая' });
      directPeriod = !!frac && !period && !digits(frac).length;
      if (directPeriod) add('number.period', frac, 'periodic', '(', c => c === '(', t => {
        const p = this.make('periodic', t.id); this.append(t, p, 'open'); frac.parts.push(p);
        this.stack.push({ frameKind: 'period', node: p, parent: f, exp: f.exp, number });
      }, { choice: 'Период дроби' });
    }
    if (!f.expecting && last && !['variable', 'unit_name', 'collection'].includes(last.kind) &&
        !(last.kind === 'unod' && last.meta.position === 'prefix' && this.rightmostVariable(last))) {
      add('implicit.variable', prospective('binod'), 'operand', 'буква-множитель',
        c => R.implicitMultiplication && R.alphabets.letter(c) &&
          !(activeUnit && this.unitPrefix(nodeText(activeUnit) + c)), t => this.implicitVariable(f, t));
    }
    // A unit may continue only an already established dimensional owner.
    // An arbitrary `*` or `/` does not itself authorize unit registration.
    if (activeUnit && !f.expecting) {
      const current = nodeText(activeUnit);
      if (available(activeUnit, 'name') && this.unitPrefix(current)) add('unit.fill', activeUnit, 'name', 'буква единицы', c => R.alphabets.letter(c) && this.unitPrefix(current + c), t => {
        this.fillLeaf(activeUnit, t, 'name');
        activeUnit.meta.registration = resolveUnitAlias(nodeText(activeUnit), R) ? 'registered' : 'pending';
      });
    }
    const candidateVariable = last?.kind === 'variable' ? last : last?.kind === 'unod' && last.meta.position === 'prefix' ? this.rightmostVariable(last) : null;
    if (candidateVariable && !f.expecting) {
      const variableNode = candidateVariable;
      const base = children(variableNode).find(n => n.kind === 'variable_base');
      if (!variableNode.meta.indexed) add('variable.indices', variableNode, 'index_list', '_', c => c === '_', t => {
        const list = this.make('index_list', t.id, [], { items: [{ id: t.id, ids: [] }] });
        this.append(t, list, 'base_separator'); variableNode.parts.push(list); variableNode.meta.indexed = true;
        this.stack.push({ frameKind: 'indices', node: list, parent: f, exp: f.exp });
      });
      const symbol = nodeText(base), signature = signatureOf(R, symbol);
      // Maximal munch for function identifiers: keep extending a name while
      // any registered function still has this prefix. Only a non-extending
      // letter may become the compact unary argument (`sinx` -> `sin(x)`).
      if (!variableNode.meta.indexed && symbol && signature?.arity === 1) {
        add('function.implicit-call', last, 'argument', 'начало аргумента',
          c => (R.alphabets.letter(c) || R.alphabets.digit(c)) && !Object.keys(R.functions).some(name => name.startsWith(symbol + c)),
          t => this.startImplicitCall(f, variableNode, t));
      }
      if (!variableNode.meta.indexed && signature?.arity) add('function.compact-open', variableNode, 'argument', 'начало списка',
        c => explicitArgumentStart(c) || signature.arity > 1 && (R.alphabets.digit(c) || R.alphabets.letter(c)),
        (t, context) => this.startCompactList(f, variableNode, t, context));
      // Every letter remains an independent factor during primary assembly.
      // Registered names are recognized later by the maximal-suffix pass.
      if (symbol) add('implicit.variable', prospective('binod'), 'operand', 'следующая буква-множитель', c => R.implicitMultiplication && R.alphabets.letter(c), t => this.implicitVariable(f, t));
      // Parentheses after a registered function form its argument list.
      // An ordinary variable followed by a group is multiplication, not an
      // automatically invented generic function call.
      if (!variableNode.meta.indexed && symbol && signature?.arity) add('variable.call', variableNode, 'argument_list', '(', c => c === '(', t => this.startCall(f, variableNode, t));
    }
    const powered = this.poweredFunctionCandidate(f);
    if (powered) {
      const { name, signature } = powered;
      add('function.power-call', name, 'argument_list', '(', c => c === '(', t => this.startCall(f, name, t, powered));
      if (signature.arity === 1) add('function.power-compact', name, 'argument', 'аргумент',
        c => R.alphabets.letter(c) || powered.power.parts[2]?.meta.grouped && R.alphabets.digit(c), t => this.startImplicitCall(f, name, t, powered));
      add('function.compact-open', name, 'argument', 'начало списка',
        c => explicitArgumentStart(c) || signature.arity > 1 &&
          (R.alphabets.letter(c) || powered.power.parts[2]?.meta.grouped && R.alphabets.digit(c)), (t, context) => this.startCompactList(f, name, t, context, powered));
    }
    if (f.expecting) {
      const dimensionLink = this.binaryForTarget(f);
      const slot = dimensionLink?.parts.indexOf(f.target) ?? -1;
      const dimensionLeft = dimensionLink?.parts[slot - 2];
      const operator = dimensionLink?.parts[slot - 1];
      // A bare unit continuation needs an adjacent dimensional operand.
      const dimensionOwner = dimensionLeft?.kind === 'quantity' ||
        ['unit_name', 'compound_unit'].includes(dimensionLeft?.kind);
      if (dimensionOwner && ['*', '/'].includes(operator?.char) && this.permit('unit.continuation', operator)) {
        const unitCandidate = this.make('unit_name', f.target.id, [], { registration: 'pending', dimensionOperand: true });
        add('dimension.unit.start', unitCandidate, 'name', 'буква ЕИ', c => (R.alphabets.letter(c) || c === '°') && this.unitPrefix(c), t => {
          const unit = unitCandidate;
          this.append(t, unit, 'name');
          unit.meta.registration = resolveUnitAlias(nodeText(unit), R) ? 'registered' : 'pending';
          if (!this.replace(f.exp, f.target, unit)) return { reject: 'Не удалось интегрировать правую единицу в размерность' };
          const compound = this.wrapCompoundUnit(f.exp, unit);
          f.target = null; f.expecting = false; f.last = compound || unit;
        });
      }
      // A dimension candidate is only one possible interpretation. If the
      // next operand is not a registered unit, continue as an ordinary
      // expression instead of blocking the user at the dimensional boundary.
      add('operand.number', prospective('number'), 'operand', '0…9', c => R.alphabets.digit(c), t => {
        const leaf = this.make('integer', t.id); this.append(t, leaf, 'digits'); this.attach(f, this.make('number', t.id, [leaf]));
      });
      add('operand.variable', prospective('variable'), 'operand', 'буква', c => R.alphabets.letter(c), t => {
        const base = this.make('variable_base', t.id); this.append(t, base, 'name'); this.attach(f, this.make('variable', t.id, [base]));
      });
      add('unary.prefix', prospective('unod'), 'operand', R.blocks.unod.prefix.join(' '), c => R.blocks.unod.prefix.includes(c), t => {
        const h = hole(t.id), n = this.make('unod', t.id, [], { position: 'prefix', priority: R.blocks.unod.priority });
        this.append(t, n, 'operator'); n.parts.push(h); this.attach(f, n); f.target = h; f.expecting = true; f.last = null;
      });
      add('group.open', prospective('union'), 'operand', Object.keys(R.groups).join(' '), c => Object.hasOwn(R.groups, c), t => this.startGroup(f, t));
    } else {
      // A completed non-number operand may be followed directly by a number.
      // Consecutive digits after a number still belong to that number block.
      const completedPeriodicNumber = last?.kind === 'number' && children(last).some(part => part.kind === 'fractional' && children(part).some(x => x.kind === 'periodic' && x.parts.some(p => isToken(p) && p.role === 'close')));
      const priorVariableCandidate = last?.kind === 'variable' ? last : last?.kind === 'unod' && last.meta.position === 'prefix' ? this.rightmostVariable(last) : null;
      const lastVariableName = priorVariableCandidate ? nodeText(children(priorVariableCandidate).find(n => n.kind === 'variable_base')) : '';
      const lastIsRegisteredFunction = !!R.functions[lastVariableName];
      if (R.implicitMultiplication && last && (!number || completedPeriodicNumber) && last.kind !== 'collection' && !lastIsRegisteredFunction) add('implicit.number', prospective('binod'), 'operand', 'цифра-множитель', c => R.alphabets.digit(c), t => this.implicitNumber(f, t));
      const lastVariable = last?.kind === 'variable' ? last : last?.kind === 'unod' && last.meta.position === 'prefix' ? this.rightmostVariable(last) : null;
      const lastSymbol = lastVariable ? nodeText(children(lastVariable).find(n => n.kind === 'variable_base')) : '';
      const registeredFunction = !!lastSymbol && !!R.functions[lastSymbol];
      if (R.implicitMultiplication && last?.kind !== 'collection' && !registeredFunction) add('group.implicit-open', prospective('binod'), 'operand', Object.keys(R.groups).filter(c => c !== '(' || !directPeriod).join(' '),
        c => Object.hasOwn(R.groups, c) && (c !== '(' || !directPeriod), t => this.startGroup(f, t), { choice: 'Группа-множитель' });

      if (last?.kind !== 'collection') add('unary.postfix', prospective('unod'), 'operator', R.blocks.unod.postfix.join(' '), c => R.blocks.unod.postfix.includes(c), t => {
        const n = this.make('unod', t.id, [], { position: 'postfix', priority: 60 });
        this.wrapLast(f, n); this.append(t, n, 'operator'); f.last = n;
      });
      if (!f.membershipLeft && last?.kind !== 'collection' && this.relationAllowed(f) && (!f.relation || !f.relation.meta.comparison)) add('relation.link', f.relation || f.exp, 'comparison', R.comparison.join(' '), c => R.comparison.includes(c), t => this.comparison(f, t));
      if (this.relationAllowed(f) && (f.relation?.meta.comparison && this.complete(f.relation) || last?.kind === 'collection' && this.complete(last))) add('collection.link', f.collection || prospective('collection'), 'logical', R.logical.join(' '), c => R.logical.includes(c), t => this.logical(f, t));
    }
    if (f.replayContinuation?.law === 'binary.link' || !f.expecting && last?.kind !== 'collection') {
      add('binary.link', prospective('binod'), 'operator', Object.keys(R.arithmetic).join(' '),
        c => Object.hasOwn(R.arithmetic, c), t => this.binary(f, t));
    }
    if (f.expecting || R.implicitMultiplication && last && !['collection','relation'].includes(last.kind)) {
      add('module.open', prospective(f.expecting ? 'unod' : 'binod'), 'operand', R.blocks.unod.circumfix[0],
        c => c === R.blocks.unod.circumfix[0], t => this.startModule(f, t), { choice: 'Открытие модуля' });
    }
    if (f.relation?.meta.comparison && f.expecting && !f.exp.parts.some(p => !p.hole)) {
      const opText = f.relation.parts.filter(p => isToken(p) && p.role === 'comparison').map(t => t.char).join('');
      const extensions = R.integrations.filter(rule => rule.law === 'relation.extend' && rule.source[0] === opText);
      if (extensions.length) add('relation.extend', f.relation, 'comparison', extensions.map(rule => rule.source[1]).join(' '),
        c => extensions.some(rule => rule.source[1] === c), t => {
          const rule = extensions.find(candidate => candidate.source[1] === t.char);
          const rhs = f.relation.parts.pop();
          this.append(t, f.relation, 'comparison'); f.relation.parts.push(rhs);
          f.relation.meta.comparison = rule.result;
        });
    }
    if (f.frameKind === 'arguments') {
      const list = f.node, fn = f.fn || this.findFunctionForList(list);
      const minArity = fn?.meta.minArity ?? list.meta.minArity ?? (fn?.meta.arity ?? list.meta.arity ?? 1);
      const maxArity = fn?.meta.maxArity ?? list.meta.maxArity ?? (fn?.meta.arity ?? list.meta.arity ?? 5);
      const count = argumentSlots(list).length;
      if (this.argumentCapacity(list) && (!f.expecting || list.meta.spatial && f.target === f.root.parts[0] && f.target?.hole))
        add('arguments.separator', list, 'separator', R.blocks.argument_list.separator.join(' '), c => R.blocks.argument_list.separator.includes(c), t => this.nextArgument(f, t), { ambiguity: 'аргумент', choice: 'Следующий аргумент' });
      else if (!f.expecting && count >= maxArity) this.denials.push({ match: c => R.blocks.argument_list.separator.includes(c), reason: 'Превышено максимальное число аргументов', owner: list.id });
      const exactArity = fn?.meta.arity != null;
      const validCount = count >= minArity && count <= maxArity && (!exactArity || count === fn.meta.arity);
      const insufficientBinary = count === 1 && fn?.meta.arity === 2;
      if (!f.expecting && (validCount || insufficientBinary) && [...children(list)].every(n => this.complete(n))) add('arguments.close', list, 'close', ')', c => c === ')', t => {
        // Resolve an incomplete binary call at the closing boundary itself.
        // No focus-leave rollback is involved: `log(x)` is immediately rebuilt
        // as the ordinary product `l*o*g*(x)`.
        if (insufficientBinary) {
          if (f.power) this.reconsider('function.power-name', f.power.parts[1]);
          else this.reconsider('function.explicit', list.parts.find(p => p.role === 'open'));
        }
        this.append(t, list, 'close'); list.meta.closed = true;
        if (fn && validCount) this.registerFunction(fn, list, f);
        this.stack.pop();
      });
    }
    this.membershipOffers(out, f, prospective);
    if (f.frameKind === 'group') add('group.close', f.root, 'close', f.closeGlyph, c => c === f.closeGlyph, t => {
      if (f.membershipLeft) return this.closeMembershipList(f,t);
      this.closeGroup(f,t);
    }, { proposerKind: 'union' });
    if (f.frameKind === 'module' && !f.expecting) add('module.close', f.node, 'close', R.blocks.unod.circumfix[1], c => c === R.blocks.unod.circumfix[1], t => {
      this.append(t, f.node, 'close'); f.node.meta.closed = true; this.stack.pop();
    });
    if (f.replayFence && !out.some(p => p.role === 'close' && p.match(f.replayFence.char))) {
      const n = f.node || f.root, glyph = f.replayFence.char;
      add('pair.retain-fence', n, 'close', glyph, c => c === glyph, t => {
        this.append(t, n, 'close'); n.meta.closed = true; n.meta.waitingContent = true;
        if (f.frameKind === 'arguments') this.registerFunction(f.fn || this.findFunctionForList(n), n, f);
        this.stack.pop();
      });
    }
    return out;
  },
membershipOffers(out, f, prospective) {
    const config = this.R.membership;
    const add = (...args) => this.offer(out,...args);
    const link = left => add('membership.link',f.relation || prospective('relation'),'comparison',config.operator,
      c => c === config.operator,t => this.startMembership(f,t,left));
    const comma = c => c === config.separator;
    const deny = (match, reason, owner, outcome = 'REJECT_UNADDRESSED') => this.denials.push({match,reason,owner:owner.id,outcome});
    const domain = f.membershipDomain;
    if (domain) {
      if (domain.meta.mode === 'pending') {
        add('domain.named',domain,'name','N Z Q R / ℕ ℤ ℚ ℝ',c => Object.hasOwn(config.named,c),t => {
          domain.parts.length = 0;
          this.append(t,domain,'name');
          Object.assign(domain.meta,{mode:'named',set:config.named[t.char]});
          f.expecting = false;
        });
        add('domain.open',domain,'open','( [ {',c => Object.hasOwn(config.ranges,c),t => this.openDomain(f,domain,t));
        deny(() => true,'После ∈ ожидается ОДЗ',domain);
      }
      if (this.complete(domain) || f.replayDomainBoundary) {
        add('collection.link',f.collection || prospective('collection'),'logical',this.R.logical.join(' '),c => this.R.logical.includes(c),t => this.logical(f,t));
        if (f.frameKind === 'group') add('group.close',f.root,'close',f.closeGlyph,c => c === f.closeGlyph,t => this.closeGroup(f,t));
      }
      return;
    }
    const ready = !f.expecting && this.complete(children(f.exp)[0]);
    if (f.frameKind === 'domain') {
      const list = f.node, closes = config.ranges[list.meta.openGlyph];
      const empty = f.target?.hole && f.exp.parts[0] === f.target;
      if ((ready || empty && f.replayDomainBoundary) && this.argumentCapacity(list))
        add('domain.separator',list,'separator',config.separator,comma,t => this.nextArgument(f,t));
      else if (ready) deny(comma,'Превышено максимальное число аргументов ОДЗ',list,'REJECT_LIMIT');
      const close = c => closes.includes(c);
      const slots = argumentSlots(list);
      const complete = ready && slots.length >= list.meta.minArity && slots.every(n => this.complete(n));
      if (complete || f.replayFence && close(f.replayFence.char))
        add('domain.close',list,'close',closes.join(' '),close,t => {
          this.append(t,list,'close');
          t.enclosureFamily = 'domain';
          list.meta.closed = true;
          list.meta.waitingContent = !complete;
          if (list.meta.mode === 'interval') list.meta.includeEnd = t.char === ']';
          f.parent.expecting = !complete;
          this.stack.pop();
        });
      else deny(close,list.meta.mode === 'interval' ? 'Диапазон требует начало и конец' : 'Перечисление требует элемент',list);
      return;
    }
    if (!this.relationAllowed(f) || f.relation?.meta.comparison) return;
    const existing = children(f.exp)[0];
    if (!f.membershipLeft && membershipList(existing)) {
      if (ready) link(existing);
      return;
    }
    const left = f.membershipLeft;
    if (!ready) return;
    if (!left || children(left).every(n => this.complete(n))) link(left);
    if (left ? this.argumentCapacity(left) : this.membershipLimit() >= 2)
      add('membership.separator',left || prospective('argument_list'),'separator',config.separator,comma,t => this.appendMembershipArgument(f,t));
    else deny(comma,'Превышено максимальное число аргументов слева от ∈',left || f.exp,'REJECT_LIMIT');
  },
membershipLimit() { return Math.min(this.R.membership.maxArity,this.R.limits.members); },
membershipAhead(remaining, f) {
    const closings = [], {operator} = this.R.membership;
    const chars = Array.from(remaining);
    for (const [i,c] of chars.entries()) {
      if (c === closings.at(-1)) closings.pop();
      else if (Object.hasOwn(this.R.groups,c)) closings.push(this.R.groups[c]);
      else if (c === '|') closings.push('|');
      else if (!closings.length) {
        if (c === operator) return true;
        if (f.frameKind === 'group' && c === f.closeGlyph) return chars[i+1] === operator;
        if (this.R.logical.includes(c) || this.R.comparison.includes(c)) return false;
      }
    }
    return false;
  },
binaryForTarget(f) {
    let found = null;
    const containsTarget = n => isNode(n) && (n === f.exp || n.parts.includes(f.target) || n.parts.some(p => isNode(p) && containsTarget(p)));
    const visit = n => {
      if (!isNode(n) || found) return;
      // Resolve the closest enclosing BИНОД first. Returning the outer `*`
      // for a hole inside its right-hand `unit^N` subtree hides the exponent
      // operand proposal and prevents valid dimensional powers from closing.
      for (const p of n.parts) if (isNode(p)) visit(p);
      if (!found && n.kind === 'binod' && (n.parts.includes(f.target) || containsTarget(n.parts[2]))) found = n;
    };
    visit(this.top.root);
    return found;
  },
findFunctionForList(list) {
    for (const n of walk(this.top.root)) if (n.kind === 'function' && children(n).includes(list)) return n;
    return null;
  },
registerFunction(fn, list, frame = null) {
    if (!fn || !list) return false;
    const name = children(fn).find(n => n.kind === 'function_name');
    const signature = this.R.functions[fn.meta.symbol];
    const count = children(list).length;
    if (signature && count !== signature.arity || list.meta.spatial && argumentSlots(list).some(part => part.hole)) return false;
    const power = frame?.power;
    if (power?.parts.at(-1) === list) {
      if (!list.meta.closed || !children(list).every(child => this.complete(child))) return false;
      for (const token of name.parts) this.token(token, name, 'name');
      power.parts.pop();
      power.parts[0] = fn;
      power.meta.powerOfFunction = true;
    }
    list.meta.registration = 'registered';
    fn.meta.registration = 'registered';
    if (name) name.meta.registration = 'registered';
    return true;
  },
unitPrefix(value) { return unitAliasPrefix(value, this.R); },
relationAllowed(f) { return f.frameKind === 'root' || f.frameKind === 'group' && f.allowCollection && !f.waitingClose; },
fillLeaf(n, t, role = 'digits') {
    const max = this.R.limits[this.R.blocks[n.kind].limit];
    if (n.parts.filter(p => isToken(p) && p.role === role).length >= max) return { reject: 'Превышен лимит длины' };
    this.append(t, n, role);
  },
demotePendingQuantity(f) {
    const quantity = f?.last;
    if (!quantity || quantity.kind !== 'quantity') return false;
    const unit = children(quantity).find(n => n.kind === 'unit_name');
    const scalar = children(quantity).find(n => n !== unit);
    if (!unit || !scalar) return false;
    const name = this.make('variable_base', `demoted:${unit.id}`, []);
    for (const token of unit.parts.filter(isToken)) name.parts.push(this.token(token, name, 'name'));
    const variable = this.make('variable', `demoted:${unit.id}`, [name]);
    const product = this.make('binod', `implicit-demoted:${unit.id}`, [scalar, variable], {
      operator: '*', priority: this.R.arithmetic['*'].priority, implicit: true
    });
    if (!this.replace(f.exp, quantity, product)) return false;
    f.last = variable; f.target = null; f.expecting = false;
    return true;
  },
splitVariableCandidate(f, variable, settle = false) {
    if (!variable || variable.kind !== 'variable' || variable.meta.indexed) return null;
    const base = children(variable).find(n => n.kind === 'variable_base');
    const tokens = base?.parts.filter(isToken) || [];
    const symbol = tokens.map(t => t.char).join('');
    if (tokens.length < 2 || !settle && Object.hasOwn(this.R.functions, symbol)) return null;
    const factors = tokens.map((token, i) => {
      const name = this.make('variable_base', `${token.id}:split`, []);
      name.parts.push(this.token(token, name, 'name'));
      return this.make('variable', `${token.id}:split`, [name]);
    });
    let chain = factors[0];
    for (let i = 1; i < factors.length; i++) chain = this.make('binod', `implicit-split:${tokens[i].id}`, [chain, factors[i]], {
      operator: '*', priority: this.R.arithmetic['*'].priority, implicit: true
    });
    if (!this.replace(f.exp, variable, chain)) return null;
    f.last = factors.at(-1);
    return f.last;
  },
  finalizeTrailingCandidates(settle = false) {
    const f = this.frame;
    if (f) this.extractMaximalCandidate(f, null, {}, true);
    if (f?.last?.kind === 'quantity') {
      const unit = children(f.last).find(n => n.kind === 'unit_name');
      if (unit && !resolveUnitAlias(nodeText(unit), this.R)) this.demotePendingQuantity(f);
    }
    if (f?.last?.kind === 'unit_name' && !resolveUnitAlias(nodeText(f.last), this.R)) {
      const unit = f.last;
      const name = this.make('variable_base', `demoted:${unit.id}`, []);
      for (const token of unit.parts.filter(isToken)) name.parts.push(this.token(token, name, 'name'));
      const variable = this.make('variable', `demoted:${unit.id}`, [name]);
      if (this.replace(f.exp, unit, variable)) f.last = variable;
    }
    if (f?.last?.kind === 'variable') this.splitVariableCandidate(f, f.last, settle);
    if (settle) for (const power of walk(this.top.root)) {
      const [name, operator, , list] = power.parts;
      if (power.kind !== 'binod' || operator?.char !== '^' || name?.kind !== 'variable' || list?.meta?.spatial) continue;
      const signature = signatureOf(this.R, nodeText(name));
      if (!signature) continue;
      // A paired list with a vacant base still supplies function context.
      // Keep that slot addressable while the ordinary rollback restores it.
      const pendingBase = signature.lanes?.lower != null && list?.kind === 'argument_list' && list.meta.closed &&
        argumentSlots(list).length === signature.arity && argumentSlots(list)[signature.lanes.lower]?.hole;
      if (!pendingBase) this.reconsider('function.power-name', operator);
    }
    const active = this.frame;
    if (active?.frameKind === 'arguments' && active.node.meta.implicit && !active.expecting && this.complete(active.root)) {
      active.node.meta.closed = true; this.registerFunction(active.fn, active.node, active); this.stack.pop();
      if (active.parent) { active.parent.last = active.wrapper || active.fn; active.parent.expecting = false; active.parent.target = null; }
    }
  },
rightmostFactor(node) {
    if (!isNode(node)) return null;
    if (node.kind === 'unod' && node.meta.position === 'prefix') return this.rightmostFactor(children(node)[0]);
    if (node.kind === 'binod' && node.meta.operator === '*') return this.rightmostFactor(children(node).at(-1));
    return node;
  },
rightmostVariable(node) {
    const factor = this.rightmostFactor(node);
    return factor?.kind === 'variable' ? factor : null;
  },
findImplicitChain(node, target) {
    if (!isNode(node)) return null;
    if (node.kind === 'binod' && node.meta.implicit && (node === target || children(node).some(c => c === target || this.findImplicitChain(c, target)))) return node;
    for (const child of children(node)) { const found = this.findImplicitChain(child, target); if (found) return found; }
    return null;
  },
flattenImplicit(node, out = []) {
    if (node?.kind === 'binod' && node.meta.implicit) { for (const child of children(node)) this.flattenImplicit(child, out); }
    else if (node) out.push(node);
    return out;
  },
makeImplicitChain(factors) {
    if (!factors.length) return null;
    if (factors.length === 1) return factors[0];
    return this.make('binod', `implicit-rebuild:${factors[1].id}`, [...factors], { operator: '*', priority: this.R.arithmetic['*'].priority, implicit: true });
  },
  attachImplicitFactor(f, left, factor, anchor, wrapper = null) {
    const host = wrapper || f.exp;
    let productChain = null;
    const find = node => {
      if (!isNode(node)) return;
      if (node.kind === 'binod' && node.meta.implicit && this.rightmostFactor(node) === left) { productChain = node; return; }
      for (const child of children(node)) if (!productChain) find(child);
    };
    find(host);
    if (productChain) {
      productChain.parts.push(factor);
      return productChain;
    }
    const product = this.make('binod', `implicit:${anchor}`, [left, factor], { operator: '*', priority: this.R.arithmetic['*'].priority, implicit: true });
    const place = parent => {
      for (let i = 0; i < parent.parts.length; i++) {
        const part = parent.parts[i];
        if (part === left) { parent.parts[i] = product; return true; }
        if (isNode(part) && place(part)) return true;
      }
      return false;
    };
    if (!place(host)) return null;
    return product;
  },
extractMaximalCandidate(f, t, context = {}, force = false) {
    const wrapper = f.last?.kind === 'unod' && f.last.meta.position === 'prefix' ? f.last : null;
    const host = wrapper || f.exp;
    const active = wrapper ? this.rightmostVariable(wrapper) : f.last?.kind === 'variable' ? f.last : this.rightmostVariable(f.last);
    if (!active) return false;
    const chain = this.findImplicitChain(host, active);
    const factors = chain ? this.flattenImplicit(chain) : [active];
    let run = [];
    for (let i = factors.length - 1; i >= 0; i--) {
      const factor = factors[i];
      if (factor?.kind !== 'variable' || factor.meta.indexed) break;
      const base = children(factor).find(n => n.kind === 'variable_base');
      const chars = base?.parts.filter(isToken) || [];
      if (chars.length !== 1) break;
      run.unshift({ factor, token: chars[0] });
    }
    if (!run.length) return false;
    const symbol = run.map(x => x.token.char).join('');
    const remaining = context.remaining || '';
    const nextLetter = context.nextChar || remaining.match(/^[\p{L}\p{M}]/u)?.[0] || '';
    const functionNames = Object.keys(this.R.functions);
    const functionMatch = functionNames.filter(name => symbol.endsWith(name)).sort((a,b) => b.length-a.length)[0];
    const functionContinuation = !!nextLetter && functionNames.some(name =>
      name.startsWith(symbol + nextLetter) || functionMatch && name.startsWith(functionMatch + nextLetter));
    const functionCanGrow = functionMatch && functionNames.some(name => name.startsWith(functionMatch) && name.length > functionMatch.length);
    if (functionMatch && !functionContinuation && (force || !functionCanGrow || !!nextLetter)) {
      const start = run.length - [...functionMatch].length;
      const prefix = factors.slice(0, factors.length - run.length + start);
      const chosen = run.slice(start);
      const base = this.make('variable_base', chosen[0].token.id, []);
      const variable = this.make('variable', chosen[0].token.id, [base]);
      for (const token of chosen.map(x => x.token)) base.parts.push(this.token(token, base, 'name'));

      // A newly recognized compact function name terminates the previous
      // compact function's single implicit argument. Promote the function to
      // the surrounding expression so `sinxcosx` becomes `sin(x)*cos(x)`.
      if (prefix.length && f.frameKind === 'arguments' && f.node?.meta.implicit && f.parent && this.stack.at(-1) === f) {
        const argumentPrefix = this.makeImplicitChain(prefix);
        // syncArgumentScopes publishes the live compact argument directly in
        // the argument_list, so detach the recognized function suffix there.
        if (chain && !this.replace(f.node, chain, argumentPrefix)) return false;
        f.published = argumentPrefix;
        f.node.meta.closed = true; this.registerFunction(f.fn, f.node, f);
        const parent = f.parent;
        this.stack.pop();
        const previousFunction = f.wrapper || f.fn || parent.last;
        parent.last = previousFunction;
        parent.target = null; parent.expecting = false;
        const product = this.attachImplicitFactor(parent, previousFunction, variable, chosen[0].token.id);
        if (!product) return false;
        parent.last = variable;
        return true;
      }

      const replacement = this.makeImplicitChain([...prefix, variable]);
      if (chain) this.replace(host, chain, replacement); else this.replace(host, active, variable);
      f.last = wrapper || variable; f.target = null; f.expecting = false;
      return true;
    }
    // A registered suffix belongs to the scalar at this operand's frontier.
    // Previously formed operands to its left keep their places in the product.
    const tail = run.slice(-this.R.limits.name).map(x => x.token.char);
    const alias = tail.map((_, i) => tail.slice(i).join('')).find(value => resolveUnitAlias(value, this.R));
    if (!alias || nextLetter && this.unitPrefix(alias + nextLetter) ||
        !force && (functionMatch && functionCanGrow || functionContinuation || functionNames.some(name => name.startsWith(symbol + nextLetter)))) return false;
    const start = run.length - [...alias].length;
    const prefix = factors.slice(0, factors.length - run.length + start);
    const scalarStart = prefix.findLastIndex(node => !this.quantityScalar(node)) + 1;
    const scalar = this.makeImplicitChain(prefix.slice(scalarStart));
    if (!scalar) return false;
    const chosen = run.slice(start);
    const unit = this.make('unit_name', chosen[0].token.id, [], { registration: 'registered' });
    for (const token of chosen.map(x => x.token)) unit.parts.push(this.token(token, unit, 'name'));
    const quantity = this.make('quantity', chosen[0].token.id, [scalar, unit], { registration: 'registered', scalarKind: scalar.kind });
    const rebuilt = this.makeImplicitChain([...prefix.slice(0, scalarStart), quantity]);
    this.replace(host, chain, rebuilt);
    f.last = wrapper || quantity; f.target = null; f.expecting = false;
    return true;
  },
quantityScalar(node) {
    return !!node && !['collection', 'relation', 'unit_name', 'compound_unit'].includes(node.kind) &&
      ![...walk(node)].some(n => n.kind === 'function' || n.kind === 'quantity');
  },
placeOperand(f, atom, anchor) {
    if (f.expecting) { this.attach(f, atom); return f.exp; }
    const wrapper = f.last?.kind === 'unod' && f.last.meta.position === 'prefix' ? f.last : null;
    const left = this.rightmostFactor(f.last);
    const product = left && this.attachImplicitFactor(f, left, atom, anchor, wrapper);
    if (!product) return null;
    f.last = wrapper || atom; f.target = null; f.expecting = false;
    return product;
  },
implicitNumber(f, t) {
    const integer = this.make('integer', t.id); this.append(t, integer, 'digits');
    const number = this.make('number', t.id, [integer]);
    if (!this.placeOperand(f, number, t.id)) return { reject: 'Не найден левый операнд неявного умножения' };
  },
implicitVariable(f, t) {
    const left = this.rightmostVariable(f.last);
    if (left) this.splitVariableCandidate(f, left);
    const base = this.make('variable_base', t.id); this.append(t, base, 'name');
    const variable = this.make('variable', t.id, [base]);
    if (!this.placeOperand(f, variable, t.id)) return { reject: 'Не найден левый операнд неявного умножения' };
  },
prefixWrapper(exp, target) {
    let found = null;
    const visit = n => { if (!isNode(n)) return false; if (n.kind === 'unod' && n.meta.position === 'prefix' && (n.parts.includes(target) || n.parts.some(p => isNode(p) && visit(p)))) { found = n; return true; } for (const p of n.parts) if (isNode(p) && visit(p)) return true; return false; };
    visit(exp); return found;
  },
poweredFunctionCandidate(f) {
    if (f.expecting || !isNode(f.last)) return null;
    const tail = this.tokens.at(-1);
    for (const power of walk(f.exp)) {
      const [name, operator, exponent] = power.parts;
      if (power.kind !== 'binod' || operator?.char !== '^' || name?.kind !== 'variable' || name.meta.indexed) continue;
      const signature = Object.hasOwn(this.R.functions, nodeText(name)) ? this.R.functions[nodeText(name)] : null;
      if (signature?.arity && this.complete(exponent) && [...characters(exponent)].at(-1)?.id === tail?.id)
        return { power, name, signature };
    }
    return null;
  },
replaceFunctionName(f, variable, fn, reading) {
    if (reading) {
      // A pending argument list lives beside the original name and exponent.
      // Only successful registration replaces the power's base.
      reading.power.parts.push(fn.parts[1]);
      return true;
    }
    return this.replace(f.exp, variable, fn);
  },
startImplicitCall(f, variable, t, reading = null) {
    const wrapper = this.prefixWrapper(f.exp, variable) || reading?.power;
    const base = children(variable)[0], symbol = nodeText(base), signature = this.R.functions[symbol];
    if (!signature || signature.arity !== 1) return { reject: 'Компактный вызов разрешён только для одноаргументной функции' };
    const fname = this.make('function_name', base.parts[0].id, base.parts, { symbol, registration: 'pending' });
    if (!reading) for (const tok of fname.parts) this.token(tok, fname, 'name');
    const argExp = this.make('expression', `implicit-arg:${t.id}`, [hole(t.id)]);
    const list = this.make('argument_list', `implicit-args:${t.id}`, [argExp], { closed: false, arity: 1, minArity: 1, maxArity: 1, function: symbol, implicit: true, registration: 'pending' });
    const fn = this.make('function', base.parts[0].id, [fname, list], { symbol, arity: 1, minArity: 1, maxArity: 1, generic: false, implicit: true, registration: 'pending' });
    if (!this.replaceFunctionName(f, variable, fn, reading)) return { reject: 'Не удалось встроить компактный вызов функции' };
    const inner = this.math(argExp, f, 'arguments', list); inner.host = list; inner.published = argExp; inner.fn = fn; inner.wrapper = wrapper; inner.power = reading?.power;
    f.last = wrapper || fn;
    this.stack.push(inner);
    this.attachFirstArgument(inner, t);
  },
attachFirstArgument(inner, t) {
    let argument;
    if (this.R.alphabets.digit(t.char)) {
      const integer = this.make('integer', t.id); this.append(t, integer, 'digits');
      argument = this.make('number', t.id, [integer]);
    } else {
      const argBase = this.make('variable_base', t.id); this.append(t, argBase, 'name');
      argument = this.make('variable', t.id, [argBase]);
    }
    this.attach(inner, argument);
  },
startCompactList(f, variable, t, context, reading = null) {
    const opener = { id: `open:${t.id}`, char:'(', origin:'AUTO', cause:t.id,
      wasAccepted:true, placement:{ law:reading ? 'function.power-call' : 'variable.call' } };
    if (this.tokens.length >= this.R.limits.symbols) return { reject:'Лимит числа символов' };
    const failure = this.startCall(f, variable, opener, reading);
    if (failure?.reject) return failure;
    this.tokens.splice(this.tokens.length - 1, 0, opener);
    const offers = this.offers(), tail = context.nextToken;
    const fusion = this.symbolOffers(offers,t).find(({rule}) => rule.source[1] === tail?.char);
    if (fusion) {
      t.integration = {id:fusion.rule.id, active:true, source:[{...t,wasAccepted:true},{...tail,wasAccepted:true}]};
      t.char = fusion.rule.result;
      return {...fusion.plans[0].apply(t), consumed:tail.id};
    }
    const operand = offers.find(offer => ['operand.number','operand.variable','unary.prefix','module.open','group.open'].includes(offer.law) && offer.match(t.char));
    return operand ? operand.apply(t) : { reject:'Ожидается первый аргумент' };
  },
startCall(f, variable, t, reading = null) {
    const wrapper = this.prefixWrapper(f.exp, variable) || reading?.power;
    const base = children(variable)[0], symbol = nodeText(base), signature = this.R.functions[symbol];
    if (!symbol) return { reject: 'Имя функции не может быть пустым' };
    const fname = this.make('function_name', base.parts[0].id, base.parts, { symbol, registration: 'pending' });
    if (!reading) for (const tok of fname.parts) this.token(tok, fname, 'name');
    const arity = signature?.arity ?? null;
    const minArity = arity == null ? 1 : arity, maxArity = arity == null ? 5 : arity;
    const list = this.make('argument_list', t.id, [], { closed: false, arity, minArity, maxArity, function: symbol, registration: 'pending', ...(t.spatialCause?.role === 'arguments' ? {spatial:true} : {}) }); this.append(t, list, 'open');
    const exp = this.make('expression', `arg:${t.id}`, [hole(t.id)]); list.parts.push(exp);
    const fn = this.make('function', base.parts[0].id, [fname, list], { symbol, arity, minArity, maxArity, generic: !signature, registration: 'pending' });
    if (!this.replaceFunctionName(f, variable, fn, reading)) return { reject: 'Не удалось встроить вызов функции' };
    f.last = wrapper || fn;
    const inner = this.math(exp, f, 'arguments', list);
    inner.host = list; inner.published = exp; inner.fn = fn; inner.wrapper = wrapper; inner.power = reading?.power;
    this.stack.push(inner);
  },
startGroup(f, t) {
    const g = this.make('expression', `group:${t.id}`, [], { grouped: true, closed: false, opener: t.virtual ? null : t.id, level: 'pending' });
    if (!t.virtual) this.append(t, g, 'open'); const h = hole(t.id); g.parts.push(h);
    const wasEmptyRoot = f.frameKind === 'root' && !f.relation && !f.collection && f.exp.parts[0]?.hole;
    const body = f.exp.parts.find(p => isNode(p) || p?.hole);
    const allowCollection = wasEmptyRoot || f.frameKind === 'group' && f.allowCollection && !f.relation && body?.hole || !!f.collection && !f.relation?.meta.comparison && body?.hole;
    const host = this.placeOperand(f, g, t.id);
    if (!host) return { reject: 'Не удалось встроить группу в цепочку умножения' };
    const inner = this.math(g, f, 'group', g); inner.waitingClose = t.virtual; inner.target = h; inner.host = host; inner.closeGlyph = this.R.groups[t.char]; inner.allowCollection = allowCollection;
    this.stack.push(inner);
  },
startModule(f, t) {
    const exp = this.make('expression', `module:${t.id}`, [hole(t.id)]);
    const n = this.make('unod', t.id, [], { position: 'circumfix', closed: false });
    if (!t.virtual) this.append(t, n, 'open');
    n.parts.push(exp);
    if (!this.placeOperand(f, n, t.id)) return { reject: 'Не удалось встроить операнд в цепочку умножения' };
    const inner = this.math(exp, f, 'module', n); inner.waitingClose = t.virtual; inner.host = n; this.stack.push(inner);
  },
binary(f, t) {
    const spec = this.R.arithmetic[t.char], h = hole(t.id, 'right');
    const link = old => {
      // A compound-unit wrapper is semantically transparent to operator
      // precedence: `кг*м/с^2` must attach ^2 to `с`, not to the whole unit.
      if (old.kind === 'compound_unit' && spec.priority > 0) {
        const inner = children(old)[0];
        if (inner?.kind === 'binod') {
          const prev = this.R.arithmetic[inner.meta.operator];
          if (prev && (spec.priority > prev.priority || spec.priority === prev.priority &&
              (spec.associativity !== 'right' || t.char === '^' && inner.meta.operator === '^'))) {
            link(inner);
            return old;
          }
        }
      }
      if (old.kind === 'binod' && !old.meta.powerOfFunction) {
        const prev = this.R.arithmetic[old.meta.operator];
        if (prev && prev.priority === spec.priority && spec.associativity !== 'right' && old.meta.priority === spec.priority && !old.meta.implicit) {
          this.append(t, old, 'operator'); old.parts.push(h); return old;
        }
        if (spec.priority > prev.priority || spec.priority === prev.priority && spec.associativity === 'right') {
          const right = old.parts.length - 1;
          old.parts[right] = link(old.parts[right]); return old;
        }
      }
      if (old.kind === 'unod' && old.meta.position === 'prefix' && spec.priority > old.meta.priority) { old.parts[1] = link(old.parts[1]); return old; }
      const n = this.make('binod', t.id, [old], { operator: t.char, priority: spec.priority }); this.append(t, n, 'operator'); n.parts.push(h); return n;
    };
    // Multiplication and division place an ordinary right-hand slot first.
    // The slot joins a compound unit only when its assembled content qualifies.
    if (t.char === '^' && f.last?.kind === 'quantity' && this.permit('unit.continuation', t)) {
      const quantity = f.last;
      const unitIndex = quantity.parts.findIndex(p => isNode(p) && ['unit_name', 'compound_unit'].includes(p.kind));
      if (unitIndex >= 0) {
        const unit = quantity.parts[unitIndex];
        const linked = link(unit);
        quantity.parts[unitIndex] = linked.kind === 'compound_unit' ? linked : this.make('compound_unit', `compound:${linked.id}`, [linked], { explicit: true });
        f.target = h; f.expecting = true; f.last = null;
        return;
      }
    }
    const index = f.exp.parts.findIndex(p => isNode(p) || p.hole);
    f.exp.parts[index] = link(f.exp.parts[index]); f.target = h; f.expecting = true; f.last = null;
  },
relationFor(f, t, left = null) {
    let rel = f.relation;
    if (!rel) {
      const lhs = f.root;
      // An enclosure changes its level, not the identities of its members.
      if (f.frameKind === 'group') {
        const opening = lhs.parts.shift(); const inner = this.make('expression', `lhs:${t.id}`, lhs.parts, {});
        rel = this.make('relation', t.id, [left || inner]);
        const col = this.make('collection', `group:${opening.id}`, [opening, rel], { grouped: true, closed: false, opener: opening.id, level: 'collection' });
        this.token(opening, col, 'open'); this.setRoot(f, col); f.collection = col; f.host = f.parent.exp;
        this.liftCollection(f, col);
      } else { rel = this.make('relation', t.id, [left || lhs]); this.setRoot(f, rel); }
      f.relation = rel;
    } else if (left) rel.parts[0] = left;
    return rel;
  },
comparison(f, t) {
    const rel = this.relationFor(f,t);
    this.append(t, rel, 'comparison'); rel.meta.comparison = t.char;
    const rhs = this.make('expression', `rhs:${t.id}`, [hole(t.id)]); rel.parts.push(rhs); f.exp = rhs; f.target = rhs.parts[0]; f.expecting = true; f.last = null;
  },
closeGroup(f,t) {
    this.append(t, f.root, 'close'); f.root.meta.closed = true; this.stack.pop();
    if (this.integrateClosedGroup(f, t) || this.registerGroupedUnit(f)) return;
    const compound = f.parent?.exp && this.wrapCompoundUnit(f.parent.exp, f.root);
    if (compound && f.parent) f.parent.last = compound;
  },
appendMembershipArgument(f,t) {
    if (!f.membershipLeft) {
      const first = children(f.exp)[0];
      const list = this.make('argument_list',`membership:${first.id}`,[first],{purpose:'membership',maxArity:this.membershipLimit()});
      this.replace(f.exp,first,list);
      f.membershipLeft = list;
    }
    return this.nextArgument(f,t,f.membershipLeft);
  },
closeMembershipList(f,t) {
    if (t.char !== ')' || f.expecting && !t.wasAccepted) return {reject:'Список слева от ∈ требует круглых скобок и заполненных аргументов'};
    const list = f.membershipLeft, open = f.root.parts.find(p => p.role === 'open');
    list.parts.unshift(this.token(open,list,'open'));
    open.enclosureFamily = 'arguments';
    t.enclosureFamily = 'arguments';
    this.append(t,list,'close');
    Object.assign(list.meta,{closed:true,enclosed:true});
    this.setRoot(f,list);
    this.stack.pop();
  },
startMembership(f,t,left) {
    const first = children(f.exp)[0];
    if (this.membershipLimit() < 1) return {reject:'Лимит числа аргументов слева от ∈'};
    const list = left || this.make('argument_list',`membership:${first.id}`,[first],{purpose:'membership',maxArity:this.membershipLimit()});
    Object.assign(list.meta,{bound:true,closed:true});
    const rel = this.relationFor(f,t,list);
    this.append(t,rel,'comparison');
    Object.assign(rel.meta,{comparison:t.char,relationType:'membership'});
    const domain = this.make('domain',t.id,[hole(t.id,'domain')],{mode:'pending'});
    rel.parts.push(domain);
    f.membershipLeft = null; f.membershipDomain = domain;
    f.exp = domain; f.target = domain.parts[0]; f.expecting = true; f.last = null;
  },
openDomain(f,domain,t) {
    const interval = t.char !== '{';
    const minArity = interval ? 2 : 1;
    const maxArity = Math.min(interval ? 2 : this.membershipLimit(),this.R.limits.members);
    if (maxArity < minArity) return {reject:'Лимит числа аргументов ОДЗ'};
    Object.assign(domain.meta,{mode:interval?'interval':'enumeration',openGlyph:t.char,enclosed:true,minArity,maxArity,closed:false});
    if (interval) domain.meta.includeStart = t.char === '[';
    domain.parts.length = 0;
    if (!t.virtual) { this.append(t,domain,'open'); t.enclosureFamily = 'domain'; }
    const exp = this.make('expression',`arg:${t.id}`,[hole(t.id)]);
    domain.parts.push(exp);
    const frame = this.math(exp,f,'domain',domain);
    frame.published = exp;
    frame.waitingClose = t.virtual;
    this.stack.push(frame);
  },
liftCollection(frame, col) {
    const parent = frame.parent;
    if (!parent || children(parent.exp).length !== 1 || children(parent.exp)[0] !== col) return;
    if (parent.collection && parent.relation && !parent.relation.meta.comparison) {
      this.replace(parent.collection, parent.relation, col); parent.relation = col; parent.last = col;
    } else if (parent.frameKind === 'root' && !parent.relation) {
      this.setRoot(parent, col); parent.last = col;
    } else if (parent.frameKind === 'group' && parent.allowCollection && !parent.relation) {
      const old = parent.root, opening = old.parts.find(p => p.role === 'open');
      const outer = this.make('collection', `group:${opening.id}`, [opening, col], { ...old.meta, level: 'collection' });
      this.token(opening, outer, 'open'); this.setRoot(parent, outer); parent.collection = outer; parent.relation = col; parent.last = col;
      this.liftCollection(parent, outer);
    }
  },
logical(f, t) {
    let col = f.collection;
    if (!col) { col = this.make('collection', t.id, [f.root]); this.setRoot(f, col); f.collection = col; }
    this.append(t, col, 'logical');
    const exp = this.make('expression', `rel:${t.id}`, [hole(t.id)]);
    const rel = this.make('relation', `rel:${t.id}`, [exp]); col.parts.push(rel);
    f.relation = rel; f.exp = exp; f.target = exp.parts[0]; f.expecting = true; f.last = null;
    f.membershipDomain = null; f.membershipLeft = null;
  },
argumentCapacity(list) {
    const count = argumentSlots(list).length;
    return count < Math.min(list.meta.maxArity ?? list.meta.arity ?? 5, this.R.limits.members);
  },
nextArgument(f, t, list = f.node) {
    if (!this.argumentCapacity(list)) return { reject: 'Лимит числа аргументов' };
    this.append(t, list, 'separator'); const exp = this.make('expression', `arg:${t.id}`, [hole(t.id)]); list.parts.push(exp);
    if (!f.membershipLeft) f.root = exp;
    f.published = exp; f.exp = exp; f.target = exp.parts[0]; f.last = null; f.expecting = true;
  },
syncArgumentScopes() {
    // The scope is execution state. A list owns its operand directly, as in the
    // image notation; it does not acquire an expression wrapper per item.
    for (const f of this.stack.slice().reverse()) if (f.frameKind === 'arguments' || f.frameKind === 'domain' || f.membershipLeft) {
      const list = f.membershipLeft || f.node, exp = f.membershipLeft ? f.exp : f.root;
      const value = exp.kind === 'expression' && !exp.meta.grouped ? exp.parts[0] : exp;
      const i = list.parts.indexOf(f.published);
      if (i >= 0) list.parts[i] = value;
      f.published = value;
      if (f.power && list.meta.implicit) {
        list.meta.closed = !f.expecting && this.complete(value);
        if (list.meta.closed) this.registerFunction(f.fn, list, f);
      }
    }
  },
complete(n) {
    if (!isNode(n)) return false;
    if (n.parts.some(p => p?.hole)) return false;
    const kids = children(n), validKids = kids.every(k => this.complete(k));
    if (!validKids) return false;
    const containsFunction = node => node.kind === 'function' || children(node).some(containsFunction);
    switch (n.kind) {
      case 'integer': case 'variable_base': return n.parts.some(isToken);
      case 'function_name': return n.meta.registration === 'registered' && n.parts.some(isToken);
      case 'unit_name': return !!resolveUnitAlias(nodeText(n), this.R);
      case 'compound_unit': return kids.length === 1 && this.unitExpressionShape(kids[0]);
      case 'fractional': return digits(n).length > 0 || kids.some(k => k.kind === 'periodic');
      case 'periodic': return digits(n).length > 0 && n.parts.some(p => p.role === 'open') && n.parts.some(p => p.role === 'close');
      case 'number': return kids.some(k => k.kind === 'integer');
      case 'variable': {
        const base = kids.find(k => k.kind === 'variable_base');
        const symbol = base ? nodeText(base) : '';
        const functionCandidate = symbol.length > 1 && Object.keys(this.R.functions).some(name => name.startsWith(symbol));
        return !!base && !functionCandidate;
      }
      case 'function': {
        const list = kids.find(k => k.kind === 'argument_list');
        const count = list ? children(list).length : 0;
        return kids.length === 2 && !!list && n.meta.registration === 'registered' && list.meta.registration === 'registered' && count >= (n.meta.minArity ?? list.meta.minArity ?? n.meta.arity ?? 1) && count <= (n.meta.maxArity ?? list.meta.maxArity ?? n.meta.arity ?? 5) && (n.meta.arity == null || n.meta.arity === count) && list.meta.closed;
      }
      case 'quantity': {
        const unit = kids.find(k => ['unit_name', 'compound_unit'].includes(k.kind));
        const scalar = kids.find(k => k !== unit);
        return kids.length === 2 && !!unit && this.quantityScalar(scalar) && this.complete(unit) && this.complete(scalar);
      }
      case 'index_list': return n.meta.items.every(x => x.ids.length) && (!n.meta.open || !!n.meta.close);
      case 'argument_list': return n.meta.closed && (!n.meta.function || n.meta.registration === 'registered') && kids.length >= (n.meta.minArity ?? n.meta.arity ?? 1) && kids.length <= (n.meta.maxArity ?? n.meta.arity ?? 5) && (n.meta.arity == null || kids.length === n.meta.arity);
      case 'expression': return kids.length === 1 && !['collection', 'relation'].includes(kids[0].kind) && (!n.meta.grouped || !!n.meta.closed);
      case 'unod': return kids.length === 1 && (n.meta.position !== 'circumfix' || n.meta.closed);
      case 'binod': {
        // Arithmetic completeness is independent of dimensional interpretation.
        // Unit/quantity subtrees remain ordinary operands of *, /, +, -, and ^.
        return kids.length >= 2;
      }
      case 'domain': return n.meta.mode === 'named' ? Object.values(this.R.membership.named).includes(n.meta.set) :
        !!n.meta.closed && kids.length >= n.meta.minArity && kids.length <= n.meta.maxArity;
      case 'relation': return kids.length === 2 && (n.meta.relationType === 'membership' ?
        membershipList(kids[0]) && kids[1].kind === 'domain' : kids.every(k => k.kind === 'expression') && !!n.meta.comparison);
      case 'collection': return kids.length >= 1 && kids.every(k => k.kind === 'relation' || k.kind === 'collection') && (!n.meta.grouped || n.meta.closed);
      default: return false;
    }
  },
  reviseQuantity(n, settle) {
    const check = n => {
      if (!n || n.hole) return 'waiting';
      if (this.unitExpressionShape(n)) return 'valid';
      if (n.kind === 'unit_name') {
        const last = [...characters(n)].at(-1);
        const at = this.tokens.findIndex(t => t.id === last?.id);
        return !settle && at === this.tokens.length - 1 && this.unitPrefix(nodeText(n)) ? 'waiting' : 'invalid';
      }
      if (n.kind === 'compound_unit') return check(children(n)[0]);
      if (n.kind === 'expression' && n.meta.grouped) {
        const child = n.parts.find(p => isNode(p) || p.hole);
        const state = check(child);
        return state === 'invalid' ? state : n.meta.closed ? state : 'waiting';
      }
      if (n.kind !== 'binod') return 'invalid';
      if (n.meta.operator === '^') {
        const operands = n.parts.filter(p => isNode(p) || p.hole);
        if (check(operands[0]) === 'invalid') return 'invalid';
        const e = operands[1];
        if (!e || e.hole || (!this.complete(e) && ![...walk(e)].some(k => k.kind === 'variable' || k.kind === 'function'))) return 'waiting';
        return 'invalid';
      }
      const states = n.parts.filter(p => isNode(p) || p.hole).map(check);
      return states.includes('invalid') ? 'invalid' : 'waiting';
    };
    const split = n => {
      if (n?.kind === 'compound_unit') return split(children(n)[0]);
      if (n?.kind !== 'binod') return null;
      const operands = n.parts.filter(p => isNode(p) || p.hole);
      const operators = n.parts.filter(p => isToken(p) && p.role === 'operator');
      if (n.meta.operator === '^') return check(n) === 'invalid' ? operators[0]?.id : null;
      // A failure in a later operand invalidates its introducing boundary;
      // valid earlier components retain their quantity context.
      if (check(operands[0]) === 'invalid') return split(operands[0]) || operators[0]?.id;
      for (let i = 1; i < operands.length; i++) if (check(operands[i]) === 'invalid') return operators[i-1]?.id;
      return null;
    };
    const id = split(children(n).find(k => k.kind === 'compound_unit'));
    if (id) this.reconsider('unit.continuation', {id});
  },
obligations() {
    const out = [];
    for (const n of walk(this.top.root)) {
      const ts = [...characters(n)], ids = ts.map(t => t.id);
      const add = (kind, causes, reason, zone = 'node') => out.push({ kind, owner: n.id, causes: causes.filter(Boolean), ids, zone: 'node', reason });
      if (n.kind === 'binod') for (const [i, part] of n.parts.entries()) if (part?.hole) {
        const previous = n.parts[i - 1], following = n.parts[i + 1];
        const right = previous?.role === 'operator';
        const operator = right ? previous : following?.role === 'operator' ? following : null;
        const causes = operator ? [operator.id] : [];
        out.push({kind:'operand', owner:n.id, causes, ids, zone:'node', reason:'Ожидается операнд',
          vacancy:part.id, side:right ? 'right' : 'left'});
      }
      if (n.kind === 'unod' && n.parts.some(p => p?.hole)) add('operand', n.parts.filter(isToken).slice(-1).map(t => t.id), 'Ожидается операнд');
      if (n.kind === 'relation' && n.meta.comparison && n.meta.relationType !== 'membership' && children(n).some(x => x.parts.some(p => p.hole))) add('operand', n.parts.filter(isToken).map(t => t.id), 'Ожидается выражение отношения', 'after');
      if (n.kind === 'relation' && n.meta.relationType === 'membership' && children(n)[1]?.meta.mode === 'pending')
        add('domain',n.parts.filter(isToken).map(t => t.id),'Ожидается ОДЗ');
      if (membershipList(n) && !n.meta.bound) {
        const start = ts.findIndex(t=>t.owner===n.id && t.role==='separator');
        const suffix = start < 0 ? [] : ts.slice(start).filter(t=>t.owner!==n.id || t.role!=='close');
        add('membership',suffix.map(t=>t.id),'Ожидается ∈');
      }
      if (n.kind === 'collection' && !n.meta.grouped) {
        const last = children(n).at(-1); if (last && !last.meta.comparison && last.parts.some(p => p.hole || p.kind === 'expression' && p.parts.some(q => q.hole))) add('operand', n.parts.filter(p => p.role === 'logical').slice(-1).map(t => t.id), 'Ожидается целое отношение', 'after');
      }
      if ((n.kind === 'expression' || n.kind === 'collection') && n.meta.grouped && n.meta.closed && !children(n).length) add('empty', ts.map(t => t.id), 'Группа требует содержимого');
      const open = n.parts.find(p => p.role === 'open');
      const close = n.parts.find(p => p.role === 'close');
      if (!!open !== !!close) {
        const boundary = open || close;
        out.push({ kind: 'pair', owner: n.id, causes: [boundary.id], ids, zone: 'node',
          direction: open ? 'right' : 'left', reason: 'Ожидается парная биграница' });
      }
      if (n.kind === 'periodic' && !digits(n).length) add('empty', ts.filter(t => t.role !== 'digits').map(t => t.id), 'Период требует цифр');
      if (n.meta.waitingContent) add('content', [], 'Сохранённая биграница: ожидается содержимое');
      if (n.kind === 'argument_list' && n.meta.implicit && !n.meta.closed) add('arguments', [], 'Ожидается конец списка');
      if (n.kind === 'argument_list' || n.kind === 'domain' && n.meta.enclosed) {
        if ((n.meta.spatial || n.kind === 'domain') && argumentSlots(n).slice(0,-1).some(part => part.hole))
          add('argument-slot', [n.parts.find(p => p.role === 'separator')?.id], 'Ожидается аргумент');
        if (n.meta.closed && !children(n).length) add('empty', ts.filter(t => t.role === 'open' || t.role === 'close').map(t => t.id), 'Список требует аргумента');
        const tail = n.parts.filter(p => isNode(p) || p?.hole).at(-1);
        const separators = n.parts.filter(p => p.role === 'separator');
        if (separators.length && tail?.hole) {
          const base = signatureOf(this.R,n.meta.function)?.lanes?.lower === argumentSlots(n).length - 1;
          add('separator', [separators.at(-1).id], base ? 'Ожидается основание' : 'Ожидается следующий аргумент', 'after');
        }
      }
      if (n.kind === 'index_list') {
        const item = n.meta.items.at(-1);
        if (!item.ids.length) add('separator', [n.parts.filter(p => p.role === 'separator' || p.role === 'base_separator').at(-1)?.id], 'Ожидается индекс', 'after');
      }
      if (n.kind === 'variable' && children(n).every(k => this.complete(k)) && !this.complete(n)) add('function-name', [ts.at(-1)?.id], 'Имя ожидает контекста функции');
      if (n.kind === 'unit_name' && !this.complete(n)) add('unit-integration', ts.slice(-1).map(t => t.id), 'Единица ожидает полного совпадения с реестром и допустимой структурной связки');
      if (n.kind === 'function') {
        const list = children(n).find(k => k.kind === 'argument_list');
        const maxArity = n.meta.maxArity ?? list?.meta.maxArity ?? n.meta.arity ?? 5;
        const args = list ? children(list) : [];
        if (list && args.length > maxArity) {
          // The one-extra argument is provisional. Its introducing separator
          // and all material in that extra argument form one local rollback unit.
          const extra = args[maxArity];
          const extraIndex = list.parts.indexOf(extra);
          const separator = list.parts.slice(0, extraIndex).reverse().find(p => isToken(p) && p.role === 'separator');
          const causes = [separator?.id, ...[...characters(extra)].map(t => t.id)].filter(Boolean);
          add('arity-overflow', causes, `Допустимо не более ${maxArity} аргументов`, 'after');
        }
      }
      if (n.kind === 'number') {
        const frac = children(n).find(k => k.kind === 'fractional');
        if (frac && !digits(frac).length && !children(frac).some(p => p.kind === 'periodic' && digits(p).length)) add('decimal', [n.parts.find(p => p.role === 'decimal')?.id], 'Ожидается дробная часть', 'after');
      }
    }
    for (const d of this.drafts) out.push({ kind: d.choices?.length ? 'ambiguity' : 'unplaced', owner: d.token.hint?.owner || d.token.address?.owner,
      causes: [d.token.id], ids: [d.token.id], zone: 'token', reason: d.reason, dependency: d.dependency, protected: d.token.wasAccepted && /^[\p{L}\p{M}0-9]$/u.test(d.token.char) });
    return out;
  }
};


// module: registry.js

// Canonical symbols are placed by the same law as the directly typed result.
// The two source identities survive in provenance for replay and inverse edits.
const contextIntegrations = [
  { id: 'unary.plus-minus', scale: 'symbol', source: ['+', '-'], trigger: 'second-symbol',
    roles: ['prefix operator', 'prefix operator'], result: '±', law: 'unary.prefix', owner: 'unod',
    allows: ({ offers }) => offers.some(offer => offer.law === 'unary.prefix' &&
      offer.match('+') && offer.match('-')), reverse: { when: 'offer-unavailable' } },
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
  limits: { interpretations:128, symbols: 4096, nodes: 768, depth: 40, digits: 64, name: 64, index: 24, members: 128 },
  blocks: {
    unod: block('УНОД', 'operation', ['operator', 'operand'], { prefix: ['+', '-', '−', '√', '¬', '±'], postfix: ['!'], circumfix: ['|', '|'], priority: 30 }),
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
    '+': { priority: 10, associativity: 'left' }, '-': { priority: 10, associativity: 'left' }, '−': { priority: 10, associativity: 'left' },
    '*': { priority: 20, associativity: 'left' }, '×': { priority: 20, associativity: 'left' }, '·': { priority: 20, associativity: 'left' },
    '/': { priority: 20, associativity: 'left' }, '÷': { priority: 20, associativity: 'left' },
    '^': { priority: 40, associativity: 'right' }
  },
  comparison: ['=', '≠', '<', '>', '≤', '≥'],
  membership: {
    operator:'∈', separator:',', maxArity:5,
    named:{N:'ℕ', 'ℕ':'ℕ', Z:'ℤ', 'ℤ':'ℤ', Q:'ℚ', 'ℚ':'ℚ', R:'ℝ', 'ℝ':'ℝ'},
    ranges:{'(':[')',']'], '[':[']',')'], '{':['}']}
  },
  integrations: contextIntegrations,
  logical: ['∧', '∨', '⊕', '⇒', '⇔', '&'],
  decimal: [',', '.'],
  enclosures: {
    group:{family:'group',label:'группа',domain:'expression-or-collection',kinds:['expression','collection'],flag:['grouped',true],symbols:'groups',frame:'group',openLaw:'group.open',closeLaw:'group.close',laws:['group.open','group.close']},
    module:{family:'module',label:'модуль',domain:'expression',kinds:['unod'],flag:['position','circumfix'],symbols:{'|':'|'},frame:'module',openLaw:'module.open',closeLaw:'module.close',laws:['module.open','module.close']},
    period:{family:'period',label:'период',domain:'period',kinds:['periodic'],symbols:{'(':')'},frame:'period',closeLaw:'period.close',autoKey:'period',autoRequires:'digits',laws:['number.period','period.close']},
    arguments:{family:'arguments',label:'список аргументов',domain:'list',kinds:['argument_list'],symbols:{'(':')'},frame:'arguments',closeLaw:'arguments.close',autoKey:'arguments',autoRequires:'operand',separators:[',',';'],laws:['variable.call','arguments.close']},
    domain:{family:'domain',label:'ОДЗ',domain:'domain',kinds:['domain'],flag:['enclosed',true],symbols:'domain',frame:'domain',separators:[','],laws:['domain.open','domain.close']},
    indices:{family:'indices',label:'список индексов',domain:'list',kinds:['index_list'],optional:true,inheritParent:true,contentPresent:n=>n.meta.items.at(-1).ids.length>0,inheritedExclusions:['number.fill','name.fill','variable.indices','variable.call'],symbols:'indices',frame:'indices',closeLaw:'indices.close',separators:[','],laws:['indices.open','indices.close']}
  },
  groups: { '(': ')', '[': ']', '{': '}' },
  // Registered function signatures are executable arity constraints.
  // Unregistered identifiers may still become generic functions when called.
  functions: {
    sin: { arity: 1 }, cos: { arity: 1 }, tan: { arity: 1 }, cot: { arity: 1 }, sec: { arity: 1 }, csc: { arity: 1 },
    arcsin: { arity: 1 }, arccos: { arity: 1 }, arctan: { arity: 1 }, arccot: { arity: 1 },
    sinh: { arity: 1 }, cosh: { arity: 1 }, tanh: { arity: 1 }, ln: { arity: 1 }, lg: { arity: 1 }, log: { arity: 2, lanes: { lower: 0, center: 1 } }, exp: { arity: 1 },
    sqrt: { arity: 1 }, abs: { arity: 1 }, sign: { arity: 1 }, floor: { arity: 1 }, ceil: { arity: 1 },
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
  implicitMultiplication: true,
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
  const numeric = n => {
    if (!n) return NaN;
    if (n.kind === 'number' || n.kind === 'integer') return Number(textOf(n).replace(',', '.'));
    if (n.kind === 'expression' && kids(n).length === 1) return numeric(kids(n)[0]);
    if (isPower(n)) return Math.pow(numeric(kids(n)[0]), numeric(kids(n)[1]));
    if (n.kind === 'unod' && kids(n).length === 1) {
      const operator = n.parts.find(p => p?.role === 'operator')?.char;
      const value = numeric(kids(n)[0]);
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
      if (chainOps.some(value => value !== '*' && value !== '/')) throw Error(`Недопустимый оператор размерности: ${chainOps.find(value => value !== '*' && value !== '/')}`);
      let out = walk(c[0], power);
      for (let i = 1; i < c.length; i++) out = combine(out, walk(c[i], chainOps[i - 1] === '*' ? power : -power));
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


// module: core.js
const defaultRegistry = registry;

let serial = 0;
const clone = x => structuredClone(x);

// The assembler executes registry proposals. It never lexes or parses a string.
// Initial input and every reconstruction call this same event method per identity.
class Assembler {
  constructor(registry, seed = 'root', denied = new Set()) {
    this.denied = denied; this.revisions = [];
    this.R = registry;
    for (const [law, execute] of Object.entries(registry.executor)) this[law] = execute;
    this.tokens = []; this.drafts = []; this.trace = []; this.blocked = null;
    const exp = this.make('expression', seed, [hole(seed)]);
    this.top = this.math(exp, null, 'root'); this.stack = [this.top];
  }
  permit(law, t) { return !this.denied.has(law + ":" + t.id); }
  reconsider(law, t) { if (t) this.revisions.push({ law, id: t.id }); }
  make(kind, anchor, parts = [], meta = {}) {
    if (!this.R.blocks[kind]) throw Error(`No registry block ${kind}`);
    return { kind, id: `${kind}:${anchor}`, parts, meta };
  }
  math(exp, parent, frameKind, node = null) {
    return { frameKind, parent, node, root: exp, exp, relation: null, collection: null, target: exp.parts[0], last: null, expecting: true };
  }
  get frame() { return this.stack.at(-1); }
  setRoot(f, n) {
    const old = f.root; f.root = n;
    if (f.parent?.last === old) f.parent.last = n;
    if (f === this.top) return;
    const host = f.host;
    if (host) { const i = host.parts.indexOf(old); if (i >= 0) host.parts[i] = n; }
  }
  replace(n, target, value) {
    const i = n.parts.indexOf(target);
    if (i >= 0) { n.parts[i] = value; return true; }
    return n.parts.some(p => isNode(p) && this.replace(p, target, value));
  }
  unitExpressionShape(n) {
    if (!isNode(n)) return false;
    if (n.kind === 'unit_name') return !!resolveUnitAlias(nodeText(n), this.R);
    if (n.kind === 'expression' && n.meta.grouped && n.meta.closed) return children(n).length === 1 && this.unitExpressionShape(children(n)[0]);
    if (n.kind === 'compound_unit') return children(n).length === 1 && this.unitExpressionShape(children(n)[0]);
    if (n.kind !== 'binod') return false;
    const c = children(n), op = n.meta.operator;
    if (c.length < 2) return false;
    const explicitOps = n.parts.filter(p => isToken(p) && p.role === 'operator').map(p => p.char);
    let explicitIndex = 0;
    const chainOps = c.slice(1).map((_, i) => n.meta.implicit || n.meta.implicitGaps?.includes(i + 1) ? '*' : explicitOps[explicitIndex++]);
    if (chainOps.every(value => value === '*' || value === '/')) return c.every(child => this.unitExpressionShape(child));
    if (c.length !== 2 || chainOps[0] !== '^') return false;
    return op === '^' && this.unitExpressionShape(c[0]) && signedInteger(c[1]);
  }
  groupedUnitPlan(n) {
    // Validate the entire candidate before assigning any of its source glyphs.
    const aliasMembers = node => {
      if (node?.kind === 'variable' && !node.meta.indexed) return [...characters(node)];
      if (node?.kind === 'binod' && node.meta.implicit) {
        const members = children(node).map(aliasMembers);
        if (members.every(Boolean)) return members.flat();
      }
      return null;
    };
    const aliasPlan = tokens => {
      if (!tokens?.length || !resolveUnitAlias(tokens.map(t => t.char).join(''), this.R)) return null;
      return () => {
        const name = this.make('unit_name', tokens[0].id, [], { registration: 'registered' });
        for (const token of tokens) this.append(token, name, 'name');
        return name;
      };
    };
    const preserve = (node, operands, plans) => () => {
      for (let i = 0; i < operands.length; i++) node.parts[node.parts.indexOf(operands[i])] = plans[i]();
      return node;
    };
    const plan = node => {
      if (this.unitExpressionShape(node)) return () => node;
      const alias = aliasPlan(aliasMembers(node));
      if (alias) return alias;
      const operands = children(node);
      if (operands.length === 1 && (closedGroup(node) || node.kind === 'compound_unit')) {
        const inner = plan(operands[0]);
        return inner ? preserve(node, operands, [inner]) : null;
      }
      if (node.kind !== 'binod') return null;
      if (node.meta.implicit) {
        // Primary precedence can split a multi-letter unit before its power,
        // as in к·г^2. Join the alias at that same operand boundary.
        const last = operands.at(-1), [base, exponent] = isPower(last) ? children(last) : [];
        if (!base || !signedInteger(exponent)) return null;
        const names = [...operands.slice(0, -1), base].map(aliasMembers);
        const poweredAlias = names.every(Boolean) && aliasPlan(names.flat());
        return poweredAlias ? preserve(last, [base], [poweredAlias]) : null;
      }
      if (isPower(node) && signedInteger(operands[1])) {
        const base = plan(operands[0]);
        return base ? preserve(node, [operands[0]], [base]) : null;
      }
      const operators = node.parts.filter(p => p.role === 'operator');
      if (!operators.length || !operators.every(p => ['*', '/'].includes(p.char))) return null;
      const parts = operands.map(plan);
      return parts.every(Boolean) ? preserve(node, operands, parts) : null;
    };
    return plan(n);
  }
  registerGroupedUnit(frame) {
    const group = frame.root, parent = frame.parent;
    if (!parent || !group.meta.grouped || !group.meta.closed || group.meta.waitingContent || !group.parts.some(p => p.role === 'open')) return false;
    const product = [...walk(parent.exp)].find(n => n.kind === 'binod' && n.parts.at(-1) === group);
    if (!product) return false;
    const left = product.parts.at(-2), previous = product.parts.at(-3);
    const adjacent = product.meta.implicit && this.quantityScalar(left) && this.complete(left);
    const continuation = ['*', '/'].includes(left?.char) && previous?.kind === 'quantity' && this.permit('unit.continuation', left);
    if (!adjacent && !continuation) return false;
    const apply = this.groupedUnitPlan(group);
    if (!apply) return false;
    apply();
    if (continuation) {
      parent.last = this.wrapCompoundUnit(parent.exp, group) || group;
      return true;
    }
    const factors = children(product).slice(0, -1);
    const start = factors.findLastIndex(factor => !this.quantityScalar(factor) || !this.complete(factor)) + 1;
    const scalar = this.makeImplicitChain(factors.slice(start));
    const anchor = group.parts[0].id;
    const unit = this.make('compound_unit', `group-unit:${anchor}`, [group], { explicit: true });
    const quantity = this.make('quantity', anchor, [scalar, unit], { registration: 'registered', scalarKind: scalar.kind });
    this.replace(parent.exp, product, this.makeImplicitChain([...factors.slice(0, start), quantity]));
    if (parent.last === group) parent.last = quantity;
    return true;
  }
  wrapCompoundUnit(exp, atom) {
    const contains = n => isNode(n) && (n === atom || n.parts.some(p => isNode(p) && contains(p)));
    const unwrap = node => node?.kind === 'compound_unit' && children(node).length === 1 ? children(node)[0] : node;
    const visit = parent => {
      for (let i = 0; i < parent.parts.length; i++) {
        const child = parent.parts[i];
        if (!isNode(child)) continue;
        if (child.kind === 'compound_unit') continue;
        if (child.kind === 'binod' && contains(child) && this.unitExpressionShape(child)) {
          const flatten = node => {
            for (let j = 0; j < node.parts.length; j++) {
              const part = node.parts[j];
              if (!isNode(part)) continue;
              if (part.kind === 'compound_unit' && children(part).length === 1) {
                node.parts[j] = children(part)[0]; flatten(node.parts[j]);
              } else flatten(part);
            }
          };
          flatten(child);
          const wrapper = this.make('compound_unit', `compound:${child.id}`, [child], { explicit: true });
          parent.parts[i] = wrapper;
          return wrapper;
        }
        const found = visit(child);
        if (found) return found;
      }
      return null;
    };
    const wrapped = visit(exp);

    // If a unit-only factor is adjacent to a Quantity through * or /, move
    // that operator into the Quantity's unit slot. Thus the visible AST is
    // Quantity(scalar, CompoundUnit(...)), not a detached dimensional chain.
    const foldQuantity = parent => {
      for (let i = 0; i < parent.parts.length; i++) {
        const candidate = parent.parts[i];
        if (!isNode(candidate)) continue;
        if (candidate.kind === 'binod' && contains(candidate)) {
          const at = candidate.parts.findIndex(part => contains(part));
          const right = candidate.parts[at], operator = candidate.parts[at - 1];
          const quantity = candidate.parts[at - 2], op = operator?.char;
          if (quantity?.kind === 'quantity' && ['*', '/'].includes(op) &&
              this.permit('unit.continuation', operator) && this.unitExpressionShape(right)) {
            const unitIndex = quantity.parts.findIndex(p => isNode(p) && ['unit_name', 'compound_unit'].includes(p.kind));
            if (unitIndex >= 0) {
              const oldUnit = unwrap(quantity.parts[unitIndex]), rightUnit = unwrap(right);
              const unitBinod = this.make('binod', `unit-chain:${operator.id}`, [oldUnit], { operator: op, priority: this.R.arithmetic[op].priority });
              this.append(operator, unitBinod, 'operator');
              unitBinod.parts.push(rightUnit);
              quantity.parts[unitIndex] = this.make('compound_unit', `compound:${operator.id}`, [unitBinod], { explicit: true });
              if (candidate.parts.length === 3) parent.parts[i] = quantity;
              else candidate.parts.splice(at - 1, 2);
              return quantity;
            }
          }
        }
        const found = foldQuantity(candidate);
        if (found) return found;
      }
      return null;
    };
    const folded = foldQuantity(exp);
    if (folded) return folded;

    // Keep the enclosing Quantity as the active operand after editing inside
    // its unit subtree (notably after a unit exponent is completed).
    const containingQuantity = parent => {
      for (const child of parent.parts) {
        if (!isNode(child)) continue;
        if (child.kind === 'quantity') {
          const unit = children(child).find(n => ['unit_name', 'compound_unit'].includes(n.kind));
          if (unit && contains(unit)) return child;
        }
        const found = containingQuantity(child);
        if (found) return found;
      }
      return null;
    };
    return containingQuantity(exp) || wrapped;
  }
  attach(f, atom) {
    const target = f.target;
    const valueOwner = [...walk(f.exp)].find(n => n.parts.includes(target) && (n.kind === 'unod' && n.meta.position === 'prefix' || n.kind === 'binod' && n.meta.operator === '^'));
    if (!this.replace(f.exp, target, atom)) throw Error('Lost structural vacancy');
    const compound = this.wrapCompoundUnit(f.exp, atom);
    f.expecting = false; f.target = null; f.last = compound || valueOwner || atom;
  }
  token(t, owner, role) { t.owner = owner.id; t.role = role; return t; }
  append(t, owner, role) { owner.parts.push(this.token(t, owner, role)); }
  address(f = this.frame) {
    const owner = f.frameKind === 'period' || f.frameKind === 'indices' ? f.node : f.last || (f.frameKind === 'arguments' ? f.node : f.exp);
    return { owner: owner.id, slot: f.target?.role || (f.expecting ? 'operand' : 'boundary'), anchor: this.tokens.at(-1)?.id || null,
      level: this.stack.length - 1, side: f.expecting ? 'inside' : 'right', vacancy: f.target?.id || null,
      touching: [...new Set([owner.id, f.exp?.id, f.node?.id, f.root?.id, ...this.stack.map(v => v.node?.id)].filter(Boolean))] };
  }
  offer(out, law, owner, role, accepts, match, apply, extra = {}) {
    out.push({ law, owner: owner.id, ownerKind: owner.kind, proposer: { id: owner.id, kind: extra.proposerKind || owner.kind }, role, accepts, match, apply, ...extra });
  }
  // Whitelists are computed from state before the actual character is compared.
  wrapLast(f, wrapper) {
    const target = f.last;
    if (!this.replace(f.exp, target, wrapper)) throw Error('Lost whole operand');
    wrapper.parts.push(target);
  }
  resourceFailure() {
    let count = 0, depth = 0;
    const visit = (n, d) => { count++; depth = Math.max(depth, d); for (const p of children(n)) visit(p, d + 1); };
    visit(this.top.root, 0);
    return count > this.R.limits.nodes ? 'Лимит числа блоков' : depth > this.R.limits.depth ? 'Лимит глубины' : null;
  }
  boundaryFrame(f) {
    return f.frameKind === 'group' ? f.root : f.node || f.root;
  }
  opening(f) {
    return f.frameKind === 'root' ? null : this.boundaryFrame(f)?.parts.find(p => p.role === 'open')?.id;
  }
  suspendBoundaries(target, reserved) {
    const canSuspend = f => {
      const open = this.opening(f);
      if (open) return !reserved.has(open);
      if (f.frameKind === 'indices') return !f.node.meta.open && !!f.node.meta.items.at(-1)?.ids.length;
      return f.frameKind === 'arguments' && f.node.meta.implicit && !f.expecting && this.complete(f.root);
    };
    if (!this.stack.slice(target + 1).every(canSuspend)) return;
    while (this.stack.length > target + 1) {
      const f = this.frame;
      if (f.frameKind === 'arguments' && f.node.meta.implicit) this.finishImplicit(f);
      else this.stack.pop();
    }
  }
  closesImplicitArgument(f, t) {
    if (f.frameKind !== 'arguments' || !f.node.meta.implicit || f.expecting) return false;
    if (this.R.alphabets.letter(t.char) || this.R.alphabets.digit(t.char) || Object.hasOwn(this.R.groups, t.char)) return false;
    if (f.power && t.char === '^' && f.last?.kind === 'variable' && Object.hasOwn(this.R.functions, nodeText(f.last))) return false;
    if (f.power && f.node.meta.closed && Object.hasOwn(this.R.arithmetic, t.char)) return true;
    return !this.R.blocks.unod.prefix.includes(t.char);
  }
  finishImplicit(f) {
    f.node.meta.closed = true;
    this.registerFunction(f.fn, f.node, f);
    this.stack.pop();
    f.parent.last = f.wrapper || f.fn;
    f.parent.expecting = false;
    f.parent.target = null;
  }
  alignBoundary(t, reserved, stops) {
    // Resume the owning frame of a surviving fence or separator. Only
    // unpaired openings and completed implicit contexts may be suspended.
    if (stops) {
      const stop = this.stack.findIndex(f => stops.has(this.opening(f)));
      if (stop > 0) this.suspendBoundaries(stop - 1, reserved);
    }
    const target = this.stack.findLastIndex(f => t.pairedWith
      ? this.opening(f) === t.pairedWith
      : t.role === 'separator' && (this.boundaryFrame(f)?.id === t.owner || f.membershipLeft?.id === t.owner));
    if (target >= 0) this.suspendBoundaries(target, reserved);
  }
  periodCandidate(frame, closing) {
    const group = frame.root, product = frame.host;
    if (!group.meta.closed || group.kind !== 'expression' || closing.char !== ')' ||
        product?.kind !== 'binod' || !product.meta.implicit || product.parts.at(-1) !== group) return null;
    const number = product.parts.at(-2), opening = group.parts[0];
    const body = children(group);
    if (number?.kind !== 'number' || opening?.role !== 'open' || opening.char !== '(' ||
        body.length !== 1 || body[0].kind !== 'number') return null;
    const [integer] = children(body[0]);
    if (!integer || integer.kind !== 'integer' || body[0].parts.length !== 1 || !digits(integer).length) return null;
    const fraction = children(number).find(node => node.kind === 'fractional');
    if (!fraction || !digits(fraction).length || children(fraction).length) return null;
    return { frame, group, product, number, fraction, opening, integer, closing };
  }
  moveGroupIntoPeriod({ frame, group, product, number, fraction, opening, integer, closing }) {
    const parent = frame.parent;
    if (product.parts.length === 2) {
      if (!this.replace(parent.exp, product, number)) return false;
    } else product.parts.pop();
    const period = this.make('periodic', opening.id, [], { integration: 'number.closed-integer-period' });
    this.append(opening, period, 'open');
    for (const digit of digits(integer)) this.append(digit, period, 'digits');
    this.append(closing, period, 'close');
    opening.enclosureFamily = closing.enclosureFamily = 'period';
    fraction.parts.push(period);
    if (parent.last === group) parent.last = number;
    return true;
  }
  integrateClosedGroup(frame, closing) {
    for (const rule of this.R.integrations) {
      if (rule.scale !== 'structure' || rule.trigger !== 'group.close') continue;
      const candidate = rule.allows({ builder: this, frame, closing });
      if (candidate && rule.apply(this, candidate)) return true;
    }
    return false;
  }
  symbolOffers(offers, head) {
    const available = [];
    for (const rule of this.R.integrations) {
      if (rule.scale !== 'symbol' || rule.projection === 'source' || rule.source[0] !== head.char ||
          rule.trigger !== 'second-symbol' || (rule.allows && !rule.allows({ offers, head, frame: this.frame }))) continue;
      const plans = offers.filter(plan => plan.law === rule.law && plan.match(rule.result));
      if (plans.length === 1) available.push({ rule, plans });
    }
    return available;
  }
  event(original, source = 'USER', cause = null, context = {}) {
    // The trigger carries identity and origin; character type is still unassigned.
    const t = { ...original };
    const reserved = context.reserved || new Map();
    this.alignBoundary(t, reserved, context.stops);
    const previousRole = t.role;
    delete t.owner; delete t.role; delete t.enclosureFamily;
    const active = this.frame;
    if (!this.R.alphabets.letter(t.char)) this.extractMaximalCandidate(active, t, context, true);
    else this.extractMaximalCandidate(active, t, { ...context, nextChar: t.char }, false);
    if (active.last?.kind === 'unit_name' && !this.complete(active.last) &&
        !this.unitPrefix(nodeText(active.last) + t.char)) {
      const owner = [...walk(active.exp)].find(n => n.kind === 'binod' && n.parts.includes(active.last));
      const operator = owner?.parts[owner.parts.indexOf(active.last) - 1];
      if (operator?.role === 'operator') this.reconsider('unit.continuation', operator);
    }
    if (active.last?.kind === 'quantity' && this.R.alphabets.letter(t.char)) {
      const unit = children(active.last).find(n => n.kind === 'unit_name');
      const name = unit && nodeText(unit) + t.char;
      const remaining = t.char + (context.remaining || '');
      const letters = remaining.match(/^[\p{L}\p{M}]+/u)?.[0] || '';
      const candidate = unit && nodeText(unit) + letters;
      const continuesFunction = candidate && Object.keys(this.R.functions).some(symbol =>
        candidate.startsWith(symbol) || letters === remaining && symbol.startsWith(candidate));
      if (name && (this.unitPrefix(name) || continuesFunction)) this.demotePendingQuantity(active);
    }
    if (!this.R.alphabets.letter(t.char)) {
      const fallback = t.char === '(' && !this.permit('function.explicit', t) ||
        t.char === '^' && !this.permit('function.power-name', t);
      const variable = active.last?.kind === 'variable' ? active.last : fallback ? this.rightmostVariable(active.last) : null;
      if (variable) this.splitVariableCandidate(active, variable, fallback);
    }
    if (source === 'REPLAY' && active.last?.kind === 'variable' &&
        signatureOf(this.R, nodeText(active.last))?.arity > 1 &&
        (this.R.alphabets.digit(t.char) || this.R.alphabets.letter(t.char)))
      this.splitVariableCandidate(active, active.last, true);
    while (this.closesImplicitArgument(this.frame, t)) this.finishImplicit(this.frame);
    const frame = this.frame;
    const opening = this.opening(frame);
    // A surviving connection may resume assembly past a vacant child.
    // The top-level empty slot still admits a fresh reading of the token.
    const previous = original.placement;
    const previousScope = original.address?.touching?.includes(frame.node?.id || frame.exp.id);
    const continuation = source === 'REPLAY' && frame.expecting && frame.target?.hole &&
      !frame.exp.parts.includes(frame.target) && previous?.law === 'binary.link' &&
      previousScope && previous.slot === previousRole && previous.level === this.stack.length - 1 ? previous : null;
    frame.replayContinuation = continuation;
    frame.replayDomainBoundary = source === 'REPLAY' && !!original.wasAccepted;
    frame.replayFence = (source === 'REPLAY' || t.spatialFence) && (opening && t.pairedWith === opening || frame.waitingClose === t.id) &&
      !context.strict?.has(t.id) && ['arguments', 'module', 'group', 'domain'].includes(frame.frameKind) ? t : null;
    const address = this.address(); t.address = address; const offers = this.offers();
    frame.replayFence = null; frame.replayContinuation = null; frame.replayDomainBoundary = false;
    const separator = !continuation && source !== 'REPLAY' && source !== 'AUTO' && t.char === '(' &&
      !t.spatialCause?.explicitGroup && !frame.expecting && frame.frameKind === 'arguments' && this.complete(frame.root) &&
      context.simplifiedArguments && offers.find(offer => offer.law === 'arguments.separator');
    if (separator) { t.char = ';'; t.reconstructedFrom = '('; }
    const whiteFilters = offers.map(p => ({ law: p.law, owner: p.owner, ownerKind: p.ownerKind, proposer: p.proposer, role: p.role, accepts: p.accepts }));
    let plans = separator ? [separator] : offers.filter(p => p.match(t.char) && (!continuation || p.law === continuation.law));
    const compact = plans.find(plan => plan.law === 'function.compact-open');
    if (compact) {
      const name = nodeText([...walk(this.frame.exp)].find(n => n.id === compact.owner));
      const remainingName = (name + t.char + (context.remaining || '')).match(/^[\p{L}\p{M}]+/u)?.[0] || '';
      const extendsName = this.R.alphabets.letter(t.char) && Object.keys(this.R.functions).some(symbol => symbol.length > name.length && symbol.startsWith(remainingName));
      if (source !== 'REPLAY' && !extendsName && !t.hint?.owner) plans = [compact];
      else plans = plans.filter(plan => plan !== compact);
    }
    const integrations = !t.virtual && !continuation ? this.symbolOffers(offers, t) : [];
    const tail = context.nextToken;
    const fusion = integrations.find(({ rule }) => rule.source[1] === tail?.char);
    const dormant = !fusion && original.integrationOrigin && original.integrationAnchor === tail?.integrationAnchor
      ? this.R.integrations.find(rule => rule.id === original.integrationOrigin && rule.reverse.when === 'offer-unavailable' &&
        rule.source[0] === original.char && rule.source[1] === tail.char && plans.some(plan => plan.law === rule.reverse.fallback)) : null;
    const integration = fusion?.rule || dormant;
    delete t.integrationOrigin; delete t.integrationAnchor;
    if (integration) {
      t.char = dormant ? original.char : integration.result;
      t.integration = { id: integration.id, active: !dormant, source: [original, tail].map(part => {
        const { integrationOrigin, integrationAnchor, ...raw } = part;
        return { ...raw, wasAccepted: true };
      }) };
      delete t.choice; delete t.choiceOwner; delete t.integrationPrefix;
      plans = fusion?.plans || plans.filter(plan => plan.law === dormant.reverse.fallback);
    } else if (t.char === this.R.membership.separator && !t.choice &&
        (frame.frameKind === 'domain' || frame.membershipLeft ||
          plans.some(p => p.law === 'membership.separator') && this.membershipAhead(context.remaining || '',frame))) {
      plans = plans.filter(p => p.law !== 'number.decimal');
    } else if (t.char === ',' && !t.choice && plans.some(plan => plan.law === 'number.decimal')) {
      // An argument separator is decided only by its own trigger. A bare
      // comma following a number remains available for its fractional digits.
      plans = plans.filter(plan => !['arguments.separator','membership.separator'].includes(plan.law));
    }
    if (t.virtual) {
      const plan = plans.find(p => ['group.open', 'group.implicit-open', 'module.open','domain.open'].includes(p.law));
      if (!plan) return { admitted: false };
      const result = plan.apply(t);
      this.syncArgumentScopes();
      return { admitted: !result?.reject && !this.resourceFailure() };
    }
    const planFrame = p => p.ascends ? this.stack.at(-2) : frame;
    const leftFrame = frame.waitingClose === t.id;
    if (leftFrame || t.pairedWith || previousRole === 'close' && t.leftStart)
      plans = plans.filter(p => p.role === 'close' && (leftFrame || !t.pairedWith || this.opening(planFrame(p)) === t.pairedWith));
    if (previousRole === 'open' && (reserved.has(t.id) || context.openWaits?.has(t.id))) plans = plans.filter(p => p.role !== 'close');
    let blockedClose = false;
    plans = plans.filter(p => {
      if (p.role !== 'close') return true;
      const owner = planFrame(p);
      const reservedClose = owner.waitingClose || reserved.get(this.opening(owner));
      if (!reservedClose || reservedClose === t.id) return true;
      blockedClose = true;
      return false;
    });
    // A close with no unreserved opening requests the missing side at the
    // start of the active expression slot and retries via the normal offers.
    const circumfix = this.R.blocks.unod.circumfix;
    const symmetric = t.char === circumfix[0] && t.char === circumfix[1];
    if (symmetric && blockedClose && previousRole !== 'open' && !leftFrame &&
        !plans.some(p => p.law === t.choice || p.owner === t.hint?.owner)) {
      // The adjacent closing address is reserved. Keep the new boundary
      // waiting there; the protected pair survives this pass.
      plans = plans.filter(p => p.law !== 'module.open');
    }
    const glyph = Object.keys(this.R.groups).find(c => this.R.groups[c] === t.char) ||
      (t.char === circumfix[1] && (blockedClose || !plans.length) ? circumfix[0] : null);
    if (glyph && !plans.length && !t.pairedWith && !t.leftStart && !leftFrame && frame.exp &&
        !frame.membershipDomain && !['indices', 'period','domain'].includes(frame.frameKind)) {
      const first = frame.exp.parts.find(isNode);
      const anchor = [...characters(first)][0]?.id || t.id;
      if (!context.leftTried?.has(t.id))
        return { admitted: false, leftRequest: { id: t.id, anchor, glyph } };
    }
    const letterRun = (t.char + (context.remaining || '')).match(/^[\p{L}\p{M}]+/u)?.[0] || t.char;
    const functionRun = Object.hasOwn(this.R.functions, letterRun);
    if (functionRun || letterRun !== '°' && !this.unitPrefix(letterRun))
      plans = plans.filter(p => p.law !== 'dimension.unit.start');
    // Resolve name-vs-unit border touches from the registered function and
    // unit vocabularies. The editor never asks the user to choose between two
    // identical-looking 'name' offers.
    if (plans.length > 1) {
      const poweredCall = plans.find(p => ['function.power-call', 'function.power-compact'].includes(p.law));
      if (poweredCall) plans = [poweredCall];
      const compactCall = plans.find(p => p.law === 'function.implicit-call');
      const factorPlan = plans.find(p => p.law === 'implicit.variable');
      if (compactCall && factorPlan) plans = [compactCall];
      const standaloneUnit = plans.find(p => p.law === 'dimension.unit.start');
      const variableOperand = plans.find(p => p.law === 'operand.variable');
      if (standaloneUnit && variableOperand) plans = [standaloneUnit];
    }
    // An explicit structural address may disambiguate equal border touches.
    if (t.choice) {
      const chosen = plans.filter(p => p.law === t.choice && (!t.choiceOwner || t.choiceOwner === p.owner));
      if (chosen.length || source !== 'REPLAY') plans = chosen;
      else { delete t.choice; delete t.choiceOwner; }
    }
    else if (t.hint?.owner) {
      const precise = plans.filter(p => p.owner === t.hint.owner);
      if (precise.length) plans = precise;
    }
    if (symmetric && !t.choice && plans.some(p => p.law === 'module.open')) {
      const closures = plans.filter(p => p.role === 'close');
      if (closures.length === 1 && this.opening(planFrame(closures[0]))) plans = closures;
    }
    const entry = { event: { type: 'INSERT', id: t.id, char: t.char, source, origin: t.origin, cause }, address, whiteFilters,
      integration: integration?.id || (separator ? 'arguments.simplified-open' : undefined), comparison: plans.map(p => ({ law: p.law, owner: p.owner, slot: p.role })), reconstruction: source === 'REPLAY', continuation: continuation || undefined };
    // Existing identities may become addressed rollback material after deletion.
    // A new USER/AUTO/PASTE/IME symbol must first obtain one admissible plan.
    const survivor = source === 'REPLAY' && !!original.wasAccepted;
    const wait = (outcome, reason, choices = [], dependency = null) => {
      entry.outcome = outcome; entry.reason = reason;
      if (survivor) {
        this.tokens.push(t); this.drafts.push({ token: t, reason, choices, dependency });
        if (choices.length) this.blocked = t.id;
      }
      this.trace.push(entry);
      return { admitted: false, retained: survivor, token: t, reason, choices, entry };
    };
    if (this.blocked) {
      return wait('REJECT_DEPENDENCY', 'Сначала разрешите адрес предшествующей правки', [], this.blocked);
    }
    if (this.tokens.length >= this.R.limits.symbols) {
      return wait('REJECT_LIMIT', 'Лимит числа символов');
    }
    if (!plans.length && integrations.some(({ rule }) => rule.provisional) &&
        (source !== 'REPLAY' && !context.nextIsNew || original.integrationPrefix)) {
      const reason = 'Ожидается второй символ составного знака';
      t.integrationPrefix = true;
      this.tokens.push(t);
      this.drafts.push({ token: t, reason, choices: [] });
      entry.outcome = 'WAIT_STRUCTURE'; entry.reason = reason;
      this.trace.push(entry);
      return { admitted: true, token: t, entry, integrationPrefix: true };
    }
    if (plans.length !== 1) {
      const choices = plans.map(p => ({ law: p.law, owner: p.owner, label: p.choice || p.role }));
      const denial = !plans.length && this.denials?.find(d => d.match(t.char));
      return wait(plans.length ? 'WAIT_ADDRESS' : denial?.outcome || (denial ? 'REJECT_LIMIT' : 'REJECT_UNADDRESSED'), plans.length ? 'Равноправные адреса' : denial?.reason || 'Нет совместимого предложения по этому адресу', choices);
    }
    const plan = plans[0];
    const level = this.stack.indexOf(planFrame(plan));
    const pairSide = plan.role === 'close';
    const pairOpen = pairSide ? this.opening(planFrame(plan)) : null;
    const boundary = pairSide ? this.boundaryFrame(planFrame(plan)) : null;
    const leftSide = pairSide && planFrame(plan).waitingClose === t.id;
    // A surviving boundary is reassigned by the current context on replay.
    // The stack and offers still enforce nesting and compatible glyphs.
    delete t.pairedWith;
    const before = clone({ top: this.top, stack: this.stack });
    const tokenCount = this.tokens.length;
    this.tokens.push(t);
    const result = plan.apply(t, context);
    if (result?.consumed) { entry.event.char = t.char; entry.integration = t.integration.id; }
    if (leftSide && !result?.reject) {
      boundary.meta.closed = false;
      boundary.meta.waitingPair = t.id;
    }
    if (!result?.reject) this.extractMaximalCandidate(this.frame, t, context);
    this.syncArgumentScopes();
    const occurrences = [...characters(this.top.root)].filter(p => p.id === t.id);
    const owners = [...walk(this.top.root)].filter(n => n.parts.some(p => isToken(p) && p.id === t.id));
    const failure = result?.reject || (occurrences.length !== 1 || owners.length !== 1 || owners[0].id !== t.owner || !t.role ? 'Предложение не разрешилось в единственное структурное размещение' : null) || this.resourceFailure();
    if (failure) {
      this.top = before.top; this.stack = before.stack; delete t.owner; delete t.role;
      this.tokens.length = tokenCount;
      return wait('REJECT_CONSTRAINT', failure);
    } else {
      entry.plan = { owner: t.owner, slot: t.role, anchor: address.anchor, level, law: plan.law };
      if (pairSide && pairOpen) { t.pairedWith = pairOpen; delete t.leftStart; delete t.leftGlyph; delete t.missingDomainOpen; }
      t.wasAccepted = true; t.placement = clone(entry.plan); entry.outcome = this.complete(this.top.root) ? 'COMPLETE' : 'WAIT_STRUCTURE';
    }
    this.trace.push(entry);
    return { admitted: true, token: t, entry, consumed: result?.consumed ?? (integration ? tail.id : null) };
  }

}

class BoundaryAddresses {
  addressKey(a) { return JSON.stringify([a.owner,a.slot,a.side,a.anchor]); }
  edge(t,side) { return {owner:t.owner,slot:t.role,anchor:t.id,side}; }
  draftEdge(id,side) { return {owner:`draft:${id}`,slot:'root',anchor:id,side}; }
  unique(as) { return [...new Map(as.map(a=>[this.addressKey(a),a])).values()]; }
  pairParts(n) { return {open:n?.parts.find(p=>isToken(p)&&p.role==='open'),close:n?.parts.findLast(p=>isToken(p)&&p.role==='close')}; }
  policy(n, optional=true) {
    return Object.values(this.R.enclosures).find(p=>p.kinds.includes(n?.kind)&&
      (!p.flag||n.meta[p.flag[0]]===p.flag[1])&&(!optional||!p.optional||n.meta.open));
  }
  familyOf(t) { return t?.enclosureFamily||Object.values(this.R.enclosures).find(p=>p.laws.includes(t?.placement?.law))?.family; }
  familyMatches(o,t,n) { return this.policy(n,false)?.family===o.family||this.familyOf(t)===o.family; }
  symbols(p) { return p.symbols==='domain'?this.R.membership.ranges:p.symbols==='groups'?this.R.groups:p.symbols==='indices'?Object.fromEntries(Object.entries(this.R.groups).filter(([c])=>c==='['||c==='{')):p.symbols; }
  boundaryMatch(type,side,glyph,opening=null) {
    const p=Object.values(this.R.enclosures).find(p=>p.kinds.includes(type));if(!p)return false;
    if(side==='separator')return p.separators?.includes(glyph)||false;
    const map=this.symbols(p);return side==='open'?Object.hasOwn(map,glyph):opening?[map[opening]].flat().includes(glyph):Object.values(map).flat().includes(glyph);
  }
  orientation(glyph) {
    const roles=new Set(),families=[];
    for(const p of Object.values(this.R.enclosures)) {const symbols=this.symbols(p),sides=[];
      if(Object.hasOwn(symbols,glyph)){roles.add('open');sides.push('open');}
      if(Object.values(symbols).flat().includes(glyph)){roles.add('close');sides.push('close');}
      if(sides.length)families.push({family:p.family,domain:p.domain,sides});
    }
    return {kind:roles.size===2?'bidirectional':roles.has('open')?'right':roles.has('close')?'left':null,roles:[...roles],families};
  }
  pairs(builder,requireFull=true) {
    const tokens=new Map(builder.tokens.map(t=>[t.id,t])),positions=new Map(builder.tokens.map((t,i)=>[t.id,i])),pairs=[],used=new Set();
    for(const n of walk(builder.top.root)) {
      const p=this.policy(n);if(!p)continue;const opens=n.parts.filter(t=>isToken(t)&&t.role==='open'),closes=n.parts.filter(t=>isToken(t)&&t.role==='close');
      if(opens.length!==1||closes.length!==1){if(opens.length>1||closes.length>1||requireFull)return null;continue;}
      const a=opens[0],b=closes[0];if(used.has(a.id)||used.has(b.id)||!tokens.has(a.id)||!tokens.has(b.id)||positions.get(a.id)>=positions.get(b.id))return null;
      if(!this.boundaryMatch(n.kind,'close',b.char,a.char)||a.owner!==n.id||b.owner!==n.id||b.pairedWith!==a.id)return null;
      const domain=p.domain==='expression-or-collection'?n.kind:p.domain;
      used.add(a.id);used.add(b.id);pairs.push({candidate:b.id,partner:a.id,open:a.id,close:b.id,family:p.family,domain,type:n.kind,level:{domain,owner:n.id,virtual:false},scope:n.id,left:positions.get(a.id),right:positions.get(b.id)});
    }
    const stack=[];for(const p of [...pairs].sort((a,b)=>a.left-b.left)){while(stack.length&&p.left>stack.at(-1).right)stack.pop();if(stack.length&&p.right>stack.at(-1).right)return null;stack.push(p);}
    if(requireFull&&builder.tokens.some(t=>['open','close'].includes(t.role)&&!used.has(t.id)))return null;
    return pairs;
  }
structuralIndex(editor,tape=editor.tokens,candidate=editor.candidateBuilder) {
  const stamp=editor.builder.drafts.map(d=>d.token.id).join(','); const cached=this.indexCache; if(cached&&cached.tape===tape&&cached.candidate===candidate&&cached.tree===editor.tree&&cached.stamp===stamp)return cached.value;
  const nodes=new Map(),parents=new Map(),paths=new Map(),contactPaths=new Map(),tokens=new Map(),visible=new Set(tape.map(t=>t.id));
  const visit=(n,path=[])=>{
    if(!isNode(n))return;nodes.set(n.id,n);parents.set(n.id,path.at(-1)||null);
    for(const p of n.parts)if(isToken(p)&&visible.has(p.id)){
      const current=[...path,n.id];tokens.set(p.id,p);paths.set(p.id,current);
      contactPaths.set(p.id,[...(contactPaths.get(p.id)||[]),current]);
    }
    else if(isNode(p))visit(p,[...path,n.id]);
  };
  if(candidate)visit(candidate.top.root);visit(editor.tree);
  let offset=0;const map=tape.map(t=>{const start=offset;offset+=t.char.length;return {id:t.id,start,end:offset,token:tokens.get(t.id)||t,path:paths.get(t.id)||[],paths:contactPaths.get(t.id)||[]};});
  const byID=new Map(map.map(m=>[m.id,m]));
  const memberCache=new WeakMap();const members=n=>{if(!memberCache.has(n))memberCache.set(n,[...characters(n)].filter(t=>visible.has(t.id)).map(t=>t.id));return memberCache.get(n);};
  const value={nodes,parents,paths,contactPaths,tokens,map,byID,members,addressCache:new Map()};this.indexCache={tape,candidate,tree:editor.tree,stamp,value};return value;
}

structuralAddress(editor,position,hint=null) {
  const index=this.structuralIndex(editor),{map,nodes}=index,live=new Set(editor.builder.drafts.map(d=>d.token.id));
  const contactKey=JSON.stringify([position,hint]);if(index.addressCache.has(contactKey))return index.addressCache.get(contactKey);
  const left=map.findLast(m=>m.end<=position),right=map.find(m=>m.start>=position),inside=map.find(m=>m.start<position&&m.end>position);
  const direct=(m,side)=>live.has(m.id)?this.draftEdge(m.id,side):this.edge(m.token,side);
  const immediate=inside?[direct(inside,'inside')]:[...(left?[direct(left,'right')]:[]),...(right?[direct(right,'left')]:[])];
  const contacts=[...immediate];
  for(const [m,side] of inside?[[inside,'inside']]:[[left,'right'],[right,'left']])if(m)for(const path of m.paths)for(const owner of path) {
    const n=nodes.get(owner),{open,close}=this.pairParts(n);
    const outside=open?.id===m.id&&side==='left'||close?.id===m.id&&side==='right';
    const child=path[path.indexOf(owner)+1],slot=child?nodes.get(child)?.kind:m.token.role;
    contacts.push({owner,slot:'body',side,anchor:m.id,region:outside?'outside':'body',member:child||m.id,path:path.slice(path.indexOf(owner)+1),via:slot,level:path.indexOf(owner)});
  }
  if(!contacts.length)contacts.push({owner:editor.tree.id,slot:'body',side:'inside',anchor:null,region:'body',path:[],level:0});
  // A click on an explicit block chooses its actual level; a text caret retains
  // every competent contact until an alternative supplies a region to match it.
  const matching=hint?.owner?contacts.filter(a=>a.owner===hint.owner):[];
  const scoped=[...new Map((matching.length?matching:contacts).map(a=>[JSON.stringify(a),a])).values()];
  const result={...scoped[0],contacts:scoped,immediate,level:(inside||left||right)?.path.length||0,
    offset:inside?position-inside.start:0,touching:[...new Set(contacts.map(a=>a.owner))]};
  index.addressCache.set(contactKey,result);return result;
}

partnershipContext(editor,at,{tape=editor.tokens,candidate=editor.candidateBuilder,root=null,addressed=[]}={}) {
  const index=this.structuralIndex(editor,tape,candidate),map=index.map.filter(m=>m.id!==root);
  const left=map.findLast(m=>m.end<=at),right=map.find(m=>m.start>=at),near=new Set([...(left?.paths.flat()||[]),...(right?.paths.flat()||[])]);
  const levels=[];
  const parentChain=id=>{const out=[];for(let p=index.parents.get(id);p;p=index.parents.get(p))out.push(index.nodes.get(p));return out;};
  for(const n of index.nodes.values()) {
    const ids=index.members(n).filter(id=>id!==root),first=index.byID.get(ids[0]),last=index.byID.get(ids.at(-1));
    if(ids.length&&!near.has(n.id)&&!ids.includes(left?.id)&&!ids.includes(right?.id))continue;
    if(!ids.length&&n.id!==editor.tree.id&&!near.has(n.id))continue;
    const ancestors=parentChain(n.id),collectionAllowed=ancestors.every(p=>p.kind==='collection'||p.kind==='expression'&&p.id===editor.tree.id);
    const before=!first||at<=first.start,after=!!last&&at>=last.end;
    const actualGroup=n.meta.grouped||n.meta.enclosed||n.kind==='argument_list'||n.kind==='periodic'||n.kind==='index_list'&&n.meta.open||n.kind==='unod'&&n.meta.position==='circumfix';
    const toks=ids.map(id=>index.tokens.get(id)||tape.find(t=>t.id===id));
    const callable=left?.path.some(id=>{const p=index.nodes.get(id);return p?.kind==='variable'&&!p.meta.indexed&&index.members(p).at(-1)===left.id;});
    levels.push({owner:n.id,node:n,level:ancestors.length,members:ids,tokens:toks,collectionAllowed,
      collectionBody:n.kind==='expression'&&n.parts.some(p=>['relation','collection'].includes(p.kind)),
      before,after,openReachable:before||actualGroup&&!after,
      numericPrefix:after&&['integer','fractional','number'].includes(n.kind),callablePrefix:!!callable&&after,
      indexPrefix:n.kind==='index_list'&&!n.meta.open});
  }
  const gapOwner=`gap:${root||left?.id||right?.id||editor.tree.id}`;
  levels.push({owner:gapOwner,node:{id:gapOwner,kind:'vacancy',parts:[],meta:{}},level:Math.min(left?.path.length||0,right?.path.length||0),
    members:[],tokens:[],collectionAllowed:false,openReachable:addressed.some(o=>['group.open','module.open'].includes(o.law)),
    numericPrefix:false,callablePrefix:false,indexPrefix:false});
  return {index,levels,left,right,at,root,addressed};
}

enclosureOffers(level) {
    const R=this.R,out=[],n=level.node,kind=n.kind,empty=!level.tokens.length;
    const add=(type,family,side,law,requires=[])=>out.push({type,family,side,law,
      owner:level.owner,scope:level.owner,level:level.level,actual:kind===type,
      requires,conditions:{content:true,reachable:true},members:level.members});
    const math=['expression','binod','unod','number','variable','function'].includes(kind)&&
      !(kind==='expression'&&n.meta.grouped&&level.collectionBody);
    if(math||kind==='vacancy')for(const side of ['open','close']) {
      if(side==='open'&&!level.openReachable)continue;
      add('expression','group',side,`group.${side}`,kind==='expression'&&n.meta.grouped?[]:[side==='open'?'closing-side':'opening-side',...(empty?['operand']:[])]);
    }
    if(level.collectionAllowed&&['relation','collection'].includes(kind))for(const side of ['open','close']) {
      if(side==='open'&&!level.openReachable)continue;
      add('collection','group',side,`group.${side}`,n.meta.grouped?[]:[side==='open'?'closing-side':'opening-side']);
    }
    if(kind==='periodic'||(['integer','fractional'].includes(kind)&&level.tokens.every(t=>R.alphabets.digit(t.char)))||kind==='vacancy') {
      if(level.tokens.length<=R.limits.digits)for(const side of ['open','close']) {
        if(side==='open'&&kind!=='periodic'&&!level.numericPrefix)continue;
        add('periodic','period',side,side==='open'?'number.period':'period.close',kind==='periodic'?[]:
          [...(kind==='integer'||kind==='vacancy'?['fractional-parent','decimal-side']:[]),side==='open'?'period-digits-and-close':'opening-side',...(empty?['period-digits']:[])]);
      }
    }
    if(kind==='argument_list'||math||kind==='vacancy')for(const side of ['open','close']) {
      if(side==='open'&&kind!=='argument_list'&&!level.callablePrefix)continue;
      add('argument_list','arguments',side,side==='open'?'variable.call':'arguments.close',kind==='argument_list'?[]:
        [...(level.callablePrefix?[]:['function-name']),side==='open'?'argument-and-close':'opening-side',...(empty?['argument']:[])]);
    }
    if(kind==='domain'&&n.meta.enclosed)for(const side of ['open','close'])
      add(kind,'domain',side,`domain.${side}`);
    if(kind==='index_list'||['integer','variable_base','vacancy'].includes(kind)&&level.tokens.every(t=>R.alphabets.index(t.char))&&level.tokens.length<=R.limits.index)
      for(const side of ['open','close']) {
        if(side==='open'&&kind!=='index_list'&&!level.indexPrefix)continue;
        add('index_list','indices',side,`indices.${side}`,kind==='index_list'?[]:['variable-base','index-base-separator',side==='open'?'index-and-close':'opening-side',...(empty?['index']:[])]);
      }
    if(kind==='unod'&&n.meta.position==='circumfix'||math||kind==='vacancy')for(const side of ['open','close']) {
      if(side==='open'&&!level.openReachable)continue;
      add('unod','module',side,`module.${side}`,kind==='unod'&&n.meta.position==='circumfix'?[]:[side==='open'?'operand-and-close':'opening-side']);
    }
    if(kind==='argument_list'||kind==='domain'&&n.meta.enclosed)
      add(kind,kind==='domain'?'domain':'arguments','separator',kind==='domain'?'domain.separator':membershipList(n)?'membership.separator':'arguments.separator',['next-argument']);
    if(kind==='index_list')out.push({type:kind,family:'indices',side:'separator',law:'indices.separator',owner:level.owner,scope:level.owner,level:level.level,requires:['next-index'],members:level.members,conditions:{content:true,reachable:true}});
    return out.filter(p=>R.enclosures[p.family]&&!R.disabledLaws?.includes(p.law));
  }

draftPartners(glyph, context) {
    if(!context?.levels)return [];
    const offers=[];
    for(const level of context.levels)for(const o of this.enclosureOffers(level)) {
      const match=o.side==='separator'&&o.law==='membership.separator'?glyph===this.R.membership.separator:this.boundaryMatch(o.type,o.side,glyph);
      if(!match)continue;
      const partner=o.side==='separator'?null:o.type==='domain'?o.side==='open'?this.R.membership.ranges[glyph][0]:
        level.node.meta.openGlyph||Object.keys(this.R.membership.ranges).find(c=>this.R.membership.ranges[c].includes(glyph)):
        o.type==='unod'?glyph:o.type==='periodic'||o.type==='argument_list'?o.side==='open'?')':'(':
        o.side==='open'?this.R.groups[glyph]:Object.keys(this.R.groups).find(c=>this.R.groups[c]===glyph);
      offers.push({...o,partner,source:'registry-partner-offer'});
    }
    return offers;
  }

}

const functionIDs = new WeakMap();
let nextFunctionID = 0;
const registryKey = registry => JSON.stringify(registry, (_, value) => {
  if (typeof value !== 'function') return value;
  if (!functionIDs.has(value)) functionIDs.set(value, ++nextFunctionID);
  return `function:${functionIDs.get(value)}`;
});

// module: spatial.js

// A scope gives the three cursor addresses of an existing component. Empty
// slots are positions in the source line, not vacancies in the math tree.
class SpatialAddresses {
  constructor(view, R) {
    this.view = view;
    this.R = R;
    this.nodes = new Map(Array.from(walk(view.tree), n => [n.id, n]));
    const parents = new Map();
    for (const n of this.nodes.values()) for (const child of children(n)) parents.set(child.id, n);
    this.rows = [];
    for (const node of this.nodes.values()) {
      const power = parents.get(node.id);
      const ownsPower = power?.kind === 'binod' && power.parts[1]?.char === '^' && power.parts[0] === node;
      if (node.kind === 'function') {
        const [name, list] = children(node);
        this.add(node, name, list, ownsPower ? power : null);
      } else if (node.kind === 'variable' || node.kind === 'number' || node.kind === 'quantity' ||
          node.kind === 'unit_name' || node.kind === 'unod' && node.meta.position === 'circumfix' && node.meta.closed ||
          node.kind === 'expression' && node.meta.grouped && node.meta.closed && !node.meta.waitingContent) {
        const name = node.kind === 'variable' && !node.meta.indexed && signatureOf(R, nodeText(node)) ? node : null;
        let exponent = ownsPower ? power : null;
        if (node.kind === 'quantity' && !exponent) {
          const unit = quantityParts(node).unit;
          const frontier = [...walk(unit)].find(n => n.kind === 'binod' && n.parts[1]?.char === '^' &&
            this.view.ranges.get(n.id)?.end === this.view.ranges.get(node.id)?.end);
          exponent = frontier || null;
        }
        this.add(node, name, name && ownsPower ? power.parts[3] : null, exponent);
      }
    }
    // During maximal munch cos and sin can still be several adjacent
    // variable bases. Offer the registered name before its first boundary.
    const letter = t => t?.role === 'name' && this.nodes.get(t.owner)?.kind === 'variable_base';
    for (const [i, token] of view.map.entries()) {
      if (!letter(token)) continue;
      for (const symbol of Object.keys(R.functions)) {
        const members = view.map.slice(i, i + [...symbol].length);
        if ([...symbol].length !== members.length || !members.every(letter) || members.map(t => t.char).join('') !== symbol) continue;
        if (this.rows.some(row => row.anchor === token.id && row.symbol === symbol)) continue;
        const edge = members.at(-1).end;
        this.rows.push({ key:`function:${token.id}`, anchor:token.id, owner:token.owner, kind:'function', symbol,
          start:token.start, end:edge, nameEnd:edge, depth:token.level,
          lanes:this.functionLanes(symbol, null, edge, edge) });
      }
    }
  }
  range(node) { return node && this.view.ranges.get(node.id); }
  entry(token) { return token && this.view.map.find(t => t.id === token.id); }
  slot(role, position, node = null) {
    const range = this.range(node);
    if (!range?.ids.length) return {role, start:position, end:position, at:position, present:false};
    const open = this.entry(node.parts.find(p => p.role === 'open'));
    const close = this.entry(node.parts.findLast(p => p.role === 'close'));
    const start = open?.end ?? range.start, end = close?.start ?? range.end;
    return {role, start, end, at:end, present:end > start, node:node.id, bounded:!!(open && close),
      open:open?.id, close:close?.id, startNode:range.start, endNode:range.end};
  }
  functionLanes(symbol, list, nameEnd, exponentEnd) {
    const signature = signatureOf(this.R, symbol);
    const slots = list ? argumentSlots(list) : [];
    const open = list && this.entry(list.parts.find(t => t.role === 'open'));
    const separators = list ? list.parts.filter(t => t.role === 'separator') : [];
    const arg = (role, i) => {
      const separator = this.entry(separators[i - 1]);
      const previous = list && this.range(slots[i - 1]);
      const position = separator?.end ?? previous?.end ?? open?.end ?? exponentEnd;
      const node = slots[i];
      if (!isNode(node)) return {...this.slot(role, position), argIndex:i, needsSeparator:i > 0 && !separator};
      const range = this.range(node);
      // A grouped argument remains an operand of the list. Its end here
      // means after the group; ordinary horizontal editing can enter it.
      return {role, start:range.start, end:range.end, at:range.end, present:true, node:node.id, argIndex:i};
    };
    const centerIndex = signature?.lanes?.center ?? Math.max(0, slots.length - 1);
    const result = {upper:this.slot('exponent', nameEnd), center:arg('argument', centerIndex)};
    if (signature?.lanes?.lower != null) result.lower = arg('base', signature.lanes.lower);
    return result;
  }
  add(node, name, list, power) {
    const range = this.range(node), head = this.view.map.find(t => t.id === range?.ids[0]);
    if (!head) return;
    const end = Math.max(range.end, this.range(power)?.end ?? 0), nameEnd = this.range(name)?.end ?? range.end;
    const operator = this.entry(power?.parts[1]), exponent = power?.parts[2];
    const upper = operator ? {...this.slot('exponent', operator.end, exponent), operator:operator.id} : this.slot('exponent', nameEnd);
    const symbol = name && nodeText(name), kind = symbol ? 'function' : node.kind;
    const lanes = symbol ? this.functionLanes(symbol, list, nameEnd, this.range(exponent)?.end ?? operator?.end ?? nameEnd)
      : {upper, center:{...this.slot('content', end), present:true}};
    lanes.upper = upper;
    if (kind === 'variable') {
      const index = children(node).find(child => child.kind === 'index_list');
      const boundary = this.entry(index?.parts[0]);
      const lower = this.slot('indices', boundary?.end ?? nameEnd, index);
      if (index && !lower.open) { lower.start = boundary?.end ?? lower.start; lower.present = lower.end > lower.start; }
      lanes.lower = lower;
    }
    this.rows.push({key:`${kind}:${head.id}`, anchor:head.id, owner:node.id, symbol, kind, start:range.start,
      end, nameEnd, depth:head.level, list:list?.id, power:power?.id, lanes});
  }
  near(position, within = null) {
    let rows = this.rows.filter(row => row.start < position && position <= row.end || row.start === position);
    if (within) rows = rows.filter(row => row.start >= within.start && row.end <= within.end);
    const fence = this.view.map.findLast(t => t.end === position);
    if (!within) {
      const fn = rows.find(row => row.kind === 'function' && row.list === fence?.owner && fence.role === 'close');
      if (fn) return {row:fn, lane:'center'};
      const argumentBoundary = rows.filter(row => row.kind === 'function' && row.list &&
        [row.lanes.center, row.lanes.lower].some(slot => slot?.present && slot.end === position)).sort((a,b) => b.depth - a.depth)[0];
      if (argumentBoundary) return {row:argumentBoundary, lane:'center'};
      const upper = rows.filter(row => row.lanes.upper.operator && row.lanes.upper.present &&
        row.lanes.upper.start <= position && position <= row.lanes.upper.end).sort((a,b) => b.depth - a.depth)[0];
      if (upper) return {row:upper, lane:'upper'};
      const lower = rows.filter(row => row.lanes.lower?.role === 'indices' && row.lanes.lower.present &&
        row.lanes.lower.start <= position && (position <= row.lanes.lower.end || row.lanes.lower.close === fence?.id)).sort((a,b) => b.depth - a.depth)[0];
      if (lower) return {row:lower, lane:'lower'};
    }
    const row = rows.sort((a,b) => {
      const rank = item => (item.start < position ? 4 : 0) + (item.kind === 'function' && item.nameEnd === position ? 2 : 0) + (item.end === position ? 1 : 0);
      return rank(b) - rank(a) || b.depth - a.depth || b.end - a.end;
    })[0];
    return row ? {row, lane:'center'} : null;
  }
  read(current) {
    const row = current && this.rows.find(row => row.key === current.key && row.lanes[current.lane]);
    return row ? {row, lane:current.lane} : null;
  }
  move(curr, direction) {
    const active = this.read(curr) || this.near(this.view.caret);
    if (!active) return curr;
    const {row, lane} = active, trail = curr?.trail || [];
    const back = trail.at(-1);
    if (lane === 'center' && back && back.direction !== direction) return {...back, trail:trail.slice(0,-1)};
    const order = ['upper','center','lower'];
    const next = order[order.indexOf(lane) + (direction === 'up' ? -1 : 1)];
    if (row.lanes[next]) return {key:row.key, lane:next, trail};
    if (next !== undefined || !row.lanes[lane].present) return curr;
    const slot = row.lanes[lane];
    const child = this.near(slot.end, slot)?.row;
    if (!child || child.key === row.key || !child.lanes[lane]) return curr;
    return {key:child.key, lane, trail:[...trail,{key:row.key,lane,direction}]};
  }
}


// A fraction is a view of one explicit division in the existing BINOD,
// including division in a left-associative chain of same-priority operators.
class DivisionAddresses {
  constructor(view, tree) {
    this.view = view;
    this.nodes = new Map(Array.from(walk(tree), n => [n.id,n]));
    const parents = new Map();
    for (const n of this.nodes.values()) for (const child of children(n)) parents.set(child.id,n);
    this.rows = [];
    for (const n of this.nodes.values()) {
      if (n.kind !== 'binod') continue;
      for (const [index, token] of n.parts.entries()) {
        if (!divisionSign(token)) continue;
        const operator = this.entry(token), left = this.range(n.parts[0]);
        if (!operator || !left?.ids.length) continue;
        const right = n.parts[index+1];
        const fullLowerEnd = this.range(right)?.end ?? operator.end;
        const upperFrame = view.map.find(t => t.end === operator.start && t.autoGroup?.kind === 'numerator' && t.autoGroup.operator === token.id);
        const lowerFrame = view.map.find(t => t.start === operator.end && t.autoGroup?.kind === 'denominator' && t.autoGroup.operator === token.id);
        const upperNode = this.nodes.get(upperFrame?.owner) || (index === 1 ? n.parts[0] : null);
        const lowerNode = this.nodes.get(lowerFrame?.owner) || right;
        const upper = this.slot('numerator',upperNode,this.range(upperNode)?.start ?? left.start,operator.start);
        const lower = this.slot('denominator',lowerNode,operator.end,this.range(lowerNode)?.end ?? operator.end);
        const starts = [left.start], ends = [];
        const cuts = new Set();
        const leftChain = n.parts.slice(0,index);
        const lastSlash = leftChain.findLastIndex(divisionSign);
        for (const part of leftChain.slice(lastSlash < 0 ? 0 : lastSlash+2))
          for (const factor of this.factors(part)) cuts.add(factor.start);
        for (const factor of this.factors(right)) if (factor.end < fullLowerEnd || factor.explicit) ends.push(factor);
        if (lower.outerEnd < fullLowerEnd) ends.push({start:operator.end,end:fullLowerEnd});
        const collectEnds = (parent, after) => {
          for (let k=after+1;k<parent.parts.length;k++) {
            const part = parent.parts[k];
            if (divisionSign(part) || part?.hole || part?.kind === 'binod' && part.parts.some(divisionSign)) return false;
            const range = this.range(part);
            if (range?.ids.length) {
              ends.push({start:range.start,end:range.end,explicit:parent.parts[k-1]?.role === 'operator'});
              for (const factor of this.factors(part)) if (factor.end < range.end || factor.explicit) ends.push(factor);
            }
          }
          return true;
        };
        let following = lower.present && collectEnds(n,index+1);
        let child = n;
        for (let parent = parents.get(child.id); parent; parent = parents.get(child.id)) {
          if (parent.kind !== 'binod' || !['+','-','−'].includes(parent.meta.operator)) break;
          const slot = parent.parts.indexOf(child);
          for (const prior of parent.parts.slice(0,slot)) {
            const range = this.range(prior);
            if (range?.ids.length) starts.push(range.start);
          }
          if (following) following = collectEnds(parent,slot);
          child = parent;
        }
        this.rows.push({id:token.id, owner:n.id, operator, upper, lower, ends, cuts, leftStart:left.start, fullLowerEnd,
          starts:[...new Set(starts)].sort((a,b) => a-b)});
      }
    }
  }
  entry(t) { return t && this.view.map.find(m => m.id === t.id); }
  range(n) { return n && this.view.ranges.get(n.id); }
  *factors(node, explicit = false) {
    // Exponents, signs, groups and names are indivisible at this level.
    const range = this.range(node);
    if (!range?.ids.length) return;
    if (node?.kind === 'quantity' || productNode(node) && !node.parts.some(divisionSign)) {
      if (explicit) yield {start:range.start,end:range.end,explicit};
      for (const [i, part] of node.parts.entries()) if (isNode(part))
        yield* this.factors(part,node.parts[i-1]?.role === 'operator');
      return;
    }
    yield {start:range.start,end:range.end,explicit};
  }
  slot(role, node, start, end) {
    const group = node?.kind === 'expression' && node.meta.grouped;
    const open = group && this.entry(node.parts.find(t => t.role === 'open'));
    const close = group && this.entry(node.parts.findLast(t => t.role === 'close'));
    const first = open ? open.end : start, last = close ? close.start : end;
    return {role, node:node?.id, start:first, end:last, at:last, outerStart:start, outerEnd:end,
      present:last>first, bounded:!!(open && close), open:open?.id, close:close?.id};
  }
  read(state) { return this.rows.find(row => row.id === state?.division); }
  near(direction, position, within = null) {
    const choices = [];
    for (const row of this.rows) {
      if (within && (row.leftStart < within.start || row.fullLowerEnd > within.end)) continue;
      const {operator, lower, starts, cuts} = row;
      if (direction === 'down') {
        const afterSign = position === operator.end;
        const endpoint = row.ends.find(part => part.explicit && part.start === position) || row.ends.find(part => part.end === position);
        const inBounds = !within || (endpoint?.end ?? lower.outerEnd) <= within.end;
        if (inBounds && (endpoint || operator.end <= position && position <= lower.outerEnd))
          choices.push({row,lane:'lower',endpoint,forced:afterSign || !!(endpoint?.explicit && endpoint.start === position),distance:position-operator.end});
      }
      if (direction === 'up' && (position === operator.end || starts[0] <= position && position <= operator.start)) {
        // At the slash use the beginning of the additive scope. An address
        // earlier in that scope can select a shorter, operand-aligned start.
        const from = position === operator.end ? starts[0] : cuts.has(position) ? position : starts.findLast(start => start <= position);
        choices.push({row, lane:'upper', from, distance:Math.abs(operator.start-position)});
      }
    }
    return choices.sort((a,b) => a.distance-b.distance || b.row.starts[0]-a.row.starts[0])[0] || null;
  }
}


class Editor {
  constructor({registry = defaultRegistry,cache = true,simplifiedArguments = false} = {}) {
    this.cacheEnabled = cache; this.prefixes = []; this.metrics = {passes:0,events:0,reused:0};
    this.boundaries = new BoundaryAddresses(); this.boundaries.R = registry;
    this.registry = registry; this.caret = this.selectionEnd = this.revision = 0;
    this.history = []; this.future = []; this.journal = []; this.patches = [];
    this.pending = this.lastRejection = this.focusHint = this.spatial = null;
    this.simplifiedArguments = !!simplifiedArguments;
    this.install(new Assembler(registry));
  }
  fresh(char, origin, cause) { return {id: `s${++serial}`, char, origin, cause, createdAt: this.revision + 1}; }
  snapshot() { return clone({confirmed:this.confirmed,tokens:this.tokens, caret:this.caret, selectionEnd:this.selectionEnd, patches:this.patches, spatial:this.spatial}); }
  restore(s) {
    Object.assign(this, clone(s)); this.pending = this.lastRejection = this.focusHint = null;
    this.install(this.assemble(this.tokens).builder);
  }
  record(s) { this.history.push(s); if (this.history.length > 120) this.history.shift(); this.future = []; }
  log(entry) { this.journal.push(entry); if (this.journal.length > 160) this.journal.shift(); }
  valid(b) { return !b.tokens.length || b.complete(b.top.root) && !b.obligations().length; }
  install(b) {
    this.builder = b; this.tree = b.top.root; this.tokens = b.tokens; this.complete = this.valid(b);
    if (this.complete) { this.patches = []; this.confirmed = clone({tree:this.tree,tokens:this.tokens}); }
    this.revision++;
    this.caret = Math.min(this.caret, this.tokens.reduce((n,t)=>n+t.char.length,0));
    this.selectionEnd = Math.max(this.caret, Math.min(this.selectionEnd, this.tokens.reduce((n,t)=>n+t.char.length,0)));
    this.lastAddress = this.addressAt(this.caret);
  }
  assemble(tokens, incoming = new Set(), settle = false, strict = new Set()) {
    const sources = new Set(tokens.flatMap(t => [t.id, ...sourceSymbols(t).map(s => s.id)]));
    const retained = tokens.filter(t => {
      const group = t.autoGroup;
      return !group || sources.has(group.kind === 'unary' ? group.trigger : group.operator);
    });
    const live = new Set(retained.map(t => t.id));
    const input = retained.map(t => {
      const group = t.autoGroup;
      if (group?.side !== 'right' || live.has(t.pairedWith) || !live.has(group.id)) return t;
      return {...t, pairedWith:group.id, leftStart:null, leftGlyph:null};
    });
    let primary = this.replay(input, incoming, settle, strict);
    const refusion = this.unaryRefusionGroups(primary.builder);
    if (refusion.size) primary = this.replay(input.filter(t => !refusion.has(t.autoGroup?.id)),incoming,settle,strict);
    if ([...primary.results.values()].some(step => !step.admitted) || primary.builder.replayBudgetExhausted) return primary;
    const decorated = this.signedOperandGroups(primary.builder);
    if (!decorated.added.size) return primary;
    const reject = (token, reason, entry = null) => {
      if (incoming.size) primary.results.set(token.id,{token,admitted:false,reason,entry});
      return primary;
    };
    const first = decorated.tokens.find(t => decorated.added.has(t.id));
    if (decorated.tokens.flatMap(sourceSymbols).length > this.registry.limits.symbols)
      return reject(first,'Лимит числа символов');
    const replay = this.replay(decorated.tokens, new Set([...incoming, ...decorated.added]), settle, strict);
    const failed = [...replay.results.values()].find(step => !step.admitted);
    if (failed) return reject(failed.token,failed.reason,failed.entry);
    const violation = this.invariant(replay.builder);
    return violation ? reject(first,violation) : replay;
  }
  unaryRefusionGroups(builder) {
    const release = new Set();
    const rule = this.registry.integrations.find(r => r.id === 'unary.plus-minus');
    if (!rule) return release;
    for (const n of walk(builder.top.root)) {
      if (!signedPrefix(n) || n.parts[0].char !== rule.source[0]) continue;
      const child = n.parts[1], opening = child?.parts?.[0], group = opening?.autoGroup;
      const operand = child?.parts?.[1], trigger = operand?.parts?.[0];
      if (group?.kind === 'unary' && group.operator === n.parts[0].id && signedPrefix(operand) &&
          trigger.id === group.trigger && trigger.char === rule.source[1]) release.add(group.id);
    }
    return release;
  }
  signedOperandGroups(builder) {
    const openings = new Map(), closings = new Map(), added = new Set();
    const insert = (index, id, token) => {
      const at = index.get(id) || [];
      at.push(token);
      index.set(id, at);
      added.add(token.id);
    };
    const groupOperand = (operator,operand) => {
      if (!signedPrefix(operand) || !builder.complete(operand)) return;
      const members = [...characters(operand)], sign = operand.parts[0];
      const group = {kind:'unary', operator:operator.id, trigger:sign.id};
      const [left,right] = pairedFrame('(',')',[],(char,side) => ({
        id:`auto_${operator.id}_${sign.id}_${side}`, char, origin:'AUTO', cause:operator.id
      }),group);
      insert(openings,members[0].id,left); insert(closings,members.at(-1).id,right);
    };
    for (const n of walk(builder.top.root)) {
      if (signedPrefix(n)) groupOperand(n.parts[0],n.parts[1]);
      if (n.kind !== 'binod') continue;
      for (let i=1;i<n.parts.length-1;i++) {
        const operator = n.parts[i];
        if (operator?.role !== 'operator' || !['+', '-', '−', '*', '×', '·', '/', '÷', '^'].includes(operator.char)) continue;
        let operand = n.parts[i+1];
        while (productNode(operand)) operand = operand.parts[0];
        if (operator.char === '^' && !['-','−'].includes(operand?.parts?.[0]?.char)) continue;
        groupOperand(operator,operand);
      }
    }
    const tokens = added.size ? builder.tokens.flatMap(t => [...(openings.get(t.id) || []),t,...(closings.get(t.id) || []).reverse()]) : builder.tokens;
    return {tokens,added};
  }
  // One replay kernel. A rule can abandon a specific earlier offer, never a
  // token. Each extra pass adds at least one denial; the depth budget caps it.
  replay(tokens, incoming, settle, strict) {
    tokens = tokens.flatMap(sourceSymbols);
    const live = new Set(tokens.map(t => t.id));
    tokens = tokens.map(t => live.has(t.missingDomainOpen) ?
      {...t,pairedWith:t.missingDomainOpen,leftStart:null,leftGlyph:null} : t);
    // Only numeric arithmetic has no lookahead, alternative roles or pair reservations.
    const fusedSources = this.registry.integrations.filter(rule => rule.scale === 'symbol' && rule.projection !== 'source');
    const cacheable = this.cacheEnabled && tokens.length >= 16 && tokens.every((t, i) =>
      /^[0-9+*/^-]$/u.test(t.char) && !fusedSources.some(rule => rule.source[0] === t.char && rule.source[1] === tokens[i + 1]?.char));
    const keys = cacheable ? tokens.map(t => JSON.stringify([t.id,t.char,t.origin,t.cause,t.choice,t.choiceOwner,t.hint,t.owner,t.role,t.placement,t.address])) : [];
    if (cacheable) {
      const stamp = registryKey(this.registry);
      if (this.cacheStamp !== stamp) { this.prefixes = []; this.cacheStamp = stamp; }
    }
    const denied = new Set(), results = new Map(), revisions = [];
    const line = tokens.map(t=>t.char).join('');
    const reserved = new Map(tokens.filter(t => live.has(t.pairedWith)).map(t => [t.pairedWith, t.id]));
    const stops = new Map();
    for (const t of tokens) if (live.has(t.rightStop)) {
      const ids = stops.get(t.rightStop) || new Set();
      ids.add(t.id); stops.set(t.rightStop, ids);
    }
    const openWaits = new Set(tokens.filter(t => t.role === 'open' && !reserved.has(t.id)).map(t => t.id));
    const missingSides = new Map(tokens.filter(t => live.has(t.leftStart)).map(t => [t.id, { anchor: t.leftStart, glyph: t.leftGlyph }]));
    const leftTried = new Set(missingSides.keys());
    const failed = new Set();
    for (let pass = 0; ; pass++) {
      const b = new Assembler(this.registry,'root',denied);
      this.metrics.passes++;
      let offset = 0, startIndex = 0;
      if (cacheable && !pass) {
        const boundary = tokens.findIndex(t => incoming.has(t.id));
        const cp = this.prefixes.findLast(c => c.keys.length <= (boundary < 0 ? tokens.length : boundary) &&
          c.keys.every((key,i) => key === keys[i]));
        if (cp) { Object.assign(b, clone(cp.state)); startIndex = offset = cp.keys.length; this.metrics.reused += startIndex; }
      }
      results.clear();
      const starts = new Map();
      for (const t of tokens.slice().reverse()) {
        const side = missingSides.get(t.id);
        if (!side || failed.has(t.id)) continue;
        const start = starts.get(side.anchor) || [];
        start.push({ id: `left:${t.id}`, char: side.glyph, virtual: t.id });
        starts.set(side.anchor, start);
      }
      let retry = false;
      for (let index = startIndex; index < tokens.length; index++) {
        const token = tokens[index], nextToken = tokens[index + 1];
        offset += token.char.length;
        const options = { remaining: line.slice(offset), nextToken, nextIsNew: incoming.has(nextToken?.id), simplifiedArguments:this.simplifiedArguments, reserved, leftTried, strict, openWaits, stops: stops.get(token.id) };
        for (const start of starts.get(token.id) || []) {
          if (!b.event(start, 'REPLAY', null, options).admitted) {
            failed.add(start.virtual); retry = true; break;
          }
        }
        if (retry) break;
        const t = { ...token }, side = missingSides.get(t.id);
        if (!live.has(t.pairedWith)) delete t.pairedWith;
        if (side && !failed.has(t.id)) { t.leftStart = side.anchor; t.leftGlyph = side.glyph; }
        else { delete t.leftStart; delete t.leftGlyph; }
        const isNew = incoming.has(t.id);
        this.metrics.events++;
        const step = b.event(t, isNew ? t.origin : 'REPLAY', t.cause, options);
        if (cacheable && !pass && step.admitted && offset % 16 === 0 && !b.drafts.length) {
          const {top,stack,tokens:placed,trace,blocked,drafts,revisions} = b;
          this.prefixes.push({keys:keys.slice(0,offset),state:clone({top,stack,tokens:placed,trace,blocked,drafts,revisions})});
          if (this.prefixes.length > 12) this.prefixes.shift();
        }
        if (step.leftRequest) {
          const { id, anchor, glyph } = step.leftRequest;
          missingSides.set(id, { anchor, glyph }); leftTried.add(id); retry = true; break;
        }
        if (step.integrationPrefix && options.nextIsNew) {
          results.set(nextToken.id, { admitted: false, token: nextToken, reason: step.entry.reason, entry: step.entry });
          break;
        }
        if (isNew) results.set(t.id, step);
        if (step.consumed) {
          if (incoming.has(step.consumed)) results.set(step.consumed, step);
          index++; offset += nextToken.char.length;
        } else if (step.entry?.integration && incoming.has(nextToken?.id)) {
          results.set(nextToken.id, step);
        }
        if (!step.admitted && (isNew || step.entry?.integration && incoming.has(nextToken?.id))) break;
      }
      if (retry && pass >= this.registry.limits.depth) {
        b.replayBudgetExhausted = true; b.replayRevisions = revisions;
        return { builder:b, results, denied };
      }
      if (retry) continue;
      const settles = id=>settle===true || settle?.has?.(id);
      if (settles(b.tokens.at(-1)?.id)) b.finalizeTrailingCandidates(true);
      for (const n of walk(b.top.root)) {
        const rule = this.registry.blocks[n.kind].revise;
        if (rule) b[rule](n,settles([...characters(n)].at(-1)?.id));
      }
      const next = b.revisions.filter(x=>!denied.has(x.law+':'+x.id));
      if (!next.length || pass >= this.registry.limits.depth) {
        b.replayRevisions = revisions; b.replayBudgetExhausted = !!next.length;
        return {builder:b, results, denied};
      }
      for (const change of next) {
        const key = change.law+':'+change.id;
        if (!denied.has(key)) { denied.add(key); revisions.push(change); }
      }
    }
  }
  invariant(b) {
    if (b.replayBudgetExhausted) return 'Исчерпан бюджет реконструкции';
    const placed = [...characters(b.top.root)], missing = new Set(b.drafts.map(d=>d.token.id));
    const expected = b.tokens.filter(t=>!missing.has(t.id));
    const sourceIds = b.tokens.flatMap(sourceSymbols).map(t => t.id);
    if (new Set(sourceIds).size !== sourceIds.length ||
        new Set(b.tokens.map(t=>t.id)).size!==b.tokens.length ||
        placed.length!==expected.length || placed.some((t,i)=>t.id!==expected[i].id))
      return 'Нарушен порядок или единственность размещения символов';
    for (const n of walk(b.top.root)) {
      if (n.parts.some(p => isToken(p) && (p.owner !== n.id || !p.role)))
        return 'Символу не назначены корректный владелец и роль';
      const open = n.parts.find(t => t.role === 'open');
      const close = n.parts.find(t => t.role === 'close');
      if (close?.pairedWith && close.pairedWith !== open?.id) return 'Биграницы пары должны принадлежать одному блоку';
    }
    if (!this.boundaries.pairs(b,false)) return 'Несогласованный граф пар';
    return b.resourceFailure();
  }
  divisionProfile(p = this.projection()) { return new DivisionAddresses(p,this.tree); }
  divisionAddress(p = this.projection()) {
    const state = this.spatial, row = this.divisionProfile(p).read(state);
    if (!row) return null;
    const center = {role:'outside-division',start:row.fullLowerEnd,end:row.fullLowerEnd,at:row.fullLowerEnd,present:true};
    const slot = state.lane === 'center' ? center : row[state.lane];
    const partial = state.lane === 'upper' ? slot.outerStart > row.leftStart : state.lane === 'lower' && slot.outerEnd < row.fullLowerEnd;
    return {...slot,lane:state.lane,owner:row.owner,anchor:row.id,division:row.id,component:'division',
      available:['upper','center','lower'],roles:{upper:'numerator',center:'outside-division',lower:'denominator'},
      partial,canUnfold:!!(slot.bounded && state.unfold === slot.open)};
  }
  setDivision(row, lane, parent = null, unfold = null, closeAfter = null) {
    this.spatial = {division:row.id,lane,parent,unfold,closeAfter};
    this.caret = this.selectionEnd = lane === 'center' ? row.fullLowerEnd : row[lane].at;
    this.focusHint = null;
    this.lastAddress = this.addressAt(this.caret);
    this.log({type:'SPATIAL',lane,anchor:row.id,position:this.caret});
    return this.view();
  }
  moveDivision(direction, repeat) {
    const p = this.projection(), profile = this.divisionProfile(p), state = this.spatial;
    if (!profile.rows.length) return null;
    const row = profile.read(state);
    if (row) {
      const slot = row[state.lane];
      const nestedAfterSign = slot && profile.near(direction,this.caret,slot);
      if (nestedAfterSign && nestedAfterSign.row.id !== row.id && nestedAfterSign.row.operator.end === this.caret) {
        return this.activateDivision(p,nestedAfterSign,repeat,state);
      }
      if (state.lane === 'center') {
        if (repeat) return this.view();
        if (state.parent) {
          const parent = profile.read(state.parent);
          if (parent) return this.setDivision(parent,state.parent.lane,state.parent.parent,state.parent.unfold,state.parent.closeAfter);
          this.spatial = state.parent;
          return this.view();
        }
        return this.setDivision(row,direction === 'up' ? 'upper' : 'lower');
      }
      const outward = direction === (state.lane === 'upper' ? 'up' : 'down');
      if (!outward) {
        if (slot.bounded && slot.open === state.unfold) return this.unfoldDivision(p,row,slot);
        return this.setDivision(row,'center',state.parent);
      }
      const nested = profile.near(direction,slot.at,slot) || (direction === 'up' ? profile.near(direction,slot.start,slot) : null);
      if (nested && nested.row.id !== row.id) return this.activateDivision(p,nested,repeat,state);
      return this.view();
    }
    let near = profile.near(direction,this.caret);
    if (direction === 'down' && !near?.forced) {
      const spatial = this.spatialProfile(p);
      // When extending to a term within an exponent or argument, that term's
      // lower lane has priority over the surrounding component's lanes.
      const active = spatial.read(state) || spatial.near(this.caret,near?.endpoint);
      if (active?.lane === 'lower') {
        const slot = active.row.lanes.lower;
        if (!state && near && this.caret > slot.end)
          return this.setSpatialAddress(spatial,{key:active.row.key,lane:'lower',trail:[]},direction);
        // The base or index moved the caret into the component. Use its main
        // right edge to recover the intended end of the denominator.
        near = profile.near(direction,active.row.end) || near;
      } else if (active?.row.lanes.lower) {
        if (!state && near?.endpoint)
          return this.setSpatialAddress(spatial,{key:active.row.key,lane:'lower',trail:[]},direction);
        return null;
      } else if (state && !state.division) return null;
    } else if (state && !state.division && direction === 'up' && this.caret !== near?.row.operator.end) return null;
    if (!near) return null;
    const parent = state?.division ? null : state;
    return this.activateDivision(p,near,repeat && state?.lane !== 'lower',parent);
  }
  activateDivision(p,target,repeat,parent) {
    if (!repeat && target.lane === 'upper' && target.from !== target.row.upper.outerStart && target.from < target.row.operator.start)
      return this.expandNumerator(p,target.row,target.from,parent);
    if (!repeat && target.lane === 'lower' && target.endpoint && target.endpoint.end !== target.row.lower.outerEnd)
      return this.expandDenominator(p,target.row,target.endpoint.end,parent);
    return this.setDivision(target.row,target.lane,parent);
  }
  divisionMembers(p,start,end) {
    return p.entries.slice(this.tokenIndex(start,p.entries),this.tokenIndex(end,p.entries));
  }
  divisionFrame(row, role, content) {
    const group = {kind:role,operator:row.id};
    return pairedFrame('(',')',content,c => this.fresh(c,'AUTO',row.id),group);
  }
  replaceDivision(start,end,tokens,origin,row,caretAnchor,next) {
    return this.replace(start,end,tokens.map(t => t.char).join(''),origin,row.id,tokens,{caretAnchor,next});
  }
  expandNumerator(p,row,start,parent = null) {
    const end = row.operator.start, members = this.divisionMembers(p,start,end);
    if (!members.length || p.map.some(t => t.draft && t.start >= start && t.end <= end)) return this.view();
    const wrapped = this.divisionFrame(row,'numerator',members);
    const next = {division:row.id,lane:'upper',unfold:wrapped[0].id,parent};
    return this.replaceDivision(start,end,wrapped,'USER',row,members.at(-1).id,next);
  }
  expandDenominator(p,row,end,parent) {
    const start = row.operator.end, members = this.divisionMembers(p,start,end);
    if (!members.length || p.map.some(t => t.draft && t.start >= start && t.end <= end)) return this.view();
    const last = members.at(-1).id;
    const open = members.find(t => t.id === row.lower.open), close = members.find(t => t.id === row.lower.close);
    // Extending our own pair only moves its closing boundary. User-supplied
    // parentheses stay together inside the newly selected range.
    const reusable = open?.autoGroup?.kind === 'denominator' && close?.pairedWith === open.id;
    const closeAfter = reusable ? members[members.indexOf(close)-1]?.id : null;
    const wrapped = reusable ? [...members.filter(t => t.id !== close.id),close] : this.divisionFrame(row,'denominator',members);
    const next = {division:row.id,lane:'lower',parent,unfold:wrapped[0].id,closeAfter};
    return this.replaceDivision(start,end,wrapped,'USER',row,last,next);
  }
  unfoldDivision(p,row,slot) {
    const {parent,closeAfter} = this.spatial;
    let members = this.divisionMembers(p,slot.start,slot.end);
    if (closeAfter) {
      const previous = members.findIndex(t => t.id === closeAfter);
      if (previous < 0) return this.setDivision(row,'center',parent);
      const open = p.entries.find(t => t.id === slot.open), close = p.entries.find(t => t.id === slot.close);
      members = [open,...members.slice(0,previous+1),close,...members.slice(previous+1)];
    }
    const next = {division:row.id,lane:'center',parent:this.spatial.parent,unfold:null};
    const rightEdge = slot.role === 'numerator' ? p.map.findLast(t => t.end === row.fullLowerEnd)?.id : members.at(-1)?.id;
    return this.replaceDivision(slot.outerStart,slot.outerEnd,members,'USER',row,rightEdge || row.id,next);
  }
  editDivision(text,origin,start,end) {
    const p = this.projection(), state = this.spatial, profile = this.divisionProfile(p), row = profile.read(state);
    if (!row) { this.spatial = null; return this.replace(start,end,text,origin); }
    const letters = Array.from(text), R = this.registry;
    if (state.lane === 'center') {
      // A new main-line operand must not grow the denominator by adjacency.
      const first = letters[0];
      const separate = row.lower.present && (R.alphabets.digit(first) || R.alphabets.letter(first) || Object.hasOwn(R.groups,first));
      const tokens = letters.map(c => this.fresh(c,origin,row.id));
      if (separate) tokens.unshift(this.fresh('*','AUTO',row.id));
      return this.replace(start,end,tokens.map(t => t.char).join(''),origin,row.id,tokens,{caretAnchor:tokens.at(-1).id,leave:true});
    }
    const slot = row[state.lane];
    const authored = letters.map(c => ({...this.fresh(c,origin,row.id),spatialCause:{anchor:row.id,lane:state.lane,role:slot.role,explicitGroup:true}}));
    const atom = letters.every(R.alphabets.digit) || letters.length === 1 && R.alphabets.letter(letters[0]);
    const operand = profile.nodes.get(slot.node);
    const continuingNumber = operand?.kind === 'number' && letters.every(c => R.alphabets.digit(c) || R.decimal.includes(c));
    const staysAtomic = (!slot.present || start === slot.start && end === slot.end) && atom || continuingNumber;
    const opening = p.entries.find(t => t.id === slot.open);
    const afterUnary = opening?.autoGroup?.kind === 'unary' && slot.bounded && start === end && end === slot.end;
    let input = authored, next = state;
    const authoredFence = !slot.present && oneEnclosure(letters,R.groups);
    if (afterUnary || !staysAtomic && !authoredFence && !slot.bounded && !slot.open) {
      const members = afterUnary ? [...this.divisionMembers(p,slot.outerStart,slot.outerEnd),...authored]
        : [...this.divisionMembers(p,slot.start,start),...authored,...this.divisionMembers(p,end,slot.end)];
      input = this.divisionFrame(row,slot.role,members);
      next = {...state,unfold:input[0].id,closeAfter:null};
      start = slot.outerStart; end = slot.outerEnd;
    }
    return this.replaceDivision(start,end,input,origin,row,authored.at(-1).id,next);
  }


  spatialProfile(p = this.projection()) {
    return new SpatialAddresses({...p,tree:this.tree,caret:this.caret}, this.registry);
  }
  spatialAddress(p = this.projection()) {
    if (!this.spatial) return null;
    if (this.spatial.division) return this.divisionAddress(p);
    const active = this.spatialProfile(p).read(this.spatial);
    if (!active) return null;
    const {row, lane} = active, slot = row.lanes[lane];
    const nextDown = lane === 'lower' && this.divisionProfile(p).near('down',row.end) ? 'denominator' : null;
    return {...slot, lane, nextDown, owner:row.owner, anchor:row.anchor, component:row.symbol || row.kind,
      available:Object.keys(row.lanes), roles:Object.fromEntries(Object.entries(row.lanes).map(([name,value]) => [name,value.role])), level:row.depth};
  }
  moveSpatial(direction, repeat = false) {
    if (direction !== 'up' && direction !== 'down' || this.pending) return this.view();
    if (direction === 'down' && !this.spatial?.division) {
      const profile = this.spatialProfile(), active = profile.read(this.spatial) || profile.near(this.caret);
      if (active?.lane === 'upper' && active.row.symbol === 'log' && active.row.lanes.upper.present)
        return this.setSpatialAddress(profile, {key:active.row.key,lane:'lower',trail:[]}, direction);
    }
    const fraction = this.moveDivision(direction, repeat);
    if (fraction) return fraction;
    const profile = this.spatialProfile(), next = profile.move(this.spatial, direction);
    if (!next || next === this.spatial) return this.view();
    return this.setSpatialAddress(profile,next,direction);
  }
  setSpatialAddress(profile,next,direction) {
    const target = profile.read(next);
    if (!target) return this.view();
    this.spatial = next;
    this.caret = this.selectionEnd = target.row.lanes[target.lane].at;
    this.focusHint = null;
    this.lastAddress = this.addressAt(this.caret);
    this.log({type:'SPATIAL', direction, lane:target.lane, anchor:target.row.anchor, position:this.caret});
    return this.view();
  }
  inputSpatial(text, origin, start = this.caret, end = start) {
    if (this.spatial?.division) return this.editDivision(text,origin,start,end);
    const p = this.projection(), active = this.spatialProfile(p).read(this.spatial);
    if (!active) { this.spatial = null; return this.replace(start,end,text,origin); }
    const {row, lane} = active, slot = row.lanes[lane];
    const base = slot.role === 'base' && slot.present && [...walk(this.tree)].find(n => n.id === slot.node);
    if (base && (text === '(' || text === ';') && start === end && end === slot.end && this.builder.complete(base)) {
      const next = {...this.spatial, lane:'center'};
      if (!row.lanes.center.needsSeparator) return this.setSpatialAddress(this.spatialProfile(p),next,'argument');
      const separator = {...this.fresh(';',origin,row.anchor),
        spatialCause:{anchor:row.anchor, lane:'center', role:'argument'}};
      return this.replace(slot.end,slot.end,';',origin,row.anchor,[separator],{caretAnchor:separator.id,next});
    }
    if(slot.role==='argument' && row.symbol==='log' && text===')' && start===end && end===slot.end){
      const close=p.map.find(t=>t.owner===row.list&&t.role==='close');
      if(close){this.spatial=null;return this.focus(close.end);}
    }
    if (slot.role === 'content') {
      // An existing bare index is delimited on the first adjacent main-line
      // letter. This retains the user's index and the new central operand.
      const index = row.lanes.lower;
      if (start === end && index?.present && !index.bounded && index.end === start && this.registry.alphabets.index([...text][0]) && !row.lanes.upper.operator)
        return this.editSpatialTokens(p, row, lane, slot, text, origin, {wrapIndex:index,start,end});
      const upper = row.lanes.upper;
      const first = [...text][0];
      if (start === end && upper.present && !upper.bounded && upper.end === start &&
          (this.registry.alphabets.digit(first) || this.registry.decimal.includes(first)))
        return this.editSpatialTokens(p, row, lane, slot, text, origin, {wrapExponent:upper,start,end});
      return this.editSpatialTokens(p, row, lane, slot, text, origin, {start,end});
    }
    if (slot.role === 'argument' && !row.list && text === '(') {
      this.spatial = null;
      return this.replace(start,end,text,origin);
    }
    return this.editSpatialTokens(p, row, lane, slot, text, origin, {start,end});
  }
  editSpatialTokens(p, row, lane, slot, text, origin, {wrapIndex = null,wrapExponent = null,start=this.caret,end=start} = {}) {
    const cause = {anchor:row.anchor, lane, role:slot.role, explicitGroup:slot.role === 'argument' && text.startsWith('(')};
    const token = (char, source = 'AUTO', role = cause.role) => ({...this.fresh(char,source,row.anchor), spatialCause:{...cause,role}});
    const authored = Array.from(text, char => token(char,origin));
    const frame = (open, close, content, role = cause.role) => pairedFrame(open,close,content,c => token(c,'AUTO',role));
    const existing = (start,end) => p.entries.slice(this.tokenIndex(start,p.entries),this.tokenIndex(end,p.entries));
    let input = authored;
    if (wrapIndex) {
      start = wrapIndex.start;
      input = [...frame('[',']',existing(start,end),'indices'),...authored];
    } else if (wrapExponent) {
      start = wrapExponent.start;
      input = [...frame('(',')',existing(start,end),'exponent'),...authored];
    } else if (slot.role === 'indices' && !slot.node) {
      input = [token('_'),...frame('[',']',authored)];
    } else if (slot.role === 'exponent' && !slot.bounded) {
      const value = slot.node && [...walk(this.tree)].find(n => n.id === slot.node);
      const continuingNumber = value?.kind === 'number' && [...text].every(c => this.registry.alphabets.digit(c) || this.registry.decimal.includes(c));
      const replacesWhole = !slot.present || start === slot.start && end === slot.end;
      const firstAtom = replacesWhole && ([...text].every(this.registry.alphabets.digit) || [...text].length === 1 && this.registry.alphabets.letter(text));
      if (!firstAtom && !continuingNumber) {
        const left = slot.present ? slot.start : start, right = slot.present ? slot.end : end;
        input = frame('(',')',[...existing(left,start),...authored,...existing(end,right)]);
        start = left; end = right;
      }
      if (!slot.operator) input.unshift(token('^'));
    } else if (slot.argIndex != null && !row.list) {
      const separator = row.lanes.lower ? token(';') : null;
      const args = separator ? slot.argIndex === 0 ? [...authored, separator] : [separator, ...authored] : authored;
      input = frame('(',')',args,'arguments');
      if (separator) {
        separator.role = 'separator';
        separator.owner = `argument_list:${input[0].id}`;
      }
    } else if (slot.argIndex != null && slot.needsSeparator) input = [token(';'), ...authored];
    return this.replace(start,end,input.map(t => t.char).join(''),origin,row.anchor,input,{caretAnchor:authored.at(-1).id,leave:slot.role === 'content'});
  }

  proposalsAt(position = this.caret) {
    const b = this.assemble(this.tokens.slice(0,this.tokenIndex(position))).builder;
    return b.offers().map(({law,owner,ownerKind,proposer,role,accepts})=>({law,owner,ownerKind,proposer,role,accepts}));
  }
  dispatch(event) {
    const {type} = event;
    if (type === 'SPATIAL') return this.moveSpatial(event.direction, !!event.repeat);
    if (type === 'SET_SIMPLIFIED_ARGUMENTS') { this.simplifiedArguments = !!event.enabled; return this.view(); }
    if (type === 'FOCUS') {
      const slot = this.spatialAddress();
      if (!slot || ['content','outside-division'].includes(slot.role) || event.exit || event.hint || event.position < slot.start || event.position > slot.end)
        this.spatial = null;
      if (event.exit || event.position !== this.caret || event.hint) this.pending = null;
      return this.focus(event.position,event.hint,event.exit);
    }
    if (type === 'CANCEL_PENDING') { this.pending = this.lastRejection = null; return this.view(); }
    if (type === 'UNDO' || type === 'REDO') {
      if (this.pending && type === 'UNDO') this.pending = null;
      else {
        const [from,to] = type === 'UNDO' ? [this.history,this.future] : [this.future,this.history];
        if (from.length) { to.push(this.snapshot()); this.restore(from.pop()); }
      }
      return this.view();
    }
    if (type === 'CHOOSE') {
      const p = this.pending?.id === event.id ? this.pending : null;
      const d = this.builder.drafts.find(x=>x.token.id===event.id);
      const option = (p||d)?.choices?.find(c=>c.law===event.law && (!event.owner || event.owner===c.owner));
      if (!option) return this.view();
      const chosen = {...(p||d).token,choice:option.law,choiceOwner:option.owner};
      if (!p) {
        this.record(this.snapshot());
        this.install(this.assemble(this.tokens.map(t=>t.id===chosen.id?chosen:t)).builder);
        return this.view();
      }
      this.pending = null;
      const v = this.replace(p.start,p.end,p.text,p.origin,p.cause,p.incoming.map(t=>t.id===chosen.id?chosen:t));
      for (const q of p.queue) this.dispatch({type:'INSERT',...q});
      return p.queue.length ? this.view() : v;
    }
    if (!['REPLACE','INSERT','AUTO','DELETE'].includes(type)) throw Error(`Unknown EDIT event ${type}`);
    const origin = type==='AUTO'?'AUTO':event.origin||'USER';
    if (this.pending) {
      if (type==='DELETE') this.pending = null;
      else this.pending.queue.push({text:event.text||'',origin,cause:event.cause});
      return this.view();
    }
    const start = event.start ?? event.position ?? (type==='DELETE'?Math.max(0,this.caret-1):this.caret);
    const end = event.end ?? event.position ?? (type==='DELETE'?this.caret:this.selectionEnd);
    if (!this.spatial && start === end && event.text) {
      const startsBase = /^\d$/u.test(event.text) && this.projection().text.slice(0,start).endsWith('log');
      const opensArgument = event.text === '(' || event.text === ';';
      if (startsBase || opensArgument) {
        const profile = this.spatialProfile();
        const row = profile.rows.find(r => r.symbol === 'log' && (startsBase && r.nameEnd === start && !r.list ||
          opensArgument && r.list && r.lanes.lower.present && r.lanes.lower.end === start));
        if (row) this.spatial = {key:row.key,lane:'lower'};
      }
    }
    if (this.spatial && type !== 'DELETE' && event.text) {
      const slot = this.spatialAddress();
      if(slot && ['numerator','denominator','exponent'].includes(slot.role) && start===end && start===slot.end){
        const p=this.projection(), close=p.map.find(t=>t.id===slot.close);
        if((close && event.text===close.char)||/^[=<>≤≥≠]$/u.test(event.text)){
          const outer=slot.division?this.divisionProfile(p).read(this.spatial).fullLowerEnd:
            this.spatialProfile(p).read(this.spatial).row.end;
          this.spatial=null;
          if(close && event.text===close.char)return this.focus(outer);
          return this.replace(outer,outer,event.text,origin);
        }
      }
      if (slot && (['content','outside-division'].includes(slot.role) && start === end && start === this.caret || start >= slot.start && end <= slot.end))
        return this.inputSpatial(event.text, origin, start, end);
    }
    if (this.spatial && type === 'DELETE' && (start === this.caret || end === this.caret)) {
      const slot = this.spatialAddress();
      if (slot && !['content','outside-division'].includes(slot.role) && (!slot.present || start < slot.start || end > slot.end)) return this.view();
    }
    return this.replace(start,end,type==='DELETE'?'':event.text||'',origin,event.cause);
  }
  replace(start,end,text,origin='USER',cause=null,template=null,spatialEdit=null) {
    const before = this.snapshot(), old = this.projection(), src = old.entries;
    const from = this.tokenIndex(start,src), to = this.tokenIndex(end,src);
    const cut = src.slice(from,to), retained = new Set(template?.map(t => t.id));
    const priorCut = new Set(cut.map(t => t.id));
    const removed = cut.filter(t => !retained.has(t.id));
    if (!removed.length && !text) return this.view();
    this.pending = this.lastRejection = null;
    const input = Array.from(text);
    const ids = new Set(), incoming = [];
    if ((template?.flatMap(sourceSymbols).length ?? input.length) + src.flatMap(sourceSymbols).length - cut.flatMap(sourceSymbols).length > this.registry.limits.symbols) {
      this.lastRejection = {char:input[0]||'',reason:'Лимит числа символов'};
      return this.view();
    }
    for (const [i,c] of input.entries()) {
      const token = template?.[i] || this.fresh(c,origin,cause);
      if (this.focusHint && i===0) token.hint = this.focusHint;
      incoming.push(token); if (!priorCut.has(token.id)) ids.add(token.id);
    }
    this.focusHint = null;
    const removedDomainFences = new Map(removed.filter(t=>t.role==='open'&&t.enclosureFamily==='domain').map(t=>[t.id,t]));
    const compose = list => [...src.slice(0,from), ...list, ...src.slice(to)].map(t => {
      const lost = removedDomainFences.get(t.pairedWith);
      if (lost && !list.some(t=>Object.hasOwn(this.registry.membership.ranges,t.char))) {
        return {...t,pairedWith:null,leftStart:list[0]?.id || src[to]?.id || t.id,leftGlyph:lost.char,missingDomainOpen:lost.id};
      }
      if (!t.leftStart && !t.rightStop) return t;
      const left = old.map.find(m => m.id === t.leftStart);
      const stop = old.map.find(m => m.id === t.rightStop);
      const leftStart = left && start <= left.start && end > left.start
        ? list[0]?.id || old.map.find(m => m.start >= end && m.start <= old.map.find(x => x.id === t.id).start)?.id
        : t.leftStart;
      const rightStop = stop && start <= stop.start && end > stop.start
        ? list[0]?.id || old.map.find(m => m.start >= end)?.id : t.rightStop;
      return { ...t, leftStart, rightStop };
    });
    let {builder,results} = this.assemble(compose(incoming),ids);
    const closingWaits = this.draftZones(old).filter(z => z.direction === 'left' && start >= z.maximum.start && end <= z.range.end);
    for (const zone of closingWaits) {
      const closing = src.find(t => t.id === zone.causes[0]);
      const opening = incoming.find(t => closing.enclosureFamily === 'domain' ?
        this.boundaries.boundaryMatch('domain','close',closing.char,t.char) :
        (this.registry.groups[t.char] ?? (t.char === closing.leftGlyph ? t.char : null)) === closing.char);
      if (!opening || removed.includes(closing)) continue;
      const trial = this.assemble(compose(incoming).map(t => t.id === closing.id
        ? { ...t, pairedWith: opening.id, leftStart: null, leftGlyph: null } : t), ids, false, new Set([closing.id]));
      if (trial.builder.tokens.find(t => t.id === closing.id)?.pairedWith === opening.id &&
          this.preservesReplay(builder, trial.builder, new Set([closing.id])) && !this.invariant(trial.builder)) {
        ({builder,results} = trial);
        break;
      }
    }
    const rejected = [...results.values()].find(x=>!x.admitted);
    if (rejected) {
      if (rejected.choices?.length) {
        // Keep the command atomic until an address is selected.
        this.pending = {id:rejected.token.id,token:rejected.token,start,end,text,origin,cause,choices:rejected.choices,reason:rejected.reason,queue:[],
          incoming};
      } else this.lastRejection = {char:rejected.token.char,reason:rejected.reason,entry:rejected.entry};
      this.log({type:'EDIT',...rejected.entry});
      return this.view();
    }
    const limit = builder.trace.find(e=>e.outcome==='REJECT_LIMIT' || e.outcome==='REJECT_CONSTRAINT' && /лимит/iu.test(e.reason||''));
    if (limit) {
      this.lastRejection = {char:limit.event.char,reason:limit.reason,entry:limit}; return this.view();
    }
    const boundaryInsertion = !removed.length && incoming.length && incoming.every(t =>
      ['open', 'close'].includes(builder.tokens.find(b => b.id === t.id)?.role));
    const insidePair = old.entries.some(t => t.pairedWith &&
      old.map.find(m => m.id === t.pairedWith).end <= start &&
      start <= old.map.find(m => m.id === t.id).start);
    if (boundaryInsertion && insidePair && !this.preservesReplay(this.builder, builder, new Set())) {
      this.lastRejection = { char: input.at(-1), reason: 'Биграница нарушает действующий контекст' };
      return this.view();
    }
    if (incoming.length>1 && this.registry.alphabets.letter(incoming.at(-1).char)) builder.finalizeTrailingCandidates();
    const violation = builder.replayBudgetExhausted ? 'Исчерпан бюджет пересмотра предложений' : this.invariant(builder);
    if (violation) { this.lastRejection = {char:input.at(-1)||'',reason:violation}; return this.view(); }
    const joint = this.jointBoundaryReplay(builder, [start]);
    if (joint?.builder) builder = joint.builder;
    if (joint?.deferred) this.log({type:'RECONSTRUCT', outcome:'WAIT_ADDRESS', reason:joint.deferred});
    const last = spatialEdit ? incoming.find(t => t.id === spatialEdit.caretAnchor) : incoming.at(-1);
    if (last && results.get(last.id)) this.log({type:'EDIT',...results.get(last.id).entry});
    const oldAddressed = new Set(old.map.filter(m=>!m.draft).map(m=>m.id));
    const patch = {
      added:[...ids, ...builder.tokens.filter(t => t.origin === 'AUTO' && !old.map.some(m => m.id === t.id) && !ids.has(t.id)).map(t => t.id)], removed:clone(removed),
      left:src[from-1]?.id, right:src[to]?.id, at:from,
      disrupted:builder.drafts.filter(d=>oldAddressed.has(d.token.id)).map(d=>d.token.id)
    };
    if (origin!=='AUTO') this.record(spatialEdit ? before : {...before,caret:start,selectionEnd:end});
    this.patches.push(patch);
    const accepted = this.projection(builder).map;
    const anchor = spatialEdit?.caretAnchor || last?.id || patch.left;
    const token = anchor && builder.tokens.find(candidate => hasSource(candidate, anchor));
    this.caret = accepted.find(entry => entry.id === token?.id)?.end ?? Math.min(start, accepted.at(-1)?.end ?? 0);
    if (last) for (const t of accepted.filter(t => t.start >= this.caret)) {
      if (t.start !== this.caret || t.autoGroup?.kind !== 'unary' || t.autoGroup.side !== 'right') break;
      this.caret = t.end;
    }
    this.selectionEnd = this.caret;
    this.install(builder);
    if (joint?.builder) this.log({type:'RECONSTRUCT', outcome:'JOINT_PAIRS', bindings:joint.bindings});
    if (spatialEdit?.next) this.spatial = spatialEdit.next;
    if (spatialEdit?.leave || this.spatial && !this.spatialAddress()) this.spatial = null;
    return this.view();
  }
  // Present scope is projected from the nearest waiting block. It is not
  // the inverse patch and does not confer authority over its descendants.
  draftZones(p, builder = this.builder, obligations = builder.obligations()) {
    const nodes = new Map([...walk(builder.top.root)].map(n => [n.id, n]));
    const symbols = new Map(p.map.map(t => [t.id, t]));
    const profile = obligations.map(o => {
      const fallback = symbols.get(o.causes[0]);
      const own = p.ranges.get(o.owner);
      const slot = o.side === 'left' ? fallback?.start : fallback?.end;
      const range = o.vacancy && slot !== undefined ? { start: slot === p.text.length ? fallback.start : slot, end: slot } : own?.ids.length ? { start: own.start, end: own.end }
        : fallback ? { start: fallback.start, end: fallback.end } : null;
      const ancestors = fallback?.ancestors.slice(0, -1) || [];
      if (!range || !o.direction) return { ...o, range, depth: ancestors.length };
      const maximum = { start: 0, end: p.text.length };
      let fence = null, quantitySlotEnd = null;
      for (const id of ancestors.slice().reverse()) {
        const node = nodes.get(id);
        if (quantitySlotEnd === null && node.kind === 'compound_unit') quantitySlotEnd = p.ranges.get(id)?.end ?? null;
        if (quantitySlotEnd === null && node.kind === 'quantity') {
          const slot = children(node).find(child => p.ranges.get(child.id)?.ids.includes(fallback.id));
          quantitySlotEnd = p.ranges.get(slot?.id)?.end ?? null;
        }
        const open = node.parts.find(t => t.role === 'open');
        const close = node.parts.find(t => t.role === 'close' && open && t.pairedWith === open.id);
        const left = symbols.get(open?.id), right = symbols.get(close?.id);
        if (!fence && left && right) fence = { open: left, close: right, owner: node.id };
        for (const part of node.parts) {
          if (!['open', 'close', 'separator', 'comparison', 'logical', 'decimal'].includes(part.role)) continue;
          const slot = symbols.get(part.id);
          if (!slot) continue;
          if (slot.end <= range.start) maximum.start = Math.max(maximum.start, slot.end);
          if (slot.start >= range.end) maximum.end = Math.min(maximum.end, slot.start);
        }
      }
      const stop = symbols.get(p.entries.find(t => t.id === fallback.id)?.rightStop);
      if (stop) maximum.end = Math.min(maximum.end, stop.start);
      if (quantitySlotEnd !== null) maximum.end = Math.min(maximum.end, quantitySlotEnd);
      if (fence && (o.direction === 'right' ? fence.close.start > maximum.end : fence.open.end < maximum.start)) fence = null;
      const waiting = o.direction === 'right'
        ? { start: fallback.start, end: maximum.end }
        : { start: maximum.start, end: fallback.end };
      return { ...o, range: waiting, content: range, maximum, fence, quantitySlotEnd, depth: ancestors.length };
    });
    return profile.filter(z => z.range).sort((a,b) => b.depth - a.depth ||
      (a.range.end - a.range.start) - (b.range.end - b.range.start));
  }
  preservesReplay(before, after, changed) {
    const afterById = new Map(after.tokens.map(t => [t.id, t]));
    const alreadyDraft = new Set(before.drafts.map(d => d.token.id));
    if (before.tokens.some(t => {
      const result = afterById.get(t.id);
      return !result || result.char !== t.char || !changed.has(t.id) && t.pairedWith && result.pairedWith !== t.pairedWith;
    })) return false;
    return after.drafts.every(d => alreadyDraft.has(d.token.id));
  }
  boundaryOffers(zone, projection, builder) {
    const symbol = projection.map.find(t => t.id === zone.causes[0]);
    const scope = builder === this.builder ? this : { builder, tokens: builder.tokens, tree: builder.top.root };
    const context = this.boundaries.partnershipContext(scope, symbol.start, { root: symbol.id });
    return this.boundaries.draftPartners(symbol.char, context).filter(o => o.side === symbol.role);
  }
  compatiblePair(open, close) {
    const [opening, closing] = this.registry.blocks.unod.circumfix;
    return (this.registry.groups[open.char] ?? (open.char === opening ? closing : null)) === close.char;
  }
  replayPairs(source, bindings, tokens = source.tokens) {
    const closingIds = [...bindings].filter(([, opening]) => opening).map(([closing]) => closing);
    const tape = tokens.map(t => {
      if (!bindings.has(t.id)) return t;
      const pairedWith = bindings.get(t.id);
      return pairedWith ? { ...t, pairedWith, leftStart: null, leftGlyph: null } : { ...t, pairedWith };
    });
    const { builder } = this.assemble(tape, new Set(), false, new Set(closingIds));
    if (this.invariant(builder) || builder.tokens.length !== source.tokens.length ||
        !this.preservesReplay(source, builder, new Set(bindings.keys()))) return null;
    const map = new Map(builder.tokens.map(t => [t.id, t]));
    const owners = new Map([...walk(builder.top.root)].map(n => [n.id, n]));
    for (const [closing, opening] of bindings) {
      const t = map.get(closing);
      if ((t.pairedWith || null) !== opening || t.role !== 'close' ||
          opening && !builder.complete(owners.get(t.owner))) return null;
    }
    return builder;
  }
  jointBoundaryReplay(source, positions, projection = null) {
    const obligations = source.obligations();
    if (!obligations.some(o => o.direction === 'left') || !obligations.some(o => o.direction === 'right')) return null;
    projection ??= this.projection(source);
    const zones = this.draftZones(projection, source, obligations);
    const left = [], right = [], proposals = [];
    const symbols = new Map(projection.map.map(t => [t.id, t]));
    for (const zone of zones) {
      if (!zone.direction || !positions.some(at => at >= zone.maximum.start && at <= zone.maximum.end)) continue;
      (zone.direction === 'left' ? left : right).push(zone);
    }
    const limit = this.registry.limits.interpretations;
    const reaches = (zone, fence) => zone.fence?.owner === fence.owner ||
      fence.open.ancestors.includes(zone.owner) && fence.close.ancestors.includes(zone.owner) &&
      zone.maximum.start <= fence.open.start && fence.close.end <= zone.maximum.end;
    for (const close of left) for (const open of right) {
      const a = symbols.get(close.causes[0]), b = symbols.get(open.causes[0]);
      if (a.end < open.maximum.start || b.start > close.maximum.end) continue;
      const fences = [close.fence];
      if (open.fence?.owner !== close.fence?.owner) fences.push(open.fence);
      for (const fence of fences) {
        if (!fence || !reaches(close, fence) || !reaches(open, fence)) continue;
        const { open: first, close: last } = fence;
        // Swap partners only if the resulting intervals are disjoint or nested.
        if (first.end > a.start || b.end > last.start ||
            !this.compatiblePair(first, a) || !this.compatiblePair(b, last)) continue;
        const [laterOpen, earlierClose, laterClose] = first.start < b.start ? [b, a, last] : [first, last, a];
        if (laterOpen.start < earlierClose.end && earlierClose.end < laterClose.end) continue;
        proposals.push({ close, open, fence, a, b, gap: Math.abs(b.start - a.start), depth: Math.min(close.depth, open.depth) });
        if (proposals.length > limit) return { deferred: 'Бюджет совместных перестроений' };
      }
    }
    proposals.sort((a,b) => a.gap - b.gap || b.depth - a.depth);
    const originalOwners = new Map([...walk(source.top.root)].map(n => [n.id, n]));
    const pending = new Map(zones.filter(z => z.direction).map(z => [z.causes[0], z.direction]));
    const scopeOffers = new Map();
    let winner = null;
    for (const proposal of proposals) {
      const { close, open, fence, a, b, gap, depth } = proposal;
      if (winner && (winner.gap !== gap || winner.depth !== depth)) break;
      for (const zone of [close, open]) if (!scopeOffers.has(zone)) {
        const offers = this.boundaryOffers(zone, projection, source);
        if (offers.length > limit) return { deferred: 'Бюджет потенциальных адресов' };
        scopeOffers.set(zone, offers);
      }
      if ([close, open].some(zone => !scopeOffers.get(zone).some(o => o.scope === zone.owner || o.scope === fence.owner))) continue;
      const bindings = new Map([[a.id, fence.open.id], [fence.close.id, b.id]]);
      const builder = this.replayPairs(source, bindings);
      if (!builder) continue;
      const retained = new Map(builder.obligations().filter(o => o.direction).map(o => [o.causes[0], o.direction]));
      if (retained.size !== pending.size - 2 || retained.has(a.id) || retained.has(b.id) ||
          [...pending].some(([id, direction]) => id !== a.id && id !== b.id && retained.get(id) !== direction)) continue;
      // Keep specialized hosts and existing slot boundaries in their own domains.
      const byId = new Map(builder.tokens.map(t => [t.id,t]));
      const kind = [...walk(builder.top.root)].find(n => n.id === byId.get(a.id).owner)?.kind;
      if (kind !== originalOwners.get(fence.owner)?.kind ||
          source.tokens.some(t => ['separator','comparison','logical','decimal'].includes(t.role) &&
            byId.get(t.id)?.role !== t.role)) continue;
      if (winner) return { deferred: 'Равноправные совместные перестроения' };
      winner = { builder, bindings: [...bindings], gap, depth };
    }
    return winner;
  }
  transferBoundary(zone) {
    const { direction, fence, causes } = zone;
    const projection = this.projection();
    const options = this.boundaryOffers(zone, projection, this.builder);
    if (options.length > this.registry.limits.interpretations) {
      this.addressOverflow = true;
      this.log({type:'WAIT_ADDRESS',reason:'Бюджет потенциальных адресов',count:options.length});
      return false;
    }
    if (!options.some(o => o.scope === zone.owner || o.scope === fence.owner)) return false;
    const rightward = direction === 'right';
    const opening = rightward ? causes[0] : fence.open.id;
    const closing = rightward ? fence.close.id : causes[0];
    const released = rightward ? fence.open.id : fence.close.id;
    const byId = new Map(this.tokens.map(t => [t.id, t]));
    const open = byId.get(opening), close = byId.get(closing), free = byId.get(released);
    if (!this.compatiblePair(open, close)) return false;
    const prefix = fence.open.ancestors.slice(0, -1).reverse().map(id => projection.ranges.get(id))
      .find(range => range.start < fence.open.start && range.end === fence.close.end);
    const stop = rightward && zone.quantitySlotEnd !== null && projection.map.find(t => t.start >= zone.quantitySlotEnd);
    const start = prefix?.ids[0] || fence.open.id;
    const displaced = rightward ? new Set() : new Set(this.draftZones(projection)
      .filter(z => z.direction === 'left' && z.fence?.owner === fence.owner)
      .flatMap(z => z.causes));
    const tokens = this.tokens.map(t => {
      if (t.id === released && stop) return { ...t, rightStop: stop.id };
      if (t.id === released && !rightward) return {
        ...t, leftStart: start, leftGlyph: open.char
      };
      return displaced.has(t.id) ? { ...t, leftStart: start } : t;
    });
    const bindings = new Map([[closing, opening]]);
    if (!rightward) bindings.set(released, null);
    const builder = this.replayPairs(this.builder, bindings, tokens);
    if (!builder) return false;
    if (stop && builder.replayRevisions.some(r => r.law === 'unit.continuation' &&
        !this.builder.replayRevisions?.some(x => x.law === r.law && x.id === r.id))) return false;
    const newWait = builder.obligations().find(o => o.direction === direction && o.causes[0] === free.id);
    if (!newWait) return false;
    const cause = this.patches.findLast(p => p.waitingFor === causes[0] || p.added.includes(causes[0]));
    if (cause) {
      cause.waitingFor = released;
      cause.originalBoundary ||= causes[0];
      cause.priorBindings ||= {};
      for (const t of this.tokens) if ([closing,released,...displaced].includes(t.id) && !(t.id in cause.priorBindings))
        cause.priorBindings[t.id] = {pairedWith:t.pairedWith,leftStart:t.leftStart,leftGlyph:t.leftGlyph,rightStop:t.rightStop};
    }
    this.install(builder);
    this.log({ type: 'RESOLVE_FOCUS', outcome: 'TRANSFER_PAIR', direction, opening, closing, released });
    return true;
  }
  transferAlong(from, to) {
    if (from === to) return false;
    const rightward = to > from, direction = rightward ? 'right' : 'left';
    let cursor = from, transferred = false;
    for (let pass = 0; pass < this.registry.limits.depth; pass++) {
      const zones = this.draftZones(this.projection()).filter(z => {
        if (z.direction !== direction || !z.fence || cursor < z.maximum.start || cursor > z.maximum.end) return false;
        return rightward ? to >= z.fence.close.end : to <= z.fence.open.start;
      });
      const edge = z => rightward ? z.fence.close.end : -z.fence.open.start;
      zones.sort((a,b) => edge(a) - edge(b) || (rightward ? b.content.start - a.content.start : a.content.end - b.content.end));
      const nearest = zones.find(z => !this.addressOverflow && this.transferBoundary(z));
      if (!nearest) break;
      cursor = Math.abs(edge(nearest));
      transferred = true;
    }
    return transferred;
  }
  patchPoint(p, projection) {
    return projection.map.find(t=>t.id===p.right)?.start ??
      projection.map.find(t=>t.id===p.left)?.end ?? projection.map[p.at]?.start ?? projection.text.length;
  }
  causeMembers(z) {
    return z.causes.flatMap(id => {
      const token = this.tokens.find(candidate => candidate.id === id);
      return token ? sourceSymbols(token).map(part => part.id) : [id];
    });
  }
  fits(p,z,q) {
    const related = new Set([...p.added,...p.disrupted,...p.removed.flatMap(sourceSymbols).map(t=>t.id)]);
    if (this.causeMembers(z).some(id=>related.has(id)) || p.disrupted.some(id=>z.ids.includes(id))) return true;
    if (!p.removed.length || ['unplaced','ambiguity'].includes(z.kind)) return false;
    const pos = this.patchPoint(p,q);
    return pos>=z.range.start && pos<=z.range.end;
  }
  inverse(p, subset = null) {
    const drop = new Set(subset || p.added);
    if (subset?.length) for (const token of this.tokens) {
      if (token.autoGroup?.kind === 'denominator' && p.added.includes(token.id)) drop.add(token.id);
    }
    const ts = this.tokens.flatMap(t => t.integration && sourceSymbols(t).some(part => drop.has(part.id))
      ? sourceSymbols(t).filter(part => !drop.has(part.id)) : drop.has(t.id) ? [] : [t]);
    if (!subset && p.removed.length) {
      const r = ts.findIndex(t=>t.id===p.right), l = ts.findIndex(t=>t.id===p.left);
      if (r < 0 && l < 0 && ts.length && (p.left || p.right)) return null;
      const i = r>=0?r:l>=0?l+1:Math.min(p.at,ts.length);
      const present = new Set(ts.flatMap(sourceSymbols).map(t => t.id));
      const restored = p.removed.flatMap(t => {
        const members = sourceSymbols(t);
        const missing = members.filter(part => !present.has(part.id));
        return missing.length === members.length ? [t] : missing;
      });
      ts.splice(i, 0, ...restored);
    }
    return p.priorBindings ? ts.map(t=>({...t,...p.priorBindings[t.id]})) : ts;
  }
  resolve(exited,position,exit) {
    // First replay with the registry's final-context rules and auto offers.
    const settling = exit || new Set(exited.flatMap(z=>z.ids));
    const final = this.assemble(this.tokens,new Set(),settling).builder;
    if (!this.invariant(final)) this.install(final);
    this.autoClose(exit,position);
    for (let round=0; round<this.registry.limits.depth && !this.complete; round++) {
      const q = this.projection(), current = this.draftZones(q);
      const match = z=>exit || exited.some(e=>z.vacancy && e.vacancy
        ? e.vacancy===z.vacancy
        : e.owner===z.owner || e.causes.some(id=>z.causes.includes(id)));
      const candidates = current.filter(match);
      let corrected = false;
      for (const z of candidates) {
        const causes = this.causeMembers(z);
        // A newly entered list suffix is one provisional unit. Inverse edits
        // to an established relation still use the original deletion patch.
        const insertions = z.kind === 'membership' && this.patches.filter(p=>!p.removed.length && !p.disrupted.length);
        const atomic = insertions && causes.length && causes.every(id=>insertions.some(p=>p.added.includes(id)));
        const patch = (atomic ? {added:causes,removed:[],disrupted:[]} : null) ||
          this.patches.findLast(p=>causes.includes(p.waitingFor) || p.added.some(id=>causes.includes(id))) ||
          (z.vacancy && this.patches.findLast(p=>p.removed.length && z.causes.includes(z.side==='right' ? p.left : p.right))) ||
          this.patches.findLast(p=>this.fits(p,z,q));
        if (!patch) continue;
        const subset = patch.removed.length || patch.disrupted.length ? null : patch.added.filter(id=>causes.includes(id) || id===patch.originalBoundary && z.causes.includes(patch.waitingFor));
        if (subset && !subset.length) continue;
        const restored = this.inverse(patch,subset);
        if (!restored) { this.log({type:'RESOLVE_FOCUS',outcome:'WAIT_ANCHOR',owner:z.owner}); continue; }
        const b = this.assemble(restored,new Set(),settling).builder;
        if (this.invariant(b)) continue;
        if (subset) {
          for (const target of atomic ? insertions : [patch]) {
            target.added = target.added.filter(id => !subset.includes(id) && b.tokens.some(t => hasSource(t,id)));
            if (!target.added.length) this.patches = this.patches.filter(p=>p!==target);
          }
        } else this.patches = this.patches.filter(p=>p!==patch);
        this.install(b);
        this.log({type:'RESOLVE_FOCUS',outcome:'INVERSE_PATCH',owner:z.owner,removed:subset||patch.added,restored:subset?[]:patch.removed.map(t=>t.id)});
        corrected = true; break;
      }
      if (!corrected) break;
    }
  }
  focus(position=this.caret,hint=null,exit=false) {
    const q=this.projection(), oldCaret=this.caret;
    const right=q.map.find(t=>t.start>=position)?.id;
    const left=q.map.findLast(t=>t.end<=position)?.id;
    const inScope = (z, at) => {
      const scope = z.fence ? z.maximum : z.range;
      return at >= scope.start && at <= scope.end;
    };
    this.addressOverflow = false;
    const joint = this.jointBoundaryReplay(this.builder, [oldCaret, position], q);
    if (joint?.builder) {
      this.install(joint.builder);
      this.log({type:'RESOLVE_FOCUS', outcome:'JOINT_PAIRS', bindings:joint.bindings});
    } else if (joint?.deferred) {
      this.log({type:'RESOLVE_FOCUS', outcome:'WAIT_ADDRESS', reason:joint.deferred});
    } else {
      const exited = this.draftZones(q).filter(z => exit || inScope(z, oldCaret) && !inScope(z, position));
      const transferred = !exit && this.transferAlong(oldCaret, position);
      if (!this.addressOverflow && !transferred && (exit || exited.length)) this.resolve(exited, position, exit);
    }
    const live=this.projection(), r=live.map.find(t=>t.id===right),l=live.map.find(t=>t.id===left);
    this.caret=this.selectionEnd=r?.start ?? l?.end ?? Math.min(position,live.text.length);
    this.focusHint=hint; this.lastAddress=this.addressAt(this.caret,hint); return this.view();
  }
  view() {
    const p=this.projection(), zones=this.draftZones(p);
    const causes=new Set(zones.flatMap(z=>z.causes));
    const states={symbols:p.map.map(m=>({id:m.id,state:m.draft||causes.has(m.id)?'draft':'chill',owner:m.owner,role:m.role})),
      blocks:[...walk(this.tree)].map(n=>({id:n.id,kind:n.kind,state:this.builder.complete(n)?'chill':'draft'})),zones};
    const powerRedistributions = Array.from(walk(this.tree), redistributeQuantityPower).filter(Boolean);
    return {...p,states,powerRedistributions,spatial:this.spatialAddress(p),simplifiedArguments:this.simplifiedArguments,addressOverflow:!!this.addressOverflow,metrics:{...this.metrics},potentialAddresses:zones.filter(z=>z.direction).flatMap(z=>{const id=z.causes[0], t=p.map.find(m=>m.id===id); return this.boundaries.draftPartners(t.char,this.boundaries.partnershipContext(this,t.start,{root:id})).filter(o=>o.side===t.role).map(o=>({id,scope:o.scope,level:o.level,law:o.law,requires:o.requires}));}),confirmed:this.confirmed,tree:this.tree,complete:this.complete,drafts:this.builder.drafts,obligations:zones,
      rollback:this.patches.findLast(p=>p.removed.length||p.disrupted.length)||null,pending:this.pending,rejection:this.lastRejection,
      caret:this.caret,selectionEnd:this.selectionEnd,address:this.lastAddress,revision:this.revision,
      replay:{revisions:this.builder.replayRevisions||[],cap:this.builder.replayBudgetExhausted||false}};
  }
  tokenIndex(position, entries = this.projection().entries) {
    let offset = 0, i = 0; for (const t of entries) { if (offset >= position) break; offset += t.char.length; i++; } return i;
  }
  addressAt(position, hint = null) {
    return this.boundaries.structuralAddress(this,position,hint);
  }
  projection(builder = this.builder) {
    const { tokens, top: { root } } = builder;
    const accepted = [...characters(root)], ancestry = new Map(), ranges = new Map();
    const visit = (n, parents = []) => {
      if (!isNode(n)) return;
      const ids = [];
      for (const p of n.parts) {
        if (isToken(p)) { ids.push(p.id); ancestry.set(p.id, [...parents, n.id]); }
        else if (isNode(p)) { visit(p, [...parents, n.id]); ids.push(...(ranges.get(p.id)?.ids || [])); }
      }
      ranges.set(n.id, { ids });
    }; visit(root);
    const inputOrder = new Map(tokens.map((t, i) => [t.id, i]));
    const acceptedSet = new Set(accepted.map(t => t.id));
    // Projection comes from the tree; only addressed draft fragments are overlaid.
    const entries = [...accepted];
    for (const t of tokens) if (!acceptedSet.has(t.id)) {
      const idx = entries.findIndex(x => inputOrder.get(x.id) > inputOrder.get(t.id)); entries.splice(idx < 0 ? entries.length : idx, 0, t);
    }
    let offset = 0;
    const map = entries.map(t => { const start = offset; offset += t.char.length; const ancestors = ancestry.get(t.id) || [];
      return { id: t.id, char: t.char, start, end: offset, owner: t.owner || t.address?.owner || root.id, role: t.role || 'draft', pairedWith: t.pairedWith, level: ancestors.length, ancestors, origin: t.origin, cause: t.cause, autoGroup:t.autoGroup, draft: !acceptedSet.has(t.id) }; });
    for (const range of ranges.values()) {
      const members = map.filter(t => range.ids.includes(t.id));
      range.ids = members.map(t => t.id); range.start = members[0]?.start ?? 0; range.end = members.at(-1)?.end ?? range.start;
    }
    return { text: entries.map(t => t.char).join(''), entries, map, ranges, acceptedOrder: accepted.map(t => t.id) };
  }
  autoClose(exitAll = true, position = null) {
    // The external pilot selects a token/address; it cannot mutate a node.
    let rounds = 0;
    while (++rounds < this.registry.limits.depth) {
      const f = this.builder.frame;
      if (f.frameKind === 'arguments' && f.node.meta.implicit && !f.expecting && this.builder.complete(f.root)) {
        this.builder.finishImplicit(f);
        continue;
      }
      let glyph = null, anchor = null;
      if (f.frameKind === 'period' && this.registry.auto.period && digits(f.node).length) { glyph = ')'; anchor = f.node; }
      if (f.frameKind === 'arguments' && this.registry.auto.arguments && !f.expecting && this.builder.complete(f.root) && (children(f.node).length >= (f.node.meta.minArity ?? f.node.meta.arity ?? 1) && children(f.node).length <= (f.node.meta.maxArity ?? f.node.meta.arity ?? 5) && (f.node.meta.arity == null || children(f.node).length === f.node.meta.arity))) { glyph = ')'; anchor = f.node; }
      if (!glyph || this.builder.drafts.some(d => d.choices?.length)) break;
      const range = this.projection().ranges.get(anchor.id);
      if (!exitAll && range && position >= range.start && position <= range.end) break;
      const at = range?.end ?? this.projection().text.length;
      const beforeCount = this.tokens.length;
      this.replace(at, at, glyph, 'AUTO', [...characters(anchor)][0]?.id);
      this.log({ type: 'AUTO', char: glyph, position: at, cause: [...characters(anchor)][0]?.id });
      if (this.tokens.length <= beforeCount) break;
    }
  }
}

return {Editor,Assembler,registry,argumentSlots,characters,nodeText,walk,resolveUnitAlias,normalizeDimension};
})();
const module_0 = (()=>{
const isNode = p => !!p?.kind;
const isToken = p => !!p?.char;
const hole = (anchor, role = 'operand') => ({ hole: true, id: `hole:${anchor}:${role}`, role });
const children = n => n.parts.filter(isNode);
const digits = n => n.parts.filter(p => isToken(p) && p.role === 'digits');
const walk = function* (n) { if (!isNode(n)) return; yield n; for (const p of n.parts) if (isNode(p)) yield* walk(p); };
const characters = function* (n) { if (!n) return; if (isToken(n)) yield n; else if (isNode(n)) for (const p of n.parts) yield* characters(p); };
const nodeText = n => [...characters(n)].map(t => t.char).join('');
return {isNode:isNode, isToken:isToken, hole:hole, children:children, digits:digits, walk:walk, characters:characters, nodeText:nodeText};
})();
const module_1 = (()=>{
const {isNode:isNode, isToken:isToken}=module_0;

// Orthogonal structural behaviors. A list has Chain; an operator combines
// Priority with either Chain (one AC operation) or a binary pair.
class ChainBehavior {
  static mark(node, operator = null) {
    node.meta.behavior = 'chain';
    if (operator) node.meta.operatorKey = operator;
    return node;
  }
  static extend(assembler, node, separator, role, next) {
    assembler.append(separator, node, role);
    if (next) node.parts.push(next);
    return node;
  }
  static compatible(node, kind, spec) {
    return node.kind === kind && !node.meta.grouped && spec.chain &&
      node.meta.behavior === 'chain' && node.meta.operatorKey === spec.key;
  }
  static valid(node, role, minimum = 2) {
    const body = node.parts.filter(p => isNode(p) || p.hole || isToken(p) && p.role === role);
    return body.length >= minimum * 2 - 1 && body.every((p, i) => i % 2 ? isToken(p) && p.role === role : isNode(p));
  }
}

class PriorityBehavior {
  static link(assembler, old, token, next, { kind, role, spec, table, domain }) {
    if (old.kind === kind && !old.meta.grouped && old.meta.domain === domain) {
      const previous = table[old.meta.operator];
      if (spec.priority > previous.priority || spec.priority === previous.priority && spec.associativity === 'right') {
        const at = old.parts.findLastIndex(p => isNode(p) || p.hole);
        old.parts[at] = this.link(assembler, old.parts[at], token, next, { kind, role, spec, table, domain });
        return old;
      }
      if (ChainBehavior.compatible(old, kind, spec)) return ChainBehavior.extend(assembler, old, token, role, next);
    }
    if (domain === 'arithmetic' && old.kind === 'unod' && old.meta.position === 'prefix' && spec.priority > old.meta.priority) {
      old.parts[1] = this.link(assembler, old.parts[1], token, next, { kind, role, spec, table, domain });
      return old;
    }
    const node = assembler.make(kind, token.id, [old], {
      operator: token.char, operatorKey: spec.key, priority: spec.priority, domain,
      behavior: spec.chain ? 'chain' : 'binary', associative: !!spec.chain, commutative: !!spec.chain
    });
    return ChainBehavior.extend(assembler, node, token, role, next);
  }
  static valid(node, role) {
    return ChainBehavior.valid(node, role) && (node.meta.behavior === 'chain' || node.parts.filter(isNode).length === 2);
  }
}
return {ChainBehavior:ChainBehavior, PriorityBehavior:PriorityBehavior};
})();
// One detached recursive interpreter. Providers supply data, never algorithms
// or source text. Block and semantic factories preserve the same operation tree.
const module_registry_expansion=(()=>{
  const clone=value=>structuredClone(value);
  function validate(expression,depth=0){
    if(depth>64||!Array.isArray(expression))throw Error('Некорректное коэффициентное выражение');
    const [op,...args]=expression;
    if(['integer','decimal'].includes(op)){
      if(args.length!==1||typeof args[0]!=='string'||args[0].length>128||!(op==='integer'?/^[+-]?\d+$/u:/^[+-]?\d+(?:\.\d+)?$/u).test(args[0]))throw Error('Коэффициент должен хранить точные десятичные цифры');
    }else if(['symbol','parameter'].includes(op)){
      if(args.length!==1||typeof args[0]!=='string'||!args[0]||args[0].length>128)throw Error('Некорректное имя коэффициента');
    }else if(op==='ref'){
      if(args.length!==2||!['constant','coefficient','law','prefix','scale','offset'].includes(args[0])||typeof args[1]!=='string'||!args[1])throw Error('Некорректная ссылка коэффициента');
    }else if(['+','-','*','/','^'].includes(op)){
      if(args.length!==2)throw Error('Коэффициентная операция требует два операнда');args.forEach(a=>validate(a,depth+1));
    }else if(op==='neg'){
      if(args.length!==1)throw Error('Отрицание требует один операнд');validate(args[0],depth+1);
    }else if(op==='call'){
      if(!['sin','cos','Delta'].includes(args[0])||args.length!==2)throw Error('Неизвестная функция коэффициента');validate(args[1],depth+1);
    }else throw Error('Неизвестная операция коэффициента: '+op);
    return true;
  }
  function expand(root,options={}){
    const block=options.representation?options.representation==='blocks':Array.isArray(root?.parts),
      R=options.measurements||module_units.catalogue,catalogue=options.catalogue||options.physicsSession?.catalogue||module_fis_data.store.catalogue,
      target=options.target||'SI',destination=target==='SI'?null:R.transforms.find(t=>t.id===target||t.symbols.includes(target));
    if(target!=='SI'&&!destination)throw Error('Неизвестная целевая шкала');
    const rows=options.rows||options.physicsSession?.inspect(block?module_tree.buildExpressionTree(root):root,R)||[],
      selections=new Map(rows.filter(r=>!r.ordinary&&r.selection).map(r=>[block?r.block_id:r.id,r])),
      usages=new Map(rows.filter(r=>r.selection).map(r=>[r.selection.key,r.selection])),expansions=[];
    let serial=0,work=0;
    const kids=n=>block?n.parts?.filter(module_0.isNode)||[]:n.children||[];
    const sources=n=>block?[...module_0.characters(n)].map(t=>t.id):[n.blockId||n.id].filter(Boolean);
    const token=(char,role,ids)=>({id:'expanded:token:'+ ++serial,char,role,origin:'DERIVED',sourceIds:[...ids]});
    const make=(kind,children,extra={},ids=[])=>{
      const id='expanded:node:'+ ++serial;
      if(!block)return {kind,id,children,...extra,derived:true,sourceIds:[...ids]};
      const parts=children;for(const p of parts)if(module_0.isToken(p))p.owner=id;
      return {kind,id,parts,meta:{...extra,derived:true,sourceIds:[...ids]}};
    };
    const integer=(text,ids=[],slot)=>{
      text=String(text);const negative=text.startsWith('-'),unsigned=text.replace(/^[+-]/u,'');
      const leaf=block?make('integer',Array.from(unsigned,c=>token(c,'digits',ids)),slot?{slot}:{},ids):make('integer',[],{value:unsigned},ids);
      return negative?unary(leaf,ids,slot):leaf;
    };
    const unary=(n,ids=[],slot)=>block?make('unod',[token('−','operator',ids),n],{position:'prefix',priority:30,...(slot?{slot}:{})},ids):make('unod',[n],{operator:'−',position:'prefix'},ids);
    const number=(text,ids=[])=>{
      text=String(text);const negative=text.startsWith('-'),[whole,fraction]=text.replace(/^[+-]/u,'').split('.');
      const children=[integer(whole,ids)];
      if(fraction){if(block)children.push(token(',','decimal',ids));children.push(block?make('fractional',Array.from(fraction,c=>token(c,'digits',ids)),{},ids):make('fractional',[],{value:fraction},ids));}
      const result=make('number',children,block?{}:{decimal:fraction?',':null},ids);return negative?unary(result,ids):result;
    };
    const bin=(a,op,b,ids=[],domain='arithmetic')=>block?
      make('binod',[a,token(op,'operator',ids),b],{operator:op,operatorKey:op,domain,priority:op==='^'?40:['*','/'].includes(op)?20:10,behavior:'binary',...(domain==='dimension'&&op==='^'?{rightSlot:'dimension.power'}:{})},ids):
      make('binod',[a,b],{operator:op},ids);
    const symbol=(name,ids=[])=>make('variable',[block?make('variable_base',Array.from(name,c=>token(c,'name',ids)),{},ids):make('variable_base',[],{value:name},ids)],{},ids);
    const call=(name,arg,ids)=>make('function',[
      block?make('function_name',Array.from(name,c=>token(c,'name',ids)),{},ids):make('function_name',[],{value:name},ids),make('argument_list',[arg],{},ids)
    ],{},ids);
    const unit=(registration,spelling,ids=[])=>block?
      make('dimension_unit',Array.from(spelling,c=>token(c,'unit_name',ids)),{registration},ids):
      make('unit_atom',[],{unitId:registration.unitId},ids);
    const unitRegistration=id=>({unitId:id,prefixId:null,transformId:null,power:0,scale:'1',offset:'0'});
    const coherent=vector=>catalogue?.units.find(u=>u.factor===1&&!u.offset&&u.dimension_vector.every((p,i)=>String(p)===String(vector[i])));
    const dimensional=(scalar,record,ids)=>{
      if(options.coefficientOnly)return scalar;
      let dimension=null;const named=coherent(record.dimension_vector);
      if(named)dimension=unit(unitRegistration(named.unit_id),named.symbols[0],ids);
      else for(let i=0;i<record.dimension_vector.length;i++){
        const power=String(record.dimension_vector[i]);if(power==='0')continue;
        const basis=record.dimension_vector.map((_,j)=>i===j?1:0),base=coherent(basis);
        if(!base)throw Error('Не найдена базовая единица СИ для константы');
        let term=unit(unitRegistration(base.unit_id),base.symbols[0],ids);
        if(power!=='1')term=bin(term,'^',integer(power,ids,'dimension.power'),ids,'dimension');
        dimension=dimension?bin(dimension,'*',term,ids,'dimension'):term;
      }
      if(!dimension)return scalar;
      return block?make('quantity',[scalar,make('dimension',[dimension],{physicalDimension:record.dimension_vector},ids)],{expanded:true,constantId:record.quantity_id},ids):bin(scalar,'*',dimension,ids);
    };
    function resolve(kind,id){
      if(kind==='usage'||kind==='constant'){
        const record=kind==='usage'?usages.get(id):catalogue?.quantities.find(q=>q.id===id),value=record?.coefficient_value;
        if(!value)throw Error('Нет коэффициентного значения константы '+id);
        return {...value,kind,id};
      }
      if(kind==='coefficient'){
        const index=catalogue?.coefficientIndex,label=index?.byLaw.get(id)?.coefficient||id,expression=index?.expressions.get(label);
        if(!expression)throw Error('Неизвестный коэффициент закона '+id);return {expression,exact:true,kind,id,source:catalogue.source};
      }
      if(kind==='law'){
        const expression=catalogue?.coefficientIndex.lawExpressions.get(id);
        if(!expression)throw Error('unknown-law');return {expression,exact:true,kind,id,source:catalogue.source};
      }
      if(kind==='prefix'){
        const p=R.prefixes.find(p=>p.id===id);if(!p)throw Error('Неизвестная приставка '+id);
        return {expression:['^',['integer','10'],['integer',String(p.power)]],exact:true,kind,id,source:R.source};
      }
      const transform=R.transforms.find(t=>t.id===id);if(!transform)throw Error('Неизвестная шкала '+id);
      return {expression:['decimal',transform[kind]],exact:true,kind,id,source:R.source};
    }
    const signed=n=>block?module_units.signedText(n):(()=>{const r=module_fis_data.structural.literal(n);return r?.d===1n?String(r.n):'';})();
    function form(n){
      if(!n||n.hole)return null;const children=kids(n);
      if(n.kind==='quantity')return n.dotchinQuantity?null:{quantity:n,powers:[]};
      if(n.kind==='expression'&&children.length===1)return form(children[0]);
      if(n.kind==='binod'&&(block?n.meta.operatorKey:n.operator)==='^'&&(!block||n.meta.domain!=='dimension')){
        const base=form(children[0]),power=signed(children[1]);
        if(base&&power)return {...base,powers:[...base.powers,{text:power,ids:sources(children[1])}]};
      }
      return null;
    }
    function quantity(n,powers,stack){
      const [scalar,dim]=kids(n),body=kids(dim)[0],leaf=block?module_units.unitLeaf(dim):body?.kind==='dimension_unit'?body:kids(body)[0],
        reg=block?leaf?.meta.registration:leaf?.registration,power=block?module_units.powerText(dim):dim.power;
      if(!reg||!power)return copyNode(n,stack);
      const entry=R.units.find(u=>u.id===reg.unitId);if(!entry)throw Error('Единица отсутствует в реестре');
      const leafIds=sources(leaf),prefix=R.prefixes.find(p=>p.id===reg.prefixId),spelling=block?module_0.nodeText(leaf):leaf.value,
        prefixWidth=prefix?.symbols.find(s=>spelling.startsWith(s))?.length||0,
        prefixIds=block&&prefixWidth?leaf.parts.filter(module_0.isToken).slice(0,prefixWidth).map(t=>t.id):leafIds,
        unitIds=block&&prefixWidth?leaf.parts.filter(module_0.isToken).slice(prefixWidth).map(t=>t.id):leafIds,
        exponent=body?.kind==='binod'?kids(body)[1]:null,exponentIds=exponent?sources(exponent):leafIds;
      let value=visit(scalar,stack),dimension;
      if(reg.prefixId){
        let factor=visit(['ref','prefix',reg.prefixId],stack,prefixIds);
        if(exponent)factor=bin(factor,'^',integer(power,exponentIds,'dimension.power'),exponentIds);
        value=bin(value,'*',factor,prefixIds);
      }
      if(reg.transformId){
        let scale=visit(['ref','scale',reg.transformId],stack,leafIds);
        if(exponent&&reg.offset==='0')scale=bin(scale,'^',integer(power,exponentIds,'dimension.power'),exponentIds);
        value=bin(value,'*',scale,leafIds);
        if(reg.offset!=='0')value=bin(value,'+',visit(['ref','offset',reg.transformId],stack,leafIds),leafIds);
      }
      const inverse=destination?.unit===entry.id?destination:null;
      if(inverse){
        if(BigInt(power)!==1n)throw Error('Аффинная шкала требует первой степени исходной величины');
        value=bin(value,'*',number(inverse.inverseScale,leafIds),leafIds);
        if(inverse.inverseOffset!=='0')value=bin(value,'+',number(inverse.inverseOffset,leafIds),leafIds);
      }
      dimension=unit(unitRegistration(entry.id),inverse?.inverseSymbol??entry.symbol,unitIds);
      if(exponent)dimension=bin(dimension,'^',integer(power,exponentIds,'dimension.power'),exponentIds,'dimension');
      for(const p of powers){
        value=bin(value,'^',integer(p.text,p.ids,'quantity.power'),p.ids);
        if(block)value.meta.powerScope='quantity';
        dimension=bin(dimension,'^',integer(p.text,p.ids,'dimension.power'),p.ids,'dimension');
      }
      return block?{...clone(n),parts:[value,make('dimension',[dimension],{unitId:entry.id},unitIds)],meta:{...clone(n.meta),expanded:true,powerScope:powers.length?'quantity':'dimension',targetScale:inverse?.id??'SI'}}:bin(value,'*',dimension,leafIds);
    }
    const copyNode=(n,stack)=>block?{...clone(n),parts:n.parts.map(p=>module_0.isNode(p)?visit(p,stack):clone(p))}:{...clone(n),children:(n.children||[]).map(c=>visit(c,stack))};
    // Expand Dotchin unit leaves as exact factors on the coherent SI basis.
    function dotchinUnit(n) {
      const r=n.registration,ids=sources(n),makeInteger=x=>integer(String(x),ids);
      let value=number(r.scale.numerator,ids);
      if(r.scale.denominator!=='1')value=bin(value,'/',makeInteger(r.scale.denominator),ids);
      for(const p of r.prefixes)value=bin(value,'*',bin(makeInteger(p.radix),'^',makeInteger(p.exponent),ids),ids);
      if(!options.coefficientOnly)for(const [axis,power] of Object.entries(r.dimensions)){
        const atom=make('unit_atom',[],{unitId:'si:'+axis},ids);
        const factor=power===1?atom:bin(atom,'^',makeInteger(power),ids);
        value=bin(value,'*',factor,ids);
      }
      return value;
    }
    function visit(n,stack=[],ids=[]){
      if(++work>(options.maxWork||10000)||stack.length>64)throw Error('Предел рекурсивного раскрытия коэффициентов');
      if(Array.isArray(n)){
        const [op,...args]=n;
        if(['integer','decimal'].includes(op))return number(args[0],ids);
        if(['+','-','*','/','^'].includes(op))return bin(visit(args[0],stack,ids),op,op==='^'&&args[1][0]==='integer'?integer(args[1][1],ids):visit(args[1],stack,ids),ids);
        if(op==='neg')return unary(visit(args[0],stack,ids),ids);
        if(op==='call')return call(args[0],visit(args[1],stack,ids),ids);
        if(op==='symbol')return symbol(args[0],ids);
        if(op==='parameter'){
          const binding=options.bindings?.[args[0]];
          if(!binding&&options.requireBindings&&args[0]!=='M001.pi')throw Error('missing-role');
          return binding?visit(binding,stack,ids):symbol(args[0]==='M001.pi'?'pi':args[0],ids);
        }
        if(op==='ref'){
          const [kind,id]=args,key=kind+':'+id;if(stack.includes(key))throw Error('Цикл раскрытия: '+[...stack,key].join(' → '));
          const record=resolve(kind,id);validate(record.expression);
          if(options.exactOnly!==false&&record.exact===false)throw Error('Приближённая константа не является точным равенством: '+id);
          expansions.push({...record,expression:clone(record.expression),sourceIds:[...ids]});
          return visit(record.expression,[...stack,key],ids);
        }
        throw Error('Неизвестное коэффициентное выражение');
      }
      if(!n||n.hole)return clone(n);
      if(!block&&options.units!==false&&n.kind==='dimension_unit'&&n.registration?.dotchin)return dotchinUnit(n);
      if(!block&&options.units!==false&&n.dotchinQuantity){
        return bin(visit(n.children[0],stack),'*',visit(n.children[1].children[0],stack),sources(n));
      }
      const selection=selections.get(block?n.id:n.id)?.selection,record=n.coefficient_value?{coefficient_value:n.coefficient_value}:selection;
      const physical=selection||n.physical_record;
      if(!block&&options.units!==false&&physical?.kind==='unit'){
        const entry=R.units.find(u=>u.id===physical.unit_id);if(!entry)throw Error('Единица отсутствует в реестре');
        const quantityNode={kind:'quantity',children:[number('1'),{kind:'dimension',power:'1',children:[{kind:'dimension_unit',registration:{unitId:entry.baseId||entry.id,prefixId:null,transformId:entry.transformId||null,scale:entry.scale||'1',offset:entry.offset||'0'},children:[]}]}]};
        return quantity(quantityNode,[],stack);
      }
      if(options.constants!==false&&record?.coefficient_value&&(options.exactOnly===false||record.coefficient_value.exact)){
        let value;
        if(selection){usages.set(selection.key,selection);value=visit(['ref','usage',selection.key],stack,sources(n));}
        else{validate(record.coefficient_value.expression);value=visit(record.coefficient_value.expression,stack,sources(n));}
        return dimensional(value,selection||n.physical_record||record,sources(n));
      }
      if(options.units!==false){const qform=form(n);if(qform&&(n.kind==='quantity'||qform.powers.length))return quantity(qform.quantity,qform.powers,stack);}
      return copyNode(n,stack);
    }
    if(Array.isArray(root))validate(root);
    return {tree:visit(root),expansions,work,exact:expansions.every(e=>e.exact!==false)};
  }
  // A detached SI scalar view, after dimensional validation. All conversions
  // still use expand; erasing a coherent basis unit never erases its scale.
  function scalar(root,options={}){
    const result=expand(root,{...options,representation:'expression',coefficientOnly:true});
    const strip=n=>{
      if(n.kind==='unit_atom'||n.kind==='dimension_unit')return {kind:'number',children:[{kind:'integer',value:'1',children:[]}]};
      return {...n,children:(n.children||[]).map(strip)};
    };
    return {...result,tree:strip(result.tree)};
  }
  return {validate,expand,scalar,coefficient:(id,options={})=>expand(['ref','coefficient',id],options),constant:(id,options={})=>expand(['ref','constant',id],options),law:(id,options={})=>expand(['ref','law',id],options)};
})();


const module_units = (()=>{
const {isNode,isToken,children,characters,walk}=module_0;
const catalogue={
  "version": "github-adapter / 2026-10-31",
  "caseSensitive": true,
  "units": [],
  "prefixes": [],
  "transforms": [],
  "integerPowers": {
    "slot": "dimension.power",
    "allowedKinds": [
      "integer",
      "unod"
    ],
    "contentRole": "digits",
    "first": "0123456789",
    "rest": "0123456789",
    "minimumDigits": 1,
    "limit": "dimensionExponentDigits",
    "maximumDigits": 2,
    "unary": {
      "maxDepth": 1,
      "position": "prefix",
      "operandKinds": [
        "integer"
      ],
      "operators": [
        {
          "key": "+",
          "symbols": [
            "+",
            "⁺"
          ]
        },
        {
          "key": "-",
          "symbols": [
            "-",
            "−",
            "⁻"
          ]
        }
      ]
    }
  },
  "quantityPowers": {
    "slot": "quantity.power",
    "integerRule": "integerPowers",
    "binding": "whole-quantity",
    "conversionOrder": [
      "scale",
      "offset",
      "power"
    ],
    "defaultTarget": "SI"
  },
  "names": {
    "caseSensitive": true,
    "functions": [
      "sin",
      "cos",
      "tg",
      "ctg",
      "log",
      "sqrt",
      "root",
      "ln",
      "lg",
      "f",
      "g"
    ],
    "variables": [
      "pi"
    ],
    "callRequired": ["sin","cos","tg","ctg","log","sqrt","root","ln","lg"],
    "joinedUnits": "registered-unit-and-prefix-spellings",
    "unknownLetters": "implicit-product",
    "beforeGroup": {
      "registeredFunction": "call",
      "other": "implicit-product"
    }
  },
  "nameRecognition": {
    "maximumPrefixes": 1,
    "unresolved": "draft",
    "onFocusExit": "variable",
    "lockAfterRecognition": true,
    "deferAmbiguousExact": true
  }
};
const superscript={'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9'};
const space=c=>[' ','\u00a0','\u202f'].includes(c);
// Recognition starts at the registered base suffix. The remainder can only be
// one separately registered prefix; casing is never normalised.
function resolve(text,R=catalogue){
  for(const u of R.units)for(const symbol of [...u.symbols].sort((a,b)=>b.length-a.length)){
    if(!text.endsWith(symbol))continue;
    const remainder=text.slice(0,text.length-symbol.length);
    if(!remainder)return {unitId:u.baseId||u.id,prefixId:null,transformId:u.transformId||null,power:0,scale:u.scale||'1',offset:u.offset||'0'};
    const prefix=R.prefixes.find(p=>u.prefixes.includes(p.id)&&p.symbols.includes(remainder));
    if(prefix&&(R.nameRecognition?.maximumPrefixes??1)>=1)return {unitId:u.baseId||u.id,prefixId:prefix.id,transformId:u.transformId||null,power:prefix.power,scale:u.scale||'1',offset:u.offset||'0'};
  }
  const transform=R.transforms.find(t=>t.symbols.includes(text));
  return transform?{unitId:transform.unit,prefixId:null,transformId:transform.id,power:0,scale:transform.scale,offset:transform.offset}:null;
}
function spellings(R=catalogue){
  return R.units.flatMap(u=>u.symbols.flatMap(symbol=>[symbol,...R.prefixes.filter(p=>u.prefixes.includes(p.id)).flatMap(p=>p.symbols.map(prefix=>prefix+symbol))]))
    .concat(R.transforms.flatMap(t=>t.symbols));
}
const continuations=(text,R=catalogue)=>spellings(R).filter(s=>s.startsWith(text));
const unitLeaf=dim=>[...walk(dim)].find(n=>n.kind==='dimension_unit');
const exponentNode=dim=>dim.parts[0]?.kind==='binod'?children(dim.parts[0])[1]:null;
const integerText=n=>n?.parts.filter(p=>isToken(p)&&p.role==='digits').map(t=>superscript[t.char]??t.char).join('')||'';
const signedText=n=>{if(!n||n.hole)return '';if(n.kind==='integer')return integerText(n);if(n.kind==='unod'){const sign=n.parts.find(p=>isToken(p)&&p.role==='operator')?.char,body=signedText(children(n)[0]);return body?(['-','−','⁻'].includes(sign)?'-':'+')+body:'';}return '';};
const powerText=dim=>dim.parts[0]?.kind==='binod'?signedText(exponentNode(dim)):'1';
const registration=q=>unitLeaf(children(q).find(n=>n.kind==='dimension'))?.meta.registration;
// Inspect existing blocks only. A power outside a grouped quantity has its own
// scope; it must never be confused with the power inside the dimension block.
function quantityForm(n){
  if(!isNode(n)||n.parts.some(p=>p.hole))return null;
  const kids=children(n);
  if(n.kind==='quantity')return {quantity:n,powers:[]};
  if(n.kind==='expression'&&kids.length===1)return quantityForm(kids[0]);
  if(n.kind==='binod'&&n.meta.operatorKey==='^'&&n.meta.domain!=='dimension'&&kids.length===2){
    const base=quantityForm(kids[0]),text=signedText(kids[1]);
    if(base&&text)return {...base,powers:[...base.powers,{node:kids[1],text,anchor:n.parts.find(p=>p.role==='operator')?.id??[...characters(kids[1])][0]?.id}]};
  }
  return null;
}
const targetTransform=(R,target)=>!target||target==='SI'?null:R.transforms.find(t=>t.id===target||t.symbols.includes(target));
const gcd=(a,b)=>{a=a<0n?-a:a;while(b){const r=a%b;a=b;b=r;}return a;};
function rational(n,d=1n){if(!d)throw Error('Division by zero');if(d<0n){n=-n;d=-d;}const g=gcd(n,d);return {n:n/g,d:d/g};}
function decimal(text){const sign=text.startsWith('-')?-1n:1n;const [a,b='']=text.replace(/^[-+]/,'').split(/[.,]/);return rational(sign*BigInt((a||'0')+b),10n**BigInt(b.length));}
const mul=(a,b)=>rational(a.n*b.n,a.d*b.d);
const add=(a,b)=>rational(a.n*b.d+b.n*a.d,a.d*b.d);
function pow(a,n){if(n>1000n||n< -1000n)throw Error('Symbolic exponent');return n<0n?rational(a.d**(-n),a.n**(-n)):rational(a.n**n,a.d**n);}
function evaluate(n){
  const kids=children(n);
  if(n.kind==='integer')return decimal(integerText(n));
  if(n.kind==='number'){
    const int=kids.find(k=>k.kind==='integer'),frac=kids.find(k=>k.kind==='fractional');
    if(frac&&children(frac).length)throw Error('Periodic scalar remains symbolic');
    return decimal(integerText(int)+(frac?'.'+integerText(frac):''));
  }
  if(n.kind==='expression'&&kids.length===1)return evaluate(kids[0]);
  if(n.kind==='unod'&&n.meta.position==='prefix'){
    const op=n.parts.filter(p=>isToken(p)&&p.role==='operator').map(p=>p.char).join('');
    if(!['+','-','−','⁺','⁻'].includes(op))throw Error('Symbolic unary');const x=evaluate(kids[0]);return ['+','⁺'].includes(op)?x:rational(-x.n,x.d);
  }
  if(n.kind==='binod'){
    const op=n.meta.operatorKey;let value=evaluate(kids[0]);
    for(const k of kids.slice(1)){const b=evaluate(k);if(op==='+')value=add(value,b);else if(op==='-')value=add(value,rational(-b.n,b.d));else if(op==='*')value=mul(value,b);else if(op==='/')value=mul(value,rational(b.d,b.n));else if(op==='^'&&b.d===1n)value=pow(value,b.n);else throw Error('Symbolic binary');}return value;
  }
  throw Error('Symbolic scalar');
}
function format(a){
  if(a.d===1n)return String(a.n);
  let d=a.d,twos=0,fives=0;while(d%2n===0n){d/=2n;twos++;}while(d%5n===0n){d/=5n;fives++;}
  const places=Math.max(twos,fives);if(d!==1n||places>100)return `${a.n}/${a.d}`;
  const scaled=a.n*(10n**BigInt(places)/a.d),negative=scaled<0n,text=String(negative?-scaled:scaled).padStart(places+1,'0');
  return (negative?'-':'')+text.slice(0,-places)+','+text.slice(-places).replace(/0+$/,'');
}
function normalized(root,R=catalogue,target=R.quantityPowers.defaultTarget){
  const form=quantityForm(root);if(!form)return null;
  const q=form.quantity,reg=registration(q),dim=children(q).find(n=>n.kind==='dimension');if(!reg)return null;
  const unit=R.units.find(u=>u.id===reg.unitId),basePower=powerText(dim);if(!basePower)return null;
  const power=form.powers.length?String(form.powers.reduce((n,p)=>n*BigInt(p.text),BigInt(basePower))):basePower;
  const temperature=(unit.dimension==='temperature'||unit.dimension==='[Θ]')&&BigInt(basePower)===1n;
  const read=destination=>{
    const result=quantityForm(expand(root,R,destination))?.quantity;
    return {value:format(evaluate(children(result)[0])),symbol:unitLeaf(children(result)[1]).parts.filter(isToken).map(t=>t.char).join('')};
  };
  try{
    const value=read(target),inverse=R.transforms.find(t=>t.unit===reg.unitId);
    let celsius=null;if(temperature&&inverse)try{celsius=read(inverse.id).value;}catch{}
    return {...value,power,temperature,celsius};
  }catch{return {value:null,symbol:unit.symbol,power,temperature:false,celsius:null};}
}
// A projection of registered structure. Derived glyphs never enter EDIT's tape.
// Repeated exponents keep source anchors; no input is reparsed here.
function expand(root,R=catalogue,target=R.quantityPowers.defaultTarget,options={}){
  return module_registry_expansion.expand(root,{...options,representation:'blocks',measurements:R,target}).tree;
}

return {catalogue,superscript,space,resolve,spellings,continuations,unitLeaf,exponentNode,powerText,registration,integerText,signedText,quantityForm,normalized,expand,evaluate,format};
})();

const module_2 = (()=>{
const {isNode:isNode, isToken:isToken, hole:hole, children:children, digits:digits, walk:walk, characters:characters}=module_0;
const {ChainBehavior:ChainBehavior, PriorityBehavior:PriorityBehavior}=module_1;

// Executable registry laws for the fifteen image types.
// They issue offers and perform the selected placement within the common route.
const executor = {
// The same executable boundary predicates serve ordinary offers and prospective
// offers. A vocabulary entry alone never supplies a prospective address.
offers() {
    const out = this.enclosures.assemblyOffers(this), R = this.R, f = this.frame;
    this.denials = [];
    const prospective = kind => ({ id: `new:${kind}:${f.target?.id || f.exp?.id}`, kind });
    const available = (n, role = 'digits') => {
      const allowed = n.parts.filter(p => isToken(p) && p.role === role).length < R.limits[R.blocks[n.kind].limit];
      if (!allowed) this.denials.push({ match: role === 'name' ? R.alphabets.letter : R.alphabets.digit, reason: 'Превышен лимит длины контента', owner: n.id });
      return allowed;
    };
    const add = (...a) => this.offer(out, ...a);
    if (f.frameKind === 'period') {
      if (available(f.node)) add('period.fill', f.node, 'digits', '0…9', c => R.alphabets.digit(c), t => this.fillLeaf(f.node, t));
      return out;
    }
    if (f.frameKind === 'indices') {
      const list = f.node, last = list.meta.items.at(-1);
      const first = last.ids.length ? this.tokens.find(t => t.id === last.ids[0])?.char : null;
      const contentAccepts = first ? (R.alphabets.digit(first) ? R.alphabets.digit : R.alphabets.letter) : R.alphabets.index;
      if (last.ids.length >= R.limits.index) this.denials.push({ match: contentAccepts, reason: 'Превышен лимит длины индекса', owner: list.id });
      if (last.ids.length < R.limits.index) add('indices.fill', list, `index:${last.id}`, first ? (R.alphabets.digit(first) ? '0…9' : 'буква') : 'буква / цифра', c => contentAccepts(c), t => {
        if (last.ids.length >= R.limits.index) return { reject: 'Лимит длины индекса' };
        const previous = last.ids.map(id => this.tokens.find(v => v.id === id)?.char || '').join('');
        if (previous && R.alphabets.digit(previous[0]) !== R.alphabets.digit(t.char)) return { reject: 'Цифровой и именной контент индекса не сливаются' };
        this.append(t, list, `index:${last.id}`); last.ids.push(t.id);
      });
      if (last.ids.length) add('indices.separator', list, 'separator', ',', c => c === ',', t => {
        ChainBehavior.extend(this, list, t, 'separator'); list.meta.items.push({ id: t.id, ids: [] });
      }, { ambiguity: 'индекс', choice: 'Следующий индекс' });
      this.enclosures.inheritedOffers(this,out);
      return out;
    }
    const last = f.last;
    const number = last?.kind === 'number' ? last : null;
    if (number && !f.expecting) {
      const frac = children(number).find(n => n.kind === 'fractional');
      const integer = children(number).find(n => n.kind === 'integer');
      const period = frac && children(frac).find(n => n.kind === 'periodic');
      if (!period && available(frac || integer)) add('number.fill', frac || integer, 'digits', '0…9', c => R.alphabets.digit(c), t => this.fillLeaf(frac || integer, t));
      if (!frac) add('number.decimal', number, 'decimal', R.decimal.join(' '), c => R.decimal.includes(c), t => {
        this.append(t, number, 'decimal'); number.parts.push(this.make('fractional', t.id));
      }, { ambiguity: 'дробь', choice: 'Десятичная запятая' });
    }
    if (last?.kind === 'variable' && !f.expecting) {
      const base = children(last).find(n => n.kind === 'variable_base');
      if (!last.meta.indexed && available(base, 'name')) add('name.fill', base, 'name', 'буква', c => R.alphabets.letter(c), t => this.fillLeaf(base, t, 'name'));
      if (!last.meta.indexed) add('variable.indices', last, 'index_list', '_', c => c === '_', t => {
        const list = ChainBehavior.mark(this.make('index_list', t.id, [], { items: [{ id: t.id, ids: [] }] }));
        this.append(t, list, 'base_separator'); last.parts.push(list); last.meta.indexed = true;
        this.stack.push({ frameKind: 'indices', node: list, parent: f, exp: f.exp });
      });
    }
    if (f.expecting) {
      add('operand.number', prospective('number'), 'operand', '0…9', c => R.alphabets.digit(c), t => {
        const leaf = this.make('integer', t.id); this.append(t, leaf, 'digits'); this.attach(f, this.make('number', t.id, [leaf]));
      });
      add('operand.variable', prospective('variable'), 'operand', 'буква', c => R.alphabets.letter(c), t => {
        const base = this.make('variable_base', t.id); this.append(t, base, 'name'); this.attach(f, this.make('variable', t.id, [base]));
      });
      add('unary.prefix', prospective('unod'), 'operand', R.blocks.unod.prefix.join(' '), c => R.blocks.unod.prefix.includes(c), t => {
        const h = hole(t.id), n = this.make('unod', t.id, [], { position: 'prefix', priority: R.blocks.unod.priority });
        this.append(t, n, 'operator'); n.parts.push(h); this.attach(f, n); f.target = h; f.expecting = true; f.last = null;
      });
    } else {
      if (last?.kind !== 'collection') add('binary.link', prospective('binod'), 'operator', Object.keys(R.arithmetic).join(' '), c => Object.hasOwn(R.arithmetic, c), t => this.binary(f, t));
      if (last?.kind !== 'collection') add('unary.postfix', prospective('unod'), 'operator', R.blocks.unod.postfix.join(' '), c => R.blocks.unod.postfix.includes(c), t => {
        const n = this.make('unod', t.id, [], { position: 'postfix', priority: 60 });
        this.wrapLast(f, n); this.append(t, n, 'operator'); f.last = n;
      });
      if (last?.kind !== 'collection' && this.relationAllowed(f) && (!f.relation || !f.relation.meta.comparison)) add('relation.link', f.relation || f.exp, 'comparison', R.comparison.join(' '), c => R.comparison.includes(c), t => this.comparison(f, t));
      if (this.relationAllowed(f) && (f.relation?.meta.comparison && this.complete(f.relation) || last?.kind === 'collection' && this.complete(last))) add('collection.link', f.collection || prospective('collection'), 'logical', Object.keys(R.logical).join(' '), c => Object.hasOwn(R.logical, c), t => this.logical(f, t));
    }
    if (f.relation?.meta.comparison && f.expecting && !f.exp.parts.some(p => !p.hole)) {
      const op = f.relation.parts.find(p => isToken(p) && p.role === 'comparison');
      const opText = f.relation.parts.filter(p => isToken(p) && p.role === 'comparison').map(t => t.char).join('');
      const extensions = Object.keys(R.comparisonExtensions).filter(v => v.startsWith(opText) && v.length === opText.length + 1);
      if (extensions.length) add('relation.extend', f.relation, 'comparison', extensions.map(v => v.at(-1)).join(' '), c => extensions.includes(opText + c), t => {
        const rhs = f.relation.parts.pop(); this.append(t, f.relation, 'comparison'); f.relation.parts.push(rhs); f.relation.meta.comparison = R.comparisonExtensions[opText + t.char];
      });
    }
    if (f.frameKind === 'arguments') {
      const list = f.node;
      if (!f.expecting) add('arguments.separator', list, 'separator', R.blocks.argument_list.separator.join(' '), c => R.blocks.argument_list.separator.includes(c), t => this.nextArgument(f, t), { ambiguity: 'аргумент', choice: 'Следующий аргумент' });
    }
    return out;
  },
relationAllowed(f) { return f.frameKind === 'root' || f.frameKind === 'group' && f.allowCollection; },
fillLeaf(n, t, role = 'digits') {
    const max = this.R.limits[this.R.blocks[n.kind].limit];
    if (n.parts.filter(p => isToken(p) && p.role === role).length >= max) return { reject: 'Превышен лимит длины' };
    this.append(t, n, role);
  },
binary(f, t) {
    const spec = this.R.arithmetic[t.char], h = hole(t.id, 'right');
    const index = f.exp.parts.findIndex(p => isNode(p) || p.hole);
    f.exp.parts[index] = PriorityBehavior.link(this, f.exp.parts[index], t, h,
      { kind: 'binod', role: 'operator', spec, table: this.R.arithmetic, domain: 'arithmetic' });
    f.target = h; f.expecting = true; f.last = null;
  },
comparison(f, t) {
    let rel = f.relation;
    if (!rel) {
      const lhs = f.exp;
      // An enclosure changes its level, not the identities of its members.
      if (f.frameKind === 'group') {
        const opening = lhs.parts.shift(); const inner = this.make('expression', `lhs:${t.id}`, lhs.parts, {});
        rel = this.make('relation', t.id, [inner]);
        const col = this.make('collection', `group:${opening.id}`, [opening, rel], { grouped: true, closed: false, opener: opening.id, level: 'collection' });
        this.token(opening, col, 'open'); this.setRoot(f, col); f.collection = col; f.host = f.parent.exp;
        this.liftCollection(f, col);
      } else { rel = this.make('relation', t.id, [lhs]); this.setRoot(f, rel); }
      f.relation = rel;
    }
    this.append(t, rel, 'comparison'); rel.meta.comparison = t.char;
    const rhs = this.make('expression', `rhs:${t.id}`, [hole(t.id)]); rel.parts.push(rhs); f.exp = rhs; f.target = rhs.parts[0]; f.expecting = true; f.last = null;
  },
liftCollection(frame, col) {
    const parent = frame.parent;
    if (!parent || children(parent.exp).length !== 1 || children(parent.exp)[0] !== col) return;
    if (parent.collection && parent.relation && !parent.relation.meta.comparison) {
      this.replace(parent.collection, parent.relation, col); parent.relation = col; parent.last = col;
    } else if (parent.frameKind === 'root' && !parent.relation) {
      this.setRoot(parent, col); parent.last = col;
    } else if (parent.frameKind === 'group' && parent.allowCollection && !parent.relation) {
      const old = parent.root, opening = old.parts.find(p => p.role === 'open');
      const outer = this.make('collection', `group:${opening.id}`, [opening, col], { ...old.meta, level: 'collection' });
      this.token(opening, outer, 'open'); this.setRoot(parent, outer); parent.collection = outer; parent.relation = col; parent.last = col;
      this.liftCollection(parent, outer);
    }
  },
logical(f, t) {
    const exp = this.make('expression', `rel:${t.id}`, [hole(t.id)]);
    const rel = this.make('relation', `rel:${t.id}`, [exp]);
    const config = { kind: 'collection', role: 'logical', spec: this.R.logical[t.char], table: this.R.logical, domain: 'logical' };
    if (f.frameKind === 'group' && f.root.meta.grouped && !f.root.meta.closed) {
      const i = f.root.parts.findIndex(isNode);
      f.root.parts[i] = PriorityBehavior.link(this, f.root.parts[i], t, rel, config);
    } else this.setRoot(f, PriorityBehavior.link(this, f.root, t, rel, config));
    f.collection = f.root;
    f.relation = rel; f.exp = exp; f.target = exp.parts[0]; f.expecting = true; f.last = null;
  },
nextArgument(f, t) {
    const list = f.node;
    if (children(list).length >= this.R.limits.members) return { reject: 'Лимит числа аргументов' };
    const exp = this.make('expression', `arg:${t.id}`, [hole(t.id)]); ChainBehavior.extend(this, list, t, 'separator', exp);
    f.root = exp; f.published = exp; f.exp = exp; f.target = exp.parts[0]; f.last = null; f.expecting = true;
  },
syncArgumentScopes() {
    // The scope is execution state. A list owns its operand directly, as in the
    // image notation; it does not acquire an expression wrapper per item.
    for (const f of this.stack) if (f.frameKind === 'arguments') {
      const value = f.root.kind === 'expression' && !f.root.meta.grouped ? f.root.parts[0] : f.root;
      const i = f.node.parts.indexOf(f.published);
      if (i >= 0) f.node.parts[i] = value;
      f.published = value;
    }
  },
complete(n) {
    if (!isNode(n)) return false;
    if (n.parts.some(p => p?.hole)) return false;
    const kids = children(n), validKids = kids.every(k => this.complete(k));
    if (!validKids || !this.enclosures.boundaryComplete(n)) return false;
    switch (n.kind) {
      case 'integer': case 'variable_base': case 'function_name': return n.parts.some(isToken);
      case 'fractional': return digits(n).length > 0 || kids.some(k => k.kind === 'periodic');
      case 'periodic': return digits(n).length > 0;
      case 'number': return kids.some(k => k.kind === 'integer');
      case 'variable': return kids.some(k => k.kind === 'variable_base');
      case 'function': return kids.length === 2;
      case 'index_list': return n.meta.items.every(x => x.ids.length);
      case 'argument_list': return kids.length >= this.R.blocks.argument_list.min;
      case 'expression': return kids.length === 1 && !['collection', 'relation'].includes(kids[0].kind);
      case 'unod': return kids.length === 1;
      case 'binod': return PriorityBehavior.valid(n, 'operator');
      case 'relation': return kids.length === 2 && kids.every(k => k.kind === 'expression') && !!n.meta.comparison;
      case 'collection': return kids.every(k => k.kind === 'relation' || k.kind === 'collection') &&
        (n.meta.grouped ? kids.length === 1 : PriorityBehavior.valid(n, 'logical'));
      default: return false;
    }
  },
obligations() {
    const out = [];
    for (const n of walk(this.top.root)) {
      out.push(...this.enclosures.boundaryObligations(n));
      const ts = [...characters(n)], ids = ts.map(t => t.id);
      const add = (kind, causes, reason, zone = 'node') => out.push({ kind, owner: n.id, causes: causes.filter(Boolean), ids, zone, reason });
      if (n.kind === 'binod' && n.parts.some(p => p?.hole)) add('operand', n.parts.filter(isToken).slice(-1).map(t => t.id), 'Ожидается операнд', 'after');
      if (n.kind === 'unod' && n.parts.some(p => p?.hole)) add('operand', n.parts.filter(isToken).map(t => t.id), 'Ожидается операнд', 'after');
      if (n.kind === 'relation' && n.meta.comparison && !children(n).every(x => this.complete(x))) add('operand', n.parts.filter(isToken).map(t => t.id), 'Ожидается выражение отношения', 'after');
      if (n.kind === 'collection' && !n.meta.grouped) {
        const last = children(n).at(-1); if (last?.kind === 'relation' && !this.complete(last)) add('operand', n.parts.filter(p => p.role === 'logical').slice(-1).map(t => t.id), 'Ожидается целое отношение', 'after');
      }
      if ((n.kind === 'expression' || n.kind === 'collection') && n.meta.grouped && n.meta.closed && !children(n).length) add('empty', ts.map(t => t.id), 'Группа требует содержимого');
      if (n.kind === 'periodic' && !digits(n).length) add('empty', ts.filter(t => t.role !== 'digits').map(t => t.id), 'Период требует цифр');
      if (n.kind === 'argument_list') {
        if (n.meta.closed && !children(n).length) add('empty', ts.filter(t => t.role === 'open' || t.role === 'close').map(t => t.id), 'Список требует аргумента');
        const tail = n.parts.filter(p => isNode(p) || p?.hole).at(-1);
        const separators = n.parts.filter(p => p.role === 'separator');
        if (separators.length && tail?.hole) add('separator', [separators.at(-1).id], 'Ожидается следующий аргумент', 'after');
      }
      if (n.kind === 'index_list') {
        const item = n.meta.items.at(-1);
        if (!item.ids.length) add('separator', [n.parts.filter(p => p.role === 'separator' || p.role === 'base_separator').at(-1)?.id], 'Ожидается индекс', 'after');
      }
      if (n.kind === 'number') {
        const frac = children(n).find(k => k.kind === 'fractional');
        if (frac && !digits(frac).length && !children(frac).some(p => p.kind === 'periodic' && digits(p).length)) add('decimal', [n.parts.find(p => p.role === 'decimal')?.id], 'Ожидается дробная часть', 'after');
      }
    }
    for (const d of this.drafts) out.push({ kind: d.choices?.length ? 'ambiguity' : 'unplaced', owner: d.token.hint?.owner || d.token.address?.owner,
      causes: [d.token.id], ids: [d.token.id], zone: 'token', reason: d.reason, dependency: d.dependency, protected: d.token.wasAccepted && /^[\p{L}\p{M}0-9]$/u.test(d.token.char) });
    return out;
  }
};
return {executor:executor};
})();
const module_3 = (()=>{
const {executor:executor}=module_2;
// Normative order: Dochin 01, 24.10.2026 → the supplied 15-block notation.
// Symbol vocabulary and numerical budgets are an editable implementation profile.
const block = (name, family, slots, extra = {}) => ({ name, family, slots, ...extra });
const registry = {
  executor,
  version: 'dochin-01.2026-10-25 / enclosure-system / profile-8 / component-domains-2',
  limits: { symbols: 4096, nodes: 768, depth: 40, digits: 64, name: 64, index: 24, members: 128, interpretations: 128 },
  blocks: {
    unod: block('УНОД', 'operation', ['operator', 'operand'], { prefix: ['+', '-', '−', '√', '¬'], postfix: ['!'], circumfix: ['|', '|'], priority: 30, domainRules: [{id:'radicand',when:{operator:'√',position:'prefix'},operand:0,relation:'≥'}] }),
    binod: block('БИНОД', 'operation', ['operand…', 'operator…'], { behaviors: ['priority', 'chain'], domainRules: [{id:'denominator',when:{operator:'/'},operand:1,relation:'≠'}] }),
    integer: block('Целая часть', 'numeric', ['digits'], { alphabet: 'digit', limit: 'digits' }),
    fractional: block('Дробная часть', 'numeric', ['digits', 'periodic?'], { alphabet: 'digit', limit: 'digits' }),
    periodic: block('Периодическая часть', 'numeric', ['open', 'digits', 'close'], { alphabet: 'digit', limit: 'digits' }),
    number: block('Число', 'operand', ['integer', 'decimal?', 'fractional?']),
    variable_base: block('Основа переменной', 'named', ['name'], { alphabet: 'letter', limit: 'name' }),
    variable: block('Переменная', 'operand', ['base', 'index_list?']),
    function_name: block('Имя функции', 'named', ['name'], { alphabet: 'letter', limit: 'name' }),
    function: block('Функция', 'operand', ['name', 'argument_list'], {domainRules:[{id:'sqrt-radicand',when:{name:'sqrt',arity:1},argument:0,relation:'≥'},{id:'root-radicand',when:{name:'root',arity:2},argument:0,degreeArgument:1},{id:'root-degree',when:{name:'root',arity:2},argument:1,relation:'≠'}]}),
    index_list: block('Список индексов', 'list', ['index…'], { alphabet: 'index', separator: ',', min: 1, behaviors: ['chain'] }),
    argument_list: block('Список аргументов', 'list', ['open', 'argument…', 'close'], { separator: [',', ';'], min: 1, behaviors: ['chain'] }),
    expression: block('Выражение', 'expression', ['operand', 'group?']),
    relation: block('Отношение', 'relation', ['expression', 'comparison', 'expression']),
    collection: block('Коллекция', 'collection', ['relation…', 'logical…'], { min: 1, behaviors: ['priority', 'chain'] })
  },
  arithmetic: {
    '+': { key: '+', priority: 10, associativity: 'left', chain: true },
    '-': { key: '-', priority: 10, associativity: 'left' }, '−': { key: '-', priority: 10, associativity: 'left' },
    '*': { key: '*', priority: 20, associativity: 'left', chain: true },
    '×': { key: '*', priority: 20, associativity: 'left', chain: true }, '·': { key: '*', priority: 20, associativity: 'left', chain: true },
    '/': { key: '/', priority: 20, associativity: 'left' }, '÷': { key: '/', priority: 20, associativity: 'left' },
    '^': { key: '^', priority: 40, associativity: 'right' }
  },
  comparison: ['=', '≠', '<', '>', '≤', '≥'],
  comparisonExtensions: { '<=': '≤', '>=': '≥', '!=': '≠', '==': '=' },
  logical: {
    '∧': { key: '∧', priority: 40, associativity: 'left', chain: true },
    '&': { key: '∧', priority: 40, associativity: 'left', chain: true },
    '⊕': { key: '⊕', priority: 30, associativity: 'left' },
    '∨': { key: '∨', priority: 20, associativity: 'left', chain: true },
    '⇒': { key: '⇒', priority: 10, associativity: 'right' },
    '⇔': { key: '⇔', priority: 5, associativity: 'left' }
  },
  decimal: [',', '.'],
  groups: { '(': ')', '[': ']', '{': '}' },
  enclosures: {
    group:{family:'group',label:'группа',domain:'expression-or-collection',kinds:['expression','collection'],flag:['grouped',true],symbols:'groups',frame:'group',openLaw:'group.open',closeLaw:'group.close',laws:['group.open','group.close']},
    module:{family:'module',label:'модуль',domain:'expression',kinds:['unod'],flag:['position','circumfix'],symbols:{'|':'|'},frame:'module',openLaw:'module.open',closeLaw:'module.close',laws:['module.open','module.close']},
    period:{family:'period',label:'период',domain:'period',kinds:['periodic'],symbols:{'(':')'},frame:'period',closeLaw:'period.close',autoKey:'period',autoRequires:'digits',laws:['number.period','period.close']},
    arguments:{family:'arguments',label:'список аргументов',domain:'list',kinds:['argument_list'],symbols:{'(':')'},frame:'arguments',closeLaw:'arguments.close',autoKey:'arguments',autoRequires:'operand',separators:[',',';'],laws:['variable.call','arguments.close']},
    indices:{family:'indices',label:'список индексов',domain:'list',kinds:['index_list'],optional:true,inheritParent:true,contentPresent:n=>n.meta.items.at(-1).ids.length>0,inheritedExclusions:['number.fill','name.fill','variable.indices','variable.call'],symbols:'indices',frame:'indices',closeLaw:'indices.close',separators:[','],laws:['indices.open','indices.close']}
  },
  implicitMultiplication: false,
  auto: { period: true, arguments: true, freeGroup: false, module: false },
  alphabets: {
    digit: c => /^[0-9]$/u.test(c),
    letter: c => /^[\p{L}\p{M}]$/u.test(c),
    index: c => /^[\p{L}\p{M}0-9]$/u.test(c)
  }
};
const names = Object.fromEntries(Object.entries(registry.blocks).map(([k, v]) => [k, v.name]));
return {registry:registry, names:names};
})();
const module_4 = (()=>{
const {registry:defaultRegistry}=module_3;
const {isNode:isNode, isToken:isToken, hole:hole, children:children, digits:digits, walk:walk, characters:characters}=module_0;
const clone = x => structuredClone(x);

// The assembler executes registry proposals. It never lexes or parses a string.
// Initial input and every reconstruction call this same event method per identity.
class Assembler {
  constructor(registry, seed = 'root') {
    this.R = registry;this.enclosures=new module_6.EnclosureSystem(null,registry);
    for (const [law, execute] of Object.entries(registry.executor)) this[law] = execute;
    this.tokens = []; this.drafts = []; this.trace = []; this.blocked = null;
    const exp = this.make('expression', seed, [hole(seed)]);
    this.top = this.math(exp, null, 'root');
    if(registry.rootKind==='operation_pair')this.top.root=this.make('operation_pair',seed,[hole(seed,'operator'),exp],{});
    this.stack = [this.top];
  }
  make(kind, anchor, parts = [], meta = {}) {
    if (!this.R.blocks[kind]) throw Error(`No registry block ${kind}`);
    return { kind, id: `${kind}:${anchor}`, parts, meta };
  }
  math(exp, parent, frameKind, node = null) {
    return { frameKind, parent, node, root: exp, exp, relation: null, collection: null, target: exp.parts[0], last: null, expecting: true };
  }
  get frame() { return this.stack.at(-1); }
  capture() { return clone({ top: this.top, stack: this.stack, tokens: this.tokens, drafts: this.drafts, blocked: this.blocked }); }
  resume(state) { Object.assign(this, clone(state)); this.trace = []; }
  setRoot(f, n) {
    const old = f.root; f.root = n;
    if (f.parent?.last === old) f.parent.last = n;
    if (f === this.top) return;
    const host = f.host;
    if (host) { const i = host.parts.indexOf(old); if (i >= 0) host.parts[i] = n; }
  }
  replace(n, target, value) {
    const i = n.parts.indexOf(target);
    if (i >= 0) { n.parts[i] = value; return true; }
    return n.parts.some(p => isNode(p) && this.replace(p, target, value));
  }
  attach(f, atom) {
    if (!this.replace(f.exp, f.target, atom)) throw Error('Lost structural vacancy');
    f.expecting = false; f.target = null; f.last = atom;
  }
  token(t, owner, role) { t.owner = owner.id; t.role = role; return t; }
  append(t, owner, role) { owner.parts.push(this.token(t, owner, role)); }
  address(f = this.frame) {
    const owner = f.frameKind === 'period' || f.frameKind === 'indices' ? f.node : f.last || (f.frameKind === 'arguments' ? f.node : f.exp);
    return { owner: owner.id, slot: f.target?.role || (f.expecting ? 'operand' : 'boundary'), anchor: this.tokens.at(-1)?.id || null,
      level: this.stack.length - 1, side: f.expecting ? 'inside' : 'right', vacancy: f.target?.id || null,
      touching: [...new Set([owner.id, f.exp?.id, f.node?.id, f.root?.id, ...this.stack.map(v => v.node?.id)].filter(Boolean))] };
  }
  offer(out, law, owner, role, accepts, match, apply, extra = {}) {
    out.push({ law, owner: owner.id, ownerKind: owner.kind, proposer: { id: owner.id, kind: extra.proposerKind || owner.kind }, role, accepts, match, apply, ...extra });
  }
  // Whitelists are computed from state before the actual character is compared.
  wrapLast(f, wrapper) {
    const target = f.last;
    if (!this.replace(f.exp, target, wrapper)) throw Error('Lost whole operand');
    wrapper.parts.push(target);
  }
  resourceFailure() {
    let count = 0, depth = 0, members = false;
    const visit = (n, d) => {
      count++; depth = Math.max(depth, d);
      if (n.meta.behavior === 'chain') {
        const size = n.kind === 'index_list' ? n.meta.items.length : n.parts.filter(p => isNode(p) || p.hole).length;
        members ||= size > this.R.limits.members;
      }
      for (const p of children(n)) visit(p, d + 1);
    };
    visit(this.top.root, 0);
    return count > this.R.limits.nodes ? 'Лимит числа блоков' : depth > this.R.limits.depth ? 'Лимит глубины' : members ? 'Лимит длины цепочки' : null;
  }
  event(original, source = 'USER', cause = null) {
    if (original.type === 'DRAFT_COMMIT') {
      const bindings=original.bindings || [],byID=new Map(this.tokens.map(t=>[t.id,t]));
      const graph=this.enclosures.pairs(this),pairsValid=graph!==null&&bindings.every(b=>graph.some(p=>p.candidate===b.candidate&&p.partner===b.partner));
      const admitted = pairsValid && (!this.tokens.length || this.complete(this.top.root)) && !this.drafts.length && !this.obligations().length;
      const entry = { event: { type: 'DRAFT_COMMIT', roots: original.roots, bindings, source, cause }, outcome: admitted ? 'COMPLETE' : pairsValid ? 'WAIT_STRUCTURE' : 'WAIT_PAIR' };
      this.trace.push(entry); return { admitted, entry };
    }
    // The trigger carries identity and origin; character type is still unassigned.
    const t = { ...original }; delete t.owner; delete t.role;
    const address = this.address(); t.address = address; const offers = this.offers();
    const whiteFilters = offers.map(p => ({ law: p.law, owner: p.owner, ownerKind: p.ownerKind, proposer: p.proposer, role: p.role, accepts: p.accepts }));
    let plans = offers.filter(p => p.match(t.char));
    // An explicit structural address may disambiguate equal border touches.
    if (t.choice) plans = plans.filter(p => p.law === t.choice && (!t.choiceOwner || t.choiceOwner === p.owner));
    else if (t.hint?.owner) {
      const precise = plans.filter(p => p.owner === t.hint.owner);
      if (precise.length) plans = precise;
    }
    const entry = { event: { type: 'INSERT', id: t.id, char: t.char, source, origin: t.origin, cause }, address, whiteFilters,
      comparison: plans.map(p => ({ law: p.law, owner: p.owner, slot: p.role })), reconstruction: source === 'REPLAY' };
    // Existing identities may become addressed rollback material after deletion.
    // A new USER/AUTO/PASTE/IME symbol must first obtain one admissible plan.
    const survivor = source === 'REPLAY' && !!original.wasAccepted;
    const wait = (outcome, reason, choices = [], dependency = null) => {
      entry.outcome = outcome; entry.reason = reason; entry.choices = choices;
      if (survivor) {
        this.tokens.push(t); this.drafts.push({ token: t, reason, choices, dependency });
        if (choices.length) this.blocked = t.id;
      }
      this.trace.push(entry);
      return { admitted: false, retained: survivor, token: t, reason, choices, entry };
    };
    if (this.blocked) {
      return wait('REJECT_DEPENDENCY', 'Сначала разрешите адрес предшествующей правки', [], this.blocked);
    }
    if (this.tokens.length >= this.R.limits.symbols) {
      return wait('REJECT_LIMIT', 'Лимит числа символов');
    }
    if (plans.length !== 1) {
      const choices = plans.map(p => ({ law: p.law, owner: p.owner, label: p.choice || p.role }));
      const denial = !plans.length && this.denials?.find(d => d.match(t.char));
      return wait(plans.length ? 'WAIT_ADDRESS' : denial ? 'REJECT_LIMIT' : 'REJECT_UNADDRESSED', plans.length ? 'Равноправные адреса' : denial?.reason || 'Нет совместимого предложения по этому адресу', choices);
    }
    const plan = plans[0];
    const conflict=this.enclosures.placementConflict(this,t,plan);
    if(conflict)return wait(conflict.outcome,conflict.reason,conflict.choices);
    const before = this.capture(), priorTrace = this.trace;
    this.tokens.push(t);
    const result = plan.apply(t);
    this.syncArgumentScopes();
    const occurrences = [...characters(this.top.root)].filter(p => p.id === t.id);
    const owners = [...walk(this.top.root)].filter(n => n.parts.some(p => isToken(p) && p.id === t.id));
    const failure = result?.reject || (occurrences.length !== 1 || owners.length !== 1 || owners[0].id !== t.owner || !t.role ? 'Предложение не разрешилось в единственное структурное размещение' : null) || this.resourceFailure();
    if (failure) {
      this.resume(before); this.trace = priorTrace; delete t.owner; delete t.role;
      return wait('REJECT_CONSTRAINT', failure);
    } else {
      entry.plan = { owner: t.owner, slot: t.role, anchor: address.anchor, level: address.level, law: plan.law };
      this.enclosures.recordPair(this,t); t.wasAccepted = true; t.placement = clone(entry.plan); entry.outcome = this.complete(this.top.root) ? 'COMPLETE' : 'WAIT_STRUCTURE';
    }
    this.trace.push(entry);
    return { admitted: true, token: t, entry };
  }
}
return {walk:module_0.walk, characters:module_0.characters, nodeText:module_0.nodeText, Assembler:Assembler};
})();
const module_5 = (()=>{
// A checkpoint is the complete execution graph BEFORE the next symbol:
// tree, scopes, vacancies, drafts and identities, never just the printed string.
// Snapshots are detached on both capture and restore. No parser or shortcut EDIT.
const functionIDs = new WeakMap();
let nextFunctionID = 0;
const registryKey = registry => JSON.stringify(registry, (_, value) => {
  if (typeof value !== 'function') return value;
  if (!functionIDs.has(value)) functionIDs.set(value, ++nextFunctionID);
  return `function:${functionIDs.get(value)}`;
});
const tokenKey = t => JSON.stringify([t.id, t.char, t.origin, t.cause, t.createdAt,
  t.choice, t.choiceOwner, t.hint, t.pairedWith, t.extension, !!t.wasAccepted]);
const matches = (a, b) => { for (let i = 0, n = Math.min(a.length, b.length); i < n; i++) if (a[i] !== b[i]) return false; return true; };

class AssemblyCache {
  constructor(create, { enabled = true, stride = 32, capacity = 24 } = {}) {
    this.create = create; this.enabled = enabled; this.stride = Math.max(1, stride);
    this.capacity = Math.max(2, capacity); this.entries = []; this.hot = null; this.registryStamp = null;
    this.stats = { builds: 0, hits: 0, executed: 0, reused: 0, invalidations: 0, last: null };
  }
  save(builder, periodic = false) {
    const size = builder.tokens.length;
    if (!size) return;
    const entry = { keys: builder.tokens.map(tokenKey), state: builder.capture() };
    if (!periodic) { this.hot = entry; return; }
    this.entries = this.entries.filter(e => e.keys.length !== size);
    this.entries.push(entry);
    if (this.entries.length >= this.capacity) this.entries.shift();
  }
  run(tokens, incoming, source, stamp, cause = incoming?.id || null) {
    if (stamp !== this.registryStamp) {
      if (this.registryStamp !== null) this.stats.invalidations++;
      this.entries = []; this.hot = null; this.registryStamp = stamp;
    }
    const keys = tokens.map(tokenKey), incomingAt = incoming ? tokens.findIndex(t => t.id === incoming.id) : tokens.length;
    const boundary = incomingAt < 0 ? 0 : incomingAt;
    let checkpoint = null;
    if (this.enabled) {
      this.entries = this.entries.filter(e => matches(e.keys, keys));
      if (this.hot && !matches(this.hot.keys, keys)) this.hot = null;
      for (const entry of [...this.entries, ...(this.hot ? [this.hot] : [])]) if (entry.keys.length <= boundary &&
        (!checkpoint || entry.keys.length > checkpoint.keys.length)) checkpoint = entry;
    }
    const builder = this.create();
    if (checkpoint) builder.resume(checkpoint.state);
    const start = checkpoint?.keys.length || 0;
    let admission = null, exact = true, executed = 0;
    for (let i = start; i < tokens.length; i++) {
      const token = tokens[i], step = builder.event(token, token.id === incoming?.id ? source : 'REPLAY', cause);
      executed++;
      if (token.id === incoming?.id) admission = step;
      exact &&= step.admitted || step.retained;
      if (this.enabled && exact && builder.tokens.length % this.stride === 0) this.save(builder, true);
    }
    if (this.enabled && exact) this.save(builder);
    const metric = { input: tokens.length, editIndex: boundary, checkpoint: start, replayed: executed,
      reused: start, hit: !!checkpoint };
    this.stats.builds++; this.stats.hits += Number(!!checkpoint); this.stats.executed += executed; this.stats.reused += start; this.stats.last = metric;
    return { builder, admission, cache: metric };
  }
  diagnostics() { return structuredClone({ ...this.stats, checkpoints: this.entries.length + Number(!!this.hot), capacity: this.capacity, stride: this.stride }); }
}
return {registryKey:registryKey, AssemblyCache:AssemblyCache};
})();
const module_6 = (()=>{
const {walk,characters,isToken,isNode,children,digits,hole}=module_0;
const {ChainBehavior}=module_1;

// The only owner of enclosure admission, competition, focus and cancellation.
// Registry predicates may describe a domain; none may select or commit a pair.
class EnclosureSystem {
  constructor(editor=null, registry=editor?.registry) { this.editor=editor; this.R=registry; this.indexCache=null; }
  clone(x) {return structuredClone(x);}
  full(b,tape) {return b.tokens.length===tape.length&&b.tokens.every((t,i)=>t.id===tape[i].id)&&(!tape.length||b.complete(b.top.root))&&!b.drafts.length&&!b.obligations().length;}
  addressKey(a) { return JSON.stringify([a.owner,a.slot,a.side,a.anchor]); }
  edge(t,side) { return {owner:t.owner,slot:t.role,anchor:t.id,side}; }
  draftEdge(id,side) { return {owner:`draft:${id}`,slot:'root',anchor:id,side}; }
  unique(as) { return [...new Map(as.map(a=>[this.addressKey(a),a])).values()]; }
  pairParts(n) { return {open:n?.parts.find(p=>isToken(p)&&p.role==='open'),close:n?.parts.findLast(p=>isToken(p)&&p.role==='close')}; }
  policy(n, optional=true) {
    return Object.values(this.R.enclosures).find(p=>p.kinds.includes(n?.kind)&&
      (!p.flag||n.meta[p.flag[0]]===p.flag[1])&&(!optional||!p.optional||n.meta.open));
  }
  familyOf(t) { return t?.enclosureFamily||Object.values(this.R.enclosures).find(p=>p.laws.includes(t?.placement?.law))?.family; }
  familyMatches(o,t,n) { return this.policy(n,false)?.family===o.family||this.familyOf(t)===o.family; }
  symbols(p) { return p.symbols==='groups'?this.R.groups:p.symbols==='indices'?Object.fromEntries(Object.entries(this.R.groups).filter(([c])=>c==='['||c==='{')):p.symbols; }
  boundaryMatch(type,side,glyph,opening=null) {
    const p=Object.values(this.R.enclosures).find(p=>p.kinds.includes(type));if(!p)return false;
    if(side==='separator')return p.separators?.includes(glyph)||false;
    const map=this.symbols(p);return side==='open'?Object.hasOwn(map,glyph):opening?map[opening]===glyph:Object.values(map).includes(glyph);
  }
  orientation(glyph) {
    const roles=new Set(),families=[];
    for(const p of Object.values(this.R.enclosures)) {const symbols=this.symbols(p),sides=[];
      if(Object.hasOwn(symbols,glyph)){roles.add('open');sides.push('open');}
      if(Object.values(symbols).includes(glyph)){roles.add('close');sides.push('close');}
      if(sides.length)families.push({family:p.family,domain:p.domain,sides});
    }
    return {kind:roles.size===2?'bidirectional':roles.has('open')?'right':roles.has('close')?'left':null,roles:[...roles],families};
  }
  bodyEdges(index,n) {const {open,close}=this.pairParts(n);return index.members(n).flatMap(id=>{const t=index.tokens.get(id);return [...(id===open?.id?[]:[this.edge(t,'left')]),...(id===close?.id?[]:[this.edge(t,'right')])];});}
  area(owner,addresses,region='body') {return {owner,slot:'body',region,members:[...new Set(addresses.map(a=>a.anchor))],omit:[...new Set(addresses.map(a=>a.anchor))].flatMap(id=>['left','right'].filter(side=>!addresses.some(a=>a.anchor===id&&a.side===side)).map(side=>({anchor:id,side})))};}
  zone(kind,addresses,areas=[],basis=[]) {return {kind,addresses:this.unique(addresses),areas:areas.filter(a=>a.members.length),basis};}
  matchesArea(a,c) {return a.owner===c.owner&&a.slot===c.slot&&a.region===c.region&&(a.members.includes(c.anchor)||c.path?.some(id=>a.members.includes(id)))&&!a.omit.some(x=>x.anchor===c.anchor&&x.side===c.side);}
  contains(i,address) {const contacts=address.contacts||[address],keys=new Set(contacts.map(a=>this.addressKey(a)));return i.zone.addresses.some(a=>keys.has(this.addressKey(a)))||i.zone.areas.some(a=>contacts.some(c=>this.matchesArea(a,c)));}
  competition(o,context,editor) {
    const {index,at,left,right}=context,opposite=o.side==='open'?'close':'open';
    if(!['open','close'].includes(o.side))return {found:null,contest:null};
    const frontier=index.map.filter(m=>m.id!==context.root&&(o.side==='open'?m.start>=at:m.end<=at));
    if(o.side==='close')frontier.reverse();
    for(const m of frontier) {
      if(m.token.origin==='AUTO'||m.token.char!==o.partner)continue;
      const roles=m.token.role?[m.token.role]:this.orientation(m.token.char).roles;if(!roles.includes(opposite))continue;
      const n=index.nodes.get(m.token.owner)||index.nodes.get(o.scope);if(!n)continue;
      if(m.token.owner&&!this.familyMatches(o,m.token,n))continue;
      const p=this.R.enclosures[o.family];if(!p||!this.boundaryMatch(o.type,opposite,m.token.char,o.side==='open'?editor.tokens.find(t=>t.id===context.root)?.char:null))continue;
      const ids=index.members(n),{open,close}=this.pairParts(n),opening=index.byID.get(open?.id),closing=index.byID.get(close?.id);
      if(open?.origin==='AUTO'||close?.origin==='AUTO')continue;
      const isC=[...walk(editor.tree)].some(c=>c.id===n.id),inside=opening&&closing&&at>opening.start&&at<=closing.start;
      const pathRelated=!m.token.owner||n.id===o.scope||index.paths.get(m.id)?.includes(o.scope)||index.parents.get(o.scope)===n.id||context.levels.find(l=>l.owner===o.scope)?.members.some(id=>ids.includes(id));
      const touches=ids.includes(left?.id)||ids.includes(right?.id),adjacent=o.side==='open'?right?.id===ids[0]:left?.id===ids.at(-1);
      if(opening&&closing&&!inside&&!ids.includes(context.root)&&!isC)continue;
      if(!pathRelated||m.token.owner&&!(touches||adjacent))continue;
      return {found:{token:m.token,node:n,proof:{scope:o.scope,level:o.level,path:index.paths.get(m.id)||[],direction:o.side}},contest:isC&&opening&&closing?n:null};
    }
    return {found:null,contest:null};
  }
  pairs(builder,requireFull=true) {
    const tokens=new Map(builder.tokens.map(t=>[t.id,t])),positions=new Map(builder.tokens.map((t,i)=>[t.id,i])),pairs=[],used=new Set();
    for(const n of walk(builder.top.root)) {
      const p=this.policy(n);if(!p)continue;const opens=n.parts.filter(t=>isToken(t)&&t.role==='open'),closes=n.parts.filter(t=>isToken(t)&&t.role==='close');
      if(opens.length!==1||closes.length!==1){if(requireFull)return null;continue;}
      const a=opens[0],b=closes[0];if(used.has(a.id)||used.has(b.id)||!tokens.has(a.id)||!tokens.has(b.id)||positions.get(a.id)>=positions.get(b.id))return null;
      if(!this.boundaryMatch(n.kind,'close',b.char,a.char)||a.owner!==n.id||b.owner!==n.id||a.pairedWith!==b.id||b.pairedWith!==a.id)return null;
      const domain=p.domain==='expression-or-collection'?n.kind:p.domain;
      used.add(a.id);used.add(b.id);pairs.push({candidate:b.id,partner:a.id,open:a.id,close:b.id,family:p.family,domain,type:n.kind,level:{domain,owner:n.id,virtual:false},scope:n.id,left:positions.get(a.id),right:positions.get(b.id)});
    }
    const stack=[];for(const p of [...pairs].sort((a,b)=>a.left-b.left)){while(stack.length&&p.left>stack.at(-1).right)stack.pop();if(stack.length&&p.right>stack.at(-1).right)return null;stack.push(p);}
    if(requireFull&&builder.tokens.some(t=>['open','close'].includes(t.role)&&!used.has(t.id)))return null;
    return pairs;
  }
  recordPair(assembler,t) {
    if(!['open','close'].includes(t.role))return;
    const n=[...walk(assembler.top.root)].find(n=>n.id===t.owner),p=this.policy(n,false);if(!p)return;
    t.enclosureFamily=p.family;const {open,close}=this.pairParts(n);
    n.meta.enclosure={family:p.family,open:open?.id||null,close:close?.id||null};
    if(open&&close){open.pairedWith=close.id;close.pairedWith=open.id;open.enclosureFamily=close.enclosureFamily=p.family;}
  }
  boundaryComplete(n) {const p=this.policy(n);if(!p)return true;const {open,close}=this.pairParts(n);return !!open&&!!close&&this.boundaryMatch(n.kind,'close',close.char,open.char);}
  placementConflict(assembler,t,plan) {
    if(plan.role!=='close')return null;
    const node=[...walk(assembler.top.root)].find(n=>n.id===plan.owner),{open}=this.pairParts(node);
    if(open&&t.pairedWith&&t.pairedWith!==open.id&&!(t.choice===plan.law&&t.choiceOwner===plan.owner))return {outcome:'WAIT_REPAIR',reason:'Перепаривание требует выбора общей гипотезы',choices:[{law:plan.law,owner:plan.owner,label:'Связать с этой стороной'}]};
    return null;
  }
  boundaryObligations(n) {const p=this.policy(n);if(!p)return [];const {open,close}=this.pairParts(n);return open&&!close?[{kind:'pair',owner:n.id,causes:[open.id],ids:[...characters(n)].map(t=>t.id),zone:'node',reason:`Ожидается парная сторона: ${p.label}`}]:[];}
  signature(builder) {const tree=n=>({kind:n.kind,id:n.id,operator:n.meta.operator,comparison:n.meta.comparison,parts:n.parts.map(p=>isNode(p)?tree(p):p.char?{id:p.id,char:p.char,role:p.role}:p)});return JSON.stringify({tree:tree(builder.top.root),pairs:this.pairs(builder)});}
  resolutions(editor,r) {
    const complete=new Map();for(const v of r.complete){const bindings=this.confirmationBindings(editor,v.builder);if(bindings!==null)complete.set(this.signature(v.builder),{...v,pairPlan:bindings});}return [...complete.values()];
  }
  confirmationBindings(editor,builder) {
    // A whole matching is one result. Two compatible edges are not two choices.
    const pairs=this.pairs(builder);if(!pairs)return null;
    for(const t of editor.confirmed.tokens.filter(t=>t.origin==='AUTO'&&t.pairedWith)) {
      const next=builder.tokens.find(v=>v.id===t.id);if(next&&builder.tokens.some(v=>v.id===t.pairedWith)&&next.pairedWith!==t.pairedWith)return null;
    }
    return pairs;
  }
  close(assembler,node,t) {assembler.append(t,node,'close');node.meta.closed=true;node.meta.close=t.id;assembler.stack.pop();}
  inheritedOffers(assembler,out) {
    const f=assembler.frame,p=Object.values(this.R.enclosures).find(p=>p.frame===f.frameKind&&p.inheritParent);
    if(!p||f.node.meta.open||!p.contentPresent(f.node))return;
    const denials=assembler.denials;assembler.stack.pop();const offers=assembler.offers();assembler.stack.push(f);assembler.denials=[...denials,...assembler.denials];
    for(const o of offers)if(!p.inheritedExclusions.includes(o.law))out.push({...o,ascends:true,apply:t=>{assembler.stack.pop();return o.apply(t);}});
  }
  choose(editor,event) {
    const d=editor.drafts.find(d=>d.root===event.id),choice=d?.choices.find(c=>c.law===event.law&&(!event.owner||c.owner===event.owner));
    if(d&&choice){d.token.choice=choice.law;d.token.choiceOwner=choice.owner;editor.tokens=editor.tokens.map(t=>t.id===d.root?d.token:t);d.selected=choice;editor.journal.push({type:'DRAFT_INTERPRET',root:d.root,zones:this.zonesOf(d),reason:'EXPLICIT_ADDRESS',active:choice});this.refresh(editor);}
    return editor.view();
  }
  assemblyOffers(assembler) {
    const out=[],R=this.R,f=assembler.frame,last=f.last,add=(...a)=>assembler.offer(out,...a),future=kind=>({id:`new:${kind}:${f.target?.id||f.exp?.id}`,kind});
    for(const p of Object.values(R.enclosures)) {
      if(p.frame===f.frameKind) {
        const n=p.family==='group'?f.root:f.node,{open}=this.pairParts(n);
        if(open&&(p.family!=='module'||!f.expecting))add(p.closeLaw,n,'close',this.symbols(p)[open.char],c=>this.boundaryMatch(n.kind,'close',c,open.char),t=>this.close(assembler,n,t),p.family==='group'?{proposerKind:'union'}:{});
      }
    }
    if(f.frameKind==='indices') {const n=f.node,item=n.meta.items.at(-1);if(!item.ids.length&&!n.meta.open&&n.meta.items.length===1)add('indices.open',n,'open','[ или {',c=>this.boundaryMatch('index_list','open',c),t=>{n.meta.open=t.id;n.meta.closeGlyph=R.groups[t.char];assembler.append(t,n,'open');});return out;}
    if(f.frameKind==='period')return out;
    if(last?.kind==='number'&&!f.expecting) {const frac=children(last).find(n=>n.kind==='fractional');if(frac&&!children(frac).some(n=>n.kind==='periodic'))add('number.period',frac,'periodic','(',c=>this.boundaryMatch('periodic','open',c),t=>{const n=assembler.make('periodic',t.id);assembler.append(t,n,'open');frac.parts.push(n);assembler.stack.push({frameKind:'period',node:n,parent:f,exp:f.exp,number:last});});}
    if(last?.kind==='variable'&&!last.meta.indexed&&!f.expecting)add('variable.call',last,'argument_list','(',c=>this.boundaryMatch('argument_list','open',c),t=>this.startCall(assembler,f,last,t));
    if(f.expecting)for(const family of ['group','module']){const p=R.enclosures[family];add(p.openLaw,future(p.kinds[0]),'operand',Object.keys(this.symbols(p)).join(' '),c=>this.boundaryMatch(p.kinds[0],'open',c),t=>family==='group'?this.startGroup(assembler,f,t):this.startModule(assembler,f,t));}
    return out;
  }
  autoClose(editor) {
    if(!editor.drafts.length||editor.pending||editor.drafts.some(d=>d.interpretations.some(i=>i.mode==='outside')))return false;
    const b=editor.candidateBuilder,f=b.frame,p=Object.values(this.R.enclosures).find(p=>p.frame===f.frameKind&&p.autoKey&&this.R.auto[p.autoKey]);if(!p)return false;
    const n=f.node,{open}=this.pairParts(n);if(!open)return false;
    const ready=p.autoRequires==='digits'?digits(n).length>0:!f.expecting&&b.complete(f.root);if(!ready)return false;
    const glyph=this.symbols(p)[open.char],key=`${open.id}:${glyph}`;if(editor._autoAttempted.has(key))return false;editor._autoAttempted.add(key);
    const last=[...characters(n)].at(-1),at=editor.projection().map.find(m=>m.id===last?.id)?.end??editor.caret,before=editor.tokens.length;
    this.edit(editor,at,at,glyph,'AUTO',open.id);editor.journal.push({type:'AUTO',char:glyph,position:at,cause:open.id});return editor.tokens.length>before;
  }
  blockingDraft(editor) {return editor.drafts.find(d=>this.orientation(d.token.char).kind)||[...editor.drafts].reverse().find(d=>d.blocking)||editor.drafts.at(-1);}
  zonesOf(d) {return structuredClone(d.zones||[]);}
  withdraw(editor,root,reason='EXIT_ZONE') {
    const d=editor.drafts.find(d=>d.root===root);if(!d)return;
    if(editor.rollback){const before=editor.rollback.before;editor.restore(before);editor.journal.push({type:'RESOLVE_FOCUS',outcome:'ROLLBACK',reason});return;}
    const old=editor.projection(),removed=old.map.find(t=>t.id===root);editor.tokens=editor.tokens.filter(t=>t.id!==root);editor.drafts=editor.drafts.filter(d=>d.root!==root);
    editor.journal.push({type:'DRAFT_DECAY',root,displayCandidate:d.interpretations.find(i=>i.id===d.active)?.displayCandidate,zones:this.zonesOf(d),reason});
    if(removed&&editor.caret>removed.start)editor.caret=Math.max(removed.start,editor.caret-d.token.char.length);editor.selectionEnd=editor.caret;editor.revision++;
    if(!editor.drafts.length&&editor.rollback?.cause==='replacement')editor.restore(editor.rollback.before);
    else {const r=this.evaluate(editor,editor.tokens);this.refresh(editor,true,r);}editor.settleConfirmation();
  }
  focus(editor,position=editor.caret,hint=null,exit=false) {
    editor._autoAttempted=new Set();const old=editor.projection(),anchor=old.map.find(t=>t.start>=position)?.id||null;
    const address=this.structuralAddress(editor,position,hint);editor.focusHint=hint||null;
    for(const d of editor.drafts){const active=this.activate(d,address);if(active!==d.active){d.active=active;editor.journal.push({type:'DRAFT_INTERPRET',root:d.root,active,zones:this.zonesOf(d),reason:'FOCUS_ZONE'});}}
    const leaving=()=>editor.drafts.filter(d=>!this.inZone(d,address).length);
    if(!exit&&!leaving().length&&editor.drafts.length&&!editor.interpretationOverflow){const complete=this.resolutions(editor,{complete:editor._completeCandidates||[]});if(complete.length===1)editor.adopt(complete[0].builder,'focus-interpretation');}
    if(editor.rollback&&(exit||leaving().length)){const before=editor.rollback.before;editor.restore(before);editor.journal.push({type:'RESOLVE_FOCUS',outcome:'ROLLBACK'});}
    else if(exit||leaving().length){let rounds=0;while(editor.drafts.length&&rounds++<this.R.limits.symbols){if(!exit&&!leaving().length)break;
      // Several complete readings of unchanged boundaries require a real choice.
      if((editor._completeCandidates||[]).length>1)break;
      if(this.autoClose(editor))continue;const d=exit?this.blockingDraft(editor):leaving().find(d=>this.orientation(d.token.char).kind)||leaving().at(-1);if(!d)break;this.withdraw(editor,d.root,exit?'BLUR':'EXIT_ZONE');
    }}
    const now=editor.projection(),anchored=now.map.find(t=>t.id===anchor);editor.caret=anchored?anchored.start:Math.min(position,now.text.length);editor.selectionEnd=editor.caret;editor.settleConfirmation();return editor.view();
  }
  refresh(editor,commit=true,evaluated=null) {const r=evaluated||this.evaluate(editor,editor.tokens);this.rebuildZones(editor,r);const resolved=this.resolutions(editor,r);if(commit&&resolved.length===1&&!editor.interpretationOverflow)editor.adopt(resolved[0].builder,'draft-resolution');editor.settleConfirmation();return r;}

structuralIndex(editor,tape=editor.tokens,candidate=editor.candidateBuilder) {
  const stamp=editor.drafts.map(d=>d.root).join(','); const cached=this.indexCache; if(cached&&cached.tape===tape&&cached.candidate===candidate&&cached.tree===editor.tree&&cached.stamp===stamp)return cached.value;
  const nodes=new Map(),parents=new Map(),paths=new Map(),contactPaths=new Map(),tokens=new Map(),visible=new Set(tape.map(t=>t.id));
  const visit=(n,path=[])=>{
    if(!isNode(n))return;nodes.set(n.id,n);parents.set(n.id,path.at(-1)||null);
    for(const p of n.parts)if(isToken(p)&&visible.has(p.id)){
      const current=[...path,n.id];tokens.set(p.id,p);paths.set(p.id,current);
      contactPaths.set(p.id,[...(contactPaths.get(p.id)||[]),current]);
    }
    else if(isNode(p))visit(p,[...path,n.id]);
  };
  if(candidate)visit(candidate.top.root);visit(editor.tree);
  let offset=0;const map=tape.map(t=>{const start=offset;offset+=t.char.length;return {id:t.id,start,end:offset,token:tokens.get(t.id)||t,path:paths.get(t.id)||[],paths:contactPaths.get(t.id)||[]};});
  const byID=new Map(map.map(m=>[m.id,m]));
  const memberCache=new WeakMap();const members=n=>{if(!memberCache.has(n))memberCache.set(n,[...characters(n)].filter(t=>visible.has(t.id)).map(t=>t.id));return memberCache.get(n);};
  const value={nodes,parents,paths,contactPaths,tokens,map,byID,members,addressCache:new Map()};this.indexCache={tape,candidate,tree:editor.tree,stamp,value};return value;
}

structuralAddress(editor,position,hint=null) {
  const index=this.structuralIndex(editor),{map,nodes}=index,live=new Set(editor.drafts.map(d=>d.root));
  const contactKey=JSON.stringify([position,hint]);if(index.addressCache.has(contactKey))return index.addressCache.get(contactKey);
  const left=map.findLast(m=>m.end<=position),right=map.find(m=>m.start>=position),inside=map.find(m=>m.start<position&&m.end>position);
  const direct=(m,side)=>live.has(m.id)?this.draftEdge(m.id,side):this.edge(m.token,side);
  const immediate=inside?[direct(inside,'inside')]:[...(left?[direct(left,'right')]:[]),...(right?[direct(right,'left')]:[])];
  const contacts=[...immediate];
  for(const [m,side] of inside?[[inside,'inside']]:[[left,'right'],[right,'left']])if(m)for(const path of m.paths)for(const owner of path) {
    const n=nodes.get(owner),{open,close}=this.pairParts(n);
    const outside=open?.id===m.id&&side==='left'||close?.id===m.id&&side==='right';
    const child=path[path.indexOf(owner)+1],slot=child?nodes.get(child)?.kind:m.token.role;
    contacts.push({owner,slot:'body',side,anchor:m.id,region:outside?'outside':'body',member:child||m.id,path:path.slice(path.indexOf(owner)+1),via:slot,level:path.indexOf(owner)});
  }
  if(!contacts.length)contacts.push({owner:editor.tree.id,slot:'body',side:'inside',anchor:null,region:'body',path:[],level:0});
  // A click on an explicit block chooses its actual level; a text caret retains
  // every competent contact until an alternative supplies a region to match it.
  const matching=hint?.owner?contacts.filter(a=>a.owner===hint.owner):[];
  const scoped=[...new Map((matching.length?matching:contacts).map(a=>[JSON.stringify(a),a])).values()];
  const result={...scoped[0],contacts:scoped,immediate,level:(inside||left||right)?.path.length||0,
    offset:inside?position-inside.start:0,touching:[...new Set(contacts.map(a=>a.owner))]};
  index.addressCache.set(contactKey,result);return result;
}

partnershipContext(editor,at,{tape=editor.tokens,candidate=editor.candidateBuilder,root=null,addressed=[]}={}) {
  const index=this.structuralIndex(editor,tape,candidate),map=index.map.filter(m=>m.id!==root);
  const left=map.findLast(m=>m.end<=at),right=map.find(m=>m.start>=at),near=new Set([...(left?.paths.flat()||[]),...(right?.paths.flat()||[])]);
  const levels=[];
  const parentChain=id=>{const out=[];for(let p=index.parents.get(id);p;p=index.parents.get(p))out.push(index.nodes.get(p));return out;};
  for(const n of index.nodes.values()) {
    const ids=index.members(n).filter(id=>id!==root),first=index.byID.get(ids[0]),last=index.byID.get(ids.at(-1));
    if(ids.length&&!near.has(n.id)&&!ids.includes(left?.id)&&!ids.includes(right?.id))continue;
    if(!ids.length&&n.id!==editor.tree.id&&!near.has(n.id))continue;
    const ancestors=parentChain(n.id),collectionAllowed=ancestors.every(p=>p.kind==='collection'||p.kind==='expression'&&p.id===editor.tree.id);
    const before=!first||at<=first.start,after=!!last&&at>=last.end;
    const actualGroup=n.meta.grouped||n.kind==='argument_list'||n.kind==='periodic'||n.kind==='index_list'&&n.meta.open||n.kind==='unod'&&n.meta.position==='circumfix';
    const toks=ids.map(id=>index.tokens.get(id)||tape.find(t=>t.id===id));
    const callable=left?.path.some(id=>{const p=index.nodes.get(id);return p?.kind==='variable'&&!p.meta.indexed&&index.members(p).at(-1)===left.id;});
    levels.push({owner:n.id,node:n,level:ancestors.length,members:ids,tokens:toks,collectionAllowed,
      collectionBody:n.kind==='expression'&&n.parts.some(p=>['relation','collection'].includes(p.kind)),
      before,after,openReachable:before||actualGroup&&!after,
      numericPrefix:after&&['integer','fractional','number'].includes(n.kind),callablePrefix:!!callable&&after,
      indexPrefix:n.kind==='index_list'&&!n.meta.open});
  }
  const gapOwner=`gap:${root||left?.id||right?.id||editor.tree.id}`;
  levels.push({owner:gapOwner,node:{id:gapOwner,kind:'vacancy',parts:[],meta:{}},level:Math.min(left?.path.length||0,right?.path.length||0),
    members:[],tokens:[],collectionAllowed:false,openReachable:addressed.some(o=>['group.open','module.open'].includes(o.law)),
    numericPrefix:false,callablePrefix:false,indexPrefix:false});
  return {index,levels,left,right,at,root,addressed};
}

boundaryProfile(R,glyph,context) {
  const offers=this.draftPartners(glyph,context);
  return {eligible:!!offers.length,open:offers.some(o=>o.side==='open'),close:offers.some(o=>o.side==='close'),
    module:offers.some(o=>o.family==='module'),separator:offers.some(o=>o.side==='separator'),offers};
}

buildInterpretations(editor,draft,at,addressed=[],context=null) {
  context ||= this.partnershipContext(editor,at,{root:draft.root,addressed});
  const {index,left,right}=context,profile=this.boundaryProfile(editor.registry,draft.token.char,context),rootEdges=['left','right'].map(side=>this.draftEdge(draft.root,side));
  const leftPath=left?.path||[],rightPath=right?.path||[];
  draft.presentationOwner=leftPath.filter(id=>rightPath.includes(id)&&[...walk(editor.tree)].some(n=>n.id===id)).at(-1)||editor.tree.id;
  const interpretations=[],seen=new Map();
  const proposals=profile.offers.map(o=>({...o,...this.competition(o,context,editor)}));
  draft.potentialOffers=profile.offers;
  const concrete=proposals.filter(o=>o.found);
  for(const o of proposals) {
    const partner=o.found?.token,contest=o.contest,n=contest||o.found?.node||index.nodes.get(o.scope);
    // Same partner reached through several paths is one alternative, with all
    // its reachable levels retained. Equal different partners stay alternatives.
    const key=JSON.stringify([o.family,o.type,partner?.id||null,o.scope,o.law,o.side]);
    if(seen.has(key)){for(const i of seen.get(key))i.possibleLevels=[...new Set([...i.possibleLevels,o.level,draft.level])];continue;}
    const basis=[...addressed.map(p=>({...p,source:'addressed-offer'})),{...o,found:undefined,contest:undefined}];
    const common={owner:n?.id||o.scope,scope:n?.id||o.scope,type:o.type,pairFamily:o.family,law:o.law,role:o.side,
      partner:partner?.id||null,partnerGlyph:o.partner,requires:o.requires,possibleLevels:[...new Set([draft.level,o.level])],
      reason:'Предложение исполняемого закона на достижимом структурном уровне'};
    const created=[];
    const add=(mode,displayCandidate,addresses,areas,binding=null)=>{
      const i={...common,id:`${draft.root}:${o.family}:${o.type}:${partner?.id||o.scope}:${o.side}:${mode}`,mode,displayCandidate,binding,
        zone:this.zone(mode,addresses,areas,basis)};interpretations.push(i);created.push(i);
    };
    if(contest&&['open','close'].includes(o.side)) {
      const {open,close}=this.pairParts(contest),opening=index.byID.get(open.id),closing=index.byID.get(close.id);
      const enteredInside=at>opening.start&&at<=closing.start,all=this.bodyEdges(index,contest).filter(a=>a.anchor!==draft.root);
      const before=new Set(index.map.filter(m=>m.id!==draft.root&&m.end<=at).map(m=>m.id));
      const forward=all.filter(a=>o.side==='open'?!before.has(a.anchor):before.has(a.anchor));
      const backward=all.filter(a=>!forward.includes(a));
      const same=o.side==='open'?open:close,opposite=o.side==='open'?close:open;
      const ownBinding=partner?{candidate:draft.root,partner:partner.id}:null;
      if(enteredInside) {
        const insideRoot=this.draftEdge(draft.root,o.side==='open'?'right':'left'),outsideRoot=this.draftEdge(draft.root,o.side==='open'?'left':'right');
        add('inside',draft.root,[insideRoot],[this.area(contest.id,forward)],ownBinding);
        add('outside',same.id,[outsideRoot],[this.area(contest.id,backward)],{candidate:same.id,partner:opposite.id});
      } else {
        add('inside',opposite.id,[],[this.area(contest.id,all)],{candidate:opposite.id,partner:same.id});
        const outer=[this.edge(open,'left'),this.edge(close,'right')];
        add('outside',draft.root,rootEdges,[this.area(contest.id,outer,'outside')],null);
      }
    } else {
      const members=(o.found?index.members(n):o.members||[]).filter(id=>id!==draft.root),directional=members.filter(id=>{const m=index.byID.get(id);return m&&(o.side==='separator'||(o.side==='open'?m.start>=at:m.end<=at));});
      // A future proposal never expands past a concrete competing enclosure.
      const capture=concrete.find(c=>c.contest)?.contest;
      const allowed=capture?directional.filter(id=>index.members(capture).includes(id)):directional;
      const addresses=allowed.flatMap(id=>{const t=index.tokens.get(id);return [this.edge(t,'left'),this.edge(t,'right')];});
      add('inside',draft.root,rootEdges,n?[this.area(n.id,addresses)]:[],partner?{candidate:draft.root,partner:partner.id}:null);
    }
    if(contest){const shared=[draft.token,...Object.values(this.pairParts(contest))].filter(t=>t&&index.byID.has(t.id));for(const i of created)i.zone.addresses=this.unique([...i.zone.addresses,...shared.flatMap(t=>[this.edge(t,'left'),this.edge(t,'right')])]);}
    seen.set(key,created);
  }
  const unrepresented=addressed.filter(o=>!profile.offers.some(p=>p.law===o.law));
  if(!interpretations.length||profile.separator&&unrepresented.length) {
    const basis=addressed.map(o=>({...o,source:'addressed-offer'}));
    for(const o of interpretations.length?unrepresented:addressed.length?addressed:[{law:'continuation',owner:draft.address?.owner,role:'continuation'}])interpretations.push({
      id:`${draft.root}:${o.law}:${o.owner}`,owner:o.owner,law:o.law,role:o.role,displayCandidate:draft.root,possibleLevels:[draft.level],
      zone:this.zone('continuation',[...rootEdges,...(left?[this.edge(left.token,'right')]:[])],[],basis)});
  }
  return interpretations;
}

logicalZones(draft) {
  const kinds=draft.interpretations.some(i=>i.mode==='outside')?['inside','outside']:[...new Set(draft.interpretations.map(i=>i.zone.kind))];
  return kinds.map(kind=>{const options=draft.interpretations.filter(i=>i.zone.kind===kind);return {kind,
    alternatives:options.map(i=>i.id),addresses:this.unique(options.flatMap(i=>i.zone.addresses)),areas:options.flatMap(i=>i.zone.areas),basis:options.flatMap(i=>i.zone.basis)};});
}

extendZones(editor) {
  const {drafts,tokens,candidateBuilder}=editor,index=this.structuralIndex(editor,tokens,candidateBuilder),live=new Set(tokens.map(t=>t.id));
  const allObligations=candidateBuilder.obligations();
  const candidatePaths=new Map();
  const candidateNodes=new Map(),candidateParents=new Map();
  const visit=(n,path=[])=>{candidateNodes.set(n.id,n);candidateParents.set(n.id,path.at(-1));for(const p of n.parts)if(isToken(p))candidatePaths.set(p.id,[...path,n.id]);else if(isNode(p))visit(p,[...path,n.id]);};visit(candidateBuilder.top.root);
  const causeScopes=parent=>{
    if(parent.tentative?.role!=='open')return [];
    const owner=parent.tentative.owner,kind=candidateNodes.get(owner)?.kind,scopes=[owner];
    let host=candidateParents.get(owner);
    if(['argument_list','index_list','periodic'].includes(kind))while(host) {
      const n=candidateNodes.get(host);if(!['function','variable','fractional','number'].includes(n?.kind))break;
      scopes.push(host);host=candidateParents.get(host);
    }
    return scopes;
  };
  for(const d of drafts) {
    const own=candidateBuilder.tokens.find(t=>t.id===d.root),ownPath=candidatePaths.get(d.root)||[];
    const obligations=allObligations.filter(o=>o.causes.includes(d.root));
    const causes=obligations.map(o=>o.owner);
    d.structuralDependencies=drafts.filter(parent=>parent.root!==d.root&&(
      allObligations.some(o=>o.causes.includes(parent.root)&&ownPath.includes(o.owner))||
      causeScopes(parent).some(owner=>ownPath.includes(owner)))).map(p=>p.root);
    for(const i of d.interpretations) {
      i.zone.addresses=i.zone.addresses.filter(a=>!a.owner?.startsWith('draft:')||live.has(a.anchor));
      const owners=[...causes,...(own?.role==='open'?[own.owner]:[])];
      const continuation=drafts.filter(other=>other.root!==d.root&&owners.some(owner=>candidatePaths.get(other.root)?.includes(owner))&&
        (!i.partner||!index.byID.get(i.partner)||index.byID.get(other.root)?.start<=index.byID.get(i.partner).start)&&
        this.contains(i,this.structuralAddress(editor,index.byID.get(other.root)?.start ?? editor.caret)));
      i.zone.dependents=continuation.map(t=>t.root);
      i.zone.addresses=this.unique([...i.zone.addresses,...continuation.flatMap(t=>['left','right'].map(side=>this.draftEdge(t.root,side)))]);
    }
  }
  // Only material structurally owned by an unresolved ancestor inherits that
  // ancestor's focus region. Unrelated drafts never lend each other a zone.
  const byRoot=new Map(drafts.map(d=>[d.root,d])),areaKeys=new WeakMap();
  const areaKey=a=>{if(!areaKeys.has(a))areaKeys.set(a,JSON.stringify(a));return areaKeys.get(a);};
  for(const d of drafts){
    const pending=[...d.structuralDependencies],visited=new Set(),addresses=new Map(),areas=new Map();
    while(pending.length){const root=pending.pop();if(root===d.root||visited.has(root))continue;visited.add(root);const parent=byRoot.get(root);if(!parent)continue;pending.push(...parent.structuralDependencies);
      for(const p of parent.interpretations){for(const a of p.zone.addresses)addresses.set(this.addressKey(a),a);for(const a of p.zone.areas)areas.set(areaKey(a),a);}
    }
    for(const i of d.interpretations)if(!i.mode){i.zone.addresses=this.unique([...i.zone.addresses,...addresses.values()]);i.zone.areas=[...new Map([...i.zone.areas,...areas.values()].map(a=>[areaKey(a),a])).values()];}
  }
  for(const d of drafts)d.zones=this.logicalZones(d);
}

inZone(draft,address) {
  return draft.interpretations.filter(i=>this.contains(i,address));
}

activate(draft,address) {
  const options=this.inZone(draft,address);draft.activeOptions=options.map(i=>i.id);
  const modes=[...new Set(options.map(i=>i.mode).filter(Boolean))];draft.activeZone=modes.length===1?modes[0]:null;
  const keys=new Set(options.map(i=>JSON.stringify([i.mode,i.displayCandidate,i.binding,i.pairFamily,i.type])));
  if(keys.size!==1){draft.displayCandidateId=draft.mutationKind==='delete'?draft.root:null;draft.potentialPartnerId=null;draft.pairAlternative=null;return null;}
  const active=options.find(i=>i.id===draft.active)?.id||options[0]?.id||null,chosen=options.find(i=>i.id===active);draft.displayCandidateId=chosen?.displayCandidate||null;draft.potentialPartnerId=chosen?.partner||null;draft.pairAlternative=chosen?.binding||null;return active;
}

enclosureOffers(level) {
    const R=this.R,out=[],n=level.node,kind=n.kind,empty=!level.tokens.length;
    const add=(type,family,side,law,requires=[])=>out.push({type,family,side,law,
      owner:level.owner,scope:level.owner,level:level.level,actual:kind===type,
      requires,conditions:{content:true,reachable:true},members:level.members});
    const math=['expression','binod','unod','number','variable','function'].includes(kind)&&
      !(kind==='expression'&&n.meta.grouped&&level.collectionBody);
    if(math||kind==='vacancy')for(const side of ['open','close']) {
      if(side==='open'&&!level.openReachable)continue;
      add('expression','group',side,`group.${side}`,kind==='expression'&&n.meta.grouped?[]:[side==='open'?'closing-side':'opening-side',...(empty?['operand']:[])]);
    }
    if(level.collectionAllowed&&['relation','collection'].includes(kind))for(const side of ['open','close']) {
      if(side==='open'&&!level.openReachable)continue;
      add('collection','group',side,`group.${side}`,n.meta.grouped?[]:[side==='open'?'closing-side':'opening-side']);
    }
    if(kind==='periodic'||(['integer','fractional'].includes(kind)&&level.tokens.every(t=>R.alphabets.digit(t.char)))||kind==='vacancy') {
      if(level.tokens.length<=R.limits.digits)for(const side of ['open','close']) {
        if(side==='open'&&kind!=='periodic'&&!level.numericPrefix)continue;
        add('periodic','period',side,side==='open'?'number.period':'period.close',kind==='periodic'?[]:
          [...(kind==='integer'||kind==='vacancy'?['fractional-parent','decimal-side']:[]),side==='open'?'period-digits-and-close':'opening-side',...(empty?['period-digits']:[])]);
      }
    }
    if(kind==='argument_list'||math||kind==='vacancy')for(const side of ['open','close']) {
      if(side==='open'&&kind!=='argument_list'&&!level.callablePrefix)continue;
      add('argument_list','arguments',side,side==='open'?'variable.call':'arguments.close',kind==='argument_list'?[]:
        [...(level.callablePrefix?[]:['function-name']),side==='open'?'argument-and-close':'opening-side',...(empty?['argument']:[])]);
    }
    if(kind==='index_list'||['integer','variable_base','vacancy'].includes(kind)&&level.tokens.every(t=>R.alphabets.index(t.char))&&level.tokens.length<=R.limits.index)
      for(const side of ['open','close']) {
        if(side==='open'&&kind!=='index_list'&&!level.indexPrefix)continue;
        add('index_list','indices',side,`indices.${side}`,kind==='index_list'?[]:['variable-base','index-base-separator',side==='open'?'index-and-close':'opening-side',...(empty?['index']:[])]);
      }
    if(kind==='unod'&&n.meta.position==='circumfix'||math||kind==='vacancy')for(const side of ['open','close']) {
      if(side==='open'&&!level.openReachable)continue;
      add('unod','module',side,`module.${side}`,kind==='unod'&&n.meta.position==='circumfix'?[]:[side==='open'?'operand-and-close':'opening-side']);
    }
    if(kind==='argument_list')out.push({type:kind,family:'arguments',side:'separator',law:'arguments.separator',owner:level.owner,scope:level.owner,level:level.level,requires:['next-argument'],members:level.members,conditions:{content:true,reachable:true}});
    if(kind==='index_list')out.push({type:kind,family:'indices',side:'separator',law:'indices.separator',owner:level.owner,scope:level.owner,level:level.level,requires:['next-index'],members:level.members,conditions:{content:true,reachable:true}});
    return out.filter(p=>R.enclosures[p.family]&&!R.disabledLaws?.includes(p.law));
  }

draftPartners(glyph, context) {
    if(!context?.levels)return [];
    const offers=[];
    for(const level of context.levels)for(const o of this.enclosureOffers(level)) {
      const match=o.side==='separator'?o.type==='argument_list'?this.R.blocks.argument_list.separator.includes(glyph):this.boundaryMatch(o.type,o.side,glyph):this.boundaryMatch(o.type,o.side,glyph);
      if(!match)continue;
      const partner=o.side==='separator'?null:o.type==='unod'?glyph:o.type==='periodic'||o.type==='argument_list'?o.side==='open'?')':'(':
        o.side==='open'?this.R.groups[glyph]:Object.keys(this.R.groups).find(c=>this.R.groups[c]===glyph);
      offers.push({...o,partner,source:'registry-partner-offer'});
    }
    return offers;
  }

startCall(assembler,f, variable, t) {
    const base = children(variable)[0];
    const fname = assembler.make('function_name', base.parts[0].id, base.parts);
    for (const tok of fname.parts) assembler.token(tok, fname, 'name');
    const list = ChainBehavior.mark(assembler.make('argument_list', t.id, [], { closed: false })); assembler.append(t, list, 'open');
    const exp = assembler.make('expression', `arg:${t.id}`, [hole(t.id)]); list.parts.push(exp);
    const fn = assembler.make('function', base.parts[0].id, [fname, list]);
    assembler.replace(f.exp, variable, fn); f.last = fn;
    const inner = assembler.math(exp, f, 'arguments', list); inner.host = list; inner.published = exp; assembler.stack.push(inner);
  }

startGroup(assembler,f, t) {
    const g = assembler.make('expression', `group:${t.id}`, [], { grouped: true, closed: false, opener: t.id, level: 'pending' });
    assembler.append(t, g, 'open'); const h = hole(t.id); g.parts.push(h);
    const wasEmptyRoot = f.frameKind === 'root' && !f.relation && !f.collection && f.exp.parts[0]?.hole;
    const body = f.exp.parts.find(p => isNode(p) || p?.hole);
    const allowCollection = wasEmptyRoot || f.frameKind === 'group' && f.allowCollection && !f.relation && body?.hole || !!f.collection && !f.relation?.meta.comparison && body?.hole;
    assembler.attach(f, g);
    const inner = assembler.math(g, f, 'group', g); inner.target = h; inner.host = f.exp; inner.closeGlyph = assembler.R.groups[t.char]; inner.allowCollection = allowCollection;
    assembler.stack.push(inner);
  }

startModule(assembler,f, t) {
    const exp = assembler.make('expression', `module:${t.id}`, [hole(t.id)]);
    const n = assembler.make('unod', t.id, [], { position: 'circumfix', closed: false });
    assembler.append(t, n, 'open'); n.parts.push(exp); assembler.attach(f, n);
    const inner = assembler.math(exp, f, 'module', n); inner.host = n; assembler.stack.push(inner);
  }

candidateTape(editor,tape=editor.tokens) {
    const byID=new Map(editor.drafts.map(d=>[d.root,d]));
    return tape.map(t=>{
      const d=byID.get(t.id);if(!d)return t;
      const tentative={...(d.tentative || t)};delete tentative.choice;delete tentative.choiceOwner;
      return {...tentative,...t,...(t.choice?{choice:t.choice,choiceOwner:t.choiceOwner}:{}),
        wasAccepted:!!d.tentative?.wasAccepted};
    });
  }

evaluate(editor,tape,incoming=null,source='REPLAY') {
    editor.interpretationOverflow=false;
    const queue=[{tape:this.candidateTape(editor,tape),selections:{}}],variants=[],seen=new Set();let first=null;
    const budget=editor.registry.limits.interpretations || 128;
    while(queue.length) {
      const v=queue.shift(),key=JSON.stringify(v.selections);if(seen.has(key))continue;seen.add(key);
      const r=editor.assemble(v.tape,incoming,source);if(!first)first=r;
      const conflict=r.builder.trace.find(e=>e.choices?.length && ['WAIT_ADDRESS','WAIT_REPAIR'].includes(e.outcome));
      if(conflict) {
        const t=v.tape.find(t=>t.id===conflict.event.id);
        // AUTO has a fixed address and never takes part in a pairing contest.
        const choices=t.origin==='AUTO'?[]:conflict.choices.filter(c=>{
          return true;
        });
        if(choices.length && seen.size+queue.length+choices.length<=budget) {
          for(const c of choices)queue.push({tape:v.tape.map(x=>x.id===t.id?{...x,choice:c.law,choiceOwner:c.owner}:x),
            selections:{...v.selections,[t.id]:c}});
        } else if(choices.length) editor.interpretationOverflow=true;
      }
      variants.push({...r,selections:v.selections,full:this.full(r.builder,tape)});
    }
    const complete=variants.filter(v=>v.full);
    const best=[...variants].sort((a,b)=>(b.builder.tokens.length-b.builder.drafts.length*2)-(a.builder.tokens.length-a.builder.drafts.length*2))[0];
    return {first,variants,complete,best};
  }

rebuildZones(editor,r) {
    editor.candidateBuilder=r.best?.builder || editor.builder;
    editor._completeCandidates=r.complete;
    const tentative=new Map(editor.candidateBuilder.tokens.map(t=>[t.id,t]));const waitingPairs=this.pairs(editor.candidateBuilder,false)||[];
    for(const d of editor.drafts) {
      const t=tentative.get(d.root);if(t?.placement && !editor.candidateBuilder.drafts.some(x=>x.token.id===d.root))d.tentative=this.clone(t);
      d.orientation=this.orientation(d.token.char);d.rootId=d.root;d.mutationKind ||= 'insert';
      const placements=new Map();for(const v of r.variants){const t=v.builder.tokens.find(t=>t.id===d.root);if(t?.role&&!v.builder.drafts.some(x=>x.token.id===d.root))placements.set(JSON.stringify([t.owner,t.role,t.enclosureFamily]),t);}
      if(d.orientation.kind&&placements.size===1&&d.tentative?.placement){const t=[...placements.values()][0];d.kind='D_addr';d.address={...t.placement,owner:t.owner,slot:t.role};}
      else if(d.orientation.kind&&placements.size>1){d.kind='D_free';d.address=null;}
      d.addressState=d.kind==='D_addr'?'defined':'unresolved';d.resolvedRole=null;
      const pair=waitingPairs.find(p=>p.open===d.root||p.close===d.root);d.waitingLevel=pair?.level||null;d.resolvedRole=pair?(pair.open===d.root?'open':'close'):null;
      const at=editor.projection().map.find(m=>m.id===d.root)?.start;
      if(at!==undefined)d.interpretations=this.buildInterpretations(editor,d,at,d.plans || d.choices || []);
    }
    this.extendZones(editor);
    for(const d of editor.drafts)d.active=this.activate(d,this.structuralAddress(editor,editor.caret,editor.focusHint));
  }

edit(editor,start,end,text,origin='USER',cause=null) {
    const transactionMark=editor._transaction?{cChanged:editor._transaction.cChanged,historyBase:editor._transaction.historyBase}:null;
    const current=editor.projection(),from=editor.tokenIndex(start,current.entries),to=editor.tokenIndex(end,current.entries);
    const removed=current.entries.slice(from,to),previous=editor.snapshot();previous.caret=start;previous.selectionEnd=end;
    let tape=current.entries.filter((_,i)=>i<from||i>=to),index=from,accepted=0,acceptedLength=0,rejected=null;
    if(!text) {
      if(!removed.length)return editor.view();
      for(const d of editor.drafts.filter(d=>removed.some(t=>t.id===d.root)))editor.journal.push({type:'DRAFT_DECAY',root:d.root,zones:this.zonesOf(d),reason:'DELETE_ROOT'});
      editor.drafts=editor.drafts.filter(d=>tape.some(t=>t.id===d.root));editor.tokens=tape;editor.caret=start;editor.selectionEnd=start;
      const r=this.evaluate(editor,tape),resolved=this.resolutions(editor,r);
      if(resolved.length===1&&!editor.interpretationOverflow)editor.adopt(resolved[0].builder,'addressed-deletion');
      else {
        editor.candidateBuilder=r.best.builder;
        const old=removed.filter(t=>editor.confirmed.tokens.some(c=>c.id===t.id));
        if(old.length)editor.rollback ||= {before:editor.episode?.before||previous,removed:structuredClone(old),zones:[],cause:'structural-loss',mutationKind:'delete'};
        for(const deleted of old.filter(t=>['open','close'].includes(t.role))) {
          const survivor=tape.find(t=>t.id===deleted.pairedWith);if(!survivor||editor.drafts.some(d=>d.root===survivor.id))continue;
          editor.drafts.push({root:survivor.id,id:survivor.id,token:structuredClone(survivor),tentative:structuredClone(survivor),kind:'D_free',address:null,level:0,reason:'Сторона сохранена; ожидается допустимое перепаривание после удаления',choices:[],plans:[],blocking:true,dependency:null,interpretations:[],active:null,mutationKind:'delete',causeId:deleted.id});
        }
        this.rebuildZones(editor,r);editor.revision++;
      }
      editor.journal.push({type:'BOUNDARY_DELTA',mutationKind:'delete',removed:removed.map(t=>t.id),added:[],baseRevision:editor.revision});
      editor.settleConfirmation();return editor.view();
    }
    for(const char of Array.from(text)) {
      const token=editor.fresh(char,origin,cause);if(editor.focusHint)token.hint=editor.focusHint;
      const proposed=[...tape];proposed.splice(index,0,token);
      if(proposed.length>editor.registry.limits.symbols) {
        const entry={event:{type:'INSERT',id:token.id,char,source:origin,origin,cause},address:this.structuralAddress(editor,start+acceptedLength),whiteFilters:[],
          outcome:'REJECT_LIMIT',reason:'Лимит числа символов'};
        editor.journal.push({type:'EDIT',...entry});rejected={char,reason:entry.reason,entry};continue;
      }
      editor.interpretationOverflow=false;const r=this.evaluate(editor,proposed,token,origin);
      const limitOf=v=>v.builder.trace.find(e=>e.outcome==='REJECT_LIMIT'||e.outcome==='REJECT_CONSTRAINT'&&/лимит/iu.test(e.reason || ''));
      const feasible=r.variants.filter(v=>v.admission?.admitted&&!limitOf(v));
      const result=r.first.admission?.choices?.length?r.first.admission:feasible[0]?.admission || r.first.admission;
      const limit=feasible.length?null:r.variants.map(limitOf).find(Boolean);
      const context=this.partnershipContext(editor,start+acceptedLength,{tape:proposed,candidate:r.best.builder,root:token.id,addressed:result?.choices || []});
      const profile=this.boundaryProfile(editor.registry,char,context),eligible=!limit && (result?.admitted || origin!=='AUTO' && (result?.choices?.length ||
        profile.eligible && ['REJECT_UNADDRESSED','WAIT_REPAIR'].includes(result?.entry.outcome)));
      editor.journal.push({type:'EDIT',...result.entry});
      if(!eligible) {rejected={char,reason:limit?.reason || result.reason,entry:limit || result.entry};continue;}
      if(!accepted && removed.length) {
        editor.drafts=editor.drafts.filter(d=>proposed.some(t=>t.id===d.root));
        if(removed.some(t=>editor.confirmed.tokens.some(c=>c.id===t.id)) && !r.complete.length)
          editor.rollback ||= {before:editor.episode?.before||previous,removed:this.clone(removed),zones:[],cause:'replacement'};
      }
      const beforeDraft=editor.episode?null:editor.snapshot();
      editor.tokens=proposed;tape=proposed;index++;accepted++;acceptedLength+=char.length;
      editor.caret=start+acceptedLength;editor.selectionEnd=editor.caret;
      this.rebuildZones(editor,r);const resolved=this.resolutions(editor,r);
      if(resolved.length===1&&!editor.interpretationOverflow) {
        editor.adopt(resolved[0].builder,'addressed-input');tape=editor.tokens;
      } else {
        editor.episode ||= {before:removed.length&&accepted===1?previous:beforeDraft,base:this.clone(editor.confirmed)};
        const obligations=r.best.builder.obligations();
        const oldConflict=r.best.builder.drafts.some(d=>editor.confirmed.tokens.some(t=>t.id===d.token.id));
        const possiblePlans=[...new Map(feasible.map(v=>v.admission.entry.plan).filter(Boolean).map(p=>[JSON.stringify([p.law,p.owner,p.slot]),p])).values()];
        const plans=result.choices?.length ? result.choices : possiblePlans.map(p=>({law:p.law,owner:p.owner,role:p.slot,label:p.slot}));
        const addressed=result.admitted&&possiblePlans.length===1;
        const d={rootId:token.id,mutationKind:removed.length?'replace':'insert',orientation:this.orientation(char),addressState:addressed?'defined':'unresolved',root:token.id,id:token.id,token,kind:addressed?'D_addr':'D_free',address:addressed?this.clone(result.entry.plan):null,
          level:result.entry.address.level,reason:result.reason || (oldConflict?'Совместимость с подтверждённой структурой ещё не разрешена':'Ожидается завершение'),
          choices:result.choices || [],plans,blocking:!result.admitted || obligations.some(o=>o.causes.includes(token.id)) || oldConflict,
          dependency:editor.drafts.at(-1)?.root || null,interpretations:[],active:null};
        d.interpretations=this.buildInterpretations(editor,d,start+acceptedLength-char.length,plans);
        editor.drafts.push(d);editor.candidateBuilder=r.best.builder;
        editor.journal.push({type:'DRAFT_OPEN',root:d.root,kind:d.kind,zones:this.zonesOf(d),reason:d.reason,cause:token.cause});
        this.refresh(editor,false,r);const active=this.activate(d,this.structuralAddress(editor,editor.caret));d.active=active;
        editor.revision++;
      }
    }
    if(accepted&&editor.episode){editor.episode.operations ||= [];editor.episode.operations.push({kind:removed.length?'replace':'insert',removed:removed.map(t=>t.id),added:tape.filter(t=>!current.entries.some(c=>c.id===t.id)).map(t=>t.id)});}
    if(!accepted){editor.caret=start;editor.selectionEnd=end;}
    if(rejected&&(removed.length||origin==='PASTE'||origin==='IME'||Array.from(text).length>1)){editor.restore(previous);if(transactionMark)Object.assign(editor._transaction,transactionMark);editor.journal.push({type:'INPUT_REJECT',reason:rejected.reason,atomic:true,text});editor.lastRejection=rejected;return editor.view();}
    editor.lastRejection=rejected;editor.focusHint=null;editor.settleConfirmation();return editor.view();
  }
}
return {EnclosureSystem};
})();
const module_measurements = (()=>{
const {isNode,isToken,children,walk,characters,hole}=module_0;
const U=module_units;
// A registry extension: juxtaposition creates a binary multiplication block,
// never a character, an AUTO token or a vacant operator slot in the input tape.
function extendImplicit(profile){
  const original=profile.executor,priorLifecycle=profile.lifecycle||{};
  const starts=['operand.number','operand.variable','group.open','module.open','unary.prefix'];
  const rule={operator:'*',priority:profile.arithmetic['*'].priority,tokenWidth:0,replaceWithSeparator:true,
    enclosureDistribution:{open:'right',close:'left',bidirectional:'draft-until-paired'}};
  const laws={
    implicitLink(f,t,periodAlternative=false){
      this.nameFinalize?.(f);
      const left=[...characters(f.last)].at(-1)?.id||this.tokens.at(-2)?.id;
      const anchor=`adjacent:${left}:${t.id}`;
      const registry=this.R;this.R={...registry,arithmetic:{...registry.arithmetic,[rule.operator]:{...registry.arithmetic[rule.operator],chain:false}}};
      try{original.binary.call(this,f,{id:anchor,char:rule.operator,origin:'STRUCTURE'});}finally{this.R=registry;}
      const bin=[...walk(f.exp)].find(n=>n.kind==='binod'&&n.parts.some(p=>p.hole&&p.id===hole(anchor,'right').id));
      bin.parts=bin.parts.filter(p=>!isToken(p)||p.id!==anchor);
      Object.assign(bin.meta,{implicit:true,behavior:'binary',adjacency:{left,right:t.id},operatorWidth:0,periodAlternative});
      return bin;
    },
    implicitOffers(){
      const f=this.frame,saved={last:f.last,expecting:f.expecting,target:f.target},denials=this.denials;
      f.last=null;f.expecting=true;f.target=null;
      try{return original.offers.call(this).filter(o=>starts.includes(o.law));}
      finally{Object.assign(f,saved);this.denials=denials;}
    },
    offers(){
      const out=original.offers.call(this),f=this.frame,last=f.last;
      if(!this.R.arithmetic[rule.operator])return out;
      if(f.expecting||!last||['period','indices'].includes(f.frameKind)||last.kind==='collection')return out;
      if(last.meta.rightSlot&&!this.slotValueValid(last.meta.rightSlot,children(last)[1]))return out;
      if(last.kind==='quantity'){
        const dimension=children(last)[1],power=dimension.parts[0];
        if(power?.meta.rightSlot&&!this.slotValueValid(power.meta.rightSlot,children(power)[1]))return out;
      }
      const available=out.slice(),denied=this.denials.slice();
      for(const candidate of this.implicitOffers()){
        const periodAlternative=c=>candidate.law==='group.open'&&available.some(o=>o.law==='number.period'&&o.match(c));
        const match=c=>candidate.match(c)&&!available.some(o=>o.match(c)&&!(periodAlternative(c)&&o.law==='number.period'))&&!denied.some(d=>d.match(c))&&
          !(last.kind==='quantity'&&(this.R.alphabets.letter(c)||c==='°'));
        this.offer(out,`implicit.${candidate.law}`,candidate.proposer,'operand',candidate.accepts,match,t=>{
          if(f.last.kind==='measurement_draft'){
            const spelling=this.measurementText(f.last);
            this.measurementFinish(f,U.resolve(spelling,this.R.measurements)?'unit':'variable');
            // Finishing a name can expose its ordinary function-call offer.
            const ordinary=original.offers.call(this).filter(o=>o.match(t.char)&&o.law!=='measurement.spacing');
            if(ordinary.length===1&&ordinary[0].law==='variable.call')return ordinary[0].apply(t);
          }
          this.implicitLink(f,t,periodAlternative(t.char));
          const start=original.offers.call(this).find(o=>o.law===candidate.law&&o.match(t.char));
          return start?start.apply(t):{reject:'Нет допустимого правого операнда неявного умножения'};
        },{proposerKind:candidate.ownerKind});
      }
      return out;
    },
    complete(n){
      if(n.kind==='binod'&&n.meta.implicit&&n.meta.periodAlternative){
        const group=children(n)[1],body=group&&children(group)[0];
        // Digits alone keep the existing decimal-period spelling. A group with
        // a name or operation instead completes the implicit-product branch.
        if(body?.kind==='number'&&children(body).length===1&&children(body)[0].kind==='integer')return false;
      }
      return original.complete.call(this,n);
    }
  };
  const afterRebuildZones=(editor,result)=>{
    priorLifecycle.afterRebuildZones?.(editor,result);
    const entered=new Map(editor.tokens.map(t=>[t.id,t]));
    for(const variant of result.variants)for(const token of variant.builder.tokens){
      if(['number.period','implicit.group.open'].includes(token.choice)&&token.origin!=='AUTO'&&!entered.get(token.id)?.choice){
        // A unique automatic interpretation is a result, not an explicit user
        // constraint. Replaying an edited body must be able to reconsider it.
        delete token.choice;delete token.choiceOwner;
      }
    }
    const pairs=editor.boundaries.pairs(editor.candidateBuilder,false)||[];
    for(const draft of editor.drafts){
      if(draft.orientation.kind!=='bidirectional')continue;
      const pair=pairs.find(p=>p.open===draft.root||p.close===draft.root);
      draft.tokenDistribution={orientation:pair?(pair.open===draft.root?'right':'left'):null,operatorWidth:0,pending:!pair};
      if(!pair){draft.kind='D_free';draft.address=null;draft.addressState='unresolved';draft.resolvedRole=null;draft.positionDraft=true;}
      else draft.positionDraft=false;
    }
  };
  return {...profile,version:profile.version+' / implicit-adjacency-1',implicitMultiplication:rule,
    executor:{...original,...laws},lifecycle:{...priorLifecycle,afterRebuildZones}};
}

// Local name recognition over registered name-token blocks. All rebuilding
// remains in the same Assembler event route; source text is never reparsed.
function extendNames(profile){
  const original=profile.executor,prior=profile.lifecycle||{};
  const laws={
    nameText(variable){return children(variable)[0]?.parts.filter(p=>isToken(p)&&p.role==='name').map(t=>t.char).join('')||'';},
    nameWords(){return [...new Set([...this.R.nameRules.functions,...this.R.nameRules.variables,...U.spellings(this.R.measurements)])];},
    nameRegistered(text){return this.nameWords().includes(text);},
    nameFunction(variable){return this.R.nameRules.functions.includes(this.nameText(variable));},
    nameNeedsArguments(variable){return this.R.nameRules.callRequired?.includes(this.nameText(variable))||false;},
    nameFinalize(f){
      const variable=f.last;if(variable?.kind!=='variable'||variable.meta.indexed)return;
      const base=children(variable)[0],tokens=base.parts.filter(p=>isToken(p)&&p.role==='name'),text=tokens.map(t=>t.char).join('');
      if(tokens.length<2||this.nameRegistered(text)||tokens.some(t=>!this.R.alphabets.letter(t.char))){variable.meta.namePending=false;return;}
      const words=this.nameWords().sort((a,b)=>b.length-a.length),fragments=[];let at=0;
      while(at<tokens.length){const word=words.find(w=>tokens.slice(at,at+Array.from(w).length).map(t=>t.char).join('')===w),length=word?Array.from(word).length:1;fragments.push(tokens.slice(at,at+length));at+=length;}
      const make=part=>{const leaf=this.make('variable_base',part[0].id,[]);for(const t of part)this.append(t,leaf,'name');return this.make('variable',part[0].id,[leaf],{namePending:false});};
      const first=make(fragments[0]);this.replace(f.exp,variable,first);f.last=first;
      for(const part of fragments.slice(1)){this.implicitLink(f,part[0]);this.attach(f,make(part));}
      this.syncArgumentScopes();
    },
    measurementFinish(f,role){const result=original.measurementFinish.call(this,f,role);if(role==='variable')this.nameFinalize(f);return result;},
    offers(){
      let out=original.offers.call(this);const f=this.frame,last=f.last;
      if(last?.kind==='variable'){
        const text=this.nameText(last),words=this.nameWords();
        out=out.filter(o=>o.law!=='variable.call'||this.nameFunction(last)).map(o=>{
          if(o.law==='name.fill')return {...o,match:c=>o.match(c)&&words.some(w=>w.startsWith(text+c)),apply:t=>{
            const result=o.apply(t);if(result?.reject)return result;
            if(f.last?.kind==='variable'){
              const name=this.nameText(f.last);f.last.meta.namePending=Array.from(name).length>1&&!this.nameRegistered(name);
              if(t.extension?.names?.closed===name)this.nameFinalize(f);
            }return result;
          }};
          if(!last.meta.namePending)return o;
          return {...o,apply:t=>{this.nameFinalize(f);const next=this.offers().find(p=>p.law===o.law&&p.match(t.char));return next?next.apply(t):{reject:'Имя не допускает выбранное продолжение'};}};
        });
      }
      return out;
    },
    complete(n){if(n.kind==='variable'&&(n.meta.namePending||this.nameNeedsArguments(n)))return false;return original.complete.call(this,n);},
    obligations(){const out=original.obligations.call(this);for(const n of walk(this.top.root))if(n.kind==='variable'&&(n.meta.namePending||this.nameNeedsArguments(n))){const ids=[...characters(n)].map(t=>t.id);out.push({kind:'name',owner:n.id,causes:ids.slice(-1),ids,zone:'node',reason:this.nameNeedsArguments(n)?'Имя функции ожидает список аргументов':'Черновик зарегистрированного имени'});}return out;}
  };
  const beforeEvent=(editor,event)=>{
    prior.beforeEvent?.(editor,event);
    if(['INSERT','REPLACE','DELETE'].includes(event.type)){
      const map=new Map(editor.projection().map.map(m=>[m.id,m])),start=event.start??event.position??(event.type==='DELETE'?Math.max(0,editor.caret-1):editor.caret),end=event.end??event.position??editor.selectionEnd;
      if(event.type==='DELETE'||Array.from(event.text||'').some(c=>editor.registry.alphabets.letter(c)))for(const token of editor.tokens){
        const closed=token.extension?.names?.closed,at=map.get(token.id);
        if(closed&&at&&start<=at.end&&end>=at.end-closed.length)delete token.extension.names;
      }
    }
    if(event.type!=='FOCUS')return;
    const positions=new Map(editor.projection().map.map(m=>[m.id,m]));let changed=false;
    for(const n of walk(editor.candidateBuilder.top.root))if(n.kind==='variable'&&n.meta.namePending){
      const tokens=[...characters(n)],first=positions.get(tokens[0].id),last=positions.get(tokens.at(-1).id),at=event.position??editor.caret;
      if(!event.exit&&at>=first?.start&&at<=last?.end)continue;
      const token=editor.tokens.find(t=>t.id===tokens.at(-1).id);if(!token)continue;
      token.extension={...token.extension,names:{closed:tokens.map(t=>t.char).join('')}};changed=true;
    }
    if(changed)editor.boundaries.refresh(editor,true);
  };
  return {...profile,nameRules:profile.measurements.names,executor:{...original,...laws},lifecycle:{...prior,beforeEvent}};
}

// A structurally defined argument list has priority over juxtaposition.
// Decisions are carried by source-token metadata and replayed by ordinary EDIT.
function extendArgumentLists(profile){
  const original=profile.executor,prior=profile.lifecycle||{};
  const tagged=n=>n?.kind==='variable'&&children(n)[0]?.parts.some(t=>t.extension?.argumentList?.opening);
  const bind=(editor,variable,opening)=>{
    const ids=new Set(children(variable)[0].parts.filter(isToken).map(t=>t.id));
    for(const token of editor.tokens)if(ids.has(token.id))token.extension={...token.extension,argumentList:{opening}};
  };
  const productPair=(editor,position=null,openingId=null)=>{
    let scope=null;
    if(position!==null){
      const map=new Map(editor.projection().map.map(t=>[t.id,t]));let deepest=null;
      const visit=(node,depth=0)=>{
        const opening=node.parts.find(t=>isToken(t)&&(t.role==='open'||node.kind==='index_list'&&t.role==='base_separator')),closing=node.parts.findLast(t=>isToken(t)&&t.role==='close'),a=map.get(opening?.id),b=map.get(closing?.id),end=[...characters(node)].map(t=>map.get(t.id)?.end).filter(v=>v!==undefined).at(-1);
        if(a&&position>=a.end&&position<=(b?.start??end)&&(!deepest||depth>deepest.depth))deepest={node,depth};
        for(const child of children(node))visit(child,depth+1);
      };visit(editor.candidateBuilder.top.root);
      if(deepest?.node.kind!=='expression'||!deepest.node.meta.grouped)return null;scope=deepest.node.id;
    }
    for(const n of [...walk(editor.candidateBuilder.top.root)].reverse()){
      if(n.kind!=='binod'||!n.meta.implicit)continue;
      const [left,group]=children(n),opening=group?.parts.find(t=>isToken(t)&&t.role==='open'),edge=n.meta.adjacency?.left||[...characters(left)].at(-1)?.id;
      const variable=[...walk(left)].find(v=>v.kind==='variable'&&!v.meta.indexed&&[...characters(v)].at(-1)?.id===edge);
      if(!variable||group?.kind!=='expression'||!group.meta.grouped||opening?.char!=='(')continue;
      if(openingId&&opening.id!==openingId||scope&&group.id!==scope)continue;
      return {variable,group,opening};
    }return null;
  };
  const separator=(editor,char,position)=>{
    if(!editor.registry.enclosures.arguments||editor.registry.disabledLaws?.includes('variable.call')||![';',','].includes(char))return;
    const pair=productPair(editor,position);if(!pair)return;
    if(char===','&&editor.registry.decimal.includes(char)){
      const map=editor.projection().map,left=map.findLast(t=>t.end===position),positions=new Map(map.map(t=>[t.id,t])),candidate=[...characters(editor.candidateBuilder.top.root)].find(t=>t.id===left?.id);
      if(candidate?.role==='digits')for(const number of walk(editor.candidateBuilder.top.root))if(number.kind==='number'&&[...characters(number)].some(t=>t.id===left.id)&&!number.parts.some(t=>t.role==='decimal'&&(positions.get(t.id)?.start??Infinity)<position))return;
    }
    bind(editor,pair.variable,pair.opening.id);
  };
  const renameTarget=(editor,event)=>{
    const map=new Map(editor.projection().map.map(t=>[t.id,t])),from=event.start??event.position??(event.type==='DELETE'?Math.max(0,editor.caret-1):editor.caret),to=event.end??event.position??editor.selectionEnd;
    for(const n of walk(editor.tree))if(n.kind==='function'){
      const name=children(n).find(c=>c.kind==='function_name'),list=children(n).find(c=>c.kind==='argument_list'),open=list?.parts.find(t=>isToken(t)&&t.role==='open'),opening=map.get(open?.id);
      if(!name||!opening||from<=opening.start&&to>=opening.end)continue;
      const parts=[...characters(name)].map(t=>map.get(t.id)).filter(Boolean),a=parts[0]?.start,b=parts.at(-1)?.end;
      if(parts.length?from<=b&&to>=a:from===opening.start){
        const ids=new Set([...characters(name)].map(t=>t.id));for(const token of editor.tokens)if(ids.has(token.id))token.extension={...token.extension,argumentList:{opening:open.id}};
        return open.id;
      }
    }return null;
  };
  const beforeEvent=(editor,event)=>{
    prior.beforeEvent?.(editor,event);
    if(event.type==='CHOOSE'&&event.law==='arguments.explicit'){
      const pair=productPair(editor,null,event.id);if(pair){bind(editor,pair.variable,pair.opening.id);editor.journal.push({type:'ARGUMENT_LIST_DECISION',route:'EDIT_REPLAY',opening:pair.opening.id,origin:'USER'});editor.boundaries.refresh(editor,true);}return;
    }
    if(!['INSERT','REPLACE','DELETE'].includes(event.type))return;
    const from=event.start??event.position??(event.type==='DELETE'?Math.max(0,editor.caret-1):editor.caret),to=event.end??event.position??editor.selectionEnd,map=editor.projection().map;
    const live=new Set(map.filter(t=>t.end<=from||t.start>=to).map(t=>t.id));
    for(const token of editor.tokens)if(token.extension?.argumentList&&!live.has(token.extension.argumentList.opening))delete token.extension.argumentList;
    editor._argumentInput={from,seen:0,opening:renameTarget(editor,event)};
    separator(editor,Array.from(event.text||'')[0],from);
  };
  const beforeFresh=(editor,token)=>{
    prior.beforeFresh?.(editor,token);
    const input=editor._argumentInput;if(!input)return;
    separator(editor,token.char,input.seen?editor.caret:input.from);input.seen++;
    if(input.opening&&editor.registry.alphabets.letter(token.char))token.extension={...token.extension,argumentList:{opening:input.opening}};
  };
  const laws={
    nameFunction(variable){return original.nameFunction.call(this,variable)||!!tagged(variable);},
    nameFinalize(f){if(tagged(f.last)){f.last.meta.namePending=false;return;}return original.nameFinalize.call(this,f);},
    offers(){const f=this.frame,out=original.offers.call(this);if(!tagged(f.last))return out;return out.filter(o=>o.law!=='implicit.operand.variable').map(o=>o.law==='name.fill'?{...o,match:c=>this.R.alphabets.letter(c),apply:t=>{const result=o.apply(t);if(tagged(f.last))f.last.meta.namePending=false;return result;}}:o);}
  };
  const argumentChoices=editor=>{const pair=productPair(editor,editor.caret);return pair?[{id:pair.opening.id,law:'arguments.explicit',label:'Список аргументов'}]:[];};
  return {...profile,version:profile.version+' / explicit-argument-list-1',executor:{...original,...laws},lifecycle:{...prior,beforeEvent,beforeFresh,argumentChoices}};
}

function extendRegistry(baseRegistry){
  const original=baseRegistry.executor;
  const block=(name,family,slots,extra={})=>({name,family,slots,...extra});
  const laws={
    slotLeaf(node){return node?.kind==='unod'?this.slotLeaf(children(node)[0]):node;},
    slotValueText(node,rule){return this.slotLeaf(node)?.parts.filter(p=>isToken(p)&&p.role===rule.contentRole).map(t=>U.superscript[t.char]??t.char).join('')||'';},
    slotSign(rule,char){return rule.unary.operators.find(op=>op.symbols.includes(char));},
    slotValueValid(slot,node,depth=0){
      const rule=this.R.slotRules?.[slot];if(!rule||!isNode(node)||!rule.allowedKinds.includes(node.kind))return false;
      if(node.kind==='unod'){
        const kids=children(node),ops=node.parts.filter(isToken);
        return depth<rule.unary.maxDepth&&node.meta.position===rule.unary.position&&kids.length===1&&ops.length===1&&ops[0].role==='operator'&&!!this.slotSign(rule,ops[0].char)&&node.parts.length===2&&rule.unary.operandKinds.includes(kids[0].kind)&&this.slotValueValid(slot,kids[0],depth+1);
      }
      if(node.parts.some(p=>!isToken(p)||p.role!==rule.contentRole))return false;
      const text=this.slotValueText(node,rule);
      return text.length>=rule.minimumDigits&&text.length<=this.R.limits[rule.limit]&&rule.first.includes(text[0])&&Array.from(text.slice(1)).every(c=>rule.rest.includes(c));
    },
    slotNextDigit(slot,node,char){const rule=this.R.slotRules[slot],text=this.slotValueText(node,rule),digit=U.superscript[char]??char;return digit.length===1&&text.length<this.R.limits[rule.limit]&&(text.length?rule.rest:rule.first).includes(digit);},
    measurementValue(f){let value=f.last,parent;while((parent=[...walk(f.exp)].find(n=>n.kind==='unod'&&n.meta.position==='prefix'&&['+','-','−'].includes(n.parts.find(p=>p.role==='operator')?.char)&&children(n)[0]===value)))value=parent;return value;},
    measurementText(draft){return children(draft)[1]?.parts.filter(p=>isToken(p)&&p.role==='name').map(t=>t.char).join('')||'';},
    measurementCanSettle(node,draft){if(node===draft)return this.complete(children(draft)[0]);if(![...walk(node)].includes(draft))return this.complete(node);return !node.parts.some(p=>p.hole)&&children(node).every(n=>this.measurementCanSettle(n,draft));},
    measurementStart(f,t,gap=false){
      const value=this.measurementValue(f),name=this.make('variable_base',t.id,[],{measurementName:true}),draft=this.make('measurement_draft',t.id,[value],{phase:'name',nameClosed:false});
      this.replace(f.exp,value,draft);if(gap)this.append(t,draft,'quantity_separator');draft.parts.push(name);f.last=draft;f.expecting=false;f.target=null;
      if(!gap){this.append(t,name,'name');this.measurementRecognize(f,t);}
    },
    measurementFinish(f,role){
      const draft=f.last,value=children(draft)[0],base=children(draft)[1],spelling=this.measurementText(draft),reg=U.resolve(spelling,this.R.measurements),gap=draft.parts.filter(isToken);
      if(!spelling){for(const t of gap)this.append(t,value,'spacing');this.replace(f.exp,draft,value);f.last=value;this.syncArgumentScopes();return;}
      let wrapper;
      if(role==='unit'&&reg){
        const unit=this.make('dimension_unit',base.parts[0].id,[],{spelling,registration:reg,sealed:true}),dim=this.make('dimension',base.parts[0].id,[unit],{unitId:reg.unitId});
        for(const t of base.parts)this.append(t,unit,t.role==='name'?'unit_name':t.role);
        wrapper=this.make('quantity',base.parts[0].id,[value],{behavior:'unary-binding'});for(const t of gap)this.append(t,wrapper,'quantity_separator');wrapper.parts.push(dim);f.last=wrapper;
      }else{
        base.meta.measurementName=false;const variable=this.make('variable',base.parts[0].id,[base],{finalizedName:true});
        wrapper=this.make('binod',base.parts[0].id,[value],{domain:'arithmetic',operator:'*',operatorKey:'*',priority:20,behavior:'binary',implicit:true,operatorWidth:0,measurementCandidate:true});
        for(const t of gap)this.append(t,wrapper,'spacing');wrapper.parts.push(variable);f.last=variable;
      }
      this.replace(f.exp,draft,wrapper);this.syncArgumentScopes();
    },
    measurementRecognize(f,t){
      const draft=f.last,text=this.measurementText(draft),reg=U.resolve(text,this.R.measurements),policy=this.R.measurements.nameRecognition;
      const decision=t?.extension?.measurements;
      if(decision?.spelling===text){this.measurementFinish(f,decision.role);return;}
      const longer=reg&&U.continuations(text,this.R.measurements).some(s=>s.length>text.length);
      if(reg&&(!policy.deferAmbiguousExact||!longer))this.measurementFinish(f,'unit');
    },
    measurementAppend(f,t){const result=this.fillLeaf(children(f.last)[1],t,'name');if(result?.reject)return result;this.measurementRecognize(f,t);},
    measurementReopen(f,wrapper,base,value,gap){
      base.meta.measurementName=true;const draft=this.make('measurement_draft',base.parts[0].id,[value],{phase:'name',nameClosed:false});
      for(const t of gap)this.append(t,draft,'quantity_separator');draft.parts.push(base);this.replace(f.exp,wrapper,draft);f.last=draft;
    },
    measurementContinueUnit(f,t){
      const q=f.last,leaf=U.unitLeaf(children(q)[1]),base=this.make('variable_base',leaf.parts[0].id,[],{measurementName:true});
      for(const token of leaf.parts)this.append(token,base,token.role==='unit_name'?'name':token.role);
      this.measurementReopen(f,q,base,children(q)[0],q.parts.filter(isToken));return this.measurementAppend(f,t);
    },
    measurementSpacing(t){
      const previous=this.tokens.at(-2),owner=previous&&[...walk(this.top.root)].find(n=>n.parts.some(p=>isToken(p)&&p.id===previous.id));
      if(owner?.meta.slot&&this.R.slotRules[owner.meta.slot]){this.append(t,owner.meta.slot===this.R.measurements.quantityPowers.slot?this.frame.exp:children(this.frame.last).find(n=>n.kind==='dimension'),'spacing');return;}
      if(owner){const at=owner.parts.findIndex(p=>isToken(p)&&p.id===previous.id);owner.parts.splice(at+1,0,this.token(t,owner,'spacing'));}else this.append(t,this.frame.exp,'spacing');
      if(this.frame.last?.kind==='variable')this.frame.last.meta.nameClosed=true;
    },
    measurementPower(q,t,implicit=false){
      const slot='dimension.power',dim=children(q)[1],bin=this.make('binod',t.id,[dim.parts[0]],{domain:'dimension',operator:'^',operatorKey:'^',priority:40,behavior:'binary',rightSlot:slot,superscript:implicit});
      if(!implicit)this.append(t,bin,'operator');bin.parts.push(hole(t.id,'integer-power'));dim.parts=[bin];
    },
    quantityPower(f,t,implicit=false){
      original.binary.call(this,f,implicit?{...t,char:'^'}:t);
      const bin=[...walk(f.exp)].find(n=>n.kind==='binod'&&n.parts.some(p=>p.hole&&p.id===hole(t.id,'right').id));
      bin.meta.rightSlot=this.R.measurements.quantityPowers.slot;bin.meta.powerScope='quantity';bin.meta.superscript=implicit;
      if(implicit)bin.parts=bin.parts.filter(p=>!isToken(p));
      f.last=bin;f.expecting=false;f.target=null;
      return bin;
    },
    scalarPower(f,t){
      const bin=this.quantityPower(f,t,true);bin.meta.rightSlot='scalar.power';bin.meta.powerScope='scalar';return bin;
    },
    slotExponent(bin,t,sign=false){
      const slot=bin.meta.rightSlot;let value=children(bin)[1];
      if(sign){
        const unary=this.make('unod',t.id,[],{slot,position:'prefix',priority:30});this.append(t,unary,'operator');unary.parts.push(hole(t.id,'integer-digits'));bin.parts[bin.parts.findIndex(p=>p.hole)]=unary;return;
      }
      if(!value||value.kind==='unod'&&value.parts.some(p=>p.hole)){
        const integer=this.make('integer',t.id,[],{slot});const host=value?.kind==='unod'?value:bin;host.parts[host.parts.findIndex(p=>p.hole)]=integer;value=children(bin)[1];
      }
      this.append(t,this.slotLeaf(value),this.R.slotRules[slot].contentRole);
      if(!this.slotValueValid(slot,value))return {reject:'Показатель: целое число до двух цифр и не более одного знака + или −'};
    },
    measurementExponent(q,t,sign=false){
      const dim=children(q)[1],result=this.slotExponent(dim.parts[0],t,sign);if(result?.reject)return result;
      if(sign)return;
      const reg=U.registration(q);if(reg.offset!=='0'&&BigInt(U.powerText(dim))!==1n)return {reject:'Аффинная шкала °С допускает только степень 1; сначала преобразуйте в К'};
    },
    quantityPowerOffers(out,bin){
      const slot=bin.meta.rightSlot,rule=this.R.slotRules[slot],power=children(bin)[1],text=this.slotValueText(power,rule),add=(...a)=>this.offer(out,...a);
      out=out.filter(o=>o.law!=='unary.postfix').map(o=>o.law==='binary.link'?{...o,match:c=>c!=='^'&&o.match(c)}:o);
      if(!power&&rule.unary.maxDepth>0)add('quantity.sign',bin,slot,'+ −',c=>!!this.slotSign(rule,c),t=>this.slotExponent(bin,t,true));
      if(text.length<this.R.limits[rule.limit])add('quantity.exponent',bin,slot,'0…9 (до двух цифр)',c=>this.slotNextDigit(slot,power,c),t=>this.slotExponent(bin,t));
      else this.denials.push({match:c=>/^[0-9⁰¹²³⁴⁵⁶⁷⁸⁹]$/u.test(c),reason:'Лимит показателя степени: две цифры',owner:bin.id});
      const ready=!!power&&this.slotValueValid(slot,power);
      if(ready)this.offer(out,'measurement.spacing',bin,'spacing','пробел',U.space,t=>this.measurementSpacing(t));
      return ready?out:out.filter(o=>['quantity.sign','quantity.exponent'].includes(o.law));
    },
    measurementPowerOffers(out,f){
      const q=f.last,dim=children(q)[1],bin=dim.parts[0],slot=bin.meta.rightSlot,rule=this.R.slotRules[slot],power=U.exponentNode(dim),text=this.slotValueText(power,rule),add=(...a)=>this.offer(out,...a);
      if(!power&&rule.unary.maxDepth>0)add('dimension.sign',dim,slot,'+ −',c=>!!this.slotSign(rule,c),t=>this.measurementExponent(q,t,true));
      if(text.length<this.R.limits[rule.limit])add('dimension.exponent',dim,slot,'0…9 (до двух цифр)',c=>this.slotNextDigit(slot,power,c),t=>this.measurementExponent(q,t));
      else this.denials.push({match:c=>/^[0-9⁰¹²³⁴⁵⁶⁷⁸⁹]$/u.test(c),reason:'Лимит показателя степени: две цифры',owner:dim.id});
      const ready=!!power&&this.slotValueValid(slot,power);
      return ready?out.filter(o=>o.law!=='unary.postfix'):out.filter(o=>['dimension.sign','dimension.exponent'].includes(o.law));
    },
    offers(){
      let out=original.offers.call(this);const f=this.frame,last=f.last,R=this.R,add=(...a)=>this.offer(out,...a),nameChar=c=>R.alphabets.letter(c)||c==='°';
      if(['period','indices'].includes(f.frameKind))return out;
      if(last?.kind==='number'&&!f.expecting){
        add('measurement.gap',last,'name-draft','пробел → черновик',U.space,t=>this.measurementStart(f,t,true));add('measurement.name',last,'name-draft','имя / единица',nameChar,t=>this.measurementStart(f,t));
      }else if(last?.kind==='measurement_draft'){
        const name=children(last)[1],text=this.measurementText(last),reg=U.resolve(text,R.measurements);
        // A delimiter settles the name through the same executable event route.
        out=out.filter(o=>!['unary.postfix','collection.link'].includes(o.law)).map(o=>({...o,match:c=>!(reg&&c==='^')&&o.match(c),apply:t=>{this.measurementFinish(f,reg?'unit':'variable');return o.apply(t);}}));
        if(this.relationAllowed(f)&&f.relation?.meta.comparison&&!R.disabledLaws?.includes('collection.link')&&this.measurementCanSettle(f.relation,last))add('collection.link',f.collection||{id:`new:collection:${f.target?.id||f.exp?.id}`,kind:'collection'},'logical',Object.keys(R.logical).join(' '),c=>Object.hasOwn(R.logical,c),t=>{this.measurementFinish(f,reg?'unit':'variable');return this.logical(f,t);});
        if(!last.meta.nameClosed&&name.parts.filter(p=>p.role==='name').length<R.limits.name)add('measurement.name.append',name,'name','буква',nameChar,t=>this.measurementAppend(f,t));
        else if(!last.meta.nameClosed)this.denials.push({match:nameChar,reason:'Превышен лимит длины имени',owner:name.id});
        add('measurement.draft.space',last,'spacing','пробел',U.space,t=>{
          if(reg){this.measurementFinish(f,'unit');this.measurementSpacing(t);}else{this.append(t,last,'spacing');if(text)last.meta.nameClosed=true;}
        });
        if(reg){
          add('dimension.draft.power',last,'operator','^',c=>c==='^',t=>{this.measurementFinish(f,'unit');this.measurementPower(f.last,t);});
          add('dimension.draft.superscript',last,'integer-power','целая степень',c=>Object.hasOwn(U.superscript,c)||['⁺','⁻'].includes(c),t=>{
            this.measurementFinish(f,'unit');this.measurementPower(f.last,t,true);return this.measurementExponent(f.last,t,['⁺','⁻'].includes(t.char));
          });
        }
        return out;
      }else if(last?.kind==='quantity'){
        const dim=children(last)[1],leaf=U.unitLeaf(dim),reg=leaf.meta.registration,hasPower=dim.parts[0]?.kind==='binod';
        out=out.map(o=>o.law==='binary.link'?{...o,match:c=>c!=='^'&&o.match(c)}:o);
        if(hasPower)out=this.measurementPowerOffers(out,f);
        else{
          // A complete prefixed unit is sealed. An unprefixed ambiguous base may
          // only continue toward one registered prefix+base spelling (m → mm).
          if(!U.space(this.tokens.at(-1)?.char))add('measurement.unit.continue',leaf,'unit_name','зарегистрированное продолжение',c=>nameChar(c)&&(!R.measurements.nameRecognition.lockAfterRecognition||!reg.prefixId&&U.continuations(leaf.meta.spelling+c,R.measurements).length>0),t=>this.measurementContinueUnit(f,t));
          add('dimension.power',dim,'operator','^',c=>c==='^',t=>this.measurementPower(last,t));
          add('dimension.superscript',dim,'integer-power','целая степень',c=>Object.hasOwn(U.superscript,c)||['⁺','⁻'].includes(c),t=>{this.measurementPower(last,t,true);return this.measurementExponent(last,t,['⁺','⁻'].includes(t.char));});
        }
        const power=hasPower?U.exponentNode(dim):null;
        if(!hasPower||power&&this.slotValueValid('dimension.power',power))add('measurement.spacing',last,'spacing','пробел',U.space,t=>this.measurementSpacing(t));
        return out;
      }else if(last?.meta.rightSlot===R.measurements.quantityPowers.slot||last?.meta.rightSlot==='scalar.power'){
        return this.quantityPowerOffers(out,last);
      }else{
        if(R.arithmetic['^']&&last?.kind==='expression'&&last.meta.grouped&&last.meta.closed&&U.quantityForm(last)){
          out=out.map(o=>o.law==='binary.link'?{...o,match:c=>c!=='^'&&o.match(c)}:o);
          this.offer(out,'quantity.power',last,'operator','^',c=>c==='^',t=>this.quantityPower(f,t));
          this.offer(out,'quantity.superscript',last,R.measurements.quantityPowers.slot,'целая степень',c=>Object.hasOwn(U.superscript,c)||['⁺','⁻'].includes(c),t=>this.slotExponent(this.quantityPower(f,t,true),t,['⁺','⁻'].includes(t.char)));
        }
        this.offer(out,'measurement.spacing',f.exp,'spacing','пробел',U.space,t=>this.measurementSpacing(t));
      }
      if(last?.kind==='variable')out=out.filter(o=>o.law!=='name.fill'||!last.meta.nameClosed).map(o=>o.law==='name.fill'?{...o,apply:t=>{
        const result=o.apply(t);if(result?.reject)return result;
        const binding=[...walk(f.exp)].find(n=>n.meta.measurementCandidate&&children(n)[1]===last);
        if(binding){this.measurementReopen(f,binding,children(last)[0],children(binding)[0],binding.parts.filter(isToken));this.measurementRecognize(f,t);}return result;
      }}:o);
      if(R.arithmetic['^']&&last&&!f.expecting&&!last.meta.rightSlot&&!(last.kind==='expression'&&U.quantityForm(last)))add('scalar.superscript',last,'scalar.power','целая степень',c=>Object.hasOwn(U.superscript,c)||['⁺','⁻'].includes(c),t=>this.slotExponent(this.scalarPower(f,t),t,['⁺','⁻'].includes(t.char)));
      return out;
    },
    complete(n){
      if(!isNode(n))return false;
      if(n.meta.slot&&this.R.slotRules[n.meta.slot])return this.slotValueValid(n.meta.slot,n);
      const kids=children(n),valid=kids.every(k=>this.complete(k));
      if(n.kind==='measurement_draft')return false;
      if(n.kind==='binod'&&n.meta.rightSlot){const ops=n.parts.filter(isToken);return valid&&kids.length===2&&this.slotValueValid(n.meta.rightSlot,kids[1])&&!n.parts.some(p=>p.hole)&&(n.meta.superscript?ops.length===0:ops.length===1&&ops[0].role==='operator'&&ops[0].char==='^');}
      if(n.kind==='quantity')return valid&&kids.length===2&&kids[1].kind==='dimension';
      if(n.kind==='dimension_unit')return !!n.meta.registration;
      if(n.kind==='dimension'){const spec=this.R.blocks.dimension,body=kids[0],base=body&&children(body)[0];return valid&&kids.length===1&&(spec.baseKinds.includes(body.kind)||body.kind==='binod'&&body.meta.domain==='dimension'&&body.meta.rightSlot===spec.slotRules.power&&(spec.baseKinds.includes(base?.kind)||n.meta.derived&&base?.meta.domain==='dimension'));}
      if(n.kind==='binod'&&(n.meta.implicit||n.meta.superscript))return valid&&kids.length===2&&!n.parts.some(p=>p.hole);
      return original.complete.call(this,n);
    },
    obligations(){const out=original.obligations.call(this);for(const n of walk(this.top.root))if(n.kind==='measurement_draft'||(n.kind==='quantity'||n.meta.rightSlot===this.R.measurements.quantityPowers.slot)&&!this.complete(n)){
      const ids=(n.kind==='measurement_draft'?[...characters(children(n)[1])]:[...characters(n)]).map(t=>t.id),causes=ids.length?ids:n.parts.filter(isToken).map(t=>t.id);
      out.push({kind:'measurement',owner:n.id,causes,ids,zone:'node',reason:n.kind==='measurement_draft'?'Черновик имени: основная единица ещё не определена':'Ожидается целый показатель до двух цифр'});
    }return out;}
  };
  const beforeEvent=(editor,event)=>{
    if(event.type!=='FOCUS')return;
    const projected=editor.projection(),positions=new Map(projected.map.map(m=>[m.id,m])),drafts=[...walk(editor.candidateBuilder.top.root)].filter(n=>n.kind==='measurement_draft');let changed=false;
    for(const draft of drafts){const base=children(draft)[1],tokens=base.parts.filter(p=>isToken(p)&&p.role==='name');if(!tokens.length)continue;
      const first=positions.get(tokens[0].id),last=positions.get(tokens.at(-1).id),at=event.position??editor.caret;
      if(!event.exit&&at>=first?.start&&at<=last?.end)continue;
      const spelling=tokens.map(t=>t.char).join(''),reg=U.resolve(spelling,editor.registry.measurements),token=editor.tokens.find(t=>t.id===tokens.at(-1).id);if(!token)continue;
      token.extension={...token.extension,measurements:{role:reg?'unit':'variable',spelling}};changed=true;
      editor.journal.push({type:'NAME_FOCUS_DECISION',id:token.id,role:reg?'unit':'variable',spelling});
    }
    if(changed)editor.boundaries.refresh(editor,true);
  };
  return extendArgumentLists(extendImplicit(extendNames({...baseRegistry,version:baseRegistry.version+' / measurements-addon-1.5',measurements:U.catalogue,
    limits:{...baseRegistry.limits,dimensionExponentDigits:U.catalogue.integerPowers.maximumDigits},slotRules:{...baseRegistry.slotRules,'dimension.power':U.catalogue.integerPowers,'scalar.power':{...U.catalogue.integerPowers,slot:'scalar.power',limit:'digits'},[U.catalogue.quantityPowers.slot]:{...U.catalogue[U.catalogue.quantityPowers.integerRule],slot:U.catalogue.quantityPowers.slot}},
    lifecycle:{...baseRegistry.lifecycle,beforeEvent},
    blocks:{...baseRegistry.blocks,
      quantity:block('Величина','quantity',['value','dimension'],{behavior:'unary-binding'}),
      measurement_draft:block('Черновик величины','quantity',['value','name'],{draft:true}),
      dimension:block('Размерность','dimension',['registered-unit','integer-power?'],{baseKinds:['dimension_unit'],slotRules:{power:'dimension.power'}}),
      dimension_unit:block('Единица СИ','unit',['unit_name'],{alphabet:'registered-name',limit:'name'})},executor:{...original,...laws},
    projections:{
      integer:(n,{base,local,children})=>['dimension.power','scalar.power',U.catalogue.quantityPowers.slot].includes(n.meta.slot)?{...base,value:Array.from(local(n,'digits'),c=>U.superscript[c]??c).join(''),children:[]}:null,
      unod:(n,{base,local,children})=>['dimension.power','scalar.power',U.catalogue.quantityPowers.slot].includes(n.meta.slot)?{...base,operator:U.catalogue.integerPowers.unary.operators.find(op=>op.symbols.includes(local(n,'operator')))?.key,glyph:local(n,'operator'),position:n.meta.position,children:children()}:null,
      quantity:(n,{base,children})=>({...base,binding:'unary',children:children()}),
      dimension:(n,{base,children})=>({...base,unitId:n.meta.unitId,power:U.powerText(n),children:children()}),
      dimension_unit:(n,{base,local})=>({...base,value:local(n,'unit_name'),registration:n.meta.registration,children:[]}),
      binod:(n,{base,children})=>n.meta.implicit||n.meta.superscript?{...base,operator:n.meta.implicit?'*':'^',implicit:!!n.meta.implicit,children:children()}:null
    }})));
}
return {extendRegistry,registry:extendRegistry(module_3.registry)};
})();

// Read-only history and comparison adapter.
const module_measurement_semantics=(()=>{
  const integer=n=>n?.kind==='integer'?BigInt(n.value):n?.kind==='number'&&n.children.length===1?integer(n.children[0]):n?.kind==='unod'&&['+','-','−'].includes(n.operator)?(n.operator==='+'?1n:-1n)*integer(n.children[0]):n?.kind==='expression'&&n.children.length===1?integer(n.children[0]):null;
  function project(n,R=module_units.catalogue){
    return module_registry_expansion.expand(n,{representation:'expression',measurements:R,constants:false}).tree;
  }

  const hasQuantity=n=>n?.kind==='quantity'||(n?.children||[]).some(hasQuantity);
  const key=d=>JSON.stringify(Object.entries(d).filter(([,power])=>power).sort());
  function dimensions(n,R=module_units.catalogue){
    const cs=n.children||[],ds=cs.map(c=>dimensions(c,R)),same=(a,b)=>a&&b&&key(a)===key(b),combine=(a,b,sign=1)=>{if(!a||!b)return null;const d={...a};for(const [k,p] of Object.entries(b))d[k]=(d[k]||0)+sign*p;return d;};
    if(n.kind==='quantity'){
      if(ds[0]&&key(ds[0])!=='[]')throw Error('Числовая часть величины уже имеет размерность');
      return ds[0]&&ds[1];
    }
    if(n.kind==='dimension_unit'){const unit=R.units.find(u=>u.id===n.registration.unitId);if(!unit)throw Error('Единица отсутствует в реестре');return {[unit.dimension]:1};}
    if(['number','integer','fractional','periodic','function_name','index_list'].includes(n.kind))return {};
    if(['variable','variable_base','hole'].includes(n.kind))return null;
    if(n.kind==='expression'||n.kind==='dimension')return ds[0]??null;
    if(n.kind==='binod'){
      if(['+','-'].includes(n.operator)){if(ds[0]&&ds[1]&&!same(ds[0],ds[1]))throw Error('Сложение требует одинаковых размерностей');return ds[0]&&ds[1]?ds[0]:null;}
      if(['*','/'].includes(n.operator))return combine(ds[0],ds[1],n.operator==='/'?-1:1);
      if(n.operator==='^'){
        if(ds[1]&&key(ds[1])!=='[]')throw Error('Показатель степени должен быть безразмерным');
        if(!ds[0])return null;
        const power=integer(cs[1]);if(power===null)return key(ds[0])==='[]'?{}:null;
        return Object.fromEntries(Object.entries(ds[0]).map(([k,p])=>[k,p*Number(power)]));
      }
    }
    if(n.kind==='relation'){if(ds[0]&&ds[1]&&!same(ds[0],ds[1]))throw Error('Отношение требует одинаковых размерностей');return ds[0]&&ds[1]?{}:null;}
    if(n.kind==='unod'){
      if(['+','-','−','|'].includes(n.operator))return ds[0];
      if(n.operator==='√')return ds[0]?Object.fromEntries(Object.entries(ds[0]).map(([k,p])=>[k,p/2])):null;
      return ds[0]&&key(ds[0])==='[]'?{}:null;
    }
    if(n.kind==='collection')return ds.every(Boolean)?{}:null;
    if(n.kind==='function'){
      const name=cs.find(c=>c.kind==='function_name')?.value,args=cs.find(c=>c.kind==='argument_list')?.children||[];
      if(name==='sqrt'&&args.length===1){const d=dimensions(args[0],R);return d?Object.fromEntries(Object.entries(d).map(([k,p])=>[k,p/2])):null;}
      return null;
    }
    return null;
  }
  function compare(reference,candidate,registry){
    if(!hasQuantity(reference)&&!hasQuantity(candidate))return null;
    try{
      const R=registry?.measurements||module_units.catalogue,a=dimensions(reference,R),b=dimensions(candidate,R);
      if(!a||!b)return {id:'dimensionalClasses',implemented:false,ok:false,status:'unknown',reason:'Размерности переменной или функции не определены'};
      const ok=key(a)===key(b);return {id:'dimensionalClasses',implemented:true,ok,status:ok?'match':'different',reason:ok?'Размерности зарегистрированных величин согласованы':'Размерность результата изменилась'};
    }catch(error){return {id:'dimensionalClasses',implemented:true,ok:false,status:'different',reason:error.message};}
  }
  return {project,compare};
})();

// Fis_data is a read-only semantic provider. It never dispatches EDIT events,
// parses source text, writes tokens, or participates in mathematical equivalence.
const module_fis_data = (()=>{
  const SOURCE=Object.freeze({repository:'Cube3-C3/Packages',ref:'dev',revision:'bab4bdb2f7c45554a227a99ff75ca99c058d8666',
    // Compatibility snapshot: the current dev branch has moved the physical
    // registries but this v48.4 runtime still consumes their previous schema.
    // Keep those inputs pinned to one coherent main snapshot; the formula
    // catalogue itself remains the canonical catalog from dev.
    fileRevisions:Object.freeze({physi_quant:'3ec619dcf63c30048a7d2f81bed311fe7ab9a5f7',usages:'3ec619dcf63c30048a7d2f81bed311fe7ab9a5f7',units:'3ec619dcf63c30048a7d2f81bed311fe7ab9a5f7',domains:'3ec619dcf63c30048a7d2f81bed311fe7ab9a5f7',quantity_constraints:'3ec619dcf63c30048a7d2f81bed311fe7ab9a5f7',physi_coefficients:'3ec619dcf63c30048a7d2f81bed311fe7ab9a5f7',physi_formulas:'3ec619dcf63c30048a7d2f81bed311fe7ab9a5f7',AST:'3ec619dcf63c30048a7d2f81bed311fe7ab9a5f7',constraints:'3ec619dcf63c30048a7d2f81bed311fe7ab9a5f7',transformations_catalog:'bab4bdb2f7c45554a227a99ff75ca99c058d8666',inference_catalog:'9be60bea7e688585f1d3d0055421398136d7bf69'}),
    files:Object.freeze({physi_quant:'Fis_data/physi_quant.json',usages:'Fis_data/usages.json',units:'Fis_data/units.json',domains:'Fis_data/domains.json',quantity_constraints:'Fis_data/quantity_constraints.json',physi_coefficients:'Fis_data/physi_coefficients.json',physi_formulas:'Fis_data/physi_formulas.json',AST:'Fis_data/AST.json',constraints:'math_data/constraints.json',transformations_catalog:'math_data/transformations.catalog.json',inference_catalog:'math_data/inference.catalog.json'})});
  const MATH_FILES=Object.freeze({"transformations_catalog":"math_data/transformations.catalog.json","inference_catalog":"math_data/inference.catalog.json"});
  const bundledV484={"usages":{"meta":{"version":"0.4","description":"Контекстные употребления обозначений. Группировка по quantity_id (как в старом symbols.json). name_id — стабильный ключ употребления. Имена и символы живут здесь; domains[] + role дают контекст.","created":"2026-08-13","language_order":["en","ru"],"notes":"Перестроен на группировку по id величины. symbols.json удалён. | v0.4: числовое выражение употребления переопределяет величину; ℏ = h/(2π), не h."},"usages":{"Q001":[{"name_id":"S001","symbol":"E","name":["energy","энергия"],"domains":["general","mechanics","special_relativity"],"role":"energy","notes":"Основное обозначение энергии"},{"name_id":"S002","symbol":"ℰ","name":["energy (script)","энергия (скрипт)"],"domains":["electromagnetism","continuum_mechanics"],"role":"energy_script","notes":"Альтернативное"},{"name_id":"S012","symbol":"U","name":["internal energy","внутренняя энергия"],"domains":["thermodynamics"],"role":"internal_energy","notes":"Внутренняя энергия"},{"name_id":"S013","symbol":"e","name":["particle energy","энергия частицы"],"domains":["particle_physics"],"role":"particle_energy","notes":"Энергия частицы"}],"Q002":[{"name_id":"S003","symbol":"p","name":["momentum","импульс"],"domains":["general","mechanics","quantum_mechanics"],"role":"momentum","notes":"Импульс"}],"Q003":[{"name_id":"S005","symbol":"m","name":["mass","масса"],"domains":["general","mechanics"],"role":"mass","notes":"Масса"}],"Q004":[{"name_id":"S014","symbol":"F","name":["force","сила"],"domains":["mechanics","dynamics"],"role":"force","notes":"Основное обозначение силы"}],"Q005":[{"name_id":"S010","symbol":"v","name":["velocity","скорость"],"domains":["general","kinematics"],"role":"velocity","notes":"Скорость"},{"name_id":"S011","symbol":"u","name":["flow / initial velocity","скорость потока / начальная"],"domains":["fluid_mechanics","kinematics"],"role":"flow_velocity","notes":"Начальная или скорость потока"}],"Q006":[{"name_id":"S035","symbol":"a","name":["acceleration","ускорение"],"domains":["general","kinematics"],"role":"acceleration","notes":"Ускорение"},{"name_id":"S049","symbol":"g","name":["free-fall acceleration","ускорение свободного падения"],"domains":["mechanics","dynamics","kinematics","fluid_mechanics","oscillations"],"role":"free_fall_acceleration","notes":"Ускорение свободного падения (модуль g ≈ 9.8 м/с² у поверхности Земли); в формулах маятника, Архимеда, потенциальной энергии."}],"Q007":[{"name_id":"S018","symbol":"t","name":["time","время"],"domains":["general"],"role":"time","notes":"Время"},{"name_id":"S019","symbol":"T","name":["period","период"],"domains":["oscillations_and_waves"],"role":"period","notes":"Период"}],"Q008":[{"name_id":"S007","symbol":"l","name":["length","длина"],"domains":["general"],"role":"length","notes":"Длина"},{"name_id":"S008","symbol":"x","name":["coordinate","координата"],"domains":["general","kinematics"],"role":"coordinate","notes":"Координата"},{"name_id":"S009","symbol":"s","name":["path length","путь"],"domains":["kinematics","general"],"role":"path_length","notes":"Путь"},{"name_id":"S020","symbol":"r","name":["radius vector / inter-center distance","радиус-вектор"],"domains":["general","mechanics"],"role":"radius_vector","notes":"Радиус-вектор"},{"name_id":"S021","symbol":"R","name":["radius","радиус"],"domains":["general"],"role":"radius","notes":"Радиус"},{"name_id":"S022","symbol":"h","name":["height","высота"],"domains":["general","mechanics"],"role":"height","notes":"Высота"},{"name_id":"S023","symbol":"d","name":["distance / object distance","расстояние / расстояние до предмета"],"domains":["general","optics","geometrical_optics"],"role":"distance","notes":"Расстояние"},{"name_id":"S025","symbol":"A","name":["amplitude","амплитуда"],"domains":["oscillations_and_waves"],"role":"amplitude","notes":"Амплитуда"},{"name_id":"S026","symbol":"λ","name":["wavelength","длина волны"],"domains":["oscillations_and_waves","wave_optics"],"role":"wavelength","notes":"Длина волны"},{"name_id":"S102","symbol":"Δ","name":["path difference","разность хода"],"domains":["optics","wave_optics","oscillations_and_waves"],"role":"path_difference","notes":"Оптическая разность хода; в интерференции Δ = kλ, Δ = (2k+1)λ/2"},{"name_id":"S027","symbol":"F","name":["focal length","фокусное расстояние"],"domains":["optics","geometrical_optics"],"role":"focal_length","notes":"Фокусное расстояние"},{"name_id":"S028","symbol":"f","name":["image distance","расстояние до изображения"],"domains":["optics","geometrical_optics"],"role":"image_distance","notes":"Расстояние до изображения"}],"Q009":[{"name_id":"S015","symbol":"A","name":["work","работа"],"domains":["mechanics","dynamics"],"role":"work","notes":"Работа"},{"name_id":"S016","symbol":"W","name":["electrical work","работа тока"],"domains":["electromagnetism","circuit_theory"],"role":"electrical_work","notes":"Работа тока"}],"Q010":[{"name_id":"S017","symbol":"Q","name":["heat","количество теплоты"],"domains":["thermodynamics"],"role":"heat","notes":"Количество теплоты"}],"Q011":[{"name_id":"S029","symbol":"P","name":["power","мощность"],"domains":["general","mechanics","circuit_theory"],"role":"power","notes":"Мощность"},{"name_id":"S030","symbol":"N","name":["mechanical power","механическая мощность"],"domains":["mechanics","dynamics"],"role":"mechanical_power","notes":"Механическая мощность"}],"Q012":[{"name_id":"S031","symbol":"U","name":["electric potential / EMF","электрический потенциал / ЭДС"],"domains":["electrostatics","circuit_theory"],"role":"potential_emf","notes":"Потенциал и ЭДС"},{"name_id":"S032","symbol":"ε","name":["electromotive force","ЭДС"],"domains":["circuit_theory","electromagnetism"],"role":"emf","notes":"ЭДС"},{"name_id":"S033","symbol":"φ","name":["electric potential (φ)","электрический потенциал (φ)"],"domains":["electrostatics"],"role":"potential_phi","notes":"Потенциал"}],"Q013":[{"name_id":"S036","symbol":"k","name":["spring constant / stiffness","жёсткость пружины"],"domains":["elasticity","mechanics"],"role":"spring_constant","notes":"Жёсткость пружины"}],"Q014":[{"name_id":"S037","symbol":"μ","name":["friction coefficient","коэффициент трения"],"domains":["mechanics","dynamics"],"role":"friction_coefficient","notes":"Коэффициент трения"}],"Q015":[{"name_id":"S038","symbol":"n","name":["refractive index","показатель преломления"],"domains":["optics","geometrical_optics"],"role":"refractive_index","notes":"Показатель преломления"}],"Q016":[{"name_id":"S039","symbol":"c","name":["specific heat capacity","удельная теплоёмкость"],"domains":["thermodynamics"],"role":"specific_heat","notes":"Удельная теплоёмкость"}],"Q017":[{"name_id":"S040","symbol":"λ","name":["specific latent heat of fusion","удельная теплота плавления"],"domains":["thermodynamics"],"role":"latent_heat_fusion","notes":"Удельная теплота плавления"}],"Q018":[{"name_id":"S041","symbol":"L","name":["specific latent heat of vaporization","удельная теплота парообразования"],"domains":["thermodynamics"],"role":"latent_heat_vaporization","notes":"Удельная теплота парообразования"}],"Q019":[{"name_id":"S042","symbol":"ε","name":["permittivity","диэлектрическая проницаемость"],"domains":["electrostatics","electromagnetism"],"role":"permittivity","notes":"Диэлектрическая проницаемость"},{"name_id":"S043","symbol":"ε_r","name":["relative permittivity","относительная диэлектрическая проницаемость"],"domains":["electrostatics"],"role":"relative_permittivity","notes":"Относительная"}],"Q020":[{"name_id":"S044","symbol":"μ","name":["permeability","магнитная проницаемость"],"domains":["magnetostatics","electromagnetism"],"role":"permeability","notes":"Магнитная проницаемость"},{"name_id":"S045","symbol":"μ_r","name":["relative permeability","относительная магнитная проницаемость"],"domains":["magnetostatics"],"role":"relative_permeability","notes":"Относительная"}],"Q021":[{"name_id":"S046","symbol":"μ","name":["molar mass","молярная масса"],"domains":["thermodynamics","statistical_physics"],"role":"molar_mass","notes":"Молярная масса"},{"name_id":"S047","symbol":"M","name":["molar mass (M)","молярная масса (M)"],"domains":["thermodynamics"],"role":"molar_mass_alt","notes":"Часто M"}],"Q022":[{"name_id":"S048","symbol":"N","name":["number of particles","число частиц"],"domains":["statistical_physics","general"],"role":"particle_number","notes":"Число частиц / молекул"}],"Q023":[{"name_id":"S049","symbol":"n","name":["number density","концентрация частиц"],"domains":["statistical_physics","continuum_mechanics"],"role":"number_density","notes":"Концентрация частиц"}],"Q024":[{"name_id":"S050","symbol":"ν","name":["amount of substance","количество вещества"],"domains":["thermodynamics","general"],"role":"amount_of_substance","notes":"Количество вещества (моль)"},{"name_id":"S051","symbol":"n","name":["amount of substance (n)","количество вещества (n)"],"domains":["thermodynamics"],"role":"amount_of_substance_alt","notes":"Иногда n"}],"Q025":[{"name_id":"S052","symbol":"ρ","name":["density","плотность"],"domains":["continuum_mechanics","general"],"role":"density","notes":"Плотность"}],"Q026":[{"name_id":"S053","symbol":"M","name":["torque","момент силы"],"domains":["statics","mechanics"],"role":"torque","notes":"Момент силы"},{"name_id":"S054","symbol":"τ","name":["torque (τ)","момент силы (τ)"],"domains":["statics","mechanics"],"role":"torque_tau","notes":"Часто τ"}],"Q027":[{"name_id":"S055","symbol":"p","name":["pressure","давление"],"domains":["continuum_mechanics","fluid_mechanics","thermodynamics"],"role":"pressure","notes":"Давление"}],"Q028":[{"name_id":"S057","symbol":"V","name":["volume","объём"],"domains":["general","continuum_mechanics","thermodynamics"],"role":"volume","notes":"Объём"}],"Q029":[{"name_id":"S058","symbol":"T","name":["thermodynamic temperature","термодинамическая температура"],"domains":["thermodynamics"],"role":"temperature","notes":"Абсолютная температура"}],"Q030":[{"name_id":"S059","symbol":"q","name":["electric charge","электрический заряд"],"domains":["electrostatics","electromagnetism"],"role":"electric_charge","notes":"Заряд"}],"Q031":[{"name_id":"S061","symbol":"I","name":["electric current","сила тока"],"domains":["electrodynamics","circuit_theory"],"role":"electric_current","notes":"Сила тока"}],"Q032":[{"name_id":"S062","symbol":"B","name":["magnetic induction","магнитная индукция"],"domains":["magnetostatics","electromagnetism"],"role":"magnetic_induction","notes":"Магнитная индукция"}],"Q033":[{"name_id":"S063","symbol":"Φ","name":["magnetic flux","магнитный поток"],"domains":["magnetostatics","electromagnetism"],"role":"magnetic_flux","notes":"Магнитный поток"}],"Q034":[{"name_id":"S064","symbol":"C","name":["capacitance","электрическая ёмкость"],"domains":["electrostatics","circuit_theory"],"role":"capacitance","notes":"Электрическая ёмкость"}],"Q035":[{"name_id":"S065","symbol":"L","name":["inductance","индуктивность"],"domains":["magnetostatics","circuit_theory"],"role":"inductance","notes":"Индуктивность"}],"Q036":[{"name_id":"S075","symbol":"D","name":["optical power","оптическая сила"],"domains":["optics","geometrical_optics"],"role":"optical_power","notes":"Оптическая сила линзы"}],"Q037":[{"name_id":"S076","symbol":"ν","name":["frequency","частота"],"domains":["oscillations_and_waves","general"],"role":"frequency","notes":"Частота"},{"name_id":"S077","symbol":"f","name":["frequency (f)","частота (f)"],"domains":["oscillations_and_waves"],"role":"frequency_f","notes":"Часто используют f"}],"Q038":[{"name_id":"S078","symbol":"R","name":["resistance","электрическое сопротивление"],"domains":["electrodynamics","circuit_theory"],"role":"resistance","notes":"Электрическое сопротивление"}],"Q039":[{"name_id":"S079","symbol":"G","name":["conductance","электрическая проводимость"],"domains":["electrodynamics","circuit_theory"],"role":"conductance","notes":"Электрическая проводимость"}],"Q040":[{"name_id":"S080","symbol":"ρ","name":["resistivity","удельное сопротивление"],"domains":["electrodynamics"],"role":"resistivity","notes":"Удельное электрическое сопротивление (не путать с плотностью)"}],"Q041":[{"name_id":"S081","symbol":"σ","name":["conductivity","удельная электропроводность"],"domains":["electrodynamics"],"role":"conductivity","notes":"Удельная электропроводность"}],"C001":[{"name_id":"S066","symbol":"c","name":["speed of light in vacuum","скорость света в вакууме"],"domains":["special_relativity","electromagnetism","general"],"role":"speed_of_light","notes":"Скорость света"}],"C002":[{"name_id":"S067","symbol":"h","name":["Planck constant","постоянная Планка"],"domains":["quantum_mechanics"],"role":"planck_constant","notes":"Постоянная Планка"},{"name_id":"S068","symbol":"ℏ","name":["reduced Planck constant","редуцированная постоянная Планка"],"domains":["quantum_mechanics"],"role":"reduced_planck","notes":"h-bar","coefficient_value":{"expression":["/",["ref","constant","C002"],["*",["integer","2"],["symbol","pi"]]],"unit_system":"SI","exact":true,"source":{"edition":"SI 2019; ℏ = h/(2π)","url":"https://physics.nist.gov/cgi-bin/cuu/Value?hbar"}}}],"C003":[{"name_id":"S069","symbol":"G","name":["gravitational constant","гравитационная постоянная"],"domains":["general_relativity","mechanics"],"role":"gravitational_constant","notes":"Гравитационная постоянная"}],"C004":[{"name_id":"S070","symbol":"R","name":["molar gas constant","универсальная газовая постоянная"],"domains":["thermodynamics","statistical_physics"],"role":"gas_constant","notes":"Универсальная газовая постоянная"}],"C005":[{"name_id":"S071","symbol":"k","name":["Boltzmann constant","постоянная Больцмана"],"domains":["statistical_physics","thermodynamics"],"role":"boltzmann_constant","notes":"Постоянная Больцмана"},{"name_id":"S072","symbol":"k_B","name":["Boltzmann constant (k_B)","постоянная Больцмана (k_B)"],"domains":["statistical_physics"],"role":"boltzmann_constant_alt","notes":"Часто k_B"}],"C006":[{"name_id":"S073","symbol":"ε₀","name":["electric constant","электрическая постоянная"],"domains":["electrostatics","electromagnetism"],"role":"electric_constant","notes":"Электрическая постоянная"}],"C007":[{"name_id":"S074","symbol":"μ₀","name":["magnetic constant","магнитная постоянная"],"domains":["magnetostatics","electromagnetism"],"role":"magnetic_constant","notes":"Магнитная постоянная"}],"M001":[{"name_id":"S082","symbol":"π","name":["pi","пи"],"domains":["mathematics"],"role":"pi","notes":"Пи"},{"name_id":"S083","symbol":"pi","name":["pi (text)","пи (текст)"],"domains":["mathematics"],"role":"pi_text","notes":"Текстовое написание"}],"M002":[{"name_id":"S084","symbol":"e","name":["Euler's number","число Эйлера"],"domains":["mathematics"],"role":"eulers_number","notes":"Число Эйлера"}],"M003":[{"name_id":"S086","symbol":"φ","name":["golden ratio","золотое сечение"],"domains":["mathematics"],"role":"golden_ratio","notes":"Золотое сечение"},{"name_id":"S087","symbol":"ϕ","name":["golden ratio (ϕ)","золотое сечение (ϕ)"],"domains":["mathematics"],"role":"golden_ratio_alt","notes":"Вариант написания"}],"M004":[{"name_id":"S089","symbol":"γ","name":["Euler-Mascheroni constant","постоянная Эйлера-Маскерони"],"domains":["mathematics"],"role":"euler_mascheroni","notes":"Постоянная Эйлера-Маскерони"}],"M009":[{"name_id":"S097","symbol":"2π","name":["2π","два пи"],"domains":["mathematics"],"role":"two_pi","notes":"Два пи"},{"name_id":"S098","symbol":"τ","name":["tau (=2π)","тау (=2π)"],"domains":["mathematics"],"role":"tau","notes":"Тау = 2π"}],"M010":[{"name_id":"S099","symbol":"i","name":["imaginary unit","мнимая единица"],"domains":["mathematics"],"role":"imaginary_unit","notes":"Мнимая единица"},{"name_id":"S100","symbol":"j","name":["imaginary unit (j)","мнимая единица (j)"],"domains":["mathematics","circuit_theory"],"role":"imaginary_unit_j","notes":"Часто j вместо i"}],"Q042":[{"name_id":"S042","symbol":"S","name":["area","площадь"],"domains":["mechanics","electromagnetism","optics","geometry"],"role":"area","notes":"Площадь контура/поверхности; в магнитном потоке Φ = B S cos α."}],"Q043":[{"name_id":"S043","symbol":"α","name":["angle","угол"],"domains":["mechanics","electromagnetism","optics","wave_physics"],"role":"angle","notes":"Угол между физическими направлениями или угол падения/дифракции."},{"name_id":"S044","symbol":"β","name":["refracted angle","угол преломления"],"domains":["optics"],"role":"refracted_angle","notes":"Угол преломлённого луча."},{"name_id":"S045","symbol":"φ","name":["phase","фаза"],"domains":["oscillations","wave_physics","optics"],"role":"phase","notes":"Фазовый угол гармонического колебания."}],"C008":[{"name_id":"S047","symbol":"e","name":["elementary charge","элементарный заряд"],"domains":["electromagnetism","quantum_physics","photoelectric_effect"],"role":"elementary_charge","notes":"Модуль заряда электрона; в фотоэффекте e участвует в связи энергии и запирающего напряжения, а в силе Лоренца заряд частицы задаётся q."}],"Q044":[{"name_id":"S048","symbol":"k","name":["order","порядок"],"domains":["optics","wave_physics"],"role":"order","notes":"Порядок интерференционного максимума / дифракции; обычно целое k."}]}},"physi_quant":{"meta":{"version":"0.14","description":"Хаб физических величин + математических констант. Имена и символы — в usages.json. Величина несёт dimension, math_kind, invariance. math_kind и invariance — [en, ru] (language_order). math_kind[0] ∈ {scalar, vector, pseudovector, complex} для математической валидации AST. category удалён (v0.12).","created":"2026-08-13","language_order":["en","ru"],"grouping":"type → status","notes":"v0.12: category удалён; math_kind и invariance стали двуязычными массивами [en, ru]. Физическая валидация — через dimension; математическая совместимость операций — через math_kind[0] + math_ops.json. | v0.13: integrated Q042–Q044, C008 from physi_quant_additions.json | v0.14: coefficient_value — структурное числовое выражение в СИ, точность, источник и стандартная неопределённость; точное R без усечения."},"quantities":{"физическая величина":{"наблюдаемая величина":[{"id":"Q001","dimension":"[M L^2 T^{-2}]","invariance":["depends on the reference frame (except mc²)","зависит от системы отсчёта (кроме mc²)"],"notes":"Формы: кинетическая, потенциальная, внутренняя, покоя и др.","math_kind":["scalar","скаляр"]},{"id":"Q009","dimension":"[M L^2 T^{-2}]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"Работа силы и работа тока","math_kind":["scalar","скаляр"]},{"id":"Q010","dimension":"[M L^2 T^{-2}]","invariance":["depends on the process","зависит от процесса"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q003","dimension":"[M]","invariance":["invariant (rest mass)","инвариантна (масса покоя)"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q004","dimension":"[M L T^{-2}]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"","math_kind":["vector","вектор"]},{"id":"Q002","dimension":"[M L T^{-1}]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"","math_kind":["vector","вектор"]},{"id":"Q005","dimension":"[L T^{-1}]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"Скорость; начальная — через роль initial_velocity (символ v₀ по индексу)","math_kind":["vector","вектор"]},{"id":"Q006","dimension":"[L T^{-2}]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"","math_kind":["vector","вектор"]},{"id":"Q007","dimension":"[T]","invariance":["depends on the reference frame (SR)","зависит от системы отсчёта (СТО)"],"notes":"Период T — частный случай","math_kind":["scalar","скаляр"]},{"id":"Q008","dimension":"[L]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"Длина, расстояние, координата, радиус, высота, амплитуда, λ, фокус и т.д.","math_kind":["scalar","скаляр"]},{"id":"Q011","dimension":"[M L^2 T^{-3}]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"Механическая и электрическая","math_kind":["scalar","скаляр"]},{"id":"Q012","dimension":"[M L^2 T^{-3} I^{-1}]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"Потенциал и ЭДС","math_kind":["scalar","скаляр"]},{"id":"Q013","dimension":"[M T^{-2}]","invariance":["property of the system","свойство системы"],"notes":"Жёсткость пружины (закон Гука)","math_kind":["scalar","скаляр"]},{"id":"Q014","dimension":"[1]","invariance":["property of a pair of surfaces","свойство пары поверхностей"],"notes":"Коэффициент трения","math_kind":["scalar","скаляр"]},{"id":"Q015","dimension":"[1]","invariance":["property of the medium","свойство среды"],"notes":"Оптика","math_kind":["scalar","скаляр"]},{"id":"Q016","dimension":"[L^2 T^{-2} Θ^{-1}]","invariance":["property of the substance","свойство вещества"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q017","dimension":"[L^2 T^{-2}]","invariance":["property of the substance","свойство вещества"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q018","dimension":"[L^2 T^{-2}]","invariance":["property of the substance","свойство вещества"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q019","dimension":"[M^{-1} L^{-3} T^4 I^2]","invariance":["property of the medium","свойство среды"],"notes":"Относительная ε_r часто безразмерна","math_kind":["scalar","скаляр"]},{"id":"Q020","dimension":"[M L T^{-2} I^{-2}]","invariance":["property of the medium","свойство среды"],"notes":"Относительная μ_r часто безразмерна","math_kind":["scalar","скаляр"]},{"id":"Q021","dimension":"[M N^{-1}]","invariance":["property of the substance","свойство вещества"],"notes":"Также обозначается M","math_kind":["scalar","скаляр"]},{"id":"Q022","dimension":"[1]","invariance":["invariant","инвариантна"],"notes":"Число молекул / частиц","math_kind":["scalar","скаляр"]},{"id":"Q023","dimension":"[L^{-3}]","invariance":["depends on the system","зависит от системы"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q024","dimension":"[N]","invariance":["invariant","инвариантна"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q025","dimension":"[M L^{-3}]","invariance":["property of the substance / state","свойство вещества / состояния"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q026","dimension":"[M L^2 T^{-2}]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"Момент силы","math_kind":["pseudovector","псевдовектор"]},{"id":"Q027","dimension":"[M L^{-1} T^{-2}]","invariance":["depends on the system","зависит от системы"],"notes":"Давление газа / жидкости","math_kind":["scalar","скаляр"]},{"id":"Q028","dimension":"[L^3]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q029","dimension":"[Θ]","invariance":["invariant","инвариантна"],"notes":"Абсолютная температура","math_kind":["scalar","скаляр"]},{"id":"Q030","dimension":"[T I]","invariance":["invariant","инвариантна"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q031","dimension":"[I]","invariance":["depends on the system","зависит от системы"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q032","dimension":"[M T^{-2} I^{-1}]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"","math_kind":["vector","вектор"]},{"id":"Q033","dimension":"[M L^2 T^{-2} I^{-1}]","invariance":["depends on the system","зависит от системы"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q034","dimension":"[M^{-1} L^{-2} T^4 I^2]","invariance":["property of the system","свойство системы"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q035","dimension":"[M L^2 T^{-2} I^{-2}]","invariance":["property of the system","свойство системы"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q036","dimension":"[L^{-1}]","invariance":["property of the lens / system","свойство линзы / системы"],"notes":"Оптическая сила линзы. Обратна фокусному расстоянию: D = 1/F","math_kind":["scalar","скаляр"]},{"id":"Q037","dimension":"[T^{-1}]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"Частота. Обратна периоду: ν = 1/T","math_kind":["scalar","скаляр"]},{"id":"Q038","dimension":"[M L^2 T^{-3} I^{-2}]","invariance":["property of the conductor / circuit","свойство проводника / цепи"],"notes":"Сопротивление. Обратно проводимости: R = 1/G","math_kind":["scalar","скаляр"]},{"id":"Q039","dimension":"[M^{-1} L^{-2} T^3 I^2]","invariance":["property of the conductor / circuit","свойство проводника / цепи"],"notes":"Проводимость. Обратна сопротивлению: G = 1/R","math_kind":["scalar","скаляр"]},{"id":"Q040","dimension":"[M L^3 T^{-3} I^{-2}]","invariance":["property of the substance","свойство вещества"],"notes":"Удельное электрическое сопротивление. Обратно удельной электропроводности","math_kind":["scalar","скаляр"]},{"id":"Q041","dimension":"[M^{-1} L^{-3} T^3 I^2]","invariance":["property of the substance","свойство вещества"],"notes":"Удельная электропроводность. Обратна удельному сопротивлению: σ = 1/ρ","math_kind":["scalar","скаляр"]},{"id":"Q042","dimension":"[L^2]","invariance":["depends on the geometry / reference frame","зависит от геометрии / системы отсчёта"],"notes":"Площадь поверхности или сечения; используется в магнитном потоке и других геометрических связях.","math_kind":["scalar","скаляр"]},{"id":"Q043","dimension":"[1]","invariance":["depends on the chosen angular reference","зависит от выбранного углового отсчёта"],"notes":"Плоский угол и фаза; α, β — углы падения/преломления, φ — фаза.","math_kind":["scalar","скаляр"]},{"id":"Q044","dimension":"[1]","invariance":["discrete index chosen by the interference/diffraction condition","дискретный индекс, задаваемый условием интерференции/дифракции"],"notes":"Порядок интерференционного максимума или дифракции; обычно целое k.","math_kind":["scalar","скаляр"]}],"фундаментальная константа":[{"id":"C001","dimension":"[L T^{-1}]","si_unit":["metre per second","метр в секунду"],"invariance":["invariant (in vacuum)","инвариантна (в вакууме)"],"notes":"Скорость света в вакууме","value":299792458,"value_unit":"m/s","exact":true,"notes_value":"Точное значение (определение метра)","math_kind":["scalar","скаляр"],"coefficient_value":{"expression":["*",["decimal","2.99792458"],["^",["integer","10"],["integer","8"]]],"unit_system":"SI","exact":true,"standard_uncertainty":{"mantissa":"0","exponent":"8","unit_system":"SI"},"source":{"edition":"SI 2019","url":"https://www.bipm.org/en/measurement-units/si-defining-constants"}}},{"id":"C002","dimension":"[M L^2 T^{-1}]","si_unit":["joule second","джоуль-секунда"],"invariance":["invariant","инвариантна"],"notes":"Квантовая физика, фотоэффект","value":6.62607015e-34,"value_unit":"J·s","exact":true,"notes_value":"Точное значение (SI с 2019)","math_kind":["scalar","скаляр"],"coefficient_value":{"expression":["*",["decimal","6.62607015"],["^",["integer","10"],["integer","-34"]]],"unit_system":"SI","exact":true,"standard_uncertainty":{"mantissa":"0","exponent":"-34","unit_system":"SI"},"source":{"edition":"SI 2019","url":"https://www.bipm.org/en/measurement-units/si-defining-constants"}}},{"id":"C003","dimension":"[M^{-1} L^3 T^{-2}]","si_unit":["cubic metre per kilogram second squared","м³/(кг·с²)"],"invariance":["invariant","инвариантна"],"notes":"Закон всемирного тяготения","value":6.6743e-11,"value_unit":"m³·kg⁻¹·s⁻²","exact":false,"uncertainty":1.5e-15,"notes_value":"CODATA 2018/2022","math_kind":["scalar","скаляр"],"coefficient_value":{"expression":["*",["decimal","6.67430"],["^",["integer","10"],["integer","-11"]]],"unit_system":"SI","exact":false,"standard_uncertainty":{"mantissa":"0.00015","exponent":"-11","unit_system":"SI"},"source":{"edition":"CODATA 2022","url":"https://physics.nist.gov/cuu/Constants/"}}},{"id":"C004","dimension":"[M L^2 T^{-2} Θ^{-1} N^{-1}]","si_unit":["joule per mole kelvin","джоуль/(моль·К)"],"invariance":["invariant","инвариантна"],"notes":"Уравнение Менделеева-Клапейрона","value":8.31446261815324,"value_unit":"J·mol⁻¹·K⁻¹","exact":true,"notes_value":"Точное R = N_A k_B = 8.31446261815324 Дж/(моль·К), SI с 2019","math_kind":["scalar","скаляр"],"coefficient_value":{"expression":["decimal","8.31446261815324"],"unit_system":"SI","exact":true,"standard_uncertainty":{"mantissa":"0","exponent":"0","unit_system":"SI"},"source":{"edition":"SI 2019; R = N_A k_B","url":"https://www.bipm.org/en/measurement-units/si-defining-constants"}}},{"id":"C005","dimension":"[M L^2 T^{-2} Θ^{-1}]","si_unit":["joule per kelvin","джоуль на кельвин"],"invariance":["invariant","инвариантна"],"notes":"Молекулярно-кинетическая теория","value":1.380649e-23,"value_unit":"J·K⁻¹","exact":true,"notes_value":"Точное значение (SI с 2019)","math_kind":["scalar","скаляр"],"coefficient_value":{"expression":["*",["decimal","1.380649"],["^",["integer","10"],["integer","-23"]]],"unit_system":"SI","exact":true,"standard_uncertainty":{"mantissa":"0","exponent":"-23","unit_system":"SI"},"source":{"edition":"SI 2019","url":"https://www.bipm.org/en/measurement-units/si-defining-constants"}}},{"id":"C006","dimension":"[M^{-1} L^{-3} T^4 I^2]","si_unit":["farad per metre","фарад на метр"],"invariance":["invariant","инвариантна"],"notes":"Электрическая постоянная вакуума","value":8.8541878128e-12,"value_unit":"F·m⁻¹","exact":false,"notes_value":"≈ 1/(μ₀·c²). Точность определяется μ₀ и c","math_kind":["scalar","скаляр"],"coefficient_value":{"expression":["*",["decimal","8.8541878128"],["^",["integer","10"],["integer","-12"]]],"unit_system":"SI","exact":false,"standard_uncertainty":{"mantissa":"0.0000000013","exponent":"-12","unit_system":"SI"},"source":{"edition":"CODATA 2018","url":"https://physics.nist.gov/cuu/Constants/"}}},{"id":"C007","dimension":"[M L T^{-2} I^{-2}]","si_unit":["henry per metre","генри на метр"],"invariance":["invariant","инвариантна"],"notes":"Магнитная постоянная вакуума","value":1.25663706212e-06,"value_unit":"H·m⁻¹","exact":false,"notes_value":"μ₀ = 2·α·h/(e²·c) после переопределения SI 2019","math_kind":["scalar","скаляр"],"coefficient_value":{"expression":["*",["decimal","1.25663706212"],["^",["integer","10"],["integer","-6"]]],"unit_system":"SI","exact":false,"standard_uncertainty":{"mantissa":"0.00000000019","exponent":"-6","unit_system":"SI"},"source":{"edition":"CODATA 2018","url":"https://physics.nist.gov/cuu/Constants/"}}},{"id":"C008","dimension":"[T I]","si_unit":["coulomb","кулон"],"invariance":["invariant","инвариантна"],"notes":"Элементарный заряд; используется в квантовых и электромагнитных связях.","value":1.602176634e-19,"value_unit":"C","exact":true,"notes_value":"Точное значение (SI с 2019)","math_kind":["scalar","скаляр"],"coefficient_value":{"expression":["*",["decimal","1.602176634"],["^",["integer","10"],["integer","-19"]]],"unit_system":"SI","exact":true,"standard_uncertainty":{"mantissa":"0","exponent":"-19","unit_system":"SI"},"source":{"edition":"SI 2019","url":"https://www.bipm.org/en/measurement-units/si-defining-constants"}}}]},"математическая константа":{"фундаментальная":[{"id":"M001","dimension":"[1]","value":3.141592653589793,"exact":false,"notes_value":"Архимедова константа. Отношение длины окружности к диаметру","invariance":["invariant","инвариантна"],"notes":"Фундаментальная математическая константа","math_kind":["scalar","скаляр"]},{"id":"M002","dimension":"[1]","value":2.718281828459045,"exact":false,"notes_value":"Основание натурального логарифма","invariance":["invariant","инвариантна"],"notes":"Число e","math_kind":["scalar","скаляр"]},{"id":"M003","dimension":"[1]","value":1.618033988749895,"exact":true,"notes_value":"(1 + √5)/2 — точное значение","invariance":["invariant","инвариантна"],"notes":"Золотое сечение / золотая пропорция","math_kind":["scalar","скаляр"]},{"id":"M004","dimension":"[1]","value":0.5772156649015329,"exact":false,"notes_value":"Предел (H_n - ln n)","invariance":["invariant","инвариантна"],"notes":"Постоянная Эйлера — Маскерони","math_kind":["scalar","скаляр"]},{"id":"M009","dimension":"[1]","value":6.283185307179586,"exact":false,"notes_value":"2π (иногда обозначается τ)","invariance":["invariant","инвариантна"],"notes":"Полный оборот в радианах. Часто удобнее π в формулах","math_kind":["scalar","скаляр"]},{"id":"M010","dimension":"[1]","value":"0 + 1i","exact":true,"notes_value":"i² = -1","invariance":["invariant","инвариантна"],"notes":"Основание комплексных чисел","math_kind":["complex","комплексное"]}]}}},"constraints":{"meta":{"id":"math_data.constraints","version":"0.1.0","created":"2026-10-31","description":"Базовые школьные ограничения над действительными числами для проверки допустимости преобразований относительно исходного выражения.","status":"registry-data; interpreter required","language":"ru","number_model":"exact integers and reduced rationals; symbolic real expressions","companion":"math_data/transformations.json"},"notation":{"ast":"prefix arrays: [operator, argument1, ...]; metavariables begin with $; integer literals ['int','2']; rational literals ['rat','1','2']","predicates":"prefix arrays [predicate, expression, ...]; repeated metavariable requires structural equality","numbers":"Integer values are strings, not JavaScript floating-point values.","logic":"conditions are conjunctions unless explicitly wrapped in ['or',...]; unknown never means true."},"sets":{"R":{"description":"Действительные числа","includes":["Q","Z","N0"]},"Q":{"description":"Рациональные числа"},"Z":{"description":"Целые числа"},"N0":{"description":"Неотрицательные целые числа"},"N":{"description":"Положительные целые числа"}},"predicates":{"defined":{"arity":1,"meaning":"Выражение определено на рассматриваемой области"},"real":{"arity":1,"meaning":"Принадлежит R"},"rational":{"arity":1,"meaning":"Принадлежит Q"},"integer":{"arity":1,"meaning":"Принадлежит Z"},"nonnegative_integer":{"arity":1,"meaning":"Принадлежит N0"},"positive_integer":{"arity":1,"meaning":"Принадлежит N"},"nonzero":{"arity":1,"meaning":"Не равно 0"},"positive":{"arity":1,"meaning":"Строго больше 0"},"nonnegative":{"arity":1,"meaning":"Больше либо равно 0"},"negative":{"arity":1,"meaning":"Строго меньше 0"},"le":{"arity":2,"meaning":"Первый аргумент ≤ второго"},"ge":{"arity":2,"meaning":"Первый аргумент ≥ второго"},"lt":{"arity":2,"meaning":"Первый аргумент \u003c второго"},"gt":{"arity":2,"meaning":"Первый аргумент > второго"},"eq":{"arity":2,"meaning":"Первый аргумент равен второму"},"neq":{"arity":2,"meaning":"Первый аргумент не равен второму"},"even":{"arity":1,"meaning":"Чётное целое"},"odd":{"arity":1,"meaning":"Нечётное целое"},"reduced_rational_exponent":{"arity":1,"meaning":"Показатель имеет приведённую рациональную форму p/q, q>0"},"even_denominator":{"arity":1,"meaning":"У приведённой рациональной дроби q чётное"},"odd_denominator":{"arity":1,"meaning":"У приведённой рациональной дроби q нечётное"},"and":{"variadic":true,"meaning":"Все условия"},"or":{"variadic":true,"meaning":"Хотя бы одно условие"},"not":{"arity":1,"meaning":"Отрицание условия"}},"domain_rules":[{"id":"division","match":["div","$a","$b"],"requires":[["nonzero","$b"]]},{"id":"integer_power_zero","match":["pow","$a",["int","0"]],"requires":[["nonzero","$a"]]},{"id":"integer_power_negative","match":["pow","$a","$e"],"when":[["integer","$e"],["negative","$e"]],"requires":[["nonzero","$a"]]},{"id":"rational_power_even_positive","match":["pow","$a","$e"],"when":[["reduced_rational_exponent","$e"],["even_denominator","$e"],["positive","$e"]],"requires":[["nonnegative","$a"]]},{"id":"rational_power_even_negative","match":["pow","$a","$e"],"when":[["reduced_rational_exponent","$e"],["even_denominator","$e"],["negative","$e"]],"requires":[["positive","$a"]]},{"id":"rational_power_odd_negative","match":["pow","$a","$e"],"when":[["reduced_rational_exponent","$e"],["odd_denominator","$e"],["negative","$e"]],"requires":[["nonzero","$a"]]},{"id":"sqrt","match":["sqrt","$a"],"requires":[["nonnegative","$a"]]},{"id":"nth_root_degree","match":["root","$a","$n"],"requires":[["positive_integer","$n"]]},{"id":"nth_root_even_degree","match":["root","$a","$n"],"when":[["even","$n"]],"requires":[["nonnegative","$a"]]},{"id":"natural_log","match":["ln","$a"],"requires":[["positive","$a"]]},{"id":"logarithm","match":["log","$b","$a"],"requires":[["positive","$b"],["neq","$b",["int","1"]],["positive","$a"]]},{"id":"tangent","match":["tan","$a"],"requires":[["nonzero",["cos","$a"]]]},{"id":"cotangent","match":["cot","$a"],"requires":[["nonzero",["sin","$a"]]]},{"id":"arcsine","match":["asin","$a"],"requires":[["ge","$a",["int","-1"]],["le","$a",["int","1"]]]},{"id":"arccosine","match":["acos","$a"],"requires":[["ge","$a",["int","-1"]],["le","$a",["int","1"]]]},{"id":"factorial","match":["factorial","$n"],"requires":[["nonnegative_integer","$n"]]}],"policy":{"start":"Each independent caret starts with its own original expression or relation and original domain.","comparison_domain":"The original domain plus explicitly committed assumptions is the reference for every later history entry.","inherited_conditions":"Restrictions of the original expression survive cancellation and every normalization step.","candidate_definedness":"A candidate must be defined everywhere in the current committed comparison domain; extra requirements cannot be silently accepted.","extra_assumptions":"An additional assumption can be adopted only as an explicit conditional step; record it and do not silently mutate the original domain.","value_of_unknown":"unknown; never assume that missing domain rules prove unrestricted real-domain behavior.","outcomes":["proved","conditional","rejected","unknown"],"equivalence_types":["expression_identity_on_domain","solution_set_equivalence","conditional_equivalence"],"physical_dimension":"Not a replacement for equality; dimension matching is a separate compatibility property.","different_problems":"Start a new independent caret instead of implicitly introducing a system of equations."},"examples":[{"expression":["div","$x","$x"],"condition":["nonzero","$x"],"note":"Cancellation preserves x≠0 in original domain."},{"expression":["pow","$x",["int","-1"]],"condition":["nonzero","$x"]},{"expression":["sqrt",["pow","$x",["int","2"]]],"condition":["real","$x"]},{"expression":["ln","$x"],"condition":["positive","$x"]},{"expression":["pow","$x",["int","0"]],"condition":["nonzero","$x"]}]},"AST":{"schema_version":"4.1","id":"AST","description":"Однооператорные схемы + aliases. Без списка structures: дерево строится buildSchemeAst(scheme, arity).","schemes":{"ratio":{"name":["ratio","отношение"],"description":"O1 = O2 / O3","fixed_arity":2,"operand_count":3},"product":{"name":["product","произведение"],"description":"O1 = O2 · … · O_{n+1}","min_arity":2,"operand_count_from_arity":"arity+1"},"sum":{"name":["sum","сумма"],"description":"O1 = O2 + … + O_{n+1}","min_arity":2,"operand_count_from_arity":"arity+1"},"reciprocal_sum":{"name":["reciprocal_sum","сумма обратных"],"description":"1/O1 = 1/O2 + … + 1/O_{n+1}","min_arity":2,"operand_count_from_arity":"arity+1"},"unary_delta":{"name":["delta","приращение Δ"],"description":"O1 = Δ(O2)","fixed_arity":1,"operand_count":2,"unary":true,"op":"delta"},"unary_neg":{"name":["negation","отрицание"],"description":"O1 = −(O2)","fixed_arity":1,"operand_count":2,"unary":true,"op":"neg"},"unary_sin":{"name":["sine","синус"],"description":"O1 = sin(O2)","fixed_arity":1,"operand_count":2,"unary":true,"op":"sin"},"unary_cos":{"name":["cosine","косинус"],"description":"O1 = cos(O2)","fixed_arity":1,"operand_count":2,"unary":true,"op":"cos"},"unary_sqrt":{"name":["square root","квадратный корень"],"description":"O1 = √(O2)","fixed_arity":1,"operand_count":2,"unary":true,"op":"sqrt"},"unary_inv":{"name":["reciprocal","обратная величина"],"description":"O1 = 1/(O2)","fixed_arity":1,"operand_count":2,"unary":true,"op":"inv"},"square":{"name":["square","квадрат"],"description":"O1 = O2²","fixed_arity":1,"operand_count":2,"op":"pow","exponent":2},"power":{"name":["power","степень"],"description":"O1 = O2 ^ O3  (показатель — num или величина)","fixed_arity":2,"operand_count":3,"op":"pow"}},"aliases":{"A1":{"scheme":"ratio"},"A2":{"scheme":"product","arity":2},"A3":{"scheme":"product","arity":3},"A5":{"scheme":"sum","arity":2},"A18":{"scheme":"reciprocal_sum","arity":2},"AU_delta":{"scheme":"unary_delta","arity":1},"AU_neg":{"scheme":"unary_neg","arity":1},"AU_sin":{"scheme":"unary_sin","arity":1},"AU_cos":{"scheme":"unary_cos","arity":1},"AU_sqrt":{"scheme":"unary_sqrt","arity":1},"AU_inv":{"scheme":"unary_inv","arity":1},"AU_sq":{"scheme":"square","arity":1},"A_pow":{"scheme":"power","arity":2}}},"quantity_constraints":{"meta":{"version":"0.1","description":"Исходные ОДЗ компонентов fis_data: знаковые и дискретные ограничения. Не запрещают ввод и не доказывают равенство физических формул.","created":"2026-10-30","sources":["physi_quant.json","usages.json"],"grouping":"ranges → quantity_id; roles override ranges","semantics":{"unrestricted":"x∈R, знак не ограничен","nonnegative":"x≥0, ноль допустим","positive":"x>0, ноль исключён","positive_zero_limit":"x>0, ноль исключён, разрешено исследовать x→0+ как предел","integer_nonnegative":"x∈Z, x≥0","integer":"x∈Z","not_orderable":"скалярные сравнения x≥0/x>0 неприменимы"},"notes":"Базовые ограничения ориентированы на стандартные устойчивые/пассивные модели. Отсутствие записи означает отсутствие предпосылки. Граница x→0+ не гарантирует существования предела выражения."},"ranges":{"unrestricted":["Q001","Q007","Q008","Q009","Q010","Q011","Q012","Q019","Q020","Q027","Q030","Q031","Q033","Q036","Q043"],"nonnegative":["Q003","Q013","Q014","Q016","Q017","Q018","Q023","Q024","Q025","Q028","Q034","Q035","Q037","Q038","Q039","Q040","Q041","Q042"],"positive":["Q021","C001","C002","C003","C004","C005","C006","C007","C008","M001","M002","M003","M004","M009"],"positive_zero_limit":["Q015","Q029"],"integer_nonnegative":["Q022"],"integer":["Q044"],"not_orderable":["Q002","Q004","Q005","Q006","Q026","Q032","M010"]},"roles":{"Q007":{"period":"positive_zero_limit"},"Q008":{"length":"nonnegative","path_length":"nonnegative","radius":"nonnegative","distance":"nonnegative","amplitude":"nonnegative","wavelength":"positive_zero_limit"}},"caveats":{"Q007":"Время отсчёта может быть отрицательным; период строго положителен.","Q008":"Координата, высота, фокусное расстояние и разность хода могут иметь знак; длина, путь, радиус, расстояние, амплитуда — неотрицательны. Длина волны >0, ноль — граница.","Q013":"Жёсткость неотрицательна в обычной устойчивой модели.","Q015":"Для обычной оптики n>0, 0 — предельное значение. Нулевой и отрицательный эффективный показатель возможны в специальных средах; нужен иной профиль.","Q016":"Обычная стабильная термодинамика; отрицательная теплоёмкость специальных систем требует другого профиля.","Q019":"Диэлектрическая проницаемость в общем случае не обязана быть положительной.","Q020":"Магнитная проницаемость в общем случае не обязана быть положительной.","Q027":"Давление может быть избыточным/относительным и отрицательным; для абсолютного давления понадобится отдельная роль.","Q029":"T>0 для обычного термодинамического процесса; абсолютный ноль отмечен как предельное состояние.","Q034":"Ёмкость, индуктивность и параметры проводимости неотрицательны для обычных пассивных элементов; активные/дифференциальные модели могут отличаться.","Q037":"Обычная физическая частота неотрицательна; знаковые спектральные частоты требуют другого профиля."}},"physi_coefficients":{"schema_version":"1.1.0","id":"physi_coefficients","description":"Компактный обратный индекс безразмерных коэффициентных выражений формул fis_data. Включает полный множитель, например (2*k+1)/2, а не только числовую часть. Не является новым реестром физических законов.","source":{"formulas":"physi_formulas.json","formulas_sha":"7a1ed63df375a7b39358e25df41a0d75f54d50d9","ast":"AST.json","quantities":"physi_quant.json","usages":"usages.json"},"semantics":{"key":"Нормализованное безразмерное коэффициентное выражение. Символы k, sin(alpha), cos(alpha), omega*t и т. п. не считаются числовыми константами.","relation":"Для каждого индекса i: numerator[i] = coefficient * denominator[i], при сохранении роли, условий и области определения исходной формулы. Для kind=equation равенство определено законом.","numerators":"P###( #defined | #expr | #lhs ) — определяемая величина, выражение или левая часть исходной формулы.","denominators":"P###(#expr | #rhs) или Q###.role — размерностная основа; 1 для полностью безразмерного выражения; составные основы указываются как ссылки-композиции.","pairing":"numerators[i] и denominators[i] относятся к одной формуле; порядок массивов параллельный.","normalization":"Размерностные множители не включаются в ключ; безразмерные параметры и функции включаются целиком. Суммы размерных слагаемых не раскладываются на отдельные коэффициенты.","mathematical_constants":"M009 (2π) нормализуется как 2*pi без десятичного приближения.","equation_notice":"Для явно записанных EQ сохраняется отношение lhs/rhs=1 как утверждение закона, а не как автоматическое сокращение независимых физических сущностей.","not_covered":"Доказательство физической эквивалентности разных законов, ОДЗ и зависимости коэффициентов от контекста выполняет Matchin, а не этот индекс.","expressions":"Структурное выражение каждого ключа. Раскрывается тем же интерпретатором, что приставки и coefficient_value констант. parameter требует связывания; symbol pi сохраняется точно. Строка ключа не разбирается при выполнении."},"entries_count":72,"coefficients":{"1":{"numerators":["P110#defined","P111#defined","P210#expr","P211#expr","P212#expr","P213#expr","P214#expr","P215#expr","P001#defined","P003#defined","P004#defined","P005#defined","P035#defined","P036#defined","P011#defined","P014#defined","P009#defined","P025#defined","P027#defined","P019#defined","P020#defined","P013#defined","P018#defined","P030#defined","P029#defined","P220#expr","P221#expr","P222#expr","P006#defined","P230#expr","P240#expr","P002#defined","P241#expr","P242#expr","P250#expr","P251#expr","P252#expr","P253#expr","P270#expr","P271#expr","P273#expr","P274#expr","P280#expr","P010#lhs","P290#expr","P291#expr","P012#lhs","P022#lhs","P031#lhs","P032#lhs"],"denominators":["P110#expr","P111#expr","P210#expr","P211#expr","P212#expr","P213#expr","P214#expr","P215#expr","P001#expr","P003#expr","P004#expr","P005#expr","P035#expr","P036#expr","P011#expr","P014#expr","P009#expr","P025#expr","P027#expr","P019#expr","P020#expr","P013#expr","P018#expr","P030#expr","P029#expr","P220#expr","P221#expr","P222#expr","P006#expr","P230#expr","P240#expr","P002#expr","P241#expr","P242#expr","P250#expr","P251#expr","P252#expr","P253#expr","P270#expr","P271#expr","P273#expr","P274#expr","P280#expr","P010#rhs","P290#expr","P291#expr","P012#rhs","P022#rhs","P031#rhs","P032#rhs"],"expression":["integer","1"]},"2":{"numerators":["P231#expr"],"denominators":["P230#expr"],"expression":["integer","2"]},"-1":{"numerators":["P028#defined"],"denominators":["P242#expr"],"expression":["neg",["integer","1"]]},"(2*k+1)/2":{"numerators":["P034#defined"],"denominators":["Q008.wavelength"],"expression":["/",["+",["*",["integer","2"],["parameter","k"]],["integer","1"]],["integer","2"]]},"1/2":{"numerators":["P112#defined","P007#defined","P008#defined"],"denominators":["P211#expr","P213#expr","P215#expr"],"expression":["/",["integer","1"],["integer","2"]]},"2*k":{"numerators":["P200#expr"],"denominators":["1"],"expression":["*",["integer","2"],["parameter","k"]]},"2*k+1":{"numerators":["P201#expr","P202#expr"],"denominators":["1","Q008.wavelength"],"expression":["+",["*",["integer","2"],["parameter","k"]],["integer","1"]]},"2*pi":{"numerators":["P015#defined","P016#defined"],"denominators":["P251#expr","P253#expr"],"expression":["*",["integer","2"],["symbol","pi"]]},"2/3":{"numerators":["P021#defined"],"denominators":["P230#expr"],"expression":["/",["integer","2"],["integer","3"]]},"cos(alpha)":{"numerators":["P281#expr","P026#defined"],"denominators":["1","P280#expr"],"expression":["call","cos",["parameter","alpha"]]},"k":{"numerators":["P033#defined"],"denominators":["Q008.wavelength"],"expression":["parameter","k"]},"omega*t":{"numerators":["P260#expr"],"denominators":["1"],"expression":["*",["parameter","omega"],["parameter","t"]]},"omega*t+phi0":{"numerators":["P261#expr"],"denominators":["1"],"expression":["+",["*",["parameter","omega"],["parameter","t"]],["parameter","phi0"]]},"sin(alpha)":{"numerators":["P272#expr","P023#defined","P024#defined"],"denominators":["1","P271#expr","P274#expr"],"expression":["call","sin",["parameter","alpha"]]},"sin(omega*t+phi0)":{"numerators":["P262#expr","P017#defined"],"denominators":["1","Q008.amplitude"],"expression":["call","sin",["+",["*",["parameter","omega"],["parameter","t"]],["parameter","phi0"]]]}}},"transformations_catalog":{"schema_version":"3.1.0","id":"math_transformation_catalog","description":"Декларативный строковый каталог правил преобразования: единая запись перехода, отдельные условия и режим исполнения. AST строится при загрузке.","source":{"rules":"math_data/transformations.json","domain_constraints":"math_data/constraints.json"},"rule_count":79,"rule_order":"Сохранён порядок правил исходного реестра; несколько эквивалентных порядков операндов не размножают одну запись.","expression_semantics":{"rewrite":"Одна запись правила с корневым разделителем ⇔ или ⇒. Для двух выражений ⇔ обозначает метаязыковую эквивалентность значений при исходной ОДЗ и условиях; это не булева операция над числами. Для двух отношений/коллекций ⇔ обозначает равносильность утверждений, ⇒ — одностороннее следствие. Смешанные типы сторон запрещены. Компилятор разделяет правило по корневому оператору, затем строит дерево каждой стороны соответствующего типа.","metavariables":"x, y, a, b, c, d, l, r, m, n и t — шаблонные операнды, а не конкретные именованные переменные.","log_notation":"log(a; b): a — основание (a > 0, a ≠ 1), b — аргумент (b > 0).","conditions":"null или одна строка логической коллекции. Все прежние массивы условий интерпретируются как конъюнкции.","direction":"Порядок сторон задаёт штатное направление применения слева направо. mode=normalize — автоматическая нормализация; mode=manual_only — подтверждённое действие. ⇔ само по себе не разрешает автоматическое обратное раскрытие.","presentation":"Для эквивалентности двух выражений справочник может отображать корневой ⇔ как привычное =. Для отношений и коллекций сохраняется ⇔ или ⇒. Проекция не меняет исходное правило.","parameters":"Параметры, если объявлены, связываются до применения. Шаблонные переменные и условия сохраняют прежнюю семантику."},"operator_laws":{"scope":"default_number_domain R: scalar real arithmetic only","properties":{"add":["associative","commutative"],"mul":["associative","commutative"]},"matching":"Rule patterns are matched modulo the declared associative and commutative laws. One canonical rule covers equivalent operand orderings and associative groupings.","type_safety":"These laws apply only when operands satisfy the scalar real-number domain. Do not infer commutativity of multiplication for vectors, matrices, or other non-scalar operands."},"pattern_matching":{"mode":"associative_commutative","meaning":"Сопоставление правил допускает перестановку и перегруппировку операндов для операторов, объявленных коммутативными и сочетательными.","scope":"Только область действительных скаляров R. Свойства не переносятся автоматически на векторы, матрицы и другие типы.","canonical_form":"Каждое правило записывается одной канонической строкой. Генерация дублирующих правил и перебор перестановок не требуются."},"rules":[{"rule_id":"A001","family":"arithmetic","mode":"normalize","rewrite":"x + 0 ⇔ x","conditions":null},{"rule_id":"A003","family":"arithmetic","mode":"normalize","rewrite":"x − 0 ⇔ x","conditions":null},{"rule_id":"A004","family":"arithmetic","mode":"normalize","rewrite":"x − x ⇔ 0","conditions":null},{"rule_id":"A005","family":"arithmetic","mode":"normalize","rewrite":"x + −x ⇔ 0","conditions":null},{"rule_id":"A006","family":"arithmetic","mode":"normalize","rewrite":"−−x ⇔ x","conditions":null},{"rule_id":"A007","family":"arithmetic","mode":"normalize","rewrite":"x * 1 ⇔ x","conditions":null},{"rule_id":"A009","family":"arithmetic","mode":"normalize","rewrite":"x * 0 ⇔ 0","conditions":null},{"rule_id":"A011","family":"arithmetic","mode":"normalize","rewrite":"−0 ⇔ 0","conditions":null},{"rule_id":"A012","family":"arithmetic","mode":"normalize","rewrite":"x − y ⇔ x + −y","conditions":null},{"rule_id":"A013","family":"arithmetic","mode":"normalize","rewrite":"−x * y ⇔ −(x * y)","conditions":null},{"rule_id":"A015","family":"arithmetic","mode":"normalize","rewrite":"x ^ 1 ⇔ x","conditions":null},{"rule_id":"R001","family":"rational","mode":"normalize","rewrite":"x / 1 ⇔ x","conditions":null},{"rule_id":"R002","family":"rational","mode":"normalize","rewrite":"0 / x ⇔ 0","conditions":"x ≠ 0"},{"rule_id":"R003","family":"rational","mode":"normalize","rewrite":"x / x ⇔ 1","conditions":"x ≠ 0"},{"rule_id":"R004","family":"rational","mode":"normalize","rewrite":"a * b / (a * c) ⇔ b / c","conditions":"a ≠ 0 ∧ c ≠ 0"},{"rule_id":"R005","family":"rational","mode":"normalize","rewrite":"a / c + b / c ⇔ (a + b) / c","conditions":"c ≠ 0"},{"rule_id":"R006","family":"rational","mode":"normalize","rewrite":"a / c − b / c ⇔ (a − b) / c","conditions":"c ≠ 0"},{"rule_id":"R007","family":"rational","mode":"normalize","rewrite":"a / b + c / d ⇔ (a * d + c * b) / (b * d)","conditions":"b ≠ 0 ∧ d ≠ 0"},{"rule_id":"R008","family":"rational","mode":"normalize","rewrite":"a / b * (c / d) ⇔ a * c / (b * d)","conditions":"b ≠ 0 ∧ d ≠ 0"},{"rule_id":"R009","family":"rational","mode":"normalize","rewrite":"a / b / (c / d) ⇔ a * d / (b * c)","conditions":"b ≠ 0 ∧ c ≠ 0 ∧ d ≠ 0"},{"rule_id":"P001","family":"powers","mode":"normalize","rewrite":"x ^ 0 ⇔ 1","conditions":"x ≠ 0"},{"rule_id":"P002","family":"powers","mode":"normalize","rewrite":"x ^ −n ⇔ 1 / x ^ n","conditions":"n ∈ N ∧ x ≠ 0"},{"rule_id":"P003","family":"powers","mode":"normalize","rewrite":"x ^ m * x ^ n ⇔ x ^ (m + n)","conditions":"x ≠ 0 ∧ m ∈ Z ∧ n ∈ Z"},{"rule_id":"P004","family":"powers","mode":"normalize","rewrite":"x ^ m / x ^ n ⇔ x ^ (m − n)","conditions":"x ≠ 0 ∧ m ∈ Z ∧ n ∈ Z"},{"rule_id":"P005","family":"powers","mode":"normalize","rewrite":"(x ^ m) ^ n ⇔ x ^ (m * n)","conditions":"x ≠ 0 ∧ m ∈ Z ∧ n ∈ Z"},{"rule_id":"P006","family":"powers","mode":"normalize","rewrite":"(x * y) ^ n ⇔ x ^ n * y ^ n","conditions":"n ∈ N"},{"rule_id":"P007","family":"powers","mode":"normalize","rewrite":"(x / y) ^ n ⇔ x ^ n / y ^ n","conditions":"n ∈ N ∧ y ≠ 0"},{"rule_id":"P008","family":"powers","mode":"normalize","rewrite":"(-x) ^ 2 ⇔ x ^ 2","conditions":null},{"rule_id":"P009","family":"powers","mode":"normalize","rewrite":"(x + y) ^ 2 ⇔ x ^ 2 + 2 * x * y + y ^ 2","conditions":null},{"rule_id":"P010","family":"powers","mode":"normalize","rewrite":"(x − y) ^ 2 ⇔ x ^ 2 − 2 * x * y + y ^ 2","conditions":null},{"rule_id":"S001","family":"roots","mode":"normalize","rewrite":"sqrt(x ^ 2) ⇔ |x|","conditions":"x ∈ R"},{"rule_id":"S002","family":"roots","mode":"normalize","rewrite":"sqrt(x) ^ 2 ⇔ x","conditions":"x ≥ 0"},{"rule_id":"S003","family":"roots","mode":"normalize","rewrite":"sqrt(a * b) ⇔ sqrt(a) * sqrt(b)","conditions":"a ≥ 0 ∧ b ≥ 0"},{"rule_id":"S004","family":"roots","mode":"normalize","rewrite":"sqrt(a / b) ⇔ sqrt(a) / sqrt(b)","conditions":"a ≥ 0 ∧ b > 0"},{"rule_id":"S005","family":"absolute","mode":"normalize","rewrite":"|−x| ⇔ |x|","conditions":null},{"rule_id":"S006","family":"absolute","mode":"normalize","rewrite":"||x|| ⇔ |x|","conditions":null},{"rule_id":"S007","family":"absolute","mode":"normalize","rewrite":"|x| ^ 2 ⇔ x ^ 2","conditions":"x ∈ R"},{"rule_id":"S008","family":"absolute","mode":"normalize","rewrite":"|a * b| ⇔ |a| * |b|","conditions":"a ∈ R ∧ b ∈ R"},{"rule_id":"T001","family":"trigonometry","mode":"normalize","rewrite":"sin(−x) ⇔ −sin(x)","conditions":"x ∈ R"},{"rule_id":"T002","family":"trigonometry","mode":"normalize","rewrite":"cos(−x) ⇔ cos(x)","conditions":"x ∈ R"},{"rule_id":"T003","family":"trigonometry","mode":"normalize","rewrite":"tan(x) ⇔ sin(x) / cos(x)","conditions":"cos(x) ≠ 0"},{"rule_id":"T004","family":"trigonometry","mode":"normalize","rewrite":"cot(x) ⇔ cos(x) / sin(x)","conditions":"sin(x) ≠ 0"},{"rule_id":"T005","family":"trigonometry","mode":"normalize","rewrite":"sin(x) ^ 2 + cos(x) ^ 2 ⇔ 1","conditions":"x ∈ R"},{"rule_id":"L001","family":"logarithms","mode":"normalize","rewrite":"ln(a * b) ⇔ ln(a) + ln(b)","conditions":"a > 0 ∧ b > 0"},{"rule_id":"L002","family":"logarithms","mode":"normalize","rewrite":"ln(a / b) ⇔ ln(a) − ln(b)","conditions":"a > 0 ∧ b > 0"},{"rule_id":"L003","family":"logarithms","mode":"normalize","rewrite":"ln(exp(x)) ⇔ x","conditions":"x ∈ R"},{"rule_id":"L004","family":"logarithms","mode":"normalize","rewrite":"exp(ln(x)) ⇔ x","conditions":"x > 0"},{"rule_id":"L005","family":"logarithms","mode":"normalize","rewrite":"ln(1) ⇔ 0","conditions":null},{"rule_id":"L006","family":"logarithms","mode":"normalize","rewrite":"log(b; x) ⇔ ln(x) / ln(b)","conditions":"b > 0 ∧ b ≠ 1 ∧ x > 0"},{"rule_id":"L007","family":"logarithms","mode":"normalize","rewrite":"exp(a + b) ⇔ exp(a) * exp(b)","conditions":"a ∈ R ∧ b ∈ R"},{"rule_id":"E001","family":"equations","mode":"manual_only","rewrite":"l = r ⇔ r = l","conditions":null},{"rule_id":"E002","family":"equations","mode":"manual_only","rewrite":"l = r ⇔ l + t = r + t","conditions":null,"parameters":["t"]},{"rule_id":"E003","family":"equations","mode":"manual_only","rewrite":"l = r ⇔ l * t = r * t","conditions":"t ≠ 0","parameters":["t"]},{"rule_id":"E004","family":"equations","mode":"manual_only","rewrite":"l = r ⇔ l / t = r / t","conditions":"t ≠ 0","parameters":["t"]},{"rule_id":"E005","family":"equations","mode":"manual_only","rewrite":"x + a = b ⇔ x = b − a","conditions":null},{"rule_id":"E006","family":"equations","mode":"manual_only","rewrite":"a / b = c ⇔ a = b * c","conditions":"b ≠ 0"},{"rule_id":"ILT01","family":"inequalities","mode":"manual_only","rewrite":"l \u003c r ⇔ l + t \u003c r + t","conditions":null,"parameters":["t"]},{"rule_id":"ILT02","family":"inequalities","mode":"manual_only","rewrite":"l \u003c r ⇔ l * t \u003c r * t","conditions":"t > 0","parameters":["t"]},{"rule_id":"ILT03","family":"inequalities","mode":"manual_only","rewrite":"l \u003c r ⇔ l * t > r * t","conditions":"t \u003c 0","parameters":["t"]},{"rule_id":"ILE01","family":"inequalities","mode":"manual_only","rewrite":"l ≤ r ⇔ l + t ≤ r + t","conditions":null,"parameters":["t"]},{"rule_id":"ILE02","family":"inequalities","mode":"manual_only","rewrite":"l ≤ r ⇔ l * t ≤ r * t","conditions":"t > 0","parameters":["t"]},{"rule_id":"ILE03","family":"inequalities","mode":"manual_only","rewrite":"l ≤ r ⇔ l * t ≥ r * t","conditions":"t \u003c 0","parameters":["t"]},{"rule_id":"IGT01","family":"inequalities","mode":"manual_only","rewrite":"l > r ⇔ l + t > r + t","conditions":null,"parameters":["t"]},{"rule_id":"IGT02","family":"inequalities","mode":"manual_only","rewrite":"l > r ⇔ l * t > r * t","conditions":"t > 0","parameters":["t"]},{"rule_id":"IGT03","family":"inequalities","mode":"manual_only","rewrite":"l > r ⇔ l * t \u003c r * t","conditions":"t \u003c 0","parameters":["t"]},{"rule_id":"IGE01","family":"inequalities","mode":"manual_only","rewrite":"l ≥ r ⇔ l + t ≥ r + t","conditions":null,"parameters":["t"]},{"rule_id":"IGE02","family":"inequalities","mode":"manual_only","rewrite":"l ≥ r ⇔ l * t ≥ r * t","conditions":"t > 0","parameters":["t"]},{"rule_id":"IGE03","family":"inequalities","mode":"manual_only","rewrite":"l ≥ r ⇔ l * t ≤ r * t","conditions":"t \u003c 0","parameters":["t"]},{"rule_id":"L008","family":"logarithms","mode":"normalize","rewrite":"log(a; 1) ⇔ 0","conditions":"a > 0 ∧ a ≠ 1"},{"rule_id":"L009","family":"logarithms","mode":"normalize","rewrite":"log(a; a) ⇔ 1","conditions":"a > 0 ∧ a ≠ 1"},{"rule_id":"L010","family":"logarithms","mode":"normalize","rewrite":"log(a; b * c) ⇔ log(a; b) + log(a; c)","conditions":"a > 0 ∧ a ≠ 1 ∧ b > 0 ∧ c > 0"},{"rule_id":"L011","family":"logarithms","mode":"normalize","rewrite":"log(a; b / c) ⇔ log(a; b) − log(a; c)","conditions":"a > 0 ∧ a ≠ 1 ∧ b > 0 ∧ c > 0"},{"rule_id":"L012","family":"logarithms","mode":"normalize","rewrite":"log(a; b ^ x) ⇔ x * log(a; b)","conditions":"a > 0 ∧ a ≠ 1 ∧ b > 0 ∧ x ∈ R"},{"rule_id":"L013","family":"logarithms","mode":"normalize","rewrite":"log(a; sqrt(b)) ⇔ (1 / 2) * log(a; b)","conditions":"a > 0 ∧ a ≠ 1 ∧ b > 0"},{"rule_id":"L014","family":"logarithms","mode":"normalize","rewrite":"log(a; a ^ x) ⇔ x","conditions":"a > 0 ∧ a ≠ 1 ∧ x ∈ R"},{"rule_id":"L015","family":"logarithms","mode":"normalize","rewrite":"a ^ log(a; b) ⇔ b","conditions":"a > 0 ∧ a ≠ 1 ∧ b > 0"},{"rule_id":"L016","family":"logarithms","mode":"manual_only","rewrite":"log(a; b) ⇔ 1 / log(b; a)","conditions":"a > 0 ∧ a ≠ 1 ∧ b > 0 ∧ b ≠ 1"},{"rule_id":"L017","family":"logarithms","mode":"manual_only","rewrite":"log(a; b) ⇔ log(c; b) / log(c; a)","conditions":"a > 0 ∧ a ≠ 1 ∧ b > 0 ∧ c > 0 ∧ c ≠ 1"},{"rule_id":"L018","family":"logarithms","mode":"normalize","rewrite":"log(a; 1 / b) ⇔ −log(a; b)","conditions":"a > 0 ∧ a ≠ 1 ∧ b > 0"}],"collection_semantics":{"syntax":"Одна строка — дерево логической коллекции. Атомы: отношения =, ≠, \u003c, >, ≤, ≥; принадлежность x ∈ R/Z/Q/N (N — положительные целые). Группировка круглыми скобками.","logical_operators":{"¬":{"priority":50,"arity":1},"∧":{"priority":40,"arity":"variadic"},"⊕":{"priority":30,"arity":2},"∨":{"priority":20,"arity":"variadic"},"⇒":{"priority":10,"arity":2,"associativity":"right"},"⇔":{"priority":5,"arity":2}},"conditions":"null — нет дополнительных условий; строка — единая коллекция, истинность которой необходимо доказать в текущем контексте. Неизвестность не считается доказательством. Исходная ОДЗ и размерностная корректность проверяются отдельно.","definedness":"Определённость всех выражений и подставленных параметров проверяется исполнителем системно, без явного предиката в правилах. Преобразование не должно молча сужать исходную ОДЗ. Выводы понимаются в области действительных скаляров и при совместимых размерностях. Внутри альтернатив условия ветки проверяются до зависимых выражений; локальная ОДЗ ветки не становится глобальным ограничением. Неопределённость вычисления не отождествляется с ложью."}},"domains":{"meta":{"version":"0.3","description":"Иерархия разделов (domains) для классификации величин и контекстов употребления символов. Ключи — стабильные машинные идентификаторы. Физика: ~10 корневых разделов; математика — отдельный предмет с подразделами.","created":"2026-08-13","language_order":["en","ru"],"notes":"parent = null → верхний уровень. children — для удобства навигации (можно вычислять). Математика вынесена отдельно (не раздел физики). | v0.2: +geometry, oscillations, wave_physics, photoelectric_effect. | v0.3: math children +arithmetic, +algebra, +graphs; filter_ontology v0.4 sections pack physics roots (~10)."},"domains":{"general":{"name":["general physics","общая физика"],"parent":null,"children":[],"notes":"Универсальные величины и обозначения, не привязанные к узкому разделу (время, длина, масса, энергия в широком смысле и т.п.)"},"mechanics":{"name":["mechanics","механика"],"parent":null,"children":["kinematics","dynamics","statics","continuum_mechanics"],"notes":"Классическая механика"},"kinematics":{"name":["kinematics","кинематика"],"parent":"mechanics","children":[],"notes":"Описание движения без учёта причин"},"dynamics":{"name":["dynamics","динамика"],"parent":"mechanics","children":[],"notes":"Силы, импульс, законы Ньютона, работа, мощность"},"statics":{"name":["statics","статика"],"parent":"mechanics","children":[],"notes":"Равновесие, момент силы"},"continuum_mechanics":{"name":["continuum mechanics","механика сплошных сред"],"parent":"mechanics","children":["fluid_mechanics","elasticity"],"notes":"Плотность, давление, деформация"},"fluid_mechanics":{"name":["fluid mechanics","гидродинамика / механика жидкостей и газов"],"parent":"continuum_mechanics","children":[],"notes":""},"elasticity":{"name":["elasticity / strength of materials","теория упругости / сопротивление материалов"],"parent":"continuum_mechanics","children":[],"notes":"Жёсткость, модули упругости, коэффициент трения в контексте деформаций"},"thermodynamics":{"name":["thermodynamics","термодинамика"],"parent":null,"children":["heat_transfer","statistical_physics"],"notes":"Температура, теплота, внутренняя энергия, теплоёмкость, фазовые переходы"},"heat_transfer":{"name":["heat transfer","теплообмен"],"parent":"thermodynamics","children":[],"notes":""},"statistical_physics":{"name":["statistical physics","статистическая физика"],"parent":"thermodynamics","children":[],"notes":"Постоянная Больцмана, энтропия, распределения"},"electromagnetism":{"name":["electromagnetism","электромагнетизм"],"parent":null,"children":["electrostatics","magnetostatics","electrodynamics","circuit_theory"],"notes":""},"electrostatics":{"name":["electrostatics","электростатика"],"parent":"electromagnetism","children":[],"notes":"Заряд, потенциал, ёмкость, диэлектрическая проницаемость"},"magnetostatics":{"name":["magnetostatics","магнитостатика"],"parent":"electromagnetism","children":[],"notes":"Магнитная индукция, поток, проницаемость"},"electrodynamics":{"name":["electrodynamics","электродинамика"],"parent":"electromagnetism","children":[],"notes":"Ток, сопротивление, проводимость, индуктивность, уравнения Максвелла"},"circuit_theory":{"name":["circuit theory / electrical engineering","теория цепей / электротехника"],"parent":"electromagnetism","children":[],"notes":"Практические обозначения в цепях (ЭДС, мощность тока и т.п.)"},"optics":{"name":["optics","оптика"],"parent":null,"children":["geometrical_optics","wave_optics"],"notes":""},"geometrical_optics":{"name":["geometrical optics","геометрическая оптика"],"parent":"optics","children":[],"notes":"Показатель преломления, фокусное расстояние, оптическая сила"},"wave_optics":{"name":["wave optics","волновая оптика"],"parent":"optics","children":[],"notes":"Длина волны, частота, интерференция, дифракция"},"oscillations_and_waves":{"name":["oscillations and waves","колебания и волны"],"parent":null,"children":["oscillations","wave_physics"],"notes":"Частота, период, амплитуда, длина волны (общий случай, не только оптика)"},"relativity":{"name":["relativity","теория относительности"],"parent":null,"children":["special_relativity","general_relativity"],"notes":""},"special_relativity":{"name":["special relativity","специальная теория относительности"],"parent":"relativity","children":[],"notes":"4-векторы, инвариантная масса, скорость света как предельная"},"general_relativity":{"name":["general relativity","общая теория относительности"],"parent":"relativity","children":[],"notes":"Гравитация как геометрия"},"quantum_physics":{"name":["quantum physics","квантовая физика"],"parent":null,"children":["quantum_mechanics","quantum_field_theory","photoelectric_effect"],"notes":""},"quantum_mechanics":{"name":["quantum mechanics","квантовая механика"],"parent":"quantum_physics","children":[],"notes":"Постоянная Планка, волновые функции, операторы"},"quantum_field_theory":{"name":["quantum field theory","квантовая теория поля"],"parent":"quantum_physics","children":[],"notes":""},"particle_physics":{"name":["particle physics","физика частиц"],"parent":null,"children":[],"notes":"Элементарные частицы, их энергии, заряды и т.д."},"astronomy_astrophysics":{"name":["astronomy / astrophysics","астрономия / астрофизика"],"parent":null,"children":[],"notes":"Массы небесных тел, космологические величины"},"mathematics":{"name":["mathematics","математика"],"parent":null,"children":["arithmetic","geometry","algebra","graphs"],"notes":"Отдельный предмет (не раздел физики). Подразделы — для filter_ontology subject=mathematics."},"arithmetic":{"name":["arithmetic","арифметика"],"parent":"mathematics","children":[],"notes":"Числа, константы, базовые операции; math_const по умолчанию сюда, пока нет более точной разметки."},"geometry":{"name":["geometry","геометрия"],"parent":"mathematics","children":[],"notes":"Геометрические величины и обозначения (площадь, угол как геометрический объект)."},"algebra":{"name":["algebra","алгебра"],"parent":"mathematics","children":[],"notes":"Алгебраические объекты и соотношения."},"graphs":{"name":["graphs / plots","графики"],"parent":"mathematics","children":[],"notes":"Функции, кривые, визуализация; стык с Geo_style."},"oscillations":{"name":["oscillations","колебания"],"parent":"oscillations_and_waves","children":[],"notes":"Гармонические колебания, маятники, фаза, амплитуда, период."},"wave_physics":{"name":["wave physics","волновая физика"],"parent":"oscillations_and_waves","children":[],"notes":"Волны, интерференция, дифракция, длина волны, порядок максимума."},"photoelectric_effect":{"name":["photoelectric effect","фотоэффект"],"parent":"quantum_physics","children":[],"notes":"Фотоэффект, работа выхода, энергия фотона в школьном контексте."}}},"physi_formulas":{"schema_version":"1.3.0","id":"physi_formulas","description":"Сборки P* (structure_ref + bindings, {law}); denotations; уравнения kind=equation structure_ref=EQ с lhs/rhs.","denotations":{"Q005":[{"law_id":"P001","role":"velocity"}],"Q006":[{"law_id":"P002","role":"acceleration"}],"Q008":[{"law_id":"P003","role":"coordinate"},{"law_id":"P004","role":"path_length"},{"law_id":"P017","role":"coordinate"},{"law_id":"P033","role":"path_difference"},{"law_id":"P034","role":"path_difference"},{"law_id":"P110","role":"path_length"},{"law_id":"P111","role":"path_length"},{"law_id":"P112","role":"path_length"}],"Q004":[{"law_id":"P005","role":"force"},{"law_id":"P006","role":"force"},{"law_id":"P013","role":"force"},{"law_id":"P014","role":"force"},{"law_id":"P023","role":"force"},{"law_id":"P024","role":"force"}],"Q001":[{"law_id":"P007","role":"energy"},{"law_id":"P008","role":"energy"},{"law_id":"P035","role":"energy"},{"law_id":"P036","role":"energy"}],"Q012":[{"law_id":"P009","role":"potential_emf"},{"law_id":"P028","role":"emf"}],"Q026":[{"law_id":"P011","role":"torque"}],"Q007":[{"law_id":"P015","role":"period"},{"law_id":"P016","role":"period"}],"Q010":[{"law_id":"P018","role":"heat"},{"law_id":"P019","role":"heat"},{"law_id":"P020","role":"heat"}],"Q027":[{"law_id":"P021","role":"pressure"}],"Q031":[{"law_id":"P025","role":"electric_current"}],"Q033":[{"law_id":"P026","role":"magnetic_flux"},{"law_id":"P027","role":"magnetic_flux"}],"Q038":[{"law_id":"P029","role":"common"},{"law_id":"P030","role":"common"}]},"formulas":[{"law_id":"P200","name":"Удвоение порядка","structure_ref":"A2","description":"2 * k","bindings":{"O2":{"num":2},"O3":{"quantity":"Q044","role":"order"}}},{"law_id":"P201","name":"Нечётный множитель 2k+1","structure_ref":"A5","description":"2*k + 1","bindings":{"O2":{"law":"P200"},"O3":{"num":1}}},{"law_id":"P202","name":"Произведение нечётного множителя и длины волны","structure_ref":"A2","description":"(2k+1) * lambda","bindings":{"O2":{"law":"P201"},"O3":{"quantity":"Q008","role":"wavelength"}}},{"law_id":"P034","name":"Разность хода (нечётные половины)","structure_ref":"A1","description":"Delta = (2*k + 1) * lambda / 2","bindings":{"O2":{"law":"P202"},"O3":{"num":2}}},{"law_id":"P110","name":"Произведение скорости и времени","structure_ref":"A2","description":"s = v * t","bindings":{"O2":{"quantity":"Q005","role":"velocity"},"O3":{"quantity":"Q007","role":"time"}}},{"law_id":"P111","name":"Произведение начальной скорости и времени","structure_ref":"A2","description":"s = v_0 * t","bindings":{"O2":{"quantity":"Q005","role":"initial_velocity"},"O3":{"quantity":"Q007","role":"time"}}},{"law_id":"P210","name":"Квадрат времени","structure_ref":"AU_sq","description":"t^2","bindings":{"O2":{"quantity":"Q007","role":"time"}}},{"law_id":"P211","name":"Произведение ускорения и квадрата времени","structure_ref":"A2","description":"a * t^2","bindings":{"O2":{"quantity":"Q006","role":"acceleration"},"O3":{"law":"P210"}}},{"law_id":"P112","name":"Квадратичный член пути","structure_ref":"A1","description":"(a * t^2) / 2","bindings":{"O2":{"law":"P211"},"O3":{"num":2}}},{"law_id":"P212","name":"Квадрат скорости","structure_ref":"AU_sq","description":"v^2","bindings":{"O2":{"quantity":"Q005","role":"velocity"}}},{"law_id":"P213","name":"Произведение массы и квадрата скорости","structure_ref":"A2","description":"m * v^2","bindings":{"O2":{"quantity":"Q003","role":"mass"},"O3":{"law":"P212"}}},{"law_id":"P007","name":"Кинетическая энергия","structure_ref":"A1","description":"E = (m * v^2) / 2","bindings":{"O2":{"law":"P213"},"O3":{"num":2}}},{"law_id":"P214","name":"Квадрат координаты","structure_ref":"AU_sq","description":"x^2","bindings":{"O2":{"quantity":"Q008","role":"coordinate"}}},{"law_id":"P215","name":"Произведение жёсткости и квадрата координаты","structure_ref":"A2","description":"k * x^2","bindings":{"O2":{"quantity":"Q013","role":"spring_constant"},"O3":{"law":"P214"}}},{"law_id":"P008","name":"Потенциальная энергия упругой деформации","structure_ref":"A1","description":"E = (k * x^2) / 2","bindings":{"O2":{"law":"P215"},"O3":{"num":2}}},{"law_id":"P001","name":"Скорость при равномерном движении","structure_ref":"A1","description":"v = s / t","bindings":{"O2":{"quantity":"Q008","role":"path_length"},"O3":{"quantity":"Q007","role":"time"}}},{"law_id":"P003","name":"Координата при равномерном движении","structure_ref":"A5","description":"x = x_0 + v * t","bindings":{"O2":{"quantity":"Q008","role":"initial_coordinate"},"O3":{"law":"P110"}}},{"law_id":"P004","name":"Путь при равноускоренном движении","structure_ref":"A5","description":"s = v_0 * t + (a * t^2) / 2","bindings":{"O2":{"law":"P111"},"O3":{"law":"P112"}}},{"law_id":"P005","name":"Второй закон Ньютона","structure_ref":"A2","description":"F = m * a","bindings":{"O2":{"quantity":"Q003","role":"mass"},"O3":{"quantity":"Q006","role":"acceleration"}}},{"law_id":"P035","name":"Энергия фотона","structure_ref":"A2","description":"E = h * nu","bindings":{"O2":{"quantity":"C002","role":"planck_constant","defines_unit":true},"O3":{"quantity":"Q037","role":"frequency"}}},{"law_id":"P036","name":"Уравнение фотоэффекта Эйнштейна","structure_ref":"A5","description":"Ek = A_work + hν","bindings":{"O2":{"quantity":"Q009","role":"work"},"O3":{"law":"P035"}}},{"law_id":"P011","name":"Момент силы","structure_ref":"A2","description":"M = F * l","bindings":{"O2":{"quantity":"Q004","role":"force"},"O3":{"quantity":"Q008","role":"length"}}},{"law_id":"P014","name":"Закон Гука","structure_ref":"A2","description":"F_упр = k * Δl","bindings":{"O2":{"quantity":"Q013","role":"spring_constant","defines_unit":true},"O3":{"law":"P291"}}},{"law_id":"P009","name":"Закон Ома (участок)","structure_ref":"A2","description":"U = I * R","bindings":{"O2":{"quantity":"Q031","role":"electric_current"},"O3":{"quantity":"Q038","role":"resistance"}}},{"law_id":"P025","name":"Сила тока","structure_ref":"A1","description":"I = q / t","bindings":{"O2":{"quantity":"Q030","role":"electric_charge"},"O3":{"quantity":"Q007","role":"time"}}},{"law_id":"P027","name":"Поток через индуктивность","structure_ref":"A2","description":"Phi = L * I","bindings":{"O2":{"quantity":"Q035","role":"inductance"},"O3":{"quantity":"Q031","role":"electric_current"}}},{"law_id":"P019","name":"Количество теплоты (плавление)","structure_ref":"A2","description":"Q = lambda * m","bindings":{"O2":{"quantity":"Q017","role":"latent_heat_fusion","defines_unit":true},"O3":{"quantity":"Q003","role":"mass"}}},{"law_id":"P020","name":"Количество теплоты (парообразование)","structure_ref":"A2","description":"Q = L * m","bindings":{"O2":{"quantity":"Q018","role":"latent_heat_vaporization","defines_unit":true},"O3":{"quantity":"Q003","role":"mass"}}},{"law_id":"P033","name":"Разность хода (целые)","structure_ref":"A2","description":"Delta = k * lambda","bindings":{"O2":{"quantity":"Q044","role":"order"},"O3":{"quantity":"Q008","role":"wavelength"}}},{"law_id":"P013","name":"Сила Архимеда","structure_ref":"A3","description":"FA = rho * g * V","bindings":{"O2":{"quantity":"Q025","role":"density"},"O3":{"quantity":"Q006","role":"free_fall_acceleration"},"O4":{"quantity":"Q028","role":"volume"}}},{"law_id":"P018","name":"Количество теплоты (нагревание)","structure_ref":"A3","description":"Q = c * m * ΔT","bindings":{"O2":{"quantity":"Q016","role":"specific_heat","defines_unit":true},"O3":{"quantity":"Q003","role":"mass"},"O4":{"law":"P290"}}},{"law_id":"P030","name":"Последовательное соединение сопротивлений","structure_ref":"A5","description":"R0 = R1 + R2","bindings":{"O2":{"quantity":"Q038","role":"resistance"},"O3":{"quantity":"Q038","role":"resistance"}}},{"law_id":"P029","name":"Параллельное соединение сопротивлений","structure_ref":"A18","description":"1/R0 = 1/R1 + 1/R2","bindings":{"O2":{"quantity":"Q038","role":"resistance"},"O3":{"quantity":"Q038","role":"resistance"}}},{"law_id":"P220","name":"Квадрат радиус-вектора","structure_ref":"AU_sq","description":"r^2","bindings":{"O2":{"quantity":"Q008","role":"radius_vector"}}},{"law_id":"P221","name":"Произведение масс","structure_ref":"A2","description":"m1 * m2","bindings":{"O2":{"quantity":"Q003","role":"mass"},"O3":{"quantity":"Q003","role":"mass"}}},{"law_id":"P222","name":"G * m1 * m2","structure_ref":"A2","description":"G * (m1*m2)","bindings":{"O2":{"quantity":"C003","role":"gravitational_constant","defines_unit":true},"O3":{"law":"P221"}}},{"law_id":"P006","name":"Закон всемирного тяготения","structure_ref":"A1","description":"F = G * m1 * m2 / r^2","bindings":{"O2":{"law":"P222"},"O3":{"law":"P220"}}},{"law_id":"P230","name":"n * E","structure_ref":"A2","description":"n * E","bindings":{"O2":{"quantity":"Q023","role":"number_density"},"O3":{"quantity":"Q001","role":"energy"}}},{"law_id":"P231","name":"2 * n * E","structure_ref":"A2","description":"2 * (n*E)","bindings":{"O2":{"num":2},"O3":{"law":"P230"}}},{"law_id":"P021","name":"Давление идеального газа через энергию","structure_ref":"A1","description":"p = (2/3) * n * E","bindings":{"O2":{"law":"P231"},"O3":{"num":3}}},{"law_id":"P240","name":"Приращение скорости","structure_ref":"AU_delta","description":"Δv","bindings":{"O2":{"quantity":"Q005","role":"velocity"}}},{"law_id":"P002","name":"Ускорение","structure_ref":"A1","description":"a = Δv / t","bindings":{"O2":{"law":"P240"},"O3":{"quantity":"Q007","role":"time"}}},{"law_id":"P241","name":"Приращение магнитного потока","structure_ref":"AU_delta","description":"ΔΦ","bindings":{"O2":{"quantity":"Q033","role":"magnetic_flux"}}},{"law_id":"P242","name":"Скорость изменения потока","structure_ref":"A1","description":"ΔΦ / t","bindings":{"O2":{"law":"P241"},"O3":{"quantity":"Q007","role":"time"}}},{"law_id":"P028","name":"Закон электромагнитной индукции","structure_ref":"AU_neg","description":"Epsilon = -ΔΦ/t","bindings":{"O2":{"law":"P242"}}},{"law_id":"P250","name":"Отношение l/g","structure_ref":"A1","description":"l / g","bindings":{"O2":{"quantity":"Q008","role":"length"},"O3":{"quantity":"Q006","role":"free_fall_acceleration"}}},{"law_id":"P251","name":"Корень из l/g","structure_ref":"AU_sqrt","description":"sqrt(l/g)","bindings":{"O2":{"law":"P250"}}},{"law_id":"P015","name":"Период математического маятника","structure_ref":"A2","description":"T = 2π * sqrt(l/g)","bindings":{"O2":{"quantity":"M009","role":"two_pi"},"O3":{"law":"P251"}}},{"law_id":"P252","name":"Отношение m/k","structure_ref":"A1","description":"m / k","bindings":{"O2":{"quantity":"Q003","role":"mass"},"O3":{"quantity":"Q013","role":"spring_constant"}}},{"law_id":"P253","name":"Корень из m/k","structure_ref":"AU_sqrt","description":"sqrt(m/k)","bindings":{"O2":{"law":"P252"}}},{"law_id":"P016","name":"Период пружинного маятника","structure_ref":"A2","description":"T = 2π * sqrt(m/k)","bindings":{"O2":{"quantity":"M009","role":"two_pi"},"O3":{"law":"P253"}}},{"law_id":"P260","name":"Произведение ω·t","structure_ref":"A2","description":"omega * t","bindings":{"O2":{"quantity":"Q037","role":"frequency"},"O3":{"quantity":"Q007","role":"time"}}},{"law_id":"P261","name":"Фаза ωt+φ0","structure_ref":"A5","description":"omega*t + phi0","bindings":{"O2":{"law":"P260"},"O3":{"quantity":"Q043","role":"initial_phase"}}},{"law_id":"P262","name":"Синус фазы","structure_ref":"AU_sin","description":"sin(phase)","bindings":{"O2":{"law":"P261"}}},{"law_id":"P017","name":"Гармоническое колебание","structure_ref":"A2","description":"x = A * sin(omega*t + phi0)","bindings":{"O2":{"quantity":"Q008","role":"amplitude"},"O3":{"law":"P262"}}},{"law_id":"P270","name":"B * I","structure_ref":"A2","description":"B * I","bindings":{"O2":{"quantity":"Q032","role":"magnetic_induction"},"O3":{"quantity":"Q031","role":"electric_current"}}},{"law_id":"P271","name":"B * I * l","structure_ref":"A2","description":"(B*I) * l","bindings":{"O2":{"law":"P270"},"O3":{"quantity":"Q008","role":"length"}}},{"law_id":"P272","name":"sin α (Ампер)","structure_ref":"AU_sin","description":"sin(alpha)","bindings":{"O2":{"quantity":"Q043","role":"angle"}}},{"law_id":"P023","name":"Сила Ампера","structure_ref":"A2","description":"FA = B * I * l * sin(alpha)","bindings":{"O2":{"law":"P271"},"O3":{"law":"P272"}}},{"law_id":"P273","name":"q * v","structure_ref":"A2","description":"q * v","bindings":{"O2":{"quantity":"Q030","role":"electric_charge"},"O3":{"quantity":"Q005","role":"velocity"}}},{"law_id":"P274","name":"q * v * B","structure_ref":"A2","description":"(q*v) * B","bindings":{"O2":{"law":"P273"},"O3":{"quantity":"Q032","role":"magnetic_induction"}}},{"law_id":"P024","name":"Сила Лоренца","structure_ref":"A2","description":"Fl = q * v * B * sin(alpha)","bindings":{"O2":{"law":"P274"},"O3":{"law":"P272"}}},{"law_id":"P280","name":"B * S","structure_ref":"A2","description":"B * S","bindings":{"O2":{"quantity":"Q032","role":"magnetic_induction"},"O3":{"quantity":"Q042","role":"area"}}},{"law_id":"P281","name":"cos α","structure_ref":"AU_cos","description":"cos(alpha)","bindings":{"O2":{"quantity":"Q043","role":"angle"}}},{"law_id":"P026","name":"Магнитный поток","structure_ref":"A2","description":"Phi = B * S * cos(alpha)","bindings":{"O2":{"law":"P280"},"O3":{"law":"P281"}}},{"law_id":"P010","name":"Формула тонкой линзы","kind":"equation","structure_ref":"EQ","description":"1/F = 1/d + 1/f","lhs":{"structure_ref":"AU_inv","bindings":{"O2":{"quantity":"Q008","role":"focal_length"}}},"rhs":{"structure_ref":"A5","bindings":{"O2":{"structure_ref":"AU_inv","bindings":{"O2":{"quantity":"Q008","role":"distance"}}},"O3":{"structure_ref":"AU_inv","bindings":{"O2":{"quantity":"Q008","role":"image_distance"}}}}},"bindings":{}},{"law_id":"P290","name":"Приращение температуры","structure_ref":"AU_delta","description":"ΔT","bindings":{"O2":{"quantity":"Q029","role":"temperature"}}},{"law_id":"P291","name":"Приращение длины","structure_ref":"AU_delta","description":"Δl","bindings":{"O2":{"quantity":"Q008","role":"length"}}},{"law_id":"P012","name":"Правило рычага","kind":"equation","structure_ref":"EQ","description":"F * l = F * l","lhs":{"structure_ref":"A2","bindings":{"O2":{"quantity":"Q004","role":"force"},"O3":{"quantity":"Q008","role":"length"}}},"rhs":{"structure_ref":"A2","bindings":{"O2":{"quantity":"Q004","role":"force"},"O3":{"quantity":"Q008","role":"length"}}},"bindings":{}},{"law_id":"P022","name":"Уравнение Менделеева–Клапейрона","kind":"equation","structure_ref":"EQ","description":"p * V = (m / mu) * R * T","lhs":{"structure_ref":"A2","bindings":{"O2":{"quantity":"Q027","role":"pressure"},"O3":{"quantity":"Q028","role":"volume"}}},"rhs":{"structure_ref":"A2","bindings":{"O2":{"structure_ref":"A2","bindings":{"O2":{"structure_ref":"A1","bindings":{"O2":{"quantity":"Q003","role":"mass"},"O3":{"quantity":"Q021","role":"molar_mass"}}},"O3":{"quantity":"C004","role":"gas_constant"}}},"O3":{"quantity":"Q029","role":"temperature"}}},"bindings":{}},{"law_id":"P031","name":"Закон преломления Снеллиуса","kind":"equation","structure_ref":"EQ","description":"n1 * sin(alpha) = n2 * sin(alpha)","lhs":{"structure_ref":"A2","bindings":{"O2":{"quantity":"Q015","role":"refractive_index"},"O3":{"law":"P272"}}},"rhs":{"structure_ref":"A2","bindings":{"O2":{"quantity":"Q015","role":"refractive_index"},"O3":{"law":"P272"}}},"bindings":{}},{"law_id":"P032","name":"Дифракционная решётка / щель","kind":"equation","structure_ref":"EQ","description":"d * sin(alpha) = k * lambda","lhs":{"structure_ref":"A2","bindings":{"O2":{"quantity":"Q008","role":"distance"},"O3":{"law":"P272"}}},"rhs":{"law":"P033"},"bindings":{}}],"deferred_equations":[]},"units":{"meta":{"version":"0.20","description":"prefixes + units[dim]→scales + groups. Display labels from scales (composed=prefix×root); base_components optional fallback only.","created":"2026-08-16","updated":"2026-09-06","language_order":["en","ru"],"notes":"v0.20: подписи единиц — только assembleScaleLabel / coherent SI scales; base_components — fallback алгебры (порядок баз), не источник UI-имён. formatUnit/listNamedUnits/factor remainder идут через шкалы U*."},"base_components":{"M":{"si_symbol":["kg","кг"],"name":["kilogram","килограмм"]},"L":{"si_symbol":["m","м"],"name":["metre","метр"]},"T":{"si_symbol":["s","с"],"name":["second","секунда"]},"I":{"si_symbol":["A","А"],"name":["ampere","ампер"]},"Θ":{"si_symbol":["K","К"],"name":["kelvin","кельвин"]},"N":{"si_symbol":["mol","моль"],"name":["mole","моль"]},"J":{"si_symbol":["cd","кд"],"name":["candela","кандела"]}},"prefixes":[{"symbol":["Q","Кв"],"name":["quetta","кветта"],"factor":1e+30},{"symbol":["R","Рн"],"name":["ronna","ронна"],"factor":1e+27},{"symbol":["Y","И"],"name":["yotta","иотта"],"factor":1e+24},{"symbol":["Z","З"],"name":["zetta","зетта"],"factor":1e+21},{"symbol":["E","Э"],"name":["exa","экса"],"factor":1e+18},{"symbol":["P","П"],"name":["peta","пета"],"factor":1000000000000000.0},{"symbol":["T","Т"],"name":["tera","тера"],"factor":1000000000000.0},{"symbol":["G","Г"],"name":["giga","гига"],"factor":1000000000.0},{"symbol":["M","М"],"name":["mega","мега"],"factor":1000000.0},{"symbol":["k","к"],"name":["kilo","кило"],"factor":1000.0},{"symbol":["h","г"],"name":["hecto","гекто"],"factor":100.0},{"symbol":["da","да"],"name":["deca","дека"],"factor":10.0},{"symbol":["d","д"],"name":["deci","деци"],"factor":0.1},{"symbol":["c","с"],"name":["centi","санти"],"factor":0.01},{"symbol":["m","м"],"name":["milli","милли"],"factor":0.001},{"symbol":["µ","мк"],"name":["micro","микро"],"factor":1e-06},{"symbol":["n","н"],"name":["nano","нано"],"factor":1e-09},{"symbol":["p","п"],"name":["pico","пико"],"factor":1e-12},{"symbol":["f","ф"],"name":["femto","фемто"],"factor":1e-15},{"symbol":["a","а"],"name":["atto","атто"],"factor":1e-18},{"symbol":["z","з"],"name":["zepto","зепто"],"factor":1e-21},{"symbol":["y","и"],"name":["yocto","иокто"],"factor":1e-24},{"symbol":["r","р"],"name":["ronto","ронто"],"factor":1e-27},{"symbol":["q","кв"],"name":["quecto","квекто"],"factor":1e-30}],"units":{"[1]":[{"id":"U001","name":["one","единица"],"symbol":["1","1"],"factor":1},{"id":"U002","name":["radian","радиан"],"symbol":["rad","рад"],"factor":1,"roles":["angle","phase"]},{"id":"U003","name":["degree","градус"],"symbol":["°","°"],"factor":0.017453292519943295,"roles":["angle","phase"],"notes":"1° = π/180 rad"}],"[L]":[{"id":"U004","name":["metre","метр"],"symbol":["m","м"],"factor":1,"prefixable":true,"root":true},{"id":"U028","factor":0.01,"composed":{"prefix_factor":0.01,"scale_id":"U004"},"notes":"CGS length / common: centi × metre; name/symbol assembled"},{"id":"U031","factor":1000,"composed":{"prefix_factor":1000,"scale_id":"U004"},"notes":"kilo × metre; name/symbol assembled"},{"id":"U032","factor":0.001,"composed":{"prefix_factor":0.001,"scale_id":"U004"},"notes":"milli × metre; name/symbol assembled"},{"id":"U030","name":["light-second","световая секунда"],"symbol":["ls","сс"],"factor":299792458,"notes":"Natural-units length anchor: distance light travels in 1 s (= c m). With U006 → c ≡ 1"}],"[M]":[{"id":"U005","dimension_note":"[M]","factor":1,"composed":{"prefix_factor":1000,"scale_id":"U029"},"notes":"SI coherent mass: assemble name/symbol from prefix(factor=1e3)×U029 gram"},{"id":"U029","name":["gram","грамм"],"symbol":["g","г"],"factor":0.001,"prefixable":true,"notes":"Mass root scale (CGS coherent; SI uses kilo×gram → kg)","root":true}],"[T]":[{"id":"U006","name":["second","секунда"],"symbol":["s","с"],"factor":1,"prefixable":true}],"[I]":[{"id":"U007","name":["ampere","ампер"],"symbol":["A","А"],"factor":1,"prefixable":true}],"[Θ]":[{"id":"U008","name":["kelvin","кельвин"],"symbol":["K","К"],"factor":1,"offset":0},{"id":"U009","name":["degree Celsius","градус Цельсия"],"symbol":["°C","°C"],"factor":1,"offset":273.15,"notes":"T_K = t_C + 273.15"},{"id":"U010","name":["degree Fahrenheit","градус Фаренгейта"],"symbol":["°F","°F"],"factor":0.5555555555555556,"offset":255.3722222222222,"notes":"T_K = (t_F + 459.67) × 5/9"}],"[N]":[{"id":"U011","name":["mole","моль"],"symbol":["mol","моль"],"factor":1,"prefixable":true}],"[J]":[{"id":"U012","name":["candela","кандела"],"symbol":["cd","кд"],"factor":1,"prefixable":true}],"[L^2]":[{"id":"U013","name":["square metre","квадратный метр"],"symbol":["m²","м²"],"factor":1,"roles":["area"],"prefixable":true}],"[L^{-1}]":[{"id":"U014","name":["dioptre","диоптрия"],"symbol":["D","дптр"],"factor":1}],"[T^{-1}]":[{"id":"U015","name":["hertz","герц"],"symbol":["Hz","Гц"],"factor":1,"prefixable":true}],"[M L T^{-2}]":[{"id":"U016","name":["newton","ньютон"],"symbol":["N","Н"],"factor":1,"prefixable":true}],"[M L^2 T^{-2}]":[{"id":"U017","name":["joule","джоуль"],"symbol":["J","Дж"],"factor":1,"roles":["energy","work","heat","torque"],"prefixable":true}],"[M L^2 T^{-3}]":[{"id":"U018","name":["watt","ватт"],"symbol":["W","Вт"],"factor":1,"prefixable":true}],"[M L^{-1} T^{-2}]":[{"id":"U019","name":["pascal","паскаль"],"symbol":["Pa","Па"],"factor":1,"prefixable":true}],"[T I]":[{"id":"U020","name":["coulomb","кулон"],"symbol":["C","Кл"],"factor":1,"prefixable":true}],"[M L^2 T^{-3} I^{-1}]":[{"id":"U021","name":["volt","вольт"],"symbol":["V","В"],"factor":1,"prefixable":true}],"[M L^2 T^{-3} I^{-2}]":[{"id":"U022","name":["ohm","ом"],"symbol":["Ω","Ом"],"factor":1,"prefixable":true}],"[M^{-1} L^{-2} T^3 I^2]":[{"id":"U023","name":["siemens","сименс"],"symbol":["S","См"],"factor":1,"prefixable":true}],"[M^{-1} L^{-2} T^4 I^2]":[{"id":"U024","name":["farad","фарад"],"symbol":["F","Ф"],"factor":1,"prefixable":true}],"[M L^2 T^{-2} I^{-2}]":[{"id":"U025","name":["henry","генри"],"symbol":["H","Гн"],"factor":1,"prefixable":true}],"[M L^2 T^{-2} I^{-1}]":[{"id":"U026","name":["weber","вебер"],"symbol":["Wb","Вб"],"factor":1,"prefixable":true}],"[M T^{-2} I^{-1}]":[{"id":"U027","name":["tesla","тесла"],"symbol":["T","Тл"],"factor":1,"prefixable":true}]},"groups":{"si_coherent":{"name":["SI coherent","когерентные СИ"],"kind":"system","scale_ids":["U001","U002","U004","U005","U006","U007","U008","U011","U012","U013","U014","U015","U016","U017","U018","U019","U020","U021","U022","U023","U024","U025","U026","U027"]},"temperature_scales":{"name":["temperature scales","температурные шкалы"],"kind":"scale_family","scale_ids":["U008","U009","U010"]},"angle":{"name":["angle","угол"],"kind":"role_family","scale_ids":["U002","U003"]},"si_accepted":{"name":["SI accepted","допущенные к СИ"],"kind":"system","scale_ids":["U003","U009"]},"cgs":{"name":["CGS","СГС"],"kind":"system","scale_ids":["U028","U029","U006"],"notes":"Mechanical CGS: cm, g, s. Derived (dyn, erg) via dimension, not stored."},"natural":{"name":["Natural units (c)","Естественные единицы (c)"],"kind":"system","scale_ids":["U030","U006"],"notes":"Length = light-second, time = second → c = 1 by scale factors. ħ=1 etc. later."}}},"inference_catalog":{"schema_version":"1.2.0","id":"math_inference_catalog","description":"Декларативный каталог логических переходов Matchin. Семейство numeric_membership подключено к проверке ОДЗ.","rule_count":61,"expression_semantics":{"metavariables":"x, y, a, b, c, d, l, r, m, n и t — шаблонные операнды, а не конкретные именованные переменные.","log_notation":"log(a; b): a — основание (a > 0, a ≠ 1), b — аргумент (b > 0).","input":"Одна коллекция — предпосылка, установленная в текущем контексте.","output":"Одна коллекция — результат перехода, сохраняющий явное устройство ∧/∨ и группировку.","connection":"implication — вход влечёт выход; equivalence — взаимное следование в одном контексте и при выполненных условиях. Направление фактического применения определяет исполнитель.","parameters":"Явно объявленные внешние операнды, которые связываются до применения правила. Не генерируются произвольно."},"collection_semantics":{"syntax":"Одна строка — дерево логической коллекции. Атомы: отношения =, ≠, \u003c, >, ≤, ≥; принадлежность x ∈ R/Z/Q/N (N — положительные целые). Группировка круглыми скобками.","logical_operators":{"¬":{"priority":50,"arity":1},"∧":{"priority":40,"arity":"variadic"},"⊕":{"priority":30,"arity":2},"∨":{"priority":20,"arity":"variadic"},"⇒":{"priority":10,"arity":2,"associativity":"right"},"⇔":{"priority":5,"arity":2}},"conditions":"null — нет дополнительных условий; строка — единая коллекция, истинность которой необходимо доказать в текущем контексте. Неизвестность не считается доказательством. Исходная ОДЗ и размерностная корректность проверяются отдельно.","definedness":"Определённость всех выражений и подставленных параметров проверяется исполнителем системно, без явного предиката в правилах. Преобразование не должно молча сужать исходную ОДЗ. Выводы понимаются в области действительных скаляров и при совместимых размерностях. Внутри альтернатив условия ветки проверяются до зависимых выражений; локальная ОДЗ ветки не становится глобальным ограничением. Неопределённость вычисления не отождествляется с ложью.","execution_profiles":{"numeric_membership":"Целенаправленный вывод следствий по установленным предпосылкам и условиям. Остальные семейства компилируются."}},"rules":[{"rule_id":"EQ001","family":"equality","mode":"inference","input":"a = b","conditions":null,"output":"b = a","connection":"equivalence"},{"rule_id":"EQ002","family":"equality","mode":"inference","input":"a = b ∧ b = c","conditions":null,"output":"a = c","connection":"implication"},{"rule_id":"EQ003","family":"equality","mode":"inference","input":"a = b ∧ b > c","conditions":null,"output":"a > c","connection":"implication"},{"rule_id":"EQ004","family":"equality","mode":"inference","input":"a = b ∧ b \u003c c","conditions":null,"output":"a \u003c c","connection":"implication"},{"rule_id":"EQ005","family":"equality","mode":"inference","input":"a = b","conditions":null,"output":"a + t = b + t","connection":"equivalence","parameters":["t"]},{"rule_id":"EQ006","family":"equality","mode":"inference","input":"a = b","conditions":"t ≠ 0","output":"a * t = b * t","connection":"equivalence","parameters":["t"]},{"rule_id":"ORD001","family":"order","mode":"inference","input":"a > b ∧ b > c","conditions":null,"output":"a > c","connection":"implication"},{"rule_id":"ORD002","family":"order","mode":"inference","input":"a ≥ b ∧ b ≥ c","conditions":null,"output":"a ≥ c","connection":"implication"},{"rule_id":"ORD003","family":"order","mode":"inference","input":"a > b ∧ b ≥ c","conditions":null,"output":"a > c","connection":"implication"},{"rule_id":"ORD004","family":"order","mode":"inference","input":"a ≥ b ∧ b > c","conditions":null,"output":"a > c","connection":"implication"},{"rule_id":"ORD005","family":"order","mode":"inference","input":"a \u003c b","conditions":null,"output":"b > a","connection":"equivalence"},{"rule_id":"ORD006","family":"order","mode":"inference","input":"a ≤ b","conditions":null,"output":"b ≥ a","connection":"equivalence"},{"rule_id":"ORD007","family":"order","mode":"inference","input":"a ≥ b","conditions":null,"output":"a > b ∨ a = b","connection":"equivalence"},{"rule_id":"ORD008","family":"order","mode":"inference","input":"a ≠ b","conditions":null,"output":"a > b ∨ a \u003c b","connection":"equivalence"},{"rule_id":"ORD009","family":"order","mode":"inference","input":"a > b","conditions":null,"output":"a + t > b + t","connection":"equivalence","parameters":["t"]},{"rule_id":"ORD010","family":"order","mode":"inference","input":"a > b","conditions":"t > 0","output":"a * t > b * t","connection":"equivalence","parameters":["t"]},{"rule_id":"ORD011","family":"order","mode":"inference","input":"a > b","conditions":"t \u003c 0","output":"a * t \u003c b * t","connection":"equivalence","parameters":["t"]},{"rule_id":"NEG001","family":"logic","mode":"inference","input":"¬(a = b)","conditions":null,"output":"a ≠ b","connection":"equivalence"},{"rule_id":"NEG002","family":"logic","mode":"inference","input":"¬(a > b)","conditions":null,"output":"a ≤ b","connection":"equivalence"},{"rule_id":"NEG003","family":"logic","mode":"inference","input":"¬(a ≥ b)","conditions":null,"output":"a \u003c b","connection":"equivalence"},{"rule_id":"POW001","family":"powers","mode":"inference","input":"x ^ 2 = a","conditions":null,"output":"a ≥ 0","connection":"implication"},{"rule_id":"POW002","family":"powers","mode":"inference","input":"x ^ 2 = a","conditions":"a ≥ 0","output":"x = sqrt(a) ∨ x = −sqrt(a)","connection":"equivalence"},{"rule_id":"ABS001","family":"absolute","mode":"inference","input":"|x| = a","conditions":null,"output":"a ≥ 0","connection":"implication"},{"rule_id":"ABS002","family":"absolute","mode":"inference","input":"|x| = a","conditions":"a ≥ 0","output":"x = a ∨ x = −a","connection":"equivalence"},{"rule_id":"LOG001","family":"logarithms","mode":"inference","input":"log(a; x) = y","conditions":"a > 0 ∧ a ≠ 1 ∧ x > 0","output":"a ^ y = x","connection":"equivalence"},{"rule_id":"LOG002","family":"logarithms","mode":"inference","input":"log(a; x) > log(a; y)","conditions":"a > 0 ∧ a ≠ 1 ∧ x > 0 ∧ y > 0","output":"(a > 1 ∧ x > y) ∨ (0 \u003c a ∧ a \u003c 1 ∧ x \u003c y)","connection":"equivalence"},{"rule_id":"LOG003","family":"logarithms","mode":"inference","input":"log(a; x) = log(a; y)","conditions":"a > 0 ∧ a ≠ 1 ∧ x > 0 ∧ y > 0","output":"x = y","connection":"equivalence"},{"rule_id":"NUM001","family":"numeric_membership","mode":"inference","input":"x ∈ N","conditions":null,"output":"x ∈ Z","connection":"implication"},{"rule_id":"NUM002","family":"numeric_membership","mode":"inference","input":"x ∈ Z","conditions":null,"output":"x ∈ Q","connection":"implication"},{"rule_id":"NUM003","family":"numeric_membership","mode":"inference","input":"x ∈ Q","conditions":null,"output":"x ∈ R","connection":"implication"},{"rule_id":"NUM004","family":"numeric_membership","mode":"inference","input":"x ∈ N","conditions":null,"output":"x ≥ 1","connection":"implication"},{"rule_id":"NUM005","family":"numeric_membership","mode":"inference","input":"x ∈ N","conditions":null,"output":"x > 0","connection":"implication"},{"rule_id":"NUM010","family":"numeric_membership","mode":"inference","input":"x ∈ N ∧ y ∈ N","conditions":null,"output":"x + y ∈ N","connection":"implication"},{"rule_id":"NUM011","family":"numeric_membership","mode":"inference","input":"x ∈ N ∧ y ∈ N","conditions":null,"output":"x * y ∈ N","connection":"implication"},{"rule_id":"NUM020","family":"numeric_membership","mode":"inference","input":"x ∈ Z ∧ y ∈ Z","conditions":null,"output":"x + y ∈ Z","connection":"implication"},{"rule_id":"NUM021","family":"numeric_membership","mode":"inference","input":"x ∈ Z ∧ y ∈ Z","conditions":null,"output":"x − y ∈ Z","connection":"implication"},{"rule_id":"NUM022","family":"numeric_membership","mode":"inference","input":"x ∈ Z ∧ y ∈ Z","conditions":null,"output":"x * y ∈ Z","connection":"implication"},{"rule_id":"NUM024","family":"numeric_membership","mode":"inference","input":"x ∈ Z","conditions":null,"output":"−x ∈ Z","connection":"implication"},{"rule_id":"NUM025","family":"numeric_membership","mode":"inference","input":"x ∈ Z","conditions":null,"output":"|x| ∈ Z","connection":"implication"},{"rule_id":"NUM030","family":"numeric_membership","mode":"inference","input":"x ∈ Q ∧ y ∈ Q","conditions":null,"output":"x + y ∈ Q","connection":"implication"},{"rule_id":"NUM031","family":"numeric_membership","mode":"inference","input":"x ∈ Q ∧ y ∈ Q","conditions":null,"output":"x − y ∈ Q","connection":"implication"},{"rule_id":"NUM032","family":"numeric_membership","mode":"inference","input":"x ∈ Q ∧ y ∈ Q","conditions":null,"output":"x * y ∈ Q","connection":"implication"},{"rule_id":"NUM033","family":"numeric_membership","mode":"inference","input":"x ∈ Q ∧ y ∈ Q","conditions":"y ≠ 0","output":"x / y ∈ Q","connection":"implication"},{"rule_id":"NUM034","family":"numeric_membership","mode":"inference","input":"x ∈ Q","conditions":null,"output":"−x ∈ Q","connection":"implication"},{"rule_id":"NUM035","family":"numeric_membership","mode":"inference","input":"x ∈ Q","conditions":null,"output":"|x| ∈ Q","connection":"implication"},{"rule_id":"NUM040","family":"numeric_membership","mode":"inference","input":"x ∈ R ∧ y ∈ R","conditions":null,"output":"x + y ∈ R","connection":"implication"},{"rule_id":"NUM041","family":"numeric_membership","mode":"inference","input":"x ∈ R ∧ y ∈ R","conditions":null,"output":"x − y ∈ R","connection":"implication"},{"rule_id":"NUM042","family":"numeric_membership","mode":"inference","input":"x ∈ R ∧ y ∈ R","conditions":null,"output":"x * y ∈ R","connection":"implication"},{"rule_id":"NUM043","family":"numeric_membership","mode":"inference","input":"x ∈ R ∧ y ∈ R","conditions":"y ≠ 0","output":"x / y ∈ R","connection":"implication"},{"rule_id":"NUM044","family":"numeric_membership","mode":"inference","input":"x ∈ R","conditions":null,"output":"−x ∈ R","connection":"implication"},{"rule_id":"NUM045","family":"numeric_membership","mode":"inference","input":"x ∈ R","conditions":null,"output":"|x| ∈ R","connection":"implication"},{"rule_id":"NUM050","family":"numeric_membership","mode":"inference","input":"x ∈ N ∧ n ∈ N","conditions":null,"output":"x ^ n ∈ N","connection":"implication"},{"rule_id":"NUM051","family":"numeric_membership","mode":"inference","input":"x ∈ Z ∧ n ∈ N","conditions":null,"output":"x ^ n ∈ Z","connection":"implication"},{"rule_id":"NUM052","family":"numeric_membership","mode":"inference","input":"x ∈ Q ∧ n ∈ N","conditions":null,"output":"x ^ n ∈ Q","connection":"implication"},{"rule_id":"NUM053","family":"numeric_membership","mode":"inference","input":"x ∈ Q ∧ n ∈ Z","conditions":"x ≠ 0","output":"x ^ n ∈ Q","connection":"implication"},{"rule_id":"NUM054","family":"numeric_membership","mode":"inference","input":"x ∈ R ∧ n ∈ N","conditions":null,"output":"x ^ n ∈ R","connection":"implication"},{"rule_id":"NUM055","family":"numeric_membership","mode":"inference","input":"x ∈ R ∧ n ∈ Z","conditions":"x ≠ 0","output":"x ^ n ∈ R","connection":"implication"},{"rule_id":"NUM056","family":"numeric_membership","mode":"inference","input":"x ≠ 0 ∧ n ∈ Z","conditions":null,"output":"x ^ n ≠ 0","connection":"implication"},{"rule_id":"NUM057","family":"numeric_membership","mode":"inference","input":"x ∈ R","conditions":"x ≠ 0","output":"x ^ 0 ∈ N","connection":"implication"},{"rule_id":"NUM058","family":"numeric_membership","mode":"inference","input":"x ∈ N ∧ n ∈ Z","conditions":"n ≥ 0","output":"x ^ n ∈ N","connection":"implication"},{"rule_id":"NUM059","family":"numeric_membership","mode":"inference","input":"x ∈ Z ∧ n ∈ Z","conditions":"n ≥ 0 ∧ x ≠ 0","output":"x ^ n ∈ Z","connection":"implication"}]}};
  const DIMENSION_BASIS=Object.freeze(['M','L','T','I','Θ','N','J']);
  const copy=value=>structuredClone(value);
  function freeze(value){if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;}
  const gcd=(a,b)=>{a=a<0n?-a:a;b=b<0n?-b:b;while(b){const c=a%b;a=b;b=c;}return a;};
  function rational(n,d=1n){if(!d)throw Error('Нулевой знаменатель');if(d<0n){n=-n;d=-d;}const g=gcd(n,d);return {n:n/g,d:d/g};}
  const rat=value=>{const [n,d='1']=String(value).split('/');return rational(BigInt(n),BigInt(d));};
  const serialized=r=>r.d===1n?(r.n>=-9007199254740991n&&r.n<=9007199254740991n?Number(r.n):String(r.n)):r.n+'/'+r.d;
  const zero=()=>DIMENSION_BASIS.map(()=>0);
  const addVector=(a,b,sign=1)=>a.map((x,i)=>{const p=rat(x),q=rat(b[i]);return serialized(rational(p.n*q.d+BigInt(sign)*q.n*p.d,p.d*q.d));});
  const scaleVector=(a,power)=>a.map(x=>{const r=rat(x);return serialized(rational(r.n*power.n,r.d*power.d));});
  const sameVector=(a,b)=>!!a&&!!b&&a.every((x,i)=>String(x)===String(b[i]));
  const dimensionless=a=>sameVector(a,zero());
  function parseDimension(text){
    if(typeof text!=='string'||!/^\[.*\]$/u.test(text))throw Error('Некорректная размерность реестра');
    const body=text.slice(1,-1).trim(),out=zero();if(body==='1')return freeze(out);
    if(!body)throw Error('Пустая размерность реестра');const seen=new Set();
    for(const part of body.split(/\s+/u)){
      const match=/^(M|L|T|I|Θ|N|J)(?:\^(?:\{([+-]?\d+)\}|([+-]?\d+)))?$/u.exec(part);
      if(!match||seen.has(match[1]))throw Error('Неизвестная компонента размерности: '+part);
      const p=Number(match[2]??match[3]??1);if(!Number.isSafeInteger(p)||Math.abs(p)>10000)throw Error('Показатель размерности вне пределов');
      seen.add(match[1]);out[DIMENSION_BASIS.indexOf(match[1])]=p;
    }
    return freeze(out);
  }
  const formatDimension=v=>'['+(v.map((p,i)=>String(p)==='0'?'':DIMENSION_BASIS[i]+(String(p)==='1'?'':'^{'+p+'}')).filter(Boolean).join(' ')||'1')+']';
  const subdigits={'₀':'0','₁':'1','₂':'2','₃':'3','₄':'4','₅':'5','₆':'6','₇':'7','₈':'8','₉':'9'};
  const canonicalSymbol=s=>String(s).normalize('NFC').replace(/[₀-₉]+/gu,s=>'_'+Array.from(s,c=>subdigits[c]).join(''));
  const quantitySymbol=s=>canonicalSymbol(s).split('_',1)[0];
  const localized=(value,language=1)=>Array.isArray(value)?value[language]??value[0]??'':String(value??'');
  const russianUnitSymbol=values=>typeof values?.[1]==='string'?values[1].replace(/^°C$/u,'°С').replace(/^°F$/u,'°Ф'):'';
  const quantityKey=(qid,u)=>'quantity:'+JSON.stringify([qid,u.name_id,u.role]);
  // Physical coefficient registry: index only, never an independent proof.
  function compileCoefficientIndex(raw){
    const data=raw.physi_coefficients,formulas=raw.physi_formulas,ast=raw.AST;
    if(!data?.coefficients||!Array.isArray(formulas?.formulas)||!ast?.schemes)throw Error('Не загружен коэффициентный реестр fis_data');
    const known=new Set(formulas.formulas.map(f=>f.law_id)),byLaw=new Map(),byCoefficient=new Map(),expressions=new Map();let count=0;
    for(const [coefficient,group] of Object.entries(data.coefficients)){
      if(!Array.isArray(group?.numerators)||!Array.isArray(group?.denominators)||group.numerators.length!==group.denominators.length)throw Error('Некорректная группа коэффициентов: '+coefficient);
      module_registry_expansion.validate(group.expression);expressions.set(coefficient,freeze(copy(group.expression)));
      const members=[];
      for(let i=0;i<group.numerators.length;i++){
        const numerator=group.numerators[i],denominator=group.denominators[i],match=/^(P[0-9]+)#(?:defined|expr|lhs|rhs)$/.exec(numerator);
        if(!match||!known.has(match[1])||byLaw.has(match[1])||typeof denominator!=='string'||!denominator)throw Error('Неизвестная или повторная формула коэффициента: '+numerator);
        const row=Object.freeze({law_id:match[1],coefficient,numerator,denominator});
        byLaw.set(match[1],row);members.push(row);count++;
      }
      byCoefficient.set(coefficient,Object.freeze(members));
    }
    if(count!==formulas.formulas.length||count!==data.entries_count)throw Error('Реестр коэффициентов не покрывает все зарегистрированные формулы');
    return Object.freeze({source_version:data.schema_version,entries_count:count,groups_count:byCoefficient.size,byLaw,byCoefficient,expressions,lawExpressions:compileLawExpressions(raw),denotations:formulas.denotations,formulas:formulas.formulas,schemas:ast});
  }
  // Adapt declarative AST schemes once, without evaluating any mathematics.
  // Nested laws remain references for the shared recursive interpreter.
  function compileLawExpressions(raw){
    const templates=new Map(),schemas=raw.AST;
    const integer=n=>['integer',String(n)],one=integer(1),two=integer(2),
      fold=(op,args)=>args.reduce((a,b)=>[op,a,b]);
    function binding(value,depth=0){
      if(!value||depth>64)throw Error('Некорректная привязка физического закона');
      if(Object.hasOwn(value,'num')){
        if(!Number.isSafeInteger(value.num))throw Error('Число закона должно быть точным целым');return integer(value.num);
      }
      if(value.quantity){
        if(value.quantity==='M009')return ['*',two,['parameter','M001.pi']];
        return ['parameter',value.quantity+'.'+(value.quantity==='M001'?'pi':value.role)];
      }
      if(value.law)return ['ref','law',value.law];
      const alias=schemas.aliases?.[value.structure_ref]||{},scheme=alias.scheme||value.structure_ref,spec=schemas.schemes[scheme];
      if(!spec)throw Error('Неизвестная AST-схема закона '+value.structure_ref);
      const arity=alias.arity||spec.fixed_arity||Math.max(...Object.keys(value.bindings||{}).map(s=>Number(s.slice(1))-1));
      if(!Number.isSafeInteger(arity)||arity<1||arity>32)throw Error('Некорректное число операндов закона');
      const args=Array.from({length:arity},(_,i)=>binding(value.bindings?.['O'+(i+2)],depth+1));
      switch(scheme){
        case 'product':return fold('*',args);
        case 'ratio':return ['/',...args];
        case 'sum':return fold('+',args);
        case 'reciprocal_sum':return fold('+',args.map(a=>['/',one,a]));
        case 'unary_neg':return ['neg',args[0]];
        case 'unary_inv':return ['/',one,args[0]];
        case 'unary_sqrt':return ['^',args[0],['/',one,two]];
        case 'square':return ['^',args[0],two];
        case 'power':return ['^',...args];
        case 'unary_sin':return ['call','sin',args[0]];
        case 'unary_cos':return ['call','cos',args[0]];
        case 'unary_delta':return ['call','Delta',args[0]];
        default:throw Error('Не поддержана AST-схема закона '+scheme);
      }
    }
    for(const law of raw.physi_formulas.formulas)if(law.kind!=='equation'){
      const expression=binding({structure_ref:law.structure_ref,bindings:law.bindings});module_registry_expansion.validate(expression);templates.set(law.law_id,freeze(expression));
    }
    return templates;
  }

  function buildCatalogue(bundle,source=SOURCE){
    if(!bundle?.physi_quant?.quantities||!bundle?.usages?.usages||!bundle?.units?.units||!Array.isArray(bundle.units.prefixes)||!bundle?.domains?.domains||!bundle?.quantity_constraints?.ranges||!bundle?.quantity_constraints?.roles)throw Error('Ожидаются пять файлов Fis_data');
    const raw=freeze(copy(bundle)),byQuantity=new Map(),quantityGroups=new Map(),usages=[],symbols=new Map(),scales=new Map(),unitSymbols=new Map();
    for(const prefix of raw.units.prefixes)if(!Array.isArray(prefix.symbol)||!prefix.symbol.length||prefix.symbol.some(s=>typeof s!=='string'||!s)||!Array.isArray(prefix.name)||!Number.isFinite(prefix.factor)||prefix.factor<=0)throw Error('Некорректная приставка');
    const domainMap=new Map(Object.entries(raw.domains.domains));
    const lineage=id=>{
      const path=[],seen=new Set();let current=id;
      while(current!==null){
        if(seen.has(current)||!domainMap.has(current))throw Error('Некорректная иерархия разделов: '+id);
        seen.add(current);path.unshift(current);const row=domainMap.get(current);
        if(!Array.isArray(row.name)||row.name.some(s=>typeof s!=='string')||!(row.parent===null||typeof row.parent==='string'))throw Error('Некорректный раздел '+current);
        current=row.parent;
      }
      return path;
    };
    const domainRecords=[...domainMap].map(([id,row])=>({id,name:row.name,parent:row.parent,children:[...domainMap].filter(([,child])=>child.parent===id).map(([key])=>key),path:lineage(id)}));
    const domainScore=(record,context={})=>{
      const selected=(context.domains||[]).filter(id=>domainMap.has(id));if(!selected.length)return 0;
      const specific=selected.some(id=>(record.domains||[]).some(key=>lineage(key).includes(id)));
      if(specific)return 3;
      return selected.some(id=>!lineage(id).includes('mathematics'))&&record.domains?.includes('general')?1:0;
    };
    const index=(map,key,value)=>{const k=canonicalSymbol(key),rows=map.get(k)||[];if(!rows.some(row=>row.key===value.key))rows.push(value);map.set(k,rows);};
    function visit(value,path=[]){
      if(Array.isArray(value)){for(const row of value)visit(row,path);return;}
      if(!value||typeof value!=='object')throw Error('Некорректная группа физических величин');
      if(Object.hasOwn(value,'id')){
        if(typeof value.id!=='string'||byQuantity.has(value.id)||!Array.isArray(value.math_kind)||typeof value.math_kind[0]!=='string')throw Error('Некорректный или повторный quantity_id');
        parseDimension(value.dimension);
        if(value.coefficient_value){
          module_registry_expansion.validate(value.coefficient_value.expression);
          if(value.coefficient_value.unit_system!=='SI'||typeof value.coefficient_value.exact!=='boolean'||!value.coefficient_value.source?.edition)throw Error('Некорректное численное значение '+value.id);
        }
        byQuantity.set(value.id,value);quantityGroups.set(value.id,path);return;
      }
      for(const [key,child] of Object.entries(value))visit(child,[...path,key]);
    }
    visit(raw.physi_quant.quantities);
    const constraintKinds=new Set(['unrestricted','nonnegative','positive','positive_zero_limit','integer_nonnegative','integer','not_orderable']),ranges=new Map();
    for(const [kind,ids] of Object.entries(raw.quantity_constraints.ranges)){
      if(!constraintKinds.has(kind)||!Array.isArray(ids))throw Error('Неизвестный диапазон величин '+kind);
      for(const id of ids){if(!byQuantity.has(id)||ranges.has(id))throw Error('Некорректное ограничение '+id);ranges.set(id,kind);}
    }
    for(const [id,roles] of Object.entries(raw.quantity_constraints.roles)){
      if(!byQuantity.has(id)||!roles||typeof roles!=='object'||Array.isArray(roles))throw Error('Неизвестная величина ограничения '+id);
      for(const [role,kind] of Object.entries(roles))if(!constraintKinds.has(kind)||!raw.usages.usages[id]?.some(u=>u.role===role))throw Error('Неизвестная роль ограничения '+id+'/'+role);
    }
    const constraintFor=(id,role)=>{const override=raw.quantity_constraints.roles[id]?.[role],kind=override||ranges.get(id);return kind?{kind,quantity_id:id,role,role_override:!!override,zero_limit:kind==='positive_zero_limit',caveat:raw.quantity_constraints.caveats?.[id]||'',source:{...source,path:source.files.quantity_constraints}}:null;};
    const usageKeys=new Set();
    for(const [qid,rows] of Object.entries(raw.usages.usages)){
      const q=byQuantity.get(qid);if(!q||!Array.isArray(rows))throw Error('Употребление с неизвестным quantity_id: '+qid);
      for(const u of rows){
        if(typeof u.symbol!=='string'||!u.symbol||typeof u.name_id!=='string'||typeof u.role!=='string'||!Array.isArray(u.name)||!Array.isArray(u.domains)||u.domains.some(id=>!domainMap.has(id)))throw Error('Некорректное употребление '+qid);
        const key=quantityKey(qid,u);if(usageKeys.has(key))throw Error('Повторный ключ употребления '+key);usageKeys.add(key);
        if(u.coefficient_value)module_registry_expansion.validate(u.coefficient_value.expression);
        const coefficient_value=u.coefficient_value||q.coefficient_value||null;
        const record=freeze({kind:'quantity',key,coefficient_value,quantity_id:qid,name_id:u.name_id,role:u.role,symbol:u.symbol,name:u.name,domains:u.domains,
          dimension:q.dimension,dimension_vector:parseDimension(q.dimension),math_kind:q.math_kind,constraint:constraintFor(qid,u.role),quantity_group:quantityGroups.get(qid),notes:u.notes||'',source});
        usages.push(record);index(symbols,quantitySymbol(u.symbol),record);
      }
    }
    for(const qid of byQuantity.keys())if(!Object.hasOwn(raw.usages.usages,qid))throw Error('Нет употреблений для '+qid);
    for(const [dimension,rows] of Object.entries(raw.units.units)){
      parseDimension(dimension);if(!Array.isArray(rows))throw Error('Некорректная группа единиц');
      for(const row of rows){if(typeof row.id!=='string'||scales.has(row.id)||!Number.isFinite(row.factor)||row.factor<=0||!Number.isFinite(row.offset??0))throw Error('Некорректная шкала единиц');scales.set(row.id,{row,dimension});}
    }
    function scaleLabels(id,seen=new Set()){
      if(seen.has(id))throw Error('Цикл составных шкал');const entry=scales.get(id);if(!entry)throw Error('Неизвестная составная шкала '+id);
      const row=entry.row;if(row.symbol){if(!Array.isArray(row.symbol)||!Array.isArray(row.name))throw Error('Некорректная подпись единицы');return {symbols:row.symbol,names:row.name};}
      const composition=row.composed,prefix=raw.units.prefixes.find(p=>p.factor===composition?.prefix_factor);
      if(!composition||!prefix||scales.get(composition.scale_id)?.dimension!==entry.dimension)throw Error('Неизвестная приставка или размерность составной шкалы');
      const root=scaleLabels(composition.scale_id,new Set([...seen,id]));
      return {symbols:root.symbols.map((s,i)=>localized(prefix.symbol,i)+s),names:root.names.map((s,i)=>localized(prefix.name,i)+s)};
    }
    const units=[];
    for(const [id,{row,dimension}] of scales){
      const labels=scaleLabels(id),symbol=russianUnitSymbol(labels.symbols);
      if(!symbol)throw Error('У единицы отсутствует русское обозначение: '+id);
      const record=freeze({kind:'unit',key:'unit:'+id,unit_id:id,symbols:[symbol],name:labels.names,dimension,dimension_vector:parseDimension(dimension),
        math_kind:['scalar','скаляр'],roles:row.roles||[],factor:row.factor,offset:row.offset??0,composed:row.composed||null,prefixable:!!row.prefixable,source});
      units.push(record);index(unitSymbols,symbol,record);
    }
    const prefixed=new Map();
    const lookupUnit=spelling=>{
      const normalized=canonicalSymbol(spelling),direct=unitSymbols.get(normalized);if(direct?.length)return direct.slice();
      if(prefixed.has(normalized))return prefixed.get(normalized).slice();const found=[];
      for(const unit of units.filter(u=>u.prefixable))for(const prefix of raw.units.prefixes){
        if(!Array.isArray(prefix.symbol)||!Number.isFinite(prefix.factor)||prefix.factor<=0)throw Error('Некорректная приставка');
        if(unit.symbols.some(s=>canonicalSymbol(russianUnitSymbol(prefix.symbol)+s)===normalized)){
          const record=freeze({...unit,key:'unit:'+unit.unit_id+':prefix:'+prefix.factor,prefix_factor:prefix.factor,
            symbols:unit.symbols.map(s=>russianUnitSymbol(prefix.symbol)+s),name:unit.name.map((s,i)=>localized(prefix.name,i)+s),
            // Keep factors separate: an SI converter, not the semantic checker,
            // decides exact arithmetic and the binding of a scale to a power.
            conversion_factors:[prefix.factor,unit.factor]});
          if(!found.some(r=>r.key===record.key))found.push(record);
        }
      }
      prefixed.set(normalized,freeze(found));return found.slice();
    };
    const rank=(rows,context={})=>rows.slice().sort((a,b)=>{
      const score=x=>(context.role&&x.role===context.role?10:0)+domainScore(x,context);
      return score(b)-score(a); // Never discard ambiguous or out-of-section alternatives.
    });
    const measurements=measurementProfile(raw.units,units,source);
    const math=module_math_data.buildCatalogue({constraints:raw.constraints,transformations_catalog:raw.transformations_catalog,inference_catalog:raw.inference_catalog},source,globalThis.__MatchinMathRuntime);
    const coefficientIndex=compileCoefficientIndex(raw);
    return freeze({source,math,measurements,coefficientIndex,versions:{physi_quant:raw.physi_quant.meta?.version,usages:raw.usages.meta?.version,units:raw.units.meta?.version,domains:raw.domains.meta?.version,quantity_constraints:raw.quantity_constraints.meta?.version,constraints:raw.constraints.meta?.version,transformations_catalog:raw.transformations_catalog.schema_version,inference_catalog:raw.inference_catalog?.schema_version},
      quantities:Array.from(byQuantity.values()),usages,units,counts:{quantities:byQuantity.size,usages:usages.length,units:units.length},
      domains:domainRecords.map(d=>d.id),domainRecords,domainScore,lookupSymbol:(symbol,context)=>rank(symbols.get(quantitySymbol(symbol))||[],context),lookupUnit});
  }
  // Compile the editor's recognition tables from the same canonical units.json.
  // Only grammar and numeric conversion code remain in the downloaded HTML.
  function decimalText(value){
    const text=String(value);if(!/[eE]/.test(text))return text;
    const [mantissa,exponent]=text.toLowerCase().split('e'),negative=mantissa.startsWith('-'),unsigned=mantissa.replace(/^[+-]/,''),parts=unsigned.split('.'),digits=parts.join(''),point=parts[0].length+Number(exponent);
    return (negative?'-':'')+(point<=0?'0.'+'0'.repeat(-point)+digits:point>=digits.length?digits+'0'.repeat(point-digits.length):digits.slice(0,point)+'.'+digits.slice(point));
  }
  function measurementProfile(raw,records,source){
    const coherent=new Map();
    for(const row of records)if(row.factor===1&&!row.offset&&!coherent.has(row.dimension))coherent.set(row.dimension,row);
    const prefixes=raw.prefixes.map(p=>({id:p.name[0],name:localized(p.name),symbols:[russianUnitSymbol(p.symbol)],power:Math.round(Math.log10(p.factor))}));
    const units=[],transforms=[];
    for(const row of records){
      const base=coherent.get(row.dimension);if(!base)throw Error('Не задана согласованная шкала для '+row.dimension);
      const scale=decimalText(row.factor),offset=decimalText(row.offset),transformId=row.unit_id===base.unit_id?null:row.unit_id;
      units.push({id:row.unit_id,baseId:base.unit_id,transformId,name:localized(row.name),symbol:localized(row.symbols),symbols:[...new Set(row.symbols)],dimension:row.dimension,prefixes:row.prefixable?prefixes.map(p=>p.id):[],scale,offset});
      if(transformId)transforms.push({id:transformId,name:localized(row.name),symbols:[...new Set(row.symbols)],unit:base.unit_id,scale,offset,inverseScale:decimalText(1/row.factor),inverseOffset:decimalText(-row.offset/row.factor),inverseSymbol:localized(row.symbols)});
    }
    return {source,units,prefixes,transforms};
  }
  const validRef=value=>typeof value==='string'&&value.length>0&&value.length<=200&&/^[A-Za-z0-9._\/-]+$/.test(value);
  const requestedRef=()=>{const value=globalThis.location?new URLSearchParams(globalThis.location.search).get('ref'):null;return validRef(value)?value:SOURCE.ref;};
  function createStore({fetcher=(...args)=>globalThis.fetch(...args),source=SOURCE,timeoutMs=15000,live=false,ref=source.ref,bundled=null}={}){
    let catalogue=null,status='idle',error=null,pending=null,converter=null,currentSource=source,loadedAt=null;const listeners=new Set();
    const notify=()=>{for(const callback of listeners){try{callback();}catch(e){console.warn('Registry view:',e.message);}}};
    const store={get source(){return currentSource;},get ref(){return ref;},get loadedAt(){return loadedAt;},get catalogue(){return catalogue;},get status(){return status;},get error(){return error;},
      subscribe(callback){listeners.add(callback);return ()=>listeners.delete(callback);},
      load(){
        if(pending)return pending;status='loading';error=null;notify();
        pending=(async()=>{
          const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
          try{
            await Promise.resolve();if(!validRef(ref))throw Error('Некорректная ветка GitHub');
            if(live&&source===SOURCE&&!catalogue){
              catalogue=buildCatalogue(bundledV484,SOURCE);
              currentSource=SOURCE;
              loadedAt=new Date().toISOString();
            }
            let revision=source.revision;
            if(live){
              if(/^[0-9a-f]{40}$/i.test(ref))revision=ref;
              else{const response=await fetcher('https://api.github.com/repos/'+source.repository+'/commits/'+encodeURIComponent(ref),{cache:'no-cache',headers:{Accept:'application/vnd.github+json'},signal:controller.signal});if(!response.ok)throw Error('GitHub '+ref+' → HTTP '+response.status);revision=(await response.json()).sha;}
              if(typeof revision!=='string'||!/^[0-9a-f]{40}$/i.test(revision))throw Error('GitHub не вернул ревизию ветки');
            }
            // Both current string catalogues are read from the same commit.
            // Older physical registries and constraints still use their own
            // declared compatibility snapshot, including during a live refresh.
            const knownBundle=bundled||(source===SOURCE?bundledV484:{});
            const files=Object.entries(source.files);
            const fileRevisions=Object.fromEntries(files.map(([name])=>[name,
              live&&Object.hasOwn(MATH_FILES,name)?revision:source.fileRevisions?.[name]||revision]));
            const attempt=freeze({...source,ref,revision,fileRevisions});
            const rows=await Promise.all(files.map(async([name,path])=>{
              if(knownBundle[name]&&(!live||!Object.hasOwn(MATH_FILES,name)))return [name,knownBundle[name]];
              const url='https://raw.githubusercontent.com/'+source.repository+'/'+fileRevisions[name]+'/'+path;
              const response=await fetcher(url,{cache:'no-cache',signal:controller.signal});
              if(response.status===404&&name==='inference_catalog')return [name,null];
              if(!response.ok)throw Error(path+' → HTTP '+response.status);
              return [name,await response.json()];
            }));
            const next=buildCatalogue(Object.fromEntries(rows),attempt);catalogue=next;currentSource=attempt;loadedAt=new Date().toISOString();status='ready';return next;
          }catch(e){error=e.name==='AbortError'?'Истекло время загрузки реестров':String(e.message||e);status=catalogue?'stale':'error';return null;}
          finally{clearTimeout(timer);pending=null;notify();}
        })();return pending;
      },
      installSIConverter(fn){if(fn!==null&&typeof fn!=='function')throw Error('Преобразователь СИ должен быть функцией');converter=fn;},
      async convertToSI(request){const descriptor=freeze(copy(request));if(!converter)return {status:'not-connected',request:descriptor};return {status:'converted',result:copy(await converter(descriptor))};}
    };return store;
  }
  const defaultStore=createStore({live:validRef(new URLSearchParams(location.search).get('ref')),ref:requestedRef()});
  const baseFunctions=module_units.catalogue.names.functions.slice();
  defaultStore.subscribe(()=>{
    const profile=defaultStore.catalogue?.measurements;if(!['ready','stale'].includes(defaultStore.status)||!profile)return;
    for(const key of ['units','prefixes','transforms'])module_units.catalogue[key]=profile[key];
    module_units.catalogue.source=profile.source;
    module_units.catalogue.names.functions=[...new Set([...baseFunctions,...defaultStore.catalogue.math.functions])];
    module_units.catalogue.names.callRequired=[...new Set([...module_units.catalogue.names.callRequired,...defaultStore.catalogue.math.functions])];
  });
  function providerFor(store){return freeze({id:'fis_data',get source(){return store.source;},
    lookupSymbol:(symbol,context)=>store.catalogue?.lookupSymbol(symbol,context)||[],lookupUnit:symbol=>store.catalogue?.lookupUnit(symbol)||[],
    createSession:()=>createSession(store),conversionRequest:(unit,power='1')=>freeze({source:store.source,unit:copy(unit),power:String(power),
      order:'source-scale-and-offset-before-outer-quantity-power',affine:!!unit.offset,requiresExplicitAffineScope:!!unit.offset&&String(power)!=='1'})});}
  const defaultProvider=providerFor(defaultStore);
  function register(registry,store=defaultStore){registry.semanticProviders={...registry.semanticProviders,fis_data:store===defaultStore?defaultProvider:providerFor(store)};return registry;}
  function variableSymbol(n){
    const base=n.children?.find(c=>c.kind==='variable_base')?.value;if(base==null)return null;
    const items=n.children.find(c=>c.kind==='index_list')?.items||[];
    return items.length===0?base:items.length===1?base+'_'+items[0].value:base+'_['+items.map(i=>i.value).join(',')+']';
  }
  const variableBase=n=>n.children?.find(c=>c.kind==='variable_base')?.value??null;
  function compoundSymbol(n){
    if(n.kind==='variable')return variableSymbol(n);
    if(n.kind==='number'&&n.children?.length===1&&n.children[0].kind==='integer')return n.children[0].value;
    if(n.kind==='binod'&&n.implicit&&n.operator==='*'&&n.children?.length===2){const a=compoundSymbol(n.children[0]),b=compoundSymbol(n.children[1]);if(a&&b&&a.length+b.length<=128)return a+b;}
    return null;
  }
  function compoundBase(n){
    if(n.kind==='variable')return variableBase(n);
    if(n.kind==='number'&&n.children?.length===1&&n.children[0].kind==='integer')return n.children[0].value;
    if(n.kind==='binod'&&n.implicit&&n.operator==='*'&&n.children?.length===2){const a=compoundBase(n.children[0]),b=compoundBase(n.children[1]);if(a&&b&&a.length+b.length<=128)return a+b;}
    return null;
  }
  function literal(n){
    if(!n)return null;
    if(n.kind==='expression'&&n.children?.length===1)return literal(n.children[0]);
    if(n.kind==='integer'&&/^\d{1,64}$/u.test(n.value))return rational(BigInt(n.value));
    if(n.kind==='number'){
      const a=n.children?.find(c=>c.kind==='integer'),b=n.children?.find(c=>c.kind==='fractional');
      if(!a||b?.children?.length||!/^\d{1,64}$/u.test(a.value)||(b&&!/^\d{1,64}$/u.test(b.value)))return null;
      return rational(BigInt(a.value+(b?.value||'')),10n**BigInt(b?.value?.length||0));
    }
    if(n.kind==='unod'&&['+','-','−'].includes(n.operator)){const r=literal(n.children?.[0]);return r?rational((n.operator==='+'?1n:-1n)*r.n,r.d):null;}
    if(n.kind==='binod'&&n.operator==='/'){const a=literal(n.children?.[0]),b=literal(n.children?.[1]);return a&&b&&b.n?rational(a.n*b.d,a.d*b.n):null;}
    return null;
  }
  // Descendant matching comes from domains.json, without a second hierarchy.
  const contextDomains=domain=>domain?[domain]:[];
  function createSession(store=defaultStore){
    const bindings=new Map(),remembered=new Map();let context={domains:[]},contextRevision=0;
    const contextKey=()=>JSON.stringify(context);
    function inspect(tree,measurements){
      const catalogue=store.catalogue,out=[];
      const visit=n=>{
        if(!n)return;let symbol=null,kind=null,quantity_symbol=null;
        if(n.kind==='variable'&&(measurements?.names||module_units.catalogue.names).callRequired?.includes(variableBase(n)))return;
        if(n.kind==='variable'){symbol=variableSymbol(n);quantity_symbol=variableBase(n);kind='variable';}
        else if(n.kind==='dimension_unit'){symbol=n.value;quantity_symbol=symbol;kind='existing-unit';}
        else if(n.kind==='binod'&&n.implicit){symbol=compoundSymbol(n);quantity_symbol=compoundBase(n);kind='compound';}
        if(symbol){
          let quantities=kind==='existing-unit'?[]:catalogue?.lookupSymbol(quantity_symbol,context)||[],units=catalogue?.lookupUnit(kind==='existing-unit'?symbol:quantity_symbol)||[];
          if(kind==='existing-unit'&&!units.length){
            const registration=n.registration,transform=measurements?.transforms?.find(t=>t.id===registration?.transformId);
            if(transform)units=transform.symbols.flatMap(s=>catalogue?.lookupUnit(s)||[]);
            else{
              const base=measurements?.units?.find(u=>u.id===registration?.unitId),prefix=measurements?.prefixes?.find(p=>p.id===registration?.prefixId);
              const spellings=base?.symbols?.flatMap(s=>prefix?prefix.symbols.map(p=>p+s):[s])||[];
              units=spellings.flatMap(s=>catalogue?.lookupUnit(s)||[]);
            }
            units=units.filter((u,i,all)=>all.findIndex(v=>v.key===u.key)===i);
          }
          if(kind!=='compound'||quantities.length||units.length){
            const candidates=[...quantities,...units],signature=JSON.stringify([kind,canonicalSymbol(symbol)]),local=bindings.get(n.id);
            const binding=kind==='existing-unit'?null:local?.signature===signature&&(local.origin!=='automatic'||local.context===contextKey())?local:remembered.get('user|'+signature)||remembered.get(contextKey()+'|'+signature),choice=binding?.key||null;
            let selected=candidates.find(c=>c.key===choice)||null,resolution=binding?(binding.origin==='explicit'?'explicit':'selected'):'abstract';
            if(!choice&&kind==='existing-unit'&&units.length===1){selected=units[0];resolution='existing-unit';}
            if(!choice&&!selected&&kind!=='existing-unit'&&context.domains.length){
              const best=Math.max(0,...quantities.map(c=>catalogue.domainScore(c,context))),matches=quantities.filter(c=>best>0&&catalogue.domainScore(c,context)===best);
              if(matches.length===1){selected=matches[0];resolution='domain';}
            }
            out.push({id:n.id,block_id:n.blockId,kind,symbol,quantity_symbol,quantity_signature:JSON.stringify([kind,canonicalSymbol(quantity_symbol)]),signature,candidates,selection:selected,ordinary:choice==='ordinary',
              resolution,contextual:resolution==='domain',choice_origin:binding?.origin==='explicit'||binding?.origin==='remembered-user'?'user':binding?'automatic':null,
              assumed:!!selected&&!!binding?.assumed,assumption:selected&&binding?.assumption?copy(binding.assumption):null,
              stale:!!choice&&choice!=='ordinary'&&!selected,context:copy(context)});
          }
        }
        for(const child of n.children||[])visit(child);
      };visit(tree);return out;
    }
    function check(tree,occurrences){
      const byNode=new Map(occurrences.map(o=>[o.id,o])),issues=[],checks=[],unknown=new Set();
      const unknownValue=(reason,id)=>{unknown.add(reason);return {vector:null,math_kind:null,id};};
      const kindOf=record=>'scalar'; // Current editor policy; retain source math_kind as metadata.
      const issue=(code,node,message)=>issues.push({code,node_id:node.id,message});
      const value=(vector,math_kind='scalar',extra={})=>({vector,math_kind,...extra});
      const compatibility=(node,a,b,operation)=>{
        checks.push({node_id:node.id,operation,terms:[a,b].map(t=>({node_id:t.id||null,dimension_vector:t.vector,math_kind:t.math_kind,zero:!!t.zero}))});
        if(a.vector&&b.vector&&!a.zero&&!b.zero&&!sameVector(a.vector,b.vector))issue('dimension-mismatch',node,'Разные размерности: '+formatDimension(a.vector)+' и '+formatDimension(b.vector));
        if(a.math_kind&&b.math_kind&&!a.zero&&!b.zero&&a.math_kind!==b.math_kind)issue('math-kind-mismatch',node,'Разный математический вид: '+a.math_kind+' и '+b.math_kind);
      };
      function evaluate(n){
        if(!n)return unknownValue('Незавершённый блок');
        const occurrence=byNode.get(n.id);
        if(occurrence?.selection){const s=occurrence.selection;return value(s.dimension_vector,kindOf(s),{id:n.id});}
        if(n.kind==='variable'||n.kind==='dimension_unit')return unknownValue('Не определён смысл '+(occurrence?.symbol||n.value||'символа'),n.id);
        if(n.kind==='hole')return unknownValue('Незавершённый блок',n.id);
        if(['number','integer'].includes(n.kind)){const r=literal(n);return value(zero(),'scalar',{id:n.id,zero:!!r&&!r.n});}
        const cs=n.children||[];
        if(n.kind==='expression')return cs.length===1?evaluate(cs[0]):unknownValue('Незавершённое выражение',n.id);
        if(n.kind==='dimension')return cs.length===1?evaluate(cs[0]):unknownValue('Не определена единица',n.id);
        if(n.kind==='quantity'){const a=evaluate(cs[0]),b=evaluate(cs[1]);return value(a.vector&&b.vector?addVector(a.vector,b.vector):null,a.math_kind,{id:n.id});}
        if(n.kind==='binod'){
          const a=evaluate(cs[0]),b=evaluate(cs[1]),op=n.operator;
          if(['+','-','−'].includes(op)){compatibility(n,a,b,op);return value(a.zero?b.vector:b.zero?a.vector:a.vector&&b.vector?a.vector:null,a.zero?b.math_kind:b.zero?a.math_kind:a.math_kind===b.math_kind?a.math_kind:null,{id:n.id,zero:a.zero&&b.zero});}
          if(['*','/','÷'].includes(op)){
            let k=null;if(a.math_kind==='scalar'&&b.math_kind==='scalar')k='scalar';
            else if(a.math_kind&&b.math_kind){if(op==='*'&&a.math_kind==='scalar')k=b.math_kind;else if(b.math_kind==='scalar')k=a.math_kind;else if(a.math_kind==='complex'&&b.math_kind==='complex')k='complex';else unknown.add('Вид произведения или деления '+a.math_kind+' и '+b.math_kind+' не задан');}
            return value(a.vector&&b.vector?addVector(a.vector,b.vector,op==='*'?1:-1):null,k,{id:n.id});
          }
          if(op==='^'){
            if(b.vector&&!dimensionless(b.vector))issue('dimensionful-power',n,'Показатель степени должен быть безразмерным');
            const p=literal(cs[1]);if(!p){if(a.vector&&dimensionless(a.vector))return value(zero(),a.math_kind,{id:n.id});return unknownValue('Не определён числовой показатель степени',n.id);}
            let k=a.math_kind;if(k&&k!=='scalar'&&k!=='complex'&&(p.n!==1n||p.d!==1n)){unknown.add('Степень для '+k+' требует уточнения операции');k=null;}
            return value(a.vector&&b.vector?scaleVector(a.vector,p):null,k,{id:n.id});
          }
          return unknownValue('Не определены правила операции '+op,n.id);
        }
        if(n.kind==='relation'){
          const a=evaluate(cs[0]),b=evaluate(cs[1]);compatibility(n,a,b,n.operator);
          if(!['=','≠'].includes(n.operator)&&[a.math_kind,b.math_kind].some(k=>k&&k!=='scalar'))unknown.add('Порядок для нескалярных величин не задан');
          return value(a.vector&&b.vector?zero():null,'scalar',{id:n.id});
        }
        if(n.kind==='collection'){const ds=cs.map(evaluate);return value(ds.every(d=>d.vector)?zero():null,'scalar',{id:n.id});}
        if(n.kind==='unod'){
          const a=evaluate(cs[0]);if(['+','-','−','|'].includes(n.operator))return {...a,id:n.id};
          if(n.operator==='√'){if(a.math_kind&&a.math_kind!=='scalar'&&a.math_kind!=='complex')unknown.add('Корень нескалярной величины требует уточнения');return value(a.vector?scaleVector(a.vector,rational(1n,2n)):null,a.math_kind==='scalar'||a.math_kind==='complex'?a.math_kind:null,{id:n.id});}
          if(n.operator==='!'){if(a.vector&&!dimensionless(a.vector))issue('dimensionful-function',n,'Факториал требует безразмерного аргумента');return value(a.vector?zero():null,a.math_kind,{id:n.id});}
          return unknownValue('Не определены правила унарной операции '+n.operator,n.id);
        }
        if(n.kind==='function'){
          const name=cs.find(c=>c.kind==='function_name')?.value,args=cs.find(c=>c.kind==='argument_list')?.children||[];
          if(['sqrt','root'].includes(name)&&args.length===(name==='sqrt'?1:2)){
            const a=evaluate(args[0]),degree=name==='sqrt'?rational(2n):literal(args[1]);
            if(name==='root'){const d=evaluate(args[1]);if(d.vector&&!dimensionless(d.vector))issue('dimensionful-power',n,'Степень корня должна быть безразмерной');}
            if(!degree?.n)return unknownValue('Не определена ненулевая степень корня',n.id);
            const k=['scalar','complex'].includes(a.math_kind)?a.math_kind:null;if(a.math_kind&&!k)unknown.add('Корень нескалярной величины требует уточнения');
            return value(a.vector?scaleVector(a.vector,rational(degree.d,degree.n)):null,k,{id:n.id});
          }
          if(['sin','cos','tg','ctg','tan','cot','asin','acos','arcsin','arccos','ln','lg','log','exp'].includes(name)){
            const ds=args.map(evaluate);for(const d of ds){if(d.vector&&!dimensionless(d.vector))issue('dimensionful-function',n,'Функция '+name+' требует безразмерных аргументов');if(d.math_kind&&!['scalar','complex'].includes(d.math_kind))unknown.add('Аргумент '+name+' должен быть скалярным или комплексным');}
            return value(ds.length&&ds.every(d=>d.vector)?zero():null,ds.some(d=>d.math_kind==='complex')?'complex':'scalar',{id:n.id});
          }
          return unknownValue('Размерностное правило функции '+name+' не задано',n.id);
        }
        return unknownValue('Не определена размерностная семантика блока '+n.kind,n.id);
      }
      const result=evaluate(tree);if(!result.vector&&!unknown.size)unknown.add('Размерность результата не определена');
      return {status:issues.length?'mismatch':unknown.size?'unknown':'compatible',dimension_vector:result.vector,math_kind:result.math_kind,issues,unknowns:[...unknown],checks};
    }
    return {get catalogue(){return store.catalogue;},get context(){return copy(context);},setContext(next={}){
        const domains=Array.isArray(next.domains)?next.domains.slice():[];
        if(store.catalogue&&domains.some(id=>!store.catalogue.domains.includes(id)))throw Error('Неизвестный раздел физики');
        context={domains,role:next.role||null,...(contextRevision?{revision:contextRevision}:{})};},
      resetSelections({includeExplicit=false}={}){
        for(const [id,binding] of bindings)if(includeExplicit||binding.origin==='automatic')bindings.delete(id);
        for(const [key,binding] of remembered)if(includeExplicit||binding.origin==='automatic')remembered.delete(key);
        context={...context,revision:++contextRevision};
      },
      inspect,
      select(tree,nodeId,key,measurements){const row=inspect(tree,measurements).find(o=>o.id===nodeId);if(!row)throw Error('Обозначение недоступно для выбора');
        if(row.kind==='existing-unit')throw Error('Размерность единицы задаётся её записью');
        if(key&&key!=='ordinary'&&!row.candidates.some(c=>c.key===key))throw Error('Употребление отсутствует среди вариантов');
        const preference='user|'+row.signature;
        if(key){bindings.set(nodeId,{signature:row.signature,key,origin:'explicit',assumed:false});remembered.set(preference,{signature:row.signature,key,origin:'remembered-user',assumed:false});}
        else{bindings.delete(nodeId);for(const rememberedKey of remembered.keys())if(rememberedKey.endsWith('|'+row.signature))remembered.delete(rememberedKey);}},
      commit(tree,rows,measurements){
        const current=new Map(inspect(tree,measurements).map(row=>[row.id,row]));
        for(const row of rows){const live=current.get(row.id);if(!live||live.signature!==row.signature||live.choice_origin==='user'||live.ordinary||!row.selection)continue;
          if(!live.candidates.some(c=>c.key===row.selection.key))continue;
          const binding={signature:row.signature,key:row.selection.key,origin:'automatic',context:contextKey(),assumed:!!row.assumed,assumption:row.assumption?copy(row.assumption):null};
          bindings.set(row.id,binding);remembered.set(contextKey()+'|'+row.signature,binding);
        }
        return inspect(tree,measurements);
      },
      snapshot(){return copy(Array.from(bindings));},
      analyze(tree,{complete=true,measurements}={}){
        if(!store.catalogue)return {status:'unavailable',occurrences:[],issues:[],unknowns:[],checks:[]};
        const occurrences=inspect(tree,measurements);if(!complete)return {status:'pending',occurrences,issues:[],unknowns:[],checks:[]};
        return {...check(tree,occurrences),occurrences};
      }};
  }
  register(module_measurements.registry);
  return {SOURCE,DIMENSION_BASIS,contextDomains,parseDimension,formatDimension,canonicalSymbol,quantitySymbol,buildCatalogue,createStore,createSession,register,validRef,store:defaultStore,
    structural:{variableSymbol,variableBase,compoundSymbol,compoundBase,literal},arithmetic:{rational,rat,serialized}};
})();

// Declarative math_data interpreter. All trees are detached semantic projections.
// Remote JSON supplies identities and domain laws, never executable JavaScript.
const module_fields_editor=(()=>{
const {isNode,isToken}=module_0;
// The input tree belongs to Dotchin. Matchin reads a detached semantic tree.
const dotchinRegistry = {
  ...dotchin.registry,
  measurements: module_units.catalogue,
  logicalPriority:Object.freeze({'⇔':5,'⇒':10,'∨':20,'⊕':30,'∧':40,'&':40}),
  unitDefinitions: {
    ...dotchin.registry.unitDefinitions,
    metre_per_second:{canonical:'м/с',dimensions:{L:1,T:-1}},
    kilometre_per_hour:{canonical:'м/с',dimensions:{L:1,T:-1},scale:5/18,exactScale:{numerator:'5',denominator:'18'}},
    fahrenheit_interval:{...dotchin.registry.unitDefinitions.fahrenheit_interval,exactScale:{numerator:'5',denominator:'9'}}
  },
  semanticProviders: module_measurements.registry.semanticProviders,
  blocks: Object.fromEntries(Object.entries(dotchin.registry.blocks).map(([kind, spec]) => {
    const domainRules = module_3.registry.blocks[kind]?.domainRules;
    return [kind, domainRules ? {...spec, domainRules} : spec];
  }))
};
dotchinRegistry.blocks.function.domainRules = [
  ...dotchinRegistry.blocks.function.domainRules,
  {id:'log-argument-positive',when:{name:'log',arity:2},argument:0,relation:'>'},
  {id:'log-base-positive',when:{name:'log',arity:2},argument:1,relation:'>'},
  {id:'log-base-not-one',when:{name:'log',arity:2},argument:1,relation:'≠',bound:1},
  ...['ln','lg'].map(name=>({id:name+'-argument-positive',when:{name,arity:1},argument:0,relation:'>'}))
];
const canonicalOperator = glyph => ({'−':'-','×':'*','·':'*','÷':'/','&':'∧'}[glyph] ?? glyph);

function projectDotchin(root, registry = dotchinRegistry) {
  function catalogueCollection(n,visit,base){
    const operands=[],operators=[];
    const priorities=registry.logicalPriority;
    const reduce=()=>{
      const token=operators.pop(),right=operands.pop(),left=operands.pop();
      operands.push({...base,operator:canonicalOperator(token.char),id:base.id+':'+token.id,operatorTokenId:token.id,children:[left,right]});
    };
    for(const part of n.parts){
      if(part?.role==='logical'){
        const priority=priorities[part.char];
        while(operators.length){
          const previous=priorities[operators.at(-1).char];
          if(previous<priority||previous===priority&&part.char==='⇒')break;
          reduce();
        }
        operators.push(part);
      }else if(isNode(part)||part?.hole)operands.push(visit(part));
    }
    // Projections are also requested while EDIT is determining a boundary.
    if(operands.length!==operators.length+1)return {...base,children:operands};
    while(operators.length)reduce();
    const [tree]=operands;
    if(!n.meta.grouped)return tree;
    const negated=registry.catalogueNegation&&n.parts.find(p=>p.role==='open')?.char===registry.catalogueNegation;
    return {...base,...(negated?{operator:'¬'}:{grouped:true}),children:[tree]};
  }
  function visit(n,unitExpression=false) {
    if (!n||n.hole) return {kind:'hole',id:'tree:'+(n?.id??'vacancy'),role:n?.role,children:[]};
    const base = {kind:n.kind,id:'tree:'+n.id,blockId:n.id,...(unitExpression?{unitExpression:true}:{})};
    const operands = n.parts.filter(p=>isNode(p)||p?.hole);
    const local = role=>n.parts.filter(p=>isToken(p)&&p.role===role).map(p=>p.char).join('');
    const children = ()=>operands.map(child=>visit(child,unitExpression));
    switch(n.kind) {
      case 'binod':
      case 'collection': {
        if (n.kind==='collection'&&registry.logicalPriority) return catalogueCollection(n,visit,base);
        if (n.kind==='collection'&&n.meta.grouped) return {...base,grouped:true,children:children()};
        const role=n.kind==='binod'?'operator':'logical';
        const operators=n.parts.filter(p=>p.role===role&&isToken(p));
        let index=0, tree=visit(operands[0],unitExpression);
        for (let i=1;i<operands.length;i++) {
          const implicit=n.meta.implicit||n.meta.implicitGaps?.includes(i);
          const operator=implicit?null:operators[index++];
          const glyph=implicit?'*':operator?.char??n.meta.operator;
          tree={...base,id:'tree:'+n.id+':'+(operator?.id??i),operator:canonicalOperator(glyph),operatorTokenId:operator?.id,glyph,children:[tree,visit(operands[i],unitExpression)]};
        }
        // A grouped collection can carry a single relation.
        return tree;
      }
      case 'function': {
        const [name,list]=children();
        // Dotchin displays and enters base first. Matchin's proof tree uses
        // argument first, including its registry compiler and ODZ rules.
        if (name?.value==='log'&&list?.children.length===2) list.children.reverse();
        return {...base,children:[name,list].filter(Boolean)};
      }
      case 'quantity': {
        const scalar=visit(operands[0]),unit=visit(operands[1],true);
        return {...base,binding:'unary',dotchinQuantity:true,children:[scalar,{kind:'dimension',id:base.id+':dimension',children:[unit]}]};
      }
      case 'compound_unit':
        return visit(operands[0],true);
      case 'unit_name': {
        const value=local('name')||local('unit_name')||dotchin.nodeText(n);
        const resolved=dotchin.resolveUnitAlias(value,registry),definition=registry.unitDefinitions[resolved?.id];
        const registration=definition?{unitId:'dotchin:'+definition.canonical,dotchin:true,dimensions:definition.dimensions,
          prefixes:[definition.prefix,resolved.prefix].filter(Boolean),
          scale:definition.exactScale??{numerator:String(definition.scale??1),denominator:'1'}}:null;
        return {...base,kind:'dimension_unit',value,registration,children:[]};
      }
      case 'domain':
        return {...base,mode:n.meta.mode,value:n.meta.set,includeStart:n.meta.includeStart,includeEnd:n.meta.includeEnd,children:children()};
      case 'relation':
        return {...base,operator:n.meta.comparison,children:children()};
      case 'expression':
        if(registry.catalogueNegation&&n.parts.find(p=>p.role==='open')?.char===registry.catalogueNegation)
          return {...base,kind:'collection',operator:'¬',children:children()};
        return {...base,grouped:!!n.meta.grouped,children:children()};
      case 'number':
        return {...base,decimal:local('decimal')||null,children:children()};
      case 'integer': case 'fractional': case 'periodic':
        return {...base,value:local('digits'),children:children()};
      case 'variable_base': case 'function_name':
        return {...base,value:local('name'),children:children()};
      case 'index_list': {
        const tokens=new Map(n.parts.filter(isToken).map(p=>[p.id,p]));
        return {...base,items:n.meta.items.map(item=>({id:item.id,value:item.ids.map(id=>tokens.get(id)?.char??'').join('')})),children:[]};
      }
      case 'unod':
        return {...base,operator:canonicalOperator(local('operator')||local('open')),position:n.meta.position,children:children()};
      default:
        return {...base,children:children()};
    }
  }
  return visit(root);
}

class FieldsEditor extends dotchin.Editor {
  constructor(options={}) {
    super({...options,registry:options.registry||dotchinRegistry});
    this.semanticTrees=new WeakMap();
  }
  get expressionTree() {
    if (!this.semanticTrees.has(this.tree)) this.semanticTrees.set(this.tree,projectDotchin(this.tree,this.registry));
    return this.semanticTrees.get(this.tree);
  }
  view() {
    return {...super.view(),expressionTree:this.expressionTree};
  }
  applyEdits(events,verify) {
    if (this.disposed||this.pending) return {ok:false,reason:'Редактор сейчас недоступен'};
    const before=this.snapshot(), original={builder:this.builder,revision:this.revision,complete:this.complete,
      confirmed:this.confirmed,focusHint:this.focusHint,lastAddress:this.lastAddress,lastRejection:this.lastRejection,
      addressOverflow:this.addressOverflow,history:this.history.slice(),future:this.future.slice(),journal:this.journal.slice(),
      prefixes:this.prefixes.slice(),metrics:{...this.metrics}};
    try {
      this.spatial=null;
      for (const event of events) {
        if (!['INSERT','FOCUS'].includes(event.type)) throw Error('Недопустимая команда автопилота');
        const view=this.dispatch(event);
        if (view.rejection||view.pending) throw Error(view.rejection?.reason||view.pending.reason||'Неоднозначная операция');
      }
      const view=this.view();
      if (!view.complete||view.drafts.length||view.rollback) throw Error('Операция оставила незавершённые блоки');
      verify?.(view);
      this.history=original.history;
      this.record(before);
      return {ok:true,view};
    } catch (error) {
      const {builder}=original;
      Object.assign(this,before,original,{tree:builder.top.root,tokens:builder.tokens,pending:null});
      return {ok:false,reason:error.message};
    }
  }
  dispose() {
    this.disposed=true;
    this.history=[];this.future=[];this.journal=[];this.prefixes=[];this.patches=[];
    this.tokens=[];this.tree=null;this.builder=null;this.confirmed=null;
    this.semanticTrees=new WeakMap();
  }
}


return {FieldsEditor,dotchinRegistry,projectDotchin};
})();
const module_math_data=(()=>{
  const {FieldsEditor,dotchinRegistry}=module_fields_editor;
  const clone=x=>structuredClone(x),key=x=>JSON.stringify(x),I=n=>['int',String(n)],one=I(1),zero=I(0);
  // Formula rules are compiled from transformations.catalog.json. constraints.json
  // remains the separate source of predicates and domain restrictions.
  const operators={int:1,rat:2,atom:1,add:2,sub:2,mul:2,div:2,neg:1,pow:2,sqrt:1,root:2,abs:1,sin:1,cos:1,tan:1,cot:1,ln:1,log:2,exp:1,factorial:1,asin:1,acos:1,eq:2,neq:2,lt:2,le:2,gt:2,ge:2};
  const aliases={tg:'tan',ctg:'cot',arcsin:'asin',arccos:'acos'},relations={eq:'=',neq:'≠',lt:'<',le:'≤',gt:'>',ge:'≥'},binary={add:'+',sub:'-',mul:'*',div:'/',pow:'^'};
  const freeze=x=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.values(x).forEach(freeze);Object.freeze(x);}return x;};
  const normalizationHandlers=Object.freeze({flatten_associative:'structure',sort_commutative:'structure',exact_rational:'arithmetic',distribute_products:'algebra',collect_like_terms:'algebra',normalize_rational:'algebra',cancel_common_factor:'algebra',normalize_integer_powers:'algebra',normalize_relation:'relation'});
  function declaredMetavariables(catalog){
    const declaration=catalog?.expression_semantics?.metavariables;
    const rows=Array.isArray(declaration)?declaration:String(declaration||'').split(/[—–]/u,1)[0].split(/[,;\s]+/u);
    const names=[...new Set(rows.map(v=>String(v).trim()).filter(v=>/^[A-Za-z]$/u.test(v)))];
    if(!names.length)throw Error('В строковом каталоге не объявлены шаблонные операнды');
    return new Set(names);
  }
  // The format adapter handles only catalog delimiters and notation. Every
  // expression and collection is assembled by the Fields editor's EDIT route.
  const negationOpen='\uE000';
  const logicalPriority=dotchinRegistry.logicalPriority;
  const scalarFunctions={sin:1,cos:1,tan:1,cot:1,tg:1,ctg:1,ln:1,lg:1,log:2,exp:1,sqrt:1,root:2,asin:1,acos:1,arcsin:1,arccos:1,abs:1};
  const setPredicates=MatchinNumericInference.membership;
  function readerRegistry(){
    const base=dotchinRegistry,functions=Object.fromEntries(Object.entries(scalarFunctions).map(([name,arity])=>[name,{arity}]));
    return {...base,functions,units:{},unitPrefixes:{},implicitMultiplication:false,
      groups:{...base.groups,[negationOpen]:')'},catalogueNegation:negationOpen,
      executor:{...base.executor,offers(){
        const frame=this.frame,last=frame.last;
        const offers=base.executor.offers.call(this).filter(offer=>!['function.implicit-call','function.compact-open','function.power-compact'].includes(offer.law));
        const exponent=last?.kind==='binod'&&last.meta.operator==='^'?last.parts.at(-1):null;
        const variable=this.rightmostVariable(exponent||last);
        if(!frame.expecting&&variable&&!variable.meta.indexed){
          const name=variable.parts.find(p=>p.kind==='variable_base'),prefix=dotchin.nodeText(name);
          const accepts=c=>this.R.alphabets.letter(c)&&Object.keys(functions).some(word=>word.startsWith(prefix+c));
          this.offer(offers,'catalogue.function-name',name,'name','имя зарегистрированной функции',accepts,t=>this.fillLeaf(name,t,'name'));
          if(exponent&&Object.hasOwn(functions,prefix))
            this.offer(offers,'variable.call',variable,'argument_list','(',c=>c==='(',t=>this.startCall(frame,variable,t));
        }
        return offers;
      }}};
  }
  function splitRewrite(text){
    if(typeof text!=='string')throw Error('Ожидается строка rewrite');
    const stack=[],pairs={'(':')','[':']','{':'}'};
    let transition=null;
    for(let i=0;i<text.length;i++){
      const token=text[i];
      if(Object.hasOwn(pairs,token))stack.push(pairs[token]);
      else if(')]}'.includes(token)){
        if(stack.pop()!==token)throw Error('Несогласованные скобки в rewrite');
      }else if(!stack.length&&['⇒','⇔'].includes(token)){
        if(transition)throw Error('У rewrite должен быть один корневой разделитель ⇔ или ⇒');
        transition={index:i,connection:token==='⇔'?'equivalence':'implication'};
      }
    }
    if(stack.length||!transition)throw Error('Ожидается корневой разделитель ⇔ или ⇒ с двумя сторонами');
    return [text.slice(0,transition.index),text.slice(transition.index+1),transition.connection];
  }
  function compileFieldsExpression(text,{metavariables,runtime,registry}){
    if(typeof text!=='string'||!text.trim()||text.includes(negationOpen))throw Error('Некорректная строка формулы');
    const source=text.replace(/\s+/gu,'').replace(/¬\(/gu,negationOpen);
    const editor=new FieldsEditor({registry,cache:false});
    try{
      const view=editor.dispatch({type:'INSERT',text:source,origin:'PASTE'});
      if(view.rejection||view.pending||view.drafts.length||view.rollback||!view.complete)
        throw Error('Блоки не собраны в «'+text+'»'+(view.rejection?.char?' у символа «'+view.rejection.char+'»':'')+': '+(view.rejection?.reason||view.pending?.reason||view.obligations.map(x=>x.reason).join('; ')||'незавершённое выражение'));
      const patternize=node=>{
        if(!Array.isArray(node))return node;
        if(node[0]==='atom'){
          const [type,name,indices]=JSON.parse(node[1]);
          if(type==='var'&&!indices.length&&metavariables.has(name))return '$'+name;
        }
        return node.map((child,index)=>index?patternize(child):child);
      };
      return patternize(runtime.toAST(view.expressionTree));
    }finally{editor.dispose();}
  }
  const statement=n=>Array.isArray(n)&&(Object.hasOwn(relations,n[0])||n[0]==='membership'||n[0].startsWith('logic:'));
  function conditionToPredicate(node,recurse=conditionToPredicate){
    const [op,...args]=node;
    if(Object.hasOwn(relations,op))return node;
    if(op==='logic:group')return recurse(args[0]);
    if(op==='membership'&&args[0]==='named'&&Object.hasOwn(setPredicates,args[1])){
      const predicates=args.slice(5).map(value=>[setPredicates[args[1]],value]);
      return predicates.length===1?predicates[0]:['and',...predicates];
    }
    if(op==='logic:¬')return ['not',recurse(args[0])];
    if(['logic:∧','logic:∨','logic:⇒','logic:⇔','logic:⊕'].includes(op)){
      const [a,b]=args.map(value=>recurse(value));
      if(op==='logic:∧')return ['and',a,b];
      if(op==='logic:∨')return ['or',a,b];
      if(op==='logic:⇒')return ['or',['not',a],b];
      if(op==='logic:⇔')return ['or',['and',a,b],['and',['not',a],['not',b]]];
      return ['or',['and',a,['not',b]],['and',['not',a],b]];
    }
    throw Error('Ожидается логическое условие каталога');
  }
  function compileStringRules(catalog,inference,runtime,validateAST,validatePredicate){
    const registry=readerRegistry(),metavariables=declaredMetavariables(catalog),ids=new Set();
    const read=text=>compileFieldsExpression(text,{metavariables,runtime,registry});
    return catalog.rules.map(row=>{
      const id=row?.rule_id;
      try{
        const modes=inference?['inference']:['normalize','manual_only'];
        if(typeof id!=='string'||!id||ids.has(id)||!modes.includes(row.mode))throw Error('Некорректный идентификатор или режим правила');
        ids.add(id);
        const [leftText,rightText,connection]=inference?[row.input,row.output,row.connection]:splitRewrite(row.rewrite);
        if(!['equivalence','implication'].includes(connection))throw Error('Некорректное направление правила');
        const lhs=read(leftText),rhs=read(rightText),isStatement=statement(lhs);
        if(isStatement!==statement(rhs)||(inference||connection==='implication')&&!isStatement)
          throw Error('Несовместимые типы сторон правила');
        if(row.conditions!==null&&typeof row.conditions!=='string')throw Error('Ожидается одна строка условий или null');
        const condition=row.conditions===null?null:read(row.conditions);
        const guards=condition===null?[]:[conditionToPredicate(condition)];
        const left=new Set(),right=new Set(),required=new Set();
        validateAST(lhs,left,isStatement);validateAST(rhs,right,isStatement);
        if(condition)validateAST(condition,new Set(),true);
        guards.forEach(guard=>validatePredicate(guard,required));
        if(row.parameters!==undefined&&(!Array.isArray(row.parameters)||row.parameters.some(name=>!metavariables.has(name))))
          throw Error('Некорректные параметры правила');
        const parameters=(row.parameters||[]).map(name=>'$'+name);
        const inferredParameters=[];
        // L017 3.1.0 binds c from the explicitly submitted right-hand tree.
        // Keep the catalogue spelling and guards, and expose the omission.
        if(!inference&&id==='L017'&&row.mode==='manual_only'&&!row.parameters&&
            !left.has('$c')&&right.has('$c')&&required.has('$c')){
          parameters.push('$c');inferredParameters.push('$c');
        }
        if(new Set(parameters).size!==parameters.length||parameters.some(p=>left.has(p)||!right.has(p))||
          [...right,...required].some(name=>!left.has(name)&&!parameters.includes(name))||
          row.mode==='normalize'&&parameters.length)throw Error('Несвязанные параметры правила');
        return {id,family:row.family,mode:row.mode,connection,kind:isStatement?'statement':'expression',
          lhs,rhs,guards,condition,parameters,inferredParameters,
          source:inference?'inference.catalog.json':'transformations.catalog.json',
          ...(inference?{catalog_input:row.input,catalog_output:row.output}:{catalog_rewrite:row.rewrite}),
          catalog_conditions:row.conditions};
      }catch(error){throw Error('Правило '+(id||'?')+': '+error.message);}
    });
  }
  function compileLegacyExpression(text,{metavariables=new Set(),functions=[],runtime=null}={}){
    if(typeof text!=='string'||!text.trim())throw Error('Пустая строка формулы');
    let sourceText=text.trim();
    // The catalog writes a based logarithm as log_b(x), while EDIT accepts
    // one-argument function calls. Compile each occurrence through a temporary
    // registered function, then project it to the two-argument log AST.
    const basedLogs=new Map();
    const alphaIndex=index=>{let value='',n=index;do{value=String.fromCharCode(97+n%26)+value;n=Math.floor(n/26)-1;}while(n>=0);return value;};
    const reserveBasedLog=(base)=>{const placeholder='matchinlogbase'+alphaIndex(basedLogs.size);basedLogs.set(placeholder,base.trim());return placeholder+'(';};
    sourceText=sourceText.replace(/\blog_\{([^{}]+)\}\s*\(/gu,(_,base)=>reserveBasedLog(base));
    sourceText=sourceText.replace(/\blog_([A-Za-z][A-Za-z0-9]*|\d+)\s*\(/gu,(_,base)=>reserveBasedLog(base));
    const base=module_measurements.registry,baseNames=base.nameRules||{},temporaryFunctions=[...basedLogs.keys()];
    const parserRegistry={...base,nameRules:{...baseNames,
      functions:[...new Set([...(baseNames.functions||[]),...functions,...temporaryFunctions])],
      callRequired:[...new Set([...(baseNames.callRequired||[]),...functions,...temporaryFunctions])]}};
    const editor=new module_8.Editor({registry:parserRegistry});
    try{
      editor.dispatch({type:'INSERT',text:sourceText});
      const view=editor.view();
      if(!view.complete||view.drafts.length||view.rollback)throw Error('Matchin не собрал формулу «'+text+'»: '+(view.obligations||[]).map(x=>x.reason).join('; '));
      if(!runtime?.toAST)throw Error('Не подключён математический runtime Matchin');
      const patternize=n=>{
        if(!Array.isArray(n))return n;
        if(n[0]==='call'&&basedLogs.has(n[1])&&n.length===3){
          const spelling=basedLogs.get(n[1]);
          const baseNode=compileLegacyExpression(spelling,{metavariables,functions,runtime});
          return ['log',baseNode,patternize(n[2])];
        }
        if(n[0]==='atom'){
          try{const identity=JSON.parse(n[1]);if(identity[0]==='var'&&identity[2]?.length===0&&metavariables.has(identity[1]))return '$'+identity[1];}catch{}
        }
        return [n[0],...n.slice(1).map(patternize)];
      };
      return patternize(runtime.toAST(view.expressionTree));
    }finally{editor.dispose();}
  }
  function buildCatalogue(bundle,source,runtime){
    const c=clone(bundle.constraints),catalog=clone(bundle.transformations_catalog),inferenceCatalog=clone(bundle.inference_catalog);
    const legacy=catalog?.schema_version==='1.0.0';
    if(c?.meta?.id!=='math_data.constraints'||c.meta.version!=='0.1.0'||!Array.isArray(c.domain_rules))throw Error('Несовместимый формат math_data/constraints.json');
    if(catalog?.id!=='math_transformation_catalog'||!['1.0.0','3.1.0'].includes(catalog.schema_version)||!Array.isArray(catalog.rules)||catalog.rule_count!==catalog.rules.length)throw Error('Несовместимый строковый каталог преобразований');
    if((!legacy||inferenceCatalog)&&(inferenceCatalog?.id!=='math_inference_catalog'||!['1.1.0','1.2.0'].includes(inferenceCatalog.schema_version)||
      !Array.isArray(inferenceCatalog.rules)||inferenceCatalog.rule_count!==inferenceCatalog.rules.length))throw Error('Несовместимый строковый каталог логических выводов');
    if(!catalog.operator_laws?.properties||catalog.pattern_matching?.mode!=='associative_commutative')throw Error('В каталоге не заданы законы операторов и AC-сопоставление');
    const metas=declaredMetavariables(catalog),predicateArities={defined:1,real:1,rational:1,integer:1,nonnegative_integer:1,positive_integer:1,nonzero:1,positive:1,nonnegative:1,negative:1,le:2,ge:2,lt:2,gt:2,eq:2,neq:2,even:1,odd:1,reduced_rational_exponent:1,even_denominator:1,odd_denominator:1,and:null,or:null,not:1};
    for(const [id,p] of Object.entries(c.predicates||{}))if(!Object.hasOwn(predicateArities,id)||(predicateArities[id]===null?!p.variadic:p.arity!==predicateArities[id]))throw Error('Неизвестный предикат math_data: '+id);
    const ast=(n,variables,allowStatement=false)=>{
      if(typeof n==='string'&&/^\$[A-Za-z][A-Za-z0-9_]*$/.test(n)){variables.add(n);return;}
      if(!Array.isArray(n)||typeof n[0]!=='string')throw Error('Некорректный узел AST каталога');
      const [op,...args]=n;
      if(op==='membership'&&allowStatement){
        const [mode,set,,,count,...members]=args;
        if(mode!=='named'||!Object.hasOwn(setPredicates,set)||count<1||count!==members.length)throw Error('Ожидается принадлежность числовому множеству');
        members.forEach(child=>ast(child,variables));
        return;
      }
      if(op.startsWith('logic:')&&allowStatement){
        const glyph=op.slice(6),unary=['group','¬'].includes(glyph);
        if((!unary&&!Object.hasOwn(logicalPriority,glyph))||args.length!==(unary?1:2)||!args.every(statement))
          throw Error('Некорректная логическая коллекция');
        args.forEach(child=>ast(child,variables,true));
        return;
      }
      if(!Object.hasOwn(operators,op)||operators[op]!==args.length)throw Error('Некорректный оператор или арность AST: '+op);
      if(op==='int'){if(!/^-?\d+$/.test(args[0]))throw Error('Неточное целое в каталоге');return;}
      if(op==='rat'){if(!/^-?\d+$/.test(args[0])||!/^\d+$/.test(args[1])||BigInt(args[1])===0n)throw Error('Неточная дробь в каталоге');return;}
      if(op==='atom'){const [kind,name,indices]=JSON.parse(args[0]);if(kind!=='var'||typeof name!=='string'||!Array.isArray(indices))throw Error('Некорректный символ каталога');return;}
      args.forEach(child=>{if(statement(child))throw Error('Утверждение в скалярной позиции');ast(child,variables);});
    };
    const predicate=(n,vars)=>{if(!Array.isArray(n)||!Object.hasOwn(c.predicates,n[0]))throw Error('Неизвестное условие каталога: '+(n?.[0]||'?'));const p=c.predicates[n[0]];if(!p.variadic&&n.length!==p.arity+1)throw Error('Неверная арность условия каталога: '+n[0]);for(const child of n.slice(1))['and','or','not'].includes(n[0])?predicate(child,vars):ast(child,vars);};
    const legacyCondition=(text,options)=>{
      const set=/^\s*([A-Za-z])\s*∈\s*([RZQ N])\s*$/u.exec(text);
      if(set){const kind={R:'real',Z:'integer',Q:'rational',N:'positive_integer'}[set[2].replace(/\s/g,'')];return [kind,'$'+set[1]];}
      const defined=/^\s*([A-Za-z])\s+определено\s*$/u.exec(text);if(defined)return ['defined','$'+defined[1]];
      const expression=compileLegacyExpression(text,options);
      if(Array.isArray(expression)&&['eq','neq','lt','le','gt','ge'].includes(expression[0]))return expression;
      throw Error('Не удалось разобрать условие правила: '+text);
    };
    const ids=new Set();
    for(const rule of c.domain_rules){if(typeof rule.id!=='string'||ids.has(rule.id)||!Array.isArray(rule.requires))throw Error('Некорректный закон ОДЗ math_data');ids.add(rule.id);const vars=new Set();ast(rule.match,vars);const used=new Set();for(const p of [...(rule.when||[]),...rule.requires])predicate(p,used);if([...used].some(v=>!vars.has(v)))throw Error('Несвязанная переменная закона ОДЗ '+rule.id);}
    ids.clear();
    if(legacy){const rows=new Map();for(const row of catalog.rules){if(!row?.rule_id||ids.has(row.rule_id)||!['normalize','manual_only'].includes(row.mode)||typeof row.lhs!=='string'||typeof row.rhs!=='string')throw Error('Некорректная строковая запись преобразования');ids.add(row.rule_id);rows.set(row.rule_id,row);}
    if(rows.size!==catalog.rule_count)throw Error('Число правил каталога не совпадает с rule_count');}
    const functions=new Set(),functionOps=new Set(['sin','cos','tan','cot','ln','log','exp','sqrt','root','asin','acos']);
    for(const row of catalog.rules){for(const match of (row.lhs+' '+row.rhs).matchAll(/\b(sin|cos|tan|cot|ln|log|exp|sqrt|root|asin|acos)\s*\(/gu))functions.add(match[1]);}
    for(const [alias,canonical] of Object.entries(aliases))if(functions.has(canonical))functions.add(alias);
    const compiled=legacy?[]:compileStringRules(catalog,false,runtime,ast,predicate);
    const inferenceRules=inferenceCatalog?compileStringRules(inferenceCatalog,true,runtime,ast,predicate):[];
    if(legacy)for(const row of catalog.rules){
      const options={metavariables:metas,functions:[...functions],runtime};
      let lhs,rhs;try{lhs=compileLegacyExpression(row.lhs,options);rhs=compileLegacyExpression(row.rhs,options);}catch(error){throw Error('Правило '+row.rule_id+': '+error.message);}
      const parameters=(row.parameters||[]).map(name=>name.startsWith('$')?name:'$'+name);
      const guards=(row.conditions||[]).map(condition=>{try{return legacyCondition(condition,options);}catch(error){throw Error('Правило '+row.rule_id+', условие «'+condition+'»: '+error.message);}});
      const rule={id:row.rule_id,family:row.family,mode:row.mode,connection:'equivalence',lhs,rhs,guards,parameters,source:'transformations.catalog.json',catalog_expression:row.expression||null,catalog_rewrite:row.rewrite||null};
      const left=new Set(),used=new Set();ast(lhs,left);ast(rhs,used);for(const guard of guards)predicate(guard,used);for(const parameter of parameters){if(!/^\$[A-Za-z]$/.test(parameter))throw Error('Неверный параметр '+parameter+' в '+row.rule_id);left.add(parameter);}
      if([...used].some(v=>!left.has(v))||rule.mode==='normalize'&&parameters.length)throw Error('Несвязанные параметры правила '+row.rule_id);
      compiled.push(rule);
    }
    const strategies=catalog.normalization_strategies||[
      {id:'N001',family:'structure',handler:'flatten_associative'},{id:'N002',family:'structure',handler:'sort_commutative'},
      {id:'N003',family:'arithmetic',handler:'exact_rational'},{id:'N004',family:'polynomial',handler:'distribute_products'},
      {id:'N005',family:'polynomial',handler:'collect_like_terms'},{id:'N006',family:'rational',handler:'normalize_rational'},
      {id:'N007',family:'rational',handler:'cancel_common_factor'},{id:'N008',family:'powers',handler:'normalize_integer_powers'},
      {id:'N009',family:'relations',handler:'normalize_relation'}];
    for(const strategy of strategies)if(!Object.hasOwn(normalizationHandlers,strategy.handler))throw Error('Неизвестная стратегия нормализации '+strategy.handler);
    const limits=catalog.normalization_policy?.limits||{max_states:512,max_transitions:2048,max_depth:40};
    if(!['max_states','max_transitions','max_depth'].every(n=>Number.isSafeInteger(limits[n])&&limits[n]>0))throw Error('Не заданы пределы нормализации в каталоге');
    const operatorLaws={properties:{}};for(const [op,properties] of Object.entries(catalog.operator_laws.properties)){
      if(!Object.hasOwn(operators,op)||!Array.isArray(properties)||properties.some(value=>!['associative','commutative'].includes(value)))throw Error('Некорректные законы оператора в каталоге: '+op);
      operatorLaws.properties[op]=[...new Set(properties)];
    }
    if(!['add','mul'].every(op=>operatorLaws.properties[op]?.includes('associative')&&operatorLaws.properties[op]?.includes('commutative')))throw Error('Для скалярной алгебры не заданы AC-законы суммы и произведения');
    const scan=n=>{if(!Array.isArray(n))return;if(functionOps.has(n[0]))functions.add(n[0]);n.slice(1).forEach(scan);};for(const rule of compiled){scan(rule.lhs);scan(rule.rhs);rule.guards.forEach(scan);}
    const transformations={meta:{id:'math_data.transformations',version:catalog.schema_version,default_number_domain:catalog.default_number_domain||'R'},rules:compiled,normalization_strategies:strategies,normalization_policy:{limits}};
    const specificity=n=>typeof n==='string'&&n.startsWith('$')?0:Array.isArray(n)?1+n.slice(1).reduce((sum,child)=>sum+specificity(child),0):1;
    const automatic=compiled.filter(rule=>rule.mode==='normalize'&&rule.connection==='equivalence').sort((a,b)=>specificity(b.lhs)-specificity(a.lhs));
    return freeze({source,functions:[...functions],constraints:c,transformations,
      inference:inferenceCatalog?{id:inferenceCatalog.id,schema_version:inferenceCatalog.schema_version,rule_count:inferenceRules.length,
        rules:inferenceRules,byId:Object.fromEntries(inferenceRules.map(rule=>[rule.id,rule])),
        numericMembership:MatchinNumericInference.compile(inferenceRules,conditionToPredicate)}:null,
      operatorLaws,patternMatching:catalog.pattern_matching,normalizationHandlers,compiledRuleIds:compiled.map(rule=>rule.id),catalogue:{id:catalog.id,schema_version:catalog.schema_version,rule_count:catalog.rule_count},automatic,manual:compiled.filter(rule=>rule.mode==='manual_only'&&rule.connection==='equivalence'),limits:{max_states:Math.min(limits.max_states,512),max_transitions:Math.min(limits.max_transitions,2048),max_depth:Math.min(limits.max_depth,40)}});
  }
  function createRuntime(bridge){
    const empty=()=>({components:[],conditions:[],pending:false,impossible:false,unsupported:[]}),unitTree=()=>({kind:'number',children:[{kind:'integer',value:'1',children:[]}]});
    const catalogue=options=>options?.mathCatalogue||options?.physicsSession?.catalogue?.math||bridge.catalogue();
    function toAST(n){
      if(!n)return ['call','hole'];const cs=n.children||[];
      if(n.kind==='expression'&&cs.length===1)return toAST(cs[0]);
      if(n.kind==='quantity')return toAST(bridge.units(n));
      if(n.kind==='number'||n.kind==='integer'){try{const a=bridge.algebra(),v=a.value(a.expression(n));if(v)return v.d===1n?I(v.n):['rat',String(v.n),String(v.d)];}catch{}return ['call','number'];}
      if(n.kind==='variable')return ['atom',key(['var',cs[0].value.normalize('NFC'),cs.find(c=>c.kind==='index_list')?.items.map(i=>i.value.normalize('NFC'))||[]])];
      if(n.dotchinQuantity||n.registration?.dotchin){
        return toAST(module_registry_expansion.scalar(n,{constants:false}).tree);
      }
      if(n.kind==='relation'&&n.operator==='∈'){
        const [members,set]=cs;
        return ['membership',set?.mode,set?.value,set?.includeStart,set?.includeEnd,
          members?.children.length,...cs.flatMap(c=>(c.children||[]).map(toAST))];
      }
      if(n.kind==='unit_atom')return ['atom',key(['unit',n.unitId])];
      if(n.kind==='binod')return [{'+':'add','-':'sub','*':'mul','/':'div','^':'pow'}[n.operator]||'call',...cs.map(toAST)];
      if(n.kind==='collection')return [n.grouped?'logic:group':'logic:'+n.operator,...cs.map(toAST)];
      if(n.kind==='relation')return [Object.keys(relations).find(k=>relations[k]===n.operator)||'call',...cs.map(toAST)];
      if(n.kind==='unod'){const a=toAST(cs[0]);if(['-','−'].includes(n.operator))return ['neg',a];if(n.operator==='+')return a;if(n.operator==='√')return ['sqrt',a];if(n.operator==='!')return ['factorial',a];if(n.operator==='|')return ['abs',a];}
      if(n.kind==='function'){let name=cs.find(c=>c.kind==='function_name')?.value,args=(cs.find(c=>c.kind==='argument_list')?.children||[]).map(toAST);name=aliases[name]||name;if(name==='lg'&&args.length===1)return ['log',I(10),...args];if(name==='log'&&args.length===2)return ['log',args[1],args[0]];return Object.hasOwn(operators,name)?[name,...args]:['call',name,...args];}
      return ['call','structural:'+key(n)];
    }
    function fromAST(n){
      const op=n[0],args=n.slice(1);const num=s=>s.startsWith('-')?{kind:'unod',position:'prefix',operator:'−',children:[num(s.slice(1))]}:{kind:'number',children:[{kind:'integer',value:s,children:[]}]};
      if(op==='int')return num(n[1]);if(op==='rat')return {kind:'binod',operator:'/',children:[num(n[1]),num(n[2])]};
      if(op==='atom'){const a=JSON.parse(n[1]);return a[0]==='unit'?{kind:'unit_atom',unitId:a[1],children:[]}:{kind:'variable',children:[{kind:'variable_base',value:a[1],children:[]},...(a[2]?.length?[{kind:'index_list',items:a[2].map(value=>({value})),children:[]}]:[])]};}
      if(op==='call')return {kind:'function',children:[{kind:'function_name',value:n[1],children:[]},{kind:'argument_list',children:n.slice(2).map(fromAST)}]};
      if(op==='log'&&args.length===2)return {kind:'function',children:[{kind:'function_name',value:'log',children:[]},{kind:'argument_list',children:[fromAST(args[1]),fromAST(args[0])]}]};
      if(Object.hasOwn(binary,op))return {kind:'binod',operator:binary[op],children:args.map(fromAST)};
      if(Object.hasOwn(relations,op))return {kind:'relation',operator:relations[op],children:args.map(fromAST)};
      if(op==='membership'){
        const [mode,value,includeStart,includeEnd,count,...items]=args;
        return {kind:'relation',operator:'∈',children:[
          {kind:'argument_list',children:items.slice(0,count).map(fromAST)},
          {kind:'domain',mode,value,includeStart,includeEnd,children:items.slice(count).map(fromAST)}
        ]};
      }
      if(op.startsWith('logic:')){
        const glyph=op.slice(6);
        return {kind:'collection',...(glyph==='group'?{grouped:true}:{operator:glyph}),children:args.map(fromAST)};
      }
      if(['neg','abs','sqrt','factorial'].includes(op))return {kind:'unod',operator:{neg:'−',abs:'|',sqrt:'√',factorial:'!'}[op],position:op==='abs'?'circumfix':op==='factorial'?'postfix':'prefix',children:args.map(fromAST)};
      return {kind:'function',children:[{kind:'function_name',value:op,children:[]},{kind:'argument_list',children:args.map(fromAST)}]};
    }
    const isNumber=n=>Array.isArray(n)&&['int','rat'].includes(n[0]);
    function numeric(n){
      if(!Array.isArray(n))return null;if(n[0]==='int')return {n:BigInt(n[1]),d:1n};if(n[0]==='rat')return {n:BigInt(n[1]),d:BigInt(n[2])};
      const args=n.slice(1).map(numeric);if(args.some(a=>!a))return null;
      if(['sin','tan'].includes(n[0])&&args.length===1&&args[0].n===0n)return {n:0n,d:1n};
      if(['cos','exp'].includes(n[0])&&args.length===1&&args[0].n===0n)return {n:1n,d:1n};
      if(n[0]==='ln'&&args.length===1&&args[0].n===args[0].d)return {n:0n,d:1n};
      if(n[0]==='log'&&args.length===2&&args[0].n>0n&&args[0].n!==args[0].d&&args[1].n===args[1].d)return {n:0n,d:1n};
      try{const a=bridge.algebra();return a.value(a.expression(fromAST(n)));}catch{return null;}
    }
    function constant(tree){const v=numeric(toAST(tree));return v?(v.d===1n?fromAST(I(v.n)):fromAST(['rat',String(v.n),String(v.d)])):null;}
    const substitute=(n,b)=>typeof n==='string'&&n.startsWith('$')?clone(b.get(n)):Array.isArray(n)?n.map((v,i)=>i?substitute(v,b):v):n;
    function flattenOperator(n,operator,out=[]){if(Array.isArray(n)&&n[0]===operator)n.slice(1).forEach(v=>flattenOperator(v,operator,out));else out.push(n);return out;}
    const foldOperator=(operator,terms)=>terms.slice(1).reduce((a,b)=>[operator,a,b],terms[0]);
    function combinations(items,size,start=0,prefix=[],out=[],budget=null){
      if(out.length>=128){if(budget)budget.limited=true;return out;}
      if(prefix.length===size){out.push(prefix.slice());return out;}
      for(let i=start;i<=items.length-(size-prefix.length);i++){prefix.push(i);combinations(items,size,i+1,prefix,out,budget);prefix.pop();if(out.length>=128){if(budget)budget.limited=true;break;}}
      return out;
    }
    function scalarRealSafe(node,context={}){
      const cat=context.mathCatalogue||catalogue(context);
      if(!cat||cat.transformations?.meta?.default_number_domain&&cat.transformations.meta.default_number_domain!=='R')return false;
      const rows=[...(context.initialPhysics?.rows||[]),...(context.comparisonRows||[]),...(context.resolvedCandidateRows||[]),...(context.quantityRows||[])];let safe=true;
      const visit=n=>{if(!Array.isArray(n)||!safe)return;if(n[0]==='atom'){
        try{const identity=JSON.parse(n[1]);if(identity[0]==='var'){
          const row=rows.find(r=>r.symbol===identity[1]||identity[1].startsWith(r.symbol+'〔'));
          const kind=row?.selection?.math_kind?.[0];if(row&&!row.ordinary&&kind&&kind!=='scalar')safe=false;
        }}catch{safe=false;}
        return;
      }n.slice(1).forEach(visit);};visit(node);return safe;
    }
    function matches(pattern,value,bindings=new Map(),budget={work:0,limited:false},context=null,allowAC=true){
      if(++budget.work>10000){budget.limited=true;return [];}
      if(typeof pattern==='string'&&pattern.startsWith('$')){const old=bindings.get(pattern);return old&&key(old)!==key(value)?[]:[new Map([...bindings,[pattern,value]])];}
      if(!Array.isArray(pattern)||!Array.isArray(value)||pattern[0]!==value[0])return [];
      if(['int','rat','atom'].includes(pattern[0]))return key(pattern)===key(value)?[bindings]:[];
      const cat=context?.mathCatalogue||catalogue(context||{}),op=pattern[0],properties=cat?.operatorLaws?.properties?.[op]||[];
      if(allowAC&&cat?.patternMatching?.mode==='associative_commutative'&&properties.includes('associative')&&scalarRealSafe(value,context)){
        const pTerms=flattenOperator(pattern,op),vTerms=flattenOperator(value,op),commutative=properties.includes('commutative');
        if(vTerms.length>=pTerms.length){
          const results=[];
          const assign=(index,remaining,current)=>{
            if(results.length>=32||budget.work>10000)return;
            if(index===pTerms.length){if(!remaining.length)results.push(current);return;}
            const minRemain=pTerms.length-index-1,maxSize=remaining.length-minRemain;
            for(let size=1;size<=maxSize&&results.length<32;size++){
              const picks=commutative?combinations(remaining,size,0,[],[],budget):[Array.from({length:size},(_,i)=>i)];
              for(const pick of picks){if(++budget.work>10000||results.length>=32)break;
                const selected=pick.map(i=>remaining[i]),rest=remaining.filter((_,i)=>!pick.includes(i));
                let terms=selected.map(i=>vTerms[i]);if(commutative)terms.sort((a,b)=>key(a).localeCompare(key(b)));
                const candidate=terms.length===1?terms[0]:foldOperator(op,terms);
                const variants=matches(pTerms[index],candidate,current,budget,context,false);
                for(const variant of variants)assign(index+1,rest,variant);
              }
            }
          };
          assign(0,vTerms.map((_,i)=>i),bindings);if(results.length>=32)budget.limited=true;if(results.length)return results;
        }
      }
      // Every non-AC operator keeps its declared AST arity and operand order.
      if(pattern.length!==value.length)return [];
      let variants=[bindings];
      for(let i=1;i<pattern.length;i++){
        variants=variants.flatMap(b=>matches(pattern[i],value[i],b,budget,context)).slice(0,32);
        if(variants.length>=32)budget.limited=true;
        if(!variants.length)break;
      }
      return variants.slice(0,32);
    }
    function primitiveConditions(predicate,source,record){
      const [op,a,b]=predicate,expr=()=>fromAST(a),condition=(relation,bound=zero)=>({expression:expr(),bound:fromAST(bound),relation,source,registryConstraint:record});
      if(op==='and')return predicate.slice(1).flatMap(p=>primitiveConditions(p,source,record));
      if(op==='nonnegative_integer')return [condition('integer'),condition('≥')];
      if(op==='positive_integer')return [condition('integer'),condition('≥',one)];
      const relation={real:'real',rational:'rational',integer:'integer',nonzero:'≠',positive:'>',nonnegative:'≥',negative:'<',le:'≤',ge:'≥',lt:'<',gt:'>',eq:'=',neq:'≠'}[op];
      return relation?[condition(relation,b||zero)]:null;
    }
    function numericPredicate(p){
      const op=p[0],a=numeric(p[1]),b=p.length>2?numeric(p[2]):null;if(!a)return null;
      const sign=v=>v.n===0n?0:v.n>0n?1:-1,integer=a.d===1n;
      if(['real','rational','reduced_rational_exponent'].includes(op))return true;
      if(op==='integer')return integer;if(op==='positive_integer')return integer&&a.n>0n;if(op==='nonnegative_integer')return integer&&a.n>=0n;
      if(op==='even')return integer&&a.n%2n===0n;if(op==='odd')return integer&&a.n%2n!==0n;
      if(op==='even_denominator')return a.d%2n===0n;if(op==='odd_denominator')return a.d%2n!==0n;
      if(op==='nonzero')return a.n!==0n;if(op==='positive')return a.n>0n;if(op==='nonnegative')return a.n>=0n;if(op==='negative')return a.n<0n;
      if(b){const s=sign({n:a.n*b.d-b.n*a.d});return {eq:s===0,neq:s!==0,lt:s<0,le:s<=0,gt:s>0,ge:s>=0}[op]??null;}return null;
    }
    function conditionPredicate(row){
      if(row.relation==='predicate')return row.registryConstraint.predicate;
      const op={real:'real',rational:'rational',integer:'integer','≠':'neq','=':'eq','<':'lt','>':'gt','≤':'le','≥':'ge'}[row.relation];
      return op?[op,toAST(row.expression),...(['real','rational','integer'].includes(op)?[]:[toAST(row.bound)])]:null;
    }
    function predicateRow(expression,predicate,source,record={}){
      return {expression,relation:'predicate',bound:fromAST(zero),source,registryConstraint:{...record,predicate}};
    }
    function membershipConditions(tree){
      return MatchinNumericInference.assertions(tree,toAST,(fact,member,relation_id)=>{
        const source='set-membership',record={relation_id,predicate:fact};
        return fact[0]==='not'?[predicateRow(member,fact,source,record)]:primitiveConditions(fact,source,record);
      });
    }
    function prove(p,context,depth=0,active=new Set()){
      const id=key(p);
      if(depth>32||active.has(id))return null;
      active.add(id);
      try{return provePredicate(p,context,depth,active);}
      finally{active.delete(id);}
    }
    function provePredicate(p,context,depth,active){
      const [op,a,b]=p,again=x=>prove(x,context,depth+1,active);
      const conclude=(result,evidence)=>{
        if(context.inferenceTrace&&context.inferenceTrace.length<512)
          context.inferenceTrace.push({goal:p,result:result===true?'established':result===false?'refuted':'unconfirmed',...evidence});
        return result;
      };
      if(op==='and'){const values=p.slice(1).map(again);return values.includes(false)?false:values.every(v=>v===true)?true:null;}
      if(op==='or'){const values=p.slice(1).map(again);return values.includes(true)?true:values.every(v=>v===false)?false:null;}
      if(op==='not'){const v=again(p[1]);return v===null?null:!v;}
      const domain=context.domain||empty();
      if(domain.pending||domain.impossible||domain.unsupported?.length)return null;
      const membershipGoal=MatchinNumericInference.predicates.has(op);
      const hasAtom=n=>Array.isArray(n)&&(n[0]==='atom'||n.slice(1).some(hasAtom));
      const direct=membershipGoal&&hasAtom(a)?null:numericPredicate(p);
      if(direct!==null&&direct!==undefined)return membershipGoal?conclude(direct,{source:'exact-scalar'}):direct;
      const cat=catalogue(context);
      if(membershipGoal&&!scalarRealSafe(a,context))return conclude(null,{source:'scalar-domain'});
      if(membershipGoal||['gt','ge','neq','positive','nonnegative','nonzero'].includes(op)){
        const primitive={positive:'gt',nonnegative:'ge',nonzero:'neq'}[op];
        const facts=domain.conditions||[];
        const fact=MatchinNumericInference.fromFacts(primitive?[primitive,a,zero]:p,facts,conditionPredicate);
        if(fact)return conclude(fact.result,{source:fact.source,fact:fact.fact});
        if(scalarRealSafe(a,context)){
          const inference=MatchinNumericInference.infer(p,cat?.inference?.numericMembership,
            (pattern,target)=>matches(pattern,target,new Map(),{work:0,limited:false},context,false),substitute,again);
          if(inference)return conclude(true,{rule:inference.rule,premises:inference.premises});
        }
      }
      if(op==='defined'||op==='real'){
        if(op==='real'){
          const rows=[...(context.initialPhysics?.rows||[]),...(context.comparisonRows||[]),...(context.resolvedCandidateRows||[]),...(context.quantityRows||[])];
          const complex=new Set(rows.filter(r=>r.selection?.math_kind?.[0]==='complex'&&!r.ordinary).map(r=>r.symbol+'〔'+[r.selection.quantity_id,r.selection.name_id,r.selection.role].join('/')+'〕'));
          const nonreal=n=>Array.isArray(n)&&(n[0]==='atom'?complex.has(JSON.parse(n[1])[1]):n.slice(1).some(nonreal));
          if(nonreal(a))return a[0]==='atom'?false:null;
        }
        if(a[0]==='call')return null;
        const declared=requirements(fromAST(a),{...context,proofDepth:depth,activeGoals:active}),required={...empty(),conditions:declared.conditions,unsupported:declared.unsupported};
        if(declared.unsupported.length)return null;
        const obligation=bridge.derive(fromAST(a),{...context,skipMathData:true,inheritedRestrictions:required});
        const included=bridge.includes(domain,obligation,context).ok?true:null;
        return op==='real'?conclude(included,{source:'real-definedness'}):included;
      }
      if(op==='integer'||op==='rational')return conclude(null,{source:'membership'});
      if(['reduced_rational_exponent','even_denominator','odd_denominator','even','odd'].includes(op))return null;
      const atZero=numeric(p[2])?.n===0n,zeroPredicate={neq:'nonzero',gt:'positive',ge:'nonnegative',lt:'negative'}[op];if(atZero&&zeroPredicate)return again([zeroPredicate,a]);
      if(op==='nonzero'&&a[0]==='ln'&&again(['positive',a[1]])===true&&again(['neq',a[1],one])===true)return true;
      if(op==='nonzero'&&a[0]==='exp'&&again(['real',a[1]])===true)return true;
      if(a[0]==='neg'){
        if(op==='positive')return again(['negative',a[1]]);
        if(op==='negative')return again(['positive',a[1]]);
        if(op==='nonzero')return again(['nonzero',a[1]]);
        if(op==='nonnegative')return again(['le',a[1],zero]);
        if(['eq','neq'].includes(op)&&numeric(b)?.n===0n)return again([op,a[1],zero]);
      }
      if(['mul','div'].includes(a[0])&&['positive','negative','nonnegative','nonzero'].includes(op)){
        const x=a[1],y=a[2];
        if(op==='nonzero'&&again(['nonzero',x])===true&&again(['nonzero',y])===true)return true;
        const xp=again(['positive',x]),yp=again(['positive',y]),xn=again(['negative',x]),yn=again(['negative',y]);
        if(['positive','nonnegative'].includes(op)&&(xp===true&&yp===true||xn===true&&yn===true))return true;
        if(op==='negative'&&(xp===true&&yn===true||xn===true&&yp===true))return true;
        if(op==='nonnegative'&&a[0]==='mul'&&again(['nonnegative',x])===true&&again(['nonnegative',y])===true)return true;
      }
      if(op==='positive_integer')return conclude(again(['and',['integer',a],['ge',a,one]]),{source:'integer-lower-bound'});
      if(op==='nonnegative_integer')return again(['and',['integer',a],['nonnegative',a]]);
      if(op==='nonnegative'&&['abs','sqrt'].includes(a[0])&&again(['defined',a])===true)return true;
      if(op==='positive'&&a[0]==='exp'&&again(['real',a[1]])===true)return true;
      if(op==='nonnegative'&&a[0]==='pow'){const n=numeric(a[2]);if(n?.d===1n&&n.n>0n&&n.n%2n===0n&&again(['real',a[1]])===true)return true;}
      if(op==='positive'&&a[0]==='pow'&&again(['nonnegative',a])===true&&again(['nonzero',a[1]])===true)return true;
      const conditions=primitiveConditions(p,'math_data:guard',null);if(!conditions)return null;
      const target=bridge.derive(unitTree(),{...context,skipMathData:true,inheritedRestrictions:{...empty(),conditions}});
      if(bridge.includes(domain,target,context).ok)return true;
      const opposite={nonzero:'eq',positive:'le',nonnegative:'lt',negative:'ge',eq:'neq',neq:'eq',lt:'ge',le:'gt',gt:'le',ge:'lt'}[op];
      if(opposite){const oppositeConditions=primitiveConditions([opposite,a,p[2]||zero],'math_data:guard',null),other=bridge.derive(unitTree(),{...context,skipMathData:true,inheritedRestrictions:{...empty(),conditions:oppositeConditions}});if(bridge.includes(domain,other,context).ok)return false;}
      return null;
    }
    function requirements(tree,options={},root=toAST(tree)){
      const cat=catalogue(options),conditions=[],unsupported=[];if(!cat)return {conditions,unsupported};
      const context={...options,domain:options.domain||options.inheritedRestrictions||empty(),mathCatalogue:cat};
      const establish=p=>prove(p,context,options.proofDepth||0,options.activeGoals);
      const positiveFacts=new Set(),zeroFacts=new Set();
      const knownPositive=n=>positiveFacts.has(key(n))||establish(['positive',n])===true;
      const knownZero=n=>zeroFacts.has(key(n))||establish(['eq',n,zero])===true;
      const knownNonzero=n=>knownPositive(n)||establish(['nonzero',n])===true;
      const knownNegative=n=>establish(['negative',n])===true;
      const addCondition=(n,relation,source)=>{
        const expression=fromAST(n),id=key([n,relation,zero]);
        if(conditions.some(c=>key([toAST(c.expression),c.relation,zero])===id))return;
        conditions.push({expression,relation,bound:0,source});
      }
      function requirePower(power,predicate,caseId){
        if(establish(predicate)===true)return;
        conditions.push(predicateRow(fromAST(power),predicate,'math_data:'+caseId));
      }
      function symbolicPower(power){
        if(power[0]!=='pow'||numeric(power[2])!==null)return false;
        const [,base,exponent]=power;
        const exponentPositive=['positive',exponent];
        const baseNonzero=['nonzero',base];
        if(knownPositive(base)){
          positiveFacts.add(key(power));
        }else if(knownZero(base)){
          addCondition(exponent,'>','math_data:zero-base-power');
          zeroFacts.add(key(power));
        }else if(establish(['integer',exponent])===true){
          if(!knownNonzero(base)&&!knownNegative(base)){
            const positive=establish(exponentPositive);
            if(positive===false)addCondition(base,'≠','math_data:symbolic-integer-power');
            else if(positive!==true)requirePower(power,['or',baseNonzero,exponentPositive],'symbolic-integer-power');
          }
        }else{
          const negativeBranch=['or',['integer',exponent],
            ['and',['reduced_rational_exponent',exponent],['odd_denominator',exponent]]];
          // Unsettled branches remain obligations instead of assuming a sign or a set.
          const admissible=knownNegative(base)?negativeBranch:['or',['positive',base],
            ['and',['eq',base,zero],exponentPositive],['and',['negative',base],negativeBranch]];
          requirePower(power,admissible,'symbolic-real-power');
        }
        return true;
      }
      function visit(n){
        if(['atom','int','rat'].includes(n[0]))return;
        if(n[0]==='call'){unsupported.push('Не задано ОДЗ функции '+n[1]);for(const child of n.slice(2))if(Array.isArray(child))visit(child);return;}
        if(['logic:∨','logic:⊕','logic:⇒','logic:⇔'].includes(n[0])){
          const branches=n.slice(1).map(branch=>requirements(null,options,branch));
          if(branches.some(branch=>branch.unsupported.length||branch.conditions.some(row=>establish(conditionPredicate(row))!==true)))
            unsupported.push('ОДЗ условной ветви требует отдельной проверки');
          return;
        }
        // Visit operands first: a nested power can establish that its result is
        // positive (e.g. a>0 => a^b>0), which the containing power can reuse.
        for(const child of n.slice(1))if(Array.isArray(child))visit(child);
        const handledSymbolicPower=symbolicPower(n);
        for(const rule of cat.constraints.domain_rules){
          if(handledSymbolicPower&&rule.match?.[0]==='pow')continue;
          const matchBudget={work:0,limited:false},bindings=matches(rule.match,n,new Map(),matchBudget,context);
          if(matchBudget.limited)unsupported.push('Ограничен поиск условия ОДЗ '+rule.id);
          for(const binding of bindings){
            const when=establish(['and',...(rule.when||[]).map(p=>substitute(p,binding))]);
            if(when===false)continue;
            const needed=rule.requires.map(p=>substitute(p,binding));
            if(when===null){if(needed.some(p=>establish(p)!==true))unsupported.push('Не установлено условие ОДЗ '+rule.id);continue;}
            for(const p of needed){const record={rule_id:rule.id,predicate:p,source_revision:cat.source.fileRevisions?.constraints||cat.source.revision},rows=primitiveConditions(p,rule.id==='division'?'denominator':'math_data:'+rule.id,record);if(rows)conditions.push(...rows);else unsupported.push('Не поддержано условие ОДЗ '+rule.id);}
          }
        }
      }
      visit(root);return {conditions,unsupported:[...new Set(unsupported)]};
    }
    function fromAlgebra(n){
      const op=n[0];if(op==='num')return n[2]==='1'?I(n[1]):['rat',n[1],n[2]];
      if(op==='var'||op==='unit')return ['atom',key(n)];
      if(op==='pow'&&n[2]?.[0]==='num'&&n[2][1]==='1'&&n[2][2]==='2')return ['sqrt',fromAlgebra(n[1])];
      if(op==='function:log')return ['log',fromAlgebra(n[2]),fromAlgebra(n[1])];
      if(op.startsWith('function:'))return [aliases[op.slice(9)]||op.slice(9),...n.slice(1).map(fromAlgebra)];
      if(['add','mul'].includes(op)){
        let values=n.slice(1).map(fromAlgebra);
        if(op==='mul'&&values[0]?.[0]==='int'&&values[0][1]==='-1')return ['neg',values.slice(1).reduce((a,b)=>['mul',a,b])];
        return values.reduce((a,b)=>[op,a,b]);
      }
      if(op==='unary:prefix:−'||op==='unary:prefix:-')return ['neg',fromAlgebra(n[1])];
      return [op,...n.slice(1).map(fromAlgebra)];
    }
    function canonical(n,options){
      if(['atom','int','rat'].includes(n[0]))return n;
      const node=[n[0],...n.slice(1).map(x=>Array.isArray(x)?canonical(x,options):x)],v=numeric(node);
      if(v)return v.d===1n?I(v.n):['rat',String(v.n),String(v.d)];
      if(Object.hasOwn(relations,node[0])||node[0]==='call')return node;
      try{const a=bridge.algebra(options);return fromAlgebra(a.tree(a.expression(fromAST(node))));}catch{return node;}
    }
    function compare(reference,candidate,target,options={}){
      const cat=catalogue(options),base={id:'trees',implemented:true,ok:false,status:'unknown',mode:'math-registry'};if(!cat)return {...base,reason:'math_data ещё не загружен'};
      const context={...options,domain:options.initialDomain||empty(),mathCatalogue:cat};
      if(context.domain.impossible||context.domain.pending||context.domain.unsupported?.length)return {...base,reason:'Исходная область нормализации пуста или ещё не установлена'};
      const proof={source_revision:cat.source.revision,strategies:cat.transformations.normalization_strategies.map(r=>r.id),rule_ids:[],guards:[],unknown_guards:[],autoODZ_guards:[],states:0,transitions:0,limited:false,domain_key:key((context.domain.conditions||[]).map(c=>c.canonical).sort())};
      const directA=toAST(reference),directB=toAST(candidate);
      const match=(pattern,value,bindings=new Map())=>{const budget={work:0,limited:false},found=matches(pattern,value,bindings,budget,context);if(budget.limited)proof.limited=true;return found;};
      const proveRuleGuard=p=>{
        const original=prove(p,context);
        if(original!==null||options.autoODZ===false||!options.candidateDomain||MatchinNumericInference.containsMembership(p))return original;
        const narrowed=prove(p,{...context,domain:options.candidateDomain});
        if(narrowed===true){if(!proof.autoODZ_guards.some(existing=>key(existing)===key(p)))proof.autoODZ_guards.push(p);return true;}
        return original;
      };
      for(const rule of cat.manual)for(const first of match(rule.lhs,directA))for(const binding of match(rule.rhs,directB,first)){
        const guards=(rule.guards||[]).map(p=>substitute(p,binding));if(guards.every(p=>proveRuleGuard(p)===true))return {...base,ok:true,status:'match',reason:'Явное преобразование подтверждено math_data',proof:{...proof,manual:true,rule_ids:[rule.id],guards}};
      }
      const fingerprint=n=>{try{const a=bridge.algebra(options);return key(a.singleTree(a.form(fromAST(n),target)));}catch{return key(n);}};
      // Evaluate a registered guarded whole-relation rewrite before generic
      // graph exploration. This is the same rule, same canonical fingerprint,
      // and same domain prover as the normal graph; it is not an independent
      // physical-law or numeric-verdict route. Avoid a traversal budget being
      // consumed by unrelated scalar identities before a direct proof is tried.
      const expected=fingerprint(canonical(directB,options));
      for(const rule of cat.automatic)for(const binding of match(rule.lhs,directA)){
        const guards=(rule.guards||[]).map(p=>substitute(p,binding)),checks=guards.map(proveRuleGuard);
        if(!checks.every(v=>v===true)){
          if(checks.includes(null)&&proof.unknown_guards.length<64)proof.unknown_guards.push({rule_id:rule.id,guards,results:checks});
          continue;
        }
        const next=canonical(substitute(rule.rhs,binding),options);
        if(fingerprint(next)===expected){
          proof.rule_ids=[rule.id];proof.guards=guards;proof.transitions=1;proof.states=2;
          return {...base,ok:true,status:'match',reason:proof.autoODZ_guards.length?'Зарегистрированное преобразование подтверждено после сужения Авто-ОДЗ':'Зарегистрированное преобразование подтверждено на переданной рабочей ОДЗ',proof};
        }
      }
      const queue=[],seen=[new Map(),new Map()],limits=cat.limits;
      const add=(node,side,path=[],guards=[],depth=0)=>{
        const normalized=canonical(node,options),id=fingerprint(normalized);if(seen[side].has(id))return null;
        const record={node:normalized,side,path,guards,depth};seen[side].set(id,record);proof.states++;
        const opposite=seen[1-side].get(id);if(opposite){proof.rule_ids=[...new Set([...path,...opposite.path])];proof.guards=[...guards,...opposite.guards];return {...base,ok:true,status:'match',reason:'Деревья совпали после преобразований math_data',proof};}
        queue.push(record);return null;
      };
      let result=add(directA,0)||add(directB,1);if(result)return result;
      const rewrite=(root,path,replacement)=>!path.length?replacement:root.map((c,i)=>i===path[0]?rewrite(c,path.slice(1),replacement):c);
      for(let cursor=0;cursor<queue.length;cursor++){
        const state=queue[cursor];if(state.depth>=limits.max_depth){proof.limited=true;continue;}
        const positions=[];const walk=(n,path=[])=>{if(!Array.isArray(n)||['atom','int','rat'].includes(n[0]))return;positions.push([n,path]);n.slice(1).forEach((c,i)=>{if(Array.isArray(c))walk(c,[...path,i+1]);});};walk(state.node);
        for(const [node,path] of positions)for(const rule of cat.automatic){
          const candidates=[{node,remaining:[]}],laws=cat.operatorLaws?.properties?.[node[0]]||[];
          if(rule.lhs[0]===node[0]&&laws.includes('associative')&&laws.includes('commutative')&&scalarRealSafe(node,context)){
            const terms=flattenOperator(node,node[0]),minimum=flattenOperator(rule.lhs,node[0]).length,subsetBudget={work:0,limited:false};
            if(terms.length>minimum)for(let size=minimum;size<terms.length&&candidates.length<128;size++){
              for(const indices of combinations(terms.map((_,i)=>i),size,0,[],[],subsetBudget)){
                if(candidates.length>=128){proof.limited=true;break;}
                const selected=new Set(indices),picked=indices.map(i=>terms[i]);
                candidates.push({node:picked.length===1?picked[0]:foldOperator(node[0],picked),remaining:terms.filter((_,i)=>!selected.has(i))});
              }
            }
            if(subsetBudget.limited)proof.limited=true;
          }
          for(const piece of candidates)for(const binding of match(rule.lhs,piece.node)){
          if(++proof.transitions>limits.max_transitions||proof.states>=limits.max_states){proof.limited=true;return {...base,reason:'Достигнут предел нормализации math_data',proof};}
          const guards=(rule.guards||[]).map(p=>substitute(p,binding)),checks=guards.map(proveRuleGuard);
          if(!checks.every(v=>v===true)){if(checks.includes(null)&&proof.unknown_guards.length<64)proof.unknown_guards.push({rule_id:rule.id,guards});continue;}
          let replacement=substitute(rule.rhs,binding);for(const rest of piece.remaining)replacement=[node[0],replacement,rest];
          const next=rewrite(state.node,path,replacement);result=add(next,state.side,[...state.path,rule.id],[...state.guards,...guards],state.depth+1);if(result)return result;
          }
        }
      }
      return {...base,status:proof.limited||proof.unknown_guards.length?'unknown':'different',reason:proof.unknown_guards.length?'Условия преобразований math_data не доказаны':'math_data не установил эквивалентность',proof};
    }
    function proveCondition(c,options){
      const predicate=conditionPredicate(c);
      return predicate?prove(predicate,options):null;
    }
    function explain(predicate,context={}){
      const trace=[];
      const value=prove(predicate,{...context,inferenceTrace:trace});
      return {predicate,result:value===true?'established':value===false?'refuted':'unconfirmed',trace};
    }
    function statementPredicate(node){
      if(node[0]==='membership'&&node[1]!=='named'){
        const [,mode,,,includeEnd,count,...items]=node,includeStart=node[3];
        const values=items.slice(0,count),members=items.slice(count);
        if(mode==='interval'&&members.length===2){
          return ['and',...values.flatMap(value=>[
            [includeStart?'ge':'gt',value,members[0]], [includeEnd?'le':'lt',value,members[1]]
          ])];
        }
        if(mode==='enumeration'&&members.length){
          return ['and',...values.map(value=>['or',...members.map(member=>['eq',value,member])])];
        }
        throw Error('Не поддержано множество в логическом выводе');
      }
      if(node[0]?.startsWith('logic:')){
        return conditionToPredicate(node,statementPredicate);
      }
      return conditionToPredicate(node);
    }
    function* scalarRewrites(node,context,tick,cut){
      const cat=catalogue(context);
      if(!cat||!scalarRealSafe(node,context))return;
      function* visit(n,path){
        if(!Array.isArray(n)||['atom','int','rat'].includes(n[0]))return;
        for(const rule of cat.automatic){
          if(rule.kind==='statement'||rule.lhs[0]!==n[0])continue;
          tick();
          const budget={work:0,limited:false};
          const bindings=matches(rule.lhs,n,new Map(),budget,context);
          if(budget.limited)cut('scalar-matcher');
          for(const binding of bindings){
            const guards=rule.guards.map(guard=>substitute(guard,binding));
            if(!guards.every(guard=>prove(guard,context)===true))continue;
            yield {replacement:substitute(rule.rhs,binding),rule:rule.id,path,guards};
          }
        }
        for(const [index,child] of n.entries())if(index&&Array.isArray(child))yield* visit(child,[...path,index]);
      }
      yield* visit(node,[]);
    }
    const logic=Object.freeze({
      statement, predicate:statementPredicate, conditionPredicate, primitiveConditions, scalarRewrites,
      match:matches, bind:substitute, canonical, exact:numericPredicate, scalarSafe:scalarRealSafe,
      read(text){
        return fromAST(compileFieldsExpression(text,{metavariables:new Set(),runtime:{toAST},registry:readerRegistry()}));
      }
    });
    return {toAST,fromAST,requirements,constant,prove,proveCondition,compare,membershipConditions,explain,logic};
  }
  return {buildCatalogue,createRuntime};
})();

// Dimension proof for the existing history pipeline. All inputs and outputs are
// detached projections; the EDIT kernel and its scalar normalizer are unchanged.
const module_fis_history=(()=>{
  const F=module_fis_data,{rational:Q,rat,serialized}=F.arithmetic,{literal,variableSymbol}=F.structural;
  const ONE=Q(1n),ZERO=Q(0n),add=(a,b)=>Q(a.n*b.d+b.n*a.d,a.d*b.d),mul=(a,b)=>Q(a.n*b.n,a.d*b.d),neg=a=>Q(-a.n,a.d),div=(a,b)=>Q(a.n*b.d,a.d*b.n);
  const clone=value=>structuredClone(value),encoded=q=>String(serialized(q));
  const map=()=>new Map(),scaled=(a,p)=>new Map([...a].map(([k,v])=>[k,mul(v,p)]).filter(([,v])=>v.n));
  function combine(a,b,p=ONE){const out=new Map(a);for(const [k,v] of b){const q=add(out.get(k)||ZERO,mul(v,p));if(q.n)out.set(k,q);else out.delete(k);}return out;}
  const dimension=(terms=map(),constant=map())=>({terms,constant});
  const sum=(a,b,p=ONE)=>dimension(combine(a.terms,b.terms,p),combine(a.constant,b.constant,p));
  const scale=(a,p)=>dimension(scaled(a.terms,p),scaled(a.constant,p));
  const fixed=vector=>dimension(map(),new Map(vector.map((p,i)=>[F.DIMENSION_BASIS[i],rat(p)]).filter(([,p])=>p.n)));
  const free=id=>dimension(new Map([[id,ONE]]));
  const encode=d=>({terms:Object.fromEntries([...d.terms].sort().map(([k,v])=>[k,encoded(v)])),constant:Object.fromEntries([...d.constant].sort().map(([k,v])=>[k,encoded(v)]))});
  const decode=d=>dimension(new Map(Object.entries(d.terms).map(([k,v])=>[k,rat(v)])),new Map(Object.entries(d.constant).map(([k,v])=>[k,rat(v)])));
  const fingerprint=n=>JSON.stringify([n.kind,n.operator??null,n.value??null,n.items?.map(i=>i.value)??null,(n.children||[]).map(c=>fingerprint(c))]);
  function inspect(tree,{session,scope,registry}={}){
    const rows=(session||F.createSession()).inspect(tree,registry?.measurements),prior=new Map(scope?.symbolChoices||[]),basePrior=new Map(scope?.quantityChoices||[]);
    return rows.map(row=>{
      const symbol=F.canonicalSymbol(row.symbol),base=F.canonicalSymbol(row.quantity_symbol||F.quantitySymbol(row.symbol)),inherited=prior.get(symbol)||basePrior.get(base),sameContext=JSON.stringify(row.context)===JSON.stringify(scope?.context||{domains:[],role:null});
      const manual=scope?.manualSymbols?.includes(symbol);
      if(row.kind!=='existing-unit'&&!['explicit','selected'].includes(row.resolution)&&!row.ordinary&&sameContext&&(!row.selection||manual)&&inherited?.length===1&&inherited[0]){
        const priorRow=scope.rows.find(r=>F.canonicalSymbol(r.symbol)===symbol&&r.selection?.key===inherited[0].key)||scope.rows.find(r=>F.canonicalSymbol(r.quantity_symbol||F.quantitySymbol(r.symbol))===base&&r.selection?.key===inherited[0].key);
        return {...row,selection:clone(inherited[0]),resolution:'history',inherited:true,assumed:!!priorRow?.assumed,assumption:priorRow?.assumption?clone(priorRow.assumption):null};
      }
      return row;
    });
  }
  function project(tree,rows){
    const selected=new Map(rows.filter(r=>r.selection&&r.kind!=='existing-unit').map(r=>[r.id,r]));let changed=false;
    const ordinaryUnits=new Map(rows.filter(r=>r.kind==='existing-unit'&&r.ordinary).map(r=>[r.id,r]));
    const hasOrdinary=n=>!!n&&(ordinaryUnits.has(n.id)||(n.children||[]).some(hasOrdinary));
    function visit(n){
      if(ordinaryUnits.has(n.id)){changed=true;return {...n,kind:'variable',children:[{kind:'variable_base',value:ordinaryUnits.get(n.id).symbol,children:[]}]};}
      if(n.kind==='quantity'&&hasOrdinary(n.children?.[1])){changed=true;return {...n,kind:'binod',operator:'*',children:n.children.map(visit)};}
      if(n.kind==='dimension'&&hasOrdinary(n)){changed=true;return visit(n.children[0]);}
      const row=selected.get(n.id);if(row){
        changed=true;const c=row.selection,identity=row.symbol+'〔'+(c.quantity_id?[c.quantity_id,c.name_id,c.role].join('/'):'единица/'+c.key)+'〕';
        const projected={...n,kind:'variable',physical_record:clone(c),...(c.coefficient_value?{coefficient_value:clone(c.coefficient_value)}:{}),children:[{kind:'variable_base',value:identity,displayLabel:row.symbol+' ('+(c.name?.[1]||c.name?.[0]||c.role||c.unit_id)+')',children:[]}]};
        if(n.valueSubject)delete projected.coefficient_value;
        return projected;
      }
      return {...n,children:(n.children||[]).map(visit)};
    }
    return {tree:visit(tree),changed};
  }
  function compile(tree,rows,registry={},options={}){
    const choices=new Map(rows.map(r=>[r.id,r])),constraints=[],unsupported=[],kinds=[],ordinary=new Set();let work=0;
    // A bare spelling of a registered Russian SI unit must not silently become
    // a free variable in a statement already containing measured quantities.
    // In pure algebra the same letter still denotes an ordinary variable.
    const catalogue=options.catalogue||F.store.catalogue;
    const hasMeasuredQuantity=(n)=>!!n&&(n.kind==='dimension_unit'||(n.children||[]).some(hasMeasuredQuantity));
    const measuredContext=hasMeasuredQuantity(tree);
    const implicitUnit=(n,row)=>{
      if(!measuredContext||row?.ordinary||row?.selection)return null;
      const symbol=variableSymbol(n);
      // The UI uses Russian unit notation; do not turn Latin mathematical m
      // (mass) or s (a variable) into English SI symbols by inference.
      if(!symbol||!/[А-Яа-яЁё]/u.test(symbol))return null;
      const entries=catalogue?.lookupUnit?.(symbol)||[];
      if(!entries.length)return null;
      const vectors=[...new Map(entries.filter(u=>Array.isArray(u.dimension_vector)).map(u=>[JSON.stringify(u.dimension_vector),u.dimension_vector])).values()];
      if(vectors.length!==1){unsupported.push('Обозначение «'+symbol+'» неоднозначно как единица измерения');return {ambiguous:true};}
      return {vector:vectors[0]};
    };
    const tick=()=>{if(++work>120000)throw Error('Предел сложности размерностной проверки');};
    const addConstraint=(d,node,operation)=>constraints.push({...encode(d),node_id:node.id||null,operation});
    const knownKind=record=>'scalar'; // Vector semantics belongs to a separate future check.
    const typeJoin=(a,b)=>a===b?a:['scalar','complex'].includes(a)&&['scalar','complex'].includes(b)?'complex':null;
    const typing=(a,b,n)=>{if(a.kind&&b.kind&&!typeJoin(a.kind,b.kind)&&!a.zero&&!b.zero)kinds.push({code:'math-kind-mismatch',node_id:n.id,message:'Разный математический вид: '+a.kind+' и '+b.kind});};
    const out=(dim,kind='scalar',extra={})=>({dim,kind,...extra});
    function evaluate(n){
      tick();if(!n||n.kind==='hole'){unsupported.push('Незавершённая структура');return out(options.partial?free('pending:'+(n?.id||work)):dimension(),null);}
      const row=choices.get(n.id),choice=row?.selection;
      if(options.statementSymbols&&n.kind==='variable'){
        const known=options.statementSymbols.get(variableSymbol(n));
        if(known)return out(fixed(known.dimension_vector),known.math_kind?.[0]||'scalar');
      }
      if(options.statementSymbols&&n.kind==='unit_atom'){
        const axis=n.unitId?.startsWith('si:')?n.unitId.slice(3):null;
        if(F.DIMENSION_BASIS.includes(axis))return out(dimension(map(),new Map([[axis,ONE]])));
        const unit=registry.measurements?.units?.find(entry=>entry.id===n.unitId);
        if(unit?.dimension)return out(dimension(map(),new Map([['registry-dimension:'+unit.dimension,ONE]])));
      }
      if(choice&&!(row.kind==='existing-unit'&&options.legacyUnits)){const k=knownKind(choice);if(!['scalar','vector','pseudovector','complex'].includes(k))unsupported.push('Неизвестный math_kind '+k);return out(fixed(choice.dimension_vector),k);}
      const cs=n.children||[];
      if(n.kind==='variable'){
        const spelling=variableSymbol(n),key='variable:'+JSON.stringify([spelling]);
        if(measuredContext){
          // Measured expressions are physical statements: no unbound algebraic
          // letter acquires its dimension by solving the equation backwards.
          // The role must be resolved through fis_data (or chosen by the user).
          if(row?.ordinary)unsupported.push('В записи с единицами символ «'+spelling+'» должен иметь физическую роль, а не быть свободной переменной');
          else if(!row?.selection){
            const unit=implicitUnit(n,row);
            if(unit?.ambiguous)unsupported.push('Для обозначения «'+spelling+'» требуется выбор единицы');
            else if(unit?.vector)return out(fixed(unit.vector));
            else unsupported.push('Для символа «'+spelling+'» требуется физическая роль из fis_data');
          }
        }
        ordinary.add(key);return out(free(key));
      }
      if(n.kind==='dimension_unit'){
        if(n.registration?.dotchin)return out(fixed(F.DIMENSION_BASIS.map(axis=>n.registration.dimensions[axis]||0)));
        if(row?.ordinary){const key='variable:'+JSON.stringify([row.symbol]);ordinary.add(key);return out(free(key));}
        const unit=registry.measurements?.units?.find(u=>u.id===n.registration?.unitId);
        if(unit?.dimension)return out(dimension(map(),new Map([['registry-dimension:'+unit.dimension,ONE]])));
        unsupported.push('Единица не определена в реестре');return out(dimension(),null);
      }
      if(['number','integer'].includes(n.kind)){const v=literal(n);return out(dimension(),'scalar',{zero:!!v&&!v.n});}
      if(n.kind==='expression'||n.kind==='dimension'){if(cs.length===1)return evaluate(cs[0]);unsupported.push('Незавершённый блок '+n.kind);return out(dimension(),null);}
      if(n.kind==='quantity'){const a=evaluate(cs[0]),b=evaluate(cs[1]);return out(sum(a.dim,b.dim),a.kind);}
      if(n.kind==='binod'){
        const a=evaluate(cs[0]),b=evaluate(cs[1]),op=n.operator;
        if(['+','-','−'].includes(op)){
          if(!a.zero&&!b.zero)addConstraint(sum(a.dim,b.dim,Q(-1n)),n,op);typing(a,b,n);
          return out(a.zero?b.dim:a.dim,a.zero?b.kind:b.zero?a.kind:typeJoin(a.kind,b.kind),{zero:a.zero&&b.zero});
        }
        if(['*','/','÷'].includes(op)){
          let kind=null;if(a.kind==='scalar')kind=op==='*'?b.kind:b.kind==='scalar'?'scalar':b.kind==='complex'?'complex':null;
          else if(b.kind==='scalar')kind=a.kind;else if(a.kind==='complex'&&b.kind==='complex')kind='complex';
          if(a.kind&&b.kind&&!kind)kinds.push({code:'math-operation-unspecified',node_id:n.id,message:'Произведение или деление '+a.kind+' и '+b.kind+' требует уточнения операции'});
          return out(sum(a.dim,b.dim,op==='*'?ONE:Q(-1n)),kind);
        }
        if(op==='^'){
          addConstraint(b.dim,n,'dimensionless-power');const p=literal(cs[1]);
          if(a.kind&&!['scalar','complex'].includes(a.kind)&&(!p||p.n!==p.d))kinds.push({code:'math-operation-unspecified',node_id:n.id,message:'Степень '+a.kind+' требует уточнения операции'});
          if(p)return out(scale(a.dim,p),a.kind);
          addConstraint(a.dim,n,'dimensionless-base-for-symbolic-power');return out(dimension(),a.kind);
        }
        unsupported.push('Неизвестная операция '+op);return out(dimension(),null);
      }
      if(n.kind==='relation'&&n.operator==='∈'){
        const values=[...(cs[0]?.children||[]),...(cs[1]?.children||[])];
        for(const value of values)addConstraint(evaluate(value).dim,n,'numeric-set-membership');
        return out(dimension(),'scalar');
      }
      if(n.kind==='relation'){
        const a=evaluate(cs[0]),b=evaluate(cs[1]);
        if(!options.statementSymbols||!a.zero&&!b.zero)addConstraint(sum(a.dim,b.dim,Q(-1n)),n,n.operator);
        typing(a,b,n);
        if(!['=','≠'].includes(n.operator)&&[a.kind,b.kind].some(k=>k&&k!=='scalar'))kinds.push({code:'math-order-unspecified',node_id:n.id,message:'Порядок нескалярных величин не задан'});
        // A relation's dimensional class is the class of its operands. Returning
        // the Boolean class [1] would discard the first history record's unit.
        return out(a.dim,a.kind);
      }
      if(n.kind==='collection'){const values=cs.map(evaluate);return out(dimension(),'scalar',{classes:values.flatMap(v=>v.classes||[v.dim])});}
      if(n.kind==='unod'){
        const a=evaluate(cs[0]);if(['+','-','−','|'].includes(n.operator))return a;
        if(n.operator==='√'){if(a.kind&&!['scalar','complex'].includes(a.kind))kinds.push({code:'math-operation-unspecified',node_id:n.id,message:'Корень нескалярной величины требует уточнения'});return out(scale(a.dim,Q(1n,2n)),a.kind);}
        if(n.operator==='!'){addConstraint(a.dim,n,'dimensionless-factorial');if(a.kind!=='scalar')kinds.push({code:'math-operation-unspecified',node_id:n.id,message:'Факториал нескалярной величины'});return out(dimension());}
        unsupported.push('Неизвестная унарная операция '+n.operator);return out(dimension(),null);
      }
      if(n.kind==='function'){
        const name=cs.find(c=>c.kind==='function_name')?.value,args=cs.find(c=>c.kind==='argument_list')?.children||[],ds=args.map(evaluate);
        if(['sqrt','root'].includes(name)&&args.length===(name==='sqrt'?1:2)){
          const degree=name==='sqrt'?Q(2n):literal(args[1]);if(ds[1])addConstraint(ds[1].dim,n,'dimensionless-root-degree');
          if(ds[0].kind&&!['scalar','complex'].includes(ds[0].kind))kinds.push({code:'math-operation-unspecified',node_id:n.id,message:'Корень нескалярной величины требует уточнения'});
          if(degree?.n)return out(scale(ds[0].dim,Q(degree.d,degree.n)),ds[0].kind);
          unsupported.push('Неизвестная или нулевая степень корня');return out(dimension(),null);
        }
        if(['sin','cos','tg','ctg','tan','cot','asin','acos','arcsin','arccos','ln','lg','log','exp'].includes(name)){
          for(const d of ds){addConstraint(d.dim,n,'dimensionless-'+name);if(d.kind&&!['scalar','complex'].includes(d.kind))kinds.push({code:'math-operation-unspecified',node_id:n.id,message:'Нескалярный аргумент '+name});}
          return out(dimension(),ds.some(d=>d.kind==='complex')?'complex':'scalar');
        }
        // An abstract function keeps an independent symbolic output dimension.
        // Its argument structures have still contributed their own constraints.
        if(ds.some(d=>d.dim.constant.size))unsupported.push('Правило размерности физической функции '+name+' не задано');
        return out(free('function:'+fingerprint(n)));
      }
      unsupported.push('Не определена размерностная семантика '+n.kind);return out(dimension(),null);
    }
    const result=evaluate(tree);return {root:encode(result.dim),classes:(result.classes||[result.dim]).map(encode),rootZero:!!result.zero,math_kind:result.kind,constraints,unsupported:[...new Set(unsupported)],kindIssues:kinds,ordinary:[...ordinary],work};
  }
  function echelon(constraints){
    const pivots=new Map();let contradiction=false,work=0;
    const tick=()=>{if(++work>120000)throw Error('Предел сложности исключения размерностных условий');};
    const reduce=d=>{
      let out=d;for(const [key,pivot] of pivots){const p=out.terms.get(key);if(p){tick();out=sum(out,pivot,neg(p));}}
      return out;
    };
    for(const item of constraints){
      let row=reduce(decode(item));if(!row.terms.size){if(row.constant.size)contradiction=true;continue;}
      const pivotKey=[...row.terms.keys()].sort()[0],divisor=row.terms.get(pivotKey);row=scale(row,div(ONE,divisor));pivots.set(pivotKey,row);
    }
    return {contradiction,reduce,work};
  }
  function capture(tree,{session,registry,rows:providedRows}={}){
    const rows=providedRows||inspect(tree,{session,registry}),symbolChoices=new Map(),quantityChoices=new Map();
    for(const row of rows.filter(r=>r.kind!=='existing-unit')){
      const symbol=F.canonicalSymbol(row.symbol),choices=symbolChoices.get(symbol)||[],choice=row.selection||null;
      if(!choices.some(c=>(c?.key||null)===(choice?.key||null)))choices.push(choice?clone(choice):null);symbolChoices.set(symbol,choices);
      const base=F.canonicalSymbol(row.quantity_symbol||F.quantitySymbol(row.symbol)),baseChoices=quantityChoices.get(base)||[];
      if(!baseChoices.some(c=>(c?.key||null)===(choice?.key||null)))baseChoices.push(choice?clone(choice):null);quantityChoices.set(base,baseChoices);
    }
    const catalogue=session?.catalogue||F.store.catalogue,legacyUnits=!catalogue;
    return {source_revision:catalogue?.source.revision||null,legacyUnits,context:clone(session?.context||{domains:[],role:null}),manualSymbols:rows.filter(r=>r.choice_origin==='user'||r.resolution==='explicit').map(r=>F.canonicalSymbol(r.symbol)),rows:clone(rows),symbolChoices:clone([...symbolChoices]),quantityChoices:clone([...quantityChoices]),decisions:rows.filter(r=>r.selection||r.ordinary).map(decision),assumptions:rows.filter(r=>r.assumed&&r.selection).map(decision),model:compile(tree,rows,registry,{legacyUnits,catalogue})};
  }
  function normalizeBasis(model,catalogue,registry){
    if(!catalogue)return model;const bridges=new Map();
    for(const unit of registry.measurements?.units||[]){
      const candidates=unit.symbols.flatMap(s=>catalogue.lookupUnit(s)),vectors=[...new Map(candidates.map(c=>[JSON.stringify(c.dimension_vector),c.dimension_vector])).values()];
      if(vectors.length===1)bridges.set('registry-dimension:'+unit.dimension,fixed(vectors[0]));
    }
    const normalize=form=>{let d=dimension(new Map(Object.entries(form.terms).map(([k,v])=>[k,rat(v)])));for(const [k,v] of Object.entries(form.constant))d=sum(d,bridges.get(k)||dimension(map(),new Map([[k,ONE]])),rat(v));return {...form,...encode(d)};};
    return {...model,root:normalize(model.root),classes:(model.classes||[model.root]).map(normalize),constraints:model.constraints.map(normalize)};
  }
  const describeClass=d=>({form:encode(d),dimension_vector:d.terms.size||[...d.constant.keys()].some(k=>!F.DIMENSION_BASIS.includes(k))?null:F.DIMENSION_BASIS.map(k=>serialized(d.constant.get(k)||ZERO))});
  function equationContext(reference,candidate,originalRows,currentRows){
    const unwrap=n=>n?.kind==='expression'&&n.children?.length===1?unwrap(n.children[0]):n;
    if(unwrap(reference)?.kind!=='relation'||unwrap(candidate)?.kind!=='relation')return {active:false,constraints:[],symbols:[]};
    const isVariable=row=>row.kind==='variable'||row.kind==='compound'&&row.selection||row.kind==='existing-unit'&&row.ordinary;
    const meaning=row=>row.selection?.key||'ordinary',groups=new Map(),constraints=[],symbols=[];
    const rowDimension=row=>row.selection?fixed(row.selection.dimension_vector):free('variable:'+JSON.stringify([row.symbol]));
    for(const row of originalRows.filter(isVariable)){
      const symbol=F.canonicalSymbol(row.symbol),group=groups.get(symbol)||[];
      if(!group.some(r=>meaning(r)===meaning(row)))group.push(row);groups.set(symbol,group);
    }
    for(const row of currentRows.filter(isVariable)){
      const symbol=F.canonicalSymbol(row.symbol),group=groups.get(symbol)||[],original=group.find(r=>meaning(r)===meaning(row))||(group.length===1?group[0]:null);
      if(!original)continue;
      constraints.push(sum(rowDimension(original),rowDimension(row),Q(-1n)));symbols.push(symbol);
    }
    return {active:constraints.length>0,constraints,symbols:[...new Set(symbols)]};
  }
  function statementDimensions(symbols,options={}){
    const registry=options.registry||module_measurements.registry;
    const catalogue=options.physicsSession?.catalogue||F.store.catalogue;
    const cache=new Map();
    function model(tree){
      const id=JSON.stringify(tree);
      if(!cache.has(id)){
        const row=normalizeBasis(compile(tree,[],registry,{catalogue,statementSymbols:symbols}),catalogue,registry);
        cache.set(id,row);
      }
      return cache.get(id);
    }
    function establish(trees,inherited=[]){
      const models=trees.map(model),constraints=[...inherited,...models.flatMap(item=>item.constraints)],solver=echelon(constraints);
      const issues=models.flatMap(item=>[...item.unsupported,...item.kindIssues.map(issue=>issue.message)]);
      const ordinary=new Set([...models.flatMap(item=>item.ordinary),...constraints.flatMap(row=>Object.keys(row.terms))]);
      return {ok:!solver.contradiction&&!issues.length,issues,contradiction:solver.contradiction,constraints,ordinary,solver};
    }
    function common(branches){
      if(!branches.length||branches.some(branch=>!branch.ok))return [];
      const candidates=new Map(branches.flatMap(branch=>branch.constraints).map(row=>[JSON.stringify([row.terms,row.constant]),row]));
      return [...candidates.values()].filter(row=>branches.every(branch=>{
        const remaining=branch.solver.reduce(decode(row));
        return remaining.terms.size===0&&remaining.constant.size===0;
      }));
    }
    function accepts(initial,trees){
      if(!initial.ok)return false;
      const next=establish(trees);
      if(!next.ok||echelon([...initial.constraints,...next.constraints]).contradiction)return false;
      return unprovedDimensions(next.constraints.map(decode),initial.solver,initial.ordinary).length===0;
    }
    return {establish,accepts,common};
  }
  function unprovedDimensions(required,solver,oldVariables){
    const freshPivots=new Map(),unproved=[];
    for(const requirement of required){
      let row=solver.reduce(requirement);
      for(const [key,pivot] of freshPivots){const p=row.terms.get(key);if(p)row=sum(row,pivot,neg(p));}
      const key=[...row.terms.keys()].find(k=>!oldVariables.has(k));
      if(key)freshPivots.set(key,scale(row,div(ONE,row.terms.get(key))));
      else if(row.terms.size||row.constant.size)unproved.push(encode(row));
    }
    return unproved;
  }
  function compare(reference,candidate,options={}){
    const base={id:'dimensionalClasses',implemented:true,ok:false,status:'unknown'},registry=options.registry||module_measurements.registry;
    try{
      const original=options.initialPhysics||capture(reference,{session:options.physicsSession,registry}),catalogue=options.physicsSession?.catalogue||F.store.catalogue;
      const scope=options.resolvedReferenceRows?{...original,rows:clone(options.resolvedReferenceRows),model:compile(reference,options.resolvedReferenceRows,registry,{legacyUnits:original.legacyUnits,catalogue})}:original;
      const rows=options.resolvedCandidateRows||inspect(candidate,{session:options.physicsSession,scope,registry});
      const historical=options.previousPhysics?.model,contextModel=historical?{...scope.model,constraints:[...scope.model.constraints,...historical.constraints],ordinary:[...new Set([...scope.model.ordinary,...historical.ordinary])]}:scope.model;
      const right=normalizeBasis(compile(candidate,rows,registry,{legacyUnits:scope.legacyUnits,catalogue}),catalogue,registry),left=normalizeBasis(contextModel,catalogue,registry);
      const preparedReference=project(reference,scope.rows),preparedCandidate=project(candidate,rows);
      const proof={source_revision:scope.source_revision,basis:F.DIMENSION_BASIS,reference:left,candidate:right,mode:'exact-symbolic-dimension-constraints',bindingPolicy:'explicit-overrides-domain-and-history'};
      const done=criterion=>({criterion:{...base,...criterion,proof},reference:preparedReference.tree,candidate:preparedCandidate.tree,changed:preparedReference.changed||preparedCandidate.changed,scope,occurrences:rows});
      if(left.unsupported.length||right.unsupported.length)return done({implemented:false,reason:[...new Set([...left.unsupported,...right.unsupported])].join('; ')});
      const initial=echelon(left.constraints),current=echelon([...left.constraints,...right.constraints]);
      const sortClasses=(forms,solver)=>forms.map(decode).sort((a,b)=>JSON.stringify(encode(solver.reduce(a))).localeCompare(JSON.stringify(encode(solver.reduce(b)))));
      const a=sortClasses(left.classes||[left.root],initial),b=sortClasses(right.classes||[right.root],current);
      proof.anchorClasses=a.map(d=>describeClass(initial.reduce(d)));proof.candidateClasses=b.map(d=>describeClass(current.reduce(d)));
      if(initial.contradiction)return done({status:'different',reason:'Исходное выражение имеет несовместимые размерности'});
      if(current.contradiction)return done({status:'different',reason:'Текущее выражение противоречит исходным размерностям'});
      if(a.length!==b.length)return done({status:'different',reason:'Число размерностных классов записи изменилось'});
      const context=equationContext(reference,candidate,[...scope.rows,...(options.previousPhysics?.rows||[])],rows);
      proof.classPolicy=context.active?'equation-context':'operand-class';proof.retainedSymbols=context.symbols;
      const required=[...right.constraints.map(decode),...context.constraints];
      // Rearranging an equation may change both sides' common dimension (for
      // example force to acceleration). Preserve the dimensions of its symbols
      // and the balance of its sides, rather than fixing that common dimension.
      if(!context.active)for(let i=0;i<a.length;i++){
        const anchor=initial.reduce(a[i]),knownPhysical=!anchor.terms.size&&anchor.constant.size>0;
        if(!(i===0&&right.rootZero&&!knownPhysical))required.push(sum(a[i],b[i],Q(-1n)));
      }
      // New ordinary variables may acquire dimensions from the record. Eliminate
      // only those fresh dimensions; existing free dimensions keep their scope.
      const oldVariables=new Set([...left.ordinary,...[...left.constraints,...left.classes].flatMap(c=>Object.keys(c.terms))]);
      const unproved=unprovedDimensions(required,initial,oldVariables);
      if(unproved.length)return done({status:'different',reason:'Размерностный класс первой записи не сохранён',unproved});
      const resolved=echelon([...left.constraints,...required.map(encode)]);
      proof.candidateClasses=b.map(d=>describeClass(resolved.reduce(d)));
      return done({ok:true,status:'match',reason:context.active?'Размерности преобразованного уравнения согласованы с исходными':'Размерностный класс первой записи сохранён'});
    }catch(error){return {criterion:{...base,implemented:false,reason:error.message},reference,candidate,changed:false};}
  }
  const decision=row=>({node_id:row.id,symbol:row.symbol,quantity_symbol:row.quantity_symbol||F.quantitySymbol(row.symbol),key:row.selection?.key||'ordinary',quantity_id:row.selection?.quantity_id||null,name_id:row.selection?.name_id||null,role:row.selection?.role||null,dimension:row.selection?.dimension||null,math_kind:clone(row.selection?.math_kind||null),assumed:!!row.assumed,assumption:row.assumption?clone(row.assumption):null,origin:row.choice_origin||row.resolution});
  // Select quantities from context and whole-expression dimensions before any
  // scalar algebra runs. The selected records are committed even if a later
  // algebraic comparison refuses the history step.
  function resolve(tree,options={}){
    const session=options.session||options.physicsSession,registry=options.registry||module_measurements.registry,catalogue=session?.catalogue||F.store.catalogue;
    const scope=options.initialPhysics,prior=options.previousPhysics||scope,groupKey=row=>row.quantity_signature||row.signature;
    const rows=options.rows||inspect(tree,{session,scope:prior,registry}),groups=new Map();
    // A physical measurement anchors notation to registered meanings, not to
    // arbitrary algebraic variables. For unambiguous symbols, commit the exact
    // fis_data role even if the user has not selected a physics section.
    const containsUnit=n=>!!n&&(n.kind==='dimension_unit'||(n.children||[]).some(containsUnit));
    const measuredContext=containsUnit(tree);
    if(measuredContext&&catalogue)for(const row of rows){
      if(row.kind==='existing-unit'||row.ordinary||row.selection||row.choice_origin==='user')continue;
      const physical=[...new Map((row.candidates||[]).filter(c=>c.kind==='quantity'||c.kind==='unit').map(c=>[c.key,c])).values()];
      if(physical.length===1){row.selection=physical[0];row.resolution='measured-unambiguous';}
    }
    for(const row of rows){
      if(row.kind==='existing-unit'||row.ordinary||row.resolution==='explicit'||row.choice_origin==='user')continue;
      const choices=catalogue?row.candidates.filter(c=>c.kind==='quantity'&&catalogue.domainScore(c,row.context)>0):[];
      if(row.selection?.kind==='quantity'&&row.resolution==='history'&&!choices.some(c=>c.key===row.selection.key))choices.unshift(row.selection);
      if(!choices.length)continue;
      if(row.selection){const i=choices.findIndex(c=>c.key===row.selection.key);if(i>0)choices.unshift(...choices.splice(i,1));}
      const key=groupKey(row),group=groups.get(key)||{key,rows:[],choices};group.rows.push(row);groups.set(key,group);
    }
    let variants=[new Map()],limited=false;
    for(const group of groups.values()){
      const next=[];for(const variant of variants)for(const choice of group.choices){if(next.length>=128){limited=true;break;}next.push(new Map([...variant,[group.key,choice]]));}
      variants=next;
    }
    const apply=variant=>rows.map(row=>variant.has(groupKey(row))&&row.choice_origin!=='user'&&row.resolution!=='explicit'&&!row.ordinary?{...row,selection:variant.get(groupKey(row))}:row);
    const viable=[];
    for(const variant of variants){
      const selected=apply(variant),model=normalizeBasis(compile(tree,selected,registry,{legacyUnits:scope?.legacyUnits,partial:true,catalogue}),catalogue,registry);
      const old=[scope?.model,options.previousPhysics?.model].filter(Boolean).flatMap(m=>normalizeBasis(m,catalogue,registry).constraints);
      if(!options.statementMode){
        if(echelon([...old,...model.constraints]).contradiction)continue;
        if(scope&&options.reference&&!model.unsupported.length&&!compare(options.reference,tree,{...options,physicsSession:session,resolvedCandidateRows:selected}).criterion.ok)continue;
      }
      viable.push({variant,rows:selected});
    }
    const chosen=viable[0]||{variant:variants[0]||new Map(),rows:apply(variants[0]||new Map())};
    const selected=chosen.rows.map(row=>{
      const group=groups.get(groupKey(row));if(!group||row.choice_origin==='user'||row.resolution==='explicit'||row.ordinary)return row;
      const alternatives=[...new Map((viable.length?viable.map(v=>v.variant.get(group.key)):group.choices).filter(Boolean).map(c=>[c.key,c])).values()];
      const original=rows.find(r=>r.id===row.id),retained=original?.assumed&&original.selection?.key===row.selection?.key&&(!!scope||alternatives.length>1||limited),assumed=!!retained||alternatives.length>1||limited&&group.choices.length>1;
      const assumption=assumed?(retained&&original.assumption?clone(original.assumption):{id:'fis-choice:'+JSON.stringify([catalogue?.source.revision,row.context,groupKey(row),row.selection.key]),reason:'multiple-compatible-quantities',selected_key:row.selection.key,alternative_keys:alternatives.map(c=>c.key),source_revision:catalogue?.source.revision||null}):null;
      return {...row,resolution:'selected',choice_origin:'automatic',assumed,assumption};
    });
    const committed=session?.commit?session.commit(tree,selected,registry.measurements):selected;
    const decisions=committed.filter(r=>r.selection||r.ordinary).map(decision);
    return {rows:committed,decisions,assumptions:decisions.filter(r=>r.assumed),status:viable.length?'selected':'dimension-conflict',limited,phase:'quantity-choice'};
  }
  // Read dimensions of algebra-normalized fragments without changing EDIT or
  // teaching the scalar normalizer about physics. Numeric scale stays outside
  // these forms and is checked separately by the transition matcher.
  function fragmentView(rows,models,{catalogue,registry=module_measurements.registry}={}){
    const solver=echelon(models.flatMap(m=>normalizeBasis(m,catalogue,registry).constraints)),symbols=new Map();
    for(const row of rows){
      const choice=row.selection,identity=choice&&row.kind!=='existing-unit'?row.symbol+'〔'+(choice.quantity_id?[choice.quantity_id,choice.name_id,choice.role].join('/'):'единица/'+choice.key)+'〕':row.symbol;
      const dim=choice?fixed(choice.dimension_vector):free('variable:'+JSON.stringify([row.symbol])),reduced=solver.reduce(dim),mathConstant=choice?.quantity_group?.includes('математическая константа');
      symbols.set(identity,{dim,physical:!!choice&&!choice.unit_id&&!mathConstant,protected:!!mathConstant||!choice&&(reduced.terms.size>0||reduced.constant.size===0)});
    }
    const evaluate=n=>{
      const op=n[0];if(op==='num')return {dim:dimension(),physical:false};
      if(op==='var')return symbols.get(n[1])||{dim:free('variable:'+JSON.stringify([n[1]])),physical:false,protected:true};
      if(op==='unit'){
        const unit=registry.measurements?.units?.find(u=>u.id===n[1]),choices=unit?.symbols.flatMap(s=>catalogue?.lookupUnit(s)||[])||[];
        const vectors=[...new Map(choices.map(c=>[JSON.stringify(c.dimension_vector),c.dimension_vector])).values()];
        if(vectors.length===1)return {dim:fixed(vectors[0]),physical:false};
        return unit?.dimension?{dim:dimension(map(),new Map([['registry-dimension:'+unit.dimension,ONE]])),physical:false}:null;
      }
      if(op==='mul'||op==='div'){
        let dim=dimension(),physical=false,protectedAtom=false;
        for(let i=1;i<n.length;i++){const a=evaluate(n[i]);if(!a)return null;dim=sum(dim,a.dim,op==='div'&&i===2?Q(-1n):ONE);physical ||= a.physical;protectedAtom ||= !!a.protected;}
        return {dim,physical,protected:protectedAtom};
      }
      if(op==='pow'&&n[2]?.[0]==='num'){const a=evaluate(n[1]);return a?{dim:scale(a.dim,Q(BigInt(n[2][1]),BigInt(n[2][2]))),physical:a.physical,protected:a.protected||n[1]?.[0]==='num'}:null;}
      return null;
    };
    return n=>{const v=evaluate(n);if(!v)return null;const d=solver.reduce(v.dim);return {form:encode(d),key:JSON.stringify(encode(d)),physical:v.physical||!d.terms.size&&d.constant.size>0,protected:!!v.protected,known:!d.terms.size,dimension_vector:describeClass(d).dimension_vector};};
  }
  module_measurements.registry.semanticProviders={...module_measurements.registry.semanticProviders,fis_data:Object.freeze({...module_measurements.registry.semanticProviders.fis_data,history:Object.freeze({capture,compare,inspect,project,resolve})})};
  return {capture,compare,inspect,project,fragmentView,resolve,statementDimensions};
})();

// Quantity range declarations are data, projected onto the existing domain engine.
// They never edit tokens, choose a quantity, or assert a physical formula.
const module_fis_constraints=(()=>{
  const empty=()=>({components:[],conditions:[],unsupported:[],pending:false,impossible:false});
  const clone=value=>structuredClone(value);
  const unwrap=n=>{while(n?.kind==='expression'||n?.kind==='group')n=n.children?.[0];return n;};
  const zero=()=>({kind:'number',children:[{kind:'integer',value:'0',children:[]}]});
  function declarations(tree,rows=[],registry={},options={}){
    const nodes=new Map(),visit=n=>{if(!n)return;nodes.set(n.id,n);for(const c of n.children||[])visit(c);};visit(tree);
    const conditions=[],records=[];
    for(const row of rows){
      const selected=row.selection,rule=selected?.constraint,node=nodes.get(row.id);if(!selected||!node||row.ordinary)continue;
      const coefficient=selected.coefficient_value;
      const record={...clone(rule||{}),quantity_id:selected.quantity_id,role:selected.role,symbol:row.symbol,node_id:row.id,key:selected.key,assumed:!!row.assumed,
        dimension:clone(selected.dimension_vector),source:clone(selected.source),...(coefficient?{coefficient_value:clone(coefficient)}:{})};records.push(record);
      if(coefficient?.exact)record.zero_limit=false;
      const relations=coefficient?.exact?[]:rule?.kind==='integer_nonnegative'?['integer','≥']:rule?.kind==='integer'?['integer']:rule?.kind==='nonnegative'?['≥']:['positive','positive_zero_limit'].includes(rule?.kind)?['>']:[];
      // This subject retains its identity: replacing it by its value here would
      // turn c=299792458 into a tautology and lose the singleton component.
      const subject=clone(node);delete subject.coefficient_value;subject.valueSubject=true;
      for(const relation of relations)conditions.push({expression:clone(subject),bound:zero(),relation,source:'fis_data:'+selected.quantity_id+'/'+selected.role,quantityConstraint:record});
      if(coefficient){
        try{
          const expanded=module_registry_expansion.expand(coefficient.expression,{representation:'expression',coefficientOnly:true,units:false,catalogue:options.physicsSession?.catalogue||options.catalogue});
          record.valueEvidence={kind:coefficient.exact?'exact':'estimate',expression:clone(expanded.tree),source:clone(coefficient.source),unit_system:coefficient.unit_system};
          if(coefficient.exact)conditions.push({expression:subject,bound:expanded.tree,relation:'=',source:'fis_data:coefficient_value',quantityConstraint:record});
          else if(coefficient.standard_uncertainty){
            const u=coefficient.standard_uncertainty;
            const uncertainty=module_registry_expansion.expand(['*',['decimal',u.mantissa],['^',['integer','10'],['integer',u.exponent]]],{representation:'expression',coefficientOnly:true,units:false}).tree;
            record.valueEvidence.standard_uncertainty=clone(uncertainty);
            // A standard uncertainty is labelled evidence, not an invented
            // floating epsilon or a claim of an exact constant value.
            for(const [relation,op] of [['≥','-'],['≤','+']])conditions.push({expression:clone(subject),bound:{kind:'binod',operator:op,children:[clone(expanded.tree),clone(uncertainty)]},relation,source:'fis_data:standard_uncertainty',quantityConstraint:record});
          }
        }catch(error){record.valueEvidence={kind:'unresolved',reason:error.message};}
      }
    }
    // Exact closed assignments must lie in the selected quantity's range.
    // This is domain membership, not the retired independent truth criterion.
    const relation=unwrap(tree),hasVariable=n=>!!n&&(n.kind==='variable'||(n.children||[]).some(hasVariable));
    if(relation?.kind==='relation'&&relation.operator==='=')for(const [a,b] of [[0,1],[1,0]]){
      const subject=unwrap(relation.children[a]),value=relation.children[b];
      if(!subject||hasVariable(value))continue;
      // SI scale factors and offsets are handled by the existing unit projection.
      // Positive basis units can then be replaced by 1 for range membership.
      let numeric=value;try{numeric=module_registry_expansion.scalar(value,{measurements:registry.measurements,constants:false}).tree;}catch{}
      for(const condition of conditions.slice())if(condition.expression.id===subject.id)conditions.push({...condition,expression:clone(numeric),quantityConstraint:{...condition.quantityConstraint,assignment:true}});
    }
    return {...empty(),conditions,quantityConstraints:records};
  }
  function merge(...domains){
    const result=empty();
    for(const domain of domains.filter(Boolean)){
      result.components.push(...(domain.components||[]));result.conditions.push(...(domain.conditions||[]));result.unsupported.push(...(domain.unsupported||[]));
      result.pending=result.pending||!!domain.pending;result.impossible=result.impossible||!!domain.impossible;
    }
    return result;
  }
  function derive(tree,registry,options={},engine){
    const own=declarations(tree,options.quantityRows,registry,options),result=engine(tree,registry,{...options,inheritedRestrictions:merge(options.inheritedRestrictions,own)});
    result.quantityConstraints=[...new Map([...(options.inheritedRestrictions?.quantityConstraints||[]),...own.quantityConstraints].map(r=>[JSON.stringify([r.symbol,r.key]),r])).values()];
    for(const component of result.components){
      const applicable=result.conditions.filter(c=>c.variables.includes(component.id)&&c.quantityConstraint),limits=applicable.filter(c=>c.quantityConstraint.zero_limit);
      component.quantityConstraints=applicable.map(c=>clone(c.quantityConstraint));
      if(limits.length)component.text+=' · 0⁺ — предел';
    }
    return result;
  }
  return {declarations,merge,derive};
})();

const module_tree = (()=>{
const {isNode, isToken}=module_0;

// A detached expression tree projected ONLY from the confirmed block structure.
// No source string, replay, precedence table or parser participates here.
// Lists keep their item order. Operation chains become ((a op b) op c).
function buildExpressionTree(root,registry=module_measurements.registry) {
  const local = (n, role) => n.parts.filter(p=>isToken(p)&&p.role===role).map(p=>p.char).join('');
  const visit = n => {
    if(n?.hole)return {kind:'hole',id:`tree:${n.id}`,role:n.role,children:[]};
    if(!isNode(n))throw Error('Expression tree requires a block or a structural vacancy');
    const base={kind:n.kind,id:`tree:${n.id}`,blockId:n.id};
    const operands=n.parts.filter(p=>isNode(p)||p?.hole);
    const children=()=>operands.map(visit);
    const extension=registry.projections?.[n.kind]?.(n,{base,operands,children,visit,local});
    if(extension)return extension;
    switch(n.kind) {
      case 'binod':
      case 'collection': {
        if(n.kind==='collection'&&n.meta.grouped)return {...base,grouped:true,children:children()};
        const role=n.kind==='binod'?'operator':'logical';
        // parts already encode precedence and nesting. Only fold this block's
        // own ordered operands; never flatten a child block or regroup powers.
        let left=null,operator=null;
        for(const p of n.parts) {
          if(isToken(p)&&p.role===role) {
            if(!left||operator)throw Error(`Invalid operation slots in ${n.id}`);
            operator=p;
          } else if(isNode(p)||p?.hole) {
            const right=visit(p);
            if(!left)left=right;
            else {
              if(!operator)throw Error(`Missing operation slot in ${n.id}`);
              left={...base,id:`tree:${n.id}:${operator.id}`,operator:n.meta.operatorKey || operator.char,
                operatorTokenId:operator.id,glyph:operator.char,children:[left,right]};
              operator=null;
            }
          }
        }
        if(operator||!left)throw Error(`Incomplete operation slots in ${n.id}`);
        return left;
      }
      case 'unod':
        return {...base,operator:local(n,'operator') || local(n,'open'),position:n.meta.position,children:children()};
      case 'operation_pair':
        return {...base,operator:n.meta.operator||null,children:children()};
      case 'relation':
        return {...base,operator:n.meta.comparison,children:children()};
      case 'expression':
        return {...base,grouped:!!n.meta.grouped,children:children()};
      case 'integer': case 'fractional': case 'periodic':
        return {...base,value:local(n,'digits'),children:children()};
      case 'variable_base': case 'function_name':
        return {...base,value:local(n,'name'),children:children()};
      case 'number':
        return {...base,decimal:local(n,'decimal') || null,children:children()};
      case 'index_list': {
        const tokens=new Map(n.parts.filter(isToken).map(p=>[p.id,p]));
        return {...base,items:n.meta.items.map(item=>({id:item.id,
          value:item.ids.map(id=>tokens.get(id).char).join('')})),children:children()};
      }
      case 'variable': case 'function': case 'argument_list':
        return {...base,children:children()};
      default: throw Error(`Unsupported expression tree block ${n.kind}`);
    }
  };
  return visit(root);
}
return {buildExpressionTree};
})();
const module_7 = (()=>{
const {registry:defaultRegistry}=module_measurements;
const {Assembler:Assembler}=module_4;
const {AssemblyCache:AssemblyCache, registryKey:registryKey}=module_5;
const {isNode:isNode, isToken:isToken, characters:characters, walk:walk, digits:digits}=module_0;
const {EnclosureSystem}=module_6;
const {buildExpressionTree}=module_tree;
const clone = x => structuredClone(x);
let serial = 0;

class Editor {
  constructor(options={}) {
    this.registry=options.registry || defaultRegistry;this.boundaries=new EnclosureSystem(this);this.tokens=[];this.drafts=[];
    this.caret=0;this.selectionEnd=0;this.history=[];this.future=[];this.journal=[];
    this.rollback=null;this.episode=null;this.pending=null;this.lastRejection=null;this.revision=0;
    this.builder=new Assembler(this.registry);this.tree=this.builder.top.root;
    this.expressionTree=buildExpressionTree(this.tree,this.registry);
    this.confirmed={tokens:[],tree:this.tree};this.complete=true;this.candidateBuilder=this.builder;
    this.assemblyCache=new AssemblyCache(()=>new Assembler(this.registry),{enabled:options.cache!==false,...options.cacheOptions});
    this.lastAddress=this.boundaries.structuralAddress(this,0);
  }
  dispose() {
    this.disposed=true;this.tokens=[];this.drafts=[];this.history=[];this.future=[];this.journal=[];
    this.tree=null;this.expressionTree=null;this.confirmed=null;this.builder=null;this.candidateBuilder=null;this.assemblyCache=null;this.boundaries=null;
    this.rollback=null;this.episode=null;this.pending=null;this.lastRejection=null;this.lastAddress=null;this.focusHint=null;this._transaction=null;this._completeCandidates=[];this._autoAttempted=null;this.complete=false;this.caret=0;this.selectionEnd=0;
  }
  fresh(char,origin='USER',cause=null) {return {id:`s${++serial}`,char,origin,cause,createdAt:this.revision+1};}
  snapshot() {return clone({tokens:this.tokens,caret:this.caret,selectionEnd:this.selectionEnd,confirmed:this.confirmed,
    rollback:this.rollback,drafts:this.drafts.map(({interpretations,zones,potentialOffers,structuralDependencies,activeOptions,...cause})=>cause),episode:this.episode,focusHint:this.focusHint});}
  restore(s) {
    this.tokens=clone(s.tokens);this.confirmed=clone(s.confirmed);this.tree=this.confirmed.tree;
    this.expressionTree=buildExpressionTree(this.tree,this.registry);
    this.builder=this.assemble(this.confirmed.tokens).builder;this.rollback=clone(s.rollback);this.drafts=clone(s.drafts || []);
    this.episode=clone(s.episode || null);this.focusHint=clone(s.focusHint||null);this.caret=s.caret;this.selectionEnd=s.selectionEnd;this.lastRejection=null;
    this.revision++;this.boundaries.refresh(this,false);this.settleConfirmation();
  }
  applyEdits(events,verify=null) {
    if(this.disposed||this._transaction)return {ok:false,reason:'Редактор сейчас недоступен'};
    const before=this.snapshot(),history=this.history.slice(),future=this.future.slice(),journal=this.journal.slice();
    try {
      this.transaction(()=>{
        for(const event of events){if(!['INSERT','FOCUS'].includes(event.type))throw Error('Недопустимая команда автопилота');const v=this.dispatch(event);if(v.rejection)throw Error(v.rejection.reason);}
        const view=this.view();if(!view.complete||view.drafts.length||view.rollback)throw Error('Операция оставила незавершённые блоки');
        if(verify)verify(view);
      });
      return {ok:true,view:this.view()};
    }catch(error){this.restore(before);this.history=history;this.future=future;this.journal=journal;return {ok:false,reason:error.message};}
  }
  checkpoint() {this.history.push(this.snapshot());if(this.history.length>120)this.history.shift();this.future=[];}
  assemble(tokens,incoming=null,source='REPLAY',cause=incoming?.id || null) {
    const r=this.assemblyCache.run(tokens,incoming,source,registryKey(this.registry),cause);r.builder.cacheInfo=r.cache;return r;
  }
  cacheStats() {return this.assemblyCache.diagnostics();}
  proposalsAt(position=this.caret) {
    const prefix=this.tokens.slice(0,this.tokenIndex(position)),b=this.assemble(this.boundaries.candidateTape(this,prefix)).builder;
    return b.offers().map(p=>({law:p.law,owner:p.owner,ownerKind:p.ownerKind,proposer:p.proposer,role:p.role,accepts:p.accepts,label:p.choice}));
  }
  transaction(work,{silent=false}={}) {
    if(this._transaction)return work();
    const transaction={before:this.snapshot(),historyBase:null,cChanged:false,silent};this._transaction=transaction;
    try {return work();} finally {
      this._transaction=null;
      if(transaction.cChanged&&!transaction.silent) {
        this.history.push(transaction.historyBase || transaction.before);
        if(this.history.length>120)this.history.shift();this.future=[];
      }
    }
  }
  adopt(b,reason='complete') {
    const checked=this.boundaries.confirmationBindings(this,b);if(checked===null)return false;
    const roots=this.drafts.map(d=>d.root),before=this.episode?.before || this._transaction?.before || this.snapshot();
    if(roots.length) {
      const bindings=this.boundaries.confirmationBindings(this,b);if(!bindings)return false;
      const committed=b.event({type:'DRAFT_COMMIT',roots,bindings},'EDIT');if(!committed.admitted)return false;
      for(const d of this.drafts)this.journal.push({type:'DRAFT_COMMIT',root:d.root,zones:this.boundaries.zonesOf(d),active:d.active,reason});
    }
    const changed=this.boundaries.signature(this.builder)!==this.boundaries.signature(b);
    if(changed&&this._transaction){this._transaction.cChanged=true;this._transaction.historyBase ||= before;}
    this.builder=b;this.tree=b.top.root;
    const treeTokens=new Map([...characters(this.tree)].map(t=>[t.id,t]));
    this.tokens=changed?b.tokens.map(t=>clone(treeTokens.get(t.id) || t)):clone(this.confirmed.tokens);
    if(changed)this.confirmed={tokens:clone(this.tokens),tree:clone(this.tree)};this.tree=this.confirmed.tree;
    if(changed)this.expressionTree=buildExpressionTree(this.tree,this.registry);
    this.drafts=[];this.pending=null;this.rollback=null;this.episode=null;this.candidateBuilder=b;
    this.revision++;
    this.journal.push({type:'RECONSTRUCT',reason,scope:this.tree.id,policy:'checkpoint-prefix',cache:b.cacheInfo,
      ids:this.tokens.map(t=>t.id),pairs:checked,events:b.trace.filter(e=>e.event.type==='INSERT')});
    return true;
  }
  settleConfirmation() {
    this.complete=!this.drafts.length&&!this.rollback;
    this.pending=this.drafts.find(d=>d.choices.length>1&&!d.selected) || null;
    this.lastAddress=this.boundaries.structuralAddress(this,this.caret,this.focusHint);
  }
  dispatch(event) {
    if(event.type==='UNDO') {
      if(this.drafts.length)return this.transaction(()=>{this.boundaries.withdraw(this,this.boundaries.blockingDraft(this).root,'UNDO');return this.view();},{silent:true});
      if(this.rollback){this.restore(this.rollback.before);return this.view();}
      if(this.history.length){this.future.push(this.snapshot());this.restore(this.history.pop());}return this.view();
    }
    if(event.type==='REDO') {if(this.future.length){this.history.push(this.snapshot());this.restore(this.future.pop());}return this.view();}
    return this.transaction(()=>{
      this.registry.lifecycle?.beforeEvent?.(this,event);
      if(event.type==='FOCUS')return this.boundaries.focus(this,event.position ?? this.caret,event.hint,event.exit);
      if(event.type==='CANCEL_PENDING') {if(this.drafts.length)this.boundaries.withdraw(this,(this.pending || this.boundaries.blockingDraft(this)).root,'CANCEL');this.lastRejection=null;return this.view();}
      if(event.type==='CHOOSE')return this.boundaries.choose(this,event);
      if(['INSERT','REPLACE','AUTO'].includes(event.type))return this.boundaries.edit(this,event.start ?? event.position ?? this.caret,
        event.end ?? event.position ?? this.selectionEnd,event.text || '',event.type==='AUTO'?'AUTO':event.origin || 'USER',event.cause);
      if(event.type==='DELETE')return this.boundaries.edit(this,event.start ?? Math.max(0,this.caret-1),event.end ?? this.caret,'','USER');
      throw Error(`Unknown EDIT event ${event.type}`);
    });
  }
  tokenIndex(position,entries=this.projection().entries) {
    let i=0,offset=0;for(const t of entries){if(offset>=position)break;offset+=t.char.length;i++;}return i;
  }
  projection() {
    const ancestry=new Map(),ranges=new Map(),visible=new Set(this.tokens.map(t=>t.id));
    const visit=(n,parents=[])=>{const ids=[];for(const p of n.parts){
      if(isToken(p)&&visible.has(p.id)){ids.push(p.id);ancestry.set(p.id,[...parents,n.id]);}
      else if(isNode(p)){visit(p,[...parents,n.id]);ids.push(...ranges.get(p.id).ids);}
    }ranges.set(n.id,{ids});};visit(this.tree);
    const accepted=new Map(this.confirmed.tokens.map(t=>[t.id,t])),drafts=new Map(this.drafts.map(d=>[d.root,d]));
    const entries=this.tokens.map(t=>accepted.get(t.id) || t);let offset=0;
    const map=entries.map(t=>{const start=offset;offset+=t.char.length;const d=drafts.get(t.id),parents=ancestry.get(t.id) || [];
      return {id:t.id,char:t.char,start,end:offset,owner:d?`draft:${d.root}`:t.owner,role:d?'root':t.role,level:d?d.level:parents.length,
        ancestors:parents,origin:t.origin,cause:t.cause,draft:!!d,root:d?.root};});
    const byID=new Map(map.map(m=>[m.id,m]));for(const range of ranges.values()){
      range.start=byID.get(range.ids[0])?.start ?? 0;range.end=byID.get(range.ids.at(-1))?.end ?? range.start;
    }
    return {text:entries.map(t=>t.char).join(''),entries,map,ranges,acceptedOrder:map.filter(m=>!m.draft).map(m=>m.id)};
  }
  view() {
    return {...this.projection(),tree:this.tree,expressionTree:this.expressionTree,confirmed:this.confirmed,complete:this.complete,drafts:this.drafts,
      obligations:this.drafts.length||this.rollback?this.candidateBuilder.obligations():[],rollback:this.rollback,pending:this.pending,
      rejection:this.lastRejection,caret:this.caret,selectionEnd:this.selectionEnd,address:this.lastAddress,revision:this.revision};
  }
}
return {Editor:Editor};
})();
// Integration points live outside the preserved kernel modules.
const module_inherited_editor=(()=>{
  class Boundaries extends module_6.EnclosureSystem {
    rebuildZones(editor,result){super.rebuildZones(editor,result);this.R.lifecycle?.afterRebuildZones?.(editor,result);}
  }
  class Editor extends module_7.Editor {
    constructor(options={}){super(options);this.boundaries=new Boundaries(this);this.lastAddress=this.boundaries.structuralAddress(this,this.caret);}
    projection(){const value=super.projection(),current=new Map(this.tokens.map(t=>[t.id,t]));return {...value,entries:value.entries.map(t=>({...t,extension:current.get(t.id)?.extension}))};}
    fresh(char,origin='USER',cause=null){const token=super.fresh(char,origin,cause);this.registry.lifecycle?.beforeFresh?.(this,token);return token;}
    dispatch(event){const previous=this._argumentInput;try{return super.dispatch(event);}finally{this._argumentInput=previous;}}
    view(){const value=super.view();return {...value,argumentChoices:this.registry.lifecycle?.argumentChoices?.(this)||[]};}
  }
  return {Editor,Boundaries};
})();

const module_8 = (()=>{
return {Editor:module_inherited_editor.Editor, Assembler:module_4.Assembler, buildExpressionTree:module_tree.buildExpressionTree, walk:module_0.walk, characters:module_0.characters, nodeText:module_0.nodeText};
})();
const module_9 = (()=>{
const equivalence = (()=>{
const abs=n=>n<0n?-n:n;
const domainError=message=>Object.assign(Error(message),{code:'UNDEFINED_EXPRESSION'});
const gcd=(a,b)=>{a=abs(a);b=abs(b);while(b){const r=a%b;a=b;b=r;}return a;};
const q=(n,d=1n)=>{if(!d)throw domainError('Деление на ноль');if(d<0n){n=-n;d=-d;}const g=gcd(n,d);return {n:n/g,d:d/g};};
const ONE=q(1n),ZERO=q(0n);
const qa=(a,b)=>q(a.n*b.d+b.n*a.d,a.d*b.d),qm=(a,b)=>q(a.n*b.n,a.d*b.d),qn=a=>q(-a.n,a.d),qi=a=>q(a.d,a.n);
const sameQ=(a,b)=>a.n===b.n&&a.d===b.d;
const unwrap=n=>n?.kind==='expression'&&n.children.length===1?unwrap(n.children[0]):n;
const variableTree=n=>['var',n.children[0].value.normalize('NFC'),n.children.find(c=>c.kind==='index_list')?.items.map(i=>i.value.normalize('NFC'))||[]];
const variableInfo=n=>{const tree=variableTree(n);return {id:JSON.stringify(tree),tree,label:(n.children[0].displayLabel||tree[1])+(tree[2].length?'_'+tree[2].join(','):'')};};
function chooseTarget(tree){
  const root=unwrap(tree);if(root?.kind!=='relation'||root.operator!=='=')return null;
  for(const side of root.children){const n=unwrap(side);if(n?.kind==='variable')return variableInfo(n);}
  const found=new Map();const visit=n=>{if(n.kind==='variable'){const v=variableInfo(n);found.set(v.id,v);}for(const c of n.children||[])visit(c);};visit(root);
  return [...found.values()].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)[0]||null;
}
function recordKey(tree){
  const visit=n=>{
    if(!n)return null;
    const out={kind:n.kind};
    for(const key of ['operator','position','grouped','value','mode','includeStart','includeEnd'])if(n[key]!=null)out[key]=typeof n[key]==='string'?n[key].normalize('NFC'):n[key];
    if(n.registration?.dotchin)out.unit=n.registration;
    if(n.items)out.items=n.items.map(i=>i.value.normalize('NFC'));
    if(n.children)out.children=n.children.map(visit);
    return out;
  };
  return JSON.stringify(visit(tree));
}
function hasRecord(entries,tree){const key=recordKey(tree);return entries.some(e=>(e.key||recordKey(e.snapshot.expressionTree))===key||(e.operations||[]).slice(0,e.operationCount??e.operations?.length??0).some(operation=>operation.key===key));}
class Algebra {
  constructor(options={}){this.registry=options.registry||module_measurements.registry;this.catalogue=options.physicsSession?.catalogue||options.catalogue;this.atoms=new Map();this.work=0;this.maxWork=options.maxWork??120000;this.maxTerms=options.maxTerms??1024;this.maxBits=options.maxBits??16384;}
  tick(n=1){this.work+=n;if(this.work>this.maxWork)throw Error('Превышен предел сложности нормализации');}
  guard(p){if(p.size>this.maxTerms)throw Error('Слишком много членов после раскрытия скобок');for(const t of p.values())if(abs(t.c.n).toString(2).length>this.maxBits||t.c.d.toString(2).length>this.maxBits)throw Error('Слишком большие точные коэффициенты');return p;}
  key(powers){return JSON.stringify(powers);}
  term(powers,c=ONE){return {powers,c};}
  constant(c){return c.n?new Map([['[]',this.term([],c)]]):new Map();}
  one(){return this.constant(ONE);}
  atom(tree,deps=[]){const id=JSON.stringify(tree);if(!this.atoms.has(id)){if(this.atoms.size>=256)throw Error('Слишком много символических компонентов');this.atoms.set(id,{tree,deps:new Set(deps)});}return {p:new Map([[this.key([[id,1]]),this.term([[id,1]])]]),d:this.one()};}
  add(a,b){this.tick(a.size+b.size);const out=new Map(a);for(const [k,t] of b){const old=out.get(k),c=old?qa(old.c,t.c):t.c;if(c.n)out.set(k,this.term(t.powers,c));else out.delete(k);}return this.guard(out);}
  scale(a,c){this.tick(a.size);if(!c.n)return new Map();return this.guard(new Map([...a].map(([k,t])=>[k,this.term(t.powers,qm(t.c,c))])));}
  mul(a,b){this.tick(a.size*b.size);const out=new Map();for(const u of a.values())for(const v of b.values()){
    const powers=new Map(u.powers);for(const [id,e] of v.powers){const next=(powers.get(id)||0)+e;if(!Number.isSafeInteger(next)||next>1000000)throw Error('Слишком большая степень для точной нормализации');powers.set(id,next);}const p=[...powers].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0),key=this.key(p),c=qm(u.c,v.c),old=out.get(key),sum=old?qa(old.c,c):c;
    if(sum.n)out.set(key,this.term(p,sum));else out.delete(key);
    if(out.size>this.maxTerms)throw Error('Слишком много членов после раскрытия скобок');
  }return this.guard(out);}
  compareTerms(a,b){const da=a.powers.reduce((s,p)=>s+p[1],0),db=b.powers.reduce((s,p)=>s+p[1],0);if(da!==db)return db-da;const x=new Map(a.powers),y=new Map(b.powers),ids=[...new Set([...x.keys(),...y.keys()])].sort();for(const id of ids){const d=(y.get(id)||0)-(x.get(id)||0);if(d)return d;}return 0;}
  sorted(p){return [...p.values()].sort((a,b)=>this.compareTerms(a,b));}
  lead(p){return this.sorted(p)[0];}
  isOne(p){return p.size===1&&p.has('[]')&&sameQ(p.get('[]').c,ONE);}
  constantOf(p){return !p.size?ZERO:p.size===1&&p.has('[]')?p.get('[]').c:null;}
  quotientTerm(a,b){const p=new Map(a.powers);for(const [id,e] of b.powers){const n=(p.get(id)||0)-e;if(n<0)return null;if(n)p.set(id,n);else p.delete(id);}return this.term([...p].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0),qm(a.c,qi(b.c)));}
  divide(a,b){if(!b.size)throw domainError('Деление на ноль');let rest=new Map(a),result=new Map(),rounds=0;const divisor=this.lead(b);
    while(rest.size){this.tick();if(++rounds>2048)throw Error('Превышен предел деления многочленов');const term=this.quotientTerm(this.lead(rest),divisor);if(!term)break;const mono=new Map([[this.key(term.powers),term]]);result=this.add(result,mono);rest=this.add(rest,this.scale(this.mul(mono,b),q(-1n)));}
    return {result,rest};
  }
  commonMonomial(p){if(!p.size)return new Map();let out=new Map([...p.values()][0].powers);for(const t of p.values()){const powers=new Map(t.powers);for(const [id,e] of out){const n=Math.min(e,powers.get(id)||0);if(n)out.set(id,n);else out.delete(id);}}return out;}
  stripMonomial(p,common){return new Map([...p.values()].map(t=>{const powers=t.powers.map(([id,e])=>[id,e-(common.get(id)||0)]).filter(p=>p[1]);return [this.key(powers),this.term(powers,t.c)];}));}
  monoGcd(a,b){let x=a,y=b;while(y.size){this.tick();const r=this.divide(x,y).rest;x=y;y=r;}return this.scale(x,qi(this.lead(x).c));}
  fraction(p,d){
    if(!d.size)throw domainError('Деление на ноль');if(!p.size)return {p:new Map(),d:this.one()};
    const a=this.commonMonomial(p),b=this.commonMonomial(d),common=new Map();for(const [id,e] of a)if(b.has(id))common.set(id,Math.min(e,b.get(id)));if(common.size){p=this.stripMonomial(p,common);d=this.stripMonomial(d,common);}
    if(!this.isOne(d)&&d.size>1){const div=this.divide(p,d);if(!div.rest.size)return {p:div.result,d:this.one()};
      if(p.size>1){const reverse=this.divide(d,p);if(!reverse.rest.size){p=this.one();d=reverse.result;}else{
        const ids=new Set([...p.values(),...d.values()].flatMap(t=>t.powers.map(a=>a[0]))),degree=Math.max(...[...p.values(),...d.values()].map(t=>t.powers.reduce((n,a)=>n+a[1],0)));
        if(ids.size===1&&degree<=64){const g=this.monoGcd(p,d);if(!this.isOne(g)){p=this.divide(p,g).result;d=this.divide(d,g).result;}}
      }}
    }
    const scale=qi(this.lead(d).c);return {p:this.scale(p,scale),d:this.scale(d,scale)};
  }
  number(c){return {p:this.constant(c),d:this.one()};}
  plus(a,b){return this.fraction(this.add(this.mul(a.p,b.d),this.mul(b.p,a.d)),this.mul(a.d,b.d));}
  negative(a){return {p:this.scale(a.p,q(-1n)),d:a.d};}
  product(a,b){return this.fraction(this.mul(a.p,b.p),this.mul(a.d,b.d));}
  ratio(a,b){return this.fraction(this.mul(a.p,b.d),this.mul(a.d,b.p));}
  power(a,e){let out=this.number(ONE),base=a,n=e<0n?-e:e;while(n){if(n&1n)out=this.product(out,base);n>>=1n;if(n)base=this.product(base,base);}return e<0n?this.ratio(this.number(ONE),out):out;}
  value(a){const p=this.constantOf(a.p),d=this.constantOf(a.d);return p&&d?qm(p,qi(d)):null;}
  dependencies(a){const out=new Set();for(const t of [...a.p.values(),...a.d.values()])for(const [id] of t.powers)for(const d of this.atoms.get(id).deps)out.add(d);return out;}
  polyTree(p){const terms=this.sorted(p).map(t=>{
    const factors=[];if(!sameQ(t.c,ONE)||!t.powers.length)factors.push(['num',String(t.c.n),String(t.c.d)]);
    for(const [id,e] of t.powers){const atom=this.atoms.get(id).tree;factors.push(e===1?atom:['pow',atom,['num',String(e),'1']]);}
    return factors.length===1?factors[0]:['mul',...factors];
  });return !terms.length?['num','0','1']:terms.length===1?terms[0]:['add',...terms];}
  tree(a){return this.isOne(a.d)?this.polyTree(a.p):['div',this.polyTree(a.p),this.polyTree(a.d)];}
  opaque(name,args){return this.atom([name,...args.map(a=>this.tree(a))],[...new Set(args.flatMap(a=>[...this.dependencies(a)]))]);}
  root(n,degree){
    if(n<0n){if(degree%2n===0n)return null;const r=this.root(-n,degree);return r===null?null:-r;}
    let low=0n,high=1n;while(high**degree<n){this.tick();high*=2n;}while(low<=high){this.tick();const middle=(low+high)/2n,p=middle**degree;if(p===n)return middle;if(p<n)low=middle+1n;else high=middle-1n;}return null;
  }
  exponent(base,exponent){
    const e=this.value(exponent),b=this.value(base);if(e&&b&&!b.n&&!e.n)throw domainError('Неопределённость 0^0');if(e&&e.d===1n&&abs(e.n)<=64n)return this.power(base,e.n);
    if(e&&b&&b.n<0n&&e.d%2n===0n)throw domainError('Чётный корень отрицательного числа не определён в действительных числах');
    if(e&&b&&e.d>1n&&e.d<=16n&&abs(e.n)<=64n){const n=this.root(b.n,e.d),d=this.root(b.d,e.d);if(n!==null&&d!==null)return this.power(this.number(q(n,d)),e.n);}
    return this.opaque('pow',[base,exponent]);
  }
  expression(n){
    this.tick();if(!n||n.kind==='hole')throw Error('Выражение не завершено');
    if(n.coefficient_value?.exact)return this.expression(module_registry_expansion.expand(n,{representation:'expression',coefficientOnly:true,units:false,catalogue:this.catalogue}).tree);
    if(n.kind==='quantity'||n.registration?.dotchin)return this.expression(module_measurement_semantics.project(n,this.registry.measurements));
    const children=n.children||[];
    switch(n.kind){
      case 'unit_atom':return this.atom(['unit',n.unitId]);
      case 'expression':if(children.length!==1)throw Error('Не поддержана форма выражения');return this.expression(children[0]);
      case 'variable':{const v=variableInfo(n);return this.atom(v.tree,[v.id]);}
      case 'integer':case 'fractional':return this.number(q(BigInt(n.value||'0')));
      case 'number':{
        const integer=children.find(c=>c.kind==='integer')?.value||'0',fraction=children.find(c=>c.kind==='fractional');if(!fraction)return this.number(q(BigInt(integer)));
        const text=fraction.value||'',scale=10n**BigInt(text.length),period=fraction.children.find(c=>c.kind==='periodic')?.value;
        if(period){const loop=10n**BigInt(period.length)-1n;return this.number(q((BigInt(integer)*scale+BigInt(text||'0'))*loop+BigInt(period),scale*loop));}
        return this.number(q(BigInt(integer)*scale+BigInt(text||'0'),scale));
      }
      case 'binod':{
        const a=this.expression(children[0]),b=this.expression(children[1]);
        if(n.operator==='+')return this.plus(a,b);if(n.operator==='-')return this.plus(a,this.negative(b));if(n.operator==='*')return this.product(a,b);if(n.operator==='/')return this.ratio(a,b);if(n.operator==='^')return this.exponent(a,b);throw Error('Неизвестная операция');
      }
      case 'unod':{
        const a=this.expression(children[0]);if(n.position==='prefix'&&(n.operator==='-'||n.operator==='−'))return this.negative(a);if(n.position==='prefix'&&n.operator==='+')return a;
        if(n.position==='prefix'&&n.operator==='√')return this.exponent(a,this.number(q(1n,2n)));
        if(n.position==='postfix'&&n.operator==='!'){const c=this.value(a);if(c&&(c.d!==1n||c.n<0n))throw domainError('Факториал требует целого неотрицательного числа');if(c&&c.d===1n&&c.n>=0n&&c.n<=256n){let out=1n;for(let i=2n;i<=c.n;i++){this.tick();out*=i;}return this.number(q(out));}}
        if(n.position==='circumfix'&&n.operator==='|'){const c=this.value(a);if(c)return this.number(q(abs(c.n),c.d));return this.opaque('abs',[a]);}
        return this.opaque('unary:'+n.position+':'+n.operator,[a]);
      }
      case 'function':{
        const name=children.find(c=>c.kind==='function_name')?.value,args=children.find(c=>c.kind==='argument_list')?.children.map(c=>this.expression(c))||[];
        if(name==='sqrt'&&args.length===1)return this.exponent(args[0],this.number(q(1n,2n)));
        if(name==='root'&&args.length===2){const degree=this.value(args[1]);if(degree&&!degree.n)throw domainError('Нулевой показатель корня');if(degree)return this.exponent(args[0],this.number(qi(degree)));}
        return this.opaque('function:'+name,args);
      }
      default:throw Error('Эта конструкция пока сравнивается только в составе поддержанного выражения');
    }
  }
  isolate(p,target){
    if(!target)return null;let a=new Map(),b=new Map();
    for(const t of p.values()){
      const power=t.powers.find(v=>v[0]===target.id)?.[1]||0;if(power>1)return null;
      for(const [id] of t.powers)if(id!==target.id&&this.atoms.get(id).deps.has(target.id))return null;
      const powers=t.powers.filter(v=>v[0]!==target.id),piece=new Map([[this.key(powers),this.term(powers,t.c)]]);if(power)a=this.add(a,piece);else b=this.add(b,piece);
    }
    return a.size&&this.constantOf(a)?this.fraction(this.scale(b,q(-1n)),a):null;
  }
  form(tree,target){
    const n=unwrap(tree);
    if(n.kind==='relation'&&n.operator==='∈'){
      const [members,domain]=n.children;
      const canonical=children=>children.map(child=>this.tree(this.expression(child)));
      const arguments_=canonical(members.children);
      let bounds=canonical(domain.children);
      if(domain.mode==='enumeration')bounds=[...new Map(bounds.map(bound=>[JSON.stringify(bound),bound])).values()].sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
      return {kind:'membership',tree:['membership',domain.mode,domain.value??null,domain.includeStart??null,domain.includeEnd??null,arguments_,bounds]};
    }
    if(n.kind==='relation'){
      const difference=this.plus(this.expression(n.children[0]),this.negative(this.expression(n.children[1])));
      if(n.operator==='='){const solved=this.isolate(difference.p,target);if(solved)return {kind:'solved',target,value:solved};const p=difference.p.size?this.scale(difference.p,qi(this.lead(difference.p).c)):difference.p;return {kind:'zero-relation',operator:'=',tree:['relation','=',this.polyTree(p),['num','0','1']]};}
      if(n.operator==='≠'){const p=difference.p.size?this.scale(difference.p,qi(this.lead(difference.p).c)):difference.p;return {kind:'zero-relation',operator:'≠',tree:['relation','≠',this.polyTree(p),['num','0','1']]};}
      let value=difference,operator=n.operator;if(value.p.size){const leading=this.lead(value.p).c;if(leading.n<0n){value=this.negative(value);operator={'<':'>','>':'<','≤':'≥','≥':'≤'}[operator]||operator;}value={p:this.scale(value.p,q(leading.d,abs(leading.n))),d:value.d};}
      return {kind:'ordered-relation',operator,value};
    }
    if(n.kind==='collection'){
      if(n.grouped&&n.children.length===1)return this.form(n.children[0],target);
      const children=n.children.map(c=>this.singleTree(this.form(c,target))),flat=[];for(const c of children){if(c[0]==='logic'&&c[1]===n.operator&&['∧','∨'].includes(n.operator))flat.push(...c.slice(2));else flat.push(c);}
      if(['∧','∨'].includes(n.operator))flat.sort((a,b)=>JSON.stringify(a)<JSON.stringify(b)?-1:JSON.stringify(a)>JSON.stringify(b)?1:0);return {kind:'logic',tree:['logic',n.operator,...flat]};
    }
    return {kind:'expression',value:this.expression(n)};
  }
  singleTree(form){if(form.tree)return form.tree;if(form.kind==='solved')return ['relation','=',form.target.tree,this.tree(form.value)];if(form.kind==='ordered-relation')return ['relation',form.operator,this.tree(form.value),['num','0','1']];return this.tree(form.value);}
  pairTrees(a,b){
    if(a.kind!==b.kind)return [this.singleTree(a),this.singleTree(b)];
    if(a.tree||b.tree)return [this.singleTree(a),this.singleTree(b)];
    if(a.kind==='ordered-relation'&&a.operator!==b.operator)return [this.singleTree(a),this.singleTree(b)];
    const denominator=this.polyTree(this.mul(a.value.d,b.value.d)),left=['div',this.polyTree(this.mul(a.value.p,b.value.d)),denominator],right=['div',this.polyTree(this.mul(b.value.p,a.value.d)),denominator];
    if(a.kind==='solved')return [['relation','=',a.target.tree,left],['relation','=',b.target.tree,right]];
    if(a.kind==='ordered-relation')return [['relation',a.operator,left,['num','0','1']],['relation',b.operator,right,['num','0','1']]];
    return [left,right];
  }
}
// Registry domain laws are projected from the confirmed structural tree.
// They never replay source text or mutate EDIT. Intervals use exact rationals;
// conditions that cannot be projected independently remain explicit set builders.
// Exact interval projection onto the integer lattice for declared discrete domains.
function integerIntervals(parts){
  const floor=x=>{const n=BigInt(x.n),d=BigInt(x.d),q=n/d;return q-(n<0n&&n%d?1n:0n);};
  const ceil=x=>-floor({n:String(-BigInt(x.n)),d:x.d});
  const out=[];
  for(const p of parts){
    const lo=p.lo===null?null:ceil(p.lo)+(p.lc?0n:BigInt(p.lo.n)%BigInt(p.lo.d)===0n?1n:0n),hi=p.hi===null?null:floor(p.hi)-(p.hc?0n:BigInt(p.hi.n)%BigInt(p.hi.d)===0n?1n:0n);
    if(lo!==null&&hi!==null&&lo>hi)continue;
    const next={lo:lo===null?null:{n:String(lo),d:'1'},hi:hi===null?null:{n:String(hi),d:'1'},lc:lo!==null,hc:hi!==null},last=out.at(-1);
    if(last&&(last.hi===null||lo===null||lo<=BigInt(last.hi.n)+1n)){if(last.hi!==null&&(hi===null||hi>BigInt(last.hi.n))){last.hi=next.hi;last.hc=next.hc;}}
    else out.push(next);
  }
  return out;
}
function deriveRestrictions(tree,registry=module_3.registry,options={}){
  const algebra=new Algebra(options),variables=new Map(),conditions=[],seen=new Set();
  let pending=false,impossible=false;const unsupported=[],analysisRoots=[tree],scannedBounds=new Set([recordKey(tree)]);
  const walk=(n,fn)=>{if(!n)return;fn(n);for(const c of n.children||[])walk(c,fn);};
  const vars=n=>{const ids=new Set();walk(n,c=>{if(c.kind==='variable')ids.add(variableInfo(c).id);});return [...ids];};
  const incomplete=n=>{let bad=!n;walk(n,c=>{if(c.kind==='hole')bad=true;});return bad;};
  const args=n=>n.children?.find(c=>c.kind==='argument_list')?.children||[];
  const value=n=>{try{return algebra.value(algebra.expression(n));}catch{return null;}};
  const numberNode=n=>n<0n?{kind:'unod',position:'prefix',operator:'−',children:[numberNode(-n)]}:{kind:'number',children:[{kind:'integer',value:String(n),children:[]}]};
  const boundNode=bound=>{
    if(bound?.kind){let numeric=null;try{numeric=algebra.value(algebra.expression(bound));}catch{}return {tree:bound,value:numeric};}
    let value;
    if(bound&&typeof bound==='object'&&bound.n!==undefined)value=q(BigInt(bound.n),BigInt(bound.d??1));
    else {
      const text=String(bound??0),fraction=text.match(/^([+-]?\d+)\/(\d+)$/);
      if(fraction)value=q(BigInt(fraction[1]),BigInt(fraction[2]));
      else {const decimal=text.match(/^([+-]?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i);if(!decimal)throw Error('Неизвестная граница ограничения');const scale=(decimal[3]||'').length-Number(decimal[4]||0);if(!Number.isSafeInteger(scale)||Math.abs(scale)>1000)throw Error('Слишком большая граница ограничения');const numerator=BigInt(decimal[2]+(decimal[3]||''))*(decimal[1]==='-'?-1n:1n);value=scale>=0?q(numerator,10n**BigInt(scale)):q(numerator*10n**BigInt(-scale));}
    }
    return {value,tree:value.d===1n?numberNode(value.n):{kind:'binod',operator:'/',children:[numberNode(value.n),numberNode(value.d)]}};
  };
  const format=n=>{
    if(!n||n.kind==='hole')return '…';const cs=n.children||[];
    switch(n.kind){
      case 'expression':return cs.map(format).join('');
      case 'variable':return variableInfo(n).label;
      case 'integer':case 'fractional':case 'periodic':return n.value||'0';
      case 'number':{const integer=cs.find(c=>c.kind==='integer')?.value||'0',f=cs.find(c=>c.kind==='fractional'),period=f?.children?.find(c=>c.kind==='periodic')?.value;return integer+(f?','+(f.value||'')+(period?'('+period+')':''):'');}
      case 'binod':return '('+format(cs[0])+({'*':'·','-':'−'}[n.operator]||n.operator)+format(cs[1])+')';
      case 'unod':return n.position==='circumfix'?'|'+format(cs[0])+'|':n.position==='postfix'?'('+format(cs[0])+')'+n.operator:n.operator+'('+format(cs[0])+')';
      case 'function':return cs.find(c=>c.kind==='function_name')?.value+'('+args(n).map(format).join('; ')+')';
      default:return cs.map(format).join(' ');
    }
  };
  walk(tree,n=>{if(n.kind==='variable'){const v=variableInfo(n);if(!variables.has(v.id))variables.set(v.id,{...v,intervals:[{lo:null,hi:null,lc:false,hc:false}],residual:[]});}});
  const add=(expression,relation,source,bound=0,quantityConstraint=null,registryConstraint=null)=>{
    if(incomplete(expression)){pending=true;return;}
    let right;try{right=boundNode(bound);}catch(error){right={tree:numberNode(0n),error:error.message};}
    if(incomplete(right.tree)){pending=true;return;}
    if(!options.skipMathData&&relation!=='predicate')expression=mathRuntime.constant(expression)||expression;
    const n=unwrap(expression),cs=n.children||[];
    // Logarithms map zero comparisons to the argument's boundary at one.
    // Their positive-argument/base laws are still scanned on the real AST.
    if(right.value?.n===0n&&n.kind==='function'){
      const name=cs.find(c=>c.kind==='function_name')?.value,a=args(n);
      if(name==='ln'&&a.length===1&&['≠','=','>','≥','<','≤'].includes(relation)){add(a[0],relation,source,1,quantityConstraint,registryConstraint);return;}
      if(name==='log'&&a.length===2&&['=','≠'].includes(relation)){add(a[0],relation,source,1,quantityConstraint,registryConstraint);return;}
    }
    // Zero-preserving operations transfer denominator restrictions to their
    // atomic factors without discarding the original nested domain laws.
    if(relation==='≠'&&right.value?.n===0n){
      if(n.kind==='binod'&&['*','/'].includes(n.operator)){add(cs[0],'≠',source);add(cs[1],'≠',source);return;}
      if(n.kind==='binod'&&n.operator==='^'){const exponent=value(cs[1]);if(exponent&&exponent.n!==0n&&exponent.d===1n){add(cs[0],'≠',source);return;}}
      if(n.kind==='unod'){
        if(n.operator==='√'){add(cs[0],'>',source);return;}
        if(['+','-','−','|'].includes(n.operator)){add(cs[0],'≠',source);return;}
      }
      if(n.kind==='function'){
        const name=n.children.find(c=>c.kind==='function_name')?.value,a=args(n);
        if(name==='sqrt'&&a.length===1){add(a[0],'>',source);return;}
        if(name==='root'&&a.length===2){const degree=value(a[1]);if(degree&&degree.n!==0n){add(a[0],degree.n%2n===0n?'>':'≠',source);return;}}
      }
    }
    const predicateKey=relation==='predicate'?JSON.stringify(registryConstraint.predicate):'';
    const key=recordKey(expression)+'|'+relation+'|'+recordKey(right.tree)+'|'+(right.error||'')+'|'+predicateKey;
    if(seen.has(key))return;seen.add(key);
    for(const root of [expression,right.tree])walk(root,n=>{if(n.kind==='variable'){const v=variableInfo(n);if(!variables.has(v.id))variables.set(v.id,{...v,intervals:[{lo:null,hi:null,lc:false,hc:false}],residual:[]});}});
    conditions.push({expression,bound:right.tree,relation,source,quantityConstraint,registryConstraint,boundError:right.error,variables:[...new Set([...vars(expression),...vars(right.tree)])],text:format(expression)+(relation==='real'?' ∈ ℝ':relation==='rational'?' ∈ ℚ':relation==='integer'?' ∈ ℤ':
      relation==='predicate'?registryConstraint.predicate[0]==='not'?' ∉ '+({real:'ℝ',rational:'ℚ',integer:'ℤ',positive_integer:'ℕ'}[registryConstraint.predicate[1][0]]):' определено':' '+relation+' '+format(right.tree))});
    if(bound?.kind){const identity=recordKey(bound);if(!scannedBounds.has(identity)){scannedBounds.add(identity);analysisRoots.push(bound);}}
  };
  // The initial domain is an independent snapshot of the history session.
  // Reapply its predicates before current laws, including vanished variables.
  const intrinsicRows=[];
  walk(tree,n=>{if(n.kind==='variable'&&n.physical_record?.quantity_id&&!n.valueSubject)intrinsicRows.push({id:n.id,symbol:n.children[0].displayLabel?.split(' (')[0]||n.physical_record.symbol,selection:n.physical_record});});
  const intrinsic=module_fis_constraints.declarations(tree,intrinsicRows,registry,options);
  const inherited=module_fis_constraints.merge(options.inheritedRestrictions,intrinsic,{conditions:mathRuntime.membershipConditions(tree)});
  if(inherited){
    for(const component of inherited.components)if(!variables.has(component.id))variables.set(component.id,{id:component.id,label:component.label,intervals:[{lo:null,hi:null,lc:false,hc:false}],residual:[]});
    for(const condition of inherited.conditions)add(condition.expression,condition.relation,condition.source,condition.bound,condition.quantityConstraint,condition.registryConstraint);
    pending=pending||inherited.pending;impossible=impossible||inherited.impossible;
    unsupported.push(...inherited.unsupported);
  }
  const scanRules=n=>{
    const rules=n.unitExpression?[]:registry.blocks[n.kind]?.domainRules||[],cs=n.children||[];
    for(const rule of rules){
      if(rule.when?.operator&&n.operator!==rule.when.operator)continue;
      if(rule.when?.position&&n.position!==rule.when.position)continue;
      if(rule.when?.name&&cs.find(c=>c.kind==='function_name')?.value!==rule.when.name)continue;
      if(rule.when?.arity!==undefined&&args(n).length!==rule.when.arity)continue;
      const operands=rule.argument!==undefined?args(n):cs,target=operands[rule.argument??rule.operand];
      if(rule.degreeArgument!==undefined){
        const degreeNode=args(n)[rule.degreeArgument];
        if(incomplete(degreeNode)){pending=true;continue;}
        const degree=value(degreeNode);
        if(!degree){add(n,'real',rule.id);continue;}
        if(!degree.n)continue; // The separate degree-nonzero law reports this.
        const relation=degree.n%2n===0n?(degree.n>0n?'≥':'>'):(degree.n<0n?'≠':null);
        if(relation)add(target,relation,rule.id);
      }else add(target,rule.relation,rule.id,rule.bound??0);
    }
  };
  const scanUnconditional=node=>{
    if(!node||node.kind==='collection'&&['∨','⊕','⇒','⇔'].includes(node.operator))return;
    scanRules(node);
    (node.children||[]).forEach(scanUnconditional);
  };
  if(!options.skipMathData){
    // Use the already established facts, including the block's assertions, to
    // derive obligations. Keep that evidence separate from candidate conditions.
    const evidence=conditions.length?deriveRestrictions(numberNode(1n),registry,{
      ...options,skipMathData:true,inheritedRestrictions:module_fis_constraints.merge(options.domain,{conditions,pending,impossible,unsupported})
    }):options.domain;
    for(let i=0;i<analysisRoots.length;i++){
      const extra=mathRuntime.requirements(analysisRoots[i],{...options,registry,domain:evidence});
      for(const c of extra.conditions)add(c.expression,c.relation,c.source,c.bound,null,c.registryConstraint);
      unsupported.push(...extra.unsupported);
    }
  }
  for(const root of analysisRoots)scanUnconditional(root);
  const compare=(a,b)=>{const d=a.n*b.d-b.n*a.d;return d<0n?-1:d>0n?1:0;};
  const same=(a,b)=>a===null&&b===null||a!==null&&b!==null&&compare(a,b)===0;
  const interval=(lo,hi,lc=false,hc=false)=>({lo,hi,lc:lo!==null&&lc,hc:hi!==null&&hc});
  const normalize=parts=>{
    const sorted=parts.filter(p=>p.lo===null||p.hi===null||compare(p.lo,p.hi)<0||compare(p.lo,p.hi)===0&&p.lc&&p.hc).sort((a,b)=>a.lo===null?b.lo===null?0:-1:b.lo===null?1:compare(a.lo,b.lo));
    const out=[];for(const p of sorted){const old=out.at(-1);if(!old){out.push({...p});continue;}
      if(old.hi===null||p.lo===null||compare(old.hi,p.lo)>0||compare(old.hi,p.lo)===0&&(old.hc||p.lc)){
        if(same(old.lo,p.lo))old.lc=old.lc||p.lc;
        if(old.hi!==null&&(p.hi===null||compare(p.hi,old.hi)>0)){old.hi=p.hi;old.hc=p.hc;}else if(same(old.hi,p.hi))old.hc=old.hc||p.hc;
      }else out.push({...p});
    }return out;
  };
  const intersect=(a,b)=>{
    const out=[];for(const x of a)for(const y of b){
      let lo,hi,lc,hc;
      if(x.lo===null){lo=y.lo;lc=y.lc;}else if(y.lo===null){lo=x.lo;lc=x.lc;}else {const c=compare(x.lo,y.lo);lo=c>=0?x.lo:y.lo;lc=c===0?x.lc&&y.lc:c>0?x.lc:y.lc;}
      if(x.hi===null){hi=y.hi;hc=y.hc;}else if(y.hi===null){hi=x.hi;hc=x.hc;}else {const c=compare(x.hi,y.hi);hi=c<=0?x.hi:y.hi;hc=c===0?x.hc&&y.hc:c<0?x.hc:y.hc;}
      out.push(interval(lo,hi,lc,hc));
    }return normalize(out);
  };
  const relations={'=':s=>s===0,'≠':s=>s!==0,'<':s=>s<0,'>':s=>s>0,'≤':s=>s<=0,'≥':s=>s>=0};
  const accepts=(sign,relation)=>relations[relation](sign);
  const coefficients=(polynomial,id)=>{
    const out=[ZERO,ZERO,ZERO];
    for(const t of polynomial.values()){
      if(!t.powers.length){out[0]=qa(out[0],t.c);continue;}
      if(t.powers.length!==1||t.powers[0][0]!==id||t.powers[0][1]>2)return null;
      const degree=t.powers[0][1];out[degree]=qa(out[degree],t.c);
    }return out;
  };
  const roots=cs=>{
    const [c,b,a]=cs;
    if(!a.n)return b.n?[qm(qn(c),qi(b))]:[];
    const discriminant=qa(qm(b,b),qn(qm(q(4n),qm(a,c))));if(discriminant.n<0n)return [];
    const numerator=algebra.root(discriminant.n,2n),denominator=algebra.root(discriminant.d,2n);if(numerator===null||denominator===null)return null;
    const delta=q(numerator,denominator),divisor=qi(qm(q(2n),a));
    return [qm(qa(qn(b),qn(delta)),divisor),qm(qa(qn(b),delta),divisor)];
  };
  const at=(cs,x)=>qa(cs[0],qm(x,qa(cs[1],qm(x,cs[2]))));
  const solve=(fraction,relation,id)=>{
    const p=coefficients(fraction.p,id),d=coefficients(fraction.d,id);if(!p||!d)return null;
    if(d.every(c=>!c.n))return [];
    const r1=roots(p),r2=roots(d);if(!r1||!r2)return null;
    const cuts=[...r1,...r2].sort(compare).filter((r,i,a)=>!i||compare(a[i-1],r)!==0),out=[];
    const ok=x=>{const denominator=at(d,x);if(!denominator.n)return false;const numerator=at(p,x),sign=numerator.n===0n?0:(numerator.n>0n)===(denominator.n>0n)?1:-1;return accepts(sign,relation);};
    for(let i=0;i<=cuts.length;i++){
      const lo=cuts[i-1]||null,hi=cuts[i]||null,sample=lo&&hi?qm(qa(lo,hi),q(1n,2n)):lo?qa(lo,ONE):hi?qa(hi,qn(ONE)):ZERO;
      if(ok(sample))out.push(interval(lo,hi));if(hi&&ok(hi))out.push(interval(hi,hi,true,true));
    }return normalize(out);
  };
  const globals=[];
  for(const condition of conditions){
    let solved=null,fraction=null;
    condition.disposition='residual';
    condition.canonical=JSON.stringify(['predicate',condition.relation,JSON.parse(recordKey(condition.expression)),JSON.parse(recordKey(condition.bound))]);
    const supported=['real','rational','integer','predicate'].includes(condition.relation)||Object.hasOwn(relations,condition.relation);
    if(!supported||condition.boundError){condition.disposition='unsupported';unsupported.push({source:condition.source,reason:condition.boundError||'Неизвестное отношение '+condition.relation});}
    else try{
      if(condition.relation==='integer'){
        const fraction=algebra.expression(condition.expression),constant=algebra.value(fraction);
        condition.canonical=JSON.stringify(['integer',algebra.tree(fraction)]);
        if(constant){const ok=constant.d===1n;condition.disposition=ok?'constant-true':'constant-false';if(!ok)impossible=true;continue;}
        if(unwrap(condition.expression).kind==='variable'&&condition.variables.length===1){variables.get(condition.variables[0]).integer=true;continue;}
      }else if(['real','rational'].includes(condition.relation)){
        condition.canonical=JSON.stringify([condition.relation,algebra.tree(algebra.expression(condition.expression))]);
        if(condition.relation==='rational'&&value(condition.expression))condition.disposition='constant-true';
      }else if(condition.relation==='predicate'){
        condition.canonical=JSON.stringify(['obligation',condition.registryConstraint.predicate]);
      }else {
        fraction=algebra.plus(algebra.expression(condition.expression),algebra.negative(algebra.expression(condition.bound)));const constant=algebra.value(fraction);
        if(constant){const ok=accepts(compare(constant,ZERO),condition.relation);condition.disposition=ok?'constant-true':'constant-false';if(!ok)impossible=true;continue;}
        const proposition={kind:'relation',operator:condition.relation,children:[condition.expression,condition.bound]};
        condition.canonical=JSON.stringify(algebra.singleTree(algebra.form(proposition,null)));
        if(condition.variables.length===1)solved=solve(fraction,condition.relation,condition.variables[0]);
      }
    }catch(error){condition.reason=error.message;if(error.code==='UNDEFINED_EXPRESSION'){condition.disposition='invalid';impossible=true;continue;}}
    if(solved!==null){condition.disposition='solved';const component=variables.get(condition.variables[0]);component.intervals=intersect(component.intervals,solved);if(!component.intervals.length)impossible=true;}
    else if(!condition.variables.length)globals.push(condition.text);
  }
  // Arc consistency over signs selects only branches compatible with the
  // component ranges already declared by fis_data and the current domain laws.
  // Unresolved coupled predicates remain in the proof, never in the component UI.
  const signsAll=[-1,0,1],numericCache=new WeakMap();let projectionChanges=0;
  const exact=n=>{if(!n||typeof n!=='object')return null;if(!numericCache.has(n))numericCache.set(n,value(n));return numericCache.get(n);};
  const cutSigns={[-1]:[interval(null,ZERO)],0:[interval(ZERO,ZERO,true,true)],1:[interval(ZERO,null)]};
  const signature=parts=>parts.map(p=>[p.lo&&p.lo.n+'/'+p.lo.d,p.hi&&p.hi.n+'/'+p.hi.d,p.lc,p.hc].join(':')).join('|');
  const update=(component,parts)=>{
    const next=intersect(component.intervals,parts);if(signature(next)===signature(component.intervals))return;
    component.intervals=next;projectionChanges++;if(!next.length)impossible=true;
  };
  const componentSigns=component=>signsAll.filter(s=>intersect(component.intervals,cutSigns[s]).length);
  const binarySigns=(op,a,b)=>{
    if(op==='/')return b===0?[]:[a*b];if(op==='*')return [a*b];
    if(op==='-')b=-b;
    return a===0?[b]:b===0?[a]:a===b?[a]:signsAll;
  };
  const powerSigns=(s,e)=>{
    if(!e)return signsAll;if(s===0)return e.n>0n?[0]:[];
    if(s<0&&e.d%2n===0n)return [];
    return [s<0&&abs(e.n)%2n===1n?-1:1];
  };
  const lnSigns=argument=>{
    const constant=exact(argument);if(constant)return constant.n>0n?[compare(constant,ONE)]:[];
    const ids=vars(argument);if(ids.length!==1)return signsAll;
    try{
      const fraction=algebra.plus(algebra.expression(argument),algebra.number(q(-1n))),component=variables.get(ids[0]);
      const solutions=signsAll.map(s=>solve(fraction,{'-1':'<',0:'=',1:'>'}[s],ids[0]));
      if(solutions.some(parts=>parts===null))return signsAll;
      return signsAll.filter((s,i)=>intersect(component.intervals,solutions[i]).length);
    }catch{return signsAll;}
  };
  const signs=n=>{
    n=unwrap(n);if(!n)return signsAll;const constant=exact(n);if(constant)return [compare(constant,ZERO)];
    const cs=n.children||[];
    if(n.kind==='variable')return componentSigns(variables.get(variableInfo(n).id));
    if(n.kind==='unit_atom')return [1];
    if(n.kind==='binod'){
      if(n.operator==='^')return [...new Set(signs(cs[0]).flatMap(s=>powerSigns(s,exact(cs[1]))))];
      if(['+','-','*','/'].includes(n.operator))return [...new Set(signs(cs[0]).flatMap(a=>signs(cs[1]).flatMap(b=>binarySigns(n.operator,a,b))))];
    }
    if(n.kind==='unod'){
      if(['-','−'].includes(n.operator))return signs(cs[0]).map(s=>-s);
      if(n.operator==='+')return signs(cs[0]);
      if(n.operator==='|')return [...new Set(signs(cs[0]).map(Math.abs))];
      if(n.operator==='√')return signs(cs[0]).filter(s=>s>=0);
    }
    if(n.kind==='function'){
      const name=cs.find(c=>c.kind==='function_name')?.value,a=args(n);
      if(name==='sqrt')return signs(a[0]).filter(s=>s>=0);
      if(name==='root'){const degree=exact(a[1]);return degree?.n?[...new Set(signs(a[0]).flatMap(s=>powerSigns(s,qi(degree))))]:signsAll;}
      if(name==='ln')return lnSigns(a[0]);
      if(name==='log')return [...new Set(lnSigns(a[0]).flatMap(x=>lnSigns(a[1]).flatMap(b=>binarySigns('/',x,b))))];
      if(name==='exp')return [1];
    }
    return signsAll;
  };
  const narrowLogArgument=(argument,allowed)=>{
    const ids=vars(argument);if(ids.length!==1)return;
    try{
      const fraction=algebra.plus(algebra.expression(argument),algebra.number(q(-1n)));
      const solutions=allowed.map(s=>solve(fraction,{'-1':'<',0:'=',1:'>'}[s],ids[0]));
      if(solutions.every(parts=>parts!==null))update(variables.get(ids[0]),normalize(solutions.flat()));
    }catch{}
  };
  const narrow=(n,allowed)=>{
    n=unwrap(n);if(!n)return;const possible=signs(n).filter(s=>allowed.includes(s));if(!possible.length){impossible=true;return;}
    const cs=n.children||[];
    if(n.kind==='variable'){update(variables.get(variableInfo(n).id),normalize(possible.flatMap(s=>cutSigns[s])));return;}
    if(n.kind==='binod'&&['+','-','*','/'].includes(n.operator)){
      const left=signs(cs[0]),right=signs(cs[1]),pairs=left.flatMap(a=>right.filter(b=>binarySigns(n.operator,a,b).some(s=>possible.includes(s))).map(b=>[a,b]));
      narrow(cs[0],[...new Set(pairs.map(p=>p[0]))]);narrow(cs[1],[...new Set(pairs.map(p=>p[1]))]);return;
    }
    if(n.kind==='binod'&&n.operator==='^'){
      const e=exact(cs[1]);if(e)narrow(cs[0],signs(cs[0]).filter(s=>powerSigns(s,e).some(out=>possible.includes(out))));return;
    }
    if(n.kind==='unod'){
      if(['-','−'].includes(n.operator))narrow(cs[0],possible.map(s=>-s));
      else if(n.operator==='+')narrow(cs[0],possible);
      else if(n.operator==='|')narrow(cs[0],signs(cs[0]).filter(s=>possible.includes(Math.abs(s))));
      else if(n.operator==='√')narrow(cs[0],possible.filter(s=>s>=0));return;
    }
    if(n.kind==='function'){
      const name=cs.find(c=>c.kind==='function_name')?.value,a=args(n);
      if(name==='sqrt')narrow(a[0],possible.filter(s=>s>=0));
      else if(name==='root'){const degree=exact(a[1]);if(degree?.n)narrow(a[0],signs(a[0]).filter(s=>powerSigns(s,qi(degree)).some(out=>possible.includes(out))));}
      else if(name==='ln')narrowLogArgument(a[0],possible);
      else if(name==='log'){
        const pairs=lnSigns(a[0]).flatMap(x=>lnSigns(a[1]).filter(b=>binarySigns('/',x,b).some(s=>possible.includes(s))).map(b=>[x,b]));
        narrowLogArgument(a[0],[...new Set(pairs.map(p=>p[0]))]);narrowLogArgument(a[1],[...new Set(pairs.map(p=>p[1]))]);
      }
    }
  };
  const projections=conditions.filter(c=>c.variables.length&&Object.hasOwn(relations,c.relation)&&!['invalid','unsupported'].includes(c.disposition)).map(condition=>({condition,expression:exact(condition.bound)?.n===0n?condition.expression:{kind:'binod',operator:'-',children:[condition.expression,condition.bound]},allowed:signsAll.filter(s=>accepts(s,condition.relation))}));
  let projectionRounds=0,converged=false;
  for(;projectionRounds<Math.min(128,6*variables.size+conditions.length+1)&&!impossible;projectionRounds++){
    const before=projectionChanges;for(const p of projections)narrow(p.expression,p.allowed);
    if(projectionChanges===before){converged=true;break;}
  }
  for(const p of projections)if(p.condition.disposition==='residual'&&signs(p.expression).every(s=>p.allowed.includes(s)))p.condition.disposition='component-proved';
  for(const condition of conditions)if(condition.disposition==='residual')for(const id of condition.variables)variables.get(id).residual.push(condition.text);
  const rational=c=>c.d===1n?String(c.n):String(c.n)+'/'+String(c.d);
  const domain=parts=>{
    if(!parts.length)return '∅';if(parts.length===1&&parts[0].lo===null&&parts[0].hi===null)return 'ℝ';
    if(parts.length===2&&parts[0].lo===null&&parts[1].hi===null&&!parts[0].hc&&!parts[1].lc&&same(parts[0].hi,parts[1].lo))return 'ℝ ∖ {'+rational(parts[0].hi)+'}';
    return parts.map(p=>p.lo!==null&&p.hi!==null&&compare(p.lo,p.hi)===0?'{'+rational(p.lo)+'}':(p.lc?'[':'(')+(p.lo===null?'−∞':rational(p.lo))+'; '+(p.hi===null?'+∞':rational(p.hi))+(p.hc?']':')')).join(' ∪ ');
  };
  for(const v of variables.values())if(v.integer){v.intervals=integerIntervals(v.intervals).map(p=>({...p,lo:p.lo?q(BigInt(p.lo.n)):null,hi:p.hi?q(BigInt(p.hi.n)):null}));if(!v.intervals.length)impossible=true;}
  if(!options.skipMathData&&!impossible&&!pending&&!unsupported.length){
    const negative=conditions.filter(c=>c.relation==='predicate'&&c.registryConstraint.predicate[0]==='not');
    const proofDomain={components:[],conditions:conditions.filter(c=>!negative.includes(c)),pending,impossible,unsupported};
    if(negative.some(c=>mathRuntime.prove(c.registryConstraint.predicate[1],{...options,registry,domain:proofDomain})===true))
      impossible=true;
  }
  const components=[...variables.values()].map(v=>{
    let set=impossible?'∅':v.integer?(domain(v.intervals)==='ℝ'?'ℤ':'ℤ ∩ '+domain(v.intervals)):domain(v.intervals);
    const dependentExclusions=[];
    const residual=[...new Set(v.residual)],text=impossible||!residual.length?v.label+' ∈ '+set:v.label+' ∈ { '+v.label+' ∈ '+set+' | '+residual.join(' ∧ ')+' }';
    return {id:v.id,label:v.label,symbol:v.label.split(' (')[0],...(v.integer?{integer:true}:{}),domain:set,dependentExclusions,residual,text,intervals:v.intervals.map(p=>({lo:p.lo?{n:String(p.lo.n),d:String(p.lo.d)}:null,hi:p.hi?{n:String(p.hi.n),d:String(p.hi.d)}:null,lc:p.lc,hc:p.hc}))};
  });
  return {components,conditions,globals,impossible,pending,unsupported,complete:!pending&&!unsupported.length,projection:{method:'component-sign-consistency',rounds:projectionRounds,converged}};
}

// Prove D(initial) ⊆ D(current). Historical restrictions remain assumptions
// even when algebraic cancellation broadens the current expression's domain.
// Display strings never participate in the proof.
function solutionRangeMatch(reference,candidate,target=null,options={}){
  const base={id:'solutionRanges',implemented:true,ok:false,status:'unknown'};
  if(!reference||!candidate)return {...base,reason:'Ожидание завершения выражения'};
  try{
    const registry=options.registry||module_3.registry;
    const left=options.initialDomain||deriveRestrictions(reference,registry,options),right=options.candidateDomain||deriveRestrictions(candidate,registry,options);
    const unrestricted=[{lo:null,hi:null,lc:false,hc:false}];
    const ids=[...new Set([...left.components,...right.components].map(c=>c.id))].sort();
    const integerIds=new Set(left.components.filter(c=>c.integer).map(c=>c.id));
    const prepare=analysis=>({
      components:ids.map(id=>{const component=analysis.components.find(c=>c.id===id),intervals=component?.intervals||unrestricted;return {id,label:component?.label||[...left.components,...right.components].find(c=>c.id===id).label,intervals:integerIds.has(id)?integerIntervals(intervals):intervals};}),
      predicates:[...new Set(analysis.conditions.filter(c=>c.disposition==='residual').map(c=>c.canonical))].sort(),
      conditionCount:analysis.conditions.length,
      conditions:analysis.conditions.map(c=>({source:c.source||null,relation:c.relation,disposition:c.disposition,canonical:c.canonical})),
      impossible:analysis.impossible,pending:analysis.pending,unsupported:analysis.unsupported
    });
    const a=prepare(left),b=prepare(right),proof={preparedReference:a,preparedCandidate:b,registryVersion:registry.version||null};
    if(a.pending||b.pending)return {...base,...proof,reason:'Ограничения ещё не завершены'};
    if(a.unsupported.length||b.unsupported.length)return {...base,...proof,reason:'Не удалось проверить все условия области допустимых значений'};
    if(a.impossible||b.impossible){
      // Truth-set comparisons can legitimately match two empty sets. For
      // ordinary history-ODZ preservation an empty domain is not admissible.
      if(options.compareEmptySets&&options.focus==='set-equivalence'){
        const equal=!!a.impossible===!!b.impossible;
        return {...base,...proof,ok:equal,status:equal?'match':'different',
          reason:equal?'Пустые множества истинности совпадают':'Множества истинности различаются: одно пусто'};
      }
      return {...base,...proof,status:'empty',reason:'У выражения нет допустимых значений'};
    }
    const compare=(x,y)=>{const d=BigInt(x.n)*BigInt(y.d)-BigInt(y.n)*BigInt(x.d);return d<0n?-1:d>0n?1:0;};
    const covers=(outer,inner)=>{
      const lo=outer.lo===null||inner.lo!==null&&(compare(outer.lo,inner.lo)<0||compare(outer.lo,inner.lo)===0&&(!inner.lc||outer.lc));
      const hi=outer.hi===null||inner.hi!==null&&(compare(outer.hi,inner.hi)>0||compare(outer.hi,inner.hi)===0&&(!inner.hc||outer.hc));
      return lo&&hi;
    };
    const uncovered=a.components.filter((component,i)=>!component.intervals.every(part=>b.components[i].intervals.some(outer=>covers(outer,part))));
    // Every candidate residual predicate needs an explicit initial assumption.
    // Additional initial conditions may disappear after cancellation.
    const assumptions=new Set(a.conditions.map(c=>c.canonical));
    const unproved=b.predicates.filter(predicate=>!assumptions.has(predicate)&&(options.skipMathData||mathRuntime.proveCondition(right.conditions.find(c=>c.canonical===predicate),{...options,registry,domain:left})!==true));
    const inclusion={direction:'reference-subset-candidate',intervalsProved:!uncovered.length,unprovedPredicates:unproved};
    if(!uncovered.length&&!unproved.length){
      const equal=JSON.stringify(a.components)===JSON.stringify(b.components)&&JSON.stringify(a.predicates)===JSON.stringify(b.predicates);
      return {...base,...proof,inclusion,ok:true,status:equal?'match':'included',reason:'Исходная область допустимых значений включена в текущую',mode:b.predicates.length?'intervals-and-predicates':'exact-intervals'};
    }
    // Residual assumptions can shrink the interval projection. A failed
    // interval inclusion alone is a counterexample only without those assumptions.
    if(uncovered.length&&!a.predicates.length)return {...base,...proof,inclusion,status:'different',variables:uncovered.map(c=>c.label),reason:'Текущая область не включает исходную: '+uncovered.map(c=>c.label).join(', ')};
    return {...base,...proof,inclusion,reason:'Включение исходной области в текущую не доказано'};
  }catch(error){return {...base,reason:'Не удалось сравнить области допустимых значений: '+error.message};}
}

// Denominators, even roots and logarithms contribute their component domains.
// The operands are read from the existing semantic AST, never from UI text.
function constructionRestrictions(tree,registry,options={}){
  const C=module_fis_constraints,algebra=new Algebra({...options,registry}),domains=[],seen=new Set();
  const collect=(subject,root=subject)=>{
    const key=recordKey(root)+'|'+recordKey(subject);if(seen.has(key))return;seen.add(key);
    const conditions=subject?[{expression:structuredClone(subject),relation:'≠',source:'denominator',bound:{kind:'number',children:[{kind:'integer',value:'0',children:[]}]}}]:[];
    const inherited=C.merge(options.inheritedRestrictions,options.initialDomain,options.originalDomain,{conditions});
    domains.push(C.derive(root,registry,{...options,inheritedRestrictions:inherited},deriveRestrictions));
  };
  const visit=n=>{
    if(!n||n.kind==='collection'&&['∨','⊕','⇒','⇔'].includes(n.operator))return;
    const cs=n.children||[];
    if(n.kind==='binod'&&n.operator==='/')collect(cs[1]);
    if(n.kind==='binod'&&n.operator==='^'){
      let exponent=null;try{exponent=algebra.value(algebra.expression(cs[1]));}catch{}
      if(options.onlyDenominators){if(exponent?.n<0n)collect(cs[0],n);}
      else collect(null,n); // Every power is checked by the shared mathematical ODZ interpreter.
    }
    if(n.kind==='function'&&cs.find(c=>c.kind==='function_name')?.value==='root'){
      const args=cs.find(c=>c.kind==='argument_list')?.children||[];let degree=null;
      try{degree=algebra.value(algebra.expression(args[1]));}catch{}
      if(degree?.n<0n)collect(args[0],n);
      else if(!options.onlyDenominators&&degree?.n&&degree.n%2n===0n)collect(null,n);
    }
    if(!options.onlyDenominators&&(n.kind==='unod'&&n.operator==='√'||n.kind==='function'&&['sqrt','ln','log'].includes(cs.find(c=>c.kind==='function_name')?.value)))collect(null,n);
    for(const child of cs)visit(child);
  };visit(tree);
  return {...C.merge(...domains),occurrenceCount:seen.size};
}
function denominatorRestrictions(tree,registry,options={}){return constructionRestrictions(tree,registry,{...options,onlyDenominators:true});}
function accumulateDomains(reference,candidate,options={}){
  const C=module_fis_constraints,registry=options.registry||module_measurements.registry;
  const derive=(tree,rows,extra={})=>C.derive(tree,registry,{...options,...extra,quantityRows:rows||[]},deriveRestrictions);
  const original=options.originalDomain||derive(reference,options.referenceRows,{inheritedRestrictions:options.inheritedRestrictions});
  const requirements=constructionRestrictions(candidate,registry,{...options,quantityRows:options.quantityRows||[]});
  const current=derive(candidate,options.quantityRows,{domain:original});
  const compare=(left,right)=>solutionRangeMatch(reference,candidate,options.target,{...options,registry,initialDomain:left,candidateDomain:right});
  const originalKeys=new Set(original.conditions.map(c=>c.canonical));
  const addedConditions=requirements.conditions.filter(c=>!originalKeys.has(c.canonical));
  // The switch applies only to this carriage, never to the canonical AST.
  // Strict mode retains the independent original domain; auto mode restores
  // the v47 construction-restriction accumulation before the comparison.
  const autoODZ=options.autoODZ!==false;
  const accumulated=autoODZ?derive(reference,options.referenceRows,{inheritedRestrictions:C.merge(original,requirements)}):original;
  let ranges=compare(accumulated,current);
  const before=autoODZ?compare(original,accumulated):ranges;
  const first=autoODZ?compare(options.firstDomain||original,accumulated):ranges;
  const conditional=autoODZ&&!first.ok;
  // An empty or incomplete admitted domain cannot be used to prove arbitrary
  // steps vacuously. Other tree, dimensional and numeric checks remain intact.
  if(autoODZ&&ranges.ok){
    ranges={...ranges,mode:'auto-component-domains',...(conditional?{
      status:'conditional',conditional:true,
      reason:'АвтоОДЗ: новое конструктивное ограничение принято в рабочую область каретки'
    }:{})};
  }
  const effective=derive(candidate,options.quantityRows,{inheritedRestrictions:accumulated});
  return {original,requirements,accumulated,current,ranges,effective,history:{
    mode:autoODZ?'auto-component-domains':'source-domain-preserved',
    autoODZ,conditional,narrowedThisStep:autoODZ?!before.ok:!ranges.ok,
    addedConditions,candidateAssumptionsCommitted:false
  }};
}
function treeMatch(reference,candidate,target,options={}){
  try{const algebra=new Algebra(options),a=algebra.form(reference,target),b=algebra.form(candidate,target),prepared=algebra.pairTrees(a,b),ok=JSON.stringify(prepared[0])===JSON.stringify(prepared[1]);
    return {id:'trees',implemented:true,ok,status:ok?'match':'different',reason:ok?'Нормализованные деревья совпали':'Нормализованные деревья различаются',mode:a.kind===b.kind?a.kind:'different-forms',target:target?.label||null,preparedReference:prepared[0],preparedCandidate:prepared[1],work:algebra.work};
  }catch(error){return {id:'trees',implemented:true,ok:false,status:'unknown',reason:error.message,target:target?.label||null};}
}
// Physical fragment agreement is a second, explicitly labelled proof route.
// It reads normalized scalar trees; only its detached proof contains masks.
function physicalTreeMatch(reference,candidate,physics,options={}){
  const base={id:'trees',implemented:true,ok:false,status:'different',mode:'physical-fragments'};
  const algebra=new Algebra(options),catalogue=options.physicsSession?.catalogue||module_fis_data.store.catalogue;
  const referenceRows=options.comparisonRows||physics.scope.rows,candidateRows=physics.occurrences;
  const profile=module_fis_history.fragmentView([...referenceRows,...candidateRows],[physics.criterion.proof.reference,physics.criterion.proof.candidate],{catalogue,registry:algebra.registry});
  const key=n=>JSON.stringify(n),number=c=>['num',String(c.n),String(c.d)],one=['num','1','1'];let work=0,anchoredCores=new Set();
  const tick=()=>{if(++work>12000)throw Error('Предел сложности согласования физических фрагментов');};
  function monomial(n){
    tick();const op=n[0];if(op==='num')return {c:q(BigInt(n[1]),BigInt(n[2])),powers:new Map()};
    if(op==='var'||op==='unit')return {c:ONE,powers:new Map([[key(n),{atom:n,power:ONE}]])};
    if(op==='pow'&&n[2]?.[0]==='num'){
      const a=monomial(n[1]),e=q(BigInt(n[2][1]),BigInt(n[2][2]));if(!a)return null;
      const c=algebra.value(algebra.exponent(algebra.number(a.c),algebra.number(e)));
      const powers=new Map([...a.powers].map(([k,v])=>[k,{atom:v.atom,power:qm(v.power,e)}]).filter(([,v])=>v.power.n));
      // Keep an exact, symbolic numeric root as a protected factor. It may
      // cancel only against the same factor, never through dimensional masking.
      if(!c){const atom=['pow',number(a.c),number(e)];powers.set(key(atom),{atom,power:ONE});}
      return {c:c||ONE,powers};
    }
    if(op!=='mul'&&op!=='div')return null;
    let out={c:ONE,powers:new Map()};for(let i=1;i<n.length;i++){
      const a=monomial(n[i]);if(!a)return null;const negative=op==='div'&&i===2;out.c=qm(out.c,negative?qi(a.c):a.c);
      for(const [k,v] of a.powers){const power=qa(out.powers.get(k)?.power||ZERO,negative?qn(v.power):v.power);if(power.n)out.powers.set(k,{atom:v.atom,power});else out.powers.delete(k);}
    }return out;
  }
  const core=powers=>{const factors=[...powers].sort(([a],[b])=>a.localeCompare(b)).map(([,v])=>sameQ(v.power,ONE)?v.atom:['pow',v.atom,number(v.power)]);return !factors.length?one:factors.length===1?factors[0]:['mul',...factors];};
  function match(a,b,proof){
    tick();if(key(a)===key(b)){proof.preserved.push(a);return a;}
    const ma=monomial(a),mb=monomial(b);
    const anchored=ma&&mb&&(anchoredCores.has(key(core(ma.powers)))||anchoredCores.has(key(core(mb.powers))));
    if(ma&&mb&&!anchored&&sameQ(ma.c,mb.c)&&ma.c.n){
      const pa=new Map(ma.powers),pb=new Map(mb.powers),common=[];
      for(const [id,u] of pa){const v=pb.get(id);if(!v||u.power.n*v.power.n<=0n)continue;
        const amount=abs(u.power.n*v.power.d)<=abs(v.power.n*u.power.d)?u.power:v.power;common.push([id,{atom:u.atom,power:amount}]);
        for(const p of [pa,pb]){const item=p.get(id),power=qa(item.power,qn(amount));if(power.n)p.set(id,{...item,power});else p.delete(id);}
      }
      const ca=core(pa),cb=core(pb),da=profile(ca),db=profile(cb);
      // A pair of concrete measurements must retain its value, not just its
      // dimension. Abstract variables without established physical dimensions
      // also stay in the ordinary algebra comparison.
      const variable=n=>n[0]==='var'||n.slice(1).some(c=>Array.isArray(c)&&variable(c));
      if(pa.size&&pb.size&&(variable(ca)||variable(cb))&&da&&db&&da.physical&&db.physical&&!da.protected&&!db.protected&&da.key===db.key){
        const mask=['physical-mask',proof.hidden.length+1,da.form];
        proof.hidden.push({mask:mask[1],reference:ca,candidate:cb,dimension:da.form,dimension_vector:da.dimension_vector,coefficient:number(ma.c),preservedFactors:common.map(([,v])=>({factor:v.atom,power:number(v.power)}))});
        const factors=[...(sameQ(ma.c,ONE)?[]:[number(ma.c)]),...common.map(([,v])=>sameQ(v.power,ONE)?v.atom:['pow',v.atom,number(v.power)]),mask];
        return factors.length===1?factors[0]:['mul',...factors];
      }
    }
    if(a[0]==='add'||b[0]==='add'){
      const left=a[0]==='add'?a.slice(1):[a],right=b[0]==='add'?b.slice(1):[b];if(left.length!==right.length)return null;
      const common=[],pending=[];const remaining=[...right];
      for(const term of left){const i=remaining.findIndex(n=>key(n)===key(term));if(i>=0){common.push(term);remaining.splice(i,1);proof.preserved.push(term);}else pending.push(term);}
      const pair=(index,available,state)=>{
        tick();if(index===pending.length)return {nodes:[],state};
        for(let i=0;i<available.length;i++){const trial=structuredClone(state),node=match(pending[index],available[i],trial);if(!node)continue;
          const tail=pair(index+1,available.filter((_,j)=>i!==j),trial);if(tail)return {nodes:[node,...tail.nodes],state:tail.state};}
        return null;
      };
      const result=pair(0,remaining,proof);if(!result)return null;Object.assign(proof,result.state);return ['add',...common,...result.nodes];
    }
    if(a[0]===b[0]&&['relation','logic'].includes(a[0])&&a[1]===b[1]&&a.length===b.length){
      const out=a.slice(0,2);for(let i=2;i<a.length;i++){const node=match(a[i],b[i],proof);if(!node)return null;out.push(node);}return out;
    }
    return null;
  }
  // A substitution may make two terms collect (s + vt -> 2s). Retain every
  // core already present on both sides, map only the other physical cores,
  // then ask the same scalar algebra to collect the exact coefficients.
  function collectAfterMasking(left,right){
    const groups=new Map(),descriptors=new Map();
    const describe=n=>{
      const m=monomial(n);if(!m||!m.c.n)return null;const physical=new Map(),retained=new Map();
      for(const [id,v] of m.powers){const d=profile(v.atom);(v.atom[0]==='unit'||!d?.physical||d.protected?retained:physical).set(id,v);}
      if(!physical.size)return null;const fragment=core(physical),d=profile(fragment);if(!d||d.protected)return null;
      return {m,fragment,retained:core(retained),dimension:d,group:d.key+'|'+key(core(retained)),identity:key(fragment)};
    };
    const scan=(n,side)=>{
      tick();const d=describe(n);if(d){const group=groups.get(d.group)||new Map(),item=group.get(d.identity)||{...d,sides:new Set()};item.sides.add(side);group.set(d.identity,item);groups.set(d.group,group);descriptors.set(key(n),d);return;}
      for(const child of n.slice(1))if(Array.isArray(child))scan(child,side);
    };
    scan(left,0);scan(right,1);const replacements=new Map(),proof={hidden:[],preserved:[]};
    for(const [id,group] of groups){
      if(group.size<2)continue;const shared=[...group.values()].filter(item=>item.sides.size===2);if(shared.length>1)continue;
      const representative=shared[0]?.fragment||['var','〔размерностный фрагмент '+replacements.size+'〕',[]];
      if(shared.length)proof.preserved.push(representative);
      for(const item of group.values()){
        if(key(item.fragment)===key(representative))continue;replacements.set(id+'|'+item.identity,representative);
        proof.hidden.push({mask:proof.hidden.length+1,reference:item.sides.has(0)?item.fragment:representative,candidate:item.sides.has(1)?item.fragment:representative,dimension:item.dimension.form,dimension_vector:item.dimension.dimension_vector,coefficient:'preserved-by-scalar-normalization',preservedFactors:item.retained});
      }
    }
    if(!proof.hidden.length)return null;
    const replace=n=>{
      const d=descriptors.get(key(n)),replacement=d&&replacements.get(d.group+'|'+d.identity);
      if(replacement)return ['mul',number(d.m.c),d.retained,replacement];
      return n.map((child,i)=>i&&Array.isArray(child)?replace(child):child);
    };
    const read=n=>{
      tick();if(n[0]==='num')return algebra.number(q(BigInt(n[1]),BigInt(n[2])));
      if(n[0]==='var')return algebra.atom(n,[key(n)]);if(n[0]==='unit')return algebra.atom(n);
      if(n[0]==='add')return n.slice(1).map(read).reduce((a,b)=>algebra.plus(a,b));
      if(n[0]==='mul')return n.slice(1).map(read).reduce((a,b)=>algebra.product(a,b));
      if(n[0]==='div')return algebra.ratio(read(n[1]),read(n[2]));
      if(n[0]==='pow')return algebra.exponent(read(n[1]),read(n[2]));
      throw Error('Неподдержанная форма размерностной проекции');
    };
    const normalize=n=>['relation','logic'].includes(n[0])?[n[0],n[1],...n.slice(2).map(normalize)]:algebra.tree(read(n));
    const a=normalize(replace(left)),b=normalize(replace(right));return key(a)===key(b)?{...proof,maskedReference:a,maskedCandidate:b}:null;
  }
  const normalized=n=>algebra.tree(algebra.expression(n));
  const attempts=[];const a=unwrap(reference),b=unwrap(candidate);
  try{
    if(a.kind==='relation'&&b.kind==='relation'&&a.operator===b.operator){
      const left=a.children.map(normalized),right=b.children.map(normalized);
      attempts.push([['relation',a.operator,...left],['relation',b.operator,...right]]);
      if(['=','≠'].includes(a.operator)){
        attempts.push([['relation',a.operator,...left],['relation',b.operator,...[...right].reverse()]]);
        const x=algebra.plus(algebra.expression(a.children[0]),algebra.negative(algebra.expression(a.children[1]))),y=algebra.plus(algebra.expression(b.children[0]),algebra.negative(algebra.expression(b.children[1])));
        const nx=algebra.tree(x),ny=algebra.tree(y),ratios=[ONE,q(-1n)];
        const terms=n=>n[0]==='add'?n.slice(1):[n];
        for(const u of terms(nx))for(const v of terms(ny)){
          const m=monomial(u),n=monomial(v);if(m&&n&&n.c.n&&key(core(m.powers))===key(core(n.powers)))ratios.push(qm(m.c,qi(n.c)));
        }
        for(const c of [...new Map(ratios.map(c=>[key(number(c)),c])).values()].slice(0,24))attempts.push([nx,algebra.tree({p:algebra.scale(y.p,c),d:y.d})]);
      }
    }else if(a.kind!=='relation'&&b.kind!=='relation')attempts.push([normalized(a),normalized(b)]);
    for(const [left,right] of attempts){
      const cores=n=>{const m=monomial(n);return m?new Set(m.powers.size?[key(core(m.powers))]:[]):new Set(n.slice(1).filter(Array.isArray).flatMap(child=>[...cores(child)]));};
      const ca=cores(left),cb=cores(right);anchoredCores=new Set([...ca].filter(k=>cb.has(k)));
      const direct={hidden:[],preserved:[]},masked=match(left,right,direct),proof=masked&&direct.hidden.length?{...direct,maskedReference:masked,maskedCandidate:structuredClone(masked)}:collectAfterMasking(left,right);
      if(proof)return {...base,ok:true,status:'match',reason:'Различающиеся физические фрагменты согласованы по размерностям; числа и совпадающие части сохранены',preparedReference:left,preparedCandidate:right,proof:{...proof,policy:'preserve-common-parts-and-exact-numeric-coefficients'},work};
    }
    return {...base,reason:'Различия не удалось согласовать, сохранив числа и совпадающие части',work};
  }catch(error){return {...base,status:'unknown',reason:error.message,work};}
}

// Matchin v37: exact symbolic coefficient projection for registered physical roles.
// This is a proof companion to the existing algebra, NOT a dimensional rewrite.
const module_coefficient_projection=(()=>{
  const key=x=>JSON.stringify(x),unwrap=n=>{while(n&&['expression','group'].includes(n.kind))n=n.children?.[0];return n;};
  const dimensionless=vector=>Array.isArray(vector)&&vector.length>0&&vector.every(v=>String(v)==='0');
  // A *read-only* numerical slice of the ordinary Algebra canonical trees.
  // It never changes their atoms, normal forms, or the tree comparison rules.
  // Rational powers are distributed over monomial factors only for this
  // coefficient witness; sums, functions, and unresolved factors stay unknown.
  function exactSlice(reference,candidate,options={}){
    const unknown=(reason)=>({status:'unknown',reason});
    const a=unwrap(reference),b=unwrap(candidate);
    if(a?.kind!=='relation'||b?.kind!=='relation'||a.operator!=='='||b.operator!=='=')return unknown('Требуются два равенства');
    const algebra=new Algebra({...options,maxTerms:Math.min(256,options.maxTerms||256),maxWork:Math.min(40000,options.maxWork||40000)});
    const rows=[...(options.comparisonRows||[]),...(options.resolvedCandidateRows||[])];
    const identified=new Set(rows.filter(r=>r.selection?.quantity_id&&!r.ordinary).map(r=>
      key(['var',r.symbol+'〔'+[r.selection.quantity_id,r.selection.name_id,r.selection.role].join('/')+'〕',[]])));
    let steps=0;
    const tick=()=>{if(++steps>12000)throw Error('Лимит коэффициентного среза');};
    const add=(map,id,atom,power)=>{
      const previous=map.get(id),total=qa(previous?.power||ZERO,power);
      if(total.n)map.set(id,{atom,power:total});else map.delete(id);
    };
    const factors=equation=>{
      const physical=new Map(),numbers=new Map();let recognized=0;
      const collect=(n,power)=>{
        tick();if(!Array.isArray(n))throw Error('Неканонический компонент коэффициентного среза');
        if(!power.n)return;
        switch(n[0]){
          case 'num':{
            const value=q(BigInt(n[1]),BigInt(n[2]));
            if(!value.n)throw Error('Нулевой коэффициент не является обратимым');
            if(value.n<0n&&power.d!==1n)throw Error('Знак под дробной степенью требует ОДЗ');
            if(!sameQ(value,ONE))add(numbers,key([String(value.n),String(value.d)]),value,power);
            return;
          }
          case 'var':case 'unit':{
            add(physical,key(n),n,power);
            if(identified.has(key(n)))recognized++;
            return;
          }
          case 'mul':for(const child of n.slice(1))collect(child,power);return;
          case 'div':
            if(n.length!==3)throw Error('Неканоническое отношение множителей');
            collect(n[1],power);collect(n[2],qn(power));return;
          case 'pow':{
            if(n[2]?.[0]!=='num')throw Error('Неизвестная степень коэффициента');
            const exponent=q(BigInt(n[2][1]),BigInt(n[2][2]));
            if(exponent.d>64n||abs(exponent.n)>128n)throw Error('Слишком большая дробная степень');
            collect(n[1],qm(power,exponent));return;
          }
          default:throw Error('Немономиальная каноническая форма');
        }
      };
      // Inputs to the slice are exactly the existing Algebra canonical trees.
      const canonical=equation.children.map(side=>algebra.tree(algebra.expression(side)));
      collect(canonical[0],ONE);collect(canonical[1],qn(ONE));
      return {physical,numbers,recognized,canonical};
    };
    try{
      const left=factors(a),right=factors(b);
      if(!left.recognized||!right.recognized)return unknown('Коэффициентный срез требует распознанных физических величин');
      const ids=[...new Set([...left.physical.keys(),...right.physical.keys()])].sort();
      if(!ids.length||ids.some(id=>!left.physical.has(id)||!right.physical.has(id)))return unknown('Физические множители различаются');
      const x=left.physical.get(ids[0]).power,y=right.physical.get(ids[0]).power;
      if(!x.n||!y.n)return unknown('Нет общей ненулевой физической основы');
      let leftScale=y.n*x.d,rightScale=x.n*y.d;
      const divisor=gcd(leftScale,rightScale);leftScale/=divisor;rightScale/=divisor;
      if(leftScale<0n&&rightScale<0n){leftScale=-leftScale;rightScale=-rightScale;}
      if(abs(leftScale)>64n||abs(rightScale)>64n)return unknown('Слишком высокая степень сравнения');
      for(const id of ids){
        if(!sameQ(qm(left.physical.get(id).power,q(leftScale)),qm(right.physical.get(id).power,q(rightScale))))
          return unknown('Физические степени не пропорциональны');
      }
      // Clear fractional exponents of numerical factors once; compare the
      // resulting EXACT rational numbers, never floating-point approximations.
      const lcm=(u,v)=>u/gcd(u,v)*v;
      let multiplier=1n;
      for(const [slice,scale] of [[left,leftScale],[right,rightScale]])for(const entry of slice.numbers.values()){
        const exponent=qm(entry.power,q(scale));
        multiplier=lcm(multiplier,exponent.d);
        if(multiplier>64n)throw Error('Слишком большой знаменатель коэффициентного среза');
      }
      leftScale*=multiplier;rightScale*=multiplier;
      // Even powers can erase an unknown sign: only positive numerical
      // coefficients are admitted to such a comparison.
      if([left,right].some(slice=>[...slice.numbers.values()].some(item=>item.atom.n<0n)))
        return unknown('Отрицательный коэффициент требует отдельной проверки знака');
      const numerical=(slice,scale)=>{
        let value=ONE;
        for(const item of slice.numbers.values()){
          const exponent=qm(item.power,q(scale));
          if(exponent.d!==1n||abs(exponent.n)>128n)throw Error('Коэффициент остался дробной степенью');
          let part=q(item.atom.n**abs(exponent.n),item.atom.d**abs(exponent.n));
          if(exponent.n<0n)part=qi(part);
          value=qm(value,part);
          if(abs(value.n).toString(2).length>8192||value.d.toString(2).length>8192)throw Error('Слишком большой коэффициент');
        }
        return value;
      };
      const lc=numerical(left,leftScale),rc=numerical(right,rightScale);
      const format=c=>String(c.n)+(c.d===1n?'':'/'+String(c.d));
      const proof={mode:'read-only-canonical-coefficient-slice',referenceCoefficient:format(lc),candidateCoefficient:format(rc),
        scaling:[String(leftScale),String(rightScale)],physicalFactors:ids.length,
        canonicalReference:left.canonical,canonicalCandidate:right.canonical};
      return sameQ(lc,rc)?{status:'match',proof}:{status:'different',reason:'Канонические физические основы согласуются, но точные коэффициенты различаются',proof};
    }catch(error){return unknown('Коэффициентный срез: '+error.message);}
  }
  function compare(reference,candidate,options={}){
    const catalogue=options.physicsSession?.catalogue||module_fis_data.store.catalogue,index=catalogue?.coefficientIndex;
    const unknown=(reason,proof)=>({id:'trees',implemented:false,ok:false,status:'unknown',reason,...(proof?{proof}:{})});
    if(!index)return unknown('Коэффициентный реестр не загружен');
    const rows=[...(options.comparisonRows||[]),...(options.resolvedCandidateRows||[])],semantics=new Map(),roles=new Set();
    for(const row of rows){
      const selected=row.selection;if(row.ordinary||!selected?.quantity_id)continue;
      // The source Matchin projection preserves the exact user occurrence.
      const tagged=row.symbol+'〔'+[selected.quantity_id,selected.name_id,selected.role].join('/')+'〕';
      semantics.set(key(['var',tagged,[]]),{zero:dimensionless(selected.dimension_vector),role:selected.quantity_id+'.'+selected.role});
      roles.add(selected.quantity_id+'.'+selected.role);
    }
    if(!semantics.size)return unknown('Не определены физические роли выражения');
    const algebra=new Algebra({...options,maxTerms:Math.min(256,options.maxTerms||256),maxWork:Math.min(50000,options.maxWork||50000)});
    let ticks=0;const tick=()=>{if(++ticks>10000)throw Error('Предел сложности коэффициентной проверки');};
    const isCoefficientNode=n=>{
      tick();if(!Array.isArray(n))return false;
      if(n[0]==='num')return true;
      if(n[0]==='var')return !!semantics.get(key(n))?.zero;
      if(['add','mul','div','pow','function:sin','function:cos','function:tan','function:sqrt','sqrt','abs'].includes(n[0]))return n.slice(1).every(isCoefficientNode);
      return false;
    };
    const candidates=()=>{
      const names=[];
      for(const record of index.byLaw.values()){
        const outputs=Object.entries(index.denotations).flatMap(([id,links])=>links.filter(link=>link.law_id===record.law_id).map(link=>id+'.'+link.role));
        const match=/^(Q[0-9]+)\.([a-z_]+)$/.exec(record.denominator);
        if(match)outputs.push(match[1]+'.'+match[2]);
        if(outputs.length&&outputs.every(r=>roles.has(r)))names.push(record.law_id);
      }
      return names.slice(0,48);
    };
    const group=polynomial=>{
      const groups=new Map();let recognizedPhysical=0,coefficientTerms=0;
      for(const term of polynomial.values()){
        tick();const basis=[],factors=[];
        for(const factor of term.powers){
          const atom=algebra.atoms.get(factor[0])?.tree;
          if(isCoefficientNode(atom)){factors.push(factor);coefficientTerms++;}
          else {basis.push(factor);if(semantics.has(key(atom)))recognizedPhysical++;}
        }
        const basisKey=key(basis),factorKey=key(factors),part=new Map([[factorKey,algebra.term(factors,term.c)]]);
        groups.set(basisKey,groups.has(basisKey)?algebra.add(groups.get(basisKey),part):part);
      }
      for(const [id,p] of groups)if(!p.size)groups.delete(id);
      return {groups,recognizedPhysical,coefficientTerms};
    };
    try{
      const a=unwrap(reference),b=unwrap(candidate);
      if(!a||!b)return unknown('Выражение не завершено');
      const equation=a.kind==='relation'&&b.kind==='relation'&&a.operator==='='&&b.operator==='=';
      const expression=a.kind!=='relation'&&b.kind!=='relation'&&a.kind!=='collection'&&b.kind!=='collection';
      if(!equation&&!expression)return unknown('Поддерживаются только выражения и равенства');
      const scalar=n=>algebra.expression(n);let p,qpoly;
      if(equation){
        const difference=n=>algebra.plus(scalar(n.children[0]),algebra.negative(scalar(n.children[1]))),u=difference(a),v=difference(b);
        if(!u.p.size||!v.p.size)return unknown('Нулевая разность требует отдельной проверки');
        // Multiplication of an entire equality by a nonzero numerical constant
        // cannot change its solution set; symbolic multipliers are NOT erased.
        p=algebra.scale(u.p,qi(algebra.lead(u.p).c));
        qpoly=algebra.scale(v.p,qi(algebra.lead(v.p).c));
      }else{
        const u=scalar(a),v=scalar(b);
        // Both denominators are already guarded by Matchin's original ODZ.
        p=algebra.mul(u.p,v.d);qpoly=algebra.mul(v.p,u.d);
      }
      const L=group(p),R=group(qpoly),lk=[...L.groups.keys()].sort(),rk=[...R.groups.keys()].sort();
      if(!L.recognizedPhysical||!R.recognizedPhysical)return unknown('Нет общего набора физических основ');
      if(key(lk)!==key(rk))return unknown('Разные физические основы: необходимо доказательство закона',{registry_candidates:candidates()});
      const pairs=[],mismatches=[];
      for(const basis of lk){
        const l=L.groups.get(basis),r=R.groups.get(basis),delta=algebra.add(l,algebra.scale(r,q(-1n)));
        pairs.push({basis:JSON.parse(basis),reference:algebra.polyTree(l),candidate:algebra.polyTree(r)});
        if(delta.size)mismatches.push({basis:JSON.parse(basis),difference:algebra.polyTree(delta)});
      }
      const proof={mode:'coefficient-by-identical-physical-basis',projections:pairs,mismatches,
        coefficient_factors:L.coefficientTerms+R.coefficientTerms,registry_candidates:candidates(),
        registry_entries:index.entries_count,registry_groups:index.groups_count,revision:catalogue.source?.revision};
      if(mismatches.length)return {id:'trees',implemented:true,ok:false,status:'different',reason:'Разные коэффициенты при одинаковых физических основах',proof};
      return {id:'trees',implemented:true,ok:true,status:'match',reason:'Точное совпадение коэффициентов после группировки физических основ',proof};
    }catch(e){return unknown('Коэффициентная проекция: '+e.message);}
  }
  return Object.freeze({compare,exactSlice});
})();


// A fourth independent proof criterion: numeric truth at the starting point,
// exact scalar preservation during transformations, and registered coefficients
// for a recognisable physical law. No handwritten exceptions or new parser.
// One numerical proof route. A node transforms its admitted value/domain;
// relation signs are checked only after recursive domain propagation. There
// are no independent literal-truth or coefficient-equality vetoes: exact
// values, equal-support coefficients and registered laws feed the same set
// comparison that serves ordinary component domains.
const module_numeric_integrity=(()=>{
  const key=value=>JSON.stringify(value),unwrap=n=>{while(n&&['expression','group'].includes(n.kind))n=n.children?.[0];return n;};
  const pass=(status='match',proof=null)=>({id:'numericIntegrity',implemented:true,ok:true,status,reason:'Зарегистрированные диапазоны и числовые значения согласованы',...(proof?{proof}:{})});
  const fail=(reason,proof=null)=>({id:'numericIntegrity',implemented:true,ok:false,status:'different',reason,...(proof?{proof}:{})});
  const unknown=reason=>({id:'numericIntegrity',implemented:true,ok:false,status:'unknown',reason});
  const support=poly=>[...poly.values()].map(term=>key(term.powers)).sort();
  function canonical(algebra,poly){
    if(!poly.size)return poly;
    const lead=algebra.lead(poly);
    return algebra.scale(poly,qi(lead.c));
  }
  const canonicalSignature=(algebra,poly)=>{
    const normalized=canonical(algebra,poly);
    return key([...normalized.values()].map(t=>({powers:t.powers,c:[String(t.c.n),String(t.c.d)]})).sort((x,y)=>key(x.powers).localeCompare(key(y.powers))));
  };
  const equationPolynomial=(algebra,n)=>{
    const t=unwrap(n);
    if(t?.kind!=='relation'||t.operator!=='=')return null;
    const left=algebra.expression(t.children[0]),right=algebra.expression(t.children[1]);
    return algebra.plus(left,algebra.negative(right)).p;
  };
  function checkLaw(tree,rows,index,catalogue){
    const t=unwrap(tree);
    if(t?.kind!=='relation'||t.operator!=='='||!index?.formulas||!index?.schemas)return null;
    const entries=new Map(),byIdentity=new Map(),records=new Map();
    for(const row of rows||[]){
      const c=row.selection;if(!c?.quantity_id||row.ordinary)continue;
      const id=c.quantity_id+'.'+c.role;
      const identity=row.symbol+'〔'+[c.quantity_id,c.name_id,c.role].join('/')+'〕';
      const e=entries.get(id)||new Set();e.add(identity);entries.set(id,e);
      byIdentity.set(identity,id);records.set(id,c);
    }
    if(!entries.size)return null;
    const first=id=>{const e=entries.get(id);return e?.size===1?[...e][0]:null;};
    const laws=new Map(index.formulas.map(row=>[row.law_id,row]));
    const schemas=index.schemas;
    const result=[];
    // One reusable scalar normalizer per law also gives us identical atoms for
    // the source and for the law: no independent symbolic computation engine.
    for(const [qid,denotations] of Object.entries(index.denotations||{}))for(const definition of denotations){
      const law=laws.get(definition.law_id);
      if(!law||!first(qid+'.'+definition.role)||law.kind==='equation')continue;
      const algebra=new Algebra({maxTerms:256,maxWork:30000,catalogue});
      const quantity=(qid,role)=>{
        const identity=first(qid+'.'+role);
        if(!identity)throw Error('missing-role');
        const record=records.get(qid+'.'+role);
        if(record?.coefficient_value?.exact)return algebra.expression(module_registry_expansion.expand(record.coefficient_value.expression,{representation:'expression',coefficientOnly:true,units:false}).tree);
        return algebra.atom(['var',identity,[]]);
      };
      const bindings=Object.fromEntries([...entries].filter(([,values])=>values.size===1).map(([id,values])=>{
        const record=records.get(id);return [id,{kind:'variable',children:[{kind:'variable_base',value:[...values][0],children:[]}],...(record?.coefficient_value?{coefficient_value:record.coefficient_value,physical_record:record}:{})}];
      }));

      try{
        const output=quantity(qid,definition.role);
        const expanded=module_registry_expansion.law(law.law_id,{catalogue,representation:'expression',bindings,requireBindings:true,coefficientOnly:true,units:false});
        const rhs=algebra.expression(expanded.tree);
        const lawPoly=algebra.plus(output,algebra.negative(rhs)).p;
        const userPoly=equationPolynomial(algebra,t);
        // A shared full monomial support is a strong structural match. Never
        // claim a law for a merely dimensionally equal or partially matching tree.
        if(!userPoly?.size||!lawPoly.size||support(userPoly).length<2||key(support(userPoly))!==key(support(lawPoly)))continue;
        result.push({law_id:law.law_id,coefficient:index.byLaw.get(law.law_id)?.coefficient||null,
          exact:canonicalSignature(algebra,userPoly)===canonicalSignature(algebra,lawPoly)});
      }catch(err){ // Missing roles or unsupported AST means no assertion, not a match.
        if(!['missing-role','unsupported-number','unknown-schema','unsupported-schema','unknown-law','recursive-law','limit','missing-binding','unknown-binding'].includes(err.message)){
          // An unsupported symbolic form must not silently authenticate a law.
          continue;
        }
      }
    }
    if(!result.length)return null;
    if(result.some(r=>r.exact))return pass('match',{mode:'registered-law-coefficient',law_ids:result.filter(r=>r.exact).map(r=>r.law_id)});
    return fail('Исходная физическая формула не совпадает с зарегистрированным коэффициентом (законы: '+result.map(x=>x.law_id).join(', ')+')',
      {mode:'registered-law-coefficient',candidates:result});
  }
  const relationOperators=new Set(['=','≠','<','>','≤','≥']);
  const scalarValue=(algebra,node)=>algebra.value(algebra.expression(node));
  const point=(id,label,value)=>({id,label,intervals:[{lo:{n:String(value.n),d:String(value.d)},hi:{n:String(value.n),d:String(value.d)},lc:true,hc:true}]});
  const variablesOf=(tree)=>{const ids=new Set(),walk=n=>{if(!n)return;if(n.kind==='variable')ids.add(variableInfo(n).id);for(const child of n.children||[])walk(child);};walk(tree);return [...ids].sort();};
  // This is a proof-domain, not a change to the history's own ODZ. In a
  // relation, its comparison operator supplies the final truth-set condition.
  // sqrt/root/denominator domains are propagated by the existing registry
  // laws, including the empty set; an invalid radicand is not an exception.
  const truthDomain=(tree,rows,options={})=>{
    const registry=options.registry||module_measurements.registry,projection=module_registry_expansion.scalar(tree,{...options,measurements:registry.measurements,rows}),t=unwrap(projection.tree),
      relation=t?.kind==='relation'&&relationOperators.has(t.operator)?t:null;
    const conditions=relation?[{expression:relation.children[0],relation:relation.operator,bound:relation.children[1],source:'relation-truth-set'}]:[];
    const algebra=new Algebra(options);
    let membershipFalse=false,membershipUnknown=false;
    const exact=node=>{try{return algebra.value(algebra.expression(node));}catch{return null;}};
    function scanMembership(node){
      const assertion=unwrap(node);
      if(assertion.kind==='collection'&&(assertion.operator==='∧'||assertion.grouped&&assertion.children.length===1)){
        assertion.children.forEach(scanMembership);return;
      }
      if(assertion.kind!=='relation'||assertion.operator!=='∈'){
        const includesMembership=node=>node.operator==='∈'||node.children.some(includesMembership);
        if(assertion.kind==='collection'&&includesMembership(assertion))membershipUnknown=true;
        return;
      }
      const [list,set]=assertion.children;
      for(const expression of list.children){
        const require=(relation,bound)=>conditions.push({expression,relation,bound,source:'set-membership'});
        if(set.mode==='interval'){
          require(set.includeStart?'≥':'>',set.children[0]);require(set.includeEnd?'≤':'<',set.children[1]);
        }else if(set.mode==='enumeration'){
          const member=exact(expression);
          if(member){
            const values=set.children.map(exact);
            if(!values.some(v=>v&&sameQ(v,member))){
              if(values.every(Boolean))membershipFalse=true;else membershipUnknown=true;
            }
          }else if(!variablesOf(expression).length)membershipUnknown=true;
        }
      }
    }
    scanMembership(t);
    const inherited=conditions.length?module_fis_constraints.merge(options.registeredConditions,{conditions}):options.registeredConditions;
    const domain=module_fis_constraints.derive(tree,registry,{...options,inheritedRestrictions:inherited,quantityRows:rows||[]},deriveRestrictions);
    return {...domain,impossible:domain.impossible||membershipFalse,
      unsupported:membershipUnknown?[...domain.unsupported,'Числовая принадлежность не установлена']:domain.unsupported,scalarProjection:projection};
  };
  // A numerical scalar is represented by a singleton range; nobody compares
  // floating-point approximations or constructs another parser.
  const scalarWitness=(reference,candidate,options={})=>{
    const algebra=new Algebra({...options,maxTerms:256,maxWork:40000}),u=unwrap(reference),v=unwrap(candidate),a=[],b=[];
    if(u?.kind!=='relation'&&v?.kind!=='relation'&&u?.kind!=='collection'&&v?.kind!=='collection'){
      const left=scalarValue(algebra,u),right=scalarValue(algebra,v);
      if(left&&right){a.push(point('numeric:value','Числовое значение',left));b.push(point('numeric:value','Числовое значение',right));}
      else{
        const x=algebra.expression(u),y=algebra.expression(v),left=algebra.mul(x.p,y.d),right=algebra.mul(y.p,x.d);
        if(key(support(left))===key(support(right)))for(const id of support(left)){
          const coefficient=poly=>[...poly.values()].find(t=>key(t.powers)===id).c;
          a.push(point('numeric:term:'+id,'Коэффициент выражения',coefficient(left)));
          b.push(point('numeric:term:'+id,'Коэффициент выражения',coefficient(right)));
        }
      }
    }else if(u?.kind==='relation'&&v?.kind==='relation'&&u.operator==='='&&v.operator==='='){
      const left=equationPolynomial(algebra,u),right=equationPolynomial(algebra,v);
      if(left?.size&&right?.size&&key(support(left))===key(support(right))){
        const normalizedLeft=canonical(algebra,left),normalizedRight=canonical(algebra,right),
          ordered=support(left),orderedTerm=(poly,id)=>[...poly.values()].find(term=>key(term.powers)===id)?.c;
        for(let i=0;i<ordered.length;i++){
          const id=ordered[i],label='Коэффициент '+(i+1);
          a.push(point('numeric:coefficient:'+i,label,orderedTerm(normalizedLeft,id)));
          b.push(point('numeric:coefficient:'+i,label,orderedTerm(normalizedRight,id)));
        }
      }
    }
    return {reference:a,candidate:b,available:!!a.length&&a.length===b.length};
  };
  const enrich=(domain,components)=>({...domain,components:[...domain.components,...components]});
  // Use the SAME inclusion routine as the history's ODZ, in both directions
  // when the same component identities are being compared. New physical roles
  // legitimately change identity and still require the existing tree proof or
  // explicit user confirmation; they must not be presumed equal by numeric data.
  const compareSets=(reference,candidate,options)=>{
    const forward=solutionRangeMatch(reference,candidate,null,{...options,focus:'assertion',compareEmptySets:false,initialDomain:reference,candidateDomain:candidate}),
      backward=forward.ok?solutionRangeMatch(candidate,reference,null,{...options,focus:'assertion',compareEmptySets:false,initialDomain:candidate,candidateDomain:reference}):null;    return {ok:forward.ok&&!!backward?.ok,forward,backward};
  };
  function compare(reference,candidate,options={}){
    try{
      const registry=options.registry||module_measurements.registry,
        catalogue=options.physicsSession?.catalogue||module_fis_data.store.catalogue,
        index=catalogue?.coefficientIndex;
      let a=truthDomain(reference,options.referenceRows,{...options,registry}),
        b=truthDomain(candidate,options.candidateRows,{...options,registry});
      const evidence={mode:'common-component-ranges',focus:'assertion-preservation',referenceProjection:a.projection,candidateProjection:b.projection,
        expansions:{reference:a.scalarProjection.expansions,candidate:b.scalarProjection.expansions}};
      // Registered laws provide declarative constraints. Their coefficients
      // are never a separate final numeric verdict.
      if(index){
        const leftLaw=checkLaw(reference,options.referenceRows||[],index,catalogue),rightLaw=checkLaw(candidate,options.candidateRows||[],index,catalogue);
        evidence.registeredLaws={reference:leftLaw?.proof||null,candidate:rightLaw?.proof||null};
        if(leftLaw&&!leftLaw.ok)a={...a,impossible:true};
        if(rightLaw&&!rightLaw.ok)b={...b,impossible:true};
      }
      if(a.pending||b.pending||a.unsupported.length||b.unsupported.length)
        return unknown('Невозможно подтвердить все заявленные диапазоны компонентов');
      // Empty is a legitimate propagated result, not an error from the root.
      // It reaches solutionRangeMatch unchanged; only the final range verdict
      // can reject the stated relation.
      const scalarReference=a.scalarProjection.tree,scalarCandidate=b.scalarProjection.tree,
        referenceVariables=variablesOf(reference),candidateVariables=variablesOf(candidate),
        sameComponents=key(referenceVariables)===key(candidateVariables),numeric=scalarWitness(scalarReference,scalarCandidate,{...options,registry});
      // Keep every identity and predicate, including when a physical role or
      // a cancelled variable disappears. An empty numerical slice is no proof.
      const left=enrich(a,numeric.reference),right=enrich(b,numeric.candidate);
      const result=compareSets(left,right,{...options,registry});
      evidence.rangeMatch={forward:result.forward,backward:result.backward};
      evidence.numericWitness=numeric;
      evidence.domains={reference:a,candidate:b};
      if(a.impossible||b.impossible){
        const reason=a.impossible?'Исходное утверждение не имеет допустимых значений':
          b.impossible?'Текущее утверждение не имеет допустимых значений':
          'Наборы допустимых значений или точные коэффициенты различаются';
        return fail(reason,{...evidence,referenceEmpty:!!a.impossible,candidateEmpty:!!b.impossible});
      }
      // A closed assertion about registered constants must hold on all of
      // their admitted values. A central estimate with standard uncertainty
      // cannot authenticate an exact equality; a missing value stays unknown.
      const closedAssertion=(tree,rows,domain)=>{
        const root=unwrap(tree);if(root?.kind!=='relation')return null;
        const entries=new Map((rows||[]).map(r=>[r.id,r]));let constants=0,free=0,approximate=false,missing=false;
        const walk=n=>{if(n.kind==='variable'){
          const r=entries.get(n.id),c=r?.selection||n.physical_record;
          if(c?.kind==='unit')return;
          if(!r?.ordinary&&c?.quantity_group?.some(g=>g.includes('константа'))){constants++;approximate ||= c.coefficient_value?.exact===false;missing ||= !c.coefficient_value;}
          else free++;
        }for(const child of n.children||[])walk(child);};walk(tree);
        if(!constants||free)return null;
        const admitted=module_fis_constraints.derive(tree,registry,{...options,quantityRows:rows||[],inheritedRestrictions:options.registeredConditions},deriveRestrictions);
        const inclusion=solutionRangeMatch(tree,tree,null,{...options,registry,initialDomain:admitted,candidateDomain:domain,focus:'assertion'});
        return {ok:inclusion.ok,approximate,missing,inclusion};
      };
      const assertions={reference:closedAssertion(reference,options.referenceRows,a),candidate:closedAssertion(candidate,options.candidateRows,b)};
      evidence.closedAssertions=assertions;
      if(Object.values(assertions).some(x=>x&&!x.ok))return {...unknown('Истинность утверждения о константе не доказана её зарегистрированным значением и точностью'),proof:evidence};
      // Exact algebra or guarded registry normalization supplies the missing
      // correspondence when interval projection alone cannot solve a coupled
      // equation. It never authenticates an empty starting truth set.
      let identity=treeMatch(scalarReference,scalarCandidate,null,{...options,registry});
      if(!identity.ok)identity=mathRuntime.compare(scalarReference,scalarCandidate,null,{...options,registry,initialDomain:options.registeredConditions||a});
      evidence.equivalenceWitness=identity;
      const relations=unwrap(reference)?.kind==='relation'&&unwrap(candidate)?.kind==='relation';
      const setWitness=result.ok&&(numeric.available||relations&&sameComponents&&(a.conditions.length>0||b.conditions.length>0));
      if(identity.ok||setWitness){
        const precisionDependent=Object.values(assertions).some(x=>x?.approximate);
        return {...pass('match',evidence),...(precisionDependent?{conditional:true,reason:'Сверка выполнена в пределах зарегистрированной точности; стандартная неопределённость не является строгой границей'}:{})};
      }
      return {...unknown('Не доказано соответствие числовых значений и условий компонентов'),proof:evidence};
    }catch(error){return unknown('Не удалось завершить сверку диапазонов: '+error.message);}
  }
  return Object.freeze({compare});
})();

const mathRuntime=module_math_data.createRuntime({
  catalogue:()=>module_fis_data.store.catalogue?.math,
  algebra:options=>new Algebra(options),
  units:tree=>module_measurement_semantics.project(tree,module_measurements.registry.measurements),
  derive:(tree,options)=>deriveRestrictions(tree,options.registry||module_measurements.registry,options),
  includes:(left,right,options)=>solutionRangeMatch({kind:'number',children:[{kind:'integer',value:'1',children:[]}]},{kind:'number',children:[{kind:'integer',value:'1',children:[]}]},null,{...options,skipMathData:true,initialDomain:left,candidateDomain:right})
});
// The data loader is defined before the math runtime; publish it before the async catalogue load starts.
globalThis.__MatchinMathRuntime=mathRuntime;

/* Bridge from compiled logical predicates to the existing algebra, domain
   projection and dimensional solver. Contexts are rebuilt from proven facts
   on each branch. The candidate's own assumptions never seed another branch. */
function statementProofEngine(reference,candidate,options={}){
  const logic=MatchinLogicInference,rt=mathRuntime,syntax=rt.logic,H=module_fis_history,C=module_fis_constraints;
  const registry=options.registry||module_measurements.registry;
  const cat=options.mathCatalogue||options.physicsSession?.catalogue?.math||module_fis_data.store.catalogue?.math;
  const settings={...options,registry,mathCatalogue:cat,autoODZ:false};
  const empty=C.merge();
  const zero=['int','0'],one=rt.fromAST(['int','1']);
  const predicates=MatchinNumericInference.membership;
  const sets=Object.fromEntries(Object.entries(predicates).map(([set,p])=>[p,set]));
  const glyphs={eq:'=',neq:'≠',lt:'<',le:'≤',gt:'>',ge:'≥'};
  const complements={eq:'neq',neq:'eq',ge:'lt',gt:'le',lt:'ge',le:'gt'};
  const key=JSON.stringify;
  const aggregate=nodes=>nodes.length===0?one:nodes.length===1?nodes[0]:{kind:'collection',operator:'∧',children:nodes};
  const mainPredicates=['and','or','not'];

  function tree(predicate){
    const [op,...operands]=predicate;
    if(Object.hasOwn(glyphs,op))return rt.fromAST(predicate);
    if(Object.hasOwn(sets,op))return rt.fromAST(['membership','named',sets[op],null,null,1,...operands]);
    if(mainPredicates.includes(op)){
      return {kind:'collection',operator:{and:'∧',or:'∨',not:'¬'}[op],children:operands.map(tree)};
    }
    const sign={positive:'gt',nonnegative:'ge',negative:'lt',nonzero:'neq'}[op];
    return sign ? rt.fromAST([sign,operands[0],zero]) : rt.fromAST(operands[0]);
  }

  const terms=predicate=>mainPredicates.includes(predicate[0])?predicate.slice(1).flatMap(terms):predicate.slice(1);
  const rows=predicate=>{
    if(predicate[0]==='not'&&Object.hasOwn(complements,predicate[1][0])){
      const [op,...operands]=predicate[1];
      return rows([complements[op],...operands]);
    }
    return syntax.primitiveConditions(predicate,'logical-fact',null)||[{
      expression:rt.fromAST(terms(predicate)[0]),bound:rt.fromAST(zero),relation:'predicate',
      source:'logical-fact',registryConstraint:{predicate}
    }];
  };
  const workingDomain=(...inputs)=>deriveRestrictions(one,registry,{
    ...settings,skipMathData:true,inheritedRestrictions:C.merge(...inputs)
  });
  const required=(atoms,domain)=>deriveRestrictions(aggregate(atoms.flatMap(terms).map(rt.fromAST)),registry,
    {...settings,domain,inheritedRestrictions:undefined});
  const includes=(domain,obligation)=>solutionRangeMatch(one,one,null,{
    ...settings,initialDomain:domain,candidateDomain:obligation
  });

  const symbols=new Map();
  function remember(tree){
    if(tree?.kind==='variable'&&tree.physical_record)symbols.set(module_fis_data.structural.variableSymbol(tree),tree.physical_record);
    for(const child of tree?.children||[])remember(child);
  }
  remember(reference);
  remember(candidate);
  const dimensions=H.statementDimensions(symbols,settings);
  const prepared=statement=>logic.formula(syntax.predicate(rt.toAST(statement)));
  const input=prepared(reference),output=prepared(candidate);
  const explicit=(options.assumptions||[]).flatMap(value=>logic.mandatory(logic.formula(
    Array.isArray(value)?value:prepared(value))));
  const initialAtoms=options.scope==='independent'?[]:logic.mandatory(input);
  const declaredDimensions=(options.dimensionless||[]).map(atom=>['real',atom]);
  const fixedTrees=[...declaredDimensions,...explicit,...initialAtoms].map(tree);
  const inherited=options.inheritedRestrictions||empty;
  const initialFacts=workingDomain(inherited,{conditions:explicit.flatMap(rows)});
  const sourceRequirements=required(initialAtoms,initialFacts);
  const ambient=workingDomain(initialFacts,sourceRequirements);
  const limits={...(cat?.limits||{max_states:512,max_transitions:2048,max_depth:40}),...options.logicLimits};
  function branchDimensions(proposition,inherited=[]){
    const models=[];
    for(const branch of logic.alternatives(proposition)){
      if(models.length>=limits.max_states)return {ok:false,reason:'dimension-budget',models};
      const model=dimensions.establish([...fixedTrees,...branch.map(tree)],inherited);
      if(!model.ok)return {ok:false,reason:'incompatible-dimensions',issues:model.issues,models};
      models.push(model);
    }
    return {ok:true,models};
  }
  const sourceDimensions=branchDimensions(input);
  const sharedDimensions=sourceDimensions.ok&&options.scope!=='independent'?dimensions.common(sourceDimensions.models):[];
  const dimensionAnchor=dimensions.establish(fixedTrees,sharedDimensions);
  const targetDimensions=sourceDimensions.ok?branchDimensions(output,sharedDimensions):sourceDimensions;
  const dimensionStatus=targetDimensions.ok?{ok:true}:{
    ok:false,reason:targetDimensions.reason,issues:targetDimensions.issues
  };
  const compactDomain=domain=>({
    pending:domain.pending,impossible:domain.impossible,unsupported:domain.unsupported,
    conditions:domain.conditions.map(row=>({source:row.source,relation:row.relation,predicate:syntax.conditionPredicate(row),canonical:row.canonical})),
    components:domain.components.map(row=>({id:row.id,integer:!!row.integer,intervals:row.intervals}))
  });

  function makeContext(facts){
    const local=dimensions.establish([...fixedTrees,...facts.map(tree)],sharedDimensions);
    if(!local.ok)return {status:'invalid',certificate:{dimensions:local.issues,contradiction:local.contradiction}};
    const withFacts=workingDomain(ambient,{conditions:facts.flatMap(rows)});
    // The guard interpreter deliberately refuses all facts in an empty domain.
    // Still derive term obligations against the nonempty common context.
    const requirements=required(facts,withFacts.impossible?ambient:withFacts);
    const domain=workingDomain(withFacts,requirements);
    if(domain.pending||domain.unsupported.length)return {status:'invalid',certificate:{domain:compactDomain(domain)}};
    if(domain.impossible)return {status:'empty',certificate:{domain:compactDomain(domain)}};
    return {status:'ready',facts,domain,dimensions:local,cache:new Map(),defined:new Map()};
  }

  function defined(atoms,known){
    const id=key(atoms);
    if(!known.defined.has(id)){
      const requirement=required(atoms,known.domain);
      known.defined.set(id,includes(known.domain,requirement));
    }
    return known.defined.get(id);
  }

  function total(claim,known){
    if(mainPredicates.includes(claim[0]))return claim.slice(1).every(part=>total(part,known));
    return dimensions.accepts(known.dimensions,[tree(claim)])&&defined([claim],known).ok;
  }

  function admit(claim,known,meter){
    for(const branch of logic.alternatives(claim,()=>meter.transition())){
      if(!dimensions.accepts(known.dimensions,branch.map(tree)))return false;
      let local=known;
      const pending=[...branch];
      while(pending.length){
        // Only already-defined tests may act as local guards for later terms.
        const index=pending.findIndex(atom=>defined([atom],local).ok);
        if(index<0)return false;
        const [guard]=pending.splice(index,1);
        if(pending.length){
          const domain=workingDomain(local.domain,{conditions:rows(guard)});
          if(domain.impossible)break;
          if(domain.pending||domain.unsupported.length)return false;
          local={...local,domain,defined:new Map()};
        }
      }
    }
    return true;
  }

  function proveAtom(goal,known){
    if(known.status!=='ready')return {ok:false,status:'unconfirmed'};
    const id=key(goal);
    if(known.cache.has(id))return known.cache.get(id);
    let result;
    if(goal[0]==='and'||goal[0]==='or'){
      const clauses=goal.slice(1).map(clause=>proveAtom(clause,known));
      const ok=goal[0]==='and'?clauses.every(clause=>clause.ok):clauses.some(clause=>clause.ok);
      result={ok,status:ok?'established':'unconfirmed',clauses};
    }else if(!dimensions.accepts(known.dimensions,[tree(goal)])||!defined([goal],known).ok){
      result={ok:false,status:'unconfirmed',reason:'definedness-or-dimensions'};
    }else{
      const proof=rt.explain(goal,{...settings,domain:known.domain});
      result={ok:proof.result==='established',status:proof.result,trace:proof.trace};
    }
    known.cache.set(id,result);
    return result;
  }

  function canonical(claim,known){
    if(!admit(claim,known,{transition(){}}))return null;
    const size=node=>Array.isArray(node)?1+node.slice(1).reduce((sum,child)=>sum+size(child),0):0;
    const order=(a,b)=>size(a)-size(b)||(key(a)<key(b)?-1:key(a)>key(b)?1:0);
    const claimKey=key(claim),equalities=new Map();
    const substitutions=known.facts.filter(fact=>fact[0]==='eq'&&key(fact)!==claimKey)
      .map(fact=>{
        const [,a,b]=fact;
        const [before,after]=order(a,b)<=0?[b,a]:[a,b];
        return {before,after,fact};
      });
    function simplify(node){
      if(!Array.isArray(node))return node;
      const direct=substitutions.find(({before,after})=>key(before)!==key(after)&&key(before)===key(node));
      if(direct){
        equalities.set(key(direct.fact),direct.fact);
        return direct.after;
      }
      const compact=node.map((child,index)=>index?simplify(child):child);
      return syntax.canonical(compact,settings);
    }
    const fold=node=>mainPredicates.includes(node[0])?[node[0],...node.slice(1).map(fold)]:
      [node[0],...node.slice(1).map(simplify)];
    const normalized=logic.formula(fold(claim));
    return logic.identity(normalized)!==logic.identity(claim)&&admit(normalized,known,{transition(){}})?
      {claim:normalized,equalities:[...equalities.values()]}:null;
  }

  function* algebraicVariants(fact,known,meter){
    if(!Object.hasOwn(glyphs,fact[0])&&!Object.hasOwn(sets,fact[0]))return;
    if(!defined([fact],known).ok)return;
    const replace=(node,path,value)=>path.length?node.map((child,index)=>
      index===path[0]?replace(child,path.slice(1),value):child):value;
    for(let i=1;i<fact.length;i++){
      for(const row of syntax.scalarRewrites(fact[i],{...settings,domain:known.domain},
          ()=>meter.transition(),reason=>meter.cuts.add(reason))){
        const claim=replace(fact,[i,...row.path],row.replacement);
        if(key(claim)!==key(fact)&&admit(claim,known,meter)){
          yield {claim,rule:row.rule,path:[i,...row.path],guards:row.guards};
        }
      }
    }
  }

  function algebraicMatch(fact,goal,known,meter){
    if(fact[0]!==goal[0]||!defined([fact,goal],known).ok||!dimensions.accepts(known.dimensions,[tree(goal)]))return null;
    if(Object.hasOwn(glyphs,goal[0])){
      const proof=treeMatch(tree(fact),tree(goal),null,settings);
      if(proof.ok)return proof;
    }
    if(!Object.hasOwn(glyphs,goal[0])&&!Object.hasOwn(sets,goal[0]))return null;
    // The existing scalar registry only authenticates equality of values.
    // Apply it to detached scalar operands on the very same branch domain.
    const pairs=fact.slice(1).map((value,index)=>[value,goal[index+1]]);
    const steps=[];
    for(const [a,b] of pairs){
      if(key(a)===key(b))continue;
      if(syntax.scalarSafe(a,settings)===false||syntax.scalarSafe(b,settings)===false)return null;
      const remaining=limits.max_transitions-meter.metrics.transitions;
      if(remaining<8){
        meter.cuts.add('scalar-transitions');
        return null;
      }
      const budget=Math.min(remaining,48);
      const automatic=cat.automatic.filter(rule=>rule.kind!=='statement'&&
        (rule.lhs[0]===a[0]||rule.lhs[0]===b[0]));
      if(!automatic.length)return null;
      const localCatalogue={...cat,automatic,manual:[],limits:{max_states:Math.min(24,limits.max_states),
        max_transitions:budget,max_depth:Math.min(4,limits.max_depth)}};
      const verified=rt.compare(rt.fromAST(a),rt.fromAST(b),null,{
        ...settings,initialDomain:known.domain,mathCatalogue:localCatalogue
      });
      meter.transition(Math.max(1,Math.min(budget,verified.proof?.transitions||0)));
      meter.state(verified.proof?.states||0);
      if(verified.proof?.limited&&!verified.ok)meter.cuts.add('scalar-subsearch');
      if(!verified.ok)return null;
      steps.push({left:a,right:b,proof:verified.proof});
    }
    return {ok:true,mode:'registered-scalar-normalization',steps};
  }

  function counterexample(from,to,meter){
    if(symbols.size||logic.identity(from)===logic.identity(to))return null;
    const atomIds=new Set(),constants=new Map();
    const put=value=>constants.set(key(value),value);
    [0,1,-1,2,-2].forEach(value=>put(['int',String(value)]));
    function collect(node){
      if(!Array.isArray(node))return;
      if(node[0]==='atom')atomIds.add(node[1]);
      if(node[0]==='int'||node[0]==='rat')put(node);
      for(const child of node.slice(1))collect(child);
    }
    [from,to,...ambient.conditions.map(syntax.conditionPredicate).filter(Boolean)].forEach(collect);
    const atoms=[...atomIds];
    if(atoms.some(id=>JSON.parse(id)[0]!=='var')||atoms.length>4)return null;
    const initialValues=[...constants.values()];
    for(const value of initialValues){
      if(value[0]==='int'){
        const n=BigInt(value[1]);
        [n+1n,n-1n,-n].forEach(k=>put(['int',String(k)]));
        put(['rat',String(n*2n+1n),'2']);
        put(['rat',String(n*2n-1n),'2']);
      }
    }
    const values=[...constants.values()];
    const bind=(node,assignment)=>!Array.isArray(node)?node:node[0]==='atom'?
      assignment.get(node[1])||node:[node[0],...node.slice(1).map(child=>bind(child,assignment))];
    function exact(predicate){
      const [op,a]=predicate;
      if(op==='and'||op==='or'){
        const states=predicate.slice(1).map(exact);
        if(op==='and')return states.includes(false)?false:states.every(x=>x===true)?true:null;
        return states.includes(true)?true:states.every(x=>x===false)?false:null;
      }
      if(op==='not'){const result=exact(a);return result===null?null:!result;}
      return syntax.exact(predicate)??null;
    }
    const hypotheses=ambient.conditions.map(syntax.conditionPredicate);
    if(hypotheses.some(item=>!item))return null;
    const cap=Math.min(128,Math.floor(limits.max_transitions/8)),visited=new Set();
    function probe(assignment){
      const fingerprint=key(atoms.map(atom=>assignment.get(atom)));
      if(meter.metrics.models>=cap||visited.has(fingerprint))return null;
      visited.add(fingerprint);
      meter.metrics.models++;
      meter.transition();
      if(!hypotheses.every(hypothesis=>exact(bind(hypothesis,assignment))===true))return null;
      const premise=bind(from,assignment),conclusion=bind(to,assignment);
      if(exact(premise)!==true||exact(conclusion)!==false)return null;
      return {assignment:[...assignment].map(([id,value])=>({variable:JSON.parse(id),value})),
        premise,conclusion,premiseValue:true,conclusionValue:false};
    }
    // Test diagonals early. This preserves common equalities such as x=a
    // while still varying any symbol omitted by the candidate.
    for(const value of values){
      if(meter.metrics.models>=cap/2)break;
      const assignment=new Map(atoms.map(atom=>[atom,value]));
      const shared=probe(assignment);
      if(shared)return shared;
      if(atoms.length>1)for(const atom of atoms){
        for(const offset of [zero,['int','1']]){
          assignment.set(atom,offset);
          const varied=probe(assignment);
          if(varied)return varied;
        }
        assignment.set(atom,value);
      }
    }
    function seek(index,assignment){
      if(meter.metrics.models>=cap)return null;
      if(index===atoms.length)return probe(assignment);
      for(const value of values){
        assignment.set(atoms[index],value);
        const witness=seek(index+1,assignment);
        if(witness)return witness;
        if(meter.metrics.models>=cap)break;
      }
      assignment.delete(atoms[index]);
      return null;
    }
    return seek(0,new Map());
  }

  const directions=MatchinLogicInference.orientations(cat?.inference?.rules||[],syntax.predicate);
  const engine=logic.create({
    context:makeContext,proveAtom,canonical,admit,total,algebraicMatch,algebraicVariants,counterexample,
    match(pattern,value,binding,meter){
      const budget={work:0,limited:false};
      const found=syntax.match(pattern,value,binding,budget,settings,false);
      if(budget.limited)meter.cuts.add('logical-matcher');
      return found;
    },
    bind:syntax.bind,
    seed(scope,assumptions,known,step){
      return step('context',{scope,assumptions,status:known.status,
        domain:known.domain?compactDomain(known.domain):known.certificate,
        dimensions:known.dimensions?.constraints||[]});
    }
  },directions,limits);
  const scope={mode:options.scope==='independent'?'independent-assertions':'reference-domain-preserved',
    domain:compactDomain(ambient),dimensions:dimensionAnchor.constraints,dimensionStatus,explicit,
    dimensionless:options.dimensionless||[]};
  const valid=!!cat&&dimensionStatus.ok&&!ambient.pending&&!ambient.impossible&&!ambient.unsupported.length;
  const unavailable=(from,to)=>({status:'unconfirmed',
    reason:dimensionStatus.reason==='dimension-budget'?'budget':dimensionStatus.reason||'source-context',
    ...(dimensionStatus.reason==='dimension-budget'&&{limit:'dimensions'}),input:from,output:to,trace:[],metrics:{}});

  return {input,output,scope,ambient,dimensionAnchor,dimensionStatus,limits,
    direction(reverse,searchOptions){
      const [from,to]=reverse?[output,input]:[input,output];
      return valid?engine.search(from,to,searchOptions):unavailable(from,to);
    }
  };
}

function compareStatementDirections(engine,options={}){
  const forward=engine.direction(false,options),backward=engine.direction(true,options);
  const both=forward.status==='established'&&backward.status==='established';
  const classification=both?'equivalent':
    forward.status==='established'?(backward.status==='refuted'?'forward-only':'forward-established'):
    backward.status==='established'?(forward.status==='refuted'?'backward-only':'backward-established'):
    forward.status==='refuted'||backward.status==='refuted'?'not-equivalent':'unconfirmed';
  return {classification,equivalent:both,scope:engine.scope,limits:engine.limits,forward,backward};
}

function unavailableStatementProof(error){
  const unavailable={status:'unconfirmed',reason:error.message,trace:[],metrics:{}};
  return {classification:'unconfirmed',equivalent:false,forward:unavailable,backward:unavailable};
}

function proveStatements(reference,candidate,options={}){
  try{return compareStatementDirections(statementProofEngine(reference,candidate,options),options);}
  catch(error){return unavailableStatementProof(error);}
}

function evaluateStatements(reference,candidate,target,options,choices){
  const H=module_fis_history,C=module_fis_constraints,registry=options.registry,session=options.physicsSession;
  const previous=options.previousTree||reference,referenceRows=options.previousPhysics?.rows||options.initialPhysics.rows;
  const left=H.project(previous,referenceRows).tree,right=H.project(candidate,choices.rows).tree;
  const history=options.preservedSemanticDomain||options.initialSemanticDomain||options.initialDomain;
  // Historical assertion membership is truth evidence for its own statement.
  // Only intrinsic ODZ and registered declarations are common to both arrows.
  const historyConditions=(history?.conditions||[]).filter(row=>!['set-membership','logical-fact'].includes(row.source));
  const declarations=C.declarations(left,referenceRows,registry,options);
  const inherited=C.merge(options.inheritedRestrictions,{conditions:historyConditions.map(row=>({
    ...row,expression:H.project(row.expression,referenceRows).tree,bound:H.project(row.bound,referenceRows).tree
  }))},declarations);
  const mathOptions={...options,registry,inheritedRestrictions:inherited,comparisonRows:referenceRows,
    resolvedCandidateRows:choices.rows,autoODZ:false};
  let engine,proof;
  try{
    engine=statementProofEngine(left,right,mathOptions);
    proof=compareStatementDirections(engine,mathOptions);
  }catch(error){
    proof=unavailableStatementProof(error);
  }
  const refuted=[proof.forward,proof.backward].some(direction=>direction.status==='refuted');
  const status=proof.equivalent?'match':refuted?'different':'unknown';
  const trees={id:'trees',implemented:true,ok:proof.equivalent,status,mode:'bidirectional-logic',
    reason:proof.equivalent?'Доказаны оба направления следования':
      refuted?'Найден точный контрпример для одного из направлений':'Доказательство обоих направлений не завершено',
    proof};
  const correctDimensions=!!engine?.dimensionStatus.ok;
  const dimensionMismatch=engine?.dimensionStatus.reason==='incompatible-dimensions';
  const dimensions={id:'dimensionalClasses',implemented:!!engine,ok:proof.equivalent&&correctDimensions,
    status:proof.equivalent&&correctDimensions?'match':dimensionMismatch?'different':'unknown',
    reason:correctDimensions?'Размерности проверены в контекстах доказанных переходов':'Не согласован исходный размерностный контекст',
    proof:{mode:'branch-dimensions',constraints:engine?.dimensionAnchor.constraints||[]}};
  const ranges={id:'solutionRanges',implemented:!!engine,ok:proof.equivalent,
    status:proof.equivalent?'match':'unknown',
    reason:proof.equivalent?'Обе области решений совпадают в исходной ОДЗ':'Включение множеств решений не подтверждено в обоих направлениях',
    preparedReference:proof.scope?.domain, preparedCandidate:proof.scope?.domain};
  const physical=[...referenceRows,...choices.rows].some(row=>row.selection&&!row.ordinary);
  const numeric=proof.equivalent&&physical?module_numeric_integrity.compare(H.project(reference,options.initialPhysics.rows).tree,right,{
    ...mathOptions,registeredConditions:engine.ambient,referenceRows:options.initialPhysics.rows,candidateRows:choices.rows
  }):{id:'numericIntegrity',implemented:true,ok:proof.equivalent,status:proof.equivalent?'match':'unknown',
    reason:proof.equivalent?'Значения и условия подтверждены в обоих направлениях':'Двустороннее числовое подтверждение отсутствует'};
  const factors=[trees,ranges,dimensions,numeric],accepted=factors.every(factor=>factor.ok),conditional=!!numeric.conditional;
  const result={accepted,fullyVerified:accepted&&!conditional,conditional,method:'bidirectional-logic',target,factors,
    quantityChoices:{phase:'quantity-choice',decisions:choices.decisions,assumptions:choices.assumptions,limited:choices.limited,status:choices.status},
    pipeline:['quantity-choice','dimensional-class','domain','statement-inference','numeric-integrity'],
    statementProof:proof,domainHistory:{mode:'source-domain-preserved',autoODZ:false,conditional,
      narrowedThisStep:false,addedConditions:[],candidateAssumptionsCommitted:false}};
  if(accepted){
    const snapshot=H.capture(candidate,{session,registry,rows:choices.rows});
    // An alternative's assumptions and dimensions stay within its proof.
    snapshot.model.constraints=engine.dimensionAnchor.constraints;
    result.semanticSnapshot=snapshot;
    result.preservedSemanticDomain=engine.ambient;
    result.agreement={method:result.method,algebraicIdentity:false,dimensionalAgreement:true,
      compatibleMeanings:[],assumptions:choices.assumptions};
  }
  return result;
}

const criteria={
  trees:treeMatch,
  solutionRanges:solutionRangeMatch,
  dimensionalClasses:(reference,candidate,target,options={})=>module_fis_history.compare(reference,candidate,options).criterion
};
// A user may replace only an unsuccessful scalar-tree proof. Unknown or
// unsuccessful dimension/domain checks are never eligible for this action.
function canConfirmTrees(result){
  const factors=result?.factors||[],trees=factors.find(f=>f.id==='trees');
  return !result?.accepted&&!!trees?.implemented&&!trees.ok&&['different','unknown'].includes(trees.status)
    &&['solutionRanges','dimensionalClasses','numericIntegrity'].every(id=>factors.some(f=>f.id===id&&f.implemented&&f.ok))
    &&factors.every(f=>f.id==='trees'||f.implemented&&f.ok);
}
function evaluate(reference,candidate,target=chooseTarget(reference),options={}){
  const H=module_fis_history,C=module_fis_constraints,registry=options.registry||module_measurements.registry,session=options.physicsSession;
  const statementMode=[options.previousTree||reference,candidate].every(tree=>['relation','collection'].includes(unwrap(tree)?.kind));
  if(statementMode)options={...options,statementMode};
  if(!options.initialPhysics){
    const sourceChoices=H.resolve(reference,{...options,registry,session,complete:true});
    options={...options,initialPhysics:H.capture(reference,{session,registry,rows:sourceChoices.rows})};
  }
  const choices=H.resolve(candidate,{...options,registry,session,reference,complete:true});
  if(statementMode)return evaluateStatements(reference,candidate,target,{...options,registry},choices);
  options={...options,resolvedCandidateRows:choices.rows};
  const physics=H.compare(reference,candidate,options),dimension=physics.criterion;
  const quantityChoices={phase:'quantity-choice',decisions:choices.decisions,assumptions:choices.assumptions,limited:choices.limited,status:choices.status};
  const pipeline=['quantity-choice','dimensional-class'];
  if(!dimension.ok){
    const factors=['trees','solutionRanges'].map(id=>({id,implemented:true,ok:false,status:'not-run',reason:dimension.reason}));factors.push(dimension);
    return {accepted:false,fullyVerified:false,conditional:false,method:null,target,factors,quantityChoices,pipeline};
  }
  const previousRows=options.previousPhysics?.rows||(options.previousTree?H.inspect(options.previousTree,{session:options.physicsSession,scope:options.initialPhysics,registry}):null);
  const prepare=physical=>{
    const comparisonRows=previousRows||physical.scope?.rows||[],left=options.previousTree?H.project(options.previousTree,comparisonRows).tree:physical.reference;
    const preparedTarget=options.previousTree||physical.changed?chooseTarget(left):target;
    return {left,right:physical.candidate,target:preparedTarget,comparisonRows,options:{...options,registry,dimensionProof:physical.criterion,comparisonRows}};
  };
  const pair=prepare(physics);pipeline.push('tree-equivalence');
  const containsMembership=n=>n?.operator==='∈'||n?.children?.some(containsMembership);
  const usesMembership=containsMembership(pair.left)||containsMembership(pair.right);
  let trees=criteria.trees(pair.left,pair.right,pair.target,pair.options),ordinary=structuredClone(trees),method='algebraic';
  if(usesMembership&&!trees.ok)trees={...trees,status:'membership-different',reason:'Условия принадлежности различаются'};
  const alternatives=[[...new Map([...(options.initialPhysics.decisions||[]),...choices.decisions].filter(d=>d.quantity_id).map(d=>[JSON.stringify([d.symbol,d.key]),d])).values()]];
  pipeline.push('domain');
  const domain=(tree,rows,extra={})=>C.derive(tree,registry,{...options,...extra,quantityRows:rows},deriveRestrictions);
  const inherited=options.preservedSemanticDomain||options.initialSemanticDomain||(physics.changed?deriveRestrictions(pair.left,registry):options.initialDomain)||deriveRestrictions(pair.left,registry);
  const domainRows=[...(physics.scope?.rows||[]),...(previousRows||[])],projectedDomain={...inherited,conditions:inherited.conditions.map(c=>({...c,expression:H.project(c.expression,domainRows).tree,bound:H.project(c.bound,domainRows).tree}))};
  // New physical symbols carry their declared ranges from their first recognition.
  // Reassigning an existing symbol cannot silently shrink the historical domain.
  const knownSymbols=new Set([...(physics.scope?.rows||[]),...(previousRows||[])].map(r=>r.symbol));
  const newRows=physics.occurrences.filter(r=>!knownSymbols.has(r.symbol));
  const newDeclarations=C.declarations(pair.right,newRows,registry,options);
  const original=domain(pair.left,pair.comparisonRows,{inheritedRestrictions:C.merge(projectedDomain,newDeclarations)});
  const domains=accumulateDomains(pair.left,pair.right,{...pair.options,autoODZ:options.autoODZ!==false,originalDomain:original,firstDomain:options.initialSemanticDomain||options.initialDomain||original,referenceRows:pair.comparisonRows,quantityRows:physics.occurrences,target:pair.target});
  const domainOptions={...pair.options,initialDomain:domains.accumulated,candidateDomain:domains.current};
  if(!usesMembership&&!trees.ok){
    const normalized=mathRuntime.compare(pair.left,pair.right,pair.target,{...domainOptions,mathCatalogue:session?.catalogue?.math});
    if(normalized.ok){trees=normalized;trees.ordinaryComparison=ordinary;}
    else trees={...trees,registryComparison:normalized,...(normalized.status==='unknown'?{status:'unknown',reason:normalized.reason}:{})};
  }
  // Algebra reads the already committed choices. It cannot pick another
  // quantity just to make the next transition pass.
  // Validate coefficients before allowing a dimensional masking fallback.
  // Different factors on the *same* physical basis cannot be hidden.
  const coefficients=usesMembership?{status:'not-run'}:module_coefficient_projection.compare(pair.left,pair.right,{
    ...pair.options,comparisonRows:pair.comparisonRows,resolvedCandidateRows:physics.occurrences});
  if(!trees.ok&&coefficients.ok){
    trees={...coefficients,ordinaryComparison:ordinary};method='coefficient-projection';pipeline.push('coefficient-projection');
  }
  if(!trees.ok&&coefficients.status==='different')pipeline.push('coefficient-mismatch');
  if(!usesMembership&&!trees.ok&&coefficients.status!=='different'){
    const matched=physicalTreeMatch(pair.left,pair.right,physics,pair.options);
    if(matched.ok){
      // This sidecar reads the original scalar canonical trees. It is NOT a
      // replacement for their comparison or a rewrite of physical dimensions.
      const coefficientSlice=module_coefficient_projection.exactSlice(pair.left,pair.right,{
        ...pair.options,comparisonRows:pair.comparisonRows,resolvedCandidateRows:physics.occurrences});
      pipeline.push('canonical-coefficient-slice');
      // A dimension-only mask is a candidate correspondence, not an equality
      // proof. In particular, E -> k*T cannot be accepted as E = k*T.
      // A physical law must certify the complete change, including its
      // coefficient. The current index is only a reverse lookup and supplies
      // no rewrite certificate. The user's existing manual-tree confirmation
      // remains available, subject to the original dimension and ODZ checks.
      const reason='Размерности совпадают, но замена физических основ не подтверждена зарегистрированным законом с точным коэффициентом.';
      const index=session?.catalogue?.coefficientIndex||module_fis_data.store.catalogue?.coefficientIndex;
      const registryCandidates=coefficients.proof?.registry_candidates||[];
      const lawsWithCoefficients=registryCandidates.filter(id=>{
        const coefficient=index?.byLaw?.get(id)?.coefficient;
        return coefficient&&coefficient!=='1';
      });
      if(coefficientSlice.status==='different'){
        trees={...matched,ok:false,status:'different',reason:coefficientSlice.reason,ordinaryComparison:ordinary,
          proof:{...matched.proof,coefficientSlice:coefficientSlice.proof}};
        pipeline.push('canonical-coefficient-mismatch');
      }else if(lawsWithCoefficients.length&&coefficientSlice.status!=='match'){
        // A role index is not a proof of the law. Without an exact numerical
        // slice, retain the existing conservative coefficient restriction.
        trees={...matched,ok:false,status:'unknown',reason,ordinaryComparison:ordinary,
          proof:{...matched.proof,lawVerified:false,registryCandidates,lawsWithCoefficients,coefficientStatus:coefficients.status,
            coefficientSlice:coefficientSlice.reason}};
        pipeline.push('physical-coefficient-law-unverified');
      }else{
        // The canonical comparison is unchanged. A matching exact numerical
        // slice only removes a false coefficient veto; physical masking remains
        // explicitly conditional and all domain/numeric checks still run.
        trees={...matched,ordinaryComparison:ordinary};method='physical-dimensional';
        trees.proof.compatibleMeanings=alternatives;
        if(coefficientSlice.status==='match')trees.proof.coefficientSlice=coefficientSlice.proof;
      }
    }
  }
  if(!trees.ok&&coefficients.status==='different')trees={...coefficients,ordinaryComparison:ordinary};
  // Unlike the scalar-tree route, numerical truth and known-law coefficients
  // cannot be accepted by user confirmation or erased by physical masking.
  const originalReference=H.project(reference,options.initialPhysics.rows||[]).tree;
  const numericIntegrity=module_numeric_integrity.compare(originalReference,pair.right,{
    ...pair.options,registry,registeredConditions:domains.accumulated,
    physicsSession:session,referenceRows:options.initialPhysics.rows,candidateRows:physics.occurrences});
  pipeline.push('numeric-integrity');
  const ranges=domains.ranges;
  // Run the ordinary domain checks first, without a synthetic successful tree
  // proof: manual confirmation must not activate any extra domain exception.
  const userConfirmed=options.confirmTreeReference===true&&canConfirmTrees({accepted:false,factors:[trees,ranges,dimension,numericIntegrity]});
  if(userConfirmed){
    trees={...trees,ok:true,status:'user-confirmed',reason:'Эквивалентность деревьев подтверждена пользователем',automaticComparison:structuredClone(trees),confirmedBy:'user'};
    method='user-confirmed';pipeline.push('user-tree-confirmation');
  }
  const factors=[trees,ranges,dimension,numericIntegrity],conditional=userConfirmed||method==='physical-dimensional'||!!ranges.conditional||!!numericIntegrity.conditional,accepted=factors.every(f=>f.ok);
  const result={accepted,fullyVerified:!conditional&&factors.every(f=>f.implemented&&f.ok),conditional,method,target,factors,quantityChoices,pipeline,domainHistory:domains.history};
  if(userConfirmed)result.userConfirmation={criterion:'trees',previousReferenceKey:recordKey(pair.left),referenceKey:recordKey(pair.right),source:'user'};
  if(accepted){
    result.domainHistory.candidateAssumptionsCommitted=domains.history.autoODZ&&domains.history.addedConditions.length>0;
    result.semanticSnapshot=H.capture(candidate,{session:options.physicsSession,registry,rows:physics.occurrences});
    result.semanticSnapshot.assumptions=[...new Map([...(options.initialPhysics.assumptions||[]),...(options.previousPhysics?.assumptions||[]),...choices.assumptions].map(a=>[JSON.stringify([a.symbol,a.key]),a])).values()];
    const model=result.semanticSnapshot.model,prior=dimension.proof.reference;
    model.constraints=[...new Map([...prior.constraints,...model.constraints].map(c=>[JSON.stringify([c.terms,c.constant]),c])).values()];
    model.ordinary=[...new Set([...prior.ordinary,...model.ordinary])];
    result.preservedSemanticDomain=domains.effective;
    result.agreement={method,algebraicIdentity:method==='algebraic',dimensionalAgreement:true,compatibleMeanings:alternatives,assumptions:result.semanticSnapshot.assumptions};
  }
  return result;
}

const logic=Object.freeze({
  compare:proveStatements, read:mathRuntime.logic.read,
  entails(reference,candidate,options={}){
    try{return statementProofEngine(reference,candidate,options).direction(false,options);}
    catch(error){return unavailableStatementProof(error).forward;}
  },
  apply(reference,candidate,rule,options={}){
    try{
      const engine=statementProofEngine(reference,candidate,options);
      return engine.direction(!!options.reverse,{...options,directRule:{id:rule,orientation:options.reverse?'reverse':'forward'}});
    }catch(error){return unavailableStatementProof(error).forward;}
  }
});
return {evaluate,logic,canConfirmTrees,chooseTarget,criteria,recordKey,hasRecord,deriveRestrictions,mathRuntime,denominatorRestrictions,constructionRestrictions,accumulateDomains,physicalRestrictions:(tree,registry,options)=>module_fis_constraints.derive(tree,registry,options,deriveRestrictions)};
})();
const {Editor}=module_8;
const {isNode,isToken}=module_0;
const {characters,argumentSlots}=dotchin;
const {FieldsEditor,dotchinRegistry,projectDotchin}=module_fields_editor;
// A registry profile owns an operator slot and one operand expression.
// Both mini input and application use the ordinary Editor and EDIT route.
const systemAutopilot=(()=>{
  const profiles=new WeakMap();
  const registryFor=base=>{
    if(profiles.has(base))return profiles.get(base);
    const operators=Object.fromEntries(Object.entries(base.arithmetic).filter(([,v])=>['+','-','*','/'].includes(v.key)));
    const profile={...base,version:base.version+' / operation-pair-1',rootKind:'operation_pair',
      limits:{...base.limits,symbols:Math.min(base.limits.symbols,128),nodes:Math.min(base.limits.nodes,64),depth:Math.min(base.limits.depth,12),digits:Math.min(base.limits.digits,24),name:Math.min(base.limits.name,24)},
      blocks:{...base.blocks,operation_pair:{name:'Операция к обеим частям',family:'operation',slots:['operator','operand'],operators}},
      arithmetic:Object.fromEntries(Object.entries(base.arithmetic).filter(([,v])=>['/','*'].includes(v.key))),
      comparison:[],comparisonExtensions:{},logical:{},disabledLaws:['variable.indices','variable.call','number.period','relation.link','relation.extend','collection.link'],enclosures:{group:base.enclosures.group,module:base.enclosures.module},auto:{...base.auto,period:false,arguments:false,freeGroup:false,module:false},
      executor:{...base.executor,
        offers(){
          const root=this.top.root;
          if(root.kind==='operation_pair'&&root.parts[0]?.hole){
            const out=[];this.denials=[];
            this.offer(out,'operation.operator',root,'operator',Object.keys(this.R.blocks.operation_pair.operators).join(' '),c=>Object.hasOwn(this.R.blocks.operation_pair.operators,c),t=>{root.parts[0]=this.token(t,root,'operator');root.meta.operator=this.R.blocks.operation_pair.operators[t.char].key;});
            return out;
          }
          return base.executor.offers.call(this).filter(p=>!this.R.disabledLaws.includes(p.law)).map(p=>p.law==='binary.link'?{...p,match:c=>base.arithmetic[c]?.key==='/'&&p.match(c)}:p);
        },
        complete(n){if(n?.kind==='operation_pair')return n.parts[0]?.role==='operator'&&n.parts.length===2&&this.complete(n.parts[1]);return base.executor.complete.call(this,n);}
      }};
    profiles.set(base,profile);return profile;
  };
  const create=registry=>new Editor({registry:registryFor(registry||module_measurements.registry)});
  const read=editor=>{
    if(!editor||editor.disposed)return {ok:false,reason:'Операция недоступна'};
    const v=editor.view(),root=v.tree;
    if(v.rejection||!v.complete||v.drafts.length||v.rollback||root.kind!=='operation_pair'||!editor.builder.complete(root))return {ok:false,reason:'Завершите пару оператор — операнд'};
    const operator=root.meta.operator,expression=root.parts[1],nodes=expression.parts.filter(isNode),node=nodes[0];
    if(!operator||nodes.length!==1)return {ok:false,reason:'Завершите операнд'};
    const operand=[...characters(expression)].map(t=>t.char).join('');
    return {ok:true,operator,operand,kind:node.kind,grouped:!!expression.meta.grouped||!!node.meta.grouped,text:operator+operand,tree:structuredClone(expression),sourceTokenIds:v.map.map(m=>m.id),registryVersion:editor.registry.version};
  };
  const parse=(text,registry=module_measurements.registry)=>{
    const editor=create(registry),input=String(text).replace(/\s/gu,'');
    try{editor.dispatch({type:'INSERT',position:0,text:input,origin:'PASTE'});const result=read(editor);return result.ok&&editor.view().text===input?result:{ok:false,reason:editor.view().rejection?.reason||result.reason||'Недопустимая операция'};}catch(error){return {ok:false,reason:error.message};}finally{editor.dispose();}
  };
  const parts=editor=>{
    if(!editor||editor.disposed)return null;const view=editor.view();if(!view.complete||view.rejection||!view.text)return null;
    let relation=view.tree;
    while(relation){const nodes=relation.parts.filter(isNode);if((relation.kind==='expression'||relation.kind==='collection'&&relation.meta.grouped)&&nodes.length===1)relation=nodes[0];else break;}
    if(relation?.kind!=='relation'||relation.meta.comparison!=='=')return null;
    const sides=relation.parts.filter(isNode);if(sides.length!==2)return null;
    const positions=new Map(view.map.map(m=>[m.id,m]));
    const spans=sides.map(side=>{const entries=[...characters(side)].map(t=>positions.get(t.id)).filter(Boolean);return entries.length?{id:side.id,start:entries[0].start,end:entries.at(-1).end}:null;});
    return spans.every(Boolean)?{left:spans[0],right:spans[1],view}:null;
  };
  const apply=(editor,source)=>{
    const operation=typeof source==='string'?parse(source,editor instanceof FieldsEditor?module_measurements.registry:editor.registry):read(source);if(!operation.ok)return operation;
    const pair=parts(editor);if(!pair)return {ok:false,reason:'Нужно завершённое уравнение с одним знаком ='};
    const protect=!operation.grouped&&(operation.kind==='unod'||operation.kind==='binod'&&['*','/'].includes(operation.operator));
    const suffix=operation.operator+(protect?'('+operation.operand+')':operation.operand),insert=(position,text)=>({type:'INSERT',position,text,origin:'SYSTEM'}),wrap=operation.operator==='*'||operation.operator==='/';
    const edits=wrap?[insert(pair.right.start,'('),insert(pair.right.end+1,')'+suffix),insert(pair.left.start,'('),insert(pair.left.end+1,')'+suffix)]:[insert(pair.right.end,suffix),insert(pair.left.end,suffix)];
    let expected=pair.view.text;for(const edit of edits)expected=expected.slice(0,edit.position)+edit.text+expected.slice(edit.position);
    const original=new Map(pair.view.map.map(m=>[m.id,m.char]));
    const events=[{type:'FOCUS',position:edits[0].position},...edits,{type:'FOCUS',position:expected.length}];
    const result=editor.applyEdits(events,view=>{
      if(view.text!==expected||!parts(editor))throw Error('Не удалось применить операцию к обеим частям');
      const after=new Map(view.map.map(m=>[m.id,m.char]));for(const [id,char] of original)if(after.get(id)!==char)throw Error('Исходные блоки должны сохраниться');
    });
    if(result.ok)editor.journal.push({type:'SYSTEM_OPERATION',route:'EDIT',operator:operation.operator,operand:operation.operand,operandTree:operation.tree,sourceTokenIds:operation.sourceTokenIds,registryVersion:operation.registryVersion,sides:[pair.left.id,pair.right.id],events:edits.map(e=>({type:e.type,position:e.position,text:e.text})),preservedTokenIds:[...original.keys()]});
    return {...result,operation,edits};
  };
  return {registryFor,create,read,parse,parts,apply};
})();

// Both-side operations annotate a manual record. Their actual structural
// snapshots stay available for duplicate checks and undo/redo reconciliation.
const transformationRecords=(()=>{
  const snapshot=view=>structuredClone({text:view.text,tree:view.tree,expressionTree:view.expressionTree,map:view.map,entries:view.entries,ranges:view.ranges,states:view.states,complete:true,drafts:[]});
  const entry=(view,proof)=>({key:equivalence.recordKey(view.expressionTree),snapshot:snapshot(view),proof:structuredClone(proof),operations:[],operationCount:0});
  const active=record=>(record.operations||[]).slice(0,record.operationCount??record.operations?.length??0);
  const lastKey=record=>active(record).at(-1)?.key||record.key;
  const changed=session=>{session.recordRevision=(session.recordRevision||0)+1;};
  const reconcile=(session,tree)=>{
    const record=session.entries.at(-1);if(!record?.operations?.length)return false;
    const key=equivalence.recordKey(tree),cursor=key===record.key?0:record.operations.findLastIndex(operation=>operation.key===key)+1;
    if(!cursor&&key!==record.key||cursor===record.operationCount)return false;
    record.operationCount=cursor;changed(session);return true;
  };
  const appendOperation=(session,beforeTree,view,operationView,operation,proof)=>{
    const record=session.entries.at(-1);
    if(!proof.accepted||!record||lastKey(record)!==equivalence.recordKey(beforeTree))return false;
    const operations=active(record);
    operations.push({key:equivalence.recordKey(view.expressionTree),snapshot:snapshot(view),notation:snapshot(operationView),operation:structuredClone(operation),proof:structuredClone(proof)});
    record.operations=operations;record.operationCount=operations.length;changed(session);return true;
  };
  const appendManual=(session,view,proof)=>{
    if(!proof.accepted)return false;
    const userConfirmed=proof.method==='user-confirmed'&&proof.userConfirmation?.criterion==='trees';
    // Revisiting an older form can itself be a new, explicitly confirmed
    // reference. A repeated click on the current reference adds nothing.
    if(userConfirmed?lastKey(session.entries.at(-1))===equivalence.recordKey(view.expressionTree):equivalence.hasRecord(session.entries,view.expressionTree))return false;
    const record=entry(view,proof);session.entries.push(record);
    if(userConfirmed)session.treeReferenceIndex=session.entries.length-1;
    changed(session);return true;
  };
  const latest=session=>session?.entries?.length?(active(session.entries.at(-1)).at(-1)||session.entries.at(-1)):null;
  return {entry,active,latest,reconcile,appendOperation,appendManual};
})();

const workspace=document.querySelector('#workspace'),hint=document.querySelector('#workspace-hint');
const fields=[];let active=null,serial=0,layer=0,gesture=null,drag=null,lastTap=null,touchCreatedUntil=0;
const MATH='http://www.w3.org/1998/Math/MathML';
const clean=text=>String(text).replace(/[\r\n\t]/gu,'');
const clamp=(n,a,b)=>Math.min(Math.max(n,a),Math.max(a,b));
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
const math=(tag,...children)=>{const n=document.createElementNS(MATH,tag);for(const c of children)if(c)n.append(c);return n;};
const box=(left,top,width,height)=>({left,top,right:left+width,bottom:top+height,width,height});
const rect=n=>n.getBoundingClientRect();
const point=(x,r)=>({x,y:r.top,height:Math.max(14,r.height)});

// Animation proxies never participate in MathML layout or caret hit testing.
function visualSnapshot(field) {
  const origin=field.content.getBoundingClientRect(), points=new Map();
  for(const node of field.formula.querySelectorAll('[data-motion-id]')){
    const rule=node.localName==='mfrac';
    const r=node.getBoundingClientRect(), style=getComputedStyle(node);
    if(!r.width || !r.height)continue;
    const y=rule?(node.firstElementChild.getBoundingClientRect().bottom+
      node.lastElementChild.getBoundingClientRect().top)/2:r.top;
    points.set(node.getAttribute('data-motion-id'),{node,rule,x:r.left-origin.left,y:y-origin.top,
      w:r.width,h:rule?1:r.height,text:rule?'':node.textContent,color:style.color,
      font:style.fontSize+' '+style.fontFamily,state:node.getAttribute('data-state'),
      system:node.hasAttribute('data-auto'),group:node.getAttribute('data-membership')||''});
  }
  return points;
}

function transitionVisuals(field,before,action){
  const after=visualSnapshot(field), running=field.visualFlights??=new Map();
  const base=field.content.getBoundingClientRect();
  for(const [id,flight] of running){
    const r=flight.ghost.getBoundingClientRect(),old=before.get(id);
    if(old)Object.assign(old,{x:r.left-base.left,y:r.top-base.top,w:r.width,h:r.height});
    flight.animation.cancel();flight.ghost.remove();flight.node?.classList.remove('in-flight');
  }
  running.clear();
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const run=(id,from,to,vanish=false)=>{
    const item=to||from,ghost=document.createElement('span');
    ghost.className='visual-proxy';ghost.setAttribute('aria-hidden','true');ghost.textContent=item.text;
    const dx=from.x-item.x,dy=from.y-item.y,dist=Math.hypot(dx,dy);
    Object.assign(ghost.style,{left:item.x+'px',top:item.y+'px',width:item.w+'px',height:item.h+'px',
      color:item.color,font:item.font,background:item.rule?'currentColor':'transparent'});
    if(!item.rule){
      const glyph=item.node.cloneNode(false);glyph.removeAttribute('class');glyph.textContent=item.text;
      const inline=math('math',glyph);inline.style.font=item.font;inline.style.color='inherit';
      ghost.replaceChildren(inline);
    }
    field.content.append(ghost);to?.node.classList.add('in-flight');
    const scale=item.w?from.w/item.w:1;
    const spread=to && from.group!==to.group ? Math.min(65,Math.max(0,item.x)*.23) : 0;
    const animation=ghost.animate([{transform:'translate('+dx+'px,'+dy+'px) scaleX('+scale+')',
      opacity:from.enter?.25:1,color:from.enter?'#89908e':from.color},
      {transform:vanish?'translate(-5px,-2px) scaleX(.75)':'none',opacity:vanish?0:1,color:item.color}],
      {delay:spread,fill:'backwards',duration:vanish?170:Math.min(350,155+dist*1.2+Math.abs(dx)*.45),easing:'cubic-bezier(.22,.65,.24,1)'});
    running.set(id,{ghost,node:to?.node,animation});
    animation.onfinish=()=>{if(running.get(id)?.animation!==animation)return;ghost.remove();to?.node.classList.remove('in-flight');running.delete(id);};
  };
  let released=[];
  for(const [id,old] of before){
    const next=after.get(id);
    if(!next){if(old.system||old.rule){run(id,old,null,true);released.push(old);}continue;}
    const moved=Math.abs(next.x-old.x)+Math.abs(next.y-old.y)>1;
    if(moved || next.rule&&Math.abs(next.w-old.w)>1)run(id,old,next);
    if(old.group&&old.group!==next.group||old.state==='waiting'&&next.state!=='waiting')released.push(next);
  }
  for(const [id,next] of after)if(!before.has(id)&&(next.system||next.rule))
    run(id,{...next,enter:true,w:next.rule?1:next.w},next);
  field.content.querySelector('.reverse-wave')?.remove();
  if(released.length && ['DELETE','UNDO','CANCEL_PENDING','FOCUS'].includes(action)){
    const mark=document.createElement('span');mark.className='reverse-wave';mark.textContent='‹  ‹  ‹';mark.setAttribute('aria-hidden','true');
    const left=Math.min(...released.map(p=>p.x)),right=Math.max(...released.map(p=>p.x+p.w));
    Object.assign(mark.style,{left:left+'px',top:Math.min(...released.map(p=>p.y))+'px'});
    field.content.append(mark);const a=mark.animate([{transform:'translateX('+Math.max(8,right-left-15)+'px)',opacity:0},{opacity:.28,offset:.3},{transform:'none',opacity:0}],{duration:245});a.onfinish=()=>mark.remove();
  }
}

const restrictionsDock=el('aside','components-dock'),restrictionsTitle=el('div','components-dock-title','Величины и ограничения'),restrictionSections=el('div','component-sections');
restrictionsTitle.hidden=true;restrictionsDock.setAttribute('aria-label','Обозначения выражений и уравнений');restrictionsDock.hidden=true;restrictionsDock.append(restrictionsTitle,restrictionSections);document.body.append(restrictionsDock);
let restrictionsDockHeight=-1;
function workspaceHeight(){return Math.max(80,window.innerHeight-(restrictionsDock.hidden?0:restrictionsDock.offsetHeight));}
function renumberFields(){for(const f of fields)f.relabel?.();}
function syncRestrictionsDock(){
  renumberFields();
  restrictionsDock.refreshDomains?.();
  restrictionsDock.hidden=!restrictionSections.children.length;
  const height=restrictionsDock.hidden?0:restrictionsDock.offsetHeight;if(height===restrictionsDockHeight)return;
  restrictionsDockHeight=height;document.documentElement.style.setProperty('--restrictions-dock-height',height+'px');
  for(const f of fields)if(f.move){f.move(f.x,f.y);f.schedule();}
}
if(window.ResizeObserver)new ResizeObserver(syncRestrictionsDock).observe(restrictionsDock);

// Deletions keep the original live objects for five seconds. No expression
// text is parsed to restore a field, its confirmed structure, or its history.
const deletion=(()=>{
  const tray=el('aside','deletion-tray'),target=el('button','deletion-target'),undo=el('button','deletion-undo'),undoLabel=el('span',null,'Undo'),countdown=el('span','deletion-countdown'),notice=el('span','sr-only');
  const visual=el('span','deletion-target-visual'),label=el('span','deletion-target-label','Удалить');
  visual.setAttribute('aria-hidden','true');
  visual.innerHTML='<svg class="deletion-target-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7M14 10v7"/></svg>';
  visual.append(label);target.append(visual);
  const proximity=distance=>{
    const linear=clamp((220-distance)/140,0,1),progress=linear*linear*(3-2*linear);
    target.style.setProperty('--delete-size',(34+48*progress)+'px');
    target.style.setProperty('--delete-icon-size',(19+9*progress)+'px');
    target.style.setProperty('--delete-icon-lift',(-8*progress)+'px');
    target.style.setProperty('--delete-label-opacity',String(clamp((progress-.45)/.55,0,1)));
  };
  tray.hidden=true;target.hidden=true;undo.hidden=true;target.type=undo.type='button';target.tabIndex=-1;target.setAttribute('aria-label','Область удаления');notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');undo.append(undoLabel,countdown);tray.append(target,undo,notice);document.body.append(tray);
  const pending=new Map();let ticker=0,sequence=0;
  const latest=()=>[...pending.values()].sort((a,b)=>a.sequence-b.sequence).at(-1);
  const render=()=>{
    const ready=!!drag?.deletionReady&&!!drag?.moved;
    target.hidden=!ready;const tx=latest();undo.hidden=!tx;tray.hidden=!ready&&!tx;
    if(tx){const seconds=Math.max(1,Math.ceil((tx.deadline-Date.now())/1000));countdown.textContent=String(seconds);undo.setAttribute('aria-label','Отменить удаление. Осталось '+seconds+' секунд');}
    if(ready)target.setAttribute('aria-label',drag.field.historyPanel&&!drag.field.historyPanel.hidden?'Удалить историю при отпускании':'Удалить каретку при отпускании');
    if(!ready){target.classList.remove('hot');proximity(Infinity);}
  };
  const finishDrag=()=>{
    const current=drag;if(!current){render();return;}
    current.field.root.classList.remove('drop-delete-field');current.field.historyPanel?.classList.remove('drop-delete-history');current.dropKind=null;
    drag=null;clearTimeout(current.deleteDelay);current.field.root.classList.remove('dragging');
    if(current.field.grip.hasPointerCapture(current.id))current.field.grip.releasePointerCapture(current.id);
    if(!current.field.softDeleted&&!current.field.removed)current.field.paint();render();
  };
  const finalize=tx=>{
    const field=tx.field;
    if(tx.whole)field.destroy();
    else if(!field.removed&&field.transformationHistory===tx.history){field.transformationHistory=null;field.historyRows.replaceChildren();field.refreshTransformationUI();field.move(field.x,field.y);field.paint();}
    tx.history=null;tx.field=null;
  };
  const sweep=()=>{
    const now=Date.now();for(const [field,tx] of [...pending])if(tx.deadline<=now){pending.delete(field);finalize(tx);}
  };
  const tick=()=>{
    clearTimeout(ticker);ticker=0;sweep();render();
    if(pending.size){const remaining=Math.min(...[...pending.values()].map(tx=>tx.deadline-Date.now()));ticker=setTimeout(tick,Math.max(1,Math.min(100,remaining)));}
  };
  const arm=tx=>{tx.deadline=Date.now()+5000;tx.sequence=++sequence;pending.set(tx.field,tx);tick();};
  const transaction=field=>{
    let tx=pending.get(field);
    if(!tx){tx={field,history:null,whole:false,origin:{x:drag?.field===field?drag.x:field.x,y:drag?.field===field?drag.y:field.y}};pending.set(field,tx);}
    return tx;
  };
  const removeHistory=field=>{
    const session=field.transformationHistory;if(!session||session.pendingDeletion)return false;
    const tx=transaction(field);tx.history=session;tx.collapsed=session.collapsed;session.pendingDeletion=true;
    field.refreshTransformationUI();field.move(field.x,field.y);field.paint();notice.textContent='История удалена. Undo доступно пять секунд.';arm(tx);return true;
  };
  const removeField=field=>{
    const tx=transaction(field);tx.whole=true;
    finishDrag();field.softDeleted=true;if(field.raf){cancelAnimationFrame(field.raf);field.raf=0;}
    if(active===field)active=null;field.root.classList.remove('active');
    field.root.remove();field.restrictionsPanel.remove();const at=fields.indexOf(field);if(at>=0)fields.splice(at,1);
    syncRestrictionsDock();hint.hidden=fields.some(f=>f.editor.view().text)||fields.length>1;
    notice.textContent='Каретка удалена. Undo доступно пять секунд.';arm(tx);return true;
  };
  const geometry=()=>{const r=rect(visual);return {x:(r.left+r.right)/2,y:(r.top+r.bottom)/2,radius:Math.min(r.width,r.height)/2};};
  const hitHistory=(panel,circle)=>{
    const r=rect(panel);if(!r.width||!r.height)return false;
    const x=clamp(circle.x,r.left,r.right),y=clamp(circle.y,r.top,r.bottom);
    return Math.hypot(x-circle.x,y-circle.y)<=circle.radius;
  };
  const track=pointer=>{
    const current=drag;if(!current||!current.moved||!current.deletionReady)return;
    sweep();render();
    const field=current.field,openHistory=!!field.transformationHistory&&!field.transformationHistory.pendingDeletion&&!field.historyPanel.hidden;
    const center=rect(target),x=(center.left+center.right)/2,y=(center.top+center.bottom)/2;
    let distance=Math.hypot(pointer.clientX-x,pointer.clientY-y);
    if(openHistory){const r=rect(field.historyPanel);if(r.width&&r.height)distance=Math.min(distance,Math.hypot(clamp(x,r.left,r.right)-x,clamp(y,r.top,r.bottom)-y));}
    proximity(distance);
    const circle=geometry(),slop=pointer.pointerType==='touch'?8:0;
    const inside=Math.hypot(pointer.clientX-circle.x,pointer.clientY-circle.y)<=circle.radius+slop;
    const overHistory=openHistory&&hitHistory(field.historyPanel,circle);target.classList.toggle('hot',inside||overHistory);
    // Hover only arms the drop; a single action is committed on pointerup.
    current.dropKind=openHistory&&(overHistory||inside)?'history':inside?'field':null;
    field.root.classList.toggle('drop-delete-field',current.dropKind==='field');
    field.historyPanel?.classList.toggle('drop-delete-history',current.dropKind==='history');
    label.textContent=current.dropKind==='history'?'Историю':current.dropKind==='field'?'Каретку':'Удалить';
    target.setAttribute('aria-label',current.dropKind?'Отпустите, чтобы удалить '+(current.dropKind==='history'?'историю':'каретку'):'Область удаления');
  };
  const begin=event=>{
    const current=drag;current.moved=false;current.deletionReady=false;current.dropKind=null;current.lastPointer={pointerId:event.pointerId,pointerType:event.pointerType,clientX:event.clientX,clientY:event.clientY};
    current.deleteDelay=0;render();
  };
  const move=event=>{
    const current=drag;if(!current||event.pointerId!==current.id)return;
    current.lastPointer={pointerId:event.pointerId,pointerType:event.pointerType,clientX:event.clientX,clientY:event.clientY};
    const dx=event.clientX-current.px,dy=event.clientY-current.py;
    if(!current.moved&&Math.hypot(dx,dy)>=4){current.moved=true;current.deleteDelay=setTimeout(()=>{if(drag!==current)return;current.deletionReady=true;render();track(current.lastPointer);},200);}
    current.field.move(current.x+dx,current.y+dy);current.field.paint();render();track(current.lastPointer);
  };
  const end=(event,cancelled=false)=>{
    const current=drag;if(!current||event.pointerId!==current.id)return;
    if(cancelled){finishDrag();return;}
    move(event);
    if(current.dropKind==='history'){
      removeHistory(current.field);
      current.field.move(current.x,current.y);
    }else if(current.dropKind==='field')removeField(current.field);
    finishDrag();
  };
  const restoreField=tx=>{
    const field=tx.field;field.softDeleted=false;
    const at=fields.findIndex(f=>f.id>field.id),index=at<0?fields.length:at;fields.splice(index,0,field);
    const next=fields[index+1];workspace.insertBefore(field.root,next?.root||null);restrictionSections.insertBefore(field.restrictionsPanel,next?.restrictionsPanel||null);
    field.move(tx.origin.x,tx.origin.y);syncRestrictionsDock();
  };
  const undoLatest=()=>{
    sweep();const tx=latest();if(!tx){tick();return false;}pending.delete(tx.field);finishDrag();
    const field=tx.field;if(tx.history){tx.history.pendingDeletion=false;tx.history.collapsed=tx.collapsed;}
    if(tx.whole)restoreField(tx);
    field.focus();field.refreshTransformationUI();field.paint();hint.hidden=fields.some(f=>f.editor.view().text)||fields.length>1;
    notice.textContent='Удаление отменено.';tx.history=null;tx.field=null;tick();return true;
  };
  undo.addEventListener('pointerdown',e=>e.preventDefault());undo.addEventListener('click',undoLatest);
  window.addEventListener('blur',finishDrag);document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick();});
  return {begin,move,end,undo:undoLatest,target,undoButton:undo,tray};
})();

function presentMatchin(field,v){
  const maps=new Map(v.map.map(t=>[t.id,t])),units=[];
  const root=v.complete?v.tree:field.editor.candidateBuilder.top.root;
  const represented=new Set([...characters(root)].map(t=>t.id)),extras=new Map();
  const ranges=new Map(),depths=new Map();
  const visit=(n,depth=0)=>{const ms=[...characters(n)].map(t=>maps.get(t.id)).filter(Boolean);ranges.set(n.id,ms.length?[ms[0].start,ms.at(-1).end]:null);depths.set(n.id,depth);for(const p of n.parts)if(isNode(p))visit(p,depth+1);};visit(root);
  for(const t of v.entries.filter(t=>!represented.has(t.id))){
    const m=maps.get(t.id),draft=v.drafts.find(d=>d.root===t.id);
    let owner=ranges.has(draft?.presentationOwner)?draft.presentationOwner:root.id,best=-1;
    if(owner===root.id)for(const [id,r] of ranges)if(r&&r[0]<=m.start&&r[1]>=m.end&&depths.get(id)>best){owner=id;best=depths.get(id);}
    const list=extras.get(owner)||[];list.push(t);extras.set(owner,list);
  }
  const mapped=parts=>parts.flatMap(p=>isNode(p)?[...characters(p)]:isToken(p)?[p]:[]).map(t=>maps.get(t.id)).filter(Boolean);
  const attach=(dom,parts,kind='glyph',details={})=>{
    const ms=mapped(parts);if(!ms.length)return dom;
    const key=kind+':'+ms.map(m=>m.id).join(',');
    dom.setAttribute('data-unit',key);if(ms.some(m=>m.draft))dom.classList.add('is-draft');
    units.push({key,dom,kind,start:ms[0].start,end:ms.at(-1).end,...details});return dom;
  };
  const glyph=(parts,tag='mo',text=null)=>{
    const visible=parts.filter(t=>maps.has(t.id));if(!visible.length)return null;
    const n=math(tag);n.textContent=text??visible.map(t=>(tag==='mn'?module_units.superscript[t.char]:null)??({'*':'·','-':'−','⁻':'−','⁺':'+'}[t.char]||t.char)).join('');
    if(tag==='mi')n.setAttribute('mathvariant','normal');
    if(tag==='mo'&&/^[()\[\]{}]$/.test(n.textContent))n.setAttribute('symmetric','false');
    if(visible.every(t=>['decimal','separator'].includes(t.role))){n.setAttribute('lspace','0.08em');n.setAttribute('rspace','0.08em');}
    return attach(n,visible);
  };
  const content=(parts,tag)=>{
    const clusters=[];for(const t of parts.filter(t=>maps.has(t.id))){if(/^\p{M}$/u.test(t.char)&&clusters.length)clusters.at(-1).push(t);else clusters.push([t]);}
    return math('mrow',...clusters.map(ts=>glyph(ts,tag)));
  };
  const extent=p=>isNode(p)?ranges.get(p.id):isToken(p)&&maps.has(p.id)?[maps.get(p.id).start,maps.get(p.id).end]:null;
  const hole=(p,owner,position)=>{
    const anchor=v.map.find(m=>p.id?.split(':').includes(m.id));position=anchor?.end??position??v.caret;
    const n=math('mtext');n.textContent='□';n.classList.add('math-hole');
    const key='hole:'+p.id;n.setAttribute('data-unit',key);units.push({key,dom:n,kind:'hole',start:position,end:position,owner});return n;
  };
  const row=(parts,owner)=>math('mrow',...parts.map((p,i)=>{
    if(isNode(p))return node(p);
    if(p?.hole){const after=parts.slice(i+1).map(extent).find(Boolean),before=parts.slice(0,i).reverse().map(extent).find(Boolean);return hole(p,owner,after?.[0]??before?.[1]);}
    if(['spacing','quantity_separator'].includes(p.role)){const gap=math('mspace');gap.setAttribute('width','0.22em');return attach(gap,[p]);}
    return glyph([p],p.role==='digits'?'mn':['name','unit_name'].includes(p.role)||p.role?.startsWith('index:')?'mi':'mo');
  }));
  const child=(p,owner,position)=>p?.hole?hole(p,owner,position):node(p);
  const syntax=(dom,parts,kind,details)=>attach(dom,parts,kind,details);
  function node(n){const dom=renderNode(n);if(dom)dom.setAttribute('data-block',n.id);return dom;}
  function renderNode(n){
    let parts=n.parts;
    if(extras.has(n.id)){
      parts=[...parts];for(const t of extras.get(n.id)){const at=parts.findIndex(p=>(extent(p)?.[0]??Infinity)>maps.get(t.id).start);parts.splice(at<0?parts.length:at,0,t);}
      return row(parts,n.id);
    }
    const children=parts.filter(p=>isNode(p)||p?.hole),tokens=role=>parts.filter(p=>isToken(p)&&p.role===role);
    switch(n.kind){
      case 'integer':return content(tokens('digits'),'mn');
      case 'dimension_unit':return content(tokens('unit_name'),'mi');
      case 'quantity':{
        const value=child(children[0],n.id),dimension=child(children[1],n.id),gap=math('mspace');gap.setAttribute('width','0.22em');
        syntax(gap,tokens('quantity_separator'),'glyph');
        const scalar=children[0];
        if(scalar?.kind==='binod'&&scalar.meta.operatorKey!=='^'&&n.meta.expanded){const l=math('mo'),r=math('mo');l.textContent='(';r.textContent=')';return math('mrow',l,value,r,gap,dimension);}
        return math('mrow',value,gap,dimension);
      }
      case 'variable_base':case 'function_name':return content(tokens('name'),'mi');
      case 'periodic':{
        const body=content(tokens('digits'),'mn'),bar=math('mo');bar.textContent='¯';bar.setAttribute('stretchy','true');
        const out=math('mover',body,bar);out.setAttribute('accent','true');
        syntax(out,tokens('open'),'prefix',{body});syntax(out,tokens('close'),'close',{body,outer:out});return out;
      }
      case 'variable':{
        if(children.length!==2)return row(parts,n.id);
        const base=child(children[0],n.id),index=child(children[1],n.id),out=math('msub',base,index);
        syntax(out,children[1].parts.filter(p=>isToken(p)&&p.role==='base_separator'),'join',{before:base,after:index});return out;
      }
      case 'index_list':{
        const visible=parts.filter(p=>!isToken(p)||p.role!=='base_separator');
        const out=row(visible,n.id);
        if(!visible.length)out.append(hole({id:'index:'+n.id},n.id,tokens('base_separator').map(t=>maps.get(t.id)?.end).at(-1)));
        else if(isToken(visible.at(-1))&&visible.at(-1).role==='separator')out.append(hole({id:'index:'+visible.at(-1).id},n.id,maps.get(visible.at(-1).id)?.end));
        return out;
      }
      case 'binod':{
        const op=n.meta.operatorKey,operator=tokens('operator');
        if(children.length===2&&(op==='/'||op==='^')){
          let left=child(children[0],n.id,extent(children[0])?.[0]);const right=child(children[1],n.id,maps.get(operator[0]?.id)?.end);
          if(op==='^'&&(n.meta.derived||children[0]?.meta.derived)&&['binod','unod','quantity'].includes(children[0]?.kind)){const l=math('mo'),r=math('mo');l.textContent='(';r.textContent=')';left=math('mrow',l,left,r);}
          const out=math(op==='/'?'mfrac':'msup',left,right);
          return syntax(out,operator,op==='/'?'fraction':'join',{before:left,after:right});
        }
        if(n.meta.implicit&&children.length===2)return math('mrow',child(children[0],n.id),child(children[1],n.id));
        if(n.meta.derived&&children.length===2){const values=children.map(c=>{const dom=child(c,n.id);if(c.kind==='binod'&&(c.meta.priority||0)<(n.meta.priority||0)){const l=math('mo'),r=math('mo');l.textContent='(';r.textContent=')';return math('mrow',l,dom,r);}return dom;});return math('mrow',values[0],glyph(operator),values[1]);}
        return row(parts,n.id);
      }
      case 'relation':return math('mrow',child(children[0],n.id),glyph(tokens('comparison'),'mo',n.meta.comparison),child(children[1],n.id));
      case 'unod':{
        if(n.meta.position==='prefix'&&tokens('operator')[0]?.char==='√'){
          const body=child(children[0],n.id,maps.get(tokens('operator')[0].id)?.end),out=math('msqrt',body);return syntax(out,tokens('operator'),'prefix',{body});
        }
        return row(parts,n.id);
      }
      case 'function':{
        const name=children.find(p=>p.kind==='function_name'),list=children.find(p=>p.kind==='argument_list');
        const label=name?.parts.filter(isToken).map(t=>t.char).join(''),args=list?.parts.filter(p=>isNode(p)||p?.hole)||[];
        const open=list?.parts.filter(p=>isToken(p)&&p.role==='open')||[],close=list?.parts.filter(p=>isToken(p)&&p.role==='close')||[],sep=list?.parts.filter(p=>isToken(p)&&p.role==='separator')||[];
        if((label==='sqrt'&&args.length===1)||(label==='root'&&args.length===2)){
          const body=child(args[0],list.id,maps.get(open[0]?.id)?.end),degree=label==='root'?child(args[1]||{hole:true,id:'degree:'+n.id},list.id,maps.get(sep[0]?.id)?.end??extent(args[0])?.[1]):null;
          const out=math(degree?'mroot':'msqrt',body,...(degree?[degree]:[]));
          syntax(out,[...name.parts,...open],'prefix',{body});syntax(out,close,'close',{body,outer:out});if(degree)syntax(degree,sep,'join',{before:body,after:degree});return out;
        }
        if(label==='log'&&args.length===2){
          const base=child(args[1],list.id,maps.get(sep[0]?.id)?.end),body=child(args[0],list.id,maps.get(open[0]?.id)?.end);
          const out=math('mrow',math('msub',child(name,n.id),base),...open.map(t=>glyph([t])),body,...close.map(t=>glyph([t])));
          syntax(base,sep,'join',{before:body,after:base});return out;
        }
        return row(parts,n.id);
      }
      default:return row(parts,n.id);
    }
  }
  const result=math('math');result.setAttribute('display','inline');result.setAttribute('displaystyle','true');result.setAttribute('aria-hidden','true');
  if(!v.text&&!field.showEmptyTree){const placeholder=math('mtext');placeholder.textContent='Введите выражение';placeholder.classList.add('placeholder');result.append(placeholder);}
  else result.append(node(root));
  return {dom:result,units};
}
function presentDotchin(field,v){
  const states=new Map(v.states.symbols.map(s=>[s.id,s.state]));
  const memberships=new Map();
  function groups(n,path){if(!isNode(n))return;const scope=n.meta.grouped?[...path,n.id]:path;for(const p of n.parts){if(isNode(p))groups(p,n.kind==="binod"&&["/","÷","^"].includes(n.meta.operator)?[...scope,p.id]:scope);else if(p.char)memberships.set(p.id,scope.join("/"));}}
  groups(v.tree,[]);
  const maps=new Map(v.map.map(t=>[t.id,t])),units=[],zones=[];
  const root=v.tree;
  const represented=new Set([...characters(root)].map(t=>t.id)),extras=new Map();
  const ranges=new Map(),depths=new Map();
  const visit=(n,depth=0)=>{const ms=[...characters(n)].map(t=>maps.get(t.id)).filter(Boolean);ranges.set(n.id,ms.length?[ms[0].start,ms.at(-1).end]:null);depths.set(n.id,depth);for(const p of n.parts)if(isNode(p))visit(p,depth+1);};visit(root);
  for(const t of v.entries.filter(t=>!represented.has(t.id))){
    const m=maps.get(t.id),draft=v.drafts.find(d=>d.root===t.id);
    let owner=ranges.has(draft?.presentationOwner)?draft.presentationOwner:root.id,best=-1;
    if(owner===root.id)for(const [id,r] of ranges)if(r&&r[0]<=m.start&&r[1]>=m.end&&depths.get(id)>best){owner=id;best=depths.get(id);}
    const list=extras.get(owner)||[];list.push(t);extras.set(owner,list);
  }
  const mapped=parts=>parts.flatMap(p=>isNode(p)?[...characters(p)]:isToken(p)?[p]:[]).map(t=>maps.get(t.id)).filter(Boolean);
  const attach=(dom,parts,kind='glyph',details={})=>{
    const ms=mapped(parts);if(!ms.length)return dom;
    const key=kind+':'+ms.map(m=>m.id).join(',');
    dom.setAttribute('data-unit',key);
    if((kind==='glyph'&&dom.localName!=='mspace')||kind==='fraction'){
      dom.setAttribute('data-motion-id',ms.map(m=>m.id).join(','));
      const auto=ms.some(m=>m.origin==='AUTO'),waiting=ms.some(m=>states.get(m.id)==='draft');
      if(auto)dom.setAttribute('data-auto','');
      dom.setAttribute('data-state',waiting?'waiting':auto?'prepared':'complete');
      dom.setAttribute('data-membership',memberships.get(ms[0].id)||'');
    }
if(ms.some(m=>m.draft))dom.classList.add('is-draft');
    units.push({key,dom,kind,start:ms[0].start,end:ms.at(-1).end,...details});return dom;
  };
  const glyph=(parts,tag='mo',text=null)=>{
    const visible=parts.filter(t=>maps.has(t.id));if(!visible.length)return null;
    const n=math(tag);n.textContent=text??visible.map(t=>(tag==='mn'?({'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9'})[t.char]:null)??({'*':'·','-':'−','⁻':'−','⁺':'+'}[t.char]||t.char)).join('');
    if(tag==='mi')n.setAttribute('mathvariant','normal');
    if(tag==='mo'&&/^[()\[\]{}]$/.test(n.textContent)){
      n.setAttribute('symmetric','false');
      n.classList.add('fence-glyph');
      n.setAttribute('lspace','0em');n.setAttribute('rspace','0em');
    }
    if(visible.every(t=>['decimal','separator'].includes(t.role))){n.setAttribute('lspace','0.08em');n.setAttribute('rspace','0.08em');}
    return attach(n,visible);
  };
  const content=(parts,tag)=>{
    const clusters=[];for(const t of parts.filter(t=>maps.has(t.id))){if(/^\p{M}$/u.test(t.char)&&clusters.length)clusters.at(-1).push(t);else clusters.push([t]);}
    return math('mrow',...clusters.map(ts=>glyph(ts,tag)));
  };
  const extent=p=>isNode(p)?ranges.get(p.id):isToken(p)&&maps.has(p.id)?[maps.get(p.id).start,maps.get(p.id).end]:null;
  const hole=(p,owner,position)=>{
    const anchor=v.map.find(m=>p.id?.split(':').includes(m.id));position=anchor?.end??position??v.caret;
    const n=math('mtext');n.textContent='□';n.classList.add('math-hole');
    const key='hole:'+p.id;n.setAttribute('data-unit',key);units.push({key,dom:n,kind:'hole',start:position,end:position,owner});return n;
  };
  const row=(parts,owner)=>math('mrow',...parts.map((p,i)=>{
    if(isNode(p))return node(p);
    if(p?.hole){const after=parts.slice(i+1).map(extent).find(Boolean),before=parts.slice(0,i).reverse().map(extent).find(Boolean);return hole(p,owner,after?.[0]??before?.[1]);}
    if(['spacing','quantity_separator'].includes(p.role)){const gap=math('mspace');gap.setAttribute('width','0.22em');return attach(gap,[p]);}
    return glyph([p],p.role==='digits'?'mn':['name','unit_name'].includes(p.role)||p.role?.startsWith('index:')?'mi':'mo');
  }));
  const child=(p,owner,position)=>p?.hole?hole(p,owner,position):node(p);
  const syntax=(dom,parts,kind,details)=>attach(dom,parts,kind,details);
  const logarithm = (name,list,exponent=null) => {
    const [basePart,argPart]=argumentSlots(list);
    const open=list.parts.find(t=>t.role==='open'), close=list.parts.find(t=>t.role==='close');
    const separator=list.parts.find(t=>t.role==='separator');
    const base=child(basePart,list.id,maps.get(open?.id)?.end);
    const head=math(exponent?'msubsup':'msub',name,base,exponent);
    head.setAttribute('class','log-head');
    const body=argPart?child(argPart,list.id,maps.get(separator?.id)?.end):null;
    if(open)syntax(base,[open],'prefix',{body:base});
    if(separator && !isNode(argPart) && v.spatial?.role==='base' && v.caret===maps.get(separator.id)?.start){
      const edge=syntax(math('mspace'),[separator],'prefix',{body:base});
      return math('mrow',head,edge);
    }
    const opening=separator?glyph([separator],'mo','('):null;
    if(opening){
      opening.setAttribute('fence','true');
      opening.removeAttribute('data-motion-id');
    }
    const result=math('mrow',head,opening,body,close&&separator?glyph([close]):null);
    return result;
  };

  function node(n){const dom=renderNode(n);if(dom)dom.setAttribute('data-block',n.id);return dom;}
  function renderNode(n){
    let parts=n.parts;
    if(extras.has(n.id)){
      parts=[...parts];for(const t of extras.get(n.id)){const at=parts.findIndex(p=>(extent(p)?.[0]??Infinity)>maps.get(t.id).start);parts.splice(at<0?parts.length:at,0,t);}
      return row(parts,n.id);
    }
    const children=parts.filter(p=>isNode(p)||p?.hole),tokens=role=>parts.filter(p=>isToken(p)&&p.role===role);
    switch(n.kind){
      case 'integer':return content(tokens('digits'),'mn');
      case 'dimension_unit':return content(tokens('unit_name'),'mi');
      case 'quantity':{
        const value=child(children[0],n.id),dimension=child(children[1],n.id),gap=math('mspace');gap.setAttribute('width','0.22em');
        syntax(gap,tokens('quantity_separator'),'glyph');
        const scalar=children[0];
        if(scalar?.kind==='binod'&&scalar.meta.operatorKey!=='^'&&n.meta.expanded){const l=math('mo'),r=math('mo');l.textContent='(';r.textContent=')';return math('mrow',l,value,r,gap,dimension);}
        return math('mrow',value,gap,dimension);
      }
      case 'variable_base':case 'function_name':return content(tokens('name'),'mi');
      case 'periodic':{
        const body=content(tokens('digits'),'mn'),bar=math('mo');bar.textContent='¯';bar.setAttribute('stretchy','true');
        const out=math('mover',body,bar);out.setAttribute('accent','true');
        syntax(out,tokens('open'),'prefix',{body});syntax(out,tokens('close'),'close',{body,outer:out});return out;
      }
      case 'variable':{
        if(children.length!==2)return row(parts,n.id);
        const base=child(children[0],n.id),index=child(children[1],n.id),out=math('msub',base,index);
        syntax(out,children[1].parts.filter(p=>isToken(p)&&p.role==='base_separator'),'join',{before:base,after:index});return out;
      }
      case 'index_list':{
        const visible=parts.filter(p=>!isToken(p)||p.role!=='base_separator');
        const out=row(visible,n.id);
        if(!visible.length)out.append(hole({id:'index:'+n.id},n.id,tokens('base_separator').map(t=>maps.get(t.id)?.end).at(-1)));
        else if(isToken(visible.at(-1))&&visible.at(-1).role==='separator')out.append(hole({id:'index:'+visible.at(-1).id},n.id,maps.get(visible.at(-1).id)?.end));
        return out;
      }
      case 'binod':{
        const op=n.meta.operator,operator=tokens('operator');
        if(op==='^' && children.length===3 && children[2].kind==='argument_list' &&
            children[2].meta.function==='log'){
          const name=child(children[0],n.id), exponent=child(children[1],n.id);
          const out=logarithm(name,children[2],exponent);
          return syntax(out,operator,'join',{before:name,after:exponent});
        }
        if(children.length===2&&(['/','÷'].includes(op)||op==='^')){
          let left=child(children[0],n.id,extent(children[0])?.[0]);const right=child(children[1],n.id,maps.get(operator[0]?.id)?.end);
          if(op==='^'&&(n.meta.derived||children[0]?.meta.derived)&&['binod','unod','quantity'].includes(children[0]?.kind)){const l=math('mo'),r=math('mo');l.textContent='(';r.textContent=')';left=math('mrow',l,left,r);}
          const slots=op==='^'?[[children[1],right]]:[[children[0],left],[children[1],right]];
          for(const [group,slot] of slots){
            if(!group?.meta?.grouped||!group.meta.closed)continue;
            for(const t of group.parts.filter(t=>t.role==='open'||t.role==='close')){
              const u=units.find(u=>u.key==='glyph:'+t.id);
              if(u){u.dom.classList.add('zone-fence');u.zoneSlot=slot;u.zoneEdge=t.role;}
            }
          }
          const wrapped=children[0], call=wrapped.kind==='function'?wrapped:
            wrapped.meta.grouped && wrapped.parts.filter(isNode).length===1?wrapped.parts.find(isNode):null;
          const addZones = (outer,main=left) => {
            const outerRange=v.ranges.get(n.id);
            for(const [group,slot] of slots){
              const slotRange=v.ranges.get(group.id);
              if(!slotRange?.ids.length || !outerRange?.ids.length)continue;
              const close=group.meta.grouped&&group.parts.findLast(t=>t.role==='close');
              zones.push({slot,outer,main,end:maps.get(close?.id)?.start??slotRange.end,
                outerEnd:outerRange.end,role:op==='^'?'exponent':slot===left?'numerator':'denominator',
                fraction:op!=='^'});
            }
          };
          if(op==='^' && call?.kind==='function' && call.meta.registration==='registered'){
            const name=left.querySelector('[data-block="'+call.parts[0].id+'"]');
            if(name){
              if(name.parentElement.classList.contains('log-head')){
                const script=name.parentElement;
                const combined=math('msubsup');combined.classList.add('log-head');
                script.replaceWith(combined);
                combined.append(...script.children,right);
              }else{
                const power=math('msup');name.replaceWith(power);power.append(name,right);
              }
              for(const t of wrapped.kind==='function'?[]:wrapped.parts.filter(isToken)){
                const u=units.find(u=>u.key==='glyph:'+t.id);
                if(u){u.dom.classList.add('zone-fence');u.zoneSlot=left;u.zoneEdge=t.role;}
              }
              addZones(left,name);
              return syntax(left,operator,'join',{before:name,after:right});
            }
          }
          const out=math(['/','÷'].includes(op)?'mfrac':'msup',left,right);
          addZones(out);
          for(const u of units)if(slots.some(([,slot])=>slot===u.zoneSlot))u.zoneOuter=out;
          return syntax(out,operator,['/','÷'].includes(op)?'fraction':'join',{before:left,after:right});
        }
        if(n.meta.implicit&&children.length===2&&!operator.length)return math('mrow',child(children[0],n.id),child(children[1],n.id));
        if(n.meta.derived&&children.length===2&&operator.length){const values=children.map(c=>{const dom=child(c,n.id);if(c.kind==='binod'&&(c.meta.priority||0)<(n.meta.priority||0)){const l=math('mo'),r=math('mo');l.textContent='(';r.textContent=')';return math('mrow',l,dom,r);}return dom;});return math('mrow',values[0],glyph(operator),values[1]);}
        return row(parts,n.id);
      }
      case 'relation':return math('mrow',child(children[0],n.id),glyph(tokens('comparison'),'mo',n.meta.comparison),child(children[1],n.id));
      case 'domain':{
        const out=n.meta.mode==='named'?glyph(tokens('name'),'mi',n.meta.set):row(parts,n.id);
        out.setAttribute('data-domain-mode',n.meta.mode);
        return out;
      }
      case 'unod':{
        if(n.meta.position==='prefix'&&tokens('operator')[0]?.char==='√'){
          const body=child(children[0],n.id,maps.get(tokens('operator')[0].id)?.end),out=math('msqrt',body);return syntax(out,tokens('operator'),'prefix',{body});
        }
        return row(parts,n.id);
      }
      case 'function':{
        const name=children.find(p=>p.kind==='function_name'),list=children.find(p=>p.kind==='argument_list');
        const label=name?.parts.filter(isToken).map(t=>t.char).join(''),args=list?.parts.filter(p=>isNode(p)||p?.hole)||[];
        const open=list?.parts.filter(p=>isToken(p)&&p.role==='open')||[],close=list?.parts.filter(p=>isToken(p)&&p.role==='close')||[],sep=list?.parts.filter(p=>isToken(p)&&p.role==='separator')||[];
        if((label==='sqrt'&&args.length===1)||(label==='root'&&args.length===2)){
          const body=child(args[0],list.id,maps.get(open[0]?.id)?.end),degree=label==='root'?child(args[1]||{hole:true,id:'degree:'+n.id},list.id,maps.get(sep[0]?.id)?.end??extent(args[0])?.[1]):null;
          const out=math(degree?'mroot':'msqrt',body,...(degree?[degree]:[]));
          syntax(out,[...name.parts,...open],'prefix',{body});syntax(out,close,'close',{body,outer:out});if(degree)syntax(degree,sep,'join',{before:body,after:degree});return out;
        }
        if(label==='log'&&list&&args.length)
          return logarithm(child(name,n.id),list);
        return row(parts,n.id);
      }
      default:return row(parts,n.id);
    }
  }
  const result=math('math');result.setAttribute('display','inline');result.setAttribute('displaystyle','true');result.setAttribute('aria-hidden','true');
  if(!v.text&&!field.showEmptyTree){const placeholder=math('mtext');placeholder.textContent='Введите выражение';placeholder.classList.add('placeholder');result.append(placeholder);}
  else result.append(node(root));
  return {dom:result,units,zones};
}
function presentation(field,v) {
  return v.states?presentDotchin(field,v):presentMatchin(field,v);
}

// Степень корня поднимается ровно настолько, чтобы её нижний край (у дроби — вместе со знаменателем)
// не задевал «хвост» знака корня. Родная раскладка поднимает по базовой линии индекса, и у высокого индекса
// знаменатель оказывается на самом знаке. Внутренние корни обрабатываются раньше внешних.
function refreshMeasurementProjection(field,v){
  // v48.4: контейнер численного представления в СИ в нижней панели исключён.
  if(field.measurementProjection){field.measurementProjection.remove();field.measurementProjection=null;}
  return;
  if(!field.measurementProjection){const p=el('div','measurement-projection');p.setAttribute('aria-label','Численное представление в СИ');p.hidden=true;field.restrictionsPanel?.append(p);field.measurementProjection=p;}
  const surface=field.measurementProjection,rows=field.physicsResult?.occurrences||field.physicsSession?.inspect(v.expressionTree,field.editor.registry.measurements)||[];
  if(!v.complete||rows.some(row=>row.kind==='existing-unit'&&row.ordinary)){
    surface.hidden=true;surface.replaceChildren();return;
  }
  const hasQuantity=[...module_0.walk(v.tree)].some(n=>n.kind==='quantity'),hasConstant=rows.some(r=>r.selection?.coefficient_value&&!r.ordinary);
  if(!hasQuantity&&!hasConstant){surface.hidden=true;surface.replaceChildren();return;}
  try{
    const result=module_registry_expansion.expand(v.tree,{representation:'blocks',measurements:field.editor.registry.measurements,physicsSession:field.physicsSession,rows,exactOnly:false}),tree=result.tree,entries=[...characters(tree)];let at=0;
    const map=entries.map(t=>{const start=at;at+=t.char.length;return {...t,start,end:at};});
    const projected=presentation(field,{...v,tree,entries,map,text:module_0.nodeText(tree),drafts:[],complete:true});
    const formula=el('div','numeric-projection-formula');if(!result.exact)formula.append(el('span','measurement-projection-label','≈ '));formula.append(projected.dom);
    surface.replaceChildren(formula);
    const values=result.expansions.filter(r=>['usage','constant'].includes(r.kind));
    if(values.length){
      const note=el('div','constant-provenance');note.textContent=[...new Set(values.map(r=>r.source?.edition).filter(Boolean))].join('; ');
      const uncertain=values.filter(r=>!r.exact);if(uncertain.length)note.textContent+='; приближённые значения, стандартная неопределённость: '+uncertain.map(r=>r.standard_uncertainty?r.standard_uncertainty.mantissa+'·10^'+r.standard_uncertainty.exponent:r.id).join('; ');
      surface.append(note);
    }
    surface.hidden=false;delete surface.dataset.error;
  }catch(error){surface.hidden=false;surface.dataset.error='true';surface.replaceChildren(el('span','constant-provenance','Раскрытие недоступно: '+error.message));}
}

// One semantic panel on the existing field; settings live in the bottom dock.
// Context is an action on one field; explicit symbol choices take precedence.
const inputContext=(()=>{
  const store=module_fis_data.store,status=el('span','input-context-status');
  status.setAttribute('role','status');restrictionsDock.append(status);
  const refresh=()=>{
    status.textContent=store.status==='loading'?'Загрузка справочников…':store.status==='stale'?'Каталоги GitHub недоступны. Используется загруженная версия.':store.status==='error'?'Справочники недоступны':'';
    status.hidden=!status.textContent;status.title=store.error||'';syncRestrictionsDock();
  };
  const apply=(session,domain='')=>session.setContext({domains:module_fis_data.contextDomains(domain)});
  // After a domain change, history must re-anchor initialPhysics to the same first
  // expression under the new context; otherwise dimensionalClasses compares the live
  // interpretation with a stale frozen one even when the math text is unchanged.
  const realignHistory=(field)=>{
    const session=field.transformationHistory;
    if(!session||session.pendingDeletion||!session.entries?.length)return;
    const first=session.entries[0]?.snapshot?.expressionTree;
    if(!first)return;
    const registry=field.editor.registry;
    const initialPhysics=module_fis_history.capture(first,{session:field.physicsSession,registry});
    const semantic=module_fis_history.project(first,initialPhysics.rows);
    const initialSemanticDomain=structuredClone(equivalence.physicalRestrictions(semantic.tree,registry,{quantityRows:initialPhysics.rows}));
    session.initialPhysics=initialPhysics;
    session.initialSemanticDomain=initialSemanticDomain;
    session.recordRevision=(session.recordRevision||0)+1;
  };
  const setDomain=(field,value,{reset=false}={})=>{
    field.physicsSession.resetSelections({includeExplicit:reset});apply(field.physicsSession,value||'');
    realignHistory(field);
    field.refreshPhysicsUI?.();refreshMeasurementProjection(field,field.editor.view());field.processTransformation?.({type:'CHECK_HISTORY'});field.refreshTransformationUI?.();field.schedule();syncRestrictionsDock();
  };
  const install=(field,title)=>{
    const panel=el('div','context-popover'),caption=el('div','context-label','Раздел предмета'),list=el('div','context-options');
    panel.hidden=true;panel.id='context-'+field.id;panel.setAttribute('role','group');panel.setAttribute('aria-label','Раздел предмета для '+field.id);list.setAttribute('role','menu');title.setAttribute('aria-controls',panel.id);title.setAttribute('aria-expanded','false');title.setAttribute('aria-haspopup','menu');
    const autoLabel=el('label','auto-odz-control'),autoCheck=el('input'),autoText=el('span',null,'АвтоОДЗ · принимать новые конструктивные ограничения');
    autoCheck.type='checkbox';autoCheck.checked=field.autoODZ!==false;
    autoCheck.setAttribute('aria-label','АвтоОДЗ для каретки '+field.id);
    autoLabel.append(autoCheck,autoText);
    const legacy=el('button','context-legacy-field','Новое поле с вводом Matchin v48.4');
    legacy.type='button';
    legacy.addEventListener('click',()=>{hide();createField(field.x+28,field.y+70,false,{legacy:true}).focus();});
    panel.append(caption,list,autoLabel,legacy);field.restrictionsPanel.append(panel);
    field.autoODZControl=autoCheck;
    autoCheck.addEventListener('change',()=>{
      field.autoODZ=autoCheck.checked;
      // A switch changes future proof policy, not past accepted snapshots.
      field.processTransformation?.({type:'CHECK_HISTORY'});
      field.refreshComponentRestrictions?.(field.editor.view());
      field.refreshTransformationUI?.();field.schedule();syncRestrictionsDock();
    });
    // Наведение открывает меню без захвата фокуса; нажатие закрепляет его.
    let pinned=false,hoverTitle=false,openTimer=0,closeTimer=0;
    const syncLinked=()=>field.root.classList.toggle('linked',hoverTitle||!panel.hidden);
    const place=()=>{
      const dock=restrictionsDock.getBoundingClientRect(),t=title.getBoundingClientRect(),w=panel.offsetWidth||340;
      panel.style.left=Math.max(12,Math.min(t.left-dock.left,dock.width-w-12))+'px';
    };
    const hide=()=>{clearTimeout(openTimer);clearTimeout(closeTimer);pinned=false;panel.hidden=true;title.setAttribute('aria-expanded','false');syncLinked();syncRestrictionsDock();};
    // Only pure algebra and the ~10 root physics sections from domains.json.
    // Nested and mathematics paths stay out of the UI; the root filter already
    // drives symbol→quantity ranking.
    const fill=()=>{
      autoCheck.checked=field.autoODZ!==false;
      list.replaceChildren();
      const records=store.catalogue?.domainRecords||[];
      const roots=records.filter(d=>!d.path.includes('mathematics')&&(d.parent==null||d.id==='general'));
      const current=field.physicsSession?.context?.domains?.[0]||'',active=roots.some(r=>r.id===current)?current:'';
      const add=(label,value)=>{
        const option=el('button','context-option',label);option.type='button';option.dataset.domain=value;option.setAttribute('role','menuitemradio');option.setAttribute('aria-checked',String(value===active));
        option.addEventListener('click',()=>{setDomain(field,value);hide();title.focus({preventScroll:true});});list.append(option);
      };
      add('Чистая алгебра','');
      for(const row of roots)add(row.name?.[1]||row.name?.[0]||row.id,row.id);
    };
    const open=({pin=false}={})=>{
      clearTimeout(closeTimer);
      if(panel.hidden){for(const f of fields)if(f!==field)f.closeContext?.();fill();panel.hidden=false;title.setAttribute('aria-expanded','true');place();}
      if(pin){pinned=true;activate(field);}
      syncLinked();syncRestrictionsDock();
    };
    const scheduleClose=()=>{clearTimeout(openTimer);if(pinned)return;clearTimeout(closeTimer);closeTimer=setTimeout(()=>{if(!pinned&&!hoverTitle)hide();},260);};
    title.addEventListener('click',()=>{
      if(!panel.hidden&&pinned){hide();return;}
      open({pin:true});(list.querySelector('[aria-checked=true]')||list.firstElementChild)?.focus({preventScroll:true});
    });
    title.addEventListener('pointerenter',e=>{
      hoverTitle=true;syncLinked();clearTimeout(closeTimer);
      if(e.pointerType==='mouse'&&panel.hidden){clearTimeout(openTimer);openTimer=setTimeout(()=>{if(hoverTitle)open();},160);}
    });
    title.addEventListener('pointerleave',()=>{hoverTitle=false;clearTimeout(openTimer);syncLinked();scheduleClose();});
    title.addEventListener('focus',()=>{hoverTitle=true;syncLinked();});title.addEventListener('blur',()=>{hoverTitle=false;syncLinked();});
    panel.addEventListener('pointerenter',()=>clearTimeout(closeTimer));panel.addEventListener('pointerleave',scheduleClose);
    panel.addEventListener('pointerdown',e=>e.stopPropagation());
    panel.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(e.key==='Escape'){hide();title.focus({preventScroll:true});return;}
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        const items=[...list.querySelectorAll('.context-option')],at=items.indexOf(document.activeElement);if(!items.length)return;e.preventDefault();
        items[(at+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus({preventScroll:true});
      }
    });
    field.closeContext=hide;
  };
  // Capture: секции гасят pointerdown, и обычный обработчик документа клик внутри другой секции не видел.
  document.addEventListener('pointerdown',event=>{for(const field of fields)if(!field.restrictionsPanel?.contains(event.target))field.closeContext?.();},true);
  store.subscribe(refresh);refresh();return {apply,setDomain,install};
})();
const domainDisplay=(()=>{
  const toggle=el('button','domain-toggle');
  toggle.type='button';toggle.setAttribute('aria-label','Показать компоненты списком');toggle.title='Показать компоненты списком';toggle.setAttribute('aria-pressed','false');toggle.setAttribute('aria-controls','component-sections');
  restrictionSections.id='component-sections';restrictionsDock.dataset.domainView='row';
  toggle.innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h2m3 0h9M3 10h2m3 0h9M3 15h2m3 0h9" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
  restrictionsDock.append(toggle);
  const symbol=component=>component.symbol||component.label.split(' (')[0];
  const find=(components,item)=>components?.find(c=>c.label===item.dataset.componentLabel)||components?.find(c=>symbol(c)===item.dataset.physicsSymbol);
  const bound=value=>value===null?null:value.d==='1'?value.n:value.n+'/'+value.d;
  const siUnit=component=>{
    const record=component.quantityConstraints?.find(c=>c.coefficient_value&&Array.isArray(c.dimension));if(!record)return '';
    const numerator=[],denominator=[],catalogue=module_fis_data.store.catalogue;
    for(let i=0;i<record.dimension.length;i++){
      const power=module_fis_data.arithmetic.rat(record.dimension[i]);if(!power.n)continue;
      const unit=catalogue?.units.find(u=>u.factor===1&&!u.offset&&u.dimension_vector.every((v,j)=>String(v)===String(i===j?1:0)));
      if(!unit)return ' СИ';
      const numeratorPower=power.n<0n?-power.n:power.n,exponent=numeratorPower===power.d?'':'^'+String(numeratorPower)+(power.d===1n?'':'/'+String(power.d));
      (power.n<0n?denominator:numerator).push(unit.symbols[0]+exponent);
    }
    return numerator.length||denominator.length?' '+(numerator.join('·')||'1')+(denominator.length?'/'+(denominator.length>1?'('+denominator.join('·')+')':denominator[0]):''):'';
  };
  const intervalText=component=>{
    if(component.domain==='∅'||!component.intervals?.length)return '∅';
    const text=component.intervals.map(part=>part.lo&&part.hi&&part.lc&&part.hc&&bound(part.lo)===bound(part.hi)?'{'+bound(part.lo)+'}':(part.lc&&part.lo?'[':'(')+(bound(part.lo)??'−∞')+'; '+(bound(part.hi)??'+∞')+(part.hc&&part.hi?']':')')).join(' ∪ ');
    return text;
  };
  const notation=component=>component?symbol(component)+' ∈ '+intervalText(component):'…';
  const refresh=()=>{
    const list=restrictionsDock.dataset.domainView==='list';
    for(const field of fields){
      if(field.removed||field.softDeleted)continue;
      const current=field.componentRestrictions,initial=field.initialComponentRestrictions;
      for(const item of field.physicsRows?.children||[]){
        if(!item.domainView){const box=el('div','component-domain'),now=el('div','domain-current'),before=el('del','domain-initial');box.append(now,before);item.append(box);item.domainView={box,now,before};}
        const component=find(current?.components,item),original=find(initial?.components,item),view=item.domainView;
        view.box.hidden=!list;item.children[0].hidden=list;item.children[1].hidden=list;
        const text=notation(component);if(view.now.textContent!==text)view.now.textContent=text;
        view.now.title='Текущая ОДЗ '+item.dataset.physicsSymbol+(current?.pending?' · ввод не завершён':'');view.now.setAttribute('aria-label',view.now.title+': '+text);
        const valueRecord=component?.quantityConstraints?.find(c=>c.coefficient_value);
        if(valueRecord)view.now.title+=(siUnit(component)?' · единица:'+siUnit(component):'')+' · '+(valueRecord.coefficient_value.exact?'точное значение СИ':'интервал по зарегистрированной стандартной неопределённости u')+' · '+(valueRecord.coefficient_value.source?.edition||'');
        const old=original?notation(original):'';
        view.before.hidden=!original||old===text;
        if(original){if(view.before.textContent!==old)view.before.textContent=old;view.before.title='Исходная ОДЗ первой записи';view.before.setAttribute('aria-label','Исходная ОДЗ '+item.dataset.physicsSymbol+': '+old);}
      }
      field.restrictionsPanel?.classList.toggle('impossible',!!current?.impossible);
    }
  };
  toggle.addEventListener('pointerdown',e=>e.preventDefault());toggle.addEventListener('click',()=>{
    const list=restrictionsDock.dataset.domainView!=='list';restrictionsDock.dataset.domainView=list?'list':'row';toggle.setAttribute('aria-pressed',String(list));
    const label=list?'Показать компоненты в строку':'Показать компоненты списком';toggle.setAttribute('aria-label',label);toggle.title=label;refresh();syncRestrictionsDock();
  });
  restrictionsDock.refreshDomains=refresh;return {refresh,toggle};
})();
function installPhysics(field){
  const session=field.editor.registry.semanticProviders?.fis_data?.createSession()||module_fis_data.createSession();inputContext.apply(session);
  const panel=el('div','physics-panel'),rows=el('div','physics-rows');panel.setAttribute('aria-label','Обозначения '+field.id);panel.append(rows);field.physicsSession=session;field.physicsPanel=panel;field.physicsRows=rows;
  const name=record=>Array.isArray(record.name)?record.name[1]||record.name[0]:record.name||'';
  const read=v=>{
    const history=field.transformationHistory,reference=history?.entries[0].snapshot.expressionTree||v.expressionTree,options={registry:field.editor.registry,physicsSession:session,session,initialPhysics:history?.initialPhysics,previousPhysics:transformationRecords.latest(history)?.proof.semanticSnapshot,reference,complete:v.complete};
    const choices=module_fis_history.resolve(v.expressionTree,options),result=module_fis_history.compare(reference,v.expressionTree,{...options,resolvedCandidateRows:choices.rows});
    return {...result,quantityChoices:{decisions:choices.decisions,assumptions:choices.assumptions,status:choices.status}};
  };
  let stamp=null;
  const choose=(nodeId,key)=>{
    field.act({type:'FOCUS',position:field.head,exit:true});
    const v=field.editor.view(),row=session.inspect(v.expressionTree,field.editor.registry.measurements).find(r=>r.id===nodeId);if(!row||row.kind==='existing-unit')return;
    const matches=session.inspect(v.expressionTree,field.editor.registry.measurements).filter(r=>r.kind===row.kind&&r.symbol===row.symbol);
    for(const target of matches)session.select(v.expressionTree,target.id,key,field.editor.registry.measurements);
    stamp=null;field.refreshPhysicsUI(v);activate(field);field.processTransformation?.({type:'CHECK_HISTORY'});field.refreshTransformationUI?.();field.schedule();
  };
  field.positionPhysicsChoices=()=>{};
  field.refreshPhysicsUI=(v=field.editor.view())=>{
    const result=read(v);field.physicsResult=result;
    const occurrences=v.text?(result.occurrences||module_fis_history.inspect(v.expressionTree,{session,registry:field.editor.registry})):[];
    const symbols=new Map(),history=field.transformationHistory,live=new Set(occurrences.map(row=>row.symbol));
    const remember=row=>{if(row.kind==='existing-unit'||row.kind==='compound'&&!row.candidates.some(c=>c.kind==='quantity'))return;if(!symbols.has(row.symbol))symbols.set(row.symbol,{...row,historical:!live.has(row.symbol)});};
    for(const row of history?.initialPhysics?.rows||[])remember(row);
    for(const row of occurrences){remember(row);if(symbols.has(row.symbol))symbols.set(row.symbol,row);}
    // A cancelled denominator can remove its symbol from the live AST. Its
    // original component and accumulated domain still belong to this section.
    for(const component of history?field.componentRestrictions?.components||[]:[]){const symbol=component.symbol||component.label.split(' (')[0];if(!symbols.has(symbol))symbols.set(symbol,{id:component.id,kind:'historical-variable',symbol,candidates:[],ordinary:true,historical:true});}
    const visible=[...symbols.values()],next=JSON.stringify(visible.map(row=>[row.id,row.selection?.key,row.ordinary,row.resolution,row.assumed,!!row.historical,row.candidates.filter(c=>c.kind==='quantity').map(c=>c.key)]));
    if(stamp!==next){
      const focusSymbol=document.activeElement?.dataset.physicsSymbol;stamp=next;rows.replaceChildren();
      for(const row of visible){
        const item=el('div','physics-row'),caption=el('span','physics-symbol',row.symbol),select=el('select','meaning-select');item.dataset.physicsSymbol=row.symbol;item.dataset.historical=String(!!row.historical);item.dataset.componentLabel=row.symbol+(row.selection?' ('+name(row.selection)+')':'');select.dataset.physicsNode=row.id;select.dataset.physicsSymbol=row.symbol;select.setAttribute('aria-label','Величина '+row.symbol+' в '+field.id);
        const ordinary=el('option','',row.kind==='compound'?'Произведение':'Переменная');ordinary.value='ordinary';select.append(ordinary);
        for(const record of row.candidates.filter(c=>c.kind==='quantity')){const option=el('option','',name(record));option.value=record.key;select.append(option);}
        select.value=row.selection?.kind==='quantity'?row.selection.key:'ordinary';select.title=row.symbol+' — '+(row.selection?.kind==='quantity'?name(row.selection):'переменная');select.dataset.assumed=String(!!row.assumed);
        const control=el('label','meaning-control'),role=el('span','meaning-role',select.selectedOptions[0]?.textContent||'Переменная');role.setAttribute('aria-hidden','true');control.append(role,select);select.addEventListener('change',()=>choose(row.id,select.value));select.addEventListener('pointerdown',e=>e.stopPropagation());select.addEventListener('keydown',e=>e.stopPropagation());if(row.historical){const remembered=el('span','meaning-control',row.selection?name(row.selection):'Переменная');remembered.title='Компонент сохранён из истории';item.append(caption,remembered);}else item.append(caption,control);rows.append(item);
      }
      if(focusSymbol)[...rows.querySelectorAll('select')].find(n=>n.dataset.physicsSymbol===focusSymbol)?.focus({preventScroll:true});
    }
    panel.hidden=!visible.length;panel.dataset.result=!v.complete?'pending':result.criterion.ok?'compatible':'unknown';refreshMeasurementProjection(field,v);syncRestrictionsDock();
  };
  panel.addEventListener('pointerdown',event=>{event.stopPropagation();activate(field);});panel.addEventListener('keydown',event=>event.stopPropagation());
  field.physics={choose,setDomain:(domain,options)=>inputContext.setDomain(field,domain,options),inspect(){return read(field.editor.view());}};
}

function settleRoots(formula){
  const math=formula.querySelector('math');if(!math)return;
  const roots=[...math.querySelectorAll('mroot')];if(!roots.length)return;
  const fs=parseFloat(getComputedStyle(formula).fontSize)||34;
  for(const r of roots)r.style.removeProperty('--lift');
  for(const r of roots.reverse()){
    const body=r.firstElementChild,index=r.lastElementChild;if(!body||!index||body===index)continue;
    const b=body.getBoundingClientRect(),i=index.getBoundingClientRect();if(!b.height||!i.height)continue;
    const top=b.top-.08*fs,allowed=b.bottom-(.5*(b.bottom-top)+.1*fs),lift=Math.max(0,i.bottom-allowed);
    if(lift>.5)r.style.setProperty('--lift',lift.toFixed(1)+'px');
  }
}

// ── Места каретки ─────────────────────────────────────────────────────────────
// Текстовая позиция — это промежуток между символами. На экране у одного промежутка
// может быть несколько допустимых «мест» (конец знаменателя и точка после дроби на
// строке; начало числителя и точка после «+»). Раньше выбор между ними делал
// жёсткий приоритет и сбрасывался при каждой правке, отсюда прыжки.
// Теперь: стопы одной строки сливаются в одно место (каретка в середине зазора
// оператора), разные строки остаются разными местами, а выбор между ними задаёт
// (1) явное действие — клик, вертикальная стрелка, ввод символа — иначе
// (2) близость к предыдущему положению каретки.
const DEPTH_TAGS=new Set(['mfrac','msup','msub','msubsup','msqrt','mroot','mover']);
const MERGE_X=28,MERGE_OVERLAP=.3,STICKY=40;
const depthOf=(field,node)=>{let d=0;for(let n=node?.parentElement;n&&n!==field.formula;n=n.parentElement)if(DEPTH_TAGS.has(n.localName))d++;return d;};
const pinOf=place=>({position:place.position,keys:new Set(place.members.map(m=>m.key+'|'+m.edge))});
function unitGeometry(u){
  if(u.zoneSlot){
    const inner=rect(u.zoneSlot),outer=rect(u.zoneOuter||u.zoneSlot),open=u.zoneEdge==='open';
    const inside={...point(open?inner.left:inner.right,inner),el:u.zoneSlot};
    const outside={...point(open?outer.left:outer.right,box(outer.left,(outer.top+outer.bottom)/2-10,outer.width,20)),el:u.zoneOuter||u.zoneSlot};
    return {rect:box(inside.x,inside.y,0,inside.height),left:open?outside:inside,right:open?inside:outside};
  }
  const r=rect(u.dom);if(!r.width&&!r.height)return null;
  const at=(x,box,el)=>({...point(x,box),el});
  if(u.kind==='fraction'||u.kind==='join'){
    const a=rect(u.before),b=rect(u.after),h=Math.max(4,Math.min(a.height,b.height)*.14);
    const paint=u.kind==='fraction'?box(r.left,(a.bottom+b.top)/2-h/2,r.width,h):box(Math.min(a.right,b.left)-2,b.top,5,Math.max(8,b.height));
    return {...u,rect:paint,left:at(a.right,a,u.before),right:at(b.left,b,u.after)};
  }
  if(u.kind==='prefix'){
    const b=rect(u.body),paint=box(r.left,r.top,Math.max(5,b.left-r.left),r.height);
    return {...u,rect:paint,left:at(r.left-2,r,u.dom),right:at(b.left,b,u.body)};
  }
  if(u.kind==='close'){
    const b=rect(u.body),outer=rect(u.outer);return {...u,rect:box(b.right,b.top,Math.max(3,outer.right-b.right+4),b.height),left:at(b.right,b,u.body),right:at(outer.right+4,b,u.outer)};
  }
  return {...u,rect:r,left:at(r.left,r,u.dom),right:at(r.right,r,u.dom)};
}
// Раскладка считается один раз на отрисовку и хранится относительно .math-content,
// поэтому не зависит ни от прокрутки, ни от положения поля.
function measure(field){
  if(field.layout)return field.layout;
  const base=rect(field.content),units=[],all=[];
  for(const u of field.units){
    const g=unitGeometry(u);if(!g)continue;
    const stop=(s,edge,position)=>({position,x:s.x-base.left,y:s.y-base.top,height:s.height,key:u.key,edge,kind:u.kind,ustart:u.start,uend:u.end,depth:depthOf(field,s.el),el:s.el});
    units.push({key:u.key,kind:u.kind,start:u.start,end:u.end,rect:box(g.rect.left-base.left,g.rect.top-base.top,g.rect.width,g.rect.height)});
    all.push(stop(g.left,'left',u.start));
    if(u.kind!=='hole')all.push(stop(g.right,'right',u.end));
  }
  if(!all.length){const r=rect(field.formula);all.push({position:0,x:r.left+2-base.left,y:r.top+2-base.top,height:36,key:'empty',edge:'left',kind:'hole',ustart:0,uend:0,depth:0});}
  const byPosition=new Map(),places=[],overlap=(g,s)=>Math.min(g.bottom,s.y+s.height)-Math.max(g.top,s.y);
  for(const s of all)(byPosition.get(s.position)||byPosition.set(s.position,[]).get(s.position)).push(s);
  const order=[...byPosition.keys()].sort((a,b)=>a-b);
  for(const position of order){
    const groups=[];
    for(const s of byPosition.get(position).sort((a,b)=>a.x-b.x)){
      const g=groups.find(g=>g.depth===s.depth&&overlap(g,s)>=MERGE_OVERLAP*Math.min(g.height,s.height)&&s.x-g.maxX<=MERGE_X);
      if(g){g.members.push(s);g.maxX=Math.max(g.maxX,s.x);g.top=Math.min(g.top,s.y);g.bottom=Math.max(g.bottom,s.y+s.height);g.height=g.bottom-g.top;}
      else groups.push({position,depth:s.depth,members:[s],minX:s.x,maxX:s.x,top:s.y,bottom:s.y+s.height,height:s.height});
    }
    // Порядок мест внутри одного промежутка — порядок обхода слева направо: сначала выходы
    // (правые края, от самой вложенной строки наружу), затем входы (левые края, снаружи внутрь).
    const done=groups.map(g=>({...g,x:(g.minX+g.maxX)/2,y:g.top,hole:g.members.some(m=>m.kind==='hole'),exit:g.members.some(m=>m.edge==='right')}));
    done.sort((a,b)=>a.exit!==b.exit?(a.exit?-1:1):a.exit?b.depth-a.depth||a.x-b.x:a.depth-b.depth||a.x-b.x);
    byPosition.set(position,done);
    places.push(...byPosition.get(position));
  }
  return field.layout={units,places,byPosition};
}
const centre=p=>p.y+p.height/2;
const closest=(list,x,y)=>{let best=null,score=Infinity;for(const p of list){const s=Math.hypot(p.x-x,centre(p)-y);if(s<score){best=p;score=s;}}return best;};
function resolvePlace(field,position=field.head){
  const L=measure(field),list=L.byPosition.get(position);
  if(!list){let best=null;for(const p of L.places)if(!best||Math.abs(p.position-position)<Math.abs(best.position-position))best=p;return best;}
  if(list.length===1)return list[0];
  const pin=field.pin;
  if(pin?.position===position){
    // Только что введённый символ: каретка остаётся у его правого края.
    if(pin.hug){const found=list.filter(p=>p.members.some(m=>m.edge==='right'&&m.ustart<=pin.hug.start&&m.uend===pin.hug.end));
      if(found.length)return found.sort((a,b)=>Math.min(...a.members.map(m=>m.uend-m.ustart))-Math.min(...b.members.map(m=>m.uend-m.ustart)))[0];}
    if(pin.keys){const found=list.find(p=>p.members.some(m=>pin.keys.has(m.key+'|'+m.edge)));if(found)return found;}
  }
  // Иначе — место, ближайшее к тому, где каретка только что была.
  return field.lastPoint?closest(list,field.lastPoint.x,field.lastPoint.y):list.find(p=>p.hole)||list[0];
}
function caretPoint(field,position=field.head){
  const place=resolvePlace(field,position),base=rect(field.content);
  return {x:base.left+place.x,y:base.top+place.y,height:Math.max(14,place.height),place};
}
function alternateZonePoint(field,view,primary){
  const spatial=view.spatial;
  if(spatial && !['numerator','denominator','exponent'].includes(spatial.role))return null;
  const candidates=field.zones.filter(zone=>
    spatial ? zone.role===spatial.role && zone.end===view.caret && spatial.end===view.caret :
      zone.end===view.caret || zone.outerEnd===view.caret);
  if(!candidates.length)return null;
  let best=null, nearest=Infinity;
  for(const zone of candidates){
    const inner=rect(zone.slot),outer=rect(zone.outer),main=rect(zone.main);
    const inside=point(inner.right,inner);
    const height=clamp(parseFloat(getComputedStyle(field.formula).fontSize)*.82,16,56);
    const axis=zone.fraction
      ? (rect(zone.outer.firstElementChild).bottom+rect(zone.outer.lastElementChild).top)/2
      : main.top+main.height/2;
    const outside={x:outer.right+3,y:axis-height/2,height};
    const distance=p=>Math.hypot(p.x-primary.x,p.y+p.height/2-primary.y-primary.height/2);
    const d=Math.min(distance(inside),distance(outside));
    if(d>=nearest)continue;
    nearest=d;
    best=spatial || distance(inside)<=distance(outside)?outside:inside;
  }
  return best&&Math.abs(best.y+best.height/2-primary.y-primary.height/2)>6?best:null;
}
// Клик и перетаскивание: ближайшее место с учётом вертикали. Нет «зон» по юнитам,
// поэтому тонкая черта дроби, «^», знак корня больше не нужно попадать точно.
// Для перетаскивания можно передать текущее место: оно удерживается, пока другое
// не станет заметно ближе (гистерезис).
function hit(field,cx,cy,sticky=null){
  const base=rect(field.content),x=cx-base.left,y=cy-base.top,L=measure(field);
  const gap=p=>{const dx=Math.abs(x-p.x),dy=y<p.y?p.y-y:y>p.y+p.height?y-p.y-p.height:0;return dx*dx+dy*dy*2;};
  let best=null,score=Infinity;for(const p of L.places){const s=gap(p);if(s<score){best=p;score=s;}}
  const held=sticky&&L.places.find(p=>p.position===sticky.position&&p.members.some(m=>sticky.members.some(n=>n.key===m.key&&n.edge===m.edge)));
  if(held&&held!==best&&gap(held)<=score+STICKY)best=held;
  return {position:best.position,place:best};
}
function unitAt(field,cx,cy){
  const base=rect(field.content),x=cx-base.left,y=cy-base.top;let found=null,score=Infinity;
  for(const u of measure(field).units){
    const r=u.rect,dx=Math.max(r.left-x,0,x-r.right),dy=Math.max(r.top-y,0,y-r.bottom),s=dx*dx+dy*dy*5+(u.kind==='glyph'||u.kind==='hole'?0:.4);
    if(s<score){found=u;score=s;}
  }
  return found;
}

// Вертикаль внутри конструкции: из числителя вниз — знаменатель, из знаменателя вверх — числитель,
// из основания вверх — показатель и т.д. Берём соседний блок той же конструкции и в нём ближайший столбец.
const PAIRED=new Set(['mfrac','msup','msub','msubsup','mroot']);
function verticalPeer(field,current,sign,x){
  const places=measure(field).places,mid=r=>(r.top+r.bottom)/2;
  for(let n=current.members[0].el;n&&n!==field.formula;n=n.parentElement){
    const parent=n.parentElement;if(!parent||parent===field.formula)break;if(!PAIRED.has(parent.localName))continue;
    const own=mid(n.getBoundingClientRect());
    const peers=[...parent.children].filter(c=>c!==n).map(c=>({c,d:sign*(mid(c.getBoundingClientRect())-own)})).filter(o=>o.d>2).sort((a,b)=>a.d-b.d);
    for(const {c} of peers){
      const inside=places.filter(p=>p.members.some(m=>m.el&&c.contains(m.el)));
      if(inside.length)return inside.sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x))[0];
    }
  }
  return null;
}
function activate(field){
  if(active&&active!==field){active.root.classList.remove('active');active.setHistoryVisible?.(false);active.paint();}
  active=field;field.root.classList.add('active');field.root.style.zIndex=String(++layer);field.setHistoryVisible?.(true);
}
// Classify existing blocks, independently of the displayed equals separators.
function historyHasRelation(tree,equationOnly=false){
  if(!tree?.kind)return false;
  if(tree.kind==='relation'&&(!equationOnly||(tree.operator||tree.meta?.comparison)==='='))return true;
  return (tree.children||tree.parts||[]).some(child=>historyHasRelation(child,equationOnly));
}
function installTransformationHistory(field){
  const {root,editor}=field,button=el('button','history-start'),panel=el('section','history-panel'),rows=el('div','history-rows'),toggle=el('button','history-toggle'),confirm=el('button','history-toggle history-confirm'),status=el('span','sr-only');
  button.type='button';button.hidden=true;button.setAttribute('aria-label','Начать историю преобразований');button.setAttribute('aria-pressed','false');panel.hidden=true;panel.setAttribute('aria-label','История преобразований');panel.tabIndex=0;panel.id='history-panel-'+field.id;toggle.type='button';toggle.hidden=true;toggle.setAttribute('aria-controls',panel.id);toggle.innerHTML='<svg viewBox="0 0 12 8" aria-hidden="true"><path d="m2 6 4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';status.setAttribute('role','status');status.setAttribute('aria-live','polite');panel.append(rows);root.append(button,panel,toggle,status);
  confirm.type='button';confirm.hidden=true;confirm.setAttribute('aria-label','Подтвердить преобразование и сохранить новый образец дерева');confirm.title='Подтвердить деревья: размерности, ОДЗ и числовые коэффициенты проверены';confirm.innerHTML='<svg viewBox="0 0 12 8" aria-hidden="true"><path d="m2 4 2.5 2.5L10 1" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';root.append(confirm);
  field.historyStart=button;field.historyPanel=panel;field.historyRows=rows;field.historyToggle=toggle;field.historyConfirm=confirm;field.historyVisible=false;field.transformationHistory=null;
  const pending=reason=>({accepted:false,fullyVerified:false,conditional:false,method:null,target:field.transformationHistory?.target||null,factors:['trees','solutionRanges','dimensionalClasses','numericIntegrity'].map(id=>({id,implemented:true,ok:false,status:'not-run',reason}))});
  const confirmable=(session,v)=>!!session&&!session.pendingDeletion&&!field.removed&&!field.softDeleted&&!field.composing&&!field.operationComposing
    &&v.complete&&!!v.text&&!v.rejection&&!v.rollback&&!v.pending&&!v.drafts.length
    &&session.lastTree===v.expressionTree&&session.lastText===v.text&&session.lastComplete===v.complete&&equivalence.canConfirmTrees(session.lastResult);
  const evaluateCurrent=(session,v,confirmTreeReference=false)=>{
    const previous=transformationRecords.latest(session);
    // Dimensions retain their original reference and all accumulated domain
    // assumptions. Scalar algebra compares with the latest accepted snapshot,
    // including the newly saved user reference, rather than the first record.
    return equivalence.evaluate(session.entries[0].snapshot.expressionTree,v.expressionTree,session.target,{registry:editor.registry,initialDomain:session.initialDomain,physicsSession:field.physicsSession,initialPhysics:session.initialPhysics,initialSemanticDomain:session.initialSemanticDomain,previousTree:previous.snapshot.expressionTree,previousPhysics:previous.proof.semanticSnapshot,preservedSemanticDomain:previous.proof.preservedSemanticDomain,autoODZ:field.autoODZ!==false,confirmTreeReference});
  };
  let returnToLatest=false,renderedSession=null,renderedRevision=-1;
  field.layoutHistory=()=>{
    field.historyTopInset=8;
    if(toggle.hidden)return;
    const toggleHeight=toggle.offsetHeight||14;
    const phoneCap=390;
    if(!panel.hidden){
      // History sits fully above the main field, centered on it, capped at phone width.
      const style=getComputedStyle(panel),frameWidth=parseFloat(style.paddingLeft)+parseFloat(style.paddingRight);
      const limit=Math.max(1,Math.min(phoneCap,window.innerWidth-32));let chain=0,natural=0;
      for(const row of rows.children){
        const width=[...row.children].reduce((sum,child)=>{const css=getComputedStyle(child);return sum+Math.max(child.scrollWidth,child.getBoundingClientRect().width)+(parseFloat(css.marginLeft)||0)+(parseFloat(css.marginRight)||0);},4);
        if(row.dataset.kind==='relation'){natural=Math.max(natural,chain,width);chain=0;}
        else chain+=(chain?8:0)+width;
      }
      panel.style.width=Math.min(limit,Math.max(120,Math.ceil(Math.max(natural,chain)+frameWidth)))+'px';
      panel.style.left='50%';
      panel.style.transform='translateX(-50%)';
      // Veil on the main carriage matches history panel width and horizontal center.
      root.style.setProperty('--history-veil-left','50%');
      root.style.setProperty('--history-veil-width',panel.offsetWidth+'px');
      const lines=[];
      for(const row of rows.children){
        const r=row.getBoundingClientRect(),last=lines.at(-1);
        if(last&&r.top<last.bottom-.5){last.top=Math.min(last.top,r.top);last.bottom=Math.max(last.bottom,r.bottom);}
        else lines.push({top:r.top,bottom:r.bottom});
      }
      const last=lines.slice(-3),height=last.length?last.at(-1).bottom-last[0].top:0;
      const available=Math.max(40,workspaceHeight()-root.offsetHeight-toggleHeight-16);
      const frame=Math.max(0,panel.offsetHeight-panel.clientHeight);
      panel.style.maxHeight=Math.min(height+28+frame,available)+'px';
      if(returnToLatest){panel.scrollTop=panel.scrollHeight;panel.scrollLeft=0;returnToLatest=false;}
      const under=panel.scrollHeight>panel.clientHeight+2&&panel.scrollTop+panel.clientHeight<panel.scrollHeight-4;
      root.dataset.historyUnder=under?'true':'false';
    }else{
      root.removeAttribute('data-history-under');
    }
    // Full stack above the field: no shared strip with the main contour.
    const rise=panel.hidden?0:panel.offsetHeight;
    toggle.style.bottom='calc(100% + '+(rise+6)+'px)';
    field.historyTopInset=rise+6+toggleHeight+8;
  };
  panel.addEventListener('scroll',()=>{
    if(panel.hidden){root.removeAttribute('data-history-under');return;}
    const under=panel.scrollHeight>panel.clientHeight+2&&panel.scrollTop+panel.clientHeight<panel.scrollHeight-4;
    root.dataset.historyUnder=under?'true':'false';
  },{passive:true});
  const visibility=()=>{
    const session=field.transformationHistory,show=field.historyVisible;
    const deleting=!!session?.pendingDeletion;
    const opening=panel.hidden&&show&&!!session&&!session.collapsed&&!deleting;
    const view=editor.view(),structure=view.complete?view.tree:(editor.candidateBuilder||editor.builder).top.root;
    button.hidden=!show||deleting||!!session&&!historyHasRelation(structure,true);toggle.hidden=!show||!session||deleting;
    confirm.hidden=!show||!confirmable(session,view);
    panel.hidden=!show||!session||!!session.collapsed||deleting;
    root.classList.toggle('history-recording',!!session);root.classList.toggle('history-open',!panel.hidden);if(panel.hidden)root.removeAttribute('data-history-under');
    if(session){const expanded=!session.collapsed;toggle.setAttribute('aria-expanded',String(expanded));toggle.setAttribute('aria-label',expanded?'Свернуть историю':'Раскрыть историю');toggle.title=expanded?'Свернуть историю':'Раскрыть историю';}
    if(opening)returnToLatest=true;
  };
  const draw=()=>{
    const v=editor.view(),session=field.transformationHistory;visibility();field.refreshComponentRestrictions?.(v);
    const decision=session?.lastResult||(v.complete&&v.text&&!v.rejection?equivalence.evaluate(v.expressionTree,v.expressionTree,equivalence.chooseTarget(v.expressionTree),{registry:editor.registry,physicsSession:field.physicsSession}):null);
    const failed=decision?.factors.find(f=>!f.ok);
    const mode=session?'operation':'start';
    if(button.dataset.mode!==mode){button.dataset.mode=mode;button.innerHTML=mode==='start'?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 10 7-10 7Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6-6 6 6 6m6-12 6 6-6 6M3 12h18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';}
    const equation=!!systemAutopilot.parts(editor);button.disabled=session?!!session.pendingDeletion||!equation||field.operationComposing:!v.complete||!v.text||!!v.rejection||!!failed;
    button.setAttribute('aria-pressed',String(!!session));button.setAttribute('aria-label',session?(field.operationPanel&&!field.operationPanel.hidden?'Применить к обеим частям уравнения':'Операция к обеим частям уравнения'):'Старт истории');
    button.title=session?(equation?'Операция к обеим частям уравнения':'Нужно завершённое уравнение с одним знаком ='):failed?failed.reason:button.disabled?'Завершите выражение, чтобы начать историю':'Старт истории';
    if(session)button.setAttribute('aria-controls','operation-panel-'+field.id);else button.removeAttribute('aria-controls');
    field.refreshOperationUI?.();
    if(failed&&field.state){field.state.className='state '+(['unknown','not-run'].includes(failed.status)?'wait':'rejected');field.state.title=failed.reason;field.state.setAttribute('aria-label',failed.reason);field.input.setAttribute('aria-invalid','true');}
    if(!session){if(!failed&&!v.rejection&&field.state){const message=v.complete?'Выражение подтверждено':'Ожидается завершение';field.state.className='state '+(v.complete?'complete':'wait');field.state.title=message;field.state.setAttribute('aria-label',message);field.input.setAttribute('aria-invalid','false');}return;}
    if(renderedSession!==session||renderedRevision!==(session.recordRevision||0)||rows.children.length!==session.entries.length){
      renderedSession=session;renderedRevision=session.recordRevision||0;
      rows.replaceChildren();for(const [index,entry] of session.entries.entries()){
        const row=el('div','history-row'),formula=el('div','history-formula'),relation=historyHasRelation(entry.snapshot.tree);
        row.dataset.kind=relation?'relation':'expression';
        if(index&&!relation&&!historyHasRelation(session.entries[index-1].snapshot.tree)){
          const equals=el('span','history-equals','=');equals.setAttribute('aria-label','равно');row.append(equals);
        }
        row.setAttribute('aria-label','Запись '+(index+1));formula.title=entry.snapshot.text;const rendered=presentation(field,entry.snapshot);rendered.dom.removeAttribute('aria-hidden');rendered.dom.setAttribute('aria-label',entry.snapshot.text);formula.append(rendered.dom);row.append(formula);
        if(entry.proof?.userConfirmation){
          row.dataset.userConfirmed='true';
          row.title='Эта запись подтверждена пользователем; сохранён новый образец дерева';
          row.setAttribute('aria-label','Запись '+(index+1)+': подтверждена пользователем');
          if(index>0&&!session.entries[index-1]?.proof?.userConfirmation)row.dataset.manualBoundary='true';
        }
        const operations=transformationRecords.active(entry);
        if(operations.length){
          const annotations=el('div','history-operations'),divider=el('span','history-operation-divider','|');divider.setAttribute('aria-hidden','true');annotations.setAttribute('role','group');annotations.setAttribute('aria-label','Операции к обеим частям');annotations.append(divider);
          for(const operation of operations){const item=el('span','history-operation'),notation=presentation(field,operation.notation);item.title=operation.notation.text;notation.dom.removeAttribute('aria-hidden');notation.dom.setAttribute('aria-label',operation.notation.text);item.append(notation.dom);annotations.append(item);}
          row.append(annotations);
        }
        // Keep assumptions in the proof; do not attach an icon to the history row.
        rows.append(row);
      }
      returnToLatest=true;
    }
    const result=session.lastResult;
    status.textContent=result?.recording?.reason||(result?.userConfirmation?'Подтверждено пользователем: сохранён новый образец дерева':result?.duplicate?'Эта запись уже зафиксирована':result?.accepted?'Зафиксировано':failed?.reason||'');
    if(field.state&&result?.accepted){field.state.className='state complete';field.state.title=status.textContent;field.state.setAttribute('aria-label',status.textContent);field.input.setAttribute('aria-invalid','false');}
    if(field.historyVisible){field.move(field.x,field.y);field.schedule(true);}
  };
  field.refreshTransformationUI=draw;
  field.setHistoryVisible=show=>{field.historyVisible=!!show;visibility();draw();field.move(field.x,field.y);};
  field.toggleHistory=()=>{
    const session=field.transformationHistory;if(!session||session.pendingDeletion)return;
    session.collapsed=!session.collapsed;
    field.setHistoryVisible(true);
    if(session.collapsed&&panel.contains(document.activeElement))field.input.focus({preventScroll:true});
  };
  field.processTransformation=(event={})=>{
    const session=field.transformationHistory;if(!session||session.pendingDeletion)return;const v=editor.view();
    const previousRollback=!!session.lastRollback;
    if(['UNDO','REDO'].includes(event.type))transformationRecords.reconcile(session,v.expressionTree);
    if(['UNDO','REDO','CANCEL_PENDING'].includes(event.type))session.suppressRecording=true;
    else if(['INSERT','REPLACE','DELETE','AUTO','CHOOSE','SPATIAL','SYSTEM_OPERATION'].includes(event.type)&&!v.rejection)session.suppressRecording=false;
    if(event.type!=='CHECK_HISTORY'&&session.lastTree===v.expressionTree&&session.lastText===v.text&&session.lastComplete===v.complete&&!v.rejection)return;
    session.lastTree=v.expressionTree;session.lastText=v.text;session.lastComplete=v.complete;session.lastRollback=!!v.rollback;
    if(!v.complete||!v.text||v.rejection){session.lastResult=pending(v.rejection?'Правка отклонена редактором':!v.text?'Введите следующее преобразование':'Ожидание завершения выражения');draw();return;}
    const result=evaluateCurrent(session,v);
    const duplicate=event.type!=='SYSTEM_OPERATION'&&equivalence.hasRecord(session.entries,v.expressionTree);
    result.duplicate=duplicate;
    session.lastResult=result;
    const canRecord=!session.suppressRecording&&!['UNDO','REDO','CANCEL_PENDING'].includes(event.type)&&!(event.type==='FOCUS'&&previousRollback);
    if(result.accepted&&canRecord){
      if(event.type==='SYSTEM_OPERATION'){
        if(!transformationRecords.appendOperation(session,event.beforeTree,v,event.operationView,event.operation,result)){
          result.recording={appended:false,reason:'Операция не связана с последней записью истории'};
        }
      }else transformationRecords.appendManual(session,v,result);
      field.refreshPhysicsUI?.(v);
    }
    draw();
  };
  field.confirmTransformation=()=>{
    const session=field.transformationHistory,v=editor.view();
    if(!session||session.pendingDeletion||field.removed||field.softDeleted||field.composing||field.operationComposing||!v.complete||!v.text||v.rejection||v.rollback||v.pending||v.drafts.length)return false;
    // Recheck the live construction at the click, including semantic choices;
    // the visibility or a previously successful domain check is not authority.
    session.lastResult=evaluateCurrent(session,v);
    session.lastTree=v.expressionTree;session.lastText=v.text;session.lastComplete=v.complete;session.lastRollback=!!v.rollback;
    if(!confirmable(session,v)){draw();return false;}
    const result=evaluateCurrent(session,v,true);
    if(result.method!=='user-confirmed'||!transformationRecords.appendManual(session,v,result)){session.lastResult=result;draw();return false;}
    result.duplicate=false;session.lastResult=result;session.suppressRecording=false;
    field.refreshPhysicsUI?.(v);field.setHistoryVisible(true);field.focus();draw();field.paint();return true;
  };
  field.startTransformationHistory=()=>{
    const v=editor.view();if(!v.complete||!v.text||v.rejection)return false;
    if(field.transformationHistory?.pendingDeletion)return false;
    if(field.transformationHistory){field.processTransformation({type:'CHECK_HISTORY'});field.setHistoryVisible(true);return true;}
    module_fis_history.resolve(v.expressionTree,{session:field.physicsSession,registry:editor.registry,complete:true});
    const target=equivalence.chooseTarget(v.expressionTree),initialDomain=structuredClone(equivalence.deriveRestrictions(v.expressionTree,editor.registry)),initialPhysics=module_fis_history.capture(v.expressionTree,{session:field.physicsSession,registry:editor.registry}),semantic=module_fis_history.project(v.expressionTree,initialPhysics.rows),initialSemanticDomain=structuredClone(equivalence.physicalRestrictions(semantic.tree,editor.registry,{quantityRows:initialPhysics.rows})),result=equivalence.evaluate(v.expressionTree,v.expressionTree,target,{registry:editor.registry,initialDomain,physicsSession:field.physicsSession,initialPhysics,initialSemanticDomain,autoODZ:field.autoODZ!==false});
    if(!result.accepted){status.textContent=result.factors.find(f=>!f.ok)?.reason||'Запись не подтверждена';return false;}
    field.transformationHistory={target,initialDomain,initialPhysics,initialSemanticDomain,collapsed:false,entries:[transformationRecords.entry(v,result)],treeReferenceIndex:0,recordRevision:0,lastResult:result,lastTree:v.expressionTree,lastText:v.text,lastComplete:true,lastRollback:false,suppressRecording:false};
    field.refreshPhysicsUI?.(v);field.setHistoryVisible(true);draw();return true;
  };
  button.addEventListener('pointerdown',e=>e.preventDefault());button.addEventListener('click',()=>{if(field.transformationHistory&&!field.transformationHistory.pendingDeletion){field.toggleOperation();return;}field.focus();field.startTransformationHistory();field.paint();});
  toggle.addEventListener('pointerdown',e=>e.preventDefault());toggle.addEventListener('click',()=>field.toggleHistory());
  confirm.addEventListener('pointerdown',e=>e.preventDefault());confirm.addEventListener('click',()=>field.confirmTransformation());
  // Let native wheel, touch, horizontal scrolling and keyboard navigation work.
  panel.addEventListener('pointerdown',e=>e.stopPropagation());
  installBothSidesOperation(field,button);draw();
}
function installBothSidesOperation(field,button){
  const panel=el('section','operation-panel');
  panel.hidden=true;panel.id='operation-panel-'+field.id;panel.setAttribute('aria-label','Операция к обеим частям уравнения');field.root.append(panel);field.operationPanel=panel;field.operationComposing=false;
  const surface=createField(0,0,false,{owner:field,host:panel,registry:systemAutopilot.registryFor(field.editor instanceof FieldsEditor?module_measurements.registry:field.editor.registry),onEnter:()=>field.applyBothSides(),onEscape:()=>{field.closeOperation();field.focus();},onEdit:()=>{panel.classList.remove('operation-error');}});
  field.operationSurface=surface;field.operationInput=surface.input;field.operationEditor=surface.editor;
  surface.input.id='operation-input-'+field.id;surface.input.setAttribute('aria-label','Оператор и операнд');surface.input.removeAttribute('aria-describedby');
  field.closeOperation=(clear=false)=>{
    const changed=!panel.hidden;panel.hidden=true;field.root.classList.remove('operation-open');button.setAttribute('aria-expanded','false');if(field.transformationHistory&&!field.transformationHistory.pendingDeletion){button.setAttribute('aria-label','Операция к обеим частям уравнения');button.title='Операция к обеим частям уравнения';}
    if(clear&&!surface.removed){surface.act({type:'REPLACE',start:0,end:surface.editor.view().text.length,text:''});surface.editor.history=[];surface.editor.future=[];panel.classList.remove('operation-error');surface.composing=false;field.operationComposing=false;}
    if(changed&&!field.removed&&!field.softDeleted)field.move(field.x,field.y);surface.paint();
  };
  field.refreshOperationUI=()=>{
    const session=field.transformationHistory;
    if(!session||session.pendingDeletion||!field.historyVisible||!systemAutopilot.parts(field.editor))field.closeOperation();
    if(session)button.setAttribute('aria-expanded',String(!panel.hidden));else button.removeAttribute('aria-expanded');
  };
  field.applyBothSides=()=>{
    if(panel.hidden||field.operationComposing||field.removed||field.softDeleted||!field.transformationHistory||field.transformationHistory.pendingDeletion)return false;
    if(!surface.editor.view().text&&!surface.editor.view().rejection){field.closeOperation();field.focus();return true;}
    const parsed=systemAutopilot.read(surface.editor);if(!parsed.ok){panel.classList.add('operation-error');surface.input.setAttribute('aria-invalid','true');surface.focus();return false;}
    const beforeTree=field.editor.view().expressionTree,operationView=surface.editor.view();
    const result=systemAutopilot.apply(field.editor,surface.editor);field.lastSystemOperation=result;
    if(!result.ok){panel.classList.add('operation-error');surface.input.setAttribute('aria-invalid','true');surface.focus();return false;}
    field.anchor=field.head=result.view.caret;field.pin=null;field.preferredX=null;
    field.render();field.processTransformation({type:'SYSTEM_OPERATION',origin:'SYSTEM',beforeTree,operationView,operation:result.operation});field.closeOperation(true);field.focus();return true;
  };
  field.toggleOperation=()=>{
    if(field.operationComposing||field.removed||field.softDeleted||!field.transformationHistory||field.transformationHistory.pendingDeletion||!systemAutopilot.parts(field.editor))return false;
    if(!panel.hidden)return field.applyBothSides();
    field.focus();panel.hidden=false;field.root.classList.add('operation-open');button.setAttribute('aria-expanded','true');button.setAttribute('aria-label','Применить к обеим частям уравнения');button.title='Применить к обеим частям уравнения';field.move(field.x,field.y);surface.focus();return true;
  };
  panel.addEventListener('mousedown',e=>e.preventDefault());
  panel.addEventListener('pointerdown',e=>{
    e.stopPropagation();if(e.button!==0||surface.composing||e.target!==panel)return;
    e.preventDefault();surface.focus();const r=rect(surface.viewport),target=hit(surface,clamp(e.clientX,r.left+1,r.right-1),clamp(e.clientY,r.top+1,r.bottom-1));surface.select(target.position,target.position,target.place);
  });
}

function installComponentRestrictions(field){
  const panel=el('section','component-panel'),title=el('button','component-title');
  panel.dataset.field=String(field.id);title.type='button';panel.append(title);
  // Номер — порядковый среди кареток, существующих сейчас на поле, а не счётчик создания.
  field.restrictionKind=field.restrictionKind||'Выражение ';
  field.relabel=()=>{const at=fields.indexOf(field);if(at<0||field.removed)return;const label=field.restrictionKind+(at+1);if(title.textContent!==label)title.textContent=label;title.setAttribute('aria-label','Раздел предмета: '+label);panel.setAttribute('aria-label',label);};
  field.relabel();if(field.physicsPanel)panel.append(field.physicsPanel);restrictionSections.append(panel);field.restrictionsPanel=panel;field.restrictionTitle=title;
  inputContext.install(field,title);
  field.refreshComponentRestrictions=v=>{
    const history=field.transformationHistory,latest=history&&!history.pendingDeletion?transformationRecords.latest(history):null,tree=latest?.snapshot.tree||(v.complete?v.tree:(field.editor.candidateBuilder||field.editor.builder).top.root);
    field.restrictionKind=historyHasRelation(tree,true)?'Уравнение ':'Выражение ';field.relabel();
    const semantic=module_fis_history.compare(history?.entries[0].snapshot.expressionTree||v.expressionTree,v.expressionTree,{registry:field.editor.registry,physicsSession:field.physicsSession,initialPhysics:history?.initialPhysics,previousPhysics:latest?.proof.semanticSnapshot});
    const first=history?.initialSemanticDomain||history?.initialDomain,previous=latest?.proof.preservedSemanticDomain||first;
    const original=previous||equivalence.physicalRestrictions(semantic.candidate,field.editor.registry,{quantityRows:semantic.occurrences});
    const domains=equivalence.accumulateDomains(semantic.reference,semantic.candidate,{registry:field.editor.registry,autoODZ:field.autoODZ!==false,originalDomain:original,firstDomain:first||original,referenceRows:semantic.scope?.rows,quantityRows:semantic.occurrences,physicsSession:field.physicsSession});
    const result=domains.effective;result.pending=result.pending||!v.complete;field.componentRestrictions=result;field.initialComponentRestrictions=first||null;
    if(first){const byId=new Map(result.components.map(c=>[c.id,c]));result.components=[...first.components.map(c=>byId.get(c.id)||structuredClone(c)),...result.components.filter(c=>!first.components.some(initial=>initial.id===c.id))];}
    const shown=new Set([...field.physicsRows?.children||[]].map(item=>item.dataset.physicsSymbol));
    const stale=[...field.physicsRows?.children||[]].some(item=>item.dataset.historical==='true'&&!result.components.some(c=>(c.symbol||c.label.split(' (')[0])===item.dataset.physicsSymbol));
    if(stale||result.components.some(c=>!shown.has(c.symbol||c.label.split(' (')[0])))field.refreshPhysicsUI?.(v);
    domainDisplay.refresh();syncRestrictionsDock();
  };
  panel.addEventListener('pointerdown',e=>e.stopPropagation());
}
function createField(x,y,permanent=false,options={}){
  const owner=options.owner||null;
  const id=owner?'operation-'+owner.id:++serial,InputEditor=owner||options.legacy?Editor:FieldsEditor,editor=new InputEditor({registry:options.registry}),root=el('section','field'),grip=el('button','grip'),viewport=el('div','math-viewport'),content=el('div','math-content'),formula=el('div','formula'),selection=el('div','selection-layer'),caret=el('div','math-caret'),composition=el('span','composition-preview'),input=el('textarea','input-proxy'),choices=el('div','choices'),state=el('span','state'),description=el('span','sr-only');
  root.dataset.field=String(id);root.setAttribute('aria-label','Математическое поле '+id);grip.type='button';grip.tabIndex=-1;grip.setAttribute('aria-label','Переместить поле');grip.title='Переместить поле';grip.innerHTML='<svg viewBox="0 0 12 20" aria-hidden="true"><g fill="currentColor"><circle cx="3" cy="4" r="1.2"/><circle cx="9" cy="4" r="1.2"/><circle cx="3" cy="10" r="1.2"/><circle cx="9" cy="10" r="1.2"/><circle cx="3" cy="16" r="1.2"/><circle cx="9" cy="16" r="1.2"/></g></svg>';
  input.id='source-'+id;input.rows=1;input.spellcheck=false;input.setAttribute('autocapitalize','off');input.setAttribute('autocomplete','off');input.setAttribute('autocorrect','off');input.setAttribute('aria-label','Ввод выражения '+id);description.id='expression-'+id;input.setAttribute('aria-describedby',description.id);state.setAttribute('role','status');choices.setAttribute('role','group');choices.setAttribute('aria-label','Допустимые роли символа');
  const alternative=el('div','math-caret alternative');
  caret.setAttribute('aria-hidden','true');alternative.setAttribute('aria-hidden','true');alternative.hidden=true;
  content.append(selection,formula,caret,alternative,composition,input);viewport.append(content);

  if(owner){root.className='operation-surface';root.append(viewport,description);options.host.append(root);}else{root.append(grip,viewport,state,choices,description);workspace.append(root);}
  let selectionListener=null;
  const field={id,editor,root,grip,viewport,content,formula,selection,caret,composition,input,choices,state,description,permanent,autoODZ:true,x,y,anchor:0,head:0,pin:null,lastPoint:null,layout:null,units:[],syncing:false,composing:false,compositionBefore:null,removed:false,raf:0,preferredX:null,zones:[],owner,showEmptyTree:!!owner};if(!owner)fields.push(field);
  const range=()=>[Math.min(field.anchor,field.head),Math.max(field.anchor,field.head)];
  const direction=()=>field.head<field.anchor?'backward':field.head>field.anchor?'forward':'none';
  field.move=(left,top)=>{
    field.layout=null;
    if(owner){owner.move(owner.x,owner.y);return;}
    const panel=field.historyPanel,visible=panel&&!panel.hidden,operation=field.operationPanel,side=operation&&!operation.hidden?operation.offsetWidth+8:0,bottom=field.historyConfirm&&!field.historyConfirm.hidden?field.historyConfirm.offsetHeight+6:0,height=Math.max(root.offsetHeight+bottom,operation&&!operation.hidden?operation.offsetHeight:0),maxY=Math.max(8,workspaceHeight()-height-8);let minY=8,width=root.offsetWidth+side;
    field.layoutHistory?.();minY=Math.min(maxY,field.historyTopInset||8);
    field.x=clamp(left,8,Math.max(8,window.innerWidth-width-8));field.y=clamp(top,minY,maxY);root.style.left=field.x+'px';root.style.top=field.y+'px';if(visible){panel.style.left='50%';panel.style.transform='translateX(-50%)';}if(field.operationSurface)field.operationSurface.layout=null;
  };
  field.paint=(reveal=false)=>{
    if(field.removed||field.softDeleted)return;
    const v=editor.view(),[start,end]=range(),base=rect(content),p=caretPoint(field);
    field.pin=pinOf(p.place);field.lastPoint={x:p.place.x,y:centre(p.place)};
    selection.replaceChildren();
    if(start!==end)for(const u of measure(field).units)if(u.end>start&&u.start<end){const r=u.rect,mark=el('span','selection-mark');Object.assign(mark.style,{left:r.left+'px',top:r.top+'px',width:Math.max(3,r.width)+'px',height:Math.max(3,r.height)+'px'});selection.append(mark);}
    if(v.spatial?.role==='base' && !v.spatial.present){
      const name=formula.querySelector('[data-block="'+v.spatial.owner+'"]');
      if(name){
        const r=rect(name);p.x=r.right+2;p.y=r.bottom-8;p.height=18;
      }
    }
    const height=clamp(p.height,16,84),top=p.y+(p.height-height)/2-base.top;
    Object.assign(caret.style,{left:p.x-base.left+'px',top:top+'px',height:height+'px'});caret.hidden=active!==(owner||field)||start!==end||document.activeElement!==input;
    const secondary=caret.hidden||field.composing?null:alternateZonePoint(field,v,p);
    alternative.hidden=!secondary;
    caret.classList.toggle('at-zone-boundary',!!secondary);
    if(secondary){
      const size=clamp(secondary.height,16,84);
      Object.assign(alternative.style,{left:secondary.x-base.left+'px',
        top:secondary.y+(secondary.height-size)/2-base.top+'px',height:size+'px'});
    }
    Object.assign(input.style,{left:clamp(p.x-base.left,0,Math.max(content.offsetWidth-2,0))+'px',top:Math.max(0,top)+'px'});
    Object.assign(composition.style,{left:p.x-base.left+'px',top:top+'px'});
    if(reveal){const vr=rect(viewport);if(p.x<vr.left+12)viewport.scrollLeft-=vr.left+12-p.x;else if(p.x>vr.right-16)viewport.scrollLeft+=p.x-vr.right+16;if(p.y<vr.top+8)viewport.scrollTop-=vr.top+8-p.y;else if(p.y+height>vr.bottom-8)viewport.scrollTop+=p.y+height-vr.bottom+8;}
    field.positionPhysicsChoices?.();
    if(!choices.hidden){const r=rect(root);choices.style.left=clamp(p.x-r.left,8,Math.max(8,root.offsetWidth-80))+'px';choices.style.top=Math.max(0,p.y-r.top-choices.offsetHeight-8)+'px';}
    if(!field.composing){field.syncing=true;try{if(input.value!==v.text)input.value=v.text;if(input.selectionStart!==start||input.selectionEnd!==end||input.selectionDirection!==direction())input.setSelectionRange(start,end,direction());}finally{field.syncing=false;}}
  };
  field.schedule=(reveal=false)=>{if(field.removed||field.softDeleted)return;if(field.raf)cancelAnimationFrame(field.raf);field.raf=requestAnimationFrame(()=>{field.raf=0;field.paint(reveal);});};
  field.render=(action)=>{
    const before=visualSnapshot(field);
    if(field.removed||field.softDeleted)return;
    field.layout=null;const v=editor.view(),view=presentation(field,v);field.renderRevision=v.revision;formula.replaceChildren(view.dom);settleRoots(formula);field.units=view.units;field.zones=view.zones||[];field.refreshPhysicsUI?.(v);root.classList.toggle('empty',!v.text);root.classList.toggle('waiting',!v.complete);description.textContent=v.text||'Пустое выражение';
    choices.replaceChildren();for(const d of v.drafts)for(const o of d.choices||[]){const b=el('button','choice',o.label);b.type='button';b.dataset.choose=d.token.id;b.dataset.law=o.law;b.dataset.owner=o.owner;b.title=d.reason;choices.append(b);}for(const option of v.states?(v.pending?.choices||[]).map(o=>({...o,id:v.pending.id})):(v.argumentChoices||[])){const button=el('button','choice',option.label);button.type='button';button.dataset.choose=option.id;if(option.owner)button.dataset.owner=option.owner;button.dataset.law=option.law;choices.append(button);}choices.hidden=!choices.children.length;
    const message=v.rejection?`Правка отклонена: ${v.rejection.reason}`:v.pending?'Выберите допустимую роль символа':v.rollback?'Незавершённая правка':v.complete?'Выражение подтверждено':'Ожидается завершение';state.className='state '+(v.rejection?'rejected':v.complete?'complete':'wait');state.title=message;state.setAttribute('aria-label',message);input.setAttribute('aria-invalid',String(!!v.rejection));if(owner)root.classList.toggle('rejected',!!v.rejection);
    if(!owner)hint.hidden=fields.some(f=>f.editor.view().text)||fields.length>1;field.refreshTransformationUI?.();field.move(field.x,field.y);field.paint();transitionVisuals(field,before,action);field.schedule(true);
  };
  field.act=event=>{
    if(field.removed||field.softDeleted)return;
    if(event.text!=null){const text=clean(event.text);if(event.text.length&&!text){field.paint();return;}event={...event,text};}
    const backward=field.head<field.anchor,known=new Set(editor.tokens.map(t=>t.id)),inserting=!!event.text;
    try{
      editor.dispatch(event);const v=editor.view();field.anchor=backward?v.selectionEnd:v.caret;field.head=backward?v.caret:v.selectionEnd;field.pin=null;field.preferredX=null;
      if(event.type==='SPATIAL' && v.spatial?.role==='base' && v.spatial.present)
        field.pin={position:v.caret,hug:{start:v.spatial.start,end:v.spatial.end}};
      if(inserting){const fresh=v.map.filter(m=>!known.has(m.id)).at(-1);if(fresh&&fresh.end===field.head)field.pin={position:fresh.end,hug:{start:fresh.start,end:fresh.end}};}root.classList.remove('fatal');root.removeAttribute('data-error');field.render(event.type);field.processTransformation?.(event);options.onEdit?.(event);
    }catch(err){console.error(err);root.classList.add('fatal');root.dataset.error='Ошибка обработки правки. Отмените последнее действие.';field.paint();}
  };
  field.select=(anchor,head,place=null,structural=true)=>{
    if(field.removed||field.softDeleted)return;
    const length=editor.view().text.length;anchor=clamp(anchor,0,length);head=clamp(head,0,length);const previous=field.head;
    field.anchor=anchor;field.head=head;field.pin=place?pinOf(place):null;
    if(anchor===head&&structural&&(head!==editor.caret||editor.selectionEnd!==head)){
      editor.dispatch({type:'FOCUS',position:head});const v=editor.view();field.anchor=field.head=v.caret;if(previous!==v.caret||v.revision!==field.renderRevision)field.render();field.processTransformation?.({type:'FOCUS'});
    }else{editor.caret=Math.min(anchor,head);editor.selectionEnd=Math.max(anchor,head);}
    field.paint(true);
  };
  field.focus=()=>{if(field.removed||field.softDeleted)return;activate(owner||field);input.focus({preventScroll:true});field.paint(true);};
  field.destroy=()=>{
    if(field.removed)return;field.removed=true;if(field.raf){cancelAnimationFrame(field.raf);field.raf=0;}
    if(selectionListener)document.removeEventListener('selectionchange',selectionListener);
    root.remove();field.restrictionsPanel?.remove();const at=fields.indexOf(field);if(at>=0)fields.splice(at,1);
    field.closeOperation?.(true);field.operationSurface?.destroy();field.operationEditor=null;field.operationPanel?.replaceChildren();field.lastSystemOperation=null;field.transformationHistory=null;field.historyRows?.replaceChildren();formula.replaceChildren();choices.replaceChildren();input.value='';composition.textContent='';field.units=[];field.pin=null;field.lastPoint=null;field.layout=null;field.compositionBefore=null;field.composing=false;
    editor.dispose();field.editor=null;field.componentRestrictions=null;syncRestrictionsDock();if(active===field)active=null;
    hint.hidden=fields.some(f=>f.editor.view().text)||fields.length>1;
  };
  field.remove=()=>{if(permanent||field.removed||field.softDeleted||field.transformationHistory?.entries.length)return;field.destroy();};
  const replace=(text,origin='USER')=>{const [start,end]=range();field.act({type:'REPLACE',start,end,text,origin});};
  const nativeDiff=(old,value,origin='USER')=>{
    let start=0;while(start<old.length&&start<value.length&&old[start]===value[start])start++;
    let end=old.length,newEnd=value.length;while(end>start&&newEnd>start&&old[end-1]===value[newEnd-1]){end--;newEnd--;}
    if(start!==end||start!==newEnd)field.act({type:'REPLACE',start,end,text:value.slice(start,newEnd),origin});else field.paint();
  };
  const nativeSelection=()=>{
    if(field.syncing||field.composing||document.activeElement!==input)return;
    const a=input.selectionDirection==='backward'?input.selectionEnd:input.selectionStart,b=input.selectionDirection==='backward'?input.selectionStart:input.selectionEnd;
    if(a!==field.anchor||b!==field.head)field.select(a,b,null,false);
  };
  const step=(position,delta)=>{const positions=[...new Set(measure(field).places.map(p=>p.position))].sort((a,b)=>a-b);return delta<0?positions.findLast(p=>p<position)??0:positions.find(p=>p>position)??editor.view().text.length;};
  const wordStep=(position,delta)=>{
    const text=editor.view().text,entries=editor.view().map,isWord=c=>/^[\p{L}\p{M}\p{N}_]$/u.test(c);
    if(delta<0){let i=entries.findLastIndex(m=>m.end<=position);if(i<0)return 0;const word=isWord(entries[i].char);while(i>0&&word&&isWord(entries[i-1].char))i--;return entries[i].start;}
    let i=entries.findIndex(m=>m.start>=position);if(i<0)return text.length;const word=isWord(entries[i].char);while(i<entries.length-1&&word&&isWord(entries[i+1].char))i++;return entries[i].end;
  };
  const moveKey=e=>{
    const [start,end]=range(),key=e.key,delta=key==='ArrowLeft'?-1:1;let target,place=null;
    if(key==='Home'||key==='End')target=key==='Home'?0:editor.view().text.length;
    else if((key==='ArrowLeft'||key==='ArrowRight')&&start===end&&!e.shiftKey&&!e.metaKey&&!e.ctrlKey&&!e.altKey){
      // Обход мест, а не только позиций: каждое видимое положение каретки посещается один раз в каждую сторону.
      const seq=measure(field).places,at=seq.indexOf(resolvePlace(field)),next=seq[at+delta];place=next||null;target=next?next.position:field.head;
    }
    else if(key==='ArrowLeft'||key==='ArrowRight')target=!e.shiftKey&&start!==end?(delta<0?start:end):e.metaKey?(delta<0?0:editor.view().text.length):e.ctrlKey||e.altKey?wordStep(field.head,delta):step(field.head,delta);
    else if(key==='ArrowUp'||key==='ArrowDown'){
      // Ближайшая строка в нужную сторону, а в ней — место с ближайшим столбцом.
      const current=resolvePlace(field),sign=key==='ArrowUp'?-1:1,x=field.preferredX??current.x;field.preferredX=x;
      // Строка засчитывается, только если в ней есть место рядом с нашим столбцом: из числителя «вниз»
      // — это знаменатель, а не строка слева от дроби. Нет такой строки — берём ближайшую.
      const dy=p=>sign*(centre(p)-centre(current)),reach=Math.max(16,current.height*.8),band=Math.max(8,current.height*.45);
      place=verticalPeer(field,current,sign,x);
      let rest=place?[]:measure(field).places.filter(p=>dy(p)>Math.max(4,current.height*.25)).sort((a,b)=>dy(a)-dy(b)),fallback=null;
      while(rest.length&&!place){
        const d0=dy(rest[0]),row=rest.filter(p=>dy(p)-d0<=band).sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x));
        rest=rest.filter(p=>!row.includes(p));fallback??=row[0];if(Math.abs(row[0].x-x)<=reach)place=row[0];
      }
      place||=fallback;target=place?.position??field.head;
    }else return false;
    e.preventDefault();if(!key.includes('Up')&&!key.includes('Down'))field.preferredX=null;field.select(e.shiftKey?field.anchor:target,target,place);return true;
  };
  input.addEventListener('focus',()=>{activate(owner||field);if(owner)owner.paint();else field.operationSurface?.paint();field.paint();});
  if(!owner)root.addEventListener('focusout',e=>{
    if(root.contains(e.relatedTarget)||field.restrictionsPanel?.contains(e.relatedTarget))return;
    queueMicrotask(()=>{if(field.removed||field.softDeleted||root.contains(document.activeElement)||field.restrictionsPanel?.contains(document.activeElement)||drag?.field===field||field.composing)return;
      field.act({type:'FOCUS',position:field.head,exit:true});if(active===field)active=null;root.classList.remove('active');field.setHistoryVisible?.(false);field.paint();if(!editor.view().text&&!permanent&&!field.transformationHistory?.entries.length)field.remove();
    });
  });
  input.addEventListener('beforeinput',e=>{
    if(field.composing||e.isComposing)return;
    const type=e.inputType||'';
    if(type==='historyUndo'||type==='historyRedo'){e.preventDefault();field.act({type:type==='historyUndo'?'UNDO':'REDO'});return;}
    if(type.startsWith('delete')){
      e.preventDefault();let [start,end]=range();if(start===end){const backwards=type.includes('Backward');if(type.includes('Word')){if(backwards)start=wordStep(start,-1);else end=wordStep(end,1);}else{const entries=editor.view().map;if(backwards)start=entries.findLast(m=>m.end<=start)?.start??0;else end=entries.find(m=>m.start>=end)?.end??end;}}
      field.act({type:'DELETE',start,end,direction:type.includes('Backward')?'backward':'forward'});return;
    }
    if(type==='insertLineBreak'||type==='insertParagraph'){e.preventDefault();if(owner)options.onEnter?.();else input.blur();return;}
    const text=e.data??e.dataTransfer?.getData('text/plain');if(text!=null){e.preventDefault();replace(text,type==='insertFromPaste'?'PASTE':'USER');}
  });
  input.addEventListener('paste',e=>{e.preventDefault();replace(e.clipboardData.getData('text/plain'),'PASTE');});
  input.addEventListener('copy',e=>{const [start,end]=range();if(start===end)return;e.preventDefault();e.clipboardData.setData('text/plain',editor.view().text.slice(start,end));});
  input.addEventListener('cut',e=>{const [start,end]=range();if(start===end)return;e.preventDefault();e.clipboardData.setData('text/plain',editor.view().text.slice(start,end));field.act({type:'DELETE',start,end});});
  input.addEventListener('compositionstart',()=>{field.composing=true;field.compositionBefore=editor.view().text;root.classList.add('composing');if(owner){owner.operationComposing=true;owner.refreshTransformationUI();}else field.refreshTransformationUI?.();});
  input.addEventListener('compositionupdate',e=>{composition.textContent=e.data||'';field.paint();});
  input.addEventListener('compositionend',e=>{const old=field.compositionBefore,value=input.value;field.composing=false;field.compositionBefore=null;composition.textContent='';root.classList.remove('composing');if(value===old&&e.data)replace(e.data,'IME');else nativeDiff(old,value,'IME');if(owner){owner.operationComposing=false;owner.refreshTransformationUI();}else field.refreshTransformationUI?.();});
  input.addEventListener('input',()=>{if(!field.composing)nativeDiff(editor.view().text,input.value);});
  input.addEventListener('select',nativeSelection);selectionListener=()=>{if(!field.removed&&!field.softDeleted)nativeSelection();};document.addEventListener('selectionchange',selectionListener);
  input.addEventListener('keydown',e=>{
    if(field.composing||e.isComposing)return;
    const command=(e.ctrlKey||e.metaKey)&&!e.altKey,k=e.key.toLowerCase();
    if(command&&(k==='z'||k==='y')){e.preventDefault();field.act({type:k==='y'||e.shiftKey?'REDO':'UNDO'});return;}
    if(command&&k==='a'){e.preventDefault();field.select(0,editor.view().text.length);return;}
    if(editor instanceof FieldsEditor&&!command&&!e.altKey&&!e.shiftKey&&['ArrowUp','ArrowDown'].includes(e.key)){
      e.preventDefault();field.act({type:'SPATIAL',direction:e.key==='ArrowUp'?'up':'down',repeat:e.repeat});return;
    }
    if(moveKey(e))return;
    if(e.key==='Escape'&&owner){e.preventDefault();options.onEscape?.();}
    else if(e.key==='Escape'){e.preventDefault();if(editor.pending||(editor.drafts||editor.builder.drafts).length)field.act({type:'CANCEL_PENDING'});else input.blur();}
    else if(e.key==='Enter'){e.preventDefault();if(owner)options.onEnter?.();else input.blur();}
  });
  viewport.addEventListener('pointerdown',e=>{
    if(e.button!==0||field.composing||e.target.closest('[data-physics-node]'))return;e.preventDefault();const target=hit(field,e.clientX,e.clientY);field.focus();
    const anchor=e.shiftKey?field.anchor:target.position;field.select(anchor,target.position,target.place);gesture={field,id:e.pointerId,anchor,place:target.place};viewport.setPointerCapture(e.pointerId);
  });
  viewport.addEventListener('pointermove',e=>{
    if(gesture?.field!==field||gesture.id!==e.pointerId)return;e.preventDefault();const r=rect(viewport);if(e.clientX<r.left+14)viewport.scrollLeft-=12;else if(e.clientX>r.right-14)viewport.scrollLeft+=12;
    const target=hit(field,e.clientX,e.clientY,gesture.place);gesture.place=target.place;field.select(gesture.anchor,target.position,target.place,false);
  });
  const endSelection=e=>{if(gesture?.field!==field||gesture.id!==e.pointerId)return;gesture=null;if(viewport.hasPointerCapture(e.pointerId))viewport.releasePointerCapture(e.pointerId);field.paint();};
  viewport.addEventListener('pointerup',endSelection);viewport.addEventListener('pointercancel',endSelection);
  viewport.addEventListener('dblclick',e=>{
    if(e.target.closest('[data-physics-node]'))return;e.preventDefault();const target=unitAt(field,e.clientX,e.clientY),entries=editor.view().map,t=target&&entries.find(m=>m.start>=target.start&&m.end<=target.end);if(!t)return;
    const isWord=c=>/^[\p{L}\p{M}\p{N}_]$/u.test(c);let a=entries.indexOf(t),b=a;
    if(isWord(t.char)){while(a>0&&isWord(entries[a-1].char))a--;while(b<entries.length-1&&isWord(entries[b+1].char))b++;}
    field.select(entries[a].start,entries[b].end,null,false);
  });
  viewport.addEventListener('scroll',()=>field.schedule());
  // Restore reference input on the carriage margins. Controls keep their own actions.
  root.addEventListener('mousedown',e=>{if(!e.target.closest('button,select,.history-panel,.operation-panel'))e.preventDefault();});
  root.addEventListener('pointerdown',e=>{
    if(e.button!==0||field.composing||field.removed||field.softDeleted||e.target.closest('button,select,.math-viewport,.history-panel')||(!owner&&e.target.closest('.operation-panel')))return;
    e.preventDefault();field.focus();const r=rect(viewport),target=hit(field,clamp(e.clientX,r.left+1,r.right-1),clamp(e.clientY,r.top+1,r.bottom-1));
    field.select(target.position,target.position,target.place);
  });
  choices.addEventListener('pointerdown',e=>{if(e.target.closest('[data-choose]'))e.preventDefault();});
  choices.addEventListener('click',e=>{const b=e.target.closest('[data-choose]');if(!b)return;field.act({type:'CHOOSE',id:b.dataset.choose,law:b.dataset.law,owner:b.dataset.owner});field.focus();});
  grip.addEventListener('pointerdown',e=>{if(e.button!==0||drag||gesture||field.composing||field.operationComposing||field.softDeleted||field.removed)return;e.preventDefault();field.focus();drag={field,id:e.pointerId,px:e.clientX,py:e.clientY,x:field.x,y:field.y};root.classList.add('dragging');grip.setPointerCapture(e.pointerId);deletion.begin(e);});
  grip.addEventListener('pointermove',e=>{if(drag?.field!==field||drag.id!==e.pointerId)return;e.preventDefault();deletion.move(e);});
  grip.addEventListener('pointerup',e=>deletion.end(e));
  grip.addEventListener('pointercancel',e=>deletion.end(e,true));
  grip.addEventListener('lostpointercapture',e=>deletion.end(e,true));
  if(!owner){installPhysics(field);installTransformationHistory(field);installComponentRestrictions(field);}field.render();return field;
}
const free=e=>!e.composedPath().some(n=>n.classList?.contains('field'));
workspace.addEventListener('pointerdown',e=>{
  if(!free(e)){lastTap=null;workspace._touchStart=null;return;}if(active){active.input.blur();active.root.classList.remove('active');active.setHistoryVisible?.(false);active.paint();active=null;}
  if(e.pointerType==='touch')workspace._touchStart={id:e.pointerId,x:e.clientX,y:e.clientY};
});
workspace.addEventListener('pointerup',e=>{
  if(e.pointerType!=='touch'||!free(e))return;const start=workspace._touchStart;workspace._touchStart=null;if(!start||start.id!==e.pointerId||Math.hypot(start.x-e.clientX,start.y-e.clientY)>12){lastTap=null;return;}
  const now=Date.now();if(lastTap&&now-lastTap.time<360&&Math.hypot(lastTap.x-e.clientX,lastTap.y-e.clientY)<24){e.preventDefault();lastTap=null;touchCreatedUntil=now+700;createField(e.clientX-32,e.clientY-28).focus();}else lastTap={time:now,x:e.clientX,y:e.clientY};
});
workspace.addEventListener('dblclick',e=>{if(!free(e)||Date.now()<touchCreatedUntil)return;e.preventDefault();createField(e.clientX-32,e.clientY-28).focus();});
window.addEventListener('resize',()=>{for(const f of fields){settleRoots(f.formula);f.layout=null;f.move(f.x,f.y);f.schedule(true);if(f.operationSurface){settleRoots(f.operationSurface.formula);f.operationSurface.layout=null;f.operationSurface.schedule(true);}}});
document.fonts?.ready.then(()=>fields.forEach(f=>{settleRoots(f.formula);f.layout=null;f.move(f.x,f.y);f.schedule();if(f.operationSurface){settleRoots(f.operationSurface.formula);f.operationSurface.layout=null;f.operationSurface.schedule();}}));
module_fis_data.store.subscribe(()=>{for(const field of fields){if(!field.removed){field.refreshPhysicsUI?.();field.refreshTransformationUI?.();field.move(field.x,field.y);}}});
globalThis.Matchin={physics:module_fis_data,physicsHistory:module_fis_history,...module_8,implicitAdapters:module_inherited_editor,registry:module_measurements.registry,coreRegistry:module_3.registry,units:module_units,expansion:module_registry_expansion,extendRegistry:module_measurements.extendRegistry,fields,createField,equivalence,systemAutopilot,
  // Exact live verdict, without re-evaluating or changing the editor state.
  debugProof(fieldId=null){
    const field=fieldId===null?fields.find(f=>!f.removed):fields.find(f=>f.id===fieldId),history=field?.transformationHistory;
    if(!field)return {error:'field-not-found'};
    const result=history?.lastResult;
    return {field_id:field.id,source:history?.entries?.[0]?.snapshot?.text||null,
      latestAccepted:history?.entries?.at(-1)?.snapshot?.text||null,
      candidate:field.editor?.view()?.text||null,registryStatus:module_fis_data.store.status,
      registryRevision:module_fis_data.store.source?.revision||null,
      autoODZ:field.autoODZ!==false,domainHistory:result?.domainHistory||null,
      accepted:result?.accepted??null,method:result?.method||null,pipeline:result?.pipeline||[],
      statementProof:result?.statementProof||null,
      factors:(result?.factors||[]).map(f=>({id:f.id,ok:f.ok,status:f.status,reason:f.reason,
        registryComparison:f.registryComparison?.reason||null,
        unknownGuards:f.registryComparison?.proof?.unknown_guards||[],
        originalDomain:f.id==='solutionRanges'?f.preparedReference:null,
        currentDomain:f.id==='solutionRanges'?f.preparedCandidate:null,
        numericWitness:f.id==='numericIntegrity'?f.proof?.numericWitness:null}))};
  }
};
globalThis.Mathin={...globalThis.Matchin,Editor:FieldsEditor,Assembler:dotchin.Assembler,registry:dotchinRegistry,
  buildExpressionTree:projectDotchin,characters:dotchin.characters,walk:dotchin.walk,nodeText:dotchin.nodeText,normalizeDimension:dotchin.normalizeDimension};
module_fis_data.store.load();
createField(Math.max(20,window.innerWidth*.055),Math.max(40,window.innerHeight*.16),true).focus();
return {};
})();
})();
