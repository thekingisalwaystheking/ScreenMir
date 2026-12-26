'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EmbeddedIOS}=require('../src/core/embedded-ios');
const phone={id:'phone',name:'iPhone',transport:'usb',online:true,paired:true,lockdown:true};
const live={state:'streaming',capturing:true,frames:12,geometry:{width:1920,height:1080},fps:60};
const handshake={state:'error',errorCode:-2104,stage:5,frames:0};
function fixture(statuses,{fresh=[phone],safe=true}={}){
  const calls=[];let lists=0;
  const pipe={request:async(op,args)=>{calls.push({op,args});switch(op){case 'list':return ++lists===1?[phone]:fresh;case 'begin':return {opened:true};case 'status':return statuses.shift()||{state:'handshaking',frames:0};case 'stop':return {safeToRetry:safe};default:throw Error(op);}}};
  return {ios:new EmbeddedIOS(pipe,{attempts:3,wait:async()=>{}}),calls};
}
test('embedded iOS requires decoded frames before marking the capture live',async()=>{const {ios,calls}=fixture([{state:'streaming',capturing:true,frames:0},live]);await ios.list();const r=await ios.start('phone');assert.equal(r.frames,12);assert.equal(calls.filter(c=>c.op==='begin').length,1);});
test('handshake -2104 releases USB, verifies the same trusted phone, then retries alternate exactly once',async()=>{const {ios,calls}=fixture([handshake,live]);await ios.list();const r=await ios.start('phone');assert.equal(r.recovered,true);assert.deepEqual(calls.map(c=>c.op),['list','begin','status','stop','list','begin','status']);assert.deepEqual(calls.filter(c=>c.op==='begin').map(c=>c.args.protocol),[1,0]);});
test('never retry handshake without successful USB restore',async()=>{const {ios,calls}=fixture([handshake],{safe:false});await ios.list();await assert.rejects(ios.start('phone'),/USB restoration/);assert.equal(calls.filter(c=>c.op==='begin').length,1);});
test('never retry if the phone has changed, lacks pairing, or lacks lockdown',async()=>{for(const fresh of [[{...phone,id:'other'}],[{...phone,paired:false}],[{...phone,lockdown:false}],[]]){const {ios,calls}=fixture([handshake],{fresh});await ios.list();await assert.rejects(ios.start('phone'),/not confirmed trusted/);assert.equal(calls.filter(c=>c.op==='begin').length,1);}});
test('two failed handshakes stop; no endless USB reconnect loop',async()=>{const {ios,calls}=fixture([handshake,handshake]);await ios.list();await assert.rejects(ios.start('phone'),e=>e.code==='-2104'&&e.diagnostics.length===2);assert.equal(calls.filter(c=>c.op==='begin').length,2);assert.equal(calls.filter(c=>c.op==='stop').length,2);});
test('other native errors and no-video timeouts do not retry',async()=>{for(const s of [[{state:'error',stage:4,errorCode:-2102}],[]]){const {ios,calls}=fixture(s);await ios.list();await assert.rejects(ios.start('phone'));assert.equal(calls.filter(c=>c.op==='begin').length,1);}});
test('untrusted USB devices cannot start capture',async()=>{const {ios,calls}=fixture([]);await ios.list();ios.deviceList=[{...phone,paired:false}];await assert.rejects(ios.start('phone'),e=>e.code==='TRUST_REQUIRED');assert.equal(calls.filter(c=>c.op==='begin').length,0);});

