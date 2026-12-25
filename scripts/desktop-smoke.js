'use strict';
const { _electron: electron } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
  const instance = await electron.launch({args:['.'],timeout:60000});
  try {
    const page = await instance.firstWindow({timeout:30000});
    await page.getByRole('heading',{name:'Studio',exact:true}).waitFor({timeout:30000});
    const status=await page.evaluate(()=>window.screenmir.getState());
    assert(status.ok);assert.equal(status.value.iosState,'idle');
    const denied=await page.evaluate(()=>window.screenmir.listPreviewWindows());assert(!denied.ok);assert.match(denied.error,/Start native/);
    const badGrant=await page.evaluate(()=>window.screenmir.armPreview('window:1:0'));assert(!badGrant.ok);
    await page.getByRole('button',{name:'Setup',exact:false}).first().click();
    await page.getByRole('heading',{name:'iPhone / iPad connection',exact:true}).waitFor();
    const badTiming=await page.evaluate(()=>window.screenmir.startTiming('8.8.8.8'));assert(!badTiming.ok);
    const stats=await page.evaluate(()=>window.screenmir.latencySummary([35,45,55]));assert(stats.ok);assert.equal(stats.value.median,45);
    const badProbe=await page.evaluate(()=>window.screenmir.startProbe('engine','usb'));assert(!badProbe.ok);
    const unknown=await page.evaluate(()=>window.screenmir.installEngine('unsupported'));assert(!unknown.ok);assert.match(unknown.error,/Unknown engine/);
    const invalid=await page.evaluate(()=>window.screenmir.iosReceiver('invalid'));
    assert(!invalid.ok);assert.match(invalid.error,/built-in component/i);
    const theme = await page.evaluate(()=>window.screenmir.updateSettings({theme:'light'}));
    assert(theme.ok);await page.locator('html[data-theme=light]').waitFor({state:'attached'});
    await page.evaluate(()=>window.screenmir.updateSettings({theme:'dark'}));
    console.log('Real Electron startup, isolated renderer IPC, validation, and settings passed.');
  } finally { await instance.close(); }
})().catch(error=>{console.error(error);process.exit(1);});
