import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import CallMedia from './CallMedia';

export default function CallOverlay({ incoming, call, localStream, remoteStream, callError, mediaStarting, connectionState = 'idle', onAccept, onDecline, onHangup, muted, cameraOff, onToggleMute, onToggleCamera }) {
  const current = call || incoming;
  if (!current) return null;
  const session = current.session || current;
  const isIncoming = !!incoming && !call;
  const isRinging = session.status === 'ringing';
  const remoteName = current.profile?.display_name || current.remoteProfile?.display_name || 'EcoGuardian member';
  const mediaType = session.media_type || 'audio';
  const connectionLabel = callError ? 'Needs attention' : isIncoming ? 'Incoming call' : isRinging ? 'Waiting for answer' : mediaStarting && !localStream ? 'Starting microphone and camera…' : connectionState === 'connected' ? 'Connected' : connectionState === 'reconnecting' ? 'Reconnecting…' : connectionState === 'failed' ? 'Connection failed' : 'Connecting…';
  const microphoneLabel = !localStream ? (isIncoming ? 'Mic waits for answer' : 'Mic starting') : muted ? 'Mic muted' : 'Mic on';
  const cameraLabel = mediaType !== 'video' ? null : !localStream ? (isIncoming ? 'Camera waits for answer' : 'Camera starting') : cameraOff ? 'Camera off' : 'Camera on';
  return (
    <Modal visible transparent animationType="fade" onRequestClose={isIncoming ? onDecline : onHangup}>
      <View style={styles.overlay}><View style={styles.card}>
        <Text style={styles.eyebrow}>{isIncoming ? `INCOMING ${mediaType.toUpperCase()} CALL` : isRinging ? 'CALLING' : mediaType === 'video' ? 'VIDEO CALL' : 'VOICE CALL'}</Text>
        <Text style={styles.name}>{remoteName}</Text>
        {callError ? <Text style={styles.error}>{callError}</Text> : null}
        <View style={styles.statusPanel}><Text style={styles.connectionStatus}>●  {connectionLabel}</Text><View style={styles.deviceStatusRow}><Text style={styles.deviceStatus}>🎙 {microphoneLabel}</Text>{cameraLabel ? <Text style={styles.deviceStatus}>▣ {cameraLabel}</Text> : null}</View></View>
        {localStream ? <CallMedia localStream={localStream} remoteStream={remoteStream} mediaType={mediaType} remoteName={remoteName} cameraOff={cameraOff} /> : <Text style={styles.status}>{isIncoming ? 'Answer to allow microphone and camera access.' : mediaStarting ? 'Allow access in the device prompt if it appears.' : 'Waiting for call media…'}</Text>}
        {isIncoming ? <View style={styles.controls}><Pressable onPress={onDecline} style={[styles.control, styles.end]}><Text style={styles.controlText}>Decline</Text></Pressable><Pressable onPress={onAccept} style={[styles.control, styles.accept]}><Text style={styles.controlText}>Answer</Text></Pressable></View> : !isRinging ? <View style={styles.controls}>
          <Pressable onPress={onToggleMute} style={[styles.control, styles.neutral]}><Text style={[styles.controlText, styles.neutralText]}>{muted ? 'Unmute mic' : 'Mute mic'}</Text></Pressable>
          {mediaType === 'video' ? <Pressable onPress={onToggleCamera} style={[styles.control, styles.neutral]}><Text style={[styles.controlText, styles.neutralText]}>{cameraOff ? 'Camera on' : 'Camera off'}</Text></Pressable> : null}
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
  statusPanel: { marginTop: 12, marginBottom: 10, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12, backgroundColor: '#F1F6EF' },
  connectionStatus: { color: '#244B33', fontSize: 12, fontWeight: '900', textAlign: 'center' },
  deviceStatusRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 6 },
  deviceStatus: { color: '#58675A', fontSize: 10, fontWeight: '800' },
  status: { color: '#718078', fontSize: 13, textAlign: 'center', marginTop: 12, marginBottom: 22 },
  error: { color: '#9C392F', backgroundColor: '#FFF0E9', borderRadius: 12, padding: 11, fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 12 },
  controls: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  control: { borderRadius: 12, paddingHorizontal: 16, paddingVertical: 11, minWidth: 76, alignItems: 'center' },
  neutral: { backgroundColor: '#EAF1E8' }, accept: { backgroundColor: '#2E7347' }, end: { backgroundColor: '#A63833' },
  neutralText: { color: '#183D2D' },
  controlText: { color: '#FFFFFF', fontWeight: '900', fontSize: 12 },
});
