
// module: spatial.js

// A scope gives the three cursor addresses of an existing component. Empty
// slots are positions in the source line, not vacancies in the math tree.
class SpatialAddresses {
  constructor(view, R) {
    this.view = view;
    this.R = R;
    this.nodes = new Map(Array.from(walk(view.tree), n => [n.id, n]));
    const parents = new Map();
    for (const n of this.nodes.values()) for (const child of children(n)) parents.set(child.id, n);
    this.rows = [];
    for (const node of this.nodes.values()) {
      const power = parents.get(node.id);
      const ownsPower = power?.kind === 'binod' && power.parts[1]?.char === '^' && power.parts[0] === node;
      if(node.kind==='unod'&&node.meta.position==='prefix'&&node.parts[0]?.char==='√'){
        const range=this.range(node),head=this.entry(node.parts[0]),body=children(node)[0],r=this.range(body);
        if(!range||!head)continue;
        const upper={...this.slot('degree',head.end),defaultValue:2,argIndex:1};
        const center=r?{role:'argument',start:r.start,end:r.end,at:r.end,present:true,node:body.id,argIndex:0}:{...this.slot('argument',head.end),argIndex:0};
        const end=Math.max(range.end,this.range(ownsPower?power:null)?.end??0),op=ownsPower?this.entry(power.parts[1]):null;
        this.rows.push({key:`root-external:${head.id}`,anchor:head.id,owner:node.id,kind:'root-external',start:range.start,end, nameEnd:range.end,depth:head.level,power:ownsPower?power.id:undefined,lanes:{upper:op?{...this.slot('exponent',op.end,power.parts[2]),operator:op.id}:this.slot('exponent',range.end),center:{...this.slot('content',end),present:true}}});
        this.rows.push({key:`radical:${head.id}`,anchor:head.id,owner:node.id,kind:'function',symbol:'√',legacyRadical:true,start:range.start,end:range.end,nameEnd:head.end,depth:head.level,lanes:{upper,center}});
      }else if (node.kind === 'function') {
        const [name, list] = children(node);
        if(name?.kind==='function_name'&&name.parts.length&&list)this.add(node, name, list, ownsPower ? power : null);
      } else if (node.kind === 'variable' || node.kind === 'number' || node.kind === 'quantity' ||
          node.kind === 'unit_name' || node.kind === 'unod' && node.meta.position === 'circumfix' && node.meta.closed ||
          node.kind === 'expression' && node.meta.grouped && node.meta.closed && !node.meta.waitingContent) {
        const name = node.kind === 'variable' && !node.meta.indexed && signatureOf(R, nodeText(node)) ? node : null;
        let exponent = ownsPower ? power : null;
        if (node.kind === 'quantity' && !exponent) {
          const unit = quantityParts(node).unit;
          const frontier = [...walk(unit)].find(n => n.kind === 'binod' && n.parts[1]?.char === '^' &&
            this.view.ranges.get(n.id)?.end === this.view.ranges.get(node.id)?.end);
          exponent = frontier || null;
        }
        this.add(node, name, name && ownsPower ? power.parts[3] : null, exponent);
      }
    }
    // During maximal munch cos and sin can still be several adjacent
    // variable bases. Offer the registered name before its first boundary.
    const letter = t => t?.role === 'name' && this.nodes.get(t.owner)?.kind === 'variable_base';
    for (const [i, token] of view.map.entries()) {
      if (!letter(token)) continue;
      for (const symbol of Object.keys(R.functions)) {
        const members = view.map.slice(i, i + [...symbol].length);
        if ([...symbol].length !== members.length || !members.every(letter) || members.map(t => t.char).join('') !== symbol) continue;
        if (this.rows.some(row => row.anchor === token.id && row.symbol === symbol)) continue;
        const edge = members.at(-1).end;
        this.rows.push({ key:`function:${token.id}`, anchor:token.id, owner:token.owner, kind:'function', symbol,
          start:token.start, end:edge, nameEnd:edge, depth:token.level,
          lanes:this.functionLanes(symbol, null, edge, edge) });
      }
    }
  }
  range(node) { return node && this.view.ranges.get(node.id); }
  entry(token) { return token && this.view.map.find(t => t.id === token.id); }
  slot(role, position, node = null) {
    const range = this.range(node);
    if (!range?.ids.length) return {role, start:position, end:position, at:position, present:false};
    const open = this.entry(node.parts.find(p => p.role === 'open'));
    const close = this.entry(node.parts.findLast(p => p.role === 'close'));
    const start = open?.end ?? range.start, end = close?.start ?? range.end;
    return {role, start, end, at:end, present:end > start, node:node.id, bounded:!!(open && close),
      open:open?.id, close:close?.id, startNode:range.start, endNode:range.end};
  }
  functionLanes(symbol, list, nameEnd, exponentEnd) {
    const signature = signatureOf(this.R, symbol);
    const slots = list ? argumentSlots(list) : [];
    const open = list && this.entry(list.parts.find(t => t.role === 'open'));
    const separators = list ? list.parts.filter(t => t.role === 'separator') : [];
    const arg = (role, i) => {
      const separator = this.entry(separators[i - 1]);
      const previous = list && this.range(slots[i - 1]);
      const position = separator?.end ?? previous?.end ?? open?.end ?? exponentEnd;
      const node = slots[i];
      if (!isNode(node)) return {...this.slot(role, position), argIndex:i, needsSeparator:i > 0 && !separator};
      const range = this.range(node);
      // A grouped argument remains an operand of the list. Its end here
      // means after the group; ordinary horizontal editing can enter it.
      return {role, start:range.start, end:range.end, at:range.end, present:true, node:node.id, argIndex:i};
    };
    const currentArg=slots.findIndex(n=>{const r=this.range(n);return r&&r.start<=this.view.caret&&this.view.caret<=r.end;});
    const centerIndex = signature?.lanes?.center ?? (currentArg>=0?currentArg:Math.max(0,slots.length-1));
    const result = {upper:this.slot('exponent', nameEnd), center:arg('argument', centerIndex)};
    if (signature?.lanes?.lower != null) result.lower = arg('base', signature.lanes.lower);
    if (signature?.lanes?.upper != null) result.upper = {...arg('degree',signature.lanes.upper),defaultValue:signature.defaults?.[signature.lanes.upper]};
    return result;
  }
  add(node, name, list, power) {
    const range = this.range(node), head = this.view.map.find(t => t.id === range?.ids[0]);
    if (!head) return;
    const end = Math.max(range.end, this.range(power)?.end ?? 0), nameEnd = this.range(name)?.end ?? range.end;
    const operator = this.entry(power?.parts[1]), exponent = power?.parts[2];
    const upper = operator ? {...this.slot('exponent', operator.end, exponent), operator:operator.id} : this.slot('exponent', nameEnd);
    const symbol = name && nodeText(name), kind = symbol ? 'function' : node.kind;
    const lanes = symbol ? this.functionLanes(symbol, list, nameEnd, this.range(exponent)?.end ?? operator?.end ?? nameEnd)
      : {upper, center:{...this.slot('content', end), present:true}};
    // A root degree is an argument, not the exponent of the call.
    if(signatureOf(this.R,symbol)?.lanes?.upper != null) {
      const close=this.entry(list?.parts.findLast(t=>t.role==='close'));
      if(close){
        this.rows.push({key:`root-external:${head.id}`,anchor:head.id,owner:node.id,kind:'root-external',start:range.start,end, nameEnd:range.end,depth:head.level,power:power?.id,lanes:{upper:operator?upper:this.slot('exponent',range.end),center:{...this.slot('content',end),present:true}}});
      }
    }else lanes.upper = upper;
    if (kind === 'variable') {
      const index = children(node).find(child => child.kind === 'index_list');
      const boundary = this.entry(index?.parts[0]);
      const lower = this.slot('indices', boundary?.end ?? nameEnd, index);
      if (index && !lower.open) { lower.start = boundary?.end ?? lower.start; lower.present = lower.end > lower.start; }
      lanes.lower = lower;
    }
    this.rows.push({key:`${kind}:${head.id}`, anchor:head.id, owner:node.id, symbol, kind, start:range.start,
      end, nameEnd, depth:head.level, list:list?.id, power:power?.id, lanes});
  }
  near(position, within = null) {
    let rows = this.rows.filter(row => row.start < position && position <= row.end || row.start === position);
    if (within) rows = rows.filter(row => row.start >= within.start && row.end <= within.end);
    const fence = this.view.map.findLast(t => t.end === position);
    if(!within){
      const external=rows.filter(r=>r.kind==='root-external'&&(r.nameEnd===position||r.lanes.upper.operator&&r.lanes.upper.start<=position&&position<=r.lanes.upper.end)).sort((a,b)=>b.depth-a.depth)[0];
      if(external)return {row:external,lane:external.nameEnd===position?'center':'upper'};
      const root=rows.filter(r=>r.lanes.upper.role==='degree'&&(r.list||r.legacyRadical)&&r.start<position&&position<r.end).sort((a,b)=>b.depth-a.depth)[0];
      if(root){const d=root.lanes.upper;return {row:root,lane:d.present&&d.start<=position&&position<=d.end?'upper':'center'};}
    }
    if (!within) {
      const fn = rows.find(row => row.kind === 'function' && row.list === fence?.owner && fence?.role === 'close');
      if (fn) return {row:fn, lane:'center'};
      const argumentBoundary = rows.filter(row => row.kind === 'function' && row.list &&
        [row.lanes.center, row.lanes.lower].some(slot => slot?.present && slot.start<=position&&position<=slot.end)).sort((a,b) => b.depth - a.depth)[0];
      if(argumentBoundary)return {row:argumentBoundary,lane:argumentBoundary.lanes.lower?.present&&argumentBoundary.lanes.lower.start<=position&&position<=argumentBoundary.lanes.lower.end?'lower':'center'};
      const upper = rows.filter(row => row.lanes.upper.operator && row.lanes.upper.present &&
        row.lanes.upper.start <= position && position <= row.lanes.upper.end).sort((a,b) => b.depth - a.depth)[0];
      if (upper) return {row:upper, lane:'upper'};
      const lower = rows.filter(row => row.lanes.lower?.role === 'indices' && row.lanes.lower.present &&
        row.lanes.lower.start <= position && (position <= row.lanes.lower.end || row.lanes.lower.close === fence?.id)).sort((a,b) => b.depth - a.depth)[0];
      if (lower) return {row:lower, lane:'lower'};
    }
    const row = rows.sort((a,b) => {
      const rank = item => (item.start < position ? 4 : 0) + (item.kind === 'function' && item.nameEnd === position ? 2 : 0) + (item.end === position ? 1 : 0);
      return rank(b) - rank(a) || b.depth - a.depth || b.end - a.end;
    })[0];
    return row ? {row, lane:'center'} : null;
  }
  read(current) {
    const row = current && this.rows.find(row => row.key === current.key && row.lanes[current.lane]);
    return row ? {row, lane:current.lane} : null;
  }
  move(curr, direction) {
    const active = this.read(curr) || this.near(this.view.caret);
    if (!active) return curr;
    const {row, lane} = active, trail = curr?.trail || [];
    const back = trail.at(-1);
    // The nearest component owns the first upper track of any argument.
    // The next Up from a vacant track addresses the containing function.
    const position=this.view.caret;
    if(lane==='upper'&&direction==='down'&&back?.functionReturn&&back.key===row.key&&!back.outside){
      const at=this.view.map.find(m=>m.id===back.anchor)?.end??back.at;
      return {key:row.key,lane:back.lane,at,trail:trail.slice(0,-1)};
    }
    if(direction==='up'&&row.kind==='function'&&(lane==='center'||lane==='lower')&&row.lanes[lane]?.present&&row.lanes[lane].start<=position&&position<=row.lanes[lane].end){
      const slot=row.lanes[lane];
      const candidates=this.rows.filter(r=>r.key!==row.key&&r.start>=slot.start&&r.end<=slot.end&&
        r.start<position&&position<=r.end&&r.lanes.upper);
      const child=candidates.filter(r=>r.kind==='root-external'&&r.nameEnd===position).sort((a,b)=>b.depth-a.depth)[0]||
        candidates.filter(r=>r.kind!=='root-external').sort((a,b)=>b.depth-a.depth||b.end-a.end)[0];
      const contact={key:row.key,lane,direction,anchor:this.view.map.findLast(m=>m.end<=position)?.id,at:position};
      if(child)return {key:child.key,lane:'upper',trail:[...trail,{...contact,functionTrack:true}]};
      return {key:row.key,lane:'upper',trail:[...trail,{...contact,functionReturn:true}]};
    }
    if(lane==='upper'&&back?.functionTrack){
      const parent=this.rows.find(r=>r.key===back.key);
      if(parent&&direction==='up'&&!row.lanes.upper.present&&!row.lanes.upper.operator)
        return {key:parent.key,lane:'upper',trail:[...trail.slice(0,-1),{...back,functionTrack:false,functionReturn:true}]};
      if(parent&&direction==='down')
        return {key:parent.key,lane:back.lane,trail:trail.slice(0,-1),at:row.lanes.center.at};
    }
    if (lane === 'center' && back && back.direction !== direction) return {...back, trail:trail.slice(0,-1)};
    const order = ['upper','center','lower'];
    const next = order[order.indexOf(lane) + (direction === 'up' ? -1 : 1)];
    if (row.lanes[next]) return {key:row.key, lane:next, trail};
    if (next !== undefined || !row.lanes[lane].present) return curr;
    const slot = row.lanes[lane];
    const child = this.near(slot.end, slot)?.row;
    if (!child || child.key === row.key || !child.lanes[lane]) return curr;
    return {key:child.key, lane, trail:[...trail,{key:row.key,lane,direction}]};
  }
}


