'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '../..');
const laws = require('./formula-catalog.fixture.cjs').formulas;
const usages = require('./physical-registry.fixture.cjs').usage.usages;
const revision = 'a'.repeat(40);

(async () => {
  const browser = await chromium.launch({executablePath: process.env.PROJECTION_CHROMIUM});
  try {
    for (const [width, entry] of [[390, 'index.html'], [1024, 'build/Matchin.html']]) {
      const page = await browser.newPage({viewport:{width,height:840}});
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      const local = 'https://matchin.test/';
      const remote = 'https://raw.githubusercontent.com/Cube3-C3/Packages/' + revision + '/';
      await page.route('**/*', route => {
        const url = route.request().url();
        const base = [local,remote].find(prefix => url.startsWith(prefix));
        if (!base) return route.abort();
        const file = url.slice(base.length).split('?')[0];
        return route.fulfill({ path: path.join(root,file), headers: {'Access-Control-Allow-Origin':'*'} });
      });
      await page.goto(local+'Matchin/'+entry+'?ref='+revision);
      const result = await page.evaluate(async () => {
        const {physics,equivalence}=window.Mathin;
        const cat=physics.store.status==='ready'?physics.store.catalogue:await physics.store.load();
        if (!cat) throw Error(physics.store.error);
        const missing = cat.usages.filter(u=>!cat.lookupSymbol(u.symbol).some(r=>r.key===u.key));
        const candidateIds=s=>cat.lookupSymbol(s).map(r=>r.quantity_id);
        if(candidateIds('v').join()!=='Q005'||candidateIds('v_0').join()!=='Q005'||candidateIds('v_2').join()!=='Q005')throw Error('Indexed velocity duplicated');
        if(!candidateIds('E').includes('Q001')||!candidateIds('E').includes('Q050'))throw Error('Ambiguous quantities lost');
        if(candidateIds('N').includes('C010')||!candidateIds('N_A').includes('C010')||candidateIds('ε_r').includes('C006')||!candidateIds('ε_0').includes('C006')||!candidateIds('k_B').includes('C005'))throw Error('Fixed notation mismatch');
        const failures = [];
        let total=0, vectors=0, deltas=0;
        const normalize=s=>s.replace(/^vec\((.*)\)$/,'$1').replace(/_+$/,'').replace(/[\[\]]/g,'');
        for (const law of cat.physicalLaws) {
          for (const form of [{id:'source',lines:[law.expression]},...(law.forms?.variants||[])]) {
            const parsed=physics.readPhysicalForm(law.law_id,form.id);
            if(!parsed.components?.length || parsed.trees.length!==form.lines.length ||
               parsed.trees.some(tree=>!['collection','relation'].includes(tree?.kind)) ||
               (Number(law.law_id.slice(1))>48&&!parsed.applicability) ||
               (form.conditions&&parsed.form.conditions!==form.conditions))failures.push([law.law_id,form.id]);
            const symbols=[];
            function inspect(node){
              if(node.kind==='function'){
                if(node.children[0].value==='vec')vectors++;
                if(node.children[0].value==='delta')deltas++;
              }
              if(node.kind==='variable'){
                const [base,index]=node.children;
                // A registered differential operator is not a physical component.
                if(base.value!==law.differential_operator||index)symbols.push(base.value+(index?'_'+index.items.map(i=>i.value).join(','):''));
              }else node.children?.forEach(inspect);
            }
            parsed.trees.forEach(inspect);
            const expected=parsed.components.map(c=>normalize(c.symbol));
            // The common LHS of a conjunction has one entry in the catalogue.
            const actual=parsed.trees.some(t=>t.kind==='collection')?[...new Set(symbols)]:symbols;
            if(actual.join('|')!==expected.join('|'))failures.push([law.law_id,form.id,'variable or index']);
            total+=parsed.trees.length;
          }
        }
        const attempts=[];
        // A candidate expression belongs to the test, not to the source catalogue.
        for(const [id,form,line] of [['P066','mass','m=ρ V'],['P090','work','A=q U'],['P096','ohmic',null],['P102','period','T=1/ν'],['P104','wavelength','λ=v T']]){
          const law=cat.physicalLaws.find(l=>l.law_id===id);
          if(!law)continue;
          const fixture=line?{...cat,physicalLaws:[{...law,forms:{variants:[{id:form,lines:[line]}]}}]}:cat;
          const source=physics.readPhysicalForm(id,'source',cat).trees[0];
          const candidate=physics.readPhysicalForm(id,form,fixture).trees[0];
          const verdict=equivalence.evaluate(source,candidate);
          attempts.push([id,form,verdict.accepted,verdict.method]);
        }
        return {count:cat.physicalLaws.length,roles:cat.usages.length,missing:missing.map(m=>m.key),
          reference:cat.source.revision,proof:cat.coefficientIndex.entries_count,total,failures,attempts,vectors,deltas};
      });
      console.log(entry, result.count, result.roles, result.proof, result.total, result.failures.length, result.failures.map(([id,form])=>id+'/'+form).join(' '));
      console.log(result.attempts);
      assert.equal(result.vectors,93);
      assert.equal(result.deltas,65);
      assert.deepEqual(result.attempts.filter(x=>x[2]).map(x=>x[0]),['P066','P090','P102']);
      assert.deepEqual(result.failures,[]);
      assert.deepEqual(errors,[]);
      assert.equal(result.reference,revision);
      assert.equal(result.count,laws.length);
      assert.equal(result.roles,Object.values(usages).flat().length);
      assert.equal(result.roles,116);
      assert.deepEqual(result.missing,[]);
      assert.equal(result.total,laws.reduce((n,law)=>n+1+(law.forms?.variants||[]).flatMap(f=>f.lines).length,0));
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
