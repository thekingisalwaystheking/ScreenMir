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
