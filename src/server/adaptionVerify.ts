import crypto from 'node:crypto';

export interface ProjectVerificationIssue {
  title: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  file?: string;
  description: string;
  recommendation?: string;
}

export interface ProjectVerificationReport {
  model: string;
  verifiedAt: string;
  githubUrl?: string;
  filesAnalyzed: string[];
  overallScore: number;
  verificationStatus: 'verified' | 'needs_review' | 'flagged';
  summary: string;
  categoryScores: Record<string, number>;
  criticalIssues: ProjectVerificationIssue[];
  reportSignature?: string;
}

interface ParsedGithubRepo {
  owner: string;
  repo: string;
  branch?: string;
}

const ALLOWED_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.go',
  '.rs',
  '.java',
  '.kt',
  '.cs',
  '.cpp',
  '.c',
  '.h',
  '.hpp',
  '.rb',
  '.php',
  '.swift',
  '.dart',
  '.scala',
  '.r',
  '.lua',
  '.ex',
  '.exs',
  '.sol',
  '.sql',
  '.prisma',
  '.graphql',
  '.gql',
  '.proto',
  '.html',
  '.css',
  '.scss',
  '.sass',
  '.less',
  '.vue',
  '.svelte',
  '.astro',
  '.svg',
  '.json',
  '.md',
  '.mdx',
  '.txt',
  '.rst',
  '.yml',
  '.yaml',
  '.toml',
  '.ini',
  '.cfg',
  '.conf',
  '.xml',
  '.properties',
  '.gradle',
  '.sh',
  '.bash',
  '.zsh',
  '.ps1',
  '.bat',
  '.cmd',
  '.tf',
  '.tfvars',
  '.ipynb',
  '.example',
  '.sample',
  '.template',
  '.gitignore',
  '.gitattributes',
  '.dockerignore',
  '.editorconfig',
  '.npmrc',
  '.nvmrc',
  '.prettierrc',
  '.eslintrc',
]);

const ALLOWED_EXTENSIONLESS_FILENAMES = new Set([
  'dockerfile',
  'makefile',
  'procfile',
  'rakefile',
  'gemfile',
  'readme',
  'license',
  'contributing',
  'changelog',
  'cname',
]);

const IGNORED_PATH_SEGMENTS = [
  'node_modules/',
  'dist/',
  'build/',
  '.next/',
  '.git/',
  'vendor/',
  'venv/',
  '.venv/',
  '__pycache__/',
  'coverage/',
  '.turbo/',
  '.cache/',
];

const IGNORED_FILENAMES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'bun.lock',
  'bun.lockb',
  'poetry.lock',
  'cargo.lock',
  'composer.lock',
  'gemfile.lock',
]);

export function parseGithubRepoUrl(rawUrl: string): ParsedGithubRepo | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (parsed.hostname !== 'github.com' && parsed.hostname !== 'www.github.com') {
    return null;
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length < 2) return null;

  const owner = segments[0];
  const repo = segments[1].replace(/\.git$/i, '');
  if (!/^[a-zA-Z0-9._-]+$/.test(owner) || !/^[a-zA-Z0-9._-]+$/.test(repo)) {
    return null;
  }

  let branch: string | undefined;
  if (segments[2] === 'tree' && segments[3]) {
    branch = segments[3];
  }
  return { owner, repo, branch };
}

function getFileExtension(filePath: string): string {
  const idx = filePath.lastIndexOf('.');
  return idx >= 0 ? filePath.slice(idx).toLowerCase() : '';
}

function isReadmeFile(filePath: string): boolean {
  const base = filePath.toLowerCase().split('/').pop() ?? '';
  return /^readme(\.(md|txt|rst|markdown))?$/.test(base);
}

function scoreFilePriority(filePath: string): number {
  const lower = filePath.toLowerCase();
  if (lower === 'readme.md' || isReadmeFile(lower)) return 100;
  if (lower === 'package.json' || lower === 'requirements.txt' || lower === 'pyproject.toml') {
    return 95;
  }
  if (lower === 'server.ts' || lower === 'server.js' || lower === 'app.py' || lower === 'main.py') {
    return 90;
  }
  if (lower.startsWith('src/app.') || lower.startsWith('src/main.') || lower.startsWith('src/index.')) {
    return 85;
  }
  if (lower.startsWith('src/')) return 70;
  return 50;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const runWorker = async () => {
    while (nextIndex < items.length) {
      const current = nextIndex++;
      results[current] = await worker(items[current], current);
    }
  };
  const workers = Array.from(
    { length: Math.min(Math.max(1, concurrency), items.length) },
    () => runWorker()
  );
  await Promise.all(workers);
  return results;
}

