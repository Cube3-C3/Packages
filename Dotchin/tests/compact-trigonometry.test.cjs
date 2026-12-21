'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const C = new Function(fs.readFileSync(path.join(__dirname,'../editor-core.js'),'utf8')+';return dotchinCore;')();

function signature(node) {
  const members = node.parts.filter(p=>p.kind);
  if(node.kind==='expression'&&members.length===1)return signature(members[0]);
  const kind=node.kind;
  if(kind==='binod')return members.map(signature).slice(1).reduce((a,b)=>['binod',node.meta.operator,a,b],signature(members[0]));
  const tokens=node.parts.filter(p=>p.char&&!['open','close'].includes(p.role)).map(p=>p.char);
  return [kind,node.meta.operator||node.meta.symbol||'',...tokens,...members.map(signature)];
}
function read(text,byKey) {
  const e=new C.Editor({cache:false});
  let v;
  if(byKey) {
    for(const ch of text) {
      v=e.dispatch({type:'INSERT',text:ch,origin:'USER'});
      assert.ok(!v.rejection,text+' / '+ch);
    }
    // A compact trailing argument remains open while the caret is inside it.
    v=e.dispatch({type:'FOCUS',position:e.caret,exit:true});
  }else v=e.dispatch({type:'INSERT',text,origin:'PASTE'});
  assert.ok(v.complete&&!v.pending&&!v.rejection&&!v.rollback&&!v.drafts.length,text);
  return signature(v.tree);
}
const pairs=[
 ['sinx','sin(x)'],
 ['sin2x','sin(2*x)'],
 ['sinx+cosx','sin(x)+cos(x)'],
 ['sinx−cosx','sin(x)−cos(x)'],
 ['sinx+y','sin(x)+y'],
 ['sinx−x','sin(x)−x'],
 ['sinx+cosx=0','sin(x)+cos(x)=0'],
 ['sinx+cosx+1','sin(x)+cos(x)+1'],
 ['2sinxcosx','2*sin(x)*cos(x)'],
 ['sinx*cosx','sin(x)*cos(x)'],
 ['sin^2x+cos^2x','sin(x)^2+cos(x)^2'],
 ['sin(−x)','sin(−x)'],
 ['sin(x+1)','sin(x+1)'],
 ['sinx*−2','sin(x)*−2']
];
for(const [compact,explicit] of pairs){
  const expected=read(explicit,false);
  assert.deepEqual(read(compact,false),expected,compact+' PASTE');
  assert.deepEqual(read(compact,true),expected,compact+' USER + FOCUS exit');
}
console.log('PASS: '+pairs.length+' compact formula shapes through PASTE and USER + FOCUS exit');
