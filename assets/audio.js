/* WaveCut Audio - browser-only audio engine.
   Files are decoded with Web Audio in this tab; nothing is uploaded.
   MP3 encoding uses lamejs (loaded from CDN by tool pages). If that
   library is unavailable/blocked, callers fall back to WAV and say so. */
(function(global){
'use strict';
var ctx=null;
function audioCtx(){ if(!ctx) ctx=new (global.AudioContext||global.webkitAudioContext)(); if(ctx.state==='suspended') ctx.resume(); return ctx; }
function fmtBytes(n){ if(!isFinite(n))return '—'; var u=['B','KB','MB','GB'],i=0; while(n>=1024&&i<3){n/=1024;i++;} return n.toFixed(n>=100||i===0?0:1)+' '+u[i]; }
function fmtTime(s){ if(!isFinite(s))return '0:00'; s=Math.max(0,s); var m=Math.floor(s/60),r=Math.floor(s%60); return m+':'+String(r).padStart(2,'0'); }
function baseName(name){ return (name||'audio').replace(/\.[^.]+$/,'').replace(/[^\w\- ]+/g,'').trim()||'audio'; }
async function decodeFile(file){
  var buf=await file.arrayBuffer();
  try{ return await audioCtx().decodeAudioData(buf.slice(0)); }
  catch(e){ throw new Error('This browser could not decode "'+file.name+'". The codec inside the file may not be supported here (common with some MP4/MKV audio tracks, DRM files, or corrupt files). Try Chrome/Edge, or convert the file to MP3/WAV first.'); }
}
function sliceBuffer(buffer,start,end){
  var sr=buffer.sampleRate, s=Math.max(0,Math.floor(start*sr)), e=Math.min(buffer.length,Math.ceil(end*sr));
  if(e<=s) throw new Error('End time must be after start time.');
  var out=audioCtx().createBuffer(buffer.numberOfChannels,e-s,sr);
  for(var c=0;c<buffer.numberOfChannels;c++) out.copyToChannel(buffer.getChannelData(c).subarray(s,e),c);
  return out;
}
async function resampleBuffer(buffer,targetRate,channels){
  targetRate=targetRate||buffer.sampleRate; channels=channels||Math.min(2,buffer.numberOfChannels);
  if(targetRate===buffer.sampleRate && channels===buffer.numberOfChannels) return buffer;
  var len=Math.max(1,Math.ceil(buffer.duration*targetRate));
  var off=new OfflineAudioContext(channels,len,targetRate);
  var src=off.createBufferSource(); src.buffer=buffer; src.connect(off.destination); src.start();
  return off.startRendering();
}
async function concatBuffers(buffers){
  if(!buffers.length) throw new Error('Add at least one audio file.');
  var rate=Math.max.apply(null,buffers.map(function(b){return b.sampleRate;}));
  var chans=Math.max.apply(null,buffers.map(function(b){return b.numberOfChannels;})); chans=Math.min(2,chans);
  var parts=[];
  for(var i=0;i<buffers.length;i++) parts.push(await resampleBuffer(buffers[i],rate,chans));
  var total=parts.reduce(function(a,b){return a+b.length;},0);
  var out=audioCtx().createBuffer(chans,total,rate), offset=0;
  parts.forEach(function(p){ for(var c=0;c<chans;c++) out.copyToChannel(p.getChannelData(Math.min(c,p.numberOfChannels-1)),c,offset); offset+=p.length; });
  return out;
}
function bufferToWavBlob(buffer){
  var chans=Math.min(2,buffer.numberOfChannels), sr=buffer.sampleRate, len=buffer.length;
  var bytes=44+len*chans*2, ab=new ArrayBuffer(bytes), v=new DataView(ab);
  function str(o,s){for(var i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i));}
  str(0,'RIFF'); v.setUint32(4,bytes-8,true); str(8,'WAVEfmt '); v.setUint32(16,16,true);
  v.setUint16(20,1,true); v.setUint16(22,chans,true); v.setUint32(24,sr,true);
  v.setUint32(28,sr*chans*2,true); v.setUint16(32,chans*2,true); v.setUint16(34,16,true);
  str(36,'data'); v.setUint32(40,len*chans*2,true);
  var data=[]; for(var c=0;c<chans;c++) data.push(buffer.getChannelData(c));
  var o=44;
  for(var i=0;i<len;i++) for(var ch=0;ch<chans;ch++){ var s=Math.max(-1,Math.min(1,data[ch][i])); v.setInt16(o,s<0?s*0x8000:s*0x7FFF,true); o+=2; }
  return new Blob([ab],{type:'audio/wav'});
}
function floatTo16(f){ var o=new Int16Array(f.length); for(var i=0;i<f.length;i++){var s=Math.max(-1,Math.min(1,f[i])); o[i]=s<0?s*0x8000:s*0x7FFF;} return o; }
function lameAvailable(){ return typeof global.lamejs!=='undefined' && !!global.lamejs.Mp3Encoder; }
function bufferToMp3Blob(buffer,kbps){
  if(!lameAvailable()) throw new Error('MP3 encoder (lamejs) did not load — likely blocked/offline. WAV fallback is available.');
  kbps=kbps||192;
  var chans=Math.min(2,buffer.numberOfChannels);
  var enc=new global.lamejs.Mp3Encoder(chans,buffer.sampleRate,kbps);
  var left=floatTo16(buffer.getChannelData(0));
  var right=chans>1?floatTo16(buffer.getChannelData(1)):null;
  var parts=[], block=1152;
  for(var i=0;i<left.length;i+=block){
    var l=left.subarray(i,i+block), r=right?right.subarray(i,i+block):null;
    var out=right?enc.encodeBuffer(l,r):enc.encodeBuffer(l);
    if(out.length) parts.push(new Int8Array(out));
  }
  var end=enc.flush(); if(end.length) parts.push(new Int8Array(end));
  return new Blob(parts,{type:'audio/mpeg'});
}
/* Export helper: returns {blob,ext,note}. format: mp3|wav.
   MP3 requested but encoder missing -> honest WAV fallback. */
async function exportBuffer(buffer,format,kbps){
  if(format==='wav') return {blob:bufferToWavBlob(buffer),ext:'wav',note:'WAV (uncompressed, lossless).'};
  try{ return {blob:bufferToMp3Blob(buffer,kbps||192),ext:'mp3',note:'MP3 at '+(kbps||192)+' kbps, encoded in your browser with lamejs.'}; }
  catch(e){ return {blob:bufferToWavBlob(buffer),ext:'wav',note:'MP3 encoder unavailable in this browser session, so this download is WAV instead — not a renamed MP3. Check your connection / ad-blocker and retry for MP3.'}; }
}
/* OGG/WebM via MediaRecorder: records in real time (a 3-minute file
   takes 3 minutes). Returns null when the browser lacks the codec. */
function recorderMime(format){
  if(typeof MediaRecorder==='undefined') return null;
  var cands= format==='ogg' ? ['audio/ogg;codecs=opus','audio/ogg'] : ['audio/webm;codecs=opus','audio/webm'];
  for(var i=0;i<cands.length;i++) if(MediaRecorder.isTypeSupported(cands[i])) return cands[i];
  return null;
}
function recordBuffer(buffer,mime,onProgress){
  return new Promise(function(resolve,reject){
    var ac=audioCtx(), dest=ac.createMediaStreamDestination();
    var src=ac.createBufferSource(); src.buffer=buffer; src.connect(dest);
    var rec, chunks=[];
    try{ rec=new MediaRecorder(dest.stream,{mimeType:mime}); }catch(e){ reject(e); return; }
    rec.ondataavailable=function(e){ if(e.data.size)chunks.push(e.data); };
    rec.onerror=function(e){ reject(new Error('Recording failed in this browser.')); };
    rec.onstop=function(){ resolve(new Blob(chunks,{type:mime.split(';')[0]})); };
    var t0=performance.now(), timer=setInterval(function(){ if(onProgress)onProgress(Math.min(1,(performance.now()-t0)/1000/buffer.duration)); },250);
    src.onended=function(){ clearInterval(timer); if(onProgress)onProgress(1); setTimeout(function(){try{rec.stop();}catch(e){}},250); };
    rec.start(500); src.start();
  });
}
function download(blob,filename){
  var a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=filename;
  document.body.appendChild(a); a.click();
  setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},4000);
}
function drawWaveform(canvas,buffer,start,end){
  if(!canvas||!buffer)return;
  var dpr=global.devicePixelRatio||1, w=canvas.clientWidth||800, h=canvas.clientHeight||130;
  canvas.width=w*dpr; canvas.height=h*dpr;
  var g=canvas.getContext('2d'); g.scale(dpr,dpr); g.clearRect(0,0,w,h);
  var data=buffer.getChannelData(0), step=Math.max(1,Math.floor(data.length/w));
  var sFrac=start!=null?start/buffer.duration:0, eFrac=end!=null?end/buffer.duration:1;
  for(var x=0;x<w;x++){
    var peak=0, base=x*step;
    for(var i=0;i<step;i+=Math.max(1,Math.floor(step/40))){ var val=Math.abs(data[base+i]||0); if(val>peak)peak=val; }
    var bh=Math.max(2,peak*(h-14)), frac=x/w;
    g.fillStyle=(frac>=sFrac&&frac<=eFrac)?'#f5a623':'rgba(245,166,35,.28)';
    g.fillRect(x,(h-bh)/2,1,bh);
  }
}
function playBuffer(buffer,offset,duration){
  var ac=audioCtx(), src=ac.createBufferSource(); src.buffer=buffer; src.connect(ac.destination);
  src.start(0,offset||0,duration||undefined); return src;
}
global.WaveCut={audioCtx:audioCtx,fmtBytes:fmtBytes,fmtTime:fmtTime,baseName:baseName,decodeFile:decodeFile,
 sliceBuffer:sliceBuffer,resampleBuffer:resampleBuffer,concatBuffers:concatBuffers,bufferToWavBlob:bufferToWavBlob,
 bufferToMp3Blob:bufferToMp3Blob,lameAvailable:lameAvailable,exportBuffer:exportBuffer,recorderMime:recorderMime,
 recordBuffer:recordBuffer,download:download,drawWaveform:drawWaveform,playBuffer:playBuffer};
})(window);
