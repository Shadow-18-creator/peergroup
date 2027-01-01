import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';

const PRIMARY_BASE_URL = 'http://127.0.0.1:4321/v1';
const FALLBACK_BASE_URL = 'https://fallback.batch.test/api/v1';
const PRIMARY_MODEL_ID = 'primary-batch-model';
const FALLBACK_MODEL_ID = 'glm-5.3-flash';
const REPO_API_URL = 'https://api.github.com/repos/peer-org/peer-repo';
const TREE_API_URL = `${REPO_API_URL}/git/trees/main?recursive=1`;

// Configured before importing the module: the fallback base URL/model are read at module load.
process.env.ADAPTION_API_KEY = ['test', 'adaption', 'key'].join('-');
process.env.ADAPTION_MODEL_ID = PRIMARY_MODEL_ID;
process.env.ADAPTION_API_BASE_URL = PRIMARY_BASE_URL;
process.env.ADAPTION_ENABLE_FALLBACK = 'true';
process.env.ADAPTION_FALLBACK_MODEL_ID = FALLBACK_MODEL_ID;
process.env.ADAPTION_FALLBACK_BASE_URL = FALLBACK_BASE_URL;

const {
  clearBatchSummaryCacheForTest,
  evaluateProjectWithAdaption,
  fetchGithubRepoFiles,
  normalizeAdaptionEvaluation,
  parseGithubRepoUrl,
} = await import('../server/adaptionVerify.ts');

const originalFetch = globalThis.fetch;
const fetchCalls: Array<{ url: string; body: string }> = [];

type FetchHandler = (url: string, init: RequestInit | undefined) => Response | Promise<Response>;

function installFetchMock(handler: FetchHandler): void {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : String((input as Request).url);
    fetchCalls.push({ url, body: typeof init?.body === 'string' ? init.body : '' });
    return await handler(url, init);
  }) as typeof fetch;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function chatPayload(payload: Record<string, unknown>): Response {
  return jsonResponse({
    choices: [{ message: { content: JSON.stringify(payload) } }],
  });
}

function batchPayload(): Record<string, unknown> {
  return {
    batch_score: 82,
    strengths: 'Clear module boundaries in this batch.',
    issues: [
      {
        title: 'Missing validation',
        severity: 'medium',
        file: 'src/file1.ts',
        description: 'Payload reaches persistence unchecked.',
        recommendation: 'Validate with a schema.',
      },
    ],
  };
}

function finalReportPayload(overallScore = 88): Record<string, unknown> {
  return {
    overall_score: overallScore,
    verification_status: 'verified',
    summary: 'Coherent architecture with a few validation gaps left to close.',
    category_scores: {
      code_quality: 90,
      architecture: 86,
      security: 82,
      documentation: 78,
      completeness: 84,
    },
    critical_issues: [
      {
        title: 'Unvalidated request body',
        severity: 'medium',
        file: 'src/file1.ts',
        description: 'Request input is stored without schema validation.',
        recommendation: 'Add a zod schema at the boundary.',
      },
    ],
  };
}

function githubFiles(count: number): Array<{ path: string; size: number }> {
  return Array.from({ length: count }, (_unused, index) => ({
    path: `src/file${index + 1}.ts`,
    size: 2000,
  }));
}

function modelCalls(): Array<{ url: string; body: string }> {
  return fetchCalls.filter(
    (call) => call.url.includes('127.0.0.1') || call.url.startsWith(FALLBACK_BASE_URL)
  );
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  fetchCalls.length = 0;
  clearBatchSummaryCacheForTest();
});

