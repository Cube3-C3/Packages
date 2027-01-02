'use strict';

const {chromium}=require('playwright');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const assert=require('node:assert/strict');

async function check(browser,name,file){
  const page=await browser.newPage({offline:true});
  const requests=[],errors=[];
  page.on('request',req=>requests.push(req.url()));
  page.on('pageerror',err=>errors.push(err.message));
  // Supply only the top-level document. Any network dependency fails offline.
  const url='http://127.0.0.1/'+name+'.html';
  await page.route(url,route=>route.fulfill({contentType:'text/html',body:readFileSync(file)}));
  await page.goto(url);
  await page.waitForSelector('#workspace .field');
  if(name==='Matchin'){
    await page.waitForFunction(()=>Matchin.physics.store.status==='ready'&&Matchin.tasks.catalog);
    assert.equal(await page.locator('.task-tile').count(),12);
    if(await page.locator('dialog[open]').count())await page.keyboard.press('Escape');
  }
  await page.evaluate(name=>{window[name].fields[0].focus();},name);
  const current=()=>page.evaluate(name=>window[name].fields[0].editor.view().text,name);
  await page.keyboard.insertText('2+3');
  assert.equal(await current(),'2+3');
  await page.keyboard.press('Backspace');
  assert.equal(await current(),'2+');
  await page.keyboard.press('Control+z');
  assert.equal(await current(),'2+3');
  assert.deepEqual(requests,[url]);
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS',name,'offline document, input, delete and undo');
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.DOTCHIN_CHROMIUM});
  try{
    await check(browser,'Matchin',process.argv[2]||join(__dirname,'../../Matchin/build/Matchin.html'));
    await check(browser,'Dotchin',join(__dirname,'../build/Dotchin.html'));
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
