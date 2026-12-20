'use strict';
require('./content-policy.fixture.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname,'../../Projection/index.html'),'utf8');
const chunk=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i,a);return html.slice(i,j);};

test('shelf occupies one visual slot without losing regular posts, duplicates, or count',()=>{
 class El{
  constructor(tag,text,cls){Object.assign(this,{tag,text,cls,id:'',children:[],parent:null,scrollLeft:0});}
  setAttribute(){}
  append(...els){for(const e of els){e.parent=this;this.children.push(e)}}
  insertBefore(el,anchor){el.parent=this;const i=this.children.indexOf(anchor);this.children.splice(i<0?this.children.length:i,0,el);}
  remove(){if(this.parent)this.parent.children.splice(this.parent.children.indexOf(this),1)}
  querySelector(sel){const cls=sel.slice(1);return this.children.find(e=>e.cls===cls)||this.children.map(e=>e.querySelector(sel)).find(Boolean)||null}
 }
 const feed=new El('section'),normal=[0,1,2,3].map(i=>Object.assign(new El('article'),{key:'law:'+i}));
 feed.append(...normal);
 const $=id=>id==='feed'?feed:id==='etudeShelf'?feed.children.find(e=>e.id===id):null;
 const filter={type:'all',unit_sys:'SI'};
 const api=new Function('$','filter','make','card','wireHorizontalTrack',
  "let studyEntries=[],studyShelfSignature='',etudesLoadError=false,author='',view='feed',subjects=new Set(['physics']);const matches=()=>true,t=(ru,en)=>ru,groupVisible=()=>true,relevanceRows=r=>r,compare=(a,b)=>a.key.localeCompare(b.key);"+
  chunk('function composeStudies(','function composeQuantities(')+chunk('function renderStudyShelf(','function studyLinks(')+chunk('function feedCardCount(','function syncFeedEnd(')+
  '\nreturn {renderStudyShelf:rows=>renderStudyShelf(composeStudies(rows)),feedCardCount,entries:()=>studyEntries};')($,filter,(...args)=>new El(...args),r=>Object.assign(new El('article'),{key:r.key}),()=>{});
 const entries=['c','a','b'].map(id=>({key:'etudes:'+id}));
 api.renderStudyShelf(entries.slice());
 assert.deepEqual(feed.children.map(e=>e.key||e.id),['law:0','law:1','etudeShelf','law:2','law:3']);
 assert.equal(api.feedCardCount(feed),4);
 assert.deepEqual($('etudeShelf').querySelector('.etude-track').children.map(e=>e.key),['etudes:a','etudes:b','etudes:c']);
 $('etudeShelf').querySelector('.etude-track').scrollLeft=50;
 api.renderStudyShelf(entries.slice());
 assert.equal($('etudeShelf').querySelector('.etude-track').scrollLeft,50);
 assert.equal(feed.children.filter(e=>e.id==='etudeShelf').length,1);
 api.renderStudyShelf([]);assert.deepEqual(feed.children,normal);
 feed.children=[];api.renderStudyShelf(entries.slice());
 assert.equal(feed.children.length,1);assert.equal(api.feedCardCount(feed),0);
 filter.type='etudes';filter.unit_sys='CGS';api.renderStudyShelf([]);
 assert.equal($('etudeShelf').querySelector('.etude-track'),null);
});

