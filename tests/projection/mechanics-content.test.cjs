const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const load=id=>import('../../Projection/scenes/'+id+'.mjs');
const near=(a,b)=>assert(Math.abs(a-b)<1e-6,a+' ≠ '+b);
test('equal masses, energy transfer, finite jumps and cylinder dynamics',async()=>{
 const {createScene,impact,spin,cylinder,rotor,motion,impactBodyShape}=await load('model');
 const {graphSeries}=await load('graphs');
 for(const phenomenon of ['elastic','inelastic','transfer']){
  const s=createScene('impulse',{phenomenon}),before=impact(s,1.999),after=impact(s,2);
  assert.equal(s.shape,impactBodyShape(phenomenon));
  assert.equal(s.shape,phenomenon==='inelastic'?'box':'sphere');
  if(phenomenon==='inelastic'){near(after.d,6);near(impact(s,5).d,6);near(after.p1,after.p2)}
  near(before.p,after.p);near(before.K,after.K+after.loss);
  near(after.delta,-after.delta2);assert.equal(after.loss>0,phenomenon==='inelastic');
  for(const id of ['balance','momenta'])for(const line of graphSeries(s,id)){
   assert.deepEqual(line.breaks,[2]);near(line.value(2),after[line.column]);near(line.value(1.999),before[line.column]);
  }
 }
 const pair=createScene('inertia',{phenomenon:'compare'});
 const a=cylinder(pair),b=cylinder(pair,1);
 for(const key of ['mass','R','torque'])near(a[key],b[key]);
 assert(a.I<b.I&&a.eps>b.eps);
 for(const [i,shape] of ['cylinder','ring'].entries()){
  const single=createScene('inertia',{phenomenon:'single',shape});
  near(spin(single,1).eps,spin(pair,1,i).eps);
  near(cylinder(single).I*spin(single,2).eps,a.torque);
 }
 assert.throws(()=>createScene('inertia',{shape:'box'}));
 const circle=createScene('translational',{phenomenon:'circle'});
 near(motion(circle,5).angle,2*Math.PI);
 for(const phenomenon of ['x','y','z']){
  const s=createScene('rotational',{phenomenon}),dt=.00001;
  for(const t of [.5,2,4]){
   const l=spin(s,t-dt),m=spin(s,t),r=spin(s,t+dt);
   near((r.phi-l.phi)/(2*dt),m.omega);near((r.omega-l.omega)/(2*dt),m.eps);
   const p=rotor(s,t,phenomenon,s.shape,1.63);
   near(p.R/80,p.radius);
  }
 }
});
test('series use native units and distinct identities, coverage matrix follows reviewed joins',async()=>{
 const {categories,createScene}=await load('model');
 const {graphOptions,contextOptions,graphSeries}=await load('graphs');
 const {links,zones}=await load('studies');
 const {bindings}=await load('handbook-adapter');
 const catalog=require('./formula-catalog.fixture.cjs');
 const lines=['# Покрытие пяти физических моделей','','Матрица охватывает все сценарии моделей, в том числе не включённые в девять роликов ленты. Указаны идентификаторы применимых форм. Прочерк означает, что прямой связи с формулой нет. При показе справочник отбирает форму по профилю и условиям. Для P054 используется impulse, для P051 и P052 при неравномерном вращении — angular.','',
 'В сравнении полётов 1 означает вакуум, 2 — среду. В сравнении инерции 1 означает сплошной цилиндр, 2 — полый. Σ относится ко всей системе. В P064 индексы обозначают состояния, в P122 — внутренний и наружный радиусы.','',
 '| Этюд | Сценарий | Выделение | Функция или мера | Формулы и ограничения |','|---|---|---|---|---|'];
 const seen=new Set();
 for(const cat of categories){
  const available=links(cat.id,id=>{
   const law=catalog.formulas.find(l=>l.law_id===id);
   return {source:'formulas',visible:true,unitSystem:'SI',formIds:['source',...law.forms.variants.map(f=>f.id)]};
  });
  for(const ph of cat.phenomena)for(const shape of cat.id==='inertia'&&ph.id==='single'?['cylinder','ring']:[undefined]){
   const s=createScene(cat.id,{phenomenon:ph.id,shape}),options=graphOptions(s);
   const groups=zones(cat.id,ph.id,[...options,...contextOptions(s)],available,undefined,s.shape);
   for(const g of groups)for(const f of g.functions){
    if(!f.static){
     const series=graphSeries(s,f.id);
     assert.equal(new Set(series.map(l=>l.label)).size,series.length);
     for(const line of series){
      const source=options.find(o=>o.id===line.column);
      if(source)assert.equal(source.unit,f.unit);
      for(const t of [0,.5,1.99,2,3,5])assert(line.value(t)===null||Number.isFinite(line.value(t)));
     }
    }
    const laws=f.laws.map(l=>{
     seen.add(l.lawId);
     if(cat.id==='ballistics'&&['P004','P049','P064'].includes(l.lawId)){
      assert.notEqual(ph.id,'medium_only');assert.equal(l.objects,'1');
     }
     if(l.lawId==='P054')assert.equal(l.formId,'impulse');
     if(cat.id==='rotational'&&['P051','P052'].includes(l.lawId))assert.equal(l.formId,'angular');
     return l.lawId+(l.objects?' ('+l.objects+')':'')+' · '+l.forms.join('/');
    });
    lines.push('| '+[cat.label,ph.label+(shape?shape==='ring'?' · полый':' · сплошной':''),g.contextId,f.name+' '+(f.static?'(без графика)':f.symbol+' ['+f.unit+']'),laws.join(', ')||'—'].join(' | ')+' |');
   }
  }
 }
 assert.deepEqual(seen,new Set(Object.keys(bindings)));
 const file=__dirname+'/../../Projection/scenes/COVERAGE.md',text=lines.join('\n')+'\n';
 if(process.env.WRITE_SCENE_MATRIX==='1')fs.writeFileSync(file,text);
 assert.equal(fs.readFileSync(file,'utf8'),text);
});

test('inelastic rendering uses two contact-aligned blocks; other collisions keep spherical bodies',async()=>{
 const {createScene,scenario,pt,impact,impactBodyShape}=await load('model');
 const {createShapeMesh}=await load('mesh');
 const renderer=fs.readFileSync(__dirname+'/../../Projection/scenes/renderer.mjs','utf8');
 const source=renderer.slice(renderer.indexOf('function renderActiveCategoryScene('),renderer.indexOf('// Model coordinates'));
 for(const phenomenon of ['elastic','transfer','inelastic']){
  const state=createScene('impulse',{phenomenon}),calls=[];
  const noop=()=>{},ink=()=>({line:noop,tag:noop,dot:noop,measure:noop,arc:noop,arrow:noop,body:(...args)=>calls.push(args)});
  const render=new Function('state','scenario','pt','impact','impactBodyShape','ink','layerDraw','cyan','pink','gold',source+'return renderActiveCategoryScene;')
   (state,scenario,pt,impact,impactBodyShape,ink,noop,'cyan','pink','gold');
  for(const time of [2,3,5]){
   calls.length=0;render(0,0,1,time/state.duration);
   assert.equal(calls.length,2);
   const expected=phenomenon==='inelastic'?'box':'sphere';
   assert(calls.every(c=>c[0]===expected));
   const [a,b]=calls,mesh=createShapeMesh(expected,a[3]),xs=mesh.vertices.map(v=>v.x);
   const span=Math.max(...xs)-Math.min(...xs);
   if(phenomenon==='inelastic'||time===2)near(b[1].x-a[1].x,span);
  }
 }
});
