'use strict';
require('./content-policy.fixture.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const readJson=p=>JSON.parse(read(p));
const html=read('Projection/index.html');
const chunk=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>i,a);return html.slice(i,j);};
const mlEnd='return Object.freeze({registryFrom,normalize,compile,parts,render,settle});';
const ML=new Function('const structuredClone=x=>JSON.parse(JSON.stringify(x));\n'+html.slice(html.indexOf('const MatchinML ='),html.indexOf(mlEnd)+mlEnd.length)+'\n})();return MatchinML;')();
const D=new Function(chunk('const ProjectionData = ','\n</script>')+'\nreturn ProjectionData;')();
const rows=D.records({usages:require('./physical-registry.fixture.cjs').usage,quantities:require('./physical-registry.fixture.cjs').quants,formulas:require('./formula-catalog.fixture.cjs')});
const code=chunk('const formsFor=','function renderFormula(')+chunk('function classWeight(','const rowDomains=')+chunk('function splitTopLogic(','function logicalColumns(')+chunk('function knowledgeKey(p)','function collapseKnowledgePosts(records)')+chunk('let quantityIndex=new Map()','const representationLabel=')+chunk('const unvector=','function contextTitle(')+chunk('function relatedLawGroups(','function relatedLaws(');
const filter={grade:'11',sort:'relevance',contentView:'general'};
const api=new Function('filter','rows','MatchinML','let snapshot=null;const compare=(a,b)=>a.key.localeCompare(b.key);'+code+'\n({quantityIndex,lawIndex,reverseIndex}=indexKnowledge(rows));return {availableForms,componentsIn,relatedLawGroups,directlyExpressed,quantityIndex,lawIndex,usageContext,activeForm,gradeVisible,roleContextVisible,relevanceWeight,weightedSequence,reverseIndex,setSeed(s){relevanceSeed=s;}};')(filter,rows,ML);
const law=id=>api.lawIndex.get('formulas:'+id);
const q=id=>api.quantityIndex.get(id);
const ctx=(id,symbol)=>{const u=q(id).usages.find(u=>u.symbol===symbol);assert.ok(u,id+':'+symbol);return {symbol:u.symbol,usageId:u.name_id,usageRole:u.role};};
const ids=groups=>groups.map(g=>g.map(x=>x.law.id));
const sorted=groups=>ids(groups).map(g=>g.filter(id=>Number(id.slice(1))<=48).sort());
let checks=0;const check=(v,m)=>{assert.ok(v,m);checks++;};
api.setSeed(42);
check(JSON.stringify(sorted(api.relatedLawGroups(q('Q012'),ctx('Q012','U'))))===JSON.stringify([['P039','P040'],['P009'],['P028'],[]]),'voltage four-category priority');
check(JSON.stringify(sorted(api.relatedLawGroups(q('Q012'),ctx('Q012','ε'))))===JSON.stringify([['P028'],[],['P039','P040'],['P009']]),'EMF changes role priority');
const length=sorted(api.relatedLawGroups(q('Q008'),ctx('Q008','x')));
check(length[0].includes('P017')&&length[1].includes('P008')&&length[2].includes('P033')&&length[3].includes('P001'),'all four groups populated for coordinate');
check(api.directlyExpressed(law('P037'),law('P037').raw.components[0]),'conjunctive equalities have isolated left side');
check(!api.directlyExpressed(law('P029'),law('P029').raw.components[0]),'reciprocal is not isolated quantity');
check(api.directlyExpressed(law('P030'),law('P030').raw.components[0]),'isolated indexed resistance');
check(api.directlyExpressed(law('P005'),law('P005').raw.components[0]),'vector lhs matches registered component');
check(api.directlyExpressed(law('P003'),law('P003').raw.components[0]),'school vector form isolates coordinate');
check(api.directlyExpressed(law('P007'),law('P007').raw.components[0]),'vector apparatus scalar energy lhs');
for(const g of ['5','6','7','8','9','10','11','all']){
 filter.grade=g;
 for(const quantity of api.quantityIndex.values())for(const usage of quantity.usages){
  const context={symbol:usage.symbol,usageId:usage.name_id,usageRole:usage.role};
  if(!api.roleContextVisible(quantity,context))continue;
  const groups=api.relatedLawGroups(quantity,context),flat=groups.flat();
  check(new Set(flat.map(e=>e.law.key)).size===flat.length,'no repeated law');
  check(flat.every(e=>api.gradeVisible(e.law)),'grade horizon');
  check(JSON.stringify(ids(groups))===JSON.stringify(ids(api.relatedLawGroups(quantity,context))),'stable order');
  for(const [rank,group] of groups.entries()){
   for(const e of group){
    const candidates=e.components.map(c=>[c,api.usageContext(quantity,[c])]).filter(([,u])=>api.roleContextVisible(quantity,u)).map(([c,u])=>(u.usageId===context.usageId?0:2)+(api.directlyExpressed(e.law,c,e.form)?0:1));
    check(rank===Math.min(...candidates),'best rank for each law');
   }
   if(g!=='all')check(group.map(e=>e.law.key).join()===api.weightedSequence(group,e=>api.relevanceWeight(e.law),e=>e.law.key,42).map(e=>e.law.key).join(),'same weighted sequence as feed within group');
  }
  const eligible=(api.reverseIndex.get(quantity.id)||[]).filter(e=>api.gradeVisible(e.law)&&api.availableForms(e.law).some(form=>api.componentsIn(e,form).some(c=>api.roleContextVisible(quantity,api.usageContext(quantity,[c])))));
  check(flat.length===eligible.length,'all eligible registered links retained');
 }
}
filter.grade='7';
const junior=api.relatedLawGroups(q('Q012'),ctx('Q012','U')).flat();
check(junior.every(e=>e.law.id!=='P028'),'hidden senior EMF law');
filter.grade='11';filter.sort='old';
const ordered=api.relatedLawGroups(q('Q012'),ctx('Q012','U'));
check(ordered.every(g=>g.every((e,i)=>!i||g[i-1].law.key.localeCompare(e.law.key)<=0)),'explicit non-relevance order within category');
console.log('PASS',checks,'related formula priority checks');
