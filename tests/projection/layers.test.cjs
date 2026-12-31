'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const source = name => read('Projection/src/' + name + '.js');

// Load complete source files in the same lexical scope as the standalone page.
// No document, window, storage, network, or test renderer is required.
function model() {
  const files = ['data','matchin','state','forms','context','../../shared/class-weight','relevance','selection','logic',
    'composition','circuit-pairs','compose-feed','indexes','validation','snapshot','studies'];
  return new Function(files.map(source).join('\n') + `
    const D=ProjectionData, t=ru=>ru;
    return {
      load:(fetcher,scenes=null)=>loadKnowledge('dev',fetcher,snapshot,true,scenes),
      current:()=>snapshot,filter,gradeVisible,topicDefs,relevanceWeight,activeForm,availableForms,formsFor,feedUsages,
      scope(group){subjects=new Set([group]);topics.clear();},
      install(next){
        installKnowledge(next);
        subjects=new Set(contextGroups().map(group=>group.id));
      },
      feed(search){
        filter.search=search;
        return composeFeed(rows,studyRecords());
      },
      toggleFavorite, migrate:()=>migrateFavorites(rows), favorites(){view='favorites';}, selectedFavorites:()=>[...favs], type:type=>filter.type=type
    };`)();
}
const fetchLocal = async url => ({
  ok:true, json:async()=>JSON.parse(read(url.slice(3)))
});

test('failed refresh leaves every published index on the previous revision', async () => {
  const api=model();
  const first=await api.load(fetchLocal);
  api.install(first);
  const [id,edges]=first.reverseIndex.entries().next().value;
  assert.ok(first.rows.includes(first.quantityIndex.get(id)));
  assert.equal(first.lawIndex.get(edges[0].law.key),edges[0].law);
  await assert.rejects(api.load(async url=>{
    const data=await (await fetchLocal(url)).json();
    if(data.posts)(data.links??=[]).push(['unknown:a','unknown:b']);
    return {ok:true,json:async()=>data};
  }),/Missing link/);
  assert.equal(api.current(),first);
  assert.equal(first.reverseIndex.get(id),edges);
});

test('catalog composes cards and quantity contexts without DOM and keeps favorites', async () => {
  const api=model();
  const snapshot=await api.load(fetchLocal);
  api.install(snapshot);
  const order=snapshot.rows.map(r=>r.key);
  const all=api.feed('');
  assert.ok(all.studies.some(r=>r.circuitPairs));
  assert.ok(!all.hits.some(r=>r.circuitPairs||r.knowledgePost?.scene));
  assert.ok(all.studies.some(r=>r.id==='triangle-congruence'));
  assert.ok(!all.hits.some(r=>r.source==='geometry'||r.raw?.comparison));
  assert.ok(all.hits.some(r=>r.operationMembers));
  assert.ok(all.hits.some(r=>r.knowledgePost));
  assert.ok(all.quantities.length && all.quantities.every(e=>e.context.symbol));
  const key='formulas:P022';
  assert.ok(api.feed('P022').hits.some(r=>r.key===key));
  assert.deepEqual(snapshot.rows.map(r=>r.key),order);
  api.favorites();
  assert.equal(api.toggleFavorite(key),true);
  assert.deepEqual(api.feed('').hits.map(r=>r.key),[key]);
  assert.equal(api.toggleFavorite(key),false);
  assert.deepEqual(api.feed('').hits,[]);
});

test('all registered structural blocks form one list without invented school levels',async()=>{
 const api=model(),snapshot=await api.load(fetchLocal);
 api.install(snapshot);
 const ids=snapshot.rows.filter(r=>r.source==='blocks').map(r=>r.key).sort();
 for(const grade of ['12','all']){
  api.filter.grade=grade;
  api.type('blocks');
  const hits=api.feed('').hits;
  assert.equal(hits.length,1,grade);
  const post=hits[0];assert.equal(post.key,'knowledge-post:structure-blocks',grade);
  assert.deepEqual(post.knowledgeGroups.flatMap(g=>g.members.map(m=>m.key)).sort(),ids,grade);
  assert.equal(new Set(ids).size,19);
  assert.ok(post.knowledgeGroups.every(g=>g.rules.every(r=>r.min_grade==null)));
  assert.equal(api.feed('structure-blocks').hits[0].key,post.key);
 }
 api.filter.grade='5';api.scope('arithmetic');
 const junior=api.feed('').hits;
 assert.equal(junior.length,1);
 assert.ok(junior[0].knowledgeGroups.flatMap(g=>g.members).some(m=>m.id==='number'));
 assert.ok(junior[0].knowledgeGroups.flatMap(g=>g.members).every(m=>m.definition.feed_group==='arithmetic'||['numeric','operation'].includes(m.raw.family)));
});

