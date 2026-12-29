'use strict';
const {C,assert,ids,run,erase,put,restored,report}=require('./boundaries/routes.cjs')();
const fresh=text=>new C.Editor({fractionShells:true}).dispatch({type:'INSERT',text,origin:'PASTE'});
const kinds=v=>[...C.walk(v.tree)].map(n=>n.kind);
const fixtures=[
  ['12','(a/b)','34'],['si','(a/b)','n(x)'],['0.1','(a/b)','(23)'],
  ['12','((a/b)/(c/d))','34'],['12','(a/b)','(c/d)34'],['12','sin(x)','34'],
  ['12','(a/b)','км']
];
for(const [left,block,right] of fixtures)for(let mask=0;mask<4;mask++)
for(const [prefix,suffix] of [['2+','4'],['a^','3']])
for(const sign of ['','+'])for(const finish of [false,true]){
  const frame=(body,value)=>'[|'+body+'|+'+value+']';
  const text=frame(left+block+right,'7');
  run((sign?'sign':'join')+(finish?'-finish':'-exit'),text,{mask,prefix,block},(v,step,e)=>{
    const a=v.map.filter(m=>m.origin!=='AUTO');
    const locate=m=>w.map.find(t=>t.id===m.id);
    let w=v;
    for(const i of [mask&1?a.length-1:0,mask&2?a.length-4:1])w=step(erase(locate(a[i]).start));
    w=step(erase(locate(a.at(-2)).start));
    for(const c of prefix)w=step(put(w.caret,c));
    const tail=w.map.find(m=>m.end===w.caret);
    const before=w,i=2+left.length;
    w=step(erase(locate(a[i]).start,locate(a[i+block.length-1]).end));
    assert.ok(!w.rejection);
    assert.deepEqual(ids(step({type:'UNDO'})),ids(before));
    const cut=w;w=step({type:'REDO'});assert.deepEqual(ids(w),ids(cut));
    assert.equal(w.caret,locate(a[i-1]).end);
    if(sign)w=step(put(w.caret,sign));
    const h=e.history.length,bad=step(put(w.caret,'@'));
    assert.ok(bad.rejection);assert.deepEqual(ids(bad),ids(w));assert.equal(e.history.length,h);
    w=step({type:'CLEAR_REJECTION'});
    if(finish)w=step(put(locate(tail).end,suffix));
    w=step({type:'FOCUS',position:0,exit:true});
    const expected=fresh(frame(left+sign+right,finish?prefix+suffix:prefix[0]));
    assert.ok(expected.complete);restored(expected,w);assert.deepEqual(kinds(w),kinds(expected));
    for(const m of a.slice(2,-4))if(!a.slice(i,i+block.length).includes(m))assert.ok(locate(m));
    assert.deepEqual(ids(step({type:'FOCUS',position:0,exit:true})),ids(w));
  });
}
// A mandatory operand cannot be removed permanently if this would leave
// an authored operator without its right side.
for(const body of ['12*sin(x)','12*(a/b)'])for(let mask=0;mask<4;mask++){
  run('required','[|'+body+'|+7]',{mask},(v,step)=>{
    let w=v;
    const a=v.map.filter(m=>m.origin!=='AUTO'),at=m=>w.map.find(t=>t.id===m.id);
    for(const i of [mask&1?a.length-1:0,mask&2?a.length-4:1])w=step(erase(at(a[i]).start));
    w=step(erase(at(a.at(-2)).start));
    for(const c of '2+')w=step(put(w.caret,c));
    w=step(erase(at(a[5]).start,at(a.at(-5)).end));
    assert.ok(!w.text.includes('sin')&&!w.text.includes('/'));
    w=step({type:'FOCUS',position:0,exit:true});
    restored(fresh('[|'+body+'|+2]'),w);
    assert.equal(at(a[4]).char,'*');
  });
}
report(process.env.DOTCHIN_DRAFT_REBUILD_REPORT);
