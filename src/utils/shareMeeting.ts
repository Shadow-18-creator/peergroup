/**
 * Shared meeting invite URL & clipboard/native-share helpers.
 */

export function buildMeetingInviteUrl(roomId: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost:3000';
  return `${origin}/?room=${encodeURIComponent(roomId)}`;
}

export function buildMeetingInviteText(params: {
  roomId: string;
  title: string;
  topic?: string;
  hostName?: string;
}): string {
  const url = buildMeetingInviteUrl(params.roomId);
  const hostLine = params.hostName ? ` hosted by ${params.hostName}` : '';
  const topicLine = params.topic ? ` (${params.topic})` : '';
  return `Join "${params.title}"${topicLine}${hostLine} on PeerGroup: ${url}`;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  }

  return false;
}
