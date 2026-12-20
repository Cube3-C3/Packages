'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.PROJECTION_SCENES_URL||'http://127.0.0.1:8765/Projection/';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PROJECTION_CHROMIUM||'/usr/bin/chromium'});
 try{
  for(const width of [390,1024]){
   const page=await browser.newPage({viewport:{width,height:844},reducedMotion:width===390?'reduce':'no-preference'});
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   page.setDefaultTimeout(10000);
   await page.goto(base+'index.html?local');
   await page.waitForSelector('#feed .knowledge');
   await page.evaluate(()=>window.scrollTo(0,600));
   await page.click('#searchToggle');
   assert.ok(await page.locator('#topicBar #search').isVisible());
   const start=await page.evaluate(()=>{
    const feed=document.querySelector('#feed');
    window.firstCard=feed.querySelector('.knowledge');
    window.rebuilds=0;
    window.transitions=0;
    const animate=feed.animate.bind(feed);
    feed.animate=(frames,options)=>{
     if(frames[0]?.filter?.startsWith('blur(')&&frames[0].opacity<1)window.transitions++;
     return animate(frames,options);
    };
    new MutationObserver(records=>{
     for(const record of records)if(record.removedNodes.length)window.rebuilds++;
    }).observe(feed,{childList:true});
    return scrollY;
   });
   assert.ok(start>0);
   const search=page.locator('#search');
   const result=page.locator('#searchResults button').first();
   await search.fill('no_such_formula');
   await page.locator('#searchPopup').waitFor();
   assert.equal(await result.count(),0);
   await search.fill('P022');
   assert.equal(await result.getAttribute('data-key'),'formulas:P022');
   assert.equal(await page.locator('#searchResults math,#searchResults article').count(),0);
   await search.press('Enter');
   await page.locator('.post-layer [data-key="formulas:P022"]').first().waitFor();
   await page.click('.post-back');
   await page.waitForSelector('.post-layer',{state:'hidden'});
   assert.equal(await page.evaluate(()=>document.activeElement.dataset.key),'formulas:P022');
   await search.fill('Q008');
   await result.click();
   await page.locator('.post-layer [data-key="quantities:Q008"]').first().waitFor();
   await page.goBack();
   await page.waitForSelector('.post-layer',{state:'hidden'});
   await search.fill('Ньютон');
   await page.locator('#searchResults [data-key="person:newton"]').waitFor();
   await search.fill('ballistics');
   await page.locator('#searchResults [data-key="etudes:ballistics-vacuum_only-sphere"]').click();
   await page.locator('.post-layer projection-scene-player').waitFor();
   await page.click('.post-back');
   await page.waitForSelector('.post-layer',{state:'hidden'});
   assert.deepEqual(await page.evaluate(()=>[rebuilds,firstCard.isConnected,scrollY]),[0,true,start]);
   await page.click('#searchToggle');
   await page.evaluate(()=>{
    for(let i=0;i<5;i++)document.querySelector('#topics button:nth-of-type(2)').click();
   });
   await page.waitForFunction(()=>rebuilds>0&&scrollY===0);
   assert.equal(await page.evaluate(()=>rebuilds),1);
   await page.evaluate(()=>window.scrollTo(0,500));
   await page.click('#contextToggle');
   await page.locator('[data-subject="physics"]').first().click();
   await page.waitForFunction(()=>rebuilds===2&&scrollY===0);
   assert.equal(await page.evaluate(()=>transitions),width===390?0:2);
   assert.deepEqual(errors,[]);
   console.log('PASS',width,'search, focus, history, batched context and scroll');
   await page.close();
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
