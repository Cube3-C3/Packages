'use strict';
const {hydrateFormulaCatalog}=require('../../shared/formula_catalog.cjs');
module.exports=hydrateFormulaCatalog(require('../../Fis_data/physi_formulas.catalog.json'),require('./physical-registry.fixture.cjs').usage);
