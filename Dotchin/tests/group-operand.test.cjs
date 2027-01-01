'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const core=fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8'),ui=fs.readFileSync(path.join(__dirname,'../interface.js'),'utf8');
const {Editor,walk,characters,plan,operand,delta,point}=Function(core+ui.slice(ui.indexOf('function objectPlan'),ui.indexOf('function installObjectDrag'))+
 ';return {...dotchinCore,plan:objectPlan,operand:objectOperand,delta:objectContactDelta,point:objectDragPoint}')();
const create=text=>{const e=new Editor({fractionShells:true}),v=e.dispatch({type:'INSERT',text,origin:'USER'});assert.ok(v.complete&&!v.rejection,text);return {e,v};};
const authored=v=>v.map.filter(m=>!m.autoGroup?.mandatory).map(m=>m.char).join('');
const qty=v=>[...walk(v.tree)].find(n=>n.kind==='quantity');
const parts=n=>n.parts.filter(k=>k.kind);
let count=0;
for(const [text,expected] of [
 ['12см',['(12)см','|12|см','(√(12))см']],
 ['(2+3)м',['((2+3))м','|(2+3)|м','(√((2+3)))м']],
 ['12м/с',['(12)м/с','|12|м/с','(√(12))м/с']]
]){
 for(const [i,kind] of ['group','module','root'].entries()){
  const {e,v}=create(text),q=qty(v),[scalar,unit]=parts(q),r=v.ranges.get(scalar.id),u=[...characters(unit)].map(t=>t.id),h=e.history.length;
  const sel=e.selectionOperands(r.start,r.end);assert.deepEqual([sel.start,sel.end,sel.quantity],[r.start,r.end,q.id]);
  assert.equal(e.selectionOperands(v.ranges.get(unit.id).start,v.ranges.get(unit.id).end),null);
  const next=e.dispatch({type:'WRAP_SELECTION',kind,start:r.start,end:r.end});
  assert.equal(authored(next),expected[i]);assert.ok(next.complete&&!next.rejection);
  const [newScalar,newUnit]=parts(qty(next));assert.ok(newScalar);assert.deepEqual([...characters(newUnit)].map(t=>t.id),u);
  assert.equal(e.history.length,h+1);assert.equal(e.dispatch({type:'UNDO'}).text,v.text);assert.equal(authored(e.dispatch({type:'REDO'})),expected[i]);count++;
 }
}
for(const [start,end] of [[0,1],[1,2],[0,3],[2,4]]){
 const {e}=create('12см');assert.equal(e.selectionOperands(start,end),null);count++;
}
for(const [text,a,b,want,edge,selected] of [
 ['a+(12345+b)',0,2,'(12345+b)+a','left'],
 ['a+(12345+b)',0,10,'(12345+b)+a','right'],
 ['12345+x+z',2,6,'x+12345+z',null],
 ['x+12345+z',0,4,'12345+x+z',null],
 ['12см+3кг',1,5,'3см+12кг',null],
 ['(a+b)+x',1,6,'x+(a+b)',null,true],
 ['a(12+b)',0,1,'a*12+ab','left']
]){
 const {e,v}=create(text),m=v.map.filter(m=>!m.autoGroup?.mandatory),from=selected?{...m[a],operandId:[...walk(v.tree)].find(n=>n.kind==='expression'&&n.meta.grouped).id}:m[a];
 const p=plan(v,from,m[b],m[b].start);
 assert.ok(p,text);assert.equal(p.contact.edge,edge);assert.ok(p.contact.start>=0&&p.contact.end<=p.text.length&&p.contact.start<p.contact.end);
 const snapshot=e.snapshot(),trial=new Editor({fractionShells:true});trial.restore(snapshot);
 const event={type:'REPLACE',start:p.start,end:p.end,text:p.text,origin:'USER'};
 const next=trial.dispatch(event);assert.ok(next.complete&&!next.rejection);assert.equal(authored(next),want);
 assert.deepEqual(e.snapshot(),snapshot,'trial does not mutate live model');
 const final=e.dispatch(event);assert.equal(authored(final),want);assert.equal(e.dispatch({type:'UNDO'}).text,v.text);assert.equal(authored(e.dispatch({type:'REDO'})),want);count++;
}
for(const [text,a,b] of [['a(12+b)',0,4],['a+(12+b)',0,5],['(a+c)/b',6,2]]){
 const {v}=create(text),m=v.map.filter(m=>!m.autoGroup?.mandatory);assert.equal(plan(v,m[a],m[b],m[b].start),undefined);count++;
}
{
 const {v}=create('a(12+b)'),m=v.map.filter(m=>!m.autoGroup?.mandatory);assert.equal(plan(v,m[0],{...m[1],fenceContact:false},m[1].start),undefined);count++;
 const {v:q}=create('12см'),mQ=q.map;const nodes=new Map([...walk(q.tree)].map(n=>[n.id,n]));const p=m=>m.ancestors.map(id=>nodes.get(id)).filter(Boolean).reverse();
 assert.equal(operand(p(mQ[1]),mQ[1]).kind,'number');assert.equal(operand(p(mQ[3]),mQ[3]).kind,'quantity');count++;
}
const box=(left,top,width,height)=>({left,top,width,height,right:left+width,bottom:top+height});
for(const [old,target,e,edge,fx,fy] of [
 [box(100,50,100,30),box(250,40,20,20),{clientX:110,clientY:65},'left',0,.5],
 [box(100,50,100,30),box(250,40,20,20),{clientX:195,clientY:65},'right',1,.5],
 [box(100,50,20,20),box(60,40,150,40),{clientX:110,clientY:60},null,.5,.5],
 [box(100,50,150,40),box(290,70,20,20),{clientX:175,clientY:70},null,.5,.5]
]){
 const d=delta(old,target,e,edge);
 assert.equal(target.left+fx*target.width+d.x,e.clientX);
 assert.equal(target.top+fy*target.height+d.y,e.clientY);
 assert.deepEqual(point(e,{left:300,top:100},{left:300+d.x,top:100+d.y}),{clientX:e.clientX+d.x,clientY:e.clientY+d.y});
 count++;
}
console.log('PASS: '+count+' scalar, group planning, protected targets, preview isolation and coordinate invariants');
