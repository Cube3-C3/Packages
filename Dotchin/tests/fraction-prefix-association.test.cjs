'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const core=fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8');
const C=new Function('structuredClone',core+';return dotchinCore')(structuredClone);
const run=t=>{const e=new C.Editor({fractionShells:true});for(const c of t){const v=e.dispatch({type:"INSERT",text:c});if(v.rejection)throw Error(t+" "+v.rejection.reason)}return e};
const focus=(e,pos)=>{const a=e.view().fractionRoute.points.find(q=>q.edge==="before"&&q.position===pos);e.dispatch(a?{type:"FRACTION_FOCUS",key:a.key}:{type:"FOCUS",position:pos});};
const cases=[["2/3",0,"1/","((((1)/(2)))/(3))"],["2/3/4",0,"1/","((((((1)/(2)))/(3)))/(4))"],["(2/3)",0,"1/","((1)/((((2)/(3)))))"],["2/(3/4)",0,"1/","((((1)/(2)))/((((3)/(4)))))"],["(2+3)/4",0,"1/","((((1)/((2+3))))/(4))"],["2/3^2",0,"1/","((1)/(((2)/(3))^2))"],["-2/3",1,"1/","-((((1)/(2)))/(3))"],["2/3+4",0,"1/","((((1)/(2)))/(3))+4"],["2/3*4",0,"1/","((((1)/(2)))/(3))*4"],["2/3",0,"12/","((((12)/(2)))/(3))"],["2/3",0,"x/","((((x)/(2)))/(3))"],["2/3/4",2,"1/","((((((1)/(2)))/(3)))/(4))"],["2/3",0,"x÷","((((x)÷(2)))/(3))"],["(2/3)/4",0,"1/","((((1)/((((2)/(3))))))/(4))"],["2/3",0,"x+1/","x+((((1)/(2)))/(3))"]];
let checks=0;
for(const [t,pos,prefix,expected] of cases){
 const e=run(t),original=e.view(),oldIds=original.map.map(m=>m.id);focus(e,pos);
 for(const c of prefix.slice(0,-1)){const v=e.dispatch({type:'INSERT',text:c});assert.ok(!v.rejection,t+' prefix '+c);}
 const before=e.view(),v=e.dispatch({type:'INSERT',text:prefix.at(-1)});
 assert.equal(v.text,expected,t+' '+prefix);assert.ok(v.complete);assert.ok(oldIds.every(id=>v.map.some(m=>m.id===id)),t+' old ids');
 assert.equal(v.fractionAddress?.edge,'denominator-start');assert.ok(!v.fractionRoute.hidden.includes(v.caret));
 const slash=v.map.filter(m=>['/','÷'].includes(m.char));for(const op of slash){const owned=v.map.filter(m=>m.autoGroup?.mandatory&&m.autoGroup.operator===op.id);assert.equal(owned.length,6);for(const kind of ['fraction-shell','numerator','denominator'])assert.equal(owned.filter(m=>m.autoGroup.kind===kind).length,2);}
 assert.equal(e.dispatch({type:'UNDO'}).text,before.text);assert.equal(e.dispatch({type:'REDO'}).text,expected);checks++;
}
const grouped=run('2/3');const initial=grouped.view();const made=grouped.dispatch({type:'WRAP_SELECTION',start:0,end:initial.text.length,kind:'group'});assert.equal(made.text,'(((2)/(3)))');
const authored=made.entries.filter(t=>!t.autoGroup?.mandatory&&['(',')'].includes(t.char)).map(t=>t.id);assert.equal(authored.length,2);
focus(grouped,0);for(const c of '1/')grouped.dispatch({type:'INSERT',text:c});assert.equal(grouped.view().text,'((1)/((((2)/(3)))))');assert.ok(authored.every(id=>grouped.view().map.some(m=>m.id===id)));checks++;
const pasted=run('2/3');focus(pasted,0);assert.equal(pasted.dispatch({type:'REPLACE',text:'1/',origin:'PASTE'}).text,'((((1)/(2)))/(3))');checks++;
assert.equal(run('1/2/3').view().text,'((((1)/(2)))/(3))');assert.equal(run('x-2-3').view().text,'x-2-3');checks+=2;
console.log('PASS: '+checks+' left-associative prefix and protected group scenarios');
