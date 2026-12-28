'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const raw=require('../../Fis_data/physi_formulas.catalog.json');
const usages=require('./physical-registry.fixture.cjs').usage;
const {hydrateFormulaCatalog:decode}=require('../../shared/formula_catalog.cjs');
const expanded=decode(raw,usages);
assert.equal(raw.schema_version,'1.4.0');
assert.equal(raw.formulas.length,raw.formula_count);
assert.equal(expanded.formulas.length,172);
let count=0,variants=0,links=0;
for(const law of raw.formulas){
  variants+=(law.forms?.variants||[]).length;
  for(const form of [law,...(law.forms?.variants||[])])for(const c of form.components){
    assert.ok(!Object.hasOwn(c,'order'));
    if(c.usage_id){assert.ok(!Object.hasOwn(c,'ref_id'));links++;}
    else assert.ok(c.ref_id&&c.role);
    count++;
  }
}
assert.equal(count,1529);assert.equal(variants,231);assert.equal(links,1355);
assert.equal(decode(expanded,usages),expanded);
assert.throws(()=>decode(raw,{usages:{}}),/Invalid usage reference/);
for(const p of ['Projection/index.html','Matchin/editor-core.js','Matchin/build/Matchin.html']){
  const text=read(p),a=text.indexOf('// BEGIN FORMULA CATALOG CODEC'),b=text.indexOf('// END FORMULA CATALOG CODEC',a);
  assert.ok(a>=0&&b>a,p);
  const fn=text.slice(text.indexOf('\n',a)+1,b);
  const mirror=new Function(fn+'\nreturn hydrateFormulaCatalog;')();
  assert.deepEqual(mirror(raw,usages),expanded,p);
  assert.equal(mirror.toString().replace(/\s+/g,' '),decode.toString().replace(/\s+/g,' '),p+' codec drift');
}
// Exercise Projection's real records API on normalized and already expanded data.
const html=read('Projection/index.html'),start=html.indexOf('const ProjectionData = '),end=html.indexOf('\n</script>',start);
const D=new Function(html.slice(start,end)+'\nreturn ProjectionData;')();
assert.deepEqual(D.records({formulas:raw,usages}),D.records({formulas:expanded,usages}));
// Optional one-time migration proof against the actual parent revision.
if(process.argv.includes('--compare-base')){
  const legacy=JSON.parse(require('node:child_process').execFileSync('git',['show','ecf384c932c92a3174b8f591674a0bb986a356b0:Fis_data/physi_formulas.catalog.json'],{cwd:root,maxBuffer:4*1024*1024,encoding:'utf8'}));
  const previous=JSON.parse(require('node:child_process').execFileSync('git',['show','f5909f5868066d14e0a80797a6606b1156e62ebd:Fis_data/physi_formulas.catalog.json'],{cwd:root,maxBuffer:4*1024*1024,encoding:'utf8'}));
  assert.deepEqual(decode(previous,usages),{...legacy,schema_version:'1.3.0'});
  assert.equal(decode(legacy,usages),legacy);
}
console.log('PASS',count,'components,',variants,'variants,',links,'usage references; runtime mirrors and compatibility');
