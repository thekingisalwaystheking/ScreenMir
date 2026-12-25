'use strict';
const {spawn}=require('node:child_process');
const path=require('node:path');
const {executable}=require('./process');
const {safeDetail}=require('./ios-driver');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
class CaptureError extends Error{constructor(code,message,diagnostics){super(message);this.code=code;this.diagnostics=diagnostics;}}
class CapturePipe{
  constructor(file,{spawnFn=spawn,timeout=90000}={}){Object.assign(this,{file,spawnFn,timeout});this.sequence=0;this.pending=new Map();this.child=null;this.buffer='';this.closing=false;}
  launch(){
    if(this.child)return;
    if(this.closing)throw new CaptureError('HOST_CLOSING','Capture is shutting down. Wait before retrying.');
    const child=this.spawnFn(executable(this.file,'ScreenMir.Capture.exe'),[],{cwd:path.dirname(this.file),shell:false,windowsHide:true,stdio:['pipe','pipe','pipe']});
    this.child=child;this.buffer='';child.stdout.setEncoding('utf8');child.stderr.resume();
    child.stdin.on('error',()=>{});child.stdout.on('data',chunk=>{
      if(this.child!==child)return;
      this.buffer+=chunk;if(this.buffer.length>26*1024*1024){this.fail(new CaptureError('HOST_LIMIT','Capture response exceeded the limit'));this.close();return;}
      const lines=this.buffer.split(/\r?\n/);this.buffer=lines.pop();
      for(const line of lines){
        let msg;try{msg=JSON.parse(line);}catch{continue;}
        if(msg.eventType==='fatal'){this.fail(new CaptureError('HOST_INIT',safeDetail(msg.detail||'Capture component could not initialize.')));this.close();continue;}
        const entry=this.pending.get(msg.seq);if(!entry)continue;
        this.pending.delete(msg.seq);clearTimeout(entry.timer);
        if(msg.ok===true)entry.resolve(msg.value);
        else entry.reject(new CaptureError(String(msg.code||'HOST_ERROR'),safeDetail(msg.error||'Capture component failed.')));
      }
    });
    child.once('error',()=>this.fail(new CaptureError('HOST_START','ScreenMir capture component could not start. Reinstall ScreenMir if its files are missing.')));
    child.once('close',()=>{if(this.child===child){this.child=null;this.closing=false;this.fail(new CaptureError('HOST_EXIT','ScreenMir capture component exited.'));}});
  }
  fail(error){for(const entry of this.pending.values()){clearTimeout(entry.timer);entry.reject(error);}this.pending.clear();}
  request(op,fields={}){
    if(this.closing)return Promise.reject(new CaptureError('HOST_CLOSING','Wait for the capture component to finish releasing USB.'));
    try{this.launch();}catch(e){return Promise.reject(e);}
    const seq=++this.sequence;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.fail(new CaptureError('HOST_TIMEOUT','Capture response timed out. ScreenMir is releasing the connection; unplug or restart if needed.'));this.close();},this.timeout);
      this.pending.set(seq,{resolve,reject,timer});
      this.child.stdin.write(JSON.stringify({...fields,seq,op})+'\n',e=>{if(e){const entry=this.pending.get(seq);if(entry){clearTimeout(entry.timer);this.pending.delete(seq);reject(new CaptureError('HOST_WRITE','Capture connection closed.'));}}});
    });
  }
  close(){if(!this.child||this.closing)return;this.closing=true;this.child.stdin.end();/* EOF requests orderly core teardown; never kill during USB restore. */}
}
const statusLabel={1:'USB preflight',2:'USB activation',3:'Device re-enumeration',4:'USB interface open',5:'QuickTime handshake',6:'Video stream',7:'Decoder',8:'Session teardown',9:'Device discovery'};
class EmbeddedIOS{
  constructor(pipe,{wait=delay,attempts=60,progress=()=>{}}={}){Object.assign(this,{pipe,wait,attempts,progress});this.deviceList=[];this.diagnostics=[];this.active=null;}
  async list(refresh=false){const result=await this.pipe.request('list',{refresh});if(!Array.isArray(result))throw new CaptureError('DEVICE_LIST','Invalid capture device response');this.deviceList=result;return result;}
  async receiver(enabled){return this.pipe.request('receiver',{enabled});}
  status(id){return this.pipe.request('status',{device:id});}
  async stop(){const result=await this.pipe.request('stop');this.active=null;return result;}
  failure(s){
    const stage=statusLabel[s.stage]||'Capture startup',number=Number.isInteger(s.errorCode)?s.errorCode:null;
    const code=number?String(number):'CAPTURE_FAILED';
    const detail=number===-2104?'QuickTime USB handshake timed out: the iPhone did not respond. Keep it unlocked; verify Trust and close other mirroring software.':safeDetail(s.detail)||'The native capture session stopped.';
    return new CaptureError(code,stage+': '+detail);
  }
  async attempt(id,config,protocol){
    await this.pipe.request('begin',{device:id,size:config.size??0,fps:config.fps??60,audio:config.audio!==false,protocol});
    for(let i=0;i<this.attempts;i++){
      const s=await this.status(id);
      if(s.capturing===true&&s.frames>0){this.active=id;return s;}
      if(s.state==='error'||s.state==='stopped')throw this.failure(s);
      if((i%4)===0)this.progress(s.state==='handshaking'?'Waiting for the iPhone QuickTime handshake…':'Preparing native iPhone capture…');
      if(i+1<this.attempts)await this.wait(750);
    }
    throw new CaptureError('START_TIMEOUT','Capture did not produce decoded frames before the deadline.');
  }
  async start(id,config={}){
    if(this.active)throw new CaptureError('BUSY','Stop existing capture first.');
    const selected=this.deviceList.find(d=>d.id===id&&d.online!==false);
    if(!selected)throw new CaptureError('DEVICE_NOT_FOUND','Refresh and select the connected phone.');
    if(selected.transport==='usb'&&!selected.paired)throw new CaptureError('TRUST_REQUIRED','Unlock iPhone and approve Trust This Computer, then refresh.');
    this.diagnostics=[];
    // Only the documented protocol selector changes. No pairing record,
    // parent driver, service, or OS configuration is edited by ScreenMir.
    const modes=selected.transport==='usb'&&config.recover!==false?[config.protocol===0?0:1,config.protocol===0?1:0]:[config.protocol===0?0:1];
    for(let i=0;i<modes.length;i++){
      try{
        const live=await this.attempt(id,config,modes[i]);this.diagnostics.push({protocol:modes[i],result:'streaming'});
        return {...live,protocol:modes[i],recovered:i>0,attempts:this.diagnostics.slice()};
      }catch(error){
        this.diagnostics.push({protocol:modes[i],result:String(error.code||'CAPTURE_FAILED')});
        let stopped;
        try{stopped=await this.stop();}catch{throw new CaptureError(error.code||'CAPTURE_FAILED',error.message+' The connection could not be safely released; reconnect before retrying.',this.diagnostics);}
        if(error.code!=='-2104'||i+1===modes.length||stopped?.safeToRetry!==true)
          throw new CaptureError(error.code||'CAPTURE_FAILED',error.message+(stopped?.safeToRetry===true?'':' USB restoration was not confirmed; reconnect before retrying.'),this.diagnostics);
        this.progress('Handshake timed out. Releasing USB and checking the same trusted iPhone before one compatibility retry…');
        await this.wait(2500);
        // Read fresh pairing status only after confirmed USB teardown. Never
        // retry if it vanished, is unpaired, or Apple lockdown is unavailable.
        let found;try{found=(await this.list(true)).find(d=>d.id===id&&d.online!==false&&d.paired&&d.lockdown);}catch{}
        if(!found)throw new CaptureError('TRUST_REQUIRED','Handshake timed out and the same iPhone is not confirmed trusted after release. Unlock it, approve Trust if prompted, and reconnect before retrying.',this.diagnostics);
        this.progress('Trying the alternate USB capture protocol once…');
      }
    }
    throw new CaptureError('CAPTURE_FAILED','Capture did not start.',this.diagnostics);
  }
  screenshot(id){return this.pipe.request('snapshot',{device:id});}
  close(){this.pipe.close();}
}
module.exports={CapturePipe,EmbeddedIOS,CaptureError,statusLabel};
