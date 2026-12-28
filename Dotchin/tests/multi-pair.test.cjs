'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const C=new Function(fs.readFileSync(__dirname+'/../editor-core.js','utf8')+';return dotchinCore')();
const rows=[];
const shape=v=>v.map.filter(t=>t.pairedWith).map(t=>[v.map.findIndex(a=>a.id===t.pairedWith),v.map.indexOf(t),[...C.walk(v.tree)].find(n=>n.id===t.owner)?.kind]);
const ids=v=>v.map.map(t=>[t.id,t.pairedWith]);
function run(group,text,detail,check){
  const trace=[],row={group,text,detail,trace};
  rows.push(row);
  const e=new C.Editor({fractionShells:true});
  function step(event){
    const record={event};trace.push(record);
    const v=e.dispatch(event);
    Object.assign(record,{text:v.text,caret:v.caret,complete:v.complete,pairs:shape(v),zones:v.states.zones.map(z=>z.kind),rejection:v.rejection?.reason});
    assert.equal(e.invariant(e.builder),null);
    assert.equal(v.map.map(t=>t.char).join(''),v.text);
    assert.equal(new Set(v.map.map(t=>t.id)).size,v.map.length);
    assert.ok(C.isSymbolOffset(v.text,v.caret));
    return v;
  }
  try{
    const v=step({type:'INSERT',text,origin:'PASTE'});
    assert.ok(v.complete&&!v.rejection,'seed');
    check(v,step,e);
  }catch(err){row.error=err.message;row.stack=err.stack;}
}
const erase=(start,end=start+1)=>({type:'DELETE_SELECTION',start,end});
const put=(start,text,end=start)=>({type:'REPLACE',start,end,text,origin:'USER'});
function restored(v,w){
  assert.ok(w.complete&&!w.rejection,'incomplete');
  assert.equal(w.text,v.text);
  assert.deepEqual(shape(w),shape(v));
}
const examples=[
  ['((a+b))','a'],['[|a+b|]','a'],['sin(|a+b|)','a'],['log(2;[a+b])','a'],
  ['(a+b)+[c+d]','a'],['|a+b|+|c+d|','a'],['(x=|a+b|∧y=c)','a'],
  ['x∈[0.1(6),b)','6'],['x∈{a,(b+c),d}','b'],['sin(a)+cos(b)','a'],
  ['(x=sin(a)∧y=|b|)','a'],['[sin(|a+b|)]','a'],['x∈[0.1(6),log(2;8))','6'],
  ['(x=|a|∧y=[b])','a'],['[(a+b)]+|c|','a'],['sin([a])+|b|','a'],
  ['(x_[i]=|a|∧y=(b))','a'],['(x=|a|∧y=1/(b+2))','a']
];
for(const [text,marker] of examples){
  const seed=new C.Editor({fractionShells:true}).dispatch({type:'INSERT',text,origin:'PASTE'});
  assert.ok(seed.complete&&!seed.rejection,text);
  const pairs=shape(seed).filter(([a,b,k])=>k!=='index_list'&&seed.map[a].origin!=='AUTO');
  assert.ok([2,3].includes(pairs.length),text);
  for(let mask=0;mask<2**pairs.length;mask++){
    const slots=pairs.map((pair,i)=>pair[(mask>>i)&1]);
    for(const reverse of [false,true])for(const mode of ['same','reverse','changed','rotate']){
      if(mode==='rotate'&&slots.length===2)continue;
      const cut=reverse?[...slots].reverse():slots;
      const add=mode==='same'?cut:mode==='rotate'?[...cut.slice(1),cut[0]]:[...cut].reverse();
      run('pairs'+slots.length,text,{cut,add,mode},(v,step)=>{
        const missing=new Set(), index=i=>i-[...missing].filter(j=>j<i).length;
        let w=v,expected=v.text;
        const stable=v.map.filter(t=>t.pairedWith&&!slots.includes(v.map.indexOf(t))&&!slots.some(i=>v.map[i].id===t.pairedWith));
        function verify(label){
          assert.ok(!w.rejection,label+' rejected');
          assert.equal(w.text,[...expected].filter((_,i)=>!missing.has(i)).join(''),label+' text');
          for(const t of stable)assert.equal(w.map.find(m=>m.id===t.id)?.pairedWith,t.pairedWith,label+' protected');
        }
        for(const i of cut){
          w=step(erase(index(i)));missing.add(i);verify('delete');
        }
        if(mode==='rotate'){
          const before=ids(w);
          step({type:'UNDO'});
          w=step({type:'REDO'});
          assert.deepEqual(ids(w),before);
        }
        if(mode==='changed'){
          const i=expected.indexOf(marker),p=index(i);
          w=step(put(p,'7',p+1));expected=expected.slice(0,i)+'7'+expected.slice(i+1);verify('content');
        }
        for(const i of add){
          w=step(put(index(i),v.map[i].char));missing.delete(i);verify('insert');
        }
        restored({...v,text:expected},w);
        for(const [i,t] of v.map.entries())if(!slots.includes(i)&&expected[i]===v.text[i])assert.equal(w.map[i].id,t.id);
        const mid=step({type:'UNDO'});
        assert.equal(mid.text,expected.slice(0,add.at(-1))+expected.slice(add.at(-1)+1));
        assert.deepEqual(ids(step({type:'REDO'})),ids(w));
      });
    }
  }
}
// Neither a moved opening nor a wrong glyph may claim its old pair.
for(const text of ['[|a+b|]','[(a+b)]','[sin(a+b)]']){
  const p=text.indexOf('a')-1;
  for(const wrong of [false,true])run('mismatch',text,{wrong},(v,step)=>{
    step(erase(p));step(erase(0));
    const a=step(put(0,'['));
    assert.ok(!a.rejection);
    const w=step(put(wrong?p:p+2,wrong?'{':text[p]));
    assert.ok(!w.complete||w.rejection||w.text!==v.text);
    assert.ok(!w.map.at(-2).pairedWith || w.map.at(-2).pairedWith!==w.map[p].id);
    assert.equal(w.map.at(-1).id,v.map.at(-1).id);
  });
}
if(process.env.DOTCHIN_MULTI_REPORT)fs.writeFileSync(process.env.DOTCHIN_MULTI_REPORT,JSON.stringify(rows));
for(const g of new Set(rows.map(r=>r.group))){
  const cases=rows.filter(r=>r.group===g),fails=cases.filter(r=>r.error);
  console.log(g,cases.length,fails.length, fails.slice(0,5).map(r=>[r.text,r.detail,r.error.slice(0,30)]));
  if(fails.length)process.exitCode=1;
}
