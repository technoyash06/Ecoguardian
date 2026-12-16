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
let motionObserver = null;
let motionFrame = null;
let motionHandle = null;
let motionTimer = null;
let motionRaf = null;
let motionBreaks = 0;
let motionDirection = -1;
let lastAppActivity = Date.now();
let motionDragging = false;
let motionEnabled = true;
let bubbleNode = null;
let bubbleTimer = null;
let sleepBadge = null;
// Build trigger: rerun platform packaging against the corrected local Deskling animation.
function setWebSleeping(isSleeping) {
  if (typeof document === 'undefined' || !motionFrame) return;
  if (!sleepBadge) {
    sleepBadge = document.createElement('div');
    Object.assign(sleepBadge.style, {
      position: 'fixed', zIndex: '2147483647', padding: '4px 9px',
      borderRadius: '12px', background: 'rgba(255,255,255,.94)',
      color: '#183D2D', font: '800 14px/1.2 system-ui,sans-serif',
      boxShadow: '0 2px 8px rgba(0,0,0,.13)', pointerEvents: 'none',
      opacity: '0', transition: 'opacity .2s ease'
    });
    sleepBadge.textContent = 'Z z z';
    document.body.appendChild(sleepBadge);
  }
  const rect = motionFrame.getBoundingClientRect();
  sleepBadge.style.left = Math.max(8, Math.min(window.innerWidth - 70, rect.left + rect.width - 48)) + 'px';
  sleepBadge.style.top = Math.max(8, rect.top - 24) + 'px';
  sleepBadge.style.opacity = isSleeping ? '1' : '0';
  setWebPose(isSleeping ? 'sleeping' : 'idle');
  if (isSleeping) showWebBubble('Deskling is taking a little nap. Z z z…');
}

const RANDOM_MILO_MESSAGES = [
  'Hey. Still working?',
  'Remember to stretch a little!',
  'A sip of water, maybe?',
  'You’re doing great. Keep going!',
  'Relax your shoulders for a moment.',
  'Just checking in. How’s it going?'
];

function showWebBubble(message) {
  if (typeof document === 'undefined' || !motionFrame) return;
  if (!bubbleNode) {
    bubbleNode = document.createElement('div');
    Object.assign(bubbleNode.style, {
      position: 'fixed', zIndex: '2147483647', maxWidth: '210px',
      padding: '9px 12px', borderRadius: '14px', border: '1px solid #DCE3DA',
      background: 'rgba(255,255,255,.98)', color: '#183D2D',
      font: '600 13px/1.35 system-ui,sans-serif', boxShadow: '0 3px 14px rgba(0,0,0,.16)',
      pointerEvents: 'none', opacity: '0', transition: 'opacity .18s ease'
    });
    document.body.appendChild(bubbleNode);
  }
  bubbleNode.textContent = String(message || '');
  const rect = motionFrame.getBoundingClientRect();
  bubbleNode.style.left = Math.max(8, Math.min(window.innerWidth - 220, rect.left + rect.width / 2 - 105)) + 'px';
  bubbleNode.style.top = Math.max(8, rect.top - 58) + 'px';
  bubbleNode.style.opacity = '1';
  if (bubbleTimer !== null) window.clearTimeout(bubbleTimer);
  bubbleTimer = window.setTimeout(() => {
    if (bubbleNode) bubbleNode.style.opacity = '0';
    bubbleTimer = null;
  }, 5200);
}


function updateMoveHandle() {
  if (!motionFrame || !motionHandle) return;
  const rect = motionFrame.getBoundingClientRect();
  motionHandle.style.left = Math.max(4, rect.left) + 'px';
  motionHandle.style.bottom = Math.max(68, window.innerHeight - rect.top + 4) + 'px';
}

