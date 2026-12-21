'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const data=require('../../math_data/knowledge.contexts.json'),post=data.posts.find(p=>p.id==='line-angle-pairs');
const root=path.resolve(__dirname,'../..'),base='https://raw.githubusercontent.com/Cube3-C3/Packages/'+'a'.repeat(40)+'/';
async function run(browser,width){
 const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(7500);
 await page.route('https://api.github.com/repos/Cube3-C3/Packages/commits/dev',r=>r.fulfill({json:{sha:'a'.repeat(40)}}));
 await page.route(base+'**',r=>r.fulfill({path:path.join(root,r.request().url().slice(base.length)),headers:{'Access-Control-Allow-Origin':'*'}}));
 await page.goto(pathToFileURL(path.join(root,'Projection/index.html')).href);
 const cover=page.locator('#etudeShelf [data-key="etudes:'+post.id+'"] .series-cover');
 await cover.click();
 const stage=page.locator('.post-layer .series-stage'),figure=stage.locator('figure');
 const marks=loc=>loc.locator('[data-mark-for]').evaluateAll(nodes=>[...new Set(nodes.map(n=>n.dataset.markFor))].sort());
 const lineCoords=()=>figure.locator('[data-line]').evaluateAll(nodes=>nodes.map(n=>['x1','y1','x2','y2'].map(k=>n.getAttribute(k))));
 let lastFirstPage;
 for(const [i,g] of post.groups.entries()){
  if(i){await stage.press('ArrowRight');await page.waitForTimeout(330);}
  await page.locator('.series-model-title').filter({hasText:g.name[1]}).waitFor();
  assert.equal(await page.locator('.series-thumb').count(),g.rules.length);
  assert.equal(await page.locator('.series-position').getAttribute('aria-label'),'Модель '+(i+1)+' / 2');
  const fixed=await lineCoords();
  assert.equal(fixed.length,i+2);
  for(const ref of g.rules){
   const rule=data.geometry_rules.find(r=>r.id===ref.id),thumb=page.locator('[data-rule="'+ref.id+'"]');
   const seen=new Set(),first=await marks(thumb);
   for(let j=0;j<rule.pairs.length;j++){
    const expected=await marks(thumb);
    await thumb.click();
    assert.equal(await thumb.getAttribute('aria-pressed'),'true');
    assert.deepEqual(await marks(stage),expected);
    assert.deepEqual(await lineCoords(),fixed);
    const variant=rule.pairs.find(p=>p.slice().sort().join()===expected.join());
    assert(variant);
    const [a,b]=variant.map(p=>'∠'+p.split('-')[1]),formula=rule.relation==='equal'?a+' = '+b:a+' + '+b+' = 180°';
    assert.equal(await stage.locator('.series-given').innerText(),formula);
    assert.equal(await stage.locator('.series-context-description').innerText(),rule.name[1]);
    seen.add(expected.join());
   }
   assert.equal(seen.size,rule.pairs.length);
   assert.deepEqual(await marks(thumb),first,'cycle wraps to its first pair');
  }
  if(i===0)lastFirstPage=await marks(stage);
  if(process.env.ANGLE_SCREENSHOT)await page.screenshot({path:'/tmp/angle-pairs-'+width+'-'+i+'.png'});
 }
 await stage.press('ArrowLeft');await page.waitForTimeout(330);
 await page.locator('.series-model-title').filter({hasText:post.groups[0].name[1]}).waitFor();
 assert.deepEqual(await marks(stage),lastFirstPage);
 await page.click('.post-back');
 await cover.waitFor();
 assert.deepEqual(errors,[]);
 console.log(width,'passed all 14 pair transitions and page retention');
 await page.close();
}
(async()=>{const browser=await chromium.launch({executablePath:process.env.PROJECTION_CHROMIUM});try{for(const width of [390,1024])await run(browser,width)}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
