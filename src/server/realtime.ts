import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { sanitizeText } from './security.ts';

interface PeerSocket extends WebSocket {
  userId?: string;
  userName?: string;
  userPhotoUrl?: string;
  rooms: Set<string>;
}

interface RealtimeBus {
  pushNotificationToUser: (userId: string, payload: Record<string, unknown>) => void;
  pushDirectMessage: (
    recipientUserId: string,
    senderUserId: string,
    payload: Record<string, unknown>
  ) => void;
  broadcastRoomEvent: (
    roomId: string,
    payload: Record<string, unknown>,
    excludeSocket?: PeerSocket
  ) => void;
  getOnlineUserIds: () => string[];
}

export function attachRealtimeServer(httpServer: HttpServer): RealtimeBus {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
  const userSockets = new Map<string, Set<PeerSocket>>();
  const roomSockets = new Map<string, Set<PeerSocket>>();

  function safeSend(socket: PeerSocket, payload: Record<string, unknown>) {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(payload));
    }
  }

  function broadcastRoomEvent(
    roomId: string,
    payload: Record<string, unknown>,
    excludeSocket?: PeerSocket
  ) {
    const members = roomSockets.get(roomId);
    if (!members) return;
    for (const member of members) {
      if (excludeSocket && member === excludeSocket) continue;
      safeSend(member, payload);
    }
  }

  function emitRoomPresence(roomId: string) {
    const members = roomSockets.get(roomId);
    const participants: Array<{ id: string; name: string; photoUrl: string }> = [];
    const seen = new Set<string>();
    if (members) {
      for (const s of members) {
        if (s.userId && !seen.has(s.userId)) {
          seen.add(s.userId);
          participants.push({
            id: s.userId,
            name: s.userName || 'Peer',
            photoUrl: s.userPhotoUrl || '',
          });
        }
      }
    }
    broadcastRoomEvent(roomId, {
      type: 'room:presence',
      roomId,
      participants,
    });
  }

  function pushNotificationToUser(
    userId: string,
    payload: Record<string, unknown>
  ) {
    const sockets = userSockets.get(userId);
    if (!sockets) return;
    for (const s of sockets) {
      safeSend(s, { type: 'notification:new', ...payload });
    }
  }

  function pushDirectMessage(
    recipientUserId: string,
    senderUserId: string,
    payload: Record<string, unknown>
  ) {
    for (const uid of new Set([recipientUserId, senderUserId])) {
      const sockets = userSockets.get(uid);
      if (!sockets) continue;
      for (const s of sockets) {
        safeSend(s, { type: 'dm:message', ...payload });
      }
    }
  }

  wss.on('connection', (rawWs) => {
    const ws = rawWs as PeerSocket;
    ws.rooms = new Set();

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'auth:identify') {
        const userId = typeof msg.userId === 'string' ? msg.userId.slice(0, 80) : '';
        const userName = sanitizeText(String(msg.userName || 'Peer'), 80);
        const userPhotoUrl = typeof msg.userPhotoUrl === 'string' ? msg.userPhotoUrl.slice(0, 300) : '';
        if (!userId) return;

        ws.userId = userId;
        ws.userName = userName;
        ws.userPhotoUrl = userPhotoUrl;
        if (!userSockets.has(userId)) {
          userSockets.set(userId, new Set());
        }
        userSockets.get(userId)!.add(ws);
        safeSend(ws, { type: 'auth:ready', userId });
        return;
      }

      if (type === 'room:join') {
        const roomId = typeof msg.roomId === 'string' ? msg.roomId.slice(0, 120) : '';
        if (!roomId) return;
        if (!ws.userId && typeof msg.userId === 'string' && msg.userId.trim()) {
          ws.userId = msg.userId.slice(0, 80);
          ws.userName = sanitizeText(String(msg.userName || 'Peer'), 80);
          ws.userPhotoUrl =
            typeof msg.userPhotoUrl === 'string' ? msg.userPhotoUrl.slice(0, 300) : '';
          if (!userSockets.has(ws.userId)) {
            userSockets.set(ws.userId, new Set());
          }
          userSockets.get(ws.userId)!.add(ws);
        }
        ws.rooms.add(roomId);
        if (!roomSockets.has(roomId)) {
          roomSockets.set(roomId, new Set());
        }
        roomSockets.get(roomId)!.add(ws);

        broadcastRoomEvent(
          roomId,
          {
            type: 'rtc:peer-joined',
            roomId,
            peerId: ws.userId || 'guest',
            peerName: ws.userName || 'Peer',
            peerPhotoUrl: ws.userPhotoUrl || '',
          },
          ws
        );
        emitRoomPresence(roomId);
        return;
      }

      if (type === 'room:leave') {
        const roomId = typeof msg.roomId === 'string' ? msg.roomId.slice(0, 120) : '';
        if (!roomId) return;
        ws.rooms.delete(roomId);
        roomSockets.get(roomId)?.delete(ws);
        broadcastRoomEvent(roomId, {
          type: 'rtc:peer-left',
          roomId,
          peerId: ws.userId || 'guest',
        });
        emitRoomPresence(roomId);
        return;
      }

      if (type === 'room:chat') {
        const roomId = typeof msg.roomId === 'string' ? msg.roomId.slice(0, 120) : '';
        const body = sanitizeText(String(msg.body || ''), 1000);
        if (!roomId || !body) return;
        broadcastRoomEvent(roomId, {
          type: 'room:chat',
          roomId,
          id: `ws-chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          senderId: ws.userId || 'guest',
          authorName: ws.userName || 'Peer',
          body,
          timestamp: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
        });
        return;
      }

      // Real WebRTC Signaling Relay (Offer / Answer / ICE Candidate)
      if (
        type === 'rtc:offer' ||
        type === 'rtc:answer' ||
        type === 'rtc:ice-candidate'
      ) {
        const roomId = typeof msg.roomId === 'string' ? msg.roomId.slice(0, 120) : '';
        const targetPeerId =
          typeof msg.targetPeerId === 'string' ? msg.targetPeerId : undefined;
        if (!roomId) return;
        const members = roomSockets.get(roomId);
        if (!members) return;
        for (const member of members) {
          if (member === ws) continue;
          if (targetPeerId && member.userId !== targetPeerId) continue;
          safeSend(member, {
            type,
            roomId,
            fromPeerId: ws.userId || 'guest',
            fromPeerName: ws.userName || 'Peer',
            payload: msg.payload,
          });
        }
        return;
      }

      // Live room host controls broadcast (mute-all, hand-raise, lock)
      if (type === 'room:control') {
        const roomId = typeof msg.roomId === 'string' ? msg.roomId.slice(0, 120) : '';
        if (!roomId) return;
        broadcastRoomEvent(
          roomId,
          {
            type: 'room:control',
            roomId,
            action: sanitizeText(String(msg.action || ''), 40),
            fromPeerId: ws.userId || 'guest',
            fromPeerName: ws.userName || 'Peer',
          },
          ws
        );
        return;
      }

      // Live room media state sync (micOn, cameraOn, screenSharing, screenStreamId)
      if (type === 'room:media-state') {
        const roomId = typeof msg.roomId === 'string' ? msg.roomId.slice(0, 120) : '';
        if (!roomId) return;
        broadcastRoomEvent(
          roomId,
          {
            type: 'room:media-state',
            roomId,
            peerId: ws.userId || (typeof msg.peerId === 'string' ? msg.peerId.slice(0, 80) : 'guest'),
            micOn: Boolean(msg.micOn),
            cameraOn: Boolean(msg.cameraOn),
            screenSharing: Boolean(msg.screenSharing),
            screenStreamId:
              typeof msg.screenStreamId === 'string' ? msg.screenStreamId.slice(0, 120) : null,
          },
          ws
        );
        return;
      }

      // Live room emoji reactions broadcast to other room participants
      if (type === 'room:reaction') {
        const roomId = typeof msg.roomId === 'string' ? msg.roomId.slice(0, 120) : '';
        const emoji = sanitizeText(String(msg.emoji || ''), 16);
        if (!roomId || !emoji) return;
        broadcastRoomEvent(
          roomId,
          {
            type: 'room:reaction',
            roomId,
            id:
              typeof msg.id === 'string'
                ? msg.id.slice(0, 64)
                : `ws-react-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            peerId:
              ws.userId ||
              (typeof msg.peerId === 'string' ? msg.peerId.slice(0, 80) : 'guest'),
            peerName: ws.userName || sanitizeText(String(msg.peerName || 'Peer'), 80),
            emoji,
          },
          ws
        );
        return;
      }

      // 1-on-1 DM typing indicator
      if (type === 'dm:typing') {
        const targetUserId =
          typeof msg.targetUserId === 'string' ? msg.targetUserId : '';
        if (!targetUserId || !ws.userId) return;
        const sockets = userSockets.get(targetUserId);
        if (!sockets) return;
        for (const s of sockets) {
          safeSend(s, {
            type: 'dm:typing',
            fromUserId: ws.userId,
            fromName: ws.userName || 'Peer',
            isTyping: Boolean(msg.isTyping),
          });
        }
      }
    });

    ws.on('close', () => {
      if (ws.userId) {
        const set = userSockets.get(ws.userId);
        set?.delete(ws);
        if (set && set.size === 0) {
          userSockets.delete(ws.userId);
        }
      }
      for (const roomId of ws.rooms) {
        roomSockets.get(roomId)?.delete(ws);
        broadcastRoomEvent(roomId, {
          type: 'rtc:peer-left',
          roomId,
          peerId: ws.userId || 'guest',
        });
        emitRoomPresence(roomId);
      }
      ws.rooms.clear();
    });
  });

  return {
    pushNotificationToUser,
    pushDirectMessage,
    broadcastRoomEvent,
    getOnlineUserIds: () => Array.from(userSockets.keys()),
  };
}
