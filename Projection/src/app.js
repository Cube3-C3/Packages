(()=>{'use strict';
const D=ProjectionData,$=id=>document.getElementById(id),branch=D.ref(new URLSearchParams(location.search).get('ref'));
const t=(ru,en)=>state.lang==='en'?en:ru;
function make(tag,text,cls){const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;}
const button=(text,handler,cls)=>{const b=make('button',text,cls);b.type='button';b.onclick=handler;return b};
