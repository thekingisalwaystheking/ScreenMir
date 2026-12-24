'use strict';
const CHECKS=Object.freeze([
  ['game','Game audio heard through PC headphones'],
  ['mic','Teammate confirms hearing your phone microphone'],
  ['team','Teammate audio remains in PC headphones with in-game mic on'],
  ['obs','OBS recording contains game and teammate audio'],
  ['commentary','OBS recording contains your commentary (PC mic or verified phone route)'],
  ['echo','No duplicate audio or audible echo'],
  ['sync','Video and audio remain synchronized']
]);
function report(checks={}){
  const answers=CHECKS.map(([id,label])=>({id,label,result:['pass','fail'].includes(checks[id])?checks[id]:'unknown'}));
  const pass=answers.filter(x=>x.result==='pass').length, fail=answers.filter(x=>x.result==='fail').length;
  return {answers,pass,fail,total:answers.length,verdict:fail?'incompatible or needs adjustment':pass===answers.length?'user-confirmed working':'not yet verified'};
}
module.exports={CHECKS,report};
