import { apiRequest } from './apiClient';

export interface ZegoTokenResponse {
  configured: boolean;
  appId?: number;
  serverUrl?: string;
  serverUrls?: string[];
  userId?: string;
  token?: string;
}

export function sanitizeZegoRoomId(roomId: string): string {
  return (
    roomId.replace(/[^a-zA-Z0-9~!@#$%^&*()_+\-=,;.<>/]/g, '_').slice(0, 128) ||
    'peergroup-room'
  );
}

export function sanitizeZegoStreamPart(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'peer';
}

export function buildZegoMainStreamId(roomId: string, userId: string): string {
  return `pg_main_${sanitizeZegoStreamPart(roomId)}_${sanitizeZegoStreamPart(userId)}`;
}

export function buildZegoScreenStreamId(roomId: string, userId: string): string {
  return `pg_scr_${sanitizeZegoStreamPart(roomId)}_${sanitizeZegoStreamPart(userId)}`;
}

export function isZegoScreenStreamId(streamId: string): boolean {
  return streamId.startsWith('pg_scr_');
}

export async function fetchZegoRoomToken(roomId: string): Promise<ZegoTokenResponse> {
  return apiRequest<ZegoTokenResponse>('/api/zego/token', {
    method: 'POST',
    body: { roomId },
  });
}
