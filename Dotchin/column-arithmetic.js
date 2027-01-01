'use strict';

// Local column arithmetic. The parent Editor remains the only owner of
// the authored expression; a session owns its independent row/digit addresses.
const dotchinColumn=(()=>{
  const gcd=(a,b)=>{a=a<0n?-a:a;while(b)[a,b]=[b,a%b];return a||1n;};
  const ratio=(n,d=1n)=>{const g=gcd(n,d);return {n:n/g,d:d/g};};
  const add=(a,b,sign=1n)=>ratio(a.n*b.d+sign*b.n*a.d,a.d*b.d);
  const ten=n=>10n**BigInt(n);
  const parse=text=>{
    const m=/^(\d+)(?:[.,](\d*)(?:\((\d+)\))?)?$/.exec(text);
    if(!m||m[2]===''&&!m[3])return null;
    const integer=m[1],prefix=m[2]||'',period=m[3]||'';
    const scale=ten(prefix.length),whole=BigInt(integer)*scale+BigInt(prefix||'0');
    const cycle=period?ten(period.length)-1n:1n;
    return {text,integer,prefix,period,value:ratio(whole*cycle+BigInt(period||'0'),scale*cycle)};
  };
  function decimal(value,limit){
    const negative=value.n<0n,n=negative?-value.n:value.n,d=value.d;
    const integer=String(n/d);let rest=n%d,frac='',repeat=-1;
    const seen=new Map();
    while(rest){
      if(seen.has(rest)){repeat=seen.get(rest);break;}
      if(frac.length>=limit)return null;
      seen.set(rest,frac.length);rest*=10n;frac+=String(rest/d);rest%=d;
    }
    const prefix=repeat<0?frac:frac.slice(0,repeat),period=repeat<0?'':frac.slice(repeat);
    const raw=integer+(frac?','+prefix+(period?'('+period+')':''):'');
    return {integer,prefix,period,negative,raw:(negative?'-':'')+raw};
  }
  const digit=(n,i)=>i<n.prefix.length?n.prefix[i]:n.period?n.period[(i-n.prefix.length)%n.period.length]:'0';
  const lcm=(a,b)=>a/gcd(a,b)*b;
  function plan(view,operatorId,limit=128){
    if(!view.complete||view.drafts.length||view.logicalDraft)return null;
    const operator=view.map.find(t=>t.id===operatorId);
    if(!operator||operator.draft||operator.role!=='operator'||!['+','-','−'].includes(operator.char))return null;
    const find=n=>n.kind==='binod'&&n.parts.some(p=>p.id===operatorId)?n:
      n.parts.filter(p=>p.kind).map(find).find(Boolean);
    const owner=find(view.tree);if(!owner)return null;
    const parts=owner.parts,at=parts.findIndex(p=>p.id===operatorId);
    let first=at-1,last=at+1;
    if(first<0||last>=parts.length)return null;
    const selected=view.caret!==view.selectionEnd;
    if(selected){
      const start=Math.min(view.caret,view.selectionEnd),end=Math.max(view.caret,view.selectionEnd);
      // A partial, non-contiguous or unrelated selection is never silently expanded.
      first=parts.findIndex(p=>p.kind&&view.ranges.get(p.id)?.start===start);
      last=parts.findIndex(p=>p.kind&&view.ranges.get(p.id)?.end===end);
      if(first<0||last<=first||at<=first||at>=last)return null;
    }
    const op=operator.char==='+'?'+':'-';
    if(op==='-'&&last-first!==2)return null;
    // a-b+c cannot be replaced with a-(b+c); the prior sign governs
    // the left operand, so the chosen range is not an independent sum.
    if(first>0&&['-','−','±'].includes(parts[first-1]?.char))return null;
    const operands=[];
    for(let i=first;i<=last;i++){
      const p=parts[i];
      if((i-first)%2){if(p.role!=='operator'||(op==='+'?p.char!=='+':!['-','−'].includes(p.char)))return null;continue;}
      if(p.kind!=='number')return null; // no UNOD, quantity or other operand
      const range=view.ranges.get(p.id);
      if(!range?.ids.length)return null;
      const n=parse(view.text.slice(range.start,range.end));
      if(!n)return null;
      operands.push({...n,id:p.id,range});
    }
    if(operands.length<2)return null;
    const value=operands.slice(1).reduce((a,b)=>add(a,b.value,op==='+'?1n:-1n),operands[0].value);
    const answer=decimal(value,limit);if(!answer)return {error:'Результат превышает предел длины периодической записи'};
    const replacement=answer.negative?'('+answer.raw+')':answer.raw;
    if(answer.integer.length>limit)return {error:'Результат превышает предел длины целой части'};
    const start=operands[0].range.start,end=operands.at(-1).range.end;
    const prefix=Math.max(answer.prefix.length,...operands.map(n=>n.prefix.length));
    const periods=[answer,...operands].map(n=>n.period.length).filter(Boolean);
    const cycle=periods.reduce((a,b)=>lcm(a,BigInt(b)),1n);
    // A repeating decimal has no last digit: use one shared period after
    // the finite prefix. The exact rational result is never rounded.
    const fraction=periods.length?prefix+Number(cycle):prefix;
    if(fraction>limit)return {error:'Общий период превышает предел разрядов поля'};
    const width=Math.max(answer.integer.length,Math.max(...operands.map(n=>n.integer.length))+(op==='+'?1:0));
    const columns=Array.from({length:width+fraction},(_,i)=>width-1-i);
    const rows=operands.map(n=>[...n.integer.padStart(width,' '),...Array.from({length:fraction},(_,i)=>digit(n,i))]);
    const target=[...answer.integer,...Array.from({length:fraction},(_,i)=>digit(answer,i))];
    const expected=target.slice().reverse();
    if(answer.negative)expected.push('-');
    const slots=target.map((_,i)=>width-answer.integer.length+i).reverse();
    if(answer.negative)slots.push(width-answer.integer.length-1);
    // The sign always fits in the reserved, separate left margin.
    return {owner:owner.id,operatorId,first,last,start,end,op,operands,rows,width,fraction,periodStart:periods.length?prefix:null,
      columns,answer,replacement,expected,slots,revision:view.revision,source:view.text};
  }
  class Session{
    constructor(plan){
      this.plan=plan;this.cells=new Map();this.marks=new Map();this.index=0;this.rejected=null;
    }
    get cursor(){return this.plan.slots[this.index]??null;}
    get complete(){return this.index===this.plan.expected.length;}
    enter(char){
      if(this.complete)return false;
      char=char==='−'?'-':char;
      if(char!==this.plan.expected[this.index]){this.rejected=char;return false;}
      this.cells.set(this.cursor,char);this.index++;this.rejected=null;return true;
    }
    backspace(){if(!this.index)return;this.index--;this.cells.delete(this.cursor);this.rejected=null;}
    mark(i){
      if(!Number.isInteger(i)||i<0||i>=this.plan.columns.length)return;
      const max=this.plan.op==='+'?this.plan.operands.length-1:1;
      const current=Math.abs(this.marks.get(i)||0),next=current===max?0:current+1;
      this.marks.set(i,this.plan.op==='+'?next:-next);
    }
  }
  return {parse,decimal,plan,Session};
})();
if(typeof module!=='undefined')module.exports=dotchinColumn;
