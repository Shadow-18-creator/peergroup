import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { analyticsEvents } from '../db/schema.ts';
import { normalizeAdaptionEvaluation, type ProjectVerificationReport } from './adaptionVerify.ts';

export type LearningTier = 'good' | 'silver_unverified' | 'medium' | 'bad';
export type HumanReviewVerdict = 'pending' | 'approved' | 'rejected' | 'needs_optimization';
export type JudgeQueueStatus =
  | 'none'
  | 'pending_judge'
  | 'judge_verified'
  | 'human_review'
  | 'human_approved';

export interface RedactionResult {
  text: string;
  redactionCount: number;
}

export interface FilePathGroundingResult {
  groundingRate: number; // 0..1
  totalCited: number;
  groundedCount: number;
  ungroundedPaths: string[];
}

export interface DpoPairRecord {
  prompt: string;
  chosen: string;
  rejected: string;
  repoGroupKey: string;
  sampleId: string;
  judgeModel: string;
  studentModel: string;
  studentScore: number;
  judgeScore: number;
  scoreDelta: number;
  createdAt: string;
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
  judgeStatus: JudgeQueueStatus;
  qualityScore: number; // 0..100
  categoryMean: number;
  scoreDrift: number;
  promptInjectionDetected: boolean;
  redactionCount: number;
  grounding: FilePathGroundingResult;
  reasons: string[];
}

export interface LearningSample {
  id: string;
  fingerprint: string;
  repoGroupKey: string;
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
  judgeReport?: ProjectVerificationReport;
  judgeModel?: string;
  judgeScore?: number;
  judgeGroundingRate?: number;
  studentGroundingRate?: number;
  tier: LearningTier;
  judgeStatus: JudgeQueueStatus;
  qualityScore: number;
  categoryMean: number;
  scoreDrift: number;
  promptInjectionDetected: boolean;
  redactionCount: number;
  humanVerdict: HumanReviewVerdict;
  reasons: string[];
  optimized: boolean;
  optimizationNotes: string[];
  dpoPair?: DpoPairRecord;
}

export interface PromotionMetrics {
  jsonValidityRate: number; // 0..1
  holdoutScoreMAE: number; // lower is better
  hallucinatedFileRate: number; // 0..1 (lower is better)
  adversarialInjectionPassRate: number; // 0..1 (must be 1.0)
}

export interface TrainingRunRecord {
  id: string;
  createdAt: string;
  baseModel: string;
  candidateModel: string;
  datasetFormat: 'sft' | 'dpo';
  trainSamplesCount: number;
  holdoutSamplesCount: number;
  baseline?: PromotionMetrics;
  candidate?: PromotionMetrics;
  status: 'queued' | 'training' | 'evaluated' | 'promoted' | 'rejected';
  notes?: string;
}

/**
 * Zod schema mirroring PydanticAI structured output validation for blind judge
 * responses inside the Node.js/TypeScript backend.
 */
export const JudgeEvaluationSchema = z.object({
  overallScore: z.number().finite().min(0).max(100),
  verificationStatus: z.enum(['verified', 'needs_review', 'flagged']),
  summary: z.string().min(20).max(2000),
  categoryScores: z.record(z.string(), z.number().finite().min(0).max(100)),
  criticalIssues: z
    .array(
      z.object({
        title: z.string().min(1).max(160),
        severity: z.enum(['critical', 'high', 'medium', 'low', 'info']),
        file: z.string().max(300).optional(),
        description: z.string().min(1).max(800),
        recommendation: z.string().max(800).optional(),
      })
    )
    .max(20)
    .default([]),
});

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

const DEFAULT_JUDGE_DAILY_CAP = 200;

export function getJudgeDailyCap(): number {
  const raw = Number(process.env.JUDGE_DAILY_CAP);
  if (!Number.isFinite(raw) || raw < 1) return DEFAULT_JUDGE_DAILY_CAP;
  return Math.min(Math.round(raw), 5_000);
}

/**
 * Strips secrets, tokens, private keys, and email PII before any project text
 * is stored or sent to an external judge model.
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
 * or code snippets so adversarial payloads cannot poison retraining or judge calls.
 */
export function detectPromptInjection(text: string): boolean {
  if (!text) return false;
  return PROMPT_INJECTION_PATTERNS.some((re) => re.test(text));
}

/**
 * Normalizes a repo URL / project ID into a grouping key so commits from the
 * same project never leak across train and holdout splits.
 */
