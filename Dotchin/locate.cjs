'use strict';

// Translate a browser stack frame without reading the whole bundle into chat.
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const bundles = require('./src/bundles.json');
const [file,line] = (process.argv[2]||'').split(':');
const files = Object.hasOwn(bundles,file) && bundles[file];
let offset=Number(line);
if(!files||!Number.isSafeInteger(offset)||offset<1){
  console.error('Usage: node Dotchin/locate.cjs editor-core.js:4107');
  process.exit(1);
}
for(const part of files){
  const source=readFileSync(join(__dirname,'src',part),'utf8');
  const lines=source.split('\n').length-1;
  if(offset<=lines){
    console.log('Dotchin/src/'+part+':'+offset);
    process.exit(0);
  }
  offset-=lines;
}
console.error('Line outside '+file);
process.exitCode=1;
