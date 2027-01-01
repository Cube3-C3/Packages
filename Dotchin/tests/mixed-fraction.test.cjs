'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const core=fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8');
const C=new Function('structuredClone',core+';return dotchinCore')(structuredClone);
const run=t=>{const e=new C.Editor({fractionShells:true});for(const c of t){const v=e.dispatch({type:'INSERT',text:c});assert.ok(!v.rejection,t+' '+c);}return e};
const focus=(e,edge,pos=null)=>{const a=e.view().fractionRoute.points.find(q=>q.edge===edge&&(pos===null||q.position===pos));if(a)e.dispatch({type:'FRACTION_FOCUS',key:a.key});else e.dispatch({type:'FOCUS',position:pos});};
class N{constructor(tag){this.localName=tag;this.children=[];this.attrs=new Map();this.classes=new Set();this.classList={add:(...s)=>s.forEach(x=>this.classes.add(x)),contains:x=>this.classes.has(x)};this.textContent="";}setAttribute(k,v){this.attrs.set(k,String(v));if(k==="class")String(v).split(" ").forEach(x=>this.classes.add(x));}getAttribute(k){return this.attrs.get(k)??null}hasAttribute(k){return this.attrs.has(k)}removeAttribute(k){this.attrs.delete(k)}append(...nodes){for(const n of nodes){if(!n)continue;this.children.push(n);n.parentElement=this;}}querySelectorAll(sel){const out=[];for(const c of this.children){if(sel==="[data-block]"&&c.hasAttribute("data-block"))out.push(c);out.push(...c.querySelectorAll(sel));}return out;}querySelector(sel){return this.querySelectorAll("[data-block]").find(n=>sel==='[data-block="'+n.getAttribute("data-block")+'"]')||null;}}
const math=(tag,...children)=>{const n=new N(tag);n.append(...children);return n};
const ui=fs.readFileSync(path.join(__dirname,'../interface.js'),'utf8');
const present=new Function("math","isNode","isToken","characters","argumentSlots","authoredMixedJoin",ui.slice(ui.indexOf("function presentDotchin("),ui.indexOf("// Paint only visible source"))+";return presentDotchin")(math,p=>!!p?.kind,p=>!!p?.char,C.characters,C.argumentSlots,C.authoredMixedJoin);
const count=(n,tag)=>Number(n.localName===tag)+n.children.reduce((s,c)=>s+count(c,tag),0);

const cases=[["2/3","12","(12+((2)/(3)))"],["2/3","-12","-(12+((2)/(3)))"],["2/3","+12","+(12+((2)/(3)))"],["2/3","1.2","1.2*((2)/(3))"],["2/3","-1.2","-1.2*((2)/(3))"],["2/3","x","x*((2)/(3))"],["2/3","2x","2x*((2)/(3))"],["2/3","12/","((((12)/(2)))/(3))"],["2/3","12+","12+((2)/(3))"],["2/3","12*","12*((2)/(3))"],["(2/3)","12","12*(((2)/(3)))"],["2/3^2","12","12*((2)/(3))^2"],["2/3","x+12","x+(12+((2)/(3)))"],["2/3","x*12","x*(12+((2)/(3)))"],["2/3","0","(0+((2)/(3)))"],["5/3","12","(12+((5)/(3)))"],["2/3/4","12","(12+((((2)/(3)))/(4)))"]];
let checks=0;
for(const [t,prefix,expected] of cases){
 const e=run(t),ids=e.view().map.map(m=>m.id);focus(e,'before',0);
 for(const c of prefix){const v=e.dispatch({type:'INSERT',text:c});assert.ok(!v.rejection,t+' '+prefix+' '+c+' '+v.rejection?.reason);}
 const v=e.view();assert.equal(v.text,expected,t+' '+prefix);assert.ok(v.complete);assert.ok(ids.every(id=>v.map.some(m=>m.id===id)));
 const joins=v.entries.filter(t=>t.mixedJoin);const pairs=v.entries.filter(t=>t.autoGroup?.kind==='mixed-number');
 assert.equal(pairs.length,joins.length*2);for(const j of joins)assert.equal(j.char,'+');
 const projection=present({},v),walkDOM=function*(n){yield n;for(const c of n.children)yield* walkDOM(c);};
 const nodes=[...walkDOM(projection.dom)];assert.equal(nodes.filter(n=>n.hasAttribute('data-mixed-join')).length,joins.length);
 assert.equal(nodes.filter(n=>n.localName==='mo'&&n.textContent==='+').length,v.entries.filter(t=>t.char==='+'&&!t.mixedJoin).length);
 assert.equal(count(projection.dom,'mfrac'),v.map.filter(m=>['/','÷'].includes(m.char)).length);checks++;
}
const signed=run('2/3');focus(signed,'before',0);for(const c of '-12')signed.dispatch({type:'INSERT',text:c});const mixed=signed.view();
assert.equal(mixed.text,'-(12+((2)/(3)))');assert.equal(mixed.tree.parts[0].kind,'unod');assert.equal(mixed.tree.parts[0].parts[1].parts[0].autoGroup.kind,'mixed-number');
const p=present({},mixed);const visible=n=>(n.hasAttribute('data-fence')&&!n.classList.contains('zone-fence')?1:0)+n.children.reduce((s,c)=>s+visible(c),0);
assert.equal(visible(p.dom),0);assert.equal(signed.dispatch({type:'UNDO'}).text,'-(1+((2)/(3)))');assert.equal(signed.dispatch({type:'REDO'}).text,mixed.text);
signed.dispatch({type:'FOCUS',position:mixed.text.length});for(const c of '+4')signed.dispatch({type:'INSERT',text:c});assert.equal(signed.view().text,'-(12+((2)/(3)))+4');checks++;
const power=run('2/3');focus(power,'before',0);for(const c of '12')power.dispatch({type:'INSERT',text:c});power.dispatch({type:'FOCUS',position:power.view().text.length});for(const c of '^2')power.dispatch({type:'INSERT',text:c});assert.equal(power.view().text,'(12+((2)/(3)))^2');assert.equal(visible(present({},power.view()).dom),2);checks++;
const numerator=run('2/3');focus(numerator,'before',0);for(const c of '12')numerator.dispatch({type:'INSERT',text:c});focus(numerator,'numerator-end');numerator.dispatch({type:'INSERT',text:'4'});assert.equal(numerator.view().text,'(12+((24)/(3)))');checks++;
console.log('PASS: '+checks+' mixed fraction construction, scope and projection scenarios');
