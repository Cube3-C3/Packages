const MatchinNumericInference = (() => {
  'use strict';

  const membership = Object.freeze({'ℕ':'positive_integer','ℤ':'integer','ℚ':'rational','ℝ':'real'});
  const predicates = new Set(Object.values(membership));
  const zero = ['int','0'];

  function compile(rules, predicate) {
    const byConclusion = {};
    for (const rule of rules) {
      if (rule.family !== 'numeric_membership') continue;
      const conclusion = predicate(rule.rhs);
      const premise = predicate(rule.lhs);
      if (rule.parameters.length || rule.connection !== 'implication' ||
          !predicates.has(conclusion[0]) && !['ge','gt','neq'].includes(conclusion[0])) {
        throw Error('Неподдерживаемый переход ОДЗ ' + rule.id);
      }
      const variables = node => typeof node === 'string' && node.startsWith('$') ? [node]
        : Array.isArray(node) ? node.flatMap(variables) : [];
      const bound = new Set(variables(conclusion));
      if ([premise,...rule.guards].flatMap(variables).some(name => !bound.has(name))) {
        throw Error('Не связана переменная заключением перехода ' + rule.id);
      }
      (byConclusion[conclusion[0]] ??= []).push({
        id:rule.id, conclusion, premises:[premise,...rule.guards]
      });
    }
    return byConclusion;
  }

  function assertions(tree, toAST, conditions) {
    const rows = [];
    function visit(node, negated = false) {
      if (!node) return;
      if (node.kind === 'expression' || node.kind === 'group' ||
          node.kind === 'collection' && node.grouped) {
        visit(node.children[0], negated);
      } else if (node.kind === 'collection' && node.operator === '∧' && !negated) {
        node.children.forEach(child => visit(child));
      } else if (node.kind === 'collection' && node.operator === '¬') {
        visit(node.children[0], !negated);
      } else if (node.kind === 'relation' && node.operator === '∈') {
        const [members, set] = node.children;
        if (set?.mode !== 'named' || !Object.hasOwn(membership,set.value)) return;
        // Negating joint membership does not negate each member individually.
        if (negated && members.children.length !== 1) return;
        for (const member of members.children) {
          const assertion = [membership[set.value],toAST(member)];
          const fact = negated ? ['not',assertion] : assertion;
          rows.push(...conditions(fact,member,node.id));
        }
      }
    }
    visit(tree);
    return rows;
  }

  function fromFacts(goal, facts, toPredicate) {
    const target = JSON.stringify(goal);
    for (const row of facts) {
      const fact = toPredicate(row);
      if (!fact) continue;
      if (JSON.stringify(fact) === target) return {result:true, source:row.source, fact};
      if (fact[0] === 'not' && JSON.stringify(fact[1]) === target) return {result:false, source:row.source, fact};
    }
    return null;
  }

  function infer(goal, rules, match, bind, prove) {
    const op = goal[0];
    const aliases = {positive:'gt',nonzero:'neq',nonnegative:'ge'};
    const target = Object.hasOwn(aliases,op) ? [aliases[op],goal[1],zero] : goal;
    for (const rule of rules?.[target[0]] || []) {
      for (const binding of match(rule.conclusion,target)) {
        const premises = rule.premises.map(premise => bind(premise,binding));
        if (premises.every(premise => prove(premise) === true)) {
          return {result:true, rule:rule.id, premises};
        }
      }
    }
    return null;
  }

  function containsMembership(predicate) {
    return predicates.has(predicate[0]) ||
      ['and','or','not'].includes(predicate[0]) && predicate.slice(1).some(containsMembership);
  }

  return Object.freeze({membership,predicates,compile,assertions,fromFacts,infer,containsMembership});
})();
