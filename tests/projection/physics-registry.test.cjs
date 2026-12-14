'use strict';
const assert=require('node:assert/strict');
const {quantities}=require('../../Fis_data/physi_quant.json');
const {usages}=require('../../Fis_data/usages.json');
const {units}=require('../../Fis_data/units.json');
const {domains}=require('../../Fis_data/domains.json');
const entries=Object.values(quantities).flatMap(type=>Object.values(type).flat());
const byId=new Map(entries.map(q=>[q.id,q]));
assert.equal(entries.length,byId.size);
assert.deepEqual([...byId.keys()].sort(),Object.keys(usages).sort());
const scales=Object.values(units).flat();
assert.equal(scales.length,new Set(scales.map(u=>u.id)).size);
for(const [id,roles] of Object.entries(usages)){
  assert.ok(roles.length,id);
  for(const u of roles)for(const domain of u.domains)assert.ok(domains[domain],id+' '+domain);
}
for(const id of ['Q050','Q051','Q052','Q053','Q054','Q055','Q056','Q057','Q058','Q059','Q060','C010','C011']){
  assert.ok(units[byId.get(id).dimension].some(u=>u.factor===1),id);
}
assert.equal(byId.get('C010').coefficient_value.expression[1],'602214076000000000000000');
assert.equal(byId.get('C010').exact,true);
assert.equal(byId.get('C011').exact,false);
assert.equal(byId.get('C011').value,1/(4*Math.PI*byId.get('C006').value));
assert.deepEqual(units['[1]'].find(u=>u.symbol[0]==='%').roles,['efficiency','heat_engine_efficiency']);
assert.equal(byId.get('Q059').math_kind[0],'pseudovector');
assert.deepEqual(usages.Q058.map(u=>u.role),['turn_count','cycle_count']);
console.log('PASS',entries.length,'objects',scales.length,'units');