test('étude links use class forms with reviewed instantaneous and impulse forms',async()=>{
 const etudes=await import('../../Projection/scenes/studies.mjs');
 const catalog=require('./formula-catalog.fixture.cjs'),filter={grade:'7',unit_sys:'SI'};
 const lawIndex=new Map(catalog.formulas.map(raw=>['formulas:'+raw.law_id,{source:'formulas',id:raw.law_id,key:'formulas:'+raw.law_id,raw}]));
 const code=chunk('const formsFor=','function matchesContentView(')+chunk('function classWeight(','let relevanceSeed=')+chunk('function relatedStudies(','function appendRelatedStudies(')+chunk('function studyLinks(','function studyRecords(');
 const api=new Function('etudes','lawIndex','filter',
  "const view='feed';const schoolTopicMatches=()=>true;const gradeVisible=law=>law.source==='etudes'||classWeight(law.raw.min_grade,filter.grade)>0&&!!schoolFormId(law);const relevanceWeight=law=>classWeight(law.raw.min_grade,filter.grade);"+code+'return {studyLinks,activeForm,relatedStudies};')(etudes,lawIndex,filter);
 const links=(id)=>api.studyLinks({sceneId:id});
 const find=(id,law)=>links(id).find(x=>x.lawId===law);
 assert.equal(find('ballistics','P056').formId,'source');
 assert.equal(find('ballistics','P064'),undefined);
 filter.grade='9';assert.equal(find('ballistics','P056').formId,'vector');
 assert.equal(find('translational','P004').formId,'source');
 filter.grade='10';assert.equal(find('translational','P004').formId,'school_vector');
 filter.grade='all';
 // Straight motion starts at rest and does not reverse.
 assert.equal(api.activeForm(lawIndex.get('formulas:P004')).id,'vector');
 assert.equal(find('translational','P004').formId,'vector');
 for(const grade of ['all','7','8','9','10','11','12']){
  filter.grade=grade;
  for(const study of etudes.studies)for(const link of links(study.sceneId)){
   const expected=link.lawId==='P054'?'impulse':study.sceneId==='rotational'&&['P051','P052'].includes(link.lawId)?'angular':api.activeForm(lawIndex.get('formulas:'+link.lawId)).id;
   assert.equal(link.formId,expected);
  }
 }
 filter.grade='all';
 const scoped=(sceneId,phenomenon,shape)=>api.studyLinks({sceneId,phenomenon,shape}).map(x=>x.lawId);
 assert(scoped('ballistics','vacuum_only','sphere').includes('P064'));
 assert(!scoped('ballistics','medium_only','sphere').includes('P064'));
 assert(scoped('inertia','single','ring').includes('P122'));
 assert(!scoped('inertia','single','ring').includes('P121'));
 const law=lawIndex.get('formulas:P056'),form=api.activeForm(law);
 const related=api.relatedStudies(law,form);
 assert(related.some(r=>r.sceneId==='ballistics'));
 assert.equal(new Set(related.map(r=>r.key)).size,related.length);
 assert.deepEqual(api.relatedStudies(law,{id:'axis'}),[]);
 filter.grade='7';
 assert.deepEqual(api.relatedStudies(law,form),[]);
 assert(api.relatedStudies(law,api.activeForm(law)).length);
 filter.unit_sys='CGS';assert.deepEqual(links('ballistics'),[]);
 assert.deepEqual(api.relatedStudies(law,api.activeForm(law)),[]);
});

test('étude context rank is deterministic and follows the class profile, preserving model order on ties',()=>{
 const rank=new Function(chunk('function rankStudyItems(', 'function studyPost(')+'return rankStudyItems;')();
 const weight=new Function(chunk('function classWeight(', 'let relevanceSeed=')+'return classWeight;')();
 const items=[{id:'forces',grade:7},{id:'energy',grade:9},{id:'path',grade:7},{id:'unlinked'}];
 const ordered=grade=>rank(items.map(x=>({...x,weight:x.grade?weight(x.grade,grade):undefined})),grade).map(x=>x.id);
 assert.deepEqual(ordered('7'),['forces','path','energy','unlinked']);
 assert.deepEqual(ordered('9'),['energy','forces','path','unlinked']);
 assert.deepEqual(ordered('all'),items.map(x=>x.id));
 assert.deepEqual(ordered('9'),ordered('9'));
});

