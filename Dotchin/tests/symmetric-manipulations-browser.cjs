'use strict';
const assert=require('node:assert/strict');
const {startBrowser}=require('./browser-harness.cjs');
(async()=>{
 const {browser,url,standaloneUrl,close}=await startBrowser();
 try{
  const page=await browser.newPage({viewport:{width:1200,height:800},reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  const open=async(text,target=url)=>{
   await page.goto(target);await page.waitForFunction(()=>window.Dotchin?.fields.length===1);
   await page.keyboard.insertText(text);await page.waitForTimeout(70);
   await page.evaluate(()=>Dotchin.fields[0].move(320,180));
  };
  const state=()=>page.evaluate(()=>{
    const f=Dotchin.fields[0],v=f.editor.view(),r=f.root.getBoundingClientRect(),g=f.content.querySelector('.object-ghost');
    return {text:f.editor.clipboardText(0,v.text.length),selected:f.editor.clipboardText(v.caret,v.selectionEnd),history:f.editor.history.length,
      conditions:v.conditions,note:f.root.querySelector('.domain-note').textContent,ghost:!!g,cancel:g?.dataset.symmetric,
      root:[r.left,r.top],column:!!f.column,panel:!f.root.querySelector('.sym-panel').hidden};
  });
  const point=async i=>page.evaluate(i=>{
    const f=Dotchin.fields[0],v=f.editor.view(),m=v.map.filter(m=>!m.autoGroup?.mandatory)[i],u=f.units.find(u=>u.start===m.start);
    const n=f.enclosureInk.find(o=>o.anchor===u.dom)?.svg||u.dom,r=n.getBoundingClientRect();
    if(u.zoneSlot){
      const slot=u.zoneSlot.getBoundingClientRect();
      return {x:u.zoneEdge==='open'?slot.left:slot.right,y:(slot.top+slot.bottom)/2,bottom:slot.bottom};
    }
    return {x:(r.left+r.right)/2,y:(r.top+r.bottom)/2,bottom:r.bottom};
  },i);
  const move=p=>page.mouse.move(p.x,p.y),press=async p=>{await move(p);await page.mouse.down({button:'right'})},up=()=>page.mouse.up({button:'right'});
  const twice=async(p,button='right')=>page.mouse.dblclick(p.x,p.y,{button,delay:35});
  const select=()=>page.evaluate(()=>{const f=Dotchin.fields[0];f.select(0,f.editor.view().text.length,null,false)});
  const failures=[];
  for(const [text,i,expected] of [['(a+b)+c',0,'(a+b)'],['(a+b)/c',4,'(a+b)'],['c/(a+b)',2,'(a+b)'],['a^(b+c)',6,'(b+c)'],['(p+(a+b))/c',3,'(a+b)'],['c/(p+(a+b))',9,'(a+b)'],['a^(p+(b+c))',5,'(b+c)'],['|a+b|',0,'|a+b|'],['((a+b)+c)',1,'(a+b)']]){
    for(const mode of ['tap','down']){
      try{await open(text);const p=await point(i),before=await state();
      if(mode==='tap')await twice(p);
      else {await press(p);await page.mouse.move(p.x,p.bottom+9,{steps:5});await up()}
      const s=await state();assert.equal(s.selected,expected,JSON.stringify({text,mode,p,s}));
      assert.equal(s.history,before.history);assert.equal(s.text,before.text);assert.ok(!s.column&&!s.ghost,JSON.stringify({text,mode,p,s}));
      }catch(err){console.error(text,mode,err.message);failures.push(err.message);await up()}
    }
  }
  if(!failures.length)console.log('PASS: both group gestures on main row, numerator, denominator, exponent, module and nested pair');
  for(const [text,a,b,want,note] of [['(a+x)-(b+x)',3,9,'a-b',''],['x/x',0,2,'1','x ≠ 0'],['ax/(bx)',1,5,'a/b','x ≠ 0'],['x-x',0,2,'0','']]){
   for(const reverse of [false,true]){
    await open(text,reverse?standaloneUrl:url);
    const from=await point(reverse?b:a),to=await point(reverse?a:b),before=await state();
    await press(from);await move(to);let s=await state();
    assert.equal(s.cancel,'cancel',JSON.stringify({text,reverse,s}));assert.equal(s.history,before.history);assert.equal(s.text,before.text);
    assert.ok(s.note.includes(note));await page.keyboard.press('Escape');await up();
    s=await state();assert.ok(!s.ghost);assert.deepEqual(s.root,before.root);assert.deepEqual(s.conditions,[]);
    await press(from);await move(to);await up();s=await state();
    assert.equal(s.text,want);assert.equal(s.history,before.history+1);assert.ok(s.note.includes(note));assert.ok(!s.ghost);
    await page.keyboard.press('Control+z');s=await state();assert.equal(s.text,before.text);assert.deepEqual(s.conditions,[]);
    await page.keyboard.press('Control+y');s=await state();assert.equal(s.text,want);assert.ok(s.note.includes(note));
   }
  }
  console.log('PASS: cancellations both ways, domain preview, escape, atomic commit and undo/redo');
  for(const [text,a,b] of [['(a+x)/(b+x)',3,9],['x+x',0,2],['0/0',0,2]]){
   await open(text);const from=await point(a),to=await point(b),before=await state();
   await press(from);await move(to);assert.notEqual((await state()).cancel,'cancel');await up();
   const after=await state();
   if(text==='x+x')assert.equal(after.text,'x(1+1)','existing factorization remains independent');
   else assert.equal(after.history,before.history,JSON.stringify({text,after}));
  }
  await page.emulateMedia({reducedMotion:'no-preference'});
  for(const expr of ['x-x','x/x']){
    await open(expr);await page.waitForTimeout(300);
    const a=await point(0),b=await point(2);
    await press(a);await move(b);
    const strokes=page.locator('.cancellation-stroke');
    assert.equal(await strokes.count(),2);
    assert.ok(await strokes.evaluateAll(ns=>ns.every(n=>parseFloat(n.style.rotate)>0)));
    await page.waitForTimeout(400);assert.equal(await strokes.count(),0);
    assert.equal((await state()).text,expr);
    await page.keyboard.press('Escape');await up();assert.ok(!(await state()).ghost);
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  for(const [text,op,value,want] of [['98-48','+','2','100-50'],['73-23','-','3','70-20'],['12/18','/','6','2/3'],['a/b','*','x','(a*x)/(b*x)']]){
    await open(text);await select();const p=await point(0),before=await state();
    let s=await state();assert.ok(s.panel,JSON.stringify({text,s,errors}));
    const input=page.locator('.sym-panel input');
    if(text.includes('/')){await input.fill(op+'0');assert.ok(await page.locator('.sym-panel button').first().isDisabled());}
    const draft=page.locator('.operation-draft');
    await input.fill(op);assert.equal((await draft.textContent({timeout:1000})).split('…').length,3);
    await input.fill('');assert.equal(await draft.count(),0);
    await input.fill(op+value);
    const shown=await draft.textContent({timeout:1000});
    assert.ok(shown.split(value).length>=3,shown);assert.equal((await state()).text,text);
    assert.equal((await state()).history,before.history);await input.press('Enter');
    assert.equal(await draft.count(),0);s=await state();assert.equal(s.text,want,JSON.stringify(s));assert.equal(s.history,before.history+1);
    if(value==='x')assert.ok(s.note.includes('x ≠ 0'));
    await page.keyboard.press('Control+z');assert.equal((await state()).text,before.text);
  }
  await open('98-48');await select();await twice(await point(2));assert.ok((await state()).column);
  await page.keyboard.press('Escape');assert.equal((await state()).text,'98-48');
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[]);console.log('PASS: forbidden cancellations, symmetric form, zero guard, independent column gesture');
 }finally{await close()}
})().catch(err=>{console.error(err);process.exitCode=1});
