import { DeviceEventEmitter, Platform } from 'react-native';

const BRIDGE_URL = 'https://ecoguardiann.vercel.app/';
const BRIDGE_ORIGIN = 'https://ecoguardiann.vercel.app';
const FRAME_ID = 'ecoguardian-deskling-bridge';
const EVENT = 'ecoguardian-deskling-message';
const VALID = new Set(['greet', 'cart', 'deal', 'stock', 'delivery']);

let ready = false;
let frame = null;
let bridgeReady = false;
let listenerInstalled = false;
let dragStart = null;
const pendingNative = [];
const pendingWeb = [];

function installWebBridge() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;

  if (!listenerInstalled) {
    window.addEventListener('message', (event) => {
      const current = frame || document.getElementById(FRAME_ID);
      if (event.origin !== BRIDGE_ORIGIN || event.source !== current?.contentWindow) return;

      if (event.data?.type === 'deskling-loaded') {
        frame = current;
        bridgeReady = true;
        while (pendingWeb.length) sendWeb(pendingWeb.shift());
      }

      if (event.data?.type === 'deskling-drag' && current) {
        const message = event.data;
        if (message.phase === 'start') {
          const rect = current.getBoundingClientRect();
          dragStart = { left: rect.left, top: rect.top };
          current.style.animation = 'none';
          current.style.right = 'auto';
          current.style.bottom = 'auto';
          current.style.left = dragStart.left + 'px';
          current.style.top = dragStart.top + 'px';
        } else if (message.phase === 'move' && dragStart) {
          const left = Math.max(0, Math.min(window.innerWidth - current.offsetWidth, dragStart.left + (Number(message.dx) || 0)));
          const top = Math.max(0, Math.min(window.innerHeight - current.offsetHeight, dragStart.top + (Number(message.dy) || 0)));
          current.style.left = left + 'px';
          current.style.top = top + 'px';
        } else if (message.phase === 'end') {
          dragStart = null;
        }
      }
    });
    listenerInstalled = true;
  }

  frame = document.getElementById(FRAME_ID);
  if (frame) return frame;

  if (!document.getElementById('ecoguardian-deskling-motion')) {
    const style = document.createElement('style');
    style.id = 'ecoguardian-deskling-motion';
    style.textContent = '@keyframes ecoguardian-deskling-stroll { from { transform: translateX(0); } to { transform: translateX(calc(-100vw + 260px)); } }';
    document.head.appendChild(style);
  }

  frame = document.createElement('iframe');
  frame.id = FRAME_ID;
  frame.title = 'EcoGuardian Deskling wildlife helper';
  frame.src = BRIDGE_URL;
  frame.setAttribute('loading', 'eager');
  Object.assign(frame.style, {
    position: 'fixed',
    right: '0',
    bottom: '24px',
    width: '260px',
    height: '180px',
    border: '0',
    background: 'transparent',
    overflow: 'hidden',
    zIndex: '2147483647',
    animation: 'ecoguardian-deskling-stroll 26s ease-in-out infinite alternate',
    willChange: 'transform',
  });
  (document.body || document.documentElement).appendChild(frame);
  return frame;
}

function sendWeb(message) {
  const current = frame || document.getElementById(FRAME_ID);
  frame = current;
  if (current && message?.type === 'sleep') {
    current.style.animation = message.sleeping ? 'none' : 'ecoguardian-deskling-stroll 26s ease-in-out infinite alternate';
  }
  if (!current?.contentWindow || !bridgeReady) {
    pendingWeb.push(message);
    return;
  }
  current.contentWindow.postMessage(message, BRIDGE_ORIGIN);
}

function send(message) {
  if (Platform.OS === 'web') {
    installWebBridge();
    sendWeb(message);
  } else if (ready) {
    DeviceEventEmitter.emit(EVENT, message);
  } else {
    pendingNative.push(message);
  }
}

export function setNativeDesklingReady(value) {
  ready = !!value;
  if (ready) pendingNative.splice(0).forEach((message) => DeviceEventEmitter.emit(EVENT, message));
}
export function reactDeskling(value) {
  const trigger = String(value || '').trim().toLowerCase();
  if (VALID.has(trigger)) send({ type: 'react', trigger });
}
export function sayDeskling(value) {
  const text = String(value || '').trim();
  if (text) send({ type: 'say', text });
}
export function setDesklingIdleEnabled(enabled) { send({ type: 'idle', enabled: !!enabled }); }
export function setDesklingCharacter(character) {
  const key = String(character || 'deskling').trim().toLowerCase();
  const mapped = ({ deskling: 'milo', milo: 'milo', pip: 'penguin', penguin: 'penguin', nora: 'bunny', bunny: 'bunny', bolt: 'antenna', antenna: 'antenna', kai: 'ghost', ghost: 'ghost' })[key];
  if (!mapped) return;
  if (Platform.OS === 'web') {
    send({ type: 'character', character: mapped });
  } else {
    DeviceEventEmitter.emit('ecoguardian-deskling-character', mapped);
  }
}
export function noteDesklingActivity() { send({ type: 'activity' }); }
export function hideDeskling() { send({ type: 'visibility', visible: false }); }
export function showDeskling() { send({ type: 'visibility', visible: true }); }
export function installDesklingEmbed() { if (Platform.OS === 'web') installWebBridge(); }
export function setDesklingSleeping(sleeping) { send({ type: 'sleep', sleeping: !!sleeping }); }