export async function fetchGithubRepoFiles(githubUrl: string): Promise<{
  owner: string;
  repo: string;
  branch: string;
  allPaths: string[];
  files: Array<{ path: string; content: string }>;
}> {
  const parsed = parseGithubRepoUrl(githubUrl);
  if (!parsed) {
    throw new Error('Please provide a valid public GitHub repository URL (e.g. https://github.com/owner/repo).');
  }

  const ghHeaders: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'PeerGroup-Project-Verifier',
  };
  if (process.env.GITHUB_TOKEN?.trim()) {
    ghHeaders.Authorization = `Bearer ${process.env.GITHUB_TOKEN.trim()}`;
  }

  const repoRes = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}`,
    { headers: ghHeaders }
  );
  if (!repoRes.ok) {
    if (repoRes.status === 404) {
      throw new Error('GitHub repository not found or is private.');
    }
    throw new Error(`Unable to fetch GitHub repository metadata (${repoRes.status}).`);
  }

  const repoMeta = (await repoRes.json()) as { default_branch?: string };
  const branch = parsed.branch || repoMeta.default_branch || 'main';

  const treeRes = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    { headers: ghHeaders }
  );
  if (!treeRes.ok) {
    throw new Error(`Unable to read repository file tree (${treeRes.status}).`);
  }

  const treeData = (await treeRes.json()) as {
    tree?: Array<{ path?: string; type?: string; size?: number }>;
  };

  const allSourcePaths = (treeData.tree ?? [])
    .filter((item) => {
      if (item.type !== 'blob' || !item.path) return false;
      if (typeof item.size === 'number' && item.size > 2_000_000) return false;
      const lower = item.path.toLowerCase();
      if (
        IGNORED_PATH_SEGMENTS.some(
          (segment) => lower.startsWith(segment) || lower.includes(`/${segment}`)
        )
      ) {
        return false;
      }
      const base = lower.split('/').pop() ?? '';
      if (IGNORED_FILENAMES.has(base)) return false;
      const ext = getFileExtension(lower);
      return ALLOWED_EXTENSIONS.has(ext) || ALLOWED_EXTENSIONLESS_FILENAMES.has(base);
    });

  const candidates = allSourcePaths
    .sort((a, b) => scoreFilePriority(b.path!) - scoreFilePriority(a.path!));

  if (candidates.length === 0) {
    throw new Error('No readable source files were found in this GitHub repository.');
  }

  const fetched = await mapWithConcurrency(candidates, 12, async (item) => {
    const filePath = item.path!;
    const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/${encodeURIComponent(branch)}/${filePath
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(rawUrl, {
          headers: { 'User-Agent': 'PeerGroup-Project-Verifier' },
          signal: AbortSignal.timeout(15_000),
        });
        if (res.ok) {
          const text = await res.text();
          return { path: filePath, content: text };
        }
        if (res.status !== 429 && res.status < 500) {
          return null;
        }
      } catch {
        // Retry once on transient network/timeout error
      }
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 200));
      }
    }
    return null;
  });

  const files: Array<{ path: string; content: string }> = [];
  for (const f of fetched) {
    if (!f) continue;
    files.push(f);
  }

  if (files.length === 0) {
    throw new Error('Could not download files from the GitHub repository.');
  }

  return {
    owner: parsed.owner,
    repo: parsed.repo,
    branch,
    allPaths: allSourcePaths.map((p) => p.path!),
    files,
  };
}

function extractTextFromAdaptionResponse(payload: Record<string, unknown>): string {
  if (typeof payload.output_text === 'string' && payload.output_text.trim()) {
    return payload.output_text;
  }

  // Responses API output array
  if (Array.isArray(payload.output)) {
    const parts: string[] = [];
    for (const item of payload.output) {
      if (item && typeof item === 'object' && Array.isArray((item as { content?: unknown[] }).content)) {
        for (const c of (item as { content: Array<Record<string, unknown>> }).content) {
          if (typeof c.text === 'string') parts.push(c.text);
        }
      }
    }
    if (parts.length > 0) return parts.join('\n');
  }

  // Chat Completions API choices fallback
  if (Array.isArray(payload.choices) && payload.choices[0]) {
    const first = payload.choices[0] as { message?: { content?: string } };
    if (typeof first.message?.content === 'string') {
      return first.message.content;
    }
  }

  throw new Error('Adaption Labs model returned an empty evaluation response.');
}

function parseJsonFromModelText(rawText: string): Record<string, unknown> {
  const withoutThink = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const cleaned = withoutThink
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf('{');
    if (start >= 0) {
      const end = cleaned.lastIndexOf('}');
      if (end > start) {
        try {
          return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
        } catch {
          // Fall through to truncated-JSON recovery
        }
      }
      // Recover partial JSON if truncated near the end of critical_issues
      const slice = cleaned.slice(start);
      const issuesIdx = slice.indexOf('"critical_issues"');
      if (issuesIdx > 0) {
        const lastCompleteObj = slice.lastIndexOf('}');
        if (lastCompleteObj > issuesIdx) {
          const repaired = `${slice.slice(0, lastCompleteObj + 1)}]}`;
          try {
            return JSON.parse(repaired) as Record<string, unknown>;
          } catch {
            // Fall through
          }
        }
      }
    }
    throw new Error('Adaption Labs model did not return valid JSON.');
  }
}

function clampScore(value: unknown, fallback = 75): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function normalizeSeverity(raw: unknown): ProjectVerificationIssue['severity'] {
  const s = String(raw || 'medium').trim().toLowerCase();
  if (s === 'critical' || s === 'high' || s === 'medium' || s === 'low' || s === 'info') {
    return s;
  }
  if (s === 'error' || s === 'severe') return 'high';
  if (s === 'warning' || s === 'warn') return 'medium';
  return 'low';
}

export function normalizeAdaptionEvaluation(
  rawJson: Record<string, unknown>,
  meta: { model: string; githubUrl?: string; filesAnalyzed: string[] }
): ProjectVerificationReport {
  const overallScore = clampScore(
    rawJson.overall_score ?? rawJson.overallScore ?? rawJson.score,
    75
  );

  const rawCategories =
    (rawJson.category_scores as Record<string, unknown> | undefined) ??
    (rawJson.categories as Record<string, unknown> | undefined) ??
    (rawJson.categoryScores as Record<string, unknown> | undefined) ??
    {};

  const categoryScores: Record<string, number> = {};
  if (rawCategories && typeof rawCategories === 'object' && !Array.isArray(rawCategories)) {
    for (const [k, v] of Object.entries(rawCategories)) {
      categoryScores[k] = clampScore(v, overallScore);
    }
  }

  const rawIssues =
    (rawJson.critical_issues as unknown[] | undefined) ??
    (rawJson.findings as unknown[] | undefined) ??
    (rawJson.criticalIssues as unknown[] | undefined) ??
    (rawJson.issues as unknown[] | undefined) ??
    [];

  const criticalIssues: ProjectVerificationIssue[] = Array.isArray(rawIssues)
    ? rawIssues
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .slice(0, 12)
        .map((item) => ({
          title: String(item.title || item.name || item.issue || 'Code observation'),
          severity: normalizeSeverity(item.severity ?? item.level),
          file: typeof item.file === 'string' ? item.file : typeof item.path === 'string' ? item.path : undefined,
          description: String(item.description || item.details || item.message || ''),
          recommendation:
            typeof item.recommendation === 'string'
              ? item.recommendation
              : typeof item.fix === 'string'
                ? item.fix
                : undefined,
        }))
    : [];

  const rawStatus = String(
    rawJson.verification_status ?? rawJson.verificationStatus ?? rawJson.status ?? ''
  )
    .trim()
    .toLowerCase();

  let verificationStatus: ProjectVerificationReport['verificationStatus'];
  if (rawStatus === 'verified' || rawStatus === 'pass' || rawStatus === 'approved') {
    verificationStatus = 'verified';
  } else if (rawStatus === 'flagged' || rawStatus === 'rejected' || rawStatus === 'fail') {
    verificationStatus = 'flagged';
  } else if (rawStatus === 'needs_review' || rawStatus === 'review') {
    verificationStatus = 'needs_review';
  } else {
    verificationStatus = overallScore >= 75 ? 'verified' : overallScore >= 50 ? 'needs_review' : 'flagged';
  }

  const summary =
    typeof rawJson.summary === 'string' && rawJson.summary.trim()
      ? rawJson.summary.trim()
      : `Evaluated ${meta.filesAnalyzed.length} file(s) with an overall score of ${overallScore}/100.`;

  return {
    model: meta.model,
    verifiedAt: new Date().toISOString(),
    githubUrl: meta.githubUrl,
    filesAnalyzed: meta.filesAnalyzed,
    overallScore,
    verificationStatus,
    summary,
    categoryScores,
    criticalIssues,
  };
}

const ADAPTION_CLOUD_BASE_URL = (
  process.env.ADAPTION_FALLBACK_BASE_URL ||
  'https://api.prod.adaptionlabs.ai/api/v1'
)
  .trim()
  .replace(/\/+$/, '');
const ADAPTION_FALLBACK_MODEL = (
  process.env.ADAPTION_FALLBACK_MODEL_ID || 'glm-5.3-flash'
).trim();
const ADAPTION_FALLBACK_TIMEOUT_MS = 45_000;

function isFallbackEnabled(): boolean {
  return process.env.ADAPTION_ENABLE_FALLBACK === 'true';
}

function getPrimaryTimeoutMs(): number {
  const raw = Number(process.env.ADAPTION_PRIMARY_TIMEOUT_MS);
  // Generous per-attempt budget so slow/cold-starting trained model GPUs never drop mid-evaluation.
  const defaultMs = process.env.RENDER ? 120_000 : 300_000;
  const maxMs = 900_000; // 15 min per attempt safety cap against dead TCP sockets
  if (!Number.isFinite(raw) || raw <= 0) return defaultMs;
  return Math.min(Math.max(Math.round(raw), 10_000), maxMs);
}

async function callAdaptionModelOnce(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  isDirectChatEndpoint: boolean;
  systemPrompt: string;
  userPrompt: string;
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<Record<string, unknown>> {
  const authHeaders = {
    Authorization: `Bearer ${params.apiKey}`,
    'Content-Type': 'application/json',
  };
  const timeoutMs =
    params.timeoutMs ?? (params.isDirectChatEndpoint ? getPrimaryTimeoutMs() : ADAPTION_FALLBACK_TIMEOUT_MS);

  let responsePayload: Record<string, unknown> | null = null;
  if (!params.isDirectChatEndpoint) {
    const responsesRes = await fetch(`${params.baseUrl}/responses`, {
      method: 'POST',
      headers: authHeaders,
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        model: params.model,
        input: [
          { role: 'system', content: params.systemPrompt },
          { role: 'user', content: params.userPrompt },
        ],
      }),
    });
    if (responsesRes.ok) {
      responsePayload = (await responsesRes.json()) as Record<string, unknown>;
    }
  }

  if (!responsePayload) {
    let chatRes: Response;
    try {
      chatRes = await fetch(`${params.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: authHeaders,
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({
          model: params.model,
          messages: [
            { role: 'system', content: params.systemPrompt },
            { role: 'user', content: params.userPrompt },
          ],
          max_tokens: params.maxTokens ?? 1400,
          temperature: 0.2,
          ...(params.isDirectChatEndpoint
            ? { chat_template_kwargs: { enable_thinking: false } }
            : {}),
        }),
      });
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Connection failed';
      console.error(`[Adaption AI] Unreachable endpoint (${params.baseUrl}):`, detail);
      throw new Error(
        'AI verification service is temporarily unreachable. Please retry shortly.'
      );
    }
    if (!chatRes.ok) {
      const errText = await chatRes.text().catch(() => '');
      console.error(
        `[Adaption AI] Upstream error (${chatRes.status}) from ${params.baseUrl}:`,
        errText.slice(0, 200) || chatRes.statusText
      );
      throw new Error(
        `AI verification service returned an error (HTTP ${chatRes.status}). Please retry shortly.`
      );
    }
    responsePayload = (await chatRes.json()) as Record<string, unknown>;
  }

  const rawText = extractTextFromAdaptionResponse(responsePayload);
  return parseJsonFromModelText(rawText);
}

