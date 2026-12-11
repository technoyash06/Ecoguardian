import React, { useEffect, useRef } from 'react';
import { DeviceEventEmitter, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { setNativeDesklingReady } from '../lib/deskling';

const WIDGET_HTML = `<!doctype html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
  <style>
    html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: transparent !important; }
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
  <script>
    (function () {
      var pending = [];
      function react(trigger) {
        if (typeof trigger !== 'string') return;
        if (window.deskling && typeof window.deskling.react === 'function') {
          try { window.deskling.react(trigger); return; } catch (_) { /* Keep it queued until Deskling is ready. */ }
        }
        pending.push(trigger);
      }
      function receive(event) {
        var value = event && event.data;
        if (typeof value !== 'string') return;
        var message;
        try { message = JSON.parse(value); } catch (_) { return; }
        if (!message || message.type !== 'react' || !message.trigger) return;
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
  <script src="https://deskling.app/embed.js"
    data-character="milo"
    data-body="#1f8a4c"
    data-primary="#1f8a4c"
    data-accent="#f28c28"
    data-size="sm"
    data-position="bottom-right"
    data-say-greet="Welcome to EcoGuardian. Let's help wildlife."
    data-say-cart="Your wildlife report was submitted. Thank you for taking action!"
    data-say-deal="Thanks for offering to help. Please check the report and follow its directions."
    data-say-stock="The rescue report has a new update. Open Rescue to see its latest status."
    data-say-delivery="Trusted local help is ready. Find rescue groups, vets, and wildlife responders in your city."
    async></script>
</head>
<body>
  <button id="restore-milo" type="button">Bring Milo Back</button>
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

  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener('ecoguardian-deskling-react', (trigger) => {
      webView.current?.postMessage(JSON.stringify({ type: 'react', trigger: String(trigger) }));
    });
    setNativeDesklingReady(true);
    return () => {
      subscription.remove();
      setNativeDesklingReady(false);
    };
  }, []);

  return (
    <View pointerEvents="box-none" style={styles.overlay}>
      <WebView
        ref={webView}
        source={{ html: WIDGET_HTML, baseUrl: 'https://ecoguardiann.vercel.app' }}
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
          }
        }}
        setSupportMultipleWindows={false}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction
      />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', right: 0, bottom: 64, width: 260, height: 180, zIndex: 10000, backgroundColor: 'transparent' },
  webView: { flex: 1, backgroundColor: 'transparent' },
});
