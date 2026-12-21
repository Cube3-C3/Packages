'use strict';

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const test = require('node:test');
const source = readFileSync(join(__dirname,'../editor-core.js'),'utf8');
const {Editor,registry,walk,characters,isSymbolOffset} = new Function(source + '\nreturn dotchinCore;')();

const create = options => new Editor({fractionShells:true,...options});
const insert = (editor,text,origin='USER') => editor.dispatch({type:'INSERT',text,origin});
const point = (editor,edge) => {
  const address=editor.fractionRoute().points.find(candidate=>candidate.edge===edge);
  assert.ok(address,edge);
  return editor.dispatch({type:'FRACTION_FOCUS',key:address.key});
};

function signature(view) {
  const {text,tree,complete,confirmed,caret,selectionEnd,selectionBackward,map,states,spatial,fractionAddress}=view;
  return {text,tree,complete,confirmed,caret,selectionEnd,selectionBackward,map,states,spatial,fractionAddress};
}

function verifyProjection(editor,view=editor.view()) {
  const {text,tree,map}=view;
  const ids=new Set(map.map(token=>token.id));
  assert.equal(ids.size,map.length);
  assert.deepEqual(map.map(token=>token.id),editor.tokens.map(token=>token.id));
  assert.deepEqual(map.filter(token=>!token.draft).map(token=>token.id),Array.from(characters(tree),token=>token.id));
  assert.ok(isSymbolOffset(text,view.caret));
  assert.ok(isSymbolOffset(text,view.selectionEnd));
  assert.ok(view.caret<=view.selectionEnd);
  let offset=0;
  for(const token of map){
    assert.equal(token.start,offset);
    assert.equal(text.slice(token.start,token.end),token.char);
    offset=token.end;
  }
  assert.equal(offset,text.length);
  assert.equal(editor.invariant(editor.builder),null);
}

test('complete examples cover every kind in the current registry',()=>{
  const examples=[
    ['0','number','integer'],['12,34','fractional'],['0.1(6)','periodic'],
    ['−x!','unod'],['|x+1|','unod','expression'],['x+y*2','binod'],
    ['x_[i,j]','variable','variable_base','index_list'],['x_{12}','index_list'],
    ['sin^2(x)','function','function_name','argument_list','binod'],
    ['log(2;8)','function','argument_list'],['pow(2;3)','function'],
    ['root(8;3)','function'],['sqrt(4)','function'],['√x','unod'],
    ['2мкм','quantity','unit_name'],['2(м/с^2)','compound_unit','quantity'],
    ['2м/с','compound_unit'],['x∈ℝ','relation','domain'],
    ['x∈[0,1)','domain'],['x∈{1,2}','domain'],['a=b∧c=d','collection','relation'],
    ['x<=2','relation'],['x\\=2','relation'],['𝑥𝑦','variable']
  ];
  const coverage=new Set();
  for(const [text,...expected] of examples){
    const editor=create(),view=insert(editor,text,'PASTE');
    assert.ok(view.complete&&!view.rejection,text+' '+(view.rejection?.reason??''));
    const kinds=new Set(Array.from(walk(view.tree),node=>node.kind));
    for(const kind of expected)assert.ok(kinds.has(kind),text+' '+kind);
    for(const kind of kinds)coverage.add(kind);
    verifyProjection(editor,view);
    for(const node of walk(view.tree)){
      const members=new Set(Array.from(characters(node),symbol=>symbol.id));
      const projected=view.map.filter(symbol=>members.has(symbol.id));
      const {ids,start,end}=view.ranges.get(node.id);
      assert.deepEqual(ids,projected.map(symbol=>symbol.id),text+' '+node.kind);
      assert.equal(start,projected[0]?.start??0);
      assert.equal(end,projected.at(-1)?.end??0);
    }
    const before=structuredClone(signature(view));
    assert.equal(editor.dispatch({type:'UNDO'}).text,'');
    assert.deepEqual(signature(editor.dispatch({type:'REDO'})),before,text);
  }
  assert.deepEqual([...coverage].sort(),Object.keys(registry.blocks).sort());
});

