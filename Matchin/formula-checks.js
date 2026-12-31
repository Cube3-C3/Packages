'use strict';

// The school registry owns the notation and the bindings. Keep the parsed
// trees detached from both the editable blocks and the semantic projections.
const createMatchinFormulaChecks = ({physics,algebra,mathRuntime}) => {
  const {variableSymbol}=physics.structural;
  const {unwrap,treeMatch}=algebra;
  const cache=new WeakMap();
  const spelling=s=>physics.canonicalSymbol(s).replace(/^vec\((.+)\)$/u,'$1').replace(/_+$/u,'').replace(/_\[([^,\]]+)\]/gu,'_$1');
  const constant=c=>/^[CM]\d+$/.test(c.ref_id);
  const componentKey=c=>spelling(c.symbol);
  const acceptsRole=(c,role)=>!role||role.quantity_id===c.ref_id&&(!c.usage_id||role.name_id===c.usage_id);
  function catalogueForms(catalogue){
    if(cache.has(catalogue))return cache.get(catalogue);
    const forms=[];
    for(const law of catalogue.physicalLaws){
      for(const form of [law,...(law.forms?.variants||[])]){
        const id=form===law?'source':form.id;
        const components=form.components||law.components;
        const size=form.lines?.length||1;
        let parsed;
        for(let i=0;i<size;i++){
          const parts=size===1?components:components.filter(c=>c.line===i+1);
          forms.push({id:law.law_id+'/'+id+(size>1?'#'+(i+1):''),domain:law.domain,components:parts,
            tree(){
              parsed??=physics.readPhysicalForm(law.law_id,id,catalogue).trees;
              return parsed[i];
            }});
        }
      }
    }
    cache.set(catalogue,forms);
    return forms;
  }
  function variables(tree){
    const map=new Map();
    function visit(n){
      if(n.kind==='variable')map.set(variableSymbol(n),n);
      else for(const child of n.children||[])visit(child);
    }
    visit(tree);
    return map;
  }
  function replace(tree,bindings){
    if(tree.kind==='variable')return bindings.get(variableSymbol(tree))||tree;
    return {...tree,children:(tree.children||[]).map(child=>replace(child,bindings))};
  }
  function context(rows,catalogue){
    const roles=new Map(),domains=rows[0]?.context?.domains||[];
    for(const row of rows){
      if(row.kind!=='variable'||row.ordinary)continue;
      if(row.selection?.quantity_id)roles.set(spelling(row.symbol),row.selection);
    }
    if(!roles.size||rows[0]?.context?.role==='arithmetic-algebra')return null;
    const allowed=new Set(catalogue.domainRecords.filter(r=>r.path.some(d=>domains.includes(d))).map(r=>r.id));
    const forms=catalogueForms(catalogue).filter(f=>!domains.length||allowed.has(f.domain)||domains.includes(f.domain));
    const compatible=c=>acceptsRole(c,roles.get(componentKey(c)));
    return {forms,compatible,roles};
  }
  // An isolated output is the only orientation we can substitute without
  // solving an equation or choosing a sign. Never drop an index or a vector.
  function definition(form,name){
    const tree=form.tree(),lhs=unwrap(tree?.children[0]);
    if(tree?.operator!=='='||lhs?.kind!=='variable'||variableSymbol(lhs)!==name)return null;
    const rhs=unwrap(tree.children[1]);
    return variables(rhs).has(name)?null:rhs;
  }
  function check(tree,rows,catalogue,reduced=null){
    const root=unwrap(tree);
    if(!['relation','collection'].includes(root?.kind))return null;
    const ctx=context(rows,catalogue);
    if(!ctx)return null;
    const vars=reduced||variables(tree),{forms,compatible,roles}=ctx;
    const constants=new Set([...vars.keys()].filter(s=>{
      const choices=roles.has(s)?[roles.get(s)]:catalogue.lookupSymbol(s);
      return choices.length&&choices.every(r=>/^[CM]\d+$/.test(r.quantity_id));
    }));
    const missing=c=>!vars.has(componentKey(c))&&!constant(c);
    const covers=(components,form)=>{
      const names=new Set(components.map(componentKey));
      // Differential notation has a lexical d in the tree, but no quantity d.
      if(form&&vars.has('d')&&!names.has('d')&&variables(form.tree()).has('d'))names.add('d');
      return components.every(compatible)&&[...vars.keys()].every(s=>names.has(s)||constants.has(s))&&
        components.some(c=>roles.has(componentKey(c)))&&
        (components.some(c=>!constant(c))||components.every(c=>vars.has(componentKey(c))));
    };
    const matches=[],candidates=[];
    function compare(expected,ids){
      if(!expected||expected.kind!==root.kind||(expected.operator==='=')!==(root.operator==='='))return;
      candidates.push(ids);
      if(treeMatch(expected,tree,null,{catalogue}).ok)matches.push(ids);
    }
    for(const f of forms){
      if(!f.components.some(missing)&&covers(f.components,f))compare(f.tree(),[f.id]);
    }
    if(root.operator==='='&&!candidates.length)for(const outer of forms){
      const absent=outer.components.filter(missing);
      if(absent.length!==1)continue;
      const slot=absent[0],name=componentKey(slot);
      const rest=outer.components.filter(c=>c!==slot);
      if(!rest.some(c=>!constant(c)&&vars.has(componentKey(c))))continue;
      for(const inner of forms){
        const [out,...args]=inner.components;
        if(!out||componentKey(out)!==name||out.ref_id!==slot.ref_id||!args.length||args.some(missing)||
           !covers([...rest,...args]))continue;
        const rhs=definition(inner,name),base=outer.tree();
        if(rhs&&base?.operator==='='&&variables(base).has(name))compare(replace(base,new Map([[name,rhs]])),[outer.id,inner.id]);
      }
    }
    // A cancelled dummy symbol must not hide a law from the binding lookup.
    // Keep the original equation (and its ODZ) for the actual comparison.
    if(!candidates.length&&!reduced&&root.operator==='='&&vars.size>1){
      const a=new algebra.Algebra({catalogue});
      const [l,r]=root.children.map(n=>a.expression(n));
      const ids=a.dependencies(a.plus(l,a.negative(r)));
      const active=new Map([...vars].filter(([,n])=>ids.has(algebra.variableInfo(n).id)));
      if(active.size&&active.size<vars.size)return check(tree,rows,catalogue,active);
    }
    return candidates.length?{ok:!!matches.length,matches,candidates}:null;
  }
  // Only short-circuit a coefficient change on the same monomials.
  // A different support (e.g. a trig identity) still needs ordinary proof.
  function changedRatio(before,after,catalogue){
    if(before.operator!=='='||after.operator!=='=')return false;
    const a=new algebra.Algebra({catalogue});
    const support=tree=>{
      const [l,r]=tree.children.map(n=>a.expression(n));
      return [...a.plus(l,a.negative(r)).p.keys()].sort();
    };
    const x=support(before),y=support(after);
    return x.length>1&&x.length===y.length&&x.every((key,i)=>key===y[i])&&
      treeMatch(before,after,null,{catalogue}).status==='different';
  }
  // Build an equality in the vocabulary of the expanded side. Preserve its
  // actual node IDs so the ordinary proof can project the very same roles.
  function expand(source,target,sourceRows,targetRows,catalogue){
    if(unwrap(source)?.operator!=='='||unwrap(target)?.operator!=='=')return null;
    const from=variables(source),to=variables(target);
    const removed=[...from.keys()].filter(s=>!to.has(s));
    if(removed.length!==1||![...to.keys()].some(s=>!from.has(s)))return null;
    const name=removed[0],ctx=context([...sourceRows,...targetRows],catalogue);
    if(!ctx?.roles.has(name))return null;
    let mismatch=null;
    for(const f of ctx.forms){
      const [out,...args]=f.components;
      if(!out||componentKey(out)!==name||!args.length||!f.components.every(ctx.compatible)||
         !args.every(c=>to.has(componentKey(c))))continue;
      const rhs=definition(f,name);
      if(!rhs||![...variables(rhs).keys()].every(s=>to.has(s)))continue;
      const expanded=replace(source,new Map([[name,replace(rhs,to)]]));
      if(changedRatio(expanded,target,catalogue))mismatch={mismatch:true,law:f.id};
      if(treeMatch(expanded,target,null,{catalogue}).ok&&check(target,targetRows,catalogue)?.ok!==false)
        return {tree:expanded,rows:[...sourceRows.filter(r=>r.symbol!==name),...targetRows],law:f.id};
    }
    return mismatch;
  }
  // A square determines a principal root only with a sign witness. Ask
  // math_data to prove the complementary-square identity on the old ODZ.
  function guardedRoot(source,target,options){
    const functions=[],rt=mathRuntime;
    function collect(n){
      if(n.kind==='function'&&['sin','cos'].includes(n.children[0]?.value))functions.push(n);
      for(const child of n.children||[])collect(child);
    }
    collect(target);
    if(!functions.length)return null;
    const context={...options,initialDomain:options.domain,autoODZ:false};
    const guards=[];
    function visit(n){
      if(n.kind==='function'&&n.children[0]?.value==='sqrt'||n.kind==='unod'&&n.operator==='√'){
        const [,difference]=rt.toAST(n);
        if(difference?.[0]==='sub'&&difference[1][0]==='int'&&difference[1][1]==='1'){
          for(const trig of functions){
            const t=rt.toAST(trig),guard=['ge',t,['int','0']];
            if(rt.prove(guard,context)!==true)continue;
            const sum=['add',difference[2],['pow',t,['int','2']]];
            const proof=rt.compare(rt.fromAST(sum),rt.fromAST(['int','1']),null,context);
            if(proof.ok){guards.push({guard,rules:proof.proof.rule_ids});return trig;}
          }
        }
      }
      return {...n,children:(n.children||[]).map(visit)};
    }
    const tree=visit(source);
    return guards.length&&treeMatch(tree,target,null,options).ok?{tree,guards}:null;
  }
  function matchingDomains(tree,rows,catalogue){
    const found=new Set();
    if(unwrap(tree)?.kind!=='relation')return found;
    const names=variables(tree);
    if(names.size<2)return found;
    const roles=new Map(rows.filter(r=>r.selection?.quantity_id).map(r=>[r.symbol,r.selection]));
    for(const f of catalogueForms(catalogue)){
      const symbols=new Set(f.components.map(componentKey));
      if(symbols.size!==names.size||!f.components.every(c=>names.has(componentKey(c))))continue;
      if(f.components.every(c=>acceptsRole(c,roles.get(componentKey(c)))))found.add(f.domain);
    }
    return found;
  }
  return {check,expand,matchingDomains,guardedRoot,changedRatio};
};
