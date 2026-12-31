'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const context={};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../../Matchin/descriptions.js'),'utf8'),context);
let seed=12345678,checks=0;
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2**32);
for(const viewport of [320,360,390,600,768,1024,1280,1920]){
  for(let n=1;n<=7;n++){
    for(let i=0;i<80;i++){
      const fields=Array.from({length:n},(_,field)=>({field,x:i<3?[96,viewport-96,viewport/2][i]:96+random()*(viewport-192)}));
      for(const focus of fields){
        const cards=context.descriptionLayout(fields,focus.field,viewport);
        assert.equal(new Set(cards.map(c=>c.field)).size,n);
        let end=0;
        for(const {field,left,width,compact} of cards){
          assert(left>=end-0.01 && left+width<=viewport && width>=16);
          if(field===focus.field){
            assert(!compact);
            assert(Math.abs(left+width/2-focus.x)<0.01);
          }
          end=left+width+6;
        }
        checks++;
      }
    }
  }
}
console.log('PASS',checks,'layouts, 1–7 fields, 320–1920 px');
