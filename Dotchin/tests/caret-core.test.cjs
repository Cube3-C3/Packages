'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const dir=path.join(__dirname,'..');
const ctx={structuredClone};vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(dir,'editor-core.js'),'utf8')+'\nthis.core=dotchinCore;',ctx);
const run=seq=>{const e=new ctx.core.Editor();let v=e.view();for(const x of seq)v=e.dispatch(typeof x==='string'?{type:'INSERT',text:x}:{type:'SPATIAL',direction:x.d});return {e,v}};
for(const [seq,role] of [[['x',{d:'up'}],'exponent'],[['x',{d:'up'},'2',{d:'down'}],'content'],[['x',{d:'down'}],'indices'],[['log',{d:'down'}],'base'],[['1','/',{d:'down'},'2'],'denominator']])assert.equal(run(seq).v.spatial.role,role);
let {e,v}=run(['x',{d:'up'},'2']);assert.equal(v.caretExit.position,3);assert.equal(e.dispatch({type:'INSERT',text:'='}).text,'x^2=');
({e,v}=run(['1','/',{d:'down'},'2']));assert.equal(v.caretExit.position,v.spatial.componentEnd);assert.ok(e.dispatch({type:'INSERT',text:'='}).text.endsWith('='));
const ui=fs.readFileSync(path.join(dir,'interface.js'),'utf8');
const frames=new Function(ui.slice(ui.indexOf('function caretMotionFrames'),ui.indexOf('function drawCaret'))+';return caretMotionFrames')();
for(const [a,b] of [[{left:10,top:50,height:25},{left:10,top:10,height:18}],[{left:10,top:10,height:18},{left:14,top:50,height:25}]]){
 const k=frames(a,b);assert.notEqual(k[1].height,k[0].height);assert.equal(k[2].left,k[0].left);assert.equal(k.at(-1).left,b.left+'px');
}
console.log('PASS: 9 caret core / motion checks');