test('both fraction contacts and vertical lanes put comparison beyond the correct shell',()=>{
  for(const op of ['/','÷']){
    for(const comparison of registry.comparison){
      for(const source of ['numerator-end','denominator-end','vertical']){
        const editor=create();
        let before;
        if(source==='vertical'){
          insert(editor,'1'+op);
          editor.dispatch({type:'SPATIAL',direction:'down'});
          before=insert(editor,'2');
          assert.equal(before.caretExit.position,before.text.length);
        }else{
          insert(editor,'1'+op+'2','PASTE');
          before=point(editor,source);
        }
        const result=insert(editor,comparison);
        assert.equal(result.text,`((1)${op}(2))${comparison}`);
        assert.equal(result.tree.kind,'relation');
        assert.equal(result.map.at(-1).role,'comparison');
        assert.deepEqual(result.map.slice(0,-1).map(token=>token.id),before.map.map(token=>token.id));
        assert.deepEqual(signature(editor.dispatch({type:'UNDO'})),signature(before));
        assert.deepEqual(signature(editor.dispatch({type:'REDO'})),signature(result));
        assert.ok(insert(editor,'3').complete);
      }
    }
  }
});

test('rejected input preserves all six fraction contacts, identities and history',()=>{
  for(const edge of ['before','numerator-start','numerator-end','denominator-start','denominator-end','after']){
    const editor=create();
    insert(editor,'1/2','PASTE');
    const before=structuredClone(signature(point(editor,edge))),length=editor.history.length;
    const rejected=insert(editor,'@','PASTE');
    assert.ok(rejected.rejection,edge);
    assert.deepEqual(signature(rejected),before);
    assert.equal(editor.history.length,length);
    assert.equal(editor.dispatch({type:'CLEAR_REJECTION'}).rejection,null);
  }
});

test('Undo and Redo preserve waiting names, paired drafts, and backward selection',()=>{
  for(const text of ['sin','root','1/','x)','x_[i,]','log(2;','x∈[0,','0.1(2']){
    const editor=create(),view=insert(editor,text,'PASTE');
    assert.ok(!view.rejection&&!view.complete,text);
    const before=structuredClone(signature(view));
    assert.equal(editor.dispatch({type:'UNDO'}).text,'');
    assert.deepEqual(signature(editor.dispatch({type:'REDO'})),before,text);
  }
  const editor=create();
  insert(editor,'1234');
  const before=editor.dispatch({type:'SELECT',start:1,end:3,backward:true});
  assert.ok(before.selectionBackward);
  assert.equal(insert(editor,'9').text,'194');
  assert.deepEqual(signature(editor.dispatch({type:'UNDO'})),signature(before));
  assert.equal(editor.dispatch({type:'REDO'}).text,'194');
});

test('UTF-16 offsets cannot split an authored symbol even in programmatic edits',()=>{
  const editor=create(),before=insert(editor,'𝑥𝑦','PASTE');
  assert.equal(before.caret,4);
  for(const [start,end] of [[1,1],[0,1],[1,3],[-1,0],[1.5,4],[4,2],[4,5]]){
    const rejected=editor.dispatch({type:'REPLACE',start,end,text:'z'});
    assert.ok(rejected.rejection);
    assert.deepEqual(signature(rejected),signature(before));
  }
  assert.equal(editor.dispatch({type:'FOCUS',position:1}).caret,4);
  assert.equal(editor.dispatch({type:'DELETE'}).text,'𝑥');
  assert.equal(editor.dispatch({type:'UNDO'}).text,'𝑥𝑦');
  editor.dispatch({type:'FOCUS',position:0});
  assert.equal(editor.dispatch({type:'DELETE',direction:'forward'}).text,'𝑦');
});

