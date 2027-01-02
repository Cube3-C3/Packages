  // The keyboard may deliver one letter at a time. Keep unfinished words
  // outside the algebra and commit only canonical links to edit history.
  logicalInput(event) {
    const pending=this.logicalDraft;
    this.logicalDraft=null;
    if(pending && ['DELETE','FRACTION_DELETE'].includes(event.type) && event.direction!=='forward'){
      if(pending.word.length)this.logicalDraft={...pending,word:pending.word.slice(0,-1)};
      return null;
    }
    if(!['INSERT','REPLACE'].includes(event.type)||!event.text)return event;
    const start=event.start??event.position??this.caret,end=event.end??event.position??this.selectionEnd;
    const words=this.registry.logicalWords;
    const text=event.text.replace(/ (или|и|and|or) */giu,(_,word)=>words[word.toUpperCase()]);
    if(start!==end)return {...event,text};
    const left=this.projection().text.slice(0,start);
    if(!pending?.word&&text===' '&&!left.endsWith(',')){
      if(this.registry.logical.includes(left.at(-1)))return null;
      const exit=this.spatialExit(this.spatialAddress(),start,end);
      if(this.proposalsAt(exit?.position??this.statementEnd(start)).some(p=>p.law==='collection.link')){
        this.logicalDraft={word:'',start};
        this.lastRejection=null;
        return null;
      }
    }
    // И is also the prefix of ИЛИ. Keep keyboard words outside history
    // until the delimiter or the first character of the next statement.
    if(pending?.start===start){
      const word=pending.word+text,key=word.toUpperCase();
      if(Object.keys(words).some(w=>w.startsWith(key))){
        this.logicalDraft={start,word};
        return null;
      }
      const link=words[pending.word.toUpperCase()];
      if(link)return {...event,text:link+text.trimStart()};
      if(pending.word)return {...event,text:pending.word+text};
    }
    return {...event,text};
  }
