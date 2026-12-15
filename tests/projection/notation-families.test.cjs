'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {usages,notation}=require('../../Fis_data/usages.json');
const {formulas}=require('../../Fis_data/physi_formulas.catalog.json');
const html=fs.readFileSync(path.resolve(__dirname,'../../Projection/index.html'),'utf8');
const families=new Map(notation.families.map(f=>[f.id,f]));
const roles=new Map(Object.entries(usages).flatMap(([qid,rows])=>rows.map(r=>[r.name_id,{qid,...r}])));
assert.equal(families.size,112);
assert.equal(roles.size,190);
const norm=s=>s.replace(/[₀-₉]+/gu,x=>'_'+[...x].map(c=>'₀₁₂₃₄₅₆₇₈₉'.indexOf(c)).join(''));
for(const r of roles.values()){
 const f=families.get(r.notation_id);assert.ok(f,r.name_id);assert.equal(f.quantity_id,r.qid);
 if(f.kind==='fixed'){assert.ok(f.spellings.includes(r.symbol));assert.equal(r.index_tokens.length,0);}
 else assert.equal(norm(r.symbol),f.base_symbol+(r.index_tokens.length?'_'+r.index_tokens.join(','):''));
 for(const i of r.index_tokens)assert.ok(notation.index_semantics[i]||/^[1-9][0-9]*$/.test(i),i);
}
const components=formulas.flatMap(l=>[...l.components,...(l.forms?.variants||[]).flatMap(v=>v.components||[])]);
assert.equal(components.length,1337);
let links=0;
for(const c of components)if(c.usage_id){const r=roles.get(c.usage_id);assert.ok(r,c.usage_id);assert.equal(r.qid,c.ref_id);assert.equal(r.role,c.role);links++;}
assert.equal(links,1163);
const choose=new Function(html.slice(html.indexOf('function notationChoices('),html.indexOf('function quantityRoleChoices('))+'return notationChoices;')();
for(const rows of Object.values(usages))for(const grade of [5,6,7,8,9,10,11,'all']){
 const visible=rows.filter(r=>grade==='all'||r.min_grade!==null&&r.min_grade<=grade+1);
 const choices=choose(visible);assert.equal(choices.length,new Set(visible.map(r=>r.notation_id)).size);
 for(const r of visible){const picked=choose(visible,r.name_id);assert.ok(picked.includes(r));assert.equal(picked.length,choices.length);}
}
assert.equal(choose(usages.Q005).length,2);
assert.equal(choose(usages.Q005,'S154')[0].name_id,'S154');
assert.equal(choose(usages.Q005)[0].symbol,'v');
assert.equal(choose(usages.Q052).length,1);
assert.notEqual(usages.Q001[0].notation_id,usages.Q050[0].notation_id);
assert.equal(usages.C006[0].notation_id,usages.C006[1].notation_id);
assert.equal(choose(usages.C005).length,1);
console.log('PASS',families.size,'notation families,',roles.size,'roles,',components.length,'components,',links,'explicit links');
