import { useCallback, useEffect, useRef, useState } from 'react';
import { createPeerConnection, getCallMedia, isCallSupported, makeIceCandidate, makeSessionDescription } from './webrtcAdapter';

function explain(error) {
  if (error?.code === '42P01' || error?.code === 'PGRST205') return 'Run supabase/groups_meetings_migration.sql before joining group calls.';
  if (error?.name === 'NotAllowedError' || error?.name === 'PermissionDeniedError') return 'EcoGuardian needs camera and microphone permission. Allow both in your device settings, then rejoin.';
  if (error?.name === 'NotFoundError' || error?.name === 'DevicesNotFoundError') return 'No camera or microphone was found. Connect a device and try again.';
  if (error?.name === 'NotReadableError' || error?.name === 'TrackStartError') return 'Your camera or microphone is being used by another app. Close that app and rejoin.';
  return error?.message || 'The group call could not connect. Check the connection and try again.';
}

export default function useGroupMeetingCall({ supabase, user, meeting, mediaType = 'video' }) {
  const [participants, setParticipants] = useState([]);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStreams, setRemoteStreams] = useState({});
  const [connectionStates, setConnectionStates] = useState({});
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const peers = useRef(new Map());
  const queues = useRef(new Map());
  const seen = useRef(new Set());
  const signalQueue = useRef(Promise.resolve());
  const streamRef = useRef(null);
  const stopped = useRef(false);

  const sendSignal = useCallback(async (recipientId, signalType, payload = {}) => {
    if (!meeting || !user) return;
    const { error: sendError } = await supabase.from('meeting_signals').insert({
      meeting_id: meeting.id,
      sender_id: user.id,
      recipient_id: recipientId,
      signal_type: signalType,
      payload,
    });
    if (sendError) throw sendError;
  }, [meeting?.id, supabase, user?.id]);

  const closePeer = useCallback((peerId) => {
    const peer = peers.current.get(peerId);
    try { peer?.close?.(); } catch { /* The connection may already be closed. */ }
    peers.current.delete(peerId);
    setConnectionStates((current) => { const next = { ...current }; delete next[peerId]; return next; });
    setRemoteStreams((current) => { const next = { ...current }; delete next[peerId]; return next; });
  }, []);

  const createPeer = useCallback((peerId, localMedia) => {
    const existing = peers.current.get(peerId);
    if (existing) return existing;
    const peer = createPeerConnection();
    peers.current.set(peerId, peer);
    setConnectionStates((current) => ({ ...current, [peerId]: 'connecting' }));
    localMedia?.getTracks?.().forEach((track) => peer.addTrack(track, localMedia));
    peer.ontrack = (event) => {
      const remote = event.streams?.[0];
      if (remote) setRemoteStreams((current) => ({ ...current, [peerId]: remote }));
    };
    peer.onicecandidate = (event) => {
      if (event.candidate && !stopped.current) {
        sendSignal(peerId, 'ice', event.candidate.toJSON?.() || event.candidate).catch((e) => setError(explain(e)));
      }
    };
    peer.onconnectionstatechange = () => {
      const nextState = peer.connectionState || 'connecting';
      setConnectionStates((current) => ({ ...current, [peerId]: nextState === 'disconnected' ? 'reconnecting' : nextState }));
      if (nextState === 'failed') setError('Could not reach another device. Check both internet connections and rejoin; some networks block direct calls and need a call relay.');
    };
    return peer;
  }, [sendSignal]);

  const flushIce = useCallback(async (peerId, peer) => {
    const queued = queues.current.get(peerId) || [];
    queues.current.delete(peerId);
    for (const candidate of queued) await peer.addIceCandidate(makeIceCandidate(candidate));
  }, []);

  const handleSignal = useCallback(async (signal) => {
    if (!signal?.id || seen.current.has(signal.id) || signal.meeting_id !== meeting?.id) return;
    seen.current.add(signal.id);
    if (seen.current.size > 600) seen.current.clear();
    const peerId = signal.sender_id;
    if (signal.signal_type === 'leave') { closePeer(peerId); return; }
    try {
      let peer = peers.current.get(peerId);
      if (signal.signal_type === 'offer') {
        peer = createPeer(peerId, streamRef.current);
        await peer.setRemoteDescription(makeSessionDescription(signal.payload?.description || signal.payload));
        await flushIce(peerId, peer);
        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);
        await sendSignal(peerId, 'answer', { description: peer.localDescription });
      } else if (signal.signal_type === 'answer' && peer) {
        await peer.setRemoteDescription(makeSessionDescription(signal.payload?.description || signal.payload));
        await flushIce(peerId, peer);
      } else if (signal.signal_type === 'ice') {
        if (peer?.remoteDescription) await peer.addIceCandidate(makeIceCandidate(signal.payload));
        else queues.current.set(peerId, [...(queues.current.get(peerId) || []), signal.payload]);
      }
    } catch (e) { setError(explain(e)); }
  }, [closePeer, createPeer, flushIce, meeting?.id, sendSignal]);

  const queueSignal = useCallback((signal) => {
    signalQueue.current = signalQueue.current
      .then(() => handleSignal(signal))
      .catch((e) => setError(explain(e)));
    return signalQueue.current;
  }, [handleSignal]);

  useEffect(() => {
    if (!supabase || !user?.id || !meeting?.id || meeting.status !== 'live') return undefined;
    let disposed = false;
    let channel;
    stopped.current = false;
    setError('');
    setStarting(true);
    setRemoteStreams({});
    setConnectionStates({});

    const loadParticipants = async () => {
      const { data, error: rosterError } = await supabase.from('meeting_participants')
        .select('user_id,response')
        .eq('meeting_id', meeting.id).eq('response', 'accepted');
      if (rosterError) throw rosterError;
      const ids = (data || []).map((row) => row.user_id).filter((id) => id !== user.id);
      const { data: profiles, error: profileError } = ids.length
        ? await supabase.from('profiles').select('id,handle,display_name,avatar_url,avatar_config').in('id', ids)
        : { data: [], error: null };
      if (profileError) throw profileError;
      if (!disposed) setParticipants(profiles || []);
    };
    let localMedia;
    const setup = async () => {
      if (!isCallSupported()) throw new Error('Install the latest EcoGuardian build to use group calls.');
      localMedia = await getCallMedia(mediaType);
      if (disposed) { localMedia.getTracks?.().forEach((track) => track.stop?.()); return; }
      streamRef.current = localMedia;
      setLocalStream(localMedia);
      setMuted(false);
      setCameraOff(false);
      await loadParticipants();
      channel = supabase.channel(`group-call-${meeting.id}-${user.id}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'meeting_signals', filter: `recipient_id=eq.${user.id}` }, ({ new: row }) => {
          if (row?.meeting_id === meeting.id) queueSignal(row);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'meeting_participants', filter: `meeting_id=eq.${meeting.id}` }, () => { loadParticipants().catch((e) => setError(explain(e))); })
        .subscribe(async (status) => {
          if (status !== 'SUBSCRIBED') return;
          const { data: pending, error: pendingError } = await supabase.from('meeting_signals').select('*')
            .eq('meeting_id', meeting.id).eq('recipient_id', user.id).order('created_at', { ascending: true }).limit(100);
          if (!pendingError) for (const signal of pending || []) await queueSignal(signal);
        });
      await loadParticipants();
      if (!disposed) setStarting(false);
      return channel;
    };

    setup().catch((e) => { if (!disposed) { setError(explain(e)); setStarting(false); } });
    return () => {
      disposed = true;
      stopped.current = true;
      if (channel) supabase.removeChannel(channel);
      for (const peerId of peers.current.keys()) {
        sendSignal(peerId, 'leave', {}).catch(() => {});
        closePeer(peerId);
      }
      streamRef.current?.getTracks?.().forEach((track) => track.stop?.());
      streamRef.current = null;
      setLocalStream(null);
      setStarting(false);
      queues.current.clear();
    };
  }, [closePeer, handleSignal, queueSignal, meeting?.id, meeting?.status, mediaType, sendSignal, supabase, user?.id]);

  useEffect(() => {
    if (!localStream || !meeting || meeting.status !== 'live' || !user?.id) return;
    const connectPeers = async () => {
      for (const profile of participants) {
        if (!profile?.id || peers.current.has(profile.id) || user.id.localeCompare(profile.id) >= 0) continue;
        try {
          const peer = createPeer(profile.id, localStream);
          const offer = await peer.createOffer();
          await peer.setLocalDescription(offer);
          await sendSignal(profile.id, 'offer', { description: peer.localDescription });
        } catch (e) { setError(explain(e)); }
      }
    };
    connectPeers();
  }, [createPeer, localStream, meeting, participants, sendSignal, user?.id]);

  const toggleMute = useCallback(() => {
    const tracks = streamRef.current?.getAudioTracks?.() || [];
    if (!tracks.some((track) => track && track.readyState !== 'ended')) return setError('Your microphone is not connected. Leave and rejoin to request microphone access.');
    const next = !muted;
    tracks.forEach((track) => { track.enabled = !next; });
    setMuted(next);
  }, [muted]);
  const toggleCamera = useCallback(() => {
    const tracks = streamRef.current?.getVideoTracks?.() || [];
    if (!tracks.some((track) => track && track.readyState !== 'ended')) return setError('Your camera is not connected. Leave and rejoin, then allow camera access.');
    const next = !cameraOff;
    tracks.forEach((track) => { track.enabled = !next; });
    setCameraOff(next);
  }, [cameraOff]);

  const peerStates = Object.values(connectionStates);
  const connectionState = starting ? 'connecting'
    : peerStates.includes('connected') ? 'connected'
      : peerStates.includes('failed') ? 'failed'
        : peerStates.some((state) => ['new', 'connecting', 'reconnecting'].includes(state)) ? 'connecting'
          : 'waiting';

  return { participants, localStream, remoteStreams, error, starting, muted, cameraOff, connectionState, toggleMute, toggleCamera };
}
