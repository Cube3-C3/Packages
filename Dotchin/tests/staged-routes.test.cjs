'use strict';
const {C,assert,shape,ids,run,erase,put,restored,report}=require('./boundaries/routes.cjs')();
const build=text=>{
  const v=new C.Editor({fractionShells:true}).dispatch({type:'INSERT',text,origin:'PASTE'});
  assert.ok(v.complete&&!v.rejection,text);
  return v;
};
const types=v=>[...C.walk(v.tree)].map(n=>n.kind);
const frames=['[|@|]','sin(|@|)','x∈[|@|,b)','(x=|@|∧y=b)','(@)+[b]','[sin(|@|)]'];
const blocks=['sin(a)','log(2;8)','a^2','0.1(6)','1/2','x_i','a+b'];
for(const frame of frames){
  const base=build(frame.replace('@','7')),pairs=shape(base),start=frame.indexOf('@');
  for(let mask=0;mask<2**pairs.length;mask++){
    const slots=pairs.map((pair,i)=>pair[(mask>>i)&1]);
    const cut=mask%2?[...slots].reverse():slots;
    for(const mode of ['type','move','exit']){
      for(const [k,to] of (mode==='exit'?['']:blocks).entries()){
        const from=mode==='type'?'7':['1/2','sin(a)','x_[i]','log(2;8)','a^2','0.1(6)','(a+b)'][k];
        const text=frame.replace('@',from),width=build(from).text.length;
        run(mode+pairs.length,text,{frame,cut,from,to},(v,step)=>{
          const missing=new Set();
          const pos=(i,size)=>i+(i>start?size-1:0)-[...missing].filter(j=>j<i).length;
          let w=v;
          for(const i of cut){
            w=step(erase(pos(i,width)));missing.add(i);
            assert.ok(!w.rejection,'cut');
          }
          const p=pos(start,width);
          w=step(erase(p,p+width));
          const prefix=w.text.slice(0,p),suffix=w.text.slice(p);
          assert.equal(w.text,[...base.text].filter((_,i)=>!missing.has(i)&&i!==start).join(''),'empty');
          assert.ok(!w.rejection&&!w.complete,'vacancy');
          if(mode==='exit'){
            w=step({type:'FOCUS',position:0,exit:true});
            restored(v,w);assert.deepEqual(ids(w),ids(v),'rollback');return;
          }
          const empty=ids(w);
          if(mode==='move'){
            w=step({type:'UNDO'});assert.equal(w.text,prefix+build(from).text+suffix);
            w=step({type:'REDO'});assert.deepEqual(ids(w),empty);
          }
          const local=new C.Editor({fractionShells:true});
          let inner;
          for(const char of to){
            const event={type:'INSERT',text:char,origin:'USER'};
            inner=local.dispatch(event);
            assert.ok(!inner.rejection,'control');
            w=step(event);
            assert.ok(!w.rejection,'input '+char);
            assert.equal(w.text,prefix+inner.text+suffix,'prefix '+char);
            assert.equal(w.caret,p+inner.caret,'caret '+char);
            if(mode==='move'&&inner.text.length===1){
              for(const position of [p,p+1]){
                const before=ids(w);
                w=step({type:'FOCUS',position});
                assert.deepEqual(ids(w),before,'local focus');
                assert.equal(w.caret,position);
              }
            }
          }
          const target=build(frame.replace('@',inner.text.includes('/')?to:inner.text));
          const fresh=w.map.slice(p,p+inner.text.length).map(t=>t.id);
          for(const i of [...cut].reverse()){
            w=step(put(pos(i,inner.text.length),base.map[i].char));missing.delete(i);
            assert.ok(!w.rejection,'restore');
          }
          restored(target,w);
          assert.deepEqual(types(w),types(target),'tree');
          assert.deepEqual(w.map.slice(start,start+fresh.length).map(t=>t.id),fresh,'new IDs');
          const intact=w.map.filter((_,i)=>i<start||i>=start+fresh.length).filter(t=>empty.some(([id])=>id===t.id));
          assert.deepEqual(intact.map(t=>t.id),empty.map(([id])=>id),'outside IDs');
          step({type:'UNDO'});assert.deepEqual(ids(step({type:'REDO'})),ids(w));
        });
      }
    }
  }
}
// A user can abandon a partially typed operand without leaving its address.
for(const frame of frames){
  const text=frame.replace('@','7'),base=build(text),pairs=shape(base);
  for(let mask=0;mask<2**pairs.length;mask++){
    const cut=pairs.map((pair,i)=>pair[(mask>>i)&1]).sort((a,b)=>b-a);
    run('retype',text,{frame,cut},(v,step)=>{
      const p=frame.indexOf('@')-cut.filter(i=>i<frame.indexOf('@')).length;
      for(const i of cut)assert.ok(!step(erase(i)).rejection);
      const empty=step(erase(p));
      let w=empty;
      for(const text of '23')w=step({type:'INSERT',text,origin:'USER'});
      assert.equal(w.text,empty.text.slice(0,p)+'23'+empty.text.slice(p));
      for(let i=0;i<2;i++)w=step({type:'DELETE',direction:'backward'});
      assert.equal(w.text,empty.text,'second vacancy');
      assert.equal(w.caret,p);
      for(const text of 'a+b')w=step({type:'INSERT',text,origin:'USER'});
      for(const i of [...cut].reverse())w=step(put(i+(i>frame.indexOf('@')?2:0),base.map[i].char));
      restored(build(frame.replace('@','a+b')),w);
    });
  }
}
report(process.env.DOTCHIN_STAGED_REPORT);
