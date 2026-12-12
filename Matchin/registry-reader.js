'use strict';

const matchinAST = (() => {
  const key=JSON.stringify,I=n=>['int',String(n)],one=I(1),zero=I(0);
  // Formula rules are compiled from transformations.catalog.json. constraints.json
  // remains the separate source of predicates and domain restrictions.
  const operators={int:1,rat:2,atom:1,add:2,sub:2,mul:2,div:2,neg:1,pow:2,sqrt:1,root:2,abs:1,sin:1,cos:1,tan:1,cot:1,log:2,exp:1,factorial:1,asin:1,acos:1,eq:2,neq:2,lt:2,le:2,gt:2,ge:2};
  const aliases={tg:'tan',ctg:'cot',arcsin:'asin',arccos:'acos'},relations={eq:'=',neq:'≠',lt:'<',le:'≤',gt:'>',ge:'≥'},binary={add:'+',sub:'-',mul:'*',div:'/',pow:'^'};
  const setPredicates=MatchinNumericInference.membership;
  const statement=n=>Array.isArray(n)&&(Object.hasOwn(relations,n[0])||n[0]==='membership'||n[0].startsWith('logic:'));
  function conditionToPredicate(node,recurse=conditionToPredicate){
    const [op,...args]=node;
    if(Object.hasOwn(relations,op))return node;
    if(op==='logic:group')return recurse(args[0]);
    if(op==='membership'&&args[0]==='named'&&Object.hasOwn(setPredicates,args[1])){
      const predicates=args.slice(5).map(value=>[setPredicates[args[1]],value]);
      return predicates.length===1?predicates[0]:['and',...predicates];
    }
    if(op==='logic:¬')return ['not',recurse(args[0])];
    if(['logic:∧','logic:∨','logic:⇒','logic:⇔','logic:⊕'].includes(op)){
      const [a,b]=args.map(value=>recurse(value));
      if(op==='logic:∧')return ['and',a,b];
      if(op==='logic:∨')return ['or',a,b];
      if(op==='logic:⇒')return ['or',['not',a],b];
      if(op==='logic:⇔')return ['or',['and',a,b],['and',['not',a],['not',b]]];
      return ['or',['and',a,['not',b]],['and',['not',a],b]];
    }
    throw Error('Ожидается логическое условие каталога');
  }
  return {key,I,one,zero,operators,aliases,relations,binary,setPredicates,statement,conditionToPredicate};
})();

