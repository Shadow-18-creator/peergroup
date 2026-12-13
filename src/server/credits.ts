import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db, getSchemaCapabilities } from '../db/index.ts';
import {
  analyticsEvents,
  communityCreditEvents,
  communityGroups,
  groupMembers,
} from '../db/schema.ts';
import type { CommunityAdminRankingEntry } from '../utils/matching.ts';

export const ROOM_MILESTONE_TIERS = [
  { threshold: 50, points: 12, label: '50+ members' },
  { threshold: 100, points: 25, label: '100+ members' },
  { threshold: 200, points: 50, label: '200+ members' },
  { threshold: 500, points: 100, label: '500+ members' },
  { threshold: 1000, points: 200, label: '1,000+ members' },
] as const;

/**
 * Pure calculation for technical project credits based on Adaption AI score.
 * Anti-spam: projects below 40 receive 0 points.
 */
export function calculateProjectTechnicalCredits(overallScore: number): number {
  if (!Number.isFinite(overallScore) || overallScore < 40) return 0;
  if (overallScore >= 90) return 50;
  if (overallScore >= 75) return 30;
  if (overallScore >= 60) return 15;
  return 10;
}

/**
 * Computes only the positive delta to award when a project is re-evaluated
 * at a higher score (e.g. previously awarded 15 pts, new target 30 pts => +15 delta).
 */
export function calculateProjectTechnicalDelta(
  overallScore: number,
  alreadyAwardedPoints: number
): number {
  const target = calculateProjectTechnicalCredits(overallScore);
  const prev = Math.max(0, Number.isFinite(alreadyAwardedPoints) ? alreadyAwardedPoints : 0);
  return Math.max(0, target - prev);
}

/**
 * Pure calculation for teaching credits based on peer review count and average rating.
 * Anti-spam: requires at least 1 peer review (and hosted session attendance).
 */
export function calculateSessionTeachingCredits(
  reviewCount: number,
  avgRating: number
): number {
  if (!Number.isFinite(reviewCount) || reviewCount < 1) return 0;
  const base = 5;
  const bonus =
    avgRating >= 4.8 ? 15 : avgRating >= 4.5 ? 10 : avgRating >= 4.0 ? 5 : 0;
  return base + bonus;
}

/**
 * Computes which milestone tiers are unlocked for a given unique participant count.
 */
export function getUnlockedRoomMilestones(participantCount: number) {
  return ROOM_MILESTONE_TIERS.filter((t) => participantCount >= t.threshold);
}

/**
 * Pure fallback used whenever no explicit community_meta group_kind record exists:
 * College-category communities are institutes, every other category is normal.
 */
export function resolveGroupKindFromCategory(
  category?: string | null
): 'normal' | 'institute' {
  return category === 'College' ? 'institute' : 'normal';
}

/**
 * Institute leaderboards, recordings, and credit ledgers are institute-only and
 * visible exclusively to that community's hosts/admins.
 */
export function canViewInstituteLeaderboard(params: {
  groupKind: 'normal' | 'institute';
  isGroupAdmin: boolean;
}): boolean {
  return params.groupKind === 'institute' && params.isGroupAdmin;
}

export interface CommunityRankingMember {
  userId: string;
  name: string;
  photoUrl: string;
  role: 'host' | 'admin' | 'moderator' | 'member';
  credit?: {
    totalPoints: number;
    leadership: number;
    technical: number;
    teaching: number;
  };
  projectsCount: number;
  sessionsHostedCount: number;
}

/**
 * Builds the institute/college leaderboard: members sorted by total credits
 * (descending) and assigned 1-based ranks, with zero-credit members last.
 */
export function buildCommunityRankings(
  members: readonly CommunityRankingMember[]
): CommunityAdminRankingEntry[] {
  return members
    .map((member) => ({
      rank: 0,
      userId: member.userId,
      name: member.name,
      photoUrl: member.photoUrl,
      role: member.role,
      totalPoints: member.credit?.totalPoints ?? 0,
      leadership: member.credit?.leadership ?? 0,
      technical: member.credit?.technical ?? 0,
      teaching: member.credit?.teaching ?? 0,
      projectsCount: member.projectsCount,
      sessionsHostedCount: member.sessionsHostedCount,
    }))
    .sort((a, b) => b.totalPoints - a.totalPoints)
    .map((entry, idx) => ({ ...entry, rank: idx + 1 }));
}

