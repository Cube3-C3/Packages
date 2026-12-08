'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const ctx={structuredClone};vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8')+'\nthis.core=dotchinCore;',ctx);
const run=t=>{const e=new ctx.core.Editor();for(const char of t)e.dispatch({type:'INSERT',text:char});return e};
const focus=(e,edge,operator)=>{const a=e.view().fractionRoute.points.find(q=>q.edge===edge&&(!operator||q.operator===operator));assert.ok(a);e.dispatch({type:'FRACTION_FOCUS',key:a.key});return a;};
const simple=run('1/2'),order=['before','numerator-start','numerator-end','denominator-start','denominator-end','after'];
assert.deepEqual(simple.view().fractionRoute.points.map(q=>q.edge),order);assert.deepEqual(simple.view().fractionRoute.points.map(q=>q.position),[0,0,1,2,3,3]);
const framed=run('(1)/(2)');assert.deepEqual(framed.view().fractionRoute.points.map(q=>q.position),[0,1,2,5,6,7]);assert.deepEqual(framed.view().fractionRoute.hidden,[3,4]);
const nested=run('1/2/3'),points=nested.view().fractionRoute.points;assert.equal(points.length,12);assert.equal(new Set(points.map(q=>q.key)).size,12);assert.equal(points[0].right,5);assert.equal(points[2].right,3);
for(const [edge,expected] of [['before','3*(1/2)'],['numerator-start','31/2'],['numerator-end','13/2'],['denominator-start','1/32'],['denominator-end','1/23'],['after','1/2*3']]){
 const e=run('1/2');focus(e,edge);const v=e.dispatch({type:'INSERT',text:'3'});assert.equal(v.text,expected,edge);assert.ok(v.complete);
}
for(const [edge,direction,next] of [['numerator-start','backward','before'],['after','backward','denominator-end'],['before','forward','numerator-start'],['denominator-end','forward','after']]){
 const e=run('1/2');focus(e,edge);const before=e.history.length,v=e.dispatch({type:'FRACTION_DELETE',direction});assert.equal(v.text,'1/2');assert.equal(v.fractionAddress.edge,next);assert.equal(e.history.length,before);
}
for(const [edge,direction] of [['denominator-start','backward'],['numerator-end','forward']]){
 const e=run('1/2');focus(e,edge);const before=e.view().map.filter(m=>m.char!=='/').map(m=>m.id);const v=e.dispatch({type:'FRACTION_DELETE',direction});assert.equal(v.text,'12');assert.ok(v.complete);assert.equal(e.dispatch({type:'UNDO'}).text,'1/2');
}
const e=run('1/2/3');const inner=e.view().fractionRoute.points.find(q=>q.right===3).operator;focus(e,'denominator-start',inner);assert.equal(e.dispatch({type:'FRACTION_DELETE',direction:'backward'}).text,'12/3');
const p=run('1/2');focus(p,'after');assert.equal(p.dispatch({type:'INSERT',text:'^'}).text,'(1/2)^');
const grouped=run('1/2/3');assert.equal(grouped.dispatch({type:'WRAP_SELECTION',kind:'group',start:2,end:5}).text,'1/(2/3)');
console.log('PASS: fraction route, six insertion addresses, ghost deletion, nested deletion and grouping');
