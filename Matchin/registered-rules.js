'use strict';

const createMatchinRuleMatcher = catalogue => {
  const {key}=matchinAST;
    const substitute=(n,b)=>typeof n==='string'&&n.startsWith('$')?structuredClone(b.get(n)):Array.isArray(n)?n.map((v,i)=>i?substitute(v,b):v):n;
    function flattenOperator(n,operator,out=[]){if(Array.isArray(n)&&n[0]===operator)n.slice(1).forEach(v=>flattenOperator(v,operator,out));else out.push(n);return out;}
    const foldOperator=(operator,terms)=>terms.slice(1).reduce((a,b)=>[operator,a,b],terms[0]);
    function combinations(items,size,start=0,prefix=[],out=[],budget=null){
      if(out.length>=128){if(budget)budget.limited=true;return out;}
      if(prefix.length===size){out.push(prefix.slice());return out;}
      for(let i=start;i<=items.length-(size-prefix.length);i++){prefix.push(i);combinations(items,size,i+1,prefix,out,budget);prefix.pop();if(out.length>=128){if(budget)budget.limited=true;break;}}
      return out;
    }
    function scalarRealSafe(node,context={}){
      const cat=context.mathCatalogue||catalogue(context);
      if(!cat||cat.transformations?.meta?.default_number_domain&&cat.transformations.meta.default_number_domain!=='R')return false;
      const rows=[...(context.initialPhysics?.rows||[]),...(context.comparisonRows||[]),...(context.resolvedCandidateRows||[]),...(context.quantityRows||[])];let safe=true;
      const visit=n=>{if(!Array.isArray(n)||!safe)return;if(n[0]==='atom'){
        try{const identity=JSON.parse(n[1]);if(identity[0]==='var'){
          const row=rows.find(r=>r.symbol===identity[1]||identity[1].startsWith(r.symbol+'〔'));
          const kind=row?.selection?.math_kind?.[0];if(row&&!row.ordinary&&kind&&kind!=='scalar')safe=false;
        }}catch{safe=false;}
        return;
      }n.slice(1).forEach(visit);};visit(node);return safe;
    }
    function matches(pattern,value,bindings=new Map(),budget={work:0,limited:false},context=null,allowAC=true){
      if(++budget.work>10000){budget.limited=true;return [];}
      if(typeof pattern==='string'&&pattern.startsWith('$')){const old=bindings.get(pattern);return old&&key(old)!==key(value)?[]:[new Map([...bindings,[pattern,value]])];}
      if(!Array.isArray(pattern)||!Array.isArray(value)||pattern[0]!==value[0])return [];
      if(['int','rat','atom'].includes(pattern[0]))return key(pattern)===key(value)?[bindings]:[];
      const cat=context?.mathCatalogue||catalogue(context||{}),op=pattern[0],properties=cat?.operatorLaws?.properties?.[op]||[];
      if(allowAC&&cat?.patternMatching?.mode==='associative_commutative'&&properties.includes('associative')&&scalarRealSafe(value,context)){
        const pTerms=flattenOperator(pattern,op),vTerms=flattenOperator(value,op),commutative=properties.includes('commutative');
        if(vTerms.length>=pTerms.length){
          const results=[];
          const assign=(index,remaining,current)=>{
            if(results.length>=32||budget.work>10000)return;
            if(index===pTerms.length){if(!remaining.length)results.push(current);return;}
            const minRemain=pTerms.length-index-1,maxSize=remaining.length-minRemain;
            for(let size=1;size<=maxSize&&results.length<32;size++){
              const picks=commutative?combinations(remaining,size,0,[],[],budget):[Array.from({length:size},(_,i)=>i)];
              for(const pick of picks){if(++budget.work>10000||results.length>=32)break;
                const selected=pick.map(i=>remaining[i]),rest=remaining.filter((_,i)=>!pick.includes(i));
                let terms=selected.map(i=>vTerms[i]);if(commutative)terms.sort((a,b)=>key(a).localeCompare(key(b)));
                const candidate=terms.length===1?terms[0]:foldOperator(op,terms);
                const variants=matches(pTerms[index],candidate,current,budget,context,false);
                for(const variant of variants)assign(index+1,rest,variant);
              }
            }
          };
          assign(0,vTerms.map((_,i)=>i),bindings);if(results.length>=32)budget.limited=true;if(results.length)return results;
        }
      }
      // Every non-AC operator keeps its declared AST arity and operand order.
      if(pattern.length!==value.length)return [];
      let variants=[bindings];
      for(let i=1;i<pattern.length;i++){
        variants=variants.flatMap(b=>matches(pattern[i],value[i],b,budget,context)).slice(0,32);
        if(variants.length>=32)budget.limited=true;
        if(!variants.length)break;
      }
      return variants.slice(0,32);
    }
  return {matches,substitute,scalarRealSafe,flattenOperator,foldOperator,combinations};
};

