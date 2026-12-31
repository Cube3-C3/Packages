async ({groups,identities,fullSearch})=>{
  const {physics,equivalence:e,tasks:t}=Matchin;
  const {catalog}=t, rt=__MatchinMathRuntime;
  const read=text=>{
    const ed=new Mathin.Editor({cache:false,fractionShells:true});
    try{
      const v=ed.dispatch({type:'INSERT',text,origin:'PASTE'});
      if(!v.complete||v.rejection||v.pending||v.rollback||v.drafts.length)throw Error('Incomplete '+text);
      return v.expressionTree;
    }finally{ed.dispose();}
  };
  let failures=0, sample;
  async function check(group,id,source,target,expected,depth,goal,domain,assumptions){
    const row={group,id,depth,expected,domain,assumptions,sample};
    try{
      const tree=x=>typeof x==='string'?read(x):x;
      const label=x=>typeof x==='string'?x:rt.toAST(x);
      row.source=label(source);
      row.target=label(target);
      const a=tree(source), b=tree(target);
      const options={registry:Mathin.registry,solutionSets:group==='education',autoODZ:false,
        assumptions:assumptions?.map(read)};
      if(domain)options.initialSemanticDomain=e.deriveRestrictions(read(domain),Mathin.registry);
      // Record the bounded negative stress pass separately from normal proofs.
      if(!fullSearch&&!expected&&['physics','geometry','functional','transfer'].includes(group))
        row.logicLimits=options.logicLimits={max_states:12,max_transitions:24,max_depth:3};
      const start=performance.now();
      const proof=e.evaluate(a,b,undefined,options);
      row.ms=performance.now()-start;
      row.classification=proof.statementProof?.classification;
      row.accepted=proof.accepted;
      row.verified=proof.fullyVerified;
      row.method=proof.method;
      row.reason=proof.statementProof?.forward?.reason;
      row.factors=proof.factors.filter(f=>!f.ok).map(f=>[f.id,f.status]);
      if(goal)row.goal=t.matches(goal,b);
      row.status=(expected?row.accepted&&row.verified&&row.goal!==false:!row.accepted)?'PASS':'FAIL';
    }catch(error){row.error=error.message;row.status='FAIL';}
    failures+=Number(row.status==='FAIL');
    await save(row);
  }
  /* oracle */
  if(groups.includes('transfer')){
    // Nonzero divisors are explicit hypotheses, never inferred from an answer.
    for(const [id,mid,target,bad,guards] of [
      ['P001','2*v*t=2*s','s-v*t=0','s+v*t=0',[]],
      ['P119','ε=a_[τ]/R','2*ε=2*a_[τ]/R','ε=R/a_[τ]',['R≠0']],
      ['P120','ε=M/I','2*M/I=2*ε','ε=I/M',['I≠0']],
      ['P121','2*I=m*R^2','m=2*I/R^2','m=I/R^2',['R≠0']],
      ['G003','P/2=a+b','b=P/2-a','b=P/2+a',[]],
      ['G009','2*S=a*h','h=2*S/a','h=S/a',['a>0']],
      ['G012','2*S=(a+b)*h','b=2*S/h-a','b=S/h-a',['h>0']],
      ['G032','3*V=S_[осн]*h','h=3*V/S_[осн]','h=V/S_[осн]',['S_[осн]>0']]
    ]){
      const [tree]=physics.readPhysicalForm(id).trees;
      for(const [depth,text,ok] of [[2,mid,true],[3,target,true],[3,bad,false]]){
        await check('transfer',id,tree,text,ok,depth,null,null,guards);
      }
    }
  }
  if(groups.includes('operations')){
    // Exercise EDIT itself, then compare the unsimplified result to the original.
    for(const ops of [['+5','*2','-4'],['-3','/2','+7'],['*3','/2','-1']]){
      const ed=new Mathin.Editor({cache:false});
      try{
        const source='2*x+3=9';
        ed.dispatch({type:'INSERT',text:source,origin:'PASTE'});
        for(const [i,op] of ops.entries()){
          const result=Matchin.systemAutopilot.apply(ed,op);
          if(!result.ok)throw Error(op+' '+result.reason);
          if(i)await check('operations',ops.slice(0,i+1).join(' '),source,result.view.expressionTree,true,i+1);
        }
      }finally{ed.dispose();}
    }
  }
  if(groups.includes('functional')){
    const rules=physics.store.catalogue.math.transformations.rules.filter(r=>/^FBS\d+$/.test(r.legacy_id??r.id));
    if(rules.length!==64)throw Error('Missing functional rules');
    const glyph={eq:'=',lt:'<',le:'≤',gt:'>',ge:'≥'};
    const opposite={eq:'≠',lt:'≥',le:'>',gt:'≤',ge:'<'};
    for(const rule of rules){
      const i=Number((rule.legacy_id??rule.id).slice(3)), single=rule.connection==='implication';
      const negative=[3,5,7,9,11,38,40,42,44,46].includes(i);
      const mixed=[29,31,33,35].includes(i);
      const base=[49,51,53,55,58,60,62,64].includes(i)?'(1/2)':'2';
      const assumptions=single?[]:[negative?'x<0':'x>0',negative||mixed?'y<0':'y>0'];
      const f=x=>i<=11?x+'^2':i<=16?x+'^3':i<=21?'root('+x+';2)':i<=26?'root('+x+';3)':
        i<=35?'1/'+x:i<=46?'|'+x+'|':i<=55?base+'^'+x:'log('+base+';'+x+')';
      for(const depth of [2,3]){
        const affine=x=>'2*'+x+(depth===3?'+3':'');
        const source=affine('x')+glyph[rule.lhs[0]]+affine('y');
        const result=f('x')+glyph[rule.rhs[0]]+f('y');
        await check('functional',rule.id,source,result,!single,depth,null,null,assumptions);
        if(!single)await check('functional',rule.id,source,f('x')+opposite[rule.rhs[0]]+f('y'),false,depth,null,null,assumptions);
      }
    }
  }
  const seed=n=>()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
  if(groups.includes('education')){
    const ids=[...catalog.tasks,...catalog.legacyFractions,...catalog.fractions.forms].map(r=>r.id).concat('V001');
    for(const id of ids){
      const row=t.select(catalog,{id});
      for(let i=1;i<=8;i++){
        sample=937*i;
        const random=()=>seed(sample);
        const instance=t.generate(row,random());
        const {substitutions:s,goal}=instance;
        const source=instance.structure.replaceAll(' ','');
        const {a,b,c,d,x,m,n,y}=s;
        let target,mid;
        if(row.profile){
          const rng=random();
          for(let j=0;j<row.profile.attempts;j++){
            let plan;
            try{plan=t.plan(row.profile,row.ids,rng,64);}catch{continue;}
            if(plan.structure===instance.structure&&plan.target.id===goal.representation){
              target=plan.example;
              mid=2n*plan.result.n+'/'+(2n*plan.result.d);
              break;
            }
          }
        }else if(id==='V001'){
          target='x_1+x_2='+rational(-b,a)+'∧x_1*x_2='+rational(c,a);
          mid='x_1+x_2=-'+(2*b)+'/'+(2*a)+'∧x_1*x_2='+(2*c)+'/'+(2*a);
        }else{
          [target]=solution(id,s);
          const power=x+'^';
          if(id.startsWith('IN')){
            const signs='><≥≤≠';
            const k=Number(id.slice(2))-1;
            mid=k<5?a+'*'+x+signs[k]+(c-b):k<10?
              a+'*'+x+'^2+('+b+')*'+x+signs[k-5]+(-c):
              a+'*'+x+'>'+(c-b)+(k===10?'∧':'∨')+d+'*'+x+'≤'+(n-m);
          }else mid={
            EQ001:a+'*'+x+'='+(c-b),EQ002:(a-c)+'*'+x+'='+(d-b),
            EQ003:x+'+'+b+'='+rational(c,a),EQ004:x+'/'+a+'='+(c-b),
            EQ005:b+'*'+x+'='+a,EQ006:'|'+x+'|='+Math.sqrt(a),
            EQ007:x+'='+Math.sqrt(b)+'-'+a+'∨'+x+'=-'+Math.sqrt(b)+'-'+a,
            EQ008:power+'2='+a*a,EQ009:x+'='+a+'+'+b+'∨'+x+'='+a+'-'+b,
            EQ010:power+'1='+a+'^'+b,EQ011:x+'+'+b+'='+c,EQ012:x+'+'+a+'='+b*b,
            EX001:a*(b+c)+'-'+d,EX002:'('+a*d+'+'+c*b+')/'+(b*d),EX003:b+'*2/('+c+'*2)',
            EX004:'('+a+'+'+b+')*'+x,EX005:a+'*'+x+'+'+a+'*'+b,
            EX006:'('+y+'+'+x+')*'+a,EX007:a*a+'*'+power+'2+'+2*a*b+'*'+x+'+'+b+'^2',
            EX008:a*a+'*'+power+'2-'+2*a*b+'*'+x+'+'+b+'^2',
            EX009:power+'('+m+'+'+n+')',EX010:power+'('+m+'-'+n+')',
            EX011:power+'('+m+'*'+n+')',EX012:'1/('+power+'('+n+'-1)*'+x+')',
            EX013:'sqrt('+Math.sqrt(a)+'^2)',EX014:'|'+b+'+'+a+'*'+x+'|',
            EX015:b+'+'+a+'*'+x,EX016:'-('+(a-b)+')',
            EX017:'cos('+a+'*'+x+')^2+sin('+a+'*'+x+')^2',
            EX018:'log('+a+';'+a**b+')',EX019:'log('+a+';'+b+'*'+c+')',
            EX020:'log('+a+';'+2*b+'/'+(2*c)+')',EX021:'log('+a+';'+b+'^'+n+')',
            EX022:'log(2;'+b+')/log(2;'+a+')'
          }[id];
        }
        if(!mid||!target)throw Error('Missing oracle '+id);
        await check('education',id,source,mid,true,2);
        await check('education',id,source,target,true,3,goal);
        const complement={'>':'≤','<':'≥','≥':'<','≤':'>','≠':'=','∧':'∨','∨':'∧'};
        const bad=id.startsWith('IN')?target.replace(/[><≥≤≠∧∨]/gu,c=>complement[c]):id.startsWith('EQ')?
          (target.includes('∨')?target.split('∨')[0]:target+'+1'):
          id==='V001'?target+'+1':'('+target+')+1';
        await check('education',id,source,bad,false,3);
      }
    }
  }
  sample=undefined;
  if(groups.includes('operations')){
    for(const [a,b,c,d] of [
      ['3*x+6=21','3*x=15','x=5','x=9'],
      ['-2*x+5>9','-2*x>4','x<-2','x>-2'],
      ['(x-1)/3=2','x-1=6','x=7','x=5'],
      ['x^2-5*x+6=0','(x-2)*(x-3)=0','x=2∨x=3','x=2'],
      ['x*(x-1)=0','x^2=x','x=0∨x=1','x=1'],
      ['x=3','2*x+2=8','6*x+6=24','x^2=9'],
      ['x=2','x+1=3','-3*x-3=-9','0*x=0'],
      ['x/y=2','x=2*y','3*x-6*y=0','x=2'],
      ['2*x+1=5','4*x+2=10','4*x=8','x/x=1'],
      ['x<2','2*x+1<5','-2*x-1>-5','x^2<4']
    ]){
      await check('operations',a,a,b,true,2);
      await check('operations',a,a,c,true,3);
      await check('operations',a,a,d,false,3);
    }
  }
  if(groups.some(g=>["physics","geometry"].includes(g))&&physics.store.catalogue.physicalLaws.length!==172)throw Error("Incomplete formula registry");
  for(const law of physics.store.catalogue.physicalLaws){
    const id=law.law_id, group=law.domain==='geometry'?'geometry':'physics';
    if(!groups.includes(group))continue;
    for(const form of ['source',...(law.forms?.variants||[]).map(f=>f.id)]){
      const {trees}=physics.readPhysicalForm(id,form);
      for(const [index,tree] of trees.entries()){
        const key=id+'/'+form+'/'+index;
        const scale=x=>['mul',['int','2'],x];
        function transform([op,a,b],depth,valid){
          if(op==='logic:∧')return [op,transform(a,depth,valid),transform(b,depth,true)];
          const flip={eq:'eq',le:'ge',ge:'le',lt:'gt',gt:'lt'};
          if(!flip[op])throw Error(key+' '+op);
          const l=depth===2?scale(b):['sub',scale(b),scale(a)];
          const r=depth===2?scale(a):['int','0'];
          return [flip[op],l,valid?r:['add',r,['int','1']]];
        }
        for(const depth of [2,3]){
          for(const valid of [true,false]){
            const target=rt.fromAST(transform(rt.toAST(tree),depth,valid));
            await check(group,key,tree,target,valid,depth);
          }
        }
      }
    }
  }
  if(groups.includes('trig'))for(const [id,[formula]] of Object.entries(identities)){
    const [a,b]=formula.replaceAll('−','-').replaceAll(' ','').split('⇔');
    for(const [depth,source,target] of [[2,'2*('+a+')+('+a+')','3*('+b+')'],[3,'2*('+a+')+('+a+')-('+a+')','2*('+b+')']]){
      // A tangent expansion is invalid on the full domain of tan(a+b).
      // Supply the poles of each term and the denominator as explicit exclusions.
      const domain={
        T010:'tan(a+b)+tan(a)+tan(b)+1/(1-tan(a)*tan(b))',
        T011:'tan(a-b)+tan(a)+tan(b)+1/(1+tan(a)*tan(b))',
        T014:'tan(2*x)+tan(x)+1/(1-tan(x)^2)'
      }[id];
      if(domain)await check('trig',id,source,target,false,depth);
      await check('trig',id,source,target,true,depth,null,domain);
      await check('trig',id,source,target+'+1',false,depth,null,domain);
    }
  }
  return failures;
}
