import React, { useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { hasValidCoordinates } from './mapUrl';
import { findCitywideHelp } from './localHelpSearch';
import { sayDeskling } from '../lib/deskling';

// Contact details below were checked against each organisation's own contact page
// on 1 November 2026. The badge means the contact was source-checked; it is not
// an endorsement or a guarantee that a team has capacity for a particular case.
const TRUSTED_CONTACTS = [
  {
    id: 'nishabd-noida', name: 'Nishabd Dog Shelter', category: 'Rescue group',
    location: 'Sector 115, Noida, Uttar Pradesh',
    directions: 'Nishabd Dog Shelter, Sector 115, Noida, Uttar Pradesh',
    coverage: ['noida'], phone: '+918010100700', phoneLabel: '+91 80101 00700',
    availability: 'Mon–Sat · 9:00 am–7:00 pm',
    services: 'Dog rescue, shelter and ambulance support. Call to confirm they can respond to your location.',
    source: 'https://nishabd.org/contact-us/',
  },
  {
    id: 'vaikuntha-greater-noida', name: 'Vaikuntha Animal Wellness Centre', category: 'Rescue group',
    location: 'Greater Noida West, Uttar Pradesh',
    directions: 'Vaikuntha Animal Wellness Centre, Greater Noida West, Uttar Pradesh',
    coverage: ['noida', 'greater noida'], phone: '+919310823209', phoneLabel: '+91 93108 23209',
    alternatePhone: '+919310397064', alternatePhoneLabel: '+91 93103 97064',
    availability: 'Emergency line · call first',
    services: 'Rescue, treatment and rehabilitation for animals in distress. The organization says its emergency line responds every day.',
    source: 'https://vaikuntha.co.in/',
  },
  {
    id: 'friendicoes-delhi', name: 'Friendicoes SECA · Delhi', category: 'Rescue group',
    location: 'Defence Colony Flyover Market, New Delhi',
    directions: 'Friendicoes SECA, 271 Defence Colony Flyover Market, New Delhi 110024',
    coverage: ['noida', 'delhi', 'gurugram', 'gurgaon', 'ghaziabad', 'faridabad'],
    phone: '+918882931057', phoneLabel: '+91 88829 31057',
    availability: 'Helpline 9:00 am–9:00 pm · rescue operations 9:00 am–6:00 pm',
    services: 'Injured and sick street animals. Night ambulance and night clinic are suspended; call first to confirm capacity.',
    source: 'https://friendicoes.org/helpline-ambulance-service/',
  },
  {
    id: 'wildlife-sos-delhi-ncr', name: 'Wildlife SOS · Delhi NCR', category: 'Wildlife responder',
    location: 'Delhi NCR · hotline response area',
    directions: 'Wildlife SOS, D-210 Defence Colony, New Delhi 110024',
    coverage: ['noida', 'delhi', 'gurugram', 'gurgaon', 'ghaziabad', 'faridabad'],
    phone: '+919871963535', phoneLabel: '+91 98719 63535',
    availability: '24/7 wildlife rescue hotline',
    services: 'For wild animals, including reptiles and birds. Call before travelling: this address is the head office, not a confirmed walk-in rescue centre.',
    source: 'https://wildlifesos.org/contact-us/',
  },
  {
    id: 'sks-noida', name: 'SKS Veterinary Hospital · Sector 45', category: 'Veterinary clinic',
    location: 'BR08, SD Block, Sadarpur, Sector 45, Noida 201303',
    directions: 'SKS Veterinary Hospital, BR08 SD Block, Sadarpur, Sector 45, Noida 201303',
    coverage: ['noida'], phone: '+917449100119', phoneLabel: '+91 74491 00119',
    availability: 'Daily · 9:00 am–9:00 pm',
    services: 'Veterinary consultations and emergency support during hospital hours. Call before travelling, especially for a street animal.',
    source: 'https://www.skspethospital.com/pet-hospital-sector-45-noida-uttar-pradesh/',
  },
  {
    id: 'vets-n-pets-noida', name: 'Vets N Pets Veterinary Clinic · Sector 12', category: 'Veterinary clinic',
    location: 'O-99 & 100, Sector 12, Noida',
    directions: 'Vets N Pets Veterinary Clinic, O-99 Sector 12, Noida, Uttar Pradesh',
    coverage: ['noida'], phone: '+918010309629', phoneLabel: '+91 80103 09629',
    availability: 'Daily OPD · call to confirm current hours',
    services: 'Veterinary consultations, diagnostics and treatment. Contact the clinic before bringing an animal.',
    source: 'https://www.vetsnpets.co.in/contact',
  },
];

const FILTERS = ['All', 'Rescue groups', 'Veterinary clinics', 'Wildlife responders'];
const normalize = (value) => String(value || '').toLocaleLowerCase('en-IN').replace(/[^a-z0-9]+/g, ' ').trim();
const categoryMatches = (item, filter) => filter === 'All'
  || (filter === 'Rescue groups' && item.category === 'Rescue group')
  || (filter === 'Veterinary clinics' && item.category === 'Veterinary clinic')
  || (filter === 'Wildlife responders' && item.category === 'Wildlife responder');

async function openExternal(url, onNotice) {
  try { await Linking.openURL(url); }
  catch { onNotice?.('Could not open that app. Check your phone or browser settings and try again.'); }
}

export default function TrustedHelpDirectory({ city, location, locationBusy = false, onUseLocation, onNotice }) {
  const [filter, setFilter] = useState('All');
  const [query, setQuery] = useState('');
  const [communityListings, setCommunityListings] = useState([]);
  const [communityCity, setCommunityCity] = useState('');
  const [communityBusy, setCommunityBusy] = useState(false);
  const [communityMessage, setCommunityMessage] = useState('');
  const [cityQuery, setCityQuery] = useState('');
  const [countryQuery, setCountryQuery] = useState('');
  const cityName = String(city || '').trim() || 'your city';
  const selectedCityName = cityQuery.trim() && countryQuery.trim() ? `${cityQuery.trim()}, ${countryQuery.trim()}` : '';
  const hasPartialCity = !!cityQuery.trim() !== !!countryQuery.trim();
  const cityKey = normalize(selectedCityName || cityName);
  const localContacts = useMemo(() => TRUSTED_CONTACTS.filter((item) => item.coverage.some((area) => cityKey.includes(normalize(area)))), [cityKey]);
  const visibleContacts = useMemo(() => {
    const term = normalize(query);
    return localContacts.filter((item) => categoryMatches(item, filter) && (!term || normalize([
      item.name, item.category, item.location, item.availability, item.services,
    ].join(' ')).includes(term)));
  }, [filter, localContacts, query]);
  const visibleCommunityListings = useMemo(() => {
    const term = normalize(query);
    return communityListings.filter((item) => categoryMatches(item, filter) && (!term || normalize([
      item.name, item.category, item.location, item.availability, item.services,
    ].join(' ')).includes(term)));
  }, [communityListings, filter, query]);
  const routeOrigin = hasValidCoordinates(location?.latitude, location?.longitude)
    ? `&origin=${encodeURIComponent(`${location.latitude},${location.longitude}`)}` : '';

  const callNumber = (phone) => openExternal(`tel:${phone}`, onNotice);
  const openDirections = (item) => {
    const destination = hasValidCoordinates(item.latitude, item.longitude)
      ? `${item.latitude},${item.longitude}` : item.directions;
    return openExternal(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}${routeOrigin}`, onNotice);
  };

  const findHelpAcrossCity = async () => {
    sayDeskling('Searching for rescue groups, vets, and wildlife responders across the city.');
    setCommunityBusy(true);
    setCommunityMessage(selectedCityName ? 'Resolving the chosen city and checking its mapped boundary…' : 'Finding your location and checking the mapped city boundary…');
    setCommunityListings([]);
    try {
      if (hasPartialCity) throw new Error('Enter both a city and country, or clear both fields to search around your current location.');
      let searchLocation = null;
      if (!selectedCityName) {
        searchLocation = onUseLocation
          ? await onUseLocation({ forHelpSearch: true })
          : location;
        if (!hasValidCoordinates(searchLocation?.latitude, searchLocation?.longitude)) {
          throw new Error('Location was not available. Allow location while using EcoGuardian, or type a city name.');
        }
      }
      setCommunityMessage(`Searching veterinary clinics and animal rescue stations across ${selectedCityName || 'your current city'}…`);
      const result = await findCitywideHelp(searchLocation, selectedCityName);
      setCommunityCity(result.cityName);
      setCommunityListings(result.listings);
      sayDeskling(result.listings.length
        ? `Found ${result.listings.length} animal-help listings across ${result.cityName}.`
        : `No public map listings were found in ${result.cityName}; check the trusted contacts below.`);
      setCommunityMessage(result.listings.length
        ? `${result.listings.length} community-mapped listing${result.listings.length === 1 ? '' : 's'} found across ${result.cityName}.`
        : `No mapped veterinary clinics or animal rescue stations were found inside ${result.cityName}'s city boundary.`);
    } catch (error) {
      sayDeskling(error?.message || 'The city-wide help search is unavailable right now. Please try again.');
      setCommunityMessage(error?.message || 'City-wide help search is unavailable right now. Please try again.');
    } finally {
      setCommunityBusy(false);
    }
  };

  return (
    <View>
      <View style={styles.introCard}>
        <View style={styles.introIcon}><Text style={styles.introIconText}>✚</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.introTitle}>Animal help near you or in a chosen city</Text>
          <Text style={styles.introText}>Leave both fields blank to search the whole city around your current location. Or enter a city and country to search that city’s full mapped boundary.</Text>
        </View>
      </View>

      <TextInput
        value={cityQuery}
        onChangeText={(value) => { setCityQuery(value); setCommunityListings([]); setCommunityMessage(''); }}
        placeholder="City, e.g. Jibhi"
        placeholderTextColor="#8B958D"
        style={styles.search}
        autoCapitalize="words"
        accessibilityLabel="City for whole-city animal help search"
      />
      <TextInput
        value={countryQuery}
        onChangeText={(value) => { setCountryQuery(value); setCommunityListings([]); setCommunityMessage(''); }}
        placeholder="Country, e.g. India"
        placeholderTextColor="#8B958D"
        style={styles.search}
        autoCapitalize="words"
        accessibilityLabel="Country for whole-city animal help search"
      />

      <Pressable onPress={findHelpAcrossCity} disabled={communityBusy || locationBusy} style={({ pressed }) => [styles.findCityButton, pressed && styles.pressed, (communityBusy || locationBusy) && styles.disabled]} accessibilityRole="button" accessibilityLabel="Find animal help across your city">
        <Text style={styles.findCityIcon}>⌖</Text>
        <Text style={styles.findCityText}>{communityBusy ? 'Searching the city…' : hasPartialCity ? 'Enter city and country' : `Find help across ${selectedCityName || 'my current city'}`}</Text>
      </Pressable>
      <Text style={styles.privacyNote}>{selectedCityName ? 'The city and country are sent to Photon to locate the chosen city boundary; your device GPS is not used for this search. For current-location search, EcoGuardian sends an approximate point rounded to about 1 km to identify the city. Exact GPS stays in EcoGuardian unless you tap Directions. No background tracking.' : 'Leave both city fields empty to search your current city. EcoGuardian sends an approximate location rounded to about 1 km to identify it, then searches the whole mapped city boundary. Exact GPS stays in EcoGuardian unless you tap Directions. No background tracking.'}</Text>
      {communityMessage ? <View style={styles.searchStatus}><Text style={styles.searchStatusText}>{communityMessage}</Text></View> : null}
      {visibleCommunityListings.length ? <>
        <Text style={styles.communityHeading}>COMMUNITY MAP LISTINGS · {communityCity.toLocaleUpperCase('en')}</Text>
        {visibleCommunityListings.slice(0, 100).map((item) => (
          <View key={item.id} style={styles.card}>
            <View style={styles.cardTop}>
              <View style={{ flex: 1 }}>
                <Text style={styles.category}>{item.category.toLocaleUpperCase('en-IN')} · OPENSTREETMAP</Text>
                <Text style={styles.name}>{item.name}</Text>
                <Text style={styles.address}>⌖  {item.location}</Text>
                <Text style={styles.distance}>{item.distanceKm < 1 ? `${Math.round(item.distanceKm * 1000)} m from your approximate search point` : `${item.distanceKm.toFixed(1)} km from your approximate search point`}</Text>
              </View>
              <View style={styles.communityBadge}><Text style={styles.communityBadgeText}>COMMUNITY{ '\n' }LISTING</Text></View>
            </View>
            <View style={styles.details}>
              {item.phone ? <Text style={styles.phone}>☎  {item.phone}</Text> : <Text style={styles.altPhone}>Phone not listed</Text>}
              <Text style={styles.hours}>◷  {item.availability}</Text>
              <Text style={styles.services}>{item.services}</Text>
            </View>
            <View style={styles.actions}>
              {item.phone ? <Pressable onPress={() => callNumber(item.phone)} style={({ pressed }) => [styles.actionPrimary, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={`Call ${item.name}`}><Text style={styles.actionPrimaryText}>☎  Call</Text></Pressable> : null}
              <Pressable onPress={() => openDirections(item)} style={({ pressed }) => [styles.actionSecondary, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={`Directions to ${item.name}`}><Text style={styles.actionSecondaryText}>↗  Directions</Text></Pressable>
              <Pressable onPress={() => openExternal(item.website || item.source, onNotice)} style={styles.sourceButton} accessibilityRole="link" accessibilityLabel={`Open map source for ${item.name}`}><Text style={styles.sourceButtonText}>{item.website ? 'Website ↗' : 'Map source ↗'}</Text></Pressable>
            </View>
          </View>
        ))}
        {visibleCommunityListings.length > 100 ? <Text style={styles.limitNote}>Showing the 100 closest matching listings inside the city boundary. Change the search or category to narrow them down.</Text> : null}
      </> : null}

      <Pressable onPress={onUseLocation} disabled={!onUseLocation || locationBusy} style={({ pressed }) => [styles.locationButton, pressed && styles.pressed, locationBusy && styles.disabled]}>
        <Text style={styles.locationIcon}>●</Text>
        <Text style={styles.locationButtonText}>{locationBusy ? 'Getting your location…' : location ? 'Directions will start from your current location' : 'Use my location for directions'}</Text>
      </Pressable>
      <Text style={styles.locationNote}>Your location is used only as the route starting point when you open Maps. EcoGuardian does not track you in the background.</Text>

      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search group, service, or area"
        placeholderTextColor="#8B958D"
        style={styles.search}
        autoCapitalize="none"
        accessibilityLabel="Search trusted local help"
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
        {FILTERS.map((label) => {
          const active = filter === label;
          return <Pressable key={label} onPress={() => setFilter(label)} style={[styles.filterChip, active && styles.filterChipActive]}><Text style={[styles.filterText, active && styles.filterTextActive]}>{label}</Text></Pressable>;
        })}
      </ScrollView>

      {visibleContacts.length ? visibleContacts.map((item) => (
        <View key={item.id} style={styles.card}>
          <View style={styles.cardTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.category}>{item.category.toLocaleUpperCase('en-IN')}</Text>
              <Text style={styles.name}>{item.name}</Text>
              <Text style={styles.address}>⌖  {item.location}</Text>
            </View>
            <View style={styles.verifiedBadge}><Text style={styles.verifiedMark}>✓</Text><Text style={styles.verifiedText}>CONTACT{ '\n' }CHECKED</Text></View>
          </View>
          <View style={styles.details}>
            <Text style={styles.phone}>☎  {item.phoneLabel}</Text>
            {item.alternatePhone ? <Text style={styles.altPhone}>Alt. {item.alternatePhoneLabel}</Text> : null}
            <Text style={styles.hours}>◷  {item.availability}</Text>
            <Text style={styles.services}>{item.services}</Text>
          </View>
          <View style={styles.actions}>
            <Pressable onPress={() => callNumber(item.phone)} style={({ pressed }) => [styles.actionPrimary, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={`Call ${item.name}`}><Text style={styles.actionPrimaryText}>☎  Call</Text></Pressable>
            <Pressable onPress={() => openDirections(item)} style={({ pressed }) => [styles.actionSecondary, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={`Directions to ${item.name}`}><Text style={styles.actionSecondaryText}>↗  Directions</Text></Pressable>
            <Pressable onPress={() => openExternal(item.source, onNotice)} style={styles.sourceButton} accessibilityRole="link" accessibilityLabel={`Open official source for ${item.name}`}><Text style={styles.sourceButtonText}>Official source ↗</Text></Pressable>
          </View>
          <Text style={styles.checkedAt}>Official contact page checked · 1 Nov 2026</Text>
        </View>
      )) : (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyIcon}>⌖</Text>
          <Text style={styles.emptyTitle}>{localContacts.length ? 'No matches in this category' : `No contact-checked directory entries for ${cityName} yet`}</Text>
          <Text style={styles.emptyText}>{localContacts.length ? 'Try another filter or search for a different service.' : 'Choose a city above and search its full mapped boundary for public OpenStreetMap listings.'}</Text>
        </View>
      )}

      <Text style={styles.footer}>“Contact checked” means details were found on an organisation’s own page; it is not a guarantee of availability or endorsement. Community map listings come from OpenStreetMap, are not independently verified, and may be incomplete or outdated. OpenStreetMap public services can be temporarily busy.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  introCard: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: '#EAF3E9', borderColor: '#D8E8D4', borderWidth: 1, borderRadius: 15, padding: 13, marginBottom: 10 },
  introIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: '#D4EAC6', alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  introIconText: { color: '#28563A', fontSize: 17, fontWeight: '900' },
  introTitle: { color: '#183D2D', fontSize: 13, fontWeight: '900' },
  introText: { color: '#607462', fontSize: 10, lineHeight: 14, marginTop: 4 },
  locationButton: { minHeight: 38, borderRadius: 11, backgroundColor: '#F0F6EE', borderWidth: 1, borderColor: '#DCE9D8', paddingHorizontal: 11, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', marginBottom: 2 },
  locationIcon: { color: '#29834D', fontSize: 12, marginRight: 7 },
  locationButtonText: { color: '#365E3F', fontSize: 10, fontWeight: '800' },
  locationNote: { color: '#879289', fontSize: 9, lineHeight: 12, marginBottom: 10 },
  findCityButton: { minHeight: 43, borderRadius: 12, backgroundColor: '#183D2D', paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 5 },
  findCityIcon: { color: '#D8F078', fontSize: 17, fontWeight: '900', marginRight: 8 },
  findCityText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  privacyNote: { color: '#879289', fontSize: 9, lineHeight: 13, marginBottom: 8 },
  searchStatus: { backgroundColor: '#F0F6EE', borderRadius: 10, padding: 9, marginBottom: 9 },
  searchStatusText: { color: '#3A6244', fontSize: 10, lineHeight: 14, fontWeight: '700' },
  communityHeading: { color: '#6C806D', fontSize: 9, fontWeight: '900', letterSpacing: 0.7, marginBottom: 8, marginTop: 2 },
  communityBadge: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF4D7', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 7, marginLeft: 8 },
  communityBadgeText: { color: '#90620A', fontSize: 7, fontWeight: '900', letterSpacing: 0.3, textAlign: 'center' },
  distance: { color: '#69806A', fontSize: 9, fontWeight: '700', marginTop: 4 },
  limitNote: { color: '#79867C', fontSize: 9, lineHeight: 13, marginTop: -4, marginBottom: 9 },
  search: { minHeight: 42, borderRadius: 11, borderWidth: 1, borderColor: '#E2E8DE', backgroundColor: '#FFFFFF', paddingHorizontal: 11, color: '#26392D', fontSize: 11, marginBottom: 9 },
  filterRow: { flexDirection: 'row', alignItems: 'center', paddingBottom: 10 },
  filterChip: { borderRadius: 18, borderWidth: 1, borderColor: '#DDE5DA', backgroundColor: '#FFFFFF', paddingVertical: 7, paddingHorizontal: 10, marginRight: 6 },
  filterChipActive: { backgroundColor: '#183D2D', borderColor: '#183D2D' },
  filterText: { color: '#66766A', fontSize: 10, fontWeight: '700' },
  filterTextActive: { color: '#FFFFFF' },
  card: { backgroundColor: '#FFFFFF', borderColor: '#E6EBE3', borderWidth: 1, borderRadius: 16, padding: 12, marginBottom: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start' },
  category: { color: '#849381', fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  name: { color: '#183D2D', fontSize: 13, fontWeight: '900', marginTop: 4 },
  address: { color: '#748076', fontSize: 10, lineHeight: 14, marginTop: 4 },
  verifiedBadge: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#EAF4E8', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 6, marginLeft: 8 },
  verifiedMark: { color: '#3B874C', fontSize: 12, fontWeight: '900' },
  verifiedText: { color: '#3B7546', fontSize: 7, fontWeight: '900', letterSpacing: 0.4, textAlign: 'center', marginTop: 1 },
  details: { borderTopWidth: 1, borderTopColor: '#EFF2EC', marginTop: 9, paddingTop: 8 },
  phone: { color: '#254632', fontSize: 11, fontWeight: '900' },
  altPhone: { color: '#617568', fontSize: 10, marginTop: 3, marginLeft: 3 },
  hours: { color: '#66766A', fontSize: 10, fontWeight: '700', marginTop: 5 },
  services: { color: '#748076', fontSize: 10, lineHeight: 14, marginTop: 6 },
  actions: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  actionPrimary: { flex: 1, minHeight: 36, borderRadius: 10, backgroundColor: '#183D2D', alignItems: 'center', justifyContent: 'center', marginRight: 6 },
  actionPrimaryText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  actionSecondary: { flex: 1, minHeight: 36, borderRadius: 10, backgroundColor: '#EEF5EA', alignItems: 'center', justifyContent: 'center' },
  actionSecondaryText: { color: '#315A3A', fontSize: 10, fontWeight: '900' },
  sourceButton: { paddingHorizontal: 7, minHeight: 35, justifyContent: 'center' },
  sourceButtonText: { color: '#67806A', fontSize: 9, fontWeight: '800' },
  checkedAt: { color: '#99A399', fontSize: 8, marginTop: 7 },
  emptyCard: { alignItems: 'center', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E6EBE3', borderRadius: 15, padding: 18, marginBottom: 10 },
  emptyIcon: { color: '#81A36B', fontSize: 26, marginBottom: 5 },
  emptyTitle: { color: '#294D35', fontSize: 12, fontWeight: '900', textAlign: 'center' },
  emptyText: { color: '#79867C', fontSize: 10, lineHeight: 14, textAlign: 'center', marginTop: 5 },
  footer: { color: '#879289', fontSize: 9, lineHeight: 13, marginTop: 1, marginBottom: 12 },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.65 },
});
