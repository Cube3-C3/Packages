'use strict';
// Interception disables Chromium's HTTP cache. Test against a real loopback server.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const html=fs.readFileSync(path.join(root,'Projection/index.html'),'utf8');
const core=html.slice(html.indexOf('const ProjectionData = '),html.indexOf('\n</script>'));
const data=new Function(core+'\nreturn ProjectionData;')();
const files=new Map(Object.values(data.FILES).map(name=>['/'+name,fs.readFileSync(path.join(root,name))]));
let stalled=false;
const transfers=[];
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/Projection/index.html'){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html);return;
 }
 const body=files.get(url.pathname);
 if(!body){res.writeHead(404);res.end();return}
 if(stalled&&url.pathname==='/Fis_data/units.json')return;
 const etag='"registry-v1"',status=req.headers['if-none-match']===etag?304:200;
 transfers.push(status);
 res.writeHead(status,{'Content-Type':'application/json','ETag':etag,'Cache-Control':'public, max-age=600'});
 res.end(status===200?body:undefined);
});
async function run(){
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({executablePath:process.env.PROJECTION_CHROMIUM});
 try{
  const context=await browser.newContext();
  const url='http://127.0.0.1:'+server.address().port+'/Projection/index.html?local';
  const ready=async page=>{
   await page.goto(url);
   await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('12/12 JSON'),null,{timeout:15000});
  };
  const first=await context.newPage();
  await ready(first);
  assert.deepEqual(transfers.splice(0),Array(files.size).fill(200));
  const next=await context.newPage();
  await ready(next);
  assert.deepEqual(transfers.splice(0),Array(files.size).fill(304));
  console.log('PASS 12 initial responses, 12 conditional requests in a second tab, zero repeated JSON bodies');
  const keys=()=>next.locator('#feed [data-key]').evaluateAll(nodes=>nodes.map(n=>n.dataset.key));
  const before=await keys();assert(before.length);
  const refresh=async()=>{
   await next.evaluate(()=>document.querySelector('#refresh').click());
   await next.waitForFunction(()=>!document.querySelector('#refresh').disabled,null,{timeout:15000});
   return next.locator('#status').textContent();
  };
  stalled=true;
  assert.match(await refresh(),/units\.json.*timeout/i);
  assert.deepEqual(await keys(),before);
  stalled=false;
  assert.match(await refresh(),/12\/12 JSON/);
  console.log('PASS stalled response aborted, previous feed retained, retry successful');
 }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>{server.close();server.closeAllConnections()});
