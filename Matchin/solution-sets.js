'use strict';

// Directed normalization for finite exact solution sets. Arithmetic, guards,
// and interval projection are supplied by the existing proof context.
const createMatchinSolutionSets = (runtime, createAlgebra) => {
  const syntax = runtime.logic, {q} = matchinRationals;
  const zero = ['int', '0'], two = ['int', '2'];
  const key = JSON.stringify;
  const equal = (a, b) => key(a) === key(b);
  const exact = ({n, d}) => d === '1' ? ['int', n] : ['rat', n, d];
  const cmp = (a, b) => {
    const difference = BigInt(a.n)*BigInt(b.d) - BigInt(b.n)*BigInt(a.d);
    return difference < 0n ? -1 : difference > 0n ? 1 : 0;
  };
  const cache = new WeakMap();
  const unsupported = reason => { throw new Error(reason); };

  function atoms(...trees) {
    const found = new Map();
    let count = 0;
    function walk(node) {
      if (!Array.isArray(node)) return;
      if (++count > 160) unsupported('structure-limit');
      if (node[0] === 'atom') found.set(node[1], node);
      else node.slice(1).forEach(walk);
    }
    trees.forEach(walk);
    return found;
  }

  function normalize(statement, variable, context) {
    const started = performance.now(), metrics = {states:0, transitions:0};
    const steps = [], obligations = new Map();
    const {cat, settings, ambient, common, requirements, project, includes} = context;
    const algebra = createAlgebra({...settings, maxWork:4000, maxTerms:24, maxBits:512});
    const math = {...settings, domain:ambient};
    const state = () => {
      if (++metrics.states > 24) unsupported('state-limit');
    };
    const transition = (kind, evidence) => {
      if (++metrics.transitions > 64) unsupported('transition-limit');
      steps.push({kind,...evidence});
    };
    function requirement(atom) {
      const needed = requirements([atom]);
      if (needed.pending || needed.unsupported.length || needed.impossible) unsupported('definedness');
      for (const row of needed.conditions) {
        const predicate = syntax.conditionPredicate(row);
        if (!predicate) unsupported('domain-predicate');
        obligations.set(key(predicate), predicate);
      }
      return needed;
    }
    function number(node) {
      if (atoms(node).size) return null;
      return algebra.value(algebra.expression(runtime.fromAST(node)));
    }
    function polynomial(node) {
      const [op,...parts] = node;
      if (op === 'int' || op === 'rat') return;
      if (op === 'atom' && equal(node,variable)) return;
      if (['add','sub','mul','neg'].includes(op)) return parts.forEach(polynomial);
      if (op === 'div' || op === 'pow') {
        parts.forEach(polynomial);
        const value = number(parts[1]);
        if (value && (op === 'div' ? value.n !== 0n : value.d === 1n && value.n >= -16n && value.n <= 16n &&
            (value.n > 0n || !!number(parts[0])?.n))) return;
      }
      if (op === 'sqrt') {
        polynomial(parts[0]);
        if (number(node)) return;
      }
      unsupported('outside-polynomial-fragment');
    }
    function equality(atom, needed) {
      const [,left,right] = atom;
      polynomial(left);
      polynomial(right);
      const term = node => algebra.expression(runtime.fromAST(node));
      const difference = algebra.plus(term(left),algebra.negative(term(right)));
      if (!algebra.constantOf(difference.d)?.n || [...difference.p.values()].some(t =>
        t.powers.some(([id,degree]) => id !== variable[1] || degree > 2))) unsupported('outside-quadratic-fragment');
      const projection = project(atom,needed);
      const component = projection.components.find(component => component.id === variable[1]);
      if (projection.pending || projection.unsupported.length || (projection.conditions.some(row =>
        row.source === 'solution-set-equation' && !['solved','constant-true','constant-false'].includes(row.disposition))))
        unsupported('incomplete-exact-projection');
      const intervals = projection.impossible ? [] : component?.intervals;
      if (!intervals || intervals.some(({lo,hi,lc,hc}) => !lc || !hc || !lo || !hi || cmp(lo,hi) !== 0))
        unsupported('non-finite-projection');
      const values = intervals.map(({lo}) => lo);
      transition('exact-polynomial-projection',{input:atom, normalized:algebra.tree(difference),values});
      return values;
    }
    function apply(rule, input, guards, domain) {
      if (!rule || rule.connection !== 'equivalence') return null;
      const work = {work:0,limited:false};
      const bindings = syntax.match(syntax.predicate(rule.lhs), input, new Map(), work, math, false);
      if (work.limited) unsupported('rule-matcher-limit');
      for (const binding of bindings) {
        const conditions = rule.guards.map(guard => syntax.bind(guard,binding));
        if (!conditions.every(guard => guards(guard,domain))) continue;
        return {rule:rule.id, input, output:syntax.bind(syntax.predicate(rule.rhs),binding), guards:conditions};
      }
      return null;
    }
    function roots(atom, needed, depth) {
      const [,left,right] = atom;
      const [op] = left;
      const rule = op === 'log' && right[0] === 'log' ? 'LOG003' : {pow:'POW002',abs:'ABS002',log:'LOG001'}[op];
      const local = context.combine(needed);
      const proven = (guard, domain) => runtime.prove(guard,{...math,domain}) === true;
      if (rule === 'LOG003' || rule && (op !== 'pow' || equal(left[2],two)) && number(right) &&
          (op !== 'log' || number(left[1]))) {
        const step = apply(cat.inference?.byId[rule],atom,proven,local);
        if (step) {
          transition('registered-equivalence',step);
          return visit(step.output,depth+1);
        }
      }
      if (op === 'sqrt' && atoms(left).size) {
        polynomial(left[1]);
        polynomial(right);
        const square = ['pow',left,two], target = ['pow',right,two];
        const rewrite = cat.automatic.find(rule => rule.id === 'S002' && rule.connection === 'equivalence');
        const budget = {work:0,limited:false};
        const [binding] = rewrite ? syntax.match(rewrite.lhs,square,new Map(),budget,math,false) : [];
        const guards = binding && rewrite.guards.map(guard => syntax.bind(guard,binding));
        if (!guards || budget.limited || !guards.every(guard => proven(guard,local))) unsupported('sqrt-rewrite');
        const inverse = apply(cat.inference?.byId.POW002,['eq',square,target],guard =>
          equal(guard,['ge',target,zero]) || equal(guard,['nonnegative',target]),local);
        if (!inverse) unsupported('sqrt-inverse');
        // Both sides of the square are real. Of the two branches of POW002,
        // the principal root agrees with the RHS precisely when the RHS >= 0.
        const sign = ['ge',right,zero], input = ['eq',syntax.bind(rewrite.rhs,binding),target];
        transition('principal-square-root',{rule:rewrite.id,inverse,guards,sign,input:atom,output:input});
        const projected = equality(input,needed), kept = projected.filter(value => at(sign,value,variable));
        transition('exact-filter',{predicates:[sign],before:projected,after:kept});
        return kept;
      }
      return equality(atom,needed);
    }
    function visit(node, depth) {
      if (depth > 8) unsupported('depth-limit');
      state();
      const [op,...parts] = node;
      if (op === 'or') {
        transition('union',{branches:parts.length});
        return parts.flatMap(part => visit(part,depth+1));
      }
      if (op === 'and') {
        // A finite equality (or disjunction) supplies a complete candidate set.
        const anchor = parts.find(part => ['eq','or'].includes(part[0]));
        if (!anchor) unsupported('no-finite-anchor');
        const filters = parts.filter(part => part !== anchor);
        for (const filter of filters) {
          if (!['eq','neq','lt','le','gt','ge'].includes(filter[0])) unsupported('branch-filter');
          filter.slice(1).forEach(polynomial);
          requirement(filter);
        }
        const projected = visit(anchor,depth+1), kept = projected.filter(value => filters.every(filter => at(filter,value,variable)));
        transition('exact-filter',{anchor,predicates:filters,before:projected,after:kept});
        return kept;
      }
      if (op !== 'eq') unsupported('unsupported-assertion');
      const shapes = ['abs','sqrt','log','pow'];
      const swap = shapes.includes(parts[1][0]) && atoms(parts[1]).size && !shapes.includes(parts[0][0]);
      const normalized = swap ? ['eq',parts[1],parts[0]] : node;
      if (swap) transition('equality-symmetry',{input:node,output:normalized});
      return roots(normalized,requirement(node),depth);
    }

    try {
      const projected = visit(statement,0);
      const values = projected.filter(value => common.every(predicate => at(predicate,value,variable))).sort(cmp);
      if (values.length !== projected.length) transition('ambient-filter',{before:projected,after:values});
      if (values.length > 16) unsupported('collection-limit');
      const unique = values.filter((value,index) => index === 0 || cmp(value,values[index-1]) !== 0);
      if (unique.length !== values.length) transition('exact-deduplication',{before:values.length,after:unique.length});
      const predicates = [...obligations.values()];
      if (!unique.length && predicates.length && !includes(predicates)) unsupported('empty-with-unproved-definedness');
      return {status:'complete', form:{variable,values:unique}, obligations:predicates,steps,metrics,ms:performance.now()-started};
    } catch (error) {
      return {status:'unavailable',reason:error.message,steps,metrics,ms:performance.now()-started};
    }
  }

  function at(predicate, value, variable) {
    function substitute(node) {
      if (!Array.isArray(node)) return node;
      if (equal(node,variable)) return exact(value);
      return [node[0],...node.slice(1).map(substitute)];
    }
    const proof = syntax.exact(substitute(predicate));
    if (typeof proof !== 'boolean') unsupported('unproved-exact-condition');
    return proof;
  }

  return function compare(source, input, output, context, store) {
    try {
      const {cat,scope,ambient,settings} = context;
      const common = scope.domain.conditions.map(row => row.predicate);
      const variables = atoms(source,input,output,...common);
      const [variable] = variables.values();
      if (variables.size !== 1 || JSON.parse(variable[1])[0] !== 'var' || ambient.components.some(c => c.integer) ||
          cat.transformations.meta.default_number_domain !== 'R') return null;
      if (common.some(predicate => !predicate) || scope.dimensions.some(row => Object.keys(row.constant).length)) return null;
      // Fresh dimension checking precedes every lookup. Row-level constraints
      // describe the current syntax, while the cache models the real scalar.
      const signature = key([source,scope.mode,[...new Set(common.map(key))].sort(),
        scope.domain.components,scope.dimensionless,settings.physicsSession?.context]);
      let registries = cache.get(cat);
      if (store && !registries) cache.set(cat, registries = new WeakMap());
      let entries = registries?.get(settings.registry);
      if (store && !entries) registries.set(settings.registry, entries = new Map());
      const entry = store && entries.get(signature), built = [];
      function build(name, statement) {
        built.push(name);
        return normalize(statement,variable,{...context,common});
      }
      const initial = entry?.initial || build('initial',source);
      const previous = equal(source,input) ? initial : entry && equal(entry.input,input) ? entry.previous : build('previous',input);
      const candidate = equal(input,output) ? previous : build('candidate',output);
      const forms = [initial,previous,candidate];
      const evidence = {initial,previous,candidate,built,reusedInitial:!!entry};
      function remember(input, previous) {
        if (!store || initial.status !== 'complete') return;
        if (!entries.has(signature) && entries.size >= 16) entries.delete(entries.keys().next().value);
        entries.set(signature,{initial,input,previous});
      }
      remember(input,previous);
      if (!forms.every(form => form.status === 'complete')) return {...evidence,status:'unavailable'};
      if (!equal(initial.form,previous.form)) return {...evidence,status:'unavailable',reason:'previous-form-changed'};
      const predicates = [...new Map(forms.flatMap(form => form.obligations).map(p => [key(p),p])).values()];
      try {
        const points = [...previous.form.values,...candidate.form.values];
        if (!points.every(value => predicates.every(predicate => at(predicate,value,variable))))
          return {...evidence,status:'unavailable',reason:'cross-branch-definedness'};
      } catch (error) {
        return {...evidence,status:'unavailable',reason:error.message};
      }
      const difference = (a,b) => a.form.values.filter(value => !b.form.values.some(other => cmp(value,other) === 0));
      const lost = difference(previous,candidate), added = difference(candidate,previous);
      if (lost.length || added.length) return {...evidence,status:'different',lost,added};
      remember(output,candidate);
      return {...evidence,status:'equal'};
    } catch {
      return null;
    }
  };
};
