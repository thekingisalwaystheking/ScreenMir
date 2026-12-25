'use strict';
const {performance}=require('node:perf_hooks');
const PHASES=['mic-off','mic-on'];
const THRESHOLD=0.005;
// An explicitly started listening/continuity check. Samples are peak readings,
// not packets or recorded audio. No inferred voice or automatic compatibility pass.
class AudioProbe {
  constructor(now=()=>performance.now()){this.now=now;this.reset();}
  reset(){this.active=false;this.signal='engine';this.mode='usb';this.phase=null;this.phases=[];this.started=null;}
  start(signal,mode){
    if(this.active)throw new Error('Stop the existing continuity check first.');
    if(!['engine','desktop'].includes(signal)||!['usb','hybrid','wireless','android'].includes(mode))throw new Error('Invalid audio probe route.');
    this.reset();this.active=true;this.signal=signal;this.mode=mode;this.started=this.now();this.mark('mic-off');
  }
  mark(phase){
    if(!this.active||!PHASES.includes(phase))throw new Error('Start a continuity check first.');
    if(this.phases.length>=20)throw new Error('Stop and export before adding more test phases.');
    if(this.phase?.phase===phase)return;
    if(this.phase)this.finishPhase();
    this.phase={phase,started:this.now(),samples:0,unavailable:0,low:0,longestLowMs:0,lowStart:null,lastSample:null};
    this.phases.push(this.phase);
  }
  finishPhase(){if(this.phase){this.phase.ended=this.now();this.phase.lowStart=null;this.phase.lastSample=null;}}
  sample(m){
    if(!this.active||!this.phase)return;
    const t=this.now(),p=this.phase,v=m.available?m[this.signal]:null;
    if(p.lastSample!==null&&t-p.lastSample>1000)p.lowStart=null;
    p.lastSample=t;p.samples++;
    if(typeof v!=='number'||!Number.isFinite(v)){p.unavailable++;p.lowStart=null;return;}
    if(v>=THRESHOLD){p.lowStart=null;return;}
    p.low++;if(p.lowStart===null)p.lowStart=t;
    p.longestLowMs=Math.max(p.longestLowMs,t-p.lowStart);
  }
  stop(){if(this.active)this.finishPhase();this.active=false;}
  snapshot(){
    const now=this.now();
    return {active:this.active,signal:this.signal,mode:this.mode,threshold:THRESHOLD,
      phases:this.phases.map(p=>({phase:p.phase,durationMs:Math.round((p.ended??now)-p.started),samples:p.samples,unavailable:p.unavailable,low:p.low,longestLowMs:Math.round(p.longestLowMs)})),
      warning:this.active&&this.phase?.lowStart!==null&&this.phase?.lowStart!==undefined&&this.phase.lastSample-this.phase.lowStart>=4000?'No measurable activity for at least 4 seconds. If sound should be playing, check the audio route.':null};
  }
}
module.exports={AudioProbe,THRESHOLD};