const noVideo={state:'error',errorCode:-2105,stage:6,kind:6,frames:0,audioPackets:17,detail:'QuickTime session established but no video frame arrived within 12 seconds'};
test('no-video -2105 retries the alternate USB mode after confirmed restore; report preserves frame/audio counts',async()=>{
  const {ios,calls}=fixture([noVideo,live]);await ios.list();const r=await ios.start('phone');
  assert.equal(r.recovered,true);assert.equal(r.protocol,0);assert.deepEqual(calls.filter(c=>c.op==='begin').map(c=>c.args.protocol),[1,0]);
  assert.deepEqual(r.attempts[0],{protocol:1,result:'-2105',stage:6,kind:6,frames:0,audioPackets:17,safeUSBRestore:true,sameDeviceTrusted:true});
});
test('decoder -2105 uses clear English and may try native after compatibility',async()=>{
  const {ios,calls}=fixture([{...noVideo,stage:7},live]);await ios.list();const r=await ios.start('phone',{protocol:0});
  assert.equal(r.protocol,1);assert.deepEqual(calls.filter(c=>c.op==='begin').map(c=>c.args.protocol),[0,1]);
  assert.match(ios.failure({...noVideo,stage:7}).message,/decoder did not produce a frame/);
  assert.match(ios.failure(noVideo).message,/no video frame arrived/);
});
test('no-video recovery does not retry if the trusted phone disappeared or restore failed',async()=>{
  for(const opts of [{fresh:[]},{fresh:[{...phone,lockdown:false}]},{safe:false}]){
    const {ios,calls}=fixture([noVideo],opts);await ios.list();await assert.rejects(ios.start('phone'));assert.equal(calls.filter(c=>c.op==='begin').length,1);
  }
});
test('mixed handshake and no-frame failures are bounded to two tries',async()=>{
  const {ios,calls}=fixture([handshake,noVideo]);await ios.list();await assert.rejects(ios.start('phone'),e=>e.code==='-2105'&&e.diagnostics.length===2&&/Both USB modes/.test(e.message));
  assert.equal(calls.filter(c=>c.op==='begin').length,2);assert.equal(calls.filter(c=>c.op==='stop').length,2);
});
test('no-video error does not switch USB modes for wireless capture or disabled recovery',async()=>{
  for(const wireless of [false,true]){
    const {ios,calls}=fixture([noVideo]);await ios.list();if(wireless)ios.deviceList=[{...phone,transport:'airplay'}];
    await assert.rejects(ios.start('phone',{recover:wireless}));assert.equal(calls.filter(c=>c.op==='begin').length,1);
  }
});
test('Wi-Fi source quality is passed to native receiver, defaults to smooth, invalid profiles never reach native code',async()=>{
  const calls=[];const ios=new EmbeddedIOS({request:async(op,args)=>{calls.push({op,args});return {enabled:args.enabled};}});
  await ios.receiver(true);await ios.receiver(false,'smooth');await ios.receiver(true,'stable');await ios.receiver(false,'stable');await ios.receiver(true,'original');
  await assert.rejects(ios.receiver(true,'invalid'),/Unknown Wi-Fi quality/);
  assert.deepEqual(calls.map(c=>c.args.profile),['smooth','smooth','stable','stable','original']);
  assert(calls.every(c=>c.op==='receiver'));
});
test('newest-video preference reaches capture host and show window uses active device token',async()=>{
  const {ios,calls}=fixture([live]);await ios.list();ios.deviceList=[{...phone,transport:'airplay'}];
  await ios.start('phone',{wirelessFreshVideo:true});
  assert.equal(calls.find(c=>c.op==='begin').args.wirelessFreshVideo,true);
  const showCalls=[];const preview=new EmbeddedIOS({request:async(op,args)=>{showCalls.push({op,args});return {visible:true};}});
  assert.deepEqual(await preview.showPreview('phone'),{visible:true});
  assert.deepEqual(showCalls,[{op:'showPreview',args:{device:'phone'}}]);
});

test('native capture errors are displayed in English without losing error codes or technical details',()=>{
  const {ios}=fixture([]);
  const error=ios.failure({stage:6,errorCode:-2107,detail:'采集失败：QuickTime bulk read: libusb0 error -116'});
  assert.equal(error.code,'-2107');assert.match(error.message,/Video stream: Capture failed: QuickTime bulk read: libusb0 error -116/);
  assert.doesNotMatch(error.message,/\p{Script=Han}/u);
  assert.equal(require('../src/core/embedded-ios').nativeDetail('未知错误'),'Native capture failed. Refer to the error code.');
});
test('live viewport transforms have strict boundaries and only send a preview command',async()=>{
  const {viewTransform,EmbeddedIOS}=require('../src/core/embedded-ios');
  for(const args of [[-1,0],[4,0],[1,9],[1,-1],[0,1.5],['1',0]])assert.throws(()=>viewTransform(...args),/Invalid capture rotation/);
  const calls=[];const ios=new EmbeddedIOS({request:(op,args)=>{calls.push({op,args});return {turns:args.turns,crop:args.crop};}});
  assert.deepEqual(await ios.transform('phone',1,4),{turns:1,crop:4});assert.deepEqual(calls,[{op:'viewTransform',args:{device:'phone',turns:1,crop:4}}]);
});