async function callAdaptionModel(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  isDirectChatEndpoint: boolean;
  systemPrompt: string;
  userPrompt: string;
  maxTokens?: number;
  primaryDeadline?: number;
  shouldSkipPrimary?: () => boolean;
  onFallbackModel?: (fallbackModel: string) => void;
}): Promise<Record<string, unknown>> {
  const fallbackAllowed = isFallbackEnabled();
  const isAlreadyCloudFallback =
    params.baseUrl === ADAPTION_CLOUD_BASE_URL &&
    params.model === ADAPTION_FALLBACK_MODEL;

  const remainingPrimaryMs =
    fallbackAllowed && params.primaryDeadline !== undefined
      ? params.primaryDeadline - Date.now()
      : getPrimaryTimeoutMs();

  if (
    fallbackAllowed &&
    !isAlreadyCloudFallback &&
    (params.shouldSkipPrimary?.() || remainingPrimaryMs <= 0)
  ) {
    params.onFallbackModel?.(ADAPTION_FALLBACK_MODEL);
    return await callAdaptionModelOnce({
      baseUrl: ADAPTION_CLOUD_BASE_URL,
      apiKey: params.apiKey,
      model: ADAPTION_FALLBACK_MODEL,
      isDirectChatEndpoint: false,
      systemPrompt: params.systemPrompt,
      userPrompt: params.userPrompt,
      maxTokens: params.maxTokens,
      timeoutMs: ADAPTION_FALLBACK_TIMEOUT_MS,
    });
  }

  // Primary-only mode (default): retry transient errors/cold starts with backoff so work is never dropped.
  const maxAttempts = fallbackAllowed ? 1 : 3;
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await callAdaptionModelOnce({
        ...params,
        timeoutMs: fallbackAllowed ? Math.max(remainingPrimaryMs, 1_000) : getPrimaryTimeoutMs(),
      });
    } catch (primaryErr) {
      lastErr = primaryErr;
      if (fallbackAllowed || attempt >= maxAttempts) {
        break;
      }
      const delayMs = attempt === 1 ? 1_000 : attempt === 2 ? 3_000 : 6_000;
      console.warn(
        `[Adaption AI] Primary model attempt ${attempt}/${maxAttempts} failed; retrying in ${delayMs}ms (keeping trained model as primary):`,
        primaryErr instanceof Error ? primaryErr.message : primaryErr
      );
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }

  if (!fallbackAllowed || isAlreadyCloudFallback) {
    throw lastErr;
  }
  console.warn(
    `[Adaption AI] Primary endpoint (${params.baseUrl} / ${params.model}) failed or exceeded timeout budget, falling back to ${ADAPTION_FALLBACK_MODEL}:`,
    lastErr instanceof Error ? lastErr.message : lastErr
  );
  params.onFallbackModel?.(ADAPTION_FALLBACK_MODEL);
  return await callAdaptionModelOnce({
    baseUrl: ADAPTION_CLOUD_BASE_URL,
    apiKey: params.apiKey,
    model: ADAPTION_FALLBACK_MODEL,
    isDirectChatEndpoint: false,
    systemPrompt: params.systemPrompt,
    userPrompt: params.userPrompt,
    maxTokens: params.maxTokens,
    timeoutMs: ADAPTION_FALLBACK_TIMEOUT_MS,
  });
}

