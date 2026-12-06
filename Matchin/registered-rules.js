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
