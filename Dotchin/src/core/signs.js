
// Read-only logical projection. Share unchanged subtrees with the source.
// A further ± is expanded only when the corresponding branch is read.
function distributeSigns(n){
  if(n.kind==='collection'){
    return {...n,parts:n.parts.map(p=>isNode(p)?distributeSigns(p):p)};
  }
  if(n.kind!=='relation'||!n.meta.comparison)return n;
  const sign=[...characters(n)].find(t=>t.char==='±'&&t.role==='operator');
  if(!sign)return n;
  const id='cases:'+sign.id;
  const link={id:id+':and',owner:id,char:'∧',role:'logical',origin:'AUTO'};
  function branch(op){
    const replace=p=>{
      if(!isNode(p))return p===sign?{...p,char:op,integration:undefined}:p;
      const parts=p.parts.map(replace);
      if(parts.every((part,i)=>part===p.parts[i]))return p;
      if(p.kind==='unod'&&p.parts[0]===sign){
        // Unary ±a means (0+a) and (0-a) at the same operand address.
        const zeroId=id+':zero',integer=zeroId+':int';
        const zero={id:zeroId,kind:'number',meta:{},parts:[{kind:'integer',id:integer,meta:{},
          parts:[{id:integer+':0',owner:integer,char:'0',role:'digits',origin:'AUTO'}]}]};
        return {...p,kind:'binod',meta:{operator:op,priority:10,derived:true},parts:[zero,...parts]};
      }
      const meta=p.kind==='binod'&&p.parts[1]===sign?{...p.meta,operator:op}:p.meta;
      return {...p,meta,parts};
    };
    return distributeSigns(replace(n));
  }
  let parts;
  return {kind:'collection',id,meta:{implicit:true,source:n.id},
    get parts(){return parts??=[branch('+'),link,branch('-')];}};
}