// A fraction is a view of one explicit division in the existing BINOD,
// including division in a left-associative chain of same-priority operators.
class DivisionAddresses {
  constructor(view, tree) {
    this.view = view;
    this.nodes = new Map(Array.from(walk(tree), n => [n.id,n]));
    const parents = new Map();
    for (const n of this.nodes.values()) for (const child of children(n)) parents.set(child.id,n);
    this.rows = [];
    for (const n of this.nodes.values()) {
      if (n.kind !== 'binod') continue;
      for (const [index, token] of n.parts.entries()) {
        if (!divisionSign(token)) continue;
        const operator = this.entry(token), left = this.range(n.parts[0]);
        if (!operator || !left?.ids.length) continue;
        const right = n.parts[index+1];
        const fullLowerEnd = this.range(right)?.end ?? operator.end;
        const upperFrame = view.map.find(t => t.end === operator.start && t.autoGroup?.kind === 'numerator' && t.autoGroup.operator === token.id);
        const lowerFrame = view.map.find(t => t.start === operator.end && t.autoGroup?.kind === 'denominator' && t.autoGroup.operator === token.id);
        const upperNode = this.nodes.get(upperFrame?.owner) || (index === 1 ? n.parts[0] : null);
        const lowerNode = this.nodes.get(lowerFrame?.owner) || right;
        const upper = this.slot('numerator',upperNode,this.range(upperNode)?.start ?? left.start,operator.start);
        const lower = this.slot('denominator',lowerNode,operator.end,this.range(lowerNode)?.end ?? operator.end);
        const starts = [left.start], ends = [];
        const cuts = new Set();
        const leftChain = n.parts.slice(0,index);
        const lastSlash = leftChain.findLastIndex(divisionSign);
        for (const part of leftChain.slice(lastSlash < 0 ? 0 : lastSlash+2))
          for (const factor of this.factors(part)) cuts.add(factor.start);
        for (const factor of this.factors(right)) if (factor.end < fullLowerEnd || factor.explicit) ends.push(factor);
        if (lower.outerEnd < fullLowerEnd) ends.push({start:operator.end,end:fullLowerEnd});
        const collectEnds = (parent, after) => {
          for (let k=after+1;k<parent.parts.length;k++) {
            const part = parent.parts[k];
            if (divisionSign(part) || part?.hole || part?.kind === 'binod' && part.parts.some(divisionSign)) return false;
            const range = this.range(part);
            if (range?.ids.length) {
              ends.push({start:range.start,end:range.end,explicit:parent.parts[k-1]?.role === 'operator'});
              for (const factor of this.factors(part)) if (factor.end < range.end || factor.explicit) ends.push(factor);
            }
          }
          return true;
        };
        let following = lower.present && collectEnds(n,index+1);
        let child = n;
        for (let parent = parents.get(child.id); parent; parent = parents.get(child.id)) {
          if (parent.kind !== 'binod' || !['+','-','−'].includes(parent.meta.operator)) break;
          const slot = parent.parts.indexOf(child);
          for (const prior of parent.parts.slice(0,slot)) {
            const range = this.range(prior);
            if (range?.ids.length) starts.push(range.start);
          }
          if (following) following = collectEnds(parent,slot);
          child = parent;
        }
        this.rows.push({id:token.id, owner:n.id, operator, upper, lower, ends, cuts, leftStart:left.start, fullLowerEnd,
          starts:[...new Set(starts)].sort((a,b) => a-b)});
      }
    }
  }
  entry(t) { return t && this.view.map.find(m => m.id === t.id); }
  range(n) { return n && this.view.ranges.get(n.id); }
  *factors(node, explicit = false) {
    // Exponents, signs, groups and names are indivisible at this level.
    const range = this.range(node);
    if (!range?.ids.length) return;
    if (node?.kind === 'quantity' || productNode(node) && !node.parts.some(divisionSign)) {
      if (explicit) yield {start:range.start,end:range.end,explicit};
      for (const [i, part] of node.parts.entries()) if (isNode(part))
        yield* this.factors(part,node.parts[i-1]?.role === 'operator');
      return;
    }
    yield {start:range.start,end:range.end,explicit};
  }
  slot(role, node, start, end) {
    const group = node?.kind === 'expression' && node.meta.grouped;
    const open = group && this.entry(node.parts.find(t => t.role === 'open'));
    const close = group && this.entry(node.parts.findLast(t => t.role === 'close'));
    const first = open ? open.end : start, last = close ? close.start : end;
    return {role, node:node?.id, start:first, end:last, at:last, outerStart:start, outerEnd:end,
      present:last>first, bounded:!!(open && close), open:open?.id, close:close?.id};
  }
  read(state) { return this.rows.find(row => row.id === state?.division); }
  near(direction, position, within = null) {
    const choices = [];
    for (const row of this.rows) {
      if (within && (row.leftStart < within.start || row.fullLowerEnd > within.end)) continue;
      const {operator, lower, starts, cuts} = row;
      if (direction === 'down') {
        const afterSign = position === operator.end;
        const endpoint = row.ends.find(part => part.explicit && part.start === position) || row.ends.find(part => part.end === position);
        const inBounds = !within || (endpoint?.end ?? lower.outerEnd) <= within.end;
        if (inBounds && (endpoint || operator.end <= position && position <= lower.outerEnd))
          choices.push({row,lane:'lower',endpoint,forced:afterSign || !!(endpoint?.explicit && endpoint.start === position),distance:position-operator.end});
      }
      if (direction === 'up' && (position === operator.end || starts[0] <= position && position <= operator.start)) {
        // At the slash use the beginning of the additive scope. An address
        // earlier in that scope can select a shorter, operand-aligned start.
        const from = position === operator.end ? starts[0] : cuts.has(position) ? position : starts.findLast(start => start <= position);
        choices.push({row, lane:'upper', from, distance:Math.abs(operator.start-position)});
      }
    }
    return choices.sort((a,b) => a.distance-b.distance || b.row.starts[0]-a.row.starts[0])[0] || null;
  }
}
