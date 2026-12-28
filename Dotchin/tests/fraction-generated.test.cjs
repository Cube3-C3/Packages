'use strict';
const fs=require('node:fs'), assert=require('node:assert/strict'), F=require('./fractions/cases.json');
const source=fs.readFileSync(require('node:path').join(__dirname,'../editor-core.js'),'utf8');
const {Editor,registry}=new Function(source+';return dotchinCore')();
const results=[], summary={};
function run(group,spec,check){
 // Retain legacy six-floor ownership / delete checks in a wider profile.
 // The production rejection is exercised separately in row-limits.test.cjs.
 const floors=spec.input.split(/[/÷]/u).length;
 const options=floors===6?{registry:{...registry,limits:{...registry.limits,floors}}}:{};
 const editor=new Editor({fractionShells:true,...options}),trace=[];
 const snap=v=>({text:v.text,caret:v.caret,edge:v.fractionAddress?.edge,continuation:editor.fractionCursor?.continuation,role:v.spatial?.role,complete:v.complete,history:editor.history.length,rejection:v.rejection?.reason,ids:v.map.map(m=>m.id)});
 function step(type,args={}){
   const event={type,...args},record={event};trace.push(record);
   const v=editor.dispatch(event);record.result=snap(v);
   assert.equal(editor.invariant(editor.builder),null);
   assert.equal(new Set(record.result.ids).size,v.map.length);
   if(type==='INSERT'&&args.text==='@')assert.ok(v.rejection);
   else assert.ok(!v.rejection,v.rejection?.reason);
   return v;
 }
 const insert=text=>step('INSERT',{text,origin:'USER'});
 function build(text,route){
   if(['IME','PASTE'].includes(route))return step('INSERT',{origin:route,text});
   for(const c of text)step(route,{text:c,origin:'USER',...(route==='REPLACE'?{start:editor.caret,end:editor.selectionEnd}:{})});
   return editor.view();
 }
 function focus(edge,id){
   const a=editor.view().fractionRoute.points.find(p=>p.edge===edge&&(!id||p.operator===id));
   assert.ok(a,'missing '+edge);const v=step('FRACTION_FOCUS',{key:a.key});assert.equal(v.fractionAddress?.key,a.key);return v;
 }
 function erase(direction){
   const v=editor.view(),p=v.caret,b=direction==='backward';
   return step(v.fractionAddress?'FRACTION_DELETE':'DELETE',{direction,start:b?v.map.findLast(t=>t.end<=p)?.start??p:p,end:b?p:v.map.find(t=>t.start>=p)?.end??p});
 }
 const shape=v=>[v.text,v.caret,v.map.map(t=>[t.id,t.owner,t.role,t.pairedWith]),v.fractionAddress?.key,v.spatial?.role,v.complete];
 function history(before,after){
   const a=shape(before),b=shape(after);
   assert.deepEqual(shape(step('UNDO')),a,'undo');
   assert.deepEqual(shape(step('REDO')),b,'redo');
 }
 const result={id:results.length+1,group,spec,trace,status:'pass'};
 try{check({step,build,focus,insert,erase,editor,history});}
 catch(e){result.status='fail';result.error=e.message;result.expected=e.expected;result.actual=e.actual;}
 results.push(result);const row=summary[group]??={pass:0,fail:0};row[result.status]++;
}
const frac=(a,op,b)=>'(('+a+')'+op+'('+b+'))';
for(const op of F.operators)for(const [a,b] of F.pairs)for(const route of F.routes){
 const input=a+op+b,base=frac(a,op,b),spec={input,route};
 const start=ctx=>{const v=ctx.build(input,route);assert.equal(v.text,base,'construction');assert.ok(v.complete);return v};
 run('route',spec,ctx=>{
   const v=start(ctx),pts=v.fractionRoute.points;
   assert.deepEqual(pts.map(p=>p.edge),F.edges);
   assert.deepEqual(pts.map(p=>p.position),[0,2,2+a.length,5+a.length,5+a.length+b.length,base.length]);
   assert.equal(v.map.filter(t=>t.autoGroup?.mandatory&&t.autoGroup.operator===pts[0].operator).length,6);
 });
 for(const edge of F.edges)run('reject',{...spec,edge},ctx=>{
   const v=ctx.focus(edge,start(ctx).fractionRoute.points[0].operator),n=ctx.editor.history.length;
   const w=ctx.insert('@');assert.deepEqual(w.map,v.map);assert.equal(w.fractionAddress?.key,v.fractionAddress.key);assert.equal(ctx.editor.history.length,n);
 });
 for(const [edge,direction,next] of F.moves)run('navigation',{...spec,edge,direction},ctx=>{
   start(ctx);const v=ctx.focus(edge),n=ctx.editor.history.length,w=ctx.erase(direction);
   assert.equal(w.fractionAddress?.edge,next);assert.deepEqual(w.map,v.map);assert.equal(ctx.editor.history.length,n);
 });
 for(const edge of ['auto','after','numerator-end','denominator-end']){
   for(const method of ['up','^'])run('power-'+edge,{...spec,edge,method},ctx=>{
     start(ctx);if(edge!=='auto')ctx.focus(edge);
     if(method==='up')ctx.step('SPATIAL',{direction:'up'});else ctx.insert('^');
     const draft=ctx.editor.view(),v=ctx.insert('7');
     const expected=edge==='numerator-end'?frac(a+'^7',op,b):edge==='denominator-end'?frac(a,op,b+'^7'):base+'^7';
     assert.equal(v.text,expected,'power scope');assert.ok(v.complete);
     const power=v.map.find(t=>t.char==='^'),digit=v.map.at(v.map.findIndex(t=>t.id===power.id)+1);
     assert.ok(digit.ancestors.includes(power.owner));
     ctx.history(draft,v);
     const empty=ctx.erase('backward');assert.equal(empty.text,expected.replace('^7','^'),'empty exponent');
     ctx.history(v,empty);
   });
 }
 run('first-backspace',spec,ctx=>{
   const v=start(ctx),n=ctx.editor.history.length,w=ctx.erase('backward');
   assert.equal(w.text,v.text,'first backspace');assert.equal(w.fractionAddress?.edge,'denominator-end');assert.equal(ctx.editor.history.length,n);
 });
 for(const suffix of ['+7','=7'])run('outside-operator',{...spec,suffix},ctx=>{
   start(ctx);for(const c of suffix)ctx.insert(c);assert.equal(ctx.editor.view().text,base+suffix);
 });
 if(route==='INSERT'||route==='REPLACE')for(const undo of [false,true])run('continuation',{...spec,undo},ctx=>{
   start(ctx);const c=/^\d/.test(b)?'5':'z';
   if(undo){ctx.insert('+');ctx.step('UNDO');}
   assert.equal(ctx.insert(c).text,frac(a,op,b+c));
 });
}
for(const op of F.operators)for(const src of F.nested)for(const route of F.routes)for(const direction of ['backward','forward']){
 const input=src.replaceAll('/',op);
 run('erase-chain',{input,route,direction},ctx=>{
   const v=ctx.build(input,route);assert.ok(v.complete);const edge=direction==='backward'?'after':'before';
   const outer=v.fractionRoute.points.filter(p=>p.edge===edge).sort((a,b)=>(b.right-b.left)-(a.right-a.left))[0];
   ctx.focus(edge,outer.operator);
   for(let i=0;i<60&&ctx.editor.view().text;i++){
     const w=ctx.erase(direction);
     assert.ok(w.caret<=w.text.length);
   }
   assert.equal(ctx.editor.view().text,'','erase to empty');
 });
}
for(const op of F.operators)for(const route of F.routes)for(const length of [2,3,4,5,6])for(const digits of ['1','12']){
 const input=Array(length).fill(digits).join(op);
 run('delete-progress',{input,length,route},ctx=>{
   const v=ctx.build(input,route);assert.ok(v.complete);
   const p=v.fractionRoute.points.filter(t=>t.edge==='before').sort((a,b)=>b.right-a.right)[0];
   ctx.focus('before',p.operator);
   const state=w=>[w.text,w.caret,w.fractionAddress?.key,w.spatial?.role,w.spatial?.division,w.map.map(t=>t.id)];
   for(let i=0;i<80&&ctx.editor.view().text;i++){
     const before=state(ctx.editor.view());
     assert.notDeepEqual(state(ctx.erase('forward')),before,'no progress');
   }
   assert.equal(ctx.editor.view().text,'');
 });
}
for(const op of F.operators)for(const [a,b] of F.pairs)for(const route of F.routes){
 const input=a+op+b;
 run('initial-address',{input,route},ctx=>{
   const v=ctx.build(input,route);assert.ok(v.complete);assert.equal(v.fractionAddress?.edge,'after');
 });
}
// A left-associative chain encloses each child shell in the next numerator.
// Derive ownership from the input operator order, independently of the route.
for(const op of F.operators)for(const route of F.routes)for(const length of [3,4,5,6]){
  const input=Array(length).fill('1').join(op);
  run('shell-ownership',{input,route},ctx=>{
    const v=ctx.build(input,route);
    assert.ok(v.complete);
    const operators=v.map.filter(t=>t.char===op);
    assert.equal(operators.length,length-1);
    const span=(operator,kind)=>v.map.filter(t=>t.autoGroup?.operator===operator.id&&t.autoGroup.kind===kind);
    for(let i=1;i<operators.length;i++){
      const [l,r]=span(operators[i],'numerator');
      const [a,b]=span(operators[i-1],'fraction-shell');
      assert.equal(l.end,a.start);
      assert.equal(b.end,r.start);
      assert.equal(b.pairedWith,a.id);
      assert.equal(r.pairedWith,l.id);
      for(const [edge,position] of [['before',l.end],['after',r.start]]){
        const address=v.fractionRoute.points.find(p=>p.operator===operators[i-1].id&&p.edge===edge);
        assert.equal(address.position,position);
      }
    }
  });
}
for(const r of results)if(r.status==='fail')console.error(r.id,r.group,r.spec,r.error);
console.table(summary);
const failed=results.filter(r=>r.status==='fail').length;
console.log({total:results.length,failed});
if(process.env.DOTCHIN_FRACTION_REPORT)fs.writeFileSync(process.env.DOTCHIN_FRACTION_REPORT,JSON.stringify({node:process.version,sha256:require('crypto').createHash('sha256').update(source).digest('hex'),summary,results}));
if(failed)process.exitCode=1;