function discoverDesklingFrame() {
  if (!document.body) return null;
  let mascot = document.getElementById('ecoguardian-local-deskling');
  if (mascot) return mascot;
  const style = document.createElement('style');
  style.id = 'ecoguardian-local-deskling-style';
  style.textContent = `
    #ecoguardian-local-deskling{position:fixed!important;width:150px;height:158px;z-index:2147483645;overflow:visible;pointer-events:auto}
    #ecoguardian-local-deskling .deskling-body{position:absolute;left:39px;bottom:28px;width:72px;height:91px;border-radius:48% 52% 45% 45%;background:linear-gradient(145deg,#55a875,#287b4b 78%);box-shadow:inset -7px -5px 0 rgba(139,68,31,.09),inset 5px 4px 0 rgba(255,207,143,.2);transform-origin:50% 85%}
    #ecoguardian-local-deskling .deskling-eye{position:absolute;left:54px;bottom:87px;width:8px;height:13px;border-radius:60%;background:#302b2a}
    #ecoguardian-local-deskling .deskling-eye:after{content:'';position:absolute;right:1px;top:2px;width:2px;height:3px;border-radius:50%;background:#fff}
    #ecoguardian-local-deskling .deskling-blush{position:absolute;left:47px;bottom:71px;width:11px;height:6px;border-radius:50%;background:#f39a83}
    #ecoguardian-local-deskling .deskling-smile{position:absolute;left:57px;bottom:68px;width:8px;height:5px;border-bottom:2px solid #7d422e;border-radius:0 0 9px 9px}
    #ecoguardian-local-deskling .deskling-stem{position:absolute;left:74px;bottom:119px;width:3px;height:15px;background:#668f66;border-radius:3px}
    #ecoguardian-local-deskling .deskling-leaf{position:absolute;left:66px;bottom:130px;width:17px;height:9px;border-radius:100% 0 100% 0;background:#78b58a;transform:rotate(25deg)}
    #ecoguardian-local-deskling .deskling-leaf.b{left:80px;bottom:132px;width:13px;height:8px;background:#5f9e78;transform:rotate(65deg) scaleX(-1)}
    #ecoguardian-local-deskling .deskling-limb{position:absolute;width:12px;height:22px;border-radius:7px;background:#398957;transform-origin:50% 0}
    #ecoguardian-local-deskling .deskling-leg.l{left:57px;bottom:19px}#ecoguardian-local-deskling .deskling-leg.r{left:83px;bottom:19px}
    #ecoguardian-local-deskling .deskling-foot{position:absolute;bottom:13px;width:18px;height:8px;border-radius:50%;background:#267447}
    #ecoguardian-local-deskling .deskling-foot.l{left:51px}#ecoguardian-local-deskling .deskling-foot.r{left:81px}
    #ecoguardian-local-deskling .deskling-arm{top:82px;width:9px;height:25px;background:#4b9b68}
    #ecoguardian-local-deskling .deskling-arm.l{left:37px;transform:rotate(18deg)}#ecoguardian-local-deskling .deskling-arm.r{left:106px;transform:rotate(-18deg)}
    #ecoguardian-local-deskling .deskling-shadow{position:absolute;left:40px;bottom:7px;width:70px;height:10px;border-radius:50%;background:rgba(37,74,48,.18)}
    #ecoguardian-local-deskling.walking{animation:desklingBodyBob .46s ease-in-out infinite}
    #ecoguardian-local-deskling.walking .deskling-leg.l{animation:desklingLegL .46s ease-in-out infinite}
    #ecoguardian-local-deskling.walking .deskling-leg.r{animation:desklingLegR .46s ease-in-out infinite}
    #ecoguardian-local-deskling.walking .deskling-foot.l{animation:desklingFootL .46s ease-in-out infinite}
    #ecoguardian-local-deskling.walking .deskling-foot.r{animation:desklingFootR .46s ease-in-out infinite}
    #ecoguardian-local-deskling.walking .deskling-arm.l{animation:desklingArmL .46s ease-in-out infinite}
    #ecoguardian-local-deskling.walking .deskling-arm.r{animation:desklingArmR .46s ease-in-out infinite}
    @keyframes desklingBodyBob{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-6px) rotate(2deg)}}
    @keyframes desklingLegL{0%,100%{transform:rotate(28deg)}50%{transform:rotate(-28deg) translateY(2px)}}
    @keyframes desklingLegR{0%,100%{transform:rotate(-28deg) translateY(2px)}50%{transform:rotate(28deg)}}
    @keyframes desklingFootL{0%,100%{transform:translate(0,0)}50%{transform:translate(5px,-5px)}}
    @keyframes desklingFootR{0%,100%{transform:translate(0,-5px)}50%{transform:translate(-5px,0)}}
    @keyframes desklingArmL{0%,100%{transform:rotate(-20deg)}50%{transform:rotate(28deg)}}
    @keyframes desklingArmR{0%,100%{transform:rotate(28deg)}50%{transform:rotate(-20deg)}}
    #ecoguardian-local-deskling.sleeping{animation:none;transform:rotate(78deg) translate(20px,18px)}
    #ecoguardian-local-deskling.sleeping .deskling-body{transform:scaleX(1.18) scaleY(.82)}
    #ecoguardian-local-deskling.sleeping .deskling-limb,#ecoguardian-local-deskling.sleeping .deskling-foot{animation:none;transform:rotate(0)}
    #ecoguardian-local-deskling.sleeping .deskling-eye{bottom:92px;width:11px;height:3px;background:transparent;border-bottom:2px solid #302b2a;border-radius:0 0 8px 8px}
    #ecoguardian-local-deskling.sleeping .deskling-eye:after,#ecoguardian-local-deskling.sleeping .deskling-smile{display:none}
    #ecoguardian-local-deskling .deskling-zzz{position:absolute;left:112px;top:10px;color:#547c67;font:bold 18px Arial,sans-serif;opacity:0;pointer-events:none}
    #ecoguardian-local-deskling.sleeping .deskling-zzz{animation:desklingZzz 1.7s ease-in-out infinite}
    @keyframes desklingZzz{0%{opacity:0;transform:translate(0,8px) scale(.8)}35%,75%{opacity:1}100%{opacity:0;transform:translate(10px,-18px) scale(1.1)}}
  `;
  if (!document.getElementById(style.id)) document.head.appendChild(style);
  mascot = document.createElement('div');
  mascot.id = 'ecoguardian-local-deskling';
  mascot.setAttribute('aria-label','Deskling desktop companion');
  mascot.innerHTML = '<div class="deskling-stem"></div><div class="deskling-leaf"></div><div class="deskling-leaf b"></div><div class="deskling-body"></div><div class="deskling-eye"></div><div class="deskling-blush"></div><div class="deskling-smile"></div><div class="deskling-limb deskling-leg l"></div><div class="deskling-limb deskling-leg r"></div><div class="deskling-foot l"></div><div class="deskling-foot r"></div><div class="deskling-limb deskling-arm l"></div><div class="deskling-limb deskling-arm r"></div><div class="deskling-shadow"></div><div class="deskling-zzz">Z z z</div>';
  document.body.appendChild(mascot);
  return mascot;
}

