'use strict';
const assert=require('node:assert/strict');
const {startBrowser}=require('./browser-harness.cjs');
(async()=>{
 const {browser,standaloneUrl,close}=await startBrowser();
 try{
 for(const width of [320,390,430,800]){
 const page=await browser.newPage({viewport:{width,height:820},isMobile:width<600,hasTouch:true});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')console.log(m.text())});
 await page.goto(standaloneUrl);
 const result=await page.evaluate(async w=>{
 const win=window,doc=document;
let f=win.Dotchin.fields[0],q=s=>[...f.formula.querySelectorAll(s)],logs=[],err=[],cnt=0
function act(text,start=0,end=f.editor.view().text.length){
 f.act({type:'REPLACE',text,start,end,origin:'USER'})
 let v=f.editor.view()
 if(f.root.classList.contains('fatal')||v.rejection)err.push(text+' rejected')
 for(let m of v.map)if(!f.units.some(u=>u.start<=m.start&&u.end>=m.end))err.push(v.text+' missing '+m.char)
 return v
}
let pos=()=>q('mo,mfrac,.enclosure-ink:not(.released-fence),mi,mn').map(n=>{let r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height].join()}).join('|')
for(let [s,n] of [['sin(x)',2],['a^-b',w<600?2:0],['(x+2)',2],['|x|',2],['√x',2],['a/b',0],['a+2',0],['sin(√x)+|x|',6]]){
 let v=act(s),a=pos()
 await new Promise(r=>setTimeout(r,235))
 let b=pos(),inks=q('.enclosure-ink')
 if(a!==b)err.push(s+' motion')
 if(inks.length<n||inks.some(el=>!el.getBoundingClientRect().width||!el.getBoundingClientRect().height))err.push(s+' ink '+inks.length)
 cnt++
}
for(let [s,i,c,selector] of [['a+2',3,'3','mo'],['√x',2,'y','[data-enclosure-part=root-hook]'],['|x|',2,'y','[data-fence]'],['sin(√x)',6,'y','[data-fence]'],['a/b',3,'2','mfrac']]){
 let v=act(s)
 const left=()=>q(selector)[0]?.getBoundingClientRect().left
 const checkRoot=()=>{if(s==='sin(√x)'&&q('mroot')[0].getBoundingClientRect().right>q('[data-fence]')[1].getBoundingClientRect().left+.5)err.push('root overlap')}
 checkRoot()
 let x=left()
 let edited=act(c,i,i)
 if(!Number.isFinite(x)||Math.abs(left()-x)>1)err.push(s+' shift '+(left()-x))
 checkRoot()
 let b=pos()
 await new Promise(r=>setTimeout(r,200))
 if(b!==pos())err.push(s+' unstable')
 f.act({type:'UNDO'})
 if(f.editor.view().text!==v.text)err.push(s+' undo')
 cnt++
}
for(let s of ['a=1∧b=2','a=1&b=2','a=1∨b=2','a=1∧b=2∨c=3','a=123456789012345678901234∧b=2']){
 let n=s.split(/[∧&∨]/).length
 function check(v){
 let rows=q('mtable[data-logic] > mtr > mtd').filter(el=>!el.querySelector('[data-logic]'))
 if(rows.length!==n)err.push(v.text+' rows '+rows.length)
 cnt++
 }
 check(act(s))
 for(let i of [0,1,2,4,5,6]){
 check(act('',i,i+1));check(act(s))
 }
}
for(const s of ['√x','root(x)','sqrt(x)','a+√x','sin(√x)']){
 let v=act(s),slot=q('[data-default-degree]')[0],r=slot.getBoundingClientRect()
 if(win.getComputedStyle(slot).opacity!=='0')err.push(s+' visible')
 slot.dispatchEvent(new win.PointerEvent('pointerdown',{button:0,clientX:r.right-2,clientY:r.top+r.height/2,bubbles:true}))
 if(f.editor.view().spatial?.role!=='degree')err.push(s+' focus')
 let t=act('3',f.head,f.head)
 if(!t.text.includes('x;3')||!q('mroot').length)err.push(s+' input '+t.text)
 f.act({type:'UNDO'})
 if(f.editor.view().text!==v.text)err.push(s+' undo')
 cnt++
}
for(const s of ['a/b/c/d/e','a/(b/(c/d))','1/2/3','x/y/g','√x/b/c','a/b','(a+b)/(c+d)','x^2/y']){
 let v=act(s)
 for(const n of q('mfrac')){
 let [a,b]=n.children,em=parseFloat(win.getComputedStyle(n).fontSize)
 const edges=row=>[...row.querySelectorAll('mi,mn,mo,.enclosure-root>mpadded')].filter(el=>!el.closest('.zone-fence,[data-default-degree]')).map(el=>el.getBoundingClientRect())
 let gap=Math.min(...edges(b).map(r=>r.top))-Math.max(...edges(a).map(r=>r.bottom))
 if(Math.abs(gap-.28*em)>.25)err.push(s+' gap '+gap)
 }
 if(s==='a/b/c/d/e'){
   const letters=q('mi').map(el=>el.getBoundingClientRect())
   const bars=q('[data-enclosure-part=fraction-bar]').map(el=>el.getBoundingClientRect()).sort((a,b)=>a.top-b.top)
   for(let i=0;i<bars.length;i++){
     const y=bars[i].top+1
     if(Math.abs(y-letters[i].bottom-(letters[i+1].top-y))>.35)err.push('ink gap '+i+' '+(y-letters[i].bottom))
   }
 }
 if(q('mfrac').length!==s.split('/').length-1||q('[data-enclosure-part=fraction-bar]').length!==q('mfrac').length)err.push(s+' bars')
 cnt++
}
for(const s of ['a=123+4+5+6+7+8+9+1+2+3∧b=2','a=123456789012345678901234∧b=2']){
 let v=act(s)
 if(w<600&&q('[data-continuation]')[0]?.textContent!=='=')err.push(s+' priority')
 if(q('[data-logic] > mtr').length!==2)err.push(s+' broken')
 if(f.viewport.scrollWidth>f.viewport.clientWidth+3)err.push(s+' overflow '+f.viewport.scrollWidth)
 cnt++
}
function verify(ok,msg){cnt++;if(!ok)err.push(msg)}
function type(s){for(const c of s)act(c,f.head,f.head);return f.editor.view()}
for(const [s,n] of [['8:2:2',2],['128:2:2:2:2:2:2:2',1],['25%',.25],['25‰',.025],['20%м',.2],['5м%',.05],['2:50%',4],['10%:2‰',50],['2м:4с',.5],['(1:2)%',.005]]){
 let v=act(s)
 verify(v.complete&&!q('mfrac').length&&Math.abs(win.Dotchin.normalizeDimension(v.tree).coefficient-n)<1e-10,s)
}
for(const s of ['(a+b):(c+d)','a:(b+c)','(a+b):c','a%:b‰','sin(x)^2:sinx^2','a:b:c:d:e:f:g:h']){
 act(s);let i=s.lastIndexOf(':'),v=act('/',i,i+1)
 verify(v.complete&&q('mfrac').length===1&&q('[data-enclosure-part=fence]').length===(s.includes('sin')?2:0),s+' fraction')
 f.act({type:'UNDO'});verify(f.editor.view().text===s&&!q('mfrac').length,s+' undo')
 f.act({type:'REDO'});let m=f.editor.view().map.find(t=>t.char==='/')
 verify(m&&act(':',m.start,m.end).text===s&&!q('mfrac').length,s+' back')
}
for(const s of ['sinx','sin(x)','cosx','cos(x)']){
 const explicit=s.includes('('),base=explicit?s.slice(0,3):'x'
 for(const mode of ['literal','up']){
  act(s)
  if(mode==='up')f.act({type:'SPATIAL',direction:'up'})
  else type('^')
  type('2')
  verify(q('msup')[0]?.firstElementChild.textContent===base,s+' '+mode+' base')
  let v=type('+3')
  verify(v.complete&&v.text.endsWith('+3')&&!q('msup')[0]?.contains(q('mn').at(-1)),s+mode+' continuation '+v.text)
 }
}
for(const tail of ['+3','*4',':5','y','3','%','‰','=1']){
 act('sin(x)^2');f.act({type:'ROOT_HORIZONTAL',direction:'right'})
 let v=type(tail)
 verify(v.complete&&v.text.endsWith(tail)&&q('msup')[0]?.lastElementChild.textContent==='2','exit '+v.text)
}

 for(const s of ['(x=1∧y=2)','x=1∨y=2','x=1∧y=2∨z=3']){
   const v=act(s);
   verify(v.text===s&&q('mtable').length&&!q('[data-enclosure-part=logic-brace],[data-fence]:not(.zone-fence)').length,s+' brackets');
 }
 for(const [s,i] of [['x^2',0],['a+x^2',2],['x^2y^3',2],['x^2+3',2],['x^2^3',2],['sin^2(x)',4]]){
   act(s);
   f.act({type:'DELETE',start:i,end:i+1,direction:'backward'});
   verify(!f.root.classList.contains('fatal')&&q('msup').length&&!f.editor.view().complete,s+' vacant '+f.root.dataset.error+' '+f.formula.textContent);
   verify(act(s[i],i,i).complete,s+' restore');
   f.act({type:'UNDO'});verify(!f.editor.view().complete,s+' undo');
   f.act({type:'REDO'});verify(f.editor.view().text===s,s+' redo');
 }
 return {err,cnt};
 },width);
 assert.deepEqual([...errors,...result.err],[],width+'px '+result.err.join(', '));
 console.log('PASS',width,result.cnt);
 await page.close();
 }
 }finally{await close()}
})().catch(e=>{console.error(e);process.exitCode=1;});
