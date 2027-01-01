'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const core=fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8');
const C=new Function('structuredClone',core+';return dotchinCore')(structuredClone);
const run=t=>{const e=new C.Editor({fractionShells:true});for(const char of t){const v=e.dispatch({type:'INSERT',text:char});assert.ok(!v.rejection,t+' '+char);}return e};
const focus=(e,edge)=>{const a=e.view().fractionRoute.points.filter(q=>q.edge===edge).sort((a,b)=>(b.right-b.left)-(a.right-a.left))[0];assert.ok(a);e.dispatch({type:'FRACTION_FOCUS',key:a.key});return a;};
class N{constructor(tag){this.localName=tag;this.children=[];this.attrs=new Map();this.classes=new Set();this.classList={add:(...s)=>s.forEach(x=>this.classes.add(x)),contains:x=>this.classes.has(x)};this.textContent="";}setAttribute(k,v){this.attrs.set(k,String(v));if(k==="class")String(v).split(" ").forEach(x=>this.classes.add(x));}getAttribute(k){return this.attrs.get(k)??null}hasAttribute(k){return this.attrs.has(k)}removeAttribute(k){this.attrs.delete(k)}append(...nodes){for(const n of nodes){if(!n)continue;this.children.push(n);n.parentElement=this;}}querySelectorAll(sel){const out=[];for(const c of this.children){if(sel==="[data-block]"&&c.hasAttribute("data-block"))out.push(c);out.push(...c.querySelectorAll(sel));}return out;}querySelector(sel){return this.querySelectorAll("[data-block]").find(n=>sel==='[data-block="'+n.getAttribute("data-block")+'"]')||null;}}
const math=(tag,...children)=>{const n=new N(tag);n.append(...children);return n};
const ui=fs.readFileSync(path.join(__dirname,'../interface.js'),'utf8');
const present=new Function("math","isNode","isToken","characters","argumentSlots","authoredMixedJoin",ui.slice(ui.indexOf("function presentDotchin("),ui.indexOf("// Paint only visible source"))+";return presentDotchin")(math,p=>!!p?.kind,p=>!!p?.char,C.characters,C.argumentSlots,C.authoredMixedJoin);
const count=(n,tag)=>Number(n.localName===tag)+n.children.reduce((s,c)=>s+count(c,tag),0);

const visible=p=>{const visit=n=>(n.hasAttribute('data-fence')&&!n.classList.contains('zone-fence')?1:0)+n.children.reduce((s,c)=>s+visit(c),0);return visit(p.dom)};
let checks=0;
for(const [t,n,f] of [['1/2',0,1],['1/2^3',2,1],['1/2/3',0,2],['1/2/3^2',2,2],['-1/2+4',0,1],['2(1/2)',2,1],['1/2*3',0,1]]){
 const e=run(t),p=present({},e.view());assert.equal(visible(p),n,t+' visible fences');assert.equal(count(p.dom,'mfrac'),f,t+' fractions');checks++;
}
for(const [t,out] of [['2(1/2)','2*(((1)/(2)))'],['x(1/2)','x*(((1)/(2)))'],['(1/2)3','(((1)/(2)))*3'],['(1/2)(3/4)','(((1)/(2)))*(((3)/(4)))'],['1/2x','((1)/(2))*x'],['1/2*3','((1)/(2))*3']]){
 const e=run(t);assert.equal(e.view().text,out,t);assert.ok(e.view().complete);checks++;
}
for(const [t,expected] of [['2/3','((((1)/(2)))/(3))'],['1/2/3','((((((1)/(1)))/(2)))/(3))'],['-2/3','-((((1)/(2)))/(3))'],['2/3^2','((1)/(((2)/(3))^2))']]){
 const e=run(t),before=e.view(),oldIds=before.map.filter(m=>m.autoGroup?.mandatory).map(m=>m.id);focus(e,'before');
 const prefix=e.dispatch({type:'INSERT',text:'1'}),star=prefix.entries.find(t=>t.fractionJoin);assert.ok(star);assert.equal(prefix.map.find(m=>m.id===star.id).start,prefix.caret);
 const v=e.dispatch({type:'INSERT',text:'/'});assert.equal(v.text,expected,t);assert.ok(v.complete);assert.equal(v.fractionAddress.edge,'denominator-start');assert.ok(!v.fractionRoute.hidden.includes(v.caret));assert.ok(oldIds.every(id=>v.map.some(m=>m.id===id)));
 const divisionCount=v.map.filter(m=>m.char==='/').length;assert.equal(v.map.filter(m=>m.autoGroup?.mandatory).length,divisionCount*6);
 assert.ok(!v.entries.some(t=>t.id===star.id));assert.equal(e.dispatch({type:'UNDO'}).text,prefix.text);assert.equal(e.dispatch({type:'REDO'}).text,expected);checks++;
}
const multi=run('2/3');focus(multi,'before');for(const c of '12/')multi.dispatch({type:'INSERT',text:c});assert.equal(multi.view().text,'((((12)/(2)))/(3))');checks++;
const paste=run('2/3');focus(paste,'before');const pasted=paste.dispatch({type:'REPLACE',text:'1/',origin:'PASTE'});assert.equal(pasted.text,'((((1)/(2)))/(3))');assert.equal(pasted.fractionAddress.edge,'denominator-start');checks++;
const author=run('1*');author.dispatch({type:'INSERT',text:'2'});author.dispatch({type:'FOCUS',position:1});const before=author.view();assert.ok(!before.entries.find(t=>t.char==='*').fractionJoin);checks++;
console.log('PASS: '+checks+' fraction precedence, product and visibility scenarios');
