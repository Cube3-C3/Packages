'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const C=new Function(fs.readFileSync(__dirname+'/../editor-core.js','utf8')+';return dotchinCore')();
const field=()=>new C.Editor({fractionShells:true});
const insert=(e,text)=>e.dispatch({type:'INSERT',text});
const cut=(e,start,end)=>e.dispatch({type:'DELETE',start,end,direction:'backward'});
const ids=v=>v.map.map(m=>m.id);
const snapshot=v=>[ids(v),v.text,v.caret,v.spatial?.role,v.complete];
let count=0;
for(const [text,start,end,side] of [
 ['x^2',0,1,0],['a+x^2',2,3,0],['ab^2',1,2,0],['(x+1)^2',0,5,0],
 ['a*(x^2+1)',3,4,0],['x^2^3',2,3,0],['x^2^3',4,5,2],['x_[i]^2',6,7,2],
 ...['','+3','*3','-y^3','y^3','!','%','=3'].map(t=>['x^2'+t,2,3,2]),
 ['(x^2+1)',3,4,2],['sin^2(x)',4,5,2]
]){
 const e=field(),v=insert(e,text);
 assert.ok(v.complete,text);
 const marker=v.map.find(m=>m.char==='^'&&(side?m.end===start:m.start===end));
 const survivors=v.map.filter(m=>m.end<=start||m.start>=end).map(m=>m.id);
 const d=cut(e,start,end);
 const power=[...C.walk(d.tree)].find(n=>n.parts[1]?.id===marker.id);
 assert.ok(power?.parts[side]?.hole,text);
 assert.deepEqual(ids(d),survivors);
 assert.equal(d.caret,start);
 assert.ok(!d.complete&&d.obligations.some(z=>z.kind==='operand'),text);
 if(side)assert.equal(d.spatial?.role,'exponent',text);
 assert.deepEqual(ids(e.dispatch({type:'UNDO'})),ids(v));
 assert.deepEqual(snapshot(e.dispatch({type:'REDO'})),snapshot(d));
 const restored=insert(e,side?'4':'z');
 assert.ok(restored.complete,text);
 assert.deepEqual(ids(restored).filter(id=>survivors.includes(id)),survivors);
 assert.equal(restored.text,text.slice(0,start)+(side?'4':'z')+text.slice(end));
 assert.deepEqual(snapshot(e.dispatch({type:'UNDO'})),snapshot(d));
 if(side){
   const unlinked=cut(e,start-1,start);
   assert.equal(unlinked.caret,start-1,text);
   assert.equal(unlinked.spatial,null);
   assert.deepEqual(ids(unlinked),survivors.filter(id=>id!==marker.id));
 }
 count++;
}
for(const list of ['i','i,j','i,j,k','1,2,3'])for(const tail of ['+2','*2','^2','-2',':2','/2','=2','%','‰']){
 const e=field();
 for(const c of 'x_'+list)assert.ok(!insert(e,c).rejection);
 const v=e.view();
 for(const c of tail)assert.ok(!insert(e,c).rejection,list+tail);
 const result=e.view(),index=[...C.walk(result.tree)].find(n=>n.kind==='index_list');
 assert.equal(C.nodeText(index),'_['+list+']');
 assert.ok(result.complete&&ids(v).every(id=>ids(result).includes(id)),list+tail);
 assert.equal(result.text,tail==='/2'?'(('+v.text+')/(2))':v.text+tail);
 count++;
}
for(const at of [3,4,5,6]){
 const e=field(),v=insert(e,'x_[ij,k]');
 e.dispatch({type:'FOCUS',position:at});
 const d=insert(e,'+');
 assert.ok(d.rejection);
 assert.deepEqual(ids(d),ids(v));count++;
}
console.log('PASS:',count,'register ownership cases');
