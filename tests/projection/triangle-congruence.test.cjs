'use strict';
require('./content-policy.fixture.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8'),json=p=>JSON.parse(read(p));
const html=read('Projection/index.html'),catalog=json('math_data/knowledge.contexts.json');
const post=catalog.posts.find(p=>p.id==='triangle-congruence'),rules=catalog.geometry_rules.filter(r=>post.groups.some(g=>g.rules.some(ref=>ref.id===r.id))),scene=post.scene;
const chunk=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>i,a);return html.slice(i,j);};
const D=new Function(chunk('const ProjectionData = ','\n</script>')+'return ProjectionData;')();
const rows=D.records({knowledgeContexts:catalog}).filter(r=>rules.some(rule=>rule.id===r.id));
assert.equal(rows.length,9);assert.ok(rows.every(r=>r.subject==='mathematics'&&r.source==='geometry'&&r.level==='law'));
assert.deepEqual(post.groups.map(g=>g.rules.length),[3,5,1]);
assert.deepEqual(post.groups.flatMap(g=>g.rules.map(r=>r.id)),rules.map(r=>r.id));
const filter={grade:'5'},snapshot={data:{knowledgeContexts:catalog}},favs=new Set();
const logic=new Function('filter','snapshot','favs','view',chunk('function classWeight(','let relevanceSeed=')+chunk('function knowledgeKey(p)','function bothSidesTitle()')+'return {gradeVisible,collapseKnowledgePosts};')(filter,snapshot,favs,'feed');
let assembled;
for(const grade of ['5','6','7','8','9','10','11','all']){
 filter.grade=grade;const result=logic.collapseKnowledgePosts(rows.filter(logic.gradeVisible));
 assert.equal(result.length,grade==='5'?0:9,grade);
 if(result.length){assembled=result;assert.ok(result.every(r=>r.source==='geometry'&&!r.knowledgePost));}
}
assert.ok(assembled);
function mock(tag,text=null,cls=''){
 return {tag,textContent:text,cls,dataset:{},attrs:{},children:[],events:{},classList:{add(){}},append(...children){for(const node of children){node.remove();node.parent=this;this.children.push(node);}},remove(){if(this.parent){const p=this.parent;p.children.splice(p.children.indexOf(this),1);this.parent=null;}},insertBefore(node,before){node.remove();node.parent=this;this.children.splice(before?this.children.indexOf(before):this.children.length,0,node);},replaceChildren(...children){for(const node of [...this.children])node.remove();this.append(...children);},setAttribute(k,v){this.attrs[k]=String(v);},addEventListener(k,fn){this.events[k]=fn;}};
}
const make=(tag,text,cls)=>mock(tag,text,cls),button=(text,action,cls)=>Object.assign(mock('button',text,cls),{click:action});
const label=s=>Array.isArray(s)?s[1]:s;
const api=new Function('document','make','button','label','t',chunk('function geometryNotationTokens(','function knowledgeCard(')+'return {triangleConfiguration,triangleMorph,triangleConclusion,geometryPremises,geometrySceneModel,geometryAnglePath,geometryScene,geometryNotationView,geometryRollPhase};')({createElementNS:(ns,tag)=>mock(tag)},make,button,label,(ru,en)=>ru);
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
const N=10000;
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
for(const type of Object.keys(scene.configurations)){
 const counts={ABC:0,KLM:0,DEF:0,cw:0,mirror:0,low:0,medium:0,high:0};
 let previous;
 for(let seed=0;seed<N;seed++){
  const layout=api.triangleConfiguration(scene,type,seed);
  const {points,names,offsets,clockwise,reflected,scale,rotations}=layout;
  assert.ok(!layout.fallback&&scale>=.85&&scale<=1.2&&rotations.every(x=>Math.abs(x)<=18));
  assert.notDeepEqual(points,previous);
  previous=points;
  if(seed<100)assert.deepEqual(layout,api.triangleConfiguration(scene,type,seed));
  const letters=names.A+names.B+names.C;
  counts[letters]++;
  for(const id of scene.triangles[0])assert.equal(names[id+'2'],names[id]+'′');
  for(const id in points){
   const [x,y]=points[id].map((p,i)=>p+offsets[id][i]);
   assert.ok(x>=10&&x<=380&&y>=-2&&y<=172);
  }
  function measure(ids){
   const [a,b,c]=ids.map(id=>points[id]);
   const cw=(b[0]-a[0])*(c[1]-a[1])>(c[0]-a[0])*(b[1]-a[1]);
   const sides=[distance(a,b),distance(a,c),distance(b,c)];
   const angles=sides.map((x,i)=>{
    const y=sides[(i+1)%3],z=sides[(i+2)%3];
    return Math.acos((y*y+z*z-x*x)/(2*y*z))*180/Math.PI;
   });
   return {cw,sides,angles};
  }
  const [a,b]=scene.triangles.map(measure);
  assert.equal(a.cw,clockwise);assert.equal(a.cw!==b.cw,reflected);
  counts.cw+=+a.cw;counts.mirror+=+(a.cw!==b.cw);
  for(const key of ['sides','angles'])a[key].forEach((v,i)=>assert.ok(near(v,b[key][i])));
  assert.ok(Math.min(...a.angles)>=25-1e-8);
  const max=Math.max(...a.angles);
  if(type==='general')counts[max<85?'low':max>95?'medium':'high']++;
  if(type==='right'){
   assert.ok(near(a.angles[2],90));
   const ratio=a.sides[1]/a.sides[0];
   assert.ok(ratio>=1&&ratio<=2);
   counts[ratio<1.2?'low':ratio<1.6?'medium':'high']++;
  }
  if(type==='equilateral')assert.ok(a.angles.every(x=>near(x,60)));
  if(seed>=100)continue;
  for(const rule of rules.filter(r=>r.configuration===type)){
   const fig=api.geometryScene(scene,layout,rule),groups=fig.children[0].children.slice(0,2);
   const nodes=groups.flatMap(g=>g.children);
   assert.deepEqual(nodes.filter(n=>n.tag==='text').map(n=>n.textContent),scene.vertices.map(v=>names[v.id]));
   const selected=new Set(rule.givens.flatMap(g=>g.objects));
   assert.deepEqual(new Set(nodes.map(n=>n.attrs['data-mark-for']).filter(Boolean)),selected);
   const equations=api.geometryPremises(scene,rule,names);
   rule.givens.forEach((g,i)=>g.objects.forEach(id=>{
    const obj=objects.get(id);
    assert.ok(equations[i].includes(obj.kind==='angle'?'∠'+names[obj.points[1]]:obj.points.map(p=>names[p]).join('')));
    assert.ok(nodes.some(n=>n.attrs['data-mark-for']===id&&n.attrs.class.includes('scene-mark-'+(i+1))));
   }));
   if(letters==='ABC')assert.equal(api.triangleConclusion(scene,names),rule.conclusion);
  }
 }
 const expected={ABC:.4,KLM:.3,DEF:.3,cw:.5,mirror:.25};
 if(type==='general')Object.assign(expected,{low:.45,medium:.35,high:.20});
 if(type==='right')Object.assign(expected,{low:.3,medium:.45,high:.25});
 for(const key in expected)assert.ok(Math.abs(counts[key]/N-expected[key])<.02,key);
 console.log(type,N,counts);
}