// Applies registered rewrites with guards from the same ODZ engine as history.
const createMatchinRuleExecutor = ({catalogue, algebra, syntax, matcher, domain, read}) => {
  const {key,I,aliases,relations,statement,conditionToPredicate}=matchinAST;
  const {toAST,fromAST,numeric,constant}=syntax;
  const {matches,substitute,scalarRealSafe,flattenOperator,foldOperator,combinations}=matcher;
  const {empty,requirements,prove,proveCondition,membershipConditions,explain,primitiveConditions,conditionPredicate,numericPredicate}=domain;
    function fromAlgebra(n){
      const op=n[0];if(op==='num')return n[2]==='1'?I(n[1]):['rat',n[1],n[2]];
      if(op==='var'||op==='unit')return ['atom',key(n)];
      if(op==='pow'&&n[2]?.[0]==='num'&&n[2][1]==='1'&&n[2][2]==='2')return ['sqrt',fromAlgebra(n[1])];
      if(op==='function:log')return ['log',fromAlgebra(n[2]),fromAlgebra(n[1])];
      if(op.startsWith('function:'))return [aliases[op.slice(9)]||op.slice(9),...n.slice(1).map(fromAlgebra)];
      if(['add','mul'].includes(op)){
        let values=n.slice(1).map(fromAlgebra);
        if(op==='mul'&&values[0]?.[0]==='int'&&values[0][1]==='-1')return ['neg',values.slice(1).reduce((a,b)=>['mul',a,b])];
        return values.reduce((a,b)=>[op,a,b]);
      }
      if(op==='unary:prefix:−'||op==='unary:prefix:-')return ['neg',fromAlgebra(n[1])];
      return [op,...n.slice(1).map(fromAlgebra)];
    }
    function canonical(n,options){
      if(['atom','int','rat'].includes(n[0]))return n;
      const node=[n[0],...n.slice(1).map(x=>Array.isArray(x)?canonical(x,options):x)],v=numeric(node);
      if(v)return v.d===1n?I(v.n):['rat',String(v.n),String(v.d)];
      if(Object.hasOwn(relations,node[0])||node[0]==='call')return node;
      try{const a=algebra(options);return fromAlgebra(a.tree(a.expression(fromAST(node))));}catch{return node;}
    }
    const logContractions = new Set(['L010','L011','L012','L018']);
    const scalarContexts = new Set(['add','sub','mul','div','pow','neg','abs']);
    const hasLog = node => Array.isArray(node) && (node[0]==='log' || node.slice(1).some(hasLog));
    const establishedGuards = (rule,binding,context) => {
      const guards = rule.guards.map(guard => substitute(guard,binding));
      return guards.every(guard => prove(guard,context) === true) ? guards : null;
    };

    // Preserve authored log structure through the directed pass. Canonical
    // arithmetic joins the two results afterwards, including exact arguments.
    function logarithmicForm(input,context,rules) {
      const steps = [];
      let visited = 0;
      const maxSteps = Math.min(24,context.mathCatalogue.limits.max_transitions,context.mathCatalogue.limits.max_depth);
      function visit(node,path=[]) {
        if (++visited > 160) throw Error('log-form-budget');
        if (!Array.isArray(node) || !hasLog(node)) return node;
        let current = node.map((child,index) => index ? visit(child,[...path,index]) : child);
        // With a nonzero exact denominator, division is multiplication by a
        // rational. Keep symbolic quotients in their original representation.
        if (current[0] === 'div' && current[1][0]==='log') {
          const divisor = numeric(current[2]);
          if (divisor?.n) {
            const reciprocal = matchinRationals.q(divisor.d,divisor.n);
            current = ['mul',['rat',String(reciprocal.n),String(reciprocal.d)],current[1]];
          }
        }
        for (const {rule,reverse,pattern,result} of rules) {
          if (current[0] !== pattern[0]) continue;
          const budget = {work:0,limited:false};
          for (const binding of matches(pattern,current,new Map(),budget,context)) {
            const guards = establishedGuards(rule,binding,context);
            if (!guards) continue;
            const next = substitute(result,binding);
            if (steps.length >= maxSteps) throw Error('log-form-budget');
            steps.push({rule:rule.id,orientation:reverse?'reverse':'forward',path,input:current,output:next,guards});
            // A powered base disappears at each application of L019. Its
            // quotient can then use the same coefficient route as user input.
            return (rule.legacy_id??rule.id) === 'L019' ? visit(next,path) : next;
          }
        }
        return current;
      }
      try { return {tree:visit(input),steps}; }
      catch { return null; }
    }

    // One explicit identity may occur several times before terms are collected.
    // Keep manual identities out of the automatic rewrite graph. Compare the
    // entire result, on the original domain, with each submitted endpoint.
    function contextualIdentity(left,right,context){
      const cat=context.mathCatalogue;
      const contains=n=>Array.isArray(n)&&(['sin','cos','tan','cot'].includes(n[0])||n.slice(1).some(contains));
      if(!contains(left)&&!contains(right)||!scalarRealSafe(left,context)||!scalarRealSafe(right,context))return null;
      const rules=[...cat.automatic,...cat.manual].filter(r=>r.family==='trigonometry'&&r.connection==='equivalence');
      const budget={work:0,limited:false};
      let transitions=0;
      for(const [side,input,goal] of [['left',left,right],['right',right,left]]){

        for(const rule of rules){
          const steps=[];
          function visit(node,path){
            if(!Array.isArray(node)||budget.limited)return node;
            if(node[0]===rule.lhs[0]){
              for(const binding of matches(rule.lhs,node,new Map(),budget,context)){
                if(++transitions>cat.limits.max_transitions){budget.limited=true;return node;}
                const guards=rule.guards.map(p=>substitute(p,binding));
                if(!guards.every(p=>prove(p,context)===true))continue;
                steps.push({path,guards});
                return substitute(rule.rhs,binding);
              }
            }
            return scalarContexts.has(node[0])?node.map((v,i)=>i?visit(v,[...path,i]):v):node;
          }
          const result=visit(input,[]);
          if(budget.limited)return null;
          if(!steps.length||steps.length+1>cat.limits.max_states)continue;
          try{
            const engine=algebra(context);
            const [a,b]=engine.pairTrees(engine.form(fromAST(result)),engine.form(fromAST(goal)));
            if(key(a)===key(b))return {side,rule:rule.id,steps,transitions};
          }catch{ /* Unsupported or over budget. Continue with the ordinary search. */ }
        }
      }
      return null;
    }

    function compareLogarithms(left,right,context,fingerprint) {
      if ((!hasLog(left) && !hasLog(right)) || !scalarRealSafe(left,context) || !scalarRealSafe(right,context)) return null;
      const cat = context.mathCatalogue;
      const automatic = cat.automatic.filter(rule => rule.family === 'logarithms' && rule.connection === 'equivalence');
      const directed = automatic.filter(rule => logContractions.has(rule.legacy_id??rule.id) || (rule.legacy_id??rule.id) === 'L019').map(rule => {
        const reverse = logContractions.has(rule.legacy_id??rule.id);
        return {rule,reverse,pattern:reverse?rule.rhs:rule.lhs,result:reverse?rule.lhs:rule.rhs};
      });
      const tryMatch = (pattern,tree,binding=new Map()) => matches(pattern,tree,binding,{work:0,limited:false},context);
      const exactPower = automatic.find(rule => (rule.legacy_id??rule.id) === 'L014');
      const baseChange = cat.manual.find(rule => (rule.legacy_id??rule.id) === 'L017' && rule.connection === 'equivalence');
      // A supplied exact exponent can witness L014 even when the argument is
      // already evaluated. Match it locally and verify the whole expression.
      function evaluatePower(from,to,path) {
        if (!exactPower || from[0] !== 'log' || !numeric(to)) return null;
        const [binding] = tryMatch(exactPower.rhs,to).flatMap(binding => tryMatch(exactPower.lhs[1],from[1],binding));
        if (!binding) return null;
        const witness = substitute(exactPower.lhs,binding);
        if (fingerprint(witness) !== fingerprint(from)) return null;
        const guards = establishedGuards(exactPower,binding,context);
        if (!guards) return null;
        return {rule:exactPower.id,orientation:'forward',path,input:from,witness,output:to,guards};
      }
      function expandNumericQuotient(from,to,path) {
        for (const binding of tryMatch(baseChange.lhs,from)) {
          for (const bound of tryMatch(baseChange.rhs[2],to[2],binding)) {
            const guards = establishedGuards(baseChange,bound,context);
            if (!guards) continue;
            const expanded = substitute(baseChange.rhs,bound);
            const numerator = evaluatePower(expanded[1],to[1],[...path,1]);
            if (!numerator) continue;
            return {
              tree:[expanded[0],numerator.output,expanded[2]],
              steps:[{rule:baseChange.id,orientation:'forward',path,input:from,output:expanded,guards},numerator]
            };
          }
        }
        return null;
      }
      function evaluateLocal(form,opposite) {
        if (!exactPower) return form;
        const steps = form.steps.slice();
        const maxSteps = Math.min(24,cat.limits.max_depth,cat.limits.max_transitions,cat.limits.max_states-2);
        let visited = 0;
        function visit(from,to,path) {
          if (!Array.isArray(from) || !Array.isArray(to) || !hasLog(from)) return from;
          if (++visited > 160) throw Error('local-numeric-budget');
          const evaluated = evaluatePower(from,to,path);
          if (evaluated && steps.length < maxSteps) {
            steps.push(evaluated);
            return evaluated.output;
          }
          // A quotient supplies the new base through its unchanged denominator.
          // Expand the registered change of base only with a local numeric witness.
          if (baseChange && to[0] === 'div' && numeric(to[1])) {
            if (from[0] === 'log' && steps.length+2 <= maxSteps) {
              const next = expandNumericQuotient(from,to,path);
              if (next) { steps.push(...next.steps); return next.tree; }
            }
            // Both written bases can be compared through the same logarithm.
            if (from[0] === 'div' && steps.length+3 <= maxSteps) {
              for (const binding of tryMatch(baseChange.rhs,from)) {
                const guards = establishedGuards(baseChange,binding,context);
                if (!guards) continue;
                const original = substitute(baseChange.lhs,binding);
                const next = expandNumericQuotient(original,to,path);
                if (!next) continue;
                steps.push({rule:baseChange.id,orientation:'reverse',path,input:from,output:original,guards},...next.steps);
                return next.tree;
              }
            }
          }
          if (from[0] !== to[0] || from.length !== to.length || !scalarContexts.has(from[0])) return from;
          return from.map((child,index) => index ? visit(child,to[index],[...path,index]) : child);
        }
        try { return {tree:visit(form.tree,opposite.tree,[]),steps}; }
        catch { return form; }
      }
      const a = logarithmicForm(left,context,directed), b = logarithmicForm(right,context,directed);
      const agree = (x,y) => (x.steps.length || y.steps.length) && fingerprint(x.tree) === fingerprint(y.tree);
      if (a && b && agree(a,b)) return {left:a,right:b};
      // Two different change-of-base quotients can share the same source.
      // Check each denominator and base independently before comparing.
      if(baseChange && left[0]==='div' && right[0]==='div'){
        const collapse=input=>tryMatch(baseChange.rhs,input).flatMap(binding=>{
          const guards=establishedGuards(baseChange,binding,context);
          if(!guards)return [];
          const tree=substitute(baseChange.lhs,binding);
          return [{tree,steps:[{rule:baseChange.id,orientation:'reverse',path:[],input,output:tree,guards}]}];
        });
        const targets=collapse(right);
        for(const x of collapse(left))for(const y of targets)if(agree(x,y))return {left:x,right:y};
      }
      // These explicit rules still require both endpoints. Try either endpoint
      // as their authored input, with exact arithmetic for the powered base.
      for (const rule of cat.manual.filter(rule => rule.family === 'logarithms' && rule.connection === 'equivalence')) {
        for (const [from,to,side] of [[left,right,'left'],[right,left,'right']]) {
          for (const first of tryMatch(rule.lhs,from)) {
            const bindings = (rule.legacy_id??rule.id) === 'L020' ? [first] : tryMatch(rule.rhs,to,first);
            for (const binding of bindings) {
              const result = substitute(rule.rhs,binding);
              if ((rule.legacy_id??rule.id) === 'L020' && fingerprint(result) !== fingerprint(to)) continue;
              const guards = establishedGuards(rule,binding,context);
              if (!guards) continue;
              const step = {rule:rule.id,orientation:'forward',path:[],input:from,output:result,guards};
              const forms = {left:{tree:to,steps:[]},right:{tree:to,steps:[]}};
              forms[side] = {tree:result,steps:[step]};
              return forms;
            }
          }
        }
      }
      if (a && b) {
        const x = evaluateLocal(a,b), y = evaluateLocal(b,x);
        if (agree(x,y)) return {left:x,right:y};
      }
      return null;
    }
    function compareReverseEndpoint(reference,candidate,context,fingerprint) {
      const cat = context.mathCatalogue;
      if (cat.limits.max_states < 2 || cat.limits.max_transitions < 1) return null;
      const rules = cat.automatic.filter(rule => rule.connection === 'equivalence' && rule.lhs[0] === candidate[0]);
      if (!rules.length || !scalarRealSafe(reference,context) || !scalarRealSafe(candidate,context)) return null;
      let expected;
      for (const rule of rules) {
        const budget = {work:0,limited:false};
        for (const binding of matches(rule.lhs,candidate,new Map(),budget,context)) {
          const output = substitute(rule.rhs,binding);
          expected ??= fingerprint(reference);
          if (fingerprint(output) !== expected) continue;
          const guards = establishedGuards(rule,binding,context);
          if (guards) return {rule:rule.id,input:candidate,output,guards,side:'candidate'};
        }
      }
      return null;
    }
    function compare(reference,candidate,target,options={}){
      const cat=catalogue(options),base={id:'trees',implemented:true,ok:false,status:'unknown',mode:'math-registry'};if(!cat)return {...base,reason:'math_data ещё не загружен'};
      const context={...options,domain:options.initialDomain||empty(),mathCatalogue:cat};
      if(context.domain.impossible||context.domain.pending||context.domain.unsupported?.length)return {...base,reason:'Исходная область нормализации пуста или ещё не установлена'};
      const proof={source_revision:cat.source.revision,strategies:cat.transformations.normalization_strategies.map(r=>r.id),rule_ids:[],guards:[],unknown_guards:[],autoODZ_guards:[],states:0,transitions:0,limited:false,domain_key:key((context.domain.conditions||[]).map(c=>c.canonical).sort())};
      const directA=toAST(reference),directB=toAST(candidate);
      const match=(pattern,value,bindings=new Map())=>{const budget={work:0,limited:false},found=matches(pattern,value,bindings,budget,context);if(budget.limited)proof.limited=true;return found;};
      const proveRuleGuard=p=>{
        const original=prove(p,context);
        if(original!==null||options.autoODZ===false||!options.candidateDomain||MatchinNumericInference.containsMembership(p))return original;
        const narrowed=prove(p,{...context,domain:options.candidateDomain});
        if(narrowed===true){if(!proof.autoODZ_guards.some(existing=>key(existing)===key(p)))proof.autoODZ_guards.push(p);return true;}
        return original;
      };
      for(const rule of cat.manual)for(const first of match(rule.lhs,directA))for(const binding of match(rule.rhs,directB,first)){
        const guards=(rule.guards||[]).map(p=>substitute(p,binding));if(guards.every(p=>proveRuleGuard(p)===true))return {...base,ok:true,status:'match',reason:'Явное преобразование подтверждено math_data',proof:{...proof,manual:true,rule_ids:[rule.id],guards}};
      }
      const fingerprint=n=>{try{const a=algebra(options);return key(a.singleTree(a.form(fromAST(n),target)));}catch{return key(n);}};
      const identity=contextualIdentity(directA,directB,context);
      if(identity){
        proof.contextualIdentity=identity;
        proof.rule_ids=[identity.rule];
        proof.guards=identity.steps.flatMap(step=>step.guards);
        proof.transitions=identity.transitions;
        proof.states=identity.steps.length+1;
        return {...base,ok:true,status:'match',reason:'Подтверждено тождество внутри выражения на исходной ОДЗ',proof};
      }
      const logForms = compareLogarithms(directA,directB,context,fingerprint);
      if (logForms) {
        const steps = [...logForms.left.steps,...logForms.right.steps];
        if (steps.length <= cat.limits.max_transitions && steps.length+2 <= cat.limits.max_states) {
          proof.logarithmicForms = logForms;
          proof.rule_ids = [...new Set(steps.map(step => step.rule))];
          proof.guards = steps.flatMap(step => step.guards);
          proof.transitions = steps.length;
          proof.states = steps.length+2;
          return {...base,ok:true,status:'match',reason:'Совпали формы после обратимых логарифмических преобразований',proof};
        }
      }
      // Evaluate a registered guarded whole-relation rewrite before generic
      // graph exploration. This is the same rule, same canonical fingerprint,
      // and same domain prover as the normal graph; it is not an independent
      // physical-law or numeric-verdict route. Avoid a traversal budget being
      // consumed by unrelated scalar identities before a direct proof is tried.
      const expected=fingerprint(canonical(directB,options));
      for(const rule of cat.automatic)for(const binding of match(rule.lhs,directA)){
        const guards=(rule.guards||[]).map(p=>substitute(p,binding)),checks=guards.map(proveRuleGuard);
        if(!checks.every(v=>v===true)){
          if(checks.includes(null)&&proof.unknown_guards.length<64)proof.unknown_guards.push({rule_id:rule.id,guards,results:checks});
          continue;
        }
        const next=canonical(substitute(rule.rhs,binding),options);
        if(fingerprint(next)===expected){
          proof.rule_ids=[rule.id];proof.guards=guards;proof.transitions=1;proof.states=2;
          return {...base,ok:true,status:'match',reason:proof.autoODZ_guards.length?'Зарегистрированное преобразование подтверждено после сужения Авто-ОДЗ':'Зарегистрированное преобразование подтверждено на переданной рабочей ОДЗ',proof};
        }
      }
      const reverse = compareReverseEndpoint(directA,directB,context,fingerprint);
      if (reverse) {
        proof.rule_ids = [reverse.rule];
        proof.guards = reverse.guards;
        proof.endpointRewrite = reverse;
        proof.states = 2;
        proof.transitions = 1;
        return {...base,ok:true,status:'match',reason:'Целевая запись приведена к исходной зарегистрированным равносильным правилом',proof};
      }
      const queue=[],seen=[new Map(),new Map()],limits=cat.limits;
      const add=(node,side,path=[],guards=[],depth=0)=>{
        const normalized=canonical(node,options),id=fingerprint(normalized);if(seen[side].has(id))return null;
        const record={node:normalized,side,path,guards,depth};seen[side].set(id,record);proof.states++;
        const opposite=seen[1-side].get(id);if(opposite){proof.rule_ids=[...new Set([...path,...opposite.path])];proof.guards=[...guards,...opposite.guards];return {...base,ok:true,status:'match',reason:'Деревья совпали после преобразований math_data',proof};}
        queue.push(record);return null;
      };
      let result=add(directA,0)||add(directB,1);if(result)return result;
      const rewrite=(root,path,replacement)=>!path.length?replacement:root.map((c,i)=>i===path[0]?rewrite(c,path.slice(1),replacement):c);
      for(let cursor=0;cursor<queue.length;cursor++){
        const state=queue[cursor];if(state.depth>=limits.max_depth){proof.limited=true;continue;}
        const positions=[];const walk=(n,path=[])=>{if(!Array.isArray(n)||['atom','int','rat'].includes(n[0]))return;positions.push([n,path]);n.slice(1).forEach((c,i)=>{if(Array.isArray(c))walk(c,[...path,i+1]);});};walk(state.node);
        for(const [node,path] of positions)for(const rule of cat.automatic){
          const candidates=[{node,remaining:[]}],laws=cat.operatorLaws?.properties?.[node[0]]||[];
          if(rule.lhs[0]===node[0]&&laws.includes('associative')&&laws.includes('commutative')&&scalarRealSafe(node,context)){
            const terms=flattenOperator(node,node[0]),minimum=flattenOperator(rule.lhs,node[0]).length,subsetBudget={work:0,limited:false};
            if(terms.length>minimum)for(let size=minimum;size<terms.length&&candidates.length<128;size++){
              for(const indices of combinations(terms.map((_,i)=>i),size,0,[],[],subsetBudget)){
                if(candidates.length>=128){proof.limited=true;break;}
                const selected=new Set(indices),picked=indices.map(i=>terms[i]);
                candidates.push({node:picked.length===1?picked[0]:foldOperator(node[0],picked),remaining:terms.filter((_,i)=>!selected.has(i))});
              }
            }
            if(subsetBudget.limited)proof.limited=true;
          }
          for(const piece of candidates)for(const binding of match(rule.lhs,piece.node)){
          if(++proof.transitions>limits.max_transitions||proof.states>=limits.max_states){proof.limited=true;return {...base,reason:'Достигнут предел нормализации math_data',proof};}
          const guards=(rule.guards||[]).map(p=>substitute(p,binding)),checks=guards.map(proveRuleGuard);
          if(!checks.every(v=>v===true)){if(checks.includes(null)&&proof.unknown_guards.length<64)proof.unknown_guards.push({rule_id:rule.id,guards});continue;}
          let replacement=substitute(rule.rhs,binding);for(const rest of piece.remaining)replacement=[node[0],replacement,rest];
          const next=rewrite(state.node,path,replacement);result=add(next,state.side,[...state.path,rule.id],[...state.guards,...guards],state.depth+1);if(result)return result;
          }
        }
      }
      return {...base,status:proof.limited||proof.unknown_guards.length?'unknown':'different',reason:proof.unknown_guards.length?'Условия преобразований math_data не доказаны':'math_data не установил эквивалентность',proof};
    }
    function statementPredicate(node){
      if(node[0]==='membership'&&node[1]!=='named'){
        const [,mode,,,includeEnd,count,...items]=node,includeStart=node[3];
        const values=items.slice(0,count),members=items.slice(count);
        if(mode==='interval'&&members.length===2){
          return ['and',...values.flatMap(value=>[
            [includeStart?'ge':'gt',value,members[0]], [includeEnd?'le':'lt',value,members[1]]
          ])];
        }
        if(mode==='enumeration'&&members.length){
          return ['and',...values.map(value=>['or',...members.map(member=>['eq',value,member])])];
        }
        throw Error('Не поддержано множество в логическом выводе');
      }
      if(node[0]?.startsWith('logic:')){
        return conditionToPredicate(node,statementPredicate);
      }
      return conditionToPredicate(node);
    }
    function* scalarRewrites(node,context,tick,cut){
      const cat=catalogue(context);
      if(!cat||!scalarRealSafe(node,context))return;
      function* visit(n,path){
        if(!Array.isArray(n)||['atom','int','rat'].includes(n[0]))return;
        for(const rule of cat.automatic){
          if(rule.kind==='statement'||rule.lhs[0]!==n[0])continue;
          tick();
          const budget={work:0,limited:false};
          const bindings=matches(rule.lhs,n,new Map(),budget,context);
          if(budget.limited)cut('scalar-matcher');
          for(const binding of bindings){
            const guards=rule.guards.map(guard=>substitute(guard,binding));
            if(!guards.every(guard=>prove(guard,context)===true))continue;
            yield {replacement:substitute(rule.rhs,binding),rule:rule.id,path,guards};
          }
        }
        for(const [index,child] of n.entries())if(index&&Array.isArray(child))yield* visit(child,[...path,index]);
      }
      yield* visit(node,[]);
    }
    const logic=Object.freeze({
      statement, predicate:statementPredicate, conditionPredicate, primitiveConditions, scalarRewrites,
      match:matches, bind:substitute, canonical, exact:numericPredicate, scalarSafe:scalarRealSafe,
      read
    });
    return {toAST,fromAST,requirements,constant,prove,proveCondition,compare,membershipConditions,explain,logic};
};

