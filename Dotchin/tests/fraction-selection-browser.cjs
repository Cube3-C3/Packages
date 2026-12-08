'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
  const page=await browser.newPage({viewport:{width:1100,height:800},reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const open=async text=>{await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);await page.waitForFunction(()=>window.Dotchin?.fields.length===1);for(const char of text)await page.keyboard.insertText(char);};
  const action=k=>page.locator('[data-selection-action="'+k+'"]');
  const select=async(a,b)=>page.evaluate(([a,b])=>Dotchin.fields[0].select(a,b),[a,b]);
  const state=()=>page.evaluate(()=>{const f=Dotchin.fields[0];return {text:f.editor.view().text,range:[f.anchor,f.head],plan:f.selectionPlan?.plan,selected:f.units.filter(u=>u.dom.classList.contains('selection-symbol')).map(u=>[u.start,u.end]),fractions:f.formula.querySelectorAll('mfrac').length}});
  await open('1/2/3');await select(1,5);assert.ok(await action('group').isEnabled());await action('group').hover();let s=await state();
  assert.equal(s.plan.start,2);assert.equal(s.plan.end,5);assert.deepEqual(s.range,[1,5]);assert.ok(s.selected.some(([a,b])=>a===3&&b===4));assert.ok(!s.selected.some(([a,b])=>a===1&&b===2));
  await action('group').click();s=await state();assert.equal(s.text,'1/(2/3)');assert.equal(s.fractions,2);
  await page.keyboard.press('Control+z');assert.equal((await state()).text,'1/2/3');
  await open('2x');await select(1,2);await action('group').hover();s=await state();assert.deepEqual(s.selected,[[1,2]]);await action('group').click();assert.equal((await state()).text,'2(x)');
  await open('2x');await select(0,1);await action('module').click();assert.equal((await state()).text,'|2|x');
  await open('2с');await select(1,2);assert.ok(await action('group').isDisabled());assert.ok(await action('module').isDisabled());
  assert.deepEqual(errors,[]);console.log('PASS: fraction and implicit-product selection preview, grouping, undo and quantity boundary');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
