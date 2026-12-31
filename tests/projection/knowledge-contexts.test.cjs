'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const readJson = file => JSON.parse(read(file));
const html = read('Projection/index.html');

const catalogs = {
  transformations: require('./law-registry.fixture.cjs').transformations,
  inference: require('./law-registry.fixture.cjs').inference,
  knowledgeContexts: readJson('math_data/knowledge.contexts.json')
};
const { knowledgeContexts } = catalogs;
const rows = vm.runInNewContext(
  html.slice(html.indexOf('const ProjectionData = '), html.indexOf('\n</script>')) +
    '\nProjectionData.records(catalogs);',
  { catalogs }
).filter(row => ['transformations','inference'].includes(row.source));
const byKey = new Map(rows.map(row => [row.key, row]));
assert.equal(byKey.size, rows.length, 'Unique rule IDs within each source');

const state = {
  ProjectionContentPolicy: require('./content-policy.fixture.cjs'),
  snapshot: { data: catalogs },
  filter: { grade: 'all' },
  view: 'feed'
};
const { bothSidesCase, gradeVisible, collapseKnowledgePosts } = vm.runInNewContext(
  html.slice(html.indexOf('function classWeight('), html.indexOf('let relevanceSeed=')) +
  html.slice(html.indexOf('const cleanRule='), html.indexOf('function bothSidesTitle()')) +
    '\n({ bothSidesCase, gradeVisible, collapseKnowledgePosts });',
  state
);

function unique(values, context) {
  assert.equal(new Set(values).size, values.length, context);
}

function bilingual(labels, context) {
  assert.equal(labels.length, 2, context);
  assert.ok(labels.every(label => typeof label === 'string' && label.trim()), context);
}

assert.equal(knowledgeContexts.schema_version, '0.1.0');
const posts = knowledgeContexts.posts.filter(post => post.groups.some(group => group.rules.some(rule => rule.source === 'transformations' || rule.source === 'inference')));
unique(posts.map(post => post.id), 'Unique post IDs');

const placements = new Map();
for (const post of posts) {
  bilingual(post.name, post.id);
  bilingual(post.description, post.id);
  assert.ok(post.groups.length, post.id);
  unique(post.groups.map(group => group.id), post.id);

  const membersById = new Map();
  for (const group of post.groups) {
    bilingual(group.name, group.id);
    assert.ok(group.rules.length, group.id);
    for (const { source, id, min_grade } of group.rules) {
      const key = source + ':' + id;
      const row = byKey.get(key);
      assert.ok(row, 'Unknown rule ' + key);
      assert.ok(!bothSidesCase(row), 'Rule reserved for the both-sides post ' + key);
      assert.ok(!placements.has(key), 'Multiple primary posts for ' + key);
      assert.ok(Number.isInteger(min_grade) && min_grade >= 5 && min_grade <= 12, key);
      placements.set(key, min_grade);
      membersById.set(id, (membersById.get(id) || 0) + 1);
    }
  }

  assert.ok([1, 2].includes(post.preview_count), post.id);
  assert.equal(post.preview.length, post.preview_count, post.id);
  unique(post.preview, post.id);
  for (const id of post.preview) {
    assert.equal(membersById.get(id), 1, 'Preview must identify one member of ' + post.id);
  }
}

for (const row of rows) {
  assert.notEqual(placements.has(row.key), Boolean(bothSidesCase(row)), 'Unaccounted or duplicate rule ' + row.key);
}

const pilotCounts = { 5: 12, 6: 14, 7: 16, 8: 16, 9: 17, 10: 21, 11: 21, 12: 21, all: 21 };
for (const [grade, pilotCount] of Object.entries(pilotCounts)) {
  state.filter.grade = grade;
  const visible = rows.filter(gradeVisible);
  const grouped = collapseKnowledgePosts(visible);
  for (const post of posts) {
    const expected = post.groups.map(group => group.rules.filter(rule => grade === 'all' || rule.min_grade <= Number(grade)+1))
      .filter(group => group.length);
    const card = grouped.find(row => row.knowledgePost?.id === post.id);
    assert.equal(Boolean(card), expected.length > 0, post.id + ' / ' + grade);
    assert.deepEqual(
      Array.from(card?.knowledgeGroups || [], group => Array.from(group.members, row => row.key)),
      expected.map(group => group.filter(rule=>{const target=byKey.get(rule.source+':'+rule.id)?.raw.presentation_alias_of;return !target||!group.some(r=>r.source===rule.source&&r.id===target);}).map(rule => rule.source + ':' + rule.id)),
      post.id + ' / ' + grade
    );
  }
  const normalization = grouped.find(row => row.knowledgePost?.id === 'normalization');
  assert.equal(normalization.knowledgeGroups.flatMap(group => group.members).length, pilotCount);
  const operations=rows.filter(bothSidesCase);
  const expectedOperations=operations.filter(r=>grade==='all'||r.raw.min_grade<=Number(grade)+1);
  assert.deepEqual(grouped.filter(bothSidesCase).map(r=>r.key), expectedOperations.map(r=>r.key));
  assert.equal(operations.length,84);
  assert.equal(operations.filter(r=>bothSidesCase(r).collection==='functional_both_sides').length,64);
  assert.equal(expectedOperations.length,(grade==='all'||Number(grade)>=7?20:Number(grade)===6?5:0)+(grade==='all'||Number(grade)>=9?64:Number(grade)>=7?46:0));
}

console.log(posts.length + ' posts, ' + placements.size + ' classified rules, ' +
  rows.filter(bothSidesCase).length + ' rules in the two both-sides posts');