test('a static series of blocks is registered by JSON alone with unclassified members',async()=>{
 const api=model(),scenes=await import('../../Projection/scenes/studies.mjs');
 const snapshot=await api.load(async url=>{
  const data=await (await fetchLocal(url)).json();
  if(url.endsWith('/knowledge.contexts.json'))data.posts.push({
   id:'audit-block-series',name:['Blocks','Блоки'],description:['Probe','Проверка'],static_series:true,keep_members:true,
   groups:[{id:'structure',name:['Structure','Структура'],rules:[{source:'blocks',id:'number'},{source:'blocks',id:'function'}]}]
  });
  return {ok:true,json:async()=>data};
 },scenes);
 api.install(snapshot);
 for(const grade of ['12','all']){
  api.filter.grade=grade;
  const item=api.feed('audit-block-series').studies.find(s=>s.id==='audit-block-series');
  assert.ok(item,grade);
  assert.deepEqual(item.series.groups.flatMap(g=>g.members.map(m=>m.key)),['blocks:number','blocks:function']);
  assert.ok(item.weight>0);
 }
});
test('construction migration preserves source addresses and old favorites',async()=>{
 const api=model(),snapshot=await api.load(fetchLocal);
 api.install(snapshot);api.filter.grade='all';
 const all=api.feed('');
 assert.deepEqual(all.hits.filter(r=>r.knowledgePost).length,18);
 assert.equal(all.studies.filter(r=>r.key==='etudes:series-parallel').length,1);
 assert.equal(all.studies.filter(r=>r.key==='etudes:triangle-congruence').length,1);
 for(const id of ['P029','P030','P047','P048']){
  const result=api.feed(id);
  assert.ok(result.ordinary.some(r=>r.id===id),'direct address '+id);
  assert.ok(result.studies.some(r=>r.key==='etudes:series-parallel'),'study result '+id);
  assert.ok(!result.hits.some(r=>r.id===id),'no second tile '+id);
 }
 api.type('laws');
 assert.ok(api.feed('P029').hits.some(r=>r.id==='P029'),'law filter retains the original law');
 api.type('all');
 api.toggleFavorite('collection:series-parallel');
 api.toggleFavorite('knowledge-post:triangle-congruence');
 api.migrate();api.favorites();
 assert.deepEqual(api.selectedFavorites().sort(),['etudes:series-parallel','etudes:triangle-congruence']);
 const favorites=api.feed('');
 assert.deepEqual(favorites.studies.map(r=>r.key).sort(),api.selectedFavorites().sort());
 assert.equal(favorites.hits.length,0);
});

test('nested posts retain their origin and stale history cannot resolve after refresh',()=>{
  const history=new Function(source('history')+'\nreturn frames;')();
  const origin={};
  const parent=history.create(null,{key:'a'},null,null,origin,origin,{});
  const child=history.create(parent,{key:'b'},null,null,origin,{}, {});
  assert.equal(child.depth,2);
  assert.equal(child.entryOrigin,origin);
  assert.equal(history.get(child.parent),parent);
  history.clear();
  const next=history.create(null,{key:'a'},null,null,origin,origin,{});
  assert.notEqual(next.id,parent.id);
  assert.equal(history.get(parent.id),undefined);
});

test('domain and topic caches follow the catalog, language and grade',()=>{
 const api=new Function(source('context')+source('relevance')+`
  let snapshot,filter={grade:'all'},state={lang:'ru'};
  const label=names=>names[state.lang==='ru'?1:0];
  return {domainClosure,topicDefs,filter,state,load:data=>{snapshot={data}}};`)();
 const data={domains:{domains:{a:{children:['b']}}},filters:{feed_context:{groups:[
  {id:'test',min_grade:5,topics:[{id:'a',min_grade:8,label:['A','А']}]}
 ]}}};
 api.load(data);
 const domains=api.domainClosure(['a']),topics=api.topicDefs();
 assert.equal(api.domainClosure(['a']),domains);
 assert.equal(api.topicDefs(),topics);
 assert.equal(topics[0].name,'А');
 api.state.lang='en';
 assert.equal(api.topicDefs()[0].name,'A');
 api.filter.grade='7';
 assert.deepEqual(api.topicDefs(),[]);
 assert.equal(api.topicDefs(true)[0].allowed.has('b'),true);
 api.load({...data,domains:{domains:{}}});
 assert.equal(api.topicDefs(true)[0].allowed.has('b'),false);
});

