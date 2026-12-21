'use strict';

const createMatchinDomain = ({coreRegistry, registry:measurementRegistry, expansion, algebra, syntax, catalogue, matcher}) => {
  const {Algebra,recordKey,unwrap,variableInfo}=algebra;
  const {abs,q,ONE,ZERO,qa,qm,qn,qi}=matchinRationals;
  const {fromAST,toAST,numeric,constant}=syntax;
  const {matches,substitute,scalarRealSafe}=matcher;
  const {key,one,zero:zeroAST}=matchinAST;
  const unitTree=()=>fromAST(one);
  const deriveGuard=(tree,options)=>deriveRestrictions(tree,options.registry||measurementRegistry,options);
  const includes=(left,right,options)=>solutionRangeMatch(unitTree(),unitTree(),null,{
    ...options,skipMathData:true,initialDomain:left,candidateDomain:right
  });

// Quantity range declarations are data, projected onto the existing domain engine.
// They never edit tokens, choose a quantity, or assert a physical formula.
  const empty=()=>({components:[],conditions:[],unsupported:[],pending:false,impossible:false});
  const clone=value=>structuredClone(value);
  const unwrapSubject=n=>{while(n?.kind==='expression'||n?.kind==='group')n=n.children?.[0];return n;};
  const zero=()=>({kind:'number',children:[{kind:'integer',value:'0',children:[]}]});
  function declarations(tree,rows=[],registry={},options={}){
    const nodes=new Map(),visit=n=>{if(!n)return;nodes.set(n.id,n);for(const c of n.children||[])visit(c);};visit(tree);
    const conditions=[],records=[];
    for(const row of rows){
      const selected=row.selection,rule=selected?.constraint,node=nodes.get(row.id);if(!selected||!node||row.ordinary)continue;
      const coefficient=selected.coefficient_value;
      const record={...clone(rule||{}),quantity_id:selected.quantity_id,role:selected.role,symbol:row.symbol,node_id:row.id,key:selected.key,assumed:!!row.assumed,
        dimension:clone(selected.dimension_vector),source:clone(selected.source),...(coefficient?{coefficient_value:clone(coefficient)}:{})};records.push(record);
      if(selected.registeredValue&&node.kind==='variable'){
        record.registeredValue=clone(selected.registeredValue);
        record.componentId=variableInfo(node).id;
      }
      if(coefficient?.exact)record.zero_limit=false;
      const relations=coefficient?.exact?[]:rule?.kind==='integer_nonnegative'?['integer','≥']:rule?.kind==='integer'?['integer']:rule?.kind==='nonnegative'?['≥']:['positive','positive_zero_limit'].includes(rule?.kind)?['>']:[];
      // This subject retains its identity: replacing it by its value here would
      // turn c=299792458 into a tautology and lose the singleton component.
      const subject=clone(node);delete subject.coefficient_value;subject.valueSubject=true;
      for(const relation of relations)conditions.push({expression:clone(subject),bound:zero(),relation,source:'fis_data:'+selected.quantity_id+'/'+selected.role,quantityConstraint:record});
      if(coefficient){
        try{
          const expanded=expansion.expand(coefficient.expression,{representation:'expression',coefficientOnly:true,units:false,catalogue:options.physicsSession?.catalogue||options.catalogue});
          record.valueEvidence={kind:coefficient.exact?'exact':'estimate',expression:clone(expanded.tree),source:clone(coefficient.source),unit_system:coefficient.unit_system};
          if(coefficient.exact)conditions.push({expression:subject,bound:expanded.tree,relation:'=',source:'fis_data:coefficient_value',quantityConstraint:record});
          else if(coefficient.standard_uncertainty){
            const u=coefficient.standard_uncertainty;
            const uncertainty=expansion.expand(['*',['decimal',u.mantissa],['^',['integer','10'],['integer',u.exponent]]],{representation:'expression',coefficientOnly:true,units:false}).tree;
            record.valueEvidence.standard_uncertainty=clone(uncertainty);
            // A standard uncertainty is labelled evidence, not an invented
            // floating epsilon or a claim of an exact constant value.
            for(const [relation,op] of [['≥','-'],['≤','+']])conditions.push({expression:clone(subject),bound:{kind:'binod',operator:op,children:[clone(expanded.tree),clone(uncertainty)]},relation,source:'fis_data:standard_uncertainty',quantityConstraint:record});
          }
        }catch(error){record.valueEvidence={kind:'unresolved',reason:error.message};}
      }
    }
    // Exact closed assignments must lie in the selected quantity's range.
    // This is domain membership, not the retired independent truth criterion.
    const relation=unwrapSubject(tree),hasVariable=n=>!!n&&(n.kind==='variable'||(n.children||[]).some(hasVariable));
    if(relation?.kind==='relation'&&relation.operator==='=')for(const [a,b] of [[0,1],[1,0]]){
      const subject=unwrapSubject(relation.children[a]),value=relation.children[b];
      if(!subject||hasVariable(value))continue;
      // SI scale factors and offsets are handled by the existing unit projection.
      // Positive basis units can then be replaced by 1 for range membership.
      let numeric=value;try{numeric=expansion.scalar(value,{measurements:registry.measurements,constants:false}).tree;}catch{}
      for(const condition of conditions.slice())if(condition.expression.id===subject.id)conditions.push({...condition,expression:clone(numeric),quantityConstraint:{...condition.quantityConstraint,assignment:true}});
    }
    return {...empty(),conditions,quantityConstraints:records};
  }
  function merge(...domains){
    const result=empty();
    for(const domain of domains.filter(Boolean)){
      result.components.push(...(domain.components||[]));result.conditions.push(...(domain.conditions||[]));result.unsupported.push(...(domain.unsupported||[]));
      result.pending=result.pending||!!domain.pending;result.impossible=result.impossible||!!domain.impossible;
    }
    return result;
  }
  function physicalRestrictions(tree,registry,options={}){
    const own=declarations(tree,options.quantityRows,registry,options),result=deriveRestrictions(tree,registry,{...options,inheritedRestrictions:merge(options.inheritedRestrictions,own)});
    result.quantityConstraints=[...new Map([...(options.inheritedRestrictions?.quantityConstraints||[]),...own.quantityConstraints].map(r=>[JSON.stringify([r.symbol,r.key]),r])).values()];
    for(const component of result.components){
      const applicable=result.conditions.filter(c=>c.variables.includes(component.id)&&c.quantityConstraint),limits=applicable.filter(c=>c.quantityConstraint.zero_limit);
      component.quantityConstraints=applicable.map(c=>clone(c.quantityConstraint));
      const constant=result.quantityConstraints.find(row=>row.registeredValue&&row.componentId===component.id);
      if(constant){
        component.registeredValue=clone(constant.registeredValue);
        if(constant.registeredValue.kind==='complex'){
          component.domain='ℂ';
          result.unsupported.push({source:constant.quantity_id,reason:'Комплексная константа вне вещественной области'});
          result.complete=false;
        }
      }
      if(limits.length)component.text+=' · 0⁺ — предел';
    }
    return result;
  }

  // ABS001 applies to each proposed value of a modulus. An empty
  // negative branch must not silently disappear in a sign distribution.
  function absoluteRange(tree,options){
    const first=node=>node.distributed?first(node.children[0]):node;
    const visit=(node,distributed=[])=>{
      node=unwrap(node);
      if(node?.kind==='collection'){
        if(!node.distributed&&node.operator!=='∧'&&!node.grouped)return true;
        if(node.distributed){
          const [a,b]=node.children.map(first);
          distributed=a.children.map((side,i)=>distributed[i]||recordKey(side)!==recordKey(b.children[i]));
        }
        return node.children.every(child=>visit(child,distributed));
      }
      if(node?.kind!=='relation'||node.operator!=='=')return true;
      return node.children.every((side,index)=>{
        const term=unwrap(side);
        if(term.kind!=='unod'||term.operator!=='|')return true;
        const value=toAST(node.children[1-index]),number=numeric(value);
        if(number)return number.n>=0n;
        if(!distributed[1-index])return true;
        return prove(['nonnegative',value],options)===true;
      });
    };
    return visit(tree);
  }

  // Conditions from the catalogue use the same domain projection as the editor.
    function primitiveConditions(predicate,source,record){
      const [op,a,b]=predicate,expr=()=>fromAST(a),condition=(relation,bound=zeroAST)=>({expression:expr(),bound:fromAST(bound),relation,source,registryConstraint:record});
      if(op==='and')return predicate.slice(1).flatMap(p=>primitiveConditions(p,source,record));
      if(op==='nonnegative_integer')return [condition('integer'),condition('≥')];
      if(op==='positive_integer')return [condition('integer'),condition('≥',one)];
      const relation={real:'real',rational:'rational',integer:'integer',nonzero:'≠',positive:'>',nonnegative:'≥',negative:'<',le:'≤',ge:'≥',lt:'<',gt:'>',eq:'=',neq:'≠'}[op];
      return relation?[condition(relation,b||zeroAST)]:null;
    }
    const euler=n=>n?.[0]==='exp'&&key(n[1])===key(one);
    function numericPredicate(p){
      if(euler(p[1])){
        if(['positive','nonnegative','nonzero','real','defined'].includes(p[0]))return true;
        const b=numeric(p[2]);
        if(b&&b.n<=b.d)return ({eq:false,neq:true,gt:true,ge:true,le:false,lt:false})[p[0]]??null;
      }
      const op=p[0],a=numeric(p[1]),b=p.length>2?numeric(p[2]):null;if(!a)return null;
      const sign=v=>v.n===0n?0:v.n>0n?1:-1,integer=a.d===1n;
      if(['real','rational','reduced_rational_exponent'].includes(op))return true;
      if(op==='integer')return integer;if(op==='positive_integer')return integer&&a.n>0n;if(op==='nonnegative_integer')return integer&&a.n>=0n;
      if(op==='even')return integer&&a.n%2n===0n;if(op==='odd')return integer&&a.n%2n!==0n;
      if(op==='even_denominator')return a.d%2n===0n;if(op==='odd_denominator')return a.d%2n!==0n;
      if(op==='nonzero')return a.n!==0n;if(op==='positive')return a.n>0n;if(op==='nonnegative')return a.n>=0n;if(op==='negative')return a.n<0n;
      if(b){const s=sign({n:a.n*b.d-b.n*a.d});return {eq:s===0,neq:s!==0,lt:s<0,le:s<=0,gt:s>0,ge:s>=0}[op]??null;}return null;
    }
    function conditionPredicate(row){
      if(row.relation==='predicate')return row.registryConstraint.predicate;
      const op={real:'real',rational:'rational',integer:'integer','≠':'neq','=':'eq','<':'lt','>':'gt','≤':'le','≥':'ge'}[row.relation];
      return op?[op,toAST(row.expression),...(['real','rational','integer'].includes(op)?[]:[toAST(row.bound)])]:null;
    }
    function predicateRow(expression,predicate,source,record={}){
      return {expression,relation:'predicate',bound:fromAST(zeroAST),source,registryConstraint:{...record,predicate}};
    }
    function membershipConditions(tree){
      return MatchinNumericInference.assertions(tree,toAST,(fact,member,relation_id)=>{
        const source='set-membership',record={relation_id,predicate:fact};
        return fact[0]==='not'?[predicateRow(member,fact,source,record)]:primitiveConditions(fact,source,record);
      });
    }
    function prove(p,context,depth=0,active=new Set()){
      const id=key(p);
      if(depth>32||active.has(id))return null;
      active.add(id);
      try{return provePredicate(p,context,depth,active);}
      finally{active.delete(id);}
    }
    function provePredicate(p,context,depth,active){
      const [op,a,b]=p,again=x=>prove(x,context,depth+1,active);
      const conclude=(result,evidence)=>{
        if(context.inferenceTrace&&context.inferenceTrace.length<512)
          context.inferenceTrace.push({goal:p,result:result===true?'established':result===false?'refuted':'unconfirmed',...evidence});
        return result;
      };
      if(op==='and'){const values=p.slice(1).map(again);return values.includes(false)?false:values.every(v=>v===true)?true:null;}
      if(op==='or'){const values=p.slice(1).map(again);return values.includes(true)?true:values.every(v=>v===false)?false:null;}
      if(op==='not'){const v=again(p[1]);return v===null?null:!v;}
      const domain=context.domain||empty();
      if(domain.pending||domain.impossible||domain.unsupported?.length)return null;
      const membershipGoal=MatchinNumericInference.predicates.has(op);
      const hasAtom=n=>Array.isArray(n)&&(n[0]==='atom'||n.slice(1).some(hasAtom));
      const direct=membershipGoal&&hasAtom(a)?null:numericPredicate(p);
      if(direct!==null&&direct!==undefined)return membershipGoal?conclude(direct,{source:'exact-scalar'}):direct;
      const cat=catalogue(context);
      if(membershipGoal&&!scalarRealSafe(a,context))return conclude(null,{source:'scalar-domain'});
      if(membershipGoal||['gt','ge','neq','positive','nonnegative','nonzero'].includes(op)){
        const primitive={positive:'gt',nonnegative:'ge',nonzero:'neq'}[op];
        const facts=domain.conditions||[];
        const fact=MatchinNumericInference.fromFacts(primitive?[primitive,a,zeroAST]:p,facts,conditionPredicate);
        if(fact)return conclude(fact.result,{source:fact.source,fact:fact.fact});
        if(scalarRealSafe(a,context)){
          const inference=MatchinNumericInference.infer(p,cat?.inference?.numericMembership,
            (pattern,target)=>matches(pattern,target,new Map(),{work:0,limited:false},context,false),substitute,again);
          if(inference)return conclude(true,{rule:inference.rule,premises:inference.premises});
        }
      }
      if(op==='defined'||op==='real'){
        if(op==='real'){
          const rows=[...(context.initialPhysics?.rows||[]),...(context.comparisonRows||[]),...(context.resolvedCandidateRows||[]),...(context.quantityRows||[])];
          const complex=new Set(rows.filter(r=>r.selection?.math_kind?.[0]==='complex'&&!r.ordinary).map(r=>r.symbol+'〔'+[r.selection.quantity_id,r.selection.name_id,r.selection.role].join('/')+'〕'));
          const nonreal=n=>Array.isArray(n)&&(n[0]==='atom'?complex.has(JSON.parse(n[1])[1]):n.slice(1).some(nonreal));
          if(nonreal(a))return a[0]==='atom'?false:null;
        }
        if(a[0]==='call')return null;
        const declared=requirements(fromAST(a),{...context,proofDepth:depth,activeGoals:active}),required={...empty(),conditions:declared.conditions,unsupported:declared.unsupported};
        if(declared.unsupported.length)return null;
        const obligation=deriveGuard(fromAST(a),{...context,skipMathData:true,inheritedRestrictions:required});
        const included=includes(domain,obligation,context).ok?true:null;
        return op==='real'?conclude(included,{source:'real-definedness'}):included;
      }
      if(op==='integer'||op==='rational')return conclude(null,{source:'membership'});
      if(['reduced_rational_exponent','even_denominator','odd_denominator','even','odd'].includes(op))return null;
      const atZero=numeric(p[2])?.n===0n,zeroPredicate={neq:'nonzero',gt:'positive',ge:'nonnegative',lt:'negative'}[op];if(atZero&&zeroPredicate)return again([zeroPredicate,a]);
      if(op==='nonzero'&&a[0]==='log'&&again(['positive',a[1]])===true&&again(['neq',a[1],one])===true&&again(['positive',a[2]])===true&&again(['neq',a[2],one])===true)return true;
      if(op==='nonzero'&&a[0]==='exp'&&again(['real',a[1]])===true)return true;
      if(a[0]==='neg'){
        if(op==='positive')return again(['negative',a[1]]);
        if(op==='negative')return again(['positive',a[1]]);
        if(op==='nonzero')return again(['nonzero',a[1]]);
        if(op==='nonnegative')return again(['le',a[1],zeroAST]);
        if(['eq','neq'].includes(op)&&numeric(b)?.n===0n)return again([op,a[1],zeroAST]);
      }
      if(['mul','div'].includes(a[0])&&['positive','negative','nonnegative','nonzero'].includes(op)){
        const x=a[1],y=a[2];
        if(op==='nonzero'&&again(['nonzero',x])===true&&again(['nonzero',y])===true)return true;
        const xp=again(['positive',x]),yp=again(['positive',y]),xn=again(['negative',x]),yn=again(['negative',y]);
        if(['positive','nonnegative'].includes(op)&&(xp===true&&yp===true||xn===true&&yn===true))return true;
        if(op==='negative'&&(xp===true&&yn===true||xn===true&&yp===true))return true;
        if(op==='nonnegative'&&a[0]==='mul'&&again(['nonnegative',x])===true&&again(['nonnegative',y])===true)return true;
      }
      if(op==='positive_integer')return conclude(again(['and',['integer',a],['ge',a,one]]),{source:'integer-lower-bound'});
      if(op==='nonnegative_integer')return again(['and',['integer',a],['nonnegative',a]]);
      if(op==='nonnegative'&&['abs','sqrt'].includes(a[0])&&again(['defined',a])===true)return true;
      if(op==='positive'&&a[0]==='exp'&&again(['real',a[1]])===true)return true;
      if(op==='nonnegative'&&a[0]==='pow'){const n=numeric(a[2]);if(n?.d===1n&&n.n>0n&&n.n%2n===0n&&again(['real',a[1]])===true)return true;}
      if(op==='positive'&&a[0]==='pow'&&again(['positive',a[1]])===true&&again(['real',a[2]])===true)return true;
      if(op==='positive'&&a[0]==='pow'&&again(['nonnegative',a])===true&&again(['nonzero',a[1]])===true)return true;
      if(op==='neq'&&a[0]==='pow'){
        const bound=numeric(b);
        if(bound&&bound.n===bound.d&&again(['positive',a[1]])===true&&again(['neq',a[1],one])===true&&
          again(['real',a[2]])===true&&again(['nonzero',a[2]])===true)return true;
      }
      const conditions=primitiveConditions(p,'math_data:guard',null);if(!conditions)return null;
      const target=deriveGuard(unitTree(),{...context,skipMathData:true,inheritedRestrictions:{...empty(),conditions}});
      if(includes(domain,target,context).ok)return true;
      const opposite={nonzero:'eq',positive:'le',nonnegative:'lt',negative:'ge',eq:'neq',neq:'eq',lt:'ge',le:'gt',gt:'le',ge:'lt'}[op];
      if(opposite){const oppositeConditions=primitiveConditions([opposite,a,p[2]||zeroAST],'math_data:guard',null),other=deriveGuard(unitTree(),{...context,skipMathData:true,inheritedRestrictions:{...empty(),conditions:oppositeConditions}});if(includes(domain,other,context).ok)return false;}
      return null;
    }
    function requirements(tree,options={},root=toAST(tree)){
      const cat=catalogue(options),conditions=[],unsupported=[];if(!cat)return {conditions,unsupported};
      const context={...options,domain:options.domain||options.inheritedRestrictions||empty(),mathCatalogue:cat};
      const establish=p=>prove(p,context,options.proofDepth||0,options.activeGoals);
      const positiveFacts=new Set(),zeroFacts=new Set();
      const knownPositive=n=>positiveFacts.has(key(n))||establish(['positive',n])===true;
      const knownZero=n=>zeroFacts.has(key(n))||establish(['eq',n,zeroAST])===true;
      const knownNonzero=n=>knownPositive(n)||establish(['nonzero',n])===true;
      const knownNegative=n=>establish(['negative',n])===true;
      const addCondition=(n,relation,source)=>{
        const expression=fromAST(n),id=key([n,relation,zeroAST]);
        if(conditions.some(c=>key([toAST(c.expression),c.relation,zeroAST])===id))return;
        conditions.push({expression,relation,bound:0,source});
      }
      function requirePower(power,predicate,caseId){
        if(establish(predicate)===true)return;
        conditions.push(predicateRow(fromAST(power),predicate,'math_data:'+caseId));
      }
      function symbolicPower(power){
        if(power[0]!=='pow'||numeric(power[2])!==null)return false;
        const [,base,exponent]=power;
        const exponentPositive=['positive',exponent];
        const baseNonzero=['nonzero',base];
        if(knownPositive(base)){
          positiveFacts.add(key(power));
        }else if(knownZero(base)){
          addCondition(exponent,'>','math_data:zero-base-power');
          zeroFacts.add(key(power));
        }else if(establish(['integer',exponent])===true){
          if(!knownNonzero(base)&&!knownNegative(base)){
            const positive=establish(exponentPositive);
            if(positive===false)addCondition(base,'≠','math_data:symbolic-integer-power');
            else if(positive!==true)requirePower(power,['or',baseNonzero,exponentPositive],'symbolic-integer-power');
          }
        }else{
          const negativeBranch=['or',['integer',exponent],
            ['and',['reduced_rational_exponent',exponent],['odd_denominator',exponent]]];
          // Unsettled branches remain obligations instead of assuming a sign or a set.
          const admissible=knownNegative(base)?negativeBranch:['or',['positive',base],
            ['and',['eq',base,zeroAST],exponentPositive],['and',['negative',base],negativeBranch]];
          requirePower(power,admissible,'symbolic-real-power');
        }
        return true;
      }
      function visit(n){
        if(['atom','int','rat'].includes(n[0]))return;
        if(n[0]==='call'){
          // readPhysicalForm uses these unary markers for vectors and finite
          // changes. Only the common-scale proof preserves both sides verbatim.
          const marker=options.preservePhysicalNotation&&n.length===3&&
            (n[1]==='vec'&&n[2][0]==='atom'||n[1]==='delta'&&
              (n[2][0]==='atom'||n[2][0]==='call'&&n[2][1]==='vec'));
          if(!marker)unsupported.push('Не задано ОДЗ функции '+n[1]);
          for(const child of n.slice(2))if(Array.isArray(child))visit(child);
          return;
        }
        if(['logic:∨','logic:⊕','logic:⇒','logic:⇔'].includes(n[0])){
          const branches=n.slice(1).map(branch=>requirements(null,options,branch));
          if(branches.some(branch=>branch.unsupported.length||branch.conditions.some(row=>establish(conditionPredicate(row))!==true)))
            unsupported.push('ОДЗ условной ветви требует отдельной проверки');
          return;
        }
        // Visit operands first: a nested power can establish that its result is
        // positive (e.g. a>0 => a^b>0), which the containing power can reuse.
        for(const child of n.slice(1))if(Array.isArray(child))visit(child);
        const handledSymbolicPower=symbolicPower(n);
        for(const rule of cat.constraints.domain_rules){
          if(handledSymbolicPower&&rule.match?.[0]==='pow')continue;
          const matchBudget={work:0,limited:false},bindings=matches(rule.match,n,new Map(),matchBudget,context);
          if(matchBudget.limited)unsupported.push('Ограничен поиск условия ОДЗ '+rule.id);
          for(const binding of bindings){
            const when=establish(['and',...(rule.when||[]).map(p=>substitute(p,binding))]);
            if(when===false)continue;
            const needed=rule.requires.map(p=>substitute(p,binding));
            if(when===null){if(needed.some(p=>establish(p)!==true))unsupported.push('Не установлено условие ОДЗ '+rule.id);continue;}
            for(const p of needed){const record={rule_id:rule.id,predicate:p,source_revision:cat.source.fileRevisions?.constraints||cat.source.revision},rows=primitiveConditions(p,rule.id==='division'?'denominator':'math_data:'+rule.id,record);if(rows)conditions.push(...rows);else unsupported.push('Не поддержано условие ОДЗ '+rule.id);}
          }
        }
      }
      visit(root);return {conditions,unsupported:[...new Set(unsupported)]};
    }
    function proveCondition(c,options){
      const predicate=conditionPredicate(c);
      return predicate?prove(predicate,options):null;
    }
    function explain(predicate,context={}){
      const trace=[];
      const value=prove(predicate,{...context,inferenceTrace:trace});
      return {predicate,result:value===true?'established':value===false?'refuted':'unconfirmed',trace};
    }

// Registry domain laws are projected from the confirmed structural tree.
// They never replay source text or mutate EDIT. Intervals use exact rationals;
// conditions that cannot be projected independently remain explicit set builders.
// Exact interval projection onto the integer lattice for declared discrete domains.
function integerIntervals(parts){
  const floor=x=>{const n=BigInt(x.n),d=BigInt(x.d),q=n/d;return q-(n<0n&&n%d?1n:0n);};
  const ceil=x=>-floor({n:String(-BigInt(x.n)),d:x.d});
  const out=[];
  for(const p of parts){
    const lo=p.lo===null?null:ceil(p.lo)+(p.lc?0n:BigInt(p.lo.n)%BigInt(p.lo.d)===0n?1n:0n),hi=p.hi===null?null:floor(p.hi)-(p.hc?0n:BigInt(p.hi.n)%BigInt(p.hi.d)===0n?1n:0n);
    if(lo!==null&&hi!==null&&lo>hi)continue;
    const next={lo:lo===null?null:{n:String(lo),d:'1'},hi:hi===null?null:{n:String(hi),d:'1'},lc:lo!==null,hc:hi!==null},last=out.at(-1);
    if(last&&(last.hi===null||lo===null||lo<=BigInt(last.hi.n)+1n)){if(last.hi!==null&&(hi===null||hi>BigInt(last.hi.n))){last.hi=next.hi;last.hc=next.hc;}}
    else out.push(next);
  }
  return out;
}
  const compare=(a,b)=>{const d=BigInt(a.n)*BigInt(b.d)-BigInt(b.n)*BigInt(a.d);return d<0n?-1:d>0n?1:0;};
  const same=(a,b)=>a===null&&b===null||a!==null&&b!==null&&compare(a,b)===0;
  const interval=(lo,hi,lc=false,hc=false)=>({lo,hi,lc:lo!==null&&lc,hc:hi!==null&&hc});
  const normalize=parts=>{
    const sorted=parts.filter(p=>p.lo===null||p.hi===null||compare(p.lo,p.hi)<0||compare(p.lo,p.hi)===0&&p.lc&&p.hc).sort((a,b)=>a.lo===null?b.lo===null?0:-1:b.lo===null?1:compare(a.lo,b.lo));
    const out=[];for(const p of sorted){const old=out.at(-1);if(!old){out.push({...p});continue;}
      if(old.hi===null||p.lo===null||compare(old.hi,p.lo)>0||compare(old.hi,p.lo)===0&&(old.hc||p.lc)){
        if(same(old.lo,p.lo))old.lc=old.lc||p.lc;
        if(old.hi!==null&&(p.hi===null||compare(p.hi,old.hi)>0)){old.hi=p.hi;old.hc=p.hc;}else if(same(old.hi,p.hi))old.hc=old.hc||p.hc;
      }else out.push({...p});
    }return out;
  };
function deriveRestrictions(tree,registry=coreRegistry,options={}){
  const algebra=new Algebra(options),variables=new Map(),conditions=[],seen=new Set();
  let pending=false,impossible=false;const unsupported=[],analysisRoots=[tree],scannedBounds=new Set([recordKey(tree)]);
  const walk=(n,fn)=>{if(!n)return;fn(n);for(const c of n.children||[])walk(c,fn);};
  const vars=n=>{const ids=new Set();walk(n,c=>{if(c.kind==='variable')ids.add(variableInfo(c).id);});return [...ids];};
  const incomplete=n=>{let bad=!n;walk(n,c=>{if(c.kind==='hole')bad=true;});return bad;};
  const args=n=>n.children?.find(c=>c.kind==='argument_list')?.children||[];
  const value=n=>{try{return algebra.value(algebra.expression(n));}catch{return null;}};
  const numberNode=n=>n<0n?{kind:'unod',position:'prefix',operator:'−',children:[numberNode(-n)]}:{kind:'number',children:[{kind:'integer',value:String(n),children:[]}]};
  const boundNode=bound=>{
    if(bound?.kind){let numeric=null;try{numeric=algebra.value(algebra.expression(bound));}catch{}return {tree:bound,value:numeric};}
    let value;
    if(bound&&typeof bound==='object'&&bound.n!==undefined)value=q(BigInt(bound.n),BigInt(bound.d??1));
    else {
      const text=String(bound??0),fraction=text.match(/^([+-]?\d+)\/(\d+)$/);
      if(fraction)value=q(BigInt(fraction[1]),BigInt(fraction[2]));
      else {const decimal=text.match(/^([+-]?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i);if(!decimal)throw Error('Неизвестная граница ограничения');const scale=(decimal[3]||'').length-Number(decimal[4]||0);if(!Number.isSafeInteger(scale)||Math.abs(scale)>1000)throw Error('Слишком большая граница ограничения');const numerator=BigInt(decimal[2]+(decimal[3]||''))*(decimal[1]==='-'?-1n:1n);value=scale>=0?q(numerator,10n**BigInt(scale)):q(numerator*10n**BigInt(-scale));}
    }
    return {value,tree:value.d===1n?numberNode(value.n):{kind:'binod',operator:'/',children:[numberNode(value.n),numberNode(value.d)]}};
  };
  const format=n=>{
    if(!n||n.kind==='hole')return '…';const cs=n.children||[];
    switch(n.kind){
      case 'expression':return cs.map(format).join('');
      case 'variable':return variableInfo(n).label;
      case 'integer':case 'fractional':case 'periodic':return n.value||'0';
      case 'number':{const integer=cs.find(c=>c.kind==='integer')?.value||'0',f=cs.find(c=>c.kind==='fractional'),period=f?.children?.find(c=>c.kind==='periodic')?.value;return integer+(f?','+(f.value||'')+(period?'('+period+')':''):'');}
      case 'binod':return '('+format(cs[0])+({'*':'·','-':'−'}[n.operator]||n.operator)+format(cs[1])+')';
      case 'unod':return n.position==='circumfix'?'|'+format(cs[0])+'|':n.position==='postfix'?'('+format(cs[0])+')'+n.operator:n.operator+'('+format(cs[0])+')';
      case 'function':return cs.find(c=>c.kind==='function_name')?.value+'('+args(n).map(format).join('; ')+')';
      default:return cs.map(format).join(' ');
    }
  };
  walk(tree,n=>{if(n.kind==='variable'){const v=variableInfo(n);if(!variables.has(v.id))variables.set(v.id,{...v,intervals:[{lo:null,hi:null,lc:false,hc:false}],residual:[]});}});
  const add=(expression,relation,source,bound=0,quantityConstraint=null,registryConstraint=null)=>{
    if(incomplete(expression)){pending=true;return;}
    let right;try{right=boundNode(bound);}catch(error){right={tree:numberNode(0n),error:error.message};}
    if(incomplete(right.tree)){pending=true;return;}
    if(!options.skipMathData&&relation!=='predicate')expression=constant(expression)||expression;
    const n=unwrap(expression),cs=n.children||[];
    if((n.kind==='function'||n.kind==='variable')&&euler(toAST(n))&&right.value&&right.value.n<=right.value.d&&['>','≥','≠'].includes(relation))return;
    // Logarithms map zero comparisons to the argument's boundary at one.
    // Their positive-argument/base laws are still scanned on the real AST.
    if(right.value?.n===0n&&n.kind==='function'){
      const name=cs.find(c=>c.kind==='function_name')?.value,a=args(n);
      if(name==='log'&&a.length===2&&['≠','=','>','≥','<','≤'].includes(relation)){
        const radix=value(a[1]),increasing=euler(toAST(a[1]))||radix&&radix.n>radix.d;
        const decreasing=radix&&radix.n>0n&&radix.n<radix.d;
        if(increasing||decreasing||['=','≠'].includes(relation)){
          const reverse={'>':'<','≥':'≤','<':'>','≤':'≥'};
          add(a[0],decreasing&&reverse[relation]||relation,source,1,quantityConstraint,registryConstraint);return;
        }
      }
    }
    // Zero-preserving operations transfer denominator restrictions to their
    // atomic factors without discarding the original nested domain laws.
    if(relation==='≠'&&right.value?.n===0n){
      if(n.kind==='binod'&&['*','/'].includes(n.operator)){add(cs[0],'≠',source);add(cs[1],'≠',source);return;}
      if(n.kind==='binod'&&n.operator==='^'){const exponent=value(cs[1]);if(exponent&&exponent.n!==0n&&exponent.d===1n){add(cs[0],'≠',source);return;}}
      if(n.kind==='unod'){
        if(n.operator==='√'){add(cs[0],'>',source);return;}
        if(['+','-','−','|'].includes(n.operator)){add(cs[0],'≠',source);return;}
      }
      if(n.kind==='function'){
        const name=n.children.find(c=>c.kind==='function_name')?.value,a=args(n);
        if(name==='sqrt'&&a.length===1){add(a[0],'>',source);return;}
        if(name==='root'&&a.length===2){const degree=value(a[1]);if(degree&&degree.n!==0n){add(a[0],degree.n%2n===0n?'>':'≠',source);return;}}
      }
    }
    const predicateKey=relation==='predicate'?JSON.stringify(registryConstraint.predicate):'';
    const key=recordKey(expression)+'|'+relation+'|'+recordKey(right.tree)+'|'+(right.error||'')+'|'+predicateKey;
    if(seen.has(key))return;seen.add(key);
    for(const root of [expression,right.tree])walk(root,n=>{if(n.kind==='variable'){const v=variableInfo(n);if(!variables.has(v.id))variables.set(v.id,{...v,intervals:[{lo:null,hi:null,lc:false,hc:false}],residual:[]});}});
    conditions.push({expression,bound:right.tree,relation,source,quantityConstraint,registryConstraint,boundError:right.error,variables:[...new Set([...vars(expression),...vars(right.tree)])],text:format(expression)+(relation==='real'?' ∈ ℝ':relation==='rational'?' ∈ ℚ':relation==='integer'?' ∈ ℤ':
      relation==='predicate'?registryConstraint.predicate[0]==='not'?' ∉ '+({real:'ℝ',rational:'ℚ',integer:'ℤ',positive_integer:'ℕ'}[registryConstraint.predicate[1][0]]):' определено':' '+relation+' '+format(right.tree))});
    if(bound?.kind){const identity=recordKey(bound);if(!scannedBounds.has(identity)){scannedBounds.add(identity);analysisRoots.push(bound);}}
  };
  // The initial domain is an independent snapshot of the history session.
  // Reapply its predicates before current laws, including vanished variables.
  const intrinsicRows=[];
  walk(tree,n=>{if(n.kind==='variable'&&n.physical_record?.quantity_id&&!n.valueSubject)intrinsicRows.push({id:n.id,symbol:n.children[0].displayLabel?.split(' (')[0]||n.physical_record.symbol,selection:n.physical_record});});
  const intrinsic=declarations(tree,intrinsicRows,registry,options);
  const inherited=merge(options.inheritedRestrictions,intrinsic,{conditions:membershipConditions(tree)});
  if(inherited){
    for(const component of inherited.components)if(!variables.has(component.id))variables.set(component.id,{id:component.id,label:component.label,intervals:[{lo:null,hi:null,lc:false,hc:false}],residual:[]});
    for(const condition of inherited.conditions)add(condition.expression,condition.relation,condition.source,condition.bound,condition.quantityConstraint,condition.registryConstraint);
    pending=pending||inherited.pending;impossible=impossible||inherited.impossible;
    unsupported.push(...inherited.unsupported);
  }
  const scanRules=n=>{
    const rules=n.unitExpression?[]:registry.blocks[n.kind]?.domainRules||[],cs=n.children||[];
    for(const rule of rules){
      if(rule.when?.operator&&n.operator!==rule.when.operator)continue;
      if(rule.when?.position&&n.position!==rule.when.position)continue;
      if(rule.when?.name&&cs.find(c=>c.kind==='function_name')?.value!==rule.when.name)continue;
      if(rule.when?.arity!==undefined&&args(n).length!==rule.when.arity)continue;
      const operands=rule.argument!==undefined?args(n):cs,target=operands[rule.argument??rule.operand];
      if(rule.degreeArgument!==undefined){
        const degreeNode=args(n)[rule.degreeArgument];
        if(incomplete(degreeNode)){pending=true;continue;}
        const degree=value(degreeNode);
        if(!degree){add(n,'real',rule.id);continue;}
        if(!degree.n)continue; // The separate degree-nonzero law reports this.
        const relation=degree.n%2n===0n?(degree.n>0n?'≥':'>'):(degree.n<0n?'≠':null);
        if(relation)add(target,relation,rule.id);
      }else add(target,rule.relation,rule.id,rule.bound??0);
    }
  };
  const scanUnconditional=node=>{
    if(!node||node.kind==='collection'&&['∨','⊕','⇒','⇔'].includes(node.operator))return;
    scanRules(node);
    (node.children||[]).forEach(scanUnconditional);
  };
  if(!options.skipMathData){
    // Use the already established facts, including the block's assertions, to
    // derive obligations. Keep that evidence separate from candidate conditions.
    const evidence=conditions.length?deriveRestrictions(numberNode(1n),registry,{
      ...options,skipMathData:true,inheritedRestrictions:merge(options.domain,{conditions,pending,impossible,unsupported})
    }):options.domain;
    for(let i=0;i<analysisRoots.length;i++){
      const extra=requirements(analysisRoots[i],{...options,registry,domain:evidence});
      for(const c of extra.conditions)add(c.expression,c.relation,c.source,c.bound,null,c.registryConstraint);
      unsupported.push(...extra.unsupported);
    }
  }
  for(const root of analysisRoots)scanUnconditional(root);
  const intersect=(a,b)=>{
    const out=[];for(const x of a)for(const y of b){
      let lo,hi,lc,hc;
      if(x.lo===null){lo=y.lo;lc=y.lc;}else if(y.lo===null){lo=x.lo;lc=x.lc;}else {const c=compare(x.lo,y.lo);lo=c>=0?x.lo:y.lo;lc=c===0?x.lc&&y.lc:c>0?x.lc:y.lc;}
      if(x.hi===null){hi=y.hi;hc=y.hc;}else if(y.hi===null){hi=x.hi;hc=x.hc;}else {const c=compare(x.hi,y.hi);hi=c<=0?x.hi:y.hi;hc=c===0?x.hc&&y.hc:c<0?x.hc:y.hc;}
      out.push(interval(lo,hi,lc,hc));
    }return normalize(out);
  };
  const relations={'=':s=>s===0,'≠':s=>s!==0,'<':s=>s<0,'>':s=>s>0,'≤':s=>s<=0,'≥':s=>s>=0};
  const accepts=(sign,relation)=>relations[relation](sign);
  const coefficients=(polynomial,id)=>{
    const out=[ZERO,ZERO,ZERO];
    for(const t of polynomial.values()){
      if(!t.powers.length){out[0]=qa(out[0],t.c);continue;}
      if(t.powers.length!==1||t.powers[0][0]!==id||t.powers[0][1]>2)return null;
      const degree=t.powers[0][1];out[degree]=qa(out[degree],t.c);
    }return out;
  };
  const roots=cs=>{
    const [c,b,a]=cs;
    if(!a.n)return b.n?[qm(qn(c),qi(b))]:[];
    const discriminant=qa(qm(b,b),qn(qm(q(4n),qm(a,c))));if(discriminant.n<0n)return [];
    const numerator=algebra.root(discriminant.n,2n),denominator=algebra.root(discriminant.d,2n);if(numerator===null||denominator===null)return null;
    const delta=q(numerator,denominator),divisor=qi(qm(q(2n),a));
    return [qm(qa(qn(b),qn(delta)),divisor),qm(qa(qn(b),delta),divisor)];
  };
  const at=(cs,x)=>qa(cs[0],qm(x,qa(cs[1],qm(x,cs[2]))));
  const solve=(fraction,relation,id)=>{
    const p=coefficients(fraction.p,id),d=coefficients(fraction.d,id);if(!p||!d)return null;
    if(d.every(c=>!c.n))return [];
    const r1=roots(p),r2=roots(d);if(!r1||!r2)return null;
    const cuts=[...r1,...r2].sort(compare).filter((r,i,a)=>!i||compare(a[i-1],r)!==0),out=[];
    const ok=x=>{const denominator=at(d,x);if(!denominator.n)return false;const numerator=at(p,x),sign=numerator.n===0n?0:(numerator.n>0n)===(denominator.n>0n)?1:-1;return accepts(sign,relation);};
    for(let i=0;i<=cuts.length;i++){
      const lo=cuts[i-1]||null,hi=cuts[i]||null,sample=lo&&hi?qm(qa(lo,hi),q(1n,2n)):lo?qa(lo,ONE):hi?qa(hi,qn(ONE)):ZERO;
      if(ok(sample))out.push(interval(lo,hi));if(hi&&ok(hi))out.push(interval(hi,hi,true,true));
    }return normalize(out);
  };
  const globals=[];
  for(const condition of conditions){
    let solved=null,fraction=null;
    condition.disposition='residual';
    condition.canonical=JSON.stringify(['predicate',condition.relation,JSON.parse(recordKey(condition.expression)),JSON.parse(recordKey(condition.bound))]);
    const supported=['real','rational','integer','predicate'].includes(condition.relation)||Object.hasOwn(relations,condition.relation);
    if(!supported||condition.boundError){condition.disposition='unsupported';unsupported.push({source:condition.source,reason:condition.boundError||'Неизвестное отношение '+condition.relation});}
    else try{
      if(condition.relation==='integer'){
        const fraction=algebra.expression(condition.expression),constant=algebra.value(fraction);
        condition.canonical=JSON.stringify(['integer',algebra.tree(fraction)]);
        if(constant){const ok=constant.d===1n;condition.disposition=ok?'constant-true':'constant-false';if(!ok)impossible=true;continue;}
        if(unwrap(condition.expression).kind==='variable'&&condition.variables.length===1){variables.get(condition.variables[0]).integer=true;continue;}
      }else if(['real','rational'].includes(condition.relation)){
        condition.canonical=JSON.stringify([condition.relation,algebra.tree(algebra.expression(condition.expression))]);
        if(condition.relation==='rational'&&value(condition.expression))condition.disposition='constant-true';
      }else if(condition.relation==='predicate'){
        condition.canonical=JSON.stringify(['obligation',condition.registryConstraint.predicate]);
      }else {
        fraction=algebra.plus(algebra.expression(condition.expression),algebra.negative(algebra.expression(condition.bound)));const constant=algebra.value(fraction);
        if(constant){const ok=accepts(compare(constant,ZERO),condition.relation);condition.disposition=ok?'constant-true':'constant-false';if(!ok)impossible=true;continue;}
        const proposition={kind:'relation',operator:condition.relation,children:[condition.expression,condition.bound]};
        condition.canonical=JSON.stringify(algebra.singleTree(algebra.form(proposition,null)));
        if(condition.variables.length===1)solved=solve(fraction,condition.relation,condition.variables[0]);
      }
    }catch(error){condition.reason=error.message;if(error.code==='UNDEFINED_EXPRESSION'){condition.disposition='invalid';impossible=true;continue;}}
    if(solved!==null){condition.disposition='solved';const component=variables.get(condition.variables[0]);component.intervals=intersect(component.intervals,solved);if(!component.intervals.length)impossible=true;}
    else if(!condition.variables.length)globals.push(condition.text);
  }
  // Arc consistency over signs selects only branches compatible with the
  // component ranges already declared by fis_data and the current domain laws.
  // Unresolved coupled predicates remain in the proof, never in the component UI.
  const signsAll=[-1,0,1],numericCache=new WeakMap();let projectionChanges=0;
  const exact=n=>{if(!n||typeof n!=='object')return null;if(!numericCache.has(n))numericCache.set(n,value(n));return numericCache.get(n);};
  const cutSigns={[-1]:[interval(null,ZERO)],0:[interval(ZERO,ZERO,true,true)],1:[interval(ZERO,null)]};
  const signature=parts=>parts.map(p=>[p.lo&&p.lo.n+'/'+p.lo.d,p.hi&&p.hi.n+'/'+p.hi.d,p.lc,p.hc].join(':')).join('|');
  const update=(component,parts)=>{
    const next=intersect(component.intervals,parts);if(signature(next)===signature(component.intervals))return;
    component.intervals=next;projectionChanges++;if(!next.length)impossible=true;
  };
  const componentSigns=component=>signsAll.filter(s=>intersect(component.intervals,cutSigns[s]).length);
  const binarySigns=(op,a,b)=>{
    if(op==='/')return b===0?[]:[a*b];if(op==='*')return [a*b];
    if(op==='-')b=-b;
    return a===0?[b]:b===0?[a]:a===b?[a]:signsAll;
  };
  const powerSigns=(s,e)=>{
    if(!e)return signsAll;if(s===0)return e.n>0n?[0]:[];
    if(s<0&&e.d%2n===0n)return [];
    return [s<0&&abs(e.n)%2n===1n?-1:1];
  };
  const lnSigns=argument=>{
    if(euler(toAST(argument)))return [1];
    const constant=exact(argument);if(constant)return constant.n>0n?[compare(constant,ONE)]:[];
    const ids=vars(argument);if(ids.length!==1)return signsAll;
    try{
      const fraction=algebra.plus(algebra.expression(argument),algebra.number(q(-1n))),component=variables.get(ids[0]);
      const solutions=signsAll.map(s=>solve(fraction,{'-1':'<',0:'=',1:'>'}[s],ids[0]));
      if(solutions.some(parts=>parts===null))return signsAll;
      return signsAll.filter((s,i)=>intersect(component.intervals,solutions[i]).length);
    }catch{return signsAll;}
  };
  // A single recursive narrow() can change the intervals between siblings.
  // Cache only within this derivation and the current interval revision.
  let signCache=new WeakMap(),revision=projectionChanges;
  const signs=node=>{
    const n=unwrap(node);
    if(!n||options.referenceProjection)return computeSigns(n);
    if(revision!==projectionChanges){signCache=new WeakMap();revision=projectionChanges;}
    if(!signCache.has(n))signCache.set(n,computeSigns(n));
    return signCache.get(n);
  };
  const computeSigns=n=>{
    n=unwrap(n);if(!n)return signsAll;const constant=exact(n);if(constant)return [compare(constant,ZERO)];
    const cs=n.children||[];
    if(n.kind==='variable')return componentSigns(variables.get(variableInfo(n).id));
    if(n.kind==='unit_atom')return [1];
    if(n.kind==='binod'){
      if(n.operator==='^')return [...new Set(signs(cs[0]).flatMap(s=>powerSigns(s,exact(cs[1]))))];
      if(['+','-','*','/'].includes(n.operator))return [...new Set(signs(cs[0]).flatMap(a=>signs(cs[1]).flatMap(b=>binarySigns(n.operator,a,b))))];
    }
    if(n.kind==='unod'){
      if(['-','−'].includes(n.operator))return signs(cs[0]).map(s=>-s);
      if(n.operator==='+')return signs(cs[0]);
      if(n.operator==='|')return [...new Set(signs(cs[0]).map(Math.abs))];
      if(n.operator==='√')return signs(cs[0]).filter(s=>s>=0);
    }
    if(n.kind==='function'){
      const name=cs.find(c=>c.kind==='function_name')?.value,a=args(n);
      if(name==='sqrt')return signs(a[0]).filter(s=>s>=0);
      if(name==='root'){const degree=exact(a[1]);return degree?.n?[...new Set(signs(a[0]).flatMap(s=>powerSigns(s,qi(degree))))]:signsAll;}
      if(name==='log')return [...new Set(lnSigns(a[0]).flatMap(x=>lnSigns(a[1]).flatMap(b=>binarySigns('/',x,b))))];
      if(name==='exp')return [1];
    }
    return signsAll;
  };
  const narrowLogArgument=(argument,allowed)=>{
    const ids=vars(argument);if(ids.length!==1)return;
    try{
      const fraction=algebra.plus(algebra.expression(argument),algebra.number(q(-1n)));
      const solutions=allowed.map(s=>solve(fraction,{'-1':'<',0:'=',1:'>'}[s],ids[0]));
      if(solutions.every(parts=>parts!==null))update(variables.get(ids[0]),normalize(solutions.flat()));
    }catch{}
  };
  const narrow=(n,allowed)=>{
    n=unwrap(n);if(!n)return;const possible=signs(n).filter(s=>allowed.includes(s));if(!possible.length){impossible=true;return;}
    const cs=n.children||[];
    if(n.kind==='variable'){update(variables.get(variableInfo(n).id),normalize(possible.flatMap(s=>cutSigns[s])));return;}
    if(n.kind==='binod'&&['+','-','*','/'].includes(n.operator)){
      const left=signs(cs[0]),right=signs(cs[1]),pairs=left.flatMap(a=>right.filter(b=>binarySigns(n.operator,a,b).some(s=>possible.includes(s))).map(b=>[a,b]));
      narrow(cs[0],[...new Set(pairs.map(p=>p[0]))]);narrow(cs[1],[...new Set(pairs.map(p=>p[1]))]);return;
    }
    if(n.kind==='binod'&&n.operator==='^'){
      const e=exact(cs[1]);if(e)narrow(cs[0],signs(cs[0]).filter(s=>powerSigns(s,e).some(out=>possible.includes(out))));return;
    }
    if(n.kind==='unod'){
      if(['-','−'].includes(n.operator))narrow(cs[0],possible.map(s=>-s));
      else if(n.operator==='+')narrow(cs[0],possible);
      else if(n.operator==='|')narrow(cs[0],signs(cs[0]).filter(s=>possible.includes(Math.abs(s))));
      else if(n.operator==='√')narrow(cs[0],possible.filter(s=>s>=0));return;
    }
    if(n.kind==='function'){
      const name=cs.find(c=>c.kind==='function_name')?.value,a=args(n);
      if(name==='sqrt')narrow(a[0],possible.filter(s=>s>=0));
      else if(name==='root'){const degree=exact(a[1]);if(degree?.n)narrow(a[0],signs(a[0]).filter(s=>powerSigns(s,qi(degree)).some(out=>possible.includes(out))));}
      else if(name==='log'){
        const pairs=lnSigns(a[0]).flatMap(x=>lnSigns(a[1]).filter(b=>binarySigns('/',x,b).some(s=>possible.includes(s))).map(b=>[x,b]));
        narrowLogArgument(a[0],[...new Set(pairs.map(p=>p[0]))]);narrowLogArgument(a[1],[...new Set(pairs.map(p=>p[1]))]);
      }
    }
  };
  // solve() already intersected the only component with the exact truth
  // set. Later intersections only shrink it. For total polynomials there
  // is neither a second component nor an undefined branch to propagate.
  const polynomial=node=>{
    const n=unwrap(node);
    if(['number','integer','variable'].includes(n?.kind))return true;
    if(n?.kind==='unod'&&['+','-','−'].includes(n.operator))return polynomial(n.children[0]);
    if(n?.kind!=='binod')return false;
    const [a,b]=n.children;
    if(n.operator==='^')return polynomial(a)&&unwrap(b).kind==='number'&&exact(b)?.d===1n&&exact(b).n>0n;
    return ['+','-','*'].includes(n.operator)&&polynomial(a)&&polynomial(b);
  };
  const redundant=c=>!options.referenceProjection&&c.disposition==='solved'&&c.variables.length===1&&
    polynomial(c.expression)&&polynomial(c.bound);
  const projections=conditions.filter(c=>c.variables.length&&!redundant(c)&&Object.hasOwn(relations,c.relation)&&!['invalid','unsupported'].includes(c.disposition)).map(condition=>({condition,expression:exact(condition.bound)?.n===0n?condition.expression:{kind:'binod',operator:'-',children:[condition.expression,condition.bound]},allowed:signsAll.filter(s=>accepts(s,condition.relation))}));
  let projectionRounds=0,converged=false;
  for(;projectionRounds<Math.min(128,6*variables.size+conditions.length+1)&&!impossible;projectionRounds++){
    const before=projectionChanges;for(const p of projections)narrow(p.expression,p.allowed);
    if(projectionChanges===before){converged=true;break;}
  }
  for(const p of projections)if(p.condition.disposition==='residual'&&signs(p.expression).every(s=>p.allowed.includes(s)))p.condition.disposition='component-proved';
  for(const condition of conditions)if(condition.disposition==='residual')for(const id of condition.variables)variables.get(id).residual.push(condition.text);
  const rational=c=>c.d===1n?String(c.n):String(c.n)+'/'+String(c.d);
  const domain=parts=>{
    if(!parts.length)return '∅';if(parts.length===1&&parts[0].lo===null&&parts[0].hi===null)return 'ℝ';
    if(parts.length===2&&parts[0].lo===null&&parts[1].hi===null&&!parts[0].hc&&!parts[1].lc&&same(parts[0].hi,parts[1].lo))return 'ℝ ∖ {'+rational(parts[0].hi)+'}';
    return parts.map(p=>p.lo!==null&&p.hi!==null&&compare(p.lo,p.hi)===0?'{'+rational(p.lo)+'}':(p.lc?'[':'(')+(p.lo===null?'−∞':rational(p.lo))+'; '+(p.hi===null?'+∞':rational(p.hi))+(p.hc?']':')')).join(' ∪ ');
  };
  for(const v of variables.values())if(v.integer){v.intervals=integerIntervals(v.intervals).map(p=>({...p,lo:p.lo?q(BigInt(p.lo.n)):null,hi:p.hi?q(BigInt(p.hi.n)):null}));if(!v.intervals.length)impossible=true;}
  if(!options.skipMathData&&!impossible&&!pending&&!unsupported.length){
    const negative=conditions.filter(c=>c.relation==='predicate'&&c.registryConstraint.predicate[0]==='not');
    const proofDomain={components:[],conditions:conditions.filter(c=>!negative.includes(c)),pending,impossible,unsupported};
    if(negative.some(c=>prove(c.registryConstraint.predicate[1],{...options,registry,domain:proofDomain})===true))
      impossible=true;
  }
  const components=[...variables.values()].map(v=>{
    let set=impossible?'∅':v.integer?(domain(v.intervals)==='ℝ'?'ℤ':'ℤ ∩ '+domain(v.intervals)):domain(v.intervals);
    const dependentExclusions=[];
    const residual=[...new Set(v.residual)],text=impossible||!residual.length?v.label+' ∈ '+set:v.label+' ∈ { '+v.label+' ∈ '+set+' | '+residual.join(' ∧ ')+' }';
    return {id:v.id,label:v.label,symbol:v.label.split(' (')[0],...(v.integer?{integer:true}:{}),domain:set,dependentExclusions,residual,text,intervals:v.intervals.map(p=>({lo:p.lo?{n:String(p.lo.n),d:String(p.lo.d)}:null,hi:p.hi?{n:String(p.hi.n),d:String(p.hi.d)}:null,lc:p.lc,hc:p.hc}))};
  });
  return {components,conditions,globals,impossible,pending,unsupported,complete:!pending&&!unsupported.length,projection:{method:'component-sign-consistency',rounds:projectionRounds,converged}};
}

// Prove D(initial) ⊆ D(current). Historical restrictions remain assumptions
// even when algebraic cancellation broadens the current expression's domain.
// Display strings never participate in the proof.
function solutionRangeMatch(reference,candidate,target=null,options={}){
  const base={id:'solutionRanges',implemented:true,ok:false,status:'unknown'};
  if(!reference||!candidate)return {...base,reason:'Ожидание завершения выражения'};
  try{
    const registry=options.registry||coreRegistry;
    const left=options.initialDomain||deriveRestrictions(reference,registry,options),right=options.candidateDomain||deriveRestrictions(candidate,registry,options);
    const unrestricted=[{lo:null,hi:null,lc:false,hc:false}];
    const ids=[...new Set([...left.components,...right.components].map(c=>c.id))].sort();
    const integerIds=new Set(left.components.filter(c=>c.integer).map(c=>c.id));
    const prepare=analysis=>({
      components:ids.map(id=>{const component=analysis.components.find(c=>c.id===id),intervals=component?.intervals||unrestricted;return {id,label:component?.label||[...left.components,...right.components].find(c=>c.id===id).label,intervals:integerIds.has(id)?integerIntervals(intervals):intervals};}),
      predicates:[...new Set(analysis.conditions.filter(c=>c.disposition==='residual').map(c=>c.canonical))].sort(),
      conditionCount:analysis.conditions.length,
      conditions:analysis.conditions.map(c=>({source:c.source||null,relation:c.relation,disposition:c.disposition,canonical:c.canonical})),
      impossible:analysis.impossible,pending:analysis.pending,unsupported:analysis.unsupported
    });
    const a=prepare(left),b=prepare(right),proof={preparedReference:a,preparedCandidate:b,registryVersion:registry.version||null};
    if(a.pending||b.pending)return {...base,...proof,reason:'Ограничения ещё не завершены'};
    if(a.unsupported.length||b.unsupported.length)return {...base,...proof,reason:'Не удалось проверить все условия области допустимых значений'};
    if(a.impossible||b.impossible){
      // Truth-set comparisons can legitimately match two empty sets. For
      // ordinary history-ODZ preservation an empty domain is not admissible.
      if(options.compareEmptySets&&options.focus==='set-equivalence'){
        const equal=!!a.impossible===!!b.impossible;
        return {...base,...proof,ok:equal,status:equal?'match':'different',
          reason:equal?'Пустые множества истинности совпадают':'Множества истинности различаются: одно пусто'};
      }
      return {...base,...proof,status:'empty',reason:'У выражения нет допустимых значений'};
    }
    const compare=(x,y)=>{const d=BigInt(x.n)*BigInt(y.d)-BigInt(y.n)*BigInt(x.d);return d<0n?-1:d>0n?1:0;};
    const covers=(outer,inner)=>{
      const lo=outer.lo===null||inner.lo!==null&&(compare(outer.lo,inner.lo)<0||compare(outer.lo,inner.lo)===0&&(!inner.lc||outer.lc));
      const hi=outer.hi===null||inner.hi!==null&&(compare(outer.hi,inner.hi)>0||compare(outer.hi,inner.hi)===0&&(!inner.hc||outer.hc));
      return lo&&hi;
    };
    const uncovered=a.components.filter((component,i)=>!component.intervals.every(part=>b.components[i].intervals.some(outer=>covers(outer,part))));
    // Every candidate residual predicate needs an explicit initial assumption.
    // Additional initial conditions may disappear after cancellation.
    const assumptions=new Set(a.conditions.map(c=>c.canonical));
    const unproved=b.predicates.filter(predicate=>!assumptions.has(predicate)&&(options.skipMathData||proveCondition(right.conditions.find(c=>c.canonical===predicate),{...options,registry,domain:left})!==true));
    const inclusion={direction:'reference-subset-candidate',intervalsProved:!uncovered.length,unprovedPredicates:unproved};
    if(!uncovered.length&&!unproved.length){
      const equal=JSON.stringify(a.components)===JSON.stringify(b.components)&&JSON.stringify(a.predicates)===JSON.stringify(b.predicates);
      return {...base,...proof,inclusion,ok:true,status:equal?'match':'included',reason:'Исходная область допустимых значений включена в текущую',mode:b.predicates.length?'intervals-and-predicates':'exact-intervals'};
    }
    // Residual assumptions can shrink the interval projection. A failed
    // interval inclusion alone is a counterexample only without those assumptions.
    if(uncovered.length&&!a.predicates.length)return {...base,...proof,inclusion,status:'different',variables:uncovered.map(c=>c.label),reason:'Текущая область не включает исходную: '+uncovered.map(c=>c.label).join(', ')};
    return {...base,...proof,inclusion,reason:'Включение исходной области в текущую не доказано'};
  }catch(error){return {...base,reason:'Не удалось сравнить области допустимых значений: '+error.message};}
}

// Denominators, even roots and logarithms contribute their component domains.
// The operands are read from the existing semantic AST, never from UI text.
function constructionRestrictions(tree,registry,options={}){
  const algebra=new Algebra({...options,registry}),domains=[],seen=new Set();
  const collect=(subject,root=subject)=>{
    const key=recordKey(root)+'|'+recordKey(subject);if(seen.has(key))return;seen.add(key);
    const conditions=subject?[{expression:structuredClone(subject),relation:'≠',source:'denominator',bound:{kind:'number',children:[{kind:'integer',value:'0',children:[]}]}}]:[];
    const inherited=merge(options.inheritedRestrictions,options.initialSemanticDomain||options.initialDomain,options.originalDomain,{conditions});
    domains.push(physicalRestrictions(root,registry,{...options,inheritedRestrictions:inherited}));
  };
  const visit=n=>{
    if(!n||n.kind==='collection'&&['∨','⊕','⇒','⇔'].includes(n.operator))return;
    const cs=n.children||[];
    if(n.kind==='binod'&&n.operator==='/')collect(cs[1]);
    if(n.kind==='binod'&&n.operator==='^'){
      let exponent=null;try{exponent=algebra.value(algebra.expression(cs[1]));}catch{}
      if(options.onlyDenominators){if(exponent?.n<0n)collect(cs[0],n);}
      else collect(null,n); // Every power is checked by the shared mathematical ODZ interpreter.
    }
    if(n.kind==='function'&&cs.find(c=>c.kind==='function_name')?.value==='root'){
      const args=cs.find(c=>c.kind==='argument_list')?.children||[];let degree=null;
      try{degree=algebra.value(algebra.expression(args[1]));}catch{}
      if(degree?.n<0n)collect(args[0],n);
      else if(!options.onlyDenominators&&degree?.n&&degree.n%2n===0n)collect(null,n);
    }
    if(!options.onlyDenominators&&(n.kind==='unod'&&n.operator==='√'||n.kind==='function'&&['sqrt','log'].includes(cs.find(c=>c.kind==='function_name')?.value)))collect(null,n);
    for(const child of cs)visit(child);
  };visit(tree);
  return {...merge(...domains),occurrenceCount:seen.size};
}
function denominatorRestrictions(tree,registry,options={}){return constructionRestrictions(tree,registry,{...options,onlyDenominators:true});}
function accumulateDomains(reference,candidate,options={}){
  const registry=options.registry||measurementRegistry;
  const derive=(tree,rows,extra={})=>physicalRestrictions(tree,registry,{...options,...extra,quantityRows:rows||[]});
  const original=options.originalDomain||derive(reference,options.referenceRows,{inheritedRestrictions:options.inheritedRestrictions});
  const requirements=constructionRestrictions(candidate,registry,{...options,quantityRows:options.quantityRows||[]});
  const current=derive(candidate,options.quantityRows,{domain:original});
  const compare=(left,right)=>solutionRangeMatch(reference,candidate,options.target,{...options,registry,initialDomain:left,candidateDomain:right});
  const originalKeys=new Set(original.conditions.map(c=>c.canonical));
  const addedConditions=requirements.conditions.filter(c=>!originalKeys.has(c.canonical));
  // The switch applies only to this carriage, never to the canonical AST.
  // Strict mode retains the independent original domain; auto mode restores
  // the v47 construction-restriction accumulation before the comparison.
  const autoODZ=options.autoODZ!==false;
  const accumulated=autoODZ?derive(reference,options.referenceRows,{inheritedRestrictions:merge(original,requirements)}):original;
  let ranges=compare(accumulated,current);
  const before=autoODZ?compare(original,accumulated):ranges;
  // Spelling out a registered constant can introduce its own component.
  // Its intrinsic range is already true even when the source used exp(1).
  const initial=options.firstDomain||original;
  const declarationsOnly=accumulated.conditions.filter(c=>
    c.quantityConstraint?.role==='eulers_number'&&c.expression.valueSubject&&
    !initial.conditions.some(existing=>existing.canonical===c.canonical));
  const intrinsic=declarationsOnly.length?deriveRestrictions(unitTree(),registry,{
    inheritedRestrictions:merge(initial,{conditions:declarationsOnly})
  }):null;
  const first=autoODZ?compare(intrinsic||initial,accumulated):ranges;
  const conditional=autoODZ&&!first.ok;
  // An empty or incomplete admitted domain cannot be used to prove arbitrary
  // steps vacuously. Other tree, dimensional and numeric checks remain intact.
  if(autoODZ&&ranges.ok){
    ranges={...ranges,mode:'auto-component-domains',...(conditional?{
      status:'conditional',conditional:true,
      reason:'АвтоОДЗ: новое конструктивное ограничение принято в рабочую область каретки'
    }:{})};
  }
  const effective=derive(candidate,options.quantityRows,{inheritedRestrictions:accumulated});
  return {original,requirements,accumulated,current,ranges,effective,history:{
    mode:autoODZ?'auto-component-domains':'source-domain-preserved',
    autoODZ,conditional,narrowedThisStep:autoODZ?!before.ok:!ranges.ok,
    addedConditions,candidateAssumptionsCommitted:false
  }};
}

return {
  normalizeIntervals:normalize, empty, merge, declarations, physicalRestrictions, absoluteRange,
  deriveRestrictions, solutionRangeMatch, constructionRestrictions, denominatorRestrictions, accumulateDomains,
  requirements, prove, proveCondition, membershipConditions, explain, primitiveConditions, conditionPredicate, numericPredicate
};
};
