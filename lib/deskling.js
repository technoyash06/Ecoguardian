import { DeviceEventEmitter, Platform } from 'react-native';

const SCRIPT_ID = 'ecoguardian-deskling-embed';
const PENDING_KEY = '__ecoguardianDesklingPending';

function getDesklingApi() {
  if (typeof window === 'undefined') return null;
  return window.deskling || null;
}

export function sayDeskling(message) {
  const text = String(message);
  if (Platform.OS !== 'web') {
    DeviceEventEmitter.emit('ecoguardian-deskling-say', text);
    return;
  }
  if (typeof window === 'undefined') return;
  const api = getDesklingApi();
  if (typeof api?.say === 'function') {
    try { api.say(text); return; } catch (_) { /* Queue until the widget is ready. */ }
  }
  const pending = Array.isArray(window[PENDING_KEY]) ? window[PENDING_KEY] : [];
  pending.push(text);
  window[PENDING_KEY] = pending;
}

function flushPendingMessages(attempt = 0) {
  const api = getDesklingApi();
  const pending = typeof window !== 'undefined' && Array.isArray(window[PENDING_KEY]) ? window[PENDING_KEY] : [];
  if (typeof api?.say !== 'function') {
    if (pending.length && attempt < 20) window.setTimeout(() => flushPendingMessages(attempt + 1), 150);
    return;
  }
  window[PENDING_KEY] = [];
  pending.forEach((message) => {
    try { api.say(message); } catch (_) { /* A widget failure should not interrupt EcoGuardian. */ }
  });
}

export function installDesklingEmbed() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  if (document.getElementById(SCRIPT_ID)) {
    flushPendingMessages();
    return;
  }

  const script = document.createElement('script');
  script.id = SCRIPT_ID;
  script.src = 'https://deskling.app/embed.js';
  script.async = true;
  script.setAttribute('data-character', 'milo');
  script.setAttribute('data-body', '#1f8a4c');
  script.setAttribute('data-primary', '#1f8a4c');
  script.setAttribute('data-accent', '#e6b94a');
  script.setAttribute('data-size', 'sm');
  script.setAttribute('data-position', 'bottom-right');
  script.setAttribute('data-say-greet', 'Welcome to EcoGuardian lets help wildlife.');
  script.setAttribute('data-say-cart', 'Your wildlife pledge has been added. Thank you for taking action!');
  script.setAttribute('data-say-deal', 'Discover a wildlife conservation activity near you!');
  script.setAttribute('data-say-stock', 'New wildlife facts and learning resources are now available.');
  script.setAttribute('data-say-delivery', "Your conservation mission is ready. Let's make a difference!");
  // Keep these configured Deskling lines in the embed. Use the documented say() API for EcoGuardian-only events.
  script.addEventListener('load', () => flushPendingMessages());
  (document.head || document.body).appendChild(script);
}
