'use strict';
const {EventEmitter}=require('node:events');
const {executable,run,ManagedProcess}=require('./process');
class BluetoothBridge extends EventEmitter{
  constructor(file){super();this.file=file;this.process=new ManagedProcess();this.process.on('line',line=>{
    let value;try{value=JSON.parse(line);}catch{return;}
    if(value.event==='open'&&value.status==='Success')this.process.ready();
    if(value.event==='error')this.emit('warning','Bluetooth could not open. Pair the phone and verify the adapter supports audio receiving.');
    if(value.event==='state')this.emit('route',String(value.state).slice(0,40));
  });this.process.on('status',s=>this.emit('status',s));this.process.on('failure',()=>this.emit('warning','Bluetooth receiver did not become ready. Check pairing and retry.'));}
  async list(){const file=executable(this.file,'AudioBridge.exe');const raw=await run(file,['list'],{timeout:20000});const data=JSON.parse(raw);if(!Array.isArray(data))throw new Error('Bluetooth bridge returned invalid devices.');return data.filter(d=>typeof d.id==='string'&&typeof d.name==='string');}
  async connect(id){
    if(this.process.child)throw new Error('Disconnect Bluetooth first.');
    const devices=await this.list();if(!devices.some(d=>d.id===id))throw new Error('Pair a Bluetooth audio source first.');
    this.process.start(executable(this.file,'AudioBridge.exe'),['connect',id],{readyTimeout:25000});
  }
  disconnect(){this.process.stop({graceful:true});}
}
module.exports={BluetoothBridge};
