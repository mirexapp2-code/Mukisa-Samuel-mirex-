import { useCallback, useEffect, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, toMillis } from '../lib/firebase';
import {
  dispatchCallAudioState,
  playSoftTone,
  safeId,
  showIncomingCallNotification,
  showIncomingMessageBrowserNotification,
  startLoopingCallTone,
  stopLoopingCallTone,
} from '../lib/mediaUtils';
import type {
  CallParticipant,
  CallSession,
  MediaQuality,
  UserPublic,
} from '../types/mirex';

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
  iceCandidatePoolSize: 4,
};

function preferClearAudioAndVideoSdp(sdp: string): string {
  const lines = sdp.split('\r\n');
  const enhanced = lines.map((line) => {
    if (line.startsWith('a=fmtp:111 ')) {
      if (!line.includes('useinbandfec=1')) {
        return `${line};minptime=10;useinbandfec=1;stereo=0;sprop-stereo=0`;
      }
    }
    return line;
  });
  return enhanced.join('\r\n');
}

export interface RemotePeerStream {
  uid: string;
  displayName: string;
  photoUrl: string;
  stream: MediaStream | null;
  micEnabled: boolean;
  camEnabled: boolean;
  audioLevel: number;
}

interface UseWebRTCCallProps {
  currentUid: string;
  userPublic: UserPublic;
  isCloudMode: boolean;
  mediaQuality: MediaQuality;
  noiseSuppression: boolean;
  onLogLocalCall: (call: CallSession) => void;
  onLogCallMessage: (
    convId: string,
    callType: 'audio' | 'video',
    durationSec: number
  ) => Promise<void>;
}

