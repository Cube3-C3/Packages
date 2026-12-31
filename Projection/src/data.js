'use strict';
// DATA CORE: only JSON loading, record selection and filters. MatchinML lives in a separate local slice.
// Loaded from the same GitHub ref as the knowledge catalogs, never embedded as fallback data.
let ProjectionContentPolicy;
const ProjectionData = (() => {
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
  const REPO = 'Cube3-C3/Packages';
  const DEFAULT_REF = 'main';
  const FILES = Object.freeze({
    quantities:'Fis_data/quants.json', usages:'Fis_data/usage.json', units:'Fis_data/units.json',
    domains:'Fis_data/domains.json', formulas:'Fis_data/formulas.json',
    filters:'Fis_data/Ontology/filter_ontology.json', presentation:'Fis_data/Ontology/presentation_ontology.json',
    blocks:'math_data/block_registry.json', transformations:'math_data/transforms.json',
    inference:'math_data/inference.json', knowledgeContexts:'math_data/knowledge.contexts.json',
    contentPolicy:'Projection/content-policy.json'
  });
  // Compatibility with 0.5: algebra families were not explicitly listed in the ontology.
  // Inference families without declared domain remain accessible in the unfiltered section.
  const legacyAlgebra = () => new Set(ProjectionContentPolicy.legacy_algebra_families);
  const array = x => Array.isArray(x) ? x : [];
  const entries = x => x && typeof x === 'object' && !Array.isArray(x) ? Object.entries(x) : [];
  const pick = (x,lang='ru') => Array.isArray(x) ? String(x[lang==='ru'?1:0] ?? x[0] ?? '') : String(x ?? '');
  // Display only: strip parenthesized annotations from registered notation names.
  function usageName(x,lang='ru'){
    let name=pick(x,lang), previous;
    do {previous=name;name=name.replace(/\s*\([^()]*\)/gu,'');} while(name!==previous);
    return name.replace(/\s+/gu,' ').trim();
  }
  const canonical = x => pick(x,'en');
  const ref = value => typeof value==='string' && /^[A-Za-z0-9._/-]+$/.test(value) && !value.split('/').some(s=>!s||s==='.'||s==='..') ? value : DEFAULT_REF;
  const urlFor = (branch,path) => 'https://raw.githubusercontent.com/'+REPO+'/'+ref(branch).split('/').map(encodeURIComponent).join('/')+'/'+path;
  function validContentPolicy(p){
    const map=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
    const strings=x=>Array.isArray(x)&&x.every(v=>typeof v==='string'&&v.length>0);
    const labels=x=>map(x)&&Object.values(x).every(v=>typeof v==='string');
    const bilingual=x=>strings(x)&&x.length===2;
    const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
    const weight=n=>Number.isFinite(n)&&n>=0&&n<=1;
    const order=(x,allowed)=>strings(x)&&x.length===allowed.length&&new Set(x).size===allowed.length&&x.every(v=>allowed.includes(v));
    const s=p?.school,l=p?.law_forms,f=p?.feed,n=p?.numbers,a=p?.labels,c=p?.collections;
    return p?.schema_version==='1.0.0'&&integer(s?.min_grade,1,20)&&integer(s?.max_grade,s.min_grade,20)&&integer(s?.future_horizon,0,20)&&weight(s.future_weight)&&weight(s.past_decay)&&s.past_decay>0&&weight(s.unclassified_weight)
      &&order(l?.all_order,['extended','vector','scalar'])&&(order(l?.school_order,['vector','scalar'])||order(l?.school_order,['vector','stage','scalar']))&&l.default_without_profile==='source'
      &&map(f?.priority_overrides)&&Object.values(f.priority_overrides).every(Number.isFinite)&&Number.isFinite(f.default_law_priority)&&Number.isFinite(f.default_other_priority)
      &&labels(a?.families_ru)&&labels(a?.roles_ru)&&labels(a?.representations_ru)&&labels(a?.unit_symbols_ru)&&Array.isArray(a?.related_law_groups)&&a.related_law_groups.length===4&&a.related_law_groups.every(bilingual)
      &&strings(n?.irrational_ids)&&strings(n?.unknown_ids)&&strings(n?.approximate_ids)&&integer(n.compact_decimal_digits,1,5)&&integer(n.irrational_digits,n.compact_decimal_digits,5)&&Number.isFinite(n.scientific_min)&&n.scientific_min>0&&Number.isFinite(n.scientific_max)&&n.scientific_max>n.scientific_min&&integer(n.finite_decimal_limit,1,4096)&&integer(n.periodic_decimal_limit,1,4096)
      &&labels(p.customary_metric_reference)&&bilingual(c?.both_sides?.title)&&order(c.both_sides.relation_order,['>','≥','=','≤','<'])&&order(c.both_sides.operation_order,['+','-','*','/'])&&bilingual(c?.functional_both_sides?.title)&&bilingual(c.functional_both_sides.search)&&order(c.functional_both_sides.operation_order,['power-even','power-odd','root-even','root-odd','reciprocal','absolute','exponential','logarithm'])&&map(c.functional_both_sides.operations)&&c.functional_both_sides.operation_order.every(id=>{const x=c.functional_both_sides.operations[id];return typeof x?.label==='string'&&x.label.length>0&&typeof x.expression==='string'&&x.expression.split('{x}').length===2;})&&bilingual(c?.series_parallel?.title)&&strings(p.legacy_algebra_families);
  }
  const checks = {quantities:d=>d.quantities && typeof d.quantities==='object', usages:d=>(d.usages||d.symbols) && typeof (d.usages||d.symbols)==='object', units:d=>d.units && typeof d.units==='object', domains:d=>d.domains && typeof d.domains==='object', formulas:d=>Array.isArray(d.formulas)||!!d.laws, filters:d=>Array.isArray(d.subjects)&&d.subjects.length>0, presentation:d=>d.tree&&typeof d.tree==='object', blocks:d=>d.blocks&&typeof d.blocks==='object', transformations:d=>Array.isArray(d.rules)||!!d.laws, inference:d=>Array.isArray(d.rules)||!!d.laws, knowledgeContexts:d=>Array.isArray(d.posts),contentPolicy:validContentPolicy};
  async function load(branch=DEFAULT_REF,fetcher=globalThis.fetch,previous=null,local=false){
    // Never mix raw responses from different heads of a moving branch.
    let revision=ref(branch);
    const immutable=/^[a-f0-9]{40}$/i;
    if(!local&&!immutable.test(revision)){
      const response=await fetcher('https://api.github.com/repos/'+REPO+'/commits/'+encodeURIComponent(revision),
        {cache:'no-cache',signal:AbortSignal.timeout(10000)});
      if(!response.ok)throw Error('GitHub HTTP '+response.status+' · '+revision);
      const {sha}=await response.json();
      if(!immutable.test(sha))throw Error('Invalid GitHub SHA');
      revision=sha;
    }
    if(!local&&previous&&!previous.local&&previous.revision===revision&&previous.ref===ref(branch))return previous;
    const data=Object.create(null), errors=Object.create(null);
    await Promise.all(Object.entries(FILES).map(async ([key,path])=>{
      try{
        // Pages paths can change in place. A commit URL identifies immutable bytes.
        const request=p=>fetcher(local?'../'+p:urlFor(revision,p),{
          cache:local?'no-cache':'force-cache',signal:AbortSignal.timeout(10000)
        });
        let response=await request(path);
        const oldPaths={quantities:'Fis_data/physi_quant.json',usages:'Fis_data/usages.json',formulas:'Fis_data/physi_formulas.catalog.json',transformations:'math_data/transformations.catalog.json',inference:'math_data/inference.catalog.json'};
        if(response.status===404&&oldPaths[key])response=await request(oldPaths[key]);
        if(!response.ok)throw Error('HTTP '+response.status);
        const json=await response.json();
        if(!json||!checks[key](json))throw Error('Неожиданная структура JSON');
        // Older refs still publish the original 5–11 policy. Extend the scale
        // locally without assigning a level to any catalog entry.
        if(key==='contentPolicy'&&json.school.max_grade===11){
          data[key]={...json,school:{...json.school,max_grade:12}};
        }else data[key]=json;
      }
      catch(e){errors[key]=e.name==='TimeoutError'?'Timeout (10 s)':String(e.message||e);}
    }));
    if(data.usages?.symbols||data.quantities?.schema_version==='1.0.0'&&!data.quantities?.meta){
      try{const h=hydratePhysicalRegistry(data.quantities,data.usages,data.contentPolicy,data.units);data.quantities=h.quants;data.usages=h.usage;}
      catch(e){errors.usages=String(e.message||e);delete data.usages;}
    }
    if(data.formulas?.normalization||data.formulas?.laws){
      try{data.formulas=hydrateFormulaCatalog(expandLawFormulas(data.formulas,data.usages,data.domains,data.quantities,data.contentPolicy),data.usages);}
      catch(e){errors.formulas=String(e.message||e);delete data.formulas;}
    }
    for(const [key,kind] of [['transformations','transforms'],['inference','inference']])try{data[key]=expandMathLaws(data[key],data.contentPolicy,kind);}catch(e){errors[key]=String(e.message||e);delete data[key];}
    if(Object.keys(errors).length){
      const error=Error(Object.entries(errors).map(([k,v])=>FILES[k]+': '+v).join('\n')||'Не удалось загрузить онтологию');error.errors=errors;throw error;
    }
    return {ref:ref(branch),revision,local,data,errors,loadedAt:new Date().toISOString()};
  }
  function records(data){
    if(data.usages?.symbols||data.quantities?.schema_version==='1.0.0'&&!data.quantities?.meta){const h=hydratePhysicalRegistry(data.quantities,data.usages,data.contentPolicy,data.units);data={...data,quantities:h.quants,usages:h.usage};}
    const rows=[];const usageMap=data.usages?.usages||{};
    const domains=data.domains?.domains,school=data.contentPolicy?.school;
    function domain(id,key){
      if(domains&&!Object.hasOwn(domains,id))throw Error('Unknown domain: '+key+' → '+id);
    }
    function grade(value,key){
      // Null explicitly marks unclassified material in the shared catalogues.
      if(value!=null&&(!Number.isInteger(value)||school&&(value<school.min_grade||value>school.max_grade)))
        throw Error('Invalid grade: '+key+' → '+value);
    }
    function add(source,id,subject,level,raw,extra={}){
      if(typeof id!=='string'||!id.trim())throw Error('Missing ID: '+source);
      const key=source+':'+id;
      grade(raw.min_grade,key);
      if(['formulas','geometry','statements','resources'].includes(source))domain(raw.domain,key);
      for(const u of extra.usages||[]){
        grade(u.min_grade,u.name_id);
        for(const d of u.domains||[])domain(d,u.name_id);
        for(const [d,g] of entries(u.domain_min_grade)){
          if(!u.domains.includes(d))throw Error('Invalid usage domain: '+u.name_id+' → '+d);
          grade(g,u.name_id);
        }
      }
      rows.push({key,id,source,subject,level,raw,...extra});
    }
    for(const study of array(data.knowledgeContexts?.studies)){
      grade(study.min_grade,study.id);
      if(!study.domains?.length)throw Error('Missing study domains: '+study.id);
      for(const d of study.domains)domain(d,study.id);
    }
    for(const post of array(data.knowledgeContexts?.posts)){
      grade(post.min_grade,post.id);
      for(const group of array(post.groups))for(const r of array(group.rules))grade(r.min_grade,post.id);
    }
    for(const [type,groups] of entries(data.quantities?.quantities))for(const [status,items] of entries(groups))for(const q of array(items)){
      const subject=type==='математическая константа'?'mathematics':type==='физическая величина'?'physics':null;
      if(subject)add('quantities',q.id,subject,'element',q,{type,status,usages:array(usageMap[q.id])});
    }
    const formulaCatalogue=hydrateFormulaCatalog(expandLawFormulas(data.formulas,data.usages,data.domains,data.quantities,data.contentPolicy),data.usages);
    for(const law of array(formulaCatalogue?.formulas)){
      const id=law.law_id??law.id;
      add('formulas',id,law.domain==='geometry'?'mathematics':'physics','law',law);
      grade(law.source_min_grade,id);
      grade(law.school_presentation?.vector_min_grade,id);
      for(const stage of array(law.school_presentation?.stages))grade(stage.min_grade,id);
      for(const form of array(law.forms?.variants))grade(form.min_grade,id);
    }
    const externalBlocks=data.blocks?.dotchin_profile?.blocks;
    if(externalBlocks && typeof externalBlocks==='object'){
      const metadata=new Map(array(data.blocks?.components).map(c=>[c.id,c]));
      for(const [id,definition] of entries(externalBlocks)){
        const block={...(metadata.get(id)||{}),...definition,id};
        add('blocks',id,'mathematics','element',block,{definition});
      }
    }else for(const block of array(data.blocks?.components))add('blocks',block.id,'mathematics','element',block,{definition:data.blocks?.blocks?.[block.id]});
    for(const source of ['transformations','inference'])for(const rule of array(expandMathLaws(data[source],data.contentPolicy,source==='transformations'?'transforms':'inference')?.rules))add(source,rule.rule_id??rule.id,'mathematics','law',rule);
    for(const rule of array(data.knowledgeContexts?.geometry_rules))add('geometry',rule.id,'mathematics','law',rule);
    for(const source of ['statements','resources'])for(const item of array(data.knowledgeContexts?.[source])){
      add(source,item.id,item.subject,'law',item);
    }
    return rows;
  }
  const subjectOf=(data,id)=>array(data.filters?.subjects).find(x=>x.id===id);
  function sectionDomains(data,subject,section){
    const s=array(subjectOf(data,subject)?.sections).find(x=>x.id===section);if(!s)return new Set();
    const out=new Set([s.id,...array(s.match_domains)]);const registry=data.domains?.domains||{};
    const expand=()=>{let changed=false;for(const [id,d] of entries(registry)){if(out.has(d.parent)&&!out.has(id)){out.add(id);changed=true;}if(out.has(id))for(const child of array(d.children))if(!out.has(child)){out.add(child);changed=true;}}return changed;};while(expand()){}
    if(subject==='mathematics'&&section==='algebra')for(const fam of legacyAlgebra())out.add(fam);
    return out;
  }
  const domainsOf=raw=>[...array(raw.domains),...(raw.domain?[raw.domain]:[]),...(raw.family?[raw.family]:[])];
  function matchingUsages(row,allowed){return array(row.usages).filter(u=>!allowed||array(u.domains).some(d=>allowed.has(d)));}
  function sectionMatch(row,allowed){if(!allowed)return true;if(row.source==='quantities')return matchingUsages(row,allowed).length>0;return domainsOf(row.raw).some(d=>allowed.has(d));}
  function labelOf(row,lang,allowed=null){const raw=row.raw;const u=matchingUsages(row,allowed)[0];if(row.source==='quantities')return u?[u.symbol,usageName(u.name,lang)].filter(Boolean).join(' · '):row.id;if(row.source==='formulas')return [raw.expression,pick(raw.name,lang)].filter(Boolean).join(' · ')||row.id;if(row.source==='transformations')return raw.rewrite||raw.expression||row.id;if(row.source==='inference')return [raw.input,raw.connection==='equivalence'?'⇔':raw.connection==='implication'?'⇒':raw.connection||'',raw.output].filter(Boolean).join(' ')||row.id;return pick(raw.name,lang)||row.id;}
  function sideValue(row,crit){const r=row.raw;if(crit.collect==='invariance')return canonical(r.invariance);if(crit.collect==='structure_ref')return String(r.structure_ref??'');if(crit.collect==='group')return canonical(r.math_kind);return '';}
  function sideMatch(row,crit,value){if(!value)return true;const option=array(crit.options).find(o=>o.value===value);if(option?.match?.any){return array(option.match.any).some(condition=>{const fields=Object.entries(condition);return fields.length>0&&fields.every(([key,vals])=>key==='math_kind_in'&&array(vals).includes(canonical(row.raw.math_kind)));});}return sideValue(row,crit)===value;}
  function query(rows,data,state){const subj=subjectOf(data,state.subject);if(!subj)return [];const allowed=state.section?sectionDomains(data,state.subject,state.section):null;const search=String(state.search||'').trim();const norm=s=>String(s??'').normalize('NFC').toLocaleLowerCase();return rows.filter(row=>{
    if(row.subject!==state.subject||row.level!==state.abstraction||!sectionMatch(row,allowed))return false;
    for(const crit of array(subj.side_filters))if(array(crit.applies_to).includes(state.abstraction)&&!sideMatch(row,crit,state.side?.[crit.id]))return false;
    if(!search)return true;
    const us=matchingUsages(row,allowed);const symbols=row.source==='quantities'?us.map(u=>u.symbol):row.source==='formulas'?array(row.raw.components).map(c=>c.symbol):[];
    if(state.symbolMode)return symbols.some(x=>String(x??'').normalize('NFC')===search.normalize('NFC'));
    const fields=[row.id,row.raw.kind,row.raw.url,row.raw.name,row.raw.notes,row.raw.description,row.raw.expression,row.raw.rewrite,row.raw.input,row.raw.output,row.raw.conditions,row.raw.family,row.raw.mode,row.raw.dimension,...symbols,...us.flatMap(u=>[u.name,u.role,u.notes])];return fields.some(x=>norm(x).includes(norm(search)));
  }).sort((a,b)=>labelOf(a,state.lang,allowed).localeCompare(labelOf(b,state.lang,allowed),state.lang==='en'?'en':'ru')||a.key.localeCompare(b.key));}
  function criteria(data,rows,state){const subj=subjectOf(data,state.subject);if(!subj)return [];const option=(x)=>({value:x.value??x.id,label:x.label??x.value??x.id});const out=[{id:'subject',label:['Subject','Предмет'],required:true,options:array(data.filters.subjects).map(option)}];if(array(subj.unit_systems).length)out.push({id:'unit_sys',label:['Unit system (context only)','Система единиц (контекст)'],required:true,options:subj.unit_systems.map(option)});out.push({id:'section',label:['Section','Раздел'],options:array(subj.sections).map(option)},{id:'abstraction',label:['Abstraction','Уровень'],required:true,options:array(subj.abstraction_levels).map(option)});
    const allowed=state.section?sectionDomains(data,state.subject,state.section):null;const base=rows.filter(r=>r.subject===state.subject&&r.level===state.abstraction&&sectionMatch(r,allowed));
    for(const crit of array(subj.side_filters)){if(!array(crit.applies_to).includes(state.abstraction))continue;let options=array(crit.options).map(option);if(!options.length){const values=new Map();for(const row of base){const v=sideValue(row,crit);if(v)values.set(v,crit.collect==='invariance'?row.raw.invariance:v);}options=[...values].map(([value,label])=>({value,label}));}if(options.length)out.push({...crit,options,side:true});}return out;
  }
  function initial(data,lang='ru'){const subject=array(data.filters?.subjects)[0];return {lang,subject:subject?.id||'',abstraction:array(subject?.abstraction_levels)[0]?.id||'',section:'',unit_sys:array(subject?.unit_systems)[0]?.value||'',side:{},search:'',symbolMode:false};}
  function change(data,state,key,value){const s={...state,side:{...state.side}};if(key==='subject'){const sub=subjectOf(data,value);if(!sub)return s;s.subject=value;s.section='';s.unit_sys=array(sub.unit_systems)[0]?.value||'';if(!array(sub.abstraction_levels).some(x=>x.id===s.abstraction))s.abstraction=array(sub.abstraction_levels)[0]?.id||'';s.side={};}else if(key==='abstraction'||key==='section'){s[key]=value;s.side={};}else if(['lang','unit_sys','search','symbolMode'].includes(key))s[key]=value;else s.side[key]=value;return s;}
  function inspect(row,data){return {source:FILES[row.source]||FILES.knowledgeContexts,id:row.id,record:row.raw,...(row.source==='quantities'?{group:[row.type,row.status],usages:row.usages}:{}),...(row.definition?{block_definition:row.definition}:{} )};}
  return Object.freeze({REPO,DEFAULT_REF,FILES,ref,urlFor,load,records,query,criteria,initial,change,inspect,pick,usageName,labelOf,sectionDomains});
})();