const createMatchinSyntax = ({algebra, projectUnits, expandScalar}) => {
  const {key,I,operators,aliases,relations,binary}=matchinAST;
    function toAST(n){
      if(!n)return ['call','hole'];const cs=n.children||[];
      if(n.kind==='expression'&&cs.length===1)return toAST(cs[0]);
      if(n.kind==='quantity')return toAST(projectUnits(n));
      if(n.kind==='number'||n.kind==='integer'){try{const a=algebra(),v=a.value(a.expression(n));if(v)return v.d===1n?I(v.n):['rat',String(v.n),String(v.d)];}catch{}return ['call','number'];}
      if(n.kind==='variable'&&!n.valueSubject&&!cs.some(c=>c.kind==='index_list')&&n.physical_record?.role==='eulers_number')return ['exp',I(1)];
      if(n.kind==='variable')return ['atom',key(['var',cs[0].value.normalize('NFC'),cs.find(c=>c.kind==='index_list')?.items.map(i=>i.value.normalize('NFC'))||[]])];
      if(n.dotchinQuantity||n.registration?.dotchin){
        return toAST(expandScalar(n,{constants:false}).tree);
      }
      if(n.kind==='relation'&&n.operator==='∈'){
        const [members,set]=cs;
        return ['membership',set?.mode,set?.value,set?.includeStart,set?.includeEnd,
          members?.children.length,...cs.flatMap(c=>(c.children||[]).map(toAST))];
      }
      if(n.kind==='unit_atom')return ['atom',key(['unit',n.unitId])];
      if(n.kind==='binod')return [{'+':'add','-':'sub','*':'mul','/':'div','^':'pow'}[n.operator]||'call',...cs.map(toAST)];
      if(n.kind==='collection')return [n.grouped?'logic:group':'logic:'+n.operator,...cs.map(toAST)];
      if(n.kind==='relation')return [Object.keys(relations).find(k=>relations[k]===n.operator)||'call',...cs.map(toAST)];
      if(n.kind==='unod'){const a=toAST(cs[0]);if(['-','−'].includes(n.operator))return ['neg',a];if(n.operator==='+')return a;if(n.operator==='√')return ['sqrt',a];if(n.operator==='!')return ['factorial',a];if(n.operator==='|')return ['abs',a];}
      if(n.kind==='function'){
        const label=cs.find(c=>c.kind==='function_name')?.value,name=aliases[label]||label;
        const args=(cs.find(c=>c.kind==='argument_list')?.children||[]).map(toAST);
        // Keep exp(1) as the exact Euler atom. All other exponents use
        // the general power and inverse-log rules without decimal rounding.
        if(name==='exp'&&args.length===1&&key(args[0])!==key(I(1)))return ['pow',['exp',I(1)],args[0]];
        if(name==='log'&&args.length===2)return ['log',args[1],args[0]];
        return Object.hasOwn(operators,name)?[name,...args]:['call',name,...args];
      }
      return ['call','structural:'+key(n)];
    }
    function fromAST(n){
      const op=n[0],args=n.slice(1);const num=s=>s.startsWith('-')?{kind:'unod',position:'prefix',operator:'−',children:[num(s.slice(1))]}:{kind:'number',children:[{kind:'integer',value:s,children:[]}]};
      if(op==='int')return num(n[1]);if(op==='rat')return {kind:'binod',operator:'/',children:[num(n[1]),num(n[2])]};
      if(op==='atom'){const a=JSON.parse(n[1]);return a[0]==='unit'?{kind:'unit_atom',unitId:a[1],children:[]}:{kind:'variable',children:[{kind:'variable_base',value:a[1],children:[]},...(a[2]?.length?[{kind:'index_list',items:a[2].map(value=>({value})),children:[]}]:[])]};}
      if(op==='call')return {kind:'function',children:[{kind:'function_name',value:n[1],children:[]},{kind:'argument_list',children:n.slice(2).map(fromAST)}]};
      if(op==='log'&&args.length===2)return {kind:'function',children:[{kind:'function_name',value:'log',children:[]},{kind:'argument_list',children:[fromAST(args[1]),fromAST(args[0])]}]};
      if(Object.hasOwn(binary,op))return {kind:'binod',operator:binary[op],children:args.map(fromAST)};
      if(Object.hasOwn(relations,op))return {kind:'relation',operator:relations[op],children:args.map(fromAST)};
      if(op==='membership'){
        const [mode,value,includeStart,includeEnd,count,...items]=args;
        return {kind:'relation',operator:'∈',children:[
          {kind:'argument_list',children:items.slice(0,count).map(fromAST)},
          {kind:'domain',mode,value,includeStart,includeEnd,children:items.slice(count).map(fromAST)}
        ]};
      }
      if(op.startsWith('logic:')){
        const glyph=op.slice(6);
        return {kind:'collection',...(glyph==='group'?{grouped:true}:{operator:glyph}),children:args.map(fromAST)};
      }
      if(['neg','abs','sqrt','factorial'].includes(op))return {kind:'unod',operator:{neg:'−',abs:'|',sqrt:'√',factorial:'!'}[op],position:op==='abs'?'circumfix':op==='factorial'?'postfix':'prefix',children:args.map(fromAST)};
      return {kind:'function',children:[{kind:'function_name',value:op,children:[]},{kind:'argument_list',children:args.map(fromAST)}]};
    }
    function numeric(n){
      if(!Array.isArray(n))return null;if(n[0]==='int')return {n:BigInt(n[1]),d:1n};if(n[0]==='rat')return {n:BigInt(n[1]),d:BigInt(n[2])};
      const args=n.slice(1).map(numeric);if(args.some(a=>!a))return null;
      if(['sin','tan'].includes(n[0])&&args.length===1&&args[0].n===0n)return {n:0n,d:1n};
      if(['cos','exp'].includes(n[0])&&args.length===1&&args[0].n===0n)return {n:1n,d:1n};
      if(n[0]==='log'&&args.length===2&&args[0].n>0n&&args[0].n!==args[0].d&&args[1].n===args[1].d)return {n:0n,d:1n};
      try{const a=algebra();return a.value(a.expression(fromAST(n)));}catch{return null;}
    }
    function constant(tree){const v=numeric(toAST(tree));return v?(v.d===1n?fromAST(I(v.n)):fromAST(['rat',String(v.n),String(v.d)])):null;}
  return {toAST,fromAST,numeric,constant};
};