test('étude full law list stays in context order; hints do not select, links retain exact forms',()=>{
 const lawsById=new Map(['P056','P064','P004'].map(id=>[id,{id,key:'formulas:'+id}]));
 const form={id:'vector',lines:['vec(F)=m vec(g)']};
 let current=form,opened=null,hinted=null,renders=0;
 const make=(tag,text,cls)=>({tag,text,cls,dataset:{},attrs:{},setAttribute(k,v){this.attrs[k]=v},children:[],append(...v){this.children.push(...v)},replaceChildren(...v){this.children=v}});
 const laws=make('div');laws.isConnected=true;laws.offsetWidth=300;const summary=make('span');
 const ref=id=>({lawId:id,formId:form.id});
 const group=(contextId,ids)=>({contextId,functions:[{laws:ids.map(ref)}]});
 const groups=[group('energy',['P064','P056']),group('forces',['P056']),group('path',['P004'])];
 const el={querySelector:()=>({control:{hintContext:id=>{hinted=id}}})};
 const api=new Function('el','summary','labels','state','groups','laws','lawIndex','activeForm','make','button','renderFormula','openPost','label','presentationText','t','settle',
   chunk('function rankStudyItems(', 'function studyPost(')+ 'let renderedGroups,entries=[],selectedContexts=new Set(),lawWidth=0;'+
   chunk(' function onSelection({contextId,selected,page}){',"\n globalThis.ProjectionSceneBundle.load('player.mjs')")+'return {onSelection,setGroups(v){groups=v}};')
 (el,summary,{forces:['Силы','Forces'],energy:['Энергия','Energy'],path:['Путь','Path']},{lang:'ru'},groups,laws,new Map([...lawsById.values()].map(l=>[l.key,l])),()=>current,make,(_text,onclick,cls)=>Object.assign(make('button',null,cls),{onclick}),(_law,zone)=>{renders++;zone.append(make('math',_law.id));},(...args)=>{opened=args;},v=>v,(_l,k,f)=>k+':'+f.id,(ru,en)=>ru,()=>{});
 const select=(contextId,...active)=>api.onSelection({contextId,selected:new Set(active),page:0});
 select('forces','forces');
 assert.deepEqual(laws.children.map(n=>n.dataset.lawId),['P064','P056','P004']);
 const [energy,shared,path]=laws.children;assert.equal(shared.dataset.contexts,'energy forces');
 assert.deepEqual(laws.children.map(n=>n.dataset.active),['false','true','false']);
 assert.equal(summary.children.length,1);assert.equal(renders,4);
 energy.children[0].onclick();assert.equal(hinted,'energy');assert.equal(energy.dataset.active,'false');
 shared.children[0].onclick();assert.equal(hinted,'forces');
 shared.children[1].onclick();assert.equal(opened[0],lawsById.get('P056'));assert.equal(opened[4],form);
 select('energy','energy');
 assert.deepEqual(laws.children,[energy,shared,path],'no row is recreated or reordered');
 assert.deepEqual(laws.children.map(n=>n.dataset.active),['true','true','false']);
 assert.equal(summary.children.length,2);assert.equal(renders,6,'only summary formulae are rendered again');
 select('path','path');assert.deepEqual(laws.children.map(n=>n.dataset.active),['false','false','true']);
 path.children[0].onclick();assert.equal(hinted,'path');
 current={id:'source'};api.setGroups(groups.slice());select('path','path');
 assert.equal(laws.children.length,1);assert.equal(laws.children[0].text,'Нет связанных формул');
});

test('horizontal attention rejects clipped cards and follows the nearest visible card',()=>{
 const feed=fs.readFileSync(path.resolve(__dirname,'../../Projection/scenes/feed.mjs'),'utf8');
 const start=feed.indexOf('function distance('),end=feed.indexOf('\nfunction update(',start);
 assert(start>=0&&end>start);
 const distance=new Function('innerWidth','innerHeight',feed.slice(start,end)+'\nreturn distance;')(390,844);
 const track={left:20,right:370};
 const card=(left,top=320)=>({isConnected:true,stage:{getBoundingClientRect:()=>({left,right:left+100,top,bottom:top+178,width:100,height:178})},closest:selector=>selector==='.etude-track'?{getBoundingClientRect:()=>track}:null});
 assert.equal(distance({...card(145),closest:()=>({inert:true})}),Infinity);
 assert.equal(distance(card(-60)),Infinity);
 assert.equal(distance(card(340)),Infinity);
 assert(distance(card(145),true)<distance(card(25),true));
 assert(distance(card(145,20))<Infinity);
 assert.equal(distance(card(145,0),true),Infinity);
});


