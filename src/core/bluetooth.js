'use strict';
const {EventEmitter}=require('node:events');
const {executable,run,ManagedProcess}=require('./process');
class BluetoothBridge extends EventEmitter{
  constructor(file){
    super();this.file=file;this.process=new ManagedProcess();this.target=null;this.auto=false;this.retries=0;this.timer=null;
    this.process.on('line',line=>{
      let value;try{value=JSON.parse(line);}catch{return;}
      if(!value)return;
      if(value.event==='open'&&value.status==='Success')this.process.ready();
      if(value.event==='error')this.emit('warning','Bluetooth could not open. Pair the phone and verify the adapter supports audio receiving.');
      if(value.event==='state')this.emit('route',String(value.state).slice(0,40));
    });
    this.process.on('status',s=>{
      this.emit('status',s);
      // Explicit, bounded recovery of the same selected device only.
      if((s==='error'||s==='idle')&&this.target&&this.auto)this.schedule();
    });
    this.process.on('failure',()=>this.emit('warning','Bluetooth receiver did not become ready. Check pairing and retry.'));
  }
  async list(){const file=executable(this.file,'AudioBridge.exe');const raw=await run(file,['list'],{timeout:20000});const data=JSON.parse(raw);if(!Array.isArray(data))throw new Error('Bluetooth bridge returned invalid devices.');return data.filter(d=>typeof d.id==='string'&&typeof d.name==='string');}
  launch(){this.process.start(executable(this.file,'AudioBridge.exe'),['connect',this.target],{readyTimeout:25000});}
  async connect(id,{reconnect=false}={}){
    if(this.process.child||this.timer)throw new Error('Disconnect Bluetooth first.');
    const devices=await this.list();if(!devices.some(d=>d.id===id))throw new Error('Pair a Bluetooth audio source first.');
    this.target=id;this.auto=reconnect===true;this.retries=0;this.launch();
  }
  schedule(){
    if(this.timer){this.emit('status','retrying');return;}
    if(this.retries>=3){this.auto=false;this.target=null;this.emit('status','error');this.emit('warning','Bluetooth recovery ended after 3 retries. Check the phone output route and reconnect manually.');return;}
    const wait=2000*(2**this.retries++);
    this.emit('status','retrying');
    this.timer=setTimeout(()=>{
      this.timer=null;if(!this.target||!this.auto)return;
      if(this.process.child){this.schedule();return;}
      try{this.launch();}catch{this.schedule();}
    },wait);this.timer.unref();
  }
  disconnect(){this.target=null;this.auto=false;clearTimeout(this.timer);this.timer=null;this.process.stop({graceful:true});if(!this.process.child)this.emit('status','idle');}
}
module.exports={BluetoothBridge};