test('parseGithubRepoUrl accepts repos, .git suffixes, and tree branches', () => {
  assert.deepEqual(parseGithubRepoUrl('https://github.com/owner/repo'), {
    owner: 'owner',
    repo: 'repo',
    branch: undefined,
  });
  assert.deepEqual(parseGithubRepoUrl('https://www.github.com/owner/repo.git'), {
    owner: 'owner',
    repo: 'repo',
    branch: undefined,
  });
  assert.deepEqual(parseGithubRepoUrl('https://github.com/owner/repo/tree/develop'), {
    owner: 'owner',
    repo: 'repo',
    branch: 'develop',
  });
  assert.deepEqual(parseGithubRepoUrl('http://github.com/owner/repo/'), {
    owner: 'owner',
    repo: 'repo',
    branch: undefined,
  });
  assert.deepEqual(parseGithubRepoUrl('  https://github.com/owner/repo  '), {
    owner: 'owner',
    repo: 'repo',
    branch: undefined,
  });
  // A trailing "tree" segment without a branch name keeps the default branch.
  assert.deepEqual(parseGithubRepoUrl('https://github.com/owner/repo/tree'), {
    owner: 'owner',
    repo: 'repo',
    branch: undefined,
  });
});

test('parseGithubRepoUrl rejects non-GitHub hosts, bad protocols, and malformed paths', () => {
  assert.equal(parseGithubRepoUrl('https://gitlab.com/owner/repo'), null);
  assert.equal(parseGithubRepoUrl('ftp://github.com/owner/repo'), null);
  assert.equal(parseGithubRepoUrl('https://github.com/owner'), null);
  assert.equal(parseGithubRepoUrl('https://github.com'), null);
  assert.equal(parseGithubRepoUrl('not a url'), null);
  assert.equal(parseGithubRepoUrl(''), null);
  assert.equal(parseGithubRepoUrl('https://github.com/own er/repo'), null);
});

test('normalizeAdaptionEvaluation clamps scores, normalizes severities, and caps issues', () => {
  const rawIssues: Array<Record<string, unknown>> = Array.from(
    { length: 15 },
    (_unused, index) => ({
      title: `Issue ${index + 1}`,
      severity: ['error', 'warning', 'weird', 'critical'][index % 4],
      description: `Detail ${index + 1}`,
    })
  );
  rawIssues[0] = { description: 'No title or severity provided' };

  const report = normalizeAdaptionEvaluation(
    {
      overall_score: 150,
      category_scores: {
        code_quality: 'not-a-number',
        architecture: -20,
        security: 33.6,
        documentation: '77',
      },
      critical_issues: rawIssues,
    },
    { model: 'edge-model', githubUrl: 'https://github.com/owner/repo', filesAnalyzed: ['a.ts', 'b.ts', 'c.ts'] }
  );

  assert.equal(report.overallScore, 100);
  assert.equal(report.verificationStatus, 'verified');
  assert.deepEqual(report.categoryScores, {
    code_quality: 100,
    architecture: 0,
    security: 34,
    documentation: 77,
  });
  assert.equal(report.criticalIssues.length, 12);

  assert.equal(report.criticalIssues[0].title, 'Code observation');
  assert.equal(report.criticalIssues[0].severity, 'medium');
  assert.equal(report.criticalIssues[1].title, 'Issue 2');
  assert.equal(report.criticalIssues[1].severity, 'medium');
  assert.equal(report.criticalIssues[2].severity, 'low');
  assert.equal(report.criticalIssues[3].severity, 'critical');
  assert.equal(report.criticalIssues[4].severity, 'high');

  assert.equal(report.summary, 'Evaluated 3 file(s) with an overall score of 100/100.');
  assert.equal(report.model, 'edge-model');
  assert.equal(report.githubUrl, 'https://github.com/owner/repo');
  assert.deepEqual(report.filesAnalyzed, ['a.ts', 'b.ts', 'c.ts']);
  assert.equal(Number.isFinite(Date.parse(report.verifiedAt)), true);
});

