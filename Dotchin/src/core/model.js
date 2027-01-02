// module: model.js
const isNode = p => !!p?.kind;
const isToken = p => !!p?.char;
const hole = (anchor, role = 'operand') => ({ hole: true, id: `hole:${anchor}:${role}`, role });
const children = n => n.parts.filter(isNode);
const digits = n => n.parts.filter(p => isToken(p) && p.role === 'digits');
const walk = function* (n) { if (!isNode(n)) return; yield n; for (const p of n.parts) if (isNode(p)) yield* walk(p); };
// The function is the semantic base. Its argument symbols still follow the
// exponent on the input line, so the source traversal has its own order.
const characters = function* (n) {
  if (isToken(n)) yield n;
  else if (n?.meta?.powerOfFunction) {
    const [fn, operator, exponent] = n.parts;
    yield* characters(fn.parts[0]);
    yield* characters(operator);
    yield* characters(exponent);
    yield* characters(fn.parts[1]);
  } else if (isNode(n)) for (const p of n.parts) yield* characters(p);
};
const nodeText = n => [...characters(n)].map(t => t.char).join('');
const statementOperators = R => [...R.comparison,R.membership.operator,...R.logical];
const vacantOperand = f => f.expecting && f.target?.hole && !f.exp.parts.includes(f.target);
const divisionSign = t => t?.role === 'operator' && ['/', '÷'].includes(t.char);
const productNode = n => n?.kind === 'binod' && ['*','×','·',':','/','÷'].includes(n.meta.operator);
const signedPrefix = n => n?.kind === 'unod' && n.meta.position === 'prefix' && ['+', '-', '−', '±'].includes(n.parts[0]?.char);

// Both source-driven and spatial groups propose ordinary paired symbols.
// The only difference is the cause that decides whether the pair still applies.
function pairedFrame(open, close, content, allocate, group = null) {
  const left = allocate(open, 'left'), right = allocate(close, 'right');
  if (group) {
    left.autoGroup = {...group, id:left.id, side:'left'};
    right.autoGroup = {...group, id:left.id, side:'right'};
  }
  right.pairedWith = left.id;
  right.spatialFence = true;
  return [left, ...content, right];
}
function oneEnclosure(chars, groups) {
  if (!Object.hasOwn(groups,chars[0])) return false;
  if (chars.length === 1) return true;
  const pending = [], closes = Object.values(groups);
  for (const [i,char] of chars.entries()) {
    if (Object.hasOwn(groups,char)) pending.push(groups[char]);
    else if (closes.includes(char) && pending.pop() !== char) return false;
    if (!pending.length) return i === chars.length-1;
  }
  return false;
}
const argumentSlots = list => list.parts.filter(part => isNode(part) || part?.hole);
const signatureOf = (R, name) => Object.hasOwn(R.functions, name) ? R.functions[name] : null;
const membershipList = n => n?.kind === 'argument_list' && n.meta.purpose === 'membership';
