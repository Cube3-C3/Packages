// Directed edges are derived solely from catalog components (law -> quantity).
let quantityIndex=new Map(),lawIndex=new Map(),reverseIndex=new Map();
function indexKnowledge(rows){
 const quantityIndex=new Map(rows.filter(r=>r.source==='quantities').map(r=>[r.id,r]));
 const lawIndex=new Map(rows.filter(r=>r.source==='formulas').map(r=>[r.key,r]));
 const reverseIndex=new Map();
 for(const law of lawIndex.values()){
  const byQuantity=new Map();
  for(const form of formsFor(law)){
   for(const c of form.components||[]){
    if(!quantityIndex.has(c.ref_id))continue;
    if(!byQuantity.has(c.ref_id))byQuantity.set(c.ref_id,new Map());
    const forms=byQuantity.get(c.ref_id);
    if(!forms.has(form.id))forms.set(form.id,[]);
    forms.get(form.id).push(c);
   }
  }
  for(const [id,forms] of byQuantity){
   if(!reverseIndex.has(id))reverseIndex.set(id,[]);
   reverseIndex.get(id).push({law,forms});
  }
 }
 return {quantityIndex,lawIndex,reverseIndex};
}
