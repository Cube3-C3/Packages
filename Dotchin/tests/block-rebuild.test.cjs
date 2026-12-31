'use strict';
const {C,assert,ids,run,erase,put,restored,report}=require('./boundaries/routes.cjs')();
const kinds=v=>[...C.walk(v.tree)].map(n=>n.kind);
const fresh=text=>new C.Editor({fractionShells:true}).dispatch({type:'INSERT',text,origin:'PASTE'});
function same(v,w){
  assert.ok(v.complete&&!v.rejection,'reference');
  restored(v,w);
  assert.deepEqual(kinds(w),kinds(v));
}
function history(step,v,w){
  const u=step({type:'UNDO'});same(v,u);assert.deepEqual(ids(u),ids(v));
  const r=step({type:'REDO'});same(w,r);assert.deepEqual(ids(r),ids(w));assert.equal(r.caret,w.caret);
}
for(const wrap of ['@','[@]','sin(@)','log(2;@)','x=@','a+@+b']){
  const inContext=x=>wrap.replace('@',x),base=wrap.indexOf('@');
  for(const [left,right] of [['12','34'],['12.3','4'],['ab','cd'],['si','n(x)'],['12','км'],['0.1(2','3)']]){
    for(const sign of ['+','-','*','/']){
      run('split',inContext(left+right),{left,right,sign},(v,step)=>{
        const w=step(put(base+left.length,sign));
        same(fresh(inContext(left+sign+right)),w);
        const t=w.map.find(m=>m.char===sign&&m.origin!=='AUTO'&&!v.map.some(n=>n.id===m.id));
        assert.ok(t);
        const z=step(erase(t.start,t.end));same(v,z);assert.deepEqual(ids(z),ids(v));
        if(sign==='/')history(step,w,z);
      });
    }
  }
  for(const [left,right] of [['12','34'],['x','y'],['si','n(x)'],['12','км'],['','34'],['12',''],['0.1','(23)']]){
    for(const block of ['+7+','sin(t)','(a/b)']){
      if((!left||!right)&&block==='+7+')continue;
      run('remove',inContext(left+block+right),{left,block,right},(v,step)=>{
        const authored=v.map.filter(m=>m.origin!=='AUTO'),i=base+left.length;
        const w=step(erase(authored[i].start,authored[i+block.length-1].end));
        same(fresh(inContext(left+right)),w);
        assert.equal(w.caret,i);
        assert.deepEqual(w.map.map(m=>m.id),authored.filter((_,j)=>j<i||j>=i+block.length).map(m=>m.id));
        history(step,v,w);
      });
    }
  }
  for(const [left,right] of [['12','34'],['x','y'],['0.1',''],['x*','*y'],['(3/4)',''],['','(3/4)']]){
    run('bar',inContext(left+'(2/3)'+right),{left,right},(v,step)=>{
      const w=step(erase(v.text.indexOf('2)/')+2));same(fresh(inContext(left+'(23)'+right)),w);
      assert.equal(w.caret,w.text.indexOf('23)')+1);
      for(const m of v.map.filter(m=>m.char==='*'&&m.origin!=='AUTO'))assert.ok(w.map.some(n=>n.id===m.id));
      history(step,v,w);
    });
  }
}
report(process.env.DOTCHIN_BLOCK_REBUILD_REPORT);
