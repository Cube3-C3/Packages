'use strict';
// Data decoder: keep this implementation identical in the standalone Projection and Matchin builds.
function hydrateFormulaCatalog(catalog, usageRegistry) {
  // 1.2 and earlier are already expanded; a hydrated 1.3 catalogue is idempotent.
  if (!catalog?.normalization) return catalog;
  const {normalization: policy, ...expanded} = catalog;
  if (catalog.schema_version !== '1.3.0' ||
      policy.component_order !== 'array_index_1' || policy.component_ref !== 'usage_id' ||
      policy.component_role !== 'usage_id_unless_explicit' || policy.form_default !== 'source' ||
      !policy.school_presentation || !Array.isArray(catalog.formulas) ||
      !usageRegistry?.usages) throw Error('Unsupported or incomplete normalized formula catalogue');
  const index = new Map();
  for (const [qid, rows] of Object.entries(usageRegistry.usages)) {
    for (const u of rows) {
      if (!u.name_id || index.has(u.name_id)) throw Error('Duplicate or missing usage ID: '+u.name_id);
      index.set(u.name_id, {qid, role:u.role});
    }
  }
  const components = (items, location) => {
    if (!Array.isArray(items)) throw Error('Missing components: '+location);
    return items.map((c, i) => {
      const out = {...c, order:c.order ?? i+1};
      if (out.order !== i+1) throw Error('Invalid component order: '+location);
      if (c.usage_id) {
        const u = index.get(c.usage_id);
        if (!u || (c.ref_id != null && c.ref_id !== u.qid))
          throw Error('Invalid usage reference: '+location+'/'+c.usage_id);
        out.ref_id = u.qid;
        if (!Object.hasOwn(c,'role')) out.role = u.role;
      }
      if (!out.ref_id || !out.role) throw Error('Missing component identity: '+location);
      return out;
    });
  };
  expanded.formulas = catalog.formulas.map(law => {
    const out = {...law, components:components(law.components, law.law_id)};
    if (!Object.hasOwn(law,'school_presentation')) out.school_presentation = {...policy.school_presentation};
    if (law.forms) {
      out.forms = {...law.forms};
      if (!Object.hasOwn(law.forms,'default')) out.forms.default = policy.form_default;
      if (Array.isArray(law.forms.variants)) out.forms.variants = law.forms.variants.map(v =>
        ({...v, components:components(v.components, law.law_id+'/'+v.id)}));
    }
    return out;
  });
  return expanded;
}
module.exports={hydrateFormulaCatalog};
