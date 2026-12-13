import { desc, eq, or } from 'drizzle-orm';
import { db, getSchemaCapabilities } from '../db/index.ts';
import {
  adminActions,
  analyticsEvents,
  badges,
  bookings,
  comments,
  communityCreditEvents,
  communityGroups,
  communityPosts,
  communityRecordings,
  groupMembers,
  groupPosts,
  learningGoals,
  masterclasses,
  messages,
  notifications,
  payments,
  peerProfiles,
  peerRelationships,
  projectComments,
  projects,
  reports,
  reviews,
  sessionParticipants,
  sessions,
  skills,
  studyRoomMembers,
  studyRooms,
  users,
} from '../db/schema.ts';
import type { PeerSession, PeerUserProfile } from '../utils/phase2.ts';
import type {
  AdminPeerRecord,
  CommunityCategory,
  CommunityPost,
  CompletedSessionRecord,
  EarningTransaction,
  LearningGoal,
  MasterclassBooking,
  MasterclassItem,
  ModerationReport,
  PeerReview,
  PrivateBooking,
  PrivateSessionOffer,
  RichNotification,
  RichNotificationCategory,
  StudyRoom,
} from '../utils/phase3.ts';
import type {
  CommunityAdminInsights,
  CommunityGroup,
  GroupCategory,
  PeerProject,
  ProjectStatus,
} from '../utils/matching.ts';
import type { PlanTierId } from '../services/paymentProvider.ts';

function formatRelativeTime(date: Date): string {
  const diffMs = Date.now() - date.getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'Yesterday';
  return `${days}d ago`;
}

