'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
const html=fs.readFileSync(path.join(root,'Projection/index.html'),'utf8');
const code=html.match(/<script id="projection-scenes-bundle">([\s\S]*?)<\/script>/)?.[1];

test('the downloadable HTML contains the reproducible canonical runtime and five exact posters',async()=>{
 assert(code);
 execFileSync(process.execPath,['Projection/build-scenes.cjs','--check'],{cwd:root});
 assert(!/\bimport\s*\(|\bimport\.meta\b/.test(code),'no dynamic ES-module network/file dependency');
 assert(!html.includes("get('scenes')==='1'"),'no feature switch');
 const elements=new Map(),api={},definitions=[];
 class Element{
  constructor(){this.children=[];this.attrs={};this.style={};}
  setAttribute(k,v){this.attrs[k]=v}
  toggleAttribute(k,v){this.attrs[k]=v}
  append(...els){this.children.push(...els)}
 }
 const customElements={define(id,ctor){assert(!elements.has(id));elements.set(id,ctor);definitions.push(id)},get:id=>elements.get(id)};
 const document={createElement:id=>elements.has(id)?new (elements.get(id))():new Element()};
 new Function('globalThis','HTMLElement','customElements','matchMedia','document','Image',code)
 (api,Element,customElements,()=>({matches:false}),document,Element);
 assert.deepEqual(definitions,[],'no live preview or player on bundle evaluation');
 const bundle=api.ProjectionSceneBundle;
 const feed=await bundle.load('feed.mjs');
 assert.deepEqual(definitions,['study-preview'],'feed is lazy; no player');
 assert.equal(await bundle.load('feed.mjs'),feed,'one shared module instance');
 const source=await import('../../Projection/scenes/studies.mjs');
 assert.deepEqual(feed.studies,source.studies);
 for(const study of feed.studies){
  const card=feed.preview(study,study.id,()=>{},(ru,en)=>ru);
  if(source.hasEmbeddedPoster(study)){
   const bytes=Buffer.from(card.stage.children[0].src.split(',')[1],'base64');
   assert.deepEqual(bytes,fs.readFileSync(path.join(root,'Projection/scenes/posters',study.sceneId+'.webp')));
  }else assert.equal(card.stage.children[0].src,undefined,'variant uses an exact lazy still, not a misleading generic poster');
 }
 const nativeModel=await import('../../Projection/scenes/model.mjs');
 const nativeGraphs=await import('../../Projection/scenes/graphs.mjs');
 const model=await bundle.load('model.mjs'),graphs=await bundle.load('graphs.mjs');
 assert.deepEqual(Object.keys(model).sort(),Object.keys(nativeModel).sort());
 for(const category of nativeModel.categories)for(const ph of category.phenomena){
  const a=model.createScene(category.id,{phenomenon:ph.id}),b=nativeModel.createScene(category.id,{phenomenon:ph.id});
  assert.deepEqual(a,b);
  for(const graph of graphs.graphOptions(a)){
   const aa=graphs.graphSeries(a,graph.id),bb=nativeGraphs.graphSeries(b,graph.id);
   assert.equal(aa.length,bb.length);
   for(const time of [0,1.55,3,5])for(let i=0;i<aa.length;i++)assert.equal(aa[i].value(time),bb[i].value(time));
  }
 }
 const player=await bundle.load('player.mjs');
 assert.equal(typeof player.createPlayer,'function');
 assert.deepEqual(definitions,['study-preview','projection-scene-player']);
 assert.equal(await bundle.load('player.mjs'),player);
 await assert.rejects(bundle.load('missing.mjs'));
});
