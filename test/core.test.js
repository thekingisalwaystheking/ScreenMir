'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {androidArgs,PROFILES}=require('../src/core/profiles');
const {parseDevices}=require('../src/core/android');
const {IOSClient}=require('../src/core/ios');
const {report,CHECKS}=require('../src/core/diagnostic');
const {ManagedProcess,run}=require('../src/core/process');
const {EventEmitter,once}=require('node:events');
const {PassThrough}=require('node:stream');
test('Android competitive profile bounds video and audio',()=>{
 const a=androidArgs({serial:'ABC123',preset:'latency'});assert(a.includes('--max-fps=60'));assert(a.includes('--max-size=1920'));assert(a.includes('--no-control'));assert(a.includes('--audio-source=output'));
});
test('all presets validate with allowlisted arguments',()=>{for(const preset of Object.keys(PROFILES))for(const audio of ['output','playback','off'])assert(androidArgs({serial:'192.168.1.3:5555',preset,audio}).includes('--serial'));});
test('rejects injected serials, unknown profiles and invalid audio',()=>{for(const options of [{serial:'x & calc'},{serial:'x',preset:'__proto__'},{serial:'x',audio:'mic;foo'}])assert.throws(()=>androidArgs(options));});
test('ADB parser distinguishes transport and unauthorized devices',()=>{
 const list=parseDevices('List of devices attached\nXYZ device product:foo model:Pixel_8 transport_id:1\n192.168.1.1:5555 unauthorized\nAB offline\n* daemon started successfully\n');
 assert.equal(list.length,3);assert.equal(list[0].name,'Pixel 8');assert.equal(list[1].online,false);assert.equal(list[1].transport,'Wi-Fi / TCP');assert.equal(list[2].state,'offline');
});
test('diagnostics require every independent check',()=>{assert.equal(report().verdict,'not yet verified');assert.equal(report({game:'pass',team:'fail'}).fail,1);assert.equal(report(Object.fromEntries(CHECKS.map(([id])=>[id,'pass']))).verdict,'user-confirmed working');});
async function fixture(handler,fn){
 const server=http.createServer(handler);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));try{await fn(server.address().port);}finally{await new Promise(resolve=>server.close(resolve));}
}
const json=(res,obj,status=200)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(obj));};
test('iOS API uses authenticated loopback and documented capture sequence',async()=>{
 const paths=[];
 await fixture((req,res)=>{
  assert.equal(req.headers['x-api-key'],'test-key');paths.push(req.method+' '+req.url);
  if(req.url.endsWith('/devices'))return json(res,{devices:[{id:'ios:usb/1',name:'Test iPhone',connection:'usb'}]});
  if(req.url.endsWith('/prepare')){let data='';req.on('data',b=>data+=b);req.on('end',()=>{assert.deepEqual(JSON.parse(data),{enableControl:false});json(res,{capturing:true});});return;}
  if(req.url.endsWith('/status'))return json(res,{capturing:true,online:true,geometry:{width:1920,height:1080}});
  if(req.url.endsWith('/window/open'))return json(res,{opened:true});
  json(res,{},404);
 },async port=>{
  const c=new IOSClient({port,key:'test-key'});const devices=await c.list();assert.equal(devices[0].id,'ios:usb/1');assert.equal((await c.start(devices[0].id)).geometry.width,1920);
 });
 assert.deepEqual(paths,['GET /api/v1/devices','POST /api/v1/devices/ios%3Ausb%2F1/prepare','GET /api/v1/devices/ios%3Ausb%2F1/status','POST /api/v1/devices/ios%3Ausb%2F1/window/open']);
});
test('iOS refuses to claim success when prepare needs device action',async()=>fixture((req,res)=>json(res,{actionRequired:'trust-device'}),async port=>assert.rejects(new IOSClient({port,key:'x'}).start('phone'),/Complete/)));
test('iOS rejects false capture and refuses to open window',async()=>fixture((req,res)=>{assert(!req.url.endsWith('window/open'));json(res,{capturing:false});},async port=>assert.rejects(new IOSClient({port,key:'x'}).start('phone'),/not confirmed/)));
test('iOS authentication, bad JSON, redirect and PNG validation',async()=>{
 await fixture((req,res)=>json(res,{},401),async port=>assert.rejects(new IOSClient({port,key:'x'}).list(),/key rejected/));
 await fixture((req,res)=>{res.statusCode=302;res.setHeader('Location','http://example.invalid');res.end();},async port=>assert.rejects(new IOSClient({port,key:'x'}).list(),/302/));
 await fixture((req,res)=>{res.end('invalid');},async port=>assert.rejects(new IOSClient({port,key:'x'}).list(),/Invalid engine JSON/));
 await fixture((req,res)=>{res.writeHead(200,{'content-type':'image/png'});res.end('bad png');},async port=>assert.rejects(new IOSClient({port,key:'x'}).screenshot('phone'),/Invalid screenshot/));
});
test('iOS refuses invalid port, newline credential, blank ID',()=>{assert.throws(()=>new IOSClient({port:80,key:'abc'}));assert.throws(()=>new IOSClient({key:'a\nb'}));assert.throws(()=>new IOSClient({key:'abc'}).device(''));});
test('iOS request timeout is bounded',async()=>fixture((_req,res)=>{setTimeout(()=>res.end(),80);},async port=>assert.rejects(new IOSClient({port,key:'x'}).call('GET','/devices',{timeout:15}),/timed out/)));
test('Managed process lifecycle: start, readiness, duplicate guard, stop',async()=>{
 const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.stdin=new PassThrough();child.kill=()=>{queueMicrotask(()=>child.emit('close',0));};
 const runner=new ManagedProcess(()=>child);runner.start('/tmp/engine',['--safe']);assert.equal(runner.status,'starting');assert.throws(()=>runner.start('/tmp/engine',[]));runner.ready();assert.equal(runner.status,'running');runner.stop();assert.equal(runner.status,'stopping');await once(child,'close');assert.equal(runner.status,'idle');
});
test('run uses no shell and returns bounded stdout',async()=>{
 const result=await run(process.execPath,['-e','console.log("test")']);assert.equal(result.trim(),'test');
 await assert.rejects(run(process.execPath,['-e','setTimeout(()=>{},5000)'],{timeout:100}),/timed out/);
 await assert.rejects(run(process.execPath,['-e','console.log("x".repeat(10000))'],{limit:100}),/exceeded/);
});
