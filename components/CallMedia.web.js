import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

function StreamVideo({ stream, muted = false, hidden = false, style, playbackRetry, onAudioBlocked }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current && stream) {
      ref.current.srcObject = stream;
      const play = ref.current.play?.();
      play?.catch?.(() => { if (!muted) onAudioBlocked?.(); });
    }
    return () => { if (ref.current) ref.current.srcObject = null; };
  }, [stream, muted, playbackRetry, onAudioBlocked]);
  return React.createElement('video', {
    ref,
    autoPlay: true,
    playsInline: true,
    muted,
    style: StyleSheet.flatten([styles.video, hidden && styles.hiddenVideo, style]),
  });
}

export default function CallMedia({ localStream, remoteStream, mediaType, remoteName, cameraOff }) {
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [playbackRetry, setPlaybackRetry] = useState(0);
  const markAudioBlocked = useCallback(() => setAudioBlocked(true), []);
  const enableAudio = () => { setAudioBlocked(false); setPlaybackRetry((value) => value + 1); };
  return (
    <View style={styles.stage}>
      <StreamVideo stream={remoteStream} hidden={mediaType === 'audio'} playbackRetry={playbackRetry} onAudioBlocked={markAudioBlocked} />
      {mediaType === 'audio' ? <Text style={styles.remoteName}>{remoteName}</Text> : null}
      {audioBlocked ? <Pressable onPress={enableAudio} style={styles.audioPrompt}><Text style={styles.audioPromptText}>Tap to enable call audio</Text></Pressable> : null}
      {cameraOff && mediaType === 'video' ? <View style={styles.cameraOff}><Text style={styles.cameraOffText}>Your camera is off</Text></View> : mediaType === 'video' && localStream ? <View style={styles.localTile}><StreamVideo stream={localStream} muted /></View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { minHeight: 220, flex: 1, backgroundColor: '#101A14', borderRadius: 18, overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
  video: { width: '100%', height: '100%', objectFit: 'cover', backgroundColor: '#101A14' },
  hiddenVideo: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  localTile: { position: 'absolute', right: 10, top: 10, width: 90, height: 125, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: '#FFFFFF' },
  cameraOff: { position: 'absolute', right: 10, top: 10, width: 90, height: 125, borderRadius: 12, justifyContent: 'center', alignItems: 'center', backgroundColor: '#37463B', padding: 7 }, cameraOffText: { color: '#FFFFFF', textAlign: 'center', fontSize: 10, fontWeight: '700' },
  remoteName: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
  audioPrompt: { position: 'absolute', bottom: 10, alignSelf: 'center', borderRadius: 10, backgroundColor: '#44684C', paddingVertical: 8, paddingHorizontal: 12 },
  audioPromptText: { color: '#FFFFFF', fontWeight: '800', fontSize: 11 },
});