async function insertCreditEventIdempotent(params: {
  groupId: string;
  userId: string;
  category: 'leadership' | 'technical' | 'teaching';
  sourceType: 'milestone' | 'project' | 'session_review';
  sourceId: string;
  milestoneKey: string;
  points: number;
  reason: string;
}): Promise<void> {
  if (params.points <= 0 || !params.groupId || !params.userId) return;
  const caps = await getSchemaCapabilities();
  if (caps.hasCommunityCreditTable) {
    await db
      .insert(communityCreditEvents)
      .values({
        id: `cred-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        groupId: params.groupId,
        userId: params.userId,
        category: params.category,
        sourceType: params.sourceType,
        sourceId: params.sourceId,
        milestoneKey: params.milestoneKey,
        points: params.points,
        reason: params.reason,
      })
      .onConflictDoNothing({
        target: [
          communityCreditEvents.groupId,
          communityCreditEvents.userId,
          communityCreditEvents.sourceType,
          communityCreditEvents.sourceId,
          communityCreditEvents.milestoneKey,
        ],
      });
    return;
  }

  // Fallback ledger using analytics_events when community_credit_events table is not yet migrated
  const existing = await db
    .select()
    .from(analyticsEvents)
    .where(eq(analyticsEvents.eventName, 'community_credit'));
  const dup = existing.some((ev) => {
    const m = ev.metadata as Record<string, unknown>;
    return (
      m.groupId === params.groupId &&
      m.userId === params.userId &&
      m.sourceType === params.sourceType &&
      m.sourceId === params.sourceId &&
      m.milestoneKey === params.milestoneKey
    );
  });
  if (dup) return;

  await db.insert(analyticsEvents).values({
    id: `cred-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    eventName: 'community_credit',
    category: 'community_ledger',
    metadata: {
      groupId: params.groupId,
      userId: params.userId,
      creditCategory: params.category,
      sourceType: params.sourceType,
      sourceId: params.sourceId,
      milestoneKey: params.milestoneKey,
      points: params.points,
      reason: params.reason,
    },
  });
}

export async function awardRoomMilestoneCredits(params: {
  groupId: string;
  hostUserId: string;
  sourceId: string;
  title: string;
  participantCount: number;
}): Promise<void> {
  const unlocked = getUnlockedRoomMilestones(params.participantCount);
  for (const tier of unlocked) {
    await insertCreditEventIdempotent({
      groupId: params.groupId,
      userId: params.hostUserId,
      category: 'leadership',
      sourceType: 'milestone',
      sourceId: params.sourceId,
      milestoneKey: `members:${tier.threshold}`,
      points: tier.points,
      reason: `Room "${params.title}" reached ${tier.label}`,
    });
  }
}

export async function awardProjectTechnicalCredits(params: {
  groupId: string;
  creatorUserId: string;
  projectId: string;
  projectTitle: string;
  overallScore: number;
}): Promise<number> {
  const targetPoints = calculateProjectTechnicalCredits(params.overallScore);
  if (targetPoints <= 0) return 0;

  const caps = await getSchemaCapabilities();
  let alreadyAwarded = 0;

  if (caps.hasCommunityCreditTable) {
    const existingRows = await db
      .select()
      .from(communityCreditEvents)
      .where(
        and(
          eq(communityCreditEvents.groupId, params.groupId),
          eq(communityCreditEvents.userId, params.creatorUserId),
          eq(communityCreditEvents.sourceType, 'project'),
          eq(communityCreditEvents.sourceId, params.projectId)
        )
      );
    alreadyAwarded = existingRows.reduce((sum, r) => sum + (r.points || 0), 0);
  } else {
    const existingEvents = await db
      .select()
      .from(analyticsEvents)
      .where(eq(analyticsEvents.eventName, 'community_credit'));
    for (const ev of existingEvents) {
      const m = ev.metadata as Record<string, unknown>;
      if (
        m.groupId === params.groupId &&
        m.userId === params.creatorUserId &&
        m.sourceType === 'project' &&
        m.sourceId === params.projectId
      ) {
        alreadyAwarded += Number(m.points || 0);
      }
    }
  }

  const delta = calculateProjectTechnicalDelta(params.overallScore, alreadyAwarded);
  if (delta <= 0) return 0;

  await insertCreditEventIdempotent({
    groupId: params.groupId,
    userId: params.creatorUserId,
    category: 'technical',
    sourceType: 'project',
    sourceId: params.projectId,
    milestoneKey: `ai_target:${targetPoints}`,
    points: delta,
    reason:
      alreadyAwarded > 0
        ? `Re-evaluated "${params.projectTitle}" (${params.overallScore}/100): +${delta} pts upgrade (total ${targetPoints} pts)`
        : `AI-verified project "${params.projectTitle}" (score ${params.overallScore}/100)`,
  });
  return delta;
}

/**
 * Resolves whether a group is 'institute' or 'normal' (checks community_meta, falling back to category === 'College').
 */
export async function resolveGroupKind(
  groupId: string,
  category?: string
): Promise<'normal' | 'institute'> {
  const metaRows = await db
    .select()
    .from(analyticsEvents)
    .where(eq(analyticsEvents.eventName, 'group_kind'));
  const match = metaRows.find(
    (r) => (r.metadata as Record<string, unknown>).groupId === groupId
  );
  if (match) {
    const k = (match.metadata as Record<string, unknown>).groupKind;
    if (k === 'institute' || k === 'normal') return k;
  }
  return resolveGroupKindFromCategory(category);
}

/**
 * Returns the single active Institute-level group ID for a user, or null if none.
 */
export async function getUserInstituteGroupId(userId: string): Promise<string | null> {
  const memberships = await db
    .select()
    .from(groupMembers)
    .where(
      and(eq(groupMembers.userId, userId), eq(groupMembers.status, 'member'))
    );
  if (memberships.length === 0) return null;

  const allGroups = await db.select().from(communityGroups);
  const groupById = new Map(allGroups.map((g) => [g.id, g]));
  const metaRows = await db
    .select()
    .from(analyticsEvents)
    .where(eq(analyticsEvents.eventName, 'group_kind'));
  const kindMap = new Map<string, 'normal' | 'institute'>();
  for (const r of metaRows) {
    const m = r.metadata as Record<string, unknown>;
    if (m.groupId && (m.groupKind === 'institute' || m.groupKind === 'normal')) {
      kindMap.set(String(m.groupId), m.groupKind);
    }
  }

  for (const m of memberships) {
    const grp = groupById.get(m.groupId);
    if (!grp) continue;
    const kind = kindMap.get(grp.id) ?? resolveGroupKindFromCategory(grp.category);
    if (kind === 'institute') return grp.id;
  }
  return null;
}

/**
 * Awards +5 base teaching points as soon as a hosted session gets at least 1 viewer/attendee.
 */
export async function awardHostedSessionBaseCredits(params: {
  groupId: string;
  hostUserId: string;
  sessionId: string;
  sessionTitle: string;
}): Promise<void> {
  await insertCreditEventIdempotent({
    groupId: params.groupId,
    userId: params.hostUserId,
    category: 'teaching',
    sourceType: 'session_review',
    sourceId: params.sessionId,
    milestoneKey: 'hosted_with_viewer',
    points: 5,
    reason: `Hosted "${params.sessionTitle}" with active viewer attendance`,
  });
}

export async function awardSessionTeachingCredits(params: {
  groupId: string;
  hostUserId: string;
  sessionId: string;
  sessionTitle: string;
  reviewCount: number;
  avgRating: number;
}): Promise<void> {
  if (!Number.isFinite(params.reviewCount) || params.reviewCount < 1) return;
  await awardHostedSessionBaseCredits({
    groupId: params.groupId,
    hostUserId: params.hostUserId,
    sessionId: params.sessionId,
    sessionTitle: params.sessionTitle,
  });
  const bonus =
    params.avgRating >= 4.8
      ? 15
      : params.avgRating >= 4.5
        ? 10
        : params.avgRating >= 4.0
          ? 5
          : 0;
  if (bonus <= 0) return;
  await insertCreditEventIdempotent({
    groupId: params.groupId,
    userId: params.hostUserId,
    category: 'teaching',
    sourceType: 'session_review',
    sourceId: params.sessionId,
    milestoneKey: `rating_bonus:${bonus}`,
    points: bonus,
    reason: `Session "${params.sessionTitle}" rated ${params.avgRating.toFixed(1)}★ (${params.reviewCount} review(s))`,
  });
}
