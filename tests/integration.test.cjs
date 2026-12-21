'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
const test=require('node:test');
const read=f=>fs.readFileSync(require('node:path').join(__dirname,'..',f),'utf8');
const profile=new Function(read('shared/education-profile.js')+';return createEducationProfile')();
const school=require('../Projection/content-policy.json').school;
const source=read('Matchin/tasks.catalog.json');
const catalog=JSON.parse(source);
const tasks=new Function('matchinRationals',[read('shared/class-weight.js'),read('math_data/statement-laws.js'),
  read('Matchin/tasks.js'),'return createMatchinTasks({});'].join('\n'))({});
test('migration, malformed data, storage events and unavailable storage',()=>{
 const data=new Map(),events={};
 const host={localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)},addEventListener:(k,f)=>events[k]=f};
 data.set('projection-context-v1','{"grade":"8","sort":"new"}');
 const p=profile(host);
 assert.equal(p.grade,'8');
 assert.deepEqual(JSON.parse(data.get(p.key)),{schema_version:1,grade:'8'});
 const changes=[];
 p.subscribe(g=>changes.push(g));
 p.write('10');events.focus();assert.equal(profile(host).grade,'10');
 data.set(p.key,'{"schema_version":1,"grade":"5"}');p.refresh();
 assert.deepEqual(changes,['10','5']);
 for(const bad of ['{','null','{"grade":"6","schema_version":2}','{"grade":8,"schema_version":1}']){
  data.set(p.key,bad);assert.equal(profile(host).grade,'12');
 }
 for(const v of [4,'4','13',8,'05',null,'all'])assert.equal(p.write(v),'12');
 const offline=profile({get localStorage(){throw Error()},addEventListener(){}});
 assert.equal(offline.grade,'12');offline.write('9');assert.equal(offline.refresh(),'9');
});
test('48 unique IDs including structural and fraction tasks, invalid catalogues rejected',async()=>{
 const ids=tasks.pool(await tasks.load({textContent:source})).map(t=>t.id);
 assert.equal(ids.length,48);
 assert.deepEqual(ids.sort(),Object.keys(catalog.grades_by_id).sort());
 const keys=[...source.split('"grades_by_id":')[1].split('}')[0].matchAll(/"([^"]+)"\s*:/g)].map(m=>m[1]);
 assert.deepEqual(keys.sort(),ids);
 for(const mutate of [c=>delete c.grades_by_id.V001,c=>c.grades_by_id.FR001=13,c=>c.grades_by_id.X=6,
  c=>c.tiles[0].ids.push('FR001'),c=>c.classes[0].subclasses[0].ids=[]]){
   const c=structuredClone(catalog);mutate(c);
   await assert.rejects(tasks.load({textContent:JSON.stringify(c)}));
 }
});
test('shared horizon, stable order, complete menu and deterministic weighted selection',()=>{
 assert.ok(read('Projection/index.html').includes(read('shared/class-weight.js')));
 for(let g=5;g<=12;g++){
  const {weights,tiles,classes}=tasks.available(catalog,String(g),school);
  const ids=[...weights.keys()].sort();
  assert.deepEqual(tiles.flatMap(t=>t.ids).sort(),ids);
  assert.deepEqual(classes.flatMap(c=>c.subclasses.flatMap(s=>s.ids)).sort(),ids);
  assert.ok(classes.every(c=>c.subclasses.length&&c.subclasses.every(s=>s.ids.length)));
  const index=t=>catalog.tiles.findIndex(x=>x.label===t.label);
  for(const [i,t] of tiles.entries()){
    assert.equal(t.weight,Math.max(...t.ids.map(id=>weights.get(id))));
    if(i)assert.ok(tiles[i-1].weight>t.weight||tiles[i-1].weight===t.weight&&index(tiles[i-1])<index(t));
  }
  let pos=0,total=[...weights.values()].reduce((a,b)=>a+b,0);
  for(const [id,m] of Object.entries(catalog.grades_by_id)){
    assert.equal(weights.get(id)||0,m>g+1?0:m>g?.15:.5**(g-m));
  }
  for(const [id,w] of weights){
    assert.equal(tasks.select(catalog,{weights},()=>(pos+w/2)/total).id,id);
    pos+=w;
  }
  assert.throws(()=>tasks.select(catalog,{weights,ids:[]}),/Нет доступных/);
 }
 const {weights}=tasks.available(catalog,'7',{...school,future_horizon:0});
 assert.throws(()=>tasks.select(catalog,{weights,ids:['V001']}),/Нет доступных/);
 assert.equal(tasks.select(catalog,{weights,ids:['V001','EQ001']},()=>.99).id,'EQ001');
});
