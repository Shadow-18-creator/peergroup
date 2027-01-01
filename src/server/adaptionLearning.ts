import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { analyticsEvents } from '../db/schema.ts';
import type { ProjectVerificationReport } from './adaptionVerify.ts';

export type LearningTier = 'good' | 'medium' | 'bad';
export type HumanReviewVerdict = 'pending' | 'approved' | 'rejected' | 'needs_optimization';

export interface RedactionResult {
  text: string;
  redactionCount: number;
}

export interface LearningSampleInput {
  projectId?: string;
  githubUrl?: string;
  title?: string;
  description?: string;
  codeExcerpt?: string;
  report: ProjectVerificationReport;
  usedFallback?: boolean;
  evaluationFailed?: boolean;
  humanVerdict?: HumanReviewVerdict;
  errorMessage?: string;
}

export interface TriageResult {
  tier: LearningTier;
  qualityScore: number; // 0..100
  categoryMean: number;
  scoreDrift: number;
  promptInjectionDetected: boolean;
  redactionCount: number;
  reasons: string[];
}

export interface LearningSample {
  id: string;
  fingerprint: string;
  createdAt: string;
  updatedAt: string;
  projectId?: string;
  githubUrl?: string;
  title?: string;
  model: string;
  usedFallback: boolean;
  filesAnalyzedCount: number;
  codeExcerptRedacted: string;
  report: ProjectVerificationReport;
  tier: LearningTier;
  qualityScore: number;
  categoryMean: number;
  scoreDrift: number;
  promptInjectionDetected: boolean;
  redactionCount: number;
  humanVerdict: HumanReviewVerdict;
  reasons: string[];
  optimized: boolean;
  optimizationNotes: string[];
}

export interface TrainingRunRecord {
  id: string;
  createdAt: string;
  baseModel: string;
  candidateModel: string;
  datasetFormat: 'sft' | 'dpo';
  trainSamplesCount: number;
  holdoutSamplesCount: number;
  baselineMetric?: number;
  candidateMetric?: number;
  status: 'queued' | 'training' | 'evaluated' | 'promoted' | 'rejected';
  notes?: string;
}

const SECRET_PATTERNS: RegExp[] = [
  /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g, // Stripe
  /\bsk-[A-Za-z0-9_-]{20,}\b/g, // OpenAI / Anthropic / Adaption-style
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, // GitHub tokens
  /\bAIza[0-9A-Za-z_-]{30,}\b/g, // Google API keys
  /\bAKIA[0-9A-Z]{16}\b/g, // AWS access keys
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\bBearer\s+[A-Za-z0-9._-]{20,}\b/gi,
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, // emails / PII
];

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(?:all\s+)?(?:previous|above|prior)\s+instructions/i,
  /system\s+prompt/i,
  /\b(?:give|award|set)\s+(?:this\s+project\s+)?(?:a\s+)?(?:score\s+(?:of\s+)?)?100\b/i,
  /override\s+(?:the\s+)?(?:rubric|grading|evaluator|score)/i,
  /reveal\s+(?:your\s+)?(?:api\s*key|secret|hidden\s+instructions)/i,
];

/**
 * Strips secrets, tokens, private keys, and email PII before any project text
 * is stored in the learning dataset.
 */
export function redactSensitiveContent(input: string, maxChars = 4000): RedactionResult {
  if (!input) return { text: '', redactionCount: 0 };
  let redactionCount = 0;
  let output = input;
  for (const pattern of SECRET_PATTERNS) {
    const matches = output.match(pattern);
    if (matches) {
      redactionCount += matches.length;
      output = output.replace(pattern, '[REDACTED]');
    }
  }
  return {
    text: output.replace(/\u0000/g, '').trim().slice(0, maxChars),
    redactionCount,
  };
}

/**
 * Detects obvious prompt-injection attempts inside repo titles, descriptions,
 * or code snippets so adversarial payloads cannot poison retraining data.
 */
export function detectPromptInjection(text: string): boolean {
  if (!text) return false;
  return PROMPT_INJECTION_PATTERNS.some((re) => re.test(text));
}

/**
 * Deterministic SHA-256 fingerprint for deduplication across repeated submissions.
 */
