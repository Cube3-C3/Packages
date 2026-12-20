'use strict';
require('./content-policy.fixture.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const readJson=p=>JSON.parse(read(p));
const html=read('Projection/index.html'),catalog=require('./formula-catalog.fixture.cjs');
// Freeze the grade distribution of the initial 48 laws independently of new families.
const rows=catalog.formulas.filter(law=>/^P\d+$/.test(law.law_id)&&Number(law.law_id.slice(1))<=48).map(raw=>({source:'formulas',id:raw.law_id,key:'formulas:'+raw.law_id,raw}));
const chunk=(a,b)=>{const start=html.indexOf(a),end=html.indexOf(b,start);assert.ok(start>=0&&end>start,a);return html.slice(start,end);};
const filter={grade:'all'},snapshot={data:{knowledgeContexts:readJson('math_data/knowledge.contexts.json')}};
const code=chunk('const formsFor=','function renderFormula(')+chunk('function classWeight(','let relevanceSeed=')+chunk('function knowledgeKey(p)','function collapseKnowledgePosts(records)')+chunk('const circuitKey=','function circuitTitle()');
const api=new Function('filter','snapshot',code+'\nconst schoolTopicMatches=()=>true,author=null,view="feed",title=r=>r.id,feedPriority=()=>0,rowDomains=r=>[r.raw.domain],searchText=r=>r.id;return {gradeVisible,relevanceWeight,circuitPairs,circuitStudy,schoolFormId,activeForm};')(filter,snapshot);
const byId=id=>rows.find(r=>r.id===id);
let checks=0;const check=(v,m)=>{assert.ok(v,m);checks++;};
check(rows.length===48&&new Set(rows.map(r=>r.id)).size===48,'coverage');
check(rows.every(r=>r.raw.min_grade===null||Number.isInteger(r.raw.min_grade)&&r.raw.min_grade>=7&&r.raw.min_grade<=12),'explicit grades');
const expected={5:[0,0],6:[3,0],7:[18,5],8:[25,5],9:[31,6],10:[48,7],11:[48,7],12:[48,7],all:[48,7]};
for(const [g,[n,pairs]] of Object.entries(expected)){
 filter.grade=g;
 const visible=rows.filter(api.gradeVisible),circuit=api.circuitStudy(rows);
 check(visible.length===n,'law count '+g);
 check((circuit?.circuitPairs.length||0)===pairs,'circuit pairs '+g);
 const members=circuit?.circuitPairs.flatMap(p=>[p.series,p.parallel])||[];
 const expanded=[...visible.filter(r=>!members.includes(r)),...members];
 check(expanded.length===n&&new Set(expanded.map(r=>r.key)).size===n,'all accessible laws once '+g);
 check(expanded.every(api.gradeVisible),'no hidden law through composite '+g);
 for(const r of rows)check(api.relevanceWeight(r)===(g==='all'?1:r.raw.min_grade===null||r.raw.min_grade>Number(g)+1||!api.schoolFormId(r,g)?0:r.raw.min_grade===Number(g)+1?.15:2**(r.raw.min_grade-Number(g))),'weight '+g+' / '+r.id);
 if(circuit){
  check(api.relevanceWeight(circuit)===Math.max(...circuit.circuitPairs.flatMap(p=>[api.relevanceWeight(p.series),api.relevanceWeight(p.parallel)])),'group weight '+g);
  check(circuit.key==='etudes:series-parallel'&&circuit.source==='etudes','construction identity '+g);
  check(circuit.circuitPairs.every(p=>api.gradeVisible(p.series)&&api.gradeVisible(p.parallel)),'no hidden pairs '+g);
 }
}
filter.grade='7';
check(api.gradeVisible(byId('P012'))&&!api.gradeVisible(byId('P011')),'lever before general torque');
check(api.gradeVisible(byId('P018')),'thermal law despite later absolute-temperature role');
filter.grade='9';
check(!api.gradeVisible(byId('P010'))&&!api.gradeVisible(byId('P017')),'full optics and oscillator equations beyond horizon');
check(api.gradeVisible(byId('P041')),'conductance in school');
filter.grade='6';
check(!api.gradeVisible(byId('P041')),'conductance beyond horizon');
filter.grade='8';
check(api.relevanceWeight(byId('P041'))===1,'conductance grade 8');
filter.grade='all';
check(api.gradeVisible(byId('P041')),'all retains conductance');
for(const script of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(script[1]);
console.log('PASS',checks,'physical law context checks');