test('first year accepts a registered mathematics topic without reclassifying the catalog',async()=>{
 const api=model();
 const fetchYear=level=>async url=>{
  const data=await (await fetchLocal(url)).json();
  const id='analysis_fixture';
  const name=['Analysis fixture','Тестовый раздел анализа'];
  if(url.endsWith('/domains.json'))data.domains[id]={name,parent:'mathematics'};
  if(url.endsWith('/filter_ontology.json'))data.feed_context.groups.push({
   id,label:name,min_grade:12,match_domains:[id],topics:[{id,label:name,min_grade:12}]
  });
  if(url.endsWith('/knowledge.contexts.json'))(data.statements??=[]).push({
   id,kind:'definition',subject:'mathematics',domain:id,min_grade:level,name,description:name
  });
  return {ok:true,json:async()=>data};
 };
 const snapshot=await api.load(fetchYear(12));
 api.install(snapshot);
 const row=snapshot.rows.find(r=>r.id==='analysis_fixture');
 const conductance=snapshot.lawIndex.get('formulas:P041');
 const ungraded={...conductance,raw:{...conductance.raw,min_grade:null}};
 assert.equal(conductance.raw.min_grade,8);
 assert.ok(api.gradeVisible(conductance));
 assert.equal(api.filter.grade,'12');
 assert.equal(api.filter.sort,'relevance');
 assert.equal(api.relevanceWeight(row),1);
 assert.ok(api.feed(row.id).hits.includes(row));
 assert.ok(!api.gradeVisible(ungraded));
 api.filter.grade='11';
 assert.equal(api.relevanceWeight(row),.15);
 assert.ok(!api.topicDefs().some(t=>t.group===row.id));
 assert.ok(!api.feed(row.id).hits.includes(row));
 api.filter.grade='all';
 assert.ok(api.gradeVisible(ungraded));
 assert.equal(ungraded.raw.min_grade,null);
 await assert.rejects(api.load(fetchYear(13)),/Invalid grade/);
});

test('first-year scalar forms use registered components and preserve vector operations on fallback',async()=>{
 const api=model(),snapshot=await api.load(fetchLocal);
 api.install(snapshot);
 const law=id=>snapshot.lawIndex.get('formulas:'+id);
 const before=JSON.stringify(snapshot.data.formulas);
 for(const row of snapshot.lawIndex.values()){
  const extended=row.raw.school_presentation?.extended_form;
  if(extended)assert.equal(api.activeForm(row).id,extended,row.key);
 }
 api.filter.contentView='scalar';
 for(const [id,form,pattern] of [
  ['P002','axis_delta',/a_\[x\]/],['P005','magnitude',/F=ma/],
  ['P011','source',/sin/],['P023','magnitude',/sin/],['P024','source',/sin/],
  ['P026','angle',/cos/],['P059','source',/cos/],['P061','source',/cos/]
 ]){
  const row=law(id),active=api.activeForm(row);
  assert.equal(active.id,form,id);
  assert.match(active.lines[0],pattern);
  const registered=form==='source'?row.raw:row.raw.forms.variants.find(f=>f.id===form);
  assert.equal(active.components,registered.components);
 }
 const vectorOnly=structuredClone(law('P024'));
 vectorOnly.raw.school_presentation.scalar_form=null;
 delete vectorOnly.raw.forms.views.scalar;
 const fallback=api.activeForm(vectorOnly);
 assert.equal(fallback.id,'cross');
 assert.match(fallback.lines[0],/vec\(v\)×vec\(B\)/u);
 assert.equal(JSON.stringify(snapshot.data.formulas),before);
});

test('every classified item and form is reachable by first year in its subject',async()=>{
 const api=model(),scenes=await import('../../Projection/scenes/studies.mjs');
 const snapshot=await api.load(fetchLocal,scenes);
 api.install(snapshot);
 const capture=grade=>{
  api.filter.grade=grade;
  const keys=new Set(),roles=new Set(),forms=new Set(),posts=new Set(),studies=new Set();
  for(const subject of ['physics','arithmetic','algebra','geometry','logic']){
   api.scope(subject);
   const result=api.feed('');
   for(const row of result.ordinary){
    keys.add(row.key);
    if(row.source==='quantities')for(const role of api.feedUsages(row))roles.add(role.name_id);
    if(row.source==='formulas')for(const form of api.availableForms(row))forms.add(row.id+'/'+form.id);
   }
   for(const row of result.hits)if(row.knowledgePost)posts.add(row.knowledgePost.id);
   for(const study of result.studies)studies.add(study.key);
  }
  return {keys,roles,forms,posts,studies};
 };
 const all=capture('all'),year=capture('12');
 for(const key of Object.keys(all))assert.deepEqual(year[key],all[key],key);
 for(const row of snapshot.rows)assert.ok(year.keys.has(row.key),'Unreachable '+row.key);
 assert.equal(year.forms.size,403);
 assert.equal(year.roles.size,116);
 assert.equal(year.studies.size,44);
 assert.equal(year.posts.size,18);
 for(const row of snapshot.lawIndex.values()){
  assert.ok(Number.isInteger(row.raw.min_grade),row.key);
  for(const f of api.formsFor(row))assert.ok(Number.isInteger(f.min_grade),row.key+'/'+f.id);
 }
 for(const row of snapshot.rows.filter(r=>r.usages))
  for(const u of row.usages){
   assert.ok(Number.isInteger(u.min_grade),u.name_id);
   for(const d of Object.values(u.domain_min_grade||{}))assert.ok(Number.isInteger(d),u.name_id);
  }
});

