const { chromium }=require('playwright');const assert=require('node:assert/strict');const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({...(process.env.SCREENMIR_CHROMIUM ? {executablePath:process.env.SCREENMIR_CHROMIUM}:{}),headless:true,args:process.platform==='linux'?['--no-sandbox']:[]});
 const p=await browser.newPage({viewport:{width:1390,height:910}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
 // An explicit test double exercises the renderer independently from Windows IPC.
 await p.addInitScript(()=>{
   let s={settings:{preset:'latency',audio:'output',iosPort:17890,theme:'dark',scrcpyPath:''},iosConnected:false,iosDevices:[],iosState:'idle',geometry:null,androidDevices:[],androidState:'idle',metrics:{},bluetoothDevices:[],bluetoothState:'idle',notice:'Ready to connect.'};let listener=()=>{};
   const set=updates=>{s={...s,...updates};listener(s);return {ok:true,value:true};};
   window.screenmir={getState:async()=>({ok:true,value:s}),onState:cb=>listener=cb,updateSettings:async v=>set({settings:{...s.settings,...v}}),connectIOS:async(port,key)=>{if(!key)return {ok:false,error:'Missing key'};return set({iosConnected:true,iosDevices:[{id:'one',name:'Test iPhone',transport:'usb'}]});},startIOS:async()=>set({iosState:'running',geometry:{width:1920,height:1080}}),detachIOS:async()=>set({iosState:'idle',geometry:null}),listIOS:async()=>({ok:true,value:s.iosDevices}),saveDiagnostic:async()=>({ok:true,value:true}),listBluetooth:async()=>set({bluetoothDevices:[{id:'bt',name:'Test phone'}]}),connectBluetooth:async()=>set({bluetoothState:'running'}),disconnectBluetooth:async()=>set({bluetoothState:'idle'})};
 });
 await p.goto('file://'+path.resolve('src/ui/index.html'));await p.getByRole('heading',{name:'Studio',exact:true}).waitFor();
 if(process.env.SCREENMIR_SCREENSHOTS) await p.screenshot({path:process.env.SCREENMIR_SCREENSHOTS+'/studio.png'});
 await p.getByRole('button',{name:'Setup',exact:false}).first().click();
 await p.locator('#iosKey').fill('test-only');await p.locator('#connectIOS').click();await p.getByText('CONNECTED',{exact:true}).waitFor();
 await p.getByRole('button',{name:'Studio',exact:false}).first().click();await p.locator('#startIOS').click();await p.getByText('Capture active',{exact:true}).waitFor();assert.equal(await p.locator('#resMetric').textContent(),'1920 × 1080');
 await p.locator('#stopBtn').click();await p.getByText('Engine connected',{exact:true}).waitFor();
 await p.getByRole('button',{name:'Audio lab',exact:false}).click();await p.locator('#refreshBT').click();await p.locator('#connectBT').click();assert.equal(await p.locator('#btState').textContent(),'RUNNING');await p.locator('#disconnectBT').click();
 for(const sel of await p.locator('[data-check]').all())await sel.selectOption('pass');assert.equal(await p.locator('#checkCount').textContent(),'7 / 7');assert.match(await p.locator('#verdict').textContent(),/User-confirmed/);
 await p.locator('#resetReport').click();assert.equal(await p.locator('#checkCount').textContent(),'0 / 7');if(process.env.SCREENMIR_SCREENSHOTS) await p.screenshot({path:process.env.SCREENMIR_SCREENSHOTS+'/audio.png'});
 await p.locator('#theme').click();assert.equal(await p.locator('html').getAttribute('data-theme'),'light');
 await p.setViewportSize({width:940,height:720});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 await p.getByRole('button',{name:'Studio',exact:false}).first().click();assert(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));assert.equal(errs.length,0,errs.join('\n'));
 console.log('Renderer test passed: setup, iOS lifecycle, Bluetooth controls, audio check export state, theme, responsive width. No page errors.');await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
