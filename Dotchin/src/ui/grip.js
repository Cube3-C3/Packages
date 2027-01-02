
// Only two separate taps on the same revision can erase the input.
function gripTaps(field){
  const {grip,editor}=field;
  const label=grip.getAttribute('aria-label'),title=grip.title;
  let armed=null,timer;
  function reset(){
    clearTimeout(timer);armed=null;grip.classList.remove('clear-armed');
    grip.title=title;grip.setAttribute('aria-label',label||title);
  }
  function begin(){
    const at=performance.now(),revision=editor.view().revision;
    const deadline=armed?.revision===revision?armed.until:0;
    reset();
    return {at,revision,deadline};
  }
  function finish(tap){
    const now=performance.now(),v=editor.view();
    if(tap.moved||now-tap.at>320||tap.revision!==v.revision||!v.text||field.taskCompleted||field.removed||field.softDeleted)return;
    if(now<tap.deadline){
      field.act({type:'REPLACE',start:0,end:v.text.length,text:'',origin:'USER'});
      field.focus();return;
    }
    armed={revision:v.revision,until:now+1000};
    grip.classList.add('clear-armed');
    grip.title='Коснитесь ещё раз, чтобы очистить поле';
    grip.setAttribute('aria-label',grip.title);
    timer=setTimeout(reset,1000);
  }
  return {begin,finish,reset};
}
