import { count, eq } from 'drizzle-orm';
import { db, pool } from './index.ts';
import {
  badges,
  comments,
  communityGroups,
  communityPosts,
  groupMembers,
  groupPosts,
  learningGoals,
  masterclasses,
  messages,
  notifications,
  payments,
  peerProfiles,
  projectComments,
  projects,
  reports,
  reviews,
  sessions,
  skills,
  studyRoomMembers,
  studyRooms,
  users,
} from './schema.ts';
import { SEED_PEERS, SEED_SESSIONS } from '../utils/phase2.ts';
import {
  SEED_COMMUNITY_POSTS,
  SEED_LEARNING_GOALS,
  SEED_MASTERCLASSES,
  SEED_MODERATION_REPORTS,
  SEED_REVIEWS,
  SEED_STUDY_ROOMS,
  SEED_TRANSACTIONS,
} from '../utils/phase3.ts';
import {
  RIYA_SEED_PEER,
  SEED_COMMUNITY_GROUPS,
  SEED_PROJECTS,
} from '../utils/matching.ts';

let seedPromise: Promise<void> | null = null;

/**
 * Idempotently seeds the community directory (founding peers, sessions,
 * masterclasses, study rooms, discussions, reviews, and sample reports) on
 * first request when the database is empty.
 */
export async function ensureDatabaseSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function ensureCommunitySchemaMigrated(): Promise<void> {
  try {
    await pool.query(`
      ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "group_id" text;
      ALTER TABLE "study_rooms" ADD COLUMN IF NOT EXISTS "group_id" text;
      ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "group_id" text;
      ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "ai_verification_report" jsonb DEFAULT NULL;
    `);
  } catch {
    // Non-owner app user cannot ALTER tables; schema is pushed by SQL_ADMIN_USER
  }
}