test('normalizeAdaptionEvaluation derives the status from score bands', () => {
  const statusFor = (score: number): string =>
    normalizeAdaptionEvaluation({ overall_score: score }, { model: 'm', filesAnalyzed: [] })
      .verificationStatus;

  assert.equal(statusFor(100), 'verified');
  assert.equal(statusFor(90), 'verified');
  assert.equal(statusFor(75), 'verified');
  assert.equal(statusFor(74), 'needs_review');
  assert.equal(statusFor(50), 'needs_review');
  assert.equal(statusFor(49), 'flagged');
  assert.equal(statusFor(0), 'flagged');
});

test('normalizeAdaptionEvaluation lets an explicit status override the score band', () => {
  const statusFor = (score: number, status: string): string =>
    normalizeAdaptionEvaluation(
      { overall_score: score, verification_status: status },
      { model: 'm', filesAnalyzed: [] }
    ).verificationStatus;

  assert.equal(statusFor(10, 'pass'), 'verified');
  assert.equal(statusFor(10, 'approved'), 'verified');
  assert.equal(statusFor(95, 'fail'), 'flagged');
  assert.equal(statusFor(95, 'rejected'), 'flagged');
  assert.equal(statusFor(95, 'review'), 'needs_review');
  assert.equal(statusFor(95, 'needs_review'), 'needs_review');
  assert.equal(statusFor(95, '  VERIFIED  '), 'verified');
});

test('normalizeAdaptionEvaluation reads alias keys and maps issue aliases', () => {
  const report = normalizeAdaptionEvaluation(
    {
      overallScore: 81,
      categories: { architecture: 90 },
      findings: [
        {
          name: 'N+1 queries',
          level: 'warning',
          path: 'src/db.ts',
          details: 'Loop issues one query per row.',
          fix: 'Batch the query with an IN clause.',
        },
      ],
      verificationStatus: 'review',
      summary: '  Solid structure with one query hotspot.  ',
    },
    { model: 'alias-model', filesAnalyzed: ['src/db.ts'] }
  );

  assert.equal(report.overallScore, 81);
  assert.equal(report.verificationStatus, 'needs_review');
  assert.equal(report.summary, 'Solid structure with one query hotspot.');
  assert.deepEqual(report.categoryScores, { architecture: 90 });
  assert.equal(report.criticalIssues.length, 1);
  assert.deepEqual(report.criticalIssues[0], {
    title: 'N+1 queries',
    severity: 'medium',
    file: 'src/db.ts',
    description: 'Loop issues one query per row.',
    recommendation: 'Batch the query with an IN clause.',
  });

  const issueAlias = normalizeAdaptionEvaluation(
    { criticalIssues: [{ issue: 'Hardcoded API key', severity: 'severe' }] },
    { model: 'm', filesAnalyzed: [] }
  );
  assert.equal(issueAlias.criticalIssues[0].title, 'Hardcoded API key');
  assert.equal(issueAlias.criticalIssues[0].severity, 'high');

  const issuesAlias = normalizeAdaptionEvaluation(
    { issues: [{ title: 'Unused dependency' }] },
    { model: 'm', filesAnalyzed: [] }
  );
  assert.equal(issuesAlias.criticalIssues[0].title, 'Unused dependency');
  assert.equal(issuesAlias.criticalIssues[0].severity, 'medium');
  assert.deepEqual(issuesAlias.categoryScores, {});
  assert.equal(issuesAlias.summary, 'Evaluated 0 file(s) with an overall score of 75/100.');
});

