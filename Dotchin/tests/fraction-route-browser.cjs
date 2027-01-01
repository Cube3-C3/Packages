'use strict';
const assert=require('node:assert/strict');
const {startBrowser}=require('./browser-harness.cjs');
(async()=>{const {browser,url,close}=await startBrowser();try{
 const page=await browser.newPage({reducedMotion:'reduce'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const open=async text=>{await page.goto(url);await page.waitForFunction(()=>window.Dotchin?.fields.length===1);for(const char of text)await page.keyboard.insertText(char);};
 const state=()=>page.evaluate(()=>{const f=Dotchin.fields[0],v=f.editor.view();return {text:v.text,edge:v.fractionAddress?.edge,position:v.caret,rendered:f.caret.dataset.fractionEdge};});
 const focus=async edge=>page.evaluate(edge=>{const f=Dotchin.fields[0],a=f.editor.view().fractionRoute.points.find(q=>q.edge===edge);f.act({type:'FRACTION_FOCUS',key:a.key});},edge);
 await open('1/2');await focus('before');for(const edge of ['numerator-start','numerator-end','denominator-start','denominator-end','after']){await page.keyboard.press('ArrowRight');const s=await state();assert.equal(s.edge,edge);assert.equal(s.rendered,edge);}
 for(const edge of ['denominator-end','denominator-start','numerator-end','numerator-start','before']){await page.keyboard.press('ArrowLeft');assert.equal((await state()).edge,edge);}
 await focus('after');await page.keyboard.press('Backspace');assert.equal((await state()).edge,'denominator-end');assert.equal((await state()).text,'((1)/(2))');
 await focus('denominator-start');await page.keyboard.press('Backspace');assert.equal((await state()).text,'12');await page.keyboard.press('Control+z');assert.equal((await state()).text,'((1)/(2))');
 await open('1/2');for(const expected of ['((1)/(2))','((1)/())','1','']){await page.keyboard.press('Backspace');assert.equal((await state()).text,expected);}
 await open('1/2');await focus('before');for(const expected of ['((1)/(2))','(()/(2))','2','']){await page.keyboard.press('Delete');assert.equal((await state()).text,expected);}
 await open('1/2/3');assert.equal((await state()).edge,'after');for(let i=0;i<7;i++)await page.keyboard.press('Backspace');assert.equal((await state()).text,'');
 // An inner fraction's external address is still inside the parent lane.
 await open('1/2/3');
 await page.evaluate(()=>{const f=Dotchin.fields[0],a=f.editor.view().fractionRoute.points.filter(q=>q.edge==='after').sort((a,b)=>(a.right-a.left)-(b.right-b.left))[0];f.act({type:'FRACTION_FOCUS',key:a.key});});
 await page.keyboard.insertText('+');assert.equal((await state()).text,'((((1)/(2))+)/(3))');assert.equal((await state()).position,12);
 await page.keyboard.insertText('7');assert.equal((await state()).text,'((((1)/(2))+7)/(3))');
 await open('1/2/3');
 await page.evaluate(()=>{const f=Dotchin.fields[0],a=f.editor.view().fractionRoute.points.filter(q=>q.edge==='after').sort((a,b)=>(a.right-a.left)-(b.right-b.left))[0];f.act({type:'FRACTION_FOCUS',key:a.key});});
 for(const c of '+-7')await page.keyboard.insertText(c);
 assert.equal((await state()).text,'((((1)/(2))+(-7))/(3))');
 await open('1/2');await focus('numerator-end');await page.keyboard.insertText('3');assert.equal((await state()).text,'((13)/(2))');
 await open('2/3');await focus('before');await page.keyboard.insertText('1');assert.equal((await state()).text,'(1+((2)/(3)))');await page.keyboard.insertText('/');assert.equal((await state()).text,'((((1)/(2)))/(3))');assert.equal((await state()).edge,'denominator-start');
 await open('(2/3)');await page.keyboard.press('Home');await page.keyboard.insertText('1');await page.keyboard.insertText('/');assert.equal((await state()).text,'((1)/((((2)/(3)))))');
 await open('2/3');await focus('before');for(const char of '-12')await page.keyboard.insertText(char);assert.equal((await state()).text,'-(12+((2)/(3)))');assert.equal(await page.locator('[data-mixed-join]').count(),1);
 await open('2/3');await focus('before');for(const char of '1.2')await page.keyboard.insertText(char);assert.equal((await state()).text,'1.2*((2)/(3))');assert.equal(await page.locator('[data-mixed-join]').count(),0);
 await open('2/3');await focus('before');for(const char of '-12')await page.keyboard.insertText(char);
 await page.keyboard.press('Home');await page.keyboard.press('ArrowRight');assert.equal((await state()).position,2);
 await focus('denominator-end');await page.keyboard.press('ArrowRight');assert.equal((await state()).position,15);assert.equal((await state()).edge,'after');
 await page.keyboard.insertText('+');await page.keyboard.insertText('4');assert.equal((await state()).text,'-(12+((2)/(3)))+4');
 await open('1/2^3');const visible=await page.evaluate(()=>Dotchin.fields[0].formula.querySelectorAll('[data-fence]:not(.zone-fence)').length);assert.equal(visible,2);
 await open('1/(2/3)');assert.equal((await state()).text,'((1)/((((2)/(3)))))');
 await open('1/(2/3/4)');assert.equal((await state()).text,'((1)/((((((2)/(3)))/(4)))))');
 // Empty scripts are removed without deleting their base.
 await open('x');await page.keyboard.press('ArrowUp');await page.keyboard.insertText('2');
 for(const expected of ['x^','x']){await page.keyboard.press('Backspace');assert.equal((await state()).text,expected);}
 await page.keyboard.press('Control+z');assert.equal((await state()).text,'x^');
 await open('x');await page.keyboard.press('ArrowDown');for(const c of 'i,j')await page.keyboard.insertText(c);
 assert.equal((await state()).text,'x_[i,j]');
 assert.equal(await page.locator('msub [data-fence]:not(.zone-fence)').count(),0);
 assert.equal(await page.locator('msub [data-fence].zone-fence').count(),2);
 for(const expected of ['x_[i,]','x_[i]','x_[]','x']){await page.keyboard.press('Backspace');assert.equal((await state()).text,expected);}
 await open('sin(3)');await page.keyboard.press('ArrowUp');await page.keyboard.insertText('2');
 assert.equal((await state()).text,'sin^2(3)');await page.keyboard.press('Backspace');assert.equal((await state()).text,'sin^(3)');await page.keyboard.press('Backspace');assert.equal((await state()).text,'sin(3)');
 await open('0.1(23)');assert.equal((await state()).text,'0.1(23)');
 assert.equal(await page.locator('mover').count(),0);
 assert.equal(await page.locator('[data-fence]:not(.zone-fence)').count(),2);
 await open('x_{i,j}');assert.equal((await state()).text,'x_{i,j}');assert.equal(await page.locator('msub [data-fence]:not(.zone-fence)').count(),0);
 // Registered root: a degree is its optional second argument, not a power.
 const role=()=>page.evaluate(()=>Dotchin.fields[0].caret.dataset.role);
 await open('root8');assert.equal((await state()).text,'root(8)');assert.equal(await page.locator('mroot').count(),1);
 await page.keyboard.press('ArrowUp');assert.equal(await role(),'exponent');assert.equal((await state()).text,'root(8)');
 await page.keyboard.press('ArrowUp');assert.equal(await role(),'degree');assert.equal(await page.locator('[data-default-degree]').count(),1);
 await page.keyboard.insertText('3');assert.equal((await state()).text,'root(8;3)');assert.equal(await page.locator('mroot').count(),1);
 await page.keyboard.press('Backspace');assert.equal((await state()).text,'root(8)');assert.equal(await page.locator('[data-default-degree]').count(),1);
 await page.keyboard.press('ArrowDown');await page.keyboard.insertText(')');assert.equal((await state()).text,'root(8)');
 await page.keyboard.press('ArrowUp');assert.equal(await role(),'exponent');await page.keyboard.insertText('3');
 assert.equal((await state()).text,'root(8)^3');assert.equal(await page.locator('msup mroot').count(),1);
 for(const expected of ['root(8)^','root(8)']){await page.keyboard.press('Backspace');assert.equal((await state()).text,expected);}
 await open('rootx');await page.keyboard.press('ArrowUp');assert.equal(await role(),'exponent');
 await page.keyboard.insertText('2');assert.equal((await state()).text,'root(x^2)');assert.equal(await page.locator('mroot msup').count(),1);
 await page.keyboard.press('ArrowUp');await page.keyboard.insertText('3');assert.equal((await state()).text,'root(x^2^3)');
 await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');assert.equal(await role(),'argument');
 await open('rootx');await page.keyboard.press('ArrowUp');await page.keyboard.press('ArrowUp');await page.keyboard.insertText('3');
 assert.equal((await state()).text,'root(x;3)');assert.equal(await page.locator('mroot').count(),1);
 await open('root');await page.keyboard.press('ArrowUp');await page.keyboard.insertText('3');assert.equal((await state()).text,'root(;3)');
 await page.keyboard.press('ArrowDown');await page.keyboard.insertText('8');assert.equal((await state()).text,'root(8;3)');
 assert.equal(await page.locator('mroot').count(),1);await page.keyboard.insertText(')');await page.keyboard.press('ArrowUp');await page.keyboard.insertText('2');
 assert.equal((await state()).text,'root(8;3)^2');assert.equal(await page.locator('msup mroot').count(),1);
 // Authored underscore enters the same protected lower track as ArrowDown.
 await open('x_ij');assert.equal((await state()).text,'x_[ij]');assert.equal(await role(),'indices');
 assert.equal(await page.locator('.choices,[data-choose]').count(),0);
 await page.keyboard.insertText('+');assert.equal((await state()).text,'x_[ij]+');await open('x_ij');
 await page.keyboard.insertText('k');assert.equal((await state()).text,'x_[ijk]');
 await page.keyboard.press('ArrowUp');await page.keyboard.insertText('a');assert.equal((await state()).text,'x_[ijk]a');
 await open('x_1,2');assert.equal((await state()).text,'x_[1,2]');assert.equal(await page.locator('.choices,[data-choose]').count(),0);
 await open('x_i');for(const expected of ['x_[]','x']){await page.keyboard.press('Backspace');assert.equal((await state()).text,expected);}
 await open('x_i');await page.keyboard.press('ArrowUp');await page.keyboard.press('ArrowUp');await page.keyboard.insertText('2');assert.equal((await state()).text,'x_[i]^2');
 // Radical geometry follows the same nominal register as fences.
 const rootHeight=async()=>page.locator('.enclosure-ink[data-enclosure-part="root-hook"]').first().evaluate(n=>n.getBoundingClientRect().height);
 const heights=[];
 for(const expression of ['root(1)','root(g)','root(x)','root(8;3)','sqrt(8)','√8']){
   await open(expression);assert.equal(await page.locator('.enclosure-ink[data-enclosure-part="root-hook"]').count(),1);
   heights.push(await rootHeight());
 }
 assert.ok(Math.max(...heights)-Math.min(...heights)<0.6,'radical height depends on glyph or degree: '+heights);
 await open('(8)');const fenceHeight=await page.locator('.enclosure-ink[data-enclosure-part="fence"]').first().evaluate(n=>n.getBoundingClientRect().height);
 await open('root(8)');const font=await page.locator('.enclosure-root').evaluate(n=>parseFloat(getComputedStyle(n).fontSize));
 assert.ok(Math.abs((await rootHeight())-fenceHeight-font*.10)<0.6,'root roof clearance');
 const plainHeight=await rootHeight();
 await open('root(1/2)');assert.ok((await rootHeight())>plainHeight,'fraction must expand radical');
 await open('root(x^2)');assert.ok((await rootHeight())>plainHeight,'power must expand radical');
 await open('root(root(8))');const nested=await page.locator('.enclosure-ink[data-enclosure-part="root-hook"]').evaluateAll(ns=>ns.map(n=>n.getBoundingClientRect().height));
 assert.equal(nested.length,2);assert.ok(Math.max(...nested)>Math.min(...nested),'nested radical must expand');
 // A fractional root degree has the same upper axis as an ordinary degree.
 const degreeGeometry=()=>page.evaluate(()=>{
   const root=Dotchin.fields[0].formula.querySelector('mroot'),d=root.lastElementChild,frac=d.querySelector('mfrac')||(d.localName==='mfrac'?d:null);
   const r=n=>n.getBoundingClientRect(),hook=Dotchin.fields[0].formula.querySelector('[data-enclosure-part="root-hook"]');
   const a=frac?(r(frac.firstElementChild).bottom+r(frac.lastElementChild).top)/2:(r(d).top+r(d).bottom)/2;
   return {relative:a-r(hook).top,height:r(hook).height};
 });
 await open('root');await page.keyboard.press('ArrowUp');await page.keyboard.insertText('3');const simpleDegree=await degreeGeometry();
 await page.keyboard.press('ArrowRight');assert.equal(await role(),'argument');assert.equal((await state()).position,5);
 await page.keyboard.insertText('x');await page.keyboard.insertText(')');assert.equal((await state()).text,'root(x;3)');assert.equal((await state()).position,9);
 await open('root');await page.keyboard.press('ArrowUp');for(const ch of '1/2')await page.keyboard.insertText(ch);
 const fractionDegree=await degreeGeometry();assert.ok(Math.abs(simpleDegree.relative-fractionDegree.relative)<1.5,JSON.stringify({simpleDegree,fractionDegree}));
 assert.ok(Math.abs(simpleDegree.height-fractionDegree.height)<.6);
 await page.keyboard.press('ArrowRight');assert.equal(await role(),'argument');assert.equal((await state()).position,5);
 await page.keyboard.insertText('x');await page.keyboard.insertText(')');assert.equal((await state()).text,'root(x;((1)/(2)))');assert.equal((await state()).position,17);
 await open('rootx');await page.keyboard.press('ArrowUp');await page.keyboard.press('ArrowUp');for(const ch of '1/2')await page.keyboard.insertText(ch);
 await page.keyboard.press('ArrowRight');assert.equal((await state()).position,17);await page.keyboard.insertText('+');await page.keyboard.insertText('2');assert.equal((await state()).text,'root(x;((1)/(2)))+2');
 await open('rootx');await page.keyboard.press('ArrowUp');await page.keyboard.press('ArrowUp');for(const ch of '1/2)')await page.keyboard.insertText(ch);
 assert.equal((await state()).text,'root(x;((1)/(2)))');assert.equal((await state()).position,17);
 // Stable default degree: no second horizontal address, no authored digit.
 await open('root(x)');assert.equal(await page.locator('[data-default-degree]').count(),1);
 await page.keyboard.press('Home');await page.keyboard.press('ArrowUp');assert.equal(await role(),'degree');
 await page.keyboard.insertText('2');assert.equal((await state()).text,'root(x;2)');assert.equal(await page.locator('[data-default-degree]').count(),0);
 await page.keyboard.press('Backspace');assert.equal((await state()).text,'root(x)');assert.equal(await page.locator('[data-default-degree]').count(),1);
 await page.keyboard.press('ArrowDown');assert.equal((await state()).position,0);
 await page.keyboard.press('ArrowRight');assert.equal((await state()).position,5);
 const leftCaret=await page.evaluate(()=>{const f=Dotchin.fields[0],root=f.formula.querySelector('mroot'),body=root.firstElementChild.firstElementChild.firstElementChild;return {caret:f.caret.getBoundingClientRect().left,body:body.getBoundingClientRect().left};});
 assert.ok(Math.abs(leftCaret.caret-leftCaret.body)<4,JSON.stringify(leftCaret));
 await page.keyboard.press('ArrowLeft');assert.equal((await state()).position,0);
 await open('root(x;3)');await page.keyboard.press('ArrowLeft');assert.equal((await state()).position,6);
 await page.keyboard.press('ArrowRight');assert.equal((await state()).position,9);
 await page.keyboard.press('Home');await page.keyboard.press('ArrowRight');await page.keyboard.press('Backspace');
 assert.equal((await state()).text,'(x;3)');await page.keyboard.press('Control+z');assert.equal((await state()).text,'root(x;3)');
 await open('sqrt(x)');assert.equal(await page.locator('[data-default-degree]').count(),1);
 await page.keyboard.press('Home');await page.keyboard.press('ArrowUp');assert.equal(await role(),'degree');await page.keyboard.insertText('3');assert.equal((await state()).text,'sqrt(x;3)');
 await open('√x');assert.equal(await page.locator('[data-default-degree]').count(),1);
 await page.keyboard.press('Home');await page.keyboard.press('ArrowUp');assert.equal(await role(),'degree');await page.keyboard.insertText('3');assert.equal((await state()).text,'root(x;3)');
 await open('√x');
 for(const key of ['ArrowLeft','ArrowUp','ArrowUp'])await page.keyboard.press(key);
 assert.equal(await role(),'degree');
 await page.keyboard.insertText('3');assert.equal((await state()).text,'root(x;3)');
 await page.keyboard.press('Control+z');assert.equal((await state()).text,'√x');
 await open('√x');await page.keyboard.press('ArrowUp');await page.keyboard.insertText('2');assert.equal((await state()).text,'root(x)^2');assert.equal(await page.locator('msup mroot').count(),1);
 // A retained argument list is waiting, never a confirmed expression.
 await open('root(x;3)');await page.keyboard.press('Home');await page.keyboard.press('ArrowRight');await page.keyboard.press('Backspace');
 assert.equal((await state()).text,'(x;3)');assert.equal(await page.evaluate(()=>Dotchin.fields[0].editor.view().complete),false);
 await page.keyboard.press('Home');for(const ch of 'root')await page.keyboard.insertText(ch);
 assert.equal((await state()).text,'root(x;3)');assert.equal(await page.evaluate(()=>Dotchin.fields[0].editor.view().complete),true);
 await open('log(2;8)');await page.evaluate(()=>{const f=Dotchin.fields[0];f.act({type:'FOCUS',position:3});});await page.keyboard.press('ArrowRight');assert.equal((await state()).position,6);
 await page.keyboard.press('Backspace');assert.equal((await state()).text,'lo(2;8)');assert.equal(await page.evaluate(()=>Dotchin.fields[0].editor.view().complete),false);
 await page.keyboard.insertText('g');assert.equal((await state()).text,'log(2;8)');assert.equal(await page.evaluate(()=>Dotchin.fields[0].editor.view().complete),true);
 await open('sin(x)');await page.evaluate(()=>{const f=Dotchin.fields[0];f.act({type:'FOCUS',position:3});});await page.keyboard.press('ArrowRight');assert.equal((await state()).position,4);
 await page.keyboard.press('Backspace');assert.equal((await state()).text,'si(x)');assert.equal(await page.evaluate(()=>Dotchin.fields[0].editor.view().complete),false);await page.keyboard.insertText('n');assert.equal((await state()).text,'sin(x)');
 // Shared function tracks: argument power first, containing function next.
 await open('sin(x)');await page.keyboard.press('ArrowLeft');await page.keyboard.press('ArrowUp');await page.keyboard.insertText('2');assert.equal((await state()).text,'sin(x^2)');
 await page.keyboard.press('ArrowUp');await page.keyboard.insertText('3');assert.equal((await state()).text,'sin(x^2^3)');
 await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');assert.equal(await role(),'argument');
 await open('sin(x)');await page.keyboard.press('ArrowLeft');await page.keyboard.press('ArrowUp');await page.keyboard.press('ArrowUp');await page.keyboard.insertText('2');assert.equal((await state()).text,'sin^2(x)');
 await page.keyboard.press('ArrowDown');assert.equal((await state()).position,7);assert.equal(await role(),'argument');
 await open('log(2;8)');await page.keyboard.press('ArrowLeft');await page.keyboard.press('ArrowUp');await page.keyboard.press('ArrowUp');await page.keyboard.insertText('2');assert.equal((await state()).text,'log^2(2;8)');
 await page.keyboard.press('ArrowDown');assert.equal(await role(),'argument');
 await open('sin(x)');await page.keyboard.press('ArrowUp');await page.keyboard.insertText('2');await page.keyboard.press('ArrowRight');assert.equal((await state()).position,8);
 // Authored mixed notation: keep the actual + token and source pair, hide both in the projection.
 await open('(a+b/c)');assert.equal((await state()).text,'(a+((b)/(c)))');
 assert.equal(await page.locator('[data-authored-mixed-join]').count(),1);
 assert.equal(await page.locator('mfrac').count(),1);
 assert.equal(await page.locator('[data-fence]:not(.zone-fence)').count(),0);
 const join=await page.evaluate(()=>{const f=Dotchin.fields[0],v=f.editor.view(),p=v.map.find(t=>t.char==='+');return {id:p.id,start:p.start,end:p.end,complete:v.complete,history:f.editor.history.length};});
 assert.ok(join.complete);assert.ok(join.id);
 await page.evaluate(({start,end})=>{const f=Dotchin.fields[0];f.act({type:'REPLACE',start,end,text:'-',origin:'USER'});},join);
 assert.equal(await page.locator('[data-authored-mixed-join]').count(),0);
 await page.keyboard.press('Control+z');assert.equal(await page.locator('[data-authored-mixed-join]').count(),1);assert.equal(await page.locator('[data-fence]:not(.zone-fence)').count(),0);
 await open('a+b/c');assert.equal(await page.locator('[data-authored-mixed-join]').count(),0);
 await open('(a+b/c+d)');assert.equal(await page.locator('[data-authored-mixed-join]').count(),0);
 await open('(a+b/c)^2');assert.equal(await page.locator('[data-authored-mixed-join]').count(),1);assert.equal(await page.locator('[data-fence]:not(.zone-fence)').count(),2);
 await open('(a+(b/c))');assert.equal(await page.locator('[data-authored-mixed-join]').count(),0);
 // Pure navigation must not rebuild a settled radical or shift its arguments.
 const rootSample=()=>page.evaluate(()=>{
   const f=Dotchin.fields[0],root=f.formula.querySelector('mroot'),origin=f.formula.getBoundingClientRect();
   const pos=n=>{const r=n.getBoundingClientRect();return [r.left-origin.left,r.top-origin.top,r.width,r.height];};
   return {same:root===window.__radicalBaseline,boxes:[pos(root.firstElementChild),pos(root.lastElementChild)],text:f.editor.view().text};
 });
 for(const expression of ['root(x)','root(x;3)','root(x;1/2)','sqrt(x)','√x']){
   await open(expression);
   await page.evaluate(()=>{window.__radicalBaseline=Dotchin.fields[0].formula.querySelector('mroot');});
   const baseline=await rootSample();
   for(const key of ['Home','ArrowUp','ArrowDown','ArrowRight','ArrowLeft','End','Control+a']){
     await page.keyboard.press(key);
     const current=await rootSample();
     assert.ok(current.same,expression+' '+key+' rebuilt the radical');
     assert.equal(current.text,baseline.text);
     for(const [i,box] of current.boxes.entries())for(const [j,value] of box.entries())
       assert.ok(Math.abs(value-baseline.boxes[i][j])<.25,expression+' '+key+' shifted the radical');
   }
   const selected=await page.evaluate(()=>{
     const d=Dotchin.fields[0].formula.querySelector('mroot').lastElementChild;
     if(d.hasAttribute('data-default-degree'))return d.classList.contains('selection-symbol')&&getComputedStyle(d).opacity==='0';
     const glyphs=[...d.querySelectorAll('mi,mn,mo,mfrac')];
     return glyphs.length>0&&glyphs.every(n=>n.classList.contains('selection-symbol'));
   });
   assert.ok(selected,expression+' degree is not selected');
 }
 for(const [edge,key,value,expected] of [['numerator-end','ArrowUp','2','((x^2)/(y))'],['denominator-end','ArrowUp','3','((x)/(y^3))'],['numerator-end','ArrowDown','i','((x_[i])/(y))'],['denominator-end','ArrowDown','j','((x)/(y_[j]))']]){
   await open('x/y');await focus(edge);await page.keyboard.press(key);assert.equal(await role(),key==='ArrowUp'?'exponent':'indices');
   await page.keyboard.insertText(value);assert.equal((await state()).text,expected);
   await page.keyboard.press(key==='ArrowUp'?'ArrowDown':'ArrowUp');assert.equal(await role(),'content');
 }
 await open('1/2/3');await focus('before');assert.deepEqual(errors,[]);console.log('PASS: fraction route browser smoke');
 }finally{await close()}})().catch(e=>{console.error(e);process.exitCode=1;});
