'use strict';
const assert=require('node:assert/strict');
const {startBrowser}=require('./browser-harness.cjs');
(async()=>{
 const {browser,url,standaloneUrl,close}=await startBrowser();
 try{
  const page=await browser.newPage({viewport:{width:1080,height:800},reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const open=async(text,target=url)=>{
    await page.goto(target);await page.waitForFunction(()=>window.Dotchin?.fields.length===1);
    await page.keyboard.insertText(text);await page.waitForTimeout(70);
  };
  const state=()=>page.evaluate(()=>{
    const f=Dotchin.fields[0],v=f.editor.view(),c=f.column,t=f.formula.querySelector('.column-arithmetic');
    return {text:v.text,revision:v.revision,history:f.editor.history.length,anchor:f.anchor,head:f.head,
      mode:!!c,cursor:c?.cursor,index:c?.index,marks:c?[...c.marks]:[],input:document.activeElement===f.input,
      cells:c?[...c.cells]:[],caretRole:f.caret.dataset.role,caretHidden:f.caret.hidden,
      rejected:c?.rejected,operator:t?.querySelector('[data-column-close]')?.textContent,
      localRows:t?.querySelectorAll('.column-operand').length,resultLine:!!t?.querySelector('.column-result')};
  });
  const clickOp=async(i=0,move=false)=>{
    const id=await page.evaluate(i=>Dotchin.fields[0].editor.view().map.filter(m=>m.role==='operator'&&['+','-','−','*',':'].includes(m.char))[i]?.id,i);
    const l=page.locator('[data-unit="glyph:'+id+'"]');const box=await l.boundingBox();
    assert.ok(box,'operator visible');const x=box.x+box.width/2,y=box.y+box.height/2;
    if(move){await page.mouse.move(x,y);await page.mouse.down({button:'right'});await page.mouse.move(x+8,y);await page.mouse.up({button:'right'});return;}
    await page.mouse.click(x,y,{button:'right'});await page.waitForTimeout(40);await page.mouse.click(x,y,{button:'right'});
  };
  const type=async(s)=>{for(const c of s)await page.keyboard.press(c==='-'?'Minus':c);};
  await open('x+(247+386)-8');
  const before=await state();
  await clickOp(1);let s=await state();
  assert.ok(s.mode&&s.localRows===2&&s.resultLine&&!s.caretHidden&&s.caretRole==='column-result'&&s.input,JSON.stringify(s));
  assert.equal(s.text,before.text);assert.equal(s.revision,before.revision);assert.equal(s.history,before.history);
  const geometry=await page.evaluate(()=>{
    const f=Dotchin.fields[0],table=f.formula.querySelector('[data-column-owner]'),r=n=>{const b=n.getBoundingClientRect();return {top:b.top,bottom:b.bottom,height:b.height,left:b.left,right:b.right};};
    const operands=[...table.querySelectorAll('.column-operand')].map(r),result=r(table.querySelector('.column-result')),caret=r(f.caret),box=r(table);
    const fences=f.enclosureInk.filter(x=>x.svg.dataset.enclosurePart==='fence').map(x=>r(x.svg));
    return {operands,result,caret,box,fences};
  });
  assert.ok(geometry.result.height>=geometry.operands[0].height*.8,JSON.stringify(geometry));
  assert.ok(geometry.operands[0].bottom<=geometry.operands[1].top+.5,JSON.stringify(geometry));
  assert.ok(geometry.caret.top>=geometry.result.top-1&&geometry.caret.bottom<=geometry.box.bottom+1,JSON.stringify(geometry));
  assert.ok(geometry.fences.length===2&&geometry.fences.every(r=>r.bottom>=geometry.result.bottom-2),JSON.stringify(geometry));
  await page.screenshot({path:'/tmp/dotchin-column.png'});
  const carry=page.locator('[data-column-carry="1"]');
  await carry.click();s=await state();assert.deepEqual(s.marks,[[1,1]]);
  await page.keyboard.press('9');s=await state();assert.equal(s.index,0);assert.equal(s.rejected,'9');assert.equal(s.text,before.text);
  await page.keyboard.press('3');s=await state();assert.equal(s.index,1);assert.equal(s.cursor,2);assert.equal(s.text,before.text);
  await page.keyboard.press('Backspace');assert.equal((await state()).index,0);
  await page.keyboard.press('a');assert.equal((await state()).index,0);
  await page.keyboard.press('Control+z');assert.equal((await state()).history,before.history);
  await page.evaluate(()=>{const f=Dotchin.fields[0];f.act({type:'INSERT',text:'9'});f.select(0,0);});
  assert.equal((await state()).text,before.text);
  await type('336');s=await state();assert.equal(s.mode,false);assert.equal(s.text,'x+(633)-8');assert.equal(s.history,before.history+1);
  await page.keyboard.press('Control+z');assert.equal((await state()).text,before.text);
  await page.keyboard.press('Control+y');assert.equal((await state()).text,'x+(633)-8');
  await open('x+12+34+56-y');
  await page.evaluate(()=>Dotchin.fields[0].select(2,10));
  await clickOp(2);s=await state();assert.ok(s.mode&&s.localRows===3);await type('201');assert.equal((await state()).text,'x+102-y');
  await open('2-7');
  await clickOp();assert.ok((await state()).mode);await page.locator('[data-column-carry="0"]').click();assert.deepEqual((await state()).marks,[[0,-1]]);
  await type('5');assert.equal((await state()).mode,true);await type('-');assert.equal((await state()).text,'(-5)');
  await open('0,(12)+0,(3)');
  await clickOp();assert.ok((await state()).mode);await type('540');assert.equal((await state()).text,'0,(45)');
  await open('1,25+0,75',standaloneUrl);
  await clickOp();assert.ok((await state()).mode);await type('002');assert.equal((await state()).text,'2');
  await open('247+386');await clickOp();await type('3');
  const op=page.locator('[data-column-close]');await op.click({button:'right'});await op.click({button:'right'});
  s=await state();assert.equal(s.mode,false);assert.equal(s.text,'247+386');assert.equal(s.history,1);
  await clickOp();await page.keyboard.press('Escape');assert.equal((await state()).mode,false);
  await open('x-2+3');await clickOp(1);assert.equal((await state()).mode,false);
  await open('2+(-3)');await clickOp();assert.equal((await state()).mode,false);
  await open('1+2');await clickOp(0,true);assert.equal((await state()).mode,false);
  await open('12*34');await clickOp();assert.ok((await state()).mode,JSON.stringify(errors));
  await page.locator('[data-column-carry="1"]').click();await type('7');assert.deepEqual((await state()).marks,[[1,'7']]);
  await page.keyboard.press('ArrowLeft');await type('63');assert.deepEqual((await state()).marks,[]);
  await type('84804');assert.equal((await state()).text,'408');
  await page.keyboard.press('Control+z');assert.equal((await state()).text,'12*34');
  await open('1:6',standaloneUrl);await clickOp();await type('0011646');
  await page.locator('[data-column-carry]').first().click();await type('5');
  assert.deepEqual((await state()).marks,[[0,'5']]);await type('63');assert.deepEqual((await state()).marks,[]);
  await type('4');assert.equal((await state()).text,'0,1(6)');
  await open('12/3');
  const bar=await page.evaluate(()=>{const r=Dotchin.fields[0].enclosureInk.find(o=>o.svg.dataset.enclosurePart==='fraction-bar').svg.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]});
  for(let i=0;i<2;i++)await page.mouse.click(...bar,{button:'right'});
  assert.ok((await state()).mode,JSON.stringify(errors));await type('4210');assert.equal((await state()).text,'4');
  console.log('PASS: multiplication, division, reversed partial order, notes, repeating result, fraction bar');
  assert.deepEqual(errors,[]);
  console.log('PASS: right-click gestures, inline column geometry, RTL caret and rejection, carry/borrow, lock, cancel, atomic undo, chain, negative, decimal and periodic, standalone');
 }finally{await close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
