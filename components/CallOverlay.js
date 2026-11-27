import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import CallMedia from './CallMedia';

export default function CallOverlay({ incoming, call, localStream, remoteStream, callError, mediaStarting, onAccept, onDecline, onHangup, muted, cameraOff, onToggleMute, onToggleCamera }) {
  const current = call || incoming;
  if (!current) return null;
  const session = current.session || current;
  const isIncoming = !!incoming && !call;
  const isRinging = session.status === 'ringing';
  const remoteName = current.profile?.display_name || current.remoteProfile?.display_name || 'EcoGuardian member';
  const mediaType = session.media_type || 'audio';
  return (
    <Modal visible transparent animationType="fade" onRequestClose={isIncoming ? onDecline : onHangup}>
      <View style={styles.overlay}><View style={styles.card}>
        <Text style={styles.eyebrow}>{isIncoming ? `INCOMING ${mediaType.toUpperCase()} CALL` : isRinging ? 'CALLING' : mediaType === 'video' ? 'VIDEO CALL' : 'VOICE CALL'}</Text>
        <Text style={styles.name}>{remoteName}</Text>
        {callError ? <Text style={styles.error}>{callError}</Text> : null}
        {isIncoming || isRinging ? <Text style={styles.status}>{isIncoming ? 'Wants to connect with you' : 'Waiting for them to answer…'}</Text> : mediaStarting || !localStream ? <Text style={styles.status}>Connecting your microphone{mediaType === 'video' ? ' and camera' : ''}…</Text> : <CallMedia localStream={localStream} remoteStream={remoteStream} mediaType={mediaType} remoteName={remoteName} cameraOff={cameraOff} />}
        {isIncoming ? <View style={styles.controls}><Pressable onPress={onDecline} style={[styles.control, styles.end]}><Text style={styles.controlText}>Decline</Text></Pressable><Pressable onPress={onAccept} style={[styles.control, styles.accept]}><Text style={styles.controlText}>Answer</Text></Pressable></View> : !isRinging ? <View style={styles.controls}>
          <Pressable onPress={onToggleMute} style={[styles.control, styles.neutral]}><Text style={styles.controlText}>{muted ? 'Unmute' : 'Mute'}</Text></Pressable>
          {mediaType === 'video' ? <Pressable onPress={onToggleCamera} style={[styles.control, styles.neutral]}><Text style={styles.controlText}>{cameraOff ? 'Camera on' : 'Camera off'}</Text></Pressable> : null}
          <Pressable onPress={onHangup} style={[styles.control, styles.end]}><Text style={styles.controlText}>End call</Text></Pressable>
        </View> : <Pressable onPress={onHangup} style={[styles.control, styles.end, { alignSelf: 'center' }]}><Text style={styles.controlText}>Cancel</Text></Pressable>}
      </View></View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 18, backgroundColor: 'rgba(13,25,17,0.78)' },
  card: { width: '100%', maxWidth: 520, minHeight: 260, maxHeight: '90%', borderRadius: 22, backgroundColor: '#FFFFFF', padding: 18, alignItems: 'stretch' },
  eyebrow: { color: '#6D8C69', fontSize: 10, fontWeight: '900', letterSpacing: 1, textAlign: 'center' },
  name: { color: '#183D2D', fontSize: 21, fontWeight: '900', textAlign: 'center', marginTop: 5 },
  status: { color: '#718078', fontSize: 13, textAlign: 'center', marginTop: 12, marginBottom: 22 },
  error: { color: '#9C392F', backgroundColor: '#FFF0E9', borderRadius: 12, padding: 11, fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 12 },
  controls: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  control: { borderRadius: 12, paddingHorizontal: 16, paddingVertical: 11, minWidth: 76, alignItems: 'center' },
  neutral: { backgroundColor: '#EAF1E8' }, accept: { backgroundColor: '#2E7347' }, end: { backgroundColor: '#A63833' },
  controlText: { color: '#FFFFFF', fontWeight: '900', fontSize: 12 },
});
