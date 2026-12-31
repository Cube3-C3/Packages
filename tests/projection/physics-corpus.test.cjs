'use strict';
require('./content-policy.fixture.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
const html=require('node:fs').readFileSync(path.resolve(__dirname,'../../Projection/index.html'),'utf8');
const catalog=require('./formula-catalog.fixture.cjs');
const {formulas}=catalog;
const {records,record_count}=require('../../Fis_data/applicability.contexts.json');
const {quantities}=require('./physical-registry.fixture.cjs').quants;
const {usages}=require('./physical-registry.fixture.cjs').usage;
const {domains}=require('../../Fis_data/domains.json');
const registryData=require('../../math_data/block_registry.json');
const end='return Object.freeze({registryFrom,normalize,compile,parts,render,settle});';
const ML=new Function(html.slice(html.indexOf('const MatchinML ='), html.indexOf(end)+end.length)+'\n})();return MatchinML;')();
const registry=ML.registryFrom(registryData);
const filter={grade:'all'};
const {formsFor,availableForms,activeForm}=new Function('filter',html.slice(html.indexOf('const formsFor='),html.indexOf('function renderFormula('))+
  'return {formsFor,availableForms,activeForm}')(filter);
const kids=n=>n.parts.filter(p=>p.kind), text=n=>n.kind?n.parts.map(text).join(''):n.char||'';
const zero=Array(7).fill(0);
const dims=new Map(Object.values(quantities).flatMap(type=>Object.values(type).flat()).map(q=>{
  const exponents=zero.slice();
  for(const [,letter,power] of q.dimension.matchAll(/([MLTIΘNJ])(?:\^\{?(-?\d+)\}?)?/g))
    exponents['MLTIΘNJ'.indexOf(letter)]=Number(power||1);
  return [q.id,exponents];
}));
const add=(a,b,k=1)=>a.map((v,i)=>v+k*b[i]);
const scale=(v,k)=>v.map(x=>x*k);
const label=x=>ML.normalize(x,true).replace(/^vec\((.*)\)$/u,'$1');
const ids=new Set(formulas.map(l=>l.law_id));
assert.equal(ids.size,catalog.formula_count);
assert.equal(formulas.length,ids.size);
assert.equal(record_count,records.length);
assert.equal(records.length,new Set(records.map(r=>r.context_id)).size);
const positions=Object.entries({M:17,H:7,T:13,E:16,W:7,O:9})
  .flatMap(([prefix,count])=>Array.from({length:count},(_,i)=>prefix+String(i+1).padStart(2,'0')));
assert.deepEqual(formulas.flatMap(l=>l.review_positions||[]).sort(),positions.sort());
assert.equal(formulas.filter(l=>l.domain!=='geometry').length,123);
assert.equal(formulas.filter(l=>l.domain==='geometry').length,49);
assert.equal(ids.size,172);
for(let n=1;n<=123;n++)assert.ok(ids.has('P'+String(n).padStart(3,'0')));
for(const r of records){
  const law=formulas.find(l=>l.law_id===r.target.id);
  assert.ok(law,r.context_id);
  for(const [id,guards] of Object.entries(r.form_constraints||{})){
    const form=formsFor({source:'formulas',raw:law}).find(f=>f.id===id);
    assert.ok(form,id);
    const symbols=new Set(form.components.map(c=>c.symbol));
    for(const g of guards){
      assert.ok(['>','≥','≠'].includes(g.operator));
      for(const operand of [g.left,g.right])assert.ok(operand==='0'||symbols.has(operand),r.context_id+'/'+id+' '+operand);
    }
  }
}
const errors=[];
let lines=0,variants=0,relations=0;
function checkLine(form,law,line,lineNo){
  const tree=ML.compile(line,registry,{physics:true,symbolic:true}).tree;
  const components=(form.components||law.components).filter(c=>!c.line||c.line===lineNo);
  const tokens=[];
  const dimension=n=>{
    const args=kids(n);
    if(n.kind==='number')return zero;
    if(n.kind==='variable'){
      const key=text(n);
      if(key===law.differential_operator)return zero;
      // A standalone Δ is the path difference. A prefix Δ preserves dimensions.
      if(key==='Δ'&&!components.some(c=>c.symbol==='Δ'))return zero;
      tokens.push(key);
      const aliases=!form.components&&form.component_aliases?.[key];
      const mapped=[].concat(aliases||key).map(label);
      const exact=components.find(c=>mapped.includes(label(c.symbol)));
      if(exact)return dims.get(exact.ref_id);
      assert.fail('Unbound variable '+key);
    }
    if(n.kind==='function'){
      const value=dimension(args.at(-1));
      if(n.meta.symbol==='vec')return value;
      if(n.meta.symbol==='sqrt')return scale(value,.5);
      assert.ok(['sin','cos','arcsin'].includes(n.meta.symbol),n.meta.symbol);
      assert.deepEqual(value,zero,'dimensioned angle');
      return zero;
    }
    if(n.kind==='collection'){args.forEach(dimension);return zero;}
    if(n.kind==='binod'&&n.meta.operator==='^'){
      const power=Number(text(args[1]));
      assert.ok(Number.isInteger(power));
      return scale(dimension(args[0]),power);
    }
    const values=args.map(dimension);
    if(n.kind==='binod'&&['*','×','·','/'].includes(n.meta.operator))
      return values.reduce((a,b)=>add(a,b,n.meta.operator==='/'?-1:1));
    if(n.kind==='relation'||n.kind==='binod'){
      if(n.kind==='relation')relations++;
      // A literal zero takes the dimension of the other side.
      const terms=values.filter((_,i)=>text(args[i])!=='0');
      for(const d of terms)assert.deepEqual(d,terms[0],'dimension mismatch '+terms.join(' / '));
      return terms[0]||zero;
    }
    assert.equal(values.length,1,n.kind);
    return values[0];
  };
  dimension(tree);
  if(components.every(c=>c.usage_id))assert.deepEqual(tokens,components.map(c=>label(c.symbol)),'variable order '+tokens);
  lines++;
}
for(const law of formulas){
  const row={source:'formulas',raw:law};
  const all=formsFor(row);
  const id=law.law_id;
  assert.ok(domains[law.domain],id);
  assert.equal(new Set(all.map(f=>f.id)).size,all.length);
  assert.ok(law.name[0]&&law.name[1]&&law.description[1]&&law.conditions[1]&&law.reference_url&&law.history,id);
  for(const c of law.history.contributors||[])assert.ok(catalog.history_people[c.person_id],c.person_id);
  if(Number(id.slice(1))>48)assert.ok(records.some(r=>r.target.id===id),id);
  for(const form of all){
    if(form.id!=='source'){
      variants++;
      assert.ok(form.components?.length,id+' / '+form.id);
      assert.ok(form.components.every(c=>c.usage_id),id+' / '+form.id);
    }
    assert.ok(form.min_grade===null||Number.isInteger(form.min_grade)&&form.min_grade>=(law.domain==='geometry'?5:7)&&form.min_grade<=12,id);
    for(const ref of [...law.related_laws||[],...form.derived_from||[]])assert.ok(ids.has(ref),ref);
    for(const [i,c] of (form.components||[]).entries()){
      assert.equal(c.order,i+1,id);
      assert.ok(dims.has(c.ref_id),id+' '+c.ref_id);
      if(c.usage_id)assert.ok(usages[c.ref_id].some(u=>u.name_id===c.usage_id&&(u.role===c.role||c.context_name)),c.usage_id);
    }
    form.lines.forEach((line,i)=>{
      try{checkLine(form,law,line,i+1);}catch(e){errors.push([id,form.id,line,e.message.slice(0,90)]);}
    });
  }
  for(const g of ['5','6','7','8','9','10','11','12','all']){
    filter.grade=g;
    const visible=availableForms(row);
    if(g==='all')assert.equal(visible.length,all.length,id);
    for(const form of visible)assert.equal(activeForm(row,true,form).id,form.id,id);
    if(g!=='all'&&visible.length){
      const disabled=all.filter(f=>!visible.some(v=>v.id===f.id));
      for(const form of disabled)assert.equal(activeForm(row,true,form).id,visible[0].id,id+' strict grade');
    }
    for(const variant of visible.slice(1))assert.ok(g==='all'||variant.min_grade&&variant.min_grade<=Number(g),id);
    if(g!=='all'&&Number(id.slice(1))>48&&law.min_grade===Number(g)+1)
      assert.ok(visible.every(f=>f.representation!=='vector'),id);
    if(id==='P059')assert.equal(activeForm(row).id,['all','12'].includes(g)?'dot':Number(g)>=9?'source':'parallel');
  }
}
// Defining equations preserve the declared school units, not an arbitrary dimensional decomposition.
const PU=new Function('MatchinML',require('node:fs').readFileSync(path.resolve(__dirname,'../../Projection/src/units.js'),'utf8')+'\nreturn ProjectionUnits;')(ML);
const resolver=PU.create({quantities:{quantities},units:require('../../Fis_data/units.json'),formulas:catalog},registry);
for(const [qid,lawId,unit] of [
  ['C006','P093','Ф/м'],['C009','P123','Дж·с'],['C002','P035','Дж·с'],
  ['Q016','P018','Дж/(кг·К)'],['Q017','P019','Дж/кг'],['Q018','P020','Дж/кг']
]){
  const result=resolver.resolve(qid);
  assert.equal(result.kind,'from_formula',qid);
  assert.equal(result.law_id,lawId,qid);
  assert.equal(PU.format(result,'ru'),unit,qid);
  assert.equal(result.factor,1,qid);
}
console.log({laws:ids.size,variants,lines,relations,errors:errors.length});
if(errors.length){console.error(errors.slice(0,30));process.exitCode=1;}
