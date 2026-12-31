const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),{execFileSync}=require('node:child_process');
const versions=require('./updates.json'), replay=require('./replay.cjs');
const archives={};
for(const u of versions)for(const key of [u.before,u.after]){
 if(archives[key])continue;
 if(!/^[a-f0-9]{40}$/.test(key))throw Error(key);
 const html=process.argv[2]?fs.readFileSync(path.join(process.argv[2],key+'.html')):execFileSync('git',['show',key+':Dotchin/build/Dotchin.html'],{cwd:__dirname,maxBuffer:16000000});
 archives[key]=zlib.gzipSync(html,{level:9}).toString('base64');
}
const html=fs.readFileSync(path.join(__dirname,'template.html'),'utf8').replace('UPDATES',()=>JSON.stringify(versions).replaceAll('<','\\u003c')).replace('ARCHIVES',()=>JSON.stringify(archives)).replace('REPLAY',()=>replay.toString());
fs.writeFileSync(path.join(__dirname,'../build/Dotchin-Preview.html'),html);
