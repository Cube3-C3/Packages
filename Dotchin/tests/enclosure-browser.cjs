'use strict';
// node Dotchin/tests/enclosure-browser.cjs (Playwright + Chromium required)
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
  const page=await browser.newPage({viewport:{width:1100,height:800},reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const open=async text=>{await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);await page.waitForFunction(()=>window.Dotchin?.fields.length===1);for(const char of text)await page.keyboard.insertText(char);};
  const geometry=()=>page.evaluate(()=>{
    const f=Dotchin.fields[0],root=f.formula.querySelector('math'),rect=n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}};
    return {text:f.editor.view().text,fences:[...root.querySelectorAll('[data-fence]:not(.zone-fence)')].map(n=>({char:n.getAttribute('data-fence'),...rect(n)})),
      ink:[...f.formula.querySelectorAll('.enclosure-ink')].map(n=>({part:n.dataset.enclosurePart,...rect(n),color:getComputedStyle(n).color})),
      roots:[...root.querySelectorAll('.enclosure-root')].map(n=>({root:rect(n),body:rect(n.firstElementChild)}))};
  });
  const near=(a,b,t=.8)=>assert.ok(Math.abs(a-b)<t,JSON.stringify({a,b,t}));
  const pair=s=>{assert.equal(s.fences.length,2);assert.equal(s.ink.filter(x=>x.part==='fence').length,2);near(s.fences[0].h,s.fences[1].h);near(s.fences[0].y,s.fences[1].y);};
  await open('(x)');const ordinary=await geometry();pair(ordinary);
  await open('(b)');const letter=await geometry();pair(letter);near(ordinary.fences[0].h,letter.fences[0].h);
  await open('(x^2)');const upper=await geometry();pair(upper);near(upper.fences[0].w,ordinary.fences[0].w);assert.ok(upper.fences[0].h>=ordinary.fences[0].h);
  await open('|x^2|');const module=await geometry();pair(module);near(module.fences[0].h,upper.fences[0].h);
  await open('(1/(2/3))');const fraction=await geometry();assert.ok(fraction.fences.length>=2);assert.ok(fraction.fences[0].h>ordinary.fences[0].h);near(fraction.fences[0].w,ordinary.fences[0].w);
  await open('sqrt(x)');const radical=await geometry();assert.equal(radical.roots.length,1);assert.equal(radical.ink.filter(x=>x.part==='root-hook').length,1);assert.equal(radical.ink.filter(x=>x.part==='root-bar').length,1);
  await open('sqrt(x^2)');const powerRoot=await geometry();near(radical.ink.find(x=>x.part==='root-hook').w,powerRoot.ink.find(x=>x.part==='root-hook').w);
  await open('(x)');await page.evaluate(()=>Dotchin.fields[0].select(0,1));const selected=await geometry();assert.ok(selected.ink.some(x=>x.color==='rgb(195, 230, 163)'));
  await page.emulateMedia({reducedMotion:'no-preference'});await open('(x^2)');await page.keyboard.press('ArrowLeft');await page.keyboard.press('Backspace');await page.keyboard.insertText('3');await page.waitForTimeout(400);
  assert.deepEqual(errors,[]);console.log('PASS: enclosure layout, selection, nested fraction, root and animation smoke');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
