const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..');
const source='https://raw.githubusercontent.com/Cube3-C3/Packages/dev/';
const base=process.env.PROJECTION_SCENES_URL||'http://localhost:8765/Projection/';

async function run(browser,width){
 const mobile=width===390;
 const page=await browser.newPage({viewport:{width,height:844},isMobile:mobile,hasTouch:mobile});
 page.setDefaultTimeout(7500);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 await page.route(source+'**',r=>r.fulfill({path:path.join(root,r.request().url().slice(source.length)),
  contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'}}));
 await page.addInitScript(()=>{
  const request=window.requestAnimationFrame.bind(window),cancel=window.cancelAnimationFrame.bind(window);
  const pending=new Set();
  window.stats={max:0,pending,observers:new Set(),listeners:new Set()};
  for(const name of ['ResizeObserver','IntersectionObserver']){
   window[name]=class extends window[name]{
    observe(target,...args){
     if(target.matches('canvas,projection-scene-player'))stats.observers.add(this);
     super.observe(target,...args);
    }
    disconnect(){stats.observers.delete(this);super.disconnect()}
   };
  }
  const add=EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener=function(type,fn,opts){
   if(opts?.signal){
    stats.listeners.add(fn);
    add.call(opts.signal,'abort',()=>stats.listeners.delete(fn),{once:true});
   }
   return add.call(this,type,fn,opts);
  };
  window.requestAnimationFrame=cb=>{
   const id=request(t=>{pending.delete(id);cb(t)});
   if(cb.name==='frame')pending.add(id);
   stats.max=Math.max(stats.max,pending.size);
   return id;
  };
  window.cancelAnimationFrame=id=>{pending.delete(id);cancel(id)};
 });
 await page.goto(base+'index.html?ref=dev&scenes=1');
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('12/12 JSON'));
 const cards=page.locator('study-preview'),ball=page.locator('#feed [data-key="etudes:ballistics"]');
 const stage=ball.locator('.study-stage'),play=ball.locator('.study-play');
 const player=page.locator('.post-layer projection-scene-player');
 const count=async n=>{
  await page.waitForTimeout(220);
  assert.deepEqual(await page.evaluate(()=>[document.querySelectorAll('study-preview canvas').length,stats.pending.size]),[n,n]);
 };
 const center=el=>el.evaluate(n=>n.scrollIntoView({block:'center'}));
 if(!await page.isVisible('#search'))await page.click('#searchToggle');
 await page.fill('#search','Механика');
 assert(await page.locator('#feed .knowledge:not(.study)').count()>0);
 assert(await cards.count()>0);
 await page.fill('#search','Этюд');
 await page.waitForFunction(()=>document.querySelectorAll('study-preview').length===5);
 if(mobile){
  await center(cards.first());await count(1);
  const gap=await cards.evaluateAll(ns=>ns[1].getBoundingClientRect().top-ns[0].getBoundingClientRect().top);
  await page.evaluate(d=>scrollBy(0,d),gap/2+4);
  await count(1);
  assert.equal(await cards.first().locator('canvas').count(),1);
  for(const i of [4,2,0,3,1])await center(cards.nth(i));
 }else{
  await count(0);
  await cards.first().hover();await count(1);
  await page.mouse.move(1,1);await count(0);
  await center(stage);await stage.focus();await count(1);
  await page.keyboard.press('Tab');await count(1);
  assert(await play.evaluate(n=>document.activeElement===n));
  await play.blur();await count(0);
  await stage.hover();
 }
 await count(1);
 assert.equal(await ball.locator('canvas').count(),1);
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))});
 await count(0);
 await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});
 await count(1);
 await play.click();await count(0);
 await page.evaluate(()=>scrollBy(0,8));await count(0);
 const y=await page.evaluate(()=>scrollY);
 await stage.click();
 await player.locator('canvas').waitFor();
 await count(0);
 const highlight=player.getByLabel('Выделение'),graph=player.getByLabel('График');
 await highlight.selectOption('energy');
 await graph.selectOption('E');
 const law=page.locator('.study-laws [data-law-id="P064"]');
 assert.equal(await law.getAttribute('data-form-id'),'source');
 await player.getByLabel('Сценарий').selectOption('medium_only');
 assert.equal(await law.count(),0);
 await player.getByLabel('Сценарий').selectOption('vacuum_only');
 const canvas=player.locator('canvas');
 if(mobile)await canvas.tap();
 else{
  const {x,y,width,height}=await canvas.boundingBox();
  await page.mouse.move(x+width/2,y+height/2);
  await page.mouse.down();await page.waitForTimeout(380);
  assert.equal(await canvas.evaluate(n=>n.style.cursor),'grabbing');
  await page.mouse.move(x+width/2+30,y+height/2);
  await page.mouse.up();
  assert.equal(await player.evaluate(n=>n.control.getState().playing),false);
  await canvas.click();
 }
 await page.waitForFunction(()=>document.querySelector('projection-scene-player').control.getState().time>0);
 await law.click();
 await page.locator('.post-layer [data-key="formulas:P064"]').waitFor();
 await page.goBack();
 await player.locator('canvas').waitFor();
 assert.equal(await graph.inputValue(),'E');
 assert.equal(await player.evaluate(n=>n.control.getState().playing),false);
 await highlight.selectOption('measure');
 assert.equal(await graph.inputValue(),'y');
 assert.equal(await law.count(),0);
 await page.click('.post-layer .heart');
 await page.click('.post-back');
 await page.waitForSelector('.post-layer',{state:'hidden'});
 await count(0);
 assert.equal(await ball.locator('.heart').getAttribute('aria-pressed'),'true');
 assert(Math.abs(await page.evaluate(()=>scrollY)-y)<3);
 await page.emulateMedia({reducedMotion:'reduce'});
 await center(cards.nth(2));
 if(!mobile)await cards.nth(2).hover();
 await count(0);
 await cards.nth(2).locator('.study-play').click();await count(1);
 await page.fill('#search','no_such_study');
 await count(0);
 assert.equal(await cards.count(),0);
 assert.deepEqual(await page.evaluate(()=>[stats.observers.size,stats.listeners.size]),[0,0]);
 await page.click('#contextToggle');
 await page.click('#contextToggle');await page.click('#gradeToggle');
 await page.click('[data-context-choice="grade:7"]');await page.click('#contextToggle');
 await page.click('#searchToggle');await page.fill('#search','ballistics');
 await stage.click();
 await highlight.selectOption('energy');await graph.selectOption('E');
 assert.equal(await law.count(),0);
 await page.click('.post-back');
 await page.waitForSelector('.post-layer',{state:'hidden'});
 await page.click('#menu');
 await page.click('[data-filter-option="units:CGS"]');
 assert.equal(await cards.count(),0);
 assert.deepEqual(errors,[]);
 const peak=await page.evaluate(()=>stats.max);
 assert.equal(peak,1);

 if(!mobile){
  // Deliberately broken imports. Keep normal-run console assertions above separate.
  await page.route('**/scenes/{preview,player}.mjs',r=>r.fulfill({
   contentType:'text/javascript',body:'throw Error("offline")'
  }));
  await page.reload();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('12/12 JSON'));
  await page.click('#searchToggle');await page.fill('#search','ballistics');
  await stage.waitFor();await center(stage);await play.click();
  await page.waitForFunction(()=>document.querySelector('.study-play')?.disabled);
  await stage.click();
  await page.getByText('Сцена недоступна',{exact:true}).waitFor();
  await page.click('.post-back');
  await count(0);
 }
 console.log(width,'passed, peak concurrent frame callbacks',peak);
 await page.close();
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PROJECTION_CHROMIUM||'/usr/bin/chromium'});
 try{for(const width of [390,1024])await run(browser,width)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
