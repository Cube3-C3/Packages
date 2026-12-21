function postHeader(el,row,post){
 const top=make('div',null,'card-head');
 const heart=button(null,()=>{
  heart.setAttribute('aria-pressed',String(toggleFavorite(row.key)));
  if(post||opened)syncFavorite(row.key);
  else if(view==='favorites')render();
 },'icon-btn heart');
 heart.dataset.favoriteKey=row.key;
 heart.setAttribute('aria-label',t('В избранное','Favorite'));
 heart.setAttribute('aria-pressed',String(favs.has(row.key)));
 heart.append(heartIcon());
 top.append(heart);
 el.append(top);
 return top;
}

function bindPostOpen(el,row){
 el.dataset.openable='';
 el.addEventListener('click',e=>{
  if(e.target.closest('button,a,input,select,summary,details')||getSelection()?.toString())return;
  openPost(row,el);
 });
}
