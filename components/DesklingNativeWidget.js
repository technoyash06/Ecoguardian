import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, DeviceEventEmitter, Dimensions, PanResponder, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { setNativeDesklingReady } from '../lib/deskling';

const WIDGET_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
  <style>
    html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: transparent !important; }
    #sleep-overlay{position:fixed;inset:0;z-index:2147483646;pointer-events:none;opacity:0;transition:opacity .25s}#sleep-overlay.sleeping{opacity:1}
    #sleep-blanket{position:absolute;right:18px;bottom:-108px;width:176px;height:112px;box-sizing:border-box;border:3px solid #d4c19c;border-radius:48% 48% 8px 8px;background:repeating-linear-gradient(135deg,#f7efdf 0 12px,#e8d9ba 12px 24px);box-shadow:0 3px 9px #26351f55;transition:transform 1.5s cubic-bezier(.2,.75,.2,1)}
    #sleep-overlay.sleeping #sleep-blanket{transform:translateY(-92px)}
    #restore-milo {
      position: fixed;
      right: 16px;
      bottom: 108px;
      z-index: 2147483647;
      border: 1px solid rgba(80, 90, 100, .22);
      border-radius: 6px;
      padding: 5px 9px;
      background: rgba(255, 255, 255, .96);
      color: #68717a;
      font-family: Arial, Helvetica, sans-serif;
      font-size: 13px;
      font-weight: 400;
      line-height: 1.25;
      cursor: pointer;
      box-shadow: 0 1px 4px rgba(0, 0, 0, .12);
    }
    #restore-milo:hover { color: #263238; background: #fff; }
  </style>
</head>
<body>
  <div id="sleep-overlay"><div id="sleep-blanket"></div></div>
  <button id="restore-milo" type="button">Bring Milo Back</button>
  <script>
    (function () {
      var pending = [];
      function react(trigger) {
        if (typeof trigger !== 'string') return;
        if (window.deskling && typeof window.deskling.react === 'function') {
          try { window.deskling.react(trigger); return; } catch (_) {}
        }
        pending.push(trigger);
      }
      function receive(event) {
        var value = event && event.data;
        if (typeof value !== 'string') return;
        var message;
        try { message = JSON.parse(value); } catch (_) { return; }
        if (!message) return;
        if (message.type === 'show') {
          try { window.sessionStorage.removeItem('deskling-hidden'); } catch (_) {}
          window.location.reload();
          return;
        }
        if (message.type === 'hide') {
          if (window.deskling && typeof window.deskling.hide === 'function') {
            try { window.deskling.hide(); } catch (_) {}
          }
          return;
        }
        if(message.type==='sleep'){document.getElementById('sleep-overlay').classList.toggle('sleeping',!!message.sleeping);return;}
        if(message.type==='character'){
          var character=String(message.character||'milo').toLowerCase();
          var allowed=new Set(['milo','penguin','bunny','antenna','ghost']);
          if(allowed.has(character)){
            var oldScript=document.querySelector('script[data-ecoguardian-character]');
            if(oldScript)oldScript.remove();
            var characterScript=document.createElement('script');
            characterScript.src='https://deskling.app/embed.js';
            characterScript.async=true;
            characterScript.dataset.ecoguardianCharacter='true';
            characterScript.dataset.character=character;
            characterScript.dataset.body='#1f8a4c';
            characterScript.dataset.primary='#1f8a4c';
            characterScript.dataset.accent='#f28c28';
            characterScript.dataset.size='sm';
            characterScript.dataset.position='bottom-right';
            document.body.appendChild(characterScript);
          }
          return;
        }
        if(message.type==='say'&&message.text){if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(JSON.stringify({type:'say',text:String(message.text)}));return;}
        if (message.type !== 'react' || !message.trigger) return;
        react(String(message.trigger));
      }
      window.addEventListener('message', receive);
      document.addEventListener('message', receive);
      var attempts = 0;
      var timer = window.setInterval(function () {
        attempts += 1;
        if (window.deskling && typeof window.deskling.react === 'function' && window.ReactNativeWebView) {
          window.clearInterval(timer);
          window.ReactNativeWebView.postMessage('deskling-ready');
          pending.splice(0).forEach(function (trigger) { react(trigger); });
        } else if (attempts > 600) {
          window.clearInterval(timer);
        }
      }, 100);
    })();
  </script>
  <script
    src="https://deskling.app/embed.js"
    data-character="milo"
    data-body="#1f8a4c"
    data-primary="#1f8a4c"
    data-accent="#f28c28"
    data-size="sm"
    data-position="bottom-right"
    async></script>
  <script>
    document.getElementById('restore-milo').addEventListener('click', function () {
      try { window.sessionStorage.removeItem('deskling-hidden'); } catch (_) {}
      window.location.reload();
    });
  </script>
