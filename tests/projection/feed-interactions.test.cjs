'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname,'../../Projection/index.html'),'utf8');
function chunk(a,b){const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>i,a);return html.slice(i,j);}
for(const [,script] of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new Function(script);
const header=chunk('<header id="topicBar"','</header>');
assert.ok(header.includes('id="menu"')&&!header.includes('id="settings"'));
assert.ok(html.indexOf('id="settings"')>html.indexOf('</header>'));
assert.ok(html.indexOf('id="settings"')<html.indexOf('id="quantityShelf"'));
assert.ok(html.includes('#settings{position:static;width:100%;'));
assert.ok(html.includes('@media(max-width:700px){#filters{grid-template-columns:repeat(2,minmax(0,1fr))'));
assert.ok(!html.includes('.topic-bar #settings{position:absolute'));
assert.ok(html.includes('if(open){window.scrollTo(0,0);revealTopicBar();}'));
assert.ok(html.includes('<div class="source-status" hidden>'));
for(const technical of ['Registry record','Запись в реестре','Coherent unit from formula:','Когерентная единица из формулы:',' · origin formula','Исходная запись','Source notation','Attribution not established','Авторство не установлено',"member.id+' · '+","title(law)+' · '+law.id"])assert.ok(!html.includes(technical),technical);
assert.equal((html.match(/id="menu"/g)||[]).length,1);
assert.equal((html.match(/id="settings"/g)||[]).length,1);
assert.ok(!chunk('<section id="contextMenu"','<nav class="dock"').includes('id="menu"'));
assert.ok(html.includes('if(!post&&hist.credits.length)identity.append(authorAvatar(hist))'));
assert.ok(html.includes('info.append(toggle);if(!post&&hist.credits.length){const authors='));
assert.ok(html.includes('for(const c of post?[]:hist.credits)'));
const rect={left:100,right:200,top:100,bottom:200,width:100,height:100};
const near=new Function(chunk('function pointNearRect','function closeContextOnScroll')+'return pointNearRect')();
for(const [x,y,want] of [[70,70,true],[230,230,true],[69,100,false],[150,231,false],[150,150,true]])assert.equal(near(x,y,rect),want);
const nodes={};
for(const id of ['settings','menu','contextMenu','contextBackdrop','contextToggle','gradeOptions','gradeToggle','refresh','pullStatus'])nodes[id]={hidden:true,disabled:false,setAttribute(k,v){this[k]=v;}};
const $=id=>nodes[id];
let reveals=0;
const settings=new Function('$','revealTopicBar',chunk('function setSettings','function inMainFeed')+'return {setSettings,setContextMenu}')($,()=>reveals++);
settings.setContextMenu(true);assert.equal(nodes.contextMenu.hidden,false);
settings.setSettings(true);assert.equal(nodes.contextMenu.hidden,true);assert.equal(nodes.settings.hidden,false);assert.equal(reveals,1);
settings.setContextMenu(true);assert.equal(nodes.settings.hidden,true);assert.equal(nodes.contextMenu.hidden,false);
settings.setContextMenu(false);assert.equal(nodes.gradeOptions.hidden,true);
const callbacks=new Map(),intervals=[],timeouts=new Map();let serial=0;
const document={hidden:false,addEventListener(e,cb){callbacks.set(e,cb);},querySelectorAll(){return tiles;}};
let mobile=true;
const window={innerWidth:400,innerHeight:800,matchMedia:()=>({matches:mobile}),scrollY:0};
const tiles=[],turned=[];
function tile(name,visible=true){return {name,isConnected:true,closest(s){return s==='[hidden],[inert]'&&!visible?{}:null;},getBoundingClientRect(){return rect;}};}
const carousel=new Function('document','window','setInterval',chunk('const TILE_DWELL_MS','function quantityTile(entry)')+'return {tileCarousels,rotateMobileTile,nextTileIndex,TILE_DWELL_MS}')(
 document,window,(fn,ms)=>intervals.push([fn,ms]));
assert.equal(carousel.TILE_DWELL_MS,500);assert.equal(intervals.length,1);assert.equal(intervals[0][1],500);
for(const [index,count,dir,want] of [[0,3,1,1],[2,3,1,0],[0,3,-1,2],[0,1,1,-1],[-1,3,1,-1]])assert.equal(carousel.nextTileIndex(index,count,dir),want);
for(const [name,visible] of [['a',true],['b',true],['hidden',false],['c',true]]){const el=tile(name,visible);tiles.push(el);carousel.tileCarousels.set(el,()=>turned.push(name));}
for(let i=0;i<4;i++)carousel.rotateMobileTile();
assert.deepEqual(turned,['a','b','c','a']);
callbacks.get('touchstart')({});carousel.rotateMobileTile();assert.equal(turned.length,4);
callbacks.get('touchend')({touches:[]});carousel.rotateMobileTile();assert.equal(turned.at(-1),'b');
mobile=false;carousel.rotateMobileTile();assert.equal(turned.length,5);
document.hidden=true;mobile=true;carousel.rotateMobileTile();assert.equal(turned.length,5);document.hidden=false;
// Run the actual desktop tile function with a minimal node and timer adapter.
const usage=[{name_id:'u1',symbol:'x',role:'r1',name:'first'},{name_id:'u2',symbol:'y',role:'r2',name:'second'}];
const el={dataset:{},events:{},isConnected:true,closest:()=>null,getBoundingClientRect:()=>rect,matches:()=>true,setAttribute(){},replaceChildren(){},addEventListener(k,cb){this.events[k]=cb;}};
const entry={row:{key:'q',usages:usage},context:{usageId:'u1',symbol:'x'}};
let openedWith;
const button=(text,fn)=>{el.click=fn;return el;};
const fakeMake=()=>({append(){}});
const runTimer=()=>{const [id,[fn,ms]]=[...timeouts][0];timeouts.delete(id);assert.equal(ms,500);fn();};
const q=new Function('button','openPost','contextTitle','make','MatchinML','registry','settle','enterPanel','feedUsages','tileCarousels','nextTileIndex','tileOnScreen','document','setTimeout','clearTimeout','TILE_DWELL_MS',chunk('function quantityTile(entry)','let shelfEntries')+'return quantityTile')(
 button,(r,t,p,c)=>openedWith=c,()=>'',fakeMake,{render:()=>({})},null,()=>{},()=>{},()=>usage,new WeakMap(),carousel.nextTileIndex,()=>true,document,(fn,ms)=>{const id=++serial;timeouts.set(id,[fn,ms]);return id;},id=>timeouts.delete(id),500);
q(entry);el.events.pointerenter({pointerType:'mouse',buttons:0});assert.equal(entry.context.symbol,'x');runTimer();assert.equal(entry.context.symbol,'y');runTimer();assert.equal(entry.context.symbol,'x');el.events.pointerleave();assert.equal(timeouts.size,0);el.events.keydown({key:'ArrowDown',preventDefault(){}});assert.equal(entry.context.symbol,'y');el.click();assert.equal(openedWith.usageId,'u2');
// Execute pull handlers; a real refresh is replaced by a counted asynchronous data loader.
const pullCallbacks=new Map(),pullDoc={addEventListener(k,fn){pullCallbacks.set(k,fn);}};
let calls=0,closeCalls=0,opened=null,success=true;
nodes.settings.hidden=true;nodes.refresh.disabled=false;
const pullApi=new Function('$','document','window','t','refresh','closeContextOnScroll','setTimeout','clearTimeout','opened',chunk('const PULL_REFRESH_PX','async function refresh()')+'return {pullDirection}')(
 $,pullDoc,window,(a,b)=>a,async()=>{calls++;return success;},()=>closeCalls++,()=>1,()=>{},opened);
for(const [x,y,want] of [[0,0,'pending'],[2,20,'down'],[40,20,'horizontal'],[0,-20,'up'],[20,21,'pending']])assert.equal(pullApi.pullDirection(x,y),want);
function event(x,y,count=1){return {touches:count?[{clientX:x,clientY:y,identifier:1}]:[],target:{closest:()=>null},cancelable:true,preventDefault(){this.prevented=true;}};}
async function gesture(x,y){pullCallbacks.get('touchstart')(event(0,0));const e=event(x,y);pullCallbacks.get('touchmove')(e);await pullCallbacks.get('touchend')(event(0,0,0));return e;}
(async()=>{
 assert.equal((await gesture(0,100)).prevented,true);assert.equal(calls,1);assert.equal(nodes.pullStatus.textContent,'Данные обновлены');
 await gesture(0,50);assert.equal(calls,1);
 await gesture(100,15);assert.equal(calls,1);
 await gesture(0,-100);assert.equal(calls,1);
 window.scrollY=50;await gesture(0,100);assert.equal(calls,1);window.scrollY=0;
 nodes.settings.hidden=false;await gesture(0,100);assert.equal(calls,1);nodes.settings.hidden=true;
 nodes.refresh.disabled=true;await gesture(0,100);assert.equal(calls,1);nodes.refresh.disabled=false;
 success=false;await gesture(0,100);assert.equal(calls,2);assert.equal(nodes.pullStatus.textContent,'Не удалось обновить данные');
 assert.ok(closeCalls>0);
 console.log('PASS feed interaction: inline filters, clean presentation, post attribution, mobile/desktop rotation, context margin, pull refresh');
})().catch(e=>{console.error(e);process.exitCode=1;});

// Geometry uses invisible multiplication without changing the registered expression.
{
 const code=chunk('function geometryProductNotation(','const label=');
 const stubRender=part=>({part,ops:['·','×','*','+','−','=','/','^'].map(textContent=>({textContent,attrs:{},setAttribute(k,v){this.attrs[k]=v;}})),querySelectorAll(sel){assert.equal(sel,'mo');return this.ops;}});
 const api=new Function('MatchinML','registry','equalityChain','make','t','bindFormulaComponents',code+'return {renderPhysicalLine,renderFormula};')({render:stubRender},null,()=>null,()=>({children:[],append(n){this.children.push(n);}}),x=>x,()=>{});
 const line=api.renderPhysicalLine('S=a*b',true);
 assert.equal(line.part,'S=a*b');
 for(const op of line.ops.slice(0,3)){assert.equal(op.textContent,'\u2062');assert.equal(op.attrs.lspace,'0');assert.equal(op.attrs.rspace,'0');}
 assert.equal(line.ops.slice(3).map(n=>n.textContent).join(''),'+−=/^');
 const zone={append(n){this.group=n;}};
 for(const domain of ['geometry','kinematics']){
  api.renderFormula({raw:{domain}},zone,{lines:['S=a*b','P=2*a']},false);
  assert.ok(zone.group.children.every(n=>n.ops[0].textContent===(domain==='geometry'?'\u2062':'·')));
 }
}
