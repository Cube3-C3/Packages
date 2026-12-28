'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const html=fs.readFileSync(path.join(__dirname,'../build/Dotchin-Preview.html'),'utf8');
// Compile the entire outer script, including the embedded child bootstrap.
const body=html.slice(html.indexOf('<script>')+8,html.lastIndexOf('</script>'));
new Function(body);
const {versions,archives,replay,bridge}=new Function(body.slice(0,body.indexOf('const $='))+body.slice(body.indexOf('function bridge()'),body.indexOf('let ready='))+body.slice(body.lastIndexOf('function replay('),body.lastIndexOf('show();'))+';return {versions,archives,replay,bridge}')();
assert.deepEqual(versions,require('../preview/updates.json'));
assert.equal(replay.toString(),require('../preview/replay.cjs').toString());
new Function(replay.toString()+';('+bridge.toString().replaceAll('TICKET','1')+')()');
let count=0;
for(const version of versions){
 const engines=[version.before,version.after].map(key=>{
   const page=require('node:zlib').gunzipSync(Buffer.from(archives[key],'base64')).toString();
   const scripts=[...page.matchAll(/<script>([\s\S]*?)<\/script>/g)];
   assert.equal(scripts.length,2);
   new Function(scripts[1][1]);
   return new Function(scripts[0][1]+';return dotchinCore.Editor')();
 });
 for(const [title,,...steps] of version.cases){
   for(let i=0;i<=steps.length;i++){
     const pair=engines.map(Editor=>{
       const editor=new Editor({fractionShells:true});
       return replay({editor,act:event=>editor.dispatch(event)},steps.slice(0,i));
     });
     if(i===steps.length)assert.notDeepEqual(pair[0],pair[1],title);
     count++;
   }
 }
}
console.log('PASS:',count,'paired scenario states from bundled editors');
