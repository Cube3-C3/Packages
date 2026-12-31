'use strict';
const {C,assert,shape,ids,run,erase,put,restored,report}=require('./boundaries/routes.cjs')();
const build=text=>{
  const v=new C.Editor({fractionShells:true}).dispatch({type:'INSERT',text,origin:'PASTE'});
  assert.ok(v.complete&&!v.rejection,text);
  return v;
};
const types=v=>[...C.walk(v.tree)].map(n=>n.kind);
const blocks=['sin(a)','log(2;8)','x_[i]','a^2','0.1(6)','1/2'];
for(const frame of ['[|@|]','sin(|@|)','x∈[|@|,b)','(x=|@|∧y=b)','(@)+[b]','[sin(|@|)]']){
  const base=build(frame.replace('@','7')),pairs=shape(base),start=frame.indexOf('@');
  for(const block of blocks)for(const create of [true,false]){
    const from=create?'7':block,to=create?block:'7';
    const text=frame.replace('@',from),target=build(frame.replace('@',to));
    const width=build(from).text.length,after=build(to).text.length;
    for(let mask=0;mask<2**pairs.length;mask++)for(const reverse of [false,true]){
      const slots=pairs.map((pair,i)=>pair[(mask>>i)&1]);
      const cut=reverse?[...slots].reverse():slots;
      const add=reverse?slots:[...slots].reverse();
      run((create?'create':'remove')+pairs.length,text,{frame,from,to,cut,add},(v,step)=>{
        const missing=new Set();
        const pos=(i,size)=>i+(i>start?size-1:0)-[...missing].filter(j=>j<i).length;
        const outside=v.map.filter((t,i)=>(i<start||i>=start+width)&&!slots.includes(i<start?i:i-width+1));
        function check(w,full,size,label){
          assert.ok(!w.rejection,label+' rejected');
          const expected=[...full.text].filter((_,i)=>!missing.has(i<start?i:i>=start+size?i-size+1:start)).join('');
          assert.equal(w.text,expected,label+' projection');
          assert.deepEqual(w.map.filter(t=>outside.some(a=>a.id===t.id)).map(t=>t.id),outside.map(t=>t.id),label+' identity');
        }
        let w=v;
        for(const i of cut){
          w=step(erase(pos(i,width)));missing.add(i);check(w,v,width,'cut');
        }
        const before=ids(w),p=pos(start,width);
        w=step({...put(p,to,p+width),origin:'PASTE'});
        check(w,target,after,'block');
        const fresh=w.map.slice(p,p+after).map(t=>t.id);
        for(const i of add){
          w=step(put(pos(i,after),base.map[i].char));missing.delete(i);check(w,target,after,'restore');
        }
        restored(target,w);
        assert.deepEqual(types(w),types(target),'tree');
        assert.deepEqual(w.map.slice(start,start+after).map(t=>t.id),fresh,'block identity');
        let snapshot;
        for(let i=0;i<=slots.length;i++)snapshot=step({type:'UNDO'});
        assert.deepEqual(ids(snapshot),before,'undo block');
        for(let i=0;i<=slots.length;i++)snapshot=step({type:'REDO'});
        assert.deepEqual(ids(snapshot),ids(w),'redo block');
      });
    }
  }
}
// Restore one outer fence first. The next edit must keep that new ID.
for(const [i,from] of blocks.entries())for(const to of [blocks[(i+1)%blocks.length],blocks[(i+3)%blocks.length]]){
  for(const order of [[0,4,5],[5,4,0],[4,0,5]]){
    const text='[sin(|'+from+'|)]',target=build('[sin(|'+to+'|)]');
    run('swap',text,{from,to,order},(v,step)=>{
      const missing=new Set();
      const pos=i=>i-[...missing].filter(j=>j<i).length;
      for(const i of [5,4,0]){assert.ok(!step(erase(pos(i))).rejection);missing.add(i);}
      const first=order[0];
      const mid=step(put(pos(first),v.text[first]));
      assert.ok(!mid.rejection);missing.delete(first);
      const kept=mid.map[pos(first)].id;
      const start=pos(6);
      let w=step({...put(start,to,start+build(from).text.length),origin:'PASTE'});
      assert.ok(!w.rejection,'swap');
      assert.equal(w.map[pos(first)].id,kept,'first identity');
      for(const i of order.slice(1)){w=step(put(pos(i),v.text[i]));missing.delete(i);}
      restored(target,w);
      assert.deepEqual(types(w),types(target));
      assert.equal(w.map[first].id,kept);
    });
  }
}
report(process.env.DOTCHIN_BLOCK_REPORT);
