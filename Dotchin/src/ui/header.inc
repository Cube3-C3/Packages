'use strict';

const dotchinUI=(() => {
const {authoredMixedJoin,Editor,characters,argumentSlots,isSymbolOffset}=dotchinCore;
const isNode=p=>!!p?.kind;
const isToken=p=>!!p?.char;

const MATH='http://www.w3.org/1998/Math/MathML';
const clean=text=>String(text).replace(/[\r\n\t]/gu,'');
const isWord=c=>/^[\p{L}\p{M}\p{N}_]$/u.test(c);
const clamp=(n,a,b)=>Math.min(Math.max(n,a),Math.max(a,b));
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
const math=(tag,...children)=>{const n=document.createElementNS(MATH,tag);for(const c of children)if(c)n.append(c);return n;};
const box=(left,top,width,height)=>({left,top,right:left+width,bottom:top+height,width,height});
