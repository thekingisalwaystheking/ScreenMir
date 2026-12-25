'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {IOSDriverSetup,safeDetail}=require('../src/core/ios-driver');
const serial='00008130-000000000000001C';
const response=(ready=false)=>({Stage:'Result',Success:true,Environment:{AppleReady:ready,UsbInstalled:true,UsbFilesMatch:true,UsbRunning:ready,AppleDetail:ready?'Ready':'Mobile Device Service missing',UsbDetail:'Installed'},Devices:[{Serial:serial,Name:'iPhone 15 Pro Max',Healthy:true,FilterInstalled:ready}]});
test('driver readiness separates physical detection from successful preparation and hides serial',async()=>{
 let calls=0;const driver=new IOSDriverSetup({verified:async()=>true,protocol:async()=>{calls++;return response();}});
 const result=await driver.diagnose('fixture');assert.equal(result.phase,'needs-install');assert.equal(result.appleReady,false);assert.equal(result.filterReady,false);assert.equal(result.devices[0].name,'iPhone 15 Pro Max');assert(!JSON.stringify(result).includes(serial));
 await driver.diagnose('fixture');assert.equal(calls,1);
});
test('install revalidates selected phone and returns ready only after fresh driver check',async()=>{
 let ready=false,prepares=0;const driver=new IOSDriverSetup({verified:async()=>true,protocol:async(_,op,id,progress)=>{if(op==='diagnose')return response(ready);assert.equal(id,serial);prepares++;progress({Stage:'Apple',Detail:'Installing'});ready=true;return {Stage:'Result',Success:true};}});
 const initial=await driver.diagnose('fixture');const id=initial.devices[0].id;await assert.rejects(driver.install('fixture','not-selected'),/Refresh/);const result=await driver.install('fixture',id);assert.equal(result.phase,'ready');assert.equal(prepares,1);await driver.install('fixture',id);assert.equal(prepares,1);
});
test('driver setup preserves explicit replug request and rejects unverified component',async()=>{
 const driver=new IOSDriverSetup({verified:async()=>true,protocol:async(_,op)=>op==='diagnose'?response():{Stage:'Replug',Success:false}});
 const initial=await driver.diagnose('fixture');assert.equal((await driver.install('fixture',initial.devices[0].id)).phase,'replug');
 const unsafe=new IOSDriverSetup({verified:async()=>false,protocol:async()=>assert.fail('must not execute')});assert.equal((await unsafe.diagnose('fixture')).phase,'error');
 assert(!safeDetail('USB '+serial,[serial]).includes(serial));
});
