'use strict';

const matchinRationals = (() => {
const abs=n=>n<0n?-n:n;
const gcd=(a,b)=>{a=abs(a);b=abs(b);while(b){const r=a%b;a=b;b=r;}return a;};
function rationalWithZeroError(onZero) {
  return (n, d=1n) => {
    if (!d) throw onZero();
    if (d<0n) {n=-n; d=-d;}
    const g=gcd(n,d);
    return {n:n/g,d:d/g};
  };
}
const domainError=message=>Object.assign(Error(message),{code:'UNDEFINED_EXPRESSION'});
const q=rationalWithZeroError(()=>domainError('Деление на ноль'));
const ONE=q(1n),ZERO=q(0n);
const qa=(a,b)=>q(a.n*b.d+b.n*a.d,a.d*b.d),qm=(a,b)=>q(a.n*b.n,a.d*b.d),qn=a=>q(-a.n,a.d),qi=a=>q(a.d,a.n);
const sameQ=(a,b)=>a.n===b.n&&a.d===b.d;
return {rationalWithZeroError,abs,gcd,q,ONE,ZERO,qa,qm,qn,qi,sameQ,domainError};
})();

const createMatchinAlgebra = ({registry, expand, projectUnits}) => {
const {abs,q,ONE,ZERO,qa,qm,qi,sameQ,domainError}=matchinRationals;
const unwrap=n=>n?.kind==='expression'&&n.children.length===1?unwrap(n.children[0]):n;
const variableTree=n=>['var',n.children[0].value.normalize('NFC'),n.children.find(c=>c.kind==='index_list')?.items.map(i=>i.value.normalize('NFC'))||[]];
const variableInfo=n=>{const tree=variableTree(n);return {id:JSON.stringify(tree),tree,label:(n.children[0].displayLabel||tree[1])+(tree[2].length?'_'+tree[2].join(','):'')};};
function chooseTarget(tree){
  const root=unwrap(tree);if(root?.kind!=='relation'||root.operator!=='=')return null;
  for(const side of root.children){const n=unwrap(side);if(n?.kind==='variable')return variableInfo(n);}
  const found=new Map();const visit=n=>{if(n.kind==='variable'){const v=variableInfo(n);found.set(v.id,v);}for(const c of n.children||[])visit(c);};visit(root);
  return [...found.values()].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)[0]||null;
}
function recordKey(tree){
  const visit=n=>{
    if(!n)return null;
    const out={kind:n.kind};
    for(const key of ['operator','position','grouped','value','mode','includeStart','includeEnd'])if(n[key]!=null)out[key]=typeof n[key]==='string'?n[key].normalize('NFC'):n[key];
    if(n.registration?.dotchin)out.unit=n.registration;
    if(n.items)out.items=n.items.map(i=>i.value.normalize('NFC'));
    if(n.children)out.children=n.children.map(visit);
    return out;
  };
  return JSON.stringify(visit(tree));
}
function hasRecord(entries,tree){const key=recordKey(tree);return entries.some(e=>(e.key||recordKey(e.snapshot.expressionTree))===key||(e.operations||[]).slice(0,e.operationCount??e.operations?.length??0).some(operation=>operation.key===key));}
class Algebra {
  constructor(options={}){this.registry=options.registry||registry;this.catalogue=options.physicsSession?.catalogue||options.catalogue;this.atoms=new Map();this.work=0;this.maxWork=options.maxWork??120000;this.maxTerms=options.maxTerms??1024;this.maxBits=options.maxBits??16384;}
  tick(n=1){this.work+=n;if(this.work>this.maxWork)throw Error('Превышен предел сложности нормализации');}
  guard(p){if(p.size>this.maxTerms)throw Error('Слишком много членов после раскрытия скобок');for(const t of p.values())if(abs(t.c.n).toString(2).length>this.maxBits||t.c.d.toString(2).length>this.maxBits)throw Error('Слишком большие точные коэффициенты');return p;}
  key(powers){return JSON.stringify(powers);}
  term(powers,c=ONE){return {powers,c};}
  constant(c){return c.n?new Map([['[]',this.term([],c)]]):new Map();}
  one(){return this.constant(ONE);}
  atom(tree,deps=[]){const id=JSON.stringify(tree);if(!this.atoms.has(id)){if(this.atoms.size>=256)throw Error('Слишком много символических компонентов');this.atoms.set(id,{tree,deps:new Set(deps)});}return {p:new Map([[this.key([[id,1]]),this.term([[id,1]])]]),d:this.one()};}
  add(a,b){this.tick(a.size+b.size);const out=new Map(a);for(const [k,t] of b){const old=out.get(k),c=old?qa(old.c,t.c):t.c;if(c.n)out.set(k,this.term(t.powers,c));else out.delete(k);}return this.guard(out);}
  scale(a,c){this.tick(a.size);if(!c.n)return new Map();return this.guard(new Map([...a].map(([k,t])=>[k,this.term(t.powers,qm(t.c,c))])));}
  mul(a,b){this.tick(a.size*b.size);const out=new Map();for(const u of a.values())for(const v of b.values()){
    const powers=new Map(u.powers);for(const [id,e] of v.powers){const next=(powers.get(id)||0)+e;if(!Number.isSafeInteger(next)||next>1000000)throw Error('Слишком большая степень для точной нормализации');powers.set(id,next);}const p=[...powers].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0),key=this.key(p),c=qm(u.c,v.c),old=out.get(key),sum=old?qa(old.c,c):c;
    if(sum.n)out.set(key,this.term(p,sum));else out.delete(key);
    if(out.size>this.maxTerms)throw Error('Слишком много членов после раскрытия скобок');
  }return this.guard(out);}
  compareTerms(a,b){const da=a.powers.reduce((s,p)=>s+p[1],0),db=b.powers.reduce((s,p)=>s+p[1],0);if(da!==db)return db-da;const x=new Map(a.powers),y=new Map(b.powers),ids=[...new Set([...x.keys(),...y.keys()])].sort();for(const id of ids){const d=(y.get(id)||0)-(x.get(id)||0);if(d)return d;}return 0;}
  sorted(p){return [...p.values()].sort((a,b)=>this.compareTerms(a,b));}
  lead(p){return this.sorted(p)[0];}
  isOne(p){return p.size===1&&p.has('[]')&&sameQ(p.get('[]').c,ONE);}
  constantOf(p){return !p.size?ZERO:p.size===1&&p.has('[]')?p.get('[]').c:null;}
  quotientTerm(a,b){const p=new Map(a.powers);for(const [id,e] of b.powers){const n=(p.get(id)||0)-e;if(n<0)return null;if(n)p.set(id,n);else p.delete(id);}return this.term([...p].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0),qm(a.c,qi(b.c)));}
  divide(a,b){if(!b.size)throw domainError('Деление на ноль');let rest=new Map(a),result=new Map(),rounds=0;const divisor=this.lead(b);
    while(rest.size){this.tick();if(++rounds>2048)throw Error('Превышен предел деления многочленов');const term=this.quotientTerm(this.lead(rest),divisor);if(!term)break;const mono=new Map([[this.key(term.powers),term]]);result=this.add(result,mono);rest=this.add(rest,this.scale(this.mul(mono,b),q(-1n)));}
    return {result,rest};
  }
  commonMonomial(p){if(!p.size)return new Map();let out=new Map([...p.values()][0].powers);for(const t of p.values()){const powers=new Map(t.powers);for(const [id,e] of out){const n=Math.min(e,powers.get(id)||0);if(n)out.set(id,n);else out.delete(id);}}return out;}
  stripMonomial(p,common){return new Map([...p.values()].map(t=>{const powers=t.powers.map(([id,e])=>[id,e-(common.get(id)||0)]).filter(p=>p[1]);return [this.key(powers),this.term(powers,t.c)];}));}
  monoGcd(a,b){let x=a,y=b;while(y.size){this.tick();const r=this.divide(x,y).rest;x=y;y=r;}return this.scale(x,qi(this.lead(x).c));}
  fraction(p,d){
    if(!d.size)throw domainError('Деление на ноль');if(!p.size)return {p:new Map(),d:this.one()};
    const a=this.commonMonomial(p),b=this.commonMonomial(d),common=new Map();for(const [id,e] of a)if(b.has(id))common.set(id,Math.min(e,b.get(id)));if(common.size){p=this.stripMonomial(p,common);d=this.stripMonomial(d,common);}
    if(!this.isOne(d)&&d.size>1){const div=this.divide(p,d);if(!div.rest.size)return {p:div.result,d:this.one()};
      if(p.size>1){const reverse=this.divide(d,p);if(!reverse.rest.size){p=this.one();d=reverse.result;}else{
        const ids=new Set([...p.values(),...d.values()].flatMap(t=>t.powers.map(a=>a[0]))),degree=Math.max(...[...p.values(),...d.values()].map(t=>t.powers.reduce((n,a)=>n+a[1],0)));
        if(ids.size===1&&degree<=64){const g=this.monoGcd(p,d);if(!this.isOne(g)){p=this.divide(p,g).result;d=this.divide(d,g).result;}}
      }}
    }
    const scale=qi(this.lead(d).c);return {p:this.scale(p,scale),d:this.scale(d,scale)};
  }
  number(c){return {p:this.constant(c),d:this.one()};}
  plus(a,b){return this.fraction(this.add(this.mul(a.p,b.d),this.mul(b.p,a.d)),this.mul(a.d,b.d));}
  negative(a){return {p:this.scale(a.p,q(-1n)),d:a.d};}
  product(a,b){return this.fraction(this.mul(a.p,b.p),this.mul(a.d,b.d));}
  ratio(a,b){return this.fraction(this.mul(a.p,b.d),this.mul(a.d,b.p));}
  power(a,e){let out=this.number(ONE),base=a,n=e<0n?-e:e;while(n){if(n&1n)out=this.product(out,base);n>>=1n;if(n)base=this.product(base,base);}return e<0n?this.ratio(this.number(ONE),out):out;}
  value(a){const p=this.constantOf(a.p),d=this.constantOf(a.d);return p&&d?qm(p,qi(d)):null;}
  dependencies(a){const out=new Set();for(const t of [...a.p.values(),...a.d.values()])for(const [id] of t.powers)for(const d of this.atoms.get(id).deps)out.add(d);return out;}
  polyTree(p){const terms=this.sorted(p).map(t=>{
    const factors=[];if(!sameQ(t.c,ONE)||!t.powers.length)factors.push(['num',String(t.c.n),String(t.c.d)]);
    for(const [id,e] of t.powers){const atom=this.atoms.get(id).tree;factors.push(e===1?atom:['pow',atom,['num',String(e),'1']]);}
    return factors.length===1?factors[0]:['mul',...factors];
  });return !terms.length?['num','0','1']:terms.length===1?terms[0]:['add',...terms];}
  tree(a){return this.isOne(a.d)?this.polyTree(a.p):['div',this.polyTree(a.p),this.polyTree(a.d)];}
  opaque(name,args){return this.atom([name,...args.map(a=>this.tree(a))],[...new Set(args.flatMap(a=>[...this.dependencies(a)]))]);}
  root(n,degree){
    if(n<0n){if(degree%2n===0n)return null;const r=this.root(-n,degree);return r===null?null:-r;}
    let low=0n,high=1n;while(high**degree<n){this.tick();high*=2n;}while(low<=high){this.tick();const middle=(low+high)/2n,p=middle**degree;if(p===n)return middle;if(p<n)low=middle+1n;else high=middle-1n;}return null;
  }
  exponent(base,exponent){
    const e=this.value(exponent),b=this.value(base);if(e&&b&&!b.n&&!e.n)throw domainError('Неопределённость 0^0');if(e&&e.d===1n&&abs(e.n)<=64n)return this.power(base,e.n);
    if(e&&b&&b.n<0n&&e.d%2n===0n)throw domainError('Чётный корень отрицательного числа не определён в действительных числах');
    if(e&&b&&e.d>1n&&e.d<=16n&&abs(e.n)<=64n){const n=this.root(b.n,e.d),d=this.root(b.d,e.d);if(n!==null&&d!==null)return this.power(this.number(q(n,d)),e.n);}
    return this.opaque('pow',[base,exponent]);
  }
  expression(n){
    this.tick();if(!n||n.kind==='hole')throw Error('Выражение не завершено');
    if(n.coefficient_value?.exact)return this.expression(expand(n,{representation:'expression',coefficientOnly:true,units:false,catalogue:this.catalogue}).tree);
    if(n.kind==='quantity'||n.registration?.dotchin)return this.expression(projectUnits(n,this.registry.measurements));
    const children=n.children||[];
    switch(n.kind){
      case 'unit_atom':return this.atom(['unit',n.unitId]);
      case 'expression':if(children.length!==1)throw Error('Не поддержана форма выражения');return this.expression(children[0]);
      case 'variable':{const v=variableInfo(n);return this.atom(v.tree,[v.id]);}
      case 'integer':case 'fractional':return this.number(q(BigInt(n.value||'0')));
      case 'number':{
        const integer=children.find(c=>c.kind==='integer')?.value||'0',fraction=children.find(c=>c.kind==='fractional');if(!fraction)return this.number(q(BigInt(integer)));
        const text=fraction.value||'',scale=10n**BigInt(text.length),period=fraction.children.find(c=>c.kind==='periodic')?.value;
        if(period){const loop=10n**BigInt(period.length)-1n;return this.number(q((BigInt(integer)*scale+BigInt(text||'0'))*loop+BigInt(period),scale*loop));}
        return this.number(q(BigInt(integer)*scale+BigInt(text||'0'),scale));
      }
      case 'binod':{
        const a=this.expression(children[0]),b=this.expression(children[1]);
        if(n.operator==='+')return this.plus(a,b);if(n.operator==='-')return this.plus(a,this.negative(b));if(n.operator==='*')return this.product(a,b);if(n.operator==='/')return this.ratio(a,b);if(n.operator==='^')return this.exponent(a,b);throw Error('Неизвестная операция');
      }
      case 'unod':{
        const a=this.expression(children[0]);if(n.position==='prefix'&&(n.operator==='-'||n.operator==='−'))return this.negative(a);if(n.position==='prefix'&&n.operator==='+')return a;
        if(n.position==='prefix'&&n.operator==='√')return this.exponent(a,this.number(q(1n,2n)));
        if(n.position==='postfix'&&n.operator==='!'){const c=this.value(a);if(c&&(c.d!==1n||c.n<0n))throw domainError('Факториал требует целого неотрицательного числа');if(c&&c.d===1n&&c.n>=0n&&c.n<=256n){let out=1n;for(let i=2n;i<=c.n;i++){this.tick();out*=i;}return this.number(q(out));}}
        if(n.position==='circumfix'&&n.operator==='|'){const c=this.value(a);if(c)return this.number(q(abs(c.n),c.d));return this.opaque('abs',[a]);}
        return this.opaque('unary:'+n.position+':'+n.operator,[a]);
      }
      case 'function':{
        const name=children.find(c=>c.kind==='function_name')?.value,args=children.find(c=>c.kind==='argument_list')?.children.map(c=>this.expression(c))||[];
        if(name==='sqrt'&&args.length===1)return this.exponent(args[0],this.number(q(1n,2n)));
        if(name==='root'&&args.length===2){const degree=this.value(args[1]);if(degree&&!degree.n)throw domainError('Нулевой показатель корня');if(degree)return this.exponent(args[0],this.number(qi(degree)));}
        return this.opaque('function:'+name,args);
      }
      default:throw Error('Эта конструкция пока сравнивается только в составе поддержанного выражения');
    }
  }
  isolate(p,target){
    if(!target)return null;let a=new Map(),b=new Map();
    for(const t of p.values()){
      const power=t.powers.find(v=>v[0]===target.id)?.[1]||0;if(power>1)return null;
      for(const [id] of t.powers)if(id!==target.id&&this.atoms.get(id).deps.has(target.id))return null;
      const powers=t.powers.filter(v=>v[0]!==target.id),piece=new Map([[this.key(powers),this.term(powers,t.c)]]);if(power)a=this.add(a,piece);else b=this.add(b,piece);
    }
    return a.size&&this.constantOf(a)?this.fraction(this.scale(b,q(-1n)),a):null;
  }
  form(tree,target){
    const n=unwrap(tree);
    if(n.kind==='relation'&&n.operator==='∈'){
      const [members,domain]=n.children;
      const canonical=children=>children.map(child=>this.tree(this.expression(child)));
      const arguments_=canonical(members.children);
      let bounds=canonical(domain.children);
      if(domain.mode==='enumeration')bounds=[...new Map(bounds.map(bound=>[JSON.stringify(bound),bound])).values()].sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
      return {kind:'membership',tree:['membership',domain.mode,domain.value??null,domain.includeStart??null,domain.includeEnd??null,arguments_,bounds]};
    }
    if(n.kind==='relation'){
      const difference=this.plus(this.expression(n.children[0]),this.negative(this.expression(n.children[1])));
      if(n.operator==='='){const solved=this.isolate(difference.p,target);if(solved)return {kind:'solved',target,value:solved};const p=difference.p.size?this.scale(difference.p,qi(this.lead(difference.p).c)):difference.p;return {kind:'zero-relation',operator:'=',tree:['relation','=',this.polyTree(p),['num','0','1']]};}
      if(n.operator==='≠'){const p=difference.p.size?this.scale(difference.p,qi(this.lead(difference.p).c)):difference.p;return {kind:'zero-relation',operator:'≠',tree:['relation','≠',this.polyTree(p),['num','0','1']]};}
      let value=difference,operator=n.operator;if(value.p.size){const leading=this.lead(value.p).c;if(leading.n<0n){value=this.negative(value);operator={'<':'>','>':'<','≤':'≥','≥':'≤'}[operator]||operator;}value={p:this.scale(value.p,q(leading.d,abs(leading.n))),d:value.d};}
      return {kind:'ordered-relation',operator,value};
    }
    if(n.kind==='collection'){
      if(n.grouped&&n.children.length===1)return this.form(n.children[0],target);
      const children=n.children.map(c=>this.singleTree(this.form(c,target))),flat=[];for(const c of children){if(c[0]==='logic'&&c[1]===n.operator&&['∧','∨'].includes(n.operator))flat.push(...c.slice(2));else flat.push(c);}
      if(['∧','∨'].includes(n.operator))flat.sort((a,b)=>JSON.stringify(a)<JSON.stringify(b)?-1:JSON.stringify(a)>JSON.stringify(b)?1:0);return {kind:'logic',tree:['logic',n.operator,...flat]};
    }
    return {kind:'expression',value:this.expression(n)};
  }
  singleTree(form){if(form.tree)return form.tree;if(form.kind==='solved')return ['relation','=',form.target.tree,this.tree(form.value)];if(form.kind==='ordered-relation')return ['relation',form.operator,this.tree(form.value),['num','0','1']];return this.tree(form.value);}
  pairTrees(a,b){
    if(a.kind!==b.kind)return [this.singleTree(a),this.singleTree(b)];
    if(a.tree||b.tree)return [this.singleTree(a),this.singleTree(b)];
    if(a.kind==='ordered-relation'&&a.operator!==b.operator)return [this.singleTree(a),this.singleTree(b)];
    const denominator=this.polyTree(this.mul(a.value.d,b.value.d)),left=['div',this.polyTree(this.mul(a.value.p,b.value.d)),denominator],right=['div',this.polyTree(this.mul(b.value.p,a.value.d)),denominator];
    if(a.kind==='solved')return [['relation','=',a.target.tree,left],['relation','=',b.target.tree,right]];
    if(a.kind==='ordered-relation')return [['relation',a.operator,left,['num','0','1']],['relation',b.operator,right,['num','0','1']]];
    return [left,right];
  }
}
function treeMatch(reference,candidate,target,options={}){
  try{const algebra=new Algebra(options),a=algebra.form(reference,target),b=algebra.form(candidate,target),prepared=algebra.pairTrees(a,b),ok=JSON.stringify(prepared[0])===JSON.stringify(prepared[1]);
    return {id:'trees',implemented:true,ok,status:ok?'match':'different',reason:ok?'Нормализованные деревья совпали':'Нормализованные деревья различаются',mode:a.kind===b.kind?a.kind:'different-forms',target:target?.label||null,preparedReference:prepared[0],preparedCandidate:prepared[1],work:algebra.work};
  }catch(error){return {id:'trees',implemented:true,ok:false,status:'unknown',reason:error.message,target:target?.label||null};}
}
// Exact scalar normalization is shared by admission and system operations.
// The caller must prove definedness on the original tree before trusting a value.
function normalizeScalar(tree,options={}){
  const algebra=new Algebra(options);
  return algebra.value(algebra.expression(tree));
}
return {Algebra,treeMatch,normalizeScalar,chooseTarget,recordKey,hasRecord,unwrap,variableInfo};
};