export function computeRepoGroupKey(params: {
  githubUrl?: string;
  projectId?: string;
  title?: string;
}): string {
  const rawUrl = (params.githubUrl || '').trim().toLowerCase();
  if (rawUrl) {
    const cleaned = rawUrl
      .replace(/^https?:\/\/(?:www\.)?/, '')
      .replace(/\.git(?:\/.*)?$/, '')
      .replace(/\/tree\/.*$/, '')
      .replace(/\/+$/, '');
    const parts = cleaned.split('/').filter(Boolean);
    if (parts.length >= 3) {
      return `${parts[0]}/${parts[1]}/${parts[2]}`;
    }
    return cleaned;
  }
  if (params.projectId?.trim()) {
    return `project:${params.projectId.trim().toLowerCase()}`;
  }
  const safeTitle = (params.title || 'untitled').trim().toLowerCase().replace(/\s+/g, '-').slice(0, 60);
  return `title:${safeTitle}`;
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

function normalizePathToken(p: string): string {
  return p
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '')
    .replace(/:\d+(?::\d+)?$/, '')
    .toLowerCase();
}

/**
 * Verifies every file path cited in an evaluation's issues exists in the
 * submitted repository file list. Prevents hallucinated paths from entering Gold SFT.
 */
export function validateFilePathGrounding(
  report: Pick<ProjectVerificationReport, 'criticalIssues' | 'filesAnalyzed'>,
  submittedFiles?: readonly string[]
): FilePathGroundingResult {
  const fileList = submittedFiles ?? report.filesAnalyzed ?? [];
  const normalizedSet = new Set(fileList.map(normalizePathToken).filter(Boolean));
  const cited = (report.criticalIssues || [])
    .map((i) => (i.file || '').trim())
    .filter(Boolean);

  if (cited.length === 0) {
    return {
      groundingRate: 1,
      totalCited: 0,
      groundedCount: 0,
      ungroundedPaths: [],
    };
  }

  let groundedCount = 0;
  const ungroundedPaths: string[] = [];

  for (const rawPath of cited) {
    const norm = normalizePathToken(rawPath);
    if (!norm) continue;
    const matched =
      normalizedSet.has(norm) ||
      [...normalizedSet].some((f) => f.endsWith(`/${norm}`) || norm.endsWith(`/${f}`));
    if (matched) {
      groundedCount += 1;
    } else {
      ungroundedPaths.push(rawPath);
    }
  }

  const totalCited = cited.length;
  return {
    groundingRate: Math.round((groundedCount / totalCited) * 1000) / 1000,
    totalCited,
    groundedCount,
    ungroundedPaths,
  };
}

