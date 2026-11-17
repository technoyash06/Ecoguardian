import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { buildRescueMapHtml } from './mapUrl';

export default function RescueMap({ center, reports = [], userLocation = null, label = 'Nearby rescue area' }) {
  const html = useMemo(() => buildRescueMapHtml({ center, reports, userLocation }), [center?.latitude, center?.longitude, reports, userLocation?.latitude, userLocation?.longitude]);
  return (
    <View style={styles.frame}>
      <WebView
        source={{ html, baseUrl: 'https://www.openstreetmap.org/' }}
        style={styles.webView}
        userAgent="EcoGuardian Animal Rescue/1.1.9"
        javaScriptEnabled
        domStorageEnabled
        originWhitelist={['*']}
        mixedContentMode="never"
        startInLoadingState
      />
      <Text accessibilityLabel={`Map centered on ${label}`} style={styles.srOnly}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { height: 278, borderRadius: 20, overflow: 'hidden', marginBottom: 9, backgroundColor: '#EAF1E7', borderWidth: 1, borderColor: '#DFE8DC' },
  webView: { flex: 1, backgroundColor: '#EAF1E7' },
  srOnly: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
