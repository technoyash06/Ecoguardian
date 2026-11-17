import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { ANIMAL_EXPLORER_URL } from './animalExplorerConfig';

export default function AnimalExplorerEmbed({ url = ANIMAL_EXPLORER_URL, title = 'Animal Explorer' }) {
  const openExplorer = () => Linking.openURL(url).catch(() => {});

  return (
    <View style={styles.card}>
      <iframe
        title={`EcoGuardian ${title}`}
        src={url}
        loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
        style={styles.iframe}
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
  iframe: { display: 'block', width: '100%', flex: 1, minHeight: 0, border: 0, backgroundColor: '#FFFFFF' },
  footer: { paddingHorizontal: 11, paddingVertical: 8, backgroundColor: '#F6F8F4', borderTopWidth: 1, borderTopColor: '#E8ECE5' },
  footerText: { color: '#78847B', fontSize: 9 },
  link: { color: '#416C47', fontSize: 10, fontWeight: '800', marginTop: 4 },
});
