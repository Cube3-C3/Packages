'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.PACKAGES_URL||'http://127.0.0.1:8767/Packages/';
const grade=async(p,g)=>{
  await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('12/12 JSON'));
  if(await p.isHidden('#contextMenu'))await p.click('#contextToggle');
  await p.click('#gradeToggle');
  await p.click('[data-context-choice="grade:'+g+'"]');
  assert.equal(await p.evaluate(()=>educationProfile.grade),g);
};
async function ready(p,g){
  await p.waitForFunction(g=>window.Matchin?.tasks.catalog&&Matchin.physics.store.status==='ready'&&educationProfile.grade===g,g);
  const state=await p.evaluate(()=>{
    const {catalog,weights}=Matchin.tasks;
    const items=[...document.querySelectorAll('.task-tile')].map(t=>t.textContent);
    return {items,ids:[...weights.keys()],grades:catalog.grades_by_id,tiles:catalog.tiles};
  });
  const expected=Object.keys(state.grades).filter(id=>state.grades[id]<=Number(g)+1);
  assert.deepEqual(state.ids.sort(),expected.sort());
  const score=id=>state.grades[id]>+g+1?0:state.grades[id]>+g?.15:.5**(+g-state.grades[id]);
  const rank=t=>Math.max(...t.ids.map(score));
  assert.deepEqual(state.items,state.tiles.filter(rank).sort((a,b)=>rank(b)-rank(a)).map(t=>t.label));
  assert.ok(await p.evaluate(()=>{
    const r=document.querySelector('#reference').getBoundingClientRect();
    return r.right<=innerWidth&&r.top>=0&&[...document.querySelectorAll('.field,.statement-reference,.task-tiles,.history-start,.history-panel')].every(e=>{
      const b=e.getBoundingClientRect();return b.right<=r.left||b.top>=r.bottom||b.bottom<=r.top||b.left>=r.right;
    });
  }));
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PROJECTION_CHROMIUM||(process.env.CI?undefined:'/usr/bin/chromium')});
 try{
  for(const width of [390,1280]){
   const ctx=await browser.newContext({viewport:{width,height:844},hasTouch:width===390,reducedMotion:'reduce'});
   ctx.setDefaultTimeout(45000);
   const errors=[];
   ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
   ctx.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(base))errors.push(r.url())});
   ctx.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
   const p=await ctx.newPage();
   await p.goto(base+'Projection/');
   assert.equal(await p.evaluate(()=>educationProfile.grade),'12');
   await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('12/12 JSON'));
   await p.evaluate(()=>{localStorage.removeItem(educationProfile.key);localStorage.setItem('projection-context-v1',JSON.stringify({grade:'7',type:'laws'}))});
   await p.reload();
   assert.equal(await p.evaluate(()=>educationProfile.grade),'7');
   await grade(p,'8');await p.click('.matchin-link');await ready(p,'8');
   await p.click('.component-title');
   const total=await p.evaluate(()=>Matchin.tasks.weights.size);
   assert.ok((await p.innerText('.context-label')).includes(total+' из '+total));
   await p.click('.component-title');
   await p.reload();await ready(p,'8');
   await p.goBack();await p.waitForURL('**/Projection/');
   await p.goForward();await ready(p,'8');
   await p.click('#reference');
   const projection=await (await p.waitForSelector('#projection-view iframe')).contentFrame();
   await projection.waitForFunction(()=>window.educationProfile?.grade==='8');
   assert.equal(await p.evaluate(()=>educationProfile.grade),'8');
   await grade(projection,'10');await projection.click('.matchin-link');await p.waitForSelector('#projection-view',{state:'hidden'});await ready(p,'10');
   await p.getByText('Логарифмы',{exact:true}).click();
   const q=await ctx.newPage();await q.goto(base+'Projection/');
   await grade(q,'5');await ready(p,'5');
   assert.ok(await p.isHidden('[data-law-task="V001"]'));
   await grade(q,'7');await ready(p,'7');
   await p.getByText('Неравенства',{exact:true}).click();
   await grade(q,'12');await ready(p,'12');
   assert.equal(await p.getByText('Неравенства',{exact:true}).getAttribute('aria-pressed'),'false');
   assert.equal(await p.getByText('Логарифмы',{exact:true}).getAttribute('aria-pressed'),'false');
   while(await p.locator('.task-tile[aria-pressed=true]').count())await p.locator('.task-tile[aria-pressed=true]').first().click();
   assert.ok(await p.isVisible('.task-empty'));
   assert.ok(await p.isDisabled('[data-mode=task]'));
   await p.getByText('Квадратные уравнения',{exact:true}).click();
   await p.click('[data-mode=task]');
   await p.waitForSelector('.field[data-task]');
   const active=()=>p.evaluate(()=>{const f=Matchin.fields[0];return [f.task.id,f.head,f.editor.view().text,f.transformationHistory.entries.length]});
   const a=await active();assert.ok(['EQ006','EQ007','V001'].includes(a[0]));
   await grade(q,'5');await p.waitForFunction(()=>educationProfile.grade==='5');
   assert.deepEqual(await active(),a);
   await p.click('#reference');await p.waitForSelector('#projection-view iframe');
   await p.click('#projection-view > button');await p.waitForSelector('#projection-view',{state:'hidden'});assert.deepEqual(await active(),a);
   assert.deepEqual(errors,[]);
   if(width===390){
    await p.route('**/math_data/inference.catalog.json',r=>r.abort());
    assert.ok(await p.evaluate(async()=>{
      const store=Matchin.physics.store,previous=store.catalogue;
      await store.load();
      return store.status==='stale'&&store.catalogue===previous;
    }));
    await p.unroute('**/math_data/inference.catalog.json');
    assert.ok(await p.evaluate(async()=>!!await Matchin.physics.store.load()));
   }
   console.log('PASS',width,'migration, navigation, tiles, weights, manual filters, active task',a);
   await ctx.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
