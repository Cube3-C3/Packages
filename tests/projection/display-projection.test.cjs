'use strict';
require('./content-policy.fixture.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const html=read('Projection/index.html'),catalog=JSON.parse(read('Fis_data/physi_formulas.catalog.json'));
const chunk=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>i,a);return html.slice(i,j);};
class N{
 constructor(tag){this.localName=tag;this.children=[];this.attrs={};this.parentElement=null;this.value='';this.cls=new Set();this.classList={add:c=>this.cls.add(c),contains:c=>this.cls.has(c),remove:c=>this.cls.delete(c)};}
 get firstElementChild(){return this.children[0]||null;}
 set textContent(v){this.value=String(v);this.children=[];}
 get textContent(){return this.value+this.children.map(x=>x.textContent).join('');}
 set className(v){this.cls=new Set(v.split(' '));}
 append(...nodes){for(const n of nodes){if(n.parentElement)n.parentElement.children=n.parentElement.children.filter(c=>c!==n);n.parentElement=this;this.children.push(n);}}
 replaceChild(n,old){const i=this.children.indexOf(old);if(i<0)throw Error('child not found');this.children[i]=n;old.parentElement=null;n.parentElement=this;return old;}
 setAttribute(k,v){this.attrs[k]=String(v);}
 getAttribute(k){return this.attrs[k]??null;}
 hasAttribute(k){return Object.hasOwn(this.attrs,k);}
 removeAttribute(k){delete this.attrs[k];}
 matches(s){return s.startsWith('[')?this.hasAttribute(s.slice(1,-1)):s.startsWith('.')?this.cls.has(s.slice(1)):this.localName===s;}
 querySelectorAll(s){return this.children.flatMap(n=>[...(n.matches(s)?[n]:[]),...n.querySelectorAll(s)]);}
 querySelector(s){return this.querySelectorAll(s)[0]||null;}
}
const document={createElement:tag=>new N(tag),createElementNS:(ns,tag)=>new N(tag)};
const mlEnd='return Object.freeze({registryFrom,normalize,compile,parts,render,settle});';
const ml=new Function('document','const structuredClone=x=>JSON.parse(JSON.stringify(x));\n'+html.slice(html.indexOf('const MatchinML ='),html.indexOf(mlEnd)+mlEnd.length)+'\n})();return MatchinML;')(document);
const registry=ml.registryFrom(JSON.parse(read('math_data/block_registry.json')));
const make=(tag,text,cls)=>{const el=new N(tag);if(text!==null)el.textContent=text;if(cls)el.className=cls;return el;};
const api=new Function('MatchinML','registry','make','filter',chunk('function splitTopLogic(','function logicalColumns(')+chunk('const formsFor=','function renderFormula(')+'\nreturn {equalityChain,renderPhysicalLine,activeForm};')(ml,registry,make,{grade:'all'});
let checks=0;const check=(v,m)=>{assert.ok(v,m);checks++;};
for(const [id,symbol] of [['P037','I'],['P040','U']]){
 const raw=catalog.formulas.find(r=>r.law_id===id),before=raw.expression;
 const parts=api.equalityChain(before);
 check(parts.map(x=>ml.normalize(x,true)).join('=')===symbol+'_[0]='+symbol+'_[1]='+symbol+'_[2]',id+' chain');
 const node=api.renderPhysicalLine(before);
 check(node.querySelectorAll('.chain-equals').length===2,id+' two equals signs');
 check(node.querySelectorAll('.formula').length===3,id+' three independently rendered operands');
 check(node.querySelectorAll('[data-component-symbol]').map(n=>n.getAttribute('data-component-symbol')).join('|')===parts.map(x=>ml.normalize(x,true)).join('|'),id+' component metadata preserved');
 check(raw.expression===before&&before.includes('∧'),id+' canonical conjunction preserved');
}
check(api.equalityChain('a=b∧a=c∧a=d').length===4,'multiple relations');
for(const line of ['a=b∧c=d','a=b∨a=c','a>b∧a=c','a=b∧a=c∨a=d','a=b','a=b=c','a=b∧a=','a=b∧a=(c∨d)'])check(api.equalityChain(line)===null,'reject '+line);
for(const sym of ['F_[A]','v_[0]','F_[упр]']){
 const node=ml.render('vec('+sym+')',registry,{physics:true,symbolic:true});
 const sub=node.querySelector('msub'),accent=sub?.firstElementChild;
 check(accent?.localName==='mover','accent inside indexed variable '+sym);
 check(accent?.firstElementChild.textContent===sym.split('_')[0],'accent covers base only '+sym);
 check(sub.children[1].textContent.includes(sym.match(/\[(.*)\]/)[1]),'index outside accent '+sym);
 check(sub.getAttribute('data-component-symbol')==='vec('+sym+')','vector component retained '+sym);
}
const simple=ml.render('vec(v)',registry,{physics:true,symbolic:true});
check(simple.querySelector('mover').firstElementChild.textContent==='v','ordinary vector');
const compound=ml.render('vec(a+b)',registry,{physics:true,symbolic:true});
check(compound.querySelector('mover').firstElementChild.textContent==='a+b','composite vector still accented');
const ohm=catalog.formulas.find(r=>r.law_id==='P009');
check(api.activeForm({source:'formulas',raw:ohm}).lines[0]==='I = U / R','Ohm uses U');
check(html.includes('.dock{background:rgba(24,27,30,.74);backdrop-filter:blur(18px)'),'dark glass dock');
for(const script of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(script[1]);
console.log('PASS',checks,'display projection checks');
