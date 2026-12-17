import React, { useEffect, useState } from 'react';
import {
  Alert,
  AppState,
  Linking,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { hideDeskling, reactDeskling, setDesklingCharacter, setDesklingIdleEnabled, setDesklingSleeping, showDeskling, sayDeskling } from '../lib/deskling';

const KEY = 'ecoguardian-deskling-suite-v1';
const DEFAULTS = {
  character: 'Deskling',
  idleStrolls: true,
  stretch: true,
  water: true,
  stretchIntervalMin: 45,
  waterIntervalMin: 60,
  customReminder: '',
  napAfterBreaks: 2,
  onCall: false,
  nextStretchAt: 0,
  nextWaterAt: 0,
  reminders: [],
  tasks: [],
  memories: [],
  meetingAssistant: false,
  meetingNotes: '',
  followUp: '',
  actionItems: '',
  calendarEvents: [],
};

const characters = ['Deskling', 'Pip', 'Nora', 'Bolt', 'Kai'];

function clockMinutes(value) {
  const match = String(value || '').trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  if (minute > 59 || hour > 23) return null;
  if (match[3]) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (/PM/i.test(match[3]) ? 12 : 0);
  }
  return hour * 60 + minute;
}

function clockLabel(minutes) {
  const hour = Math.floor(minutes / 60);
  return String(hour).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
}

function suggestTaskTime(taskId, tasks, calendarEvents) {
  const task = tasks.find((item) => item.id === taskId);
  const duration = Math.max(15, Number(task?.durationMin) || 30);
  const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
  const occupied = [
    ...tasks.filter((item) => item.id !== taskId).map((item) => {
      const start = clockMinutes(item.time);
      return start === null ? null : { start, end: start + Math.max(15, Number(item.durationMin) || 30) };
    }),
    ...(calendarEvents || []).map((event) => {
      const start = Number.isFinite(event.startAt) && new Date(event.startAt).toDateString() === dayStart.toDateString()
        ? new Date(event.startAt).getHours() * 60 + new Date(event.startAt).getMinutes() : null;
      const endDate = Number.isFinite(event.endAt) ? new Date(event.endAt) : null;
      const end = endDate && endDate.toDateString() === dayStart.toDateString()
        ? endDate.getHours() * 60 + endDate.getMinutes() : (start === null ? null : start + 30);
      return start === null ? null : { start, end: Math.max(start + 15, end || start + 30) };
    }),
  ].filter(Boolean);
  const now = new Date();
  const currentMinute = now.getHours() * 60 + now.getMinutes();
  const firstCandidate = Math.max(8 * 60, Math.ceil(currentMinute / 15) * 15);
  for (let candidate = firstCandidate; candidate + duration <= 20 * 60; candidate += 15) {
    if (!occupied.some((slot) => candidate < slot.end && candidate + duration > slot.start)) return clockLabel(candidate);
  }
  return null;
}

function Action({ children, onPress, secondary = false }) {
  return (
    <Pressable onPress={onPress} style={[styles.action, secondary && styles.secondaryAction]}>
      <Text style={[styles.actionText, secondary && styles.secondaryText]}>{children}</Text>
    </Pressable>
  );
}

function Toggle({ label, value, onValueChange }) {
  return (
    <View style={styles.toggleRow}>
      <Text style={styles.body}>{label}</Text>
      <Switch value={value} onValueChange={onValueChange} trackColor={{ false: '#D7DED7', true: '#79B276' }} />
    </View>
  );
}

