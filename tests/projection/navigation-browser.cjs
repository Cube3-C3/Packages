'use strict';

// Run with Playwright and its Chromium, or set PROJECTION_CHROMIUM to a system binary.
// The HTML and all catalog requests are served from this checkout.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '../..');
const source = 'https://raw.githubusercontent.com/Cube3-C3/Packages/'+'a'.repeat(40)+'/';

async function openFeed(browser, width, reducedMotion) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  // Expose the private renderer only in this test document. The application
  // remains a standalone file with no debug interface in production.
  const sourceHtml = require('node:fs').readFileSync(path.join(root, 'Projection/index.html'),'utf8');
  const body = sourceHtml.replace('\nrefresh();\n})();', `
    window.rendererForTest = { availableForms, renderFormula, unitFor,
      quantities:()=>quantityIndex, laws:()=>lawIndex };
    refresh();
  })();`);
  await page.route('https://projection.test/', route =>
    route.fulfill({ body, contentType: 'text/html' }));
  await page.route('https://api.github.com/repos/Cube3-C3/Packages/commits/main',r=>r.fulfill({json:{sha:'a'.repeat(40)}}));
  await page.route(source + '**', route => route.fulfill({
    path: path.join(root, route.request().url().slice(source.length)),
    contentType: 'application/json',
    headers: { 'Access-Control-Allow-Origin': '*' }
  }));
  await page.goto('https://projection.test/');
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('12/12 JSON'));
  return { page, errors };
}

async function search(page, query) {
  if (!await page.isVisible('#search')) await page.click('#searchToggle');
  await page.fill('#search', query);await page.click('#applySearch');
}

async function checkFeedFilters(page) {
  const panel=page.locator('#settings'),feed=page.locator('#feed');
  await page.click('#menu');
  assert.equal(await panel.isVisible(),true);
  assert.equal(await page.locator('#topicBar #settings').count(),0);
  assert.equal(await panel.evaluate(el=>getComputedStyle(el).position),'static');
  assert.equal(await panel.evaluate(el=>getComputedStyle(el).width),await feed.evaluate(el=>getComputedStyle(el).width));
  const box=await panel.boundingBox(),viewport=page.viewportSize();
  assert.ok(box.x>=0&&box.x+box.width<=viewport.width);
  const columns=await page.locator('#filters').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
  assert.equal(columns,viewport.width<700?2:4);
  assert.equal(await page.locator('.source-status').isVisible(),false);
  assert.equal(await page.locator('#menu').getAttribute('aria-expanded'),'true');
  await page.locator('[data-filter-option="type:laws"]').click();
  assert.equal(await panel.isVisible(),true);
  assert.equal(await page.locator('[data-filter-option="type:elements"]').getAttribute('aria-pressed'),'false');
  await page.locator('[data-filter-option="type:laws"]').click();
  await page.evaluate(()=>window.scrollTo(0,1400));
  await page.waitForFunction(()=>document.querySelector('#settings').getBoundingClientRect().bottom<0);
  assert.equal(await panel.evaluate(el=>el.hidden),false);
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.click('#menu');
  assert.equal(await panel.isVisible(),false);
  assert.equal(await page.locator('#menu').getAttribute('aria-expanded'),'false');
}

async function checkCleanPresentation(page) {
  await search(page,'P022');
  const tile=page.locator('#feed [data-key="formulas:P022"]');
  assert.doesNotMatch(await tile.innerText(),/Авторство не установлено|Запись в реестре|P022/);
  await tile.locator('.knowledge-title').click();
  const post=page.locator('.post-layer .knowledge');
  assert.doesNotMatch(await post.innerText(),/Запись в реестре|Когерентная единица из формулы|P022/);
  assert.equal(await post.locator('a[href*="physi_formulas.catalog.json"]').count(),0);
  assert.ok(await post.locator('.formula-zone [data-component-link]').count()>0);
  await page.click('.post-back');
  await page.waitForSelector('.post-layer',{state:'hidden'});
}