async function runSeed(): Promise<void> {
  await ensureCommunitySchemaMigrated();
  const existing = await db
    .select({ value: count() })
    .from(users)
    .where(eq(users.id, 'peer-arjun'));

  if ((existing[0]?.value ?? 0) > 0) {
    await ensureExtendedCatalogSeeded();
    return;
  }

  // 1. Seed founding community peers
  for (const peer of SEED_PEERS) {
    const planTier =
      peer.id === 'peer-arjun'
        ? 'Pro'
        : peer.id === 'peer-maya' || peer.id === 'peer-sofia'
        ? 'Plus'
        : 'Free';

    await db
      .insert(users)
      .values({
        id: peer.id,
        email: peer.email,
        emailVerified: true,
        role: 'peer',
        status: 'active',
        planTier,
      })
      .onConflictDoNothing();

    const privateOfferMap: Record<
      string,
      { topic: string; availability: string; durationMinutes: number; priceUsd: number }
    > = {
      'peer-arjun': {
        topic: 'React & TypeScript Code Review',
        availability: 'Tue/Thu 18:00–21:00 · Sat 09:00–12:00 PST',
        durationMinutes: 45,
        priceUsd: 38,
      },
      'peer-maya': {
        topic: 'Portfolio & UI Critique 1-on-1',
        availability: 'Mon/Wed 17:00–20:00 · Sun 13:00–16:00 PST',
        durationMinutes: 60,
        priceUsd: 45,
      },
      'peer-sofia': {
        topic: 'Conversational Spanish & Speaking Fluency',
        availability: 'Weekdays 12:00–16:00 · Sat 10:00–14:00',
        durationMinutes: 45,
        priceUsd: 26,
      },
      'peer-daniel': {
        topic: 'SQL & Distributed Systems 1-on-1',
        availability: 'Mon/Wed 18:00–20:00 · Sat 11:00–14:00',
        durationMinutes: 60,
        priceUsd: 40,
      },
    };

    await db
      .insert(peerProfiles)
      .values({
        userId: peer.id,
        name: peer.name,
        photoUrl: peer.photoUrl,
        bio: peer.bio,
        participationFocus: peer.participationFocus,
        skillLevel: peer.skillLevel,
        experience: peer.experience,
        languages: [...peer.languages],
        availability: peer.availability,
        modePreference: peer.modePreference,
        sessionsHosted: peer.sessionsHosted,
        sessionsAttended: peer.sessionsAttended,
        streakDays: 8,
        verified: peer.id === 'peer-arjun' || peer.id === 'peer-maya',
        onboardingCompleted: true,
        privateOfferConfig: {
          enabled: true,
          ...(privateOfferMap[peer.id] ?? {
            topic: 'Peer 1-on-1 Session',
            availability: peer.availability,
            durationMinutes: 45,
            priceUsd: 35,
          }),
        },
      })
      .onConflictDoNothing();

    for (let i = 0; i < peer.skillsToLearn.length; i++) {
      await db
        .insert(skills)
        .values({
          id: `skill-${peer.id}-learn-${i}`,
          userId: peer.id,
          name: peer.skillsToLearn[i],
          kind: 'learn',
        })
        .onConflictDoNothing();
    }

    for (let i = 0; i < peer.skillsToShare.length; i++) {
      await db
        .insert(skills)
        .values({
          id: `skill-${peer.id}-share-${i}`,
          userId: peer.id,
          name: peer.skillsToShare[i],
          kind: 'share',
        })
        .onConflictDoNothing();
    }

    for (let i = 0; i < peer.badges.length; i++) {
      await db
        .insert(badges)
        .values({
          id: `badge-${peer.id}-${i}`,
          userId: peer.id,
          badgeName: peer.badges[i],
        })
        .onConflictDoNothing();
    }
  }

  // 2. Seed live sessions
  for (const s of SEED_SESSIONS) {
    await db
      .insert(sessions)
      .values({
        id: s.id,
        hostUserId: s.hostPeerId,
        title: s.title,
        description: s.description,
        topic: s.topic,
        date: s.date,
        dateLabel: s.dateLabel,
        dateBucket: s.dateBucket,
        time: s.time,
        durationMinutes: s.durationMinutes,
        skillLevel: s.skillLevel,
        language: s.language,
        maxParticipants: s.maxParticipants,
        participantsCount: s.participantsCount,
        mode: s.mode,
        locationDetail: s.locationDetail,
        accessType: s.accessType,
        priceType: s.priceType,
        priceLabel: s.priceLabel,
        isLiveNow: Boolean(s.isLiveNow),
        status: s.isLiveNow ? 'live' : 'scheduled',
      })
      .onConflictDoNothing();
  }

  // 3. Seed paid masterclasses
  for (const mc of SEED_MASTERCLASSES) {
    await db
      .insert(masterclasses)
      .values({
        id: mc.id,
        hostUserId: mc.hostPeerId,
        title: mc.title,
        description: mc.description,
        coverImage: mc.coverImage,
        topic: mc.topic,
        skillLevel: mc.skillLevel,
        learningOutcomes: [...mc.learningOutcomes],
        date: mc.date,
        time: mc.time,
        durationMinutes: mc.durationMinutes,
        maxSeats: mc.maxSeats,
        seatsReserved: mc.seatsReserved,
        priceUsd: mc.priceUsd,
        resources: [...mc.resources],
        cancellationPolicy: mc.cancellationPolicy,
        refundWindowHours: mc.refundWindowHours,
        approvalStatus: 'approved',
      })
      .onConflictDoNothing();
  }

  // 4. Seed study rooms & initial members/chat
  for (const room of SEED_STUDY_ROOMS) {
    await db
      .insert(studyRooms)
      .values({
        id: room.id,
        hostUserId: room.hostPeerId,
        title: room.title,
        topic: room.topic,
        description: room.description,
        maxParticipants: room.maxParticipants,
        accessType: room.accessType,
      })
      .onConflictDoNothing();

    for (const member of room.participants) {
      await db
        .insert(studyRoomMembers)
        .values({
          id: `srm-${room.id}-${member.id}`,
          roomId: room.id,
          userId: member.id,
          status: 'member',
        })
        .onConflictDoNothing();
    }

    for (const msg of room.chat) {
      const sender =
        SEED_PEERS.find((p) => p.name === msg.authorName) ?? SEED_PEERS[0];
      await db
        .insert(messages)
        .values({
          id: `seed-${msg.id}`,
          channelType: 'study-room',
          channelId: room.id,
          senderUserId: sender.id,
          senderName: msg.authorName,
          senderPhotoUrl: sender.photoUrl,
          body: msg.body,
        })
        .onConflictDoNothing();
    }
  }

  // 5. Seed community posts & nested comments
  for (const post of SEED_COMMUNITY_POSTS) {
    await db
      .insert(communityPosts)
      .values({
        id: post.id,
        authorUserId: post.authorPeerId,
        category: post.category,
        kind: post.kind,
        title: post.title,
        body: post.body,
        resourceLabel: post.resourceLabel ?? null,
        likesCount: post.likesCount,
        likedByUserIds: [],
        removedByMod: false,
      })
      .onConflictDoNothing();

    for (const c of post.comments) {
      const commenter =
        SEED_PEERS.find((p) => p.name === c.authorName) ?? SEED_PEERS[1];
      await db
        .insert(comments)
        .values({
          id: c.id,
          postId: post.id,
          parentCommentId: null,
          authorUserId: commenter.id,
          authorName: c.authorName,
          body: c.body,
        })
        .onConflictDoNothing();

      for (const r of c.replies) {
        const replier =
          SEED_PEERS.find((p) => p.name === r.authorName) ?? SEED_PEERS[0];
        await db
          .insert(comments)
          .values({
            id: r.id,
            postId: post.id,
            parentCommentId: c.id,
            authorUserId: replier.id,
            authorName: r.authorName,
            body: r.body,
          })
          .onConflictDoNothing();
      }
    }
  }

  // 6. Seed reviews
  for (const rev of SEED_REVIEWS) {
    const author =
      SEED_PEERS.find((p) => p.name === rev.authorName) ?? SEED_PEERS[1];
    await db
      .insert(reviews)
      .values({
        id: rev.id,
        targetUserId: rev.targetPeerId,
        authorUserId: author.id,
        authorName: rev.authorName,
        sessionTitle: rev.sessionTitle,
        rating: rev.rating,
        comment: rev.comment,
      })
      .onConflictDoNothing();
  }

  // 7. Seed moderation reports
  for (const rep of SEED_MODERATION_REPORTS) {
    const reporter =
      SEED_PEERS.find((p) => p.name === rep.reporterName) ?? SEED_PEERS[3];
    await db
      .insert(reports)
      .values({
        id: rep.id,
        targetType: rep.targetType,
        targetId: rep.targetId,
        targetLabel: rep.targetLabel,
        reporterUserId: reporter.id,
        reporterName: rep.reporterName,
        reason: rep.reason,
        details: rep.details,
        status: rep.status,
      })
      .onConflictDoNothing();
  }

  // 8. Seed initial learning goals & welcome notifications helper stays per-user on signup
  // Seed sample earnings history for founding host Arjun
  for (const tx of SEED_TRANSACTIONS.slice(0, 2)) {
    await db
      .insert(payments)
      .values({
        id: `seed-${tx.id}`,
        payerUserId: 'peer-daniel',
        hostUserId: 'peer-arjun',
        itemType: tx.type,
        itemTitle: tx.title,
        peerName: tx.peerName,
        grossUsd: tx.grossUsd,
        commissionUsd: tx.commissionUsd,
        netUsd: tx.netUsd,
        status: tx.status,
        receiptNumber: `PG-RC-${tx.id.toUpperCase()}`,
        monthLabel: tx.monthLabel,
        date: tx.date,
      })
      .onConflictDoNothing();
  }

  await ensureExtendedCatalogSeeded();
}

