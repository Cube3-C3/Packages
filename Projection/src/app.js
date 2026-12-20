(()=>{'use strict';
const D=ProjectionData,$=id=>document.getElementById(id),branch=D.ref(new URLSearchParams(location.search).get('ref'));
const store=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
const save=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value))}catch{}};
const favs=new Set(store('projection-feed-favorites-v1',[]));
let snapshot=null,rows=[],registry=null,unitEngine=null,people={},state={lang:'ru'},topics=new Set(),subjects=new Set(),view='feed',author='',limit=18,hits=[],filter={type:'all',author:'',period:'all',sort:'old',unit_sys:'SI',contentView:'general'};
const t=(ru,en)=>state.lang==='en'?en:ru;
function make(tag,text,cls){const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;}
const button=(text,handler,cls)=>{const b=make('button',text,cls);b.type='button';b.onclick=handler;return b};
