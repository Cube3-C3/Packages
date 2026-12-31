'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8'),json=p=>JSON.parse(read(p));
require('./content-policy.fixture.cjs');
const raw=require('./law-registry.fixture.cjs').formulas,usages=require('./physical-registry.fixture.cjs').usage;
const {hydrateFormulaCatalog:decode}=require('../../shared/formula_catalog.cjs'),catalog=decode(raw,usages);
const by=(c,id)=>c.formulas.find(l=>l.law_id===id);
const html=read('Projection/index.html'),filter={grade:'all'};
const api=new Function('filter',html.slice(html.indexOf('const formsFor='),html.indexOf('function renderFormula('))+'\nreturn {formsFor,availableForms,activeForm,presentationText,distinctFormAlternatives};')(filter);
const row=id=>({id,source:'formulas',raw:by(catalog,id)});
const refs=[['P002','states','P002'],['P005','cartesian_vector','P005'],['P010','signed','P010'],['P018','states','P018'],['P023','magnitude','P023'],['P026','angle','P026'],['P028','states','P028'],['P048','source','P047'],['P126','parallelogram','P126'],['P127','rhombus','P127'],['P134','altitude','P133'],['P171','surfaces','P171']];
test('12 redundant stored expressions have direct references; contexts and all law IDs survive',()=>{
 const form=(c,id,f)=>f==='source'?by(c,id):by(c,id).forms.variants.find(v=>v.id===f);
 assert.equal(raw.formulas.length,172);
 const found=raw.formulas.flatMap(l=>[l,...l.forms?.variants||[]].filter(f=>f.expression_ref));
 assert.equal(found.length,refs.length);
 for(const [id,f,target] of refs){
  const stored=form(raw,id,f),hydrated=form(catalog,id,f);
  assert.equal(stored.expression_ref,target+'/source');
  assert.ok(!Object.hasOwn(stored,f==='source'?'expression':'lines'));
  assert.equal(f==='source'?hydrated.expression:hydrated.lines[0],by(catalog,target).expression);
  assert.deepEqual(hydrated.conditions,stored.conditions);
  assert.equal(hydrated.components.length,stored.components.length);
 }
 assert.equal(by(catalog,'P047').comparison.topology,'series');
 assert.equal(by(catalog,'P048').comparison.topology,'parallel');
 assert.notEqual(by(catalog,'P047').components[1].role,by(catalog,'P048').components[1].role);
 assert.notEqual(form(catalog,'P059','normal').conditions[1],form(catalog,'P078','isochoric').conditions[1]);
 assert.ok(!form(raw,'P059','normal').expression_ref&&!form(raw,'P078','isochoric').expression_ref);
});
test('invalid expression reference (missing, conflicts, chained, cross-context alias) fails',()=>{
 const invalid=(mutate,regexp=/Invalid expression reference/)=>{const copy=structuredClone(raw);mutate(copy);assert.throws(()=>decode(copy,usages),regexp);};
 invalid(c=>by(c,'P048').expression_ref='missing/source');
 invalid(c=>by(c,'P048').expression_ref='P048/source');
 invalid(c=>by(c,'P048').expression='P=P');
 invalid(c=>by(c,'P002').forms.variants[0].expression_ref='P048/source',/Invalid same-context alias/);
 invalid(c=>by(c,'P134').forms.variants.find(v=>v.id==='altitude').same_context=true,/Invalid same-context alias/);
 // A 1.3 catalogue without references remains readable.
 const previous=structuredClone(raw);previous.schema_version='1.3.0';delete previous.normalization.form_expression;
 for(const l of previous.formulas)for(const f of [l,...l.forms?.variants||[]])if(f.expression_ref){const [id]=f.expression_ref.split('/');f[f===l?'expression':'lines']=f===l?by(raw,id).expression:[by(raw,id).expression];delete f.expression_ref;delete f.same_context;}
 assert.equal(decode(previous,usages).formulas.length,172);
});
test('school profile picks finite changes and customary magnitudes; advanced forms remain addressable',()=>{
 filter.grade='9';assert.equal(api.activeForm(row('P004')).lines[0],'x=x_[0]+v_[0]t+(at^2)/(2)');
 const expected={P005:'F=ma',P014:'F_[упр]=kx',P022:'pV=νRT',P028:'ε=−(ΔΦ)/(Δt)',P117:'ω=(Δϕ)/(Δt)',P118:'ε=(Δω)/(Δt)'};
 for(const [id,line] of Object.entries(expected)){
  const r=row(id);for(let grade=r.raw.min_grade;grade<=11;grade++){filter.grade=String(grade);assert.equal(api.activeForm(r).lines[0],line,id);}
 }
 for(const id of ['P117','P118']){
  const r=row(id);
  for(const grade of ['9','10','11']){
   filter.grade=grade;assert.equal(api.activeForm(r).id,'finite_average');
   assert.ok(api.availableForms(r).every(f=>f.id!=='source'));
   assert.match(api.activeForm(r).conditions[1],/средн/);
   assert.match(api.activeForm(r).conditions[1],/совпадает с мгновенн/);
  }
  filter.grade='all';assert.equal(api.activeForm(r).id,'source');assert.match(api.activeForm(r).lines[0],/\bd[ϕω]/u);
 }
 for(const id of ['P006','P007','P013','P026','P050','P051','P059','P061']){
  const r=row(id);filter.grade='11';assert.doesNotMatch(api.activeForm(r).lines.join(' '),/vec\(/u,id);
  filter.grade='all';assert.match(api.activeForm(r).lines.join(' '),/vec\(/u,id);
 }
 filter.grade='11';assert.equal(api.activeForm(row('P068')).id,'gauge');
 assert.match(api.activeForm(row('P028')).conditions[1],/Один виток/);
});
test('spelling aliases are not repeated in other-form choices, contextual variants remain available',()=>{
 filter.grade='all';
 for(const [id,f,target] of refs.filter(([id,f,target])=>id===target&&by(raw,id).forms.variants.find(v=>v.id===f)?.same_context)){
  const r=row(id),all=api.formsFor(r);
  for(const selected of [all.find(x=>x.id==='source'),all.find(x=>x.id===f)]){
   assert.ok(!api.distinctFormAlternatives(r,selected).some(v=>v.id==='source'||v.id===f),id);
  }
  assert.ok(api.availableForms(r).some(x=>x.id===f),id);
 }
 for(const [id,f] of [['P126','parallelogram'],['P127','rhombus'],['P171','surfaces']]){
  const r=row(id);assert.ok(api.distinctFormAlternatives(r,api.formsFor(r)[0]).some(v=>v.id===f),id);
 }
});
test('logarithmic inverse directions retain their separate execution roles but have one knowledge presentation',()=>{
 const rules=require('./law-registry.fixture.cjs').transformations.rules;
 const forward=rules.find(r=>r.rule_id==='T100'),reverse=rules.find(r=>r.rule_id==='T101');
 assert.equal(forward.mode,'normalize');assert.equal(reverse.mode,'manual_only');assert.equal(reverse.presentation_alias_of,forward.rule_id);
 const fn=new Function(html.slice(html.indexOf('function distinctRulePresentations('),html.indexOf('function collapseKnowledgePosts('))+'\nreturn distinctRulePresentations;')();
 const rows=[forward,reverse].map(raw=>({source:'transformations',id:raw.rule_id,key:'transformations:'+raw.rule_id,raw}));
 assert.deepEqual(fn(rows),[rows[0]]);assert.deepEqual(fn([rows[1]]),[rows[1]]);
});
test('actual Matchin readPhysicalForm imports every hydrated source and variant',()=>{
 const core=new Function('URLSearchParams','location',read('Matchin/algebra.js')+'\n'+read('Dotchin/editor-core.js')+'\n'+read('Matchin/editor-core.js')+'\nreturn createMatchinEditorCore(()=>({}));')(URLSearchParams,{search:'',href:'https://matchin.test/'});
 const bundle={physicalLaws:catalog.formulas,applicability:json('Fis_data/applicability.contexts.json').records};
 let forms=0,lines=0;
 for(const l of catalog.formulas)for(const f of [{id:'source',lines:[l.expression]},...l.forms?.variants||[]]){
  const result=core.physics.readPhysicalForm(l.law_id,f.id,bundle);
  assert.equal(result.trees.length,f.lines.length,l.law_id+'/'+f.id);forms++;lines+=result.trees.length;
 }
 assert.equal(forms,403);assert.equal(lines,413);
 // Deleted rearrangements must not be reintroduced as runtime forms or choices.
 const retired=[['P004','school_coordinate','source'],['P010','image_distance','signed'],['P017','cosine','source'],['P022','pressure','source'],['P029','resolved','source'],['P036','balance','source'],['P066','mass','source'],['P066','volume','source'],['P067','force','source'],['P069','gain','source'],['P072','specific','source'],['P073','mass','source'],['P073','particles','count'],['P075','rms_energy','rms'],['P079','change','source'],['P080','specific','source'],['P080','mass','source'],['P082','ratio','source'],['P083','difference','source'],['P087','force','field'],['P089','energy','source'],['P090','work','source'],['P095','material','source'],['P097','inverse','source'],['P101','balance','source'],['P102','period','source'],['P104','wavelength','period'],['P104','frequency','source'],['P107','inverse','source'],['P109','speed','source'],['P110','focus','source'],['P112','angle','source'],['P116','mass','source']];
 for(const [id,oldId,canonical] of retired){
  const r=row(id),all=api.formsFor(r);
  assert.ok(!all.some(f=>f.id===oldId),id+'/'+oldId);
  assert.ok(all.some(f=>f.id===canonical),id+'/'+canonical);
 }

});