export default function DesklingCompanion({ supabase }) {
  const [data, setData] = useState(DEFAULTS);
  const [loaded, setLoaded] = useState(false);
  const [page, setPage] = useState('Companion');
  const [desklingSleeping, setDesklingSleepingState] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskTime, setTaskTime] = useState('');
  const [taskDuration, setTaskDuration] = useState('30');
  const [memoryDraft, setMemoryDraft] = useState('');
  const [editingMemoryId, setEditingMemoryId] = useState(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [actionDraft, setActionDraft] = useState('');
  const [messageDraft, setMessageDraft] = useState('');
  const [desklingReply, setDesklingReply] = useState('');
  const [calendarBusy, setCalendarBusy] = useState(false);
  const [googleAccessToken, setGoogleAccessToken] = useState(null);
  const [reminderDraft, setReminderDraft] = useState('');
  const [reminderMinutes, setReminderMinutes] = useState('30');
  const [urgentReminder, setUrgentReminder] = useState(false);
  const firedAlerts = React.useRef(new Set());

  useEffect(() => {
    if (!supabase?.auth) { setGoogleAccessToken(null); return undefined; }
    let active = true;
    supabase.auth.getSession().then(({ data }) => { if (active) setGoogleAccessToken(data?.session?.provider_token || null); }).catch(() => {});
    const { data } = supabase.auth.onAuthStateChange((_event, session) => { setGoogleAccessToken(session?.provider_token || null); });
    return () => { active = false; data?.subscription?.unsubscribe(); };
  }, [supabase]);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(KEY).then((raw) => {
      if (!active) return;
      if (raw) {
        try {
          const restored = { ...DEFAULTS, ...JSON.parse(raw) };
          const now = Date.now();
          if (restored.stretch && !Number(restored.nextStretchAt)) restored.nextStretchAt = now + Math.max(5, Number(restored.stretchIntervalMin) || 45) * 60000;
          if (restored.water && !Number(restored.nextWaterAt)) restored.nextWaterAt = now + Math.max(5, Number(restored.waterIntervalMin) || 60) * 60000;
          setData(restored);
          setActionDraft(restored.actionItems || '');
          setNoteDraft(restored.meetingNotes || '');
          setDesklingCharacter(String(restored.character || 'deskling').toLowerCase());
          setDesklingIdleEnabled(restored.idleStrolls !== false);
          AsyncStorage.setItem(KEY, JSON.stringify(restored)).catch(() => {});
        } catch (_) {
          const initial = { ...DEFAULTS, nextStretchAt: Date.now() + 45 * 60000, nextWaterAt: Date.now() + 60 * 60000 };
          setData(initial);
          AsyncStorage.setItem(KEY, JSON.stringify(initial)).catch(() => {});
        }
      } else {
        const initial = { ...DEFAULTS, nextStretchAt: Date.now() + 45 * 60000, nextWaterAt: Date.now() + 60 * 60000 };
        setData(initial);
        AsyncStorage.setItem(KEY, JSON.stringify(initial)).catch(() => {});
      }
      setLoaded(true);
    }).catch(() => {
      setData({ ...DEFAULTS, nextStretchAt: Date.now() + 45 * 60000, nextWaterAt: Date.now() + 60 * 60000 });
      setLoaded(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!loaded) return undefined;
    const tick = () => {
      if (AppState.currentState && AppState.currentState !== 'active') return;
      const now = Date.now();
      const pending = data.reminders || [];
      for (const reminder of pending) {
        if (!reminder.headSent && reminder.urgent && reminder.dueAt > now && now >= reminder.dueAt - 15 * 60 * 1000) {
          const key = 'head:' + reminder.id;
          if (!firedAlerts.current.has(key)) {
            firedAlerts.current.add(key);
            save({ reminders: pending.map((item) => item.id === reminder.id ? { ...item, headSent: true } : item) });
            sayDeskling('Heads-up: ' + reminder.text + ' is coming up in about 15 minutes.');
            Alert.alert('Heads-up', reminder.text + ' is coming up in about 15 minutes.');
          }
        }
        if (!data.onCall && now >= reminder.dueAt) {
          const key = 'due:' + reminder.id;
          if (!firedAlerts.current.has(key)) {
            firedAlerts.current.add(key);
            sayDeskling('Reminder: ' + reminder.text);
            promptReminder('A reminder from Deskling', reminder.text,
              () => save({ reminders: (data.reminders || []).filter((item) => item.id !== reminder.id) }),
              () => {
                firedAlerts.current.delete(key);
                save({ reminders: (data.reminders || []).map((item) => item.id === reminder.id ? { ...item, dueAt: Date.now() + 15 * 60 * 1000, headSent: true } : item) });
              },
            );
          }
        }
      }
      const habits = [
        { key: 'nextStretchAt', enabled: data.stretch, mins: Math.max(5, Number(data.stretchIntervalMin) || 45), text: 'Time for a stretch break.' },
        { key: 'nextWaterAt', enabled: data.water, mins: Math.max(5, Number(data.waterIntervalMin) || 60), text: 'A water break might feel good.' },
      ];
      for (const habit of habits) {
        const dueAt = Number(data[habit.key] || 0);
        if (habit.enabled && dueAt && now >= dueAt && !data.onCall) {
          const key = habit.key + ':' + dueAt;
          if (firedAlerts.current.has(key)) continue;
          firedAlerts.current.add(key);
          sayDeskling(habit.text);
          promptReminder(habit.text, 'Would you like to mark this done or be reminded in 15 minutes?',
            () => save({ [habit.key]: Date.now() + habit.mins * 60 * 1000 }),
            () => save({ [habit.key]: Date.now() + 15 * 60 * 1000 }),
          );
        }
      }
    };
    tick();
    const timer = setInterval(tick, 15000);
    return () => clearInterval(timer);
  }, [loaded, data]);

  const save = (patch) => {
    setData((previous) => {
      const next = { ...previous, ...patch };
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  const notifySetup = (service) => Alert.alert(
    service + ' is not connected',
    'This control center is ready for the integration, but EcoGuardian still needs its provider sign-in and permissions configured before it can access your account.',
  );

  const promptReminder = (title, message, onYes, onLater) => {
    message = typeof message === 'string' ? message : (message?.text || message?.title || 'You have a reminder.');
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (window.confirm(title + '\n\n' + message)) onYes(); else onLater();
      return;
    }
    Alert.alert(title, message, [
      { text: 'Yes', onPress: onYes },
      { text: 'Remind me later', onPress: onLater },
    ]);
  };

  const addReminder = (textValue = reminderDraft, minuteValue = reminderMinutes, urgentValue = urgentReminder) => {
    const text = String(typeof textValue === 'string' ? textValue : (textValue?.text || textValue?.title || '')).trim();
    const minutes = Math.max(1, Number.parseInt(minuteValue, 10) || 30);
    if (!text) return false;
    save({ reminders: [...(data.reminders || []), {
      id: String(Date.now()) + Math.random().toString(36).slice(2, 6),
      text, dueAt: Date.now() + minutes * 60 * 1000, urgent: urgentValue, headSent: false,
    }] });
    setReminderDraft('');
    setUrgentReminder(false);
    return true;
  };

  const setHabitEnabled = (kind, value, intervalMinutes) => {
    const key = kind === 'stretch' ? 'nextStretchAt' : 'nextWaterAt';
    save({ [kind]: value, [key]: value ? Date.now() + intervalMinutes * 60 * 1000 : 0 });
  };

  const connectGoogleCalendar = async () => {
    if (!supabase?.auth) {
      Alert.alert('Google Calendar needs live sign-in', 'Connect EcoGuardian to its Supabase project first.');
      return;
    }
    if (!googleAccessToken) {
      setCalendarBusy(true);
      try {
        const redirectTo = Platform.OS === 'web' && typeof window !== 'undefined' && window.location.protocol !== 'kindred:'
          ? window.location.href
          : 'kindred://auth/callback';
        const { data, error } = await supabase.auth.linkIdentity({
          provider: 'google',
          options: {
            redirectTo,
            scopes: 'https://www.googleapis.com/auth/calendar.readonly',
            queryParams: { access_type: 'offline', prompt: 'consent' },
          },
        });
        if (error) throw error;
        if (!data?.url) throw new Error('Supabase did not return a Google authorization link.');
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location.protocol === 'kindred:') window.open(data.url, '_blank');
        else if (Platform.OS === 'web') window.location.assign(data.url);
        else await Linking.openURL(data.url);
      } catch (error) {
        Alert.alert('Could not connect Google Calendar', error?.message || 'Enable Google as an identity provider in Supabase, then try again.');
      } finally { setCalendarBusy(false); }
      return;
    }
    setCalendarBusy(true);
    try {
      const params = new URLSearchParams({
        timeMin: new Date().toISOString(),
        timeMax: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        singleEvents: 'true', orderBy: 'startTime', maxResults: '50',
      });
      const response = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events?' + params.toString(), { headers: { Authorization: 'Bearer ' + googleAccessToken } });
      if (!response.ok) throw new Error(response.status === 401 ? 'Google authorization expired. Connect Google Calendar again.' : 'Google Calendar returned status ' + response.status + '.');
      const payload = await response.json();
      const events = (payload.items || []).map((item) => {
        const raw = item.start?.dateTime || (item.start?.date ? item.start.date + 'T09:00:00' : '');
        const endRaw = item.end?.dateTime || (item.end?.date ? item.end.date + 'T09:30:00' : '');
        return { id: String(item.id || item.summary || Math.random()), title: item.summary || 'Calendar event', startAt: Date.parse(raw), endAt: Date.parse(endRaw) };
      }).filter((event) => Number.isFinite(event.startAt));
      const now = Date.now();
      const eventReminders = events.filter((event) => event.startAt - 5 * 60 * 1000 > now).map((event) => ({
        id: 'calendar:' + event.id, text: event.title + ' starts in 5 minutes.',
        dueAt: event.startAt - 5 * 60 * 1000, urgent: false, headSent: true, calendarEvent: true,
      }));
      save({ calendarEvents: events, calendarProvider: 'google', reminders: [...(data.reminders || []).filter((item) => !item.calendarEvent), ...eventReminders] });
      Alert.alert('Google Calendar connected', events.length + ' events found in the next 7 days. Deskling will remind you 5 minutes before upcoming meetings while EcoGuardian is open.');
    } catch (error) {
      Alert.alert('Could not load Google Calendar', error?.message || 'Check the Google Calendar API and OAuth settings, then try again.');
    } finally { setCalendarBusy(false); }
  };

  const connectAppleCalendar = async () => {
    const bridge = typeof window !== 'undefined' ? window.ecoguardianNative : null;
    if (!bridge || typeof bridge.listAppleCalendarEvents !== 'function') {
      notifySetup('Apple Calendar on this macOS app');
      return;
    }
    setCalendarBusy(true);
    try {
      const result = await bridge.listAppleCalendarEvents();
      if (result?.error) throw new Error(result.error);
      const events = String(result?.eventsText || '').split(/\r?\n/).filter(Boolean).map((line) => {
        const [title, timestamp, endTimestamp] = line.split('\t');
        return { id: String(title || '') + ':' + String(timestamp || ''), title: title || 'Calendar event', startAt: Number(timestamp) * 1000, endAt: Number(endTimestamp || 0) * 1000 };
      }).filter((event) => Number.isFinite(event.startAt));
      const now = Date.now();
      const eventReminders = events.filter((event) => event.startAt - 5 * 60 * 1000 > now).map((event) => ({
        id: 'calendar:' + event.id,
        text: event.title + ' starts in 5 minutes.',
        dueAt: event.startAt - 5 * 60 * 1000,
        urgent: false, headSent: true, calendarEvent: true,
      }));
      save({ calendarEvents: events, calendarProvider: 'apple', reminders: [...(data.reminders || []).filter((item) => !item.calendarEvent), ...eventReminders] });
      Alert.alert('Apple Calendar connected', events.length + ' events found in the next 7 days. Deskling will remind you 5 minutes before upcoming meetings while EcoGuardian is open.');
    } catch (error) {
      Alert.alert('Could not read Apple Calendar', error?.message || 'Check macOS Calendar permissions, then try again.');
    } finally {
      setCalendarBusy(false);
    }
  };

  const addTask = () => {
    const title = taskTitle.trim();
    if (!title) return;
    const normalizedTime = taskTime.trim();
    if (normalizedTime && clockMinutes(normalizedTime) === null) {
      Alert.alert('Use a valid time', 'Enter a time like 09:30 or 2:30 PM, or leave it blank.');
      return;
    }
    const task = {
      id: String(Date.now()) + Math.random().toString(36).slice(2, 6),
      title,
      time: normalizedTime || 'Unscheduled',
      durationMin: Math.max(15, Number.parseInt(taskDuration, 10) || 30),
      approved: false,
    };
    save({ tasks: [...data.tasks, task] });
    setTaskTitle('');
    setTaskTime('');
    setTaskDuration('30');
  };

  const moveTask = (id, suggestedTime) => {
    save({ tasks: data.tasks.map((task) => task.id === id ? { ...task, time: suggestedTime || 'Unscheduled', approved: true } : task) });
  };

  const addMemory = () => {
    const text = memoryDraft.trim();
    if (!text) return;
    if (editingMemoryId) {
      save({ memories: data.memories.map((item) => item.id === editingMemoryId ? { ...item, text } : item) });
      setEditingMemoryId(null);
    } else {
      save({ memories: [...data.memories, { id: String(Date.now()), text }] });
    }
    setMemoryDraft('');
  };

  const sendToDeskling = async () => {
    const message = messageDraft.trim();
    if (!message) return;
    const lower = message.toLowerCase();
    const now = Date.now();
    if (lower.startsWith('remind me')) {
      setMessageDraft('');
      setDesklingReply('Let me understand the reminder…');
      try {
        const response = await fetch('https://ecoguardiann.vercel.app/api/gemini', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'reminder', text: message, now: new Date().toISOString(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
        });
        if (!response.ok) throw new Error('Gemini reminder service is not configured yet.');
        const parsed = await response.json();
        if (!parsed.title || !parsed.dueAt || !Number.isFinite(Date.parse(parsed.dueAt))) throw new Error(parsed.reply || 'Please include a clear time, such as “in 20 minutes” or “at 5 PM”.');
        const dueAt = Date.parse(parsed.dueAt);
        if (dueAt <= Date.now()) throw new Error('That time has already passed. Please choose a future time.');
        const delayMinutes = Math.max(1, Math.ceil((dueAt - Date.now()) / 60000));
        addReminder(parsed.title, delayMinutes, false);
        const confirmation = parsed.reply || 'I’ll remind you to ' + parsed.title + ' at ' + new Date(dueAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '.';
        setDesklingReply(confirmation);
        sayDeskling(confirmation);
      } catch (error) {
        const fallback = error?.message || 'I couldn’t set that reminder. Please try “remind me to stretch in 20 minutes”.';
        setDesklingReply(fallback);
        sayDeskling(fallback);
      }
      return;
    }
    const todayMinute = new Date().getHours() * 60 + new Date().getMinutes();
    const nextTask = data.tasks
      .map((task) => ({ ...task, minute: clockMinutes(task.time) }))
      .filter((task) => task.minute !== null && task.minute >= todayMinute)
      .sort((a, b) => a.minute - b.minute)[0];
    const nextEvent = (data.calendarEvents || [])
      .filter((event) => Number.isFinite(event.startAt) && event.startAt >= now)
      .sort((a, b) => a.startAt - b.startAt)[0];
    const nextItem = !nextTask ? nextEvent : !nextEvent ? nextTask
      : nextTask.minute <= (new Date(nextEvent.startAt).getHours() * 60 + new Date(nextEvent.startAt).getMinutes()) ? nextTask : nextEvent;
    let reply = 'I can help with your day. Add a task in Plan, or tell me “remind me to stretch in 30 minutes.”';
    if ((lower.includes('remember') || lower.includes('memory')) && (lower.includes('what') || lower.includes('show') || lower.includes('list'))) {
      reply = data.memories.length ? 'Here’s what I remember: ' + data.memories.map((item) => item.text).join('; ') : 'I don’t have any saved memories yet. Add one in Memory when you want me to remember it.';
    } else if (lower.startsWith('remind me to ')) {
      const request = message.slice('remind me to '.length).trim();
      const match = request.match(/^(.*?)\s+in\s+(\d+)\s*(minutes?|mins?|hours?|hrs?)$/i);
      if (match && match[1].trim()) {
        const amount = Number(match[2]) * (/^h/i.test(match[3]) ? 60 : 1);
        if (addReminder(match[1].trim(), amount, false)) reply = 'I’ll remind you to ' + match[1].trim() + ' in ' + amount + ' minutes.';
      } else if (request) {
        save({ customReminder: request });
        reply = 'I saved that as your custom reminder. To set its time, use Gentle reminders.';
      }
    } else if ((lower.includes('next') || lower.includes('free') || lower.includes('available') || lower.includes('meeting')) && nextItem) {
      const title = nextItem.title;
      const when = nextItem.startAt ? new Date(nextItem.startAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : nextItem.time;
      reply = 'Next up: ' + title + ' at ' + when + '.';
    } else if ((lower.includes('next') || lower.includes('free') || lower.includes('available') || lower.includes('meeting')) && !nextItem) {
      reply = 'I don’t see a saved task or calendar event coming up. Add one in Plan or connect your calendar.';
    } else if (lower.startsWith('hello') || lower.startsWith('hi ') || lower === 'hi') {
      reply = 'Hi! I’m here to help with reminders and your day.';
    }
    setDesklingReply(reply);
    setMessageDraft('');
  };

  const approveActionItems = () => {
    const items = actionDraft.split(/\n+/).map((item) => item.replace(/^[-•\s]+/, '').trim()).filter(Boolean);
    if (!items.length) { Alert.alert('No action items yet', 'Write one action item per line first.'); return; }
    const added = items.map((title) => ({ id: String(Date.now()) + Math.random().toString(36).slice(2, 7), title, time: 'Unscheduled', approved: true }));
    save({ tasks: [...data.tasks, ...added], actionItems: '' });
    setActionDraft('');
    Alert.alert('Added to Plan', items.length + ' approved action item' + (items.length === 1 ? ' was' : 's were') + ' added as unscheduled tasks.');
  };

  const buildFollowUp = () => {
    const text = noteDraft.trim();
    if (!text) {
      Alert.alert('Add meeting notes first', 'Deskling can draft a recap from notes you enter here. Nothing will be sent.');
      return;
    }
    const actions = actionDraft.trim();
    const draft = 'Subject: Meeting follow-up\n\n' + text + (actions ? '\n\nAction items:\n' + actions : '');
    save({ meetingNotes: text, actionItems: actions, followUp: draft });
    Alert.alert('Draft ready', 'Your recap is saved in this app. Deskling will not send it.');
  };

  const pages = ['Companion', 'Plan', 'Meetings', 'Memory'];
  const isApple = Platform.OS === 'ios' || Platform.OS === 'macos' || (
    Platform.OS === 'web' && typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test((navigator.platform || '') + ' ' + (navigator.userAgent || ''))
  );

  if (!loaded) return <View style={styles.card}><Text style={styles.body}>Loading Deskling’s settings…</Text></View>;

  return (
    <View style={styles.wrap}>
      <View style={styles.intro}>
        <Text style={styles.kicker}>YOUR DESKLING</Text>
        <Text style={styles.title}>Deskling’s companion center</Text>
        <Text style={styles.muted}>Set up gentle reminders, plan your day, and control what Deskling remembers.</Text>
      </View>
      <View style={styles.tabs}>
        {pages.map((item) => (
          <Pressable key={item} onPress={() => setPage(item)} style={[styles.tab, page === item && styles.activeTab]}>
            <Text style={[styles.tabText, page === item && styles.activeTabText]}>{item}</Text>
          </Pressable>
        ))}
      </View>

      {page === 'Companion' ? <>
        <View style={styles.card}>
          <Text style={styles.heading}>Deskling’s routine</Text>
          <Text style={styles.muted}>The Deskling character strolls along the app’s bottom edge while you’re idle, pauses for a gentle reminder, and naps briefly after two breaks. Drag the handle to move Deskling along the bottom.</Text>
          <Toggle label="Stroll while EcoGuardian is idle" value={data.idleStrolls} onValueChange={(value) => { save({ idleStrolls: value }); setDesklingIdleEnabled(value); }} />
          <Toggle label="Tuck Deskling in for a nap" value={desklingSleeping} onValueChange={(value) => { setDesklingSleepingState(value); setDesklingSleeping(value); }} />
          <Text style={styles.body}>Pause between strolls; nap after {data.napAfterBreaks} breaks.</Text>
          <View style={styles.characterRow}>
            {characters.map((name) => <Pressable key={name} onPress={() => { save({ character: name }); setDesklingCharacter(name.toLowerCase()); }} style={[styles.character, data.character === name && styles.selectedCharacter]}><Text style={styles.characterText}>{name}</Text></Pressable>)}
          </View>
          <View style={styles.buttonRow}>
            <Action onPress={() => reactDeskling('greet')}>Click to greet Deskling</Action>
            <Action secondary onPress={hideDeskling}>Pause / hide Deskling</Action>
            <Action secondary onPress={showDeskling}>Bring Deskling back</Action>
          </View>
        </View>
        <View style={styles.card}>
          <Text style={styles.heading}>Talk to Deskling</Text>
          <Text style={styles.muted}>Type a quick question. Deskling can use the tasks saved in this companion center; replies appear as text on screen; Deskling never speaks aloud.</Text>
          <TextInput value={messageDraft} onChangeText={setMessageDraft} placeholder="What’s next?" placeholderTextColor="#849087" style={styles.input} onSubmitEditing={sendToDeskling} />
          <Action onPress={sendToDeskling}>Ask Deskling</Action>
          {desklingReply ? <Text style={styles.reply}>{desklingReply}</Text> : null}
        </View>
        <View style={styles.card}>
          <Text style={styles.heading}>Gentle reminders</Text>
          <Text style={styles.caption}>Set repeat intervals in minutes:</Text>
          <View style={styles.buttonRow}><TextInput value={String(data.stretchIntervalMin)} onChangeText={(value) => save({ stretchIntervalMin: value.replace(/[^0-9]/g, '') })} keyboardType="number-pad" placeholder="Stretch minutes" placeholderTextColor="#849087" style={[styles.input, { flex: 1 }]} /><TextInput value={String(data.waterIntervalMin)} onChangeText={(value) => save({ waterIntervalMin: value.replace(/[^0-9]/g, '') })} keyboardType="number-pad" placeholder="Water minutes" placeholderTextColor="#849087" style={[styles.input, { flex: 1 }]} /></View>
          <Toggle label={"Stretch break · every " + data.stretchIntervalMin + " minutes"} value={data.stretch} onValueChange={(value) => setHabitEnabled('stretch', value, Number(data.stretchIntervalMin) || 45)} />
          <Toggle label={"Water break · every " + data.waterIntervalMin + " minutes"} value={data.water} onValueChange={(value) => setHabitEnabled('water', value, Number(data.waterIntervalMin) || 60)} />
          <TextInput value={reminderDraft} onChangeText={setReminderDraft} placeholder="What should Deskling remind you about?" placeholderTextColor="#849087" style={styles.input} />
          <View style={styles.buttonRow}>
            <TextInput value={reminderMinutes} onChangeText={setReminderMinutes} keyboardType="number-pad" placeholder="Minutes from now" placeholderTextColor="#849087" style={[styles.input, { flex: 1 }]} />
            <Action onPress={addReminder}>Set reminder</Action>
          </View>
          <Toggle label="Urgent · give me a 15-minute heads-up" value={urgentReminder} onValueChange={setUrgentReminder} />
          <Toggle label="I’m on a call · hold routine reminders" value={data.onCall} onValueChange={(value) => save({ onCall: value })} />
          <Text style={styles.caption}>Reminders run locally while EcoGuardian is open. Calendar-based call detection and background alerts still need platform integration.</Text>
          {(data.reminders || []).map((item) => <View key={item.id} style={styles.listRow}><Text style={[styles.body, { flex: 1 }]}>{typeof item.text === 'string' ? item.text : (item.text?.text || item.text?.title || 'Reminder')} · {Math.max(0, Math.ceil((item.dueAt - Date.now()) / 60000))} min{item.urgent ? ' · urgent' : ''}</Text><Pressable onPress={() => save({ reminders: data.reminders.filter((entry) => entry.id !== item.id) })}><Text style={styles.remove}>Remove</Text></Pressable></View>)}
        </View>
      </> : null}

      {page === 'Plan' ? <>
        <View style={styles.card}>
          <Text style={styles.heading}>Plan my day</Text>
          <Text style={styles.muted}>Add tasks and a time to spot duplicate slots. Suggested changes wait for your approval.</Text>
          <TextInput value={taskTitle} onChangeText={setTaskTitle} placeholder="Task name" placeholderTextColor="#849087" style={styles.input} />
          <View style={styles.buttonRow}>
            <TextInput value={taskTime} onChangeText={setTaskTime} placeholder="Start time, e.g. 10:00" placeholderTextColor="#849087" style={[styles.input, { flex: 2 }]} />
            <TextInput value={taskDuration} onChangeText={(value) => setTaskDuration(value.replace(/[^0-9]/g, ''))} keyboardType="number-pad" placeholder="Minutes" placeholderTextColor="#849087" style={[styles.input, { flex: 1 }]} />
          </View>
          <Action onPress={addTask}>Add task</Action>
          {[...data.tasks].sort((a, b) => {
            const aTime = clockMinutes(a.time);
            const bTime = clockMinutes(b.time);
            return (aTime === null ? Number.MAX_SAFE_INTEGER : aTime) - (bTime === null ? Number.MAX_SAFE_INTEGER : bTime);
          }).map((task) => {
            const startsAt = clockMinutes(task.time);
            const duration = Math.max(15, Number(task.durationMin) || 30);
            const conflictsWithTask = startsAt !== null && data.tasks.some((other) => {
              if (other.id === task.id) return false;
              const otherStart = clockMinutes(other.time);
              return otherStart !== null && startsAt < otherStart + Math.max(15, Number(other.durationMin) || 30) && startsAt + duration > otherStart;
            });
            const conflictsWithEvent = startsAt !== null && (data.calendarEvents || []).some((event) => {
              const eventDate = new Date(event.startAt);
              if (!Number.isFinite(event.startAt) || eventDate.toDateString() !== new Date().toDateString()) return false;
              const eventStart = eventDate.getHours() * 60 + eventDate.getMinutes();
              const eventEndDate = Number.isFinite(event.endAt) ? new Date(event.endAt) : null;
              const eventEnd = eventEndDate && eventEndDate.toDateString() === new Date().toDateString()
                ? eventEndDate.getHours() * 60 + eventEndDate.getMinutes() : eventStart + 30;
              return startsAt < eventEnd && startsAt + duration > eventStart;
            });
            const conflict = conflictsWithTask || conflictsWithEvent;
            const suggestion = conflict ? suggestTaskTime(task.id, data.tasks, data.calendarEvents) : null;
            return <View key={task.id} style={styles.listRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.body}>{task.time} · {task.title} ({task.durationMin || 30} min)</Text>
                {conflict ? <Text style={styles.warning}>Schedule conflict · suggested time: {suggestion || 'no free slot found today'}</Text> : null}
              </View>
              <View style={styles.buttonRow}>
                {conflict && suggestion ? <Action secondary onPress={() => moveTask(task.id, suggestion)}>Approve {suggestion}</Action> : null}
                <Pressable onPress={() => save({ tasks: data.tasks.filter((item) => item.id !== task.id) })}><Text style={styles.remove}>Delete</Text></Pressable>
              </View>
            </View>;
          })}
        </View>
        <View style={styles.card}>
          <Text style={styles.heading}>Calendar reminders</Text>
          <Text style={styles.muted}>Connect a calendar to get meeting reminders and use your real schedule in the planner.</Text>
          <View style={styles.buttonRow}>
            {isApple ? <Action secondary onPress={connectAppleCalendar}>{calendarBusy ? 'Connecting…' : 'Connect / refresh Apple Calendar'}</Action> : null}
            {!isApple ? <Action onPress={connectGoogleCalendar}>{calendarBusy ? 'Connecting…' : googleAccessToken ? 'Refresh Google Calendar' : 'Connect Google Calendar'}</Action> : null}
          </View>
          {(data.calendarEvents || []).map((event) => <View key={event.id} style={styles.listRow}><Text style={[styles.body, { flex: 1 }]}>{event.title} · {new Date(event.startAt).toLocaleString()}</Text></View>)}
        </View>
      </> : null}

      {page === 'Meetings' ? <>
        <View style={styles.card}>
          <Text style={styles.heading}>Meeting assistant</Text>
          <Text style={styles.muted}>Off by default. Meeting capture and automatic summaries are not connected in this build.</Text>
          <Toggle label="Enable meeting assistant" value={data.meetingAssistant} onValueChange={(value) => {
            if (value) {
              Alert.alert('Meeting capture is not connected', 'Before enabling this, EcoGuardian needs an audio/transcription provider, a visible recording indicator, and participant notice.');
              return;
            }
            save({ meetingAssistant: false });
          }} />
          <Text style={styles.privacy}>When implemented: it must only capture while you turn it on, show a clear recording indicator, and remind you to tell everyone on the call.</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.heading}>Meeting follow-up draft</Text>
          <TextInput value={noteDraft} onChangeText={setNoteDraft} placeholder="Paste or write meeting notes" placeholderTextColor="#849087" style={[styles.input, styles.multiline]} multiline />
          <TextInput value={actionDraft} onChangeText={setActionDraft} placeholder="Action items (one per line)" placeholderTextColor="#849087" style={[styles.input, styles.multiline]} multiline />
          <View style={styles.buttonRow}><Action onPress={buildFollowUp}>Create recap draft</Action><Action secondary onPress={approveActionItems}>Approve action items for Plan</Action></View>
          {data.followUp ? <View style={styles.reply}><Text selectable style={styles.body}>{data.followUp}</Text><View style={[styles.buttonRow, { marginTop: 8 }]}><Action secondary onPress={() => Share.share({ message: data.followUp })}>Share draft</Action></View></View> : null}
          <Text style={styles.caption}>Drafts stay here until you choose to share them; nothing is emailed automatically.</Text>
        </View>
      </> : null}

      {page === 'Memory' ? <View style={styles.card}>
        <Text style={styles.heading}>Deskling’s memory</Text>
        <Text style={styles.muted}>Memory is saved on this device. Add something only when you choose, and review or delete it any time.</Text>
        <TextInput value={memoryDraft} onChangeText={setMemoryDraft} placeholder="A routine, preference, or name to remember" placeholderTextColor="#849087" style={styles.input} />
        <View style={styles.buttonRow}><Action onPress={addMemory}>{editingMemoryId ? 'Save changes' : 'Remember this'}</Action>{editingMemoryId ? <Action secondary onPress={() => { setEditingMemoryId(null); setMemoryDraft(''); }}>Cancel</Action> : null}</View>
        <View style={styles.buttonRow}>
          <Action secondary onPress={() => Share.share({ message: data.memories.map((item) => item.text).join('\n') || 'No Deskling memories saved.' })}>Export memories</Action>
          <Action secondary onPress={() => Alert.alert('Delete all memories?', 'This removes every saved Deskling memory from this device.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete all', style: 'destructive', onPress: () => save({ memories: [] }) }])}>Delete all</Action>
        </View>
        {data.memories.map((item) => <View key={item.id} style={styles.listRow}><Text style={[styles.body, { flex: 1 }]}>{item.text}</Text><Pressable onPress={() => { setEditingMemoryId(item.id); setMemoryDraft(item.text); }}><Text style={styles.actionText}>Edit</Text></Pressable><Pressable onPress={() => { if (editingMemoryId === item.id) { setEditingMemoryId(null); setMemoryDraft(''); } save({ memories: data.memories.filter((entry) => entry.id !== item.id) }); }}><Text style={styles.remove}>Delete</Text></Pressable></View>)}
      </View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14, marginBottom: 28 },
  intro: { paddingTop: 8, paddingBottom: 4 },
  kicker: { color: '#65806B', fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  title: { color: '#183D2D', fontSize: 25, fontWeight: '900', marginTop: 5 },
  heading: { color: '#183D2D', fontSize: 18, fontWeight: '900', marginBottom: 7 },
  muted: { color: '#78847B', fontSize: 13, lineHeight: 19, marginBottom: 9 },
  body: { color: '#25352A', fontSize: 14, lineHeight: 20 },
  card: { backgroundColor: '#FFFFFF', borderColor: '#E4E9E1', borderWidth: 1, borderRadius: 18, padding: 16, gap: 10 },
  tabs: { flexDirection: 'row', gap: 7, flexWrap: 'wrap' },
  tab: { borderRadius: 20, paddingVertical: 9, paddingHorizontal: 14, backgroundColor: '#EDF1EA' },
  activeTab: { backgroundColor: '#183D2D' },
  tabText: { color: '#53665A', fontWeight: '800', fontSize: 12 },
  activeTabText: { color: '#FFFFFF' },
  toggleRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderBottomWidth: 1, borderBottomColor: '#EEF1EC' },
  characterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  character: { paddingHorizontal: 13, paddingVertical: 9, borderRadius: 20, backgroundColor: '#F3F5F1', borderWidth: 1, borderColor: '#E5E9E2' },
  selectedCharacter: { borderColor: '#4578F5', backgroundColor: '#EDF2FF' },
  characterText: { fontWeight: '700', color: '#25352A' },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { alignSelf: 'flex-start', backgroundColor: '#183D2D', borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14 },
  secondaryAction: { backgroundColor: '#EAF3E9' },
  actionText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12 },
  secondaryText: { color: '#183D2D' },
  input: { borderWidth: 1, borderColor: '#DCE3DA', backgroundColor: '#FAFBF8', color: '#18241D', borderRadius: 12, paddingHorizontal: 13, paddingVertical: 11, fontSize: 14 },
  multiline: { minHeight: 90, textAlignVertical: 'top' },
  caption: { color: '#758178', fontSize: 11, lineHeight: 16 },
  reply: { color: '#183D2D', backgroundColor: '#EAF3E9', padding: 12, borderRadius: 11, fontSize: 13, lineHeight: 18 },
  privacy: { color: '#74521D', backgroundColor: '#FFF4D7', padding: 12, borderRadius: 11, fontSize: 12, lineHeight: 18 },
  warning: { color: '#AE4F28', fontSize: 11, marginTop: 3 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#EEF1EC' },
  remove: { color: '#A94B34', fontWeight: '800', fontSize: 12 },
});
