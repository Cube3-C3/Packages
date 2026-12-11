'use strict';
// Run with Playwright available: node Dotchin/tests/caret-browser.cjs
const assert=require('node:assert/strict');
const {startBrowser}=require('./browser-harness.cjs');
(async()=>{
 const {browser,url,close}=await startBrowser();
 try {
  const page=await browser.newPage({viewport:{width:1000,height:700},reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const open=async()=>{await page.goto(url);await page.waitForFunction(()=>window.Dotchin?.fields.length===1);};
  const type=t=>page.keyboard.insertText(t);
  const key=k=>page.keyboard.press(k);
  const state=()=>page.evaluate(()=>{
   const f=Dotchin.fields[0],v=f.editor.view(),r=f.caret.getBoundingClientRect();
   const u=f.formula.querySelector('msup'),base=u?.firstElementChild?.getBoundingClientRect();
   const power=u?.lastElementChild?.getBoundingClientRect();
   const alt=f.content.querySelector('.math-caret.alternative');
   return {text:v.text,role:v.spatial?.role,visualRole:f.caret.dataset.role,
    resolution:f.caret.dataset.resolution,position:Number(f.caret.dataset.position),actualPosition:v.caret,
    height:r.height,width:r.width,register:Number(f.caret.dataset.register),x:r.left,y:r.top+r.height/2,baseY:base?(base.top+base.bottom)/2:null,
    powerY:power?(power.top+power.bottom)/2:null,alternative:!alt.hidden,accepts:alt.dataset.accepts};
  });
  const consistent=s=>{assert.equal(s.visualRole,s.role);assert.equal(s.resolution,'structural');assert.equal(s.position,s.actualPosition);};
  await open();await type('x');await key('ArrowUp');let s=await state();consistent(s);assert.equal(s.role,'exponent');
  await type('2');s=await state();consistent(s);assert.ok(Math.abs(s.y-s.powerY)<Math.abs(s.y-s.baseY));assert.ok(s.alternative);assert.ok(s.accepts.includes('='));
  await key('ArrowDown');s=await state();consistent(s);assert.equal(s.role,'content');assert.ok(Math.abs(s.y-s.baseY)<Math.abs(s.y-s.powerY));assert.equal(s.alternative,false);
  await type('3');assert.equal((await state()).text,'x^(2)3');
  await open();await type('1');await type('/');await key('ArrowDown');await type('2');
  s=await state();consistent(s);assert.equal(s.role,'denominator');assert.ok(s.alternative);
  await type('=');assert.equal((await state()).text,'((1)/(2))=');
  await key('Control+z');s=await state();consistent(s);assert.equal(s.role,'denominator');
  await key('Control+y');assert.equal((await state()).text,'((1)/(2))=');
  await open();await type('a');let basic=await state();
  await type('1');let digit=await state();assert.ok(Math.abs(basic.height-digit.height)<.1);assert.equal(basic.register,0);assert.ok(basic.width<=1.5);
  await open();await type('x');await key('ArrowUp');await type('2');let upper=await state();assert.equal(upper.register,1);assert.ok(upper.height<basic.height);
  await open();await type('x');await key('ArrowDown');await type('2');let lower=await state();assert.equal(lower.register,1);assert.ok(Math.abs(upper.height-lower.height)<.1);
  await open();await type('1');await type('/');await key('ArrowDown');await type('2');let den=await state();assert.equal(den.register,0);assert.ok(Math.abs(den.height-basic.height)<.1);
  await open();await type('log');await key('ArrowDown');s=await state();consistent(s);assert.equal(s.role,'base');
  await page.emulateMedia({reducedMotion:'no-preference'});await open();await type('x');await key('ArrowUp');await type('2');await key('ArrowDown');
  await page.waitForFunction(()=>!Dotchin.fields[0].caretFlight);
  s=await state();consistent(s);assert.ok(Math.abs(s.y-s.baseY)<Math.abs(s.y-s.powerY));
  await key('ArrowUp');await key('ArrowDown');await page.waitForFunction(()=>!Dotchin.fields[0].caretFlight);
  s=await state();consistent(s);assert.equal(s.role,'content');
  assert.deepEqual(errors,[]);console.log('PASS: structural caret, MathML geometry, conditional exit, rapid arrows');
 }finally{await close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
