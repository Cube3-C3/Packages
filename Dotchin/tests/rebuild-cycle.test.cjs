'use strict';
const {C,assert,ids,run,erase,put,restored,report}=require('./boundaries/routes.cjs')();
const fresh=text=>new C.Editor({fractionShells:true}).dispatch({type:'INSERT',text,origin:'PASTE'});
const kinds=v=>[...C.walk(v.tree)].map(n=>n.kind);
const frame=(x,y,p,q)=>'[|12'+x+'34+'+p+'+si'+y+'n(t)|+'+q+']';
const original=['(a/b)','sin(x)'],text=frame(...original,'7','9');
const cases={restore:original,swap:['sin(x)','(a/b)'],letters:['5','x'],signs:['+','+'],joined:['','']};
for(const [group,fill] of Object.entries(cases))for(let mask=0;mask<4;mask++)
for(const reverse of [false,true])for(let finish=0;finish<4;finish++){
  run(group,text,{mask,reverse,finish},(v,step,e)=>{
    let w=v;
    const a=v.map.filter(m=>m.origin!=='AUTO'),at=i=>w.map.find(t=>t.id===a[i].id);
    const order=reverse?[1,0]:[0,1],tail=[];
    const act=event=>{w=step(event);assert.ok(!w.rejection,event.type);};
    const checkEdit=event=>{
      const prior=w;act(event);
      const edited=w,h=e.history.length;
      const bad=step(put(w.caret,'@'));
      assert.ok(bad.rejection);assert.deepEqual(ids(bad),ids(edited));assert.equal(e.history.length,h);
      act({type:'UNDO'});assert.deepEqual(ids(w),ids(prior));assert.equal(w.text,prior.text);
      act({type:'REDO'});assert.deepEqual(ids(w),ids(edited));assert.equal(w.text,edited.text);
      assert.equal(w.caret,edited.caret);
    };
    for(const i of [mask&1?a.length-1:0,mask&2?a.length-4:1])act(erase(at(i).start));
    for(const k of order){
      act(erase(at(text.indexOf('79'[k])).start));
      for(const c of ['2+','a^'][k])act(put(w.caret,c));
      tail[k]=w.map.find(t=>t.end===w.caret).id;
    }
    const starts=original.map(s=>text.indexOf(s));
    for(const k of order){
      const i=starts[k];checkEdit(erase(at(i).start,at(i+original[k].length-1).end));
      assert.equal(w.caret,at(i-1).end);
    }
    for(const k of [...order].reverse())if(fill[k])checkEdit(put(at(starts[k]-1).end,fill[k]));
    for(const k of [...order].reverse())if(finish&(1<<k)){
      const anchor=w.map.find(t=>t.id===tail[k]);assert.ok(anchor);
      act(put(anchor.end,'43'[k]));
    }
    const exit={type:'FOCUS',position:0,exit:true};act(exit);
    const expected=fresh(frame(...fill,finish&1?'2+4':'2',finish&2?'a^3':'a'));
    assert.ok(expected.complete);restored(expected,w);assert.deepEqual(kinds(w),kinds(expected));
    for(const i of [0,1,a.length-4,a.length-1,...starts.flatMap((i,k)=>[i-1,i+original[k].length])])assert.ok(at(i));
    const saved=ids(w);act(exit);assert.deepEqual(ids(w),saved);
  });
}
report(process.env.DOTCHIN_REBUILD_CYCLE_REPORT);
