'use strict';
// Patterns use independent fixture expectations and public EDIT commands.
const assert=require('node:assert/strict');
const state=v=>structuredClone({text:v.text,caret:v.caret,complete:v.complete,rejection:v.rejection?.reason??null,
  map:v.map.map(t=>({id:t.id,char:t.char,start:t.start,end:t.end,owner:t.owner,role:t.role,pairedWith:t.pairedWith??null,draft:t.draft})),
  zones:v.states.zones.map(z=>({kind:z.kind,direction:z.direction,causes:z.causes,owner:z.owner,fence:z.fence?.owner})),
  tree:v.tree,address:v.address,spatial:v.spatial,fractionAddress:v.fractionAddress});
const pair=(v,closing)=>v.map.find(t=>t.id===closing)?.pairedWith??null;
const ids=v=>v.map.map(t=>t.id);
const node=(C,v,id)=>[...C.walk(v.tree)].find(n=>n.id===id);
const checkPair=(C,v,open,close,kind)=>{
  const o=v.map.find(t=>t.id===open),c=v.map.find(t=>t.id===close);
  assert.ok(o&&c,'boundary IDs must exist');
  assert.equal(c.pairedWith,o.id,'partner');
  assert.equal(c.owner,o.owner,'same owner');
  assert.equal(node(C,v,o.owner)?.kind,kind,'owner kind');
};
const input=(ctx,text,origin='PASTE')=>{
  let v;
  for(const part of origin==='USER'?[...text]:[text]){
    v=ctx.step({type:'INSERT',text:part,origin});
    assert.equal(v.rejection,null,'source input must be accepted');
  }
  return v;
};
const complete=(v,t)=>{assert.equal(v.text,t);assert.equal(v.complete,true);assert.equal(v.rejection,null);};
const focus=(ctx,position)=>ctx.step({type:'FOCUS',position});
const insert=(ctx,text)=>ctx.step({type:'INSERT',text,origin:'USER'});
const erase=(ctx,start,end)=>ctx.step({type:'DELETE_SELECTION',start,end});

function* generate(f){
  for(const group of f.groups)for(const operands of f.operands)for(const side of ['open','close']){
    yield {contract:'B-001',pattern:'context-round-trip',group,operands,side};
  }
  for(const group of f.groups)for(const side of ['open','close'])
    yield {contract:'B-001',pattern:'nested-history',group,side};
  // One independent expectation matrix, with equivalent source reached in two orders.
  for(const open of Object.keys(f.domainLaw))for(const close of [')',']','}'])for(const side of ['open','close']){
    yield {contract:'B-002',pattern:'replace-domain-boundary',open,close,side,
      allowed:f.domainLaw[open].includes(close),
      seed:side==='open'?f.domains.find(d=>d.close===close):f.domains.find(d=>d.open===open)};
  }
  for(const outer of f.domains)for(const group of f.groups){
    for(const origin of f.origins)yield {contract:'B-003',pattern:'construct-nested-group',outer,group,origin};
    yield {contract:'B-003',pattern:'insert-nested-boundaries',outer,group};
  }
}