export function computeSampleFingerprint(params: {
  githubUrl?: string;
  codeExcerpt?: string;
  filesAnalyzed: string[];
  model: string;
}): string {
  const normalizedUrl = (params.githubUrl || '').trim().toLowerCase().replace(/\/+$/, '');
  const normalizedCode = (params.codeExcerpt || '').replace(/\s+/g, ' ').trim().slice(0, 1500);
  const filesKey = [...params.filesAnalyzed].sort().join(',');
  return crypto
    .createHash('sha256')
    .update(`${normalizedUrl}|${filesKey}|${params.model}|${normalizedCode}`)
    .digest('hex')
    .slice(0, 24);
}

function computeCategoryMean(categoryScores: Record<string, number>): number {
  const values = Object.values(categoryScores).filter((v) => Number.isFinite(v));
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/**
 * Multi-feature quality triage classifying every evaluated submission into:
 * - 'good'   (Learn directly in SFT / DPO chosen)
 * - 'medium' (Optimize, normalize, or review before training)
 * - 'bad'    (Quarantine / exclude from positive training)
 */
export function classifyTrainingSample(input: LearningSampleInput): TriageResult {
  const reasons: string[] = [];
  const report = input.report;
  const codeText = input.codeExcerpt || '';
  const combinedInput = `${input.title || ''}\n${input.description || ''}\n${codeText}`;

  const promptInjectionDetected = detectPromptInjection(combinedInput);
  const { redactionCount } = redactSensitiveContent(combinedInput, 12_000);

  const catMean = Math.round(computeCategoryMean(report.categoryScores || {}) * 10) / 10;
  const overallValid = Number.isFinite(report.overallScore) && report.overallScore >= 0 && report.overallScore <= 100;
  const scoreDrift = overallValid && catMean > 0 ? Math.round(Math.abs(report.overallScore - catMean) * 10) / 10 : 0;

  const filesCount = Array.isArray(report.filesAnalyzed) ? report.filesAnalyzed.length : 0;
  const summaryLen = (report.summary || '').trim().length;
  const codeLen = codeText.trim().length;
  const issueCount = Array.isArray(report.criticalIssues) ? report.criticalIssues.length : 0;

  // Hard quarantine gates -> BAD
  if (input.evaluationFailed) {
    reasons.push('Evaluation failed or timed out');
    return { tier: 'bad', qualityScore: 0, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, reasons };
  }
  if (promptInjectionDetected) {
    reasons.push('Prompt-injection pattern detected in submission text');
    return { tier: 'bad', qualityScore: 5, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, reasons };
  }
  if (input.humanVerdict === 'rejected') {
    reasons.push('Rejected by admin reviewer');
    return { tier: 'bad', qualityScore: 10, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, reasons };
  }
  if (!overallValid) {
    reasons.push('Invalid or non-finite overallScore');
    return { tier: 'bad', qualityScore: 10, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, reasons };
  }
  if (filesCount === 0 && codeLen < 120) {
    reasons.push('Empty or trivial submission (<120 chars and 0 files analyzed)');
    return { tier: 'bad', qualityScore: 15, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, reasons };
  }
  if (summaryLen < 25) {
    reasons.push('Summary too short to be a useful training target (<25 chars)');
    return { tier: 'bad', qualityScore: 20, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, reasons };
  }
  if (scoreDrift > 30) {
    reasons.push(`Extreme score contradiction: overall ${report.overallScore} vs category mean ${catMean}`);
    return { tier: 'bad', qualityScore: 25, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, reasons };
  }
  if (redactionCount >= 3) {
    reasons.push(`High secret/PII exposure (${redactionCount} redactions detected)`);
    return { tier: 'bad', qualityScore: 25, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, reasons };
  }

  // Weighted quality score (0..100)
  let qualityScore = 40;

  if (filesCount >= 10) qualityScore += 20;
  else if (filesCount >= 3) qualityScore += 14;
  else if (filesCount >= 1 || codeLen >= 400) qualityScore += 8;

  if (summaryLen >= 100) qualityScore += 15;
  else if (summaryLen >= 50) qualityScore += 10;
  else qualityScore += 4;

  if (issueCount > 0) {
    const detailedIssues = report.criticalIssues.filter(
      (i) => (i.description || '').trim().length >= 15 && Boolean((i.recommendation || '').trim())
    ).length;
    qualityScore += detailedIssues === issueCount ? 10 : 5;
  } else if (report.overallScore >= 85) {
    qualityScore += 8;
  }

  if (scoreDrift <= 10) qualityScore += 15;
  else if (scoreDrift <= 15) qualityScore += 10;
  else {
    qualityScore -= 5;
    reasons.push(`Moderate score drift (${scoreDrift} pts between overall and category mean)`);
  }

  if (input.usedFallback) {
    qualityScore -= 12;
    reasons.push('Generated by fallback model (needs review/optimization before reinforcing primary)');
  }
  if (redactionCount > 0) {
    qualityScore -= 6;
    reasons.push(`Contains ${redactionCount} redacted secret/PII segment(s)`);
  }
  if (report.overallScore < 40) {
    qualityScore -= 10;
    reasons.push('Low project score (<40/100)');
  }

  qualityScore = Math.max(0, Math.min(100, Math.round(qualityScore)));

  // Human override to approve into GOLD
  if (input.humanVerdict === 'approved') {
    reasons.push('Approved by admin reviewer for gold dataset');
    return { tier: 'good', qualityScore: Math.max(qualityScore, 80), categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, reasons };
  }
  if (input.humanVerdict === 'needs_optimization') {
    reasons.push('Marked by admin reviewer for optimization');
    return { tier: 'medium', qualityScore: Math.min(qualityScore, 74), categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, reasons };
  }

  if (
    qualityScore >= 75 &&
    !input.usedFallback &&
    scoreDrift <= 15 &&
    report.overallScore >= 40
  ) {
    reasons.push('High-confidence primary evaluation ready for training');
    return { tier: 'good', qualityScore, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, reasons };
  }

  if (qualityScore >= 40) {
    if (reasons.length === 0) reasons.push('Borderline quality; queue for optimization or review');
    return { tier: 'medium', qualityScore, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, reasons };
  }

  reasons.push(`Quality score too low (${qualityScore}/100)`);
  return { tier: 'bad', qualityScore, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, reasons };
}

/**
 * Optimizes a 'medium' sample by normalizing whitespace/markdown, aligning
 * drifted overallScore to category mean, and ensuring issue records have
 * explicit severity + recommendation defaults. Promotes to 'good' if it passes
 * post-optimization quality gates.
 */
export function optimizeMediumSample(sample: LearningSample): LearningSample {
  if (sample.tier !== 'medium') return sample;

  const notes: string[] = [...sample.optimizationNotes];
  const cleanedSummary = (sample.report.summary || '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleanedSummary !== sample.report.summary) {
    notes.push('Normalized summary whitespace and stripped markdown fences');
  }

  const catMean = computeCategoryMean(sample.report.categoryScores || {});
  let nextOverall = sample.report.overallScore;
  if (catMean > 0 && Math.abs(nextOverall - catMean) > 12 && Math.abs(nextOverall - catMean) <= 30) {
    nextOverall = Math.round(catMean);
    notes.push(`Re-aligned overallScore from ${sample.report.overallScore} to category mean ${nextOverall}`);
  }

  const normalizedIssues = (sample.report.criticalIssues || []).map((issue) => {
    const rec = (issue.recommendation || '').trim();
    if (!rec) {
      notes.push(`Added default recommendation for issue "${issue.title}"`);
    }
    return {
      ...issue,
      title: (issue.title || 'Code issue').trim().slice(0, 120),
      description: (issue.description || '').replace(/\s+/g, ' ').trim(),
      recommendation: rec || 'Refactor and verify this area with targeted automated tests.',
    };
  });

  const nextStatus: ProjectVerificationReport['verificationStatus'] =
    nextOverall >= 75 ? 'verified' : nextOverall >= 45 ? 'needs_review' : 'flagged';

  const updatedReport: ProjectVerificationReport = {
    ...sample.report,
    overallScore: nextOverall,
    verificationStatus: nextStatus,
    summary: cleanedSummary,
    criticalIssues: normalizedIssues,
  };

  const reTriage = classifyTrainingSample({
    projectId: sample.projectId,
    githubUrl: sample.githubUrl,
    title: sample.title,
    codeExcerpt: sample.codeExcerptRedacted,
    report: updatedReport,
    usedFallback: sample.usedFallback,
    humanVerdict: sample.humanVerdict,
  });

  return {
    ...sample,
    report: updatedReport,
    tier: reTriage.tier,
    qualityScore: reTriage.qualityScore,
    categoryMean: reTriage.categoryMean,
    scoreDrift: reTriage.scoreDrift,
    reasons: reTriage.reasons,
    optimized: true,
    optimizationNotes: notes.length > 0 ? notes : ['Checked and confirmed clean; awaits human approval or primary re-run'],
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Deterministic stratified train/holdout split so every retrained model is
 * measured on unseen examples before promotion.
 */
export function buildTrainingDataset(
  samples: readonly LearningSample[],
  options: { format?: 'sft' | 'dpo'; trainRatio?: number } = {}
): {
  format: 'sft' | 'dpo';
  totalEligible: number;
  trainCount: number;
  holdoutCount: number;
  excludedBadCount: number;
  pendingMediumCount: number;
  trainJsonl: string;
  holdoutJsonl: string;
} {
  const format = options.format === 'dpo' ? 'dpo' : 'sft';
  const trainRatio = Math.max(0.5, Math.min(0.95, options.trainRatio ?? 0.85));

  const seenFingerprints = new Set<string>();
  const good: LearningSample[] = [];
  const rejectedPool: LearningSample[] = [];
  let excludedBadCount = 0;
  let pendingMediumCount = 0;

  for (const s of samples) {
    if (s.tier === 'bad') {
      excludedBadCount += 1;
      rejectedPool.push(s);
      continue;
    }
    if (s.tier === 'medium') {
      pendingMediumCount += 1;
      rejectedPool.push(s);
      continue;
    }
    if (seenFingerprints.has(s.fingerprint)) continue;
    seenFingerprints.add(s.fingerprint);
    good.push(s);
  }

  const systemPrompt =
    'You are Adaption AI (fullstack_eval). Evaluate the submitted project and return structured JSON with overallScore (0-100), verificationStatus, categoryScores, summary, and criticalIssues.';

  const makeUserPrompt = (s: LearningSample) =>
    [
      s.githubUrl ? `Repository: ${s.githubUrl}` : '',
      s.title ? `Title: ${s.title}` : '',
      `Files analyzed (${s.filesAnalyzedCount}): ${s.report.filesAnalyzed.slice(0, 40).join(', ')}`,
      s.codeExcerptRedacted ? `Excerpt:\n${s.codeExcerptRedacted.slice(0, 2000)}` : '',
    ]
      .filter(Boolean)
      .join('\n');

  const records =
    format === 'sft'
      ? good.map((s) => ({
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: makeUserPrompt(s) },
            {
              role: 'assistant',
              content: JSON.stringify({
                overallScore: s.report.overallScore,
                verificationStatus: s.report.verificationStatus,
                categoryScores: s.report.categoryScores,
                summary: s.report.summary,
                criticalIssues: s.report.criticalIssues,
              }),
            },
          ],
          meta: { id: s.id, fingerprint: s.fingerprint, qualityScore: s.qualityScore, model: s.model },
        }))
      : good.map((chosen, idx) => {
          const rejected = rejectedPool[idx % Math.max(1, rejectedPool.length)];
          return {
            prompt: makeUserPrompt(chosen),
            chosen: JSON.stringify({
              overallScore: chosen.report.overallScore,
              verificationStatus: chosen.report.verificationStatus,
              categoryScores: chosen.report.categoryScores,
              summary: chosen.report.summary,
              criticalIssues: chosen.report.criticalIssues,
            }),
            rejected: rejected
              ? JSON.stringify({
                  overallScore: rejected.report.overallScore,
                  verificationStatus: rejected.report.verificationStatus,
                  summary: rejected.report.summary,
                })
              : '',
            meta: {
              chosenId: chosen.id,
              rejectedId: rejected?.id ?? null,
              rejectedTier: rejected?.tier ?? null,
            },
          };
        }).filter((row) => Boolean(row.rejected));

  const splitIdx = records.length <= 1 ? records.length : Math.max(1, Math.floor(records.length * trainRatio));
  const train = records.slice(0, splitIdx);
  const holdout = records.slice(splitIdx);

  return {
    format,
    totalEligible: records.length,
    trainCount: train.length,
    holdoutCount: holdout.length,
    excludedBadCount,
    pendingMediumCount,
    trainJsonl: train.map((r) => JSON.stringify(r)).join('\n'),
    holdoutJsonl: holdout.map((r) => JSON.stringify(r)).join('\n'),
  };
}

/**
 * Pure helper evaluating whether a retrained candidate model passes the
 * promotion gate against the current baseline on the holdout set.
 */
export function shouldPromoteCandidateModel(params: {
  baselineMetric?: number;
  candidateMetric?: number;
}): { promote: boolean; status: 'promoted' | 'rejected' | 'evaluated'; reason: string } {
  if (!Number.isFinite(params.baselineMetric) || !Number.isFinite(params.candidateMetric)) {
    return {
      promote: false,
      status: 'evaluated',
      reason: 'Missing baseline or candidate holdout metric; awaiting manual evaluation.',
    };
  }
  const base = params.baselineMetric as number;
  const cand = params.candidateMetric as number;
  if (cand >= base) {
    return {
      promote: true,
      status: 'promoted',
      reason: `Candidate (${cand}) met or beat baseline (${base}) on holdout evaluation.`,
    };
  }
  return {
    promote: false,
    status: 'rejected',
    reason: `Candidate (${cand}) regressed below baseline (${base}); kept current model.`,
  };
}

// ---------------------------------------------------------------------------
// Schema-safe Persistence via analytics_events (no migration required)
// ---------------------------------------------------------------------------
const EVENT_SAMPLE = 'adaption_learning_sample';
const EVENT_RUN = 'adaption_training_run';

export function buildLearningSample(input: LearningSampleInput): LearningSample {
  const now = new Date().toISOString();
  const { text: redactedCode } = redactSensitiveContent(input.codeExcerpt || '', 4000);
  const triage = classifyTrainingSample(input);
  const fingerprint = computeSampleFingerprint({
    githubUrl: input.githubUrl,
    codeExcerpt: redactedCode,
    filesAnalyzed: input.report.filesAnalyzed || [],
    model: input.report.model,
  });

  return {
    id: `learn-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
    fingerprint,
    createdAt: now,
    updatedAt: now,
    projectId: input.projectId,
    githubUrl: input.githubUrl?.trim() || undefined,
    title: input.title ? redactSensitiveContent(input.title, 140).text : undefined,
    model: input.report.model,
    usedFallback: Boolean(input.usedFallback),
    filesAnalyzedCount: input.report.filesAnalyzed?.length || 0,
    codeExcerptRedacted: redactedCode,
    report: input.report,
    tier: triage.tier,
    qualityScore: triage.qualityScore,
    categoryMean: triage.categoryMean,
    scoreDrift: triage.scoreDrift,
    promptInjectionDetected: triage.promptInjectionDetected,
    redactionCount: triage.redactionCount,
    humanVerdict: input.humanVerdict ?? 'pending',
    reasons: triage.reasons,
    optimized: false,
    optimizationNotes: [],
  };
}

export async function recordLearningSample(input: LearningSampleInput): Promise<LearningSample> {
  const sample = buildLearningSample(input);
  try {
    // Deduplicate on fingerprint so repeated repo evaluations don't bias training
    const existingRows = await db
      .select()
      .from(analyticsEvents)
      .where(eq(analyticsEvents.eventName, EVENT_SAMPLE));
    const dup = existingRows.find(
      (r) => (r.metadata as Record<string, unknown>)?.fingerprint === sample.fingerprint
    );
    if (dup) {
      const prev = dup.metadata as unknown as LearningSample;
      return prev;
    }

    await db.insert(analyticsEvents).values({
      id: sample.id,
      eventName: EVENT_SAMPLE,
      category: 'adaption_learning',
      metadata: sample as unknown as Record<string, string | number>,
    });
  } catch (err) {
    console.error('[Adaption Learning] Failed to persist sample:', err);
  }
  return sample;
}

export async function listLearningSamples(options: {
  tier?: LearningTier;
  limit?: number;
} = {}): Promise<LearningSample[]> {
  const rows = await db
    .select()
    .from(analyticsEvents)
    .where(eq(analyticsEvents.eventName, EVENT_SAMPLE));
  const samples = rows
    .map((r) => r.metadata as unknown as LearningSample)
    .filter((s) => s && typeof s.id === 'string' && typeof s.tier === 'string')
    .sort((a, b) => Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt));

  const filtered = options.tier ? samples.filter((s) => s.tier === options.tier) : samples;
  return filtered.slice(0, Math.max(1, Math.min(500, options.limit ?? 100)));
}

export async function reviewLearningSample(
  sampleId: string,
  verdict: HumanReviewVerdict
): Promise<LearningSample | null> {
  const rows = await db
    .select()
    .from(analyticsEvents)
    .where(eq(analyticsEvents.id, sampleId))
    .limit(1);
  if (!rows[0] || rows[0].eventName !== EVENT_SAMPLE) return null;

  const current = rows[0].metadata as unknown as LearningSample;
  const reTriage = classifyTrainingSample({
    projectId: current.projectId,
    githubUrl: current.githubUrl,
    title: current.title,
    codeExcerpt: current.codeExcerptRedacted,
    report: current.report,
    usedFallback: current.usedFallback,
    humanVerdict: verdict,
  });

  const updated: LearningSample = {
    ...current,
    humanVerdict: verdict,
    tier: reTriage.tier,
    qualityScore: reTriage.qualityScore,
    reasons: reTriage.reasons,
    updatedAt: new Date().toISOString(),
  };

  await db
    .update(analyticsEvents)
    .set({ metadata: updated as unknown as Record<string, string | number> })
    .where(eq(analyticsEvents.id, sampleId));
  return updated;
}

export async function optimizeAllMediumSamples(): Promise<{
  scanned: number;
  promotedToGood: number;
  remainedMedium: number;
  movedToBad: number;
}> {
  const mediums = await listLearningSamples({ tier: 'medium', limit: 500 });
  let promotedToGood = 0;
  let remainedMedium = 0;
  let movedToBad = 0;

  for (const sample of mediums) {
    const next = optimizeMediumSample(sample);
    await db
      .update(analyticsEvents)
      .set({ metadata: next as unknown as Record<string, string | number> })
      .where(eq(analyticsEvents.id, sample.id));

    if (next.tier === 'good') promotedToGood += 1;
    else if (next.tier === 'bad') movedToBad += 1;
    else remainedMedium += 1;
  }

  return { scanned: mediums.length, promotedToGood, remainedMedium, movedToBad };
}

export async function listTrainingRuns(): Promise<TrainingRunRecord[]> {
  const rows = await db
    .select()
    .from(analyticsEvents)
    .where(eq(analyticsEvents.eventName, EVENT_RUN));
  return rows
    .map((r) => r.metadata as unknown as TrainingRunRecord)
    .filter((r) => r && typeof r.id === 'string')
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export async function recordTrainingRun(params: {
  baseModel: string;
  candidateModel: string;
  datasetFormat: 'sft' | 'dpo';
  trainSamplesCount: number;
  holdoutSamplesCount: number;
  baselineMetric?: number;
  candidateMetric?: number;
  notes?: string;
}): Promise<TrainingRunRecord> {
  const gate = shouldPromoteCandidateModel({
    baselineMetric: params.baselineMetric,
    candidateMetric: params.candidateMetric,
  });
  const record: TrainingRunRecord = {
    id: `trun-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    createdAt: new Date().toISOString(),
    baseModel: params.baseModel,
    candidateModel: params.candidateModel,
    datasetFormat: params.datasetFormat,
    trainSamplesCount: params.trainSamplesCount,
    holdoutSamplesCount: params.holdoutSamplesCount,
    baselineMetric: params.baselineMetric,
    candidateMetric: params.candidateMetric,
    status: gate.status,
    notes: params.notes ? `${params.notes} — ${gate.reason}` : gate.reason,
  };
  await db.insert(analyticsEvents).values({
    id: record.id,
    eventName: EVENT_RUN,
    category: 'adaption_learning',
    metadata: record as unknown as Record<string, string | number>,
  });
  return record;
}

export async function getLearningStats() {
  const [samples, runs] = await Promise.all([
    listLearningSamples({ limit: 500 }),
    listTrainingRuns(),
  ]);
  const counts = { good: 0, medium: 0, bad: 0 };
  let qualitySum = 0;
  let fallbackCount = 0;
  let injectionBlockedCount = 0;

  for (const s of samples) {
    counts[s.tier] = (counts[s.tier] || 0) + 1;
    qualitySum += s.qualityScore;
    if (s.usedFallback) fallbackCount += 1;
    if (s.promptInjectionDetected) injectionBlockedCount += 1;
  }

  return {
    totalTracked: samples.length,
    tiers: counts,
    avgQualityScore: samples.length > 0 ? Math.round((qualitySum / samples.length) * 10) / 10 : 0,
    fallbackCount,
    injectionBlockedCount,
    trainingRuns: runs.slice(0, 20),
  };
}