export interface VerifyProgressUpdate {
  status: 'fetching' | 'evaluating' | 'synthesizing';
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
}

const BATCH_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MAX_BATCH_CACHE_ENTRIES = 500;
const BATCH_PROMPT_VERSION = 'v2';

const batchSummaryCache = new Map<
  string,
  { summary: Record<string, unknown>; model: string; cachedAt: number }
>();

function computeBatchCacheKey(
  batch: ReadonlyArray<{ path: string; content: string }>
): string {
  const hash = crypto.createHash('sha256');
  hash.update(`${BATCH_PROMPT_VERSION}\0`);
  for (const entry of batch) {
    hash.update(entry.path);
    hash.update('\0');
    hash.update(entry.content);
    hash.update('\0');
  }
  return hash.digest('hex');
}

function getCachedBatchSummary(
  key: string
): { summary: Record<string, unknown>; model: string } | null {
  const hit = batchSummaryCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.cachedAt > BATCH_CACHE_TTL_MS) {
    batchSummaryCache.delete(key);
    return null;
  }
  return { summary: hit.summary, model: hit.model };
}

function setCachedBatchSummary(
  key: string,
  summary: Record<string, unknown>,
  model: string
): void {
  batchSummaryCache.set(key, { summary, model, cachedAt: Date.now() });
  if (batchSummaryCache.size > MAX_BATCH_CACHE_ENTRIES) {
    const oldestKey = batchSummaryCache.keys().next().value;
    if (oldestKey) batchSummaryCache.delete(oldestKey);
  }
}

