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
  const operation=c=>['*','×','·'].includes(c)?'*':[':','/','÷'].includes(c)?'/':c==='−'?'-':c;
  const digits=n=>BigInt(n.integer+n.prefix);
  function fixed(x,s){
    const t=String(x).padStart(s+1,'0');
    return s?t.slice(0,-s)+','+t.slice(-s):t;
  }
  function shifted(n,k){
    const s=n.prefix.length-k;
    return fixed(digits(n)*ten(Math.max(0,-s)),Math.max(0,s));
  }
  function products(a,b){
    return [...(b.integer+b.prefix)].reverse().map((d,i)=>{
      const scale=a.prefix.length+b.prefix.length-i;
      const str=fixed(digits(a)*BigInt(d),Math.max(0,scale));
      return {right:-scale,text:str.replace(',',''),i};
    });
  }
  // With the full dividend consumed, a repeated remainder uniquely determines
  // all subsequent steps. decimal() already bounds the quotient at that point.
  function division(a,b,answer,k){
    const left=shifted(a,k),right=shifted(b,k);
    const divisor=BigInt(right),source=left.replace(',','');
    const start=left.split(',')[0].length-answer.integer.length;
    let rest=BigInt(source.slice(0,start)||0);
    const steps=[];
    for(const q of answer.integer+answer.prefix+answer.period){
      const end=start+steps.length,down=source[end]||'0';
      const product=BigInt(q)*divisor;
      rest=rest*10n+BigInt(down)-product;
      steps.push({q,end,down,product:String(product),rest:String(rest)});
    }
    return {left,right,steps};
  }
  class Work{
    constructor(p){
      this.plan=p;this.cells=new Map();this.marks=new Map();this.log=[];
      this.index=0;this.note=null;this.rejected=null;this.complete=false;
      this.pair=1;this.a=p.operands[0];this.b=p.operands[1];this.shift=0;
      if(p.op==='*')this.multiply();else this.divide();
    }
    multiply(){
      const {a,b}=this;
      this.scale=a.prefix.length+b.prefix.length;
      this.total=fixed(digits(a)*digits(b),this.scale);
      this.options=[products(a,b),products(b,a)];this.done=[];
      this.begin('partial',this.options[0][0].right);
    }
    divide(){
      const {a,b,shift}=this;
      this.div=division(a,b,this.plan.answer,Math.max(shift,b.prefix.length));
      this.step=0;this.begin('quotient',0);
    }
    movePoint(delta){
      if(this.index||pointShift(this,delta)===this.shift)return;
      this.shift=pointShift(this,delta);this.note=null;this.divide();
    }
    begin(phase,right){
      this.phase=phase;this.right=right;this.typed='';this.marks.clear();this.note=null;
    }
    get cursor(){return this.complete?null:this.right+this.typed.length;}
    get candidates(){
      return this.options.flat().filter(o=>o.right===this.right&&o.text.endsWith(this.typed));
    }
    move(dx){
      if(this.phase!=='partial'||this.typed)return;
      const positions=this.options.flat().map(o=>o.right).filter(x=>dx*(x-this.right)>0);
      if(positions.length)this.right=dx>0?Math.min(...positions):Math.max(...positions);
      this.note=null;this.rejected=null;
    }
    mark(i){this.note=this.note===i?null:i;}
    backspace(){
      if(this.note!=null){this.marks.delete(this.note);this.note=null;return;}
      if(!this.index)return;
      const log=this.log.slice(0,-1),shift=this.shift;
      Object.assign(this,new Work(this.plan));this.movePoint(shift);
      for(const [right,c] of log){this.right=right;this.enter(c);}
    }
    enter(c){
      if(this.complete)return false;
      if(this.note!=null&&/^\d$/.test(c)){
        this.marks.set(this.note,c);this.note=null;this.rejected=null;return true;
      }
      const s=this.div?.steps[this.step],partial=this.phase==='partial';
      const target=partial?null:this.phase==='sum'?this.total.replace(',',''):this.phase==='quotient'?s.q:s[this.phase];
      const next=c==='Enter'?this.typed:c+this.typed;
      const valid=partial?this.candidates.filter(o=>o.text.endsWith(next)):[];
      if(c==='Enter'?(!partial||!valid.some(o=>o.text===next)):
        !/^\d$/.test(c)||(partial?!valid.length:!target.endsWith(next))){this.rejected=c;return false;}
      this.log.push([this.right,c]);this.index++;this.typed=next;this.rejected=null;
      if(partial){
        if(c!=='Enter'&&valid.some(o=>o.text!==next))return true;
        this.done.push({right:this.right,text:next});
        this.options=this.options.filter(list=>list.some(o=>valid.includes(o)&&o.text===next))
          .map(list=>list.filter(o=>o.right!==this.right));
        if(this.options[0].length)this.begin('partial',this.options[0][0].right);
        else this.begin('sum',-this.scale);
      }else if(target===next){
        this.marks.clear();
        if(this.phase==='sum'){
          if(++this.pair===this.plan.operands.length)this.complete=true;
          else{this.a=parse(this.total);this.b=this.plan.operands[this.pair];this.multiply();}
        }else if(this.phase==='quotient')this.begin('product',0);
        else if(this.phase==='product')this.begin('rest',0);
        else if(++this.step===this.div.steps.length)this.complete=true;
        else this.begin('quotient',0);
      }
      return true;
    }
  }
  function pointShift(w,delta){
    if(w.plan.op!=='/'||!Number.isInteger(delta))return w.shift;
    return Math.max(0,Math.min(w.b.prefix.length,w.shift+delta));
  }
  function plan(view,operatorId,limit=128){
    if(!view.complete||view.drafts.length||view.logicalDraft)return null;
    const operator=view.map.find(t=>t.id===operatorId);
    if(!operator||operator.draft||operator.role!=='operator'||!['+','-','*','/'].includes(operation(operator.char)))return null;
    const find=n=>n.kind==='binod'&&n.parts.some(p=>p.id===operatorId)?n:
      n.parts.filter(p=>p.kind).map(find).find(Boolean);
    const owner=find(view.tree);if(!owner)return null;
    const parts=owner.parts,at=parts.findIndex(p=>p.id===operatorId);
    let first=at-1,last=at+1;
    if(first<0||last>=parts.length)return null;
    const selected=view.caret!==view.selectionEnd;
    if(selected){
      const start=Math.min(view.caret,view.selectionEnd),end=Math.max(view.caret,view.selectionEnd);
      // A range bounded by two operator glyphs denotes the adjoining chain.
      const leftOp=parts.findIndex(p=>p.role==='operator'&&view.map.some(m=>m.id===p.id&&m.start===start));
      const rightOp=parts.findIndex(p=>p.role==='operator'&&view.map.some(m=>m.id===p.id&&m.end===end));
      first=parts.findIndex(p=>p.kind&&view.ranges.get(p.id)?.start===start);
      last=parts.findIndex(p=>p.kind&&view.ranges.get(p.id)?.end===end);
      if(leftOp>0&&rightOp>leftOp&&rightOp+1<parts.length){first=leftOp-1;last=rightOp+1;}
      if(first<0||last<=first||at<=first||at>=last)return null;
    }
    const op=operation(operator.char);
    if((op==='-'||op==='/')&&last-first!==2)return null;
    // a-b+c cannot be replaced with a-(b+c); the prior sign governs
    // the left operand, so the chosen range is not an independent sum.
    if(first>0&&['-','−','±',':','/','÷'].includes(parts[first-1]?.char))return null;
    const operands=[];
    for(let i=first;i<=last;i++){
      let p=parts[i];
      if(op==='/'&&p.kind==='expression'&&p.parts.length===3&&
         view.map.find(t=>t.id===p.parts[0].id)?.autoGroup?.mandatory)p=p.parts[1];
      if((i-first)%2){if(p.role!=='operator'||operation(p.char)!==op)return null;continue;}
      if(p.kind!=='number')return null; // no UNOD, quantity or other operand
      const range=view.ranges.get(p.id);
      if(!range?.ids.length)return null;
      const n=parse(view.text.slice(range.start,range.end));
      if(!n)return null;
      operands.push({...n,id:p.id,range});
    }
    if(operands.length<2)return null;
    let start=view.ranges.get(parts[first].id).start,end=view.ranges.get(parts[last].id).end;
    // Remove only complete grouping shells. Keep arguments, units, implicit
    // products and mandatory fraction boundaries structurally intact.
    if(first===0&&last===parts.length-1){
      const parents=new Map();
      function visit(n){for(const c of n.parts.filter(t=>t.kind)){parents.set(c,n);visit(c);}}
      visit(view.tree);
      for(let node=owner;parents.has(node);){
        const g=parents.get(node),outer=parents.get(g);
        if(g.kind!=='expression'||g.parts.length!==3||g.parts[0].char!=='('||g.parts[2].char!==')')break;
        const auto=view.map.find(t=>t.id===g.parts[0].id)?.autoGroup;
        if(auto?.mandatory&&auto.kind!=='fraction-shell')break;
        const at=outer?.parts.indexOf(g);
        if(outer?.parts[at-1]?.kind||outer?.parts[at+1]?.kind)break;
        if(!auto?.mandatory)({start,end}=view.ranges.get(g.id));
        node=g;
      }
    }
    return calculate({owner:owner.id,operatorId,first,last,start,end,op,limit,
      revision:view.revision,source:view.text},operands);
  }
  function calculate(base,operands){
    const {op,limit}=base;
    if(op==='*'||op==='/'){
      if(operands.some(n=>n.period))return {error:'Нужны целые или конечные десятичные операнды'};
      if(op==='/'&&!digits(operands[1]))return {error:'Деление на ноль невозможно'};
      const value=operands.slice(1).reduce((a,{value:b})=>op==='*'?ratio(a.n*b.n,a.d*b.d):ratio(a.n*b.d,a.d*b.n),operands[0].value);
      const answer=decimal(value,limit);
      if(!answer||answer.integer.length>limit||op==='*'&&operands.reduce((k,n)=>k+n.prefix.length,0)>limit)
        return {error:'Превышен предел разрядов столбика'};
      return {...base,operands,answer,replacement:answer.raw,work:true};
    }
    const value=operands.slice(1).reduce((a,b)=>add(a,b.value,op==='+'?1n:-1n),operands[0].value);
    if(value.n<0n)return {error:"Уменьшаемое должно быть не меньше вычитаемого"};
    const answer=decimal(value,limit);if(!answer)return {error:'Результат превышает предел длины периодической записи'};
    const replacement=answer.raw;
    if(answer.integer.length>limit)return {error:'Результат превышает предел длины целой части'};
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
    const slots=target.map((_,i)=>width-answer.integer.length+i).reverse();
    return {...base,operands,rows,width,fraction,periodStart:periods.length?prefix:null,
      columns,answer,replacement,expected,slots};
  }
  function operandTexts(w){
    if(w.plan.op==='/')return [w.a,w.b].map(n=>w.shift?shifted(n,w.shift):n.text.replace('.',','));
    return (w.plan.op==='*'?[w.a,w.b]:w.plan.operands).map(n=>n.text.replace('.',','));
  }
  function revise(w,texts){
    const p=w.plan,nums=texts.map(parse);
    if(nums.some(n=>!n||n.integer.length>p.limit||n.prefix.length+n.period.length>p.limit))
      return {error:'Проверьте запись числа'};
    if(p.op==='*')nums.push(...p.operands.slice(w.pair+1));
    const next=calculate(p,nums);
    if(next.error)return next;
    if(!w.manual)return new Session(next);
    // Replay local undo only within the current pair, rebased on its new operands.
    const result=new Manual(next);
    Object.assign(result,{rows:w.rows.map(r=>({...r})),q:w.q,phase:w.phase,pos:w.pos,marks:new Map(w.marks)});
    result.log=w.log.filter(item=>item.pair===w.pair).map(item=>({...item,pair:1,a:result.a,b:result.b,shift:0}));
    return result;
  }
  // Free work compares complete numbers only. No intermediate digit is graded.
  class Manual{
    constructor(plan){
      this.plan=plan;this.manual=true;this.cells=new Map();this.log=[];
      this.marks=new Map();this.note=null;this.rejected=null;this.complete=false;
      this.shift=0;this.pair=1;this.a=plan.operands[0];this.b=plan.operands[1];
      this.rows=[];this.q='';this.pos=0;
      this.phase=plan.op==='/'?'quotient':plan.op==='*'?'partial':'sum';
      if(this.phase!=='quotient')this.rows.push({phase:this.phase,text:'',offset:0});
    }
    get index(){return this.log.length;}
    get line(){return this.rows.at(-1);}
    get typed(){return this.phase==='quotient'?this.q:this.line.text;}
    get cursor(){return this.pos;}
    get forward(){return this.phase==='quotient';}
    save(){
      const {phase,q,pos,shift,pair,a,b}=this;
      this.log.push({phase,q,pos,shift,pair,a,b,rows:this.rows.map(r=>({...r})),marks:new Map(this.marks)});
      if(this.log.length>512)this.log.shift();
      this.rejected=null;this.note=null;
    }
    backspace(){
      if(this.note!=null){this.marks.delete(this.note);this.note=null;return;}
      if(this.index)Object.assign(this,this.log.pop());
      this.rejected=null;this.complete=false;
    }
    mark(i){this.note=this.note===i?null:i;}
    movePoint(delta){
      if(this.q||this.rows.length||pointShift(this,delta)===this.shift)return;
      this.save();this.shift=pointShift(this,delta);
    }
    move(dx){
      this.note=null;
      if(dx===1&&this.phase==='rest'&&this.pos===0&&this.typed&&!this.line.down){
        this.save();this.phase='down';this.pos=this.typed.length;return;
      }
      if(this.phase==='down'){this.backspace();return;}
      if(this.plan.op==='*'&&this.pos===0&&dx>0&&this.typed.length<260){
        this.save();this.line.text=' '+this.line.text;return;
      }
      if(this.plan.op==='*'&&dx<0&&!this.pos&&this.typed.startsWith(' ')){
        this.save();this.line.text=this.typed.slice(1);return;
      }
      this.pos=Math.max(0,Math.min(this.typed.length,this.pos-dx));
    }
    submit(silent=false){
      if(this.complete)return true;
      const mul=this.plan.op==='*',div=this.plan.op==='/';
      const raw=div?this.q:this.nav?this.rows[Number(this.nav.slice(1))].text:this.typed;
      const actual=/\d/.test(raw)&&parse(raw.replaceAll(' ','0'));
      const matches=value=>actual&&actual.value.n===value.n&&actual.value.d===value.d;
      if(matches(parse(this.plan.answer.raw).value)){this.complete=true;return true;}
      if(mul&&!this.nav&&this.pair+1<this.plan.operands.length){
        const target=ratio(this.a.value.n*this.b.value.n,this.a.value.d*this.b.value.d);
        if(matches(target)){
          this.save();this.a=parse(decimal(target,256).raw);this.b=this.plan.operands[++this.pair];
          this.phase='partial';this.rows=[{phase:'partial',text:'',offset:0}];this.pos=0;this.marks.clear();
          return true;
        }
      }
      if(!silent)this.rejected='answer';
      return false;
    }
    acceptAnswer(){
      if(this.edit||this.note!=null)return false;
      if(this.plan.op==='/'&&(this.nav?this.nav!=='q':this.phase!=='quotient'))return false;
      return this.submit(true);
    }
    enter(key){
      const c=key==='−'?'-':key==='.'?',':key;
      if(this.complete)return false;
      if(c==='Enter')return this.submit();
      const digit=/^[0-9]$/.test(c),s=this.typed;
      if(this.note!=null&&digit){
        const note=this.note;this.save();this.marks.set(note,c);return true;
      }
      if(this.phase==='down'){
        if(!digit)return false;
        this.save();this.line.text+=c;this.line.down=true;
        this.phase='quotient';this.pos=this.q.length;return true;
      }
      if(this.plan.op==='*'&&['+','-','='].includes(c)&&(c==='='||/\d/.test(s))&&this.rows.length<128){
        this.save();this.phase=c==='='?'sum':'partial';
        this.rows.push({phase:this.phase,text:'',offset:0,sign:c});
        this.pos=0;return true;
      }
      if(this.phase==='quotient'&&c==='-'&&/\d/.test(s)){
        const left=shifted(this.a,this.shift),right=shifted(this.b,this.shift);
        const first=right.split(',')[0].length-1;
        const skip=BigInt(left.replace(',','').slice(0,first+1))<BigInt(right.split(',')[0])?1:0;
        const end=this.line?this.line.end+1:Math.max(0,Math.min(left.split(',')[0].length-1,first+skip));
        this.save();this.rows.push({phase:'product',text:'',end});
        this.phase='product';this.pos=0;return true;
      }
      if(this.phase==='product'&&c==='='&&/\d/.test(s)){
        this.save();this.rows.push({phase:'rest',text:'',end:this.line.end});
        this.phase='rest';this.pos=0;return true;
      }
      if(!/^[0-9,()]$/.test(c)||s.length>=260)return false;
      const next=s.slice(0,this.pos)+c+s.slice(this.pos);
      if(!/^\d*,?\d*(?:\(\d*\)?|\))?$/.test(next.replaceAll(' ','0')))return false;
      this.save();
      if(this.phase==='quotient'){this.q=next;this.pos++;}
      else{
        if(digit&&!/\d/.test(s)&&this.rows.length>1)this.marks.clear();
        this.line.text=next;
      }
      return true;
    }
  }
  class Session{
    constructor(plan){
      if(plan.work)return new Work(plan);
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
  return {parse,decimal,plan,Manual,Session,shifted,operandTexts,revise,pointShift};
})();
if(typeof module!=='undefined')module.exports=dotchinColumn;
