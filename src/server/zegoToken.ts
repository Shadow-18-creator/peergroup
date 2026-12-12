import { createCipheriv, randomBytes, randomInt } from 'crypto';

export interface ZegoServerConfig {
  configured: boolean;
  appId: number;
  serverSecret: string;
  serverUrl: string;
  backupServerUrl?: string;
}

const IV_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

function makeNonce(): number {
  return randomInt(-2147483648, 2147483647);
}

function makeRandomIv(): string {
  const bytes = randomBytes(16);
  let iv = '';
  for (let i = 0; i < 16; i++) {
    iv += IV_ALPHABET.charAt(bytes[i] % IV_ALPHABET.length);
  }
  return iv;
}

function getAlgorithm(secret: string): string {
  const key = Buffer.from(secret);
  switch (key.length) {
    case 16:
      return 'aes-128-cbc';
    case 24:
      return 'aes-192-cbc';
    case 32:
      return 'aes-256-cbc';
    default:
      throw new Error(`Invalid ZEGOCLOUD server secret length: ${key.length}`);
  }
}

function aesEncrypt(plainText: string, secret: string, iv: string): Buffer {
  const cipher = createCipheriv(getAlgorithm(secret), secret, iv);
  cipher.setAutoPadding(true);
  return Buffer.concat([cipher.update(plainText), cipher.final()]);
}

/**
 * Generates an official ZEGOCLOUD Token04 for WebRTC room authentication.
 * Matches ZEGOCLOUD/zego_server_assistant Token04 binary format:
 * '04' + base64(int64BE(expire) + uint16BE(ivLen) + iv + uint16BE(cipherLen) + aesCbcCipher)
 */
export function generateZegoToken04(
  appId: number,
  userId: string,
  secret: string,
  effectiveTimeInSeconds = 3600,
  payload = ''
): string {
  if (!Number.isInteger(appId) || appId <= 0) {
    throw new Error('Invalid ZEGOCLOUD AppID');
  }
  if (!userId || typeof userId !== 'string') {
    throw new Error('Invalid ZEGOCLOUD userId');
  }
  if (!secret || typeof secret !== 'string' || Buffer.from(secret).length !== 32) {
    throw new Error('ZEGO_SERVER_SECRET must be a 32-byte string');
  }
  if (!Number.isFinite(effectiveTimeInSeconds) || effectiveTimeInSeconds <= 0) {
    throw new Error('Invalid token effectiveTimeInSeconds');
  }

  const createTime = Math.floor(Date.now() / 1000);
  const expire = createTime + Math.floor(effectiveTimeInSeconds);
  const tokenInfo = {
    app_id: appId,
    user_id: userId,
    nonce: makeNonce(),
    ctime: createTime,
    expire,
    payload: payload || '',
  };

  const iv = makeRandomIv();
  const encryptedBuf = aesEncrypt(JSON.stringify(tokenInfo), secret, iv);

  const b1 = new Uint8Array(8);
  const b2 = new Uint8Array(2);
  const b3 = new Uint8Array(2);
  new DataView(b1.buffer).setBigInt64(0, BigInt(expire), false);
  new DataView(b2.buffer).setUint16(0, iv.length, false);
  new DataView(b3.buffer).setUint16(0, encryptedBuf.byteLength, false);

  const packed = Buffer.concat([
    Buffer.from(b1),
    Buffer.from(b2),
    Buffer.from(iv),
    Buffer.from(b3),
    encryptedBuf,
  ]);

  return `04${packed.toString('base64')}`;
}

export function getZegoServerConfig(): ZegoServerConfig {
  const rawAppId = (process.env.ZEGO_APP_ID ?? '').trim();
  const appId = Number(rawAppId);
  const serverSecret = (process.env.ZEGO_SERVER_SECRET ?? '').trim();
  const serverUrl = (process.env.ZEGO_SERVER_URL ?? '').trim();
  const backupServerUrl = (process.env.ZEGO_BACKUP_SERVER_URL ?? '').trim() || undefined;

  const configured =
    Number.isInteger(appId) &&
    appId > 0 &&
    Buffer.from(serverSecret).length === 32 &&
    serverUrl.startsWith('wss://');

  return {
    configured,
    appId: Number.isInteger(appId) ? appId : 0,
    serverSecret,
    serverUrl,
    backupServerUrl,
  };
}
