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
test('all presets validate with allowlisted arguments',()=>{for(const preset of Object.keys(PROFILES))for(const audio of ['output','playback','duplicate','off'])assert(androidArgs({serial:'192.168.1.3:5555',preset,audio}).includes('--serial'));});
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
  if(req.url.endsWith('/status'))return json(res,{capturing:true,online:true,geometry:{width:1920,height:1080}});
  if(req.url.endsWith('/window/open'))return json(res,{opened:true});
  json(res,{},404);
 },async port=>{
  const c=new IOSClient({port,key:'test-key'});const devices=await c.list();assert.equal(devices[0].id,'ios:usb/1');assert.equal((await c.start(devices[0].id)).geometry.width,1920);
 });
 assert.deepEqual(paths,['GET /api/v1/devices','POST /api/v1/devices/ios%3Ausb%2F1/window/open','GET /api/v1/devices/ios%3Ausb%2F1/status']);
});
test('iOS preserves device preparation error codes and useful details without retrying window open',async()=>{
 let requests=0;await fixture((req,res)=>{requests++;json(res,{error:{code:'DEVICE_NOT_READY',message:'USB capture unavailable. Device needs Trust.'}},409);},async port=>assert.rejects(new IOSClient({port,key:'x'}).start('phone'),e=>e.code==='DEVICE_NOT_READY'&&/needs Trust/.test(e.message)));assert.equal(requests,1);
});
test('iOS waits for actual streaming after one direct preview request',async()=>{
 let opens=0,polls=0;await fixture((req,res)=>{if(req.url.endsWith('/window/open')){opens++;return json(res,{opened:true});}assert(req.url.endsWith('/status'));json(res,{capturing:++polls===3,online:true});},async port=>assert.equal((await new IOSClient({port,key:'x',captureAttempts:4,wait:async()=>{}}).start('phone')).capturing,true));assert.equal(opens,1);assert.equal(polls,3);
});
test('iOS stops polling after bounded false capture, never opens again',async()=>{
 let opens=0,polls=0;await fixture((req,res)=>{if(req.url.endsWith('/window/open')){opens++;return json(res,{opened:true});}polls++;json(res,{capturing:false});},async port=>assert.rejects(new IOSClient({port,key:'x',captureAttempts:2,wait:async()=>{}}).start('phone'),/not confirmed/));assert.equal(opens,1);assert.equal(polls,2);
});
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
const {downloadPinned,trustedURL,findExecutable,existingEngine,ENGINES}=require('../src/core/engine-installer');
const {parseMeter}=require('../src/core/audio-monitor');
const fs=require('node:fs/promises');const os=require('node:os');const path=require('node:path');const {createHash}=require('node:crypto');
test('pinned portable downloader verifies SHA-256, rejects bad packages and removes failed output',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'screenmir-'));
 try{
  const data=Buffer.from('valid fixture');const spec={url:'https://github.com/example/engine.zip',size:data.length,sha256:createHash('sha256').update(data).digest('hex')};
  const file=path.join(dir,'engine.zip');const fetcher=async()=>new Response(data);
  assert.equal(await downloadPinned(spec,file,{fetcher}),data.length);assert.deepEqual(await fs.readFile(file),data);await fs.unlink(file);
  await assert.rejects(downloadPinned({...spec,sha256:'0'.repeat(64)},file,{fetcher}),/SHA-256/);await assert.rejects(fs.stat(file));
  await assert.rejects(downloadPinned({...spec,size:data.length-1},file,{fetcher}),/exceeds/);await assert.rejects(fs.stat(file));
  await assert.rejects(downloadPinned(spec,file,{fetcher:async()=>new Response(null,{status:302,headers:{Location:'http://evil.invalid/download'}})}),/approved/);
  assert.throws(()=>trustedURL('https://github.com.evil.invalid/x'));
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
test('engine discovery requires correct executable and pinned install metadata',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'screenmir-'));
 try{
  const root=path.join(dir,'android-'+ENGINES.android.version);await fs.mkdir(root);
  const exe=path.join(root,'scrcpy.exe');await fs.writeFile(exe,'fixture');await fs.writeFile(path.join(root,'adb.exe'),'fixture');
  assert.equal(await findExecutable(root,'scrcpy.exe'),exe);
  await fs.writeFile(path.join(root,'screenmir-install.json'),JSON.stringify({version:ENGINES.android.version,sha256:ENGINES.android.sha256,relativeExe:'scrcpy.exe'}));
  assert.equal(await existingEngine(dir,'android'),exe);assert.equal(await existingEngine(dir,'__proto__'),null);
  await fs.writeFile(path.join(root,'screenmir-install.json'),JSON.stringify({version:ENGINES.android.version,sha256:ENGINES.android.sha256,relativeExe:'../scrcpy.exe'}));
  assert.equal(await existingEngine(dir,'android'),null);
  await fs.mkdir(path.join(root,'duplicate'));await fs.writeFile(path.join(root,'duplicate','scrcpy.exe'),'fixture');await assert.rejects(findExecutable(root,'scrcpy.exe'),/exactly one/);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
test('audio level messages never substitute fake values for unavailable measurements',()=>{
 assert.deepEqual(parseMeter('{"event":"meter","available":true,"endpoint":"Headphones","desktop":0.42,"engine":null}'),{available:true,endpoint:'Headphones',desktop:0.42,engine:null,engineSessions:0,mutedSessions:0});
 assert.equal(parseMeter('invalid'),null);assert.equal(parseMeter('{"event":"open"}'),null);
 assert.equal(parseMeter('{"event":"meter","available":false,"desktop":"invalid"}').desktop,null);
});
test('managed process readiness deadline terminates and preserves error status',async()=>{
 const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.stdin=new PassThrough();child.kill=()=>queueMicrotask(()=>child.emit('close',0));
 const runner=new ManagedProcess(()=>child);const keepAlive=setTimeout(()=>{},1000);
 try{runner.start('/tmp/engine',[],{readyTimeout:30});await once(child,'close');assert.equal(runner.status,'error');}finally{clearTimeout(keepAlive);}
});
const {AudioProbe}=require('../src/core/audio-probe');
const {summarizeLatency,privateIPv4,TimingServer}=require('../src/core/latency');
test('ultra response uses no added video buffer, configurable audio and no microphone source',()=>{
 const args=androidArgs({serial:'device',preset:'ultra',audio:'duplicate',audioCodec:'raw',audioBuffer:30});
 assert(args.includes('--video-buffer=0'));assert(args.includes('--audio-buffer=30'));assert(args.includes('--audio-dup'));assert(args.includes('--audio-source=playback'));assert(args.includes('--audio-codec=raw'));assert(!args.some(x=>x.startsWith('--audio-bit-rate')));
 assert(androidArgs({serial:'device',preset:'stable30'}).includes('--max-fps=30'));
 assert(androidArgs({serial:'device',audioCodec:'aac',audioBitrate:256,audioBuffer:120}).includes('--audio-bit-rate=256K'));
 for(const setting of [{audioCodec:'mic'},{audioBuffer:-1},{audioBitrate:123}])assert.throws(()=>androidArgs({serial:'device',...setting}),/Invalid audio/);
});
test('continuity probe keeps unavailable readings separate, detects sampled silence and resets on mic phase change',()=>{
 let t=0;const p=new AudioProbe(()=>t);p.start('engine','usb');
 for(let i=0;i<18;i++){t+=250;p.sample({available:true,engine:0});}
 assert.match(p.snapshot().warning,/4 seconds/);
 p.mark('mic-on');t+=250;p.sample({available:false,engine:0});t+=250;p.sample({available:true,engine:.2});
 const snap=p.snapshot();assert.equal(snap.phases[0].longestLowMs,4250);assert.equal(snap.phases[1].unavailable,1);assert.equal(snap.phases[1].low,0);assert.equal(snap.warning,null);
 p.stop();assert.equal(p.snapshot().active,false);p.reset();assert.equal(p.snapshot().phases.length,0);
});
test('continuity probe does not count monitor scheduling gaps as continuous silence',()=>{
 let t=0;const p=new AudioProbe(()=>t);p.start('desktop','hybrid');p.sample({available:true,desktop:0});t=5000;p.sample({available:true,desktop:0});
 assert.equal(p.snapshot().phases[0].longestLowMs,0);assert.equal(p.snapshot().warning,null);
});
test('measured latency statistics require real numeric samples and a meaningful p95 sample count',()=>{
 const small=summarizeLatency([20,40,60,80]);assert.equal(small.median,50);assert.equal(small.p95,80);assert.match(small.verdict,/20 samples/);
 const good=summarizeLatency(Array(20).fill(42));assert.equal(good.p95,42);assert.match(good.verdict,/below 50/);
 assert.match(summarizeLatency(Array(20).fill(51)).verdict,/does not meet/);
 for(const value of [[],['20'],[-1],[Infinity],Array(101).fill(20)])assert.throws(()=>summarizeLatency(value));
});
test('timing page only allows private IPv4 network adapters',async()=>{
 for(const ip of ['10.0.0.1','172.16.1.1','172.31.255.255','192.168.1.5'])assert(privateIPv4(ip));
 for(const ip of ['127.0.0.1','8.8.8.8','172.32.0.1','192.168.1.999','::1'])assert(!privateIPv4(ip));
 const server=new TimingServer();await assert.rejects(server.start('8.8.8.8'),/private local/);
});
test('Bluetooth recovery is bounded and explicit disconnect cancels pending retries',()=>{
 const {BluetoothBridge}=require('../src/core/bluetooth');
 const bt=new BluetoothBridge('fixture');let states=[];bt.on('status',s=>states.push(s));
 bt.target='paired-device';bt.auto=true;bt.schedule();
 assert.equal(bt.retries,1);assert.equal(states.at(-1),'retrying');bt.schedule();assert.equal(bt.retries,1);
 bt.disconnect();assert.equal(bt.timer,null);assert.equal(bt.target,null);assert.equal(bt.auto,false);assert.equal(states.at(-1),'idle');
 bt.target='paired-device';bt.auto=true;bt.retries=3;bt.schedule();assert.equal(bt.target,null);assert.equal(states.at(-1),'error');
});
test('local timing target has valid offline JavaScript and no external resources',()=>{
 const {timingPage}=require('../src/core/latency');
 const script=timingPage.match(/<script>([\s\S]+)<\/script>/)[1];
 assert.doesNotThrow(()=>new (require('node:vm').Script)(script));
 assert(!/https?:\/\//.test(timingPage));assert(timingPage.includes('requestAnimationFrame'));
});
