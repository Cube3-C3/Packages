// Exercise the coefficient layer alone with the registry's declared bindings.
// The browser suite tests actual role resolution, dimensions and history.
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
globalThis.location={search:'',protocol:'file:'};
globalThis.self=globalThis;
const html=fs.readFileSync(require('node:path').join(__dirname,'../Matchin/build/Matchin.html'),'utf8');
const scripts=[...html.matchAll(/<script data-proof-runtime>([\s\S]*?)<\/script>/g)];
for(const script of scripts.slice(0,-1))vm.runInThisContext(script[1]);
vm.runInThisContext(scripts.at(-1)[1].replace('const defaultCatalogue =','globalThis.physicsStore=physics; const defaultCatalogue =')
  .replace('formulas:createMatchinFormulaChecks','formulas:globalThis.checker=createMatchinFormulaChecks'));
(async()=>{
  await physicsStore.store.load();
  const catalogue=physicsStore.store.catalogue;
  let count=0;
  for(const law of catalogue.physicalLaws)for(const form of [law,...(law.forms?.variants||[])]){
    const id=form.id||'source';
    const {trees,components}=physicsStore.readPhysicalForm(law.law_id,id);
    for(const [index,tree] of trees.entries()){
      const label=law.law_id+'/'+id+(trees.length>1?'#'+(index+1):'');
      const rows=components.filter(c=>!c.line||c.line===index+1).map(c=>({
        symbol:c.symbol,kind:'variable',context:{domains:[law.domain]},
        selection:{quantity_id:c.ref_id,name_id:c.usage_id}
      }));
      const valid=checker.check(tree,rows,catalogue);
      assert.ok(valid?.matches.some(ids=>ids.includes(label)),label);
      const changed=structuredClone(tree);
      const equation=changed.kind==='collection'?changed.children[0]:changed;
      const rhs=equation.children[1];
      // Scaling zero would leave the statement unchanged.
      const op=JSON.stringify(rhs).includes('"value":"0"')?'+':'*';
      equation.children[1]={kind:'binod',operator:op,children:[{kind:'integer',value:'37'},rhs]};
      assert.equal(checker.check(changed,rows,catalogue)?.ok,false,label);
      count++;
    }
  }
  assert.ok(count>=413);
  console.log('PASS',catalogue.physicalLaws.length,'laws,',count,'lines and',count,'mutations');
})().catch(error=>{console.error(error);process.exitCode=1;});
