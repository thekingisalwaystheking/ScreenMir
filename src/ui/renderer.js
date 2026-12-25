'use strict';
(() => {
const $=id=>document.getElementById(id);
const txt=(id,value)=>{$(id).textContent=value;};
const api=window.screenmir;
const initial={settings:{preset:'latency',audio:'output',iosPort:17890,theme:'dark',scrcpyPath:'',iosPath:'',autoDetect:true},iosConnected:false,iosDevices:[],iosState:'idle',geometry:null,androidDevices:[],androidState:'idle',metrics:{},bluetoothDevices:[],bluetoothState:'idle',notice:'Ready to connect.'};
let state=initial,platform='ios',busy=false,snapshotData=null,activePage='studio',liveStream=null,previewPending=false;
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
  if(!running&&liveStream)stopLive();
  const live=running&&!!liveStream;
  $('liveVideo').hidden=!live;
  $('listPreview').disabled=busy||previewPending||!running;
  $('startPreview').disabled=busy||previewPending||!running||!$('previewWindows').value;
  $('endPreview').hidden=!live;
  const anyRunning=state.iosState==='running'||state.androidState==='running';
  txt('topText',anyRunning?'Capture active':state.iosConnected?'Engine connected':'Not connected');
  $('topStatus').querySelector('.dot').classList.toggle('idle',!anyRunning);
  txt('captureTag',capture.toUpperCase());$('captureTag').classList.toggle('live',running);
  txt('captureState',capture[0].toUpperCase()+capture.slice(1));
  txt('resMetric',platform==='ios'?(state.geometry?.width&&state.geometry?.height?state.geometry.width+' × '+state.geometry.height:'—'):(state.metrics?.resolution||'—'));
  txt('fpsMetric',platform==='android'&&Number.isFinite(state.metrics?.fps)?state.metrics.fps.toFixed(0):'—');
  txt('previewTitle',running?'Native capture window open':capture==='starting'?'Connecting…':capture==='disconnected'?'Connection interrupted':'Connect your device');
  txt('previewCopy',running?'Choose its native window for an optional local live monitor, or capture directly in OBS.':capture==='starting'?'Wait for the native engine to confirm capture.':capture==='disconnected'?'Reconnect the engine or check your cable.':'Choose iPhone or Android, then open a clean native capture window.');
  const showSnapshot=platform==='ios'&&running&&!!snapshotData&&!live;
  $('snapshot').hidden=!showSnapshot;$('snapshotLabel').hidden=!showSnapshot;$('emptyPreview').hidden=showSnapshot||live;
  if(!showSnapshot) $('snapshot').removeAttribute('src');else $('snapshot').src=snapshotData;
  if(!running||platform==='android')snapshotData=null;
  list('iosDevices',state.iosDevices||[],state.iosConnected?'Choose iOS source':'Connect engine in Setup');
  list('androidDevices',state.androidDevices||[],'Choose Android device');
  list('btDevices',state.bluetoothDevices||[],'Choose paired audio source');
  $('startIOS').disabled=busy||!state.iosConnected||!$('iosDevices').value||active||otherActive;
  $('startAndroid').disabled=busy||!config.scrcpyPath||!$('androidDevices').value||active||otherActive;
  $('refreshIOS').disabled=busy||!state.iosConnected;
  $('refreshAndroid').disabled=busy||!config.scrcpyPath;
  $('snapshotBtn').disabled=busy||platform!=='ios'||!running;
  $('stopBtn').disabled=busy||!(active||capture==='disconnected'||capture==='error');
  txt('stopBtn',platform==='ios'?'Detach from ScreenMir':'Stop Android capture');
  $('connectIOS').disabled=busy||state.iosState==='running'||state.iosState==='starting';
  txt('iosEngineState',state.iosConnected?'CONNECTED':'NOT CONNECTED');
  $('iosEngineState').classList.toggle('live',state.iosConnected);
  txt('androidEngineState',config.scrcpyPath?'CONFIGURED':'NOT CONFIGURED');
  txt('scrcpyPath',config.scrcpyPath||'No executable selected');
  txt('iosPath',config.iosPath||'No executable selected');
  const engineBusy=busy||['starting','running','stopping'].includes(state.androidState)||['starting','running'].includes(state.iosState);
  for(const id of ['installIOS','installAndroid','chooseIOS','chooseScrcpy'])$(id).disabled=engineBusy;
  $('launchIOS').disabled=busy||!config.iosPath;
  $('autoDetect').checked=config.autoDetect!==false;
  const install=state.install;
  $('installProgress').hidden=!install||!['downloading','extracting'].includes(install.phase);
  $('installProgress').value=install?.total?Math.min(1,install.received/install.total):0;
  $('cancelInstall').hidden=install?.phase!=='downloading';
  if(install){const engine=install.engine==='ios'?'Mirract':'scrcpy';txt('installStatus',install.phase==='downloading'?engine+' · '+Math.floor(100*install.received/install.total)+'% downloaded':install.phase==='extracting'?engine+' · verified, safely extracting…':install.phase==='complete'?engine+' · installed and ready.':engine+' · installation did not finish. See status below.');}
  const monitor=state.audioMonitorState||'idle',audio=state.audioMeter;
  txt('monitorState',monitor.toUpperCase());$('monitorState').classList.toggle('live',monitor==='running');
  $('startMonitor').disabled=busy||['starting','running','stopping'].includes(monitor);
  $('stopMonitor').disabled=!['starting','running'].includes(monitor);
  txt('meterEndpoint',audio?.available?audio.endpoint||'Default playback':monitor==='running'?'No readable default Windows output. Check Sound settings.':'Start the monitor to identify the active output.');
  for(const [name,key] of [['desktop','desktop'],['engine','engine']]){
    const value=audio?.available&&typeof audio[key]==='number'?audio[key]:null;
    $(name+'Meter').value=value??0;txt(name+'Level',value===null?'—':Math.round(value*100)+'%');
  }
  if(document.activeElement!==$('iosPort'))$('iosPort').value=config.iosPort;
  $('androidAudio').value=config.audio;
  document.querySelectorAll('[data-profile]').forEach(b=>{b.classList.toggle('selected',b.dataset.profile===config.preset);b.disabled=busy;});
  txt('btState',String(state.bluetoothState).toUpperCase());$('btState').classList.toggle('live',state.bluetoothState==='running');
  $('refreshBT').disabled=busy;
  $('connectBT').disabled=busy||!$('btDevices').value||['starting','running','stopping'].includes(state.bluetoothState);
  $('disconnectBT').disabled=busy||!['starting','running'].includes(state.bluetoothState);
  txt('notice',state.notice||'Ready to connect.');
}
function page(name){
  activePage=name;document.querySelectorAll('.page').forEach(s=>s.hidden=s.id!==name);
  document.querySelectorAll('.nav').forEach(b=>b.classList.toggle('active',b.dataset.page===name));
  txt('heading',{studio:'Studio',audio:'Audio lab',setup:'Setup'}[name]);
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
$('chooseIOS').onclick=()=>invoke('chooseIOS');
$('launchIOS').onclick=()=>invoke('launchIOS');
$('installIOS').onclick=()=>invoke('installEngine','ios');
$('installAndroid').onclick=()=>invoke('installEngine','android');
$('cancelInstall').onclick=()=>api?.cancelInstall();
$('autoDetect').onchange=e=>invoke('updateSettings',{autoDetect:e.target.checked});
$('startMonitor').onclick=()=>invoke('startAudioMonitor');
$('stopMonitor').onclick=()=>invoke('stopAudioMonitor');
$('soundSettings').onclick=()=>invoke('openSound');
$('connectIOS').onclick=async()=>{const key=$('iosKey').value;const port=Number($('iosPort').value);const result=await invoke('connectIOS',port,key);if(result)$('iosKey').value='';};
$('refreshIOS').onclick=()=>invoke('listIOS');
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
 if(previewPending||!api)return;
 previewPending=true;stopLive();render();
 try{
  const granted=await api.armPreview($('previewWindows').value);
  if(!granted.ok)throw new Error(granted.error);
  // The user has explicitly chosen and requested a single local window.
  const stream=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:60,max:60}},audio:false});
  if((platform==='ios'?state.iosState:state.androidState)!=='running'){stream.getTracks().forEach(t=>t.stop());throw new Error('Capture stopped before the preview opened.');}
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
  const hints={usb:'Use the phone mic in-game and PC headphones for monitoring. Verify teammate audio after turning the mic on.',hybrid:'Pair the phone, connect Bluetooth audio below, then disable duplicate native sound. A2DP is not a phone-microphone channel; verify game voice chat independently.',wireless:'Connect AirPlay through Mirract. Verify sound and voice chat on your specific iOS version.',android:'Use scrcpy output or playback capture, depending on device support. Keep the phone microphone available for your game.'};
  txt('routeNote',hints[e.target.value]);$('resetReport').click();
};
$('saveReport').onclick=()=>invoke('saveDiagnostic',{...choices},$('routeMode').value);
$('resetReport').onclick=()=>{document.querySelectorAll('[data-check]').forEach(s=>{s.value='unknown';choices[s.dataset.check]='unknown';});verify();};
for(const id of ['iosDevices','androidDevices','btDevices'])$(id).onchange=()=>render();
createChecks();render();
if(api){api.onState(s=>render(s));api.getState().then(r=>{if(r.ok)render(r.value);}).catch(()=>txt('notice','Unable to initialize desktop services.'));}
else txt('notice','UI preview only · Native desktop runtime is not connected.');
})();
