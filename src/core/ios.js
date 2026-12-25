'use strict';
const http=require('node:http');
const MAX_JSON=1024*1024, MAX_IMAGE=24*1024*1024;
class EngineError extends Error {constructor(message,code){super(message);this.code=code;}}
class IOSClient {
  constructor({port=17890,key='',request=http.request}={}){
    if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Invalid local API port.');
    if(typeof key!=='string'||!key.trim()||key.length>2048||/[\r\n]/.test(key))throw new Error('Enter the local API key.');
    this.port=port;this.key=key.trim();this.request=request;
  }
  call(method,route,{body,timeout=5000,image=false}={}){
    return new Promise((resolve,reject)=>{
      const data=body===undefined?undefined:JSON.stringify(body);
      const headers={'X-API-Key':this.key,Accept:image?'image/png':'application/json'};
      if(data){headers['Content-Type']='application/json';headers['Content-Length']=Buffer.byteLength(data);}
      let done=false,timer;
      const finish=(err,value)=>{if(done)return;done=true;clearTimeout(timer);err?reject(err):resolve(value);};
      const req=this.request({hostname:'127.0.0.1',port:this.port,path:'/api/v1'+route,method,headers,agent:false},res=>{
        const chunks=[];let size=0;
        res.on('data',chunk=>{size+=chunk.length;if(size>(image?MAX_IMAGE:MAX_JSON)){res.destroy();finish(new EngineError('Engine response too large.','LIMIT'));return;}chunks.push(chunk);});
        res.on('error',()=>finish(new EngineError('Engine connection interrupted.','CONNECTION')));
        res.on('aborted',()=>finish(new EngineError('Engine response interrupted.','CONNECTION')));
        res.on('end',()=>{
          if(res.statusCode<200||res.statusCode>=300){const code=res.statusCode;return finish(new EngineError(code===401||code===403?'API key rejected or missing requested scope.':code===409?'Device is busy or needs preparation.':'Engine returned HTTP '+code+'.',String(code)));}
          const b=Buffer.concat(chunks);
          if(image){if(!String(res.headers['content-type']||'').startsWith('image/png')||!b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return finish(new EngineError('Invalid screenshot response.','FORMAT'));return finish(null,'data:image/png;base64,'+b.toString('base64'));}
          try{finish(null,b.length?JSON.parse(b.toString('utf8')):null);}catch{finish(new EngineError('Invalid engine JSON.','FORMAT'));}
        });
      });
      timer=setTimeout(()=>{req.destroy();finish(new EngineError('Engine request timed out.','TIMEOUT'));},timeout);
      req.on('error',()=>finish(new EngineError('Cannot reach the local iPhone capture service. Retry connection.','CONNECTION')));
      req.end(data);
    });
  }
  async list(){const result=await this.call('GET','/devices');if(!Array.isArray(result?.devices))throw new EngineError('Unknown device-list format.','FORMAT');return result.devices.filter(d=>typeof d.id==='string'&&d.id.length>0).map(d=>({id:d.id,name:d.name||d.displayName||d.model||'iPhone / iPad',online:d.online!==false,transport:d.connection||'unknown'}));}
  device(id){if(typeof id!=='string'||!id||id.length>2048)throw new Error('Select an iOS device first.');return '/devices/'+encodeURIComponent(id);}
  status(id){return this.call('GET',this.device(id)+'/status');}
  async start(id){
    const base=this.device(id);
    const result=await this.call('POST',base+'/prepare',{body:{enableControl:false},timeout:90000});
    if(result?.actionRequired)throw new EngineError('Complete the device trust, binding, or preparation in the native connection service.','ACTION_REQUIRED');
    const status=await this.status(id);
    if(status?.capturing!==true)throw new EngineError('Engine has not confirmed an active capture. Check the driver and device trust.','NOT_CAPTURING');
    const opened=await this.call('POST',base+'/window/open',{timeout:20000});
    if(opened?.opened!==true)throw new EngineError('Capture active, but the independent preview did not open.','WINDOW');
    return status;
  }
  screenshot(id){return this.call('GET',this.device(id)+'/screenshot',{timeout:12000,image:true});}
}
module.exports={IOSClient,EngineError};
