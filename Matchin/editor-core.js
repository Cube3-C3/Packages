'use strict';

// Block input, its projections and the data that configure the editor.
const createMatchinEditorCore = compileMathCatalogue => {
const dotchin=dotchinCore;
const module_0 = (()=>{
const isNode = p => !!p?.kind;
const isToken = p => !!p?.char;
const hole = (anchor, role = 'operand') => ({ hole: true, id: `hole:${anchor}:${role}`, role });
const children = n => n.parts.filter(isNode);
const digits = n => n.parts.filter(p => isToken(p) && p.role === 'digits');
const walk = function* (n) { if (!isNode(n)) return; yield n; for (const p of n.parts) if (isNode(p)) yield* walk(p); };
const characters = function* (n) { if (!n) return; if (isToken(n)) yield n; else if (isNode(n)) for (const p of n.parts) yield* characters(p); };
const nodeText = n => [...characters(n)].map(t => t.char).join('');
return {isNode:isNode, isToken:isToken, hole:hole, children:children, digits:digits, walk:walk, characters:characters, nodeText:nodeText};
})();
const module_1 = (()=>{
const {isNode:isNode, isToken:isToken}=module_0;

// Orthogonal structural behaviors. A list has Chain; an operator combines
// Priority with either Chain (one AC operation) or a binary pair.
class ChainBehavior {
  static mark(node, operator = null) {
    node.meta.behavior = 'chain';
    if (operator) node.meta.operatorKey = operator;
    return node;
  }
  static extend(assembler, node, separator, role, next) {
    assembler.append(separator, node, role);
    if (next) node.parts.push(next);
    return node;
  }
  static compatible(node, kind, spec) {
    return node.kind === kind && !node.meta.grouped && spec.chain &&
      node.meta.behavior === 'chain' && node.meta.operatorKey === spec.key;
  }
  static valid(node, role, minimum = 2) {
    const body = node.parts.filter(p => isNode(p) || p.hole || isToken(p) && p.role === role);
    return body.length >= minimum * 2 - 1 && body.every((p, i) => i % 2 ? isToken(p) && p.role === role : isNode(p));
  }
}

class PriorityBehavior {
  static link(assembler, old, token, next, { kind, role, spec, table, domain }) {
    if (old.kind === kind && !old.meta.grouped && old.meta.domain === domain) {
      const previous = table[old.meta.operator];
      if (spec.priority > previous.priority || spec.priority === previous.priority && spec.associativity === 'right') {
        const at = old.parts.findLastIndex(p => isNode(p) || p.hole);
        old.parts[at] = this.link(assembler, old.parts[at], token, next, { kind, role, spec, table, domain });
        return old;
      }
      if (ChainBehavior.compatible(old, kind, spec)) return ChainBehavior.extend(assembler, old, token, role, next);
    }
    if (domain === 'arithmetic' && old.kind === 'unod' && old.meta.position === 'prefix' && spec.priority > old.meta.priority) {
      old.parts[1] = this.link(assembler, old.parts[1], token, next, { kind, role, spec, table, domain });
      return old;
    }
    const node = assembler.make(kind, token.id, [old], {
      operator: token.char, operatorKey: spec.key, priority: spec.priority, domain,
      behavior: spec.chain ? 'chain' : 'binary', associative: !!spec.chain, commutative: !!spec.chain
    });
    return ChainBehavior.extend(assembler, node, token, role, next);
  }
  static valid(node, role) {
    return ChainBehavior.valid(node, role) && (node.meta.behavior === 'chain' || node.parts.filter(isNode).length === 2);
  }
}
return {ChainBehavior:ChainBehavior, PriorityBehavior:PriorityBehavior};
})();
// One detached recursive interpreter. Providers supply data, never algorithms
// or source text. Block and semantic factories preserve the same operation tree.
const module_registry_expansion=(()=>{
  const clone=value=>structuredClone(value);
  function validate(expression,depth=0){
    if(depth>64||!Array.isArray(expression))throw Error('Некорректное коэффициентное выражение');
    const [op,...args]=expression;
    if(['integer','decimal'].includes(op)){
      if(args.length!==1||typeof args[0]!=='string'||args[0].length>128||!(op==='integer'?/^[+-]?\d+$/u:/^[+-]?\d+(?:\.\d+)?$/u).test(args[0]))throw Error('Коэффициент должен хранить точные десятичные цифры');
    }else if(['symbol','parameter'].includes(op)){
      if(args.length!==1||typeof args[0]!=='string'||!args[0]||args[0].length>128)throw Error('Некорректное имя коэффициента');
    }else if(op==='ref'){
      if(args.length!==2||!['constant','coefficient','law','prefix','scale','offset'].includes(args[0])||typeof args[1]!=='string'||!args[1])throw Error('Некорректная ссылка коэффициента');
    }else if(['+','-','*','/','^'].includes(op)){
      if(args.length!==2)throw Error('Коэффициентная операция требует два операнда');args.forEach(a=>validate(a,depth+1));
    }else if(op==='neg'){
      if(args.length!==1)throw Error('Отрицание требует один операнд');validate(args[0],depth+1);
    }else if(op==='call'){
      if(!['sin','cos','Delta'].includes(args[0])||args.length!==2)throw Error('Неизвестная функция коэффициента');validate(args[1],depth+1);
    }else throw Error('Неизвестная операция коэффициента: '+op);
    return true;
  }
  function expand(root,options={}){
    const block=options.representation?options.representation==='blocks':Array.isArray(root?.parts),
      R=options.measurements||module_units.catalogue,catalogue=options.catalogue||options.physicsSession?.catalogue||module_fis_data.store.catalogue,
      target=options.target||'SI',destination=target==='SI'?null:R.transforms.find(t=>t.id===target||t.symbols.includes(target));
    if(target!=='SI'&&!destination)throw Error('Неизвестная целевая шкала');
    const rows=options.rows||options.physicsSession?.inspect(block?module_tree.buildExpressionTree(root):root,R)||[],
      selections=new Map(rows.filter(r=>!r.ordinary&&r.selection).map(r=>[block?r.block_id:r.id,r])),
      usages=new Map(rows.filter(r=>r.selection).map(r=>[r.selection.key,r.selection])),expansions=[];
    let serial=0,work=0;
    const kids=n=>block?n.parts?.filter(module_0.isNode)||[]:n.children||[];
    const sources=n=>block?[...module_0.characters(n)].map(t=>t.id):[n.blockId||n.id].filter(Boolean);
    const token=(char,role,ids)=>({id:'expanded:token:'+ ++serial,char,role,origin:'DERIVED',sourceIds:[...ids]});
    const make=(kind,children,extra={},ids=[])=>{
      const id='expanded:node:'+ ++serial;
      if(!block)return {kind,id,children,...extra,derived:true,sourceIds:[...ids]};
      const parts=children;for(const p of parts)if(module_0.isToken(p))p.owner=id;
      return {kind,id,parts,meta:{...extra,derived:true,sourceIds:[...ids]}};
    };
    const integer=(text,ids=[],slot)=>{
      text=String(text);const negative=text.startsWith('-'),unsigned=text.replace(/^[+-]/u,'');
      const leaf=block?make('integer',Array.from(unsigned,c=>token(c,'digits',ids)),slot?{slot}:{},ids):make('integer',[],{value:unsigned},ids);
      return negative?unary(leaf,ids,slot):leaf;
    };
    const unary=(n,ids=[],slot)=>block?make('unod',[token('−','operator',ids),n],{position:'prefix',priority:30,...(slot?{slot}:{})},ids):make('unod',[n],{operator:'−',position:'prefix'},ids);
    const number=(text,ids=[])=>{
      text=String(text);const negative=text.startsWith('-'),[whole,fraction]=text.replace(/^[+-]/u,'').split('.');
      const children=[integer(whole,ids)];
      if(fraction){if(block)children.push(token(',','decimal',ids));children.push(block?make('fractional',Array.from(fraction,c=>token(c,'digits',ids)),{},ids):make('fractional',[],{value:fraction},ids));}
      const result=make('number',children,block?{}:{decimal:fraction?',':null},ids);return negative?unary(result,ids):result;
    };
    const bin=(a,op,b,ids=[],domain='arithmetic')=>block?
      make('binod',[a,token(op,'operator',ids),b],{operator:op,operatorKey:op,domain,priority:op==='^'?40:['*','/'].includes(op)?20:10,behavior:'binary',...(domain==='dimension'&&op==='^'?{rightSlot:'dimension.power'}:{})},ids):
      make('binod',[a,b],{operator:op},ids);
    const symbol=(name,ids=[])=>make('variable',[block?make('variable_base',Array.from(name,c=>token(c,'name',ids)),{},ids):make('variable_base',[],{value:name},ids)],{},ids);
    const call=(name,arg,ids)=>make('function',[
      block?make('function_name',Array.from(name,c=>token(c,'name',ids)),{},ids):make('function_name',[],{value:name},ids),make('argument_list',[arg],{},ids)
    ],{},ids);
    const unit=(registration,spelling,ids=[])=>block?
      make('dimension_unit',Array.from(spelling,c=>token(c,'unit_name',ids)),{registration},ids):
      make('unit_atom',[],{unitId:registration.unitId},ids);
    const unitRegistration=id=>({unitId:id,prefixId:null,transformId:null,power:0,scale:'1',offset:'0'});
    const coherent=vector=>catalogue?.units.find(u=>u.factor===1&&!u.offset&&u.dimension_vector.every((p,i)=>String(p)===String(vector[i])));
    const dimensional=(scalar,record,ids)=>{
      if(options.coefficientOnly)return scalar;
      let dimension=null;const named=coherent(record.dimension_vector);
      if(named)dimension=unit(unitRegistration(named.unit_id),named.symbols[0],ids);
      else for(let i=0;i<record.dimension_vector.length;i++){
        const power=String(record.dimension_vector[i]);if(power==='0')continue;
        const basis=record.dimension_vector.map((_,j)=>i===j?1:0),base=coherent(basis);
        if(!base)throw Error('Не найдена базовая единица СИ для константы');
        let term=unit(unitRegistration(base.unit_id),base.symbols[0],ids);
        if(power!=='1')term=bin(term,'^',integer(power,ids,'dimension.power'),ids,'dimension');
        dimension=dimension?bin(dimension,'*',term,ids,'dimension'):term;
      }
      if(!dimension)return scalar;
      return block?make('quantity',[scalar,make('dimension',[dimension],{physicalDimension:record.dimension_vector},ids)],{expanded:true,constantId:record.quantity_id},ids):bin(scalar,'*',dimension,ids);
    };
    function resolve(kind,id){
      if(kind==='usage'||kind==='constant'){
        const record=kind==='usage'?usages.get(id):catalogue?.quantities.find(q=>q.id===id),value=record?.coefficient_value;
        if(!value)throw Error('Нет коэффициентного значения константы '+id);
        return {...value,kind,id};
      }
      if(kind==='coefficient'){
        const index=catalogue?.coefficientIndex,label=index?.byLaw.get(id)?.coefficient||id,expression=index?.expressions.get(label);
        if(!expression)throw Error('Неизвестный коэффициент закона '+id);return {expression,exact:true,kind,id,source:catalogue.source};
      }
      if(kind==='law'){
        const expression=catalogue?.coefficientIndex.lawExpressions.get(id);
        if(!expression)throw Error('unknown-law');return {expression,exact:true,kind,id,source:catalogue.source};
      }
      if(kind==='prefix'){
        const p=R.prefixes.find(p=>p.id===id);if(!p)throw Error('Неизвестная приставка '+id);
        return {expression:['^',['integer','10'],['integer',String(p.power)]],exact:true,kind,id,source:R.source};
      }
      const transform=R.transforms.find(t=>t.id===id);if(!transform)throw Error('Неизвестная шкала '+id);
      return {expression:['decimal',transform[kind]],exact:true,kind,id,source:R.source};
    }
    const signed=n=>block?module_units.signedText(n):(()=>{const r=module_fis_data.structural.literal(n);return r?.d===1n?String(r.n):'';})();
    function form(n){
      if(!n||n.hole)return null;const children=kids(n);
      if(n.kind==='quantity')return n.dotchinQuantity?null:{quantity:n,powers:[]};
      if(n.kind==='expression'&&children.length===1)return form(children[0]);
      if(n.kind==='binod'&&(block?n.meta.operatorKey:n.operator)==='^'&&(!block||n.meta.domain!=='dimension')){
        const base=form(children[0]),power=signed(children[1]);
        if(base&&power)return {...base,powers:[...base.powers,{text:power,ids:sources(children[1])}]};
      }
      return null;
    }
    function quantity(n,powers,stack){
      const [scalar,dim]=kids(n),body=kids(dim)[0],leaf=block?module_units.unitLeaf(dim):body?.kind==='dimension_unit'?body:kids(body)[0],
        reg=block?leaf?.meta.registration:leaf?.registration,power=block?module_units.powerText(dim):dim.power;
      if(!reg||!power)return copyNode(n,stack);
      const entry=R.units.find(u=>u.id===reg.unitId);if(!entry)throw Error('Единица отсутствует в реестре');
      const leafIds=sources(leaf),prefix=R.prefixes.find(p=>p.id===reg.prefixId),spelling=block?module_0.nodeText(leaf):leaf.value,
        prefixWidth=prefix?.symbols.find(s=>spelling.startsWith(s))?.length||0,
        prefixIds=block&&prefixWidth?leaf.parts.filter(module_0.isToken).slice(0,prefixWidth).map(t=>t.id):leafIds,
        unitIds=block&&prefixWidth?leaf.parts.filter(module_0.isToken).slice(prefixWidth).map(t=>t.id):leafIds,
        exponent=body?.kind==='binod'?kids(body)[1]:null,exponentIds=exponent?sources(exponent):leafIds;
      let value=visit(scalar,stack),dimension;
      if(reg.prefixId){
        let factor=visit(['ref','prefix',reg.prefixId],stack,prefixIds);
        if(exponent)factor=bin(factor,'^',integer(power,exponentIds,'dimension.power'),exponentIds);
        value=bin(value,'*',factor,prefixIds);
      }
      if(reg.transformId){
        let scale=visit(['ref','scale',reg.transformId],stack,leafIds);
        if(exponent&&reg.offset==='0')scale=bin(scale,'^',integer(power,exponentIds,'dimension.power'),exponentIds);
        value=bin(value,'*',scale,leafIds);
        if(reg.offset!=='0')value=bin(value,'+',visit(['ref','offset',reg.transformId],stack,leafIds),leafIds);
      }
      const inverse=destination?.unit===entry.id?destination:null;
      if(inverse){
        if(BigInt(power)!==1n)throw Error('Аффинная шкала требует первой степени исходной величины');
        value=bin(value,'*',number(inverse.inverseScale,leafIds),leafIds);
        if(inverse.inverseOffset!=='0')value=bin(value,'+',number(inverse.inverseOffset,leafIds),leafIds);
      }
      dimension=unit(unitRegistration(entry.id),inverse?.inverseSymbol??entry.symbol,unitIds);
      if(exponent)dimension=bin(dimension,'^',integer(power,exponentIds,'dimension.power'),exponentIds,'dimension');
      for(const p of powers){
        value=bin(value,'^',integer(p.text,p.ids,'quantity.power'),p.ids);
        if(block)value.meta.powerScope='quantity';
        dimension=bin(dimension,'^',integer(p.text,p.ids,'dimension.power'),p.ids,'dimension');
      }
      return block?{...clone(n),parts:[value,make('dimension',[dimension],{unitId:entry.id},unitIds)],meta:{...clone(n.meta),expanded:true,powerScope:powers.length?'quantity':'dimension',targetScale:inverse?.id??'SI'}}:bin(value,'*',dimension,leafIds);
    }
    const copyNode=(n,stack)=>block?{...clone(n),parts:n.parts.map(p=>module_0.isNode(p)?visit(p,stack):clone(p))}:{...clone(n),children:(n.children||[]).map(c=>visit(c,stack))};
    // Expand Dotchin unit leaves as exact factors on the coherent SI basis.
    function dotchinUnit(n) {
      const r=n.registration,ids=sources(n),makeInteger=x=>integer(String(x),ids);
      let value=number(r.scale.numerator,ids);
      if(r.scale.denominator!=='1')value=bin(value,'/',makeInteger(r.scale.denominator),ids);
      for(const p of r.prefixes)value=bin(value,'*',bin(makeInteger(p.radix),'^',makeInteger(p.exponent),ids),ids);
      if(!options.coefficientOnly)for(const [axis,power] of Object.entries(r.dimensions)){
        const atom=make('unit_atom',[],{unitId:'si:'+axis},ids);
        const factor=power===1?atom:bin(atom,'^',makeInteger(power),ids);
        value=bin(value,'*',factor,ids);
      }
      return value;
    }
    function visit(n,stack=[],ids=[]){
      if(++work>(options.maxWork||10000)||stack.length>64)throw Error('Предел рекурсивного раскрытия коэффициентов');
      if(Array.isArray(n)){
        const [op,...args]=n;
        if(['integer','decimal'].includes(op))return number(args[0],ids);
        if(['+','-','*','/','^'].includes(op))return bin(visit(args[0],stack,ids),op,op==='^'&&args[1][0]==='integer'?integer(args[1][1],ids):visit(args[1],stack,ids),ids);
        if(op==='neg')return unary(visit(args[0],stack,ids),ids);
        if(op==='call')return call(args[0],visit(args[1],stack,ids),ids);
        if(op==='symbol')return symbol(args[0],ids);
        if(op==='parameter'){
          const binding=options.bindings?.[args[0]];
          if(!binding&&options.requireBindings&&args[0]!=='M001.pi')throw Error('missing-role');
          return binding?visit(binding,stack,ids):symbol(args[0]==='M001.pi'?'pi':args[0],ids);
        }
        if(op==='ref'){
          const [kind,id]=args,key=kind+':'+id;if(stack.includes(key))throw Error('Цикл раскрытия: '+[...stack,key].join(' → '));
          const record=resolve(kind,id);validate(record.expression);
          if(options.exactOnly!==false&&record.exact===false)throw Error('Приближённая константа не является точным равенством: '+id);
          expansions.push({...record,expression:clone(record.expression),sourceIds:[...ids]});
          return visit(record.expression,[...stack,key],ids);
        }
        throw Error('Неизвестное коэффициентное выражение');
      }
      if(!n||n.hole)return clone(n);
      if(!block&&options.units!==false&&n.kind==='dimension_unit'&&n.registration?.dotchin)return dotchinUnit(n);
      if(!block&&options.units!==false&&n.dotchinQuantity){
        return bin(visit(n.children[0],stack),'*',visit(n.children[1].children[0],stack),sources(n));
      }
      const selection=selections.get(block?n.id:n.id)?.selection,record=n.coefficient_value?{coefficient_value:n.coefficient_value}:selection;
      const physical=selection||n.physical_record;
      if(!block&&options.units!==false&&physical?.kind==='unit'){
        const entry=R.units.find(u=>u.id===physical.unit_id);if(!entry)throw Error('Единица отсутствует в реестре');
        const quantityNode={kind:'quantity',children:[number('1'),{kind:'dimension',power:'1',children:[{kind:'dimension_unit',registration:{unitId:entry.baseId||entry.id,prefixId:null,transformId:entry.transformId||null,scale:entry.scale||'1',offset:entry.offset||'0'},children:[]}]}]};
        return quantity(quantityNode,[],stack);
      }
      if(options.constants!==false&&record?.coefficient_value&&(options.exactOnly===false||record.coefficient_value.exact)){
        let value;
        if(selection){usages.set(selection.key,selection);value=visit(['ref','usage',selection.key],stack,sources(n));}
        else{validate(record.coefficient_value.expression);value=visit(record.coefficient_value.expression,stack,sources(n));}
        return dimensional(value,selection||n.physical_record||record,sources(n));
      }
      if(options.units!==false){const qform=form(n);if(qform&&(n.kind==='quantity'||qform.powers.length))return quantity(qform.quantity,qform.powers,stack);}
      return copyNode(n,stack);
    }
    if(Array.isArray(root))validate(root);
    return {tree:visit(root),expansions,work,exact:expansions.every(e=>e.exact!==false)};
  }
  // A detached SI scalar view, after dimensional validation. All conversions
  // still use expand; erasing a coherent basis unit never erases its scale.
  function scalar(root,options={}){
    const result=expand(root,{...options,representation:'expression',coefficientOnly:true});
    const strip=n=>{
      if(n.kind==='unit_atom'||n.kind==='dimension_unit')return {kind:'number',children:[{kind:'integer',value:'1',children:[]}]};
      return {...n,children:(n.children||[]).map(strip)};
    };
    return {...result,tree:strip(result.tree)};
  }
  return {validate,expand,scalar,coefficient:(id,options={})=>expand(['ref','coefficient',id],options),constant:(id,options={})=>expand(['ref','constant',id],options),law:(id,options={})=>expand(['ref','law',id],options)};
})();


const module_units = (()=>{
const {isNode,isToken,children,characters,walk}=module_0;
const catalogue={
  "version": "github-adapter / 2026-10-31",
  "caseSensitive": true,
  "units": [],
  "prefixes": [],
  "transforms": [],
  "integerPowers": {
    "slot": "dimension.power",
    "allowedKinds": [
      "integer",
      "unod"
    ],
    "contentRole": "digits",
    "first": "0123456789",
    "rest": "0123456789",
    "minimumDigits": 1,
    "limit": "dimensionExponentDigits",
    "maximumDigits": 2,
    "unary": {
      "maxDepth": 1,
      "position": "prefix",
      "operandKinds": [
        "integer"
      ],
      "operators": [
        {
          "key": "+",
          "symbols": [
            "+",
            "⁺"
          ]
        },
        {
          "key": "-",
          "symbols": [
            "-",
            "−",
            "⁻"
          ]
        }
      ]
    }
  },
  "quantityPowers": {
    "slot": "quantity.power",
    "integerRule": "integerPowers",
    "binding": "whole-quantity",
    "conversionOrder": [
      "scale",
      "offset",
      "power"
    ],
    "defaultTarget": "SI"
  },
  "names": {
    "caseSensitive": true,
    "functions": [
      "sin",
      "cos",
      "tg",
      "ctg",
      "log",
      "sqrt",
      "root",
      "ln",
      "lg",
      "f",
      "g"
    ],
    "variables": [
      "pi"
    ],
    "callRequired": ["sin","cos","tg","ctg","log","sqrt","root","ln","lg"],
    "joinedUnits": "registered-unit-and-prefix-spellings",
    "unknownLetters": "implicit-product",
    "beforeGroup": {
      "registeredFunction": "call",
      "other": "implicit-product"
    }
  },
  "nameRecognition": {
    "maximumPrefixes": 1,
    "unresolved": "draft",
    "onFocusExit": "variable",
    "lockAfterRecognition": true,
    "deferAmbiguousExact": true
  }
};
const superscript={'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9'};
const space=c=>[' ','\u00a0','\u202f'].includes(c);
// Recognition starts at the registered base suffix. The remainder can only be
// one separately registered prefix; casing is never normalised.
function resolve(text,R=catalogue){
  for(const u of R.units)for(const symbol of [...u.symbols].sort((a,b)=>b.length-a.length)){
    if(!text.endsWith(symbol))continue;
    const remainder=text.slice(0,text.length-symbol.length);
    if(!remainder)return {unitId:u.baseId||u.id,prefixId:null,transformId:u.transformId||null,power:0,scale:u.scale||'1',offset:u.offset||'0'};
    const prefix=R.prefixes.find(p=>u.prefixes.includes(p.id)&&p.symbols.includes(remainder));
    if(prefix&&(R.nameRecognition?.maximumPrefixes??1)>=1)return {unitId:u.baseId||u.id,prefixId:prefix.id,transformId:u.transformId||null,power:prefix.power,scale:u.scale||'1',offset:u.offset||'0'};
  }
  const transform=R.transforms.find(t=>t.symbols.includes(text));
  return transform?{unitId:transform.unit,prefixId:null,transformId:transform.id,power:0,scale:transform.scale,offset:transform.offset}:null;
}
function spellings(R=catalogue){
  return R.units.flatMap(u=>u.symbols.flatMap(symbol=>[symbol,...R.prefixes.filter(p=>u.prefixes.includes(p.id)).flatMap(p=>p.symbols.map(prefix=>prefix+symbol))]))
    .concat(R.transforms.flatMap(t=>t.symbols));
}
const continuations=(text,R=catalogue)=>spellings(R).filter(s=>s.startsWith(text));
const unitLeaf=dim=>[...walk(dim)].find(n=>n.kind==='dimension_unit');
const exponentNode=dim=>dim.parts[0]?.kind==='binod'?children(dim.parts[0])[1]:null;
const integerText=n=>n?.parts.filter(p=>isToken(p)&&p.role==='digits').map(t=>superscript[t.char]??t.char).join('')||'';
const signedText=n=>{if(!n||n.hole)return '';if(n.kind==='integer')return integerText(n);if(n.kind==='unod'){const sign=n.parts.find(p=>isToken(p)&&p.role==='operator')?.char,body=signedText(children(n)[0]);return body?(['-','−','⁻'].includes(sign)?'-':'+')+body:'';}return '';};
const powerText=dim=>dim.parts[0]?.kind==='binod'?signedText(exponentNode(dim)):'1';
const registration=q=>unitLeaf(children(q).find(n=>n.kind==='dimension'))?.meta.registration;
// Inspect existing blocks only. A power outside a grouped quantity has its own
// scope; it must never be confused with the power inside the dimension block.
function quantityForm(n){
  if(!isNode(n)||n.parts.some(p=>p.hole))return null;
  const kids=children(n);
  if(n.kind==='quantity')return {quantity:n,powers:[]};
  if(n.kind==='expression'&&kids.length===1)return quantityForm(kids[0]);
  if(n.kind==='binod'&&n.meta.operatorKey==='^'&&n.meta.domain!=='dimension'&&kids.length===2){
    const base=quantityForm(kids[0]),text=signedText(kids[1]);
    if(base&&text)return {...base,powers:[...base.powers,{node:kids[1],text,anchor:n.parts.find(p=>p.role==='operator')?.id??[...characters(kids[1])][0]?.id}]};
  }
  return null;
}
const targetTransform=(R,target)=>!target||target==='SI'?null:R.transforms.find(t=>t.id===target||t.symbols.includes(target));
const rational=matchinRationals.rationalWithZeroError(()=>Error('Division by zero'));
function decimal(text){const sign=text.startsWith('-')?-1n:1n;const [a,b='']=text.replace(/^[-+]/,'').split(/[.,]/);return rational(sign*BigInt((a||'0')+b),10n**BigInt(b.length));}
const mul=(a,b)=>rational(a.n*b.n,a.d*b.d);
const add=(a,b)=>rational(a.n*b.d+b.n*a.d,a.d*b.d);
function pow(a,n){if(n>1000n||n< -1000n)throw Error('Symbolic exponent');return n<0n?rational(a.d**(-n),a.n**(-n)):rational(a.n**n,a.d**n);}
function evaluate(n){
  const kids=children(n);
  if(n.kind==='integer')return decimal(integerText(n));
  if(n.kind==='number'){
    const int=kids.find(k=>k.kind==='integer'),frac=kids.find(k=>k.kind==='fractional');
    if(frac&&children(frac).length)throw Error('Periodic scalar remains symbolic');
    return decimal(integerText(int)+(frac?'.'+integerText(frac):''));
  }
  if(n.kind==='expression'&&kids.length===1)return evaluate(kids[0]);
  if(n.kind==='unod'&&n.meta.position==='prefix'){
    const op=n.parts.filter(p=>isToken(p)&&p.role==='operator').map(p=>p.char).join('');
    if(!['+','-','−','⁺','⁻'].includes(op))throw Error('Symbolic unary');const x=evaluate(kids[0]);return ['+','⁺'].includes(op)?x:rational(-x.n,x.d);
  }
  if(n.kind==='binod'){
    const op=n.meta.operatorKey;let value=evaluate(kids[0]);
    for(const k of kids.slice(1)){const b=evaluate(k);if(op==='+')value=add(value,b);else if(op==='-')value=add(value,rational(-b.n,b.d));else if(op==='*')value=mul(value,b);else if(op==='/')value=mul(value,rational(b.d,b.n));else if(op==='^'&&b.d===1n)value=pow(value,b.n);else throw Error('Symbolic binary');}return value;
  }
  throw Error('Symbolic scalar');
}
function format(a){
  if(a.d===1n)return String(a.n);
  let d=a.d,twos=0,fives=0;while(d%2n===0n){d/=2n;twos++;}while(d%5n===0n){d/=5n;fives++;}
  const places=Math.max(twos,fives);if(d!==1n||places>100)return `${a.n}/${a.d}`;
  const scaled=a.n*(10n**BigInt(places)/a.d),negative=scaled<0n,text=String(negative?-scaled:scaled).padStart(places+1,'0');
  return (negative?'-':'')+text.slice(0,-places)+','+text.slice(-places).replace(/0+$/,'');
}
function normalized(root,R=catalogue,target=R.quantityPowers.defaultTarget){
  const form=quantityForm(root);if(!form)return null;
  const q=form.quantity,reg=registration(q),dim=children(q).find(n=>n.kind==='dimension');if(!reg)return null;
  const unit=R.units.find(u=>u.id===reg.unitId),basePower=powerText(dim);if(!basePower)return null;
  const power=form.powers.length?String(form.powers.reduce((n,p)=>n*BigInt(p.text),BigInt(basePower))):basePower;
  const temperature=(unit.dimension==='temperature'||unit.dimension==='[Θ]')&&BigInt(basePower)===1n;
  const read=destination=>{
    const result=quantityForm(expand(root,R,destination))?.quantity;
    return {value:format(evaluate(children(result)[0])),symbol:unitLeaf(children(result)[1]).parts.filter(isToken).map(t=>t.char).join('')};
  };
  try{
    const value=read(target),inverse=R.transforms.find(t=>t.unit===reg.unitId);
    let celsius=null;if(temperature&&inverse)try{celsius=read(inverse.id).value;}catch{}
    return {...value,power,temperature,celsius};
  }catch{return {value:null,symbol:unit.symbol,power,temperature:false,celsius:null};}
}
// A projection of registered structure. Derived glyphs never enter EDIT's tape.
// Repeated exponents keep source anchors; no input is reparsed here.
function expand(root,R=catalogue,target=R.quantityPowers.defaultTarget,options={}){
  return module_registry_expansion.expand(root,{...options,representation:'blocks',measurements:R,target}).tree;
}

return {catalogue,superscript,space,resolve,spellings,continuations,unitLeaf,exponentNode,powerText,registration,integerText,signedText,quantityForm,normalized,expand,evaluate,format};
})();

const module_2 = (()=>{
const {isNode:isNode, isToken:isToken, hole:hole, children:children, digits:digits, walk:walk, characters:characters}=module_0;
const {ChainBehavior:ChainBehavior, PriorityBehavior:PriorityBehavior}=module_1;

// Executable registry laws for the fifteen image types.
// They issue offers and perform the selected placement within the common route.
const executor = {
// The same executable boundary predicates serve ordinary offers and prospective
// offers. A vocabulary entry alone never supplies a prospective address.
offers() {
    const out = this.enclosures.assemblyOffers(this), R = this.R, f = this.frame;
    this.denials = [];
    const prospective = kind => ({ id: `new:${kind}:${f.target?.id || f.exp?.id}`, kind });
    const available = (n, role = 'digits') => {
      const allowed = n.parts.filter(p => isToken(p) && p.role === role).length < R.limits[R.blocks[n.kind].limit];
      if (!allowed) this.denials.push({ match: role === 'name' ? R.alphabets.letter : R.alphabets.digit, reason: 'Превышен лимит длины контента', owner: n.id });
      return allowed;
    };
    const add = (...a) => this.offer(out, ...a);
    if (f.frameKind === 'period') {
      if (available(f.node)) add('period.fill', f.node, 'digits', '0…9', c => R.alphabets.digit(c), t => this.fillLeaf(f.node, t));
      return out;
    }
    if (f.frameKind === 'indices') {
      const list = f.node, last = list.meta.items.at(-1);
      const first = last.ids.length ? this.tokens.find(t => t.id === last.ids[0])?.char : null;
      const contentAccepts = first ? (R.alphabets.digit(first) ? R.alphabets.digit : R.alphabets.letter) : R.alphabets.index;
      if (last.ids.length >= R.limits.index) this.denials.push({ match: contentAccepts, reason: 'Превышен лимит длины индекса', owner: list.id });
      if (last.ids.length < R.limits.index) add('indices.fill', list, `index:${last.id}`, first ? (R.alphabets.digit(first) ? '0…9' : 'буква') : 'буква / цифра', c => contentAccepts(c), t => {
        if (last.ids.length >= R.limits.index) return { reject: 'Лимит длины индекса' };
        const previous = last.ids.map(id => this.tokens.find(v => v.id === id)?.char || '').join('');
        if (previous && R.alphabets.digit(previous[0]) !== R.alphabets.digit(t.char)) return { reject: 'Цифровой и именной контент индекса не сливаются' };
        this.append(t, list, `index:${last.id}`); last.ids.push(t.id);
      });
      if (last.ids.length) add('indices.separator', list, 'separator', ',', c => c === ',', t => {
        ChainBehavior.extend(this, list, t, 'separator'); list.meta.items.push({ id: t.id, ids: [] });
      }, { ambiguity: 'индекс', choice: 'Следующий индекс' });
      this.enclosures.inheritedOffers(this,out);
      return out;
    }
    const last = f.last;
    const number = last?.kind === 'number' ? last : null;
    if (number && !f.expecting) {
      const frac = children(number).find(n => n.kind === 'fractional');
      const integer = children(number).find(n => n.kind === 'integer');
      const period = frac && children(frac).find(n => n.kind === 'periodic');
      if (!period && available(frac || integer)) add('number.fill', frac || integer, 'digits', '0…9', c => R.alphabets.digit(c), t => this.fillLeaf(frac || integer, t));
      if (!frac) add('number.decimal', number, 'decimal', R.decimal.join(' '), c => R.decimal.includes(c), t => {
        this.append(t, number, 'decimal'); number.parts.push(this.make('fractional', t.id));
      }, { ambiguity: 'дробь', choice: 'Десятичная запятая' });
    }
    if (last?.kind === 'variable' && !f.expecting) {
      const base = children(last).find(n => n.kind === 'variable_base');
      if (!last.meta.indexed && available(base, 'name')) add('name.fill', base, 'name', 'буква', c => R.alphabets.letter(c), t => this.fillLeaf(base, t, 'name'));
      if (!last.meta.indexed) add('variable.indices', last, 'index_list', '_', c => c === '_', t => {
        const list = ChainBehavior.mark(this.make('index_list', t.id, [], { items: [{ id: t.id, ids: [] }] }));
        this.append(t, list, 'base_separator'); last.parts.push(list); last.meta.indexed = true;
        this.stack.push({ frameKind: 'indices', node: list, parent: f, exp: f.exp });
      });
    }
    if (f.expecting) {
      add('operand.number', prospective('number'), 'operand', '0…9', c => R.alphabets.digit(c), t => {
        const leaf = this.make('integer', t.id); this.append(t, leaf, 'digits'); this.attach(f, this.make('number', t.id, [leaf]));
      });
      add('operand.variable', prospective('variable'), 'operand', 'буква', c => R.alphabets.letter(c), t => {
        const base = this.make('variable_base', t.id); this.append(t, base, 'name'); this.attach(f, this.make('variable', t.id, [base]));
      });
      add('unary.prefix', prospective('unod'), 'operand', R.blocks.unod.prefix.join(' '), c => R.blocks.unod.prefix.includes(c), t => {
        const h = hole(t.id), n = this.make('unod', t.id, [], { position: 'prefix', priority: R.blocks.unod.priority });
        this.append(t, n, 'operator'); n.parts.push(h); this.attach(f, n); f.target = h; f.expecting = true; f.last = null;
      });
    } else {
      if (last?.kind !== 'collection') add('binary.link', prospective('binod'), 'operator', Object.keys(R.arithmetic).join(' '), c => Object.hasOwn(R.arithmetic, c), t => this.binary(f, t));
      if (last?.kind !== 'collection') add('unary.postfix', prospective('unod'), 'operator', R.blocks.unod.postfix.join(' '), c => R.blocks.unod.postfix.includes(c), t => {
        const n = this.make('unod', t.id, [], { position: 'postfix', priority: 60 });
        this.wrapLast(f, n); this.append(t, n, 'operator'); f.last = n;
      });
      if (last?.kind !== 'collection' && this.relationAllowed(f) && (!f.relation || !f.relation.meta.comparison)) add('relation.link', f.relation || f.exp, 'comparison', R.comparison.join(' '), c => R.comparison.includes(c), t => this.comparison(f, t));
      if (this.relationAllowed(f) && (f.relation?.meta.comparison && this.complete(f.relation) || last?.kind === 'collection' && this.complete(last))) add('collection.link', f.collection || prospective('collection'), 'logical', Object.keys(R.logical).join(' '), c => Object.hasOwn(R.logical, c), t => this.logical(f, t));
    }
    if (f.relation?.meta.comparison && f.expecting && !f.exp.parts.some(p => !p.hole)) {
      const op = f.relation.parts.find(p => isToken(p) && p.role === 'comparison');
      const opText = f.relation.parts.filter(p => isToken(p) && p.role === 'comparison').map(t => t.char).join('');
      const extensions = Object.keys(R.comparisonExtensions).filter(v => v.startsWith(opText) && v.length === opText.length + 1);
      if (extensions.length) add('relation.extend', f.relation, 'comparison', extensions.map(v => v.at(-1)).join(' '), c => extensions.includes(opText + c), t => {
        const rhs = f.relation.parts.pop(); this.append(t, f.relation, 'comparison'); f.relation.parts.push(rhs); f.relation.meta.comparison = R.comparisonExtensions[opText + t.char];
      });
    }
    if (f.frameKind === 'arguments') {
      const list = f.node;
      if (!f.expecting) add('arguments.separator', list, 'separator', R.blocks.argument_list.separator.join(' '), c => R.blocks.argument_list.separator.includes(c), t => this.nextArgument(f, t), { ambiguity: 'аргумент', choice: 'Следующий аргумент' });
    }
    return out;
  },
relationAllowed(f) { return f.frameKind === 'root' || f.frameKind === 'group' && f.allowCollection; },
fillLeaf(n, t, role = 'digits') {
    const max = this.R.limits[this.R.blocks[n.kind].limit];
    if (n.parts.filter(p => isToken(p) && p.role === role).length >= max) return { reject: 'Превышен лимит длины' };
    this.append(t, n, role);
  },
binary(f, t) {
    const spec = this.R.arithmetic[t.char], h = hole(t.id, 'right');
    const index = f.exp.parts.findIndex(p => isNode(p) || p.hole);
    f.exp.parts[index] = PriorityBehavior.link(this, f.exp.parts[index], t, h,
      { kind: 'binod', role: 'operator', spec, table: this.R.arithmetic, domain: 'arithmetic' });
    f.target = h; f.expecting = true; f.last = null;
  },
comparison(f, t) {
    let rel = f.relation;
    if (!rel) {
      const lhs = f.exp;
      // An enclosure changes its level, not the identities of its members.
      if (f.frameKind === 'group') {
        const opening = lhs.parts.shift(); const inner = this.make('expression', `lhs:${t.id}`, lhs.parts, {});
        rel = this.make('relation', t.id, [inner]);
        const col = this.make('collection', `group:${opening.id}`, [opening, rel], { grouped: true, closed: false, opener: opening.id, level: 'collection' });
        this.token(opening, col, 'open'); this.setRoot(f, col); f.collection = col; f.host = f.parent.exp;
        this.liftCollection(f, col);
      } else { rel = this.make('relation', t.id, [lhs]); this.setRoot(f, rel); }
      f.relation = rel;
    }
    this.append(t, rel, 'comparison'); rel.meta.comparison = t.char;
    const rhs = this.make('expression', `rhs:${t.id}`, [hole(t.id)]); rel.parts.push(rhs); f.exp = rhs; f.target = rhs.parts[0]; f.expecting = true; f.last = null;
  },
liftCollection(frame, col) {
    const parent = frame.parent;
    if (!parent || children(parent.exp).length !== 1 || children(parent.exp)[0] !== col) return;
    if (parent.collection && parent.relation && !parent.relation.meta.comparison) {
      this.replace(parent.collection, parent.relation, col); parent.relation = col; parent.last = col;
    } else if (parent.frameKind === 'root' && !parent.relation) {
      this.setRoot(parent, col); parent.last = col;
    } else if (parent.frameKind === 'group' && parent.allowCollection && !parent.relation) {
      const old = parent.root, opening = old.parts.find(p => p.role === 'open');
      const outer = this.make('collection', `group:${opening.id}`, [opening, col], { ...old.meta, level: 'collection' });
      this.token(opening, outer, 'open'); this.setRoot(parent, outer); parent.collection = outer; parent.relation = col; parent.last = col;
      this.liftCollection(parent, outer);
    }
  },
logical(f, t) {
    const exp = this.make('expression', `rel:${t.id}`, [hole(t.id)]);
    const rel = this.make('relation', `rel:${t.id}`, [exp]);
    const config = { kind: 'collection', role: 'logical', spec: this.R.logical[t.char], table: this.R.logical, domain: 'logical' };
    if (f.frameKind === 'group' && f.root.meta.grouped && !f.root.meta.closed) {
      const i = f.root.parts.findIndex(isNode);
      f.root.parts[i] = PriorityBehavior.link(this, f.root.parts[i], t, rel, config);
    } else this.setRoot(f, PriorityBehavior.link(this, f.root, t, rel, config));
    f.collection = f.root;
    f.relation = rel; f.exp = exp; f.target = exp.parts[0]; f.expecting = true; f.last = null;
  },
nextArgument(f, t) {
    const list = f.node;
    if (children(list).length >= this.R.limits.members) return { reject: 'Лимит числа аргументов' };
    const exp = this.make('expression', `arg:${t.id}`, [hole(t.id)]); ChainBehavior.extend(this, list, t, 'separator', exp);
    f.root = exp; f.published = exp; f.exp = exp; f.target = exp.parts[0]; f.last = null; f.expecting = true;
  },
syncArgumentScopes() {
    // The scope is execution state. A list owns its operand directly, as in the
    // image notation; it does not acquire an expression wrapper per item.
    for (const f of this.stack) if (f.frameKind === 'arguments') {
      const value = f.root.kind === 'expression' && !f.root.meta.grouped ? f.root.parts[0] : f.root;
      const i = f.node.parts.indexOf(f.published);
      if (i >= 0) f.node.parts[i] = value;
      f.published = value;
    }
  },
complete(n) {
    if (!isNode(n)) return false;
    if (n.parts.some(p => p?.hole)) return false;
    const kids = children(n), validKids = kids.every(k => this.complete(k));
    if (!validKids || !this.enclosures.boundaryComplete(n)) return false;
    switch (n.kind) {
      case 'integer': case 'variable_base': case 'function_name': return n.parts.some(isToken);
      case 'fractional': return digits(n).length > 0 || kids.some(k => k.kind === 'periodic');
      case 'periodic': return digits(n).length > 0;
      case 'number': return kids.some(k => k.kind === 'integer');
      case 'variable': return kids.some(k => k.kind === 'variable_base');
      case 'function': return kids.length === 2;
      case 'index_list': return n.meta.items.every(x => x.ids.length);
      case 'argument_list': return kids.length >= this.R.blocks.argument_list.min;
      case 'expression': return kids.length === 1 && !['collection', 'relation'].includes(kids[0].kind);
      case 'unod': return kids.length === 1;
      case 'binod': return PriorityBehavior.valid(n, 'operator');
      case 'relation': return kids.length === 2 && kids.every(k => k.kind === 'expression') && !!n.meta.comparison;
      case 'collection': return kids.every(k => k.kind === 'relation' || k.kind === 'collection') &&
        (n.meta.grouped ? kids.length === 1 : PriorityBehavior.valid(n, 'logical'));
      default: return false;
    }
  },
obligations() {
    const out = [];
    for (const n of walk(this.top.root)) {
      out.push(...this.enclosures.boundaryObligations(n));
      const ts = [...characters(n)], ids = ts.map(t => t.id);
      const add = (kind, causes, reason, zone = 'node') => out.push({ kind, owner: n.id, causes: causes.filter(Boolean), ids, zone, reason });
      if (n.kind === 'binod' && n.parts.some(p => p?.hole)) add('operand', n.parts.filter(isToken).slice(-1).map(t => t.id), 'Ожидается операнд', 'after');
      if (n.kind === 'unod' && n.parts.some(p => p?.hole)) add('operand', n.parts.filter(isToken).map(t => t.id), 'Ожидается операнд', 'after');
      if (n.kind === 'relation' && n.meta.comparison && !children(n).every(x => this.complete(x))) add('operand', n.parts.filter(isToken).map(t => t.id), 'Ожидается выражение отношения', 'after');
      if (n.kind === 'collection' && !n.meta.grouped) {
        const last = children(n).at(-1); if (last?.kind === 'relation' && !this.complete(last)) add('operand', n.parts.filter(p => p.role === 'logical').slice(-1).map(t => t.id), 'Ожидается целое отношение', 'after');
      }
      if ((n.kind === 'expression' || n.kind === 'collection') && n.meta.grouped && n.meta.closed && !children(n).length) add('empty', ts.map(t => t.id), 'Группа требует содержимого');
      if (n.kind === 'periodic' && !digits(n).length) add('empty', ts.filter(t => t.role !== 'digits').map(t => t.id), 'Период требует цифр');
      if (n.kind === 'argument_list') {
        if (n.meta.closed && !children(n).length) add('empty', ts.filter(t => t.role === 'open' || t.role === 'close').map(t => t.id), 'Список требует аргумента');
        const tail = n.parts.filter(p => isNode(p) || p?.hole).at(-1);
        const separators = n.parts.filter(p => p.role === 'separator');
        if (separators.length && tail?.hole) add('separator', [separators.at(-1).id], 'Ожидается следующий аргумент', 'after');
      }
      if (n.kind === 'index_list') {
        const item = n.meta.items.at(-1);
        if (!item.ids.length) add('separator', [n.parts.filter(p => p.role === 'separator' || p.role === 'base_separator').at(-1)?.id], 'Ожидается индекс', 'after');
      }
      if (n.kind === 'number') {
        const frac = children(n).find(k => k.kind === 'fractional');
        if (frac && !digits(frac).length && !children(frac).some(p => p.kind === 'periodic' && digits(p).length)) add('decimal', [n.parts.find(p => p.role === 'decimal')?.id], 'Ожидается дробная часть', 'after');
      }
    }
    for (const d of this.drafts) out.push({ kind: d.choices?.length ? 'ambiguity' : 'unplaced', owner: d.token.hint?.owner || d.token.address?.owner,
      causes: [d.token.id], ids: [d.token.id], zone: 'token', reason: d.reason, dependency: d.dependency, protected: d.token.wasAccepted && /^[\p{L}\p{M}0-9]$/u.test(d.token.char) });
    return out;
  }
};
return {executor:executor};
})();
const module_3 = (()=>{
const {executor:executor}=module_2;
// Normative order: Dochin 01, 24.10.2026 → the supplied 15-block notation.
// Symbol vocabulary and numerical budgets are an editable implementation profile.
const block = (name, family, slots, extra = {}) => ({ name, family, slots, ...extra });
const registry = {
  executor,
  version: 'dochin-01.2026-10-25 / enclosure-system / profile-8 / component-domains-2',
  limits: { symbols: 4096, nodes: 768, depth: 40, digits: 64, name: 64, index: 24, members: 128, interpretations: 128 },
  blocks: {
    unod: block('УНОД', 'operation', ['operator', 'operand'], { prefix: ['+', '-', '−', '√', '¬'], postfix: ['!'], circumfix: ['|', '|'], priority: 30, domainRules: [{id:'radicand',when:{operator:'√',position:'prefix'},operand:0,relation:'≥'}] }),
    binod: block('БИНОД', 'operation', ['operand…', 'operator…'], { behaviors: ['priority', 'chain'], domainRules: [{id:'denominator',when:{operator:'/'},operand:1,relation:'≠'}] }),
    integer: block('Целая часть', 'numeric', ['digits'], { alphabet: 'digit', limit: 'digits' }),
    fractional: block('Дробная часть', 'numeric', ['digits', 'periodic?'], { alphabet: 'digit', limit: 'digits' }),
    periodic: block('Периодическая часть', 'numeric', ['open', 'digits', 'close'], { alphabet: 'digit', limit: 'digits' }),
    number: block('Число', 'operand', ['integer', 'decimal?', 'fractional?']),
    variable_base: block('Основа переменной', 'named', ['name'], { alphabet: 'letter', limit: 'name' }),
    variable: block('Переменная', 'operand', ['base', 'index_list?']),
    function_name: block('Имя функции', 'named', ['name'], { alphabet: 'letter', limit: 'name' }),
    function: block('Функция', 'operand', ['name', 'argument_list'], {domainRules:[{id:'sqrt-radicand',when:{name:'sqrt',arity:1},argument:0,relation:'≥'},{id:'root-radicand',when:{name:'root',arity:2},argument:0,degreeArgument:1},{id:'root-degree',when:{name:'root',arity:2},argument:1,relation:'≠'}]}),
    index_list: block('Список индексов', 'list', ['index…'], { alphabet: 'index', separator: ',', min: 1, behaviors: ['chain'] }),
    argument_list: block('Список аргументов', 'list', ['open', 'argument…', 'close'], { separator: [',', ';'], min: 1, behaviors: ['chain'] }),
    expression: block('Выражение', 'expression', ['operand', 'group?']),
    relation: block('Отношение', 'relation', ['expression', 'comparison', 'expression']),
    collection: block('Коллекция', 'collection', ['relation…', 'logical…'], { min: 1, behaviors: ['priority', 'chain'] })
  },
  arithmetic: {
    '+': { key: '+', priority: 10, associativity: 'left', chain: true },
    '-': { key: '-', priority: 10, associativity: 'left' }, '−': { key: '-', priority: 10, associativity: 'left' },
    '*': { key: '*', priority: 20, associativity: 'left', chain: true },
    '×': { key: '*', priority: 20, associativity: 'left', chain: true }, '·': { key: '*', priority: 20, associativity: 'left', chain: true },
    '/': { key: '/', priority: 20, associativity: 'left' }, '÷': { key: '/', priority: 20, associativity: 'left' },
    '^': { key: '^', priority: 40, associativity: 'right' }
  },
  comparison: ['=', '≠', '<', '>', '≤', '≥'],
  comparisonExtensions: { '<=': '≤', '>=': '≥', '!=': '≠', '==': '=' },
  logical: {
    '∧': { key: '∧', priority: 40, associativity: 'left', chain: true },
    '&': { key: '∧', priority: 40, associativity: 'left', chain: true },
    '⊕': { key: '⊕', priority: 30, associativity: 'left' },
    '∨': { key: '∨', priority: 20, associativity: 'left', chain: true },
    '⇒': { key: '⇒', priority: 10, associativity: 'right' },
    '⇔': { key: '⇔', priority: 5, associativity: 'left' }
  },
  decimal: [',', '.'],
  groups: { '(': ')', '[': ']', '{': '}' },
  enclosures: {
    group:{family:'group',label:'группа',domain:'expression-or-collection',kinds:['expression','collection'],flag:['grouped',true],symbols:'groups',frame:'group',openLaw:'group.open',closeLaw:'group.close',laws:['group.open','group.close']},
    module:{family:'module',label:'модуль',domain:'expression',kinds:['unod'],flag:['position','circumfix'],symbols:{'|':'|'},frame:'module',openLaw:'module.open',closeLaw:'module.close',laws:['module.open','module.close']},
    period:{family:'period',label:'период',domain:'period',kinds:['periodic'],symbols:{'(':')'},frame:'period',closeLaw:'period.close',autoKey:'period',autoRequires:'digits',laws:['number.period','period.close']},
    arguments:{family:'arguments',label:'список аргументов',domain:'list',kinds:['argument_list'],symbols:{'(':')'},frame:'arguments',closeLaw:'arguments.close',autoKey:'arguments',autoRequires:'operand',separators:[',',';'],laws:['variable.call','arguments.close']},
    indices:{family:'indices',label:'список индексов',domain:'list',kinds:['index_list'],optional:true,inheritParent:true,contentPresent:n=>n.meta.items.at(-1).ids.length>0,inheritedExclusions:['number.fill','name.fill','variable.indices','variable.call'],symbols:'indices',frame:'indices',closeLaw:'indices.close',separators:[','],laws:['indices.open','indices.close']}
  },
  implicitMultiplication: false,
  auto: { period: true, arguments: true, freeGroup: false, module: false },
  alphabets: {
    digit: c => /^[0-9]$/u.test(c),
    letter: c => /^[\p{L}\p{M}]$/u.test(c),
    index: c => /^[\p{L}\p{M}0-9]$/u.test(c)
  }
};
const names = Object.fromEntries(Object.entries(registry.blocks).map(([k, v]) => [k, v.name]));
return {registry:registry, names:names};
})();
const module_4 = (()=>{
const {registry:defaultRegistry}=module_3;
const {isNode:isNode, isToken:isToken, hole:hole, children:children, digits:digits, walk:walk, characters:characters}=module_0;
const clone = x => structuredClone(x);

// The assembler executes registry proposals. It never lexes or parses a string.
// Initial input and every reconstruction call this same event method per identity.
class Assembler {
  constructor(registry, seed = 'root') {
    this.R = registry;this.enclosures=new module_6.EnclosureSystem(null,registry);
    for (const [law, execute] of Object.entries(registry.executor)) this[law] = execute;
    this.tokens = []; this.drafts = []; this.trace = []; this.blocked = null;
    const exp = this.make('expression', seed, [hole(seed)]);
    this.top = this.math(exp, null, 'root');
    if(registry.rootKind==='operation_pair')this.top.root=this.make('operation_pair',seed,[hole(seed,'operator'),exp],{});
    this.stack = [this.top];
  }
  make(kind, anchor, parts = [], meta = {}) {
    if (!this.R.blocks[kind]) throw Error(`No registry block ${kind}`);
    return { kind, id: `${kind}:${anchor}`, parts, meta };
  }
  math(exp, parent, frameKind, node = null) {
    return { frameKind, parent, node, root: exp, exp, relation: null, collection: null, target: exp.parts[0], last: null, expecting: true };
  }
  get frame() { return this.stack.at(-1); }
  capture() { return clone({ top: this.top, stack: this.stack, tokens: this.tokens, drafts: this.drafts, blocked: this.blocked }); }
  resume(state) { Object.assign(this, clone(state)); this.trace = []; }
  setRoot(f, n) {
    const old = f.root; f.root = n;
    if (f.parent?.last === old) f.parent.last = n;
    if (f === this.top) return;
    const host = f.host;
    if (host) { const i = host.parts.indexOf(old); if (i >= 0) host.parts[i] = n; }
  }
  replace(n, target, value) {
    const i = n.parts.indexOf(target);
    if (i >= 0) { n.parts[i] = value; return true; }
    return n.parts.some(p => isNode(p) && this.replace(p, target, value));
  }
  attach(f, atom) {
    if (!this.replace(f.exp, f.target, atom)) throw Error('Lost structural vacancy');
    f.expecting = false; f.target = null; f.last = atom;
  }
  token(t, owner, role) { t.owner = owner.id; t.role = role; return t; }
  append(t, owner, role) { owner.parts.push(this.token(t, owner, role)); }
  address(f = this.frame) {
    const owner = f.frameKind === 'period' || f.frameKind === 'indices' ? f.node : f.last || (f.frameKind === 'arguments' ? f.node : f.exp);
    return { owner: owner.id, slot: f.target?.role || (f.expecting ? 'operand' : 'boundary'), anchor: this.tokens.at(-1)?.id || null,
      level: this.stack.length - 1, side: f.expecting ? 'inside' : 'right', vacancy: f.target?.id || null,
      touching: [...new Set([owner.id, f.exp?.id, f.node?.id, f.root?.id, ...this.stack.map(v => v.node?.id)].filter(Boolean))] };
  }
  offer(out, law, owner, role, accepts, match, apply, extra = {}) {
    out.push({ law, owner: owner.id, ownerKind: owner.kind, proposer: { id: owner.id, kind: extra.proposerKind || owner.kind }, role, accepts, match, apply, ...extra });
  }
  // Whitelists are computed from state before the actual character is compared.
  wrapLast(f, wrapper) {
    const target = f.last;
    if (!this.replace(f.exp, target, wrapper)) throw Error('Lost whole operand');
    wrapper.parts.push(target);
  }
  resourceFailure() {
    let count = 0, depth = 0, members = false;
    const visit = (n, d) => {
      count++; depth = Math.max(depth, d);
      if (n.meta.behavior === 'chain') {
        const size = n.kind === 'index_list' ? n.meta.items.length : n.parts.filter(p => isNode(p) || p.hole).length;
        members ||= size > this.R.limits.members;
      }
      for (const p of children(n)) visit(p, d + 1);
    };
    visit(this.top.root, 0);
    return count > this.R.limits.nodes ? 'Лимит числа блоков' : depth > this.R.limits.depth ? 'Лимит глубины' : members ? 'Лимит длины цепочки' : null;
  }
  event(original, source = 'USER', cause = null) {
    if (original.type === 'DRAFT_COMMIT') {
      const bindings=original.bindings || [],byID=new Map(this.tokens.map(t=>[t.id,t]));
      const graph=this.enclosures.pairs(this),pairsValid=graph!==null&&bindings.every(b=>graph.some(p=>p.candidate===b.candidate&&p.partner===b.partner));
      const admitted = pairsValid && (!this.tokens.length || this.complete(this.top.root)) && !this.drafts.length && !this.obligations().length;
      const entry = { event: { type: 'DRAFT_COMMIT', roots: original.roots, bindings, source, cause }, outcome: admitted ? 'COMPLETE' : pairsValid ? 'WAIT_STRUCTURE' : 'WAIT_PAIR' };
      this.trace.push(entry); return { admitted, entry };
    }
    // The trigger carries identity and origin; character type is still unassigned.
    const t = { ...original }; delete t.owner; delete t.role;
    const address = this.address(); t.address = address; const offers = this.offers();
    const whiteFilters = offers.map(p => ({ law: p.law, owner: p.owner, ownerKind: p.ownerKind, proposer: p.proposer, role: p.role, accepts: p.accepts }));
    let plans = offers.filter(p => p.match(t.char));
    // An explicit structural address may disambiguate equal border touches.
    if (t.choice) plans = plans.filter(p => p.law === t.choice && (!t.choiceOwner || t.choiceOwner === p.owner));
    else if (t.hint?.owner) {
      const precise = plans.filter(p => p.owner === t.hint.owner);
      if (precise.length) plans = precise;
    }
    const entry = { event: { type: 'INSERT', id: t.id, char: t.char, source, origin: t.origin, cause }, address, whiteFilters,
      comparison: plans.map(p => ({ law: p.law, owner: p.owner, slot: p.role })), reconstruction: source === 'REPLAY' };
    // Existing identities may become addressed rollback material after deletion.
    // A new USER/AUTO/PASTE/IME symbol must first obtain one admissible plan.
    const survivor = source === 'REPLAY' && !!original.wasAccepted;
    const wait = (outcome, reason, choices = [], dependency = null) => {
      entry.outcome = outcome; entry.reason = reason; entry.choices = choices;
      if (survivor) {
        this.tokens.push(t); this.drafts.push({ token: t, reason, choices, dependency });
        if (choices.length) this.blocked = t.id;
      }
      this.trace.push(entry);
      return { admitted: false, retained: survivor, token: t, reason, choices, entry };
    };
    if (this.blocked) {
      return wait('REJECT_DEPENDENCY', 'Сначала разрешите адрес предшествующей правки', [], this.blocked);
    }
    if (this.tokens.length >= this.R.limits.symbols) {
      return wait('REJECT_LIMIT', 'Лимит числа символов');
    }
    if (plans.length !== 1) {
      const choices = plans.map(p => ({ law: p.law, owner: p.owner, label: p.choice || p.role }));
      const denial = !plans.length && this.denials?.find(d => d.match(t.char));
      return wait(plans.length ? 'WAIT_ADDRESS' : denial ? 'REJECT_LIMIT' : 'REJECT_UNADDRESSED', plans.length ? 'Равноправные адреса' : denial?.reason || 'Нет совместимого предложения по этому адресу', choices);
    }
    const plan = plans[0];
    const conflict=this.enclosures.placementConflict(this,t,plan);
    if(conflict)return wait(conflict.outcome,conflict.reason,conflict.choices);
    const before = this.capture(), priorTrace = this.trace;
    this.tokens.push(t);
    const result = plan.apply(t);
    this.syncArgumentScopes();
    const occurrences = [...characters(this.top.root)].filter(p => p.id === t.id);
    const owners = [...walk(this.top.root)].filter(n => n.parts.some(p => isToken(p) && p.id === t.id));
    const failure = result?.reject || (occurrences.length !== 1 || owners.length !== 1 || owners[0].id !== t.owner || !t.role ? 'Предложение не разрешилось в единственное структурное размещение' : null) || this.resourceFailure();
    if (failure) {
      this.resume(before); this.trace = priorTrace; delete t.owner; delete t.role;
      return wait('REJECT_CONSTRAINT', failure);
    } else {
      entry.plan = { owner: t.owner, slot: t.role, anchor: address.anchor, level: address.level, law: plan.law };
      this.enclosures.recordPair(this,t); t.wasAccepted = true; t.placement = clone(entry.plan); entry.outcome = this.complete(this.top.root) ? 'COMPLETE' : 'WAIT_STRUCTURE';
    }
    this.trace.push(entry);
    return { admitted: true, token: t, entry };
  }
}
return {walk:module_0.walk, characters:module_0.characters, nodeText:module_0.nodeText, Assembler:Assembler};
})();
const module_5 = (()=>{
// A checkpoint is the complete execution graph BEFORE the next symbol:
// tree, scopes, vacancies, drafts and identities, never just the printed string.
// Snapshots are detached on both capture and restore. No parser or shortcut EDIT.
const functionIDs = new WeakMap();
let nextFunctionID = 0;
const registryKey = registry => JSON.stringify(registry, (_, value) => {
  if (typeof value !== 'function') return value;
  if (!functionIDs.has(value)) functionIDs.set(value, ++nextFunctionID);
  return `function:${functionIDs.get(value)}`;
});
const tokenKey = t => JSON.stringify([t.id, t.char, t.origin, t.cause, t.createdAt,
  t.choice, t.choiceOwner, t.hint, t.pairedWith, t.extension, !!t.wasAccepted]);
const matches = (a, b) => { for (let i = 0, n = Math.min(a.length, b.length); i < n; i++) if (a[i] !== b[i]) return false; return true; };

class AssemblyCache {
  constructor(create, { enabled = true, stride = 32, capacity = 24 } = {}) {
    this.create = create; this.enabled = enabled; this.stride = Math.max(1, stride);
    this.capacity = Math.max(2, capacity); this.entries = []; this.hot = null; this.registryStamp = null;
    this.stats = { builds: 0, hits: 0, executed: 0, reused: 0, invalidations: 0, last: null };
  }
  save(builder, periodic = false) {
    const size = builder.tokens.length;
    if (!size) return;
    const entry = { keys: builder.tokens.map(tokenKey), state: builder.capture() };
    if (!periodic) { this.hot = entry; return; }
    this.entries = this.entries.filter(e => e.keys.length !== size);
    this.entries.push(entry);
    if (this.entries.length >= this.capacity) this.entries.shift();
  }
  run(tokens, incoming, source, stamp, cause = incoming?.id || null) {
    if (stamp !== this.registryStamp) {
      if (this.registryStamp !== null) this.stats.invalidations++;
      this.entries = []; this.hot = null; this.registryStamp = stamp;
    }
    const keys = tokens.map(tokenKey), incomingAt = incoming ? tokens.findIndex(t => t.id === incoming.id) : tokens.length;
    const boundary = incomingAt < 0 ? 0 : incomingAt;
    let checkpoint = null;
    if (this.enabled) {
      this.entries = this.entries.filter(e => matches(e.keys, keys));
      if (this.hot && !matches(this.hot.keys, keys)) this.hot = null;
      for (const entry of [...this.entries, ...(this.hot ? [this.hot] : [])]) if (entry.keys.length <= boundary &&
        (!checkpoint || entry.keys.length > checkpoint.keys.length)) checkpoint = entry;
    }
    const builder = this.create();
    if (checkpoint) builder.resume(checkpoint.state);
    const start = checkpoint?.keys.length || 0;
    let admission = null, exact = true, executed = 0;
    for (let i = start; i < tokens.length; i++) {
      const token = tokens[i], step = builder.event(token, token.id === incoming?.id ? source : 'REPLAY', cause);
      executed++;
      if (token.id === incoming?.id) admission = step;
      exact &&= step.admitted || step.retained;
      if (this.enabled && exact && builder.tokens.length % this.stride === 0) this.save(builder, true);
    }
    if (this.enabled && exact) this.save(builder);
    const metric = { input: tokens.length, editIndex: boundary, checkpoint: start, replayed: executed,
      reused: start, hit: !!checkpoint };
    this.stats.builds++; this.stats.hits += Number(!!checkpoint); this.stats.executed += executed; this.stats.reused += start; this.stats.last = metric;
    return { builder, admission, cache: metric };
  }
  diagnostics() { return structuredClone({ ...this.stats, checkpoints: this.entries.length + Number(!!this.hot), capacity: this.capacity, stride: this.stride }); }
}
return {registryKey:registryKey, AssemblyCache:AssemblyCache};
})();
const module_6 = (()=>{
const {walk,characters,isToken,isNode,children,digits,hole}=module_0;
const {ChainBehavior}=module_1;

// The only owner of enclosure admission, competition, focus and cancellation.
// Registry predicates may describe a domain; none may select or commit a pair.
class EnclosureSystem {
  constructor(editor=null, registry=editor?.registry) { this.editor=editor; this.R=registry; this.indexCache=null; }
  clone(x) {return structuredClone(x);}
  full(b,tape) {return b.tokens.length===tape.length&&b.tokens.every((t,i)=>t.id===tape[i].id)&&(!tape.length||b.complete(b.top.root))&&!b.drafts.length&&!b.obligations().length;}
  addressKey(a) { return JSON.stringify([a.owner,a.slot,a.side,a.anchor]); }
  edge(t,side) { return {owner:t.owner,slot:t.role,anchor:t.id,side}; }
  draftEdge(id,side) { return {owner:`draft:${id}`,slot:'root',anchor:id,side}; }
  unique(as) { return [...new Map(as.map(a=>[this.addressKey(a),a])).values()]; }
  pairParts(n) { return {open:n?.parts.find(p=>isToken(p)&&p.role==='open'),close:n?.parts.findLast(p=>isToken(p)&&p.role==='close')}; }
  policy(n, optional=true) {
    return Object.values(this.R.enclosures).find(p=>p.kinds.includes(n?.kind)&&
      (!p.flag||n.meta[p.flag[0]]===p.flag[1])&&(!optional||!p.optional||n.meta.open));
  }
  familyOf(t) { return t?.enclosureFamily||Object.values(this.R.enclosures).find(p=>p.laws.includes(t?.placement?.law))?.family; }
  familyMatches(o,t,n) { return this.policy(n,false)?.family===o.family||this.familyOf(t)===o.family; }
  symbols(p) { return p.symbols==='groups'?this.R.groups:p.symbols==='indices'?Object.fromEntries(Object.entries(this.R.groups).filter(([c])=>c==='['||c==='{')):p.symbols; }
  boundaryMatch(type,side,glyph,opening=null) {
    const p=Object.values(this.R.enclosures).find(p=>p.kinds.includes(type));if(!p)return false;
    if(side==='separator')return p.separators?.includes(glyph)||false;
    const map=this.symbols(p);return side==='open'?Object.hasOwn(map,glyph):opening?map[opening]===glyph:Object.values(map).includes(glyph);
  }
  orientation(glyph) {
    const roles=new Set(),families=[];
    for(const p of Object.values(this.R.enclosures)) {const symbols=this.symbols(p),sides=[];
      if(Object.hasOwn(symbols,glyph)){roles.add('open');sides.push('open');}
      if(Object.values(symbols).includes(glyph)){roles.add('close');sides.push('close');}
      if(sides.length)families.push({family:p.family,domain:p.domain,sides});
    }
    return {kind:roles.size===2?'bidirectional':roles.has('open')?'right':roles.has('close')?'left':null,roles:[...roles],families};
  }
  bodyEdges(index,n) {const {open,close}=this.pairParts(n);return index.members(n).flatMap(id=>{const t=index.tokens.get(id);return [...(id===open?.id?[]:[this.edge(t,'left')]),...(id===close?.id?[]:[this.edge(t,'right')])];});}
  area(owner,addresses,region='body') {return {owner,slot:'body',region,members:[...new Set(addresses.map(a=>a.anchor))],omit:[...new Set(addresses.map(a=>a.anchor))].flatMap(id=>['left','right'].filter(side=>!addresses.some(a=>a.anchor===id&&a.side===side)).map(side=>({anchor:id,side})))};}
  zone(kind,addresses,areas=[],basis=[]) {return {kind,addresses:this.unique(addresses),areas:areas.filter(a=>a.members.length),basis};}
  matchesArea(a,c) {return a.owner===c.owner&&a.slot===c.slot&&a.region===c.region&&(a.members.includes(c.anchor)||c.path?.some(id=>a.members.includes(id)))&&!a.omit.some(x=>x.anchor===c.anchor&&x.side===c.side);}
  contains(i,address) {const contacts=address.contacts||[address],keys=new Set(contacts.map(a=>this.addressKey(a)));return i.zone.addresses.some(a=>keys.has(this.addressKey(a)))||i.zone.areas.some(a=>contacts.some(c=>this.matchesArea(a,c)));}
  competition(o,context,editor) {
    const {index,at,left,right}=context,opposite=o.side==='open'?'close':'open';
    if(!['open','close'].includes(o.side))return {found:null,contest:null};
    const frontier=index.map.filter(m=>m.id!==context.root&&(o.side==='open'?m.start>=at:m.end<=at));
    if(o.side==='close')frontier.reverse();
    for(const m of frontier) {
      if(m.token.origin==='AUTO'||m.token.char!==o.partner)continue;
      const roles=m.token.role?[m.token.role]:this.orientation(m.token.char).roles;if(!roles.includes(opposite))continue;
      const n=index.nodes.get(m.token.owner)||index.nodes.get(o.scope);if(!n)continue;
      if(m.token.owner&&!this.familyMatches(o,m.token,n))continue;
      const p=this.R.enclosures[o.family];if(!p||!this.boundaryMatch(o.type,opposite,m.token.char,o.side==='open'?editor.tokens.find(t=>t.id===context.root)?.char:null))continue;
      const ids=index.members(n),{open,close}=this.pairParts(n),opening=index.byID.get(open?.id),closing=index.byID.get(close?.id);
      if(open?.origin==='AUTO'||close?.origin==='AUTO')continue;
      const isC=[...walk(editor.tree)].some(c=>c.id===n.id),inside=opening&&closing&&at>opening.start&&at<=closing.start;
      const pathRelated=!m.token.owner||n.id===o.scope||index.paths.get(m.id)?.includes(o.scope)||index.parents.get(o.scope)===n.id||context.levels.find(l=>l.owner===o.scope)?.members.some(id=>ids.includes(id));
      const touches=ids.includes(left?.id)||ids.includes(right?.id),adjacent=o.side==='open'?right?.id===ids[0]:left?.id===ids.at(-1);
      if(opening&&closing&&!inside&&!ids.includes(context.root)&&!isC)continue;
      if(!pathRelated||m.token.owner&&!(touches||adjacent))continue;
      return {found:{token:m.token,node:n,proof:{scope:o.scope,level:o.level,path:index.paths.get(m.id)||[],direction:o.side}},contest:isC&&opening&&closing?n:null};
    }
    return {found:null,contest:null};
  }
  pairs(builder,requireFull=true) {
    const tokens=new Map(builder.tokens.map(t=>[t.id,t])),positions=new Map(builder.tokens.map((t,i)=>[t.id,i])),pairs=[],used=new Set();
    for(const n of walk(builder.top.root)) {
      const p=this.policy(n);if(!p)continue;const opens=n.parts.filter(t=>isToken(t)&&t.role==='open'),closes=n.parts.filter(t=>isToken(t)&&t.role==='close');
      if(opens.length!==1||closes.length!==1){if(requireFull)return null;continue;}
      const a=opens[0],b=closes[0];if(used.has(a.id)||used.has(b.id)||!tokens.has(a.id)||!tokens.has(b.id)||positions.get(a.id)>=positions.get(b.id))return null;
      if(!this.boundaryMatch(n.kind,'close',b.char,a.char)||a.owner!==n.id||b.owner!==n.id||a.pairedWith!==b.id||b.pairedWith!==a.id)return null;
      const domain=p.domain==='expression-or-collection'?n.kind:p.domain;
      used.add(a.id);used.add(b.id);pairs.push({candidate:b.id,partner:a.id,open:a.id,close:b.id,family:p.family,domain,type:n.kind,level:{domain,owner:n.id,virtual:false},scope:n.id,left:positions.get(a.id),right:positions.get(b.id)});
    }
    const stack=[];for(const p of [...pairs].sort((a,b)=>a.left-b.left)){while(stack.length&&p.left>stack.at(-1).right)stack.pop();if(stack.length&&p.right>stack.at(-1).right)return null;stack.push(p);}
    if(requireFull&&builder.tokens.some(t=>['open','close'].includes(t.role)&&!used.has(t.id)))return null;
    return pairs;
  }
  recordPair(assembler,t) {
    if(!['open','close'].includes(t.role))return;
    const n=[...walk(assembler.top.root)].find(n=>n.id===t.owner),p=this.policy(n,false);if(!p)return;
    t.enclosureFamily=p.family;const {open,close}=this.pairParts(n);
    n.meta.enclosure={family:p.family,open:open?.id||null,close:close?.id||null};
    if(open&&close){open.pairedWith=close.id;close.pairedWith=open.id;open.enclosureFamily=close.enclosureFamily=p.family;}
  }
  boundaryComplete(n) {const p=this.policy(n);if(!p)return true;const {open,close}=this.pairParts(n);return !!open&&!!close&&this.boundaryMatch(n.kind,'close',close.char,open.char);}
  placementConflict(assembler,t,plan) {
    if(plan.role!=='close')return null;
    const node=[...walk(assembler.top.root)].find(n=>n.id===plan.owner),{open}=this.pairParts(node);
    if(open&&t.pairedWith&&t.pairedWith!==open.id&&!(t.choice===plan.law&&t.choiceOwner===plan.owner))return {outcome:'WAIT_REPAIR',reason:'Перепаривание требует выбора общей гипотезы',choices:[{law:plan.law,owner:plan.owner,label:'Связать с этой стороной'}]};
    return null;
  }
  boundaryObligations(n) {const p=this.policy(n);if(!p)return [];const {open,close}=this.pairParts(n);return open&&!close?[{kind:'pair',owner:n.id,causes:[open.id],ids:[...characters(n)].map(t=>t.id),zone:'node',reason:`Ожидается парная сторона: ${p.label}`}]:[];}
  signature(builder) {const tree=n=>({kind:n.kind,id:n.id,operator:n.meta.operator,comparison:n.meta.comparison,parts:n.parts.map(p=>isNode(p)?tree(p):p.char?{id:p.id,char:p.char,role:p.role}:p)});return JSON.stringify({tree:tree(builder.top.root),pairs:this.pairs(builder)});}
  resolutions(editor,r) {
    const complete=new Map();for(const v of r.complete){const bindings=this.confirmationBindings(editor,v.builder);if(bindings!==null)complete.set(this.signature(v.builder),{...v,pairPlan:bindings});}return [...complete.values()];
  }
  confirmationBindings(editor,builder) {
    // A whole matching is one result. Two compatible edges are not two choices.
    const pairs=this.pairs(builder);if(!pairs)return null;
    for(const t of editor.confirmed.tokens.filter(t=>t.origin==='AUTO'&&t.pairedWith)) {
      const next=builder.tokens.find(v=>v.id===t.id);if(next&&builder.tokens.some(v=>v.id===t.pairedWith)&&next.pairedWith!==t.pairedWith)return null;
    }
    return pairs;
  }
  close(assembler,node,t) {assembler.append(t,node,'close');node.meta.closed=true;node.meta.close=t.id;assembler.stack.pop();}
  inheritedOffers(assembler,out) {
    const f=assembler.frame,p=Object.values(this.R.enclosures).find(p=>p.frame===f.frameKind&&p.inheritParent);
    if(!p||f.node.meta.open||!p.contentPresent(f.node))return;
    const denials=assembler.denials;assembler.stack.pop();const offers=assembler.offers();assembler.stack.push(f);assembler.denials=[...denials,...assembler.denials];
    for(const o of offers)if(!p.inheritedExclusions.includes(o.law))out.push({...o,ascends:true,apply:t=>{assembler.stack.pop();return o.apply(t);}});
  }
  choose(editor,event) {
    const d=editor.drafts.find(d=>d.root===event.id),choice=d?.choices.find(c=>c.law===event.law&&(!event.owner||c.owner===event.owner));
    if(d&&choice){d.token.choice=choice.law;d.token.choiceOwner=choice.owner;editor.tokens=editor.tokens.map(t=>t.id===d.root?d.token:t);d.selected=choice;editor.journal.push({type:'DRAFT_INTERPRET',root:d.root,zones:this.zonesOf(d),reason:'EXPLICIT_ADDRESS',active:choice});this.refresh(editor);}
    return editor.view();
  }
  assemblyOffers(assembler) {
    const out=[],R=this.R,f=assembler.frame,last=f.last,add=(...a)=>assembler.offer(out,...a),future=kind=>({id:`new:${kind}:${f.target?.id||f.exp?.id}`,kind});
    for(const p of Object.values(R.enclosures)) {
      if(p.frame===f.frameKind) {
        const n=p.family==='group'?f.root:f.node,{open}=this.pairParts(n);
        if(open&&(p.family!=='module'||!f.expecting))add(p.closeLaw,n,'close',this.symbols(p)[open.char],c=>this.boundaryMatch(n.kind,'close',c,open.char),t=>this.close(assembler,n,t),p.family==='group'?{proposerKind:'union'}:{});
      }
    }
    if(f.frameKind==='indices') {const n=f.node,item=n.meta.items.at(-1);if(!item.ids.length&&!n.meta.open&&n.meta.items.length===1)add('indices.open',n,'open','[ или {',c=>this.boundaryMatch('index_list','open',c),t=>{n.meta.open=t.id;n.meta.closeGlyph=R.groups[t.char];assembler.append(t,n,'open');});return out;}
    if(f.frameKind==='period')return out;
    if(last?.kind==='number'&&!f.expecting) {const frac=children(last).find(n=>n.kind==='fractional');if(frac&&!children(frac).some(n=>n.kind==='periodic'))add('number.period',frac,'periodic','(',c=>this.boundaryMatch('periodic','open',c),t=>{const n=assembler.make('periodic',t.id);assembler.append(t,n,'open');frac.parts.push(n);assembler.stack.push({frameKind:'period',node:n,parent:f,exp:f.exp,number:last});});}
    if(last?.kind==='variable'&&!last.meta.indexed&&!f.expecting)add('variable.call',last,'argument_list','(',c=>this.boundaryMatch('argument_list','open',c),t=>this.startCall(assembler,f,last,t));
    if(f.expecting)for(const family of ['group','module']){const p=R.enclosures[family];add(p.openLaw,future(p.kinds[0]),'operand',Object.keys(this.symbols(p)).join(' '),c=>this.boundaryMatch(p.kinds[0],'open',c),t=>family==='group'?this.startGroup(assembler,f,t):this.startModule(assembler,f,t));}
    return out;
  }
  autoClose(editor) {
    if(!editor.drafts.length||editor.pending||editor.drafts.some(d=>d.interpretations.some(i=>i.mode==='outside')))return false;
    const b=editor.candidateBuilder,f=b.frame,p=Object.values(this.R.enclosures).find(p=>p.frame===f.frameKind&&p.autoKey&&this.R.auto[p.autoKey]);if(!p)return false;
    const n=f.node,{open}=this.pairParts(n);if(!open)return false;
    const ready=p.autoRequires==='digits'?digits(n).length>0:!f.expecting&&b.complete(f.root);if(!ready)return false;
    const glyph=this.symbols(p)[open.char],key=`${open.id}:${glyph}`;if(editor._autoAttempted.has(key))return false;editor._autoAttempted.add(key);
    const last=[...characters(n)].at(-1),at=editor.projection().map.find(m=>m.id===last?.id)?.end??editor.caret,before=editor.tokens.length;
    this.edit(editor,at,at,glyph,'AUTO',open.id);editor.journal.push({type:'AUTO',char:glyph,position:at,cause:open.id});return editor.tokens.length>before;
  }
  blockingDraft(editor) {return editor.drafts.find(d=>this.orientation(d.token.char).kind)||[...editor.drafts].reverse().find(d=>d.blocking)||editor.drafts.at(-1);}
  zonesOf(d) {return structuredClone(d.zones||[]);}
  withdraw(editor,root,reason='EXIT_ZONE') {
    const d=editor.drafts.find(d=>d.root===root);if(!d)return;
    if(editor.rollback){const before=editor.rollback.before;editor.restore(before);editor.journal.push({type:'RESOLVE_FOCUS',outcome:'ROLLBACK',reason});return;}
    const old=editor.projection(),removed=old.map.find(t=>t.id===root);editor.tokens=editor.tokens.filter(t=>t.id!==root);editor.drafts=editor.drafts.filter(d=>d.root!==root);
    editor.journal.push({type:'DRAFT_DECAY',root,displayCandidate:d.interpretations.find(i=>i.id===d.active)?.displayCandidate,zones:this.zonesOf(d),reason});
    if(removed&&editor.caret>removed.start)editor.caret=Math.max(removed.start,editor.caret-d.token.char.length);editor.selectionEnd=editor.caret;editor.revision++;
    if(!editor.drafts.length&&editor.rollback?.cause==='replacement')editor.restore(editor.rollback.before);
    else {const r=this.evaluate(editor,editor.tokens);this.refresh(editor,true,r);}editor.settleConfirmation();
  }
  focus(editor,position=editor.caret,hint=null,exit=false) {
    editor._autoAttempted=new Set();const old=editor.projection(),anchor=old.map.find(t=>t.start>=position)?.id||null;
    const address=this.structuralAddress(editor,position,hint);editor.focusHint=hint||null;
    for(const d of editor.drafts){const active=this.activate(d,address);if(active!==d.active){d.active=active;editor.journal.push({type:'DRAFT_INTERPRET',root:d.root,active,zones:this.zonesOf(d),reason:'FOCUS_ZONE'});}}
    const leaving=()=>editor.drafts.filter(d=>!this.inZone(d,address).length);
    if(!exit&&!leaving().length&&editor.drafts.length&&!editor.interpretationOverflow){const complete=this.resolutions(editor,{complete:editor._completeCandidates||[]});if(complete.length===1)editor.adopt(complete[0].builder,'focus-interpretation');}
    if(editor.rollback&&(exit||leaving().length)){const before=editor.rollback.before;editor.restore(before);editor.journal.push({type:'RESOLVE_FOCUS',outcome:'ROLLBACK'});}
    else if(exit||leaving().length){let rounds=0;while(editor.drafts.length&&rounds++<this.R.limits.symbols){if(!exit&&!leaving().length)break;
      // Several complete readings of unchanged boundaries require a real choice.
      if((editor._completeCandidates||[]).length>1)break;
      if(this.autoClose(editor))continue;const d=exit?this.blockingDraft(editor):leaving().find(d=>this.orientation(d.token.char).kind)||leaving().at(-1);if(!d)break;this.withdraw(editor,d.root,exit?'BLUR':'EXIT_ZONE');
    }}
    const now=editor.projection(),anchored=now.map.find(t=>t.id===anchor);editor.caret=anchored?anchored.start:Math.min(position,now.text.length);editor.selectionEnd=editor.caret;editor.settleConfirmation();return editor.view();
  }
  refresh(editor,commit=true,evaluated=null) {const r=evaluated||this.evaluate(editor,editor.tokens);this.rebuildZones(editor,r);const resolved=this.resolutions(editor,r);if(commit&&resolved.length===1&&!editor.interpretationOverflow)editor.adopt(resolved[0].builder,'draft-resolution');editor.settleConfirmation();return r;}

structuralIndex(editor,tape=editor.tokens,candidate=editor.candidateBuilder) {
  const stamp=editor.drafts.map(d=>d.root).join(','); const cached=this.indexCache; if(cached&&cached.tape===tape&&cached.candidate===candidate&&cached.tree===editor.tree&&cached.stamp===stamp)return cached.value;
  const nodes=new Map(),parents=new Map(),paths=new Map(),contactPaths=new Map(),tokens=new Map(),visible=new Set(tape.map(t=>t.id));
  const visit=(n,path=[])=>{
    if(!isNode(n))return;nodes.set(n.id,n);parents.set(n.id,path.at(-1)||null);
    for(const p of n.parts)if(isToken(p)&&visible.has(p.id)){
      const current=[...path,n.id];tokens.set(p.id,p);paths.set(p.id,current);
      contactPaths.set(p.id,[...(contactPaths.get(p.id)||[]),current]);
    }
    else if(isNode(p))visit(p,[...path,n.id]);
  };
  if(candidate)visit(candidate.top.root);visit(editor.tree);
  let offset=0;const map=tape.map(t=>{const start=offset;offset+=t.char.length;return {id:t.id,start,end:offset,token:tokens.get(t.id)||t,path:paths.get(t.id)||[],paths:contactPaths.get(t.id)||[]};});
  const byID=new Map(map.map(m=>[m.id,m]));
  const memberCache=new WeakMap();const members=n=>{if(!memberCache.has(n))memberCache.set(n,[...characters(n)].filter(t=>visible.has(t.id)).map(t=>t.id));return memberCache.get(n);};
  const value={nodes,parents,paths,contactPaths,tokens,map,byID,members,addressCache:new Map()};this.indexCache={tape,candidate,tree:editor.tree,stamp,value};return value;
}

structuralAddress(editor,position,hint=null) {
  const index=this.structuralIndex(editor),{map,nodes}=index,live=new Set(editor.drafts.map(d=>d.root));
  const contactKey=JSON.stringify([position,hint]);if(index.addressCache.has(contactKey))return index.addressCache.get(contactKey);
  const left=map.findLast(m=>m.end<=position),right=map.find(m=>m.start>=position),inside=map.find(m=>m.start<position&&m.end>position);
  const direct=(m,side)=>live.has(m.id)?this.draftEdge(m.id,side):this.edge(m.token,side);
  const immediate=inside?[direct(inside,'inside')]:[...(left?[direct(left,'right')]:[]),...(right?[direct(right,'left')]:[])];
  const contacts=[...immediate];
  for(const [m,side] of inside?[[inside,'inside']]:[[left,'right'],[right,'left']])if(m)for(const path of m.paths)for(const owner of path) {
    const n=nodes.get(owner),{open,close}=this.pairParts(n);
    const outside=open?.id===m.id&&side==='left'||close?.id===m.id&&side==='right';
    const child=path[path.indexOf(owner)+1],slot=child?nodes.get(child)?.kind:m.token.role;
    contacts.push({owner,slot:'body',side,anchor:m.id,region:outside?'outside':'body',member:child||m.id,path:path.slice(path.indexOf(owner)+1),via:slot,level:path.indexOf(owner)});
  }
  if(!contacts.length)contacts.push({owner:editor.tree.id,slot:'body',side:'inside',anchor:null,region:'body',path:[],level:0});
  // A click on an explicit block chooses its actual level; a text caret retains
  // every competent contact until an alternative supplies a region to match it.
  const matching=hint?.owner?contacts.filter(a=>a.owner===hint.owner):[];
  const scoped=[...new Map((matching.length?matching:contacts).map(a=>[JSON.stringify(a),a])).values()];
  const result={...scoped[0],contacts:scoped,immediate,level:(inside||left||right)?.path.length||0,
    offset:inside?position-inside.start:0,touching:[...new Set(contacts.map(a=>a.owner))]};
  index.addressCache.set(contactKey,result);return result;
}

partnershipContext(editor,at,{tape=editor.tokens,candidate=editor.candidateBuilder,root=null,addressed=[]}={}) {
  const index=this.structuralIndex(editor,tape,candidate),map=index.map.filter(m=>m.id!==root);
  const left=map.findLast(m=>m.end<=at),right=map.find(m=>m.start>=at),near=new Set([...(left?.paths.flat()||[]),...(right?.paths.flat()||[])]);
  const levels=[];
  const parentChain=id=>{const out=[];for(let p=index.parents.get(id);p;p=index.parents.get(p))out.push(index.nodes.get(p));return out;};
  for(const n of index.nodes.values()) {
    const ids=index.members(n).filter(id=>id!==root),first=index.byID.get(ids[0]),last=index.byID.get(ids.at(-1));
    if(ids.length&&!near.has(n.id)&&!ids.includes(left?.id)&&!ids.includes(right?.id))continue;
    if(!ids.length&&n.id!==editor.tree.id&&!near.has(n.id))continue;
    const ancestors=parentChain(n.id),collectionAllowed=ancestors.every(p=>p.kind==='collection'||p.kind==='expression'&&p.id===editor.tree.id);
    const before=!first||at<=first.start,after=!!last&&at>=last.end;
    const actualGroup=n.meta.grouped||n.kind==='argument_list'||n.kind==='periodic'||n.kind==='index_list'&&n.meta.open||n.kind==='unod'&&n.meta.position==='circumfix';
    const toks=ids.map(id=>index.tokens.get(id)||tape.find(t=>t.id===id));
    const callable=left?.path.some(id=>{const p=index.nodes.get(id);return p?.kind==='variable'&&!p.meta.indexed&&index.members(p).at(-1)===left.id;});
    levels.push({owner:n.id,node:n,level:ancestors.length,members:ids,tokens:toks,collectionAllowed,
      collectionBody:n.kind==='expression'&&n.parts.some(p=>['relation','collection'].includes(p.kind)),
      before,after,openReachable:before||actualGroup&&!after,
      numericPrefix:after&&['integer','fractional','number'].includes(n.kind),callablePrefix:!!callable&&after,
      indexPrefix:n.kind==='index_list'&&!n.meta.open});
  }
  const gapOwner=`gap:${root||left?.id||right?.id||editor.tree.id}`;
  levels.push({owner:gapOwner,node:{id:gapOwner,kind:'vacancy',parts:[],meta:{}},level:Math.min(left?.path.length||0,right?.path.length||0),
    members:[],tokens:[],collectionAllowed:false,openReachable:addressed.some(o=>['group.open','module.open'].includes(o.law)),
    numericPrefix:false,callablePrefix:false,indexPrefix:false});
  return {index,levels,left,right,at,root,addressed};
}

boundaryProfile(R,glyph,context) {
  const offers=this.draftPartners(glyph,context);
  return {eligible:!!offers.length,open:offers.some(o=>o.side==='open'),close:offers.some(o=>o.side==='close'),
    module:offers.some(o=>o.family==='module'),separator:offers.some(o=>o.side==='separator'),offers};
}

buildInterpretations(editor,draft,at,addressed=[],context=null) {
  context ||= this.partnershipContext(editor,at,{root:draft.root,addressed});
  const {index,left,right}=context,profile=this.boundaryProfile(editor.registry,draft.token.char,context),rootEdges=['left','right'].map(side=>this.draftEdge(draft.root,side));
  const leftPath=left?.path||[],rightPath=right?.path||[];
  draft.presentationOwner=leftPath.filter(id=>rightPath.includes(id)&&[...walk(editor.tree)].some(n=>n.id===id)).at(-1)||editor.tree.id;
  const interpretations=[],seen=new Map();
  const proposals=profile.offers.map(o=>({...o,...this.competition(o,context,editor)}));
  draft.potentialOffers=profile.offers;
  const concrete=proposals.filter(o=>o.found);
  for(const o of proposals) {
    const partner=o.found?.token,contest=o.contest,n=contest||o.found?.node||index.nodes.get(o.scope);
    // Same partner reached through several paths is one alternative, with all
    // its reachable levels retained. Equal different partners stay alternatives.
    const key=JSON.stringify([o.family,o.type,partner?.id||null,o.scope,o.law,o.side]);
    if(seen.has(key)){for(const i of seen.get(key))i.possibleLevels=[...new Set([...i.possibleLevels,o.level,draft.level])];continue;}
    const basis=[...addressed.map(p=>({...p,source:'addressed-offer'})),{...o,found:undefined,contest:undefined}];
    const common={owner:n?.id||o.scope,scope:n?.id||o.scope,type:o.type,pairFamily:o.family,law:o.law,role:o.side,
      partner:partner?.id||null,partnerGlyph:o.partner,requires:o.requires,possibleLevels:[...new Set([draft.level,o.level])],
      reason:'Предложение исполняемого закона на достижимом структурном уровне'};
    const created=[];
    const add=(mode,displayCandidate,addresses,areas,binding=null)=>{
      const i={...common,id:`${draft.root}:${o.family}:${o.type}:${partner?.id||o.scope}:${o.side}:${mode}`,mode,displayCandidate,binding,
        zone:this.zone(mode,addresses,areas,basis)};interpretations.push(i);created.push(i);
    };
    if(contest&&['open','close'].includes(o.side)) {
      const {open,close}=this.pairParts(contest),opening=index.byID.get(open.id),closing=index.byID.get(close.id);
      const enteredInside=at>opening.start&&at<=closing.start,all=this.bodyEdges(index,contest).filter(a=>a.anchor!==draft.root);
      const before=new Set(index.map.filter(m=>m.id!==draft.root&&m.end<=at).map(m=>m.id));
      const forward=all.filter(a=>o.side==='open'?!before.has(a.anchor):before.has(a.anchor));
      const backward=all.filter(a=>!forward.includes(a));
      const same=o.side==='open'?open:close,opposite=o.side==='open'?close:open;
      const ownBinding=partner?{candidate:draft.root,partner:partner.id}:null;
      if(enteredInside) {
        const insideRoot=this.draftEdge(draft.root,o.side==='open'?'right':'left'),outsideRoot=this.draftEdge(draft.root,o.side==='open'?'left':'right');
        add('inside',draft.root,[insideRoot],[this.area(contest.id,forward)],ownBinding);
        add('outside',same.id,[outsideRoot],[this.area(contest.id,backward)],{candidate:same.id,partner:opposite.id});
      } else {
        add('inside',opposite.id,[],[this.area(contest.id,all)],{candidate:opposite.id,partner:same.id});
        const outer=[this.edge(open,'left'),this.edge(close,'right')];
        add('outside',draft.root,rootEdges,[this.area(contest.id,outer,'outside')],null);
      }
    } else {
      const members=(o.found?index.members(n):o.members||[]).filter(id=>id!==draft.root),directional=members.filter(id=>{const m=index.byID.get(id);return m&&(o.side==='separator'||(o.side==='open'?m.start>=at:m.end<=at));});
      // A future proposal never expands past a concrete competing enclosure.
      const capture=concrete.find(c=>c.contest)?.contest;
      const allowed=capture?directional.filter(id=>index.members(capture).includes(id)):directional;
      const addresses=allowed.flatMap(id=>{const t=index.tokens.get(id);return [this.edge(t,'left'),this.edge(t,'right')];});
      add('inside',draft.root,rootEdges,n?[this.area(n.id,addresses)]:[],partner?{candidate:draft.root,partner:partner.id}:null);
    }
    if(contest){const shared=[draft.token,...Object.values(this.pairParts(contest))].filter(t=>t&&index.byID.has(t.id));for(const i of created)i.zone.addresses=this.unique([...i.zone.addresses,...shared.flatMap(t=>[this.edge(t,'left'),this.edge(t,'right')])]);}
    seen.set(key,created);
  }
  const unrepresented=addressed.filter(o=>!profile.offers.some(p=>p.law===o.law));
  if(!interpretations.length||profile.separator&&unrepresented.length) {
    const basis=addressed.map(o=>({...o,source:'addressed-offer'}));
    for(const o of interpretations.length?unrepresented:addressed.length?addressed:[{law:'continuation',owner:draft.address?.owner,role:'continuation'}])interpretations.push({
      id:`${draft.root}:${o.law}:${o.owner}`,owner:o.owner,law:o.law,role:o.role,displayCandidate:draft.root,possibleLevels:[draft.level],
      zone:this.zone('continuation',[...rootEdges,...(left?[this.edge(left.token,'right')]:[])],[],basis)});
  }
  return interpretations;
}

logicalZones(draft) {
  const kinds=draft.interpretations.some(i=>i.mode==='outside')?['inside','outside']:[...new Set(draft.interpretations.map(i=>i.zone.kind))];
  return kinds.map(kind=>{const options=draft.interpretations.filter(i=>i.zone.kind===kind);return {kind,
    alternatives:options.map(i=>i.id),addresses:this.unique(options.flatMap(i=>i.zone.addresses)),areas:options.flatMap(i=>i.zone.areas),basis:options.flatMap(i=>i.zone.basis)};});
}

extendZones(editor) {
  const {drafts,tokens,candidateBuilder}=editor,index=this.structuralIndex(editor,tokens,candidateBuilder),live=new Set(tokens.map(t=>t.id));
  const allObligations=candidateBuilder.obligations();
  const candidatePaths=new Map();
  const candidateNodes=new Map(),candidateParents=new Map();
  const visit=(n,path=[])=>{candidateNodes.set(n.id,n);candidateParents.set(n.id,path.at(-1));for(const p of n.parts)if(isToken(p))candidatePaths.set(p.id,[...path,n.id]);else if(isNode(p))visit(p,[...path,n.id]);};visit(candidateBuilder.top.root);
  const causeScopes=parent=>{
    if(parent.tentative?.role!=='open')return [];
    const owner=parent.tentative.owner,kind=candidateNodes.get(owner)?.kind,scopes=[owner];
    let host=candidateParents.get(owner);
    if(['argument_list','index_list','periodic'].includes(kind))while(host) {
      const n=candidateNodes.get(host);if(!['function','variable','fractional','number'].includes(n?.kind))break;
      scopes.push(host);host=candidateParents.get(host);
    }
    return scopes;
  };
  for(const d of drafts) {
    const own=candidateBuilder.tokens.find(t=>t.id===d.root),ownPath=candidatePaths.get(d.root)||[];
    const obligations=allObligations.filter(o=>o.causes.includes(d.root));
    const causes=obligations.map(o=>o.owner);
    d.structuralDependencies=drafts.filter(parent=>parent.root!==d.root&&(
      allObligations.some(o=>o.causes.includes(parent.root)&&ownPath.includes(o.owner))||
      causeScopes(parent).some(owner=>ownPath.includes(owner)))).map(p=>p.root);
    for(const i of d.interpretations) {
      i.zone.addresses=i.zone.addresses.filter(a=>!a.owner?.startsWith('draft:')||live.has(a.anchor));
      const owners=[...causes,...(own?.role==='open'?[own.owner]:[])];
      const continuation=drafts.filter(other=>other.root!==d.root&&owners.some(owner=>candidatePaths.get(other.root)?.includes(owner))&&
        (!i.partner||!index.byID.get(i.partner)||index.byID.get(other.root)?.start<=index.byID.get(i.partner).start)&&
        this.contains(i,this.structuralAddress(editor,index.byID.get(other.root)?.start ?? editor.caret)));
      i.zone.dependents=continuation.map(t=>t.root);
      i.zone.addresses=this.unique([...i.zone.addresses,...continuation.flatMap(t=>['left','right'].map(side=>this.draftEdge(t.root,side)))]);
    }
  }
  // Only material structurally owned by an unresolved ancestor inherits that
  // ancestor's focus region. Unrelated drafts never lend each other a zone.
  const byRoot=new Map(drafts.map(d=>[d.root,d])),areaKeys=new WeakMap();
  const areaKey=a=>{if(!areaKeys.has(a))areaKeys.set(a,JSON.stringify(a));return areaKeys.get(a);};
  for(const d of drafts){
    const pending=[...d.structuralDependencies],visited=new Set(),addresses=new Map(),areas=new Map();
    while(pending.length){const root=pending.pop();if(root===d.root||visited.has(root))continue;visited.add(root);const parent=byRoot.get(root);if(!parent)continue;pending.push(...parent.structuralDependencies);
      for(const p of parent.interpretations){for(const a of p.zone.addresses)addresses.set(this.addressKey(a),a);for(const a of p.zone.areas)areas.set(areaKey(a),a);}
    }
    for(const i of d.interpretations)if(!i.mode){i.zone.addresses=this.unique([...i.zone.addresses,...addresses.values()]);i.zone.areas=[...new Map([...i.zone.areas,...areas.values()].map(a=>[areaKey(a),a])).values()];}
  }
  for(const d of drafts)d.zones=this.logicalZones(d);
}

inZone(draft,address) {
  return draft.interpretations.filter(i=>this.contains(i,address));
}

activate(draft,address) {
  const options=this.inZone(draft,address);draft.activeOptions=options.map(i=>i.id);
  const modes=[...new Set(options.map(i=>i.mode).filter(Boolean))];draft.activeZone=modes.length===1?modes[0]:null;
  const keys=new Set(options.map(i=>JSON.stringify([i.mode,i.displayCandidate,i.binding,i.pairFamily,i.type])));
  if(keys.size!==1){draft.displayCandidateId=draft.mutationKind==='delete'?draft.root:null;draft.potentialPartnerId=null;draft.pairAlternative=null;return null;}
  const active=options.find(i=>i.id===draft.active)?.id||options[0]?.id||null,chosen=options.find(i=>i.id===active);draft.displayCandidateId=chosen?.displayCandidate||null;draft.potentialPartnerId=chosen?.partner||null;draft.pairAlternative=chosen?.binding||null;return active;
}

enclosureOffers(level) {
    const R=this.R,out=[],n=level.node,kind=n.kind,empty=!level.tokens.length;
    const add=(type,family,side,law,requires=[])=>out.push({type,family,side,law,
      owner:level.owner,scope:level.owner,level:level.level,actual:kind===type,
      requires,conditions:{content:true,reachable:true},members:level.members});
    const math=['expression','binod','unod','number','variable','function'].includes(kind)&&
      !(kind==='expression'&&n.meta.grouped&&level.collectionBody);
    if(math||kind==='vacancy')for(const side of ['open','close']) {
      if(side==='open'&&!level.openReachable)continue;
      add('expression','group',side,`group.${side}`,kind==='expression'&&n.meta.grouped?[]:[side==='open'?'closing-side':'opening-side',...(empty?['operand']:[])]);
    }
    if(level.collectionAllowed&&['relation','collection'].includes(kind))for(const side of ['open','close']) {
      if(side==='open'&&!level.openReachable)continue;
      add('collection','group',side,`group.${side}`,n.meta.grouped?[]:[side==='open'?'closing-side':'opening-side']);
    }
    if(kind==='periodic'||(['integer','fractional'].includes(kind)&&level.tokens.every(t=>R.alphabets.digit(t.char)))||kind==='vacancy') {
      if(level.tokens.length<=R.limits.digits)for(const side of ['open','close']) {
        if(side==='open'&&kind!=='periodic'&&!level.numericPrefix)continue;
        add('periodic','period',side,side==='open'?'number.period':'period.close',kind==='periodic'?[]:
          [...(kind==='integer'||kind==='vacancy'?['fractional-parent','decimal-side']:[]),side==='open'?'period-digits-and-close':'opening-side',...(empty?['period-digits']:[])]);
      }
    }
    if(kind==='argument_list'||math||kind==='vacancy')for(const side of ['open','close']) {
      if(side==='open'&&kind!=='argument_list'&&!level.callablePrefix)continue;
      add('argument_list','arguments',side,side==='open'?'variable.call':'arguments.close',kind==='argument_list'?[]:
        [...(level.callablePrefix?[]:['function-name']),side==='open'?'argument-and-close':'opening-side',...(empty?['argument']:[])]);
    }
    if(kind==='index_list'||['integer','variable_base','vacancy'].includes(kind)&&level.tokens.every(t=>R.alphabets.index(t.char))&&level.tokens.length<=R.limits.index)
      for(const side of ['open','close']) {
        if(side==='open'&&kind!=='index_list'&&!level.indexPrefix)continue;
        add('index_list','indices',side,`indices.${side}`,kind==='index_list'?[]:['variable-base','index-base-separator',side==='open'?'index-and-close':'opening-side',...(empty?['index']:[])]);
      }
    if(kind==='unod'&&n.meta.position==='circumfix'||math||kind==='vacancy')for(const side of ['open','close']) {
      if(side==='open'&&!level.openReachable)continue;
      add('unod','module',side,`module.${side}`,kind==='unod'&&n.meta.position==='circumfix'?[]:[side==='open'?'operand-and-close':'opening-side']);
    }
    if(kind==='argument_list')out.push({type:kind,family:'arguments',side:'separator',law:'arguments.separator',owner:level.owner,scope:level.owner,level:level.level,requires:['next-argument'],members:level.members,conditions:{content:true,reachable:true}});
    if(kind==='index_list')out.push({type:kind,family:'indices',side:'separator',law:'indices.separator',owner:level.owner,scope:level.owner,level:level.level,requires:['next-index'],members:level.members,conditions:{content:true,reachable:true}});
    return out.filter(p=>R.enclosures[p.family]&&!R.disabledLaws?.includes(p.law));
  }

draftPartners(glyph, context) {
    if(!context?.levels)return [];
    const offers=[];
    for(const level of context.levels)for(const o of this.enclosureOffers(level)) {
      const match=o.side==='separator'?o.type==='argument_list'?this.R.blocks.argument_list.separator.includes(glyph):this.boundaryMatch(o.type,o.side,glyph):this.boundaryMatch(o.type,o.side,glyph);
      if(!match)continue;
      const partner=o.side==='separator'?null:o.type==='unod'?glyph:o.type==='periodic'||o.type==='argument_list'?o.side==='open'?')':'(':
        o.side==='open'?this.R.groups[glyph]:Object.keys(this.R.groups).find(c=>this.R.groups[c]===glyph);
      offers.push({...o,partner,source:'registry-partner-offer'});
    }
    return offers;
  }

startCall(assembler,f, variable, t) {
    const base = children(variable)[0];
    const fname = assembler.make('function_name', base.parts[0].id, base.parts);
    for (const tok of fname.parts) assembler.token(tok, fname, 'name');
    const list = ChainBehavior.mark(assembler.make('argument_list', t.id, [], { closed: false })); assembler.append(t, list, 'open');
    const exp = assembler.make('expression', `arg:${t.id}`, [hole(t.id)]); list.parts.push(exp);
    const fn = assembler.make('function', base.parts[0].id, [fname, list]);
    assembler.replace(f.exp, variable, fn); f.last = fn;
    const inner = assembler.math(exp, f, 'arguments', list); inner.host = list; inner.published = exp; assembler.stack.push(inner);
  }

startGroup(assembler,f, t) {
    const g = assembler.make('expression', `group:${t.id}`, [], { grouped: true, closed: false, opener: t.id, level: 'pending' });
    assembler.append(t, g, 'open'); const h = hole(t.id); g.parts.push(h);
    const wasEmptyRoot = f.frameKind === 'root' && !f.relation && !f.collection && f.exp.parts[0]?.hole;
    const body = f.exp.parts.find(p => isNode(p) || p?.hole);
    const allowCollection = wasEmptyRoot || f.frameKind === 'group' && f.allowCollection && !f.relation && body?.hole || !!f.collection && !f.relation?.meta.comparison && body?.hole;
    assembler.attach(f, g);
    const inner = assembler.math(g, f, 'group', g); inner.target = h; inner.host = f.exp; inner.closeGlyph = assembler.R.groups[t.char]; inner.allowCollection = allowCollection;
    assembler.stack.push(inner);
  }

startModule(assembler,f, t) {
    const exp = assembler.make('expression', `module:${t.id}`, [hole(t.id)]);
    const n = assembler.make('unod', t.id, [], { position: 'circumfix', closed: false });
    assembler.append(t, n, 'open'); n.parts.push(exp); assembler.attach(f, n);
    const inner = assembler.math(exp, f, 'module', n); inner.host = n; assembler.stack.push(inner);
  }

candidateTape(editor,tape=editor.tokens) {
    const byID=new Map(editor.drafts.map(d=>[d.root,d]));
    return tape.map(t=>{
      const d=byID.get(t.id);if(!d)return t;
      const tentative={...(d.tentative || t)};delete tentative.choice;delete tentative.choiceOwner;
      return {...tentative,...t,...(t.choice?{choice:t.choice,choiceOwner:t.choiceOwner}:{}),
        wasAccepted:!!d.tentative?.wasAccepted};
    });
  }

evaluate(editor,tape,incoming=null,source='REPLAY') {
    editor.interpretationOverflow=false;
    const queue=[{tape:this.candidateTape(editor,tape),selections:{}}],variants=[],seen=new Set();let first=null;
    const budget=editor.registry.limits.interpretations || 128;
    while(queue.length) {
      const v=queue.shift(),key=JSON.stringify(v.selections);if(seen.has(key))continue;seen.add(key);
      const r=editor.assemble(v.tape,incoming,source);if(!first)first=r;
      const conflict=r.builder.trace.find(e=>e.choices?.length && ['WAIT_ADDRESS','WAIT_REPAIR'].includes(e.outcome));
      if(conflict) {
        const t=v.tape.find(t=>t.id===conflict.event.id);
        // AUTO has a fixed address and never takes part in a pairing contest.
        const choices=t.origin==='AUTO'?[]:conflict.choices.filter(c=>{
          return true;
        });
        if(choices.length && seen.size+queue.length+choices.length<=budget) {
          for(const c of choices)queue.push({tape:v.tape.map(x=>x.id===t.id?{...x,choice:c.law,choiceOwner:c.owner}:x),
            selections:{...v.selections,[t.id]:c}});
        } else if(choices.length) editor.interpretationOverflow=true;
      }
      variants.push({...r,selections:v.selections,full:this.full(r.builder,tape)});
    }
    const complete=variants.filter(v=>v.full);
    const best=[...variants].sort((a,b)=>(b.builder.tokens.length-b.builder.drafts.length*2)-(a.builder.tokens.length-a.builder.drafts.length*2))[0];
    return {first,variants,complete,best};
  }

rebuildZones(editor,r) {
    editor.candidateBuilder=r.best?.builder || editor.builder;
    editor._completeCandidates=r.complete;
    const tentative=new Map(editor.candidateBuilder.tokens.map(t=>[t.id,t]));const waitingPairs=this.pairs(editor.candidateBuilder,false)||[];
    for(const d of editor.drafts) {
      const t=tentative.get(d.root);if(t?.placement && !editor.candidateBuilder.drafts.some(x=>x.token.id===d.root))d.tentative=this.clone(t);
      d.orientation=this.orientation(d.token.char);d.rootId=d.root;d.mutationKind ||= 'insert';
      const placements=new Map();for(const v of r.variants){const t=v.builder.tokens.find(t=>t.id===d.root);if(t?.role&&!v.builder.drafts.some(x=>x.token.id===d.root))placements.set(JSON.stringify([t.owner,t.role,t.enclosureFamily]),t);}
      if(d.orientation.kind&&placements.size===1&&d.tentative?.placement){const t=[...placements.values()][0];d.kind='D_addr';d.address={...t.placement,owner:t.owner,slot:t.role};}
      else if(d.orientation.kind&&placements.size>1){d.kind='D_free';d.address=null;}
      d.addressState=d.kind==='D_addr'?'defined':'unresolved';d.resolvedRole=null;
      const pair=waitingPairs.find(p=>p.open===d.root||p.close===d.root);d.waitingLevel=pair?.level||null;d.resolvedRole=pair?(pair.open===d.root?'open':'close'):null;
      const at=editor.projection().map.find(m=>m.id===d.root)?.start;
      if(at!==undefined)d.interpretations=this.buildInterpretations(editor,d,at,d.plans || d.choices || []);
    }
    this.extendZones(editor);
    for(const d of editor.drafts)d.active=this.activate(d,this.structuralAddress(editor,editor.caret,editor.focusHint));
  }

edit(editor,start,end,text,origin='USER',cause=null) {
    const transactionMark=editor._transaction?{cChanged:editor._transaction.cChanged,historyBase:editor._transaction.historyBase}:null;
    const current=editor.projection(),from=editor.tokenIndex(start,current.entries),to=editor.tokenIndex(end,current.entries);
    const removed=current.entries.slice(from,to),previous=editor.snapshot();previous.caret=start;previous.selectionEnd=end;
    let tape=current.entries.filter((_,i)=>i<from||i>=to),index=from,accepted=0,acceptedLength=0,rejected=null;
    if(!text) {
      if(!removed.length)return editor.view();
      for(const d of editor.drafts.filter(d=>removed.some(t=>t.id===d.root)))editor.journal.push({type:'DRAFT_DECAY',root:d.root,zones:this.zonesOf(d),reason:'DELETE_ROOT'});
      editor.drafts=editor.drafts.filter(d=>tape.some(t=>t.id===d.root));editor.tokens=tape;editor.caret=start;editor.selectionEnd=start;
      const r=this.evaluate(editor,tape),resolved=this.resolutions(editor,r);
      if(resolved.length===1&&!editor.interpretationOverflow)editor.adopt(resolved[0].builder,'addressed-deletion');
      else {
        editor.candidateBuilder=r.best.builder;
        const old=removed.filter(t=>editor.confirmed.tokens.some(c=>c.id===t.id));
        if(old.length)editor.rollback ||= {before:editor.episode?.before||previous,removed:structuredClone(old),zones:[],cause:'structural-loss',mutationKind:'delete'};
        for(const deleted of old.filter(t=>['open','close'].includes(t.role))) {
          const survivor=tape.find(t=>t.id===deleted.pairedWith);if(!survivor||editor.drafts.some(d=>d.root===survivor.id))continue;
          editor.drafts.push({root:survivor.id,id:survivor.id,token:structuredClone(survivor),tentative:structuredClone(survivor),kind:'D_free',address:null,level:0,reason:'Сторона сохранена; ожидается допустимое перепаривание после удаления',choices:[],plans:[],blocking:true,dependency:null,interpretations:[],active:null,mutationKind:'delete',causeId:deleted.id});
        }
        this.rebuildZones(editor,r);editor.revision++;
      }
      editor.journal.push({type:'BOUNDARY_DELTA',mutationKind:'delete',removed:removed.map(t=>t.id),added:[],baseRevision:editor.revision});
      editor.settleConfirmation();return editor.view();
    }
    for(const char of Array.from(text)) {
      const token=editor.fresh(char,origin,cause);if(editor.focusHint)token.hint=editor.focusHint;
      const proposed=[...tape];proposed.splice(index,0,token);
      if(proposed.length>editor.registry.limits.symbols) {
        const entry={event:{type:'INSERT',id:token.id,char,source:origin,origin,cause},address:this.structuralAddress(editor,start+acceptedLength),whiteFilters:[],
          outcome:'REJECT_LIMIT',reason:'Лимит числа символов'};
        editor.journal.push({type:'EDIT',...entry});rejected={char,reason:entry.reason,entry};continue;
      }
      editor.interpretationOverflow=false;const r=this.evaluate(editor,proposed,token,origin);
      const limitOf=v=>v.builder.trace.find(e=>e.outcome==='REJECT_LIMIT'||e.outcome==='REJECT_CONSTRAINT'&&/лимит/iu.test(e.reason || ''));
      const feasible=r.variants.filter(v=>v.admission?.admitted&&!limitOf(v));
      const result=r.first.admission?.choices?.length?r.first.admission:feasible[0]?.admission || r.first.admission;
      const limit=feasible.length?null:r.variants.map(limitOf).find(Boolean);
      const context=this.partnershipContext(editor,start+acceptedLength,{tape:proposed,candidate:r.best.builder,root:token.id,addressed:result?.choices || []});
      const profile=this.boundaryProfile(editor.registry,char,context),eligible=!limit && (result?.admitted || origin!=='AUTO' && (result?.choices?.length ||
        profile.eligible && ['REJECT_UNADDRESSED','WAIT_REPAIR'].includes(result?.entry.outcome)));
      editor.journal.push({type:'EDIT',...result.entry});
      if(!eligible) {rejected={char,reason:limit?.reason || result.reason,entry:limit || result.entry};continue;}
      if(!accepted && removed.length) {
        editor.drafts=editor.drafts.filter(d=>proposed.some(t=>t.id===d.root));
        if(removed.some(t=>editor.confirmed.tokens.some(c=>c.id===t.id)) && !r.complete.length)
          editor.rollback ||= {before:editor.episode?.before||previous,removed:this.clone(removed),zones:[],cause:'replacement'};
      }
      const beforeDraft=editor.episode?null:editor.snapshot();
      editor.tokens=proposed;tape=proposed;index++;accepted++;acceptedLength+=char.length;
      editor.caret=start+acceptedLength;editor.selectionEnd=editor.caret;
      this.rebuildZones(editor,r);const resolved=this.resolutions(editor,r);
      if(resolved.length===1&&!editor.interpretationOverflow) {
        editor.adopt(resolved[0].builder,'addressed-input');tape=editor.tokens;
      } else {
        editor.episode ||= {before:removed.length&&accepted===1?previous:beforeDraft,base:this.clone(editor.confirmed)};
        const obligations=r.best.builder.obligations();
        const oldConflict=r.best.builder.drafts.some(d=>editor.confirmed.tokens.some(t=>t.id===d.token.id));
        const possiblePlans=[...new Map(feasible.map(v=>v.admission.entry.plan).filter(Boolean).map(p=>[JSON.stringify([p.law,p.owner,p.slot]),p])).values()];
        const plans=result.choices?.length ? result.choices : possiblePlans.map(p=>({law:p.law,owner:p.owner,role:p.slot,label:p.slot}));
        const addressed=result.admitted&&possiblePlans.length===1;
        const d={rootId:token.id,mutationKind:removed.length?'replace':'insert',orientation:this.orientation(char),addressState:addressed?'defined':'unresolved',root:token.id,id:token.id,token,kind:addressed?'D_addr':'D_free',address:addressed?this.clone(result.entry.plan):null,
          level:result.entry.address.level,reason:result.reason || (oldConflict?'Совместимость с подтверждённой структурой ещё не разрешена':'Ожидается завершение'),
          choices:result.choices || [],plans,blocking:!result.admitted || obligations.some(o=>o.causes.includes(token.id)) || oldConflict,
          dependency:editor.drafts.at(-1)?.root || null,interpretations:[],active:null};
        d.interpretations=this.buildInterpretations(editor,d,start+acceptedLength-char.length,plans);
        editor.drafts.push(d);editor.candidateBuilder=r.best.builder;
        editor.journal.push({type:'DRAFT_OPEN',root:d.root,kind:d.kind,zones:this.zonesOf(d),reason:d.reason,cause:token.cause});
        this.refresh(editor,false,r);const active=this.activate(d,this.structuralAddress(editor,editor.caret));d.active=active;
        editor.revision++;
      }
    }
    if(accepted&&editor.episode){editor.episode.operations ||= [];editor.episode.operations.push({kind:removed.length?'replace':'insert',removed:removed.map(t=>t.id),added:tape.filter(t=>!current.entries.some(c=>c.id===t.id)).map(t=>t.id)});}
    if(!accepted){editor.caret=start;editor.selectionEnd=end;}
    if(rejected&&(removed.length||origin==='PASTE'||origin==='IME'||Array.from(text).length>1)){editor.restore(previous);if(transactionMark)Object.assign(editor._transaction,transactionMark);editor.journal.push({type:'INPUT_REJECT',reason:rejected.reason,atomic:true,text});editor.lastRejection=rejected;return editor.view();}
    editor.lastRejection=rejected;editor.focusHint=null;editor.settleConfirmation();return editor.view();
  }
}
return {EnclosureSystem};
})();
const module_measurements = (()=>{
const {isNode,isToken,children,walk,characters,hole}=module_0;
const U=module_units;
// A registry extension: juxtaposition creates a binary multiplication block,
// never a character, an AUTO token or a vacant operator slot in the input tape.
function extendImplicit(profile){
  const original=profile.executor,priorLifecycle=profile.lifecycle||{};
  const starts=['operand.number','operand.variable','group.open','module.open','unary.prefix'];
  const rule={operator:'*',priority:profile.arithmetic['*'].priority,tokenWidth:0,replaceWithSeparator:true,
    enclosureDistribution:{open:'right',close:'left',bidirectional:'draft-until-paired'}};
  const laws={
    implicitLink(f,t,periodAlternative=false){
      this.nameFinalize?.(f);
      const left=[...characters(f.last)].at(-1)?.id||this.tokens.at(-2)?.id;
      const anchor=`adjacent:${left}:${t.id}`;
      const registry=this.R;this.R={...registry,arithmetic:{...registry.arithmetic,[rule.operator]:{...registry.arithmetic[rule.operator],chain:false}}};
      try{original.binary.call(this,f,{id:anchor,char:rule.operator,origin:'STRUCTURE'});}finally{this.R=registry;}
      const bin=[...walk(f.exp)].find(n=>n.kind==='binod'&&n.parts.some(p=>p.hole&&p.id===hole(anchor,'right').id));
      bin.parts=bin.parts.filter(p=>!isToken(p)||p.id!==anchor);
      Object.assign(bin.meta,{implicit:true,behavior:'binary',adjacency:{left,right:t.id},operatorWidth:0,periodAlternative});
      return bin;
    },
    implicitOffers(){
      const f=this.frame,saved={last:f.last,expecting:f.expecting,target:f.target},denials=this.denials;
      f.last=null;f.expecting=true;f.target=null;
      try{return original.offers.call(this).filter(o=>starts.includes(o.law));}
      finally{Object.assign(f,saved);this.denials=denials;}
    },
    offers(){
      const out=original.offers.call(this),f=this.frame,last=f.last;
      if(!this.R.arithmetic[rule.operator])return out;
      if(f.expecting||!last||['period','indices'].includes(f.frameKind)||last.kind==='collection')return out;
      if(last.meta.rightSlot&&!this.slotValueValid(last.meta.rightSlot,children(last)[1]))return out;
      if(last.kind==='quantity'){
        const dimension=children(last)[1],power=dimension.parts[0];
        if(power?.meta.rightSlot&&!this.slotValueValid(power.meta.rightSlot,children(power)[1]))return out;
      }
      const available=out.slice(),denied=this.denials.slice();
      for(const candidate of this.implicitOffers()){
        const periodAlternative=c=>candidate.law==='group.open'&&available.some(o=>o.law==='number.period'&&o.match(c));
        const match=c=>candidate.match(c)&&!available.some(o=>o.match(c)&&!(periodAlternative(c)&&o.law==='number.period'))&&!denied.some(d=>d.match(c))&&
          !(last.kind==='quantity'&&(this.R.alphabets.letter(c)||c==='°'));
        this.offer(out,`implicit.${candidate.law}`,candidate.proposer,'operand',candidate.accepts,match,t=>{
          if(f.last.kind==='measurement_draft'){
            const spelling=this.measurementText(f.last);
            this.measurementFinish(f,U.resolve(spelling,this.R.measurements)?'unit':'variable');
            // Finishing a name can expose its ordinary function-call offer.
            const ordinary=original.offers.call(this).filter(o=>o.match(t.char)&&o.law!=='measurement.spacing');
            if(ordinary.length===1&&ordinary[0].law==='variable.call')return ordinary[0].apply(t);
          }
          this.implicitLink(f,t,periodAlternative(t.char));
          const start=original.offers.call(this).find(o=>o.law===candidate.law&&o.match(t.char));
          return start?start.apply(t):{reject:'Нет допустимого правого операнда неявного умножения'};
        },{proposerKind:candidate.ownerKind});
      }
      return out;
    },
    complete(n){
      if(n.kind==='binod'&&n.meta.implicit&&n.meta.periodAlternative){
        const group=children(n)[1],body=group&&children(group)[0];
        // Digits alone keep the existing decimal-period spelling. A group with
        // a name or operation instead completes the implicit-product branch.
        if(body?.kind==='number'&&children(body).length===1&&children(body)[0].kind==='integer')return false;
      }
      return original.complete.call(this,n);
    }
  };
  const afterRebuildZones=(editor,result)=>{
    priorLifecycle.afterRebuildZones?.(editor,result);
    const entered=new Map(editor.tokens.map(t=>[t.id,t]));
    for(const variant of result.variants)for(const token of variant.builder.tokens){
      if(['number.period','implicit.group.open'].includes(token.choice)&&token.origin!=='AUTO'&&!entered.get(token.id)?.choice){
        // A unique automatic interpretation is a result, not an explicit user
        // constraint. Replaying an edited body must be able to reconsider it.
        delete token.choice;delete token.choiceOwner;
      }
    }
    const pairs=editor.boundaries.pairs(editor.candidateBuilder,false)||[];
    for(const draft of editor.drafts){
      if(draft.orientation.kind!=='bidirectional')continue;
      const pair=pairs.find(p=>p.open===draft.root||p.close===draft.root);
      draft.tokenDistribution={orientation:pair?(pair.open===draft.root?'right':'left'):null,operatorWidth:0,pending:!pair};
      if(!pair){draft.kind='D_free';draft.address=null;draft.addressState='unresolved';draft.resolvedRole=null;draft.positionDraft=true;}
      else draft.positionDraft=false;
    }
  };
  return {...profile,version:profile.version+' / implicit-adjacency-1',implicitMultiplication:rule,
    executor:{...original,...laws},lifecycle:{...priorLifecycle,afterRebuildZones}};
}

// Local name recognition over registered name-token blocks. All rebuilding
// remains in the same Assembler event route; source text is never reparsed.
function extendNames(profile){
  const original=profile.executor,prior=profile.lifecycle||{};
  const laws={
    nameText(variable){return children(variable)[0]?.parts.filter(p=>isToken(p)&&p.role==='name').map(t=>t.char).join('')||'';},
    nameWords(){return [...new Set([...this.R.nameRules.functions,...this.R.nameRules.variables,...U.spellings(this.R.measurements)])];},
    nameRegistered(text){return this.nameWords().includes(text);},
    nameFunction(variable){return this.R.nameRules.functions.includes(this.nameText(variable));},
    nameNeedsArguments(variable){return this.R.nameRules.callRequired?.includes(this.nameText(variable))||false;},
    nameFinalize(f){
      const variable=f.last;if(variable?.kind!=='variable'||variable.meta.indexed)return;
      const base=children(variable)[0],tokens=base.parts.filter(p=>isToken(p)&&p.role==='name'),text=tokens.map(t=>t.char).join('');
      if(tokens.length<2||this.nameRegistered(text)||tokens.some(t=>!this.R.alphabets.letter(t.char))){variable.meta.namePending=false;return;}
      const words=this.nameWords().sort((a,b)=>b.length-a.length),fragments=[];let at=0;
      while(at<tokens.length){const word=words.find(w=>tokens.slice(at,at+Array.from(w).length).map(t=>t.char).join('')===w),length=word?Array.from(word).length:1;fragments.push(tokens.slice(at,at+length));at+=length;}
      const make=part=>{const leaf=this.make('variable_base',part[0].id,[]);for(const t of part)this.append(t,leaf,'name');return this.make('variable',part[0].id,[leaf],{namePending:false});};
      const first=make(fragments[0]);this.replace(f.exp,variable,first);f.last=first;
      for(const part of fragments.slice(1)){this.implicitLink(f,part[0]);this.attach(f,make(part));}
      this.syncArgumentScopes();
    },
    measurementFinish(f,role){const result=original.measurementFinish.call(this,f,role);if(role==='variable')this.nameFinalize(f);return result;},
    offers(){
      let out=original.offers.call(this);const f=this.frame,last=f.last;
      if(last?.kind==='variable'){
        const text=this.nameText(last),words=this.nameWords();
        out=out.filter(o=>o.law!=='variable.call'||this.nameFunction(last)).map(o=>{
          if(o.law==='name.fill')return {...o,match:c=>o.match(c)&&words.some(w=>w.startsWith(text+c)),apply:t=>{
            const result=o.apply(t);if(result?.reject)return result;
            if(f.last?.kind==='variable'){
              const name=this.nameText(f.last);f.last.meta.namePending=Array.from(name).length>1&&!this.nameRegistered(name);
              if(t.extension?.names?.closed===name)this.nameFinalize(f);
            }return result;
          }};
          if(!last.meta.namePending)return o;
          return {...o,apply:t=>{this.nameFinalize(f);const next=this.offers().find(p=>p.law===o.law&&p.match(t.char));return next?next.apply(t):{reject:'Имя не допускает выбранное продолжение'};}};
        });
      }
      return out;
    },
    complete(n){if(n.kind==='variable'&&(n.meta.namePending||this.nameNeedsArguments(n)))return false;return original.complete.call(this,n);},
    obligations(){const out=original.obligations.call(this);for(const n of walk(this.top.root))if(n.kind==='variable'&&(n.meta.namePending||this.nameNeedsArguments(n))){const ids=[...characters(n)].map(t=>t.id);out.push({kind:'name',owner:n.id,causes:ids.slice(-1),ids,zone:'node',reason:this.nameNeedsArguments(n)?'Имя функции ожидает список аргументов':'Черновик зарегистрированного имени'});}return out;}
  };
  const beforeEvent=(editor,event)=>{
    prior.beforeEvent?.(editor,event);
    if(['INSERT','REPLACE','DELETE'].includes(event.type)){
      const map=new Map(editor.projection().map.map(m=>[m.id,m])),start=event.start??event.position??(event.type==='DELETE'?Math.max(0,editor.caret-1):editor.caret),end=event.end??event.position??editor.selectionEnd;
      if(event.type==='DELETE'||Array.from(event.text||'').some(c=>editor.registry.alphabets.letter(c)))for(const token of editor.tokens){
        const closed=token.extension?.names?.closed,at=map.get(token.id);
        if(closed&&at&&start<=at.end&&end>=at.end-closed.length)delete token.extension.names;
      }
    }
    if(event.type!=='FOCUS')return;
    const positions=new Map(editor.projection().map.map(m=>[m.id,m]));let changed=false;
    for(const n of walk(editor.candidateBuilder.top.root))if(n.kind==='variable'&&n.meta.namePending){
      const tokens=[...characters(n)],first=positions.get(tokens[0].id),last=positions.get(tokens.at(-1).id),at=event.position??editor.caret;
      if(!event.exit&&at>=first?.start&&at<=last?.end)continue;
      const token=editor.tokens.find(t=>t.id===tokens.at(-1).id);if(!token)continue;
      token.extension={...token.extension,names:{closed:tokens.map(t=>t.char).join('')}};changed=true;
    }
    if(changed)editor.boundaries.refresh(editor,true);
  };
  return {...profile,nameRules:profile.measurements.names,executor:{...original,...laws},lifecycle:{...prior,beforeEvent}};
}

// A structurally defined argument list has priority over juxtaposition.
// Decisions are carried by source-token metadata and replayed by ordinary EDIT.
function extendArgumentLists(profile){
  const original=profile.executor,prior=profile.lifecycle||{};
  const tagged=n=>n?.kind==='variable'&&children(n)[0]?.parts.some(t=>t.extension?.argumentList?.opening);
  const bind=(editor,variable,opening)=>{
    const ids=new Set(children(variable)[0].parts.filter(isToken).map(t=>t.id));
    for(const token of editor.tokens)if(ids.has(token.id))token.extension={...token.extension,argumentList:{opening}};
  };
  const productPair=(editor,position=null,openingId=null)=>{
    let scope=null;
    if(position!==null){
      const map=new Map(editor.projection().map.map(t=>[t.id,t]));let deepest=null;
      const visit=(node,depth=0)=>{
        const opening=node.parts.find(t=>isToken(t)&&(t.role==='open'||node.kind==='index_list'&&t.role==='base_separator')),closing=node.parts.findLast(t=>isToken(t)&&t.role==='close'),a=map.get(opening?.id),b=map.get(closing?.id),end=[...characters(node)].map(t=>map.get(t.id)?.end).filter(v=>v!==undefined).at(-1);
        if(a&&position>=a.end&&position<=(b?.start??end)&&(!deepest||depth>deepest.depth))deepest={node,depth};
        for(const child of children(node))visit(child,depth+1);
      };visit(editor.candidateBuilder.top.root);
      if(deepest?.node.kind!=='expression'||!deepest.node.meta.grouped)return null;scope=deepest.node.id;
    }
    for(const n of [...walk(editor.candidateBuilder.top.root)].reverse()){
      if(n.kind!=='binod'||!n.meta.implicit)continue;
      const [left,group]=children(n),opening=group?.parts.find(t=>isToken(t)&&t.role==='open'),edge=n.meta.adjacency?.left||[...characters(left)].at(-1)?.id;
      const variable=[...walk(left)].find(v=>v.kind==='variable'&&!v.meta.indexed&&[...characters(v)].at(-1)?.id===edge);
      if(!variable||group?.kind!=='expression'||!group.meta.grouped||opening?.char!=='(')continue;
      if(openingId&&opening.id!==openingId||scope&&group.id!==scope)continue;
      return {variable,group,opening};
    }return null;
  };
  const separator=(editor,char,position)=>{
    if(!editor.registry.enclosures.arguments||editor.registry.disabledLaws?.includes('variable.call')||![';',','].includes(char))return;
    const pair=productPair(editor,position);if(!pair)return;
    if(char===','&&editor.registry.decimal.includes(char)){
      const map=editor.projection().map,left=map.findLast(t=>t.end===position),positions=new Map(map.map(t=>[t.id,t])),candidate=[...characters(editor.candidateBuilder.top.root)].find(t=>t.id===left?.id);
      if(candidate?.role==='digits')for(const number of walk(editor.candidateBuilder.top.root))if(number.kind==='number'&&[...characters(number)].some(t=>t.id===left.id)&&!number.parts.some(t=>t.role==='decimal'&&(positions.get(t.id)?.start??Infinity)<position))return;
    }
    bind(editor,pair.variable,pair.opening.id);
  };
  const renameTarget=(editor,event)=>{
    const map=new Map(editor.projection().map.map(t=>[t.id,t])),from=event.start??event.position??(event.type==='DELETE'?Math.max(0,editor.caret-1):editor.caret),to=event.end??event.position??editor.selectionEnd;
    for(const n of walk(editor.tree))if(n.kind==='function'){
      const name=children(n).find(c=>c.kind==='function_name'),list=children(n).find(c=>c.kind==='argument_list'),open=list?.parts.find(t=>isToken(t)&&t.role==='open'),opening=map.get(open?.id);
      if(!name||!opening||from<=opening.start&&to>=opening.end)continue;
      const parts=[...characters(name)].map(t=>map.get(t.id)).filter(Boolean),a=parts[0]?.start,b=parts.at(-1)?.end;
      if(parts.length?from<=b&&to>=a:from===opening.start){
        const ids=new Set([...characters(name)].map(t=>t.id));for(const token of editor.tokens)if(ids.has(token.id))token.extension={...token.extension,argumentList:{opening:open.id}};
        return open.id;
      }
    }return null;
  };
  const beforeEvent=(editor,event)=>{
    prior.beforeEvent?.(editor,event);
    if(event.type==='CHOOSE'&&event.law==='arguments.explicit'){
      const pair=productPair(editor,null,event.id);if(pair){bind(editor,pair.variable,pair.opening.id);editor.journal.push({type:'ARGUMENT_LIST_DECISION',route:'EDIT_REPLAY',opening:pair.opening.id,origin:'USER'});editor.boundaries.refresh(editor,true);}return;
    }
    if(!['INSERT','REPLACE','DELETE'].includes(event.type))return;
    const from=event.start??event.position??(event.type==='DELETE'?Math.max(0,editor.caret-1):editor.caret),to=event.end??event.position??editor.selectionEnd,map=editor.projection().map;
    const live=new Set(map.filter(t=>t.end<=from||t.start>=to).map(t=>t.id));
    for(const token of editor.tokens)if(token.extension?.argumentList&&!live.has(token.extension.argumentList.opening))delete token.extension.argumentList;
    editor._argumentInput={from,seen:0,opening:renameTarget(editor,event)};
    separator(editor,Array.from(event.text||'')[0],from);
  };
  const beforeFresh=(editor,token)=>{
    prior.beforeFresh?.(editor,token);
    const input=editor._argumentInput;if(!input)return;
    separator(editor,token.char,input.seen?editor.caret:input.from);input.seen++;
    if(input.opening&&editor.registry.alphabets.letter(token.char))token.extension={...token.extension,argumentList:{opening:input.opening}};
  };
  const laws={
    nameFunction(variable){return original.nameFunction.call(this,variable)||!!tagged(variable);},
    nameFinalize(f){if(tagged(f.last)){f.last.meta.namePending=false;return;}return original.nameFinalize.call(this,f);},
    offers(){const f=this.frame,out=original.offers.call(this);if(!tagged(f.last))return out;return out.filter(o=>o.law!=='implicit.operand.variable').map(o=>o.law==='name.fill'?{...o,match:c=>this.R.alphabets.letter(c),apply:t=>{const result=o.apply(t);if(tagged(f.last))f.last.meta.namePending=false;return result;}}:o);}
  };
  const argumentChoices=editor=>{const pair=productPair(editor,editor.caret);return pair?[{id:pair.opening.id,law:'arguments.explicit',label:'Список аргументов'}]:[];};
  return {...profile,version:profile.version+' / explicit-argument-list-1',executor:{...original,...laws},lifecycle:{...prior,beforeEvent,beforeFresh,argumentChoices}};
}

function extendRegistry(baseRegistry){
  const original=baseRegistry.executor;
  const block=(name,family,slots,extra={})=>({name,family,slots,...extra});
  const laws={
    slotLeaf(node){return node?.kind==='unod'?this.slotLeaf(children(node)[0]):node;},
    slotValueText(node,rule){return this.slotLeaf(node)?.parts.filter(p=>isToken(p)&&p.role===rule.contentRole).map(t=>U.superscript[t.char]??t.char).join('')||'';},
    slotSign(rule,char){return rule.unary.operators.find(op=>op.symbols.includes(char));},
    slotValueValid(slot,node,depth=0){
      const rule=this.R.slotRules?.[slot];if(!rule||!isNode(node)||!rule.allowedKinds.includes(node.kind))return false;
      if(node.kind==='unod'){
        const kids=children(node),ops=node.parts.filter(isToken);
        return depth<rule.unary.maxDepth&&node.meta.position===rule.unary.position&&kids.length===1&&ops.length===1&&ops[0].role==='operator'&&!!this.slotSign(rule,ops[0].char)&&node.parts.length===2&&rule.unary.operandKinds.includes(kids[0].kind)&&this.slotValueValid(slot,kids[0],depth+1);
      }
      if(node.parts.some(p=>!isToken(p)||p.role!==rule.contentRole))return false;
      const text=this.slotValueText(node,rule);
      return text.length>=rule.minimumDigits&&text.length<=this.R.limits[rule.limit]&&rule.first.includes(text[0])&&Array.from(text.slice(1)).every(c=>rule.rest.includes(c));
    },
    slotNextDigit(slot,node,char){const rule=this.R.slotRules[slot],text=this.slotValueText(node,rule),digit=U.superscript[char]??char;return digit.length===1&&text.length<this.R.limits[rule.limit]&&(text.length?rule.rest:rule.first).includes(digit);},
    measurementValue(f){let value=f.last,parent;while((parent=[...walk(f.exp)].find(n=>n.kind==='unod'&&n.meta.position==='prefix'&&['+','-','−'].includes(n.parts.find(p=>p.role==='operator')?.char)&&children(n)[0]===value)))value=parent;return value;},
    measurementText(draft){return children(draft)[1]?.parts.filter(p=>isToken(p)&&p.role==='name').map(t=>t.char).join('')||'';},
    measurementCanSettle(node,draft){if(node===draft)return this.complete(children(draft)[0]);if(![...walk(node)].includes(draft))return this.complete(node);return !node.parts.some(p=>p.hole)&&children(node).every(n=>this.measurementCanSettle(n,draft));},
    measurementStart(f,t,gap=false){
      const value=this.measurementValue(f),name=this.make('variable_base',t.id,[],{measurementName:true}),draft=this.make('measurement_draft',t.id,[value],{phase:'name',nameClosed:false});
      this.replace(f.exp,value,draft);if(gap)this.append(t,draft,'quantity_separator');draft.parts.push(name);f.last=draft;f.expecting=false;f.target=null;
      if(!gap){this.append(t,name,'name');this.measurementRecognize(f,t);}
    },
    measurementFinish(f,role){
      const draft=f.last,value=children(draft)[0],base=children(draft)[1],spelling=this.measurementText(draft),reg=U.resolve(spelling,this.R.measurements),gap=draft.parts.filter(isToken);
      if(!spelling){for(const t of gap)this.append(t,value,'spacing');this.replace(f.exp,draft,value);f.last=value;this.syncArgumentScopes();return;}
      let wrapper;
      if(role==='unit'&&reg){
        const unit=this.make('dimension_unit',base.parts[0].id,[],{spelling,registration:reg,sealed:true}),dim=this.make('dimension',base.parts[0].id,[unit],{unitId:reg.unitId});
        for(const t of base.parts)this.append(t,unit,t.role==='name'?'unit_name':t.role);
        wrapper=this.make('quantity',base.parts[0].id,[value],{behavior:'unary-binding'});for(const t of gap)this.append(t,wrapper,'quantity_separator');wrapper.parts.push(dim);f.last=wrapper;
      }else{
        base.meta.measurementName=false;const variable=this.make('variable',base.parts[0].id,[base],{finalizedName:true});
        wrapper=this.make('binod',base.parts[0].id,[value],{domain:'arithmetic',operator:'*',operatorKey:'*',priority:20,behavior:'binary',implicit:true,operatorWidth:0,measurementCandidate:true});
        for(const t of gap)this.append(t,wrapper,'spacing');wrapper.parts.push(variable);f.last=variable;
      }
      this.replace(f.exp,draft,wrapper);this.syncArgumentScopes();
    },
    measurementRecognize(f,t){
      const draft=f.last,text=this.measurementText(draft),reg=U.resolve(text,this.R.measurements),policy=this.R.measurements.nameRecognition;
      const decision=t?.extension?.measurements;
      if(decision?.spelling===text){this.measurementFinish(f,decision.role);return;}
      const longer=reg&&U.continuations(text,this.R.measurements).some(s=>s.length>text.length);
      if(reg&&(!policy.deferAmbiguousExact||!longer))this.measurementFinish(f,'unit');
    },
    measurementAppend(f,t){const result=this.fillLeaf(children(f.last)[1],t,'name');if(result?.reject)return result;this.measurementRecognize(f,t);},
    measurementReopen(f,wrapper,base,value,gap){
      base.meta.measurementName=true;const draft=this.make('measurement_draft',base.parts[0].id,[value],{phase:'name',nameClosed:false});
      for(const t of gap)this.append(t,draft,'quantity_separator');draft.parts.push(base);this.replace(f.exp,wrapper,draft);f.last=draft;
    },
    measurementContinueUnit(f,t){
      const q=f.last,leaf=U.unitLeaf(children(q)[1]),base=this.make('variable_base',leaf.parts[0].id,[],{measurementName:true});
      for(const token of leaf.parts)this.append(token,base,token.role==='unit_name'?'name':token.role);
      this.measurementReopen(f,q,base,children(q)[0],q.parts.filter(isToken));return this.measurementAppend(f,t);
    },
    measurementSpacing(t){
      const previous=this.tokens.at(-2),owner=previous&&[...walk(this.top.root)].find(n=>n.parts.some(p=>isToken(p)&&p.id===previous.id));
      if(owner?.meta.slot&&this.R.slotRules[owner.meta.slot]){this.append(t,owner.meta.slot===this.R.measurements.quantityPowers.slot?this.frame.exp:children(this.frame.last).find(n=>n.kind==='dimension'),'spacing');return;}
      if(owner){const at=owner.parts.findIndex(p=>isToken(p)&&p.id===previous.id);owner.parts.splice(at+1,0,this.token(t,owner,'spacing'));}else this.append(t,this.frame.exp,'spacing');
      if(this.frame.last?.kind==='variable')this.frame.last.meta.nameClosed=true;
    },
    measurementPower(q,t,implicit=false){
      const slot='dimension.power',dim=children(q)[1],bin=this.make('binod',t.id,[dim.parts[0]],{domain:'dimension',operator:'^',operatorKey:'^',priority:40,behavior:'binary',rightSlot:slot,superscript:implicit});
      if(!implicit)this.append(t,bin,'operator');bin.parts.push(hole(t.id,'integer-power'));dim.parts=[bin];
    },
    quantityPower(f,t,implicit=false){
      original.binary.call(this,f,implicit?{...t,char:'^'}:t);
      const bin=[...walk(f.exp)].find(n=>n.kind==='binod'&&n.parts.some(p=>p.hole&&p.id===hole(t.id,'right').id));
      bin.meta.rightSlot=this.R.measurements.quantityPowers.slot;bin.meta.powerScope='quantity';bin.meta.superscript=implicit;
      if(implicit)bin.parts=bin.parts.filter(p=>!isToken(p));
      f.last=bin;f.expecting=false;f.target=null;
      return bin;
    },
    scalarPower(f,t){
      const bin=this.quantityPower(f,t,true);bin.meta.rightSlot='scalar.power';bin.meta.powerScope='scalar';return bin;
    },
    slotExponent(bin,t,sign=false){
      const slot=bin.meta.rightSlot;let value=children(bin)[1];
      if(sign){
        const unary=this.make('unod',t.id,[],{slot,position:'prefix',priority:30});this.append(t,unary,'operator');unary.parts.push(hole(t.id,'integer-digits'));bin.parts[bin.parts.findIndex(p=>p.hole)]=unary;return;
      }
      if(!value||value.kind==='unod'&&value.parts.some(p=>p.hole)){
        const integer=this.make('integer',t.id,[],{slot});const host=value?.kind==='unod'?value:bin;host.parts[host.parts.findIndex(p=>p.hole)]=integer;value=children(bin)[1];
      }
      this.append(t,this.slotLeaf(value),this.R.slotRules[slot].contentRole);
      if(!this.slotValueValid(slot,value))return {reject:'Показатель: целое число до двух цифр и не более одного знака + или −'};
    },
    measurementExponent(q,t,sign=false){
      const dim=children(q)[1],result=this.slotExponent(dim.parts[0],t,sign);if(result?.reject)return result;
      if(sign)return;
      const reg=U.registration(q);if(reg.offset!=='0'&&BigInt(U.powerText(dim))!==1n)return {reject:'Аффинная шкала °С допускает только степень 1; сначала преобразуйте в К'};
    },
    quantityPowerOffers(out,bin){
      const slot=bin.meta.rightSlot,rule=this.R.slotRules[slot],power=children(bin)[1],text=this.slotValueText(power,rule),add=(...a)=>this.offer(out,...a);
      out=out.filter(o=>o.law!=='unary.postfix').map(o=>o.law==='binary.link'?{...o,match:c=>c!=='^'&&o.match(c)}:o);
      if(!power&&rule.unary.maxDepth>0)add('quantity.sign',bin,slot,'+ −',c=>!!this.slotSign(rule,c),t=>this.slotExponent(bin,t,true));
      if(text.length<this.R.limits[rule.limit])add('quantity.exponent',bin,slot,'0…9 (до двух цифр)',c=>this.slotNextDigit(slot,power,c),t=>this.slotExponent(bin,t));
      else this.denials.push({match:c=>/^[0-9⁰¹²³⁴⁵⁶⁷⁸⁹]$/u.test(c),reason:'Лимит показателя степени: две цифры',owner:bin.id});
      const ready=!!power&&this.slotValueValid(slot,power);
      if(ready)this.offer(out,'measurement.spacing',bin,'spacing','пробел',U.space,t=>this.measurementSpacing(t));
      return ready?out:out.filter(o=>['quantity.sign','quantity.exponent'].includes(o.law));
    },
    measurementPowerOffers(out,f){
      const q=f.last,dim=children(q)[1],bin=dim.parts[0],slot=bin.meta.rightSlot,rule=this.R.slotRules[slot],power=U.exponentNode(dim),text=this.slotValueText(power,rule),add=(...a)=>this.offer(out,...a);
      if(!power&&rule.unary.maxDepth>0)add('dimension.sign',dim,slot,'+ −',c=>!!this.slotSign(rule,c),t=>this.measurementExponent(q,t,true));
      if(text.length<this.R.limits[rule.limit])add('dimension.exponent',dim,slot,'0…9 (до двух цифр)',c=>this.slotNextDigit(slot,power,c),t=>this.measurementExponent(q,t));
      else this.denials.push({match:c=>/^[0-9⁰¹²³⁴⁵⁶⁷⁸⁹]$/u.test(c),reason:'Лимит показателя степени: две цифры',owner:dim.id});
      const ready=!!power&&this.slotValueValid(slot,power);
      return ready?out.filter(o=>o.law!=='unary.postfix'):out.filter(o=>['dimension.sign','dimension.exponent'].includes(o.law));
    },
    offers(){
      let out=original.offers.call(this);const f=this.frame,last=f.last,R=this.R,add=(...a)=>this.offer(out,...a),nameChar=c=>R.alphabets.letter(c)||c==='°';
      if(['period','indices'].includes(f.frameKind))return out;
      if(last?.kind==='number'&&!f.expecting){
        add('measurement.gap',last,'name-draft','пробел → черновик',U.space,t=>this.measurementStart(f,t,true));add('measurement.name',last,'name-draft','имя / единица',nameChar,t=>this.measurementStart(f,t));
      }else if(last?.kind==='measurement_draft'){
        const name=children(last)[1],text=this.measurementText(last),reg=U.resolve(text,R.measurements);
        // A delimiter settles the name through the same executable event route.
        out=out.filter(o=>!['unary.postfix','collection.link'].includes(o.law)).map(o=>({...o,match:c=>!(reg&&c==='^')&&o.match(c),apply:t=>{this.measurementFinish(f,reg?'unit':'variable');return o.apply(t);}}));
        if(this.relationAllowed(f)&&f.relation?.meta.comparison&&!R.disabledLaws?.includes('collection.link')&&this.measurementCanSettle(f.relation,last))add('collection.link',f.collection||{id:`new:collection:${f.target?.id||f.exp?.id}`,kind:'collection'},'logical',Object.keys(R.logical).join(' '),c=>Object.hasOwn(R.logical,c),t=>{this.measurementFinish(f,reg?'unit':'variable');return this.logical(f,t);});
        if(!last.meta.nameClosed&&name.parts.filter(p=>p.role==='name').length<R.limits.name)add('measurement.name.append',name,'name','буква',nameChar,t=>this.measurementAppend(f,t));
        else if(!last.meta.nameClosed)this.denials.push({match:nameChar,reason:'Превышен лимит длины имени',owner:name.id});
        add('measurement.draft.space',last,'spacing','пробел',U.space,t=>{
          if(reg){this.measurementFinish(f,'unit');this.measurementSpacing(t);}else{this.append(t,last,'spacing');if(text)last.meta.nameClosed=true;}
        });
        if(reg){
          add('dimension.draft.power',last,'operator','^',c=>c==='^',t=>{this.measurementFinish(f,'unit');this.measurementPower(f.last,t);});
          add('dimension.draft.superscript',last,'integer-power','целая степень',c=>Object.hasOwn(U.superscript,c)||['⁺','⁻'].includes(c),t=>{
            this.measurementFinish(f,'unit');this.measurementPower(f.last,t,true);return this.measurementExponent(f.last,t,['⁺','⁻'].includes(t.char));
          });
        }
        return out;
      }else if(last?.kind==='quantity'){
        const dim=children(last)[1],leaf=U.unitLeaf(dim),reg=leaf.meta.registration,hasPower=dim.parts[0]?.kind==='binod';
        out=out.map(o=>o.law==='binary.link'?{...o,match:c=>c!=='^'&&o.match(c)}:o);
        if(hasPower)out=this.measurementPowerOffers(out,f);
        else{
          // A complete prefixed unit is sealed. An unprefixed ambiguous base may
          // only continue toward one registered prefix+base spelling (m → mm).
          if(!U.space(this.tokens.at(-1)?.char))add('measurement.unit.continue',leaf,'unit_name','зарегистрированное продолжение',c=>nameChar(c)&&(!R.measurements.nameRecognition.lockAfterRecognition||!reg.prefixId&&U.continuations(leaf.meta.spelling+c,R.measurements).length>0),t=>this.measurementContinueUnit(f,t));
          add('dimension.power',dim,'operator','^',c=>c==='^',t=>this.measurementPower(last,t));
          add('dimension.superscript',dim,'integer-power','целая степень',c=>Object.hasOwn(U.superscript,c)||['⁺','⁻'].includes(c),t=>{this.measurementPower(last,t,true);return this.measurementExponent(last,t,['⁺','⁻'].includes(t.char));});
        }
        const power=hasPower?U.exponentNode(dim):null;
        if(!hasPower||power&&this.slotValueValid('dimension.power',power))add('measurement.spacing',last,'spacing','пробел',U.space,t=>this.measurementSpacing(t));
        return out;
      }else if(last?.meta.rightSlot===R.measurements.quantityPowers.slot||last?.meta.rightSlot==='scalar.power'){
        return this.quantityPowerOffers(out,last);
      }else{
        if(R.arithmetic['^']&&last?.kind==='expression'&&last.meta.grouped&&last.meta.closed&&U.quantityForm(last)){
          out=out.map(o=>o.law==='binary.link'?{...o,match:c=>c!=='^'&&o.match(c)}:o);
          this.offer(out,'quantity.power',last,'operator','^',c=>c==='^',t=>this.quantityPower(f,t));
          this.offer(out,'quantity.superscript',last,R.measurements.quantityPowers.slot,'целая степень',c=>Object.hasOwn(U.superscript,c)||['⁺','⁻'].includes(c),t=>this.slotExponent(this.quantityPower(f,t,true),t,['⁺','⁻'].includes(t.char)));
        }
        this.offer(out,'measurement.spacing',f.exp,'spacing','пробел',U.space,t=>this.measurementSpacing(t));
      }
      if(last?.kind==='variable')out=out.filter(o=>o.law!=='name.fill'||!last.meta.nameClosed).map(o=>o.law==='name.fill'?{...o,apply:t=>{
        const result=o.apply(t);if(result?.reject)return result;
        const binding=[...walk(f.exp)].find(n=>n.meta.measurementCandidate&&children(n)[1]===last);
        if(binding){this.measurementReopen(f,binding,children(last)[0],children(binding)[0],binding.parts.filter(isToken));this.measurementRecognize(f,t);}return result;
      }}:o);
      if(R.arithmetic['^']&&last&&!f.expecting&&!last.meta.rightSlot&&!(last.kind==='expression'&&U.quantityForm(last)))add('scalar.superscript',last,'scalar.power','целая степень',c=>Object.hasOwn(U.superscript,c)||['⁺','⁻'].includes(c),t=>this.slotExponent(this.scalarPower(f,t),t,['⁺','⁻'].includes(t.char)));
      return out;
    },
    complete(n){
      if(!isNode(n))return false;
      if(n.meta.slot&&this.R.slotRules[n.meta.slot])return this.slotValueValid(n.meta.slot,n);
      const kids=children(n),valid=kids.every(k=>this.complete(k));
      if(n.kind==='measurement_draft')return false;
      if(n.kind==='binod'&&n.meta.rightSlot){const ops=n.parts.filter(isToken);return valid&&kids.length===2&&this.slotValueValid(n.meta.rightSlot,kids[1])&&!n.parts.some(p=>p.hole)&&(n.meta.superscript?ops.length===0:ops.length===1&&ops[0].role==='operator'&&ops[0].char==='^');}
      if(n.kind==='quantity')return valid&&kids.length===2&&kids[1].kind==='dimension';
      if(n.kind==='dimension_unit')return !!n.meta.registration;
      if(n.kind==='dimension'){const spec=this.R.blocks.dimension,body=kids[0],base=body&&children(body)[0];return valid&&kids.length===1&&(spec.baseKinds.includes(body.kind)||body.kind==='binod'&&body.meta.domain==='dimension'&&body.meta.rightSlot===spec.slotRules.power&&(spec.baseKinds.includes(base?.kind)||n.meta.derived&&base?.meta.domain==='dimension'));}
      if(n.kind==='binod'&&(n.meta.implicit||n.meta.superscript))return valid&&kids.length===2&&!n.parts.some(p=>p.hole);
      return original.complete.call(this,n);
    },
    obligations(){const out=original.obligations.call(this);for(const n of walk(this.top.root))if(n.kind==='measurement_draft'||(n.kind==='quantity'||n.meta.rightSlot===this.R.measurements.quantityPowers.slot)&&!this.complete(n)){
      const ids=(n.kind==='measurement_draft'?[...characters(children(n)[1])]:[...characters(n)]).map(t=>t.id),causes=ids.length?ids:n.parts.filter(isToken).map(t=>t.id);
      out.push({kind:'measurement',owner:n.id,causes,ids,zone:'node',reason:n.kind==='measurement_draft'?'Черновик имени: основная единица ещё не определена':'Ожидается целый показатель до двух цифр'});
    }return out;}
  };
  const beforeEvent=(editor,event)=>{
    if(event.type!=='FOCUS')return;
    const projected=editor.projection(),positions=new Map(projected.map.map(m=>[m.id,m])),drafts=[...walk(editor.candidateBuilder.top.root)].filter(n=>n.kind==='measurement_draft');let changed=false;
    for(const draft of drafts){const base=children(draft)[1],tokens=base.parts.filter(p=>isToken(p)&&p.role==='name');if(!tokens.length)continue;
      const first=positions.get(tokens[0].id),last=positions.get(tokens.at(-1).id),at=event.position??editor.caret;
      if(!event.exit&&at>=first?.start&&at<=last?.end)continue;
      const spelling=tokens.map(t=>t.char).join(''),reg=U.resolve(spelling,editor.registry.measurements),token=editor.tokens.find(t=>t.id===tokens.at(-1).id);if(!token)continue;
      token.extension={...token.extension,measurements:{role:reg?'unit':'variable',spelling}};changed=true;
      editor.journal.push({type:'NAME_FOCUS_DECISION',id:token.id,role:reg?'unit':'variable',spelling});
    }
    if(changed)editor.boundaries.refresh(editor,true);
  };
  return extendArgumentLists(extendImplicit(extendNames({...baseRegistry,version:baseRegistry.version+' / measurements-addon-1.5',measurements:U.catalogue,
    limits:{...baseRegistry.limits,dimensionExponentDigits:U.catalogue.integerPowers.maximumDigits},slotRules:{...baseRegistry.slotRules,'dimension.power':U.catalogue.integerPowers,'scalar.power':{...U.catalogue.integerPowers,slot:'scalar.power',limit:'digits'},[U.catalogue.quantityPowers.slot]:{...U.catalogue[U.catalogue.quantityPowers.integerRule],slot:U.catalogue.quantityPowers.slot}},
    lifecycle:{...baseRegistry.lifecycle,beforeEvent},
    blocks:{...baseRegistry.blocks,
      quantity:block('Величина','quantity',['value','dimension'],{behavior:'unary-binding'}),
      measurement_draft:block('Черновик величины','quantity',['value','name'],{draft:true}),
      dimension:block('Размерность','dimension',['registered-unit','integer-power?'],{baseKinds:['dimension_unit'],slotRules:{power:'dimension.power'}}),
      dimension_unit:block('Единица СИ','unit',['unit_name'],{alphabet:'registered-name',limit:'name'})},executor:{...original,...laws},
    projections:{
      integer:(n,{base,local,children})=>['dimension.power','scalar.power',U.catalogue.quantityPowers.slot].includes(n.meta.slot)?{...base,value:Array.from(local(n,'digits'),c=>U.superscript[c]??c).join(''),children:[]}:null,
      unod:(n,{base,local,children})=>['dimension.power','scalar.power',U.catalogue.quantityPowers.slot].includes(n.meta.slot)?{...base,operator:U.catalogue.integerPowers.unary.operators.find(op=>op.symbols.includes(local(n,'operator')))?.key,glyph:local(n,'operator'),position:n.meta.position,children:children()}:null,
      quantity:(n,{base,children})=>({...base,binding:'unary',children:children()}),
      dimension:(n,{base,children})=>({...base,unitId:n.meta.unitId,power:U.powerText(n),children:children()}),
      dimension_unit:(n,{base,local})=>({...base,value:local(n,'unit_name'),registration:n.meta.registration,children:[]}),
      binod:(n,{base,children})=>n.meta.implicit||n.meta.superscript?{...base,operator:n.meta.implicit?'*':'^',implicit:!!n.meta.implicit,children:children()}:null
    }})));
}
return {extendRegistry,registry:extendRegistry(module_3.registry)};
})();

// Project registered values and units onto detached expression trees.
function projectUnits(n, measurements=module_units.catalogue){
  return module_registry_expansion.expand(n,{representation:'expression',measurements,constants:false}).tree;
}

// Fis_data is a read-only semantic provider. It never dispatches EDIT events,
// parses source text, writes tokens, or participates in mathematical equivalence.
const module_fis_data = (()=>{
  // BEGIN PHYSICAL REGISTRY CODEC (generated mirror of shared/physical_registry.cjs)
  // Compact source -> existing reference/runtime contract. No caller-specific rules.
  function hydratePhysicalRegistry(quants, usage, policy, units) {
    if (!usage?.symbols) {
      if(quants?.schema_version==='1.0.0'&&quants.quantities&&!quants.meta)throw Error('Mixed compact and legacy physical registries');
      return {quants,usage};
    }
    if (quants?.schema_version!=='1.0.0'||usage.schema_version!=='1.0.0'||!quants.quantities||!policy?.physical_registry)
      throw Error('Unsupported or incomplete compact physical registry');
    const p=policy.physical_registry, ids=new Map(), decoded=new Map(), active=new Set(), byUsage=new Map();
    const mathLabels={scalar:'скаляр',vector:'вектор',pseudovector:'псевдовектор',complex:'комплексное'};
    const categories=Object.entries(quants.quantities);
    for(const [kind,groups] of categories)for(const [group,rows] of Object.entries(groups))for(const [id,q] of Object.entries(rows)){
      if(ids.has(id)||!mathLabels[q.math_kind]||typeof q.dimension!=='string'||!Array.isArray(q.invariants)||Object.keys(q).some(k=>!['dimension','math_kind','invariants','value'].includes(k)))throw Error('Invalid quantity '+id);
      ids.set(id,{id,q,kind,group});
    }
    // Expand a decimal lexically, without losing integer digits via Number().
    function decimal(text) {
      const m=/^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(text);
      if(!m)throw Error('Invalid decimal '+text);
      const exp=Number(m[4]||0),digits=m[2]+(m[3]||''),point=m[2].length+exp;
      if(!Number.isSafeInteger(exp)||Math.abs(exp)>100||digits.length>100)throw Error('Decimal out of bounds');
      const unsigned=point<=0?'0.'+'0'.repeat(-point)+digits:point>=digits.length?digits+'0'.repeat(point-digits.length):digits.slice(0,point)+'.'+digits.slice(point);
      return (m[1]==='-'?'-':'')+unsigned;
    }
    function literal(text){const s=decimal(text);return [s.includes('.')?'decimal':'integer',s];}
    // A limit evaluation for the Euler–Mascheroni constant (not a stored rounded constant).
    function gamma(){const n=32;let h=0,c=0;for(let i=1;i<=n;i++){const y=1/i-c,t=h+y;c=(t-h)-y;h=t;}return h-Math.log(n)-1/(2*n)+1/(12*n*n)-1/(120*n**4)+1/(252*n**6)-1/(240*n**8)+1/(132*n**10)-691/(32760*n**12);}
    function formula(text) {
      const stream=text.match(/(?:\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[CM]\d{3}|[πeγi√()+*/^−-])/gu)||[];
      if(stream.join('')!==text||stream.length>128)throw Error('Invalid constant expression '+text);
      let at=0;
      const atom=()=>{
        const t=stream[at++];
        if(t==='('){const a=sum();if(stream[at++]!==')')throw Error('Unclosed constant expression');return a;}
        if(t==='√'){const a=atom();return {tree:['^',a.tree,['/',literal('1'),literal('2')]],num:Math.sqrt(a.num),symbolic:true};}
        if(t==='-'||t==='−'){const a=atom();return {...a,tree:['neg',a.tree],num:-a.num};}
        if(/^\d/.test(t||'')){return {tree:literal(t),num:Number(t),symbolic:false};}
        if(/^[CM]\d{3}$/.test(t||'')){const a=value(t);if(!a.sourceExact&&!a.exact)throw Error('Exact constant references approximate value '+t);return {tree:['ref','constant',t],num:a.value,symbolic:true};}
        if(['π','e','γ','i'].includes(t))return {tree:['symbol',t==='π'?'pi':t],num:t==='π'?Math.PI:t==='e'?Math.E:t==='γ'?gamma():'0 + 1i',symbolic:t!=='i'};
        throw Error('Invalid constant token '+t);
      };
      const combine=(a,op,b)=>{
        if(typeof a.num!=='number'||typeof b.num!=='number')throw Error('Unsupported complex constant expression');
        const num=op==='+'?a.num+b.num:op==='-'?a.num-b.num:op==='*'?a.num*b.num:op==='/'?a.num/b.num:a.num**b.num;
        return {tree:[op,a.tree,b.tree],num,symbolic:true};
      };
      const power=()=>{let a=atom();if(stream[at]==='^'){at++;a=combine(a,'^',power());}return a;};
      const product=()=>{let a=power();while(at<stream.length){const t=stream[at];if(t==='*'||t==='/'){at++;a=combine(a,t,power());}else if(t==='('||t==='√'||/^(?:[πeγiCM]|\d)/u.test(t)){a=combine(a,'*',power());}else break;}return a;};
      const sum=()=>{let a=product();while(['+','-','−'].includes(stream[at])){const op=stream[at++];a=combine(a,op==='−'?'-':op,product());}return a;};
      const out=sum();if(at!==stream.length||(typeof out.num==='number'&&!Number.isFinite(out.num)))throw Error('Invalid constant result '+text);return out;
    }
    function value(id){
      if(decoded.has(id))return decoded.get(id);
      if(active.has(id)||!ids.has(id))throw Error('Cyclic or missing constant '+id);
      const {q,kind}=ids.get(id);if(typeof q.value!=='string'||!q.value)throw Error('Invalid constant value '+id);
      active.add(id);
      const raw=q.value,measure=/^([+-]?\d+(?:\.\d+)?)\((\d+)\)(?:[eE]([+-]?\d+))?$/.exec(raw);
      let result;
      if(measure){const exp=Number(measure[3]||0),digits=(measure[1].split('.')[1]||'').length;result={value:Number(measure[1]+'e'+exp),exact:false,uncertainty:Number(measure[2]+'e'+(exp-digits))};}
      else if(raw.startsWith('~')){decimal(raw.slice(1));result={value:Number(raw.slice(1)),exact:false};}
      else {const v=formula(raw);result={value:v.num,exact:!v.symbolic,sourceExact:true};
        if(kind==='физическая величина'){
          const source=p.quantity_sources?.[id]?.source;
          if(!source?.edition)throw Error('Missing exact constant provenance '+id);
          result.coefficient_value={expression:v.tree,unit_system:'SI',exact:true,source};
          if(!v.symbolic)result.exact=true;
        }
      }
      active.delete(id);decoded.set(id,result);return result;
    }
    function siUnit(dimension){
      const bases=units?.base_components;if(!bases||dimension==='[1]')return undefined;
      const atoms=dimension.slice(1,-1).split(' ').map(t=>{const m=/^([^\^]+)(?:\^\{?(-?\d+)\}?)?$/.exec(t);if(!m||!bases[m[1]])throw Error('Invalid SI dimension '+dimension);return bases[m[1]].si_symbol[0]+(m[2]?'^'+m[2]:'');});
      return atoms.join('·');
    }
    const expandedQuants={meta:{version:'1.0.0'},quantities:{},history_people:p.history_people||{},history_metadata:p.history_metadata||{}};
    for(const [kind,groups] of categories){const target=expandedQuants.quantities[kind]={};
      for(const [group,rows] of Object.entries(groups)){target[group]=Object.entries(rows).map(([id,q])=>{
        const row={id,dimension:q.dimension,math_kind:[q.math_kind,mathLabels[q.math_kind]],invariance:q.invariants};
        if(Object.hasOwn(q,'value')){const {sourceExact,...v}=value(id);Object.assign(row,v);if(kind==='физическая величина'){
          const unit=siUnit(q.dimension);if(unit)row.value_unit=unit;
        }}
        if(p.quantity_history?.[id])row.history=p.quantity_history[id];
        if(p.quantity_sources?.[id]?.reference_url)row.reference_url=p.quantity_sources[id].reference_url;
        return row;
      });}
    }
    const ordered=p.quantity_order||[];if(new Set(ordered).size!==ordered.length||ordered.some(id=>!ids.has(id)))throw Error('Invalid quantity presentation order');
    const expandedUsage={meta:{version:'1.0.0'},usages:Object.fromEntries([...ordered,...[...ids.keys()].filter(id=>!ordered.includes(id))].map(id=>[id,[]])),notation:p.notation};
    for(const [symbol,groups] of Object.entries(usage.symbols)){
      if(!symbol||!groups||typeof groups!=='object')throw Error('Invalid symbol group');
      for(const [qid,rows] of Object.entries(groups)){
        if(!ids.has(qid))throw Error('Unknown quantity '+qid);
        for(const [name_id,u] of Object.entries(rows)){
          if(byUsage.has(name_id)||!Array.isArray(u.name)||u.name.length!==2||typeof u.role!=='string'||!Array.isArray(u.domains)||Object.keys(u).some(k=>!['name','role','domains'].includes(k)))throw Error('Invalid usage '+name_id);
          const ctx=p.usage_contexts?.[name_id];if(!ctx||!Number.isInteger(ctx.min_grade))throw Error('Missing usage context '+name_id);
          const row={name_id,symbol,name:u.name,role:u.role,domains:u.domains,min_grade:ctx.min_grade,notation_kind:ids.get(qid).group==='наблюдаемая величина'&&!symbol.includes('_')?'compositional':'fixed'};
          if(Object.hasOwn(ctx,'domain_min_grade')){
            if(Object.keys(ctx.domain_min_grade).some(d=>!u.domains.includes(d)))throw Error('Unknown usage override domain '+name_id);
            row.domain_min_grade=Object.fromEntries(u.domains.map(d=>[d,ctx.domain_min_grade[d]??ctx.min_grade]));
          }
          if(ctx.representation)row.representation=ctx.representation;
          byUsage.set(name_id,row);expandedUsage.usages[qid].push(row);
        }
      }
    }
    for(const [symbol,id] of Object.entries(usage.aliases||{})){const row=byUsage.get(id);if(!row||!symbol||symbol===row.symbol)throw Error('Invalid notation alias '+symbol);(row.aliases??=[]).push(symbol);}
    for(const [qid,rows] of Object.entries(expandedUsage.usages)){
      const order=p.usage_order?.[qid];
      if(!rows.length||order&&(order.length!==rows.length||new Set(order).size!==rows.length||rows.some(r=>!order.includes(r.name_id))))throw Error('Invalid usage order '+qid);
      rows.sort((a,b)=>order?order.indexOf(a.name_id)-order.indexOf(b.name_id):a.name_id.localeCompare(b.name_id));
    }
    for(const id of Object.keys(p.usage_contexts))if(!byUsage.has(id))throw Error('Unknown usage context '+id);
    return {quants:expandedQuants,usage:expandedUsage};
  }
  // END PHYSICAL REGISTRY CODEC
  // BEGIN LAW REGISTRY CODEC (generated mirror of shared/law_registry.cjs)
  // The law string is authoritative. This lexical projection extracts notation
  // occurrences only; the mathematical parser and proof engine remain Matchin's.
  function lawOccurrences(lines) {
    const functions = /^(?:sqrt|root|sin|cos|tan|cot|tg|ctg|log|ln|exp|abs|arcsin|arccos|arctan|min|max|lim)(?=\s*\()/u;
    const atom = /^[\p{L}](?:_\[[^\]]+\]|_[\p{L}\p{N}]+)?/u;
    const out=[];
    for(const [index,line] of lines.entries()){
      let s=line;
      while(s){
        const fun=functions.exec(s);if(fun){s=s.slice(fun[0].length);continue;}
        const vector=/^vec\(([^()]*)\)/u.exec(s);if(vector){out.push({symbol:vector[0],line:index+1});s=s.slice(vector[0].length);continue;}
        if(/^Δ(?=[\p{L}])/u.test(s)){s=s.slice(1);continue;}
        const m=atom.exec(s);
        if(m){out.push({symbol:m[0],line:index+1});s=s.slice(m[0].length);continue;}
        s=s.slice(1);
      }
    }
    return out;
  }
  function lawNotationKey(symbol){
    return symbol.replace(/^vec\((.*)\)$/u,'$1').replace(/_+$/u,'').replace(/_\[([^\]]+)\]/gu,'_$1');
  }
  function lawUsageResolver(usages,domains,quants){
    const rows=[],byId=new Map(),types=new Map();
    for(const groups of Object.values(quants?.quantities||{}))for(const group of Object.values(groups))for(const q of group)types.set(q.id,q.math_kind?.[0]);
    for(const [qid,items] of Object.entries(usages?.usages||{}))for(const u of items){const row={...u,qid};rows.push(row);byId.set(u.name_id,row);}
    const lineage=id=>{const out=[];while(id&&!out.includes(id)){out.push(id);id=domains?.domains?.[id]?.parent;}return out;};
    function resolve(symbol,domain){
      const key=lawNotationKey(symbol),base=key.split('_')[0];
      const candidates=rows.map(u=>{
        const names=[u.symbol,...(u.aliases||[])].map(lawNotationKey);
        const exact=names.includes(key),generic=u.notation_kind!=='fixed'&&names.includes(base);
        if(!exact&&!generic)return null;
        const ds=u.domains||[],score=ds.some(d=>d===domain)?6:ds.some(d=>lineage(d).includes(domain))?4:ds.some(d=>lineage(domain).includes(d))?3:ds.includes('general')?1:0;
        return {u,score:(exact?20:10)+score};
      }).filter(Boolean).sort((a,b)=>b.score-a.score);
      return candidates.length&&(!candidates[1]||candidates[0].score>candidates[1].score)?candidates[0].u:null;
    }
    const representation=(symbol,qid)=> /^vec\(/u.test(symbol)||/_$/u.test(symbol)?'vector': /_(?:\[)?(?:[^\]]*,)?[xyz](?:\])?$/u.test(symbol)&&['vector','pseudovector'].includes(types.get(qid))?'projection':['vector','pseudovector'].includes(types.get(qid))?'magnitude':'scalar';
    return {resolve,byId,representation};
  }
  // Reconstruct the existing normalized formula contract, then the common
  // formula codec resolves references and validates component identities.
  function expandLawFormulas(catalog,usage,domains,quants,policy){
    if(catalog?.schema_version!=='2.0.0'&&!catalog?.laws)return catalog;
    if(catalog?.schema_version!=='2.0.0'||!catalog.laws||Array.isArray(catalog.laws))throw Error('Unsupported compact law registry');
    const p=policy?.law_registry?.formulas;if(!p?.catalog||!p.entries)throw Error('Missing formula content policy');
    const resolver=lawUsageResolver(usage,domains,quants);
    const laws=catalog.laws;
    function form(row,meta,lawId,domain,variant){
      const {bindings={},symbols,expression,expression_ref,...rest}=row;
      if(expression_ref&&(expression!==undefined||!/^P\d{3,}\/source$/.test(expression_ref)))throw Error('Invalid expression reference: '+lawId);
      const source=expression_ref?laws[expression_ref.split('/')[0]]?.expression:expression;
      if(typeof source!=='string'&&!Array.isArray(source))throw Error('Missing law expression '+lawId);
      const lines=Array.isArray(source)?source:[source];
      const scanned=lawOccurrences(lines);
      const occurrences=symbols?symbols.map((symbol,i)=>({symbol,line:scanned[i]?.line})):scanned;
      const components=occurrences.map((token,i)=>{
        const b=bindings[i+1]||{},symbol=b.symbol??token.symbol;
        const inferred=resolver.resolve(symbol,domain);
        const u=b.usage?resolver.byId.get(b.usage):inferred;
        const ref=b.ref_id??u?.qid,role=b.role??u?.role;
        if(!ref||!role||b.usage&&!u)throw Error('Unresolved formula binding '+lawId+'/'+(i+1)+' '+symbol);
        const {usage:chosen,legacy,...overrides}=b;
        const c={symbol,representation:resolver.representation(symbol,ref),...(lines.length>1&&token.line?{line:token.line}:{}),...overrides};
        if(legacy||!u||ref!==u.qid){c.ref_id=ref;c.role=role;}
        else {c.usage_id=u.name_id;if(role!==u.role)c.role=role;delete c.ref_id;}
        return c;
      });
      if(Object.keys(bindings).some(i=>!/^\d+$/.test(i)||+i<1||+i>components.length))throw Error('Invalid binding position '+lawId);
      return {...meta,...rest,...(expression_ref?{expression_ref}:variant?{lines}:{expression:lines[0]}),components};
    }
    const formulas=Object.entries(laws).map(([law_id,row])=>{
      const {forms,...base}=row,m=p.entries[law_id];
      if(!m)throw Error('Missing formula policy '+law_id);
      if(!/^P\d{3,}$/.test(law_id))throw Error('Invalid formula ID '+law_id);
      const {forms:fm,history_ref,reference_url_ref,...meta}=m;
      if(history_ref){if(!Object.hasOwn(p.history||{},history_ref))throw Error('Unknown history profile '+law_id);meta.history=p.history[history_ref];}
      if(reference_url_ref){if(!Object.hasOwn(p.references||{},reference_url_ref))throw Error('Unknown source reference '+law_id);meta.reference_url=p.references[reference_url_ref];}
      const out={law_id,...form(base,meta,law_id,row.domain,false)};
      if(forms){const {variants,...settings}=forms;out.forms={...fm?.settings,...settings,variants:Object.entries(variants||{}).map(([id,v])=>({id,...form(v,fm?.variants?.[id],law_id+'/'+id,row.domain,true)}))};}
      return out;
    });
    return {...p.catalog,formula_count:formulas.length,formulas};
  }
  function splitLawRule(text){
    if(typeof text!=='string')throw Error('Missing law rule');
    let depth=0,at=-1;for(let i=0;i<text.length;i++){const c=text[i];if(c==='('||c==='[')depth++;else if(c===')'||c===']')depth--;else if(depth===0&&(c==='⇔'||c==='⇒')){if(at>=0)throw Error('Multiple root transitions: '+text);at=i;}}
    if(depth!==0||at<0||!text.slice(0,at).trim()||!text.slice(at+1).trim())throw Error('Invalid transition: '+text);
    return [text.slice(0,at).trim(),text.slice(at+1).trim(),text[at]==='⇔'?'equivalence':'implication'];
  }
  function expandMathLaws(catalog,policy,kind){
    if(catalog?.schema_version!=='2.0.0'&&!catalog?.laws)return catalog;
    if(catalog?.schema_version!=='2.0.0'||!catalog.laws||Array.isArray(catalog.laws))throw Error('Unsupported compact law registry');
    const p=policy?.law_registry?.[kind];if(!p?.catalog||!p.entries)throw Error('Missing '+kind+' content policy');
    const inference=kind==='inference',prefix=inference?'E':'T';
    const rules=Object.entries(catalog.laws).map(([rule_id,row])=>{
      const {family,rule,conditions=null,normalize=false}=row,m=p.entries[rule_id]||{};
      if(!new RegExp('^'+prefix+'[0-9]{3,}$').test(rule_id)||typeof family!=='string'||Object.keys(row).some(k=>!['family','rule','conditions','normalize'].includes(k)))throw Error('Invalid law '+rule_id);
      const [input,output,connection]=splitLawRule(rule);
      const {history,...meta}=m;
      if(history&&!Object.hasOwn(p.history||{},history))throw Error('Unknown rule history '+rule_id);
      if(Object.keys(meta).some(k=>!['legacy_id','min_grade','presentation_alias_of'].includes(k)))throw Error('Unexpected rule policy '+rule_id);
      return {rule_id,family,mode:inference?'inference':normalize?'normalize':'manual_only',...(inference?{input,output,connection}:{rewrite:rule}),conditions,...meta,...(history?{history:p.history[history]}:{})};
    });
    return {...p.catalog,rule_count:rules.length,rules,derived_parameters:true};
  }
  // END LAW REGISTRY CODEC
  // BEGIN FORMULA CATALOG CODEC (generated mirror of shared/formula_catalog.cjs)
  function hydrateFormulaCatalog(catalog, usageRegistry) {
    // Expanded catalogues (including 1.2 and earlier) are idempotent.
    if (!catalog?.normalization) return catalog;
    const {normalization: policy, ...expanded} = catalog;
    const references = catalog.schema_version === '1.4.0';
    if ((!references && catalog.schema_version !== '1.3.0') ||
        (references && policy.form_expression !== 'direct_source_reference') ||
        policy.component_order !== 'array_index_1' || policy.component_ref !== 'usage_id' ||
        policy.component_role !== 'usage_id_unless_explicit' || policy.form_default !== 'source' ||
        !policy.school_presentation || !Array.isArray(catalog.formulas) ||
        !usageRegistry?.usages) throw Error('Unsupported or incomplete normalized formula catalogue');
    const index = new Map();
    for (const [qid, rows] of Object.entries(usageRegistry.usages)) {
      for (const u of rows) {
        if (!u.name_id || index.has(u.name_id)) throw Error('Duplicate or missing usage ID: '+u.name_id);
        index.set(u.name_id, {qid, role:u.role});
      }
    }
    const components = (items, location) => {
      if (!Array.isArray(items)) throw Error('Missing components: '+location);
      return items.map((c, i) => {
        const out = {...c, order:c.order ?? i+1};
        if (out.order !== i+1) throw Error('Invalid component order: '+location);
        if (c.usage_id) {
          const u = index.get(c.usage_id);
          if (!u || (c.ref_id != null && c.ref_id !== u.qid))
            throw Error('Invalid usage reference: '+location+'/'+c.usage_id);
          out.ref_id = u.qid;
          if (!Object.hasOwn(c,'role')) out.role = u.role;
        }
        if (!out.ref_id || !out.role) throw Error('Missing component identity: '+location);
        return out;
      });
    };
    // One concrete source owns a block input. A reference never inherits its
    // components, conditions, grade, history or context. References are direct
    // and may neither override a local expression nor form a chain.
    const sourceExpressions = new Map(), lawIds = new Set();
    for (const law of catalog.formulas) {
      if (!law.law_id || lawIds.has(law.law_id)) throw Error('Duplicate or missing law ID: '+law.law_id);
      lawIds.add(law.law_id);
      if (!Object.hasOwn(law,'expression_ref') && typeof law.expression === 'string' && law.expression.trim())
        sourceExpressions.set(law.law_id+'/source',law.expression);
    }
    const linesFor = (form, field, location) => {
      if (form.same_context===true && (field!=='lines'||form.expression_ref!==location.split('/')[0]+'/source'))
        throw Error('Invalid same-context alias: '+location);
      if (Object.hasOwn(form,'expression_ref')) {
        if (!references || Object.hasOwn(form,field) || !sourceExpressions.has(form.expression_ref))
          throw Error('Invalid expression reference: '+location);
        return [sourceExpressions.get(form.expression_ref)];
      }
      const lines = field === 'expression' ? [form.expression] : form.lines;
      if (!Array.isArray(lines) || !lines.length || lines.some(s=>typeof s!=='string'||!s.trim()))
        throw Error('Missing expression: '+location);
      return lines;
    };
    expanded.formulas = catalog.formulas.map(law => {
      const out = {...law, expression:linesFor(law,'expression',law.law_id)[0], components:components(law.components, law.law_id)};
      if (!Object.hasOwn(law,'school_presentation')) out.school_presentation = {...policy.school_presentation};
      if (law.forms) {
        out.forms = {...law.forms};
        if (!Object.hasOwn(law.forms,'default')) out.forms.default = policy.form_default;
        if (Array.isArray(law.forms.variants)) out.forms.variants = law.forms.variants.map(v =>
          ({...v, lines:linesFor(v,'lines',law.law_id+'/'+v.id), components:components(v.components, law.law_id+'/'+v.id)}));
      }
      return out;
    });
    return expanded;
  }
  // END FORMULA CATALOG CODEC
  const SOURCE=Object.freeze({repository:'Cube3-C3/Packages',ref:'dev',revision:'e3a58c3da8042a8f6e285d67554adf77e4454c42',
    // The executable coefficient/AST model is a separate legacy contract.
    // Live school references and symbols come from the requested revision.
    fileRevisions:Object.freeze({physi_quant:'3ec619dcf63c30048a7d2f81bed311fe7ab9a5f7',usages:'3ec619dcf63c30048a7d2f81bed311fe7ab9a5f7',units:'79309f3ff2f428fddc550420adaf39e4cec0f18e',domains:'3ec619dcf63c30048a7d2f81bed311fe7ab9a5f7',quantity_constraints:'3ec619dcf63c30048a7d2f81bed311fe7ab9a5f7',physi_coefficients:'3ec619dcf63c30048a7d2f81bed311fe7ab9a5f7',physi_formulas:'3ec619dcf63c30048a7d2f81bed311fe7ab9a5f7',AST:'3ec619dcf63c30048a7d2f81bed311fe7ab9a5f7',constraints:'3ec619dcf63c30048a7d2f81bed311fe7ab9a5f7',transformations_catalog:'e3a58c3da8042a8f6e285d67554adf77e4454c42',inference_catalog:'9be60bea7e688585f1d3d0055421398136d7bf69'}),
    files:Object.freeze({physi_quant:'Fis_data/physi_quant.json',usages:'Fis_data/usages.json',units:'Fis_data/units.json',domains:'Fis_data/domains.json',quantity_constraints:'Fis_data/quantity_constraints.json',physi_coefficients:'Fis_data/physi_coefficients.json',physi_formulas:'Fis_data/physi_formulas.json',AST:'Fis_data/AST.json',constraints:'math_data/constraints.json',transformations_catalog:'math_data/transformations.catalog.json',inference_catalog:'math_data/inference.catalog.json'})});
  const MATH_FILES=Object.freeze({"transformations_catalog":"math_data/transforms.json","inference_catalog":"math_data/inference.json"});
  const SCHOOL_FILES=Object.freeze({
    physi_quant:'Fis_data/quants.json',usages:'Fis_data/usage.json',domains:SOURCE.files.domains,units:SOURCE.files.units,content_policy:'Projection/content-policy.json',
    ...MATH_FILES,physical_catalog:'Fis_data/formulas.json',applicability:'Fis_data/applicability.contexts.json'
  });
  const bundledV484={"usages":{"meta":{"version":"0.4","description":"Контекстные употребления обозначений. Группировка по quantity_id (как в старом symbols.json). name_id — стабильный ключ употребления. Имена и символы живут здесь; domains[] + role дают контекст.","created":"2026-08-13","language_order":["en","ru"],"notes":"Перестроен на группировку по id величины. symbols.json удалён. | v0.4: числовое выражение употребления переопределяет величину; ℏ = h/(2π), не h."},"usages":{"Q001":[{"name_id":"S001","symbol":"E","name":["energy","энергия"],"domains":["general","mechanics","special_relativity"],"role":"energy","notes":"Основное обозначение энергии"},{"name_id":"S002","symbol":"ℰ","name":["energy (script)","энергия (скрипт)"],"domains":["electromagnetism","continuum_mechanics"],"role":"energy_script","notes":"Альтернативное"},{"name_id":"S012","symbol":"U","name":["internal energy","внутренняя энергия"],"domains":["thermodynamics"],"role":"internal_energy","notes":"Внутренняя энергия"},{"name_id":"S013","symbol":"e","name":["particle energy","энергия частицы"],"domains":["particle_physics"],"role":"particle_energy","notes":"Энергия частицы"}],"Q002":[{"name_id":"S003","symbol":"p","name":["momentum","импульс"],"domains":["general","mechanics","quantum_mechanics"],"role":"momentum","notes":"Импульс"}],"Q003":[{"name_id":"S005","symbol":"m","name":["mass","масса"],"domains":["general","mechanics"],"role":"mass","notes":"Масса"}],"Q004":[{"name_id":"S014","symbol":"F","name":["force","сила"],"domains":["mechanics","dynamics"],"role":"force","notes":"Основное обозначение силы"}],"Q005":[{"name_id":"S010","symbol":"v","name":["velocity","скорость"],"domains":["general","kinematics"],"role":"velocity","notes":"Скорость"},{"name_id":"S011","symbol":"u","name":["flow / initial velocity","скорость потока / начальная"],"domains":["fluid_mechanics","kinematics"],"role":"flow_velocity","notes":"Начальная или скорость потока"}],"Q006":[{"name_id":"S035","symbol":"a","name":["acceleration","ускорение"],"domains":["general","kinematics"],"role":"acceleration","notes":"Ускорение"},{"name_id":"S049","symbol":"g","name":["free-fall acceleration","ускорение свободного падения"],"domains":["mechanics","dynamics","kinematics","fluid_mechanics","oscillations"],"role":"free_fall_acceleration","notes":"Ускорение свободного падения (модуль g ≈ 9.8 м/с² у поверхности Земли); в формулах маятника, Архимеда, потенциальной энергии."}],"Q007":[{"name_id":"S018","symbol":"t","name":["time","время"],"domains":["general"],"role":"time","notes":"Время"},{"name_id":"S019","symbol":"T","name":["period","период"],"domains":["oscillations_and_waves"],"role":"period","notes":"Период"}],"Q008":[{"name_id":"S007","symbol":"l","name":["length","длина"],"domains":["general"],"role":"length","notes":"Длина"},{"name_id":"S008","symbol":"x","name":["coordinate","координата"],"domains":["general","kinematics"],"role":"coordinate","notes":"Координата"},{"name_id":"S009","symbol":"s","name":["path length","путь"],"domains":["kinematics","general"],"role":"path_length","notes":"Путь"},{"name_id":"S020","symbol":"r","name":["radius vector / inter-center distance","радиус-вектор"],"domains":["general","mechanics"],"role":"radius_vector","notes":"Радиус-вектор"},{"name_id":"S021","symbol":"R","name":["radius","радиус"],"domains":["general"],"role":"radius","notes":"Радиус"},{"name_id":"S022","symbol":"h","name":["height","высота"],"domains":["general","mechanics"],"role":"height","notes":"Высота"},{"name_id":"S023","symbol":"d","name":["distance / object distance","расстояние / расстояние до предмета"],"domains":["general","optics","geometrical_optics"],"role":"distance","notes":"Расстояние"},{"name_id":"S025","symbol":"A","name":["amplitude","амплитуда"],"domains":["oscillations_and_waves"],"role":"amplitude","notes":"Амплитуда"},{"name_id":"S026","symbol":"λ","name":["wavelength","длина волны"],"domains":["oscillations_and_waves","wave_optics"],"role":"wavelength","notes":"Длина волны"},{"name_id":"S102","symbol":"Δ","name":["path difference","разность хода"],"domains":["optics","wave_optics","oscillations_and_waves"],"role":"path_difference","notes":"Оптическая разность хода; в интерференции Δ = kλ, Δ = (2k+1)λ/2"},{"name_id":"S027","symbol":"F","name":["focal length","фокусное расстояние"],"domains":["optics","geometrical_optics"],"role":"focal_length","notes":"Фокусное расстояние"},{"name_id":"S028","symbol":"f","name":["image distance","расстояние до изображения"],"domains":["optics","geometrical_optics"],"role":"image_distance","notes":"Расстояние до изображения"}],"Q009":[{"name_id":"S015","symbol":"A","name":["work","работа"],"domains":["mechanics","dynamics"],"role":"work","notes":"Работа"},{"name_id":"S016","symbol":"W","name":["electrical work","работа тока"],"domains":["electromagnetism","circuit_theory"],"role":"electrical_work","notes":"Работа тока"}],"Q010":[{"name_id":"S017","symbol":"Q","name":["heat","количество теплоты"],"domains":["thermodynamics"],"role":"heat","notes":"Количество теплоты"}],"Q011":[{"name_id":"S029","symbol":"P","name":["power","мощность"],"domains":["general","mechanics","circuit_theory"],"role":"power","notes":"Мощность"},{"name_id":"S030","symbol":"N","name":["mechanical power","механическая мощность"],"domains":["mechanics","dynamics"],"role":"mechanical_power","notes":"Механическая мощность"}],"Q012":[{"name_id":"S031","symbol":"U","name":["electric potential / EMF","электрический потенциал / ЭДС"],"domains":["electrostatics","circuit_theory"],"role":"potential_emf","notes":"Потенциал и ЭДС"},{"name_id":"S032","symbol":"ε","name":["electromotive force","ЭДС"],"domains":["circuit_theory","electromagnetism"],"role":"emf","notes":"ЭДС"},{"name_id":"S033","symbol":"φ","name":["electric potential (φ)","электрический потенциал (φ)"],"domains":["electrostatics"],"role":"potential_phi","notes":"Потенциал"}],"Q013":[{"name_id":"S036","symbol":"k","name":["spring constant / stiffness","жёсткость пружины"],"domains":["elasticity","mechanics"],"role":"spring_constant","notes":"Жёсткость пружины"}],"Q014":[{"name_id":"S037","symbol":"μ","name":["friction coefficient","коэффициент трения"],"domains":["mechanics","dynamics"],"role":"friction_coefficient","notes":"Коэффициент трения"}],"Q015":[{"name_id":"S038","symbol":"n","name":["refractive index","показатель преломления"],"domains":["optics","geometrical_optics"],"role":"refractive_index","notes":"Показатель преломления"}],"Q016":[{"name_id":"S039","symbol":"c","name":["specific heat capacity","удельная теплоёмкость"],"domains":["thermodynamics"],"role":"specific_heat","notes":"Удельная теплоёмкость"}],"Q017":[{"name_id":"S040","symbol":"λ","name":["specific latent heat of fusion","удельная теплота плавления"],"domains":["thermodynamics"],"role":"latent_heat_fusion","notes":"Удельная теплота плавления"}],"Q018":[{"name_id":"S041","symbol":"L","name":["specific latent heat of vaporization","удельная теплота парообразования"],"domains":["thermodynamics"],"role":"latent_heat_vaporization","notes":"Удельная теплота парообразования"}],"Q019":[{"name_id":"S042","symbol":"ε","name":["permittivity","диэлектрическая проницаемость"],"domains":["electrostatics","electromagnetism"],"role":"permittivity","notes":"Диэлектрическая проницаемость"},{"name_id":"S043","symbol":"ε_r","name":["relative permittivity","относительная диэлектрическая проницаемость"],"domains":["electrostatics"],"role":"relative_permittivity","notes":"Относительная"}],"Q020":[{"name_id":"S044","symbol":"μ","name":["permeability","магнитная проницаемость"],"domains":["magnetostatics","electromagnetism"],"role":"permeability","notes":"Магнитная проницаемость"},{"name_id":"S045","symbol":"μ_r","name":["relative permeability","относительная магнитная проницаемость"],"domains":["magnetostatics"],"role":"relative_permeability","notes":"Относительная"}],"Q021":[{"name_id":"S046","symbol":"μ","name":["molar mass","молярная масса"],"domains":["thermodynamics","statistical_physics"],"role":"molar_mass","notes":"Молярная масса"},{"name_id":"S047","symbol":"M","name":["molar mass (M)","молярная масса (M)"],"domains":["thermodynamics"],"role":"molar_mass_alt","notes":"Часто M"}],"Q022":[{"name_id":"S048","symbol":"N","name":["number of particles","число частиц"],"domains":["statistical_physics","general"],"role":"particle_number","notes":"Число частиц / молекул"}],"Q023":[{"name_id":"S049","symbol":"n","name":["number density","концентрация частиц"],"domains":["statistical_physics","continuum_mechanics"],"role":"number_density","notes":"Концентрация частиц"}],"Q024":[{"name_id":"S050","symbol":"ν","name":["amount of substance","количество вещества"],"domains":["thermodynamics","general"],"role":"amount_of_substance","notes":"Количество вещества (моль)"},{"name_id":"S051","symbol":"n","name":["amount of substance (n)","количество вещества (n)"],"domains":["thermodynamics"],"role":"amount_of_substance_alt","notes":"Иногда n"}],"Q025":[{"name_id":"S052","symbol":"ρ","name":["density","плотность"],"domains":["continuum_mechanics","general"],"role":"density","notes":"Плотность"}],"Q026":[{"name_id":"S053","symbol":"M","name":["torque","момент силы"],"domains":["statics","mechanics"],"role":"torque","notes":"Момент силы"},{"name_id":"S054","symbol":"τ","name":["torque (τ)","момент силы (τ)"],"domains":["statics","mechanics"],"role":"torque_tau","notes":"Часто τ"}],"Q027":[{"name_id":"S055","symbol":"p","name":["pressure","давление"],"domains":["continuum_mechanics","fluid_mechanics","thermodynamics"],"role":"pressure","notes":"Давление"}],"Q028":[{"name_id":"S057","symbol":"V","name":["volume","объём"],"domains":["general","continuum_mechanics","thermodynamics"],"role":"volume","notes":"Объём"}],"Q029":[{"name_id":"S058","symbol":"T","name":["thermodynamic temperature","термодинамическая температура"],"domains":["thermodynamics"],"role":"temperature","notes":"Абсолютная температура"}],"Q030":[{"name_id":"S059","symbol":"q","name":["electric charge","электрический заряд"],"domains":["electrostatics","electromagnetism"],"role":"electric_charge","notes":"Заряд"}],"Q031":[{"name_id":"S061","symbol":"I","name":["electric current","сила тока"],"domains":["electrodynamics","circuit_theory"],"role":"electric_current","notes":"Сила тока"}],"Q032":[{"name_id":"S062","symbol":"B","name":["magnetic induction","магнитная индукция"],"domains":["magnetostatics","electromagnetism"],"role":"magnetic_induction","notes":"Магнитная индукция"}],"Q033":[{"name_id":"S063","symbol":"Φ","name":["magnetic flux","магнитный поток"],"domains":["magnetostatics","electromagnetism"],"role":"magnetic_flux","notes":"Магнитный поток"}],"Q034":[{"name_id":"S064","symbol":"C","name":["capacitance","электрическая ёмкость"],"domains":["electrostatics","circuit_theory"],"role":"capacitance","notes":"Электрическая ёмкость"}],"Q035":[{"name_id":"S065","symbol":"L","name":["inductance","индуктивность"],"domains":["magnetostatics","circuit_theory"],"role":"inductance","notes":"Индуктивность"}],"Q036":[{"name_id":"S075","symbol":"D","name":["optical power","оптическая сила"],"domains":["optics","geometrical_optics"],"role":"optical_power","notes":"Оптическая сила линзы"}],"Q037":[{"name_id":"S076","symbol":"ν","name":["frequency","частота"],"domains":["oscillations_and_waves","general"],"role":"frequency","notes":"Частота"},{"name_id":"S077","symbol":"f","name":["frequency (f)","частота (f)"],"domains":["oscillations_and_waves"],"role":"frequency_f","notes":"Часто используют f"}],"Q038":[{"name_id":"S078","symbol":"R","name":["resistance","электрическое сопротивление"],"domains":["electrodynamics","circuit_theory"],"role":"resistance","notes":"Электрическое сопротивление"}],"Q039":[{"name_id":"S079","symbol":"G","name":["conductance","электрическая проводимость"],"domains":["electrodynamics","circuit_theory"],"role":"conductance","notes":"Электрическая проводимость"}],"Q040":[{"name_id":"S080","symbol":"ρ","name":["resistivity","удельное сопротивление"],"domains":["electrodynamics"],"role":"resistivity","notes":"Удельное электрическое сопротивление (не путать с плотностью)"}],"Q041":[{"name_id":"S081","symbol":"σ","name":["conductivity","удельная электропроводность"],"domains":["electrodynamics"],"role":"conductivity","notes":"Удельная электропроводность"}],"C001":[{"name_id":"S066","symbol":"c","name":["speed of light in vacuum","скорость света в вакууме"],"domains":["special_relativity","electromagnetism","general"],"role":"speed_of_light","notes":"Скорость света"}],"C002":[{"name_id":"S067","symbol":"h","name":["Planck constant","постоянная Планка"],"domains":["quantum_mechanics"],"role":"planck_constant","notes":"Постоянная Планка"},{"name_id":"S068","symbol":"ℏ","name":["reduced Planck constant","редуцированная постоянная Планка"],"domains":["quantum_mechanics"],"role":"reduced_planck","notes":"h-bar","coefficient_value":{"expression":["/",["ref","constant","C002"],["*",["integer","2"],["symbol","pi"]]],"unit_system":"SI","exact":true,"source":{"edition":"SI 2019; ℏ = h/(2π)","url":"https://physics.nist.gov/cgi-bin/cuu/Value?hbar"}}}],"C003":[{"name_id":"S069","symbol":"G","name":["gravitational constant","гравитационная постоянная"],"domains":["general_relativity","mechanics"],"role":"gravitational_constant","notes":"Гравитационная постоянная"}],"C004":[{"name_id":"S070","symbol":"R","name":["molar gas constant","универсальная газовая постоянная"],"domains":["thermodynamics","statistical_physics"],"role":"gas_constant","notes":"Универсальная газовая постоянная"}],"C005":[{"name_id":"S071","symbol":"k","name":["Boltzmann constant","постоянная Больцмана"],"domains":["statistical_physics","thermodynamics"],"role":"boltzmann_constant","notes":"Постоянная Больцмана"},{"name_id":"S072","symbol":"k_B","name":["Boltzmann constant (k_B)","постоянная Больцмана (k_B)"],"domains":["statistical_physics"],"role":"boltzmann_constant_alt","notes":"Часто k_B"}],"C006":[{"name_id":"S073","symbol":"ε₀","name":["electric constant","электрическая постоянная"],"domains":["electrostatics","electromagnetism"],"role":"electric_constant","notes":"Электрическая постоянная"}],"C007":[{"name_id":"S074","symbol":"μ₀","name":["magnetic constant","магнитная постоянная"],"domains":["magnetostatics","electromagnetism"],"role":"magnetic_constant","notes":"Магнитная постоянная"}],"M001":[{"name_id":"S082","symbol":"π","name":["pi","пи"],"domains":["mathematics"],"role":"pi","notes":"Пи"},{"name_id":"S083","symbol":"pi","name":["pi (text)","пи (текст)"],"domains":["mathematics"],"role":"pi_text","notes":"Текстовое написание"}],"M002":[{"name_id":"S084","symbol":"e","name":["Euler's number","число Эйлера"],"domains":["mathematics"],"role":"eulers_number","notes":"Число Эйлера"}],"M003":[{"name_id":"S086","symbol":"φ","name":["golden ratio","золотое сечение"],"domains":["mathematics"],"role":"golden_ratio","notes":"Золотое сечение"},{"name_id":"S087","symbol":"ϕ","name":["golden ratio (ϕ)","золотое сечение (ϕ)"],"domains":["mathematics"],"role":"golden_ratio_alt","notes":"Вариант написания"}],"M004":[{"name_id":"S089","symbol":"γ","name":["Euler-Mascheroni constant","постоянная Эйлера-Маскерони"],"domains":["mathematics"],"role":"euler_mascheroni","notes":"Постоянная Эйлера-Маскерони"}],"M009":[{"name_id":"S097","symbol":"2π","name":["2π","два пи"],"domains":["mathematics"],"role":"two_pi","notes":"Два пи"},{"name_id":"S098","symbol":"τ","name":["tau (=2π)","тау (=2π)"],"domains":["mathematics"],"role":"tau","notes":"Тау = 2π"}],"M010":[{"name_id":"S099","symbol":"i","name":["imaginary unit","мнимая единица"],"domains":["mathematics"],"role":"imaginary_unit","notes":"Мнимая единица"},{"name_id":"S100","symbol":"j","name":["imaginary unit (j)","мнимая единица (j)"],"domains":["mathematics","circuit_theory"],"role":"imaginary_unit_j","notes":"Часто j вместо i"}],"Q042":[{"name_id":"S042","symbol":"S","name":["area","площадь"],"domains":["mechanics","electromagnetism","optics","geometry"],"role":"area","notes":"Площадь контура/поверхности; в магнитном потоке Φ = B S cos α."}],"Q043":[{"name_id":"S043","symbol":"α","name":["angle","угол"],"domains":["mechanics","electromagnetism","optics","wave_physics"],"role":"angle","notes":"Угол между физическими направлениями или угол падения/дифракции."},{"name_id":"S044","symbol":"β","name":["refracted angle","угол преломления"],"domains":["optics"],"role":"refracted_angle","notes":"Угол преломлённого луча."},{"name_id":"S045","symbol":"φ","name":["phase","фаза"],"domains":["oscillations","wave_physics","optics"],"role":"phase","notes":"Фазовый угол гармонического колебания."}],"C008":[{"name_id":"S047","symbol":"e","name":["elementary charge","элементарный заряд"],"domains":["electromagnetism","quantum_physics","photoelectric_effect"],"role":"elementary_charge","notes":"Модуль заряда электрона; в фотоэффекте e участвует в связи энергии и запирающего напряжения, а в силе Лоренца заряд частицы задаётся q."}],"Q044":[{"name_id":"S048","symbol":"k","name":["order","порядок"],"domains":["optics","wave_physics"],"role":"order","notes":"Порядок интерференционного максимума / дифракции; обычно целое k."}]}},"physi_quant":{"meta":{"version":"0.14","description":"Хаб физических величин + математических констант. Имена и символы — в usages.json. Величина несёт dimension, math_kind, invariance. math_kind и invariance — [en, ru] (language_order). math_kind[0] ∈ {scalar, vector, pseudovector, complex} для математической валидации AST. category удалён (v0.12).","created":"2026-08-13","language_order":["en","ru"],"grouping":"type → status","notes":"v0.12: category удалён; math_kind и invariance стали двуязычными массивами [en, ru]. Физическая валидация — через dimension; математическая совместимость операций — через math_kind[0] + math_ops.json. | v0.13: integrated Q042–Q044, C008 from physi_quant_additions.json | v0.14: coefficient_value — структурное числовое выражение в СИ, точность, источник и стандартная неопределённость; точное R без усечения."},"quantities":{"физическая величина":{"наблюдаемая величина":[{"id":"Q001","dimension":"[M L^2 T^{-2}]","invariance":["depends on the reference frame (except mc²)","зависит от системы отсчёта (кроме mc²)"],"notes":"Формы: кинетическая, потенциальная, внутренняя, покоя и др.","math_kind":["scalar","скаляр"]},{"id":"Q009","dimension":"[M L^2 T^{-2}]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"Работа силы и работа тока","math_kind":["scalar","скаляр"]},{"id":"Q010","dimension":"[M L^2 T^{-2}]","invariance":["depends on the process","зависит от процесса"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q003","dimension":"[M]","invariance":["invariant (rest mass)","инвариантна (масса покоя)"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q004","dimension":"[M L T^{-2}]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"","math_kind":["vector","вектор"]},{"id":"Q002","dimension":"[M L T^{-1}]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"","math_kind":["vector","вектор"]},{"id":"Q005","dimension":"[L T^{-1}]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"Скорость; начальная — через роль initial_velocity (символ v₀ по индексу)","math_kind":["vector","вектор"]},{"id":"Q006","dimension":"[L T^{-2}]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"","math_kind":["vector","вектор"]},{"id":"Q007","dimension":"[T]","invariance":["depends on the reference frame (SR)","зависит от системы отсчёта (СТО)"],"notes":"Период T — частный случай","math_kind":["scalar","скаляр"]},{"id":"Q008","dimension":"[L]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"Длина, расстояние, координата, радиус, высота, амплитуда, λ, фокус и т.д.","math_kind":["scalar","скаляр"]},{"id":"Q011","dimension":"[M L^2 T^{-3}]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"Механическая и электрическая","math_kind":["scalar","скаляр"]},{"id":"Q012","dimension":"[M L^2 T^{-3} I^{-1}]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"Потенциал и ЭДС","math_kind":["scalar","скаляр"]},{"id":"Q013","dimension":"[M T^{-2}]","invariance":["property of the system","свойство системы"],"notes":"Жёсткость пружины (закон Гука)","math_kind":["scalar","скаляр"]},{"id":"Q014","dimension":"[1]","invariance":["property of a pair of surfaces","свойство пары поверхностей"],"notes":"Коэффициент трения","math_kind":["scalar","скаляр"]},{"id":"Q015","dimension":"[1]","invariance":["property of the medium","свойство среды"],"notes":"Оптика","math_kind":["scalar","скаляр"]},{"id":"Q016","dimension":"[L^2 T^{-2} Θ^{-1}]","invariance":["property of the substance","свойство вещества"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q017","dimension":"[L^2 T^{-2}]","invariance":["property of the substance","свойство вещества"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q018","dimension":"[L^2 T^{-2}]","invariance":["property of the substance","свойство вещества"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q019","dimension":"[M^{-1} L^{-3} T^4 I^2]","invariance":["property of the medium","свойство среды"],"notes":"Относительная ε_r часто безразмерна","math_kind":["scalar","скаляр"]},{"id":"Q020","dimension":"[M L T^{-2} I^{-2}]","invariance":["property of the medium","свойство среды"],"notes":"Относительная μ_r часто безразмерна","math_kind":["scalar","скаляр"]},{"id":"Q021","dimension":"[M N^{-1}]","invariance":["property of the substance","свойство вещества"],"notes":"Также обозначается M","math_kind":["scalar","скаляр"]},{"id":"Q022","dimension":"[1]","invariance":["invariant","инвариантна"],"notes":"Число молекул / частиц","math_kind":["scalar","скаляр"]},{"id":"Q023","dimension":"[L^{-3}]","invariance":["depends on the system","зависит от системы"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q024","dimension":"[N]","invariance":["invariant","инвариантна"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q025","dimension":"[M L^{-3}]","invariance":["property of the substance / state","свойство вещества / состояния"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q026","dimension":"[M L^2 T^{-2}]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"Момент силы","math_kind":["pseudovector","псевдовектор"]},{"id":"Q027","dimension":"[M L^{-1} T^{-2}]","invariance":["depends on the system","зависит от системы"],"notes":"Давление газа / жидкости","math_kind":["scalar","скаляр"]},{"id":"Q028","dimension":"[L^3]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q029","dimension":"[Θ]","invariance":["invariant","инвариантна"],"notes":"Абсолютная температура","math_kind":["scalar","скаляр"]},{"id":"Q030","dimension":"[T I]","invariance":["invariant","инвариантна"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q031","dimension":"[I]","invariance":["depends on the system","зависит от системы"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q032","dimension":"[M T^{-2} I^{-1}]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"","math_kind":["vector","вектор"]},{"id":"Q033","dimension":"[M L^2 T^{-2} I^{-1}]","invariance":["depends on the system","зависит от системы"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q034","dimension":"[M^{-1} L^{-2} T^4 I^2]","invariance":["property of the system","свойство системы"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q035","dimension":"[M L^2 T^{-2} I^{-2}]","invariance":["property of the system","свойство системы"],"notes":"","math_kind":["scalar","скаляр"]},{"id":"Q036","dimension":"[L^{-1}]","invariance":["property of the lens / system","свойство линзы / системы"],"notes":"Оптическая сила линзы. Обратна фокусному расстоянию: D = 1/F","math_kind":["scalar","скаляр"]},{"id":"Q037","dimension":"[T^{-1}]","invariance":["depends on the reference frame","зависит от системы отсчёта"],"notes":"Частота. Обратна периоду: ν = 1/T","math_kind":["scalar","скаляр"]},{"id":"Q038","dimension":"[M L^2 T^{-3} I^{-2}]","invariance":["property of the conductor / circuit","свойство проводника / цепи"],"notes":"Сопротивление. Обратно проводимости: R = 1/G","math_kind":["scalar","скаляр"]},{"id":"Q039","dimension":"[M^{-1} L^{-2} T^3 I^2]","invariance":["property of the conductor / circuit","свойство проводника / цепи"],"notes":"Проводимость. Обратна сопротивлению: G = 1/R","math_kind":["scalar","скаляр"]},{"id":"Q040","dimension":"[M L^3 T^{-3} I^{-2}]","invariance":["property of the substance","свойство вещества"],"notes":"Удельное электрическое сопротивление. Обратно удельной электропроводности","math_kind":["scalar","скаляр"]},{"id":"Q041","dimension":"[M^{-1} L^{-3} T^3 I^2]","invariance":["property of the substance","свойство вещества"],"notes":"Удельная электропроводность. Обратна удельному сопротивлению: σ = 1/ρ","math_kind":["scalar","скаляр"]},{"id":"Q042","dimension":"[L^2]","invariance":["depends on the geometry / reference frame","зависит от геометрии / системы отсчёта"],"notes":"Площадь поверхности или сечения; используется в магнитном потоке и других геометрических связях.","math_kind":["scalar","скаляр"]},{"id":"Q043","dimension":"[1]","invariance":["depends on the chosen angular reference","зависит от выбранного углового отсчёта"],"notes":"Плоский угол и фаза; α, β — углы падения/преломления, φ — фаза.","math_kind":["scalar","скаляр"]},{"id":"Q044","dimension":"[1]","invariance":["discrete index chosen by the interference/diffraction condition","дискретный индекс, задаваемый условием интерференции/дифракции"],"notes":"Порядок интерференционного максимума или дифракции; обычно целое k.","math_kind":["scalar","скаляр"]}],"фундаментальная константа":[{"id":"C001","dimension":"[L T^{-1}]","si_unit":["metre per second","метр в секунду"],"invariance":["invariant (in vacuum)","инвариантна (в вакууме)"],"notes":"Скорость света в вакууме","value":299792458,"value_unit":"m/s","exact":true,"notes_value":"Точное значение (определение метра)","math_kind":["scalar","скаляр"],"coefficient_value":{"expression":["*",["decimal","2.99792458"],["^",["integer","10"],["integer","8"]]],"unit_system":"SI","exact":true,"standard_uncertainty":{"mantissa":"0","exponent":"8","unit_system":"SI"},"source":{"edition":"SI 2019","url":"https://www.bipm.org/en/measurement-units/si-defining-constants"}}},{"id":"C002","dimension":"[M L^2 T^{-1}]","si_unit":["joule second","джоуль-секунда"],"invariance":["invariant","инвариантна"],"notes":"Квантовая физика, фотоэффект","value":6.62607015e-34,"value_unit":"J·s","exact":true,"notes_value":"Точное значение (SI с 2019)","math_kind":["scalar","скаляр"],"coefficient_value":{"expression":["*",["decimal","6.62607015"],["^",["integer","10"],["integer","-34"]]],"unit_system":"SI","exact":true,"standard_uncertainty":{"mantissa":"0","exponent":"-34","unit_system":"SI"},"source":{"edition":"SI 2019","url":"https://www.bipm.org/en/measurement-units/si-defining-constants"}}},{"id":"C003","dimension":"[M^{-1} L^3 T^{-2}]","si_unit":["cubic metre per kilogram second squared","м³/(кг·с²)"],"invariance":["invariant","инвариантна"],"notes":"Закон всемирного тяготения","value":6.6743e-11,"value_unit":"m³·kg⁻¹·s⁻²","exact":false,"uncertainty":1.5e-15,"notes_value":"CODATA 2018/2022","math_kind":["scalar","скаляр"],"coefficient_value":{"expression":["*",["decimal","6.67430"],["^",["integer","10"],["integer","-11"]]],"unit_system":"SI","exact":false,"standard_uncertainty":{"mantissa":"0.00015","exponent":"-11","unit_system":"SI"},"source":{"edition":"CODATA 2022","url":"https://physics.nist.gov/cuu/Constants/"}}},{"id":"C004","dimension":"[M L^2 T^{-2} Θ^{-1} N^{-1}]","si_unit":["joule per mole kelvin","джоуль/(моль·К)"],"invariance":["invariant","инвариантна"],"notes":"Уравнение Менделеева-Клапейрона","value":8.31446261815324,"value_unit":"J·mol⁻¹·K⁻¹","exact":true,"notes_value":"Точное R = N_A k_B = 8.31446261815324 Дж/(моль·К), SI с 2019","math_kind":["scalar","скаляр"],"coefficient_value":{"expression":["decimal","8.31446261815324"],"unit_system":"SI","exact":true,"standard_uncertainty":{"mantissa":"0","exponent":"0","unit_system":"SI"},"source":{"edition":"SI 2019; R = N_A k_B","url":"https://www.bipm.org/en/measurement-units/si-defining-constants"}}},{"id":"C005","dimension":"[M L^2 T^{-2} Θ^{-1}]","si_unit":["joule per kelvin","джоуль на кельвин"],"invariance":["invariant","инвариантна"],"notes":"Молекулярно-кинетическая теория","value":1.380649e-23,"value_unit":"J·K⁻¹","exact":true,"notes_value":"Точное значение (SI с 2019)","math_kind":["scalar","скаляр"],"coefficient_value":{"expression":["*",["decimal","1.380649"],["^",["integer","10"],["integer","-23"]]],"unit_system":"SI","exact":true,"standard_uncertainty":{"mantissa":"0","exponent":"-23","unit_system":"SI"},"source":{"edition":"SI 2019","url":"https://www.bipm.org/en/measurement-units/si-defining-constants"}}},{"id":"C006","dimension":"[M^{-1} L^{-3} T^4 I^2]","si_unit":["farad per metre","фарад на метр"],"invariance":["invariant","инвариантна"],"notes":"Электрическая постоянная вакуума","value":8.8541878128e-12,"value_unit":"F·m⁻¹","exact":false,"notes_value":"≈ 1/(μ₀·c²). Точность определяется μ₀ и c","math_kind":["scalar","скаляр"],"coefficient_value":{"expression":["*",["decimal","8.8541878128"],["^",["integer","10"],["integer","-12"]]],"unit_system":"SI","exact":false,"standard_uncertainty":{"mantissa":"0.0000000013","exponent":"-12","unit_system":"SI"},"source":{"edition":"CODATA 2018","url":"https://physics.nist.gov/cuu/Constants/"}}},{"id":"C007","dimension":"[M L T^{-2} I^{-2}]","si_unit":["henry per metre","генри на метр"],"invariance":["invariant","инвариантна"],"notes":"Магнитная постоянная вакуума","value":0.00000125663706212,"value_unit":"H·m⁻¹","exact":false,"notes_value":"μ₀ = 2·α·h/(e²·c) после переопределения SI 2019","math_kind":["scalar","скаляр"],"coefficient_value":{"expression":["*",["decimal","1.25663706212"],["^",["integer","10"],["integer","-6"]]],"unit_system":"SI","exact":false,"standard_uncertainty":{"mantissa":"0.00000000019","exponent":"-6","unit_system":"SI"},"source":{"edition":"CODATA 2018","url":"https://physics.nist.gov/cuu/Constants/"}}},{"id":"C008","dimension":"[T I]","si_unit":["coulomb","кулон"],"invariance":["invariant","инвариантна"],"notes":"Элементарный заряд; используется в квантовых и электромагнитных связях.","value":1.602176634e-19,"value_unit":"C","exact":true,"notes_value":"Точное значение (SI с 2019)","math_kind":["scalar","скаляр"],"coefficient_value":{"expression":["*",["decimal","1.602176634"],["^",["integer","10"],["integer","-19"]]],"unit_system":"SI","exact":true,"standard_uncertainty":{"mantissa":"0","exponent":"-19","unit_system":"SI"},"source":{"edition":"SI 2019","url":"https://www.bipm.org/en/measurement-units/si-defining-constants"}}}]},"математическая константа":{"фундаментальная":[{"id":"M001","dimension":"[1]","value":3.141592653589793,"exact":false,"notes_value":"Архимедова константа. Отношение длины окружности к диаметру","invariance":["invariant","инвариантна"],"notes":"Фундаментальная математическая константа","math_kind":["scalar","скаляр"]},{"id":"M002","dimension":"[1]","value":2.718281828459045,"exact":false,"notes_value":"Основание натурального логарифма","invariance":["invariant","инвариантна"],"notes":"Число e","math_kind":["scalar","скаляр"]},{"id":"M003","dimension":"[1]","value":1.618033988749895,"exact":true,"notes_value":"(1 + √5)/2 — точное значение","invariance":["invariant","инвариантна"],"notes":"Золотое сечение / золотая пропорция","math_kind":["scalar","скаляр"]},{"id":"M004","dimension":"[1]","value":0.5772156649015329,"exact":false,"notes_value":"Предел (H_n - ln n)","invariance":["invariant","инвариантна"],"notes":"Постоянная Эйлера — Маскерони","math_kind":["scalar","скаляр"]},{"id":"M009","dimension":"[1]","value":6.283185307179586,"exact":false,"notes_value":"2π (иногда обозначается τ)","invariance":["invariant","инвариантна"],"notes":"Полный оборот в радианах. Часто удобнее π в формулах","math_kind":["scalar","скаляр"]},{"id":"M010","dimension":"[1]","value":"0 + 1i","exact":true,"notes_value":"i² = -1","invariance":["invariant","инвариантна"],"notes":"Основание комплексных чисел","math_kind":["complex","комплексное"]}]}}},"constraints":{"meta":{"id":"math_data.constraints","version":"0.1.0","created":"2026-10-31","description":"Базовые школьные ограничения над действительными числами для проверки допустимости преобразований относительно исходного выражения.","status":"registry-data; interpreter required","language":"ru","number_model":"exact integers and reduced rationals; symbolic real expressions","companion":"math_data/transformations.json"},"notation":{"ast":"prefix arrays: [operator, argument1, ...]; metavariables begin with $; integer literals ['int','2']; rational literals ['rat','1','2']","predicates":"prefix arrays [predicate, expression, ...]; repeated metavariable requires structural equality","numbers":"Integer values are strings, not JavaScript floating-point values.","logic":"conditions are conjunctions unless explicitly wrapped in ['or',...]; unknown never means true."},"sets":{"R":{"description":"Действительные числа","includes":["Q","Z","N0"]},"Q":{"description":"Рациональные числа"},"Z":{"description":"Целые числа"},"N0":{"description":"Неотрицательные целые числа"},"N":{"description":"Положительные целые числа"}},"predicates":{"defined":{"arity":1,"meaning":"Выражение определено на рассматриваемой области"},"real":{"arity":1,"meaning":"Принадлежит R"},"rational":{"arity":1,"meaning":"Принадлежит Q"},"integer":{"arity":1,"meaning":"Принадлежит Z"},"nonnegative_integer":{"arity":1,"meaning":"Принадлежит N0"},"positive_integer":{"arity":1,"meaning":"Принадлежит N"},"nonzero":{"arity":1,"meaning":"Не равно 0"},"positive":{"arity":1,"meaning":"Строго больше 0"},"nonnegative":{"arity":1,"meaning":"Больше либо равно 0"},"negative":{"arity":1,"meaning":"Строго меньше 0"},"le":{"arity":2,"meaning":"Первый аргумент ≤ второго"},"ge":{"arity":2,"meaning":"Первый аргумент ≥ второго"},"lt":{"arity":2,"meaning":"Первый аргумент \u003c второго"},"gt":{"arity":2,"meaning":"Первый аргумент > второго"},"eq":{"arity":2,"meaning":"Первый аргумент равен второму"},"neq":{"arity":2,"meaning":"Первый аргумент не равен второму"},"even":{"arity":1,"meaning":"Чётное целое"},"odd":{"arity":1,"meaning":"Нечётное целое"},"reduced_rational_exponent":{"arity":1,"meaning":"Показатель имеет приведённую рациональную форму p/q, q>0"},"even_denominator":{"arity":1,"meaning":"У приведённой рациональной дроби q чётное"},"odd_denominator":{"arity":1,"meaning":"У приведённой рациональной дроби q нечётное"},"and":{"variadic":true,"meaning":"Все условия"},"or":{"variadic":true,"meaning":"Хотя бы одно условие"},"not":{"arity":1,"meaning":"Отрицание условия"}},"domain_rules":[{"id":"division","match":["div","$a","$b"],"requires":[["nonzero","$b"]]},{"id":"integer_power_zero","match":["pow","$a",["int","0"]],"requires":[["nonzero","$a"]]},{"id":"integer_power_negative","match":["pow","$a","$e"],"when":[["integer","$e"],["negative","$e"]],"requires":[["nonzero","$a"]]},{"id":"rational_power_even_positive","match":["pow","$a","$e"],"when":[["reduced_rational_exponent","$e"],["even_denominator","$e"],["positive","$e"]],"requires":[["nonnegative","$a"]]},{"id":"rational_power_even_negative","match":["pow","$a","$e"],"when":[["reduced_rational_exponent","$e"],["even_denominator","$e"],["negative","$e"]],"requires":[["positive","$a"]]},{"id":"rational_power_odd_negative","match":["pow","$a","$e"],"when":[["reduced_rational_exponent","$e"],["odd_denominator","$e"],["negative","$e"]],"requires":[["nonzero","$a"]]},{"id":"sqrt","match":["sqrt","$a"],"requires":[["nonnegative","$a"]]},{"id":"nth_root_degree","match":["root","$a","$n"],"requires":[["positive_integer","$n"]]},{"id":"nth_root_even_degree","match":["root","$a","$n"],"when":[["even","$n"]],"requires":[["nonnegative","$a"]]},{"id":"natural_log","match":["ln","$a"],"requires":[["positive","$a"]]},{"id":"logarithm","match":["log","$b","$a"],"requires":[["positive","$b"],["neq","$b",["int","1"]],["positive","$a"]]},{"id":"tangent","match":["tan","$a"],"requires":[["nonzero",["cos","$a"]]]},{"id":"cotangent","match":["cot","$a"],"requires":[["nonzero",["sin","$a"]]]},{"id":"arcsine","match":["asin","$a"],"requires":[["ge","$a",["int","-1"]],["le","$a",["int","1"]]]},{"id":"arccosine","match":["acos","$a"],"requires":[["ge","$a",["int","-1"]],["le","$a",["int","1"]]]},{"id":"factorial","match":["factorial","$n"],"requires":[["nonnegative_integer","$n"]]}],"policy":{"start":"Each independent caret starts with its own original expression or relation and original domain.","comparison_domain":"The original domain plus explicitly committed assumptions is the reference for every later history entry.","inherited_conditions":"Restrictions of the original expression survive cancellation and every normalization step.","candidate_definedness":"A candidate must be defined everywhere in the current committed comparison domain; extra requirements cannot be silently accepted.","extra_assumptions":"An additional assumption can be adopted only as an explicit conditional step; record it and do not silently mutate the original domain.","value_of_unknown":"unknown; never assume that missing domain rules prove unrestricted real-domain behavior.","outcomes":["proved","conditional","rejected","unknown"],"equivalence_types":["expression_identity_on_domain","solution_set_equivalence","conditional_equivalence"],"physical_dimension":"Not a replacement for equality; dimension matching is a separate compatibility property.","different_problems":"Start a new independent caret instead of implicitly introducing a system of equations."},"examples":[{"expression":["div","$x","$x"],"condition":["nonzero","$x"],"note":"Cancellation preserves x≠0 in original domain."},{"expression":["pow","$x",["int","-1"]],"condition":["nonzero","$x"]},{"expression":["sqrt",["pow","$x",["int","2"]]],"condition":["real","$x"]},{"expression":["ln","$x"],"condition":["positive","$x"]},{"expression":["pow","$x",["int","0"]],"condition":["nonzero","$x"]}]},"AST":{"schema_version":"4.1","id":"AST","description":"Однооператорные схемы + aliases. Без списка structures: дерево строится buildSchemeAst(scheme, arity).","schemes":{"ratio":{"name":["ratio","отношение"],"description":"O1 = O2 / O3","fixed_arity":2,"operand_count":3},"product":{"name":["product","произведение"],"description":"O1 = O2 · … · O_{n+1}","min_arity":2,"operand_count_from_arity":"arity+1"},"sum":{"name":["sum","сумма"],"description":"O1 = O2 + … + O_{n+1}","min_arity":2,"operand_count_from_arity":"arity+1"},"reciprocal_sum":{"name":["reciprocal_sum","сумма обратных"],"description":"1/O1 = 1/O2 + … + 1/O_{n+1}","min_arity":2,"operand_count_from_arity":"arity+1"},"unary_delta":{"name":["delta","приращение Δ"],"description":"O1 = Δ(O2)","fixed_arity":1,"operand_count":2,"unary":true,"op":"delta"},"unary_neg":{"name":["negation","отрицание"],"description":"O1 = −(O2)","fixed_arity":1,"operand_count":2,"unary":true,"op":"neg"},"unary_sin":{"name":["sine","синус"],"description":"O1 = sin(O2)","fixed_arity":1,"operand_count":2,"unary":true,"op":"sin"},"unary_cos":{"name":["cosine","косинус"],"description":"O1 = cos(O2)","fixed_arity":1,"operand_count":2,"unary":true,"op":"cos"},"unary_sqrt":{"name":["square root","квадратный корень"],"description":"O1 = √(O2)","fixed_arity":1,"operand_count":2,"unary":true,"op":"sqrt"},"unary_inv":{"name":["reciprocal","обратная величина"],"description":"O1 = 1/(O2)","fixed_arity":1,"operand_count":2,"unary":true,"op":"inv"},"square":{"name":["square","квадрат"],"description":"O1 = O2²","fixed_arity":1,"operand_count":2,"op":"pow","exponent":2},"power":{"name":["power","степень"],"description":"O1 = O2 ^ O3  (показатель — num или величина)","fixed_arity":2,"operand_count":3,"op":"pow"}},"aliases":{"A1":{"scheme":"ratio"},"A2":{"scheme":"product","arity":2},"A3":{"scheme":"product","arity":3},"A5":{"scheme":"sum","arity":2},"A18":{"scheme":"reciprocal_sum","arity":2},"AU_delta":{"scheme":"unary_delta","arity":1},"AU_neg":{"scheme":"unary_neg","arity":1},"AU_sin":{"scheme":"unary_sin","arity":1},"AU_cos":{"scheme":"unary_cos","arity":1},"AU_sqrt":{"scheme":"unary_sqrt","arity":1},"AU_inv":{"scheme":"unary_inv","arity":1},"AU_sq":{"scheme":"square","arity":1},"A_pow":{"scheme":"power","arity":2}}},"quantity_constraints":{"meta":{"version":"0.1","description":"Исходные ОДЗ компонентов fis_data: знаковые и дискретные ограничения. Не запрещают ввод и не доказывают равенство физических формул.","created":"2026-10-30","sources":["physi_quant.json","usages.json"],"grouping":"ranges → quantity_id; roles override ranges","semantics":{"unrestricted":"x∈R, знак не ограничен","nonnegative":"x≥0, ноль допустим","positive":"x>0, ноль исключён","positive_zero_limit":"x>0, ноль исключён, разрешено исследовать x→0+ как предел","integer_nonnegative":"x∈Z, x≥0","integer":"x∈Z","not_orderable":"скалярные сравнения x≥0/x>0 неприменимы"},"notes":"Базовые ограничения ориентированы на стандартные устойчивые/пассивные модели. Отсутствие записи означает отсутствие предпосылки. Граница x→0+ не гарантирует существования предела выражения."},"ranges":{"unrestricted":["Q001","Q007","Q008","Q009","Q010","Q011","Q012","Q019","Q020","Q027","Q030","Q031","Q033","Q036","Q043"],"nonnegative":["Q003","Q013","Q014","Q016","Q017","Q018","Q023","Q024","Q025","Q028","Q034","Q035","Q037","Q038","Q039","Q040","Q041","Q042"],"positive":["Q021","C001","C002","C003","C004","C005","C006","C007","C008","M001","M002","M003","M004","M009"],"positive_zero_limit":["Q015","Q029"],"integer_nonnegative":["Q022"],"integer":["Q044"],"not_orderable":["Q002","Q004","Q005","Q006","Q026","Q032","M010"]},"roles":{"Q007":{"period":"positive_zero_limit"},"Q008":{"length":"nonnegative","path_length":"nonnegative","radius":"nonnegative","distance":"nonnegative","amplitude":"nonnegative","wavelength":"positive_zero_limit"}},"caveats":{"Q007":"Время отсчёта может быть отрицательным; период строго положителен.","Q008":"Координата, высота, фокусное расстояние и разность хода могут иметь знак; длина, путь, радиус, расстояние, амплитуда — неотрицательны. Длина волны >0, ноль — граница.","Q013":"Жёсткость неотрицательна в обычной устойчивой модели.","Q015":"Для обычной оптики n>0, 0 — предельное значение. Нулевой и отрицательный эффективный показатель возможны в специальных средах; нужен иной профиль.","Q016":"Обычная стабильная термодинамика; отрицательная теплоёмкость специальных систем требует другого профиля.","Q019":"Диэлектрическая проницаемость в общем случае не обязана быть положительной.","Q020":"Магнитная проницаемость в общем случае не обязана быть положительной.","Q027":"Давление может быть избыточным/относительным и отрицательным; для абсолютного давления понадобится отдельная роль.","Q029":"T>0 для обычного термодинамического процесса; абсолютный ноль отмечен как предельное состояние.","Q034":"Ёмкость, индуктивность и параметры проводимости неотрицательны для обычных пассивных элементов; активные/дифференциальные модели могут отличаться.","Q037":"Обычная физическая частота неотрицательна; знаковые спектральные частоты требуют другого профиля."}},"physi_coefficients":{"schema_version":"1.1.0","id":"physi_coefficients","description":"Компактный обратный индекс безразмерных коэффициентных выражений формул fis_data. Включает полный множитель, например (2*k+1)/2, а не только числовую часть. Не является новым реестром физических законов.","source":{"formulas":"physi_formulas.json","formulas_sha":"7a1ed63df375a7b39358e25df41a0d75f54d50d9","ast":"AST.json","quantities":"physi_quant.json","usages":"usages.json"},"semantics":{"key":"Нормализованное безразмерное коэффициентное выражение. Символы k, sin(alpha), cos(alpha), omega*t и т. п. не считаются числовыми константами.","relation":"Для каждого индекса i: numerator[i] = coefficient * denominator[i], при сохранении роли, условий и области определения исходной формулы. Для kind=equation равенство определено законом.","numerators":"P###( #defined | #expr | #lhs ) — определяемая величина, выражение или левая часть исходной формулы.","denominators":"P###(#expr | #rhs) или Q###.role — размерностная основа; 1 для полностью безразмерного выражения; составные основы указываются как ссылки-композиции.","pairing":"numerators[i] и denominators[i] относятся к одной формуле; порядок массивов параллельный.","normalization":"Размерностные множители не включаются в ключ; безразмерные параметры и функции включаются целиком. Суммы размерных слагаемых не раскладываются на отдельные коэффициенты.","mathematical_constants":"M009 (2π) нормализуется как 2*pi без десятичного приближения.","equation_notice":"Для явно записанных EQ сохраняется отношение lhs/rhs=1 как утверждение закона, а не как автоматическое сокращение независимых физических сущностей.","not_covered":"Доказательство физической эквивалентности разных законов, ОДЗ и зависимости коэффициентов от контекста выполняет Matchin, а не этот индекс.","expressions":"Структурное выражение каждого ключа. Раскрывается тем же интерпретатором, что приставки и coefficient_value констант. parameter требует связывания; symbol pi сохраняется точно. Строка ключа не разбирается при выполнении."},"entries_count":72,"coefficients":{"1":{"numerators":["P110#defined","P111#defined","P210#expr","P211#expr","P212#expr","P213#expr","P214#expr","P215#expr","P001#defined","P003#defined","P004#defined","P005#defined","P035#defined","P036#defined","P011#defined","P014#defined","P009#defined","P025#defined","P027#defined","P019#defined","P020#defined","P013#defined","P018#defined","P030#defined","P029#defined","P220#expr","P221#expr","P222#expr","P006#defined","P230#expr","P240#expr","P002#defined","P241#expr","P242#expr","P250#expr","P251#expr","P252#expr","P253#expr","P270#expr","P271#expr","P273#expr","P274#expr","P280#expr","P010#lhs","P290#expr","P291#expr","P012#lhs","P022#lhs","P031#lhs","P032#lhs"],"denominators":["P110#expr","P111#expr","P210#expr","P211#expr","P212#expr","P213#expr","P214#expr","P215#expr","P001#expr","P003#expr","P004#expr","P005#expr","P035#expr","P036#expr","P011#expr","P014#expr","P009#expr","P025#expr","P027#expr","P019#expr","P020#expr","P013#expr","P018#expr","P030#expr","P029#expr","P220#expr","P221#expr","P222#expr","P006#expr","P230#expr","P240#expr","P002#expr","P241#expr","P242#expr","P250#expr","P251#expr","P252#expr","P253#expr","P270#expr","P271#expr","P273#expr","P274#expr","P280#expr","P010#rhs","P290#expr","P291#expr","P012#rhs","P022#rhs","P031#rhs","P032#rhs"],"expression":["integer","1"]},"2":{"numerators":["P231#expr"],"denominators":["P230#expr"],"expression":["integer","2"]},"-1":{"numerators":["P028#defined"],"denominators":["P242#expr"],"expression":["neg",["integer","1"]]},"(2*k+1)/2":{"numerators":["P034#defined"],"denominators":["Q008.wavelength"],"expression":["/",["+",["*",["integer","2"],["parameter","k"]],["integer","1"]],["integer","2"]]},"1/2":{"numerators":["P112#defined","P007#defined","P008#defined"],"denominators":["P211#expr","P213#expr","P215#expr"],"expression":["/",["integer","1"],["integer","2"]]},"2*k":{"numerators":["P200#expr"],"denominators":["1"],"expression":["*",["integer","2"],["parameter","k"]]},"2*k+1":{"numerators":["P201#expr","P202#expr"],"denominators":["1","Q008.wavelength"],"expression":["+",["*",["integer","2"],["parameter","k"]],["integer","1"]]},"2*pi":{"numerators":["P015#defined","P016#defined"],"denominators":["P251#expr","P253#expr"],"expression":["*",["integer","2"],["symbol","pi"]]},"2/3":{"numerators":["P021#defined"],"denominators":["P230#expr"],"expression":["/",["integer","2"],["integer","3"]]},"cos(alpha)":{"numerators":["P281#expr","P026#defined"],"denominators":["1","P280#expr"],"expression":["call","cos",["parameter","alpha"]]},"k":{"numerators":["P033#defined"],"denominators":["Q008.wavelength"],"expression":["parameter","k"]},"omega*t":{"numerators":["P260#expr"],"denominators":["1"],"expression":["*",["parameter","omega"],["parameter","t"]]},"omega*t+phi0":{"numerators":["P261#expr"],"denominators":["1"],"expression":["+",["*",["parameter","omega"],["parameter","t"]],["parameter","phi0"]]},"sin(alpha)":{"numerators":["P272#expr","P023#defined","P024#defined"],"denominators":["1","P271#expr","P274#expr"],"expression":["call","sin",["parameter","alpha"]]},"sin(omega*t+phi0)":{"numerators":["P262#expr","P017#defined"],"denominators":["1","Q008.amplitude"],"expression":["call","sin",["+",["*",["parameter","omega"],["parameter","t"]],["parameter","phi0"]]]}}},"transformations_catalog":{"schema_version":"3.1.0","id":"math_transformation_catalog","description":"Декларативный строковый каталог правил преобразования: единая запись перехода, отдельные условия и режим исполнения. AST строится при загрузке.","source":{"rules":"math_data/transformations.json","domain_constraints":"math_data/constraints.json"},"rule_count":82,"rule_order":"Сохранён порядок правил исходного реестра; несколько эквивалентных порядков операндов не размножают одну запись.","expression_semantics":{"rewrite":"Одна запись правила с корневым разделителем ⇔ или ⇒. Для двух выражений ⇔ обозначает метаязыковую эквивалентность значений при исходной ОДЗ и условиях; это не булева операция над числами. Для двух отношений/коллекций ⇔ обозначает равносильность утверждений, ⇒ — одностороннее следствие. Смешанные типы сторон запрещены. Компилятор разделяет правило по корневому оператору, затем строит дерево каждой стороны соответствующего типа.","metavariables":"x, y, a, b, c, d, l, r, m, n и t — шаблонные операнды, а не конкретные именованные переменные.","log_notation":"log(a; b): a — основание (a > 0, a ≠ 1), b — аргумент (b > 0).","conditions":"null или одна строка логической коллекции. Все прежние массивы условий интерпретируются как конъюнкции.","direction":"Порядок сторон задаёт штатное направление применения слева направо. mode=normalize — автоматическая нормализация; mode=manual_only — подтверждённое действие. ⇔ само по себе не разрешает автоматическое обратное раскрытие.","presentation":"Для эквивалентности двух выражений справочник может отображать корневой ⇔ как привычное =. Для отношений и коллекций сохраняется ⇔ или ⇒. Проекция не меняет исходное правило.","parameters":"Параметры, если объявлены, связываются до применения. Шаблонные переменные и условия сохраняют прежнюю семантику."},"operator_laws":{"scope":"default_number_domain R: scalar real arithmetic only","properties":{"add":["associative","commutative"],"mul":["associative","commutative"]},"matching":"Rule patterns are matched modulo the declared associative and commutative laws. One canonical rule covers equivalent operand orderings and associative groupings.","type_safety":"These laws apply only when operands satisfy the scalar real-number domain. Do not infer commutativity of multiplication for vectors, matrices, or other non-scalar operands."},"pattern_matching":{"mode":"associative_commutative","meaning":"Сопоставление правил допускает перестановку и перегруппировку операндов для операторов, объявленных коммутативными и сочетательными.","scope":"Только область действительных скаляров R. Свойства не переносятся автоматически на векторы, матрицы и другие типы.","canonical_form":"Каждое правило записывается одной канонической строкой. Генерация дублирующих правил и перебор перестановок не требуются."},"rules":[{"rule_id":"A001","family":"arithmetic","mode":"normalize","rewrite":"x + 0 ⇔ x","conditions":null},{"rule_id":"A003","family":"arithmetic","mode":"normalize","rewrite":"x − 0 ⇔ x","conditions":null},{"rule_id":"A004","family":"arithmetic","mode":"normalize","rewrite":"x − x ⇔ 0","conditions":null},{"rule_id":"A005","family":"arithmetic","mode":"normalize","rewrite":"x + −x ⇔ 0","conditions":null},{"rule_id":"A006","family":"arithmetic","mode":"normalize","rewrite":"−−x ⇔ x","conditions":null},{"rule_id":"A007","family":"arithmetic","mode":"normalize","rewrite":"x * 1 ⇔ x","conditions":null},{"rule_id":"A009","family":"arithmetic","mode":"normalize","rewrite":"x * 0 ⇔ 0","conditions":null},{"rule_id":"A011","family":"arithmetic","mode":"normalize","rewrite":"−0 ⇔ 0","conditions":null},{"rule_id":"A012","family":"arithmetic","mode":"normalize","rewrite":"x − y ⇔ x + −y","conditions":null},{"rule_id":"A013","family":"arithmetic","mode":"normalize","rewrite":"−x * y ⇔ −(x * y)","conditions":null},{"rule_id":"A015","family":"arithmetic","mode":"normalize","rewrite":"x ^ 1 ⇔ x","conditions":null},{"rule_id":"R001","family":"rational","mode":"normalize","rewrite":"x / 1 ⇔ x","conditions":null},{"rule_id":"R002","family":"rational","mode":"normalize","rewrite":"0 / x ⇔ 0","conditions":"x ≠ 0"},{"rule_id":"R003","family":"rational","mode":"normalize","rewrite":"x / x ⇔ 1","conditions":"x ≠ 0"},{"rule_id":"R004","family":"rational","mode":"normalize","rewrite":"a * b / (a * c) ⇔ b / c","conditions":"a ≠ 0 ∧ c ≠ 0"},{"rule_id":"R005","family":"rational","mode":"normalize","rewrite":"a / c + b / c ⇔ (a + b) / c","conditions":"c ≠ 0"},{"rule_id":"R006","family":"rational","mode":"normalize","rewrite":"a / c − b / c ⇔ (a − b) / c","conditions":"c ≠ 0"},{"rule_id":"R007","family":"rational","mode":"normalize","rewrite":"a / b + c / d ⇔ (a * d + c * b) / (b * d)","conditions":"b ≠ 0 ∧ d ≠ 0"},{"rule_id":"R008","family":"rational","mode":"normalize","rewrite":"a / b * (c / d) ⇔ a * c / (b * d)","conditions":"b ≠ 0 ∧ d ≠ 0"},{"rule_id":"R009","family":"rational","mode":"normalize","rewrite":"a / b / (c / d) ⇔ a * d / (b * c)","conditions":"b ≠ 0 ∧ c ≠ 0 ∧ d ≠ 0"},{"rule_id":"P001","family":"powers","mode":"normalize","rewrite":"x ^ 0 ⇔ 1","conditions":"x ≠ 0"},{"rule_id":"P002","family":"powers","mode":"normalize","rewrite":"x ^ −n ⇔ 1 / x ^ n","conditions":"n ∈ N ∧ x ≠ 0"},{"rule_id":"P003","family":"powers","mode":"normalize","rewrite":"x ^ m * x ^ n ⇔ x ^ (m + n)","conditions":"x ≠ 0 ∧ m ∈ Z ∧ n ∈ Z"},{"rule_id":"P004","family":"powers","mode":"normalize","rewrite":"x ^ m / x ^ n ⇔ x ^ (m − n)","conditions":"x ≠ 0 ∧ m ∈ Z ∧ n ∈ Z"},{"rule_id":"P005","family":"powers","mode":"normalize","rewrite":"(x ^ m) ^ n ⇔ x ^ (m * n)","conditions":"x ≠ 0 ∧ m ∈ Z ∧ n ∈ Z"},{"rule_id":"P006","family":"powers","mode":"normalize","rewrite":"(x * y) ^ n ⇔ x ^ n * y ^ n","conditions":"n ∈ N"},{"rule_id":"P007","family":"powers","mode":"normalize","rewrite":"(x / y) ^ n ⇔ x ^ n / y ^ n","conditions":"n ∈ N ∧ y ≠ 0"},{"rule_id":"P008","family":"powers","mode":"normalize","rewrite":"(-x) ^ 2 ⇔ x ^ 2","conditions":null},{"rule_id":"P009","family":"powers","mode":"normalize","rewrite":"(x + y) ^ 2 ⇔ x ^ 2 + 2 * x * y + y ^ 2","conditions":null},{"rule_id":"P010","family":"powers","mode":"normalize","rewrite":"(x − y) ^ 2 ⇔ x ^ 2 − 2 * x * y + y ^ 2","conditions":null},{"rule_id":"S001","family":"roots","mode":"normalize","rewrite":"sqrt(x ^ 2) ⇔ |x|","conditions":"x ∈ R"},{"rule_id":"S002","family":"roots","mode":"normalize","rewrite":"sqrt(x) ^ 2 ⇔ x","conditions":"x ≥ 0"},{"rule_id":"S003","family":"roots","mode":"normalize","rewrite":"sqrt(a * b) ⇔ sqrt(a) * sqrt(b)","conditions":"a ≥ 0 ∧ b ≥ 0"},{"rule_id":"S004","family":"roots","mode":"normalize","rewrite":"sqrt(a / b) ⇔ sqrt(a) / sqrt(b)","conditions":"a ≥ 0 ∧ b > 0"},{"rule_id":"S005","family":"absolute","mode":"normalize","rewrite":"|−x| ⇔ |x|","conditions":null},{"rule_id":"S006","family":"absolute","mode":"normalize","rewrite":"||x|| ⇔ |x|","conditions":null},{"rule_id":"S007","family":"absolute","mode":"normalize","rewrite":"|x| ^ 2 ⇔ x ^ 2","conditions":"x ∈ R"},{"rule_id":"S008","family":"absolute","mode":"normalize","rewrite":"|a * b| ⇔ |a| * |b|","conditions":"a ∈ R ∧ b ∈ R"},{"rule_id":"T001","family":"trigonometry","mode":"normalize","rewrite":"sin(−x) ⇔ −sin(x)","conditions":"x ∈ R"},{"rule_id":"T002","family":"trigonometry","mode":"normalize","rewrite":"cos(−x) ⇔ cos(x)","conditions":"x ∈ R"},{"rule_id":"T003","family":"trigonometry","mode":"normalize","rewrite":"tan(x) ⇔ sin(x) / cos(x)","conditions":"cos(x) ≠ 0"},{"rule_id":"T004","family":"trigonometry","mode":"normalize","rewrite":"cot(x) ⇔ cos(x) / sin(x)","conditions":"sin(x) ≠ 0"},{"rule_id":"T005","family":"trigonometry","mode":"normalize","rewrite":"sin(x) ^ 2 + cos(x) ^ 2 ⇔ 1","conditions":"x ∈ R"},{"rule_id":"L001","family":"logarithms","mode":"normalize","rewrite":"ln(a * b) ⇔ ln(a) + ln(b)","conditions":"a > 0 ∧ b > 0"},{"rule_id":"L002","family":"logarithms","mode":"normalize","rewrite":"ln(a / b) ⇔ ln(a) − ln(b)","conditions":"a > 0 ∧ b > 0"},{"rule_id":"L003","family":"logarithms","mode":"normalize","rewrite":"ln(exp(x)) ⇔ x","conditions":"x ∈ R"},{"rule_id":"L004","family":"logarithms","mode":"normalize","rewrite":"exp(ln(x)) ⇔ x","conditions":"x > 0"},{"rule_id":"L005","family":"logarithms","mode":"normalize","rewrite":"ln(1) ⇔ 0","conditions":null},{"rule_id":"L006","family":"logarithms","mode":"normalize","rewrite":"log(b; x) ⇔ ln(x) / ln(b)","conditions":"b > 0 ∧ b ≠ 1 ∧ x > 0"},{"rule_id":"L007","family":"logarithms","mode":"normalize","rewrite":"exp(a + b) ⇔ exp(a) * exp(b)","conditions":"a ∈ R ∧ b ∈ R"},{"rule_id":"E001","family":"equations","mode":"manual_only","rewrite":"l = r ⇔ r = l","conditions":null},{"rule_id":"E002","family":"equations","mode":"manual_only","rewrite":"l = r ⇔ l + t = r + t","conditions":null,"parameters":["t"]},{"rule_id":"E003","family":"equations","mode":"manual_only","rewrite":"l = r ⇔ l * t = r * t","conditions":"t ≠ 0","parameters":["t"]},{"rule_id":"E004","family":"equations","mode":"manual_only","rewrite":"l = r ⇔ l / t = r / t","conditions":"t ≠ 0","parameters":["t"]},{"rule_id":"E005","family":"equations","mode":"manual_only","rewrite":"x + a = b ⇔ x = b − a","conditions":null},{"rule_id":"E006","family":"equations","mode":"manual_only","rewrite":"a / b = c ⇔ a = b * c","conditions":"b ≠ 0"},{"rule_id":"ILT01","family":"inequalities","mode":"manual_only","rewrite":"l \u003c r ⇔ l + t \u003c r + t","conditions":null,"parameters":["t"]},{"rule_id":"ILT02","family":"inequalities","mode":"manual_only","rewrite":"l \u003c r ⇔ l * t \u003c r * t","conditions":"t > 0","parameters":["t"]},{"rule_id":"ILT03","family":"inequalities","mode":"manual_only","rewrite":"l \u003c r ⇔ l * t > r * t","conditions":"t \u003c 0","parameters":["t"]},{"rule_id":"ILE01","family":"inequalities","mode":"manual_only","rewrite":"l ≤ r ⇔ l + t ≤ r + t","conditions":null,"parameters":["t"]},{"rule_id":"ILE02","family":"inequalities","mode":"manual_only","rewrite":"l ≤ r ⇔ l * t ≤ r * t","conditions":"t > 0","parameters":["t"]},{"rule_id":"ILE03","family":"inequalities","mode":"manual_only","rewrite":"l ≤ r ⇔ l * t ≥ r * t","conditions":"t \u003c 0","parameters":["t"]},{"rule_id":"IGT01","family":"inequalities","mode":"manual_only","rewrite":"l > r ⇔ l + t > r + t","conditions":null,"parameters":["t"]},{"rule_id":"IGT02","family":"inequalities","mode":"manual_only","rewrite":"l > r ⇔ l * t > r * t","conditions":"t > 0","parameters":["t"]},{"rule_id":"IGT03","family":"inequalities","mode":"manual_only","rewrite":"l > r ⇔ l * t \u003c r * t","conditions":"t \u003c 0","parameters":["t"]},{"rule_id":"IGE01","family":"inequalities","mode":"manual_only","rewrite":"l ≥ r ⇔ l + t ≥ r + t","conditions":null,"parameters":["t"]},{"rule_id":"IGE02","family":"inequalities","mode":"manual_only","rewrite":"l ≥ r ⇔ l * t ≥ r * t","conditions":"t > 0","parameters":["t"]},{"rule_id":"IGE03","family":"inequalities","mode":"manual_only","rewrite":"l ≥ r ⇔ l * t ≤ r * t","conditions":"t \u003c 0","parameters":["t"]},{"rule_id":"L008","family":"logarithms","mode":"normalize","rewrite":"log(a; 1) ⇔ 0","conditions":"a > 0 ∧ a ≠ 1"},{"rule_id":"L009","family":"logarithms","mode":"normalize","rewrite":"log(a; a) ⇔ 1","conditions":"a > 0 ∧ a ≠ 1"},{"rule_id":"L010","family":"logarithms","mode":"normalize","rewrite":"log(a; b * c) ⇔ log(a; b) + log(a; c)","conditions":"a > 0 ∧ a ≠ 1 ∧ b > 0 ∧ c > 0"},{"rule_id":"L011","family":"logarithms","mode":"normalize","rewrite":"log(a; b / c) ⇔ log(a; b) − log(a; c)","conditions":"a > 0 ∧ a ≠ 1 ∧ b > 0 ∧ c > 0"},{"rule_id":"L012","family":"logarithms","mode":"normalize","rewrite":"log(a; b ^ x) ⇔ x * log(a; b)","conditions":"a > 0 ∧ a ≠ 1 ∧ b > 0 ∧ x ∈ R"},{"rule_id":"L013","family":"logarithms","mode":"normalize","rewrite":"log(a; sqrt(b)) ⇔ (1 / 2) * log(a; b)","conditions":"a > 0 ∧ a ≠ 1 ∧ b > 0"},{"rule_id":"L014","family":"logarithms","mode":"normalize","rewrite":"log(a; a ^ x) ⇔ x","conditions":"a > 0 ∧ a ≠ 1 ∧ x ∈ R"},{"rule_id":"L015","family":"logarithms","mode":"normalize","rewrite":"a ^ log(a; b) ⇔ b","conditions":"a > 0 ∧ a ≠ 1 ∧ b > 0"},{"rule_id":"L016","family":"logarithms","mode":"manual_only","rewrite":"log(a; b) ⇔ 1 / log(b; a)","conditions":"a > 0 ∧ a ≠ 1 ∧ b > 0 ∧ b ≠ 1"},{"rule_id":"L017","family":"logarithms","mode":"manual_only","rewrite":"log(a; b) ⇔ log(c; b) / log(c; a)","conditions":"a > 0 ∧ a ≠ 1 ∧ b > 0 ∧ c > 0 ∧ c ≠ 1"},{"rule_id":"L018","family":"logarithms","mode":"normalize","rewrite":"log(a; 1 / b) ⇔ −log(a; b)","conditions":"a > 0 ∧ a ≠ 1 ∧ b > 0"},{"rule_id":"L019","family":"logarithms","mode":"normalize","rewrite":"log(a ^ x; b) ⇔ log(a; b) / x","conditions":"a > 0 ∧ a ≠ 1 ∧ b > 0 ∧ x ∈ R ∧ x ≠ 0"},{"rule_id":"L020","family":"logarithms","mode":"manual_only","rewrite":"log(a; b) / x ⇔ log(a ^ x; b)","conditions":"a > 0 ∧ a ≠ 1 ∧ b > 0 ∧ x ∈ R ∧ x ≠ 0"},{"rule_id":"L021","family":"logarithms","mode":"normalize","rewrite":"ln(b ^ x) ⇔ x * ln(b)","conditions":"b > 0 ∧ x ∈ R"}],"collection_semantics":{"syntax":"Одна строка — дерево логической коллекции. Атомы: отношения =, ≠, \u003c, >, ≤, ≥; принадлежность x ∈ R/Z/Q/N (N — положительные целые). Группировка круглыми скобками.","logical_operators":{"¬":{"priority":50,"arity":1},"∧":{"priority":40,"arity":"variadic"},"⊕":{"priority":30,"arity":2},"∨":{"priority":20,"arity":"variadic"},"⇒":{"priority":10,"arity":2,"associativity":"right"},"⇔":{"priority":5,"arity":2}},"conditions":"null — нет дополнительных условий; строка — единая коллекция, истинность которой необходимо доказать в текущем контексте. Неизвестность не считается доказательством. Исходная ОДЗ и размерностная корректность проверяются отдельно.","definedness":"Определённость всех выражений и подставленных параметров проверяется исполнителем системно, без явного предиката в правилах. Преобразование не должно молча сужать исходную ОДЗ. Выводы понимаются в области действительных скаляров и при совместимых размерностях. Внутри альтернатив условия ветки проверяются до зависимых выражений; локальная ОДЗ ветки не становится глобальным ограничением. Неопределённость вычисления не отождествляется с ложью."}},"domains":{"meta":{"version":"0.3","description":"Иерархия разделов (domains) для классификации величин и контекстов употребления символов. Ключи — стабильные машинные идентификаторы. Физика: ~10 корневых разделов; математика — отдельный предмет с подразделами.","created":"2026-08-13","language_order":["en","ru"],"notes":"parent = null → верхний уровень. children — для удобства навигации (можно вычислять). Математика вынесена отдельно (не раздел физики). | v0.2: +geometry, oscillations, wave_physics, photoelectric_effect. | v0.3: math children +arithmetic, +algebra, +graphs; filter_ontology v0.4 sections pack physics roots (~10)."},"domains":{"general":{"name":["general physics","общая физика"],"parent":null,"children":[],"notes":"Универсальные величины и обозначения, не привязанные к узкому разделу (время, длина, масса, энергия в широком смысле и т.п.)"},"mechanics":{"name":["mechanics","механика"],"parent":null,"children":["kinematics","dynamics","statics","continuum_mechanics"],"notes":"Классическая механика"},"kinematics":{"name":["kinematics","кинематика"],"parent":"mechanics","children":[],"notes":"Описание движения без учёта причин"},"dynamics":{"name":["dynamics","динамика"],"parent":"mechanics","children":[],"notes":"Силы, импульс, законы Ньютона, работа, мощность"},"statics":{"name":["statics","статика"],"parent":"mechanics","children":[],"notes":"Равновесие, момент силы"},"continuum_mechanics":{"name":["continuum mechanics","механика сплошных сред"],"parent":"mechanics","children":["fluid_mechanics","elasticity"],"notes":"Плотность, давление, деформация"},"fluid_mechanics":{"name":["fluid mechanics","гидродинамика / механика жидкостей и газов"],"parent":"continuum_mechanics","children":[],"notes":""},"elasticity":{"name":["elasticity / strength of materials","теория упругости / сопротивление материалов"],"parent":"continuum_mechanics","children":[],"notes":"Жёсткость, модули упругости, коэффициент трения в контексте деформаций"},"thermodynamics":{"name":["thermodynamics","термодинамика"],"parent":null,"children":["heat_transfer","statistical_physics"],"notes":"Температура, теплота, внутренняя энергия, теплоёмкость, фазовые переходы"},"heat_transfer":{"name":["heat transfer","теплообмен"],"parent":"thermodynamics","children":[],"notes":""},"statistical_physics":{"name":["statistical physics","статистическая физика"],"parent":"thermodynamics","children":[],"notes":"Постоянная Больцмана, энтропия, распределения"},"electromagnetism":{"name":["electromagnetism","электромагнетизм"],"parent":null,"children":["electrostatics","magnetostatics","electrodynamics","circuit_theory"],"notes":""},"electrostatics":{"name":["electrostatics","электростатика"],"parent":"electromagnetism","children":[],"notes":"Заряд, потенциал, ёмкость, диэлектрическая проницаемость"},"magnetostatics":{"name":["magnetostatics","магнитостатика"],"parent":"electromagnetism","children":[],"notes":"Магнитная индукция, поток, проницаемость"},"electrodynamics":{"name":["electrodynamics","электродинамика"],"parent":"electromagnetism","children":[],"notes":"Ток, сопротивление, проводимость, индуктивность, уравнения Максвелла"},"circuit_theory":{"name":["circuit theory / electrical engineering","теория цепей / электротехника"],"parent":"electromagnetism","children":[],"notes":"Практические обозначения в цепях (ЭДС, мощность тока и т.п.)"},"optics":{"name":["optics","оптика"],"parent":null,"children":["geometrical_optics","wave_optics"],"notes":""},"geometrical_optics":{"name":["geometrical optics","геометрическая оптика"],"parent":"optics","children":[],"notes":"Показатель преломления, фокусное расстояние, оптическая сила"},"wave_optics":{"name":["wave optics","волновая оптика"],"parent":"optics","children":[],"notes":"Длина волны, частота, интерференция, дифракция"},"oscillations_and_waves":{"name":["oscillations and waves","колебания и волны"],"parent":null,"children":["oscillations","wave_physics"],"notes":"Частота, период, амплитуда, длина волны (общий случай, не только оптика)"},"relativity":{"name":["relativity","теория относительности"],"parent":null,"children":["special_relativity","general_relativity"],"notes":""},"special_relativity":{"name":["special relativity","специальная теория относительности"],"parent":"relativity","children":[],"notes":"4-векторы, инвариантная масса, скорость света как предельная"},"general_relativity":{"name":["general relativity","общая теория относительности"],"parent":"relativity","children":[],"notes":"Гравитация как геометрия"},"quantum_physics":{"name":["quantum physics","квантовая физика"],"parent":null,"children":["quantum_mechanics","quantum_field_theory","photoelectric_effect"],"notes":""},"quantum_mechanics":{"name":["quantum mechanics","квантовая механика"],"parent":"quantum_physics","children":[],"notes":"Постоянная Планка, волновые функции, операторы"},"quantum_field_theory":{"name":["quantum field theory","квантовая теория поля"],"parent":"quantum_physics","children":[],"notes":""},"particle_physics":{"name":["particle physics","физика частиц"],"parent":null,"children":[],"notes":"Элементарные частицы, их энергии, заряды и т.д."},"astronomy_astrophysics":{"name":["astronomy / astrophysics","астрономия / астрофизика"],"parent":null,"children":[],"notes":"Массы небесных тел, космологические величины"},"mathematics":{"name":["mathematics","математика"],"parent":null,"children":["arithmetic","geometry","algebra","graphs"],"notes":"Отдельный предмет (не раздел физики). Подразделы — для filter_ontology subject=mathematics."},"arithmetic":{"name":["arithmetic","арифметика"],"parent":"mathematics","children":[],"notes":"Числа, константы, базовые операции; math_const по умолчанию сюда, пока нет более точной разметки."},"geometry":{"name":["geometry","геометрия"],"parent":"mathematics","children":[],"notes":"Геометрические величины и обозначения (площадь, угол как геометрический объект)."},"algebra":{"name":["algebra","алгебра"],"parent":"mathematics","children":[],"notes":"Алгебраические объекты и соотношения."},"graphs":{"name":["graphs / plots","графики"],"parent":"mathematics","children":[],"notes":"Функции, кривые, визуализация; стык с Geo_style."},"oscillations":{"name":["oscillations","колебания"],"parent":"oscillations_and_waves","children":[],"notes":"Гармонические колебания, маятники, фаза, амплитуда, период."},"wave_physics":{"name":["wave physics","волновая физика"],"parent":"oscillations_and_waves","children":[],"notes":"Волны, интерференция, дифракция, длина волны, порядок максимума."},"photoelectric_effect":{"name":["photoelectric effect","фотоэффект"],"parent":"quantum_physics","children":[],"notes":"Фотоэффект, работа выхода, энергия фотона в школьном контексте."}}},"physi_formulas":{"schema_version":"1.3.0","id":"physi_formulas","description":"Сборки P* (structure_ref + bindings, {law}); denotations; уравнения kind=equation structure_ref=EQ с lhs/rhs.","denotations":{"Q005":[{"law_id":"P001","role":"velocity"}],"Q006":[{"law_id":"P002","role":"acceleration"}],"Q008":[{"law_id":"P003","role":"coordinate"},{"law_id":"P004","role":"path_length"},{"law_id":"P017","role":"coordinate"},{"law_id":"P033","role":"path_difference"},{"law_id":"P034","role":"path_difference"},{"law_id":"P110","role":"path_length"},{"law_id":"P111","role":"path_length"},{"law_id":"P112","role":"path_length"}],"Q004":[{"law_id":"P005","role":"force"},{"law_id":"P006","role":"force"},{"law_id":"P013","role":"force"},{"law_id":"P014","role":"force"},{"law_id":"P023","role":"force"},{"law_id":"P024","role":"force"}],"Q001":[{"law_id":"P007","role":"energy"},{"law_id":"P008","role":"energy"},{"law_id":"P035","role":"energy"},{"law_id":"P036","role":"energy"}],"Q012":[{"law_id":"P009","role":"potential_emf"},{"law_id":"P028","role":"emf"}],"Q026":[{"law_id":"P011","role":"torque"}],"Q007":[{"law_id":"P015","role":"period"},{"law_id":"P016","role":"period"}],"Q010":[{"law_id":"P018","role":"heat"},{"law_id":"P019","role":"heat"},{"law_id":"P020","role":"heat"}],"Q027":[{"law_id":"P021","role":"pressure"}],"Q031":[{"law_id":"P025","role":"electric_current"}],"Q033":[{"law_id":"P026","role":"magnetic_flux"},{"law_id":"P027","role":"magnetic_flux"}],"Q038":[{"law_id":"P029","role":"common"},{"law_id":"P030","role":"common"}]},"formulas":[{"law_id":"P200","name":"Удвоение порядка","structure_ref":"A2","description":"2 * k","bindings":{"O2":{"num":2},"O3":{"quantity":"Q044","role":"order"}}},{"law_id":"P201","name":"Нечётный множитель 2k+1","structure_ref":"A5","description":"2*k + 1","bindings":{"O2":{"law":"P200"},"O3":{"num":1}}},{"law_id":"P202","name":"Произведение нечётного множителя и длины волны","structure_ref":"A2","description":"(2k+1) * lambda","bindings":{"O2":{"law":"P201"},"O3":{"quantity":"Q008","role":"wavelength"}}},{"law_id":"P034","name":"Разность хода (нечётные половины)","structure_ref":"A1","description":"Delta = (2*k + 1) * lambda / 2","bindings":{"O2":{"law":"P202"},"O3":{"num":2}}},{"law_id":"P110","name":"Произведение скорости и времени","structure_ref":"A2","description":"s = v * t","bindings":{"O2":{"quantity":"Q005","role":"velocity"},"O3":{"quantity":"Q007","role":"time"}}},{"law_id":"P111","name":"Произведение начальной скорости и времени","structure_ref":"A2","description":"s = v_0 * t","bindings":{"O2":{"quantity":"Q005","role":"initial_velocity"},"O3":{"quantity":"Q007","role":"time"}}},{"law_id":"P210","name":"Квадрат времени","structure_ref":"AU_sq","description":"t^2","bindings":{"O2":{"quantity":"Q007","role":"time"}}},{"law_id":"P211","name":"Произведение ускорения и квадрата времени","structure_ref":"A2","description":"a * t^2","bindings":{"O2":{"quantity":"Q006","role":"acceleration"},"O3":{"law":"P210"}}},{"law_id":"P112","name":"Квадратичный член пути","structure_ref":"A1","description":"(a * t^2) / 2","bindings":{"O2":{"law":"P211"},"O3":{"num":2}}},{"law_id":"P212","name":"Квадрат скорости","structure_ref":"AU_sq","description":"v^2","bindings":{"O2":{"quantity":"Q005","role":"velocity"}}},{"law_id":"P213","name":"Произведение массы и квадрата скорости","structure_ref":"A2","description":"m * v^2","bindings":{"O2":{"quantity":"Q003","role":"mass"},"O3":{"law":"P212"}}},{"law_id":"P007","name":"Кинетическая энергия","structure_ref":"A1","description":"E = (m * v^2) / 2","bindings":{"O2":{"law":"P213"},"O3":{"num":2}}},{"law_id":"P214","name":"Квадрат координаты","structure_ref":"AU_sq","description":"x^2","bindings":{"O2":{"quantity":"Q008","role":"coordinate"}}},{"law_id":"P215","name":"Произведение жёсткости и квадрата координаты","structure_ref":"A2","description":"k * x^2","bindings":{"O2":{"quantity":"Q013","role":"spring_constant"},"O3":{"law":"P214"}}},{"law_id":"P008","name":"Потенциальная энергия упругой деформации","structure_ref":"A1","description":"E = (k * x^2) / 2","bindings":{"O2":{"law":"P215"},"O3":{"num":2}}},{"law_id":"P001","name":"Скорость при равномерном движении","structure_ref":"A1","description":"v = s / t","bindings":{"O2":{"quantity":"Q008","role":"path_length"},"O3":{"quantity":"Q007","role":"time"}}},{"law_id":"P003","name":"Координата при равномерном движении","structure_ref":"A5","description":"x = x_0 + v * t","bindings":{"O2":{"quantity":"Q008","role":"initial_coordinate"},"O3":{"law":"P110"}}},{"law_id":"P004","name":"Путь при равноускоренном движении","structure_ref":"A5","description":"s = v_0 * t + (a * t^2) / 2","bindings":{"O2":{"law":"P111"},"O3":{"law":"P112"}}},{"law_id":"P005","name":"Второй закон Ньютона","structure_ref":"A2","description":"F = m * a","bindings":{"O2":{"quantity":"Q003","role":"mass"},"O3":{"quantity":"Q006","role":"acceleration"}}},{"law_id":"P035","name":"Энергия фотона","structure_ref":"A2","description":"E = h * nu","bindings":{"O2":{"quantity":"C002","role":"planck_constant","defines_unit":true},"O3":{"quantity":"Q037","role":"frequency"}}},{"law_id":"P036","name":"Уравнение фотоэффекта Эйнштейна","structure_ref":"A5","description":"Ek = A_work + hν","bindings":{"O2":{"quantity":"Q009","role":"work"},"O3":{"law":"P035"}}},{"law_id":"P011","name":"Момент силы","structure_ref":"A2","description":"M = F * l","bindings":{"O2":{"quantity":"Q004","role":"force"},"O3":{"quantity":"Q008","role":"length"}}},{"law_id":"P014","name":"Закон Гука","structure_ref":"A2","description":"F_упр = k * Δl","bindings":{"O2":{"quantity":"Q013","role":"spring_constant","defines_unit":true},"O3":{"law":"P291"}}},{"law_id":"P009","name":"Закон Ома (участок)","structure_ref":"A2","description":"U = I * R","bindings":{"O2":{"quantity":"Q031","role":"electric_current"},"O3":{"quantity":"Q038","role":"resistance"}}},{"law_id":"P025","name":"Сила тока","structure_ref":"A1","description":"I = q / t","bindings":{"O2":{"quantity":"Q030","role":"electric_charge"},"O3":{"quantity":"Q007","role":"time"}}},{"law_id":"P027","name":"Поток через индуктивность","structure_ref":"A2","description":"Phi = L * I","bindings":{"O2":{"quantity":"Q035","role":"inductance"},"O3":{"quantity":"Q031","role":"electric_current"}}},{"law_id":"P019","name":"Количество теплоты (плавление)","structure_ref":"A2","description":"Q = lambda * m","bindings":{"O2":{"quantity":"Q017","role":"latent_heat_fusion","defines_unit":true},"O3":{"quantity":"Q003","role":"mass"}}},{"law_id":"P020","name":"Количество теплоты (парообразование)","structure_ref":"A2","description":"Q = L * m","bindings":{"O2":{"quantity":"Q018","role":"latent_heat_vaporization","defines_unit":true},"O3":{"quantity":"Q003","role":"mass"}}},{"law_id":"P033","name":"Разность хода (целые)","structure_ref":"A2","description":"Delta = k * lambda","bindings":{"O2":{"quantity":"Q044","role":"order"},"O3":{"quantity":"Q008","role":"wavelength"}}},{"law_id":"P013","name":"Сила Архимеда","structure_ref":"A3","description":"FA = rho * g * V","bindings":{"O2":{"quantity":"Q025","role":"density"},"O3":{"quantity":"Q006","role":"free_fall_acceleration"},"O4":{"quantity":"Q028","role":"volume"}}},{"law_id":"P018","name":"Количество теплоты (нагревание)","structure_ref":"A3","description":"Q = c * m * ΔT","bindings":{"O2":{"quantity":"Q016","role":"specific_heat","defines_unit":true},"O3":{"quantity":"Q003","role":"mass"},"O4":{"law":"P290"}}},{"law_id":"P030","name":"Последовательное соединение сопротивлений","structure_ref":"A5","description":"R0 = R1 + R2","bindings":{"O2":{"quantity":"Q038","role":"resistance"},"O3":{"quantity":"Q038","role":"resistance"}}},{"law_id":"P029","name":"Параллельное соединение сопротивлений","structure_ref":"A18","description":"1/R0 = 1/R1 + 1/R2","bindings":{"O2":{"quantity":"Q038","role":"resistance"},"O3":{"quantity":"Q038","role":"resistance"}}},{"law_id":"P220","name":"Квадрат радиус-вектора","structure_ref":"AU_sq","description":"r^2","bindings":{"O2":{"quantity":"Q008","role":"radius_vector"}}},{"law_id":"P221","name":"Произведение масс","structure_ref":"A2","description":"m1 * m2","bindings":{"O2":{"quantity":"Q003","role":"mass"},"O3":{"quantity":"Q003","role":"mass"}}},{"law_id":"P222","name":"G * m1 * m2","structure_ref":"A2","description":"G * (m1*m2)","bindings":{"O2":{"quantity":"C003","role":"gravitational_constant","defines_unit":true},"O3":{"law":"P221"}}},{"law_id":"P006","name":"Закон всемирного тяготения","structure_ref":"A1","description":"F = G * m1 * m2 / r^2","bindings":{"O2":{"law":"P222"},"O3":{"law":"P220"}}},{"law_id":"P230","name":"n * E","structure_ref":"A2","description":"n * E","bindings":{"O2":{"quantity":"Q023","role":"number_density"},"O3":{"quantity":"Q001","role":"energy"}}},{"law_id":"P231","name":"2 * n * E","structure_ref":"A2","description":"2 * (n*E)","bindings":{"O2":{"num":2},"O3":{"law":"P230"}}},{"law_id":"P021","name":"Давление идеального газа через энергию","structure_ref":"A1","description":"p = (2/3) * n * E","bindings":{"O2":{"law":"P231"},"O3":{"num":3}}},{"law_id":"P240","name":"Приращение скорости","structure_ref":"AU_delta","description":"Δv","bindings":{"O2":{"quantity":"Q005","role":"velocity"}}},{"law_id":"P002","name":"Ускорение","structure_ref":"A1","description":"a = Δv / t","bindings":{"O2":{"law":"P240"},"O3":{"quantity":"Q007","role":"time"}}},{"law_id":"P241","name":"Приращение магнитного потока","structure_ref":"AU_delta","description":"ΔΦ","bindings":{"O2":{"quantity":"Q033","role":"magnetic_flux"}}},{"law_id":"P242","name":"Скорость изменения потока","structure_ref":"A1","description":"ΔΦ / t","bindings":{"O2":{"law":"P241"},"O3":{"quantity":"Q007","role":"time"}}},{"law_id":"P028","name":"Закон электромагнитной индукции","structure_ref":"AU_neg","description":"Epsilon = -ΔΦ/t","bindings":{"O2":{"law":"P242"}}},{"law_id":"P250","name":"Отношение l/g","structure_ref":"A1","description":"l / g","bindings":{"O2":{"quantity":"Q008","role":"length"},"O3":{"quantity":"Q006","role":"free_fall_acceleration"}}},{"law_id":"P251","name":"Корень из l/g","structure_ref":"AU_sqrt","description":"sqrt(l/g)","bindings":{"O2":{"law":"P250"}}},{"law_id":"P015","name":"Период математического маятника","structure_ref":"A2","description":"T = 2π * sqrt(l/g)","bindings":{"O2":{"quantity":"M009","role":"two_pi"},"O3":{"law":"P251"}}},{"law_id":"P252","name":"Отношение m/k","structure_ref":"A1","description":"m / k","bindings":{"O2":{"quantity":"Q003","role":"mass"},"O3":{"quantity":"Q013","role":"spring_constant"}}},{"law_id":"P253","name":"Корень из m/k","structure_ref":"AU_sqrt","description":"sqrt(m/k)","bindings":{"O2":{"law":"P252"}}},{"law_id":"P016","name":"Период пружинного маятника","structure_ref":"A2","description":"T = 2π * sqrt(m/k)","bindings":{"O2":{"quantity":"M009","role":"two_pi"},"O3":{"law":"P253"}}},{"law_id":"P260","name":"Произведение ω·t","structure_ref":"A2","description":"omega * t","bindings":{"O2":{"quantity":"Q037","role":"frequency"},"O3":{"quantity":"Q007","role":"time"}}},{"law_id":"P261","name":"Фаза ωt+φ0","structure_ref":"A5","description":"omega*t + phi0","bindings":{"O2":{"law":"P260"},"O3":{"quantity":"Q043","role":"initial_phase"}}},{"law_id":"P262","name":"Синус фазы","structure_ref":"AU_sin","description":"sin(phase)","bindings":{"O2":{"law":"P261"}}},{"law_id":"P017","name":"Гармоническое колебание","structure_ref":"A2","description":"x = A * sin(omega*t + phi0)","bindings":{"O2":{"quantity":"Q008","role":"amplitude"},"O3":{"law":"P262"}}},{"law_id":"P270","name":"B * I","structure_ref":"A2","description":"B * I","bindings":{"O2":{"quantity":"Q032","role":"magnetic_induction"},"O3":{"quantity":"Q031","role":"electric_current"}}},{"law_id":"P271","name":"B * I * l","structure_ref":"A2","description":"(B*I) * l","bindings":{"O2":{"law":"P270"},"O3":{"quantity":"Q008","role":"length"}}},{"law_id":"P272","name":"sin α (Ампер)","structure_ref":"AU_sin","description":"sin(alpha)","bindings":{"O2":{"quantity":"Q043","role":"angle"}}},{"law_id":"P023","name":"Сила Ампера","structure_ref":"A2","description":"FA = B * I * l * sin(alpha)","bindings":{"O2":{"law":"P271"},"O3":{"law":"P272"}}},{"law_id":"P273","name":"q * v","structure_ref":"A2","description":"q * v","bindings":{"O2":{"quantity":"Q030","role":"electric_charge"},"O3":{"quantity":"Q005","role":"velocity"}}},{"law_id":"P274","name":"q * v * B","structure_ref":"A2","description":"(q*v) * B","bindings":{"O2":{"law":"P273"},"O3":{"quantity":"Q032","role":"magnetic_induction"}}},{"law_id":"P024","name":"Сила Лоренца","structure_ref":"A2","description":"Fl = q * v * B * sin(alpha)","bindings":{"O2":{"law":"P274"},"O3":{"law":"P272"}}},{"law_id":"P280","name":"B * S","structure_ref":"A2","description":"B * S","bindings":{"O2":{"quantity":"Q032","role":"magnetic_induction"},"O3":{"quantity":"Q042","role":"area"}}},{"law_id":"P281","name":"cos α","structure_ref":"AU_cos","description":"cos(alpha)","bindings":{"O2":{"quantity":"Q043","role":"angle"}}},{"law_id":"P026","name":"Магнитный поток","structure_ref":"A2","description":"Phi = B * S * cos(alpha)","bindings":{"O2":{"law":"P280"},"O3":{"law":"P281"}}},{"law_id":"P010","name":"Формула тонкой линзы","kind":"equation","structure_ref":"EQ","description":"1/F = 1/d + 1/f","lhs":{"structure_ref":"AU_inv","bindings":{"O2":{"quantity":"Q008","role":"focal_length"}}},"rhs":{"structure_ref":"A5","bindings":{"O2":{"structure_ref":"AU_inv","bindings":{"O2":{"quantity":"Q008","role":"distance"}}},"O3":{"structure_ref":"AU_inv","bindings":{"O2":{"quantity":"Q008","role":"image_distance"}}}}},"bindings":{}},{"law_id":"P290","name":"Приращение температуры","structure_ref":"AU_delta","description":"ΔT","bindings":{"O2":{"quantity":"Q029","role":"temperature"}}},{"law_id":"P291","name":"Приращение длины","structure_ref":"AU_delta","description":"Δl","bindings":{"O2":{"quantity":"Q008","role":"length"}}},{"law_id":"P012","name":"Правило рычага","kind":"equation","structure_ref":"EQ","description":"F * l = F * l","lhs":{"structure_ref":"A2","bindings":{"O2":{"quantity":"Q004","role":"force"},"O3":{"quantity":"Q008","role":"length"}}},"rhs":{"structure_ref":"A2","bindings":{"O2":{"quantity":"Q004","role":"force"},"O3":{"quantity":"Q008","role":"length"}}},"bindings":{}},{"law_id":"P022","name":"Уравнение Менделеева–Клапейрона","kind":"equation","structure_ref":"EQ","description":"p * V = (m / mu) * R * T","lhs":{"structure_ref":"A2","bindings":{"O2":{"quantity":"Q027","role":"pressure"},"O3":{"quantity":"Q028","role":"volume"}}},"rhs":{"structure_ref":"A2","bindings":{"O2":{"structure_ref":"A2","bindings":{"O2":{"structure_ref":"A1","bindings":{"O2":{"quantity":"Q003","role":"mass"},"O3":{"quantity":"Q021","role":"molar_mass"}}},"O3":{"quantity":"C004","role":"gas_constant"}}},"O3":{"quantity":"Q029","role":"temperature"}}},"bindings":{}},{"law_id":"P031","name":"Закон преломления Снеллиуса","kind":"equation","structure_ref":"EQ","description":"n1 * sin(alpha) = n2 * sin(alpha)","lhs":{"structure_ref":"A2","bindings":{"O2":{"quantity":"Q015","role":"refractive_index"},"O3":{"law":"P272"}}},"rhs":{"structure_ref":"A2","bindings":{"O2":{"quantity":"Q015","role":"refractive_index"},"O3":{"law":"P272"}}},"bindings":{}},{"law_id":"P032","name":"Дифракционная решётка / щель","kind":"equation","structure_ref":"EQ","description":"d * sin(alpha) = k * lambda","lhs":{"structure_ref":"A2","bindings":{"O2":{"quantity":"Q008","role":"distance"},"O3":{"law":"P272"}}},"rhs":{"law":"P033"},"bindings":{}}],"deferred_equations":[]},"units":{"meta":{"version":"0.23","description":"prefixes + units[dim]→scales + groups. Display labels from scales (composed=prefix×root); base_components optional fallback only.","created":"2026-08-16","updated":"2026-12-10","language_order":["en","ru"],"notes":"v0.20: подписи единиц — только assembleScaleLabel / coherent SI scales; base_components — fallback алгебры (порядок баз), не источник UI-имён. formatUnit/listNamedUnits/factor remainder идут через шкалы U*. | v0.21: named CGS scales U033–U035; shared K, mol, rad, Hz for thermomechanical use; same SI conversion-factor contract. | v0.22: common named metric scales, coherent cubic metre, display_priority applies at equal dimension/factor/offset; disable direct prefixes on square metre because prefix must be raised to power 2. | v0.23: US customary scales with exact rational SI coefficients; retain SI canonical dimensions.","scale_preference":{"order":"explicit requested symbol or ID first; then highest display_priority among equal dimension, factor and offset; default 0; then generated prefix form","preserve_coherent":true,"equivalent_expression":"Bilingual display-only equivalent; factor and dimension remain authoritative."},"us_customary_reference":"https://www.nist.gov/pml/special-publication-811/nist-guide-si-appendix-b-conversion-factors"},"base_components":{"M":{"si_symbol":["kg","кг"],"name":["kilogram","килограмм"]},"L":{"si_symbol":["m","м"],"name":["metre","метр"]},"T":{"si_symbol":["s","с"],"name":["second","секунда"]},"I":{"si_symbol":["A","А"],"name":["ampere","ампер"]},"Θ":{"si_symbol":["K","К"],"name":["kelvin","кельвин"]},"N":{"si_symbol":["mol","моль"],"name":["mole","моль"]},"J":{"si_symbol":["cd","кд"],"name":["candela","кандела"]}},"prefixes":[{"symbol":["Q","Кв"],"name":["quetta","кветта"],"factor":1e+30},{"symbol":["R","Рн"],"name":["ronna","ронна"],"factor":1e+27},{"symbol":["Y","И"],"name":["yotta","иотта"],"factor":1e+24},{"symbol":["Z","З"],"name":["zetta","зетта"],"factor":1e+21},{"symbol":["E","Э"],"name":["exa","экса"],"factor":1000000000000000000},{"symbol":["P","П"],"name":["peta","пета"],"factor":1000000000000000},{"symbol":["T","Т"],"name":["tera","тера"],"factor":1000000000000},{"symbol":["G","Г"],"name":["giga","гига"],"factor":1000000000},{"symbol":["M","М"],"name":["mega","мега"],"factor":1000000},{"symbol":["k","к"],"name":["kilo","кило"],"factor":1000},{"symbol":["h","г"],"name":["hecto","гекто"],"factor":100},{"symbol":["da","да"],"name":["deca","дека"],"factor":10},{"symbol":["d","д"],"name":["deci","деци"],"factor":0.1},{"symbol":["c","с"],"name":["centi","санти"],"factor":0.01},{"symbol":["m","м"],"name":["milli","милли"],"factor":0.001},{"symbol":["µ","мк"],"name":["micro","микро"],"factor":0.000001},{"symbol":["n","н"],"name":["nano","нано"],"factor":1e-9},{"symbol":["p","п"],"name":["pico","пико"],"factor":1e-12},{"symbol":["f","ф"],"name":["femto","фемто"],"factor":1e-15},{"symbol":["a","а"],"name":["atto","атто"],"factor":1e-18},{"symbol":["z","з"],"name":["zepto","зепто"],"factor":1e-21},{"symbol":["y","и"],"name":["yocto","иокто"],"factor":1e-24},{"symbol":["r","р"],"name":["ronto","ронто"],"factor":1e-27},{"symbol":["q","кв"],"name":["quecto","квекто"],"factor":1e-30}],"units":{"[1]":[{"id":"U001","name":["one","единица"],"symbol":["1","1"],"factor":1},{"id":"U002","name":["radian","радиан"],"symbol":["rad","рад"],"factor":1,"roles":["angle","phase"]},{"id":"U003","name":["degree","градус"],"symbol":["°","°"],"factor":0.017453292519943295,"roles":["angle","phase"],"notes":"1° = π/180 rad"}],"[L]":[{"id":"U004","name":["metre","метр"],"symbol":["m","м"],"factor":1,"prefixable":true,"root":true},{"id":"U028","factor":0.01,"composed":{"prefix_factor":0.01,"scale_id":"U004"},"notes":"CGS length / common: centi × metre; name/symbol assembled"},{"id":"U031","factor":1000,"composed":{"prefix_factor":1000,"scale_id":"U004"},"notes":"kilo × metre; name/symbol assembled"},{"id":"U032","factor":0.001,"composed":{"prefix_factor":0.001,"scale_id":"U004"},"notes":"milli × metre; name/symbol assembled"},{"id":"U030","name":["light-second","световая секунда"],"symbol":["ls","сс"],"factor":299792458,"notes":"Natural-units length anchor: distance light travels in 1 s (= c m). With U006 → c ≡ 1"},{"id":"U043","name":["inch","дюйм"],"symbol":["in","дюйм"],"factor":0.0254,"exactScale":{"numerator":"254","denominator":"10000"},"prefixable":false},{"id":"U044","name":["foot","фут"],"symbol":["ft","фт"],"factor":0.3048,"exactScale":{"numerator":"3048","denominator":"10000"},"prefixable":false},{"id":"U045","name":["yard","ярд"],"symbol":["yd","ярд"],"factor":0.9144,"exactScale":{"numerator":"9144","denominator":"10000"},"prefixable":false},{"id":"U046","name":["international mile","миля"],"symbol":["mi","миля"],"factor":1609.344,"exactScale":{"numerator":"1609344","denominator":"1000"},"prefixable":false}],"[M]":[{"id":"U005","dimension_note":"[M]","factor":1,"composed":{"prefix_factor":1000,"scale_id":"U029"},"notes":"SI coherent mass: assemble name/symbol from prefix(factor=1e3)×U029 gram"},{"id":"U029","name":["gram","грамм"],"symbol":["g","г"],"factor":0.001,"prefixable":true,"notes":"Mass root scale (CGS coherent; SI uses kilo×gram → kg)","root":true},{"id":"U036","name":["tonne","тонна"],"symbol":["t","т"],"factor":1000,"prefixable":false,"display_priority":100,"equivalent_expression":["Mg","Мг"]},{"id":"U037","name":["metric quintal","центнер"],"symbol":["q","ц"],"factor":100,"prefixable":false,"display_priority":100,"equivalent_expression":["100 kg","100 кг"]},{"id":"U047","name":["avoirdupois ounce","унция"],"symbol":["oz","унц"],"factor":0.028349523125,"exactScale":{"numerator":"28349523125","denominator":"1000000000000"},"prefixable":false},{"id":"U048","name":["avoirdupois pound","фунт"],"symbol":["lb","фунт"],"factor":0.45359237,"exactScale":{"numerator":"45359237","denominator":"100000000"},"prefixable":false},{"id":"U049","name":["US short ton","короткая тонна США"],"symbol":["short ton","короткая тонна"],"factor":907.18474,"exactScale":{"numerator":"90718474","denominator":"100000"},"prefixable":false,"aliases":["shton"]}],"[T]":[{"id":"U006","name":["second","секунда"],"symbol":["s","с"],"factor":1,"prefixable":true}],"[I]":[{"id":"U007","name":["ampere","ампер"],"symbol":["A","А"],"factor":1,"prefixable":true}],"[Θ]":[{"id":"U008","name":["kelvin","кельвин"],"symbol":["K","К"],"factor":1,"offset":0},{"id":"U009","name":["degree Celsius","градус Цельсия"],"symbol":["°C","°C"],"factor":1,"offset":273.15,"notes":"T_K = t_C + 273.15"},{"id":"U010","name":["degree Fahrenheit","градус Фаренгейта"],"symbol":["°F","°F"],"factor":0.5555555555555556,"offset":255.3722222222222,"notes":"T_K = (t_F + 459.67) × 5/9"}],"[N]":[{"id":"U011","name":["mole","моль"],"symbol":["mol","моль"],"factor":1,"prefixable":true}],"[J]":[{"id":"U012","name":["candela","кандела"],"symbol":["cd","кд"],"factor":1,"prefixable":true}],"[L^2]":[{"id":"U013","name":["square metre","квадратный метр"],"symbol":["m²","м²"],"factor":1,"roles":["area"],"prefixable":false},{"id":"U038","name":["are","ар"],"symbol":["a","а"],"factor":100,"prefixable":false,"display_priority":100,"equivalent_expression":["dam²","дам²"]},{"id":"U039","name":["hectare","гектар"],"symbol":["ha","га"],"factor":10000,"prefixable":false,"display_priority":100,"equivalent_expression":["hm²","гм²"]},{"id":"U050","name":["acre (international foot)","акр"],"symbol":["acre","акр"],"factor":4046.8564224,"exactScale":{"numerator":"40468564224","denominator":"10000000"},"prefixable":false}],"[L^{-1}]":[{"id":"U014","name":["dioptre","диоптрия"],"symbol":["D","дптр"],"factor":1}],"[T^{-1}]":[{"id":"U015","name":["hertz","герц"],"symbol":["Hz","Гц"],"factor":1,"prefixable":true}],"[M L T^{-2}]":[{"id":"U016","name":["newton","ньютон"],"symbol":["N","Н"],"factor":1,"prefixable":true},{"id":"U033","name":["dyne","дина"],"symbol":["dyn","дин"],"factor":0.00001,"prefixable":false}],"[M L^2 T^{-2}]":[{"id":"U017","name":["joule","джоуль"],"symbol":["J","Дж"],"factor":1,"roles":["energy","work","heat","torque"],"prefixable":true},{"id":"U034","name":["erg","эрг"],"symbol":["erg","эрг"],"factor":1e-7,"prefixable":false,"roles":["energy","work","heat"]}],"[M L^2 T^{-3}]":[{"id":"U018","name":["watt","ватт"],"symbol":["W","Вт"],"factor":1,"prefixable":true}],"[M L^{-1} T^{-2}]":[{"id":"U019","name":["pascal","паскаль"],"symbol":["Pa","Па"],"factor":1,"prefixable":true},{"id":"U035","name":["barye","бария"],"symbol":["Ba","Ба"],"factor":0.1,"prefixable":false},{"id":"U042","name":["bar","бар"],"symbol":["bar","бар"],"factor":100000,"prefixable":false,"display_priority":100,"equivalent_expression":["100 kPa","100 кПа"]}],"[T I]":[{"id":"U020","name":["coulomb","кулон"],"symbol":["C","Кл"],"factor":1,"prefixable":true}],"[M L^2 T^{-3} I^{-1}]":[{"id":"U021","name":["volt","вольт"],"symbol":["V","В"],"factor":1,"prefixable":true}],"[M L^2 T^{-3} I^{-2}]":[{"id":"U022","name":["ohm","ом"],"symbol":["Ω","Ом"],"factor":1,"prefixable":true}],"[M^{-1} L^{-2} T^3 I^2]":[{"id":"U023","name":["siemens","сименс"],"symbol":["S","См"],"factor":1,"prefixable":true}],"[M^{-1} L^{-2} T^4 I^2]":[{"id":"U024","name":["farad","фарад"],"symbol":["F","Ф"],"factor":1,"prefixable":true}],"[M L^2 T^{-2} I^{-2}]":[{"id":"U025","name":["henry","генри"],"symbol":["H","Гн"],"factor":1,"prefixable":true}],"[M L^2 T^{-2} I^{-1}]":[{"id":"U026","name":["weber","вебер"],"symbol":["Wb","Вб"],"factor":1,"prefixable":true}],"[M T^{-2} I^{-1}]":[{"id":"U027","name":["tesla","тесла"],"symbol":["T","Тл"],"factor":1,"prefixable":true}],"[L^3]":[{"id":"U040","name":["cubic metre","кубический метр"],"symbol":["m³","м³"],"factor":1,"prefixable":false},{"id":"U041","name":["litre","литр"],"symbol":["L","л"],"factor":0.001,"prefixable":true,"aliases":["l"],"display_priority":100,"equivalent_expression":["dm³","дм³"]},{"id":"U051","name":["US liquid gallon","галлон США"],"symbol":["gal","гал"],"factor":0.003785411784,"exactScale":{"numerator":"3785411784","denominator":"1000000000000"},"prefixable":false},{"id":"U052","name":["US liquid quart","кварта США"],"symbol":["qt","кварта"],"factor":0.000946352946,"exactScale":{"numerator":"946352946","denominator":"1000000000000"},"prefixable":false},{"id":"U053","name":["US liquid pint","пинта США"],"symbol":["pt","пинта"],"factor":0.000473176473,"exactScale":{"numerator":"473176473","denominator":"1000000000000"},"prefixable":false},{"id":"U054","name":["US customary cup","чашка США"],"symbol":["cup","чашка"],"factor":0.0002365882365,"exactScale":{"numerator":"2365882365","denominator":"10000000000000"},"prefixable":false},{"id":"U055","name":["US fluid ounce","жидкая унция США"],"symbol":["fl oz","жидк унц"],"factor":0.0000295735295625,"exactScale":{"numerator":"295735295625","denominator":"10000000000000000"},"prefixable":false,"aliases":["floz","жунц"]}]},"groups":{"si_coherent":{"name":["SI coherent","когерентные СИ"],"kind":"system","scale_ids":["U001","U002","U004","U005","U006","U007","U008","U011","U012","U013","U014","U015","U016","U017","U018","U019","U020","U021","U022","U023","U024","U025","U026","U027","U040"]},"temperature_scales":{"name":["temperature scales","температурные шкалы"],"kind":"scale_family","scale_ids":["U008","U009","U010"]},"angle":{"name":["angle","угол"],"kind":"role_family","scale_ids":["U002","U003"]},"si_accepted":{"name":["SI accepted","допущенные к СИ"],"kind":"system","scale_ids":["U003","U009","U036","U039","U041","U042"]},"cgs":{"name":["CGS","СГС"],"kind":"system","scale_ids":["U028","U029","U006","U001","U002","U015","U008","U011","U033","U034","U035"],"notes":"Mechanical CGS: cm, g, s; coherent named dyne, erg, barye. Shared dimensionless/angle/frequency scales and K, mol permit thermomechanical calculations. Electromagnetic quantities are outside this group (SI fallback; no CGS-ESU/EMU/Gaussian conversion)."},"natural":{"name":["Natural units (c)","Естественные единицы (c)"],"kind":"system","scale_ids":["U030","U006"],"notes":"Length = light-second, time = second → c = 1 by scale factors. ħ=1 etc. later."},"common_named":{"name":["Common named metric units","Привычные именованные метрические единицы"],"kind":"scale_family","scale_ids":["U036","U037","U038","U039","U041","U042"],"notes":"Prefer named units only for the same dimension, factor and offset. Not a coherent basis; never replace kg/m²/m³/Pa at factor 1. Centner and are are included as common metric units, not classified as coherent SI."},"us_customary":{"name":["US customary","Американские единицы"],"kind":"system","scale_ids":["U043","U044","U045","U046","U047","U048","U049","U050","U051","U052","U053","U054","U055","U006"],"notes":"International inch, foot, yard and mile; avoirdupois mass; acre based on international foot; US liquid volume, not Imperial or dry measures. A family of scales, not a coherent replacement of the SI basis."}}},"inference_catalog":{"schema_version":"1.2.0","id":"math_inference_catalog","description":"Декларативный каталог логических переходов Matchin. Семейство numeric_membership подключено к проверке ОДЗ.","rule_count":61,"expression_semantics":{"metavariables":"x, y, a, b, c, d, l, r, m, n и t — шаблонные операнды, а не конкретные именованные переменные.","log_notation":"log(a; b): a — основание (a > 0, a ≠ 1), b — аргумент (b > 0).","input":"Одна коллекция — предпосылка, установленная в текущем контексте.","output":"Одна коллекция — результат перехода, сохраняющий явное устройство ∧/∨ и группировку.","connection":"implication — вход влечёт выход; equivalence — взаимное следование в одном контексте и при выполненных условиях. Направление фактического применения определяет исполнитель.","parameters":"Явно объявленные внешние операнды, которые связываются до применения правила. Не генерируются произвольно."},"collection_semantics":{"syntax":"Одна строка — дерево логической коллекции. Атомы: отношения =, ≠, \u003c, >, ≤, ≥; принадлежность x ∈ R/Z/Q/N (N — положительные целые). Группировка круглыми скобками.","logical_operators":{"¬":{"priority":50,"arity":1},"∧":{"priority":40,"arity":"variadic"},"⊕":{"priority":30,"arity":2},"∨":{"priority":20,"arity":"variadic"},"⇒":{"priority":10,"arity":2,"associativity":"right"},"⇔":{"priority":5,"arity":2}},"conditions":"null — нет дополнительных условий; строка — единая коллекция, истинность которой необходимо доказать в текущем контексте. Неизвестность не считается доказательством. Исходная ОДЗ и размерностная корректность проверяются отдельно.","definedness":"Определённость всех выражений и подставленных параметров проверяется исполнителем системно, без явного предиката в правилах. Преобразование не должно молча сужать исходную ОДЗ. Выводы понимаются в области действительных скаляров и при совместимых размерностях. Внутри альтернатив условия ветки проверяются до зависимых выражений; локальная ОДЗ ветки не становится глобальным ограничением. Неопределённость вычисления не отождествляется с ложью.","execution_profiles":{"numeric_membership":"Целенаправленный вывод следствий по установленным предпосылкам и условиям. Остальные семейства компилируются."}},"rules":[{"rule_id":"EQ001","family":"equality","mode":"inference","input":"a = b","conditions":null,"output":"b = a","connection":"equivalence"},{"rule_id":"EQ002","family":"equality","mode":"inference","input":"a = b ∧ b = c","conditions":null,"output":"a = c","connection":"implication"},{"rule_id":"EQ003","family":"equality","mode":"inference","input":"a = b ∧ b > c","conditions":null,"output":"a > c","connection":"implication"},{"rule_id":"EQ004","family":"equality","mode":"inference","input":"a = b ∧ b \u003c c","conditions":null,"output":"a \u003c c","connection":"implication"},{"rule_id":"EQ005","family":"equality","mode":"inference","input":"a = b","conditions":null,"output":"a + t = b + t","connection":"equivalence","parameters":["t"]},{"rule_id":"EQ006","family":"equality","mode":"inference","input":"a = b","conditions":"t ≠ 0","output":"a * t = b * t","connection":"equivalence","parameters":["t"]},{"rule_id":"ORD001","family":"order","mode":"inference","input":"a > b ∧ b > c","conditions":null,"output":"a > c","connection":"implication"},{"rule_id":"ORD002","family":"order","mode":"inference","input":"a ≥ b ∧ b ≥ c","conditions":null,"output":"a ≥ c","connection":"implication"},{"rule_id":"ORD003","family":"order","mode":"inference","input":"a > b ∧ b ≥ c","conditions":null,"output":"a > c","connection":"implication"},{"rule_id":"ORD004","family":"order","mode":"inference","input":"a ≥ b ∧ b > c","conditions":null,"output":"a > c","connection":"implication"},{"rule_id":"ORD005","family":"order","mode":"inference","input":"a \u003c b","conditions":null,"output":"b > a","connection":"equivalence"},{"rule_id":"ORD006","family":"order","mode":"inference","input":"a ≤ b","conditions":null,"output":"b ≥ a","connection":"equivalence"},{"rule_id":"ORD007","family":"order","mode":"inference","input":"a ≥ b","conditions":null,"output":"a > b ∨ a = b","connection":"equivalence"},{"rule_id":"ORD008","family":"order","mode":"inference","input":"a ≠ b","conditions":null,"output":"a > b ∨ a \u003c b","connection":"equivalence"},{"rule_id":"ORD009","family":"order","mode":"inference","input":"a > b","conditions":null,"output":"a + t > b + t","connection":"equivalence","parameters":["t"]},{"rule_id":"ORD010","family":"order","mode":"inference","input":"a > b","conditions":"t > 0","output":"a * t > b * t","connection":"equivalence","parameters":["t"]},{"rule_id":"ORD011","family":"order","mode":"inference","input":"a > b","conditions":"t \u003c 0","output":"a * t \u003c b * t","connection":"equivalence","parameters":["t"]},{"rule_id":"NEG001","family":"logic","mode":"inference","input":"¬(a = b)","conditions":null,"output":"a ≠ b","connection":"equivalence"},{"rule_id":"NEG002","family":"logic","mode":"inference","input":"¬(a > b)","conditions":null,"output":"a ≤ b","connection":"equivalence"},{"rule_id":"NEG003","family":"logic","mode":"inference","input":"¬(a ≥ b)","conditions":null,"output":"a \u003c b","connection":"equivalence"},{"rule_id":"POW001","family":"powers","mode":"inference","input":"x ^ 2 = a","conditions":null,"output":"a ≥ 0","connection":"implication"},{"rule_id":"POW002","family":"powers","mode":"inference","input":"x ^ 2 = a","conditions":"a ≥ 0","output":"x = sqrt(a) ∨ x = −sqrt(a)","connection":"equivalence"},{"rule_id":"ABS001","family":"absolute","mode":"inference","input":"|x| = a","conditions":null,"output":"a ≥ 0","connection":"implication"},{"rule_id":"ABS002","family":"absolute","mode":"inference","input":"|x| = a","conditions":"a ≥ 0","output":"x = a ∨ x = −a","connection":"equivalence"},{"rule_id":"LOG001","family":"logarithms","mode":"inference","input":"log(a; x) = y","conditions":"a > 0 ∧ a ≠ 1 ∧ x > 0","output":"a ^ y = x","connection":"equivalence"},{"rule_id":"LOG002","family":"logarithms","mode":"inference","input":"log(a; x) > log(a; y)","conditions":"a > 0 ∧ a ≠ 1 ∧ x > 0 ∧ y > 0","output":"(a > 1 ∧ x > y) ∨ (0 \u003c a ∧ a \u003c 1 ∧ x \u003c y)","connection":"equivalence"},{"rule_id":"LOG003","family":"logarithms","mode":"inference","input":"log(a; x) = log(a; y)","conditions":"a > 0 ∧ a ≠ 1 ∧ x > 0 ∧ y > 0","output":"x = y","connection":"equivalence"},{"rule_id":"NUM001","family":"numeric_membership","mode":"inference","input":"x ∈ N","conditions":null,"output":"x ∈ Z","connection":"implication"},{"rule_id":"NUM002","family":"numeric_membership","mode":"inference","input":"x ∈ Z","conditions":null,"output":"x ∈ Q","connection":"implication"},{"rule_id":"NUM003","family":"numeric_membership","mode":"inference","input":"x ∈ Q","conditions":null,"output":"x ∈ R","connection":"implication"},{"rule_id":"NUM004","family":"numeric_membership","mode":"inference","input":"x ∈ N","conditions":null,"output":"x ≥ 1","connection":"implication"},{"rule_id":"NUM005","family":"numeric_membership","mode":"inference","input":"x ∈ N","conditions":null,"output":"x > 0","connection":"implication"},{"rule_id":"NUM010","family":"numeric_membership","mode":"inference","input":"x ∈ N ∧ y ∈ N","conditions":null,"output":"x + y ∈ N","connection":"implication"},{"rule_id":"NUM011","family":"numeric_membership","mode":"inference","input":"x ∈ N ∧ y ∈ N","conditions":null,"output":"x * y ∈ N","connection":"implication"},{"rule_id":"NUM020","family":"numeric_membership","mode":"inference","input":"x ∈ Z ∧ y ∈ Z","conditions":null,"output":"x + y ∈ Z","connection":"implication"},{"rule_id":"NUM021","family":"numeric_membership","mode":"inference","input":"x ∈ Z ∧ y ∈ Z","conditions":null,"output":"x − y ∈ Z","connection":"implication"},{"rule_id":"NUM022","family":"numeric_membership","mode":"inference","input":"x ∈ Z ∧ y ∈ Z","conditions":null,"output":"x * y ∈ Z","connection":"implication"},{"rule_id":"NUM024","family":"numeric_membership","mode":"inference","input":"x ∈ Z","conditions":null,"output":"−x ∈ Z","connection":"implication"},{"rule_id":"NUM025","family":"numeric_membership","mode":"inference","input":"x ∈ Z","conditions":null,"output":"|x| ∈ Z","connection":"implication"},{"rule_id":"NUM030","family":"numeric_membership","mode":"inference","input":"x ∈ Q ∧ y ∈ Q","conditions":null,"output":"x + y ∈ Q","connection":"implication"},{"rule_id":"NUM031","family":"numeric_membership","mode":"inference","input":"x ∈ Q ∧ y ∈ Q","conditions":null,"output":"x − y ∈ Q","connection":"implication"},{"rule_id":"NUM032","family":"numeric_membership","mode":"inference","input":"x ∈ Q ∧ y ∈ Q","conditions":null,"output":"x * y ∈ Q","connection":"implication"},{"rule_id":"NUM033","family":"numeric_membership","mode":"inference","input":"x ∈ Q ∧ y ∈ Q","conditions":"y ≠ 0","output":"x / y ∈ Q","connection":"implication"},{"rule_id":"NUM034","family":"numeric_membership","mode":"inference","input":"x ∈ Q","conditions":null,"output":"−x ∈ Q","connection":"implication"},{"rule_id":"NUM035","family":"numeric_membership","mode":"inference","input":"x ∈ Q","conditions":null,"output":"|x| ∈ Q","connection":"implication"},{"rule_id":"NUM040","family":"numeric_membership","mode":"inference","input":"x ∈ R ∧ y ∈ R","conditions":null,"output":"x + y ∈ R","connection":"implication"},{"rule_id":"NUM041","family":"numeric_membership","mode":"inference","input":"x ∈ R ∧ y ∈ R","conditions":null,"output":"x − y ∈ R","connection":"implication"},{"rule_id":"NUM042","family":"numeric_membership","mode":"inference","input":"x ∈ R ∧ y ∈ R","conditions":null,"output":"x * y ∈ R","connection":"implication"},{"rule_id":"NUM043","family":"numeric_membership","mode":"inference","input":"x ∈ R ∧ y ∈ R","conditions":"y ≠ 0","output":"x / y ∈ R","connection":"implication"},{"rule_id":"NUM044","family":"numeric_membership","mode":"inference","input":"x ∈ R","conditions":null,"output":"−x ∈ R","connection":"implication"},{"rule_id":"NUM045","family":"numeric_membership","mode":"inference","input":"x ∈ R","conditions":null,"output":"|x| ∈ R","connection":"implication"},{"rule_id":"NUM050","family":"numeric_membership","mode":"inference","input":"x ∈ N ∧ n ∈ N","conditions":null,"output":"x ^ n ∈ N","connection":"implication"},{"rule_id":"NUM051","family":"numeric_membership","mode":"inference","input":"x ∈ Z ∧ n ∈ N","conditions":null,"output":"x ^ n ∈ Z","connection":"implication"},{"rule_id":"NUM052","family":"numeric_membership","mode":"inference","input":"x ∈ Q ∧ n ∈ N","conditions":null,"output":"x ^ n ∈ Q","connection":"implication"},{"rule_id":"NUM053","family":"numeric_membership","mode":"inference","input":"x ∈ Q ∧ n ∈ Z","conditions":"x ≠ 0","output":"x ^ n ∈ Q","connection":"implication"},{"rule_id":"NUM054","family":"numeric_membership","mode":"inference","input":"x ∈ R ∧ n ∈ N","conditions":null,"output":"x ^ n ∈ R","connection":"implication"},{"rule_id":"NUM055","family":"numeric_membership","mode":"inference","input":"x ∈ R ∧ n ∈ Z","conditions":"x ≠ 0","output":"x ^ n ∈ R","connection":"implication"},{"rule_id":"NUM056","family":"numeric_membership","mode":"inference","input":"x ≠ 0 ∧ n ∈ Z","conditions":null,"output":"x ^ n ≠ 0","connection":"implication"},{"rule_id":"NUM057","family":"numeric_membership","mode":"inference","input":"x ∈ R","conditions":"x ≠ 0","output":"x ^ 0 ∈ N","connection":"implication"},{"rule_id":"NUM058","family":"numeric_membership","mode":"inference","input":"x ∈ N ∧ n ∈ Z","conditions":"n ≥ 0","output":"x ^ n ∈ N","connection":"implication"},{"rule_id":"NUM059","family":"numeric_membership","mode":"inference","input":"x ∈ Z ∧ n ∈ Z","conditions":"n ≥ 0 ∧ x ≠ 0","output":"x ^ n ∈ Z","connection":"implication"}]}};
  const DIMENSION_BASIS=Object.freeze(['M','L','T','I','Θ','N','J']);
  const copy=value=>structuredClone(value);
  function freeze(value){if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;}
  const rational=matchinRationals.rationalWithZeroError(()=>Error('Нулевой знаменатель'));
  const rat=value=>{const [n,d='1']=String(value).split('/');return rational(BigInt(n),BigInt(d));};
  const serialized=r=>r.d===1n?(r.n>=-9007199254740991n&&r.n<=9007199254740991n?Number(r.n):String(r.n)):r.n+'/'+r.d;
  const zero=()=>DIMENSION_BASIS.map(()=>0);
  const addVector=(a,b,sign=1)=>a.map((x,i)=>{const p=rat(x),q=rat(b[i]);return serialized(rational(p.n*q.d+BigInt(sign)*q.n*p.d,p.d*q.d));});
  const scaleVector=(a,power)=>a.map(x=>{const r=rat(x);return serialized(rational(r.n*power.n,r.d*power.d));});
  const sameVector=(a,b)=>!!a&&!!b&&a.every((x,i)=>String(x)===String(b[i]));
  const dimensionless=a=>sameVector(a,zero());
  function parseDimension(text){
    if(typeof text!=='string'||!/^\[.*\]$/u.test(text))throw Error('Некорректная размерность реестра');
    const body=text.slice(1,-1).trim(),out=zero();if(body==='1')return freeze(out);
    if(!body)throw Error('Пустая размерность реестра');const seen=new Set();
    for(const part of body.split(/\s+/u)){
      const match=/^(M|L|T|I|Θ|N|J)(?:\^(?:\{([+-]?\d+)\}|([+-]?\d+)))?$/u.exec(part);
      if(!match||seen.has(match[1]))throw Error('Неизвестная компонента размерности: '+part);
      const p=Number(match[2]??match[3]??1);if(!Number.isSafeInteger(p)||Math.abs(p)>10000)throw Error('Показатель размерности вне пределов');
      seen.add(match[1]);out[DIMENSION_BASIS.indexOf(match[1])]=p;
    }
    return freeze(out);
  }
  const formatDimension=v=>'['+(v.map((p,i)=>String(p)==='0'?'':DIMENSION_BASIS[i]+(String(p)==='1'?'':'^{'+p+'}')).filter(Boolean).join(' ')||'1')+']';
  const subdigits={'₀':'0','₁':'1','₂':'2','₃':'3','₄':'4','₅':'5','₆':'6','₇':'7','₈':'8','₉':'9'};
  const canonicalSymbol=s=>String(s).normalize('NFC').replace(/[₀-₉]+/gu,s=>'_'+Array.from(s,c=>subdigits[c]).join(''));
  const quantitySymbol=s=>canonicalSymbol(s).split('_',1)[0];
  const localized=(value,language=1)=>Array.isArray(value)?value[language]??value[0]??'':String(value??'');
  const russianUnitSymbol=values=>typeof values?.[1]==='string'?values[1].replace(/^°C$/u,'°С').replace(/^°F$/u,'°Ф'):'';
  const quantityKey=(qid,u)=>'quantity:'+JSON.stringify([qid,u.name_id,u.role]);
  // Physical coefficient registry: index only, never an independent proof.
  function compileCoefficientIndex(raw){
    const data=raw.physi_coefficients,formulas=raw.physi_formulas,ast=raw.AST;
    if(!data?.coefficients||!Array.isArray(formulas?.formulas)||!ast?.schemes)throw Error('Не загружен коэффициентный реестр fis_data');
    const known=new Set(formulas.formulas.map(f=>f.law_id)),byLaw=new Map(),byCoefficient=new Map(),expressions=new Map();let count=0;
    for(const [coefficient,group] of Object.entries(data.coefficients)){
      if(!Array.isArray(group?.numerators)||!Array.isArray(group?.denominators)||group.numerators.length!==group.denominators.length)throw Error('Некорректная группа коэффициентов: '+coefficient);
      module_registry_expansion.validate(group.expression);expressions.set(coefficient,freeze(copy(group.expression)));
      const members=[];
      for(let i=0;i<group.numerators.length;i++){
        const numerator=group.numerators[i],denominator=group.denominators[i],match=/^(P[0-9]+)#(?:defined|expr|lhs|rhs)$/.exec(numerator);
        if(!match||!known.has(match[1])||byLaw.has(match[1])||typeof denominator!=='string'||!denominator)throw Error('Неизвестная или повторная формула коэффициента: '+numerator);
        const row=Object.freeze({law_id:match[1],coefficient,numerator,denominator});
        byLaw.set(match[1],row);members.push(row);count++;
      }
      byCoefficient.set(coefficient,Object.freeze(members));
    }
    if(count!==formulas.formulas.length||count!==data.entries_count)throw Error('Реестр коэффициентов не покрывает все зарегистрированные формулы');
    return Object.freeze({source_version:data.schema_version,entries_count:count,groups_count:byCoefficient.size,byLaw,byCoefficient,expressions,lawExpressions:compileLawExpressions(raw),denotations:formulas.denotations,formulas:formulas.formulas,schemas:ast});
  }
  // Adapt declarative AST schemes once, without evaluating any mathematics.
  // Nested laws remain references for the shared recursive interpreter.
  function compileLawExpressions(raw){
    const templates=new Map(),schemas=raw.AST;
    const integer=n=>['integer',String(n)],one=integer(1),two=integer(2),
      fold=(op,args)=>args.reduce((a,b)=>[op,a,b]);
    function binding(value,depth=0){
      if(!value||depth>64)throw Error('Некорректная привязка физического закона');
      if(Object.hasOwn(value,'num')){
        if(!Number.isSafeInteger(value.num))throw Error('Число закона должно быть точным целым');return integer(value.num);
      }
      if(value.quantity){
        if(value.quantity==='M009')return ['*',two,['parameter','M001.pi']];
        return ['parameter',value.quantity+'.'+(value.quantity==='M001'?'pi':value.role)];
      }
      if(value.law)return ['ref','law',value.law];
      const alias=schemas.aliases?.[value.structure_ref]||{},scheme=alias.scheme||value.structure_ref,spec=schemas.schemes[scheme];
      if(!spec)throw Error('Неизвестная AST-схема закона '+value.structure_ref);
      const arity=alias.arity||spec.fixed_arity||Math.max(...Object.keys(value.bindings||{}).map(s=>Number(s.slice(1))-1));
      if(!Number.isSafeInteger(arity)||arity<1||arity>32)throw Error('Некорректное число операндов закона');
      const args=Array.from({length:arity},(_,i)=>binding(value.bindings?.['O'+(i+2)],depth+1));
      switch(scheme){
        case 'product':return fold('*',args);
        case 'ratio':return ['/',...args];
        case 'sum':return fold('+',args);
        case 'reciprocal_sum':return fold('+',args.map(a=>['/',one,a]));
        case 'unary_neg':return ['neg',args[0]];
        case 'unary_inv':return ['/',one,args[0]];
        case 'unary_sqrt':return ['^',args[0],['/',one,two]];
        case 'square':return ['^',args[0],two];
        case 'power':return ['^',...args];
        case 'unary_sin':return ['call','sin',args[0]];
        case 'unary_cos':return ['call','cos',args[0]];
        case 'unary_delta':return ['call','Delta',args[0]];
        default:throw Error('Не поддержана AST-схема закона '+scheme);
      }
    }
    for(const law of raw.physi_formulas.formulas)if(law.kind!=='equation'){
      const expression=binding({structure_ref:law.structure_ref,bindings:law.bindings});module_registry_expansion.validate(expression);templates.set(law.law_id,freeze(expression));
    }
    return templates;
  }

  function buildCatalogue(bundle,source=SOURCE){
    if(!bundle?.physi_quant?.quantities||!(bundle?.usages?.usages||bundle?.usages?.symbols)||!bundle?.units?.units||!Array.isArray(bundle.units.prefixes)||!bundle?.domains?.domains||!bundle?.quantity_constraints?.ranges||!bundle?.quantity_constraints?.roles)throw Error('Ожидаются пять файлов Fis_data');
    const hydrated=hydratePhysicalRegistry(bundle.physi_quant,bundle.usages,bundle.content_policy,bundle.units);
    const raw=freeze(copy({...bundle,physi_quant:hydrated.quants,usages:hydrated.usage})),byQuantity=new Map(),quantityGroups=new Map(),usages=[],symbols=new Map(),scales=new Map(),unitSymbols=new Map();
    for(const prefix of raw.units.prefixes)if(!Array.isArray(prefix.symbol)||!prefix.symbol.length||prefix.symbol.some(s=>typeof s!=='string'||!s)||!Array.isArray(prefix.name)||!Number.isFinite(prefix.factor)||prefix.factor<=0)throw Error('Некорректная приставка');
    const domainMap=new Map(Object.entries(raw.domains.domains));
    const lineage=id=>{
      const path=[],seen=new Set();let current=id;
      while(current!==null){
        if(seen.has(current)||!domainMap.has(current))throw Error('Некорректная иерархия разделов: '+id);
        seen.add(current);path.unshift(current);const row=domainMap.get(current);
        if(!Array.isArray(row.name)||row.name.some(s=>typeof s!=='string')||!(row.parent===null||typeof row.parent==='string'))throw Error('Некорректный раздел '+current);
        current=row.parent;
      }
      return path;
    };
    const domainRecords=[...domainMap].map(([id,row])=>({id,name:row.name,parent:row.parent,children:[...domainMap].filter(([,child])=>child.parent===id).map(([key])=>key),path:lineage(id)}));
    const domainScore=(record,context={})=>{
      const selected=(context.domains||[]).filter(id=>domainMap.has(id));if(!selected.length)return 0;
      // The parent mathematics also contains geometry. In the combined
      // arithmetic/algebra view only direct mathematics usages are common.
      if(context.role==='arithmetic-algebra')return record.domains.some(key=>selected.includes(key))?3:0;
      const specific=selected.some(id=>(record.domains||[]).some(key=>lineage(key).includes(id)));
      if(specific)return 3;
      return selected.some(id=>!lineage(id).includes('mathematics'))&&record.domains?.includes('general')?1:0;
    };
    const index=(map,key,value)=>{const k=canonicalSymbol(key),rows=map.get(k)||[];if(!rows.some(row=>row.key===value.key))rows.push(value);map.set(k,rows);};
    function visit(value,path=[]){
      if(Array.isArray(value)){for(const row of value)visit(row,path);return;}
      if(!value||typeof value!=='object')throw Error('Некорректная группа физических величин');
      if(Object.hasOwn(value,'id')){
        if(typeof value.id!=='string'||byQuantity.has(value.id)||!Array.isArray(value.math_kind)||typeof value.math_kind[0]!=='string')throw Error('Некорректный или повторный quantity_id');
        parseDimension(value.dimension);
        if(value.coefficient_value){
          module_registry_expansion.validate(value.coefficient_value.expression);
          if(value.coefficient_value.unit_system!=='SI'||typeof value.coefficient_value.exact!=='boolean'||!value.coefficient_value.source?.edition)throw Error('Некорректное численное значение '+value.id);
        }
        byQuantity.set(value.id,value);quantityGroups.set(value.id,path);return;
      }
      for(const [key,child] of Object.entries(value))visit(child,[...path,key]);
    }
    visit(raw.physi_quant.quantities);
    const constraintKinds=new Set(['unrestricted','nonnegative','positive','positive_zero_limit','integer_nonnegative','integer','not_orderable']),ranges=new Map();
    for(const [kind,ids] of Object.entries(raw.quantity_constraints.ranges)){
      if(!constraintKinds.has(kind)||!Array.isArray(ids))throw Error('Неизвестный диапазон величин '+kind);
      for(const id of ids){if(!byQuantity.has(id)||ranges.has(id))throw Error('Некорректное ограничение '+id);ranges.set(id,kind);}
    }
    for(const [id,roles] of Object.entries(raw.quantity_constraints.roles)){
      if(!byQuantity.has(id)||!roles||typeof roles!=='object'||Array.isArray(roles))throw Error('Неизвестная величина ограничения '+id);
      for(const [role,kind] of Object.entries(roles))if(!constraintKinds.has(kind)||!raw.usages.usages[id]?.some(u=>u.role===role))throw Error('Неизвестная роль ограничения '+id+'/'+role);
    }
    const constraintFor=(id,role)=>{const override=raw.quantity_constraints.roles[id]?.[role],kind=override||ranges.get(id);return kind?{kind,quantity_id:id,role,role_override:!!override,zero_limit:kind==='positive_zero_limit',caveat:raw.quantity_constraints.caveats?.[id]||'',source:{...source,path:source.files.quantity_constraints}}:null;};
    const normalizedNotation=raw.usages.notation?.schema_version==='2.0.0';
    const notationSpelling=s=>canonicalSymbol(s).replace(/_\[([^,\[\]]+)\]$/u,'_$1');
    const usageKeys=new Set();
    for(const [qid,rows] of Object.entries(raw.usages.usages)){
      const q=byQuantity.get(qid);if(!q||!Array.isArray(rows))throw Error('Употребление с неизвестным quantity_id: '+qid);
      for(const u of rows){
        if(typeof u.symbol!=='string'||!u.symbol||typeof u.name_id!=='string'||typeof u.role!=='string'||!Array.isArray(u.name)||!Array.isArray(u.domains)||u.domains.some(id=>!domainMap.has(id)))throw Error('Некорректное употребление '+qid);
        if(normalizedNotation&&!['fixed','compositional'].includes(u.notation_kind))throw Error('Некорректный тип обозначения '+u.name_id);
        const key=quantityKey(qid,u);if(usageKeys.has(key))throw Error('Повторный ключ употребления '+key);usageKeys.add(key);
        if(u.coefficient_value)module_registry_expansion.validate(u.coefficient_value.expression);
        const coefficient_value=u.coefficient_value||q.coefficient_value||null;
        // Mathematical constants in the registry have value/exact rather than
        // a dimensional coefficient expression. Keep estimates out of exact algebra.
        const registeredValue=!coefficient_value&&q.value!=null&&quantityGroups.get(qid).includes('математическая константа')
          ?{value:q.value,exact:q.exact,kind:q.math_kind[0]}:null;
        const record=freeze({kind:'quantity',key,coefficient_value,registeredValue,quantity_id:qid,name_id:u.name_id,role:u.role,symbol:u.symbol,name:u.name,domains:u.domains,notation_kind:normalizedNotation?u.notation_kind:null,aliases:u.aliases||[],
          dimension:q.dimension,dimension_vector:parseDimension(q.dimension),math_kind:q.math_kind,constraint:constraintFor(qid,u.role),quantity_group:quantityGroups.get(qid),notes:u.notes||'',source});
        usages.push(record);for(const token of new Set([u.symbol,...(u.aliases||[])].map(quantitySymbol)))index(symbols,token,record);
      }
    }
    for(const qid of byQuantity.keys())if(!Object.hasOwn(raw.usages.usages,qid))throw Error('Нет употреблений для '+qid);
    for(const [dimension,rows] of Object.entries(raw.units.units)){
      parseDimension(dimension);if(!Array.isArray(rows))throw Error('Некорректная группа единиц');
      for(const row of rows){if(typeof row.id!=='string'||scales.has(row.id)||!Number.isFinite(row.factor)||row.factor<=0||!Number.isFinite(row.offset??0))throw Error('Некорректная шкала единиц');scales.set(row.id,{row,dimension});}
    }
    function scaleLabels(id,seen=new Set()){
      if(seen.has(id))throw Error('Цикл составных шкал');const entry=scales.get(id);if(!entry)throw Error('Неизвестная составная шкала '+id);
      const row=entry.row;if(row.symbol){if(!Array.isArray(row.symbol)||!Array.isArray(row.name))throw Error('Некорректная подпись единицы');return {symbols:row.symbol,names:row.name};}
      const composition=row.composed,prefix=raw.units.prefixes.find(p=>p.factor===composition?.prefix_factor);
      if(!composition||!prefix||scales.get(composition.scale_id)?.dimension!==entry.dimension)throw Error('Неизвестная приставка или размерность составной шкалы');
      const root=scaleLabels(composition.scale_id,new Set([...seen,id]));
      return {symbols:root.symbols.map((s,i)=>localized(prefix.symbol,i)+s),names:root.names.map((s,i)=>localized(prefix.name,i)+s)};
    }
    const units=[];
    for(const [id,{row,dimension}] of scales){
      const labels=scaleLabels(id),symbol=russianUnitSymbol(labels.symbols);
      if(!symbol)throw Error('У единицы отсутствует русское обозначение: '+id);
      const record=freeze({kind:'unit',key:'unit:'+id,unit_id:id,symbols:[symbol],name:labels.names,dimension,dimension_vector:parseDimension(dimension),
        math_kind:['scalar','скаляр'],roles:row.roles||[],factor:row.factor,offset:row.offset??0,composed:row.composed||null,prefixable:!!row.prefixable,source});
      units.push(record);index(unitSymbols,symbol,record);
    }
    const prefixed=new Map();
    const lookupUnit=spelling=>{
      const normalized=canonicalSymbol(spelling),direct=unitSymbols.get(normalized);if(direct?.length)return direct.slice();
      if(prefixed.has(normalized))return prefixed.get(normalized).slice();const found=[];
      for(const unit of units.filter(u=>u.prefixable))for(const prefix of raw.units.prefixes){
        if(!Array.isArray(prefix.symbol)||!Number.isFinite(prefix.factor)||prefix.factor<=0)throw Error('Некорректная приставка');
        if(unit.symbols.some(s=>canonicalSymbol(russianUnitSymbol(prefix.symbol)+s)===normalized)){
          const record=freeze({...unit,key:'unit:'+unit.unit_id+':prefix:'+prefix.factor,prefix_factor:prefix.factor,
            symbols:unit.symbols.map(s=>russianUnitSymbol(prefix.symbol)+s),name:unit.name.map((s,i)=>localized(prefix.name,i)+s),
            // Keep factors separate: an SI converter, not the semantic checker,
            // decides exact arithmetic and the binding of a scale to a power.
            conversion_factors:[prefix.factor,unit.factor]});
          if(!found.some(r=>r.key===record.key))found.push(record);
        }
      }
      prefixed.set(normalized,freeze(found));return found.slice();
    };
    const rank=(rows,context={})=>rows.slice().sort((a,b)=>{
      const score=x=>(context.role&&x.role===context.role?10:0)+domainScore(x,context);
      return score(b)-score(a); // Never discard ambiguous or out-of-section alternatives.
    });
    const measurements=measurementProfile(raw.units,units,source);
    const math=compileMathCatalogue({constraints:raw.constraints,transformations_catalog:expandMathLaws(raw.transformations_catalog,raw.content_policy,'transforms'),inference_catalog:expandMathLaws(raw.inference_catalog,raw.content_policy,'inference')},source);
    const coefficientIndex=compileCoefficientIndex(raw);
    // Expose reference forms without assigning them proof rules or inferred conditions.
    const physicalCatalogue=hydrateFormulaCatalog(expandLawFormulas(raw.physical_catalog,raw.usages,raw.domains,raw.physi_quant,raw.content_policy),raw.usages);
    const physicalLaws=physicalCatalogue?.formulas||[];
    if(raw.physical_catalog){
      if(!Array.isArray(physicalCatalogue.formulas)||physicalLaws.length!==physicalCatalogue.formula_count)throw Error('Incomplete physical catalogue');
      for(const law of physicalLaws){
        for(const form of [law,...(law.forms?.variants||[])]){
          for(const c of form.components||[])if(!byQuantity.has(c.ref_id))throw Error(law.law_id+' / '+c.ref_id);
        }
      }
    }
    return freeze({source,math,measurements,coefficientIndex,physicalLaws,applicability:raw.applicability?.records||[],proofInputs:{source,bundle:physicalCatalogue?{...raw,physical_catalog:physicalCatalogue}:raw},versions:{physi_quant:raw.physi_quant.meta?.version,usages:raw.usages.meta?.version,units:raw.units.meta?.version,domains:raw.domains.meta?.version,quantity_constraints:raw.quantity_constraints.meta?.version,constraints:raw.constraints.meta?.version,transformations_catalog:raw.transformations_catalog.schema_version,inference_catalog:raw.inference_catalog?.schema_version},
      quantities:Array.from(byQuantity.values()),usages,units,indexSemantics:raw.usages.notation?.index_semantics||{},counts:{quantities:byQuantity.size,usages:usages.length,units:units.length},
      domains:domainRecords.map(d=>d.id),domainRecords,domainScore,lookupSymbol:(symbol,context)=>rank((symbols.get(quantitySymbol(symbol))||[]).filter(r=>r.notation_kind!=='fixed'||[r.symbol,...r.aliases].some(s=>notationSpelling(s)===notationSpelling(symbol))),context),lookupUnit});
  }
  // Compile the editor's recognition tables from the same canonical units.json.
  // Only grammar and numeric conversion code remain in the downloaded HTML.
  function decimalText(value){
    const text=String(value);if(!/[eE]/.test(text))return text;
    const [mantissa,exponent]=text.toLowerCase().split('e'),negative=mantissa.startsWith('-'),unsigned=mantissa.replace(/^[+-]/,''),parts=unsigned.split('.'),digits=parts.join(''),point=parts[0].length+Number(exponent);
    return (negative?'-':'')+(point<=0?'0.'+'0'.repeat(-point)+digits:point>=digits.length?digits+'0'.repeat(point-digits.length):digits.slice(0,point)+'.'+digits.slice(point));
  }
  // Preserve exact reciprocals for powers-of-ten scales (e.g. dyne).
  function inverseScaleText(scale,factor){
    const small=/^0\.(0*)1$/.exec(scale),large=/^1(0*)$/.exec(scale);
    if(small)return '1'+'0'.repeat(small[1].length+1);
    if(large)return large[1].length?'0.'+'0'.repeat(large[1].length-1)+'1':'1';
    return decimalText(1/factor);
  }
  function measurementProfile(raw,records,source){
    const coherent=new Map();
    for(const row of records)if(row.factor===1&&!row.offset&&!coherent.has(row.dimension))coherent.set(row.dimension,row);
    const prefixes=raw.prefixes.map(p=>({id:p.name[0],name:localized(p.name),symbols:[russianUnitSymbol(p.symbol)],power:Math.round(Math.log10(p.factor))}));
    const units=[],transforms=[];
    for(const row of records){
      const base=coherent.get(row.dimension);if(!base)throw Error('Не задана согласованная шкала для '+row.dimension);
      const scale=decimalText(row.factor),offset=decimalText(row.offset),transformId=row.unit_id===base.unit_id?null:row.unit_id;
      units.push({id:row.unit_id,baseId:base.unit_id,transformId,name:localized(row.name),symbol:localized(row.symbols),symbols:[...new Set(row.symbols)],dimension:row.dimension,prefixes:row.prefixable?prefixes.map(p=>p.id):[],scale,offset});
      if(transformId)transforms.push({id:transformId,name:localized(row.name),symbols:[...new Set(row.symbols)],unit:base.unit_id,scale,offset,inverseScale:inverseScaleText(scale,row.factor),inverseOffset:decimalText(-row.offset/row.factor),inverseSymbol:localized(row.symbols)});
    }
    return {source,units,prefixes,transforms};
  }
  const validRef=value=>typeof value==='string'&&value.length>0&&value.length<=200&&/^[A-Za-z0-9._\/-]+$/.test(value);
  const requestedRef=()=>{const value=globalThis.location?new URLSearchParams(globalThis.location.search).get('ref'):null;return validRef(value)?value:SOURCE.ref;};
  function createStore({fetcher=(...args)=>globalThis.fetch(...args),source=SOURCE,timeoutMs=15000,live=false,local=false,ref=source.ref,bundled=null}={}){
    let catalogue=null,status='idle',error=null,pending=null,converter=null,currentSource=source,loadedAt=null;const listeners=new Set();
    const notify=()=>{for(const callback of listeners){try{callback();}catch(e){console.warn('Registry view:',e.message);}}};
    const store={get source(){return currentSource;},get ref(){return ref;},get loadedAt(){return loadedAt;},get catalogue(){return catalogue;},get status(){return status;},get error(){return error;},
      subscribe(callback){listeners.add(callback);return ()=>listeners.delete(callback);},
      installProofInputs({bundle,source}){
        catalogue=buildCatalogue(bundle,source);currentSource=source;status='ready';error=null;notify();
      },
      load(){
        if(pending)return pending;status='loading';error=null;notify();
        pending=(async()=>{
          const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
          try{
            await Promise.resolve();if(!validRef(ref))throw Error('Некорректная ветка GitHub');
            if(live&&source===SOURCE&&!catalogue){
              catalogue=buildCatalogue(bundledV484,SOURCE);
              currentSource=SOURCE;
              loadedAt=new Date().toISOString();
            }
            let revision=source.revision;
            if(!live&&source===SOURCE&&packedRevision)revision=packedRevision;
            else if(local)revision="local";
            else if(live){
              if(/^[0-9a-f]{40}$/i.test(ref))revision=ref;
              else{const response=await fetcher('https://api.github.com/repos/'+source.repository+'/commits/'+encodeURIComponent(ref),{cache:'no-cache',headers:{Accept:'application/vnd.github+json'},signal:controller.signal});if(!response.ok)throw Error('GitHub '+ref+' → HTTP '+response.status);revision=(await response.json()).sha;}
              if(typeof revision!=='string'||!/^[0-9a-f]{40}$/i.test(revision))throw Error('GitHub не вернул ревизию ветки');
            }
            const knownBundle=bundled||(source===SOURCE?bundledV484:{});
            const shared=(live||packedRevision)&&source===SOURCE?SCHOOL_FILES:{};
            const files=Object.entries({...source.files,...shared});
            const current=name=>(live||packedRevision)&&(Object.hasOwn(MATH_FILES,name)||Object.hasOwn(shared,name));
            const fileRevisions=Object.fromEntries(files.map(([name])=>[name,
              current(name)?revision:source.fileRevisions?.[name]||revision]));
            const attempt=freeze({...source,ref,revision,fileRevisions});
            const rows=await Promise.all(files.map(async([name,path])=>{
              if(knownBundle[name]&&(!live||!current(name)))return [name,knownBundle[name]];
              const url=local?'../'+path:'https://raw.githubusercontent.com/'+source.repository+'/'+fileRevisions[name]+'/'+path;
              let response=await fetcher(url,{cache:'no-cache',signal:controller.signal});
              const oldPath=name==='physical_catalog'?'Fis_data/physi_formulas.catalog.json':SOURCE.files[name];
              if(response.status===404&&live&&oldPath&&path!==oldPath){
                const legacy=local?'../'+oldPath:'https://raw.githubusercontent.com/'+source.repository+'/'+fileRevisions[name]+'/'+oldPath;
                response=await fetcher(legacy,{cache:'no-cache',signal:controller.signal});
              }
              if(response.status===404&&['inference_catalog','content_policy'].includes(name))return [name,null];
              if(!response.ok)throw Error(path+' → HTTP '+response.status);
              return [name,await response.json()];
            }));
            const next=buildCatalogue(Object.fromEntries(rows),attempt);catalogue=next;currentSource=attempt;loadedAt=new Date().toISOString();status='ready';return next;
          }catch(e){error=e.name==='AbortError'?'Истекло время загрузки реестров':String(e.message||e);status=catalogue?'stale':'error';return null;}
          finally{clearTimeout(timer);pending=null;notify();}
        })();return pending;
      },
      installSIConverter(fn){if(fn!==null&&typeof fn!=='function')throw Error('Преобразователь СИ должен быть функцией');converter=fn;},
      async convertToSI(request){const descriptor=freeze(copy(request));if(!converter)return {status:'not-connected',request:descriptor};return {status:'converted',result:copy(await converter(descriptor))};}
    };return store;
  }
  const packedRevision=null;
  const explicitRef=validRef(new URLSearchParams(location.search).get('ref'));
  const local=!explicitRef && /^https?:$/.test(location.protocol) &&
    !!globalThis.document?.querySelector('#task-catalog[data-src]');
  const defaultStore=createStore({live:local||explicitRef,local,ref:local?'main':requestedRef()});
  const baseFunctions=module_units.catalogue.names.functions.slice();
  defaultStore.subscribe(()=>{
    const profile=defaultStore.catalogue?.measurements;if(!['ready','stale'].includes(defaultStore.status)||!profile)return;
    for(const key of ['units','prefixes','transforms'])module_units.catalogue[key]=profile[key];
    module_units.catalogue.source=profile.source;
    module_units.catalogue.names.functions=[...new Set([...baseFunctions,...defaultStore.catalogue.math.functions])];
    module_units.catalogue.names.callRequired=[...new Set([...module_units.catalogue.names.callRequired,...defaultStore.catalogue.math.functions])];
  });
  function providerFor(store){return freeze({id:'fis_data',get source(){return store.source;},
    lookupSymbol:(symbol,context)=>store.catalogue?.lookupSymbol(symbol,context)||[],lookupUnit:symbol=>store.catalogue?.lookupUnit(symbol)||[],
    createSession:()=>createSession(store),conversionRequest:(unit,power='1')=>freeze({source:store.source,unit:copy(unit),power:String(power),
      order:'source-scale-and-offset-before-outer-quantity-power',affine:!!unit.offset,requiresExplicitAffineScope:!!unit.offset&&String(power)!=='1'})});}
  const defaultProvider=providerFor(defaultStore);
  function register(registry,store=defaultStore){registry.semanticProviders={...registry.semanticProviders,fis_data:store===defaultStore?defaultProvider:providerFor(store)};return registry;}
  function variableSymbol(n){
    const base=n.children?.find(c=>c.kind==='variable_base')?.value;if(base==null)return null;
    const items=n.children.find(c=>c.kind==='index_list')?.items||[];
    return items.length===0?base:items.length===1?base+'_'+items[0].value:base+'_['+items.map(i=>i.value).join(',')+']';
  }
  const variableBase=n=>n.children?.find(c=>c.kind==='variable_base')?.value??null;
  function compoundSymbol(n){
    if(n.kind==='variable')return variableSymbol(n);
    if(n.kind==='number'&&n.children?.length===1&&n.children[0].kind==='integer')return n.children[0].value;
    if(n.kind==='binod'&&n.implicit&&n.operator==='*'&&n.children?.length===2){const a=compoundSymbol(n.children[0]),b=compoundSymbol(n.children[1]);if(a&&b&&a.length+b.length<=128)return a+b;}
    return null;
  }
  function compoundBase(n){
    if(n.kind==='variable')return variableBase(n);
    if(n.kind==='number'&&n.children?.length===1&&n.children[0].kind==='integer')return n.children[0].value;
    if(n.kind==='binod'&&n.implicit&&n.operator==='*'&&n.children?.length===2){const a=compoundBase(n.children[0]),b=compoundBase(n.children[1]);if(a&&b&&a.length+b.length<=128)return a+b;}
    return null;
  }
  function literal(n){
    if(!n)return null;
    if(n.kind==='expression'&&n.children?.length===1)return literal(n.children[0]);
    if(n.kind==='integer'&&/^\d{1,64}$/u.test(n.value))return rational(BigInt(n.value));
    if(n.kind==='number'){
      const a=n.children?.find(c=>c.kind==='integer'),b=n.children?.find(c=>c.kind==='fractional');
      if(!a||b?.children?.length||!/^\d{1,64}$/u.test(a.value)||(b&&!/^\d{1,64}$/u.test(b.value)))return null;
      return rational(BigInt(a.value+(b?.value||'')),10n**BigInt(b?.value?.length||0));
    }
    if(n.kind==='unod'&&['+','-','−'].includes(n.operator)){const r=literal(n.children?.[0]);return r?rational((n.operator==='+'?1n:-1n)*r.n,r.d):null;}
    if(n.kind==='binod'&&n.operator==='/'){const a=literal(n.children?.[0]),b=literal(n.children?.[1]);return a&&b&&b.n?rational(a.n*b.d,a.d*b.n):null;}
    return null;
  }
  // Descendant matching comes from domains.json, without a second hierarchy.
  const contextDomains=domain=>domain?[domain]:[];
  function createSession(store=defaultStore,selections=null){
    let bindings=new Map(),remembered=new Map(),context={domains:[]},contextRevision=0;
    let educational=false;
    function restoreSelections(state){
      bindings=new Map(state.bindings);remembered=new Map(state.remembered);
      educational=!!state.educational;
      context=state.context;contextRevision=state.contextRevision;
    }
    if(selections)restoreSelections(selections);
    const contextKey=()=>JSON.stringify(context);
    function inspect(tree,measurements){
      const catalogue=store.catalogue,out=[];
      const visit=n=>{
        if(!n)return;let symbol=null,kind=null,quantity_symbol=null;
        if(n.kind==='variable'&&(measurements?.names||module_units.catalogue.names).callRequired?.includes(variableBase(n)))return;
        if(n.kind==='variable'){symbol=variableSymbol(n);quantity_symbol=variableBase(n);kind='variable';}
        else if(n.kind==='dimension_unit'){symbol=n.value;quantity_symbol=symbol;kind='existing-unit';}
        else if(n.kind==='binod'&&n.implicit){symbol=compoundSymbol(n);quantity_symbol=compoundBase(n);kind='compound';}
        if(symbol){
          let quantities=kind==='existing-unit'?[]:catalogue?.lookupSymbol(symbol,context)||[],units=catalogue?.lookupUnit(kind==='existing-unit'?symbol:quantity_symbol)||[];
          if(kind==='existing-unit'&&!units.length){
            const registration=n.registration,transform=measurements?.transforms?.find(t=>t.id===registration?.transformId);
            if(transform)units=transform.symbols.flatMap(s=>catalogue?.lookupUnit(s)||[]);
            else{
              const base=measurements?.units?.find(u=>u.id===registration?.unitId),prefix=measurements?.prefixes?.find(p=>p.id===registration?.prefixId);
              const spellings=base?.symbols?.flatMap(s=>prefix?prefix.symbols.map(p=>p+s):[s])||[];
              units=spellings.flatMap(s=>catalogue?.lookupUnit(s)||[]);
            }
            units=units.filter((u,i,all)=>all.findIndex(v=>v.key===u.key)===i);
          }
          if(kind!=='compound'||quantities.length||units.length){
            const candidates=[...quantities,...units],signature=JSON.stringify([kind,canonicalSymbol(symbol)]),local=bindings.get(n.id);
            const binding=kind==='existing-unit'?null:local?.signature===signature&&(local.origin!=='automatic'||local.context===contextKey())?local:remembered.get('user|'+signature)||remembered.get(contextKey()+'|'+signature),choice=educational&&kind!=='existing-unit'&&(!binding||binding.origin==='automatic')
              ?'ordinary':binding?.key||null;
            let selected=candidates.find(c=>c.key===choice)||null,resolution=binding?(binding.origin==='explicit'?'explicit':'selected'):'abstract';
            if(!choice&&kind==='existing-unit'&&units.length===1){selected=units[0];resolution='existing-unit';}
            if(!choice&&!selected&&kind!=='existing-unit'&&context.domains.length){
              const best=Math.max(0,...quantities.map(c=>catalogue.domainScore(c,context))),matches=quantities.filter(c=>best>0&&catalogue.domainScore(c,context)===best);
              if(matches.length===1){selected=matches[0];resolution='domain';}
            }
            out.push({id:n.id,block_id:n.blockId,kind,symbol,quantity_symbol,quantity_signature:JSON.stringify([kind,canonicalSymbol(quantity_symbol)]),signature,candidates,selection:selected,ordinary:choice==='ordinary',
              taskScalar:educational&&choice==='ordinary',
              resolution,contextual:resolution==='domain',choice_origin:binding?.origin==='explicit'||binding?.origin==='remembered-user'?'user':binding?'automatic':null,
              assumed:!!selected&&!!binding?.assumed,assumption:selected&&binding?.assumption?copy(binding.assumption):null,
              stale:!!choice&&choice!=='ordinary'&&!selected,context:copy(context)});
          }
        }
        for(const child of n.children||[])visit(child);
      };visit(tree);return out;
    }
    function check(tree,occurrences){
      const byNode=new Map(occurrences.map(o=>[o.id,o])),issues=[],checks=[],unknown=new Set();
      const unknownValue=(reason,id)=>{unknown.add(reason);return {vector:null,math_kind:null,id};};
      const kindOf=record=>'scalar'; // Current editor policy; retain source math_kind as metadata.
      const issue=(code,node,message)=>issues.push({code,node_id:node.id,message});
      const value=(vector,math_kind='scalar',extra={})=>({vector,math_kind,...extra});
      const compatibility=(node,a,b,operation)=>{
        checks.push({node_id:node.id,operation,terms:[a,b].map(t=>({node_id:t.id||null,dimension_vector:t.vector,math_kind:t.math_kind,zero:!!t.zero}))});
        if(a.vector&&b.vector&&!a.zero&&!b.zero&&!sameVector(a.vector,b.vector))issue('dimension-mismatch',node,'Разные размерности: '+formatDimension(a.vector)+' и '+formatDimension(b.vector));
        if(a.math_kind&&b.math_kind&&!a.zero&&!b.zero&&a.math_kind!==b.math_kind)issue('math-kind-mismatch',node,'Разный математический вид: '+a.math_kind+' и '+b.math_kind);
      };
      function evaluate(n){
        if(!n)return unknownValue('Незавершённый блок');
        const occurrence=byNode.get(n.id);
        if(occurrence?.selection){const s=occurrence.selection;return value(s.dimension_vector,kindOf(s),{id:n.id});}
        if(n.kind==='variable'||n.kind==='dimension_unit')return unknownValue('Не определён смысл '+(occurrence?.symbol||n.value||'символа'),n.id);
        if(n.kind==='hole')return unknownValue('Незавершённый блок',n.id);
        if(['number','integer'].includes(n.kind)){const r=literal(n);return value(zero(),'scalar',{id:n.id,zero:!!r&&!r.n});}
        const cs=n.children||[];
        if(n.kind==='expression')return cs.length===1?evaluate(cs[0]):unknownValue('Незавершённое выражение',n.id);
        if(n.kind==='dimension')return cs.length===1?evaluate(cs[0]):unknownValue('Не определена единица',n.id);
        if(n.kind==='quantity'){const a=evaluate(cs[0]),b=evaluate(cs[1]);return value(a.vector&&b.vector?addVector(a.vector,b.vector):null,a.math_kind,{id:n.id});}
        if(n.kind==='binod'){
          const a=evaluate(cs[0]),b=evaluate(cs[1]),op=n.operator;
          if(['+','-','−'].includes(op)){compatibility(n,a,b,op);return value(a.zero?b.vector:b.zero?a.vector:a.vector&&b.vector?a.vector:null,a.zero?b.math_kind:b.zero?a.math_kind:a.math_kind===b.math_kind?a.math_kind:null,{id:n.id,zero:a.zero&&b.zero});}
          if(['*','/','÷'].includes(op)){
            let k=null;if(a.math_kind==='scalar'&&b.math_kind==='scalar')k='scalar';
            else if(a.math_kind&&b.math_kind){if(op==='*'&&a.math_kind==='scalar')k=b.math_kind;else if(b.math_kind==='scalar')k=a.math_kind;else if(a.math_kind==='complex'&&b.math_kind==='complex')k='complex';else unknown.add('Вид произведения или деления '+a.math_kind+' и '+b.math_kind+' не задан');}
            return value(a.vector&&b.vector?addVector(a.vector,b.vector,op==='*'?1:-1):null,k,{id:n.id});
          }
          if(op==='^'){
            if(b.vector&&!dimensionless(b.vector))issue('dimensionful-power',n,'Показатель степени должен быть безразмерным');
            const p=literal(cs[1]);if(!p){if(a.vector&&dimensionless(a.vector))return value(zero(),a.math_kind,{id:n.id});return unknownValue('Не определён числовой показатель степени',n.id);}
            let k=a.math_kind;if(k&&k!=='scalar'&&k!=='complex'&&(p.n!==1n||p.d!==1n)){unknown.add('Степень для '+k+' требует уточнения операции');k=null;}
            return value(a.vector&&b.vector?scaleVector(a.vector,p):null,k,{id:n.id});
          }
          return unknownValue('Не определены правила операции '+op,n.id);
        }
        if(n.kind==='relation'){
          const a=evaluate(cs[0]),b=evaluate(cs[1]);compatibility(n,a,b,n.operator);
          if(!['=','≠'].includes(n.operator)&&[a.math_kind,b.math_kind].some(k=>k&&k!=='scalar'))unknown.add('Порядок для нескалярных величин не задан');
          return value(a.vector&&b.vector?zero():null,'scalar',{id:n.id});
        }
        if(n.kind==='collection'){const ds=cs.map(evaluate);return value(ds.every(d=>d.vector)?zero():null,'scalar',{id:n.id});}
        if(n.kind==='unod'){
          const a=evaluate(cs[0]);if(['+','-','−','|'].includes(n.operator))return {...a,id:n.id};
          if(n.operator==='√'){if(a.math_kind&&a.math_kind!=='scalar'&&a.math_kind!=='complex')unknown.add('Корень нескалярной величины требует уточнения');return value(a.vector?scaleVector(a.vector,rational(1n,2n)):null,a.math_kind==='scalar'||a.math_kind==='complex'?a.math_kind:null,{id:n.id});}
          if(n.operator==='!'){if(a.vector&&!dimensionless(a.vector))issue('dimensionful-function',n,'Факториал требует безразмерного аргумента');return value(a.vector?zero():null,a.math_kind,{id:n.id});}
          return unknownValue('Не определены правила унарной операции '+n.operator,n.id);
        }
        if(n.kind==='function'){
          const name=cs.find(c=>c.kind==='function_name')?.value,args=cs.find(c=>c.kind==='argument_list')?.children||[];
          if(['sqrt','root'].includes(name)&&args.length===(name==='sqrt'?1:2)){
            const a=evaluate(args[0]),degree=name==='sqrt'?rational(2n):literal(args[1]);
            if(name==='root'){const d=evaluate(args[1]);if(d.vector&&!dimensionless(d.vector))issue('dimensionful-power',n,'Степень корня должна быть безразмерной');}
            if(!degree?.n)return unknownValue('Не определена ненулевая степень корня',n.id);
            const k=['scalar','complex'].includes(a.math_kind)?a.math_kind:null;if(a.math_kind&&!k)unknown.add('Корень нескалярной величины требует уточнения');
            return value(a.vector?scaleVector(a.vector,rational(degree.d,degree.n)):null,k,{id:n.id});
          }
          if(['sin','cos','tg','ctg','tan','cot','asin','acos','arcsin','arccos','log','exp'].includes(name)){
            const ds=args.map(evaluate);for(const d of ds){if(d.vector&&!dimensionless(d.vector))issue('dimensionful-function',n,'Функция '+name+' требует безразмерных аргументов');if(d.math_kind&&!['scalar','complex'].includes(d.math_kind))unknown.add('Аргумент '+name+' должен быть скалярным или комплексным');}
            return value(ds.length&&ds.every(d=>d.vector)?zero():null,ds.some(d=>d.math_kind==='complex')?'complex':'scalar',{id:n.id});
          }
          return unknownValue('Размерностное правило функции '+name+' не задано',n.id);
        }
        return unknownValue('Не определена размерностная семантика блока '+n.kind,n.id);
      }
      const result=evaluate(tree);if(!result.vector&&!unknown.size)unknown.add('Размерность результата не определена');
      return {status:issues.length?'mismatch':unknown.size?'unknown':'compatible',dimension_vector:result.vector,math_kind:result.math_kind,issues,unknowns:[...unknown],checks};
    }
    return {get catalogue(){return store.catalogue;},get context(){return copy(context);},setContext(next={}){
        const domains=Array.isArray(next.domains)?next.domains.slice():[];
        if(store.catalogue&&domains.some(id=>!store.catalogue.domains.includes(id)))throw Error('Неизвестный раздел физики');
        context={domains,role:next.role||null,...(contextRevision?{revision:contextRevision}:{})};},
      resetSelections({includeExplicit=false}={}){
        for(const [id,binding] of bindings)if(includeExplicit||binding.origin==='automatic')bindings.delete(id);
        for(const [key,binding] of remembered)if(includeExplicit||binding.origin==='automatic')remembered.delete(key);
        context={...context,revision:++contextRevision};
      },
      inspect,
      select(tree,nodeId,key,measurements){const row=inspect(tree,measurements).find(o=>o.id===nodeId);if(!row)throw Error('Обозначение недоступно для выбора');
        if(row.kind==='existing-unit')throw Error('Размерность единицы задаётся её записью');
        if(key&&key!=='ordinary'&&!row.candidates.some(c=>c.key===key))throw Error('Употребление отсутствует среди вариантов');
        const preference='user|'+row.signature;
        if(key){bindings.set(nodeId,{signature:row.signature,key,origin:'explicit',assumed:false});remembered.set(preference,{signature:row.signature,key,origin:'remembered-user',assumed:false});}
        else{bindings.delete(nodeId);for(const rememberedKey of remembered.keys())if(rememberedKey.endsWith('|'+row.signature))remembered.delete(rememberedKey);}},
      commit(tree,rows,measurements){
        const current=new Map(inspect(tree,measurements).map(row=>[row.id,row]));
        for(const row of rows){const live=current.get(row.id);if(!live||live.signature!==row.signature||live.choice_origin==='user'||live.ordinary||!row.selection)continue;
          if(!live.candidates.some(c=>c.key===row.selection.key))continue;
          const binding={signature:row.signature,key:row.selection.key,origin:'automatic',context:contextKey(),assumed:!!row.assumed,assumption:row.assumption?copy(row.assumption):null};
          bindings.set(row.id,binding);remembered.set(contextKey()+'|'+row.signature,binding);
        }
        return inspect(tree,measurements);
      },
      snapshot(){return copy(Array.from(bindings));},
      setEducational(value){educational=value;},
      selectionState(){return {educational,bindings:[...bindings],remembered:[...remembered],context,contextRevision};},
      restoreSelections,
      analyze(tree,{complete=true,measurements}={}){
        if(!store.catalogue)return {status:'unavailable',occurrences:[],issues:[],unknowns:[],checks:[]};
        const occurrences=inspect(tree,measurements);if(!complete)return {status:'pending',occurrences,issues:[],unknowns:[],checks:[]};
        return {...check(tree,occurrences),occurrences};
      }};
  }
  // The school catalogue contains symbolic equations, not mixed measurement
  // input. In particular m_[1] is a mass, never a metre with an index.
  function readPhysicalForm(id,formId='source',catalogue=defaultStore.catalogue){
    const law=catalogue?.physicalLaws.find(l=>l.law_id===id);
    if(!law)throw Error('Unknown physical law '+id);
    const form=formId==='source'?law:law.forms?.variants?.find(f=>f.id===formId);
    if(!form)throw Error('Unknown form '+id+'/'+formId);
    const {FieldsEditor,dotchinRegistry}=module_fields_editor;
    const registry={...dotchinRegistry,units:{},unitPrefixes:{},unitDefinitions:{},
      functions:{...dotchinRegistry.functions,vec:{arity:1},delta:{arity:1}}};
    const lines=form===law?[law.expression]:form.lines;
    const trees=lines.map(line=>{
      // Resolve historical vector suffixes and indices before removing spaces.
      const text=line.replace(/(\p{L}\p{M}*)_(\[[^\[\]]+\]|[\p{L}\p{M}]+|[0-9]+)?_/gu,
        (_,base,index)=>'vec('+base+(index?'_'+index:'')+')')
        .replace(/_([\p{L}\p{M}]+|[0-9]+)/gu,'_[$1]').replace(/\s+/gu,'');
      // Preserve a finite change as a unary operation. A standalone Δ (path
      // difference) remains a variable. No calculus identity is inferred.
      const input=text.replace(/Δ(vec\([^)]+\)|\p{L}(?:_\[[^\]]+\])?)/gu,'delta($1)');
      const view=new FieldsEditor({registry,cache:false}).dispatch({type:'INSERT',text:input,origin:'PASTE'});
      if(!view.complete||view.rejection||view.drafts.length||view.rollback||view.pending)
        throw Error(id+'/'+formId+' '+(view.rejection?.reason||'incomplete'));
      return view.expressionTree;
    });
    return {law,form,trees,components:form.components||law.components,
      applicability:catalogue.applicability.find(r=>r.target.kind==='formula'&&r.target.id===id)};
  }
  register(module_measurements.registry);
  return {SOURCE,readPhysicalForm,DIMENSION_BASIS,contextDomains,parseDimension,formatDimension,canonicalSymbol,quantitySymbol,buildCatalogue,createStore,createSession,register,validRef,store:defaultStore,
    structural:{variableSymbol,variableBase,compoundSymbol,compoundBase,literal},arithmetic:{rational,rat,serialized}};
})();

// Declarative math_data interpreter. All trees are detached semantic projections.
// Remote JSON supplies identities and domain laws, never executable JavaScript.
// One semantic argument-list convention for both input editors and the
// rule reader: argument first, base second. Keep authored tokens untouched.
function logarithmBlock(base,name,list){
  const node=(kind,suffix,children,extra={})=>({kind,id:base.id+':'+suffix,children,...extra});
  const number=value=>node('number','base-number',[node('integer','base-digits',[],{value})]);
  const natural=name.value==='ln';
  const radix=natural?node('function','base',[
    node('function_name','base-name',[],{value:'exp'}),
    node('argument_list','base-args',[number('1')])
  ]):number('10');
  return {...base,children:[{...name,value:'log'},{...list,children:[...list.children,radix]}]};
}

const module_fields_editor=(()=>{
const {isNode,isToken}=module_0;
// The input tree belongs to Dotchin. Matchin reads a detached semantic tree.
const dotchinRegistry = {
  preferVariableSuffix:(alias,last)=>alias==="t" && last?.kind==="variable",
  ...dotchin.registry,
  indexBoundaryExit:true,exponentCalls:true,
  integrations:dotchin.registry.integrations.map(rule=>rule.id==='binary.plus-minus'
    ? {...rule,allows:({frame})=>frame.frameKind!=='indices'} : rule),
  measurements: module_units.catalogue,
  logicalPriority:Object.freeze({'⇔':5,'⇒':10,'∨':20,'⊕':30,'∧':40,'&':40}),
  unitDefinitions: {
    ...dotchin.registry.unitDefinitions,
    metre_per_second:{canonical:'м/с',dimensions:{L:1,T:-1}},
    kilometre_per_hour:{canonical:'м/с',dimensions:{L:1,T:-1},scale:5/18,exactScale:{numerator:'5',denominator:'18'}},
    fahrenheit_interval:{...dotchin.registry.unitDefinitions.fahrenheit_interval,exactScale:{numerator:'5',denominator:'9'}}
  },
  semanticProviders: module_measurements.registry.semanticProviders,
  blocks: Object.fromEntries(Object.entries(dotchin.registry.blocks).map(([kind, spec]) => {
    const domainRules = module_3.registry.blocks[kind]?.domainRules;
    return [kind, domainRules ? {...spec, domainRules} : spec];
  }))
};
// Compile named metric and CGS aliases from the shared catalogue.
const initialUnitAliases={...dotchinRegistry.units},initialUnitDefinitions={...dotchinRegistry.unitDefinitions};
module_fis_data.store.subscribe(()=>{
  const cat=module_fis_data.store.catalogue;
  if(!cat||!['ready','stale'].includes(module_fis_data.store.status))return;
  const raw=cat.proofInputs?.bundle?.units;
  const ids=new Set(['cgs','common_named','us_customary'].flatMap(group=>raw?.groups?.[group]?.scale_ids||[]));
  const aliases={...initialUnitAliases},definitions={...initialUnitDefinitions};
  function registerScale(id,dim,factor,spellings,exactScale){
    const base=cat.units.find(row=>row.dimension===dim&&row.factor===1&&!row.offset);
    if(!base)return;
    const exponent=Math.round(Math.log10(factor));
    const decimalPower=Number.isFinite(exponent)&&Math.abs(factor/(10**exponent)-1)<=1e-12;
    if(!decimalPower&&!exactScale)return;
    if(exactScale&&(!/^\d+$/.test(exactScale.numerator)||!/^\d+$/.test(exactScale.denominator)||BigInt(exactScale.denominator)===0n||Math.abs(Number(exactScale.numerator)/Number(exactScale.denominator)/factor-1)>1e-12))throw Error('Invalid exact scale '+id);
    const names=spellings.filter(sym=>typeof sym==='string'&&/^[\p{L}\p{M}]+$/u.test(sym)&&!Object.hasOwn(aliases,sym));
    if(!names.length)return;
    definitions[id]={canonical:base.symbols[0],dimensions:Object.fromEntries(module_fis_data.DIMENSION_BASIS.map((axis,i)=>[axis,Number(base.dimension_vector[i])]).filter(([,p])=>p)),...(decimalPower?(exponent?{prefix:{radix:10,exponent}}:{}):{exactScale,scale:factor})};
    for(const sym of names)aliases[sym]=id;
  }
  for(const [dimension,scales] of Object.entries(raw?.units||{})){
    for(const scale of scales){
      if(!ids.has(scale.id)||scale.offset||!Array.isArray(scale.symbol))continue;
      registerScale('fis_'+scale.id,dimension,scale.factor,[...scale.symbol,...(scale.aliases||[])],scale.exactScale);
    }
  }
  for(const [dimension,scales] of Object.entries(raw?.units||{})){
    for(const scale of scales){
      if(!scale.prefixable||scale.offset||!Array.isArray(scale.symbol)||
          !['[L]','[M]','[L^3]'].includes(dimension))continue;
      for(const p of raw.prefixes){
        if(!Array.isArray(p.symbol)||!Number.isFinite(p.factor)||p.factor<=0)continue;
        if(!['mega','hecto','deca','deci','milli','centi','kilo','micro'].includes(p.name[0]))continue;
        const names=scale.symbol.map((sym,i)=>p.symbol[i]+sym);
        if(scale.aliases?.includes('l'))names.push(p.symbol[0]+'l');
        registerScale('fis_'+scale.id+'_prefix_'+p.name[0],dimension,scale.factor*p.factor,names);
      }
    }
  }
  dotchinRegistry.units=aliases;dotchinRegistry.unitDefinitions=definitions;
});
dotchinRegistry.blocks.function.domainRules = [
  ...dotchinRegistry.blocks.function.domainRules,
  {id:'log-argument-positive',when:{name:'log',arity:2},argument:0,relation:'>'},
  {id:'log-base-positive',when:{name:'log',arity:2},argument:1,relation:'>'},
  {id:'log-base-not-one',when:{name:'log',arity:2},argument:1,relation:'≠',bound:1}
];
const canonicalOperator = glyph => ({'−':'-','×':'*','·':'*','÷':'/','&':'∧'}[glyph] ?? glyph);

function projectDotchin(root, registry = dotchinRegistry) {
  function catalogueCollection(n,visit,base){
    const operands=[],operators=[];
    const priorities=registry.logicalPriority;
    const reduce=()=>{
      const token=operators.pop(),right=operands.pop(),left=operands.pop();
      operands.push({...base,...(n.meta.implicit?{distributed:true}:{}),operator:n.meta.implicit?'∨':canonicalOperator(token.char),id:base.id+':'+token.id,operatorTokenId:token.id,children:[left,right]});
    };
    for(const part of n.parts){
      if(part?.role==='logical'){
        const priority=priorities[part.char];
        while(operators.length){
          const previous=priorities[operators.at(-1).char];
          if(previous<priority||previous===priority&&part.char==='⇒')break;
          reduce();
        }
        operators.push(part);
      }else if(isNode(part)||part?.hole)operands.push(visit(part));
    }
    // Projections are also requested while EDIT is determining a boundary.
    if(operands.length!==operators.length+1)return {...base,children:operands};
    while(operators.length)reduce();
    const [tree]=operands;
    if(!n.meta.grouped)return tree;
    const negated=registry.catalogueNegation&&n.parts.find(p=>p.role==='open')?.char===registry.catalogueNegation;
    return {...base,...(negated?{operator:'¬'}:{grouped:true}),children:[tree]};
  }
  function visit(n,unitExpression=false) {
    if (!n||n.hole) return {kind:'hole',id:'tree:'+(n?.id??'vacancy'),role:n?.role,children:[]};
    const base = {kind:n.kind,id:'tree:'+n.id,blockId:n.id,...(unitExpression?{unitExpression:true}:{})};
    const operands = n.parts.filter(p=>isNode(p)||p?.hole);
    const local = role=>n.parts.filter(p=>isToken(p)&&p.role===role).map(p=>p.char).join('');
    const children = ()=>operands.map(child=>visit(child,unitExpression));
    switch(n.kind) {
      case 'binod':
      case 'collection': {
        if (n.kind==='collection'&&registry.logicalPriority) return catalogueCollection(n,visit,base);
        if (n.kind==='collection'&&n.meta.grouped) return {...base,grouped:true,children:children()};
        const role=n.kind==='binod'?'operator':'logical';
        const operators=n.parts.filter(p=>p.role===role&&isToken(p));
        let index=0, tree=visit(operands[0],unitExpression);
        for (let i=1;i<operands.length;i++) {
          const implicit=n.meta.implicit||n.meta.implicitGaps?.includes(i);
          const operator=implicit?null:operators[index++];
          const glyph=implicit?'*':operator?.char??n.meta.operator;
          tree={...base,id:'tree:'+n.id+':'+(operator?.id??i),operator:canonicalOperator(glyph),operatorTokenId:operator?.id,glyph,children:[tree,visit(operands[i],unitExpression)]};
        }
        // A grouped collection can carry a single relation.
        return tree;
      }
      case 'function': {
        const [name,list]=children();
        if(['ln','lg'].includes(name?.value)&&list?.children.length===1)return logarithmBlock(base,name,list);
        // Dotchin displays and enters base first. Matchin's proof tree uses
        // argument first, including its registry compiler and ODZ rules.
        if (name?.value==='log'&&list?.children.length===2) list.children.reverse();
        if (['root','sqrt'].includes(name?.value))
          name.value=list?.children.length===2?'root':'sqrt';
        return {...base,children:[name,list].filter(Boolean)};
      }
      case 'quantity': {
        const scalar=visit(operands[0]),unit=visit(operands[1],true);
        return {...base,binding:'unary',dotchinQuantity:true,children:[scalar,{kind:'dimension',id:base.id+':dimension',children:[unit]}]};
      }
      case 'compound_unit':
        return visit(operands[0],true);
      case 'unit_name': {
        const value=local('name')||local('unit_name')||dotchin.nodeText(n);
        const resolved=dotchin.resolveUnitAlias(value,registry),definition=registry.unitDefinitions[resolved?.id];
        const registration=definition?{unitId:'dotchin:'+definition.canonical,dotchin:true,dimensions:definition.dimensions,
          prefixes:[definition.prefix,resolved.prefix].filter(Boolean),
          scale:definition.exactScale??{numerator:String(definition.scale??1),denominator:'1'}}:null;
        return {...base,kind:'dimension_unit',value,registration,children:[]};
      }
      case 'domain':
        return {...base,mode:n.meta.mode,value:n.meta.set,includeStart:n.meta.includeStart,includeEnd:n.meta.includeEnd,children:children()};
      case 'relation':
        return {...base,operator:n.meta.comparison,children:children()};
      case 'expression':
        if(n.meta.closed&&n.parts[0]?.autoGroup?.mandatory&&operands.length===1)
          return visit(operands[0],unitExpression);
        if(registry.catalogueNegation&&n.parts.find(p=>p.role==='open')?.char===registry.catalogueNegation)
          return {...base,kind:'collection',operator:'¬',children:children()};
        const parts=children();
        if(n.meta.grouped&&parts[0]?.operator==='+'&&parts[0].children[1]?.operator==='/'&&['/','÷'].includes(parts[0].children[1].glyph))parts[0].mixedNumber=true;
        return {...base,grouped:!!n.meta.grouped,children:parts};
      case 'number':
        return {...base,decimal:local('decimal')||null,children:children()};
      case 'integer': case 'fractional': case 'periodic':
        return {...base,value:local('digits'),children:children()};
      case 'variable_base': case 'function_name':
        return {...base,value:local('name'),children:children()};
      case 'index_list': {
        const tokens=new Map(n.parts.filter(isToken).map(p=>[p.id,p]));
        return {...base,items:n.meta.items.map(item=>({id:item.id,value:item.ids.map(id=>tokens.get(id)?.char??'').join('')})),children:[]};
      }
      case 'unod': {
        const operator=canonicalOperator(local('operator')||local('open'));
        // Keep the postfix in Dotchin. All proof consumers share this exact ratio.
        const scale=n.meta.position==='postfix'?registry.blocks.unod.scales?.[operator]:null;
        if(scale!=null){
          const divisor=1/scale;
          if(Number.isSafeInteger(divisor)&&divisor>0){
            const id=base.id+':divisor';
            const denominator={kind:'number',id,decimal:null,children:[
              {kind:'integer',id:id+':digits',value:String(divisor),children:[]}
            ]};
            return {...base,kind:'binod',operator:'/',glyph:operator,operatorTokenId:n.parts.find(p=>p.role==='operator')?.id,
              children:[visit(operands[0],unitExpression),denominator]};
          }
        }
        return {...base,operator,position:n.meta.position,children:children()};
      }
      default:
        return {...base,children:children()};
    }
  }
  return visit(root);
}

class FieldsEditor extends dotchin.Editor {
  constructor(options={}) {
    super({...options,registry:options.registry||dotchinRegistry});
    this.semanticTrees=new WeakMap();
  }
  dispatch(event){
    if(event.text?.includes?.('_')&&event.text.length>1)
      event={...event,text:event.text.replace(/_([\p{L}\p{M}\p{N}]+)/gu,'_[$1]')};
    return super.dispatch(event);
  }
  get expressionTree() {
    if (!this.semanticTrees.has(this.tree)){
      // Only implicit alternatives change connective. Explicit systems stay conjunctive.
      const count=this.tokens.filter(t=>t.char==='±').length;
      const root=count&&count<=6?dotchin.distributeSigns(this.tree):this.tree;
      this.semanticTrees.set(this.tree,projectDotchin(root,this.registry));
    }
    return this.semanticTrees.get(this.tree);
  }
  view() {
    const view=super.view();
    if(this.tokens.filter(t=>t.char==='±').length>6){
      return {...view,complete:false,rejection:{reason:'Более 64 вариантов раскрытия ±'},expressionTree:this.expressionTree};
    }
    return {...view,expressionTree:this.expressionTree};
  }
  applyEdits(events,verify) {
    if (this.disposed||this.pending) return {ok:false,reason:'Редактор сейчас недоступен'};
    const before=this.snapshot(),checkpoint=this.historyEntry();
    const original={builder:this.builder,revision:this.revision,complete:this.complete,
      confirmed:this.confirmed,focusHint:this.focusHint,lastAddress:this.lastAddress,lastRejection:this.lastRejection,
      addressOverflow:this.addressOverflow,history:this.history.slice(),future:this.future.slice(),journal:this.journal.slice(),
      prefixes:this.prefixes.slice(),metrics:{...this.metrics}};
    try {
      // Edit the symbol tape before assembling it. Fraction fences created by
      // one insertion must not shift the offsets of the other insertions.
      const initial=this.projection(),tokens=initial.entries.slice();
      let text=initial.text,position=this.caret;
      for (const event of events) {
        if (!['INSERT','FOCUS','REPLACE'].includes(event.type)) throw Error('Недопустимая команда автопилота');
        if (!dotchin.isSymbolOffset(text,event.position)) throw Error('Правка должна начинаться на границе символа');
        position=event.position;
        if (event.type==='FOCUS') continue;
        const inserted=Array.from(event.text,char=>this.fresh(char,event.origin||'SYSTEM',event.cause));
        const end=event.type==='REPLACE'?event.end:position;
        if(!dotchin.isSymbolOffset(text,end)||end<position)throw Error('Недопустимая граница замены');
        const index=this.tokenIndex(position,tokens);
        tokens.splice(index,this.tokenIndex(end,tokens)-index,...inserted);
        text=text.slice(0,position)+event.text+text.slice(end);
        position+=event.text.length;
      }
      const anchor=tokens[this.tokenIndex(position,tokens)-1]?.id;
      this.spatial=null;this.fractionCursor=null;this.focusHint=null;
      let view=this.replace(0,initial.text.length,text,'SYSTEM',null,tokens,{leave:true,caretAnchor:anchor,preserveAnchors:true});
      if (view.rejection||view.pending) throw Error(view.rejection?.reason||view.pending.reason||'Неоднозначная операция');
      if (!view.complete||view.drafts.length||view.rollback) throw Error('Операция оставила незавершённые блоки');
      if (position===text.length) view=this.dispatch({type:'FOCUS',position:view.text.length});
      verify?.(view);
      this.history=original.history;
      this.record(checkpoint);
      return {ok:true,view};
    } catch (error) {
      const {builder}=original;
      Object.assign(this,before,original,{tree:builder.top.root,tokens:builder.tokens,pending:null});
      return {ok:false,reason:error.message};
    }
  }
  dispose() {
    this.disposed=true;
    this.history=[];this.future=[];this.journal=[];this.prefixes=[];this.patches=[];
    this.tokens=[];this.tree=null;this.builder=null;this.confirmed=null;
    this.semanticTrees=new WeakMap();
  }
}


return {FieldsEditor,dotchinRegistry,projectDotchin};
})();

const module_tree = (()=>{
const {isNode, isToken}=module_0;

// A detached expression tree projected ONLY from the confirmed block structure.
// No source string, replay, precedence table or parser participates here.
// Lists keep their item order. Operation chains become ((a op b) op c).
function buildExpressionTree(root,registry=module_measurements.registry) {
  const local = (n, role) => n.parts.filter(p=>isToken(p)&&p.role===role).map(p=>p.char).join('');
  const visit = n => {
    if(n?.hole)return {kind:'hole',id:`tree:${n.id}`,role:n.role,children:[]};
    if(!isNode(n))throw Error('Expression tree requires a block or a structural vacancy');
    const base={kind:n.kind,id:`tree:${n.id}`,blockId:n.id};
    const operands=n.parts.filter(p=>isNode(p)||p?.hole);
    const children=()=>operands.map(visit);
    const extension=registry.projections?.[n.kind]?.(n,{base,operands,children,visit,local});
    if(extension)return extension;
    switch(n.kind) {
      case 'binod':
      case 'collection': {
        if(n.kind==='collection'&&n.meta.grouped)return {...base,grouped:true,children:children()};
        const role=n.kind==='binod'?'operator':'logical';
        // parts already encode precedence and nesting. Only fold this block's
        // own ordered operands; never flatten a child block or regroup powers.
        let left=null,operator=null;
        for(const p of n.parts) {
          if(isToken(p)&&p.role===role) {
            if(!left||operator)throw Error(`Invalid operation slots in ${n.id}`);
            operator=p;
          } else if(isNode(p)||p?.hole) {
            const right=visit(p);
            if(!left)left=right;
            else {
              if(!operator)throw Error(`Missing operation slot in ${n.id}`);
              left={...base,id:`tree:${n.id}:${operator.id}`,operator:n.meta.operatorKey || operator.char,
                operatorTokenId:operator.id,glyph:operator.char,children:[left,right]};
              operator=null;
            }
          }
        }
        if(operator||!left)throw Error(`Incomplete operation slots in ${n.id}`);
        return left;
      }
      case 'unod':
        return {...base,operator:local(n,'operator') || local(n,'open'),position:n.meta.position,children:children()};
      case 'operation_pair':
        return {...base,operator:n.meta.operator||null,children:children()};
      case 'relation':
        return {...base,operator:n.meta.comparison,children:children()};
      case 'expression':
        const parts=children();
        if(n.meta.grouped&&parts[0]?.operator==='+'&&parts[0].children[1]?.operator==='/')parts[0].mixedNumber=true;
        return {...base,grouped:!!n.meta.grouped,children:parts};
      case 'integer': case 'fractional': case 'periodic':
        return {...base,value:local(n,'digits'),children:children()};
      case 'variable_base': case 'function_name':
        return {...base,value:local(n,'name'),children:children()};
      case 'number':
        return {...base,decimal:local(n,'decimal') || null,children:children()};
      case 'index_list': {
        const tokens=new Map(n.parts.filter(isToken).map(p=>[p.id,p]));
        return {...base,items:n.meta.items.map(item=>({id:item.id,
          value:item.ids.map(id=>tokens.get(id).char).join('')})),children:children()};
      }
      case 'function': {
        const [name,list]=children();
        if(['ln','lg'].includes(name?.value)&&list?.children.length===1)return logarithmBlock(base,name,list);
        return {...base,children:[name,list].filter(Boolean)};
      }
      case 'variable': case 'argument_list':
        return {...base,children:children()};
      default: throw Error(`Unsupported expression tree block ${n.kind}`);
    }
  };
  return visit(root);
}
return {buildExpressionTree};
})();
const module_7 = (()=>{
const {registry:defaultRegistry}=module_measurements;
const {Assembler:Assembler}=module_4;
const {AssemblyCache:AssemblyCache, registryKey:registryKey}=module_5;
const {isNode:isNode, isToken:isToken, characters:characters, walk:walk, digits:digits}=module_0;
const {EnclosureSystem}=module_6;
const {buildExpressionTree}=module_tree;
const clone = x => structuredClone(x);
let serial = 0;

class Editor {
  constructor(options={}) {
    this.registry=options.registry || defaultRegistry;this.boundaries=new EnclosureSystem(this);this.tokens=[];this.drafts=[];
    this.caret=0;this.selectionEnd=0;this.history=[];this.future=[];this.journal=[];
    this.rollback=null;this.episode=null;this.pending=null;this.lastRejection=null;this.revision=0;
    this.builder=new Assembler(this.registry);this.tree=this.builder.top.root;
    this.expressionTree=buildExpressionTree(this.tree,this.registry);
    this.confirmed={tokens:[],tree:this.tree};this.complete=true;this.candidateBuilder=this.builder;
    this.assemblyCache=new AssemblyCache(()=>new Assembler(this.registry),{enabled:options.cache!==false,...options.cacheOptions});
    this.lastAddress=this.boundaries.structuralAddress(this,0);
  }
  dispose() {
    this.disposed=true;this.tokens=[];this.drafts=[];this.history=[];this.future=[];this.journal=[];
    this.tree=null;this.expressionTree=null;this.confirmed=null;this.builder=null;this.candidateBuilder=null;this.assemblyCache=null;this.boundaries=null;
    this.rollback=null;this.episode=null;this.pending=null;this.lastRejection=null;this.lastAddress=null;this.focusHint=null;this._transaction=null;this._completeCandidates=[];this._autoAttempted=null;this.complete=false;this.caret=0;this.selectionEnd=0;
  }
  fresh(char,origin='USER',cause=null) {return {id:`s${++serial}`,char,origin,cause,createdAt:this.revision+1};}
  snapshot() {return clone({tokens:this.tokens,caret:this.caret,selectionEnd:this.selectionEnd,confirmed:this.confirmed,
    rollback:this.rollback,drafts:this.drafts.map(({interpretations,zones,potentialOffers,structuralDependencies,activeOptions,...cause})=>cause),episode:this.episode,focusHint:this.focusHint});}
  restore(s) {
    this.tokens=clone(s.tokens);this.confirmed=clone(s.confirmed);this.tree=this.confirmed.tree;
    this.expressionTree=buildExpressionTree(this.tree,this.registry);
    this.builder=this.assemble(this.confirmed.tokens).builder;this.rollback=clone(s.rollback);this.drafts=clone(s.drafts || []);
    this.episode=clone(s.episode || null);this.focusHint=clone(s.focusHint||null);this.caret=s.caret;this.selectionEnd=s.selectionEnd;this.lastRejection=null;
    this.revision++;this.boundaries.refresh(this,false);this.settleConfirmation();
  }
  applyEdits(events,verify=null) {
    if(this.disposed||this._transaction)return {ok:false,reason:'Редактор сейчас недоступен'};
    const before=this.snapshot(),history=this.history.slice(),future=this.future.slice(),journal=this.journal.slice();
    try {
      this.transaction(()=>{
        for(const event of events){if(!['INSERT','FOCUS','REPLACE'].includes(event.type))throw Error('Недопустимая команда автопилота');const v=this.dispatch(event);if(v.rejection)throw Error(v.rejection.reason);}
        const view=this.view();if(!view.complete||view.drafts.length||view.rollback)throw Error('Операция оставила незавершённые блоки');
        if(verify)verify(view);
      });
      return {ok:true,view:this.view()};
    }catch(error){this.restore(before);this.history=history;this.future=future;this.journal=journal;return {ok:false,reason:error.message};}
  }
  checkpoint() {this.history.push(this.snapshot());if(this.history.length>120)this.history.shift();this.future=[];}
  assemble(tokens,incoming=null,source='REPLAY',cause=incoming?.id || null) {
    const r=this.assemblyCache.run(tokens,incoming,source,registryKey(this.registry),cause);r.builder.cacheInfo=r.cache;return r;
  }
  cacheStats() {return this.assemblyCache.diagnostics();}
  proposalsAt(position=this.caret) {
    const prefix=this.tokens.slice(0,this.tokenIndex(position)),b=this.assemble(this.boundaries.candidateTape(this,prefix)).builder;
    return b.offers().map(p=>({law:p.law,owner:p.owner,ownerKind:p.ownerKind,proposer:p.proposer,role:p.role,accepts:p.accepts,label:p.choice}));
  }
  transaction(work,{silent=false}={}) {
    if(this._transaction)return work();
    const transaction={before:this.snapshot(),historyBase:null,cChanged:false,silent};this._transaction=transaction;
    try {return work();} finally {
      this._transaction=null;
      if(transaction.cChanged&&!transaction.silent) {
        this.history.push(transaction.historyBase || transaction.before);
        if(this.history.length>120)this.history.shift();this.future=[];
      }
    }
  }
  adopt(b,reason='complete') {
    const checked=this.boundaries.confirmationBindings(this,b);if(checked===null)return false;
    const roots=this.drafts.map(d=>d.root),before=this.episode?.before || this._transaction?.before || this.snapshot();
    if(roots.length) {
      const bindings=this.boundaries.confirmationBindings(this,b);if(!bindings)return false;
      const committed=b.event({type:'DRAFT_COMMIT',roots,bindings},'EDIT');if(!committed.admitted)return false;
      for(const d of this.drafts)this.journal.push({type:'DRAFT_COMMIT',root:d.root,zones:this.boundaries.zonesOf(d),active:d.active,reason});
    }
    const changed=this.boundaries.signature(this.builder)!==this.boundaries.signature(b);
    if(changed&&this._transaction){this._transaction.cChanged=true;this._transaction.historyBase ||= before;}
    this.builder=b;this.tree=b.top.root;
    const treeTokens=new Map([...characters(this.tree)].map(t=>[t.id,t]));
    this.tokens=changed?b.tokens.map(t=>clone(treeTokens.get(t.id) || t)):clone(this.confirmed.tokens);
    if(changed)this.confirmed={tokens:clone(this.tokens),tree:clone(this.tree)};this.tree=this.confirmed.tree;
    if(changed)this.expressionTree=buildExpressionTree(this.tree,this.registry);
    this.drafts=[];this.pending=null;this.rollback=null;this.episode=null;this.candidateBuilder=b;
    this.revision++;
    this.journal.push({type:'RECONSTRUCT',reason,scope:this.tree.id,policy:'checkpoint-prefix',cache:b.cacheInfo,
      ids:this.tokens.map(t=>t.id),pairs:checked,events:b.trace.filter(e=>e.event.type==='INSERT')});
    return true;
  }
  settleConfirmation() {
    this.complete=!this.drafts.length&&!this.rollback;
    this.pending=this.drafts.find(d=>d.choices.length>1&&!d.selected) || null;
    this.lastAddress=this.boundaries.structuralAddress(this,this.caret,this.focusHint);
  }
  dispatch(event) {
    if(event.type==='UNDO') {
      if(this.drafts.length)return this.transaction(()=>{this.boundaries.withdraw(this,this.boundaries.blockingDraft(this).root,'UNDO');return this.view();},{silent:true});
      if(this.rollback){this.restore(this.rollback.before);return this.view();}
      if(this.history.length){this.future.push(this.snapshot());this.restore(this.history.pop());}return this.view();
    }
    if(event.type==='REDO') {if(this.future.length){this.history.push(this.snapshot());this.restore(this.future.pop());}return this.view();}
    return this.transaction(()=>{
      this.registry.lifecycle?.beforeEvent?.(this,event);
      if(event.type==='FOCUS')return this.boundaries.focus(this,event.position ?? this.caret,event.hint,event.exit);
      if(event.type==='CANCEL_PENDING') {if(this.drafts.length)this.boundaries.withdraw(this,(this.pending || this.boundaries.blockingDraft(this)).root,'CANCEL');this.lastRejection=null;return this.view();}
      if(event.type==='CHOOSE')return this.boundaries.choose(this,event);
      if(['INSERT','REPLACE','AUTO'].includes(event.type))return this.boundaries.edit(this,event.start ?? event.position ?? this.caret,
        event.end ?? event.position ?? this.selectionEnd,event.text || '',event.type==='AUTO'?'AUTO':event.origin || 'USER',event.cause);
      if(event.type==='DELETE')return this.boundaries.edit(this,event.start ?? Math.max(0,this.caret-1),event.end ?? this.caret,'','USER');
      throw Error(`Unknown EDIT event ${event.type}`);
    });
  }
  tokenIndex(position,entries=this.projection().entries) {
    let i=0,offset=0;for(const t of entries){if(offset>=position)break;offset+=t.char.length;i++;}return i;
  }
  projection() {
    const ancestry=new Map(),ranges=new Map(),visible=new Set(this.tokens.map(t=>t.id));
    const visit=(n,parents=[])=>{const ids=[];for(const p of n.parts){
      if(isToken(p)&&visible.has(p.id)){ids.push(p.id);ancestry.set(p.id,[...parents,n.id]);}
      else if(isNode(p)){visit(p,[...parents,n.id]);ids.push(...ranges.get(p.id).ids);}
    }ranges.set(n.id,{ids});};visit(this.tree);
    const accepted=new Map(this.confirmed.tokens.map(t=>[t.id,t])),drafts=new Map(this.drafts.map(d=>[d.root,d]));
    const entries=this.tokens.map(t=>accepted.get(t.id) || t);let offset=0;
    const map=entries.map(t=>{const start=offset;offset+=t.char.length;const d=drafts.get(t.id),parents=ancestry.get(t.id) || [];
      return {id:t.id,char:t.char,start,end:offset,owner:d?`draft:${d.root}`:t.owner,role:d?'root':t.role,level:d?d.level:parents.length,
        ancestors:parents,origin:t.origin,cause:t.cause,draft:!!d,root:d?.root};});
    const byID=new Map(map.map(m=>[m.id,m]));for(const range of ranges.values()){
      range.start=byID.get(range.ids[0])?.start ?? 0;range.end=byID.get(range.ids.at(-1))?.end ?? range.start;
    }
    return {text:entries.map(t=>t.char).join(''),entries,map,ranges,acceptedOrder:map.filter(m=>!m.draft).map(m=>m.id)};
  }
  view() {
    return {...this.projection(),tree:this.tree,expressionTree:this.expressionTree,confirmed:this.confirmed,complete:this.complete,drafts:this.drafts,
      obligations:this.drafts.length||this.rollback?this.candidateBuilder.obligations():[],rollback:this.rollback,pending:this.pending,
      rejection:this.lastRejection,caret:this.caret,selectionEnd:this.selectionEnd,address:this.lastAddress,revision:this.revision};
  }
}
return {Editor:Editor};
})();
// Integration points live outside the preserved kernel modules.
const module_inherited_editor=(()=>{
  class Boundaries extends module_6.EnclosureSystem {
    rebuildZones(editor,result){super.rebuildZones(editor,result);this.R.lifecycle?.afterRebuildZones?.(editor,result);}
  }
  class Editor extends module_7.Editor {
    constructor(options={}){super(options);this.boundaries=new Boundaries(this);this.lastAddress=this.boundaries.structuralAddress(this,this.caret);}
    projection(){const value=super.projection(),current=new Map(this.tokens.map(t=>[t.id,t]));return {...value,entries:value.entries.map(t=>({...t,extension:current.get(t.id)?.extension}))};}
    fresh(char,origin='USER',cause=null){const token=super.fresh(char,origin,cause);this.registry.lifecycle?.beforeFresh?.(this,token);return token;}
    dispatch(event){const previous=this._argumentInput;try{return super.dispatch(event);}finally{this._argumentInput=previous;}}
    view(){const value=super.view();return {...value,argumentChoices:this.registry.lifecycle?.argumentChoices?.(this)||[]};}
  }
  return {Editor,Boundaries};
})();

const module_8 = (()=>{
return {Editor:module_inherited_editor.Editor, Assembler:module_4.Assembler, buildExpressionTree:module_tree.buildExpressionTree, walk:module_0.walk, characters:module_0.characters, nodeText:module_0.nodeText};
})();

return {
  dotchin, nodes:module_0, legacy:module_8, implicitAdapters:module_inherited_editor,
  registry:module_measurements.registry, coreRegistry:module_3.registry,
  expansion:module_registry_expansion, units:module_units, measurements:module_measurements,
  physics:module_fis_data, fields:module_fields_editor, projectUnits
};
};
