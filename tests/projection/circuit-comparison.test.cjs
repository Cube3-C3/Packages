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
 const api=new Function(html.slice(html.indexOf("const circuitKey="),html.indexOf("function circuitTitle()"))+"\nreturn {circuitPairs};")();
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
 return {checks,pairs:pairs.length,compiled:14};
}

const root=path.resolve(__dirname,'../..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
console.log('PASS',runCircuitTests(read('Projection/index.html'),require('./formula-catalog.fixture.cjs'),JSON.parse(read('math_data/block_registry.json')),require('./physical-registry.fixture.cjs').usage));

const {test}=require('node:test'),assert=require('node:assert/strict');
test('construction has two model positions and keeps the selected quantity across both',()=>{
 const source=name=>read('Projection/src/'+name+'.js');
 class El{
  constructor(tag,text,cls=''){this.tag=tag;this.text=text;this.cls=new Set(cls.split(' '));this.children=[];this.dataset={};this.attrs={};this.classList={add:c=>this.cls.add(c),toggle:(c,v)=>v?this.cls.add(c):this.cls.delete(c)};}
  append(...nodes){this.children.push(...nodes)}
  replaceChildren(...nodes){this.children=nodes}
  setAttribute(k,v){this.attrs[k]=String(v)}
  querySelector(sel){return this.all(sel)[0]}
  all(sel){return this.children.flatMap(n=>[...(n.cls.has(sel.slice(1))?[n]:[]),...n.all(sel)])}
 }
 const make=(...a)=>new El(...a),button=(text,click,cls)=>Object.assign(make('button',text,cls),{click});
 const pairs=require('./formula-catalog.fixture.cjs').formulas.filter(r=>r.comparison).reduce((out,raw)=>{
  const m=raw.comparison,pair=out[m.position]??={id:m.quantity_id,symbol:m.symbol};pair[m.topology]={id:raw.law_id,raw};return out;
 },[]);
 const row={key:'etudes:series-parallel',id:'series-parallel',circuitPairs:pairs};
 const el=make('article');el.append(make('button','','heart'));
 const studies=source('studies').split('function seriesPosition(')[1].split('function triangleSeries(')[0];
 const code='const t=(ru,en)=>ru,normalizeSearch=v=>String(v||"").toLowerCase(),filter={search:""},studyEntries=[{key:"previous"},row,{key:"next"}],title=r=>r.id,circuitPairName=p=>p.symbol;let circuitChoice=null;const settle=()=>{},activeForm=()=>({id:"source"}),renderFormula=(law,zone)=>zone.append(make("span",law.id)),studyTrack=()=>({finish:d=>steps.push(d),drag(){}}),bindSceneNavigation=()=>{},pageTrack=(node,axis,neighbor,commit)=>({finish:d=>{if(neighbor(d))commit(d)},drag(){}});function seriesPosition('+studies+source('circuit')+'return circuitSeries(el,row);';
 let opened;const steps=[];
 const instance=new Function('make','button','geometrySvg','row','el','openPost','steps',code)(make,button,(tag,attrs,text)=>{const n=make(tag,text);n.attrs=attrs;return n},row,el,(law)=>opened=law.id,steps);
 const stepButtons=instance.all('.series-step');assert.equal(stepButtons.length,2);
 assert.ok(stepButtons.every(b=>!b.disabled),'vertical navigation visible in the middle of the shelf');
 stepButtons[0].click();stepButtons[1].click();assert.deepEqual(steps,[-1,1]);
 const left=instance.querySelector('.series-prev'),right=instance.querySelector('.series-next');
 assert.equal(instance.querySelector('.series-edge-left').children[0],left);assert.equal(instance.querySelector('.series-edge-right').children[0],right);
 const position=n=>{assert.equal(left.disabled,n===1);assert.equal(right.disabled,n===2);assert.equal(instance.querySelector('.series-position').attrs['aria-label'],'Модель '+n+' / 2');assert.equal(instance.all('.series-dot').length,2);assert.equal(instance.all('.series-dot').filter(d=>d.cls.has('active')).length,1)};
 const contexts=instance.all('.circuit-series-context');assert.equal(contexts.length,7);
 for(const [i,pair] of pairs.entries()){
  contexts[i].click();position(1);
  assert.equal(instance.querySelector('.circuit-model').dataset.quantity,pair.id);
  assert.equal(instance.querySelector('.circuit-model').dataset.topology,'series');
  assert.equal(instance.querySelector('.circuit-law-open').dataset.law,pair.series.id);
  const body=instance.querySelector('.series-body');
  assert.equal(body.children[0].text,'Последовательно');
  assert.equal(body.children[1].dataset.topology,'series');
  assert.equal(body.children[2].children[0].tag,'div');
  assert.equal(body.children[2].children[1].text,pair.series.id);
  assert.equal(instance.querySelector('.series-bar').children[0].cls.has('series-position'),true);
  instance.navigateScene('x',1);position(2);
  assert.equal(instance.querySelector('.circuit-model').dataset.topology,'parallel');
  assert.equal(instance.querySelector('.series-model-title').text,'Параллельно');
  assert.equal(instance.querySelector('.circuit-law-open').dataset.law,pair.parallel.id);
  instance.querySelector('.circuit-law-open').click();assert.equal(opened,pair.parallel.id);
  instance.navigateScene('x',1);position(2);
  instance.navigateScene('x',-1);position(1);
 }
});
