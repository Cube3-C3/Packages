'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '../..');
const laws = require('../../Fis_data/physi_formulas.catalog.json').formulas;
const usages = require('../../Fis_data/usages.json').usages;
const html = require('node:fs').readFileSync(path.join(root,'Projection/index.html'),'utf8');
const end='return Object.freeze({registryFrom,normalize,compile,parts,render,settle});';
const ML=new Function(html.slice(html.indexOf('const MatchinML ='), html.indexOf(end)+end.length)+'\n})();return MatchinML;')();
const normalized = Object.fromEntries(laws.flatMap(law => [law.expression,...(law.forms?.variants||[]).flatMap(f=>f.lines)])
  .map(line=>[line,ML.normalize(line,true)]));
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
      const result = await page.evaluate(async normalized => {
        const {physics,Editor}=window.Mathin;
        const cat=physics.store.status==='ready'?physics.store.catalogue:await physics.store.load();
        if (!cat) throw Error(physics.store.error);
        const missing = cat.usages.filter(u=>!cat.lookupSymbol(u.symbol).some(r=>r.key===u.key));
        const failures = [];
        let total=0;
        for (const law of cat.physicalLaws) {
          for (const form of [{id:'source',lines:[law.expression]},...(law.forms?.variants||[])]) {
            for (const line of form.lines) {
              total++;
              const editor = new Editor({cache:false});
              try {
                const view=editor.dispatch({type:'INSERT',text:normalized[line],origin:'PASTE'});
                if (!view.complete||view.rejection||view.drafts.length||view.rollback||view.pending)
                  failures.push([law.law_id,form.id,view.rejection?.reason||'incomplete']);
              } catch(e) { failures.push([law.law_id,form.id,e.message]); }
            }
          }
        }
        return {count:cat.physicalLaws.length,roles:cat.usages.length,missing:missing.map(m=>m.key),
          reference:cat.source.revision,proof:cat.coefficientIndex.entries_count,total,failures};
      },normalized);
      console.log(entry, result.count, result.roles, result.proof, result.total, result.failures.length, result.failures.map(([id,form])=>id+'/'+form).join(' '));
      assert.deepEqual(errors,[]);
      assert.equal(result.reference,revision);
      assert.equal(result.count,laws.length);
      assert.equal(result.roles,Object.values(usages).flat().length);
      assert.deepEqual(result.missing,[]);
      assert.equal(result.total,laws.reduce((n,law)=>n+1+(law.forms?.variants||[]).flatMap(f=>f.lines).length,0));
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
