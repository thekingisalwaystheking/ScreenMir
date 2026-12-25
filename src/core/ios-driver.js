'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {createHash,randomBytes}=require('node:crypto');
const {executable}=require('./process');
const knownStages=new Set(['Checking','Apple','ReDetection','Usb','Result','Busy','Disconnected','Restart','Replug','AppleFailed','DriverFailed','Cancelled']);
const terminal=new Set(['Result','Busy','Disconnected','Restart','Replug','AppleFailed','DriverFailed','Cancelled']);
const labels={Checking:'Checking recommended Windows components…',Apple:'Installing Apple USB support and Mobile Device Service…',ReDetection:'Checking the iPhone again…',Usb:'Installing the capture filter for the selected iPhone…',Result:'Installation finished. Checking readiness…',Busy:'Another driver setup is running. Wait for it to finish.',Disconnected:'Reconnect the unlocked iPhone to continue.',Restart:'Windows requires a restart. Restart your PC before capture.',Replug:'Unplug and reconnect your unlocked iPhone, then recheck.',AppleFailed:'Apple USB support could not be installed.',DriverFailed:'The selected device driver could not be prepared.',Cancelled:'Driver setup was cancelled.'};
function clean(s,max=180){return typeof s==='string'?s.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max):'';}
function safeDetail(s,serials=[]){
 let t=clean(s,240);for(const serial of serials)if(serial)t=t.split(serial).join('[device]');
 return t.replace(/[A-Z]:\\[^\r\n]*?(?=\s[—·|]|$)/gi,'[local path]').replace(/\b[A-F0-9]{24,}\b/gi,'[device]');
}
async function driverExecutable(engineFile){
 const base=path.dirname(executable(engineFile,'iPhoneMirror.exe'));
 for(const candidate of [path.join(base,'iPhoneMirror.Driver.exe'),path.join(base,'Tools','iPhoneMirror.Driver.exe'),path.join(base,'..','iPhoneMirror.Driver','iPhoneMirror.Driver.exe')]){
  try{const stat=await fs.lstat(candidate);if(stat.isFile()&&!stat.isSymbolicLink())return candidate;}catch{}
 }
 throw new Error('The Windows driver component is missing from the installed capture package.');
}
function driverProtocol(helper,{spawnFn=spawn}={}){
 return async (engineFile,op,serial='',onProgress=()=>{})=>{
  if(!['diagnose','inspect','prepare'].includes(op))throw new Error('Invalid driver operation.');
  const driver=await driverExecutable(engineFile);
  return new Promise((resolve,reject)=>{
   let child,last,done=false,buffer='',messages=0,timer;
   const finish=(err,value)=>{if(done)return;done=true;clearTimeout(timer);err?reject(err):resolve(value);};
   try{child=spawnFn(executable(helper,'AudioBridge.exe'),['ios-driver',driver,op,serial],{cwd:path.dirname(helper),shell:false,windowsHide:true,stdio:['ignore','pipe','pipe']});}catch(e){return finish(e);}
   // Read-only discovery may be terminated; mutating operations must be
   // allowed to finish their MSI/driver transaction (no forced kill).
   if(op!=='prepare')timer=setTimeout(()=>{child.kill();finish(new Error('Windows driver check timed out.'));},80000);
   child.stdout.setEncoding('utf8');child.stdout.on('data',chunk=>{
    if(done)return;
    buffer+=chunk;
    const lines=buffer.split(/\r?\n/);buffer=lines.pop();
    if(buffer.length>65536){buffer='';if(op!=='prepare')child.kill();return;}
    for(const line of lines){if(line.length>65536||++messages>4096)continue;
     try{const msg=JSON.parse(line);if(!knownStages.has(msg.Stage))continue;last=msg;onProgress(msg);}catch{}
    }
   });
   child.stderr.resume();
   child.once('error',()=>finish(new Error('Could not start Windows driver setup.')));
   child.once('close',code=>{
    if(code!==0||!last||!terminal.has(last.Stage))return finish(new Error('Windows driver setup did not return a valid result. Use advanced recovery if needed.'));
    finish(null,last);
   });
  });
 };
}
class IOSDriverSetup {
 constructor({protocol,verified,update=()=>{},clock=Date.now}) {
  Object.assign(this,{protocol,verified,update,clock});
  this.secret=randomBytes(32);this.records=new Map();this.busy=false;this.mutating=false;this.lastCheck=null;this.engine='';
  this.state={phase:'idle',detail:'Connect an iPhone to check Windows USB support.',appleReady:null,filterReady:null,devices:[]};
 }
 set(patch){this.state={...this.state,...patch};this.update(this.state);return this.state;}
 reset(){if(this.busy)return;this.lastCheck=null;this.engine='';this.records.clear();this.set({phase:'idle',detail:'Connect an iPhone to check Windows USB support.',appleReady:null,filterReady:null,devices:[]});}
 token(serial){return createHash('sha256').update(this.secret).update(serial).digest('hex').slice(0,24);}
 async read(engineFile) {
  if(!await this.verified(engineFile))throw new Error('Use the verified ScreenMir capture component to run integrated driver setup. Advanced recovery is available for other versions.');
  const r=await this.protocol(engineFile,'diagnose');
  if(r.Stage!=='Result'||r.Success!==true||!r.Environment||!Array.isArray(r.Devices))throw new Error('Windows driver readiness could not be determined.');
  const e=r.Environment;
  if(['AppleReady','UsbInstalled','UsbFilesMatch','UsbRunning'].some(k=>typeof e[k]!=='boolean'))throw new Error('Invalid driver readiness response.');
  this.records.clear();
  const devices=[];
  for(const d of r.Devices.slice(0,32)){
   if(typeof d.Serial!=='string'||!/^[a-z0-9_-]{1,128}$/i.test(d.Serial)||typeof d.Healthy!=='boolean'||typeof d.FilterInstalled!=='boolean')continue;
   const id=this.token(d.Serial);
   this.records.set(id,d.Serial);
   devices.push({id,name:safeDetail(d.Name,[d.Serial])||'iPhone / iPad',healthy:d.Healthy,ready:d.Healthy&&d.FilterInstalled&&e.UsbInstalled&&e.UsbFilesMatch&&e.UsbRunning});
  }
  const appleReady=e.AppleReady,filterReady=devices.length>0&&devices.every(d=>d.ready);
  const phase=!devices.length?'disconnected':appleReady&&filterReady?'ready':'needs-install';
  const serials=[...this.records.values()];
  const detail=phase==='ready'?'Apple USB support and capture filters are ready.':phase==='disconnected'?'Reconnect your unlocked iPhone with a data cable.':!appleReady?'Apple USB support or Mobile Device Service is missing or unavailable. Install recommended drivers.':'The capture filter needs installation or repair for the connected iPhone.';
  this.lastCheck=this.clock();this.engine=engineFile;
  return this.set({phase,detail,appleReady,filterReady,appleDetail:safeDetail(e.AppleDetail,serials),filterDetail:safeDetail(e.UsbDetail,serials),devices});
 }
 async diagnose(engineFile,{force=false}={}){
  if(this.busy)return this.state;
  if(!force&&this.engine===engineFile&&this.lastCheck!==null&&this.clock()-this.lastCheck<20000)return this.state;
  this.busy=true;this.set({phase:'checking',detail:'Checking Apple USB support and the connected device filter…'});
  try{return await this.read(engineFile);}
  catch(e){this.records.clear();this.lastCheck=this.clock();this.engine=engineFile;return this.set({phase:'error',detail:clean(e.message),appleReady:null,filterReady:null,devices:[]});}
  finally{this.busy=false;}
 }
 async install(engineFile,deviceId){
  if(this.busy)throw new Error('Wait for the current driver check or installation.');
  const serial=this.records.get(deviceId);
  if(!serial)throw new Error('Refresh and select the connected iPhone first.');
  this.busy=true;this.mutating=true;
  this.set({phase:'installing',detail:'Checking the selected iPhone before driver installation…'});
  try{
   // Revalidate both the verified component and the connected device; a stale
   // selection or unplug cannot authorize installation for a different phone.
   await this.read(engineFile);
   if(this.records.get(deviceId)!==serial)throw new Error('The selected iPhone was disconnected. Refresh and try again.');
   if(this.state.appleReady&&this.state.devices.find(d=>d.id===deviceId)?.ready)return this.state;
   this.set({phase:'installing',detail:'Preparing recommended drivers. Approve any Windows administrator prompt.'});
   const result=await this.protocol(engineFile,'prepare',serial,m=>{
    this.set({phase:'installing',detail:labels[m.Stage]||'Preparing Windows drivers…',progressDetail:safeDetail(m.Detail,[serial])});
   });
   if(result.Stage==='Restart'||result.Stage==='Replug'){
    this.lastCheck=this.clock();return this.set({phase:result.Stage==='Restart'?'restart':'replug',detail:labels[result.Stage],progressDetail:'',filterReady:false});
   }
   if(result.Stage!=='Result'||result.Success!==true)throw new Error((labels[result.Stage]||'Driver preparation did not complete.')+(result.Detail?' '+safeDetail(result.Detail,[serial]):''));
   const checked=await this.read(engineFile);
   if(checked.phase!=='ready')return this.set({phase:'replug',detail:'Driver preparation returned. Reconnect the unlocked iPhone and recheck readiness.',progressDetail:''});
   return this.set({progressDetail:''});
  }catch(e){this.lastCheck=this.clock();return this.set({phase:'error',detail:clean(e.message,350),progressDetail:''});}
  finally{this.busy=false;this.mutating=false;this.update(this.state);}
 }
}
module.exports={IOSDriverSetup,driverProtocol,driverExecutable,safeDetail};
