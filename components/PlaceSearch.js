import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { searchPlaces } from './mapUrl';

export default function PlaceSearch({ value, onChangeText, onSelect, near = null, placeholder = 'Search a place, e.g. Jibhi, Kullu' }) {
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const runSearch = async () => {
    const query = String(value || '').trim();
    if (query.length < 2) {
      setResults([]);
      setMessage('Enter at least two letters to search.');
      return;
    }
    setBusy(true);
    setResults([]);
    setMessage('');
    try {
      const found = await searchPlaces(query, near);
      setResults(found);
      if (!found.length) setMessage('No places found. Try adding a district or state.');
    } catch {
      setMessage('Place search is unavailable. Check your internet and try again.');
    } finally { setBusy(false); }
  };

  const choose = (place) => {
    onChangeText?.(place.label);
    setResults([]);
    setMessage('');
    onSelect?.(place);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.searchRow}>
        <TextInput
          value={value}
          onChangeText={(text) => { onChangeText?.(text); setResults([]); setMessage(''); }}
          onSubmitEditing={runSearch}
          returnKeyType="search"
          placeholder={placeholder}
          placeholderTextColor="#8B958D"
          autoCapitalize="words"
          style={styles.input}
          accessibilityLabel="Search map places"
        />
        <Pressable onPress={runSearch} disabled={busy} style={({ pressed }) => [styles.button, pressed && styles.pressed, busy && styles.disabled]} accessibilityRole="button" accessibilityLabel="Search places">
          {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.buttonText}>Search</Text>}
        </Pressable>
      </View>
      {results.length ? <View style={styles.results}>
        {results.map((place, index) => <Pressable key={`${place.latitude},${place.longitude},${index}`} onPress={() => choose(place)} style={({ pressed }) => [styles.result, pressed && styles.resultPressed]}>
          <Text numberOfLines={1} style={styles.resultTitle}>⌖  {place.label}</Text>
          {place.detail ? <Text numberOfLines={1} style={styles.resultDetail}>{place.detail}</Text> : null}
        </Pressable>)}
        <Text style={styles.attribution}>Place data © OpenStreetMap contributors · Photon</Text>
      </View> : message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 10 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, minWidth: 0, height: 43, borderRadius: 11, borderWidth: 1, borderColor: '#E2E8DE', backgroundColor: '#FFFFFF', paddingHorizontal: 11, color: '#26392D', fontSize: 12 },
  button: { minWidth: 75, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#183D2D', paddingHorizontal: 12 },
  buttonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  disabled: { opacity: 0.7 },
  pressed: { opacity: 0.78 },
  results: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E7ECE4', borderRadius: 12, marginTop: 7, overflow: 'hidden' },
  result: { paddingHorizontal: 11, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#EFF2EC' },
  resultPressed: { backgroundColor: '#F1F7EE' },
  resultTitle: { color: '#254632', fontSize: 12, fontWeight: '800' },
  resultDetail: { color: '#77847A', fontSize: 10, marginTop: 3, marginLeft: 17 },
  attribution: { color: '#8A958C', fontSize: 9, paddingHorizontal: 10, paddingVertical: 7 },
  message: { color: '#77847A', fontSize: 10, marginTop: 6, marginHorizontal: 2 },
});
