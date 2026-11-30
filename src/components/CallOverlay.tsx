import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  UserPlus,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { formatCallDuration } from '../lib/mediaUtils';
import type { RemotePeerStream } from '../hooks/useWebRTCCall';
import type { CallSession, Contact, UserPublic } from '../types/mirex';
import { Avatar } from './Avatar';

interface CallOverlayProps {
  activeCall: CallSession | null;
  incomingCall: CallSession | null;
  localStream: MediaStream | null;
  remotePeers: Record<string, RemotePeerStream>;
  userPublic: UserPublic;
  contacts: Contact[];
  micEnabled: boolean;
  camEnabled: boolean;
  speakerEnabled: boolean;
  callPhase?: 'connecting' | 'ringing' | 'connected';
  durationSec: number;
  mediaNotice: string | null;
  localAudioLevel: number;
  remoteAudioReceiving?: boolean;
  remoteAudioLevel?: number;
  onAcceptIncoming: () => Promise<void>;
  onDeclineIncoming: () => Promise<void>;
  onToggleMic: () => Promise<void>;
  onToggleCamera: () => Promise<void>;
  onSwitchCamera: () => Promise<void>;
  onToggleSpeaker: () => void;
  onInvitePeer: (uid: string, name: string) => Promise<void>;
  onEndCall: () => Promise<void>;
}

function RemoteAudioElement({
  stream,
  speakerEnabled,
  onPlaybackBlocked,
  onPlaybackStarted,
}: {
  stream: MediaStream | null;
  speakerEnabled: boolean;
  onPlaybackBlocked: () => void;
  onPlaybackStarted: () => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el || !stream) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    el.muted = !speakerEnabled;
    el.volume = speakerEnabled ? 1 : 0;

    // Route to default speaker output when setSinkId is supported
    const sinkEl = el as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
    if (typeof sinkEl.setSinkId === 'function') {
      void sinkEl.setSinkId('default').catch(() => {});
    }

    const playPromise = el.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          onPlaybackStarted();
        })
        .catch(() => {
          onPlaybackBlocked();
        });
    }
  }, [stream, speakerEnabled, onPlaybackBlocked, onPlaybackStarted]);

  if (!stream) return null;

  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
}

function VideoStreamTile({
  stream,
  muted = true,
  mirror = false,
}: {
  stream: MediaStream | null;
  muted?: boolean;
  mirror?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    if (stream) {
      void el.play().catch(() => {});
    }
  }, [stream]);

  if (!stream) return null;

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted={muted}
      className={`w-full h-full object-cover ${mirror ? '-scale-x-100' : ''}`}
    />
  );
}

