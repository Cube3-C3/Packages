'use strict';
const assert=require('node:assert/strict');
const {startBrowser}=require('./browser-harness.cjs');
(async()=>{const {browser,url,close}=await startBrowser();try{
 const page=await browser.newPage({reducedMotion:'reduce'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const open=async text=>{await page.goto(url);await page.waitForFunction(()=>window.Dotchin?.fields.length===1);for(const char of text)await page.keyboard.insertText(char);};
 const state=()=>page.evaluate(()=>{const f=Dotchin.fields[0];return {text:f.editor.view().text,range:[f.anchor,f.head],plan:f.selectionPlan?.unwrap,hidden:f.units.filter(u=>u.zoneSlot).map(u=>u.key),selected:f.units.filter(u=>u.dom.classList.contains('selection-symbol')).map(u=>u.key)}});
 const select=()=>page.evaluate(()=>{const f=Dotchin.fields[0];f.focus();f.select(0,f.editor.view().text.length);});
 const button=page.locator('[data-selection-action="unwrap"]');
 for(const [input,out] of [['(x+1)','x+1'],['|x+1|','x+1'],['1/(2/3)','((((1)/(2)))/(3))']]){
  await open(input);await select();
  try{await button.waitFor({state:'visible',timeout:3000});}catch(err){
   console.error('UNWRAP DIAGNOSTIC',input,JSON.stringify(await page.evaluate(()=>{const f=Dotchin.fields[0],v=f.editor.view(),b=f.root.querySelector('[data-selection-action="unwrap"]'),r=n=>{const x=n.getBoundingClientRect();return [x.x,x.y,x.width,x.height]};return {text:v.text,range:[f.anchor,f.head],plan:f.selectionPlan,corePlan:f.editor.unwrapSelectionPlan(Math.min(f.anchor,f.head),Math.max(f.anchor,f.head)),focus:document.activeElement===f.input,button:[b.hidden,b.disabled,r(b)],upper:[b.parentElement.hidden,r(b.parentElement)],viewport:r(f.viewport),units:f.units.map(u=>[u.key,u.start,u.end,r(u.dom)]),error:f.root.dataset.error}})),errors);throw err;
  }
  assert.ok(await button.isEnabled());const before=await state();
  await button.hover();const s=await state();assert.deepEqual(s.range,before.range);assert.equal(s.text,before.text);
  const pair=['glyph:'+s.plan.open,'glyph:'+s.plan.close].sort();
  if(input==='1/(2/3)'){
   // Hidden author fences retain their addresses, but must not tint the fraction.
   assert.ok(pair.every(key=>s.hidden.includes(key)));
   assert.deepEqual(s.selected,[]);
   assert.equal(await page.locator('.selection-symbol').count(),0);
  }else assert.deepEqual(s.selected.sort(),pair);
  await button.click();assert.equal((await state()).text,out);await page.keyboard.press('Control+z');assert.equal((await state()).text,before.text);
 }
 for(const input of ['1/2','sin(x+1)','(x)+(y)']){await open(input);await select();assert.ok(!(await button.isVisible()));}
 assert.deepEqual(errors,[]);console.log('PASS: unwrap button and paired preview');
 }finally{await close()}})().catch(e=>{console.error(e);process.exitCode=1;});