function installRepoModelMock(options: {
  failPrimary: boolean;
  failFirstBatchEverywhere: boolean;
}): void {
  const files = githubFiles(8);
  installFetchMock((url, init) => {
    const body = typeof init?.body === 'string' ? init.body : '';
    const isBatchRequest = body.includes('summarizing one batch of files');
    const isFirstBatch = body.includes('Batch 1/2');

    if (url === REPO_API_URL) return jsonResponse({ default_branch: 'main' });
    if (url === TREE_API_URL) {
      return jsonResponse({
        tree: files.map((file) => ({ path: file.path, type: 'blob', size: file.size })),
      });
    }
    if (url.startsWith('https://raw.githubusercontent.com/')) {
      return new Response('x'.repeat(2000), { status: 200 });
    }

    if (url === `${PRIMARY_BASE_URL}/chat/completions`) {
      if (options.failPrimary) {
        return jsonResponse({ error: 'primary model unavailable' }, 503);
      }
      if (options.failFirstBatchEverywhere && isFirstBatch) {
        return jsonResponse({ error: 'primary batch failed' }, 500);
      }
      return isBatchRequest ? chatPayload(batchPayload()) : chatPayload(finalReportPayload(88));
    }

    if (url === `${FALLBACK_BASE_URL}/responses`) {
      if (options.failFirstBatchEverywhere && isFirstBatch) {
        return jsonResponse({ error: 'fallback batch failed' }, 500);
      }
      return jsonResponse({
        output_text: JSON.stringify(
          isBatchRequest ? batchPayload() : finalReportPayload(72)
        ),
      });
    }

    return jsonResponse({ error: `unexpected request to ${url}` }, 500);
  });
}

test('evaluateProjectWithAdaption map-reduces large repositories in batches', async () => {
  installRepoModelMock({ failPrimary: false, failFirstBatchEverywhere: false });

  const report = await evaluateProjectWithAdaption({
    githubUrl: 'https://github.com/peer-org/peer-repo',
    title: 'Peer Ledger',
    description: 'A peer-reviewed ledger application.',
  });

  assert.equal(report.model, PRIMARY_MODEL_ID);
  assert.equal(report.overallScore, 88);
  assert.equal(report.verificationStatus, 'verified');
  assert.equal(report.githubUrl, 'https://github.com/peer-org/peer-repo');
  assert.deepEqual(report.filesAnalyzed, [
    'src/file1.ts',
    'src/file2.ts',
    'src/file3.ts',
    'src/file4.ts',
    'src/file5.ts',
    'src/file6.ts',
    'src/file7.ts',
    'src/file8.ts',
  ]);

  const calls = modelCalls();
  assert.equal(calls.length, 3, 'two batch calls plus one synthesis call');
  assert.equal(
    calls.every((call) => call.url === `${PRIMARY_BASE_URL}/chat/completions`),
    true
  );
  assert.equal(
    fetchCalls.some((call) => call.url === `${PRIMARY_BASE_URL}/responses`),
    false,
    'a direct chat endpoint must never be probed for /responses'
  );
  assert.equal(
    calls.filter((call) => call.body.includes('BATCH REVIEW SUMMARIES')).length,
    1
  );
  assert.equal(calls.filter((call) => call.body.includes('Batch 1/2')).length, 1);
  assert.equal(calls.filter((call) => call.body.includes('Batch 2/2')).length, 1);
});

test('evaluateProjectWithAdaption keeps going when one batch is unrecoverable', async () => {
  installRepoModelMock({ failPrimary: false, failFirstBatchEverywhere: true });

  const report = await evaluateProjectWithAdaption({
    githubUrl: 'https://github.com/peer-org/peer-repo',
  });

  // The failed batch is replaced with a neutral summary and the synthesis still runs.
  assert.equal(report.filesAnalyzed.length, 8);
  assert.equal(report.overallScore, 72);
  assert.equal(report.model, FALLBACK_MODEL_ID);

  const primaryCalls = fetchCalls.filter((call) => call.url.includes('127.0.0.1'));
  // A failed /responses call falls through to /chat/completions on the same provider,
  // so count the provider entry point rather than every retry.
  const fallbackEntryCalls = fetchCalls.filter(
    (call) => call.url === `${FALLBACK_BASE_URL}/responses`
  );
  assert.equal(primaryCalls.length, 2, 'both batches attempted the primary endpoint');
  assert.equal(
    fallbackEntryCalls.length,
    2,
    'the failed batch retried on the fallback, and synthesis skipped the primary'
  );
});

