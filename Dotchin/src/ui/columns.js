// A single projection of the child session. Decimal separators have their
// own columns; a periodic tail is shown as one common cycle, never truncated.
function workTable(w,table,cell){
  const p=w.plan,op=cell(p.op==='*'?'×':'÷','column-operator',{'data-column-close':p.operatorId});
  const blank=()=>cell(''),row=(cells,cls='')=>{
    const tr=math('mtr',...cells);tr.setAttribute('class',cls);table.append(tr);
  };
  const mark=i=>cell(w.marks.get(i)||'','column-mark'+(w.note===i?' column-current':''),{'data-column-carry':i});
  const digit=(d,active=false)=>cell(d,'column-digit'+(active&&w.note==null?' column-current':''));
  const span=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
  table.classList.add('column-work');table.dataset.phase=w.phase;
  if(p.op==='*'){
    const left=Math.max(w.total.split(',')[0].length,w.a.integer.length,w.b.integer.length)+1;
    const line=(lead,fn,cls)=>{
      const cells=[lead];
      for(let j=left-1;j>=-w.scale;j--){
        if(j===-1)cells.push(cell(cls==='column-marks'?'':',','column-separator'));
        cells.push(fn(j));
      }
      row(cells,cls);
    };
    line(blank(),j=>mark(left-1-j),'column-marks');
    for(const n of [w.a,w.b])line(n===w.b?op:blank(),j=>digit(j>=0?n.integer.at(-1-j):n.prefix[-1-j]),'column-operand');
    const parts=[...w.done,{right:w.right,text:w.typed}];
    parts.forEach(({text,right},i)=>line(i===1&&w.phase==='sum'&&i<w.done.length?cell('+'):blank(),j=>{
      const k=j-right;
      return digit(k>=0?text.at(-1-k):j>=0?'0':'',i===w.done.length&&j===w.cursor);
    },!i||i===w.done.length&&w.phase==='sum'?'column-result':''));
  }else{
    table.classList.add('column-division');
    const d=w.div,steps=d.steps,s=steps[w.step],a=p.answer;
    const left=w.index?d.left:dotchinColumn.shifted(w.a,w.shift);
    const right=w.index?d.right:dotchinColumn.shifted(w.b,w.shift);
    const L=Math.max(left.replace(',','').length,s.end+1),R=Math.max(right.replace(',','').length,w.step+1);
    const point=(side)=>cell(',','column-separator',w.index?{}:{'data-point':side});
    const number=(str,len,side)=>{
      const chars=str.replace(',',''),pos=str.split(',')[0].length;
      const cells=span(len,i=>digit(chars[i]));
      if(str.includes(','))cells.splice(pos,0,point(side));
      else cells.push(blank());
      return cells;
    };
    const pad=n=>span(n,blank);
    const marks=span(R,i=>i<right.replace(',','').length?mark(i):blank());
    marks.splice(right.split(',')[0].length,0,blank());
    row([...pad(L+2),blank(),...marks],'column-marks');
    op.classList.add('corner');
    row([blank(),...number(left,L,'left'),op,...number(right,R,'right')],'column-operand');
    const quotient=span(R,i=>{
      const active=i===w.step&&w.phase==='quotient';
      const td=digit(i<w.step||i===w.step&&!active?steps[i].q:'',active);
      if(a.period&&i>=a.integer.length+a.prefix.length)td.classList.add('column-repeated');
      return td;
    });
    quotient.splice(a.integer.length,0,w.step>=a.integer.length?cell(',','column-separator'):blank());
    quotient.unshift(blank());quotient.forEach(td=>td.classList.add('quotient'));
    for(let i=0;i<=w.step;i++){
      const t=steps[i],current=i===w.step;
      const work=(phase,text)=>{
        const active=current&&w.phase===phase;
        const cells=span(L,j=>{
          const k=t.end-j;
          const td=digit(k>=0?text.at(-1-k):phase==='rest'&&!current&&k===-1?steps[i+1].down:'',active&&k===w.cursor);
          if(phase==='rest'&&k>=0&&k<Math.max(t.product.length,t.rest.length))td.classList.add('difference');
          return td;
        });
        cells.splice(left.split(',')[0].length,0,blank());
        row([phase==='product'?cell('−'):blank(),...cells,...(!i&&phase==='product'?quotient:[])]);
      };
      work('product',!current||w.phase==='rest'?t.product:w.phase==='product'?w.typed:'');
      if(!current||w.phase==='rest')work('rest',current?w.typed:t.rest);
    }
  }
  return table;
}
function manualTable(w,table,cell){
  const p=w.plan,div=p.op==='/',mul=p.op==='*',blank=()=>cell('');
  const op=cell(({'+':'+','-':'−','*':'×','/':'÷'})[p.op],'column-operator',{'data-column-close':p.operatorId});
  table.classList.add('column-work','column-manual');table.dataset.phase=w.phase;
  const row=(cells,cls='')=>{
    const tr=math('mtr',...cells);tr.setAttribute('class',cls);table.append(tr);
  };
  // Coordinates count digits only. Punctuation occupies narrow shared gaps.
  const digits=s=>s.replace(/[^0-9 ]/g,'').length;
  function grid(lines){
    const keys=new Set();
    for(const l of lines){
      let x=l.x*4;l.map=new Map();
      for(const [i,c] of [...l.s].entries()){
        const k=x+({',':-3,'(':-2,')':-1}[c]??0);
        l.map.set(k,{c:c===' '?'':c,i});keys.add(k);
        if(/[0-9 ]/.test(c))x+=4;
      }
      if(w.edit||w.nav)l.active=l.track===(w.edit?'o'+w.edit.i:w.nav);
      if(l.active){
        const i=w.edit?w.edit.pos:w.pos-(l.track==='q'||w.phase==='down'&&!w.nav?0:1);
        l.cursor=i<0?(l.x-1)*4:i>=l.s.length?x:[...l.map].find(([,v])=>v.i===i)?.[0];
        keys.add(l.cursor);
      }
    }
    const min=Math.min(...keys,0),max=Math.max(...keys,0);
    for(let k=Math.ceil(min/4)*4;k<=max;k+=4)keys.add(k);
    const cols=[...keys].sort((a,b)=>a-b);
    return (l,marks=false)=>cols.map(k=>{
      const v=l?.map.get(k),sep=k%4!==0;
      const cls=sep?'column-separator':'column-digit';
      if(marks&&!sep){
        const i=(k-Math.ceil(min/4)*4)/4;
        return cell(w.marks.get(i)||'','column-mark'+(w.note===i?' column-current':''),{'data-column-carry':i});
      }
      const td=cell(v?.c||'',cls+(l?.cursor===k&&w.note==null?' column-current':''));
      if(l&&(v||l.cursor===k||!l.s&&k===l.x*4)){
        td.dataset.track=l.track;td.dataset.offset=String(v?.i??(k<l.x*4?0:l.s.length));
      }
      if(sep&&!v)td.firstElementChild.textContent=',';
      if(v?.c===','&&l.point&&!w.q&&!w.edit&&!w.rows.length)td.setAttribute('data-point',l.point);
      if(l?.bar&&k>=l.bar[0]*4&&k<=l.bar[1]*4)td.classList.add('difference');
      return td;
    });
  }
  const texts=w.edit?.texts||dotchinColumn.operandTexts(w);
  if(!div){
    const nums=mul?[w.a,w.b]:p.operands;
    const operands=texts.map((s,i)=>({s,x:1-digits(s.split(',')[0]),track:'o'+i}));
    const scale=mul?w.a.prefix.length+w.b.prefix.length:Math.max(...nums.map(n=>n.prefix.length+n.period.length));
    const lines=w.rows.map((r,i)=>({track:'r'+i,s:r.text,x:r.text.includes(',')?1-digits(r.text.split(',')[0]):1+scale-r.offset-digits(r.text),active:r===w.line}));
    const cells=grid([...operands,...lines]);
    row([blank(),...cells(null,true)],'column-marks');
    operands.forEach((l,i)=>row([i===nums.length-1?op:blank(),...cells(l)],'column-operand'));
    lines.forEach((l,i)=>row([i&&w.rows[i].phase==='partial'?cell(w.rows[i].sign==='-'?'−':'+'):blank(),...cells(l)],!i||w.rows[i].phase==='sum'?'column-result':''));
  }else{
    table.classList.add('column-division');op.classList.add('corner');
    const left={track:'o0',s:texts[0],x:0,point:'left'};
    const right={track:'o1',s:texts[1],x:0,point:'right'};
    const q={track:'q',s:w.q,x:0,active:w.phase==='quotient'};
    const lines=w.rows.map((r,i)=>{
      const x=r.end+1+Number(!!r.down)-digits(r.text);
      return {track:'r'+i,s:r.text,x,active:r===w.line&&w.phase!=='quotient',
        bar:r.phase==='rest'?[Math.min(x,r.end+1-digits(w.rows[i-1].text)),r.end]:null};
    });
    const L=grid([left,...lines]),R=grid([right,q]);
    row([blank(),...L(null),blank(),...R(null,true)],'column-marks');
    row([blank(),...L(left),op,...R(right)],'column-operand');
    const quotient=[blank(),...R(q)];quotient.forEach(n=>n.classList.add('quotient'));
    if(!lines.length)row([blank(),...L(null),...quotient]);
    lines.forEach((l,i)=>row([w.rows[i].phase==='product'?cell('−'):blank(),...L(l),...(!i?quotient:[])],w.rows[i].phase));
  }
  return table;
}
function columnTable(session){
  const p=session.plan,table=math('mtable');
  table.classList.add('column-arithmetic');
  table.setAttribute('data-column-owner',p.owner);
  table.setAttribute('align','baseline 2');
  table.setAttribute('columnspacing','0em');
  table.setAttribute('rowspacing','.10em');
  const cell=(value,cls='',attrs={})=>{
    // An invisible digit reserves the exact same glyph box before entry.
    // NBSP collapses to a short or zero-height MathML result row.
    const token=math('mtext');token.textContent=value||'0';
    const td=math('mtd',token);if(cls)td.setAttribute('class',cls);
    td.classList.toggle('column-empty',!value);
    for(const [k,v] of Object.entries(attrs))td.setAttribute(k,String(v));return td;
  };
  if(session.edit&&!session.manual){
    const draft=new dotchinColumn.Manual(p);draft.edit=session.edit;
    return manualTable(draft,table,cell);
  }
  if(session.manual)return manualTable(session,table,cell);
  if(p.work)return workTable(session,table,cell);
  const makeRow=(lead,items,cls)=>{
    const tr=math('mtr',lead);
    items.forEach((item,i)=>{
      if(i===p.width&&p.fraction)tr.append(cell(cls==='column-marks'?'':',','column-separator'));
      tr.append(item);
    });
    tr.setAttribute('class',cls);table.append(tr);return tr;
  };
  makeRow(cell('','column-margin'),p.columns.map((_,i)=>cell('','column-mark',{'data-column-carry':i,'aria-label':'Перенос или заём, разряд '+p.columns[i]})),'column-marks');
  p.rows.forEach((digits,j)=>{
    const n=p.operands[j],last=j===p.rows.length-1;
    makeRow(cell(last?(p.op==='+'?'+':'−'):'',last?'column-operator':'column-margin',last?{'data-column-close':p.operatorId,'aria-label':'Свернуть вычисление'}:{}),
      digits.map((d,i)=>cell(d===' '?'':d,'column-digit'+(n.period&&i>=p.width+n.prefix.length?' column-repeated':''),{'data-column-address':j+':'+p.columns[i]})),'column-operand');
  });
  const result=makeRow(cell('','column-result-sign',{'data-column-result':-1}),p.columns.map((_,i)=>cell('','column-result-cell'+(p.periodStart!=null&&i>=p.width+p.periodStart?' column-repeated':''),{'data-column-result':i})),'column-result');
  result.setAttribute('aria-label','Ответ справа налево');
  updateColumnTable(table,session);return table;
}
function updateColumnTable(table,session){
  if(session.manual||session.edit)return;
  if(session.plan.work){table.classList.toggle("column-rejected",session.rejected!=null);return;}
  const set=(n,value)=>{n.firstElementChild.textContent=value||'0';n.classList.toggle('column-empty',!value);};
  for(const n of table.querySelectorAll('[data-column-carry]')){
    const value=session.marks.get(Number(n.getAttribute('data-column-carry')));
    set(n,value?value<0?'−'+(-value):String(value):'');
  }
  for(const n of table.querySelectorAll('[data-column-result]')){
    const i=Number(n.getAttribute('data-column-result'));
    const value=session.cells.get(i);set(n,value==='-'?'−':value);
    n.classList.toggle('column-current',i===session.cursor);
  }
  table.classList.toggle('column-rejected',session.rejected!=null);
}
