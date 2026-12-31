'use strict';

// Each row is a finished attempt. The cursor marks the last viewed prefix.
function installAttemptStatistics(el){
  const key='matchin.attempts.v1',limit=15*60*1000;
  let attempts=[],seen=0,local=!document.documentElement.classList.contains('tour-stage');
  const panel=document.querySelector('#statistics'),body=panel.querySelector('tbody');
  const button=document.querySelector('#show-statistics');
  button.addEventListener('pointerdown',event=>event.preventDefault());

  function read(){
    if(!local)return;
    try{
      const data=JSON.parse(localStorage.getItem(key)||'{"attempts":[],"seen":0}');
      if(!Array.isArray(data.attempts)||!data.attempts.every(a=>a&&typeof a.topic==='string'&&
        typeof a.solved==='boolean'&&Number.isFinite(a.ms)&&a.ms>=0&&a.ms<=limit))throw Error();
      attempts=data.attempts;
      seen=Number.isInteger(data.seen)&&data.seen>=0&&data.seen<=attempts.length?data.seen:0;
    }catch{local=false;}
  }
  function save(){
    if(local)try{localStorage.setItem(key,JSON.stringify({attempts,seen}));}catch{local=false;}
    panel.querySelector('.statistics-storage').hidden=local;
  }
  const time=seconds=>[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
  function totals(rows){
    const groups=new Map();
    for(const {topic,solved,ms} of rows){
      const group=groups.get(topic)||{solved:0,count:0,ms:0};
      group.count++;group.ms+=ms;
      if(solved)group.solved++;
      group.average=Math.round(group.ms/group.count/1000);
      groups.set(topic,group);
    }
    return groups;
  }
  function cell(value,delta,unit=''){
    const td=el('td',null,String(value));
    if(unit&&delta>0)td.className='slower';
    if(delta)td.append(el('small',null,(delta>0?'+':'−')+Math.abs(delta)+unit));
    return td;
  }
  function render(){
    const prior=totals(attempts.slice(0,seen));
    body.replaceChildren();
    for(const [topic,group] of totals(attempts)){
      const row=el('tr'),name=el('th',null,topic),old=prior.get(topic);
      name.scope='row';
      const expired=group.count-group.solved;
      if(expired)name.append(el('small',null,'Тайм-ауты · '+expired));
      row.append(name,cell(group.solved,group.solved-(old?.solved||0)),
        cell(time(group.average),old?group.average-old.average:0,' с'));
      body.append(row);
    }
    panel.querySelector('table').hidden=!attempts.length;
    panel.querySelector('.statistics-empty').hidden=!!attempts.length;
    panel.querySelector('.statistics-storage').hidden=local;
  }
  panel.addEventListener('beforetoggle',event=>{
    if(event.newState==='open'){read();render();}
    else{seen=attempts.length;save();}
  });
  window.addEventListener('storage',event=>{
    if(event.key===key&&panel.matches(':popover-open')){read();render();}
  });
  function add(field,solved){
    read();
    attempts.push({topic:field.topic,id:field.task.id,solved,ms:solved?Math.max(0,field.finishedAt-field.startedAt):limit});
    save();
    if(panel.matches(':popover-open'))render();
  }
  return {limit,add,time};
}
