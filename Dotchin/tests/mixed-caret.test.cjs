'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const core=fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8');
const C=new Function('structuredClone',core+';return dotchinCore')(structuredClone);
const run=(prefix='12')=>{const e=new C.Editor({fractionShells:true});for(const c of '2/3')e.dispatch({type:'INSERT',text:c});e.dispatch({type:'FRACTION_FOCUS',key:e.view().fractionRoute.points[0].key});for(const c of prefix)e.dispatch({type:'INSERT',text:c});return e;};
const focus=(e,edge)=>{const a=e.view().fractionRoute.points.find(q=>q.edge===edge);assert.ok(a);return e.dispatch({type:'FRACTION_FOCUS',key:a.key});};
let checks=0;
for(const [prefix,open,denom,after] of [['12',1,11,14],['-12',2,12,15]]){
 const e=run(prefix),v=e.view(),r=v.fractionRoute;assert.equal(r.mixedOpenings[0],open);assert.ok(r.hidden.includes(open-1));assert.ok(r.hidden.includes(after-1));
 assert.equal(r.points.find(a=>a.edge==='denominator-end').position,denom);assert.equal(r.points.find(a=>a.edge==='after').position,after);
 assert.equal(r.points[r.points.findIndex(a=>a.edge==='denominator-end')+1].edge,'after');
 e.dispatch({type:'FOCUS',position:open-1});assert.equal(e.view().caret,open);assert.equal(e.dispatch({type:'INSERT',text:'3'}).text,(prefix.startsWith('-')?'-':'')+'(312+((2)/(3)))');checks++;
 const exit=run(prefix);focus(exit,'after');assert.equal(exit.view().caret,after);for(const c of '+4')exit.dispatch({type:'INSERT',text:c});assert.equal(exit.view().text,v.text+'+4');checks++;
 const back=run(prefix);focus(back,'after');const before=back.view().text;assert.equal(back.dispatch({type:'FRACTION_DELETE',direction:'backward'}).caret,denom);assert.equal(back.view().text,before);checks++;
 const forward=run(prefix);focus(forward,'denominator-end');assert.equal(forward.dispatch({type:'FRACTION_DELETE',direction:'forward'}).caret,after);assert.equal(forward.view().text,before);checks++;
}
const signed=run('-12');signed.dispatch({type:'FOCUS',position:2});assert.equal(signed.dispatch({type:'DELETE',start:1,end:2}).text,'(12+((2)/(3)))');checks++;
const positive=run();positive.dispatch({type:'FOCUS',position:0});assert.equal(positive.dispatch({type:'DELETE',start:0,end:1}).text,'(12+((2)/(3)))');checks++;
const sign=run();sign.dispatch({type:'FOCUS',position:0});assert.equal(sign.dispatch({type:'INSERT',text:'-'}).text,'-(12+((2)/(3)))');checks++;
const power=run();focus(power,'after');for(const c of '^2')power.dispatch({type:'INSERT',text:c});assert.equal(power.view().text,'(12+((2)/(3)))^2');assert.equal(power.view().fractionRoute.mixedFenceIds.length,0);assert.equal(power.view().fractionRoute.points.find(a=>a.edge==='after').position,13);checks++;
console.log('PASS: '+checks+' mixed-number ghost caret scenarios');
