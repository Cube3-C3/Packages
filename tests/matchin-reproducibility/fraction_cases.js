(async()=>{
 const T=Matchin.tasks,P=T.catalog.fractions,ids=P.forms.map(f=>f.id);
 const seed=n=>()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
 const check=(v,m)=>{if(!v)throw Error(m)};
 check(P.targets.map(t=>t.id).sort().join()==='finite,mixed,reduced','three goals');
 const stats={},rng=seed(417);
 for(const mix of [0,.3,1]){
   const counts=[0,0,0,0],forms=[0,0,0];
   let combined=0;
   const profile={...P,mix,operations:P.operations.slice(0,4)};
   for(let i=0;i<10000;i++){
     let plan;
     try{plan=T.plan(profile,ids,rng,64)}catch(e){if(!e.message.includes('делитель'))throw e;i--;continue}
     const c=plan.composition;
     counts[P.operations.findIndex(o=>o.id===c.operation)]++;
     forms[P.forms.findIndex(f=>f.form===c.operands[0].form)]++;
     if(c.operands[0].form!==c.operands[1].form)combined++;
   }
   check(Math.abs(combined/10000-mix)<.02&&counts.every(c=>Math.abs(c-2500)<180)&&forms.every(c=>Math.abs(c-3333)<190),JSON.stringify({counts,forms,combined}));
   stats[mix]={combined,counts,forms};
 }
 // Hold compatibility constant to measure unequal target and parameter weights.
 const custom=structuredClone(P);
 custom.mix=0;
 custom.forms[2].parameters={sign:{values:[1]},whole:{values:[0]},places:{values:[1]},digit:{values:[2]}};
 custom.forms[0].parameters={sign:{values:[1]},n:{values:[1]},d:{values:[4]}};
 custom.operations=[custom.operations[0],custom.operations[2]];

 custom.operations[1].weight=6;
 custom.targets=custom.targets.filter(t=>['finite','reduced'].includes(t.id));
 custom.targets[0].weight=1;custom.targets[1].weight=3;
 const counts={multiply:0,negative:0,finite:0};
 for(let i=0;i<10000;i++){
   const {composition:c}=T.plan(custom,[ids[0],ids[2]],rng,64);
   check(c.mode==='homogeneous','homogeneous profile');
   counts.multiply+=Number(c.operation==='multiply');
   counts.negative+=Number(c.operands[0].params.sign<0);
   counts.finite+=Number(c.target==='finite');
 }
 check(Math.abs(counts.multiply-7500)<180&&counts.negative===0&&Math.abs(counts.finite-7500)<180,JSON.stringify(counts));
 stats.weighted=counts;
 const draw=(profile,available,n)=>T.generate({profile,ids:available,id:available[0]},seed(n));
 const eq=Matchin.equivalence;
 const read=text=>{const f=Matchin.createField(100,300);try{const v=f.editor.dispatch({type:'INSERT',text,origin:'PASTE'});check(v.complete&&!v.rejection,text);return v.expressionTree}finally{f.destroy()}};
 const family={reduced:'ordinary',finite:'decimal',mixed:'mixed'};
 for(let mask=1;mask<8;mask++){
   const subset=ids.filter((_,i)=>mask&(1<<i));
   const allowed=P.forms.filter(f=>subset.includes(f.id)).map(f=>f.form);
   for(let i=1;i<=16;i++){
     const c=draw(P,subset,i*937).composition;
     check(allowed.includes(family[c.target])&&c.operands.every(o=>allowed.includes(o.form)),JSON.stringify(c));
   }
 }
 const seen=new Set();
 for(const op of P.operations){
   const profile={...P,operations:[op]};
   for(let i=1;i<=200&&[...seen].filter(k=>k.startsWith(op.id+':')).length<(op.arity===2?9:op.id==='convert'?6:1);i++){
     const n=i*937;
     const task=draw(profile,ids,n),c=task.composition;
     const key=op.id+':'+c.operands.map(o=>o.form).join('/')+(op.id==='convert'?'/'+({finite:'decimal',periodic:'decimal',improper:'ordinary',reduced:'ordinary',mixed:'mixed'})[c.target]:'');
     if(seen.has(key))continue;
     check(JSON.stringify(c)===JSON.stringify(draw(profile,ids,n).composition),key);
     const random=seed(n);
     let plan;
     for(let j=0;j<P.attempts;j++){
       try{plan=T.plan(profile,ids,random,64);if(plan.structure===task.structure&&plan.target.id===c.target)break}catch{}
     }
     const a=read(task.structure),b=read(plan.example);
     check(eq.evaluate(a,b).fullyVerified&&eq.evaluate(b,a).fullyVerified,key+' '+task.structure+' '+plan.example);
     seen.add(key);
   }
 }
 check(seen.size===43,JSON.stringify([...seen]));
 for(const chain of [
   ['(-1/2)+0,75','-2/4+3/4','1/4','0,25'],
   ['(1+3/4)+0,5','7/4+1/2','9/4','(2+1/4)'],
   ['1/3+2/3','3/3','1'],['-7/3','-(2+1/3)','-2,(3)']
 ]){
   for(let i=0;i<chain.length;i++)for(let j=0;j<chain.length;j++)if(i!==j)
     check(eq.evaluate(read(chain[i]),read(chain[j])).fullyVerified,chain[i]+' → '+chain[j]);
 }
 const invalid=structuredClone(P);
 invalid.forms[0].parameters.d={values:[0]};
 invalid.attempts=2;
 let failed=false;
 try{draw(invalid,[ids[0]],3)}catch(e){failed=e.message.includes('Не удалось составить')}
 check(failed,'zero denominator');
 for(const [text,type,ok] of [['-1','mixed',false],['1/2','mixed',false],['(1+2/4)','mixed',false],
   ['(1+1/2)','mixed',true],['1+1/2','mixed',false],['2/4','exact',true],['2/4','reduced',false],
   ['0,00001','finite',true],['0,1(6)','periodic',true],['0,16667','periodic',false]])
   check(T.matches({representation:type},read(text))===ok,text+' '+type);
 const send=async(f,text)=>{
   f.act({type:'REPLACE',start:0,end:f.editor.view().text.length,text,origin:'PASTE'});
   for(let i=0;f.proofPending&&i<500;i++)await new Promise(r=>setTimeout(r,10));
 };
 for(const [form,n,d,target,answer,wrong] of [
   ['ordinary',1,4,'finite','0,25','0,26'],
   ['ordinary',1,16,'finite','0,0625','0,0626'],
   ['ordinary',7,3,'mixed','(2+1/3)','(2+2/3)'],
   ['mixed',1,2,'reduced','3/2','5/2'],
   ['ordinary',4,8,'reduced','1/2','1/3']
 ]){
   const backup=structuredClone(P);
   const item=P.forms.find(f=>f.form===form);
   item.parameters.n={values:[n]};item.parameters.d={values:[d]};
   P.operations=P.operations.filter(o=>o.id===(n===4?'reduce':'convert'));
   P.targets=P.targets.filter(t=>t.id===target);
   const dest=P.forms.find(f=>f.form===({finite:'decimal',mixed:'mixed',reduced:'ordinary'})[target]);
   P.forms=[item,...P.forms.filter(f=>f!==item)];
   const f=await T.start({ids:[item.id,dest.id]},()=>0);
   check(f,target+' '+T.lastError);
   await send(f,wrong);check(!f.taskCompleted&&!f.transformationHistory.lastResult.accepted,'wrong '+target);
   if(n===1&&d===4){await send(f,'2/8');check(!f.taskCompleted&&f.transformationHistory.lastResult.accepted,'wrong form')}
   await send(f,answer);check(f.taskCompleted,'finish '+target+' '+f.state.title);
   f.destroy();Object.assign(P,backup);
 }
 return {cases:seen.size,flow:5,stats};
})()
