'use strict';
const codec=require('../../shared/law_registry.cjs');
const {usage,quants}=require('./physical-registry.fixture.cjs');
const policy=require('../../Projection/content-policy.json'),domains=require('../../Fis_data/domains.json');
const raw=require('../../Fis_data/formulas.json');
const formulas=codec.expandLawFormulas(raw,usage,domains,quants,policy);
const transformations=codec.expandMathLaws(require('../../math_data/transforms.json'),policy,'transforms');
const inference=codec.expandMathLaws(require('../../math_data/inference.json'),policy,'inference');
module.exports={formulas,transformations,inference,raw,policy,domains,usage,quants};
