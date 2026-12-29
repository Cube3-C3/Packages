'use strict';
const {C,assert,shape,ids,run,erase,put,restored,report}=require('./boundaries/routes.cjs')();
// Authored fixtures: symbols to remove, expected result of leaving them absent.
const fixtures=[
  ['[|a+b*c|]','+*','[|abc|]'],
  ['[|a^2+b|]','^+','[|a2b|]'],
  ['[|1.2+3|]','.+','[|123|]'],
  ['[log(a+b;8)]','+;','[log(ab8)]'],
  ['[|x_[i,j]+b|]',',+','[|x_[ij]b|]'],
  ['[|x_[i]+b|]','_+','[|x[i]b|]'],
  ['(x=|a+b|∧y=c)','+∧','(x=|ab|∧y=c)'],
  ['(x∈[a,b)∧y=c)','∈,','(x∈[a,b)∧y=c)'],
  ['[|a+b*c|+7+9]','+*','[|abc|+7+9]'],
  ['[|a+b*c-d|]','+*-','[|abcd|]']
];
const build=text=>new C.Editor({fractionShells:true}).dispatch({type:'INSERT',text,origin:'PASTE'});
for(const [text,signs,exit] of fixtures)for(let mask=0;mask<4;mask++)for(const reverse of [false,true]){
  const mixed=text.includes('7');
  for(const mode of ['restore','fences','exit','partial',...(mixed?['draft','finish']:[])]){
    run(mode,text,{mask,reverse,signs},(v,step,e)=>{
      const cuts=shape(v).sort((a,b)=>a[0]-b[0]).slice(0,2).map((p,i)=>p[(mask>>i)&1]);
      const marks=[...signs].map(c=>text.indexOf(c));
      if(reverse)marks.reverse();
      const missing=new Set(),chars=[...text];
      const pos=i=>chars.slice(0,i).map((c,j)=>missing.has(j)?'':c).join('').length;
      let w=v;
      const check=label=>{
        assert.ok(!w.rejection,label);
        assert.equal(w.text,chars.filter((c,i)=>!missing.has(i)).join(''),label+' text');
      };
      const remove=i=>{w=step(erase(pos(i)));missing.add(i);check('erase '+text[i]);};
      const restore=i=>{w=step(put(pos(i),text[i]));missing.delete(i);check('return '+text[i]);};
      const draft=(c,prefix)=>{
        const i=text.indexOf(c);remove(i);missing.delete(i);chars[i]='';
        for(const t of prefix){w=step(put(pos(i)+chars[i].length,t));chars[i]+=t;check('prefix');}
      };
      for(const i of [...cuts].sort((a,b)=>b-a))remove(i);
      if(mixed&&reverse)draft('7','2+');
      for(const i of marks)remove(i);
      if(mixed){
        if(!reverse)draft('7','2+');
        draft('9','a^');
      }
      const saved=ids(w),h=e.history.length;
      const bad=step(put(pos(marks[0]),'@'));
      assert.ok(bad.rejection);assert.deepEqual(ids(bad),saved);assert.equal(e.history.length,h);
      step({type:'UNDO'});w=step({type:'REDO'});assert.deepEqual(ids(w),saved);
      for(const position of [w.text.length,0])assert.deepEqual(ids(step({type:'FOCUS',position})),saved,'focus');
      if(mode==='partial')restore(marks[0]);
      if(mode==='fences')for(const i of cuts)restore(i);
      if(!['exit','partial'].includes(mode))for(const i of [...marks].reverse())restore(i);
      if(mixed&&mode!=='draft'&&mode!=='exit'&&mode!=='partial'){
        for(const [c,t] of [['9','3'],['7','4']]){
          const i=text.indexOf(c);w=step(put(pos(i)+chars[i].length,t));chars[i]+=t;check('finish');
        }
      }
      if(['exit','partial','draft','finish'].includes(mode)){
        w=step({type:'FOCUS',position:0,exit:true});
        // Logical and membership separators are compulsory in these fixtures.
        const optional=marks.slice(1).filter(i=>!'∧∈,'.includes(text[i]) || text.includes('x_'));
        const partial=[...text].filter((_,i)=>!optional.includes(i)).join('');
        let expected=mode==='exit'?exit:mode==='partial'?partial:text;
        if(mixed)expected=expected.replace('7',mode==='finish'?'2+4':'2').replace('9',mode==='finish'?'a^3':'a');
        restored(build(expected),w);
        assert.deepEqual(ids(step({type:'FOCUS',position:0,exit:true})),ids(w));
      }else{
        if(mode!=='fences')for(const i of cuts)restore(i);
        restored(build(chars.join('')),w);
      }
      for(const [i,t] of v.map.entries())if(!cuts.includes(i)&&!marks.includes(i)&&!['7','9'].includes(t.char))
        assert.ok(w.map.some(q=>q.id===t.id),'unrelated token');
    });
  }
}
// Projection removes the six generated fences of a division together.
for(const text of ['[|a/b+c|]','[|a+b+c|]'])for(let mask=0;mask<4;mask++)
for(const reverse of [false,true])for(const exit of [false,true]){
  run(text.includes('/')?'division':'repeated',text,{mask,reverse,exit},(v,step)=>{
    let w=v;
    const marks=v.map.filter(t=>['/','+'].includes(t.char));
    const cuts=shape(v).filter(([a])=>!v.map[a].autoGroup).sort((a,b)=>a[0]-b[0]).map((p,i)=>v.map[p[(mask>>i)&1]]);
    for(const t of [...cuts,...(reverse?marks.slice().reverse():marks)]){
      const at=w.map.find(q=>q.id===t.id).start;
      w=step(erase(at));assert.ok(!w.rejection,'cut');
    }
    const clean='[|abc|]';
    assert.equal(w.text,[...clean].filter((_,i)=>![mask&1?6:0,mask&2?5:1].includes(i)).join(''));
    if(exit){
      restored(build(clean),step({type:'FOCUS',position:0,exit:true}));
      return;
    }
    for(const k of reverse?[0,1]:[1,0]){
      const at=w.map.find(t=>t.char===(k?'c':'b')).start;
      w=step(put(at,marks[k].char));assert.ok(!w.rejection,'sign');
    }
    for(const t of cuts.sort((a,b)=>a.start-b.start))w=step(put(t.start,t.char));
    restored(v,w);
    for(const t of v.map.filter(t=>/[abc]/.test(t.char)))assert.ok(w.map.some(q=>q.id===t.id));
  });
}
report(process.env.DOTCHIN_MULTI_SIGN_REPORT);
