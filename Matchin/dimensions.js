'use strict';

// Dimension proof for the existing history pipeline. All inputs and outputs are
// detached projections; the EDIT kernel and its scalar normalizer are unchanged.
const createMatchinDimensions = ({physics:F, registry:measurementRegistry}) => {
  const {rational:Q,rat,serialized}=F.arithmetic,{literal,variableSymbol}=F.structural;
  const ONE=Q(1n),ZERO=Q(0n),add=(a,b)=>Q(a.n*b.d+b.n*a.d,a.d*b.d),mul=(a,b)=>Q(a.n*b.n,a.d*b.d),neg=a=>Q(-a.n,a.d),div=(a,b)=>Q(a.n*b.d,a.d*b.n);
  const clone=value=>structuredClone(value),encoded=q=>String(serialized(q));
  const map=()=>new Map(),scaled=(a,p)=>new Map([...a].map(([k,v])=>[k,mul(v,p)]).filter(([,v])=>v.n));
  function combine(a,b,p=ONE){const out=new Map(a);for(const [k,v] of b){const q=add(out.get(k)||ZERO,mul(v,p));if(q.n)out.set(k,q);else out.delete(k);}return out;}
  const dimension=(terms=map(),constant=map())=>({terms,constant});
  const sum=(a,b,p=ONE)=>dimension(combine(a.terms,b.terms,p),combine(a.constant,b.constant,p));
  const scale=(a,p)=>dimension(scaled(a.terms,p),scaled(a.constant,p));
  const fixed=vector=>dimension(map(),new Map(vector.map((p,i)=>[F.DIMENSION_BASIS[i],rat(p)]).filter(([,p])=>p.n)));
  const free=id=>dimension(new Map([[id,ONE]]));
  const encode=d=>({terms:Object.fromEntries([...d.terms].sort().map(([k,v])=>[k,encoded(v)])),constant:Object.fromEntries([...d.constant].sort().map(([k,v])=>[k,encoded(v)]))});
  const decode=d=>dimension(new Map(Object.entries(d.terms).map(([k,v])=>[k,rat(v)])),new Map(Object.entries(d.constant).map(([k,v])=>[k,rat(v)])));
  const fingerprint=n=>JSON.stringify([n.kind,n.operator??null,n.value??null,n.items?.map(i=>i.value)??null,(n.children||[]).map(c=>fingerprint(c))]);
  function inspect(tree,{session,scope,registry}={}){
    const rows=(session||F.createSession()).inspect(tree,registry?.measurements),prior=new Map(scope?.symbolChoices||[]),basePrior=new Map(scope?.quantityChoices||[]);
    return rows.map(row=>{
      const symbol=F.canonicalSymbol(row.symbol),base=F.canonicalSymbol(row.quantity_symbol||F.quantitySymbol(row.symbol)),inherited=prior.get(symbol)||basePrior.get(base),sameContext=JSON.stringify(row.context)===JSON.stringify(scope?.context||{domains:[],role:null});
      const manual=scope?.manualSymbols?.includes(symbol);
      if(row.kind!=='existing-unit'&&!['explicit','selected'].includes(row.resolution)&&!row.ordinary&&sameContext&&(!row.selection||manual)&&inherited?.length===1&&inherited[0]){
        const priorRow=scope.rows.find(r=>F.canonicalSymbol(r.symbol)===symbol&&r.selection?.key===inherited[0].key)||scope.rows.find(r=>F.canonicalSymbol(r.quantity_symbol||F.quantitySymbol(r.symbol))===base&&r.selection?.key===inherited[0].key);
        return {...row,selection:clone(inherited[0]),resolution:'history',inherited:true,assumed:!!priorRow?.assumed,assumption:priorRow?.assumption?clone(priorRow.assumption):null};
      }
      return row;
    });
  }
  function project(tree,rows){
    const selected=new Map(rows.filter(r=>r.selection&&r.kind!=='existing-unit').map(r=>[r.id,r]));let changed=false;
    const ordinaryUnits=new Map(rows.filter(r=>r.kind==='existing-unit'&&r.ordinary).map(r=>[r.id,r]));
    const hasOrdinary=n=>!!n&&(ordinaryUnits.has(n.id)||(n.children||[]).some(hasOrdinary));
    function visit(n){
      if(ordinaryUnits.has(n.id)){changed=true;return {...n,kind:'variable',children:[{kind:'variable_base',value:ordinaryUnits.get(n.id).symbol,children:[]}]};}
      if(n.kind==='quantity'&&hasOrdinary(n.children?.[1])){changed=true;return {...n,kind:'binod',operator:'*',children:n.children.map(visit)};}
      if(n.kind==='dimension'&&hasOrdinary(n)){changed=true;return visit(n.children[0]);}
      const row=selected.get(n.id);if(row){
        changed=true;const c=row.selection,identity=row.symbol+'〔'+(c.quantity_id?[c.quantity_id,c.name_id,c.role].join('/'):'единица/'+c.key)+'〕';
        const projected={...n,kind:'variable',physical_record:clone(c),...(c.coefficient_value?{coefficient_value:clone(c.coefficient_value)}:{}),children:[{kind:'variable_base',value:identity,displayLabel:row.symbol+' ('+(c.name?.[1]||c.name?.[0]||c.role||c.unit_id)+')',children:[]}]};
        if(n.valueSubject)delete projected.coefficient_value;
        return projected;
      }
      return {...n,children:(n.children||[]).map(visit)};
    }
    return {tree:visit(tree),changed};
  }
  function compile(tree,rows,registry={},options={}){
    const choices=new Map(rows.map(r=>[r.id,r])),constraints=[],unsupported=[],kinds=[],ordinary=new Set();let work=0;
    // A bare spelling of a registered Russian SI unit must not silently become
    // a free variable in a statement already containing measured quantities.
    // In pure algebra the same letter still denotes an ordinary variable.
    const catalogue=options.catalogue||F.store.catalogue;
    const hasMeasuredQuantity=(n)=>!!n&&(n.kind==='dimension_unit'||(n.children||[]).some(hasMeasuredQuantity));
    const measuredContext=hasMeasuredQuantity(tree);
    const implicitUnit=(n,row)=>{
      if(!measuredContext||row?.ordinary||row?.selection)return null;
      const symbol=variableSymbol(n);
      // The UI uses Russian unit notation; do not turn Latin mathematical m
      // (mass) or s (a variable) into English SI symbols by inference.
      if(!symbol||!/[А-Яа-яЁё]/u.test(symbol))return null;
      const entries=catalogue?.lookupUnit?.(symbol)||[];
      if(!entries.length)return null;
      const vectors=[...new Map(entries.filter(u=>Array.isArray(u.dimension_vector)).map(u=>[JSON.stringify(u.dimension_vector),u.dimension_vector])).values()];
      if(vectors.length!==1){unsupported.push('Обозначение «'+symbol+'» неоднозначно как единица измерения');return {ambiguous:true};}
      return {vector:vectors[0]};
    };
    const tick=()=>{if(++work>120000)throw Error('Предел сложности размерностной проверки');};
    const addConstraint=(d,node,operation)=>constraints.push({...encode(d),node_id:node.id||null,operation});
    const knownKind=record=>'scalar'; // Vector semantics belongs to a separate future check.
    const typeJoin=(a,b)=>a===b?a:['scalar','complex'].includes(a)&&['scalar','complex'].includes(b)?'complex':null;
    const typing=(a,b,n)=>{if(a.kind&&b.kind&&!typeJoin(a.kind,b.kind)&&!a.zero&&!b.zero)kinds.push({code:'math-kind-mismatch',node_id:n.id,message:'Разный математический вид: '+a.kind+' и '+b.kind});};
    const out=(dim,kind='scalar',extra={})=>({dim,kind,...extra});
    function evaluate(n){
      tick();if(!n||n.kind==='hole'){unsupported.push('Незавершённая структура');return out(options.partial?free('pending:'+(n?.id||work)):dimension(),null);}
      const row=choices.get(n.id),choice=row?.selection;
      if(options.statementSymbols&&n.kind==='variable'){
        const known=options.statementSymbols.get(variableSymbol(n));
        if(known)return out(fixed(known.dimension_vector),known.math_kind?.[0]||'scalar');
      }
      if(options.statementSymbols&&n.kind==='unit_atom'){
        const axis=n.unitId?.startsWith('si:')?n.unitId.slice(3):null;
        if(F.DIMENSION_BASIS.includes(axis))return out(dimension(map(),new Map([[axis,ONE]])));
        const unit=registry.measurements?.units?.find(entry=>entry.id===n.unitId);
        if(unit?.dimension)return out(dimension(map(),new Map([['registry-dimension:'+unit.dimension,ONE]])));
      }
      if(choice&&!(row.kind==='existing-unit'&&options.legacyUnits)){const k=knownKind(choice);if(!['scalar','vector','pseudovector','complex'].includes(k))unsupported.push('Неизвестный math_kind '+k);return out(fixed(choice.dimension_vector),k);}
      const cs=n.children||[];
      if(n.kind==='variable'){
        const spelling=variableSymbol(n),key='variable:'+JSON.stringify([spelling]);
        if(measuredContext){
          // Measured expressions are physical statements: no unbound algebraic
          // letter acquires its dimension by solving the equation backwards.
          // The role must be resolved through fis_data (or chosen by the user).
          if(row?.ordinary)unsupported.push('В записи с единицами символ «'+spelling+'» должен иметь физическую роль, а не быть свободной переменной');
          else if(!row?.selection){
            const unit=implicitUnit(n,row);
            if(unit?.ambiguous)unsupported.push('Для обозначения «'+spelling+'» требуется выбор единицы');
            else if(unit?.vector)return out(fixed(unit.vector));
            else unsupported.push('Для символа «'+spelling+'» требуется физическая роль из fis_data');
          }
        }
        // Explicit ordinary variables are dimensionless real scalars; unresolved symbols stay free.
        if(row?.ordinary)return out(dimension());
        ordinary.add(key);return out(free(key));
      }
      if(n.kind==='dimension_unit'){
        if(n.registration?.dotchin)return out(fixed(F.DIMENSION_BASIS.map(axis=>n.registration.dimensions[axis]||0)));
        if(row?.ordinary){const key='variable:'+JSON.stringify([row.symbol]);ordinary.add(key);return out(free(key));}
        const unit=registry.measurements?.units?.find(u=>u.id===n.registration?.unitId);
        if(unit?.dimension)return out(dimension(map(),new Map([['registry-dimension:'+unit.dimension,ONE]])));
        unsupported.push('Единица не определена в реестре');return out(dimension(),null);
      }
      if(['number','integer'].includes(n.kind)){const v=literal(n);return out(dimension(),'scalar',{zero:!!v&&!v.n});}
      if(n.kind==='expression'||n.kind==='dimension'){if(cs.length===1)return evaluate(cs[0]);unsupported.push('Незавершённый блок '+n.kind);return out(dimension(),null);}
      if(n.kind==='quantity'){const a=evaluate(cs[0]),b=evaluate(cs[1]);return out(sum(a.dim,b.dim),a.kind);}
      if(n.kind==='binod'){
        const a=evaluate(cs[0]),b=evaluate(cs[1]),op=n.operator;
        if(['+','-','−'].includes(op)){
          if(!a.zero&&!b.zero)addConstraint(sum(a.dim,b.dim,Q(-1n)),n,op);typing(a,b,n);
          return out(a.zero?b.dim:a.dim,a.zero?b.kind:b.zero?a.kind:typeJoin(a.kind,b.kind),{zero:a.zero&&b.zero});
        }
        if(['*','/','÷'].includes(op)){
          let kind=null;if(a.kind==='scalar')kind=op==='*'?b.kind:b.kind==='scalar'?'scalar':b.kind==='complex'?'complex':null;
          else if(b.kind==='scalar')kind=a.kind;else if(a.kind==='complex'&&b.kind==='complex')kind='complex';
          if(a.kind&&b.kind&&!kind)kinds.push({code:'math-operation-unspecified',node_id:n.id,message:'Произведение или деление '+a.kind+' и '+b.kind+' требует уточнения операции'});
          return out(sum(a.dim,b.dim,op==='*'?ONE:Q(-1n)),kind);
        }
        if(op==='^'){
          addConstraint(b.dim,n,'dimensionless-power');const p=literal(cs[1]);
          if(a.kind&&!['scalar','complex'].includes(a.kind)&&(!p||p.n!==p.d))kinds.push({code:'math-operation-unspecified',node_id:n.id,message:'Степень '+a.kind+' требует уточнения операции'});
          if(p)return out(scale(a.dim,p),a.kind);
          addConstraint(a.dim,n,'dimensionless-base-for-symbolic-power');return out(dimension(),a.kind);
        }
        unsupported.push('Неизвестная операция '+op);return out(dimension(),null);
      }
      if(n.kind==='relation'&&n.operator==='∈'){
        const values=[...(cs[0]?.children||[]),...(cs[1]?.children||[])];
        for(const value of values)addConstraint(evaluate(value).dim,n,'numeric-set-membership');
        return out(dimension(),'scalar');
      }
      if(n.kind==='relation'){
        const a=evaluate(cs[0]),b=evaluate(cs[1]);
        if(!options.statementSymbols||!a.zero&&!b.zero)addConstraint(sum(a.dim,b.dim,Q(-1n)),n,n.operator);
        typing(a,b,n);
        if(!['=','≠'].includes(n.operator)&&[a.kind,b.kind].some(k=>k&&k!=='scalar'))kinds.push({code:'math-order-unspecified',node_id:n.id,message:'Порядок нескалярных величин не задан'});
        // A relation's dimensional class is the class of its operands. Returning
        // the Boolean class [1] would discard the first history record's unit.
        return out(a.dim,a.kind);
      }
      if(n.kind==='collection'){const values=cs.map(evaluate);return out(dimension(),'scalar',{classes:values.flatMap(v=>v.classes||[v.dim])});}
      if(n.kind==='unod'){
        const a=evaluate(cs[0]);if(['+','-','−','|'].includes(n.operator))return a;
        if(n.operator==='√'){if(a.kind&&!['scalar','complex'].includes(a.kind))kinds.push({code:'math-operation-unspecified',node_id:n.id,message:'Корень нескалярной величины требует уточнения'});return out(scale(a.dim,Q(1n,2n)),a.kind);}
        if(n.operator==='!'){addConstraint(a.dim,n,'dimensionless-factorial');if(a.kind!=='scalar')kinds.push({code:'math-operation-unspecified',node_id:n.id,message:'Факториал нескалярной величины'});return out(dimension());}
        unsupported.push('Неизвестная унарная операция '+n.operator);return out(dimension(),null);
      }
      if(n.kind==='function'){
        const name=cs.find(c=>c.kind==='function_name')?.value,args=cs.find(c=>c.kind==='argument_list')?.children||[],ds=args.map(evaluate);
        if(['sqrt','root'].includes(name)&&args.length===(name==='sqrt'?1:2)){
          const degree=name==='sqrt'?Q(2n):literal(args[1]);if(ds[1])addConstraint(ds[1].dim,n,'dimensionless-root-degree');
          if(ds[0].kind&&!['scalar','complex'].includes(ds[0].kind))kinds.push({code:'math-operation-unspecified',node_id:n.id,message:'Корень нескалярной величины требует уточнения'});
          if(degree?.n)return out(scale(ds[0].dim,Q(degree.d,degree.n)),ds[0].kind);
          unsupported.push('Неизвестная или нулевая степень корня');return out(dimension(),null);
        }
        if(['sin','cos','tg','ctg','tan','cot','asin','acos','arcsin','arccos','ln','lg','log','exp'].includes(name)){
          for(const d of ds){addConstraint(d.dim,n,'dimensionless-'+name);if(d.kind&&!['scalar','complex'].includes(d.kind))kinds.push({code:'math-operation-unspecified',node_id:n.id,message:'Нескалярный аргумент '+name});}
          return out(dimension(),ds.some(d=>d.kind==='complex')?'complex':'scalar');
        }
        // An abstract function keeps an independent symbolic output dimension.
        // Its argument structures have still contributed their own constraints.
        if(ds.some(d=>d.dim.constant.size))unsupported.push('Правило размерности физической функции '+name+' не задано');
        return out(free('function:'+fingerprint(n)));
      }
      unsupported.push('Не определена размерностная семантика '+n.kind);return out(dimension(),null);
    }
    const result=evaluate(tree);return {root:encode(result.dim),classes:(result.classes||[result.dim]).map(encode),rootZero:!!result.zero,math_kind:result.kind,constraints,unsupported:[...new Set(unsupported)],kindIssues:kinds,ordinary:[...ordinary],work};
  }
  function echelon(constraints){
    const pivots=new Map();let contradiction=false,work=0;
    const tick=()=>{if(++work>120000)throw Error('Предел сложности исключения размерностных условий');};
    const reduce=d=>{
      let out=d;for(const [key,pivot] of pivots){const p=out.terms.get(key);if(p){tick();out=sum(out,pivot,neg(p));}}
      return out;
    };
    for(const item of constraints){
      let row=reduce(decode(item));if(!row.terms.size){if(row.constant.size)contradiction=true;continue;}
      const pivotKey=[...row.terms.keys()].sort()[0],divisor=row.terms.get(pivotKey);row=scale(row,div(ONE,divisor));pivots.set(pivotKey,row);
    }
    return {contradiction,reduce,work};
  }
  function capture(tree,{session,registry,rows:providedRows}={}){
    const rows=providedRows||inspect(tree,{session,registry}),symbolChoices=new Map(),quantityChoices=new Map();
    for(const row of rows.filter(r=>r.kind!=='existing-unit')){
      const symbol=F.canonicalSymbol(row.symbol),choices=symbolChoices.get(symbol)||[],choice=row.selection||null;
      if(!choices.some(c=>(c?.key||null)===(choice?.key||null)))choices.push(choice?clone(choice):null);symbolChoices.set(symbol,choices);
      const base=F.canonicalSymbol(row.quantity_symbol||F.quantitySymbol(row.symbol)),baseChoices=quantityChoices.get(base)||[];
      if(!baseChoices.some(c=>(c?.key||null)===(choice?.key||null)))baseChoices.push(choice?clone(choice):null);quantityChoices.set(base,baseChoices);
    }
    const catalogue=session?.catalogue||F.store.catalogue,legacyUnits=!catalogue;
    return {source_revision:catalogue?.source.revision||null,legacyUnits,context:clone(session?.context||{domains:[],role:null}),manualSymbols:rows.filter(r=>r.choice_origin==='user'||r.resolution==='explicit').map(r=>F.canonicalSymbol(r.symbol)),rows:clone(rows),symbolChoices:clone([...symbolChoices]),quantityChoices:clone([...quantityChoices]),decisions:rows.filter(r=>r.selection||r.ordinary).map(decision),assumptions:rows.filter(r=>r.assumed&&r.selection).map(decision),model:compile(tree,rows,registry,{legacyUnits,catalogue})};
  }
  function normalizeBasis(model,catalogue,registry){
    if(!catalogue)return model;const bridges=new Map();
    for(const unit of registry.measurements?.units||[]){
      const candidates=unit.symbols.flatMap(s=>catalogue.lookupUnit(s)),vectors=[...new Map(candidates.map(c=>[JSON.stringify(c.dimension_vector),c.dimension_vector])).values()];
      if(vectors.length===1)bridges.set('registry-dimension:'+unit.dimension,fixed(vectors[0]));
    }
    const normalize=form=>{let d=dimension(new Map(Object.entries(form.terms).map(([k,v])=>[k,rat(v)])));for(const [k,v] of Object.entries(form.constant))d=sum(d,bridges.get(k)||dimension(map(),new Map([[k,ONE]])),rat(v));return {...form,...encode(d)};};
    return {...model,root:normalize(model.root),classes:(model.classes||[model.root]).map(normalize),constraints:model.constraints.map(normalize)};
  }
  const describeClass=d=>({form:encode(d),dimension_vector:d.terms.size||[...d.constant.keys()].some(k=>!F.DIMENSION_BASIS.includes(k))?null:F.DIMENSION_BASIS.map(k=>serialized(d.constant.get(k)||ZERO))});
  function equationContext(reference,candidate,originalRows,currentRows){
    const unwrap=n=>n?.kind==='expression'&&n.children?.length===1?unwrap(n.children[0]):n;
    if(unwrap(reference)?.kind!=='relation'||unwrap(candidate)?.kind!=='relation')return {active:false,constraints:[],symbols:[]};
    const isVariable=row=>row.kind==='variable'||row.kind==='compound'&&row.selection||row.kind==='existing-unit'&&row.ordinary;
    const meaning=row=>row.selection?.key||'ordinary',groups=new Map(),constraints=[],symbols=[];
    const rowDimension=row=>row.kind==='variable'&&row.ordinary?dimension():row.selection?fixed(row.selection.dimension_vector):free('variable:'+JSON.stringify([row.symbol]));
    for(const row of originalRows.filter(isVariable)){
      const symbol=F.canonicalSymbol(row.symbol),group=groups.get(symbol)||[];
      if(!group.some(r=>meaning(r)===meaning(row)))group.push(row);groups.set(symbol,group);
    }
    for(const row of currentRows.filter(isVariable)){
      const symbol=F.canonicalSymbol(row.symbol),group=groups.get(symbol)||[],original=group.find(r=>meaning(r)===meaning(row))||(group.length===1?group[0]:null);
      if(!original)continue;
      constraints.push(sum(rowDimension(original),rowDimension(row),Q(-1n)));symbols.push(symbol);
    }
    return {active:constraints.length>0,constraints,symbols:[...new Set(symbols)]};
  }
  function statementDimensions(symbols,options={}){
    const registry=options.registry||measurementRegistry;
    const catalogue=options.physicsSession?.catalogue||F.store.catalogue;
    const cache=new Map();
    function model(tree){
      const id=JSON.stringify(tree);
      if(!cache.has(id)){
        const row=normalizeBasis(compile(tree,[],registry,{catalogue,statementSymbols:symbols}),catalogue,registry);
        cache.set(id,row);
      }
      return cache.get(id);
    }
    function establish(trees,inherited=[]){
      const models=trees.map(model),constraints=[...inherited,...models.flatMap(item=>item.constraints)],solver=echelon(constraints);
      const issues=models.flatMap(item=>[...item.unsupported,...item.kindIssues.map(issue=>issue.message)]);
      const ordinary=new Set([...models.flatMap(item=>item.ordinary),...constraints.flatMap(row=>Object.keys(row.terms))]);
      return {ok:!solver.contradiction&&!issues.length,issues,contradiction:solver.contradiction,constraints,ordinary,solver};
    }
    function common(branches){
      if(!branches.length||branches.some(branch=>!branch.ok))return [];
      const candidates=new Map(branches.flatMap(branch=>branch.constraints).map(row=>[JSON.stringify([row.terms,row.constant]),row]));
      return [...candidates.values()].filter(row=>branches.every(branch=>{
        const remaining=branch.solver.reduce(decode(row));
        return remaining.terms.size===0&&remaining.constant.size===0;
      }));
    }
    function accepts(initial,trees){
      if(!initial.ok)return false;
      const next=establish(trees);
      if(!next.ok||echelon([...initial.constraints,...next.constraints]).contradiction)return false;
      return unprovedDimensions(next.constraints.map(decode),initial.solver,initial.ordinary).length===0;
    }
    return {establish,accepts,common};
  }
  function unprovedDimensions(required,solver,oldVariables){
    const freshPivots=new Map(),unproved=[];
    for(const requirement of required){
      let row=solver.reduce(requirement);
      for(const [key,pivot] of freshPivots){const p=row.terms.get(key);if(p)row=sum(row,pivot,neg(p));}
      const key=[...row.terms.keys()].find(k=>!oldVariables.has(k));
      if(key)freshPivots.set(key,scale(row,div(ONE,row.terms.get(key))));
      else if(row.terms.size||row.constant.size)unproved.push(encode(row));
    }
    return unproved;
  }
  function compare(reference,candidate,options={}){
    const base={id:'dimensionalClasses',implemented:true,ok:false,status:'unknown'},registry=options.registry||measurementRegistry;
    try{
      const original=options.initialPhysics||capture(reference,{session:options.physicsSession,registry}),catalogue=options.physicsSession?.catalogue||F.store.catalogue;
      const scope=options.resolvedReferenceRows?{...original,rows:clone(options.resolvedReferenceRows),model:compile(reference,options.resolvedReferenceRows,registry,{legacyUnits:original.legacyUnits,catalogue})}:original;
      const rows=options.resolvedCandidateRows||inspect(candidate,{session:options.physicsSession,scope,registry});
      const historical=options.previousPhysics?.model,contextModel=historical?{...scope.model,constraints:[...scope.model.constraints,...historical.constraints],ordinary:[...new Set([...scope.model.ordinary,...historical.ordinary])]}:scope.model;
      const right=normalizeBasis(compile(candidate,rows,registry,{legacyUnits:scope.legacyUnits,catalogue}),catalogue,registry),left=normalizeBasis(contextModel,catalogue,registry);
      const preparedReference=project(reference,scope.rows),preparedCandidate=project(candidate,rows);
      const proof={source_revision:scope.source_revision,basis:F.DIMENSION_BASIS,reference:left,candidate:right,mode:'exact-symbolic-dimension-constraints',bindingPolicy:'explicit-overrides-domain-and-history'};
      const done=criterion=>({criterion:{...base,...criterion,proof},reference:preparedReference.tree,candidate:preparedCandidate.tree,changed:preparedReference.changed||preparedCandidate.changed,scope,occurrences:rows});
      if(left.unsupported.length||right.unsupported.length)return done({implemented:false,reason:[...new Set([...left.unsupported,...right.unsupported])].join('; ')});
      const initial=echelon(left.constraints),current=echelon([...left.constraints,...right.constraints]);
      const sortClasses=(forms,solver)=>forms.map(decode).sort((a,b)=>JSON.stringify(encode(solver.reduce(a))).localeCompare(JSON.stringify(encode(solver.reduce(b)))));
      const a=sortClasses(left.classes||[left.root],initial),b=sortClasses(right.classes||[right.root],current);
      proof.anchorClasses=a.map(d=>describeClass(initial.reduce(d)));proof.candidateClasses=b.map(d=>describeClass(current.reduce(d)));
      if(initial.contradiction)return done({status:'different',reason:'Исходное выражение имеет несовместимые размерности'});
      if(current.contradiction)return done({status:'different',reason:'Текущее выражение противоречит исходным размерностям'});
      if(a.length!==b.length)return done({status:'different',reason:'Число размерностных классов записи изменилось'});
      const context=equationContext(reference,candidate,[...scope.rows,...(options.previousPhysics?.rows||[])],rows);
      proof.classPolicy=context.active?'equation-context':'operand-class';proof.retainedSymbols=context.symbols;
      const required=[...right.constraints.map(decode),...context.constraints];
      // Rearranging an equation may change both sides' common dimension (for
      // example force to acceleration). Preserve the dimensions of its symbols
      // and the balance of its sides, rather than fixing that common dimension.
      if(!context.active)for(let i=0;i<a.length;i++){
        const anchor=initial.reduce(a[i]),knownPhysical=!anchor.terms.size&&anchor.constant.size>0;
        if(!(i===0&&right.rootZero&&!knownPhysical))required.push(sum(a[i],b[i],Q(-1n)));
      }
      // New ordinary variables may acquire dimensions from the record. Eliminate
      // only those fresh dimensions; existing free dimensions keep their scope.
      const oldVariables=new Set([...left.ordinary,...[...left.constraints,...left.classes].flatMap(c=>Object.keys(c.terms))]);
      const unproved=unprovedDimensions(required,initial,oldVariables);
      if(unproved.length)return done({status:'different',reason:'Размерностный класс первой записи не сохранён',unproved});
      const resolved=echelon([...left.constraints,...required.map(encode)]);
      proof.candidateClasses=b.map(d=>describeClass(resolved.reduce(d)));
      return done({ok:true,status:'match',reason:context.active?'Размерности преобразованного уравнения согласованы с исходными':'Размерностный класс первой записи сохранён'});
    }catch(error){return {criterion:{...base,implemented:false,reason:error.message},reference,candidate,changed:false};}
  }
  const decision=row=>({node_id:row.id,symbol:row.symbol,quantity_symbol:row.quantity_symbol||F.quantitySymbol(row.symbol),key:row.selection?.key||'ordinary',quantity_id:row.selection?.quantity_id||null,name_id:row.selection?.name_id||null,role:row.selection?.role||null,dimension:row.selection?.dimension||null,math_kind:clone(row.selection?.math_kind||null),assumed:!!row.assumed,assumption:row.assumption?clone(row.assumption):null,origin:row.choice_origin||row.resolution});
  // Select quantities from context and whole-expression dimensions before any
  // scalar algebra runs. The selected records are committed even if a later
  // algebraic comparison refuses the history step.
  function resolve(tree,options={}){
    const session=options.session||options.physicsSession,registry=options.registry||measurementRegistry,catalogue=session?.catalogue||F.store.catalogue;
    const scope=options.initialPhysics,prior=options.previousPhysics||scope,groupKey=row=>row.quantity_signature||row.signature;
    const rows=options.rows||inspect(tree,{session,scope:prior,registry}),groups=new Map();
    // A physical measurement anchors notation to registered meanings, not to
    // arbitrary algebraic variables. For unambiguous symbols, commit the exact
    // fis_data role even if the user has not selected a physics section.
    const containsUnit=n=>!!n&&(n.kind==='dimension_unit'||(n.children||[]).some(containsUnit));
    const measuredContext=containsUnit(tree);
    if(measuredContext&&catalogue)for(const row of rows){
      if(row.kind==='existing-unit'||row.ordinary||row.selection||row.choice_origin==='user')continue;
      const physical=[...new Map((row.candidates||[]).filter(c=>c.kind==='quantity'||c.kind==='unit').map(c=>[c.key,c])).values()];
      if(physical.length===1){row.selection=physical[0];row.resolution='measured-unambiguous';}
    }
    for(const row of rows){
      if(row.kind==='existing-unit'||row.ordinary||row.resolution==='explicit'||row.choice_origin==='user')continue;
      const choices=catalogue?row.candidates.filter(c=>c.kind==='quantity'&&catalogue.domainScore(c,row.context)>0):[];
      if(row.selection?.kind==='quantity'&&row.resolution==='history'&&!choices.some(c=>c.key===row.selection.key))choices.unshift(row.selection);
      if(!choices.length)continue;
      if(row.selection){const i=choices.findIndex(c=>c.key===row.selection.key);if(i>0)choices.unshift(...choices.splice(i,1));}
      const key=groupKey(row),group=groups.get(key)||{key,rows:[],choices};group.rows.push(row);groups.set(key,group);
    }
    let variants=[new Map()],limited=false;
    for(const group of groups.values()){
      const next=[];for(const variant of variants)for(const choice of group.choices){if(next.length>=128){limited=true;break;}next.push(new Map([...variant,[group.key,choice]]));}
      variants=next;
    }
    const apply=variant=>rows.map(row=>variant.has(groupKey(row))&&row.choice_origin!=='user'&&row.resolution!=='explicit'&&!row.ordinary?{...row,selection:variant.get(groupKey(row))}:row);
    const viable=[];
    for(const variant of variants){
      const selected=apply(variant),model=normalizeBasis(compile(tree,selected,registry,{legacyUnits:scope?.legacyUnits,partial:true,catalogue}),catalogue,registry);
      const old=[scope?.model,options.previousPhysics?.model].filter(Boolean).flatMap(m=>normalizeBasis(m,catalogue,registry).constraints);
      if(!options.statementMode){
        if(echelon([...old,...model.constraints]).contradiction)continue;
        if(scope&&options.reference&&!model.unsupported.length&&!compare(options.reference,tree,{...options,physicsSession:session,resolvedCandidateRows:selected}).criterion.ok)continue;
      }
      viable.push({variant,rows:selected});
    }
    const chosen=viable[0]||{variant:variants[0]||new Map(),rows:apply(variants[0]||new Map())};
    const selected=chosen.rows.map(row=>{
      const group=groups.get(groupKey(row));if(!group||row.choice_origin==='user'||row.resolution==='explicit'||row.ordinary)return row;
      const alternatives=[...new Map((viable.length?viable.map(v=>v.variant.get(group.key)):group.choices).filter(Boolean).map(c=>[c.key,c])).values()];
      const original=rows.find(r=>r.id===row.id),retained=original?.assumed&&original.selection?.key===row.selection?.key&&(!!scope||alternatives.length>1||limited),assumed=!!retained||alternatives.length>1||limited&&group.choices.length>1;
      const assumption=assumed?(retained&&original.assumption?clone(original.assumption):{id:'fis-choice:'+JSON.stringify([catalogue?.source.revision,row.context,groupKey(row),row.selection.key]),reason:'multiple-compatible-quantities',selected_key:row.selection.key,alternative_keys:alternatives.map(c=>c.key),source_revision:catalogue?.source.revision||null}):null;
      return {...row,resolution:'selected',choice_origin:'automatic',assumed,assumption};
    });
    const committed=session?.commit?session.commit(tree,selected,registry.measurements):selected;
    const decisions=committed.filter(r=>r.selection||r.ordinary).map(decision);
    return {rows:committed,decisions,assumptions:decisions.filter(r=>r.assumed),status:viable.length?'selected':'dimension-conflict',limited,phase:'quantity-choice'};
  }
  // Read dimensions of algebra-normalized fragments without changing EDIT or
  // teaching the scalar normalizer about physics. Numeric scale stays outside
  // these forms and is checked separately by the transition matcher.
  function fragmentView(rows,models,{catalogue,registry=measurementRegistry}={}){
    const solver=echelon(models.flatMap(m=>normalizeBasis(m,catalogue,registry).constraints)),symbols=new Map();
    for(const row of rows){
      const choice=row.selection,identity=choice&&row.kind!=='existing-unit'?row.symbol+'〔'+(choice.quantity_id?[choice.quantity_id,choice.name_id,choice.role].join('/'):'единица/'+choice.key)+'〕':row.symbol;
      const dim=row.kind==='variable'&&row.ordinary?dimension():choice?fixed(choice.dimension_vector):free('variable:'+JSON.stringify([row.symbol])),reduced=solver.reduce(dim),mathConstant=choice?.quantity_group?.includes('математическая константа');
      symbols.set(identity,{dim,physical:!!choice&&!choice.unit_id&&!mathConstant,protected:!!mathConstant||!choice&&(reduced.terms.size>0||reduced.constant.size===0)});
    }
    const evaluate=n=>{
      const op=n[0];if(op==='num')return {dim:dimension(),physical:false};
      if(op==='var')return symbols.get(n[1])||{dim:free('variable:'+JSON.stringify([n[1]])),physical:false,protected:true};
      if(op==='unit'){
        const unit=registry.measurements?.units?.find(u=>u.id===n[1]),choices=unit?.symbols.flatMap(s=>catalogue?.lookupUnit(s)||[])||[];
        const vectors=[...new Map(choices.map(c=>[JSON.stringify(c.dimension_vector),c.dimension_vector])).values()];
        if(vectors.length===1)return {dim:fixed(vectors[0]),physical:false};
        return unit?.dimension?{dim:dimension(map(),new Map([['registry-dimension:'+unit.dimension,ONE]])),physical:false}:null;
      }
      if(op==='mul'||op==='div'){
        let dim=dimension(),physical=false,protectedAtom=false;
        for(let i=1;i<n.length;i++){const a=evaluate(n[i]);if(!a)return null;dim=sum(dim,a.dim,op==='div'&&i===2?Q(-1n):ONE);physical ||= a.physical;protectedAtom ||= !!a.protected;}
        return {dim,physical,protected:protectedAtom};
      }
      if(op==='pow'&&n[2]?.[0]==='num'){const a=evaluate(n[1]);return a?{dim:scale(a.dim,Q(BigInt(n[2][1]),BigInt(n[2][2]))),physical:a.physical,protected:a.protected||n[1]?.[0]==='num'}:null;}
      return null;
    };
    return n=>{const v=evaluate(n);if(!v)return null;const d=solver.reduce(v.dim);return {form:encode(d),key:JSON.stringify(encode(d)),physical:v.physical||!d.terms.size&&d.constant.size>0,protected:!!v.protected,known:!d.terms.size,dimension_vector:describeClass(d).dimension_vector};};
  }
  return {capture,compare,inspect,project,fragmentView,resolve,statementDimensions};
};
