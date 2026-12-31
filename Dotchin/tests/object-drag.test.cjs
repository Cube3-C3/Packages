const src=require('fs').readFileSync(require('path').join(__dirname,'../build/Dotchin.html'),'utf8');
const {Editor,plan}=Function(src.slice(src.indexOf('const dotchinCore='),src.indexOf('</script>',src.indexOf('const dotchinCore=')))+src.slice(src.indexOf('function objectPlan'),src.indexOf('function installObjectDrag'))+';return {Editor:dotchinCore.Editor,plan:objectPlan}')();
let count=0;
for(const [text,x,y,pos,want,over] of [
 ['a^m*a^n',0,4,4,'a^(m+n)'],['a^m*a^n',4,0,0,'a^(m+n)'],['a^m/a^n',0,4,4,'a^(m-n)'],['a^m/a^n',4,0,0,'a^(m-n)'],['a^m*b*a^n',0,6,6,'a^(m+n)*b'],
 ['a/b',0,2,2,'b/a'],['a/b',2,0,0,'b/a'],['√(a/b)',2,4,4,'√(b/a)'],['√(a/b)+c',0,7,8,'√(a/b+c)'],
 ['a^n/b^n',2,6,6,'(a/b)^n'],['a^n/b^n',6,2,2,'(a/b)^n'],['(a/b)^n',6,0,0,'a^n/b^n'],['(a/b)^n',6,2,2,'a^n/b^n'],
 ['√a/√b',0,3,3,'√(a/b)'],['√a/√b',3,0,0,'√(a/b)'],['√(a/b)',0,3,3,'√(a)/√(b)'],['√(a/b)',0,1,1,'√(a)/√(b)'],
 ['√(a)/√(b)',0,5,5,'√(a/b)'],['√(a+b)/√(c+d)',0,7,7,'√((a+b)/(c+d))'],['√((a+b)/(c+d))',0,7,7,'√(a+b)/√(c+d)'],['(a+b)^n/(c+d)^n',6,14,14,'((a+b)/(c+d))^n'],['((a+b)/(c+d))^n',14,6,6,'(a+b)^n/(c+d)^n'],
 ['ab+ac',0,3,3,'a(b+c)'],['ab+d+ac',0,5,5,'a(b+c)+d'],['a(b+c)',0,1,1,'ab+ac'],
 ['a^n*b^n',2,6,6,'(ab)^n'],['(ab)^n',5,0,0,'a^n*b^n'],['a/b+c/d',2,6,6,'(ad+cb)/(bd)'],
 ['a/b+c/b',2,6,6,'(a+c)/b'],['(a+c)/b',6,0,0,'a/b+c/b'],
 ['a+b*c',0,4,4,'c+b*a'],['(a+b)+c',4,6,7,'(a+b+c)'],['(a)+b+c',0,4,4,'a+(b)+c'],
 ['a+((b)+c)+d',3,7,9,'a+(b+c)+d',1],['12,34',2,4,5,'1234,'],['1234,',4,2,2,'12,34'],
 ['0,12(34)',4,2,2,'0,(1234)'],['0,12(34)',4,7,7,'0,1234'],['sin(x)+a',5,7,8,'sin(x+a)'],
 ['√a+b',0,3,4,'√(a+b)'],['√a*√b',0,3,3,'√(a*b)'],['√(a*b)',0,1,1,'√(a)*√(b)'],
 ['a-b+a',0,4,4,'a(1+1)-b'],['ab-ac',0,3,3,'a(b-c)']
]){
 const e=new Editor({fractionShells:true}),v=e.dispatch({type:'INSERT',text,origin:'USER'});
 try{
 const map=v.map.filter(m=>!m.autoGroup?.mandatory);const p=plan(v,map[x],map[y],map[pos]?.start??v.text.length,over);
 const ev={...p,type:'REPLACE',origin:'USER'};
 const t=new Editor({fractionShells:true});t.restore(e.snapshot());
 const trial=t.dispatch(ev),out=e.dispatch(ev);
 const expected=new Editor({fractionShells:true}).dispatch({type:"INSERT",text:want}).text; if(!p||trial.text!==expected||out.text!==expected||trial.rejection||out.rejection||e.dispatch({type:'UNDO'}).text!==v.text||e.dispatch({type:'REDO'}).text!==expected)throw Error(JSON.stringify([p,trial.text,out.text,want]));
 count++;
 }catch(err){console.error(text,err.message);process.exitCode=1}
}
console.log(count,'passed')
