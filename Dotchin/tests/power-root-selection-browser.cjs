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
  const state=()=>page.evaluate(()=>{const f=Dotchin.fields[0];return {text:f.editor.view().text,range:[f.anchor,f.head],plan:f.selectionPlan?.plan,powers:[...f.formula.querySelectorAll('msup')].map(n=>n.children[1]?.textContent),roots:[...f.formula.querySelectorAll('.enclosure-root')].map(n=>n.firstElementChild.textContent)}});
  for(const [text,a,b,group,module] of [['a+b^2',0,3,'(a+b)^2','|a+b|^2'],['a^2+b',2,5,'a^(2+b)','a^|2+b|'],['√x+1',1,4,'√(x+1)','√|x+1|'],['x^(2a+1)',4,7,'x^(2(a+1))','x^(2|a+1|)']]){
   for(const [kind,expected] of [['group',group],['module',module]]){
    await open(text);await select(a,b);assert.ok(await action(kind).isEnabled());await action(kind).hover();let s=await state();
    assert.equal(s.plan.start,a);assert.equal(s.plan.end,b);assert.deepEqual(s.range,[a,b]);
    await action(kind).click();s=await state();assert.equal(s.text,expected);
    if(text==='a^2+b')assert.ok(s.powers.some(t=>t.includes('2+b')));
    if(text==='√x+1')assert.ok(s.roots.some(t=>t.includes('x+1')));
    await page.keyboard.press('Control+z');assert.equal((await state()).text,text);
   }
  }
  assert.deepEqual(errors,[]);console.log('PASS: power and radical selection preview and grouping');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
