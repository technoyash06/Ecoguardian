import { useCallback, useEffect, useRef, useState } from 'react';
import { createPeerConnection, getCallMedia, isCallSupported, makeIceCandidate, makeSessionDescription } from './webrtcAdapter';
import { resolveProfileAvatar } from '../lib/profileAvatars';

const TERMINAL_CALL_STATES = new Set(['declined', 'ended', 'missed', 'cancelled']);

function signalError(error) {
  if (error?.code === '42P01' || error?.code === 'PGRST205') return 'Calls need the Supabase calling setup. Run supabase/calling_migration.sql in the SQL Editor first.';
  if (error?.name === 'NotAllowedError' || error?.name === 'PermissionDeniedError') return 'Allow EcoGuardian to use your camera and microphone in device settings, then try again.';
  if (error?.name === 'NotFoundError' || error?.name === 'DevicesNotFoundError') return 'No camera or microphone was found. Connect a device and try again.';
  if (error?.name === 'NotReadableError' || error?.name === 'TrackStartError') return 'Your camera or microphone is being used by another app. Close it and try again.';
  return error?.message || 'Could not connect the call. Check your connection and try again.';
}

export default function useDirectCall({ supabase, user, onNotice }) {
  const [call, setCall] = useState(null);
  const [incoming, setIncoming] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [callError, setCallError] = useState('');
  const [mediaStarting, setMediaStarting] = useState(false);
  const [connectionState, setConnectionState] = useState('idle');
  const callRef = useRef(null);
  const incomingRef = useRef(null);
  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  const pendingIceRef = useRef(new Map());
  const pendingOffersRef = useRef(new Map());
  const handledSignalsRef = useRef(new Set());
  const signalQueueRef = useRef(Promise.resolve());
  const stoppingRef = useRef(false);

  useEffect(() => { callRef.current = call; }, [call]);
  useEffect(() => { incomingRef.current = incoming; }, [incoming]);

  const stopPeer = useCallback(() => {
    stoppingRef.current = true;
    try { peerRef.current?.close?.(); } catch { /* A closed peer may throw on some Android versions. */ }
    peerRef.current = null;
    localStreamRef.current?.getTracks?.().forEach((track) => track.stop?.());
    localStreamRef.current = null;
    setLocalStream(null);
    setRemoteStream(null);
    setMuted(false);
    setCameraOff(false);
    setConnectionState('idle');
    setTimeout(() => { stoppingRef.current = false; }, 0);
  }, []);

  const setActiveCall = useCallback((next) => {
    callRef.current = next;
    setCall(next);
  }, []);

  const setIncomingCall = useCallback((next) => {
    incomingRef.current = next;
    setIncoming(next);
  }, []);

  const sendSignal = useCallback(async (session, signalType, payload) => {
    const recipientId = session.caller_id === user.id ? session.recipient_id : session.caller_id;
    const { error } = await supabase.from('call_signals').insert({
      call_id: session.id,
      sender_id: user.id,
      recipient_id: recipientId,
      signal_type: signalType,
      payload: payload || {},
    });
    if (error) throw error;
  }, [supabase, user?.id]);

  const setRemoteDescription = useCallback(async (peer, description) => {
    await peer.setRemoteDescription(makeSessionDescription(description));
    const queued = pendingIceRef.current.get(callRef.current?.session?.id) || [];
    pendingIceRef.current.delete(callRef.current?.session?.id);
    for (const candidate of queued) await peer.addIceCandidate(makeIceCandidate(candidate));
  }, []);

  const createPeer = useCallback(async (session, mediaType) => {
    setConnectionState('connecting');
    const stream = await getCallMedia(mediaType);
    const peer = createPeerConnection();
    localStreamRef.current = stream;
    peerRef.current = peer;
    setLocalStream(stream);
    stream.getTracks().forEach((track) => peer.addTrack(track, stream));
    peer.ontrack = (event) => {
      const incomingStream = event.streams?.[0];
      if (incomingStream) setRemoteStream(incomingStream);
    };
    peer.onicecandidate = (event) => {
      if (!event.candidate || stoppingRef.current) return;
      sendSignal(session, 'ice', event.candidate.toJSON?.() || event.candidate).catch((error) => setCallError(signalError(error)));
    };
    peer.onconnectionstatechange = () => {
      const nextState = peer.connectionState || 'connecting';
      setConnectionState(nextState === 'disconnected' ? 'reconnecting' : nextState);
      if (nextState === 'failed') setCallError('The call could not reach the other device. Try again on a different network.');
    };
    return peer;
  }, [sendSignal]);

  const finishLocally = useCallback((notice) => {
    stopPeer();
    setActiveCall(null);
    setIncomingCall(null);
    pendingIceRef.current.clear();
    if (notice) onNotice?.(notice);
  }, [onNotice, setActiveCall, setIncomingCall, stopPeer]);

  const updateCallStatus = useCallback(async (sessionId, status) => {
    const values = { status };
    if (status === 'accepted') values.answered_at = new Date().toISOString();
    if (TERMINAL_CALL_STATES.has(status)) values.ended_at = new Date().toISOString();
    const { error } = await supabase.from('call_sessions').update(values).eq('id', sessionId);
    if (error) throw error;
  }, [supabase]);

  const handleSignal = useCallback(async (signal) => {
    if (!signal?.id || handledSignalsRef.current.has(signal.id)) return;
    handledSignalsRef.current.add(signal.id);
    if (handledSignalsRef.current.size > 400) handledSignalsRef.current.clear();
    const currentCall = callRef.current;
    const currentIncoming = incomingRef.current;
    if (signal.signal_type === 'offer') {
      pendingOffersRef.current.set(signal.call_id, signal.payload?.description || signal.payload);
      return;
    }
    if (signal.signal_type === 'answer' && currentCall?.session?.id === signal.call_id && peerRef.current) {
      await setRemoteDescription(peerRef.current, signal.payload?.description || signal.payload);
      return;
    }
    if (signal.signal_type === 'ice') {
      const candidate = signal.payload;
      if (peerRef.current?.remoteDescription) await peerRef.current.addIceCandidate(makeIceCandidate(candidate));
      else {
        const queue = pendingIceRef.current.get(signal.call_id) || [];
        queue.push(candidate);
        pendingIceRef.current.set(signal.call_id, queue);
      }
    }
    if (signal.signal_type === 'hangup' && (currentCall?.session?.id === signal.call_id || currentIncoming?.session?.id === signal.call_id)) {
      finishLocally('The other person ended the call.');
    }
  }, [finishLocally, setRemoteDescription]);

  const queueSignal = useCallback((signal) => {
    signalQueueRef.current = signalQueueRef.current
      .then(() => handleSignal(signal))
      .catch((error) => setCallError(signalError(error)));
    return signalQueueRef.current;
  }, [handleSignal]);

  const handleSession = useCallback(async (session) => {
    if (!session?.id || ![session.caller_id, session.recipient_id].includes(user?.id)) return;
    const existingCall = callRef.current;
    const existingIncoming = incomingRef.current;
    if (existingCall?.session?.id === session.id) {
      if (TERMINAL_CALL_STATES.has(session.status)) finishLocally(session.status === 'declined' ? 'Call declined.' : 'Call ended.');
      else setActiveCall({ ...existingCall, session });
      return;
    }
    if (session.recipient_id === user.id && session.status === 'ringing' && !existingCall && (!existingIncoming || existingIncoming.session.id === session.id)) {
      const age = Date.now() - new Date(session.created_at).getTime();
      if (age > 90_000) {
        updateCallStatus(session.id, 'missed').catch(() => {});
        return;
      }
      const { data: profile, error } = await supabase.from('profiles')
        .select('id,handle,display_name,avatar_url,avatar_config,city').eq('id', session.caller_id).maybeSingle();
      if (error || !profile) return;
      const resolved = await resolveProfileAvatar(supabase, profile);
      setIncomingCall({ session, profile: resolved });
      const pendingOffer = pendingOffersRef.current.get(session.id);
      if (pendingOffer) pendingOffersRef.current.set(session.id, pendingOffer);
      return;
    }
    if (existingIncoming?.session?.id === session.id && TERMINAL_CALL_STATES.has(session.status)) {
      finishLocally(session.status === 'cancelled' ? 'Missed call.' : 'Call ended.');
    }
  }, [finishLocally, setActiveCall, setIncomingCall, supabase, updateCallStatus, user?.id]);

  useEffect(() => {
    if (!supabase || !user?.id) return undefined;
    const channel = supabase.channel(`calls-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'call_sessions' }, ({ new: row }) => {
        if (row) handleSession(row).catch((error) => setCallError(signalError(error)));
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'call_signals', filter: `recipient_id=eq.${user.id}` }, ({ new: row }) => {
        if (row) queueSignal(row);
      })
      .subscribe();

    (async () => {
      const { data, error } = await supabase.from('call_sessions').select('*')
        .eq('recipient_id', user.id).eq('status', 'ringing').order('created_at', { ascending: false }).limit(1);
      if (!error && data?.[0]) await handleSession(data[0]);
    })().catch((error) => setCallError(signalError(error)));

    return () => { supabase.removeChannel(channel); };
  }, [supabase, user?.id, handleSession, queueSignal]);

  const startCall = useCallback(async (profile, mediaType) => {
    if (!supabase || !user || !profile) return;
    setCallError('');
    if (!isCallSupported()) return setCallError('Calls are not available in this app build. Install the latest EcoGuardian build with call support.');
    if (callRef.current || incomingRef.current) return setCallError('Finish the current call before starting another one.');
    setMediaStarting(true);
    setConnectionState('connecting');
    let session;
    try {
      const { data, error } = await supabase.from('call_sessions').insert({
        caller_id: user.id, recipient_id: profile.id, media_type: mediaType, status: 'ringing',
      }).select('*').single();
      if (error) throw error;
      session = data;
      setActiveCall({ session, remoteProfile: profile, outgoing: true });
      const peer = await createPeer(session, mediaType);
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      await sendSignal(session, 'offer', { description: peer.localDescription });
      setMediaStarting(false);
    } catch (error) {
      setMediaStarting(false);
      if (session?.id) updateCallStatus(session.id, 'cancelled').catch(() => {});
      finishLocally();
      setCallError(signalError(error));
    }
  }, [createPeer, finishLocally, sendSignal, setActiveCall, supabase, updateCallStatus, user]);

  const acceptCall = useCallback(async () => {
    const request = incomingRef.current;
    if (!request || !isCallSupported()) return setCallError('Calls need the latest EcoGuardian build.');
    setCallError('');
    setMediaStarting(true);
    setConnectionState('connecting');
    const { session, profile } = request;
    try {
      const { data: offerSignal, error: offerError } = await supabase.from('call_signals').select('payload')
        .eq('call_id', session.id).eq('signal_type', 'offer').order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (offerError || !offerSignal) throw offerError || new Error('The caller disconnected. Ask them to call again.');
      const description = offerSignal.payload?.description || offerSignal.payload;
      const peer = await createPeer(session, session.media_type);
      setActiveCall({ session, remoteProfile: profile, outgoing: false });
      setIncomingCall(null);
      await peer.setRemoteDescription(makeSessionDescription(description));
      const queued = pendingIceRef.current.get(session.id) || [];
      pendingIceRef.current.delete(session.id);
      for (const candidate of queued) await peer.addIceCandidate(makeIceCandidate(candidate));
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      await sendSignal(session, 'answer', { description: peer.localDescription });
      await updateCallStatus(session.id, 'accepted');
      setActiveCall({ session: { ...session, status: 'accepted' }, remoteProfile: profile, outgoing: false });
      setMediaStarting(false);
    } catch (error) {
      setMediaStarting(false);
      setCallError(signalError(error));
      try { await updateCallStatus(session.id, 'declined'); } catch { /* The caller may already have cancelled. */ }
      finishLocally();
    }
  }, [createPeer, finishLocally, sendSignal, setActiveCall, setIncomingCall, supabase, updateCallStatus]);

  const declineCall = useCallback(async () => {
    const request = incomingRef.current;
    if (!request) return;
    try { await updateCallStatus(request.session.id, 'declined'); }
    catch (error) { setCallError(signalError(error)); }
    finishLocally();
  }, [finishLocally, updateCallStatus]);

  const endCall = useCallback(async () => {
    const current = callRef.current;
    if (!current) return;
    try {
      await sendSignal(current.session, 'hangup', {});
      await updateCallStatus(current.session.id, current.session.status === 'ringing' ? 'cancelled' : 'ended');
    } catch (error) { setCallError(signalError(error)); }
    finishLocally();
  }, [finishLocally, sendSignal, updateCallStatus]);

  const toggleMute = useCallback(() => {
    const tracks = localStreamRef.current?.getAudioTracks?.() || [];
    if (!tracks.some((track) => track && track.readyState !== 'ended')) return setCallError('Your microphone is not connected. End the call and allow microphone access when you rejoin.');
    const next = !muted;
    tracks.forEach((track) => { track.enabled = !next; });
    setMuted(next);
  }, [muted]);

  const toggleCamera = useCallback(() => {
    const tracks = localStreamRef.current?.getVideoTracks?.() || [];
    if (!tracks.some((track) => track && track.readyState !== 'ended')) return setCallError('Your camera is not connected. Start a video call and allow camera access.');
    const next = !cameraOff;
    tracks.forEach((track) => { track.enabled = !next; });
    setCameraOff(next);
  }, [cameraOff]);

  return { call, incoming, localStream, remoteStream, muted, cameraOff, callError, mediaStarting, connectionState, clearCallError: () => setCallError(''), startCall, acceptCall, declineCall, endCall, toggleMute, toggleCamera };
}
