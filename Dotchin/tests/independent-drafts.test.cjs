'use strict';
const {C,assert,shape,ids,run,erase,put,restored,report}=require('./boundaries/routes.cjs')();
const frames=['[|7+9|]','[log(7;9)]','(x=|7|∧y=9)','[|7|+9+b]'];
// Each tuple specifies the suspended prefix, continuation and result on exit.
const paths=[
  [['2+','3','2'],['a^','4','a']],
  [['','6','7'],['3/','4','3']],
  [['sin(','a)','sin'],['0.','6','0']]
];
for(const text of frames)for(let mask=0;mask<4;mask++)for(const reverse of [false,true])
for(const path of paths)for(const mode of ['exit','left','right','both']){
  run(mode,text,{mask,reverse,path},(v,step,e)=>{
    const cuts=shape(v).sort((a,b)=>a[0]-b[0]).map((p,i)=>p[(mask>>i)&1]).sort((a,b)=>b-a);
    let w=v,template=text;
    for(const i of cuts){
      w=step(erase(i));assert.ok(!w.rejection,'cut');
      template=template.slice(0,i)+template.slice(i+1);
    }
    const parts=['7','9'],order=reverse?[1,0]:[0,1];
    const render=(s=template)=>s.replace('7',parts[0]).replace('9',parts[1]);
    const focus=p=>{
      const before=ids(w),h=e.history.length;
      w=step({type:'FOCUS',position:p});
      assert.deepEqual(ids(w),before,'focus');
      assert.equal(w.caret,p);assert.equal(e.history.length,h);
    };
    const type=(i,chars)=>{
      for(const text of chars){
        w=step({type:'INSERT',text,origin:'USER'});
        assert.ok(!w.rejection,'type '+text);
        parts[i]+=text;
        if(parts[i]==='3/4')parts[i]='((3)/(4))';
        assert.equal(w.text,render(),'local edit');
      }
    };
    for(const i of order){
      const at=w.text.indexOf(parts[i]);if(i!==order[0])focus(at);
      w=step(erase(at));parts[i]='';
      assert.ok(!w.rejection,'erase');assert.equal(w.text,render(),'erase text');
      type(i,path[i][0]);
    }
    if(text.includes('b')){
      const at=w.text.indexOf('b');
      w=step(put(at,'12',at+1));template=template.replace('b','12');
      assert.equal(w.text,render(),'neighbour');
    }
    const saved=ids(w);
    step({type:'UNDO'});w=step({type:'REDO'});assert.deepEqual(ids(w),saved);
    for(const i of [...order].reverse()){
      const at=render(template.slice(0,template.indexOf(i?'9':'7'))).length+parts[i].length;
      focus(at);
      if(mode==='both'||mode===(i?'right':'left'))type(i,path[i][1]);
    }
    if(mode==='both'){
      const target=render(text.replace('b','12')).replace('((3)/(4))','3/4');
      const ref=new C.Editor({fractionShells:true}).dispatch({type:'INSERT',text:target,origin:'PASTE'});
      const pairs=shape(ref).filter(([a])=>!ref.map[a].autoGroup).sort((a,b)=>a[0]-b[0]).slice(0,2);
      for(const i of pairs.map((p,j)=>p[(mask>>j)&1]).sort((a,b)=>a-b))w=step(put(i,ref.map[i].char));
      restored(ref,w);
    }else{
      for(const i of [0,1])if(mode!==(i?'right':'left'))parts[i]=path[i][2];
      w=step({type:'FOCUS',position:w.caret,exit:true});
      assert.ok(w.complete&&!w.rejection,'exit');
      assert.equal(w.text,render(text.replace('b','12')),'settled');
      for(const t of v.map.filter(t=>t.pairedWith))assert.equal(w.map.find(m=>m.id===t.id)?.pairedWith,t.pairedWith);
      assert.deepEqual(ids(step({type:'FOCUS',position:w.caret,exit:true})),ids(w));
    }
  });
}
for(const mask of [0,1,2,3])for(const order of ['795','597','957']){
  run('three','[|7+9+5|]',{mask,order},(v,step,e)=>{
    let w=v;
    for(const i of [mask&1?8:0,mask&2?7:1].sort((a,b)=>b-a))w=step(erase(i));
    for(const c of order){
      const at=w.text.indexOf(c);
      w=step(erase(at));assert.ok(!w.rejection);
      for(const text of ({7:'2+',9:'3/',5:'a^'})[c]){
        w=step({type:'INSERT',text,origin:'USER'});
        assert.ok(!w.rejection,'prefix');
      }
    }
    const before=ids(w),h=e.history.length;
    const rejected=step(put(w.caret,'@'));
    assert.ok(rejected.rejection);assert.deepEqual(ids(rejected),before);
    assert.equal(e.history.length,h);
    step({type:'CLEAR_REJECTION'});
    w=step({type:'FOCUS',position:0,exit:true});
    assert.ok(w.complete&&!w.rejection,'exit');
    assert.equal(w.text,'[|2+3+a|]');
    for(const t of v.map.filter(t=>t.pairedWith))assert.equal(w.map.find(m=>m.id===t.id)?.pairedWith,t.pairedWith);
  });
}
report(process.env.DOTCHIN_INDEPENDENT_REPORT);
