// Pull refresh uses the existing JSON loader and never reloads the document.
const PULL_REFRESH_PX=80;
function pullDirection(dx,dy){return Math.abs(dx)>12&&Math.abs(dx)>=Math.abs(dy)?'horizontal':dy< -12?'up':dy>12&&dy>Math.abs(dx)*1.25?'down':'pending';}
let pull=null,pullBusy=false,pullHideTimer;
function pullMessage(message){const status=$('pullStatus');clearTimeout(pullHideTimer);status.textContent=message;status.hidden=!message;}
function pullAvailable(){return !opened&&window.scrollY<=0&&!$('refresh').disabled&&!pullBusy&&$('settings').hidden;}
document.addEventListener('touchstart',e=>{
 pull=null;
 if(e.touches.length!==1||!pullAvailable()||e.target.closest('#contextMenu,#settings,.dock,#searchPanel,input,select,textarea'))return;
 const p=e.touches[0];pull={x:p.clientX,y:p.clientY,id:p.identifier,dy:0,active:false};
},{passive:true});
document.addEventListener('touchmove',e=>{
 if(!pull)return;
 if(e.touches.length!==1||!pullAvailable()){pull=null;pullMessage('');return;}
 const p=e.touches[0];if(p.identifier!==pull.id){pull=null;pullMessage('');return;}
 const dx=p.clientX-pull.x,dy=p.clientY-pull.y,direction=pullDirection(dx,dy);
 if(!pull.active&&(direction==='horizontal'||direction==='up')){pull=null;return;}
 if(!pull.active&&direction!=='down')return;
 if(dy>0){pull.active=true;pull.dy=dy;if(e.cancelable)e.preventDefault();closeContextOnScroll();pullMessage(dy>=PULL_REFRESH_PX?t('Отпустите для обновления','Release to refresh'):t('Потяните для обновления','Pull to refresh'));}
 else{pull.dy=0;pullMessage('');}
},{passive:false});
document.addEventListener('touchcancel',()=>{pull=null;if(!pullBusy)pullMessage('');},{passive:true});
document.addEventListener('touchend',async e=>{
 if(!pull)return;
 const gesture=pull;pull=null;
 if(!gesture.active||gesture.dy<PULL_REFRESH_PX||e.touches.length||!pullAvailable()){pullMessage('');return;}
 pullBusy=true;pullMessage(t('Обновление данных…','Refreshing data…'));
 const success=await refresh();
 pullBusy=false;pullMessage(success?t('Данные обновлены','Data updated'):t('Не удалось обновить данные','Could not refresh data'));
 pullHideTimer=setTimeout(()=>pullMessage(''),1800);
},{passive:true});
