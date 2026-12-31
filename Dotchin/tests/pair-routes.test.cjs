'use strict';
const {C,assert,shape,ids,run,erase,put,restored,report}=require('./boundaries/routes.cjs')();
const atoms=['(a+b)','[a+b]','{a+b}','|a+b|','sin(a)','log(2;8)','root(8;3)','0.1(6)'];
const sources=new Set(['(a=b∧c=d)','(a=b)','x_[i,j]','x_{i,j}','x∈{a,b,c}','(x_[i]∈[0.1(6),log(2;8))∧y=|1/(2+3)|)']);
for(const atom of atoms)for(const wrap of ['@','(@)','sin(@)','log(2;@)','x∈[@,b)','(x=@∧y=b)','[(@)]'])sources.add(wrap.replace('@',atom));
for(const a of ['(','['])for(const b of [')',']'])sources.add('x∈'+a+'a,b'+b);
for(const text of sources){
  const seed=new C.Editor({fractionShells:true}).dispatch({type:'INSERT',text,origin:'PASTE'});
  assert.ok(seed.complete&&!seed.rejection,text);
  for(const t of seed.map.filter(t=>t.origin!=='AUTO'&&['open','close'].includes(t.role))){
    for(const travel of [false,true])run('boundary',text,[t.start,travel],(v,step,e)=>{
      const h=e.history.length;
      let mid=step(erase(t.start));
      if(t.owner.startsWith('index_list:')){
        assert.ok(mid.rejection);assert.deepEqual(ids(mid),ids(v));assert.equal(e.history.length,h);return;
      }
      assert.ok(!mid.rejection,'erase');
      if(travel)for(const position of [mid.text.length,0,t.start])mid=step({type:'FOCUS',position});
      if(travel&&mid.text===v.text){restored(v,mid);assert.deepEqual(ids(mid),ids(v));return;}
      const w=step(put(t.start,t.char));
      restored(v,w);
      assert.deepEqual(w.map.filter(m=>m.start!==t.start).map(m=>m.id),v.map.filter(m=>m.start!==t.start).map(m=>m.id));
      assert.deepEqual(ids(step({type:'UNDO'})),ids(mid));
      assert.deepEqual(ids(step({type:'REDO'})),ids(w));
    });
  }
}
for(const text of sources)for(const [i,c] of [...text].entries()){
  if(!/[abcd268ij,;]/.test(c)||text.includes('/')||text.slice(i,i+2)==='in')continue;
  run('content',text,i,(v,step)=>{
    const m=step(erase(i));
    assert.ok(!m.rejection,'erase');
    const w=step(put(i,c));
    restored(v,w);
    assert.deepEqual(ids(w).filter((_,j)=>i!==j),ids(v).filter((_,j)=>i!==j));
  });
}
for(const [source,prefix,kind] of [['(6)','0.1','periodic'],['(x)','sin','argument_list'],['(x)','cos','argument_list']])
  for(const left of ['','a+','[','sin(']){
    const text=left+source+(['[','sin('].includes(left)?left==='['?']':')':'');
    run('owner',text,prefix,(v,step)=>{
      const p=left.length,w=step(put(p,prefix));
      assert.ok(w.complete&&shape(w).some(([a,b,k])=>k===kind&&w.map[a].id===v.map[p].id&&w.map[b].id===v.map[p+2].id),'owner');
      restored(v,step(erase(p,p+prefix.length)));
    });
  }
