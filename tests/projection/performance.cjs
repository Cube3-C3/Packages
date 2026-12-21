'use strict';
// Run against a local checkout served at 127.0.0.1:8765.
const {chromium}=require('playwright');
const html=process.argv[2]||'Projection/index.html';
const url='http://127.0.0.1:8765/Projection/index.html?local';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PROJECTION_CHROMIUM||'/usr/bin/chromium'});
 try{
  for(let i=0;i<6;i++){
   const page=await browser.newPage({viewport:{width:390,height:844}});
   await page.route(url,r=>r.fulfill({path:html,contentType:"text/html"}));
   await page.addInitScript(()=>{
    window.painted=node=>new Promise((resolve,reject)=>{
     const timeout=setTimeout(()=>reject(Error("No update for "+node.id)),15000);
     const observer=new MutationObserver(()=>{
      clearTimeout(timeout);observer.disconnect();
      requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(performance.now())));
     });
     observer.observe(node,{childList:true});
    });
    document.addEventListener('DOMContentLoaded',()=>{
     window.loaded=painted(document.querySelector('#feed'));
    });
   });
   await page.goto(url);
   const times=await page.evaluate(async()=>{
    const $=id=>document.getElementById(id);
    const load=await window.loaded;
    const run=async(node,action)=>{
     const done=painted(node),start=performance.now();
     action();
     return Math.round(await done-start);
    };
    const topic=()=>document.querySelector('#topics button:nth-of-type(2)').click();
    const rebuild=await run($('feed'),topic);
    const burst=await run($('feed'),()=>{
     for(let i=0;i<5;i++)document.querySelector('[data-filter-option="type:laws"]').click();
    });
    await run($('feed'),()=>$('reset').click());
    $('searchToggle').click();
    const search=[];
    for(const text of ['P','P0','P02','P022']){
     search.push(await run($('searchResults')||$('feed'),()=>{
      $('search').value=text;
      $('search').dispatchEvent(new Event('input'));
     }));
    }
    if(!($('searchResults')||$('feed')).querySelector('[data-key="formulas:P022"]'))throw Error('Missing P022');
    return {load:Math.round(load),rebuild,burst,search};
   });
   console.log(JSON.stringify(times));
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
