import React, { useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

export default function AuthScreen({ supabase, onDemo, onSignedIn, passwordRecovery = false, onPasswordUpdated, onCancelRecovery }) {
  const [mode, setMode] = useState('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const signup = mode === 'signup';
  const forgot = mode === 'forgot';
  const recovery = mode === 'recovery' || passwordRecovery;
  const isDesktopApp = Platform.OS === 'web' && typeof window !== 'undefined'
    && window.location.protocol === 'kindred:' && window.location.hostname === 'app';
  const needsAppCallback = isDesktopApp || Platform.OS !== 'web';

  const authenticate = async () => {
    setError('');
    setNotice('');
    if (!supabase) return setError('Live sign-in is not connected yet. Continue in the local preview, or connect the Supabase project to enable accounts, rescue alerts and messages.');
    if (!email.trim() || !password) return setError('Enter your email and password to continue.');
    if (signup && !displayName.trim()) return setError('Add the name you want your rescue neighbors to see.');
    setBusy(true);
    try {
      const result = signup
        ? await supabase.auth.signUp({
            email: email.trim().toLowerCase(),
            password,
            options: {
              data: { display_name: displayName.trim() },
              ...(needsAppCallback ? { emailRedirectTo: 'kindred://auth/callback' } : {}),
            },
          })
        : await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (result.error) throw result.error;
      if (result.data?.session) onSignedIn(result.data.session);
      else setError(needsAppCallback
        ? `Check your email and open the confirmation link on this ${isDesktopApp ? 'computer' : 'device'} to finish creating your account.`
        : 'Check your email for the confirmation link, then return here and sign in.');
    } catch (e) {
      setError(e.message || 'Could not sign in. Check your details and try again.');
    } finally { setBusy(false); }
  };

  const sendPasswordReset = async () => {
    setError('');
    setNotice('');
    if (!supabase) return setError('Password recovery is unavailable because live sign-in is not connected in this build.');
    if (!email.trim()) return setError('Enter the email address for your EcoGuardian account.');
    const redirectTo = needsAppCallback
      ? 'kindred://auth/callback?flow=recovery'
      : `${window.location.origin}${window.location.pathname}?flow=recovery`;
    setBusy(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo });
      if (resetError) throw resetError;
      setNotice('If an account exists for that email, a password reset link is on its way. Check your inbox.');
    } catch (e) {
      setError(e.message || 'Could not send the reset link. Check your email and try again.');
    } finally { setBusy(false); }
  };

  const saveNewPassword = async () => {
    setError('');
    setNotice('');
    if (!supabase) return setError('Password recovery is unavailable because live sign-in is not connected in this build.');
    if (password.length < 8) return setError('Choose a password with at least 8 characters.');
    if (password !== confirmPassword) return setError('Those passwords do not match.');
    setBusy(true);
    try {
      const { data, error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      setNotice('Your password has been updated.');
      onPasswordUpdated?.(data?.user);
    } catch (e) {
      setError(e.message || 'Could not update your password. Request a new reset link and try again.');
    } finally { setBusy(false); }
  };

  const setScreen = (nextMode) => {
    setMode(nextMode);
    setError('');
    setNotice('');
    setPassword('');
    setConfirmPassword('');
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.topArt}>
        <View style={styles.logo}><Text style={styles.logoMark}>✳</Text></View>
        <Text style={styles.brand}>ECOGUARDIAN</Text>
        <Text style={styles.headline}>Neighbors helping{ '\n' }animals find safety.</Text>
        <Text style={styles.intro}>Report a rescue, find a trusted helping hand, and see the good you’ve done.</Text>
        <View style={styles.animalRow}><Text style={styles.animal}>🐕</Text><Text style={styles.animal}>🐈</Text><Text style={styles.animal}>🐢</Text><Text style={styles.animal}>🦜</Text></View>
      </View>
      <View style={styles.sheet}>
        <Text style={styles.title}>{recovery ? 'Choose a new password' : forgot ? 'Reset your password' : signup ? 'Join the rescue circle' : 'Welcome back'}</Text>
        <Text style={styles.subtitle}>{recovery ? 'Use at least 8 characters, then save your new password.' : forgot ? 'Enter the email for your EcoGuardian account and we’ll send a reset link.' : signup ? 'Make a profile so your neighbors know who is responding.' : 'Sign in to see live rescue reports, friends, and messages.'}</Text>
        {signup ? <TextInput value={displayName} onChangeText={setDisplayName} placeholder="Your name" autoCapitalize="words" placeholderTextColor="#879287" style={styles.input} /> : null}
        {!recovery ? <TextInput value={email} onChangeText={setEmail} placeholder="Email address" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} placeholderTextColor="#879287" style={styles.input} /> : null}
        {recovery ? <><TextInput value={password} onChangeText={setPassword} placeholder="New password" secureTextEntry autoCapitalize="none" placeholderTextColor="#879287" style={styles.input} /><TextInput value={confirmPassword} onChangeText={setConfirmPassword} placeholder="Confirm new password" secureTextEntry autoCapitalize="none" placeholderTextColor="#879287" style={styles.input} /></> : null}
        {!recovery && !forgot ? <TextInput value={password} onChangeText={setPassword} placeholder="Password" secureTextEntry placeholderTextColor="#879287" style={styles.input} /> : null}
        {!recovery && !forgot && !signup ? <Pressable onPress={() => setScreen('forgot')} accessibilityRole="button" style={styles.forgotButton}><Text style={styles.forgotText}>Forgot password?</Text></Pressable> : null}
        {error ? <View style={styles.errorBox}><Text style={styles.error}>{error}</Text></View> : null}
        {notice ? <View style={styles.noticeBox}><Text style={styles.notice}>{notice}</Text></View> : null}
        <Pressable onPress={recovery ? saveNewPassword : forgot ? sendPasswordReset : authenticate} disabled={busy} style={({ pressed }) => [styles.primary, pressed && styles.pressed]}>
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>{recovery ? 'Save new password' : forgot ? 'Send reset link' : signup ? 'Create my account' : 'Sign in'}  →</Text>}
        </Pressable>
        {recovery ? <Pressable onPress={onCancelRecovery} disabled={busy}><Text style={styles.modeText}>Back to sign in</Text></Pressable> : forgot ? <Pressable onPress={() => setScreen('signin')}><Text style={styles.modeText}>Back to sign in</Text></Pressable> : <Pressable onPress={() => setScreen(signup ? 'signin' : 'signup')}><Text style={styles.modeText}>{signup ? 'Already have an account?  Sign in' : 'New here?  Create an account'}</Text></Pressable>}
        {!forgot && !recovery ? <><View style={styles.divider} /><Pressable onPress={onDemo} style={styles.demoButton}><Text style={styles.demoTitle}>Explore the local preview</Text><Text style={styles.demoSub}>Sample content stays on this device; live sharing needs a connected account.</Text></Pressable><Text style={styles.privacy}>Precise rescue pins are only sent when you add a location to a report.</Text></> : null}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F5F6EF', justifyContent: 'center' },
  topArt: { paddingHorizontal: 27, paddingTop: 25, paddingBottom: 20, backgroundColor: '#1E4834', borderBottomLeftRadius: 30, borderBottomRightRadius: 30, overflow: 'hidden' },
  logo: { width: 43, height: 43, borderRadius: 15, backgroundColor: '#B9E77D', alignItems: 'center', justifyContent: 'center' },
  logoMark: { color: '#183D2D', fontSize: 26, fontWeight: '900' }, brand: { color: '#D9F5C3', fontSize: 10, fontWeight: '900', letterSpacing: 1.7, marginTop: 13 },
  headline: { color: '#FFFFFF', fontSize: 29, lineHeight: 32, fontWeight: '900', letterSpacing: -0.7, marginTop: 8 }, intro: { color: '#D0E1D2', fontSize: 12, lineHeight: 17, marginTop: 8, maxWidth: 300 },
  animalRow: { position: 'absolute', right: 18, bottom: 16, flexDirection: 'row' }, animal: { fontSize: 23, marginLeft: 1 },
  sheet: { padding: 23, maxWidth: 520, width: '100%', alignSelf: 'center' }, title: { color: '#183D2D', fontSize: 21, fontWeight: '900' }, subtitle: { color: '#718078', fontSize: 11, lineHeight: 16, marginTop: 5, marginBottom: 13 },
  input: { minHeight: 46, borderWidth: 1, borderColor: '#E0E6DD', borderRadius: 13, backgroundColor: '#FFFFFF', color: '#18241D', paddingHorizontal: 13, fontSize: 13, marginBottom: 8 },
  forgotButton: { alignSelf: 'flex-end', paddingVertical: 7, paddingHorizontal: 2 }, forgotText: { color: '#527852', fontSize: 11, fontWeight: '800' },
  errorBox: { borderRadius: 11, backgroundColor: '#FFF0E8', padding: 10, marginBottom: 9 }, error: { color: '#975239', fontSize: 10, lineHeight: 15 }, noticeBox: { borderRadius: 11, backgroundColor: '#EAF4E7', padding: 10, marginBottom: 9 }, notice: { color: '#365D3E', fontSize: 10, lineHeight: 15 },
  primary: { minHeight: 47, backgroundColor: '#183D2D', borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginTop: 3 }, primaryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' }, pressed: { opacity: 0.82 },
  modeText: { color: '#527852', textAlign: 'center', fontSize: 11, fontWeight: '800', paddingVertical: 12 }, divider: { borderTopWidth: 1, borderTopColor: '#E4E9E1', marginVertical: 3 },
  demoButton: { paddingVertical: 9 }, demoTitle: { color: '#304B33', fontSize: 12, fontWeight: '900' }, demoSub: { color: '#78847B', fontSize: 10, lineHeight: 15, marginTop: 3 }, privacy: { color: '#929B92', fontSize: 9, lineHeight: 13, textAlign: 'center', marginTop: 9 },
});

