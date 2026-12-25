'use strict';
const fs=require('node:fs');
const fsp=require('node:fs/promises');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {Readable,Transform}=require('node:stream');
const {pipeline}=require('node:stream/promises');

const ENGINES=Object.freeze({
 ios:Object.freeze({name:'Mirract',version:'1.8.5',filename:'Mirract-v1.8.5-win-x64.zip',size:318759611,sha256:'581d6f45488d045598c1a69dd63cf8e777e683d637116d1e33e28cd1d6691666',url:'https://github.com/RayrenSX/iPhoneMirror/releases/download/v1.8.5/Mirract-v1.8.5-win-x64.zip',exe:'iPhoneMirror.exe'}),
 android:Object.freeze({name:'scrcpy',version:'5.2',filename:'scrcpy-win64-v5.2.zip',size:11573683,sha256:'f5f70ed1f7fa09577f1b6d79743623bfd52f325c5e4d3c37eec6771d8234e0fa',url:'https://github.com/Genymobile/scrcpy/releases/download/v5.2/scrcpy-win64-v5.2.zip',exe:'scrcpy.exe'})
});
const hosts=new Set(['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com','github-releases.githubusercontent.com']);
function trustedURL(value){
 const u=new URL(value);
 if(u.protocol!=='https:'||!hosts.has(u.hostname)||u.username||u.password||(u.port&&u.port!=='443'))throw new Error('Download redirect is not an approved official GitHub HTTPS host.');
 return u;
}
async function downloadPinned(spec,file,{signal,onProgress=()=>{},fetcher=fetch}={}){
 let url=trustedURL(spec.url),response;
 for(let i=0;i<=5;i++){
   response=await fetcher(url,{redirect:'manual',signal,headers:{'Accept':'application/octet-stream','User-Agent':'ScreenMir-Studio'}});
   if(![301,302,303,307,308].includes(response.status))break;
   const location=response.headers.get('location');await response.body?.cancel().catch(()=>{});
   if(!location||i===5)throw new Error('Too many or invalid engine download redirects.');
   url=trustedURL(new URL(location,url));
 }
 if(!response.ok||!response.body)throw new Error('Official download failed (HTTP '+response.status+'). Try again or use the manual download.');
 const contentLength=response.headers.get('content-length');
 if(contentLength!==null&&Number(contentLength)!==spec.size){await response.body.cancel().catch(()=>{});throw new Error('Official package size differs from the pinned release.');}
 const hash=createHash('sha256');let got=0,last=0;
 const guard=new Transform({transform(chunk,_,cb){
   got+=chunk.length;
   if(got>spec.size)return cb(new Error('Download exceeds the pinned asset size.'));
   hash.update(chunk);
   if(Date.now()-last>250||got===spec.size){last=Date.now();onProgress(got,spec.size);}
   cb(null,chunk);
 }});
 try{
   await pipeline(Readable.fromWeb(response.body),guard,fs.createWriteStream(file,{flags:'wx',mode:0o600}),{signal});
   if(got!==spec.size)throw new Error('Official download was incomplete.');
   if(hash.digest('hex')!==spec.sha256)throw new Error('SHA-256 mismatch. The unverified package was discarded.');
 }catch(e){await fsp.rm(file,{force:true}).catch(()=>{});if(signal?.aborted)throw new Error('Engine download canceled.');throw e;}
 return got;
}
function inside(parent,target){const rel=path.relative(parent,target);return rel!==''&&!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep);}
async function findExecutable(root,expected,{maxDepth=6}={}){
 const found=[];
 async function visit(dir,depth){
   if(depth>maxDepth)return;
   for(const entry of await fsp.readdir(dir,{withFileTypes:true})){
     const p=path.join(dir,entry.name);
     if(entry.isSymbolicLink())throw new Error('Unexpected symbolic link in portable engine.');
     if(entry.isDirectory())await visit(p,depth+1);
     else if(entry.isFile()&&entry.name.toLowerCase()===expected.toLowerCase())found.push(p);
   }
 }
 await visit(root,0);
 if(found.length!==1||!inside(root,found[0]))throw new Error('Verified archive does not contain exactly one expected engine executable.');
 return found[0];
}
async function existingEngine(base,id){
 const spec=Object.hasOwn(ENGINES,id)?ENGINES[id]:null;if(!spec)return null;
 const root=path.join(base,id+'-'+spec.version);
 try{
   const meta=JSON.parse(await fsp.readFile(path.join(root,'screenmir-install.json'),'utf8'));
   if(meta.version!==spec.version||meta.sha256!==spec.sha256||typeof meta.relativeExe!=='string')return null;
   const exe=path.resolve(root,meta.relativeExe);if(!inside(root,exe)||path.basename(exe).toLowerCase()!==spec.exe.toLowerCase())return null;
   const stats=await fsp.lstat(exe);
   if(!stats.isFile()||stats.isSymbolicLink())return null;
   if(id==='android'&&!(await fsp.lstat(path.join(path.dirname(exe),'adb.exe'))).isFile())return null;
   return exe;
 }catch{return null;}
}
class EngineInstaller{
 constructor(base,extract){this.base=base;this.extract=extract;this.controller=null;}
 cancel(){if(this.controller)this.controller.abort();}
 async install(id,onUpdate=()=>{}){
   const spec=Object.hasOwn(ENGINES,id)?ENGINES[id]:null;if(!spec)throw new Error('Unknown engine.');
   if(this.controller)throw new Error('An engine installation is already running.');
   const cached=await existingEngine(this.base,id);if(cached)return cached;
   const controller=new AbortController();this.controller=controller;
   const timeout=setTimeout(()=>controller.abort(),20*60*1000);timeout.unref();
   let stage;
   const notify=(phase,received=0)=>onUpdate({engine:id,phase,received,total:spec.size});
   try{
     await fsp.mkdir(this.base,{recursive:true});stage=await fsp.mkdtemp(path.join(this.base,'.download-'));
     const archive=path.join(stage,'engine.zip'),unpack=path.join(stage,'unpack');
     await fsp.mkdir(unpack);notify('downloading');
     await downloadPinned(spec,archive,{signal:controller.signal,onProgress:got=>notify('downloading',got)});
     if(controller.signal.aborted)throw new Error('Engine download canceled.');
     notify('extracting',spec.size);await this.extract(archive,unpack);
     const exe=await findExecutable(unpack,spec.exe);
     if(id==='android'&&!(await fsp.lstat(path.join(path.dirname(exe),'adb.exe'))).isFile())throw new Error('Portable Android engine is missing adb.exe.');
     const rel=path.relative(unpack,exe);
     await fsp.writeFile(path.join(unpack,'screenmir-install.json'),JSON.stringify({version:spec.version,sha256:spec.sha256,relativeExe:rel},null,2),{flag:'wx'});
     const target=path.join(this.base,id+'-'+spec.version);
     // Never remove an existing installation. A conflicting/incomplete directory is a clear setup error.
     try{await fsp.lstat(target);throw new Error('An incomplete engine directory already exists. Select your installed executable manually.');}catch(e){if(e.code!=='ENOENT')throw e;}
     await fsp.rename(unpack,target);notify('complete',spec.size);
     return path.join(target,rel);
   }finally{clearTimeout(timeout);this.controller=null;if(stage)await fsp.rm(stage,{recursive:true,force:true}).catch(()=>{});}
 }
}
module.exports={ENGINES,downloadPinned,trustedURL,inside,findExecutable,existingEngine,EngineInstaller};
