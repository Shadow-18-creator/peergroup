import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  Check,
  Circle,
  Clock,
  Copy,
  Link2,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Send,
  Share2,
  Shield,
  Smile,
  Star,
  Unlock,
  UserCheck,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import {
  mockVideoProvider,
  type LiveRoomConfig,
  type LiveRoomParticipant,
  type LiveWaitingPeer,
} from '../services/videoProvider';
import {
  broadcastRoomReaction,
  realtimeClient,
} from '../services/realtimeClient';
import { PeerAvatar } from './PeerAvatar';
import { StudyAvatar3D } from './StudyAvatar3D';
import { apiRequest, uploadMediaFile } from '../services/apiClient';
import { ZegoExpressEngine } from 'zego-express-engine-webrtc';
import {
  buildZegoMainStreamId,
  buildZegoScreenStreamId,
  fetchZegoRoomToken,
  isZegoScreenStreamId,
  sanitizeZegoRoomId,
} from '../services/zegoClient';
import {
  buildMeetingInviteText,
  buildMeetingInviteUrl,
  copyTextToClipboard,
} from '../utils/shareMeeting';

interface LiveVideoRoomProps {
  config: LiveRoomConfig;
  currentUser: { id: string; name: string; photoUrl: string };
  onLeave: (completionSummary?: {
    markCompleted: boolean;
    rating?: number;
    reviewComment?: string;
    personalNotes?: string;
    endSession?: boolean;
  }) => void;
}

interface RoomChatMessage {
  id: string;
  author: string;
  text: string;
  time: string;
}

interface FloatingReaction {
  id: string;
  peerId: string;
  emoji: string;
  offsetX: number;
}

const REACTION_OPTIONS = [
  { emoji: '👍', label: 'Thumbs up' },
  { emoji: '👏', label: 'Clap' },
  { emoji: '❤️', label: 'Heart' },
  { emoji: '😂', label: 'Laugh' },
  { emoji: '🎉', label: 'Celebrate' },
  { emoji: '💡', label: 'Idea' },
  { emoji: '❓', label: 'Question' },
] as const;

function formatTimer(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function RemoteMediaView({
  stream,
  kind,
  className,
}: {
  stream: MediaStream;
  kind: 'video' | 'audio';
  className?: string;
}) {
  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = mediaRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    el.play().catch(() => {});
  }, [stream]);

  if (kind === 'audio') {
    return (
      <audio
        ref={(node) => {
          mediaRef.current = node;
          if (node && node.srcObject !== stream) {
            node.srcObject = stream;
            node.play().catch(() => {});
          }
        }}
        autoPlay
        playsInline
        className="sr-only"
      />
    );
  }

  return (
    <video
      ref={(node) => {
        mediaRef.current = node;
        if (node && node.srcObject !== stream) {
          node.srcObject = stream;
          node.play().catch(() => {});
        }
      }}
      autoPlay
      playsInline
      muted
      className={className}
    />
  );
}

