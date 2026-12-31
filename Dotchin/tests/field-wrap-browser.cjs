'use strict';
const assert=require('node:assert/strict');
const {startBrowser}=require('./browser-harness.cjs');
(async()=>{
  const h=await startBrowser();
  try{
    const page=await h.browser.newPage({viewport:{width:375,height:720},reducedMotion:'reduce'}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const resize=async width=>{
      await page.setViewportSize({width,height:720});
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    };
    const read=()=>page.evaluate(()=>{
      const f=Dotchin.fields[0],v=f.editor.view();
      if(v.rejection||f.root.classList.contains('fatal'))throw Error(v.rejection?.reason||'fatal');
      const lines=[...f.formula.querySelectorAll('math')];
      return {text:v.text,caret:f.head,selection:[f.anchor,f.head],native:f.input.value,
        lines:lines.map(l=>l.textContent),ids:v.map.map(t=>t.id),history:f.editor.history.length,
        markers:[...f.formula.querySelectorAll('[data-continuation]')].map(n=>n.textContent),
        leak:f.formula.querySelectorAll('[data-continuation][data-unit]').length,
        missing:f.units.filter(u=>!u.dom.isConnected).length,
        excess:f.viewport.scrollWidth-f.viewport.clientWidth,
        clip:f.editor.clipboardText(0,v.text.length)};
    });
    const load=async text=>{
      await page.evaluate(text=>{
        const f=Dotchin.fields[0];
        f.act({type:'REPLACE',start:0,end:f.input.value.length,text,origin:'PASTE'});
      },text);return read();
    };
    for(const url of [h.url,h.standaloneUrl]){
      await page.goto(url);
      const s='1234567890'.repeat(6),v=await load(s);
      assert.equal(v.text,s);assert.equal(v.native,s);assert.equal(v.clip,s);
      assert.ok(v.lines.length>=3);assert.equal(v.markers.length,2*(v.lines.length-1));
      assert.equal(v.lines.join('').replaceAll('…',''),s);
      assert.ok(v.lines.slice(1).every(l=>l.startsWith('…')));
      assert.ok(v.lines.slice(0,-1).every(l=>l.endsWith('…')));
      const split=v.lines[0].length-1;
      await page.keyboard.press('Home');
      for(let i=0;i<split+1;i++)await page.keyboard.press('ArrowRight');
      assert.equal((await read()).caret,split+1);
      await page.keyboard.press('Shift+ArrowLeft');await page.keyboard.press('Shift+ArrowLeft');
      assert.deepEqual((await read()).selection,[split+1,split-1]);
      await page.keyboard.press('Backspace');
      assert.equal((await read()).text,s.slice(0,split-1)+s.slice(split+1));
      await page.keyboard.press('Control+z');
      assert.deepEqual((await read()).ids,v.ids);
      await resize(1500);
      const wide=await read();
      assert.equal(wide.lines.length,1);assert.deepEqual(wide.ids,v.ids);
      assert.equal(wide.history,v.history);
      await resize(375);assert.deepEqual((await read()).lines,v.lines);
      for(const [sample,sign] of [
        [Array(22).fill('x').join('+'),'+'],['(x)'.repeat(16),'·'],
        ['x'.repeat(48),'·'],[Array(9).fill('1/2').join('+'),'+'],
        [Array(8).fill('root(x)').join('+'),'+'],[Array(9).fill('x^2').join('+'),'+']
      ]){
        const w=await load(sample);
        assert.ok(w.lines.length>1&&w.lines[0].endsWith(sign)&&w.lines[1].startsWith(sign),JSON.stringify(w.lines));
        assert.equal(w.missing+w.leak,0);assert.ok(w.excess<=2,sample+' overflow '+w.excess);
        assert.ok(!w.clip.includes('…')&&!w.clip.includes('·'));
      }
      const priority=await load('1234567890+1234567890');
      assert.deepEqual(priority.lines,['1234567890+','+1234567890']);
      await resize(195);
      assert.deepEqual((await load('123456')).markers,[]);
      assert.ok((await load('1234567')).markers.includes('…'));
      await resize(375);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS: field wrapping, 6/7 threshold, continuations, source, navigation, undo and resize');
  }finally{await h.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
