'use strict';
const {contextBridge,ipcRenderer}=require('electron');
const call=(name)=>(...args)=>ipcRenderer.invoke(name,...args);
contextBridge.exposeInMainWorld('screenmir', {
  getState:call('state:get'),listPreviewWindows:call('preview:list'),armPreview:call('preview:arm'),updateSettings:call('settings:update'),chooseScrcpy:call('setup:chooseScrcpy'),chooseIOS:call('setup:chooseIOS'),launchIOS:call('setup:launchIOS'),installEngine:call('setup:install'),cancelInstall:call('setup:cancelInstall'),startAudioMonitor:call('audio:startMonitor'),stopAudioMonitor:call('audio:stopMonitor'),openSound:call('setup:openSound'),openLink:call('setup:openLink'),
  connectIOS:call('ios:connect'),listIOS:call('ios:list'),startIOS:call('ios:start'),snapshotIOS:call('ios:snapshot'),detachIOS:call('ios:detach'),
  listAndroid:call('android:list'),startAndroid:call('android:start'),stopAndroid:call('android:stop'),
  listBluetooth:call('bluetooth:list'),connectBluetooth:call('bluetooth:connect'),disconnectBluetooth:call('bluetooth:disconnect'),saveDiagnostic:call('diagnostic:save'),
  onState:(callback)=>{const handler=(_event,state)=>callback(state);ipcRenderer.on('state',handler);return ()=>ipcRenderer.removeListener('state',handler);}
});