test('evaluateProjectWithAdaption falls back for every batch once the primary is down', async () => {
  installRepoModelMock({ failPrimary: true, failFirstBatchEverywhere: false });

  const report = await evaluateProjectWithAdaption({
    githubUrl: 'https://github.com/peer-org/peer-repo',
  });

  assert.equal(report.model, FALLBACK_MODEL_ID);
  assert.equal(report.model, 'glm-5.3-flash');
  assert.equal(report.overallScore, 72);
  assert.equal(report.filesAnalyzed.length, 8);

  const primaryCalls = fetchCalls.filter((call) => call.url.includes('127.0.0.1'));
  const fallbackCalls = fetchCalls.filter((call) =>
    call.url.startsWith(FALLBACK_BASE_URL)
  );
  assert.equal(primaryCalls.length, 2, 'each batch tried the primary once');
  assert.equal(
    fallbackCalls.length,
    3,
    'two batches plus the synthesis continued on the fallback model'
  );
  for (const call of fallbackCalls) {
    assert.match(call.body, /"model":"glm-5\.3-flash"/);
  }
});

test('fetchGithubRepoFiles rejects non-GitHub URLs and unreachable repositories', async () => {
  installFetchMock(() => jsonResponse({ error: 'unexpected' }, 500));
  await assert.rejects(
    () => fetchGithubRepoFiles('https://example.com/owner/repo'),
    /valid public GitHub repository URL/
  );

  installFetchMock(() => jsonResponse({ error: 'Not Found' }, 404));
  await assert.rejects(
    () => fetchGithubRepoFiles('https://github.com/peer-org/peer-repo'),
    /not found or is private/
  );

  installFetchMock((url) => {
    if (url === REPO_API_URL) return jsonResponse({ default_branch: 'main' });
    if (url === TREE_API_URL) return jsonResponse({ tree: [] });
    return jsonResponse({ error: 'unexpected' }, 500);
  });
  await assert.rejects(
    () => fetchGithubRepoFiles('https://github.com/peer-org/peer-repo'),
    /No readable source files were found/
  );

  installFetchMock((url) => {
    if (url === REPO_API_URL) return jsonResponse({ default_branch: 'main' });
    if (url === TREE_API_URL) {
      return jsonResponse({
        tree: [{ path: 'src/app.ts', type: 'blob', size: 1200 }],
      });
    }
    return jsonResponse({ error: 'raw download failed' }, 404);
  });
  await assert.rejects(
    () => fetchGithubRepoFiles('https://github.com/peer-org/peer-repo'),
    /Could not download files from the GitHub repository/
  );
});