function formatClock(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(
    date.getMinutes()
  ).padStart(2, '0')}`;
}

export interface DirectMessageItem {
  id: string;
  channelId: string;
  senderId: string;
  recipientId: string;
  senderName: string;
  senderPhotoUrl: string;
  body: string;
  attachmentUrl?: string;
  readAt?: string | null;
  createdAt: string;
  timeLabel: string;
}

export interface AdminAuditActionItem {
  id: string;
  adminEmail: string;
  actionType: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export interface AnalyticsSummary {
  totalEvents: number;
  byEvent: Record<string, number>;
  activePeersCount: number;
  totalSessionsCount: number;
  totalMasterclassesCount: number;
  completedPaymentsUsd: number;
}

export interface HydratedWorkspacePayload {
  user: PeerUserProfile & {
    role: 'peer' | 'admin';
    emailVerified: boolean;
    privacySettings: {
      publicProfile: boolean;
      allowDirectMessages: boolean;
      emailReminders: boolean;
      showOnlineStatus: boolean;
    };
  };
  peers: PeerUserProfile[];
  sessions: PeerSession[];
  joinedSessionIds: string[];
  requestedSessionIds: string[];
  followedPeerIds: string[];
  connectedPeerIds: string[];
  blockedPeerIds: string[];
  mutedPeerIds: string[];
  planTier: PlanTierId;
  masterclasses: Array<MasterclassItem & { approvalStatus: 'approved' | 'pending' | 'rejected' }>;
  masterclassBookings: MasterclassBooking[];
  privateOffers: PrivateSessionOffer[];
  privateBookings: PrivateBooking[];
  myPrivateOffer: {
    enabled: boolean;
    topic: string;
    availability: string;
    durationMinutes: number;
    priceUsd: number;
  };
  studyRooms: StudyRoom[];
  projects: PeerProject[];
  communityGroups: CommunityGroup[];
  communityPosts: Array<CommunityPost & { attachmentUrl?: string }>;
  followedTopics: CommunityCategory[];
  directMessages: DirectMessageItem[];
  richNotifications: RichNotification[];
  reviews: PeerReview[];
  learningGoals: LearningGoal[];
  completedSessions: CompletedSessionRecord[];
  streakDays: number;
  transactions: Array<EarningTransaction & { receiptNumber?: string }>;
  moderationReports: ModerationReport[];
  adminPeers: AdminPeerRecord[];
  adminActions: AdminAuditActionItem[];
  analyticsSummary: AnalyticsSummary | null;
}

export async function buildWorkspaceBootstrap(
  currentUserId: string
): Promise<HydratedWorkspacePayload | null> {
  const caps = await getSchemaCapabilities();
  const [
    allUsers,
    allProfiles,
    allSkills,
    allBadges,
    allSessions,
    myParticipants,
    allMasterclasses,
    myBookings,
    allPayments,
    allStudyRooms,
    allStudyRoomMembers,
    allPosts,
    allComments,
    allReviews,
    myGoals,
    myNotifications,
    myRelationships,
    myDms,
    studyRoomMessages,
    allProjects,
    allProjectComments,
    allCommunityGroups,
    allGroupMembers,
    allGroupPosts,
    groupChatMessages,
    allCreditEvents,
    allRecordings,
    communityMetaEvents,
  ] = await Promise.all([
    db.select().from(users),
    db.select().from(peerProfiles),
    db.select().from(skills),
    db.select().from(badges),
    db.select().from(sessions).orderBy(desc(sessions.createdAt)),
    db
      .select()
      .from(sessionParticipants)
      .where(eq(sessionParticipants.userId, currentUserId)),
    db.select().from(masterclasses).orderBy(desc(masterclasses.createdAt)),
    db
      .select()
      .from(bookings)
      .where(
        or(
          eq(bookings.guestUserId, currentUserId),
          eq(bookings.hostUserId, currentUserId)
        )
      )
      .orderBy(desc(bookings.createdAt)),
    db.select().from(payments).orderBy(desc(payments.createdAt)),
    db.select().from(studyRooms).orderBy(desc(studyRooms.createdAt)),
    db.select().from(studyRoomMembers),
    db.select().from(communityPosts).orderBy(desc(communityPosts.createdAt)),
    db.select().from(comments).orderBy(comments.createdAt),
    db.select().from(reviews).orderBy(desc(reviews.createdAt)),
    db
      .select()
      .from(learningGoals)
      .where(eq(learningGoals.userId, currentUserId))
      .orderBy(desc(learningGoals.createdAt)),
    db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, currentUserId))
      .orderBy(desc(notifications.createdAt)),
    db
      .select()
      .from(peerRelationships)
      .where(eq(peerRelationships.actorUserId, currentUserId)),
    db
      .select()
      .from(messages)
      .where(
        or(
          eq(messages.senderUserId, currentUserId),
          eq(messages.recipientUserId, currentUserId)
        )
      )
      .orderBy(messages.createdAt),
    db
      .select()
      .from(messages)
      .where(eq(messages.channelType, 'study-room'))
      .orderBy(messages.createdAt),
    db.select().from(projects).orderBy(desc(projects.createdAt)),
    db.select().from(projectComments).orderBy(projectComments.createdAt),
    db.select().from(communityGroups).orderBy(desc(communityGroups.createdAt)),
    db.select().from(groupMembers),
    db.select().from(groupPosts).orderBy(desc(groupPosts.createdAt)),
    db
      .select()
      .from(messages)
      .where(eq(messages.channelType, 'group'))
      .orderBy(messages.createdAt),
    caps.hasCommunityCreditTable
      ? db.select().from(communityCreditEvents).orderBy(desc(communityCreditEvents.createdAt))
      : db
          .select()
          .from(analyticsEvents)
          .where(eq(analyticsEvents.eventName, 'community_credit'))
          .orderBy(desc(analyticsEvents.createdAt))
          .then((rows) =>
            rows.map((r) => {
              const m = r.metadata as Record<string, unknown>;
              return {
                id: r.id,
                groupId: String(m.groupId || ''),
                userId: String(m.userId || ''),
                category: String(m.creditCategory || 'leadership'),
                sourceType: String(m.sourceType || 'milestone'),
                sourceId: String(m.sourceId || ''),
                milestoneKey: String(m.milestoneKey || ''),
                points: Number(m.points || 0),
                reason: String(m.reason || ''),
                createdAt: r.createdAt,
              };
            })
          ),
    caps.hasCommunityRecordingsTable
      ? db.select().from(communityRecordings).orderBy(desc(communityRecordings.createdAt))
      : db
          .select()
          .from(analyticsEvents)
          .where(eq(analyticsEvents.eventName, 'community_recording'))
          .orderBy(desc(analyticsEvents.createdAt))
          .then((rows) =>
            rows.map((r) => {
              const m = r.metadata as Record<string, unknown>;
              return {
                id: r.id,
                groupId: String(m.groupId || ''),
                sessionId: m.sessionId ? String(m.sessionId) : null,
                hostUserId: String(m.hostUserId || ''),
                title: String(m.title || 'Recorded Session'),
                recordingUrl: String(m.recordingUrl || ''),
                durationSeconds: Number(m.durationSeconds || 0),
                reviewedByAdminId: m.reviewedByAdminId ? String(m.reviewedByAdminId) : null,
                reviewStatus: String(m.reviewStatus || 'pending'),
                reviewNote: String(m.reviewNote || ''),
                createdAt: r.createdAt,
              };
            })
          ),
    db
      .select()
      .from(analyticsEvents)
      .where(eq(analyticsEvents.category, 'community_meta'))
      .orderBy(desc(analyticsEvents.createdAt)),
  ]);

  // Resolve community group links, group kinds, & AI verification reports from community_meta
  const metaGroupMap = new Map<string, string>();
  const metaGroupKindMap = new Map<string, 'normal' | 'institute'>();
  const metaReportMap = new Map<string, PeerProject['aiVerificationReport']>();
  for (const ev of communityMetaEvents) {
    const m = ev.metadata as Record<string, unknown>;
    if (ev.eventName === 'item_group' && m.itemId && m.groupId) {
      metaGroupMap.set(String(m.itemId), String(m.groupId));
    }
    if (
      ev.eventName === 'group_kind' &&
      m.groupId &&
      (m.groupKind === 'institute' || m.groupKind === 'normal')
    ) {
      metaGroupKindMap.set(String(m.groupId), m.groupKind);
    }
    if (ev.eventName === 'project_ai_report' && m.projectId && m.report && !metaReportMap.has(String(m.projectId))) {
      metaReportMap.set(
        String(m.projectId),
        m.report as unknown as PeerProject['aiVerificationReport']
      );
    }
  }

  const currentUserRow = allUsers.find((u) => u.id === currentUserId);
  const currentProfileRow = allProfiles.find((p) => p.userId === currentUserId);
  if (!currentUserRow || !currentProfileRow) {
    return null;
  }

  const userMap = new Map(allUsers.map((u) => [u.id, u]));
  const profileMap = new Map(allProfiles.map((p) => [p.userId, p]));

  const skillsByUser = new Map<string, { learn: string[]; share: string[] }>();
  for (const s of allSkills) {
    const entry = skillsByUser.get(s.userId) ?? { learn: [], share: [] };
    if (s.kind === 'learn') entry.learn.push(s.name);
    else entry.share.push(s.name);
    skillsByUser.set(s.userId, entry);
  }

  const badgesByUser = new Map<string, string[]>();
  for (const b of allBadges) {
    const arr = badgesByUser.get(b.userId) ?? [];
    arr.push(b.badgeName);
    badgesByUser.set(b.userId, arr);
  }

  const ratingsByUser = new Map<string, number[]>();
  for (const r of allReviews) {
    const arr = ratingsByUser.get(r.targetUserId) ?? [];
    arr.push(r.rating);
    ratingsByUser.set(r.targetUserId, arr);
  }

  const getAvgRating = (uid: string): number => {
    const arr = ratingsByUser.get(uid);
    if (!arr || arr.length === 0) return 4.9;
    return Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10;
  };

  const groupNameMap = new Map(allCommunityGroups.map((g) => [g.id, g.name]));
  const creditsByUserGroup = new Map<
    string,
    Map<
      string,
      {
        groupId: string;
        groupName: string;
        totalPoints: number;
        leadership: number;
        technical: number;
        teaching: number;
      }
    >
  >();
  for (const ev of allCreditEvents) {
    let byGroup = creditsByUserGroup.get(ev.userId);
    if (!byGroup) {
      byGroup = new Map();
      creditsByUserGroup.set(ev.userId, byGroup);
    }
    let entry = byGroup.get(ev.groupId);
    if (!entry) {
      entry = {
        groupId: ev.groupId,
        groupName: groupNameMap.get(ev.groupId) ?? 'Community',
        totalPoints: 0,
        leadership: 0,
        technical: 0,
        teaching: 0,
      };
      byGroup.set(ev.groupId, entry);
    }
    entry.totalPoints += ev.points;
    if (ev.category === 'leadership') entry.leadership += ev.points;
    else if (ev.category === 'technical') entry.technical += ev.points;
    else if (ev.category === 'teaching') entry.teaching += ev.points;
  }

  const toPeerProfile = (uid: string): PeerUserProfile | null => {
    const u = userMap.get(uid);
    const p = profileMap.get(uid);
    if (!u || !p) return null;
    const sk = skillsByUser.get(uid) ?? { learn: [], share: [] };
    const avg = getAvgRating(uid);
    return {
      id: u.id,
      // Only the authenticated peer sees their own email; other peers get an empty string.
      email: uid === currentUserId ? u.email : '',
      name: p.name,
      photoUrl: p.photoUrl,
      bio: p.bio,
      participationFocus: p.participationFocus as PeerUserProfile['participationFocus'],
      skillsToLearn: sk.learn,
      skillsToShare: sk.share,
      skillLevel: p.skillLevel as PeerUserProfile['skillLevel'],
      experience: p.experience,
      languages: p.languages,
      availability: p.availability,
      modePreference: p.modePreference as PeerUserProfile['modePreference'],
      locationTimezone: p.locationTimezone,
      college: p.college ?? '',
      linkedinUrl: p.linkedinUrl ?? '',
      githubUrl: p.githubUrl ?? '',
      certificates: Array.isArray(p.certificates) ? p.certificates : [],
      learningPreferences: p.learningPreferences,
      interests: p.interests ?? [],
      projectInterests: p.projectInterests ?? [],
      sessionsHosted: p.sessionsHosted,
      sessionsAttended: p.sessionsAttended,
      ratingPlaceholder: `${avg.toFixed(1)} / 5.0 · Peer verified`,
      badges: badgesByUser.get(uid) ?? ['Founding Peer'],
      communityCredits: Array.from(creditsByUserGroup.get(uid)?.values() ?? []).sort(
        (a, b) => b.totalPoints - a.totalPoints
      ),
      onboardingCompleted: p.onboardingCompleted,
    };
  };

  const meBase = toPeerProfile(currentUserId)!;
  const peers = allUsers
    .filter((u) => u.id !== currentUserId && u.status !== 'blocked')
    .map((u) => toPeerProfile(u.id))
    .filter((p): p is PeerUserProfile => Boolean(p));

  const hydratedSessions: PeerSession[] = allSessions
    .filter((s) => s.status !== 'ended')
    .map((s) => {
      const host = profileMap.get(s.hostUserId);
      return {
        id: s.id,
        title: s.title,
        description: s.description,
        topic: s.topic,
        hostPeerId: s.hostUserId,
        hostName: host?.name ?? 'Peer Host',
        hostPhotoUrl: host?.photoUrl ?? '',
        date: s.date,
        dateLabel: s.dateLabel,
        dateBucket: s.dateBucket as PeerSession['dateBucket'],
        time: s.time,
        durationMinutes: s.durationMinutes,
        skillLevel: s.skillLevel as PeerSession['skillLevel'],
        language: s.language,
        maxParticipants: s.maxParticipants,
        participantsCount: s.participantsCount,
        mode: s.mode as PeerSession['mode'],
        locationDetail: s.locationDetail,
        accessType: s.accessType as PeerSession['accessType'],
        priceType: s.priceType as PeerSession['priceType'],
        priceLabel: s.priceLabel,
        isLiveNow: s.isLiveNow,
        groupId: metaGroupMap.get(s.id) ?? null,
      };
    });

  const joinedSessionIds = myParticipants
    .filter((sp) => sp.status === 'joined' || sp.status === 'completed')
    .map((sp) => sp.sessionId);
  const requestedSessionIds = myParticipants
    .filter((sp) => sp.status === 'requested')
    .map((sp) => sp.sessionId);

  const sessionMap = new Map(allSessions.map((s) => [s.id, s]));
  const completedSessions: CompletedSessionRecord[] = myParticipants
    .filter((sp) => sp.status === 'completed')
    .map((sp) => {
      const s = sessionMap.get(sp.sessionId);
      const host = s ? profileMap.get(s.hostUserId) : undefined;
      return {
        id: sp.id,
        title: s?.title ?? 'Completed Peer Session',
        topic: s?.topic ?? 'General',
        hostName: host?.name ?? 'Peer Host',
        completedAt: sp.completedAt
          ? formatRelativeTime(sp.completedAt)
          : 'Recently',
        personalNotes: sp.personalNotes || '',
        ratingGiven: sp.ratingGiven ?? undefined,
      };
    });

  const isAdmin = currentUserRow.role === 'admin';
  const hydratedMasterclasses = allMasterclasses
    .filter((mc) => isAdmin || mc.approvalStatus !== 'rejected' || mc.hostUserId === currentUserId)
    .map((mc) => {
      const host = profileMap.get(mc.hostUserId);
      return {
        id: mc.id,
        title: mc.title,
        description: mc.description,
        coverImage: mc.coverImage,
        topic: mc.topic,
        skillLevel: mc.skillLevel as MasterclassItem['skillLevel'],
        learningOutcomes: mc.learningOutcomes,
        date: mc.date,
        time: mc.time,
        durationMinutes: mc.durationMinutes,
        maxSeats: mc.maxSeats,
        seatsReserved: mc.seatsReserved,
        priceUsd: mc.priceUsd,
        resources: mc.resources,
        cancellationPolicy: mc.cancellationPolicy,
        refundWindowHours: mc.refundWindowHours,
        hostPeerId: mc.hostUserId,
        hostName: host?.name ?? 'Peer Host',
        hostPhotoUrl: host?.photoUrl ?? '',
        hostRating: getAvgRating(mc.hostUserId),
        approvalStatus: (mc.approvalStatus as 'approved' | 'pending' | 'rejected') || 'approved',
      };
    });

  const masterclassBookings: MasterclassBooking[] = myBookings
    .filter((b) => b.kind === 'masterclass' && b.guestUserId === currentUserId)
    .map((b) => ({
      id: b.id,
      masterclassId: b.targetId,
      title: b.title,
      hostName: profileMap.get(b.hostUserId)?.name ?? 'Peer Host',
      date: b.date,
      time: b.time,
      priceUsd: b.priceUsd,
      transactionId: b.paymentRef,
      status: b.status === 'cancelled' ? 'cancelled' : 'confirmed',
      refundedUsd: b.refundedUsd ?? undefined,
      bookedAt: formatRelativeTime(b.createdAt),
    }));

  const privateOffers: PrivateSessionOffer[] = allProfiles
    .filter((p) => p.userId !== currentUserId && p.privateOfferConfig?.enabled)
    .map((p) => ({
      id: `priv-${p.userId}`,
      peerId: p.userId,
      peerName: p.name,
      peerPhotoUrl: p.photoUrl,
      topic: p.privateOfferConfig.topic,
      bio: p.bio || `1-on-1 peer session hosted by ${p.name}.`,
      availability: p.privateOfferConfig.availability || p.availability,
      durationMinutes: p.privateOfferConfig.durationMinutes,
      priceUsd: p.privateOfferConfig.priceUsd,
      rating: getAvgRating(p.userId),
    }));

  const privateBookings: PrivateBooking[] = myBookings
    .filter((b) => b.kind === 'private')
    .map((b) => ({
      id: b.id,
      offerId: b.targetId,
      hostPeerId: b.hostUserId,
      hostName: profileMap.get(b.hostUserId)?.name ?? 'Peer Host',
      hostPhotoUrl: profileMap.get(b.hostUserId)?.photoUrl ?? '',
      guestPeerId: b.guestUserId,
      guestName: profileMap.get(b.guestUserId)?.name ?? 'Peer',
      topic: b.topic,
      date: b.date,
      time: b.time,
      durationMinutes: b.durationMinutes,
      priceUsd: b.priceUsd,
      status: b.status as PrivateBooking['status'],
      paymentRef: b.paymentRef,
      notes: b.notes,
    }));

  const hydratedStudyRooms: StudyRoom[] = allStudyRooms.map((room) => {
    const members = allStudyRoomMembers.filter(
      (m) => m.roomId === room.id && m.status === 'member'
    );
    const pending = allStudyRoomMembers.filter(
      (m) => m.roomId === room.id && m.status === 'pending'
    );
    const chat = studyRoomMessages
      .filter((m) => m.channelId === room.id)
      .map((m) => ({
        id: m.id,
        authorName: m.senderName,
        body: m.body,
        timestamp: formatClock(m.createdAt),
      }));

    return {
      id: room.id,
      title: room.title,
      topic: room.topic,
      description: room.description,
      hostPeerId: room.hostUserId,
      hostName: profileMap.get(room.hostUserId)?.name ?? 'Peer Host',
      maxParticipants: room.maxParticipants,
      accessType: room.accessType as StudyRoom['accessType'],
      groupId: metaGroupMap.get(room.id) ?? null,
      participants: members.map((m) => {
        const prof = profileMap.get(m.userId);
        return {
          id: m.userId,
          name: prof?.name ?? 'Peer',
          photoUrl: prof?.photoUrl ?? '',
        };
      }),
      pendingRequests: pending.map((m) => ({
        id: m.userId,
        name: profileMap.get(m.userId)?.name ?? 'Peer',
      })),
      chat,
    };
  });

  const hydratedPosts = allPosts.map((post) => {
    const postComments = allComments.filter(
      (c) => c.postId === post.id && !c.parentCommentId
    );
    const author = profileMap.get(post.authorUserId);
    return {
      id: post.id,
      authorPeerId: post.authorUserId,
      authorName: author?.name ?? 'Peer',
      authorPhotoUrl: author?.photoUrl ?? '',
      category: post.category as CommunityCategory,
      kind: post.kind as CommunityPost['kind'],
      title: post.title,
      body: post.body,
      resourceLabel: post.resourceLabel ?? undefined,
      attachmentUrl: post.attachmentUrl ?? undefined,
      createdAt: formatRelativeTime(post.createdAt),
      likesCount: post.likesCount,
      likedByMe: post.likedByUserIds.includes(currentUserId),
      removedByMod: post.removedByMod,
      comments: postComments.map((c) => ({
        id: c.id,
        authorName: c.authorName,
        body: c.body,
        createdAt: formatRelativeTime(c.createdAt),
        replies: allComments
          .filter((r) => r.parentCommentId === c.id)
          .map((r) => ({
            id: r.id,
            authorName: r.authorName,
            body: r.body,
            createdAt: formatRelativeTime(r.createdAt),
          })),
      })),
    };
  });

  const directMessages: DirectMessageItem[] = myDms
    .filter((m) => m.channelType === 'dm')
    .map((m) => ({
      id: m.id,
      channelId: m.channelId,
      senderId: m.senderUserId,
      recipientId: m.recipientUserId ?? '',
      senderName: m.senderName,
      senderPhotoUrl: m.senderPhotoUrl,
      body: m.body,
      attachmentUrl: m.attachmentUrl ?? undefined,
      readAt: m.readAt ? m.readAt.toISOString() : null,
      createdAt: m.createdAt.toISOString(),
      timeLabel: formatRelativeTime(m.createdAt),
    }));

  const richNotifications: RichNotification[] = myNotifications.map((n) => ({
    id: n.id,
    category: n.category as RichNotificationCategory,
    title: n.title,
    text: n.text,
    timestamp: formatRelativeTime(n.createdAt),
    read: n.read,
  }));

  const hydratedReviews: PeerReview[] = allReviews.map((r) => ({
    id: r.id,
    targetPeerId: r.targetUserId,
    authorName: r.authorName,
    sessionTitle: r.sessionTitle,
    rating: r.rating,
    comment: r.comment,
    createdAt: formatRelativeTime(r.createdAt),
  }));

  const hydratedGoals: LearningGoal[] = myGoals.map((g) => ({
    id: g.id,
    title: g.title,
    skill: g.skill,
    targetSessions: g.targetSessions,
    completedSessions: g.completedSessions,
    notes: g.notes,
  }));

  const userTransactions = allPayments
    .filter(
      (p) =>
        p.hostUserId === currentUserId ||
        p.payerUserId === currentUserId ||
        isAdmin
    )
    .filter((p) => p.itemType === 'Masterclass' || p.itemType === 'Private 1-on-1')
    .map((p) => ({
      id: p.id,
      title: p.itemTitle,
      type: p.itemType as EarningTransaction['type'],
      peerName: p.peerName,
      grossUsd: p.grossUsd,
      commissionUsd: p.commissionUsd,
      netUsd: p.netUsd,
      status:
        p.status === 'refunded'
          ? ('refunded' as const)
          : p.status === 'pending'
          ? ('pending' as const)
          : ('completed' as const),
      monthLabel: p.monthLabel,
      date: p.date,
      receiptNumber: p.receiptNumber,
    }));

  // Admin-only datasets (never leaked to non-admin peers)
  let moderationReports: ModerationReport[] = [];
  let adminPeers: AdminPeerRecord[] = [];
  let auditLog: AdminAuditActionItem[] = [];
  let analyticsSummary: AnalyticsSummary | null = null;

  if (isAdmin) {
    const [allReports, allAudit, allAnalytics] = await Promise.all([
      db.select().from(reports).orderBy(desc(reports.createdAt)),
      db.select().from(adminActions).orderBy(desc(adminActions.createdAt)).limit(50),
      db.select().from(analyticsEvents),
    ]);

    moderationReports = allReports.map((r) => ({
      id: r.id,
      targetType: r.targetType as ModerationReport['targetType'],
      targetId: r.targetId,
      targetLabel: r.targetLabel,
      reason: r.reason,
      details: r.details,
      reporterName: r.reporterName,
      status: r.status as ModerationReport['status'],
      createdAt: formatRelativeTime(r.createdAt),
    }));

    adminPeers = allUsers.map((u) => {
      const p = profileMap.get(u.id);
      return {
        id: u.id,
        name: p?.name ?? u.email,
        email: u.email,
        photoUrl: p?.photoUrl ?? '',
        verified: Boolean(p?.verified),
        plan: (u.planTier as PlanTierId) || 'Free',
        sessionsHosted: p?.sessionsHosted ?? 0,
        sessionsJoined: p?.sessionsAttended ?? 0,
        status: (u.status as AdminPeerRecord['status']) || 'active',
      };
    });

    auditLog = allAudit.map((a) => ({
      id: a.id,
      adminEmail: a.adminEmail,
      actionType: a.actionType,
      targetType: a.targetType,
      targetId: a.targetId,
      details: a.details,
      createdAt: formatRelativeTime(a.createdAt),
    }));

    const byEvent: Record<string, number> = {};
    for (const ev of allAnalytics) {
      byEvent[ev.eventName] = (byEvent[ev.eventName] ?? 0) + 1;
    }
    const completedPaymentsUsd = allPayments
      .filter((p) => p.status === 'completed')
      .reduce((sum, p) => sum + p.grossUsd, 0);

    analyticsSummary = {
      totalEvents: allAnalytics.length,
      byEvent,
      activePeersCount: allUsers.length,
      totalSessionsCount: allSessions.length,
      totalMasterclassesCount: allMasterclasses.length,
      completedPaymentsUsd: Math.round(completedPaymentsUsd * 100) / 100,
    };
  }

  const hydratedProjects: PeerProject[] = allProjects.map((proj) => {
    const creator = profileMap.get(proj.creatorUserId);
    const projComments = allProjectComments
      .filter((c) => c.projectId === proj.id)
      .map((c) => ({
        id: c.id,
        projectId: c.projectId,
        authorPeerId: c.authorUserId,
        authorName: c.authorName,
        authorPhotoUrl: c.authorPhotoUrl,
        kind: (c.kind === 'feedback' ? 'feedback' : 'comment') as 'comment' | 'feedback',
        body: c.body,
        createdAt: formatRelativeTime(c.createdAt),
      }));
    return {
      id: proj.id,
      creatorPeerId: proj.creatorUserId,
      creatorName: creator?.name ?? 'Peer Builder',
      creatorPhotoUrl: creator?.photoUrl ?? '',
      title: proj.title,
      description: proj.description,
      skillsUsed: proj.skillsUsed ?? [],
      coverImage: proj.coverImage,
      screenshots: proj.screenshots ?? [],
      demoVideoUrl: proj.demoVideoUrl,
      githubUrl: proj.githubUrl,
      liveDemoUrl: proj.liveDemoUrl,
      status: (proj.status as ProjectStatus) || 'In progress',
      collaborators: proj.collaborators ?? [],
      learningJourney: proj.learningJourney,
      relatedSessionTitle: proj.relatedSessionTitle,
      featured: proj.featured,
      likesCount: proj.likesCount,
      likedByMe: (proj.likedByUserIds ?? []).includes(currentUserId),
      groupId: metaGroupMap.get(proj.id) ?? null,
      aiVerificationReport: metaReportMap.get(proj.id) ?? null,
      comments: projComments,
      createdAt: formatRelativeTime(proj.createdAt),
    };
  });

  const hydratedGroups: CommunityGroup[] = allCommunityGroups.map((grp) => {
    const creator = profileMap.get(grp.creatorUserId);
    const grpMemberRows = allGroupMembers.filter((m) => m.groupId === grp.id);
    const members = grpMemberRows
      .filter((m) => m.status === 'member')
      .map((m) => {
        const mp = profileMap.get(m.userId);
        return {
          userId: m.userId,
          name: mp?.name ?? 'Peer Member',
          photoUrl: mp?.photoUrl ?? '',
          role: (m.role as 'host' | 'admin' | 'moderator' | 'member') || 'member',
          status: 'member' as const,
        };
      });
    const pendingRequests = grpMemberRows
      .filter((m) => m.status === 'pending')
      .map((m) => {
        const mp = profileMap.get(m.userId);
        return {
          userId: m.userId,
          name: mp?.name ?? 'Peer Member',
          photoUrl: mp?.photoUrl ?? '',
          role: 'member' as const,
          status: 'pending' as const,
        };
      });
    const posts = allGroupPosts
      .filter((p) => p.groupId === grp.id)
      .map((p) => ({
        id: p.id,
        authorPeerId: p.authorUserId,
        authorName: p.authorName,
        authorPhotoUrl: p.authorPhotoUrl,
        body: p.body,
        pinned: p.pinned,
        createdAt: formatRelativeTime(p.createdAt),
      }));
    const chat = groupChatMessages
      .filter((m) => m.channelId === grp.id)
      .map((m) => ({
        id: m.id,
        senderPeerId: m.senderUserId,
        senderName: m.senderName,
        body: m.body,
        timestamp: formatClock(m.createdAt),
      }));

    const groupKind: 'normal' | 'institute' =
      metaGroupKindMap.get(grp.id) ??
      (grp.category === 'College' ? 'institute' : 'normal');

    const isGroupAdmin =
      grp.creatorUserId === currentUserId ||
      members.some(
        (m) =>
          m.userId === currentUserId &&
          (m.role === 'host' || m.role === 'admin')
      );

    let adminInsights: CommunityAdminInsights | null = null;
    if (groupKind === 'institute' && isGroupAdmin) {
      const grpEvents = allCreditEvents.filter((e) => e.groupId === grp.id);
      const grpProjects = allProjects.filter((p) => metaGroupMap.get(p.id) === grp.id);
      const grpSessions = allSessions.filter((s) => metaGroupMap.get(s.id) === grp.id);

      const rankings = members
        .map((m) => {
          const credit = creditsByUserGroup.get(m.userId)?.get(grp.id);
          return {
            rank: 0,
            userId: m.userId,
            name: m.name,
            photoUrl: m.photoUrl,
            role: m.role,
            totalPoints: credit?.totalPoints ?? 0,
            leadership: credit?.leadership ?? 0,
            technical: credit?.technical ?? 0,
            teaching: credit?.teaching ?? 0,
            projectsCount: grpProjects.filter((p) => p.creatorUserId === m.userId).length,
            sessionsHostedCount: grpSessions.filter((s) => s.hostUserId === m.userId).length,
          };
        })
        .sort((a, b) => b.totalPoints - a.totalPoints)
        .map((entry, idx) => ({ ...entry, rank: idx + 1 }));

      const recordings = allRecordings
        .filter((r) => r.groupId === grp.id)
        .map((r) => ({
          id: r.id,
          groupId: r.groupId,
          sessionId: r.sessionId ?? null,
          hostUserId: r.hostUserId,
          hostName: profileMap.get(r.hostUserId)?.name ?? 'Peer Host',
          title: r.title,
          recordingUrl: r.recordingUrl,
          durationSeconds: r.durationSeconds,
          reviewStatus: (r.reviewStatus as 'pending' | 'approved' | 'flagged') || 'pending',
          reviewNote: r.reviewNote,
          createdAt: formatRelativeTime(r.createdAt),
        }));

      const recentCreditEvents = grpEvents.slice(0, 20).map((e) => ({
        id: e.id,
        userId: e.userId,
        userName: profileMap.get(e.userId)?.name ?? 'Peer Member',
        category: (e.category as 'leadership' | 'technical' | 'teaching') || 'leadership',
        points: e.points,
        reason: e.reason,
        createdAt: formatRelativeTime(e.createdAt),
      }));

      adminInsights = {
        rankings,
        recordings,
        recentCreditEvents,
      };
    }

    return {
      id: grp.id,
      creatorPeerId: grp.creatorUserId,
      creatorName: creator?.name ?? 'Peer Host',
      name: grp.name,
      category: (grp.category as GroupCategory) || 'Skills',
      groupKind,
      description: grp.description,
      accessType: grp.accessType === 'Private' ? 'Private' : 'Public',
      locationOrCollege: grp.locationOrCollege,
      pinnedResources: grp.pinnedResources ?? [],
      members,
      pendingRequests,
      posts,
      chat,
      adminInsights,
      createdAt: formatRelativeTime(grp.createdAt),
    };
  });

  return {
    user: {
      ...meBase,
      role: isAdmin ? 'admin' : 'peer',
      emailVerified: currentUserRow.emailVerified,
      privacySettings: currentUserRow.privacySettings,
    },
    peers,
    sessions: hydratedSessions,
    joinedSessionIds,
    requestedSessionIds,
    followedPeerIds: myRelationships
      .filter((r) => r.relationType === 'follow')
      .map((r) => r.targetUserId),
    connectedPeerIds: myRelationships
      .filter((r) => r.relationType === 'connect')
      .map((r) => r.targetUserId),
    blockedPeerIds: myRelationships
      .filter((r) => r.relationType === 'block')
      .map((r) => r.targetUserId),
    mutedPeerIds: myRelationships
      .filter((r) => r.relationType === 'mute')
      .map((r) => r.targetUserId),
    planTier: (currentUserRow.planTier as PlanTierId) || 'Free',
    masterclasses: hydratedMasterclasses,
    masterclassBookings,
    privateOffers,
    privateBookings,
    myPrivateOffer: currentProfileRow.privateOfferConfig,
    studyRooms: hydratedStudyRooms,
    projects: hydratedProjects,
    communityGroups: hydratedGroups,
    communityPosts: hydratedPosts,
    followedTopics: currentProfileRow.followedTopics as CommunityCategory[],
    directMessages,
    richNotifications,
    reviews: hydratedReviews,
    learningGoals: hydratedGoals,
    completedSessions,
    streakDays: currentProfileRow.streakDays,
    transactions: userTransactions,
    moderationReports,
    adminPeers,
    adminActions: auditLog,
    analyticsSummary,
  };
}
