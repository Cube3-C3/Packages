'use strict';

// Projection has its own document and history. Keep Matchin mounted, including
// live editor addresses, proof sessions and the focus that opened the dialog.
function installReference(link,onPause,onResume){
  const dialog=document.createElement('dialog'),back=document.createElement('button');
  dialog.id='projection-view';
  dialog.setAttribute('aria-label','Справочник Projection');
  back.type='button';back.textContent='← Вернуться в Matchin';
  dialog.append(back);document.body.append(dialog);
  let frame=null,leaving=false;
  function show(){
    if(frame)return;
    onPause();
    frame=document.createElement('iframe');
    frame.title='Projection';
    frame.src=link.href;
    frame.addEventListener('load',()=>{
      // The toolbar also works if the browser isolates local file origins.
      const doc=frame?.contentDocument;
      if(!doc)return;
      doc.querySelector('.matchin-link')?.addEventListener('click',leave);
      doc.defaultView.addEventListener('popstate',()=>{
        if(leaving&&!doc.defaultView.navigation)history.back();
      });
    });
    dialog.append(frame);
    dialog.showModal();
  }
  function hide(){
    if(!frame)return;
    frame.remove();frame=null;leaving=false;
    dialog.close();
    onResume();
  }
  function leave(event){
    event.preventDefault();
    if(!frame||leaving)return;
    leaving=true;
    // An open Projection post also adds a joint session history entry.
    // Traverse those entries while the frame is still attached.
    const depth=frame.contentDocument?.defaultView.navigation?.currentEntry?.index;
    history.go(-1-Math.max(0,depth??0));
  }
  link.addEventListener('pointerdown',event=>event.preventDefault());
  link.addEventListener('click',event=>{
    event.preventDefault();
    if(frame)return;
    history.pushState({matchinReference:true},'','#projection');
    show();
  });
  back.addEventListener('click',leave);
  dialog.addEventListener('cancel',leave);
  window.addEventListener('popstate',event=>event.state?.matchinReference?show():hide());
  if(history.state?.matchinReference)show();
}
