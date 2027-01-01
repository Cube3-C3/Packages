'use strict';

const {once} = require('node:events');
const {readFile} = require('node:fs/promises');
const {createServer} = require('node:http');
const {join} = require('node:path');
const {chromium} = require('playwright');

const assets = new Map([
  ['/index.html', 'text/html; charset=utf-8'],
  ['/build/Dotchin.html', 'text/html; charset=utf-8'],
  ['/dotchin.css', 'text/css; charset=utf-8'],
  ['/editor-core.js', 'text/javascript; charset=utf-8'],
  ['/interface.js', 'text/javascript; charset=utf-8'],
  ['/column-arithmetic.js', 'text/javascript; charset=utf-8']
]);

async function startBrowser() {
  const server = createServer(async (request, response) => {
    const path = request.url === '/' ? '/index.html' : request.url;
    const type = assets.get(path);
    if (!type) {
      response.writeHead(404).end();
      return;
    }
    try {
      const file = await readFile(join(__dirname, '..', path));
      response.writeHead(200, {'Content-Type': type}).end(file);
    } catch (error) {
      response.writeHead(500).end(error.message);
    }
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const stopServer = () => new Promise((resolve,reject) => server.close(error => error ? reject(error) : resolve()));
  try {
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.DOTCHIN_CHROMIUM
    });
    const origin = 'http://127.0.0.1:' + server.address().port;
    return {
      browser,
      url: origin + '/index.html',
      standaloneUrl: origin + '/build/Dotchin.html',
      async close() {
        try {
          await browser.close();
        } finally {
          await stopServer();
        }
      }
    };
  } catch (error) {
    await stopServer();
    throw error;
  }
}

// Selection fixtures specify glyph offsets in the authored expression.
// Keep the browser's real offsets and its structurally owned fences.
function authoredOffsets(page, start, end) {
  return page.evaluate(([start,end]) => {
    const field = Dotchin.fields[0];
    const {map} = field.editor.projection();
    const authored = map.filter(token => !token.autoGroup?.mandatory);
    return [authored[start]?.start ?? map.at(-1)?.end ?? 0, authored[end-1]?.end ?? 0];
  }, [start,end]);
}

module.exports = {startBrowser,authoredOffsets};

// Wrapping previews replace glyph highlighting with a single outline.
// Check its actual screen bounds against the planned span, including
// native fraction operators and their structural fences.
async function assertWrapPreview(page,kind) {
  const assert=require('node:assert/strict');
  const result=await page.evaluate(()=>{
    const f=Dotchin.fields[0],p=f.selectionPlan.plan;
    const outline=f.root.querySelector('.wrap-outline');
    const r=outline.getBoundingClientRect(),base=f.content.getBoundingClientRect();
    const units=f.layout.units.filter(u=>u.start<p.end&&u.end>p.start);
    const edge=(fn,key)=>fn(...units.map(u=>u.rect[key]));
    return {
      kind:outline.dataset.kind,visible:!outline.hidden&&r.width>0&&r.height>0&&getComputedStyle(outline).visibility==='visible',
      marks:f.formula.querySelectorAll('.selection-symbol').length,
      gaps:[base.left+edge(Math.min,'left')-r.left,r.right-base.left-edge(Math.max,'right'),
        base.top+edge(Math.min,'top')-r.top,r.bottom-base.top-edge(Math.max,'bottom')]
    };
  });
  assert.equal(result.kind,kind);
  assert.ok(result.visible);
  assert.equal(result.marks,0);
  result.gaps.forEach((gap,i)=>assert.ok(Math.abs(gap-(i<2?6:3))<1,JSON.stringify(result)));
}
module.exports.assertWrapPreview=assertWrapPreview;
