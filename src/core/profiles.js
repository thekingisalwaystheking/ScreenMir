'use strict';
const PROFILES=Object.freeze({
  ultra:Object.freeze({name:'Ultra response',maxSize:1920,fps:60,bitrate:8,audioBuffer:30}),
  latency:Object.freeze({name:'Competitive',maxSize:1920,fps:60,bitrate:8,audioBuffer:40}),
  balanced:Object.freeze({name:'Balanced',maxSize:2560,fps:60,bitrate:16,audioBuffer:60}),
  clarity:Object.freeze({name:'High quality',maxSize:3840,fps:60,bitrate:28,audioBuffer:80}),
  highRefresh:Object.freeze({name:'High refresh',maxSize:2560,fps:120,bitrate:20,audioBuffer:50}),
  stable30:Object.freeze({name:'Stable 30',maxSize:1920,fps:30,bitrate:6,audioBuffer:60})
});
const AUDIO_POLICIES=Object.freeze(['output','playback','duplicate','off']);
const AUDIO_CODECS=Object.freeze(['opus','aac','raw']);
const AUDIO_BUFFERS=Object.freeze([0,30,40,50,60,80,120]);
const AUDIO_BITRATES=Object.freeze([128,192,256]);
function profile(name){
  if(!Object.hasOwn(PROFILES,name))throw new Error('Invalid capture profile.');
  return PROFILES[name];
}
function androidArgs({serial,preset='latency',audio='output',audioCodec='opus',audioBuffer=0,audioBitrate=128}){
  if(typeof serial!=='string'||!/^[\w.:\-\[\]]{1,256}$/.test(serial))throw new Error('Invalid Android device serial.');
  if(!AUDIO_POLICIES.includes(audio)||!AUDIO_CODECS.includes(audioCodec)||!AUDIO_BUFFERS.includes(audioBuffer)||!AUDIO_BITRATES.includes(audioBitrate))throw new Error('Invalid audio setting.');
  const p=profile(preset);
  // scrcpy renders the native window without additional video buffering.
  const args=['--serial',serial,'--max-size='+p.maxSize,'--max-fps='+p.fps,'--video-bit-rate='+p.bitrate+'M','--video-codec=h264','--video-buffer=0','--no-control','--window-borderless','--window-title=ScreenMir Capture','--print-fps'];
  if(audio==='off')args.push('--no-audio');
  else{
    args.push('--audio-source='+(audio==='duplicate'?'playback':audio),'--audio-buffer='+(audioBuffer||p.audioBuffer),'--audio-codec='+audioCodec);
    if(audio==='duplicate')args.push('--audio-dup');
    if(audioCodec!=='raw')args.push('--audio-bit-rate='+audioBitrate+'K');
  }
  return args;
}
module.exports={PROFILES,profile,androidArgs,AUDIO_POLICIES,AUDIO_CODECS,AUDIO_BUFFERS,AUDIO_BITRATES};