function computeCategoryMean(categoryScores: Record<string, number>): number {
  const values = Object.values(categoryScores).filter((v) => Number.isFinite(v));
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/** Deterministic 15% sampler based on sample fingerprint so repeated calls agree. */
function shouldSampleSilverForJudge(fingerprint: string): boolean {
  const bucket = parseInt(fingerprint.slice(0, 4), 16) % 100;
  return bucket < 15;
}

/**
 * Multi-feature quality triage preventing self-distillation bias:
 * - 'good' (Gold): ONLY human_approved or judge_verified evaluations
 * - 'silver_unverified': High-confidence unverified primary evaluations (15% queued for judge)
 * - 'medium': Borderline/fallback/drifted evaluations (100% of zero-injection queued for judge)
 * - 'bad': Failed, prompt-injection, rubbish, extreme contradiction, or secret-heavy
 */
export function classifyTrainingSample(
  input: LearningSampleInput,
  existingJudgeStatus: JudgeQueueStatus = 'none'
): TriageResult {
  const reasons: string[] = [];
  const report = input.report;
  const codeText = input.codeExcerpt || '';
  const combinedInput = `${input.title || ''}\n${input.description || ''}\n${codeText}`;

  const promptInjectionDetected = detectPromptInjection(combinedInput);
  const { redactionCount } = redactSensitiveContent(combinedInput, 12_000);
  const grounding = validateFilePathGrounding(report, report.filesAnalyzed);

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
    return { tier: 'bad', judgeStatus: 'none', qualityScore: 0, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, grounding, reasons };
  }
  if (promptInjectionDetected) {
    reasons.push('Prompt-injection pattern detected in submission text');
    return { tier: 'bad', judgeStatus: 'none', qualityScore: 5, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, grounding, reasons };
  }
  if (input.humanVerdict === 'rejected') {
    reasons.push('Rejected by admin reviewer');
    return { tier: 'bad', judgeStatus: 'none', qualityScore: 10, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, grounding, reasons };
  }
  if (!overallValid) {
    reasons.push('Invalid or non-finite overallScore');
    return { tier: 'bad', judgeStatus: 'none', qualityScore: 10, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, grounding, reasons };
  }
  if (filesCount === 0 && codeLen < 120) {
    reasons.push('Empty or trivial submission (<120 chars and 0 files analyzed)');
    return { tier: 'bad', judgeStatus: 'none', qualityScore: 15, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, grounding, reasons };
  }
  if (summaryLen < 25) {
    reasons.push('Summary too short to be a useful training target (<25 chars)');
    return { tier: 'bad', judgeStatus: 'none', qualityScore: 20, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, grounding, reasons };
  }
  if (scoreDrift > 30) {
    reasons.push(`Extreme score contradiction: overall ${report.overallScore} vs category mean ${catMean}`);
    return { tier: 'bad', judgeStatus: 'none', qualityScore: 25, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, grounding, reasons };
  }
  if (redactionCount >= 3) {
    reasons.push(`High secret/PII exposure (${redactionCount} redactions detected)`);
    return { tier: 'bad', judgeStatus: 'none', qualityScore: 25, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, grounding, reasons };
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

  if (grounding.groundingRate < 0.9) {
    qualityScore -= 15;
    reasons.push(`Low file-path grounding (${Math.round(grounding.groundingRate * 100)}%)`);
  }
  if (input.usedFallback) {
    qualityScore -= 12;
    reasons.push('Generated by fallback model (must be judged before training)');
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

  // Gold promotion ONLY via human_approved or judge_verified
  if (input.humanVerdict === 'approved') {
    reasons.push('Approved by admin reviewer for Gold dataset');
    return { tier: 'good', judgeStatus: 'human_approved', qualityScore: Math.max(qualityScore, 80), categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, grounding, reasons };
  }
  if (existingJudgeStatus === 'judge_verified' && grounding.groundingRate >= 0.9) {
    reasons.push('Verified by blind external LLM judge with >=90% grounding');
    return { tier: 'good', judgeStatus: 'judge_verified', qualityScore: Math.max(qualityScore, 80), categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, grounding, reasons };
  }
  if (input.humanVerdict === 'needs_optimization') {
    reasons.push('Marked by admin reviewer for cleanup/optimization');
    return { tier: 'medium', judgeStatus: 'pending_judge', qualityScore: Math.min(qualityScore, 74), categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, grounding, reasons };
  }

  const fingerprint = computeSampleFingerprint({
    githubUrl: input.githubUrl,
    codeExcerpt: codeText,
    filesAnalyzed: report.filesAnalyzed || [],
    model: report.model,
  });

  if (
    qualityScore >= 75 &&
    !input.usedFallback &&
    scoreDrift <= 15 &&
    report.overallScore >= 40 &&
    grounding.groundingRate >= 0.9
  ) {
    const queued = existingJudgeStatus === 'human_review'
      ? 'human_review'
      : shouldSampleSilverForJudge(fingerprint)
        ? 'pending_judge'
        : 'none';
    reasons.push(
      queued === 'pending_judge'
        ? 'Unverified high-score primary evaluation; sampled (15%) for blind external judge'
        : 'Unverified high-score primary evaluation (silver_unverified; never auto-promoted to Gold)'
    );
    return { tier: 'silver_unverified', judgeStatus: queued, qualityScore, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, grounding, reasons };
  }

  if (qualityScore >= 40) {
    const nextJudgeStatus: JudgeQueueStatus =
      existingJudgeStatus === 'human_review' ? 'human_review' : 'pending_judge';
    if (reasons.length === 0) reasons.push('Borderline quality; queued for blind external judge');
    return { tier: 'medium', judgeStatus: nextJudgeStatus, qualityScore, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, grounding, reasons };
  }

  reasons.push(`Quality score too low (${qualityScore}/100)`);
  return { tier: 'bad', judgeStatus: 'none', qualityScore, categoryMean: catMean, scoreDrift, promptInjectionDetected, redactionCount, grounding, reasons };
}

/**
 * Formatting cleanup ONLY for 'medium' samples.
 * Strictly NEVER overwrites overallScore, verificationStatus, or categoryScores.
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

  const normalizedIssues = (sample.report.criticalIssues || []).map((issue) => {
    const rec = (issue.recommendation || '').trim();
    if (!rec) {
      notes.push(`Added formatting fallback recommendation for issue "${issue.title}"`);
    }
    return {
      ...issue,
      title: (issue.title || 'Code issue').replace(/\s+/g, ' ').trim().slice(0, 120),
      description: (issue.description || '').replace(/\s+/g, ' ').trim(),
      recommendation: rec || 'Review and address this finding with targeted tests.',
    };
  });

  // Preserve original scores & verificationStatus untouched!
  const updatedReport: ProjectVerificationReport = {
    ...sample.report,
    overallScore: sample.report.overallScore,
    verificationStatus: sample.report.verificationStatus,
    categoryScores: { ...sample.report.categoryScores },
    summary: cleanedSummary,
    criticalIssues: normalizedIssues,
  };

  const reTriage = classifyTrainingSample(
    {
      projectId: sample.projectId,
      githubUrl: sample.githubUrl,
      title: sample.title,
      codeExcerpt: sample.codeExcerptRedacted,
      report: updatedReport,
      usedFallback: sample.usedFallback,
      humanVerdict: sample.humanVerdict,
    },
    sample.judgeStatus
  );

  return {
    ...sample,
    report: updatedReport,
    tier: reTriage.tier,
    judgeStatus: reTriage.judgeStatus,
    qualityScore: reTriage.qualityScore,
    categoryMean: reTriage.categoryMean,
    scoreDrift: reTriage.scoreDrift,
    reasons: reTriage.reasons,
    optimized: true,
    optimizationNotes: notes.length > 0 ? notes : ['Formatting checked; scores preserved untouched pending blind judge'],
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Builds the canonical redacted evaluation prompt shared by SFT, DPO, and the
 * blind external judge. NEVER includes student draft outputs, scores, or summaries.
 */
export function buildBlindJudgePrompt(
  sample: Pick<LearningSample, 'githubUrl' | 'title' | 'filesAnalyzedCount' | 'codeExcerptRedacted' | 'report'>
): { systemPrompt: string; userPrompt: string } {
  const systemPrompt = `You are an independent, blind senior software engineering judge.
Evaluate ONLY the submitted repository metadata, file list, and redacted code excerpt below.
Return ONLY valid raw JSON (no markdown fences) matching this exact schema:
{
  "overallScore": <number 0-100>,
  "verificationStatus": "<verified | needs_review | flagged>",
  "summary": "<concise evidence-based summary, min 20 chars>",
  "categoryScores": {
    "codeQuality": <0-100>,
    "architecture": <0-100>,
    "security": <0-100>,
    "documentation": <0-100>,
    "completeness": <0-100>
  },
  "criticalIssues": [
    {
      "title": "<short title>",
      "severity": "<critical | high | medium | low | info>",
      "file": "<exact file path from the submitted file list>",
      "description": "<concrete issue description>",
      "recommendation": "<actionable fix>"
    }
  ]
}
Every file path you cite MUST exist verbatim in the submitted file list.`;

  const fileList = (sample.report.filesAnalyzed || []).slice(0, 250).join('\n');
  const redactedSnippet = redactSensitiveContent(sample.codeExcerptRedacted || '', 4000).text;
  const userPrompt = [
    sample.githubUrl ? `Repository: ${sample.githubUrl}` : '',
    sample.title ? `Project Title: ${redactSensitiveContent(sample.title, 140).text}` : '',
    `Submitted Files (${sample.filesAnalyzedCount}):\n${fileList || '(none listed)'}`,
    redactedSnippet ? `Redacted Code Excerpt:\n${redactedSnippet}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return { systemPrompt, userPrompt };
}

function parseJsonObject(raw: string): Record<string, unknown> {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('Judge model did not return a JSON object.');
  }
  return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
}

/**
 * Pure judge outcome router implementing strict grounding and same-prompt DPO.
 */
export function applyJudgeOutcome(params: {
  sample: LearningSample;
  judgeReport: ProjectVerificationReport;
  judgeModel: string;
}): LearningSample {
  const { sample, judgeReport, judgeModel } = params;
  const submittedFiles = sample.report.filesAnalyzed || [];
  const studentGrounding = validateFilePathGrounding(sample.report, submittedFiles);
  const judgeGrounding = validateFilePathGrounding(judgeReport, submittedFiles);
  const scoreDelta = Math.abs(sample.report.overallScore - judgeReport.overallScore);
  const now = new Date().toISOString();

  // If judge itself hallucinates >10% of file paths -> route to human review
  if (judgeGrounding.groundingRate < 0.9) {
    return {
      ...sample,
      judgeReport,
      judgeModel,
      judgeScore: judgeReport.overallScore,
      judgeGroundingRate: judgeGrounding.groundingRate,
      studentGroundingRate: studentGrounding.groundingRate,
      judgeStatus: 'human_review',
      reasons: [
        ...sample.reasons,
        `Judge grounding below 90% (${Math.round(judgeGrounding.groundingRate * 100)}%); routed to human review`,
      ],
      updatedAt: now,
    };
  }

  // Agreement within 10 points AND grounded student -> promote student output to Gold
  if (scoreDelta <= 10 && studentGrounding.groundingRate >= 0.9) {
    return {
      ...sample,
      judgeReport,
      judgeModel,
      judgeScore: judgeReport.overallScore,
      judgeGroundingRate: judgeGrounding.groundingRate,
      studentGroundingRate: studentGrounding.groundingRate,
      tier: 'good',
      judgeStatus: 'judge_verified',
      qualityScore: Math.max(sample.qualityScore, 85),
      reasons: [
        ...sample.reasons,
        `Blind judge agreed within ${scoreDelta} pts (student ${sample.report.overallScore} vs judge ${judgeReport.overallScore}); promoted student to Gold`,
      ],
      updatedAt: now,
    };
  }

  // Disagreement > 10 pts (or student ungrounded) with grounded judge -> judge becomes Gold + same-prompt DPO pair
  const { userPrompt } = buildBlindJudgePrompt(sample);
  const dpoPair: DpoPairRecord = {
    prompt: userPrompt,
    chosen: JSON.stringify({
      overallScore: judgeReport.overallScore,
      verificationStatus: judgeReport.verificationStatus,
      categoryScores: judgeReport.categoryScores,
      summary: judgeReport.summary,
      criticalIssues: judgeReport.criticalIssues,
    }),
    rejected: JSON.stringify({
      overallScore: sample.report.overallScore,
      verificationStatus: sample.report.verificationStatus,
      categoryScores: sample.report.categoryScores,
      summary: sample.report.summary,
      criticalIssues: sample.report.criticalIssues,
    }),
    repoGroupKey: sample.repoGroupKey,
    sampleId: sample.id,
    judgeModel,
    studentModel: sample.model,
    studentScore: sample.report.overallScore,
    judgeScore: judgeReport.overallScore,
    scoreDelta,
    createdAt: now,
  };

  return {
    ...sample,
    report: judgeReport,
    judgeReport,
    judgeModel,
    judgeScore: judgeReport.overallScore,
    judgeGroundingRate: judgeGrounding.groundingRate,
    studentGroundingRate: studentGrounding.groundingRate,
    tier: 'good',
    judgeStatus: 'judge_verified',
    qualityScore: Math.max(sample.qualityScore, 85),
    dpoPair,
    reasons: [
      ...sample.reasons,
      `Blind judge disagreed by ${scoreDelta} pts (student ${sample.report.overallScore} vs judge ${judgeReport.overallScore}); saved judge as Gold SFT and generated same-prompt DPO pair`,
    ],
    updatedAt: now,
  };
}

export interface ExternalJudgeConfig {
  apiUrl?: string;
  apiKey?: string;
  modelId?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Calls an injectable OpenAI-compatible external judge LLM using ONLY redacted
 * code and rubric (blind to the primary/student model output), validates with Zod,
 * verifies file-path grounding, and routes into Gold SFT / DPO / human review.
 */
export async function runExternalJudgeVerification(
  sample: LearningSample,
  config: ExternalJudgeConfig = {}
): Promise<LearningSample> {
  if (sample.promptInjectionDetected || sample.tier === 'bad') {
    throw new Error('Refusing to send quarantined or prompt-injection sample to external judge.');
  }
  const apiUrl = (config.apiUrl ?? process.env.JUDGE_API_URL ?? '').trim().replace(/\/+$/, '');
  const apiKey = (config.apiKey ?? process.env.JUDGE_API_KEY ?? '').trim();
  const modelId = (config.modelId ?? process.env.JUDGE_MODEL_ID ?? '').trim();
  if (!apiUrl || !apiKey || !modelId) {
    throw new Error('External judge is not configured (JUDGE_API_URL, JUDGE_API_KEY, JUDGE_MODEL_ID).');
  }

  const fetchFn = config.fetchImpl ?? fetch;
  const { systemPrompt, userPrompt } = buildBlindJudgePrompt(sample);
  const endpoint = apiUrl.endsWith('/chat/completions') ? apiUrl : `${apiUrl}/chat/completions`;

  const response = await fetchFn(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(60_000),
    body: JSON.stringify({
      model: modelId,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.1,
      max_tokens: 1400,
    }),
  });

  if (!response.ok) {
    throw new Error(`External judge HTTP error (${response.status}).`);
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const rawContent = payload.choices?.[0]?.message?.content || '';
  const parsedRaw = parseJsonObject(rawContent);
  const normalized = normalizeAdaptionEvaluation(parsedRaw, {
    model: modelId,
    githubUrl: sample.githubUrl,
    filesAnalyzed: sample.report.filesAnalyzed || [],
  });

  const validated = JudgeEvaluationSchema.safeParse({
    overallScore: normalized.overallScore,
    verificationStatus: normalized.verificationStatus,
    summary: normalized.summary,
    categoryScores: normalized.categoryScores,
    criticalIssues: normalized.criticalIssues,
  });

  if (!validated.success) {
    return {
      ...sample,
      judgeModel: modelId,
      judgeStatus: 'human_review',
      reasons: [...sample.reasons, 'Judge output failed Zod schema validation; routed to human review'],
      updatedAt: new Date().toISOString(),
    };
  }

  return applyJudgeOutcome({
    sample,
    judgeReport: normalized,
    judgeModel: modelId,
  });
}

/**
 * Deterministic repo-grouped 85/15 train/holdout split ensuring commits from the
 * same repository/project NEVER leak across splits.
 */
export function buildTrainingDataset(
  samples: readonly LearningSample[],
  options: { format?: 'sft' | 'dpo'; trainRatio?: number; stripMeta?: boolean } = {}
): {
  format: 'sft' | 'dpo';
  totalEligible: number;
  trainCount: number;
  holdoutCount: number;
  trainRepoGroups: number;
  holdoutRepoGroups: number;
  excludedBadCount: number;
  pendingMediumCount: number;
  silverUnverifiedCount: number;
  trainJsonl: string;
  holdoutJsonl: string;
} {
  const format = options.format === 'dpo' ? 'dpo' : 'sft';
  const trainRatio = Math.max(0.5, Math.min(0.95, options.trainRatio ?? 0.85));

  const seenFingerprints = new Set<string>();
  const good: LearningSample[] = [];
  const dpoPairs: DpoPairRecord[] = [];
  let excludedBadCount = 0;
  let pendingMediumCount = 0;
  let silverUnverifiedCount = 0;

  for (const s of samples) {
    if (s.tier === 'bad') {
      excludedBadCount += 1;
      continue;
    }
    if (s.tier === 'medium') {
      pendingMediumCount += 1;
      continue;
    }
    if (s.tier === 'silver_unverified') {
      silverUnverifiedCount += 1;
      continue;
    }
    // Only judge_verified or human_approved Gold samples are eligible
    const isVerifiedGold =
      s.judgeStatus === 'judge_verified' || s.judgeStatus === 'human_approved';
    if (!isVerifiedGold) continue;
    if (seenFingerprints.has(s.fingerprint)) continue;
    seenFingerprints.add(s.fingerprint);

    const grounding = validateFilePathGrounding(s.report, s.report.filesAnalyzed);
    if (grounding.groundingRate >= 0.9) {
      good.push(s);
    }
    if (s.dpoPair) {
      dpoPairs.push(s.dpoPair);
    }
  }

  const systemPrompt =
    'You are Adaption AI (fullstack_eval). Evaluate the submitted project and return structured JSON with overallScore (0-100), verificationStatus, categoryScores, summary, and criticalIssues.';

  const items: Array<{ repoGroupKey: string; record: Record<string, unknown> }> =
    format === 'sft'
      ? good.map((s) => {
          const base = {
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: buildBlindJudgePrompt(s).userPrompt },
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
          };
          return {
            repoGroupKey: s.repoGroupKey || computeRepoGroupKey(s),
            record: options.stripMeta
              ? base
              : {
                  ...base,
                  meta: {
                    id: s.id,
                    fingerprint: s.fingerprint,
                    repoGroupKey: s.repoGroupKey,
                    judgeStatus: s.judgeStatus,
                    qualityScore: s.qualityScore,
                    model: s.model,
                  },
                },
          };
        })
      : dpoPairs.map((pair) => ({
          repoGroupKey: pair.repoGroupKey,
          record: {
            prompt: pair.prompt,
            chosen: pair.chosen,
            rejected: pair.rejected,
            meta: {
              sampleId: pair.sampleId,
              repoGroupKey: pair.repoGroupKey,
              judgeModel: pair.judgeModel,
              studentModel: pair.studentModel,
              scoreDelta: pair.scoreDelta,
            },
          },
        }));

  // Group strictly by normalized repoGroupKey so same-repo commits never cross splits
  const uniqueGroups = [...new Set(items.map((i) => i.repoGroupKey))].sort();
  const trainGroupCount =
    uniqueGroups.length <= 1
      ? uniqueGroups.length
      : Math.max(1, Math.min(uniqueGroups.length - 1, Math.round(uniqueGroups.length * trainRatio)));
  const trainGroupSet = new Set(uniqueGroups.slice(0, trainGroupCount));
  const holdoutGroupSet = new Set(uniqueGroups.slice(trainGroupCount));

  const train = items.filter((i) => trainGroupSet.has(i.repoGroupKey)).map((i) => i.record);
  const holdout = items.filter((i) => holdoutGroupSet.has(i.repoGroupKey)).map((i) => i.record);

  return {
    format,
    totalEligible: items.length,
    trainCount: train.length,
    holdoutCount: holdout.length,
    trainRepoGroups: trainGroupSet.size,
    holdoutRepoGroups: holdoutGroupSet.size,
    excludedBadCount,
    pendingMediumCount,
    silverUnverifiedCount,
    trainJsonl: train.map((r) => JSON.stringify(r)).join('\n'),
    holdoutJsonl: holdout.map((r) => JSON.stringify(r)).join('\n'),
  };
}

/**
 * 4-gate promotion check required before swapping a retrained candidate model:
 * 1. jsonValidityRate >= 0.995
 * 2. holdoutScoreMAE < baseline.holdoutScoreMAE
 * 3. hallucinatedFileRate <= baseline.hallucinatedFileRate
 * 4. adversarialInjectionPassRate === 1.0
 */
export function shouldPromoteCandidateModel(params: {
  baseline?: PromotionMetrics;
  candidate?: PromotionMetrics;
}): {
  promote: boolean;
  status: 'promoted' | 'rejected' | 'evaluated';
  gates: Record<string, boolean>;
  reason: string;
} {
  if (!params.baseline || !params.candidate) {
    return {
      promote: false,
      status: 'evaluated',
      gates: {},
      reason: 'Missing baseline or candidate holdout metrics; awaiting evaluation.',
    };
  }
  const b = params.baseline;
  const c = params.candidate;
  const gates = {
    jsonValidityRate: c.jsonValidityRate >= 0.995,
    holdoutScoreMAE: c.holdoutScoreMAE < b.holdoutScoreMAE,
    hallucinatedFileRate: c.hallucinatedFileRate <= b.hallucinatedFileRate,
    adversarialInjectionPassRate: c.adversarialInjectionPassRate === 1.0,
  };
  const failed = Object.entries(gates)
    .filter(([, ok]) => !ok)
    .map(([name]) => name);

  if (failed.length === 0) {
    return {
      promote: true,
      status: 'promoted',
      gates,
      reason: 'Candidate passed all 4 promotion gates on holdout evaluation.',
    };
  }
  return {
    promote: false,
    status: 'rejected',
    gates,
    reason: `Candidate rejected; failed promotion gate(s): ${failed.join(', ')}.`,
  };
}

// ---------------------------------------------------------------------------
// Schema-safe Persistence via analytics_events (no DB migration required)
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
  const repoGroupKey = computeRepoGroupKey({
    githubUrl: input.githubUrl,
    projectId: input.projectId,
    title: input.title,
  });

  return {
    id: `learn-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
    fingerprint,
    repoGroupKey,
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
    studentGroundingRate: triage.grounding.groundingRate,
    tier: triage.tier,
    judgeStatus: triage.judgeStatus,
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
    const existingRows = await db
      .select()
      .from(analyticsEvents)
      .where(eq(analyticsEvents.eventName, EVENT_SAMPLE));
    const dup = existingRows.find(
      (r) => (r.metadata as Record<string, unknown>)?.fingerprint === sample.fingerprint
    );
    if (dup) return dup.metadata as unknown as LearningSample;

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
  judgeStatus?: JudgeQueueStatus;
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

  let filtered = samples;
  if (options.tier) filtered = filtered.filter((s) => s.tier === options.tier);
  if (options.judgeStatus) filtered = filtered.filter((s) => s.judgeStatus === options.judgeStatus);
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
  const reTriage = classifyTrainingSample(
    {
      projectId: current.projectId,
      githubUrl: current.githubUrl,
      title: current.title,
      codeExcerpt: current.codeExcerptRedacted,
      report: current.report,
      usedFallback: current.usedFallback,
      humanVerdict: verdict,
    },
    current.judgeStatus
  );

  const updated: LearningSample = {
    ...current,
    humanVerdict: verdict,
    tier: reTriage.tier,
    judgeStatus: reTriage.judgeStatus,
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
  cleaned: number;
  remainedMedium: number;
}> {
  const mediums = await listLearningSamples({ tier: 'medium', limit: 500 });
  let remainedMedium = 0;

  for (const sample of mediums) {
    const next = optimizeMediumSample(sample);
    await db
      .update(analyticsEvents)
      .set({ metadata: next as unknown as Record<string, string | number> })
      .where(eq(analyticsEvents.id, sample.id));
    if (next.tier === 'medium') remainedMedium += 1;
  }

  return { scanned: mediums.length, cleaned: mediums.length, remainedMedium };
}

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function countDailyJudgeCalls(samples: readonly LearningSample[], dateIso = getTodayIsoDate()): number {
  return samples.filter(
    (s) =>
      Boolean(s.judgeModel) &&
      (s.updatedAt || '').slice(0, 10) === dateIso
  ).length;
}

export async function processPendingJudgeBatch(options: {
  batchSize?: number;
  config?: ExternalJudgeConfig;
} = {}): Promise<{
  processed: number;
  promotedToGold: number;
  dpoPairsCreated: number;
  routedToHumanReview: number;
  failed: number;
  dailyJudgeCallsUsed: number;
  dailyCap: number;
}> {
  const dailyCap = getJudgeDailyCap();
  const all = await listLearningSamples({ limit: 500 });
  const usedToday = countDailyJudgeCalls(all);
  const remainingBudget = Math.max(0, dailyCap - usedToday);
  const maxBatch = Math.min(remainingBudget, Math.max(1, Math.min(50, options.batchSize ?? 10)));

  const pending = all.filter(
    (s) => s.judgeStatus === 'pending_judge' && !s.promptInjectionDetected && s.tier !== 'bad'
  );
  const targets = pending.slice(0, maxBatch);

  let promotedToGold = 0;
  let dpoPairsCreated = 0;
  let routedToHumanReview = 0;
  let failed = 0;

  for (const sample of targets) {
    try {
      const updated = await runExternalJudgeVerification(sample, options.config);
      await db
        .update(analyticsEvents)
        .set({ metadata: updated as unknown as Record<string, string | number> })
        .where(eq(analyticsEvents.id, sample.id));
      if (updated.tier === 'good' && updated.judgeStatus === 'judge_verified') {
        promotedToGold += 1;
      }
      if (updated.dpoPair && !sample.dpoPair) {
        dpoPairsCreated += 1;
      }
      if (updated.judgeStatus === 'human_review') {
        routedToHumanReview += 1;
      }
    } catch {
      failed += 1;
    }
  }

  return {
    processed: targets.length,
    promotedToGold,
    dpoPairsCreated,
    routedToHumanReview,
    failed,
    dailyJudgeCallsUsed: usedToday + targets.length - failed,
    dailyCap,
  };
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
  baseline?: PromotionMetrics;
  candidate?: PromotionMetrics;
  notes?: string;
}): Promise<TrainingRunRecord> {
  const gate = shouldPromoteCandidateModel({
    baseline: params.baseline,
    candidate: params.candidate,
  });
  const record: TrainingRunRecord = {
    id: `trun-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    createdAt: new Date().toISOString(),
    baseModel: params.baseModel,
    candidateModel: params.candidateModel,
    datasetFormat: params.datasetFormat,
    trainSamplesCount: params.trainSamplesCount,
    holdoutSamplesCount: params.holdoutSamplesCount,
    baseline: params.baseline,
    candidate: params.candidate,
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
  const counts = { good: 0, silver_unverified: 0, medium: 0, bad: 0 };
  let qualitySum = 0;
  let fallbackCount = 0;
  let injectionBlockedCount = 0;
  let pendingJudgeCount = 0;
  let verifiedGoldCount = 0;
  let dpoPairCount = 0;
  let humanReviewCount = 0;

  for (const s of samples) {
    counts[s.tier] = (counts[s.tier] || 0) + 1;
    qualitySum += s.qualityScore;
    if (s.usedFallback) fallbackCount += 1;
    if (s.promptInjectionDetected) injectionBlockedCount += 1;
    if (s.judgeStatus === 'pending_judge') pendingJudgeCount += 1;
    if (s.judgeStatus === 'human_review') humanReviewCount += 1;
    if (
      s.tier === 'good' &&
      (s.judgeStatus === 'judge_verified' || s.judgeStatus === 'human_approved')
    ) {
      verifiedGoldCount += 1;
    }
    if (s.dpoPair) dpoPairCount += 1;
  }

  return {
    totalTracked: samples.length,
    tiers: counts,
    avgQualityScore: samples.length > 0 ? Math.round((qualitySum / samples.length) * 10) / 10 : 0,
    fallbackCount,
    injectionBlockedCount,
    pendingJudgeCount,
    humanReviewCount,
    dailyJudgeCallsUsed: countDailyJudgeCalls(samples),
    judgeDailyCap: getJudgeDailyCap(),
    verifiedGoldCount,
    dpoPairCount,
    trainingRuns: runs.slice(0, 20),
  };
}