async function ensureExtendedCatalogSeeded(): Promise<void> {
  // 1. Ensure Riya Kapoor (reciprocal matching peer) exists
  const existingRiya = await db
    .select({ value: count() })
    .from(users)
    .where(eq(users.id, RIYA_SEED_PEER.id));

  if ((existingRiya[0]?.value ?? 0) === 0) {
    await db
      .insert(users)
      .values({
        id: RIYA_SEED_PEER.id,
        email: RIYA_SEED_PEER.email,
        emailVerified: true,
        role: 'peer',
        status: 'active',
        planTier: 'Plus',
      })
      .onConflictDoNothing();

    await db
      .insert(peerProfiles)
      .values({
        userId: RIYA_SEED_PEER.id,
        name: RIYA_SEED_PEER.name,
        photoUrl: RIYA_SEED_PEER.photoUrl,
        bio: RIYA_SEED_PEER.bio,
        participationFocus: RIYA_SEED_PEER.participationFocus,
        skillLevel: RIYA_SEED_PEER.skillLevel,
        experience: RIYA_SEED_PEER.experience,
        languages: [...RIYA_SEED_PEER.languages],
        availability: RIYA_SEED_PEER.availability,
        modePreference: RIYA_SEED_PEER.modePreference,
        locationTimezone: RIYA_SEED_PEER.locationTimezone ?? 'Bengaluru · PST/IST overlap',
        learningPreferences:
          RIYA_SEED_PEER.learningPreferences ?? 'Live Figma-to-code pairing',
        interests: [...(RIYA_SEED_PEER.interests ?? [])],
        projectInterests: [...(RIYA_SEED_PEER.projectInterests ?? [])],
        sessionsHosted: RIYA_SEED_PEER.sessionsHosted,
        sessionsAttended: RIYA_SEED_PEER.sessionsAttended,
        streakDays: 11,
        verified: true,
        onboardingCompleted: true,
        privateOfferConfig: {
          enabled: true,
          topic: 'Design Systems & UI Critique 1-on-1',
          availability: 'Weekdays 18:00–21:00 · Sat 10:00–14:00 PST',
          durationMinutes: 45,
          priceUsd: 36,
        },
      })
      .onConflictDoNothing();

    for (let i = 0; i < RIYA_SEED_PEER.skillsToLearn.length; i++) {
      await db
        .insert(skills)
        .values({
          id: `skill-${RIYA_SEED_PEER.id}-learn-${i}`,
          userId: RIYA_SEED_PEER.id,
          name: RIYA_SEED_PEER.skillsToLearn[i],
          kind: 'learn',
        })
        .onConflictDoNothing();
    }
    for (let i = 0; i < RIYA_SEED_PEER.skillsToShare.length; i++) {
      await db
        .insert(skills)
        .values({
          id: `skill-${RIYA_SEED_PEER.id}-share-${i}`,
          userId: RIYA_SEED_PEER.id,
          name: RIYA_SEED_PEER.skillsToShare[i],
          kind: 'share',
        })
        .onConflictDoNothing();
    }
    for (let i = 0; i < RIYA_SEED_PEER.badges.length; i++) {
      await db
        .insert(badges)
        .values({
          id: `badge-${RIYA_SEED_PEER.id}-${i}`,
          userId: RIYA_SEED_PEER.id,
          badgeName: RIYA_SEED_PEER.badges[i],
        })
        .onConflictDoNothing();
    }
  }

  // Enrich founding peers with matching interests if empty
  const foundingMeta: Record<
    string,
    { locationTimezone: string; interests: string[]; projectInterests: string[] }
  > = {
    'peer-arjun': {
      locationTimezone: 'San Francisco · PST',
      interests: ['Frontend Craft', 'TypeScript', 'Open Source'],
      projectInterests: ['Developer Tools', 'Real-time Web Apps'],
    },
    'peer-maya': {
      locationTimezone: 'Seattle · PST',
      interests: ['Design Systems', 'Typography', 'Accessibility'],
      projectInterests: ['Component Libraries', 'Learning Tools'],
    },
    'peer-sofia': {
      locationTimezone: 'Madrid · CET / EST overlap',
      interests: ['Languages', 'Public Speaking', 'Storytelling'],
      projectInterests: ['Language Exchange', 'Podcasting'],
    },
    'peer-daniel': {
      locationTimezone: 'London · GMT / EST overlap',
      interests: ['System Design', 'PostgreSQL', 'Distributed Systems'],
      projectInterests: ['API Architecture', 'Database Internals'],
    },
  };
  for (const [uid, meta] of Object.entries(foundingMeta)) {
    await db
      .update(peerProfiles)
      .set({
        locationTimezone: meta.locationTimezone,
        interests: meta.interests,
        projectInterests: meta.projectInterests,
      })
      .where(eq(peerProfiles.userId, uid));
  }

  // 2. Ensure Project Showcase items exist
  const existingProjects = await db.select({ value: count() }).from(projects);
  if ((existingProjects[0]?.value ?? 0) === 0) {
    for (const p of SEED_PROJECTS) {
      await db
        .insert(projects)
        .values({
          id: p.id,
          creatorUserId: p.creatorPeerId,
          title: p.title,
          description: p.description,
          skillsUsed: [...p.skillsUsed],
          coverImage: p.coverImage,
          screenshots: [...p.screenshots],
          demoVideoUrl: p.demoVideoUrl,
          githubUrl: p.githubUrl,
          liveDemoUrl: p.liveDemoUrl,
          status: p.status,
          collaborators: [...p.collaborators],
          learningJourney: p.learningJourney,
          relatedSessionTitle: p.relatedSessionTitle,
          featured: p.featured,
          likesCount: p.likesCount,
          likedByUserIds: [],
        })
        .onConflictDoNothing();

      for (const c of p.comments) {
        await db
          .insert(projectComments)
          .values({
            id: c.id,
            projectId: p.id,
            authorUserId: c.authorPeerId,
            authorName: c.authorName,
            authorPhotoUrl: c.authorPhotoUrl,
            kind: c.kind,
            body: c.body,
          })
          .onConflictDoNothing();
      }
    }
  }

  // 3. Ensure Community Groups exist
  const existingGroups = await db.select({ value: count() }).from(communityGroups);
  if ((existingGroups[0]?.value ?? 0) === 0) {
    for (const g of SEED_COMMUNITY_GROUPS) {
      await db
        .insert(communityGroups)
        .values({
          id: g.id,
          creatorUserId: g.creatorPeerId,
          name: g.name,
          category: g.category,
          description: g.description,
          accessType: g.accessType,
          locationOrCollege: g.locationOrCollege,
          pinnedResources: [...g.pinnedResources],
        })
        .onConflictDoNothing();

      for (const m of [...g.members, ...g.pendingRequests]) {
        await db
          .insert(groupMembers)
          .values({
            id: `gm-${g.id}-${m.userId}`,
            groupId: g.id,
            userId: m.userId,
            role: m.role,
            status: m.status,
          })
          .onConflictDoNothing();
      }

      for (const post of g.posts) {
        await db
          .insert(groupPosts)
          .values({
            id: post.id,
            groupId: g.id,
            authorUserId: post.authorPeerId,
            authorName: post.authorName,
            authorPhotoUrl: post.authorPhotoUrl,
            body: post.body,
            pinned: post.pinned,
          })
          .onConflictDoNothing();
      }

      for (const chatMsg of g.chat) {
        await db
          .insert(messages)
          .values({
            id: `seed-${chatMsg.id}`,
            channelType: 'group',
            channelId: g.id,
            senderUserId: chatMsg.senderPeerId,
            senderName: chatMsg.senderName,
            body: chatMsg.body,
          })
          .onConflictDoNothing();
      }
    }
  }
}

