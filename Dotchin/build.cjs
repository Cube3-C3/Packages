'use strict';

const assert = require('node:assert/strict');
const {readFileSync,writeFileSync} = require('node:fs');
const {join} = require('node:path');
const {Script} = require('node:vm');
const read = file => readFileSync(join(__dirname,file),'utf8');
const sources = require('./src/bundles.json');
const outputs = new Map();

// Preserve the classic scripts and the private fields of the single Editor class.
for(const [target,files] of Object.entries(sources)){
  const code=files.map(file=>read('src/'+file)).join('');
  new Script(code,{filename:target});
  outputs.set(target,code);
}

const standalone = read('index.html').replace(
  /<link rel="stylesheet" href="\.\/([\w.-]+\.css)">|<script src="\.\/([\w.-]+\.js)"><\/script>/g,
  (_,css,js)=>{
    const tag=css?'style':'script';
    return '<'+tag+'>'+(outputs.get(js)??read(css||js))+'</'+tag+'>';
  }
);
outputs.set('build/Dotchin.html',standalone);

for(const [target,content] of outputs){
  if(process.argv.includes('--check')){
    assert.ok(content===read(target),target+' is stale. Run node Dotchin/build.cjs');
    console.log('PASS:',target,'matches its sources');
  }else writeFileSync(join(__dirname,target),content);
}
