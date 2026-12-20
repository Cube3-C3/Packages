const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PROJECTION_CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
 for(const viewport of [{width:390,height:844},{width:1024,height:844}]){
  const page=await browser.newPage({viewport});let errors=[];page.on('pageerror',e=>errors.push(String(e)));
  const base=process.env.PROJECTION_SCENES_URL||'http://localhost:8765/Projection/';
  await page.goto(base+'etudes.html');const player=page.locator('projection-scene-player');
  await player.locator('canvas').waitFor();
  let count=0;
  for(const id of ['ballistics-vacuum_only-sphere','translational-straight-box','rotational-z-dumbbell','impulse-elastic-sphere','inertia-compare-cylinder']){
   await page.locator('#scene').selectOption(id);
   const scenarios=await player.getByLabel('Сценарий').locator('option').evaluateAll(ns=>ns.map(n=>n.value));
   for(const scenario of scenarios){
    await player.getByLabel('Сценарий').selectOption(scenario);
    const graphs=await player.getByLabel('График').locator('option').evaluateAll(ns=>ns.map(n=>n.value));
    for(const graph of graphs){
     await player.getByLabel('График').selectOption(graph);
     await player.evaluate(n=>n.control.seek(1.7));
     assert.equal(await player.evaluate(n=>n.control.getState().graphId),graph);
     if(['Fg','T','R','d'].includes(graph))assert(!await player.locator('svg').isVisible());
     else assert(await player.locator('svg path[data-series]').count()>0);
     assert(await player.locator('canvas').evaluate(n=>n.width>0&&n.getContext('2d').getImageData(0,0,n.width,n.height).data.some(x=>x!==0)));
     count++;
    }
   }
  }
  await player.getByRole('button',{name:'Пуск'}).click();await page.waitForTimeout(120);
  assert(await player.evaluate(n=>n.control.getState().playing));
  await page.locator('#next').click();assert.equal(await player.evaluate(n=>n.control.getState().playing),false);
  // Real adapter in isolation; a blocked context creates no UI.
  await page.evaluate(async()=>{const {attachHandbookScene}=await import('./scenes/handbook-adapter.mjs');const zone=document.createElement('section');zone.id='integration';document.body.append(zone);await attachHandbookScene(zone,{source:'formulas',id:'P064',visible:false,formId:'source',unitSystem:'SI'});if(zone.children.length)throw Error('Hidden context leaked');await attachHandbookScene(zone,{source:'formulas',id:'P064',visible:true,formId:'source',unitSystem:'SI'});});
  await page.locator('#integration summary').click();const embedded=page.locator('#integration projection-scene-player');await embedded.locator('canvas').waitFor();
  assert.equal(await embedded.evaluate(n=>n.control.getState().phenomenon),'vacuum_only');
  assert.deepEqual(await embedded.getByLabel('График').locator('option').evaluateAll(ns=>ns.map(n=>n.value)),['E','balance']);
  await page.getByLabel('Сценарий этюда').selectOption('1');
  assert.equal(await embedded.evaluate(n=>n.control.getState().phenomenon),'compare');
  await page.locator('#integration summary').click();await embedded.waitFor({state:'detached'});
  assert.deepEqual(errors,[]);console.log(viewport.width+': '+count+' scenario/graph cases and integration passed');
  await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