export function CallOverlay({
  activeCall,
  incomingCall,
  localStream,
  remotePeers,
  userPublic,
  contacts,
  micEnabled,
  camEnabled,
  speakerEnabled,
  callPhase = 'ringing',
  durationSec,
  mediaNotice,
  localAudioLevel,
  remoteAudioReceiving = false,
  remoteAudioLevel = 0,
  onAcceptIncoming,
  onDeclineIncoming,
  onToggleMic,
  onToggleCamera,
  onSwitchCamera,
  onToggleSpeaker,
  onInvitePeer,
  onEndCall,
}: CallOverlayProps) {
  const [showInvitePicker, setShowInvitePicker] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const unlockRemoteAudioPlayback = () => {
    const root = stageRef.current;
    if (!root) return;
    root.querySelectorAll('audio').forEach((node) => {
      node.muted = !speakerEnabled;
      node.volume = speakerEnabled ? 1 : 0;
      void node.play().then(() => setAutoplayBlocked(false)).catch(() => {});
    });
  };

  // Incoming Call Screen
  if (incomingCall && !activeCall) {
    return (
      <div className="fixed inset-0 z-50 bg-[#0B141A]/95 backdrop-blur-md flex flex-col items-center justify-between py-14 px-6 text-white">
        <div className="text-center space-y-2">
          <p className="text-xs font-medium text-[#00A884] tracking-wide">
            Incoming Mirex {incomingCall.mode === 'group' ? 'Group ' : ''}
            {incomingCall.type === 'video' ? 'Video' : 'Voice'} Call
          </p>
          <h2 className="font-display text-2xl font-bold">{incomingCall.title}</h2>
          <p className="text-sm text-[#8696A0]">
            from {incomingCall.hostName}
          </p>
        </div>

        <div className="relative flex items-center justify-center">
          <div className="w-32 h-32 rounded-full bg-[#00A884]/20 animate-ping absolute" />
          <Avatar name={incomingCall.title} size="xl" />
        </div>

        <div className="flex items-center gap-12">
          <button
            type="button"
            onClick={() => void onDeclineIncoming()}
            className="flex flex-col items-center gap-2 cursor-pointer"
          >
            <span className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-700 flex items-center justify-center shadow-lg">
              <PhoneOff className="w-7 h-7" />
            </span>
            <span className="text-xs text-white/80">Decline</span>
          </button>

          <button
            type="button"
            onClick={() => void onAcceptIncoming()}
            className="flex flex-col items-center gap-2 cursor-pointer"
          >
            <span className="w-16 h-16 rounded-full bg-[#00A884] hover:bg-[#008F6F] flex items-center justify-center shadow-lg">
              {incomingCall.type === 'video' ? (
                <Video className="w-7 h-7" />
              ) : (
                <Phone className="w-7 h-7" />
              )}
            </span>
            <span className="text-xs text-white/80">Accept</span>
          </button>
        </div>
      </div>
    );
  }

  if (!activeCall) return null;

  const peerList = Object.values(remotePeers);
  const isGroup = activeCall.mode === 'group' || peerList.length > 1;
  const hasLocalVideo = Boolean(
    camEnabled && localStream && localStream.getVideoTracks().some((t) => t.enabled)
  );

  const invitableContacts = contacts.filter((c) => {
    const uid = c.linkedUid || `contact_${c.id}`;
    return !activeCall.participantIds.includes(uid);
  });

  const hasAnyRemoteAudioTrack = peerList.some(
    (p) => Boolean(p.stream && p.stream.getAudioTracks().some((t) => t.readyState === 'live'))
  );
  const isRemoteAudioHealthy = Boolean(
    remoteAudioReceiving || remoteAudioLevel > 0.01 || hasAnyRemoteAudioTrack
  );

  return (
    <div ref={stageRef} className="fixed inset-0 z-50 bg-[#0B141A] text-white flex flex-col justify-between">
      {/* Dedicated always-active <audio> playback elements for every remote peer */}
      {peerList.map((peer) => (
        <RemoteAudioElement
          key={`audio_${peer.uid}`}
          stream={peer.stream}
          speakerEnabled={speakerEnabled}
          onPlaybackBlocked={() => setAutoplayBlocked(true)}
          onPlaybackStarted={() => setAutoplayBlocked(false)}
        />
      ))}

      {/* Top Call Bar */}
      <div className="px-4 py-3.5 flex items-center justify-between gap-3 bg-gradient-to-b from-black/70 to-transparent z-10">
        <div className="min-w-0">
          <h2 className="font-display font-bold text-base truncate">
            {activeCall.title}
          </h2>
          <p className="text-xs text-[#8696A0] tabular-nums">
            {callPhase === 'connecting'
              ? 'Connecting...'
              : callPhase === 'ringing'
                ? 'Ringing...'
                : `Connected · ${formatCallDuration(durationSec)}`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowInvitePicker(true)}
          aria-label="Add participant to call"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium cursor-pointer shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          Add
        </button>
      </div>

      {/* Live Audio Debug HUD + Autoplay Unlock Banner */}
      <div className="mx-4 flex flex-wrap items-center justify-center gap-2 z-10">
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
            micEnabled
              ? 'bg-[#00A884]/20 text-[#25D366] border-[#00A884]/40'
              : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
          }`}
        >
          {micEnabled ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
          Mic: {micEnabled ? 'ON' : 'OFF'}
        </span>
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
            isRemoteAudioHealthy && speakerEnabled
              ? 'bg-[#00A884]/20 text-[#25D366] border-[#00A884]/40'
              : 'bg-amber-500/15 text-amber-200 border-amber-500/35'
          }`}
        >
          <Volume2 className="w-3 h-3" />
          Remote Audio: {isRemoteAudioHealthy && speakerEnabled ? 'Receiving' : 'No Audio'}
        </span>
        {autoplayBlocked && (
          <button
            type="button"
            onClick={unlockRemoteAudioPlayback}
            className="px-3 py-1 rounded-full bg-[#25D366] text-[#053322] text-[11px] font-bold cursor-pointer animate-pulse"
          >
            Tap to Enable Sound
          </button>
        )}
      </div>

      {mediaNotice && (
        <div className="mx-4 mt-1.5 px-3.5 py-2 rounded-xl bg-white/10 text-xs text-center text-amber-200 z-10">
          {mediaNotice}
        </div>
      )}

      {/* Main Stage: 1-on-1 or Group Grid */}
      <div className="flex-1 relative overflow-hidden p-3 flex items-center justify-center">
        {isGroup ? (
          <div
            className={`w-full h-full max-w-5xl grid gap-3 ${
              peerList.length <= 1
                ? 'grid-cols-1 sm:grid-cols-2'
                : peerList.length <= 3
                  ? 'grid-cols-2'
                  : 'grid-cols-2 sm:grid-cols-3'
            }`}
          >
            {/* Self Tile */}
            <div
              className={`relative rounded-2xl overflow-hidden bg-[#1F2C34] flex items-center justify-center transition-all ${
                localAudioLevel > 0.05 ? 'ring-2 ring-[#00A884]' : ''
              }`}
            >
              {hasLocalVideo ? (
                <VideoStreamTile stream={localStream} muted mirror />
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <Avatar
                    name={userPublic.displayName}
                    photoUrl={userPublic.photoUrl}
                    size="lg"
                  />
                  <span className="text-xs text-white/80">You</span>
                </div>
              )}
              <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between">
                <span className="text-xs font-medium bg-black/50 px-2.5 py-1 rounded-lg">
                  You
                </span>
                {!micEnabled && (
                  <span className="p-1.5 rounded-full bg-rose-600/90">
                    <MicOff className="w-3.5 h-3.5" />
                  </span>
                )}
              </div>
            </div>

            {/* Remote Group Tiles */}
            {peerList.map((peer) => {
              const hasRemoteVideo = Boolean(
                peer.stream && peer.stream.getVideoTracks().length > 0 && peer.camEnabled
              );
              return (
                <div
                  key={peer.uid}
                  className="relative rounded-2xl overflow-hidden bg-[#1F2C34] flex items-center justify-center"
                >
                  {peer.stream && (
                    <VideoStreamTile
                      stream={peer.stream}
                      muted
                    />
                  )}
                  {!hasRemoteVideo && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#1F2C34]">
                      <Avatar
                        name={peer.displayName}
                        photoUrl={peer.photoUrl}
                        size="lg"
                      />
                      <span className="text-xs text-white/75">
                        {peer.stream ? 'Audio connected' : 'Ringing...'}
                      </span>
                    </div>
                  )}
                  <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between">
                    <span className="text-xs font-medium bg-black/50 px-2.5 py-1 rounded-lg truncate">
                      {peer.displayName}
                    </span>
                    {!peer.micEnabled && (
                      <span className="p-1.5 rounded-full bg-rose-600/90">
                        <MicOff className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* 1-on-1 Call Stage */
          <div className="w-full h-full max-w-4xl relative rounded-2xl overflow-hidden bg-[#182229] flex items-center justify-center">
            {peerList[0]?.stream && activeCall.type === 'video' ? (
              <VideoStreamTile
                stream={peerList[0].stream}
                muted
              />
            ) : (
              <div className="flex flex-col items-center gap-4 text-center px-6">
                <div
                  className={`rounded-full p-2 transition-all ${
                    localAudioLevel > 0.05 || remoteAudioLevel > 0.04 ? 'ring-4 ring-[#00A884]/50' : ''
                  }`}
                >
                  <Avatar
                    name={peerList[0]?.displayName || activeCall.title}
                    photoUrl={peerList[0]?.photoUrl}
                    size="xl"
                  />
                </div>
                <div>
                  <h3 className="font-display text-xl font-bold">
                    {peerList[0]?.displayName || activeCall.title}
                  </h3>
                  <p className="text-sm text-[#8696A0] mt-1 tabular-nums">
                    {callPhase === 'connecting'
                      ? 'Connecting...'
                      : callPhase === 'ringing'
                        ? 'Ringing...'
                        : `Connected · ${formatCallDuration(durationSec)}`}
                  </p>
                </div>
              </div>
            )}

            {/* Local Picture-in-Picture Preview */}
            {hasLocalVideo && (
              <div className="absolute bottom-4 right-4 w-28 sm:w-36 aspect-[3/4] rounded-2xl overflow-hidden bg-black shadow-2xl border border-white/20">
                <VideoStreamTile stream={localStream} muted mirror />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Ergonomic Call Controls */}
      <div className="px-4 py-5 bg-gradient-to-t from-black/80 to-transparent flex items-center justify-center gap-4 sm:gap-6 z-10">
        <button
          type="button"
          onClick={() => {
            onToggleSpeaker();
            unlockRemoteAudioPlayback();
          }}
          aria-label={speakerEnabled ? 'Mute speaker' : 'Unmute speaker'}
          className="flex flex-col items-center gap-1 cursor-pointer"
        >
          <span
            className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
              speakerEnabled ? 'bg-white/15 text-white' : 'bg-white text-[#111B21]'
            }`}
          >
            {speakerEnabled ? (
              <Volume2 className="w-5 h-5" />
            ) : (
              <VolumeX className="w-5 h-5" />
            )}
          </span>
          <span className="text-[10px] text-white/75">
            {speakerEnabled ? 'Speaker' : 'Muted'}
          </span>
        </button>

        {camEnabled && (
          <button
            type="button"
            onClick={() => void onSwitchCamera()}
            aria-label="Switch camera"
            className="flex flex-col items-center gap-1 cursor-pointer"
          >
            <span className="w-12 h-12 rounded-full bg-white/15 text-white flex items-center justify-center hover:bg-white/25">
              <RefreshCw className="w-5 h-5" />
            </span>
            <span className="text-[10px] text-white/75">Flip</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => void onToggleCamera()}
          aria-label={camEnabled ? 'Turn camera off' : 'Turn camera on'}
          className="flex flex-col items-center gap-1 cursor-pointer"
        >
          <span
            className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
              camEnabled ? 'bg-white/15 text-white' : 'bg-white text-[#111B21]'
            }`}
          >
            {camEnabled ? (
              <Video className="w-5 h-5" />
            ) : (
              <VideoOff className="w-5 h-5" />
            )}
          </span>
          <span className="text-[10px] text-white/75">
            {camEnabled ? 'Camera' : 'Cam Off'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => void onToggleMic()}
          aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
          className="flex flex-col items-center gap-1 cursor-pointer"
        >
          <span
            className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
              micEnabled ? 'bg-white/15 text-white' : 'bg-rose-600 text-white'
            }`}
          >
            {micEnabled ? (
              <Mic className="w-5 h-5" />
            ) : (
              <MicOff className="w-5 h-5" />
            )}
          </span>
          <span className="text-[10px] text-white/75">
            {micEnabled ? 'Mic ON' : 'Muted'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => void onEndCall()}
          aria-label="End call"
          className="flex flex-col items-center gap-1 cursor-pointer"
        >
          <span className="w-14 h-12 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow-lg">
            <PhoneOff className="w-5 h-5" />
          </span>
          <span className="text-[10px] text-rose-300">End</span>
        </button>
      </div>

      {/* Add Participant to Active Call Modal */}
      {showInvitePicker && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="max-w-sm w-full bg-[#202C33] rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
              <span className="font-display font-semibold text-sm">
                Add Participant to Call
              </span>
              <button
                type="button"
                onClick={() => setShowInvitePicker(false)}
                className="p-1 rounded-full hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 max-h-72 overflow-y-auto space-y-1">
              {invitableContacts.length === 0 ? (
                <p className="text-xs text-[#8696A0] text-center py-4">
                  All saved contacts are already in this call.
                </p>
              ) : (
                invitableContacts.map((c) => {
                  const uid = c.linkedUid || `contact_${c.id}`;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        void onInvitePeer(uid, c.name);
                        setShowInvitePicker(false);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[#2A3942] text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={c.name} photoUrl={c.photoUrl} size="xs" />
                        <span className="text-sm font-medium truncate">{c.name}</span>
                      </div>
                      <UserPlus className="w-4 h-4 text-[#00A884]" />
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
