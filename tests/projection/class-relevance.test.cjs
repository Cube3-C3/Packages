'use strict';
require('./content-policy.fixture.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname,'../../Projection/index.html'),'utf8');
const code=html.slice(html.indexOf('function classWeight('),html.indexOf('function schoolUsageVisible('));
const {classWeight,weightedSequence}=new Function(code+'\nreturn {classWeight,weightedSequence};')();
let checks=0;
function check(v,m){assert.ok(v,m);checks++;}
for(let g=5;g<=11;g++)for(let m=5;m<=11;m++){
 const d=m-g,expected=d>1?0:d===1?.15:2**d;
 check(classWeight(m,String(g))===expected,'grade profile '+g+' / '+m);
}
check(classWeight(null,'7')===0&&classWeight(undefined,'7')===0,'ungraded roles outside school');
check(classWeight(null,'all')===1,'all restores every role');
const items=Array.from({length:7},(_,i)=>({id:String(i+5),grade:i+5}));
for(let g=5;g<=11;g++)for(let seed=0;seed<128;seed++){
 const weight=r=>classWeight(r.grade,String(g)),key=r=>r.id;
 const seq=weightedSequence(items,weight,key,seed);
 check(seq.length===items.filter(r=>weight(r)>0).length,'complete queue');
 check(new Set(seq.map(key)).size===seq.length,'no repeated knowledge');
 check(seq.every(r=>r.grade<=g+1),'hard horizon');
 check(seq.map(key).join()===weightedSequence(items.slice().reverse(),weight,key,seed).map(key).join(),'stable across rerenders');
}
const sample=[{id:'current',grade:7},{id:'past',grade:6},{id:'future',grade:8}];
const first={current:0,past:0,future:0};
for(let seed=0;seed<12000;seed++)first[weightedSequence(sample,r=>classWeight(r.grade,'7'),r=>r.id,seed)[0].id]++;
for(const r of sample){const observed=first[r.id]/12000,expected=classWeight(r.grade,'7')/1.65;check(Math.abs(observed-expected)<.025,'weighted first-place frequency '+r.id);}
console.log('PASS',checks,'checks; first-place frequencies',first);
