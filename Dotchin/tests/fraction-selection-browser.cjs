'use strict';
const assert=require('node:assert/strict');
const {startBrowser,authoredOffsets}=require('./browser-harness.cjs');
(async()=>{
 const {browser,url,close}=await startBrowser();
 try {
  const page=await browser.newPage({viewport:{width:1100,height:800},reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const open=async text=>{await page.goto(url);await page.waitForFunction(()=>window.Dotchin?.fields.length===1);for(const char of text)await page.keyboard.insertText(char);};
  const action=k=>page.locator('[data-selection-action="'+k+'"]');
  const select=async(a,b)=>page.evaluate(([a,b])=>Dotchin.fields[0].select(a,b),[a,b]);
  const state=()=>page.evaluate(()=>{
    const f=Dotchin.fields[0],{text,map}=f.editor.projection(),plan=f.selectionPlan?.plan;
    return {text,range:[f.anchor,f.head],plan,
      planned:plan&&map.filter(m=>!m.autoGroup?.mandatory&&m.start>=plan.start&&m.end<=plan.end).map(m=>m.char).join(''),
      selected:f.units.filter(u=>u.dom.classList.contains('selection-symbol')).map(u=>[u.start,u.end]),fractions:f.formula.querySelectorAll('mfrac').length};
  });
  await open('1/2/3');
  const range=await authoredOffsets(page,1,5),[first,second]=await Promise.all([
    authoredOffsets(page,1,2),authoredOffsets(page,3,4)
  ]);
  await select(...range);assert.ok(await action('group').isEnabled());await action('group').hover();let s=await state();
  assert.equal(s.planned,'2/3');assert.deepEqual(s.range,range);
  assert.ok(s.plan.start>=range[0]&&s.plan.end<=range[1]);
  assert.ok(s.selected.some(([a,b])=>a===second[0]&&b===second[1]));
  assert.ok(!s.selected.some(([a,b])=>a===first[0]&&b===first[1]));
  await action('group').click();s=await state();assert.equal(s.text,'((1)/((((2)/(3)))))');assert.equal(s.fractions,2);
  await page.keyboard.press('Control+z');assert.equal((await state()).text,'((((1)/(2)))/(3))');
  await open('2x');await select(1,2);await action('group').hover();s=await state();assert.deepEqual(s.selected,[[1,2]]);await action('group').click();assert.equal((await state()).text,'2(x)');
  await open('2x');await select(0,1);await action('module').click();assert.equal((await state()).text,'|2|x');
  await open('2с');await select(1,2);assert.ok(await action('group').isDisabled());assert.ok(await action('module').isDisabled());
  assert.deepEqual(errors,[]);console.log('PASS: fraction and implicit-product selection preview, grouping, undo and quantity boundary');
 }finally{await close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
