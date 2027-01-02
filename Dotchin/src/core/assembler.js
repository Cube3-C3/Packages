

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