async function checkCorpus(page) {
  const result = await page.evaluate(() => {
    const {laws, quantities, availableForms, renderFormula, unitFor} = window.rendererForTest;
    let count = 0;
    const missing = [];
    for (const law of laws().values()) {
      for (const form of availableForms(law, 'all')) {
        const zone = document.createElement('div');
        renderFormula(law, zone, form, true);
        count++;
        const links = [...zone.querySelectorAll('[data-component-link]')];
        for (const c of form.components) {
          if (!links.some(g => g.dataset.quantity === c.ref_id && (!c.usage_id || g.dataset.usage === c.usage_id)))
            missing.push([law.id,form.id,c.symbol]);
        }
      }
    }
    for (const q of quantities().values()) {
      if (q.subject !== 'physics') continue;
      const result = unitFor(q, q.usages[0].role);
      if (!result || result.error) missing.push([q.id, 'units']);
    }
    return {count, missing};
  });
  const { formulas } = require('./formula-catalog.fixture.cjs');
  const expected = formulas.reduce((n, law) => n + 1 + (law.forms?.variants?.length || 0), 0);
  assert.equal(result.count, expected);
  assert.deepEqual(result.missing, []);
}

async function checkVariants(page) {
  await search(page, 'Q022');
  await page.click('#quantityShelf [data-key="quantities:Q022"]');
  await page.click('.post-layer [data-law="formulas:P022"][data-form="particles"] .related-open');
  assert.equal(await page.locator('.post-layer details').count(),0);
  const post=page.locator('.post-layer .knowledge');
  await post.locator(':scope > .formula-zone [data-quantity="Q022"]').last().click();
  await page.waitForSelector('.post-layer [data-key="quantities:Q022"]');
  const reverse=page.locator('.post-layer [data-law="formulas:P022"]');
  assert.equal(await reverse.count(),1);
  assert.equal(await reverse.getAttribute('data-form'),'particles');
  await reverse.locator('.related-open').click();
  await post.locator(':scope > .formula-zone [data-quantity="C005"]').first().waitFor();
  await page.click('#contextToggle');
  await page.waitForSelector('.post-layer',{state:'hidden'});
}

async function checkResearchers(page) {
  await search(page, 'Ньютон');
  const result = page.locator('#researchers [data-person="newton"]');
  assert.equal(await result.count(), 1);
  await result.click();
  assert.match(await page.textContent('#authorHead h1'), /Ньютон/);
  await page.click('#backAuthor');

  await search(page, 'P005');
  await page.click('#feed [data-key="formulas:P005"] button.author-avatar');
  assert.match(await page.textContent('#authorHead h1'), /Ньютон/);
  await page.click('#backAuthor');

  await search(page, 'P022');
  const avatar = page.locator('#feed [data-key="formulas:P022"] .author-avatar');
  await avatar.click();
  assert.equal(await page.locator('#authorMenu .person-link').count(), 2);
  await page.keyboard.press('Escape');
  assert.equal(await avatar.getAttribute('aria-expanded'), 'false');
  await page.click('#feed [data-key="formulas:P022"] .knowledge-title');
  assert.equal(await page.locator('.post-layer .author-avatar,.post-layer .authors').count(),0);
  assert.ok(await page.locator('.post-layer .knowledge-title').isVisible());
  await page.click('.post-back');
  await page.waitForSelector('.post-layer', { state: 'hidden' });
  await avatar.click();
  await page.click('#authorMenu [data-person="mendeleev"]');
  assert.match(await page.textContent('#authorHead h1'), /Менделеев/);
  await page.click('#backAuthor');
}

