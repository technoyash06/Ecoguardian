import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, DeviceEventEmitter, Dimensions, PanResponder, StyleSheet, Text, View } from 'react-native';
import { setNativeDesklingReady } from '../lib/deskling';
import { WebView } from 'react-native-webview';

// Locally-rendered Deskling: unlike the third-party iframe, every limb and pose is
// under our control, so walking and sleeping are real character animations.
const WIDGET_HTML = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}
#stage{position:relative;width:250px;height:180px;margin:auto}
#deskling{position:absolute;left:65px;bottom:10px;width:120px;height:155px;transform-origin:50% 88%}
#shadow{position:absolute;left:25px;bottom:2px;width:70px;height:10px;border-radius:50%;background:rgba(37,74,48,.18)}
#stem{position:absolute;left:59px;bottom:119px;width:3px;height:15px;border-radius:3px;background:#668f66;transform:rotate(-7deg)}
.leaf{position:absolute;left:51px;bottom:130px;width:17px;height:9px;border-radius:100% 0 100% 0;background:#78b58a;transform:rotate(25deg)}
.leaf.b{left:65px;bottom:132px;width:13px;height:8px;background:#5f9e78;transform:rotate(65deg) scaleX(-1)}
#body{position:absolute;left:24px;bottom:23px;width:72px;height:91px;border-radius:48% 52% 45% 45%;background:linear-gradient(145deg,#55a875,#287b4b 78%);box-shadow:inset -7px -5px 0 rgba(139,68,31,.09),inset 5px 4px 0 rgba(255,207,143,.2);transform-origin:50% 85%}
.eye{position:absolute;left:39px;top:32px;width:8px;height:13px;border-radius:60%;background:#302b2a}
.eye:after{content:'';position:absolute;right:1px;top:2px;width:2px;height:3px;border-radius:50%;background:#fff}
.blush{position:absolute;left:32px;top:49px;width:11px;height:6px;border-radius:50%;background:#f39a83}
.smile{position:absolute;left:42px;top:51px;width:8px;height:5px;border-bottom:2px solid #7d422e;border-radius:0 0 9px 9px}
.limb{position:absolute;z-index:0;width:12px;height:22px;border-radius:7px;background:#398957;transform-origin:50% 0}
.leg.l{left:42px;bottom:14px}.leg.r{left:68px;bottom:14px}
.foot{position:absolute;bottom:8px;width:18px;height:8px;border-radius:50%;background:#267447}
.foot.l{left:36px}.foot.r{left:66px}
.arm{top:71px;width:9px;height:25px;background:#4b9b68}
.arm.l{left:22px;transform:rotate(18deg)}.arm.r{left:91px;transform:rotate(-18deg)}
#deskling.walking{animation:bodybob .46s ease-in-out infinite}
#deskling.walking .leg.l{animation:legL .46s ease-in-out infinite}
#deskling.walking .leg.r{animation:legR .46s ease-in-out infinite}
#deskling.walking .foot.l{animation:footL .46s ease-in-out infinite}
#deskling.walking .foot.r{animation:footR .46s ease-in-out infinite}
#deskling.walking .arm.l{animation:armL .46s ease-in-out infinite}
#deskling.walking .arm.r{animation:armR .46s ease-in-out infinite}
#deskling.walking .leaf{animation:leafbob .46s ease-in-out infinite}
@keyframes bodybob{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-6px) rotate(2deg)}}
@keyframes legL{0%,100%{transform:rotate(28deg)}50%{transform:rotate(-28deg) translateY(2px)}}
@keyframes legR{0%,100%{transform:rotate(-28deg) translateY(2px)}50%{transform:rotate(28deg)}}
@keyframes footL{0%,100%{transform:translate(0,0)}50%{transform:translate(5px,-5px)}}
@keyframes footR{0%,100%{transform:translate(0,-5px)}50%{transform:translate(-5px,0)}}
@keyframes armL{0%,100%{transform:rotate(-20deg)}50%{transform:rotate(28deg)}}
@keyframes armR{0%,100%{transform:rotate(28deg)}50%{transform:rotate(-20deg)}}
@keyframes leafbob{0%,100%{transform:rotate(25deg)}50%{transform:rotate(42deg)}}
#deskling.sleeping{animation:none;transform:rotate(78deg) translate(20px,18px)}
#deskling.sleeping #body{transform:scaleX(1.18) scaleY(.82)}
#deskling.sleeping .leg,#deskling.sleeping .arm,#deskling.sleeping .foot{animation:none;transform:rotate(0)}
#deskling.sleeping .eye{top:37px;width:11px;height:3px;background:transparent;border-bottom:2px solid #302b2a;border-radius:0 0 8px 8px}
#deskling.sleeping .eye:after,#deskling.sleeping .smile{display:none}
#zzz{position:absolute;left:155px;top:35px;color:#547c67;font:bold 18px Arial,sans-serif;opacity:0;pointer-events:none}
#deskling.sleeping~#zzz{animation:floatzzz 1.7s ease-in-out infinite;opacity:1}
@keyframes floatzzz{0%{opacity:0;transform:translate(0,8px) scale(.8)}35%,75%{opacity:1}100%{opacity:0;transform:translate(10px,-18px) scale(1.1)}}
</style></head><body><div id="stage"><div id="deskling" class="idle">
<div id="stem"></div><div class="leaf"></div><div class="leaf b"></div><div id="body"><div class="eye"></div><div class="blush"></div><div class="smile"></div></div>
<div class="limb leg l"></div><div class="limb leg r"></div><div class="limb foot l"></div><div class="limb foot r"></div><div class="limb arm l"></div><div class="limb arm r"></div><div id="shadow"></div></div><div id="zzz">Z z z</div></div>
<script>
(function(){var m=document.getElementById('deskling');function pose(p){m.className=p==='walking'?'walking':p==='sleeping'?'sleeping':'idle';}
function receive(e){var d=e&&e.data;if(typeof d==='string'){try{d=JSON.parse(d)}catch(_){return}}if(d&&d.type==='pose')pose(d.pose);}
window.addEventListener('message',receive);document.addEventListener('message',receive);window.ReactNativeWebView&&window.ReactNativeWebView.postMessage('deskling-ready');})();
</script></body></html>`;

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
      <WebView ref={webView} source={source} originWhitelist={['*']} javaScriptEnabled scrollEnabled={false} bounces={false} backgroundColor="transparent" style={styles.webView} onMessage={(event) => { if (event.nativeEvent.data === 'deskling-ready') pose(sleeping ? 'sleeping' : 'idle'); }} />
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
