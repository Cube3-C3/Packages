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
for(let g=5;g<=12;g++)for(let m=5;m<=12;m++){
 const d=m-g,expected=d>1?0:d===1?.15:2**d;
 check(classWeight(m,String(g))===expected,'grade profile '+g+' / '+m);
}
check(classWeight(null,'7')===0&&classWeight(undefined,'7')===0,'ungraded roles outside school');
check(classWeight(null,'all')===1,'all restores every role');
const items=Array.from({length:8},(_,i)=>({id:String(i+5),grade:i+5}));
for(let g=5;g<=12;g++)for(let seed=0;seed<128;seed++){
 const weight=r=>classWeight(r.grade,String(g)),key=r=>r.id;
 const seq=weightedSequence(items,weight,key,seed);
 check(seq.length===items.filter(r=>weight(r)>0).length,'complete queue');
 check(new Set(seq.map(key)).size===seq.length,'no repeated knowledge');
 check(seq.every(r=>r.grade<=g+1),'hard horizon');
 check(seq.map(key).join()===weightedSequence(items.slice().reverse(),weight,key,seed).map(key).join(),'stable across rerenders');
}
// Empirical first-place probabilities should track normalized weights on every level.
for(let g=5;g<=12;g++){
 const weight=r=>classWeight(r.grade,String(g));
 const sum=items.reduce((total,row)=>total+weight(row),0);
 const first=new Map(items.map(row=>[row,0]));
 for(let seed=0;seed<12000;seed++){
  const winner=weightedSequence(items,weight,r=>r.id,seed)[0];
  first.set(winner,first.get(winner)+1);
 }
 for(const row of items){
  const observed=first.get(row)/12000,expected=weight(row)/sum;
  check(Math.abs(observed-expected)<.025,'weighted first-place frequency '+g+' / '+row.id);
 }
}
console.log('PASS',checks,'checks including first-place frequencies for levels 5–12');
