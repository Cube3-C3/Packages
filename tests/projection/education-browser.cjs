'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.PROJECTION_SCENES_URL||'http://127.0.0.1:8765/Projection/';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PROJECTION_CHROMIUM||'/usr/bin/chromium'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'index.html?local');
  await page.waitForSelector('#feed .knowledge');
  assert.match(await page.textContent('#gradeToggle'),/1 курс/);
  assert.deepEqual(await page.locator('#gradeOptions button').allTextContents(),['5','6','7','8','9','10','11','1 курс']);
  const order=()=>page.locator('#feed > [data-key]').evaluateAll(nodes=>nodes.map(n=>n.dataset.key));
  const before=await order();
  await page.click('#menu');
  await page.click('#refresh');
  await page.waitForFunction(()=>!document.querySelector('#refresh').disabled);
  assert.notDeepEqual(await order(),before);
  await page.click('#menu');
  const role=page.locator('#quantityShelf [data-key="quantities:Q004"]');
  assert.equal(await role.count(),1);
  const search=async id=>{
   if(!await page.isVisible('#search'))await page.click('#searchToggle');
   await page.fill('#search',id);
   await page.click('#searchResults [data-key="formulas:'+id+'"]');
   const formula=page.locator('.post-layer [data-key="formulas:'+id+'"] > .formula-zone .formula').first();
   await formula.waitFor();
   return formula.getAttribute('aria-label');
  };
  const back=async()=>{
   await page.click('.post-back');
   await page.waitForSelector('.post-layer',{state:'hidden'});
   await page.click('#searchToggle');
  };
  const view=async name=>{
   await page.click('#menu');
   const old=await page.locator('#feed > .knowledge').first().elementHandle();
   await page.click('[data-filter-option="view:'+name+'"]');
   await page.waitForFunction(node=>!node.isConnected,old);
   await page.click('#menu');
  };
  assert.ok(await search('P041'),'newly classified conductance is searchable');
  await back();
  assert.match(await search('P117'),/d/,'first-year differential form remains accessible');
  await back();
  assert.match(await search('P026'),/vec.*·.*vec/);
  await back();
  await view('scalar');
  assert.equal(await role.count(),0);
  assert.match(await search('P026'),/cos/);
  await back();
  assert.match(await search('P024'),/sin/);
  await page.locator('.post-layer .component-hit[data-quantity="Q005"]').first().click();
  await page.locator('.post-layer [data-key="quantities:Q005"] .quantity-selector').waitFor();
  await page.goBack();
  await page.locator('.post-layer [data-key="formulas:P024"]').waitFor();
  await back();
  await view('general');
  assert.equal(await role.count(),1);
  assert.match(await search('P024'),/vec.*×.*vec/);
  await back();
  const key='projection-context-v1';
  const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const reload=async()=>{
   await page.reload();
   await page.waitForFunction(()=>!document.querySelector('#refresh').disabled);
  };
  await page.evaluate(()=>{
   for(const selector of ['[data-subject="arithmetic"]','[data-context-choice="grade:9"]',
    '[data-topic-key^="physics:"]','[data-filter-option="type:laws"]','[data-filter-option="view:scalar"]',
    '[data-filter-option="units:CGS"]','[data-filter-option="sort:new"]'])document.querySelector(selector).click();
  });
  const selected=await read();
  assert.equal(selected.topics.length,1);
  assert(!selected.subjects.includes('arithmetic'));
  await page.evaluate(k=>{
   const value=JSON.parse(localStorage.getItem(k));
   value.topics.push('physics:removed');value.subjects.push('removed');
   localStorage.setItem(k,JSON.stringify({...value,search:'P024'}));
  },key);
  await reload();
  assert.deepEqual(await read(),selected);
  assert.equal(await page.inputValue('#search'),'');
  assert.match(await page.textContent('#gradeToggle'),/9 класс/);
  for(const id of ['type:laws','view:scalar','units:CGS','sort:new']){
   assert.equal(await page.getAttribute('[data-filter-option="'+id+'"]','aria-pressed'),'true');
  }
  assert.equal(await page.getAttribute('[data-topic-key="'+selected.topics[0]+'"]','aria-pressed'),'true');
  await page.click('#menu');
  await page.click('#reset');
  await reload();
  assert.equal(await read(),null);
  assert.match(await page.textContent('#gradeToggle'),/1 курс/);
  assert.deepEqual(errors,[]);
  console.log('PASS first year, refresh, scalar and vector forms, quantities, component history');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
