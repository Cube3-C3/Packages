'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {Editor}=Function(fs.readFileSync(require('node:path').join(__dirname,'../editor-core.js'),'utf8')+';return dotchinCore')();
const C=require('../column-arithmetic.js');
const cases=[
  ['247+386',0,null,'633','336'],
  ['x+12+34+56-y',2,[2,10],'102','201'],
  ['x+(247+386)-8',1,null,'633','336'],
  ['123-120',0,null,'3','3'],
  ['2-7',0,null,'(-5)','5-'],
  ['x+2-7',1,null,'(-5)','5-'],
  ['1,25+0,75',0,null,'2','002'],
  ['20,01-1,2',0,null,'18,81','1881'],
  ['0,(3)+0,(6)',0,null,'1','01'],
  ['0,1(6)-0,(3)',0,null,'(-0,1(6))','610-'],
  ['0,(12)+0,(3)',0,null,'0,(45)','540'],
  ['9999999999999999999999999+1',0,null,'10000000000000000000000000',null],
  ['0,(9)+0,1',0,null,'1,1',null],
  ['8-8',0,null,'0','0'],
  ['1.2+0.3',0,null,'1,5','51'],
  ['2+3+4',1,null,'7','7']
];
let count=0;
function make(text){const e=new Editor({fractionShells:true}),v=e.dispatch({type:'INSERT',text});assert.ok(v.complete,text);return e;}
function ops(v){return v.map.filter(m=>m.role==='operator'&&['+','-','−'].includes(m.char));}
for(const [text,opIndex,sel,want,rtl] of cases){
  const e=make(text);if(sel)e.dispatch({type:'SELECT',start:sel[0],end:sel[1]});
  const v=e.view(),op=ops(v)[opIndex],p=C.plan(v,op.id);
  assert.ok(p&&!p.error,text);assert.equal(p.replacement,want,text);
  if(rtl)assert.equal(p.expected.join(''),rtl,text);
  const local=new C.Session(p),initial=e.snapshot(),cursor=local.cursor;
  const wrong=p.expected[0]==='9'?'8':'9';assert.equal(local.enter(wrong),false);assert.equal(local.cursor,cursor);
  local.mark(0);assert.equal(local.marks.get(0),p.op==='+'?1:-1);
  assert.equal(local.enter(p.expected[0]),true);local.backspace();assert.equal(local.cursor,cursor);
  for(const char of p.expected)assert.equal(local.enter(char),true);
  assert.ok(local.complete);assert.deepEqual(e.snapshot(),initial,text+' parent mutation');
  const next=e.dispatch({type:'REPLACE',start:p.start,end:p.end,text:p.replacement,origin:'USER'});
  assert.equal(next.text,v.text.slice(0,p.start)+want+v.text.slice(p.end),text);assert.ok(next.complete&&!next.rejection);
  assert.equal(e.dispatch({type:'UNDO'}).text,v.text);
  assert.equal(e.dispatch({type:'REDO'}).text,next.text);count++;
}
for(const [text,opIndex,sel] of [
  ['-2+3',1,null],['2+-3',0,null],['2+(-3)',0,null],['2+x',0,null],['x-2+3',1,null],
  ['9-2-3',1,null],['2+3+4',0,[1,5]],['2+3-4',0,[0,5]],['2+3',0,[0,1]],['2+3+4',0,[0,3]],
]){
  const e=make(text);if(sel)e.dispatch({type:'SELECT',start:sel[0],end:sel[1]});
  const v=e.view(),p=C.plan(v,ops(v)[opIndex]?.id);
  if(text==='2+3+4'&&sel[1]===3){assert.equal(p.replacement,'5');continue;}
  assert.equal(p,null,text);count++;
}
console.log('PASS: '+count+' column arithmetic scenarios (exact result, eligibility, local addresses, undo/redo)');
