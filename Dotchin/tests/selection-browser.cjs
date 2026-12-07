'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
  const page=await browser.newPage({viewport:{width:1000,height:720},reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const open=async()=>{await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);await page.waitForFunction(()=>window.Dotchin?.fields.length===1);await page.keyboard.insertText('a+2x-3+b');};
  const action=k=>page.locator('[data-selection-action="'+k+'"]');
  const select=async(a,b)=>page.evaluate(([a,b])=>Dotchin.fields[0].select(a,b),[a,b]);
  const state=()=>page.evaluate(()=>{
   const f=Dotchin.fields[0],v=f.editor.view(),marks=[...f.formula.querySelectorAll('.selection-symbol')],top=f.root.querySelector('.selection-actions-top'),bottom=f.root.querySelector('.selection-actions-bottom');
   const r=e=>e.getBoundingClientRect(),center=e=>r(e).left+r(e).width/2;
   return {text:v.text,anchor:f.anchor,head:f.head,marks:marks.length,preview:f.selectionPreview,plan:f.selectionPlan?.plan,
    colors:marks.map(e=>getComputedStyle(e).color),backgrounds:f.selection.children.length,
    otherColors:[...f.formula.querySelectorAll('mi,mn,mo')].filter(e=>!e.classList.contains('selection-symbol')).map(e=>getComputedStyle(e).color),
    topHidden:top.hidden,bottomHidden:bottom.hidden,x1:center(top),x2:center(bottom),
    top:r(top).bottom,bottom:r(bottom).top,markTop:Math.min(...marks.map(e=>r(e).top)),markBottom:Math.max(...marks.map(e=>r(e).bottom)),
    markCenter:(Math.min(...marks.map(e=>r(e).left))+Math.max(...marks.map(e=>r(e).right)))/2};
  });
  await open();await select(1,7);let s=await state();
  assert.ok(!s.topHidden&&!s.bottomHidden);assert.ok(Math.abs(s.x1-s.x2)<1);assert.ok(Math.abs(s.x1-s.markCenter)<1);
  assert.ok(s.top<s.markTop&&s.bottom>s.markBottom);assert.equal(s.plan.start,2);assert.equal(s.plan.end,6);
  assert.equal(s.backgrounds,0);assert.ok(s.colors.every(c=>c==='rgb(195, 230, 163)'));assert.ok(s.otherColors.every(c=>c==='rgb(147, 162, 142)'));const original=s.marks;await action('group').hover();s=await state();assert.ok(s.colors.every(c=>c==='rgb(182, 210, 164)'));assert.equal(s.preview,'group');assert.ok(s.marks<original);assert.equal(s.anchor,1);assert.equal(s.head,7);
  await page.mouse.move(900,650);assert.equal((await state()).marks,original);
  await action('group').click();s=await state();assert.equal(s.text,'a+(2x-3)+b');assert.ok(s.topHidden&&s.bottomHidden);
  await page.keyboard.press('Control+z');s=await state();assert.equal(s.text,'a+2x-3+b');assert.equal(s.anchor,1);assert.equal(s.head,7);
  await action('module').click();assert.equal((await state()).text,'a+|2x-3|+b');
  await open();await select(1,7);await action('delete').hover();s=await state();assert.equal(s.marks,original);assert.ok(s.colors.every(c=>c==='rgb(235, 150, 144)'));assert.equal(s.backgrounds,0);await action('delete').click();assert.equal((await state()).text,'ab');
  await open();await select(1,2);assert.ok(await action('group').isDisabled());assert.ok(await action('module').isDisabled());assert.ok(await action('delete').isEnabled());
  await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
  await page.waitForFunction(()=>window.Dotchin?.fields.length===1);
  for(const char of 'a=b∧c=d∨e=f')await page.keyboard.insertText(char);
  await select(3,8);s=await state();
  assert.equal(s.plan.level,'logic');assert.equal(s.plan.start,4);assert.equal(s.plan.end,7);
  assert.ok(await action('group').isEnabled());assert.ok(await action('module').isDisabled());
  const logicalMarks=s.marks;await action('group').hover();s=await state();
  assert.equal(s.anchor,3);assert.equal(s.head,8);assert.ok(s.marks<logicalMarks);
  await action('group').click();assert.equal((await state()).text,'a=b∧(c=d)∨e=f');
  await page.keyboard.press('Control+z');assert.equal((await state()).text,'a=b∧c=d∨e=f');
  await select(1,6);assert.ok(await action('group').isDisabled());assert.ok(await action('module').isDisabled());
  await select(0,1);assert.ok(await action('module').isEnabled());
  await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
  await page.waitForFunction(()=>window.Dotchin?.fields.length===1);
  await page.keyboard.insertText('1/2');await select(1,2);
  const fraction=await page.evaluate(()=>{const f=Dotchin.fields[0],frac=f.formula.querySelector('mfrac');return {rule:frac?.classList.contains('selection-symbol'),digits:[...frac.querySelectorAll('mn')].map(e=>({selected:e.classList.contains('selection-symbol'),color:getComputedStyle(e).color}))};});
  assert.equal(fraction.rule,true);assert.ok(fraction.digits.every(d=>!d.selected&&d.color==='rgb(147, 162, 142)'));
  await select(0,0);assert.equal(await page.locator('.selection-symbol').count(),0);
  assert.deepEqual(errors,[]);console.log('PASS: selection menu placement, hover, undo, deletion and logical grouping');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