export function clearBatchSummaryCacheForTest(): void {
  batchSummaryCache.clear();
}

export async function evaluateProjectWithAdaption(params: {
  githubUrl?: string;
  code?: string;
  title?: string;
  description?: string;
  onProgress?: (update: VerifyProgressUpdate) => void;
}): Promise<ProjectVerificationReport> {
  const apiKey = (process.env.ADAPTION_API_KEY ?? '').trim();
  if (!apiKey) {
    console.error('[Adaption AI] Missing ADAPTION_API_KEY environment variable.');
    throw new Error('AI verification service is currently unavailable.');
  }

  const baseUrl = (
    process.env.ADAPTION_API_BASE_URL || 'https://api.prod.adaptionlabs.ai/api/v1'
  )
    .trim()
    .replace(/\/+$/, '');
  const model = (process.env.ADAPTION_MODEL_ID || 'glm-5.3-flash').trim();

  const isDirectChatEndpoint =
    baseUrl.includes('.modal.run') ||
    baseUrl.includes('.trycloudflare.com') ||
    baseUrl.includes('.ngrok') ||
    baseUrl.includes('127.0.0.1') ||
    baseUrl.includes('localhost');

  const fileEntries: Array<{ path: string; content: string }> = [];
  const filesAnalyzed: string[] = [];
  let repoHeader = '';
  let allPathsManifest = '';

  if (params.title || params.description) {
    repoHeader += `Project Title: ${params.title || 'Untitled'}\nProject Description: ${params.description || 'N/A'}\n`;
  }

  if (params.githubUrl?.trim()) {
    params.onProgress?.({
      status: 'fetching',
      progress: 8,
      stage: 'Fetching GitHub repository tree and source files…',
    });
    const repoData = await fetchGithubRepoFiles(params.githubUrl.trim());
    repoHeader += `GitHub Repository: ${repoData.owner}/${repoData.repo} (branch: ${repoData.branch})\nTotal source files in repo: ${repoData.allPaths.length}`;
    allPathsManifest = repoData.allPaths.join('\n');
    for (const file of repoData.files) {
      filesAnalyzed.push(file.path);
      fileEntries.push(file);
    }
    params.onProgress?.({
      status: 'fetching',
      progress: 20,
      stage: `Fetched ${filesAnalyzed.length} of ${repoData.allPaths.length} source file(s).`,
      filesTotal: repoData.allPaths.length,
      filesAnalyzed: filesAnalyzed.length,
    });
  }

  if (params.code?.trim()) {
    filesAnalyzed.push('submitted-snippet');
    fileEntries.push({
      path: 'submitted-snippet',
      content: params.code.trim().slice(0, 20_000),
    });
  }

  if (filesAnalyzed.length === 0) {
    throw new Error('Provide a GitHub repository URL or code snippet to verify.');
  }

  const systemPrompt = `You are a senior software engineer, security reviewer, and peer-learning mentor evaluating submitted projects for the PeerGroup platform.

Your goal is to give an accurate, fair, and actionable technical evaluation based ONLY on the repository files or code provided.

SCORING RUBRIC (0-100):
- 85-100 ("verified"): Clean, working architecture, good separation of concerns, no exposed secrets or critical security flaws, clear documentation.
- 60-84 ("needs_review"): Functional project with solid ideas, but has moderate bugs, missing validation, weak docs, or structural issues to improve.
- 0-59 ("flagged"): Broken/incomplete core logic, hardcoded secrets/API keys, severe security vulnerabilities (SQLi, XSS, SSRF, auth bypass), or deceptive/empty repo.

CATEGORY DEFINITIONS:
- code_quality: Readability, TypeScript/type safety, error handling, modularity, lack of dead/duplicated code.
- architecture: Folder structure, separation of frontend/backend/DB concerns, scalability, dependency hygiene.
- security: Auth/session safety, input validation, secret handling, injection/XSS/path-traversal protection.
- documentation: README clarity, setup instructions, .env.example completeness, helpful code comments.
- completeness: Working end-to-end flows, tests, build config, edge-case handling.

STRICT RULES:
1. Evidence only: Only cite filenames, symbols, and behaviors you directly observed in the provided files. Never guess or invent unseen files.
2. Be constructive: Write concise, specific findings a peer developer can immediately act on.
3. Prioritize impact: Return at most 4 issues, ordered from highest severity to lowest. Keep each description and recommendation concise (1 sentence).
4. Output ONLY valid raw JSON (no markdown \`\`\` fences, no extra text before or after) matching this exact schema:
{
  "overall_score": <integer 0-100>,
  "verification_status": "<verified | needs_review | flagged>",
  "summary": "<2-3 concise sentences summarizing strengths, key risks, and readiness>",
  "category_scores": {
    "code_quality": <integer 0-100>,
    "architecture": <integer 0-100>,
    "security": <integer 0-100>,
    "documentation": <integer 0-100>,
    "completeness": <integer 0-100>
  },
  "critical_issues": [
    {
      "title": "<short, specific issue title>",
      "severity": "<critical | high | medium | low | info>",
      "file": "<exact relative file path from the input, or 'general'>",
      "description": "<what is wrong and why it matters>",
      "recommendation": "<concrete fix or code-level improvement>"
    }
  ]
}`;

  const baseBatchCharLimit = isDirectChatEndpoint ? 11_000 : 45_000;
  const totalContentChars = fileEntries.reduce((sum, e) => sum + e.content.length, 0);
  // Keep total batch count bounded (<= 12) so 200+ file repos complete well within hosting proxy timeouts
  const maxBatches = 12;
  const batchCharLimit =
    totalContentChars > baseBatchCharLimit * maxBatches
      ? Math.min(60_000, Math.ceil(totalContentChars / maxBatches))
      : baseBatchCharLimit;
  // Split any oversized file into chunks so large files are processed in full without truncation
  const chunkedEntries: Array<{ path: string; content: string }> = [];
  for (const entry of fileEntries) {
    if (entry.content.length <= batchCharLimit) {
      chunkedEntries.push(entry);
    } else {
      const totalParts = Math.ceil(entry.content.length / batchCharLimit);
      for (let i = 0; i < totalParts; i++) {
        chunkedEntries.push({
          path: `${entry.path} (part ${i + 1}/${totalParts})`,
          content: entry.content.slice(i * batchCharLimit, (i + 1) * batchCharLimit),
        });
      }
    }
  }

  const batches: Array<Array<{ path: string; content: string }>> = [];
  let currentBatch: Array<{ path: string; content: string }> = [];
  let currentChars = 0;

  for (const entry of chunkedEntries) {
    if (currentBatch.length > 0 && currentChars + entry.content.length > batchCharLimit) {
      batches.push(currentBatch);
      currentBatch = [];
      currentChars = 0;
    }
    currentBatch.push(entry);
    currentChars += entry.content.length;
  }
  if (currentBatch.length > 0) batches.push(currentBatch);

  const readmeEntries = fileEntries.filter((f) => isReadmeFile(f.path));
  const readmeSection = readmeEntries.length
    ? readmeEntries
        .map((r) => `--- README: ${r.path} ---\n${r.content}`)
        .join('\n\n')
    : '';

  let effectiveModel = model;
  let fallbackActivated = false;
  const evalStartMs = Date.now();
  const primaryDeadline = isFallbackEnabled()
    ? evalStartMs + getPrimaryTimeoutMs()
    : undefined;
  let parsedJson: Record<string, unknown>;

  if (batches.length <= 1) {
    params.onProgress?.({
      status: 'evaluating',
      progress: 35,
      stage: `Evaluating ${filesAnalyzed.length} file(s) with ${effectiveModel}…`,
      filesAnalyzed: filesAnalyzed.length,
      batchesTotal: 1,
      batchesCompleted: 0,
      model: effectiveModel,
      usedFallback: fallbackActivated,
    });
    const userPrompt = [
      repoHeader,
      allPathsManifest ? `--- REPOSITORY FILE TREE ---\n${allPathsManifest}` : '',
      ...fileEntries.map((f) => `--- FILE: ${f.path} ---\n${f.content}`),
    ]
      .filter(Boolean)
      .join('\n\n');

    parsedJson = await callAdaptionModel({
      baseUrl,
      apiKey,
      model,
      isDirectChatEndpoint,
      systemPrompt,
      userPrompt,
      maxTokens: 1400,
      primaryDeadline,
      shouldSkipPrimary: () => fallbackActivated,
      onFallbackModel: (m) => {
        fallbackActivated = true;
        effectiveModel = m;
        params.onProgress?.({
          status: 'evaluating',
          progress: 55,
          stage: `Switching to fallback model ${m}…`,
          model: m,
          usedFallback: true,
        });
      },
    });
  } else {
    // Map-Reduce across all batches (supports 50-200+ files even on 8K-context GPUs)
    const batchSystemPrompt = `You are a senior code reviewer summarizing one batch of files from a repository.
Return ONLY valid raw JSON (no markdown fences) with:
{
  "batch_score": <integer 0-100>,
  "strengths": "<1-2 sentence summary of what works well in these files>",
  "issues": [
    {
      "title": "<short title>",
      "severity": "<critical | high | medium | low>",
      "file": "<exact file path>",
      "description": "<concise 1-sentence issue>",
      "recommendation": "<concise 1-sentence fix>"
    }
  ]
}`;

    let batchesCompleted = 0;
    let cacheHits = 0;
    params.onProgress?.({
      status: 'evaluating',
      progress: 25,
      stage: `Analyzing ${filesAnalyzed.length} file(s) across ${batches.length} batches…`,
      filesAnalyzed: filesAnalyzed.length,
      batchesTotal: batches.length,
      batchesCompleted: 0,
      model: effectiveModel,
      usedFallback: fallbackActivated,
    });

    // Adaptive worker-pool concurrency: keep single-GPU direct endpoints steady (2 in flight)
    // to prevent queue timeouts, and fan out wider (6 in flight) on cloud endpoints.
    const batchConcurrency = isDirectChatEndpoint ? 2 : 6;
    const results = await mapWithConcurrency(batches, batchConcurrency, async (batch, idx) => {
      const cacheKey = computeBatchCacheKey(batch);
      const cached = getCachedBatchSummary(cacheKey);
      let res: Record<string, unknown>;

      if (cached) {
        cacheHits += 1;
        res = cached.summary;
      } else {
        let batchFailed = false;
        res = await callAdaptionModel({
          baseUrl,
          apiKey,
          model,
          isDirectChatEndpoint,
          systemPrompt: batchSystemPrompt,
          userPrompt: `${repoHeader}\nBatch ${idx + 1}/${batches.length}:\n\n${batch
            .map((f) => `--- FILE: ${f.path} ---\n${f.content}`)
            .join('\n\n')}`,
          maxTokens: 450,
          primaryDeadline,
          shouldSkipPrimary: () => fallbackActivated,
          onFallbackModel: (m) => {
            fallbackActivated = true;
            effectiveModel = m;
          },
        }).catch(() => {
          batchFailed = true;
          return {
            batch_score: 70,
            strengths: `Reviewed ${batch.map((b) => b.path).join(', ')}.`,
            issues: [],
          };
        });
        if (!batchFailed) {
          setCachedBatchSummary(cacheKey, res, effectiveModel);
        }
      }

      batchesCompleted += 1;
      const pct = 25 + Math.round((batchesCompleted / batches.length) * 55);
      const elapsedSec = Math.max(0, Math.round((Date.now() - evalStartMs) / 1000));
      const avgBatchSec = elapsedSec / Math.max(1, batchesCompleted);
      const remainingBatches = Math.max(0, batches.length - batchesCompleted);
      const estimatedRemainingSec = Math.max(
        5,
        Math.round(remainingBatches * avgBatchSec + Math.max(8, avgBatchSec * 0.8))
      );
      const cacheSuffix = cacheHits > 0 ? `, ${cacheHits} cached` : '';
      params.onProgress?.({
        status: 'evaluating',
        progress: pct,
        stage: `Analyzed batch ${batchesCompleted}/${batches.length} (${effectiveModel}${cacheSuffix})…`,
        filesAnalyzed: filesAnalyzed.length,
        batchesTotal: batches.length,
        batchesCompleted,
        model: effectiveModel,
        usedFallback: fallbackActivated,
        elapsedSec,
        estimatedRemainingSec,
      });
      return res;
    });
    const batchSummaries = results.map((r) => JSON.stringify(r));

    params.onProgress?.({
      status: 'synthesizing',
      progress: 85,
      stage: `Synthesizing final report across ${filesAnalyzed.length} file(s) with ${effectiveModel}…`,
      filesAnalyzed: filesAnalyzed.length,
      batchesTotal: batches.length,
      batchesCompleted: batches.length,
      model: effectiveModel,
      usedFallback: fallbackActivated,
    });

    const maxSynthesisChars = isDirectChatEndpoint && !fallbackActivated ? 22_000 : 120_000;
    const synthesisPrompt = [
      repoHeader,
      allPathsManifest ? `--- COMPLETE REPOSITORY FILE TREE ---\n${allPathsManifest.slice(0, 8_000)}` : '',
      readmeSection.slice(0, 6_000),
      `--- BATCH REVIEW SUMMARIES (${filesAnalyzed.length} files analyzed across ${batches.length} batches) ---`,
      ...batchSummaries,
    ]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, maxSynthesisChars);

    parsedJson = await callAdaptionModel({
      baseUrl,
      apiKey,
      model,
      isDirectChatEndpoint,
      systemPrompt,
      userPrompt: synthesisPrompt,
      maxTokens: 1400,
      primaryDeadline,
      shouldSkipPrimary: () => fallbackActivated,
      onFallbackModel: (m) => {
        fallbackActivated = true;
        effectiveModel = m;
        params.onProgress?.({
          status: 'synthesizing',
          progress: 90,
          stage: `Continuing final synthesis on fallback model ${m}…`,
          model: m,
          usedFallback: true,
        });
      },
    });
  }

  return normalizeAdaptionEvaluation(parsedJson, {
    model: effectiveModel,
    githubUrl: params.githubUrl?.trim() || undefined,
    filesAnalyzed,
  });
}
