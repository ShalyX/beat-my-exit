// Oya v1: a single original recording, cut on the beat. Nothing here sees a future quote.
let music=true,effects=true,context,clip,loading,bed,last=null,phase='',lastTone=-1;
const active=new Set();
try { const saved=JSON.parse(localStorage.getItem('bme-oya'));if(saved){music=!!saved.music;effects=!!saved.effects} } catch {}
function unlock(){
 if(!window.AudioContext||(!music&&!effects))return;
 try{
  context??=new AudioContext();
  if(context.state==='suspended')context.resume().then(syncPlayback).catch(()=>{});
  if(!loading)loading=context.decodeAudioData(Uint8Array.from(atob(__OYA__),c=>c.charCodeAt(0)).buffer)
   .then(audio=>{clip=audio;syncPlayback()}).catch(()=>{loading=null});
 }catch{/* Silent play remains fully functional. */}
}
function piece(start,length,level,loopEnd){
 if(!clip||document.hidden||context.state!=='running')return;
 const src=context.createBufferSource(),gain=context.createGain(),now=context.currentTime;
 src.buffer=clip;src.connect(gain);gain.connect(context.destination);
 gain.gain.setValueAtTime(0,now);gain.gain.linearRampToValueAtTime(level,now+.009);
 if(loopEnd){src.loop=true;src.loopStart=start;src.loopEnd=loopEnd;src.start(now,start)}
 else {gain.gain.setValueAtTime(level,now+length-.035);gain.gain.linearRampToValueAtTime(0,now+length);src.start(now,start,length)}
 active.add(src);src.onended=()=>{active.delete(src);src.disconnect();gain.disconnect()};return src;
}
function stopBed(){if(bed)bed.stop();bed=null;phase=''}
function stopAll(){stopBed();for(const s of active)s.stop()}
function syncBed(){
 const play=music&&last?.state==='live'&&!document.hidden&&clip&&context?.state==='running';
 const next=!play?'':last.sold!=null?'locked':last.tick>=25?'':last.tick>=20?'pulse':'groove';
 if(phase===next)return;stopBed();phase=next;
 if(next==='pulse')bed=piece(12,0,.38,16);
 else if(next)bed=piece(2,0,next==='locked'?.105:.31,10);
}
export function cue(kind){
 if(!effects||document.hidden)return;
 if(!clip&&loading){const at=performance.now(),snapshot=last;loading.then(()=>{if(clip&&snapshot===last&&performance.now()-at<400)cue(kind)});return}
 if(kind==='chat')piece(.04,.55,.47);
 if(kind==='start')piece(1.42,.53,.45);
 if(kind==='lock')piece(16.29,.85,.69);
 if(kind==='win')piece(18,3.65,.53);
 if(kind==='end')piece(.79,.59,.46);
}
export function soundState(view,win=false){
 const old=last;last=view;
 if(!view){stopAll();lastTone=-1;return}
 const fresh=old?.leg!==view.leg||old?.state!=='live';
 if(view.state==='live'){
  if(fresh){lastTone=-1;if(view.tick<=1)cue('start')}
  if(old?.state==='live'&&old.leg===view.leg&&old.sold==null&&view.sold!=null&&view.sold<30)cue('lock');
 }
 syncPlayback();
 if(view.state==='result'&&old&&old.state!=='result')cue(win?'win':'end');
 if(view.state==='break'&&old?.state==='live')cue('end');
}
// Decode may finish after the clock updates. Only play the current mark once.
function syncPlayback(){
 syncBed();
 if(last?.state!=='live'||last.sold!=null||last.tick<25||last.tick>=30||last.tick===lastTone)return;
 if(!effects||document.hidden||piece(12+last.tick-25,.29,.56))lastTone=last.tick;
}
const icon=()=>`<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M3 9h4l5-5v16l-5-5H3z"/>${music||effects?'<path d="M16 9q3 3 0 6m3-9q5 6 0 12"/>':'<path d="m16 9 6 6m-6 0 6-6"/>'}</svg>`;
export function mountSound(main){
 const target=main.querySelector('.topline,.stub .forwarded,.opening .inside>.foot,.callcopy .sender');
 if(!target||!window.AudioContext)return;
 const box=document.createElement('span');box.className='sound-box';
 box.innerHTML=`<button type="button" id="sound" aria-label="Sound settings" aria-controls="mix" aria-expanded="false" title="Sound">${icon()}</button><span hidden id="mix" role="group" aria-label="Sound settings"><label><input type="checkbox" id="music" ${music?'checked':''}>Music</label><label><input type="checkbox" id="effects" ${effects?'checked':''}>Effects</label><button id="mute" type="button">${music||effects?'Mute all':'Turn on sound'}</button></span>`;
 target.appendChild(box);
 const button=box.querySelector('#sound'),menu=box.querySelector('#mix');
 button.onclick=()=>{
  menu.hidden=!menu.hidden;button.setAttribute('aria-expanded',String(!menu.hidden));
  if(!menu.hidden){const r=button.getBoundingClientRect();menu.style.left=Math.max(6,Math.min(innerWidth-184,r.right-174))+'px';menu.style.top=Math.max(4,r.bottom+4+157>innerHeight?r.top-161:r.bottom+4)+'px';}
 };
 const save=()=>{
  try{localStorage.setItem('bme-oya',JSON.stringify({music,effects}))}catch{}
  stopAll();unlock();syncBed();button.innerHTML=icon();
  box.querySelector('#mute').textContent=music||effects?'Mute all':'Turn on sound';
  if(effects)cue('chat');
 };
 box.querySelector('#music').onchange=e=>{music=e.target.checked;save()};
 box.querySelector('#effects').onchange=e=>{effects=e.target.checked;save()};
 box.querySelector('#mute').onclick=()=>{music=effects=!(music||effects);box.querySelector('#music').checked=music;box.querySelector('#effects').checked=effects;save()};
}
function hide(e){const m=document.querySelector('#mix');if(!m||m.hidden||e.target.closest?.('.sound-box')&&e.type!=='keydown')return;
 m.hidden=true;const b=document.querySelector('#sound');b.setAttribute('aria-expanded','false');if(e.type==='keydown')b.focus()}
document.addEventListener('click',e=>{
 // After a live reload Sell can be the first gesture. Never start audio ahead of that request.
 const sell=e.target.closest?.('#sell');
 if(sell)requestAnimationFrame(()=>setTimeout(unlock,0));else unlock();
 hide(e);if(e.target.closest('#laugh,#before,#copy'))cue('chat')
},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')hide(e);if((e.key==='Enter'||e.key===' ')&&!e.target.closest?.('#sell'))unlock()},true);
document.addEventListener('focusin',hide);document.addEventListener('visibilitychange',()=>{if(document.hidden)stopAll();else syncBed()});
window.addEventListener('pagehide',stopAll);
