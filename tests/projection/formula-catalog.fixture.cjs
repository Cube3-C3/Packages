'use strict';
const {hydrateFormulaCatalog}=require('../../shared/formula_catalog.cjs');
const {formulas,usage}=require('./law-registry.fixture.cjs');
module.exports=hydrateFormulaCatalog(formulas,usage);