test('invalid paste and symbol, digit and index limits leave the previous expression intact',()=>{
  const editor=create(),initial=insert(editor,'12');
  for(const text of ['+@3','_ab','x∈[0;1)','𝑥😃']){
    const rejected=insert(editor,text,'PASTE');
    assert.ok(rejected.rejection,text);
    assert.deepEqual(signature(rejected),signature(initial));
    assert.equal(editor.history.length,1);
  }
  const short=create({registry:{...registry,limits:{...registry.limits,symbols:8,digits:3,index:2}}});
  assert.equal(insert(short,'123').text,'123');
  assert.ok(insert(short,'4').rejection);
  assert.equal(short.view().text,'123');
  assert.ok(short.dispatch({type:'REPLACE',start:0,end:3,text:'1+2+3+4+5'}).rejection);
  assert.equal(short.view().text,'123');
  assert.equal(short.dispatch({type:'REPLACE',start:0,end:3,text:'x_[ij]'}).text,'x_[ij]');
  short.dispatch({type:'FOCUS',position:5});
  assert.ok(insert(short,'k').rejection);
  assert.equal(short.view().text,'x_[ij]');
});

test('draft focus exit settles candidates through EDIT and keeps unaffected source IDs',()=>{
  const editor=create();
  const before=insert(editor,'3');
  const open=insert(editor,'+');
  assert.equal(open.complete,false);
  assert.equal(open.confirmed.tokens[0].id,before.map[0].id);
  const closed=editor.dispatch({type:'FOCUS',position:open.caret,exit:true});
  assert.equal(closed.text,'3');
  assert.equal(closed.map[0].id,before.map[0].id);
  assert.ok(closed.complete);
  verifyProjection(editor,closed);
});

test('degree-prefixed temperature units share ordinary unit slots, identity and rollback',()=>{
  for(const [alias,id] of [['°C','celsius_interval'],['°С','celsius_interval'],['°F','fahrenheit_interval'],['°Ф','fahrenheit_interval']]){
    const text='-20,5'+alias,typed=create(),before=insert(typed,text.slice(0,-1));
    assert.ok(!before.complete&&!before.rejection);
    const view=insert(typed,text.at(-1)),pasted=insert(create(),text,'PASTE');
    for(const result of [view,pasted]){
      assert.ok(result.complete&&!result.rejection);
      assert.equal(result.text,text);
      const unit=[...walk(result.tree)].find(node=>node.kind==='unit_name');
      assert.equal(registry.units[Array.from(characters(unit),t=>t.char).join('')],id);
      assert.equal(unit.meta.registration,'registered');
    }
    assert.deepEqual(view.map.slice(0,-1).map(t=>t.id),before.map.map(t=>t.id));
    assert.deepEqual(signature(typed.dispatch({type:'UNDO'})),signature(before));
    assert.deepEqual(signature(typed.dispatch({type:'REDO'})),signature(view));
  }
  const editor=create(),initial=insert(editor,'20');
  const pending=insert(editor,'°');
  assert.equal(pending.complete,false);
  assert.deepEqual(signature(insert(editor,'Q')),signature(pending));
  assert.ok(editor.view().rejection);
  const resolved=editor.dispatch({type:'FOCUS',exit:true});
  assert.equal(resolved.text,initial.text);
  assert.deepEqual(resolved.map.map(t=>t.id),initial.map.map(t=>t.id));
});

