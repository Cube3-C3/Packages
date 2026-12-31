function classWeight(minGrade,profile,p=ProjectionContentPolicy.school){
 if(profile==='all')return 1;
 const grade=Number(profile);
 if(!Number.isInteger(grade)||grade<p.min_grade||grade>p.max_grade||!Number.isInteger(minGrade)||minGrade<p.min_grade||minGrade>p.max_grade)return 0;
 const d=minGrade-grade;
 return d>p.future_horizon?0:d>0?p.future_weight:Math.pow(p.past_decay,-d);
}
