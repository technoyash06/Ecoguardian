import { DeviceEventEmitter, Platform } from 'react-native';

const DESKLING_SCRIPT_URL = 'https://deskling.app/embed.js';
const DESKLING_SCRIPT_ID = 'ecoguardian-deskling-script';
const RESTORE_BUTTON_ID = 'ecoguardian-deskling-restore';
const NATIVE_EVENT = 'ecoguardian-deskling-react';
const NATIVE_HIDE_EVENT = 'ecoguardian-deskling-hide';
const NATIVE_SHOW_EVENT = 'ecoguardian-deskling-show';
const NATIVE_CHARACTER_EVENT = 'ecoguardian-deskling-character';
const VALID_REACTIONS = new Set(['greet', 'cart', 'deal', 'stock', 'delivery']);
let nativeWidgetReady = false;
let webReadyTimer = null;
const pendingNativeReactions = [];
const pendingWebReactions = [];

function getDesklingApi() {
  if (typeof window === 'undefined') return null;
  const api = window.deskling;
  return api && typeof api.react === 'function' ? api : null;
}

function flushWebReactions() {
  const api = getDesklingApi();
  if (!api) return false;
  while (pendingWebReactions.length) {
    const reaction = pendingWebReactions.shift();
    try {
      api.react(reaction);
    } catch (_) {
      pendingWebReactions.unshift(reaction);
      return false;
    }
  }
  return true;
}

function watchForDeskling() {
  if (typeof window === 'undefined' || webReadyTimer !== null) return;
  let attempts = 0;
  webReadyTimer = window.setInterval(() => {
    attempts += 1;
    if (flushWebReactions() || attempts >= 300) {
      window.clearInterval(webReadyTimer);
      webReadyTimer = null;
    }
  }, 100);
}

function addRestoreButton() {
  if (typeof document === 'undefined' || document.getElementById(RESTORE_BUTTON_ID)) return;
  const button = document.createElement('button');
  button.id = RESTORE_BUTTON_ID;
  button.type = 'button';
  button.textContent = 'Bring Milo Back';
  button.setAttribute('aria-label', 'Bring Milo Back');
  Object.assign(button.style, {
    position: 'fixed',
    right: '16px',
    bottom: '172px',
    zIndex: '2147483647',
    border: '1px solid rgba(80, 90, 100, .22)',
    borderRadius: '6px',
    padding: '5px 9px',
    background: 'rgba(255, 255, 255, .96)',
    color: '#68717a',
    fontFamily: 'Arial, Helvetica, sans-serif',
    fontSize: '13px',
    fontWeight: '400',
    lineHeight: '1.25',
    cursor: 'pointer',
    boxShadow: '0 1px 4px rgba(0, 0, 0, .12)',
  });
  button.addEventListener('click', () => {
    try {
      window.sessionStorage.removeItem('deskling-hidden');
    } catch (_) {}
    window.location.reload();
  });
  (document.body || document.documentElement).appendChild(button);
}

function addDesklingScript(character = 'milo') {
  if (typeof document === 'undefined') return null;
  let script = document.getElementById(DESKLING_SCRIPT_ID);
  if (script) {
    watchForDeskling();
    return script;
  }

  script = document.createElement('script');
  script.id = DESKLING_SCRIPT_ID;
  script.src = DESKLING_SCRIPT_URL;
  script.async = true;
  script.setAttribute('data-character', character);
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
  script.addEventListener('load', watchForDeskling, { once: true });
  script.addEventListener('error', () => {
    console.warn('EcoGuardian could not load the Deskling companion script.');
  }, { once: true });
  (document.body || document.documentElement).appendChild(script);
  watchForDeskling();
  return script;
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

  if (getDesklingApi()) {
    try {
      window.deskling.react(trigger);
      return;
    } catch (_) {}
  }
  pendingWebReactions.push(trigger);
  addDesklingScript();
}

export function hideDeskling() {
  if (Platform.OS !== 'web') {
    DeviceEventEmitter.emit(NATIVE_HIDE_EVENT);
    return;
  }
  const api = getDesklingApi();
  if (api && typeof api.hide === 'function') {
    try { api.hide(); } catch (_) {}
  }
}

export function showDeskling() {
  if (Platform.OS !== 'web') {
    DeviceEventEmitter.emit(NATIVE_SHOW_EVENT);
    return;
  }
  if (typeof window !== 'undefined') {
    try { window.sessionStorage.removeItem('deskling-hidden'); } catch (_) {}
    window.location.reload();
  }
}

export function setDesklingCharacter(character) {
  const value = String(character || '').trim().toLowerCase();
  if (!/^[a-z0-9_-]{1,40}$/.test(value)) return;
  if (Platform.OS !== 'web') {
    DeviceEventEmitter.emit(NATIVE_CHARACTER_EVENT, value);
    return;
  }
  const script = typeof document !== 'undefined' ? document.getElementById(DESKLING_SCRIPT_ID) : null;
  if (!script) return;
  script.setAttribute('data-character', value);
  script.remove();
  addDesklingScript();
}

export function installDesklingEmbed() {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') return;
  addRestoreButton();
  addDesklingScript();
}
