import { PermissionsAndroid, Platform } from 'react-native';
import { mediaDevices, RTCPeerConnection, RTCIceCandidate, RTCSessionDescription } from 'react-native-webrtc';

export const isCallSupported = () => !!RTCPeerConnection && !!mediaDevices?.getUserMedia;

export async function getCallMedia(mediaType) {
  if (Platform.OS === 'android') {
    const permissions = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
      ...(mediaType === 'video' ? [PermissionsAndroid.PERMISSIONS.CAMERA] : []),
    ]);
    const required = [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
      ...(mediaType === 'video' ? [PermissionsAndroid.PERMISSIONS.CAMERA] : [])];
    if (required.some((permission) => permissions[permission] !== PermissionsAndroid.RESULTS.GRANTED)) {
      throw new Error('Allow camera and microphone access in Android settings to make a call.');
    }
  }
  return mediaDevices.getUserMedia({ audio: true, video: mediaType === 'video' });
}

export const createPeerConnection = () => new RTCPeerConnection({
  iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }],
});

export const makeIceCandidate = (candidate) => new RTCIceCandidate(candidate);
export const makeSessionDescription = (description) => new RTCSessionDescription(description);
export const streamUrl = (stream) => stream?.toURL?.() || '';
