// The two models express topology. Quantity selection is context within a model,
// never a separate page; context and law come from the registered pair.
function circuitDiagram(topology,pair){
 const fig=make('figure',null,'circuit-model'),svg=geometrySvg('svg',{viewBox:'0 0 360 200',role:'img','aria-label':t(topology==='series'?'Последовательное соединение':'Параллельное соединение',topology==='series'?'Series connection':'Parallel connection')+' · '+pair.symbol});
 fig.dataset.topology=topology;fig.dataset.quantity=pair.id;
 const wire=(d,cls='circuit-wire')=>svg.append(geometrySvg('path',{d,class:cls,fill:'none'}));
 const node=(x,y)=>svg.append(geometrySvg('circle',{cx:x,cy:y,r:4,class:'circuit-node'}));
 const label=(x,y,text,cls='circuit-model-label')=>svg.append(geometrySvg('text',{x,y,class:cls,'text-anchor':'middle'},text));
 const part=(x,y,i)=>{
  // Generic two-terminal elements; only C and L use their specific schematic symbols.
  const k=pair.symbol;
  if(k==='C'){wire(`M${x-32} ${y} H${x-6} M${x+6} ${y} H${x+32}`);wire(`M${x-6} ${y-15} V${y+15} M${x+6} ${y-15} V${y+15}`,'circuit-element');}
  else if(k==='L'){wire(`M${x-32} ${y} h8 `+Array.from({length:4},()=> 'a6 9 0 0 1 12 0').join(' ')+' h8','circuit-element');}
  else {wire(`M${x-32} ${y} h8 M${x+24} ${y} h8`);svg.append(geometrySvg('rect',{x:x-24,y:y-12,width:48,height:24,rx:2,class:'circuit-element',fill:'none'}));}
  const symbol=k+(i===1?'₁':'₂');
  if(k==='I'){
   const arrowY=y-30;wire(`M${x-32} ${arrowY} h64 M${x+24} ${arrowY-5} l8 5 -8 5`,'circuit-focus');
   label(x,arrowY-6,symbol);
  }else if(k==='U'){
   const markY=y-23;wire(`M${x-32} ${markY+5} v-5 h64 v5`,'circuit-focus');
   label(x,markY-5,symbol);
  }else label(x,y-22,symbol);
 };
 if(topology==='series'){
  wire('M25 100 H85 M149 100 H211 M275 100 H335');part(117,100,1);part(243,100,2);
  node(25,100);node(335,100);
 }else{
  wire('M25 100 H75 V65 H148 M212 65 H285 V145 H212 M148 145 H75 V100 M285 100 H335');
  part(180,65,1);part(180,145,2);node(25,100);node(335,100);node(75,100);node(285,100);
 }
 if(pair.symbol==='U')wire('M25 176 v-5 H335 v5','circuit-focus');
 if(pair.symbol==='I')wire('M25 112 h42 m-8 -5 l8 5 -8 5','circuit-focus');
 label(180,192,pair.symbol+'₀');
 fig.append(svg);return fig;
}
function circuitSeries(el,row){
 const pairs=row.circuitPairs,topologies=['series','parallel'],names=[t('Последовательно','Series'),t('Параллельно','Parallel')];
 const header=make('header'),bar=make('div',null,'series-bar'),labelBox=make('div',null,'series-label');
 const stage=make('div',null,'series-stage'),body=make('section',null,'series-body circuit-series-body'),contexts=make('nav',null,'series-contexts circuit-series-contexts');
 const query=normalizeSearch(filter.search);
 const matched=pairs.find(p=>query&&[p.symbol,p.series.id,p.parallel.id,circuitPairName(p)].some(v=>normalizeSearch(v)===query));
 let page=matched&&normalizeSearch(matched.parallel.id)===query?1:0,active=Math.max(0,pairs.findIndex(p=>p.id===(matched?.id||circuitChoice)));
 header.append(make('h1',title(row)),el.querySelector('.heart'));
 el.className='study-view series';el.replaceChildren(header,bar,stage,contexts);stage.append(body);stage.tabIndex=0;stage.setAttribute('aria-live','polite');
 const index=studyEntries.findIndex(r=>r.key===row.key),vertical=studyTrack(el,index);
 const left=button('‹',()=>move('x',-1),'series-arrow'),right=button('›',()=>move('x',1),'series-arrow');
 left.setAttribute('aria-label',t('Предыдущая модель','Previous model'));right.setAttribute('aria-label',t('Следующая модель','Next model'));
 bar.append(left,labelBox,right);
 const contextButtons=pairs.map((pair,i)=>{
  const b=button(pair.symbol,()=>{active=i;circuitChoice=pair.id;draw()},'series-thumb circuit-series-context');
  b.dataset.quantity=pair.id;b.setAttribute('aria-label',circuitPairName(pair));return b;
 });contexts.append(...contextButtons);
 function paint(target,i){
  const pair=pairs[active],law=pair[topologies[i]],form=activeForm(law,true);
  const formula=button(null,()=>openPost(law,formula,true,null,form),'knowledge-rule-open circuit-law-open');
  formula.dataset.law=law.id;formula.setAttribute('aria-label',title(law));
  const zone=make('div',null,'formula-zone');renderFormula(law,zone,form,false);formula.append(zone,make('span',title(law),'caption'));
  target.replaceChildren(headingFor(names[i]),circuitDiagram(topologies[i],pair),formula);
  settle(target);
 }
 function headingFor(name){return make('h3',name);}
 function draw(){
  labelBox.replaceChildren(seriesPosition(2,page));
  left.disabled=page===0;right.disabled=page===1;
  contextButtons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===active)));
  paint(body,page);
 }
 const horizontal=pageTrack(body,'X',d=>{
  if(!topologies[page+d])return null;const next=make('section',null,'series-body circuit-series-body');paint(next,page+d);return next;
 },d=>{page+=d;draw()});
 const trackFor=axis=>axis==='y'?vertical:horizontal;
 function move(axis,d){trackFor(axis).finish(d);}
 bindSceneNavigation(stage,move,(axis,delta)=>trackFor(axis).drag(delta));el.navigateScene=move;draw();return el;
}
