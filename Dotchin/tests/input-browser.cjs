'use strict';

const assert = require('node:assert/strict');
const {startBrowser} = require('./browser-harness.cjs');

async function state(page, index=0) {
  return page.evaluate(index=>{
    const f=Dotchin.fields[index],v=f.editor.view();
    return {
      text:v.text,value:f.input.value,complete:v.complete,waiting:!v.complete,
      rejected:!!v.rejection,role:v.spatial?.role,edge:v.fractionAddress?.edge,
      anchor:f.anchor,head:f.head,selection:[f.input.selectionStart,f.input.selectionEnd,f.input.selectionDirection],
      history:f.editor.history.length,future:f.editor.future.length,active:f.input===document.activeElement,
      composing:f.composing,preview:f.composition.textContent,
      tokens:v.map.map(({id,char,origin})=>({id,char,origin})),fields:Dotchin.fields.length
    };
  },index);
}

async function nativeChange(page, options) {
  await page.evaluate(({start,end,text,type,before})=>{
    const {input}=Dotchin.fields[0];
    if(before){
      const event=new InputEvent('beforeinput',{inputType:type,data:text,bubbles:true,cancelable:false});
      input.dispatchEvent(event);
    }
    input.setRangeText(text,start,end,'end');
    input.dispatchEvent(new InputEvent('input',{inputType:type,data:text,bubbles:true}));
  },options);
}

