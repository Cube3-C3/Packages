'use strict';
const fs = require('node:fs');
const path = require('node:path');
const scenes = require('./build-scenes.cjs');

function build() {
  const read = name => fs.readFileSync(path.join(__dirname, 'src', name), 'utf8');
  return read('index.template.html').replace(/\{\{([\w.-]+)\}\}/g, (_, name) => {
    if (name === 'scenes') return scenes;
    const source = ['education-profile.js','class-weight.js'].includes(name)
      ? fs.readFileSync(path.join(__dirname,'../shared',name),'utf8') : read(name);
    if (/<\/script/i.test(source)) throw Error('Unexpected script boundary in ' + name);
    return source;
  });
}

function run() {
  const file = path.join(__dirname, 'index.html');
  const html = build();
  if (process.argv.includes('--check')) {
    if (fs.readFileSync(file, 'utf8') !== html) throw Error('Run node Projection/build.cjs');
    console.log('PASS Projection/index.html matches source and scenes');
  } else {
    fs.writeFileSync(file, html);
  }
}
module.exports = {build, run};
if (require.main === module) run();
