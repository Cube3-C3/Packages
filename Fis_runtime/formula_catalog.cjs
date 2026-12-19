'use strict';
// Data decoder: keep this implementation identical in the standalone Projection and Matchin builds.
function hydrateFormulaCatalog(catalog, usageRegistry) {
  // Expanded catalogues (including 1.2 and earlier) are idempotent.
  if (!catalog?.normalization) return catalog;
  const {normalization: policy, ...expanded} = catalog;
  const references = catalog.schema_version === '1.4.0';
  if ((!references && catalog.schema_version !== '1.3.0') ||
      (references && policy.form_expression !== 'direct_source_reference') ||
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
  // One concrete source owns a block input. A reference never inherits its
  // components, conditions, grade, history or context. References are direct
  // and may neither override a local expression nor form a chain.
  const sourceExpressions = new Map(), lawIds = new Set();
  for (const law of catalog.formulas) {
    if (!law.law_id || lawIds.has(law.law_id)) throw Error('Duplicate or missing law ID: '+law.law_id);
    lawIds.add(law.law_id);
    if (!Object.hasOwn(law,'expression_ref') && typeof law.expression === 'string' && law.expression.trim())
      sourceExpressions.set(law.law_id+'/source',law.expression);
  }
  const linesFor = (form, field, location) => {
    if (form.same_context===true && (field!=='lines'||form.expression_ref!==location.split('/')[0]+'/source'))
      throw Error('Invalid same-context alias: '+location);
    if (Object.hasOwn(form,'expression_ref')) {
      if (!references || Object.hasOwn(form,field) || !sourceExpressions.has(form.expression_ref))
        throw Error('Invalid expression reference: '+location);
      return [sourceExpressions.get(form.expression_ref)];
    }
    const lines = field === 'expression' ? [form.expression] : form.lines;
    if (!Array.isArray(lines) || !lines.length || lines.some(s=>typeof s!=='string'||!s.trim()))
      throw Error('Missing expression: '+location);
    return lines;
  };
  expanded.formulas = catalog.formulas.map(law => {
    const out = {...law, expression:linesFor(law,'expression',law.law_id)[0], components:components(law.components, law.law_id)};
    if (!Object.hasOwn(law,'school_presentation')) out.school_presentation = {...policy.school_presentation};
    if (law.forms) {
      out.forms = {...law.forms};
      if (!Object.hasOwn(law.forms,'default')) out.forms.default = policy.form_default;
      if (Array.isArray(law.forms.variants)) out.forms.variants = law.forms.variants.map(v =>
        ({...v, lines:linesFor(v,'lines',law.law_id+'/'+v.id), components:components(v.components, law.law_id+'/'+v.id)}));
    }
    return out;
  });
  return expanded;
}
module.exports={hydrateFormulaCatalog};