</body>
</html>`;

export default function DesklingNativeWidget() {
  const webView = useRef(null);
  const [character, setCharacter] = useState('milo');
  const [sleeping, setSleeping] = useState(false);
  const [bubbleText, setBubbleText] = useState('');
  const initialWindow = Dimensions.get('window');
  const trackWidth = useRef(initialWindow.width);
  const maxX = useRef(Math.max(0, initialWindow.width - 260));
  const maxY = useRef(Math.max(0, initialWindow.height - 180));
  const currentX = useRef(maxX.current);
  const currentY = useRef(maxY.current - 24);
  const direction = useRef(-1);
  const breaks = useRef(0);
  const position = useRef(new Animated.Value(currentX.current)).current;
  const positionY = useRef(new Animated.Value(currentY.current)).current;
  const dragStartY = useRef(currentY.current);
  const gait = useRef(new Animated.Value(0)).current;
  const gaitLoop = useRef(null);
  const bubbleTimer = useRef(null);
  const randomMessages = ['Hey! Still working?', 'Remember to stretch a little!', 'A sip of water, maybe?', 'You’re doing great. Keep going!', 'Take a tiny screen break when you can.', 'Just checking in. How’s it going?', 'Don’t forget to relax your shoulders!'];
  const geminiBusy = useRef(false);
  const sleepingRef = useRef(false);
  const showRandomMessage = async () => {
    if (geminiBusy.current || sleepingRef.current) return;
    geminiBusy.current = true;
    let message = randomMessages[Math.floor(Math.random() * randomMessages.length)];
    try {
      const response = await fetch('https://ecoguardiann.vercel.app/api/gemini', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'message' }),
      });
      if (response.ok) {
        const result = await response.json();
        if (typeof result.message === 'string' && result.message.trim()) message = result.message.trim();
      }
    } catch (_) {}
    geminiBusy.current = false;
    if (sleepingRef.current) return;
    setBubbleText(message);
    if (bubbleTimer.current) clearTimeout(bubbleTimer.current);
    bubbleTimer.current = setTimeout(() => setBubbleText(''), 6500);
  };
  const startGait = () => {
    if (gaitLoop.current) gaitLoop.current.stop();
    gait.setValue(0);
    gaitLoop.current = Animated.loop(Animated.sequence([
      Animated.timing(gait, { toValue: 1, duration: 230, useNativeDriver: true }),
      Animated.timing(gait, { toValue: -1, duration: 230, useNativeDriver: true }),
    ]));
    gaitLoop.current.start();
  };
  const stopGait = () => { gaitLoop.current?.stop(); gait.setValue(0); };
  const animation = useRef(null);
  const timer = useRef(null);
  const lastActivity = useRef(Date.now());
  const idleEnabled = useRef(true);
  const dragStartX = useRef(currentX.current);
  const dragResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponderCapture: (_event, gesture) => Math.abs(gesture.dx) > 2 || Math.abs(gesture.dy) > 2,
    onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dx) > 2 || Math.abs(gesture.dy) > 2,
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderGrant: () => {
      lastActivity.current = Date.now();
      animation.current?.stop();
      stopGait();
      if (timer.current) clearTimeout(timer.current);
      dragStartX.current = currentX.current;
      dragStartY.current = currentY.current;
    },
    onPanResponderMove: (_event, gesture) => {
      const nextX = Math.max(0, Math.min(maxX.current, dragStartX.current + gesture.dx));
      const nextY = Math.max(0, Math.min(maxY.current, dragStartY.current + gesture.dy));
      currentX.current = nextX;
      currentY.current = nextY;
      position.setValue(nextX);
      positionY.setValue(nextY);
    },
    onPanResponderRelease: () => {
      direction.current = currentX.current < maxX.current / 2 ? 1 : -1;
      DeviceEventEmitter.emit('ecoguardian-deskling-activity');
    },
    onPanResponderTerminate: () => DeviceEventEmitter.emit('ecoguardian-deskling-activity'),
  })).current;
  const html = WIDGET_HTML.replace('data-character="milo"', 'data-character="' + character + '"');
  const source = useMemo(() => ({ html, baseUrl: 'https://ecoguardiann.vercel.app' }), [html]);

  useEffect(() => {
    const positionListener = position.addListener(({ value }) => { currentX.current = value; });
    const walk = () => {
      if (!idleEnabled.current || sleepingRef.current) return;
      showRandomMessage();
      if (timer.current) clearTimeout(timer.current);
      if (Date.now() - lastActivity.current < 30000) {
        timer.current = setTimeout(walk, 30000 - (Date.now() - lastActivity.current));
        return;
      }
      const target = direction.current > 0 ? maxX.current : 0;
      const distance = Math.abs(target - currentX.current);
      if (distance < 10) {
        breaks.current += 1;
        setBubbleText(breaks.current % 2 ? 'Time for a stretch and a deep breath.' : 'A little water break might feel good.');
        if (breaks.current >= 2) {
          breaks.current = 0;
          sleepingRef.current = true;
          setSleeping(true);
          animation.current?.stop();
          stopGait();
          if (timer.current) clearTimeout(timer.current);
          webView.current?.postMessage(JSON.stringify({ type: 'sleep', sleeping: true }));
          setBubbleText('Zzz');
          timer.current = setTimeout(() => { setSleeping(false); sleepingRef.current = false; webView.current?.postMessage(JSON.stringify({ type: 'sleep', sleeping: false })); direction.current *= -1; lastActivity.current = Date.now() - 15000; walk(); }, 8000);
        } else {
          direction.current *= -1;
          timer.current = setTimeout(walk, 4000);
        }
        return;
      }
      const duration = Math.max(3500, Math.min(12000, distance * 12));
      startGait();
      animation.current = Animated.timing(position, { toValue: target, duration, useNativeDriver: false });
      animation.current.start(({ finished }) => {
        if (!finished) return;
        stopGait();
        currentX.current = target;
        direction.current *= -1;
        breaks.current += 1;
        setBubbleText(breaks.current % 2 ? 'Time for a stretch and a deep breath.' : 'A little water break might feel good.');
        if (breaks.current >= 2) {
          breaks.current = 0;
          sleepingRef.current = true;
          setSleeping(true);
          animation.current?.stop();
          stopGait();
          if (timer.current) clearTimeout(timer.current);
          webView.current?.postMessage(JSON.stringify({ type: 'sleep', sleeping: true }));
          setBubbleText('Milo is taking a little nap.');
          timer.current = setTimeout(() => {
            sleepingRef.current = false;
            setSleeping(false);
            webView.current?.postMessage(JSON.stringify({ type: 'sleep', sleeping: false }));
            direction.current *= -1;
            lastActivity.current = Date.now() - 15000;
            walk();
          }, 8000);
        } else timer.current = setTimeout(walk, 4000);
      });
    };
    timer.current = setTimeout(walk, 12000);
    const activity = DeviceEventEmitter.addListener('ecoguardian-deskling-activity', () => {
      lastActivity.current = Date.now();
      animation.current?.stop();
      if (timer.current) clearTimeout(timer.current);
      setSleeping(false);
      if (idleEnabled.current) timer.current = setTimeout(walk, 30000);
    });
    const idle = DeviceEventEmitter.addListener('ecoguardian-deskling-idle', (enabled) => {
      idleEnabled.current = !!enabled;
      if (timer.current) clearTimeout(timer.current);
      animation.current?.stop();
      setSleeping(false);
      if (idleEnabled.current) timer.current = setTimeout(walk, 30000);
    });
    const sizeChange = Dimensions.addEventListener('change', ({ window }) => {
      trackWidth.current = window.width;
      maxX.current = Math.max(0, window.width - 260);
      maxY.current = Math.max(0, window.height - 180);
      const next = Math.max(0, Math.min(maxX.current, currentX.current));
      const nextY = Math.max(0, Math.min(maxY.current, currentY.current));
      currentX.current = next; currentY.current = nextY;
      position.setValue(next); positionY.setValue(nextY);
    });
    const bridge = DeviceEventEmitter.addListener('ecoguardian-deskling-message', (m) => {
      if (!m || typeof m !== 'object') return;
      if (m.type === 'react' || m.type === 'sleep') webView.current?.postMessage(JSON.stringify(m));
      if (m.type === 'say') { setBubbleText(String(m.text || '')); if (bubbleTimer.current) clearTimeout(bubbleTimer.current); bubbleTimer.current = setTimeout(() => setBubbleText(''), 5200); }
      if (m.type === 'sleep') { sleepingRef.current=!!m.sleeping; setSleeping(sleepingRef.current); if(sleepingRef.current){animation.current?.stop();stopGait();if(timer.current)clearTimeout(timer.current);}else if(idleEnabled.current)timer.current=setTimeout(walk,1500); }
      if (m.type === 'idle') { idleEnabled.current=!!m.enabled; if(!idleEnabled.current){animation.current?.stop();stopGait();if(timer.current)clearTimeout(timer.current);}else if(!sleepingRef.current)timer.current=setTimeout(walk,1500); }
      if (m.type === 'activity') { lastActivity.current=Date.now();animation.current?.stop();stopGait();if(timer.current)clearTimeout(timer.current);if(!sleepingRef.current&&idleEnabled.current)timer.current=setTimeout(walk,15000); }
      if (m.type === 'visibility') webView.current?.injectJavaScript('document.body.style.visibility='+JSON.stringify(m.visible?'visible':'hidden')+';true;');
      if (m.type === 'character') { const c=String(m.character||'milo').toLowerCase();if(/^[a-z0-9_-]{1,40}$/.test(c))setCharacter(c); }
    });
    const hide = DeviceEventEmitter.addListener('ecoguardian-deskling-hide', () => {
      webView.current?.postMessage(JSON.stringify({ type: 'hide' }));
    });
    const show = DeviceEventEmitter.addListener('ecoguardian-deskling-show', () => {
      webView.current?.postMessage(JSON.stringify({ type: 'show' }));
    });
    const characterChange = DeviceEventEmitter.addListener('ecoguardian-deskling-character', (value) => {
      const next = String(value || '').trim().toLowerCase();
      if (/^[a-z0-9_-]{1,40}$/.test(next)) setCharacter(next);
    });
    setNativeDesklingReady(true);
    return () => {
      bridge.remove();
      hide.remove();
      show.remove();
      characterChange.remove();
      activity.remove();
      idle.remove();
      sizeChange.remove();
      position.removeListener(positionListener);
      if (timer.current) clearTimeout(timer.current);
      if (bubbleTimer.current) clearTimeout(bubbleTimer.current);
      animation.current?.stop();
      stopGait();
      setNativeDesklingReady(false);
    };
  }, []);

  return (
    <Animated.View {...dragResponder.panHandlers} pointerEvents="auto" style={[styles.overlay, { transform: [{ translateX: position }, { translateY: positionY }] }]}>
      {bubbleText ? <View pointerEvents="none" style={styles.speechBubble}><Text style={styles.speechText}>{bubbleText}</Text></View> : null}
      <Animated.View style={{ flex: 1, transform: [{ translateY: gait.interpolate({ inputRange: [-1, 0, 1], outputRange: [1, -2, 1] }) }, { rotateZ: gait.interpolate({ inputRange: [-1, 0, 1], outputRange: ['1deg', '0deg', '-1deg'] }) }] }}>
      <WebView
        ref={webView}
        source={source}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        bounces={false}
        backgroundColor="transparent"
        style={styles.webView}
        onMessage={(event) => {
          if (event.nativeEvent.data === 'deskling-ready') {
            webView.current?.injectJavaScript('window.ReactNativeWebView && true;');
          } else { try { const m=JSON.parse(event.nativeEvent.data); if(m.type==='say'){setBubbleText(m.text);if(bubbleTimer.current)clearTimeout(bubbleTimer.current);bubbleTimer.current=setTimeout(()=>setBubbleText(''),5200);} } catch(_){} }
        }}
        setSupportMultipleWindows={false}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction
      />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', left: 0, top: 0, width: 260, height: 180, zIndex: 10000, backgroundColor: 'transparent' },
  speechBubble: { position: 'absolute', top: -52, left: 38, maxWidth: 205, zIndex: 10005, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.97)', borderWidth: 1, borderColor: '#DCE3DA', shadowColor: '#000', shadowOpacity: 0.14, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 4 },
  speechText: { color: '#183D2D', fontSize: 12, fontWeight: '600' },
  dragHandle: { position: 'absolute', top: 2, left: 2, zIndex: 10002, width: 32, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.9)', borderWidth: 1, borderColor: '#DCE3DA' },
  dragHandleText: { color: '#183D2D', fontSize: 14, fontWeight: '900' },
  sleepBadge: { position: 'absolute', top: 4, right: 10, zIndex: 10001, backgroundColor: 'rgba(255,255,255,0.88)', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  sleepText: { color: '#183D2D', fontSize: 11, fontWeight: '800' },
  webView: { flex: 1, backgroundColor: 'transparent' },
});
