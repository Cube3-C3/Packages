'use strict';

const createMatchinEquivalence = ({registry:measurementRegistry, defaultCatalogue, dimensions, domain, algebra, physicalChecks, statementProof, mathRuntime}) => {
const {chooseTarget,recordKey,hasRecord,unwrap,treeMatch}=algebra;
const {deriveRestrictions,solutionRangeMatch,denominatorRestrictions,constructionRestrictions,accumulateDomains,physicalRestrictions}=domain;
const {physicalTreeMatch,coefficients:coefficientProjection,numericIntegrity:numericCheck}=physicalChecks;
const {create:statementProofEngine,compareDirections:compareStatementDirections,unavailable:unavailableStatementProof,logic}=statementProof;

function evaluateStatements(reference,candidate,target,options,choices){
  const H=dimensions,C=domain,registry=options.registry,session=options.physicsSession;
  const previous=options.previousTree||reference,referenceRows=options.previousPhysics?.rows||options.initialPhysics.rows;
  const left=H.project(previous,referenceRows).tree,right=H.project(candidate,choices.rows).tree;
  const selected=row=>row.selection&&!row.ordinary;
  // An open equation with Euler's number is already compared exactly as
  // exp(1) by the statement engine. Keep the independent truth check for
  // closed assertions and the dimensional check for every other role.
  const requiresPhysical=rows=>rows.some(selected)&&(
    rows.some(row=>selected(row)&&row.selection.role!=='eulers_number')||
    !rows.some(row=>row.kind==='variable'&&!selected(row)));
  const physical=requiresPhysical(referenceRows)||requiresPhysical(choices.rows);
  const experiment=options.solutionSets===true&&['relation','collection'].includes(unwrap(reference)?.kind)&&
    !physical&&!options.initialPhysics.rows.some(selected);
  const preserved=experiment&&options.realignedSource?null:options.preservedSemanticDomain;
  const history=preserved||options.initialSemanticDomain||options.initialDomain;
  // Historical assertion membership is truth evidence for its own statement.
  // Only intrinsic ODZ and registered declarations are common to both arrows.
  const historyConditions=(history?.conditions||[]).filter(row=>!['set-membership','logical-fact'].includes(row.source));
  const declarations=C.declarations(left,referenceRows,registry,options);
  const inherited=C.merge(options.inheritedRestrictions,{conditions:historyConditions.map(row=>({
    ...row,expression:H.project(row.expression,referenceRows).tree,bound:H.project(row.bound,referenceRows).tree
  }))},declarations);
  const mathOptions={...options,registry,inheritedRestrictions:inherited,comparisonRows:referenceRows,
    resolvedCandidateRows:choices.rows,autoODZ:false,solutionSets:experiment};
  if(experiment)mathOptions.solutionSetSource=previous===reference?left:H.project(reference,options.initialPhysics.rows).tree;
  let engine,proof;
  try{
    engine=statementProofEngine(left,right,{...mathOptions,familySource:reference,physical});
    proof=compareStatementDirections(engine,mathOptions);
  }catch(error){
    proof=unavailableStatementProof(error);
  }
  const refuted=[proof.forward,proof.backward].some(direction=>direction.status==='refuted');
  const status=proof.equivalent?'match':refuted?'different':'unknown';
  const trees={id:'trees',implemented:true,ok:proof.equivalent,status,mode:proof.method||'bidirectional-logic',
    reason:proof.method==='interval-normalization'?(proof.equivalent?'Доказано взаимное включение интервалов':'Множества решений различаются по интервалам или границам'):
      proof.equivalent?(proof.method==='solution-set-normalization'?'Доказано совпадение точных множеств решений':'Доказаны оба направления следования'):
      refuted?'Найден точный контрпример для одного из направлений':'Доказательство обоих направлений не завершено',
    proof};
  const correctDimensions=!!engine?.dimensionStatus.ok;
  const dimensionMismatch=engine?.dimensionStatus.reason==='incompatible-dimensions';
  const dimension={id:'dimensionalClasses',implemented:!!engine,ok:proof.equivalent&&correctDimensions,
    status:proof.equivalent&&correctDimensions?'match':dimensionMismatch?'different':'unknown',
    reason:correctDimensions?'Размерности проверены в контекстах доказанных переходов':'Не согласован исходный размерностный контекст',
    proof:{mode:'branch-dimensions',constraints:engine?.dimensionAnchor.constraints||[]}};
  const ranges={id:'solutionRanges',implemented:!!engine,ok:proof.equivalent,
    status:proof.equivalent?'match':'unknown',
    reason:proof.equivalent?'Обе области решений совпадают в исходной ОДЗ':'Включение множеств решений не подтверждено в обоих направлениях',
    preparedReference:proof.scope?.domain, preparedCandidate:proof.scope?.domain};
  if(proof.equivalent&&!C.absoluteRange(right,{...mathOptions,domain:inherited})){
    Object.assign(ranges,{ok:false,status:'different',reason:'Каждое значение модуля должно быть неотрицательным (ABS001)'});
  }
  const numeric=proof.equivalent&&physical?numericCheck.compare(H.project(reference,options.initialPhysics.rows).tree,right,{
    ...mathOptions,registeredConditions:engine.ambient,referenceRows:options.initialPhysics.rows,candidateRows:choices.rows
  }):{id:'numericIntegrity',implemented:true,ok:proof.equivalent,status:proof.equivalent?'match':'unknown',
    reason:proof.equivalent?'Значения и условия подтверждены в обоих направлениях':'Двустороннее числовое подтверждение отсутствует'};
  // Reflexivity certifies equivalence, never the truth of an assertion.
  // A contradiction can still be the equivalent result of solving an open equation.
  if(engine&&proof.equivalent&&numeric.ok){
    const admission=options.admission??(!options.previousTree&&recordKey(reference)===recordKey(candidate));
    const truth=engine.closedTruth(admission);
    numeric.truth=truth;
    if(admission&&['false','unknown'].includes(truth.status)){
      numeric.ok=false;
      numeric.status=truth.status==='false'?'different':'unknown';
      numeric.reason=truth.status==='false'?'Числовое утверждение ложно':'Истинность числового утверждения не подтверждена';
    }
  }
  const factors=[trees,ranges,dimension,numeric],accepted=factors.every(factor=>factor.ok),conditional=!!numeric.conditional;
  const result={accepted,fullyVerified:accepted&&!conditional,conditional,method:proof.method||'bidirectional-logic',target,factors,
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

// A system operation must be defined throughout the preserved source domain.
// Multiplication and division also require a nonzero operand (reversibility).
// Inspect a synthetic reciprocal only for its ODZ; never edit the user's tree.
function checkOperationOperand(operand,operator,options={}){
  const reject=reason=>({ok:false,reason});
  if(!operand||!['+','-','*','/'].includes(operator))return reject('Некорректный операнд');
  const registry=options.registry||measurementRegistry;
  const settings={...options,registry};
  const nonzero=operator==='*'||operator==='/';
  try{
    const one=mathRuntime.fromAST(['int','1']);
    const source=options.domain||deriveRestrictions(options.reference||one,registry,settings);
    if(source.pending||source.impossible||source.unsupported.length)return reject('Исходная ОДЗ не подтверждена');
    const probe=nonzero?{kind:'binod',operator:'/',children:[one,operand]}:operand;
    const required=deriveRestrictions(probe,registry,{...settings,domain:source});
    if(required.pending||required.impossible||required.unsupported.length)
      return reject(nonzero?'Операнд не определён или равен нулю':'Операнд не определён');
    const inclusion=solutionRangeMatch(one,one,null,{...settings,initialDomain:source,candidateDomain:required});
    if(!inclusion.ok)return reject(nonzero?'Операнд должен быть определён и ненулевым на исходной ОДЗ':'Операнд не определён на всей исходной ОДЗ');
    // Keep an exact check as well: algebra must evaluate the original nested
    // operands before cancellation can erase a zero divisor.
    const value=algebra.normalizeScalar(operand,settings);
    if(nonzero&&value&&value.n===0n)return reject('Нельзя умножать или делить обе части на ноль');
    return {ok:true};
  }catch(error){return reject(error.message||'Не удалось проверить операнд');}
}

const criteria={
  trees:treeMatch,
  solutionRanges:solutionRangeMatch,
  dimensionalClasses:(reference,candidate,target,options={})=>dimensions.compare(reference,candidate,options).criterion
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
  const H=dimensions,C=domain,registry=options.registry||measurementRegistry,session=options.physicsSession;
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
  const inherited=options.preservedSemanticDomain||options.initialSemanticDomain||(physics.changed?deriveRestrictions(pair.left,registry):options.initialDomain)||deriveRestrictions(pair.left,registry);
  const domainRows=[...(physics.scope?.rows||[]),...(previousRows||[])],projectedDomain={...inherited,conditions:inherited.conditions.map(c=>({...c,expression:H.project(c.expression,domainRows).tree,bound:H.project(c.bound,domainRows).tree}))};
  // New physical symbols carry their declared ranges from their first recognition.
  // Reassigning an existing symbol cannot silently shrink the historical domain.
  const knownSymbols=new Set([...(physics.scope?.rows||[]),...(previousRows||[])].map(r=>r.symbol));
  const newRows=physics.occurrences.filter(r=>!knownSymbols.has(r.symbol));
  const newDeclarations=C.declarations(pair.right,newRows,registry,options);
  const original=physicalRestrictions(pair.left,registry,{...options,quantityRows:pair.comparisonRows,
    inheritedRestrictions:C.merge(projectedDomain,newDeclarations)});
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
  const coefficients=usesMembership?{status:'not-run'}:coefficientProjection.compare(pair.left,pair.right,{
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
      const coefficientSlice=coefficientProjection.exactSlice(pair.left,pair.right,{
        ...pair.options,comparisonRows:pair.comparisonRows,resolvedCandidateRows:physics.occurrences});
      pipeline.push('canonical-coefficient-slice');
      // A dimension-only mask is a candidate correspondence, not an equality
      // proof. In particular, E -> k*T cannot be accepted as E = k*T.
      // A physical law must certify the complete change, including its
      // coefficient. The current index is only a reverse lookup and supplies
      // no rewrite certificate. The user's existing manual-tree confirmation
      // remains available, subject to the original dimension and ODZ checks.
      const reason='Размерности совпадают, но замена физических основ не подтверждена зарегистрированным законом с точным коэффициентом.';
      const index=session?.catalogue?.coefficientIndex||defaultCatalogue()?.coefficientIndex;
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
  const numericIntegrity=numericCheck.compare(originalReference,pair.right,{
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

return {evaluate,logic,checkOperationOperand,canConfirmTrees,chooseTarget,criteria,recordKey,hasRecord,deriveRestrictions,mathRuntime,
  denominatorRestrictions,constructionRestrictions,accumulateDomains,physicalRestrictions};
};
