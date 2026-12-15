'use strict';
require('./content-policy.fixture.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8'),json=p=>JSON.parse(read(p));
const html=read('Projection/index.html'),catalog=json('math_data/knowledge.contexts.json');
const post=catalog.posts.find(p=>p.id==='triangle-congruence'),rules=catalog.geometry_rules,scene=post.scene;
const chunk=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>i,a);return html.slice(i,j);};
const D=new Function(chunk('const ProjectionData = ','\n</script>')+'return ProjectionData;')();
const rows=D.records({knowledgeContexts:catalog});
assert.equal(rows.length,9);assert.ok(rows.every(r=>r.subject==='mathematics'&&r.source==='geometry'&&r.level==='law'));
assert.deepEqual(post.groups.map(g=>g.rules.length),[3,5,1]);
assert.deepEqual(post.groups.flatMap(g=>g.rules.map(r=>r.id)),rules.map(r=>r.id));
const filter={grade:'5'},snapshot={data:{knowledgeContexts:catalog}},favs=new Set();
const logic=new Function('filter','snapshot','favs','view',chunk('function classWeight(','let relevanceSeed=')+chunk('function knowledgeKey(p)','function bothSidesTitle()')+'return {gradeVisible,collapseKnowledgePosts};')(filter,snapshot,favs,'feed');
let assembled;
for(const grade of ['5','6','7','8','9','10','11','all']){
 filter.grade=grade;const result=logic.collapseKnowledgePosts(rows.filter(logic.gradeVisible));
 assert.equal(result.length,grade==='5'?0:1,grade);
 if(result.length){assembled=result[0];assert.equal(assembled.key,'knowledge-post:triangle-congruence');assert.equal(assembled.knowledgeGroups.flatMap(g=>g.members).length,9);}
}
assert.ok(assembled);
function mock(tag,text=null,cls=''){
 return {tag,textContent:text,cls,dataset:{},attrs:{},children:[],events:{},classList:{add(){}},append(...children){this.children.push(...children);},replaceChildren(...children){this.children=children;},setAttribute(k,v){this.attrs[k]=String(v);},addEventListener(k,fn){this.events[k]=fn;}};
}
const make=(tag,text,cls)=>mock(tag,text,cls),button=(text,action,cls)=>Object.assign(mock('button',text,cls),{click:action});
const label=s=>Array.isArray(s)?s[1]:s;
const api=new Function('document','make','button','label','t',chunk('function geometryPremises(','function knowledgeCard(')+'return {geometryPremises,geometrySceneModel,geometryAnglePath,geometryScene,geometryPostContent};')({createElementNS:(ns,tag)=>mock(tag)},make,button,label,(ru,en)=>ru);
const objects=new Map(scene.objects.map(o=>[o.id,o]));
assert.equal(objects.size,12);
const expected=[['AB','AC','angle-A'],['AB','angle-A','angle-B'],['AB','BC','AC'],['angle-A','AB','AC'],['angle-A','AB','angle-B'],['angle-A','AB','angle-C'],['angle-A','BC','angle-B'],['angle-A','BC','AB'],['AC']];
const near=(a,b)=>Math.abs(a-b)<1e-8;
for(const [i,rule] of rules.entries()){
 const m=api.geometrySceneModel(scene,rule);
 assert.deepEqual(rule.givens.map(g=>g.objects[0]),expected[i],rule.id);
 for(const [j,g] of rule.givens.entries()){
  assert.equal(g.objects.length,2);
  assert.equal(g.objects[1],g.objects[0]+'2');
  for(const id of g.objects){assert.ok(objects.has(id));assert.equal(m.marks.get(id),j+1);}
 }
 assert.equal(m.marks.size,rule.givens.length*2);
 assert.equal(api.geometryPremises(scene,rule).length,rule.givens.length);
 const {A,B,C,A2,B2,C2}=m.points,d=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
 assert.ok(near(d(A,B),d(A2,B2))&&near(d(B,C),d(B2,C2))&&near(d(A,C),d(A2,C2)));
 if(rule.configuration==='right'){assert.ok(near(d(A,B)**2+d(A,C)**2,d(B,C)**2));assert.equal(m.rightAngles.size,2);assert.equal(api.geometryPremises(scene,rule)[0],'∠A = ∠A′ = 90°');}
 if(rule.configuration==='equilateral')assert.ok(near(d(A,B),d(A,C))&&near(d(B,C),d(A,C)));
 for(const o of scene.objects.filter(o=>o.kind==='angle'))assert.ok(!api.geometryAnglePath(o.points.map(id=>m.points[id]),16,m.rightAngles.has(o.id)).includes('NaN'));
}
const art=mock('article');api.geometryPostContent(art,assembled,true,mock('div'));
const figure=art.children.find(n=>n.tag==='figure'),svg=figure.children[0];
assert.equal(figure.dataset.case,'TC001');
const controls=art.children.filter(n=>n.tag==='section').flatMap(n=>n.children.filter(n=>n.tag==='button'));
assert.equal(controls.length,9);
assert.equal(controls[0].attrs['aria-pressed'],'true');
function checkDrawing(rule){
 assert.equal(figure.dataset.case,rule.id);assert.equal(figure.dataset.configuration,rule.configuration);
 assert.equal(figure.children[0],svg,'one persistent SVG');
 const selected=new Set(rule.givens.flatMap(g=>g.objects));
 const actual=new Set(svg.children.filter(n=>n.attrs['data-mark-for']).map(n=>n.attrs['data-mark-for']));
 assert.deepEqual([...actual].sort(),[...selected].sort());
}
checkDrawing(rules[0]);
for(const [i,node] of controls.entries()){
 node.events.pointerenter({pointerType:'mouse'});checkDrawing(rules[i]);
 node.events.pointerleave({pointerType:'mouse'});checkDrawing(rules[0]);
 node.events.focus();checkDrawing(rules[i]);node.events.blur();checkDrawing(rules[0]);
}
controls[7].click();checkDrawing(rules[7]);assert.equal(controls[7].attrs['aria-pressed'],'true');
controls[8].events.pointerenter({pointerType:'touch'});checkDrawing(rules[7]);
controls[8].click();checkDrawing(rules[8]);assert.equal(controls[8].attrs['aria-pressed'],'true');
controls[0].events.pointerenter({pointerType:'mouse'});checkDrawing(rules[0]);controls[0].events.pointerleave({pointerType:'mouse'});checkDrawing(rules[8]);
const preview=mock('article');api.geometryPostContent(preview,assembled,false,mock('div'));
assert.equal(preview.children[0].tag,'figure');assert.equal(preview.children[0].dataset.configuration,'general');assert.equal(preview.children[0].dataset.case,'');
assert.equal(preview.children[0].children[0].children.filter(n=>n.attrs.class==='scene-segment').length,6);
console.log('PASS triangle congruence: 9 criteria, 3 configurations, grade visibility, shared givens, hover/focus/tap and preview');
