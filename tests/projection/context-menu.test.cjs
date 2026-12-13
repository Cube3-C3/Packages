'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname,'../../Projection/index.html'),'utf8');
const chunk=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>i,a);return html.slice(i,j);};
let checks=0;const check=(v,m)=>{assert.ok(v,m);checks++;};
const elements=new Map();
class Element{
 constructor(text=''){this.textContent=text;this.hidden=false;this.children=[];this.dataset={};this.attrs={};}
 setAttribute(k,v){this.attrs[k]=v;}
 replaceChildren(){this.children=[];}
 append(...items){this.children.push(...items);}
 focus(){document.activeElement=this;}
}
const document={activeElement:null};
const $=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
const filter={sort:'old'},subjects=new Set(['physics','arithmetic','algebra','geometry','logic']),topics=new Set(['physics:mechanics']);
const code=chunk('function toggleSubject(group)','let topicSignature=')+chunk('function setContextMenu(open)','function renderFilters()');
const api=new Function('$','document','filter','subjects','topics','make','button',`let author='',view='feed',limit=50,renders=0;
 const t=(ru,en)=>ru,globalSubjects=()=>[['physics','Физика'],['arithmetic','Арифметика'],['algebra','Алгебра'],['geometry','Геометрия'],['logic','Логика']];
 function render(){renders++;renderContextMenu();}
 ${code}
 return {setContextMenu,renderContextMenu,selectContextGrade,getLimit:()=>limit,getRenders:()=>renders};`)($,document,filter,subjects,topics,(tag,text)=>new Element(text),(text,handler)=>{const b=new Element(text);b.onclick=handler;return b;});
api.setContextMenu(false);
check($('contextMenu').hidden&&$('contextBackdrop').hidden,'initially closed');
api.setContextMenu(true);api.renderContextMenu();
check(!$('contextMenu').hidden&&!$('contextBackdrop').hidden,'open menu and backdrop');
check($('contextToggle').attrs['aria-expanded']==='true','expanded state');
check($('contextSubjects').children.length===5,'all existing subjects preserved');
check($('gradeOptions').children.length===8,'5–11 and all');
check($('gradeToggle').textContent==='Все классы','initial profile label');
$('contextSubjects').children[0].onclick();
check(!subjects.has('physics')&&!topics.has('physics:mechanics'),'subject toggle uses existing filtering');
check($('contextSubjects').children[0].attrs['aria-pressed']==='false','subject state visible');
$('contextSubjects').children[0].onclick();check(subjects.has('physics'),'subject re-enabled');
$('gradeOptions').children.find(b=>b.dataset.contextChoice==='grade:7').onclick();
check(filter.grade==='7'&&filter.sort==='relevance','class enables relevance');
check($('gradeToggle').textContent==='7 класс'&&$('gradeOptions').hidden,'grade label and collapse');
check(api.getLimit()===18,'reset feed pagination on context change');
check(document.activeElement===$('gradeToggle'),'focus restored');
api.selectContextGrade('all');check(filter.sort==='old','all restores historical sort');
api.setContextMenu(false);check($('settings').hidden&&$('gradeOptions').hidden&&$('contextBackdrop').hidden,'closing clears subordinate panels');
check(!html.includes('scaleToggle')&&!html.includes('setScale(')&&!html.includes("['compact','normal','expanded']"),'old detail toggle and modes removed');
check(!html.includes('let wheelLock=0')&&!html.includes('let pinch=null;'),'old feed zoom gestures removed');
check(html.includes('id="contextToggle"')&&html.includes('id="topics"')&&html.includes('id="contextSubjects"'),'main context menu markup');
check(!html.includes("group('subjects'")&&!html.includes("group('grade'"),'no duplicate filters in settings');
check(html.includes("if(post)el.append(details(row,hist,context,f,post))"),'details only on open');
for(const script of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(script[1]);
console.log('PASS',checks,'C3 context menu checks; all scripts compile');