function setWebPose(pose) {
  if (!motionFrame) return;
  motionFrame.classList.remove('walking','sleeping');
  if (pose === 'walking' || pose === 'sleeping') motionFrame.classList.add(pose);
}

function installMoveHandle(frame) {
  if (motionHandle) return;
  const handle = document.createElement('button');
  handle.type = 'button';
  handle.textContent = '⋮⋮';
  handle.setAttribute('aria-label', 'Drag Deskling within EcoGuardian');
  handle.title = 'Drag Deskling';
  Object.assign(handle.style, {
    position: 'fixed', width: '26px', height: '18px', padding: '0', zIndex: '2147483646',
    border: '1px solid rgba(24,61,45,.25)', borderRadius: '7px', background: 'rgba(255,255,255,.88)',
    color: '#183D2D', font: 'bold 12px/16px system-ui,sans-serif', cursor: 'grab', textAlign: 'center',
    touchAction: 'none', userSelect: 'none', boxShadow: '0 1px 4px rgba(0,0,0,.12)',
  });
  let offset = 0;
  handle.addEventListener('pointerdown', (event) => {
    event.preventDefault(); event.stopPropagation();
    motionDragging = true; lastAppActivity = Date.now();
    const rect = frame.getBoundingClientRect(); offset = event.clientX - rect.left;
    frame.style.transition = 'none'; handle.style.cursor = 'grabbing';
    try { handle.setPointerCapture(event.pointerId); } catch (_) {}
  });
  handle.addEventListener('pointermove', (event) => {
    if (!motionDragging) return;
    const max = Math.max(0, window.innerWidth - frame.getBoundingClientRect().width);
    const x = Math.max(0, Math.min(max, event.clientX - offset));
    frame.style.left = x + 'px'; frame.style.right = 'auto'; updateMoveHandle();
  });
  const finishDrag = () => {
    if (!motionDragging) return;
    motionDragging = false; handle.style.cursor = 'grab';
    const rect = frame.getBoundingClientRect(); motionDirection = rect.left < window.innerWidth / 2 ? 1 : -1;
    try { window.localStorage.setItem('ecoguardian-deskling-x', String(Math.round(rect.left))); } catch (_) {}
    lastAppActivity = Date.now(); scheduleWebStroll(30000);
  };
  handle.addEventListener('pointerup', finishDrag);
  handle.addEventListener('pointercancel', finishDrag);
  document.body.appendChild(handle);
  motionHandle = handle;
  updateMoveHandle();
}