test('both-sides collection follows classified members and uses their highest relevance',async()=>{
 const api=model(),snapshot=await api.load(fetchLocal);
 api.install(snapshot);
 for(const [grade,equalities,inequalities] of [['5',0,0],['6',2,0],['7',5,3],['8',5,15],['12',5,15]]){
  api.filter.grade=grade;
  const card=api.feed('').hits.find(r=>r.key==='collection:both-sides');
  assert.equal(!!card,!!(equalities+inequalities),grade);
  if(!card)continue;
  assert.equal(card.operationMembers.filter(r=>r.raw.min_grade===7).length,equalities,grade);
  assert.equal(card.operationMembers.filter(r=>r.raw.min_grade===8).length,inequalities,grade);
  assert.equal(api.relevanceWeight(card),Math.max(...card.operationMembers.map(api.relevanceWeight)),grade);
 }
});

test('functional both-sides post is separate, searchable, grade-aware and independently favoriteable',async()=>{
 const api=model(),snapshot=await api.load(fetchLocal);
 api.install(snapshot);
 for(const [grade,count] of [['5',0],['6',0],['7',10],['8',46],['9',64],['12',64]]){
  api.filter.grade=grade;
  const card=api.feed('').hits.find(r=>r.key==='collection:both-sides-functions');
  assert.equal(card?.operationMembers.length||0,count,grade);
 }
 api.filter.grade='12';
 const card=api.feed('Действия над обеими частями · Функции').hits.find(r=>r.key==='collection:both-sides-functions');
 assert.equal(card.operationMembers.length,64);
 api.toggleFavorite(card.key);api.favorites();
 assert.deepEqual(api.feed('').hits.map(r=>r.key),[card.key]);
 api.toggleFavorite(card.key);
});

test('classified alternatives respect exact class independently of next-class preview',async()=>{
 const api=model(),snapshot=await api.load(fetchLocal);
 api.install(snapshot);
 const law=id=>snapshot.lawIndex.get('formulas:'+id);
 for(const [id,form,grade] of [
  ['P001','states',7],['P009','potentials',10],['P002','axis_delta',9],
  ['P071','compressible',12],['P011','axis_z',12],['P117','source',12],['P118','source',12]
 ]){
  assert.ok(!api.availableForms(law(id),String(grade-1)).some(f=>f.id===form),id+'/'+form);
  assert.ok(api.availableForms(law(id),String(grade)).some(f=>f.id===form),id+'/'+form);
 }
 api.filter.contentView='scalar';
 api.filter.grade='9';
 assert.equal(api.activeForm(law('P002')).id,'axis_delta');
});

test('geometry studies share searchable statements, relations and grade filters',async()=>{
 const api=model(),snapshot=await api.load(fetchLocal);
 api.install(snapshot);api.scope('geometry');api.filter.grade='all';
 const studies=api.feed('').studies.filter(r=>r.series);
 assert.equal(studies.length,34);
 for(const study of studies){
  for(const g of study.series.groups)for(const m of g.members){
   assert.ok(api.feed(m.id).studies.some(r=>r.id===study.id),m.id);
  }
 }
 for(const [term,id] of [['смежные','angles-intersecting'],['соответственные','angles-parallel'],['биссектриса','halves-distance'],['признак','quadrilaterals'],['вписанный угол','circle-angles'],['синус','height-trig']]){
  assert.ok(api.feed(term).studies.some(r=>r.id===id),term);
 }
 assert.ok([...snapshot.neighbors.get('statements:height')].some(r=>r.id==='P132'));
 api.type('statements');assert.ok(api.feed('медиана').hits.some(r=>r.id==='median'));
 api.type('all');api.filter.grade='5';assert.ok(!api.feed('').studies.some(r=>r.id==='height-trig'));
 api.scope('physics');assert.ok(!api.feed('').studies.some(r=>r.series?.post.scene));
});