test('clipboard removes generated fraction fences and preserves their binding',()=>{
  const textCases=['1/2','1/2/3','1/(2/3)','(1+2)/(3+4)','(3+1/2)','((1)/(2))',
    'root(x;1/2)','2(м/с^2)','2м/с','(1/2)^3','1/(-2)','x^(1/2)','(a/b)*(c/d)','a/(b*c)'];
  for(const text of textCases){
    const editor=create(),view=insert(editor,text,'PASTE');
    assert.ok(view.complete&&!view.rejection,text);
    const copied=editor.clipboardText(0,view.text.length);
    assert.equal(copied,text);
    const other=insert(create(),copied,'PASTE');
    assert.equal(other.text,view.text,text);
    assert.equal(editor.history.length,1,text);
    assert.deepEqual(editor.view().map,view.map,text);
  }
  const editor=create(),view=insert(editor,'1/2','PASTE');
  assert.equal(editor.clipboardText(1,8),'1/2');
  assert.equal(editor.clipboardText(4,8),'/2');
  point(editor,'after');
  const power=insert(editor,'^');
  assert.equal(power.rejection,null);
  const complete=insert(editor,'3');
  assert.equal(editor.clipboardText(0,complete.text.length),'(1/2)^3');
  const lane=create();insert(lane,'1/');
  lane.dispatch({type:'SPATIAL',direction:'down'});
  const scoped=insert(lane,'2+3');
  assert.ok(scoped.complete);
  assert.equal(lane.clipboardText(0,scoped.text.length),'1/(2+3)');
});

test('prefix reuse agrees with uncached replay during long numeric edits and history navigation',()=>{
  const cached=create(),reference=create({cache:false});
  const viewShape=view=>({
    text:view.text, complete:view.complete, caret:view.caret, selectionEnd:view.selectionEnd,
    blocks:Array.from(walk(view.tree),node=>[node.kind,node.meta.operator]),
    symbols:view.map.map(token=>[token.char,token.role,token.draft]),
    rejection:view.rejection?.reason
  });
  const run=event=>assert.deepEqual(viewShape(cached.dispatch(event)),viewShape(reference.dispatch(event)),JSON.stringify(event));
  for(const char of '12+34+56*78-90+11*22+33-44*55+6')run({type:'INSERT',text:char});
  assert.ok(cached.metrics.reused>0);
  assert.equal(reference.metrics.reused,0);
  for(const event of [
    {type:'REPLACE',start:3,end:5,text:'8',origin:'PASTE'},
    {type:'UNDO'},{type:'REDO'},
    {type:'FOCUS',position:0},{type:'DELETE',direction:'forward'},
    {type:'AUTO',text:'7'},{type:'FOCUS',exit:true}
  ])run(event);
});

test('seeded mixed EDIT traces stay within source, address and ownership invariants',()=>{
  const texts=['x','2','^','/','+','-','(','[',')',']','=','*','0.1(6)','√','sin','x_[i]','𝑥','@','x∈ℝ'];
  const origins=['USER','PASTE','IME'];
  for(let seed=1;seed<=24;seed++){
    let state=seed;
    const pick=list=>{
      state=(Math.imul(state,1664525)+1013904223)>>>0;
      return list[state%list.length];
    };
    const editor=create({cache:seed%2===0});
    for(let i=0;i<80;i++){
      const before=editor.view(),offsets=[0,...before.map.map(token=>token.end)];
      const a=pick(offsets),b=pick(offsets),start=Math.min(a,b),end=Math.max(a,b);
      const event=pick([
        {type:'INSERT',text:pick(texts),origin:pick(origins)},
        {type:'REPLACE',start,end,text:pick(texts),origin:'PASTE'},
        {type:'DELETE',direction:pick(['forward','backward'])},
        {type:'DELETE_SELECTION',start,end},
        {type:'FOCUS',position:a,exit:i%3===0},
        {type:'SELECT',start,end,backward:a>b},
        {type:'SPATIAL',direction:pick(['up','down'])},
        {type:'FRACTION_FOCUS',key:pick(before.fractionRoute.points)?.key},
        {type:'ROOT_HORIZONTAL',direction:pick(['left','right'])},
        {type:'WRAP_SELECTION',kind:pick(['module','group']),start,end},
        {type:'UNWRAP_SELECTION',start,end},
        {type:'UNDO'},{type:'REDO'},{type:'CLEAR_REJECTION'}
      ]);
      try {
        verifyProjection(editor,editor.dispatch(event));
      } catch(error) {
        throw new Error(`seed ${seed}, step ${i}, text ${before.text}, event ${JSON.stringify(event)}`,{cause:error});
      }
    }
  }
});
