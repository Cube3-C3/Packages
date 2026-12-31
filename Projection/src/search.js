// The draft query only touches text results. Applying it to cards is explicit.
let searchModel,searchIndex;
const input=$('search'),popup=$('searchPopup'),results=$('searchResults');

function refreshSearch(model){
 searchModel=model;
 searchIndex=null;
 const chip=$('searchChip');
 chip.hidden=!filter.search;
 chip.textContent=filter.search?t('Поиск','Search')+' · '+filter.search+' ×':'';
 $('applySearch').textContent=t('В ленте','In feed');
 $('clearSearch').setAttribute('aria-label',t('Очистить поиск','Clear search'));
 input.setAttribute('aria-label',t('Поиск знаний','Search knowledge'));
 input.placeholder=t('Формула, величина, исследователь…','Formula, quantity, researcher…');
 if(!$('searchPanel').hidden&&!popup.hidden)showResults();
 else results.replaceChildren();
}

function buildSearchIndex(){
 // A previous explicit feed filter must not constrain the next query.
 const ordinary=filter.search?rows.filter(matchesContext):searchModel.ordinary;
 const studies=filter.search?studyRecords().filter(matchesContext):searchModel.studies;
 const entries=[],authors=new Set();
 for(const row of [...ordinary,...studies]){
  for(const credit of history(row).allCredits)authors.add(credit.person_id);
  entries.push({row,id:row.id,name:title(row),text:searchText(row)});
 }
 const grouped=filter.search
  ?[...studyCollections(studyRecords(),''),...composeCards(ordinary,rows)]
  :searchModel.hits;
 for(const row of grouped){
  if(!row.knowledgePost&&!row.operationMembers&&!row.circuitPairs&&!row.studyMembers)continue;
  const name=title(row);
  entries.push({row,id:row.id,name,text:normalizeSearch([row.id,name,label(row.knowledgePost?.description||row.raw.description),...(row.studyMembers||[]).map(searchText)])});
 }
 for(const id of authors){
  const name=personName(id);
  entries.push({person:id,id,name,text:normalizeSearch([id,name,people[id]?.name])});
 }
 return entries.map(entry=>({...entry,
  normalizedName:normalizeSearch(entry.name),normalizedId:normalizeSearch(entry.id)
 }));
}

function openResult(item,origin,query){
 if(item.person)return openAuthor(item.person);
 let row=item.row;
 if(row.studyMembers){
  if(filter.search){filter.search='';render();origin=input;}
  row=hits.find(r=>r.key===row.key)||row;
 }
 if(row.source==='etudes'){
  // Vertical scene navigation uses the actual shelf objects.
  if(!studyEntries.some(r=>r.key===row.key)){
   filter.search='';
   render();
   origin=input;
  }
  row=studyEntries.find(r=>r.key===row.key);
  if(!row)return;
 }
 openPost(row,origin,true,isQuantity(row)?quantityContextFor(row,query):null);
}

function showResults(){
 const query=normalizeSearch(input.value);
 results.replaceChildren();
 popup.hidden=!query||!searchModel;
 if(popup.hidden)return;
 searchIndex??=buildSearchIndex();
 const found=[];
 for(const item of searchIndex){
  const {normalizedName:name,normalizedId:id}=item;
  if(!item.text.includes(query)&&!name.includes(query))continue;
  const rank=id===query||name===query?0:name.startsWith(query)?1:id.startsWith(query)?2:name.includes(query)?3:4;
  found.push({item,rank});
 }
 found.sort((a,b)=>a.rank-b.rank);
 $('searchCount').textContent=found.length?t('Найдено','Found')+' · '+found.length:t('Ничего не найдено','No results');
 popup.scrollTop=0;
 function page(start){
  for(const {item} of found.slice(start,start+25)){
   const row=item.row;
   const name=row&&isQuantity(row)?notationName(quantityContextFor(row,query).name)||item.name:item.name;
   const link=button(null,()=>openResult(item,link,query));
   link.dataset.key=row?.key||'person:'+item.person;
   link.append(make('span',name),make('small',item.person?t('Исследователь','Researcher'):category(row)+' · '+item.id));
   results.append(link);
  }
  if(start+25<found.length){
   const more=button(t('Показать ещё','Show more'),()=>{
    more.remove();page(start+25);results.children[start+25]?.focus();
   });
   results.append(more);
  }
 }
 page(0);
}
function toggleSearch(open){
 $('searchPanel').hidden=!open;
 $('searchToggle').setAttribute('aria-pressed',String(open));
 popup.hidden=true;
 if(open){
  setContextMenu(false);
  revealTopicBar();
  input.focus({preventScroll:true});
  showResults();
 }else input.value=filter.search||'';
}
$('searchToggle').onclick=()=>fromPost(()=>toggleSearch($('searchPanel').hidden));
input.oninput=showResults;
input.onclick=showResults;
$('applySearch').onclick=()=>{
 filter.search=input.value.trim();
 popup.hidden=true;
 limit=18;render();window.scrollTo(0,0);revealTopicBar();
};
$('searchChip').onclick=$('clearSearch').onclick=()=>{
 input.value='';popup.hidden=true;
 if(filter.search){filter.search='';limit=18;render();}
 input.focus({preventScroll:true});
};
document.addEventListener('pointerdown',e=>{
 if(!opened&&!$('searchPanel').contains(e.target))popup.hidden=true;
});
$('searchPanel').addEventListener('keydown',e=>{
 if(e.isComposing)return;
 if(e.key==='Escape'){
  e.preventDefault();
  if(popup.hidden){toggleSearch(false);$('searchToggle').focus({preventScroll:true});}
  else{popup.hidden=true;input.focus({preventScroll:true});}
 }else if(e.target===input&&e.key==='Enter'){
  e.preventDefault();if(!popup.hidden)results.firstElementChild?.click();
 }else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
  e.preventDefault();
  if(popup.hidden)showResults();
  const next=e.key==='ArrowDown'?e.target===input?results.firstElementChild:e.target.nextElementSibling:e.target.previousElementSibling;
  (next||input).focus();
 }
});
