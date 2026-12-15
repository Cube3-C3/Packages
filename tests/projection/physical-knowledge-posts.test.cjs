'use strict';
require('./content-policy.fixture.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname,'../../Projection/index.html'),'utf8');
const contexts=require('../../math_data/knowledge.contexts.json');
const catalog=require('../../Fis_data/physi_formulas.catalog.json');
const chunk=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>i,a);return html.slice(i,j);};
const D=new Function(chunk('const ProjectionData = ','\n</script>')+'\nreturn ProjectionData;')();
const rows=D.records({formulas:catalog});
const byKey=new Map(rows.map(r=>[r.key,r]));
const snapshot={data:{knowledgeContexts:contexts}},filter={grade:'all'};
const code=chunk('function classWeight(','let relevanceSeed=')+chunk('const formsFor=','function matchesContentView(')+chunk('function knowledgeKey(','function bothSidesTitle()');
const api=new Function('snapshot','filter','view','favs',code+'\nreturn {gradeVisible,activeForm,collapseKnowledgePosts};')(snapshot,filter,'feed',new Set());
const posts=contexts.posts.filter(p=>p.groups.some(g=>g.rules.some(r=>r.source==='formulas')));
assert.deepEqual(posts.map(p=>p.id),['conservation-laws','efficiency','quantity-of-heat']);
const seen=new Set();
for(const p of posts){
 const ids=p.groups.flatMap(g=>g.rules.map(r=>r.id));
 for(const id of p.preview)assert.ok(ids.includes(id),id);
 for(const g of p.groups)for(const r of g.rules){
  assert.equal(r.source,'formulas');
  const key=r.source+':'+r.id,row=byKey.get(key);
  assert.ok(row,key);assert.equal(r.min_grade,row.raw.min_grade);assert.ok(!seen.has(key),key);assert.ok(!row.raw.comparison,key);seen.add(key);
 }
}
assert.equal(seen.size,12);
let checks=0;
for(const grade of ['5','6','7','8','9','10','11','all']){
 filter.grade=grade;
 const visible=rows.filter(api.gradeVisible),out=api.collapseKnowledgePosts(visible);
 const flat=out.flatMap(r=>r.knowledgeGroups?r.knowledgeGroups.flatMap(g=>g.members):[r]);
 assert.deepEqual(flat.map(r=>r.key).sort(),visible.map(r=>r.key).sort(),'No lost or repeated formula at '+grade);
 for(const p of posts){
  const ids=p.groups.flatMap(g=>g.rules.map(r=>r.id)).filter(id=>visible.some(r=>r.id===id));
  const post=out.find(r=>r.knowledgePost?.id===p.id);
  assert.equal(!!post,!!ids.length,grade+'/'+p.id);
  if(post){
   assert.deepEqual(post.knowledgeGroups.flatMap(g=>g.members.map(r=>r.id)),ids);
   for(const member of post.knowledgeGroups.flatMap(g=>g.members))assert.ok(api.activeForm(member)?.lines.length,member.id);
  }
  checks++;
 }
}
const calls=[];
const make=(tag,txt,cls)=>({tag,txt,cls,append(){}});
const projection=new Function('make','ruleProjection','renderMath','activeForm','presentationText',chunk('function knowledgeMemberProjection(','function knowledgeCard(')+'return {knowledgeMemberProjection,knowledgeMemberConditions};')(make,r=>{calls.push(['rule',r.id]);return {};},(r,z,o)=>calls.push(['formula',r.id,o.form.id]),api.activeForm,(r,k)=>r.raw[k]);
filter.grade='9';
projection.knowledgeMemberProjection(byKey.get('formulas:P055'));
projection.knowledgeMemberProjection({source:'inference',id:'test'});
assert.deepEqual(calls,[['formula','P055','vector'],['rule','test']]);
assert.deepEqual(projection.knowledgeMemberConditions(byKey.get('formulas:P055')),[byKey.get('formulas:P055').raw.conditions]);
console.log('PASS',posts.length,'physical posts,',seen.size,'laws,',checks,'grade/post scenarios; shared renderer dispatch');
