// Extracted from supplied Dotchin (6).html: model, assembly laws, static MatchinML projection.
const MatchinML = (()=>{
'use strict';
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
      if (!variableNode.meta.indexed && symbol && (signature?.arity||variableNode.meta.awaitingName)) add('variable.call', variableNode, 'argument_list', '(', c => c === '(', t => this.startCall(f, variableNode, t));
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
      if (this.argumentCapacity(list) && (!f.expecting || list.meta.spatial && f.target === f.root.parts[0] && f.target?.hole || (signatureOf(R,list.meta.function)?.lanes?.upper!=null||list.meta.detached||list.meta.awaitingName)&&f.replayDomainBoundary))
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
    if(list.meta.detached||list.meta.awaitingName&&!signatureOf(this.R,fn.meta.symbol))return false;
    const name = children(fn).find(n => n.kind === 'function_name');
    const signature = this.R.functions[fn.meta.symbol];
    const count = children(list).length;
    if (signature && (count < (signature.minArity ?? signature.arity) || count > signature.arity) || list.meta.spatial && argumentSlots(list).some(part => part.hole)) return false;
    const power = frame?.power;
    if (power?.parts.at(-1) === list) {
      if (!list.meta.closed || !children(list).every(child => this.complete(child))) return false;
      for (const token of name.parts) this.token(token, name, 'name');
      power.parts.pop();
      power.parts[0] = fn;
      power.meta.powerOfFunction = true;
    }
    if(signature?.defaults) fn.meta.defaultArguments=Object.fromEntries(Object.entries(signature.defaults).filter(([i])=>Number(i)>=count));
    delete list.meta.awaitingName;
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
    if (tokens.length < 2 || !settle && (Object.hasOwn(this.R.functions, symbol)||variable.meta.awaitingName)) return null;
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
    let retainedName=t?.detachedArguments&&t.detachedNameIds?.length?run.findIndex(x=>t.detachedNameIds.includes(x.token.id)):-1;
    if(retainedName<0&&t?.detachedArguments&&t.detachedSymbol){
      const boundary=t.detachedLeft?run.findIndex(x=>x.token.id===t.detachedLeft):-1;
      const available=run.slice(boundary+1).map(x=>x.token.char).join('');
      // A vacant name may grow here, but may not absorb the preceding factor.
      const prefix=functionNames.flatMap(name=>Array.from({length:name.length},(_,i)=>name.slice(0,i+1)))
        .filter(prefix=>available.endsWith(prefix)).sort((a,b)=>b.length-a.length)[0];
      if(prefix)retainedName=run.length-prefix.length;
    }
    const functionMatch = retainedName>=0?run.slice(retainedName).map(x=>x.token.char).join(''):functionNames.filter(name => symbol.endsWith(name)).sort((a,b) => b.length-a.length)[0];
    const functionContinuation = !!nextLetter && functionNames.some(name =>
      name.startsWith(symbol + nextLetter) || functionMatch && name.startsWith(functionMatch + nextLetter));
    const functionCanGrow = functionMatch && functionNames.some(name => name.startsWith(functionMatch) && name.length > functionMatch.length);
    if (functionMatch && (retainedName>=0||!functionContinuation && (force || !functionCanGrow || !!nextLetter))) {
      const start = run.length - [...functionMatch].length;
      const prefix = factors.slice(0, factors.length - run.length + start);
      const chosen = run.slice(start);
      const base = this.make('variable_base', chosen[0].token.id, []);
      const variable = this.make('variable', chosen[0].token.id, [base]);
      for (const token of chosen.map(x => x.token)) base.parts.push(this.token(token, base, 'name'));
      if(retainedName>=0)variable.meta.awaitingName=true;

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
    const awaitingName=!!t.detachedArguments&&!signature;
    const arity = signature?.minArity != null ? null : signature?.arity ?? null;
    const minArity = signature?.minArity ?? arity ?? 1, maxArity = signature?.arity ?? 5;
    const list = this.make('argument_list', t.id, [], { closed: false, arity, minArity, maxArity, function: symbol, registration: 'pending', ...(awaitingName?{awaitingName:true,spatial:true}:{}), ...(t.spatialCause?.role === 'arguments' ? {spatial:true} : {}) }); this.append(t, list, 'open');
    const exp = this.make('expression', `arg:${t.id}`, [hole(t.id)]); list.parts.push(exp);
    const fn = this.make('function', base.parts[0].id, [fname, list], { symbol, arity, minArity, maxArity, generic: !signature&&!awaitingName, registration: 'pending' });
    if (!this.replaceFunctionName(f, variable, fn, reading)) return { reject: 'Не удалось встроить вызов функции' };
    f.last = wrapper || fn;
    const inner = this.math(exp, f, 'arguments', list);
    inner.host = list; inner.published = exp; inner.fn = fn; inner.wrapper = wrapper; inner.power = reading?.power;
    this.stack.push(inner);
  },
startGroup(f, t) {
    if(t.detachedArguments){
      const list=this.make('argument_list',t.id,[],{closed:false,minArity:1,maxArity:5,detached:true,spatial:true});
      this.append(t,list,'open');t.enclosureFamily='arguments';
      const exp=this.make('expression',`arg:${t.id}`,[hole(t.id)]);list.parts.push(exp);
      const name=this.make('function_name',t.detachedAnchor||t.id,[],{symbol:'',registration:'pending'});
      const fn=this.make('function',t.detachedAnchor||t.id,[name,list],{symbol:'',registration:'pending',minArity:1,maxArity:5,awaitingName:true});
      if(!this.placeOperand(f,fn,t.id))return {reject:'Не удалось сохранить ожидающую функцию'};
      const inner=this.math(exp,f,'arguments',list);inner.host=list;inner.published=exp;inner.fn=fn;this.stack.push(inner);return;
    }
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
      case 'index_list': return n.meta.items.every(x => x.ids.length) && !!n.meta.open && !!n.meta.close;
      case 'argument_list': return !n.meta.detached && n.meta.closed && (!n.meta.function || n.meta.registration === 'registered') && kids.length >= (n.meta.minArity ?? n.meta.arity ?? 1) && kids.length <= (n.meta.maxArity ?? n.meta.arity ?? 5) && (n.meta.arity == null || kids.length === n.meta.arity);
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
      if(n.kind==='argument_list'&&(n.meta.detached||n.meta.awaitingName))add('function-name', [], 'Список ожидает имя функции');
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

const sourceSymbols = token => token.integration
  ? token.integration.source.map(part => ({ ...part, integrationOrigin: token.integration.id, integrationAnchor: token.id })) : [token];
const hasSource = (token, id) => sourceSymbols(token).some(part => part.id === id);
function resolveUnitAlias(value, R) {
  if (Object.hasOwn(R.units, value)) return { id: R.units[value], prefix: null };
  const prefixes = Object.keys(R.unitPrefixes || {}).sort((a, b) => b.length - a.length);
  for (const prefix of prefixes) {
    if (!value.startsWith(prefix)) continue;
    const baseAlias = value.slice(prefix.length);
    if (Object.hasOwn(R.units, baseAlias)) return { id: R.units[baseAlias], prefix: R.unitPrefixes[prefix] };
  }
  return null;
}
function unitAliasPrefix(value, R) {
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

const clone=x=>structuredClone(x);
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
    // After an operand, a dual-role sign is a binary boundary, not a prefix.
    return Object.hasOwn(this.R.arithmetic,t.char) || !this.R.blocks.unod.prefix.includes(t.char);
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
    if(t.detachedArguments&&t.char==='('){
      const call=plans.find(p=>p.law==='variable.call'||p.law==='function.power-call');
      if(call)plans=[call];
    }
    if (t.virtual) {
      const plan = plans.find(p => ['group.open', 'group.implicit-open', 'module.open','domain.open'].includes(p.law));
      if (!plan) return { admitted: false };
      const result = plan.apply(t);
      this.syncArgumentScopes();
      return { admitted: !result?.reject && !this.resourceFailure() };
    }
    const leftFrame = frame.waitingClose === t.id;
    if (leftFrame || t.pairedWith || previousRole === 'close' && t.leftStart)
      plans = plans.filter(p => p.role === 'close' && (leftFrame || !t.pairedWith || this.opening(frame) === t.pairedWith));
    if (previousRole === 'open' && (reserved.has(t.id) || context.openWaits?.has(t.id))) plans = plans.filter(p => p.role !== 'close');
    let blockedClose = false;
    plans = plans.filter(p => {
      if (p.role !== 'close') return true;
      const owner = frame;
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
      if (closures.length === 1 && this.opening(frame)) plans = closures;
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
    const level = this.stack.indexOf(frame);
    const pairSide = plan.role === 'close';
    const pairOpen = pairSide ? this.opening(frame) : null;
    const boundary = pairSide ? this.boundaryFrame(frame) : null;
    const leftSide = pairSide && frame.waitingClose === t.id;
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
function signedOperandGroups(builder) {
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

const requiredKinds = ['unod','binod','integer','fractional','periodic','number','variable_base','variable','function_name','function','unit_name','compound_unit','quantity','index_list','argument_list','expression','relation','domain','collection'];
const requiredLimits=['interpretations','symbols','nodes','depth','digits','name','index','members'];
function registryFrom(file){
  const p=file?.dotchin_profile;if(!p)throw Error('Нет dotchin_profile в block_registry.json');
  const r=structuredClone(p);
  r.functions={...(r.functions||{})};
  if(!Object.hasOwn(r.functions,'vec'))r.functions.vec={arity:1};
  for(const k of requiredKinds)if(!Object.hasOwn(r.blocks||{},k))throw Error('В реестре нет блока '+k);
  for(const k of requiredLimits)if(!Number.isSafeInteger(r.limits?.[k])||r.limits[k]<1)throw Error('Некорректный лимит '+k);
  for(const k of ['arithmetic','membership','enclosures','groups','functions','units','unitPrefixes','unitDefinitions','auto','alphabetPatterns'])if(!r[k]||typeof r[k]!=='object')throw Error('Нет данных '+k);
  for(const k of ['comparison','logical','decimal','integrations'])if(!Array.isArray(r[k]))throw Error('Нет массива '+k);
  if(typeof r.implicitMultiplication!=='boolean')throw Error('Нет политики неявного умножения');
  for(const spec of Object.values(r.blocks))if(spec.revise&&spec.revise!=='reviseQuantity')throw Error('Неизвестный обработчик блока');
  r.executor=executor;
  r.alphabets=Object.fromEntries(['digit','letter','index'].map(k=>{if(typeof r.alphabetPatterns[k]!=='string')throw Error('Нет алфавита '+k);const re=new RegExp(r.alphabetPatterns[k],'u');return [k,c=>re.test(c)];}));
  // Executable predicates stay local. IDs and vocabulary come from the external profile.
  const callbacks={
    'unary.plus-minus':{allows:({offers})=>offers.some(o=>o.law==='unary.prefix'&&o.match('+')&&o.match('-'))},
    'arguments.comma-space':{allows:({offers})=>offers.some(o=>o.match(',')&&['number.decimal','arguments.separator'].includes(o.law))},
    'number.closed-integer-period':{allows:({builder,frame,closing})=>builder.periodCandidate(frame,closing),apply:(builder,candidate)=>builder.moveGroupIntoPeriod(candidate)}
  };
  r.integrations=r.integrations.map(rule=>({...rule,...(Object.hasOwn(callbacks,rule.id)?callbacks[rule.id]:{})}));
  return r;
}
// Finite one-shot reconstruction of the source; no editor state is created.
function reconstruct(tokens,R){
  const denied=new Set(),line=tokens.map(t=>t.char).join('');
  const reserved=new Map(tokens.filter(t=>t.pairedWith).map(t=>[t.pairedWith,t.id]));
  for(let pass=0;pass<R.limits.depth;pass++){
    const b=new Assembler(R,'root',denied);let offset=0;
    for(let i=0;i<tokens.length;i++){
      const token=tokens[i],nextToken=tokens[i+1];offset+=token.char.length;
      const step=b.event(token,token.origin||'PASTE',token.cause,{remaining:line.slice(offset),nextToken,nextIsNew:!!nextToken,reserved,leftTried:new Set(),strict:new Set(),openWaits:new Set(),simplifiedArguments:false});
      if(!step.admitted)throw Error('Символ «'+token.char+'»: '+(step.reason||step.entry?.reason||'нет допустимого размещения'));
      if(step.consumed){i++;offset+=nextToken.char.length;}
    }
    b.finalizeTrailingCandidates(true);
    for(const n of walk(b.top.root)){const rule=R.blocks[n.kind].revise;if(rule)b[rule](n,true);}
    const next=b.revisions.filter(x=>!denied.has(x.law+':'+x.id));
    if(next.length){for(const x of next)denied.add(x.law+':'+x.id);continue;}
    if(!b.complete(b.top.root)||b.obligations().length||b.resourceFailure())throw Error(b.resourceFailure()||b.obligations().map(x=>x.reason).join('; ')||'Неполное дерево');
    const placed=[...characters(b.top.root)],raw=b.tokens.flatMap(sourceSymbols);
    if(placed.length!==b.tokens.length||placed.some((t,i)=>t.id!==b.tokens[i].id)||raw.length!==tokens.length||raw.some((t,i)=>t.id!==tokens[i].id))throw Error('Нарушена полнота исходной строки');
    return b;
  }
  throw Error('Исчерпан бюджет реконструкции');
}
// Catalog compatibility: explicit spelling, not symbolic transformation.
const aliases={rho:'ρ',lambda:'λ',mu:'μ',nu:'ν',omega:'ω',phi:'φ',Phi:'Φ',Epsilon:'ε',delta:'Δ',alpha:'α',beta:'β',gamma:'γ'};
function rewriteVectorShorthand(source){
 // A vector suffix belongs to exactly one variable, including its index.
 return source.replace(/(\p{L}\p{M}*)_(\[[^\[\]]+\]|[\p{L}\p{M}]+|[0-9]+)?_/gu,(_,base,index)=>'vec('+base+(index?'_'+index:'')+')');
}
function normalize(source,physics=false){
 let s=String(source).trim();
 if(physics)s=s.replace(/\p{L}+/gu,n=>Object.hasOwn(aliases,n)?aliases[n]:n);
 // Resolve index and vector boundaries before discarding layout whitespace.
 s=rewriteVectorShorthand(s).replace(/_([\p{L}\p{M}]+|[0-9]+)/gu,'_[$1]');
 return s.replace(/\s+/gu,'');
}
function compile(source,R,{physics=false,symbolic=false}={}){
 if(symbolic)R={...R,units:{},unitPrefixes:{},unitDefinitions:{}};
 const text=normalize(source,physics);if(!text)throw Error('Пустая строка');
 if([...text].length>R.limits.symbols)throw Error('Лимит числа символов');
 const tokens=Array.from(text,(char,i)=>({id:'s'+(i+1),char,origin:'PASTE'}));
 let b=reconstruct(tokens,R);
 const grouped=signedOperandGroups(b);
 if(grouped.added.size){if(grouped.tokens.flatMap(sourceSymbols).length>R.limits.symbols)throw Error('Лимит числа символов с автоскобками');b=reconstruct(grouped.tokens.flatMap(sourceSymbols),R);}
 const tree=b.top.root,entries=[...characters(tree)],ranges=new Map();let offset=0;
 const map=entries.map(t=>{const start=offset;offset+=t.char.length;return {...t,start,end:offset,draft:false};});
 const byId=new Map(map.map(t=>[t.id,t]));for(const n of walk(tree)){const ids=[...characters(n)].map(t=>t.id);const members=ids.map(id=>byId.get(id)).filter(Boolean);ranges.set(n.id,{ids,start:members[0]?.start??0,end:members.at(-1)?.end??0});}
 return {registry:R,tree,entries,map,ranges,text:entries.map(t=>t.char).join(''),states:{symbols:map.map(t=>({id:t.id,state:'chill'})),blocks:[...walk(tree)].map(n=>({id:n.id,state:'chill'}))},drafts:[],fractionShells:false,caret:offset,source,normalized:text};
}
function outerNegationBody(source,physics=false){
 const s=normalize(source,physics);
 if(!s.startsWith('¬(')||!s.endsWith(')'))return null;
 let depth=0;
 for(let i=1;i<s.length;i++){
   const c=s[i];
   if(c==='(')depth++;
   else if(c===')')depth--;
   if(depth===0)return i===s.length-1?s.slice(2,-1):null;
   if(depth<0)return null;
 }
 return null;
}
const MATH='http://www.w3.org/1998/Math/MathML';
const math=(tag,...children)=>{const n=document.createElementNS(MATH,tag);for(const c of children)if(c)n.append(c);return n;};
const rect=n=>n.getBoundingClientRect();
function presentDotchin(field,v){
function authoredMixedJoin(group,complete){
  if(group?.kind!=='expression'||!group.meta.grouped||!group.meta.closed||!complete(group))return null;
  const [open,sum,close]=group.parts;
  if(group.parts.length!==3||open?.char!=='('||close?.char!==')'||open.autoGroup||close.autoGroup||close.pairedWith!==open.id)return null;
  if(sum?.kind!=='binod'||sum.meta.operator!=='+'||sum.parts.length!==3)return null;
  const [whole,join,right]=sum.parts;
  if(!isNode(whole)||join?.char!=='+'||join.role!=='operator'||join.mixedJoin)return null;
  // Only the executor's fraction shell is transparent here. An extra
  // authored group around the right operand is not silently discarded.
  const fraction=right?.kind==='expression'&&right.parts[0]?.autoGroup?.kind==='fraction-shell'
    ? right.parts.filter(isNode)[0]:right;
  return fraction?.kind==='binod'&&['/','÷'].includes(fraction.meta.operator)&&complete(fraction)?join:null;
}
  const states=new Map(v.states.symbols.map(s=>[s.id,s.state]));
  const memberships=new Map();
  function groups(n,path){if(!isNode(n))return;const scope=n.meta.grouped?[...path,n.id]:path;for(const p of n.parts){if(isNode(p))groups(p,n.kind==="binod"&&["/","÷","^"].includes(n.meta.operator)?[...scope,p.id]:scope);else if(p.char)memberships.set(p.id,scope.join("/"));}}
  groups(v.tree,[]);
  const maps=new Map(v.map.map(t=>[t.id,t])),units=[],zones=[];
  const root=v.tree;
  const completed=new Set(v.states.blocks.filter(b=>b.state==='chill').map(b=>b.id));
  const foldedJoins=new Set(),foldedGroups=new Set();
  const collectMixed=n=>{
    const join=authoredMixedJoin(n,b=>completed.has(b.id));
    if(join){foldedJoins.add(join.id);foldedGroups.add(n.id);}
    for(const child of n.parts.filter(isNode))collectMixed(child);
  };
  collectMixed(root);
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
    if((kind==='glyph'&&(dom.localName!=='mspace'||dom.hasAttribute('data-fence')))||kind==='fraction'){
      dom.setAttribute('data-motion-id',ms.map(m=>m.id).join(','));
      const auto=ms.some(m=>m.origin==='AUTO'),waiting=ms.some(m=>states.get(m.id)==='draft');
      if(auto)dom.setAttribute('data-auto','');
      dom.setAttribute('data-state',waiting?'waiting':auto?'prepared':'complete');
      dom.setAttribute('data-membership',memberships.get(ms[0].id)||'');
    }
if(ms.some(m=>m.draft))dom.classList.add('is-draft');
    units.push({key,dom,kind,start:ms[0].start,end:ms.at(-1).end,...details});return dom;
  };
  const fence=(text,role='')=>{
    const n=math('mspace');n.setAttribute('data-fence',text);n.setAttribute('data-fence-role',role);
    n.classList.add('fence-glyph');n.setAttribute('width','0.32em');n.setAttribute('height','0px');n.setAttribute('depth','0px');return n;
  };
  const defaultDegree=(value=2)=>{if(String(value)==='2')return null;const n=math('mn');n.textContent=String(value);n.setAttribute('opacity','0.4');n.setAttribute('data-default-degree','');return n;};
  const radical=(body,degree=defaultDegree())=>{
    const probe=math('mspace');probe.setAttribute('width','0px');probe.setAttribute('height','0px');probe.setAttribute('depth','0px');probe.setAttribute('data-axis-probe','');
    const pad=math('mpadded',math('mrow',body,probe)),root=math(degree?'mroot':'msqrt',pad,...(degree?[degree]:[]));
    root.classList.add('enclosure-root');
    return {root,wrapper:math('mpadded',root),pad};
  };
  const accent=(body,mark)=>{
    const over=math('mo');
    over.textContent=mark;
    over.setAttribute('stretchy','true');
    over.setAttribute('lspace','0');
    over.setAttribute('rspace','0');
    const out=math('mover',body,over);
    out.setAttribute('accent','true');
    return out;
  };
  const glyph=(parts,tag='mo',text=null)=>{
    const visible=parts.filter(t=>maps.has(t.id));if(!visible.length)return null;
    if(visible.length===1&&(visible[0].mixedJoin||foldedJoins.has(visible[0].id))){
      const gap=math('mspace');gap.setAttribute('width','0.12em');gap.setAttribute('data-mixed-join','');if(foldedJoins.has(visible[0].id))gap.setAttribute('data-authored-mixed-join','');return attach(gap,visible);
    }
    const n=math(tag);n.textContent=text??visible.map(t=>(tag==='mn'?({'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9'})[t.char]:null)??({'*':'·','-':'−','⁻':'−','⁺':'+'}[t.char]||t.char)).join('');
    if(tag==='mi')n.setAttribute('mathvariant','normal');
    if(tag==='mo'&&(/^[()\[\]{}]$/.test(n.textContent)||/^[|‖]$/.test(n.textContent)&&visible.some(t=>t.role==='open'||t.role==='close')))
      return attach(fence(n.textContent,visible[0].role),visible);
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
    const args=argumentSlots(list), lanes=v.registry.functions.log.lanes;const basePart=args[lanes.lower],argPart=args[lanes.center];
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
      opening.setAttribute('data-fence-role','open');
    }
    const result=math('mrow',head,opening,body,close&&separator?glyph([close]):null);
    return result;
  };

  const divisionToken=t=>isToken(t)&&t.role==='operator'&&['/','÷'].includes(t.char);
  const fractionNode=n=>n?.kind==='binod'&&divisionToken(n.parts.at(-2));
  function hideRoundGroup(group,slot,outer=slot){
    if(!group?.meta?.grouped||!group.meta.closed)return;
    const open=group.parts.find(t=>t.role==='open'),close=group.parts.findLast(t=>t.role==='close');
    if(open?.char!=='('||close?.char!==')')return;
    for(const t of [open,close]){
      const u=units.find(u=>u.key==='glyph:'+t.id);
      if(u){u.dom.classList.add('zone-fence');u.zoneSlot=slot;u.zoneEdge=t.role;u.zoneOuter=outer;}
    }
  }
  // The executor keeps same-priority operations as a flat left-associative
  // BINOD. Project every division as a genuine mfrac, including intermediate
  // fractions, without inventing tokens or changing the tree.
  function productChain(n){
    let left=child(n.parts[0],n.id),leftNode=n.parts[0];
    for(let i=1;i<n.parts.length;i+=2){
      const op=n.parts[i],rightNode=n.parts[i+1],right=child(rightNode,n.id,maps.get(op.id)?.end);
      if(divisionToken(op)){
        const out=math('mfrac',left,right),operator=maps.get(op.id),lowerRange=v.ranges.get(rightNode?.id);
        hideRoundGroup(leftNode,left,out);hideRoundGroup(rightNode,right,out);
        for(const [group,slot,role,end] of [[leftNode,left,'numerator',operator?.start],[rightNode,right,'denominator',lowerRange?.end??operator?.end]]){
          const close=group?.meta?.grouped&&group.parts.findLast(t=>t.role==='close');
          zones.push({slot,outer:out,main:left,owner:n.id,node:group?.id,operator:op.id,
            end:maps.get(close?.id)?.start??end,outerEnd:lowerRange?.end??operator?.end,role,fraction:true});
        }
        left=syntax(out,[op],'fraction',{before:left,after:right});
      }else left=math('mrow',left,glyph([op]),right);
      leftNode=null;
    }
    return left;
  }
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
        if(scalar?.kind==='binod'&&scalar.meta.operatorKey!=='^'&&n.meta.expanded){const l=fence('(','open'),r=fence(')','close');return math('mrow',l,value,r,gap,dimension);}
        return math('mrow',value,gap,dimension);
      }
      case 'variable_base':case 'function_name':return content(tokens('name'),'mi');
      case 'periodic':return row(parts,n.id);
      case 'variable':{
        if(children.length!==2)return row(parts,n.id);
        const base=child(children[0],n.id),index=child(children[1],n.id),out=math('msub',base,index);
        for(const u of units)if(u.zoneSlot===index)u.zoneOuter=out;
        syntax(out,children[1].parts.filter(p=>isToken(p)&&p.role==='base_separator'),'join',{before:base,after:index});return out;
      }
      case 'index_list':{
        const members=parts.filter(p=>!isToken(p)||p.role!=='base_separator');
        const visible=members.filter(p=>!isToken(p)||!['open','close'].includes(p.role));
        const last=visible.at(-1),needsHole=!last||isToken(last)&&last.role==='separator';
        if(needsHole){
          const at=members.findIndex(p=>isToken(p)&&p.role==='close');
          members.splice(at<0?members.length:at,0,{hole:true,id:'index-vacancy:'+n.id.replaceAll(':','_')});
        }
        const out=row(members,n.id);
        for(const t of [...tokens('open'),...tokens('close')]){
          const u=units.find(u=>u.key==='glyph:'+t.id);
          if(u){u.dom.classList.add('zone-fence');u.zoneSlot=out;u.zoneEdge=t.role;}
        }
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
        if(n.parts.length>3&&n.parts.length%2===1&&n.parts.some(divisionToken)&&n.parts.every((p,i)=>i%2===0?isNode(p)||p?.hole:isToken(p)&&p.role==='operator'&&['*','×','·','/','÷'].includes(p.char)))return productChain(n);
        if(children.length===2&&(['/','÷'].includes(op)||op==='^')){
          let left=child(children[0],n.id,extent(children[0])?.[0]);const right=child(children[1],n.id,maps.get(operator[0]?.id)?.end);
          if(op==='^'&&(fractionNode(children[0])||children[0]?.kind==='function'&&['root','sqrt'].includes(children[0].meta.symbol)||(n.meta.derived||children[0]?.meta.derived)&&['binod','unod','quantity'].includes(children[0]?.kind))){const l=fence('(','open'),r=fence(')','close');left=math('mrow',l,left,r);}
          const slots=op==='^'?[[children[1],right]]:[[children[0],left],[children[1],right]];
          for(const [group,slot] of slots){
            if(!v.fractionShells||op==='^'||group?.parts?.[0]?.autoGroup?.mandatory)hideRoundGroup(group,slot);
          }
          const wrapped=children[0], call=wrapped.kind==='function'?wrapped:
            wrapped.meta.grouped && wrapped.parts.filter(isNode).length===1?wrapped.parts.find(isNode):null;
          const addZones = (outer,main=left) => {
            const outerRange=v.ranges.get(n.id);
            for(const [group,slot] of slots){
              const slotRange=v.ranges.get(group.id);
              if(!slotRange?.ids.length || !outerRange?.ids.length)continue;
              const close=group.meta.grouped&&group.parts.findLast(t=>t.role==='close');
              zones.push({slot,outer,main,owner:n.id,node:group.id,operator:operator[0]?.id,end:maps.get(close?.id)?.start??slotRange.end,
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
        if(n.meta.implicit&&n.meta.operator==='*'&&children.length>=2&&!operator.length&&v.showImplicitProducts){
          return math('mrow',...children.flatMap((p,i)=>{
            const factor=child(p,n.id);
            if(!i)return [factor];
            const dot=math('mo');dot.textContent='·';dot.setAttribute('data-implicit-product','');
            return [dot,factor];
          }));
        }
        if(n.meta.implicit&&children.length===2&&!operator.length)return math('mrow',child(children[0],n.id),child(children[1],n.id));
        if(n.meta.derived&&children.length===2&&operator.length){const values=children.map(c=>{const dom=child(c,n.id);if(c.kind==='binod'&&(c.meta.priority||0)<(n.meta.priority||0)){const l=fence('(','open'),r=fence(')','close');return math('mrow',l,dom,r);}return dom;});return math('mrow',values[0],glyph(operator),values[1]);}
        return row(parts,n.id);
      }
      case 'relation':return math('mrow',child(children[0],n.id),glyph(tokens('comparison'),'mo',n.meta.comparison),child(children[1],n.id));
      case 'domain':{
        const out=n.meta.mode==='named'?glyph(tokens('name'),'mi',n.meta.set):row(parts,n.id);
        out.setAttribute('data-domain-mode',n.meta.mode);
        return out;
      }
      case 'unod':{
        const operatorChar=tokens('operator')[0]?.char;
        if(n.meta.position==='prefix'&&operatorChar==='√'){
          const body=child(children[0],n.id,maps.get(tokens('operator')[0].id)?.end),degree=defaultDegree(),{root:out,wrapper}=radical(body,degree);
          syntax(out,tokens('operator'),'prefix',{body,implicitDegree:degree,rootRange:ranges.get(n.id)});zones.push({slot:body,outer:out,main:body,owner:n.id,node:children[0]?.id,role:'argument'});if(degree)zones.push({slot:degree,outer:out,main:body,owner:n.id,role:'degree'});return wrapper;
        }
        if(n.meta.position==='prefix'&&operatorChar==='¬'&&children.length===1){
          const operandNode=children[0],body=child(operandNode,n.id,maps.get(tokens('operator')[0]?.id)?.end),out=accent(body,'‾');
          hideRoundGroup(operandNode,body,out);
          syntax(out,tokens('operator'),'prefix',{body,outer:out});
          return out;
        }
        return row(parts,n.id);
      }
      case 'function':{
        const name=children.find(p=>p.kind==='function_name'),list=children.find(p=>p.kind==='argument_list');
        const label=name?.parts.filter(isToken).map(t=>t.char).join(''),args=list?.parts.filter(p=>isNode(p)||p?.hole)||[];
        const open=list?.parts.filter(p=>isToken(p)&&p.role==='open')||[],close=list?.parts.filter(p=>isToken(p)&&p.role==='close')||[],sep=list?.parts.filter(p=>isToken(p)&&p.role==='separator')||[];
        if(['root','sqrt'].includes(label)&&args.length>=1&&args.length<=2){
          const spec=v.registry.functions[label],body=child(args[spec.lanes.center],list.id,maps.get(open[0]?.id)?.end);
          const degreePart=args[spec.lanes.upper];
          // Static projection only: an explicit literal 2 and a registered default 2 are square roots. The source AST is unchanged.
          const degree=degreePart&&!degreePart.hole?(degreePart.kind==='number'&&nodeText(degreePart)==='2'?null:child(degreePart,list.id,maps.get(sep[0]?.id)?.end)):defaultDegree(spec.defaults?.[spec.lanes.upper]);
          const {root:out,wrapper}=radical(body,degree);
          syntax(out,[...name.parts,...open],'prefix',{body,implicitDegree:degree?.hasAttribute('data-default-degree')?degree:null,rootRange:ranges.get(n.id)});syntax(out,close,'close',{body,outer:out});
          if(sep.length&&degree)syntax(degree,sep,'degree-separator',{before:body,after:degree});
          zones.push({slot:body,outer:out,main:body,owner:n.id,node:args[0]?.id,role:'argument'});
          if(degree)zones.push({slot:degree,outer:out,main:body,owner:n.id,node:args[1]?.id,role:'degree'});
          return wrapper;
        }
        if(label==='vec'&&list&&args.length===1){
          const target=args[0],body=child(target,list.id,maps.get(open[0]?.id)?.end);
          // Preserve the indexed variable as one component; accent only its base.
          let out;
          if(target?.kind==='variable'&&target.meta.indexed&&body.localName==='msub'){
            const base=body.firstElementChild;
            const arrow=math('mo');arrow.textContent='→';arrow.setAttribute('stretchy','true');arrow.setAttribute('lspace','0');arrow.setAttribute('rspace','0');
            const over=math('mover');over.setAttribute('accent','true');
            body.replaceChild(over,base);over.append(base,arrow);out=body;
          }else out=accent(body,'→');
          hideRoundGroup(target,body,out);
          syntax(out,[...name.parts,...open,...close],'prefix',{body,outer:out});
          return out;
        }
        if(label==='log'&&list&&args.length)
          return logarithm(child(name,n.id),list);
        return row(parts,n.id);
      }
      default:return row(parts,n.id);
    }
  }
  const result=math('math');result.setAttribute('display','inline');result.setAttribute('displaystyle','true');result.setAttribute('aria-hidden','true');
  if(!v.text){const placeholder=math('mtext');placeholder.textContent='Введите выражение';placeholder.classList.add('placeholder');result.append(placeholder);}
  else result.append(node(root));
  // An authored round group containing just a fraction needs no visual
  // parentheses unless it is the base of a power. Its source pair survives.
  const scan=(n,parent=null)=>{
    if(!isNode(n))return;
    const operands=n.parts.filter(isNode);
    const powerBase=parent?.kind==='binod'&&parent.meta.operator==='^'&&parent.parts[0]===n;
    const mixed=foldedGroups.has(n.id)||n.parts[0]?.autoGroup?.kind==='mixed-number'&&operands.length===1&&operands[0].parts.some(t=>t.mixedJoin);
    if(n.kind==='expression'&&n.meta.grouped&&operands.length===1&&!powerBase&&(mixed||fractionNode(operands[0])&&(!v.fractionShells||n.parts[0]?.autoGroup?.kind==='fraction-shell'))){
      const slot=[...result.querySelectorAll('[data-block]')].find(el=>el.getAttribute('data-block')===operands[0].id);
      if(slot)hideRoundGroup(n,slot,slot);
    }
    for(const p of operands)scan(p,n);
  };
  scan(root);
  return {dom:result,units,zones};
}
function enclosureMetrics(axis,top,bottom,em,stacked=false){
  const step=em*.14,minimum=em*.56,pad=em*.055;
  const snap=n=>Math.ceil(Math.max(0,n-minimum)/step-1e-8)*step+minimum;
  let up=snap(axis-top+pad),down=snap(bottom-axis+pad);
  if(!stacked)up=down=Math.max(up,down);
  return {axis,top:axis-up,bottom:axis+down,height:up+down,up,down};
}
function visibleFence(n){return n?.hasAttribute?.('data-fence')&&!n.classList.contains('zone-fence');}
function enclosureAxis(n){
  if(!n||visibleFence(n)||n.localName==='mspace')return null;
  if(n.localName==='mfrac'&&n.firstElementChild&&n.lastElementChild){
    const a=rect(n.firstElementChild),b=rect(n.lastElementChild);
    return {axis:(a.bottom+b.top)/2,stacked:true};
  }
  if(['msub','msup','msubsup','mroot','msqrt','mover'].includes(n.localName))return enclosureAxis(n.firstElementChild);
  if(['mi','mn','mo','mtext'].includes(n.localName)){
    const r=rect(n);return r.height?{axis:(r.top+r.bottom)/2,stacked:false}:null;
  }
  const axes=[...n.children||[]].map(enclosureAxis).filter(Boolean);
  return axes.find(a=>a.stacked)||axes[0]||null;
}
function enclosureFor(nodes,em,axisHint=null){
  const content=nodes.filter(n=>!visibleFence(n)&&!n.classList?.contains('zone-fence'));
  const axes=content.map(enclosureAxis).filter(Boolean),a=axes.find(x=>x.stacked)||axes[0];
  const axis=a?.stacked?a.axis:axisHint??a?.axis??0;
  // Only structures can expand the nominal register. Ordinary glyphs cannot.
  const structural=content.filter(n=>n.matches?.('mfrac,msup,msub,msubsup,mroot,msqrt,mover,mpadded')||
    n.querySelector?.('mfrac,msup,msub,msubsup,mroot,msqrt,mover,[data-fence]'));
  const extent=structural.map(rect).filter(r=>r.height>0);
  const top=Math.min(axis-em*.45,...extent.map(r=>r.top));
  const bottom=Math.max(axis+em*.45,...extent.map(r=>r.bottom));
  return enclosureMetrics(axis,top,bottom,em,!!a?.stacked);
}
// Radicals share the quantized structural register of paired fences.
// Only their roof has an additional clearance; no glyph-dependent padding.
function radicalMetrics(body,em,baseline){
  const m=enclosureFor([body],em,baseline-em*.25),roofGap=em*.10;
  const top=m.top-roofGap,bottom=m.bottom;
  return {...m,top,bottom,height:bottom-top,roofGap,above:baseline-top,below:bottom-baseline};
}
function fenceSide(n,stack){
  const t=n.getAttribute('data-fence'),role=n.getAttribute('data-fence-role');
  if(role==='open'||role==='close')return role;
  if('([{'.includes(t))return 'open';
  if(')]}'.includes(t))return 'close';
  return stack.at(-1)?.getAttribute('data-fence')===t?'close':'open';
}
function fencePairs(children){
  const stack=[],pairs=[];
  const compatible=(a,b)=>a==='('&&[')',']'].includes(b)||a==='['&&[')',']'].includes(b)||({'{':'}','|':'|','‖':'‖'})[a]===b;
  children.forEach((n,i)=>{
    if(!visibleFence(n))return;
    if(fenceSide(n,stack.map(x=>x.n))==='open'){stack.push({n,i});return;}
    const last=stack.at(-1);
    if(last&&compatible(last.n.getAttribute('data-fence'),n.getAttribute('data-fence'))){
      stack.pop();pairs.push({left:last.n,right:n,body:children.slice(last.i+1,i)});
    }else pairs.push({left:null,right:n,body:children.slice(0,i)});
  });
  for(const a of stack.reverse())pairs.push({left:a.n,right:null,body:children.slice(a.i+1)});
  return pairs;
}
function enclosureSnapshot(field){
  return new Map((field.enclosureInk||[]).map(o=>[o.key,rect(o.svg)]));
}
function fencePath(t,w,h){
  const a=w*.22,b=w*.78,m=h/2,k=Math.min(h*.18,w*.8);
  if(t==='|')return 'M '+w/2+' 1 V '+(h-1);
  if(t==='‖')return 'M '+w*.33+' 1 V '+(h-1)+' M '+w*.67+' 1 V '+(h-1);
  if(t==='['||t===']'){const x=t==='['?a:b,y=t==='['?b:a;return 'M '+y+' 1 H '+x+' V '+(h-1)+' H '+y;}
  if(t==='{'||t==='}'){const x=t==='{'?b:a,y=t==='{'?a:b;return 'M '+x+' 1 Q '+y+' 1 '+y+' '+k+' V '+(m-k)+' Q '+y+' '+m+' '+(w-x)+' '+m+' Q '+y+' '+m+' '+y+' '+(m+k)+' V '+(h-k)+' Q '+y+' '+(h-1)+' '+x+' '+(h-1);}
  const x=t==='('?b:a,y=t==='('?a:b;
  return 'M '+x+' 1 C '+y+' '+(h*.20)+' '+y+' '+(h*.80)+' '+x+' '+(h-1);
}
function enclosureKey(n,part){
  const id=n.getAttribute('data-motion-id')||n.getAttribute('data-unit');
  if(id)return id+':'+part;
  const owner=n.closest('[data-block]')?.getAttribute('data-block')||'root';
  return owner+':'+part+':'+[...n.parentElement.children].indexOf(n)+':'+(n.getAttribute('data-fence')||n.localName);
}
function paintEnclosureInk(field){for(const o of field.enclosureInk||[])o.svg.style.color='var(--ink)';}
const nativeFenceOriginals=new WeakMap();
function mobileMath(){return matchMedia('(max-width: 600px), (pointer: coarse)').matches;}
function prepareNativeEnclosures(formula,root,native){
  formula.classList.toggle('native-enclosures',native);
  for(const node of [...root.querySelectorAll('[data-fence]')]){
    if(node.classList.contains('zone-fence'))continue;
    if(native&&node.localName==='mspace'){
      const mo=math('mo');for(const a of node.attributes)if(!['width','height','depth'].includes(a.name))mo.setAttribute(a.name,a.value);
      mo.textContent=node.getAttribute('data-fence');mo.setAttribute('stretchy','true');mo.setAttribute('symmetric','true');mo.setAttribute('fence','true');mo.setAttribute('lspace','0');mo.setAttribute('rspace','0');nativeFenceOriginals.set(mo,node);node.replaceWith(mo);
    }else if(!native&&nativeFenceOriginals.has(node))node.replaceWith(nativeFenceOriginals.get(node));
  }
  if(native)for(const n of root.querySelectorAll('.enclosure-root')){
    n.style.removeProperty('--degree-shift');for(const a of ['height','depth'])n.firstElementChild.removeAttribute(a);
    for(const a of ['width','lspace','height','depth'])n.parentElement.removeAttribute(a);
  }
}
function settleEnclosures(field,before=null){
  const formula=field.formula,root=formula.querySelector('math');if(!root||!formula.getClientRects().length)return;
  const native=mobileMath();prepareNativeEnclosures(formula,root,native);
  if(native){for(const ink of formula.querySelectorAll('.enclosure-ink'))ink.remove();return;}

  for(const o of field.enclosureInk||[])o.svg.remove();
  field.enclosureInk=[];
  for(const n of root.querySelectorAll('[data-fence]')){
    n.setAttribute('height','0px');n.setAttribute('depth','0px');
    n.setAttribute('width',n.classList.contains('zone-fence')?'0px':(n.getAttribute('data-fence')==='|'?'0.23em':'0.32em'));
  }
  for(const n of root.querySelectorAll('.enclosure-root')){
    n.style.removeProperty('--degree-shift');
    for(const a of ['height','depth'])n.firstElementChild.removeAttribute(a);
    for(const a of ['width','lspace','height','depth'])n.parentElement.removeAttribute(a);
  }
  const emOf=n=>parseFloat(getComputedStyle(n).fontSize)||parseFloat(getComputedStyle(formula).fontSize)||34;
  // Postorder: nested structure is settled before its enclosing pair.
  const radicals=new Map();
  const visit=n=>{
    for(const child of [...n.children])visit(child);
    if(n.classList.contains('enclosure-root')){
      const pad=n.firstElementChild,row=pad.firstElementChild,body=row.firstElementChild,em=emOf(n);
      const probe=row.lastElementChild,baseline=rect(probe).bottom,m=radicalMetrics(body,em,baseline);
      radicals.set(n,{above:m.above,below:m.below,probe});
      // Absolute ascent/descent, as for the fences, not positive increments
      // on top of a browser's glyph-dependent native MathML box.
      pad.setAttribute('height',Math.max(0,m.above).toFixed(2)+'px');
      pad.setAttribute('depth',Math.max(0,m.below).toFixed(2)+'px');
      if(n.localName==='mroot'){
        // Keep the degree's own structural axis on a single upper track.
        // Native mroot otherwise raises the whole degree when it is a fraction.
        const degree=n.lastElementChild,i=rect(degree),base=rect(probe).bottom;
        const axis=enclosureAxis(degree)?.axis??(i.top+i.bottom)/2;
        const target=base-m.above+m.height*.20;
        n.style.setProperty('--degree-shift',(target-axis).toFixed(2)+'px');
        const d=rect(degree),top=Math.min(base-m.above,d.top),bottom=Math.max(base+m.below,d.bottom);
        // Reserve the actual shifted envelope, not the native high placement.
        n.parentElement.setAttribute('height',Math.max(0,base-top).toFixed(2)+'px');
        n.parentElement.setAttribute('depth',Math.max(0,bottom-base).toFixed(2)+'px');
      }
      const native=rect(n),b=rect(pad),degree=n.localName==='mroot'?rect(n.lastElementChild):null;
      const reserve=Math.max(em*.52,degree?degree.width+em*.20:0),delta=reserve-(b.left-native.left);
      n.parentElement.setAttribute('lspace',delta.toFixed(2)+'px');
      n.parentElement.setAttribute('width',Math.max(0,native.width+delta).toFixed(2)+'px');
      return;
    }
    const pairs=fencePairs([...n.children]);
    for(const pair of pairs){
      const anchor=pair.left||pair.right,em=emOf(anchor),baseline=rect(anchor).bottom;
      const m=enclosureFor(pair.body,em,baseline-em*.25);
      const reservations=[pair.left,pair.right].filter(Boolean).map(f=>({f,base:rect(f).bottom}));
      for(const {f,base} of reservations){
        f.setAttribute('height',Math.max(0,base-m.top).toFixed(2)+'px');
        f.setAttribute('depth',Math.max(0,m.bottom-base).toFixed(2)+'px');
      }
    }
  };
  visit(root);
  const origin=rect(formula),ns='http://www.w3.org/2000/svg';
  function draw(anchor,part,x,y,w,h,d){
    if(w<=0||h<=0)return;
    const svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path'),key=enclosureKey(anchor,part);
    svg.classList.add('enclosure-ink');svg.setAttribute('aria-hidden','true');svg.setAttribute('viewBox','0 0 '+w+' '+h);svg.setAttribute('preserveAspectRatio','none');
    svg.dataset.enclosurePart=part;svg.dataset.enclosureKey=key;
    p.setAttribute('d',d);p.setAttribute('fill','none');p.setAttribute('stroke','currentColor');p.setAttribute('stroke-width','1.65');p.setAttribute('vector-effect','non-scaling-stroke');p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');svg.append(p);
    const target={left:(x-origin.left)+'px',top:(y-origin.top)+'px',width:w+'px',height:h+'px'};
    Object.assign(svg.style,target);formula.append(svg);field.enclosureInk.push({svg,anchor,key});
    const old=before?.get(key);
    if(old&&svg.animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&
       Math.abs(old.height-h)+Math.abs(old.width-w)+Math.abs(old.left-x)+Math.abs(old.top-y)>.6){
      svg.animate([{left:(old.left-origin.left)+'px',top:(old.top-origin.top)+'px',width:old.width+'px',height:old.height+'px'},target],
        {duration:165,easing:'cubic-bezier(.22,.65,.24,1)'});
    }
  }
  for(const n of root.querySelectorAll('[data-fence]')){
    if(!visibleFence(n))continue;
    const r=rect(n);draw(n,'fence',r.left,r.top,r.width,r.height,fencePath(n.getAttribute('data-fence'),r.width,r.height));
  }
  for(const n of root.querySelectorAll('.enclosure-root')){
    const metric=radicals.get(n);if(!metric)continue;
    const b=rect(n.firstElementChild),em=emOf(n),w=em*.49,baseline=rect(metric.probe).bottom;
    const y=baseline-metric.above,h=metric.above+metric.below;
    const x=b.left-w,hook='M 1 '+(h*.67)+' L '+(w*.22)+' '+(h*.61)+' L '+(w*.42)+' '+(h-1)+' L '+(w-1)+' 1';
    draw(n,'root-hook',x,y,w,h,hook);
    const bar=b.width+1;draw(n,'root-bar',b.left-1,y,bar,2,'M 0 1 H '+bar);
  }
  paintEnclosureInk(field);
}

// ── Места каретки ─────────────────────────────────────────────────────────────
// Текстовая позиция — это промежуток между символами. На экране у одного промежутка
// может быть несколько допустимых «мест» (конец знаменателя и точка после дроби на
// строке; начало числителя и точка после «+»). Раньше выбор между ними делал
// жёсткий приоритет и сбрасывался при каждой правке, отсюда прыжки.

function parts(source){let depth=0;const out=[];let start=0;for(let i=0;i<source.length;i++){const c=source[i];if('([{'.includes(c))depth++;else if(')]}'.includes(c))depth--;else if(depth===0&&['⇔','⇒'].includes(c)){out.push({text:source.slice(start,i)}, {arrow:c});start=i+1;}}out.push({text:source.slice(start)});return out;}
function render(source,R,{physics=false,meta=false,symbolic=false,showImplicitProducts=false}={}){
 const container=document.createElement('span');container.className='matchin-line';
 for(const part of meta?parts(source):[{text:source}]){
   if(part.arrow){const arrow=document.createElement('span');arrow.className='matchin-arrow';arrow.textContent=part.arrow;container.append(arrow);continue;}
   let v;
   try{v=compile(part.text,R,{physics,symbolic});}
   catch(error){
     const inner=outerNegationBody(part.text,physics);
     if(!inner)throw error;
     v=compile(inner,R,{physics,symbolic});v.showImplicitProducts=showImplicitProducts;
     const formula=document.createElement('span');formula.className='formula';formula.setAttribute('aria-label',part.text.trim());
     const result=presentDotchin(null,v);result.dom.removeAttribute('aria-hidden');
     const over=math('mo');over.textContent='‾';over.setAttribute('stretchy','true');over.setAttribute('lspace','0');over.setAttribute('rspace','0');
     const core=result.dom.firstElementChild, mover=math('mover',core,over);mover.setAttribute('accent','true');result.dom.replaceChildren(mover);
     formula.append(result.dom);container.append(formula);continue;
   }
   const formula=document.createElement('span');formula.className='formula';formula.setAttribute('aria-label',part.text.trim());v.showImplicitProducts=showImplicitProducts;const result=presentDotchin(null,v);result.dom.removeAttribute('aria-hidden');formula.append(result.dom);
   if(physics&&symbolic){const byBlock=new Map([...result.dom.querySelectorAll('[data-block]')].map(e=>[e.getAttribute('data-block'),e]));for(const n of walk(v.tree)){if(n.kind==='variable'||n.kind==='function'&&n.meta.symbol==='vec'){const el=byBlock.get(n.id);if(el)el.setAttribute('data-component-symbol',nodeText(n));}}}
   container.append(formula);
 }
 return container;
}
function settle(container){for(const formula of container.querySelectorAll('.formula'))settleEnclosures({formula});}
return Object.freeze({registryFrom,normalize,compile,parts,render,settle});
})();
