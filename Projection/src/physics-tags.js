function renderPhysicsTags(row){
 const domains=rowDomains(row);
 const names=topicDefs().filter(tag=>tag.group==='physics'&&[...domains].some(domain=>tag.allowed.has(domain))).map(tag=>tag.name);
 return names.length?make('p',names.join(' · '),'caption'):null;
}
