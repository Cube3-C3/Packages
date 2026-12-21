/* The solver deals in compiled predicates. The host supplies all arithmetic,
   admissibility, dimensions and exact model checks. */
const MatchinLogicInference = (() => {
  'use strict';

  const key = JSON.stringify;
  const connectives = new Set(['and', 'or']);
  const compound = value => connectives.has(value[0]);
  const variables = value => typeof value === 'string' && value.startsWith('$') ? [value]
    : Array.isArray(value) ? value.slice(1).flatMap(variables) : [];

  function formula(value, negated = false) {
    const [op, ...children] = value;
    if (op === 'not') return formula(children[0], !negated);
    if (!compound(value)) return negated ? ['not', value] : value;
    const connective = negated ? (op === 'and' ? 'or' : 'and') : op;
    const parts = children.map(child => formula(child, negated))
      .flatMap(child => child[0] === connective ? child.slice(1) : [child]);
    const unique = [...new Map(parts.map(part => [key(part), part])).values()];
    return unique.length === 1 ? unique[0] : [connective, ...unique];
  }

  function identity(value) {
    return compound(value) ? key([value[0], ...value.slice(1).map(identity).sort()]) : key(value);
  }

  // Atoms may be signed. Expanding one OR creates disjoint proof scopes even
  // when their sets of satisfying valuations happen to overlap.
  function* alternatives(value, step = () => {}) {
    if (value[0] === 'or') {
      for (const child of value.slice(1)) {
        step();
        yield* alternatives(child, step);
      }
    } else if (value[0] === 'and') {
      const children = value.slice(1);
      function* combine(index, prefix) {
        if (index === children.length) {
          yield prefix;
          return;
        }
        for (const branch of alternatives(children[index], step)) {
          yield* combine(index + 1, [...prefix, ...branch]);
        }
      }
      yield* combine(0, []);
    } else {
      yield [value];
    }
  }

  function mandatory(value) {
    if (value[0] === 'or') return [];
    return value[0] === 'and' ? value.slice(1).flatMap(mandatory) : [value];
  }

  function orientations(rules, predicate) {
    return rules.flatMap(rule => {
      const lhs = formula(predicate(rule.lhs));
      const rhs = formula(predicate(rule.rhs));
      const make = (from, to, orientation) => ({
        id:rule.id, family:rule.family, orientation, connection:rule.connection,
        from, to, guards:rule.guards, parameters:rule.parameters,
        variables:[...new Set([...variables(from), ...variables(to), ...rule.guards.flatMap(variables)])]
      });
      return [make(lhs, rhs, 'forward'), ...(rule.connection === 'equivalence' ? [make(rhs, lhs, 'reverse')] : [])];
    });
  }

  class Limit extends Error {}
  function budget(limits) {
    const metrics = {states:0, transitions:0, maxDepth:0, rounds:0, branches:0, models:0};
    const cuts=new Set();
    return {
      metrics,cuts,
      state(count=1) {
        if (metrics.states+count > limits.max_states) throw new Limit('states');
        metrics.states+=count;
      },
      transition(count = 1) {
        if (metrics.transitions + count > limits.max_transitions) throw new Limit('transitions');
        metrics.transitions += count;
      },
      depth(depth) {
        if (depth > limits.max_depth) throw new Limit('depth');
        metrics.maxDepth = Math.max(metrics.maxDepth, depth);
      }
    };
  }

  function create(bridge, directions, limits) {
    const rules = directions.filter(rule => rule.family !== 'numeric_membership');
    const material = [...rules].sort((a,b) => Number(a.orientation==='reverse') - Number(b.orientation==='reverse'));

    function match(pattern, value, binding, meter) {
      if (pattern[0] !== value[0]) return [];
      if (pattern[0] === 'not') return match(pattern[1], value[1], binding, meter);
      if (!compound(pattern)) {
        meter.transition();
        return bridge.match(pattern,value,binding,meter);
      }
      if (pattern.length !== value.length) return [];
      function* pair(index, rest, current) {
        if (index === pattern.length) {
          yield current;
          return;
        }
        for (let i=0; i<rest.length; i++) {
          for (const next of match(pattern[index], rest[i], current, meter)) {
            yield* pair(index+1, rest.filter((_, j) => i!==j), next);
          }
        }
      }
      return pair(1, value.slice(1), binding);
    }

    function search(input, output, options = {}) {
      const meter = budget(limits);
      const trace = [];
      const finish = (status, evidence = {}) => ({status, input, output, ...evidence, metrics:meter.metrics, trace});
      const advances = new Set(['rule','algebra','registered-algebra','cases','by-contradiction']);
      const addStep = (kind, fields) => {
        const parentDepth=Math.max(0,...(fields.premises||[]).map(id=>trace[id].depth));
        const depth=Math.max(fields.depth||0,parentDepth+(advances.has(kind)?1:0));
        meter.depth(depth);
        const id = trace.length;
        trace.push({id, kind, ...fields, depth});
        return id;
      };

      function add(state, claim, depth, kind, fields = {}) {
        const id = identity(claim);
        if (state.facts.has(id)) return state.facts.get(id).step;
        meter.depth(depth);
        meter.state();
        const step = addStep(kind, {scope:state.id, claim, depth, ...fields});
        state.facts.set(id,{claim,step,depth});
        state.context = null;
        if (claim[0] === 'and') {
          for (const part of claim.slice(1)) add(state, part, depth, 'conjunct', {premises:[step]});
        }
        return step;
      }

      function makeState(parent, assumptions, depth, inheritedClause) {
        meter.depth(depth);
        meter.state();
        const id = meter.metrics.branches++;
        const state = {
          id, facts:new Map(parent?.facts), split:new Set(parent?.split),
          attempted:new Set(), normalized:new Set(), context:null, contextStep:null, depth
        };
        if (inheritedClause) state.split.add(inheritedClause.identity);
        for (const item of assumptions) add(state,item,depth,'assumption',
          inheritedClause ? {premises:[inheritedClause.step]} : {});
        addStep('scope',{scope:id,parent:parent?.id??null,assumptions,depth});
        return state;
      }

      function context(state) {
        if (state.context) return state.context;
        const atoms = [...state.facts.values()].filter(row => !compound(row.claim));
        state.context = bridge.context(atoms.map(row => row.claim));
        state.contextStep = addStep('domain-context',{scope:state.id,premises:atoms.map(row=>row.step),
          status:state.context.status});
        return state.context;
      }

      function algebraStep(state,claim,from,equalities,depth,premises=[],proof=null) {
        const used=equalities.map(fact=>state.facts.get(identity(fact))?.step).filter(step=>step!==undefined);
        return add(state,claim,depth,'algebra',{premises:[...new Set([...premises,...used])],
          before:from,equalities,...(proof&&{proof})});
      }

      function local(goal, state, depth = state.depth) {
        const found = state.facts.get(identity(goal));
        if (found) return found.step;
        if (goal[0] === 'and') {
          const premises = [];
          for (const part of goal.slice(1)) {
            const step = local(part,state,depth);
            if (step === null) return null;
            premises.push(step);
          }
          return add(state,goal,depth,'conjunction',{premises});
        }
        if (goal[0] === 'or') {
          const known = context(state);
          if (known.status !== 'ready') return null;
          const normalized = bridge.canonical(goal,known);
          const normalizedFact = normalized && state.facts.get(identity(normalized.claim));
          if (normalizedFact) return algebraStep(state,goal,normalized.claim,normalized.equalities,depth,[normalizedFact.step]);
          for (const part of goal.slice(1)) {
            const step = local(part,state,depth);
            if (step !== null) return add(state,goal,depth,'alternative',{premises:[step]});
          }
          return null;
        }

        const known = context(state);
        if (known.status !== 'ready') return null;
        meter.transition();
        const result = bridge.proveAtom(goal, known);
        if (result?.ok) return add(state,goal,depth,'domain-inference',{premises:[state.contextStep],proof:result});
        const normalized = bridge.canonical(goal,known);
        if (normalized) {
          const item = state.facts.get(identity(normalized.claim));
          if (item)return algebraStep(state,goal,normalized.claim,normalized.equalities,depth,[item.step]);
          const truth = bridge.proveAtom(normalized.claim,known);
          if (truth?.ok)return algebraStep(state,goal,normalized.claim,normalized.equalities,depth,[state.contextStep],truth);
        }
        return null;
      }

      function* premises(pattern, binding, state, depth) {
        const instantiated = variables(pattern).every(name => binding.has(name)) ? bridge.bind(pattern,binding) : null;
        if (instantiated) {
          const proof = local(instantiated,state,depth);
          if (proof !== null) yield {binding,proofs:[proof]};
          return;
        }
        for (const {claim,step} of [...state.facts.values()]) {
          for (const found of match(pattern,claim,binding,meter)) yield {binding:found,proofs:[step]};
        }
        if (pattern[0] === 'or') {
          for (const part of pattern.slice(1)) yield* premises(part,binding,state,depth);
        } else if (pattern[0] === 'and') {
          const parts = pattern.slice(1);
          function* join(index, current, proofs) {
            if (index === parts.length) {
              yield {binding:current,proofs};
              return;
            }
            for (const next of premises(parts[index],current,state,depth)) {
              yield* join(index+1,next.binding,[...proofs,...next.proofs]);
            }
          }
          yield* join(0,binding,[]);
        }
      }

      function apply(rule, binding, state, depth, proofs, strict = false) {
        if (!rule.variables.every(name => binding.has(name))) return null;
        const claim = bridge.bind(rule.to,binding);
        if (!strict && state.facts.has(identity(claim))) return null;
        const guards = rule.guards.map(guard => bridge.bind(guard,binding));
        const known = context(state);
        if (known.status !== 'ready') return null;
        const attempt = key([rule.id,rule.orientation,guards,claim,state.facts.size]);
        if (state.attempted.has(attempt)) return null;
        state.attempted.add(attempt);
        meter.transition();
        const evidence = guards.map(guard => bridge.proveAtom(guard,known));
        if (evidence.some(result => !result.ok)) return null;
        if (!bridge.admit(claim,known,meter)) return null;
        const provenGuards = guards.flatMap(guard => guard[0]==='and' ? mandatory(guard) : [guard])
          .map(guard => state.facts.get(identity(guard))?.step).filter(step => step!==undefined);
        const data = {rule:rule.id, orientation:rule.orientation,
          premises:[...new Set([...proofs,...provenGuards,...(guards.length?[state.contextStep]:[])])],
          input:bridge.bind(rule.from,binding),
          bindings:Object.fromEntries(binding), guards, guardProofs:evidence, connection:rule.connection};
        if (strict && state.facts.has(identity(claim))) {
          return addStep('rule',{scope:state.id, claim, depth, ...data});
        }
        return add(state,claim,depth,'rule',data);
      }

      function walkGoal(goal, visit) {
        visit(goal);
        if (compound(goal)) goal.slice(1).forEach(part => walkGoal(part,visit));
      }

      function knownGoalBindings(rule, goals) {
        const all = [...Object.entries(options.parameters||{})]
          .filter(([name]) => rule.parameters.includes(name));
        const explicit = new Map(all);
        function* variants() {
          for (const goal of goals) yield* match(rule.to,goal,explicit,meter);
          yield explicit;
        }
        return variants();
      }

      function normalizeFacts(state, depth, goal) {
        const known = context(state);
        if (known.status !== 'ready') return;
        const round = state.facts.size;
        for (const item of [...state.facts.values()]) {
          const tryKey = key([item.claim,round]);
          if (state.normalized.has(tryKey)) continue;
          state.normalized.add(tryKey);
          const normalized = bridge.canonical(item.claim,known);
          if (normalized) {
            meter.transition();
            algebraStep(state,normalized.claim,item.claim,normalized.equalities,depth,[item.step]);
          }
          for (const variant of bridge.algebraicVariants(item.claim,known,meter)) {
            const {claim,...evidence} = variant;
            add(state,claim,depth,'registered-algebra',{premises:[item.step],before:item.claim,...evidence});
          }
          if (!compound(item.claim) && !compound(goal) && goal[0]===item.claim[0] &&
              !state.facts.has(identity(goal))) {
            const evidence = bridge.algebraicMatch?.(item.claim,goal,known,meter);
            if (evidence?.ok) add(state,goal,depth,'algebra',{premises:[item.step],before:item.claim,proof:evidence});
          }
        }
      }

      function byContradiction(state,goal,depth) {
        const known=context(state);
        if(!compound(goal)||known.status!=='ready'||!bridge.total(goal,known))return null;
        const contrary=formula(goal,true);
        const steps=[];
        for(const assumptions of alternatives(contrary,()=>meter.transition())){
          const child=makeState(state,assumptions,depth+1,null);
          const checked=context(child);
          if(checked.status!=='empty')return null;
          steps.push(addStep('contradiction',{scope:child.id,depth:depth+1,claim:contrary,
            premises:[child.contextStep],proof:checked.certificate}));
        }
        return addStep('by-contradiction',{scope:state.id,depth,claim:goal,hypothesis:contrary,premises:steps});
      }

      function solve(state, goal) {
        const goals = [];
        walkGoal(goal,claim => goals.push(claim));
        let depth = state.depth;
        while (true) {
          meter.depth(depth);
          const known = context(state);
          if (known.status === 'empty') {
            return addStep('contradiction',{scope:state.id,depth,claim:goal,proof:known.certificate,
              premises:[...state.facts.values()].map(item => item.step)});
          }
          if (known.status !== 'ready') return null;
          const ready = local(goal,state,depth);
          if (ready !== null) return ready;
          meter.metrics.rounds++;
          const previousSize = state.facts.size;
          normalizeFacts(state,depth+1,goal);
          const normalized = local(goal,state,depth+1);
          if (normalized !== null) return normalized;
          for (const rule of material) {
            const processed = new Set();
            for (const binding of knownGoalBindings(rule,goals)) {
              // Snapshot each join. New deductions become input to the next
              // rule or wave, never new iterator values in this join itself.
              for (const row of premises(rule.from,binding,state,depth)) {
                if (!rule.variables.every(name => row.binding.has(name))) continue;
                const id = key(rule.variables.map(name => row.binding.get(name)));
                if (processed.has(id)) continue;
                processed.add(id);
                const fired = apply(rule,row.binding,state,depth+1,row.proofs);
                if (fired !== null) {
                  const known = context(state);
                  if (known.status === 'empty') break;
                  if (known.status === 'ready') {
                    const produced = trace[fired].claim;
                    const folded = bridge.canonical(produced,known);
                    if (folded) algebraStep(state,folded.claim,produced,folded.equalities,depth+1,[fired]);
                    const pass = local(goal,state,depth+1);
                    if (pass !== null) return pass;
                  }
                }
              }
              if (context(state).status === 'empty') break;
            }
            if (context(state).status === 'empty') break;
          }
          if (state.facts.size === previousSize) break;
          depth++;
        }

        const contradiction=byContradiction(state,goal,depth);
        if(contradiction!==null)return contradiction;
        for (const [id,item] of state.facts) {
          if (item.claim[0] !== 'or' || state.split.has(id)) continue;
          const steps = [];
          let complete = true;
          for (const branch of alternatives(item.claim,() => meter.transition())) {
            const child = makeState(state,branch,depth+1,{identity:id,step:item.step});
            const proof = solve(child,goal);
            if (proof === null) {
              complete = false;
              break;
            }
            steps.push(proof);
          }
          if (complete) return addStep('cases',{scope:state.id,claim:goal,depth,premises:[item.step,...steps]});
        }
        return null;
      }

      try {
        if (options.counterexamples !== false && !options.directRule) {
          const counterexample = bridge.counterexample(input,output,meter);
          if (counterexample) {
            addStep('counterexample',{counterexample});
            return finish('refuted',{counterexample});
          }
        }

        const proofs = [];
        let open = 0;
        for (const branch of alternatives(input,() => meter.transition())) {
          const state = makeState(null,branch,0,null);
          bridge.seed(state.id, branch, context(state), addStep);
          const sourceProof = add(state,input,0,'premise');
          let proof;
          if (options.directRule) {
            const direct = directions.find(item => item.id===options.directRule.id && item.orientation===options.directRule.orientation);
            proof = null;
            if (direct) {
              const supplied = new Map(Object.entries(options.parameters||{}));
              for (const left of match(direct.from,input,supplied,meter)) {
                for (const binding of match(direct.to,output,left,meter)) {
                  proof = apply(direct,binding,state,1,[sourceProof],true);
                  if (proof !== null) break;
                }
                if (proof !== null) break;
              }
            }
          } else {
            proof = solve(state,output);
          }
          if (proof === null) open++;
          else proofs.push(proof);
        }
        if (open) return finish('unconfirmed',{reason:meter.cuts.size?'budget':'frontier',
          ...(meter.cuts.size&&{cutoffs:[...meter.cuts]}),openBranches:open,proofs});
        return finish('established',{proofs});
      } catch (error) {
        if (!(error instanceof Limit)) throw error;
        return finish('unconfirmed',{reason:'budget',limit:error.message});
      }
    }

    return {search};
  }

  return Object.freeze({create, formula, identity, alternatives, mandatory, orientations});
})();
