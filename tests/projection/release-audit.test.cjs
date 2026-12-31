'use strict';
// Independent release probes for 71cde916. FAIL indicates an unmet proposed release contract.
// Run from the repository root: node --test tests/projection/release-audit.test.cjs
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const html=fs.readFileSync(path.join(root,'Projection/index.html'),'utf8');
const chunk=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i,a);return html.slice(i,j);};
const D=new Function(chunk('const ProjectionData = ','\n</script>')+'\nreturn ProjectionData;')();
const validate=new Function(chunk('const formsFor=','// Physical laws have one deterministic')+chunk('function validateContent(','async function refresh(){')+'return validateContent;')();
const files=Object.values(D.FILES);
const source=Object.fromEntries(Object.entries(D.FILES).map(([k,p])=>[k,JSON.parse(fs.readFileSync(path.join(root,p),'utf8'))]));
const bytes=files.reduce((sum,p)=>sum+fs.statSync(path.join(root,p)).size,0);
const formulaFixture=require('./law-registry.fixture.cjs').formulas;
const fresh=()=>({...structuredClone(source),formulas:structuredClone(formulaFixture)});
const rows=d=>D.records(d);
const check=d=>validate(rows(d),d.knowledgeContexts);
const ctx=d=>d.knowledgeContexts;
const statement=(id,extra={})=>({id,kind:'definition',subject:'physics',domain:'kinematics',min_grade:9,name:['Audit '+id,'Проверка '+id],description:['Description','Описание'],...extra});
const resource=(id,extra={})=>({id,subject:'physics',domain:'kinematics',min_grade:9,name:['Resource '+id,'Ресурс '+id],description:['Description','Описание'],url:'https://example.org/'+id,...extra});
const add=(d,field,item)=>(ctx(d)[field]??=[]).push(item);
const law=(id,extra={})=>({...structuredClone(formulaFixture.formulas[0]),law_id:id,...extra});
function fetcher(revision,requests,broken){return async(url,options)=>{
 requests.push({url,cache:options?.cache,signal:options?.signal});
 if(url.startsWith('https://api.github.com/'))return {ok:true,json:async()=>({sha:revision})};
 const key=Object.keys(D.FILES).find(k=>url.endsWith('/'+D.FILES[k]));
 if(!key||key===broken)return {ok:false,status:404};
 return {ok:true,json:async()=>structuredClone(source[key])};
};}
test('current registered corpus is internally resolvable',()=>{assert.doesNotThrow(()=>check(fresh()));});
test('reference errors: duplicate rows, missing relation target, unsafe resource URL',()=>{
 let d=fresh();add(d,'statements',statement('audit'));add(d,'statements',statement('audit'));assert.throws(()=>check(d),/Duplicate/);
 d=fresh();add(d,'links',['formulas:P001','statements:nonexistent']);assert.throws(()=>check(d),/Missing link/);
 d=fresh();add(d,'resources',resource('bad',{url:'javascript:alert(1)'}));assert.throws(()=>check(d),/Invalid content/);
});
test('growth: 1000 statements, 100 resources, 50 posts and 1000 joins; same executable',()=>{
 const d=fresh(),start=performance.now();
 for(let i=0;i<1000;i++){add(d,'statements',statement('auditS'+i));add(d,'links',['resources:auditR'+(i%100),'statements:auditS'+i]);}
 for(let i=0;i<100;i++)add(d,'resources',resource('auditR'+i));
 for(let i=0;i<50;i++)add(d,'posts',{id:'auditP'+i,keep_members:true,static_series:true,name:['Post','Пост'],groups:[{name:['Group','Группа'],rules:Array.from({length:20},(_,j)=>({source:'statements',id:'auditS'+(i*20+j)}))}]});
 const items=rows(d),edges=validate(items,ctx(d));
 assert.equal(items.filter(r=>r.id.startsWith('auditS')).length,1000);
 assert.equal(items.filter(r=>r.id.startsWith('auditR')).length,100);
 assert.equal(edges.get('resources:auditR0').size,10);
 assert.equal(edges.get('statements:auditS999').size,1);
 console.log('growth test: '+items.length+' records, '+(performance.now()-start).toFixed(1)+' ms (data core, not browser rendering)');
});
test('same immutable SHA reuses the loaded snapshot inside a tab; changed SHA fetches all 12',async()=>{
 const a='a'.repeat(40),b='b'.repeat(40),requests=[];
 const first=await D.load('projection/content-registration',fetcher(a,requests));
 assert.equal(requests.length,13);assert(requests.slice(1).every(r=>r.url.includes('/'+a+'/')));
 requests.length=0;assert.equal(await D.load('projection/content-registration',fetcher(a,requests),first),first);assert.equal(requests.length,1);
 requests.length=0;const second=await D.load('projection/content-registration',fetcher(b,requests),first);assert.equal(requests.length,13);assert.equal(second.revision,b);
 await assert.rejects(D.load('projection/content-registration',fetcher(b,[], 'units'),first),/404/);
 assert.equal(first.revision,a);assert.equal(Object.keys(first.data).length,12);
});
test('list and generic static series share the law/block member contract; specialized scenes and quantities remain constrained',()=>{
 const d=fresh();
 const post=ctx(d).posts.find(p=>p.id==='structure-blocks');
 const keys=post.groups.flatMap(g=>g.rules.map(r=>r.source+':'+r.id));
 assert.deepEqual([...keys].sort(),rows(d).filter(r=>r.source==='blocks').map(r=>r.key).sort());
 assert.equal(new Set(keys).size,keys.length);
 const entry=(id,rules,extra={})=>({id,name:['Probe','Проверка'],groups:[{name:['Members','Участники'],rules}],...extra});
 add(d,'posts',entry('auditMixed',[{source:'blocks',id:'number'},{source:'formulas',id:'P035'}]));
 add(d,'posts',entry('auditStaticBlocks',[{source:'blocks',id:'expression'},{source:'blocks',id:'function'}],{static_series:true}));
 assert.doesNotThrow(()=>check(d));
 const missing=fresh();add(missing,'posts',entry('auditMissingBlock',[{source:'blocks',id:'missing'}]));assert.throws(()=>check(missing),/auditMissingBlock → blocks:missing/);
 const quantity=fresh();add(quantity,'posts',entry('auditQuantity',[{source:'quantities',id:'Q001'}]));assert.throws(()=>check(quantity),/auditQuantity → quantities:Q001/);
 const geometric=fresh(),scene=ctx(geometric).posts.find(p=>p.scene);scene.groups[0].rules[0]={source:'blocks',id:'number'};assert.throws(()=>check(geometric),/blocks:number/);
});
test('new study registrations are isolated and a law can bind to two scenarios',async()=>{
 const {studyCatalog,studies}=await import('../../Projection/scenes/studies.mjs');
 const base=studyCatalog(ctx(fresh()),formulaFixture.formulas);
 const context=structuredClone(ctx(fresh()));(context.studies??=[]).push({id:'auditStudy',sceneId:'translational',phenomenon:'circle',name:['Motion','Движение'],domains:['kinematics'],min_grade:9});
 const added={law_id:'auditLaw',scene_bindings:['straight','circle'].map(phenomenon=>({sceneId:'translational',phenomenon,graphIds:['v'],forms:['source']}))};
 const next=studyCatalog(context,[...formulaFixture.formulas,added]);
 assert.equal(next.studies.length,base.studies.length+1);assert(!studies.some(s=>s.id==='auditStudy'));
 assert.deepEqual(next.links('translational',id=>id==='auditLaw'?{source:'formulas',visible:true,unitSystem:'SI',formIds:['source'],weight:1}:null).map(x=>x.phenomenon).sort(),['circle','straight']);
 assert.throws(()=>studyCatalog({...context,studies:[...context.studies,context.studies.at(-1)]},[]),/Duplicate/);
 assert.throws(()=>studyCatalog(context,[{...added,scene_bindings:[{...added.scene_bindings[0],forms:['nonexistent']}]}]),/Invalid scene binding/);
});
test('reject missing stable ID in a new formula (rather than silently omitting it)',()=>{
 const d=fresh(),bad=law('auditLaw');delete bad.law_id;delete bad.id;d.formulas.formulas.push(bad);assert.throws(()=>check(d));
});
test('reject nonexistent domain of a newly registered resource',()=>{
 const d=fresh();add(d,'resources',resource('auditR',{domain:'__unknown_domain__'}));assert.throws(()=>check(d));
});
test('reject invalid grade in a new statement',()=>{
 const d=fresh();add(d,'statements',statement('auditS',{min_grade:'ninth'}));assert.throws(()=>check(d));
});
test('reject empty composition group (unreachable post)',()=>{
 const d=fresh();add(d,'posts',{id:'auditEmpty',name:['Empty','Пустой'],groups:[{name:['Group','Группа'],rules:[]}]});assert.throws(()=>check(d));
});
test('reject unregistered active formula form',()=>{
 const d=fresh();d.formulas.formulas.push(law('auditLaw',{school_presentation:{scalar_form:'missing_form',vector_form:null,vector_min_grade:null}}));assert.throws(()=>check(d));
});
test('reject nonexistent geometric object before rendering geometry series',()=>{
 const d=fresh();const g=ctx(d).geometry_rules.find(x=>x.givens?.length);assert(g);g.givens[0].objects[0]='auditMissingObject';assert.throws(()=>check(d));
});
test('public Pages registry requests allow HTTP cache storage across visits',async()=>{
 const requests=[];await D.load('dev',fetcher('a'.repeat(40),requests),null,true);assert.equal(requests.length,12);
 console.log('catalogue payload without HTTP compression: '+bytes+' bytes; cache modes: '+[...new Set(requests.map(r=>r.cache))].join(','));
 assert(requests.every(r=>r.cache!=='no-store'),'no-store bypasses persistent HTTP cache');
});
test('all registry downloads have a finite timeout/abort signal',async()=>{
 const requests=[];await D.load('dev',fetcher('a'.repeat(40),requests));assert.equal(requests.length,13);
 assert(requests.every(r=>r.signal instanceof AbortSignal),'catalogue GETs have no timeout signal');
});
test('registered blocks use their normal named projection in a list and a series, never ruleProjection',()=>{
 class El {constructor(tag,text,cls){Object.assign(this,{tag,text,cls,children:[]});}append(...es){this.children.push(...es)}}
 const make=(...args)=>new El(...args);
 const label=x=>Array.isArray(x)?x[1]:x;
 const forbidden=()=>{throw Error('A block is not a law or inference rule');};
 const projection=new Function('make','title','label','ruleProjection','activeForm','const registry=null;\n'+
  chunk('function mathFallback(','// Presentation-only logical layout')+
  chunk('function renderMath(','function svgEl(')+
  chunk('function knowledgeMemberProjection(','// Scene data describes')+
  'return knowledgeMemberProjection;')(make,r=>label(r.raw.name),label,forbidden,forbidden);
 for(const block of rows(fresh()).filter(r=>r.source==='blocks')){
  const node=projection(block);
  assert.equal(node.cls,'knowledge-context-formula');
  assert.equal(node.children[0].children[0].text,block.raw.name,block.key);
 }
});
test('generic static series exposes the same keyboard and gesture navigation as triangle series',()=>{
 class El{constructor(tag,text,cls){Object.assign(this,{tag,text,cls,children:[]});}append(...es){this.children.push(...es)}replaceChildren(...es){this.children=es}setAttribute(){}classList={toggle(){},add(){}}};
 const make=(...args)=>new El(...args);const el=make('article');el.querySelector=()=>make('button');const member={key:'statements:audit',raw:{}};const row={id:'audit',series:{post:{},groups:[{members:[member]}]}};
 const events=[];
 const f=new Function('make','title','label','button','knowledgeMemberProjection','studyTrack','studyEntries','settle','bindSceneNavigation','const t=(ru,en)=>ru;'+chunk('function seriesPosition(','function triangleSeries(')+chunk('function staticSeries(','function studyCard(')+'return staticSeries;')(make,r=>r.id||r.key,x=>x,(text,onclick,cls)=>Object.assign(make('button',text,cls),{onclick}),()=>make('p'),()=>({drag:()=>{},finish:d=>events.push(d)}),[row],()=>{},()=>events.push('bound'));
 const rendered=f(el,row);assert.equal(typeof rendered.navigateScene,'function','missing keyboard route (postLayer reads navigateScene)');assert(events.includes('bound'),'missing swipe binding');
});
