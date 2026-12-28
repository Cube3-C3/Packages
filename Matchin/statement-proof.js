'use strict';

const createMatchinStatementProof = ({registry:measurementRegistry, variableSymbol, catalogue, domain, dimensions:dimensionExecutor, treeMatch, algebra, syntax:scalarSyntax, mathRuntime, solutionSets}) => {
const {deriveRestrictions,solutionRangeMatch}=domain;

/* Bridge from compiled logical predicates to the existing algebra, domain
   projection and dimensional solver. Contexts are rebuilt from proven facts
   on each branch. The candidate's own assumptions never seed another branch. */
function statementProofEngine(reference,candidate,options={}){
  const logic=MatchinLogicInference,rt=mathRuntime,syntax=rt.logic,H=dimensionExecutor,C=domain;
  const registry=options.registry||measurementRegistry;
  const cat=catalogue(options);
  const settings={...options,registry,mathCatalogue:cat,autoODZ:false,preservePhysicalNotation:false};
  const empty=C.merge();
  const zero=['int','0'],one=rt.fromAST(['int','1']);
  const predicates=MatchinNumericInference.membership;
  const sets=Object.fromEntries(Object.entries(predicates).map(([set,p])=>[p,set]));
  const glyphs={eq:'=',neq:'≠',lt:'<',le:'≤',gt:'>',ge:'≥'};
  const complements={eq:'neq',neq:'eq',ge:'lt',gt:'le',lt:'ge',le:'gt'};
  const key=JSON.stringify;
  const aggregate=nodes=>nodes.length===0?one:nodes.length===1?nodes[0]:{kind:'collection',operator:'∧',children:nodes};
  const mainPredicates=['and','or','not'];

  function tree(predicate){
    const [op,...operands]=predicate;
    if(Object.hasOwn(glyphs,op))return rt.fromAST(predicate);
    if(Object.hasOwn(sets,op))return rt.fromAST(['membership','named',sets[op],null,null,1,...operands]);
    if(mainPredicates.includes(op)){
      return {kind:'collection',operator:{and:'∧',or:'∨',not:'¬'}[op],children:operands.map(tree)};
    }
    const sign={positive:'gt',nonnegative:'ge',negative:'lt',nonzero:'neq'}[op];
    return sign ? rt.fromAST([sign,operands[0],zero]) : rt.fromAST(operands[0]);
  }

  const terms=predicate=>mainPredicates.includes(predicate[0])?predicate.slice(1).flatMap(terms):predicate.slice(1);
  const rows=predicate=>{
    if(predicate[0]==='not'&&Object.hasOwn(complements,predicate[1][0])){
      const [op,...operands]=predicate[1];
      return rows([complements[op],...operands]);
    }
    return syntax.primitiveConditions(predicate,'logical-fact',null)||[{
      expression:rt.fromAST(terms(predicate)[0]),bound:rt.fromAST(zero),relation:'predicate',
      source:'logical-fact',registryConstraint:{predicate}
    }];
  };
  const workingDomain=(...inputs)=>deriveRestrictions(one,registry,{
    ...settings,skipMathData:true,inheritedRestrictions:C.merge(...inputs)
  });
  const required=(atoms,domain)=>deriveRestrictions(aggregate(atoms.flatMap(terms).map(rt.fromAST)),registry,
    {...settings,domain,inheritedRestrictions:undefined});
  const includes=(domain,obligation)=>solutionRangeMatch(one,one,null,{
    ...settings,initialDomain:domain,candidateDomain:obligation
  });

  const symbols=new Map();
  function remember(tree){
    if(tree?.kind==='variable'&&tree.physical_record)symbols.set(variableSymbol(tree),tree.physical_record);
    for(const child of tree?.children||[])remember(child);
  }
  remember(reference);
  remember(candidate);
  const dimensions=H.statementDimensions(symbols,settings);
  const prepared=statement=>logic.formula(syntax.predicate(rt.toAST(statement)));
  const input=prepared(reference),output=prepared(candidate);
  // Treat the two original sides as indivisible values. A common nonzero
  // rational scale of their difference is reversible, even for vector
  // equalities. Never distribute inside a product or cancel a symbolic factor.
  function commonScale(from,to){
    if(from[0]==='and'&&to[0]==='and'&&from.length===to.length)
      return from.slice(1).every((part,i)=>commonScale(part,to[i+1]));
    if(!Object.hasOwn(glyphs,from[0])||!Object.hasOwn(glyphs,to[0]))return false;
    const {ZERO,ONE,qa,qm,qn,qi}=matchinRationals;
    const a=key(from[1]),b=key(from[2]);
    if(a===b)return false;
    const scale=(pair,k)=>pair&&pair.map(v=>qm(v,k));
    const sum=(x,y)=>x&&y&&x.map((v,i)=>qa(v,y[i]));
    const number=node=>['int','rat'].includes(node[0])?scalarSyntax.numeric(node):null;
    function linear(node){
      const id=key(node);
      if(node[0]==='int'&&node[1]==='0')return [ZERO,ZERO];
      if(id===a)return [ONE,ZERO];
      if(id===b)return [ZERO,ONE];
      const [op,l,r]=node;
      if(op==='neg')return scale(linear(l),qn(ONE));
      if(op==='add')return sum(linear(l),linear(r));
      if(op==='sub')return sum(linear(l),scale(linear(r),qn(ONE)));
      if(op==='mul'&&number(l))return scale(linear(r),number(l));
      if(op==='mul'&&number(r))return scale(linear(l),number(r));
      if(op==='div'&&number(r)?.n)return scale(linear(l),qi(number(r)));
      return null;
    }
    const diff=sum(linear(to[1]),scale(linear(to[2]),qn(ONE)));
    if(!diff)return false;
    const k=a===key(zero)?qn(diff[1]):diff[0];
    if(!k.n||a!==key(zero)&&b!==key(zero)&&qa(...diff).n)return false;
    const flip={eq:'eq',neq:'neq',lt:'gt',gt:'lt',ge:'le',le:'ge'};
    return to[0]===(k.n<0n?flip[from[0]]:from[0]);
  }
  const scaled=options.scope!=='independent'&&!options.directRule&&
    key(input)!==key(output)&&commonScale(input,output);
  if(scaled)settings.preservePhysicalNotation=true;
  const original=options.solutionSets===true&&options.solutionSetSource&&options.solutionSetSource!==reference
    ?prepared(options.solutionSetSource):input;
  const explicit=(options.assumptions||[]).flatMap(value=>logic.mandatory(logic.formula(
    Array.isArray(value)?value:prepared(value))));
  const initialAtoms=options.scope==='independent'?[]:logic.mandatory(original);
  const declaredDimensions=(options.dimensionless||[]).map(atom=>['real',atom]);
  const fixedTrees=[...declaredDimensions,...explicit,...initialAtoms].map(tree);
  const inherited=options.inheritedRestrictions||empty;
  const initialFacts=workingDomain(inherited,{conditions:explicit.flatMap(rows)});
  const sourceRequirements=required(initialAtoms,initialFacts);
  const ambient=workingDomain(initialFacts,sourceRequirements);
  const limits={...(cat?.limits||{max_states:512,max_transitions:2048,max_depth:40}),...options.logicLimits};
  function branchDimensions(proposition,inherited=[]){
    const models=[];
    for(const branch of logic.alternatives(proposition)){
      if(models.length>=limits.max_states)return {ok:false,reason:'dimension-budget',models};
      const model=dimensions.establish([...fixedTrees,...branch.map(tree)],inherited);
      if(!model.ok)return {ok:false,reason:'incompatible-dimensions',issues:model.issues,models};
      models.push(model);
    }
    return {ok:true,models};
  }
  const sourceDimensions=branchDimensions(original);
  const sharedDimensions=sourceDimensions.ok&&options.scope!=='independent'?dimensions.common(sourceDimensions.models):[];
  const dimensionAnchor=dimensions.establish(fixedTrees,sharedDimensions);
  const previousDimensions=sourceDimensions.ok&&original!==input?branchDimensions(input,sharedDimensions):sourceDimensions;
  const targetDimensions=previousDimensions.ok?branchDimensions(output,sharedDimensions):previousDimensions;
  const dimensionStatus=targetDimensions.ok?{ok:true}:{
    ok:false,reason:targetDimensions.reason,issues:targetDimensions.issues
  };
  const compactDomain=domain=>({
    pending:domain.pending,impossible:domain.impossible,unsupported:domain.unsupported,
    conditions:domain.conditions.map(row=>({source:row.source,relation:row.relation,predicate:syntax.conditionPredicate(row),canonical:row.canonical})),
    components:domain.components.map(row=>({id:row.id,integer:!!row.integer,intervals:row.intervals}))
  });

  function makeContext(facts){
    const local=dimensions.establish([...fixedTrees,...facts.map(tree)],sharedDimensions);
    if(!local.ok)return {status:'invalid',certificate:{dimensions:local.issues,contradiction:local.contradiction}};
    const withFacts=workingDomain(ambient,{conditions:facts.flatMap(rows)});
    // The guard interpreter deliberately refuses all facts in an empty domain.
    // Still derive term obligations against the nonempty common context.
    const requirements=required(facts,withFacts.impossible?ambient:withFacts);
    const domain=workingDomain(withFacts,requirements);
    if(domain.pending||domain.unsupported.length)return {status:'invalid',certificate:{domain:compactDomain(domain)}};
    if(domain.impossible)return {status:'empty',certificate:{domain:compactDomain(domain)}};
    return {status:'ready',facts,domain,dimensions:local,cache:new Map(),defined:new Map()};
  }

  function defined(atoms,known){
    const id=key(atoms);
    if(!known.defined.has(id)){
      const requirement=required(atoms,known.domain);
      known.defined.set(id,includes(known.domain,requirement));
    }
    return known.defined.get(id);
  }

  function total(claim,known){
    if(mainPredicates.includes(claim[0]))return claim.slice(1).every(part=>total(part,known));
    return dimensions.accepts(known.dimensions,[tree(claim)])&&defined([claim],known).ok;
  }

  function admit(claim,known,meter){
    for(const branch of logic.alternatives(claim,()=>meter.transition())){
      if(!dimensions.accepts(known.dimensions,branch.map(tree)))return false;
      let local=known;
      const pending=[...branch];
      while(pending.length){
        // Only already-defined tests may act as local guards for later terms.
        const index=pending.findIndex(atom=>defined([atom],local).ok);
        if(index<0)return false;
        const [guard]=pending.splice(index,1);
        if(pending.length){
          const domain=workingDomain(local.domain,{conditions:rows(guard)});
          if(domain.impossible)break;
          if(domain.pending||domain.unsupported.length)return false;
          local={...local,domain,defined:new Map()};
        }
      }
    }
    return true;
  }

  function proveAtom(goal,known){
    if(known.status!=='ready')return {ok:false,status:'unconfirmed'};
    const id=key(goal);
    if(known.cache.has(id))return known.cache.get(id);
    let result;
    if(goal[0]==='and'||goal[0]==='or'){
      const clauses=goal.slice(1).map(clause=>proveAtom(clause,known));
      const ok=goal[0]==='and'?clauses.every(clause=>clause.ok):clauses.some(clause=>clause.ok);
      result={ok,status:ok?'established':'unconfirmed',clauses};
    }else if(!dimensions.accepts(known.dimensions,[tree(goal)])||!defined([goal],known).ok){
      result={ok:false,status:'unconfirmed',reason:'definedness-or-dimensions'};
    }else{
      const proof=rt.explain(goal,{...settings,domain:known.domain});
      result={ok:proof.result==='established',status:proof.result,trace:proof.trace};
    }
    known.cache.set(id,result);
    return result;
  }

  function canonical(claim,known){
    if(!admit(claim,known,{transition(){}}))return null;
    const size=node=>Array.isArray(node)?1+node.slice(1).reduce((sum,child)=>sum+size(child),0):0;
    const order=(a,b)=>size(a)-size(b)||(key(a)<key(b)?-1:key(a)>key(b)?1:0);
    const claimKey=key(claim),equalities=new Map();
    const substitutions=known.facts.filter(fact=>fact[0]==='eq'&&key(fact)!==claimKey)
      .map(fact=>{
        const [,a,b]=fact;
        const [before,after]=order(a,b)<=0?[b,a]:[a,b];
        return {before,after,fact};
      });
    function simplify(node){
      if(!Array.isArray(node))return node;
      const direct=substitutions.find(({before,after})=>key(before)!==key(after)&&key(before)===key(node));
      if(direct){
        equalities.set(key(direct.fact),direct.fact);
        return direct.after;
      }
      const compact=node.map((child,index)=>index?simplify(child):child);
      return syntax.canonical(compact,settings);
    }
    const fold=node=>mainPredicates.includes(node[0])?[node[0],...node.slice(1).map(fold)]:
      [node[0],...node.slice(1).map(simplify)];
    const normalized=logic.formula(fold(claim));
    return logic.identity(normalized)!==logic.identity(claim)&&admit(normalized,known,{transition(){}})?
      {claim:normalized,equalities:[...equalities.values()]}:null;
  }

  function* algebraicVariants(fact,known,meter){
    if(!Object.hasOwn(glyphs,fact[0])&&!Object.hasOwn(sets,fact[0]))return;
    if(!defined([fact],known).ok)return;
    const replace=(node,path,value)=>path.length?node.map((child,index)=>
      index===path[0]?replace(child,path.slice(1),value):child):value;
    for(let i=1;i<fact.length;i++){
      for(const row of syntax.scalarRewrites(fact[i],{...settings,domain:known.domain},
          ()=>meter.transition(),reason=>meter.cuts.add(reason))){
        const claim=replace(fact,[i,...row.path],row.replacement);
        if(key(claim)!==key(fact)&&admit(claim,known,meter)){
          yield {claim,rule:row.rule,path:[i,...row.path],guards:row.guards};
        }
      }
    }
  }

  function algebraicMatch(fact,goal,known,meter){
    if(fact[0]!==goal[0]||!defined([fact,goal],known).ok||!dimensions.accepts(known.dimensions,[tree(goal)]))return null;
    if(Object.hasOwn(glyphs,goal[0])){
      const proof=treeMatch(tree(fact),tree(goal),null,settings);
      if(proof.ok)return proof;
    }
    if(!Object.hasOwn(glyphs,goal[0])&&!Object.hasOwn(sets,goal[0]))return null;
    // The existing scalar registry only authenticates equality of values.
    // Apply it to detached scalar operands on the very same branch domain.
    const pairs=fact.slice(1).map((value,index)=>[value,goal[index+1]]);
    const steps=[];
    for(const [a,b] of pairs){
      if(key(a)===key(b))continue;
      if(syntax.scalarSafe(a,settings)===false||syntax.scalarSafe(b,settings)===false)return null;
      const remaining=limits.max_transitions-meter.metrics.transitions;
      if(remaining<8){
        meter.cuts.add('scalar-transitions');
        return null;
      }
      const budget=Math.min(remaining,48);
      const automatic=cat.automatic.filter(rule=>rule.kind!=='statement'&&
        (rule.lhs[0]===a[0]||rule.lhs[0]===b[0]));
      if(!automatic.length)return null;
      const localCatalogue={...cat,automatic,manual:[],limits:{max_states:Math.min(24,limits.max_states),
        max_transitions:budget,max_depth:Math.min(4,limits.max_depth)}};
      const verified=rt.compare(rt.fromAST(a),rt.fromAST(b),null,{
        ...settings,initialDomain:known.domain,mathCatalogue:localCatalogue
      });
      meter.transition(Math.max(1,Math.min(budget,verified.proof?.transitions||0)));
      meter.state(verified.proof?.states||0);
      if(verified.proof?.limited&&!verified.ok)meter.cuts.add('scalar-subsearch');
      if(!verified.ok)return null;
      steps.push({left:a,right:b,proof:verified.proof});
    }
    return {ok:true,mode:'registered-scalar-normalization',steps};
  }

  // The model search and admission use the same three-valued connectives.
  function exact(predicate,fallback=null){
    const [op,a]=predicate;
    if(op==='and'||op==='or'){
      const states=predicate.slice(1).map(part=>exact(part,fallback));
      if(op==='and')return states.includes(false)?false:states.every(x=>x===true)?true:null;
      return states.includes(true)?true:states.every(x=>x===false)?false:null;
    }
    if(op==='not'){const result=exact(a,fallback);return result===null?null:!result;}
    return syntax.exact(predicate)??fallback?.(predicate)??null;
  }

  function closedTruth(claim){
    const open=n=>Array.isArray(n)&&(n[0]==='atom'||n.slice(1).some(open));
    if(open(claim))return {status:'open'};
    // No premises from the assertion itself. An unproved atom stays unknown.
    const value=exact(claim,atom=>{
      const known=makeContext([]);
      if(proveAtom(atom,known).ok)return true;
      if(atom[0]!=='eq'||known.status!=='ready'||!defined([atom],known).ok)return null;
      const result=rt.compare(rt.fromAST(atom[1]),rt.fromAST(atom[2]),null,{
        ...settings,initialDomain:known.domain,candidateDomain:known.domain
      });
      return result.ok?true:null;
    });
    return {status:value===null?'unknown':value?'true':'false',value};
  }

  // Each logical branch gets its own requirements and conjunction. Only
  // the source domain is shared. Never export the solved ranges to ambient.
  function intervalProof(){
    if(!valid||options.physical||symbols.size||explicit.length)return null;
    const ids=new Set();
    let order=false;
    const supported=n=>{
      if(!Array.isArray(n))return false;
      const op=n[0];
      if(op==='atom'){ids.add(n[1]);return JSON.parse(n[1])[0]==='var';}
      if(op==='int'||op==='rat')return true;
      if(['gt','lt','ge','le','neq'].includes(op))order=true;
      return ['and','or','eq','neq','gt','ge','lt','le','real','add','sub','mul','neg','div','pow'].includes(op)&&n.slice(1).every(supported);
    };
    if(!supported(input)||!supported(output)||!order||ids.size!==1)return null;
    const [id]=ids;
    const project=claim=>{
      const intervals=[];
      let count=0;
      for(const branch of logic.alternatives(claim)){
        if(++count>limits.max_states)return null;
        const constraints=branch.filter(atom=>atom[0]!=='real');
        const result=workingDomain(ambient,required(branch,ambient),{conditions:constraints.flatMap(rows)});
        if(!result.complete||result.components.some(c=>c.id!==id||c.integer)||
           result.conditions.some(c=>!['solved','constant-true','constant-false'].includes(c.disposition)))return null;
        if(!result.impossible)intervals.push(...(result.components[0]?.intervals||[{lo:null,hi:null,lc:false,hc:false}]));
      }
      return C.normalizeIntervals(intervals);
    };
    const left=project(input),right=project(output);
    if(!left||!right)return null;
    // Empty solution sets are represented by zero intervals. The ambient
    // domain itself is still required to be nonempty by valid.
    const form=intervals=>({...C.empty(),components:[{id,intervals}]});
    const a=form(left),b=form(right);
    const forward=includes(a,b),backward=includes(b,a);
    if([forward,backward].some(result=>result.status==='unknown'))return null;
    // An empty intersection or a covering union can hide a changed endpoint.
    // Keep logical equivalence of the whole statement separate from the
    // validity of a row-by-row edit. A final interval has no rows to match.
    const result={variable:id,left,right,forward:forward.ok,backward:backward.ok};
    const ordered=part=>['lt','gt','le','ge','neq'].includes(part[0]);
    if(options.statementMode&&forward.ok&&backward.ok&&['and','or'].includes(input[0])&&
       input[0]===output[0]&&input.length===output.length&&
       input.slice(1).every(ordered)&&output.slice(1).every(ordered)){
      const before=input.slice(1).map(project),after=output.slice(1).map(project);
      // Equal intervals form equivalence classes. Consume each matching row
      // once so reordering is harmless and one row cannot stand in for two.
      const remaining=before.map(intervals=>intervals&&form(intervals));
      const ok=after.every(intervals=>{
        if(!intervals)return false;
        const candidate=form(intervals);
        const index=remaining.findIndex(source=>source&&includes(source,candidate).ok&&includes(candidate,source).ok);
        if(index<0)return false;
        remaining.splice(index,1);
        return true;
      });
      result.rowComparison={ok,before,after};
    }
    return result;
  }

  function counterexample(from,to,meter){
    if(symbols.size||logic.identity(from)===logic.identity(to))return null;
    const atomIds=new Set(),constants=new Map();
    const put=value=>constants.set(key(value),value);
    [0,1,-1,2,-2].forEach(value=>put(['int',String(value)]));
    function collect(node){
      if(!Array.isArray(node))return;
      if(node[0]==='atom')atomIds.add(node[1]);
      if(node[0]==='int'||node[0]==='rat')put(node);
      for(const child of node.slice(1))collect(child);
    }
    [from,to,...ambient.conditions.map(syntax.conditionPredicate).filter(Boolean)].forEach(collect);
    const atoms=[...atomIds];
    if(atoms.some(id=>JSON.parse(id)[0]!=='var')||atoms.length>4)return null;
    const initialValues=[...constants.values()];
    for(const value of initialValues){
      if(value[0]==='int'){
        const n=BigInt(value[1]);
        [n+1n,n-1n,-n].forEach(k=>put(['int',String(k)]));
        put(['rat',String(n*2n+1n),'2']);
        put(['rat',String(n*2n-1n),'2']);
      }
    }
    const values=[...constants.values()];
    const bind=(node,assignment)=>!Array.isArray(node)?node:node[0]==='atom'?
      assignment.get(node[1])||node:[node[0],...node.slice(1).map(child=>bind(child,assignment))];
    const hypotheses=ambient.conditions.map(syntax.conditionPredicate);
    if(hypotheses.some(item=>!item))return null;
    const cap=Math.min(128,Math.floor(limits.max_transitions/8)),visited=new Set();
    function probe(assignment){
      const fingerprint=key(atoms.map(atom=>assignment.get(atom)));
      if(meter.metrics.models>=cap||visited.has(fingerprint))return null;
      visited.add(fingerprint);
      meter.metrics.models++;
      meter.transition();
      if(!hypotheses.every(hypothesis=>exact(bind(hypothesis,assignment))===true))return null;
      const premise=bind(from,assignment),conclusion=bind(to,assignment);
      if(exact(premise)!==true||exact(conclusion)!==false)return null;
      return {assignment:[...assignment].map(([id,value])=>({variable:JSON.parse(id),value})),
        premise,conclusion,premiseValue:true,conclusionValue:false};
    }
    // Test diagonals early. This preserves common equalities such as x=a
    // while still varying any symbol omitted by the candidate.
    for(const value of values){
      if(meter.metrics.models>=cap/2)break;
      const assignment=new Map(atoms.map(atom=>[atom,value]));
      const shared=probe(assignment);
      if(shared)return shared;
      if(atoms.length>1)for(const atom of atoms){
        for(const offset of [zero,['int','1']]){
          assignment.set(atom,offset);
          const varied=probe(assignment);
          if(varied)return varied;
        }
        assignment.set(atom,value);
      }
    }
    function seek(index,assignment){
      if(meter.metrics.models>=cap)return null;
      if(index===atoms.length)return probe(assignment);
      for(const value of values){
        assignment.set(atoms[index],value);
        const witness=seek(index+1,assignment);
        if(witness)return witness;
        if(meter.metrics.models>=cap)break;
      }
      assignment.delete(atoms[index]);
      return null;
    }
    return seek(0,new Map());
  }

  const directions=MatchinLogicInference.orientations(cat?.inference?.rules||[],syntax.predicate);
  const engine=logic.create({
    context:makeContext,proveAtom,canonical,admit,total,algebraicMatch,algebraicVariants,counterexample,
    match(pattern,value,binding,meter){
      const budget={work:0,limited:false};
      const found=syntax.match(pattern,value,binding,budget,settings,false);
      if(budget.limited)meter.cuts.add('logical-matcher');
      return found;
    },
    bind:syntax.bind,
    seed(scope,assumptions,known,step){
      return step('context',{scope,assumptions,status:known.status,
        domain:known.domain?compactDomain(known.domain):known.certificate,
        dimensions:known.dimensions?.constraints||[]});
    }
  },directions,limits);
  const scope={mode:options.scope==='independent'?'independent-assertions':'reference-domain-preserved',
    domain:compactDomain(ambient),dimensions:dimensionAnchor.constraints,dimensionStatus,explicit,
    dimensionless:options.dimensionless||[]};
  const valid=!!cat&&dimensionStatus.ok&&!ambient.pending&&!ambient.impossible&&!ambient.unsupported.length;
  const unavailable=(from,to)=>({status:'unconfirmed',
    reason:dimensionStatus.reason==='dimension-budget'?'budget':dimensionStatus.reason||'source-context',
    ...(dimensionStatus.reason==='dimension-budget'&&{limit:'dimensions'}),input:from,output:to,trace:[],metrics:{}});

  // Instantiate a submitted functional transformation at one endpoint. The
  // remaining steps must be an exact algebraic equivalence on the SAME domain.
  // Never derive sign conditions from the equality we are trying to prove.
  function functionalProof(){
    if(!valid||options.scope==='independent'||options.directRule||options.physical||symbols.size||
       !Object.hasOwn(glyphs,input[0])||!Object.hasOwn(glyphs,output[0])||
       limits.max_states<3||limits.max_depth<2)return null;
    const context={...settings,domain:ambient};
    if(!syntax.scalarSafe(input,context)||!syntax.scalarSafe(output,context))return null;
    const known={domain:ambient,defined:new Map()};
    const budget={work:0,limited:false};
    let transitions=0;
    for(const [end,other,reverse] of [[output,input,false],[input,output,true]]){
      if(end[1][0]!==end[2][0])continue;
      for(const rule of cat.manual){
        if(rule.kind!=='statement'||!/^FBS\d+$/.test(rule.legacy_id??rule.id)||rule.connection!=='equivalence'||
           rule.rhs[0]!==end[0]||rule.rhs[1][0]!==end[1][0]||rule.lhs[0]!==other[0])continue;
        if(++transitions>limits.max_transitions||budget.limited)return null;
        let pattern=rule.rhs;
        const params=new Map();
        // Recover n from the submitted degree, then check both instantiated
        // degrees against the catalogue expression (including parity).
        if(rule.parameters.includes('$n')){
          const degree=scalarSyntax.numeric(end[1][2]);
          if(!degree||degree.d!==1n||degree.n<2n)continue;
          params.set('$n',['int',String(degree.n/2n)]);
          pattern=syntax.bind(pattern,new Map([...params,['$l','$l'],['$r','$r']]));
          let ok=true;
          for(let i=1;i<=2;i++){
            const expected=scalarSyntax.numeric(pattern[i][2]),actual=scalarSyntax.numeric(end[i][2]);
            if(!expected||!actual||!matchinRationals.sameQ(expected,actual)){ok=false;break;}
            pattern[i][2]=end[i][2];
          }
          if(!ok)continue;
        }
        for(const binding of syntax.match(pattern,end,params,budget,context,false)){
          const middle=syntax.bind(rule.lhs,binding);
          const guards=rule.guards.map(g=>syntax.bind(g,binding));
          if(!guards.every(g=>rt.prove(g,context)===true))continue;
          if(!defined([input,output,middle],known).ok||!dimensions.accepts(dimensionAnchor,[tree(middle)]))continue;
          if(treeMatch(tree(middle),tree(other),null,settings).ok)
            return {rule:rule.id,middle,guards,appliedTo:reverse?'input':'output',transitions};
        }
      }
    }
    return null;
  }

  return {input,output,scope,ambient,dimensionAnchor,dimensionStatus,limits,functionalProof,
    intervalProof,closedTruth:()=>closedTruth(output),
    scaleProof(){
      return scaled&&valid&&dimensionAnchor.ok&&limits.max_states>=2&&limits.max_transitions>=1&&
        defined(logic.mandatory(output),{domain:ambient,defined:new Map()}).ok;
    },
    familyProof(){
      if(!valid||options.physical||symbols.size||explicit.length||inherited.conditions?.length)return null;
      const law=cat.transformations.statementLaws?.find(rule=>rule.family==='quadratic');
      return law&&familyCertificate([options.familySource||reference,reference,candidate],scalarSyntax,algebra,law);
    },
    solutionSets(store){
      if(!valid||!dimensionAnchor.ok)return null;
      return solutionSets(original,input,output,{
        cat,settings,ambient,scope,
        requirements:atoms=>required(atoms,ambient),
        combine:requirements=>workingDomain(ambient,requirements),
        includes:predicates=>includes(ambient,workingDomain({conditions:predicates.flatMap(rows)})).ok,
        project:(equation,requirements)=>workingDomain(ambient,requirements,{
          conditions:syntax.primitiveConditions(equation,'solution-set-equation',null)
        })
      },store);
    },
    direction(reverse,searchOptions){
      const [from,to]=reverse?[output,input]:[input,output];
      return valid?engine.search(from,to,searchOptions):unavailable(from,to);
    }
  };
}

function compareStatementDirections(engine,options={}){
  const forms=options.solutionSets===true?engine.solutionSets(options.solutionSetCache!==false):null;
  if(forms?.status==='equal'||forms?.status==='different'){
    const certify=(input,output,source,target,missing=[])=>({status:missing.length?'refuted':'established',
      reason:missing.length?'finite-solution-set-witness':'finite-solution-set-inclusion',input,output,
      ...(missing.length&&{counterexample:{assignment:[{variable:JSON.parse(source.form.variable[1]),
        value:missing[0].d==='1'?['int',missing[0].n]:['rat',missing[0].n,missing[0].d]}]}}),
      trace:[{kind:'solution-set-inclusion',from:source.form,to:target.form,source:source.steps,target:target.steps,missing}],
      metrics:{states:0,transitions:0}});
    const forward=certify(engine.input,engine.output,forms.previous,forms.candidate,forms.lost);
    const backward=certify(engine.output,engine.input,forms.candidate,forms.previous,forms.added);
    const equivalent=forms.status==='equal';
    const classification=equivalent?'equivalent':forward.status==='established'?'forward-only':
      backward.status==='established'?'backward-only':'not-equivalent';
    return {classification,equivalent,method:'solution-set-normalization',scope:engine.scope,limits:engine.limits,
      solutionSets:forms,forward,backward};
  }
  const certificate=engine.familyProof()||(engine.scaleProof()&&{rule:'common-rational-scale'})||engine.functionalProof();
  if(certificate?.mismatch){
    const step=(input,output)=>({input,output,status:'unconfirmed',reason:'invariant-mismatch',
      trace:[certificate],metrics:{states:2,transitions:1}});
    return {classification:'unconfirmed',equivalent:false,method:certificate.rule,scope:engine.scope,limits:engine.limits,
      forward:step(engine.input,engine.output),backward:step(engine.output,engine.input)};
  }
  if(certificate){
    const step=(input,output,reverse)=>({input,output,status:"established",reason:certificate.rule,trace:[{...certificate,reverse}],metrics:{states:certificate.middle?3:2,transitions:certificate.transitions||1}});
    return {classification:"equivalent",equivalent:true,method:certificate.rule,scope:engine.scope,limits:engine.limits,forward:step(engine.input,engine.output,false),backward:step(engine.output,engine.input,true)};
  }
  const intervals=engine.intervalProof();
  // Keep the standalone rule trace if both directions are already proved.
  let forward,backward;
  if(!intervals||!options.statementMode){
    forward=engine.direction(false,options);
    backward=engine.direction(true,options);
  }
  if(intervals&&(options.statementMode||intervals.forward&&intervals.backward&&
      (forward.status!=='established'||backward.status!=='established'))){
    const inclusion=(input,output,from,to,ok)=>({input,output,status:ok?'established':'refuted',
      reason:ok?'interval-inclusion':'interval-not-included',
      trace:[{kind:'interval-inclusion',variable:intervals.variable,from,to,ok}],metrics:{states:2,transitions:1}});
    forward=inclusion(engine.input,engine.output,intervals.left,intervals.right,intervals.forward);
    backward=inclusion(engine.output,engine.input,intervals.right,intervals.left,intervals.backward);
  }
  const both=forward.status==='established'&&backward.status==='established';
  const classification=both?'equivalent':
    forward.status==='established'?(backward.status==='refuted'?'forward-only':'forward-established'):
    backward.status==='established'?(forward.status==='refuted'?'backward-only':'backward-established'):
    forward.status==='refuted'||backward.status==='refuted'?'not-equivalent':'unconfirmed';
  return {classification,equivalent:both,...(forward.trace?.[0]?.kind==='interval-inclusion'&&{method:'interval-normalization'}),scope:engine.scope,limits:engine.limits,forward,backward,
    ...(intervals?.rowComparison&&{rowComparison:intervals.rowComparison}),...(forms&&{solutionSets:forms})};
}

function unavailableStatementProof(error){
  const unavailable={status:'unconfirmed',reason:error.message,trace:[],metrics:{}};
  return {classification:'unconfirmed',equivalent:false,forward:unavailable,backward:unavailable};
}

function proveStatements(reference,candidate,options={}){
  try{return compareStatementDirections(statementProofEngine(reference,candidate,options),options);}
  catch(error){return unavailableStatementProof(error);}
}
const logic=Object.freeze({
  compare:proveStatements, read:mathRuntime.logic.read,
  entails(reference,candidate,options={}){
    try{return statementProofEngine(reference,candidate,options).direction(false,options);}
    catch(error){return unavailableStatementProof(error).forward;}
  },
  apply(reference,candidate,rule,options={}){
    try{
      const engine=statementProofEngine(reference,candidate,options);
      return engine.direction(!!options.reverse,{...options,directRule:{id:rule,orientation:options.reverse?'reverse':'forward'}});
    }catch(error){return unavailableStatementProof(error).forward;}
  }
});
return {create:statementProofEngine,compareDirections:compareStatementDirections,unavailable:unavailableStatementProof,logic};
};
