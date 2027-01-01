import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearVerifyJobsForTest,
  enqueueVerifyJob,
  getVerifyJob,
} from '../server/verifyQueue.ts';
import type { ProjectVerificationReport } from '../server/adaptionVerify.ts';

function makeDummyReport(overallScore = 82): ProjectVerificationReport {
  return {
    model: 'fullstack_eval',
    verifiedAt: new Date().toISOString(),
    githubUrl: 'https://github.com/example/repo',
    filesAnalyzed: ['src/index.ts'],
    overallScore,
    verificationStatus: 'verified',
    summary: 'Verified dummy report.',
    categoryScores: {
      codeQuality: overallScore,
      architecture: overallScore,
      security: overallScore,
      documentation: overallScore,
      completeness: overallScore,
    },
    criticalIssues: [],
    reportSignature: 'test-sig',
  };
}

function waitTick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 25));
}

test('getVerifyJob enforces owner IDOR protection and admin override', async () => {
  clearVerifyJobsForTest();
  const job = enqueueVerifyJob({
    userId: 'user-owner',
    runner: async () => ({
      ok: true,
      report: makeDummyReport(85),
      savedToProject: true,
      pointsAwardedDelta: 30,
    }),
  });

  // Missing job returns null
  assert.equal(getVerifyJob('vjob-does-not-exist', 'user-owner'), null);

  // Another non-admin user cannot read owner's job
  assert.equal(getVerifyJob(job.id, 'user-attacker', false), null);

  // Owner can read
  const owned = getVerifyJob(job.id, 'user-owner', false);
  assert.ok(owned);
  assert.equal(owned.id, job.id);

  // Admin can read
  const adminView = getVerifyJob(job.id, 'user-admin', true);
  assert.ok(adminView);
  assert.equal(adminView.id, job.id);

  await waitTick();
  clearVerifyJobsForTest();
});

test('enqueueVerifyJob clamps out-of-range progress updates and returns immutable clones', async () => {
  clearVerifyJobsForTest();
  const seenProgress: number[] = [];

  const job = enqueueVerifyJob({
    userId: 'user-1',
    runner: async (onProgress) => {
      onProgress({ status: 'fetching', progress: -45, stage: 'Fetching' });
      onProgress({ status: 'evaluating', progress: 150, stage: 'Evaluating' });
      onProgress({ status: 'synthesizing', progress: 99.6, stage: 'Synthesizing' });
      return {
        ok: true,
        report: makeDummyReport(75),
        savedToProject: false,
        pointsAwardedDelta: 0,
      };
    },
    onUpdate: (snap) => {
      seenProgress.push(snap.progress);
    },
  });

  // Mutating the returned clone must not corrupt stored job state
  job.stage = 'MUTATED_EXTERNALLY';
  job.progress = 999;
  const freshBefore = getVerifyJob(job.id, 'user-1');
  assert.ok(freshBefore);
  assert.notEqual(freshBefore.stage, 'MUTATED_EXTERNALLY');
  assert.notEqual(freshBefore.progress, 999);

  await waitTick();
  const completed = getVerifyJob(job.id, 'user-1');
  assert.ok(completed);
  assert.equal(completed.status, 'completed');
  assert.equal(completed.progress, 100);
  // Intermediate updates are clamped to [0, 99]
  assert.deepEqual(seenProgress, [0, 99, 99, 100]);
  clearVerifyJobsForTest();
});

test('enqueueVerifyJob evicts oldest jobs beyond MAX_JOBS (200)', () => {
  clearVerifyJobsForTest();
  const createdIds: string[] = [];

  for (let i = 0; i < 205; i++) {
    const job = enqueueVerifyJob({
      userId: 'user-bulk',
      runner: async () => ({
        ok: true,
        report: makeDummyReport(),
        savedToProject: false,
        pointsAwardedDelta: 0,
      }),
    });
    createdIds.push(job.id);
  }

  // Newest job must still exist
  assert.ok(getVerifyJob(createdIds[createdIds.length - 1], 'user-bulk'));

  // Count surviving jobs; pruneJobs caps map at 200
  let surviving = 0;
  for (const id of createdIds) {
    if (getVerifyJob(id, 'user-bulk')) surviving += 1;
  }
  assert.equal(surviving, 200);
  clearVerifyJobsForTest();
});