export function useWebRTCCall({
  currentUid,
  userPublic,
  isCloudMode,
  mediaQuality,
  noiseSuppression,
  onLogLocalCall,
  onLogCallMessage,
}: UseWebRTCCallProps) {
  const [activeCall, setActiveCall] = useState<CallSession | null>(null);
  const [incomingCall, setIncomingCall] = useState<CallSession | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remotePeers, setRemotePeers] = useState<Record<string, RemotePeerStream>>({});
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(false);
  const [speakerEnabled, setSpeakerEnabled] = useState(true);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [durationSec, setDurationSec] = useState(0);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [localAudioLevel, setLocalAudioLevel] = useState(0);
  const [remoteAudioReceiving, setRemoteAudioReceiving] = useState(false);
  const [remoteAudioLevel, setRemoteAudioLevel] = useState(0);
  const [callPhase, setCallPhase] = useState<'connecting' | 'ringing' | 'connected'>('connecting');
  const [isOfflineWaiting, setIsOfflineWaiting] = useState(false);

  const localStreamRef = useRef<MediaStream | null>(null);
  const pcsRef = useRef<Record<string, RTCPeerConnection>>({});
  const pendingIceByPeerRef = useRef<Record<string, RTCIceCandidateInit[]>>({});
  const processedSignalsRef = useRef<Set<string>>(new Set());
  const activeCallRef = useRef<CallSession | null>(null);
  const incomingCallRef = useRef<CallSession | null>(null);
  const callStartedAtRef = useRef<number>(0);
  const callTimeoutRef = useRef<number | null>(null);
  const incomingTimeoutRef = useRef<number | null>(null);
  const lastIncomingNotifiedIdRef = useRef<string>('');

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    incomingCallRef.current = incomingCall;
  }, [incomingCall]);

  // Call timer
  useEffect(() => {
    if (!activeCall || activeCall.status === 'ended') {
      setDurationSec(0);
      return;
    }
    if (!callStartedAtRef.current) {
      callStartedAtRef.current = Date.now();
    }
    const timer = setInterval(() => {
      setDurationSec(Math.floor((Date.now() - callStartedAtRef.current) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [activeCall]);

  // Automatically pause Music Player during any ringing/active call and resume afterward
  useEffect(() => {
    const busy = Boolean(activeCall || incomingCall);
    dispatchCallAudioState(busy);
  }, [activeCall, incomingCall]);

  // Real looping call tones: Ringback when outgoing/ringing, Incoming Ringtone when receiving
  useEffect(() => {
    const hasConnectedPeerStream = Object.values(remotePeers).some((p) => Boolean(p.stream));
    const isConnected =
      Boolean(activeCall) &&
      (hasConnectedPeerStream ||
        activeCall!.activeParticipantIds.length > 1 ||
        activeCall!.status === 'active');

    if (activeCall) {
      if (isOfflineWaiting || !navigator.onLine) {
        setCallPhase('connecting');
      } else if (isConnected) {
        setCallPhase('connected');
      } else {
        setCallPhase('ringing');
      }
    } else {
      setCallPhase('connecting');
    }

    if (incomingCall && !activeCall) {
      startLoopingCallTone('incoming');
      if (lastIncomingNotifiedIdRef.current !== incomingCall.id) {
        lastIncomingNotifiedIdRef.current = incomingCall.id;
        showIncomingCallNotification({
          callId: incomingCall.id,
          hostName: incomingCall.hostName,
          type: incomingCall.type,
        });
      }
      return () => {
        stopLoopingCallTone();
      };
    }

    if (activeCall && !isConnected && navigator.onLine) {
      startLoopingCallTone('ringback');
      return () => {
        stopLoopingCallTone();
      };
    }

    stopLoopingCallTone();
    return undefined;
  }, [activeCall, incomingCall, isOfflineWaiting, remotePeers]);

  // Monitor remote streams audio level + WebRTC inbound-rtp audio bytesReceived
  const prevInboundAudioBytesRef = useRef<Record<string, number>>({});
  useEffect(() => {
    const peerList = Object.values(remotePeers);
    const activeStreams = peerList
      .map((p) => p.stream)
      .filter((s): s is MediaStream => Boolean(s && s.getAudioTracks().length > 0));

    if (!activeCall || activeStreams.length === 0) {
      setRemoteAudioReceiving(false);
      setRemoteAudioLevel(0);
      prevInboundAudioBytesRef.current = {};
      return;
    }

    let rafId = 0;
    let ctx: AudioContext | null = null;
    const analysers: Array<{ analyser: AnalyserNode; data: Uint8Array<ArrayBuffer> }> = [];

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AudioCtx();
      for (const stream of activeStreams) {
        try {
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          analysers.push({
            analyser,
            data: new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount)),
          });
        } catch {
          // Ignore individual stream analyser issues
        }
      }

      const tick = () => {
        let maxAvg = 0;
        for (const item of analysers) {
          item.analyser.getByteFrequencyData(item.data);
          let sum = 0;
          for (let i = 0; i < item.data.length; i++) sum += item.data[i];
          const avg = sum / item.data.length / 255;
          if (avg > maxAvg) maxAvg = avg;
        }
        setRemoteAudioLevel(maxAvg);
        rafId = requestAnimationFrame(tick);
      };
      if (analysers.length > 0) tick();
    } catch {
      // Ignore AudioContext issues
    }

    const checkStats = async () => {
      let hasLiveAudioTrack = false;
      for (const stream of activeStreams) {
        if (stream.getAudioTracks().some((t) => t.readyState === 'live' && t.enabled && !t.muted)) {
          hasLiveAudioTrack = true;
          break;
        }
      }

      let bytesGrowing = false;
      const entries = Object.entries(pcsRef.current);
      for (const [peerUid, pc] of entries) {
        try {
          const stats = await pc.getStats();
          stats.forEach((report) => {
            if (
              report.type === 'inbound-rtp' &&
              (report.kind === 'audio' || report.mediaType === 'audio')
            ) {
              const bytes = Number(report.bytesReceived || 0);
              const prev = prevInboundAudioBytesRef.current[peerUid] || 0;
              if (bytes > prev && bytes > 0) {
                bytesGrowing = true;
              }
              prevInboundAudioBytesRef.current[peerUid] = bytes;
            }
          });
        } catch {
          // Ignore getStats errors
        }
      }

      setRemoteAudioReceiving(Boolean(hasLiveAudioTrack || bytesGrowing));
    };

    void checkStats();
    const statsInterval = window.setInterval(() => {
      void checkStats();
    }, 1000);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.clearInterval(statsInterval);
      if (ctx) void ctx.close();
    };
  }, [activeCall, remotePeers]);

  // Monitor local microphone audio level for speaker indicator
  useEffect(() => {
    if (!localStream || !micEnabled) {
      setLocalAudioLevel(0);
      return;
    }
    const audioTracks = localStream.getAudioTracks();
    if (audioTracks.length === 0) return;

    let rafId = 0;
    let ctx: AudioContext | null = null;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(localStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length / 255;
        setLocalAudioLevel(avg);
        rafId = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      // Ignore AudioContext issues
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (ctx) void ctx.close();
    };
  }, [localStream, micEnabled]);

  const stopAllMedia = useCallback(() => {
    stopLoopingCallTone();
    if (callTimeoutRef.current !== null) {
      window.clearTimeout(callTimeoutRef.current);
      callTimeoutRef.current = null;
    }
    if (incomingTimeoutRef.current !== null) {
      window.clearTimeout(incomingTimeoutRef.current);
      incomingTimeoutRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setLocalStream(null);
    Object.values(pcsRef.current).forEach((pc) => pc.close());
    pcsRef.current = {};
    pendingIceByPeerRef.current = {};
    processedSignalsRef.current.clear();
    setRemotePeers({});
    callStartedAtRef.current = 0;
    setIsOfflineWaiting(false);
    setMediaNotice(null);
  }, []);

  const acquireMedia = useCallback(
    async (withVideo: boolean, facing: 'user' | 'environment' = 'user'): Promise<MediaStream | null> => {
      setMediaNotice(null);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setMediaNotice('Browser media devices unavailable — running in listen-only call preview.');
        return null;
      }

      const audioConstraints: MediaTrackConstraints = {
        echoCancellation: true,
        noiseSuppression,
        autoGainControl: true,
        sampleRate: 48000,
        channelCount: 1,
      };

      const videoConstraints: MediaTrackConstraints | boolean = withVideo
        ? {
            width: mediaQuality === 'hd' ? { ideal: 1280, max: 1920 } : { ideal: 640 },
            height: mediaQuality === 'hd' ? { ideal: 720, max: 1080 } : { ideal: 480 },
            frameRate: { ideal: 30, max: 30 },
            facingMode: facing,
          }
        : false;

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
          video: videoConstraints,
        });
        // Explicitly guarantee microphone starts UNMUTED on both caller & callee
        stream.getAudioTracks().forEach((track) => {
          track.enabled = true;
        });
        localStreamRef.current = stream;
        setLocalStream(stream);
        setMicEnabled(true);
        return stream;
      } catch {
        if (withVideo) {
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({
              audio: audioConstraints,
              video: false,
            });
            audioOnly.getAudioTracks().forEach((track) => {
              track.enabled = true;
            });
            localStreamRef.current = audioOnly;
            setLocalStream(audioOnly);
            setMicEnabled(true);
            setCamEnabled(false);
            setMediaNotice('Camera unavailable — switched automatically to clear HD audio.');
            return audioOnly;
          } catch {
            setMediaNotice('Microphone/camera permission unavailable — check Chrome Lock icon -> Microphone: Allow.');
            return null;
          }
        }
        setMediaNotice('Microphone permission blocked or unavailable — check Chrome Lock icon -> Microphone: Allow.');
        return null;
      }
    },
    [mediaQuality, noiseSuppression]
  );

  // Listen for incoming cloud calls
  useEffect(() => {
    if (!isCloudMode) return;
    const q = query(
      collection(db, 'calls'),
      where('participantIds', 'array-contains', currentUid)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const activeOrRinging = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: data.id,
              conversationId: data.conversationId,
              hostId: data.hostId,
              hostName: data.hostName,
              title: data.title,
              type: data.type,
              mode: data.mode,
              status: data.status,
              participantIds: data.participantIds || [],
              activeParticipantIds: data.activeParticipantIds || [],
              durationSec: Number(data.durationSec || 0),
              createdAt: toMillis(data.createdAt),
              updatedAt: toMillis(data.updatedAt),
            } as CallSession;
          })
          .filter(
            (c) =>
              c.status !== 'ended' &&
              Date.now() - c.createdAt < 10 * 60 * 1000
          )
          .sort((a, b) => b.createdAt - a.createdAt);

        const current = activeCallRef.current;
        if (current) {
          const updatedCurrent = snap.docs
            .map((d) => d.data())
            .find((d) => d.id === current.id);
          if (updatedCurrent && updatedCurrent.status === 'ended') {
            playSoftTone('end');
            stopAllMedia();
            setActiveCall(null);
          } else if (updatedCurrent) {
            setActiveCall((prev) =>
              prev
                ? {
                    ...prev,
                    status: updatedCurrent.status,
                    type: updatedCurrent.type,
                    participantIds: updatedCurrent.participantIds || prev.participantIds,
                    activeParticipantIds:
                      updatedCurrent.activeParticipantIds || prev.activeParticipantIds,
                  }
                : null
            );
          }
        }

        const ring = activeOrRinging.find(
          (c) =>
            c.hostId !== currentUid &&
            !c.activeParticipantIds.includes(currentUid) &&
            (!current || current.id !== c.id)
        );
        if (ring) {
          setIncomingCall(ring);
        } else {
          setIncomingCall(null);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'calls')
    );
    return () => unsub();
  }, [currentUid, isCloudMode, stopAllMedia]);

  // Create or get RTCPeerConnection for a peer in the active cloud call
  const getOrCreatePeerConnection = useCallback(
    (callId: string, peerUid: string): RTCPeerConnection => {
      if (pcsRef.current[peerUid]) return pcsRef.current[peerUid];

      const pc = new RTCPeerConnection(ICE_SERVERS);
      pcsRef.current[peerUid] = pc;

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      // Tune sender bitrate for crisp audio/video
      pc.getSenders().forEach((sender) => {
        if (!sender.track) return;
        const params = sender.getParameters();
        if (!params.encodings) params.encodings = [{}];
        if (sender.track.kind === 'audio') {
          params.encodings[0].maxBitrate = 64000;
        } else if (sender.track.kind === 'video') {
          params.encodings[0].maxBitrate = mediaQuality === 'hd' ? 1500000 : 500000;
        }
        void sender.setParameters(params).catch(() => {});
      });

      pc.ontrack = (event) => {
        // Ensure incoming audio tracks are explicitly enabled
        if (event.track.kind === 'audio') {
          event.track.enabled = true;
        }
        const incomingStream =
          event.streams && event.streams[0]
            ? event.streams[0]
            : new MediaStream([event.track]);
        setRemotePeers((prev) => {
          const existing = prev[peerUid];
          if (existing?.stream) {
            existing.stream.getTracks().forEach((t) => {
              if (t.kind === 'audio') t.enabled = true;
            });
            if (!existing.stream.getTracks().some((t) => t.id === event.track.id)) {
              existing.stream.addTrack(event.track);
              // Return a new MediaStream wrapper reference so <audio>/<video> effects re-bind cleanly
              return {
                ...prev,
                [peerUid]: {
                  ...existing,
                  stream: new MediaStream(existing.stream.getTracks()),
                },
              };
            }
            if (event.streams?.[0] && existing.stream !== event.streams[0]) {
              return {
                ...prev,
                [peerUid]: {
                  ...existing,
                  stream: event.streams[0],
                },
              };
            }
            return { ...prev };
          }
          return {
            ...prev,
            [peerUid]: {
              ...(existing || {
                uid: peerUid,
                displayName: 'Participant',
                photoUrl: '',
                micEnabled: true,
                camEnabled: true,
                audioLevel: 0,
              }),
              stream: incomingStream,
            },
          };
        });
      };

      pc.oniceconnectionstatechange = () => {
        const state = pc.iceConnectionState;
        if (state === 'connected' || state === 'completed') {
          setCallPhase('connected');
          setMediaNotice(null);
        } else if (state === 'failed') {
          setMediaNotice('Reconnecting audio/video across networks...');
          try {
            pc.restartIce?.();
          } catch {
            // Ignore restartIce errors on older browsers
          }
        }
      };

      pc.onicecandidate = (event) => {
        if (!event.candidate || !isCloudMode) return;
        const sigId = safeId('ice');
        void setDoc(doc(db, 'calls', callId, 'signals', sigId), {
          id: sigId,
          fromUid: currentUid,
          toUid: peerUid,
          kind: 'ice',
          payload: JSON.stringify(event.candidate.toJSON()),
          createdAt: serverTimestamp(),
        }).catch(() => {});
      };

      return pc;
    },
    [currentUid, isCloudMode, mediaQuality]
  );

  const flushPendingIceCandidates = useCallback(
    async (peerUid: string, pc: RTCPeerConnection) => {
      const queued = pendingIceByPeerRef.current[peerUid];
      if (!queued || queued.length === 0 || !pc.remoteDescription) return;
      delete pendingIceByPeerRef.current[peerUid];
      for (const candidate of queued) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore stale ICE candidate
        }
      }
    },
    []
  );

  // Sync active cloud call participants & WebRTC signals
  useEffect(() => {
    if (!isCloudMode || !activeCall || activeCall.status === 'ended') return;
    const callId = activeCall.id;

    const unsubParts = onSnapshot(
      collection(db, 'calls', callId, 'participants'),
      async (snap) => {
        const parts: CallParticipant[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            uid: data.uid,
            displayName: data.displayName,
            photoUrl: data.photoUrl || '',
            micEnabled: Boolean(data.micEnabled),
            camEnabled: Boolean(data.camEnabled),
            joinedAt: toMillis(data.joinedAt),
            updatedAt: toMillis(data.updatedAt),
          };
        });

        setRemotePeers((prev) => {
          const next: Record<string, RemotePeerStream> = {};
          parts.forEach((p) => {
            if (p.uid === currentUid) return;
            next[p.uid] = {
              uid: p.uid,
              displayName: p.displayName,
              photoUrl: p.photoUrl,
              stream: prev[p.uid]?.stream || null,
              micEnabled: p.micEnabled,
              camEnabled: p.camEnabled,
              audioLevel: prev[p.uid]?.audioLevel || 0,
            };
          });
          return next;
        });

        // Deterministic offer initiation: smaller UID creates offer
        for (const p of parts) {
          if (p.uid === currentUid) continue;
          const pc = getOrCreatePeerConnection(callId, p.uid);
          if (currentUid < p.uid && pc.signalingState === 'stable' && !pc.localDescription) {
            try {
              const offer = await pc.createOffer({
                offerToReceiveAudio: true,
                offerToReceiveVideo: true,
              });
              offer.sdp = offer.sdp ? preferClearAudioAndVideoSdp(offer.sdp) : offer.sdp;
              await pc.setLocalDescription(offer);
              const sigId = safeId('off');
              await setDoc(doc(db, 'calls', callId, 'signals', sigId), {
                id: sigId,
                fromUid: currentUid,
                toUid: p.uid,
                kind: 'offer',
                payload: JSON.stringify(offer),
                createdAt: serverTimestamp(),
              });
            } catch (e) {
              console.error('Offer error:', e);
            }
          }
        }
      },
      () => {}
    );

    const unsubSignals = onSnapshot(
      query(collection(db, 'calls', callId, 'signals'), where('toUid', '==', currentUid)),
      async (snap) => {
        for (const docSnap of snap.docs) {
          if (processedSignalsRef.current.has(docSnap.id)) continue;
          processedSignalsRef.current.add(docSnap.id);

          const sig = docSnap.data();
          const peerUid = sig.fromUid as string;
          const pc = getOrCreatePeerConnection(callId, peerUid);
          try {
            const parsed = JSON.parse(sig.payload as string);
            if (sig.kind === 'offer') {
              await pc.setRemoteDescription(new RTCSessionDescription(parsed));
              await flushPendingIceCandidates(peerUid, pc);
              const answer = await pc.createAnswer();
              answer.sdp = answer.sdp ? preferClearAudioAndVideoSdp(answer.sdp) : answer.sdp;
              await pc.setLocalDescription(answer);
              const ansId = safeId('ans');
              await setDoc(doc(db, 'calls', callId, 'signals', ansId), {
                id: ansId,
                fromUid: currentUid,
                toUid: peerUid,
                kind: 'answer',
                payload: JSON.stringify(answer),
                createdAt: serverTimestamp(),
              });
            } else if (sig.kind === 'answer') {
              if (!pc.currentRemoteDescription) {
                await pc.setRemoteDescription(new RTCSessionDescription(parsed));
                await flushPendingIceCandidates(peerUid, pc);
              }
            } else if (sig.kind === 'ice') {
              if (!pc.remoteDescription) {
                pendingIceByPeerRef.current[peerUid] = [
                  ...(pendingIceByPeerRef.current[peerUid] || []),
                  parsed,
                ];
              } else {
                await pc.addIceCandidate(new RTCIceCandidate(parsed));
              }
            }
          } catch (e) {
            console.error('WebRTC signal error:', e);
          }
          void deleteDoc(docSnap.ref).catch(() => {});
        }
      },
      () => {}
    );

    return () => {
      unsubParts();
      unsubSignals();
    };
  }, [activeCall, currentUid, flushPendingIceCandidates, getOrCreatePeerConnection, isCloudMode]);

  const startCall = useCallback(
    async (opts: {
      conversationId: string;
      title: string;
      type: 'audio' | 'video';
      mode: 'direct' | 'group';
      participantIds: string[];
      peerNamesByUid?: Record<string, { displayName: string; photoUrl: string }>;
    }) => {
      const callId = safeId('call');
      const uniqueParticipants = Array.from(new Set([currentUid, ...opts.participantIds])).slice(0, 20);
      const isVideo = opts.type === 'video';

      setMicEnabled(true);
      setCamEnabled(isVideo);
      setSpeakerEnabled(true);
      setCallPhase('connecting');
      callStartedAtRef.current = Date.now();
      await acquireMedia(isVideo, 'user');

      const session: CallSession = {
        id: callId,
        conversationId: opts.conversationId,
        hostId: currentUid,
        hostName: userPublic.displayName,
        title: opts.title.slice(0, 100),
        type: opts.type,
        mode: opts.mode,
        status: 'ringing',
        participantIds: uniqueParticipants,
        activeParticipantIds: [currentUid],
        durationSec: 0,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      setActiveCall(session);

      // Populate preview tiles for participants in local/ringing state
      const initialRemote: Record<string, RemotePeerStream> = {};
      uniqueParticipants.forEach((uid) => {
        if (uid === currentUid) return;
        const info = opts.peerNamesByUid?.[uid];
        initialRemote[uid] = {
          uid,
          displayName: info?.displayName || opts.title,
          photoUrl: info?.photoUrl || '',
          stream: null,
          micEnabled: true,
          camEnabled: isVideo,
          audioLevel: 0,
        };
      });
      setRemotePeers(initialRemote);

      // Local demo mode: ring for 2.2s then connect smoothly
      if (!isCloudMode) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setIsOfflineWaiting(true);
          setMediaNotice('Connecting... waiting for network.');
        }
        window.setTimeout(() => {
          setActiveCall((prev) =>
            prev && prev.id === callId ? { ...prev, status: 'active' } : prev
          );
          setIsOfflineWaiting(false);
        }, 2200);
        return;
      }

      const publishCloudCall = async () => {
        try {
          await setDoc(doc(db, 'calls', callId), {
            id: callId,
            conversationId: opts.conversationId,
            hostId: currentUid,
            hostName: userPublic.displayName.slice(0, 80),
            title: opts.title.slice(0, 100),
            type: opts.type,
            mode: opts.mode,
            status: 'ringing',
            participantIds: uniqueParticipants,
            activeParticipantIds: [currentUid],
            durationSec: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await setDoc(doc(db, 'calls', callId, 'participants', currentUid), {
            uid: currentUid,
            displayName: userPublic.displayName.slice(0, 80),
            photoUrl: userPublic.photoUrl.slice(0, 300000),
            micEnabled: true,
            camEnabled: isVideo,
            joinedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setIsOfflineWaiting(false);
          setCallPhase('ringing');
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `calls/${callId}`);
        }
      };

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOfflineWaiting(true);
        setCallPhase('connecting');
        setMediaNotice('Connecting... retrying automatically when online.');
        const retryInterval = window.setInterval(() => {
          if (!activeCallRef.current || activeCallRef.current.id !== callId) {
            window.clearInterval(retryInterval);
            return;
          }
          if (navigator.onLine) {
            window.clearInterval(retryInterval);
            void publishCloudCall();
          }
        }, 2000);
      } else {
        await publishCloudCall();
      }

      // 45-second missed call timeout for unanswered ringing calls
      if (callTimeoutRef.current !== null) {
        window.clearTimeout(callTimeoutRef.current);
      }
      callTimeoutRef.current = window.setTimeout(() => {
        const cur = activeCallRef.current;
        if (cur && cur.id === callId && cur.status === 'ringing' && cur.activeParticipantIds.length <= 1) {
          stopLoopingCallTone();
          playSoftTone('end');
          stopAllMedia();
          setActiveCall(null);
          void updateDoc(doc(db, 'calls', callId), {
            status: 'ended',
            activeParticipantIds: [],
            durationSec: 0,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
          void onLogCallMessage(cur.conversationId, cur.type, 0);
        }
      }, 45_000);
    },
    [acquireMedia, currentUid, isCloudMode, onLogCallMessage, stopAllMedia, userPublic.displayName, userPublic.photoUrl]
  );

  // 45-second timeout on incoming ring so it stops automatically if missed
  useEffect(() => {
    if (!incomingCall) return;
    const callId = incomingCall.id;
    const timer = window.setTimeout(() => {
      if (incomingCallRef.current?.id === callId) {
        stopLoopingCallTone();
        setIncomingCall(null);
      }
    }, 45_000);
    return () => window.clearTimeout(timer);
  }, [incomingCall]);

  const acceptIncomingCall = useCallback(async () => {
    if (!incomingCall) return;
    const call = incomingCall;
    stopLoopingCallTone();
    setIncomingCall(null);

    const isVideo = call.type === 'video';
    setMicEnabled(true);
    setCamEnabled(isVideo);
    setSpeakerEnabled(true);
    callStartedAtRef.current = Date.now();
    const acquired = await acquireMedia(isVideo, 'user');
    if (acquired) {
      acquired.getAudioTracks().forEach((t) => {
        t.enabled = true;
      });
    }

    const nextActive = Array.from(new Set([...call.activeParticipantIds, currentUid]));
    setActiveCall({ ...call, status: 'active', activeParticipantIds: nextActive });

    if (isCloudMode) {
      try {
        await setDoc(doc(db, 'calls', call.id, 'participants', currentUid), {
          uid: currentUid,
          displayName: userPublic.displayName.slice(0, 80),
          photoUrl: userPublic.photoUrl.slice(0, 300000),
          micEnabled: true,
          camEnabled: isVideo,
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'calls', call.id), {
          status: 'active',
          activeParticipantIds: nextActive,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `calls/${call.id}`);
      }
    }
  }, [acquireMedia, currentUid, incomingCall, isCloudMode, userPublic.displayName, userPublic.photoUrl]);

  const declineIncomingCall = useCallback(async () => {
    if (!incomingCall) return;
    const call = incomingCall;
    setIncomingCall(null);
    playSoftTone('end');

    if (isCloudMode && call.mode === 'direct') {
      try {
        await updateDoc(doc(db, 'calls', call.id), {
          status: 'ended',
          activeParticipantIds: [],
          durationSec: 0,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Ignore if already ended
      }
    }
  }, [incomingCall, isCloudMode]);

  const toggleMic = useCallback(async () => {
    const next = !micEnabled;
    setMicEnabled(next);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = next;
      });
    }
    if (isCloudMode && activeCall) {
      try {
        await updateDoc(doc(db, 'calls', activeCall.id, 'participants', currentUid), {
          micEnabled: next,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Ignore
      }
    }
  }, [activeCall, currentUid, isCloudMode, micEnabled]);

  const toggleCamera = useCallback(async () => {
    const next = !camEnabled;
    setCamEnabled(next);

    if (localStreamRef.current) {
      const videoTracks = localStreamRef.current.getVideoTracks();
      if (videoTracks.length > 0) {
        videoTracks.forEach((t) => {
          t.enabled = next;
        });
      } else if (next && navigator.mediaDevices?.getUserMedia) {
        try {
          // Request ONLY video so we never disturb, mute, or replace the active audio track
          const videoOnlyStream = await navigator.mediaDevices.getUserMedia({
            video: {
              width: mediaQuality === 'hd' ? { ideal: 1280, max: 1920 } : { ideal: 640 },
              height: mediaQuality === 'hd' ? { ideal: 720, max: 1080 } : { ideal: 480 },
              frameRate: { ideal: 30, max: 30 },
              facingMode,
            },
            audio: false,
          });
          const vTrack = videoOnlyStream.getVideoTracks()[0];
          if (vTrack) {
            localStreamRef.current.addTrack(vTrack);
            setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
            for (const [peerUid, pc] of Object.entries(pcsRef.current)) {
              const existingSender = pc.getSenders().find((s) => s.track?.kind === 'video');
              if (existingSender) {
                await existingSender.replaceTrack(vTrack);
              } else {
                pc.addTrack(vTrack, localStreamRef.current);
                if (isCloudMode && activeCall && pc.signalingState === 'stable') {
                  try {
                    const offer = await pc.createOffer({
                      offerToReceiveAudio: true,
                      offerToReceiveVideo: true,
                    });
                    offer.sdp = offer.sdp ? preferClearAudioAndVideoSdp(offer.sdp) : offer.sdp;
                    await pc.setLocalDescription(offer);
                    const sigId = safeId('off');
                    await setDoc(doc(db, 'calls', activeCall.id, 'signals', sigId), {
                      id: sigId,
                      fromUid: currentUid,
                      toUid: peerUid,
                      kind: 'offer',
                      payload: JSON.stringify(offer),
                      createdAt: serverTimestamp(),
                    });
                  } catch {
                    // Ignore renegotiation error
                  }
                }
              }
            }
          }
        } catch {
          setCamEnabled(false);
          setMediaNotice('Camera unavailable — continuing with clear audio.');
        }
      }
    } else if (next) {
      await acquireMedia(true, facingMode);
    }

    if (isCloudMode && activeCall) {
      try {
        await updateDoc(doc(db, 'calls', activeCall.id, 'participants', currentUid), {
          camEnabled: next,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Ignore
      }
    }
  }, [acquireMedia, activeCall, camEnabled, currentUid, facingMode, isCloudMode, mediaQuality]);

  const switchCamera = useCallback(async () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    if (!camEnabled || !navigator.mediaDevices?.getUserMedia) return;

    try {
      const videoStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: mediaQuality === 'hd' ? { ideal: 1280, max: 1920 } : { ideal: 640 },
          height: mediaQuality === 'hd' ? { ideal: 720, max: 1080 } : { ideal: 480 },
          frameRate: { ideal: 30, max: 30 },
          facingMode: nextFacing,
        },
        audio: false,
      });
      const newVideoTrack = videoStream.getVideoTracks()[0];
      if (!newVideoTrack) return;

      const currentStream = localStreamRef.current;
      if (currentStream) {
        currentStream.getVideoTracks().forEach((oldTrack) => {
          oldTrack.stop();
          currentStream.removeTrack(oldTrack);
        });
        currentStream.addTrack(newVideoTrack);
        setLocalStream(new MediaStream(currentStream.getTracks()));
      } else {
        localStreamRef.current = videoStream;
        setLocalStream(videoStream);
      }

      // Replace outgoing video track on every active RTCPeerConnection without dropping audio
      await Promise.all(
        Object.values(pcsRef.current).map(async (pc) => {
          const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
          if (videoSender) {
            await videoSender.replaceTrack(newVideoTrack);
          } else if (localStreamRef.current) {
            pc.addTrack(newVideoTrack, localStreamRef.current);
          }
        })
      );
    } catch {
      setMediaNotice('Could not switch camera on this device.');
    }
  }, [camEnabled, facingMode, mediaQuality]);

  // Wire Service Worker notification "Accept" / "Decline" actions to live incoming calls
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const type = event.data?.type;
      if (type === 'MIREX_ACCEPT_CALL' && incomingCallRef.current) {
        void acceptIncomingCall();
      } else if (type === 'MIREX_DECLINE_CALL' && incomingCallRef.current) {
        void declineIncomingCall();
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', onSwMessage);
    };
  }, [acceptIncomingCall, declineIncomingCall]);

  const invitePeerToCall = useCallback(
    async (peerUid: string, peerName: string) => {
      if (!activeCall) return;
      if (activeCall.participantIds.includes(peerUid)) return;
      const nextParticipants = [...activeCall.participantIds, peerUid].slice(0, 20);
      setActiveCall((prev) =>
        prev ? { ...prev, participantIds: nextParticipants, mode: 'group' } : null
      );
      setRemotePeers((prev) => ({
        ...prev,
        [peerUid]: {
          uid: peerUid,
          displayName: peerName,
          photoUrl: '',
          stream: null,
          micEnabled: true,
          camEnabled: activeCall.type === 'video',
          audioLevel: 0,
        },
      }));
      if (isCloudMode) {
        try {
          await updateDoc(doc(db, 'calls', activeCall.id), {
            participantIds: nextParticipants,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Ignore
        }
      }
    },
    [activeCall, isCloudMode]
  );

  const endCall = useCallback(async () => {
    const call = activeCallRef.current;
    const elapsed = durationSec;
    playSoftTone('end');
    stopAllMedia();
    setActiveCall(null);

    if (!call) return;

    if (!isCloudMode) {
      onLogLocalCall({
        ...call,
        status: 'ended',
        activeParticipantIds: [],
        durationSec: elapsed,
        updatedAt: Date.now(),
      });
      await onLogCallMessage(call.conversationId, call.type, elapsed);
      return;
    }

    try {
      await deleteDoc(doc(db, 'calls', call.id, 'participants', currentUid)).catch(() => {});
      await updateDoc(doc(db, 'calls', call.id), {
        status: 'ended',
        activeParticipantIds: [],
        durationSec: elapsed,
        updatedAt: serverTimestamp(),
      });
      await onLogCallMessage(call.conversationId, call.type, elapsed);
    } catch {
      // Ignore if already ended by peer
    }
  }, [currentUid, durationSec, isCloudMode, onLogCallMessage, onLogLocalCall, stopAllMedia]);

  return {
    activeCall,
    incomingCall,
    localStream,
    remotePeers,
    micEnabled,
    camEnabled,
    speakerEnabled,
    setSpeakerEnabled,
    callPhase,
    durationSec,
    mediaNotice,
    localAudioLevel,
    remoteAudioReceiving,
    remoteAudioLevel,
    startCall,
    acceptIncomingCall,
    declineIncomingCall,
    toggleMic,
    toggleCamera,
    switchCamera,
    invitePeerToCall,
    endCall,
  };
}