test('oversize étude formula is fitted to the available width and grows back on resize',()=>{
 let size=32;
 const formula={style:{removeProperty(){size=32},setProperty(k,v){assert.equal(k,'--fs');size=parseFloat(v)}}};
 const content={getBoundingClientRect:()=>({width:size*10})};
 const zone={clientWidth:124,classList:{contains:()=>false},querySelector:()=>content,querySelectorAll:()=>[formula]};
 const root={querySelectorAll:()=>[zone]};
 const computed=n=>n===zone?{paddingLeft:'0px',paddingRight:'0px'}:{fontSize:size+'px'};
 const fit=new Function('getComputedStyle',chunk('function fitStudyFormulas(', 'function settle(el)')+'return fitStudyFormulas;')(computed);
 assert.equal(fit(root),true);assert.equal(size,12);assert(content.getBoundingClientRect().width<=zone.clientWidth);
 zone.clientWidth=404;fit(root);assert.equal(size,32);
 zone.clientWidth=0;assert.equal(fit(root),false);
});

test('fixed summary fits tall fractions without shrinking formulas in law lists',()=>{
 let size=32;
 const formula={style:{removeProperty(){size=32},setProperty(k,v){assert.equal(k,'--fs');size=parseFloat(v)}}};
 // A tall fraction with powers on both sides; a separate case also exceeds width.
 const content={getBoundingClientRect:()=>({width:size*4,height:size*4})};
 let isSummary=true;
 const zone={clientWidth:324,clientHeight:100,parentElement:{classList:{contains:()=>isSummary}},
  classList:{contains:()=>false},querySelector:()=>content,querySelectorAll:()=>[formula]};
 const root={querySelectorAll:()=>[zone]};
 const computed=n=>n===zone?{paddingLeft:'0px',paddingRight:'0px',paddingTop:'0px',paddingBottom:'0px'}:{fontSize:size+'px'};
 const fit=new Function('getComputedStyle',chunk('function fitStudyFormulas(', 'function settle(el)')+'return fitStudyFormulas;')(computed);
 assert.equal(fit(root),true);assert.equal(size,24);assert.equal(content.getBoundingClientRect().height,96);
 zone.clientWidth=84;fit(root);assert.equal(size,20);
 zone.clientWidth=324;zone.clientHeight=136;fit(root);assert.equal(size,32);
 zone.clientHeight=100;isSummary=false;fit(root);assert.equal(size,32);
});

test('étude headers share geometry and law drawer reserves separate compact context and list rows',async()=>{
 const css=fs.readFileSync(path.resolve(__dirname,'../../Projection/src/projection.css'),'utf8');
 const {portraitStyle:portrait}=await import('../../Projection/scenes/portrait-style.mjs');
 assert.match(css,/--etude-header-height:64px;--etude-header-control:46px;--etude-header-inset:16px/);
 assert.match(css,/\.series > header\{height:var\(--etude-header-height\)/);
 assert.match(portrait,/\.frame header\{flex:none;height:var\(--etude-header-height,64px\)/);
 assert.match(css,/\.vertical \.study-view :is\(\.post-back,\.heart\)\{[^}]*border-radius:50%/);
 assert.match(portrait,/--tabs-height:44px/);
 assert.match(portrait,/--formula-height:112px;--summary-height:calc\(var\(--tabs-height\) \+ var\(--formula-height\)\)/);
 assert.match(portrait,/\.drawer\.closed\{display:grid;grid-template-rows:var\(--tabs-height\) var\(--formula-height\)/);
 assert.match(css,/\.study-summary\{[^}]*grid-template-rows:minmax\(0,1fr\)[^}]*height:100%;min-height:0/);
 assert.match(portrait,/\.tabs\{display:grid;[^}]*grid-template-rows:minmax\(0,1fr\)[^}]*overflow:hidden/);
 assert.match(portrait,/\.drawer\.laws\{height:var\(--law-sheet-height\);margin-top:calc\(var\(--summary-height\) - var\(--law-sheet-height\)\);display:grid;grid-template-rows:var\(--handle-height\) var\(--tabs-height\) minmax\(0,1fr\)/);
 assert.doesNotMatch(portrait,/\.drawer\.laws \.(?:tabs|details|handle)\{[^}]*position:absolute/);
});