const actions={
  'nested-history'(ctx,{group,side}){
    const source=group.open.repeat(2)+'a+b'+group.close.repeat(2);
    const original=state(input(ctx,source)), right=side==='open';
    focus(ctx,right?4:3);
    const draft=state(insert(ctx,group[side]));
    assert.equal(draft.rejection,null);
    const outside=right?8:0;
    for(let i=0;i<3;i++){
      const v=focus(ctx,outside);
      assert.deepEqual(v.states.zones.map(z=>z.causes),[[original.map.at(right?0:-1).id]]);
      if(i===0){
        assert.deepEqual(state(ctx.step({type:'UNDO'})).map,original.map);
        assert.deepEqual(state(ctx.step({type:'REDO'})).map,state(v).map);
      }
      if(i===1)focus(ctx,right?7:1);
      const back=state(focus(ctx,draft.caret));
      assert.deepEqual(back.map,draft.map);
      assert.deepEqual(back.zones,draft.zones);
    }
  },
  'context-round-trip'(ctx,c){
    const {open,close}=c.group,{left,right}=c.operands;
    const source=open+left+'+'+right+close;
    let v=input(ctx,source);
    complete(v,source);
    const originalOpen=v.map[0].id,originalClose=v.map.at(-1).id;
    const position=c.side==='open'?source.indexOf('+')+1:source.indexOf('+');
    focus(ctx,position);v=insert(ctx,c.side==='open'?open:close);
    assert.equal(v.rejection,null);
    const before=state(v),draft=v.map.find(t=>!([originalOpen,originalClose].includes(t.id))&&t.char===(c.side==='open'?open:close));
    assert.ok(draft,'new boundary ID');
    checkPair(ctx.C,v,originalOpen,originalClose,'expression');
    const outside=c.side==='open'?v.text.length:0;
    v=focus(ctx,outside);
    const transferred=c.side==='open'?pair(v,originalClose)===draft.id:pair(v,draft.id)===originalOpen;
    assert.ok(transferred,'outward transfer precondition');
    v=focus(ctx,before.caret);
    assert.deepEqual(ids(v),before.map.map(t=>t.id),'symbols survive the cycle');
    checkPair(ctx.C,v,originalOpen,originalClose,'expression');
    assert.deepEqual(v.states.zones.map(z=>[z.direction,z.causes]),before.zones.map(z=>[z.direction,z.causes]),'wait returns to original boundary');
  },
  'replace-domain-boundary'(ctx,c){
    const source='x∈'+c.seed.open+'a,b'+c.seed.close;
    let v=input(ctx,source);complete(v,source);
    const pos=c.side==='open'?2:source.length-1, kept=c.side==='open'?v.map.at(-1).id:v.map[2].id;
    v=erase(ctx,pos,pos+1);
    assert.equal(v.complete,false);
    focus(ctx,pos);
    const before=ctx.editor.view();
    v=insert(ctx,c[c.side]);
    const text='x∈'+c.open+'a,b'+c.close;
    if(c.allowed){
      complete(v,text);
      const o=v.map[2],cl=v.map.at(-1);
      assert.equal(c.side==='open'?cl.id:o.id,kept,'retained old boundary');
      checkPair(ctx.C,v,o.id,cl.id,'domain');
    }else{
      // Do not mistake a rejected pair for rejection of its attempted input.
      assert.ok(!v.complete,'incompatible pair must not complete');
      assert.ok(!v.map.some(t=>t.role==='close'&&t.pairedWith&&v.map.find(o=>o.id===t.pairedWith)?.char===c.open&&t.char===c.close),'no incompatible pair');
      ctx.diagnostics.incompatibleInput=v.rejection?'rejected':'admitted-as-draft';
      assert.ok(v.rejection,'incompatible replacement must be rejected');
      assert.deepEqual(ids(v),ids(before),'rejected input preserves symbols');
      assert.deepEqual(v.tree,before.tree);
    }
  },
  'construct-nested-group'(ctx,c){
    const {outer,group}=c,source='x∈'+outer.open+group.open+'a+b'+group.close+',c'+outer.close;
    const v=input(ctx,source,c.origin);
    complete(v,source);
    checkPair(ctx.C,v,v.map[2].id,v.map.at(-1).id,'domain');
    checkPair(ctx.C,v,v.map[3].id,v.map[7].id,'expression');
  },
  'insert-nested-boundaries'(ctx,c){
    const {outer,group}=c,source='x∈'+outer.open+'a+b,c'+outer.close;
    let v=input(ctx,source);complete(v,source);
    const o=v.map[2].id,cl=v.map.at(-1).id;
    focus(ctx,3);v=insert(ctx,group.open);
    assert.equal(v.rejection,null,'nested opening must be admitted');
    const innerOpen=v.map[3].id;
    focus(ctx,v.text.indexOf(','));v=insert(ctx,group.close);
    complete(v,'x∈'+outer.open+group.open+'a+b'+group.close+',c'+outer.close);
    checkPair(ctx.C,v,o,cl,'domain');checkPair(ctx.C,v,innerOpen,v.map[7].id,'expression');
  }
};
module.exports={generate,actions,state};
