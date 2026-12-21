let neighbors=new Map();
function validateContent(records,contexts){
 const index=new Map(),edges=new Map();
 for(const row of records){
  if(index.has(row.key))throw Error('Duplicate: '+row.key);
  if(row.source==='quantities'&&!row.usages.length)throw Error('Missing usage: '+row.key);
  index.set(row.key,row);
  if(['resources','statements'].includes(row.source)){
   const r=row.raw;
   if(!r.name||!r.domain||!r.description||!['physics','mathematics'].includes(r.subject)||
    (row.source==='resources'?!/^https?:$/.test(new URL(r.url).protocol):!['definition','property','criterion'].includes(r.kind)))
    throw Error('Invalid content: '+row.key);
  }
 }
 for(const row of records.filter(r=>r.source==='transformations'&&Object.hasOwn(r.raw,'presentation_alias_of'))){
  const target=index.get('transformations:'+row.raw.presentation_alias_of);
  const a=String(row.raw.rewrite||'').split('⇔').map(s=>s.trim()),b=String(target?.raw.rewrite||'').split('⇔').map(s=>s.trim());
  if(!target||target===row||target.raw.presentation_alias_of||a.length!==2||b.length!==2||a[0]!==b[1]||a[1]!==b[0]||row.raw.conditions!==target.raw.conditions||row.raw.family!==target.raw.family)
   throw Error('Invalid presentation alias: '+row.key);
 }
 for(const source of ['statements','resources','geometry_rules']){
  for(const item of contexts[source]||[])if(!item.id)throw Error('Missing ID: '+source);
 }
 for(const law of records.filter(r=>r.source==='formulas')){
  const ids=new Set(),profile=law.raw.school_presentation,forms=law.raw.forms;
  for(const form of formsFor(law)){
   if(typeof form.id!=='string'||!form.id.trim()||ids.has(form.id))throw Error('Invalid form ID: '+law.key+' → '+form.id);
   ids.add(form.id);
   for(const c of form.components||[]){
    if(!index.has('quantities:'+c.ref_id))throw Error(law.key+' → '+c.ref_id);
   }
   for(const id of form.derived_from||[])if(!index.has('formulas:'+id))throw Error(law.key+' → '+id);
  }
  function requireForm(id){
   if(!ids.has(id))throw Error('Unknown form: '+law.key+' → '+id);
  }
  for(const id of [profile?.scalar_form,profile?.vector_form,profile?.extended_form,forms?.default]){
   if(id!=null)requireForm(id);
  }
  for(const id of Object.values(forms?.views||{}))requireForm(id);
  for(const stage of profile?.stages||[])requireForm(stage.form);
 }
 function geometryResolver(scene,postId){
  function fail(id){throw Error('Invalid geometry: '+postId+' → '+id)}
  const vertices=new Set(),objects=new Map();
  for(const v of scene.vertices){
   if(!v.id||vertices.has(v.id))fail(v.id);
   vertices.add(v.id);
  }
  const points=[...vertices],triangles=scene.triangles||[points.slice(0,3),points.slice(3)];
  if(triangles.length!==2||new Set(triangles.flat()).size!==6)fail('triangles');
  for(const t of triangles)if(t.length!==3||t.some(v=>!vertices.has(v)))fail(t);
  for(const obj of scene.objects){
   const count=obj.kind==='angle'?3:obj.kind==='segment'?2:0;
   if(!obj.id||objects.has(obj.id)||!count||obj.points.length!==count||obj.points.some(v=>!vertices.has(v)))fail(obj.id);
   objects.set(obj.id,obj);
  }
  if(!Object.hasOwn(scene.configurations,scene.default_configuration))fail(scene.default_configuration);
  for(const cfg of Object.values(scene.configurations)){
   for(const v of vertices){
    const xy=cfg.points[v];
    if(!Array.isArray(xy)||xy.length!==2||!xy.every(Number.isFinite))fail(v);
   }
   for(const id of cfg.right_angles)if(objects.get(id)?.kind!=='angle')fail(id);
  }
  return rule=>{
   if(!Object.hasOwn(scene.configurations,rule.configuration)||!rule.givens?.length)fail(rule.id);
   for(const given of rule.givens){
    if(!given.objects?.length)fail(rule.id);
    for(const id of given.objects)if(!objects.has(id))fail(id);
   }
  };
 }
 const ids=new Set();
 for(const p of contexts.posts){
  if(!p.id||!p.groups?.length||ids.has(p.id))throw Error('Invalid post: '+p.id);
  ids.add(p.id);
  const checkGeometry=p.scene?geometryResolver(p.scene,p.id):null;
  const members=new Set();
  for(const g of p.groups){
   if(!Array.isArray(g.rules)||!g.rules.length)throw Error('Empty group: '+p.id);
   for(const ref of g.rules){
    const key=ref.source+':'+ref.id,member=index.get(key);
    // Lists and generic static series share the member projection. Structural blocks
    // are elements, not laws; quantity cards still belong to their separate shelf.
    const supported=member?.level==='law'||member?.level==='element'&&member.source==='blocks';
    if(!supported||checkGeometry&&ref.source!=='geometry')throw Error(p.id+' → '+key);
    if(checkGeometry)checkGeometry(member.raw);
    members.add(ref.id);
   }
  }
  for(const id of p.preview||[])if(!members.has(id))throw Error('Missing preview: '+p.id+' → '+id);
 }
 for(const [a,b] of contexts.links||[])for(const [from,to] of [[a,b],[b,a]]){
  if(!index.has(to))throw Error('Missing link: '+to);
  if(!edges.has(from))edges.set(from,new Set());
  edges.get(from).add(index.get(to));
 }
 return edges;
}