async function checkQuantity(page) {
  await page.click('#contextToggle');
  await page.click('#contextSubjects [data-subject="arithmetic"]');
  assert.equal(await page.getAttribute('#contextSubjects [data-subject="arithmetic"]', 'aria-pressed'), 'false');
  await page.click('#gradeToggle');
  await page.click('[data-context-choice="grade:7"]');
  assert.match(await page.textContent('#gradeToggle'), /7 класс/);
  await page.click('#contextToggle');
  await search(page, 'Q008');
  const tile = page.locator('#quantityShelf [data-key="quantities:Q008"]');
  const usage = await tile.getAttribute('data-usage');
  await tile.hover();
  await page.waitForFunction(initial => document.querySelector('#quantityShelf [data-key="quantities:Q008"]').dataset.usage!==initial,usage);
  await page.mouse.move(1,1);
  for(let i=0;i<6 && await tile.getAttribute('data-usage')!=='S007';i++)await tile.press('ArrowDown');
  const cycle = [];
  for(let i=0;i<7;i++){
    cycle.push(await tile.getAttribute('data-usage'));
    await tile.press('ArrowDown');
  }
  assert.deepEqual(cycle,['S007','S009','S021','S022','S023','S202','S007']);
  const symbol = (await tile.getAttribute('aria-label')).split(' · ')[0];
  await tile.click();
  const selector = page.locator('.post-layer .quantity-selector');
  assert.equal(await selector.getAttribute('data-role'), symbol);
  const size = locator => locator.evaluate(el => getComputedStyle(el).fontSize);
  const roleSize = await size(selector.locator('.role-symbol'));
  const related = page.locator('.post-layer .related-law').first();
  const formulaSize = await size(related.locator('.formula').first());
  await related.locator('.related-open').click();
  assert.equal(await size(page.locator('.post-layer .knowledge>.formula-zone .formula').first()), formulaSize);
  await page.click('.post-back');
  await selector.waitFor();
  assert.equal(await selector.getAttribute('data-role'), symbol);
  const law = await related.elementHandle();
  const motion = await selector.evaluate(el => {
    const role = el.querySelector('.role-wheel');
    role.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true }));
    return {
      expected: !matchMedia('(prefers-reduced-motion: reduce)').matches,
      actual: !!role.querySelector('.role-symbol').getAnimations().length
    };
  });
  assert.equal(motion.actual, motion.expected);
  assert.equal(await selector.getAttribute('data-role'), 'R');
  assert.ok(await law.evaluate(el => el.isConnected));
  await selector.locator('[data-chain="role"]').press('Enter');
  const selected = selector.locator('.role-wheel .chain-option[aria-pressed=true]');
  assert.equal(await size(selected.locator('.option-symbol')), roleSize);
  await selected.click();
  assert.equal(await selector.getAttribute('data-expanded'), '');
  const unit = selector.locator('.unit-main');
  const unitSize = await size(unit.locator('.wheel-value'));
  await unit.hover();
  await page.mouse.down();
  await selector.locator('.unit-wheel.is-expanded').waitFor();
  await page.mouse.up();
  const unitOption = selector.locator('.unit-option[aria-pressed=true] .option-symbol');
  assert.equal(await size(unitOption), unitSize);
  await page.keyboard.press('Escape');
  assert.equal(await selector.getAttribute('data-expanded'), '');
  const role = selector.locator('.role-main');
  await role.hover();
  const box = await role.boundingBox();
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 95, { steps: 4 });
  await page.mouse.up();
  await page.waitForSelector('.quantity-selector:is([data-role="d"],[data-role="h"])');
  await selector.locator('[data-chain="role"]').press('Enter');
  assert.equal(await selector.locator('.role-wheel .chain-option').filter({hasText:'глубина'}).count(),0);
  await page.keyboard.press('Escape');
  await page.click('#contextToggle');
  await page.waitForSelector('.post-layer', { state: 'hidden' });
}

