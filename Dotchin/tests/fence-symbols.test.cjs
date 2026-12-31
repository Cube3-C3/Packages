'use strict';
const {C,assert,shape,ids,run,erase,put,restored,report}=require('./boundaries/routes.cjs')();
// Authored pairs to interrupt, in source order. The third column specifies
// the result of leaving the field without retyping the missing symbol.
const cases=[
  ['[|a+b|]','+','[|ab|]','-'],['[|a*b|]','*','[|ab|]','+'],
  ['[|a^2|]','^','[|a2|]','+'],['[|a/b|]','/','[|ab|]'],
  ['[|x_[i]|]','_','[|x[i]|]'],['[|0.1(6)|]','.','[|01(6)|]'],
  ['[log(2;8)]',';','[log(28)]'],['[|x_[i,j]|]',',','[|x_[ij]|]'],
  ['(x=|a|∧y=b)','∧',null,'∨'],['(x=|a|∧y=b)','=',null,'≠'],
  ['(x∈[a,b)∧y=b)',',',null],['(x∈[a,b)∧y=b)','∈',null],
  ['[|a|+b]','+','[|a|b]','-'],['[a+|b|]','+','[a|b|]','-'],
  ['[|a|+|b|]','+','[|a||b|]','-']
];
const build=text=>new C.Editor({fractionShells:true}).dispatch({type:'INSERT',text,origin:'PASTE'});
for(const [text,sign,settled,other] of cases)for(let mask=0;mask<4;mask++){
  for(const mode of ['restore','exit','focus','pairsFirst',...(other?['replace','change']:[])]){
    run(mode,text,{mask,sign},(v,step)=>{
      const cut=shape(v).filter(([a])=>!v.map[a].autoGroup)
        .sort((a,b)=>a[0]-b[0]).slice(0,2).map((pair,i)=>pair[(mask>>i)&1]).sort((a,b)=>b-a);
      let w=v;
      for(const pos of cut){w=step(erase(pos));assert.ok(!w.rejection,'cut');}
      const i=w.text.indexOf(sign);
      assert.ok(i>=0);
      if(mode==='replace')w=step(put(i,other,i+1));
      else {
        const old=w;
        w=step(erase(i));
        assert.ok(!w.rejection,'erase');
        assert.equal(w.text,old.text.replace(sign,'').replaceAll(/[()]/g,ch=>sign==='/'?'':ch),'deletion');
        const mid=w;
        if(mode==='focus'){
          const rejected=step(put(sign==='/'?w.text.indexOf('b'):i,'@'));
          assert.ok(rejected.rejection,'invalid input');
          assert.deepEqual(ids(rejected),ids(mid));
        }
        assert.deepEqual(ids(step({type:'UNDO'})),ids(old));
        assert.deepEqual(ids(step({type:'REDO'})),ids(mid));
        const pos=sign==='/'?w.text.indexOf('b'):i;
        if(mode==='focus'){
          for(const position of [w.text.length,0,pos]){
            w=step({type:'FOCUS',position});
            assert.deepEqual(ids(w),ids(mid),'local focus');
          }
        }
        if(mode==='exit'){
          w=step({type:'FOCUS',position:0,exit:true});
          restored(build(settled||text),w);
          assert.deepEqual(ids(step({type:'FOCUS',position:0,exit:true})),ids(w));
          return;
        }
        if(mode==='pairsFirst'){
          for(const j of cut.reverse()){
            const at=j-(j>v.text.indexOf(sign)?(sign==='/'?7:1):0);
            w=step(put(at,v.text[j]));
            assert.ok(!w.rejection,'early fence');
          }
          cut.reverse();
          const at=sign==='/'?w.text.indexOf('b'):v.text.indexOf(sign);
          w=step(put(at,sign));
        }else w=step(put(pos,mode==='change'?other:sign));
      }
      assert.ok(!w.rejection,'reinsert');
      if(mode!=='pairsFirst')for(const pos of cut.reverse()){w=step(put(pos,v.text[pos]));assert.ok(!w.rejection,'pair');}
      restored(build(other && ['replace','change'].includes(mode)?text.replace(sign,other):text),w);
      for(const [j,t] of v.map.entries())if(!cut.includes(j)&&!t.autoGroup&&j!==v.text.indexOf(sign))
        assert.equal(w.map[j].id,t.id,'stable neighbour');
    });
  }
}
for(const [text,sign] of [['[|ab|]','+'],['[|ab|]','*'],['[|ab|]','^'],['[|ab|]','-'],['[|ab|]','/'],['[|12|]','.'],['[log(28)]',';'],['[|x_[ij]|]',',']]){
  for(let mask=0;mask<4;mask++){
    run('insert',text,{mask,sign},(v,step)=>{
      const cut=shape(v).sort((a,b)=>a[0]-b[0]).slice(0,2).map((p,i)=>p[(mask>>i)&1]).sort((a,b)=>b-a);
      let w=v;
      for(const i of cut)w=step(erase(i));
      const at=text.indexOf(({'.':'2',';':'8',',':'j'})[sign]||'b');
      const pos=w.map.find(m=>m.id===v.map[at].id).start;
      w=step(put(pos,sign));
      assert.ok(!w.rejection,'insert');
      const target=build(text.slice(0,at)+sign+text.slice(at));
      const outer=shape(target).filter(([a])=>!target.map[a].autoGroup).sort((a,b)=>a[0]-b[0]).slice(0,2);
      for(const i of outer.map((p,j)=>p[(mask>>j)&1]).sort((a,b)=>a-b))w=step(put(i,target.map[i].char));
      restored(target,w);
      for(const [i,t] of v.map.entries())if(!cut.includes(i))assert.ok(w.map.some(q=>q.id===t.id),'survivor');
    });
  }
}
report(process.env.DOTCHIN_SYMBOL_REPORT);
