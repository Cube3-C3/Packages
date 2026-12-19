'use strict';
// Deterministic, dependency-free packer for the small, controlled ES module graph.
// The canonical ES modules remain the standalone player's source. The handbook
// embeds lazy module factories and posters so a downloaded HTML works on file://.
const fs=require('node:fs'),path=require('node:path');
const root=__dirname,scenes=path.join(root,'scenes'),index=path.join(root,'index.html');
const begin='<!-- BEGIN EMBEDDED PROJECTION SCENES -->',end='<!-- END EMBEDDED PROJECTION SCENES -->';
const ids=fs.readdirSync(scenes).filter(n=>n.endsWith('.mjs')).sort();
const known=new Set(ids);
const dep=id=>{if(!known.has(id))throw Error('Unregistered scene module '+id);return JSON.stringify(id);};

function pack(id){
 let s=fs.readFileSync(path.join(scenes,id),'utf8'),names=new Set();
 const add=name=>{if(!/^[A-Za-z_$][\w$]*$/.test(name))throw Error('Unsupported export '+id+': '+name);names.add(name);};
 // The source modules intentionally use named imports and simple named exports.
 // Unsupported syntax fails the build instead of silently dropping a binding.
 s=s.replace(/^import\s+\{([^}]+)\}\s+from\s+['"]\.\/([^'"]+)['"]\s*;/gm,(_m,names,id)=>'const {'+names+'}=requireModule('+dep(id)+');');
 s=s.replace(/^export\s+\*\s+from\s+['"]\.\/([^'"]+)['"]\s*;/gm,(_m,id)=>'Object.assign(exports,requireModule('+dep(id)+'));');
 s=s.replace(/^export\s+\{([^}]+)\}\s+from\s+['"]\.\/([^'"]+)['"]\s*;/gm,(_m,items,id)=>{
  const keys=items.split(',').map(x=>x.trim());keys.forEach(k=>{if(!/^[A-Za-z_$][\w$]*$/.test(k))throw Error('Unsupported re-export '+k);});
  return 'for(const key of '+JSON.stringify(keys)+')exports[key]=requireModule('+dep(id)+')[key];';
 });
 s=s.replace(/^export\s+\{([^}]+)\}\s*;/gm,(_m,items)=>{items.split(',').map(x=>x.trim()).forEach(add);return '';});
 s=s.replace(/^export\s+((?:async\s+)?function|const)\s+([A-Za-z_$][\w$]*)/gm,(_m,kind,name)=>{add(name);return kind+' '+name;});
 s=s.replace(/\bimport\(\s*['"]\.\/([^'"]+)['"]\s*\)/g,(_m,id)=>'load('+dep(id)+')');
 if(id==='feed.mjs'){
  const source="new URL('./posters/'+config.sceneId+'.webp',import.meta.url)";
  if(!s.includes(source))throw Error('Update the poster inlining contract');
  s=s.replace(source,'posterURL(config.sceneId)');
 }
 if(/^\s*(?:import|export)\s/m.test(s)||/\bimport\s*\(|\bimport\.meta\b/.test(s)||/<\/script/i.test(s))throw Error('Unsupported module syntax in '+id);
 return JSON.stringify(id)+':function(requireModule,exports,load,posterURL){\n'+s+'\nObject.assign(exports,{'+[...names].join(',')+'});\n}';
}
const posters=Object.fromEntries(fs.readdirSync(path.join(scenes,'posters')).filter(n=>n.endsWith('.webp')).sort().map(name=>[
 name.slice(0,-5),'data:image/webp;base64,'+fs.readFileSync(path.join(scenes,'posters',name)).toString('base64')]));
const bundle=begin+'\n<script id="projection-scenes-bundle">\n(()=>{\'use strict\';\n'
 + 'const posters='+JSON.stringify(posters)+';\n'
 + 'const factories={\n'+ids.map(pack).join(',\n')+'\n};\n'
 + 'const cache=new Map(),initializing=new Set();\n'
 + 'function posterURL(id){if(!Object.hasOwn(posters,id))throw Error("Unknown scene poster: "+id);return posters[id];}\n'
 + 'function requireModule(id){if(cache.has(id))return cache.get(id);if(initializing.has(id))throw Error("Cyclic scene module: "+id);'
 + 'const factory=factories[id];if(!Object.hasOwn(factories,id))throw Error("Unknown scene module: "+id);'
 + 'const exports={};initializing.add(id);try{factory(requireModule,exports,load,posterURL);Object.freeze(exports);cache.set(id,exports);return exports;}finally{initializing.delete(id);}}\n'
 + 'async function load(id){return requireModule(id);}\n'
 + 'globalThis.ProjectionSceneBundle=Object.freeze({load});\n})();\n</script>\n'+end;
const old=fs.readFileSync(index,'utf8');
const a=old.indexOf(begin),b=old.indexOf(end);
if(a<0||b<a||old.indexOf(begin,a+begin.length)!==-1)throw Error('Missing or duplicated bundle boundary');
const next=old.slice(0,a)+bundle+old.slice(b+end.length);
if(process.argv.includes('--check')){
 if(next!==old)throw Error('Embedded scene bundle is stale; run node Projection/build-scenes.cjs');
 console.log('PASS scene bundle matches canonical modules and posters');
}else{
 fs.writeFileSync(index,next);
 console.log('Embedded',ids.length,'modules,',Object.keys(posters).length,'posters;',Buffer.byteLength(bundle),'bytes');
}
