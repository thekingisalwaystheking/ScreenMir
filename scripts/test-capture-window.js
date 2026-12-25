'use strict';
// Launch the native UI with the same hidden startup flags used by production.
// No phone or capture session required: this verifies the actual HWND visibility.
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const assert=require('node:assert/strict');
const file=path.resolve('native/CaptureHost/publish/ScreenMir.Capture.exe');
const result=spawnSync(file,['--preview-test'],{windowsHide:true,encoding:'utf8',timeout:15000,stdio:['pipe','pipe','pipe']});
assert.equal(result.status,0,result.stderr||result.stdout||String(result.error));
assert.equal(JSON.parse(result.stdout).visible,true);
console.log('Native capture HWND is visible and can be restored after minimizing.');
