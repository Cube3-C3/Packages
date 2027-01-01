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
    await page.mouse.click(x,y,{button:'right'});
  };
  const type=async(s)=>{for(const c of s)await page.keyboard.press(c==='-'?'Minus':c);};
  await open('156:12',standaloneUrl);await clickOp();
  const manual=()=>page.evaluate(()=>{
    const f=Dotchin.fields[0],w=f.column,n=f.formula.querySelector('.column-current');
    return {phase:w?.phase,q:w?.q,rows:w?.rows?.map(r=>r.text),manual:w?.manual,
      bg:n&&getComputedStyle(n).backgroundColor,visible:!f.caret.hidden,feedback:f.root.querySelector('.column-feedback').textContent};
  });
  assert.equal((await manual()).manual,true);
  await type('1-21=3');await page.keyboard.press('ArrowLeft');assert.equal((await manual()).phase,'down');
  await type('6');assert.equal((await manual()).phase,'quotient');assert.deepEqual((await manual()).rows,['12','36']);
  assert.equal((await manual()).bg,'rgba(0, 0, 0, 0)');
  assert.ok((await manual()).visible);
  const widths=await page.locator('.column-operand .column-digit').evaluateAll(ns=>ns.slice(0,3).map(n=>n.getBoundingClientRect().x));
  assert.ok(Math.abs(widths[2]-2*widths[1]+widths[0])<1&&widths[1]-widths[0]<26,JSON.stringify(widths));
  await type('3');assert.equal((await state()).text,'13');
  await page.keyboard.press('Control+z');assert.equal((await state()).text,'156:12');
  await open('1:6');await clickOp();await page.keyboard.type('0,1(6)');
  assert.equal((await state()).text,'0,1(6)');
  await open('12*34');await clickOp();await type('99');await page.locator('[data-column-carry]').first().click();await type('7');
  await page.keyboard.type('+');assert.equal((await state()).marks.length,1);await type('4');assert.equal((await state()).marks.length,0);
  await page.keyboard.type('=904');await page.keyboard.press('Enter');assert.equal((await manual()).feedback,'Ответ неверен');assert.equal((await manual()).bg,'rgba(0, 0, 0, 0)');
  assert.equal((await state()).text,'12*34');for(let i=0;i<3;i++)await page.keyboard.press('Backspace');
  await type('804');assert.equal((await state()).text,'408');
  await open('12,3*0,45');await clickOp();
  const commas=await page.locator('.column-operand .column-separator').evaluateAll(ns=>ns.map(n=>n.getBoundingClientRect().x));
  assert.equal(commas.length,2);assert.ok(Math.abs(commas[0]-commas[1])<1);
  await page.keyboard.type('516+294=535,');
  const written=await page.locator('.column-result').last().evaluate(n=>[...n.querySelectorAll('mtd:not(.column-empty)')].map(t=>[t.textContent,getComputedStyle(t).color]));
  assert.equal(written.map(([v])=>v).join(''),',535');assert.ok(written.every(([,color])=>color==='rgb(255, 255, 255)'));
  await type('5');assert.equal((await state()).text,'5,535');
  await open('1,2*0,3');await clickOp();await page.keyboard.type('63=63,0');assert.equal((await state()).text,'0,36');
  await open('8-8');await clickOp();await type('9');await page.mouse.click(4,4);assert.equal((await state()).mode,false);assert.equal((await state()).text,'8-8');
  const key=k=>page.keyboard.press(k);
  const nav=()=>page.evaluate(()=>{
    const w=Dotchin.fields[0].column;
    return {i:w?.edit?.i,pos:w?.edit?.pos??w?.pos,nav:w?.nav,q:w?.q,rows:w?.rows?.map(r=>r.text),shift:w?.shift,answer:w?.plan.replacement};
  });
  await open('12+34');await clickOp();await type('6');
  await key('ArrowUp');assert.equal((await nav()).i,1);
  await key('ArrowUp');assert.equal((await nav()).i,0);
  await key('ArrowRight');await key('ArrowRight');await key('Backspace');await type('3');
  await key('ArrowDown');await key('ArrowDown');assert.equal((await nav()).answer,'47');
  assert.deepEqual((await nav()).rows,['6']);assert.equal((await state()).text,'12+34');
  await key('Backspace');await page.keyboard.type('74');assert.equal((await state()).text,'47');
  await key('Control+z');assert.equal((await state()).text,'12+34');
  await open('156:12');await clickOp();await key('ArrowUp');assert.equal((await nav()).i,1);
  await key('ArrowLeft');assert.equal((await nav()).i,0);assert.equal((await nav()).pos,3);
  await key('ArrowRight');assert.equal((await nav()).i,1);await key('ArrowDown');
  await type('1-21=3');await key('ArrowRight');await key('ArrowRight');
  assert.equal((await nav()).nav,'q');await key('ArrowRight');assert.equal((await nav()).pos,1);
  await type('3');assert.equal((await state()).text,'13');
  await open('-(2+3)');await clickOp(1);await type('5');assert.equal((await state()).text,'-5');
  await open('12*34');await clickOp();await page.keyboard.type('84+63=80');await key('ArrowUp');
  assert.equal((await nav()).nav,'r1');await key('ArrowDown');await type('4');assert.equal((await state()).text,'408');
  await open('12*34');await clickOp();await page.keyboard.type('80+9');
  await key('ArrowUp');await key('ArrowLeft');await type('4');assert.equal((await state()).text,'408');
  for(const [expr,keys,want] of [['234*12','8082','2808'],['156:12','13','13'],['12*34','6-804','408'],['234*10','432','2340']]){
    await open(expr,standaloneUrl);await clickOp();
    if(expr==='234*10')await key('ArrowLeft');
    await type(keys);assert.equal((await state()).text,want);assert.equal((await state()).mode,false);
    await key('Control+z');assert.equal((await state()).text,expr);
    await key('Control+y');assert.equal((await state()).text,want);
  }
  await page.emulateMedia({reducedMotion:'no-preference'});
  for(const [text,kind] of [['12+34','stack'],['156:12','division'],['12/3','fraction']]){
    await open(text,standaloneUrl);await page.waitForTimeout(250);
    const start=await page.evaluate(()=>{
      const f=Dotchin.fields[0];f.openColumn(f.editor.view().map.find(t=>t.role==='operator').id);
      return [f.root.querySelector('.column-flight')?.dataset.flight,f.root.querySelectorAll('.column-stroke').length];
    });
    assert.ok(start[0]===kind&&start[1]>0,JSON.stringify({kind,start,errors}));
    await page.waitForTimeout(330);assert.equal(await page.locator('.column-flight,.column-stroke').count(),0);
    await key('Escape');
  }
  await open('1,2:0,04');await clickOp();await page.waitForTimeout(320);
  const comma=await page.locator('[data-point="right"]').boundingBox();
  await page.mouse.move(comma.x+comma.width/2,comma.y+comma.height/2);await page.mouse.down();
  await page.mouse.move(comma.x+135,comma.y+4,{steps:4});assert.equal((await nav()).shift,2);
  await page.mouse.up();assert.equal(await page.locator('[data-point]').count(),0);
  await key('Backspace');assert.equal((await nav()).shift,0);
  await page.emulateMedia({reducedMotion:'reduce'});
  console.log('PASS: operand edits, linked arrows, unary result, row navigation, operand flights, rule drawing and bounded decimal drag');
  await open('x+(247+386)-8');
  const before=await state();
  await clickOp(1);await page.locator('.column-control').click();assert.ok(!(await manual()).manual);
  console.log('PASS: manual division cycle, compact geometry, periods, manual commas, marks, final check, undo, blur, toggle');
  let s=await state();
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
  await type('336');s=await state();assert.equal(s.mode,false);assert.equal(s.text,'x+633-8');assert.equal(s.history,before.history+1);
  await page.keyboard.press('Control+z');assert.equal((await state()).text,before.text);
  await page.keyboard.press('Control+y');assert.equal((await state()).text,'x+633-8');
  await open('x+12+34+56-y');
  await page.evaluate(()=>Dotchin.fields[0].select(2,10));
  await clickOp(2);s=await state();assert.ok(s.mode&&s.localRows===3);await type('201');assert.equal((await state()).text,'x+102-y');
  await open('2-7');await clickOp();assert.equal((await state()).mode,false);
  await open('7-2');
  await clickOp();assert.ok((await state()).mode);await page.locator('[data-column-carry="0"]').click();assert.deepEqual((await state()).marks,[[0,-1]]);
  await type('5');assert.equal((await state()).text,'5');
  await open('0,(12)+0,(3)');
  await clickOp();assert.ok((await state()).mode);await type('540');assert.equal((await state()).text,'0,(45)');
  await open('1,25+0,75',standaloneUrl);
  await clickOp();assert.ok((await state()).mode);await type('002');assert.equal((await state()).text,'2');
  await open('247+386');await clickOp();await type('3');
  const op=page.locator('[data-column-close]');await op.dblclick({button:'right'});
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
  await open('12*34');await clickOp();await type('84');
  await key('ArrowUp');assert.ok(await page.evaluate(()=>!!Dotchin.fields[0].column.inspect));
  await key('ArrowUp');assert.equal((await nav()).i,1);
  await key('ArrowRight');await key('ArrowRight');await key('Backspace');await type('5');await key('Enter');
  assert.equal((await nav()).answer,'420');assert.equal((await state()).index,0);
  await type('0663024');assert.equal((await state()).text,'420');
  await key('Control+z');assert.equal((await state()).text,'12*34');
  await open('7-2');await clickOp();await key('ArrowUp');await key('ArrowRight');await key('Backspace');await type('9');
  await key('Enter');assert.equal((await nav()).i,1);assert.equal((await state()).text,'7-2');
  await key('Escape');await type('5');assert.equal((await state()).text,'5');
  console.log('PASS: guided row traversal, revised multiplication, invalid operand rollback');
  await open('1:6',standaloneUrl);await clickOp();await type('0011646');
  await page.locator('[data-column-carry]').first().click();await type('5');
  assert.deepEqual((await state()).marks,[[0,'5']]);await type('63');assert.deepEqual((await state()).marks,[]);
  await type('4');assert.equal((await state()).text,'0,1(6)');
  await open('12/3');
  const bar=await page.evaluate(()=>{const r=Dotchin.fields[0].enclosureInk.find(o=>o.svg.dataset.enclosurePart==='fraction-bar').svg.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]});
  await page.mouse.click(...bar,{button:'right'});
  assert.ok((await state()).mode,JSON.stringify(errors));await type('4210');assert.equal((await state()).text,'4');
  console.log('PASS: multiplication, division, reversed partial order, notes, repeating result, fraction bar');
  assert.deepEqual(errors,[]);
  console.log('PASS: right-click gestures, inline column geometry, RTL caret and rejection, carry/borrow, lock, cancel, atomic undo, chain, negative exclusion, decimal and periodic, standalone');
 }finally{await close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
