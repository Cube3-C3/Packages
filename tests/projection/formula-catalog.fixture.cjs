'use strict';
const {hydrateFormulaCatalog}=require('../../Fis_runtime/formula_catalog.cjs');
module.exports=hydrateFormulaCatalog(require('../../Fis_data/physi_formulas.catalog.json'),require('../../Fis_data/usages.json'));
