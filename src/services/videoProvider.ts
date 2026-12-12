/**
 * Modular Live Video Provider abstraction.
 * Designed so Daily, LiveKit, Agora, or WebRTC can replace the mock implementation
 * without rewriting the LiveVideoRoom UI.
 */

export type LiveSessionKind =
  | 'Public Session'
  | 'Private 1-on-1'
  | 'Group Study Room'
  | 'Paid Masterclass';

export interface LiveRoomParticipant {
  id: string;
  name: string;
  photoUrl: string;
  isHost: boolean;
  micOn: boolean;
  cameraOn: boolean;
  isSpeaking?: boolean;
}

export interface LiveWaitingPeer {
  id: string;
  name: string;
  photoUrl: string;
  requestedAt: string;
}

export interface LiveRoomConfig {
  roomId: string;
  title: string;
  topic: string;
  kind: LiveSessionKind;
  hostPeerId: string;
  hostName: string;
  hostPhotoUrl: string;
  maxParticipants: number;
  isCurrentUserHost: boolean;
  groupId?: string | null;
}

export interface VideoRoomConnection {
  roomId: string;
  providerName: string;
  connectedAt: number;
  initialParticipants: LiveRoomParticipant[];
  initialWaitingRoom: LiveWaitingPeer[];
}

export interface VideoRoomProvider {
  readonly name: string;
  connect(
    config: LiveRoomConfig,
    currentUser: { id: string; name: string; photoUrl: string }
  ): VideoRoomConnection;
}

export const mockVideoProvider: VideoRoomProvider = {
  name: 'Mock Live Media Layer (Daily / LiveKit / WebRTC ready)',

  connect(config, currentUser): VideoRoomConnection {
    const participants: LiveRoomParticipant[] = [
      {
        id: currentUser.id,
        name: `${currentUser.name} (You)`,
        photoUrl: currentUser.photoUrl,
        isHost: config.isCurrentUserHost,
        micOn: true,
        cameraOn: true,
        isSpeaking: false,
      },
    ];

    if (!config.isCurrentUserHost) {
      participants.unshift({
        id: config.hostPeerId,
        name: config.hostName,
        photoUrl: config.hostPhotoUrl,
        isHost: true,
        micOn: true,
        cameraOn: true,
        isSpeaking: true,
      });
    }

    // Add realistic peers for group/public/masterclass rooms while staying within maxParticipants
    const samplePeers: LiveRoomParticipant[] = [
      {
        id: 'peer-maya',
        name: 'Maya Lin',
        photoUrl: '/src/assets/images/peer_maya_lin_1796937481261.jpg',
        isHost: false,
        micOn: false,
        cameraOn: true,
        isSpeaking: false,
      },
      {
        id: 'peer-sofia',
        name: 'Sofia Alvarez',
        photoUrl: '/src/assets/images/peer_sofia_alvarez_1796937482614.jpg',
        isHost: false,
        micOn: true,
        cameraOn: true,
        isSpeaking: false,
      },
      {
        id: 'peer-daniel',
        name: 'Daniel Okafor',
        photoUrl: '/src/assets/images/peer_daniel_okafor_1796937483974.jpg',
        isHost: false,
        micOn: false,
        cameraOn: false,
        isSpeaking: false,
      },
    ];

    if (config.kind !== 'Private 1-on-1') {
      for (const peer of samplePeers) {
        if (
          participants.length < Math.min(config.maxParticipants, 4) &&
          peer.id !== config.hostPeerId &&
          peer.id !== currentUser.id
        ) {
          participants.push(peer);
        }
      }
    }

    const waiting: LiveWaitingPeer[] =
      config.kind === 'Private 1-on-1'
        ? []
        : [
            {
              id: 'wait-priya',
              name: 'Priya Nair',
              photoUrl: '',
              requestedAt: 'Just now',
            },
            {
              id: 'wait-lucas',
              name: 'Lucas Weber',
              photoUrl: '',
              requestedAt: '1m ago',
            },
          ];

    return {
      roomId: config.roomId,
      providerName: this.name,
      connectedAt: Date.now(),
      initialParticipants: participants,
      initialWaitingRoom: waiting,
    };
  },
};