test('fetchGithubRepoFiles and evaluateProjectWithAdaption process oversized files and full README without size caps', async () => {
  const fullReadme = `# Peer Project\n${'Detailed documentation line.\n'.repeat(120)}END_OF_README_MARKER`;
  const hugeFile = `export const bigData = "${'x'.repeat(160_000)}";`;

  installFetchMock((url, init) => {
    if (url === REPO_API_URL) return jsonResponse({ default_branch: 'main' });
    if (url === TREE_API_URL) {
      return jsonResponse({
        tree: [
          { path: 'README.md', type: 'blob', size: fullReadme.length },
          { path: 'src/huge.ts', type: 'blob', size: 250_000 },
          { path: 'src/index.ts', type: 'blob', size: 500 },
        ],
      });
    }
    if (url.endsWith('/README.md')) return new Response(fullReadme, { status: 200 });
    if (url.endsWith('/src/huge.ts')) return new Response(hugeFile, { status: 200 });
    if (url.endsWith('/src/index.ts')) return new Response('export const ok = true;', { status: 200 });
    if (url.startsWith(`${PRIMARY_BASE_URL}/chat/completions`)) {
      const body = String(init?.body || '');
      if (body.includes('BATCH REVIEW SUMMARIES')) {
        return jsonResponse({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  overall_score: 94,
                  verification_status: 'verified',
                  summary: 'Full repo and README analyzed cleanly.',
                  category_scores: {
                    code_quality: 92,
                    architecture: 94,
                    security: 95,
                    documentation: 96,
                    completeness: 93,
                  },
                  critical_issues: [],
                }),
              },
            },
          ],
        });
      }
      return jsonResponse({
        choices: [
          {
            message: {
              content: JSON.stringify({
                batch_score: 93,
                strengths: 'Chunk analyzed cleanly.',
                issues: [],
              }),
            },
          },
        ],
      });
    }
    return jsonResponse({ error: `unexpected ${url}` }, 500);
  });

  const report = await evaluateProjectWithAdaption({
    githubUrl: 'https://github.com/peer-org/peer-repo',
  });

  assert.equal(report.overallScore, 94);
  assert.equal(report.categoryScores.documentation, 96);
  assert.deepEqual(report.filesAnalyzed, ['README.md', 'src/index.ts', 'src/huge.ts']);

  const synthesisCall = modelCalls().find((c) => c.body.includes('BATCH REVIEW SUMMARIES'));
  assert.ok(synthesisCall, 'synthesis call should run');
  assert.equal(synthesisCall.body.includes('END_OF_README_MARKER'), true, 'full README must reach synthesis');
});

test('fetchGithubRepoFiles and evaluateProjectWithAdaption process 200+ files including config, script, and extensionless files', async () => {
  const treeEntries: Array<{ path: string; type: string; size: number }> = [
    { path: 'README.md', type: 'blob', size: 200 },
    { path: 'Dockerfile', type: 'blob', size: 150 },
    { path: 'Makefile', type: 'blob', size: 120 },
    { path: '.env.example', type: 'blob', size: 100 },
    { path: 'prisma/schema.prisma', type: 'blob', size: 180 },
    { path: 'scripts/deploy.sh', type: 'blob', size: 90 },
    { path: 'node_modules/pkg/index.js', type: 'blob', size: 50 },
    { path: 'packages/web/node_modules/dep/index.js', type: 'blob', size: 50 },
    { path: 'package-lock.json', type: 'blob', size: 5000 },
  ];
  for (let i = 1; i <= 194; i++) {
    const ext = i % 3 === 0 ? '.vue' : i % 2 === 0 ? '.ts' : '.py';
    treeEntries.push({ path: `src/module_${i}${ext}`, type: 'blob', size: 200 });
  }

  let transientFailures = 0;
  installFetchMock((url, init) => {
    if (url === REPO_API_URL) return jsonResponse({ default_branch: 'main' });
    if (url === TREE_API_URL) return jsonResponse({ tree: treeEntries });
    if (url.includes('raw.githubusercontent.com')) {
      if (url.endsWith('/src/module_1.py') && transientFailures === 0) {
        transientFailures++;
        return new Response('temporary 503', { status: 503 });
      }
      return new Response(`// content for ${url.split('/').pop()}\n`.repeat(8), { status: 200 });
    }
    if (url.startsWith(`${PRIMARY_BASE_URL}/chat/completions`)) {
      const body = String(init?.body || '');
      if (body.includes('BATCH REVIEW SUMMARIES')) {
        return jsonResponse({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  overall_score: 89,
                  verification_status: 'verified',
                  summary: 'All 200 source and config files analyzed.',
                  category_scores: {
                    code_quality: 88,
                    architecture: 90,
                    security: 89,
                    documentation: 90,
                    completeness: 88,
                  },
                  critical_issues: [],
                }),
              },
            },
          ],
        });
      }
      return jsonResponse({
        choices: [
          {
            message: {
              content: JSON.stringify({
                batch_score: 89,
                strengths: 'Batch ok.',
                issues: [],
              }),
            },
          },
        ],
      });
    }
    return jsonResponse({ error: `unexpected ${url}` }, 500);
  });

  const report = await evaluateProjectWithAdaption({
    githubUrl: 'https://github.com/peer-org/peer-repo',
  });

  assert.equal(report.overallScore, 89);
  assert.equal(report.filesAnalyzed.length, 200);
  assert.equal(report.filesAnalyzed.includes('Dockerfile'), true);
  assert.equal(report.filesAnalyzed.includes('Makefile'), true);
  assert.equal(report.filesAnalyzed.includes('.env.example'), true);
  assert.equal(report.filesAnalyzed.includes('prisma/schema.prisma'), true);
  assert.equal(report.filesAnalyzed.includes('scripts/deploy.sh'), true);
  assert.equal(report.filesAnalyzed.includes('src/module_1.py'), true);
  assert.equal(report.filesAnalyzed.includes('node_modules/pkg/index.js'), false);
  assert.equal(report.filesAnalyzed.includes('packages/web/node_modules/dep/index.js'), false);
  assert.equal(report.filesAnalyzed.includes('package-lock.json'), false);
});

