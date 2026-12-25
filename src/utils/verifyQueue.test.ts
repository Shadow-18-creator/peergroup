import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearVerifyJobsForTest,
  enqueueVerifyJob,
  getVerifyJob,
} from '../server/verifyQueue.ts';
import type { ProjectVerificationReport } from '../server/adaptionVerify.ts';

afterEach(() => {
  clearVerifyJobsForTest();
});

function sampleReport(): ProjectVerificationReport {
  return {
    model: 'fullstack_eval',
    verifiedAt: new Date().toISOString(),
    filesAnalyzed: ['src/index.ts', 'README.md'],
    overallScore: 88,
    verificationStatus: 'verified',
    summary: 'Clean architecture and tests.',
    categoryScores: {
      code_quality: 88,
      architecture: 90,
      security: 86,
      documentation: 89,
      completeness: 87,
    },
    criticalIssues: [],
  };
}

async function waitForTerminal(jobId: string, userId: string) {
  for (let i = 0; i < 40; i++) {
    const job = getVerifyJob(jobId, userId);
    if (job && (job.status === 'completed' || job.status === 'failed')) {
      return job;
    }
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error(`Job ${jobId} did not finish in time`);
}

test('enqueueVerifyJob transitions through progress stages and completes with report', async () => {
  const seenStatuses: string[] = [];
  const created = enqueueVerifyJob({
    userId: 'user-1',
    onUpdate: (j) => seenStatuses.push(j.status),
    runner: async (onProgress) => {
      onProgress({
        status: 'fetching',
        progress: 15,
        stage: 'Fetching files…',
        filesTotal: 10,
      });
      onProgress({
        status: 'evaluating',
        progress: 60,
        stage: 'Analyzing batch 2/3…',
        batchesTotal: 3,
        batchesCompleted: 2,
      });
      return {
        ok: true,
        report: sampleReport(),
        savedToProject: true,
        pointsAwardedDelta: 15,
      };
    },
  });

  assert.equal(created.status, 'queued');
  assert.equal(created.userId, 'user-1');

  const done = await waitForTerminal(created.id, 'user-1');
  assert.equal(done.status, 'completed');
  assert.equal(done.progress, 100);
  assert.equal(done.result?.pointsAwardedDelta, 15);
  assert.equal(done.result?.report.overallScore, 88);
  assert.deepEqual(seenStatuses, ['fetching', 'evaluating', 'completed']);
});

test('getVerifyJob enforces ownership checks while allowing admins', async () => {
  const created = enqueueVerifyJob({
    userId: 'owner-1',
    runner: async () => ({
      ok: true,
      report: sampleReport(),
      savedToProject: false,
      pointsAwardedDelta: 0,
    }),
  });

  assert.equal(getVerifyJob(created.id, 'other-user', false), null);
  assert.ok(getVerifyJob(created.id, 'owner-1', false));
  assert.ok(getVerifyJob(created.id, 'admin-1', true));

  await waitForTerminal(created.id, 'owner-1');
});

test('enqueueVerifyJob captures runner errors cleanly with failed status', async () => {
  const created = enqueueVerifyJob({
    userId: 'user-2',
    runner: async () => {
      throw new Error('GitHub repo unreachable');
    },
  });

  const failed = await waitForTerminal(created.id, 'user-2');
  assert.equal(failed.status, 'failed');
  assert.equal(failed.error, 'GitHub repo unreachable');
  assert.equal(failed.result, undefined);
});
