'use strict';

const assert = require('node:assert/strict');
const {readFileSync,readdirSync} = require('node:fs');
const {join} = require('node:path');
const bundles = require('../src/bundles.json');
const root = join(__dirname,'..','src');
const read = file => readFileSync(join(root,file),'utf8');
const files = Object.values(bundles).flat();
const disk = readdirSync(root,{recursive:true}).filter(f=>/\.(js|inc)$/.test(f));
assert.deepEqual([...files].sort(),disk.sort(),'Each source must be bundled exactly once');

for(const file of files){
  const code=read(file);
  assert.ok(code.endsWith('\n'),file+' needs a final newline for stack trace mapping');
  if(file.startsWith('geometry/')){
    assert.doesNotMatch(code,/\.(?:act|dispatch|replace|restore)\s*\(/,file);
  }
  if(bundles['editor-core.js'].includes(file)||file.startsWith('manipulation/')){
    assert.doesNotMatch(code,/\b(?:document|window|getBoundingClientRect|querySelector)\b/,file);
  }
  if(file.startsWith('address/')||file.startsWith('manipulation/')){
    assert.doesNotMatch(code,/this\.(?:replace|dispatch|restore|install|focus)\s*\(/,file);
  }
}

// Exercise the planners without starting the workspace or supplying any DOM.
const core=Function(bundles['editor-core.js'].map(read).join('')+'\nreturn dotchinCore;')();
const column=Function(read('../column-arithmetic.js')+'\nreturn dotchinColumn;')();
const {objectPlan,symmetricModel}=Function('dotchinCore','dotchinColumn',
  read('manipulation/object.js')+read('manipulation/symmetric.js')+
  '\nreturn {objectPlan,symmetricModel};')(core,column);

const editor=new core.Editor({fractionShells:true});
const view=editor.dispatch({type:'INSERT',text:'a/b',origin:'USER'});
const [a,,b]=view.map.filter(m=>!m.autoGroup?.mandatory);
const snapshot=editor.snapshot();
const plan=objectPlan(view,a,b,b.start);
assert.deepEqual(editor.snapshot(),snapshot);
assert.equal(plan.text,'b/a');
assert.equal(editor.dispatch({...plan,type:'REPLACE',origin:'USER'}).text,
  new core.Editor({fractionShells:true}).dispatch({type:'INSERT',text:'b/a'}).text);
assert.equal(editor.dispatch({type:'UNDO'}).text,view.text);

const other=new core.Editor({fractionShells:true});
const expr=other.dispatch({type:'INSERT',text:'x-x',origin:'USER'});
const before=other.snapshot();
assert.equal(symmetricModel(expr).cancellation(expr.map[0],expr.map[2]).text,'0');
assert.deepEqual(other.snapshot(),before);

// The same text offset may have distinct physical contacts on two rows.
const hit=Function('rect','measure','STICKY',read('geometry/hit.js')+'\nreturn hit;')(
  ()=>({left:10,top:20}),field=>field.layout,40);
const places=[0,50].map(y=>({position:2,x:5,y,height:10,members:[{key:y,edge:'end'}]}));
const field={layout:{places}};
assert.equal(hit(field,15,25).place,places[0]);
assert.equal(hit(field,15,75).place,places[1]);
console.log('PASS: source ownership, isolated planners, undo and distinct same-offset contacts');
