export const isCallSupported = () => typeof window !== 'undefined'
  && typeof window.RTCPeerConnection === 'function'
  && !!window.navigator?.mediaDevices?.getUserMedia;

export const getCallMedia = (mediaType) => window.navigator.mediaDevices.getUserMedia({
  audio: true,
  video: mediaType === 'video' ? { facingMode: 'user' } : false,
});

export const createPeerConnection = () => new window.RTCPeerConnection({
  iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }],
});

export const makeIceCandidate = (candidate) => new window.RTCIceCandidate(candidate);
export const makeSessionDescription = (description) => new window.RTCSessionDescription(description);
export const streamUrl = (stream) => stream;
