import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import GroupCallStage from './GroupCallStage';
import useGroupMeetingCall from './useGroupMeetingCall';

const TABS = [['groups', 'Groups'], ['schedule', 'Meetings'], ['notifications', 'Alerts']];
const localDate = (date) => {
  const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 10);
};
const localTime = (date) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
const migrationHint = 'Run supabase/groups_meetings_migration.sql in the Supabase SQL Editor first.';

function errorText(error) {
  if (error?.code === '42P01' || error?.code === 'PGRST205') return migrationHint;
  if (error?.code === 'PGRST202' || error?.code === '42883') return 'Run supabase/leave_group_migration.sql in the Supabase SQL Editor first.';
  return error?.message || 'Could not complete that action. Check your connection and try again.';
}

export default function GroupsMeetingsHub({ supabase, user, onNotice }) {
  const [tab, setTab] = useState('groups');
  const [groups, setGroups] = useState([]);
  const [members, setMembers] = useState({});
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [groupMessages, setGroupMessages] = useState([]);
  const [groupDraft, setGroupDraft] = useState('');
  const [groupName, setGroupName] = useState('');
  const [groupHandles, setGroupHandles] = useState('');
  const [meetings, setMeetings] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const seenNoticeIds = useRef(new Set());
  const [meetingTitle, setMeetingTitle] = useState('Rescue team check-in');
  const [meetingDescription, setMeetingDescription] = useState('');
  const defaultStart = useMemo(() => new Date(Date.now() + 60 * 60 * 1000), []);
  const [meetingDate, setMeetingDate] = useState(localDate(defaultStart));
  const [meetingTime, setMeetingTime] = useState(localTime(defaultStart));
  const [duration, setDuration] = useState('30');
  const [meetingKind, setMeetingKind] = useState('ecoguardian');
  const [zoomUrl, setZoomUrl] = useState('');
  const [inviteHandles, setInviteHandles] = useState('');
  const [meetingGroup, setMeetingGroup] = useState(null);
  const [createdMeeting, setCreatedMeeting] = useState(null);
  const [joinCode, setJoinCode] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [activeMeeting, setActiveMeeting] = useState(null);
  const [callMediaType, setCallMediaType] = useState('video');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const groupCall = useGroupMeetingCall({ supabase, user, meeting: activeMeeting, mediaType: callMediaType });

  const loadGroups = useCallback(async () => {
    if (!supabase || !user) return;
    const { data, error: readError } = await supabase.from('rescue_groups').select('id,name,created_by,created_at').order('created_at', { ascending: false });
    if (readError) { setError(errorText(readError)); return; }
    const rows = data || [];
    setGroups(rows);
    if (rows.length) {
      const { data: memberRows, error: memberError } = await supabase.from('group_members').select('group_id,user_id,role').in('group_id', rows.map((row) => row.id));
      if (memberError) { setError(errorText(memberError)); return; }
      const grouped = {};
      (memberRows || []).forEach((row) => { grouped[row.group_id] = [...(grouped[row.group_id] || []), row]; });
      setMembers(grouped);
    } else setMembers({});
  }, [supabase, user?.id]);

  const loadMeetings = useCallback(async () => {
    if (!supabase || !user) return;
    const { data: participantRows, error: participantError } = await supabase.from('meeting_participants')
      .select('meeting_id,response').eq('user_id', user.id).order('meeting_id', { ascending: false });
    if (participantError) { setError(errorText(participantError)); return; }
    const ids = (participantRows || []).map((row) => row.meeting_id);
    if (!ids.length) { setMeetings([]); return; }
    const { data, error: meetingError } = await supabase.from('scheduled_meetings')
      .select('id,created_by,group_id,title,description,starts_at,duration_minutes,meeting_type,media_type,meeting_code,zoom_url,status,created_at')
      .in('id', ids).order('starts_at', { ascending: true });
    if (meetingError) { setError(errorText(meetingError)); return; }
    const byId = new Map((participantRows || []).map((row) => [row.meeting_id, row.response]));
    setMeetings((data || []).map((row) => ({ ...row, my_response: byId.get(row.id) || 'invited' })));
  }, [supabase, user?.id]);

  const loadNotifications = useCallback(async () => {
    if (!supabase || !user) return;
    const { data, error: readError } = await supabase.from('user_notifications').select('*')
      .eq('user_id', user.id).order('created_at', { ascending: false }).limit(80);
    if (readError) { setError(errorText(readError)); return; }
    const rows = data || [];
    const newNotices = rows.filter((notice) => !seenNoticeIds.current.has(notice.id));
    if (seenNoticeIds.current.size && Platform.OS === 'web' && typeof window !== 'undefined' && 'Notification' in window && window.Notification.permission === 'granted') {
      newNotices.slice(0, 3).forEach((notice) => {
        try { new window.Notification(notice.title, { body: notice.body || 'Open EcoGuardian to view this update.' }); } catch { /* The in-app inbox still receives the notification. */ }
      });
    }
    rows.forEach((notice) => seenNoticeIds.current.add(notice.id));
    setNotifications(rows);
  }, [supabase, user?.id]);

  useEffect(() => {
    loadGroups(); loadMeetings(); loadNotifications();
    if (!supabase || !user) return undefined;
    const channel = supabase.channel(`community-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'group_members', filter: `user_id=eq.${user.id}` }, () => { loadGroups(); loadMeetings(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'group_messages' }, (payload) => {
        const row = payload.new?.id ? payload.new : payload.old;
        if (row?.group_id === selectedGroup?.id) loadGroupMessages(selectedGroup);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'scheduled_meetings' }, ({ new: row }) => {
        loadMeetings();
        if (['ended', 'cancelled'].includes(row?.status)) setActiveMeeting((current) => current?.id === row.id ? null : current);
        if (row?.status === 'live') {
          supabase.from('meeting_participants').select('response').eq('meeting_id', row.id).eq('user_id', user.id).maybeSingle()
            .then(({ data }) => {
              if (data?.response === 'accepted') {
                setCallMediaType(row.media_type || 'video');
                setActiveMeeting(row);
                setTab('schedule');
              }
            });
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'meeting_participants', filter: `user_id=eq.${user.id}` }, () => { loadMeetings(); loadNotifications(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'user_notifications', filter: `user_id=eq.${user.id}` }, loadNotifications)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [loadGroups, loadMeetings, loadNotifications, selectedGroup?.id, supabase, user?.id]);

  const loadGroupMessages = useCallback(async (group) => {
    if (!group || !supabase) return;
    const { data, error: readError } = await supabase.from('group_messages').select('*')
      .eq('group_id', group.id).order('created_at', { ascending: true }).limit(100);
    if (readError) setError(errorText(readError));
    else {
      const rows = data || [];
      const senderIds = [...new Set(rows.map((row) => row.sender_id))];
      const { data: profiles } = senderIds.length
        ? await supabase.from('profiles').select('id,display_name,handle').in('id', senderIds)
        : { data: [] };
      const byId = new Map((profiles || []).map((profile) => [profile.id, profile]));
      setGroupMessages(rows.map((row) => ({ ...row, sender: byId.get(row.sender_id) })));
    }
  }, [supabase]);

  useEffect(() => { if (selectedGroup) loadGroupMessages(selectedGroup); }, [selectedGroup?.id, loadGroupMessages]);

  const lookupHandles = async (value) => {
    const handles = [...new Set(value.split(/[\s,;]+/).map((item) => item.trim().replace(/^@/, '').toLowerCase()).filter(Boolean))];
    if (!handles.length) return { ids: [], missing: [] };
    const { data, error: lookupError } = await supabase.from('profiles').select('id,handle,display_name').in('handle', handles);
    if (lookupError) throw lookupError;
    const found = data || [];
    return { ids: found.map((person) => person.id).filter((id) => id !== user.id), missing: handles.filter((handle) => !found.some((person) => person.handle === handle)) };
  };

  const createGroup = async () => {
    setBusy(true); setError(''); setCreatedMeeting(null);
    try {
      if (groupName.trim().length < 2) throw new Error('Give the group a name of at least 2 characters.');
      const resolved = await lookupHandles(groupHandles);
      if (resolved.missing.length) throw new Error(`These @handles do not match an EcoGuardian account: ${resolved.missing.map((h) => `@${h}`).join(', ')}`);
      const { data, error: insertError } = await supabase.from('rescue_groups')
        .insert({ name: groupName.trim(), created_by: user.id }).select('id,name,created_by,created_at').single();
      if (insertError) throw insertError;
      if (resolved.ids.length) {
        const { error: memberError } = await supabase.from('group_members').insert(resolved.ids.map((user_id) => ({ group_id: data.id, user_id, role: 'member' })));
        if (memberError) throw memberError;
      }
      setGroupName(''); setGroupHandles(''); setSelectedGroup(data);
      await loadGroups();
      onNotice?.(`Created ${data.name}. Invitations are in the members’ notifications.`);
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  };

  const leaveGroup = (group) => {
    if (!group) return;
    const confirmLeave = async () => {
      setBusy(true); setError('');
      const { error: leaveError } = await supabase.rpc('leave_rescue_group', { p_group_id: group.id });
      if (leaveError) setError(errorText(leaveError));
      else {
        setSelectedGroup((current) => current?.id === group.id ? null : current);
        setGroupMessages([]); setGroupDraft('');
        await loadGroups();
        onNotice?.(`You left ${group.name}.`);
      }
      setBusy(false);
    };
    const message = `Leave “${group.name}”? You will no longer see its chat or meetings. If you created the group, ownership will pass to the longest-standing member.`;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(message)) confirmLeave();
      return;
    }
    Alert.alert('Leave this group?', message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Leave group', style: 'destructive', onPress: confirmLeave },
    ]);
  };

  const sendGroupMessage = async () => {
    const body = groupDraft.trim();
    if (!body || !selectedGroup) return;
    setBusy(true); setError('');
    const { error: sendError } = await supabase.from('group_messages').insert({ group_id: selectedGroup.id, sender_id: user.id, body });
    if (sendError) setError(errorText(sendError));
    else { setGroupDraft(''); await loadGroupMessages(selectedGroup); }
    setBusy(false);
  };

  const createMeeting = async ({ groupId = meetingGroup, immediate = false, kind = meetingKind, mediaType = 'video' } = {}) => {
    setBusy(true); setError(''); setCreatedMeeting(null);
    try {
      if (meetingTitle.trim().length < 2) throw new Error('Enter a meeting title.');
      const startsAt = immediate ? new Date() : new Date(`${meetingDate}T${meetingTime}:00`);
      if (Number.isNaN(startsAt.getTime())) throw new Error('Enter a date and time in the shown format.');
      if (!immediate && startsAt.getTime() < Date.now() - 60_000) throw new Error('Choose a time in the future.');
      const inviteeResult = await lookupHandles(inviteHandles);
      if (inviteeResult.missing.length) throw new Error(`Unknown @handles: ${inviteeResult.missing.map((h) => `@${h}`).join(', ')}`);
      if (kind === 'zoom' && !/^https:\/\//i.test(zoomUrl.trim())) throw new Error('Add the HTTPS Zoom invitation link.');
      const targetGroup = groups.find((group) => group.id === groupId);
      const { data, error: rpcError } = await supabase.rpc('create_scheduled_meeting', {
        p_title: immediate && targetGroup ? `${targetGroup.name} group call` : meetingTitle.trim(),
        p_description: meetingDescription.trim(),
        p_starts_at: startsAt.toISOString(),
        p_duration_minutes: Math.max(5, Math.min(480, Number.parseInt(duration, 10) || 30)),
        p_meeting_type: kind,
        p_group_id: groupId || null,
        p_invitee_ids: inviteeResult.ids,
        p_zoom_url: kind === 'zoom' ? zoomUrl.trim() : null,
        p_media_type: mediaType,
      });
      if (rpcError) throw rpcError;
      const credential = data?.meeting_code ? { meeting_code: data.meeting_code, meeting_password: data.meeting_password, title: immediate ? `${targetGroup?.name || 'Group'} group call` : meetingTitle.trim() } : null;
      if (credential && groupId) {
        const shareBody = `EcoGuardian meeting: ${credential.title}\nMeeting ID: ${credential.meeting_code}\nPassword: ${credential.meeting_password}`;
        const { error: shareError } = await supabase.from('group_messages').insert({ group_id: groupId, sender_id: user.id, body: shareBody });
        if (shareError) throw shareError;
      }
      setCreatedMeeting(credential || { title: meetingTitle.trim(), zoom_url: zoomUrl.trim() });
      if (immediate && data?.id) {
        const { data: callRow, error: callReadError } = await supabase.from('scheduled_meetings')
          .select('id,created_by,group_id,title,description,starts_at,duration_minutes,meeting_type,media_type,meeting_code,zoom_url,status,created_at')
          .eq('id', data.id).single();
        if (callReadError) throw callReadError;
        setCallMediaType(callRow.media_type || 'video');
        setActiveMeeting(callRow);
      }
      await loadMeetings(); await loadNotifications();
      if (immediate) setTab('schedule');
      onNotice?.(immediate ? 'Group call invitation sent. It becomes live when at least one other member accepts.' : 'Meeting invitation sent. You will see responses here.');
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  };

  const respond = async (meeting, response) => {
    setBusy(true); setError('');
    const { data, error: responseError } = await supabase.rpc('respond_to_scheduled_meeting', { p_meeting_id: meeting.id, p_response: response });
    if (responseError) setError(errorText(responseError));
    else {
      await loadMeetings();
      if (response === 'accepted' && data?.status === 'live') {
        const { data: row } = await supabase.from('scheduled_meetings')
          .select('id,created_by,group_id,title,description,starts_at,duration_minutes,meeting_type,media_type,meeting_code,zoom_url,status,created_at')
          .eq('id', meeting.id).maybeSingle();
        if (row) { setCallMediaType(row.media_type || 'video'); setActiveMeeting(row); setTab('schedule'); }
        onNotice?.('Meeting is live. Your call is opening here.');
      }
    }
    setBusy(false);
  };

  const joinByCredentials = async () => {
    if (!joinCode.trim() || !joinPassword.trim()) return setError('Enter the meeting ID and password.');
    setBusy(true); setError('');
    const { data, error: joinError } = await supabase.rpc('join_ecoguardian_meeting', {
      p_meeting_code: joinCode.trim(), p_password: joinPassword.trim(),
    });
    if (joinError) setError(errorText(joinError));
    else {
      setJoinCode(''); setJoinPassword('');
      await loadMeetings();
      if (data?.status === 'live') {
        const { data: row, error: meetingError } = await supabase.from('scheduled_meetings')
          .select('id,created_by,group_id,title,description,starts_at,duration_minutes,meeting_type,media_type,meeting_code,zoom_url,status,created_at')
          .eq('id', data.id).maybeSingle();
        if (meetingError) setError(errorText(meetingError));
        else if (row) { setCallMediaType(row.media_type || 'video'); setActiveMeeting(row); setTab('schedule'); }
      } else onNotice?.('You joined the attendee list. The call opens when at least two people have accepted.');
    }
    setBusy(false);
  };

  const openMeeting = async (meeting) => {
    if (meeting.status !== 'live') return setError('The meeting starts after at least two participants accept.');
    if (meeting.meeting_type === 'zoom') {
      try { await Linking.openURL(meeting.zoom_url); }
      catch { setError('Could not open the Zoom link.'); }
      return;
    }
    setCallMediaType(meeting.media_type || 'video'); setActiveMeeting(meeting);
  };

  const leaveCall = async () => {
    const current = activeMeeting;
    setActiveMeeting(null);
    if (current) await respond(current, 'left');
  };

  const endCallForEveryone = async () => {
    if (!activeMeeting) return;
    setBusy(true); setError('');
    const { error: endError } = await supabase.rpc('end_scheduled_meeting', { p_meeting_id: activeMeeting.id });
    if (endError) setError(errorText(endError));
    else { setActiveMeeting(null); onNotice?.('The meeting has ended for everyone.'); await loadMeetings(); }
    setBusy(false);
  };

  const markRead = async (notice) => {
    if (notice.read_at) return;
    const now = new Date().toISOString();
    await supabase.from('user_notifications').update({ read_at: now }).eq('id', notice.id).eq('user_id', user.id);
    setNotifications((rows) => rows.map((row) => row.id === notice.id ? { ...row, read_at: now } : row));
  };

  const enableDesktopAlerts = async () => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !('Notification' in window)) {
      return onNotice?.('Live notifications appear in the EcoGuardian inbox while the app is open.');
    }
    const permission = await window.Notification.requestPermission();
    if (permission === 'granted') onNotice?.('Desktop notifications are enabled while EcoGuardian is running.');
    else onNotice?.('Desktop notification permission was not granted. The in-app inbox still works.');
  };

  const startGroupCall = async (group, mediaType) => {
    setSelectedGroup(group); setMeetingGroup(group.id); setMeetingKind('ecoguardian'); setCallMediaType(mediaType);
    await createMeeting({ groupId: group.id, immediate: true, kind: 'ecoguardian', mediaType });
  };

  const groupView = selectedGroup ? (
    <View style={styles.chatCard}>
      <View style={styles.rowHead}>
        <Pressable onPress={() => { setSelectedGroup(null); setGroupMessages([]); }} style={styles.back}><Text style={styles.backText}>‹</Text></Pressable>
        <View style={{ flex: 1 }}><Text style={styles.cardTitle}>{selectedGroup.name}</Text><Text style={styles.small}>{(members[selectedGroup.id] || []).length} members</Text></View>
        <Pressable onPress={() => startGroupCall(selectedGroup, 'audio')} style={styles.iconButton} accessibilityLabel="Start a group voice call"><Text style={styles.iconButtonText}>Voice</Text></Pressable>
        <Pressable onPress={() => startGroupCall(selectedGroup, 'video')} style={styles.iconButton} accessibilityLabel="Start a group video call"><Text style={styles.iconButtonText}>Video</Text></Pressable>
      </View>
      <ScrollView style={styles.groupMessageList} contentContainerStyle={{ paddingVertical: 8 }}>
        {groupMessages.length ? groupMessages.map((message) => <View key={message.id} style={[styles.groupBubble, message.sender_id === user.id ? styles.ownBubble : null]}>
          <Text style={styles.groupSender}>{message.sender_id === user.id ? 'You' : (message.sender?.display_name || `@${message.sender?.handle || 'member'}`)}</Text>
          <Text style={[styles.groupBody, message.sender_id === user.id && styles.ownBody]}>{message.body}</Text>
          <Text style={[styles.small, message.sender_id === user.id && styles.ownTime]}>{new Date(message.created_at).toLocaleString()}</Text>
        </View>) : <Text style={styles.hint}>Start your group conversation here. Use the phone or camera buttons to invite the group to a call.</Text>}
      </ScrollView>
      <View style={styles.composer}><TextInput value={groupDraft} onChangeText={setGroupDraft} placeholder="Message the group…" maxLength={2000} style={styles.input} /><Pressable onPress={sendGroupMessage} disabled={busy || !groupDraft.trim()} style={[styles.primarySmall, busy && styles.disabled]}><Text style={styles.primaryText}>Send</Text></Pressable></View>
      <Pressable onPress={() => leaveGroup(selectedGroup)} disabled={busy} style={[styles.leaveGroupButton, busy && styles.disabled]}><Text style={styles.leaveGroupText}>{busy ? 'Please wait…' : 'Leave group'}</Text></Pressable>
    </View>
  ) : <>
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Create a rescue group</Text>
      <TextInput value={groupName} onChangeText={setGroupName} placeholder="Group name" maxLength={60} style={styles.input} />
      <TextInput value={groupHandles} onChangeText={setGroupHandles} placeholder="Invite @handles, separated by commas" autoCapitalize="none" style={[styles.input, { marginTop: 8 }]} />
      <Pressable onPress={createGroup} disabled={busy || !groupName.trim()} style={[styles.primary, busy && styles.disabled]}><Text style={styles.primaryText}>{busy ? 'Creating…' : 'Create group'}</Text></Pressable>
      <Text style={styles.hint}>Only real EcoGuardian @handles can be invited. Group messages and invitations are private to members.</Text>
    </View>
    <View style={styles.section}><Text style={styles.sectionTitle}>Your groups · {groups.length}</Text>
      {groups.length ? groups.map((group) => <Pressable key={group.id} onPress={() => setSelectedGroup(group)} style={styles.groupRow}>
        <View style={styles.groupIcon}><Text style={styles.groupIconText}>👥</Text></View><View style={{ flex: 1 }}><Text style={styles.person}>{group.name}</Text><Text style={styles.small}>{(members[group.id] || []).length} members · tap to open chat</Text></View><Text style={styles.arrow}>›</Text>
      </Pressable>) : <Text style={styles.hint}>Your new groups will show up here.</Text>}
    </View>
  </>;

  const scheduleView = <>
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Join with a Meeting ID</Text>
      <View style={styles.row}><TextInput value={joinCode} onChangeText={setJoinCode} placeholder="Meeting ID" autoCapitalize="characters" style={[styles.input, styles.half]} /><TextInput value={joinPassword} onChangeText={setJoinPassword} placeholder="Password" secureTextEntry style={[styles.input, styles.half]} /></View>
      <Pressable onPress={joinByCredentials} disabled={busy} style={[styles.primary, busy && styles.disabled]}><Text style={styles.primaryText}>Verify & join</Text></Pressable>
    </View>
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Schedule a meeting</Text>
      <TextInput value={meetingTitle} onChangeText={setMeetingTitle} placeholder="Meeting title" maxLength={100} style={styles.input} />
      <TextInput value={meetingDescription} onChangeText={setMeetingDescription} placeholder="Description (optional)" maxLength={2000} style={[styles.input, styles.multiline]} multiline />
      <View style={styles.row}>
        <TextInput value={meetingDate} onChangeText={setMeetingDate} placeholder="YYYY-MM-DD" style={[styles.input, styles.half]} />
        <TextInput value={meetingTime} onChangeText={setMeetingTime} placeholder="HH:mm" style={[styles.input, styles.half]} />
        <TextInput value={duration} onChangeText={setDuration} keyboardType="number-pad" placeholder="Min" style={[styles.input, styles.minutes]} />
      </View>
      <Text style={styles.fieldLabel}>Meeting type</Text>
      <View style={styles.choiceRow}>
        {['ecoguardian', 'zoom'].map((kind) => <Pressable key={kind} onPress={() => setMeetingKind(kind)} style={[styles.choice, meetingKind === kind && styles.choiceActive]}><Text style={[styles.choiceText, meetingKind === kind && styles.choiceTextActive]}>{kind === 'ecoguardian' ? 'EcoGuardian call' : 'Zoom link'}</Text></Pressable>)}
      </View>
      {meetingKind === 'zoom' ? <TextInput value={zoomUrl} onChangeText={setZoomUrl} autoCapitalize="none" keyboardType="url" placeholder="Paste the https:// Zoom meeting link" style={[styles.input, { marginTop: 8 }]} /> : <Text style={styles.hint}>EcoGuardian meetings create a unique Meeting ID and password. The meeting opens when 2 or more participants accept.</Text>}
      {groups.length ? <><Text style={styles.fieldLabel}>Invite a group (optional)</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips}>{groups.map((group) => <Pressable key={group.id} onPress={() => setMeetingGroup(meetingGroup === group.id ? null : group.id)} style={[styles.choice, meetingGroup === group.id && styles.choiceActive]}><Text style={[styles.choiceText, meetingGroup === group.id && styles.choiceTextActive]}>{group.name}</Text></Pressable>)}</ScrollView></> : null}
      <TextInput value={inviteHandles} onChangeText={setInviteHandles} placeholder="Or invite @handles, separated by commas" autoCapitalize="none" style={[styles.input, { marginTop: 8 }]} />
      <Pressable onPress={() => createMeeting()} disabled={busy} style={[styles.primary, busy && styles.disabled]}><Text style={styles.primaryText}>{busy ? 'Scheduling…' : 'Schedule & invite'}</Text></Pressable>
      {createdMeeting?.meeting_code ? <View style={styles.credentials}><Text style={styles.fieldLabel}>Save these EcoGuardian meeting details</Text><Text style={styles.credentialText}>Meeting ID: {createdMeeting.meeting_code}</Text><Text style={styles.credentialText}>Password: {createdMeeting.meeting_password}</Text><Pressable onPress={() => Share.share({ message: `EcoGuardian meeting ${createdMeeting.title}\nID: ${createdMeeting.meeting_code}\nPassword: ${createdMeeting.meeting_password}` })} style={styles.secondary}><Text style={styles.secondaryText}>Share meeting details</Text></Pressable></View> : createdMeeting?.zoom_url ? <Text style={styles.hint}>Zoom meeting scheduled. Invitees can open the link from their agenda.</Text> : null}
    </View>
    <View style={styles.section}><Text style={styles.sectionTitle}>Agenda · {meetings.length}</Text>
      {meetings.length ? meetings.map((meeting) => <MeetingCard key={meeting.id} meeting={meeting} busy={busy} onAccept={() => respond(meeting, 'accepted')} onDecline={() => respond(meeting, 'declined')} onOpen={() => openMeeting(meeting)} onLeave={() => respond(meeting, 'left')} onEnd={() => supabase.rpc('end_scheduled_meeting', { p_meeting_id: meeting.id }).then(({ error: endError }) => { if (endError) setError(errorText(endError)); else loadMeetings(); })} isOwner={meeting.created_by === user.id} />) : <Text style={styles.hint}>Invitations and upcoming meetings will appear here.</Text>}
    </View>
  </>;

  const unreadCount = notifications.filter((notice) => !notice.read_at).length;
  const noticeView = <View style={styles.section}>
    <View style={styles.rowHead}><Text style={styles.sectionTitle}>Notifications · {unreadCount} new</Text><Pressable onPress={loadNotifications}><Text style={styles.actionLink}>Refresh</Text></Pressable></View>
    {Platform.OS === 'web' && typeof window !== 'undefined' && 'Notification' in window ? <Pressable onPress={enableDesktopAlerts} style={styles.desktopNotice}><Text style={styles.secondaryText}>{window.Notification.permission === 'granted' ? 'Desktop alerts enabled' : 'Enable desktop alerts'}</Text></Pressable> : <Text style={styles.hint}>Live updates appear here while the app is open. Android system push alerts while closed are not enabled in this build.</Text>}
    {notifications.length ? notifications.map((notice) => <Pressable key={notice.id} onPress={() => { markRead(notice); if (notice.resource_type === 'meeting') setTab('schedule'); }} style={[styles.noticeRow, !notice.read_at && styles.noticeUnread]}>
      <View style={styles.noticeDot}><Text>{notice.kind === 'meeting_invite' ? '◷' : notice.kind === 'group_message' ? '👥' : '✉'}</Text></View><View style={{ flex: 1 }}><Text style={styles.person}>{notice.title}</Text><Text style={styles.noticeBody}>{notice.body}</Text><Text style={styles.small}>{new Date(notice.created_at).toLocaleString()}</Text></View>
    </Pressable>) : <Text style={styles.hint}>You’re all caught up. New group messages, meeting invitations, and direct messages show here while EcoGuardian is open.</Text>}
  </View>;

  const activeCallView = activeMeeting ? <View style={styles.callCard}>
    {activeMeeting.status !== 'live' ? <>
      <Text style={styles.callTitle}>{activeMeeting.title}</Text>
      <Text style={styles.callMeta}>Waiting for someone else to accept. The call will open here automatically.</Text>
      {createdMeeting?.meeting_code && createdMeeting.title === activeMeeting.title ? <Text style={styles.callMeta}>Meeting ID {createdMeeting.meeting_code} · Password {createdMeeting.meeting_password}</Text> : null}
      <Pressable onPress={activeMeeting.created_by === user.id ? endCallForEveryone : leaveCall} style={[styles.secondary, { alignSelf: 'flex-start', marginTop: 9 }]}><Text style={styles.secondaryText}>{activeMeeting.created_by === user.id ? 'Cancel call' : 'Leave'}</Text></Pressable>
    </> : <>
      <View style={styles.rowHead}><View style={{ flex: 1 }}><Text style={styles.callTitle}>{activeMeeting.title}</Text><Text style={styles.callMeta}>{groupCall.connectionState === 'connected' ? `Connected · ${groupCall.participants.length + 1} people` : groupCall.connectionState === 'failed' ? 'Connection failed · see the details below' : groupCall.starting ? 'Starting camera and microphone…' : 'Waiting for participants to connect…'}</Text></View></View>
      {groupCall.error ? <Text style={styles.error}>{groupCall.error}</Text> : null}
      <GroupCallStage localStream={groupCall.localStream} remoteStreams={groupCall.remoteStreams} participants={groupCall.participants} mediaType={callMediaType} starting={groupCall.starting} connectionState={groupCall.connectionState} muted={groupCall.muted} cameraOff={groupCall.cameraOff} onToggleMute={groupCall.toggleMute} onToggleCamera={groupCall.toggleCamera} onHangup={leaveCall} />
      {activeMeeting.created_by === user.id ? <Pressable onPress={endCallForEveryone} disabled={busy} style={styles.endEveryone}><Text style={styles.primaryText}>End call for everyone</Text></Pressable> : null}
    </>}
  </View> : null;

  if (!supabase || !user) return <View style={styles.card}><Text style={styles.cardTitle}>Groups, meetings & notifications</Text><Text style={styles.hint}>Sign in to create private groups, schedule EcoGuardian calls, and receive live in-app notifications.</Text></View>;

  return <View style={styles.panel}>
    <View style={styles.heading}><View style={{ flex: 1 }}><Text style={styles.title}>Community</Text><Text style={styles.subtitle}>Group chat, meetings, and alerts</Text></View><View style={styles.count}><Text style={styles.countText}>{unreadCount}</Text></View></View>
    <View style={styles.tabs}>{TABS.map(([key, label]) => <Pressable key={key} onPress={() => setTab(key)} style={[styles.tab, tab === key && styles.activeTab]}><Text style={[styles.tabText, tab === key && styles.activeTabText]}>{label}{key === 'notifications' && unreadCount ? ` · ${unreadCount}` : ''}</Text></Pressable>)}</View>
    {error ? <Text style={styles.error}>{error}</Text> : null}
    {activeCallView}
    <ScrollView style={styles.content} nestedScrollEnabled keyboardShouldPersistTaps="handled">
      {tab === 'groups' ? groupView : tab === 'schedule' ? scheduleView : noticeView}
    </ScrollView>
  </View>;
}

function MeetingCard({ meeting, busy, onAccept, onDecline, onOpen, onLeave, onEnd, isOwner }) {
  const starts = new Date(meeting.starts_at);
  const stateLabel = meeting.status === 'live' ? 'LIVE' : meeting.status.toUpperCase();
  return <View style={styles.meetingCard}>
    <View style={styles.rowHead}><View style={{ flex: 1 }}><Text style={styles.person}>{meeting.title}</Text><Text style={styles.small}>{starts.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} · {starts.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · {meeting.duration_minutes} min</Text></View><Text style={[styles.status, meeting.status === 'live' && styles.liveStatus]}>{stateLabel}</Text></View>
    {meeting.description ? <Text style={styles.noticeBody}>{meeting.description}</Text> : null}
    <Text style={styles.small}>{meeting.meeting_type === 'zoom' ? 'Zoom link meeting' : 'EcoGuardian meeting'} · your response: {meeting.my_response}</Text>
    <View style={styles.actionRow}>
      {meeting.my_response === 'invited' ? <><Pressable disabled={busy} onPress={onAccept} style={styles.primarySmall}><Text style={styles.primaryText}>Accept</Text></Pressable><Pressable disabled={busy} onPress={onDecline} style={styles.secondary}><Text style={styles.secondaryText}>Decline</Text></Pressable></> : null}
      {meeting.my_response === 'accepted' ? <><Pressable disabled={busy || meeting.status !== 'live'} onPress={onOpen} style={[styles.primarySmall, meeting.status !== 'live' && styles.waitButton]}><Text style={styles.primaryText}>{meeting.status === 'live' ? (meeting.meeting_type === 'zoom' ? 'Join Zoom' : 'Join meeting') : 'Waiting for another person'}</Text></Pressable><Pressable disabled={busy} onPress={onLeave} style={styles.secondary}><Text style={styles.secondaryText}>Leave</Text></Pressable></> : null}
      {meeting.my_response === 'declined' ? <Pressable disabled={busy} onPress={onAccept} style={styles.secondary}><Text style={styles.secondaryText}>Accept instead</Text></Pressable> : null}
      {isOwner && !['ended', 'cancelled'].includes(meeting.status) ? <Pressable disabled={busy} onPress={onEnd} style={styles.secondary}><Text style={styles.secondaryText}>End meeting</Text></Pressable> : null}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  panel: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 14, borderWidth: 1, borderColor: '#E5EAE2', minHeight: 250 },
  heading: { flexDirection: 'row', alignItems: 'center' }, title: { color: '#183D2D', fontSize: 16, fontWeight: '900' }, subtitle: { color: '#738078', fontSize: 12, marginTop: 3 }, count: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#EAF3E9', justifyContent: 'center', alignItems: 'center' }, countText: { color: '#2E7347', fontSize: 12, fontWeight: '900' },
  tabs: { flexDirection: 'row', gap: 5, marginTop: 12, marginBottom: 9 }, tab: { borderRadius: 12, paddingVertical: 8, paddingHorizontal: 10, backgroundColor: '#F3F6F0' }, activeTab: { backgroundColor: '#244F39' }, tabText: { color: '#637267', fontSize: 11, fontWeight: '800' }, activeTabText: { color: '#FFFFFF' }, content: { maxHeight: 550 },
  card: { backgroundColor: '#FAFCF8', borderWidth: 1, borderColor: '#E1E7DE', borderRadius: 14, padding: 12, marginBottom: 12 }, cardTitle: { color: '#284332', fontSize: 14, fontWeight: '900', marginBottom: 8 }, input: { minHeight: 40, borderRadius: 10, borderWidth: 1, borderColor: '#E1E7DE', backgroundColor: '#FFFFFF', color: '#26372C', paddingHorizontal: 10, fontSize: 12 }, multiline: { minHeight: 58, marginTop: 8, paddingTop: 9, textAlignVertical: 'top' }, primary: { backgroundColor: '#244F39', borderRadius: 10, alignItems: 'center', padding: 11, marginTop: 9 }, primarySmall: { backgroundColor: '#244F39', borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 11, paddingVertical: 8 }, primaryText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' }, disabled: { opacity: 0.55 },
  hint: { color: '#849087', fontSize: 11, lineHeight: 15, marginTop: 7 }, section: { marginBottom: 13 }, sectionTitle: { color: '#34523D', fontSize: 12, fontWeight: '900', marginBottom: 7 }, groupRow: { flexDirection: 'row', alignItems: 'center', minHeight: 56, borderBottomWidth: 1, borderColor: '#EEF1EC', paddingVertical: 7 }, groupIcon: { width: 38, height: 38, borderRadius: 13, backgroundColor: '#EAF3E9', alignItems: 'center', justifyContent: 'center', marginRight: 9 }, groupIconText: { fontSize: 18 }, person: { color: '#284332', fontSize: 12, fontWeight: '800' }, small: { color: '#829080', fontSize: 10, marginTop: 4 }, arrow: { fontSize: 24, color: '#79A06A', paddingHorizontal: 8 },
  chatCard: { backgroundColor: '#FAFCF8', borderWidth: 1, borderColor: '#E1E7DE', borderRadius: 14, padding: 10, minHeight: 340 }, rowHead: { flexDirection: 'row', alignItems: 'center', gap: 6 }, back: { width: 28, height: 30, alignItems: 'center', justifyContent: 'center' }, backText: { color: '#427041', fontSize: 28, lineHeight: 30 }, iconButton: { width: 32, height: 32, borderRadius: 10, backgroundColor: '#EAF3E9', alignItems: 'center', justifyContent: 'center' }, iconButtonText: { color: '#2E7347', fontWeight: '900' }, groupMessageList: { minHeight: 200, maxHeight: 330, marginTop: 6 }, groupBubble: { alignSelf: 'flex-start', maxWidth: '85%', backgroundColor: '#EFF4EC', borderRadius: 13, padding: 9, marginVertical: 4 }, ownBubble: { alignSelf: 'flex-end', backgroundColor: '#244F39' }, groupSender: { color: '#668064', fontSize: 9, fontWeight: '900', marginBottom: 3 }, groupBody: { color: '#314434', fontSize: 12, lineHeight: 16 }, ownBody: { color: '#FFFFFF' }, ownTime: { color: '#D3E4D1' }, composer: { flexDirection: 'row', gap: 6, alignItems: 'center', borderTopWidth: 1, borderColor: '#EDF0EA', paddingTop: 8 },
  fieldLabel: { color: '#456A47', fontSize: 10, fontWeight: '900', marginTop: 9, marginBottom: 6 }, row: { flexDirection: 'row', gap: 6, marginTop: 8 }, half: { flex: 1 }, minutes: { width: 55 }, choiceRow: { flexDirection: 'row', gap: 7 }, choice: { borderRadius: 16, paddingVertical: 7, paddingHorizontal: 10, backgroundColor: '#F1F4EE' }, choiceActive: { backgroundColor: '#244F39' }, choiceText: { color: '#56675B', fontSize: 10, fontWeight: '800' }, choiceTextActive: { color: '#FFFFFF' }, chips: { flexGrow: 0 },
  meetingCard: { backgroundColor: '#FAFCF8', borderWidth: 1, borderColor: '#E1E7DE', borderRadius: 13, padding: 10, marginBottom: 8 }, status: { backgroundColor: '#EAF3E9', color: '#55714F', fontSize: 9, fontWeight: '900', borderRadius: 10, paddingVertical: 5, paddingHorizontal: 8 }, liveStatus: { backgroundColor: '#D5F4D2', color: '#286236' }, actionRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7, marginTop: 9 }, secondary: { backgroundColor: '#EDF3EB', borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, alignItems: 'center', justifyContent: 'center' }, secondaryText: { color: '#3E6545', fontSize: 10, fontWeight: '800' }, waitButton: { opacity: 0.63 }, credentials: { backgroundColor: '#EEF5EA', borderRadius: 11, padding: 10, marginTop: 10 }, credentialText: { color: '#294A34', fontSize: 12, fontWeight: '800', marginTop: 3 },
  noticeRow: { flexDirection: 'row', alignItems: 'flex-start', borderBottomWidth: 1, borderColor: '#EEF1EC', paddingVertical: 10, paddingHorizontal: 7 }, noticeUnread: { backgroundColor: '#F4F8F1' }, noticeDot: { width: 29, height: 29, borderRadius: 10, backgroundColor: '#E6F1E1', alignItems: 'center', justifyContent: 'center', marginRight: 8 }, noticeBody: { color: '#69776C', fontSize: 11, lineHeight: 15, marginTop: 4 }, actionLink: { color: '#527E4D', fontSize: 11, fontWeight: '900' },
  desktopNotice: { alignSelf: 'flex-start', borderRadius: 9, backgroundColor: '#EDF3EB', paddingHorizontal: 10, paddingVertical: 7, marginBottom: 5 },
  callCard: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CADAC6', borderRadius: 14, padding: 10, marginTop: 10 }, callTitle: { color: '#183D2D', fontSize: 14, fontWeight: '900' }, callMeta: { color: '#738078', fontSize: 10, marginTop: 3 }, error: { color: '#9C4E36', backgroundColor: '#FFF0E9', borderRadius: 9, padding: 8, fontSize: 11, lineHeight: 14, marginBottom: 8 },
  leaveGroupButton: { alignSelf: 'flex-start', borderWidth: 1, borderColor: '#E6C6BC', backgroundColor: '#FFF3EF', borderRadius: 9, paddingHorizontal: 11, paddingVertical: 7, marginTop: 9 }, leaveGroupText: { color: '#A34D3F', fontSize: 10, fontWeight: '900' },
  endEveryone: { alignSelf: 'center', backgroundColor: '#A63833', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, marginTop: 7 },
});
