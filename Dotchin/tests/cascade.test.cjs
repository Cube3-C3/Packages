'use strict';
// The legacy nested cascade reaches six floors. Preserve its full edit
// trace under an extended profile, and verify default rejection separately.
const {C,assert,ids,run,erase,put,restored,report}=require('./boundaries/routes.cjs')((group,text)=>{
  if(group!=='nested'||!text.startsWith('1/(log(2;'))return C.registry;
  assert.match(fresh(text).rejection?.reason||'',/этажей/);
  return {...C.registry,limits:{...C.registry.limits,floors:6}};
});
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
const authored=v=>v.map.filter(t=>t.origin!=='AUTO');
const snapshots=new Map();
function reference(text){
  if(!snapshots.has(text))snapshots.set(text,fresh(text));
  return snapshots.get(text);
}
for(const wrap of ['@','[|@|]','log(2;@)','1/(@)','(@)/7','1/(log(2;@)/7)']){
  const ctx=x=>wrap.replace('@',x),base=wrap.indexOf('@');
  for(const [left,right,input] of [
    ['(1/2)','34','5'],['(1/2)','in(x)','s'],['(1/2)','км','5'],
    ['(1/2)','ab','x'],['(1/2)','(23)','0.1'],['(1/2)','34','+'],
    ['(1/2)','34','/'],['(1/2)','(3/4)','5'],['12','(3/4)','5'],
    ['12','34','/'],['si','n(x)','+'],['0.1','(23)','+'],['(1/2)','*34','5']
  ]){
    for(const block of ['(a/b)','((a/b)/(c/d))']){
      const group=block==='(a/b)'?'single':'nested';
      run(group,ctx(left+block+right),{left,right,input,block},(v,step)=>{
        const i=base+left.length,a=authored(v);
        const w=step(erase(a[i].start,a[i+block.length-1].end));
        same(reference(ctx(left+right)),w);
        assert.equal(w.caret,authored(w)[i-1].end);
        const z=step(put(w.caret,input));
        same(reference(ctx(left+input+right)),z);
        const added=authored(z).filter(t=>!w.map.some(u=>u.id===t.id));
        assert.equal(added.map(t=>t.char).join(''),input);
        if(input!=='/')assert.equal(z.caret,added.at(-1).end);
        const r=step(erase(added[0].start,added.at(-1).end));
        same(w,r);assert.deepEqual(ids(r),ids(w));assert.equal(r.caret,w.caret);
        history(step,z,r);
      });
    }
  }
  for(const middle of ['(a/b)(c/d)','((a/b)/c)','(a/(b/c))','(a/b)(c/d)(e/f)']){
    for(const direction of [0,-1])run('chain',ctx('12'+middle+'34'),{middle,direction},(v,step)=>{
      let w=v,body=middle;
      while(body.includes('/')){
        const j=direction?body.lastIndexOf('/'):body.indexOf('/');
        const m=authored(w)[base+2+j],prev=w;
        w=step(erase(m.start,m.end));body=body.slice(0,j)+body.slice(j+1);
        same(reference(ctx('12'+body+'34')),w);
        if(!body.includes('/'))history(step,prev,w);
      }
    });
  }
}
report(process.env.DOTCHIN_CASCADE_REPORT);
