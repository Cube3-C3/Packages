'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const ctx={structuredClone};vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8')+'\nthis.core=dotchinCore;',ctx);
const cases=[["1/2/3",2,5,"group",2,5,"1/(2/3)"],["1/2/3",0,3,"group",0,3,"(1/2)/3"],["1/2/3",1,5,"group",2,5,"1/(2/3)"],["1/2/3",0,4,"group",0,3,"(1/2)/3"],["1/2/3",2,4,"group",2,3,"1/(2)/3"],["1/2/3",2,5,"module",2,5,"1/|2/3|"],["1/2/3",0,3,"module",0,3,"|1/2|/3"],["1/2/3",3,4,"group",null,null,"1/2/3"],["a/b/c/d",2,5,"group",2,5,"a/(b/c)/d"],["a/b/c/d",1,6,"group",2,5,"a/(b/c)/d"],["a/b*c",2,5,"group",2,5,"a/(b*c)"],["a*b/c",2,5,"module",2,5,"a*|b/c|"],["2x",0,1,"group",0,1,"(2)x"],["2x",1,2,"group",1,2,"2(x)"],["2x",0,1,"module",0,1,"|2|x"],["2x",1,2,"module",1,2,"2|x|"],["2xy",1,3,"group",1,3,"2(xy)"],["2xy",1,2,"group",1,2,"2(x)y"],["2xy",2,3,"module",2,3,"2x|y|"],["ab",0,1,"group",0,1,"(a)b"],["ab",1,2,"group",1,2,"a(b)"],["2x/3",1,2,"group",1,2,"2(x)/3"],["a/bc",3,4,"module",3,4,"a/b|c|"],["12xy",1,2,"group",null,null,"12xy"],["2с",0,1,"group",null,null,"2с"],["2с",1,2,"group",null,null,"2с"],["2см",1,3,"module",null,null,"2см"],["2см",0,3,"group",0,3,"(2см)"]];
for(const [text,start,end,kind,lo,hi,expected] of cases){
 const e=new ctx.core.Editor();for(const char of text)e.dispatch({type:'INSERT',text:char});
 e.caret=start;e.selectionEnd=end;const before=e.view(),history=e.history.length,plan=e.selectionOperands(start,end);
 assert.equal(plan?.start??null,lo,text+' range start');assert.equal(plan?.end??null,hi,text+' range end');
 const after=e.dispatch({type:'WRAP_SELECTION',kind,start,end});assert.equal(after.text,expected,text);assert.ok(after.complete,text);
 if(expected!==text){assert.equal(e.history.length,history+1);assert.ok(before.map.every(m=>after.map.some(n=>n.id===m.id)));const u=e.dispatch({type:'UNDO'});assert.equal(u.text,text);assert.equal(u.caret,start);assert.equal(u.selectionEnd,end);assert.equal(e.dispatch({type:'REDO'}).text,expected);}
 else assert.equal(e.history.length,history);
}
console.log('PASS: '+cases.length+' fraction and implicit-product selection cases');
