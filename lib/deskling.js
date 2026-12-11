import { DeviceEventEmitter, Platform } from 'react-native';

const BRIDGE_URL = 'https://ecoguardiann.vercel.app/';
const BRIDGE_ORIGIN = 'https://ecoguardiann.vercel.app';
const BRIDGE_FRAME_ID = 'ecoguardian-deskling-bridge';
const NATIVE_EVENT = 'ecoguardian-deskling-react';
const VALID_REACTIONS = new Set(['greet', 'cart', 'deal', 'stock', 'delivery']);
let nativeWidgetReady = false;
let webBridgeFrame = null;
let webBridgeReady = false;
let webBridgeListenerInstalled = false;
const pendingNativeReactions = [];
const pendingWebReactions = [];

function sendWebReaction(trigger) {
  const frame = webBridgeFrame || (typeof document !== 'undefined' ? document.getElementById(BRIDGE_FRAME_ID) : null);
  webBridgeFrame = frame;
  if (!frame?.contentWindow || !webBridgeReady) {
    pendingWebReactions.push(trigger);
    return;
  }
  try {
    frame.contentWindow.postMessage({ type: 'react', trigger }, BRIDGE_ORIGIN);
  } catch (_) {
    pendingWebReactions.push(trigger);
  }
}

function installWebBridge() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  if (!webBridgeListenerInstalled) {
    window.addEventListener('message', (event) => {
      const frame = webBridgeFrame || document.getElementById(BRIDGE_FRAME_ID);
      if (event.origin !== BRIDGE_ORIGIN || event.source !== frame?.contentWindow) return;
      if (event.data?.type !== 'deskling-loaded') return;
      webBridgeFrame = frame;
      webBridgeReady = true;
      while (pendingWebReactions.length) sendWebReaction(pendingWebReactions.shift());
    });
    webBridgeListenerInstalled = true;
  }

  const existing = document.getElementById(BRIDGE_FRAME_ID);
  if (existing) {
    webBridgeFrame = existing;
    return existing;
  }

  const frame = document.createElement('iframe');
  frame.id = BRIDGE_FRAME_ID;
  frame.title = 'EcoGuardian Deskling wildlife helper';
  frame.setAttribute('aria-label', 'Milo wildlife helper');
  frame.setAttribute('allow', 'autoplay');
  frame.setAttribute('loading', 'eager');
  frame.src = BRIDGE_URL;
  Object.assign(frame.style, {
    position: 'fixed',
    right: '0',
    bottom: '64px',
    width: '260px',
    height: '180px',
    border: '0',
    background: 'transparent',
    overflow: 'hidden',
    zIndex: '2147483647',
    pointerEvents: 'auto',
  });
  webBridgeFrame = frame;
  (document.body || document.documentElement).appendChild(frame);
  return frame;
}

export function setNativeDesklingReady(ready) {
  nativeWidgetReady = !!ready;
  if (!nativeWidgetReady) return;
  pendingNativeReactions.splice(0).forEach((reaction) => {
    DeviceEventEmitter.emit(NATIVE_EVENT, reaction);
  });
}

export function reactDeskling(reaction) {
  const trigger = String(reaction || '').trim().toLowerCase();
  if (!VALID_REACTIONS.has(trigger)) return;

  if (Platform.OS !== 'web') {
    if (nativeWidgetReady) DeviceEventEmitter.emit(NATIVE_EVENT, trigger);
    else pendingNativeReactions.push(trigger);
    return;
  }

  sendWebReaction(trigger);
}

export function installDesklingEmbed() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  installWebBridge();
}
