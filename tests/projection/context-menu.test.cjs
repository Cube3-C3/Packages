'use strict';
require('./content-policy.fixture.cjs');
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
const filter={grade:'12',sort:'relevance'},subjects=new Set(['physics','arithmetic','algebra','geometry','logic']),topics=new Set(['physics:mechanics']);
const code=chunk('function toggleSubject(group)','let topicSignature=')+chunk('function setSettings(open)','function renderFilters()');
const api=new Function('$','document','filter','subjects','topics','make','button',`let author='',view='feed',limit=50,renders=0;
 const t=(ru,en)=>ru,globalSubjects=()=>[['physics','Физика'],['arithmetic','Арифметика'],['algebra','Алгебра'],['geometry','Геометрия'],['logic','Логика']];
 function scheduleContext(){limit=18;render()} function revealTopicBar(){} function render(){renders++;renderContextMenu();}
 ${code}
 return {setContextMenu,renderContextMenu,selectContextGrade,getLimit:()=>limit,getRenders:()=>renders};`)($,document,filter,subjects,topics,(tag,text)=>new Element(text),(text,handler)=>{const b=new Element(text);b.onclick=handler;return b;});
api.setContextMenu(false);
check($('contextMenu').hidden&&$('contextBackdrop').hidden,'initially closed');
api.setContextMenu(true);api.renderContextMenu();
check(!$('contextMenu').hidden&&!$('contextBackdrop').hidden,'open menu and backdrop');
check($('contextToggle').attrs['aria-expanded']==='true','expanded state');
check($('contextSubjects').children.length===5,'all existing subjects preserved');
check($('gradeOptions').children.map(b=>b.textContent).join()==='5,6,7,8,9,10,11,1 курс','levels 5–12');
check($('gradeToggle').textContent==='1 курс','initial profile label');
$('contextSubjects').children[0].onclick();
check(!subjects.has('physics')&&!topics.has('physics:mechanics'),'subject toggle uses existing filtering');
check($('contextSubjects').children[0].attrs['aria-pressed']==='false','subject state visible');
$('contextSubjects').children[0].onclick();check(subjects.has('physics'),'subject re-enabled');
$('gradeOptions').children.find(b=>b.dataset.contextChoice==='grade:7').onclick();
check(filter.grade==='7'&&filter.sort==='relevance','class enables relevance');
check($('gradeToggle').textContent==='7 класс'&&$('gradeOptions').hidden,'grade label and collapse');
check(api.getLimit()===18,'reset feed pagination on context change');
check(document.activeElement===$('gradeToggle'),'focus restored');
api.selectContextGrade('12');check(filter.sort==='relevance'&&filter.grade==='12','first year uses relevance');
api.setContextMenu(false);check($('settings').hidden&&$('gradeOptions').hidden&&$('contextBackdrop').hidden,'closing clears subordinate panels');
check(!html.includes('scaleToggle')&&!html.includes('setScale(')&&!html.includes("['compact','normal','expanded']"),'old detail toggle and modes removed');
check(!html.includes('let wheelLock=0')&&!html.includes('let pinch=null;'),'old feed zoom gestures removed');
check(html.includes('id="contextToggle"')&&html.includes('id="topics"')&&html.includes('id="contextSubjects"'),'main context menu markup');
check(!html.includes("group('subjects'")&&!html.includes("group('grade'"),'no duplicate filters in settings');
check(html.includes("if(post)el.append(details(row,hist,context,f,post))"),'details only on open');
// Exercise the real navigation helpers, including nested post close callbacks.
const navFilter={grade:'7',sort:'relevance',author:'',type:'laws'};
let scrolls=0,closes=0,menuRenders=0,feedRenders=0,callback=null;
$('searchPanel').hidden=true;$('search').value='';
const navCode=chunk('function setSettings(open)','function selectContextGrade(grade)');
const nav=new Function('$','filter','window','render','renderContextMenu','close','normalizeSearch',`
 let opened=null,afterClose=null,view='feed',author='',limit=36;
 function closePost(cb){afterClose=cb;close(cb);} function revealTopicBar(){}
 ${navCode}
 return {activateC3,inMainFeed,setView(v,a=''){view=v;author=a;},open(depth){opened={depth};},finish(){opened=null;const cb=afterClose;afterClose=null;cb?.();},getView:()=>view,getLimit:()=>limit};
`)($,navFilter,{scrollTo(){scrolls++;}},()=>feedRenders++,()=>menuRenders++,cb=>{closes++;callback=cb;},s=>String(s||'').trim());
const loadedPolicy=globalThis.ProjectionContentPolicy;
globalThis.ProjectionContentPolicy=undefined;
try{nav.activateC3();check($('contextMenu').hidden&&menuRenders===0,'C3 waits for external policy');}finally{globalThis.ProjectionContentPolicy=loadedPolicy;}
nav.activateC3();check(!$('contextMenu').hidden&&menuRenders===1,'C3 opens context on main feed');
nav.activateC3();check($('contextMenu').hidden,'C3 toggles context closed');
nav.setView('favorites');nav.activateC3();
check(nav.getView()==='feed'&&$('contextMenu').hidden&&feedRenders===1&&scrolls===1,'C3 returns from favorites in one tap');
check(navFilter.grade==='7'&&navFilter.sort==='relevance'&&navFilter.type==='laws','context preserved');
nav.setView('feed','author-id');nav.activateC3();check(nav.inMainFeed()&&scrolls===2,'return from author');
$('search').value='F';$('searchPanel').hidden=false;nav.activateC3();
check($('search').value===''&&$('searchPanel').hidden&&nav.inMainFeed(),'return from search');
const before=feedRenders;nav.open(3);nav.activateC3();nav.activateC3();
check(closes===1&&typeof callback==='function','nested post closes once, duplicate tap ignored');
nav.finish();check(nav.inMainFeed()&&feedRenders===before&&$('contextMenu').hidden,'post return preserves current feed and scroll');
nav.setView('favorites');nav.open(2);nav.activateC3();nav.finish();
check(nav.getView()==='feed'&&feedRenders===before+1,'nested favorite post returns to main feed');
check(html.includes("window.history.go(cb?-opened.depth:-1)")&&html.includes("if(!opened||afterClose)return"),'history jumps to feed without intermediate post');
check(html.includes('.dock{z-index:40}')&&html.includes("postLayer.setAttribute('aria-modal','false')"),'navigation available above posts');
check(html.includes('backdrop-filter:blur(18px)')&&html.includes('background:rgba(32,32,32,.64)'),'translucent glass');
check(html.includes('background:transparent;pointer-events:none')&&html.includes("document.addEventListener('pointerdown'"),'no blocking scrim; outside tap closes');
for(const script of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(script[1]);
console.log('PASS',checks,'C3 context menu checks; all scripts compile');
