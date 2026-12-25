'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {IOSBootstrap,readPort}=require('../src/core/ios-bootstrap');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
function fixture(){
 let count=0,now=0,ready=false,other=false,bad=false;const calls=[],states=[];
 const b=new IOSBootstrap({probe:async()=>({count}),install:async()=>{calls.push('install');if(bad)throw Error('bad');return '/engine/iPhoneMirror.exe';},inspect:async()=>({ready,other,running:false,port:17890,key:'test-secret'}),launchEngine:async()=>calls.push('launch'),connect:async(port,key)=>{assert.equal(port,17890);assert.equal(key,'test-secret');calls.push('connect');},driver:async()=>calls.push('drivers'),clock:()=>now,update:s=>states.push(s)});
 return {b,calls,states,plug:n=>count=n,time:n=>now=n,ready:()=>ready=true,other:()=>other=true,fail:()=>bad=true};
}
test('no USB device does not download or launch capture',async()=>{const f=fixture();await f.b.tick();assert.equal(f.b.state.phase,'unplugged');assert.deepEqual(f.calls,[]);});
test('already connected iPhone automatically provisions, starts service, then authenticates without renderer secrets',async()=>{
 const f=fixture();f.plug(1);await f.b.tick();assert.deepEqual(f.calls,['install','launch']);assert.equal(f.b.state.count,1);
 f.ready();await f.b.tick({path:'/engine/iPhoneMirror.exe'});assert.deepEqual(f.calls,['install','launch','connect']);
 await f.b.tick({connected:true,path:'/engine/iPhoneMirror.exe',devices:[{id:'i',transport:'usb',online:true}]});assert.equal(f.b.state.phase,'ready');assert(!JSON.stringify(f.states).includes('test-secret'));
});
test('USB detected without ready mirroring asks for trust and opens driver manager once',async()=>{
 const f=fixture(),opts={connected:true,path:'/engine/iPhoneMirror.exe',devices:[]};f.plug(1);await f.b.tick(opts);assert.equal(f.b.state.phase,'waiting');
 f.time(16000);await f.b.tick(opts);await f.b.tick(opts);assert.equal(f.b.state.phase,'needs-action');assert.deepEqual(f.calls,['drivers']);
 f.plug(0);await f.b.tick(opts);assert.equal(f.b.state.phase,'unplugged');
});
test('failed download does not repeatedly download; explicit retry or unplug rearms',async()=>{
 const f=fixture();f.plug(1);f.fail();await f.b.tick();await f.b.tick();assert.deepEqual(f.calls,['install']);await f.b.tick({force:true});assert.deepEqual(f.calls,['install','install']);
});
test('does not interfere with another installed native engine',async()=>{
 const f=fixture();f.plug(1);f.other();await f.b.tick({path:'/engine/iPhoneMirror.exe'});assert.equal(f.b.state.phase,'error');assert.deepEqual(f.calls,[]);
});
test('local configured port handling is bounded and case insensitive',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'screenmir-port-'));try{const dir=path.join(root,'iPhoneMirror');await fs.mkdir(dir);await fs.writeFile(path.join(dir,'settings.json'),'{"automationapi":{"port":19432}}');assert.equal(await readPort(root),19432);await fs.writeFile(path.join(dir,'settings.json'),'{"AutomationApi":{"Port":22}}');assert.equal(await readPort(root),17890);}finally{await fs.rm(root,{recursive:true,force:true});}
});
