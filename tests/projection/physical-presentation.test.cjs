'use strict';
require('./content-policy.fixture.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const readJson=p=>JSON.parse(read(p));
const html=read('Projection/index.html'),catalog=require('./formula-catalog.fixture.cjs');
const rows=catalog.formulas.map(raw=>({source:'formulas',id:raw.law_id,key:'formulas:'+raw.law_id,raw}));
const filter={grade:'all',contentView:'general'};
const code=html.slice(html.indexOf('const formsFor='),html.indexOf('function renderFormula('));
const api=new Function('filter',code+'\nreturn {formsFor,schoolFormId,activeForm,matchesContentView,presentationText};')(filter);
const mlEnd='return Object.freeze({registryFrom,normalize,compile,parts,render,settle});';
const ML=new Function('const structuredClone=x=>JSON.parse(JSON.stringify(x));\n'+html.slice(html.indexOf('const MatchinML ='),html.indexOf(mlEnd)+mlEnd.length)+'\n})();return MatchinML;')();
const registry=ML.registryFrom(readJson('math_data/block_registry.json'));
let checks=0;const check=(v,m)=>{assert.ok(v,m);checks++;};
const byId=id=>rows.find(r=>r.id===id);
const expectedVector={P002:['delta',9],P003:['school_vector',10],P004:['school_vector',10],P005:['cartesian_vector',null],P006:['direction',null],P007:['dot',null],P011:['cross',null],P013:['direction',null],P014:['direction',null],P023:['vector',null],P024:['cross',null],P026:['dot',null]};
const onlyVector=new Set(['P002']);
const scalarOverrides={P004:'source',P005:'magnitude',P014:'magnitude',P018:'delta',P022:'amount',P028:'single_turn',P010:'signed',P023:'magnitude',P026:'angle'};
for(const r of rows.filter(row=>Number(row.id.slice(1))<=48)){
 const p=r.raw.school_presentation,expected=expectedVector[r.id];
 check(!!p,'explicit profile '+r.id);
 check(p.scalar_form===(onlyVector.has(r.id)?null:scalarOverrides[r.id]||'source'),'scalar reference '+r.id);
 check(p.vector_form===(expected?.[0]||null)&&p.vector_min_grade===(expected?.[1]??null),'vector reference and threshold '+r.id);
 for(const id of [p.scalar_form,p.vector_form,p.extended_form].filter(Boolean)){
  const form=api.formsFor(r).find(f=>f.id===id);
  check(!!form,'resolves '+r.id+' '+id);
  check(form.lines.length===1&&!['projection'].includes(form.representation)&&form.notation!=='expanded','one nonprojected line '+r.id+' '+id);
  check(!!ML.compile(form.lines[0],registry,{physics:true,symbolic:true}),'actual formula compiles '+r.id+' '+id);
 }
 for(const g of ['5','6','7','8','9','10','11','12','all']){
  filter.grade=g;
  const advanced=g==='12'||g==='all';
  const general=advanced&&p.extended_form?p.extended_form:expected&&(advanced||expected[1]!==null&&Number(g)>=expected[1])?expected[0]:p.scalar_form;
  for(const view of ['general','scalar','expanded']){
   filter.contentView=view;
   const should=view==='scalar'?(p.scalar_form||(advanced||Number(g)>=9?'axis_delta':general)):general;
   check(api.schoolFormId(r)===should,'class selection '+r.id+' '+g);
   check((api.activeForm(r,true,'axes')?.id||null)===should,'old form request cannot override '+r.id+' '+g);
   check(api.matchesContentView(r)===!!should,'content view eligibility '+r.id+' '+g);
  }
 }
}
filter.grade='9';check(api.activeForm(byId('P013')).id==='source','Archimedes scalar in 9');
filter.grade='10';check(api.activeForm(byId('P013')).id==='source','Archimedes familiar magnitude in 10');
check(api.activeForm(byId('P007')).id==='source','kinetic energy scalar in 10');
filter.grade='11';check(api.activeForm(byId('P007')).id==='source','kinetic energy familiar magnitude in 11');
check(api.activeForm(byId('P023')).id==='magnitude','Ampere magnitude in 11');
filter.grade='all';check(api.presentationText(byId('P007'),'conditions')[1].includes('вектор скорости'),'compatible vector condition in all');
check(api.presentationText(byId('P013'),'name')[1]==='Сила Архимеда','vector title in all');check(api.activeForm(byId('P023')).id==='vector','cross product in all');
check(api.activeForm(byId('P009')).id==='source','Ohm law stays compact');
for(const id of ['P003','P004']){
 const r=byId(id);
 for(const g of ['8','9','10','11','12','all']){
  filter.grade=g;const f=api.activeForm(r);
  check(['all','12'].includes(g)?f.lines[0].includes('Δvec(r)'):!f.lines[0].includes('vec(r)'),'extended form in advanced profile '+id+' '+g);
  if(!['all','12'].includes(g))check(ML.normalize(f.lines[0],true).startsWith(Number(g)>=10?'vec(x)=vec(x_[0])+':'x=x_[0]+'),'coordinate form '+id+' '+g);
 }
}
console.log('PASS',checks,'deterministic physical presentation checks');
