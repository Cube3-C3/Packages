'use strict';

const dotchinCore=(()=>{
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
const statementOperators = R => [...R.comparison,R.membership.operator,...R.logical];
const vacantOperand = f => f.expecting && f.target?.hole && !f.exp.parts.includes(f.target);
const divisionSign = t => t?.role === 'operator' && ['/', '÷'].includes(t.char);
const productNode = n => n?.kind === 'binod' && ['*','×','·',':','/','÷'].includes(n.meta.operator);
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
    // Degree is a registered unit prefix and cannot be a variable leaf.
    if (!f.expecting && last && !activeUnit) {
      add('unit.degree-suffix', last, 'unit_name', '°',
        c => c === '°' && this.unitPrefix(c) && this.quantityScalar(last) && this.complete(last), t => {
        const unit = this.make('unit_name', t.id, [], {registration:'pending'});
        this.append(t, unit, 'name');
        const quantity = this.make('quantity', t.id, [last, unit], {registration:'pending',scalarKind:last.kind});
        if (!this.replace(f.exp, last, quantity)) return {reject:'Не найден операнд единицы'};
        f.last = quantity;
      });
    }
    const waitingDegree = activeUnit && nodeText(activeUnit).startsWith('°') && !this.complete(activeUnit);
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
        if (last.kind === 'quantity' && last.parts.includes(activeUnit)) last.meta.registration = activeUnit.meta.registration;
      });
    }
    if (waitingDegree) return out.filter(plan => plan.law === 'unit.fill');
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
        c => R.alphabets.letter(c) || powered.power.parts[2]?.meta?.grouped && R.alphabets.digit(c), t => this.startImplicitCall(f, name, t, powered));
      add('function.compact-open', name, 'argument', 'начало списка',
        c => explicitArgumentStart(c) || signature.arity > 1 &&
          (R.alphabets.letter(c) || powered.power.parts[2]?.meta?.grouped && R.alphabets.digit(c)), (t, context) => this.startCompactList(f, name, t, context, powered));
    }
    if (f.expecting) {
      const dimensionLink = this.binaryForTarget(f);
      const slot = dimensionLink?.parts.indexOf(f.target) ?? -1;
      const dimensionLeft = dimensionLink?.parts[slot - 2];
      const operator = dimensionLink?.parts[slot - 1];
      // A bare unit continuation needs an adjacent dimensional operand.
      const dimensionOwner = dimensionLeft?.kind === 'quantity' ||
        ['unit_name', 'compound_unit'].includes(dimensionLeft?.kind);
      if (dimensionOwner && ['*', '/', ':'].includes(operator?.char) && this.permit('unit.continuation', operator)) {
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
    }
    // A vacant arithmetic child keeps its own draft. A statement link
    // starts a sibling expression and cannot supply that child's operand.
    const vacant=vacantOperand(f);
    if(this.relationAllowed(f)&&(!f.expecting||vacant)){
      if(!f.membershipLeft&&last?.kind!=='collection'&&!f.relation?.meta.comparison)
        add('relation.link',f.relation||f.exp,'comparison',R.comparison.join(' '),c=>R.comparison.includes(c),t=>this.comparison(f,t));
      if(f.relation?.meta.comparison&&(vacant||this.complete(f.relation))||last?.kind==='collection'&&this.complete(last))
        add('collection.link',f.collection||prospective('collection'),'logical',R.logical.join(' '),c=>R.logical.includes(c),t=>this.logical(f,t));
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
      if ((ready || empty && f.replayDomainBoundary || f.replayOwnSeparator) && this.argumentCapacity(list))
        add('domain.separator',list,'separator',config.separator,comma,t => this.nextArgument(f,t));
      else if (ready) deny(comma,'Превышено максимальное число аргументов ОДЗ',list,'REJECT_LIMIT');
      const close = c => domainPair(this.R,list.meta.openGlyph,c);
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
    if(vacantOperand(f)){link(f.membershipLeft);return;}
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
        if (statementOperators(this.R).includes(c)) return false;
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
    // A list may still reference the variable replaced by this product.
    this.syncArgumentScopes();
    f.last = factors.at(-1);
    return f.last;
  },
  finalizeTrailingCandidates(settle = false) {
    const f = this.frame;
    if (f) this.extractMaximalCandidate(f, null, {}, true);
    if (f?.last?.kind === 'quantity') {
      const unit = children(f.last).find(n => n.kind === 'unit_name');
      if (unit && !nodeText(unit).startsWith('°') && !resolveUnitAlias(nodeText(unit), this.R)) this.demotePendingQuantity(f);
    }
    if (f?.last?.kind === 'unit_name' && !nodeText(f.last).startsWith('°') && !resolveUnitAlias(nodeText(f.last), this.R)) {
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
    // Leave a full prefix such as ба or да available for the named unit.
    if (alias && alias !== symbol && this.unitPrefix(symbol + nextLetter) && (!force || !t)) return false;
    if (!alias || nextLetter && this.unitPrefix(alias + nextLetter) ||
        !force && (functionMatch && functionCanGrow || functionContinuation || functionNames.some(name => name.startsWith(symbol + nextLetter)))) return false;
    const start = run.length - [...alias].length;
    const prefix = factors.slice(0, factors.length - run.length + start);
    const scalarStart = prefix.findLastIndex(node => !this.quantityScalar(node)) + 1;
    if (this.R.preferVariableSuffix?.(alias, prefix.at(-1))) return false;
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
      if (signature?.arity && (this.complete(exponent) && [...characters(exponent)].at(-1)?.id === tail?.id ||
        f.replayCall && exponent?.hole && f.last===power && tail?.id===operator.id))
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
    if (context.preserveSlots) return {reject:'Ожидается восстановление границы списка'};
    const opener = { id: `open:${t.id}`, char:'(', origin:'AUTO', cause:t.id,
      wasAccepted:true, placement:{ law:reading ? 'function.power-call' : 'variable.call' } };
    if (this.tokens.length >= this.R.limits.sourceTokens) return { reject:'Лимит числа символов' };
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
      if (!opening) return; // A virtual group has no authored opening to lift.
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


// module: core.js
// Cost is computed from the resolved tree, never from intermediate replay
// prefixes. A pending delimiter still occupies one physical boundary.
function rowFailure(b) {
  const limits=b.R.limits, depth={groups:0,collections:0,functions:0,powers:0,roots:0};
  let boundaries=0, failure=null;
  const fence=t=>t.role==='open'||t.role==='close'||/^[()[\]{}|‖]$/u.test(t.char);
  const cost=t=>{
    if(fence(t)){
      if(!t.autoGroup)boundaries++;
      return 0;
    }
    return sourceSymbols(t).length;
  };
  const labels={groups:'групп выражения',collections:'групп коллекции',functions:'функций',powers:'степеней',roots:'корней'};
  function visit(n){
    const grouped=n.meta.grouped&&!n.parts.some(p=>p.autoGroup);
    const radical=n.kind==='unod'&&n.parts[0]?.char==='√'||n.kind==='function'&&['root','sqrt'].includes(n.meta.symbol);
    const axis=radical?'roots':n.kind==='function'?'functions':
      n.kind==='binod'&&n.meta.operator==='^'?'powers':
      grouped&&n.kind==='collection'?'collections':grouped&&n.kind==='expression'?'groups':null;
    if(axis && ++depth[axis]>limits[axis])failure??='Лимит вложенности '+labels[axis];
    if(n.kind==='index_list'&&n.meta.items.length>limits.indices)failure??='Лимит числа индексов';
    let width=0, floors=1, division=false;
    for(const p of n.parts){
      if(isToken(p)){
        if(divisionSign(p)){division=true;continue;}
        width+=cost(p);
      }else if(isNode(p)||p?.hole){
        const child=isNode(p)?visit(p):{width:0,floors:1};
        if(division){
          width=Math.max(width,child.width);
          floors+=child.floors;
          division=false;
        }else{
          width+=child.width;
          floors=Math.max(floors,child.floors);
        }
      }
    }
    if(axis)depth[axis]--;
    return {width,floors};
  }
  const row=visit(b.top.root);
  for(const d of b.drafts)row.width+=cost(d.token);
  if(boundaries>limits.boundaries)return 'Лимит числа биграниц';
  if(row.floors>limits.floors)return 'Лимит этажей дроби';
  if(row.width>limits.symbols)return 'Лимит числа символов';
  return failure;
}

const defaultRegistry = registry;

let serial = 0;
const clone = x => structuredClone(x);
// A replay owns a disposable assembler. On a failed proposal retry with
// per-event snapshots, so retained drafts have the exact rollback state.
const retryWithSnapshots = Symbol('retryWithSnapshots');
const isSymbolOffset = (text, offset) => {
  if (!Number.isInteger(offset) || offset < 0 || offset > text.length) return false;
  const left = text.charCodeAt(offset - 1), right = text.charCodeAt(offset);
  return !(left >= 0xD800 && left <= 0xDBFF && right >= 0xDC00 && right <= 0xDFFF);
};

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
    if (chainOps.every(value => value === '*' || value === '/' || value === ':')) return c.every(child => this.unitExpressionShape(child));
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
      if (!operators.length || !operators.every(p => ['*', '/', ':'].includes(p.char))) return null;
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
    const continuation = ['*', '/', ':'].includes(left?.char) && previous?.kind === 'quantity' && this.permit('unit.continuation', left);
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
          if (quantity?.kind === 'quantity' && ['*', '/', ':'].includes(op) &&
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
    // In a compact call the last operand still owns its power. A real
    // closing fence has already returned control to the enclosing frame.
    if(t.char==='^')return false;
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
      if (name && !name.startsWith('°') && (this.unitPrefix(name) || continuesFunction)) this.demotePendingQuantity(active);
    }
    if (!this.R.alphabets.letter(t.char)) {
      const fallback = t.char === '(' && !this.permit('function.explicit', t) ||
        t.char === '^' && !this.permit('function.power-name', t);
      const variable = active.last?.kind === 'variable' ? active.last : fallback ? this.rightmostVariable(active.last) : null;
      if (variable) this.splitVariableCandidate(active, variable, fallback || context.settleClose);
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
    // An old neighbour of a power is still outside its empty upper slot.
    // Resume the same owner before asking for implicit factors or postfixes.
    const replay=source==='REPLAY'&&previousScope&&previous?.level===this.stack.length-1;
    if(replay&&t.char!=='^'&&vacantOperand(frame)&&original.address?.owner){
      const host=[...walk(frame.exp)].find(n=>n.id===original.address.owner&&
        n.meta.operator==='^'&&n.parts[2]===frame.target);
      if(host){
        frame.last=host;frame.target=null;frame.expecting=false;
      }
    }
    const missingBase=source==='REPLAY'&&t.char==='^'&&previous?.law==='binary.link'&&
      (frame.expecting||original.vacantAfter!==undefined&&original.vacantAfter===(this.tokens.at(-1)?.id??null));
    if(missingBase&&!frame.expecting){
      const vacancy=hole(t.id,'left');
      this.attachImplicitFactor(frame,this.rightmostFactor(frame.last),vacancy,t.id);
      frame.target=vacancy;frame.expecting=true;frame.last=null;
    }
    if(!missingBase)delete t.vacantAfter;
    const continuation = missingBase ? previous : source === 'REPLAY' && vacantOperand(frame) &&
      (previous?.law === 'binary.link' || statementOperators(this.R).includes(t.char)) && previous &&
      previousScope && previous.slot === previousRole && previous.level === this.stack.length - 1 ? previous : null;
    frame.replayContinuation = continuation;
    frame.replayCall=replay&&previous?.law==='function.power-call';
    frame.replayDomainBoundary = source === 'REPLAY' && !!original.wasAccepted;
    // Keep an existing slot boundary while a nested operand is unfinished.
    frame.replayOwnSeparator = frame.replayDomainBoundary && previousRole === 'separator' && original.owner === frame.node?.id;
    frame.replayFence = (source === 'REPLAY' || t.spatialFence) && (opening && t.pairedWith === opening || frame.waitingClose === t.id) &&
      !context.strict?.has(t.id) && ['arguments', 'module', 'group', 'domain'].includes(frame.frameKind) ? t : null;
    const address = this.address(); t.address = address; let offers = this.offers();
    // In a power, defer joining letters until a registered call is present.
    // Reassembly on '(' can then distinguish x^ln(y) from x^l times n.
    const power=frame.last;
    if(this.R.exponentCalls&&!frame.expecting&&power?.kind==='binod'&&power.meta.operator==='^'){
      const variable=power.parts.at(-1);
      if(variable?.kind==='variable'&&!variable.meta.indexed){
        const base=variable.parts[0],tail=(t.char+(context.remaining||'')).match(/^([\p{L}]*?)\(/u);
        if(tail&&signatureOf(this.R,nodeText(base)+tail[1])){
          offers=[];
          if(tail[1])this.offer(offers,'function.exponent-name',base,'name','имя функции',c=>this.R.alphabets.letter(c),
            token=>this.fillLeaf(base,token,'name'));
          else this.offer(offers,'variable.call',variable,'argument_list','(',c=>c==='(',token=>{
            const failure=this.startCall(frame,variable,token);
            if(!failure)this.frame.wrapper=frame.last=power;
            return failure;
          });
        }
      }
    }
    frame.replayOwnSeparator = false; frame.replayFence = null; frame.replayContinuation = null; frame.replayDomainBoundary = false;
    const separator = !continuation && source !== 'REPLAY' && source !== 'AUTO' && t.char === '(' &&
      !t.spatialCause?.explicitGroup && !frame.expecting && frame.frameKind === 'arguments' && this.complete(frame.root) &&
      context.simplifiedArguments && offers.find(offer => offer.law === 'arguments.separator');
    if (separator) { t.char = ';'; t.reconstructedFrom = '('; }
    const whiteFilters = offers.map(p => ({ law: p.law, owner: p.owner, ownerKind: p.ownerKind, proposer: p.proposer, role: p.role, accepts: p.accepts }));
    let plans = separator ? [separator] : offers.filter(p => p.match(t.char) && (!continuation || p.law === continuation.law));
    if (context.preserveSlots?.operandStarts?.has(t.id)) plans=plans.filter(p=>p.law!=='function.implicit-call');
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
    if (this.tokens.length >= this.R.limits.sourceTokens) {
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
      // A suspended inner call cannot claim the outer list's separator.
      if (survivor && context.preserveSlots?.ends?.has(t.id) && original.role==='separator' &&
          denial?.owner && denial.owner!==original.owner)
        return wait('WAIT_STRUCTURE','Ожидается восстановление списка аргументов');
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
    const before = context.disposable ? null : clone({ top: this.top, stack: this.stack });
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
      if (!before) throw retryWithSnapshots;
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

function domainPair(R, open, close) {
  return R.membership.ranges[open]?.includes(close) ?? false;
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
    if (p.family === 'domain' && side === 'close' && opening) return domainPair(this.R,opening,glyph);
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
      if(node.kind==='unod'&&node.meta.position==='prefix'&&node.parts[0]?.char==='√'){
        const range=this.range(node),head=this.entry(node.parts[0]),body=children(node)[0],r=this.range(body);
        if(!range||!head)continue;
        const upper={...this.slot('degree',head.end),defaultValue:2,argIndex:1};
        const center=r?{role:'argument',start:r.start,end:r.end,at:r.end,present:true,node:body.id,argIndex:0}:{...this.slot('argument',head.end),argIndex:0};
        const end=Math.max(range.end,this.range(ownsPower?power:null)?.end??0),op=ownsPower?this.entry(power.parts[1]):null;
        this.rows.push({key:`root-external:${head.id}`,anchor:head.id,owner:node.id,kind:'root-external',start:range.start,end, nameEnd:range.end,depth:head.level,power:ownsPower?power.id:undefined,lanes:{upper:op?{...this.slot('exponent',op.end,power.parts[2]),operator:op.id}:this.slot('exponent',range.end),center:{...this.slot('content',end),present:true}}});
        this.rows.push({key:`radical:${head.id}`,anchor:head.id,owner:node.id,kind:'function',symbol:'√',legacyRadical:true,start:range.start,end:range.end,nameEnd:head.end,depth:head.level,lanes:{upper,center}});
      }else if (node.kind === 'function') {
        const [name, list] = children(node);
        if(name?.kind==='function_name'&&name.parts.length&&list)this.add(node, name, list, ownsPower ? power : null);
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
    const currentArg=slots.findIndex(n=>{const r=this.range(n);return r&&r.start<=this.view.caret&&this.view.caret<=r.end;});
    const centerIndex = signature?.lanes?.center ?? (currentArg>=0?currentArg:Math.max(0,slots.length-1));
    const result = {upper:this.slot('exponent', nameEnd), center:arg('argument', centerIndex)};
    if (signature?.lanes?.lower != null) result.lower = arg('base', signature.lanes.lower);
    if (signature?.lanes?.upper != null) result.upper = {...arg('degree',signature.lanes.upper),defaultValue:signature.defaults?.[signature.lanes.upper]};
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
    // A root degree is an argument, not the exponent of the call.
    if(signatureOf(this.R,symbol)?.lanes?.upper != null) {
      const close=this.entry(list?.parts.findLast(t=>t.role==='close'));
      if(close){
        this.rows.push({key:`root-external:${head.id}`,anchor:head.id,owner:node.id,kind:'root-external',start:range.start,end, nameEnd:range.end,depth:head.level,power:power?.id,lanes:{upper:operator?upper:this.slot('exponent',range.end),center:{...this.slot('content',end),present:true}}});
      }
    }else lanes.upper = upper;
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
    if(!within){
      const external=rows.filter(r=>r.kind==='root-external'&&(r.nameEnd===position||r.lanes.upper.operator&&r.lanes.upper.start<=position&&position<=r.lanes.upper.end)).sort((a,b)=>b.depth-a.depth)[0];
      if(external)return {row:external,lane:external.nameEnd===position?'center':'upper'};
      const root=rows.filter(r=>r.lanes.upper.role==='degree'&&(r.list||r.legacyRadical)&&r.start<position&&position<r.end).sort((a,b)=>b.depth-a.depth)[0];
      if(root){const d=root.lanes.upper;return {row:root,lane:d.present&&d.start<=position&&position<=d.end?'upper':'center'};}
    }
    if (!within) {
      const fn = rows.find(row => row.kind === 'function' && row.list === fence?.owner && fence?.role === 'close');
      if (fn) return {row:fn, lane:'center'};
      const argumentBoundary = rows.filter(row => row.kind === 'function' && row.list &&
        [row.lanes.center, row.lanes.lower].some(slot => slot?.present && slot.start<=position&&position<=slot.end)).sort((a,b) => b.depth - a.depth)[0];
      if(argumentBoundary)return {row:argumentBoundary,lane:argumentBoundary.lanes.lower?.present&&argumentBoundary.lanes.lower.start<=position&&position<=argumentBoundary.lanes.lower.end?'lower':'center'};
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
    // The nearest component owns the first upper track of any argument.
    // The next Up from a vacant track addresses the containing function.
    const position=this.view.caret;
    if(lane==='upper'&&direction==='down'&&back?.functionReturn&&back.key===row.key&&!back.outside){
      const at=this.view.map.find(m=>m.id===back.anchor)?.end??back.at;
      return {key:row.key,lane:back.lane,at,trail:trail.slice(0,-1)};
    }
    if(direction==='up'&&row.kind==='function'&&(lane==='center'||lane==='lower')&&row.lanes[lane]?.present&&row.lanes[lane].start<=position&&position<=row.lanes[lane].end){
      const slot=row.lanes[lane];
      const candidates=this.rows.filter(r=>r.key!==row.key&&r.start>=slot.start&&r.end<=slot.end&&
        r.start<position&&position<=r.end&&r.lanes.upper);
      const child=candidates.filter(r=>r.kind==='root-external'&&r.nameEnd===position).sort((a,b)=>b.depth-a.depth)[0]||
        candidates.filter(r=>r.kind!=='root-external').sort((a,b)=>b.depth-a.depth||b.end-a.end)[0];
      const contact={key:row.key,lane,direction,anchor:this.view.map.findLast(m=>m.end<=position)?.id,at:position};
      if(child)return {key:child.key,lane:'upper',trail:[...trail,{...contact,functionTrack:true}]};
      return {key:row.key,lane:'upper',trail:[...trail,{...contact,functionReturn:true}]};
    }
    if(lane==='upper'&&back?.functionTrack){
      const parent=this.rows.find(r=>r.key===back.key);
      if(parent&&direction==='up'&&!row.lanes.upper.present&&!row.lanes.upper.operator)
        return {key:parent.key,lane:'upper',trail:[...trail.slice(0,-1),{...back,functionTrack:false,functionReturn:true}]};
      if(parent&&direction==='down')
        return {key:parent.key,lane:back.lane,trail:trail.slice(0,-1),at:row.lanes.center.at};
    }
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


const editingEvents = new Set([
  'INSERT', 'REPLACE', 'DELETE', 'AUTO', 'FRACTION_DELETE', 'DELETE_SELECTION',
  'WRAP_SELECTION', 'UNWRAP_SELECTION', 'SPATIAL', 'ROOT_HORIZONTAL', 'ROOT_DEGREE_EXIT'
]);
const isEditingEvent = type => editingEvents.has(type);

function authoredMixedJoin(group,complete){
  if(group?.kind!=='expression'||!group.meta.grouped||!group.meta.closed||group.parts.length!==3||!complete(group))return null;
  const [open,sum,close]=group.parts;
  if(group.parts.length!==3||open?.char!=='('||close?.char!==')'||open.autoGroup||close.autoGroup||close.pairedWith!==open.id)return null;
  if(sum?.kind!=='binod'||sum.meta.operator!=='+'||sum.parts.length!==3)return null;
  const [whole,join,right]=sum.parts;
  if(!isNode(whole)||join?.char!=='+'||join.role!=='operator'||join.mixedJoin||join.explicitJoin)return null;
  // Only the executor's fraction shell is transparent here. An extra
  // authored group around the right operand is not silently discarded.
  const fraction=right?.kind==='expression'&&right.parts[0]?.autoGroup?.kind==='fraction-shell'
    ? right.parts.filter(isNode)[0]:right;
  return fraction?.kind==='binod'&&['/','÷'].includes(fraction.meta.operator)&&complete(fraction)?join:null;
}
class Editor {
  #editNavigation = null;

  constructor({registry = defaultRegistry,cache = true,simplifiedArguments = false,fractionShells=false} = {}) {
    this.fractionShells=!!fractionShells;
    this.cacheEnabled = cache; this.prefixes = []; this.metrics = {passes:0,events:0,reused:0};
    this.boundaries = new BoundaryAddresses(); this.boundaries.R = registry;
    this.registry = registry; this.caret = this.selectionEnd = this.revision = 0;
    this.history = []; this.future = []; this.journal = []; this.patches = []; this.conditions = [];
    this.lastRejection = this.focusHint = this.spatial = null;
    this.simplifiedArguments = !!simplifiedArguments;
    this.install(new Assembler(registry));
  }
  fresh(char, origin, cause) { return {id: `s${++serial}`, char, origin, cause, createdAt: this.revision + 1}; }
  snapshot() { return clone({conditions:this.conditions,confirmed:this.confirmed,tokens:this.tokens, caret:this.caret, selectionEnd:this.selectionEnd, patches:this.patches, spatial:this.spatial, fractionCursor:this.fractionCursor||null, selectionBackward:this.selectionBackward}); }
  restore(s) {
    Object.assign(this,{conditions:[]}, clone(s)); this.lastRejection = this.focusHint = null;
    this.install(this.assemble(this.tokens).builder);
  }
  #navigation() {
    const {caret,selectionEnd,selectionBackward,spatial,fractionCursor,focusHint,lastAddress,addressOverflow} = this;
    return {caret,selectionEnd,selectionBackward,spatial,fractionCursor,focusHint,lastAddress,addressOverflow};
  }
  historyEntry(navigation = this.#navigation()) {
    // History retains the accepted assembly, including unfinished proposals
    // and lane ownership. Replaying text alone can settle a waiting name.
    const {top,stack,tokens,drafts,denied,revisions,blocked,replayRevisions,replayBudgetExhausted,fenceRoute} = this.builder;
    return clone({navigation, conditions:this.conditions, confirmed:this.confirmed, patches:this.patches,
      assembly:{top,stack,tokens,drafts,denied,revisions,blocked,replayRevisions,replayBudgetExhausted,fenceRoute}});
  }
  #restoreHistory({navigation,conditions=[],confirmed,patches,assembly}) {
    Object.assign(this,navigation,{conditions,confirmed,patches,lastRejection:null});
    this.install(Object.assign(new Assembler(this.registry),assembly));
    this.lastAddress=this.addressAt(this.caret,this.focusHint);
  }
  record(s) { this.history.push(s); if (this.history.length > 120) this.history.shift(); this.future = []; }
  log(entry) { this.journal.push(entry); if (this.journal.length > 160) this.journal.shift(); }
  valid(b) { return !b.tokens.length || b.complete(b.top.root) && !b.obligations().length; }
  install(b) {
    this.builder = b; this.tree = b.top.root; this.tokens = b.tokens; this.complete = this.valid(b);
    this.integerStamp = this.cacheEnabled && this.complete && this.tree.parts.length===1 &&
      this.tree.parts[0]?.kind==='number' && this.tree.parts[0].parts.length===1 &&
      b.top.last===this.tree.parts[0] && b.stack.length===1 && !b.fenceRoute &&
      this.tokens.every(t=>/^[0-9]$/.test(t.char)&&!t.hint&&!t.choice&&!t.integration)
      ? registryKey(this.registry) : null;
    if (this.complete) { this.patches = []; this.confirmed = clone({tree:this.tree,tokens:this.tokens}); }
    this.revision++;
    const length = this.tokens.reduce((n,t)=>n+t.char.length,0);
    this.caret = Math.min(this.caret,length);
    this.selectionEnd = Math.max(this.caret,Math.min(this.selectionEnd,length));
    this.lastAddress = this.addressAt(this.caret);
  }
  sameProductContact(t,tokens,i) {
    const link=t.productLink;
    return !link || !t.fractionJoin || t.char!=='*' ||
      tokens[i-1]?.id===link.left && tokens[i+1]?.id===link.right;
  }
  assemble(tokens, incoming = new Set(), settle = false, strict = new Set()) {
    const sources = new Set(tokens.flatMap(t => [t.id, ...sourceSymbols(t).map(s => s.id)]));
    const families=new Map();
    if(this.fractionShells)for(const t of tokens)if(t.autoGroup?.mandatory){
      const id=t.autoGroup.operator;families.set(id,(families.get(id)||0)+1);
    }
    const retained = tokens.filter((t,i) => {
      // A synthesized product belongs to the contact between two factors.
      // Replay will recreate it if the edited neighbours still require it.
      const link=t.productLink;
      if(link&&t.fractionJoin&&t.char==='*'&&
         (!this.sameProductContact(t,tokens,i)||!link.operators.some(id=>sources.has(id))))return false;
      const group = t.autoGroup;
      if(this.fractionShells&&group?.mandatory&&families.get(group.operator)!==6)return false;
      return !group || sources.has(group.operator) && (group.kind !== 'unary' || sources.has(group.trigger));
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
    if (!decorated.added.size) return this.fractionShells?this.decorateFractionShells(primary,incoming,settle,strict):primary;
    const reject = (token, reason, entry = null) => {
      if (incoming.size) primary.results.set(token.id,{token,admitted:false,reason,entry});
      return primary;
    };
    const first = decorated.tokens.find(t => decorated.added.has(t.id));
    if (decorated.tokens.flatMap(sourceSymbols).length > this.registry.limits.sourceTokens)
      return reject(first,'Лимит числа символов');
    const replay = this.replay(decorated.tokens, new Set([...incoming, ...decorated.added]), settle, strict);
    const failed = [...replay.results.values()].find(step => !step.admitted);
    if (failed) return reject(failed.token,failed.reason,failed.entry);
    const violation = this.invariant(replay.builder);
    return violation ? reject(first,violation) : this.fractionShells?this.decorateFractionShells(replay,incoming,settle,strict):replay;
  }
  decorateFractionShells(primary,incoming,settle,strict){
    const b=primary.builder,openings=new Map(),closings=new Map(),added=new Set(),promoted=new Set();
    const existing=new Set(b.tokens.filter(t=>t.autoGroup?.kind==='fraction-shell').map(t=>t.autoGroup.operator));
    const insert=(index,id,t)=>{const a=index.get(id)||[];a.push(t);index.set(id,a);added.add(t.id);};
    const pair=(op,kind,first,last)=>{
      const [l,r]=pairedFrame('(',')',[],(char,side)=>({id:'fraction_'+op.id+'_'+kind+'_'+side,char,origin:'AUTO',cause:op.id}),{kind,operator:op.id,mandatory:true});
      insert(openings,first.id,l);insert(closings,last.id,r);
    };
    const promote=(n,op,kind)=>{
      const a=n?.parts?.[0],z=n?.parts?.at(-1);
      if(op.origin==='TASK'&&a?.origin==='TASK'&&a.char==='('&&z?.pairedWith===a.id&&n.meta.grouped){
        for(const [token,side] of [[a,'left'],[z,'right']]){
          token.origin='AUTO';
          token.autoGroup={kind,operator:op.id,id:a.id,side};
        }
        z.spatialFence=true;
      }
      if(a?.autoGroup?.kind!==kind||a.autoGroup.operator!==op.id||z?.pairedWith!==a.id)return false;
      promoted.add(a.id);promoted.add(z.id);return true;
    };
    for(const n of walk(b.top.root)){
      if(n.kind!=='binod')continue;
      for(let i=1;i<n.parts.length-1;i++){
        const op=n.parts[i],left=n.parts[0],right=n.parts[i+1];
        if(!divisionSign(op)||existing.has(op.id)||!isNode(left)||!isNode(right)||
          n.parts.slice(0,i+2).some(p=>p?.hole||isNode(p)&&!b.complete(p)))continue;
        // A naked leading sign owns the whole new fraction. An explicitly
        // grouped signed numerator is already a different operand.
        const first=signedPrefix(left)&&i===1?left.parts[1]:left;
        const a=[...characters(first)][0],z=[...characters(right)].at(-1),d=[...characters(right)][0],prev=[...characters(n.parts[i-1])].at(-1);
        if(!a||!z||!d||!prev)continue;
        pair(op,'fraction-shell',a,z);
        if(!(i===1&&promote(left,op,'numerator')))pair(op,'numerator',a,prev);
        if(!promote(right,op,'denominator'))pair(op,'denominator',d,z);
      }
    }
    if(!added.size)return this.explicitFractionProducts(primary,incoming,settle,strict);
    const positions=new Map(b.tokens.map((t,i)=>[t.id,i])),span=new Map();
    for(const [id,ts] of openings)for(const t of ts)span.set(t.autoGroup.id,{left:positions.get(id),right:0});
    for(const [id,ts] of closings)for(const t of ts)span.get(t.autoGroup.id).right=positions.get(id);
    // For equal spans the parent lane wraps the child fraction shell.
    // Open the lane first and close it last, as in incremental assembly.
    const rank=t=>t.autoGroup.kind==='fraction-shell'?1:0;
    const tokens=b.tokens.flatMap(t=>[...(openings.get(t.id)||[]).sort((a,b)=>span.get(b.autoGroup.id).right-span.get(a.autoGroup.id).right||rank(a)-rank(b)),promoted.has(t.id)?{...t,autoGroup:{...t.autoGroup,mandatory:true}}:t,...(closings.get(t.id)||[]).sort((a,b)=>span.get(b.autoGroup.id).left-span.get(a.autoGroup.id).left||rank(b)-rank(a))]);
    const reject=reason=>{if(incoming.size){const token=tokens.find(t=>added.has(t.id));primary.results.set(token.id,{token,admitted:false,reason});}return primary;};
    if(tokens.flatMap(sourceSymbols).length>this.registry.limits.sourceTokens)return reject('Лимит числа символов');
    const trial=this.replay(tokens,new Set([...incoming,...added]),settle,strict);
    if([...trial.results.values()].some(t=>!t.admitted))return reject('Не удалось собрать оболочку дроби');
    const violation=this.invariant(trial.builder);
    if(violation)return reject(violation);
    const reassociated=this.reassociateFractionPrefix(trial,incoming,settle,strict);
    if([...reassociated.results.values()].some(t=>!t.admitted))return reassociated;
    return this.explicitFractionProducts(reassociated,incoming,settle,strict);
  }
  // An incoming division before an ungrouped fraction continues its
  // left-associative chain. Rotate only the owned pairs, never authored groups.
  reassociateFractionPrefix(primary,incoming,settle,strict,forced=[]){
    let current=primary;
    const ids=current.builder.tokens.filter(t=>divisionSign(t)&&(forced.includes(t.id)||incoming.has(t.id)&&t.fractionPrepend)).map(t=>t.id);
    const unwrap=(n,kind,id=null)=>n?.kind==='expression'&&n.meta.grouped&&n.parts.length===3&&
      n.parts[0]?.autoGroup?.mandatory&&n.parts[0].autoGroup.kind===kind&&
      (!id||n.parts[0].autoGroup.operator===id)&&n.parts[2]?.pairedWith===n.parts[0].id?n.parts[1]:null;
    const read=n=>{
      const body=unwrap(n,'fraction-shell'),op=body?.parts?.[1];
      if(body?.kind!=='binod'||body.parts.length!==3||!divisionSign(op)||n.parts[0].autoGroup.operator!==op.id)return null;
      const up=body.parts[0],down=body.parts[2],left=unwrap(up,'numerator',op.id),right=unwrap(down,'denominator',op.id);
      return left&&right?{n,op,up,down,left,right}:null;
    };
    const tokens=n=>[...characters(n)],wrap=(n,body)=>[n.parts[0],...body,n.parts.at(-1)];
    const build=(f,left,right)=>wrap(f.n,[...wrap(f.up,left),f.op,...wrap(f.down,right)]);
    for(const id of ids){
      const b=current.builder,source=b.tokens;
      const node=[...walk(b.top.root)].find(n=>n.parts[0]?.autoGroup?.kind==='fraction-shell'&&n.parts[0].autoGroup.operator===id);
      const fresh=read(node),old=read(fresh?.right);
      if(!fresh||!old)continue;
      // Descend only through the numerator spine of a plain fraction.
      // A user group, exponent, radical or other operand stops the descent.
      const prepend=f=>{
        const nested=read(f.left);
        const left=nested?prepend(nested):build(fresh,tokens(fresh.left),tokens(f.left));
        return build(f,left,tokens(f.right));
      };
      const replacement=prepend(old),members=tokens(node),first=source.findIndex(t=>t.id===members[0].id);
      const reject=()=>{current.results.set(id,{token:fresh.op,admitted:false,reason:'Не удалось перестроить цепочку дробей'});return current;};
      if(first<0||source.slice(first,first+members.length).some((t,i)=>t.id!==members[i].id))return reject();
      const semantic=ts=>ts.filter(t=>!t.autoGroup?.mandatory).map(t=>t.id).join('|');
      if(semantic(members)!==semantic(replacement)||replacement.length!==members.length||
        new Set(replacement.map(t=>t.id)).size!==members.length||
        members.some(t=>!replacement.some(r=>r.id===t.id)))return reject();
      const trial=this.replay([...source.slice(0,first),...replacement,...source.slice(first+members.length)],incoming,settle,strict);
      if([...trial.results.values()].some(t=>!t.admitted)||this.invariant(trial.builder))return reject();
      current=trial;
    }
    return current;
  }
  // An implicit product touching a complete fraction is written explicitly.
  // Keep the automatically inserted sign distinguishable from authored '*'.
  explicitFractionProducts(primary,incoming,settle,strict){
    const b=primary.builder,joins=new Map(),added=new Set();
    const fraction=n=>{
      if(!isNode(n))return false;
      if(n.kind==='expression'&&n.meta.grouped){
        if(n.parts[0]?.autoGroup?.kind==='fraction-shell')return n.parts[0].autoGroup.operator;
        const body=n.parts.filter(isNode);return body.length===1&&fraction(body[0]);
      }
      return false;
    };
    for(const n of walk(b.top.root)){
      if(n.kind!=='binod'||!n.meta.implicit)continue;
      for(let i=1;i<n.parts.length;i++){
        const a=n.parts[i-1],z=n.parts[i];
        if(!isNode(a)||!isNode(z)||!b.complete(a)||!b.complete(z))continue;
        const operators=[fraction(a),fraction(z)].filter(Boolean);
        if(!operators.length)continue;
        const l=[...characters(a)].at(-1),r=[...characters(z)][0];if(!l||!r||joins.has(r.id))continue;
        const token={id:'fraction_join_'+l.id+'_'+r.id,char:'*',origin:'AUTO',cause:r.id,fractionJoin:true,productLink:{left:l.id,right:r.id,operators}};
        joins.set(r.id,token);added.add(token.id);
      }
    }
    if(!added.size)return this.mixedFractionGroups(primary,incoming,settle,strict);
    const tokens=b.tokens.flatMap(t=>joins.has(t.id)?[joins.get(t.id),t]:[t]);
    const reject=reason=>{if(incoming.size){const token=joins.values().next().value;primary.results.set(token.id,{token,admitted:false,reason});}return primary;};
    if(tokens.flatMap(sourceSymbols).length>this.registry.limits.sourceTokens)return reject('Лимит числа символов');
    const trial=this.replay(tokens,new Set([...incoming,...added]),settle,strict);
    if([...trial.results.values()].some(t=>!t.admitted)||this.invariant(trial.builder))return reject('Не удалось проявить умножение на дробь');
    return this.mixedFractionGroups(trial,incoming,settle,strict);
  }
  // An integer directly preceding a bare fraction is a mixed number.
  // The implicit plus is a real token; its pair is owned by that join alone.
  mixedFractionGroups(primary,incoming,settle,strict){
    const b=primary.builder,openings=new Map(),closings=new Map(),changes=new Map(),drop=new Set(),added=new Set();
    const integer=n=>n?.kind==='number'&&n.parts.length===1&&n.parts[0]?.kind==='integer'&&b.complete(n);
    const bare=n=>n?.kind==='expression'&&n.meta.grouped&&n.parts[0]?.autoGroup?.kind==='fraction-shell'&&b.complete(n);
    const push=(map,id,t)=>{const a=map.get(id)||[];a.push(t);map.set(id,a);added.add(t.id);};
    for(const n of walk(b.top.root)){
      if(n.kind!=='binod')continue;
      for(let i=1;i<n.parts.length-1;i++){
        const op=n.parts[i];if(!op?.fractionJoin||!['*','+'].includes(op.char))continue;
        const left=n.parts[i-1],right=n.parts[i+1],whole=signedPrefix(left)?left.parts[1]:left;
        const eligible=integer(whole)&&bare(right);
        const revise=(char,mixedJoin,fractionJoin=true)=>({...op,char,mixedJoin,fractionJoin,choice:undefined,choiceOwner:undefined,role:undefined,owner:undefined,address:undefined});
        if(op.mixedJoin&&!eligible){
          // A changed whole part is no longer an integer: return to product.
          // A changed fractional operand remains an explicit sum, with its
          // scope retained, rather than silently changing the operation.
          if(!integer(whole)){changes.set(op.id,revise('*',false));drop.add(op.id);}
          else if(b.complete(right)){
            changes.set(op.id,revise('+',false,false));
            // Once the last division is gone the top-level sum needs no
            // mixed-number frame. Keep grouping under signs and products.
            const top=b.top.root.parts[0];
            if(top?.parts?.[0]?.autoGroup?.operator===op.id&&top.parts[1]===n)drop.add(op.id);
          }
          continue;
        }
        if(op.char!=='*'||!eligible)continue;
        const a=[...characters(whole)][0],z=[...characters(right)].at(-1);if(!a||!z)continue;
        const pair=pairedFrame('(',')',[],(char,side)=>({id:'mixed_'+op.id+'_'+side,char,origin:'AUTO',cause:op.id}),{kind:'mixed-number',operator:op.id});
        push(openings,a.id,pair[0]);push(closings,z.id,pair[1]);
        changes.set(op.id,revise('+',true));
      }
    }
    if(!changes.size)return primary;
    const tokens=b.tokens.filter(t=>!(t.autoGroup?.kind==='mixed-number'&&drop.has(t.autoGroup.operator))).flatMap(t=>[...(openings.get(t.id)||[]),changes.get(t.id)||t,...(closings.get(t.id)||[]).reverse()]);
    const reject=reason=>{if(incoming.size){const token=changes.values().next().value;primary.results.set(token.id,{token,admitted:false,reason});}return primary;};
    if(tokens.flatMap(sourceSymbols).length>this.registry.limits.sourceTokens)return reject('Лимит числа символов');
    const trial=this.replay(tokens,new Set([...incoming,...added,...changes.keys()]),settle,strict);
    if([...trial.results.values()].some(t=>!t.admitted)||this.invariant(trial.builder))return reject('Не удалось собрать смешанное число');
    return trial;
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
        if (operator?.role !== 'operator' || !['+', '-', '−', '*', '×', '·', ':', '/', '÷', '^'].includes(operator.char)) continue;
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
  replay(tokens, incoming, settle, strict, preserveSlots = false) {
    if (this.cacheEnabled && tokens.length >= 8 && tokens.every(t => /^[0-9a-zA-Z]$/.test(t.char) && !t.integration)) {
      try { return this.replayPass(tokens,incoming,settle,strict,preserveSlots,true); }
      catch (error) { if (error !== retryWithSnapshots) throw error; }
    }
    return this.replayPass(tokens,incoming,settle,strict,preserveSlots,false);
  }
  replayPass(tokens, incoming, settle, strict, preserveSlots, disposable) {
    tokens = tokens.flatMap(sourceSymbols);
    const live = new Set(tokens.map(t => t.id));
    tokens = tokens.map(t => live.has(t.missingDomainOpen) ?
      {...t,pairedWith:t.missingDomainOpen,leftStart:null,leftGlyph:null} : t);
    // Only numeric arithmetic has no lookahead, alternative roles or pair reservations.
    const fusedSources = this.registry.integrations.filter(rule => rule.scale === 'symbol' && rule.projection !== 'source');
    // A plain integer has no contextual decisions after the first digit.
    // Reuse the accepted leaf up to the edit, including its original anchor.
    const plain = disposable && tokens.every(t=>/^[0-9]$/.test(t.char) && !t.hint && !t.choice);
    const cacheable = this.cacheEnabled && tokens.length >= 16 && tokens.every((t, i) =>
      /^[0-9+*/^-]$/u.test(t.char) && !fusedSources.some(rule => rule.source[0] === t.char && rule.source[1] === tokens[i + 1]?.char));
    const keys = cacheable && !plain ? tokens.map(t => JSON.stringify([t.id,t.char,t.origin,t.cause,t.choice,t.choiceOwner,t.hint,t.owner,t.role,t.placement,t.address,t.detachedArguments,t.detachedNameIds,t.detachedSymbol,t.detachedLeft,t.detachedAnchor,t.vacantAfter])) : [];
    if (cacheable && !plain) {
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
      if (plain && !pass && this.complete && this.tree.parts.length===1 &&
          this.tree.parts[0]?.kind==='number' && this.tree.parts[0].parts.length===1 &&
          this.tree.parts[0].parts[0]?.kind==='integer' && this.tokens.length===this.tree.parts[0].parts[0].parts.length &&
          this.integerStamp===registryKey(this.registry)) {
        while (startIndex<tokens.length && tokens[startIndex]===this.tokens[startIndex] &&
               !incoming.has(tokens[startIndex].id)) startIndex++;
        if(startIndex){
          const {top,stack}=clone({top:this.builder.top,stack:this.builder.stack});
          b.top=top;b.stack=stack;
          const leaf=top.last.parts[0];
          leaf.parts.length=startIndex;
          b.tokens=leaf.parts.slice();
          offset=startIndex;this.metrics.reused+=startIndex;
        }
      }
      if (cacheable && !pass && !startIndex && !plain) {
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
        const options = { disposable, settleClose:(settle===true && strict.has(token.id)) || preserveSlots?.ends?.has(token.id), preserveSlots, remaining: line.slice(offset), nextToken, nextIsNew: incoming.has(nextToken?.id), simplifiedArguments:this.simplifiedArguments, reserved, leftTried, strict, openWaits, stops: stops.get(token.id) };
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
        if (cacheable && !plain && !pass && step.admitted && offset % 16 === 0 && !b.drafts.length) {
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
      const tail=b.frame;
      if(tail.frameKind==='arguments'&&tail.node.meta.implicit&&!tail.expecting&&
         tail.root.parts.some(isPower)&&b.complete(tail.root))b.finishImplicit(tail);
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
    if(b.drafts.some(d=>d.choices?.length))return 'Неоднозначный адрес: уточните положение каретки';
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
      if(n.kind==='index_list'&&(!open||!close||close.pairedWith!==open.id))return 'Нижний регистр требует собственной пары границ';
    }
    if (!this.boundaries.pairs(b,false)) return 'Несогласованный граф пар';
    return b.resourceFailure() || rowFailure(b);
  }
  divisionProfile(p = this.projection()) { return new DivisionAddresses(p,this.tree); }
  // Division-owned addresses; invisible middle fences and slash are one bridge.
  // Both authored and automatic mixed pairs follow the same visibility rule.
  // A displayed power base or a revealed sum keeps ordinary bracket stops.
  mixedGhosts(p=this.projection()){
    const openings=[],closings=[],aliases={},joins=[];
    if(!this.fractionShells)return {openings,closings,aliases,joins};
    const visit=(n,parent=null)=>{
      if(!isNode(n))return;
      const body=n.parts.filter(isNode),first=n.parts[0],last=n.parts.at(-1);
      const powerBase=parent?.kind==='binod'&&parent.meta.operator==='^'&&parent.parts[0]===n;
      const auto=n.kind==='expression'&&n.meta.grouped&&first?.autoGroup?.kind==='mixed-number'&&
        last?.pairedWith===first.id&&body.length===1&&body[0].parts.some(t=>t.mixedJoin);
      const join=auto?body[0].parts.find(t=>t.mixedJoin):authoredMixedJoin(n,b=>this.builder.complete(b));
      if(join){
        const m=p.map.find(t=>t.id===join.id);
        if(m){joins.push(m);aliases[m.end]=m.start;}
      }
      if(!powerBase&&join){
        const open=p.map.find(m=>m.id===first.id),close=p.map.find(m=>m.id===last.id);
        if(open&&close){openings.push(open);closings.push(close);aliases[open.start]=open.end;aliases[close.start]=close.end;}
      }
      for(const child of body)visit(child,n);
    };
    visit(this.tree);
    return {openings,closings,aliases,joins};
  }
  mixedCaretPosition(position,ghosts=this.mixedGhosts()){
    const seen=new Set();
    while(Object.hasOwn(ghosts.aliases,position)&&!seen.has(position)){seen.add(position);position=ghosts.aliases[position];}
    return position;
  }
  fractionRoute(p=this.projection()){
    const points=[],hidden=new Set();
    for(const row of this.divisionProfile(p).rows){
      if(!row.upper.present||!row.lower.present)continue;
      const round=slot=>slot.bounded&&p.map.find(m=>m.id===slot.open)?.char==='('&&p.map.find(m=>m.id===slot.close)?.char===')';
      const u=row.upper,l=row.lower,ur=round(u),lr=round(l);
      const shell=p.map.filter(m=>m.autoGroup?.kind==='fraction-shell'&&m.autoGroup.operator===row.id);
      // A present slot may still be a draft (e.g. 1/(2). Do not assign
      // complete-fraction navigation to it before the owned pair exists.
      if(this.fractionShells&&shell.length!==2)continue;
      const left=shell.find(m=>m.autoGroup.side==='left')?.start??row.leftStart,right=shell.find(m=>m.autoGroup.side==='right')?.end??row.fullLowerEnd,us=ur?u.start:u.outerStart,ue=ur?u.end:u.outerEnd,ls=lr?l.start:l.outerStart,le=lr?l.end:l.outerEnd;
      for(let i=left+1;i<us;i++)hidden.add(i);for(let i=le+1;i<right;i++)hidden.add(i);
      for(const [edge,position,role] of [['before',left,'outside'],['numerator-start',us,'numerator'],['numerator-end',ue,'numerator'],['denominator-start',ls,'denominator'],['denominator-end',le,'denominator'],['after',right,'outside']])
        points.push({key:row.id+':'+edge,operator:row.id,owner:row.owner,edge,position,role,left,right});
      for(let i=ue+1;i<ls;i++)hidden.add(i);
    }
    const ghosts=this.mixedGhosts(p);
    for(const key of Object.keys(ghosts.aliases))hidden.add(Number(key));
    // The fractional tail and the mixed shell close in the same step.
    for(const q of points)if(q.edge==='after'||q.edge==='before')q.position=this.mixedCaretPosition(q.position,ghosts);
    const ending=q=>['numerator-end','denominator-end','after'].includes(q.edge);
    const order=['before','numerator-start','numerator-end','denominator-start','denominator-end','after'];
    points.sort((a,b)=>{
      if(a.position!==b.position)return a.position-b.position;
      if(a.operator===b.operator)return order.indexOf(a.edge)-order.indexOf(b.edge);
      if(a.left<=b.left&&a.right>=b.right)return ending(a)?1:-1;
      if(b.left<=a.left&&b.right>=a.right)return ending(b)?-1:1;
      return ending(a)!==ending(b)?(ending(a)?-1:1):a.left-b.left;
    });
    return {points,hidden:[...hidden].filter(i=>!points.some(q=>q.position===i)),mixedAliases:ghosts.aliases,mixedJoinIds:ghosts.joins.map(m=>m.id),mixedOpenings:ghosts.openings.map(m=>m.end),mixedFenceIds:[...ghosts.openings,...ghosts.closings].map(m=>m.id)};
  }
  fractionAddress(p=this.projection(),route=null){
    if(!this.fractionCursor||this.caret!==this.selectionEnd)return null;
    const q=(route||this.fractionRoute(p)).points.find(x=>x.key===this.fractionCursor.key);
    if(q&&q.position===this.caret)return q;
    const a=this.fractionCursor,row=this.divisionProfile(p).rows.find(r=>r.id===a.operator);
    if(a.edge==='interior'&&row&&a.position===this.caret&&['numerator','denominator'].includes(a.role)){
      const slot=a.role==='numerator'?row.upper:row.lower;
      if(slot.start<=a.position&&a.position<=slot.end)return a;
    }
    return null;
  }
  focusFraction(event){
    const p=this.projection(),points=this.fractionRoute(p).points;
    let q=points.find(a=>a.key===event.key);
    if(!q&&event.edge==='interior'){
      const row=this.divisionProfile(p).rows.find(r=>r.id===event.operator),slot=event.role==='numerator'?row?.upper:event.role==='denominator'?row?.lower:null;
      if(slot&&event.position>=slot.start&&event.position<=slot.end)q={key:null,operator:row.id,owner:row.owner,edge:'interior',role:event.role,position:event.position};
    }
    if(!q)return this.view();
    this.spatial=null;this.focusHint=null;
    this.caret=this.selectionEnd=q.position;this.fractionCursor=q;
    this.lastAddress=this.addressAt(this.caret);
    return this.view();
  }
  deleteFractionBoundary(direction){
    const p=this.projection(),a=this.fractionAddress(p);if(!a)return null;
    const edge=a.edge,back=direction!=='forward',key=e=>a.operator+':'+e;
    if(back&&edge==='numerator-start')return this.focusFraction({key:key('before')});
    if(back&&edge==='after')return this.focusFraction({key:key('denominator-end')});
    if(!back&&edge==='before')return this.focusFraction({key:key('numerator-start')});
    if(!back&&edge==='denominator-end')return this.focusFraction({key:key('after')});
    if(back&&edge==='denominator-start'||!back&&edge==='numerator-end'){
      const row=this.divisionProfile(p).rows.find(r=>r.id===a.operator);
      this.spatial=null;
      this.replace(row.operator.start,row.operator.end,'','USER',row.id,null,{leave:true});
      this.fractionCursor=null;return this.view();
    }
    return null;
  }
  continueDenominator(operator,kind){
    // Navigation stays outside. Only matching text resumes the lower lane.
    const address=this.fractionRoute().points.find(point=>
      point.operator===operator&&point.edge==='after');
    if(!address)return this.view();
    this.focusFraction({key:address.key});
    this.fractionCursor={...this.fractionCursor,continuation:kind};
    return this.view();
  }
  insertAtFraction(a,text,origin){
    const p=this.projection(),row=this.divisionProfile(p).rows.find(r=>r.id===a.operator);
    if(!row)return null;
    // The left contact of a mixed fraction edits the whole part.
    if(a.edge==='before'&&a.position<a.left)return null;
    const continuation=this.fractionCursor?.continuation;
    if(continuation && a.edge==='after' && [...text].every(this.registry.alphabets[continuation])){
      const target=this.fractionRoute(p).points.find(point=>
        point.operator===row.id&&point.edge==='denominator-end');
      if(target){
        this.focusFraction({key:target.key});
        this.spatial={division:row.id,lane:'lower'};
        this.fractionCursor=null;
        const result=this.inputSpatial(text,origin,target.position,target.position);
        return result.rejection?result:this.continueDenominator(row.id,continuation);
      }
    }
    if(a.role==='numerator'||a.role==='denominator'){
      this.spatial={division:row.id,lane:a.role==='numerator'?'upper':'lower'};
      this.fractionCursor=null;
      return this.inputSpatial(text,origin,a.position,a.position);
    }
    if(a.edge==='after'){
      this.fractionCursor=null;
      if(this.fractionShells&&a.right>row.fullLowerEnd){
        const first=[...text][0],R=this.registry,separate=R.alphabets.digit(first)||R.alphabets.letter(first)||Object.hasOwn(R.groups,first);
        return this.replace(a.position,a.position,(separate?'*':'')+text,origin);
      }
      if(text==='^')return this.externalFractionPower(p,a.position,origin);
      this.spatial={division:row.id,lane:'center'};
      return this.editDivision(text,origin,a.position,a.position);
    }
    const first=[...text][0],R=this.registry;
    if(this.fractionShells&&a.edge==='before'&&a.left<row.leftStart){
      const unary=R.blocks.unod.prefix.includes(first);
      const factor=R.alphabets.digit(first)||R.alphabets.letter(first);
      this.fractionCursor=null;
      const authored=[...text].map(c=>this.fresh(c,origin,row.id));
      const last=authored.at(-1),join=factor&&!unary&&!['+','-','−','*','×','·',':','/','÷','^'].includes(last.char);
      if(['/','÷'].includes(last.char))last.fractionPrepend=true;
      if(!join){
        const result=this.replace(a.position,a.position,text,origin,row.id,authored,{caretAnchor:last.id,leave:true});
        const entry=result.fractionRoute.points.find(q=>q.operator===last.id&&q.edge==='denominator-start');
        return entry&&!result.rejection?this.focusFraction({key:entry.key}):result;
      }
      const op={...this.fresh('*','AUTO',row.id),fractionJoin:true};
      const tokens=[...authored,op];
      return this.replace(a.position,a.position,tokens.map(t=>t.char).join(''),origin,row.id,tokens,{caretAnchor:last.id,leave:true});
    }
    if(a.edge==='before'&&(R.alphabets.digit(first)||R.alphabets.letter(first))){
      const members=this.divisionMembers(p,row.leftStart,row.fullLowerEnd);
      const frame=pairedFrame('(',')',members,c=>this.fresh(c,'AUTO',row.id),{kind:'fraction-factor',operator:row.id});
      const authored=[...text].map(c=>this.fresh(c,origin,row.id)),op=this.fresh('*','AUTO',row.id);
      const tokens=[...authored,op,...frame];
      this.fractionCursor=null;
      return this.replace(row.leftStart,row.fullLowerEnd,tokens.map(t=>t.char).join(''),origin,row.id,tokens,{caretAnchor:authored.at(-1).id,leave:true});
    }
    this.fractionCursor=null;return this.replace(a.position,a.position,text,origin);
  }
  divisionAddress(p = this.projection()) {
    const state = this.spatial, row = this.divisionProfile(p).read(state);
    if (!row) return null;
    const outerEnd=this.divisionExit(row,p);
    const center = {role:'outside-division',start:outerEnd,end:outerEnd,at:outerEnd,present:true};
    const slot = state.lane === 'center' ? center : row[state.lane];
    const partial = state.lane === 'upper' ? slot.outerStart > row.leftStart : state.lane === 'lower' && slot.outerEnd < row.fullLowerEnd;
    return {...slot,lane:state.lane,owner:row.owner,anchor:row.id,division:row.id,component:'division',
      available:['upper','center','lower'],roles:{upper:'numerator',center:'outside-division',lower:'denominator'},
      partial,canUnfold:!!(slot.bounded && state.unfold === slot.open),componentNode:row.owner,componentEnd:outerEnd,operator:row.id};
  }
  divisionExit(row,p) {
    const shell=p.map.find(m=>m.autoGroup?.kind==='fraction-shell'&&m.autoGroup.operator===row.id&&m.autoGroup.side==='right');
    return shell ? this.mixedCaretPosition(shell.end,this.mixedGhosts(p)) : row.fullLowerEnd;
  }
  setDivision(row, lane, parent = null, unfold = null, closeAfter = null) {
    this.spatial = {division:row.id,lane,parent,unfold,closeAfter};
    this.caret = this.selectionEnd = lane === 'center' ? this.divisionExit(row,this.projection()) : row[lane].at;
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
        if (slot.bounded && slot.open === state.unfold && !p.map.find(m=>m.id===slot.open)?.autoGroup?.mandatory) return this.unfoldDivision(p,row,slot);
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


  indexTarget(profile,position) {
    return profile.rows.filter(r=>r.kind==='variable'&&r.lanes.lower&&!r.lanes.lower.node&&r.lanes.center.at===position)
      .sort((a,b)=>b.depth-a.depth)[0];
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
      available:Object.keys(row.lanes), roles:Object.fromEntries(Object.entries(row.lanes).map(([name,value]) => [name,value.role])), level:row.depth,
      componentNode:row.power||row.owner, componentEnd:row.end, nameEnd:row.nameEnd, list:row.list};
  }
  moveSpatial(direction, repeat = false) {
    if (direction !== 'up' && direction !== 'down') return this.view();
    const address=this.fractionAddress(), state=this.spatial;
    this.fractionCursor=null;
    // Once a fraction has its complete structural route, its two lanes
    // are containers, not substitutes for the tracks of their components.
    const div=this.divisionProfile(), parent=div.read(state);
    const complete=new Set(this.fractionRoute().points.map(q=>q.operator));
    const at=this.caret;
    let lane=address?.role==='numerator'?'upper':address?.role==='denominator'?'lower':parent&&state.lane!=='center'?state.lane:null;
    let owner=address&&lane?div.rows.find(r=>r.id===address.operator):parent;
    if(!state&&!address){
      // A click between source glyphs may have no dedicated fraction edge.
      const containing=div.rows.flatMap(row=>['upper','lower'].filter(l=>complete.has(row.id)&&row[l].start<at&&at<=row[l].end).map(l=>({row,l})))
        .sort((a,b)=>(a.row[a.l].end-a.row[a.l].start)-(b.row[b.l].end-b.row[b.l].start))[0];
      if(containing){owner=containing.row;lane=containing.l;}
    }
    if(owner&&lane&&complete.has(owner.id)){
      const slot=owner[lane], profile=this.spatialProfile();
      const within=r=>r.start>=slot.start&&r.end<=slot.end;
      const global=profile.near(at);
      const local=global&&within(global.row)?global:profile.near(at,slot);
      const nested=div.near(direction,at,slot);
      const rollback=parent&&direction!==(lane==='upper'?'up':'down')&&slot.bounded&&slot.open===state.unfold&&
        !this.projection().map.find(m=>m.id===slot.open)?.autoGroup?.mandatory;
      if(local&&at>local.row.start&&!rollback&&!(nested&&nested.row.id!==owner.id&&nested.row.operator.end===at)){
        const key=local.row.key;
        const next=profile.move({key,lane:local.lane,trail:[]},direction);
        if(next&&(next.lane!==local.lane||next.key!==key))
          return this.setSpatialAddress(profile,next,direction);
      }
    }
    const radicalProfile=this.spatialProfile(),radical=radicalProfile.read(this.spatial);
    if(direction==='up'&&!this.spatial&&!this.fractionAddress()){
      const before=radicalProfile.rows.filter(r=>r.kind==='function'&&(r.list||r.legacyRadical)&&r.start===this.caret).sort((a,b)=>b.depth-a.depth)[0];
      if(before)return this.setSpatialAddress(radicalProfile,{key:before.key,lane:'upper',trail:[{key:before.key,functionReturn:true,outside:'before'}],rootBefore:true},direction);
      const after=radicalProfile.rows.filter(r=>r.kind==='function'&&r.list&&r.lanes.upper.role==='exponent'&&this.projection().map.some(m=>m.owner===r.list&&m.role==='close'&&m.end===this.caret)).sort((a,b)=>b.depth-a.depth)[0];
      if(after)return this.setSpatialAddress(radicalProfile,{key:after.key,lane:'upper',trail:[{key:after.key,functionReturn:true,outside:'after'}]},direction);
    }
    const back=this.spatial?.trail?.at(-1);
    if(direction==='down'&&radical?.lane==='upper'&&(this.spatial?.rootBefore||back?.functionReturn&&back.outside&&back.key===radical.row.key)){
      const at=this.spatial?.rootBefore||back?.outside==='before'?radical.row.start:this.projection().map.find(m=>m.owner===radical.row.list&&m.role==='close')?.end;
      this.spatial=null;this.fractionCursor=null;return this.focus(at??radical.row.end);
    }
    if (direction === 'down' && !this.spatial?.division) {
      const profile = this.spatialProfile(), active = profile.read(this.spatial) || profile.near(this.caret);
      if (active?.lane === 'upper' && active.row.symbol === 'log' && active.row.lanes.upper.present && !back?.functionReturn)
        return this.setSpatialAddress(profile, {key:active.row.key,lane:'lower',trail:[]}, direction);
    }
    const fraction = this.moveDivision(direction, repeat);
    if (fraction) return fraction;
    const profile = this.spatialProfile(), next = profile.move(this.spatial, direction);
    if (!next || next === this.spatial) return this.view();
    return this.setSpatialAddress(profile,next,direction);
  }
  setSpatialAddress(profile,next,direction) {
    const {at,...state}=next;
    // A multi-argument function has a central contact for the argument at
    // the retained source position, not necessarily its final argument.
    if(Number.isInteger(at)&&next.lane==='center'){
      profile=new SpatialAddresses({...this.projection(),tree:this.tree,caret:at},this.registry);
    }
    const target = profile.read(next);
    if (!target) return this.view();
    const slot=target.row.lanes[target.lane];
    this.spatial = state;
    this.caret = this.selectionEnd = Number.isInteger(at)&&at>=slot.start&&at<=slot.end?at:slot.at;
    this.focusHint = null;
    this.lastAddress = this.addressAt(this.caret);
    this.log({type:'SPATIAL', direction, lane:target.lane, anchor:target.row.anchor, position:this.caret});
    return this.view();
  }
  inputSpatial(text, origin, start = this.caret, end = start) {
    const p = this.projection();
    const exit=this.spatialExit(this.spatialAddress(p),start,end,p);
    if(exit){
      const rules=this.registry.integrations.filter(r=>r.law==='collection.link'&&r.scale==='symbol');
      // Keep a decimal separator local until the second symbol disambiguates it.
      const prev=p.map.findLast(t=>t.end===start);
      const fused=rules.find(r=>r.source[1]===text&&r.source[0]===prev?.char);
      if(fused&&start<exit.position){
        const fences=this.divisionMembers(p,start,exit.position);
        const tokens=[...fences,this.fresh(fused.result,origin,prev.id)];
        return this.replace(prev.start,exit.position,tokens.map(t=>t.char).join(''),origin,null,tokens,
          {caretAnchor:tokens.at(-1).id,leave:true});
      }
      const prefix=rules.some(rule=>{
        if(rule.source[0]!==text[0]||!this.proposalsAt(exit.position).some(p=>p.law===rule.law))return false;
        if(text.startsWith(rule.source.join('')))return true;
        const decimal=this.registry.decimal.includes(text[0])&&this.registry.alphabets.digit(prev?.char||'');
        return !decimal&&!this.proposalsAt(start).some(p=>p.role==='separator'&&p.accepts.includes(text[0]));
      });
      if(prefix||text===exit.close||exit.relations.includes(text[0])){
        this.spatial=null;
        return text===exit.close ? this.focus(exit.position) : this.replace(exit.position,exit.position,text,origin);
      }
    }
    if (this.spatial?.division) return this.editDivision(text,origin,start,end);
    const active = this.spatialProfile(p).read(this.spatial);
    if (!active) { this.spatial = null; return this.replace(start,end,text,origin); }
    const {row, lane} = active, slot = row.lanes[lane];
    // A simple exponent entered from the end of a call returns to the
    // main line at an operator. Explicitly grouped exponents stay editable.
    if(slot.role==='exponent'&&slot.present&&!slot.bounded&&start===end&&start===slot.end&&
       (Object.hasOwn(this.registry.arithmetic,text[0])&&text[0]!=='^'||this.registry.blocks.unod.postfix.includes(text[0])||
        this.registry.alphabets.letter(text[0])&&row.kind==='function'&&this.spatial.trail?.at(-1)?.outside==='after')){
      const host=this.spatialProfile(p).rows.find(r=>r.kind==='function'&&
        (r.key===row.key&&r.list&&p.map.some(m=>m.owner===r.list&&m.role==='close')||
         r.lanes.center.end===end&&r.start<row.start&&r.end===end&&!p.map.some(m=>m.owner===r.list&&m.role==='open')));
      if(host){
        this.spatial=null;
        return this.replace(host.end,host.end,text,origin);
      }
    }
    // A shorthand radical has no closing token. Materialize its boundary
    // only when the user explicitly exits and continues on the outer line.
    if(row.kind==='root-external'&&lane==='center'&&start===end&&end===row.nameEnd&&
       p.map.some(m=>m.id===row.anchor&&m.char==='√')&&text&&!/^[=<>≤≥≠∧∨&),;]/u.test(text)){
      const body=this.spatialProfile(p).rows.find(r=>r.legacyRadical&&r.owner===row.owner)?.lanes.center;
      if(body?.present){
        const name=[...'root'].map(c=>this.fresh(c,'AUTO',row.anchor));
        const args=pairedFrame('(',')',this.divisionMembers(p,body.start,body.end),c=>this.fresh(c,'AUTO',row.anchor));
        const tail=[...text].map(c=>this.fresh(c,origin,row.anchor));
        const tokens=[...name,...args,...tail];
        return this.replace(row.start,end,tokens.map(t=>t.char).join(''),origin,row.anchor,tokens,
          {caretAnchor:tail.at(-1).id,leave:true});
      }
    }
    if(row.kind==='root-external'&&lane==='upper'&&!slot.operator&&p.map.find(m=>m.id===row.anchor)?.char==='√'){
      // An exterior power must bind to the entire unary radical, not its
      // last operand. Promote the shorthand in the same authored edit.
      const body=this.spatialProfile(p).rows.find(r=>r.legacyRadical&&r.owner===row.owner)?.lanes.center;
      if(body?.present){
        const name=[...'root'].map(c=>this.fresh(c,'AUTO',row.anchor)),members=this.divisionMembers(p,body.start,body.end);
        const args=pairedFrame('(',')',members,c=>this.fresh(c,'AUTO',row.anchor));
        const op=this.fresh('^','AUTO',row.anchor),authored=[...text].map(c=>this.fresh(c,origin,row.anchor));
        const atom=[...text].every(this.registry.alphabets.digit)||[...text].length===1&&this.registry.alphabets.letter(text);
        const power=atom?authored:pairedFrame('(',')',authored,c=>this.fresh(c,'AUTO',row.anchor));
        const tokens=[...name,...args,op,...power],next={key:'root-external:'+name[0].id,lane:'upper',trail:[]};
        return this.replace(row.start,row.nameEnd,tokens.map(t=>t.char).join(''),origin,row.anchor,tokens,{caretAnchor:authored.at(-1).id,next});
      }
    }
    if(row.legacyRadical){
      // A shorthand root is promoted only on authoring an explicit degree.
      // Its radicand identities and the undo snapshot survive.
      if(lane==='upper'){
        const name=[...'root'].map(c=>this.fresh(c,'AUTO',row.anchor)),members=this.divisionMembers(p,row.lanes.center.start,row.lanes.center.end);
        const sep=this.fresh(';','AUTO',row.anchor),authored=[...text].map(c=>this.fresh(c,origin,row.anchor));
        const args=pairedFrame('(',')',[...members,sep,...authored],c=>({...this.fresh(c,'AUTO',row.anchor),spatialCause:{role:'arguments'}}));
        const next={key:'function:'+name[0].id,lane:'upper',trail:[],rootBefore:this.spatial.rootBefore};
        const tokens=[...name,...args];
        return this.replace(row.start,row.end,tokens.map(t=>t.char).join(''),origin,row.anchor,tokens,{caretAnchor:authored.at(-1).id,next});
      }
      if(text===')'&&start===end&&end===slot.end&&slot.present){
        const external=this.spatialProfile(p).rows.find(r=>r.kind==='root-external'&&r.owner===row.owner);
        if(external)return this.setSpatialAddress(this.spatialProfile(p),{key:external.key,lane:'center',trail:[]},'right');
      }
      return this.replace(start,end,text,origin,row.anchor,null,{next:this.spatial});
    }
    const base = slot.role === 'base' && slot.present && [...walk(this.tree)].find(n => n.id === slot.node);
    if (base && (text === '(' || text === ';') && start === end && end === slot.end && this.builder.complete(base)) {
      const next = {...this.spatial, lane:'center'};
      if (!row.lanes.center.needsSeparator) return this.setSpatialAddress(this.spatialProfile(p),next,'argument');
      const separator = {...this.fresh(';',origin,row.anchor),
        spatialCause:{anchor:row.anchor, lane:'center', role:'argument'}};
      return this.replace(slot.end,slot.end,';',origin,row.anchor,[separator],{caretAnchor:separator.id,next});
    }
    if((slot.role==='argument' && ['log','root','sqrt'].includes(row.symbol)) && text===')' && start===end && end===slot.end){
      const close=p.map.find(t=>t.owner===row.list&&t.role==='close');
      if(close){this.spatial=null;return this.focus(close.end);}
    }
    if(slot.role==='indices'){
      const open=p.map.find(t=>t.id===slot.open),close=p.map.find(t=>t.id===slot.close);
      if(start===end&&close&&text===close.char&&start===slot.end)
        return this.setSpatialAddress(this.spatialProfile(p),{...this.spatial,lane:'center'},'up');
      if(!slot.present&&open&&close&&start===end&&start===slot.start&&['[','{'].includes(text)){
        const pair=pairedFrame(text,this.registry.groups[text],[],c=>this.fresh(c,c===text?origin:'AUTO',row.anchor));
        return this.replace(open.start,close.end,pair.map(t=>t.char).join(''),origin,row.anchor,pair,{caretAnchor:pair[0].id,next:this.spatial});
      }
      if(![...text].every(c=>this.registry.alphabets.index(c)||c===',')){
        this.lastRejection={char:text,reason:'В нижнем регистре допустимы только индексы и разделители'};return this.view();
      }
    }
    if (slot.role === 'content') {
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
  editSpatialTokens(p, row, lane, slot, text, origin, {wrapExponent = null,start=this.caret,end=start} = {}) {
    const cause = {anchor:row.anchor, lane, role:slot.role, explicitGroup:slot.role === 'argument' && text.startsWith('(')};
    const token = (char, source = 'AUTO', role = cause.role) => ({...this.fresh(char,source,row.anchor), spatialCause:{...cause,role}});
    const authored = Array.from(text, char => token(char,origin));
    const frame = (open, close, content, role = cause.role) => pairedFrame(open,close,content,c => token(c,'AUTO',role));
    const existing = (start,end) => p.entries.slice(this.tokenIndex(start,p.entries),this.tokenIndex(end,p.entries));
    let input = authored;
    if (wrapExponent) {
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
      const separator = row.lanes.lower || slot.role==='degree' ? token(';') : null;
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
  // Only fully selected operands or statements, at one structural level. No outward snapping.
  selectionOperands(start,end,p=this.projection()) {
    if(start>=end)return null;
    const candidates=[], allowed=new Set(['number','variable','quantity','function','unod','binod','expression']);
    const logicalKinds=new Set(['relation','collection']);
    const arithmetic=n=>n?.kind==='binod'&&['+','-','−','*','×','·',':','/','÷','^'].includes(n.meta.operator)&&
      !n.meta.grouped&&!n.meta.derived&&n.parts.every(t=>isNode(t)||t?.hole||isToken(t)&&t.role==='operator'&&['+','-','−','*','×','·',':','/','÷','^'].includes(t.char));
    const radical=n=>n?.kind==='unod'&&n.meta.position==='prefix'&&n.parts[0]?.char==='√';
    // Source-ordered arithmetic spine. Only partial transparent branches
    // are opened; complete operands and other block families remain atomic.
    const ghost=n=>this.fractionShells&&n?.kind==='expression'&&n.meta.grouped&&n.parts[0]?.autoGroup?.mandatory;
    const signedFraction=n=>signedPrefix(n)&&ghost(n.parts[1])&&n.parts[1].parts[0]?.autoGroup?.kind==='fraction-shell';
    const spine=function*(n){
      for(const part of n.parts){
        if(isToken(part)&&part.autoGroup?.mandatory)continue;
        if((arithmetic(part)||radical(part)||ghost(part)||signedFraction(part))&&!contained(p.ranges.get(part.id)))yield* spine(part);
        else yield part;
      }
    };
    const contained=r=>r?.ids.length&&r.start>=start&&r.end<=end;
    const add=(a,b,owner,ids,level='math')=>{
      if(a>=b||a<start||b>end)return;
      const slice=p.map.filter(m=>m.end>a&&m.start<b);
      if(!slice.length||slice.some(m=>m.draft||m.start<a||m.end>b)||slice[0].start!==a||slice.at(-1).end!==b)return;
      if(ids&&slice.some(m=>!ids.has(m.id)))return;
      candidates.push({start:a,end:b,owner,level});
    };
    const visit=n=>{
      if(!isNode(n))return;
      const r=p.ranges.get(n.id);
      if(!r?.ids.length||r.end<=start||r.start>=end)return;
      if(logicalKinds.has(n.kind)&&contained(r)&&this.builder.complete(n)){
        add(r.start,r.end,n.id,new Set(r.ids),'logic');return;
      }
      if(allowed.has(n.kind)&&(n.kind!=='expression'||n.meta.grouped)&&contained(r)&&this.builder.complete(n)){
        add(r.start,r.end,n.id,new Set(r.ids));return;
      }
      const logical=n.kind==='collection';
      if(logical||arithmetic(n)||radical(n)||ghost(n)||signedFraction(n)){
        let run=[];
        const flush=()=>{
          if(run.length){const a=p.ranges.get(run[0].id),b=p.ranges.get(run.at(-1).id);add(a.start,b.end,n.id,new Set(r.ids),logical?'logic':'math');}
          run=[];
        };
        for(const part of logical?n.parts:spine(n)){
          if(isNode(part)){
            if((!logical||logicalKinds.has(part.kind))&&contained(p.ranges.get(part.id))&&this.builder.complete(part))run.push(part);
            else {flush();visit(part);}
          }else if(!isToken(part)||part.role!==(logical?'logical':'operator'))flush();
        }
        flush();return;
      }
      // A quantity is atomic across its unit boundary, but its scalar is
      // itself an operand. Never descend into the dimension or across it.
      if(n.kind==='quantity'){
        const scalar=children(n).find(k=>!['unit_name','compound_unit'].includes(k.kind));
        const value=p.ranges.get(scalar?.id);
        if(value&&start>=value.start&&end<=value.end)visit(scalar);
        return;
      }
      if(['number','variable','unit_name','compound_unit','function_name','index_list','domain'].includes(n.kind))return;
      for(const child of children(n))visit(child);
    };
    visit(this.tree);
    // A selected complete statement wins over any internal arithmetic
    // candidate. A partial logical crossing is not an arithmetic operand.
    const logical=candidates.filter(c=>c.level==='logic');
    const crossesLogic=p.map.some(m=>m.end>start&&m.start<end&&['comparison','logical'].includes(m.role));
    if(!logical.length&&crossesLogic)return null;
    const pool=logical.length?logical:candidates;
    const unique=[...new Map(pool.map(c=>[c.start+':'+c.end,c])).values()];
    const maximal=unique.filter(c=>!unique.some(d=>d!==c&&d.start<=c.start&&d.end>=c.end));
    if(maximal.length!==1)return null;
    const plan=maximal[0];
    // An implicit product has adjacent operands without an intervening token.
    // Use its registered implicit-opening law rather than guessing from glyphs.
    const implicit=plan.level==='math'&&[...walk(this.tree)].some(n=>n.kind==='binod'&&n.meta.implicit&&n.parts.some((part,i)=>{
      const prior=n.parts[i-1];
      return isNode(part)&&isNode(prior)&&p.ranges.get(part.id)?.start===plan.start&&p.ranges.get(prior.id)?.end===plan.start;
    }));
    const quantity=[...walk(this.tree)].find(n=>{
      if(n.kind!=='quantity')return false;
      const scalar=children(n).find(k=>!['unit_name','compound_unit'].includes(k.kind)),r=p.ranges.get(scalar?.id);
      return r&&plan.start>=r.start&&plan.end<=r.end;
    });
    return {...plan,implicit,revision:this.revision,...(quantity?{quantity:quantity.id}:{})};
  }
  // A selected authored pair is removable, not its contents. A unique
  // outermost pair is required; disjoint selections are ambiguous.
  unwrapSelectionPlan(start,end,p=this.projection()){
    if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||start>=end||end>p.text.length)return null;
    const plans=[];
    for(const n of walk(this.tree)){
      if(!(n.meta.grouped&&['expression','collection'].includes(n.kind)||n.kind==='unod'&&n.meta.position==='circumfix')||!this.builder.complete(n))continue;
      const a=n.parts.find(t=>t.role==='open'),z=n.parts.findLast(t=>t.role==='close');
      if(!a||!z||z.pairedWith!==a.id||a.autoGroup||z.autoGroup||a.origin==='AUTO')continue;
      const l=p.map.find(t=>t.id===a.id),r=p.map.find(t=>t.id===z.id);
      if(!l||!r||l.start<start||r.end>end||p.map.some(m=>m.draft&&m.start>=l.start&&m.end<=r.end))continue;
      plans.push({start:l.start,end:r.end,owner:n.id,open:a.id,close:z.id,kind:n.kind==='unod'?'module':'group'});
    }
    const outer=plans.filter(a=>!plans.some(b=>a!==b&&b.start<=a.start&&b.end>=a.end));
    return outer.length===1?{...outer[0],revision:this.revision}:null;
  }
  unwrapSelection(start,end){
    const p=this.projection(),plan=this.unwrapSelectionPlan(start,end,p);
    if(!plan)return this.view();
    const from=this.tokenIndex(plan.start,p.entries),to=this.tokenIndex(plan.end,p.entries),body=p.entries.slice(from+1,to-1);
    // Keep an explicit separation when releasing an implicit product.
    // In particular, 2(3) must not fuse into the number 23.
    const semantic=t=>t.origin!=='AUTO';
    const original=p.entries.filter(t=>t.id!==plan.open&&t.id!==plan.close);
    const expected=original.filter(semantic).map(t=>t.id);
    const validate=builder=>{
      const q=this.projection(builder);
      return this.valid(builder)&&!q.entries.some(t=>t.id===plan.open||t.id===plan.close)&&
        q.entries.filter(semantic).map(t=>t.id).join('|')===expected.join('|')&&
        (!this.fractionShells||p.map.filter(t=>t.autoGroup?.mandatory).every(t=>q.map.some(m=>m.id===t.id)));
    };
    let replacement=body;
    const nodes=[...walk(this.tree)];
    const implicit=nodes.some(n=>n.kind==='binod'&&n.meta.implicit&&n.parts.some((part,i)=>part.id===plan.owner&&isNode(n.parts[i-1])));
    const after=nodes.some(n=>n.kind==='binod'&&n.meta.implicit&&n.parts.some((part,i)=>part.id===plan.owner&&isNode(n.parts[i+1])));
    if(implicit)replacement=[this.fresh('*','AUTO',plan.open),...replacement];
    if(after)replacement=[...replacement,this.fresh('*','AUTO',plan.close)];
    // Releasing the sole authored denominator barrier exposes a bare
    // division chain again. Reuse the same left-associative rotation.
    const slot=nodes.find(n=>n.parts[0]?.autoGroup?.mandatory&&n.parts[0].autoGroup.kind==='denominator'&&n.parts[1]?.id===plan.owner);
    const rotate=slot?[slot.parts[0].autoGroup.operator]:[];
    return this.replace(plan.start,plan.end,replacement.map(t=>t.char).join(''),'USER',plan.owner,replacement,{caretAnchor:replacement.at(-1)?.id,leave:true,validate,rotate});
  }
  wrapSelection(start,end,kind) {
    if(!['group','module','root'].includes(kind))return this.view();
    const p=this.projection(),plan=this.selectionOperands(start,end,p);
    if(!plan||kind!=='group'&&plan.level==='logic')return this.view();
    const from=this.tokenIndex(plan.start,p.entries),to=this.tokenIndex(plan.end,p.entries),source=p.entries;
    const crossing=new Set();
    if(this.fractionShells){
      const inside=new Set(source.slice(from,to).map(t=>t.id)),pairs=new Map();
      for(const t of source)if(t.autoGroup?.mandatory){
        const key=t.autoGroup.id,rec=pairs.get(key)||{operator:t.autoGroup.operator,count:0};
        if(inside.has(t.id))rec.count++;pairs.set(key,rec);
      }
      for(const q of pairs.values())if(q.count===1)crossing.add(q.operator);
    }
    const retain=t=>!t.autoGroup?.mandatory||!crossing.has(t.autoGroup.operator);
    const body=source.slice(from,to).filter(retain);
    const open=kind==='module'?'|':'(',close=kind==='module'?'|':')';
    const frame=pairedFrame(open,close,body,(char,side)=>{
      const t=this.fresh(char,'USER',plan.owner);
      if(kind!=='root'||plan.quantity){
        const type=kind==='root'?'group':kind;
        t.choice=type+'.'+(side==='left'?(type==='group'&&plan.implicit?'implicit-open':'open'):'close');
      }
      return t;
    });
    const first=frame[0],last=frame.at(-1);
    let replacement=frame;
    if(kind==='root'){
      if(plan.quantity){
        // Registered quantity scalars exclude function nodes. A unary
        // radical enclosed as a scalar stays inside the same quantity.
        const radicand=[this.fresh('√','USER',plan.owner),...frame];
        replacement=pairedFrame('(',')',radicand,(char,side)=>{
          const t=this.fresh(char,'USER',plan.owner);
          t.choice='group.'+(side==='left'?(plan.implicit?'implicit-open':'open'):'close');
          return t;
        });
      }else frame.unshift(...Array.from('root',c=>this.fresh(c,'USER',plan.owner)));
    }
    const combined=[...source.slice(0,from).filter(retain),...replacement,...source.slice(to).filter(retain)];
    const semantic=t=>!this.fractionShells||!t.autoGroup?.mandatory;
    const expected=combined.filter(semantic).map(t=>t.id);
    const validate=builder=>{
      const q=this.projection(builder),actual=q.entries.filter(semantic);
      if(actual.length!==expected.length||actual.some((t,i)=>t.id!==expected[i]))return false;
      const wrapped=[...walk(builder.top.root)].find(n=>n.parts.some(t=>t.id===first.id&&t.role==='open')&&n.parts.some(t=>t.id===last.id&&t.role==='close'));
      if(!wrapped||!builder.complete(wrapped)||
        !(kind==='root'?(plan.quantity?wrapped.kind==='expression'&&wrapped.meta.grouped:wrapped.kind==='argument_list'):kind==='group'?wrapped.kind===(plan.level==='logic'?'collection':'expression')&&wrapped.meta.grouped:wrapped.kind==='unod'&&wrapped.meta.position==='circumfix'))return false;
      if(plan.quantity){
        const old=[...walk(this.tree)].find(n=>n.id===plan.quantity);
        const unit=children(old).find(n=>['unit_name','compound_unit'].includes(n.kind));
        const ids=[...characters(unit)].map(t=>t.id).join('|');
        // The new wrapper must actually belong to the scalar of the
        // quantity with precisely the original dimension tokens.
        return [...walk(builder.top.root)].some(n=>{
          if(n.kind!=='quantity'||!builder.complete(n))return false;
          const u=children(n).find(k=>['unit_name','compound_unit'].includes(k.kind)),scalar=children(n).find(k=>k!==u);
          return u&&[...characters(u)].map(t=>t.id).join('|')===ids&&[...walk(scalar)].some(k=>k.id===wrapped.id);
        });
      }
      return true;
    };
    // Preserve original selection in Undo; insert a single paired transaction.
    if(crossing.size)return this.replace(0,p.text.length,combined.map(t=>t.char).join(''),'USER',plan.owner,combined,{caretAnchor:last.id,leave:true,validate});
    return this.replace(plan.start,plan.end,replacement.map(t=>t.char).join(''),'USER',plan.owner,replacement,{caretAnchor:replacement.at(-1).id,leave:true,validate});
  }
  // A main-line power acts on the completed fraction. Explicit numerator /
  // denominator editing continues to use the normal spatial executor.
  externalFractionPower(p,position,origin) {
    const rows=this.divisionProfile(p).rows.filter(r=>r.fullLowerEnd===position&&r.lower.present);
    const row=rows.sort((a,b)=>a.leftStart-b.leftStart||b.operator.start-a.operator.start)[0];
    if(!row)return null;
    const owner=[...walk(this.tree)].find(n=>n.id===row.owner);
    if(!owner||p.map.some(t=>t.draft&&t.start>=row.leftStart&&t.end<=position))return null;
    const index=owner.parts.findIndex(t=>t.id===row.id);
    if(index<1||owner.parts.slice(0,index+2).some(t=>t.hole||isNode(t)&&!this.builder.complete(t)))return null;
    const members=this.divisionMembers(p,row.leftStart,position);
    if(!members.length)return null;
    const frame=pairedFrame('(',')',members,c=>this.fresh(c,'AUTO',row.id),{kind:'fraction-power',operator:row.id});
    const power=this.fresh('^',origin,row.id),tokens=[...frame,power];
    return this.replace(row.leftStart,position,tokens.map(t=>t.char).join(''),origin,row.id,tokens,{caretAnchor:power.id,leave:true});
  }
  // A root degree exits to the vacant radicand or the exterior of the
  // completed call. Mandatory trailing fraction fences are transparent.
  rootDegreeExit(p=this.projection(),includeExponent=false) {
    if(this.caret!==this.selectionEnd)return null;
    const profile=this.spatialProfile(p),active=profile.read(this.spatial),fraction=this.fractionAddress(p);
    const eligible=r=>r.lanes.upper.role==='degree'||includeExponent&&r.kind==='function'&&r.lanes.upper.role==='exponent';
    let row=active?.lane==='upper'&&eligible(active.row)?active.row:null;
    const fractionOutside=fraction?.edge==='after'||this.spatial?.division&&this.spatial.lane==='center';
    if(!row&&(!this.spatial&&!fraction||fractionOutside))
      row=profile.rows.filter(r=>eligible(r)&&r.lanes.upper.present&&r.lanes.upper.start<=this.caret&&this.caret<=r.lanes.upper.end).sort((a,b)=>b.depth-a.depth)[0];
    if(!row)return null;
    const slot=row.lanes.upper;
    if(this.caret<slot.start||this.caret>slot.end)return null;
    const tail=p.map.filter(m=>m.start>=this.caret&&m.end<=slot.end);
    if(this.caret!==slot.end&&(!tail.length||tail[0].start!==this.caret||tail.at(-1).end!==slot.end||
       tail.some(m=>!m.autoGroup?.mandatory||m.autoGroup.side!=='right')))return null;
    const degree=slot.node&&[...walk(this.tree)].find(n=>n.id===slot.node);
    if(slot.present&&(!degree||!this.builder.complete(degree)))return null;
    if(slot.role==='degree'&&!slot.present&&p.map.some(t=>t.owner===row.list&&t.role==='separator'))return null;
    const center=row.lanes.center,close=p.map.find(t=>t.owner===row.list&&t.role==='close');
    if(row.lanes.lower?.role==='base'&&!row.lanes.lower.present)return {key:row.key,lane:'lower',position:row.lanes.lower.at};
    if(!center.present)return {key:row.key,lane:'center',position:center.at};
    const radicand=center.node&&[...walk(this.tree)].find(n=>n.id===center.node);
    if((!close&&!row.legacyRadical)||!radicand||!this.builder.complete(radicand))return null;
    return {position:close?.end??row.end};
  }
  rootHorizontal(direction,p=this.projection()){
    if(this.caret!==this.selectionEnd)return null;
    const profile=this.spatialProfile(p),active=profile.read(this.spatial),pos=this.caret;
    if(active?.row.kind==='function'&&active.lane==='upper'){
      if(direction==='right')return this.rootDegreeExit(p,true)||(pos===active.row.lanes.upper.end?{stay:true}:null);
      if(pos===active.row.lanes.upper.start)return {stay:true};
      return null;
    }
    const rows=profile.rows.filter(r=>r.kind==='function'&&(r.list||r.legacyRadical)).sort((a,b)=>b.depth-a.depth);
    const callEnd=r=>p.map.find(m=>m.owner===r.list&&m.role==='close')?.end??(r.legacyRadical?r.end:null);
    const inside=r=>active?.row.key===r.key&&active.lane==='center';
    const center=(r,at)=>({key:r.key,lane:'center',position:at});
    const outside=(r,at)=>({position:at,external:r.legacyRadical&&at===r.end?profile.rows.find(x=>x.kind==='root-external'&&x.owner===r.owner)?.key:null});
    for(const r of rows){
      const a=r.lanes.center,end=callEnd(r);
      const radical=r.lanes.upper.role==='degree',list=profile.nodes.get(r.list),first=argumentSlots(list||{parts:[]})[0];
      const left=radical||r.symbol==='log'?a.start:profile.range(first)?.start??a.start;
      const nameEdge=p.map.find(m=>m.owner===r.list&&m.role==='open')?.start??r.nameEnd;
      if(direction==='right'&&(radical?pos===r.start:pos===nameEdge))return left===a.start?center(r,left):outside(r,left);
      if(direction==='left'&&pos===left&&(inside(r)||!this.spatial&&left!==r.start&&left!==end))return outside(r,radical?r.start:nameEdge);
      if(direction==='right'&&end!=null&&a.present&&pos===a.end&&(inside(r)||!this.spatial))return outside(r,end);
      if(direction==='left'&&end!=null&&pos===end&&!inside(r)&&(!r.legacyRadical||!this.spatial||active?.row.kind==='root-external'))return center(r,a.end);
    }
    return direction==='right'?this.rootDegreeExit(p,true):null;
  }
  moveRootHorizontal(direction){
    const target=this.rootHorizontal(direction);if(!target||target.stay)return this.view();
    this.fractionCursor=null;
    if(target.key)return this.setSpatialAddress(this.spatialProfile(),{key:target.key,lane:target.lane,at:target.position,trail:[]},direction);
    if(target.external)return this.setSpatialAddress(this.spatialProfile(),{key:target.external,lane:'center',trail:[]},direction);
    this.spatial=null;return this.focus(target.position);
  }
  detachRoot(origin,p=this.projection()){
    if(this.caret!==this.selectionEnd)return null;
    const profile=this.spatialProfile(p),active=profile.read(this.spatial);
    if(active?.lane==='upper'||this.fractionAddress(p))return null;
    const row=profile.rows.filter(r=>r.kind==='function'&&(r.list||r.legacyRadical)&&(r.lanes.center.start===this.caret||r.lanes.lower?.role==='base'&&r.lanes.lower.start===this.caret||p.map.find(m=>m.owner===r.list&&m.role==='open')?.end===this.caret))
      .sort((a,b)=>b.depth-a.depth)[0];
    if(!row)return null;
    if(row.legacyRadical)return this.replace(row.start,row.nameEnd,'',origin,row.anchor,null,{leave:true});
    const open=p.map.find(m=>m.owner===row.list&&m.role==='open'),close=p.map.find(m=>m.owner===row.list&&m.role==='close');
    if(!open||!close)return null;
    const owner=profile.nodes.get(row.owner),name=children(owner).find(n=>n.kind==='function_name');
    const names=[...characters(name)],atomic=row.lanes.upper.role==='degree';
    const keep=atomic?[]:names.slice(0,-1),remove=new Set((atomic?names:names.slice(-1)).map(t=>t.id));
    if(!remove.size)return null;
    const tokens=this.divisionMembers(p,row.start,close.end).filter(t=>!remove.has(t.id)).map(t=>t.id===open.id?{...t,detachedArguments:true,detachedNameIds:keep.map(n=>n.id),detachedSymbol:row.symbol,detachedLeft:p.map.findLast(m=>m.end<=row.start)?.id,detachedAnchor:row.anchor,enclosureFamily:'arguments'}:t);
    return this.replace(row.start,close.end,tokens.map(t=>t.char).join(''),origin,row.anchor,tokens,{caretAnchor:keep.at(-1)?.id||open.id,leave:true,
      validate:b=>[...walk(b.top.root)].some(n=>n.kind==='argument_list'&&(n.meta.detached||n.meta.awaitingName||n.meta.registration==='registered')&&n.parts[0]?.id===open.id)});
  }
  finishRootDegree() {
    const exit=this.rootDegreeExit();if(!exit)return null;
    this.fractionCursor=null;
    if(exit.key)return this.setSpatialAddress(this.spatialProfile(),{key:exit.key,lane:exit.lane,trail:[]},'right');
    this.spatial=null;return this.focus(exit.position);
  }
  statementEnd(position,p=this.projection()){
    // Cross only contiguous system closures. Authored pairs keep their scope.
    for(const m of p.map){
      if(m.end<=position)continue;
      if(m.start!==position||m.role!=='close'||!m.autoGroup)break;
      position=m.end;
    }
    return position;
  }
  // Same boundary rule serves both dispatch and the presentation. No speculative edits.
  spatialExit(slot, start, end, p = this.projection()) {
    if(!slot||start!==end||start!==slot.end||slot.componentEnd<end)return null;
    if(slot.role==='indices'){
      const close=p.map.find(t=>t.id===slot.close&&t.owner===slot.node&&t.role==='close');
      const list=close&&[...walk(this.tree)].find(n=>n.id===slot.node&&n.kind==='index_list');
      if(!slot.present||!list)return null;
      const filled=this.builder.complete(list)&&list.meta.items.every(item=>item.ids.length);
      const R=this.registry;
      const operators=filled&&R.indexBoundaryExit?[...Object.keys(R.arithmetic),...R.blocks.unod.postfix]:[];
      return {position:this.statementEnd(close.end,p),operatorAt:close.end,operators,owner:slot.owner,role:'outside',close:null,
        relations:[...statementOperators(R),...operators].join('')};
    }
    const arithmetic=['numerator','denominator','exponent'].includes(slot.role);
    if(!arithmetic&&(!slot.present||!slot.bounded&&slot.argIndex==null))return null;
    const close=p.map.find(t=>t.id===slot.close);
    const R=this.registry;
    return {position:this.statementEnd(slot.componentEnd,p),owner:slot.componentNode,role:'outside',
      relations:statementOperators(R).join(''),close:arithmetic?close?.char||null:null};
  }
  // The keyboard may deliver one letter at a time. Keep unfinished words
  // outside the algebra and commit only canonical links to edit history.
  logicalInput(event) {
    const pending=this.logicalDraft;
    this.logicalDraft=null;
    if(pending && ['DELETE','FRACTION_DELETE'].includes(event.type) && event.direction!=='forward'){
      if(pending.word.length)this.logicalDraft={...pending,word:pending.word.slice(0,-1)};
      return null;
    }
    if(!['INSERT','REPLACE'].includes(event.type)||!event.text)return event;
    const start=event.start??event.position??this.caret,end=event.end??event.position??this.selectionEnd;
    const words=this.registry.logicalWords;
    const text=event.text.replace(/ (или|и|and|or) */giu,(_,word)=>words[word.toUpperCase()]);
    if(start!==end)return {...event,text};
    const left=this.projection().text.slice(0,start);
    if(!pending?.word&&text===' '&&!left.endsWith(',')){
      if(this.registry.logical.includes(left.at(-1)))return null;
      const exit=this.spatialExit(this.spatialAddress(),start,end);
      if(this.proposalsAt(exit?.position??this.statementEnd(start)).some(p=>p.law==='collection.link')){
        this.logicalDraft={word:'',start};
        this.lastRejection=null;
        return null;
      }
    }
    // И is also the prefix of ИЛИ. Keep keyboard words outside history
    // until the delimiter or the first character of the next statement.
    if(pending?.start===start){
      const word=pending.word+text,key=word.toUpperCase();
      if(Object.keys(words).some(w=>w.startsWith(key))){
        this.logicalDraft={start,word};
        return null;
      }
      const link=words[pending.word.toUpperCase()];
      if(link)return {...event,text:link+text.trimStart()};
      if(pending.word)return {...event,text:pending.word+text};
    }
    return {...event,text};
  }
  dispatch(event) {
    event=this.logicalInput(event);
    if(!event)return this.view();

    if(!isEditingEvent(event.type))return this.#execute(event);
    const navigation=this.#navigation(), revision=this.revision, rejection=this.lastRejection;
    this.#editNavigation=navigation;
    try {
      const result=this.#execute(event);
      if(this.revision!==revision&&!this.lastRejection){
        const full=event.type==='REPLACE'&&event.start===0&&event.end===this.history.at(-1)?.assembly.tokens.reduce((n,t)=>n+t.char.length,0);
        if(!this.tokens.length||full&&!event.preserveConditions)this.conditions=[];
        if(event.type==='REPLACE'&&event.conditions?.length)
          this.conditions=[...new Set([...this.conditions,...event.conditions])];
        result.conditions=[...this.conditions];
      }
      if(this.lastRejection&&this.lastRejection!==rejection&&this.revision===revision){
        Object.assign(this,navigation);
        return this.view();
      }
      return result;
    } finally {
      this.#editNavigation=null;
    }
  }
  #execute(event) {
    const {type} = event;
    if(type==='FRACTION_FOCUS')return this.focusFraction(event);
    if(type==='FRACTION_DELETE'){
      const result=this.deleteFractionBoundary(event.direction);if(result)return result;
      const a=this.fractionAddress();if(a&&a.role!=='outside')this.spatial={division:a.operator,lane:a.role==='numerator'?'upper':'lower'};
      this.fractionCursor=null;
      return this.#execute({...event,type:'DELETE'});
    }
    if(type==='UNWRAP_SELECTION')return this.unwrapSelection(event.start,event.end);
    if(type==='WRAP_SELECTION')return this.wrapSelection(event.start,event.end,event.kind);
    if(type==='DELETE_SELECTION'){
      const {start,end}=event;
      if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||start>=end||end>this.projection().text.length)return this.view();
      return this.replace(start,end,'','USER',null,null,{leave:true});
    }
    if(type==='ROOT_DEGREE_FOCUS'){
      const profile=this.spatialProfile(),row=profile.rows.find(r=>r.owner===event.owner&&r.lanes.upper.role==='degree');
      if(!row)return this.view();
      this.fractionCursor=null;
      return this.setSpatialAddress(profile,{key:row.key,lane:'upper',trail:[]},'up');
    }
    if(type==='ROOT_DEGREE_EXIT')return this.finishRootDegree()||this.view();
    if(type==='RADICAL_CONTACT'){
      const profile=this.spatialProfile(),row=profile.rows.find(r=>r.key===event.key);
      if(!row||!(row.legacyRadical||row.kind==='root-external'))return this.view();
      this.fractionCursor=null;
      return this.setSpatialAddress(profile,{key:row.key,lane:'center',trail:[]},event.outside?'right':'left');
    }
    if(type==='ROOT_HORIZONTAL')return this.moveRootHorizontal(event.direction);
    if (type === 'SPATIAL') return this.moveSpatial(event.direction, !!event.repeat);
    if (type === 'SET_SIMPLIFIED_ARGUMENTS') { this.simplifiedArguments = !!event.enabled; return this.view(); }
    if (type === 'SELECT') {
      const {start,end,backward}=event, p=this.projection();
      if(!isSymbolOffset(p.text,start)||!isSymbolOffset(p.text,end)||start>end)return this.view();
      if(start!==this.caret||end!==this.selectionEnd){
        const slot=this.spatialAddress(p);
        if(!slot||start<slot.start||end>slot.end)this.spatial=null;
        this.fractionCursor=this.focusHint=null;
        this.caret=start;this.selectionEnd=end;this.lastAddress=this.addressAt(start);
      }
      this.selectionBackward=start<end&&!!backward;
      return this.view();
    }
    if (type === 'FOCUS') {
      const position=event.position??this.caret;
      if(!isSymbolOffset(this.projection().text,position))return this.view();
      this.fractionCursor=null;
      event={...event,position:this.fractionShells?this.mixedCaretPosition(position):position};
      const slot = this.spatialAddress();
      if (!slot || ['content','outside-division'].includes(slot.role) || event.exit || event.hint || event.position < slot.start || event.position > slot.end)
        this.spatial = null;
      return this.focus(event.position,event.hint,event.exit);
    }
    if (type === 'CLEAR_REJECTION') { this.lastRejection = null; return this.view(); }
    if (type === 'UNDO' || type === 'REDO') {
      const [from,to] = type === 'UNDO' ? [this.history,this.future] : [this.future,this.history];
      if (from.length) { to.push(this.historyEntry(this.#navigation())); this.#restoreHistory(from.pop()); }
      return this.view();
    }
    if (!['REPLACE','INSERT','AUTO','DELETE'].includes(type)) throw Error(`Unknown EDIT event ${type}`);
    const origin = type==='AUTO'?'AUTO':event.origin||'USER';
    const p=this.projection();
    let start = event.start ?? event.position ?? this.caret;
    let end = event.end ?? event.position ?? this.selectionEnd;
    if(type==='DELETE'&&start===end&&event.start==null&&event.end==null&&event.position==null){
      const {map}=p;
      if(event.direction==='forward')end=map.find(m=>m.start===start)?.end??start;
      else start=map.findLast(m=>m.end===end)?.start??end;
    }
    const {text}=p;
    if(start>end||!isSymbolOffset(text,start)||!isSymbolOffset(text,end)){
      this.lastRejection={char:'',reason:'Правка должна начинаться и заканчиваться на границе символа'};
      return this.view();
    }
    if(start===end&&(type==='DELETE'||!event.text))return this.view();
    // Enter only the owned lower lane. Keep the pre-contact navigation
    // snapshot for Undo and perform one ordinary deletion in that lane.
    if(type==='DELETE'&&event.direction!=='forward'&&this.caret===this.selectionEnd&&end===this.caret){
      const close=p.map.find(t=>t.start===start&&t.end===end&&t.role==='close');
      if(close){
        const profile=this.spatialProfile(p);
        const row=profile.rows.find(({lanes:{lower:l}})=>l?.role==='indices'&&
          l.node===close.owner&&l.close===close.id&&l.end===close.start);
        if(row){
          this.fractionCursor=null;
          this.setSpatialAddress(profile,{key:row.key,lane:'lower',at:close.start,trail:[]},'down');
          end=close.start;
          start=p.map.findLast(t=>t.end===end&&t.owner===close.owner)?.start??end;
          if(start===end)return this.view();
        }
      }
    }
    // In sin(x)^2 the visible right edge of ')' belongs to the whole
    // powered call. The exponent's own right edge remains a distinct stop.
    if(start===end&&type!=='DELETE'&&event.text&&text[start-1]===')'&&text[start]==='^'){
      const close=p.map.find(t=>t.end===start&&t.role==='close');
      const row=close&&this.spatialProfile(p).rows.find(r=>r.kind==='function'&&r.list===close.owner&&
        r.lanes.upper.role==='exponent'&&r.lanes.upper.present&&r.lanes.upper.operator===p.map.find(m=>m.start===start)?.id);
      if(row?.power&&this.builder.complete([...walk(this.tree)].find(n=>n.id===row.power))){
        this.spatial=this.fractionCursor=null;
        // A new factor must not merge with the last digit or letter of the
        // exponent. Use the existing power-before-list spelling in one edit.
        if(this.registry.alphabets.digit(event.text[0])||this.registry.alphabets.letter(event.text[0])||event.text[0]==='('){
          const open=p.map.find(t=>t.owner===row.list&&t.role==='open');
          const added=Array.from(event.text,c=>this.fresh(c,origin));
          const parts=[...this.divisionMembers(p,start,row.end),...this.divisionMembers(p,open.start,start),...added];
          return this.replace(open.start,row.end,parts.map(t=>t.char).join(''),origin,null,parts,{caretAnchor:added.at(-1).id,leave:true});
        }
        return this.replace(row.end,row.end,event.text,origin);
      }
    }
    if(type==='DELETE'&&event.direction!=='forward'&&end===this.caret&&start<end){const detached=this.detachRoot(origin);if(detached)return detached;}
    if(this.fractionShells&&this.caret===this.selectionEnd){
      const ghosts=this.mixedGhosts(p);
      if(type==='DELETE'){
        const join=ghosts.joins.find(m=>m.start===this.caret);
        if(join&&start===join.start&&end===join.end&&event.direction==='forward'){
          const next=this.fractionRoute(p).points.find(q=>q.left===join.end&&q.edge==='numerator-start');
          if(next)return this.focusFraction({key:next.key});
        }
        if(join&&end===join.start&&p.entries.some(t=>t.id===join.id&&t.mixedJoin)){
          const open=p.map.find(m=>m.autoGroup?.operator===join.id&&m.autoGroup.side==='left');
          if(open?.end===start){
            const shell=p.map.find(t=>t.start===join.end&&t.autoGroup?.kind==='fraction-shell');
            const v=this.replace(start,join.end,'',origin,null,null,{leave:true});
            const before=v.fractionRoute.points.find(q=>q.operator===shell?.autoGroup.operator&&q.edge==='before');
            return before&&!v.rejection?this.focusFraction({key:before.key}):v;
          }
        }
        const open=ghosts.openings.find(m=>m.start===start&&m.end===end&&this.caret===end);
        if(open){
          const previous=p.map.findLast(m=>m.end===open.start);
          if(!previous||previous.autoGroup?.mandatory||previous.autoGroup?.kind==='mixed-number')return this.view();
          start=previous.start;end=previous.end;
        }
      }else if(start===end){
        const open=ghosts.openings.find(m=>m.end===start);
        // A prefix operator at the beginning of a mixed number is external
        // to its sum, not a sign on its whole part alone.
        if(open&&/^[+\-−±√]$/u.test(event.text||''))start=end=open.start;
      }
    }
    // A provisional explicit product to the right of a newly typed prefix
    // can be replaced by an actual operator; normal authored stars cannot.
    if(this.fractionShells&&type!=='DELETE'&&start===end&&Object.hasOwn(this.registry.arithmetic,event.text||'')){
      const m=p.map.find(t=>t.start===start),token=p.entries.find(t=>t.id===m?.id);
      if(token?.fractionJoin&&['*','+'].includes(token.char)||token?.char==='+'&&this.mixedGhosts(p).joins.some(j=>j.id===token.id)){
        this.fractionCursor=null;this.spatial=null;
        const op=this.fresh(event.text,origin,token.cause);
        if(op.char==='+')op.explicitJoin=true;
        if(['/','÷'].includes(op.char))op.fractionPrepend=true;
        const result=this.replace(m.start,m.end,event.text,origin,null,[op],{caretAnchor:op.id,leave:true});
        const entry=result.fractionRoute.points.find(q=>q.operator===op.id&&q.edge==='denominator-start');
        return entry&&!result.rejection?this.focusFraction({key:entry.key}):result;
      }
    }
    // An authored underscore explicitly declares an isolated index lane.
    // The pair is structural even though the presentation hides it.
    if(type!=='DELETE'&&event.text==='_'&&start===end&&start===this.caret){
      const gaps=this.builder.fenceRoute?.gaps;
      if(gaps?.some(g=>g.sign.char==='_' && this.tokenIndex(start,p.entries)===g.from))
        return this.replace(start,end,event.text,origin);
      const row=this.indexTarget(this.spatialProfile(p),start);
      const slot=this.builder.fenceRoute?.slots?.find(s=>s.end===start);
      const anchor=row?.anchor || (slot && slot.end===start && slot.indexAnchor);
      if(anchor&&this.spatialAddress(p)?.role!=='indices'){
        const marker=this.fresh('_',origin,anchor),pair=pairedFrame('[',']',[],c=>this.fresh(c,'AUTO',anchor));
        const next=row && {key:row.key,lane:'lower',trail:[]};
        return this.replace(start,end,'_[]',origin,anchor,[marker,...pair],{caretAnchor:pair[0].id,next});
      }
      this.lastRejection={char:'_',reason:'Нижний регистр доступен только у переменной без списка индексов'};return this.view();
    }
    if(type!=='DELETE'&&event.text===')'&&start===end&&start===this.caret){
      const finished=this.finishRootDegree();if(finished)return finished;
    }
    const fraction=this.fractionAddress(p);
    if(fraction&&type!=='DELETE'&&event.text&&start===end&&start===this.caret){const result=this.insertAtFraction(fraction,event.text,origin);if(result)return result;}
    this.fractionCursor=null;
    const localEnd=start===end && this.builder.fenceRoute?.slots?.some(s=>s.end===start);
    if(!localEnd&&type!=='DELETE'&&event.text==='^'&&start===end&&(!this.spatial||this.spatialAddress(p)?.role==='outside-division')){
      const result=this.externalFractionPower(p,start,origin);if(result)return result;
    }
    if(start===end&&event.text&&type!=='DELETE'&&event.text!=='^'&&!/^[=<>≤≥≠]$/u.test(event.text)){
      const root=this.spatialProfile(p).rows.find(r=>['root','sqrt'].includes(r.symbol)&&!r.list&&r.nameEnd===start);
      if(root&&(!this.spatial||this.spatial.key!==root.key))this.spatial={key:root.key,lane:'center'};
    }
    if (!this.spatial && start === end && event.text && !localEnd) {
      const startsBase = /^\d$/u.test(event.text) && text.slice(0,start).endsWith('log');
      const opensArgument = event.text === '(' || event.text === ';';
      if (startsBase || opensArgument) {
        const profile = this.spatialProfile(p);
        const row = profile.rows.find(r => r.symbol === 'log' && (startsBase && r.nameEnd === start && !r.list ||
          opensArgument && r.list && r.lanes.lower.present && r.lanes.lower.end === start));
        if (row) this.spatial = {key:row.key,lane:'lower'};
      }
    }
    // A pointer contact has the same exit as a keyboard lane. Determine
    // ownership from the actual list, not the shape of its closing glyph.
    if(type!=='DELETE'&&start===end&&event.text&&p.map.some(m=>m.start===start&&m.role==='close')){
      const row=this.spatialProfile(p).rows.find(r=>r.lanes.lower?.role==='indices'&&r.lanes.lower.end===start);
      if(row){
        const exit=this.spatialExit({...row.lanes.lower,owner:row.owner,componentEnd:row.end},start,end,p);
        if(exit?.operators?.includes(event.text[0]))return this.replace(exit.operatorAt,exit.operatorAt,event.text,origin,null,null,{leave:true});
      }
    }
    if (this.spatial && type !== 'DELETE' && event.text) {
      const slot = this.spatialAddress(p);
      if (slot && (['content','outside-division'].includes(slot.role) && start === end && start === this.caret || start >= slot.start && end <= slot.end))
        return this.inputSpatial(event.text, origin, start, end);
    }
    if (this.spatial && type === 'DELETE' && (start === this.caret || end === this.caret)) {
      const slot = this.spatialAddress();
      // The optional root degree disappears back to its registered default.
      if(slot?.role==='degree'&&this.caret===this.selectionEnd&&event.direction!=='forward'&&end===this.caret){
        const active=this.spatialProfile(p).read(this.spatial);
        const sep=p.map.find(m=>m.owner===active?.row.list&&m.role==='separator');
        if(sep&&(slot.present&&start===slot.start&&end===slot.end||!slot.present&&start===sep.start&&end===sep.end))
          return this.replace(sep.start,slot.end,'',origin,sep.id,null,{next:this.spatial});
      }
      // Backspace at an empty script removes its own separator and empty
      // enclosure as a single edit, without erasing the base.
      if(!this.spatial.division&&slot&&['exponent','indices'].includes(slot.role)&&!slot.present&&
         this.caret===this.selectionEnd&&event.direction!=='forward'&&end===this.caret&&start<end){
        const marker=p.map.find(m=>slot.role==='exponent'?m.id===slot.operator:
          m.owner===slot.node&&m.role==='base_separator'&&m.char==='_');
        const open=p.map.find(m=>m.id===slot.open),close=p.map.find(m=>m.id===slot.close);
        if(marker&&slot.start===slot.end){
          const bare=!open&&!close&&start===marker.start&&end===marker.end&&end===slot.start;
          const emptyPair=open&&close&&marker.end===open.start&&open.end===close.start&&
            slot.start===open.end&&start===open.start&&end===open.end;
          if(bare||emptyPair)return this.replace(marker.start,emptyPair?close.end:marker.end,'',origin,marker.id,null,{leave:true});
        }
      }
      // A vacant fraction lane has no completed-fraction route. Its owned
      // fences still stand between the caret and the division operator.
      if(this.fractionShells&&this.spatial.division&&slot&&this.caret===this.selectionEnd&&start<end){
        const back=event.direction!=='forward';
        const fence=p.map.find(m=>m.start===start&&m.end===end&&m.autoGroup?.mandatory);
        const row=this.divisionProfile(p).rows.find(r=>r.id===this.spatial.division);
        if(row&&fence&&(back?end===this.caret:start===this.caret)){
          const toward=back?slot.role==='denominator':slot.role==='numerator';
          if(toward&&!slot.present&&slot.start===slot.end&&this.caret>=slot.outerStart&&this.caret<=slot.outerEnd&&
            fence.autoGroup.operator===row.id&&(fence.id===slot.open||fence.id===slot.close)){
            const right=back?[]:p.map.filter(m=>m.start>=row.operator.end&&m.end<=row.fullLowerEnd&&m.autoGroup?.operator!==row.id).map(m=>m.id);
            const v=this.replace(row.operator.start,row.operator.end,'',origin,row.id,null,{leave:true});
            if(v.rejection)return v;
            if(!back){
              const next=right.map(id=>v.map.find(m=>m.id===id)).find(Boolean);
              if(next){this.caret=this.selectionEnd=next.start;this.lastAddress=this.addressAt(this.caret);}
            }
            const edge=back?'after':'numerator-start';
            const position=this.mixedCaretPosition(this.caret);
            const q=v.fractionRoute.points.filter(a=>a.position===position&&a.edge===edge).at(-1);
            if(q)return this.focusFraction({key:q.key});
            return this.view();
          }
          // Enter an enclosed fraction before attempting to erase its
          // mandatory outer fence. The transition is not a history edit.
          if(fence.autoGroup.kind==='fraction-shell'&&fence.autoGroup.operator!==row.id&&
             fence.autoGroup.side===(back?'right':'left')&&start>=slot.start&&end<=slot.end){
            const q=this.fractionRoute(p).points.find(a=>a.operator===fence.autoGroup.operator&&a.edge===(back?'denominator-end':'numerator-start'));
            if(q)return this.focusFraction({key:q.key});
          }
        }
      }
      if (slot && !['content','outside-division'].includes(slot.role) && (!slot.present || start < slot.start || end > slot.end)) return this.view();
    }
    return this.replace(start,end,type==='DELETE'?'':event.text||'',origin,event.cause);
  }
  structuralSign(t) {
    return ['operator','comparison','logical','separator','base_separator','decimal'].includes(t?.role);
  }
  interruptSign(route,removed) {
    if (!route || removed.length!==1) return null;
    const original=route.original || route.full;
    const sign=original.find(t=>t.id===removed[0].id);
    if (!this.structuralSign(sign)) return null;
    return this.projectOperands(original,route.absent,route.slots,new Map(),false,
      [...(route.gaps || []),{sign}]);
  }
  insertBetween(route,from,incoming,ids) {
    const [token]=incoming;
    const gap=route.gaps?.find(g=>g.from===from);
    let full;
    if (gap) {
      if (incoming.length!==1) return null;
      // A replacement division owns new shells.
      full=route.original.filter(t=>t.autoGroup?.operator!==gap.sign.id);
      const at=full.findIndex(t=>t.id===gap.sign.id);
      if (at<0) return null;
      full[at]=token;
    } else {
      if (route.slots?.some(s=>from>=s.from && from<=s.from+s.body.length)) return null;
      // Two surviving adjacent tokens identify one unambiguous insertion site.
      const left=this.tokens[from-1],right=this.tokens[from];
      if (!left || !right) return null;
      full=(route.original || route.full).slice();
      const at=full.findIndex(t=>t.id===right.id);
      if (full[at-1]?.id!==left.id) return null;
      full.splice(at,0,...incoming);
    }
    return this.rebuildNeighbour(route,full,ids,false,gap,!route.slots||gap?token:null);
  }
  rebuildNeighbour(route,full,ids,settle,gap,sign) {
    // Rebuild outside the drafts first. Then relocate every draft by source ID.
    const trial=this.validateFenceTape(full.filter((t,i)=>this.sameProductContact(t,full,i)),ids,settle,true);
    if (!trial || sign && !this.structuralSign(trial.builder.tokens.find(t=>t.id===sign.id))) return null;
    const pending=route.gaps?.filter(g=>g!==gap);
    return pending?.length || route.slots
      ? this.projectOperands(trial.builder.tokens,route.absent,route.slots,trial.results,settle,pending)
      : this.projectFenceRoute(trial,route.absent,settle);
  }
  resumeSign(route,from,token,ids) {
    const {original,absent}=route;
    // A user may return the fences before the separator. Validate the
    // restored pair with the sign present, then project its absence again.
    let visible=0;
    for (const t of route.full) {
      if (!absent.has(t.id)) { visible++; continue; }
      if (visible!==from || t.char!==token.char) continue;
      const tape=original.map(w=>({...w,id:w.id===t.id?token.id:w.id,
        pairedWith:w.pairedWith===t.id?token.id:w.pairedWith}));
      const trial=this.validateFenceTape(tape,ids,false);
      if (!trial) return null;
      const rest=new Set(absent);
      rest.delete(t.id);
      return this.projectOperands(trial.builder.tokens,rest,route.slots,trial.results,false,route.gaps);
    }
    return null;
  }
  // Address each suspended operand by its original tokens. Recompute the
  // visible offsets after every edit, including edits to neighbours.
  projectOperands(original,absent,slots=[],results,settle=false,gaps=[]) {
    const next=original.slice(),located=[];
    const signs=new Set(gaps.map(g=>g.sign.id));
    const visible=t=>!signs.has(t.id) && !signs.has(t.autoGroup?.operator);
    for (const slot of slots) {
      const at=original.findIndex(t=>t.id===slot.source[0].id);
      if (at<0 || slot.source.some((t,i)=>original[at+i]?.id!==t.id)) return null;
      located.push({...slot,at});
    }
    located.sort((a,b)=>a.at-b.at);
    let shift=0,end=0;
    for (const slot of located) {
      if (slot.at<end) return null;
      end=slot.at+slot.source.length;
      const at=slot.at+shift;
      const prefix=next.slice(0,at).filter(t=>visible(t)&&!absent.has(t.id));
      slot.from=prefix.length;
      slot.end=prefix.concat(slot.body).reduce((n,t)=>n+t.char.length,0);
      next.splice(at,slot.source.length,...slot.body);
      shift+=slot.body.length-slot.source.length;

    }
    const pending=[],full=[];
    let from=0;
    for (const t of next) {
      if (signs.has(t.id)) pending.push({sign:t,from});
      if (!visible(t)) continue;
      full.push(t);
      if (!absent.has(t.id)) from++;
    }
    if (pending.length!==signs.size) return null;
    const state={original,prior:full,cuts:absent};
    if (located.length) state.slots=located;
    if (pending.length) state.gaps=pending;
    return this.projectFenceRoute({builder:{tokens:full},results},absent,settle,state);
  }
  stageOperand(tokens,ids,removed,from) {
    const route=this.builder.fenceRoute;
    if (!route) return null;
    const slots=route.slots || [],original=route.original || route.full;
    let slot=slots.find(s=>from>=s.from && from+removed.length<=s.from+s.body.length);
    if (!slot) {
      if (ids.size || !removed.length) return null;
      const at=original.findIndex(t=>t.id===removed[0].id);
      if (at<0 || removed.some((t,i)=>original[at+i]?.id!==t.id)) return null;
      const part=this.assemble(removed).builder;
      if (!this.valid(part) || this.invariant(part)) return null;
      // A whole block may disappear without leaving a vacant operand.
      // Test the join on the complete tape, away from unfinished neighbours.
      if (removed.length>1) {
        const joined=this.replayFenceEdits(tokens,ids,removed);
        if (joined) return joined;
      }
      slot={from,source:original.slice(at,at+removed.length),body:removed};
    }
    const length=slot.body.length+tokens.length-this.tokens.length;
    const trial=this.assemble(tokens.slice(slot.from,slot.from+length),ids);
    if ([...trial.results.values()].some(r=>!r.admitted) || this.invariant(trial.builder)) return null;
    const body=trial.builder.tokens,local=this.projection(trial.builder),caret=local.text.length;
    const profile=new SpatialAddresses({...local,tree:trial.builder.top.root,caret},this.registry);
    const updated={source:slot.source,body,ready:body.length>0&&this.valid(trial.builder),
      indexAnchor:this.indexTarget(profile,caret)?.anchor};
    return this.projectOperands(original,route.absent,[...slots.filter(s=>s!==slot),updated],trial.results,false,route.gaps);
  }
  // Align a partially restored tape against confirmed addresses. Only missing
  // authored fences may be skipped. Retained IDs cannot move. A replacement
  // of content must occupy its original slot and pass a full trial assembly.
  replayFenceEdits(tokens, ids, removed, settle = false) {
    const route = this.builder.fenceRoute;
    const prior = route?.prior || this.confirmed?.tokens;
    if (!prior) return null;
    // Replace a contiguous run in the full expression first. This gives
    // newly created blocks their own pairs, including generated shells.
    if (route && removed.length && (ids.size || removed.length>1)) {
      // Validate the neighbour before relocating suspended operands by ID.
      const full = (route.original || route.full).slice();
      const start = full.findIndex(t=>t.id===removed[0].id);
      if (start<0 || removed.some((t,i)=>full[start+i]?.id!==t.id)) return null;
      full.splice(start,removed.length,...tokens.filter(t=>ids.has(t.id)));
      return this.rebuildNeighbour(route,full,ids,settle);
    }
    if (tokens.length > prior.length || ids.size > 1) return null;
    const fence = t=>t.role==='open'||t.role==='close';
    const cuts = new Set(route?.cuts);
    for (const patch of this.patches) for (const t of patch.removed) cuts.add(t.id);
    for (const t of removed) cuts.add(t.id);
    const known = new Set(prior.map(t=>t.id));
    const live = new Set(tokens.map(t=>t.id));
    const absent = new Set(), tape = [], replacements = new Map();
    let at = 0, count = 0;
    for (const was of prior) {
      const t = tokens[at];
      if (t?.id !== was.id) {
        if (!cuts.has(was.id) || live.has(was.id) || was.autoGroup || was.origin==='AUTO') return null;
        if (fence(was)) {
          count++;
          if (!t || known.has(t.id) || t.char!==was.char) {
            absent.add(was.id);
            tape.push({...was});
            continue;
          }
        }
        if (!t || known.has(t.id) || t.origin==='AUTO') return null;
        replacements.set(was.id,t.id);
      } else if (was.char!==t.char) return null;
      tape.push({...was,id:t.id,char:t.char,origin:t.origin,cause:t.cause});
      at++;
    }
    if (at!==tokens.length || !count) return null;
    // Single-fence drafts retain their normal offers. A mandatory fraction
    // shell is the exception: replay can otherwise synthesize a product.
    if (count===1 && !route) {
      if (!absent.size || !prior.some(t=>t.autoGroup?.mandatory)) return null;
      const normal = this.assemble(tokens,ids,settle);
      if (!normal.builder.tokens.some(t=>t.fractionJoin && !live.has(t.id))) return null;
    }
    for (const t of tape) if (replacements.has(t.pairedWith)) t.pairedWith=replacements.get(t.pairedWith);
    const trial = this.validateFenceTape(tape,ids,settle);
    if (!trial) return null;
    return this.projectFenceRoute(trial,absent,settle,{prior,cuts});
  }
  projectFenceRoute(trial,absent,settle,route) {
    if (!absent.size && !route?.gaps && !route?.slots) return trial;
    const prior = trial.builder.tokens;
    let tokens = prior.filter(t=>!absent.has(t.id));
    for (const {sign} of route?.gaps || []) if (sign.char===this.registry.membership.operator)
      tokens=tokens.map(t=>t.owner==='domain:'+sign.id?{...t,pairedWith:null}:t);
    // Keep only real tokens. Missing partners remain drafts until their turn.
    const ends=new Set(),operandStarts=new Set();
    for (const slot of route?.slots || []) {
      if (slot.body.length) operandStarts.add(slot.body[0].id);
      const after=tokens[slot.from+slot.body.length];
      if (after) ends.add(after.id);
    }
    const partial = this.replay(tokens,new Set(),settle,new Set(),{operandStarts,ends});
    if (this.invariant(partial.builder) || partial.builder.tokens.length!==tokens.length ||
        partial.builder.tokens.some((t,i)=>t.id!==tokens[i].id)) return null;
    // A subset can be a valid expression itself. Keep that confirmation
    // intact while preserving the original addresses for the next edit.
    partial.builder.fenceRoute={full:prior,absent,...(route || {prior,cuts:absent})};
    partial.results=trial.results;
    return partial;
  }
  // A surviving fence may have changed role, or borrowed a partner on focus.
  // Match the confirmed sequence of fence IDs, allowing one new authored
  // fence at the deletion site. Keep current content and re-evaluate owners.
  recoverBoundaries(tokens, ids, settle = false) {
    const prior = this.confirmed?.tokens;
    if (!prior || ids.size > 1) return null;
    const fences = prior.filter(t=>t.role==='open'||t.role==='close');
    const known = new Set(fences.map(t=>t.id));
    const current = tokens.filter(t=>known.has(t.id)||ids.has(t.id)||t.role==='open'||t.role==='close');
    if (!fences.length || fences.length !== current.length) return null;
    const bindings = new Map();
    let fresh = null, lost = null;
    for (const [i,t] of current.entries()) {
      const was = fences[i];
      if (t.char !== was.char) return null;
      if (t.id !== was.id) {
        if (fresh || !ids.has(t.id) || was.origin === 'AUTO' || t.origin === 'AUTO' || was.autoGroup) return null;
        const patch = this.patches.findLast(p=>p.removed.some(r=>r.id===was.id));
        const at = tokens.indexOf(t);
        if (!patch || (tokens[at-1]?.id !== patch.left && tokens[at+1]?.id !== patch.right)) return null;
        fresh = t; lost = was.id;
      }
      bindings.set(t.id,was);
    }
    const tape = tokens.map(t => {
      const was = bindings.get(t.id);
      if (!was) return t;
      const partner = fresh && was.pairedWith === lost ? fresh.id : was.pairedWith;
      return {...t,role:was.role,pairedWith:partner,leftStart:null,leftGlyph:null,rightStop:null};
    });
    return this.validateFenceTape(tape,ids,settle);
  }
  validateFenceTape(tape,ids,settle,resize = false,ends=[]) {
    const strict = new Set(tape.filter(t=>t.pairedWith).map(t=>t.id));
    if (!strict.size) return null;
    for(const id of ends) strict.add(id);
    const trial = this.assemble(tape,ids,settle,strict);
    const b = trial.builder;
    const expected = resize ? new Set(tape.map(t=>t.id)) : null;
    const kept = resize ? b.tokens.filter(t=>expected.has(t.id)||t.origin!=='AUTO') : b.tokens;
    if (!this.valid(b) || this.invariant(b) || b.replayBudgetExhausted ||
        [...trial.results.values()].some(r=>!r.admitted) || kept.length !== tape.length ||
        kept.some((t,i)=>t.id !== tape[i].id || !ids.has(t.id) && t.pairedWith !== tape[i].pairedWith)) return null;
    return trial;
  }
  replace(start,end,text,origin='USER',cause=null,template=null,spatialEdit=null) {
    const old = this.projection(), src = old.entries;
    if(start>end||!isSymbolOffset(old.text,start)||!isSymbolOffset(old.text,end)){
      this.lastRejection={char:'',reason:'Правка должна начинаться и заканчиваться на границе символа'};
      return this.view();
    }
    // Different pointer/keyboard ranges can cover the exact same visible
    // operand. Retire the implicit join only when that operand is gone.
    if(this.fractionShells&&!text&&!template&&start<end&&src.some(t=>t.mixedJoin)){
      for(const token of src.filter(t=>t.mixedJoin)){
        const join=old.map.find(m=>m.id===token.id);
        const frame=old.map.filter(m=>m.autoGroup?.operator===token.id&&m.autoGroup.kind==='mixed-number');
        if(frame.length!==2)continue;
        const [open,close]=frame;
        if(start>=join.start&&end<=close.end){
          const body=old.map.filter(m=>m.start>=join.end&&m.end<=close.start&&!m.autoGroup?.mandatory);
          if(body.length&&start<=body[0].start&&end>=body.at(-1).end){
            start=join.start;end=close.start;break;
          }
        }else if(start>=open.start&&start<=open.end&&end===join.start){
          start=open.end;end=join.end;break;
        }
      }
    }
    const from = this.tokenIndex(start,src), to = this.tokenIndex(end,src);
    const cut = src.slice(from,to), retained = new Set(template?.map(t => t.id));
    const priorCut = new Set(cut.map(t => t.id));
    const removed = cut.filter(t => !retained.has(t.id));
    if (!removed.length && !text) return this.view();
    this.lastRejection = null;
    const input = Array.from(text);
    const ids = new Set(), incoming = [];
    if ((template?.flatMap(sourceSymbols).length ?? input.length) + src.flatMap(sourceSymbols).length - cut.flatMap(sourceSymbols).length > this.registry.limits.sourceTokens) {
      this.lastRejection = {char:input[0]||'',reason:'Лимит числа символов'};
      return this.view();
    }
    for (const [i,c] of input.entries()) {
      const token = template?.[i] || this.fresh(c,origin,cause);
      if (this.focusHint && i===0) token.hint = this.focusHint;
      incoming.push(token); if (!priorCut.has(token.id)) ids.add(token.id);
    }
    this.focusHint = null;
    // A surviving domain fence constrains its missing counterpart at the domain slot.
    if (incoming.length === 1 && !removed.length && Object.hasOwn(this.registry.membership.ranges, incoming[0].char) &&
        src.some(t => t.missingDomainOpen && !t.pairedWith && t.leftStart === src[from]?.id &&
          !this.boundaries.boundaryMatch('domain','close',t.char,incoming[0].char))) {
      this.lastRejection = {char:input[0], reason:'Несовместимые границы ОДЗ'};
      return this.view();
    }
    const removedDomainFences = new Map(removed.filter(t=>t.role==='open'&&t.enclosureFamily==='domain').map(t=>[t.id,t]));
    const compose = list => [...src.slice(0,from), ...list, ...src.slice(to)].map(t => {
      const lost = removedDomainFences.get(t.pairedWith);
      if (lost && !list.some(t=>Object.hasOwn(this.registry.membership.ranges,t.char))) {
        return {...t,pairedWith:null,leftStart:list[0]?.id || src[to]?.id || t.id,leftGlyph:lost.char,missingDomainOpen:lost.id};
      }
      if (!t.leftStart && !t.rightStop) return t;
      const left = !spatialEdit?.preserveAnchors && old.map.find(m => m.id === t.leftStart);
      const stop = !spatialEdit?.preserveAnchors && old.map.find(m => m.id === t.rightStop);
      const leftStart = left && start <= left.start && end > left.start
        ? list[0]?.id || old.map.find(m => m.start >= end && m.start <= old.map.find(x => x.id === t.id).start)?.id
        : t.leftStart;
      const rightStop = stop && start <= stop.start && end > stop.start
        ? list[0]?.id || old.map.find(m => m.start >= end)?.id : t.rightStop;
      return { ...t, leftStart, rightStop };
    });
    const composed = compose(incoming);
    let emptied=null;
    if(!incoming.length&&removed.length){
      // Record the surviving edge, never a placeholder token. The marker
      // itself owns the vacancy across replay, including history restores.
      for(const power of walk(this.tree)){
        if(power.kind!=='binod'||power.meta.operator!=='^')continue;
        const [base,op,upper]=power.parts;
        const marker=composed.findIndex(t=>t.id===op?.id);
        if(marker<0)continue;
        const lost=n=>{const r=old.ranges.get(n?.id);return r?.ids.length&&start<=r.start&&r.end<=end;};
        if(lost(base))composed[marker]={...composed[marker],vacantAfter:composed[marker-1]?.id??null};
        if(lost(upper))emptied=op.id;
      }
    }
    const route=this.builder.fenceRoute;
    let returning=false;
    if (route?.slots?.every(s=>s.ready) && !removed.length && incoming.length===1) {
      let visible=0;
      for (const t of route.full) {
        if (!route.absent.has(t.id)) visible++;
        else if (visible===from && t.char===incoming[0].char) { returning=true; break; }
      }
    }
    const resumed=route && !template && !removed.length && incoming.length &&
      ((incoming.length===1 && route.gaps && this.resumeSign(route,from,incoming[0],ids)) ||
       (incoming.length===1 || route.slots) && this.insertBetween(route,from,incoming,ids));
    const staged=resumed || (!incoming.length && this.interruptSign(route,removed)) ||
      (!returning && this.stageOperand(composed,ids,removed,from));
    const multi = staged || (!template || route && removed.length===1 && removed[0].productLink) && (this.builder.fenceRoute || this.patches.length || removed.some(t=>t.role==='open'||t.role==='close')) &&
      this.replayFenceEdits(composed,ids,removed);
    const recovered = multi || !this.complete && !removed.length && incoming.length === 1 && !template &&
      this.patches.some(p=>p.removed.some(t=>t.role==='open'||t.role==='close')) &&
      this.recoverBoundaries(composed,ids);
    let {builder,results} = recovered || this.assemble(composed,ids);
    if(this.fractionShells&&spatialEdit?.rotate?.length&&![...results.values()].some(t=>!t.admitted)){
      ({builder,results}=this.reassociateFractionPrefix({builder,results},ids,false,new Set(),spatialEdit.rotate));
    }
    const closingWaits = this.draftZones(old).filter(z => z.direction === 'left' && start >= z.maximum.start && end <= z.range.end);
    for (const zone of recovered ? [] : closingWaits) {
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
      this.lastRejection = {char:rejected.token.char,reason:rejected.reason,entry:rejected.entry};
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
    if (boundaryInsertion && insidePair && !recovered && !this.preservesReplay(this.builder, builder, new Set())) {
      this.lastRejection = { char: input.at(-1), reason: 'Биграница нарушает действующий контекст' };
      return this.view();
    }
    if (incoming.length>1 && this.registry.alphabets.letter(incoming.at(-1).char)) builder.finalizeTrailingCandidates();
    const violation = builder.replayBudgetExhausted ? 'Исчерпан бюджет пересмотра предложений' : this.invariant(builder);
    if (violation) { this.lastRejection = {char:input.at(-1)||'',reason:violation}; return this.view(); }
    const joint = multi ? null : this.jointBoundaryReplay(builder, [start]);
    if (joint?.builder) builder = joint.builder;
    if (joint?.deferred) this.log({type:'RECONSTRUCT', outcome:'WAIT_ADDRESS', reason:joint.deferred});
    const reconstructedViolation=this.invariant(builder);
    if(reconstructedViolation){this.lastRejection={char:input.at(-1)||'',reason:reconstructedViolation};return this.view();}
    if(spatialEdit?.validate&&!spatialEdit.validate(builder)){
      this.lastRejection={char:input[0]||'',reason:'Выделение не образует допустимую оболочку'};return this.view();
    }
    const last = spatialEdit?.caretAnchor ? incoming.find(t => t.id === spatialEdit.caretAnchor) : incoming.at(-1);
    if (last && results.get(last.id)) this.log({type:'EDIT',...results.get(last.id).entry});
    const oldAddressed = new Set(old.map.filter(m=>!m.draft).map(m=>m.id));
    const patch = {
      added:[...ids, ...builder.tokens.filter(t => t.origin === 'AUTO' && !old.map.some(m => m.id === t.id) && !ids.has(t.id)).map(t => t.id)], removed:clone(removed),
      left:src[from-1]?.id, right:src[to]?.id, at:from,
      disrupted:builder.drafts.filter(d=>oldAddressed.has(d.token.id)).map(d=>d.token.id)
    };
    if (origin!=='AUTO') {
      const current=this.#navigation();
      const navigation=this.#editNavigation??(spatialEdit?current:{...current,caret:start,selectionEnd:end,selectionBackward:false});
      this.record(this.historyEntry(navigation));
    }
    this.patches.push(patch);
    this.fractionCursor=null;
    const accepted = this.projection(builder).map;
    const anchor = spatialEdit?.caretAnchor || last?.id || patch.left;
    let token = anchor && builder.tokens.find(candidate => hasSource(candidate, anchor));
    // Deleting a fraction can retire the join or shell just left of the cut.
    if(!token && !last && (src[from-1]?.productLink || src[from-1]?.autoGroup?.mandatory)){
      for(let i=from-2;i>=0 && !token;i--)token=builder.tokens.find(t=>hasSource(t,src[i].id));
    }
    this.caret = accepted.find(entry => entry.id === token?.id)?.end ?? Math.min(start, accepted.at(-1)?.end ?? 0);
    if (last) for (const t of accepted.filter(t => t.start >= this.caret)) {
      if (t.start !== this.caret || t.autoGroup?.kind !== 'unary' || t.autoGroup.side !== 'right') break;
      this.caret = t.end;
    }
    this.selectionEnd = this.caret;
    this.install(builder);
    if (joint?.builder) this.log({type:'RECONSTRUCT', outcome:'JOINT_PAIRS', bindings:joint.bindings});
    if (spatialEdit?.next) this.spatial = spatialEdit.next;
    if(emptied){
      const host=this.spatialProfile().rows.find(r=>r.lanes.upper?.operator===emptied&&!r.lanes.upper.present);
      if(host){
        this.spatial={key:host.key,lane:'upper',trail:[]};
        this.caret=this.selectionEnd=host.lanes.upper.at;
      }
    }
    if(removed.some(t=>t.char==='^'&&t.role==='operator')&&!incoming.length)this.spatial=null;
    if (spatialEdit?.leave&&!emptied || this.spatial && !this.spatialAddress()) this.spatial = null;
    if(this.fractionShells&&!this.spatial&&text&&this.caret===this.selectionEnd){
      const q=this.projection();let end=this.caret;
      for(const m of q.map.filter(m=>m.start>=end)){
        // Only fences created by this edit may be crossed automatically.
        // Existing parent lanes retain their boundary and the current input address.
        if(m.start!==end||!m.autoGroup?.mandatory||m.autoGroup.side!=='right'||old.map.some(t=>t.id===m.id))break;
        end=m.end;
      }
      end=this.mixedCaretPosition(end);
      if(end!==this.caret){
        this.caret=this.selectionEnd=end;
        const after=this.fractionRoute(q).points.find(a=>a.edge==='after'&&a.position===end);
        if(after){
          const last=q.map.find(item=>item.id===token?.id);
          const kind=['digit','letter'].find(name=>
            last&&[...text].length===1&&this.registry.alphabets[name](text));
          const denominator=this.fractionRoute(q).points.find(point=>
            point.operator===after.operator&&point.edge==='denominator-end');
          if(origin==='USER'&&kind&&denominator?.position===last.end)
            return this.continueDenominator(after.operator,kind);
          this.fractionCursor=after;
        }
        this.lastAddress=this.addressAt(end);
      }
    }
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
    const left = this.boundaries.familyOf(open), right = this.boundaries.familyOf(close);
    if (left && right && left !== right) return false;
    const family = left || right;
    const policy = this.registry.enclosures[family || 'group'];
    return !!policy && this.boundaries.boundaryMatch(policy.kinds[0], 'close', close.char, open.char);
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
      const prior = {};
      for (const t of this.tokens) if ([closing,released,...displaced].includes(t.id))
        prior[t.id] = {pairedWith:t.pairedWith,leftStart:t.leftStart,leftGlyph:t.leftGlyph,rightStop:t.rightStop};
      (cause.transfers ??= []).push({direction, released, waiting:causes[0], prior,
        open:fence.open.id, close:fence.close.id, opening, closing});
      cause.waitingFor = released;
      cause.originalBoundary ||= causes[0];
      cause.priorBindings ||= {};
      for (const [id, binding] of Object.entries(prior)) cause.priorBindings[id] ??= binding;
    }
    this.install(builder);
    this.log({ type: 'RESOLVE_FOCUS', outcome: 'TRANSFER_PAIR', direction, opening, closing, released });
    return true;
  }
  restoreTransfer(from, to) {
    // Retrace only live transfers. Old partners may have been edited or committed.
    if (!this.patches.some(p => p.transfers?.length)) return null;
    const projection = this.projection();
    const byId = new Map(projection.map.map(t => [t.id,t]));
    for (const patch of this.patches.slice().reverse()) {
      const step = patch.transfers?.at(-1);
      if (!step || step.released !== patch.waitingFor) continue;
      const a = byId.get(step.open), b = byId.get(step.close);
      if (!a || !b || byId.get(step.closing)?.pairedWith !== step.opening) continue;
      const right = step.direction === 'right';
      if (!(right ? from >= b.end && to <= b.start : from <= a.start && to >= a.end)) continue;
      if (!this.builder.obligations().some(o => o.direction === step.direction && o.causes[0] === step.released)) continue;
      const tape = this.tokens.map(t => step.prior[t.id] ? {...t,...step.prior[t.id]} : t);
      const {builder} = this.assemble(tape,new Set());
      if (this.invariant(builder) || builder.tokens.length !== this.tokens.length ||
          !this.preservesReplay(this.builder,builder,new Set([step.closing,step.released])) ||
          !builder.tokens.some(t => t.id === step.close && t.pairedWith === step.open) ||
          !builder.obligations().some(o => o.direction === step.direction && o.causes[0] === step.waiting)) continue;
      patch.transfers.pop();
      patch.waitingFor = step.waiting;
      this.install(builder);
      this.log({type:'RESOLVE_FOCUS',outcome:'RESTORE_PAIR',opening:step.open,closing:step.close});
      return right ? b.start : a.end;
    }
    return null;
  }
  transferAlong(from, to) {
    if (from === to) return false;
    const rightward = to > from, direction = rightward ? 'right' : 'left';
    let cursor = from, transferred = false;
    for (let pass = 0; pass < this.registry.limits.depth; pass++) {
      const restored = this.restoreTransfer(cursor,to);
      if (restored !== null) { cursor = restored; transferred = true; continue; }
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
        const recovery = patch.removed.some(t=>t.role==='open'||t.role==='close') &&
          this.recoverBoundaries(restored,new Set(),settling);
        const b = (recovery || this.assemble(restored,new Set(),settling)).builder;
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
    const route=this.builder.fenceRoute,slots=route?.slots;
    if ((slots || route?.gaps) && exit) {
      let full=route.original.slice();
      for (const slot of [...(slots || [])].reverse()) {
        const local=this.assemble(slot.body,new Set(),true).builder;
        const pending=new Set(local.obligations().flatMap(o=>o.causes));
        const retained=slot.body.filter(t=>!pending.has(t.id) && !(t.origin==='AUTO' && pending.has(t.cause)));
        if (retained.length) full.splice(slot.at,slot.source.length,...retained);
      }
      const ends=(slots || []).map(s=>route.original[s.at+s.source.length]?.id).filter(Boolean);
      let settled=this.validateFenceTape(full,new Set(),true,false,ends);
      // Keep compatible deletions even if another sign is mandatory.
      for (const {sign} of route.gaps || []) {
        const next=full.filter(t=>t.id!==sign.id && t.autoGroup?.operator!==sign.id);
        const trial=this.validateFenceTape(next,new Set(),true,false,ends);
        if (trial) { full=next; settled=trial; }
      }
      if (settled) this.install(settled.builder);
    }
    const joint = !slots && !route?.gaps && this.jointBoundaryReplay(this.builder, [oldCaret, position], q);
    if (joint?.builder) {
      this.install(joint.builder);
      this.log({type:'RESOLVE_FOCUS', outcome:'JOINT_PAIRS', bindings:joint.bindings});
    } else if (joint?.deferred) {
      this.log({type:'RESOLVE_FOCUS', outcome:'WAIT_ADDRESS', reason:joint.deferred});
    } else if (!slots && !route?.gaps) {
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
    const spatial=this.spatialAddress(p), fractionRoute=this.fractionRoute(p);
    return {...p,conditions:[...this.conditions],logicalDraft:this.logicalDraft?.word??null,semanticTree:distributeSigns(this.tree),states,powerRedistributions,spatial,fractionShells:this.fractionShells,fractionRoute,fractionAddress:this.fractionAddress(p,fractionRoute),caretExit:this.spatialExit(spatial,this.caret,this.selectionEnd,p),simplifiedArguments:this.simplifiedArguments,addressOverflow:!!this.addressOverflow,metrics:{...this.metrics},potentialAddresses:zones.filter(z=>z.direction).flatMap(z=>{const id=z.causes[0], t=p.map.find(m=>m.id===id); return this.boundaries.draftPartners(t.char,this.boundaries.partnershipContext(this,t.start,{root:id})).filter(o=>o.side===t.role).map(o=>({id,scope:o.scope,level:o.level,law:o.law,requires:o.requires}));}),confirmed:this.confirmed,tree:this.tree,complete:this.complete&&!this.logicalDraft,drafts:this.builder.drafts,obligations:zones,
      rollback:this.patches.findLast(p=>p.removed.length||p.disrupted.length)||null,rejection:this.lastRejection,
      caret:this.caret,selectionEnd:this.selectionEnd,selectionBackward:this.selectionEnd>this.caret&&!!this.selectionBackward,address:this.lastAddress,revision:this.revision,
      replay:{revisions:this.builder.replayRevisions||[],cap:this.builder.replayBudgetExhausted||false}};
  }
  clipboardText(start, end) {
    const p=this.projection(),ghosts=this.mixedGhosts(p);
    // A partial copy cannot carry an unmatched mixed fence or a leading
    // implicit plus. The entire sum still serializes with its grouping.
    const omit=new Set();
    for(const m of [...ghosts.openings,...ghosts.closings]){
      const mate=p.map.find(t=>t.id===m.pairedWith);
      if(mate&&(mate.start<start||mate.end>end))omit.add(m.id);
    }
    for(const join of ghosts.joins)if(start===join.start||end===join.end)omit.add(join.id);
    const entries=omit.size?p.entries.filter(t=>!omit.has(t.id)):p.entries;
    return Editor.rangeText({...p,entries,tree:this.tree},start,end,this.registry);
  }
  static rangeText({entries,map,tree},start,end,rules=registry) {
    const selected = new Set(map.filter(token => token.start >= start && token.end <= end).map(token => token.id));
    const omit = new Set();
    const fractionFences = new Set(['fraction-shell', 'numerator', 'denominator', 'fraction-factor']);
    const generatedPair = node => {
      if (node.kind !== 'expression' || node.parts.length !== 3 || !node.meta.closed) return null;
      const [open, body, close] = node.parts;
      return isNode(body) && open.char === '(' && close.char === ')' &&
        fractionFences.has(open.autoGroup?.kind) && close.pairedWith === open.id
        ? {open,body,close} : null;
    };
    const needsScope = (node, parent, index) => {
      if (node.kind !== 'binod' || !parent) return false;
      const contacts = parent.parts.filter(part => part.role === 'operator' && selected.has(part.id));
      if (parent.meta.implicit || parent.meta.implicitGaps?.length) {
        const adjacent = [parent.parts[index - 1], parent.parts[index + 1]];
        if (adjacent.some(part => isNode(part) && Array.from(characters(part)).some(token => selected.has(token.id)))) return true;
      }
      if (!contacts.length) return false;
      if (parent.kind === 'unod') return parent.meta.position !== 'circumfix';
      if (parent.kind !== 'binod') return false;
      const priority = node.meta.priority ?? rules.arithmetic[node.meta.operator]?.priority;
      const outer = parent.meta.priority ?? rules.arithmetic[parent.meta.operator]?.priority;
      return priority < outer || priority === outer &&
        (rules.arithmetic[parent.meta.operator]?.associativity === 'right' ? index === 0 : index > 0);
    };
    const visit = (node, parent = null, index = 0) => {
      // Consecutive system pairs around the same operand contribute at most
      // one textual pair. The receiving editor rebuilds its own scaffolding.
      const pairs = [];
      for (let pair = generatedPair(node); pair; pair = generatedPair(node)) {
        pairs.push(pair);
        node = pair.body;
      }
      const keep = needsScope(node,parent,index) && pairs.find(pair => selected.has(pair.open.id) && selected.has(pair.close.id));
      for (const pair of pairs) if (pair !== keep) {
        omit.add(pair.open.id);
        omit.add(pair.close.id);
      }
      node.parts.forEach((part,i) => {if (isNode(part)) visit(part,node,i);});
    };
    visit(tree);
    return entries.filter(token => selected.has(token.id) && !omit.has(token.id)).map(token => token.char).join('');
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
      const path = [...parents,n.id];
      ranges.set(n.id,{ids:[],start:0,end:0});
      for (const p of n.parts) {
        if (isToken(p)) ancestry.set(p.id,path);
        else if (isNode(p)) visit(p,path);
      }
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
    // Accumulate in source order, including when a function power splits
    // the source positions of the function name and its argument list.
    for (const member of map) for (const owner of member.ancestors) {
      const range = ranges.get(owner);
      if (!range.ids.length) range.start=member.start;
      range.ids.push(member.id);
      range.end=member.end;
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

// Read-only logical projection. Share unchanged subtrees with the source.
// A further ± is expanded only when the corresponding branch is read.
function distributeSigns(n){
  if(n.kind==='collection'){
    return {...n,parts:n.parts.map(p=>isNode(p)?distributeSigns(p):p)};
  }
  if(n.kind!=='relation'||!n.meta.comparison)return n;
  const sign=[...characters(n)].find(t=>t.char==='±'&&t.role==='operator');
  if(!sign)return n;
  const id='cases:'+sign.id;
  const link={id:id+':and',owner:id,char:'∧',role:'logical',origin:'AUTO'};
  function branch(op){
    const replace=p=>{
      if(!isNode(p))return p===sign?{...p,char:op,integration:undefined}:p;
      const parts=p.parts.map(replace);
      if(parts.every((part,i)=>part===p.parts[i]))return p;
      if(p.kind==='unod'&&p.parts[0]===sign){
        // Unary ±a means (0+a) and (0-a) at the same operand address.
        const zeroId=id+':zero',integer=zeroId+':int';
        const zero={id:zeroId,kind:'number',meta:{},parts:[{kind:'integer',id:integer,meta:{},
          parts:[{id:integer+':0',owner:integer,char:'0',role:'digits',origin:'AUTO'}]}]};
        return {...p,kind:'binod',meta:{operator:op,priority:10,derived:true},parts:[zero,...parts]};
      }
      const meta=p.kind==='binod'&&p.parts[1]===sign?{...p.meta,operator:op}:p.meta;
      return {...p,meta,parts};
    };
    return distributeSigns(replace(n));
  }
  let parts;
  return {kind:'collection',id,meta:{implicit:true,source:n.id},
    get parts(){return parts??=[branch('+'),link,branch('-')];}};
}

return {authoredMixedJoin,distributeSigns,Editor,Assembler,registry,argumentSlots,characters,nodeText,walk,resolveUnitAlias,normalizeDimension,isSymbolOffset,isEditingEvent};
})();