for(let size=1;size<=5;size++)for(let i=0;i<=size;i++){
  const text='x∈{'+[...'abcde'].slice(0,size).join(',')+'}';
  run('arity',text,i,(v,step,e)=>{
    const p=i===size?text.length-1:3+2*i,h=e.history.length;
    const w=step(put(p,i===size?',f':'f,'));
    if(size===5){assert.ok(w.rejection);assert.deepEqual(ids(w),ids(v));assert.equal(e.history.length,h);}
    else {assert.ok(w.complete&&!w.rejection);restored(v,step(erase(p,p+2)));}
  });
}
for(const [text,marker] of [['|a+b|','b'],['(a=b∧c=d)','d'],['sin(a)','a'],['log(2;8)','8'],['x∈[a,b)','b'],['x∈{a,b,c}','b'],['(a+b)','b'],['0.1(6)','6']]){
  for(const wrap of text.includes('∈')||text.includes('=')?['@']:['@','[@]','sin(@)']){
    const source=wrap.replace('@',text),offset=wrap.indexOf('@');
    for(const side of ['open','close'])for(const replacement of ['7','9']){
      const pos=offset+(side==='open'?text.search(/[({[|]/):text.length-1);
      run('changed',source,[pos,replacement],(v,step)=>{
        const m=step(erase(pos));
        assert.ok(!m.rejection);
        const p=m.text.lastIndexOf(marker);
        const w=step(put(p,replacement,p+1));
        assert.ok(!w.rejection,'change');
        const result=step(put(pos,source[pos]));
        restored({...v,text:source.replace(marker,replacement)},result);
      });
    }
  }
}
for(const [open,close] of Object.entries(C.registry.groups))for(const a of ['a','1','sin(a)','0.1(6)','|x|'])for(const b of ['b','2','log(2;8)','[c]'])for(const right of [true,false]){
  const text=open+a+'+'+b+close;
  run('transfer',text,right,(v,step)=>{
    const p=a.length+(right?2:1);
    step({type:'FOCUS',position:p});
    const draft=step(put(p,right?open:close));
    assert.ok(!draft.rejection&&!draft.complete);
    const away=step({type:'FOCUS',position:right?draft.text.length:0});
    assert.equal(away.map[right?away.map.length-1:p].pairedWith,away.map[right?p:0].id,'transfer');
    const back=step({type:'FOCUS',position:draft.caret});
    assert.deepEqual(ids(back),ids(draft));
  });
}
for(const text of ['sin(a;b)','log(2;8;9)','root(8;2;3)','x∈[a,b,c)','x∈{a,b,c,d,e,f}']){
  run('overflow','a',text,(v,step,e)=>{
    const h=e.history.length,w=step({...put(0,text,1),origin:'PASTE'});
    assert.ok(w.rejection);assert.deepEqual(ids(w),ids(v));assert.equal(e.history.length,h);
  });
}
for(const text of ['sin(x','cos(2','log(2;8','root(8;3','0.(6','0.(123','sinx','cosx']){
  run('auto',text,null,(first,step)=>{
    const w=step({type:'FOCUS',position:0,exit:true});
    const implicit=!text.includes('(');
    assert.ok(!first.rejection&&w.complete);
    assert.equal(w.text,implicit?text:text+')');
    if(implicit)assert.equal(shape(w).length,0);
    else assert.equal(w.map.at(-1).origin,'AUTO');
  });
}
for(const [text,start,end,insert] of [
  ['x∈{a,b,c}',4,4,',d'],['x∈{a,b,c}',4,6,''],['log(2;8)',6,7,'123'],
  ['(a=b∧c=d)',7,8,'123'],['|a+b|',3,4,'123'],['sin(a)',4,5,'123']
]){
  for(const p of [text.search(/[({|]/),text.length-1]){
    run('resize',text,[p,start,end,insert],(v,step)=>{
      assert.ok(!step(erase(p)).rejection);
      const shift=Number(p<start);
      const m=step(put(start-shift,insert,end-shift));
      assert.ok(!m.rejection,'resize');
      const w=step(put(shift?p:m.text.length,text[p]));
      assert.equal(w.text,text.slice(0,start)+insert+text.slice(end));
      assert.ok(w.complete&&!w.rejection,'close');
      assert.deepEqual(shape(w).map(q=>q[2]),shape(v).map(q=>q[2]));
    });
  }
}
for(const text of ['|a+b|','(a=b∧c=d)'])for(const [p,c] of [[2,text[0]],[0,'[']]){
  run('mismatch',text,[p,c],(v,step)=>{
    step(erase(0));
    const w=step(put(p,c));
    assert.ok(!w.complete);
    assert.ok(!w.map.at(-1).pairedWith||w.map.at(-1).pairedWith!==w.map[0].id);
  });
}
report(process.env.DOTCHIN_PAIR_REPORT);
