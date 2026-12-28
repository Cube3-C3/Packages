'use strict';
// Serve the unmodified handbook and merge only declarative additions into JSON.
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const additions=require('./additions.json');
const root=path.resolve(__dirname,'../..');
const base='https://cube3-c3.github.io/Packages/';
function append(data,extra){
 if(Array.isArray(extra))return [...(data||[]),...extra];
 if(extra&&typeof extra==='object'){
  const result={...data};
  for(const [key,value] of Object.entries(extra))result[key]=append(data?.[key],value);
  return result;
 }
 return extra;
}
async function run(browser){
 const page=await browser.newPage({viewport:{width:1024,height:850}});
 page.setDefaultTimeout(5000);
 const errors=[],requests=[];
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 let mode='base';
 await page.route('**/*',r=>{
  const url=r.request().url();
  assert(url.startsWith(base),url);
  const file=url.slice(base.length).split('?')[0];
  if(file.endsWith('.html')||file.endsWith('.mjs'))return r.fulfill({path:path.join(root,file)});
  requests.push(file);
  if(mode==='missing'&&['Fis_data/usage.json','Fis_data/usages.json'].includes(file))return r.fulfill({status:404});
  const data=require(path.join(root,file));
  const json=mode!=='base'&&additions[file]?append(data,additions[file]):data;
  if(mode==='broken'&&file==='math_data/knowledge.contexts.json')json.links.push(['resources:runBook','formulas:missing']);
  if(mode==='badGraph'&&file==='Fis_data/physi_formulas.catalog.json'){
   json.formulas[json.formulas.length-1]={...json.formulas.at(-1),scene_bindings:[{sceneId:'translational',phenomenon:'straight',graphIds:['missing'],forms:['source']}]};
  }
  return r.fulfill({json});
 });
 await page.goto(base+'Projection/index.html');
 const status=page.locator('#status');
 await page.waitForFunction(()=>!document.querySelector('#refresh').disabled);
 assert.match(await status.textContent(),/12\/12 JSON · Pages/);
 const refresh=async value=>{
  requests.length=0;mode=value;
  await page.evaluate(()=>document.querySelector('#refresh').click());
  await page.waitForFunction(()=>!document.querySelector('#refresh').disabled);
  assert.equal(new Set(requests).size,value==='missing'?13:12);
 };
 const search=async q=>{
  if(!await page.isVisible('#search'))await page.click('#searchToggle');
  await page.fill('#search',q);await page.click('#applySearch');
 };
 const tile=key=>page.locator(':is(#feed,#quantityShelf) [data-key="'+key+'"]');
 const dialog=page.locator('.post-layer');
 const opened=key=>dialog.locator('[data-key="'+key+'"]').first().waitFor();
 const back=async()=>{await dialog.locator('.post-back').click()};
 await search('runLength');
 assert.equal(await tile('quantities:runLength').count(),0);
 await refresh('added');
 assert.match(await status.textContent(),/12\/12 JSON/);
 await tile('quantities:runLength').click();
 await opened('quantities:runLength');
 assert.match(await dialog.innerText(),/Длина разбега/i);
 await dialog.locator('[data-law="formulas:runLaw"]').first().click();
 await opened('formulas:runLaw');
 await dialog.locator('math [data-quantity="runLength"]').first().waitFor();
 assert.equal(await dialog.locator('details').count(),0);
 await dialog.locator('.post-bar .category').waitFor();
 await dialog.locator('.post-bar .heart').click();
 await dialog.locator('.etude-track [data-key="etudes:runStudy"] .study-stage').click();
 await dialog.locator('projection-scene-player canvas').waitFor();
 assert.equal(await dialog.locator('projection-scene-player').evaluate(n=>n.control.getState().graphId),'s');
 assert.equal(await dialog.locator('[data-law-id="runLaw"]').getAttribute('data-active'),'true');
 await back();
 await opened('formulas:runLaw');
 assert.equal(await dialog.locator('.post-bar .heart').getAttribute('aria-pressed'),'true');
 await dialog.locator('.post-bar .heart').click();
 await back();await back();
 for(const key of ['blocks:silverSymbol','quantities:silverRatio','transformations:doubleSum','inference:squareEquality','geometry:equalRadii']){
  await search(key.split(':')[1]);
  await tile(key).locator('.knowledge-title').click();
  await opened(key);
  await dialog.locator('[data-related]').first().waitFor();
  if(key.startsWith('quantities:'))await dialog.locator('.constant-line').waitFor();
  if(/^(inference|transformations):/.test(key))await dialog.locator('.rule-projection math').first().waitFor();
  await back();
 }
 for(const id of ['runDef','runProp','runTest']){
  await search(id);
  await tile('statements:'+id).locator('.knowledge-title').click();
  assert((await dialog.innerText()).includes(additions['math_data/knowledge.contexts.json'].statements.find(x=>x.id===id).description[1]));
  await dialog.locator('[data-related]').first().waitFor();await back();
 }
 await search('Кинематика OpenStax');
 await tile('resources:runBook').locator('.knowledge-title').click();
 assert.equal(await dialog.locator('a').first().getAttribute('href'),additions['math_data/knowledge.contexts.json'].resources[0].url);
 await dialog.locator('[data-related="statements:runDef"]').click();
 await opened('statements:runDef');
 await dialog.locator('[data-related="resources:runBook"]').waitFor();
 await back();await back();
 await search('runPost');
 await tile('knowledge-post:runPost').locator('.knowledge-title').click();
 assert.equal(await dialog.locator('.knowledge-context-rule').count(),2);
 await dialog.locator('.knowledge-rule-open[data-member="formulas:runLaw"]').click();
 await opened('formulas:runLaw');await back();await back();
 await search('runSeries');
 await tile('etudes:runSeries').locator('.series-cover').click();
 const stage=dialog.locator('.series-stage');
 const position=n=>dialog.locator('.series-position[aria-label="Модель '+n+' / 3"]').waitFor();
 await stage.focus();
 await page.keyboard.press('ArrowRight');
 await position(2);
 const box=await stage.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
 await page.mouse.move(x,y);await page.mouse.down();
 await page.mouse.move(x-100,y,{steps:5});await page.mouse.up();
 await position(3);
 await page.mouse.wheel(-100,0);
 await position(2);
 await page.keyboard.press('ArrowLeft');
 await position(1);
 await dialog.locator('.series-next').hover();
 await dialog.locator('.series-next').click();
 await position(2);
 await dialog.locator('.component-reference').click();
 await opened('statements:runTest');await back();await back();
 await search('Опыт на старте');
 await tile('etudes:runStudy').locator('.study-stage').click();
 const player=dialog.locator('projection-scene-player');
 await player.locator('canvas').waitFor();
 const state=await player.evaluate(n=>n.control.getState());
 assert.equal(state.phenomenon,'straight');
 await player.locator('.equations').click();
 await dialog.locator('[data-law-id="runLaw"]').waitFor();
 await back();
 const click=async selector=>{
  await page.evaluate(sel=>new Promise(resolve=>{
   const observer=new MutationObserver(()=>{observer.disconnect();resolve()});
   observer.observe(document.querySelector('#feed'),{childList:true});
   document.querySelector(sel).click();
  }),selector);
 };
 await search('run');
 await click('[data-filter-option="type:resources"]');
 await tile('resources:runBook').waitFor();
 assert.equal(await tile('statements:runDef').count(),0);
 await click('[data-filter-option="type:statements"]');
 await tile('statements:runDef').waitFor();
 assert.equal(await tile('resources:runBook').count(),0);
 await click('[data-filter-option="type:statements"]');
 await click('[data-context-choice="grade:5"]');
 assert.equal(await page.locator('#feed [data-key*=":run"]').count(),0);
 await click('[data-context-choice="grade:9"]');
 await tile('etudes:runStudy').waitFor();
 await click('[data-filter-option="type:etudes"]');
 assert.equal(await tile('statements:runDef').count(),0);
 await tile('etudes:runSeries').waitFor();
 const shelfKeys=await page.locator('#etudeShelf article').evaluateAll(nodes=>nodes.map(n=>n.dataset.key));
 const seriesIndex=shelfKeys.indexOf('etudes:runSeries'),firstSeries=seriesIndex===0,neighborKey=shelfKeys[seriesIndex+(firstSeries?1:-1)];
 await tile('etudes:runSeries').locator('.series-cover').click();
 await stage.focus();
 await page.keyboard.press(firstSeries?'ArrowDown':'ArrowUp');
 await dialog.locator('.study-view:not(.study-neighbor)[data-key="'+neighborKey+'"]').waitFor();
 await back();
 await click('[data-filter-option="type:etudes"]');
 await search('');
 assert.equal(await page.locator('[data-filter-option="sort:relevance"]').getAttribute('aria-pressed'),'true');
 await click('[data-context-choice="subject:physics"]');
 await search('runDef');
 assert.equal(await tile('statements:runDef').count(),0);
 await click('[data-context-choice="subject:physics"]');
 for(const mode of ['missing','broken','badGraph']){
  await refresh(mode);
  assert.match(await status.textContent(),/404|missing|Invalid scene binding/);
  await tile('statements:runDef').waitFor();
 }
 await refresh('base');
 assert.equal(await tile('statements:runDef').count(),0);
 mode='added';
 await page.goto(base+'Projection/etudes.html?scene=runStudy');
 await page.locator('projection-scene-player canvas').waitFor();
 assert.equal(await page.inputValue('#scene'),'runStudy');
 assert.equal(await page.getByLabel('Форма').inputValue(),'cylinder');
 assert.deepEqual(errors,[]);
 console.log('PASS Pages, additions, links, class, type, relevance mode, refresh and rollback');
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PROJECTION_CHROMIUM});
 try{await run(browser)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
