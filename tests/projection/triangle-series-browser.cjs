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
 await page.route('https://api.github.com/repos/Cube3-C3/Packages/commits/dev',r=>r.fulfill({json:{sha:'a'.repeat(40)}}));
 await page.route(base+'**',r=>r.fulfill({path:path.join(root,r.request().url().slice(base.length)),headers:{'Access-Control-Allow-Origin':'*'}}));
 if(process.env.PROJECTION_HTTP_ONLY){
   await page.route('https://standalone.test/',r=>r.fulfill({path:path.join(root,'Projection/index.html')}));
   await page.goto('https://standalone.test/');
  }else await page.goto(pathToFileURL(path.join(root,'Projection/index.html')).href);
 const cover=page.locator('.series-cover');
 await cover.click();
 const stage=page.locator('.series-stage');
 const box=await stage.boundingBox();
 async function swipe(dx,dy){
  const x=box.x+box.width/2,y=box.y+box.height/2;
  await page.mouse.move(x,y);await page.mouse.down();
  await page.mouse.move(x+dx,y+dy,{steps:6});assert.equal(await page.locator('.study-neighbor').count(),1);
  await page.mouse.up();await page.waitForTimeout(330);
 }
 await page.waitForTimeout(300);
 for(const [i,group] of post.groups.entries()){
  if(i)await swipe(-110,0);
  assert.equal(await page.locator('.series-bar h2').innerText(),group.name[1]);
  assert.equal(await page.locator('.series-thumb').count(),group.rules.length);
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
   assert.equal(await stage.locator('h3').innerText(),rule.name[1]);
   assert.equal(await stage.locator('figure').getAttribute('data-case'),ref.id);
   assert.equal((await marks(stage)).length,rule.givens.length*2);
  }
  if(i===1&&process.env.SERIES_SCREENSHOT)await page.screenshot({path:'/tmp/series'+width+'.png'});
 }
 await swipe(110,0);
 assert.equal(await stage.locator('figure').getAttribute('data-case'),post.groups[1].rules.at(-1).id);
 const first=await page.locator('#etudeShelf article').first().getAttribute('data-key')==='etudes:'+post.id;
 await swipe(0,first?-100:100);
 const player=page.locator('projection-scene-player');
 await player.locator('canvas').waitFor();
 await player.locator('canvas').press(first?'ArrowUp':'ArrowDown');await page.waitForTimeout(320);
 await stage.waitFor();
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
