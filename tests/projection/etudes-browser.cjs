const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..');
const source='https://raw.githubusercontent.com/Cube3-C3/Packages/'+'a'.repeat(40)+'/';
const base=process.env.PROJECTION_SCENES_URL||'http://localhost:8765/Projection/';

// Switching context and paging through expressions cannot resize either band.
async function checkSummaryGeometry(player){
 await player.evaluate(el=>Promise.all(el.closest('.post-layer').getAnimations().map(a=>a.finished)));
 const tabs=player.locator('.tabs'),pager=player.locator('.pager'),canvas=player.locator('canvas');
 const stable=await Promise.all([tabs.boundingBox(),pager.boundingBox(),canvas.boundingBox()]);
 assert.equal(stable[0].height,44);assert.equal(stable[1].height,112);
 async function verify(){
  assert.deepEqual(await Promise.all([tabs.boundingBox(),pager.boundingBox(),canvas.boundingBox()]),stable);
  const formulaBand=await player.locator('.equations').boundingBox();
  const formulas=await player.locator('.study-summary .formula-lines').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {top:r.top,bottom:r.bottom}}));
  assert.ok(formulas.every(r=>r.top>=formulaBand.y-1&&r.bottom<=formulaBand.y+formulaBand.height+1),'tall formulas stay within their reserved band');
 }
 await verify();
 for(const tile of await tabs.locator('button').all()){
  await tile.click();await verify();
  const next=player.getByLabel('Далее по формулам');
  if(await next.isEnabled()){
   await next.click();await verify();
   await player.getByLabel('Назад по формулам').click();await verify();
  }
 }
}
async function checkVertical(page,player,mobile){
 const ids=await page.locator('#etudeShelf article').evaluateAll(nodes=>nodes.map(n=>n.dataset.key.split(':')[1]));
 const current=page.locator('.post-layer .study-view:not(.study-neighbor)');
 const wait=async i=>{
  await page.waitForFunction(id=>document.querySelector('.post-layer .study-view:not(.study-neighbor)')?.dataset.key==='etudes:'+id,ids[i]);
  await page.waitForTimeout(260);
  if(['triangle-congruence','series-parallel'].includes(ids[i])){
   assert.equal(await current.locator('.series-stage').count(),1);
   assert.equal(await player.count(),0);
  }else{
   await player.locator('canvas').waitFor();
   assert.equal(await player.count(),1);
   assert.equal(await player.evaluate(n=>n.control.getState().playing),true);
  }
 };
 const index=ids.indexOf('ballistics-vacuum_only-sphere'),dir=index+2<ids.length?1:-1;
 await wait(index);
 const back=await page.locator('.post-back').boundingBox(),title=await player.locator('.name').boundingBox();
 assert(back.x<title.x&&Math.abs(back.y-title.y)<32);
 const canvas=player.locator('canvas'),box=await canvas.boundingBox();
 assert(box.height>500);
 const first=await player.elementHandle();
 const x=Math.round(box.x+box.width/2),y=Math.round(box.y+box.height/2);
 if(mobile){
  const cdp=await page.context().newCDPSession(page);
  const touch=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
  await touch('touchStart',[{x,y}]);await touch('touchMove',[{x,y:y-145*dir}]);
  const neighbor=page.locator('.study-neighbor');
  await neighbor.waitFor();
  const preview=neighbor.locator('projection-scene-player');if(await preview.count())assert.equal(await preview.evaluate(n=>n.control.getState().playing),false);
  assert(Math.abs((await first.boundingBox()).y+844*dir-(await neighbor.boundingBox()).y)<2);
  await touch('touchEnd',[]);
  await cdp.detach();
 }else{
  await page.mouse.move(x,y);await page.mouse.wheel(0,125*dir);
 }
 await wait(index+dir);
 assert(await first.evaluate(n=>!n.isConnected&&!n.control));
 const key=dir===1?'ArrowDown':'ArrowUp',reverse=dir===1?'ArrowUp':'ArrowDown';
 const control=()=>current.locator('canvas,.series-stage').first();
 await control().press(key);await wait(index+2*dir);
 await control().press(reverse);await wait(index+dir);await control().press(reverse);await wait(index);
 await page.click('.post-back');
 await page.waitForSelector('.post-layer',{state:'hidden'});
 await page.waitForTimeout(300);
}
async function run(browser,width){
 const mobile=width===390;
 const page=await browser.newPage({viewport:{width,height:844},isMobile:mobile,hasTouch:mobile});
 page.setDefaultTimeout(7500);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 await page.route('https://api.github.com/repos/Cube3-C3/Packages/commits/dev',r=>r.fulfill({json:{sha:'a'.repeat(40)}}));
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
   if(['frame','tick'].includes(cb.name))pending.add(id);
   stats.max=Math.max(stats.max,pending.size);
   return id;
  };
  window.cancelAnimationFrame=id=>{pending.delete(id);cancel(id)};
 });
 await page.goto(base+'index.html?ref=dev');
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('12/12 JSON'));
 const cards=page.locator('study-preview'),ball=page.locator('#feed [data-key="etudes:ballistics-vacuum_only-sphere"]');
 const stage=ball.locator('.study-stage'),play=ball.locator('.study-play');
 const player=page.locator('.post-layer projection-scene-player');
 const count=async n=>{
  await page.waitForTimeout(220);
  assert.deepEqual(await page.evaluate(()=>[document.querySelectorAll('study-preview canvas').length,stats.pending.size]),[n,n]);
 };
 const center=el=>el.evaluate(n=>n.scrollIntoView({block:'center',inline:'center'}));
 // The normal URL includes the shelf after two posts, without a feature flag.
 assert.equal(await page.locator('#feed > :nth-child(3)').getAttribute('id'),'etudeShelf');
 assert.equal(await page.locator('#etudeShelf study-preview').count(),9);
 assert.equal(await page.locator('#feed > .study').count(),0);
 assert(await page.locator('.etude-track').evaluate(n=>n.scrollWidth>n.clientWidth));
 if(!await page.isVisible('#search'))await page.click('#searchToggle');
 await page.fill('#search','Механика');await page.click('#applySearch');
 assert(await page.locator('#feed .knowledge:not(.study)').count()>0);
 assert(await cards.count()>0);
 await page.fill('#search','Этюд');await page.click('#applySearch');
 await page.waitForFunction(()=>document.querySelectorAll('study-preview').length===9);
 if(mobile){
  const rail=page.locator('.etude-track');
  await center(rail);await count(1);
  const old=await page.locator('study-preview[playing]').evaluate(n=>n.config.sceneId);
  await cards.last().evaluate(n=>n.scrollIntoView({block:'nearest',inline:'center'}));await count(1);
  const next=await page.locator('study-preview[playing]').evaluate(n=>n.config.sceneId);
  assert.notEqual(next,old,'horizontal scroll changes the active preview');
  assert(await page.locator('study-preview[playing]').evaluate(n=>{
   const r=n.stage.getBoundingClientRect(),t=n.closest('.etude-track').getBoundingClientRect();
   return Math.min(t.right,r.right)-Math.max(t.left,r.left)>=.55*r.width;
  }));
 }else{
  await count(0);
  await cards.first().hover();await count(1);
  await page.mouse.move(1,1);await count(0);
  await center(stage);await stage.focus();await count(1);
  await page.keyboard.press('Tab');await count(1);
  assert(await play.evaluate(n=>document.activeElement===n));
  await play.blur();await count(0);
 }
 await center(stage);
 const pos=()=>page.evaluate(()=>[scrollY,document.querySelector('.etude-track').scrollLeft,document.querySelector('#search').value]);
 const before=await pos();
 await stage.click();
 await player.locator('canvas').waitFor();
 assert.equal(await player.locator('header select,header .name:is(button),dialog').count(),0);
 await page.locator('.post-layer').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
 const header=await player.locator('header').boundingBox(),back=page.locator('.post-layer .post-back'),heart=page.locator('.post-layer .heart');
 const backBox=await back.boundingBox(),heartBox=await heart.boundingBox(),rail=await player.locator('.rail').boundingBox();
 assert.equal(header.height,64);
 assert.equal(header.y,mobile?0:15);
 assert.equal(backBox.width,46);assert.equal(backBox.height,46);assert.equal(heartBox.width,46);assert.equal(heartBox.height,46);
 assert.equal(backBox.y,heartBox.y);
 assert.ok(Math.abs((backBox.x-header.x)-(header.x+header.width-heartBox.x-heartBox.width))<1);
 assert.ok(Math.abs(heartBox.x+heartBox.width-rail.x-rail.width)<1,'favorite aligns with the right-side controls');
 assert.equal(await back.evaluate(n=>getComputedStyle(n).borderRadius),'50%');
 if(!mobile){
  await back.hover();
  assert.equal(await back.evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(32, 68, 70)');
  await page.mouse.move(header.x+header.width/2,header.y+header.height/2);
 }
 const stableCanvas=await player.locator('canvas').boundingBox();
 const collapsedTiles=await player.locator('.tabs button').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().height));
 await player.locator('.equations').click();
 const band=await player.locator('.tabs').boundingBox(),list=await player.locator('.details').boundingBox();
 assert.ok(band.y+band.height<=list.y,'context row must not overlap the formulas');
 const tiles=await player.locator('.tabs button').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {height:r.height,bottom:r.bottom}}));
 assert.deepEqual(tiles.map(r=>r.height),collapsedTiles,'expansion must not resize context tiles');
 assert.ok(tiles.every(r=>r.height<=34&&r.bottom<=list.y),'compact tiles remain entirely above the formula list');
 assert.deepEqual(await player.locator('canvas').boundingBox(),stableCanvas,'opening description must not move or resize scene');
 assert(await player.locator('.study-laws .formula-zone').evaluateAll(nodes=>nodes.every(n=>getComputedStyle(n).overflowX==='visible'&&n.scrollWidth<=n.clientWidth+3)));
 await player.locator('.study-laws').hover();
 await page.mouse.wheel(0,185);
 await page.waitForTimeout(330);
 assert.equal(await player.evaluate(n=>n.control.getState().sceneId),'ballistics');
 await player.getByLabel('Свернуть').click();
 await checkSummaryGeometry(player);
 await checkVertical(page,player,mobile);
 assert.deepEqual(await pos(),before);
 // One result isolates the scene's attention and makes the pause test deterministic.
 await page.fill('#search','ballistics-vacuum_only-sphere');await page.click('#applySearch');
 await center(stage);
 if(!mobile)await stage.hover();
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
 assert.equal(await cards.locator('canvas').count(),0);
 assert.equal(await player.evaluate(n=>n.control.getState().playing),true);
 await player.locator('.play').click();
 await count(0);
 const highlight=key=>player.locator('[data-mode="'+key+'"]').click();
 const graph=async key=>{
  await player.getByLabel('Графики').click();
  await player.locator('[data-graph="'+key+'"]').click();
  await player.getByLabel('Свернуть').click();
  await player.locator('.equations').click();
 };
 await highlight('energy');
 await graph('E');
 const law=page.locator('.study-laws [data-law-id="P064"]');
 assert.equal(await law.getAttribute('data-form-id'),'source');
 const projectionLabel=await law.locator('.formula').first().getAttribute('aria-label');
 assert(projectionLabel);
 assert.equal(await law.locator('.study-description').count(),0);
 const order=await page.locator('.study-laws .study-law').evaluateAll(nodes=>nodes.map(n=>n.dataset.lawId+':'+n.dataset.formId));
 const stateBeforeHint=await player.evaluate(n=>n.control.getState().graphId);
 await law.locator('.law-pick').click();
 assert.equal(await law.getAttribute('data-active'),'true');
 assert.equal(await player.locator('.tabs .context-hint').getAttribute('data-mode'),'energy');
 assert.equal(await player.evaluate(n=>n.control.getState().graphId),stateBeforeHint);
 const formulaRow=await law.boundingBox(),goBox=await law.locator('.law-open').boundingBox();
 assert(Math.abs(formulaRow.height-goBox.height)<=1,'link fills the entire row height');
 assert.equal(await player.locator('select,dialog').count(),0);
 assert.equal(await player.evaluate(n=>n.control.getState().phenomenon),'vacuum_only');
 const canvas=player.locator('canvas');
 if(mobile)await canvas.tap();
 else{
  const {x,y,width,height}=await canvas.boundingBox();
  await page.mouse.move(x+width/2,y+height/2);
  await page.mouse.down();await page.waitForTimeout(380);
  assert(await player.evaluate(n=>n.control.getState().captured));
  await page.mouse.move(x+width/2+30,y+height/2);
  await page.mouse.up();
  assert.equal(await player.evaluate(n=>n.control.getState().playing),false);
  await canvas.click();
 }
 await page.waitForFunction(()=>document.querySelector('projection-scene-player').control.getState().playing);
 await law.locator('.law-open').click();
 const lawPost=page.locator('.post-layer [data-key="formulas:P064"]');
 await lawPost.waitFor();
 assert.equal(await lawPost.locator('.formula').first().getAttribute('aria-label'),projectionLabel);
 await page.goBack();
 await player.locator('canvas').waitFor();
 assert.equal(await player.evaluate(n=>n.control.getState().graphId),'E');
 assert.equal(await player.evaluate(n=>n.control.getState().playing),false);
 await highlight('energy'); // remove the active secondary selection
 if(await player.locator('[data-mode=measure]').getAttribute('aria-pressed')!=='true')await highlight('measure');
 assert.equal(await player.evaluate(n=>n.control.getState().graphId),'y');
 assert.equal(await law.getAttribute('data-active'),'false','law remains present when its context is inactive');
 assert.deepEqual(await page.locator('.study-laws .study-law').evaluateAll(nodes=>nodes.map(n=>n.dataset.lawId+':'+n.dataset.formId)),order);
 await law.locator('.law-pick').click();
 assert.equal(await player.locator('.tabs .context-hint').getAttribute('data-mode'),'energy');
 assert.equal(await player.evaluate(n=>n.control.getState().graphId),'y');
 await highlight('energy');
 assert.equal(await law.getAttribute('data-active'),'true');
 assert.equal(await player.locator('.tabs .context-hint').count(),0);
 await page.click('.post-layer .heart');
 await page.click('.post-back');
 await page.waitForSelector('.post-layer',{state:'hidden'});
 await count(0);
 assert.equal(await ball.locator('.heart').getAttribute('aria-pressed'),'true');
 assert(Math.abs(await page.evaluate(()=>scrollY)-y)<3);
 // The old scenario selector is replaced by a distinct feed entry and session.
 await page.fill('#search','ballistics');await page.click('#applySearch');
 const comparison=page.locator('#feed [data-key="etudes:ballistics-compare-sphere"] .study-stage');
 await center(comparison);
 await page.waitForFunction(()=>document.querySelector('[data-key="etudes:ballistics-compare-sphere"] img')?.naturalWidth>0);
 await comparison.click();await player.locator('canvas').waitFor();
 assert.deepEqual(await player.evaluate(n=>{const s=n.control.getState();return [s.studyId,s.phenomenon,s.shape]}),['ballistics-compare-sphere','compare','sphere']);
 await highlight('energy');await player.locator('.equations').click();
 await law.waitFor();assert.match(await law.locator('.law-pick span').last().innerText(),/^1 · /);
 assert.equal(await player.locator('select,dialog').count(),0);
 await page.click('.post-back');await page.waitForSelector('.post-layer',{state:'hidden'});
 for(const [scene,mode,id,form] of [['rotational-z-dumbbell','speed','P052','angular'],['impulse-inelastic-box','change','P054','impulse']]){
  await page.fill('#search',scene);await page.click('#applySearch');
  await page.locator('#feed [data-key="etudes:'+scene+'"] .study-stage').click();
  await highlight(mode);
  await player.locator('.equations').click();
  const link=page.locator('.study-laws [data-law-id="'+id+'"]');
  await link.waitFor();
  assert.equal(await link.getAttribute('data-form-id'),form);
  const state=await player.evaluate(n=>n.control.getState());
  if(scene==='impulse-inelastic-box')assert.deepEqual([state.phenomenon,state.shape],['inelastic','box']);
  await link.locator('.law-open').click();
  await page.locator('.post-layer [data-key="formulas:'+id+'"]').waitFor();
  await page.goBack();
  await player.locator('canvas').waitFor();
  const restored=await player.evaluate(n=>n.control.getState());
  for(const key of ['sceneId','phenomenon','graphId'])assert.equal(restored[key],state[key]);
  await page.click('.post-back');
  await page.waitForSelector('.post-layer',{state:'hidden'});
 }
 await page.fill('#search','inertia');await page.click('#applySearch');
 await page.locator('#feed [data-key="etudes:inertia-compare-cylinder"] .study-stage').click();
 await player.locator('canvas').waitFor();
 await checkSummaryGeometry(player);
 assert.deepEqual(await player.evaluate(n=>{const s=n.control.getState();return [s.phenomenon,s.shape]}),['compare','cylinder']);
 await player.locator('.camera-key').click();
 assert.equal(await player.locator('select,dialog').count(),0);
 await player.locator('.camera-key').click();
 if(await player.locator('[data-mode=torque]').getAttribute('aria-pressed')!=='true')await highlight('torque');
 await player.locator('.equations').click();
 await page.locator('.study-laws [data-law-id="P122"]').waitFor();
 assert.equal(await page.locator('.study-laws [data-law-id="P121"]').count(),1);
 await page.click('.post-back');
 await page.waitForSelector('.post-layer',{state:'hidden'});
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.fill('#search','Этюд');await page.click('#applySearch');
 await center(cards.nth(2));
 if(!mobile)await cards.nth(2).hover();
 await count(0);
 await cards.nth(2).locator('.study-play').click();await count(1);
 await page.fill('#search','no_such_study');await page.click('#applySearch');
 await count(0);
 assert.equal(await cards.count(),0);
 assert.deepEqual(await page.evaluate(()=>[stats.observers.size,stats.listeners.size]),[0,0]);
 await page.click('#contextToggle');
 await page.click('#contextToggle');await page.click('#gradeToggle');
 await page.click('[data-context-choice="grade:7"]');await page.click('#contextToggle');
 await page.click('#searchToggle');await page.fill('#search','ballistics-vacuum_only-sphere');await page.click('#applySearch');
 await stage.click();
 await highlight('energy');await graph('E');
 assert.equal(await law.count(),0);
 await highlight('forces');
 if(!await player.locator('.details').isVisible())await player.locator('.equations').click();
 const gravity=page.locator('.study-laws [data-law-id="P056"]');
 assert.equal(await gravity.getAttribute('data-form-id'),'source');
 const scalar=await gravity.locator('.formula').first().getAttribute('aria-label');
 await page.click('.post-back');
 await page.waitForSelector('.post-layer',{state:'hidden'});
 await page.click('#contextToggle');await page.click('#contextToggle');await page.click('#gradeToggle');
 await page.click('[data-context-choice="grade:9"]');await page.click('#contextToggle');
 if(!await page.isVisible('#search'))await page.click('#searchToggle');
 await page.fill('#search','ballistics-vacuum_only-sphere');await page.click('#applySearch');await stage.click();
 await highlight('forces');
 if(!await player.locator('.details').isVisible())await player.locator('.equations').click();
 assert.equal(await gravity.getAttribute('data-form-id'),'vector');
 const vector=await gravity.locator('.formula').first().getAttribute('aria-label');
 assert.notEqual(vector,scalar);
 await gravity.locator('.law-open').click();
 const gravityPost=page.locator('.post-layer [data-key="formulas:P056"]');
 await gravityPost.waitFor();
 assert.equal(await gravityPost.locator('.formula').first().getAttribute('aria-label'),vector);
 await page.goBack();await player.locator('canvas').waitFor();
 await page.click('.post-back');await page.waitForSelector('.post-layer',{state:'hidden'});
 await page.click('#menu');
 await page.click('[data-filter-option="units:CGS"]');
 await cards.first().waitFor({state:'detached'});
 assert.equal(await cards.count(),0);
 assert.deepEqual(errors,[]);
 const peak=await page.evaluate(()=>stats.max);
 assert.equal(peak,1);

 if(!mobile){
  // Deliberately broken imports. Keep normal-run console assertions above separate.
  await page.route('**/Projection/index.html*',r=>{
   const html=require('node:fs').readFileSync(path.join(root,'Projection/index.html'),'utf8');
   const original='async function load(id){return requireModule(id);}';
   assert(html.includes(original));
   return r.fulfill({contentType:'text/html',body:html.replace(original,
    "async function load(id){if(id==='preview.mjs'||id==='player.mjs')throw Error('offline');return requireModule(id);}")});
  });
  await page.reload();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('12/12 JSON'));
  assert.equal(await page.getAttribute('[data-filter-option="units:CGS"]','aria-pressed'),'true');
  assert.equal(await cards.count(),0);
  await page.click('#menu');
  await page.click('[data-filter-option="units:SI"]');
  await cards.first().waitFor();
  await page.click('#menu');
  await page.click('#searchToggle');await page.fill('#search','ballistics-vacuum_only-sphere');await page.click('#applySearch');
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
// Reproduce opening only the downloaded HTML, without neighboring modules or posters.
async function downloaded(browser){
 const fs=require('node:fs'),os=require('node:os'),{pathToFileURL}=require('node:url');
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'projection-download-'));
 const file=path.join(tmp,'index.html');
 fs.copyFileSync(path.join(root,'Projection/index.html'),file);
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[],sceneRequests=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>{if(r.url().includes('/scenes/'))sceneRequests.push(r.url())});
 try{
  await page.route('https://api.github.com/repos/Cube3-C3/Packages/commits/main',r=>r.fulfill({json:{sha:'a'.repeat(40)}}));
  await page.route(source+'**',r=>r.fulfill({path:path.join(root,r.request().url().slice(source.length)),
   contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'}}));
  if(process.env.PROJECTION_HTTP_ONLY){
   await page.route('https://standalone.test/',r=>r.fulfill({path:file}));
   await page.goto('https://standalone.test/');
  }else await page.goto(pathToFileURL(file).href);
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('12/12 JSON'));
  assert.equal(await page.locator('#feed > :nth-child(3)').getAttribute('id'),'etudeShelf');
  const ball=page.locator('#etudeShelf [data-key="etudes:ballistics-vacuum_only-sphere"]');
  await ball.locator('.study-stage').scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('#etudeShelf .study-stage img')).some(n=>n.complete&&n.naturalWidth>0));
  assert.equal(await ball.locator('img').evaluate(n=>n.src.startsWith('data:image/webp;base64,')),true);
  await ball.locator('.study-stage').click();
  const player=page.locator('.post-layer projection-scene-player');
  await player.locator('canvas').waitFor();
  await player.locator('[data-mode="energy"]').click();
  await player.getByLabel('Графики').click();
  await player.locator('[data-graph="E"]').click();
  await player.getByLabel('Свернуть').click();
  await player.locator('.equations').click();
  assert.equal(await page.locator('.study-laws [data-law-id="P064"]').getAttribute('data-form-id'),'source');
  await player.getByLabel('Свернуть').click();
  await checkVertical(page,player,true);
  assert.deepEqual(sceneRequests,[]);assert.deepEqual(errors,[]);
  console.log('downloaded file passed; zero scene module or poster requests');
 }finally{await page.close();fs.rmSync(tmp,{recursive:true,force:true});}
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PROJECTION_CHROMIUM||(process.env.CI?undefined:'/usr/bin/chromium')});
 try{for(const width of [390,1024])await run(browser,width);await downloaded(browser)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
