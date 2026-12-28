'use strict';
require('./content-policy.fixture.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8'),json=p=>JSON.parse(read(p));
const html=read('Projection/index.html'),catalogs={usages:require('./physical-registry.fixture.cjs').usage,quantities:require('./physical-registry.fixture.cjs').quants,domains:json('Fis_data/domains.json'),filters:json('Fis_data/Ontology/filter_ontology.json'),knowledgeContexts:json('math_data/knowledge.contexts.json'),transformations:require('./law-registry.fixture.cjs').transformations,inference:require('./law-registry.fixture.cjs').inference,formulas:require('./law-registry.fixture.cjs').formulas,blocks:json('math_data/block_registry.json')};
const chunk=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>i,a);return html.slice(i,j);};
const D=new Function(chunk('const ProjectionData = ','\n</script>')+'\nreturn ProjectionData;')();
const rows=D.records(catalogs);
const filter={grade:'all',contentView:'general'},snapshot={data:catalogs},subjects=new Set(['physics','arithmetic','algebra','geometry','logic']),topics=new Set();
const code=chunk('const formsFor=','function renderFormula(')+chunk('const label=(s)','function matches(row)')+chunk('function knowledgeKey(p)','function collapseKnowledgePosts(records)');
const api=new Function('D','filter','snapshot','subjects','topics','$','t','let view="feed",author="",state={lang:"ru"};'+code+'\nreturn {globalSubjects,topicDefs,topicMatches,schoolTopicMatches,gradeVisible,feedUsages};')(D,filter,snapshot,subjects,topics,()=>({value:''}),(ru,en)=>ru);
const hidden=new Function(chunk('function topicBarHidden(','let topicScrollAnchor=')+'return topicBarHidden;')();
let checks=0;const check=(v,m)=>{assert.ok(v,m);checks++;};
const groups=catalogs.filters.feed_context.groups;
const expected={5:['arithmetic','geometry'],6:['arithmetic','geometry'],7:['physics','arithmetic','algebra','geometry'],8:['physics','arithmetic','algebra','geometry','logic'],9:['physics','arithmetic','algebra','geometry','logic'],10:['physics','arithmetic','algebra','geometry','logic'],11:['physics','arithmetic','algebra','geometry','logic'],12:groups.map(g=>g.id),all:groups.map(g=>g.id)};
const key=(source,id)=>rows.find(r=>r.source===source&&r.id===id);
for(const [g,ids] of Object.entries(expected)){
 filter.grade=g;
 check(api.globalSubjects().map(x=>x[0]).join()===ids.join(),'subjects '+g);
 const defs=api.topicDefs(),order=defs.map(x=>x.key);
 check(new Set(order).size===order.length,'unique topic keys '+g);
 check(defs.every(d=>ids.includes(d.group)),'topic group horizon '+g);
 if(g!=='all'){
  check(defs.every(d=>d.min_grade<=Number(g)),'strict topic horizon '+g);
  const ranking=catalogs.filters.feed_context.ranking[g]??groups.flatMap(group=>(group.topics_source==='physics.feed_tags'?catalogs.filters.subjects.find(s=>s.id==='physics').feed_tags:group.topics||[]).map(t=>group.id+':'+t.id));
  check(order.join()===ranking.join(),'exact deterministic rank '+g);
 }
 check(api.topicDefs().map(x=>x.key).join()===order.join(),'repeatable ranking '+g);
 const eligible=rows.filter(r=>api.gradeVisible(r)&&api.topicMatches(r));
 if(g==='5'||g==='6'){
  // The geometry subject is available in grades 5–6; shared quantities may retain a physics registry identity.
  check(eligible.every(r=>r.subject==='mathematics'||r.source==='quantities'&&
   api.feedUsages(r).length>0&&api.feedUsages(r).every(u=>u.domains.some(d=>['geometry','graphs'].includes(d)))),'no physics-only rows or roles '+g);
  check(api.topicDefs().some(d=>d.key==='geometry:measurements'),'early geometry topic '+g);
  check(eligible.some(r=>r.source==='formulas'&&r.raw.domain==='geometry'),'geometry formulas available '+g);
  check(!eligible.some(r=>r.source==='transformations'&&['powers','roots','logarithms'].includes(r.raw.family)),'no algebra through arithmetic fallback '+g);
 }
}
filter.grade='5';
check(api.topicMatches(key('inference','E031')),'early number knowledge retained');
check(api.topicMatches(key('transformations','T015')),'arithmetic fraction topic');
check(!api.topicMatches(key('formulas','P001')),'physics strict 7');
filter.grade='7';
check(api.topicMatches(key('formulas','P001')),'mechanics available');
check(!api.topicMatches(key('formulas','P009')),'electromagnetism strict 8');
check(!api.topicMatches(key('transformations','T033')),'roots strict 8');
check(!api.topicMatches(key('transformations','T039')),'trigonometry strict 10');
check(!api.topicMatches(key('transformations','T089')),'logarithms strict 11');
filter.grade='8';
check(api.topicMatches(key('formulas','P009')),'electricity now available');
check(api.topicMatches(key('transformations','T033')),'roots now available');
check(!api.feedUsages(key('quantities','Q008')).some(u=>u.name_id==='S025'),'oscillation role beyond topic horizon');
filter.grade='9';
check(api.feedUsages(key('quantities','Q008')).some(u=>u.name_id==='S025'),'oscillation role available');
topics.add('algebra:logarithms');
check(api.topicMatches(key('transformations','T033')),'hidden selection ignored');
filter.grade='11';
check(!api.topicMatches(key('transformations','T033')),'visible selection filters its subject');
check(api.topicMatches(key('transformations','T089')),'selected topic matches');
filter.grade='all';
check(api.topicDefs().some(t=>t.key==='physics:quantum'),'all restores topics');
check(api.topicMatches(key('formulas','P035')),'all restores physical law');
check(!hidden(50,0,true),'top always shows');
check(hidden(40,55,false),'downward hides');
check(!hidden(90,75,true),'upward reveals');
check(hidden(50,53,true)&&!hidden(50,53,false),'small movement does not flicker');
check(html.indexOf('id="topicBar"')<html.indexOf('id="searchPanel"')&&html.indexOf('id="topics"')<html.indexOf('id="contextMenu"'),'topic filter restored above feed');
check(html.includes("window.addEventListener('scroll',syncTopicBar,{passive:true})"),'scroll listener');
console.log('PASS',checks,'topic ontology, deterministic ranking, feed horizon and scroll checks');