function familyCertificate(trees,syntax,algebra,law){
  const Q=matchinRationals,{q,qa,qm,qn,qi,sameQ,ZERO}=Q;
  const fail=()=>{throw Error('outside structural law');};
  function address(t){
    if(t[0]!=='atom')fail();
    const [kind,name,index]=JSON.parse(t[1]);
    if(kind!=='var'||!Array.isArray(index))fail();
    return {name,key:JSON.stringify(index),indexed:!!index.length};
  }
  function scalar(t){
    const value=syntax.numeric(t);
    if(!value)fail();
    return q(value.n,value.d);
  }
  // Rational + rational * sqrt(r), with a single shared real radicand.
  function pairValues(values){
    let r=null;
    const add=([a,b],[c,d])=>[qa(a,c),qa(b,d)];
    const mul=([a,b],[c,d])=>[qa(qm(a,c),qm(qm(b,d),r||ZERO)),qa(qm(a,d),qm(b,c))];
    function read(t){
      const [op,l,h]=t;
      if(op==='neg')return read(l).map(qn);
      if(op==='add'||op==='sub')return add(read(l),op==='sub'?read(h).map(qn):read(h));
      if(op==='mul')return mul(read(l),read(h));
      if(op==='div')return read(l).map(x=>qm(x,qi(scalar(h))));
      const exact=syntax.numeric(t);
      if(exact)return [exact,ZERO];
      if(op!=='sqrt')fail();
      const next=scalar(l);
      if(next.n<0n||r&&!sameQ(next,r))fail();
      r=next;
      return [ZERO,Q.ONE];
    }
    const args=values.map(read);
    return law.invariants.map(({operator})=>{
      const [v,surd]=({add,mul})[operator](...args);
      if(surd.n)fail();
      return v;
    });
  }
  function describe(tree){
    const t=syntax.toAST(tree);
    if(t[0]==='eq'){
      // Reject variable denominators even if algebra could cancel them.
      function polynomial(n){
        if(n[0]==='atom'){if(address(n).indexed)fail();return;}
        if(['int','rat'].includes(n[0]))return;
        if(n[0]==='div'){qi(scalar(n[2]));return polynomial(n[1]);}
        if(n[0]==='pow'&&n[2][0]==='int'&&['1','2'].includes(n[2][1]))return polynomial(n[1]);
        if(!['add','sub','mul','neg'].includes(n[0]))fail();
        n.slice(1).forEach(polynomial);
      }
      t.slice(1).forEach(polynomial);
      const A=new algebra.Algebra({maxTerms:32,maxWork:5000});
      const f=A.expression(syntax.fromAST(['sub',t[1],t[2]]));
      if(A.atoms.size!==1||!A.isOne(f.d))fail();
      const name=address(['atom',[...A.atoms.keys()][0]]).name;
      const coefficients={a:ZERO,b:ZERO,c:ZERO};
      for(const {powers,c} of f.p.values()){
        const degree=powers[0]?.[1]||0;
        if(degree>2)fail();
        coefficients['cba'[degree]]=c;
      }
      if(!law.guards.every(([,test])=>test(coefficients,Q)))fail();
      const values=law.invariants.map(({coefficient,negative})=>qm(negative?qn(coefficients[coefficient]):coefficients[coefficient],qi(coefficients.a)));
      return {name,kind:'quadratic',values};
    }
    if(!['logic:∧','logic:∨'].includes(t[0])||t.length!==3)fail();
    const rows=t.slice(1).map(row=>{
      if(row[0]!=='eq')fail();
      return syntax.numeric(row[1])?[row[2],row[1]]:row.slice(1);
    });
    if(rows.every(([lhs])=>lhs[0]==='atom')){
      const [a,b]=rows.map(([lhs])=>address(lhs)),indexed=t[0]==='logic:∧';
      if(a.name!==b.name||a.indexed!==indexed||b.indexed!==indexed||indexed&&a.key===b.key)fail();
      return {name:a.name,keys:indexed?JSON.stringify([a.key,b.key].sort()):null,kind:indexed?'pair':'alternatives',values:pairValues(rows.map(row=>row[1]))};
    }
    if(t[0]!=='logic:∧')fail();
    let name,keys;
    const values=law.invariants.map(({operator})=>{
      const [lhs,rhs]=rows.find(([lhs])=>lhs[0]===operator)||fail();
      const [a,b]=lhs.slice(1).map(address);
      const ids=JSON.stringify([a.key,b.key].sort());
      if(!a.indexed||!b.indexed||a.key===b.key||a.name!==b.name||name&&name!==a.name||keys&&keys!==ids)fail();
      name=a.name;keys=ids;
      return scalar(rhs);
    });
    return {name,keys,kind:'system',values};
  }
  try{
    const forms=trees.map(describe),[source,left,right]=forms;
    if(new Set(forms.map(f=>f.keys).filter(Boolean)).size>1)return null;
    // Standalone assignments to family members have no root semantics.
    if(!forms.some(f=>['quadratic','system'].includes(f.kind)))return null;
    if(left.kind===right.kind&&left.kind!=='pair')return null;
    if(!forms.every(f=>f.name===source.name))return null;
    if(!forms.every(f=>f.values.every((v,i)=>sameQ(v,source.values[i])))){
      // The exact system describes the complete pair. Searching for unrelated
      // logical consequences cannot repair an incorrect sum or product.
      if(source.kind==='quadratic'&&left.kind==='quadratic'&&right.kind==='system'&&
         left.values.every((v,i)=>sameQ(v,source.values[i])))
        return {rule:law.id,mismatch:true,expected:source.values.map(v=>v.n+'/'+v.d),actual:right.values.map(v=>v.n+'/'+v.d)};
      return null;
    }
    return {rule:law.id,family:source.name,from:left.kind,to:right.kind,
      invariants:source.values.map(v=>String(v.n)+'/'+String(v.d)),conditions:law.conditions};
  }catch{return null;}
}
