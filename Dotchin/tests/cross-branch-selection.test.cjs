'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const ctx={structuredClone};vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8')+'\nthis.core=dotchinCore;',ctx);
const cases=[["2а+1",1,4,1,4,"2(а+1)","2|а+1|"],["2a+1",1,4,1,4,"2(a+1)","2|a+1|"],["2+1/4/3",0,3,0,3,"(2+1)/4/3","|2+1|/4/3"],["2+1/4",0,3,0,3,"(2+1)/4","|2+1|/4"],["2+1/4/3",0,4,0,3,"(2+1)/4/3","|2+1|/4/3"],["2+1/4",0,4,0,3,"(2+1)/4","|2+1|/4"],["2x+3y",1,4,1,4,"2(x+3)y","2|x+3|y"],["2x+3y",0,4,0,4,"(2x+3)y","|2x+3|y"],["2x+3y",1,5,1,5,"2(x+3y)","2|x+3y|"],["a/bc+d",3,6,3,6,"a/b(c+d)","a/b|c+d|"],["a+b*c",0,3,0,3,"(a+b)*c","|a+b|*c"],["a+b*c+d",0,3,0,3,"(a+b)*c+d","|a+b|*c+d"],["a+b/c+d",2,7,2,7,"a+(b/c+d)","a+|b/c+d|"],["a^2+b",2,5,null,null,"a^2+b","a^2+b"],["2(x+1)+3",4,8,null,null,"2(x+1)+3","2(x+1)+3"],["12+34",1,4,null,null,"12+34","12+34"],["1/(2/3)+4",3,9,null,null,"1/(2/3)+4","1/(2/3)+4"],["2с+1",1,4,3,4,"2с+(1)","2с+|1|"],["2см",1,3,null,null,"2см","2см"],["a=b+c",0,3,null,null,"a=b+c","a=b+c"],["1/2/3",2,5,2,5,"1/(2/3)","1/|2/3|"]];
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
console.log('PASS: '+cases.length*2+' cross-branch selection cases');
