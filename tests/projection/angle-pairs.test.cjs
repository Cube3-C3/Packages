'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const catalog=JSON.parse(read('math_data/knowledge.contexts.json'));
const posts=catalog.posts.filter(p=>p.scene?.kind==='angle_pairs');
assert.equal(posts.length,2);
const post={groups:posts.flatMap(p=>p.groups)},scene={kind:'angle_pairs',configurations:Object.assign({},...posts.map(p=>p.scene.configurations)),view_box:posts[0].scene.view_box};
post.scene=scene;
const rules=post.groups.flatMap(g=>g.rules.map(ref=>catalog.geometry_rules.find(r=>r.id===ref.id)));
assert.deepEqual(post.groups.map(g=>g.rules.length),[2,3]);
const expected=[
 [[1,2],[2,3],[3,4],[4,1]],[[1,3],[2,4]],
 [[3,5],[4,6]],[[1,5],[2,6],[3,7],[4,8]],[[3,6],[4,5]]
];
const make=(tag,text,cls)=>({tag,text,cls,dataset:{},attrs:{},children:[],append(...nodes){this.children.push(...nodes)},setAttribute(k,v){this.attrs[k]=String(v)}});
const api=new Function('document','make','label',read('Projection/src/geometry.js')+'return {anglePairVariants,anglePairFormula,anglePairScene};')(
 {createElementNS:(_,tag)=>make(tag)},make,v=>v[1]);
const validate=new Function(read('Projection/src/validation.js')+'return validateContent;')();
const check=(data)=>validate(data.geometry_rules.map(raw=>({source:'geometry',key:'geometry:'+raw.id,level:'law',raw})),data);
const context={posts,geometry_rules:rules};
assert.doesNotThrow(()=>check(context));
for(let i=0;i<rules.length;i++){
 const rule=rules[i],variants=api.anglePairVariants(scene,rule);
 assert.deepEqual(variants.map(v=>v.pair.map(id=>+id.split('-')[1])),expected[i]);
 for(let j=0;j<variants.length;j++){
  const variant=variants[j],pair=expected[i][j],cfg=scene.configurations[rule.configuration];
  const formula=rule.relation==='equal'?'∠'+pair[0]+' = ∠'+pair[1]:'∠'+pair[0]+' + ∠'+pair[1]+' = 180°';
  assert.equal(api.anglePairFormula(scene,variant),formula);
  const figure=api.anglePairScene(scene,variant),svg=figure.children[0];
  assert.equal(figure.dataset.case,rule.id);
  assert.deepEqual(svg.children.filter(n=>n.attrs['data-mark-for']).map(n=>n.attrs['data-mark-for']).sort(),variant.pair.slice().sort());
  assert.equal(svg.children.filter(n=>n.attrs['data-line']).length,cfg.lines.length);
  assert.equal(svg.children.filter(n=>n.attrs['data-angle']).length,cfg.angles.length);
  assert(svg.children.filter(n=>n.attrs.d).every(n=>!n.attrs.d.includes('NaN')));
  const marks=svg.children.filter(n=>n.attrs['data-mark-for']).map(n=>n.attrs.class);
  assert.equal(new Set(marks).size,rule.relation==='equal'?1:2);
 }
}
for(const mutate of [
 x=>x.geometry_rules[0].pairs[0][0]='missing',
 x=>x.geometry_rules[0].pairs[0]=['angle-1','angle-3'],
 x=>x.geometry_rules[0].pairs.push(x.geometry_rules[0].pairs[0].slice().reverse()),
 x=>x.posts[1].scene.configurations.parallel.points.R2[1]+=5
]){
 const bad=structuredClone(context);mutate(bad);assert.throws(()=>check(bad),/Invalid geometry/);
}
console.log('PASS 5 properties, 14 distinct pairs, exact relation/marks, both models and invalid registry rejection');

// Exercise the actual shared series controller (including preview and cycling)
// using the same DOM-light pattern as the existing renderer tests.
const source=read('Projection/src/studies.js'),series=source.slice(source.indexOf('function triangleSeries('),source.indexOf('function diagramSeries('));
const node=(tag,text,cls)=>Object.assign(make(tag,text,cls),{
 replaceChildren(...v){this.children=v;},querySelector(){return this.children[0];}
});
const body=node('section'),contexts=node('nav'),stage=node('div');
const button=(text,action,cls)=>Object.assign(node('button',text,cls),{click:action});
const groups=post.groups.map(g=>({...g,members:g.rules.map(ref=>({id:ref.id,raw:rules.find(r=>r.id===ref.id)}))}));
const el={};let currentPage;
const controller=new Function('api','node','button','body','contexts','stage','pageChanged',`
 const {anglePairVariants,anglePairFormula,anglePairScene}=api;
 const make=node,label=v=>v[1],motionEnabled=()=>false;
 const seriesLayout=()=>({body,contexts,stage,index:0,position:(count,page)=>pageChanged(count,page)});
 const seriesPage=(container,name,model,context)=>container.replaceChildren(node('h2',name),model,context);
 const seriesContext=(given,name)=>({given,name});
 const studyTrack=()=>({finish(){},drag(){}});
 const pageTrack=(container,axis,neighbor,commit)=>({finish(d){if(d&&neighbor(d))commit(d)},drag(){}});
 const bindSceneNavigation=()=>{};
 `+series+'return constructionSeries;')(api,node,button,body,contexts,stage,(count,p)=>{assert.equal(count,2);currentPage=p;});
controller(el,{series:{post,groups}});
const marked=figure=>figure.children[0].children.filter(n=>n.attrs['data-mark-for']).map(n=>n.attrs['data-mark-for']).sort();
for(let i=0;i<groups.length;i++){
 if(i)el.navigateScene('x',1);
 assert.equal(currentPage,i);assert.equal(contexts.children.length,groups[i].members.length);
 for(const b of contexts.children){
  const rule=rules.find(r=>r.id===b.dataset.rule),first=marked(b.children[0]),seen=new Set();
  for(let j=0;j<rule.pairs.length;j++){
   const preview=marked(b.children[0]);b.click();
   assert.deepEqual(marked(body.children[1]),preview);
   assert.equal(b.attrs['aria-pressed'],'true');
   seen.add(preview.join());
  }
  assert.equal(seen.size,rule.pairs.length);
  assert.deepEqual(marked(b.children[0]),first);
 }
}
el.navigateScene('x',-1);assert.equal(currentPage,0);
assert.equal(body.children[1].dataset.case,'AP002');
console.log('PASS actual series controller: page switching, repeated clicks, next-pair previews and retained selections');

const diagram=new Function('document','make','title',read('Projection/src/geometry.js')+'return diagramScene;')({createElementNS:(_,tag)=>make(tag)},make,m=>m.raw.name[1]);
let count=0;
for(const p of catalog.posts.filter(p=>p.scene?.kind==='diagram'))for(const g of p.groups)for(const ref of g.rules){
 const raw=catalog.statements.find(r=>r.id===ref.id);
 const fig=diagram(g,{id:ref.id,raw});
 assert.equal(fig.dataset.case,ref.id);
 assert(!/NaN|Infinity|undefined/.test(JSON.stringify(fig)),ref.id);
 count++;
}
assert.equal(count,91);
