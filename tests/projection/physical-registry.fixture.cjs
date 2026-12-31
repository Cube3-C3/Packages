'use strict';
const {hydratePhysicalRegistry}=require('../../shared/physical_registry.cjs');
module.exports=hydratePhysicalRegistry(require('../../Fis_data/quants.json'),require('../../Fis_data/usage.json'),require('../../Projection/content-policy.json'),require('../../Fis_data/units.json'));
