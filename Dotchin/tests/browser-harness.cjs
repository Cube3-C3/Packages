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

// MANIPULATIONS §3: hover renders the future formula, including the
// selected operands, in a separate projection over the original.
async function assertWrapPreview(page,kind) {
  const assert=require('node:assert/strict');
  const result=await page.evaluate(()=>{
    const f=Dotchin.fields[0],draft=f.content.querySelector('.object-ghost');
    if(!draft)return null;
    const r=draft.getBoundingClientRect();
    const marks=[...draft.querySelectorAll('.selection-symbol')].filter(n=>n.getClientRects().length);
    return {
      kind:f.selectionPreview,original:getComputedStyle(f.formula).opacity,
      visible:r.width>0&&r.height>0&&getComputedStyle(draft).opacity==='1',
      green:marks.some(n=>getComputedStyle(n).color==='rgb(195, 230, 163)'),
      contained:marks.every(n=>{
        const b=n.getBoundingClientRect();
        return b.left>=r.left-1&&b.right<=r.right+1&&b.top>=r.top-1&&b.bottom<=r.bottom+1;
      })
    };
  });
  assert.deepEqual(result,{kind,original:'0',visible:true,green:true,contained:true});
}
module.exports.assertWrapPreview=assertWrapPreview;
