'use strict';
const path=require('node:path');
const {EventEmitter}=require('node:events');
const {executable,run,ManagedProcess}=require('./process');
const {androidArgs}=require('./profiles');
function parseDevices(raw){
  return raw.split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&!s.startsWith('*')&&!s.startsWith('List of devices')).flatMap(line=>{
    const m=line.match(/^(\S+)\s+(device|unauthorized|offline|recovery|sideload|no permissions)(?:\s+(.*))?$/);
    if(!m)return [];
    const model=m[3]?.match(/\bmodel:(\S+)/)?.[1]?.replaceAll('_',' ')||'Android device';
    return [{id:m[1],name:model,online:m[2]==='device',state:m[2],transport:m[1].includes(':')?'Wi-Fi / TCP':'USB / ADB'}];
  });
}
class AndroidEngine extends EventEmitter {
  constructor(){super();this.process=new ManagedProcess();this.metrics={fps:null,resolution:null};this.process.on('line',line=>{
    const fps=line.match(/(?:^|\s)(\d+(?:\.\d+)?)\s+fps\b/i);
    const size=line.match(/Texture:\s*(\d+)x(\d+)/i);
    if(fps){this.metrics.fps=Number(fps[1]);this.process.ready();}
    if(size){this.metrics.resolution=size[1]+' × '+size[2];this.process.ready();}
    if(/ERROR:/.test(line))this.emit('warning','scrcpy reported an error. Check the native window or reconnect.');
    this.emit('metrics',this.metrics);
  });this.process.on('status',s=>{if(s==='idle'||s==='error'){this.metrics={fps:null,resolution:null};this.emit('metrics',this.metrics);}this.emit('status',s);});this.process.on('failure',()=>this.emit('warning','Could not start scrcpy. Verify its files and version.'));}
  async list(file){const scrcpy=executable(file,'scrcpy.exe');const adb=executable(path.join(path.dirname(scrcpy),'adb.exe'),'adb.exe');return parseDevices(await run(adb,['devices','-l']));}
  async start(file,options){
    if(this.process.child)throw new Error('Stop the active Android session first.');
    const exec=executable(file,'scrcpy.exe');const devices=await this.list(file);
    if(!devices.some(d=>d.id===options.serial&&d.online))throw new Error('The selected Android device is not authorized or connected.');
    this.metrics={fps:null,resolution:null};this.emit('metrics',this.metrics);
    const adb=path.join(path.dirname(exec),'adb.exe');
    this.process.start(exec,androidArgs(options),{env:{...process.env,ADB:adb},readyTimeout:25000});
  }
  stop(){this.process.stop();}
}
module.exports={AndroidEngine,parseDevices};
