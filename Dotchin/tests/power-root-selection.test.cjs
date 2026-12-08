'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const ctx={structuredClone};vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8')+'\nthis.core=dotchinCore;',ctx);
const cases=[["a^2+b",2,5,2,5,"a^(2+b)","a^|2+b|"],["a+b^2",0,3,0,3,"(a+b)^2","|a+b|^2"],["2x^3+1",0,2,0,2,"(2x)^3+1","|2x|^3+1"],["2x^3+1",3,6,3,6,"2x^(3+1)","2x^|3+1|"],["a^b^c",0,3,0,3,"(a^b)^c","|a^b|^c"],["a^bc",2,4,2,4,"a^(bc)","a^|bc|"],["2x^2y",3,5,3,5,"2x^(2y)","2x^|2y|"],["x^2/3",2,5,2,5,"x^(2/3)","x^|2/3|"],["√x+1",1,4,1,4,"√(x+1)","√|x+1|"],["√x^2+1",1,6,1,6,"√(x^2+1)","√|x^2+1|"],["√(x+1)+2",4,8,null,null,"√(x+1)+2","√(x+1)+2"],["(a+b)^2",3,7,null,null,"(a+b)^2","(a+b)^2"],["x^(a+b)",0,5,null,null,"x^(a+b)","x^(a+b)"],["2+√x",0,3,0,1,"(2)+√x","|2|+√x"],["x^(2a+1)",4,7,4,7,"x^(2(a+1))","x^(2|a+1|)"],["√(2a+1)",3,6,3,6,"√(2(a+1))","√(2|a+1|)"],["sqrt(2a+1)",6,9,6,9,"sqrt(2(a+1))","sqrt(2|a+1|)"],["(2a+1)^3",2,5,2,5,"(2(a+1))^3","(2|a+1|)^3"],["x^12+3",3,6,5,6,"x^12+(3)","x^12+|3|"]];
for(const [text,start,end,lo,hi,group,module] of cases){
 for(const [kind,expected] of [['group',group],['module',module]]){
  const e=new ctx.core.Editor();for(const char of text)e.dispatch({type:'INSERT',text:char});
  e.caret=start;e.selectionEnd=end;const before=e.view(),history=e.history.length,plan=e.selectionOperands(start,end);
  assert.equal(plan?.start??null,lo,text+' range start');assert.equal(plan?.end??null,hi,text+' range end');
  const after=e.dispatch({type:'WRAP_SELECTION',kind,start,end});assert.equal(after.text,expected,text+' '+kind);assert.ok(after.complete,text);
  if(expected!==text){assert.equal(e.history.length,history+1);const original=new Set(before.map.map(m=>m.id));assert.deepEqual(after.map.filter(m=>original.has(m.id)).map(m=>m.id),before.map.map(m=>m.id));const u=e.dispatch({type:'UNDO'});assert.equal(u.text,text);assert.equal(u.caret,start);assert.equal(u.selectionEnd,end);assert.equal(e.dispatch({type:'REDO'}).text,expected);}
  else assert.equal(e.history.length,history);
 }
}
console.log('PASS: '+cases.length*2+' power and radical selection cases');
