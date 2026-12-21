'use strict';

const createMatchinPhysicalChecks = ({registry:measurementRegistry, expansion, defaultCatalogue, algebra, dimensions, domain, compareRegistered}) => {
const {Algebra,unwrap,variableInfo,treeMatch}=algebra;
const {abs,gcd,q,ONE,ZERO,qa,qm,qn,qi,sameQ}=matchinRationals;
const {merge,physicalRestrictions,solutionRangeMatch}=domain;
const key=JSON.stringify;
const unwrapEquation=n=>{while(n?.kind==='expression'||n?.kind==='group')n=n.children?.[0];return n;};

// Physical fragment agreement is a second, explicitly labelled proof route.
// It reads normalized scalar trees; only its detached proof contains masks.
function physicalTreeMatch(reference,candidate,physics,options={}){
  const base={id:'trees',implemented:true,ok:false,status:'different',mode:'physical-fragments'};
  const algebra=new Algebra(options),catalogue=options.physicsSession?.catalogue||defaultCatalogue();
  const referenceRows=options.comparisonRows||physics.scope.rows,candidateRows=physics.occurrences;
  const profile=dimensions.fragmentView([...referenceRows,...candidateRows],[physics.criterion.proof.reference,physics.criterion.proof.candidate],{catalogue,registry:algebra.registry});
  const number=c=>['num',String(c.n),String(c.d)],one=['num','1','1'];let work=0,anchoredCores=new Set();
  const tick=()=>{if(++work>12000)throw Error('Предел сложности согласования физических фрагментов');};
  function monomial(n){
    tick();const op=n[0];if(op==='num')return {c:q(BigInt(n[1]),BigInt(n[2])),powers:new Map()};
    if(op==='var'||op==='unit')return {c:ONE,powers:new Map([[key(n),{atom:n,power:ONE}]])};
    if(op==='pow'&&n[2]?.[0]==='num'){
      const a=monomial(n[1]),e=q(BigInt(n[2][1]),BigInt(n[2][2]));if(!a)return null;
      const c=algebra.value(algebra.exponent(algebra.number(a.c),algebra.number(e)));
      const powers=new Map([...a.powers].map(([k,v])=>[k,{atom:v.atom,power:qm(v.power,e)}]).filter(([,v])=>v.power.n));
      // Keep an exact, symbolic numeric root as a protected factor. It may
      // cancel only against the same factor, never through dimensional masking.
      if(!c){const atom=['pow',number(a.c),number(e)];powers.set(key(atom),{atom,power:ONE});}
      return {c:c||ONE,powers};
    }
    if(op!=='mul'&&op!=='div')return null;
    let out={c:ONE,powers:new Map()};for(let i=1;i<n.length;i++){
      const a=monomial(n[i]);if(!a)return null;const negative=op==='div'&&i===2;out.c=qm(out.c,negative?qi(a.c):a.c);
      for(const [k,v] of a.powers){const power=qa(out.powers.get(k)?.power||ZERO,negative?qn(v.power):v.power);if(power.n)out.powers.set(k,{atom:v.atom,power});else out.powers.delete(k);}
    }return out;
  }
  const core=powers=>{const factors=[...powers].sort(([a],[b])=>a.localeCompare(b)).map(([,v])=>sameQ(v.power,ONE)?v.atom:['pow',v.atom,number(v.power)]);return !factors.length?one:factors.length===1?factors[0]:['mul',...factors];};
  function match(a,b,proof){
    tick();if(key(a)===key(b)){proof.preserved.push(a);return a;}
    const ma=monomial(a),mb=monomial(b);
    const anchored=ma&&mb&&(anchoredCores.has(key(core(ma.powers)))||anchoredCores.has(key(core(mb.powers))));
    if(ma&&mb&&!anchored&&sameQ(ma.c,mb.c)&&ma.c.n){
      const pa=new Map(ma.powers),pb=new Map(mb.powers),common=[];
      for(const [id,u] of pa){const v=pb.get(id);if(!v||u.power.n*v.power.n<=0n)continue;
        const amount=abs(u.power.n*v.power.d)<=abs(v.power.n*u.power.d)?u.power:v.power;common.push([id,{atom:u.atom,power:amount}]);
        for(const p of [pa,pb]){const item=p.get(id),power=qa(item.power,qn(amount));if(power.n)p.set(id,{...item,power});else p.delete(id);}
      }
      const ca=core(pa),cb=core(pb),da=profile(ca),db=profile(cb);
      // A pair of concrete measurements must retain its value, not just its
      // dimension. Abstract variables without established physical dimensions
      // also stay in the ordinary algebra comparison.
      const variable=n=>n[0]==='var'||n.slice(1).some(c=>Array.isArray(c)&&variable(c));
      if(pa.size&&pb.size&&(variable(ca)||variable(cb))&&da&&db&&da.physical&&db.physical&&!da.protected&&!db.protected&&da.key===db.key){
        const mask=['physical-mask',proof.hidden.length+1,da.form];
        proof.hidden.push({mask:mask[1],reference:ca,candidate:cb,dimension:da.form,dimension_vector:da.dimension_vector,coefficient:number(ma.c),preservedFactors:common.map(([,v])=>({factor:v.atom,power:number(v.power)}))});
        const factors=[...(sameQ(ma.c,ONE)?[]:[number(ma.c)]),...common.map(([,v])=>sameQ(v.power,ONE)?v.atom:['pow',v.atom,number(v.power)]),mask];
        return factors.length===1?factors[0]:['mul',...factors];
      }
    }
    if(a[0]==='add'||b[0]==='add'){
      const left=a[0]==='add'?a.slice(1):[a],right=b[0]==='add'?b.slice(1):[b];if(left.length!==right.length)return null;
      const common=[],pending=[];const remaining=[...right];
      for(const term of left){const i=remaining.findIndex(n=>key(n)===key(term));if(i>=0){common.push(term);remaining.splice(i,1);proof.preserved.push(term);}else pending.push(term);}
      const pair=(index,available,state)=>{
        tick();if(index===pending.length)return {nodes:[],state};
        for(let i=0;i<available.length;i++){const trial=structuredClone(state),node=match(pending[index],available[i],trial);if(!node)continue;
          const tail=pair(index+1,available.filter((_,j)=>i!==j),trial);if(tail)return {nodes:[node,...tail.nodes],state:tail.state};}
        return null;
      };
      const result=pair(0,remaining,proof);if(!result)return null;Object.assign(proof,result.state);return ['add',...common,...result.nodes];
    }
    if(a[0]===b[0]&&['relation','logic'].includes(a[0])&&a[1]===b[1]&&a.length===b.length){
      const out=a.slice(0,2);for(let i=2;i<a.length;i++){const node=match(a[i],b[i],proof);if(!node)return null;out.push(node);}return out;
    }
    return null;
  }
  // A substitution may make two terms collect (s + vt -> 2s). Retain every
  // core already present on both sides, map only the other physical cores,
  // then ask the same scalar algebra to collect the exact coefficients.
  function collectAfterMasking(left,right){
    const groups=new Map(),descriptors=new Map();
    const describe=n=>{
      const m=monomial(n);if(!m||!m.c.n)return null;const physical=new Map(),retained=new Map();
      for(const [id,v] of m.powers){const d=profile(v.atom);(v.atom[0]==='unit'||!d?.physical||d.protected?retained:physical).set(id,v);}
      if(!physical.size)return null;const fragment=core(physical),d=profile(fragment);if(!d||d.protected)return null;
      return {m,fragment,retained:core(retained),dimension:d,group:d.key+'|'+key(core(retained)),identity:key(fragment)};
    };
    const scan=(n,side)=>{
      tick();const d=describe(n);if(d){const group=groups.get(d.group)||new Map(),item=group.get(d.identity)||{...d,sides:new Set()};item.sides.add(side);group.set(d.identity,item);groups.set(d.group,group);descriptors.set(key(n),d);return;}
      for(const child of n.slice(1))if(Array.isArray(child))scan(child,side);
    };
    scan(left,0);scan(right,1);const replacements=new Map(),proof={hidden:[],preserved:[]};
    for(const [id,group] of groups){
      if(group.size<2)continue;const shared=[...group.values()].filter(item=>item.sides.size===2);if(shared.length>1)continue;
      const representative=shared[0]?.fragment||['var','〔размерностный фрагмент '+replacements.size+'〕',[]];
      if(shared.length)proof.preserved.push(representative);
      for(const item of group.values()){
        if(key(item.fragment)===key(representative))continue;replacements.set(id+'|'+item.identity,representative);
        proof.hidden.push({mask:proof.hidden.length+1,reference:item.sides.has(0)?item.fragment:representative,candidate:item.sides.has(1)?item.fragment:representative,dimension:item.dimension.form,dimension_vector:item.dimension.dimension_vector,coefficient:'preserved-by-scalar-normalization',preservedFactors:item.retained});
      }
    }
    if(!proof.hidden.length)return null;
    const replace=n=>{
      const d=descriptors.get(key(n)),replacement=d&&replacements.get(d.group+'|'+d.identity);
      if(replacement)return ['mul',number(d.m.c),d.retained,replacement];
      return n.map((child,i)=>i&&Array.isArray(child)?replace(child):child);
    };
    const read=n=>{
      tick();if(n[0]==='num')return algebra.number(q(BigInt(n[1]),BigInt(n[2])));
      if(n[0]==='var')return algebra.atom(n,[key(n)]);if(n[0]==='unit')return algebra.atom(n);
      if(n[0]==='add')return n.slice(1).map(read).reduce((a,b)=>algebra.plus(a,b));
      if(n[0]==='mul')return n.slice(1).map(read).reduce((a,b)=>algebra.product(a,b));
      if(n[0]==='div')return algebra.ratio(read(n[1]),read(n[2]));
      if(n[0]==='pow')return algebra.exponent(read(n[1]),read(n[2]));
      throw Error('Неподдержанная форма размерностной проекции');
    };
    const normalize=n=>['relation','logic'].includes(n[0])?[n[0],n[1],...n.slice(2).map(normalize)]:algebra.tree(read(n));
    const a=normalize(replace(left)),b=normalize(replace(right));return key(a)===key(b)?{...proof,maskedReference:a,maskedCandidate:b}:null;
  }
  const normalized=n=>algebra.tree(algebra.expression(n));
  const attempts=[];const a=unwrap(reference),b=unwrap(candidate);
  try{
    if(a.kind==='relation'&&b.kind==='relation'&&a.operator===b.operator){
      const left=a.children.map(normalized),right=b.children.map(normalized);
      attempts.push([['relation',a.operator,...left],['relation',b.operator,...right]]);
      if(['=','≠'].includes(a.operator)){
        attempts.push([['relation',a.operator,...left],['relation',b.operator,...[...right].reverse()]]);
        const x=algebra.plus(algebra.expression(a.children[0]),algebra.negative(algebra.expression(a.children[1]))),y=algebra.plus(algebra.expression(b.children[0]),algebra.negative(algebra.expression(b.children[1])));
        const nx=algebra.tree(x),ny=algebra.tree(y),ratios=[ONE,q(-1n)];
        const terms=n=>n[0]==='add'?n.slice(1):[n];
        for(const u of terms(nx))for(const v of terms(ny)){
          const m=monomial(u),n=monomial(v);if(m&&n&&n.c.n&&key(core(m.powers))===key(core(n.powers)))ratios.push(qm(m.c,qi(n.c)));
        }
        for(const c of [...new Map(ratios.map(c=>[key(number(c)),c])).values()].slice(0,24))attempts.push([nx,algebra.tree({p:algebra.scale(y.p,c),d:y.d})]);
      }
    }else if(a.kind!=='relation'&&b.kind!=='relation')attempts.push([normalized(a),normalized(b)]);
    for(const [left,right] of attempts){
      const cores=n=>{const m=monomial(n);return m?new Set(m.powers.size?[key(core(m.powers))]:[]):new Set(n.slice(1).filter(Array.isArray).flatMap(child=>[...cores(child)]));};
      const ca=cores(left),cb=cores(right);anchoredCores=new Set([...ca].filter(k=>cb.has(k)));
      const direct={hidden:[],preserved:[]},masked=match(left,right,direct),proof=masked&&direct.hidden.length?{...direct,maskedReference:masked,maskedCandidate:structuredClone(masked)}:collectAfterMasking(left,right);
      if(proof)return {...base,ok:true,status:'match',reason:'Различающиеся физические фрагменты согласованы по размерностям; числа и совпадающие части сохранены',preparedReference:left,preparedCandidate:right,proof:{...proof,policy:'preserve-common-parts-and-exact-numeric-coefficients'},work};
    }
    return {...base,reason:'Различия не удалось согласовать, сохранив числа и совпадающие части',work};
  }catch(error){return {...base,status:'unknown',reason:error.message,work};}
}

// Exact coefficient projection over the algebra's canonical trees.
const coefficients=(()=>{
  const dimensionless=vector=>Array.isArray(vector)&&vector.length>0&&vector.every(v=>String(v)==='0');
  // A *read-only* numerical slice of the ordinary Algebra canonical trees.
  // It never changes their atoms, normal forms, or the tree comparison rules.
  // Rational powers are distributed over monomial factors only for this
  // coefficient witness; sums, functions, and unresolved factors stay unknown.
  function exactSlice(reference,candidate,options={}){
    const unknown=(reason)=>({status:'unknown',reason});
    const a=unwrapEquation(reference),b=unwrapEquation(candidate);
    if(a?.kind!=='relation'||b?.kind!=='relation'||a.operator!=='='||b.operator!=='=')return unknown('Требуются два равенства');
    const algebra=new Algebra({...options,maxTerms:Math.min(256,options.maxTerms||256),maxWork:Math.min(40000,options.maxWork||40000)});
    const rows=[...(options.comparisonRows||[]),...(options.resolvedCandidateRows||[])];
    const identified=new Set(rows.filter(r=>r.selection?.quantity_id&&!r.ordinary).map(r=>
      key(['var',r.symbol+'〔'+[r.selection.quantity_id,r.selection.name_id,r.selection.role].join('/')+'〕',[]])));
    let steps=0;
    const tick=()=>{if(++steps>12000)throw Error('Лимит коэффициентного среза');};
    const add=(map,id,atom,power)=>{
      const previous=map.get(id),total=qa(previous?.power||ZERO,power);
      if(total.n)map.set(id,{atom,power:total});else map.delete(id);
    };
    const factors=equation=>{
      const physical=new Map(),numbers=new Map();let recognized=0;
      const collect=(n,power)=>{
        tick();if(!Array.isArray(n))throw Error('Неканонический компонент коэффициентного среза');
        if(!power.n)return;
        switch(n[0]){
          case 'num':{
            const value=q(BigInt(n[1]),BigInt(n[2]));
            if(!value.n)throw Error('Нулевой коэффициент не является обратимым');
            if(value.n<0n&&power.d!==1n)throw Error('Знак под дробной степенью требует ОДЗ');
            if(!sameQ(value,ONE))add(numbers,key([String(value.n),String(value.d)]),value,power);
            return;
          }
          case 'var':case 'unit':{
            add(physical,key(n),n,power);
            if(identified.has(key(n)))recognized++;
            return;
          }
          case 'mul':for(const child of n.slice(1))collect(child,power);return;
          case 'div':
            if(n.length!==3)throw Error('Неканоническое отношение множителей');
            collect(n[1],power);collect(n[2],qn(power));return;
          case 'pow':{
            if(n[2]?.[0]!=='num')throw Error('Неизвестная степень коэффициента');
            const exponent=q(BigInt(n[2][1]),BigInt(n[2][2]));
            if(exponent.d>64n||abs(exponent.n)>128n)throw Error('Слишком большая дробная степень');
            collect(n[1],qm(power,exponent));return;
          }
          default:throw Error('Немономиальная каноническая форма');
        }
      };
      // Inputs to the slice are exactly the existing Algebra canonical trees.
      const canonical=equation.children.map(side=>algebra.tree(algebra.expression(side)));
      collect(canonical[0],ONE);collect(canonical[1],qn(ONE));
      return {physical,numbers,recognized,canonical};
    };
    try{
      const left=factors(a),right=factors(b);
      if(!left.recognized||!right.recognized)return unknown('Коэффициентный срез требует распознанных физических величин');
      const ids=[...new Set([...left.physical.keys(),...right.physical.keys()])].sort();
      if(!ids.length||ids.some(id=>!left.physical.has(id)||!right.physical.has(id)))return unknown('Физические множители различаются');
      const x=left.physical.get(ids[0]).power,y=right.physical.get(ids[0]).power;
      if(!x.n||!y.n)return unknown('Нет общей ненулевой физической основы');
      let leftScale=y.n*x.d,rightScale=x.n*y.d;
      const divisor=gcd(leftScale,rightScale);leftScale/=divisor;rightScale/=divisor;
      if(leftScale<0n&&rightScale<0n){leftScale=-leftScale;rightScale=-rightScale;}
      if(abs(leftScale)>64n||abs(rightScale)>64n)return unknown('Слишком высокая степень сравнения');
      for(const id of ids){
        if(!sameQ(qm(left.physical.get(id).power,q(leftScale)),qm(right.physical.get(id).power,q(rightScale))))
          return unknown('Физические степени не пропорциональны');
      }
      // Clear fractional exponents of numerical factors once; compare the
      // resulting EXACT rational numbers, never floating-point approximations.
      const lcm=(u,v)=>u/gcd(u,v)*v;
      let multiplier=1n;
      for(const [slice,scale] of [[left,leftScale],[right,rightScale]])for(const entry of slice.numbers.values()){
        const exponent=qm(entry.power,q(scale));
        multiplier=lcm(multiplier,exponent.d);
        if(multiplier>64n)throw Error('Слишком большой знаменатель коэффициентного среза');
      }
      leftScale*=multiplier;rightScale*=multiplier;
      // Even powers can erase an unknown sign: only positive numerical
      // coefficients are admitted to such a comparison.
      if([left,right].some(slice=>[...slice.numbers.values()].some(item=>item.atom.n<0n)))
        return unknown('Отрицательный коэффициент требует отдельной проверки знака');
      const numerical=(slice,scale)=>{
        let value=ONE;
        for(const item of slice.numbers.values()){
          const exponent=qm(item.power,q(scale));
          if(exponent.d!==1n||abs(exponent.n)>128n)throw Error('Коэффициент остался дробной степенью');
          let part=q(item.atom.n**abs(exponent.n),item.atom.d**abs(exponent.n));
          if(exponent.n<0n)part=qi(part);
          value=qm(value,part);
          if(abs(value.n).toString(2).length>8192||value.d.toString(2).length>8192)throw Error('Слишком большой коэффициент');
        }
        return value;
      };
      const lc=numerical(left,leftScale),rc=numerical(right,rightScale);
      const format=c=>String(c.n)+(c.d===1n?'':'/'+String(c.d));
      const proof={mode:'read-only-canonical-coefficient-slice',referenceCoefficient:format(lc),candidateCoefficient:format(rc),
        scaling:[String(leftScale),String(rightScale)],physicalFactors:ids.length,
        canonicalReference:left.canonical,canonicalCandidate:right.canonical};
      return sameQ(lc,rc)?{status:'match',proof}:{status:'different',reason:'Канонические физические основы согласуются, но точные коэффициенты различаются',proof};
    }catch(error){return unknown('Коэффициентный срез: '+error.message);}
  }
  function compare(reference,candidate,options={}){
    const catalogue=options.physicsSession?.catalogue||defaultCatalogue(),index=catalogue?.coefficientIndex;
    const unknown=(reason,proof)=>({id:'trees',implemented:false,ok:false,status:'unknown',reason,...(proof?{proof}:{})});
    if(!index)return unknown('Коэффициентный реестр не загружен');
    const rows=[...(options.comparisonRows||[]),...(options.resolvedCandidateRows||[])],semantics=new Map(),roles=new Set();
    for(const row of rows){
      const selected=row.selection;if(row.ordinary||!selected?.quantity_id)continue;
      // The source Matchin projection preserves the exact user occurrence.
      const tagged=row.symbol+'〔'+[selected.quantity_id,selected.name_id,selected.role].join('/')+'〕';
      semantics.set(key(['var',tagged,[]]),dimensionless(selected.dimension_vector));
      roles.add(selected.quantity_id+'.'+selected.role);
    }
    if(!semantics.size)return unknown('Не определены физические роли выражения');
    const algebra=new Algebra({...options,maxTerms:Math.min(256,options.maxTerms||256),maxWork:Math.min(50000,options.maxWork||50000)});
    let ticks=0;const tick=()=>{if(++ticks>10000)throw Error('Предел сложности коэффициентной проверки');};
    const isCoefficientNode=n=>{
      tick();if(!Array.isArray(n))return false;
      if(n[0]==='num')return true;
      if(n[0]==='var')return !!semantics.get(key(n));
      if(['add','mul','div','pow','function:sin','function:cos','function:tan','function:sqrt','sqrt','abs'].includes(n[0]))return n.slice(1).every(isCoefficientNode);
      return false;
    };
    const candidates=()=>{
      const names=[];
      for(const record of index.byLaw.values()){
        const outputs=Object.entries(index.denotations).flatMap(([id,links])=>links.filter(link=>link.law_id===record.law_id).map(link=>id+'.'+link.role));
        const match=/^(Q[0-9]+)\.([a-z_]+)$/.exec(record.denominator);
        if(match)outputs.push(match[1]+'.'+match[2]);
        if(outputs.length&&outputs.every(r=>roles.has(r)))names.push(record.law_id);
      }
      return names.slice(0,48);
    };
    const group=polynomial=>{
      const groups=new Map();let recognizedPhysical=0,coefficientTerms=0;
      for(const term of polynomial.values()){
        tick();const basis=[],factors=[];
        for(const factor of term.powers){
          const atom=algebra.atoms.get(factor[0])?.tree;
          if(isCoefficientNode(atom)){factors.push(factor);coefficientTerms++;}
          else {basis.push(factor);if(semantics.has(key(atom)))recognizedPhysical++;}
        }
        const basisKey=key(basis),factorKey=key(factors),part=new Map([[factorKey,algebra.term(factors,term.c)]]);
        groups.set(basisKey,groups.has(basisKey)?algebra.add(groups.get(basisKey),part):part);
      }
      for(const [id,p] of groups)if(!p.size)groups.delete(id);
      return {groups,recognizedPhysical,coefficientTerms};
    };
    try{
      const a=unwrapEquation(reference),b=unwrapEquation(candidate);
      if(!a||!b)return unknown('Выражение не завершено');
      const equation=a.kind==='relation'&&b.kind==='relation'&&a.operator==='='&&b.operator==='=';
      const expression=a.kind!=='relation'&&b.kind!=='relation'&&a.kind!=='collection'&&b.kind!=='collection';
      if(!equation&&!expression)return unknown('Поддерживаются только выражения и равенства');
      const scalar=n=>algebra.expression(n);let p,qpoly;
      if(equation){
        const difference=n=>algebra.plus(scalar(n.children[0]),algebra.negative(scalar(n.children[1]))),u=difference(a),v=difference(b);
        if(!u.p.size||!v.p.size)return unknown('Нулевая разность требует отдельной проверки');
        // Multiplication of an entire equality by a nonzero numerical constant
        // cannot change its solution set; symbolic multipliers are NOT erased.
        p=algebra.scale(u.p,qi(algebra.lead(u.p).c));
        qpoly=algebra.scale(v.p,qi(algebra.lead(v.p).c));
      }else{
        const u=scalar(a),v=scalar(b);
        // Both denominators are already guarded by Matchin's original ODZ.
        p=algebra.mul(u.p,v.d);qpoly=algebra.mul(v.p,u.d);
      }
      const L=group(p),R=group(qpoly),lk=[...L.groups.keys()].sort(),rk=[...R.groups.keys()].sort();
      if(!L.recognizedPhysical||!R.recognizedPhysical)return unknown('Нет общего набора физических основ');
      if(key(lk)!==key(rk))return unknown('Разные физические основы: необходимо доказательство закона',{registry_candidates:candidates()});
      const pairs=[],mismatches=[];
      for(const basis of lk){
        const l=L.groups.get(basis),r=R.groups.get(basis),delta=algebra.add(l,algebra.scale(r,q(-1n)));
        pairs.push({basis:JSON.parse(basis),reference:algebra.polyTree(l),candidate:algebra.polyTree(r)});
        if(delta.size)mismatches.push({basis:JSON.parse(basis),difference:algebra.polyTree(delta)});
      }
      const proof={mode:'coefficient-by-identical-physical-basis',projections:pairs,mismatches,
        coefficient_factors:L.coefficientTerms+R.coefficientTerms,registry_candidates:candidates(),
        registry_entries:index.entries_count,registry_groups:index.groups_count,revision:catalogue.source?.revision};
      if(mismatches.length)return {id:'trees',implemented:true,ok:false,status:'different',reason:'Разные коэффициенты при одинаковых физических основах',proof};
      return {id:'trees',implemented:true,ok:true,status:'match',reason:'Точное совпадение коэффициентов после группировки физических основ',proof};
    }catch(e){return unknown('Коэффициентная проекция: '+e.message);}
  }
  return Object.freeze({compare,exactSlice});
})();


// Compare numerical evidence and registered coefficients on the established ODZ.
const numericIntegrity=(()=>{
  const unwrap=unwrapEquation;
  const pass=(status='match',proof=null)=>({id:'numericIntegrity',implemented:true,ok:true,status,reason:'Зарегистрированные диапазоны и числовые значения согласованы',...(proof?{proof}:{})});
  const fail=(reason,proof=null)=>({id:'numericIntegrity',implemented:true,ok:false,status:'different',reason,...(proof?{proof}:{})});
  const unknown=reason=>({id:'numericIntegrity',implemented:true,ok:false,status:'unknown',reason});
  const support=poly=>[...poly.values()].map(term=>key(term.powers)).sort();
  function canonical(algebra,poly){
    if(!poly.size)return poly;
    const lead=algebra.lead(poly);
    return algebra.scale(poly,qi(lead.c));
  }
  const canonicalSignature=(algebra,poly)=>{
    const normalized=canonical(algebra,poly);
    return key([...normalized.values()].map(t=>({powers:t.powers,c:[String(t.c.n),String(t.c.d)]})).sort((x,y)=>key(x.powers).localeCompare(key(y.powers))));
  };
  const equationPolynomial=(algebra,n)=>{
    const t=unwrap(n);
    if(t?.kind!=='relation'||t.operator!=='=')return null;
    const left=algebra.expression(t.children[0]),right=algebra.expression(t.children[1]);
    return algebra.plus(left,algebra.negative(right)).p;
  };
  function checkLaw(tree,rows,index,catalogue){
    const t=unwrap(tree);
    if(t?.kind!=='relation'||t.operator!=='='||!index?.formulas||!index?.schemas)return null;
    const entries=new Map(),byIdentity=new Map(),records=new Map();
    for(const row of rows||[]){
      const c=row.selection;if(!c?.quantity_id||row.ordinary)continue;
      const id=c.quantity_id+'.'+c.role;
      const identity=row.symbol+'〔'+[c.quantity_id,c.name_id,c.role].join('/')+'〕';
      const e=entries.get(id)||new Set();e.add(identity);entries.set(id,e);
      byIdentity.set(identity,id);records.set(id,c);
    }
    if(!entries.size)return null;
    const first=id=>{const e=entries.get(id);return e?.size===1?[...e][0]:null;};
    const laws=new Map(index.formulas.map(row=>[row.law_id,row]));
    const result=[];
    // One reusable scalar normalizer per law also gives us identical atoms for
    // the source and for the law: no independent symbolic computation engine.
    for(const [qid,denotations] of Object.entries(index.denotations||{}))for(const definition of denotations){
      const law=laws.get(definition.law_id);
      if(!law||!first(qid+'.'+definition.role)||law.kind==='equation')continue;
      const algebra=new Algebra({maxTerms:256,maxWork:30000,catalogue});
      const quantity=(qid,role)=>{
        const identity=first(qid+'.'+role);
        if(!identity)throw Error('missing-role');
        const record=records.get(qid+'.'+role);
        if(record?.coefficient_value?.exact)return algebra.expression(expansion.expand(record.coefficient_value.expression,{representation:'expression',coefficientOnly:true,units:false}).tree);
        return algebra.atom(['var',identity,[]]);
      };
      const bindings=Object.fromEntries([...entries].filter(([,values])=>values.size===1).map(([id,values])=>{
        const record=records.get(id);return [id,{kind:'variable',children:[{kind:'variable_base',value:[...values][0],children:[]}],...(record?.coefficient_value?{coefficient_value:record.coefficient_value,physical_record:record}:{})}];
      }));

      try{
        const output=quantity(qid,definition.role);
        const expanded=expansion.law(law.law_id,{catalogue,representation:'expression',bindings,requireBindings:true,coefficientOnly:true,units:false});
        const rhs=algebra.expression(expanded.tree);
        const lawPoly=algebra.plus(output,algebra.negative(rhs)).p;
        const userPoly=equationPolynomial(algebra,t);
        // A shared full monomial support is a strong structural match. Never
        // claim a law for a merely dimensionally equal or partially matching tree.
        if(!userPoly?.size||!lawPoly.size||support(userPoly).length<2||key(support(userPoly))!==key(support(lawPoly)))continue;
        result.push({law_id:law.law_id,coefficient:index.byLaw.get(law.law_id)?.coefficient||null,
          exact:canonicalSignature(algebra,userPoly)===canonicalSignature(algebra,lawPoly)});
      }catch(err){ // Missing roles or unsupported AST means no assertion, not a match.
        if(!['missing-role','unsupported-number','unknown-schema','unsupported-schema','unknown-law','recursive-law','limit','missing-binding','unknown-binding'].includes(err.message)){
          // An unsupported symbolic form must not silently authenticate a law.
          continue;
        }
      }
    }
    if(!result.length)return null;
    if(result.some(r=>r.exact))return pass('match',{mode:'registered-law-coefficient',law_ids:result.filter(r=>r.exact).map(r=>r.law_id)});
    return fail('Исходная физическая формула не совпадает с зарегистрированным коэффициентом (законы: '+result.map(x=>x.law_id).join(', ')+')',
      {mode:'registered-law-coefficient',candidates:result});
  }
  const relationOperators=new Set(['=','≠','<','>','≤','≥']);
  const scalarValue=(algebra,node)=>algebra.value(algebra.expression(node));
  const point=(id,label,value)=>({id,label,intervals:[{lo:{n:String(value.n),d:String(value.d)},hi:{n:String(value.n),d:String(value.d)},lc:true,hc:true}]});
  const variablesOf=(tree)=>{const ids=new Set(),walk=n=>{if(!n)return;if(n.kind==='variable')ids.add(variableInfo(n).id);for(const child of n.children||[])walk(child);};walk(tree);return [...ids].sort();};
  // This is a proof-domain, not a change to the history's own ODZ. In a
  // relation, its comparison operator supplies the final truth-set condition.
  // sqrt/root/denominator domains are propagated by the existing registry
  // laws, including the empty set; an invalid radicand is not an exception.
  const truthDomain=(tree,rows,options={})=>{
    const registry=options.registry||measurementRegistry,projection=expansion.scalar(tree,{...options,target:'SI',measurements:registry.measurements,rows}),t=unwrap(projection.tree),
      relation=t?.kind==='relation'&&relationOperators.has(t.operator)?t:null;
    const conditions=relation?[{expression:relation.children[0],relation:relation.operator,bound:relation.children[1],source:'relation-truth-set'}]:[];
    const algebra=new Algebra(options);
    let membershipFalse=false,membershipUnknown=false;
    const exact=node=>{try{return algebra.value(algebra.expression(node));}catch{return null;}};
    function scanMembership(node){
      const assertion=unwrap(node);
      if(assertion.kind==='collection'&&(assertion.operator==='∧'||assertion.grouped&&assertion.children.length===1)){
        assertion.children.forEach(scanMembership);return;
      }
      if(assertion.kind!=='relation'||assertion.operator!=='∈'){
        const includesMembership=node=>node.operator==='∈'||node.children.some(includesMembership);
        if(assertion.kind==='collection'&&includesMembership(assertion))membershipUnknown=true;
        return;
      }
      const [list,set]=assertion.children;
      for(const expression of list.children){
        const require=(relation,bound)=>conditions.push({expression,relation,bound,source:'set-membership'});
        if(set.mode==='interval'){
          require(set.includeStart?'≥':'>',set.children[0]);require(set.includeEnd?'≤':'<',set.children[1]);
        }else if(set.mode==='enumeration'){
          const member=exact(expression);
          if(member){
            const values=set.children.map(exact);
            if(!values.some(v=>v&&sameQ(v,member))){
              if(values.every(Boolean))membershipFalse=true;else membershipUnknown=true;
            }
          }else if(!variablesOf(expression).length)membershipUnknown=true;
        }
      }
    }
    scanMembership(t);
    const inherited=conditions.length?merge(options.registeredConditions,{conditions}):options.registeredConditions;
    const domain=physicalRestrictions(tree,registry,{...options,inheritedRestrictions:inherited,quantityRows:rows||[]});
    return {...domain,impossible:domain.impossible||membershipFalse,
      unsupported:membershipUnknown?[...domain.unsupported,'Числовая принадлежность не установлена']:domain.unsupported,scalarProjection:projection};
  };
  // A numerical scalar is represented by a singleton range; nobody compares
  // floating-point approximations or constructs another parser.
  const scalarWitness=(reference,candidate,options={})=>{
    const algebra=new Algebra({...options,maxTerms:256,maxWork:40000}),u=unwrap(reference),v=unwrap(candidate),a=[],b=[];
    if(u?.kind!=='relation'&&v?.kind!=='relation'&&u?.kind!=='collection'&&v?.kind!=='collection'){
      const left=scalarValue(algebra,u),right=scalarValue(algebra,v);
      if(left&&right){a.push(point('numeric:value','Числовое значение',left));b.push(point('numeric:value','Числовое значение',right));}
      else{
        const x=algebra.expression(u),y=algebra.expression(v),left=algebra.mul(x.p,y.d),right=algebra.mul(y.p,x.d);
        if(key(support(left))===key(support(right)))for(const id of support(left)){
          const coefficient=poly=>[...poly.values()].find(t=>key(t.powers)===id).c;
          a.push(point('numeric:term:'+id,'Коэффициент выражения',coefficient(left)));
          b.push(point('numeric:term:'+id,'Коэффициент выражения',coefficient(right)));
        }
      }
    }else if(u?.kind==='relation'&&v?.kind==='relation'&&u.operator==='='&&v.operator==='='){
      const left=equationPolynomial(algebra,u),right=equationPolynomial(algebra,v);
      if(left?.size&&right?.size&&key(support(left))===key(support(right))){
        const normalizedLeft=canonical(algebra,left),normalizedRight=canonical(algebra,right),
          ordered=support(left),orderedTerm=(poly,id)=>[...poly.values()].find(term=>key(term.powers)===id)?.c;
        for(let i=0;i<ordered.length;i++){
          const id=ordered[i],label='Коэффициент '+(i+1);
          a.push(point('numeric:coefficient:'+i,label,orderedTerm(normalizedLeft,id)));
          b.push(point('numeric:coefficient:'+i,label,orderedTerm(normalizedRight,id)));
        }
      }
    }
    return {reference:a,candidate:b,available:!!a.length&&a.length===b.length};
  };
  const enrich=(domain,components)=>({...domain,components:[...domain.components,...components]});
  // Use the SAME inclusion routine as the history's ODZ, in both directions
  // when the same component identities are being compared. New physical roles
  // legitimately change identity and still require the existing tree proof or
  // explicit user confirmation; they must not be presumed equal by numeric data.
  const compareSets=(reference,candidate,options)=>{
    const forward=solutionRangeMatch(reference,candidate,null,{...options,focus:'assertion',compareEmptySets:false,initialDomain:reference,candidateDomain:candidate}),
      backward=forward.ok?solutionRangeMatch(candidate,reference,null,{...options,focus:'assertion',compareEmptySets:false,initialDomain:candidate,candidateDomain:reference}):null;    return {ok:forward.ok&&!!backward?.ok,forward,backward};
  };
  function compare(reference,candidate,options={}){
    try{
      const registry=options.registry||measurementRegistry,
        catalogue=options.physicsSession?.catalogue||defaultCatalogue(),
        index=catalogue?.coefficientIndex;
      let a=truthDomain(reference,options.referenceRows,{...options,registry}),
        b=truthDomain(candidate,options.candidateRows,{...options,registry});
      const evidence={mode:'common-component-ranges',focus:'assertion-preservation',referenceProjection:a.projection,candidateProjection:b.projection,
        expansions:{reference:a.scalarProjection.expansions,candidate:b.scalarProjection.expansions}};
      // Registered laws provide declarative constraints. Their coefficients
      // are never a separate final numeric verdict.
      if(index){
        const leftLaw=checkLaw(reference,options.referenceRows||[],index,catalogue),rightLaw=checkLaw(candidate,options.candidateRows||[],index,catalogue);
        evidence.registeredLaws={reference:leftLaw?.proof||null,candidate:rightLaw?.proof||null};
        if(leftLaw&&!leftLaw.ok)a={...a,impossible:true};
        if(rightLaw&&!rightLaw.ok)b={...b,impossible:true};
      }
      if(a.pending||b.pending||a.unsupported.length||b.unsupported.length)
        return unknown('Невозможно подтвердить все заявленные диапазоны компонентов');
      // Empty is a legitimate propagated result, not an error from the root.
      // It reaches solutionRangeMatch unchanged; only the final range verdict
      // can reject the stated relation.
      const scalarReference=a.scalarProjection.tree,scalarCandidate=b.scalarProjection.tree,
        referenceVariables=variablesOf(reference),candidateVariables=variablesOf(candidate),
        sameComponents=key(referenceVariables)===key(candidateVariables),numeric=scalarWitness(scalarReference,scalarCandidate,{...options,registry});
      // Keep every identity and predicate, including when a physical role or
      // a cancelled variable disappears. An empty numerical slice is no proof.
      const left=enrich(a,numeric.reference),right=enrich(b,numeric.candidate);
      const result=compareSets(left,right,{...options,registry});
      evidence.rangeMatch={forward:result.forward,backward:result.backward};
      evidence.numericWitness=numeric;
      evidence.domains={reference:a,candidate:b};
      if(a.impossible||b.impossible){
        const reason=a.impossible?'Исходное утверждение не имеет допустимых значений':
          b.impossible?'Текущее утверждение не имеет допустимых значений':
          'Наборы допустимых значений или точные коэффициенты различаются';
        return fail(reason,{...evidence,referenceEmpty:!!a.impossible,candidateEmpty:!!b.impossible});
      }
      // A closed assertion about registered constants must hold on all of
      // their admitted values. A central estimate with standard uncertainty
      // cannot authenticate an exact equality; a missing value stays unknown.
      const closedAssertion=(tree,rows,domain)=>{
        const root=unwrap(tree);if(root?.kind!=='relation')return null;
        const entries=new Map((rows||[]).map(r=>[r.id,r]));let constants=0,free=0,approximate=false,missing=false;
        const walk=n=>{if(n.kind==='variable'){
          const r=entries.get(n.id),c=r?.selection||n.physical_record;
          if(c?.kind==='unit')return;
          if(!r?.ordinary&&c?.quantity_group?.some(g=>g.includes('константа'))){constants++;approximate ||= c.coefficient_value?.exact===false;missing ||= !c.coefficient_value;}
          else free++;
        }for(const child of n.children||[])walk(child);};walk(tree);
        if(!constants||free)return null;
        const admitted=physicalRestrictions(tree,registry,{...options,quantityRows:rows||[],inheritedRestrictions:options.registeredConditions});
        const inclusion=solutionRangeMatch(tree,tree,null,{...options,registry,initialDomain:admitted,candidateDomain:domain,focus:'assertion'});
        return {ok:inclusion.ok,approximate,missing,inclusion};
      };
      const assertions={reference:closedAssertion(reference,options.referenceRows,a),candidate:closedAssertion(candidate,options.candidateRows,b)};
      evidence.closedAssertions=assertions;
      if(Object.values(assertions).some(x=>x&&!x.ok))return {...unknown('Истинность утверждения о константе не доказана её зарегистрированным значением и точностью'),proof:evidence};
      // Exact algebra or guarded registry normalization supplies the missing
      // correspondence when interval projection alone cannot solve a coupled
      // equation. It never authenticates an empty starting truth set.
      let identity=treeMatch(scalarReference,scalarCandidate,null,{...options,registry});
      if(!identity.ok)identity=compareRegistered(scalarReference,scalarCandidate,null,{...options,registry,initialDomain:options.registeredConditions||a});
      evidence.equivalenceWitness=identity;
      const relations=unwrap(reference)?.kind==='relation'&&unwrap(candidate)?.kind==='relation';
      const setWitness=result.ok&&(numeric.available||relations&&sameComponents&&(a.conditions.length>0||b.conditions.length>0));
      if(identity.ok||setWitness){
        const precisionDependent=Object.values(assertions).some(x=>x?.approximate);
        return {...pass('match',evidence),...(precisionDependent?{conditional:true,reason:'Сверка выполнена в пределах зарегистрированной точности; стандартная неопределённость не является строгой границей'}:{})};
      }
      return {...unknown('Не доказано соответствие числовых значений и условий компонентов'),proof:evidence};
    }catch(error){return unknown('Не удалось завершить сверку диапазонов: '+error.message);}
  }
  return Object.freeze({compare});
})();

return {physicalTreeMatch,coefficients,numericIntegrity};
};
