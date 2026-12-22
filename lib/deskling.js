import { DeviceEventEmitter, Platform } from 'react-native';

const BRIDGE_URL = 'https://ecoguardiann.vercel.app/deskling-widget/index.html';
const FRAME_ID = 'ecoguardian-deskling-bridge';
const EVENT = 'ecoguardian-deskling-message';
const VALID = new Set(['greet', 'cart', 'deal', 'stock', 'delivery']);
const CHARACTERS = new Set(['milo', 'penguin', 'bunny', 'antenna', 'ghost']);
const CHARACTER_MAP = Object.freeze({
  deskling: 'milo',
  milo: 'milo',
  pip: 'penguin',
  penguin: 'penguin',
  nora: 'bunny',
  bunny: 'bunny',
  bolt: 'antenna',
  antenna: 'antenna',
  kai: 'ghost',
  ghost: 'ghost',
});

let ready = false;
let frame = null;
let bridgeReady = false;
let listenerInstalled = false;
let dragStart = null;
let selectedCharacter = 'milo';
let currentSleeping = false;
let idleEnabled = true;
const pendingNative = [];
const pendingWeb = [];

function bridgeUrl(character = selectedCharacter) {
  const url = new URL(BRIDGE_URL, window.location.href);
  url.searchParams.set('character', character);
  url.searchParams.set('v', '1.8.20');
  return url;
}

function bridgeOrigin() {
  return bridgeUrl().origin;
}

function installWebBridge() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;

  if (!listenerInstalled) {
    window.addEventListener('message', (event) => {
      const current = frame || document.getElementById(FRAME_ID);
      if (!current || event.source !== current.contentWindow || event.origin !== bridgeOrigin()) return;

      const message = event.data;
      if (!message || typeof message !== 'object' || typeof message.type !== 'string') return;

      if (message.type === 'deskling-sleep-state' && typeof message.sleeping === 'boolean') {
        currentSleeping = message.sleeping;
        current.style.animation = currentSleeping
          ? 'none'
          : 'ecoguardian-deskling-stroll 26s ease-in-out infinite alternate';
      }

      if (message.type === 'deskling-loaded') {
        frame = current;
        bridgeReady = true;
        while (pendingWeb.length) sendWeb(pendingWeb.shift());
        const targetOrigin = bridgeOrigin();
        current.contentWindow.postMessage({ type: 'character', character: selectedCharacter }, targetOrigin);
        current.contentWindow.postMessage({ type: 'sleep', sleeping: currentSleeping }, targetOrigin);
        current.contentWindow.postMessage({ type: 'idle', enabled: idleEnabled }, targetOrigin);
        current.style.animation = currentSleeping
          ? 'none'
          : 'ecoguardian-deskling-stroll 26s ease-in-out infinite alternate';
      }

      if (message.type === 'deskling-drag') {
        if (!['start', 'move', 'end'].includes(message.phase)) return;
        if (message.phase === 'start') {
          const rect = current.getBoundingClientRect();
          dragStart = { left: rect.left, top: rect.top };
          current.style.animation = 'none';
          current.style.transition = 'none';
          current.style.willChange = 'left, top';
          current.style.right = 'auto';
          current.style.bottom = 'auto';
          current.style.left = dragStart.left + 'px';
          current.style.top = dragStart.top + 'px';
        } else if (message.phase === 'move' && dragStart) {
          if (!Number.isFinite(message.dx) || !Number.isFinite(message.dy)) return;
          const left = Math.max(0, Math.min(window.innerWidth - current.offsetWidth, dragStart.left + message.dx));
          const top = Math.max(0, Math.min(window.innerHeight - current.offsetHeight, dragStart.top + message.dy));
          current.style.left = Math.round(left) + 'px';
          current.style.top = Math.round(top) + 'px';
        } else if (message.phase === 'end') {
          dragStart = null;
          current.style.willChange = 'transform';
          current.style.animation = currentSleeping
            ? 'none'
            : 'ecoguardian-deskling-stroll 26s ease-in-out infinite alternate';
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
    style.textContent = '@keyframes ecoguardian-deskling-stroll { from { transform: translateX(0); } to { transform: translateX(min(0px, calc(320px - 100vw))); } }';
    document.head.appendChild(style);
  }

  frame = document.createElement('iframe');
  frame.id = FRAME_ID;
  frame.title = 'EcoGuardian Deskling wildlife helper';
  bridgeReady = false;
  frame.src = bridgeUrl().href;
  frame.setAttribute('loading', 'eager');
  Object.assign(frame.style, {
    position: 'fixed',
    right: '0',
    bottom: '24px',
    width: '320px',
    height: '250px',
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
  if (current && message?.type === 'character') {
    const character = String(message.character || 'milo').toLowerCase();
    if (!CHARACTERS.has(character)) return;
    selectedCharacter = character;
    if (current.contentWindow && bridgeReady) {
      current.contentWindow.postMessage({ type: 'character', character }, bridgeOrigin());
    }
    return;
  }
  if (current && message?.type === 'sleep') {
    currentSleeping = !!message.sleeping;
    current.style.animation = message.sleeping ? 'none' : 'ecoguardian-deskling-stroll 26s ease-in-out infinite alternate';
  }
  if (current && message?.type === 'idle') idleEnabled = !!message.enabled;
  if (!current?.contentWindow || !bridgeReady) {
    pendingWeb.push(message);
    return;
  }
  current.contentWindow.postMessage(message, bridgeOrigin());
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
  const key = String(character || '').trim().toLowerCase();
  const mapped = CHARACTER_MAP[key];
  if (!mapped || !CHARACTERS.has(mapped)) return;
  selectedCharacter = mapped;
  send({ type: 'character', character: mapped });
}
export function noteDesklingActivity() { send({ type: 'activity' }); }
export function hideDeskling() { send({ type: 'visibility', visible: false }); }
export function showDeskling() { send({ type: 'visibility', visible: true }); }
export function installDesklingEmbed() { if (Platform.OS === 'web') installWebBridge(); }
export function setDesklingSleeping(sleeping) { send({ type: 'sleep', sleeping: !!sleeping }); }
