const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const data=require('../../math_data/knowledge.contexts.json');
const post=data.posts.find(p=>p.id==='triangle-congruence');
const root=path.resolve(__dirname,'../..');
const base='https://raw.githubusercontent.com/Cube3-C3/Packages/'+'a'.repeat(40)+'/';
async function run(browser,width){
 const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390});
 page.setDefaultTimeout(6000);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://api.github.com/repos/Cube3-C3/Packages/commits/main',r=>r.fulfill({json:{sha:'a'.repeat(40)}}));
 await page.route(base+'**',r=>r.fulfill({path:path.join(root,r.request().url().slice(base.length)),headers:{'Access-Control-Allow-Origin':'*'}}));
 if(process.env.PROJECTION_HTTP_ONLY){
   await page.route('https://standalone.test/',r=>r.fulfill({path:path.join(root,'Projection/index.html')}));
   await page.goto('https://standalone.test/');
  }else await page.goto(pathToFileURL(path.join(root,'Projection/index.html')).href);
 const cover=page.locator('[data-key="etudes:triangle-congruence"] .series-cover');
 await cover.click();
 await page.locator('.post-layer').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
 const header=await page.locator('.series > header').boundingBox(),back=page.locator('.post-layer .post-back'),heart=page.locator('.post-layer .heart');
 const b=await back.boundingBox(),h=await heart.boundingBox();
 assert.equal(header.height,64);assert.equal(header.y,width===390?0:15);
 assert.equal(b.width,46);assert.equal(b.height,46);assert.equal(h.width,46);assert.equal(h.height,46);assert.equal(b.y,h.y);
 assert.ok(Math.abs((b.x-header.x)-(header.x+header.width-h.x-h.width))<1);
 assert.equal(await back.evaluate(n=>getComputedStyle(n).borderRadius),'50%');
 if(width!==390){
  await back.hover();
  assert.equal(await back.evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(32, 68, 70)');
  await page.mouse.move(header.x+header.width/2,header.y+header.height/2);
 }
 const stage=page.locator('.series-stage');
 const box=await stage.boundingBox();
 async function swipe(dx,dy){
  const x=box.x+box.width/2,y=box.y+box.height/2;
  await page.mouse.move(x,y);await page.mouse.down();
  await page.mouse.move(x+dx,y+dy,{steps:6});assert.equal(await page.locator('.study-neighbor').count(),1);
  await page.mouse.up();await page.waitForTimeout(330);
 }
 await page.waitForTimeout(300);
 const left=page.locator('.series-prev'),right=page.locator('.series-next'),steps=page.locator('.series-steps'),model=page.locator('.series-model-title');
 const opacity=el=>el.evaluate(n=>Number(getComputedStyle(n).opacity));
 assert.equal(await steps.locator('button').count(),2);
 if(width===390){
  assert.equal(await left.isVisible(),false);assert.equal(await right.isVisible(),false);
  assert.equal(await steps.isVisible(),false,'same narrow-screen behavior as portrait player');
 }else{
  assert.ok(await steps.isVisible());
  const frame=await page.locator('.study-view.series').boundingBox(),rail=await steps.boundingBox();
  assert.ok(rail.x>frame.x+frame.width,'vertical controls are beyond the right edge');
  await page.mouse.move(frame.x+frame.width/2,50);
  assert.equal(await opacity(left),0);assert.equal(await opacity(right),0);
  await page.locator('.series-edge-right').hover();
  assert.equal(await opacity(right),1);assert.equal(await opacity(left),0);
  await page.mouse.move(frame.x+frame.width/2,50);
  assert.equal(await opacity(right),0);assert.ok(await steps.isVisible());
 }
 const dotBox=await page.locator('.series-position').boundingBox(),nameBox=await model.boundingBox();
 assert.ok(dotBox.y+dotBox.height<=nameBox.y,'title is below position dots');

 for(const [i,group] of post.groups.entries()){
  if(i)await swipe(-110,0);
  assert.equal(await page.locator('.series-model-title').innerText(),group.name[1]);
  assert.equal(await page.locator('.series-position').getAttribute('aria-label'),'Модель '+(i+1)+' / '+post.groups.length);
  assert.equal(await page.locator('.series-dot.active').count(),1);
  assert.equal(await page.locator('.series-thumb').count(),group.rules.length);
  const modelBounds=await stage.locator('figure').boundingBox();
  for(const ref of group.rules){
   const rule=data.geometry_rules.find(r=>r.id===ref.id);
   const thumb=page.locator('[data-rule="'+ref.id+'"]');
   const marks=loc=>loc.locator('[data-mark-for]').evaluateAll(nodes=>[...new Set(nodes.map(n=>n.dataset.markFor))].sort());
   const expected=await marks(thumb);
   await thumb.click();
   assert.deepEqual(await marks(stage),expected);
   const other=await marks(thumb);
   if(['TC001','TC002','TC005','TC006','TC007','TC008','TC009'].includes(ref.id)){
    assert.notDeepEqual(other,expected);
    await thumb.click();assert.deepEqual(await marks(stage),other);
   }
   assert.deepEqual(await stage.locator('figure').boundingBox(),modelBounds,'context text must not move the model');
   assert.equal(await stage.locator('.series-context-description').innerText(),rule.name[1]);
   const formula=await stage.locator('.series-given').boundingBox(),caption=await stage.locator('.series-context-description').boundingBox();
   assert.ok(formula.y+formula.height<=caption.y,'context description is below expression');
   assert.equal(await stage.locator('figure').getAttribute('data-case'),ref.id);
   assert.equal((await marks(stage)).length,rule.givens.length*2);
  }
  if(i===1&&process.env.SERIES_SCREENSHOT)await page.screenshot({path:'/tmp/series'+width+'.png'});
 }
 await swipe(110,0);
 assert.equal(await stage.locator('figure').getAttribute('data-case'),post.groups[1].rules.at(-1).id);
 const keys=await page.locator('#etudeShelf article').evaluateAll(nodes=>nodes.map(n=>n.dataset.key));
 const i=keys.indexOf('etudes:'+post.id),first=i===0,adjacent=keys[i+(first?1:-1)];
 await swipe(0,first?-100:100);
 const neighbor=page.locator('.post-layer [data-key="'+adjacent+'"]');await neighbor.waitFor();
 const player=neighbor.locator('projection-scene-player');
 const control=await neighbor.locator('.series-stage').count()?neighbor.locator('.series-stage'):player.locator('canvas');
 await control.press(first?'ArrowUp':'ArrowDown');await page.waitForTimeout(320);
 await page.locator('.post-layer [data-key="etudes:'+post.id+'"] .series-stage').waitFor();
 assert.equal(await player.count(),0);
 await page.click('.post-back');
 await cover.waitFor();
 assert.deepEqual(errors,[]);
 console.log(width,'passed',post.groups.length,'groups');
 await page.close();
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PROJECTION_CHROMIUM});
 try{for(const width of [390,1024])await run(browser,width)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
