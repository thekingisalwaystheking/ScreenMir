'use strict';
const {EventEmitter}=require('node:events');
const {executable,ManagedProcess,run}=require('./process');
const fraction=v=>typeof v==='number'&&Number.isFinite(v)?Math.min(1,Math.max(0,v)):null;
function parseMeter(line){
 let obj;try{obj=JSON.parse(line);}catch{return null;}
 if(!obj||obj.event!=='meter')return null;
 return {endpoint:typeof obj.endpoint==='string'?obj.endpoint.slice(0,150):null,desktop:fraction(obj.desktop),engine:fraction(obj.engine),available:obj.available===true,engineSessions:Number.isInteger(obj.engineSessions)?Math.max(0,obj.engineSessions):0,mutedSessions:Number.isInteger(obj.mutedSessions)?Math.max(0,obj.mutedSessions):0};
}
class AudioMonitor extends EventEmitter{
 constructor(file){super();this.file=file;this.proc=new ManagedProcess();
  this.proc.on('status',s=>this.emit('status',s));
  this.proc.on('failure',()=>this.emit('warning','Windows playback monitor could not start.'));
  this.proc.on('line',line=>{const value=parseMeter(line);if(!value)return;this.proc.ready();this.emit('meter',value);});
 }
 async list(){
  const raw=await run(executable(this.file,'AudioBridge.exe'),['endpoints'],{timeout:10000});
  const data=JSON.parse(raw);if(!Array.isArray(data))throw new Error('Invalid Windows output list.');
  return data.filter(d=>typeof d.id==='string'&&typeof d.name==='string').map(d=>({id:d.id,name:d.name.slice(0,150)+(d.isDefault?' · Default':'')}));
 }
 start(endpointId=''){if(this.proc.child)throw new Error('Stop the meter before switching outputs.');this.proc.start(executable(this.file,'AudioBridge.exe'),endpointId?['monitor',endpointId]:['monitor'],{readyTimeout:10000});}
 stop(){this.proc.stop({graceful:true});}
}
module.exports={AudioMonitor,parseMeter};
