// Клик и перетаскивание: ближайшее место с учётом вертикали. Нет «зон» по юнитам,
// поэтому тонкая черта дроби, «^», знак корня больше не нужно попадать точно.
// Для перетаскивания можно передать текущее место: оно удерживается, пока другое
// не станет заметно ближе (гистерезис).
function hit(field,cx,cy,sticky=null){
  const base=rect(field.content),x=cx-base.left,y=cy-base.top,L=measure(field);
  const gap=p=>{const dx=Math.abs(x-p.x),dy=y<p.y?p.y-y:y>p.y+p.height?y-p.y-p.height:0;return dx*dx+dy*dy*2;};
  let best=null,score=Infinity;for(const p of L.places){const s=gap(p);if(s<score){best=p;score=s;}}
  const held=sticky&&L.places.find(p=>p.position===sticky.position&&p.members.some(m=>sticky.members.some(n=>n.key===m.key&&n.edge===m.edge)));
  if(held&&held!==best&&gap(held)<=score+STICKY)best=held;
  return {position:best.position,place:best};
}
function unitAt(field,cx,cy){
  const base=rect(field.content),x=cx-base.left,y=cy-base.top;let found=null,score=Infinity;
  for(const u of measure(field).units){
    const r=u.rect,dx=Math.max(r.left-x,0,x-r.right),dy=Math.max(r.top-y,0,y-r.bottom),s=dx*dx+dy*dy*5+(u.kind==='glyph'||u.kind==='hole'?0:.4);
    if(s<score){found=u;score=s;}
  }
  return found;
}

// Вертикаль внутри конструкции: из числителя вниз — знаменатель, из знаменателя вверх — числитель,
// из основания вверх — показатель и т.д. Берём соседний блок той же конструкции и в нём ближайший столбец.
const PAIRED=new Set(['mfrac','msup','msub','msubsup','mroot']);
function verticalPeer(field,current,sign,x){
  const places=measure(field).places,mid=r=>(r.top+r.bottom)/2;
  for(let n=current.members[0].el;n&&n!==field.formula;n=n.parentElement){
    const parent=n.parentElement;if(!parent||parent===field.formula)break;if(!PAIRED.has(parent.localName))continue;
    const own=mid(rect(n));
    const peers=[...parent.children].filter(c=>c!==n).map(c=>({c,d:sign*(mid(rect(c))-own)})).filter(o=>o.d>2).sort((a,b)=>a.d-b.d);
    for(const {c} of peers){
      const inside=places.filter(p=>p.members.some(m=>m.el&&c.contains(m.el)));
      if(inside.length)return inside.sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x))[0];
    }
  }
  return null;
}
