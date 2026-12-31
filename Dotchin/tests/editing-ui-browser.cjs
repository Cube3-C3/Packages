'use strict';
const assert=require('node:assert/strict');
const {startBrowser}=require('./browser-harness.cjs');
(async()=>{
 const h=await startBrowser();
 try{
  const page=await h.browser.newPage({viewport:{width:390,height:720}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  for(const url of [h.url,h.standaloneUrl]){
   await page.goto(url);
   const report=await page.evaluate(()=>{
    const f=Dotchin.fields[0],root=f.root,find=s=>root.querySelector(s),all=s=>[...root.querySelectorAll(s)];
    const check=(ok,name)=>{if(!ok||root.dataset.error)throw Error(name+' '+f.editor.view().text)};
    const load=text=>f.act({type:'REPLACE',start:0,end:f.editor.view().text.length,text,origin:'PASTE'});
    const type=text=>f.act({type:'INSERT',text,origin:'USER'});
    const r=n=>n.getBoundingClientRect(),color=n=>getComputedStyle(n).color;
    const shape=()=>{const v=f.editor.view();return JSON.stringify([v.text,v.revision,v.caret,v.map,v.spatial,f.caretTarget,f.editor.history.length,r(f.formula)])};
    for(const text of ['x+','x^','a/','√','a_[']){
      load(text);check(find('.math-hole')&&!f.formula.textContent.includes('□')&&r(find('.math-hole')).height>0,'slot');
      check(find('.is-draft'),'cause');type('2');check(!f.editor.view().rejection,'fill');
      f.act({type:'UNDO'});check(find('.math-hole'),'restore');
    }
    load('log(2;x)^2');f.act({type:'REPLACE',start:5,end:5,text:'^',origin:'USER'});
    for(const action of ['FOCUS','UNDO','REDO']){
      f.act({type:action,position:7});
      if(action==='UNDO')continue;
      const x=all('mi').find(n=>n.textContent==='x'),power=x.closest('msup');
      check(all('msup').length===2&&power.lastElementChild.contains(x)&&r(x).top<r(power.firstElementChild).top,'exponent');
    }
    load('x^2^3');const sizes=all('mi,mn').map(n=>parseFloat(getComputedStyle(n).fontSize));
    check(sizes[0]>sizes[1]&&sizes[1]>sizes[2],'nested');
    load('(x');type(')');check(all('.pair-on').length===2,'pair');
    f.act({type:'DELETE',start:2,end:3,direction:'backward'});check(find('.pair-off'),'break');
    type(')');check(all('.pair-on').length===2,'repair');
    load('--x');check(all('.pair-on').length===2,'auto');
    f.act({type:'DELETE',start:0,end:1,direction:'forward'});
    check(all('.released-fence').length===2&&f.editor.view().text==='-x','release');
    for(const text of ['x=2','7'.repeat(128)]){
      load(text);const before=shape(),bad=text.length===128?'8':'@';type(bad);
      const mark=find('.refused-input');
      check(mark?.textContent===bad&&color(mark)==='rgb(235, 150, 144)'&&shape()===before,'rejection');
      check(Math.abs(r(mark).left-r(f.caret).left)<1,'rejection position');
    }
    load('x=2');check(!find('.refused-input'),'cleanup');
    return sizes;
   });
   console.log(url,report);
   for(const [word,sign] of [['и','∧'],['или','∨']]){
     for(const c of ' '+word)await page.keyboard.insertText(c);
     const draft=await page.evaluate(()=>{
       const f=Dotchin.fields[0],w=f.composition.getBoundingClientRect(),m=f.formula.querySelector('math').getBoundingClientRect();
       return [f.composition.textContent,Math.abs(w.left+w.width/2-m.left-m.width/2)<1,w.top>=m.bottom-1,f.editor.view().text];
     });
     assert.deepEqual(draft,[word,true,true,'x=2']);
     await page.keyboard.press('Escape');
     assert.equal(await page.locator('.composition-preview').textContent(),'');
     for(const c of ' '+word)await page.keyboard.insertText(c);
     await page.keyboard.press(word==='и'?'Space':'Enter');
     assert.equal(await page.locator('mtable').getAttribute('data-logic'),sign);
     await page.keyboard.press('Control+z');
     assert.equal(await page.locator('mtable').count(),0);
   }
   await page.waitForTimeout(450);
   assert.equal(await page.locator('.refused-input,.released-fence,.visual-proxy,.in-flight,.reverse-wave').count(),0);
   assert.deepEqual(errors,[]);
  }
  console.log('PASS: registers, holes, pairs, rejection, logical draft and cleanup');
 }finally{await h.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
