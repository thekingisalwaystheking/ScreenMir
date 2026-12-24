'use strict';
const PROFILES = Object.freeze({
  latency: Object.freeze({ name:'Competitive', maxSize:1920, fps:60, bitrate:8, audioBuffer:40 }),
  balanced: Object.freeze({ name:'Balanced', maxSize:2560, fps:60, bitrate:16, audioBuffer:60 }),
  clarity: Object.freeze({ name:'High quality', maxSize:3840, fps:60, bitrate:28, audioBuffer:80 }),
  highRefresh: Object.freeze({ name:'High refresh', maxSize:2560, fps:120, bitrate:20, audioBuffer:50 })
});
function profile(name) {
  if (!Object.hasOwn(PROFILES, name)) throw new Error('Invalid capture profile.');
  return PROFILES[name];
}
function androidArgs({serial, preset='latency', audio='output'}) {
  if (typeof serial !== 'string' || !/^[\w.:\-\[\]]{1,256}$/.test(serial)) throw new Error('Invalid Android device serial.');
  if (!['output','playback','off'].includes(audio)) throw new Error('Invalid audio source.');
  const p=profile(preset);
  const args=['--serial',serial,'--max-size='+p.maxSize,'--max-fps='+p.fps,'--video-bit-rate='+p.bitrate+'M','--video-codec=h264','--no-control','--window-borderless','--window-title=ScreenMir Capture','--print-fps'];
  if(audio==='off') args.push('--no-audio');
  else args.push('--audio-source='+audio,'--audio-buffer='+p.audioBuffer);
  return args;
}
module.exports={PROFILES,profile,androidArgs};
