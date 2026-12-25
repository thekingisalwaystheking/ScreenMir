'use strict';
const {EventEmitter}=require('node:events');
const {executable,ManagedProcess}=require('./process');
const fraction=v=>typeof v==='number'&&Number.isFinite(v)?Math.min(1,Math.max(0,v)):null;
function parseMeter(line){
 let obj;try{obj=JSON.parse(line);}catch{return null;}
 if(obj.event!=='meter')return null;
 return {endpoint:typeof obj.endpoint==='string'?obj.endpoint.slice(0,150):null,desktop:fraction(obj.desktop),engine:fraction(obj.engine),available:obj.available===true};
}
class AudioMonitor extends EventEmitter{
 constructor(file){super();this.file=file;this.proc=new ManagedProcess();
  this.proc.on('status',s=>this.emit('status',s));
  this.proc.on('failure',()=>this.emit('warning','Windows playback monitor could not start.'));
  this.proc.on('line',line=>{const value=parseMeter(line);if(!value)return;this.proc.ready();this.emit('meter',value);});
 }
 start(){if(this.proc.child)return;this.proc.start(executable(this.file,'AudioBridge.exe'),['monitor'],{readyTimeout:10000});}
 stop(){this.proc.stop({graceful:true});}
}
module.exports={AudioMonitor,parseMeter};
