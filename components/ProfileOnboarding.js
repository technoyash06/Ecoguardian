import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import ProfileAvatar, { AVATAR_ACCESSORIES, AVATAR_BACKGROUNDS, AVATAR_CHARACTERS, DEFAULT_AVATAR_CONFIG, normalizeAvatarConfig } from './ProfileAvatar';
import { getProfileAvatarPath, PROFILE_AVATAR_BUCKET, PROFILE_AVATAR_PREFIX, resolveProfileAvatar } from '../lib/profileAvatars';
const toArrayBuffer = (base64) => {
  if (typeof globalThis.atob !== 'function') throw new Error('This device cannot prepare the selected photo for upload.');
  const binary = globalThis.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
};

const AGE_OPTIONS = [
  ['13_17', '13–17'], ['18_24', '18–24'], ['25_34', '25–34'],
  ['35_44', '35–44'], ['45_plus', '45+'], ['prefer_not_to_say', 'Prefer not to say'],
];
const GOALS = [
  [5, 'Casual', 'A quick daily act of care'],
  [10, 'Regular', 'Build a steady rescue habit'],
  [15, 'Committed', 'Learn and help each day'],
  [20, 'Enthusiast', 'Make more time for animals'],
];

export default function ProfileOnboarding({ supabase, user, profile, preferences, onComplete, onCancel, isEditing = false }) {
  const [step, setStep] = useState(0);
  const [displayName, setDisplayName] = useState(profile?.display_name || user?.user_metadata?.display_name || '');
  const [age, setAge] = useState(preferences?.age == null ? '' : String(preferences.age));
  const [ageRange, setAgeRange] = useState(preferences?.age_range || 'prefer_not_to_say');
  const [city, setCity] = useState(profile?.city || '');
  const [avatarUri, setAvatarUri] = useState('');
  const [avatarBase64, setAvatarBase64] = useState('');
  const [avatarMime, setAvatarMime] = useState('image/jpeg');
  const [avatarMode, setAvatarMode] = useState(profile?.avatar_url ? 'photo' : 'design');
  const [avatarConfig, setAvatarConfig] = useState(normalizeAvatarConfig(profile?.avatar_config || DEFAULT_AVATAR_CONFIG));
  const [goal, setGoal] = useState(preferences?.daily_goal_minutes || 10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const chooseAvatar = async () => {
    setError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.68, base64: true });
      if (result.canceled || !result.assets?.[0]?.uri) return;
      if (!result.assets[0].base64) return setError('Could not read that image. Try choosing another photo.');
      setAvatarUri(result.assets[0].uri);
      setAvatarBase64(result.assets[0].base64);
      setAvatarMime(result.assets[0].mimeType || 'image/jpeg');
      setAvatarMode('photo');
    } catch {
      setError('Could not open your photos. You can continue without a profile picture.');
    }
  };

  const save = async () => {
    if (!displayName.trim()) return setError('Enter the name you want your rescue neighbors to see.');
    if (!city.trim()) return setError('Add your city or region so we can show your local community.');
    if (!user?.id) return setError('Your signed-in account could not be found. Sign out and sign in again.');
    const numericAge = age.trim() === '' ? null : Number(age);
    if (numericAge !== null && (!Number.isInteger(numericAge) || numericAge < 1 || numericAge > 120)) {
      return setError('Enter an age from 1 to 120, or leave it blank.');
    }
    setBusy(true);
    setError('');
    try {
      let avatarUrl = avatarMode === 'photo' ? (getProfileAvatarPath(profile) ? `${PROFILE_AVATAR_PREFIX}${getProfileAvatarPath(profile)}` : profile?.avatar_url || '') : '';
      if (avatarMode === 'photo' && avatarBase64) {
        const extension = avatarMime.includes('png') ? 'png' : avatarMime.includes('webp') ? 'webp' : 'jpg';
        const avatarPath = `${user.id}/avatar.${extension}`;
        const { error: uploadError } = await supabase.storage.from(PROFILE_AVATAR_BUCKET).upload(avatarPath, toArrayBuffer(avatarBase64), { contentType: avatarMime, cacheControl: '0', upsert: true });
        if (uploadError) throw uploadError;
        avatarUrl = `${PROFILE_AVATAR_PREFIX}${avatarPath}`;
      }
      const { error: profileError } = await supabase.from('profiles').update({
        display_name: displayName.trim(),
        city: city.trim(),
        avatar_url: avatarUrl,
        avatar_config: avatarMode === 'design' ? avatarConfig : {},
      }).eq('id', user.id);
      if (profileError) throw profileError;

      const { data, error: preferencesError } = await supabase.from('user_preferences').upsert({
        user_id: user.id,
        age: numericAge,
        age_range: ageRange,
        daily_goal_minutes: goal,
        onboarding_completed: true,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' }).select().single();
      if (preferencesError) throw preferencesError;

      const { data: savedProfile, error: reloadError } = await supabase.from('profiles')
        .select('id,handle,display_name,city,avatar_url,avatar_config,impact_points').eq('id', user.id).single();
      if (reloadError) throw reloadError;
      onComplete(await resolveProfileAvatar(supabase, savedProfile), data);
    } catch (e) {
      setError(e.message || 'Could not save your profile. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const next = () => {
    setError('');
    if (step === 0 && !displayName.trim()) return setError('Enter the name you want your rescue neighbors to see.');
    if (step === 1 && !city.trim()) return setError('Add your city or region so we can show your local community.');
    setStep((current) => Math.min(2, current + 1));
  };

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.brandRow}><View style={styles.logo}><Text style={styles.logoMark}>✳</Text></View><Text style={styles.brand}>ECOGUARDIAN</Text></View>
        <View style={styles.stepHeading}><Text style={styles.eyebrow}>{isEditing ? 'EDIT YOUR PROFILE' : 'YOUR RESCUE CIRCLE'} · {step + 1} OF 3</Text>{isEditing && step === 0 && onCancel ? <Pressable onPress={onCancel} style={styles.cancelEdit}><Text style={styles.cancelEditText}>Cancel</Text></Pressable> : null}</View>
        <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${((step + 1) / 3) * 100}%` }]} /></View>

        {step === 0 ? <>
          <Text style={styles.title}>{isEditing ? 'Make it yours' : 'Let’s get to know you'}</Text>
          <Text style={styles.subtitle}>{isEditing ? 'Change your profile photo or design a new avatar anytime.' : 'A few details help your rescue neighbors recognize you.'}</Text>
          <View style={styles.avatarBuilder}>
            <View style={styles.avatarPreview}><ProfileAvatar profile={avatarMode === 'photo' ? { avatar_url: avatarUri || profile?.avatar_url, display_name: displayName } : { avatar_config: avatarConfig, display_name: displayName }} size={66} /><View style={{ flex: 1 }}><Text style={styles.avatarPickerTitle}>{avatarMode === 'photo' ? 'Your profile photo' : 'Design your avatar'}</Text><Text style={styles.avatarPickerNote}>Shown beside your name in the community</Text></View></View>
            <View style={styles.avatarModeRow}><Pressable onPress={() => setAvatarMode('design')} style={[styles.avatarMode, avatarMode === 'design' && styles.avatarModeActive]}><Text style={[styles.avatarModeText, avatarMode === 'design' && styles.avatarModeTextActive]}>Design avatar</Text></Pressable><Pressable onPress={chooseAvatar} style={[styles.avatarMode, avatarMode === 'photo' && styles.avatarModeActive]}><Text style={[styles.avatarModeText, avatarMode === 'photo' && styles.avatarModeTextActive]}>{avatarMode === 'photo' ? 'Change photo' : 'Upload photo'}</Text></Pressable></View>
            {avatarMode === 'design' ? <>
              <Text style={styles.avatarOptionLabel}>Choose a character</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.avatarOptions}>{AVATAR_CHARACTERS.map((character) => <Pressable key={character} onPress={() => setAvatarConfig((current) => ({ ...current, character }))} style={[styles.avatarCharacterOption, avatarConfig.character === character && styles.avatarOptionSelected]}><Text style={styles.avatarCharacter}>{character}</Text></Pressable>)}</ScrollView>
              <Text style={styles.avatarOptionLabel}>Background color</Text><View style={styles.swatchRow}>{AVATAR_BACKGROUNDS.map((color) => <Pressable key={color} onPress={() => setAvatarConfig((current) => ({ ...current, background: color }))} style={[styles.colorSwatch, { backgroundColor: color }, avatarConfig.background === color && styles.colorSwatchSelected]} accessibilityLabel={`Avatar background ${color}`} />)}</View>
              <Text style={styles.avatarOptionLabel}>Add a little detail</Text><View style={styles.swatchRow}>{AVATAR_ACCESSORIES.map((accessory) => <Pressable key={accessory} onPress={() => setAvatarConfig((current) => ({ ...current, accessory }))} style={[styles.accessoryOption, avatarConfig.accessory === accessory && styles.avatarOptionSelected]}><Text style={styles.accessoryEmoji}>{accessory}</Text></Pressable>)}</View>
            </> : <Text style={styles.avatarUploadHint}>Your photo will be visible to people who can view your EcoGuardian profile.</Text>}
          </View>
          <Text style={styles.fieldLabel}>What should we call you?</Text>
          <TextInput value={displayName} onChangeText={setDisplayName} placeholder="Your name" autoCapitalize="words" placeholderTextColor="#879287" style={styles.input} maxLength={60} />
          <Text style={styles.fieldLabel}>How old are you? <Text style={styles.optional}>(optional)</Text></Text>
          <TextInput value={age} onChangeText={(value) => { const digits = value.replace(/[^0-9]/g, '').slice(0, 3); setAge(digits); const numericAge = Number(digits); if (numericAge >= 13 && numericAge <= 17) setAgeRange('13_17'); else if (numericAge >= 18 && numericAge <= 24) setAgeRange('18_24'); else if (numericAge >= 25 && numericAge <= 34) setAgeRange('25_34'); else if (numericAge >= 35 && numericAge <= 44) setAgeRange('35_44'); else if (numericAge >= 45 && numericAge <= 120) setAgeRange('45_plus'); else if (numericAge > 0 && numericAge < 13) setAgeRange('prefer_not_to_say'); }} placeholder="Age" keyboardType="number-pad" placeholderTextColor="#879287" style={styles.ageInput} maxLength={3} accessibilityLabel="Age, optional" />
          <Text style={styles.helper}>Your age is private to your account. A range is selected automatically; you can leave age blank.</Text>
          <Text style={styles.fieldLabel}>What is your age range?</Text>
          <Text style={styles.helper}>We store an age range, never your date of birth. You can choose not to say.</Text>
          <View style={styles.optionsGrid}>{AGE_OPTIONS.map(([value, label]) => <Pressable key={value} onPress={() => setAgeRange(value)} style={[styles.ageOption, ageRange === value && styles.optionSelected]}><Text style={[styles.optionText, ageRange === value && styles.optionTextSelected]}>{label}</Text></Pressable>)}</View>
        </> : null}

        {step === 1 ? <>
          <Text style={styles.title}>Where is your community?</Text>
          <Text style={styles.subtitle}>We use your city or region to make local rescue updates more useful.</Text>
          <Text style={styles.fieldLabel}>City or region</Text>
          <TextInput value={city} onChangeText={setCity} placeholder="e.g. Noida" autoCapitalize="words" placeholderTextColor="#879287" style={styles.input} maxLength={80} returnKeyType="done" />
          <View style={styles.privacyCard}><Text style={styles.privacyIcon}>⌖</Text><Text style={styles.privacyText}>Enter a city or broad region only—not your street address or live location. Your city appears on your community profile.</Text></View>
        </> : null}

        {step === 2 ? <>
          <Text style={styles.title}>What’s your daily goal?</Text>
          <Text style={styles.subtitle}>Choose a gentle daily target that feels doable.</Text>
          <View style={styles.goalList}>{GOALS.map(([minutes, label, note]) => <Pressable key={minutes} onPress={() => setGoal(minutes)} style={[styles.goalCard, goal === minutes && styles.goalSelected]}><View style={styles.goalTop}><View style={[styles.radio, goal === minutes && styles.radioSelected]}>{goal === minutes ? <View style={styles.radioDot} /> : null}</View><Text style={styles.goalMinutes}>{minutes} min / day</Text><Text style={styles.goalLabel}>{label}</Text></View><Text style={styles.goalNote}>{note}</Text></Pressable>)}</View>
          <View style={styles.achievementCard}><Text style={styles.achievementIcon}>🌿</Text><View style={{ flex: 1 }}><Text style={styles.achievementTitle}>Here’s what you can achieve</Text><Text style={styles.achievementText}>Learn safer ways to help, discover local rescue efforts, and grow your impact one small action at a time.</Text></View></View>
        </> : null}

        {error ? <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text></View> : null}
        <View style={styles.actions}>
          {step > 0 ? <Pressable onPress={() => { setError(''); setStep((current) => current - 1); }} style={styles.backButton}><Text style={styles.backText}>Back</Text></Pressable> : <View />}
          {step < 2 ? <Pressable onPress={next} style={styles.primary}><Text style={styles.primaryText}>Continue  →</Text></Pressable> : <Pressable onPress={save} disabled={busy} style={[styles.primary, busy && { opacity: 0.7 }]}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>{isEditing ? 'Save changes  →' : 'Finish my profile  →'}</Text>}</Pressable>}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F5F6EF' },
  content: { flexGrow: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 25, paddingTop: 22, paddingBottom: 28 },
  stepHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, cancelEdit: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 9, backgroundColor: '#E8EFE5' }, cancelEditText: { color: '#49654A', fontSize: 11, fontWeight: '800' },
  brandRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 26 },
  logo: { width: 35, height: 35, borderRadius: 12, backgroundColor: '#B9E77D', alignItems: 'center', justifyContent: 'center', marginRight: 9 },
  logoMark: { color: '#183D2D', fontSize: 22, fontWeight: '900' }, brand: { color: '#183D2D', fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  eyebrow: { color: '#708372', fontSize: 10, fontWeight: '900', letterSpacing: 1.1, marginBottom: 9 },
  progressTrack: { height: 7, borderRadius: 5, backgroundColor: '#E3E8DF', overflow: 'hidden', marginBottom: 27 },
  progressFill: { height: '100%', borderRadius: 5, backgroundColor: '#81B964' },
  title: { color: '#183D2D', fontSize: 26, lineHeight: 31, fontWeight: '900', letterSpacing: -0.5 },
  subtitle: { color: '#708078', fontSize: 13, lineHeight: 18, marginTop: 7, marginBottom: 22, maxWidth: 420 },
  avatarBuilder: { backgroundColor: '#EAF2E7', borderRadius: 14, padding: 11, marginBottom: 13 }, avatarPreview: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 }, avatarPickerTitle: { color: '#294632', fontSize: 12, fontWeight: '900' }, avatarPickerNote: { color: '#708078', fontSize: 10, marginTop: 3 }, avatarModeRow: { flexDirection: 'row', marginBottom: 8 }, avatarMode: { borderWidth: 1, borderColor: '#D7E2D3', backgroundColor: '#FFFFFF', paddingHorizontal: 11, paddingVertical: 7, borderRadius: 9, marginRight: 7 }, avatarModeActive: { borderColor: '#668E59', backgroundColor: '#DDEDD4' }, avatarModeText: { color: '#607364', fontSize: 10, fontWeight: '800' }, avatarModeTextActive: { color: '#294632' }, avatarOptionLabel: { color: '#53685A', fontSize: 9, fontWeight: '900', letterSpacing: 0.6, marginTop: 5, marginBottom: 4 }, avatarOptions: { paddingBottom: 3 }, avatarCharacterOption: { width: 39, height: 39, borderWidth: 1, borderColor: '#DCE4D9', backgroundColor: '#FFFFFF', borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginRight: 5 }, avatarCharacter: { fontSize: 23 }, avatarOptionSelected: { borderColor: '#6C9A5D', borderWidth: 2 }, swatchRow: { flexDirection: 'row', flexWrap: 'wrap' }, colorSwatch: { width: 24, height: 24, borderRadius: 12, marginRight: 8, marginBottom: 5, borderWidth: 1, borderColor: '#FFFFFF' }, colorSwatchSelected: { borderColor: '#416747', borderWidth: 2 }, accessoryOption: { width: 30, height: 30, borderRadius: 10, borderWidth: 1, borderColor: '#DCE4D9', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginRight: 6, marginBottom: 3 }, accessoryEmoji: { fontSize: 15 }, avatarUploadHint: { color: '#627367', fontSize: 10, lineHeight: 14, marginTop: 4 },
  fieldLabel: { color: '#304738', fontSize: 12, fontWeight: '900', marginBottom: 7, marginTop: 4 },
  optional: { color: '#839087', fontWeight: '600' },
  helper: { color: '#839087', fontSize: 10, lineHeight: 14, marginTop: -2, marginBottom: 9 },
  input: { minHeight: 47, borderWidth: 1, borderColor: '#E0E6DD', borderRadius: 13, backgroundColor: '#FFFFFF', color: '#18241D', paddingHorizontal: 13, fontSize: 13, marginBottom: 16 },
  ageInput: { minHeight: 47, borderWidth: 1, borderColor: '#E0E6DD', borderRadius: 13, backgroundColor: '#FFFFFF', color: '#18241D', paddingHorizontal: 13, fontSize: 13, marginBottom: 9, width: '100%' },
  optionsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  ageOption: { width: '48.5%', minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, marginBottom: 8, borderWidth: 1, borderColor: '#E1E7DE', borderRadius: 12, backgroundColor: '#FFF' },
  optionSelected: { borderColor: '#79A965', backgroundColor: '#EDF6E8' }, optionText: { color: '#647268', fontSize: 12, fontWeight: '700' }, optionTextSelected: { color: '#24452E', fontWeight: '900' },
  privacyCard: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: '#EAF2E7', borderRadius: 14, padding: 13, marginTop: 5 },
  privacyIcon: { fontSize: 20, color: '#63885A', marginRight: 10 }, privacyText: { flex: 1, color: '#627367', fontSize: 11, lineHeight: 16 },
  goalList: { marginBottom: 8 }, goalCard: { borderWidth: 1, borderColor: '#E1E7DE', backgroundColor: '#FFF', borderRadius: 13, padding: 12, marginBottom: 8 }, goalSelected: { borderColor: '#79A965', backgroundColor: '#F1F7ED' },
  goalTop: { flexDirection: 'row', alignItems: 'center' }, radio: { width: 17, height: 17, borderRadius: 9, borderWidth: 1.5, borderColor: '#B9C3B6', alignItems: 'center', justifyContent: 'center', marginRight: 9 }, radioSelected: { borderColor: '#5E9250' }, radioDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#70A75D' },
  goalMinutes: { color: '#304738', fontSize: 12, fontWeight: '900', flex: 1 }, goalLabel: { color: '#718078', fontSize: 10, fontWeight: '700' }, goalNote: { color: '#839087', fontSize: 10, marginTop: 5, marginLeft: 26 },
  achievementCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#EAF4E7', borderRadius: 15, padding: 13, marginTop: 5 }, achievementIcon: { fontSize: 26, marginRight: 11 }, achievementTitle: { color: '#294632', fontSize: 12, fontWeight: '900' }, achievementText: { color: '#66786B', fontSize: 10, lineHeight: 14, marginTop: 4 },
  errorBox: { borderRadius: 11, backgroundColor: '#FFF0E8', padding: 11, marginTop: 12 }, errorText: { color: '#975239', fontSize: 11, lineHeight: 15 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 22 },
  backButton: { minHeight: 45, justifyContent: 'center', paddingHorizontal: 13 }, backText: { color: '#607364', fontSize: 12, fontWeight: '800' },
  primary: { minHeight: 46, minWidth: 145, paddingHorizontal: 17, borderRadius: 13, backgroundColor: '#183D2D', alignItems: 'center', justifyContent: 'center' }, primaryText: { color: '#FFF', fontSize: 12, fontWeight: '900' },
});