export function LiveVideoRoom({
  config,
  currentUser,
  onLeave,
}: LiveVideoRoomProps) {
  const connection = useMemo(
    () => mockVideoProvider.connect(config, currentUser),
    [config, currentUser]
  );

  const [participants, setParticipants] = useState<LiveRoomParticipant[]>(
    connection.initialParticipants
  );
  const participantsRef = useRef(participants);
  participantsRef.current = participants;
  const [waitingRoom, setWaitingRoom] = useState<LiveWaitingPeer[]>(
    connection.initialWaitingRoom
  );
  const [micOn, setMicOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);
  const [screenSharing, setScreenSharing] = useState(false);
  const [recordingPlaceholder, setRecordingPlaceholder] = useState(false);
  const [roomLocked, setRoomLocked] = useState(false);
  const [waitingRoomEnabled, setWaitingRoomEnabled] = useState(true);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [hasLocalVideoTrack, setHasLocalVideoTrack] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [reactionPickerOpen, setReactionPickerOpen] = useState(false);
  const [activeReactions, setActiveReactions] = useState<FloatingReaction[]>([]);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareCopiedKind, setShareCopiedKind] = useState<'link' | 'invite' | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [remoteScreenShare, setRemoteScreenShare] = useState<{
    peerId: string;
    peerName: string;
    stream: MediaStream;
  } | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);
  const recordingStartedAtRef = useRef<number>(0);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audioSendersRef = useRef<Map<string, RTCRtpSender>>(new Map());
  const cameraSendersRef = useRef<Map<string, RTCRtpSender>>(new Map());
  const screenSendersRef = useRef<Map<string, RTCRtpSender>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const makingOfferRef = useRef<Map<string, boolean>>(new Map());
  const iceServersRef = useRef<RTCIceServer[]>([
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ]);
  const peerMediaStateRef = useRef<
    Map<
      string,
      { micOn: boolean; cameraOn: boolean; screenSharing: boolean; screenStreamId: string | null }
    >
  >(new Map());
  const zegoEngineRef = useRef<ZegoExpressEngine | null>(null);
  const zegoActiveRef = useRef(false);
  const zegoLoggedInRef = useRef(false);
  const zegoUserIdRef = useRef<string>(currentUser.id);
  const zegoMainPublishedRef = useRef(false);
  const zegoScreenPublishedRef = useRef(false);
  const zegoPlayingStreamsRef = useRef<
    Map<string, { peerId: string; isScreen: boolean }>
  >(new Map());
  const hadRealPeersRef = useRef(false);
  const micOnRef = useRef(micOn);
  const cameraOnRef = useRef(cameraOn);
  const screenSharingRef = useRef(screenSharing);
  micOnRef.current = micOn;
  cameraOnRef.current = cameraOn;
  screenSharingRef.current = screenSharing;
  const reactionPickerRef = useRef<HTMLDivElement | null>(null);
  const reactionButtonRef = useRef<HTMLButtonElement | null>(null);
  const reactionItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const reactionTimersRef = useRef<number[]>([]);

  const [sidePanel, setSidePanel] = useState<'chat' | 'participants' | 'host'>('chat');
  const [sidePanelOpen, setSidePanelOpen] = useState(true);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [endedByHostName, setEndedByHostName] = useState<string | null>(null);
  const sidePanelOpenRef = useRef(sidePanelOpen);
  const sidePanelTabRef = useRef(sidePanel);
  sidePanelOpenRef.current = sidePanelOpen;
  sidePanelTabRef.current = sidePanel;
  const sidePanelRef = useRef<HTMLElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const chatMessagesEndRef = useRef<HTMLDivElement | null>(null);
  const isRoomHost = config.isCurrentUserHost || config.hostPeerId === currentUser.id;
  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState<RoomChatMessage[]>([
    {
      id: 'sys-1',
      author: config.hostName,
      text: `Welcome to ${config.title}! Live WebRTC audio/video & room chat are connected.`,
      time: '00:00',
    },
  ]);
  const [hostNotice, setHostNotice] = useState<string | null>(null);

  // Post-session leave & rating modal
  const [leavePromptOpen, setLeavePromptOpen] = useState(false);
  const [markCompleted, setMarkCompleted] = useState(true);
  const [rating, setRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [personalNotes, setPersonalNotes] = useState('');

  useEffect(() => {
    if (sidePanelOpen && sidePanel === 'chat') {
      setUnreadChatCount(0);
      chatMessagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages.length, sidePanelOpen, sidePanel]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const sendMediaState = useCallback(
    (overrides?: {
      micOn?: boolean;
      cameraOn?: boolean;
      screenSharing?: boolean;
      screenStreamId?: string | null;
    }) => {
      realtimeClient.send({
        type: 'room:media-state',
        roomId: config.roomId,
        peerId: currentUser.id,
        micOn: overrides?.micOn ?? micOnRef.current,
        cameraOn: overrides?.cameraOn ?? cameraOnRef.current,
        screenSharing: overrides?.screenSharing ?? screenSharingRef.current,
        screenStreamId:
          overrides?.screenStreamId !== undefined
            ? overrides.screenStreamId
            : screenStreamRef.current?.id ?? null,
      });
    },
    [config.roomId, currentUser.id]
  );

  const renegotiatePeer = useCallback(
    async (remotePeerId: string, pc: RTCPeerConnection) => {
      if (makingOfferRef.current.get(remotePeerId)) return;
      if (pc.signalingState !== 'stable') return;
      makingOfferRef.current.set(remotePeerId, true);
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (pc.localDescription) {
          realtimeClient.send({
            type: 'rtc:offer',
            roomId: config.roomId,
            targetPeerId: remotePeerId,
            payload: pc.localDescription,
          });
        }
      } catch {
        // Ignore transient signaling collision
      } finally {
        makingOfferRef.current.set(remotePeerId, false);
      }
    },
    [config.roomId]
  );

  const syncTracksToPeer = useCallback(
    (remotePeerId: string, pc: RTCPeerConnection, shouldRenegotiate: boolean) => {
      let changed = false;
      const stream = localStreamRef.current;
      const audioTrack = stream?.getAudioTracks()[0] ?? null;
      const videoTrack = stream?.getVideoTracks()[0] ?? null;

      if (audioTrack) {
        const existingAudio = audioSendersRef.current.get(remotePeerId);
        if (existingAudio) {
          if (existingAudio.track !== audioTrack) {
            existingAudio.replaceTrack(audioTrack).catch(() => {});
          }
        } else if (stream) {
          audioSendersRef.current.set(remotePeerId, pc.addTrack(audioTrack, stream));
          changed = true;
        }
      }

      const existingCam = cameraSendersRef.current.get(remotePeerId);
      if (videoTrack && stream) {
        if (existingCam) {
          if (existingCam.track !== videoTrack) {
            existingCam.replaceTrack(videoTrack).catch(() => {});
          }
        } else {
          cameraSendersRef.current.set(remotePeerId, pc.addTrack(videoTrack, stream));
          changed = true;
        }
      } else if (existingCam && existingCam.track) {
        existingCam.replaceTrack(null).catch(() => {});
      }

      const scrStream = screenStreamRef.current;
      const scrTrack = scrStream?.getVideoTracks()[0] ?? null;
      const existingScr = screenSendersRef.current.get(remotePeerId);
      if (scrTrack && scrStream) {
        if (existingScr) {
          if (existingScr.track !== scrTrack) {
            existingScr.replaceTrack(scrTrack).catch(() => {});
          }
        } else {
          screenSendersRef.current.set(remotePeerId, pc.addTrack(scrTrack, scrStream));
          changed = true;
        }
      } else if (existingScr) {
        try {
          pc.removeTrack(existingScr);
          changed = true;
        } catch {
          // Ignore if already removed
        }
        screenSendersRef.current.delete(remotePeerId);
      }

      if (changed && shouldRenegotiate) {
        void renegotiatePeer(remotePeerId, pc);
      }
    },
    [renegotiatePeer]
  );

  const syncTracksToAllPeers = useCallback(
    (shouldRenegotiate = true) => {
      for (const [peerId, pc] of peerConnectionsRef.current.entries()) {
        syncTracksToPeer(peerId, pc, shouldRenegotiate);
      }
    },
    [syncTracksToPeer]
  );

  // Fetch STUN/TURN ICE config on room mount
  useEffect(() => {
    let active = true;
    apiRequest<{ iceServers?: RTCIceServer[] }>('/api/rtc/config')
      .then((res) => {
        if (active && Array.isArray(res.iceServers) && res.iceServers.length > 0) {
          iceServersRef.current = res.iceServers;
        }
      })
      .catch(() => {
        // Keep default public STUN servers when offline
      });
    return () => {
      active = false;
    };
  }, []);

  const stopLocalScreenShare = useCallback(() => {
    const zg = zegoEngineRef.current;
    if (zg && zegoScreenPublishedRef.current) {
      try {
        zg.stopPublishingStream(buildZegoScreenStreamId(config.roomId, zegoUserIdRef.current));
      } catch {
        // Ignore if already stopped
      }
      zegoScreenPublishedRef.current = false;
    }
    if (screenStreamRef.current) {
      if (zg) {
        try {
          zg.destroyStream(screenStreamRef.current);
        } catch {
          // Ignore if stream already destroyed by SDK
        }
      }
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    setScreenStream(null);
    setScreenSharing(false);
    if (!zg) {
      syncTracksToAllPeers(true);
    }
    sendMediaState({ screenSharing: false, screenStreamId: null });
  }, [config.roomId, sendMediaState, syncTracksToAllPeers]);

  // Initialize ZEGOCLOUD SFU when configured on server, then acquire local media with graceful fallback
  useEffect(() => {
    let active = true;
    async function initMedia() {
      let zg: ZegoExpressEngine | null = null;
      try {
        const tokenRes = await fetchZegoRoomToken(config.roomId);
        if (
          active &&
          tokenRes.configured &&
          tokenRes.appId &&
          tokenRes.token &&
          (tokenRes.serverUrls?.length || tokenRes.serverUrl)
        ) {
          const zegoUserId = tokenRes.userId || currentUser.id;
          const serverEndpoints = tokenRes.serverUrls?.length
            ? tokenRes.serverUrls
            : tokenRes.serverUrl!;
          zg = new ZegoExpressEngine(tokenRes.appId, serverEndpoints);
          zegoEngineRef.current = zg;
          zegoActiveRef.current = true;
          zegoUserIdRef.current = zegoUserId;

          zg.on('roomStreamUpdate', async (_roomID, updateType, streamList) => {
            if (!active || !zegoEngineRef.current) return;
            if (updateType === 'ADD') {
              for (const info of streamList) {
                const remotePeerId = info.user?.userID || '';
                if (!remotePeerId || remotePeerId === zegoUserIdRef.current) continue;
                try {
                  const remoteStream = await zg!.startPlayingStream(info.streamID);
                  if (!active) {
                    zg!.stopPlayingStream(info.streamID);
                    continue;
                  }
                  const isScreen = isZegoScreenStreamId(info.streamID);
                  zegoPlayingStreamsRef.current.set(info.streamID, {
                    peerId: remotePeerId,
                    isScreen,
                  });
                  const peerName =
                    participantsRef.current.find((p) => p.id === remotePeerId)?.name ||
                    info.user?.userName ||
                    'Peer';
                  if (isScreen) {
                    setRemoteScreenShare({
                      peerId: remotePeerId,
                      peerName,
                      stream: remoteStream,
                    });
                  } else {
                    hadRealPeersRef.current = true;
                    setRemoteStreams((prev) => ({
                      ...prev,
                      [remotePeerId]: remoteStream,
                    }));
                    setParticipants((prev) => {
                      if (prev.some((p) => p.id === remotePeerId)) return prev;
                      return [
                        ...prev,
                        {
                          id: remotePeerId,
                          name: peerName,
                          photoUrl: '',
                          micOn: true,
                          cameraOn: remoteStream.getVideoTracks().length > 0,
                          isSpeaking: false,
                          isHost: remotePeerId === config.hostPeerId,
                        },
                      ];
                    });
                  }
                } catch {
                  // Ignore transient play failure; WebSocket presence still keeps participant visible
                }
              }
            } else if (updateType === 'DELETE') {
              for (const info of streamList) {
                try {
                  zg!.stopPlayingStream(info.streamID);
                } catch {
                  // Ignore if already stopped
                }
                const meta = zegoPlayingStreamsRef.current.get(info.streamID);
                zegoPlayingStreamsRef.current.delete(info.streamID);
                const remotePeerId = meta?.peerId || info.user?.userID || '';
                const isScreen = meta?.isScreen ?? isZegoScreenStreamId(info.streamID);
                if (isScreen) {
                  setRemoteScreenShare((curr) =>
                    curr?.peerId === remotePeerId ? null : curr
                  );
                } else {
                  setRemoteStreams((prev) => {
                    if (!prev[remotePeerId]) return prev;
                    const next = { ...prev };
                    delete next[remotePeerId];
                    return next;
                  });
                }
              }
            }
          });

          zg.on('remoteCameraStatusUpdate', (streamID, status) => {
            if (!active) return;
            const meta = zegoPlayingStreamsRef.current.get(streamID);
            if (!meta || meta.isScreen) return;
            const isOpen = status === 'OPEN';
            setParticipants((prev) =>
              prev.map((p) => (p.id === meta.peerId ? { ...p, cameraOn: isOpen } : p))
            );
          });

          zg.on('remoteMicStatusUpdate', (streamID, status) => {
            if (!active) return;
            const meta = zegoPlayingStreamsRef.current.get(streamID);
            if (!meta || meta.isScreen) return;
            const isOpen = status === 'OPEN';
            setParticipants((prev) =>
              prev.map((p) => (p.id === meta.peerId ? { ...p, micOn: isOpen } : p))
            );
          });

          zg.on('screenSharingEnded', () => {
            if (!active) return;
            stopLocalScreenShare();
          });

          const loggedIn = await zg.loginRoom(
            sanitizeZegoRoomId(config.roomId),
            tokenRes.token,
            { userID: zegoUserId, userName: currentUser.name },
            { userUpdate: true }
          );
          if (!active) return;
          zegoLoggedInRef.current = loggedIn;
        }
      } catch {
        zegoEngineRef.current = null;
        zegoActiveRef.current = false;
        zegoLoggedInRef.current = false;
        zg = null;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraOn(false);
        setMicOn(false);
        setMediaNotice(
          'Camera & mic preview unavailable in this browser context; joined in avatar mode.'
        );
        return;
      }

      let stream: MediaStream | null = null;
      let lastErr: unknown = null;

      const acquireStream = async (video: boolean, audio: boolean): Promise<MediaStream> => {
        if (zg && zegoActiveRef.current) {
          return zg.createStream({ camera: { video, audio } });
        }
        return navigator.mediaDevices.getUserMedia({ video, audio });
      };

      try {
        stream = await acquireStream(true, true);
      } catch (err) {
        lastErr = err;
        try {
          stream = await acquireStream(true, false);
          if (active) {
            setMicOn(false);
            setMediaNotice('Microphone unavailable — camera connected without audio.');
          }
        } catch (videoErr) {
          lastErr = videoErr;
          try {
            stream = await acquireStream(false, true);
            if (active) {
              setCameraOn(false);
              setMediaNotice('Camera unavailable — microphone connected in avatar mode.');
            }
          } catch (audioErr) {
            lastErr = audioErr;
          }
        }
      }

      if (!active) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }

      if (stream) {
        localStreamRef.current = stream;
        setLocalStream(stream);
        const hasVideo = stream.getVideoTracks().length > 0;
        setHasLocalVideoTrack(hasVideo);
        if (!hasVideo) {
          setCameraOn(false);
        }
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
          localVideoRef.current.play().catch(() => {});
        }
        if (!zegoActiveRef.current) {
          syncTracksToAllPeers(true);
        } else if (zegoEngineRef.current && zegoLoggedInRef.current) {
          try {
            const mainId = buildZegoMainStreamId(config.roomId, zegoUserIdRef.current);
            zegoEngineRef.current.startPublishingStream(mainId, stream);
            zegoMainPublishedRef.current = true;
            zegoEngineRef.current.mutePublishStreamAudio(stream, !micOnRef.current);
          } catch {
            setMediaNotice('Connected to room in avatar mode (unable to start live media publish).');
          }
        }
        sendMediaState({
          micOn: stream.getAudioTracks().length > 0,
          cameraOn: hasVideo,
        });
      } else {
        setCameraOn(false);
        setMicOn(false);
        const errName =
          typeof lastErr === 'object' && lastErr !== null && 'name' in lastErr
            ? String((lastErr as { name?: unknown }).name)
            : '';
        setMediaNotice(
          errName === 'NotAllowedError' || errName === 'PermissionDeniedError'
            ? 'Camera/microphone permission was denied. Allow access in your browser site settings, then click Camera to retry.'
            : 'No camera/microphone detected or device is in use by another app — joined in peer avatar mode.'
        );
      }
    }
    initMedia();

    return () => {
      active = false;
      if (zegoEngineRef.current) {
        const zgEngine = zegoEngineRef.current;
        zegoEngineRef.current = null;
        try {
          if (zegoScreenPublishedRef.current) {
            zgEngine.stopPublishingStream(
              buildZegoScreenStreamId(config.roomId, zegoUserIdRef.current)
            );
          }
          if (zegoMainPublishedRef.current) {
            zgEngine.stopPublishingStream(
              buildZegoMainStreamId(config.roomId, zegoUserIdRef.current)
            );
          }
          for (const streamId of zegoPlayingStreamsRef.current.keys()) {
            zgEngine.stopPlayingStream(streamId);
          }
          if (screenStreamRef.current) zgEngine.destroyStream(screenStreamRef.current);
          if (localStreamRef.current) zgEngine.destroyStream(localStreamRef.current);
          if (zegoLoggedInRef.current) zgEngine.logoutRoom(sanitizeZegoRoomId(config.roomId));
          zgEngine.destroyEngine();
        } catch {
          // Ignore teardown errors on unmount
        }
      }
      zegoActiveRef.current = false;
      zegoLoggedInRef.current = false;
      zegoMainPublishedRef.current = false;
      zegoScreenPublishedRef.current = false;
      zegoPlayingStreamsRef.current.clear();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      for (const pc of peerConnectionsRef.current.values()) {
        pc.close();
      }
      peerConnectionsRef.current.clear();
      audioSendersRef.current.clear();
      cameraSendersRef.current.clear();
      screenSendersRef.current.clear();
      pendingIceRef.current.clear();
      makingOfferRef.current.clear();
      for (const timer of reactionTimersRef.current) {
        window.clearTimeout(timer);
      }
      reactionTimersRef.current = [];
    };
  }, []);

  const spawnReactionBubble = useCallback(
    (peerId: string, emoji: string, id?: string) => {
      const reactionId =
        id || `react-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const offsetX = Math.round((Math.random() - 0.5) * 48);
      setActiveReactions((prev) => [
        ...prev.slice(-24),
        { id: reactionId, peerId, emoji, offsetX },
      ]);
      const timer = window.setTimeout(() => {
        setActiveReactions((prev) => prev.filter((item) => item.id !== reactionId));
      }, 2200);
      reactionTimersRef.current.push(timer);
    },
    []
  );

  useEffect(() => {
    if (!shareModalOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        setShareModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shareModalOpen]);

  // Focus first reaction item when picker opens and close on outside click / Escape
  useEffect(() => {
    if (!reactionPickerOpen) return;

    const frame = window.requestAnimationFrame(() => {
      reactionItemRefs.current[0]?.focus();
    });

    const handlePointerDown = (ev: PointerEvent) => {
      const target = ev.target as Node | null;
      if (!target) return;
      if (
        reactionPickerRef.current?.contains(target) ||
        reactionButtonRef.current?.contains(target)
      ) {
        return;
      }
      setReactionPickerOpen(false);
    };

    const handleWindowKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        setReactionPickerOpen(false);
        reactionButtonRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleWindowKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleWindowKeyDown);
    };
  }, [reactionPickerOpen]);

  // Attach local MediaStream whenever the <video> element mounts or stream/camera state updates
  const attachLocalVideo = (node: HTMLVideoElement | null) => {
    localVideoRef.current = node;
    if (node && localStream && cameraOn && node.srcObject !== localStream) {
      node.srcObject = localStream;
      node.play().catch(() => {});
    }
  };

  useEffect(() => {
    const el = localVideoRef.current;
    if (!el) return;
    if (cameraOn && localStream) {
      if (el.srcObject !== localStream) {
        el.srcObject = localStream;
      }
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [cameraOn, localStream, hasLocalVideoTrack]);

  // Attach screen share MediaStream whenever the screen <video> element mounts
  const attachScreenVideo = (node: HTMLVideoElement | null) => {
    screenVideoRef.current = node;
    if (node && screenStream && screenSharing && node.srcObject !== screenStream) {
      node.srcObject = screenStream;
      node.play().catch(() => {});
    }
  };

  useEffect(() => {
    const el = screenVideoRef.current;
    if (!el) return;
    if (screenSharing && screenStream) {
      if (el.srcObject !== screenStream) {
        el.srcObject = screenStream;
      }
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [screenSharing, screenStream]);

  // Sync live track mute states & broadcast to room
  useEffect(() => {
    const stream = localStreamRef.current;
    if (stream) {
      stream.getAudioTracks().forEach((t) => {
        t.enabled = micOn;
      });
      stream.getVideoTracks().forEach((t) => {
        t.enabled = cameraOn;
      });
      if (zegoEngineRef.current && zegoActiveRef.current && zegoMainPublishedRef.current) {
        try {
          zegoEngineRef.current.mutePublishStreamAudio(stream, !micOn);
        } catch {
          // Ignore if stream was just destroyed
        }
      }
    }
    setParticipants((prev) =>
      prev.map((p) => (p.id === currentUser.id ? { ...p, micOn, cameraOn } : p))
    );
    sendMediaState({ micOn, cameraOn });
  }, [micOn, cameraOn, currentUser.id, sendMediaState]);

  // Real WebSocket room chat, presence, media state, host controls & WebRTC SDP/ICE signaling
  useEffect(() => {
    realtimeClient.send({
      type: 'room:join',
      roomId: config.roomId,
      userId: currentUser.id,
      userName: currentUser.name,
      userPhotoUrl: currentUser.photoUrl,
    });

    const flushPendingIce = async (remotePeerId: string, pc: RTCPeerConnection) => {
      const queued = pendingIceRef.current.get(remotePeerId);
      if (!queued || queued.length === 0) return;
      pendingIceRef.current.set(remotePeerId, []);
      for (const candidate of queued) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore stale candidate
        }
      }
    };

    const cleanupPeer = (remotePeerId: string) => {
      const pc = peerConnectionsRef.current.get(remotePeerId);
      if (pc) {
        pc.close();
        peerConnectionsRef.current.delete(remotePeerId);
      }
      audioSendersRef.current.delete(remotePeerId);
      cameraSendersRef.current.delete(remotePeerId);
      screenSendersRef.current.delete(remotePeerId);
      pendingIceRef.current.delete(remotePeerId);
      makingOfferRef.current.delete(remotePeerId);
      peerMediaStateRef.current.delete(remotePeerId);
      setRemoteStreams((prev) => {
        if (!(remotePeerId in prev)) return prev;
        const next = { ...prev };
        delete next[remotePeerId];
        return next;
      });
      setRemoteScreenShare((prev) =>
        prev?.peerId === remotePeerId ? null : prev
      );
    };

    const createRtcPeer = (remotePeerId: string): RTCPeerConnection => {
      const existing = peerConnectionsRef.current.get(remotePeerId);
      if (existing) return existing;
      const pc = new RTCPeerConnection({
        iceServers: iceServersRef.current,
      });

      syncTracksToPeer(remotePeerId, pc, false);

      pc.ontrack = (ev) => {
        const incomingTrack = ev.track;
        const incomingStream = ev.streams[0];
        const knownScreenId = peerMediaStateRef.current.get(remotePeerId)?.screenStreamId;

        if (
          incomingTrack.kind === 'video' &&
          incomingStream &&
          knownScreenId &&
          incomingStream.id === knownScreenId
        ) {
          setRemoteScreenShare({
            peerId: remotePeerId,
            peerName:
              participantsRef.current.find((p) => p.id === remotePeerId)?.name || 'Peer',
            stream: new MediaStream([incomingTrack]),
          });
          incomingTrack.addEventListener('ended', () => {
            setRemoteScreenShare((curr) =>
              curr?.peerId === remotePeerId ? null : curr
            );
          });
          return;
        }

        setRemoteStreams((prev) => {
          const prevStream = prev[remotePeerId];
          const prevTracks = prevStream ? prevStream.getTracks() : [];

          // If a second live video track arrives from the same peer, treat it as screen share
          if (
            incomingTrack.kind === 'video' &&
            prevTracks.some(
              (t) =>
                t.kind === 'video' &&
                t.id !== incomingTrack.id &&
                t.readyState === 'live'
            )
          ) {
            setRemoteScreenShare({
              peerId: remotePeerId,
              peerName:
                participantsRef.current.find((p) => p.id === remotePeerId)?.name || 'Peer',
              stream: new MediaStream([incomingTrack]),
            });
            incomingTrack.addEventListener('ended', () => {
              setRemoteScreenShare((curr) =>
                curr?.peerId === remotePeerId ? null : curr
              );
            });
            return prev;
          }

          const filtered = prevTracks.filter(
            (t) =>
              t.id !== incomingTrack.id &&
              t.readyState === 'live' &&
              t.kind !== incomingTrack.kind
          );
          return {
            ...prev,
            [remotePeerId]: new MediaStream([...filtered, incomingTrack]),
          };
        });

        incomingTrack.addEventListener('ended', () => {
          setRemoteStreams((prev) => {
            const curr = prev[remotePeerId];
            if (!curr) return prev;
            const remaining = curr
              .getTracks()
              .filter((t) => t.id !== incomingTrack.id && t.readyState === 'live');
            if (remaining.length === 0) {
              const next = { ...prev };
              delete next[remotePeerId];
              return next;
            }
            return { ...prev, [remotePeerId]: new MediaStream(remaining) };
          });
        });
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          realtimeClient.send({
            type: 'rtc:ice-candidate',
            roomId: config.roomId,
            targetPeerId: remotePeerId,
            payload: ev.candidate,
          });
        }
      };

      peerConnectionsRef.current.set(remotePeerId, pc);
      return pc;
    };

    const unsubscribe = realtimeClient.subscribe((event) => {
      if (event.roomId !== config.roomId) return;

      if (event.type === 'room:chat') {
        const senderId = String(event.senderId || '');
        if (senderId === currentUser.id) return;
        setMessages((prev) => [
          ...prev,
          {
            id: String(event.id || `ws-${Date.now()}`),
            author: String(event.authorName || 'Peer'),
            text: String(event.body || ''),
            time: String(event.timestamp || ''),
          },
        ]);
        if (!sidePanelOpenRef.current || sidePanelTabRef.current !== 'chat') {
          setUnreadChatCount((n) => n + 1);
        }
      } else if (event.type === 'room:control') {
        if (event.action === 'mute-all' && !isRoomHost) {
          setMicOn(false);
          setHostNotice('The session host muted participants.');
        } else if (event.action === 'end-session' && !isRoomHost) {
          localStreamRef.current?.getTracks().forEach((t) => t.stop());
          screenStreamRef.current?.getTracks().forEach((t) => t.stop());
          setCameraOn(false);
          setMicOn(false);
          setScreenSharing(false);
          setEndedByHostName(String(event.fromPeerName || config.hostName || 'Session host'));
        }
      } else if (event.type === 'room:reaction') {
        const peerId = String(event.peerId || '');
        const emoji = String(event.emoji || '');
        const id = String(event.id || '');
        if (peerId && emoji && peerId !== currentUser.id) {
          spawnReactionBubble(peerId, emoji, id || undefined);
        }
      } else if (event.type === 'room:presence') {
        const list = Array.isArray(event.participants)
          ? (event.participants as Array<{ id: string; name: string; photoUrl: string }>)
          : [];
        const remotes = list.filter((p) => p.id && p.id !== currentUser.id);
        if (remotes.length > 0) {
          hadRealPeersRef.current = true;
          setParticipants((prev) => {
            const selfTile =
              prev.find((p) => p.id === currentUser.id) ??
              connection.initialParticipants.find((p) => p.id === currentUser.id) ?? {
                id: currentUser.id,
                name: `${currentUser.name} (You)`,
                photoUrl: currentUser.photoUrl,
                isHost: config.isCurrentUserHost,
                micOn: micOnRef.current,
                cameraOn: cameraOnRef.current,
              };
            const remoteTiles: LiveRoomParticipant[] = remotes.map((r) => {
              const existing = prev.find((p) => p.id === r.id);
              const media = peerMediaStateRef.current.get(r.id);
              return {
                id: r.id,
                name: r.name || 'Peer',
                photoUrl: r.photoUrl || existing?.photoUrl || '',
                isHost: r.id === config.hostPeerId,
                micOn: media?.micOn ?? existing?.micOn ?? true,
                cameraOn: media?.cameraOn ?? existing?.cameraOn ?? true,
                isSpeaking: existing?.isSpeaking ?? false,
              };
            });
            return [
              { ...selfTile, micOn: micOnRef.current, cameraOn: cameraOnRef.current },
              ...remoteTiles,
            ];
          });
        } else if (hadRealPeersRef.current) {
          hadRealPeersRef.current = false;
          setParticipants(
            connection.initialParticipants.map((p) =>
              p.id === currentUser.id
                ? { ...p, micOn: micOnRef.current, cameraOn: cameraOnRef.current }
                : p
            )
          );
        }
      } else if (event.type === 'room:media-state') {
        const peerId = String(event.peerId || '');
        if (!peerId || peerId === currentUser.id) return;
        const nextMedia = {
          micOn: Boolean(event.micOn),
          cameraOn: Boolean(event.cameraOn),
          screenSharing: Boolean(event.screenSharing),
          screenStreamId:
            typeof event.screenStreamId === 'string' ? event.screenStreamId : null,
        };
        peerMediaStateRef.current.set(peerId, nextMedia);
        setParticipants((prev) =>
          prev.map((p) =>
            p.id === peerId
              ? { ...p, micOn: nextMedia.micOn, cameraOn: nextMedia.cameraOn }
              : p
          )
        );
        if (!nextMedia.screenSharing) {
          setRemoteScreenShare((curr) => (curr?.peerId === peerId ? null : curr));
        }
      } else if (event.type === 'rtc:peer-joined') {
        const remoteId = String(event.peerId || '');
        if (remoteId && remoteId !== currentUser.id) {
          sendMediaState();
          if (!zegoActiveRef.current && typeof RTCPeerConnection !== 'undefined') {
            const pc = createRtcPeer(remoteId);
            void renegotiatePeer(remoteId, pc);
          }
        }
      } else if (event.type === 'rtc:peer-left') {
        const remoteId = String(event.peerId || '');
        if (remoteId && !zegoActiveRef.current) {
          cleanupPeer(remoteId);
        }
      } else if (
        event.type === 'rtc:offer' &&
        !zegoActiveRef.current &&
        typeof RTCPeerConnection !== 'undefined'
      ) {
        const fromId = String(event.fromPeerId || '');
        const offer = event.payload as RTCSessionDescriptionInit;
        if (fromId && offer) {
          const pc = createRtcPeer(fromId);
          const isPolite = currentUser.id < fromId;
          const offerCollision =
            makingOfferRef.current.get(fromId) || pc.signalingState !== 'stable';
          if (offerCollision && !isPolite) {
            return;
          }
          pc.setRemoteDescription(new RTCSessionDescription(offer))
            .then(() => flushPendingIce(fromId, pc))
            .then(() => pc.createAnswer())
            .then((ans) => pc.setLocalDescription(ans))
            .then(() => {
              if (pc.localDescription) {
                realtimeClient.send({
                  type: 'rtc:answer',
                  roomId: config.roomId,
                  targetPeerId: fromId,
                  payload: pc.localDescription,
                });
              }
            })
            .catch(() => {});
        }
      } else if (event.type === 'rtc:answer') {
        const fromId = String(event.fromPeerId || '');
        const ans = event.payload as RTCSessionDescriptionInit;
        const pc = peerConnectionsRef.current.get(fromId);
        if (pc && ans) {
          pc.setRemoteDescription(new RTCSessionDescription(ans))
            .then(() => flushPendingIce(fromId, pc))
            .catch(() => {});
        }
      } else if (event.type === 'rtc:ice-candidate') {
        const fromId = String(event.fromPeerId || '');
        const candidate = event.payload as RTCIceCandidateInit;
        const pc = peerConnectionsRef.current.get(fromId);
        if (pc && candidate) {
          if (pc.remoteDescription) {
            pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
          } else {
            const list = pendingIceRef.current.get(fromId) ?? [];
            list.push(candidate);
            pendingIceRef.current.set(fromId, list);
          }
        }
      }
    });

    return () => {
      realtimeClient.send({ type: 'room:leave', roomId: config.roomId });
      unsubscribe();
    };
  }, [
    config.roomId,
    config.hostPeerId,
    config.isCurrentUserHost,
    connection.initialParticipants,
    currentUser.id,
    currentUser.name,
    currentUser.photoUrl,
    renegotiatePeer,
    sendMediaState,
    spawnReactionBubble,
    syncTracksToPeer,
  ]);

  const handleSendReaction = (emoji: string) => {
    const reactionId = `react-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    spawnReactionBubble(currentUser.id, emoji, reactionId);
    broadcastRoomReaction({
      id: reactionId,
      roomId: config.roomId,
      peerId: currentUser.id,
      peerName: currentUser.name,
      emoji,
    });
    setReactionPickerOpen(false);
    reactionButtonRef.current?.focus();
  };

  const handlePickerKeyDown = (
    e: ReactKeyboardEvent<HTMLButtonElement>,
    currentIndex: number
  ) => {
    const count = REACTION_OPTIONS.length;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      reactionItemRefs.current[(currentIndex + 1) % count]?.focus();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      reactionItemRefs.current[(currentIndex - 1 + count) % count]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      reactionItemRefs.current[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      reactionItemRefs.current[count - 1]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setReactionPickerOpen(false);
      reactionButtonRef.current?.focus();
    }
  };

  const atCapacity = participants.length >= config.maxParticipants;
  const shareInviteUrl = useMemo(
    () => buildMeetingInviteUrl(config.roomId),
    [config.roomId]
  );

  const handleCopyShare = async (kind: 'link' | 'invite') => {
    const text =
      kind === 'link'
        ? shareInviteUrl
        : buildMeetingInviteText({
            roomId: config.roomId,
            title: config.title,
            topic: config.topic,
            hostName: config.hostName,
          });
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setShareCopiedKind(kind);
      window.setTimeout(() => {
        setShareCopiedKind((prev) => (prev === kind ? null : prev));
      }, 2200);
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${config.title} · PeerGroup`,
          text: buildMeetingInviteText({
            roomId: config.roomId,
            title: config.title,
            topic: config.topic,
            hostName: config.hostName,
          }),
          url: shareInviteUrl,
        });
        return;
      } catch {
        // Fallback to copying link if native share cancelled/unavailable
      }
    }
    await handleCopyShare('link');
  };

  const handleToggleCamera = async () => {
    const zg = zegoEngineRef.current;
    const useZego = Boolean(zg && zegoActiveRef.current);

    if (cameraOn) {
      // Stop video tracks completely so hardware webcam & indicator LED turn off
      const existingVideoTracks = localStreamRef.current?.getVideoTracks() ?? [];
      for (const t of existingVideoTracks) {
        if (useZego && zg && localStreamRef.current && zegoMainPublishedRef.current) {
          try {
            await zg.removeTrack(localStreamRef.current, t);
          } catch {
            // Fallback handled below if stream becomes empty
          }
        }
        t.stop();
        localStreamRef.current?.removeTrack(t);
      }
      const remainingAudio = localStreamRef.current?.getAudioTracks() ?? [];
      if (useZego && zg) {
        if (remainingAudio.length === 0 && localStreamRef.current) {
          if (zegoMainPublishedRef.current) {
            try {
              zg.stopPublishingStream(buildZegoMainStreamId(config.roomId, zegoUserIdRef.current));
            } catch {
              // Ignore if already stopped
            }
            zegoMainPublishedRef.current = false;
          }
          try {
            zg.destroyStream(localStreamRef.current);
          } catch {
            // Ignore if already destroyed
          }
          localStreamRef.current = null;
          setLocalStream(null);
        } else {
          // Keep original Zego-created MediaStream in localStreamRef while updating React preview state
          setLocalStream(remainingAudio.length > 0 ? new MediaStream(remainingAudio) : null);
        }
      } else {
        const audioOnlyStream =
          remainingAudio.length > 0 ? new MediaStream(remainingAudio) : null;
        localStreamRef.current = audioOnlyStream;
        setLocalStream(audioOnlyStream);
        syncTracksToAllPeers(false);
      }
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = null;
      }
      setHasLocalVideoTrack(false);
      setCameraOn(false);
      sendMediaState({ cameraOn: false });
      return;
    }

    const existingVideoTracks = localStreamRef.current?.getVideoTracks() ?? [];
    const hasLiveVideo = existingVideoTracks.some((t) => t.readyState === 'live');
    if (hasLiveVideo) {
      setCameraOn(true);
      setMediaNotice(null);
      sendMediaState({ cameraOn: true });
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaNotice('Camera access is not supported in this browser window.');
      return;
    }

    try {
      if (useZego && zg) {
        const mainId = buildZegoMainStreamId(config.roomId, zegoUserIdRef.current);
        if (localStreamRef.current && zegoMainPublishedRef.current) {
          const videoOnlyStream = await navigator.mediaDevices.getUserMedia({ video: true });
          const newVideoTrack = videoOnlyStream.getVideoTracks()[0];
          if (!newVideoTrack) {
            setMediaNotice('No camera video track detected.');
            return;
          }
          let addedCleanly = false;
          try {
            const addRes = await zg.addTrack(localStreamRef.current, newVideoTrack);
            addedCleanly = !addRes || addRes.errorCode === 0;
          } catch {
            addedCleanly = false;
          }
          if (addedCleanly) {
            if (!localStreamRef.current.getVideoTracks().some((t) => t.id === newVideoTrack.id)) {
              localStreamRef.current.addTrack(newVideoTrack);
            }
            setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
          } else {
            // Fallback: replace published stream via zg.createStream when browser disallows addTrack
            newVideoTrack.stop();
            try {
              zg.stopPublishingStream(mainId);
              zg.destroyStream(localStreamRef.current);
            } catch {
              // Ignore teardown error
            }
            const recreated = await zg.createStream({
              camera: { video: true, audio: micOnRef.current },
            });
            localStreamRef.current = recreated;
            setLocalStream(recreated);
            if (zegoLoggedInRef.current) {
              zg.startPublishingStream(mainId, recreated);
              zegoMainPublishedRef.current = true;
              zg.mutePublishStreamAudio(recreated, !micOnRef.current);
            }
          }
        } else {
          const created = await zg.createStream({
            camera: { video: true, audio: micOnRef.current },
          });
          localStreamRef.current = created;
          setLocalStream(created);
          if (zegoLoggedInRef.current) {
            zg.startPublishingStream(mainId, created);
            zegoMainPublishedRef.current = true;
            zg.mutePublishStreamAudio(created, !micOnRef.current);
          }
        }
        setHasLocalVideoTrack(true);
        setCameraOn(true);
        setMediaNotice(null);
        sendMediaState({ cameraOn: true });
        return;
      }

      const videoOnlyStream = await navigator.mediaDevices.getUserMedia({ video: true });
      const newVideoTrack = videoOnlyStream.getVideoTracks()[0];
      if (!newVideoTrack) {
        setMediaNotice('No camera video track detected.');
        return;
      }
      const existingAudioTracks = localStreamRef.current?.getAudioTracks() ?? [];
      const merged = new MediaStream([...existingAudioTracks, newVideoTrack]);
      localStreamRef.current = merged;
      setLocalStream(merged);
      setHasLocalVideoTrack(true);
      setCameraOn(true);
      setMediaNotice(null);
      syncTracksToAllPeers(true);
      sendMediaState({ cameraOn: true });
    } catch (err) {
      const errName =
        typeof err === 'object' && err !== null && 'name' in err
          ? String((err as { name?: unknown }).name)
          : '';
      setCameraOn(false);
      setMediaNotice(
        errName === 'NotAllowedError' || errName === 'PermissionDeniedError'
          ? 'Camera permission is blocked. Allow camera access in your browser site settings and try again.'
          : 'Could not start camera — make sure no other app is using it.'
      );
    }
  };

  const handleToggleScreenShare = async () => {
    if (screenSharing) {
      stopLocalScreenShare();
      return;
    }

    const zg = zegoEngineRef.current;
    const useZego = Boolean(zg && zegoActiveRef.current);

    if (!useZego && !navigator.mediaDevices?.getDisplayMedia) {
      setMediaNotice(
        'Screen sharing is unavailable in this browser window. Open http://localhost:3000 in Chrome or Edge for full screen sharing.'
      );
      return;
    }

    try {
      const stream =
        useZego && zg
          ? await zg.createStream({ screen: { audio: true, videoQuality: 2 } })
          : await navigator.mediaDevices.getDisplayMedia({
              video: true,
              audio: false,
            });
      screenStreamRef.current = stream;
      setScreenStream(stream);
      setScreenSharing(true);
      setMediaNotice(null);
      sendMediaState({ screenSharing: true, screenStreamId: stream.id });
      if (useZego && zg && zegoLoggedInRef.current) {
        zg.startPublishingStream(
          buildZegoScreenStreamId(config.roomId, zegoUserIdRef.current),
          stream
        );
        zegoScreenPublishedRef.current = true;
      } else {
        syncTracksToAllPeers(true);
      }
      stream.getVideoTracks()[0]?.addEventListener('ended', stopLocalScreenShare);
    } catch (err) {
      const errName =
        typeof err === 'object' && err !== null && 'name' in err
          ? String((err as { name?: unknown }).name)
          : '';
      const errDetail = errName ? ` (${errName})` : '';
      setScreenSharing(false);
      setScreenStream(null);
      setMediaNotice(
        errName === 'NotAllowedError' || errName === 'AbortError'
          ? 'Screen share was cancelled or blocked. If you are using an embedded browser pane, open http://localhost:3000 in Chrome or Edge.'
          : `Native screen sharing is not supported in this embedded browser window${errDetail}. Open http://localhost:3000 in Chrome or Edge to share your screen.`
      );
    }
  };

  const handleSendChat = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    const msg: RoomChatMessage = {
      id: `chat-${Date.now()}`,
      author: `${currentUser.name} (You)`,
      text: trimmed,
      time: formatTimer(elapsedSeconds),
    };
    setMessages((prev) => [...prev, msg]);
    realtimeClient.send({
      type: 'room:chat',
      roomId: config.roomId,
      body: trimmed,
    });
    setChatInput('');
  };

  const handleAdmitPeer = (peer: LiveWaitingPeer) => {
    if (atCapacity) {
      setHostNotice(
        `Room is at maximum capacity (${config.maxParticipants} peers).`
      );
      return;
    }
    setWaitingRoom((prev) => prev.filter((w) => w.id !== peer.id));
    setParticipants((prev) => [
      ...prev,
      {
        id: peer.id,
        name: peer.name,
        photoUrl: peer.photoUrl,
        isHost: false,
        micOn: false,
        cameraOn: true,
      },
    ]);
    setHostNotice(`${peer.name} joined the live room.`);
  };

  const handleDeclinePeer = (peerId: string) => {
    setWaitingRoom((prev) => prev.filter((w) => w.id !== peerId));
  };

  const handleMuteAllPeers = () => {
    setParticipants((prev) =>
      prev.map((p) => (p.isHost ? p : { ...p, micOn: false }))
    );
    realtimeClient.send({
      type: 'room:control',
      roomId: config.roomId,
      action: 'mute-all',
    });
    setHostNotice('All participating peers have been muted.');
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col bg-[#020612] text-[#F8FAFC]"
      data-testid="live-video-room"
    >
      {/* Top Session Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#050C1B] px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#7DD3FC]">
            <span className="font-semibold text-[#00D9FF]">{config.kind}</span>
            <span className="text-[#475569]">·</span>
            <span>{config.topic}</span>
            <span className="text-[#475569]">·</span>
            <span>hosted by {config.hostName}</span>
          </div>
          <h1 className="truncate font-display text-base font-bold text-white sm:text-lg">
            {config.title}
          </h1>
        </div>

        <div className="flex items-center gap-4 text-xs">
          {recordingPlaceholder && (
            <span className="inline-flex items-center gap-1.5 font-mono-num font-semibold text-rose-300">
              <Circle className="h-2.5 w-2.5 fill-rose-400 text-rose-400" />
              REC Ready
            </span>
          )}
          <div className="flex items-center gap-1.5 text-[#CBD5E1]">
            <Clock className="h-3.5 w-3.5 text-[#00D9FF]" aria-hidden="true" />
            <span className="font-mono-num font-semibold" data-testid="live-session-timer">
              {formatTimer(elapsedSeconds)}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[#CBD5E1]">
            <Users className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
            <span className="font-mono-num">
              {participants.length}/{config.maxParticipants} peers
            </span>
          </div>
          {roomLocked && (
            <span className="inline-flex items-center gap-1 font-medium text-amber-300">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Locked
            </span>
          )}
          <button
            type="button"
            onClick={() => setShareModalOpen(true)}
            aria-label="Share meeting link"
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#00D9FF]/40 bg-[#00D9FF]/10 px-3 text-xs font-semibold text-[#7DD3FC] transition-colors hover:border-[#00D9FF] hover:text-white cursor-pointer"
          >
            <Share2 className="h-3.5 w-3.5 text-[#00D9FF]" aria-hidden="true" />
            <span>Invite</span>
          </button>
        </div>
      </header>

      {/* Main Stage + Side Panel */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Video Stage */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {mediaNotice && (
            <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2 text-xs text-[#94A3B8]">
              <span>{mediaNotice}</span>
              <button
                type="button"
                onClick={() => setMediaNotice(null)}
                aria-label="Dismiss media notice"
                className="text-[#7DD3FC] hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {hostNotice && (
            <div
              role="status"
              className="mb-4 flex items-center justify-between rounded-xl border border-[#00D9FF]/35 bg-[#00D9FF]/10 px-4 py-2.5 text-xs text-[#E0F2FE]"
            >
              <span>{hostNotice}</span>
              <button
                type="button"
                onClick={() => setHostNotice(null)}
                aria-label="Dismiss notice"
                className="text-[#7DD3FC] hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Remote peer audio playback (persists even if peer pauses camera) */}
          {Object.entries(remoteStreams).map(([peerId, stream]) =>
            stream.getAudioTracks().some((t) => t.readyState === 'live') ? (
              <RemoteMediaView key={`audio-${peerId}`} kind="audio" stream={stream} />
            ) : null
          )}

          {/* Remote Peer Screen Share Banner */}
          {remoteScreenShare && (
            <div className="mb-4 rounded-2xl border border-[#00D9FF]/45 bg-gradient-to-br from-[#071836] via-[#050F24] to-[#030712] p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-mono-num text-[11px] uppercase tracking-[0.16em] text-[#00D9FF]">
                    Live screen share · {remoteScreenShare.peerName}
                  </p>
                  <p className="mt-1 font-display text-base font-semibold text-white">
                    Shared presentation
                  </p>
                </div>
              </div>
              <RemoteMediaView
                kind="video"
                stream={remoteScreenShare.stream}
                className="mt-4 aspect-video w-full rounded-xl border border-white/10 bg-black object-contain"
              />
            </div>
          )}

          {/* Screen Share Banner */}
          {screenSharing && (
            <div className="mb-4 rounded-2xl border border-[#00D9FF]/45 bg-gradient-to-br from-[#071836] via-[#050F24] to-[#030712] p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-mono-num text-[11px] uppercase tracking-[0.16em] text-[#00D9FF]">
                    Screen share active · {currentUser.name}
                  </p>
                  <p className="mt-1 font-display text-base font-semibold text-white">
                    Live collaborative canvas & walkthrough
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleToggleScreenShare}
                  className="min-h-[36px] rounded-lg border border-white/15 bg-white/[0.06] px-3 text-xs font-semibold text-white hover:border-[#00D9FF] cursor-pointer"
                >
                  Stop sharing
                </button>
              </div>
              {screenStream ? (
                <video
                  ref={attachScreenVideo}
                  autoPlay
                  playsInline
                  muted
                  className="mt-4 aspect-video w-full rounded-xl border border-white/10 bg-black object-contain"
                />
              ) : (
                <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-white/10 bg-[#030712]/80 p-4 font-mono-num text-xs text-[#7DD3FC] sm:grid-cols-2">
                  <div>
                    <p className="text-[#94A3B8]">Shared session outline</p>
                    <p className="mt-1.5 text-white">1. Walk through core topic goals</p>
                    <p className="mt-1 text-[#CBD5E1]">2. Live Q&A and peer pairing</p>
                    <p className="mt-1 text-[#CBD5E1]">3. Wrap up with takeaways</p>
                  </div>
                  <div className="border-t border-white/10 pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
                    <p className="text-[#94A3B8]">Transport</p>
                    <p className="mt-1.5 text-emerald-300">WebRTC signaling active</p>
                    <p className="mt-1 text-[#94A3B8]">LiveKit / Daily adapter ready</p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Video Tiles Grid */}
          <div
            className={`grid gap-6 pt-12 ${
              participants.length <= 2
                ? 'grid-cols-1 md:grid-cols-2'
                : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-2'
            }`}
          >
            {participants.map((peer) => {
              const isSelfWithLiveCam =
                peer.id === currentUser.id &&
                hasLocalVideoTrack &&
                cameraOn &&
                Boolean(localStream);
              const remoteStream =
                peer.id !== currentUser.id ? remoteStreams[peer.id] : undefined;
              const hasRemoteVideo = Boolean(
                remoteStream &&
                  peer.cameraOn &&
                  remoteStream.getVideoTracks().some((t) => t.readyState === 'live')
              );
              const peerReactions = activeReactions.filter(
                (item) => item.peerId === peer.id
              );
              return (
                <div key={peer.id} className="relative">
                  {/* Floating Reactions Above Peer Card */}
                  {peerReactions.length > 0 && (
                    <div
                      className="pointer-events-none absolute -top-4 left-1/2 z-20 -translate-x-1/2"
                      aria-live="polite"
                      data-testid={`peer-reactions-${peer.id}`}
                    >
                      {peerReactions.map((reaction) => (
                        <span
                          key={reaction.id}
                          style={{ marginLeft: `${reaction.offsetX}px` }}
                          className="pg-reaction-float absolute bottom-0 left-0 -translate-x-1/2 select-none rounded-full border border-white/15 bg-[#071022]/90 px-2.5 py-1 text-xl shadow-[0_8px_24px_rgba(0,0,0,0.5)] backdrop-blur-sm"
                        >
                          {reaction.emoji}
                        </span>
                      ))}
                    </div>
                  )}

                  <div
                    className={`relative flex aspect-video flex-col items-center justify-center overflow-hidden rounded-2xl border bg-gradient-to-br from-[#0A1833] via-[#060E20] to-[#030712] p-4 ${
                      peer.isSpeaking
                        ? 'border-[#00D9FF] shadow-[0_0_28px_rgba(0,217,255,0.2)]'
                        : 'border-white/10'
                    }`}
                  >
                    {isSelfWithLiveCam ? (
                      <video
                        ref={attachLocalVideo}
                        autoPlay
                        playsInline
                        muted
                        className="absolute inset-0 h-full w-full object-cover scale-x-[-1]"
                      />
                    ) : hasRemoteVideo && remoteStream ? (
                      <RemoteMediaView
                        kind="video"
                        stream={remoteStream}
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                    ) : peer.cameraOn && peer.id !== currentUser.id ? (
                      <StudyAvatar3D
                        peerId={peer.id}
                        peerName={peer.name}
                        photoUrl={peer.photoUrl}
                        isSpeaking={peer.isSpeaking}
                        micOn={peer.micOn}
                      />
                    ) : peer.cameraOn ? (
                      <div className="flex flex-col items-center">
                        <PeerAvatar src={peer.photoUrl} name={peer.name} size="xl" />
                        <p className="mt-3 text-xs text-[#7DD3FC]">
                          {peer.isSpeaking ? 'Speaking now' : 'Connected'}
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center">
                        <div className="flex h-20 w-20 items-center justify-center rounded-full border border-white/15 bg-white/[0.04]">
                          <VideoOff className="h-7 w-7 text-[#64748B]" aria-hidden="true" />
                        </div>
                        <p className="mt-3 text-xs text-[#94A3B8]">Camera paused</p>
                      </div>
                    )}

                    {/* Bottom Overlay Bar */}
                    <div className="absolute inset-x-3 bottom-3 z-10 flex items-center justify-between rounded-xl bg-[#020612]/85 px-3 py-1.5 text-xs backdrop-blur-sm">
                      <div className="flex items-center gap-2 truncate">
                        {peer.id !== currentUser.id && (
                          <PeerAvatar src={peer.photoUrl} name={peer.name} size="xs" />
                        )}
                        <span className="truncate font-semibold text-white">
                          {peer.name}
                        </span>
                        {peer.isHost && (
                          <span className="text-[11px] font-medium text-[#00D9FF]">
                            · Session host
                          </span>
                        )}
                      </div>
                      {peer.micOn ? (
                        <Mic className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                      ) : (
                        <MicOff className="h-3.5 w-3.5 shrink-0 text-rose-300" aria-hidden="true" />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Interactive Side Panel */}
        {sidePanelOpen && (
          <aside
            ref={sidePanelRef}
            aria-label="Session chat and participants panel"
            className="flex h-80 w-full shrink-0 flex-col border-t border-white/10 bg-[#050C1B] lg:h-auto lg:w-96 lg:border-t-0 lg:border-l"
          >
            <div className="flex items-center gap-1 border-b border-white/10 p-2">
              <div className="grid flex-1 grid-cols-3 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setSidePanel('chat');
                    setUnreadChatCount(0);
                  }}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    sidePanel === 'chat'
                      ? 'bg-[#00D9FF]/16 text-white'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  Chat
                </button>
                <button
                  type="button"
                  onClick={() => setSidePanel('participants')}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    sidePanel === 'participants'
                      ? 'bg-[#00D9FF]/16 text-white'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  Peers ({participants.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSidePanel('host')}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    sidePanel === 'host'
                      ? 'bg-[#00D9FF]/16 text-white'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  Host ({waitingRoom.length})
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSidePanelOpen(false)}
                aria-label="Hide side panel"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

          {sidePanel === 'chat' && (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className="rounded-xl border border-white/8 bg-[#030712]/70 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#7DD3FC]">{msg.author}</span>
                      <span className="font-mono-num text-[11px] text-[#64748B]">
                        {msg.time}
                      </span>
                    </div>
                    <p className="mt-1 leading-relaxed text-[#E2E8F0]">{msg.text}</p>
                  </div>
                ))}
                <div ref={chatMessagesEndRef} />
              </div>
              <form
                onSubmit={handleSendChat}
                className="flex items-center gap-2 border-t border-white/10 p-3"
              >
                <input
                  ref={chatInputRef}
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  aria-label="Send a message in live session chat"
                  placeholder="Share a note or question…"
                  className="min-h-[40px] flex-1 rounded-xl border border-white/15 bg-white/[0.04] px-3 text-xs text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Send live chat message"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#00D9FF] text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>
            </div>
          )}

          {sidePanel === 'participants' && (
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              <p className="text-xs text-[#94A3B8]">
                Capacity:{' '}
                <strong className="font-mono-num text-white">
                  {participants.length} / {config.maxParticipants}
                </strong>{' '}
                peers
              </p>
              <ul className="space-y-2.5">
                {participants.map((peer) => (
                  <li
                    key={peer.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/8 bg-[#030712]/70 p-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PeerAvatar src={peer.photoUrl} name={peer.name} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-white">{peer.name}</p>
                        <p className="text-[11px] text-[#64748B]">
                          {peer.isHost ? 'Session host' : 'Peer participant'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-[#94A3B8]">
                      {peer.micOn ? (
                        <Mic className="h-3.5 w-3.5 text-emerald-300" />
                      ) : (
                        <MicOff className="h-3.5 w-3.5 text-rose-300" />
                      )}
                      {peer.cameraOn ? (
                        <Video className="h-3.5 w-3.5 text-[#7DD3FC]" />
                      ) : (
                        <VideoOff className="h-3.5 w-3.5 text-[#64748B]" />
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {sidePanel === 'host' && (
            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Shield className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
                  <span>Host controls</span>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => setWaitingRoomEnabled((v) => !v)}
                    className="flex min-h-[40px] items-center justify-between rounded-xl border border-white/12 bg-white/[0.03] px-3 text-xs text-[#E2E8F0] hover:border-[#00D9FF]/50 cursor-pointer"
                  >
                    <span>Waiting room</span>
                    <span className="font-semibold text-[#00D9FF]">
                      {waitingRoomEnabled ? 'Enabled' : 'Off'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoomLocked((v) => !v)}
                    className="flex min-h-[40px] items-center justify-between rounded-xl border border-white/12 bg-white/[0.03] px-3 text-xs text-[#E2E8F0] hover:border-[#00D9FF]/50 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      {roomLocked ? (
                        <Lock className="h-3.5 w-3.5 text-amber-300" />
                      ) : (
                        <Unlock className="h-3.5 w-3.5 text-[#7DD3FC]" />
                      )}
                      Lock room
                    </span>
                    <span className="font-semibold text-white">
                      {roomLocked ? 'Locked' : 'Open'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!recordingPlaceholder) {
                        const stream = screenStreamRef.current ?? localStreamRef.current;
                        if (!stream) {
                          setMediaNotice('Enable camera, mic, or screen share to record.');
                          return;
                        }
                        try {
                          recordedChunksRef.current = [];
                          const recorder = new MediaRecorder(stream);
                          recorder.ondataavailable = (ev) => {
                            if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
                          };
                          recorder.onstop = async () => {
                            const blob = new Blob(recordedChunksRef.current, {
                              type: recorder.mimeType || 'video/webm',
                            });
                            recordedChunksRef.current = [];
                            if (blob.size === 0) return;
                            const durationSeconds = Math.max(
                              1,
                              Math.round((Date.now() - recordingStartedAtRef.current) / 1000)
                            );
                            try {
                              const file = new File(
                                [blob],
                                `session-${config.roomId}-${Date.now()}.webm`,
                                { type: blob.type || 'video/webm' }
                              );
                              const uploaded = await uploadMediaFile(file, 'resource');
                              if (config.groupId) {
                                await apiRequest(
                                  `/api/groups/${encodeURIComponent(config.groupId)}/recordings`,
                                  {
                                    method: 'POST',
                                    body: {
                                      title: config.title,
                                      recordingUrl: uploaded.url,
                                      sessionId: config.roomId,
                                      durationSeconds,
                                    },
                                  }
                                );
                                setMediaNotice(
                                  'Recording saved and sent to community admins.'
                                );
                              } else {
                                setMediaNotice('Session recording saved.');
                              }
                            } catch {
                              setMediaNotice('Could not upload session recording.');
                            }
                          };
                          recordingStartedAtRef.current = Date.now();
                          recorder.start(1000);
                          mediaRecorderRef.current = recorder;
                          setRecordingPlaceholder(true);
                          setMediaNotice('Recording started…');
                        } catch {
                          setMediaNotice('Browser recording is unavailable for this stream.');
                        }
                      } else {
                        if (
                          mediaRecorderRef.current &&
                          mediaRecorderRef.current.state !== 'inactive'
                        ) {
                          mediaRecorderRef.current.stop();
                        }
                        mediaRecorderRef.current = null;
                        setRecordingPlaceholder(false);
                      }
                    }}
                    className="flex min-h-[40px] items-center justify-between rounded-xl border border-white/12 bg-white/[0.03] px-3 text-xs text-[#E2E8F0] hover:border-[#00D9FF]/50 cursor-pointer"
                  >
                    <span>Session recording</span>
                    <span className="font-semibold text-[#7DD3FC]">
                      {recordingPlaceholder ? 'Recording…' : 'Off'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleMuteAllPeers}
                    className="min-h-[40px] rounded-xl border border-white/12 bg-white/[0.03] px-3 text-left text-xs font-medium text-[#E2E8F0] hover:border-[#00D9FF]/50 cursor-pointer"
                  >
                    Mute all peers
                  </button>
                  {isRoomHost && (
                    <button
                      type="button"
                      onClick={() => setLeavePromptOpen(true)}
                      className="min-h-[40px] rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 text-left text-xs font-semibold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                    >
                      End session for everyone
                    </button>
                  )}
                </div>
              </div>

              <div className="border-t border-white/10 pt-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">Waiting room</span>
                  <span className="font-mono-num text-[#7DD3FC]">
                    {waitingRoom.length} waiting
                  </span>
                </div>
                {waitingRoom.length === 0 ? (
                  <p className="text-xs text-[#94A3B8]">
                    No peers currently waiting to enter.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {waitingRoom.map((peer) => (
                      <li
                        key={peer.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#030712]/70 p-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-white">
                            {peer.name}
                          </p>
                          <p className="text-[11px] text-[#64748B]">
                            Requested {peer.requestedAt}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleAdmitPeer(peer)}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[#00D9FF] px-2.5 text-[11px] font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
                          >
                            <UserCheck className="h-3 w-3" aria-hidden="true" />
                            Admit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeclinePeer(peer.id)}
                            aria-label={`Decline ${peer.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 text-[#94A3B8] hover:text-white cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
          </aside>
        )}
      </div>

      {/* Bottom Media Controls Bar */}
      <footer className="flex flex-wrap items-center justify-center gap-2.5 border-t border-white/10 bg-[#050C1B] px-4 py-3 sm:gap-3">
        <button
          type="button"
          onClick={() => setMicOn((v) => !v)}
          aria-pressed={!micOn}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 text-xs font-semibold transition-colors cursor-pointer ${
            micOn
              ? 'border-white/15 bg-white/[0.06] text-white hover:border-[#00D9FF]/50'
              : 'border-rose-500/50 bg-rose-500/20 text-rose-200'
          }`}
        >
          {micOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          <span>{micOn ? 'Mic on' : 'Muted'}</span>
        </button>

        <button
          type="button"
          onClick={handleToggleCamera}
          aria-pressed={!cameraOn}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 text-xs font-semibold transition-colors cursor-pointer ${
            cameraOn
              ? 'border-white/15 bg-white/[0.06] text-white hover:border-[#00D9FF]/50'
              : 'border-rose-500/50 bg-rose-500/20 text-rose-200'
          }`}
        >
          {cameraOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
          <span>{cameraOn ? 'Camera on' : 'Camera off'}</span>
        </button>

        <button
          type="button"
          onClick={handleToggleScreenShare}
          aria-pressed={screenSharing}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 text-xs font-semibold transition-colors cursor-pointer ${
            screenSharing
              ? 'border-[#00D9FF] bg-[#00D9FF]/20 text-white'
              : 'border-white/15 bg-white/[0.06] text-white hover:border-[#00D9FF]/50'
          }`}
        >
          <MonitorUp className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
          <span>{screenSharing ? 'Sharing screen' : 'Share screen'}</span>
        </button>

        <div className="relative">
          {reactionPickerOpen && (
            <div
              id="live-reaction-picker"
              ref={reactionPickerRef}
              role="menu"
              aria-label="Choose a reaction"
              onBlur={(e) => {
                const next = e.relatedTarget as Node | null;
                if (
                  !e.currentTarget.contains(next) &&
                  !reactionButtonRef.current?.contains(next)
                ) {
                  setReactionPickerOpen(false);
                }
              }}
              className="absolute bottom-full left-1/2 z-30 mb-3 flex -translate-x-1/2 items-center gap-1 rounded-2xl border border-white/15 bg-[#071022]/95 p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.65)] backdrop-blur-md"
            >
              {REACTION_OPTIONS.map((item, idx) => (
                <button
                  key={item.emoji}
                  ref={(el) => {
                    reactionItemRefs.current[idx] = el;
                  }}
                  type="button"
                  role="menuitem"
                  aria-label={`React with ${item.label}`}
                  title={item.label}
                  onClick={() => handleSendReaction(item.emoji)}
                  onKeyDown={(e) => handlePickerKeyDown(e, idx)}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-xl transition-transform hover:scale-115 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D9FF] cursor-pointer"
                >
                  {item.emoji}
                </button>
              ))}
            </div>
          )}

          <button
            ref={reactionButtonRef}
            type="button"
            onClick={() => setReactionPickerOpen((v) => !v)}
            aria-label="Send a reaction"
            aria-haspopup="menu"
            aria-expanded={reactionPickerOpen}
            aria-controls="live-reaction-picker"
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 text-xs font-semibold transition-colors cursor-pointer ${
              reactionPickerOpen
                ? 'border-[#00D9FF] bg-[#00D9FF]/20 text-white'
                : 'border-white/15 bg-white/[0.06] text-white hover:border-[#00D9FF]/50'
            }`}
          >
            <Smile className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
            <span>Reactions</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShareModalOpen(true)}
          aria-label="Share meeting invite"
          aria-expanded={shareModalOpen}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 text-xs font-semibold transition-colors cursor-pointer ${
            shareModalOpen
              ? 'border-[#00D9FF] bg-[#00D9FF]/20 text-white'
              : 'border-white/15 bg-white/[0.06] text-white hover:border-[#00D9FF]/50'
          }`}
        >
          <Share2 className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
          <span>Share meeting</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (sidePanelOpen && sidePanel === 'chat') {
              setSidePanelOpen(false);
              return;
            }
            setSidePanelOpen(true);
            setSidePanel('chat');
            setUnreadChatCount(0);
            window.setTimeout(() => {
              sidePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
              chatInputRef.current?.focus();
            }, 40);
          }}
          aria-pressed={sidePanelOpen && sidePanel === 'chat'}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 text-xs font-semibold transition-colors cursor-pointer ${
            sidePanelOpen && sidePanel === 'chat'
              ? 'border-[#00D9FF] bg-[#00D9FF]/20 text-white'
              : 'border-white/15 bg-white/[0.06] text-white hover:border-[#00D9FF]/50'
          }`}
        >
          <MessageSquare className="h-4 w-4 text-[#7DD3FC]" aria-hidden="true" />
          <span>Chat</span>
          {unreadChatCount > 0 && (
            <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#00D9FF] px-1.5 font-mono-num text-[10px] font-bold text-[#030712]">
              {unreadChatCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setLeavePromptOpen(true)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-500 px-5 text-xs font-semibold text-white hover:bg-rose-400 cursor-pointer"
        >
          <PhoneOff className="h-4 w-4" aria-hidden="true" />
          <span>{isRoomHost ? 'End session' : 'Leave session'}</span>
        </button>
      </footer>

      {/* Share Meeting Invite Modal */}
      {shareModalOpen && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="share-meeting-title"
        >
          <div
            className="fixed inset-0 bg-[#02050D]/80 backdrop-blur-sm"
            onClick={() => setShareModalOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-white/15 bg-[#071022] p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#00D9FF]">
                  {config.kind}
                </p>
                <h2
                  id="share-meeting-title"
                  className="mt-1 font-display text-lg font-bold text-white"
                >
                  Invite friends to join
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                aria-label="Close share dialog"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[#94A3B8]">
              Share this link so your friends can view the session invite and join{' '}
              <strong className="text-white">{config.title}</strong>.
            </p>

            <div>
              <label
                htmlFor="meeting-invite-url"
                className="block text-[11px] font-medium text-[#7DD3FC]"
              >
                Meeting invite link
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <div className="relative flex-1">
                  <Link2
                    className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]"
                    aria-hidden="true"
                  />
                  <input
                    id="meeting-invite-url"
                    type="text"
                    readOnly
                    value={shareInviteUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#030712] pl-9 pr-3 font-mono-num text-xs text-[#E2E8F0] focus:border-[#00D9FF] focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyShare('link')}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-[#00D9FF] px-3.5 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
                >
                  {shareCopiedKind === 'link' ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleCopyShare('invite')}
                className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 text-xs font-semibold text-[#E2E8F0] hover:border-[#00D9FF]/50 hover:text-white cursor-pointer"
              >
                {shareCopiedKind === 'invite' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                    <span>Invite copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
                    <span>Copy invite text</span>
                  </>
                )}
              </button>

              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                <button
                  type="button"
                  onClick={handleNativeShare}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[#00D9FF]/40 bg-[#00D9FF]/12 px-4 text-xs font-semibold text-[#7DD3FC] hover:border-[#00D9FF] hover:text-white cursor-pointer"
                >
                  <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Share…</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Post-Session Leave / Complete / Rate Modal */}
      {leavePromptOpen && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-session-title"
        >
          <div
            className="fixed inset-0 bg-[#02050D]/80"
            onClick={() => setLeavePromptOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-white/15 bg-[#071022] p-6 shadow-2xl space-y-4">
            <h2
              id="leave-session-title"
              className="font-display text-xl font-bold text-white"
            >
              Wrap up your session
            </h2>
            <p className="text-xs text-[#94A3B8]">
              Log this session in your learning progress and optionally leave peer feedback for{' '}
              <strong className="text-white">{config.hostName}</strong>.
            </p>

            <label className="flex items-center gap-2.5 text-xs font-medium text-[#E2E8F0] cursor-pointer">
              <input
                type="checkbox"
                checked={markCompleted}
                onChange={(e) => setMarkCompleted(e.target.checked)}
                className="h-4 w-4 rounded accent-[#00D9FF]"
              />
              <span>Mark session as completed & increment learning streak</span>
            </label>

            {!config.isCurrentUserHost && (
              <div>
                <span className="block text-xs font-medium text-[#CBD5E1]">
                  Rate this session
                </span>
                <div className="mt-2 flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((starVal) => (
                    <button
                      key={starVal}
                      type="button"
                      onClick={() => setRating(starVal)}
                      aria-label={`Rate ${starVal} out of 5`}
                      className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border cursor-pointer ${
                        starVal <= rating
                          ? 'border-[#00D9FF] bg-[#00D9FF]/18 text-[#00D9FF]'
                          : 'border-white/10 text-[#64748B]'
                      }`}
                    >
                      <Star className="h-4 w-4 fill-current" aria-hidden="true" />
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Write a short peer review (optional)…"
                  className="mt-2.5 block w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="session-personal-notes"
                className="block text-xs font-medium text-[#CBD5E1]"
              >
                Personal learning notes (saved to Progress)
              </label>
              <textarea
                id="session-personal-notes"
                rows={2}
                value={personalNotes}
                onChange={(e) => setPersonalNotes(e.target.value)}
                placeholder="Key takeaways or next practice step…"
                className="mt-1.5 block w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setLeavePromptOpen(false)}
                className="min-h-[40px] rounded-xl border border-white/15 px-4 text-xs font-semibold text-[#CBD5E1] hover:text-white cursor-pointer"
              >
                Stay in room
              </button>
              {isRoomHost && (
                <button
                  type="button"
                  onClick={() =>
                    onLeave({
                      markCompleted,
                      personalNotes: personalNotes.trim() || undefined,
                      endSession: false,
                    })
                  }
                  className="min-h-[40px] rounded-xl border border-white/20 bg-white/[0.05] px-4 text-xs font-semibold text-white hover:border-[#00D9FF]/60 cursor-pointer"
                >
                  Leave only
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  onLeave({
                    markCompleted,
                    rating: !isRoomHost ? rating : undefined,
                    reviewComment: reviewComment.trim() || undefined,
                    personalNotes: personalNotes.trim() || undefined,
                    endSession: isRoomHost,
                  })
                }
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-5 text-xs font-semibold cursor-pointer ${
                  isRoomHost
                    ? 'bg-rose-500 text-white hover:bg-rose-400'
                    : 'bg-[#00D9FF] text-[#030712] hover:bg-[#3CE3FF]'
                }`}
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isRoomHost ? 'End session for all' : 'Leave & save'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Session Ended by Host Notice */}
      {endedByHostName && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="session-ended-title"
        >
          <div className="fixed inset-0 bg-[#02050D]/85 backdrop-blur-sm" aria-hidden="true" />
          <div className="relative z-10 w-full max-w-sm rounded-2xl border border-white/15 bg-[#071022] p-6 shadow-2xl space-y-4">
            <h2 id="session-ended-title" className="font-display text-lg font-bold text-white">
              Session ended
            </h2>
            <p className="text-xs leading-relaxed text-[#CBD5E1]">
              <strong className="text-white">{endedByHostName}</strong> ended this live session.
            </p>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => onLeave({ markCompleted: false })}
                className="min-h-[40px] rounded-xl bg-[#00D9FF] px-5 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
              >
                Return to workspace
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
