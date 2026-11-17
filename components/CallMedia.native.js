import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { RTCView } from 'react-native-webrtc';
import { streamUrl } from './webrtcAdapter';

export default function CallMedia({ localStream, remoteStream, mediaType, remoteName, cameraOff }) {
  return (
    <View style={styles.stage}>
      {remoteStream && mediaType === 'video' ? <RTCView streamURL={streamUrl(remoteStream)} objectFit="cover" style={styles.remoteVideo} /> : <Text style={styles.remoteName}>{remoteName}</Text>}
      {cameraOff && mediaType === 'video' ? <View style={styles.cameraOff}><Text style={styles.cameraOffText}>Your camera is off</Text></View> : mediaType === 'video' && localStream ? <RTCView streamURL={streamUrl(localStream)} objectFit="cover" mirror style={styles.localTile} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { minHeight: 220, flex: 1, backgroundColor: '#101A14', borderRadius: 18, overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
  remoteVideo: { width: '100%', height: '100%' },
  localTile: { position: 'absolute', right: 10, top: 10, width: 90, height: 125, borderRadius: 12, borderWidth: 1, borderColor: '#FFFFFF' },
  cameraOff: { position: 'absolute', right: 10, top: 10, width: 90, height: 125, borderRadius: 12, justifyContent: 'center', alignItems: 'center', backgroundColor: '#37463B', padding: 7 }, cameraOffText: { color: '#FFFFFF', textAlign: 'center', fontSize: 10, fontWeight: '700' },
  remoteName: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
});
