import { Platform } from 'react-native';

const SCRIPT_ID = 'ecoguardian-deskling-embed';
const PENDING_KEY = '__ecoguardianDesklingPending';

function getDesklingApi() {
  if (typeof window === 'undefined') return null;
  return window.deskling || null;
}

export function sayDeskling(message) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const api = getDesklingApi();
  if (typeof api?.say === 'function') {
    try { api.say(String(message)); return; } catch (_) { /* Queue until the widget is ready. */ }
  }
  const pending = Array.isArray(window[PENDING_KEY]) ? window[PENDING_KEY] : [];
  pending.push(String(message));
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
  // Keep Deskling's data-say attributes untouched. EcoGuardian uses the documented say() API for app-specific moments.
  script.addEventListener('load', () => flushPendingMessages());
  (document.head || document.body).appendChild(script);
}
