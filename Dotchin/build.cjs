'use strict';

const assert = require('node:assert/strict');
const {readFileSync,writeFileSync} = require('node:fs');
const {join} = require('node:path');
const read = file => readFileSync(join(__dirname,file),'utf8');

const standalone = read('index.html').replace(
  /<link rel="stylesheet" href="\.\/([\w.-]+\.css)">|<script src="\.\/([\w.-]+\.js)"><\/script>/g,
  (_,css,js)=>{
    const tag=css?'style':'script';
    return '<'+tag+'>'+read(css||js)+'</'+tag+'>';
  }
);
const target='build/Dotchin.html';
if(process.argv.includes('--check')){
  assert.ok(standalone===read(target),'Standalone build is stale. Run node Dotchin/build.cjs');
  console.log('PASS: standalone HTML matches its sources');
}else writeFileSync(join(__dirname,target),standalone);
