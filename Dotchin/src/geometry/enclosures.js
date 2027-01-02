function enclosureMetrics(axis,top,bottom,em,stacked=false){
  const step=em*.14,minimum=em*.56,pad=em*.055;
  const snap=n=>Math.ceil(Math.max(0,n-minimum)/step-1e-8)*step+minimum;
  let up=snap(axis-top+pad),down=snap(bottom-axis+pad);
  if(!stacked)up=down=Math.max(up,down);
  return {axis,top:axis-up,bottom:axis+down,height:up+down,up,down};
}
// MathML rows include struts, hidden fences and script padding. Measure
// the visible edge of the contents after settling each inner fraction.
function fractionInk(row,outline){
  const selector='mi,mn,mo,mtext,.math-hole,.enclosure-root,[data-fence],[data-logic-brace],[data-column-owner]';
  const leaves=row.matches(selector)?[row]:Array.from(row.querySelectorAll(selector));
  const boxes=leaves.filter(n=>!n.closest('.zone-fence,[data-default-degree]'))
    .map(n=>outline(n)||rect(n)).filter(r=>r.bottom>r.top);
  if(!boxes.length)return rect(row);
  return {top:Math.min(...boxes.map(r=>r.top)),bottom:Math.max(...boxes.map(r=>r.bottom))};
}
// Sample the local math axis with the same operator font and register.
// The temporary row leaves no token, caret stop or width in the editor.
function fractionTrack(n){
  const sign=math('mo'),line=math('mrow');
  sign.textContent='+';
  sign.setAttribute('stretchy','false');
  n.replaceWith(line);
  line.append(n,sign);
  const r=rect(sign),offset=(r.top+r.bottom)/2-rect(n).top;
  line.replaceWith(n);
  return rect(n).top+offset;
}
function fractionMid(a,b){
  return (rect(a).bottom+(a.inkBottom??0)+rect(b).top+(b.inkTop??0))/2;
}
function visibleFence(n){return n?.hasAttribute?.('data-fence')&&!n.classList.contains('zone-fence');}
function enclosureAxis(n){
  if(!n||visibleFence(n)||n.localName==='mspace')return null;
  if(n.localName==='mfrac'&&n.firstElementChild&&n.lastElementChild){
    return {axis:fractionMid(n.firstElementChild,n.lastElementChild),stacked:true};
  }
  if(n.hasAttribute?.('data-column-owner')){
    const r=rect(n.querySelector('.column-operand')||n);
    return {axis:(r.top+r.bottom)/2,stacked:true};
  }
  if(['msub','msup','msubsup','mroot','msqrt','mover'].includes(n.localName))return enclosureAxis(n.firstElementChild);
  if(['mi','mn','mo','mtext'].includes(n.localName)){
    const r=rect(n);return r.height?{axis:(r.top+r.bottom)/2,stacked:false}:null;
  }
  const axes=[...n.children||[]].map(enclosureAxis).filter(Boolean);
  return axes.find(a=>a.stacked)||axes[0]||null;
}
function enclosureFor(nodes,em,axisHint=null){
  const content=nodes.filter(n=>!visibleFence(n)&&!n.classList?.contains('zone-fence'));
  const axes=content.map(enclosureAxis).filter(Boolean),a=axes.find(x=>x.stacked)||axes[0];
  const axis=a?.stacked?a.axis:axisHint??a?.axis??0;
  // Only structures can expand the nominal register. Ordinary glyphs cannot.
  const structural=content.filter(n=>n.matches?.('mfrac,msup,msub,msubsup,mroot,msqrt,mover,mpadded,[data-column-owner]')||
    n.querySelector?.('mfrac,msup,msub,msubsup,mroot,msqrt,mover,[data-fence],[data-column-owner]'));
  const extent=structural.map(rect).filter(r=>r.height>0);
  const top=Math.min(axis-em*.45,...extent.map(r=>r.top));
  const bottom=Math.max(axis+em*.45,...extent.map(r=>r.bottom));
  return enclosureMetrics(axis,top,bottom,em,!!a?.stacked);
}
// Radicals share the quantized structural register of paired fences.
// Only their roof has an additional clearance; no glyph-dependent padding.
function radicalMetrics(body,em,baseline){
  const m=enclosureFor([body],em,baseline-em*.25),roofGap=em*.10;
  const top=m.top-roofGap,bottom=m.bottom;
  return {...m,top,bottom,height:bottom-top,roofGap,above:baseline-top,below:bottom-baseline};
}
function fenceSide(n,stack){
  const t=n.getAttribute('data-fence'),role=n.getAttribute('data-fence-role');
  if(role==='open'||role==='close')return role;
  if('([{'.includes(t))return 'open';
  if(')]}'.includes(t))return 'close';
  return stack.at(-1)?.getAttribute('data-fence')===t?'close':'open';
}
function fencePairs(children){
  const stack=[],pairs=[];
  const compatible=(a,b)=>a==='('&&[')',']'].includes(b)||a==='['&&[')',']'].includes(b)||({'{':'}','|':'|','‖':'‖'})[a]===b;
  children.forEach((n,i)=>{
    if(!visibleFence(n))return;
    if(fenceSide(n,stack.map(x=>x.n))==='open'){stack.push({n,i});return;}
    const last=stack.at(-1);
    if(last&&compatible(last.n.getAttribute('data-fence'),n.getAttribute('data-fence'))){
      stack.pop();pairs.push({left:last.n,right:n,body:children.slice(last.i+1,i)});
    }else pairs.push({left:null,right:n,body:children.slice(0,i)});
  });
  for(const a of stack.reverse())pairs.push({left:a.n,right:null,body:children.slice(a.i+1)});
  return pairs;
}
function fencePath(t,w,h){
  const a=w*.22,b=w*.78,m=h/2,k=Math.min(h*.18,w*.8);
  if(t==='|')return 'M '+w/2+' 1 V '+(h-1);
  if(t==='‖')return 'M '+w*.33+' 1 V '+(h-1)+' M '+w*.67+' 1 V '+(h-1);
  if(t==='['||t===']'){const x=t==='['?a:b,y=t==='['?b:a;return 'M '+y+' 1 H '+x+' V '+(h-1)+' H '+y;}
  if(t==='{'||t==='}'){const x=t==='{'?b:a,y=w*.5,tip=t==='{'?a:b;return 'M '+x+' 1 Q '+y+' 1 '+y+' '+k+' V '+(m-k)+' Q '+y+' '+m+' '+tip+' '+m+' Q '+y+' '+m+' '+y+' '+(m+k)+' V '+(h-k)+' Q '+y+' '+(h-1)+' '+x+' '+(h-1);}
  const x=t==='('?b:a,y=t==='('?a:b;
  return 'M '+x+' 1 C '+y+' '+(h*.20)+' '+y+' '+(h*.80)+' '+x+' '+(h-1);
}
function enclosureKey(n,part){
  const id=n.getAttribute('data-motion-id')||n.getAttribute('data-unit');
  if(id)return id+':'+part;
  const owner=n.closest('[data-block]')?.getAttribute('data-block')||'root';
  return owner+':'+part+':'+[...n.parentElement.children].indexOf(n)+':'+(n.getAttribute('data-fence')||n.localName);
}
function paintEnclosureInk(field){
  const active=field.formula.classList.contains('selection-active');
  for(const o of field.enclosureInk||[]){
    const selected=o.anchor.classList.contains('selection-symbol');
    const ink=active?(selected?'var(--selected)':'var(--context)'):
      o.anchor.classList.contains('is-draft')?'var(--draft)':'var(--ink)';
    o.svg.style.color=ink;
  }
}
function settleEnclosures(field){
  const formula=field.formula,roots=formula.querySelectorAll('math');if(!roots.length)return;
  const root=formula;
  for(const o of field.enclosureInk||[])o.svg.remove();
  field.enclosureInk=[];
  for(const n of root.querySelectorAll('[data-fence]')){
    if(n.localName==='mo'){n.classList.remove('svg-covered');continue;}
    n.setAttribute('height','0px');n.setAttribute('depth','0px');
    n.setAttribute('width',n.classList.contains('zone-fence')?'0px':(n.getAttribute('data-fence')==='|'?'0.23em':'0.32em'));
  }
  for(const n of root.querySelectorAll('.enclosure-root')){
    n.style.removeProperty('--degree-shift');n.style.removeProperty('--degree-x');
    for(const a of ['height','depth'])n.firstElementChild.removeAttribute(a);
    for(const a of ['width','lspace','height','depth'])n.parentElement.removeAttribute(a);
  }
  const emOf=n=>parseFloat(getComputedStyle(n).fontSize)||parseFloat(getComputedStyle(formula).fontSize)||34;
  // Postorder: nested structure is settled before its enclosing pair.
  const radicals=new Map(),nativeBodies=new Map();
  // Read every outline in its current coordinate space, including after
  // a containing numerator or denominator has changed position.
  const outline=n=>{
    const metric=radicals.get(n);
    if(metric){
      const base=rect(metric.probe).bottom;
      return {top:base-metric.above,bottom:base+metric.below};
    }
    if(n.hasAttribute('data-logic-brace'))return rect(n.nextElementSibling);
    if(!visibleFence(n))return null;
    const r=rect(n),body=nativeBodies.get(n);
    return body?enclosureFor(body,emOf(n),(r.top+r.bottom)/2):r;
  };
  for(const frac of root.querySelectorAll('mfrac')){
    frac.setAttribute('linethickness','0px');
    frac.style.paddingBlock='0px';
    for(const child of frac.children)child.style.setProperty('--fraction-offset','0px');
  }
  const visit=n=>{
    for(const child of [...n.children])visit(child);
    if(n.localName==='mfrac'){
      // Equal clearance on both sides, independent of native numerator
      // shifts, glyph ascenders and nesting. Settle inner fractions first.
      const axis=fractionTrack(n),gap=emOf(n)*.14;
      const [a,b]=n.children,upper=fractionInk(a,outline),lower=fractionInk(b,outline);
      a.inkBottom=upper.bottom-rect(a).bottom;
      b.inkTop=lower.top-rect(b).top;
      const up=axis-gap-upper.bottom,down=axis+gap-lower.top;
      a.style.setProperty('--fraction-offset',up+'px');
      b.style.setProperty('--fraction-offset',down+'px');
      const bounds=rect(n);
      n.style.paddingBlock=Math.max(0,bounds.top-upper.top-up)+'px '+Math.max(0,lower.bottom+down-bounds.bottom)+'px';
      return;
    }
    if(n.classList.contains('enclosure-root')){
      const pad=n.firstElementChild,row=pad.firstElementChild,body=row.firstElementChild,em=emOf(n);
      const probe=row.lastElementChild,baseline=rect(probe).bottom,m=radicalMetrics(body,em,baseline);
      radicals.set(n,{above:m.above,below:m.below,probe});
      // Absolute ascent/descent, as for the fences, not positive increments
      // on top of a browser's glyph-dependent native MathML box.
      pad.setAttribute('height',Math.max(0,m.above).toFixed(2)+'px');
      pad.setAttribute('depth',Math.max(0,m.below).toFixed(2)+'px');
      if(n.localName==='mroot'){
        // Keep the degree's own structural axis on a single upper track.
        // Native mroot otherwise raises the whole degree when it is a fraction.
        const degree=n.lastElementChild,i=rect(degree),base=rect(probe).bottom;
        const axis=enclosureAxis(degree)?.axis??(i.top+i.bottom)/2;
        const target=base-m.above+m.height*.20;
        n.style.setProperty('--degree-shift',(target-axis).toFixed(2)+'px');
        // Mirror the exponent contact: the right edge faces the radical stem.
        const edge=rect(pad).left-em*.29;
        n.style.setProperty('--degree-x',(edge-i.right).toFixed(2)+'px');
        const d=rect(degree),top=Math.min(base-m.above,d.top),bottom=Math.max(base+m.below,d.bottom);
        // Reserve the actual shifted envelope, not the native high placement.
        n.parentElement.setAttribute('height',Math.max(0,base-top).toFixed(2)+'px');
        n.parentElement.setAttribute('depth',Math.max(0,bottom-base).toFixed(2)+'px');
      }
      const native=rect(n),b=rect(pad),degree=n.localName==='mroot'?rect(n.lastElementChild):null;
      const reserve=Math.max(em*.52,degree?degree.width+em*.31:0),delta=Math.max(0,reserve-(b.left-native.left));
      n.parentElement.setAttribute('lspace',delta.toFixed(2)+'px');
      n.parentElement.setAttribute('width',Math.max(0,native.width+delta).toFixed(2)+'px');
      return;
    }
    const pairs=fencePairs([...n.children]);
    for(const pair of pairs){
      const anchor=pair.left||pair.right;
      if(anchor.localName==='mo'){
        for(const f of [pair.left,pair.right])if(f)nativeBodies.set(f,pair.body);
        continue;
      }
      const em=emOf(anchor),baseline=rect(anchor).bottom;
      const m=enclosureFor(pair.body,em,baseline-em*.25);
      const reservations=[pair.left,pair.right].filter(Boolean).map(f=>({f,base:rect(f).bottom}));
      for(const {f,base} of reservations){
        f.setAttribute('height',Math.max(0,base-m.top).toFixed(2)+'px');
        f.setAttribute('depth',Math.max(0,m.bottom-base).toFixed(2)+'px');
      }
    }
  };
  roots.forEach(visit);
  const origin=rect(formula),ns='http://www.w3.org/2000/svg';
  function draw(anchor,part,x,y,w,h,d){
    if(w<=0||h<=0)return;
    const svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path'),key=enclosureKey(anchor,part);
    svg.classList.add('enclosure-ink');svg.setAttribute('aria-hidden','true');svg.setAttribute('viewBox','0 0 '+w+' '+h);svg.setAttribute('preserveAspectRatio','none');
    if(part==='root-hook')svg.dataset.nameIds=anchor.getAttribute('data-name-ids')||'';
    svg.dataset.enclosurePart=part;svg.dataset.enclosureKey=key;
    p.setAttribute('d',d);p.setAttribute('fill','none');p.setAttribute('stroke','currentColor');p.setAttribute('stroke-width','1.65');p.setAttribute('vector-effect','non-scaling-stroke');p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');svg.append(p);
    const target={left:(x-origin.left)+'px',top:(y-origin.top)+'px',width:w+'px',height:h+'px'};
    Object.assign(svg.style,target);formula.append(svg);field.enclosureInk.push({svg,anchor,key});
    if(anchor.localName==='mo')anchor.classList.add('svg-covered');
  }
  for(const n of root.querySelectorAll('mfrac')){
    const r=rect(n),axis=fractionMid(n.firstElementChild,n.lastElementChild);
    draw(n,'fraction-bar',r.left,axis-1,r.width,2,'M 0 1 H '+r.width);
  }
  for(const n of root.querySelectorAll('[data-fence],[data-logic-brace]')){
    const m=outline(n);if(!m)continue;
    const r=rect(n),logic=n.getAttribute('data-logic-brace'),h=m.bottom-m.top;
    draw(n,logic?'logic-brace':'fence',r.left,m.top,r.width,h,fencePath(logic||n.getAttribute('data-fence'),r.width,h));
  }
  for(const n of root.querySelectorAll('.enclosure-root')){
    const metric=radicals.get(n);if(!metric)continue;
    const b=rect(n.firstElementChild),em=emOf(n),w=em*.49;
    const {top:y,bottom}=outline(n),h=bottom-y;
    const x=b.left-w,hook='M 1 '+(h*.67)+' L '+(w*.22)+' '+(h*.61)+' L '+(w*.42)+' '+(h-1)+' L '+(w-1)+' 1';
    draw(n,'root-hook',x,y,w,h,hook);
    const bar=b.width+1;draw(n,'root-bar',b.left-1,y,bar,2,'M 0 1 H '+bar);
  }
  paintEnclosureInk(field);
}
