import React, { useEffect, useRef } from 'react';
import { DeviceEventEmitter, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

const WIDGET_HTML = `<!doctype html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
  <style>
    html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: transparent !important; }
  </style>
  <script>
    (function () {
      var pending = [];
      function receive(event) {
        var value = event && event.data;
        if (typeof value !== 'string') return;
        var message;
        try { message = JSON.parse(value); } catch (_) { return; }
        if (!message || message.type !== 'say' || !message.text) return;
        if (window.deskling && typeof window.deskling.say === 'function') {
          window.deskling.say(String(message.text));
        } else {
          pending.push(String(message.text));
        }
      }
      window.addEventListener('message', receive);
      document.addEventListener('message', receive);
      var attempts = 0;
      var timer = window.setInterval(function () {
        attempts += 1;
        if (window.deskling && typeof window.deskling.say === 'function' && window.ReactNativeWebView) {
          window.clearInterval(timer);
          window.ReactNativeWebView.postMessage('deskling-ready');
          pending.splice(0).forEach(function (text) { window.deskling.say(text); });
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
    data-accent="#e6b94a"
    data-size="sm"
    data-position="bottom-right"
    data-say-greet="Welcome to EcoGuardian lets help wildlife."
    data-say-cart="Your wildlife pledge has been added. Thank you for taking action!"
    data-say-deal="Discover a wildlife conservation activity near you!"
    data-say-stock="New wildlife facts and learning resources are now available."
    data-say-delivery="Your conservation mission is ready. Let's make a difference!"
    async></script>
</head>
<body></body>
</html>`;

export default function DesklingNativeWidget() {
  const webView = useRef(null);

  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener('ecoguardian-deskling-say', (text) => {
      webView.current?.postMessage(JSON.stringify({ type: 'say', text: String(text) }));
    });
    return () => subscription.remove();
  }, []);

  return (
    <View pointerEvents="box-none" style={styles.overlay}>
      <WebView
        ref={webView}
        source={{ html: WIDGET_HTML, baseUrl: 'https://ecoguardian-download.vercel.app' }}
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
