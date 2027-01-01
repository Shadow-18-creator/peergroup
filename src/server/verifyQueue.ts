import crypto from 'node:crypto';
import type {
  ProjectVerificationReport,
  VerifyProgressUpdate,
} from './adaptionVerify.ts';

export type VerifyJobStatus =
  | 'queued'
  | 'fetching'
  | 'evaluating'
  | 'synthesizing'
  | 'completed'
  | 'failed';

export interface VerifyJobResult {
  ok: true;
  report: ProjectVerificationReport;
  savedToProject: boolean;
  pointsAwardedDelta: number;
}

export interface VerifyJob {
  id: string;
  userId: string;
  status: VerifyJobStatus;
  progress: number;
  stage: string;
  filesTotal?: number;
  filesAnalyzed?: number;
  batchesTotal?: number;
  batchesCompleted?: number;
  model?: string;
  usedFallback?: boolean;
  elapsedSec?: number;
  estimatedRemainingSec?: number;
  result?: VerifyJobResult;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

const JOB_TTL_MS = 60 * 60 * 1000; // 1 hour
const MAX_JOBS = 200;

const jobs = new Map<string, VerifyJob>();

function pruneJobs(now = Date.now()): void {
  for (const [id, job] of jobs.entries()) {
    const updated = Date.parse(job.updatedAt);
    if (
      (job.status === 'completed' || job.status === 'failed') &&
      Number.isFinite(updated) &&
      now - updated > JOB_TTL_MS
    ) {
      jobs.delete(id);
    }
  }
  if (jobs.size > MAX_JOBS) {
    const sorted = [...jobs.entries()].sort(
      (a, b) => Date.parse(a[1].updatedAt) - Date.parse(b[1].updatedAt)
    );
    const excess = jobs.size - MAX_JOBS;
    for (let i = 0; i < excess; i++) {
      jobs.delete(sorted[i][0]);
    }
  }
}

export function cloneVerifyJob(job: VerifyJob): VerifyJob {
  return { ...job };
}

export function enqueueVerifyJob(params: {
  userId: string;
  runner: (onProgress: (update: VerifyProgressUpdate) => void) => Promise<VerifyJobResult>;
  onUpdate?: (job: VerifyJob) => void;
}): VerifyJob {
  pruneJobs();
  const now = new Date().toISOString();
  const id = `vjob-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const job: VerifyJob = {
    id,
    userId: params.userId,
    status: 'queued',
    progress: 2,
    stage: 'Queued verification job…',
    createdAt: now,
    updatedAt: now,
  };
  jobs.set(id, job);

  const emit = (patch: Partial<VerifyJob>) => {
    Object.assign(job, patch, { updatedAt: new Date().toISOString() });
    params.onUpdate?.(cloneVerifyJob(job));
  };

  setImmediate(() => {
    void (async () => {
      try {
        const result = await params.runner((update) => {
          emit({
            status: update.status,
            progress: Math.max(0, Math.min(99, Math.round(update.progress))),
            stage: update.stage,
            ...(update.filesTotal !== undefined ? { filesTotal: update.filesTotal } : {}),
            ...(update.filesAnalyzed !== undefined ? { filesAnalyzed: update.filesAnalyzed } : {}),
            ...(update.batchesTotal !== undefined ? { batchesTotal: update.batchesTotal } : {}),
            ...(update.batchesCompleted !== undefined
              ? { batchesCompleted: update.batchesCompleted }
              : {}),
            ...(update.model !== undefined ? { model: update.model } : {}),
            ...(update.usedFallback !== undefined ? { usedFallback: update.usedFallback } : {}),
            ...(update.elapsedSec !== undefined ? { elapsedSec: update.elapsedSec } : {}),
            ...(update.estimatedRemainingSec !== undefined
              ? { estimatedRemainingSec: update.estimatedRemainingSec }
              : {}),
          });
        });

        emit({
          status: 'completed',
          progress: 100,
          stage: 'Verification complete.',
          model: result.report.model,
          filesAnalyzed: result.report.filesAnalyzed.length,
          result,
          error: undefined,
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to verify project with Adaption AI.';
        emit({
          status: 'failed',
          stage: 'Verification failed.',
          error: message,
        });
      }
    })();
  });

  return cloneVerifyJob(job);
}

export function getVerifyJob(
  jobId: string,
  requesterUserId: string,
  isAdmin = false
): VerifyJob | null {
  pruneJobs();
  const job = jobs.get(jobId);
  if (!job) return null;
  if (!isAdmin && job.userId !== requesterUserId) return null;
  return cloneVerifyJob(job);
}

export function clearVerifyJobsForTest(): void {
  jobs.clear();
}
