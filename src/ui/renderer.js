'use strict';
(() => {
const $=id=>document.getElementById(id);
const txt=(id,value)=>{$(id).textContent=value;};
const api=window.screenmir;
const initial={iosView:{turns:0,crop:0},iosDriver:{phase:'idle',appleReady:null,filterReady:null,devices:[],detail:'Connect an iPhone to check Windows USB support.'},iosError:null,iosUSB:{phase:'checking',count:null,detail:'Checking Windows USB devices…'},settings:{preset:'latency',audio:'output',iosSize:0,iosFps:60,iosProtocol:1,iosAudio:true,wirelessProfile:'smooth',wirelessFreshVideo:false,theme:'dark',scrcpyPath:'',iosPath:'',autoDetect:true,nativeOnly:true,audioCodec:'opus',audioBitrate:128,audioBuffer:0,btReconnect:false},iosConnected:false,iosDevices:[],iosState:'idle',geometry:null,androidDevices:[],androidState:'idle',metrics:{},bluetoothDevices:[],bluetoothState:'idle',notice:'Ready to connect.'};
let state=initial,platform='ios',busy=false,snapshotData=null,activePage='studio',liveStream=null,previewPending=false;
let latencySamples=[],latencyStats=null;
function stopLive(){if(liveStream){for(const track of liveStream.getTracks())track.stop();liveStream=null;}$('liveVideo').srcObject=null;}
const checks=[['game','Game audio through PC headphones'],['mic','Teammate hears phone microphone'],['team','Teammate audio still audible with mic on'],['obs','OBS recording has game + team audio'],['commentary','OBS recording has your commentary'],['echo','No duplicate sound or echo'],['sync','Audio and video stay synchronized']];
const choices={};
function list(id,items,placeholder){
  const select=$(id),previous=select.value;
  const current=JSON.stringify(items);
  if(select.dataset.list===current&&select.dataset.placeholder===placeholder)return;
  select.dataset.list=current;select.dataset.placeholder=placeholder;
  select.replaceChildren(new Option(placeholder,''));
  for(const item of items){
    const opt=new Option(String(item.name)+(item.transport?' · '+item.transport:'')+(item.online===false?' · '+(item.state||'unavailable'):''),item.id);
    opt.disabled=item.online===false;select.append(opt);
  }
  if(items.some(d=>d.id===previous&&d.online!==false))select.value=previous;
  else if(items.filter(d=>d.online!==false).length===1)select.value=items.find(d=>d.online!==false).id;
}
function render(s=state){
  state={...initial,...s};const config=state.settings||initial.settings;
  document.documentElement.dataset.theme=config.theme;
  const capture=platform==='ios'?state.iosState:state.androidState;
  const otherActive=platform==='ios'?['starting','running','stopping'].includes(state.androidState):['starting','running'].includes(state.iosState);
  const active=['starting','running','stopping'].includes(capture);
  const running=capture==='running';
  if((!running||config.nativeOnly)&&liveStream)stopLive();
  $('nativeOnly').checked=config.nativeOnly!==false;
  $('iosQuality').hidden=platform!=='ios';$('androidQuality').hidden=platform!=='android';
  const live=running&&!!liveStream;
  $('liveVideo').hidden=!live;
  $('listPreview').disabled=busy||previewPending||!running||config.nativeOnly!==false;
  $('startPreview').disabled=busy||previewPending||!running||config.nativeOnly!==false||!$('previewWindows').value;
  $('endPreview').hidden=!live;
  const anyRunning=state.iosState==='running'||state.androidState==='running';
  txt('topText',anyRunning?'Capture active':state.iosConnected?'Capture ready':state.iosUSB?.count>0?'iPhone USB detected':'Not connected');
  $('topStatus').querySelector('.dot').classList.toggle('idle',!anyRunning);
  txt('captureTag',capture.toUpperCase());$('captureTag').classList.toggle('live',running);
  txt('captureState',capture[0].toUpperCase()+capture.slice(1));
  txt('resMetric',platform==='ios'?(state.geometry?.width&&state.geometry?.height?state.geometry.width+' × '+state.geometry.height:'—'):(state.metrics?.resolution||'—'));
  txt('fpsMetric',Number.isFinite(platform==='ios'?state.iosFps:state.metrics?.fps)?(platform==='ios'?state.iosFps:state.metrics.fps).toFixed(0):'—');
  txt('previewTitle',running?(platform==='ios'&&state.iosProgress?.previewVisible===false?'Capture active · window hidden':'Native capture window open'):capture==='starting'?'Connecting…':capture==='disconnected'?'Connection interrupted':capture==='error'?'Capture could not start':'Connect your device');
  txt('previewCopy',running?(config.nativeOnly!==false?'Native-only mode: capture this native window directly in OBS.':'Choose its native window for an optional local live monitor, or capture directly in OBS.'):capture==='starting'?'Wait for the native engine to confirm capture.':capture==='disconnected'?'Reconnect the engine or check your cable.':capture==='error'?'See the capture error below.':'Choose iPhone or Android, then open a clean native capture window.');
  if(running&&platform==='ios'&&state.iosProgress?.previewVisible===false)txt('previewCopy','Select Show capture window to restore the native OBS source.');
  const showSnapshot=platform==='ios'&&running&&!!snapshotData&&!live;
  $('snapshot').hidden=!showSnapshot;$('snapshotLabel').hidden=!showSnapshot;$('emptyPreview').hidden=showSnapshot||live;
  if(!showSnapshot) $('snapshot').removeAttribute('src');else $('snapshot').src=snapshotData;
  if(!running||platform==='android')snapshotData=null;
  list('iosDevices',state.iosDevices||[],state.iosConnected?'Choose iOS source':state.iosUSB?.count>0?'iPhone detected · preparing':'Waiting for iPhone');
  list('androidDevices',state.androidDevices||[],'Choose Android device');
  list('btDevices',state.bluetoothDevices||[],'Choose paired audio source');
  $('startIOS').disabled=busy||!state.iosConnected||!$('iosDevices').value||active||otherActive;
  $('startAndroid').disabled=busy||!config.scrcpyPath||!$('androidDevices').value||active||otherActive;
  const usb=state.iosUSB||initial.iosUSB, preparing=usb.phase==='installing';
  const driver=state.iosDriver||initial.iosDriver, driverBusy=['checking','installing'].includes(driver.phase);
  const iosChoice=state.iosDevices?.find(d=>d.id===$('iosDevices').value), usbSource=iosChoice?.transport==='usb';
  if(platform==='ios'&&usbSource&&(driver.phase!=='ready'||iosChoice.paired===false))$('startIOS').disabled=true;
  txt('iosHint',state.iosError?'Capture needs attention. See the error in the workspace.':usbSource?iosChoice.paired===false?'Unlock iPhone and approve Trust, then refresh.':driver.phase==='ready'?'iPhone detected · Windows drivers ready. Open capture.':driver.detail:usb.detail);
  $('captureError').hidden=platform!=='ios'||!state.iosError;
  txt('captureErrorCode',state.iosError?.code||'');txt('captureErrorDetail',state.iosError?.detail||'');
  txt('driverState',driver.phase==='needs-install'?'SETUP NEEDED':driver.phase.toUpperCase());
  $('driverState').classList.toggle('live',driver.phase==='ready');
  for(const [key,name] of [['apple','Apple'],['filter','Filter']]){
    const ready=driver[key+'Ready'];txt('driver'+name,ready===true?'Ready':ready===false?'Needs attention':'Not checked');
    txt('driver'+name+'Detail',driver[key+'Detail']||'');
  }
  txt('driverDetail',driver.detail||'');list('driverDevice',driver.devices||[],'Choose connected iPhone');
  $('driverDevice').disabled=driverBusy||busy;
  $('installDrivers').disabled=busy||driverBusy||driver.phase!=='needs-install'||!$('driverDevice').value||active||otherActive;
  $('driverProgress').hidden=!driver.progressDetail;txt('driverProgress',driver.progressDetail||'');
  $('driverStudio').hidden=driver.phase!=='ready';
  $('repairDrivers').disabled=busy||driverBusy||!$('driverDevice').value||!config.iosPath||active||otherActive;
  $('iosWireless').disabled=busy||!config.iosPath||active||otherActive;
  txt('iosWireless',state.iosReceiver?'Stop Wi-Fi receiver':'Enable Wi-Fi receiver');
  for(const key of ['iosSize','iosFps','iosProtocol']){$(key).value=String(config[key]??initial.settings[key]);$(key).disabled=busy||active;}
  $('wirelessProfile').value=config.wirelessProfile||'smooth';$('wirelessProfile').disabled=busy||active||otherActive||state.iosReceiver;
  $('wirelessFreshVideo').checked=config.wirelessFreshVideo===true;$('wirelessFreshVideo').disabled=busy||active||otherActive;
  $('copyPerformance').hidden=platform!=='ios'||!running;
  const progress=state.iosProgress;
  txt('wirelessHint',state.iosReceiver?'Receiver active. Stop it before changing quality. Actual phone output may differ.':'Advertised AirPlay source capability. Actual phone output may differ.');
  if(running&&platform==='ios'&&progress?.unchangedMs>=750)txt('wirelessHint','No new decoded frame observed for '+(progress.unchangedMs/1000).toFixed(1)+' s during polling. A static phone screen can be normal.');
  $('iosAudio').checked=config.iosAudio!==false;$('iosAudio').disabled=busy||active;

  txt('refreshIOS',state.iosConnected&&state.iosDevices?.some(d=>d.online!==false)?'Refresh':'Connect iPhone');
  $('refreshIOS').disabled=busy||preparing||active||otherActive;
  $('setupAutoIOS').disabled=busy||preparing||active||otherActive;
  $('iosDriverHelp').hidden=!config.iosPath||(!usb.count&&!usbSource);
  $('setupDriverIOS').disabled=busy||preparing||driverBusy||!config.iosPath||active||otherActive;
  $('iosInstallStatus').hidden=!preparing;
  $('iosInstallProgress').hidden=!preparing;
  $('iosInstallProgress').value=state.install?.total?Math.min(1,state.install.received/state.install.total):0;
  txt('iosInstallStatus',state.install?.phase==='extracting'?'Verifying and preparing capture components…':'Preparing iPhone capture · '+Math.floor(100*$('iosInstallProgress').value)+'%');
  $('refreshAndroid').disabled=busy||!config.scrcpyPath;
  $('snapshotBtn').disabled=busy||platform!=='ios'||!running;
  const view=state.iosView||initial.iosView;
  $('iosViewControls').hidden=platform!=='ios'||!running;
  txt('viewAngle',view.turns*90+'°');$('edgeCrop').value=String(view.crop);
  for(const id of ['rotateLeft','rotateRight','resetView','edgeCrop'])$(id).disabled=busy||!running;
  $('showIOSPreview').hidden=platform!=='ios'||!running;$('showIOSPreview').disabled=busy||!running;
  $('stopBtn').disabled=busy||!(active||capture==='disconnected'||capture==='error');
  txt('stopBtn',platform==='ios'?'Stop capture':'Stop Android capture');
  txt('iosEngineState',state.iosConnected?'CONNECTED':'NOT CONNECTED');
  $('iosEngineState').classList.toggle('live',state.iosConnected);
  txt('androidEngineState',config.scrcpyPath?'CONFIGURED':'NOT CONFIGURED');
  txt('scrcpyPath',config.scrcpyPath?'Capture component ready':'Component missing · reinstall ScreenMir');
  txt('iosPath',config.iosPath?'Capture component ready':'Component missing · reinstall ScreenMir');
  const engineBusy=busy||preparing||['starting','running','stopping'].includes(state.androidState)||['starting','running'].includes(state.iosState);
  for(const id of ['installAndroid','chooseScrcpy'])$(id).disabled=engineBusy||!!config.scrcpyPath;
  $('autoDetect').checked=config.autoDetect!==false;
  const install=state.install;
  $('installProgress').hidden=!install||!['downloading','extracting'].includes(install.phase);
  $('installProgress').value=install?.total?Math.min(1,install.received/install.total):0;
  $('cancelInstall').hidden=install?.phase!=='downloading';
  if(install){const engine=install.engine==='ios'?'iPhone capture':'Android capture';txt('installStatus',install.phase==='downloading'?engine+' · '+Math.floor(100*install.received/install.total)+'% downloaded':install.phase==='extracting'?engine+' · verified, safely extracting…':install.phase==='complete'?engine+' · installed and ready.':engine+' · installation did not finish. See status below.');}
  const monitor=state.audioMonitorState||'idle',audio=state.audioMeter;
  txt('monitorState',monitor.toUpperCase());$('monitorState').classList.toggle('live',monitor==='running');
  list('audioOutputs',state.audioOutputs||[],'System default multimedia output');
  $('audioOutputs').disabled=['starting','running','stopping'].includes(monitor);
  $('refreshOutputs').disabled=busy||['starting','running','stopping'].includes(monitor);
  $('startMonitor').disabled=busy||['starting','running','stopping'].includes(monitor);
  $('stopMonitor').disabled=!['starting','running'].includes(monitor);
  txt('meterEndpoint',audio?.available?audio.endpoint||'Default playback':monitor==='running'?'No readable selected Windows output. Check Sound settings.':'Start the monitor to identify the active output.');
  for(const [name,key] of [['desktop','desktop'],['engine','engine']]){
    const value=audio?.available&&typeof audio[key]==='number'?audio[key]:null;
    $(name+'Meter').value=value??0;txt(name+'Level',value===null?'—':Math.round(value*100)+'%');
  }
  txt('sessionStatus',audio?.available?(audio.engineSessions?audio.engineSessions+' matching native session(s) · '+(audio.mutedSessions||0)+' muted':'No matching native app session on this output; Bluetooth or another endpoint may be in use.'):'Native app sessions not observed.');
  const probe=state.probe||{phases:[],active:false};
  $('startProbe').disabled=busy||monitor!=='running'||probe.active;
  $('phaseOn').disabled=busy||!probe.active||probe.phases.at(-1)?.phase==='mic-on';
  $('phaseOff').disabled=busy||!probe.active||probe.phases.at(-1)?.phase==='mic-off';
  $('stopProbe').disabled=busy||!probe.active;
  $('routeMode').disabled=probe.active;
  $('probeSignal').disabled=probe.active;
  $('probeResults').replaceChildren();
  for(const p of probe.phases||[]){
    const row=document.createElement('div');row.className='probe-row';
    const name=document.createElement('strong');name.textContent=p.phase==='mic-on'?'Game mic on':'Game mic off';
    const detail=document.createElement('span');detail.textContent=p.samples+' samples · '+p.unavailable+' unavailable · longest low '+(p.longestLowMs/1000).toFixed(1)+' s';row.append(name,detail);$('probeResults').append(row);
  }
  txt('probeNote',probe.warning||(probe.active?'Listening to peak levels only. Keep a continuous known sound playing.':probe.phases.length?'Check finished. Confirm actual game/team audio with the listening checklist.':'Start the live meter first. No result has been measured.'));
  $('btReconnect').checked=config.btReconnect===true;
  $('btReconnect').disabled=['starting','running','stopping','retrying'].includes(state.bluetoothState);
  $('timingNetwork').disabled=!!state.timing;
  $('refreshNetworks').disabled=busy||!!state.timing;
  $('startTiming').disabled=busy||!!state.timing||!$('timingNetwork').value;
  $('stopTiming').disabled=!state.timing;$('copyTiming').disabled=!state.timing;
  $('timingUrl').value=state.timing?.url||'';
  renderLatency();
  $('androidAudio').value=config.audio;
  $('audioCodec').value=config.audioCodec||'opus';$('audioBuffer').value=String(config.audioBuffer??0);$('audioBitrate').value=String(config.audioBitrate??128);
  $('audioCodec').disabled=busy||config.audio==='off';$('audioBuffer').disabled=busy||config.audio==='off';$('audioBitrate').disabled=busy||config.audio==='off'||config.audioCodec==='raw';
  document.querySelectorAll('[data-profile]').forEach(b=>{b.classList.toggle('selected',b.dataset.profile===config.preset);b.disabled=busy;});
  txt('btState',String(state.bluetoothState).toUpperCase());$('btState').classList.toggle('live',state.bluetoothState==='running');
  $('refreshBT').disabled=busy;
  $('connectBT').disabled=busy||!$('btDevices').value||['starting','running','stopping','retrying'].includes(state.bluetoothState);
  $('disconnectBT').disabled=busy||!['starting','running','retrying'].includes(state.bluetoothState);
  txt('notice',state.notice||'Ready to connect.');
}
function page(name){
  activePage=name;document.querySelectorAll('.page').forEach(s=>s.hidden=s.id!==name);
  document.querySelectorAll('.nav').forEach(b=>b.classList.toggle('active',b.dataset.page===name));
  txt('heading',{studio:'Studio',audio:'Audio lab',benchmark:'Benchmark',setup:'Setup'}[name]);
}
async function invoke(name,...args){
  if(!api){txt('notice','Desktop runtime required. Start the Electron application.');return null;}
  if(busy)return null;
  busy=true;render();
  try{const result=await api[name](...args);if(!result?.ok)throw new Error(result?.error||'Operation failed.');return result.value??true;}
  catch(e){state={...state,notice:e.message};return null;}
  finally{busy=false;render();}
}
function verify(){
  let pass=0,fail=0;
  for(const c of checks){const value=choices[c[0]];if(value==='pass')pass++;if(value==='fail')fail++;}
  txt('checkCount',pass+' / '+checks.length);
  txt('verdict',fail?'One or more checks failed. Adjust the audio route and retest.':pass===checks.length?'User-confirmed working on this device and setup.':'Not verified. Complete every check on your physical device.');
}
function createChecks(){
  for(const [key,label] of checks){
    const row=document.createElement('div');row.className='test-row';
    const text=document.createElement('span');text.textContent=label;
    const select=document.createElement('select');select.setAttribute('aria-label',label);select.dataset.check=key;
    for(const [value,name] of [['unknown','Not tested'],['pass','Pass'],['fail','Fail']])select.add(new Option(name,value));
    select.addEventListener('change',()=>{choices[key]=select.value;verify();});
    row.append(text,select);$('checkItems').append(row);
  }
}
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>page(b.dataset.page));
document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>page(b.dataset.go));
document.querySelectorAll('[data-link]').forEach(b=>b.onclick=()=>invoke('openLink',b.dataset.link));
document.querySelectorAll('[data-platform]').forEach(b=>b.onclick=()=>{
  stopLive();platform=b.dataset.platform;document.querySelectorAll('[data-platform]').forEach(n=>n.classList.toggle('selected',n===b));$('iosControls').hidden=platform!=='ios';$('androidControls').hidden=platform!=='android';render();
});
document.querySelectorAll('[data-profile]').forEach(b=>b.onclick=()=>invoke('updateSettings',{preset:b.dataset.profile}));
$('theme').onclick=()=>invoke('updateSettings',{theme:state.settings.theme==='dark'?'light':'dark'});
$('chooseScrcpy').onclick=()=>invoke('chooseScrcpy');
$('installAndroid').onclick=()=>invoke('installEngine','android');
$('cancelInstall').onclick=()=>api?.cancelInstall();
$('autoDetect').onchange=e=>invoke('updateSettings',{autoDetect:e.target.checked});
$('nativeOnly').onchange=e=>{if(e.target.checked)stopLive();invoke('updateSettings',{nativeOnly:e.target.checked});};
$('refreshOutputs').onclick=()=>invoke('listOutputs');
$('startMonitor').onclick=()=>invoke('startAudioMonitor',$('audioOutputs').value);
$('startProbe').onclick=()=>invoke('startProbe',$('probeSignal').value,$('routeMode').value);
$('phaseOn').onclick=()=>invoke('markProbe','mic-on');
$('phaseOff').onclick=()=>invoke('markProbe','mic-off');
$('stopProbe').onclick=()=>invoke('stopProbe');
$('volumeMixer').onclick=()=>invoke('openMixer');
$('bluetoothSettings').onclick=()=>invoke('openBluetooth');
$('btReconnect').onchange=e=>invoke('updateSettings',{btReconnect:e.target.checked});
$('audioCodec').onchange=e=>invoke('updateSettings',{audioCodec:e.target.value});
$('audioBuffer').onchange=e=>invoke('updateSettings',{audioBuffer:Number(e.target.value)});
$('audioBitrate').onchange=e=>invoke('updateSettings',{audioBitrate:Number(e.target.value)});
$('stopMonitor').onclick=()=>invoke('stopAudioMonitor');
$('soundSettings').onclick=()=>invoke('openSound');
$('refreshIOS').onclick=()=>invoke(state.iosConnected&&state.iosDevices?.some(d=>d.online!==false)?'listIOS':'autoConnectIOS');
$('setupAutoIOS').onclick=()=>invoke('autoConnectIOS');
$('iosDriverHelp').onclick=()=>{page('setup');if(!['ready','checking','installing'].includes(state.iosDriver.phase))invoke('iosDrivers');};
$('setupDriverIOS').onclick=()=>invoke('iosDrivers');
$('installDrivers').onclick=()=>invoke('installIOSDrivers',$('driverDevice').value);
$('repairDrivers').onclick=()=>invoke('installIOSDrivers',$('driverDevice').value,true);
$('iosWireless').onclick=()=>invoke('iosReceiver',!state.iosReceiver);
$('copyIOSDiagnostics').onclick=()=>invoke('copyIOSDiagnostics');
$('copyPerformance').onclick=()=>invoke('copyIOSDiagnostics');
$('showIOSPreview').onclick=()=>invoke('showIOSPreview');
async function applyView(turns,crop){snapshotData=null;await invoke('transformIOS',turns,crop);}
$('rotateLeft').onclick=()=>applyView((state.iosView.turns+3)%4,state.iosView.crop);
$('rotateRight').onclick=()=>applyView((state.iosView.turns+1)%4,state.iosView.crop);
$('resetView').onclick=()=>applyView(0,0);
$('edgeCrop').onchange=e=>applyView(state.iosView.turns,Number(e.target.value));
$('wirelessProfile').onchange=e=>invoke('updateSettings',{wirelessProfile:e.target.value});
$('wirelessFreshVideo').onchange=e=>invoke('updateSettings',{wirelessFreshVideo:e.target.checked});
for(const key of ['iosSize','iosFps','iosProtocol'])$(key).onchange=e=>invoke('updateSettings',{[key]:Number(e.target.value)});
$('iosAudio').onchange=e=>invoke('updateSettings',{iosAudio:e.target.checked});
$('driverDevice').onchange=()=>render();
$('refreshAndroid').onclick=()=>invoke('listAndroid');
$('startIOS').onclick=()=>invoke('startIOS',$('iosDevices').value);
$('startAndroid').onclick=()=>invoke('startAndroid',$('androidDevices').value);
$('stopBtn').onclick=()=>{stopLive();return invoke(platform==='ios'?'detachIOS':'stopAndroid');};
$('snapshotBtn').onclick=async()=>{stopLive();const result=await invoke('snapshotIOS');if(typeof result==='string'&&result.startsWith('data:image/png;base64,')){snapshotData=result;render();}};
$('listPreview').onclick=async()=>{
 const windows=await invoke('listPreviewWindows');
 if(Array.isArray(windows)){list('previewWindows',windows,'Select the native phone window');$('previewWindows').hidden=false;$('startPreview').hidden=false;render();}
};
$('previewWindows').onchange=()=>render();
$('startPreview').onclick=async()=>{
 if(previewPending||!api||state.settings.nativeOnly!==false)return;
 previewPending=true;stopLive();render();
 try{
  const granted=await api.armPreview($('previewWindows').value);
  if(!granted.ok)throw new Error(granted.error);
  // The user has explicitly chosen and requested a single local window.
  const stream=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:60,max:60}},audio:false});
  if(state.settings.nativeOnly!==false||(platform==='ios'?state.iosState:state.androidState)!=='running'){stream.getTracks().forEach(t=>t.stop());throw new Error('Capture stopped before the preview opened.');}
  liveStream=stream;$('liveVideo').srcObject=stream;await $('liveVideo').play();
  stream.getVideoTracks()[0]?.addEventListener('ended',()=>{stopLive();render();},{once:true});
  state={...state,notice:'Local monitor active. For lowest latency, use the native capture window in OBS.'};
 }catch(e){stopLive();state={...state,notice:'Could not open the selected window preview. '+e.message};}
 finally{previewPending=false;render();}
};
$('endPreview').onclick=()=>{stopLive();render();};
window.addEventListener('beforeunload',stopLive);
$('refreshBT').onclick=()=>invoke('listBluetooth');
$('connectBT').onclick=()=>invoke('connectBluetooth',$('btDevices').value);
$('disconnectBT').onclick=()=>invoke('disconnectBluetooth');
$('androidAudio').onchange=e=>invoke('updateSettings',{audio:e.target.value});
$('routeMode').onchange=e=>{
  const hints={usb:'Use the phone mic in-game and PC headphones for monitoring. Verify teammate audio after turning the mic on.',hybrid:'Pair the phone, connect Bluetooth audio below, then disable duplicate native sound. A2DP is not a phone-microphone channel; verify game voice chat independently.',wireless:'Connect AirPlay through the native capture service. Verify sound and voice chat on your specific iOS version.',android:'Use Android output or playback capture, depending on device support. Keep the phone microphone available for your game.'};
  const routes={usb:'USB first: enable Play captured audio on PC in Studio. Select your PC headphone output in Windows and OBS. If teammate audio disappears, try hybrid. The phone mic stays with the game; the XLR/PC mic stays with OBS.',hybrid:'Disable Play captured audio on PC in Studio and restart capture. Pair and connect the phone to this PC with the receiver below, select the PC audio route on the phone if available, then use OBS Desktop Audio for the selected playback device. Avoid adding native app audio a second time. Do not assume the Bluetooth route contains the phone mic.',wireless:'Choose the AirPlay receiver in Control Center. If audio disappears when the mic is on, test USB first. Use a separate PC mic for OBS.',android:'Try output, playback or duplicate as supported by Android and the game; avoid combining the native and Bluetooth audio paths. Use a separate PC mic for OBS.'};
  txt('routeNote',hints[e.target.value]);txt('routeGuide',routes[e.target.value]);$('probeSignal').value=e.target.value==='hybrid'?'desktop':'engine';$('resetReport').click();invoke('resetProbe');
};
$('saveReport').onclick=()=>invoke('saveDiagnostic',{...choices},$('routeMode').value);
$('resetReport').onclick=()=>{document.querySelectorAll('[data-check]').forEach(s=>{s.value='unknown';choices[s.dataset.check]='unknown';});verify();};
function renderLatency(){
  const fmt=v=>typeof v==='number'?v.toFixed(1)+' ms':'—';
  txt('latencyMedian',fmt(latencyStats?.median));txt('latencyP95',fmt(latencyStats?.p95));txt('latencyCount',String(latencySamples.length));
  txt('latencyVerdict',latencyStats?.verdict||'No measurements yet. Enter a real observation.');
  txt('latencySamples',latencySamples.length?latencySamples.map(v=>v.toFixed(1)).join(' · ')+' ms':'No samples.');
  $('undoLatency').disabled=busy||!latencySamples.length;$('resetLatency').disabled=busy||!latencySamples.length;$('saveLatency').disabled=busy||!latencySamples.length;
  $('latencyTransport').disabled=latencySamples.length>0;
  $('addLatency').disabled=busy||latencySamples.length>=100;
}
async function setSamples(values){
  if(!values.length){latencySamples=[];latencyStats=null;render();return;}
  const result=await invoke('latencySummary',values);
  if(result&&typeof result.median==='number'){latencySamples=values;latencyStats=result;render();}
}
$('refreshNetworks').onclick=async()=>{const ids=await invoke('listInterfaces');if(Array.isArray(ids)){list('timingNetwork',ids,'Choose a private local adapter');render();}};
$('timingNetwork').onchange=()=>render();
$('startTiming').onclick=()=>invoke('startTiming',$('timingNetwork').value);
$('stopTiming').onclick=()=>invoke('stopTiming');
$('copyTiming').onclick=()=>invoke('copyTiming');
$('addLatency').onclick=async()=>{
 const raw=$('latencySample').value,value=Number(raw);
 if(!raw.trim()||!Number.isFinite(value)||value<0||value>10000){txt('notice','Enter a valid observed difference between 0 and 10,000 ms.');return;}
 await setSamples([...latencySamples,value]);$('latencySample').value='';
};
$('latencySample').onkeydown=e=>{if(e.key==='Enter')$('addLatency').click();};
$('undoLatency').onclick=()=>setSamples(latencySamples.slice(0,-1));
$('resetLatency').onclick=()=>setSamples([]);
$('saveLatency').onclick=()=>invoke('saveLatency',latencySamples,$('latencyTransport').value);
for(const id of ['iosDevices','androidDevices','btDevices','audioOutputs'])$(id).onchange=()=>render();
createChecks();render();
if(api){api.onState(s=>render(s));api.getState().then(r=>{if(r.ok)render(r.value);}).catch(()=>txt('notice','Unable to initialize desktop services.'));}
else txt('notice','UI preview only · Native desktop runtime is not connected.');
})();
