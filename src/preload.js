'use strict';
const {contextBridge,ipcRenderer}=require('electron');
const call=(name)=>(...args)=>ipcRenderer.invoke(name,...args);
contextBridge.exposeInMainWorld('screenmir', {
  getState:call('state:get'),listPreviewWindows:call('preview:list'),armPreview:call('preview:arm'),updateSettings:call('settings:update'),chooseScrcpy:call('setup:chooseScrcpy'),chooseIOS:call('setup:chooseIOS'),launchIOS:call('setup:launchIOS'),installEngine:call('setup:install'),cancelInstall:call('setup:cancelInstall'),startAudioMonitor:call('audio:startMonitor'),listOutputs:call('audio:listOutputs'),startProbe:call('audio:probeStart'),markProbe:call('audio:probePhase'),stopProbe:call('audio:probeStop'),resetProbe:call('audio:probeReset'),listInterfaces:call('timing:interfaces'),startTiming:call('timing:start'),stopTiming:call('timing:stop'),copyTiming:call('timing:copy'),latencySummary:call('timing:summary'),saveLatency:call('timing:save'),openMixer:call('setup:openMixer'),openBluetooth:call('setup:openBluetooth'),stopAudioMonitor:call('audio:stopMonitor'),openSound:call('setup:openSound'),openLink:call('setup:openLink'),
  autoConnectIOS:call('ios:autoConnect'),iosDrivers:call('ios:drivers'),installIOSDrivers:call('ios:driverInstall'),iosDriverRecovery:call('ios:driverRecovery'),connectIOS:call('ios:connect'),listIOS:call('ios:list'),startIOS:call('ios:start'),snapshotIOS:call('ios:snapshot'),detachIOS:call('ios:detach'),
  listAndroid:call('android:list'),startAndroid:call('android:start'),stopAndroid:call('android:stop'),
  listBluetooth:call('bluetooth:list'),connectBluetooth:call('bluetooth:connect'),disconnectBluetooth:call('bluetooth:disconnect'),saveDiagnostic:call('diagnostic:save'),
  onState:(callback)=>{const handler=(_event,state)=>callback(state);ipcRenderer.on('state',handler);return ()=>ipcRenderer.removeListener('state',handler);}
});
