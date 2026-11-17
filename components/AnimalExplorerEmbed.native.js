import React from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { ANIMAL_EXPLORER_URL } from './animalExplorerConfig';

export default function AnimalExplorerEmbed({ url = ANIMAL_EXPLORER_URL, title = 'Animal Explorer' }) {
  const openExplorer = () => Linking.openURL(url).catch(() => {});

  return (
    <View style={styles.card}>
      <WebView
        source={{ uri: url }}
        style={styles.webView}
        originWhitelist={['https://*']}
        javaScriptEnabled
        domStorageEnabled
        thirdPartyCookiesEnabled
        startInLoadingState
        nestedScrollEnabled
        renderLoading={() => <View style={styles.loading}><ActivityIndicator color="#416C47" /><Text style={styles.loadingText}>Loading {title}…</Text></View>}
        renderError={() => <View style={styles.error}><Text style={styles.errorTitle}>{title} couldn’t load</Text><Text style={styles.errorText}>Check your internet connection, or open it in your browser.</Text><Pressable onPress={openExplorer} style={styles.openButton}><Text style={styles.openButtonText}>Open {title} ↗</Text></Pressable></View>}
      />
      <View style={styles.footer}>
        <Text style={styles.footerText}>If the embedded page doesn’t load, open it directly.</Text>
        <Pressable onPress={openExplorer} accessibilityRole="link"><Text style={styles.link}>Open {title} ↗</Text></Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { height: 760, overflow: 'hidden', borderRadius: 16, borderWidth: 1, borderColor: '#DDE8DA', backgroundColor: '#FFFFFF', marginBottom: 14 },
  webView: { flex: 1, backgroundColor: '#FFFFFF' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F8FBF7' },
  loadingText: { color: '#627367', fontSize: 12, marginTop: 9 },
  error: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#F8FBF7' },
  errorTitle: { color: '#183D2D', fontSize: 16, fontWeight: '800', textAlign: 'center' },
  errorText: { color: '#627367', fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 8 },
  openButton: { backgroundColor: '#183D2D', borderRadius: 11, paddingVertical: 11, paddingHorizontal: 15, marginTop: 15 },
  openButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  footer: { paddingHorizontal: 11, paddingVertical: 8, backgroundColor: '#F6F8F4', borderTopWidth: 1, borderTopColor: '#E8ECE5' },
  footerText: { color: '#78847B', fontSize: 9 },
  link: { color: '#416C47', fontSize: 10, fontWeight: '800', marginTop: 4 },
});
