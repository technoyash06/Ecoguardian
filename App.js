import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  ActivityIndicator,
  Image,
  Linking,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { supabase } from './lib/supabase';
import AuthScreen from './components/AuthScreen';
import ProfileOnboarding from './components/ProfileOnboarding';
import ProfileAvatar from './components/ProfileAvatar';
import { resolveProfileAvatar, resolveProfileAvatars } from './lib/profileAvatars';
import FriendsHub from './components/FriendsHub';
import RescueAdventure from './components/RescueAdventure';
import RescueMap from './components/RescueMap';
import TrustedHelpDirectory from './components/TrustedHelpDirectory';
import PlaceSearch from './components/PlaceSearch';
import AIChatbot from './components/AIChatbot';
import AnimalExplorerEmbed from './components/AnimalExplorerEmbed';
import { ANIMAL_EXPLORER_URL, WILDLIFE_IDENTIFIER_URL } from './components/animalExplorerConfig';
import { hasValidCoordinates, mapCenterForCity } from './components/mapUrl';
import { hideDeskling, installDesklingEmbed, noteDesklingActivity, reactDeskling, showDeskling } from './lib/deskling';
import DesklingNativeWidget from './components/DesklingNativeWidget';
import DesklingCompanion from './components/DesklingCompanion';

const C = {
  forest: '#183D2D', forest2: '#24543E', leaf: '#B9E77D', paper: '#F6F6F1',
  white: '#FFFFFF', ink: '#18241D', muted: '#78847B', line: '#E8ECE5',
  mint: '#EAF3E9', orange: '#EF895F', gold: '#EBC36B', paleOrange: '#FFF0E8',
};

