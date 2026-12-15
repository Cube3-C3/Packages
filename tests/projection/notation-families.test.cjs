'use strict';
const assert=require('node:assert/strict');
const {usages,notation}=require('../../Fis_data/usages.json');
const {formulas}=require('../../Fis_data/physi_formulas.catalog.json');
const all=Object.entries(usages).flatMap(([qid,rows])=>rows.map(r=>({qid,...r})));
const ids=new Map(all.map(r=>[r.name_id,r]));
assert.equal(all.length,112);assert.equal(ids.size,112);
assert.equal(notation.schema_version,'2.0.0');assert.ok(!notation.families);
for(const [qid,rows] of Object.entries(usages)){
 assert.equal(new Set(rows.map(r=>r.symbol)).size,rows.length,qid);
 for(const r of rows){assert.ok(!r.index_tokens&&!r.notation_id);assert.ok(r.notation_kind);if(r.notation_kind==='compositional')assert.ok(!r.symbol.includes('_'),r.symbol);}
}
const components=formulas.flatMap(l=>[...l.components,...(l.forms?.variants||[]).flatMap(v=>v.components||[])]);
assert.equal(components.length,1337);
let links=0,contexts=0;
for(const c of components)if(c.usage_id){const r=ids.get(c.usage_id);assert.ok(r,c.usage_id);assert.equal(r.qid,c.ref_id);if(r.role!==c.role)assert.ok(c.context_name,c.role);if(c.context_name)contexts++;links++;}
assert.equal(links,1163);
assert.deepEqual(usages.Q005.map(r=>r.symbol),['v','u']);assert.equal(usages.Q052.length,1);assert.equal(usages.Q058.length,1);
assert.notEqual(usages.Q001[0].name_id,usages.Q050[0].name_id);
assert.ok(usages.C005[0].aliases.includes('k_B'));assert.ok(usages.C006[0].aliases.includes('ε_0'));
assert.equal(usages.Q005[0].domain_min_grade.oscillations_and_waves,9);
console.log('PASS',all.length,'notations,',components.length,'components,',links,'explicit links,',contexts,'local annotations');
