const formsFor=row=>row.source==='formulas'?[{
 id:'source',name:['Source','Исходная'],notation:'source',representation:row.raw.components?.[0]?.representation,
 lines:[row.raw.expression],components:row.raw.components,
 min_grade:Object.hasOwn(row.raw,'source_min_grade')?row.raw.source_min_grade:row.raw.min_grade
},...(row.raw.forms?.variants||[])]:[];
// Physical laws have one deterministic presentation per educational profile.
// Form eligibility uses the current class, not the next-class feed horizon.
function schoolFormId(row,grade=filter.grade||'all'){
 if(row.source!=='formulas')return null;
 const p=row.raw.school_presentation;
 const policy=ProjectionContentPolicy.law_forms;
 // Only the explicit presentation profile unlocks advanced primary forms.
 const advanced=grade==='all'||Number(grade)===12;
 if(filter.contentView==='scalar'){
  // A scalar stage can generalize a special case (work at an arbitrary angle).
  const stages=(p?.stages||[]).filter(s=>Number.isInteger(s.min_grade)&&(grade==='all'||s.min_grade<=Number(grade)))
   .sort((a,b)=>b.min_grade-a.min_grade);
  const forms=formsFor(row);
  for(const id of [stages[0]?.form,p?.scalar_form,row.raw.forms?.views?.scalar]){
   if(!id)continue;
   const form=forms.find(f=>f.id===id);
   if(!form||form.representation==='vector'||form.components?.some(c=>c.representation==='vector'))continue;
   if(grade!=='all'&&Number.isInteger(form.min_grade)&&form.min_grade>Number(grade))continue;
   if(!advanced&&id!==p?.scalar_form&&id!==stages[0]?.form&&!Number.isInteger(form.min_grade))continue;
   return id;
  }
  // No registered scalar alternative. Keep the original operation intact.
 }
 if(!p)return policy.default_without_profile;
 for(const mode of advanced?policy.all_order:policy.school_order){
  if(mode==='vector'&&!advanced&&!(Number.isInteger(p.vector_min_grade)&&Number(grade)>=p.vector_min_grade))continue;
  if(mode==='stage'){
   const eligible=(p.stages||[]).filter(s=>Number.isInteger(s.min_grade)&&s.min_grade<=Number(grade));
   if(eligible.length)return eligible.sort((a,b)=>b.min_grade-a.min_grade)[0].form;
   continue;
  }
  const id=p[mode+'_form'];if(id)return id;
 }
 return p.scalar_form;
}
// Only an explicitly bound form can be opened from an alternative or reverse link.
// The next-grade preview grants the default presentation alone.
function availableForms(row,grade=filter.grade||'all'){
 const id=schoolFormId(row,grade),forms=formsFor(row),primary=forms.find(f=>f.id===id);
 if(!primary)return [];
 const variants=forms.filter(f=>f.id!==id&&f.components?.length&&
  (grade==='all'||Number.isInteger(f.min_grade)&&f.min_grade<=Number(grade)));
 return [primary,...variants];
}
// Hide redundant spelling aliases in the alternative list only. The actual
// forms remain addressable from external links and the reverse index.
function distinctFormAlternatives(row,current){
 const choices=availableForms(row),key=f=>f.same_context?f.expression_ref:f.id==='source'?row.id+'/source':f.id;
 const seen=new Set(current?[key(current)]:[]),result=[];
 // Prefer the named alias over an unlabeled source without reordering others.
 const aliases=new Set(choices.filter(x=>x.same_context).map(key));
 for(const f of choices){
  const k=key(f);if(seen.has(k)||f.id==='source'&&aliases.has(k))continue;
  seen.add(k);result.push(f);
 }
 return result;
}
function activeForm(row,post=false,preferred=null){
 if(post&&preferred?.id){
  const forms=availableForms(row);
  return forms.find(f=>f.id===preferred.id)||forms[0];
 }
 const id=schoolFormId(row);
 return formsFor(row).find(f=>f.id===id);
}
function presentationText(row,field,form=activeForm(row)){
 const p=row.raw.school_presentation;
 if(p&&form){
  const mode=p.extended_form===form.id?'extended':p.vector_form===form.id?'vector':p.scalar_form===form.id?'scalar':null;
  if(mode){
   if(field==='name'&&p[mode+'_name'])return p[mode+'_name'];
   if(p[mode+'_text']?.[field])return p[mode+'_text'][field];
  }
 }
 return row.raw[field];
}
function matchesContentView(row){
 if(row.source==='formulas')return !!activeForm(row);
 if(filter.contentView==='scalar'&&row.source==='quantities')return feedUsages(row).length>0;
 return true;
}
// Display-only contraction of a conjunction with an identical left operand.
function equalityChain(line){
 const atoms=splitTopLogic(stripOuterGroup(line),'∧');
 if(atoms.length<2)return null;
 const pairs=atoms.map(atom=>splitTopLogic(stripOuterGroup(atom),'='));
 if(pairs.some(p=>p.length!==2||p.some(side=>!side.trim()||splitTopLogic(stripOuterGroup(side),'∧∨<>≤≥≠⇒⇔').length!==1)))return null;
 const first=MatchinML.normalize(stripOuterGroup(pairs[0][0]),true);
 if(!pairs.every(p=>MatchinML.normalize(stripOuterGroup(p[0]),true)===first))return null;
 // Keep the original relation and its AST; only project each operand separately.
 return [pairs[0][0],...pairs.map(p=>p[1])];
}
// The fifth-grade view makes implicit products visible without changing source or AST.
function renderPhysicalLine(line,showImplicitProducts=false){
 const chain=equalityChain(line);
 const draw=part=>MatchinML.render(part,registry,{physics:true,symbolic:true,showImplicitProducts});
 if(!chain)return draw(line);
 const group=make('span',null,'display-equality-chain');group.setAttribute('aria-label',chain.join(' = '));
 chain.forEach((part,i)=>{
  if(i)group.append(make('span','=','chain-equals'));
  group.append(draw(part));
 });
 return group;
}
function renderFormula(row,zone,form,post){
 if(!form)return;const lines=form.lines;
 const group=make('div',null,'formula-lines');
 try{
  for(const line of lines)group.append(renderPhysicalLine(line,String(filter.grade)==='5'));
 }catch(error){
  zone.append(make('p',t('Ошибка блочного ввода','Block input error'),'caption'));
  zone.title=error.message;
  return;
 }
 zone.append(group);
 if(post)bindFormulaComponents(row,zone,form);
}


const label=(s)=>D.pick(s,state.lang);const notationName=(s)=>D.usageName(s,state.lang);const familyNames=()=>ProjectionContentPolicy.labels.families_ru;
const familyName=k=>state.lang==='ru'?(familyNames()[k]||k):k?.replaceAll('_',' ');