test('study collections reuse filtered studies and remain independent of the horizontal shelf',async()=>{
 const api=model(),scenes=await import('../../Projection/scenes/studies.mjs');
 const snapshot=await api.load(fetchLocal,scenes);api.install(snapshot);
 api.filter.grade='all';
 const collections=()=>api.feed('').hits.filter(r=>r.studyMembers);
 const full=api.feed('');
 const registered=snapshot.data.knowledgeContexts.study_collections;
 assert.equal(collections().length,7);
 for(const collection of collections()){
  assert.deepEqual(collection.studyMembers.map(r=>r.id),registered.find(c=>c.id===collection.id).studies);
  assert(collection.studyMembers.every(r=>full.studies.some(s=>s.key===r.key)));
 }
 assert.ok(full.hits[0].studyMembers,'a collection is visible in the ordinary feed');
 api.scope('geometry');
 assert.equal(collections().length,6);
 const triangle=collections().find(c=>c.id==='triangles');
 assert.equal(triangle.studyMembers.length,7);
 const narrow=api.feed('triangle-congruence').hits.find(r=>r.key===triangle.key);
 assert.deepEqual(narrow.studyMembers.map(r=>r.id),['triangle-congruence']);
 assert.equal(api.feed('Треугольники').hits.find(r=>r.key===triangle.key).studyMembers.length,7);
 api.type('etudes');assert.ok(collections().length);
 api.type('laws');assert.equal(collections().length,0);
 api.type('all');api.filter.grade='5';assert.ok(!collections().some(r=>r.id==='triangles'&&r.studyMembers.some(m=>m.id==='height-trig')));
 api.filter.grade='all';api.scope('physics');
 assert.deepEqual(collections().map(r=>r.id),['mechanical-motion']);
 api.filter.unit_sys='CGS';assert.equal(collections().length,0);
 api.filter.unit_sys='SI';api.scope('geometry');
 api.toggleFavorite(triangle.key);api.favorites();
 assert.deepEqual(collections().map(r=>r.key),[triangle.key]);
 assert.equal(collections()[0].studyMembers.length,7);
 assert.equal(api.feed('').studies.length,0,'favorite collection does not star individual studies');
 api.toggleFavorite(triangle.key);
 assert.equal(collections().length,0);
});

test('study collection registration rejects duplicate and dangling references',async()=>{
 const api=model(),scenes=await import('../../Projection/scenes/studies.mjs');
 const corrupted=modify=>async url=>{
  const data=await (await fetchLocal(url)).json();
  if(data.study_collections)modify(data.study_collections);
  return {ok:true,json:async()=>data};
 };
 await assert.rejects(api.load(corrupted(c=>c[0].studies.push(c[0].studies[0])),scenes),/Invalid study collection/);
 await assert.rejects(api.load(corrupted(c=>c[0].studies.push('missing-study')),scenes),/Missing study/);
});

test('plane measurements share triangle studies, correct circles and contexts',async()=>{
 const api=model(),snapshot=await api.load(fetchLocal);
 api.install(snapshot);api.scope('geometry');api.filter.grade='all';
 const feed=api.feed(''),members=id=>feed.hits.find(r=>r.studyMembers&&r.id===id).studyMembers;
 assert.equal(members('axioms').length,4);
 assert.ok(members('axioms').every(s=>s.series.groups[0].members[0].raw.kind==='axiom'));
 for(const kind of ['area','perimeter']){
  const study=members('triangles').find(r=>r.id==='triangle-'+kind);
  assert.equal(members(kind+'s').length,8);
  assert.ok(members(kind+'s').includes(study));
 }
 const group=members('areas')[0].series.groups[0];
 assert.deepEqual(group.rules.map(r=>r.circle||null),[null,null,null,'IT','OA']);
 const {A,B,C,H,I,T,O}=group.points;
 const length=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
 const a=length(A,B),b=length(A,C),c=length(B,C),p=(a+b+c)/2;
 const area=a*length(C,H)/2;
 for(const value of [Math.sqrt(p*(p-a)*(p-b)*(p-c)),p*length(I,T),a*b*c/(4*length(O,A))])
  assert.ok(Math.abs(value-area)<1e-8);
 for(const point of [B,C])assert.ok(Math.abs(length(O,A)-length(O,point))<1e-8);
 for(const key of ['areas','triangles'])assert.ok(api.feed('Герона').hits.some(r=>r.studyMembers&&r.id===key));
});
