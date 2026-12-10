import { DeviceEventEmitter, Platform } from 'react-native';

const SCRIPT_ID = 'ecoguardian-deskling-embed';
const WEB_PENDING_KEY = '__ecoguardianDesklingPendingReactions';
const NATIVE_EVENT = 'ecoguardian-deskling-react';
const VALID_REACTIONS = new Set(['greet', 'cart', 'deal', 'stock', 'delivery']);
let nativeWidgetReady = false;
const pendingNativeReactions = [];

function getDeskling() {
  if (typeof window === 'undefined') return null;
  return window.deskling || null;
}

function flushWebReactions(attempt = 0) {
  if (typeof window === 'undefined') return;
  const api = getDeskling();
  const pending = Array.isArray(window[WEB_PENDING_KEY]) ? window[WEB_PENDING_KEY] : [];
  if (typeof api?.react !== 'function') {
    if (pending.length && attempt < 20) window.setTimeout(() => flushWebReactions(attempt + 1), 150);
    return;
  }
  window[WEB_PENDING_KEY] = [];
  pending.forEach((reaction) => {
    try { api.react(reaction); } catch (_) { /* A Deskling issue must not interrupt EcoGuardian. */ }
  });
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

  if (typeof window === 'undefined') return;
  const api = getDeskling();
  if (typeof api?.react === 'function') {
    try { api.react(trigger); return; } catch (_) { /* Queue and retry after the embed is ready. */ }
  }
  const pending = Array.isArray(window[WEB_PENDING_KEY]) ? window[WEB_PENDING_KEY] : [];
  pending.push(trigger);
  window[WEB_PENDING_KEY] = pending;
  flushWebReactions();
}

export function installDesklingEmbed() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const existingScript = document.getElementById(SCRIPT_ID);
  if (existingScript) {
    flushWebReactions();
    return;
  }

  const script = document.createElement('script');
  script.id = SCRIPT_ID;
  script.src = 'https://deskling.app/embed.js';
  script.async = true;
  script.setAttribute('data-character', 'milo');
  script.setAttribute('data-body', '#1f8a4c');
  script.setAttribute('data-primary', '#1f8a4c');
  script.setAttribute('data-accent', '#f28c28');
  script.setAttribute('data-size', 'sm');
  script.setAttribute('data-position', 'bottom-right');
  script.setAttribute('data-say-greet', "Welcome to EcoGuardian. Let's help wildlife.");
  script.setAttribute('data-say-cart', 'Your wildlife report was submitted. Thank you for taking action!');
  script.setAttribute('data-say-deal', 'Thanks for offering to help. Please check the report and follow its directions.');
  script.setAttribute('data-say-stock', 'The rescue report has a new update. Open Rescue to see its latest status.');
  script.setAttribute('data-say-delivery', 'Trusted local help is ready. Find rescue groups, vets, and wildlife responders in your city.');
  script.addEventListener('load', () => flushWebReactions());
  (document.head || document.body).appendChild(script);
}
