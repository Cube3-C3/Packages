'use strict';
const assert=require('node:assert/strict');
const {startBrowser}=require('./browser-harness.cjs');
(async()=>{
 const h=await startBrowser();
 try{
  for(const [url,width] of [[h.url,1000],[h.standaloneUrl,390]]){
   const p=await h.browser.newPage({viewport:{width,height:800},reducedMotion:'reduce'}),errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   const key=k=>p.keyboard.press(k);
   const read=()=>p.evaluate(()=>{
    const f=Dotchin.fields[0],v=f.editor.view();
    return {text:v.text,caret:f.head,edge:v.fractionAddress?.edge,history:f.editor.history.length,
      joins:f.formula.querySelectorAll('[data-mixed-join]').length,
      plus:[...f.formula.querySelectorAll('mo')].filter(n=>n.textContent==='+').length,
      fences:f.formula.querySelectorAll('[data-fence]:not(.zone-fence),.zone-fence.selection-symbol,.released-fence').length,
      mini:!f.root.querySelector('.sym-panel').hidden,fatal:f.root.classList.contains('fatal')};
   });
   const open=async source=>{
    await p.goto(url);await p.keyboard.insertText(source);await key('Home');await p.keyboard.insertText('45');
    const v=await read();assert.equal(v.joins,1);assert.equal(v.fences,0);assert.equal(v.caret,3);
    return v;
   };
   for(const action of ['Backspace','+','*']){
    const v=await open('12/18');await key('ArrowRight');assert.equal((await read()).edge,'numerator-start');
    await key('ArrowLeft');assert.equal((await read()).caret,3);
    if(action==='Backspace')await key(action);else await p.keyboard.insertText(action);
    const w=await read();assert.equal(w.text,action==='Backspace'?'(4+((12)/(18)))':'45'+action+'((12)/(18))');
    assert.equal(w.plus,Number(action==='+'));assert.equal(w.history,v.history+1);
    await key('Control+z');assert.equal((await read()).text,v.text);await key('Control+y');assert.equal((await read()).text,w.text);
   }
   for(const [op,want] of [['/6','(45+((2)/(3)))'],['*2','(45+((24)/(36)))']]){
    const v=await open('12/18');await key('Shift+End');assert.ok((await read()).mini);
    await p.keyboard.type(op);await key('Enter');const w=await read();
    assert.equal(w.text,want);assert.equal(w.joins,1);assert.equal(w.history,v.history+1);
    await key('Control+z');assert.equal((await read()).text,v.text);
   }
   for(let n=2;n<=5;n++){
    await open(Array.from({length:n},(_,i)=>i+1).join('/'));await key('Shift+End');
    const selected=await read();assert.ok(selected.mini);assert.equal(selected.fences,0);
    await key('End');
    for(let i=0;i<3*(n-1);i++){
     await key('Backspace');const w=await read();assert.ok(!w.fatal);assert.equal(w.fences,0,JSON.stringify(w));
    }
   }
   assert.deepEqual(errors,[]);await p.close();console.log('PASS',width,'mixed boundary, mini-field, stacked deletion');
  }
 }finally{await h.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