let morphCount=0,maxError=0;
for(const type of Object.keys(scene.configurations)){
 for(let seed=0;seed<1000;seed++){
  const a=api.triangleConfiguration(scene,type,seed),b=api.triangleConfiguration(scene,type,seed+1);
  assert.equal(api.triangleMorph(scene,a,b,0),a);assert.equal(api.triangleMorph(scene,a,b,1),b);
  for(const time of [.1,.25,.49,.5,.51,.75,.9]){
   const m=api.triangleMorph(scene,a,b,time);
   const sides=ids=>{
    const [a,b,c]=ids.map(id=>m.points[id]);
    assert.ok(Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))>1);
    return [distance(a,b),distance(a,c),distance(b,c)];
   };
   const [x,y]=scene.triangles.map(sides);
   maxError=Math.max(maxError,...x.map((v,i)=>Math.abs(v-y[i])));
   for(let i=0;i<3;i++)assert.ok(near(x[i],y[i]));
   if(type==='right')assert.ok(near(x[0]**2+x[1]**2,x[2]**2));
   if(type==='equilateral')assert.ok(near(x[0],x[1])&&near(x[1],x[2]));
   assert.equal(m.names,time<.5?a.names:b.names);
   for(const id in m.points){const [x,y]=m.points[id].map((v,k)=>v+m.offsets[id][k]);assert.ok(x>=10&&x<=380&&y>=-2&&y<=172);}
   morphCount++;
  }
 }
}
const initial=api.triangleConfiguration(scene,'general',0),next=api.triangleConfiguration(scene,'general',1);
const figure=api.geometryScene(scene,initial,rules[0]),svg=figure.children[0];
const segmentNodes=()=>svg.children.slice(0,2).flatMap(g=>g.children.filter(n=>n.tag==='line'&&n.attrs['data-object']));
const vertices=()=>svg.children.slice(0,2).flatMap(g=>g.children.filter(n=>n.attrs['data-vertex']));
const segments=segmentNodes(),labels=vertices(),coordinates=()=>segmentNodes().map(n=>['x1','y1','x2','y2'].map(k=>n.attrs[k]));
const start=coordinates();
api.geometryScene(scene,initial,rules[1],figure);
assert.equal(figure.children[0],svg);assert.deepEqual(coordinates(),start);
segmentNodes().forEach((n,i)=>assert.equal(n,segments[i]));
vertices().forEach((n,i)=>assert.equal(n,labels[i]));
api.geometryScene(scene,api.triangleMorph(scene,initial,next,.3),rules[1],figure);
assert.notDeepEqual(coordinates(),start);
api.geometryScene(scene,next,rules[1],figure);
assert.equal(figure.children[0],svg);
segmentNodes().forEach((n,i)=>assert.equal(n,segments[i]));
vertices().forEach((n,i)=>assert.equal(n,labels[i]));
assert.deepEqual(vertices().map(n=>n.textContent),scene.vertices.map(v=>next.names[v.id]));
console.log('PASS',morphCount,'intermediate states; max side difference',maxError,'; persistent SVG/segments/labels');

