import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';

const PRIMARY_BASE_URL = 'https://primary.adaption.test/api/v1';
const FALLBACK_BASE_URL = 'https://fallback.adaption.test/api/v1';
const PRIMARY_MODEL_ID = 'primary-test-model';
const FALLBACK_MODEL_ID = 'glm-5.3-flash';

// Configured before importing the module: the fallback base URL/model are read at module load.
process.env.ADAPTION_API_KEY = 'test-adaption-api-key';
process.env.ADAPTION_MODEL_ID = PRIMARY_MODEL_ID;
process.env.ADAPTION_API_BASE_URL = PRIMARY_BASE_URL;
process.env.ADAPTION_ENABLE_FALLBACK = 'true';
process.env.ADAPTION_FALLBACK_MODEL_ID = FALLBACK_MODEL_ID;
process.env.ADAPTION_FALLBACK_BASE_URL = FALLBACK_BASE_URL;

const { evaluateProjectWithAdaption } = await import('../server/adaptionVerify.ts');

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

function modelReportPayload(overallScore: number): Record<string, unknown> {
  return {
    overall_score: overallScore,
    verification_status: 'verified',
    summary: 'Clear module boundaries with a couple of validation gaps to tighten up.',
    category_scores: {
      code_quality: 88,
      architecture: 84,
      security: 80,
      documentation: 76,
      completeness: 82,
    },
    critical_issues: [
      {
        title: 'Missing input validation on the submit handler',
        severity: 'medium',
        file: 'submitted-snippet',
        description: 'User input reaches the database without a schema check.',
        recommendation: 'Validate the payload with a zod schema before persisting it.',
      },
    ],
  };
}

function assertValidReport(
  report: Awaited<ReturnType<typeof evaluateProjectWithAdaption>>
): void {
  assert.equal(typeof report.model, 'string');
  assert.ok(report.model.length > 0);
  assert.equal(typeof report.summary, 'string');
  assert.ok(report.summary.length > 0);
  assert.equal(Number.isFinite(Date.parse(report.verifiedAt)), true);
  assert.equal(Number.isInteger(report.overallScore), true);
  assert.ok(report.overallScore >= 0 && report.overallScore <= 100);
  assert.ok(['verified', 'needs_review', 'flagged'].includes(report.verificationStatus));
  assert.deepEqual(report.filesAnalyzed, ['submitted-snippet']);
  assert.equal(Array.isArray(report.criticalIssues), true);
  for (const [key, value] of Object.entries(report.categoryScores)) {
    assert.equal(typeof key, 'string');
    assert.equal(Number.isInteger(value), true);
    assert.ok(value >= 0 && value <= 100);
  }
  for (const issue of report.criticalIssues) {
    assert.equal(typeof issue.title, 'string');
    assert.ok(['critical', 'high', 'medium', 'low', 'info'].includes(issue.severity));
    assert.equal(typeof issue.description, 'string');
  }
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  fetchCalls.length = 0;
});

test('evaluateProjectWithAdaption uses the primary ADAPTION_MODEL_ID when it responds in time', async () => {
  installFetchMock((url) => {
    if (url === `${PRIMARY_BASE_URL}/responses`) {
      return jsonResponse({ output_text: JSON.stringify(modelReportPayload(91)) });
    }
    return jsonResponse({ error: `unexpected request to ${url}` }, 500);
  });

  const report = await evaluateProjectWithAdaption({
    title: 'Peer Ledger',
    description: 'A small ledger app submitted for peer review.',
    code: 'export const answer = 42;',
  });

  assert.equal(report.model, PRIMARY_MODEL_ID);
  assert.equal(report.overallScore, 91);
  assert.equal(report.verificationStatus, 'verified');
  assertValidReport(report);

  // The primary endpoint answered, so the fallback endpoint must never be contacted.
  assert.deepEqual(
    fetchCalls.map((call) => call.url),
    [`${PRIMARY_BASE_URL}/responses`]
  );
  assert.equal(
    fetchCalls.some((call) => call.url.startsWith(FALLBACK_BASE_URL)),
    false
  );
  assert.match(fetchCalls[0].body, new RegExp(`"model":"${PRIMARY_MODEL_ID}"`));
});

test('evaluateProjectWithAdaption falls back to ADAPTION_FALLBACK_MODEL_ID when the primary endpoint fails', async () => {
  installFetchMock((url) => {
    if (url.startsWith(FALLBACK_BASE_URL)) {
      return jsonResponse({
        choices: [{ message: { content: JSON.stringify(modelReportPayload(72)) } }],
      });
    }
    return jsonResponse({ error: 'primary model unavailable' }, 503);
  });

  const report = await evaluateProjectWithAdaption({ code: 'console.log("hello peers");' });

  assert.equal(report.model, FALLBACK_MODEL_ID);
  assert.equal(report.model, 'glm-5.3-flash');
  assert.equal(report.overallScore, 72);
  assert.equal(report.verificationStatus, 'verified');
  assertValidReport(report);

  // Primary was attempted (and failed) before the fallback produced the report.
  assert.ok(fetchCalls.some((call) => call.url.startsWith(PRIMARY_BASE_URL)));

  const fallbackCalls = fetchCalls.filter((call) => call.url.startsWith(FALLBACK_BASE_URL));
  assert.ok(fallbackCalls.length > 0);
  assert.match(fallbackCalls[0].body, /"model":"glm-5\.3-flash"/);
});

test('evaluateProjectWithAdaption falls back to ADAPTION_FALLBACK_MODEL_ID when the primary endpoint times out', async () => {
  installFetchMock((url) => {
    if (url.startsWith(PRIMARY_BASE_URL)) {
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    }
    return jsonResponse({ output_text: JSON.stringify(modelReportPayload(64)) });
  });

  const report = await evaluateProjectWithAdaption({ code: 'export {};' });

  assert.equal(report.model, FALLBACK_MODEL_ID);
  assert.equal(report.overallScore, 64);
  assertValidReport(report);

  assert.ok(fetchCalls.some((call) => call.url.startsWith(PRIMARY_BASE_URL)));
  assert.ok(fetchCalls.some((call) => call.url.startsWith(FALLBACK_BASE_URL)));
});

test('normalizeAdaptionEvaluation derives a needs_review status from a mid-range score', async () => {
  installFetchMock((url) => {
    if (url === `${PRIMARY_BASE_URL}/responses`) {
      const payload = modelReportPayload(62);
      delete payload.verification_status;
      return jsonResponse({ output_text: JSON.stringify(payload) });
    }
    return jsonResponse({ error: `unexpected request to ${url}` }, 500);
  });

  const report = await evaluateProjectWithAdaption({ code: 'export const x = 1;' });

  assert.equal(report.model, PRIMARY_MODEL_ID);
  assert.equal(report.overallScore, 62);
  assert.equal(report.verificationStatus, 'needs_review');
  assertValidReport(report);
});
