'use strict';
require('./content-policy.fixture.cjs');
const fs=require('node:fs');
const path=require('node:path');

function run(html,records){
 let count=0;const check=(v,m)=>{if(!v)throw Error(m);count++;};
 let now=1000,serial=0;const timers=new Map();
 const setTimer=(fn,ms)=>{timers.set(++serial,{fn,at:now+ms});return serial;},clearTimer=id=>timers.delete(id);
 function tick(ms){const end=now+ms;for(;;){const next=[...timers].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;timers.delete(next[0]);now=next[1].at;next[1].fn();}now=end;}
 class N{
 constructor(tag,text='',cls=''){this.localName=tag;this.text=text||'';this.cls=new Set(cls.split(' ').filter(Boolean));this.children=[];this.parent=null;this.dataset={};this.attrs={};this.events=new Map();this.hidden=false;this.captures=new Set();this.classList={toggle:(c,on)=>on?this.cls.add(c):this.cls.delete(c)};}
 get textContent(){return this.text+this.children.map(c=>c.textContent).join('');}
 set textContent(t){this.text=String(t);this.replaceChildren();}
 get isConnected(){return true;}
 append(...nodes){for(const node of nodes){node.parent=this;this.children.push(node);}}
 replaceChildren(...nodes){for(const c of this.children)c.parent=null;this.children=[];this.append(...nodes);}
 setAttribute(k,v){this.attrs[k]=String(v);}getAttribute(k){return this.attrs[k]??null;}
 matches(s){return s.split(',').some(p=>{p=p.trim();if(p.startsWith('.'))return this.cls.has(p.slice(1));if(!p.startsWith('['))return this.localName===p;return [...p.matchAll(/\[([^=\]]+)(?:="([^"]*)")?\]/g)].every(([,k,v])=>{const val=k.startsWith('data-')?this.dataset[k.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]:this.attrs[k];return val!==undefined&&(v===undefined||val===v);});});}
 closest(s){for(let p=this;p;p=p.parent)if(p.matches(s))return p;return null;}
 contains(n){for(let p=n;p;p=p.parent)if(p===this)return true;return false;}
 querySelectorAll(s){return this.children.flatMap(n=>[...(n.matches(s)?[n]:[]),...n.querySelectorAll(s)]);}
 querySelector(s){return this.querySelectorAll(s)[0]||null;}
 addEventListener(type,fn){if(!this.events.has(type))this.events.set(type,new Set());this.events.get(type).add(fn);}
 removeEventListener(type,fn){this.events.get(type)?.delete(fn);}
 emit(type,opts={}){const e={type,target:this,pointerId:1,isPrimary:true,pointerType:'touch',button:0,clientX:0,clientY:100,deltaX:0,deltaY:0,deltaMode:0,cancelable:true,preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;},stopImmediatePropagation(){this.immediate=true;},...opts};for(const fn of [...(this.events.get(type)||[])]){fn(e);if(e.immediate)break;}return e;}
 dispatchEvent(e){return this.emit(e.type,e);}
 setPointerCapture(id){this.captures.add(id);}hasPointerCapture(id){return this.captures.has(id);}releasePointerCapture(id){this.captures.delete(id);}
 getBoundingClientRect(){return {top:0,height:30,left:100};}getClientRects(){return [this.getBoundingClientRect()];}focus(){}
 }
 const doc=new N('document'),make=(tag,txt,cls)=>new N(tag,txt,cls),button=(txt,fn,cls)=>{const n=make('button',txt,cls);n.onclick=fn;return n;};
 const roles=[{symbol:'v',name:'Скорость',usageId:'v'},{symbol:'a',name:'Ускорение',usageId:'a'}],units=[{id:'m/s',symbol:'m/s',name:'м/с'},{id:'km/h',symbol:'km/h',name:'км/ч'}];
 const core=html.slice(html.indexOf("const bothSidesKey="),html.indexOf("function bothSidesCard(row,post){")),quantity=html.slice(html.indexOf("function quantitySelector("),html.indexOf("function card(",html.indexOf("function quantitySelector(")));
 const api=new Function('document','make','button','setTimeout','clearTimeout','performance','Event','window','cancelAnimationFrame','requestAnimationFrame','quantityRoleChoices','unitChoices','appendRoleSymbol','notationName','title','opened',
 "const cleanRule=s=>s.trim().replace(/\\s+/gu,'').replace(/−/g,'-');const t=(ru,en)=>ru,settle=()=>{},logicView=s=>make('span',s);"+core+"\n"+quantity+"\nreturn {bothSidesCase,bothSidesRows,bothSidesSelector,quantitySelector,collapseBothSides};")
 (doc,make,button,setTimer,clearTimer,{now:()=>now},class {constructor(type){this.type=type;}},{matchMedia:()=>({matches:true})},()=>{},()=>0,()=>roles,()=>units,(el,s)=>el.textContent=s,s=>s,()=>'',null);
 const members=records.filter(r=>api.bothSidesCase(r)?.collection==='both_sides');
 const functions=records.filter(r=>api.bothSidesCase(r)?.collection==='functional_both_sides');
 check(members.length===20,'source rules');check(functions.length===64,'functional source rules');check(api.collapseBothSides(records).length===records.length-19-63,'two posts');
 for(const sign of ['=','<','>','≤','≥'])for(const op of ['+','-','*','/'])for(const side of [null,'sign','op']){
 const rows=api.bothSidesRows(members,sign,op,side);check(rows.length===(side==='sign'?5:side==='op'?4:1),'row count');
 for(const row of rows){check((side==='sign'||row.sign===sign)&&(side==='op'||row.op===op),'fixed column');check(row.variants.length===((row.op==='*'||row.op==='/')&&row.sign!=='='?2:1),'conclusion count');check(row.variants.every(v=>v.sources.length),'provenance');}
 }
 const root=api.bothSidesSelector({operationMembers:members},false);doc.append(root);
 const zone=s=>root.querySelector('[data-both-chain="'+s+'"]'),expanded=()=>root.querySelectorAll('.both-sides-expanded-row');
 const down=(n,target,opts={})=>n.emit('pointerdown',{target,...opts}),up=()=>doc.emit('pointerup'),hold=(n,target)=>{down(n,target);tick(480);up();tick(451);};
 down(root,zone('sign').querySelector('.both-sides-variable'));tick(479);check(!root.dataset.expanded,'before threshold');tick(1);check(root.dataset.expanded==='sign','whole relation area opens');
 check(expanded().length===5&&expanded().every(r=>r.dataset.op==='+'),'fixed operation');up();check(root.emit('click').prevented,'release click suppressed');tick(451);
 expanded().find(r=>r.dataset.sign==='>').querySelector('[data-both-chain="sign"]').onclick();check(!root.dataset.expanded&&root.querySelector('.both-sides-wheel').dataset.value==='>','select relation collapses');
 hold(root,zone('op'));check(root.dataset.expanded==='op'&&expanded().length===4&&expanded().every(r=>r.dataset.sign==='>'),'operation opens');
 check(expanded().filter(r=>r.dataset.op==='*'||r.dataset.op==='/').every(r=>r.querySelectorAll('.both-sides-result').length===2),'inequality branches');
 expanded().find(r=>r.dataset.op==='*').querySelector('[data-both-chain="op"]').onclick();hold(root,zone('sign'));check(expanded().every(r=>r.dataset.op==='*'),'fixed multiply');
 const eq=expanded().find(r=>r.dataset.sign==='=');check(eq.querySelectorAll('.both-sides-result').length===1&&eq.textContent.includes('t≠0'),'nonzero condition');
 hold(root,expanded()[0].querySelector('[data-both-chain="op"]'));check(root.dataset.expanded==='op'&&expanded().every(r=>r.dataset.sign==='>'),'switch expanded column');
 root.emit('wheel',{target:expanded()[0].querySelector('[data-both-chain="op"]'),deltaY:60});check(!root.dataset.expanded,'wheel closes');
 root.emit('wheel',{target:zone('op'),deltaY:60});check(root.querySelectorAll('.both-sides-wheel')[1].dataset.value==='*','wheel burst does not skip');
 tick(200);root.emit('wheel',{target:zone('op'),deltaY:60});check(root.querySelectorAll('.both-sides-wheel')[1].dataset.value==='/','new wheel changes operation');
 for(const event of ['short','pointercancel','pointermove','second']){down(root,zone('sign'));if(event==='short'){tick(100);up();}else if(event==='second')doc.emit('pointerdown',{pointerId:2});else doc.emit(event,{clientY:65});tick(500);up();check(!root.dataset.expanded,event+' does not expand');}
 root.emit('keydown',{target:zone('sign'),key:'Enter'});check(root.dataset.expanded==='sign','keyboard opens');root.emit('keydown',{target:expanded()[0].querySelector('[data-both-chain="sign"]'),key:'Escape'});check(!root.dataset.expanded,'keyboard closes');
 // The same selectors and gestures operate the independent functional post,
 // while its variants keep the registered RHS, guard and transition.
 const ops=ProjectionContentPolicy.collections.functional_both_sides.operation_order;
 const opCounts=[2,1,1,1,2,2,2,2],eqCounts=[3,1,1,1,1,3,1,1];
 for(const sign of ['=','<','>','≤','≥'])for(const [i,op] of ops.entries()){
  const entry=api.bothSidesRows(functions,sign,op,null)[0];
  check(entry.variants.length===(sign==='='?eqCounts[i]:opCounts[i]),'functional variant count '+sign+' '+op);
  for(const v of entry.variants){
   check(v.sources.length===1&&v.sources[0].raw.rewrite.includes(v.output),'registered output');
   check(v.sources[0].raw.rewrite.includes(v.connection),'registered connection');
   check(v.condition===(v.sources[0].raw.conditions||''),'registered guard');
  }
  check(api.bothSidesRows(functions,sign,op,'sign').length===5,'all relation rows');
  check(api.bothSidesRows(functions,sign,op,'op').length===8,'all operation rows');
 }
 const functional=api.bothSidesSelector({operationMembers:functions,operationCollection:'functional_both_sides'},false);doc.append(functional);
 const fzone=s=>functional.querySelector('[data-both-chain="'+s+'"]'),fexpanded=()=>functional.querySelectorAll('.both-sides-expanded-row');
 const originalSelection=root.getAttribute('aria-label');
 check(functional.querySelectorAll('.both-sides-result').length===3,'even-power equality branches');
 check(functional.textContent.includes('⇒')&&functional.textContent.includes('⇔'),'implication is visibly distinct');
 hold(functional,fzone('op'));check(functional.dataset.expanded==='op'&&fexpanded().length===8,'same hold opens eight operations');
 fexpanded().find(r=>r.dataset.op==='logarithm').querySelector('[data-both-chain="op"]').onclick();
 check(functional.querySelectorAll('.both-sides-wheel')[1].dataset.value==='logarithm','select logarithm');
 check(root.getAttribute('aria-label')===originalSelection,'old carousel selection is independent');
 hold(functional,fzone('sign'));check(fexpanded().length===5,'functional relation hold');
 fexpanded().find(r=>r.dataset.sign==='<').querySelector('[data-both-chain="sign"]').onclick();
 check(functional.querySelectorAll('.both-sides-result').length===2,'increasing and decreasing logarithm branches');
 check(functional.textContent.includes('a > 1')&&functional.textContent.includes('a < 1'),'logarithm conditions');
 const q=api.quantitySelector({}, {symbol:'v',usageId:'v',unitId:'m/s'},make('article'),{});doc.append(q);
 hold(q,q.querySelector('.role-name'));check(q.dataset.expanded==='role'&&q.querySelectorAll('.chain-option').length===2,'quantity notation hold');
 hold(q,q.querySelector('.unit-main'));check(q.dataset.expanded==='unit'&&q.querySelectorAll('.chain-option').length===2,'quantity unit hold');
 q.querySelectorAll('.chain-option')[1].onclick();check(!q.dataset.expanded&&q.dataset.unit==='km/h','quantity unit selection');
 down(q,q.querySelector('.role-name'));tick(100);up();tick(500);check(!q.dataset.expanded,'quantity short press');
 down(q,q.querySelector('.role-name'));doc.emit('pointercancel');tick(500);check(!q.dataset.expanded,'quantity cancel');
 hold(q,q.querySelector('.role-name'));q.querySelectorAll('.chain-option')[1].onclick();check(!q.dataset.expanded&&q.dataset.role==='a','quantity notation selection');
 check(timers.size===0,'no pending timers');return {checks:count,displayStates:100,gestureZones:4};
}

const root=path.resolve(__dirname,'../..');
const html=fs.readFileSync(path.join(root,'Projection/index.html'),'utf8');
const records=['transformations','inference'].flatMap(source=>JSON.parse(fs.readFileSync(path.join(root,'math_data',source+'.catalog.json'),'utf8')).rules.map(raw=>({source,raw,id:raw.rule_id,key:source+':'+raw.rule_id})));
console.log('PASS',run(html,records));
