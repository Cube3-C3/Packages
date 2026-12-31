function replay(field,steps) {
  function act(event){
    field.act(event);
    if(field.root?.classList.contains('fatal'))throw Error('Ошибка редактора');
  }
  for(const [,value] of steps){
    const v=field.editor.view();
    if(Array.isArray(value)){
      for(const text of value){
        const {caret:start,selectionEnd:end}=field.editor.view();
        act({type:'REPLACE',start,end,text,origin:'USER'});
      }
    }else if(typeof value==='object')act({...value});
    else if(typeof value==='number'||value==='comma')act({type:'FOCUS',position:value==='comma'?v.text.indexOf(','):value});
    else if(value==='before')act({type:'FRACTION_FOCUS',key:v.fractionRoute.points.find(p=>p.edge==='before').key});
    else if(value==='back'||value==='del'){
      const back=value==='back',p=v.caret;
      act({type:v.fractionAddress?'FRACTION_DELETE':'DELETE',direction:back?'backward':'forward',
        start:back?(v.map.findLast(t=>t.end<=p)?.start??p):p,end:back?p:(v.map.find(t=>t.start>=p)?.end??p)});
    }else act({type:'INSERT',text:value,origin:[...value].length===1?'USER':'PASTE'});
  }
  const v=field.editor.view();
  const waiting=v.states.zones.find(z=>z.kind==='pair');
  const pending=v.map.find(t=>t.id===waiting?.causes[0]);
  return {text:v.text,complete:v.complete,register:v.spatial?.role,vacancies:v.obligations?.filter(z=>z.kind==="operand").length,edge:v.fractionAddress?.edge,caret:v.caret,rejected:!!v.rejection,waiting:pending?.start,
    history:field.editor.history.length};
}
module.exports=replay;
