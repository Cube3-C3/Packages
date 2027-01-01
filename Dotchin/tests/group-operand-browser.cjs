'use strict';
const assert=require('node:assert/strict');
const {startBrowser}=require('./browser-harness.cjs');
(async()=>{
 const {browser,url,standaloneUrl,close}=await startBrowser();
 try{
  const page=await browser.newPage({viewport:{width:1200,height:800},reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const open=async(text,target=url)=>{
   await page.goto(target);await page.waitForFunction(()=>window.Dotchin?.fields.length===1);
   await page.keyboard.insertText(text);await page.waitForTimeout(80);
   await page.evaluate(()=>Dotchin.fields[0].move(300,160));
  };
  const points=()=>page.evaluate(()=>{
   const f=Dotchin.fields[0],v=f.editor.view();
   return v.map.filter(m=>!m.autoGroup?.mandatory).map(m=>{
    const u=f.units.find(u=>u.start===m.start);
    const n=f.enclosureInk.find(o=>o.anchor===u?.dom&&o.svg.dataset.enclosurePart==='fence')?.svg||u?.dom;
    const r=n?.getBoundingClientRect();
    return r?{x:(r.left+r.right)/2,y:(r.top+r.bottom)/2}:null;
   });
  });
  const state=()=>page.evaluate(()=>{
   const f=Dotchin.fields[0],v=f.editor.view(),g=f.content.querySelector('.object-ghost'),r=f.root.getBoundingClientRect();
   const held=[...f.formula.querySelectorAll('.lifted[data-motion-id]')].map(n=>n.getAttribute('data-motion-id'));
   const heldText=v.map.filter(m=>held.some(ids=>ids.split(',').includes(m.id))).map(m=>m.char).join('');
   const ink=g&&[...g.querySelectorAll('[data-motion-id]')].filter(n=>n.localName==='mi'||n.localName==='mn').map(n=>{
    const b=n.getBoundingClientRect();return {text:n.textContent,left:b.left,right:b.right,x:(b.left+b.right)/2,y:(b.top+b.bottom)/2};
   });
   return {text:v.text,revision:v.revision,history:f.editor.history.length,anchor:f.anchor,head:f.head,root:[r.left,r.top],stored:[f.x,f.y],heldText,heldVisible:[...f.formula.querySelectorAll('.lifted')].every(n=>getComputedStyle(n).opacity==='1'),ghost:!!g,contact:g?.dataset.objectContact,ink,translate:f.root.style.translate};
  });
  const move=p=>page.mouse.move(p.x,p.y);
  const press=async p=>{await move(p);await page.mouse.down({button:'right'});};
  const release=()=>page.mouse.up({button:'right'});
  const closeTo=(a,b,tol=2)=>assert.ok(Math.abs(a-b)<=tol,JSON.stringify({a,b,tol}));
  // A wide source/short target and the reverse, including a group fence.
  for(const [text,from,to,expected,edge] of [
   ['a+(12345+b)',0,2,'(12345+b)+a','left'],
   ['a+(12345+b)',0,10,'(12345+b)+a','right'],
   ['12345+x+z',2,6,'x+12345+z',null],
   ['x+12345+z',0,4,'12345+x+z',null]
  ]){
   await open(text);const p=await points(),before=await state();
   await press(p[from]);let s=await state();
   assert.equal(s.heldText,text.startsWith('12345')?'12345':text[0]);assert.ok(s.heldVisible);
   await move(p[to]);s=await state();assert.ok(s.ghost,JSON.stringify({text,from,to,s}));
   assert.equal(s.text,before.text);assert.equal(s.history,before.history);assert.equal(s.revision,before.revision);
   assert.notDeepEqual(s.root,before.root);
   if(edge){
    assert.equal(s.contact,edge);const incoming=s.ink.find(n=>n.text==='a');
    closeTo(incoming[edge],p[to].x);
   }else if(text.startsWith('12345')){
    const digits=s.ink.filter(n=>/\d/.test(n.text)),left=Math.min(...digits.map(n=>n.left)),right=Math.max(...digits.map(n=>n.right));
    closeTo((left+right)/2,p[to].x);
   }else closeTo(s.ink.find(n=>n.text==='x').x,p[to].x);
   await move(p[to]);assert.ok((await state()).ghost);
   // Return to the *original* source while the visual field is displaced.
   await move(p[from]);s=await state();assert.ok(!s.ghost&&s.heldVisible&&s.heldText);
   assert.deepEqual(s.root,before.root);assert.equal(s.history,before.history);
   await move(p[to]);assert.ok((await state()).ghost);
   await release();s=await state();assert.equal(s.text,expected);assert.equal(s.history,before.history+1);assert.deepEqual(s.root,before.root);assert.equal(s.heldText,'');assert.equal(s.ghost,false);
   await page.keyboard.press('Control+z');assert.equal((await state()).text,before.text);
   await page.keyboard.press('Control+y');assert.equal((await state()).text,expected);
  }
  // An operator inside a group cannot target the group.
  await open('a(12+b)');let p=await points(),before=await state();await press(p[0]);await move(p[4]);
  assert.equal((await state()).ghost,false);await release();assert.equal((await state()).text,before.text);
  await press(p[0]);await move(p[1]);assert.ok((await state()).ghost);await release();assert.equal((await state()).text,'a*12+ab');
  // Selected group can be held as a whole; unselected fence still resizes.
  await open('(a+b)+x');await page.evaluate(()=>Dotchin.fields[0].select(0,5));p=await points();before=await state();
  await press(p[1]);assert.equal((await state()).heldText,'(a+b)');await move(p[6]);assert.ok((await state()).ghost);
  await page.keyboard.press('Escape');await release();assert.equal((await state()).text,before.text);assert.deepEqual((await state()).root,before.root);
  await press(p[1]);await move(p[6]);await release();assert.equal((await state()).text,'x+(a+b)');
  // Select a scalar, not the unit. The unit stays owned by the quantity.
  await open('12см+3кг',standaloneUrl);
  await page.evaluate(()=>Dotchin.fields[0].select(0,2));
  assert.ok(await page.locator('[data-selection-action="group"]').isEnabled());
  await page.locator('[data-selection-action="group"]').click();assert.equal((await state()).text,'(12)см+3кг');
  await page.keyboard.press('Control+z');p=await points();before=await state();
  await press(p[1]);assert.equal((await state()).heldText,'12');await move(p[5]);assert.ok((await state()).ghost);
  await release();assert.equal((await state()).text,'3см+12кг');
  assert.deepEqual(errors,[]);
  console.log('PASS: structural holds, cursor-anchored unequal swaps, group fence targeting, cancel, undo/redo, scalar selection, standalone');
 }finally{await close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
