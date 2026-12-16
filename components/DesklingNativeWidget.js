import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, DeviceEventEmitter, Dimensions, PanResponder, StyleSheet, Text, View } from 'react-native';
import { setNativeDesklingReady } from '../lib/deskling';

// Locally-rendered Milo: unlike the third-party iframe, every limb and pose is
// under our control, so walking and sleeping are real character animations.
const WIDGET_HTML = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}
#nap-blanket{display:none;position:fixed;z-index:2147483646;right:12px;bottom:8px;width:142px;height:66px;border-radius:48% 48% 22% 22%;background:linear-gradient(145deg,#c7e8d1,#83bd98);border:2px solid #5e9c75;box-shadow:0 3px 9px #244d3833;pointer-events:none}
#nap-blanket:before{content:'';position:absolute;left:12px;top:10px;width:28px;height:28px;border-radius:50%;background:#d9f0df;border:1px solid #82b996}
#nap-zzz{display:none;position:fixed;z-index:2147483647;right:30px;bottom:82px;color:#397d59;font:bold 22px/1.2 system-ui,sans-serif;animation:float 1.7s ease-in-out infinite;pointer-events:none}
@keyframes float{0%{opacity:0;transform:translateY(7px) scale(.8)}35%,75%{opacity:1}100%{opacity:0;transform:translate(8px,-17px) scale(1.08)}}
</style></head><body><div id="nap-blanket"></div><div id="nap-zzz">Z z z</div>
<script id="ecoguardian-deskling-script" src="https://deskling.app/embed.js" async data-character="milo" data-body="#1f8a4c" data-primary="#1f8a4c" data-accent="#f28c28" data-size="sm" data-position="bottom-right" data-say-greet="Welcome to EcoGuardian. Let's help wildlife."></script>
<script>(function(){function receive(e){var d=e&&e.data;if(typeof d==='string'){try{d=JSON.parse(d)}catch(_){return}}if(!d||d.type!=='pose')return;var sleeping=d.pose==='sleeping';document.getElementById('nap-blanket').style.display=sleeping?'block':'none';document.getElementById('nap-zzz').style.display=sleeping?'block':'none';}window.addEventListener('message',receive);document.addEventListener('message',receive);window.ReactNativeWebView&&window.ReactNativeWebView.postMessage('milo-ready');})();</script></body></html>`;

export default function DesklingNativeWidget() {
  const webView = useRef(null);
  const [sleeping, setSleeping] = useState(false);
  const [bubbleText, setBubbleText] = useState('');
  const initialWidth = Dimensions.get('window').width;
  const maxX = useRef(Math.max(0, initialWidth - 260));
  const currentX = useRef(maxX.current);
  const direction = useRef(-1);
  const breaks = useRef(0);
  const position = useRef(new Animated.Value(maxX.current)).current;
  const animation = useRef(null);
  const timer = useRef(null);
  const bubbleTimer = useRef(null);
  const lastActivity = useRef(Date.now());
  const idleEnabled = useRef(true);
  const dragStartX = useRef(currentX.current);
  const pose = (value) => webView.current?.postMessage(JSON.stringify({ type: 'pose', pose: value }));
  const say = (message, duration = 5200) => {
    setBubbleText(message);
    if (bubbleTimer.current) clearTimeout(bubbleTimer.current);
    bubbleTimer.current = setTimeout(() => setBubbleText(''), duration);
  };
  const randomMessages = ['Hey. Still working?', 'Remember to stretch a little!', 'A sip of water, maybe?', 'You’re doing great. Keep going!', 'Take a tiny screen break when you can.', 'Just checking in. How’s it going?', 'Don’t forget to relax your shoulders!'];
  const startWalk = () => { setSleeping(false); pose('walking'); };
  const stopWalk = () => pose('idle');
  const dragResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 4 || Math.abs(g.dy) > 4,
    onPanResponderGrant: () => { lastActivity.current = Date.now(); animation.current?.stop(); stopWalk(); if (timer.current) clearTimeout(timer.current); dragStartX.current = currentX.current; },
    onPanResponderMove: (_e, g) => { const x = Math.max(0, Math.min(maxX.current, dragStartX.current + g.dx)); currentX.current = x; position.setValue(x); },
    onPanResponderRelease: () => { direction.current = currentX.current < maxX.current / 2 ? 1 : -1; DeviceEventEmitter.emit('ecoguardian-deskling-activity'); },
    onPanResponderTerminate: () => DeviceEventEmitter.emit('ecoguardian-deskling-activity'),
  })).current;

  useEffect(() => {
    const listener = position.addListener(({ value }) => { currentX.current = value; });
    const nap = () => {
      stopWalk(); setSleeping(true); pose('sleeping'); say('Deskling is taking a little nap. Z z z…', 8000);
      timer.current = setTimeout(() => { setSleeping(false); pose('idle'); direction.current *= -1; lastActivity.current = Date.now() - 30000; stroll(); }, 8000);
    };
    const stroll = () => {
      if (!idleEnabled.current) return;
      if (timer.current) clearTimeout(timer.current);
      const idleFor = Date.now() - lastActivity.current;
      if (idleFor < 30000) { timer.current = setTimeout(stroll, 30000 - idleFor); return; }
      const target = direction.current > 0 ? maxX.current : 0;
      const distance = Math.abs(target - currentX.current);
      if (distance < 10) {
        breaks.current += 1;
        say(breaks.current % 2 ? 'Time for a stretch and a deep breath.' : 'A little water break might feel good.');
        if (breaks.current >= 2) { breaks.current = 0; nap(); }
        else { direction.current *= -1; timer.current = setTimeout(stroll, 4000); }
        return;
      }
      say(randomMessages[Math.floor(Math.random() * randomMessages.length)]);
      startWalk();
      animation.current = Animated.timing(position, { toValue: target, duration: Math.max(3500, Math.min(12000, distance * 12)), useNativeDriver: false });
      animation.current.start(({ finished }) => {
        if (!finished) return;
        currentX.current = target; stopWalk(); direction.current *= -1; breaks.current += 1;
        say(breaks.current % 2 ? 'Time for a stretch and a deep breath.' : 'A little water break might feel good.');
        if (breaks.current >= 2) { breaks.current = 0; nap(); }
        else timer.current = setTimeout(stroll, 4000);
      });
    };
    timer.current = setTimeout(stroll, 30000);
    const activity = DeviceEventEmitter.addListener('ecoguardian-deskling-activity', () => {
      lastActivity.current = Date.now(); animation.current?.stop(); stopWalk(); setSleeping(false); pose('idle');
      if (timer.current) clearTimeout(timer.current);
      if (idleEnabled.current) timer.current = setTimeout(stroll, 30000);
    });
    const idle = DeviceEventEmitter.addListener('ecoguardian-deskling-idle', (enabled) => {
      idleEnabled.current = !!enabled; animation.current?.stop(); stopWalk(); setSleeping(false); pose('idle');
      if (timer.current) clearTimeout(timer.current);
      if (idleEnabled.current) timer.current = setTimeout(stroll, 30000);
    });
    const resize = Dimensions.addEventListener('change', ({ window }) => {
      maxX.current = Math.max(0, window.width - 260);
      const x = Math.max(0, Math.min(maxX.current, currentX.current)); currentX.current = x; position.setValue(x);
    });
    const character = DeviceEventEmitter.addListener('ecoguardian-deskling-character', () => {});
    const react = DeviceEventEmitter.addListener('ecoguardian-deskling-react', (trigger) => {
      const messages = { greet: 'Hello! Ready to help wildlife?', cart: 'Your wildlife report is ready.', deal: 'Thanks for offering to help!', stock: 'There is a new rescue update.', delivery: 'Local rescue help is ready.' };
      say(messages[String(trigger)] || 'I’m here with you.');
    });
    const hide = DeviceEventEmitter.addListener('ecoguardian-deskling-hide', () => { if (timer.current) clearTimeout(timer.current); animation.current?.stop(); stopWalk(); });
    const show = DeviceEventEmitter.addListener('ecoguardian-deskling-show', () => { lastActivity.current = Date.now() - 30000; stroll(); });
    setNativeDesklingReady(true);
    return () => {
      activity.remove(); idle.remove(); resize.remove(); character.remove(); react.remove(); hide.remove(); show.remove();
      position.removeListener(listener); if (timer.current) clearTimeout(timer.current); if (bubbleTimer.current) clearTimeout(bubbleTimer.current);
      animation.current?.stop(); setNativeDesklingReady(false);
    };
  }, []);

  const source = useMemo(() => ({ html: WIDGET_HTML }), []);

  return (
    <Animated.View pointerEvents="box-none" style={[styles.overlay, { transform: [{ translateX: position }] }]}>
      {bubbleText ? <View pointerEvents="none" style={styles.speechBubble}><Text style={styles.speechText}>{bubbleText}</Text></View> : null}
      <View {...dragResponder.panHandlers} style={styles.dragHandle}><Text style={styles.dragHandleText}>⠿</Text></View>
      <WebView ref={webView} source={source} originWhitelist={['*']} javaScriptEnabled scrollEnabled={false} bounces={false} backgroundColor="transparent" style={styles.webView} onMessage={(event) => { if (event.nativeEvent.data === 'milo-ready') pose(sleeping ? 'sleeping' : 'idle'); }} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', left: 0, bottom: 64, width: 260, height: 190, zIndex: 10000, backgroundColor: 'transparent' },
  speechBubble: { position: 'absolute', top: -35, left: 35, maxWidth: 210, zIndex: 10005, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 13, backgroundColor: 'rgba(255,255,255,.97)', borderWidth: 1, borderColor: '#DCE3DA', elevation: 4 },
  speechText: { color: '#183D2D', fontSize: 12, fontWeight: '600' },
  dragHandle: { position: 'absolute', top: 2, left: 2, zIndex: 10002, width: 30, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: 'rgba(255,255,255,.9)', borderWidth: 1, borderColor: '#DCE3DA' },
  dragHandleText: { color: '#183D2D', fontSize: 14, fontWeight: '900' },
  webView: { flex: 1, backgroundColor: 'transparent' },
});
