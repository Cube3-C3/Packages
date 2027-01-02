
// Plan from the editor's actual AST. Automatic fraction wrappers carry
// ownership but are never copied into authored replacement strings.
function symmetricModel(v){
  const nodes=[...dotchinCore.walk(v.tree)],parents=new Map(),index=new Map();
  const kids=n=>n.parts.filter(p=>p.kind),range=n=>v.ranges.get(n.id);
  for(const n of nodes){index.set(n.id,n);for(const k of kids(n))parents.set(k,n)}
  const raw=n=>dotchinCore.Editor.rangeText(v,range(n).start,range(n).end);
  const op=n=>n.kind==='binod'?n.meta.operator:'';
  const div=n=>['/',':','÷'].includes(op(n))&&kids(n).length===2;
  const sum=n=>['+','-','−'].includes(op(n));
  const mul=n=>['*','·','×'].includes(op(n))&&n.parts.every(p=>p.kind||['*','·','×'].includes(p.char));
  const group=n=>n.kind==='expression'&&n.meta.grouped&&kids(n).length===1;
  const peel=n=>group(n)?peel(kids(n)[0]):n;
  const auto=n=>group(n)&&n.parts[0].autoGroup?.mandatory?kids(n)[0]:n;
  const shell=n=>parents.get(n)?.parts[0]?.autoGroup?.kind==='fraction-shell'?parents.get(n):n;
  const sign=(n,k)=>['-','−'].includes(n.parts[n.parts.indexOf(k)-1]?.char)?-1:1;
  const binary=n=>div(n)||sum(n)&&kids(n).length===2&&sign(n,kids(n)[1])===-1;
  const plain=n=>['number','variable'].includes(n.kind)||mul(n)&&kids(n).every(plain)||
    op(n)==='^'&&kids(n).length===2&&plain(kids(n)[0])&&/^\d+$/.test(raw(kids(n)[1]));
  const zero=t=>/^[+−-]?0+(?:[.,]0*(?:\(0+\))?)?$/.test(t);
  const known=t=>/^[-+−]?\d+(?:[.,]\d*(?:\(\d+\))?)?$/.test(t);
  const condition=t=>known(t)?[]:[t+' ≠ 0'];
  const factorText=n=>sum(n)||div(n)?'('+raw(n)+')':raw(n);
  const factors=n=>mul(n)?kids(n).flatMap(factors):[n];
  const terms=(n,s=1)=>{
    if(group(n))return terms(peel(n),s);
    if(sum(n))return kids(n).flatMap(k=>terms(k,s*sign(n,k)));
    if(n.kind==='unod'&&['-','−','+'].includes(n.parts[0].char))return terms(kids(n)[0],s*(n.parts[0].char==='+'?1:-1));
    return [{n,s}];
  };
  const make=(node,text,conditions=[],strike=[])=>{
    const target=shell(node),{start,end}=range(target),parent=parents.get(target);
    if(!text||text===raw(target))return;
    if(div(node)&&parent&&((mul(parent)&&parent.meta.implicit)||parent.kind==='unod'||op(parent)==='^')&&text!=='1')text='('+text+')';
    if(div(node)&&text==='1'&&parent&&mul(parent)&&parent.meta.implicit)text='(1)';
    return {start,end,text,caret:start+text.length,conditions:[...new Set(conditions)],symmetric:true,strike:strike.map(range)};
  };
  const contains=(node,t)=>t.ancestors.includes(node.id)&&(!t.operandId||range(index.get(t.operandId)).start>=range(node).start&&range(index.get(t.operandId)).end<=range(node).end);
  // Zero guards are local to arithmetic trees. Unresolved expressions
  // remain explicit nonzero hypotheses rather than proven identities.
  function zeroNode(node,view=v){
    const spelling=k=>{const r=view.ranges.get(k.id);return dotchinCore.Editor.rangeText(view,r.start,r.end)};
    function rational(k){
      const a=peel(k),items=kids(a);
      if(a.kind==='number'){
        const s=spelling(a);
        if(zero(s))return [0n,1n];
        if(typeof dotchinColumn==='undefined')return null;
        const q=dotchinColumn.parse(s)?.value;
        return q?[q.n,q.d]:null;
      }
      if(a.kind==='unod'&&['-','−','+'].includes(a.parts[0].char)){
        const q=rational(items[0]);return q&&[a.parts[0].char==='+'?q[0]:-q[0],q[1]];
      }
      if(!sum(a)&&!div(a)&&!mul(a))return null;
      if(sum(a)&&items.length===2&&sign(a,items[1])===-1&&spelling(items[0])===spelling(items[1]))return [0n,1n];
      const values=items.map(rational);
      if(mul(a)&&values.some(q=>q?.[0]===0n))return [0n,1n];
      if(values.some(q=>!q))return null;
      return values.reduce(([x,y],[z,w],i)=>sum(a)?[x*w+BigInt(sign(a,items[i]))*z*y,y*w]:
        mul(a)?[x*z,y*w]:[x*w,y*z]);
    }
    const q=rational(node);
    return !!q&&(q[0]===0n||q[1]===0n);
  }
  function cancellation(from,to){
    if(!v.complete||!from||!to||from.id===to.id||to.role==='operator'||to.fenceContact===false)return;
    for(const n of nodes.slice().reverse()){
      if(!contains(n,from)||!contains(n,to))continue;
      if(div(n)){
        const [a,b]=kids(n).map(auto);
        const [u,w]=contains(a,from)&&contains(b,to)?[from,to]:contains(b,from)&&contains(a,to)?[to,from]:[];
        if(!u)continue;
        const left=peel(a),right=peel(b);
        const whole=raw(left)===raw(right)&&
          (['number','variable'].includes(left.kind)||u.operandId===a.id||u.operandId===left.id||u.ancestors.at(-1)===a.id)&&
          (['number','variable'].includes(right.kind)||w.operandId===b.id||w.operandId===right.id||w.ancestors.at(-1)===b.id);
        const l=factors(left),r=factors(right);
        const x=l.find(k=>contains(k,u)),y=r.find(k=>contains(k,w));
        const allowed=(k,t)=>k&&(plain(k)||group(k)&&(t.operandId===k.id||['open','close'].includes(t.role)));
        if(!whole&&(!allowed(x,u)||!allowed(y,w)||raw(x)!==raw(y)))continue;
        if(!whole&&(!mul(left)&&sum(left)||!mul(right)&&sum(right)))continue;
        const cancelled=whole?left:x;
        if(zeroNode(cancelled)||zeroNode(right))return null;
        const rest=(list,cut)=>list.filter(k=>k!==cut).map(factorText).join('*')||'1';
        const top=whole?'1':rest(l,x),bottom=whole?'1':rest(r,y);
        const conditions=r.flatMap(k=>condition(factorText(k)));
        for(const k of dotchinCore.walk(cancelled))if(div(k))conditions.push(...condition(factorText(auto(kids(k)[1]))));
        return make(n,bottom==='1'?top:top+'/'+(r.length>2?'('+bottom+')':bottom),conditions,whole?[a,b]:[x,y]);
      }
      if(sum(n)){
        const rows=terms(n),a=rows.find(k=>contains(k.n,from)),b=rows.find(k=>contains(k.n,to));
        if(!a||!b||a===b||!plain(a.n)||!plain(b.n)||a.s===b.s||raw(a.n)!==raw(b.n))continue;
        const rest=rows.filter(k=>k!==a&&k!==b);
        const text=rest.map(({n:k,s},i)=>(s<0?'-':i?'+':'')+raw(k)).join('')||'0';
        return make(n,text,[],[a.n,b.n]);
      }
    }
  }
  function selected(start,end){
    if(!v.complete||start>=end)return;
    const hidden=new Set([...(v.fractionRoute?.mixedJoinIds||[]),...(v.fractionRoute?.mixedFenceIds||[])]);
    const visible=(a,b)=>v.map.filter(m=>!m.autoGroup?.mandatory&&!hidden.has(m.id)&&m.start>=a&&m.end<=b).map(m=>m.id).join(',');
    const ids=visible(start,end);
    return nodes.find(n=>binary(n)&&ids&&visible(range(n).start,range(n).end)===ids);
  }
  function change(n,operation,value,draft=false){
    if(!n||!binary(n)||!v.complete||!(div(n)?['*','/']:['+','-']).includes(operation))return;
    const t=value.trim().replaceAll('−','-');
    if(!t||t.length>128)return;
    const probe=new dotchinCore.Editor({fractionShells:true});
    const p=probe.dispatch({type:'INSERT',text:t,origin:'USER'});
    if(p.rejection||!p.complete||!p.text||[...dotchinCore.walk(p.tree)].some(k=>['relation','collection','quantity','domain','function'].includes(k.kind)))return;
    const [arg]=kids(p.tree);
    if([...dotchinCore.walk(p.tree)].some(k=>div(k)&&zeroNode(kids(k)[1],p)))return;
    if(!arg||!['number','variable','binod','unod','expression'].includes(arg.kind))return;
    const [a,b]=kids(n).map(auto),frac=div(n);
    const operand=known(t)||arg.kind==='variable'?t:'('+t+')';
    if(frac&&(zeroNode(arg,p)||zeroNode(b)))return;
    if(draft){
      const side=k=>'('+factorText(k)+(operation==='/'?':':operation)+(operand.startsWith('-')?'('+operand+')':operand)+')';
      return make(n,side(a)+(frac?'/':'-')+side(b));
    }
    const numeric=s=>{
      const q=dotchinColumn.parse(s.replace(/^[-+]/,''));
      return q&&{n:s.startsWith('-')?-q.value.n:q.value.n,d:q.value.d};
    };
    function side(k){
      const x=numeric(raw(k)),y=numeric(t);
      if(x&&y){
        let num,den;
        if(frac){
          num=x.n*(operation==='*'?y.n:y.d);den=x.d*(operation==='*'?y.d:y.n);
        }else {num=x.n*y.d+(operation==='+'?1n:-1n)*x.d*y.n;den=x.d*y.d;}
        if(!den)return null;
        const d=dotchinColumn.decimal({n:den<0n?-num:num,d:den<0n?-den:den},128);
        return d&&(d.negative?'('+d.raw+')':d.raw);
      }
      return '('+factorText(k)+operation+(operand.startsWith('-')?'('+operand+')':operand)+')';
    }
    const l=side(a),r=side(b);if(!l||!r)return;
    const conditions=frac?[...condition(factorText(b)),...condition(operand)]:[];
    for(const k of dotchinCore.walk(p.tree))if(div(k)){
      const r=p.ranges.get(auto(kids(k)[1]).id);
      conditions.push(...condition(dotchinCore.Editor.rangeText(p,r.start,r.end)));
    }
    return make(n,l+(frac?'/':'-')+r,conditions);
  }
  return {cancellation,selected,change,div};
}
