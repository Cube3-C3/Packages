
function domainPair(R, open, close) {
  return R.membership.ranges[open]?.includes(close) ?? false;
}

class BoundaryAddresses {
  addressKey(a) { return JSON.stringify([a.owner,a.slot,a.side,a.anchor]); }
  edge(t,side) { return {owner:t.owner,slot:t.role,anchor:t.id,side}; }
  draftEdge(id,side) { return {owner:`draft:${id}`,slot:'root',anchor:id,side}; }
  unique(as) { return [...new Map(as.map(a=>[this.addressKey(a),a])).values()]; }
  pairParts(n) { return {open:n?.parts.find(p=>isToken(p)&&p.role==='open'),close:n?.parts.findLast(p=>isToken(p)&&p.role==='close')}; }
  policy(n, optional=true) {
    return Object.values(this.R.enclosures).find(p=>p.kinds.includes(n?.kind)&&
      (!p.flag||n.meta[p.flag[0]]===p.flag[1])&&(!optional||!p.optional||n.meta.open));
  }
  familyOf(t) { return t?.enclosureFamily||Object.values(this.R.enclosures).find(p=>p.laws.includes(t?.placement?.law))?.family; }
  familyMatches(o,t,n) { return this.policy(n,false)?.family===o.family||this.familyOf(t)===o.family; }
  symbols(p) { return p.symbols==='domain'?this.R.membership.ranges:p.symbols==='groups'?this.R.groups:p.symbols==='indices'?Object.fromEntries(Object.entries(this.R.groups).filter(([c])=>c==='['||c==='{')):p.symbols; }
  boundaryMatch(type,side,glyph,opening=null) {
    const p=Object.values(this.R.enclosures).find(p=>p.kinds.includes(type));if(!p)return false;
    if(side==='separator')return p.separators?.includes(glyph)||false;
    if (p.family === 'domain' && side === 'close' && opening) return domainPair(this.R,opening,glyph);
    const map=this.symbols(p);return side==='open'?Object.hasOwn(map,glyph):opening?[map[opening]].flat().includes(glyph):Object.values(map).flat().includes(glyph);
  }
  orientation(glyph) {
    const roles=new Set(),families=[];
    for(const p of Object.values(this.R.enclosures)) {const symbols=this.symbols(p),sides=[];
      if(Object.hasOwn(symbols,glyph)){roles.add('open');sides.push('open');}
      if(Object.values(symbols).flat().includes(glyph)){roles.add('close');sides.push('close');}
      if(sides.length)families.push({family:p.family,domain:p.domain,sides});
    }
    return {kind:roles.size===2?'bidirectional':roles.has('open')?'right':roles.has('close')?'left':null,roles:[...roles],families};
  }
  pairs(builder,requireFull=true) {
    const tokens=new Map(builder.tokens.map(t=>[t.id,t])),positions=new Map(builder.tokens.map((t,i)=>[t.id,i])),pairs=[],used=new Set();
    for(const n of walk(builder.top.root)) {
      const p=this.policy(n);if(!p)continue;const opens=n.parts.filter(t=>isToken(t)&&t.role==='open'),closes=n.parts.filter(t=>isToken(t)&&t.role==='close');
      if(opens.length!==1||closes.length!==1){if(opens.length>1||closes.length>1||requireFull)return null;continue;}
      const a=opens[0],b=closes[0];if(used.has(a.id)||used.has(b.id)||!tokens.has(a.id)||!tokens.has(b.id)||positions.get(a.id)>=positions.get(b.id))return null;
      if(!this.boundaryMatch(n.kind,'close',b.char,a.char)||a.owner!==n.id||b.owner!==n.id||b.pairedWith!==a.id)return null;
      const domain=p.domain==='expression-or-collection'?n.kind:p.domain;
      used.add(a.id);used.add(b.id);pairs.push({candidate:b.id,partner:a.id,open:a.id,close:b.id,family:p.family,domain,type:n.kind,level:{domain,owner:n.id,virtual:false},scope:n.id,left:positions.get(a.id),right:positions.get(b.id)});
    }
    const stack=[];for(const p of [...pairs].sort((a,b)=>a.left-b.left)){while(stack.length&&p.left>stack.at(-1).right)stack.pop();if(stack.length&&p.right>stack.at(-1).right)return null;stack.push(p);}
    if(requireFull&&builder.tokens.some(t=>['open','close'].includes(t.role)&&!used.has(t.id)))return null;
    return pairs;
  }
structuralIndex(editor,tape=editor.tokens,candidate=editor.candidateBuilder) {
  const stamp=editor.builder.drafts.map(d=>d.token.id).join(','); const cached=this.indexCache; if(cached&&cached.tape===tape&&cached.candidate===candidate&&cached.tree===editor.tree&&cached.stamp===stamp)return cached.value;
  const nodes=new Map(),parents=new Map(),paths=new Map(),contactPaths=new Map(),tokens=new Map(),visible=new Set(tape.map(t=>t.id));
  const visit=(n,path=[])=>{
    if(!isNode(n))return;nodes.set(n.id,n);parents.set(n.id,path.at(-1)||null);
    for(const p of n.parts)if(isToken(p)&&visible.has(p.id)){
      const current=[...path,n.id];tokens.set(p.id,p);paths.set(p.id,current);
      contactPaths.set(p.id,[...(contactPaths.get(p.id)||[]),current]);
    }
    else if(isNode(p))visit(p,[...path,n.id]);
  };
  if(candidate)visit(candidate.top.root);visit(editor.tree);
  let offset=0;const map=tape.map(t=>{const start=offset;offset+=t.char.length;return {id:t.id,start,end:offset,token:tokens.get(t.id)||t,path:paths.get(t.id)||[],paths:contactPaths.get(t.id)||[]};});
  const byID=new Map(map.map(m=>[m.id,m]));
  const memberCache=new WeakMap();const members=n=>{if(!memberCache.has(n))memberCache.set(n,[...characters(n)].filter(t=>visible.has(t.id)).map(t=>t.id));return memberCache.get(n);};
  const value={nodes,parents,paths,contactPaths,tokens,map,byID,members,addressCache:new Map()};this.indexCache={tape,candidate,tree:editor.tree,stamp,value};return value;
}

structuralAddress(editor,position,hint=null) {
  const index=this.structuralIndex(editor),{map,nodes}=index,live=new Set(editor.builder.drafts.map(d=>d.token.id));
  const contactKey=JSON.stringify([position,hint]);if(index.addressCache.has(contactKey))return index.addressCache.get(contactKey);
  const left=map.findLast(m=>m.end<=position),right=map.find(m=>m.start>=position),inside=map.find(m=>m.start<position&&m.end>position);
  const direct=(m,side)=>live.has(m.id)?this.draftEdge(m.id,side):this.edge(m.token,side);
  const immediate=inside?[direct(inside,'inside')]:[...(left?[direct(left,'right')]:[]),...(right?[direct(right,'left')]:[])];
  const contacts=[...immediate];
  for(const [m,side] of inside?[[inside,'inside']]:[[left,'right'],[right,'left']])if(m)for(const path of m.paths)for(const owner of path) {
    const n=nodes.get(owner),{open,close}=this.pairParts(n);
    const outside=open?.id===m.id&&side==='left'||close?.id===m.id&&side==='right';
    const child=path[path.indexOf(owner)+1],slot=child?nodes.get(child)?.kind:m.token.role;
    contacts.push({owner,slot:'body',side,anchor:m.id,region:outside?'outside':'body',member:child||m.id,path:path.slice(path.indexOf(owner)+1),via:slot,level:path.indexOf(owner)});
  }
  if(!contacts.length)contacts.push({owner:editor.tree.id,slot:'body',side:'inside',anchor:null,region:'body',path:[],level:0});
  // A click on an explicit block chooses its actual level; a text caret retains
  // every competent contact until an alternative supplies a region to match it.
  const matching=hint?.owner?contacts.filter(a=>a.owner===hint.owner):[];
  const scoped=[...new Map((matching.length?matching:contacts).map(a=>[JSON.stringify(a),a])).values()];
  const result={...scoped[0],contacts:scoped,immediate,level:(inside||left||right)?.path.length||0,
    offset:inside?position-inside.start:0,touching:[...new Set(contacts.map(a=>a.owner))]};
  index.addressCache.set(contactKey,result);return result;
}

partnershipContext(editor,at,{tape=editor.tokens,candidate=editor.candidateBuilder,root=null,addressed=[]}={}) {
  const index=this.structuralIndex(editor,tape,candidate),map=index.map.filter(m=>m.id!==root);
  const left=map.findLast(m=>m.end<=at),right=map.find(m=>m.start>=at),near=new Set([...(left?.paths.flat()||[]),...(right?.paths.flat()||[])]);
  const levels=[];
  const parentChain=id=>{const out=[];for(let p=index.parents.get(id);p;p=index.parents.get(p))out.push(index.nodes.get(p));return out;};
  for(const n of index.nodes.values()) {
    const ids=index.members(n).filter(id=>id!==root),first=index.byID.get(ids[0]),last=index.byID.get(ids.at(-1));
    if(ids.length&&!near.has(n.id)&&!ids.includes(left?.id)&&!ids.includes(right?.id))continue;
    if(!ids.length&&n.id!==editor.tree.id&&!near.has(n.id))continue;
    const ancestors=parentChain(n.id),collectionAllowed=ancestors.every(p=>p.kind==='collection'||p.kind==='expression'&&p.id===editor.tree.id);
    const before=!first||at<=first.start,after=!!last&&at>=last.end;
    const actualGroup=n.meta.grouped||n.meta.enclosed||n.kind==='argument_list'||n.kind==='periodic'||n.kind==='index_list'&&n.meta.open||n.kind==='unod'&&n.meta.position==='circumfix';
    const toks=ids.map(id=>index.tokens.get(id)||tape.find(t=>t.id===id));
    const callable=left?.path.some(id=>{const p=index.nodes.get(id);return p?.kind==='variable'&&!p.meta.indexed&&index.members(p).at(-1)===left.id;});
    levels.push({owner:n.id,node:n,level:ancestors.length,members:ids,tokens:toks,collectionAllowed,
      collectionBody:n.kind==='expression'&&n.parts.some(p=>['relation','collection'].includes(p.kind)),
      before,after,openReachable:before||actualGroup&&!after,
      numericPrefix:after&&['integer','fractional','number'].includes(n.kind),callablePrefix:!!callable&&after,
      indexPrefix:n.kind==='index_list'&&!n.meta.open});
  }
  const gapOwner=`gap:${root||left?.id||right?.id||editor.tree.id}`;
  levels.push({owner:gapOwner,node:{id:gapOwner,kind:'vacancy',parts:[],meta:{}},level:Math.min(left?.path.length||0,right?.path.length||0),
    members:[],tokens:[],collectionAllowed:false,openReachable:addressed.some(o=>['group.open','module.open'].includes(o.law)),
    numericPrefix:false,callablePrefix:false,indexPrefix:false});
  return {index,levels,left,right,at,root,addressed};
}

enclosureOffers(level) {
    const R=this.R,out=[],n=level.node,kind=n.kind,empty=!level.tokens.length;
    const add=(type,family,side,law,requires=[])=>out.push({type,family,side,law,
      owner:level.owner,scope:level.owner,level:level.level,actual:kind===type,
      requires,conditions:{content:true,reachable:true},members:level.members});
    const math=['expression','binod','unod','number','variable','function'].includes(kind)&&
      !(kind==='expression'&&n.meta.grouped&&level.collectionBody);
    if(math||kind==='vacancy')for(const side of ['open','close']) {
      if(side==='open'&&!level.openReachable)continue;
      add('expression','group',side,`group.${side}`,kind==='expression'&&n.meta.grouped?[]:[side==='open'?'closing-side':'opening-side',...(empty?['operand']:[])]);
    }
    if(level.collectionAllowed&&['relation','collection'].includes(kind))for(const side of ['open','close']) {
      if(side==='open'&&!level.openReachable)continue;
      add('collection','group',side,`group.${side}`,n.meta.grouped?[]:[side==='open'?'closing-side':'opening-side']);
    }
    if(kind==='periodic'||(['integer','fractional'].includes(kind)&&level.tokens.every(t=>R.alphabets.digit(t.char)))||kind==='vacancy') {
      if(level.tokens.length<=R.limits.digits)for(const side of ['open','close']) {
        if(side==='open'&&kind!=='periodic'&&!level.numericPrefix)continue;
        add('periodic','period',side,side==='open'?'number.period':'period.close',kind==='periodic'?[]:
          [...(kind==='integer'||kind==='vacancy'?['fractional-parent','decimal-side']:[]),side==='open'?'period-digits-and-close':'opening-side',...(empty?['period-digits']:[])]);
      }
    }
    if(kind==='argument_list'||math||kind==='vacancy')for(const side of ['open','close']) {
      if(side==='open'&&kind!=='argument_list'&&!level.callablePrefix)continue;
      add('argument_list','arguments',side,side==='open'?'variable.call':'arguments.close',kind==='argument_list'?[]:
        [...(level.callablePrefix?[]:['function-name']),side==='open'?'argument-and-close':'opening-side',...(empty?['argument']:[])]);
    }
    if(kind==='domain'&&n.meta.enclosed)for(const side of ['open','close'])
      add(kind,'domain',side,`domain.${side}`);
    if(kind==='index_list'||['integer','variable_base','vacancy'].includes(kind)&&level.tokens.every(t=>R.alphabets.index(t.char))&&level.tokens.length<=R.limits.index)
      for(const side of ['open','close']) {
        if(side==='open'&&kind!=='index_list'&&!level.indexPrefix)continue;
        add('index_list','indices',side,`indices.${side}`,kind==='index_list'?[]:['variable-base','index-base-separator',side==='open'?'index-and-close':'opening-side',...(empty?['index']:[])]);
      }
    if(kind==='unod'&&n.meta.position==='circumfix'||math||kind==='vacancy')for(const side of ['open','close']) {
      if(side==='open'&&!level.openReachable)continue;
      add('unod','module',side,`module.${side}`,kind==='unod'&&n.meta.position==='circumfix'?[]:[side==='open'?'operand-and-close':'opening-side']);
    }
    if(kind==='argument_list'||kind==='domain'&&n.meta.enclosed)
      add(kind,kind==='domain'?'domain':'arguments','separator',kind==='domain'?'domain.separator':membershipList(n)?'membership.separator':'arguments.separator',['next-argument']);
    if(kind==='index_list')out.push({type:kind,family:'indices',side:'separator',law:'indices.separator',owner:level.owner,scope:level.owner,level:level.level,requires:['next-index'],members:level.members,conditions:{content:true,reachable:true}});
    return out.filter(p=>R.enclosures[p.family]&&!R.disabledLaws?.includes(p.law));
  }

draftPartners(glyph, context) {
    if(!context?.levels)return [];
    const offers=[];
    for(const level of context.levels)for(const o of this.enclosureOffers(level)) {
      const match=o.side==='separator'&&o.law==='membership.separator'?glyph===this.R.membership.separator:this.boundaryMatch(o.type,o.side,glyph);
      if(!match)continue;
      const partner=o.side==='separator'?null:o.type==='domain'?o.side==='open'?this.R.membership.ranges[glyph][0]:
        level.node.meta.openGlyph||Object.keys(this.R.membership.ranges).find(c=>this.R.membership.ranges[c].includes(glyph)):
        o.type==='unod'?glyph:o.type==='periodic'||o.type==='argument_list'?o.side==='open'?')':'(':
        o.side==='open'?this.R.groups[glyph]:Object.keys(this.R.groups).find(c=>this.R.groups[c]===glyph);
      offers.push({...o,partner,source:'registry-partner-offer'});
    }
    return offers;
  }

}