const photo = (id, width = 700) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&q=82`;
const AVATAR = photo('photo-1534528741775-53994a69daeb', 140);
const STORAGE_KEY = 'ecoguardian-device-data-v2';
const GUIDE_SEEN_KEY = 'ecoguardian-app-guide-seen-v1';
const AI_CHAT_AVAILABLE = Platform.OS === 'ios' || Platform.OS === 'macos' || (Platform.OS === 'web' && typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test((navigator.platform || '') + ' ' + (navigator.userAgent || '')));
const REPORT_STATUSES = ['New report', 'Help on the way', 'Animal safe', 'Resolved'];
const normalizeReportStatus = (status) => {
  if (REPORT_STATUSES.includes(status)) return status;
  if (status === 'Being cared for' || status === 'Rescuer responding') return 'Help on the way';
  if (status === 'Care needed' || status === 'Needs help') return 'New report';
  if (status === 'Safe') return 'Animal safe';
  if (status === 'Closed') return 'Resolved';
  return 'New report';
};
const dateKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const GUIDE_STEPS = [
  { tab: 'Home', eyebrow: 'START HERE', title: 'Report an animal in need', body: 'Use the green Report an animal button or Explore your Mark. Add a photo, search for the place, and attach GPS when rescuers need the exact pin.', action: 'Home' },
  { tab: 'Rescue', rescueView: 'Map', eyebrow: 'RESCUE MAP', title: 'Find reports and get directions', body: 'Red pins mark animal reports. Green shows your location when you choose to share it. Search a place, open a report, then choose directions to navigate there.', action: 'Rescue map' },
  { tab: 'Rescue', rescueView: 'Help', eyebrow: 'LOCAL RESPONDERS', title: 'Call trusted local help', body: 'Open Trusted local help to find rescue groups, vets, and wildlife responders. Use Call or Directions on a listing to contact them.', action: 'Trusted local help' },
  { tab: 'Discover', discoverMode: 'Adopt & foster', eyebrow: 'ADOPT & FOSTER', title: 'Meet animals looking for care', body: 'Browse rescue partner listings, save an animal, and open its profile to learn about meeting or fostering.', action: 'Discover' },
  { tab: 'Wildlife', eyebrow: 'WILDLIFE LEARNING', title: 'Explore species and identify wildlife', body: 'Animal Explorer opens the species guide. Wildlife Identifier helps you examine an animal from a photo; treat its result as a starting point and ask a qualified responder when safety matters.', action: 'Wildlife' },
  { tab: 'Community', eyebrow: 'MESSAGES & CALLS', title: 'Talk to rescuers and your groups', body: 'Together opens Messages. Find an account by @handle, then choose Voice or Video. Groups & calls contains group chat, meetings, and alerts. A group call opens automatically after another person accepts.', action: 'Together' },
  { tab: 'Game', eyebrow: 'LEARN BY PLAYING', title: 'Practice kinder ways to help', body: 'Wildlife Trail has short learning missions. Completing a mission adds points to your Impact page.', action: 'Wildlife Trail' },
  { tab: 'Impact', impactTab: 'Friends', eyebrow: 'YOUR RESCUE STORY', title: 'See friends, badges, and your profile', body: 'Impact has Friends, Rankings, and About. About includes your profile, avatar, city, age and badges. Use Safety in a conversation to block or report an account.', action: 'Impact' },
  { tab: 'Companion', eyebrow: 'YOUR DESKLING', title: 'Set up Milo and your day', body: 'Choose Milo’s reminder preferences, plan tasks, prepare meeting notes, and review local memories.', action: 'Milo’s companion center' },
  { tab: 'Chatbot', eyebrow: 'ASK ECOGUARDIAN', title: 'Get help finding your way around', body: 'AI Chat opens the EcoGuardian chatbot. For an urgent animal emergency, contact a verified local responder instead of relying on chatbot advice.', action: 'AI Chat' },
].filter((step) => AI_CHAT_AVAILABLE || step.tab !== 'Chatbot');
const mergeReports = (current, incoming) => {
  const byId = new Map();
  [...current, ...incoming].filter((item) => item && item.source !== 'sample').forEach((item) => {
    const id = String(item.id);
    byId.set(id, { ...byId.get(id), ...item, priority: normalizeReportStatus(item.priority) });
  });
  return [...byId.values()].sort((a, b) => new Date(b.createdAt || b.timeReported || 0) - new Date(a.createdAt || a.timeReported || 0));
};
const RESCUE_PHOTO_BUCKET = 'rescue-report-photos';
const mapSharedReport = (row, exactLocation = null) => {
  const approximateLatitude = row.approximate_latitude ?? row.latitude ?? null;
  const approximateLongitude = row.approximate_longitude ?? row.longitude ?? null;
  const description = row.description || '';
  const placePin = /^Approximate place center/i.test(description);
  const approximatePlace = row.approximate_location_area || row.location_area || 'Approximate area';
  return { id: String(row.id), name: row.animal_name || 'Animal', type: row.report_type, place: exactLocation?.location_area || approximatePlace, approximatePlace, distance: 'live', time: 'shared live', priority: normalizeReportStatus(row.status), statusUpdatedAt: row.status_updated_at || row.created_at, statusUpdatedBy: row.status_updated_by || '', createdBy: row.created_by || '', image: row.image_url || '', helpers: row.helper_count || 0, description, locationApproximate: !exactLocation || placePin, locationExact: !!exactLocation && !placePin, locationRestricted: !!exactLocation, action: row.action_needed || '', amount: row.animal_count || 1, timeReported: row.observed_at || '', createdAt: row.created_at, approximateLatitude, approximateLongitude, latitude: exactLocation?.latitude ?? approximateLatitude, longitude: exactLocation?.longitude ?? approximateLongitude, source: 'shared' };
};
const hydrateSharedReport = async (client, row, exactLocation = null) => {
  const report = mapSharedReport(row, exactLocation);
  if (!row.image_path) return report;
  const { data, error } = await client.storage.from(RESCUE_PHOTO_BUCKET).createSignedUrl(row.image_path, 3600);
  return { ...report, image: error ? report.image : data?.signedUrl || report.image };
};
const base64ToArrayBuffer = (base64) => {
  if (typeof globalThis.atob !== 'function') throw new Error('This device cannot prepare the selected image for upload.');
  const binary = globalThis.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
};
const mapSharedPost = (row) => ({ id: String(row.id), text: row.body, author: row.author_name || 'Rescue neighbor', createdAt: row.created_at, source: 'shared' });
const mapSharedAnimal = (row) => ({ id: String(row.id), name: row.name, kind: row.species, age: row.age || 'Age unknown', sex: row.sex || 'Not listed', place: row.location_area, note: row.note || 'Contact the rescue partner for details.', status: row.status || 'Ask partner', category: row.category || 'Adoption', image: row.image_url || '', tag: row.category === 'Foster' ? 'foster' : 'adopt', isSample: false });
const completeAuthCallback = async (client, rawUrl) => {
  const callback = new URL(rawUrl);
  if (callback.protocol !== 'kindred:' || callback.hostname !== 'auth' || callback.pathname !== '/callback') return null;
  const code = callback.searchParams.get('code');
  if (code) {
    const { data, error } = await client.auth.exchangeCodeForSession(code);
    if (error) throw error;
    return data?.session || null;
  }
  const callbackParams = new URLSearchParams(callback.hash.replace(/^#/, ''));
  const accessToken = callbackParams.get('access_token');
  const refreshToken = callbackParams.get('refresh_token');
  if (!accessToken || !refreshToken) return null;
  const { data, error } = await client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
  if (error) throw error;
  return data?.session || null;
};

function Label({ children, style }) {
  return <Text style={[styles.label, style]}>{children}</Text>;
}

function AppButton({ children, onPress, variant = 'dark', small = false, style, textStyle }) {
  const buttonStyle = variant === 'lime' ? styles.buttonLime : variant === 'soft' ? styles.buttonSoft : variant === 'outline' ? styles.buttonOutline : styles.buttonDark;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.button, buttonStyle, small && styles.buttonSmall, style, pressed && styles.pressed]}>
      <Text style={[styles.buttonText, variant === 'lime' && styles.buttonTextDark, variant === 'soft' && styles.buttonTextDark, variant === 'outline' && styles.buttonTextDark, small && styles.buttonTextSmall, textStyle]}>{children}</Text>
    </Pressable>
  );
}

function SectionHeading({ title, subtitle, action, onAction }) {
  return (
    <View style={styles.sectionHeading}>
      <View style={{ flex: 1 }}><Text style={styles.sectionTitle}>{title}</Text>{subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}</View>
      {action ? <Pressable onPress={onAction}><Text style={styles.linkText}>{action}  ›</Text></Pressable> : null}
    </View>
  );
}

function Pill({ children, tone = 'orange' }) {
  return <View style={[styles.pill, tone === 'green' ? styles.pillGreen : tone === 'gold' ? styles.pillGold : styles.pillOrange]}><Text style={[styles.pillText, tone === 'green' ? styles.pillTextGreen : tone === 'gold' ? styles.pillTextGold : styles.pillTextOrange]}>{children}</Text></View>;
}

function BackendNotice({ status }) {
  const live = status === 'live';
  const privacyRequired = status === 'privacy-required';
  const label = live ? 'LIVE · reports, community posts, and partner listings' : privacyRequired ? 'PRIVACY SETUP REQUIRED · live reports paused' : status === 'connecting' ? 'CONNECTING · checking backend' : status === 'error' ? 'LOCAL FALLBACK · backend unavailable' : 'LOCAL MODE · this phone only';
  const detail = live ? 'Reports show approximate public areas; exact pins are limited to the reporter and active helpers.' : privacyRequired ? 'Run supabase/safety_privacy_migration.sql in your Supabase SQL Editor, then restart EcoGuardian to resume sharing.' : 'Reports you create are saved on this device. Sign in with Supabase to share them with other rescuers.';
  return <View style={[styles.backendNotice, live && styles.backendNoticeLive]}><View style={[styles.backendDot, live && styles.backendDotLive]} /><View style={{ flex: 1 }}><Text style={[styles.backendTitle, live && styles.backendTitleLive]}>{label}</Text><Text style={styles.backendSub}>{detail}</Text></View></View>;
}

function AnimalCard({ animal, saved, onSave, onMeet, wide = false }) {
  return (
    <View style={[styles.animalCard, wide && styles.animalCardWide]}>
      <View style={styles.animalImageWrap}>
        {animal.image ? <Image source={{ uri: animal.image }} style={[styles.animalImage, wide && styles.animalImageWide]} /> : <View style={[styles.animalImage, wide && styles.animalImageWide, styles.animalNoPhoto]}><Text style={{ fontSize: 45 }}>🐾</Text></View>}
        <View style={styles.animalTag}><Text style={styles.animalTagText}>{animal.status}</Text></View>
        <Pressable onPress={() => onSave(animal.id)} style={styles.heartButton} accessibilityLabel={saved ? 'Remove from saved animals' : 'Save animal'}><Text style={[styles.heartText, saved && styles.heartActive]}>{saved ? '♥' : '♡'}</Text></Pressable>
      </View>
      <View style={styles.animalCardBody}>
        <View style={styles.animalTitleLine}><Text style={styles.animalName}>{animal.name}</Text><Text style={styles.animalAge}>{animal.age}</Text></View>
        <Text style={styles.animalMeta}>{animal.kind} · {animal.sex}</Text>
        <Text style={styles.animalLocation}>⌖  {animal.place}  ·  Rescue profile</Text><Text style={styles.sourceLabel}>Published partner listing</Text>
        <View style={styles.animalCardFoot}><Text numberOfLines={1} style={styles.animalNote}>{animal.note}</Text><AppButton small variant="soft" onPress={() => onMeet(animal)}>{animal.tag === 'foster' ? 'Foster' : 'Meet'}</AppButton></View>
      </View>
    </View>
  );
}

export default function App() {
  const desklingWelcomeSent = useRef(false);
  useEffect(() => {
    installDesklingEmbed();
  }, []);
  const [authSession, setAuthSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [userProfile, setUserProfile] = useState(null);
  const [profilePreferences, setProfilePreferences] = useState(null);
  const [profileSetupStatus, setProfileSetupStatus] = useState('loading');
  const [profileSetupUserId, setProfileSetupUserId] = useState('');
  const [profileSetupError, setProfileSetupError] = useState('');
  const [profileReloadKey, setProfileReloadKey] = useState(0);
  const [profileEditOpen, setProfileEditOpen] = useState(false);
  const [leaderboard, setLeaderboard] = useState([]);
  const [tab, setTab] = useState('Home');
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleDesklingMenu = (event) => {
      const command = event?.detail;
      if (command === 'companion') setTab('Companion');
      else if (command === 'hide') hideDeskling();
      else if (command === 'show') showDeskling();
      else if (command === 'greet') reactDeskling('greet');
    };
    window.addEventListener('ecoguardian:menu', handleDesklingMenu);
    return () => window.removeEventListener('ecoguardian:menu', handleDesklingMenu);
  }, []);

  const [discoverMode, setDiscoverMode] = useState('Adopt & foster');
  const [animalExplorerMode, setAnimalExplorerMode] = useState('Species explorer');
  const [rescueFilter, setRescueFilter] = useState('All');
  const [rescueView, setRescueView] = useState('Map');
  const [animalFilter, setAnimalFilter] = useState('All');
  const [reportOpen, setReportOpen] = useState(false);
  const [reportType, setReportType] = useState('');
  const [reportSpecies, setReportSpecies] = useState('');
  const [reportLocation, setReportLocation] = useState('');
  const [reportAction, setReportAction] = useState('Needs rescue advice');
  const [reportAmount, setReportAmount] = useState('1');
  const [reportDescription, setReportDescription] = useState('');
  const [reportPhoto, setReportPhoto] = useState('');
  const [reportPhotoBase64, setReportPhotoBase64] = useState('');
  const [reportPhotoMime, setReportPhotoMime] = useState('image/jpeg');
  const [reportCoordinates, setReportCoordinates] = useState(null);
  const [locationBusy, setLocationBusy] = useState(false);
  const [mapSearchQuery, setMapSearchQuery] = useState('');
  const [mapSearchPlace, setMapSearchPlace] = useState(null);
  const [currentMapLocation, setCurrentMapLocation] = useState(null);
  const [mapLocationBusy, setMapLocationBusy] = useState(false);
  const [selectedMapReportId, setSelectedMapReportId] = useState('');
  const [reports, setReports] = useState([]);
  const [sharedPosts, setSharedPosts] = useState([]);
  const [sharedAnimals, setSharedAnimals] = useState([]);
  const [saved, setSaved] = useState({});
  const [helped, setHelped] = useState({});
  const [liked, setLiked] = useState({});
  const [attending, setAttending] = useState({});
  const [missionDate, setMissionDate] = useState('');
  const [bonusDate, setBonusDate] = useState('');
  const [dailyStreak, setDailyStreak] = useState(0);
  const [activity, setActivity] = useState([]);
  const [cleanedItems, setCleanedItems] = useState([]);
  const [companion, setCompanion] = useState('🐶');
  const [outfit, setOutfit] = useState('Rescue vest');
  const [backdrop, setBackdrop] = useState('Forest');
  const [impactTab, setImpactTab] = useState('About');
  const [appDataReady, setAppDataReady] = useState(false);
  const [guideLoaded, setGuideLoaded] = useState(false);
  const [guideSeen, setGuideSeen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideIndex, setGuideIndex] = useState(0);
  const [backendStatus, setBackendStatus] = useState('connecting');
  const [safetyPrivacyReady, setSafetyPrivacyReady] = useState(false);
  const [toast, setToast] = useState('');
  const [feedText, setFeedText] = useState('');
  const [myUpdates, setMyUpdates] = useState([]);
  const userId = authSession?.user?.id || '';
  const canEnterApp = !!authSession || demoMode;
  useEffect(() => {
    if (!canEnterApp || !appDataReady || desklingWelcomeSent.current) return;
    desklingWelcomeSent.current = true;
    reactDeskling('greet');
  }, [canEnterApp, appDataReady]);
  useEffect(() => {
    if (tab === 'Rescue' && rescueView === 'Help') reactDeskling('delivery');
  }, [tab, rescueView]);
  const liveConnected = !!(supabase && authSession?.user && !demoMode);
  const storageKey = `${STORAGE_KEY}-${userId || 'local-preview'}`;
  const todayKey = dateKey();
  const todayLabel = new Date().toLocaleDateString('en-IN', { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase();
  const greeting = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening';
  const missionDone = missionDate === todayKey;
  const claimedToday = bonusDate === todayKey;
  const leafPoints = activity.reduce((total, item) => total + (item.points || 0), 0);
  const reportCount = activity.filter((item) => item.type === 'report submitted').length;
  const rescueJoins = activity.filter((item) => item.type === 'rescue joined').length;
  const communityPosts = activity.filter((item) => item.type === 'community update').length;
  const missionsCompleted = activity.filter((item) => item.type === 'mission').length;
  const visibleReports = useMemo(() => rescueFilter === 'Needs help' ? reports.filter((item) => !['Animal safe', 'Resolved'].includes(item.priority)) : rescueFilter === 'With a rescuer' ? reports.filter((item) => ['Help on the way', 'Animal safe'].includes(item.priority)) : rescueFilter === 'Resolved' ? reports.filter((item) => item.priority === 'Resolved') : reports, [reports, rescueFilter]);
  const mappableReports = useMemo(() => visibleReports.filter((item) => hasValidCoordinates(item.latitude, item.longitude)), [visibleReports]);
  const selectedMapReport = mappableReports.find((item) => String(item.id) === String(selectedMapReportId)) || null;
  const profileMapCenter = mapCenterForCity(userProfile?.city);
  const mapCenter = mapSearchPlace || (selectedMapReport ? { latitude: Number(selectedMapReport.latitude), longitude: Number(selectedMapReport.longitude) } : null) || (mappableReports.length || currentMapLocation ? null : profileMapCenter);
  const mapLabel = mapSearchPlace?.label || (selectedMapReport ? `${selectedMapReport.name} · rescue report` : mappableReports.length || currentMapLocation ? 'Rescue reports and your location' : userProfile?.city || 'Search for a place');
  const allAnimals = useMemo(() => sharedAnimals, [sharedAnimals]);
  const visibleAnimals = useMemo(() => animalFilter === 'All' ? allAnimals : allAnimals.filter((animal) => animal.tag === animalFilter), [allAnimals, animalFilter]);
  const communityFeed = useMemo(() => {
    const byId = new Map([...sharedPosts, ...myUpdates].map((item) => [String(item.id), item]));
    return [...byId.values()].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  }, [sharedPosts, myUpdates]);

  useEffect(() => {
    if (!supabase) { setAuthReady(true); return undefined; }
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      setAuthSession(session);
      if (event === 'PASSWORD_RECOVERY') setPasswordRecoveryMode(true);
      if (session) setDemoMode(false);
      setAuthReady(true);
    });
    let lastCallbackUrl = '';
    let callbackPromise = null;
    const handleAuthCallback = async (rawUrl, desktopCallback = false) => {
      if (!rawUrl || rawUrl === lastCallbackUrl) return callbackPromise;
      lastCallbackUrl = rawUrl;
      callbackPromise = (async () => {
        const callbackUrl = new URL(rawUrl);
        const callbackHash = new URLSearchParams(callbackUrl.hash.replace(/^#/, ''));
        const isPasswordRecovery = callbackUrl.searchParams.get('flow') === 'recovery'
          || callbackUrl.searchParams.get('type') === 'recovery'
          || callbackHash.get('type') === 'recovery';
        const session = await completeAuthCallback(supabase, rawUrl);
        if (active && session) {
          setAuthSession(session);
          setDemoMode(false);
          if (isPasswordRecovery) setPasswordRecoveryMode(true);
        }
        if (desktopCallback && typeof window !== 'undefined') window.history.replaceState({}, document.title, window.location.pathname);
      })();
      try { await callbackPromise; } catch { return null; /* Keep the sign-in screen available if a confirmation link has expired. */ }
      return callbackPromise;
    };
    const linkingSubscription = Platform.OS !== 'web'
      ? Linking.addEventListener('url', ({ url }) => { handleAuthCallback(url); })
      : null;
    const initializeAuth = async () => {
      try {
        if (typeof window !== 'undefined' && window.location.protocol === 'kindred:' && window.location.hostname === 'app') {
          const authCallback = new URL(window.location.href).searchParams.get('auth_callback');
          if (authCallback) await handleAuthCallback(authCallback, true);
        } else if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('flow') === 'recovery') {
          setPasswordRecoveryMode(true);
        } else if (Platform.OS !== 'web') {
          const initialUrl = await Linking.getInitialURL();
          if (initialUrl) await handleAuthCallback(initialUrl);
        }
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (active) { setAuthSession(data.session); setAuthReady(true); }
      } catch {
        if (active) setAuthReady(true);
      }
    };
    initializeAuth();
    return () => { active = false; subscription.unsubscribe(); linkingSubscription?.remove(); };
  }, []);

  useEffect(() => {
    if (!supabase || !userId) { setUserProfile(null); setProfilePreferences(null); setProfileSetupUserId(''); setProfileSetupStatus('complete'); setProfileSetupError(''); setLeaderboard([]); return undefined; }
    let active = true;
    setProfileSetupStatus('loading');
    setProfileSetupError('');
    Promise.all([
      supabase.from('profiles').select('id,handle,display_name,city,avatar_url,avatar_config,impact_points').eq('id', userId).maybeSingle(),
      supabase.from('profiles').select('id,handle,display_name,city,avatar_url,avatar_config,impact_points').order('impact_points', { ascending: false }).limit(50),
      supabase.from('user_preferences').select('age,age_range,daily_goal_minutes,onboarding_completed').eq('user_id', userId).maybeSingle(),
    ]).then(async ([profileResult, leaderboardResult, preferencesResult]) => {
      if (!active) return;
      if (profileResult.data) setUserProfile(await resolveProfileAvatar(supabase, profileResult.data));
      if (leaderboardResult.data) setLeaderboard(await resolveProfileAvatars(supabase, leaderboardResult.data));
      if (preferencesResult.data) setProfilePreferences(preferencesResult.data);
      if (profileResult.error || preferencesResult.error) {
        setProfileSetupError(profileResult.error?.message || preferencesResult.error?.message || 'Could not load your profile settings.');
        setProfileSetupStatus('error');
      } else if (!profileResult.data) {
        setProfileSetupError('Your account profile is missing. Sign out and sign in again to create it.');
        setProfileSetupStatus('error');
      } else {
        setProfileSetupStatus(preferencesResult.data?.onboarding_completed ? 'complete' : 'required');
      }
      setProfileSetupUserId(userId);
    }).catch((e) => {
      if (!active) return;
      setProfileSetupError(e.message || 'Could not load your profile settings.');
      setProfileSetupStatus('error');
      setProfileSetupUserId(userId);
    });
    const channel = supabase.channel(`impact-board-${userId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => {
      Promise.all([
        supabase.from('profiles').select('id,handle,display_name,city,avatar_url,avatar_config,impact_points').eq('id', userId).maybeSingle(),
        supabase.from('profiles').select('id,handle,display_name,city,avatar_url,avatar_config,impact_points').order('impact_points', { ascending: false }).limit(50),
      ]).then(async ([profileResult, leaderboardResult]) => {
        if (!active) return;
        if (profileResult.data) setUserProfile(await resolveProfileAvatar(supabase, profileResult.data));
        if (leaderboardResult.data) setLeaderboard(await resolveProfileAvatars(supabase, leaderboardResult.data));
      });
    }).subscribe();
    return () => { active = false; supabase.removeChannel(channel); };
  }, [userId, profileReloadKey]);

  useEffect(() => {
    if (!reportOpen) setReportLocation(userProfile?.city?.trim() || '');
  }, [userProfile?.city, reportOpen]);

  useEffect(() => {
    if (!authReady || !canEnterApp) { setAppDataReady(false); return undefined; }
    let active = true;
    setAppDataReady(false);
    setReports([]); setSaved({}); setHelped({}); setLiked({}); setAttending({}); setMissionDate(''); setBonusDate(''); setDailyStreak(0); setActivity([]); setCleanedItems([]); setCompanion('🐶'); setOutfit('Rescue vest'); setBackdrop('Forest'); setImpactTab('About'); setMyUpdates([]);
    AsyncStorage.getItem(storageKey).then((raw) => {
      if (!active || !raw) return;
      const data = JSON.parse(raw);
      if (data.reports) {
        const safeCache = data.reports.map((report) => report?.source === 'shared'
          ? { ...report, place: report.approximatePlace || 'Approximate area', latitude: report.approximateLatitude ?? null, longitude: report.approximateLongitude ?? null, locationExact: false, locationRestricted: false, locationApproximate: true }
          : report);
        setReports((current) => mergeReports(safeCache, current));
      }
      if (data.saved) setSaved(data.saved);
      if (data.helped) setHelped(data.helped);
      if (data.liked) setLiked(data.liked);
      if (data.attending) setAttending(data.attending);
      if (data.missionDate) setMissionDate(data.missionDate);
      if (data.bonusDate) setBonusDate(data.bonusDate);
      if (data.dailyStreak) setDailyStreak(data.dailyStreak);
      if (data.activity) setActivity(data.activity);
      if (data.cleanedItems && data.cleanupDate === todayKey) setCleanedItems(data.cleanedItems);
      if (data.companion) setCompanion(data.companion);
      if (data.outfit) setOutfit(data.outfit);
      if (data.backdrop) setBackdrop(data.backdrop);
      if (data.impactTab) setImpactTab(data.impactTab);
      if (data.myUpdates) setMyUpdates(data.myUpdates);
    }).catch(() => {}).finally(() => { if (active) setAppDataReady(true); });
    return () => { active = false; };
  }, [authReady, canEnterApp, userId]);

  useEffect(() => {
    if (!appDataReady || !canEnterApp) return;
    const snapshot = { reports, saved, helped, liked, attending, missionDate, bonusDate, dailyStreak, activity, cleanedItems, cleanupDate: todayKey, companion, outfit, backdrop, impactTab, myUpdates };
    AsyncStorage.setItem(storageKey, JSON.stringify(snapshot)).catch(() => {});
  }, [appDataReady, canEnterApp, storageKey, reports, saved, helped, liked, attending, missionDate, bonusDate, dailyStreak, activity, cleanedItems, companion, outfit, backdrop, impactTab, myUpdates, todayKey]);

  useEffect(() => {
    if (!liveConnected) { setSafetyPrivacyReady(false); setBackendStatus('local'); return undefined; }
    let active = true;
    let channel = null;
    let channelReady = false;
    let readsReady = false;
    const updateConnection = () => { if (active && readsReady && channelReady) setBackendStatus('live'); };
    setBackendStatus('connecting');
    const connect = async () => {
      // Fail closed: do not read report rows until Supabase confirms the
      // migration that strips precise coordinates and installs block policies.
      const [locationsProbe, blocksProbe, reportsProbe] = await Promise.all([
        supabase.from('rescue_report_private_locations').select('report_id').limit(1),
        supabase.from('account_blocks').select('blocked_user_id').eq('blocker_id', userId).limit(1),
        supabase.from('account_safety_reports').select('id').limit(1),
      ]);
      if (!active) return;
      if (locationsProbe.error || blocksProbe.error || reportsProbe.error) {
        setSafetyPrivacyReady(false);
        setBackendStatus('privacy-required');
        return;
      }
      setSafetyPrivacyReady(true);
      const [reportsResult, postsResult, animalsResult, helpersResult] = await Promise.all([
        supabase.from('rescue_reports').select('*').order('created_at', { ascending: false }).limit(100),
        supabase.from('community_posts').select('*').order('created_at', { ascending: false }).limit(100),
        supabase.from('animal_profiles').select('*').eq('is_published', true).order('created_at', { ascending: false }).limit(100),
        supabase.from('report_helpers').select('report_id').eq('user_id', userId).in('status', ['responding', 'arrived']),
      ]);
      if (!active) return;
      if (reportsResult.error || postsResult.error || animalsResult.error || helpersResult.error) { setBackendStatus('error'); return; }
      const sharedReportIds = (reportsResult.data || []).map((row) => String(row.id));
      let privateLocations = [];
      if (sharedReportIds.length) {
        const result = await supabase.from('rescue_report_private_locations').select('report_id,latitude,longitude,location_area').in('report_id', sharedReportIds);
        if (result.error) { setBackendStatus('privacy-required'); setSafetyPrivacyReady(false); return; }
        privateLocations = result.data || [];
      }
      const locationsByReport = new Map(privateLocations.map((location) => [String(location.report_id), location]));
      const hydratedReports = await Promise.all((reportsResult.data || []).map((row) => hydrateSharedReport(supabase, row, locationsByReport.get(String(row.id)) || null)));
      if (!active) return;
      readsReady = true;
      if (hydratedReports.length) setReports((current) => mergeReports(current, hydratedReports));
      const helpingIds = new Set((helpersResult.data || []).map((row) => String(row.report_id)));
      setHelped((current) => {
        const next = { ...current };
        sharedReportIds.forEach((id) => { next[id] = helpingIds.has(id); });
        return next;
      });
      if (postsResult.data?.length) setSharedPosts(postsResult.data.map(mapSharedPost));
      if (animalsResult.data?.length) setSharedAnimals(animalsResult.data.map(mapSharedAnimal));
      updateConnection();
      channel = supabase.channel('kindred-rescue-reports')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'rescue_reports' }, async (payload) => {
          if (!active) return;
          if (payload.eventType === 'DELETE') setReports((current) => current.filter((item) => String(item.id) !== String(payload.old.id)));
          else {
            const { data: exactLocation } = await supabase.from('rescue_report_private_locations').select('report_id,latitude,longitude,location_area').eq('report_id', String(payload.new.id)).maybeSingle();
            const report = await hydrateSharedReport(supabase, payload.new, exactLocation || null);
            if (active) setReports((current) => mergeReports(current, [report]));
          }
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'report_helpers', filter: `user_id=eq.${userId}` }, (payload) => {
          if (!active) return;
          const row = payload.eventType === 'DELETE' ? payload.old : payload.new;
          const reportId = String(row?.report_id || '');
          if (reportId) {
            const isActiveHelper = payload.eventType !== 'DELETE' && ['responding', 'arrived'].includes(row?.status);
            setHelped((current) => ({ ...current, [reportId]: isActiveHelper }));
            if (!isActiveHelper) setReports((current) => current.map((item) => String(item.id) === reportId && item.createdBy !== userId
              ? { ...item, latitude: item.approximateLatitude ?? item.latitude, longitude: item.approximateLongitude ?? item.longitude, place: item.approximatePlace || item.place, locationExact: false, locationRestricted: false, locationApproximate: true }
              : item));
          }
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'community_posts' }, (payload) => {
          if (!active) return;
          if (payload.eventType === 'DELETE') setSharedPosts((current) => current.filter((item) => String(item.id) !== String(payload.old.id)));
          else setSharedPosts((current) => [mapSharedPost(payload.new), ...current.filter((item) => String(item.id) !== String(payload.new.id))]);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'animal_profiles' }, (payload) => {
          if (!active) return;
          if (payload.eventType === 'DELETE' || payload.new?.is_published === false) setSharedAnimals((current) => current.filter((item) => String(item.id) !== String((payload.old || payload.new).id)));
          else setSharedAnimals((current) => [mapSharedAnimal(payload.new), ...current.filter((item) => String(item.id) !== String(payload.new.id))]);
        })
        .subscribe((status) => { if (status === 'SUBSCRIBED') { channelReady = true; updateConnection(); } if (active && status === 'CHANNEL_ERROR') setBackendStatus('error'); });
    };
    connect().catch(() => { if (active) setBackendStatus('error'); });
    return () => { active = false; if (channel) supabase.removeChannel(channel); };
  }, [liveConnected, userId]);

  const notify = (message) => {
    setToast(message);
    setTimeout(() => setToast(''), 2400);
  };
  const recordActivity = (type, points = 0) => {
    const event = { id: `${Date.now()}-${type}`, type, points, at: new Date().toISOString() };
    setActivity((current) => [event, ...current]);
    if (supabase && userId && points > 0) supabase.from('impact_events').insert({ id: event.id, user_id: userId, event_type: type, points }).then(({ error }) => { if (error && error.code !== '23505') setBackendStatus('error'); });
  };
  const completeMission = () => {
    if (missionDone) return notify('Today’s kindness mission is already complete.');
    setMissionDate(todayKey);
    recordActivity('mission', 40);
    notify('Kindness mission complete · +40 leaf points!');
  };
  const claimDailyBonus = () => {
    if (claimedToday) return notify('You already collected today’s kindness bonus.');
    const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
    setDailyStreak((current) => bonusDate === dateKey(yesterday) ? current + 1 : 1);
    setBonusDate(todayKey);
    recordActivity('daily bonus', 10);
    notify('Daily kindness bonus collected · +10 leaf points!');
  };
  const completeGameMission = (type, points) => {
    if (activity.some((item) => item.type === type)) return notify('You already earned this mission reward.');
    recordActivity(type, points);
    notify(`Mission complete · +${points} leaf points!`);
  };
  const collectCleanup = (item) => {
    if (cleanedItems.includes(item)) return;
    const next = [...cleanedItems, item];
    setCleanedItems(next);
    if (next.length >= 6) {
      recordActivity('habitat cleanup', 25);
      notify('Beach clean-up complete · +25 leaf points!');
    } else notify(`Picked up ${next.length} of 6 items.`);
  };
  const toggleSaved = (id) => {
    setSaved((current) => ({ ...current, [id]: !current[id] }));
    notify(saved[id] ? 'Removed from your saved animals.' : 'Saved to your animal list.');
  };
  const askToMeet = (animal) => { recordActivity('adoption interest', 5); notify(`Your interest in ${animal.name} was saved on this phone.`); };
  const openReportDirections = (report, coordinates = report) => {
    const hasPin = hasValidCoordinates(coordinates?.latitude, coordinates?.longitude);
    const destination = hasPin ? `${Number(coordinates.latitude)},${Number(coordinates.longitude)}` : String(report?.place || '').trim();
    if (!destination) return notify('This report has no map pin or searchable location yet.');
    const origin = hasValidCoordinates(currentMapLocation?.latitude, currentMapLocation?.longitude)
      ? `&origin=${encodeURIComponent(`${currentMapLocation.latitude},${currentMapLocation.longitude}`)}`
      : '';
    const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}${origin}`;
    Linking.openURL(directionsUrl).catch(() => notify('Could not open a directions app. Try again or search the report location in Maps.'));
  };
  const toggleHelp = async (id) => {
    const report = reports.find((item) => String(item.id) === String(id));
    if (!report) return;
    const alreadyHelping = !!helped[id];
    let latitude = report.latitude;
    let longitude = report.longitude;
    let exactPinAllowed = !!report.locationExact || report.createdBy === userId;
    if (supabase && userId && report.source === 'shared') {
      if (!safetyPrivacyReady) return notify('Run the safety/privacy migration in Supabase before joining a shared rescue.');
      if (alreadyHelping) {
        const { error } = await supabase.from('report_helpers').delete().eq('report_id', String(id)).eq('user_id', userId);
        if (error) return notify('Could not leave the live volunteer list. Please try again.');
        setHelped((current) => ({ ...current, [id]: false }));
        if (report.createdBy !== userId) {
          latitude = report.approximateLatitude ?? report.latitude;
          longitude = report.approximateLongitude ?? report.longitude;
          exactPinAllowed = false;
          setReports((current) => current.map((item) => String(item.id) === String(id) ? { ...item, latitude, longitude, place: item.approximatePlace || item.place, locationExact: false, locationRestricted: false, locationApproximate: true } : item));
        }
      } else {
        const { error } = await supabase.from('report_helpers').insert({ report_id: String(id), user_id: userId, status: 'responding' });
        if (error && error.code !== '23505') return notify('Could not join the live volunteer list. Please try again.');
        setHelped((current) => ({ ...current, [id]: true }));
        if (error?.code === '23505') {
          const { data: currentHelper } = await supabase.from('report_helpers').select('status').eq('report_id', String(id)).eq('user_id', userId).maybeSingle();
          if (!currentHelper || !['responding', 'arrived'].includes(currentHelper.status)) {
            setHelped((current) => ({ ...current, [id]: false }));
            return notify('Could not confirm your helper access. Use the approximate area while we refresh.');
          }
        }
        const { data: exactLocation } = await supabase.from('rescue_report_private_locations').select('latitude,longitude,location_area').eq('report_id', String(id)).maybeSingle();
        if (exactLocation) {
          latitude = exactLocation.latitude;
          longitude = exactLocation.longitude;
          exactPinAllowed = true;
          setReports((current) => current.map((item) => String(item.id) === String(id) ? { ...item, latitude, longitude, place: exactLocation.location_area || item.place, locationExact: !item.description?.startsWith('Approximate place center'), locationRestricted: true, locationApproximate: !!item.description?.startsWith('Approximate place center') } : item));
        } else { exactPinAllowed = false; latitude = report.approximateLatitude ?? report.latitude; longitude = report.approximateLongitude ?? report.longitude; }
        recordActivity('rescue joined', 10);
        if (report.priority === 'New report') await updateReportStatus(id, 'Help on the way', true, false);
      }
    } else if (alreadyHelping) {
      setHelped((current) => ({ ...current, [id]: false }));
    } else {
      setHelped((current) => ({ ...current, [id]: true }));
      recordActivity('rescue joined', 10);
    }
    if (!alreadyHelping && report.source !== 'shared' && report.priority === 'New report') updateReportStatus(id, 'Help on the way', false, false);
    if (!alreadyHelping) reactDeskling('deal');
    const hasPin = hasValidCoordinates(latitude, longitude);
    openReportDirections(report, { latitude, longitude });
    const targetText = hasPin && exactPinAllowed
      ? report.locationApproximate ? `the restricted approximate place pin (${report.place})` : 'the restricted rescue pin'
      : `the approximate reported area (${report.place})`;
    notify(alreadyHelping ? `You left the response list. Directions to ${targetText} are open.` : `You joined this rescue. Directions to ${targetText} are open.`);
  };
  const updateReportStatus = async (id, nextStatus, responderJustJoined = false, reactToUpdate = true) => {
    const report = reports.find((item) => String(item.id) === String(id));
    if (!report || !REPORT_STATUSES.includes(nextStatus) || report.priority === nextStatus) return;
    const canUpdateShared = report.createdBy === userId || !!helped[id] || responderJustJoined;
    if (report.source === 'shared' && (!userId || !canUpdateShared)) return notify('Only the person who reported this or a rescuer who joined can update its status.');
    const previousStatus = report.priority;
    const previousUpdatedAt = report.statusUpdatedAt;
    const updatedAt = new Date().toISOString();
    setReports((current) => current.map((item) => String(item.id) === String(id) ? { ...item, priority: nextStatus, statusUpdatedAt: updatedAt } : item));
    if (report.source !== 'shared') {
      if (reactToUpdate) reactDeskling('stock');
      return notify(`Report status changed to “${nextStatus}”.`);
    }
    if (!supabase) return;
    const { data, error } = await supabase.from('rescue_reports').update({ status: nextStatus, status_updated_at: updatedAt, status_updated_by: userId }).eq('id', String(id)).select('id').maybeSingle();
    if (error || !data) {
      setReports((current) => current.map((item) => String(item.id) === String(id) && item.priority === nextStatus ? { ...item, priority: previousStatus, statusUpdatedAt: previousUpdatedAt } : item));
      notify('Could not save the shared status. Check your connection and confirm the report lifecycle migration is installed in Supabase.');
      return;
    }
    if (reactToUpdate) reactDeskling('stock');
    notify(`Rescue status updated: ${nextStatus}.`);
  };
  const toggleEvent = (id) => {
    setAttending((current) => ({ ...current, [id]: !current[id] }));
    if (!attending[id]) recordActivity('volunteer event interest', 5);
    notify(attending[id] ? 'You left this event list.' : 'Event interest saved on this phone.');
  };

  const chooseImage = async (useCamera) => {
    try {
      if (useCamera) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) return Alert.alert('Camera permission needed', 'Allow camera access to take a photo for this rescue report.');
      }
      const result = useCamera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.72, base64: true })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.72, base64: true });
      if (!result.canceled && result.assets?.[0]?.uri) {
        setReportPhoto(result.assets[0].uri);
        setReportPhotoBase64(result.assets[0].base64 || '');
        setReportPhotoMime(result.assets[0].mimeType || 'image/jpeg');
      }
    } catch (error) {
      Alert.alert('Could not open photos', 'Please try again or continue without a photo.');
    }
  };

  const captureReportLocation = async () => {
    setLocationBusy(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Location permission needed', 'Allow location while using EcoGuardian to attach a precise rescue pin. You can still report a public landmark without it.');
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const pin = { latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy, source: 'gps' };
      let publicArea = 'Approximate area';
      try {
        const [address] = await Location.reverseGeocodeAsync({ latitude: pin.latitude, longitude: pin.longitude });
        publicArea = address?.district || address?.subregion || address?.city || address?.region || publicArea;
        if (publicArea !== 'Approximate area') setReportLocation(`${publicArea}${address?.region && publicArea !== address.region ? `, ${address.region}` : ''}`.slice(0, 120));
      } catch (_) { /* Exact coordinates are still available even if reverse lookup is offline. */ }
      setReportCoordinates({ ...pin, publicArea });
      notify('GPS pin attached. The public report will show only an approximate area.');
    } catch (_) {
      Alert.alert('Could not get your location', 'Check location services and try again, or enter a public landmark instead.');
    } finally { setLocationBusy(false); }
  };

  const showCurrentMapLocation = async (options = {}) => {
    const forHelpSearch = !!options?.forHelpSearch;
    setMapLocationBusy(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Location permission needed', 'Allow location while using EcoGuardian to show your own green map marker. It stays on this device and is not shared with the rescue report.');
        return null;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const exactLocation = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      setCurrentMapLocation(exactLocation);
      setMapSearchPlace(null);
      setSelectedMapReportId('');
      notify(forHelpSearch
        ? 'Your city-wide help search uses a location rounded to about 1 km; exact GPS stays in EcoGuardian.'
        : 'The map uses a location rounded to about 50 metres. Exact GPS stays in EcoGuardian unless you choose Directions.');
      return exactLocation;
    } catch {
      Alert.alert('Could not get your location', 'Check location services and try again. You can still search for a place.');
      return null;
    } finally { setMapLocationBusy(false); }
  };

  const chooseMapPlace = (place) => {
    setMapSearchPlace(place);
    setSelectedMapReportId('');
    notify(`Map centered on ${place.label}.`);
  };

  const submitReport = () => {
    if (!reportType || !reportLocation.trim()) return Alert.alert('A little more detail', 'Choose the kind of help and add a location so local rescuers can respond.');
    if (liveConnected && safetyPrivacyReady && !hasValidCoordinates(reportCoordinates?.latitude, reportCoordinates?.longitude)) return Alert.alert('Choose a safe map pin', 'Select an approximate place from search or attach GPS before sharing a live report. Typed addresses stay on this device until you choose a map pin.');
    const name = reportSpecies.trim() || 'Animal';
    const submittedAt = new Date();
    const userDescription = reportDescription.trim() || 'A neighbor has shared a new rescue report.';
    const locationApproximate = reportCoordinates?.source === 'search';
    const photoBase64 = reportPhotoBase64;
    const photoMime = reportPhotoMime;
    const next = {
      id: `report-${Date.now()}`, name, type: reportType, place: reportLocation.trim(), approximatePlace: reportCoordinates?.publicArea || 'Approximate area', distance: 'on this phone', time: 'just now', source: 'local',
      priority: 'New report', statusUpdatedAt: submittedAt.toISOString(), createdBy: userId, image: reportPhoto, helpers: 0,
      latitude: reportCoordinates?.latitude, longitude: reportCoordinates?.longitude,
      description: locationApproximate ? `Approximate place center, not exact animal GPS. ${userDescription}` : userDescription,
      locationApproximate,
      action: reportAction, amount: Math.min(100, Math.max(1, parseInt(reportAmount, 10) || 1)), timeReported: submittedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), createdAt: submittedAt.toISOString(),
    };
    setReports((current) => [next, ...current]);
    recordActivity('report submitted', 5);
    setReportOpen(false);
    setReportType(''); setReportSpecies(''); setReportLocation(userProfile?.city?.trim() || ''); setReportAction('Needs rescue advice'); setReportAmount('1'); setReportDescription(''); setReportPhoto(''); setReportPhotoBase64(''); setReportCoordinates(null);
    setSelectedMapReportId(next.id);
    setTab('Rescue');
    reactDeskling('cart');
    if (liveConnected && safetyPrivacyReady) {
      setBackendStatus('connecting');
      notify('Report saved here. Sharing with connected rescue teams…');
      let uploadedPhotoPath = null;
      (async () => {
        let imagePath = null;
        if (photoBase64) {
          try {
            const extension = photoMime.includes('png') ? 'png' : photoMime.includes('webp') ? 'webp' : 'jpg';
            imagePath = `${userId}/${next.id}.${extension}`;
            const { error: uploadError } = await supabase.storage.from(RESCUE_PHOTO_BUCKET).upload(imagePath, base64ToArrayBuffer(photoBase64), { contentType: photoMime, upsert: false });
            if (uploadError) throw uploadError;
            uploadedPhotoPath = imagePath;
          } catch { imagePath = null; notify('Photo upload failed; sending the GPS-marked report without a shared photo.'); }
        }
        return supabase.from('rescue_reports').insert({ id: next.id, animal_name: next.name, report_type: next.type, location_area: next.place, approximate_location_area: next.approximatePlace, action_needed: next.action, animal_count: next.amount, description: next.description, observed_at: next.timeReported, status: next.priority, latitude: next.latitude ?? null, longitude: next.longitude ?? null, image_path: imagePath, created_by: userId }).select().single();
      })().then(async ({ data, error }) => {
        if (error) {
          setBackendStatus('error');
          if (uploadedPhotoPath) await supabase.storage.from(RESCUE_PHOTO_BUCKET).remove([uploadedPhotoPath]);
          notify('Report stays on this phone. Backend rejected the sync.');
        } else {
          setBackendStatus('live');
          const savedRow = data || { ...next, id: next.id };
          const { data: exactLocation } = await supabase.from('rescue_report_private_locations').select('report_id,latitude,longitude,location_area').eq('report_id', String(savedRow.id)).maybeSingle();
          const sharedReport = await hydrateSharedReport(supabase, savedRow, exactLocation || null);
          setReports((current) => mergeReports(current, [{ ...sharedReport, image: sharedReport.image || next.image }]));
          notify('Report shared with connected rescue teams.');
        }
      }).catch(() => { setBackendStatus('error'); notify('Report stays on this phone. Backend is unavailable.'); });
    } else if (liveConnected) notify('Report saved on this phone. Run the safety/privacy SQL migration in Supabase before sharing rescue reports.');
    else notify('Report saved on this phone.');
  };

  const saveUpdate = () => {
    if (!feedText.trim()) return Alert.alert('Write a quick update', 'Share a small rescue win or ask your neighbors for help.');
    const next = { id: `post-${Date.now()}`, text: feedText.trim(), author: 'You · this device', createdAt: new Date().toISOString(), source: 'local' };
    setMyUpdates((current) => [next, ...current]);
    recordActivity('community update', 2);
    setFeedText('');
    if (liveConnected) {
      supabase.from('community_posts').insert({ id: next.id, author_id: userId, author_name: userProfile?.display_name || 'Rescue neighbor', body: next.text }).select().single().then(({ error }) => {
        if (error) { setBackendStatus('error'); notify('Post saved on this phone. Backend rejected the sync.'); }
        else { setBackendStatus('live'); setMyUpdates((current) => current.map((item) => item.id === next.id ? { ...item, source: 'shared' } : item)); notify('Your update was shared with connected neighbors.'); }
      }).catch(() => { setBackendStatus('error'); notify('Post saved on this phone. Backend is unavailable.'); });
    } else notify('Your update was saved on this phone.');
  };

  const openPage = (name) => { setTab(name); };
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(GUIDE_SEEN_KEY)
      .then((value) => { if (active) setGuideSeen(value === 'true'); })
      .catch(() => {})
      .finally(() => { if (active) setGuideLoaded(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (guideLoaded && !guideSeen && authReady && appDataReady && canEnterApp
      && (!authSession?.user || profileSetupStatus === 'complete')) setGuideOpen(true);
  }, [guideLoaded, guideSeen, authReady, appDataReady, canEnterApp, authSession?.user, profileSetupStatus]);

  const showGuideStep = (index) => {
    const step = GUIDE_STEPS[index];
    if (!step) return;
    setGuideIndex(index);
    setTab(step.tab);
    if (step.rescueView) setRescueView(step.rescueView);
    if (step.discoverMode) setDiscoverMode(step.discoverMode);
    if (step.impactTab) setImpactTab(step.impactTab);
  };
  const openGuide = () => { showGuideStep(0); setGuideOpen(true); };
  const finishGuide = () => {
    setGuideOpen(false);
    setGuideSeen(true);
    AsyncStorage.setItem(GUIDE_SEEN_KEY, 'true').catch(() => {});
  };
  const nextGuideStep = () => {
    if (guideIndex >= GUIDE_STEPS.length - 1) return finishGuide();
    showGuideStep(guideIndex + 1);
  };
  const previousGuideStep = () => { if (guideIndex > 0) showGuideStep(guideIndex - 1); };
  const openGuideFeature = () => { showGuideStep(guideIndex); finishGuide(); };
  const renderHeader = () => (
    <View style={styles.topHeader}>
      <View style={styles.brandRow}><View style={styles.brandMark}><Text style={styles.brandMarkText}>✳</Text></View><Text style={styles.brandName}>EcoGuardian</Text></View>
      <View style={styles.headerActions}><View style={styles.locationPill}><Text style={styles.locationText}>⌖  {userProfile?.city || 'Choose city'}</Text></View><Pressable onPress={() => { setTab('Impact'); setImpactTab('Friends'); }} style={styles.notificationButton} accessibilityLabel="Open friends and messages"><Text style={{ fontSize: 18 }}>✉</Text></Pressable><Pressable onPress={openGuide} style={styles.guideHelpButton} accessibilityRole="button" accessibilityLabel="Open the EcoGuardian app guide"><Text style={styles.guideHelpText}>?</Text></Pressable><Pressable onPress={() => { setImpactTab('About'); setTab('Impact'); }} accessibilityLabel="Open your impact profile"><ProfileAvatar profile={userProfile} size={34} style={styles.headerAvatar} /></Pressable></View>
    </View>
  );

  const renderHome = () => (
    <>
      <View style={styles.greeting}><View><Label>{todayLabel} · {userProfile?.city?.toUpperCase() || 'YOUR COMMUNITY'}</Label><Text style={styles.pageTitle}>{greeting}, {userProfile?.display_name?.split(' ')[0] || 'neighbor'} ☀</Text><Text style={styles.pageSub}>Every neighbor who cares makes this a safer place for animals.</Text></View></View>
      <View style={styles.heroCard}>
        <View style={styles.heroCopy}><Label style={styles.heroKicker}>A LITTLE KINDNESS TRAVELS FAR</Label><Text style={styles.heroTitle}>Small acts.{ '\n' }Safer lives.</Text><Text style={styles.heroText}>When neighbors and rescue teams move together, no animal has to wait alone.</Text><AppButton variant="lime" onPress={() => setReportOpen(true)}>＋  Report an animal</AppButton></View>
        <View style={styles.heroPhotoWrap}><Image source={{ uri: photo('photo-1552053831-71594a27632d', 480) }} style={styles.heroPhoto} /><View style={styles.photoCaption}><Text style={styles.photoCaptionName}>STOCK DOG PHOTO</Text><Text style={styles.photoCaptionText}>NOT A LIVE RESCUE ♡</Text></View></View>
        <View style={styles.heroLeafOne} /><View style={styles.heroLeafTwo} />
      </View>
      <View style={styles.statsRow}>
        <View style={styles.statCard}><Text style={styles.statLabel}>Reports shared</Text><Text style={styles.statIcon}>⌖</Text><Text style={styles.statValue}>{reportCount}</Text><Text style={styles.statFoot}>This phone</Text></View>
        <View style={styles.statCard}><Text style={styles.statLabel}>Rescue calls joined</Text><Text style={styles.statIcon}>♡</Text><Text style={styles.statValue}>{rescueJoins}</Text><Text style={styles.statFoot}>This phone</Text></View>
        <View style={[styles.statCard, styles.statCardLast]}><Text style={styles.statLabel}>Leaf points</Text><Text style={styles.statIcon}>✳</Text><Text style={styles.statValue}>{leafPoints}</Text><Text style={styles.statFoot}>Your activity</Text></View>
      </View>
      <View style={styles.quickLinks}>
        <Pressable onPress={() => { setTab('Discover'); setDiscoverMode('Adopt & foster'); }} style={styles.quickLink}><Text style={styles.quickIcon}>♡</Text><Text style={styles.quickTitle}>Adopt & foster</Text><Text style={styles.quickSub}>Meet a new friend</Text></Pressable>
        <Pressable onPress={() => { setReportType('Wildlife sighting'); setReportOpen(true); }} style={[styles.quickLink, styles.quickLinkMark]}><Text style={styles.quickIcon}>📍</Text><Text style={styles.quickTitle}>Explore your Mark</Text><Text style={styles.quickSub}>Photo + precise rescue pin</Text></Pressable>
        <Pressable onPress={() => setTab('Game')} style={[styles.quickLink, styles.quickLinkGame]}><Text style={styles.quickIcon}>🎮</Text><Text style={styles.quickTitle}>EcoGuardian game</Text><Text style={styles.quickSub}>Play the wildlife trail</Text></Pressable>
      </View>
      <View style={styles.sectionBlock}>
        <SectionHeading title="Animal help in your city" subtitle={`Search the whole mapped city boundary${userProfile?.city ? ` · ${userProfile.city}` : ''}`} action="Find help" onAction={() => { setRescueView('Help'); setTab('Rescue'); }} />
        <View style={styles.mapNotice}><Text style={styles.mapNoticeIcon}>☎</Text><View style={{ flex: 1 }}><Text style={styles.mapNoticeTitle}>Search any city</Text><Text style={styles.mapNoticeText}>Find veterinary clinics and rescue stations across a city, then call or open directions.</Text></View><AppButton small variant="dark" onPress={() => { setRescueView('Help'); setTab('Rescue'); }}>Open</AppButton></View>
      </View>
      <View style={styles.guardianBar}><Text style={styles.guardianIcon}>🛟</Text><View style={{ flex: 1 }}><Text style={styles.guardianTitle}>ECOGUARDIAN FIELD GUIDE</Text><Text style={styles.guardianText}>Keep a safe distance. A clear photo and a GPS pin help trained rescuers respond.</Text></View><Pressable onPress={() => { setReportType('Injured animal'); setReportOpen(true); }} style={styles.guardianButton}><Text style={styles.guardianButtonText}>Report  →</Text></Pressable></View>
      <View style={styles.sectionBlock}>
        <SectionHeading title="Rescue calls near you" subtitle={backendStatus === 'live' ? 'Reports shared by your connected rescue community' : 'Only sightings submitted by people appear here'} action="Map" onAction={() => setTab('Rescue')} />
        {reports.length ? reports.slice(0, 2).map((item) => <RescueRow key={item.id} item={item} isHelping={!!helped[item.id]} onHelp={() => toggleHelp(item.id)} onPress={() => { setSelectedMapReportId(hasValidCoordinates(item.latitude, item.longitude) ? String(item.id) : ''); setMapSearchPlace(null); setTab('Rescue'); }} compact />) : <View style={styles.mapNotice}><Text style={styles.mapNoticeIcon}>🐾</Text><View style={{ flex: 1 }}><Text style={styles.mapNoticeTitle}>No rescue reports yet</Text><Text style={styles.mapNoticeText}>When someone submits a real animal sighting, it will appear here.</Text></View><AppButton small variant="dark" onPress={() => { setReportType(''); setReportOpen(true); }}>Report</AppButton></View>}
      </View>
      <View style={styles.missionCard}>
        <View style={styles.missionTop}><Label style={styles.missionLabel}>TODAY’S KINDNESS MISSION</Label><View style={styles.xpPill}><Text style={styles.xpText}>＋40 leaf points</Text></View></View>
        <Text style={styles.missionTitle}>Make a quiet corner for a foster friend</Text><Text style={styles.missionText}>Set up a soft, calm spot. A little comfort helps a new arrival settle in.</Text>
        <View style={styles.progressLine}><View style={styles.progressTrack}><View style={[styles.progressFill, missionDone && { width: '100%' }]} /></View><Text style={styles.progressLabel}>{missionDone ? '2 / 2 steps' : '1 / 2 steps'}</Text></View>
        <AppButton small variant={missionDone ? 'soft' : 'dark'} onPress={completeMission}>{missionDone ? '✓  Mission complete' : 'Continue mission  →'}</AppButton>
      </View>
      <View style={styles.sectionBlock}>
        <SectionHeading title="Meet someone who needs a home" subtitle="Animal listings shared by rescue partners" action="See all" onAction={() => { setTab('Discover'); setDiscoverMode('Adopt & foster'); }} />
        {allAnimals.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalCards}>{allAnimals.slice(0, 4).map((animal) => <AnimalCard key={animal.id} animal={animal} saved={!!saved[animal.id]} onSave={toggleSaved} onMeet={askToMeet} />)}</ScrollView> : <Text style={styles.emptyNote}>No rescue-partner animal listings have been published yet.</Text>}
      </View>
      <View style={styles.impactTeaser}><View><Label style={styles.impactTeaserLabel}>YOUR ACTIVITY</Label><Text style={styles.impactTeaserTitle}>{leafPoints} leaf points earned.</Text><Text style={styles.impactTeaserText}>Counts saved on this phone.</Text></View><AppButton small variant="lime" onPress={() => setTab('Impact')}>See impact  →</AppButton></View>
    </>
  );

  const renderRescue = () => {
    const viewTabs = <View style={styles.segmented}>{['Map', 'Help'].map((view) => <Pressable key={view} onPress={() => setRescueView(view)} style={[styles.segment, rescueView === view && styles.segmentActive]}><Text style={[styles.segmentText, rescueView === view && styles.segmentTextActive]}>{view === 'Help' ? 'Trusted local help' : 'Rescue map'}</Text></Pressable>)}</View>;
    if (rescueView === 'Help') return <>
      <PageIntro eyebrow="ECOGUARDIAN · LOCAL SUPPORT" title="Trusted local help" text="Find a rescue group, veterinary clinic, or wildlife response team for your community." />
      {viewTabs}
      <TrustedHelpDirectory city={userProfile?.city || ''} location={currentMapLocation} locationBusy={mapLocationBusy} onUseLocation={showCurrentMapLocation} onNotice={notify} />
    </>;
    return (
    <>
      <PageIntro eyebrow="ECOGUARDIAN · COMMUNITY RESPONSE" title="Rescue map" text="Search a place, see red report pins and your green location, then get directions to a report." />
      {viewTabs}
      <View style={styles.filterRow}><FilterChip label={`All · ${reports.length}`} active={rescueFilter === 'All'} onPress={() => setRescueFilter('All')} /><FilterChip label="Needs help" active={rescueFilter === 'Needs help'} onPress={() => setRescueFilter('Needs help')} /><FilterChip label="With a rescuer" active={rescueFilter === 'With a rescuer'} onPress={() => setRescueFilter('With a rescuer')} /><FilterChip label="Resolved" active={rescueFilter === 'Resolved'} onPress={() => setRescueFilter('Resolved')} /></View>
      <PlaceSearch value={mapSearchQuery} onChangeText={setMapSearchQuery} onSelect={chooseMapPlace} near={currentMapLocation || profileMapCenter} />
      <Text style={styles.mapSearchPrivacy}>Search terms go to Photon. Location bias and your green map marker are rounded to about 50 metres before an OSM lookup. Don’t enter a private home address.</Text>
      <Pressable onPress={showCurrentMapLocation} disabled={mapLocationBusy} style={({ pressed }) => [styles.mapLocationButton, pressed && styles.pressed, mapLocationBusy && { opacity: 0.65 }]}>
        <Text style={styles.mapLocationDot}>●</Text><Text style={styles.mapLocationButtonText}>{mapLocationBusy ? 'Finding your location…' : currentMapLocation ? 'Refresh my location' : 'Show my current location'}</Text>
      </Pressable>
      <RescueMap center={mapCenter} reports={mappableReports} userLocation={currentMapLocation} label={mapLabel} />
      {selectedMapReport ? <View style={[styles.mapNotice, { marginTop: 4 }]}><View style={{ flex: 1 }}><Text style={styles.mapNoticeTitle}>{selectedMapReport.name} · report location</Text><Text style={styles.mapNoticeText}>{selectedMapReport.place || selectedMapReport.approximatePlace || 'Approximate area'}{selectedMapReport.locationApproximate ? ' · approximate public pin' : ''}</Text></View><AppButton small variant="dark" onPress={() => openReportDirections(selectedMapReport)}>Directions</AppButton></View> : null}
      <View style={styles.mapLegendRow}><Text style={styles.legendItem}><Text style={{ color: '#D84F46' }}>●</Text>  Rescue report</Text><Text style={styles.legendItem}><Text style={{ color: '#258A50' }}>●</Text>  Your location</Text><Text style={styles.demoLabel}>{mappableReports.length} PINS</Text></View>
      <Text style={styles.mapSearchPrivacy}>Public report pins show an approximate area (about 1 km). The exact pin is available only to the reporter and active helpers.</Text>
      <Text style={styles.mapAttribution}>Map © OpenStreetMap contributors · Place search by Photon</Text>
      {!mappableReports.length ? <View style={styles.mapNotice}><Text style={styles.mapNoticeIcon}>📍</Text><View style={{ flex: 1 }}><Text style={styles.mapNoticeTitle}>{reports.length ? 'No reports have a selected map pin' : backendStatus === 'live' ? 'No community reports yet' : 'No rescue reports saved here yet'}</Text><Text style={styles.mapNoticeText}>{reports.length ? 'You can still open directions to the reported area. Choose a place when submitting future reports to add a red pin.' : backendStatus === 'live' ? 'Reports submitted by people in your rescue community will appear here.' : 'Submit a real sighting with Explore your Mark. Sign in with Supabase to share it with other rescuers.'}</Text></View></View> : null}
      <SectionHeading title={rescueFilter === 'Resolved' ? 'Resolved rescue calls' : 'Rescue calls'} subtitle="Tap a call to center its pin, or choose I can help for directions. Reporters and responding rescuers can update status." />
      {visibleReports.length ? visibleReports.map((item) => <RescueRow key={item.id} item={item} isHelping={!!helped[item.id]} canUpdateStatus={item.source !== 'shared' || item.createdBy === userId || !!helped[item.id]} onStatusChange={(status) => updateReportStatus(item.id, status)} onHelp={() => toggleHelp(item.id)} onPress={() => { setSelectedMapReportId(hasValidCoordinates(item.latitude, item.longitude) ? String(item.id) : ''); setMapSearchPlace(null); if (!hasValidCoordinates(item.latitude, item.longitude)) notify('This report has an area, not a precise pin. “I can help” opens directions to that area.'); }} />) : <View style={styles.panel}><Text style={styles.emptyNote}>{reports.length ? 'No reports match this filter.' : 'No real rescue reports have been submitted yet.'}</Text><Text style={styles.pageSub}>{backendStatus === 'live' ? 'Reports from your signed-in community will show here after someone submits one.' : 'You can submit a sighting now. It stays on this device until you connect and sign in to Supabase.'}</Text>{!reports.length ? <AppButton small variant="dark" onPress={() => { setReportType(''); setReportOpen(true); }} style={{ marginTop: 12 }}>＋  Report a real sighting</AppButton> : null}<Text style={styles.privacyNote}>Community reports are user-submitted and are not independently verified. Confirm details before responding.</Text></View>}
      <View style={styles.safetyNote}><Text style={styles.safetyIcon}>✳</Text><View style={{ flex: 1 }}><Text style={styles.safetyTitle}>Respond safely</Text><Text style={styles.safetyText}>“I can help” opens driving directions in Google Maps. If you’ve shown your location here, it is used as the route origin; otherwise Maps uses your device location. Opening directions shares the route locations with Google Maps; EcoGuardian does not save or track your location in the background. Reports are user-submitted and are not independently verified, so confirm details and keep a safe distance from distressed wildlife.</Text></View></View>
    </>
    );
  };

  const renderDiscover = () => (
    <>
      <PageIntro eyebrow="CURIOSITY IS A KIND OF CARE" title="Discover" text="Find a new friend, explore animal stories, and turn what you learn into kind action." />
      <View style={styles.segmented}>
        {['Adopt & foster', 'Explore animals'].map((mode) => <Pressable key={mode} onPress={() => setDiscoverMode(mode)} style={[styles.segment, discoverMode === mode && styles.segmentActive]}><Text style={[styles.segmentText, discoverMode === mode && styles.segmentTextActive]}>{mode}</Text></Pressable>)}
      </View>
      {discoverMode === 'Adopt & foster' ? <>
        <View style={styles.discoverBanner}><View style={{ flex: 1 }}><Label style={styles.discoverBannerLabel}>REAL RESCUE PARTNER LISTINGS</Label><Text style={styles.discoverBannerTitle}>Meet an animal in your community.</Text><Text style={styles.discoverBannerText}>Only animal profiles published to your connected rescue community appear here.</Text></View><Text style={styles.discoverBannerArt}>🐾</Text></View>
        <View style={styles.filterRow}><FilterChip label="All friends" active={animalFilter === 'All'} onPress={() => setAnimalFilter('All')} /><FilterChip label="Ready to adopt" active={animalFilter === 'adopt'} onPress={() => setAnimalFilter('adopt')} /><FilterChip label="Foster needed" active={animalFilter === 'foster'} onPress={() => setAnimalFilter('foster')} /></View>
        {visibleAnimals.length ? visibleAnimals.map((animal) => <AnimalCard key={animal.id} animal={animal} saved={!!saved[animal.id]} onSave={toggleSaved} onMeet={askToMeet} wide />) : <View style={styles.panel}><Text style={styles.mapNoticeTitle}>No animal listings available yet</Text><Text style={styles.pageSub}>Sample animal profiles have been removed. Real partner listings will appear when published to your connected rescue community.</Text></View>}
        <SupportCard onPress={() => notify('Verified rescue partner details can be connected here.')} />
        <SectionHeading title="Rescue fundraisers" subtitle="Only current campaigns from rescue partners should appear here" />
        <View style={styles.panel}><Text style={styles.emptyNote}>No partner fundraisers are connected.</Text><Text style={styles.pageSub}>Fundraising totals and payment links will appear only when a rescue organization provides a real campaign. EcoGuardian is not accepting payments here.</Text></View>
      </> : <>
        <View style={styles.explorerBanner}><Label style={styles.explorerLevel}>ECOGUARDIAN ANIMAL EXPLORER  ·  {userProfile?.impact_points ?? leafPoints} LEAF POINTS</Label><Text style={styles.explorerTitle}>Explore 1.8 million species.</Text><Text style={styles.explorerText}>Browse the interactive species explorer. Its animal pages are for learning and are separate from nearby rescue reports.</Text><Text style={styles.streakText}>🔥  {dailyStreak} day kindness streak</Text><AppButton small variant="dark" onPress={() => { setReportType('Wildlife sighting'); setReportOpen(true); }}>Explore your Mark  →</AppButton></View>
        <View style={styles.panel}><SectionHeading title="Daily kindness" subtitle="Check in once each day for a small reward" /><View style={styles.dailyRow}>{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, index) => <View key={`${day}-${index}`} style={[styles.dailyDay, index < Math.min(7, dailyStreak) && styles.dailyDayDone]}><Text style={styles.dailyDayName}>{day}</Text><Text style={styles.dailyDayIcon}>{index < Math.min(7, dailyStreak) ? '✓' : '✳'}</Text></View>)}</View><AppButton small variant={claimedToday ? 'soft' : 'lime'} onPress={claimDailyBonus}>{claimedToday ? '✓  Today’s +10 collected' : 'Collect today’s +10 leaf points'}</AppButton></View>
        <View style={styles.panel}><SectionHeading title="Your rescue companion" subtitle="Pick a look for your little helper" /><View style={[styles.companionPreview, { backgroundColor: backdrop === 'Ocean' ? '#DDF2F2' : backdrop === 'Desert' ? '#FBEDD8' : backdrop === 'Arctic' ? '#E6F3F8' : '#EAF3E9' }]}><Text style={{ fontSize: 54 }}>{companion}</Text><View><Text style={styles.companionName}>{outfit}</Text><Text style={styles.speciesHabitat}>{backdrop} backdrop</Text></View></View><Text style={styles.formLabel}>Companion</Text><View style={styles.optionRow}>{['🐶', '🐱', '🐼', '🦊'].map((item) => <Pressable key={item} onPress={() => setCompanion(item)} style={[styles.optionChip, companion === item && styles.optionChipActive]}><Text style={{ fontSize: 20 }}>{item}</Text></Pressable>)}</View><Text style={styles.formLabel}>Outfit</Text><View style={styles.optionRow}>{['Rescue vest', 'Leaf cape', 'Raincoat'].map((item) => <Pressable key={item} onPress={() => setOutfit(item)} style={[styles.choiceChip, outfit === item && styles.choiceChipActive]}><Text style={[styles.choiceText, outfit === item && styles.choiceTextActive]}>{item}</Text></Pressable>)}</View><Text style={styles.formLabel}>Backdrop</Text><View style={styles.optionRow}>{['Forest', 'Ocean', 'Desert', 'Arctic'].map((item) => <Pressable key={item} onPress={() => setBackdrop(item)} style={[styles.choiceChip, backdrop === item && styles.choiceChipActive]}><Text style={[styles.choiceText, backdrop === item && styles.choiceTextActive]}>{item}</Text></Pressable>)}</View></View>
        <View style={styles.panel}><SectionHeading title="Habitat clean-up" subtitle="Tap to pick up six pieces of litter" /><Text style={styles.cleanupNote}>A tiny learning game · no real-world cleanup is recorded</Text><View style={styles.cleanupGrid}>{[['🥤', 'cup'], ['🛍️', 'bag'], ['🧴', 'bottle'], ['🥫', 'can'], ['🧃', 'carton'], ['🧻', 'wrapper']].map(([icon, id]) => <Pressable key={id} onPress={() => collectCleanup(id)} style={[styles.cleanupItem, cleanedItems.includes(id) && styles.cleanupItemDone]}><Text style={{ fontSize: 24 }}>{cleanedItems.includes(id) ? '✨' : icon}</Text><Text style={styles.cleanupItemLabel}>{cleanedItems.includes(id) ? 'Picked up' : 'Tap to clean'}</Text></Pressable>)}</View><Text style={styles.speciesHabitat}>{cleanedItems.length}/6 picked up today</Text></View>
        <View style={styles.panel}><SectionHeading title="Wildlife explorer" subtitle="Species browsing and photo identification are in the Wildlife tab" /><AppButton small variant="dark" onPress={() => setTab('Wildlife')}>Open Wildlife tools  →</AppButton></View>
        <View style={styles.missionCard}><Label style={styles.missionLabel}>DAILY DISCOVERY</Label><Text style={styles.missionTitle}>Learn how to help a grounded bird</Text><Text style={styles.missionText}>A quick, gentle lesson can make the next rescue safer.</Text><AppButton small variant="dark" onPress={() => { if (activity.some((item) => item.type === 'animal explorer')) return notify('You already collected today’s explorer reward.'); recordActivity('animal explorer', 15); notify('Animal Explorer complete · +15 leaf points!'); }}>Complete lesson  ·  +15 leaves</AppButton></View>
      </>}
    </>
  );

  const renderWildlife = () => (
    <>
      <PageIntro eyebrow="ECOGUARDIAN · WILDLIFE" title="Explore wildlife" text="Browse more than 1.8 million species or identify wildlife from a photo." />
      <View style={styles.explorerBanner}><Label style={styles.explorerLevel}>ECOGUARDIAN WILDLIFE TOOLS  ·  {userProfile?.impact_points ?? leafPoints} LEAF POINTS</Label><Text style={styles.explorerTitle}>Curiosity can protect wildlife.</Text><Text style={styles.explorerText}>Use the species explorer to learn, or open Wildlife Identifier to investigate an animal photo. These tools are educational and do not replace a trained wildlife expert.</Text><Text style={styles.streakText}>🔥  {dailyStreak} day kindness streak</Text><AppButton small variant="dark" onPress={() => { setReportType('Wildlife sighting'); setReportOpen(true); }}>Explore your Mark  →</AppButton></View>
      <SectionHeading title="Choose a wildlife tool" subtitle="The selected service opens right here in the app" />
      <View style={styles.filterRow}>
        <FilterChip label="Species explorer" active={animalExplorerMode === 'Species explorer'} onPress={() => setAnimalExplorerMode('Species explorer')} />
        <FilterChip label="Wildlife identifier" active={animalExplorerMode === 'Wildlife identifier'} onPress={() => setAnimalExplorerMode('Wildlife identifier')} />
      </View>
      <AnimalExplorerEmbed
        url={animalExplorerMode === 'Wildlife identifier' ? WILDLIFE_IDENTIFIER_URL : ANIMAL_EXPLORER_URL}
        title={animalExplorerMode}
      />
      <View style={styles.panel}><SectionHeading title="Keep wildlife safe" subtitle="A photo can help with learning; keep a safe distance" /><Text style={styles.aboutText}>Do not approach, touch, feed, or move wild animals. For an injured or distressed animal, use Explore your Mark to alert your rescue community or contact a trained local responder.</Text><AppButton small variant="outline" onPress={() => { setTab('Discover'); setDiscoverMode('Explore animals'); }}>Play Wildlife Trail  →</AppButton></View>
    </>
  );

  const renderCommunity = () => (
    <>
      <PageIntro eyebrow="GOOD PEOPLE, DOING GOOD TOGETHER" title="Your community" text="Share a small win, find local support, or show up for an animal near you." />
      <View style={styles.shareComposer}><ProfileAvatar profile={userProfile} size={34} style={styles.feedAvatar} /><TextInput value={feedText} onChangeText={setFeedText} maxLength={1000} placeholder="Share a rescue update with your neighbors…" placeholderTextColor="#8B958D" style={styles.composerInput} multiline /><Pressable style={styles.sendButton} onPress={saveUpdate}><Text style={styles.sendButtonText}>↑</Text></Pressable></View>
      {communityFeed.length ? communityFeed.map((item) => <View key={item.id} style={styles.feedCard}><FeedHeader name={item.author || userProfile?.display_name || 'Rescue neighbor'} time={item.createdAt ? new Date(item.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Saved on this phone'} /><Text style={styles.feedText}>{item.text}</Text><Text style={styles.sourceLabel}>{item.source === 'shared' ? 'LIVE COMMUNITY POST' : 'THIS DEVICE ONLY'}</Text><FeedActions id={item.id} liked={!!liked[item.id]} onLike={() => setLiked((state) => ({ ...state, [item.id]: !state[item.id] }))} onComment={() => { setTab('Impact'); setImpactTab('Friends'); }} /></View>) : <View style={styles.panel}><Text style={styles.emptyNote}>No community updates yet.</Text><Text style={styles.pageSub}>{backendStatus === 'live' ? 'Be the first to share a rescue update with signed-in neighbors.' : 'Your post stays on this device in preview. Connect a Supabase project to share it across phones.'}</Text></View>}
      <SectionHeading title="Rescue circle" subtitle="Find any account and message them directly" action="Friends & messages" onAction={() => { setTab('Impact'); setImpactTab('Friends'); }} />
    </>
  );

  const renderImpact = () => {
    const months = Array.from({ length: 6 }, (_, index) => { const date = new Date(); date.setMonth(date.getMonth() - (5 - index)); return { key: `${date.getFullYear()}-${date.getMonth()}`, label: date.toLocaleString('en', { month: 'short' }) }; });
    const monthValues = months.map((month) => activity.filter((item) => { const date = new Date(item.at); return `${date.getFullYear()}-${date.getMonth()}` === month.key; }).length);
    const maxMonth = Math.max(1, ...monthValues);
    const badges = [
      ['🌱', 'First leaf', 'Share your first rescue report', reportCount > 0],
      ['🌰', 'Seed', 'Earn 50 leaf points', leafPoints >= 50],
      ['🌍', 'Eco influencer', 'Complete a habitat clean-up', activity.some((item) => item.type === 'habitat cleanup')],
      ['💧', 'First drop', 'Help with your first rescue call', rescueJoins > 0],
    ];
    return <>
      <PageIntro eyebrow="EVERY ACT COUNTS" title="Your impact" text="See the actions you have recorded on this phone, celebrate badges, and explore the community views." />
      <View style={styles.impactBanner}><View style={{ flex: 1 }}><Label style={styles.impactOverline}>YOUR RESCUE STORY</Label><Text style={styles.impactBannerTitle}>Every small act matters.</Text><Text style={styles.impactBannerText}>Your points, rescue calls, games, and community actions shape this impact profile.</Text></View><View style={styles.leafScore}><Text style={styles.leafScoreNumber}>{userProfile?.impact_points ?? leafPoints}</Text><Text style={styles.leafScoreLabel}>LEAF POINTS</Text></View></View>
      <View style={styles.impactStats}><Metric label="Reports submitted" value={reportCount} note="Saved on this phone" icon="⌖" /><Metric label="Rescue calls joined" value={rescueJoins} note="First join per call" icon="♡" /><Metric label="Community updates" value={communityPosts} note="Saved on this phone" icon="♧" /><Metric label="Missions complete" value={missionsCompleted} note="Daily kindness tasks" icon="✳" /></View>
      <View style={styles.segmented}>{['Friends', 'Rankings', 'About'].map((item) => <Pressable key={item} onPress={() => setImpactTab(item)} style={[styles.segment, impactTab === item && styles.segmentActive]}><Text style={[styles.segmentText, impactTab === item && styles.segmentTextActive]}>{item}</Text></Pressable>)}</View>
      {impactTab === 'About' ? <>
        <View style={styles.panel}><SectionHeading title="Your profile" subtitle="Update your photo, avatar, name, or community city" /><View style={styles.profileSummary}><ProfileAvatar profile={userProfile} size={54} /><View style={{ flex: 1 }}><Text style={styles.profileSummaryName}>{userProfile?.display_name || 'Rescue neighbor'}</Text><Text style={styles.profileSummaryHandle}>@{userProfile?.handle || 'local-preview'}</Text><Text style={styles.profileSummaryCity}>⌖  {userProfile?.city || 'Add your city'}</Text></View>{authSession?.user ? <AppButton small variant="outline" onPress={() => setProfileEditOpen(true)}>Edit</AppButton> : null}</View>{authSession?.user ? <Text style={styles.privacyNote}>Your photo and avatar appear in your profile, direct messages, and kindness rankings.</Text> : <Text style={styles.privacyNote}>Sign in to save a profile picture or custom avatar.</Text>}</View>
        <View style={styles.panel}><SectionHeading title="About EcoGuardian" subtitle="A neighbor-powered animal rescue circle" /><Text style={styles.aboutText}>EcoGuardian helps people report an animal in need, find the exact rescue pin, meet local rescue partners, learn about wildlife, and celebrate practical acts of care. Game rewards are for learning and kindness; they are not rescue or medical advice.</Text>{authSession?.user ? <Text style={styles.privacyNote}>Daily goal · {profilePreferences?.daily_goal_minutes || 10} minutes per day</Text> : null}{authSession?.user ? <AppButton small variant="outline" onPress={() => { supabase.auth.signOut(); setUserProfile(null); }}>Sign out</AppButton> : <Text style={styles.privacyNote}>Local preview data stays on this laptop or phone and is not shared.</Text>}</View>
        <View style={styles.panel}><SectionHeading title="Your kindness over time" subtitle="Actions recorded locally · last six months" /><View style={styles.barChart}>{monthValues.map((value, index) => <View key={months[index].key} style={styles.chartColumn}><Text style={styles.chartValue}>{value}</Text><View style={[styles.chartBar, { height: Math.max(3, (value / maxMonth) * 98) }]} /><Text style={styles.chartMonth}>{months[index].label}</Text></View>)}</View><Text style={styles.privacyNote}>Personal activity stays on this device until a shared backend is configured.</Text></View>
        <View style={styles.panel}><SectionHeading title="Badges" subtitle="Unlock a badge by completing its rescue milestone" /><View style={styles.badgesGrid}>{badges.map(([icon, title, note, earned]) => <View key={title} style={[styles.badgeCard, !earned && styles.badgeCardLocked]}><View style={[styles.badgeIcon, earned && styles.badgeIconEarned]}><Text style={{ fontSize: 22, opacity: earned ? 1 : 0.48 }}>{icon}</Text></View><Text style={styles.badgeTitle}>{title}</Text><Text style={styles.badgeNote}>{earned ? 'Earned' : note}</Text></View>)}</View></View>
        <View style={styles.panel}><SectionHeading title="Recent activity" subtitle="Your latest local updates" />{activity.length ? activity.slice(0, 8).map((item) => <View key={item.id} style={styles.activityRow}><Text style={styles.activityIcon}>✳</Text><View style={{ flex: 1 }}><Text style={styles.activityName}>{item.type}</Text><Text style={styles.activityTime}>{new Date(item.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</Text></View><Text style={styles.activityPoints}>+{item.points}</Text></View>) : <Text style={styles.emptyNote}>Your first activity will appear here when you take an action.</Text>}</View>
      </> : null}
      {impactTab === 'Friends' ? <FriendsHub supabase={supabase} user={demoMode ? null : authSession?.user} onNotice={notify} /> : null}
      {impactTab === 'Rankings' ? <View style={styles.panel}><SectionHeading title="Kindness rankings" subtitle="Live totals from rescue-circle accounts" />{leaderboard.length ? leaderboard.map((person, index) => <RankRow key={person.id} number={String(index + 1).padStart(2, '0')} name={`${person.display_name}${person.id === userId ? ' · You' : ''}  @${person.handle}`} score={`${person.impact_points || 0} leaves`} profile={person} />) : <View style={styles.mapNotice}><Text style={styles.mapNoticeIcon}>🌱</Text><View style={{ flex: 1 }}><Text style={styles.mapNoticeTitle}>Your community board is ready</Text><Text style={styles.mapNoticeText}>Connect the Supabase project and invite friends to fill the ranking with real rescue activity.</Text></View></View>}</View> : null}
    </>;
  };

  const renderCurrent = () => {
    if (tab === 'Rescue') return renderRescue();
    if (tab === 'Discover') return renderDiscover();
    if (tab === 'Wildlife') return renderWildlife();
    if (tab === 'Community') return renderCommunity();
    if (tab === 'Impact') return renderImpact();
    if (tab === 'Companion') return null;
    if (tab === 'Chatbot' && !AI_CHAT_AVAILABLE) return renderHome();
    if (tab === 'Chatbot') return <>
      <PageIntro eyebrow="ECOGUARDIAN AI ASSISTANT" title="AI Chatbot" text="Ask the EcoGuardian assistant a question about the app, animal care, or finding rescue help." />
      <View style={styles.panel}>
        <SectionHeading title="How can we help?" subtitle="Chat with the Elfsight AI assistant" />
        <AIChatbot />
        <Text style={styles.privacyNote}>Chat is powered by Elfsight. Avoid sharing personal details or an animal’s exact location here. For urgent rescue needs, contact a trained local rescue group.</Text>
      </View>
    </>;
    if (tab === 'Game') return <><Pressable onPress={() => setTab('Home')} style={styles.backToHome}><Text style={styles.backToHomeText}>‹  Home</Text></Pressable><PageIntro eyebrow="PLAY WITH PURPOSE" title="Wildlife trail" text="Bright little missions that teach kinder, safer ways to help." /><RescueAdventure activities={activity} cleanedItems={cleanedItems} onCollectTrash={collectCleanup} onComplete={completeGameMission} onOpenExplorer={() => setTab('Wildlife')} /></>;
    return renderHome();
  };

  if (!authReady) return <SafeAreaView style={styles.authLoading}><StatusBar barStyle="light-content" backgroundColor={C.forest} /><ActivityIndicator color={C.leaf} /><Text style={styles.authLoadingText}>Opening your rescue circle…</Text></SafeAreaView>;
  if (passwordRecoveryMode && authSession?.user) return <SafeAreaView style={styles.authContainer}><StatusBar barStyle="light-content" backgroundColor={C.forest} /><AuthScreen supabase={supabase} passwordRecovery onPasswordUpdated={() => setPasswordRecoveryMode(false)} onCancelRecovery={async () => { await supabase?.auth.signOut(); setAuthSession(null); setPasswordRecoveryMode(false); }} /></SafeAreaView>;
  if (!canEnterApp) return <SafeAreaView style={styles.authContainer}><StatusBar barStyle="light-content" backgroundColor={C.forest} /><AuthScreen supabase={supabase} onDemo={() => setDemoMode(true)} onSignedIn={setAuthSession} /></SafeAreaView>;
  if (!appDataReady) return <SafeAreaView style={styles.authLoading}><StatusBar barStyle="light-content" backgroundColor={C.forest} /><ActivityIndicator color={C.leaf} /><Text style={styles.authLoadingText}>Loading your impact and rescue reports…</Text></SafeAreaView>;
  if (liveConnected && (profileSetupUserId !== userId || profileSetupStatus === 'loading')) return <SafeAreaView style={styles.authLoading}><StatusBar barStyle="light-content" backgroundColor={C.forest} /><ActivityIndicator color={C.leaf} /><Text style={styles.authLoadingText}>Loading your rescue profile…</Text></SafeAreaView>;
  if (liveConnected && profileSetupStatus === 'error') return <SafeAreaView style={[styles.authContainer, { justifyContent: 'center', padding: 25 }]}><Text style={{ color: '#D9F5C3', fontSize: 22, fontWeight: '900' }}>Profile setup needs attention</Text><Text style={{ color: '#E1EDE1', fontSize: 13, lineHeight: 19, marginTop: 10 }}>EcoGuardian could not load the private onboarding settings. Run the one-time SQL in supabase/onboarding_migration.sql in your Supabase SQL Editor, then try again. Details: {profileSetupError}</Text><AppButton onPress={() => setProfileReloadKey((value) => value + 1)} style={{ marginTop: 18 }}>Try again</AppButton><Pressable onPress={() => supabase.auth.signOut()} style={{ paddingVertical: 14 }}><Text style={{ color: '#D9F5C3', fontSize: 12, fontWeight: '800' }}>Sign out</Text></Pressable></SafeAreaView>;
  if (liveConnected && profileSetupStatus === 'required') return <SafeAreaView style={{ flex: 1, backgroundColor: '#F5F6EF' }}><StatusBar barStyle="dark-content" backgroundColor="#F5F6EF" /><ProfileOnboarding supabase={supabase} user={authSession?.user} profile={userProfile} preferences={profilePreferences} onComplete={(profile, preferences) => { setUserProfile(profile); setProfilePreferences(preferences); setProfileSetupUserId(userId); setProfileSetupStatus('complete'); }} /></SafeAreaView>;
  if (liveConnected && profileEditOpen) return <SafeAreaView style={{ flex: 1, backgroundColor: '#F5F6EF' }}><StatusBar barStyle="dark-content" backgroundColor="#F5F6EF" /><ProfileOnboarding supabase={supabase} user={authSession?.user} profile={userProfile} preferences={profilePreferences} isEditing onCancel={() => setProfileEditOpen(false)} onComplete={(profile, preferences) => { setUserProfile(profile); setProfilePreferences(preferences); setProfileEditOpen(false); }} /></SafeAreaView>;

  return (
    <SafeAreaView style={styles.safeArea} onTouchStart={noteDesklingActivity}>
      <StatusBar barStyle="dark-content" backgroundColor={C.paper} />
      {renderHeader()}
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <BackendNotice status={backendStatus} />
        {tab === 'Companion' ? null : renderCurrent()}
        <View style={{ display: tab === 'Companion' ? 'flex' : 'none' }}><DesklingCompanion supabase={supabase} /></View>
      </ScrollView>
      <Pressable onPress={() => { setReportType('Wildlife sighting'); setReportOpen(true); }} style={({ pressed }) => [styles.fab, pressed && styles.pressed]} accessibilityLabel="Explore your Mark and report an animal"><Text style={styles.fabPlus}>＋</Text><Text style={styles.fabLabel}>EXPLORE YOUR MARK</Text></Pressable>
      <View style={styles.bottomNav}>
        {[
          ['Home', '⌂'], ['Rescue', '⌖'], ['Discover', '✿'], ['Community', '♧'], ['Impact', '↗'], ['Wildlife', '🦉'], ['Companion', '🌱'], ['Chatbot', '✦'],
        ].filter(([name]) => name !== 'Chatbot' || AI_CHAT_AVAILABLE).map(([name, icon]) => <Pressable key={name} onPress={() => setTab(name)} style={styles.navItem}><Text style={[styles.navIcon, tab === name && styles.navIconActive]}>{icon}</Text><Text style={[styles.navLabel, tab === name && styles.navLabelActive]}>{name === 'Community' ? 'Together' : name === 'Chatbot' ? 'AI Chat' : name}</Text>{tab === name && <View style={styles.navActiveDot} />}</Pressable>)}
      </View>
      {Platform.OS !== 'web' ? <DesklingNativeWidget /> : null}

      <Modal visible={guideOpen} transparent animationType="fade" onRequestClose={finishGuide}>
        <View style={styles.guideBackdrop}>
          <View style={styles.guideCard}>
            <View style={styles.guideTopRow}><Text style={styles.guideProgressText}>STEP {guideIndex + 1} OF {GUIDE_STEPS.length}</Text><Pressable onPress={finishGuide} accessibilityRole="button" accessibilityLabel="Skip the app guide"><Text style={styles.guideSkip}>Skip</Text></Pressable></View>
            <View style={styles.guideTrack}><View style={[styles.guideFill, { width: `${((guideIndex + 1) / GUIDE_STEPS.length) * 100}%` }]} /></View>
            <Label style={styles.guideEyebrow}>{GUIDE_STEPS[guideIndex].eyebrow}</Label>
            <Text style={styles.guideTitle}>{GUIDE_STEPS[guideIndex].title}</Text>
            <Text style={styles.guideBody}>{GUIDE_STEPS[guideIndex].body}</Text>
            <AppButton variant="dark" onPress={openGuideFeature}>Open {GUIDE_STEPS[guideIndex].action}</AppButton>
            <View style={styles.guideActions}>
              <Pressable onPress={previousGuideStep} disabled={guideIndex === 0} style={[styles.guideBack, guideIndex === 0 && styles.guideDisabled]}><Text style={styles.guideBackText}>Back</Text></Pressable>
              <Pressable onPress={nextGuideStep} style={styles.guideNext}><Text style={styles.guideNextText}>{guideIndex === GUIDE_STEPS.length - 1 ? 'Done' : 'Next  →'}</Text></Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={reportOpen} transparent animationType="slide" onRequestClose={() => setReportOpen(false)} statusBarTranslucent>
        <KeyboardAvoidingView style={styles.modalBackdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <View style={styles.modalHeader}><View style={{ flex: 1 }}><Label>ECOGUARDIAN · WILDLIFE REPORTING</Label><Text style={styles.modalTitle}>Explore your Mark</Text><Text style={styles.modalSub}>Photograph an animal, mark where you saw it, and ask the community for the right kind of help.</Text></View><Pressable onPress={() => setReportOpen(false)} style={styles.closeButton}><Text style={styles.closeText}>×</Text></Pressable></View>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 15 }}>
              <Text style={styles.formLabel}>What kind of help is needed?</Text>
              <View style={styles.typeGrid}>{['Injured animal', 'Immediate danger', 'Lost or found pet', 'Wildlife sighting', 'Foster needed'].map((type) => <Pressable key={type} onPress={() => setReportType(type)} style={[styles.typeChip, reportType === type && styles.typeChipActive]}><Text style={[styles.typeChipText, reportType === type && styles.typeChipTextActive]}>{type}</Text></Pressable>)}</View>
              <Text style={styles.formLabel}>Animal, if known</Text><TextInput value={reportSpecies} onChangeText={setReportSpecies} placeholder="e.g. dog, bird, unsure" placeholderTextColor="#8B958D" style={styles.input} />
              <Text style={styles.formLabel}>Location</Text><PlaceSearch value={reportLocation} onChangeText={(value) => { setReportLocation(value.slice(0, 120)); setReportCoordinates(null); }} onSelect={(place) => setReportCoordinates({ latitude: place.latitude, longitude: place.longitude, source: 'search', publicArea: place.detail || 'Approximate area' })} near={profileMapCenter} placeholder="Search a city, landmark, or area" />
              <Pressable onPress={captureReportLocation} disabled={locationBusy} style={({ pressed }) => [styles.gpsButton, pressed && styles.pressed, locationBusy && { opacity: 0.6 }]}><Text style={styles.gpsButtonIcon}>{reportCoordinates ? '✓' : '⌖'}</Text><Text style={styles.gpsButtonText}>{locationBusy ? 'Finding your location…' : reportCoordinates?.source === 'search' ? 'Replace place pin with precise GPS' : reportCoordinates ? 'GPS pin attached · refresh location' : 'Get my precise location'}</Text></Pressable>
              {reportCoordinates ? <View style={styles.gpsPinCard}><Text style={styles.gpsPinIcon}>📍</Text><View style={{ flex: 1 }}><Text style={styles.gpsPinTitle}>{reportCoordinates.source === 'search' ? 'Place pin selected' : 'GPS pin attached'}</Text><Text style={styles.gpsPinCoords}>{reportCoordinates.latitude.toFixed(5)}, {reportCoordinates.longitude.toFixed(5)}{reportCoordinates.source === 'search' ? ' · approximate place center; use GPS for exact animal location' : ` · approx. ${Math.round(reportCoordinates.accuracy || 0)} m accuracy`}</Text></View><Pressable onPress={() => setReportCoordinates(null)}><Text style={styles.removePhoto}>Remove</Text></Pressable></View> : null}
              <Text style={styles.privacyNote}>Search sends the place name to Photon. Choose a public landmark or neighborhood; use GPS for the rescue pin. The public map shows only an approximate area and broad area label. Your full location label and exact pin are limited to you and active helpers. Your own live location is never tracked.</Text>
              <Text style={styles.formLabel}>Action needed</Text><View style={styles.typeGrid}>{['Needs rescue advice', 'Transport', 'Food or water', 'Foster care', 'Wildlife specialist'].map((action) => <Pressable key={action} onPress={() => setReportAction(action)} style={[styles.typeChip, reportAction === action && styles.typeChipActive]}><Text style={[styles.typeChipText, reportAction === action && styles.typeChipTextActive]}>{action}</Text></Pressable>)}</View>
              <Text style={styles.formLabel}>Animal count and time seen</Text><View style={styles.reportMetaRow}><TextInput value={reportAmount} onChangeText={setReportAmount} keyboardType="number-pad" placeholder="Count" placeholderTextColor="#8B958D" style={[styles.input, styles.reportCountInput]} /><View style={styles.reportTimeBox}><Text style={styles.reportTimeLabel}>CURRENT TIME</Text><Text style={styles.reportTimeValue}>{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text></View></View>
              <Text style={styles.formLabel}>What did you notice?</Text><TextInput value={reportDescription} onChangeText={setReportDescription} maxLength={1200} placeholder="A short description helps rescuers prepare." placeholderTextColor="#8B958D" multiline textAlignVertical="top" style={[styles.input, styles.textArea]} />
              <Text style={styles.formLabel}>Add a photo (optional)</Text>
              <View style={styles.photoActions}><Pressable onPress={() => chooseImage(true)} style={styles.photoAction}><Text style={styles.photoActionIcon}>📷</Text><Text style={styles.photoActionText}>Take photo</Text></Pressable><Pressable onPress={() => chooseImage(false)} style={styles.photoAction}><Text style={styles.photoActionIcon}>▧</Text><Text style={styles.photoActionText}>Choose photo</Text></Pressable></View>
              <Text style={styles.privacyNote}>{liveConnected ? 'Attached photos are shared with signed-in rescue-circle members.' : 'Attached photos stay on this device in local preview.'}</Text>
              {reportPhoto ? <View style={styles.photoPreviewRow}><Image source={{ uri: reportPhoto }} style={styles.photoPreview} /><Text style={styles.photoPreviewText}>Photo attached</Text><Pressable onPress={() => { setReportPhoto(''); setReportPhotoBase64(''); }}><Text style={styles.removePhoto}>Remove</Text></Pressable></View> : null}
              <View style={styles.triageNote}><Text style={{ fontSize: 17 }}>🛟</Text><Text style={styles.triageText}>EcoGuardian field guide: keep a wide distance, don’t touch or feed wildlife, and contact a trained local rescue group. Photos are for volunteer context; this app does not diagnose injuries.</Text></View>
              <AppButton onPress={submitReport}>{liveConnected && safetyPrivacyReady ? 'Send approximate report  →' : 'Save rescue mark on this device  →'}</AppButton>
              <Text style={styles.demoFootnote}>{liveConnected && safetyPrivacyReady ? 'APPROXIMATE AREA IS PUBLIC · EXACT PIN FOR REPORTER + ACTIVE HELPERS' : 'LOCAL ONLY · RUN THE SAFETY/PRIVACY MIGRATION BEFORE SHARING'}</Text>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      {toast ? <View pointerEvents="none" style={styles.toast}><Text style={styles.toastText}>{toast}</Text></View> : null}
    </SafeAreaView>
  );
}

function PageIntro({ eyebrow, title, text }) {
  return <View style={styles.pageIntro}><Label>{eyebrow}</Label><Text style={styles.pageTitle}>{title}</Text><Text style={styles.pageSub}>{text}</Text></View>;
}

function FilterChip({ label, active = false, onPress }) {
  return <Pressable onPress={onPress} style={[styles.filterChip, active && styles.filterChipActive]}><Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{label}</Text></Pressable>;
}

function RescueRow({ item, isHelping, onHelp, onPress, canUpdateStatus = false, onStatusChange, compact = false }) {
  const tone = ['Help on the way', 'Animal safe', 'Resolved'].includes(item.priority) ? 'green' : 'orange';
  const sourceLabel = item.source === 'sample' ? 'Sample' : item.source === 'shared' ? 'Live' : 'On this phone';
  const pinLabel = item.source === 'shared'
    ? item.locationExact ? 'Restricted exact pin' : item.locationRestricted ? 'Approximate place pin · responder-only' : 'Approximate public area'
    : item.locationApproximate ? 'Approximate place pin' : hasValidCoordinates(item.latitude, item.longitude) ? 'GPS pin' : '';
  return (
    <View style={[styles.rescueRow, compact && styles.rescueRowCompact]}>
      <Pressable onPress={onPress} style={styles.rescueRowMain}>
        {item.image ? <Image source={{ uri: item.image }} style={styles.rescueThumb} /> : <View style={[styles.rescueThumb, styles.rescueThumbEmoji]}><Text style={{ fontSize: 19 }}>🐾</Text></View>}
        <View style={styles.rescueInfo}><Text style={styles.rescueName}>{item.name} · {item.type}</Text><Text style={styles.rescueDetails}>{item.place} · {item.distance} · {item.time}</Text><Text numberOfLines={1} style={styles.rescueDescription}>{item.description}</Text><Text style={styles.sourceLabel}>{sourceLabel}{pinLabel ? ` · ${pinLabel}` : ''}{item.action ? ` · ${item.action}` : ''}{item.amount > 1 ? ` · ${item.amount} animals` : ''}</Text></View>
        <View style={styles.rescueSide}><Pill tone={tone}>{item.priority}</Pill><Pressable onPress={(event) => { event.stopPropagation?.(); onHelp(); }} style={[styles.helpButton, isHelping && styles.helpButtonActive]}><Text style={[styles.helpButtonText, isHelping && styles.helpButtonTextActive]}>{isHelping ? '✓ Helping' : 'I can help'}</Text></Pressable></View>
      </Pressable>
      {canUpdateStatus && !compact ? <View style={styles.reportStatusEditor}><View style={styles.reportStatusHeading}><Text style={styles.reportStatusLabel}>UPDATE RESCUE STATUS</Text>{item.statusUpdatedAt ? <Text style={styles.reportStatusTime}>Updated {new Date(item.statusUpdatedAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</Text> : null}</View><View style={styles.reportStatusChoices}>{REPORT_STATUSES.map((status) => <Pressable key={status} accessibilityRole="button" accessibilityState={{ selected: item.priority === status }} onPress={() => onStatusChange(status)} style={[styles.reportStatusChoice, item.priority === status && styles.reportStatusChoiceActive]}><Text style={[styles.reportStatusChoiceText, item.priority === status && styles.reportStatusChoiceTextActive]}>{status}</Text></Pressable>)}</View></View> : null}
    </View>
  );
}

function FeedHeader({ name, time, image = AVATAR }) {
  return <View style={styles.feedHeader}><Image source={{ uri: image }} style={styles.feedAvatar} /><View><Text style={styles.feedName}>{name}</Text><Text style={styles.feedTime}>{time}</Text></View></View>;
}

function FeedActions({ id, liked, onLike, onComment }) {
  return <View style={styles.feedActions}><Pressable onPress={onLike}><Text style={[styles.feedActionText, liked && { color: '#D66E55' }]}>{liked ? '♥  You liked this' : '♡  Send a kind heart'}</Text></Pressable><Pressable onPress={onComment}><Text style={styles.feedActionText}>◌  Updates</Text></Pressable><Text style={styles.feedActionText}>↗  Share</Text></View>;
}

function EventCard({ date, title, detail, joined, onPress }) {
  return <View style={styles.eventCard}><View style={styles.eventDate}><Text style={styles.eventDateNum}>{date}</Text><Text style={styles.eventMonth}>OCT</Text></View><View style={{ flex: 1 }}><Text style={styles.eventTitle}>{title}</Text><Text style={styles.eventDetail}>{detail}</Text></View><Pressable onPress={onPress} style={[styles.eventJoin, joined && styles.eventJoinActive]}><Text style={[styles.eventJoinText, joined && styles.eventJoinTextActive]}>{joined ? '✓ You’re in' : 'Join'}</Text></Pressable></View>;
}

function Metric({ label, value, note, icon }) {
  return <View style={styles.metricCard}><View style={styles.metricTop}><Text style={styles.metricLabel}>{label}</Text><Text style={styles.metricIcon}>{icon}</Text></View><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricNote}>{note}</Text></View>;
}

function RankRow({ number, name, score, profile }) {
  return <View style={styles.rankRow}><Text style={styles.rankNumber}>{number}</Text><ProfileAvatar profile={profile} size={28} style={styles.rankAvatar} /><Text style={styles.rankName}>{name}</Text><Text style={styles.rankScore}>{score}</Text></View>;
}

function SupportCard({ onPress }) {
  return <Pressable onPress={onPress} style={styles.supportCard}><Text style={styles.supportIcon}>✳</Text><View style={{ flex: 1 }}><Text style={styles.supportTitle}>Connect with a rescue partner</Text><Text style={styles.supportText}>Partner details and payments need a verified organization connection.</Text></View><Text style={styles.supportArrow}>›</Text></Pressable>;
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.paper },
  authContainer: { flex: 1, backgroundColor: '#1E4834' },
  authLoading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1E4834' },
  authLoadingText: { color: '#E1F0D8', fontSize: 12, fontWeight: '700', marginTop: 12 },
  backToHome: { alignSelf: 'flex-start', paddingHorizontal: 11, paddingVertical: 7, backgroundColor: '#FFFFFF', borderRadius: 10, marginBottom: 12 },
  backToHomeText: { color: '#355B3B', fontSize: 12, fontWeight: '900' },
  quickLinkMark: { backgroundColor: '#FFF0E8', borderColor: '#F5D9CA', borderWidth: 1 },
  quickLinkGame: { backgroundColor: '#FFF1DD', borderColor: '#F5D5AD', borderWidth: 1 },
  guardianBar: { backgroundColor: '#244E3A', borderRadius: 16, padding: 12, marginBottom: 20, flexDirection: 'row', alignItems: 'center' },
  guardianIcon: { fontSize: 25, marginRight: 10 },
  guardianTitle: { color: '#CBE9B1', fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
  guardianText: { color: '#E1EAE0', fontSize: 11, lineHeight: 13, marginTop: 3, paddingRight: 6 },
  guardianButton: { backgroundColor: '#B9E77D', paddingHorizontal: 9, paddingVertical: 8, borderRadius: 9 },
  guardianButtonText: { color: '#183D2D', fontSize: 11, fontWeight: '900' },
  mapNotice: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: '#FFF7E8', borderRadius: 15, borderWidth: 1, borderColor: '#F0E3CC', padding: 12, marginBottom: 14 },
  mapNoticeIcon: { fontSize: 22, marginRight: 10 },
  mapNoticeTitle: { color: '#55452F', fontSize: 12, fontWeight: '900' },
  mapNoticeText: { color: '#7E725F', fontSize: 12, lineHeight: 15, marginTop: 4 },
  mapLocationButton: { minHeight: 37, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', paddingHorizontal: 11, paddingVertical: 7, borderRadius: 10, borderWidth: 1, borderColor: '#D8E8D6', backgroundColor: '#F1F7EF', marginTop: -2, marginBottom: 8 },
  mapLocationDot: { color: '#258A50', fontSize: 12, marginRight: 7 },
  mapLocationButtonText: { color: '#365E3F', fontSize: 11, fontWeight: '800' },
  mapSearchPrivacy: { color: '#879289', fontSize: 9, marginTop: -7, marginBottom: 9 },
  mapAttribution: { color: '#8A958C', fontSize: 9, marginTop: -4, marginBottom: 14 },
  aboutText: { color: '#66766A', fontSize: 13, lineHeight: 17, marginBottom: 8 },
  profileIdentity: { color: '#385C3B', fontSize: 13, fontWeight: '800', marginBottom: 8 },
  profileSummary: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 }, profileSummaryName: { color: C.forest, fontSize: 14, fontWeight: '900' }, profileSummaryHandle: { color: '#718078', fontSize: 11, marginTop: 3 }, profileSummaryCity: { color: '#718078', fontSize: 10, marginTop: 3 },
  gpsButton: { minHeight: 42, borderRadius: 11, paddingHorizontal: 11, flexDirection: 'row', alignItems: 'center', backgroundColor: '#EAF4E7', borderWidth: 1, borderColor: '#D4E6D0', marginTop: 7 },
  gpsButtonIcon: { color: '#477347', fontSize: 17, fontWeight: '900', marginRight: 8 },
  gpsButtonText: { color: '#426545', fontSize: 12, fontWeight: '900' },
  gpsPinCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F2F8EF', borderRadius: 10, padding: 9, marginTop: 7 },
  gpsPinIcon: { fontSize: 19, marginRight: 8 },
  gpsPinTitle: { color: '#355A37', fontSize: 12, fontWeight: '900' },
  gpsPinCoords: { color: '#708071', fontSize: 11, marginTop: 3 },
  topHeader: { height: 58, paddingHorizontal: 19, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: C.line, backgroundColor: C.paper },
  guideHelpButton: { height: 31, width: 31, borderRadius: 16, backgroundColor: C.forest, alignItems: 'center', justifyContent: 'center', marginRight: 8 }, guideHelpText: { color: C.white, fontSize: 17, lineHeight: 20, fontWeight: '900' },
  guideBackdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 18, backgroundColor: 'rgba(12,25,18,0.62)' }, guideCard: { width: '100%', maxWidth: 430, borderRadius: 22, padding: 20, backgroundColor: C.white, borderWidth: 1, borderColor: '#E4EAE0', shadowColor: '#102619', shadowOpacity: 0.2, shadowRadius: 20, elevation: 12 }, guideTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, guideProgressText: { color: '#77877A', fontSize: 10, fontWeight: '900', letterSpacing: 1 }, guideSkip: { color: '#66816B', fontSize: 12, fontWeight: '800', padding: 5 }, guideTrack: { height: 5, borderRadius: 5, backgroundColor: '#E9EEE6', overflow: 'hidden', marginTop: 8, marginBottom: 18 }, guideFill: { height: '100%', borderRadius: 5, backgroundColor: '#84B568' }, guideEyebrow: { color: '#6C9360', fontSize: 10, fontWeight: '900', letterSpacing: 0.8 }, guideTitle: { color: C.forest, fontSize: 22, lineHeight: 27, fontWeight: '900', marginTop: 7 }, guideBody: { color: '#647268', fontSize: 13, lineHeight: 19, marginTop: 8, marginBottom: 17 }, guideActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }, guideBack: { borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14, backgroundColor: '#EEF3EC' }, guideBackText: { color: '#416448', fontSize: 12, fontWeight: '800' }, guideDisabled: { opacity: 0.4 }, guideNext: { borderRadius: 11, paddingVertical: 11, paddingHorizontal: 18, backgroundColor: C.forest }, guideNextText: { color: C.white, fontSize: 12, fontWeight: '900' },
  brandRow: { flexDirection: 'row', alignItems: 'center' }, brandMark: { width: 31, height: 31, borderRadius: 11, backgroundColor: C.leaf, alignItems: 'center', justifyContent: 'center', marginRight: 9, transform: [{ rotate: '-7deg' }] }, brandMarkText: { fontSize: 19, color: C.forest, fontWeight: '800' }, brandName: { fontSize: 16, fontWeight: '900', letterSpacing: -0.5, color: C.forest }, brandDot: { color: '#77A260' },
  headerActions: { flexDirection: 'row', alignItems: 'center' }, locationPill: { height: 31, paddingHorizontal: 9, borderRadius: 10, backgroundColor: C.white, justifyContent: 'center', marginRight: 7, borderWidth: 1, borderColor: C.line }, locationText: { fontSize: 11, color: C.forest, fontWeight: '700' }, notificationButton: { height: 33, width: 33, borderRadius: 11, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center', marginRight: 8 }, notificationDot: { position: 'absolute', height: 6, width: 6, borderRadius: 4, backgroundColor: C.orange, right: 6, top: 6, borderWidth: 1, borderColor: C.white }, headerAvatar: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: C.white },
  scroll: { flex: 1 }, scrollContent: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 134 },
  greeting: { marginBottom: 15 }, label: { color: '#79917F', fontSize: 11, letterSpacing: 1.2, fontWeight: '800' }, pageTitle: { color: C.forest, fontSize: 26, fontWeight: '900', letterSpacing: -0.7, marginTop: 6 }, pageSub: { color: C.muted, fontSize: 12, lineHeight: 17, marginTop: 4 }, pageIntro: { marginBottom: 17 },
  heroCard: { minHeight: 192, padding: 18, borderRadius: 22, backgroundColor: C.forest, flexDirection: 'row', alignItems: 'center', overflow: 'hidden', marginBottom: 13, position: 'relative' }, heroCopy: { flex: 1.15, zIndex: 2 }, heroKicker: { color: '#C6E8AD', fontSize: 10, letterSpacing: 1 }, heroTitle: { color: C.white, fontSize: 30, lineHeight: 32, letterSpacing: -1, fontWeight: '800', marginTop: 8 }, heroText: { color: '#D2E0D4', fontSize: 11, lineHeight: 14, marginTop: 7, marginBottom: 12, maxWidth: 195 }, heroPhotoWrap: { width: 125, height: 153, borderRadius: 62, overflow: 'hidden', borderWidth: 3, borderColor: '#B9E77D', marginLeft: 5, zIndex: 1, transform: [{ rotate: '4deg' }] }, heroPhoto: { width: '100%', height: '100%' }, photoCaption: { position: 'absolute', bottom: 6, left: 5, right: 5, backgroundColor: 'rgba(255,255,255,0.94)', borderRadius: 9, paddingVertical: 5, alignItems: 'center' }, photoCaptionName: { color: C.forest, fontSize: 10, fontWeight: '800', letterSpacing: 0.8 }, photoCaptionText: { color: '#79877C', fontSize: 9, fontWeight: '700', letterSpacing: 0.3 }, heroLeafOne: { position: 'absolute', width: 95, height: 95, borderRadius: 95, backgroundColor: 'rgba(185,231,125,0.08)', right: -27, top: -43 }, heroLeafTwo: { position: 'absolute', width: 57, height: 57, borderRadius: 57, backgroundColor: 'rgba(185,231,125,0.07)', left: '48%', bottom: -33 },
  button: { borderRadius: 11, minHeight: 40, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' }, buttonDark: { backgroundColor: C.forest }, buttonLime: { backgroundColor: C.leaf }, buttonSoft: { backgroundColor: '#EFF4EC' }, buttonOutline: { backgroundColor: C.white, borderWidth: 1, borderColor: '#DDE5DA' }, buttonText: { color: C.white, fontSize: 12, fontWeight: '800' }, buttonTextDark: { color: C.forest }, buttonSmall: { minHeight: 31, borderRadius: 9, paddingHorizontal: 11 }, buttonTextSmall: { fontSize: 11 }, pressed: { opacity: 0.78, transform: [{ scale: 0.98 }] },
  statsRow: { flexDirection: 'row', marginBottom: 11 }, statCard: { flex: 1, minHeight: 84, backgroundColor: C.white, borderRadius: 15, padding: 10, marginRight: 7, borderWidth: 1, borderColor: C.line, position: 'relative' }, statLabel: { color: '#768279', fontSize: 11, fontWeight: '600', maxWidth: '75%' }, statIcon: { position: 'absolute', right: 8, top: 8, color: '#628464', fontSize: 14 }, statValue: { fontSize: 20, color: C.forest, fontWeight: '800', marginTop: 6 }, statFoot: { color: '#59825E', fontSize: 10, marginTop: 1, fontWeight: '700' },
  quickLinks: { flexDirection: 'row', marginBottom: 12 }, quickLink: { flex: 1, backgroundColor: '#EAF2E8', borderRadius: 14, padding: 10, marginRight: 7, minHeight: 82 }, quickIcon: { fontSize: 19, color: C.forest }, quickTitle: { color: C.forest, fontSize: 12, fontWeight: '900', marginTop: 4 }, quickSub: { color: '#758579', fontSize: 11, marginTop: 2 },
  sectionBlock: { marginBottom: 19 }, sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 11 }, sectionTitle: { color: C.forest, fontSize: 16, fontWeight: '900', letterSpacing: -0.2 }, sectionSubtitle: { color: C.muted, fontSize: 12, marginTop: 3 }, linkText: { color: '#608860', fontSize: 12, fontWeight: '800' },
  rescueRow: { backgroundColor: C.white, borderRadius: 15, borderWidth: 1, borderColor: C.line, padding: 9, marginBottom: 9 }, rescueRowMain: { flexDirection: 'row', alignItems: 'center' }, rescueRowCompact: { marginBottom: 8, padding: 8 }, rescueThumb: { width: 48, height: 48, borderRadius: 12, backgroundColor: '#E8EFE7', marginRight: 10 }, rescueThumbEmoji: { alignItems: 'center', justifyContent: 'center' }, rescueInfo: { flex: 1, minWidth: 0 }, rescueName: { color: '#27392D', fontSize: 11, fontWeight: '800' }, rescueDetails: { color: '#859087', fontSize: 10, marginTop: 3 }, rescueDescription: { color: '#718078', fontSize: 10, marginTop: 3 }, rescueSide: { alignItems: 'flex-end', marginLeft: 5 }, pill: { paddingHorizontal: 7, paddingVertical: 4, borderRadius: 20, alignSelf: 'flex-start' }, pillOrange: { backgroundColor: '#FFF0E9' }, pillGreen: { backgroundColor: '#EAF4E8' }, pillGold: { backgroundColor: '#FFF4D8' }, pillText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.2 }, pillTextOrange: { color: '#B75D3D' }, pillTextGreen: { color: '#4C8653' }, pillTextGold: { color: '#97701C' }, helpButton: { marginTop: 6, borderRadius: 8, backgroundColor: C.forest, paddingHorizontal: 8, paddingVertical: 6 }, helpButtonActive: { backgroundColor: '#EAF3E9' }, helpButtonText: { fontSize: 10, color: C.white, fontWeight: '800' }, helpButtonTextActive: { color: C.forest }, reportStatusEditor: { borderTopWidth: 1, borderTopColor: '#EFF1ED', marginTop: 9, paddingTop: 8 }, reportStatusHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 7 }, reportStatusLabel: { color: '#78877B', fontSize: 9, fontWeight: '800', letterSpacing: 0.5 }, reportStatusTime: { color: '#929B92', fontSize: 9 }, reportStatusChoices: { flexDirection: 'row', flexWrap: 'wrap' }, reportStatusChoice: { borderWidth: 1, borderColor: '#E3E8E1', backgroundColor: '#FCFDFA', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 6, marginRight: 5, marginBottom: 4 }, reportStatusChoiceActive: { borderColor: '#91BB7C', backgroundColor: '#EDF6E9' }, reportStatusChoiceText: { color: '#637267', fontSize: 9, fontWeight: '700' }, reportStatusChoiceTextActive: { color: C.forest },
  missionCard: { borderRadius: 19, padding: 16, backgroundColor: '#EAF3E9', marginBottom: 19, overflow: 'hidden' }, missionTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, missionLabel: { color: '#648268', fontSize: 10 }, xpPill: { backgroundColor: C.white, borderRadius: 20, paddingHorizontal: 8, paddingVertical: 5 }, xpText: { color: '#648268', fontSize: 10, fontWeight: '800' }, missionTitle: { color: C.forest, fontSize: 14, fontWeight: '800', marginTop: 12 }, missionText: { color: '#718277', fontSize: 11, lineHeight: 14, marginTop: 4, marginBottom: 11 }, progressLine: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 }, progressTrack: { height: 5, borderRadius: 5, backgroundColor: '#D3E1D1', flex: 1, marginRight: 8, overflow: 'hidden' }, progressFill: { height: '100%', width: '56%', backgroundColor: '#78A867', borderRadius: 5 }, progressLabel: { color: '#6E806F', fontSize: 10 },
  horizontalCards: { paddingRight: 18 }, animalCard: { width: 225, backgroundColor: C.white, borderRadius: 16, borderWidth: 1, borderColor: C.line, overflow: 'hidden', marginRight: 10, marginBottom: 10 }, animalCardWide: { width: '100%', marginRight: 0, marginBottom: 12 }, animalImageWrap: { height: 130, position: 'relative', backgroundColor: '#E8EFE7' }, animalImage: { width: '100%', height: '100%', resizeMode: 'cover' }, animalImageWide: { height: 158 }, animalNoPhoto: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#E8EFE7' }, animalTag: { position: 'absolute', left: 9, top: 9, backgroundColor: 'rgba(255,255,255,0.94)', borderRadius: 20, paddingHorizontal: 8, paddingVertical: 5 }, animalTagText: { color: C.forest, fontSize: 10, fontWeight: '800' }, heartButton: { position: 'absolute', top: 8, right: 8, width: 29, height: 29, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.95)', alignItems: 'center', justifyContent: 'center' }, heartText: { color: '#738078', fontSize: 16 }, heartActive: { color: '#DC7058' }, animalCardBody: { padding: 11 }, animalTitleLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, animalName: { fontSize: 12, color: C.forest, fontWeight: '800' }, animalAge: { fontSize: 10, color: '#829087' }, animalMeta: { fontSize: 11, color: '#829087', marginTop: 2 }, animalLocation: { fontSize: 10, color: '#68776C', marginTop: 9 }, animalCardFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }, animalNote: { color: '#708077', fontSize: 10, flex: 1, marginRight: 5 },
  impactTeaser: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderRadius: 16, backgroundColor: C.forest, padding: 15, marginBottom: 15 }, impactTeaserLabel: { color: '#C6E8AD', fontSize: 11 }, impactTeaserTitle: { color: C.white, fontSize: 14, fontWeight: '900', marginTop: 5 }, impactTeaserText: { color: '#D2E0D4', fontSize: 11, marginTop: 3 },
  filterRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 11, flexWrap: 'wrap' }, filterChip: { borderWidth: 1, borderColor: '#E3E8E1', backgroundColor: C.white, borderRadius: 18, paddingHorizontal: 10, paddingVertical: 7, marginRight: 6, marginBottom: 6 }, filterChipActive: { backgroundColor: C.forest, borderColor: C.forest }, filterChipText: { fontSize: 11, color: '#65746A', fontWeight: '700' }, filterChipTextActive: { color: C.white },
  mapCanvas: { height: 235, backgroundColor: '#EDF2E8', borderRadius: 20, overflow: 'hidden', position: 'relative', marginBottom: 7 }, park: { position: 'absolute', borderRadius: 15, backgroundColor: '#DCEBD5' }, road: { position: 'absolute', height: 10, borderRadius: 9, backgroundColor: C.white, borderWidth: 1, borderColor: '#E3E9DF' }, mapName: { position: 'absolute', fontSize: 9, fontWeight: '800', color: '#849287', letterSpacing: 0.6 }, mapPin: { position: 'absolute', width: 29, height: 29, borderRadius: 17, borderBottomLeftRadius: 5, transform: [{ rotate: '-45deg' }], backgroundColor: C.orange, borderWidth: 3, borderColor: C.white, alignItems: 'center', justifyContent: 'center', elevation: 2 }, mapPinGreen: { backgroundColor: '#6B9B70' }, mapPinGold: { backgroundColor: '#DFB654' }, mapPinText: { color: C.white, fontSize: 12, fontWeight: '800', transform: [{ rotate: '45deg' }] }, mapCaption: { position: 'absolute', left: 10, bottom: 10, paddingHorizontal: 9, paddingVertical: 6, backgroundColor: C.white, borderRadius: 9 }, mapCaptionText: { color: '#718078', fontSize: 10, fontWeight: '700' }, mapLegendRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 17 }, legendItem: { color: '#758078', fontSize: 10, marginRight: 12 }, demoLabel: { marginLeft: 'auto', color: '#98A198', fontSize: 9, fontWeight: '800', letterSpacing: 0.8 }, safetyNote: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: '#FFF7E5', borderRadius: 15, padding: 12, marginTop: 3 }, safetyIcon: { color: '#AD7A2E', fontSize: 17, marginRight: 10 }, safetyTitle: { color: '#654C21', fontSize: 11, fontWeight: '800' }, safetyText: { color: '#8E7950', fontSize: 11, lineHeight: 12, marginTop: 3 },
  segmented: { flexDirection: 'row', backgroundColor: '#EBEEE8', padding: 4, borderRadius: 13, marginBottom: 14 }, segment: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center' }, segmentActive: { backgroundColor: C.white, elevation: 1 }, segmentText: { color: '#708077', fontSize: 11, fontWeight: '700' }, segmentTextActive: { color: C.forest, fontWeight: '800' }, discoverBanner: { backgroundColor: '#EAF3E9', borderRadius: 19, padding: 16, flexDirection: 'row', alignItems: 'center', marginBottom: 13, overflow: 'hidden' }, discoverBannerLabel: { fontSize: 10 }, discoverBannerTitle: { color: C.forest, fontSize: 17, lineHeight: 21, fontWeight: '800', marginTop: 6, maxWidth: 245 }, discoverBannerText: { color: '#64796A', fontSize: 11, lineHeight: 12, marginTop: 5, maxWidth: 255 }, discoverBannerArt: { fontSize: 50, opacity: 0.8 }, explorerBanner: { borderRadius: 19, backgroundColor: '#CBEEDA', padding: 17, marginBottom: 14 }, explorerLevel: { color: '#66816A', fontSize: 10 }, explorerTitle: { color: C.forest, fontSize: 19, fontWeight: '800', marginTop: 8, maxWidth: 290 }, explorerText: { color: '#5C7A64', fontSize: 11, lineHeight: 14, maxWidth: 290, marginTop: 5 }, streakText: { color: '#5F7D63', fontSize: 11, fontWeight: '800', marginTop: 10 }, habitatRow: { paddingBottom: 12 }, habitatChip: { width: 79, height: 62, alignItems: 'center', justifyContent: 'center', backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 13, marginRight: 7 }, habitatActive: { backgroundColor: C.forest, borderColor: C.forest }, habitatEmoji: { fontSize: 16, marginBottom: 3 }, habitatText: { fontSize: 10, color: '#5D7062', fontWeight: '700' }, habitatTextActive: { color: C.white }, speciesGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 15 }, speciesCard: { width: '48.5%', backgroundColor: C.white, borderRadius: 15, borderWidth: 1, borderColor: C.line, padding: 8, marginBottom: 9 }, speciesImage: { height: 100, width: '100%', borderRadius: 11, backgroundColor: '#E9F1E9' }, speciesName: { color: C.forest, fontSize: 11, fontWeight: '800', marginTop: 8 }, speciesHabitat: { color: '#859187', fontSize: 10, marginTop: 2 }, speciesLink: { color: '#5D875D', fontSize: 10, fontWeight: '800', marginTop: 8 }, speciesFact: { color: '#6F8074', fontSize: 10, lineHeight: 11, marginTop: 6, minHeight: 44 }, listenButton: { backgroundColor: '#EFF4EC', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2, alignSelf: 'flex-start', marginTop: 4 },
  shareComposer: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 16, padding: 10, flexDirection: 'row', alignItems: 'center', marginBottom: 13 }, composerInput: { flex: 1, minHeight: 40, maxHeight: 78, paddingHorizontal: 8, color: C.ink, fontSize: 11 }, sendButton: { width: 31, height: 31, borderRadius: 11, backgroundColor: C.forest, alignItems: 'center', justifyContent: 'center' }, sendButtonText: { color: C.white, fontSize: 16, fontWeight: '800' }, feedCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 17, padding: 13, marginBottom: 12 }, feedHeader: { flexDirection: 'row', alignItems: 'center' }, feedAvatar: { width: 34, height: 34, borderRadius: 17, marginRight: 9, backgroundColor: '#E3ECE2' }, feedName: { color: C.forest, fontSize: 11, fontWeight: '800' }, feedTime: { color: '#89938A', fontSize: 10, marginTop: 2 }, feedText: { color: '#57675C', fontSize: 11, lineHeight: 15, marginTop: 11, marginBottom: 10 }, feedPhoto: { width: '100%', height: 148, borderRadius: 12, backgroundColor: '#E9EEE7' }, feedActions: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#EFF1ED', paddingTop: 10, marginTop: 10 }, feedActionText: { color: '#7F8B82', fontSize: 10, fontWeight: '700' }, eventCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 15, padding: 10, marginBottom: 9 }, eventDate: { width: 41, height: 43, borderRadius: 12, backgroundColor: '#EEF5E8', alignItems: 'center', justifyContent: 'center', marginRight: 10 }, eventDateNum: { color: '#527758', fontSize: 16, fontWeight: '800', lineHeight: 17 }, eventMonth: { color: '#648268', fontSize: 9, fontWeight: '800' }, eventTitle: { color: C.forest, fontSize: 11, fontWeight: '800' }, eventDetail: { color: '#859087', fontSize: 10, marginTop: 4 }, eventJoin: { backgroundColor: '#EEF4EC', borderRadius: 8, paddingHorizontal: 9, paddingVertical: 7, marginLeft: 5 }, eventJoinActive: { backgroundColor: C.forest }, eventJoinText: { color: C.forest, fontSize: 10, fontWeight: '800' }, eventJoinTextActive: { color: C.white },
  impactBanner: { backgroundColor: C.forest, borderRadius: 20, padding: 17, flexDirection: 'row', alignItems: 'center', marginBottom: 13 }, impactOverline: { color: '#C6E8AD', fontSize: 10 }, impactBannerTitle: { color: C.white, fontSize: 16, lineHeight: 20, fontWeight: '800', marginTop: 6, maxWidth: 220 }, impactBannerText: { color: '#CCDBCE', fontSize: 11, lineHeight: 12, marginTop: 4, maxWidth: 228 }, leafScore: { width: 69, height: 69, borderRadius: 35, backgroundColor: 'rgba(185,231,125,0.12)', borderWidth: 1, borderColor: 'rgba(185,231,125,0.35)', alignItems: 'center', justifyContent: 'center', marginLeft: 8 }, leafScoreNumber: { color: C.leaf, fontSize: 20, fontWeight: '800' }, leafScoreLabel: { color: '#C8D9CA', fontSize: 9, fontWeight: '800', letterSpacing: 0.5 }, impactStats: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 4 }, metricCard: { width: '48.5%', backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 15, padding: 11, marginBottom: 9 }, metricTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, metricLabel: { color: '#7D8980', fontSize: 10, fontWeight: '700' }, metricIcon: { color: '#6E9569', fontSize: 12 }, metricValue: { color: C.forest, fontSize: 20, fontWeight: '800', marginTop: 4 }, metricNote: { color: '#719078', fontSize: 10, marginTop: 2 }, panel: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 17, padding: 13, marginBottom: 12 }, barChart: { flexDirection: 'row', height: 145, alignItems: 'flex-end', justifyContent: 'space-around', paddingTop: 13, borderBottomWidth: 1, borderBottomColor: '#EDF0EA' }, chartColumn: { alignItems: 'center', justifyContent: 'flex-end', height: '100%', width: 33 }, chartValue: { color: '#79917F', fontSize: 10, marginBottom: 4 }, chartBar: { width: 19, backgroundColor: '#9CCC83', borderTopLeftRadius: 6, borderTopRightRadius: 6 }, chartMonth: { color: '#89938A', fontSize: 10, marginTop: 5 }, badgesGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }, badgeCard: { width: '24%', alignItems: 'center', borderRadius: 12, backgroundColor: '#FAFBF8', borderWidth: 1, borderColor: '#EDF0EA', paddingVertical: 8, paddingHorizontal: 3, marginBottom: 5 }, badgeIcon: { width: 37, height: 37, borderRadius: 20, backgroundColor: '#EFF5E9', alignItems: 'center', justifyContent: 'center', marginBottom: 6 }, badgeTitle: { color: C.forest, fontSize: 9, fontWeight: '800', textAlign: 'center' }, badgeNote: { color: '#859187', fontSize: 9, textAlign: 'center', marginTop: 3 }, rankRow: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#EFF1ED', paddingVertical: 8 }, rankNumber: { color: '#90A091', fontSize: 11, fontWeight: '800', width: 20 }, rankAvatar: { width: 29, height: 29, borderRadius: 15, marginRight: 8 }, rankName: { flex: 1, color: C.forest, fontSize: 11, fontWeight: '700' }, rankScore: { color: '#849087', fontSize: 10 },
  supportCard: { flexDirection: 'row', alignItems: 'center', padding: 13, borderRadius: 15, backgroundColor: '#FFF7E5', marginTop: 3, marginBottom: 13 }, supportIcon: { fontSize: 19, marginRight: 10, color: '#AD7A2E' }, supportTitle: { color: '#654C21', fontSize: 11, fontWeight: '800' }, supportText: { color: '#8E7950', fontSize: 10, marginTop: 3 }, supportArrow: { color: '#8E7950', fontSize: 20, marginLeft: 7 },
  backendNotice: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, backgroundColor: '#FFF7E5', padding: 10, marginBottom: 13, borderWidth: 1, borderColor: '#F0E3C2' }, backendNoticeLive: { backgroundColor: '#EAF4E8', borderColor: '#D9E8D4' }, backendDot: { width: 8, height: 8, borderRadius: 5, backgroundColor: '#C58B38', marginRight: 9 }, backendDotLive: { backgroundColor: '#4D9B61' }, backendTitle: { color: '#8A6426', fontSize: 10, fontWeight: '800', letterSpacing: 0.4 }, backendTitleLive: { color: '#3B7546' }, backendSub: { color: '#718078', fontSize: 10, marginTop: 3 }, sourceLabel: { color: '#8B958D', fontSize: 9, marginTop: 3 }, sampleLabel: { color: '#929B92', fontSize: 10, fontWeight: '800', letterSpacing: 0.6, marginBottom: 8 },
  dailyRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }, dailyDay: { width: 32, height: 49, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F5F7F2', borderWidth: 1, borderColor: '#E6ECE2' }, dailyDayDone: { backgroundColor: '#E4F2D9', borderColor: '#CDE3BE' }, dailyDayName: { color: '#829087', fontSize: 10, fontWeight: '700' }, dailyDayIcon: { color: '#6B9761', fontSize: 14, marginTop: 3 }, companionPreview: { flexDirection: 'row', alignItems: 'center', borderRadius: 14, padding: 13, marginBottom: 10 }, companionName: { color: C.forest, fontSize: 11, fontWeight: '800' }, optionRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 4 }, optionChip: { width: 46, height: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E3E8E1', borderRadius: 10, marginRight: 6, marginBottom: 4, backgroundColor: C.white }, optionChipActive: { borderColor: '#87B66D', backgroundColor: '#EFF7E8' }, choiceChip: { borderWidth: 1, borderColor: '#E3E8E1', borderRadius: 11, paddingHorizontal: 9, paddingVertical: 7, marginRight: 5, marginBottom: 5, backgroundColor: C.white }, choiceChipActive: { backgroundColor: C.forest, borderColor: C.forest }, choiceText: { color: '#637267', fontSize: 10, fontWeight: '700' }, choiceTextActive: { color: C.white }, cleanupNote: { color: '#89938A', fontSize: 10, marginBottom: 9 }, cleanupGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }, cleanupItem: { width: '31%', height: 68, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F4F7F0', borderRadius: 11, marginBottom: 7 }, cleanupItemDone: { backgroundColor: '#E7F4E4' }, cleanupItemLabel: { color: '#758579', fontSize: 9, marginTop: 3 }, goalCard: { borderWidth: 1, borderColor: C.line, borderRadius: 15, padding: 12, backgroundColor: C.white, marginBottom: 9 }, goalTop: { flexDirection: 'row', alignItems: 'center' }, goalIcon: { fontSize: 24, marginRight: 10 }, goalTitle: { color: C.forest, fontSize: 11, fontWeight: '800' }, goalTrack: { height: 6, backgroundColor: '#EDF1EA', borderRadius: 5, overflow: 'hidden', marginTop: 11, marginBottom: 8 }, goalFill: { height: '100%', backgroundColor: '#80AC68', borderRadius: 5 }, goalFoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, goalAmount: { color: '#758579', fontSize: 10, fontWeight: '700' }, friendInvite: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F4F7F1', borderRadius: 13, padding: 10, marginBottom: 14 }, badgeCardLocked: { opacity: 0.55 }, badgeIconEarned: { backgroundColor: '#E5F3D9' }, activityRow: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#EFF1ED', paddingVertical: 9 }, activityIcon: { fontSize: 15, marginRight: 9, color: '#82A870' }, activityName: { color: C.forest, fontSize: 11, fontWeight: '800', textTransform: 'capitalize' }, activityTime: { color: '#89938A', fontSize: 9, marginTop: 2 }, activityPoints: { color: '#648A5A', fontSize: 11, fontWeight: '800' }, emptyNote: { color: '#89938A', fontSize: 11, paddingVertical: 8 }, privacyNote: { color: '#89938A', fontSize: 10, lineHeight: 11, marginTop: 7 }, reportMetaRow: { flexDirection: 'row', alignItems: 'center' }, reportCountInput: { width: 92, marginRight: 8 }, reportTimeBox: { height: 39, flex: 1, borderWidth: 1, borderColor: '#E3E8E1', borderRadius: 11, paddingHorizontal: 11, justifyContent: 'center', backgroundColor: '#FCFDFA' }, reportTimeLabel: { color: '#8B958D', fontSize: 9, fontWeight: '800' }, reportTimeValue: { color: C.ink, fontSize: 11, marginTop: 2 },
  fab: { position: 'absolute', left: 17, bottom: 81, borderRadius: 18, paddingHorizontal: 14, height: 48, flexDirection: 'row', alignItems: 'center', backgroundColor: C.forest, elevation: 6, shadowColor: '#153A28', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } }, fabPlus: { color: C.leaf, fontSize: 20, fontWeight: '700', marginRight: 5 }, fabLabel: { color: C.white, fontSize: 10, fontWeight: '800', letterSpacing: 0.8 }, bottomNav: { height: 64, borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.white, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingHorizontal: 5 }, navItem: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 58, position: 'relative' }, navIcon: { color: '#849087', fontSize: 18, lineHeight: 22 }, navIconActive: { color: C.forest }, navLabel: { color: '#849087', fontSize: 9, fontWeight: '700', marginTop: 2 }, navLabelActive: { color: C.forest, fontWeight: '800' }, navActiveDot: { position: 'absolute', bottom: 1, width: 4, height: 4, backgroundColor: '#86B76B', borderRadius: 2 },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(12,28,19,0.55)' }, modalSheet: { maxHeight: '94%', backgroundColor: C.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 19, paddingTop: 9, paddingBottom: Platform.OS === 'ios' ? 25 : 15 }, modalHandle: { alignSelf: 'center', width: 37, height: 4, borderRadius: 3, backgroundColor: '#DCE2DA', marginBottom: 14 }, modalHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 14 }, modalTitle: { color: C.forest, fontSize: 21, fontWeight: '800', marginTop: 5 }, modalSub: { color: '#7B887F', fontSize: 11, lineHeight: 13, marginTop: 3, maxWidth: 280 }, closeButton: { width: 30, height: 30, borderRadius: 10, backgroundColor: '#F0F3EE', alignItems: 'center', justifyContent: 'center', marginLeft: 8 }, closeText: { color: '#53665A', fontSize: 20, lineHeight: 22 }, formLabel: { color: '#536259', fontSize: 11, fontWeight: '800', marginBottom: 6, marginTop: 7 }, typeGrid: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 3 }, typeChip: { borderWidth: 1, borderColor: '#E3E8E1', backgroundColor: '#FCFDFA', borderRadius: 11, paddingHorizontal: 9, paddingVertical: 8, marginRight: 6, marginBottom: 6 }, typeChipActive: { backgroundColor: C.forest, borderColor: C.forest }, typeChipText: { color: '#637267', fontSize: 11, fontWeight: '700' }, typeChipTextActive: { color: C.white }, input: { borderWidth: 1, borderColor: '#E3E8E1', borderRadius: 11, paddingHorizontal: 11, paddingVertical: 10, color: C.ink, backgroundColor: '#FCFDFA', fontSize: 11, minHeight: 39 }, textArea: { height: 69, paddingTop: 10 }, photoActions: { flexDirection: 'row' }, photoAction: { flex: 1, backgroundColor: '#F7FAF5', borderWidth: 1, borderColor: '#DDE7DA', borderRadius: 12, height: 51, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginRight: 7 }, photoActionIcon: { fontSize: 16, marginRight: 7 }, photoActionText: { color: C.forest, fontSize: 11, fontWeight: '800' }, photoPreviewRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 }, photoPreview: { width: 35, height: 35, borderRadius: 8, marginRight: 8 }, photoPreviewText: { color: '#5E7663', fontSize: 11, fontWeight: '700', flex: 1 }, removePhoto: { color: '#B75D3D', fontSize: 11, fontWeight: '700' }, triageNote: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: '#EEF6EB', borderRadius: 11, padding: 9, marginVertical: 11 }, triageText: { color: '#5C7C61', fontSize: 10, lineHeight: 11, marginLeft: 7, flex: 1 }, demoFootnote: { color: '#9AA39A', fontSize: 9, textAlign: 'center', marginTop: 8, fontWeight: '700', letterSpacing: 0.6 }, toast: { position: 'absolute', bottom: 78, left: 18, right: 18, backgroundColor: C.forest, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, alignItems: 'center', elevation: 8 }, toastText: { color: C.white, fontSize: 11, fontWeight: '700', textAlign: 'center' },
});

