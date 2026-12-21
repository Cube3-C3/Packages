async function loadKnowledge(branch,fetcher,previous,local,scenes){
 const source=await D.load(branch,fetcher,previous,local);
 if(source===previous && previous.etudes===scenes)return previous;
 const {data}=source;
 const registry=MatchinML.registryFrom(data.blocks);
 const rows=D.records(data);
 const neighbors=validateContent(rows,data.knowledgeContexts);
 const catalog=scenes?.studyCatalog(data.knowledgeContexts,data.formulas.formulas);
 const people={};
 for(const file of Object.values(data))Object.assign(people,file.history_people||{});
 return Object.freeze({
  ...source,registry,rows,neighbors,people,...indexKnowledge(rows),
  policy:data.contentPolicy,etudes:catalog?{...scenes,...catalog}:scenes
 });
}

function installKnowledge(next){
 snapshot=next;
 ({rows,registry,neighbors,people,quantityIndex,lawIndex,reverseIndex,
   policy:ProjectionContentPolicy,etudes}=next);
 etudesLoadError=!etudes;
}
