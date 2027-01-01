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
  if(want.startsWith('(-')){assert.match(p.error,/Уменьшаемое/);count++;continue;}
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
function work(text,all=false){
 const e=make(text);
 if(all)e.dispatch({type:'SELECT',start:0,end:text.length});
 const v=e.view(),p=C.plan(v,v.map.find(t=>t.role==='operator').id);
 assert.ok(p?.work,text);
 return new C.Session(p);
}
function input(w,seq){
 for(const c of seq)assert.ok(w.enter(c),w.phase+' '+c+' after '+w.typed);
}
for(const [text,seq,result] of [
 ['12*34','8463804','408'],['12*34','8643804','408'],
 ['1,2*3,45','0600840630414','4,14'],['12/3','4210','4'],['12÷3','4210','4'],
 ['1:6','0011646634','0,1(6)'],['1,2:0,04','3210000','30'],
 ['2*3*4','664242','24'],['0:4','000','0'],['100:4','2825020','25']
]){
 const w=work(text,text==='2*3*4');
 w.mark(0);input(w,'7');assert.equal(w.marks.get(0),'7');assert.equal(w.index,0);
 input(w,seq);assert.ok(w.complete,text);assert.equal(w.plan.replacement,result);assert.equal(w.marks.size,0);
 w.backspace();assert.ok(!w.complete);input(w,seq.at(-1));assert.ok(w.complete);
}
const m=work('12*34');m.move(1);input(m,'63');assert.equal(m.cursor,0);input(m,'84804');assert.ok(m.complete);
const d=work('1,2:0,04');d.movePoint(2);assert.equal(d.div.left,'120');input(d,'3');d.movePoint(-1);assert.equal(d.shift,2);
for(const text of ['2:0','2*0,(3)','1,(3)/2']){
 const v=make(text).view();assert.ok(C.plan(v,v.map.find(t=>t.role==='operator').id)?.error);
}
console.log('PASS: products, alternate order, chains, divisions, shifts, remainders, notes, undo, exclusions');
function manual(text,keys,all=false){
 const e=make(text);if(all)e.dispatch({type:'SELECT',start:0,end:text.length});
 const v=e.view(),p=C.plan(v,v.map.find(t=>t.role==='operator').id);
 assert.ok(p&&!p.error,text);const m=new C.Manual(p);
 for(const k of keys)assert.ok(m.enter(k),text+' '+k);
 assert.ok(!m.complete);assert.equal(m.rejected,null);return m;
}
for(const [text,keys] of [['8-8','0'],['0,(9)-1','0'],['1:3','0,(3)'],['1:6','0,1(66)'],['0,(12)+0,(3)',')54(,0'],['1,2*0,3','99+7=63,0'],['12*34','84+63=804'],['1,25+0,75','00,2'],['9:3','3-8=1']]){
 const m=manual(text,keys);assert.ok(m.enter('Enter'),text);assert.ok(m.complete);
}
const cyclic=manual('156:12','1-21=3');
cyclic.move(1);assert.equal(cyclic.phase,'down');cyclic.enter('9');assert.equal(cyclic.line.text,'39');assert.equal(cyclic.phase,'quotient');
cyclic.backspace();assert.equal(cyclic.phase,'down');cyclic.enter('6');cyclic.enter('3');assert.equal(cyclic.q,'13');assert.ok(cyclic.submit());
const note=manual('12*34','84');note.mark(0);note.enter('7');note.enter('+');assert.equal(note.marks.get(0),'7');
note.enter('9');assert.equal(note.marks.size,0);note.backspace();assert.equal(note.marks.get(0),'7');
const wrong=manual('12:3','5');assert.ok(!wrong.submit());assert.ok(!wrong.complete);wrong.backspace();wrong.enter('4');assert.ok(wrong.submit());
const chain=manual('2*3*4','6=6',true);assert.ok(chain.submit());assert.ok(!chain.complete);for(const k of '42=42')chain.enter(k);assert.ok(chain.submit()&&chain.complete);
console.log('PASS: manual results, period, chained products, wrong intermediates, single bring-down, reversible notes');
for(const [text,expected] of [['(2+3)','5'],['-(2+3)','-5'],['sin(2+3)','sin(5)'],['2(2+3)','2(5)'],['((2+3))','5'],['(2+3)^2','5^2']]){
 const e=make(text),v=e.view(),p=C.plan(v,v.map.find(t=>t.char==='+').id);
 const r=e.dispatch({type:'REPLACE',start:p.start,end:p.end,text:p.replacement,origin:'USER'});
 assert.equal(r.text,expected);if(text[0]==='-')assert.equal(r.tree.parts[0].kind,'unod');
}
for(const w of [manual('1,2:0,04',''),work('1,2:0,04')]){
 w.movePoint(-5);assert.equal(w.shift,0);w.movePoint(999);assert.equal(w.shift,2);
 assert.deepEqual(C.operandTexts(w),['120','4']);w.movePoint(-10);assert.equal(w.shift,0);
 assert.ok(C.revise(w,['1','0']).error);
}
const revised=C.revise(work('2*3*4',true),['5','3']);assert.equal(revised.plan.replacement,'60');
input(revised,'5151');assert.equal(revised.total,'60');input(revised,'0606');assert.ok(revised.complete);
assert.ok(C.revise(manual('5-3',''),['1','2']).error);
console.log('PASS: group removal, unary node, decimal limits and recomputed chain');
