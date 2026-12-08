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
  for(const [text,a,b,lo,hi,group,module,frac] of [['2а+1',1,4,1,4,'2(а+1)','2|а+1|',0],['2+1/4',0,4,0,3,'(2+1)/4','|2+1|/4',1],['2+1/4/3',0,4,0,3,'(2+1)/4/3','|2+1|/4/3',2]]){
   for(const [kind,expected] of [['group',group],['module',module]]){
    await open(text);await select(a,b);assert.ok(await action(kind).isEnabled());await action(kind).hover();let s=await state();
    assert.equal(s.plan.start,lo);assert.equal(s.plan.end,hi);assert.deepEqual(s.range,[a,b]);assert.ok(s.selected.length>=3);assert.ok(s.selected.every(([x,y])=>x>=lo&&y<=hi));
    await action(kind).click();s=await state();assert.equal(s.text,expected);assert.equal(s.fractions,frac);
    await page.keyboard.press('Control+z');assert.equal((await state()).text,text);
   }
  }
  assert.deepEqual(errors,[]);console.log('PASS: cross-branch selection preview and grouping');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
