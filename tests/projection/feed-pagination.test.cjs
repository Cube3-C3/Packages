'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname,'../../Projection/index.html'),'utf8');
const code=html.slice(html.indexOf('const FEED_PAGE_SIZE='),html.indexOf('function render(){if(!snapshot)return;'));
const feed={children:[],append(...cards){this.children.push(...cards);}};
const end={hidden:true,top:2000,getBoundingClientRect(){return {top:this.top};}};
const frames=[],events={},settled=[];
const rows=Array.from({length:53},(_,i)=>({key:'knowledge:'+i}));
const api=new Function('$','window','requestAnimationFrame','card','settle','rows','IntersectionObserver',
 'let snapshot={},opened=null,limit=18,hits=rows;'+code+'\nreturn {syncFeedEnd,appendFeedPage,scheduleFeedLoad,open(v){opened=v;},replace(v){hits=v;},getLimit(){return limit;}};')
 (id=>id==='feed'?feed:end,{innerHeight:800,addEventListener:(k,fn)=>events[k]=fn},fn=>{frames.push(fn);return frames.length;},r=>({key:r.key}),node=>settled.push(node.key),rows,undefined);
let count=0;function check(v,m){assert.ok(v,m);count++;}
const tick=()=>{const fn=frames.shift();if(fn)fn();};
feed.append(...rows.slice(0,18));const first=feed.children.slice();
api.syncFeedEnd();check(!end.hidden,'pending items');tick();check(feed.children.length===18,'far from end');
end.top=1350;events.scroll();events.scroll();check(frames.length===1,'scroll coalesced');tick();
check(feed.children.length===36,'near end append');
check(first.every((r,i)=>feed.children[i]===r),'existing DOM retained');
check(api.getLimit()===36,'visible limit tracks append');
api.open({});tick();check(feed.children.length===36,'post open blocks append');
api.open(null);api.syncFeedEnd();tick();check(feed.children.length===53,'last partial page');
check(end.hidden,'sentinel hidden on exhaustion');
check(feed.children.map(r=>r.key).join()===rows.map(r=>r.key).join(),'complete original ordering');
check(new Set(feed.children.map(r=>r.key)).size===53,'no duplicates');
check(settled.length===35,'only newly appended nodes settled');
events.scroll();check(frames.length===0,'no work after exhaustion');
feed.children=rows.slice(0,4);api.replace(rows.slice(0,4));api.syncFeedEnd();check(end.hidden,'small filtered queue');
feed.children=rows.slice(0,18);api.replace(rows);end.top=2100;api.syncFeedEnd();tick();check(!end.hidden&&feed.children.length===18,'new context reactivates sentinel');
feed.children=rows.slice(0,18);feed.children.splice(2,0,{id:'etudeShelf'});end.top=1350;
api.syncFeedEnd();tick();check(feed.children.filter(r=>r.id!=='etudeShelf').length===36,'shelf not counted as a post');
tick();check(feed.children.filter(r=>r.id!=='etudeShelf').length===53&&end.hidden,'shelf does not drop last post');
check(feed.children.filter(r=>r.id!=='etudeShelf').map(r=>r.key).join()===rows.map(r=>r.key).join(),'exact ordering with shelf');
check(!html.includes('>Показать ещё</button>'),'manual confirmation removed');
console.log('PASS',count,'automatic feed pagination checks');
