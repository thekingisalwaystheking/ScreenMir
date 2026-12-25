'use strict';
const http=require('node:http');
const os=require('node:os');
const {randomBytes}=require('node:crypto');
const TEST_DURATION=15*60*1000;
function privateIPv4(address){
  const m=/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(address);
  if(!m)return false;const [a,b,c,d]=m.slice(1).map(Number);
  if([a,b,c,d].some(n=>n>255))return false;
  return a===10||a===192&&b===168||a===172&&b>=16&&b<=31;
}
function interfaces(){
  let network;try{network=os.networkInterfaces();}catch{return [];}
  return Object.entries(network).flatMap(([name,rows])=>(rows||[]).filter(r=>r.family==='IPv4'&&!r.internal&&privateIPv4(r.address)).map(r=>({id:r.address,name:name+' · '+r.address})));
}
const html=`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ScreenMir timing target</title><style>
body{margin:0;background:#0a1019;color:white;font:600 18px system-ui;display:grid;min-height:100svh;place-items:center;text-align:center}main{width:95%}h1{font-size:clamp(44px,15vw,150px);font-variant-numeric:tabular-nums;letter-spacing:-.07em;margin:0;color:#57dac3}#bar{height:22vh;display:grid;grid-template-columns:repeat(10,1fr);gap:4px;margin:20px 0}.cell{background:#203044;border-radius:4px}.on{background:#fff}p{color:#b2c2d2;font-size:14px}button{padding:12px 20px;border:0;border-radius:8px;background:#57dac3;color:#0a1019;font-weight:700}</style><main><p>SCREENMIR • LOCAL VIDEO TIMING TARGET</p><h1 id="clock">0.000</h1><div id="bar"></div><p>Elapsed seconds. Photograph both the physical phone and the mirrored native window in the same frame. Subtract the smaller reading from the larger reading and multiply by 1000.</p><button id="restart">Restart clock</button> <button id="pulse">Start A/V pulse</button><p>Optional short tone + visual flash for checking approximate A/V alignment in an OBS recording; browser audio timing is not calibrated.</p><p>This page stays on your local network and sends no data. Keep the phone awake while testing.</p></main><script>
const clock=document.getElementById('clock'),bar=document.getElementById('bar');for(let i=0;i<10;i++){let c=document.createElement('div');c.className='cell';bar.append(c)}let start=performance.now(),last=-1;document.getElementById('restart').onclick=()=>{start=performance.now();last=-1};let ctx=null,pulseTimer=null,pulseAt=0,pulseUntil=0;document.getElementById('pulse').onclick=async()=>{const button=document.getElementById('pulse');if(pulseTimer){clearInterval(pulseTimer);pulseTimer=null;button.textContent='Start A/V pulse';return;}try{ctx=ctx||new (window.AudioContext||window.webkitAudioContext)();await ctx.resume();const tick=()=>{const osc=ctx.createOscillator(),gain=ctx.createGain();osc.frequency.value=880;gain.gain.setValueAtTime(.14,ctx.currentTime);gain.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.075);osc.connect(gain);gain.connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+.08);pulseAt=performance.now();pulseUntil=pulseAt+110;};tick();pulseTimer=setInterval(tick,1000);button.textContent='Stop A/V pulse';}catch{button.textContent='Audio unavailable';}};function frame(t){document.body.style.background=t>=pulseAt&&t<pulseUntil?'#456656':'#0a1019';const elapsed=Math.max(0,t-start);clock.textContent=(elapsed/1000).toFixed(3);const cell=Math.floor(elapsed/100)%10;if(last!==cell){if(last>=0)bar.children[last].className='cell';bar.children[cell].className='cell on';last=cell}requestAnimationFrame(frame)}requestAnimationFrame(frame);</script></html>`;
class TimingServer{
  constructor(onChange=()=>{}){this.onChange=onChange;this.server=null;this.timer=null;this.info=null;}
  async start(address){
    if(this.server)throw new Error('Stop the existing timing page first.');
    if(!privateIPv4(address)||!interfaces().some(i=>i.id===address))throw new Error('Choose a valid private local network adapter.');
    const token=randomBytes(16).toString('hex'),path='/timing/'+token;
    const server=http.createServer({requestTimeout:3000,headersTimeout:3000,maxHeaderSize:4096},(req,res)=>{
      const remote=(req.socket.remoteAddress||'').replace(/^::ffff:/,'');
      if(req.method!=='GET'||req.url!==path||!privateIPv4(remote)){res.writeHead(404,{'Connection':'close'});res.end();return;}
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Connection':'close'});
      res.end(html);
    });
    server.maxConnections=8;server.keepAliveTimeout=1000;
    this.server=server;
    try{await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,address,resolve);});}
    catch(e){this.server=null;throw new Error('Unable to open the local timing page. Choose another network adapter.');}
    this.info={url:'http://'+address+':'+server.address().port+path,expiresAt:Date.now()+TEST_DURATION};
    this.timer=setTimeout(()=>this.stop(),TEST_DURATION);this.timer.unref();this.onChange(this.info);return this.info;
  }
  stop(){clearTimeout(this.timer);if(this.server){this.server.closeAllConnections();this.server.close();}this.server=null;this.info=null;this.onChange(null);}
}
const percentile=(series,p)=>series[Math.max(0,Math.ceil(series.length*p)-1)];
function summarizeLatency(values){
  if(!Array.isArray(values)||values.length<1||values.length>100||values.some(v=>typeof v!=='number'||!Number.isFinite(v)||v<0||v>10000))throw new Error('Enter 1–100 measured latency samples (0–10,000 ms).');
  const sorted=values.slice().sort((a,b)=>a-b);
  const mid=Math.floor(sorted.length/2),median=sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
  return {count:sorted.length,min:sorted[0],median,p95:percentile(sorted,0.95),max:sorted.at(-1),targetMs:50,verdict:sorted.length<20?'Collect at least 20 samples':percentile(sorted,.95)<50?'p95 below 50 ms in this sample set':'p95 does not meet the 50 ms target'};
}
module.exports={privateIPv4,interfaces,TimingServer,summarizeLatency,timingPage:html};
