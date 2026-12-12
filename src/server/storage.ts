import { eq } from 'drizzle-orm';
import fs from 'fs/promises';
import { db } from '../db/index.ts';
import { uploadedFiles } from '../db/schema.ts';
import { resolveConfinedPath } from './security.ts';

function getSupabaseStorageConfig() {
  const url = (process.env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  const bucket = (process.env.SUPABASE_STORAGE_BUCKET ?? 'peergroup-uploads').trim() || 'peergroup-uploads';
  return {
    configured: Boolean(url.startsWith('https://') && serviceKey),
    url,
    serviceKey,
    bucket,
  };
}

/**
 * Persists an uploaded file permanently in Supabase (Supabase Storage if service key
 * is configured, and always backed by the `uploaded_files` Postgres table so files
 * survive ephemeral Render/Railway container restarts without requiring extra secrets).
 */
export async function persistUploadedFile(params: {
  uploadsDir: string;
  filename: string;
  uploaderUserId: string;
  kind: string;
  mimeType: string;
  originalName: string;
  sizeBytes: number;
  buffer: Buffer;
}): Promise<void> {
  const safePath = resolveConfinedPath(params.uploadsDir, params.filename);
  if (!safePath) {
    throw new Error('Invalid upload destination.');
  }

  // Optional external Supabase Storage offload if service_role key is configured
  const supa = getSupabaseStorageConfig();
  if (supa.configured) {
    try {
      const objectUrl = `${supa.url}/storage/v1/object/${encodeURIComponent(supa.bucket)}/${encodeURIComponent(params.filename)}`;
      const resp = await fetch(objectUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${supa.serviceKey}`,
          apikey: supa.serviceKey,
          'Content-Type': params.mimeType,
          'x-upsert': 'true',
        },
        body: new Uint8Array(params.buffer),
      });
      if (resp.ok) {
        await fs.writeFile(safePath, params.buffer).catch(() => {});
        return;
      }
    } catch {
      // Fall through cleanly to Supabase Postgres persistent table
    }
  }

  // Permanent storage in Supabase PostgreSQL `uploaded_files` table
  await db
    .insert(uploadedFiles)
    .values({
      filename: params.filename,
      uploaderUserId: params.uploaderUserId,
      kind: params.kind,
      mimeType: params.mimeType,
      originalName: params.originalName,
      sizeBytes: params.sizeBytes,
      data: params.buffer,
    })
    .onConflictDoUpdate({
      target: uploadedFiles.filename,
      set: {
        mimeType: params.mimeType,
        sizeBytes: params.sizeBytes,
        data: params.buffer,
      },
    });

  // Warm local filesystem cache (best-effort)
  await fs.writeFile(safePath, params.buffer).catch(() => {});
}

/**
 * Reads an uploaded file from local disk cache first, falling back to
 * Supabase PostgreSQL (`uploaded_files`) or Supabase Storage so files remain
 * available across container restarts and redeploys.
 */
export async function loadUploadedFile(params: {
  uploadsDir: string;
  filename: string;
}): Promise<{ buffer: Buffer; mimeType?: string } | { localPath: string } | null> {
  const safePath = resolveConfinedPath(params.uploadsDir, params.filename);
  if (!safePath) return null;

  try {
    await fs.access(safePath);
    return { localPath: safePath };
  } catch {
    // Not on ephemeral local disk; fetch from permanent Supabase store
  }

  const [row] = await db
    .select({
      data: uploadedFiles.data,
      mimeType: uploadedFiles.mimeType,
    })
    .from(uploadedFiles)
    .where(eq(uploadedFiles.filename, params.filename))
    .limit(1);

  if (row?.data) {
    const buffer = Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);
    await fs.mkdir(params.uploadsDir, { recursive: true }).catch(() => {});
    await fs.writeFile(safePath, buffer).catch(() => {});
    return { buffer, mimeType: row.mimeType };
  }

  const supa = getSupabaseStorageConfig();
  if (supa.configured) {
    try {
      const objectUrl = `${supa.url}/storage/v1/object/${encodeURIComponent(supa.bucket)}/${encodeURIComponent(params.filename)}`;
      const resp = await fetch(objectUrl, {
        headers: {
          Authorization: `Bearer ${supa.serviceKey}`,
          apikey: supa.serviceKey,
        },
      });
      if (resp.ok) {
        const arr = await resp.arrayBuffer();
        const buffer = Buffer.from(arr);
        const mimeType = resp.headers.get('content-type') || undefined;
        await fs.mkdir(params.uploadsDir, { recursive: true }).catch(() => {});
        await fs.writeFile(safePath, buffer).catch(() => {});
        return { buffer, mimeType };
      }
    } catch {
      // Fall through cleanly to 404
    }
  }

  return null;
}
