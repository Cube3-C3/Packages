'use strict';
const {C,assert,shape,ids,run,erase,put,restored,report}=require('./boundaries/routes.cjs')();
const build=text=>{
  const v=new C.Editor({fractionShells:true}).dispatch({type:'INSERT',text,origin:'PASTE'});
  assert.ok(v.complete&&!v.rejection,text);
  return v;
};
// Deliberately cover different addresses rather than a full product of masks.
const frames=['[|7|]+b','b+sin(|7|)','(x=|7|∧y=b)','[sin(|7|)]+b'];
const paths=[['2+','3','2'],['3/','4','3'],['a^','2','a'],['0.','6','0'],['sin(', 'a)','sin'],['sin(a',')','sina'],['0.1(6',')','0.16'],['log(2;','8)','log2'],['','5','7'],['23','4','23'],['sin(a)','+1','sin(a)'],['1/2','+1','((1)/(2))']];
for(const text of frames)for(const right of [false,true]){
  const base=build(text),cut=shape(base).map(pair=>pair[Number(right)]).sort((a,b)=>b-a);
  for(const [prefix,suffix,settled] of paths)for(const mode of ['edit','exit']){
    const neighbor='43';
    run(mode,text,{cut,prefix,suffix,settled,neighbor},(v,step,e)=>{
      let w=v;
      for(const i of cut){w=step(erase(i));assert.ok(!w.rejection,'cut');}
      const anchor=v.map[text.indexOf('7')].id;
      w=step(erase(w.map.find(t=>t.id===anchor).start));
      const start=w.caret,typed=chars=>{
        for(const text of chars){
          w=step({type:'INSERT',text,origin:'USER'});
          assert.ok(!w.rejection,'type '+text);
        }
      };
      typed(prefix);
      const old=w,history=e.history.length;
      const at=w.map.find(m=>m.id===v.map[text.indexOf('b')].id).start;
      const focus=position=>step({type:'FOCUS',position});
      w=focus(at);
      assert.deepEqual(ids(w),ids(old),'visit');
      assert.equal(w.caret,at);
      assert.equal(e.history.length,history);
      {
        w=step(put(at,'1289',at+1));
        assert.ok(!w.rejection,'first edit');
        assert.equal(w.text,old.text.replace('b','1289'));
        const first=w;

        w=step(put(at,neighbor,at+4));
        assert.ok(!w.rejection,'neighbor');
        assert.equal(w.text,old.text.replace('b',neighbor),'neighbor text');
        const edited=w;
        assert.deepEqual(ids(step({type:'UNDO'})),ids(first),'undo second');
        assert.deepEqual(ids(step({type:'UNDO'})),ids(old),'undo first');
        assert.deepEqual(ids(step({type:'REDO'})),ids(first),'redo first');
        w=step({type:'REDO'});assert.deepEqual(ids(w),ids(edited),'redo');
      }
      const neighborAt=at,kept=w.map.slice(neighborAt,neighborAt+neighbor.length).map(t=>t.id);
      if(mode==='exit'){
        w=step({type:'FOCUS',position:w.caret,exit:true});
        // Fresh |sin| can start a compact call. At exit the existing
        // physical outer pairs must instead retain their identities.
        assert.ok(w.complete&&!w.rejection,'settle');
        assert.equal(w.text,text.replace('7',settled).replace('b',neighbor),'settled text');
        for(const t of v.map.filter(t=>t.pairedWith))
          assert.equal(w.map.find(m=>m.id===t.id)?.pairedWith,t.pairedWith,'outer ID');
        const again=step({type:'FOCUS',position:w.caret,exit:true});
        assert.deepEqual(ids(again),ids(w),'idempotent exit');
      }else{
        const before=w;
        w=focus(old.caret+(at<start?neighbor.length-1:0));
        assert.deepEqual(ids(w),ids(before),'return');
        typed(suffix);
        const target=build(text.replace('7',prefix+suffix).replace('b',neighbor));
        const edges=shape(target).filter(([a])=>!target.map[a].autoGroup)
          .filter(([a,b])=>a<text.indexOf('7')+(at<start?neighbor.length-1:0));
        assert.equal(edges.length,cut.length,'outer count');
        for(const i of edges.map(pair=>pair[Number(right)]).sort((a,b)=>a-b)){
          w=step(put(i,target.map[i].char));assert.ok(!w.rejection,'pair');
        }
        restored(target,w);
        assert.deepEqual([...C.walk(w.tree)].map(n=>n.kind),[...C.walk(target.tree)].map(n=>n.kind),'tree');
      }
      assert.deepEqual(w.map.filter(t=>kept.includes(t.id)).map(t=>t.id),kept,'neighbor IDs');
    });
  }
}
report(process.env.DOTCHIN_REPEAT_REPORT);
