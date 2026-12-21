const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const load=name=>import(pathToFileURL(path.resolve(__dirname,'../../Projection/scenes',name+'.mjs')));
test('all scenes: model, graph, visual renderer share state across scenarios',async()=>{
 const {categories,createScene,seek,VIEW_MODES}=await load('model');
 const {graphOptions,graphSeries}=await load('graphs');
 const {drawScene}=await load('renderer');
 let calls=0;
 const ctx=new Proxy({measureText:()=>({width:8}),globalAlpha:1},{get(o,k){if(k in o)return o[k];return (...args)=>{for(const a of args)if(typeof a==='number')assert(Number.isFinite(a),'Nonfinite '+String(k));calls++;}}});
 const canvas={clientWidth:390,clientHeight:300,width:0,height:0,getContext:()=>ctx};
 let count=0;
 for(const c of categories)for(const ph of c.phenomena){
  const s=createScene(c.id,{phenomenon:ph.id});
  for(const g of graphOptions(s)){
   s.projection=g.mode;s.graphId=g.id;const series=graphSeries(s,g.id);
   for(const a of series){assert.match(a.color,/^#[a-f0-9]{6}$/i);assert(Number.isFinite(a.value(0)));for(let t=0;t<=5;t+=.25)assert(a.value(t)===null||Number.isFinite(a.value(t)))}
   for(const view of VIEW_MODES){
    Object.assign(s,{viewMode:view.id,camYaw:view.yaw,camPitch:view.pitch,camPersp:view.persp,targetYaw:view.yaw,targetPitch:view.pitch});
    for(const t of [0,1.7,3.8,5]){seek(s,t);drawScene(canvas,s)}
   }
   count++;
  }
 }
 assert(count>=60);assert(calls>10000);console.log('scenario/graph combinations:',count,'canvas calls:',calls);
});
test('law IDs are explicit, attention is host-owned, SI guard, scenarios do not leak',async()=>{
 const {selectScenes,bindings}=await load('handbook-adapter');
 const {createScene,seek,scenario}=await load('model');
 const {graphOptions,contextOptions}=await load('graphs');
 for(const id of Object.keys(bindings)){
  const context={source:'formulas',id,visible:true,formId:bindings[id][0].forms[0],unitSystem:'SI'};
  const [a]=selectScenes(context);const s=createScene(a.sceneId,a);
  assert([...graphOptions(s),...contextOptions(s)].some(g=>g.id===a.graphId));assert.equal(scenario(s),a.phenomenon);
  for(const v of [{visible:false},{unitSystem:'CGS'},{formId:null},{source:'inference'},{id:'missing'}])assert.deepEqual(selectScenes({...context,...v}),[]);
 }
 const a=createScene('ballistics'),b=createScene('ballistics');seek(a,2);a.selected.add('forces');assert.equal(b.simTime,0);assert(!b.selected.has('forces'));
});
test('invariants: ballistic energy, drag direction, momentum and translation',async()=>{
 const {createScene,ballModel,impact,motion}=await load('model');
 const model=ballModel(createScene('ballistics').categories[0]);const E0=model.mass*model.V**2/2;
 for(let t=0;t<model.med.end;t+=.02){const v=model.vac.sample(t),m=model.med.sample(t);assert(Math.abs(v.E-E0)<1e-8);assert(Math.abs(m.E+m.loss-E0)<1e-7);assert(m.ax*m.vx+m.ay*m.vy<=0)}
 for(const ph of ['elastic','inelastic','transfer']){const s=createScene('impulse',{phenomenon:ph});const a=impact(s,1),b=impact(s,3);assert.equal(a.p1+a.p2,b.p1+b.p2)}
 const s=createScene('translational');assert.equal(motion(s,2).v,3.2);assert.equal(motion(s,2).s,3.2);
});
test('graph styles follow semantic visual tokens and comparison keys',async()=>{
 const {seriesStyle,palette,BALL_COLORS}=await load('visual-style');
 assert.equal(seriesStyle('translational','v',0).color,palette.mint);
 assert.equal(seriesStyle('translational','a',0).color,palette.gold);
 assert.equal(seriesStyle('rotational','phi',0).color,palette.gold);
 assert.equal(seriesStyle('impulse','p2',0).color,palette.pink);
 assert.equal(seriesStyle('ballistics','Fg','med').color,BALL_COLORS.gravity);
 assert.equal(seriesStyle('ballistics','Fd','med').color,BALL_COLORS.drag);
 assert.equal(seriesStyle('ballistics','Ep','vac').color,BALL_COLORS.potential);
 assert.notEqual(seriesStyle('ballistics','Ep','vac').dash,seriesStyle('ballistics','Ep','med').dash);
});