const glyphRows=()=>mock('div'),joined=node=>(node.textContent||'')+node.children.map(joined).join('');
const descendants=node=>node.children.flatMap(n=>[n,...descendants(n)]);
let notationCases=0;
for(const rule of rules){
 const premises=glyphRows(),conclusion=glyphRows(),view=api.geometryNotationView(scene,premises,conclusion);
 const namesFor=letters=>Object.fromEntries(scene.triangles.flatMap((ids,i)=>ids.map((id,j)=>[id,letters[j]+(i?'′':'')])));
 const a=namesFor('ABC'),k=namesFor('KLM'),d=namesFor('DEF');
 view.paint(rule,a);
 const original=descendants(premises).concat(descendants(conclusion));
 for(const names of [k,d,a]){
  view.paint(rule,names);
  assert.deepEqual(premises.children.map(joined),api.geometryPremises(scene,rule,names));
  assert.equal(joined(conclusion),'⇒ '+api.triangleConclusion(scene,names));
  const nodes=descendants(premises).concat(descendants(conclusion));
  assert.equal(nodes.length,original.length);
  nodes.forEach((node,i)=>{
   assert.equal(node,original[i]);
   if(node.dataset.vertexToken)assert.equal(node.textContent,names[node.dataset.vertexToken]);
  });
  notationCases++;
 }
}
for(const direction of [-1,1]){
 const out=api.geometryRollPhase(.375,direction),mid=api.geometryRollPhase(.5,direction),incoming=api.geometryRollPhase(.625,direction);
 assert.ok(out.offset*direction<0&&incoming.offset*direction>0);
 assert.equal(out.opacity,.5);assert.equal(mid.opacity,0);assert.equal(incoming.opacity,.5);
 assert.equal(api.geometryRollPhase(.25,direction),null);assert.equal(api.geometryRollPhase(.75,direction),null);
}
console.log('PASS',notationCases,'notation transitions; persistent equation rows, operators and vertex glyphs');
