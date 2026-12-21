// Give immediate feedback on controls, commit only the last state in a burst.
let contextTimer,resetPosition=false;
function scheduleContext(resetScroll=true){
 saveContext();
 limit=18;
 resetPosition||=resetScroll;
 clearTimeout(contextTimer);
 popup.hidden=true;
 renderContextMenu();renderFilters();renderTopics();
 contextTimer=setTimeout(()=>{
  const toStart=resetPosition;
  render();
  if(toStart)window.scrollTo({top:0,behavior:'instant'});
  revealTopicBar();
  if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
   for(const id of ['feed','quantityShelf','researchers']){
    $(id).animate([{opacity:.55,filter:'blur(2px)'},{opacity:1,filter:'blur(0px)'}],
     {duration:185,easing:'ease-out'});
   }
  }
 },80);
}
