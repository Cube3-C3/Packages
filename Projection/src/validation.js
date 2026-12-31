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
    (row.source==='resources'?!/^https?:$/.test(new URL(r.url).protocol):!['definition','property','criterion','axiom'].includes(r.kind)))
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
  if(scene.kind==='angle_pairs'){
   if(!Array.isArray(scene.view_box)||scene.view_box.length!==4||!scene.view_box.every(Number.isFinite)||scene.view_box[2]<=0||scene.view_box[3]<=0)fail('view_box');
   if(!Object.hasOwn(scene.configurations,scene.default_configuration))fail(scene.default_configuration);
   const models=new Map();
   for(const [id,cfg] of Object.entries(scene.configurations)){
    if(!cfg.points||!Array.isArray(cfg.lines)||!Array.isArray(cfg.angles)||!cfg.lines.length||!cfg.angles.length)fail(id);
    for(const [v,xy] of Object.entries(cfg.points))if(!Array.isArray(xy)||xy.length!==2||!xy.every(Number.isFinite))fail(v);
    const lines=new Map(),angles=new Map(),labels=new Set();
    function readPoints(o,n,registry){
     if(!o.id||registry.has(o.id)||!o.label||!Array.isArray(o.points)||o.points.length!==n||
      o.points.some(v=>!Object.hasOwn(cfg.points,v))||new Set(o.points).size!==n)fail(o.id);
     return o.points.map(v=>cfg.points[v]);
    }
    for(const line of cfg.lines){
     const [a,b]=readPoints(line,2,lines),dx=b[0]-a[0],dy=b[1]-a[1];
     if(!Math.hypot(dx,dy))fail(line.id);
     lines.set(line.id,{a,dx,dy});
    }
    if(cfg.parallel){
     const [a,b]=cfg.parallel.map(k=>lines.get(k));
     if(cfg.parallel.length!==2||!a||!b||a===b||Math.abs(a.dx*b.dy-a.dy*b.dx)>1e-8||
      Math.abs(a.dx*(b.a[1]-a.a[1])-a.dy*(b.a[0]-a.a[0]))<1e-8)fail(id);
    }
    for(const angle of cfg.angles){
     const [a,v,b]=readPoints(angle,3,angles),u=[a[0]-v[0],a[1]-v[1]],w=[b[0]-v[0],b[1]-v[1]];
     const length=Math.hypot(...u)*Math.hypot(...w);
     const measure=Math.acos(Math.max(-1,Math.min(1,(u[0]*w[0]+u[1]*w[1])/length)));
     if(!Number.isFinite(measure)||measure<=1e-8||measure>=Math.PI-1e-8||labels.has(angle.label))fail(angle.id);
     // Each angle's two rays must lie on distinct lines of the configuration.
     function rayLines(p){return [...lines].filter(([,l])=>[p,v].every(q=>Math.abs(l.dx*(q[1]-l.a[1])-l.dy*(q[0]-l.a[0]))<1e-8)).map(([k])=>k)}
     const x=rayLines(a),y=rayLines(b);
     if(!x.length||!y.length||!x.some(k=>y.some(j=>j!==k)))fail(angle.id);
     angles.set(angle.id,measure);labels.add(angle.label);
    }
    models.set(id,angles);
   }
   return rule=>{
    const model=models.get(rule.configuration),seen=new Set();
    if(!model||!['equal','supplementary'].includes(rule.relation)||!Array.isArray(rule.pairs)||!rule.pairs.length)fail(rule.id);
    for(const pair of rule.pairs){
     if(!Array.isArray(pair)||pair.length!==2||pair[0]===pair[1]||pair.some(id=>!model.has(id)))fail(rule.id);
     const key=[...pair].sort().join('|'),[a,b]=pair.map(id=>model.get(id));
     if(seen.has(key)||Math.abs(rule.relation==='equal'?a-b:a+b-Math.PI)>1e-8)fail(rule.id);
     seen.add(key);
    }
   };
  }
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
  const diagram=p.scene?.kind==='diagram';
  const checkGeometry=p.scene&&!diagram?geometryResolver(p.scene,p.id):null;
  const members=new Set();
  for(const g of p.groups){
   if(!Array.isArray(g.rules)||!g.rules.length)throw Error('Empty group: '+p.id);
   for(const ref of g.rules){
    const key=ref.source+':'+ref.id,member=index.get(key);
    // Lists and generic static series share the member projection. Structural blocks
    // are elements, not laws; quantity cards still belong to their separate shelf.
    const supported=member?.level==='law'||member?.level==='element'&&member.source==='blocks';
    if(!supported||checkGeometry&&ref.source!=='geometry')throw Error(p.id+' → '+key);
    if(diagram){
     const valid=(id,n)=>typeof id==='string'&&id.length===n&&new Set(id).size===n&&[...id].every(k=>{
      const xy=g.points?.[k];return Array.isArray(xy)&&xy.length===2&&xy.every(Number.isFinite);
     });
     if(ref.source!=='statements'||!member.raw.expression||!Array.isArray(ref.marks)||
      (ref.circle!=null&&!valid(ref.circle,2))||
      (ref.fill!=null&&(ref.fill==='disk'?!ref.circle:typeof ref.fill!=='string'||ref.fill.length<3||!valid(ref.fill,ref.fill.length)))||
      (ref.labels!=null&&(!Array.isArray(ref.labels)||!ref.labels.every(l=>Array.isArray(l)&&l.length===3&&Number.isFinite(l[0])&&Number.isFinite(l[1])&&typeof l[2]==='string')))||
      !ref.marks.every(k=>valid(k,1)||valid(k,2)||valid(k,3)||k.startsWith('~')&&valid(k.slice(1),3))||
      ![...g.edges,...g.circles].every(k=>valid(k,2)&&g.points[k[0]].some((v,i)=>v!==g.points[k[1]][i])))
      throw Error('Invalid diagram '+p.id+' → '+key);
    }
    if(checkGeometry)checkGeometry(member.raw);
    members.add(ref.id);
   }
  }
  for(const id of p.preview||[])if(!members.has(id))throw Error('Missing preview: '+p.id+' → '+id);
 }
 const collections=contexts.study_collections??[],collectionIds=new Set();
 if(!Array.isArray(collections))throw Error('Invalid study collections');
 for(const c of collections){
  if(typeof c.id!=='string'||!c.id.trim()||collectionIds.has(c.id)||!Array.isArray(c.name)||
   c.name.length!==2||!c.name.every(n=>typeof n==='string'&&n.trim())||!Array.isArray(c.description)||
   c.description.length!==2||!c.description.every(n=>typeof n==='string'&&n.trim())||
   !Array.isArray(c.studies)||!c.studies.length||new Set(c.studies).size!==c.studies.length||
   c.studies.some(id=>typeof id!=='string'||!id.trim())||
   c.feed_priority!=null&&!Number.isFinite(c.feed_priority))throw Error('Invalid study collection: '+c.id);
  collectionIds.add(c.id);
 }
 for(const [a,b] of contexts.links||[])for(const [from,to] of [[a,b],[b,a]]){
  if(!index.has(to))throw Error('Missing link: '+to);
  if(!edges.has(from))edges.set(from,new Set());
  edges.get(from).add(index.get(to));
 }
 return edges;
}