const createMatchinRegistryReader = ({fields, dotchin, legacy, registry}, {toAST,fromAST}) => {
  const {FieldsEditor,dotchinRegistry}=fields;
  const {Editor:LegacyEditor}=legacy;
  const {operators,aliases,setPredicates,statement,conditionToPredicate}=matchinAST;
  const freeze=x=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.values(x).forEach(freeze);Object.freeze(x);}return x;};
  const normalizationHandlers=Object.freeze({flatten_associative:'structure',sort_commutative:'structure',exact_rational:'arithmetic',distribute_products:'algebra',collect_like_terms:'algebra',normalize_rational:'algebra',cancel_common_factor:'algebra',normalize_integer_powers:'algebra',normalize_relation:'relation'});
  function declaredMetavariables(catalog){
    const declaration=catalog?.expression_semantics?.metavariables;
    const rows=Array.isArray(declaration)?declaration:String(declaration||'').split(/[—–]/u,1)[0].split(/[,;\s]+/u);
    const names=[...new Set(rows.map(v=>String(v).trim()).filter(v=>/^[A-Za-z]$/u.test(v)))];
    if(!names.length)throw Error('В строковом каталоге не объявлены шаблонные операнды');
    return new Set(names);
  }
  // The format adapter handles only catalog delimiters and notation. Every
  // expression and collection is assembled by the Fields editor's EDIT route.
  const negationOpen='\uE000';
  const logicalPriority=dotchinRegistry.logicalPriority;
  const scalarFunctions={sin:1,cos:1,tan:1,cot:1,tg:1,ctg:1,ln:1,lg:1,log:2,exp:1,sqrt:1,root:2,asin:1,acos:1,arcsin:1,arccos:1,abs:1};
  function readerRegistry(){
    const base=dotchinRegistry,functions=Object.fromEntries(Object.entries(scalarFunctions).map(([name,arity])=>[name,{arity}]));
    return {...base,functions,units:{},unitPrefixes:{},implicitMultiplication:false,
      groups:{...base.groups,[negationOpen]:')'},catalogueNegation:negationOpen,
      executor:{...base.executor,offers(){
        const frame=this.frame,last=frame.last;
        const offers=base.executor.offers.call(this).filter(offer=>!['function.implicit-call','function.compact-open','function.power-compact'].includes(offer.law));
        const exponent=last?.kind==='binod'&&last.meta.operator==='^'?last.parts.at(-1):null;
        const variable=this.rightmostVariable(exponent||last);
        if(!frame.expecting&&variable&&!variable.meta.indexed){
          const name=variable.parts.find(p=>p.kind==='variable_base'),prefix=dotchin.nodeText(name);
          const accepts=c=>this.R.alphabets.letter(c)&&Object.keys(functions).some(word=>word.startsWith(prefix+c));
          this.offer(offers,'catalogue.function-name',name,'name','имя зарегистрированной функции',accepts,t=>this.fillLeaf(name,t,'name'));
          if(exponent&&Object.hasOwn(functions,prefix))
            this.offer(offers,'variable.call',variable,'argument_list','(',c=>c==='(',t=>this.startCall(frame,variable,t));
        }
        return offers;
      }}};
  }
  function splitRewrite(text){
    if(typeof text!=='string')throw Error('Ожидается строка rewrite');
    const stack=[],pairs={'(':')','[':']','{':'}'};
    let transition=null;
    for(let i=0;i<text.length;i++){
      const token=text[i];
      if(Object.hasOwn(pairs,token))stack.push(pairs[token]);
      else if(')]}'.includes(token)){
        if(stack.pop()!==token)throw Error('Несогласованные скобки в rewrite');
      }else if(!stack.length&&['⇒','⇔'].includes(token)){
        if(transition)throw Error('У rewrite должен быть один корневой разделитель ⇔ или ⇒');
        transition={index:i,connection:token==='⇔'?'equivalence':'implication'};
      }
    }
    if(stack.length||!transition)throw Error('Ожидается корневой разделитель ⇔ или ⇒ с двумя сторонами');
    return [text.slice(0,transition.index),text.slice(transition.index+1),transition.connection];
  }
  function compileFieldsExpression(text,{metavariables,registry}){
    if(typeof text!=='string'||!text.trim()||text.includes(negationOpen))throw Error('Некорректная строка формулы');
    const source=text.replace(/\s+/gu,'').replace(/¬\(/gu,negationOpen);
    const editor=new FieldsEditor({registry,cache:false});
    try{
      const view=editor.dispatch({type:'INSERT',text:source,origin:'PASTE'});
      if(view.rejection||view.pending||view.drafts.length||view.rollback||!view.complete)
        throw Error('Блоки не собраны в «'+text+'»'+(view.rejection?.char?' у символа «'+view.rejection.char+'»':'')+': '+(view.rejection?.reason||view.pending?.reason||view.obligations.map(x=>x.reason).join('; ')||'незавершённое выражение'));
      const patternize=node=>{
        if(!Array.isArray(node))return node;
        if(node[0]==='atom'){
          const [type,name,indices]=JSON.parse(node[1]);
          if(type==='var'&&!indices.length&&metavariables.has(name))return '$'+name;
        }
        return node.map((child,index)=>index?patternize(child):child);
      };
      return patternize(toAST(view.expressionTree));
    }finally{editor.dispose();}
  }
  function compileStringRules(catalog,inference,validateAST,validatePredicate){
    const registry=readerRegistry(),metavariables=declaredMetavariables(catalog),ids=new Set();
    const read=text=>compileFieldsExpression(text,{metavariables,registry});
    return catalog.rules.map(row=>{
      const id=row?.rule_id;
      try{
        const modes=inference?['inference']:['normalize','manual_only'];
        if(typeof id!=='string'||!id||ids.has(id)||!modes.includes(row.mode))throw Error('Некорректный идентификатор или режим правила');
        ids.add(id);
        const [leftText,rightText,connection]=inference?[row.input,row.output,row.connection]:splitRewrite(row.rewrite);
        if(!['equivalence','implication'].includes(connection))throw Error('Некорректное направление правила');
        const lhs=read(leftText),rhs=read(rightText),isStatement=statement(lhs);
        if(isStatement!==statement(rhs)||(inference||connection==='implication')&&!isStatement)
          throw Error('Несовместимые типы сторон правила');
        if(row.conditions!==null&&typeof row.conditions!=='string')throw Error('Ожидается одна строка условий или null');
        const condition=row.conditions===null?null:read(row.conditions);
        const guards=condition===null?[]:[conditionToPredicate(condition)];
        const left=new Set(),right=new Set(),required=new Set();
        validateAST(lhs,left,isStatement);validateAST(rhs,right,isStatement);
        if(condition)validateAST(condition,new Set(),true);
        guards.forEach(guard=>validatePredicate(guard,required));
        if(row.parameters!==undefined&&(!Array.isArray(row.parameters)||row.parameters.some(name=>!metavariables.has(name))))
          throw Error('Некорректные параметры правила');
        const parameters=(row.parameters||[]).map(name=>'$'+name);
        const inferredParameters=[];
        // L017 3.1.0 binds c from the explicitly submitted right-hand tree.
        // Keep the catalogue spelling and guards, and expose the omission.
        if(!inference&&id==='L017'&&row.mode==='manual_only'&&!row.parameters&&
            !left.has('$c')&&right.has('$c')&&required.has('$c')){
          parameters.push('$c');inferredParameters.push('$c');
        }
        if(new Set(parameters).size!==parameters.length||parameters.some(p=>left.has(p)||!right.has(p))||
          [...right,...required].some(name=>!left.has(name)&&!parameters.includes(name))||
          row.mode==='normalize'&&parameters.length)throw Error('Несвязанные параметры правила');
        return {id,family:row.family,mode:row.mode,connection,kind:isStatement?'statement':'expression',
          lhs,rhs,guards,condition,parameters,inferredParameters,
          source:inference?'inference.catalog.json':'transformations.catalog.json',
          ...(inference?{catalog_input:row.input,catalog_output:row.output}:{catalog_rewrite:row.rewrite}),
          catalog_conditions:row.conditions};
      }catch(error){throw Error('Правило '+(id||'?')+': '+error.message);}
    });
  }
  function compileLegacyExpression(text,{metavariables=new Set(),functions=[]}={}){
    if(typeof text!=='string'||!text.trim())throw Error('Пустая строка формулы');
    let sourceText=text.trim();
    // The catalog writes a based logarithm as log_b(x), while EDIT accepts
    // one-argument function calls. Compile each occurrence through a temporary
    // registered function, then project it to the two-argument log AST.
    const basedLogs=new Map();
    const alphaIndex=index=>{let value='',n=index;do{value=String.fromCharCode(97+n%26)+value;n=Math.floor(n/26)-1;}while(n>=0);return value;};
    const reserveBasedLog=(base)=>{const placeholder='matchinlogbase'+alphaIndex(basedLogs.size);basedLogs.set(placeholder,base.trim());return placeholder+'(';};
    sourceText=sourceText.replace(/\blog_\{([^{}]+)\}\s*\(/gu,(_,base)=>reserveBasedLog(base));
    sourceText=sourceText.replace(/\blog_([A-Za-z][A-Za-z0-9]*|\d+)\s*\(/gu,(_,base)=>reserveBasedLog(base));
    const base=registry,baseNames=base.nameRules||{},temporaryFunctions=[...basedLogs.keys()];
    const parserRegistry={...base,nameRules:{...baseNames,
      functions:[...new Set([...(baseNames.functions||[]),...functions,...temporaryFunctions])],
      callRequired:[...new Set([...(baseNames.callRequired||[]),...functions,...temporaryFunctions])]}};
    const editor=new LegacyEditor({registry:parserRegistry});
    try{
      editor.dispatch({type:'INSERT',text:sourceText});
      const view=editor.view();
      if(!view.complete||view.drafts.length||view.rollback)throw Error('Matchin не собрал формулу «'+text+'»: '+(view.obligations||[]).map(x=>x.reason).join('; '));
      const patternize=n=>{
        if(!Array.isArray(n))return n;
        if(n[0]==='call'&&basedLogs.has(n[1])&&n.length===3){
          const spelling=basedLogs.get(n[1]);
          const baseNode=compileLegacyExpression(spelling,{metavariables,functions});
          return ['log',baseNode,patternize(n[2])];
        }
        if(n[0]==='atom'){
          try{const identity=JSON.parse(n[1]);if(identity[0]==='var'&&identity[2]?.length===0&&metavariables.has(identity[1]))return '$'+identity[1];}catch{}
        }
        return [n[0],...n.slice(1).map(patternize)];
      };
      return patternize(toAST(view.expressionTree));
    }finally{editor.dispose();}
  }
  function buildCatalogue(bundle,source){
    const c=structuredClone(bundle.constraints),catalog=structuredClone(bundle.transformations_catalog),inferenceCatalog=structuredClone(bundle.inference_catalog);
    const legacy=catalog?.schema_version==='1.0.0';
    if(c?.meta?.id!=='math_data.constraints'||c.meta.version!=='0.1.0'||!Array.isArray(c.domain_rules))throw Error('Несовместимый формат math_data/constraints.json');
    if(catalog?.id!=='math_transformation_catalog'||!['1.0.0','3.1.0'].includes(catalog.schema_version)||!Array.isArray(catalog.rules)||catalog.rule_count!==catalog.rules.length)throw Error('Несовместимый строковый каталог преобразований');
    // Older snapshots include specializations now covered by the same
    // two-argument rules. Normalize the detached catalogue before compiling.
    c.domain_rules=c.domain_rules.filter(rule=>rule.match?.[0]!=='ln');
    const obsolete=new Set(['L001','L002','L003','L004','L005','L006','L021']);
    catalog.rules=catalog.rules.filter(row=>!obsolete.has(row.rule_id)||row.family!=='logarithms');
    catalog.rule_count=catalog.rules.length;
    if((!legacy||inferenceCatalog)&&(inferenceCatalog?.id!=='math_inference_catalog'||!['1.1.0','1.2.0'].includes(inferenceCatalog.schema_version)||
      !Array.isArray(inferenceCatalog.rules)||inferenceCatalog.rule_count!==inferenceCatalog.rules.length))throw Error('Несовместимый строковый каталог логических выводов');
    if(!catalog.operator_laws?.properties||catalog.pattern_matching?.mode!=='associative_commutative')throw Error('В каталоге не заданы законы операторов и AC-сопоставление');
    const metas=declaredMetavariables(catalog),predicateArities={defined:1,real:1,rational:1,integer:1,nonnegative_integer:1,positive_integer:1,nonzero:1,positive:1,nonnegative:1,negative:1,le:2,ge:2,lt:2,gt:2,eq:2,neq:2,even:1,odd:1,reduced_rational_exponent:1,even_denominator:1,odd_denominator:1,and:null,or:null,not:1};
    for(const [id,p] of Object.entries(c.predicates||{}))if(!Object.hasOwn(predicateArities,id)||(predicateArities[id]===null?!p.variadic:p.arity!==predicateArities[id]))throw Error('Неизвестный предикат math_data: '+id);
    const ast=(n,variables,allowStatement=false)=>{
      if(typeof n==='string'&&/^\$[A-Za-z][A-Za-z0-9_]*$/.test(n)){variables.add(n);return;}
      if(!Array.isArray(n)||typeof n[0]!=='string')throw Error('Некорректный узел AST каталога');
      const [op,...args]=n;
      if(op==='membership'&&allowStatement){
        const [mode,set,,,count,...members]=args;
        if(mode!=='named'||!Object.hasOwn(setPredicates,set)||count<1||count!==members.length)throw Error('Ожидается принадлежность числовому множеству');
        members.forEach(child=>ast(child,variables));
        return;
      }
      if(op.startsWith('logic:')&&allowStatement){
        const glyph=op.slice(6),unary=['group','¬'].includes(glyph);
        if((!unary&&!Object.hasOwn(logicalPriority,glyph))||args.length!==(unary?1:2)||!args.every(statement))
          throw Error('Некорректная логическая коллекция');
        args.forEach(child=>ast(child,variables,true));
        return;
      }
      if(!Object.hasOwn(operators,op)||operators[op]!==args.length)throw Error('Некорректный оператор или арность AST: '+op);
      if(op==='int'){if(!/^-?\d+$/.test(args[0]))throw Error('Неточное целое в каталоге');return;}
      if(op==='rat'){if(!/^-?\d+$/.test(args[0])||!/^\d+$/.test(args[1])||BigInt(args[1])===0n)throw Error('Неточная дробь в каталоге');return;}
      if(op==='atom'){const [kind,name,indices]=JSON.parse(args[0]);if(kind!=='var'||typeof name!=='string'||!Array.isArray(indices))throw Error('Некорректный символ каталога');return;}
      args.forEach(child=>{if(statement(child))throw Error('Утверждение в скалярной позиции');ast(child,variables);});
    };
    const predicate=(n,vars)=>{if(!Array.isArray(n)||!Object.hasOwn(c.predicates,n[0]))throw Error('Неизвестное условие каталога: '+(n?.[0]||'?'));const p=c.predicates[n[0]];if(!p.variadic&&n.length!==p.arity+1)throw Error('Неверная арность условия каталога: '+n[0]);for(const child of n.slice(1))['and','or','not'].includes(n[0])?predicate(child,vars):ast(child,vars);};
    const legacyCondition=(text,options)=>{
      const set=/^\s*([A-Za-z])\s*∈\s*([RZQ N])\s*$/u.exec(text);
      if(set){const kind={R:'real',Z:'integer',Q:'rational',N:'positive_integer'}[set[2].replace(/\s/g,'')];return [kind,'$'+set[1]];}
      const defined=/^\s*([A-Za-z])\s+определено\s*$/u.exec(text);if(defined)return ['defined','$'+defined[1]];
      const expression=compileLegacyExpression(text,options);
      if(Array.isArray(expression)&&['eq','neq','lt','le','gt','ge'].includes(expression[0]))return expression;
      throw Error('Не удалось разобрать условие правила: '+text);
    };
    const ids=new Set();
    for(const rule of c.domain_rules){if(typeof rule.id!=='string'||ids.has(rule.id)||!Array.isArray(rule.requires))throw Error('Некорректный закон ОДЗ math_data');ids.add(rule.id);const vars=new Set();ast(rule.match,vars);const used=new Set();for(const p of [...(rule.when||[]),...rule.requires])predicate(p,used);if([...used].some(v=>!vars.has(v)))throw Error('Несвязанная переменная закона ОДЗ '+rule.id);}
    ids.clear();
    if(legacy){const rows=new Map();for(const row of catalog.rules){if(!row?.rule_id||ids.has(row.rule_id)||!['normalize','manual_only'].includes(row.mode)||typeof row.lhs!=='string'||typeof row.rhs!=='string')throw Error('Некорректная строковая запись преобразования');ids.add(row.rule_id);rows.set(row.rule_id,row);}
    if(rows.size!==catalog.rule_count)throw Error('Число правил каталога не совпадает с rule_count');}
    const functions=new Set(),functionOps=new Set(['sin','cos','tan','cot','ln','log','exp','sqrt','root','asin','acos']);
    for(const row of catalog.rules){for(const match of (row.lhs+' '+row.rhs).matchAll(/\b(sin|cos|tan|cot|ln|log|exp|sqrt|root|asin|acos)\s*\(/gu))functions.add(match[1]);}
    for(const [alias,canonical] of Object.entries(aliases))if(functions.has(canonical))functions.add(alias);
    const compiled=legacy?[]:compileStringRules(catalog,false,ast,predicate);
    const inferenceRules=inferenceCatalog?compileStringRules(inferenceCatalog,true,ast,predicate):[];
    if(legacy)for(const row of catalog.rules){
      const options={metavariables:metas,functions:[...functions]};
      let lhs,rhs;try{lhs=compileLegacyExpression(row.lhs,options);rhs=compileLegacyExpression(row.rhs,options);}catch(error){throw Error('Правило '+row.rule_id+': '+error.message);}
      const parameters=(row.parameters||[]).map(name=>name.startsWith('$')?name:'$'+name);
      const guards=(row.conditions||[]).map(condition=>{try{return legacyCondition(condition,options);}catch(error){throw Error('Правило '+row.rule_id+', условие «'+condition+'»: '+error.message);}});
      const rule={id:row.rule_id,family:row.family,mode:row.mode,connection:'equivalence',lhs,rhs,guards,parameters,source:'transformations.catalog.json',catalog_expression:row.expression||null,catalog_rewrite:row.rewrite||null};
      const left=new Set(),used=new Set();ast(lhs,left);ast(rhs,used);for(const guard of guards)predicate(guard,used);for(const parameter of parameters){if(!/^\$[A-Za-z]$/.test(parameter))throw Error('Неверный параметр '+parameter+' в '+row.rule_id);left.add(parameter);}
      if([...used].some(v=>!left.has(v))||rule.mode==='normalize'&&parameters.length)throw Error('Несвязанные параметры правила '+row.rule_id);
      compiled.push(rule);
    }
    const strategies=catalog.normalization_strategies||[
      {id:'N001',family:'structure',handler:'flatten_associative'},{id:'N002',family:'structure',handler:'sort_commutative'},
      {id:'N003',family:'arithmetic',handler:'exact_rational'},{id:'N004',family:'polynomial',handler:'distribute_products'},
      {id:'N005',family:'polynomial',handler:'collect_like_terms'},{id:'N006',family:'rational',handler:'normalize_rational'},
      {id:'N007',family:'rational',handler:'cancel_common_factor'},{id:'N008',family:'powers',handler:'normalize_integer_powers'},
      {id:'N009',family:'relations',handler:'normalize_relation'}];
    for(const strategy of strategies)if(!Object.hasOwn(normalizationHandlers,strategy.handler))throw Error('Неизвестная стратегия нормализации '+strategy.handler);
    const limits=catalog.normalization_policy?.limits||{max_states:512,max_transitions:2048,max_depth:40};
    if(!['max_states','max_transitions','max_depth'].every(n=>Number.isSafeInteger(limits[n])&&limits[n]>0))throw Error('Не заданы пределы нормализации в каталоге');
    const operatorLaws={properties:{}};for(const [op,properties] of Object.entries(catalog.operator_laws.properties)){
      if(!Object.hasOwn(operators,op)||!Array.isArray(properties)||properties.some(value=>!['associative','commutative'].includes(value)))throw Error('Некорректные законы оператора в каталоге: '+op);
      operatorLaws.properties[op]=[...new Set(properties)];
    }
    if(!['add','mul'].every(op=>operatorLaws.properties[op]?.includes('associative')&&operatorLaws.properties[op]?.includes('commutative')))throw Error('Для скалярной алгебры не заданы AC-законы суммы и произведения');
    const scan=n=>{if(!Array.isArray(n))return;if(functionOps.has(n[0]))functions.add(n[0]);n.slice(1).forEach(scan);};for(const rule of compiled){scan(rule.lhs);scan(rule.rhs);rule.guards.forEach(scan);}
    const transformations={statementLaws,meta:{id:'math_data.transformations',version:catalog.schema_version,default_number_domain:catalog.default_number_domain||'R'},rules:compiled,normalization_strategies:strategies,normalization_policy:{limits}};
    const specificity=n=>typeof n==='string'&&n.startsWith('$')?0:Array.isArray(n)?1+n.slice(1).reduce((sum,child)=>sum+specificity(child),0):1;
    const automatic=compiled.filter(rule=>rule.mode==='normalize'&&rule.connection==='equivalence').sort((a,b)=>specificity(b.lhs)-specificity(a.lhs));
    return freeze({source,functions:[...functions],constraints:c,transformations,
      inference:inferenceCatalog?{id:inferenceCatalog.id,schema_version:inferenceCatalog.schema_version,rule_count:inferenceRules.length,
        rules:inferenceRules,byId:Object.fromEntries(inferenceRules.map(rule=>[rule.id,rule])),
        numericMembership:MatchinNumericInference.compile(inferenceRules,conditionToPredicate)}:null,
      operatorLaws,patternMatching:catalog.pattern_matching,normalizationHandlers,compiledRuleIds:compiled.map(rule=>rule.id),catalogue:{id:catalog.id,schema_version:catalog.schema_version,rule_count:catalog.rule_count},automatic,manual:compiled.filter(rule=>rule.mode==='manual_only'&&rule.connection==='equivalence'),limits:{max_states:Math.min(limits.max_states,512),max_transitions:Math.min(limits.max_transitions,2048),max_depth:Math.min(limits.max_depth,40)}});
  }
  function read(text){
    return fromAST(compileFieldsExpression(text,{metavariables:new Set(),registry:readerRegistry()}));
  }
  return {buildCatalogue,read};
};