(async()=>{
  const {browser,url,standaloneUrl,close}=await startBrowser();
  const context=await browser.newContext({viewport:{width:1100,height:800},reducedMotion:'reduce'});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  let checks=0;
  const check=async (name,run)=>{await run();checks++;console.log('PASS '+name);};
  const open=async target=>{
    await page.goto(target??url);
    await page.waitForFunction(()=>window.Dotchin?.fields.length===1&&Dotchin.fields[0].input===document.activeElement);
  };
  const key=name=>page.keyboard.press(name);
  const type=text=>page.keyboard.insertText(text);
  try {
    await check('keyboard and backwards selection restore their exact native range',async()=>{
      await open();
      for(const char of '12+34')await key(char==='+'?'Shift+Equal':char);
      await key('End');await key('Shift+ArrowLeft');await key('Shift+ArrowLeft');
      const before=await state(page);
      assert.equal(before.text,'12+34');
      assert.deepEqual(before.selection,[3,5,'backward']);
      await key('7');assert.equal((await state(page)).text,'12+7');
      await key('Control+z');
      const restored=await state(page);
      assert.deepEqual(restored.tokens,before.tokens);
      assert.deepEqual(restored.selection,before.selection);
      assert.deepEqual([restored.anchor,restored.head],[5,3]);
      await key('Control+Shift+z');assert.equal((await state(page)).text,'12+7');
      await key('Home');await key('Delete');assert.equal((await state(page)).text,'2+7');
      await key('Control+z');assert.deepEqual((await state(page)).selection.slice(0,2),[0,0]);
      await key('Control+y');
      await key('End');await key('Control+Backspace');assert.equal((await state(page)).text,'2+');
    });

    await check('clipboard paste, copy, cut, Undo and invalid payloads',async()=>{
      await context.grantPermissions(['clipboard-read','clipboard-write']);
      const write=text=>page.evaluate(text=>navigator.clipboard.writeText(text),text);
      const read=()=>page.evaluate(()=>navigator.clipboard.readText());
      await open();
      await write('1/2');await key('Control+v');
      let v=await state(page);
      assert.equal(v.text,'((1)/(2))');
      assert.equal(v.history,1);
      assert.ok(v.tokens.filter(t=>['1','/','2'].includes(t.char)).every(t=>t.origin==='PASTE'));
      await key('Control+a');await key('Control+c');assert.equal(await read(),'1/2');
      await key('Control+x');assert.equal((await state(page)).text,'');assert.equal(await read(),'1/2');
      await key('Control+v');
      assert.equal((await state(page)).text,'((1)/(2))');
      assert.equal(await page.locator('[data-fence]:not(.zone-fence)').count(),0);
      await key('Control+z');
      await key('Control+z');assert.deepEqual((await state(page)).tokens,v.tokens);
      await write('2\n+\t3');await key('Control+v');
      v=await state(page);assert.equal(v.text,'2+3');assert.equal(v.value,v.text);
      await write('x+@');await key('Control+a');await key('Control+v');
      const rejected=await state(page);
      assert.equal(rejected.rejected,true);assert.equal(rejected.text,v.text);
      assert.deepEqual(rejected.tokens,v.tokens);assert.equal(rejected.history,v.history);
      await key('Escape');assert.equal((await state(page)).rejected,false);
    });

    await check('temperature unit is a single registered block in typed and pasted input',async()=>{
      await open();
      await type('20');await type('°');
      const waiting=await state(page);
      assert.equal(waiting.text,'20°');assert.equal(waiting.waiting,true);
      await type('С');
      const valid=await state(page);
      assert.equal(valid.text,'20°С');assert.equal(valid.complete,true);
      const unit=await page.evaluate(()=>{
        const {editor}=Dotchin.fields[0],node=[...Dotchin.walk(editor.tree)].find(n=>n.kind==='unit_name');
        return {alias:Dotchin.nodeText(node),id:Dotchin.resolveUnitAlias(Dotchin.nodeText(node),editor.registry).id};
      });
      assert.deepEqual(unit,{alias:'°С',id:'celsius_interval'});
      assert.deepEqual(valid.tokens.slice(0,3),waiting.tokens);
      await key('Control+z');assert.equal((await state(page)).text,'20°');
      await key('Control+y');assert.equal((await state(page)).text,'20°С');
      await key('Control+a');
      await page.evaluate(()=>navigator.clipboard.writeText('-2,5°F'));
      await key('Control+v');
      const pasted=await state(page);
      assert.equal(pasted.text,'-2,5°F');assert.equal(pasted.complete,true);
      assert.ok(pasted.tokens.every(t=>t.origin==='PASTE'||t.origin==='AUTO'));
    });

    await check('non-cancelable beforeinput applies one edit at the original selection',async()=>{
      await open();await type('112');await key('Home');await key('ArrowRight');
      const before=await state(page);
      assert.equal(before.head,1);
      await nativeChange(page,{start:1,end:1,text:'1',type:'insertReplacementText',before:true});
      const after=await state(page);
      assert.equal(after.text,'1112');assert.equal(after.value,after.text);
      assert.equal(after.history,before.history+1);assert.equal(after.head,2);
      assert.deepEqual([after.tokens[0],...after.tokens.slice(2)],before.tokens);
      await nativeChange(page,{start:1,end:2,text:'',type:'deleteContentBackward',before:true});
      const removed=await state(page);
      assert.equal(removed.text,before.text);assert.deepEqual(removed.tokens,before.tokens);assert.equal(removed.head,1);
    });

    await check('input without beforeinput safely replaces astral symbols and rejects an invalid edit',async()=>{
      await open();await type('𝑥+𝑦');
      const before=await state(page);
      await nativeChange(page,{start:0,end:2,text:'𝑧',type:'insertReplacementText',before:false});
      let v=await state(page);
      assert.equal(v.text,'𝑧+𝑦');assert.equal(v.value,v.text);assert.equal(v.head,2);
      assert.deepEqual(v.tokens.slice(1),before.tokens.slice(1));
      await nativeChange(page,{start:0,end:2,text:'😃',type:'insertReplacementText',before:false});
      v=await state(page);assert.equal(v.text,'𝑧+𝑦');assert.equal(v.value,v.text);assert.ok(v.rejected);
      await key('Backspace');assert.equal((await state(page)).text,'+𝑦');
    });

    await check('Chromium IME preview, commit, undo, cancel and repeat over identical glyphs',async()=>{
      const cdp=await context.newCDPSession(page);
      const compose=text=>cdp.send('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length});
      const commit=text=>cdp.send('Input.insertText',{text});
      await open();await type('a+2');await key('Home');await key('Shift+ArrowRight');
      const before=await state(page);
      await compose('н');await compose('ня');
      let v=await state(page);
      assert.equal(v.composing,true);assert.equal(v.preview,'ня');
      assert.deepEqual(v.tokens,before.tokens);assert.equal(v.history,before.history);
      await commit('я');v=await state(page);assert.equal(v.text,'я+2');assert.equal(v.value,v.text);
      assert.equal(v.tokens[0].origin,'IME');assert.equal(v.history,before.history+1);assert.equal(v.composing,false);
      await key('Control+z');assert.deepEqual((await state(page)).tokens,before.tokens);
      await compose('з');await compose('');
      v=await state(page);assert.equal(v.text,'a+2');assert.equal(v.value,v.text);assert.equal(v.history,before.history);
      assert.equal(v.composing,false);
      await open();await type('аа');await key('Home');await key('ArrowRight');
      const repeated=await state(page);
      await compose('а');await commit('а');v=await state(page);
      assert.equal(v.text,'ааа');assert.equal(v.head,2);
      assert.deepEqual([v.tokens[0],v.tokens[2]],repeated.tokens);
      await key('Shift+ArrowLeft');const identical=await state(page);
      await compose('а');await commit('а');v=await state(page);
      assert.deepEqual(v.tokens,identical.tokens);assert.equal(v.history,identical.history);
      assert.deepEqual(v.selection.slice(0,2),[2,2]);
      await cdp.detach();
    });

    await check('mouse drag selects visible glyphs and editing goes to the active field',async()=>{
      await open();await type('7+9');
      const [a,b]=await page.evaluate(()=>{
        const f=Dotchin.fields[0],units=f.units.filter(unit=>unit.kind==='glyph');
        const rect=unit=>unit.dom.getBoundingClientRect();
        const a=rect(units[0]),b=rect(units.at(-1));
        return [{x:a.left+1,y:a.top+a.height/2},{x:b.right-1,y:b.top+b.height/2}];
      });
      await page.mouse.move(a.x,a.y);await page.mouse.down();
      await page.mouse.move(b.x,b.y,{steps:8});await page.mouse.up();
      const selected=await state(page);
      assert.deepEqual(selected.selection.slice(0,2),[0,3]);
      assert.equal(await page.locator('.selection-action.group').isVisible(),true);
      await key('Backspace');assert.equal((await state(page)).text,'');
      await type('1');await page.mouse.dblclick(480,380);
      await type('x+1');assert.equal((await state(page,1)).text,'x+1');
      assert.equal((await state(page)).text,'1');assert.equal((await state(page)).active,false);
      const grip=await page.locator('[data-field="2"] .grip').boundingBox();
      await page.mouse.move(grip.x+9,grip.y+15);await page.mouse.down();await page.mouse.move(640,140);
      const target=page.locator('.deletion-target');
      await target.waitFor({state:'visible'});
      const drop=await target.boundingBox();
      await page.mouse.move(drop.x+drop.width/2,drop.y+drop.height/2);await page.mouse.up();
      assert.equal((await state(page)).fields,1);
      await page.locator('.deletion-undo').click();
      assert.equal((await state(page,1)).text,'x+1');assert.equal((await state(page,1)).active,true);
    });

    await check('touch viewport creates a field, places a caret, and edits the correct expression',async()=>{
      const mobile=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,reducedMotion:'reduce'});
      try {
        mobile.on('pageerror',error=>errors.push(error.message));
        await mobile.goto(url);
        await mobile.waitForFunction(()=>window.Dotchin?.fields[0]?.input===document.activeElement);
        await mobile.evaluate(()=>{
          window.tapTrace=[];
          for(const name of ['pointerdown','pointerup','click','dblclick','focusin','selectionchange','beforeinput','input']){
            document.addEventListener(name,e=>{
              const f=Dotchin.fields[0];
              tapTrace.push([name,e.target.id,e.detail,e.clientX,e.clientY,f.input.value,f.anchor,f.head,f.input.selectionStart,f.input.selectionEnd]);
            },true);
          }
        });
        await mobile.keyboard.insertText('x');
        assert.equal((await state(mobile)).text,'x');
        await mobile.touchscreen.tap(180,400);await mobile.touchscreen.tap(180,400);
        await mobile.waitForFunction(()=>window.Dotchin?.fields.length===2);
        await mobile.keyboard.insertText('1/2');
        assert.equal((await state(mobile,1)).text,'((1)/(2))');
        const first=await mobile.locator('[data-field="1"] .math-viewport').boundingBox();
        await mobile.touchscreen.tap(first.x+first.width-5,first.y+first.height/2);
        const restored=await state(mobile);
        assert.equal(restored.active,true);
        assert.equal(restored.text,'x');
        assert.deepEqual(restored.selection.slice(0,2),[1,1]);
        await mobile.keyboard.insertText('+1');
        assert.equal((await state(mobile)).text,'x+1');
      } catch(error) {
        console.error('Touch sequence',JSON.stringify(await mobile.evaluate(()=>window.tapTrace)));
        throw error;
      } finally {
        await mobile.close();
      }
    });

    await check('standalone HTML handles spatial and ordinary input without external assets',async()=>{
      const requests=[];
      page.on('request',request=>requests.push(request.url()));
      await open(standaloneUrl);
      await type('x');await key('ArrowUp');await type('2');await key('ArrowDown');await type('+1');
      const v=await state(page);
      assert.equal(v.text,'x^2+1');assert.equal(v.value,v.text);assert.equal(v.complete,true);
      assert.equal(await page.locator('msup').count(),1);
      assert.deepEqual(requests,[standaloneUrl]);
    });

    assert.deepEqual(errors,[]);
    console.log(`PASS: ${checks} keyboard, browser input, clipboard, IME, pointer and standalone scenarios`);
  } finally {
    await close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
