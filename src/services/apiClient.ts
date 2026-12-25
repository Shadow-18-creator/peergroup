import { getActiveFirebaseIdToken } from '../lib/firebase';
import type { HydratedWorkspacePayload } from '../server/bootstrap';

// Held strictly in JS memory (never written to localStorage/sessionStorage)
let inMemoryAuthToken: string | null = null;

export function setSessionAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getSessionAuthToken(): string | null {
  return inMemoryAuthToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function buildAuthHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'X-PeerGroup-Client': 'web',
    ...extra,
  };
  let token = inMemoryAuthToken;
  if (!token) {
    token = await getActiveFirebaseIdToken();
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    tokenOverride?: string;
  } = {}
): Promise<T> {
  const headers = await buildAuthHeaders(
    options.body !== undefined ? { 'Content-Type': 'application/json' } : undefined
  );
  if (options.tokenOverride) {
    headers.Authorization = `Bearer ${options.tokenOverride}`;
  }

  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    credentials: 'include',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = { error: text };
    }
  }

  if (!res.ok) {
    let errMsg =
      typeof json.error === 'string'
        ? json.error
        : `Request failed (${res.status})`;
    if (errMsg.trimStart().startsWith('<')) {
      errMsg = `Server gateway error (HTTP ${res.status}): the request timed out or the server is restarting. Please retry in a few seconds.`;
    }
    throw new ApiError(errMsg, res.status);
  }

  return json as T;
}

export async function uploadMediaFile(
  file: File,
  kind: 'avatar' | 'cover' | 'resource' | 'attachment' | 'certificate'
): Promise<{ url: string; name: string; mimeType: string; sizeBytes: number }> {
  const headers = await buildAuthHeaders();
  const formData = new FormData();
  formData.append('kind', kind);
  formData.append('file', file);

  const res = await fetch('/api/uploads', {
    method: 'POST',
    headers,
    credentials: 'include',
    body: formData,
  });

  const data = (await res.json()) as {
    url?: string;
    name?: string;
    mimeType?: string;
    sizeBytes?: number;
    error?: string;
  };
  if (!res.ok || !data.url) {
    throw new ApiError(data.error || 'File upload failed.', res.status);
  }
  return {
    url: data.url,
    name: data.name || file.name,
    mimeType: data.mimeType || file.type,
    sizeBytes: data.sizeBytes || file.size,
  };
}

export async function fetchWorkspaceBootstrap(): Promise<HydratedWorkspacePayload> {
  return apiRequest<HydratedWorkspacePayload>('/api/bootstrap');
}

export interface VerifyJobSnapshot<TReport = unknown> {
  id: string;
  status: 'queued' | 'fetching' | 'evaluating' | 'synthesizing' | 'completed' | 'failed';
  progress: number;
  stage: string;
  filesTotal?: number;
  filesAnalyzed?: number;
  batchesTotal?: number;
  batchesCompleted?: number;
  model?: string;
  usedFallback?: boolean;
  result?: {
    ok: true;
    report: TReport;
    savedToProject: boolean;
    pointsAwardedDelta: number;
  };
  error?: string;
}

export async function verifyProjectAsync<TReport = unknown>(
  payload: {
    projectId?: string;
    githubUrl?: string;
    code?: string;
    title?: string;
    description?: string;
  },
  onProgress?: (job: VerifyJobSnapshot<TReport>) => void
): Promise<{
  ok: true;
  report: TReport;
  savedToProject: boolean;
  pointsAwardedDelta: number;
}> {
  const start = await apiRequest<{
    ok: true;
    jobId: string;
    job: VerifyJobSnapshot<TReport>;
  }>('/api/projects/verify/async', {
    method: 'POST',
    body: payload,
  });

  onProgress?.(start.job);

  const deadline = Date.now() + 8 * 60 * 1000;
  let transientErrors = 0;

  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1500));
    try {
      const poll = await apiRequest<{ ok: true; job: VerifyJobSnapshot<TReport> }>(
        `/api/projects/verify/jobs/${encodeURIComponent(start.jobId)}`
      );
      transientErrors = 0;
      onProgress?.(poll.job);
      if (poll.job.status === 'completed' && poll.job.result) {
        return poll.job.result;
      }
      if (poll.job.status === 'failed') {
        throw new ApiError(poll.job.error || 'AI verification failed.', 400);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
        throw err;
      }
      transientErrors += 1;
      if (transientErrors >= 5) {
        throw err;
      }
    }
  }

  throw new ApiError('Verification timed out while waiting for the background job.', 504);
}

export function trackAnalyticsEvent(
  eventName: string,
  category = 'engagement',
  metadata?: Record<string, string | number>
): void {
  apiRequest('/api/analytics/event', {
    method: 'POST',
    body: { eventName, category, metadata },
  }).catch(() => {
    // Non-blocking analytics
  });
}
