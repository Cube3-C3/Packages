'use strict';
// A registered block list and a data-only static series on the same built HTML.
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..');
const base='https://cube3-c3.github.io/Packages/';
const registry=require('../../math_data/block_registry.json');
const expected=Object.keys(registry.dotchin_profile.blocks).map(id=>'blocks:'+id).sort();
async function run(browser,width){
 const page=await browser.newPage({viewport:{width,height:850}});
 page.setDefaultTimeout(7500);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let addSeries=false;
 await page.route('**/*',r=>{
  const url=r.request().url();assert.ok(url.startsWith(base),url);
  const file=url.slice(base.length).split('?')[0];
  if(file.endsWith('.html')||file.endsWith('.mjs'))return r.fulfill({path:path.join(root,file)});
  let data=require(path.join(root,file));
  if(addSeries&&file==='math_data/knowledge.contexts.json'){
   data=structuredClone(data);
   data.posts.push({id:'audit-block-series',name:['Block study','Этюд блоков'],description:['Probe','Проверка'],static_series:true,keep_members:true,groups:[{id:'structure',name:['Structure','Структура'],rules:[{source:'blocks',id:'number'},{source:'blocks',id:'function'}]}]});
  }
  return r.fulfill({json:data});
 });
 const ready=async()=>{
  await page.waitForFunction(()=>!document.querySelector('#refresh').disabled);
  assert.match(await page.locator('#status').textContent(),/12\/12 JSON/);
 };
 await page.goto(base+'Projection/index.html');await ready();
 const search=async q=>{
  if(!await page.isVisible('#search'))await page.click('#searchToggle');
  await page.fill('#search',q);await page.click('#applySearch');
 };
 const tile=key=>page.locator('#feed [data-key="'+key+'"]');
 const dialog=page.locator('.post-layer');
 const opened=key=>dialog.locator('[data-key="'+key+'"]').first().waitFor();
 const back=()=>dialog.locator('.post-back').click();
 await search('structure-blocks');
 await tile('knowledge-post:structure-blocks').locator('.knowledge-title').click();
 await opened('knowledge-post:structure-blocks');
 const members=dialog.locator('.knowledge-rule-open[data-member]');
 assert.deepEqual((await members.evaluateAll(nodes=>nodes.map(n=>n.dataset.member))).sort(),expected);
 assert.equal(await dialog.locator('.knowledge-context-section').count(),6);
 assert.equal(await dialog.locator('.rule-projection').count(),0);
 for(const id of ['number','expression','function','domain','compound_unit']){
  const name=registry.dotchin_profile.blocks[id].name;
  const item=dialog.locator('[data-member="blocks:'+id+'"]');
  assert.match(await item.innerText(),new RegExp(name,'u'));
  await item.click();await opened('blocks:'+id);
  await back();await opened('knowledge-post:structure-blocks');
 }
 await back();
 assert.equal(await tile('blocks:number').count(),0);
 assert.equal(await tile('knowledge-post:structure-blocks').count(),1);
 addSeries=true;
 await page.evaluate(()=>document.querySelector('#refresh').click());await ready();
 await search('audit-block-series');
 await tile('etudes:audit-block-series').locator('.series-cover').click();
 await opened('etudes:audit-block-series');
 await dialog.locator('.series-position[aria-label="Модель 1 / 2"]').waitFor();
 const stage=dialog.locator('.series-stage');await stage.focus();await page.keyboard.press('ArrowRight');
 await dialog.locator('.series-position[aria-label="Модель 2 / 2"]').waitFor();
 await dialog.locator('.component-reference').click();await opened('blocks:function');
 await back();await opened('etudes:audit-block-series');
 assert.deepEqual(errors,[]);
 await page.close();
 console.log('PASS block list, member navigation, data-only static series at '+width+'px');
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PROJECTION_CHROMIUM});
 try{for(const width of [390,1024])await run(browser,width)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
