'use strict';
const assert=require('node:assert/strict');
const {startBrowser}=require('./browser-harness.cjs');
(async()=>{
 const {browser,url,standaloneUrl,close}=await startBrowser();
 try{
  const page=await browser.newPage({hasTouch:true,reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const open=async(text,target=url)=>{
    await page.goto(target);
    await page.keyboard.insertText(text);
    await page.evaluate(()=>{window.f=Dotchin.fields[0];f.move(300,220)});
    await page.waitForTimeout(70);
  };
  const select=(a,b)=>page.evaluate(([a,b])=>f.select(a,b??f.editor.view().text.length,null,false),[a,b]);
  const read=()=>page.evaluate(()=>f.editor.clipboardText(0,f.editor.view().text.length));
  const point=char=>page.evaluate(char=>{
    const r=f.units.find(u=>u.dom.textContent===char).dom.getBoundingClientRect();
    return [r.x+r.width/2,r.y+r.height/2];
  },char);
  const dot=page.locator('.scope-dot');
  for(const [text,side,char,want] of [
    ['a+b/c+d','left','a','(a+b)/c+d'],['a+b/c+d','right','d','a+b/(c+d)'],
    ['(a+b)/c','left','b','a+b/c'],['a/(b+c)','right','b','a/b+c'],
    ['√(a)+b','right','b','√(a+b)']
  ]){
    await open(text);
    const bar=await page.locator('[data-enclosure-part="'+(text.includes('/')?'fraction':'root')+'-bar"]').boundingBox();
    const [x,y]=await point(char);
    await page.mouse.move(bar.x+bar.width/2,bar.y+1);assert.equal(await dot.isVisible(),false);
    await page.mouse.move(bar.x+(side==='left'?0:bar.width),bar.y+1);assert.ok(await dot.isVisible(),text);
    await page.mouse.down({button:'right'});await page.mouse.move(x+(side==='left'?-4:4),y,{steps:4});
    await page.mouse.up({button:'right'});assert.equal(await read(),want,text);
    await page.keyboard.press('Control+z');assert.equal(await read(),text);
  }
  await open('12/18',standaloneUrl);await select(0);
  const mini=page.locator('.sym-panel input');
  assert.ok(await mini.isVisible());await mini.fill('+2');assert.equal(await mini.inputValue(),'');
  await mini.fill('/6=2');assert.equal(await mini.inputValue(),'');
  await mini.press('Escape');assert.equal(await read(),'12/18');
  await select(0,0);await select(0);await page.keyboard.type('/6');
  await page.locator('.sym-panel button').click();assert.equal(await read(),'2/3');
  for(const text of ['2+3+4','2*3*4']){
    await open(text);await select(1,4);
    const r=await page.evaluate(()=>{const b=f.units.find(u=>u.start===3).dom.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]});
    await page.mouse.click(...r,{button:'right'});
    assert.equal(await page.evaluate(()=>f.column?.plan.operands.length),3,text);
    await page.keyboard.press('Escape');assert.equal(await read(),text);
  }
  await open('7+2');
  const [x,y]=await point('+'),cdp=await page.context().newCDPSession(page);
  const touch=type=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
  await touch('touchStart');await touch('touchEnd');assert.ok(!await page.evaluate(()=>f.column));
  await touch('touchStart');await page.waitForTimeout(560);await touch('touchEnd');
  assert.equal(await page.evaluate(()=>f.column?.plan.replacement),'9');
  assert.deepEqual(errors,[]);console.log('PASS: edge gestures and undo, inline filter, operator ranges, touch hold');
 }finally{await close()}
})().catch(e=>{console.error(e);process.exitCode=1});
