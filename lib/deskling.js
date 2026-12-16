import { DeviceEventEmitter, Platform } from 'react-native';
const BRIDGE_URL='https://ecoguardiann.vercel.app/', BRIDGE_ORIGIN='https://ecoguardiann.vercel.app', FRAME_ID='ecoguardian-deskling-bridge', EVENT='ecoguardian-deskling-message';
const VALID=new Set(['greet','cart','deal','stock','delivery']);
let ready=false,frame=null,bridgeReady=false,listener=false;
const pendingNative=[],pendingWeb=[];
function installWebBridge(){
 if(typeof window==='undefined'||typeof document==='undefined')return null;
 if(!listener){window.addEventListener('message',e=>{const f=frame||document.getElementById(FRAME_ID);if(e.origin!==BRIDGE_ORIGIN||e.source!==f?.contentWindow||e.data?.type!=='deskling-loaded')return;frame=f;bridgeReady=true;while(pendingWeb.length)sendWeb(pendingWeb.shift())});listener=true}
 frame=document.getElementById(FRAME_ID);
 if(frame)return frame;
 frame=document.createElement('iframe');frame.id=FRAME_ID;frame.title='EcoGuardian Deskling wildlife helper';frame.src=BRIDGE_URL;frame.setAttribute('loading','eager');
 Object.assign(frame.style,{position:'fixed',right:'0',bottom:'64px',width:'260px',height:'180px',border:'0',background:'transparent',overflow:'hidden',zIndex:'2147483647'});
 (document.body||document.documentElement).appendChild(frame);return frame;
}
function sendWeb(message){const f=frame||document.getElementById(FRAME_ID);frame=f;if(!f?.contentWindow||!bridgeReady){pendingWeb.push(message);return}try{f.contentWindow.postMessage(message,BRIDGE_ORIGIN)}catch(_){pendingWeb.push(message)}}
function send(message){if(Platform.OS==='web'){installWebBridge();sendWeb(message)}else if(ready)DeviceEventEmitter.emit(EVENT,message);else pendingNative.push(message)}
export function setNativeDesklingReady(value){ready=!!value;if(ready)pendingNative.splice(0).forEach(m=>DeviceEventEmitter.emit(EVENT,m))}
export function reactDeskling(value){const trigger=String(value||'').trim().toLowerCase();if(VALID.has(trigger))send({type:'react',trigger})}
export function sayDeskling(value){const text=String(value||'').trim();if(text)send({type:'say',text})}
export function setDesklingIdleEnabled(enabled){send({type:'idle',enabled:!!enabled})}
export function setDesklingCharacter(character){send({type:'character',character:String(character||'milo')})}
export function noteDesklingActivity(){send({type:'activity'})}
export function hideDeskling(){send({type:'visibility',visible:false})}
export function showDeskling(){send({type:'visibility',visible:true})}
export function installDesklingEmbed(){if(Platform.OS==='web')installWebBridge()}

export function setDesklingSleeping(sleeping){send({type:'sleep',sleeping:!!sleeping})}