function scheduleWebStroll(delay = 30000) {
  if (typeof window === 'undefined' || motionDragging || !motionEnabled) return;
  if (motionTimer !== null) window.clearTimeout(motionTimer);
  motionTimer = window.setTimeout(() => {
    motionTimer = null;
    if (!motionFrame || motionDragging || !motionEnabled) return;
    const idleFor = Date.now() - lastAppActivity;
    if (idleFor < 30000) { scheduleWebStroll(30000 - idleFor); return; }
    const rect = motionFrame.getBoundingClientRect();
    const max = Math.max(0, window.innerWidth - rect.width - 4);
    const current = Math.max(0, Math.min(max, rect.left));
    const target = motionDirection > 0 ? max : 0;
    if (Math.abs(target - current) < 12) {
      motionDirection *= -1; motionBreaks += 1;
if (motionBreaks >= 2) {
setWebPose('sleeping');
        setWebSleeping(true);
        motionBreaks = 0;
        motionTimer = window.setTimeout(() => {
          setWebSleeping(false);
          setWebPose('idle');
          lastAppActivity = Date.now() - 30000;
          scheduleWebStroll(8000);
        }, 8000);
      } else { scheduleWebStroll(4000); }
      return;
    }
    showWebBubble(RANDOM_MILO_MESSAGES[Math.floor(Math.random() * RANDOM_MILO_MESSAGES.length)]);
    setWebPose('walking');
    const duration = Math.max(3500, Math.min(12000, Math.abs(target - current) * 12));
    motionFrame.style.transition = 'left ' + duration + 'ms linear';
    motionFrame.style.left = target + 'px'; motionFrame.style.right = 'auto';
    motionDirection *= -1;
    updateMoveHandle();
    if (motionRaf !== null) window.cancelAnimationFrame(motionRaf);
    const sync = () => {
      updateMoveHandle();
      if (motionFrame && Math.abs(motionFrame.getBoundingClientRect().left - target) > 2) motionRaf = window.requestAnimationFrame(sync);
      else motionRaf = null;
    };
    motionRaf = window.requestAnimationFrame(sync);
    motionTimer = window.setTimeout(() => {
      if (!motionFrame) return;
      motionBreaks += 1;
if (motionBreaks >= 2) {
motionBreaks = 0; motionFrame.style.opacity = '0.55';
        setWebSleeping(true);
        motionTimer = window.setTimeout(() => {
          setWebSleeping(false);
          if (motionFrame) motionFrame.style.opacity = '1';
          lastAppActivity = Date.now() - 30000; scheduleWebStroll(8000);
        }, 8000);
      } else scheduleWebStroll(4000);
    }, duration);
  }, delay);
}

