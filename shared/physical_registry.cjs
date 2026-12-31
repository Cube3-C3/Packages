'use strict';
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
module.exports={hydratePhysicalRegistry};
