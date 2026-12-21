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
    const authored=map.filter(m=>!m.autoGroup?.mandatory);
    return {text,authored:authored.map(m=>m.char).join(''),range:[f.anchor,f.head],plan,
      planned:plan&&authored.filter(m=>m.start>=plan.start&&m.end<=plan.end).map(m=>m.char).join(''),
      selected:f.units.filter(u=>u.dom.classList.contains('selection-symbol')).map(u=>[u.start,u.end]),fractions:f.formula.querySelectorAll('mfrac').length};
  });
  for(const [text,a,b,lo,hi,group,module,frac] of [['2а+1',1,4,1,4,'2(а+1)','2|а+1|',0],['2+1/4',0,4,0,3,'(2+1)/4','|2+1|/4',1],['2+1/4/3',0,4,0,3,'(2+1)/4/3','|2+1|/4/3',2]]){
   for(const [kind,expected] of [['group',group],['module',module]]){
    await open(text);
    const before=await state(),range=await authoredOffsets(page,a,b);
    await select(...range);assert.ok(await action(kind).isEnabled());await action(kind).hover();let s=await state();
    assert.equal(s.planned,text.slice(lo,hi));assert.deepEqual(s.range,range);
    assert.ok(s.plan.start>=range[0]&&s.plan.end<=range[1]);
    assert.ok(s.selected.length>=3);assert.ok(s.selected.every(([x,y])=>x>=s.plan.start&&y<=s.plan.end));
    await action(kind).click();s=await state();assert.equal(s.authored,expected);assert.equal(s.fractions,frac);
    await page.keyboard.press('Control+z');assert.equal((await state()).text,before.text);
   }
  }
  assert.deepEqual(errors,[]);console.log('PASS: cross-branch selection preview and grouping');
 }finally{await close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
