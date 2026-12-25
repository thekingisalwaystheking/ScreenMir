'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {IOSClient}=require('./ios');
const {ENGINES}=require('./engine-installer');
const {run,executable}=require('./process');
const {spawn}=require('node:child_process');
async function readPort(localAppData,fallback=17890){
  try{
    const file=path.join(localAppData,'iPhoneMirror','settings.json');
    if((await fs.stat(file)).size>2*1024*1024)return fallback;
    const obj=JSON.parse(await fs.readFile(file,'utf8'));
    const config=Object.entries(obj).find(([k])=>k.toLowerCase()==='automationapi')?.[1];
    const port=Number(Object.entries(config||{}).find(([k])=>k.toLowerCase()==='port')?.[1]);
    return Number.isInteger(port)&&port>=1024&&port<=65535?port:fallback;
  }catch{return fallback;}
}
async function launch(file,args=[]){
  const child=spawn(file,args,{cwd:path.dirname(file),shell:false,detached:true,stdio:'ignore'});
  await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});
  child.unref();
}
class IOSBootstrap {
  constructor({probe,install,inspect,launchEngine,connect,driver,clock=Date.now,update=()=>{}}){
    Object.assign(this,{probe,install,inspect,launchEngine,connect,driver,clock,update});
    this.state={phase:'checking',count:null,detail:'Checking Windows USB devices…'};
    this.launchedAt=null;this.failed=false;this.busy=false;this.driverOpened=false;
  }
  set(phase,detail,extra={}){this.state={...this.state,phase,detail,...extra};this.update(this.state);}
  reset(){this.launchedAt=null;this.failed=false;this.driverOpened=false;}
  async tick({force=false,enabled=true,path:enginePath='',connected=false,devices=[]}={}){
    if(this.busy)return;this.busy=true;
    try{
      const previous=this.state.count;
      let count=null;
      try{const p=await this.probe();if(Number.isInteger(p.count)&&p.count>=0)count=p.count;}catch{}
      this.state={...this.state,count};
      if(count===0&&previous!==0)this.reset();
      const usb=devices.filter(d=>d.online!==false&&d.transport==='usb');
      if(connected&&usb.length){this.set('ready','iPhone detected via USB. Checking capture readiness.');return;}
      if(!force&&!enabled){this.set('paused','Automatic connection is disabled. Select Connect iPhone to retry.');return;}
      if(!force&&count===0&&!connected){this.set('unplugged','Connect your unlocked iPhone with a data-capable USB cable.');return;}
      if(!force&&count===null&&!connected){this.set('unknown','Windows USB detection is unavailable. Select Connect iPhone to retry.');return;}
      if(force)this.reset();
      if(this.failed&&!connected){this.set('error',this.state.detail);return;}
      if(!enginePath){
        if(connected){this.set('waiting','Local engine connected. Unlock the phone and accept Trust if prompted.');return;}
        this.set('installing','Preparing the iPhone mirroring engine (one-time 319 MB download).');
        try{enginePath=await this.install();}catch{this.failed=true;this.set('error','Engine download or installation failed. Select Connect iPhone to retry.');return;}
      }
      this.set('connecting','Connecting to the local native engine…');
      const info=connected?{}:await this.inspect(enginePath);
      if(!connected&&info.ready){
        await this.connect(info.port,info.key);
        connected=true;this.launchedAt=this.clock();
      }
      if(!connected){
        if(info.other&&!info.running){this.failed=true;this.set('error','Another copy of the mirroring engine is running. Close it and retry, or use the advanced manual connection.');return;}
        if(this.launchedAt===null){
          await this.launchEngine(enginePath);this.launchedAt=this.clock();
        }
        const waiting=this.clock()-this.launchedAt<30000;
        this.set(waiting?'connecting':'needs-action',waiting?'Starting the local iPhone capture service…':'The capture service has not connected. Open Windows driver setup in ScreenMir, then retry.');
        if(!waiting&&!this.driverOpened&&count>0){this.driverOpened=true;try{await this.driver(enginePath);}catch{}}
        return;
      }
      if(count===0){this.set('unplugged','No iPhone USB device detected. AirPlay sources may still be available.');return;}
      if(this.launchedAt===null)this.launchedAt=this.clock();
      const waiting=this.clock()-this.launchedAt<15000;
      this.set(waiting?'waiting':'needs-action',waiting?'USB device detected. Unlock your iPhone and accept Trust This Computer if asked.':'USB device detected, but not ready for mirroring. Allow Trust and complete any Windows driver setup.');
      if(!waiting&&!this.driverOpened&&count>0&&enginePath){
        this.driverOpened=true;
        try{await this.driver(enginePath);}catch{/* The explicit driver setup button remains available. */}
      }
    }catch{this.failed=true;this.set('error','Automatic connection could not finish. Select Connect iPhone to retry or open driver setup.');}
    finally{this.busy=false;}
  }
}
function nativeAdapters(helper,localAppData){
  const call=async args=>JSON.parse(await run(executable(helper,'AudioBridge.exe'),args,{timeout:5000,limit:16384}));
  return {
    probe:()=>call(['ios-probe']),
    inspect:async file=>{
      const port=await readPort(localAppData);
      const info=await call(['ios-api',String(port),executable(file,ENGINES.ios.exe)]);
      return {...info,port};
    },
    launchEngine:file=>launch(executable(file,ENGINES.ios.exe),['--automation-background']),
    driver:async file=>{
      const base=path.dirname(executable(file,ENGINES.ios.exe));
      for(const candidate of [path.join(base,'iPhoneMirror.Driver.exe'),path.join(base,'Tools','iPhoneMirror.Driver.exe'),path.join(base,'..','iPhoneMirror.Driver','iPhoneMirror.Driver.exe')]){
        try{await fs.access(candidate);await launch(executable(candidate,'iPhoneMirror.Driver.exe'),['--language','en-US']);return;}catch{}
      }
      throw new Error('Driver Manager was not found in the native engine. Open its tray menu and choose Drivers.');
    }
  };
}
module.exports={IOSBootstrap,nativeAdapters,readPort,launch};
