import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { RTCView } from 'react-native-webrtc';
import { streamUrl } from './webrtcAdapter';

export default function GroupCallStage({ localStream, remoteStreams, participants, mediaType, starting, connectionState = 'waiting', muted, cameraOff, onToggleMute, onToggleCamera, onHangup }) {
  return <View style={styles.wrap}>
    <ScrollView contentContainerStyle={styles.grid}>
      {participants.map((person) => <View key={person.id} style={styles.tile}>
        {remoteStreams[person.id] && mediaType === 'video' ? <RTCView streamURL={streamUrl(remoteStreams[person.id])} objectFit="cover" style={styles.video} /> : <Text style={styles.name}>{person.display_name || `@${person.handle}`}</Text>}
        <Text style={styles.label}>{person.display_name || `@${person.handle}`}</Text>
      </View>)}
      <View style={[styles.tile, styles.selfTile]}>
        {localStream && mediaType === 'video' && !cameraOff ? <RTCView streamURL={streamUrl(localStream)} objectFit="cover" mirror style={styles.video} /> : <Text style={styles.name}>You</Text>}
        <Text style={styles.label}>You{muted ? ' · mic off' : ''}{cameraOff && mediaType === 'video' ? ' · camera off' : ''}</Text>
      </View>
    </ScrollView>
    <Text style={styles.status}>●  {starting ? `Starting microphone${mediaType === 'video' ? ' and camera' : ''}…` : connectionState === 'connected' ? 'Connected' : connectionState === 'failed' ? 'Connection failed · check the error above' : connectionState === 'connecting' ? 'Connecting to participants…' : 'Waiting for other participants'}  ·  Mic {localStream ? muted ? 'off' : 'on' : 'starting'}{mediaType === 'video' ? `  ·  Camera ${localStream ? cameraOff ? 'off' : 'on' : 'starting'}` : ''}</Text>
    <View style={styles.controls}>
      <Pressable onPress={onToggleMute} style={styles.control}><Text style={styles.controlText}>{muted ? 'Turn mic on' : 'Mute mic'}</Text></Pressable>
      {mediaType === 'video' ? <Pressable onPress={onToggleCamera} style={styles.control}><Text style={styles.controlText}>{cameraOff ? 'Turn camera on' : 'Turn camera off'}</Text></Pressable> : null}
      <Pressable onPress={onHangup} style={[styles.control, styles.end]}><Text style={styles.controlText}>Leave meeting</Text></Pressable>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  wrap: { flex: 1, minHeight: 260, backgroundColor: '#112118', borderRadius: 16, padding: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, paddingBottom: 8 },
  tile: { width: '47%', minHeight: 130, borderRadius: 12, overflow: 'hidden', backgroundColor: '#294432', alignItems: 'center', justifyContent: 'center' },
  selfTile: { borderWidth: 1, borderColor: '#91BC79' }, video: { width: '100%', height: 150 },
  name: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', padding: 8 }, label: { color: '#FFFFFF', fontSize: 10, fontWeight: '700', position: 'absolute', left: 7, bottom: 6, textShadowColor: '#000000', textShadowRadius: 4 },
  controls: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, paddingVertical: 5 },
  status: { color: '#D8E9D2', fontSize: 11, textAlign: 'center', paddingVertical: 5 },
  control: { backgroundColor: '#355C43', borderRadius: 10, paddingVertical: 10, paddingHorizontal: 13 }, end: { backgroundColor: '#A63833' }, controlText: { color: '#FFFFFF', fontWeight: '800', fontSize: 11 },
});
