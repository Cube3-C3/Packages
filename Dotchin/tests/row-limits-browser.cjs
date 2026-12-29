'use strict';
const assert=require('node:assert/strict');
const {startBrowser}=require('./browser-harness.cjs');
(async()=>{
  const h=await startBrowser();
  try{
    const page=await h.browser.newPage(),errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    for(const [url,key] of [[h.standaloneUrl,'7'],[h.url,'x']]){
      await page.goto(url);
      await page.waitForFunction(()=>window.Dotchin?.fields[0]?.input===document.activeElement);
      const state=()=>page.evaluate(()=>{
        const f=Dotchin.fields[0],v=f.editor.view();
        return [v.text,f.input.value,[...f.formula.querySelectorAll('[data-unit]')].map(n=>n.textContent).join(''),f.head,f.input.selectionStart,
          f.units.length,f.editor.history.length,v.rejection?.reason,!!f.root.dataset.error];
      });
      const check=async n=>{
        const s=key.repeat(n),a=await state();
        assert.deepEqual(a.slice(0,6),[s,s,s,n,n,n]);
        assert.ok(!a[7]&&!a[8]);return a;
      };
      await page.keyboard.insertText(key.repeat(120));
      await check(120);
      await page.evaluate(()=>{window.originalMath=Dotchin.fields[0].formula.firstElementChild;});
      for(let i=121;i<=128;i++)await page.keyboard.down(key);
      await page.keyboard.up(key);
      const full=await check(128);
      await page.keyboard.press(key);
      const refused=await state();
      assert.deepEqual(refused.slice(0,7),full.slice(0,7));
      assert.match(refused[7],/лимит/iu);
      for(let i=0;i<16;i++)await page.keyboard.down('Backspace');
      await page.keyboard.up('Backspace');
      await check(112);
      assert.ok(await page.evaluate(()=>originalMath===Dotchin.fields[0].formula.firstElementChild));
      await page.keyboard.press('Control+z');await check(113);
      await page.keyboard.press('Control+y');await check(112);
      await page.keyboard.press('Home');await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Shift+Equal');
      assert.equal((await state())[0],key+'+'+key.repeat(111));
      await page.keyboard.press('Backspace');
      assert.deepEqual((await state()).slice(0,3),Array(3).fill(key.repeat(112)));
    }
    assert.deepEqual(errors,[]);
    console.log('PASS: 128, overflow, repeated keys, retained MathML, history and structural rejoin');
  }finally{await h.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
