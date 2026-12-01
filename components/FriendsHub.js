import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import ProfileAvatar from './ProfileAvatar';
import CallOverlay from './CallOverlay';
import useDirectCall from './useDirectCall';
import { resolveProfileAvatar, resolveProfileAvatars } from '../lib/profileAvatars';
import GroupsMeetingsHub from './GroupsMeetingsHub';

export default function FriendsHub({ supabase, user, onNotice }) {
  const [handle, setHandle] = useState('');
  const [searchResult, setSearchResult] = useState(null);
  const [friends, setFriends] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [incoming, setIncoming] = useState([]);
  const [chatFriend, setChatFriend] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [attachment, setAttachment] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [safetyReady, setSafetyReady] = useState(false);
  const [blockedAccounts, setBlockedAccounts] = useState([]);
  const [safetyTarget, setSafetyTarget] = useState(null);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [safetyReason, setSafetyReason] = useState('harassment');
  const [safetyDetails, setSafetyDetails] = useState('');
  const [communityTab, setCommunityTab] = useState('messages');
  const directCall = useDirectCall({ supabase, user, onNotice });

  const loadFriends = async () => {
    if (!supabase || !user) return;
    const { data: blockRows, error: blockError } = await supabase.from('account_blocks')
      .select('blocked_user_id,blocked_handle,blocked_display_name').eq('blocker_id', user.id);
    if (blockError) { setSafetyReady(false); setError('Run supabase/safety_privacy_migration.sql to enable block/report and protected messaging.'); return false; }
    const ownBlocks = blockRows || [];
    const blockedIds = new Set(ownBlocks.map((block) => block.blocked_user_id));
    setBlockedAccounts(ownBlocks.map((block) => ({ id: block.blocked_user_id, handle: block.blocked_handle, display_name: block.blocked_display_name || block.blocked_handle || `Account ${block.blocked_user_id.slice(0, 8)}` })));
    setSafetyReady(true);
    const { data, error: readError } = await supabase.from('friend_requests').select('*').or(`requester_id.eq.${user.id},recipient_id.eq.${user.id}`).order('created_at', { ascending: false });
    if (readError) { setError('Friend tools need the current EcoGuardian database setup.'); return false; }
    const rows = data || [];
    const friendIds = rows.filter((row) => row.status === 'accepted').map((row) => row.requester_id === user.id ? row.recipient_id : row.requester_id).filter((id) => !blockedIds.has(id));
    const incomingRows = rows.filter((row) => row.status === 'pending' && row.recipient_id === user.id && !blockedIds.has(row.requester_id));
    const profileIds = [...new Set([...friendIds, ...incomingRows.map((row) => row.requester_id)])];
    let profiles = [];
    if (profileIds.length) {
      const { data: profileData } = await supabase.from('profiles').select('id,handle,display_name,avatar_url,avatar_config,impact_points,city').in('id', profileIds);
      profiles = await resolveProfileAvatars(supabase, profileData || []);
    }
    setFriends(friendIds.map((id) => profiles.find((profile) => profile.id === id)).filter(Boolean));
    setIncoming(incomingRows.map((request) => ({ ...request, sender: profiles.find((profile) => profile.id === request.requester_id) })).filter((request) => request.sender));
    return true;
  };

  const loadInbox = async (allowFirstLoad = false) => {
    if (!supabase || !user || (!safetyReady && !allowFirstLoad)) return;
    const { data, error: inboxError } = await supabase.from('direct_messages').select('*')
      .or(`sender_id.eq.${user.id},recipient_id.eq.${user.id}`).order('created_at', { ascending: false }).limit(100);
    if (inboxError) { setError('Could not load your inbox. Check the direct-message database setup.'); return; }
    const rows = data || [];
    const peerIds = [...new Set(rows.map((message) => message.sender_id === user.id ? message.recipient_id : message.sender_id))];
    let profiles = [];
    if (peerIds.length) {
      const { data: profileData } = await supabase.from('profiles').select('id,handle,display_name,avatar_url,avatar_config,city').in('id', peerIds);
      profiles = await resolveProfileAvatars(supabase, profileData || []);
    }
    const threads = new Map();
    for (const message of rows) {
      const peerId = message.sender_id === user.id ? message.recipient_id : message.sender_id;
      const existing = threads.get(peerId) || { profile: profiles.find((profile) => profile.id === peerId), latest: message, unread: 0 };
      if (message.recipient_id === user.id && !message.read_at) existing.unread += 1;
      threads.set(peerId, existing);
    }
    setConversations([...threads.values()].filter((thread) => thread.profile));
  };

  const loadMessages = async (friend) => {
    if (!supabase || !user || !friend) return;
    const or = `and(sender_id.eq.${user.id},recipient_id.eq.${friend.id}),and(sender_id.eq.${friend.id},recipient_id.eq.${user.id})`;
    const { data, error: messageError } = await supabase.from('direct_messages').select('*').or(or).order('created_at', { ascending: true }).limit(100);
    if (messageError) setError('Could not load this conversation. Check the message-table setup.');
    else {
      const rows = data || [];
      const unreadIds = rows.filter((message) => message.recipient_id === user.id && !message.read_at).map((message) => message.id);
      if (unreadIds.length) {
        const readAt = new Date().toISOString();
        const { error: receiptError } = await supabase.from('direct_messages').update({ read_at: readAt }).in('id', unreadIds).eq('recipient_id', user.id);
        if (receiptError) setError('Messages loaded, but read receipts need the latest database setup.');
        setMessages(rows.map((message) => unreadIds.includes(message.id) ? { ...message, read_at: readAt } : message));
        loadInbox();
      } else setMessages(rows);
    }
  };

  useEffect(() => {
    const initialize = async () => { if (await loadFriends()) await loadInbox(true); };
    initialize();
    if (!supabase || !user) return undefined;
    const refreshMessages = (payload) => {
      const message = payload.new;
      if (![message.sender_id, message.recipient_id].includes(user.id)) return;
      loadInbox();
    };
    const channel = supabase.channel(`friends-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friend_requests' }, loadFriends)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, loadFriends)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages' }, refreshMessages)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'direct_messages' }, refreshMessages)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [supabase, user?.id, safetyReady]);

  useEffect(() => {
    if (!supabase || !user || !chatFriend) return undefined;

    let stopped = false;
    let loading = false;
    const refreshConversation = async () => {
      if (stopped || loading) return;
      loading = true;
      try { await loadMessages(chatFriend); }
      finally { loading = false; }
    };

    // Use a chat-scoped Realtime subscription for immediate incoming messages
    // and read-receipt changes. Polling is a quiet fallback for devices or
    // projects where Realtime is disconnected or not enabled for this table.
    const channel = supabase.channel(`direct-chat-${user.id}-${chatFriend.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'direct_messages' }, (payload) => {
        const message = payload.new?.id ? payload.new : payload.old;
        if (message && [message.sender_id, message.recipient_id].includes(user.id) && [message.sender_id, message.recipient_id].includes(chatFriend.id)) {
          refreshConversation();
        }
      })
      .subscribe();

    refreshConversation();
    const fallbackPoll = setInterval(refreshConversation, 4000);
    return () => {
      stopped = true;
      clearInterval(fallbackPoll);
      supabase.removeChannel(channel);
    };
  }, [supabase, user?.id, chatFriend?.id]);

  const findUser = async () => {
    setError('');
    setSearchResult(null);
    const normalized = handle.trim().replace(/^@/, '').toLowerCase();
    if (!normalized) return setError('Enter someone’s @handle to find their EcoGuardian profile.');
    if (!supabase || !user) return setError('Search and messaging work after you sign in to a connected project.');
    if (!safetyReady) return setError('Run the safety/privacy SQL migration in Supabase before searching or messaging.');
    setBusy(true);
    try {
      const { data: person, error: lookupError } = await supabase.from('profiles').select('id,handle,display_name,avatar_url,avatar_config,impact_points,city').eq('handle', normalized).maybeSingle();
      if (lookupError) throw lookupError;
      if (!person) throw new Error('Invalid account: no EcoGuardian profile matches that @handle. No message was sent.');
      if (person.id === user.id) throw new Error('That is your own profile.');
      setSearchResult(await resolveProfileAvatar(supabase, person));
    } catch (e) { setError(e.message || 'Could not find that account.'); }
    finally { setBusy(false); }
  };

  const requestFriend = async (person) => {
    if (!person || !supabase || !user) return;
    if (!safetyReady) return setError('Run the safety/privacy SQL migration in Supabase before adding friends.');
    setError('');
    setBusy(true);
    try {
      const { error: addError } = await supabase.from('friend_requests').insert({ requester_id: user.id, recipient_id: person.id, status: 'pending' });
      if (addError?.code === '23505') throw new Error('You already have a request or friendship with that person.');
      if (addError) throw addError;
      onNotice?.(`Friend request sent to ${person.display_name || `@${person.handle}`}.`);
      await loadFriends();
    } catch (e) { setError(e.message || 'Could not send that friend request.'); }
    finally { setBusy(false); }
  };

  const openSafety = (person) => {
    setSafetyTarget(person);
    setSafetyReason('harassment');
    setSafetyDetails('');
    setSafetyOpen(true);
  };

  const targetIsBlocked = !!safetyTarget && blockedAccounts.some((account) => account.id === safetyTarget.id);

  const toggleBlock = async () => {
    if (!safetyTarget || !supabase || !user || !safetyReady) return;
    setBusy(true);
    setError('');
    try {
      const result = targetIsBlocked
        ? await supabase.from('account_blocks').delete().eq('blocker_id', user.id).eq('blocked_user_id', safetyTarget.id)
        : await supabase.from('account_blocks').insert({
          blocker_id: user.id,
          blocked_user_id: safetyTarget.id,
          blocked_handle: safetyTarget.handle || '',
          blocked_display_name: safetyTarget.display_name || '',
        });
      if (result.error && !(targetIsBlocked === false && result.error.code === '23505')) throw result.error;
      if (!targetIsBlocked && chatFriend?.id === safetyTarget.id) {
        setChatFriend(null);
        setMessages([]);
        setDraft('');
        setAttachment(null);
      }
      await loadFriends();
      await loadInbox();
      setSafetyOpen(false);
      onNotice?.(targetIsBlocked ? 'Account unblocked. New messages are allowed again.' : 'Account blocked. Messages and friend requests are now stopped.');
    } catch (e) { setError(e.message || 'Could not update this block.'); }
    finally { setBusy(false); }
  };

  const submitSafetyReport = async () => {
    if (!safetyTarget || !supabase || !user || !safetyReady) return;
    setBusy(true);
    setError('');
    try {
      const { error: reportError } = await supabase.from('account_safety_reports').insert({
        reporter_id: user.id,
        reported_user_id: safetyTarget.id,
        reason: safetyReason,
        details: safetyDetails.trim(),
      });
      if (reportError) throw reportError;
      setSafetyOpen(false);
      onNotice?.('Your report was saved privately. Reporting does not block the account.');
    } catch { setError('Could not submit this private report. Confirm the safety/privacy migration is installed.'); }
    finally { setBusy(false); }
  };

  const acceptRequest = async (request) => {
    const { error: updateError } = await supabase.from('friend_requests').update({ status: 'accepted' }).eq('id', request.id).eq('recipient_id', user.id);
    if (updateError) setError('Could not accept the request. Check the friend permissions in your database.');
    else { onNotice?.(`${request.sender.display_name} is now in your rescue circle.`); await loadFriends(); }
  };

  const chooseAttachment = async () => {
    setError('');
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
      if (result.canceled || !result.assets?.[0]) return;
      const file = result.assets[0];
      if (file.size > 10 * 1024 * 1024) return setError('Choose a file smaller than 10 MB.');
      setAttachment(file);
    } catch {
      setError('Could not open the file picker. Try again or choose a smaller file.');
    }
  };

  const openAttachment = async (message) => {
    if (!message.attachment_path) return;
    const { data, error: signedUrlError } = await supabase.storage.from('message-attachments').createSignedUrl(message.attachment_path, 300);
    if (signedUrlError || !data?.signedUrl) return setError('This attachment could not be opened. Check the current message-storage setup.');
    try { await Linking.openURL(data.signedUrl); }
    catch { setError('Your device could not open this attachment.'); }
  };

  const sendMessage = async () => {
    const body = draft.trim();
    if ((!body && !attachment) || !chatFriend || !supabase || !user) return;
    setBusy(true);
    setError('');
    let uploadedPath = '';
    try {
      const { data: validRecipient, error: lookupError } = await supabase.from('profiles').select('id').eq('id', chatFriend.id).maybeSingle();
      if (lookupError) throw new Error('Could not verify this profile. Your message was cancelled and not sent.');
      if (!validRecipient) throw new Error('This profile is invalid. Your message was cancelled; no message or file was sent.');

      let attachmentDetails = {};
      if (attachment) {
        const safeName = (attachment.name || 'attachment').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'attachment';
        uploadedPath = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${safeName}`;
        let fileData = attachment.file;
        if (!fileData) {
          const fileResponse = await fetch(attachment.uri);
          if (!fileResponse.ok) throw new Error('The selected file could not be read. Please choose it again.');
          fileData = await fileResponse.arrayBuffer();
        }
        const { error: uploadError } = await supabase.storage.from('message-attachments').upload(uploadedPath, fileData, {
          contentType: attachment.mimeType || 'application/octet-stream',
          cacheControl: '3600',
          upsert: false,
        });
        if (uploadError) throw new Error('The file could not be uploaded. Check the private message-attachments bucket setup.');
        attachmentDetails = {
          attachment_path: uploadedPath,
          attachment_name: safeName,
          attachment_type: attachment.mimeType || 'application/octet-stream',
          attachment_size: attachment.size || fileData.byteLength || fileData.size || 0,
        };
      }

      const { error: sendError } = await supabase.from('direct_messages').insert({
        sender_id: user.id,
        recipient_id: chatFriend.id,
        body,
        ...attachmentDetails,
      });
      if (sendError) {
        if (sendError.code === '23503') throw new Error('This profile is invalid or no longer active. Your message was cancelled; nothing was sent.');
        if (sendError.code === '42501') throw new Error('Message not sent. This account may have blocked you, or you may have blocked them.');
        throw new Error('Message could not be sent. Check your connection and the latest database migration.');
      }
      setDraft('');
      setAttachment(null);
      await loadMessages(chatFriend);
      await loadInbox();
    } catch (e) {
      if (uploadedPath) {
        try { await supabase.storage.from('message-attachments').remove([uploadedPath]); }
        catch { /* Keep the original send error visible if cleanup also fails. */ }
      }
      setError(e.message || 'Message could not be sent. Please try again.');
    } finally { setBusy(false); }
  };

  const renderedMessages = useMemo(() => messages.map((item) => ({ ...item, own: item.sender_id === user?.id })), [messages, user?.id]);

  const safetyModal = (
    <Modal visible={safetyOpen} transparent animationType="fade" onRequestClose={() => setSafetyOpen(false)}>
      <View style={styles.safetyOverlay}><View style={styles.safetyCard}>
        <Text style={styles.safetyTitle}>Safety & privacy</Text>
        <Text style={styles.safetyIntro}>{safetyTarget ? `${safetyTarget.display_name || 'Account'}${safetyTarget.handle ? ` · @${safetyTarget.handle}` : ''}` : ''}</Text>
        {!safetyReady ? <Text style={styles.error}>Run supabase/safety_privacy_migration.sql before using these controls.</Text> : null}
        <Text style={styles.safetyLabel}>Report this account</Text>
        <View style={styles.reasonGrid}>{[
          ['spam', 'Spam'], ['harassment', 'Harassment'], ['impersonation', 'Impersonation'], ['unsafe_content', 'Unsafe content'], ['other', 'Other'],
        ].map(([value, label]) => <Pressable key={value} onPress={() => setSafetyReason(value)} style={[styles.reasonChip, safetyReason === value && styles.reasonChipActive]}><Text style={[styles.reasonText, safetyReason === value && styles.reasonTextActive]}>{label}</Text></Pressable>)}</View>
        <TextInput value={safetyDetails} onChangeText={setSafetyDetails} maxLength={2000} placeholder="Add details (optional)" placeholderTextColor="#89938A" multiline textAlignVertical="top" style={styles.safetyDetails} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable onPress={submitSafetyReport} disabled={busy || !safetyReady} style={[styles.safetyPrimary, (busy || !safetyReady) && styles.sendDisabled]}><Text style={styles.safetyPrimaryText}>Submit private report</Text></Pressable>
        <Text style={styles.safetyFootnote}>Reports are stored privately for the EcoGuardian team. Submitting a report does not automatically block the account.</Text>
        <Pressable onPress={toggleBlock} disabled={busy || !safetyReady} style={[styles.safetyBlock, (busy || !safetyReady) && styles.sendDisabled]}><Text style={styles.safetyBlockText}>{targetIsBlocked ? 'Unblock this account' : 'Block this account'}</Text></Pressable>
        <Text style={styles.safetyFootnote}>{targetIsBlocked ? 'Unblocking allows new messages and friend requests again.' : 'Blocking stops messages and friend requests in both directions and hides your conversation.'}</Text>
        <Pressable onPress={() => setSafetyOpen(false)} style={styles.safetyClose}><Text style={styles.safetyCloseText}>Done</Text></Pressable>
      </View></View>
    </Modal>
  );

  if (!supabase || !user) return (
    <View style={styles.panel}>
      <Text style={styles.icon}>🤝</Text><Text style={styles.title}>Find rescue neighbors</Text>
      <Text style={styles.body}>Create a profile and connect Supabase to find any EcoGuardian account by @handle, start a direct message, optionally add friends, and see live rescue rankings. Local preview profiles can’t receive messages.</Text>
      <View style={styles.emptyState}><Text style={styles.emptyTitle}>No connected friends yet</Text><Text style={styles.emptyBody}>Once you add your Supabase settings and sign in, your friend list and chats will appear here.</Text></View>
    </View>
  );

  if (communityTab === 'groups') return (
    <View style={styles.panel}>
      <View style={styles.panelHeading}><View><Text style={styles.title}>Friends & Community</Text><Text style={styles.body}>Message people, create groups, and schedule calls.</Text></View><Text style={styles.icon}>🫶</Text></View>
      <View style={styles.communityTabs}>
        <Pressable onPress={() => setCommunityTab('messages')} style={styles.communityTab}><Text style={styles.communityTabText}>Messages</Text></Pressable>
        <Pressable onPress={() => setCommunityTab('groups')} style={[styles.communityTab, styles.communityTabActive]}><Text style={[styles.communityTabText, styles.communityTabTextActive]}>Groups & calls</Text></Pressable>
      </View>
      <GroupsMeetingsHub supabase={supabase} user={user} onNotice={onNotice} />
    </View>
  );

  if (chatFriend) return (
    <View style={styles.chatPanel}>
      <View style={styles.chatHeader}><Pressable onPress={() => { setChatFriend(null); setMessages([]); }} style={styles.back}><Text style={styles.backText}>‹</Text></Pressable><Avatar profile={chatFriend} /><View style={{ flex: 1 }}><Text style={styles.title}>{chatFriend.display_name}</Text><Text style={styles.handle}>@{chatFriend.handle}</Text></View><Pressable onPress={() => directCall.startCall(chatFriend, 'audio')} style={styles.callButton} accessibilityRole="button" accessibilityLabel={`Voice call ${chatFriend.display_name}`}><Text style={styles.callButtonText}>Voice</Text></Pressable><Pressable onPress={() => directCall.startCall(chatFriend, 'video')} style={styles.callButton} accessibilityRole="button" accessibilityLabel={`Video call ${chatFriend.display_name}`}><Text style={styles.callButtonText}>Video</Text></Pressable><Pressable onPress={() => openSafety(chatFriend)} style={styles.safetyButton}><Text style={styles.safetyButtonText}>Safety</Text></Pressable></View>
      <ScrollView style={styles.messageList} contentContainerStyle={{ padding: 10 }} nestedScrollEnabled>
        {renderedMessages.length ? renderedMessages.map((message) => <View key={message.id} style={[styles.bubble, message.own ? styles.bubbleOwn : styles.bubbleFriend]}>{message.body ? <Text style={[styles.bubbleText, message.own && styles.bubbleTextOwn]}>{message.body}</Text> : null}{message.attachment_path ? <Pressable onPress={() => openAttachment(message)} style={styles.attachmentLink}><Text style={styles.attachmentLinkText}>📎 {message.attachment_name || 'Open attachment'}</Text><Text style={[styles.attachmentHint, message.own && styles.messageTimeOwn]}>Tap to open</Text></Pressable> : null}<Text style={[styles.messageTime, message.own && styles.messageTimeOwn]}>{new Date(message.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}{message.own ? `  ·  ${message.read_at ? '✓✓ Read' : message.delivered_at ? '✓✓ Delivered' : '✓ Sent'}` : ''}</Text></View>) : <Text style={styles.emptyBody}>Start the conversation with a kind hello.</Text>}
      </ScrollView>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {directCall.callError ? <Text style={styles.error}>{directCall.callError}</Text> : null}
      <Text style={styles.composerLabel}>MESSAGE TO @{chatFriend.handle}</Text>
      {attachment ? <View style={styles.pendingFile}><Text numberOfLines={1} style={styles.pendingFileName}>📎 {attachment.name || 'Selected file'}</Text><Pressable onPress={() => setAttachment(null)} accessibilityLabel="Remove attachment"><Text style={styles.removeFile}>×</Text></Pressable></View> : null}
      <View style={styles.composer}><Pressable onPress={chooseAttachment} disabled={busy} style={[styles.attach, busy && styles.sendDisabled]} accessibilityLabel="Add a file"><Text style={styles.attachText}>＋</Text></Pressable><TextInput value={draft} onChangeText={setDraft} maxLength={2000} placeholder="Type your message…" placeholderTextColor="#89938A" style={styles.messageInput} multiline accessibilityLabel={`Message to ${chatFriend.display_name}`} /><Pressable onPress={sendMessage} disabled={busy || (!draft.trim() && !attachment)} style={[styles.send, (busy || (!draft.trim() && !attachment)) && styles.sendDisabled]} accessibilityLabel="Send message"><Text style={styles.sendText}>↑</Text></Pressable></View>
      <CallOverlay incoming={directCall.incoming} call={directCall.call} localStream={directCall.localStream} remoteStream={directCall.remoteStream} callError={directCall.callError} mediaStarting={directCall.mediaStarting} connectionState={directCall.connectionState} onAccept={directCall.acceptCall} onDecline={directCall.declineCall} onHangup={directCall.endCall} muted={directCall.muted} cameraOff={directCall.cameraOff} onToggleMute={directCall.toggleMute} onToggleCamera={directCall.toggleCamera} />
      {safetyModal}
    </View>
  );

  return (
    <View style={styles.panel}>
      <View style={styles.panelHeading}><View><Text style={styles.title}>Friends & Messages</Text><Text style={styles.body}>Find anyone by @handle and message them directly. Friend requests are optional.</Text></View><Text style={styles.icon}>🫶</Text></View>
      <View style={styles.communityTabs}>
        <Pressable onPress={() => setCommunityTab('messages')} style={[styles.communityTab, styles.communityTabActive]}><Text style={[styles.communityTabText, styles.communityTabTextActive]}>Messages</Text></Pressable>
        <Pressable onPress={() => setCommunityTab('groups')} style={styles.communityTab}><Text style={styles.communityTabText}>Groups & calls</Text></Pressable>
      </View>
      <View style={styles.searchRow}><TextInput value={handle} onChangeText={(value) => { setHandle(value); setSearchResult(null); }} onSubmitEditing={findUser} returnKeyType="search" autoCapitalize="none" autoCorrect={false} placeholder="Find any @handle" placeholderTextColor="#89938A" style={styles.handleInput} /><Pressable onPress={findUser} disabled={busy || !handle.trim()} style={[styles.addButton, (busy || !handle.trim()) && styles.sendDisabled]}><Text style={styles.addText}>{busy ? '…' : 'Find'}</Text></Pressable></View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {directCall.callError ? <Text style={styles.error}>{directCall.callError}</Text> : null}
      {searchResult ? <View style={styles.searchResultCard}><View style={styles.personRow}><Avatar profile={searchResult} /><View style={{ flex: 1 }}><Text style={styles.personName}>{searchResult.display_name}</Text><Text style={styles.handle}>@{searchResult.handle}{searchResult.city ? ` · ${searchResult.city}` : ''}</Text></View></View><View style={styles.searchActions}><Pressable onPress={() => openSafety(searchResult)} style={styles.safetyButton}><Text style={styles.safetyButtonText}>Safety</Text></Pressable><Pressable onPress={() => { setError(''); setDraft(''); setChatFriend(searchResult); }} style={styles.messageButton}><Text style={styles.messageButtonText}>Message now</Text></Pressable><Pressable onPress={() => requestFriend(searchResult)} disabled={busy} style={[styles.addFriendButton, busy && styles.sendDisabled]}><Text style={styles.addFriendText}>Add friend</Text></Pressable></View></View> : null}
      {incoming.length ? <View style={styles.listSection}><Text style={styles.eyebrow}>FRIEND REQUESTS</Text>{incoming.map((request) => <View key={request.id} style={styles.personRow}><Avatar profile={request.sender} /><View style={{ flex: 1 }}><Text style={styles.personName}>{request.sender.display_name}</Text><Text style={styles.handle}>@{request.sender.handle}</Text></View><Pressable onPress={() => acceptRequest(request)} style={styles.accept}><Text style={styles.acceptText}>Accept</Text></Pressable></View>)}</View> : null}
      {conversations.length ? <View style={styles.listSection}><Text style={styles.eyebrow}>MESSAGES · {conversations.length}</Text>{conversations.map((thread) => { const preview = thread.latest.body || (thread.latest.attachment_name ? `📎 ${thread.latest.attachment_name}` : '📎 File attachment'); return <Pressable key={thread.profile.id} onPress={() => { setError(''); setDraft(''); setAttachment(null); setChatFriend(thread.profile); }} style={styles.inboxRow}><Avatar profile={thread.profile} /><View style={{ flex: 1 }}><Text style={styles.personName}>{thread.profile.display_name}</Text><Text numberOfLines={1} style={styles.inboxPreview}>{preview}</Text></View><View style={styles.inboxMeta}><Text style={styles.inboxTime}>{new Date(thread.latest.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>{thread.unread ? <View style={styles.unreadBadge}><Text style={styles.unreadText}>{thread.unread}</Text></View> : null}</View></Pressable>; })}</View> : null}
      <View style={styles.listSection}><Text style={styles.eyebrow}>YOUR RESCUE CIRCLE · {friends.length}</Text>
        {friends.length ? friends.map((friend) => <View key={friend.id} style={styles.personRow}><Avatar profile={friend} /><View style={{ flex: 1 }}><Text style={styles.personName}>{friend.display_name}</Text><Text style={styles.handle}>@{friend.handle}{friend.city ? ` · ${friend.city}` : ''}</Text></View><Pressable onPress={() => openSafety(friend)} style={styles.safetyButton}><Text style={styles.safetyButtonText}>Safety</Text></Pressable><Pressable onPress={() => { setError(''); setDraft(''); setChatFriend(friend); }} style={styles.messageButton}><Text style={styles.messageButtonText}>Message</Text></Pressable></View>) : <Text style={styles.emptyBody}>No friends added yet. Find anyone by @handle above and message them directly, or add them to your rescue circle.</Text>}
      </View>
      {blockedAccounts.length ? <View style={styles.listSection}><Text style={styles.eyebrow}>BLOCKED ACCOUNTS · {blockedAccounts.length}</Text>{blockedAccounts.map((account) => <View key={account.id} style={styles.personRow}><View style={styles.blockedIcon}><Text>⊘</Text></View><View style={{ flex: 1 }}><Text style={styles.personName}>{account.display_name}</Text><Text style={styles.handle}>{account.handle ? `@${account.handle}` : `Account ${account.id.slice(0, 8)}`}</Text></View><Pressable onPress={() => openSafety(account)} style={styles.unblockButton}><Text style={styles.unblockText}>Unblock</Text></Pressable></View>)}</View> : null}
      {!safetyReady ? <Text style={styles.error}>Run supabase/safety_privacy_migration.sql in Supabase before using chat or account safety controls.</Text> : null}
      <Text style={styles.privacy}>Messages are visible only to their sender and recipient unless either person blocks the other. Public rescue reports show an approximate area; exact pins are restricted to the reporter and active helpers.</Text>
      <CallOverlay incoming={directCall.incoming} call={directCall.call} localStream={directCall.localStream} remoteStream={directCall.remoteStream} callError={directCall.callError} mediaStarting={directCall.mediaStarting} onAccept={directCall.acceptCall} onDecline={directCall.declineCall} onHangup={directCall.endCall} muted={directCall.muted} cameraOff={directCall.cameraOff} onToggleMute={directCall.toggleMute} onToggleCamera={directCall.toggleCamera} />
      {safetyModal}
    </View>
  );
}

function Avatar({ profile }) {
  return <ProfileAvatar profile={profile} size={36} style={styles.avatar} />;
}

const styles = StyleSheet.create({
  panel: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 15, borderWidth: 1, borderColor: '#E5EAE2' }, searchResultCard: { borderWidth: 1, borderColor: '#E1E7DE', backgroundColor: '#FAFCF8', borderRadius: 14, padding: 9, marginTop: 11 }, searchActions: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 5 }, addFriendButton: { borderRadius: 9, borderWidth: 1, borderColor: '#DCE5D8', paddingHorizontal: 10, paddingVertical: 8, marginLeft: 7 }, addFriendText: { color: '#46634A', fontSize: 12, fontWeight: '800' },
  communityTabs: { flexDirection: 'row', alignSelf: 'flex-start', backgroundColor: '#F3F6F0', padding: 3, borderRadius: 13, gap: 3, marginTop: 10, marginBottom: 11 }, communityTab: { borderRadius: 10, paddingHorizontal: 11, paddingVertical: 7 }, communityTabActive: { backgroundColor: '#244F39' }, communityTabText: { color: '#647267', fontSize: 10, fontWeight: '800' }, communityTabTextActive: { color: '#FFFFFF' },
  chatPanel: { minHeight: 360, maxHeight: 560, backgroundColor: '#FFFFFF', borderRadius: 18, padding: 12, borderWidth: 1, borderColor: '#E5EAE2' },
  panelHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, icon: { fontSize: 28 }, title: { color: '#183D2D', fontSize: 16, fontWeight: '900' }, body: { color: '#738078', fontSize: 13, lineHeight: 16, marginTop: 4 },
  searchRow: { flexDirection: 'row', marginTop: 13 }, handleInput: { flex: 1, height: 42, borderRadius: 11, borderWidth: 1, borderColor: '#E1E7DE', paddingHorizontal: 11, backgroundColor: '#FBFCF9', color: '#24352B', fontSize: 12 }, addButton: { marginLeft: 7, paddingHorizontal: 11, borderRadius: 11, backgroundColor: '#183D2D', alignItems: 'center', justifyContent: 'center' }, addText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  listSection: { marginTop: 16 }, eyebrow: { color: '#7B917C', fontSize: 11, letterSpacing: 0.8, fontWeight: '900', marginBottom: 6 }, personRow: { minHeight: 53, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#F0F2EE', paddingVertical: 7 }, inboxRow: { minHeight: 55, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#F0F2EE', paddingVertical: 7 }, inboxPreview: { color: '#7C8980', fontSize: 11, marginTop: 4 }, inboxMeta: { alignItems: 'flex-end', justifyContent: 'center', minWidth: 42 }, inboxTime: { color: '#8A958C', fontSize: 9 }, unreadBadge: { minWidth: 18, height: 18, borderRadius: 9, backgroundColor: '#6F9B5D', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, marginTop: 5 }, unreadText: { color: '#FFFFFF', fontSize: 9, fontWeight: '900' }, avatar: { width: 36, height: 36, borderRadius: 18, marginRight: 9, backgroundColor: '#E7F0E2' }, avatarFallback: { alignItems: 'center', justifyContent: 'center' }, avatarText: { color: '#527B4F', fontSize: 14, fontWeight: '900' }, personName: { color: '#284332', fontSize: 12, fontWeight: '800' }, handle: { color: '#8A958C', fontSize: 12, marginTop: 3 },
  accept: { backgroundColor: '#EAF3E9', borderRadius: 9, paddingHorizontal: 10, paddingVertical: 7 }, acceptText: { color: '#385E39', fontSize: 12, fontWeight: '800' }, messageButton: { backgroundColor: '#183D2D', borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8 }, messageButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  emptyState: { backgroundColor: '#F4F8F1', borderRadius: 13, padding: 12, marginTop: 13 }, emptyTitle: { color: '#334E35', fontSize: 13, fontWeight: '900' }, emptyBody: { color: '#89938A', fontSize: 12, lineHeight: 15, paddingVertical: 9 }, privacy: { color: '#8C978E', fontSize: 11, lineHeight: 14, marginTop: 12 }, error: { color: '#9C4E36', backgroundColor: '#FFF0E9', borderRadius: 9, padding: 8, fontSize: 12, lineHeight: 15, marginTop: 8 },
  chatHeader: { minHeight: 47, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#EDF0EA', paddingBottom: 8 }, back: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', marginRight: 4 }, backText: { color: '#427041', fontSize: 30, lineHeight: 32 }, chatStatus: { color: '#718078', fontSize: 9, fontWeight: '900', letterSpacing: 0.7 }, callButton: { minWidth: 43, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: '#EAF3E9', marginRight: 4, paddingHorizontal: 5 }, callButtonText: { color: '#2E7347', fontSize: 10, fontWeight: '900' }, messageList: { minHeight: 210, maxHeight: 420 }, bubble: { alignSelf: 'flex-start', maxWidth: '83%', borderRadius: 15, padding: 9, marginBottom: 7 }, bubbleOwn: { alignSelf: 'flex-end', backgroundColor: '#244F39', borderBottomRightRadius: 5 }, bubbleFriend: { backgroundColor: '#EFF4EC', borderBottomLeftRadius: 5 }, bubbleText: { color: '#314434', fontSize: 13, lineHeight: 16 }, bubbleTextOwn: { color: '#FFFFFF' }, messageTime: { color: '#829080', fontSize: 11, textAlign: 'right', marginTop: 3 }, messageTimeOwn: { color: '#D3E4D1' }, attachmentLink: { marginTop: 4, borderRadius: 9, padding: 8, backgroundColor: 'rgba(255,255,255,0.55)' }, attachmentLinkText: { color: '#345741', fontSize: 11, fontWeight: '800' }, attachmentHint: { color: '#829080', fontSize: 9, marginTop: 2 },
  composerLabel: { color: '#7B917C', fontSize: 9, fontWeight: '900', letterSpacing: 0.8, marginTop: 7 }, pendingFile: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#EDF4E9', borderRadius: 9, paddingHorizontal: 8, paddingVertical: 5, marginTop: 6 }, pendingFileName: { color: '#345741', fontSize: 10, flex: 1 }, removeFile: { color: '#9C4E36', fontSize: 20, paddingHorizontal: 5 }, composer: { flexDirection: 'row', alignItems: 'flex-end', borderTopWidth: 1, borderTopColor: '#EDF0EA', paddingTop: 8 }, attach: { width: 36, height: 38, borderRadius: 12, backgroundColor: '#EFF4EC', alignItems: 'center', justifyContent: 'center', marginRight: 6 }, attachText: { color: '#416C47', fontWeight: '900', fontSize: 21 }, messageInput: { flex: 1, minHeight: 40, maxHeight: 82, borderRadius: 12, borderWidth: 1, borderColor: '#E1E7DE', paddingHorizontal: 10, paddingVertical: 9, color: '#26372C', fontSize: 13 }, send: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#183D2D', alignItems: 'center', justifyContent: 'center', marginLeft: 7 }, sendDisabled: { opacity: 0.45 }, sendText: { color: '#FFFFFF', fontWeight: '900', fontSize: 17 },
  safetyButton: { borderRadius: 9, borderWidth: 1, borderColor: '#E3C8B8', paddingHorizontal: 9, paddingVertical: 7, marginHorizontal: 5 }, safetyButtonText: { color: '#8C513D', fontSize: 10, fontWeight: '800' }, unblockButton: { borderRadius: 9, backgroundColor: '#EAF3E9', paddingHorizontal: 11, paddingVertical: 8 }, unblockText: { color: '#385E39', fontSize: 11, fontWeight: '800' }, blockedIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF0E9', marginRight: 9 },
  safetyOverlay: { flex: 1, justifyContent: 'center', padding: 18, backgroundColor: 'rgba(18,33,23,0.52)' }, safetyCard: { maxWidth: 520, width: '100%', alignSelf: 'center', borderRadius: 18, backgroundColor: '#FFFFFF', padding: 18, maxHeight: '92%' }, safetyTitle: { color: '#183D2D', fontSize: 19, fontWeight: '900' }, safetyIntro: { color: '#738078', fontSize: 12, marginTop: 4, marginBottom: 12 }, safetyLabel: { color: '#284332', fontSize: 12, fontWeight: '900', marginTop: 8, marginBottom: 7 }, reasonGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, reasonChip: { borderRadius: 15, paddingVertical: 7, paddingHorizontal: 10, backgroundColor: '#F1F4EE' }, reasonChipActive: { backgroundColor: '#244F39' }, reasonText: { color: '#556459', fontSize: 11, fontWeight: '700' }, reasonTextActive: { color: '#FFFFFF' }, safetyDetails: { minHeight: 66, maxHeight: 100, marginTop: 9, borderWidth: 1, borderColor: '#E1E7DE', borderRadius: 10, padding: 10, color: '#26372C', fontSize: 12 }, safetyPrimary: { marginTop: 11, borderRadius: 10, backgroundColor: '#244F39', padding: 11, alignItems: 'center' }, safetyPrimaryText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' }, safetyFootnote: { color: '#829080', fontSize: 10, lineHeight: 14, marginTop: 6 }, safetyBlock: { marginTop: 12, borderWidth: 1, borderColor: '#E7C8B8', borderRadius: 10, padding: 10, alignItems: 'center' }, safetyBlockText: { color: '#8C513D', fontSize: 12, fontWeight: '900' }, safetyClose: { alignSelf: 'flex-end', paddingVertical: 10, paddingHorizontal: 12, marginTop: 4 }, safetyCloseText: { color: '#456A47', fontSize: 12, fontWeight: '900' },
});
