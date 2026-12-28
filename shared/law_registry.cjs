'use strict';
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
module.exports={lawOccurrences,lawNotationKey,lawUsageResolver,expandLawFormulas,expandMathLaws,splitLawRule};
