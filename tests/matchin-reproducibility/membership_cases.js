(() => {
  const {mathRuntime:runtime,deriveRestrictions,criteria} = Matchin.equivalence;
  const registry = Matchin.registry;
  const cases = [];
  function read(text) {
    const editor = new Mathin.Editor({registry:Mathin.registry,cache:false});
    try {
      const result = editor.dispatch({type:'INSERT',text,origin:'PASTE'});
      if (!result.complete || result.rejection || result.drafts.length || result.rollback) {
        throw Error('Block reader rejected ' + text + ': ' + JSON.stringify(result.rejection));
      }
      return result.expressionTree;
    } finally {
      editor.dispose();
    }
  }
  const derive = (text, inheritedRestrictions) =>
    deriveRestrictions(read(text),registry,{inheritedRestrictions});
  const ast = text => runtime.toAST(read(text));
  const assertion = text => {
    const tree = read(text);
    return tree.kind === 'expression' ? tree.children[0] : tree;
  };
  const collection = (operator,...children) => ({kind:'collection',operator,children});
  function run(id, test) {
    try {
      cases.push({id,status:'PASS',evidence:test()});
    } catch (error) {
      cases.push({id,status:'FAIL',error:error.message});
    }
  }
  function expect(condition, message) {
    if (!condition) throw Error(message);
  }
  function prove(predicate, text, given, result, rule) {
    const domain = derive(given);
    const proof = runtime.explain([predicate,ast(text)],{registry,domain});
    expect(proof.result === result, JSON.stringify(proof));
    if (rule) expect(proof.trace.some(step => step.rule === rule), 'Missing ' + rule);
    return {given,domain,proof};
  }
  run('SET-NAT-TO-REAL', () => prove('real','n','n∈ℕ','established','NUM003'));
  run('SET-INTEGER-SUM', () => prove('integer','m+n','m∈ℤ∧n∈ℕ','established','NUM020'));
  run('SET-INTEGER-DIFFERENCE', () => prove('integer','m−n','m∈ℤ∧n∈ℤ','established','NUM021'));
  run('SET-INTEGER-PRODUCT', () => prove('integer','m*n','m∈ℤ∧n∈ℤ','established','NUM022'));
  run('SET-INTEGER-NEGATION', () => prove('integer','−n','n∈ℤ','established','NUM024'));
  run('SET-INTEGER-ABS', () => prove('integer','|n|','n∈ℤ','established','NUM025'));
  run('SET-NAT-FROM-BOUND', () => prove('positive_integer','n','n∈ℕ','established'));
  run('SET-RATIONAL-DIVISION', () => prove('rational','m/n','m∈ℚ∧n∈ℕ','established','NUM033'));
  run('SET-RATIONAL-DIVISION-GUARD', () => prove('rational','m/n','m∈ℚ∧n∈ℚ','unconfirmed'));
  run('SET-RATIONAL-NEGATIVE-POWER', () => prove('rational','m^−n','m∈ℕ∧n∈ℤ','established','NUM053'));
  run('SET-ZERO-POWER', () => prove('positive_integer','m^0','m∈ℕ','established','NUM057'));
  run('SET-RATIONAL-DOES-NOT-IMPLY-INTEGER', () => prove('integer','n','n∈ℚ','unconfirmed'));
  run('SET-DISJUNCTION-DOES-NOT-ESTABLISH-BRANCH', () => prove('integer','n','n∈ℤ∨m∈ℕ','unconfirmed'));
  run('SET-NEGATIVE-SEMANTIC-ASSERTION', () => {
    const domain = deriveRestrictions(collection('¬',assertion('n∈ℤ')),registry);
    const proof = runtime.explain(['integer',ast('n')],{registry,domain});
    expect(proof.result === 'refuted',JSON.stringify(proof));
    return {domain,proof};
  });
  run('SET-EXACT-NON-INTEGER', () => prove('integer','1/2','n∈ℚ','refuted'));
  run('SET-UNDEFINED-IS-UNKNOWN', () => prove('rational','1/0','n∈ℚ','unconfirmed'));
  run('SET-CONTRADICTORY-MEMBERSHIP', () => {
    const domain = deriveRestrictions(collection('∧',assertion('n∈ℕ'),collection('¬',assertion('n∈ℤ'))),registry);
    expect(domain.impossible,'Integer contradiction was not detected');
    return domain;
  });
  run('POWER-NEGATIVE-BASE', () => {
    const domain = derive('(−2)^n',derive('n∈ℤ'));
    expect(domain.complete&&!domain.impossible,'Negative base was excluded');
    expect(!domain.conditions.some(row=>row.source.startsWith('math_data:')),'Redundant power condition');
    return domain;
  });
  run('POWER-ZERO-POSITIVE', () => {
    const domain = derive('0^n',derive('n∈ℕ'));
    expect(domain.complete&&!domain.impossible,'Positive integer exponent was excluded');
    return domain;
  });
  run('POWER-ZERO-NEGATIVE', () => {
    const domain = derive('0^−n',derive('n∈ℕ'));
    expect(domain.impossible,'Zero with negative integer exponent was accepted');
    return domain;
  });
  run('POWER-ZERO-ZERO', () => {
    const domain = derive('0^0',derive('n∈ℤ'));
    expect(domain.impossible,'0^0 was accepted');
    return domain;
  });
  run('POWER-SYMBOLIC-INTEGER-PRESERVES-BRANCHES', () => {
    const known = derive('n∈ℤ');
    const domain = derive('x^n',known);
    const condition = domain.conditions.find(row=>row.source === 'math_data:symbolic-integer-power');
    expect(condition?.registryConstraint?.predicate[0] === 'or','Expected both branches in one obligation');
    expect(domain.components.find(item=>item.symbol === 'x')?.domain === 'ℝ','Base was narrowed');
    const inclusion = criteria.solutionRanges(read('n∈ℤ'),read('x^n'),null,{
      registry,initialDomain:known,candidateDomain:domain,autoODZ:false
    });
    expect(!inclusion.ok,'Candidate may narrow the source domain');
    return {domain,inclusion};
  });
  run('POWER-UNKNOWN-EXPONENT-DOES-NOT-FORCE-POSITIVE-BASE', () => {
    const domain = derive('x^n');
    expect(domain.conditions.some(row=>row.source === 'math_data:symbolic-real-power' && row.relation === 'predicate'),
      'Unresolved definition must remain an obligation');
    expect(domain.components.find(item=>item.symbol === 'x')?.domain === 'ℝ','Base was narrowed');
    return domain;
  });
  run('POWER-ALTERNATIVE-KEEPS-LOCAL-REQUIREMENTS', () => {
    const domain = derive('n∈ℤ∨1/n=0');
    expect(!domain.conditions.some(row=>row.source === 'denominator'),'Branch ODZ leaked into the global domain');
    expect(!domain.complete,'Undischarged branch was reported as verified');
    return domain;
  });
  run('ODZ-HISTORY-REJECTS-NEW-MEMBERSHIP', () => {
    const initialDomain = derive('n∈ℚ');
    const candidateDomain = derive('n∈ℤ');
    const inclusion = criteria.solutionRanges(read('n∈ℚ'),read('n∈ℤ'),null,{
      registry,initialDomain,candidateDomain,autoODZ:false
    });
    expect(!inclusion.ok,'Candidate set narrowed the source domain');
    return inclusion;
  });
  run('ODZ-AUTO-DOES-NOT-USE-CANDIDATE-MEMBERSHIP', () => {
    const result = Matchin.equivalence.accumulateDomains(read('n∈ℚ'),read('n∈ℤ'),{registry,autoODZ:true});
    expect(!result.ranges.ok && !result.history.candidateAssumptionsCommitted,'Auto ODZ assumed a candidate membership');
    return result;
  });
  const catalogue=Matchin.physics.store.catalogue.math;
  return {source:catalogue.source,logic_version:catalogue.inference.schema_version,cases};
})()
