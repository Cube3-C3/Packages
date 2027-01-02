
function objectPlan(v,from,to,pos,overflow=0){
  const S=v.text, nodes=new Map(), parents=new Map();
  function visit(n,p){if(!n?.parts)return;nodes.set(n.id,n);parents.set(n,p);for(const c of n.parts)visit(c,n)}
  visit(v.tree);
  // Input spans are in editor coordinates. Only replay authored text.
  const fractionShells=v.map.some(m=>m.autoGroup?.kind==='fraction-shell');
  const slice=(a,b)=>fractionShells?dotchinCore.Editor.rangeText(v,a,b):S.slice(a,b);
  const kids=n=>n?.parts?.filter(c=>c.parts)||[], parent=n=>parents.get(n),
    range=n=>v.ranges.get(n?.id)||n, lo=n=>range(n).start, hi=n=>range(n).end,
    raw=n=>slice(lo(n),hi(n)), between=(a,b)=>slice(hi(a),lo(b)),
    path=m=>{const p=m.ancestors.map(id=>nodes.get(id)).filter(Boolean).reverse();return m.operandId&&p.some(n=>n.id===m.operandId)?p.slice(p.findIndex(n=>n.id===m.operandId)):p;},
    op=n=>n?.kind==='binod'?n.parts.find(p=>p.role==='operator')?.char||'*':null,
    sum=n=>['+','-','−'].includes(op(n)), mul=n=>n?.kind==='binod'&&n.parts.every(p=>p.parts||['*','·','×'].includes(p.char)),
    div=n=>['/','÷',':'].includes(op(n))&&kids(n).length===2,
    group=n=>n?.kind==='expression'&&n.parts[0]?.role==='open'&&n.parts.at(-1)?.role==='close',
    root=n=>n?.kind==='unod'&&n.parts[0].char==='√'||n?.kind==='function'&&['root','sqrt'].includes(raw(kids(n)[0])),
    body=n=>n.kind==='function'?kids(kids(n)[1])[0]:kids(n)[0],
    inner=n=>group(n)?kids(n)[0]:n,
    replace=(a,b,text,caret=a+text.length)=>({start:a,end:b,text,caret}),
    edit=(n,text)=>replace(lo(n),hi(n),text);
  const strip=n=>group(n)&&n.parts[0].autoGroup?.mandatory?inner(n):n;
  const shellOf=n=>strip(parent(n))===n?parent(n):n;
  const onDivider=m=>m.role==='operator'&&['/','÷',':'].includes(m.char);
  const onEdge=m=>onDivider(m)||['open','close'].includes(m.role);
  if(!from||!to)return;
  const A=path(from),B=path(to),owner=A[0];
  if(from.fractionEdge&&div(owner)&&v.complete){
    const left=from.fractionEdge==='left',shell=shellOf(owner);
    let scope=shell;
    while(sum(parent(scope))||mul(parent(scope)))scope=parent(scope);
    const flat=n=>sum(n)||mul(n)?kids(n).flatMap(flat):[n];
    const outside=flat(scope),idx=outside.indexOf(shell);
    if(idx<0)return;
    const [a,b]=kids(owner).map(strip),side=left?a:b;
    const innerParts=flat(inner(side));
    const list=left?[...outside.slice(0,idx),...innerParts]:[...innerParts,...outside.slice(idx+1)];
    const old=left?idx:innerParts.length-1;
    const dest=left?Math.min(list.length-1,list.filter(n=>pos>=(lo(n)+hi(n))/2).length):
      Math.max(0,list.filter(n=>pos>=(lo(n)+hi(n))/2).length-1);
    if(dest===old)return;
    const join=(i,j)=>list.slice(i,j+1).map((n,k)=>{
      if(!k)return raw(n);
      const prev=list[i+k-1];
      return slice(!left&&i+k===old+1?hi(shell):hi(prev),left&&i+k===old?lo(shell):lo(n))+raw(n);
    }).join('');
    const bound=(i,j)=>i===j?raw(list[i]):'('+join(i,j)+')';
    const gap=i=>slice(!left&&i===old+1?hi(shell):hi(list[i-1]),left&&i===old?lo(shell):lo(list[i]));
    if(left)return replace(lo(scope),hi(shell),(dest?join(0,dest-1)+gap(dest):'')+bound(dest,list.length-1)+op(owner)+raw(b));
    return replace(lo(shell),hi(scope),raw(a)+op(owner)+bound(0,dest)+(dest+1<list.length?gap(dest+1)+join(dest+1,list.length-1):''));
  }
  if(!owner||from.role==='operator'&&from.char!=='√')return;
  if((from.operandId||!['decimal','open','close'].includes(from.role))&&from.char!=='√'){
    const cancel=symmetricModel(v).cancellation(from,to);
    if(cancel!==undefined)return cancel||undefined;
  }
  if(!from.operandId&&(from.role==='decimal'||owner.kind==='periodic')){
    const number=A.find(n=>n.kind==='number');if(!number)return;
    const start=lo(number),end=hi(number),s=raw(number),period=s.indexOf('(');
    if(from.role==='decimal'){
      const at=from.start-start,rest=s.slice(0,at)+s.slice(at+1);
      const i=Math.max(1,Math.min(period<0?rest.length:period-1,pos-start-(pos>from.start?1:0)));
      return replace(start,end,rest.slice(0,i)+from.char+rest.slice(i),start+i+1);
    }
    if(from.role==='open'||from.role==='close'){
      const digits=s.slice(0,period)+s.slice(period+1,-1);
      const i=from.role==='close'?(pos<=start+period+1?digits.length:period):
        Math.max(kids(number).length?hi(kids(number)[0])-start+1:1,Math.min(digits.length,pos-start-(pos>start+period?1:0)));
      return edit(number,i===digits.length?digits:digits.slice(0,i)+'('+digits.slice(i)+')');
    }
  }
  const fence=!from.operandId&&['open','close'].includes(from.role);
  const fn=from.operandId?null:owner.kind==='argument_list'?parent(owner):owner.kind==='function_name'?parent(owner):
    root(owner)?owner:group(owner)&&root(parent(owner))?parent(owner):null;
  if(root(fn)&&!fence&&!from.rootEnd&&body(fn)){
    const target=B.find(root),p=parent(fn);
    const signature=n=>n.kind==='unod'?'√':raw(kids(n)[0])+slice(hi(body(n)),hi(n));
    const radical=(n,t)=>n.kind==='unod'?'√('+t+')':raw(kids(n)[0])+'('+t+slice(hi(body(n)),hi(n));
    const quotient=A.find(n=>div(n)&&B.includes(n));
    if(quotient&&target&&target!==fn&&body(target)&&signature(fn)===signature(target)&&
       (to.char==='√'||B[0].kind==='function_name')){
      const [u,w]=kids(quotient).map(strip);
      if((u===fn&&w===target)||(u===target&&w===fn)){
        const operand=n=>{
          const arg=body(n),part=inner(arg);
          if(!group(arg))return arg.kind==='binod'&&op(arg)!=='^'?'('+raw(arg)+')':raw(arg);
          return part.kind==='binod'||div(strip(part))?raw(arg):raw(part);
        };
        return edit(shellOf(quotient),radical(u,operand(u)+op(quotient)+operand(w)));
      }
    }
    if(target&&body(target)&&target!==fn&&parent(target)===p&&mul(p)&&signature(fn)===signature(target)&&
        (to.char==='√'||B[0].kind==='function_name')){
      const [x,y]=lo(fn)<lo(target)?[fn,target]:[target,fn],L=kids(p);
      return replace(lo(x),hi(y),radical(x,raw(body(x))+'*'+raw(body(y)))+slice(hi(x),hi(L[L.indexOf(y)-1])));
    }
    const x=strip(inner(body(fn)));
    if(target===fn&&div(x)&&onEdge(to))
      return edit(fn,kids(x).map(n=>radical(fn,raw(inner(strip(n))))).join(op(x)));
    if(target===fn&&mul(x)&&(['open','close'].includes(to.role)||to.id===from.id&&pos>=hi(x)))
      return edit(fn,kids(x).map(n=>radical(fn,raw(n))).join('*'));
  }
  if(fence||fn){
    const block=fn||owner;if(!fn&&!group(block))return;
    const arg=fn?body(fn):block;if(!arg||!kids(block).length)return;
    const flat=n=>n?.kind==='binod'&&(sum(n)||mul(n))?kids(n).flatMap(flat):n?[n]:[];
    const inside=flat(inner(arg));if(!inside.length)return;
    let scope=block;
    while(sum(parent(scope))||mul(parent(scope)))scope=parent(scope);
    const outer=flat(scope),idx=outer.indexOf(block);if(idx<0)return;
    const parts=outer.slice();parts.splice(idx,1,...inside);
    let l=idx,r=idx+inside.length-1;
    const left=from.role==='open'&&!fn;
    let dest=parts.findIndex(n=>pos<(lo(n)+hi(n))/2);if(dest<0)dest=parts.length;
    const off=left?dest===parts.length&&(overflow>0||pos>hi(scope)):dest===0&&(overflow<0||pos<lo(scope));
    if(left){l=Math.min(parts.length-1,dest);r=Math.max(l,r)}
    else {r=Math.max(fn?idx:0,dest-1);if(!fn)l=Math.min(l,r)}
    const remove=!fn&&off;
    if(fn&&l===idx&&r===idx+inside.length-1)return;
    const prefix=fn?(fn.kind==='function'?raw(kids(fn)[0]):'√')+'(':raw(block)[0];
    const suffix=fn?(fn.kind==='function'&&kids(kids(fn)[1]).length>1?slice(hi(arg),hi(fn)):')'):raw(block).at(-1);
    const gaps=parts.map((n,i)=>i===0?'':slice(i===idx+inside.length?hi(block):hi(parts[i-1]),i===idx?lo(block):lo(n)));
    return edit(scope,parts.map((n,i)=>gaps[i]+(i===l&&!remove?prefix:'')+raw(n)+(i===r&&!remove?suffix:'')).join(''));
  }
  const atom=(P,m)=>objectOperand(P,m);
  const power=A.find(n=>op(n)==='^'&&A.includes(kids(n)[1])&&B.includes(kids(n)[0]));
  if(power&&onEdge(to)){
    const [base,exponent]=kids(power),q=strip(inner(base));
    if(div(q))
      return edit(power,kids(q).map(n=>wrap(strip(n))+'^'+raw(exponent)).join(op(q)));
  }
  function wrap(n){return n.kind==='binod'?'('+raw(n)+')':raw(n)}
  const a=atom(A,from),b=atom(B,to);if(!a||!b)return;
  // A group is targeted only through its own visible author fence.
  const targetFence=g=>B[0]===g&&['open','close'].includes(to.role)&&!to.autoGroup?.mandatory&&to.fenceContact!==false;
  const contact=(plan,target,start=0,end=plan.text.length)=>({...plan,contact:{
    oldStart:lo(target),oldEnd:hi(target),start,end,
    edge:targetFence(target)?to.role==='open'?'left':'right':null
  }});
  const product=(a,b)=>a+(/^[0-9]/.test(b)?'*':'')+b;
  // Drop on a fence expands the common object over that group.
  for(const g of B.filter(group)){
    const p=parent(g),x=inner(g);if(!x||!p)continue;
    const list=kids(p),i=list.indexOf(g),j=list.indexOf(a);
    const spread=f=>kids(x).map((n,k,L)=>(k?between(L[k-1],n):'')+f(n)).join('');
    if(mul(p)&&sum(x)&&j>=0&&Math.abs(i-j)===1&&targetFence(g)){
      let out=spread(n=>product(raw(a),raw(n)));
      return contact(replace(Math.min(lo(g),lo(a)),Math.max(hi(g),hi(a)),list.length>2?'('+out+')':out),g);
    }
    if(op(p)==='^'&&mul(x)&&list[1]===a&&targetFence(g))return contact(edit(p,kids(x).map(n=>wrap(n)+'^'+raw(a)).join('*')),g);
    if(div(p)&&list[1]===a&&sum(x)&&targetFence(g))return contact(edit(p,spread(n=>raw(n)+op(p)+raw(a))),g);
  }

  const fraction=A.find(div);
  if(fraction&&A.includes(kids(fraction)[1])&&B.includes(kids(fraction)[0])&&['open','close'].includes(to.role)){
    const [num,den]=kids(fraction).map(strip),x=inner(num);
    if(sum(x)&&targetFence(num)){
      const shell=parent(fraction);
      return contact(edit(strip(shell)===fraction?shell:fraction,kids(x).map((n,i,L)=>
        (i?between(L[i-1],n):'')+raw(n)+'/'+raw(den)).join('')),num);
    }
  }
  // The numerator always supplies the first exponent, regardless of drag direction.
  const scope=A.find(n=>B.includes(n)&&(mul(n)||div(n)));
  if(scope){
    const terms=kids(scope),pair=terms.filter(t=>A.includes(t)||B.includes(t));
    if(pair.length===2){
      const [u,w]=pair.map(strip);
      if(op(u)==='^'&&op(w)==='^'){
        const [x,m]=kids(u),[y,n]=kids(w);
        if(div(scope)&&m&&n&&raw(m)===raw(n)&&((A.includes(m)&&B.includes(n))||(A.includes(n)&&B.includes(m))))
          return edit(shellOf(scope),'('+raw(x)+op(scope)+raw(y)+')^'+raw(m));
        if(m&&n&&raw(x)===raw(y)&&((A.includes(x)&&B.includes(y))||(A.includes(y)&&B.includes(x)))){
          const combined=raw(x)+'^('+raw(m)+(div(scope)?'-':'+')+raw(n)+')';
          if(div(scope)){
            const shell=parent(scope);
            return edit(strip(shell)===scope?shell:scope,combined);
          }
          return replace(lo(pair[0]),hi(pair[1]),combined+slice(hi(pair[0]),hi(terms[terms.indexOf(pair[1])-1])));
        }
      }
    }
  }
  const common=A.find(n=>B.includes(n)&&(sum(n)||mul(n)));
  if(common){
    const terms=kids(common),first=terms.find(n=>A.includes(n)),second=terms.find(n=>B.includes(n));
    if(first&&second&&first!==second){
      const [u,w]=[first,second].sort((a,b)=>lo(a)-lo(b)),i=terms.indexOf(u),j=terms.indexOf(w);
      const sign=k=>k?between(terms[k-1],terms[k]):'+';
      const join=sum(common)?(sign(i)===sign(j)?'+':'-'):sign(j);
      const pair=t=>replace(lo(u),hi(w),t+slice(hi(u),hi(terms[j-1])));
      if(sum(common)&&div(strip(u))&&div(strip(w))&&A.includes(kids(strip(first))[1])&&B.includes(kids(strip(second))[1])){
        const [m,d]=kids(strip(u)).map(strip),[n,e]=kids(strip(w)).map(strip);
        return pair(raw(d)===raw(e)?'('+raw(m)+join+raw(n)+')/'+raw(d):
          '('+product(raw(m),raw(e))+join+product(raw(n),raw(d))+')/('+product(raw(d),raw(e))+')');
      }
      if(sum(common)){
        const factors=n=>mul(n)?kids(n):[n];
        const f=factors(first).find(n=>A.includes(n)),g=factors(second).find(n=>B.includes(n));
        if(f&&g&&raw(f)===raw(g)){
          const rest=n=>factors(n).filter(k=>k!==f&&k!==g).map(raw).join('*')||'1';
          return pair(raw(f)+'('+rest(u)+join+rest(w)+')');
        }
      }
      if(mul(common)&&op(u)==='^'&&op(w)==='^'&&A.includes(kids(first)[1])&&B.includes(kids(second)[1])&&raw(kids(u)[1])===raw(kids(w)[1]))
        return pair('('+product(raw(kids(u)[0]),raw(kids(w)[0]))+')^'+raw(kids(u)[1]));
    }
  }
  if(to.role==='operator'||to.fenceContact===false)return;
  if(hi(a)<=lo(b)||hi(b)<=lo(a)){
    if(raw(a)===raw(b))return;
    const [x,y]=lo(a)<lo(b)?[a,b]:[b,a],left=raw(y),gap=between(x,y),right=raw(x);
    const start=a===x?left.length+gap.length:0;
    return contact(replace(lo(x),hi(y),left+gap+right),b,start,start+raw(a).length);
  }
}

// The same address resolves the dragged ink and the operand used by the
// planner. Clicking a number selects the whole number, not a single digit;
// a quantity's unit addresses the quantity, a value addresses its own node.
function objectOperand(path,token){
  if(token.operandId)return path.find(n=>n.id===token.operandId);
  const own=path[0];
  if(['open','close'].includes(token.role)&&own?.kind==='expression'&&own.meta.grouped&&!token.autoGroup?.mandatory)return own;
  return path.find(n=>['variable','number','function','quantity','dimension_unit'].includes(n.kind))||
    path.find(n=>n.kind==='binod'||n.kind==='expression'&&n.meta.grouped);
}