/**
 * Seeds starter goals, welcome DM, and starter notifications for a newly created peer account.
 */
export async function seedStarterExperienceForUser(
  userId: string
): Promise<void> {
  for (let i = 0; i < SEED_LEARNING_GOALS.length; i++) {
    const g = SEED_LEARNING_GOALS[i];
    await db
      .insert(learningGoals)
      .values({
        id: `goal-${userId}-${i + 1}`,
        userId,
        title: g.title,
        skill: g.skill,
        targetSessions: g.targetSessions,
        completedSessions: g.completedSessions,
        notes: g.notes,
      })
      .onConflictDoNothing();
  }

  await db
    .insert(notifications)
    .values([
      {
        id: `notif-${userId}-welcome`,
        userId,
        category: 'session-reminder',
        title: 'Welcome to PeerGroup',
        text: 'JavaScript for Beginners hosted by Arjun Mehta is live now in Room #14.',
        read: false,
      },
      {
        id: `notif-${userId}-dm`,
        userId,
        category: 'new-message',
        title: 'New message from Arjun Mehta',
        text: 'Welcome to the circle! Bring any question to tonight’s JavaScript room.',
        read: false,
      },
    ])
    .onConflictDoNothing();

  const dmChannel = ['peer-arjun', userId].sort().join('__');
  await db
    .insert(messages)
    .values({
      id: `dm-welcome-${userId}`,
      channelType: 'dm',
      channelId: dmChannel,
      senderUserId: 'peer-arjun',
      recipientUserId: userId,
      senderName: 'Arjun Mehta',
      senderPhotoUrl: '/src/assets/images/peer_arjun_mehta_1796937481174.jpg',
      body: 'Welcome to PeerGroup! Feel free to drop into tonight’s JavaScript room or message me anytime to swap notes.',
    })
    .onConflictDoNothing();
}
