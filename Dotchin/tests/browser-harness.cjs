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
  ['/interface.js', 'text/javascript; charset=utf-8']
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
