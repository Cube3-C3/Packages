function title(row){if(row.source==='etudes'||row.source==='study-collection')return label(row.raw.name);if(row.knowledgePost)return label(row.knowledgePost.name);if(row.circuitPairs)return circuitTitle();if(row.operationMembers)return bothSidesTitleFor(row.operationCollection);if(row.source==='unit-filter')return t('Единицы: ','Units: ')+row.unit.symbol;if(row.source==='collection')return t('Величины','Quantities');const r=row.raw;if(row.source==='quantities')return notationName(relevanceUsages(row,feedUsages(row))[0]?.name)||row.id;if(row.source==='blocks')return label(r.name)||row.id;if(row.source==='formulas')return label(presentationText(row,'name'))||row.id;if(['geometry','statements','resources'].includes(row.source))return label(r.name)||row.id;return familyName(r.family)||row.id;}
function isQuantity(row){return row.source==='quantities'&&row.type==='физическая величина'&&row.status!=='фундаментальная константа';}
function category(row){
 if(row.source==='resources')return t('Ресурс','Resource');
 if(row.source==='statements')return label({axiom:['Axiom','Аксиома'],definition:['Definition','Определение'],property:['Property','Свойство'],criterion:['Criterion','Признак']}[row.raw.kind]);
 if(row.source==='etudes')return t('Этюд','Study');
 if(row.source==='study-collection')return t('Сборник этюдов','Study collection');
 return ['formulas','geometry'].includes(row.source)?(label(snapshot.data.domains?.domains?.[row.raw.domain]?.name)||row.raw.domain):row.source==='quantities'?(!isQuantity(row)?t('Константа','Constant'):t('Величина','Quantity')):row.source==='blocks'?t('Математический блок','Math block'):t('Математика','Mathematics')+' · '+familyName(row.raw.family);}
const personName=id=>label(people[id]?.name)||id;
function history(row){const h=row.raw.history||{},direct=h.contributors||[],ts=(h.topic_ids||[]).map(id=>snapshot.data[row.source]?.history_topics?.[id]).filter(Boolean);let credits=direct.length?direct:ts.flatMap(x=>x.contributors||[]);credits=credits.filter((x,i,a)=>a.findIndex(y=>y.person_id===x.person_id)===i);const allCredits=[...direct,...ts.flatMap(x=>x.contributors||[])].filter((x,i,a)=>a.findIndex(y=>y.person_id===x.person_id)===i);return {h,direct,topics:ts,credits,allCredits,date:h.date?.precision&&h.date.precision!=='unknown'?h.date:null,context:!direct.length&&credits.length>0};}
const roman=n=>{const a=[[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']];let s='';for(const [v,c] of a)while(n>=v){n-=v;s+=c;}return s;};
function dateText(d){if(!d)return '';if(d.precision==='year')return (d.approximate?t('ок. ','c. '):'')+Math.abs(d.year)+(d.year<0?t(' до н. э.',' BCE'):'');if(d.precision==='century')return roman(Math.abs(d.century))+t(' век',' c.')+(d.century<0?t(' до н. э.',' BCE'):'');return '';}
function dateYear(d){if(d?.precision==='year')return d.year;if(d?.precision==='century')return d.century>0?(d.century-1)*100+1:d.century*100;return null;}
const feedOntology=()=>snapshot?.data.filters?.feed_context;
function strictSchoolVisible(minGrade,grade=filter.grade||'all'){return grade==='all'||Number.isInteger(minGrade)&&minGrade<=Number(grade);}
const contextGroups=()=>feedOntology()?.groups||[];
function groupVisible(id){const group=contextGroups().find(g=>g.id===id);return !!group&&strictSchoolVisible(group.min_grade);}
const globalSubjects=()=>contextGroups().filter(g=>groupVisible(g.id)).map(g=>[g.id,label(g.label)]);
function activeSubjectIds(){return [...subjects].filter(groupVisible);}
