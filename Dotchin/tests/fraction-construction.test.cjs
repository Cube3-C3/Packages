'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const core=fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8');
const C=new Function(core+';return dotchinCore')();
const cases=[["a/b^2","(a/b)^2"],["a/b/c^2","(a/b/c)^2"],["a/b*c^2","a/b*c^2"],["a+b/c^2","a+(b/c)^2"],["(a/b)^2","(a/b)^2"],["a/(b/c)^2","(a/(b/c))^2"],["a/b/c","a/b/c"],["a/b*c","a/b*c"],["a/b+c","a/b+c"],["a/b=c","a/b=c"],["1/2^3","(1/2)^3"]];
const run=t=>{const e=new C.Editor();for(const char of t)e.dispatch({type:'INSERT',text:char});return e};
for(const [a,b] of cases){const e=run(a);assert.equal(e.view().text,b,a);assert.ok(e.view().complete,a);}
const e=run('a/b');const ids=e.view().map.map(t=>t.id);e.dispatch({type:'INSERT',text:'^'});assert.equal(e.view().text,'(a/b)^');assert.ok(ids.every(id=>e.view().map.some(t=>t.id===id)));
e.dispatch({type:'UNDO'});assert.equal(e.view().text,'a/b');e.dispatch({type:'REDO'});assert.equal(e.view().text,'(a/b)^');
class N{constructor(tag){this.localName=tag;this.children=[];this.attrs=new Map();this.classes=new Set();this.classList={add:(...s)=>s.forEach(x=>this.classes.add(x)),contains:x=>this.classes.has(x)};this.textContent="";}setAttribute(k,v){this.attrs.set(k,String(v));if(k==="class")String(v).split(" ").forEach(x=>this.classes.add(x));}getAttribute(k){return this.attrs.get(k)??null}hasAttribute(k){return this.attrs.has(k)}removeAttribute(k){this.attrs.delete(k)}append(...nodes){for(const n of nodes){if(!n)continue;this.children.push(n);n.parentElement=this;}}querySelectorAll(sel){const out=[];for(const c of this.children){if(sel==="[data-block]"&&c.hasAttribute("data-block"))out.push(c);out.push(...c.querySelectorAll(sel));}return out;}querySelector(sel){return this.querySelectorAll("[data-block]").find(n=>sel==='[data-block="'+n.getAttribute("data-block")+'"]')||null;}}
const math=(tag,...children)=>{const n=new N(tag);n.append(...children);return n};
const ui=fs.readFileSync(path.join(__dirname,'../interface.js'),'utf8');
const present=new Function("math","isNode","isToken","characters","argumentSlots","authoredMixedJoin",ui.slice(ui.indexOf("function presentDotchin("),ui.indexOf("// Paint only visible source"))+";return presentDotchin")(math,p=>!!p?.kind,p=>!!p?.char,C.characters,C.argumentSlots,C.authoredMixedJoin);
const count=(n,tag)=>Number(n.localName===tag)+n.children.reduce((s,c)=>s+count(c,tag),0);
for(const [t,n] of [["a/b/c",2],["a/b*c",1],["a*b/c/d",2],["a/(b/c)",2],["a/b^2",1],["a/b+c",1],["a/b=",1]])assert.equal(count(present({},run(t).view()).dom,"mfrac"),n,t);
const d=run('1/');d.dispatch({type:'SPATIAL',direction:'down'});d.dispatch({type:'INSERT',text:'2'});assert.equal(d.view().spatial.role,'denominator');d.dispatch({type:'INSERT',text:'^'});d.dispatch({type:'INSERT',text:'3'});assert.equal(d.view().text,'1/(2^3)');
const chain=present({},run('a/b/c').view());
const fractions=chain.zones.filter(z=>z.role==='denominator');
assert.equal(fractions.length,2);assert.notEqual(fractions[0].operator,fractions[1].operator);assert.equal(fractions[1].outer.children[0],fractions[0].outer);
const visibleFences=p=>{const visit=n=>(n.hasAttribute('data-fence')&&!n.classList.contains('zone-fence')?1:0)+n.children.reduce((s,c)=>s+visit(c),0);return visit(p.dom)};
assert.equal(visibleFences(present({},run('(a/b)*c').view())),0);assert.equal(visibleFences(present({},run('(a/b)^2').view())),2);
assert.equal(visibleFences(present({},run('|a/b|').view())),2);
// The full presenter (isolated from the browser globals) hides the source
// pair only for an eligible mixed group. The power base keeps its scope.
const mixedRun=t=>{const e=new C.Editor({fractionShells:true});for(const char of t)e.dispatch({type:'INSERT',text:char});return e;};
for(const [t,n] of [['(a+b/c)',0],['(1+2/3)',0],['(a+b/c)^2',2],['(a-b/c)',2],['(a+b/c+d)',2],['(a+b/c)+(d+e/f)',0]]){
 const e=mixedRun(t),v=e.view(),p=present({},v);assert.equal(visibleFences(p),n,t);
 const author=v.map.filter(m=>['open','close'].includes(m.role)&&!m.autoGroup);
 assert.ok(author.every(m=>p.units.some(u=>u.start===m.start&&u.end===m.end)),t);
}
console.log('PASS: 36 default fraction construction and projection checks');
