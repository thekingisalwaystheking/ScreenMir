'use strict';
const {spawn}=require('node:child_process');
const {EventEmitter}=require('node:events');
const path=require('node:path');
const fs=require('node:fs');
function executable(file, basename) {
  if(typeof file!=='string'||!path.isAbsolute(file)||!fs.existsSync(file)||!fs.statSync(file).isFile()) throw new Error('Select a valid executable in Setup.');
  if(basename && path.basename(file).toLowerCase()!==basename.toLowerCase()) throw new Error('Expected '+basename+'.');
  return file;
}
function run(file,args,{timeout=10000,limit=1024*1024,spawnFn=spawn,env=process.env}={}) {
  return new Promise((resolve,reject)=>{
    let child, out='',err='',settled=false,timer;
    const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);error?reject(error):resolve(value)};
    try {child=spawnFn(file,args,{shell:false,windowsHide:true,stdio:['ignore','pipe','pipe'],cwd:path.dirname(file),env});}
    catch(e){finish(e);return;}
    timer=setTimeout(()=>{child.kill();finish(new Error('Engine request timed out.'));},timeout);
    const append=(chunk,kind)=>{if(settled)return;if(kind==='out')out+=chunk;else err+=chunk;if(out.length+err.length>limit){child.kill();finish(new Error('Engine response exceeded limit.'));}};
    child.stdout.on('data',b=>append(b,'out')); child.stderr.on('data',b=>append(b,'err'));
    child.once('error',e=>finish(e)); child.once('close',code=>code===0?finish(null,out):finish(new Error('Engine exited ('+code+'). '+err.trim().slice(0,300))));
  });
}
class ManagedProcess extends EventEmitter {
  constructor(spawnFn=spawn){ super();this.spawnFn=spawnFn;this.child=null;this.status='idle';this.stopTimer=null;this.readyTimer=null; }
  start(file,args,opts={}){
    if(this.child)throw new Error('A process is already running.');
    this.status='starting';
    const child=this.spawnFn(file,args,{shell:false,windowsHide:true,cwd:path.dirname(file),env:opts.env||process.env,stdio:['pipe','pipe','pipe']});
    this.child=child;this.emit('status',this.status);
    if(opts.readyTimeout){
      this.readyTimer=setTimeout(()=>{if(this.child===child&&this.status==='starting'){this.status='error';this.emit('status','error');this.emit('failure','Engine readiness timed out. Reconnect and retry.');child.kill();}},opts.readyTimeout);
      this.readyTimer.unref();
    }
    for(const stream of [child.stdout,child.stderr]){
      let buffer='';
      stream.setEncoding('utf8');
      stream.on('data',chunk=>{buffer+=chunk;const lines=buffer.split(/\r?\n/);buffer=lines.pop().slice(-8192);for(const s of lines) this.emit('line',s.slice(0,8192));});
    }
    child.stdin.on('error',()=>{});
    child.once('error',e=>{if(this.child!==child)return;clearTimeout(this.readyTimer);this.status='error';this.emit('status','error');this.emit('failure',e.message);});
    child.once('close',code=>{if(this.child!==child)return;clearTimeout(this.stopTimer);clearTimeout(this.readyTimer);this.child=null;this.status=this.status==='error'?'error':(code===0||this.status==='stopping')?'idle':'error';this.emit('status',this.status);});
    return child;
  }
  ready(){if(this.child&&this.status==='starting'){clearTimeout(this.readyTimer);this.status='running';this.emit('status',this.status);}}
  stop({graceful=false}={}){
    const child=this.child;if(!child)return;
    clearTimeout(this.readyTimer);this.status='stopping';this.emit('status',this.status);
    if(graceful){child.stdin.end('stop\n');this.stopTimer=setTimeout(()=>child.kill(),2500);this.stopTimer.unref();}
    else child.kill();
  }
}
module.exports={executable,run,ManagedProcess};
