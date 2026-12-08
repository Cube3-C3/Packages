'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
(async()=>{const browser=await chromium.launch({headless:true});try{
 const page=await browser.newPage({reducedMotion:'reduce'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const open=async text=>{await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);await page.waitForFunction(()=>window.Dotchin?.fields.length===1);for(const char of text)await page.keyboard.insertText(char);};
 const state=()=>page.evaluate(()=>{const f=Dotchin.fields[0];return {text:f.editor.view().text,range:[f.anchor,f.head],plan:f.selectionPlan?.unwrap,selected:f.units.filter(u=>u.dom.classList.contains('selection-symbol')).map(u=>u.key)}});
 const select=()=>page.evaluate(()=>{const f=Dotchin.fields[0];f.focus();f.select(0,f.editor.view().text.length);});
 const button=page.locator('[data-selection-action="unwrap"]');
 for(const [input,out] of [['(x+1)','x+1'],['|x+1|','x+1'],['1/(2/3)','((((1)/(2)))/(3))']]){
  await open(input);await select();
  try{await button.waitFor({state:'visible',timeout:3000});}catch(err){
   console.error('UNWRAP DIAGNOSTIC',input,JSON.stringify(await page.evaluate(()=>{const f=Dotchin.fields[0],v=f.editor.view(),b=f.root.querySelector('[data-selection-action="unwrap"]'),r=n=>{const x=n.getBoundingClientRect();return [x.x,x.y,x.width,x.height]};return {text:v.text,range:[f.anchor,f.head],plan:f.selectionPlan,corePlan:f.editor.unwrapSelectionPlan(Math.min(f.anchor,f.head),Math.max(f.anchor,f.head)),focus:document.activeElement===f.input,button:[b.hidden,b.disabled,r(b)],upper:[b.parentElement.hidden,r(b.parentElement)],viewport:r(f.viewport),units:f.units.map(u=>[u.key,u.start,u.end,r(u.dom)]),error:f.root.dataset.error}})),errors);throw err;
  }
  assert.ok(await button.isEnabled());const before=await state();
  await button.hover();const s=await state();assert.deepEqual(s.range,before.range);assert.deepEqual(s.selected.sort(),['glyph:'+s.plan.open,'glyph:'+s.plan.close].sort());
  await button.click();assert.equal((await state()).text,out);await page.keyboard.press('Control+z');assert.equal((await state()).text,before.text);
 }
 for(const input of ['1/2','sin(x+1)','(x)+(y)']){await open(input);await select();assert.ok(!(await button.isVisible()));}
 assert.deepEqual(errors,[]);console.log('PASS: unwrap button and paired preview');
 }finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1;});
