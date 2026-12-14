'use strict';
// Bind the external registry for isolated source chunks evaluated with new Function.
const policy=require('../../Projection/content-policy.json');
globalThis.ProjectionContentPolicy=policy;
module.exports=policy;
