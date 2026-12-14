'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const policy=require('./content-policy.fixture.cjs');
const html=fs.readFileSync(path.resolve(__dirname,'../../Projection/index.html'),'utf8');
const code=html.slice(html.indexOf('const ProjectionData = '),html.indexOf('\n</script>'));
const D=new Function(code+'\nreturn ProjectionData;')();
const fixtures={quantities:{quantities:{}},usages:{usages:{}},units:{units:{}},domains:{domains:{}},formulas:{formulas:[]},filters:{subjects:[{}]},presentation:{tree:{}},blocks:{blocks:{}},transformations:{rules:[]},inference:{rules:[]},knowledgeContexts:{posts:[]}};
const fetcher=p=>async url=>{const k=Object.keys(D.FILES).find(k=>url.endsWith('/'+D.FILES[k]));assert.ok(k);return {ok:true,json:async()=>k==='contentPolicy'?p:fixtures[k]};};
(async()=>{
 assert.equal(D.FILES.contentPolicy,'Projection/content-policy.json');
 const ref='projection/content-policy',snapshot=await D.load(ref,fetcher(policy));
 assert.equal(Object.keys(snapshot.data).length,12);
 assert.deepEqual(snapshot.data.contentPolicy,policy);
 for(const invalid of [undefined,{}, {...policy,school:{...policy.school,past_decay:0}}]){
  await assert.rejects(D.load(ref,fetcher(invalid)));
  await assert.rejects(D.load(ref,fetcher(invalid),snapshot));
 }
 assert.deepEqual(snapshot.data.contentPolicy,policy);
 for(const s of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(s[1]);
 console.log('PASS external policy loading, rejection, previous snapshot, and script syntax');
})().catch(e=>{console.error(e);process.exitCode=1;});
