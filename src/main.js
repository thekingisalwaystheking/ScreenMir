'use strict';
const {app,BrowserWindow,ipcMain,dialog,shell,desktopCapturer,clipboard}=require('electron');
const path=require('node:path');
const fs=require('node:fs/promises');
const {CapturePipe,EmbeddedIOS,WIRELESS_PROFILES}=require('./core/embedded-ios');
const {IOSDriverSetup,driverProtocol,driverExecutable,safeDetail}=require('./core/ios-driver');
const {AndroidEngine}=require('./core/android');
const {BluetoothBridge}=require('./core/bluetooth');
const {PROFILES,AUDIO_POLICIES,AUDIO_CODECS,AUDIO_BUFFERS,AUDIO_BITRATES}=require('./core/profiles');
const {AudioProbe}=require('./core/audio-probe');
const {TimingServer,interfaces,summarizeLatency}=require('./core/latency');
const {report}=require('./core/diagnostic');
const {EngineInstaller,ENGINES,existingEngine,inside}=require('./core/engine-installer');
const {AudioMonitor}=require('./core/audio-monitor');
const {run,executable}=require('./core/process');
const urls={
  android:'https://github.com/Genymobile/scrcpy/releases',
  obs:'https://obsproject.com/download',
  iosAudioGuide:'https://github.com/thekingisalwaystheking/ScreenMir#quick-start'
};
let window,ios,iosSelected,iosPoll,android,bluetooth,settings,settingsFile,installer,meter,enginePoll,timing;
const probe=new AudioProbe();
let driverSetup,discoverBusy=false,quitting=false,quitComplete=false;
let iosMisses=0;
let lastFrameCount=null,lastFrameAdvance=0,maxUnchangedMs=0;
function recordIOSProgress(live){
  const now=performance.now();
  if(lastFrameCount===null||lastFrameCount!==live.frames){lastFrameCount=live.frames;lastFrameAdvance=now;}
  const unchangedMs=Math.round(now-lastFrameAdvance);maxUnchangedMs=Math.max(maxUnchangedMs,unchangedMs);
  state.iosProgress={frames:live.frames??null,audioPackets:live.audioPackets??null,fps:live.fps??null,previewVisible:live.previewVisible===true,unchangedMs,maxUnchangedMs};
}
function resetIOSProgress(){state.iosView={turns:0,crop:0};lastFrameCount=null;lastFrameAdvance=0;maxUnchangedMs=0;state.iosProgress=null;}
let pending=false, scanning=false, previewArm=null, previewSources=new Map();
const captureActive=()=>state.iosState==='running'||state.androidState==='running';
const armValid=()=>!settings.nativeOnly&&captureActive()&&previewArm&&previewArm.until>Date.now();
const state={iosView:{turns:0,crop:0},iosProgress:null,iosFps:null,iosReceiver:false,iosReceiverReady:false,iosDiagnostics:[],iosDriver:{phase:'idle',detail:'Connect an iPhone to check Windows USB support.',appleReady:null,filterReady:null,devices:[]},iosError:null,iosUSB:{phase:'checking',count:null,detail:'Checking Windows USB devices…'},iosConnected:false,iosDevices:[],iosState:'idle',geometry:null,androidDevices:[],androidState:'idle',metrics:{fps:null,resolution:null},bluetoothDevices:[],bluetoothState:'idle',bluetoothRoute:null,install:null,audioMonitorState:'idle',audioMeter:null,audioOutputs:[],probe:probe.snapshot(),timing:null,notice:'Ready to connect.',profiles:PROFILES};
const snapshot=()=>({...state,settings:{...settings}});
function publish(){if(window&&!window.isDestroyed())window.webContents.send('state',snapshot());}
function notice(message){state.notice=String(message).slice(0,350);publish();}
function ensureIdle(){if(pending||driverSetup?.mutating||state.iosUSB.phase==='installing')throw new Error('Please wait for the current connection operation.');}
async function operation(fn){ensureIdle();pending=true;try{return await fn();}finally{pending=false;publish();}}
async function saveSettings(){const tmp=settingsFile+'.tmp';await fs.mkdir(path.dirname(settingsFile),{recursive:true});await fs.writeFile(tmp,JSON.stringify(settings,null,2),{mode:0o600});await fs.rename(tmp,settingsFile);}
function route(name,fn){
  ipcMain.handle(name,async(event,...args)=>{
    if(!window||event.sender!==window.webContents||event.senderFrame!==window.webContents.mainFrame)throw new Error('Untrusted IPC caller.');
    try{return {ok:true,value:await fn(...args)};}catch(e){const message=String(e?.message||'Operation failed.').slice(0,350);notice(message);return {ok:false,error:message};}
  });
}
async function pollIOS(){
  if(!ios||!iosSelected||scanning||pending)return;
  scanning=true;
  const client=ios,id=iosSelected;
  try{
    const live=await client.status(id);if(ios!==client||iosSelected!==id)return;
    if(live.online===false||live.capturing!==true){if(live.state==='error')throw client.failure(live);throw new Error('Capture is no longer confirmed.');}
    iosMisses=0;state.iosState='running';state.geometry=live.geometry||null;state.iosFps=live.fps??null;recordIOSProgress(live);
  }catch(error){
    if(ios!==client||iosSelected!==id)return;
    if(++iosMisses>=3||error.code){try{await client.stop();}catch{}state.iosState='disconnected';state.iosError={code:error.code||'CAPTURE_INTERRUPTED',detail:safeDetail(error.code?error.message:'Capture stopped. Automatic connection checks are paused. Reconnect the unlocked phone, then refresh.')};state.geometry=null;state.iosFps=null;resetIOSProgress();iosSelected=null;previewArm=null;}
  }
  finally{scanning=false;publish();}
}
function createWindow(){
  window=new BrowserWindow({width:1390,height:910,minWidth:900,minHeight:650,backgroundColor:'#0c1119',title:'ScreenMir Studio',autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true}});
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  window.webContents.on('will-navigate',e=>e.preventDefault());
  const desktopSession=window.webContents.session;
  desktopSession.setPermissionRequestHandler((wc,permission,cb)=>cb(wc===window?.webContents&&permission==='display-capture'&&!!armValid()));
  desktopSession.setDisplayMediaRequestHandler((request,callback)=>{
    const grant=previewArm;previewArm=null;
    const sameFrame=window&&!window.isDestroyed()&&request.frame?.routingId===window.webContents.mainFrame.routingId&&request.frame?.processId===window.webContents.mainFrame.processId;
    if(settings.nativeOnly||!grant||grant.until<Date.now()||!captureActive()||!sameFrame||!request.userGesture||!request.videoRequested||request.audioRequested){callback(null);return;}
    // One-time grant of a previously chosen window only. Never capture displays or audio.
    callback({video:grant.source});
  });
  window.loadFile(path.join(__dirname,'ui','index.html'));
  window.on('close',e=>{if(driverSetup?.mutating){e.preventDefault();notice('Wait for the Windows driver transaction to finish before closing ScreenMir.');}});
  window.on('closed',()=>{window=null;});
}
app.whenReady().then(async()=>{
  settingsFile=path.join(app.getPath('userData'),'settings.json');
  settings={scrcpyPath:'',iosPath:'',autoDetect:true,nativeOnly:true,audioCodec:'opus',audioBuffer:0,audioBitrate:128,btReconnect:false,preset:'latency',audio:'output',theme:'dark',iosSize:0,iosFps:60,iosProtocol:1,iosAudio:true,wirelessProfile:"smooth",wirelessFreshVideo:false};
  try{const raw=JSON.parse(await fs.readFile(settingsFile,'utf8'));for(const k of Object.keys(settings))if(typeof raw[k]===typeof settings[k])settings[k]=raw[k];}catch{}
  if(!Object.hasOwn(PROFILES,settings.preset))settings.preset='latency';
  if(!AUDIO_POLICIES.includes(settings.audio))settings.audio='output';
  if(!AUDIO_CODECS.includes(settings.audioCodec))settings.audioCodec='opus';
  if(!AUDIO_BUFFERS.includes(settings.audioBuffer))settings.audioBuffer=0;
  if(!AUDIO_BITRATES.includes(settings.audioBitrate))settings.audioBitrate=128;
  if(![0,1920,2560,3840].includes(settings.iosSize))settings.iosSize=0;
  if(![30,60,120].includes(settings.iosFps))settings.iosFps=60;
  if(![0,1].includes(settings.iosProtocol))settings.iosProtocol=1;
  if(!WIRELESS_PROFILES.includes(settings.wirelessProfile))settings.wirelessProfile='smooth';
  if(!['dark','light'].includes(settings.theme))settings.theme='dark';
  android=new AndroidEngine();
  const helper=app.isPackaged?path.join(process.resourcesPath,'audio-bridge','AudioBridge.exe'):path.join(__dirname,'..','native','AudioBridge','publish','AudioBridge.exe');
  bluetooth=new BluetoothBridge(helper);
  const engineBase=path.join(app.getPath('userData'),'engines');
  installer=new EngineInstaller(engineBase,(archive,destination)=>run(executable(helper,'AudioBridge.exe'),['extract',archive,destination],{timeout:360000}));
  meter=new AudioMonitor(helper);
  timing=new TimingServer(info=>{state.timing=info;publish();});
  meter.on('status',s=>{state.audioMonitorState=s;if(s==='idle'||s==='error'){state.audioMeter=null;probe.stop();state.probe=probe.snapshot();}publish();});
  meter.on('meter',m=>{state.audioMeter=m;probe.sample(m);state.probe=probe.snapshot();publish();});
  meter.on('warning',notice);
  const resources=app.isPackaged?process.resourcesPath:path.join(__dirname,'..','native');
  const captureRoot=app.isPackaged?path.join(resources,'capture'):path.join(resources,'CaptureHost','publish');
  const captureFile=path.join(captureRoot,'ScreenMir.Capture.exe');
  const androidFile=path.join(resources,'android','scrcpy.exe');
  // Never launch cached external iPhone desktop applications from prior versions.
  settings.iosPath='';try{await fs.access(captureFile);settings.iosPath=captureFile;}catch{}
  try{await fs.access(androidFile);settings.scrcpyPath=androidFile;}catch{try{if(settings.scrcpyPath)executable(settings.scrcpyPath,'scrcpy.exe');}catch{settings.scrcpyPath='';}if(!settings.scrcpyPath)settings.scrcpyPath=await existingEngine(engineBase,'android')||'';}
  ios=new EmbeddedIOS(new CapturePipe(captureFile),{progress:notice});
  driverSetup=new IOSDriverSetup({
    protocol:driverProtocol(helper),
    verified:async file=>{
      if(path.resolve(file).toLowerCase()!==path.resolve(captureFile).toLowerCase())return false;
      const candidate=await driverExecutable(file);const root=await fs.realpath(captureRoot);
      return inside(root,await fs.realpath(candidate));
    },
    update:v=>{state.iosDriver=v;publish();}
  });
  async function discover(force=false){
    if(discoverBusy||pending||scanning||iosSelected||quitting||(!force&&(!settings.autoDetect||['error','disconnected'].includes(state.iosState))))return;
    discoverBusy=true;
    try{
      if(!['starting','running','stopping'].includes(state.androidState)){
        const previousCount=state.iosUSB.count;let count=null;try{const p=JSON.parse(await run(executable(helper,'AudioBridge.exe'),['ios-probe'],{timeout:5000,limit:16384}));if(Number.isInteger(p.count)&&p.count>=0)count=p.count;}catch{}
        state.iosUSB={phase:count>0?'checking':'unplugged',count,detail:count>0?'Checking the connected iPhone…':'Connect an unlocked iPhone with a data cable, or enable wireless receiving.'};
        if(!settings.iosPath){state.iosUSB={phase:'error',count,detail:'Built-in capture component missing. Install the complete ScreenMir release.'};state.iosConnected=false;}
        else if(count>0||force||state.iosReceiver){
          try{if(state.iosReceiver){const r=await ios.receiver(true,settings.wirelessProfile);state.iosReceiverReady=r.ready;}state.iosDevices=await ios.list(force||(count>0&&previousCount!==count));state.iosConnected=true;}catch(e){state.iosDevices=[];state.iosConnected=false;state.iosUSB={phase:'error',count,detail:safeDetail(e.message)};}
          if(count>0||state.iosDevices.some(d=>d.transport==='usb')){
            if(force||driverSetup.state.phase==='idle')await driverSetup.diagnose(captureFile,{force:true});
            if(state.iosUSB.phase!=='error'){
              const usb=state.iosDevices.find(d=>d.transport==='usb');
              state.iosUSB={phase:usb?'ready':'needs-action',count,detail:usb?(usb.paired?'iPhone detected and paired.':'Unlock the iPhone and approve Trust, then refresh.'):'USB detected. Complete the driver and Trust checks.'};
            }
          }else if(count===0&&!['replug','restart'].includes(driverSetup.state.phase))driverSetup.reset();
        }else{state.iosDevices=[];state.iosConnected=false;if(count===0&&!['replug','restart'].includes(driverSetup.state.phase))driverSetup.reset();}
      }
      if(settings.autoDetect&&settings.scrcpyPath&&!['starting','running','stopping'].includes(state.androidState)){
        try{const devices=await android.list(settings.scrcpyPath);if(JSON.stringify(devices)!==JSON.stringify(state.androidDevices))state.androidDevices=devices;}catch{}
      }
    }finally{discoverBusy=false;publish();}
  }
  android.on('status',s=>{state.androidState=s;publish();});
  android.on('metrics',m=>{state.metrics={...m};publish();});
  android.on('warning',notice);
  bluetooth.on('status',s=>{state.bluetoothState=s;if(s==='idle'||s==='error')state.bluetoothRoute=null;publish();});
  bluetooth.on('route',s=>{state.bluetoothRoute=s;publish();});
  bluetooth.on('warning',notice);
  route('state:get',()=>snapshot());
  route('preview:list',()=>operation(async()=>{
    if(!captureActive())throw new Error('Start native phone capture before choosing a preview window.');
    if(settings.nativeOnly)throw new Error('Disable native-only mode to open the optional second preview.');
    const sources=await desktopCapturer.getSources({types:['window'],thumbnailSize:{width:0,height:0},fetchWindowIcons:false});
    previewSources.clear();previewArm=null;
    for(const source of sources){if(source.id.startsWith('window:')&&/^ScreenMir[ •]+Capture/.test(source.name))previewSources.set(source.id,source);}
    return [...previewSources.values()].map(source=>({id:source.id,name:source.name}));
  }));
  route('preview:arm',id=>{
    ensureIdle();
    if(settings.nativeOnly||!captureActive()||!previewSources.has(id))throw new Error('Refresh and choose the actual native capture window.');
    previewArm={source:previewSources.get(id),until:Date.now()+5000};return true;
  });
  route('settings:update',async(changes)=>{
    if(!changes||typeof changes!=='object')throw new Error('Invalid settings.');
    if(Object.hasOwn(changes,'preset')&&Object.hasOwn(PROFILES,changes.preset))settings.preset=changes.preset;
    if(AUDIO_POLICIES.includes(changes.audio))settings.audio=changes.audio;
    if(AUDIO_CODECS.includes(changes.audioCodec))settings.audioCodec=changes.audioCodec;
    if(AUDIO_BUFFERS.includes(changes.audioBuffer))settings.audioBuffer=changes.audioBuffer;
    if(AUDIO_BITRATES.includes(changes.audioBitrate))settings.audioBitrate=changes.audioBitrate;
    if(typeof changes.nativeOnly==='boolean'){settings.nativeOnly=changes.nativeOnly;if(settings.nativeOnly)previewArm=null;}
    if(typeof changes.btReconnect==='boolean')settings.btReconnect=changes.btReconnect;
    if([0,1920,2560,3840].includes(changes.iosSize))settings.iosSize=changes.iosSize;
    if([30,60,120].includes(changes.iosFps))settings.iosFps=changes.iosFps;
    if([0,1].includes(changes.iosProtocol))settings.iosProtocol=changes.iosProtocol;
    if(typeof changes.iosAudio==='boolean')settings.iosAudio=changes.iosAudio;
    if(Object.hasOwn(changes,'wirelessProfile')&&WIRELESS_PROFILES.includes(changes.wirelessProfile)&&!state.iosReceiver&&!pending&&!iosSelected)settings.wirelessProfile=changes.wirelessProfile;
    if(typeof changes.wirelessFreshVideo==='boolean'&&!iosSelected&&!pending)settings.wirelessFreshVideo=changes.wirelessFreshVideo;
    if(['dark','light'].includes(changes.theme))settings.theme=changes.theme;
    if(typeof changes.autoDetect==='boolean')settings.autoDetect=changes.autoDetect;
    await saveSettings();publish();return {...settings};
  });
  route('ios:autoConnect',async()=>{if(discoverBusy||pending||iosSelected)return false;await discover(true);return true;});
  route('ios:drivers',()=>operation(async()=>{if(!settings.iosPath)throw new Error('Connect iPhone first to prepare the capture components.');if(iosSelected)throw new Error('Detach capture before checking drivers.');return driverSetup.diagnose(settings.iosPath,{force:true});}));
  route('ios:driverInstall',(id,repair=false)=>operation(async()=>{
    if(iosSelected||['starting','running','stopping'].includes(state.androidState))throw new Error('Stop capture before installing Windows drivers.');
    if(driverSetup.busy)throw new Error('Wait for the current driver check to finish.');
    if(typeof id!=='string'||!driverSetup.records.has(id))throw new Error('Refresh and select the connected iPhone first.');
    const answer=await dialog.showMessageBox(window,{type:'warning',title:'ScreenMir • Windows driver setup',message:repair===true?'Repair the selected iPhone capture driver?':'Install the recommended drivers for the selected iPhone?',detail:'This may download Apple Mobile Device Support from Apple, install a signed per-device capture filter, and request Windows administrator approval. Your phone may temporarily disconnect. No other device is selected, no system restart is automatic, and no parent driver is replaced without separate confirmation.',buttons:['Cancel','Install recommended drivers'],defaultId:1,cancelId:0});
    if(answer.response!==1)return false;
    const result=await driverSetup.install(settings.iosPath,id,{repair:repair===true});
    if(result.phase==='ready'){state.iosError=null;state.iosState='idle';notice('Windows driver checks passed. Return to Studio and open capture.');}
    return result;
  }));
  route('ios:receiver',enabled=>operation(async()=>{
    if(typeof enabled!=='boolean'||iosSelected||!settings.iosPath)throw new Error('Stop capture and check the built-in component first.');
    if(enabled){
      const answer=await dialog.showMessageBox(window,{type:'question',title:'ScreenMir wireless receiving',message:'Enable the local AirPlay receiver?',detail:'ScreenMir will advertise itself on your local network. Allow private-network access only if Windows asks. Stop the receiver when not in use.',buttons:['Cancel','Enable receiver'],defaultId:1,cancelId:0});
      if(answer.response!==1)return false;
    }
    const r=await ios.receiver(enabled,settings.wirelessProfile);state.iosReceiver=r.enabled;state.iosReceiverReady=r.ready;state.iosDevices=await ios.list();state.iosConnected=true;notice(enabled?'On iPhone, open Control Center → Screen Mirroring → ScreenMir.':'Wireless receiver stopped.');return r;
  }));
  route('ios:copyDiagnostics',()=>{clipboard.writeText(JSON.stringify({appVersion:app.getVersion(),captureError:state.iosError,attempts:state.iosDiagnostics,driver:{phase:state.iosDriver.phase,appleReady:state.iosDriver.appleReady,filterReady:state.iosDriver.filterReady},usbCount:state.iosUSB.count,wirelessProfile:settings.wirelessProfile,wirelessFreshVideo:settings.wirelessFreshVideo,progress:state.iosProgress},null,2));notice('Sanitized capture diagnostics copied.');return true;});
  route('setup:install',id=>operation(async()=>{
    if(id!=='android')throw new Error('Unknown engine or already bundled capture component.');
    if(discoverBusy)throw new Error('Automatic connection is in progress.');
    if(iosSelected||['starting','running','stopping'].includes(state.androidState))throw new Error('Stop active capture before installing an engine.');
    const spec=ENGINES[id];
    const answer=await dialog.showMessageBox(window,{type:'question',title:'Install official portable engine',message:'Prepare '+(id==='ios'?'iPhone':'Android')+' capture?',detail:'Verified capture components · '+Math.ceil(spec.size/1000000)+' MB. ScreenMir verifies its SHA-256 and extracts it to your local user folder. No drivers or administrator changes are made.',buttons:['Cancel','Download and install'],defaultId:1,cancelId:0});
    if(answer.response!==1)return false;
    const key=id==='ios'?'iosPath':'scrcpyPath';
    try{
      settings[key]=await installer.install(id,v=>{state.install=v;publish();});
      state.install={engine:id,phase:'complete',received:spec.size,total:spec.size};await saveSettings();
      notice((id==='ios'?'iPhone':'Android')+' capture component ready. '+(id==='ios'?'Return to Studio and connect your phone.':'Authorize your phone and refresh devices.'));
      return true;
    }catch(error){state.install={engine:id,phase:'error',received:0,total:spec.size};throw error;}
  }));
  route('setup:cancelInstall',()=>{if(state.install?.phase==='downloading')installer.cancel();return true;});
  route('audio:listOutputs',()=>operation(async()=>{state.audioOutputs=await meter.list();return state.audioOutputs;}));
  route('audio:startMonitor',(id='')=>operation(async()=>{
    if(typeof id!=='string'||id.length>1024)throw new Error('Invalid audio output.');
    if(id&&!state.audioOutputs.some(d=>d.id===id))throw new Error('Refresh and select an available Windows audio output.');
    meter.start(id);return true;
  }));
  route('audio:stopMonitor',()=>{probe.stop();state.probe=probe.snapshot();meter.stop();publish();return true;});
  route('audio:probeStart',(signal,mode)=>{ensureIdle();if(state.audioMonitorState!=='running')throw new Error('Start the real playback meter first.');probe.start(signal,mode);state.probe=probe.snapshot();publish();return true;});
  route('audio:probePhase',phase=>{probe.mark(phase);state.probe=probe.snapshot();publish();return true;});
  route('audio:probeStop',()=>{probe.stop();state.probe=probe.snapshot();publish();return true;});
  route('audio:probeReset',()=>{probe.reset();state.probe=probe.snapshot();publish();return true;});
  route('timing:interfaces',()=>interfaces());
  route('timing:start',address=>operation(async()=>{
    if(typeof address!=='string'||!interfaces().some(i=>i.id===address))throw new Error('Choose a private local network adapter.');
    const answer=await dialog.showMessageBox(window,{type:'question',title:'Open local timing page',message:'Start a temporary private-network timing page?',detail:'A static test clock will be accessible on the chosen local network address for up to 15 minutes. It stores no audio, video or personal data. No firewall rule is changed.',buttons:['Cancel','Start timing page'],defaultId:1,cancelId:0});
    if(answer.response!==1)return false;
    return timing.start(address);
  }));
  route('timing:stop',()=>{timing.stop();return true;});
  route('timing:copy',()=>{if(!state.timing)throw new Error('Start a timing page first.');clipboard.writeText(state.timing.url);return true;});
  route('timing:summary',values=>summarizeLatency(values));
  route('timing:save',async(values,transport)=>{
    const metrics=summarizeLatency(values);if(!['ios-usb','ios-airplay','android-usb','android-wifi'].includes(transport))throw new Error('Invalid test transport.');
    const result=await dialog.showSaveDialog(window,{title:'Save measured video latency report',defaultPath:'screenmir-latency-test.json',filters:[{name:'JSON',extensions:['json']}]});
    if(result.canceled)return false;
    await fs.writeFile(result.filePath,JSON.stringify({appVersion:app.getVersion(),createdAt:new Date().toISOString(),method:'User-entered same-frame source-versus-native-window clock observations',transport,samplesMs:values,...metrics},null,2),'utf8');notice('Latency evidence report saved.');return true;
  });
  route('setup:openMixer',()=>shell.openExternal('ms-settings:apps-volume'));
  route('setup:openBluetooth',()=>shell.openExternal('ms-settings:bluetooth'));
  route('setup:openSound',()=>shell.openExternal('ms-settings:sound'));
  route('setup:chooseScrcpy',async()=>{
    const result=await dialog.showOpenDialog(window,{title:'Select the Android capture executable',properties:['openFile'],filters:[{name:'Executable',extensions:['exe']}]});
    if(result.canceled)return null;
    if(path.basename(result.filePaths[0]).toLowerCase()!=='scrcpy.exe')throw new Error('Select the Android capture executable from its verified distribution.');
    settings.scrcpyPath=result.filePaths[0];await saveSettings();notice('Android engine path saved.');return settings.scrcpyPath;
  });
  route('setup:openLink',async(name)=>{if(!Object.hasOwn(urls,name))throw new Error('Unknown link.');await shell.openExternal(urls[name]);});
  route('ios:list',async()=>{if(discoverBusy||pending||iosSelected)return state.iosDevices;await discover(true);return state.iosDevices;});
  route('ios:start',id=>operation(async()=>{
    if(!settings.iosPath||!state.iosConnected)throw new Error('Connect your iPhone first.');
    if(discoverBusy||driverSetup.busy)throw new Error('Wait for the current USB check to finish, then retry.');
    if(state.androidState==='starting'||state.androidState==='running')throw new Error('Stop the Android session before opening iOS.');
    if(iosSelected&&iosSelected!==id)throw new Error('Detach the existing iOS session first.');
    if(!state.iosDevices.some(d=>d.id===id&&d.online!==false))throw new Error('Refresh and select an available device.');
    state.iosState='starting';resetIOSProgress();state.iosError=null;state.iosDiagnostics=[];publish();
    try{
      const selected=state.iosDevices.find(d=>d.id===id);
      if(selected.transport==='usb'&&settings.iosPath){
        const readiness=driverSetup.state.phase==='ready'&&driverSetup.engine===settings.iosPath?driverSetup.state:await driverSetup.diagnose(settings.iosPath,{force:false});
        if(readiness.phase!=='ready')throw Object.assign(new Error(readiness.detail+' Open Windows driver setup in ScreenMir.'),{code:'DRIVER_SETUP'});
      }
      const live=await ios.start(id,{size:settings.iosSize,fps:settings.iosFps,protocol:settings.iosProtocol,audio:settings.iosAudio,wirelessFreshVideo:settings.wirelessFreshVideo});iosSelected=id;iosMisses=0;state.iosState='running';state.geometry=live.geometry||null;state.iosFps=live.fps??null;recordIOSProgress(live);state.iosDiagnostics=live.attempts||[];notice(live.recovered?'Capture recovered using the alternate USB protocol.':'ScreenMir capture is live. Select ScreenMir Capture in OBS.');return live;
    }catch(e){state.iosState='error';state.iosError={code:typeof e.code==='string'?e.code:'CAPTURE_FAILED',detail:safeDetail(e.message,[...driverSetup.records.values()])};state.iosDiagnostics=e.diagnostics||[];state.geometry=null;state.iosFps=null;resetIOSProgress();publish();throw new Error(state.iosError.detail);}

  }));
  route('ios:viewTransform',(turns,crop)=>operation(async()=>{
    if(!iosSelected||state.iosState!=='running')throw new Error('Open an active iOS capture first.');
    const result=await ios.transform(iosSelected,turns,crop);
    state.iosView=result;return result;
  }));
  route('ios:showPreview',()=>operation(async()=>{if(!iosSelected||state.iosState!=='running')throw new Error('Open an active iOS capture first.');const r=await ios.showPreview(iosSelected);if(state.iosProgress)state.iosProgress.previewVisible=r.visible===true;return r;}));
  route('ios:snapshot',()=>operation(async()=>{if(!ios||!iosSelected||state.iosState!=='running')throw new Error('Open an active iOS capture first.');return ios.screenshot(iosSelected);}));
  route('ios:detach',()=>operation(async()=>{previewArm=null;let result=null;if(iosSelected)result=await ios.stop();iosSelected=null;state.geometry=null;state.iosFps=null;resetIOSProgress();if(result&&result.safeToRetry!==true){state.iosState='error';state.iosError={code:'USB_RESTORE',detail:'Capture stopped but USB restoration was not confirmed. Reconnect the phone and restart ScreenMir before retrying.'};}else{state.iosState='idle';state.iosError=null;}notice('ScreenMir capture stopped.');return true;}));
  route('android:list',()=>operation(async()=>{state.androidDevices=await android.list(settings.scrcpyPath);return state.androidDevices;}));
  route('android:start',id=>operation(async()=>{
    if(iosSelected)throw new Error('Detach the iOS session before opening Android.');
    await android.start(settings.scrcpyPath,{serial:id,preset:settings.preset,audio:settings.audio,audioCodec:settings.audioCodec,audioBuffer:settings.audioBuffer,audioBitrate:settings.audioBitrate});notice('Android capture is starting. Wait for native frame confirmation.');
  }));
  route('android:stop',()=>{ensureIdle();previewArm=null;android.stop();});
  route('bluetooth:list',()=>operation(async()=>{state.bluetoothDevices=await bluetooth.list();return state.bluetoothDevices;}));
  route('bluetooth:connect',id=>operation(async()=>{if(!state.bluetoothDevices.some(d=>d.id===id))throw new Error('Refresh and select a paired device.');await bluetooth.connect(id,{reconnect:settings.btReconnect});notice('Opening Bluetooth audio receiver.');}));
  route('bluetooth:disconnect',()=>{ensureIdle();bluetooth.disconnect();});
  route('diagnostic:save',async(checks,mode)=>{
    const safeMode=['usb','hybrid','wireless','android'].includes(mode)?mode:'usb';
    const result=await dialog.showSaveDialog(window,{title:'Save local audio compatibility report',defaultPath:'screenmir-audio-test.json',filters:[{name:'JSON',extensions:['json']}]});
    if(result.canceled)return false;
    await fs.writeFile(result.filePath,JSON.stringify({appVersion:app.getVersion(),createdAt:new Date().toISOString(),mode:safeMode,...report(checks),continuityProbe:probe.snapshot().mode===safeMode?probe.snapshot():null},null,2),'utf8');notice('Audio compatibility report saved.');return true;
  });
  iosPoll=setInterval(pollIOS,750);iosPoll.unref();enginePoll=setInterval(()=>void discover(),3500);enginePoll.unref();createWindow();void discover();
});
app.on('window-all-closed',()=>app.quit());
app.on('before-quit',event=>{if(driverSetup?.mutating){event.preventDefault();notice('Wait for the Windows driver transaction to finish.');return;}quitting=true;clearInterval(iosPoll);clearInterval(enginePoll);ios?.close();timing?.stop();installer?.cancel();meter?.stop();android?.stop();bluetooth?.disconnect();});
