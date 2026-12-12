'use strict';
const assert=require('node:assert/strict');
const {startBrowser}=require('./browser-harness.cjs');
(async()=>{
  const {browser,url,close}=await startBrowser();
  try{
    const page=await browser.newPage({reducedMotion:'reduce'}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    await page.goto(url);
    await page.waitForFunction(()=>window.Dotchin?.fields.length===1);
    const state=()=>page.evaluate(()=>{
      const f=Dotchin.fields[0],v=f.editor.view();
      return {text:v.text,caret:v.caret,y:f.lastPoint.y,complete:v.complete,
        tables:[...f.formula.querySelectorAll('mtable')].map(t=>[t.getAttribute('data-logic'),t.children.length]),
        error:f.root.dataset.error||v.rejection?.reason};
    });
    const type=async text=>{
      for(const char of text){
        await page.keyboard.insertText(char);
        assert.equal((await state()).error,undefined,char);
      }
    };
    await type('x=+-3, ');
    const draft=await state();
    assert.equal(draft.complete,false);
    assert.deepEqual(draft.tables,[['∧',2]]);
    await type('y=2');
    const second=await state();
    assert.equal(second.text,'x=±3∧y=2');
    await page.keyboard.press('ArrowUp');
    const first=await state();
    assert.ok(first.y+15<second.y&&first.caret<=4);
    await page.keyboard.press('ArrowDown');
    assert.equal((await state()).caret,second.caret);
    await type(' или z=5');
    const third=await state();
    assert.deepEqual(third.tables,[['∨',2],['∧',2]]);
    assert.equal(third.text,'x=±3∧y=2∨z=5');
    await page.keyboard.press('ArrowUp');
    assert.ok((await state()).y<third.y-15);
    await page.keyboard.press('ArrowDown');
    assert.equal((await state()).caret,third.caret);
    await page.keyboard.press('Control+a');
    await type('a=b AND c=d OR e=f');
    assert.equal((await state()).text,'a=b∧c=d∨e=f');
    assert.deepEqual(errors,[]);
    console.log('PASS: multiline drafts, mixed collections and physical caret rows');
  }finally{await close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
