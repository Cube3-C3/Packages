'use strict';
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.PROJECTION_CHROMIUM});
  try {
    const page=await browser.newPage({offline:true});
    const requests=[];
    page.on('request',req=>{if(/^https?:/.test(req.url()))requests.push(req.url())});
    for(const name of ['Matchin','Dotchin']){
      const file=path.resolve(__dirname,'..',name,'build',name+'.html');
      await page.goto(pathToFileURL(file).href);
      await page.waitForSelector('#workspace .field');
      if(name==='Matchin'){
        await page.waitForFunction(()=>Matchin.physics.store.status==='ready'&&Matchin.tasks.catalog);
        assert.equal(await page.locator('.task-tile').count(),12);
      }
      assert.deepEqual(requests,[]);
      console.log('PASS offline',name);
    }
  } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
