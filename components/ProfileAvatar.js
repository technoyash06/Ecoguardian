import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

export const DEFAULT_AVATAR_CONFIG = { character: '🧑🏻', background: '#DCEED2', accessory: '🐾' };
export const AVATAR_CHARACTERS = ['👩🏻', '👩🏽', '👩🏿', '👨🏻', '👨🏽', '👨🏿', '🧑🏻‍🦱', '🧑🏽‍🦰', '🧑🏿‍🦳', '👩🏽‍🦱', '👨🏻‍🦰', '👩🏿‍🦳'];
export const AVATAR_BACKGROUNDS = ['#DCEED2', '#DCE8FF', '#FFE6D3', '#F8E6F3', '#DFF3EE', '#F9F0C9', '#E6E0F8', '#F2E4D9'];
export const AVATAR_ACCESSORIES = ['🐾', '🌿', '💚', '🕶️', '🧢', '🎀', '🌼', '✨'];

export function normalizeAvatarConfig(config) {
  const value = config && typeof config === 'object' ? config : DEFAULT_AVATAR_CONFIG;
  return {
    character: AVATAR_CHARACTERS.includes(value.character) ? value.character : DEFAULT_AVATAR_CONFIG.character,
    background: AVATAR_BACKGROUNDS.includes(value.background) ? value.background : DEFAULT_AVATAR_CONFIG.background,
    accessory: AVATAR_ACCESSORIES.includes(value.accessory) ? value.accessory : DEFAULT_AVATAR_CONFIG.accessory,
  };
}

export default function ProfileAvatar({ profile, size = 40, style }) {
  if (profile?.avatar_url) return <Image source={{ uri: profile.avatar_url }} style={[styles.photo, { width: size, height: size, borderRadius: size / 2 }, style]} />;
  if (profile?.avatar_config?.character) {
    const avatar = normalizeAvatarConfig(profile.avatar_config);
    return <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: avatar.background }, style]}>
      <Text style={{ fontSize: size * 0.59, lineHeight: size * 0.72 }}>{avatar.character}</Text>
      <View style={[styles.accessory, { width: size * 0.38, height: size * 0.38, borderRadius: size * 0.19 }]}><Text style={{ fontSize: size * 0.2 }}>{avatar.accessory}</Text></View>
    </View>;
  }
  const initial = (profile?.display_name || '?').slice(0, 1).toUpperCase();
  return <View style={[styles.avatar, styles.fallback, { width: size, height: size, borderRadius: size / 2 }, style]}><Text style={{ color: '#527B4F', fontSize: size * 0.43, fontWeight: '900' }}>{initial}</Text></View>;
}

const styles = StyleSheet.create({
  photo: { backgroundColor: '#E7F0E2' },
  avatar: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', position: 'relative' },
  fallback: { backgroundColor: '#E7F0E2' },
  accessory: { position: 'absolute', right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(40,70,50,0.12)' },
});
