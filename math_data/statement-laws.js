'use strict';
// Structural laws consume whole assertions, outside the scalar rewrite queue.
const statementLaws = [{
  id:'V001',title:'Теорема Виета',family:'quadratic',connection:'equivalence',
  equation:'a*x^2+b*x+c=0',coordinates:['x_[1]','x_[2]'],
  invariants:[{operator:'add',symbol:'+',coefficient:'b',negative:true},{operator:'mul',symbol:'*',coefficient:'c'}],
  guards:[['a≠0',({a})=>a.n!==0n],['b²−4ac≥0',({a,b,c},{qm,qn,qa,q})=>
    qa(qm(b,b),qn(qm(q(4n),qm(a,c)))).n>=0n]],
  parameters:{a:{values:[1,2]},b:{values:[5,7]},c:{values:[1,2]}},
  get system(){return this.invariants.map(i=>this.coordinates.join(i.symbol)+'='+(i.negative?'-':'')+i.coefficient+'/a').join('∧');},
  get conditions(){return ['a,b,c ∈ ℝ',...this.guards.map(([label])=>label)];},
  get task(){return {id:this.id,family:this.family,category:'equation',parameters:this.parameters,
    structure:this.equation,goal:{structure:this.invariants.map(i=>this.coordinates.join(i.symbol)+'=?').join('∧'),
      slots:{'?':{type:'exact_number'}}}};}
}];
