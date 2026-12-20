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
  const files = ['data','matchin','state','forms','context','selection','logic',
    'composition','circuit-pairs','compose-feed','indexes','validation','snapshot'];
  return new Function(files.map(source).join('\n') + `
    const D=ProjectionData, t=ru=>ru;
    let etudes=null,etudesLoadError=false;
    return {
      load:fetcher=>loadKnowledge('dev',fetcher,snapshot,true,null),
      current:()=>snapshot,
      install(next){
        installKnowledge(next);
        subjects=new Set(contextGroups().map(group=>group.id));
      },
      feed(search){
        filter.search=search;
        return composeFeed(rows,[]);
      },
      toggleFavorite, favorites(){view='favorites';}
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
  assert.ok(all.hits.some(r=>r.circuitPairs));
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
 const api=new Function(source('context')+`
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
