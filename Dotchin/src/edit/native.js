// Native input (IME, autofill, and browsers with non-cancelable beforeinput)
// reports a changed textarea. Recover the splice at the original selection
// before falling back to a code-point diff. Repeated glyphs otherwise move the
// edit to a different token with the same spelling.
function nativeReplacement(before,value,caret){
  const {text,start,end}=before;
  if(text===value)return null;
  const splice=(from,to)=>{
    const tail=value.length-(text.length-to);
    if(tail>=from&&isSymbolOffset(text,from)&&isSymbolOffset(text,to)&&isSymbolOffset(value,tail)&&
      value.startsWith(text.slice(0,from))&&value.endsWith(text.slice(to))){
      return {start:from,end:to,text:value.slice(from,tail)};
    }
    return null;
  };
  const atSelection=splice(start,end);
  if(atSelection)return atSelection;
  const removed=text.length-value.length;
  if(removed>0&&start===end&&caret<=start&&start<=caret+removed){
    const atCaret=splice(caret,caret+removed);
    if(atCaret)return atCaret;
  }
  const old=Array.from(text),next=Array.from(value);
  let first=0,last=old.length,newLast=next.length;
  while(first<last&&first<newLast&&old[first]===next[first])first++;
  while(last>first&&newLast>first&&old[last-1]===next[newLast-1]){last--;newLast--;}
  return {start:old.slice(0,first).join('').length,end:old.slice(0,last).join('').length,text:next.slice(first,newLast).join('')};
}