async function checkEquations(page) {
  await page.click('#contextToggle');
  await page.click('#gradeToggle');
  await page.click('[data-context-choice="grade:12"]');
  await page.click('#contextToggle');
  await search(page, 'Действия над обеими частями');
  const chain = page.locator('#feed [data-key="collection:both-sides"] .both-sides-chain.relation-chain');
  const current = chain.locator('.both-sides-current');
  const initial = await current.textContent();
  await chain.press('ArrowDown');
  assert.notEqual(await current.textContent(), initial);
  await chain.press('Enter');
  const expanded = page.locator('#feed .both-sides-expanded-row');
  assert.equal(await expanded.count(), 5);
  await expanded.first().locator('.relation-chain').click();
  assert.equal(await current.textContent(), '>');

  await search(page, 'Последовательное и параллельное соединение');
  const circuit=page.locator('#etudeShelf [data-key="etudes:series-parallel"]');
  assert.equal(await page.locator('#feed [data-key="collection:series-parallel"]').count(),0);
  await circuit.locator('.series-cover').click();
  const post=page.locator('.post-layer [data-key="etudes:series-parallel"]');
  const stage=post.locator('.series-stage');
  const position=n=>post.locator('.series-position[aria-label="Модель '+n+' / 2"]').waitFor();
  await position(1);
  assert.equal(await post.locator('.series-dot').count(),2);
  assert.equal(await post.locator('.series-dot.active').count(),1);
  const pairs=[['R','P030','P029'],['I','P037','P038'],['U','P039','P040'],['G','P041','P042'],['C','P043','P044'],['L','P045','P046'],['P','P047','P048']];
  for(const [symbol,series,parallel] of pairs){
    await post.locator('.circuit-series-context').filter({hasText:new RegExp('^'+symbol+'$')}).click();
    assert.equal(await post.locator('.circuit-law-open').getAttribute('data-law'),series);
    await stage.press('ArrowRight');await position(2);
    assert.equal(await post.locator('.circuit-model').getAttribute('data-topology'),'parallel');
    assert.equal(await post.locator('.circuit-law-open').getAttribute('data-law'),parallel);
    await stage.press('ArrowLeft');await position(1);
  }
  await post.locator('.circuit-law-open').click();
  await page.locator('.post-layer [data-key="formulas:P047"]').waitFor();
  await page.click('.post-back');await position(1);
  await page.click('.post-back');await page.waitForSelector('.post-layer',{state:'hidden'});
}

async function checkTriangleCongruence(page) {
  await search(page, 'Равенство треугольников');
  assert.equal(await page.locator('#feed [data-key="knowledge-post:triangle-congruence"]').count(),0);
  const tile=page.locator('#etudeShelf [data-key="etudes:triangle-congruence"]');
  assert.equal(await tile.count(),1);
  await tile.locator('.series-cover').click();
  const post=page.locator('.post-layer [data-key="etudes:triangle-congruence"]');
  const stage=post.locator('.series-stage');
  for(const [i,count] of [3,5,1].entries()){
    if(i)await stage.press('ArrowRight');
    await post.locator('.series-position[aria-label="Модель '+(i+1)+' / 3"]').waitFor();
    assert.equal(await post.locator('.series-dot').count(),3);
    assert.equal(await post.locator('.series-dot.active').count(),1);
    assert.equal(await post.locator('.series-thumb').count(),count);
    for(const thumb of await post.locator('.series-thumb').all()){
      const id=await thumb.getAttribute('data-rule');
      await thumb.click();assert.equal(await stage.locator('figure').getAttribute('data-case'),id);
      assert.equal(await post.locator('.series-position').getAttribute('aria-label'),'Модель '+(i+1)+' / 3');
    }
  }
  await page.click('.post-back');await page.waitForSelector('.post-layer',{state:'hidden'});
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PROJECTION_CHROMIUM });
  try {
    for (const [width, motion] of [[390, 'no-preference'], [1024, 'reduce']]) {
      const { page, errors } = await openFeed(browser, width, motion);
      if(!process.argv.includes('--triangles')){
        await checkFeedFilters(page);
        await checkCleanPresentation(page);
        await checkCorpus(page);
        await checkVariants(page);
        await checkResearchers(page);
        await checkQuantity(page);
        await checkEquations(page);
      }
      await checkTriangleCongruence(page);
      assert.deepEqual(errors, []);
      await page.close();
      console.log('PASS Projection navigation', width, motion);
    }
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
