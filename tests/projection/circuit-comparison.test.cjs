'use strict';
require('./content-policy.fixture.cjs');
const fs=require('node:fs');
const path=require('node:path');

function runCircuitTests(html,catalog,blocks,usages){
 let checks=0;const check=(v,m)=>{if(!v)throw Error(m);checks++;};
 const clone=x=>JSON.parse(JSON.stringify(x));
 const end="return Object.freeze({registryFrom,normalize,compile,parts,render,settle});";
 const ml=new Function("const structuredClone=x=>JSON.parse(JSON.stringify(x));\n"+html.slice(html.indexOf("const MatchinML ="),html.indexOf(end)+end.length)+"\n})();return MatchinML;")();
 const reg=ml.registryFrom(blocks);
 const records=catalog.formulas.map(raw=>({key:'formulas:'+raw.law_id,id:raw.law_id,source:'formulas',raw}));
 const quantityIndex=new Map(Object.entries(usages.usages).map(([id,u])=>[id,{id,usages:u}]));
 class N{
  constructor(tag,text='',cls=''){this.tag=tag;this.text=text||'';this.cls=new Set(cls.split(' ').filter(Boolean));this.children=[];this.parent=null;this.dataset={};this.attrs={};this.events=new Map();this.clientWidth=300;this.scrollLeft=0;this.classList={add:c=>this.cls.add(c),remove:c=>this.cls.delete(c)};}
  get isConnected(){return !!this.parent;}
  append(...nodes){for(const node of nodes){node.parent=this;this.children.push(node);}}
  replaceChildren(...nodes){this.children=[];this.append(...nodes);}
  setAttribute(k,v){this.attrs[k]=String(v);}
  matches(s){return s.startsWith('.')?this.cls.has(s.slice(1)):this.tag===s;}
  querySelectorAll(s){return this.children.flatMap(n=>[...(n.matches(s)?[n]:[]),...n.querySelectorAll(s)]);}
  addEventListener(type,fn){if(!this.events.has(type))this.events.set(type,[]);this.events.get(type).push(fn);}
  emit(type,opts={}){const e={type,target:this,pointerType:'mouse',pointerId:1,button:0,clientX:0,clientY:0,deltaX:0,deltaY:0,deltaMode:0,preventDefault(){this.prevented=true;},stopPropagation(){},stopImmediatePropagation(){},...opts};for(const fn of this.events.get(type)||[])fn(e);return e;}
  dispatchEvent(e){return this.emit(e.type,e);}
  focus(){}setPointerCapture(){}
 }
 const doc=new N('document'),make=(tag,txt,cls)=>new N(tag,txt,cls),button=(txt,fn,cls)=>{const n=make('button',txt,cls);n.onclick=fn;return n;};
 let now=1000,frames=[],opened=null;
 const code=html.slice(html.indexOf("const circuitKey="),html.indexOf("function bothSidesCard(row,post){"));
 const api=new Function('document','make','button','quantityIndex','performance','Event','requestAnimationFrame','renderFormula','activeForm','settle','details','history','openPost',
 "const t=(ru,en)=>ru,notationName=n=>n?.[1],filter={grade:'all'},gradeVisible=()=>true;"+html.slice(html.indexOf("function schoolUsageVisible("),html.indexOf("const rowDomains="))+code+"\nreturn {circuitPairs,collapseCircuitPairs,circuitSelector};")
 (doc,make,button,quantityIndex,{now:()=>now},class{constructor(type){this.type=type;}},fn=>frames.push(fn),(law,zone)=>zone.append(make('span',law.raw.expression)),()=>null,()=>{},()=>make('div'),()=>({}),(...a)=>opened=a);
 const pairs=api.circuitPairs(records);
 check(pairs.map(p=>p.symbol).join('')==='RIUGCLP','seven ordered quantities');
 check(catalog.formula_count===catalog.formulas.length,'registry count');
 check(new Set(catalog.formulas.map(r=>r.law_id)).size===catalog.formulas.length,'unique law IDs');
 for(const p of pairs)for(const [topology,row] of [['series',p.series],['parallel',p.parallel]]){
  check(row.raw.comparison.topology===topology,'correct topology');
  check(row.raw.components.length===3&&row.raw.components.every(c=>c.ref_id===p.id),'quantity references');
  check(quantityIndex.get(p.id).usages.some(u=>u.symbol===p.symbol),'registered symbol');
  check(!!row.raw.conditions?.[1],'conditions present');
  check(!!ml.compile(row.raw.expression,reg,{physics:true,symbolic:true}).tree,'actual block compilation');
 }
 const collapsed=api.collapseCircuitPairs(records),group=collapsed.find(r=>r.circuitPairs);
 check(collapsed.length===records.length-13,'one post instead of fourteen');
 check(group.circuitPairs.length===7,'all pairs in group');
 for(const p of pairs){const g=api.collapseCircuitPairs([p.series],records)[0];check(g.circuitPairs.length===7&&g.matchedPairs[0]===p.id,'search preserves full comparison');}
 const root=api.circuitSelector(group,false);doc.append(root);frames.splice(0).forEach(fn=>fn());
 const buttons=root.querySelectorAll('.circuit-quantity'),track=root.querySelectorAll('.circuit-track')[0],pages=root.querySelectorAll('.circuit-page');
 check(buttons.length===7&&pages.length===7,'all rail buttons and pages');
 for(let i=0;i<7;i++){
  const rows=pages[i].querySelectorAll('.circuit-row');check(rows.length===2&&rows[0].dataset.topology==='series'&&rows[1].dataset.topology==='parallel','two fixed rows');
  buttons[i].onclick();check(root.dataset.quantity===pairs[i].id&&track.scrollLeft===i*300,'direct rail click');
  check(buttons.filter(b=>b.attrs['aria-pressed']==='true').length===1&&buttons[i].attrs['aria-pressed']==='true','active rail state');
 }
 track.emit('keydown',{key:'ArrowLeft'});check(root.dataset.quantity==='Q035','keyboard');
 track.emit('wheel',{deltaX:-60});check(root.dataset.quantity==='Q034','horizontal wheel');
 const old=track.scrollLeft;const vertical=track.emit('wheel',{deltaY:90});check(track.scrollLeft===old&&!vertical.prevented,'vertical wheel untouched');
 track.scrollLeft=300;track.emit('scroll');check(root.dataset.quantity==='Q031','native scroll sync');
 track.emit('pointerdown',{clientX:200});track.emit('pointermove',{clientX:95});track.emit('pointerup',{clientX:95});check(root.dataset.quantity==='Q012','desktop drag');
 const post=api.circuitSelector(group,true);doc.append(post);frames.splice(0).forEach(fn=>fn());
 check(post.dataset.quantity==='Q012','post opens selected page');
 post.querySelectorAll('.circuit-quantity')[4].onclick();check(root.dataset.quantity==='Q034'&&post.dataset.quantity==='Q034','feed/post synchronized');
 check(post.querySelectorAll('.circuit-source').length===2,'current pair conditions and source links');
 post.querySelectorAll('.component-reference')[0].onclick();check(opened?.[0]?.id==='Q034','quantity navigation');
 const matched=api.collapseCircuitPairs([pairs[1].series],records)[0],search=api.circuitSelector(matched,false);doc.append(search);frames.splice(0).forEach(fn=>fn());
 check(search.dataset.quantity==='Q031','search initially opens matched quantity');
 search.querySelectorAll('.circuit-quantity')[5].onclick();const searchPost=api.circuitSelector(matched,true);doc.append(searchPost);check(searchPost.dataset.quantity==='Q035','explicit choice overrides search initial page');
 return {checks,pairs:pairs.length,compiled:14};
}

const root=path.resolve(__dirname,'../..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
console.log('PASS',runCircuitTests(read('Projection/index.html'),JSON.parse(read('Fis_data/physi_formulas.catalog.json')),JSON.parse(read('math_data/block_registry.json')),JSON.parse(read('Fis_data/usages.json'))));
