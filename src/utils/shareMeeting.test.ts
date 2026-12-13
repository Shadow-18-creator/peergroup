import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMeetingInviteText,
  buildMeetingInviteUrl,
  copyTextToClipboard,
} from './shareMeeting';

test('buildMeetingInviteUrl falls back to localhost and encodes the room id', () => {
  assert.equal(buildMeetingInviteUrl('room-ts-night'), 'http://localhost:3000/?room=room-ts-night');
  assert.equal(
    buildMeetingInviteUrl('room 1/2'),
    'http://localhost:3000/?room=room%201%2F2'
  );
  assert.equal(buildMeetingInviteUrl(''), 'http://localhost:3000/?room=');
});

test('buildMeetingInviteText includes the topic, host, and invite link when provided', () => {
  assert.equal(
    buildMeetingInviteText({
      roomId: 'room-ts-night',
      title: 'TypeScript & React Evening Co-Working',
      topic: 'TypeScript',
      hostName: 'Arjun Mehta',
    }),
    'Join "TypeScript & React Evening Co-Working" (TypeScript) hosted by Arjun Mehta on PeerGroup: http://localhost:3000/?room=room-ts-night'
  );
});

test('buildMeetingInviteText omits the optional topic and host segments', () => {
  assert.equal(
    buildMeetingInviteText({ roomId: 'room-sql', title: 'SQL Study Room' }),
    'Join "SQL Study Room" on PeerGroup: http://localhost:3000/?room=room-sql'
  );
  assert.equal(
    buildMeetingInviteText({
      roomId: 'room-sql',
      title: 'SQL Study Room',
      topic: '',
      hostName: '',
    }),
    'Join "SQL Study Room" on PeerGroup: http://localhost:3000/?room=room-sql'
  );
});

test('copyTextToClipboard reports failure when no clipboard or DOM is available', async () => {
  assert.equal(await copyTextToClipboard('peer invite link'), false);
});
