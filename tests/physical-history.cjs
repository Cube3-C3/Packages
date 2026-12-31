const fs=require('fs'),vm=require('vm');
globalThis.location={search:'',protocol:'file:'};
globalThis.self=globalThis;
const html=fs.readFileSync(require('path').join(__dirname,'../Matchin/build/Matchin.html'),'utf8');
const scripts=[...html.matchAll(/<script data-proof-runtime>([\s\S]*?)<\/script>/g)];
for (let i=0;i<scripts.length;i++){
 if(i===scripts.length-1)vm.runInThisContext(`
  const originalInstall=installMatchinProofWorker;
  installMatchinProofWorker=(core,dimensions,equivalence)=>{
   originalInstall(core,dimensions,equivalence);
   globalThis.Matchin={physics:core.physics,physicsHistory:dimensions,registry:core.registry,equivalence,fieldRegistry:core.fields.dotchinRegistry,Editor:core.fields.FieldsEditor};
  };`);
 vm.runInThisContext(scripts[i][1],{filename:'runtime-'+i+'.js'});
}
(async()=>{
 await Matchin.physics.store.load();
 console.log(Matchin.physics.store.status,Matchin.physics.store.error,Matchin.physics.store.source?.revision);
 const assert=require('node:assert/strict');
 const M=Matchin, registry=M.fieldRegistry;
 function read(text){
   const view=new M.Editor({registry,cache:false}).dispatch({type:'INSERT',text,origin:'PASTE'});
   assert.ok(view.complete&&!view.rejection,text);
   return view.expressionTree;
 }
 function check(a,b,expected,autoODZ=true,domain='mechanics'){
   const physicsSession=M.physics.createSession();
   physicsSession.setContext({domains:[domain]});
   const reference=read(a),candidate=read(b),options={registry,physicsSession,autoODZ};
   M.physicsHistory.resolve(reference,{...options,complete:true});
   const start=M.equivalence.evaluate(reference,reference,undefined,options);
   const result=a===b?start:M.equivalence.evaluate(reference,candidate,undefined,{...options,
     initialPhysics:start.semanticSnapshot,previousTree:reference,preservedSemanticDomain:start.preservedSemanticDomain});
   console.log(a,b,autoODZ,result.accepted,result.conditional,result.statementProof?.classification,result.factors.at(-1).reason,result.domainHistory?.addedConditions.map(c=>c.source));
   if(result.accepted!==expected)console.log(result.statementProof?.scope?.dimensionStatus,result.statementProof?.forward.reason,JSON.stringify(reference).slice(0,800));
   assert.equal(result.accepted,expected);
   if(a!==b)assert.ok(start.accepted);
   return {result,reference,candidate,options,start};
 }
 check('s=vt','s=vt',true);
 assert.ok(JSON.stringify(read('2t')).includes('dimension_unit'));
 check('s=v*t','s/t=v',true);
 const step=check('s=vt','s/t=v',true);
 assert.ok(step.result.conditional);
 const back=M.equivalence.evaluate(step.reference,step.reference,undefined,{...step.options,
   initialPhysics:step.start.semanticSnapshot,previousTree:step.candidate,previousPhysics:step.result.semanticSnapshot,
   preservedSemanticDomain:step.result.preservedSemanticDomain});
 console.log('back',back.accepted,back.conditional,back.preservedSemanticDomain?.conditions.map(c=>c.source));
 assert.ok(back.accepted&&back.conditional&&back.preservedSemanticDomain.conditions.some(c=>c.source==='auto-physical-divisor'));
 check('s=vt','s/t=v',false,false);
 check('s=vt','s/t=2*v',false);
 check('R=N_[A]*k_[B]','k_[B]=R/N_[A]',true,true,'statistical_physics');
 for(const a of ['R=N_[A]*k_[B]','R=2*N_[A]*k_[B]','R=1,000001*N_[A]*k_[B]'])
   check(a,a,a.startsWith('R=N'),true,'statistical_physics');
 for(const [text,valid] of [
   ['2*S=2*π*R^2',true],['S=3*π*R^2+x-x',false],['S=π*R^2*1,000001',false]
 ])check(text,text,valid,true,'geometry');
 // The principal root has the sign of |cos|. Only the original scope
 // may supply the missing sign condition, never the candidate itself.
 {
   const work='A=F*s*cos(α)';
   const {reference,start,options}=check(work,work,true);
   const sign=read('cos(α)≥0');
   const guard=M.physicsHistory.project(sign,M.physicsHistory.inspect(sign,{
     session:options.physicsSession,registry
   })).tree;
   for(const [text,positive,expected] of [
     ['A=F*s*sqrt(1-sin(α)^2)',true,true],
     ['A=F*s*sqrt(1-sin(α)^2)',false,false],
     ['A=2*F*s*sqrt(1-sin(α)^2)',true,false]
   ]){
     const result=M.equivalence.evaluate(reference,read(text),undefined,{...options,
       previousTree:reference,initialPhysics:start.semanticSnapshot,
       preservedSemanticDomain:start.preservedSemanticDomain,assumptions:positive?[guard]:[]});
     assert.equal(result.accepted,expected,text);
     if(expected)assert.equal(result.statementProof.substitution.direction,'principal-root');
   }
 }
})().catch(error=>{console.error(error);process.exitCode=1});
