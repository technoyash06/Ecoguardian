import React from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { AI_CHATBOT_HTML } from './aiChatbotHtml';

export default function AIChatbot() {
  return (
    <View style={styles.frame}>
      <WebView
        source={{ html: AI_CHATBOT_HTML, baseUrl: 'https://elfsight.com/' }}
        style={styles.webView}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        thirdPartyCookiesEnabled
        mixedContentMode="never"
        startInLoadingState
        nestedScrollEnabled
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { height: 560, overflow: 'hidden', borderRadius: 13, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E8ECE5' },
  webView: { flex: 1, backgroundColor: '#FFFFFF' },
});
