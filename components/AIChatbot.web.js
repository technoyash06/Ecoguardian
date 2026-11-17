import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AI_CHATBOT_HTML } from './aiChatbotHtml';

export default function AIChatbot() {
  return (
    <View style={styles.frame}>
      <iframe
        title="EcoGuardian AI Chatbot"
        srcDoc={AI_CHATBOT_HTML}
        loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
        style={styles.iframe}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { height: 560, overflow: 'hidden', borderRadius: 13, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E8ECE5' },
  iframe: { display: 'block', width: '100%', height: '100%', border: 0, backgroundColor: '#FFFFFF' },
});