function startWebStroll() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const attach = () => {
    if (motionFrame) return true;
    const frame = discoverDesklingFrame();
    if (!frame) return false;
    motionFrame = frame;
    let saved = -1;
    try { saved = Number(window.localStorage.getItem('ecoguardian-deskling-x')); } catch (_) {}
    const width = frame.getBoundingClientRect().width;
    const initial = Number.isFinite(saved) && saved >= 0 ? saved : Math.max(0, window.innerWidth - width - 8);
    Object.assign(frame.style, { position: 'fixed', left: initial + 'px', right: 'auto', bottom: '64px', top: 'auto', zIndex: '2147483645' });
    installMoveHandle(frame);
    scheduleWebStroll(30000);
    return true;
  };
  const isAttached = attach();
  if (!isAttached && !motionObserver && document.documentElement) {
    motionObserver = new MutationObserver(() => {
      if (attach() && motionObserver) { motionObserver.disconnect(); motionObserver = null; }
    });
    motionObserver.observe(document.documentElement, { childList: true, subtree: true });
  }
  const markActive = () => {
    lastAppActivity = Date.now();
    if (motionFrame && !motionDragging) {
      const rect = motionFrame.getBoundingClientRect();
      motionFrame.style.transition = 'none'; motionFrame.style.left = rect.left + 'px';
      if (motionTimer !== null) { window.clearTimeout(motionTimer); motionTimer = null; }
      updateMoveHandle();
      scheduleWebStroll(30000);
    }
  };
  document.addEventListener('pointerdown', markActive, true);
  document.addEventListener('keydown', markActive, true);
  window.addEventListener('resize', () => {
    if (!motionFrame) return;
    const max = Math.max(0, window.innerWidth - motionFrame.getBoundingClientRect().width);
    const x = Math.min(max, Math.max(0, motionFrame.getBoundingClientRect().left));
    motionFrame.style.transition = 'none'; motionFrame.style.left = x + 'px'; updateMoveHandle();
  });
}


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
  button.textContent = 'Bring Deskling Back';
  button.setAttribute('aria-label', 'Bring Deskling Back');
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

function addDesklingScript(character = 'deskling') {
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
  script.setAttribute('data-accent', '#73b889');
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

  if (Platform.OS === 'web') {
    const messages = { greet: 'Hello! Ready to help wildlife?', cart: 'Your wildlife report is ready.', deal: 'Thanks for offering to help!', stock: 'There is a new rescue update.', delivery: 'Local rescue help is ready.' };
    showWebBubble(messages[trigger]);
    return;
  }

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
  if (motionTimer !== null) { window.clearTimeout(motionTimer); motionTimer = null; }
  if (motionFrame) motionFrame.style.display = 'none';
  if (motionHandle) motionHandle.style.display = 'none';
}

export function showDeskling() {
  if (Platform.OS !== 'web') {
    DeviceEventEmitter.emit(NATIVE_SHOW_EVENT);
    return;
  }
  if (motionFrame) motionFrame.style.display = '';
  if (motionHandle) motionHandle.style.display = '';
  lastAppActivity = Date.now() - 30000;
  scheduleWebStroll(8000);
}

export function setDesklingCharacter(character) {
  const value = String(character || '').trim().toLowerCase();
  if (!/^[a-z0-9_-]{1,40}$/.test(value)) return;
  if (Platform.OS !== 'web') {
    DeviceEventEmitter.emit(NATIVE_CHARACTER_EVENT, value);
    return;
  }
  const script = typeof document !== 'undefined' ? document.getElementById(DESKLING_SCRIPT_ID) : null;
  if (!script || script.getAttribute('data-character') === value) return;
  if (motionTimer !== null) { window.clearTimeout(motionTimer); motionTimer = null; }
  if (motionObserver) { motionObserver.disconnect(); motionObserver = null; }
  if (motionFrame) { motionFrame.remove(); motionFrame = null; }
  if (motionHandle) { motionHandle.remove(); motionHandle = null; }
  if (typeof document !== 'undefined') {
    Array.from(document.querySelectorAll('iframe')).forEach((frame) => {
      if (/deskling\.app/i.test(String(frame.src || frame.getAttribute('src') || ''))) frame.remove();
    });
  }
  script.remove();
  startWebStroll();
}

export function installDesklingEmbed() {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') return;
  addRestoreButton();
  startWebStroll();
}
