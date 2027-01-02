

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