test('evaluateProjectWithAdaption reuses cached batch summaries for unchanged files and re-evaluates changed batches', async () => {
  const bigA = `export const a = "${'A'.repeat(7_000)}";`;
  let bigB = `export const b = "${'B'.repeat(7_000)}";`;

  installFetchMock((url, init) => {
    if (url === REPO_API_URL) return jsonResponse({ default_branch: 'main' });
    if (url === TREE_API_URL) {
      return jsonResponse({
        tree: [
          { path: 'src/a.ts', type: 'blob', size: bigA.length },
          { path: 'src/b.ts', type: 'blob', size: bigB.length },
        ],
      });
    }
    if (url.endsWith('/src/a.ts')) return new Response(bigA, { status: 200 });
    if (url.endsWith('/src/b.ts')) return new Response(bigB, { status: 200 });
    if (url.startsWith(`${PRIMARY_BASE_URL}/chat/completions`)) {
      const body = String(init?.body || '');
      if (body.includes('BATCH REVIEW SUMMARIES')) {
        return chatPayload(finalReportPayload());
      }
      return chatPayload(batchPayload());
    }
    return jsonResponse({ error: `unexpected ${url}` }, 500);
  });

  // Run 1: both batches + synthesis = 3 model calls
  await evaluateProjectWithAdaption({ githubUrl: 'https://github.com/peer-org/peer-repo' });
  const run1BatchCalls = modelCalls().filter((c) => !c.body.includes('BATCH REVIEW SUMMARIES'));
  assert.equal(run1BatchCalls.length, 2);

  // Run 2: unchanged files -> 0 batch model calls, only synthesis
  fetchCalls.length = 0;
  const stages: string[] = [];
  await evaluateProjectWithAdaption({
    githubUrl: 'https://github.com/peer-org/peer-repo',
    onProgress: (u) => stages.push(u.stage),
  });
  const run2BatchCalls = modelCalls().filter((c) => !c.body.includes('BATCH REVIEW SUMMARIES'));
  assert.equal(run2BatchCalls.length, 0);
  assert.ok(stages.some((s) => s.includes('cached')));

  // Run 3: only src/b.ts changes -> exactly 1 batch model call (src/a.ts stays cached)
  fetchCalls.length = 0;
  bigB = `export const b = "${'C'.repeat(7_000)}";`;
  await evaluateProjectWithAdaption({ githubUrl: 'https://github.com/peer-org/peer-repo' });
  const run3BatchCalls = modelCalls().filter((c) => !c.body.includes('BATCH REVIEW SUMMARIES'));
  assert.equal(run3BatchCalls.length, 1);
  assert.equal(run3BatchCalls[0].body.includes('src/b.ts'), true);
});
