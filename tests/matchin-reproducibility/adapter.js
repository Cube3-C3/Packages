// Test observer for the stock Matchin runtime and its forward rule enumerator.
globalThis.MatchinContour = (() => {
  const H = module_fis_history;
  const F = module_fis_data;
  const rt = mathRuntime;
  const {primitiveConditions, substitute, matches} = rt.contour;
  const registry = module_measurements.registry;
  const key = JSON.stringify;
  const rationalOne = ['int', '1'];
  const emptyDomain = () => ({
    components: [], conditions: [], pending: false, impossible: false, unsupported: []
  });
  const resultCheck = result => ({
    ok: result.ok, status: result.status, reason: result.reason,
    ...(result.inclusion && {inclusion: result.inclusion}),
    ...(result.unproved && {unproved: result.unproved}),
    ...(result.variables && {variables: result.variables}),
    ...(result.proof?.anchorClasses && {
      source_classes: result.proof.anchorClasses, candidate_classes: result.proof.candidateClasses
    })
  });
  const domainView = domain => ({
    impossible: domain.impossible, pending: domain.pending, unsupported: domain.unsupported,
    projection: domain.projection,
    components: domain.components,
    conditions: domain.conditions.map(({canonical, relation, source, disposition, text}) =>
      ({canonical, relation, source, disposition, text}))
  });
  const atom = meta => ['atom', key(['var', meta.slice(1), []])];

  // This is a structural representative of the two declared scalar AC laws.
  // It performs no numeric, polynomial, function or relation simplification.
  function acTree(tree, laws) {
    if (!Array.isArray(tree)) return tree;
    const [op, ...children] = tree;
    const terms = children.map(child => acTree(child, laws));
    if (!laws[op]?.includes('associative') || !laws[op].includes('commutative')) {
      return [op, ...terms];
    }
    const flatten = child => child[0] === op ? child.slice(1).flatMap(flatten) : [child];
    const sorted = terms.flatMap(flatten).sort((a, b) => {
      const left = key(a);
      const right = key(b);
      return left < right ? -1 : left > right ? 1 : 0;
    });
    return sorted.slice(1).reduce((left, right) => [op, left, right], sorted[0]);
  }

  function withoutRule(full, id, limits) {
    return {
      ...full,
      limits,
      compiledRuleIds: full.compiledRuleIds.filter(ruleId => ruleId !== id),
      transformations: {...full.transformations, rules: full.transformations.rules.filter(rule => rule.id !== id)},
      automatic: full.automatic.filter(rule => rule.id !== id),
      manual: full.manual.filter(rule => rule.id !== id)
    };
  }

  function testCase(rule, full, limits) {
    const started = performance.now();
    const env = new Map();
    function findMetas(node) {
      if (typeof node === 'string' && node.startsWith('$')) env.set(node, atom(node));
      if (Array.isArray(node)) node.slice(1).forEach(findMetas);
    }
    [rule.lhs, rule.rhs, ...rule.guards].forEach(findMetas);
    const input = substitute(rule.lhs, env);
    const output = substitute(rule.rhs, env);
    const guards = rule.guards.map(guard => substitute(guard, env));
    const details = {
      id: rule.id, family: rule.family, mode: rule.mode, connection: rule.connection,
      rewrite: rule.catalog_rewrite, conditions: rule.catalog_conditions, compiled: rule,
      input, output, guards, bindings: Object.fromEntries(env)
    };
    const cat = withoutRule(full, rule.id, limits);
    const options = {registry, mathCatalogue: cat, autoODZ: false};
    const reference = rt.fromAST(input);
    const candidate = rt.fromAST(output);
    const knownRows = guards.flatMap(guard => primitiveConditions(guard, 'catalogue-hypothesis', null));
    if (knownRows.includes(null)) throw Error('Unsupported catalogue hypothesis');
    const inheritedRestrictions = {...emptyDomain(), conditions: knownRows};
    const hypotheses = deriveRestrictions(rt.fromAST(rationalOne), registry, {...options, inheritedRestrictions});
    const domain = deriveRestrictions(reference, registry, {...options, domain: hypotheses, inheritedRestrictions});
    const context = {...options, domain, initialDomain: domain};
    const physicsSession = F.createSession();
    const ordinary = (tree, scope) => H.inspect(tree, {session: physicsSession, scope, registry})
      .map(row => ({...row, ordinary: true, selection: null}));
    const initialPhysics = H.capture(reference, {session: physicsSession, registry, rows: ordinary(reference)});
    const readDomain = tree => deriveRestrictions(tree, registry, {...options, domain});
    function verify(ast) {
      const tree = rt.fromAST(ast);
      const required = readDomain(tree);
      const domainCheck = solutionRangeMatch(reference, tree, null, {...context, candidateDomain: required});
      const dimensionCheck = H.compare(reference, tree, {
        registry, physicsSession, initialPhysics, resolvedCandidateRows: ordinary(tree, initialPhysics)
      }).criterion;
      return {
        ok: domainCheck.ok && dimensionCheck.ok,
        domain: resultCheck(domainCheck), required_domain: domainView(required),
        dimension: resultCheck(dimensionCheck)
      };
    }
    const sourceCheck = verify(input);
    const endpoint = verify(output);
    const sourceEstablished = !domain.pending && !domain.impossible && !domain.unsupported.length;
    const conditions = guards.map(predicate => ({predicate, result: rt.prove(predicate, context)}));
    const matchBudget = {work: 0, limited: false};
    const sameTree = (left, right) => key(left) === key(right);
    const sameAC = (left, right) => sameTree(acTree(left, full.operatorLaws.properties),
      acTree(right, full.operatorLaws.properties));
    const directMatches = matches(rule.lhs, input, new Map(), matchBudget, context)
      .flatMap(binding => rule.mode === 'manual_only'
        ? matches(rule.rhs, output, binding, matchBudget, context)
        : [binding]);
    const directMatchesTarget = directMatches.some(binding => sameAC(substitute(rule.rhs, binding), output));
    // The full registry is only used for the positive control. Every
    // counterfactual executes through a fresh snapshot with the target excluded.
    const fullResult = sourceEstablished
      ? rt.compare(reference, candidate, chooseTarget(reference), {...context, mathCatalogue: full})
      : null;
    const onlyRule = sourceEstablished ? rt.compare(reference,candidate,chooseTarget(reference),{
      ...context,mathCatalogue:{...full,
        automatic:full.automatic.filter(item=>item.id===rule.id),
        manual:full.manual.filter(item=>item.id===rule.id)}
    }) : null;

    function run(mode) {
      const strict = mode !== 'native';
      const checks = new Map([[key(input), sourceCheck], [key(output), endpoint]]);
      const blocked = new Map();
      const discovered = [];
      const cutReasons = new Set();
      const metrics = {
        discovered: [0, 0], expanded: [0, 0], deepest_discovered: [0, 0],
        matcher_calls: 0, matcher_work: 0, matched_bindings: 0, safety_checks: 0
      };
      let witness = null;
      function checked(tree) {
        const id = key(tree);
        if (!checks.has(id)) {
          metrics.safety_checks++;
          checks.set(id, verify(tree));
        }
        return checks.get(id);
      }
      function stepTree(raw, canonical) {
        return {raw, canonical, raw_check: checked(raw), canonical_check: checked(canonical)};
      }
      function extract(record) {
        const steps = [];
        for (let cursor = record; cursor; cursor = cursor.via?.previous) {
          const via = cursor.via;
          steps.push({
            depth: cursor.depth,
            rule: via?.rule ?? null, path: via?.path ?? null,
            matched: via?.matched ?? null, replacement: via?.replacement ?? null,
            bindings: via ? Object.fromEntries(via.binding) : null,
            guards: via?.guards ?? [], ...stepTree(cursor.raw, cursor.node)
          });
        }
        return steps.reverse();
      }
      const trace = {
        directed: mode === 'directed', exact: strict, automaticOnly: strict,
        canonical: strict ? tree => acTree(tree, full.operatorLaws.properties) : null,
        cut: reason => cutReasons.add(reason),
        match(budget, bindingCount) {
          metrics.matcher_calls++;
          metrics.matcher_work += budget.work;
          metrics.matched_bindings += bindingCount;
          if (budget.limited) cutReasons.add('matcher');
        },
        discover(record) {
          record.contourIndex = discovered.length;
          discovered.push(record);
          metrics.discovered[record.side]++;
          metrics.deepest_discovered[record.side] = Math.max(metrics.deepest_discovered[record.side], record.depth);
        },
        expand(record) {
          metrics.expanded[record.side]++;
        },
        admit(raw, tree, ruleId) {
          if (!strict) return true;
          const rawCheck = checked(raw);
          const normalizedCheck = checked(tree);
          if (rawCheck.ok && normalizedCheck.ok) return true;
          const id = ruleId ?? 'initial-canonical';
          const item = blocked.get(id) || {rule: ruleId ?? null, count: 0, raw, canonical: tree, rawCheck, normalizedCheck};
          item.count++;
          blocked.set(id, item);
          return false;
        },
        join(record, opposite) {
          const pair = record.side === 0 ? [record, opposite] : [opposite, record];
          witness = {kind: 'join', left: extract(pair[0]), right: extract(pair[1])};
        },
        derived(left,right,forms) {
          function traceSide(input,form) {
            function replace(tree,path,value) {
              return path.length ? tree.map((node,index) => index === path[0] ? replace(node,path.slice(1),value) : node) : value;
            }
            const states = [{depth:0,rule:null,...stepTree(input,input)}];
            let tree = input;
            for (const step of form.steps) {
              const matched = replace(tree,step.path,step.input);
              tree = replace(tree,step.path,step.output);
              states.push({depth:states.length,rule:step.rule,path:step.path,orientation:step.orientation,
                guards:step.guards,matched,matched_check:checked(matched),...stepTree(tree,tree)});
            }
            const last = states.at(-1);
            Object.assign(last,stepTree(tree,form.tree));
            return states;
          }
          witness = {kind:'endpoint-normalization',left:traceSide(left,forms.left),right:traceSide(right,forms.right)};
        },
        direct(kind, id, before, raw, next, guardRows, binding, expectedTree = output) {
          witness = {kind, left: [
            {depth: 0, rule: null, ...stepTree(before, before)},
            {depth: 1, rule: id, path: [], bindings: Object.fromEntries(binding), guards: guardRows, ...stepTree(raw, next)}
          ], right: [{depth: 0, rule: null, ...stepTree(output, expectedTree)}]};
        }
      };
      const time = performance.now();
      const raw = rt.compare(reference, candidate, chooseTarget(reference), {...context, __contour: trace});
      metrics.elapsed_ms = performance.now() - time;
      const steps = witness ? [...witness.left, ...witness.right] : [];
      const leaked = steps.some(step => step.rule === rule.id) || raw.proof?.rule_ids.includes(rule.id);
      if (leaked) throw Error('Ablated rule leaked into proof');
      if (raw.ok !== !!witness) throw Error('Missing witness or unaccepted witness');
      const certified = sourceEstablished && sourceCheck.ok && endpoint.ok &&
        conditions.every(row => row.result === true) &&
        steps.every(step => step.raw_check.ok && step.canonical_check.ok && (step.matched_check?.ok ?? true));
      const status = raw.ok ? (certified ? 'PROVED' : 'UNVERIFIED')
        : raw.proof?.limited ? 'BUDGET_EXHAUSTED'
        : !sourceEstablished || !sourceCheck.ok || !endpoint.ok || conditions.some(row => row.result !== true)
          ? 'UNVERIFIED' : 'NO_PATH';
      const ruleIds = steps.filter(step => step.rule !== null).map(step => step.rule);
      const searches = discovered.map(record => ({
        index: record.contourIndex, side: record.side === 0 ? 'left' : 'right', depth: record.depth,
        parent: record.via?.previous.contourIndex ?? null, rule: record.via?.rule ?? null,
        path: record.via?.path ?? null, ...stepTree(record.raw, record.node)
      }));
      return {
        status, metrics, raw, cut_reasons: [...cutReasons], blocked: [...blocked.values()],
        witness, search_states: searches, rule_ids: [...new Set(ruleIds)],
        depth: witness ? witness.left.at(-1).depth + witness.right.at(-1).depth : null
      };
    }
    const directed = run('directed');
    const common = run('common');
    const native = run('native');
    return {
      ...details, ablated_registry: {
        automatic: cat.automatic.length, manual: cat.manual.length,
        ids: cat.compiledRuleIds
      },
      control: {
        direct_matches_target: directMatchesTarget, source_established: sourceEstablished,
        guard_checks: conditions, full_registry: fullResult, only_rule:onlyRule, match_budget: matchBudget,
        ...(rt.explain && {inference:guards.map(guard => rt.explain(guard,context))})
      },
      stock_input: {reference, candidate, initialDomain: domain},
      domain: domainView(domain), hypothesis_domain: domainView(hypotheses),
      source_check: sourceCheck, endpoint, directed, common, native, elapsed_ms: performance.now() - started
    };
  }

  function checkNumericInference(id) {
    const full = F.store.catalogue.math;
    const index = full.inference.numericMembership;
    const entry = Object.values(index).flat().find(rule => rule.id === id);
    if (!entry) return {id,status:'BLOCKED',reason:'FAMILY_NOT_CONNECTED'};
    const bindings = new Map();
    function collect(node) {
      if (typeof node === 'string' && node.startsWith('$')) bindings.set(node,atom(node));
      if (Array.isArray(node)) node.slice(1).forEach(collect);
    }
    collect(entry.conclusion);
    const conclusion = substitute(entry.conclusion,bindings);
    const flatten = predicate => predicate[0] === 'and' ? predicate.slice(1).flatMap(flatten) : [predicate];
    const premises = entry.premises.flatMap(flatten).map(p => substitute(p,bindings));
    const conditions = premises.map(predicate => ({
      expression:rt.fromAST(predicate[1]),bound:rt.fromAST(['int','0']),relation:'predicate',
      source:'catalogue-hypothesis',registryConstraint:{predicate}
    }));
    const mathCatalogue = {...full,inference:{...full.inference,numericMembership:{[entry.conclusion[0]]:[entry]}}};
    const proof = rt.explain(conclusion,{registry,mathCatalogue,domain:{...emptyDomain(),conditions}});
    return {id,premises,conclusion,proof,status:proof.result === 'established' &&
      proof.trace.some(step => step.rule === id) ? 'PASS' : 'FAIL'};
  }

  function checkInference(id,limits) {
    const full=F.store.catalogue.math;
    const rule=full.inference.byId[id];
    const env=new Map();
    function collect(node) {
      if(typeof node==='string'&&node.startsWith('$'))env.set(node,atom(node));
      if(Array.isArray(node))node.slice(1).forEach(collect);
    }
    [rule.lhs,rule.rhs,...rule.guards].forEach(collect);
    const input=rt.fromAST(substitute(rule.lhs,env)),output=rt.fromAST(substitute(rule.rhs,env));
    const parameters=Object.fromEntries(rule.parameters.map(name=>[name,env.get(name)]));
    const assumptions=rule.guards.map(guard=>substitute(guard,env));
    const dimensionless=[...env.values()];
    const options={registry,logicLimits:limits,parameters,assumptions,dimensionless,counterexamples:false};
    const logic=Matchin.equivalence.logic;
    const direct={forward:logic.apply(input,output,id,{...options,mathCatalogue:full})};
    if(rule.connection==='equivalence')
      direct.backward=logic.apply(input,output,id,{...options,mathCatalogue:full,reverse:true});
    const rules=full.inference.rules.filter(item=>item.id!==id);
    const numericMembership=Object.fromEntries(Object.entries(full.inference.numericMembership).map(([op,items])=>
      [op,items.filter(item=>item.id!==id)]));
    const ablatedCatalogue={...full,inference:{...full.inference,rules,numericMembership,
      byId:Object.fromEntries(rules.map(item=>[item.id,item]))}};
    const ablatedOptions={...options,mathCatalogue:ablatedCatalogue};
    const ablated=rule.connection==='equivalence'
      ? (({forward,backward})=>({forward,backward}))(logic.compare(input,output,ablatedOptions))
      : {forward:logic.entails(input,output,ablatedOptions)};
    return {id,family:rule.family,connection:rule.connection,parameters,assumptions,dimensionless,
      ablated_rule_ids:rules.map(item=>item.id),direct,ablated};
  }

  function load() {
    const full = F.store.catalogue.math;
    return {
      source: full.source, limits: full.limits, catalogue: full.catalogue,
      strategies: full.transformations.normalization_strategies,
      transformation_ids: full.compiledRuleIds,
      inference: {
        status: Matchin.equivalence.logic?.entails ? 'BIDIRECTIONAL_LOGIC'
          : Object.keys(full.inference.numericMembership||{}).length
            ? 'NUMERIC_MEMBERSHIP_ODZ' : 'COMPILED_NO_EXECUTOR',
        id: full.inference.id, schema_version: full.inference.schema_version,
        rule_count: full.inference.rule_count, rules: full.inference.rules
      }
    };
  }

  return {
    load,
    checkNumericInference,
    checkInference,
    check(id, limits) {
      const full = F.store.catalogue.math;
      const rule = full.transformations.rules.find(row => row.id === id);
      if (!rule) throw Error('Unknown rule ' + id);
      return testCase(rule, full, limits);
    }
  };
})();
