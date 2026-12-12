import {
  boolean,
  customType,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

// 1. Users (Accounts, auth state, roles, plan tier, privacy settings)
export const users = pgTable('users', {
  id: text('id').primaryKey(),
  firebaseUid: text('firebase_uid').unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  emailVerified: boolean('email_verified').notNull().default(false),
  verificationToken: text('verification_token'),
  resetToken: text('reset_token'),
  resetTokenExpiresAt: timestamp('reset_token_expires_at'),
  role: text('role').notNull().default('peer'), // 'peer' | 'admin'
  status: text('status').notNull().default('active'), // 'active' | 'flagged' | 'blocked'
  planTier: text('plan_tier').notNull().default('Free'), // 'Free' | 'Plus' | 'Pro'
  privacySettings: jsonb('privacy_settings')
    .$type<{
      publicProfile: boolean;
      allowDirectMessages: boolean;
      emailReminders: boolean;
      showOnlineStatus: boolean;
    }>()
    .notNull()
    .default({
      publicProfile: true,
      allowDirectMessages: true,
      emailReminders: true,
      showOnlineStatus: true,
    }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

// 2. Peer Profiles (Unified flexible Peer identity)
export const peerProfiles = pgTable('peer_profiles', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  photoUrl: text('photo_url').notNull().default(''),
  bio: text('bio').notNull().default(''),
  participationFocus: text('participation_focus').notNull().default('both'), // 'learn' | 'share' | 'both'
  skillLevel: text('skill_level').notNull().default('Beginner'),
  experience: text('experience').notNull().default('New to PeerGroup community'),
  languages: jsonb('languages').$type<string[]>().notNull().default(['English']),
  availability: text('availability').notNull().default(''),
  modePreference: text('mode_preference').notNull().default('Online'),
  locationTimezone: text('location_timezone').notNull().default('Remote · Global'),
  college: text('college').notNull().default(''),
  linkedinUrl: text('linkedin_url').notNull().default(''),
  githubUrl: text('github_url').notNull().default(''),
  certificates: jsonb('certificates')
    .$type<
      Array<{
        id: string;
        title: string;
        issuer: string;
        issuedDate: string;
        credentialUrl?: string;
        fileUrl: string;
        fileName: string;
        mimeType: string;
      }>
    >()
    .notNull()
    .default([]),
  learningPreferences: text('learning_preferences')
    .notNull()
    .default('Live peer circles & hands-on collaboration'),
  interests: jsonb('interests').$type<string[]>().notNull().default([]),
  projectInterests: jsonb('project_interests').$type<string[]>().notNull().default([]),
  sessionsHosted: integer('sessions_hosted').notNull().default(0),
  sessionsAttended: integer('sessions_attended').notNull().default(0),
  streakDays: integer('streak_days').notNull().default(1),
  verified: boolean('verified').notNull().default(false),
  onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
  followedTopics: jsonb('followed_topics')
    .$type<string[]>()
    .notNull()
    .default(['Programming', 'Design']),
  privateOfferConfig: jsonb('private_offer_config')
    .$type<{
      enabled: boolean;
      topic: string;
      availability: string;
      durationMinutes: number;
      priceUsd: number;
    }>()
    .notNull()
    .default({
      enabled: true,
      topic: 'JavaScript & TypeScript Architecture 1-on-1',
      availability: 'Tue & Thu 18:00–20:30 · Sun mornings',
      durationMinutes: 45,
      priceUsd: 35,
    }),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

// 3. Skills (Skills to learn & Skills to share)
export const skills = pgTable('skills', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  kind: text('kind').notNull(), // 'learn' | 'share'
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// 4. Sessions (Live peer learning sessions)
export const sessions = pgTable('sessions', {
  id: text('id').primaryKey(),
  hostUserId: text('host_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description').notNull(),
  topic: text('topic').notNull(),
  date: text('date').notNull(),
  dateLabel: text('date_label').notNull().default('Upcoming'),
  dateBucket: text('date_bucket').notNull().default('upcoming'),
  time: text('time').notNull(),
  durationMinutes: integer('duration_minutes').notNull().default(60),
  skillLevel: text('skill_level').notNull().default('Intermediate'),
  language: text('language').notNull().default('English'),
  maxParticipants: integer('max_participants').notNull().default(16),
  participantsCount: integer('participants_count').notNull().default(1),
  mode: text('mode').notNull().default('Online'),
  locationDetail: text('location_detail').notNull().default('Live PeerGroup Room'),
  accessType: text('access_type').notNull().default('Public'),
  priceType: text('price_type').notNull().default('Free'),
  priceLabel: text('price_label').notNull().default('Free'),
  isLiveNow: boolean('is_live_now').notNull().default(false),
  status: text('status').notNull().default('scheduled'), // 'scheduled' | 'live' | 'completed' | 'cancelled'
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// 5. Session Participants (Joins, requests, completions, personal notes)
export const sessionParticipants = pgTable(
  'session_participants',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('joined'), // 'joined' | 'requested' | 'completed'
    personalNotes: text('personal_notes').notNull().default(''),
    ratingGiven: integer('rating_given'),
    joinedAt: timestamp('joined_at').notNull().defaultNow(),
    completedAt: timestamp('completed_at'),
  },
  (table) => [
    uniqueIndex('session_participants_session_user_idx').on(
      table.sessionId,
      table.userId
    ),
  ]
);

// 6. Masterclasses (Structured paid peer workshops)
export const masterclasses = pgTable('masterclasses', {
  id: text('id').primaryKey(),
  hostUserId: text('host_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description').notNull(),
  coverImage: text('cover_image').notNull(),
  topic: text('topic').notNull(),
  skillLevel: text('skill_level').notNull().default('Intermediate'),
  learningOutcomes: jsonb('learning_outcomes').$type<string[]>().notNull().default([]),
  date: text('date').notNull(),
  time: text('time').notNull(),
  durationMinutes: integer('duration_minutes').notNull().default(90),
  maxSeats: integer('max_seats').notNull().default(24),
  seatsReserved: integer('seats_reserved').notNull().default(0),
  priceUsd: doublePrecision('price_usd').notNull(),
  resources: jsonb('resources').$type<string[]>().notNull().default([]),
  cancellationPolicy: text('cancellation_policy').notNull(),
  refundWindowHours: integer('refund_window_hours').notNull().default(24),
  approvalStatus: text('approval_status').notNull().default('approved'), // 'approved' | 'pending' | 'rejected'
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// 7. Bookings (Masterclass & Private 1-on-1 bookings)
export const bookings = pgTable('bookings', {
  id: text('id').primaryKey(),
  kind: text('kind').notNull(), // 'masterclass' | 'private'
  targetId: text('target_id').notNull(), // masterclassId or offerId
  hostUserId: text('host_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  guestUserId: text('guest_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  topic: text('topic').notNull(),
  date: text('date').notNull(),
  time: text('time').notNull(),
  durationMinutes: integer('duration_minutes').notNull().default(60),
  priceUsd: doublePrecision('price_usd').notNull(),
  status: text('status').notNull().default('confirmed'), // 'pending' | 'confirmed' | 'cancelled'
  refundedUsd: doublePrecision('refunded_usd'),
  notes: text('notes').notNull().default(''),
  paymentRef: text('payment_ref').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// 8. Payments (Stripe Checkout / webhooks / commission / refunds / receipts)
export const payments = pgTable('payments', {
  id: text('id').primaryKey(),
  payerUserId: text('payer_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  hostUserId: text('host_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  bookingId: text('booking_id'),
  stripeSessionId: text('stripe_session_id'),
  stripePaymentIntentId: text('stripe_payment_intent_id'),
  itemType: text('item_type').notNull(), // 'Masterclass' | 'Private 1-on-1' | 'Subscription'
  itemTitle: text('item_title').notNull(),
  peerName: text('peer_name').notNull(),
  grossUsd: doublePrecision('gross_usd').notNull(),
  commissionUsd: doublePrecision('commission_usd').notNull().default(0),
  netUsd: doublePrecision('net_usd').notNull(),
  currency: text('currency').notNull().default('USD'),
  status: text('status').notNull().default('completed'), // 'pending' | 'completed' | 'refunded' | 'failed'
  receiptNumber: text('receipt_number').notNull(),
  monthLabel: text('month_label').notNull().default('Dec'),
  date: text('date').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// 9. Messages (Direct 1-on-1 messages, session chat, study room chat)
export const messages = pgTable('messages', {
  id: text('id').primaryKey(),
  channelType: text('channel_type').notNull(), // 'dm' | 'session' | 'study-room'
  channelId: text('channel_id').notNull(),
  senderUserId: text('sender_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  recipientUserId: text('recipient_user_id').references(() => users.id, {
    onDelete: 'cascade',
  }),
  senderName: text('sender_name').notNull(),
  senderPhotoUrl: text('sender_photo_url').notNull().default(''),
  body: text('body').notNull(),
  attachmentUrl: text('attachment_url'),
  readAt: timestamp('read_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// 10. Notifications (Real-time + email notification history)
export const notifications = pgTable('notifications', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  category: text('category').notNull(),
  title: text('title').notNull(),
  text: text('text').notNull(),
  emailDispatched: boolean('email_dispatched').notNull().default(false),
  read: boolean('read').notNull().default(false),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// 11. Community Posts
export const communityPosts = pgTable('community_posts', {
  id: text('id').primaryKey(),
  authorUserId: text('author_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  category: text('category').notNull(),
  kind: text('kind').notNull().default('Post'), // 'Post' | 'Question' | 'Resource'
  title: text('title').notNull(),
  body: text('body').notNull(),
  resourceLabel: text('resource_label'),
  attachmentUrl: text('attachment_url'),
  likesCount: integer('likes_count').notNull().default(0),
  likedByUserIds: jsonb('liked_by_user_ids').$type<string[]>().notNull().default([]),
  removedByMod: boolean('removed_by_mod').notNull().default(false),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// 12. Comments (Comments & nested replies on community posts)
export const comments = pgTable('comments', {
  id: text('id').primaryKey(),
  postId: text('post_id')
    .notNull()
    .references(() => communityPosts.id, { onDelete: 'cascade' }),
  parentCommentId: text('parent_comment_id'),
  authorUserId: text('author_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  authorName: text('author_name').notNull(),
  body: text('body').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// 13. Reviews (Peer ratings & reviews)
export const reviews = pgTable('reviews', {
  id: text('id').primaryKey(),
  targetUserId: text('target_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  authorUserId: text('author_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  authorName: text('author_name').notNull(),
  sessionTitle: text('session_title').notNull(),
  rating: integer('rating').notNull(),
  comment: text('comment').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// 14. Badges (Earned community badges)
export const badges = pgTable('badges', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  badgeName: text('badge_name').notNull(),
  awardedAt: timestamp('awarded_at').notNull().defaultNow(),
});

// 15. Learning Goals
export const learningGoals = pgTable('learning_goals', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  skill: text('skill').notNull(),
  targetSessions: integer('target_sessions').notNull().default(4),
  completedSessions: integer('completed_sessions').notNull().default(0),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// 16. Reports (Moderation & safety reports)
export const reports = pgTable('reports', {
  id: text('id').primaryKey(),
  targetType: text('target_type').notNull(), // 'user' | 'post' | 'session'
  targetId: text('target_id').notNull(),
  targetLabel: text('target_label').notNull(),
  reporterUserId: text('reporter_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  reporterName: text('reporter_name').notNull(),
  reason: text('reason').notNull(),
  details: text('details').notNull().default(''),
  status: text('status').notNull().default('pending'), // 'pending' | 'reviewed' | 'resolved' | 'dismissed'
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// 17. Admin Actions (Immutable audit history for privileged moderation & ops)
export const adminActions = pgTable('admin_actions', {
  id: text('id').primaryKey(),
  adminUserId: text('admin_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  adminEmail: text('admin_email').notNull(),
  actionType: text('action_type').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id').notNull(),
  details: text('details').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// Supporting tables for Study Rooms, Peer Relationships, and Privacy-Conscious Analytics
export const studyRooms = pgTable('study_rooms', {
  id: text('id').primaryKey(),
  hostUserId: text('host_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  topic: text('topic').notNull(),
  description: text('description').notNull(),
  maxParticipants: integer('max_participants').notNull().default(10),
  accessType: text('access_type').notNull().default('Public'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const studyRoomMembers = pgTable(
  'study_room_members',
  {
    id: text('id').primaryKey(),
    roomId: text('room_id')
      .notNull()
      .references(() => studyRooms.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('member'), // 'member' | 'pending'
    joinedAt: timestamp('joined_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('study_room_members_room_user_idx').on(
      table.roomId,
      table.userId
    ),
  ]
);

export const peerRelationships = pgTable(
  'peer_relationships',
  {
    id: text('id').primaryKey(),
    actorUserId: text('actor_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    targetUserId: text('target_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    relationType: text('relation_type').notNull(), // 'follow' | 'connect' | 'block' | 'mute'
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('peer_relationships_unique_idx').on(
      table.actorUserId,
      table.targetUserId,
      table.relationType
    ),
  ]
);

export const analyticsEvents = pgTable('analytics_events', {
  id: text('id').primaryKey(),
  eventName: text('event_name').notNull(), // e.g. 'landing_visit', 'account_created', 'session_joined', 'masterclass_booked'
  category: text('category').notNull().default('engagement'),
  metadata: jsonb('metadata').$type<Record<string, string | number>>().notNull().default({}),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// 18. Project Showcase
export const projects = pgTable('projects', {
  id: text('id').primaryKey(),
  creatorUserId: text('creator_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description').notNull(),
  skillsUsed: jsonb('skills_used').$type<string[]>().notNull().default([]),
  coverImage: text('cover_image').notNull().default(''),
  screenshots: jsonb('screenshots').$type<string[]>().notNull().default([]),
  demoVideoUrl: text('demo_video_url').notNull().default(''),
  githubUrl: text('github_url').notNull().default(''),
  liveDemoUrl: text('live_demo_url').notNull().default(''),
  status: text('status').notNull().default('In progress'), // 'Idea' | 'In progress' | 'Completed'
  collaborators: jsonb('collaborators').$type<string[]>().notNull().default([]),
  learningJourney: text('learning_journey').notNull().default(''),
  relatedSessionTitle: text('related_session_title').notNull().default(''),
  featured: boolean('featured').notNull().default(false),
  likesCount: integer('likes_count').notNull().default(0),
  likedByUserIds: jsonb('liked_by_user_ids').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// 19. Project Comments & Feedback
export const projectComments = pgTable('project_comments', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  authorUserId: text('author_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  authorName: text('author_name').notNull(),
  authorPhotoUrl: text('author_photo_url').notNull().default(''),
  kind: text('kind').notNull().default('comment'), // 'comment' | 'feedback'
  body: text('body').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// 20. Community Groups
export const communityGroups = pgTable('community_groups', {
  id: text('id').primaryKey(),
  creatorUserId: text('creator_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  category: text('category').notNull(), // 'Skills' | 'Interests' | 'College' | 'Location' | 'Career goals' | 'Projects' | 'Exam preparation' | 'Study topics'
  description: text('description').notNull(),
  accessType: text('access_type').notNull().default('Public'), // 'Public' | 'Private'
  locationOrCollege: text('location_or_college').notNull().default('Online · Global'),
  pinnedResources: jsonb('pinned_resources')
    .$type<Array<{ id: string; title: string; url: string; addedBy: string }>>()
    .notNull()
    .default([]),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// 21. Community Group Members & Join Requests
export const groupMembers = pgTable(
  'group_members',
  {
    id: text('id').primaryKey(),
    groupId: text('group_id')
      .notNull()
      .references(() => communityGroups.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('member'), // 'host' | 'moderator' | 'member'
    status: text('status').notNull().default('member'), // 'member' | 'pending'
    joinedAt: timestamp('joined_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('group_members_group_user_idx').on(table.groupId, table.userId),
  ]
);

// 22. Community Group Feed Posts
export const groupPosts = pgTable('group_posts', {
  id: text('id').primaryKey(),
  groupId: text('group_id')
    .notNull()
    .references(() => communityGroups.id, { onDelete: 'cascade' }),
  authorUserId: text('author_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  authorName: text('author_name').notNull(),
  authorPhotoUrl: text('author_photo_url').notNull().default(''),
  body: text('body').notNull(),
  pinned: boolean('pinned').notNull().default(false),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// 23. Persistent Uploaded Media & Certificates (survives ephemeral container restarts)
export const uploadedFiles = pgTable('uploaded_files', {
  filename: text('filename').primaryKey(),
  uploaderUserId: text('uploader_user_id').references(() => users.id, { onDelete: 'set null' }),
  kind: text('kind').notNull().default('attachment'),
  mimeType: text('mime_type').notNull(),
  originalName: text('original_name').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  data: bytea('data').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// 24. Community Credit Events (Scoped per community, idempotent per milestone/project/session)
export const communityCreditEvents = pgTable(
  'community_credit_events',
  {
    id: text('id').primaryKey(),
    groupId: text('group_id')
      .notNull()
      .references(() => communityGroups.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    category: text('category').notNull(), // 'leadership' | 'technical' | 'teaching'
    sourceType: text('source_type').notNull(), // 'milestone' | 'project' | 'session_review'
    sourceId: text('source_id').notNull(),
    milestoneKey: text('milestone_key').notNull(),
    points: integer('points').notNull(),
    reason: text('reason').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('community_credit_unique_idx').on(
      table.groupId,
      table.userId,
      table.sourceType,
      table.sourceId,
      table.milestoneKey
    ),
  ]
);

// 25. Community Session Recordings (Sent to community admins for review)
export const communityRecordings = pgTable('community_recordings', {
  id: text('id').primaryKey(),
  groupId: text('group_id')
    .notNull()
    .references(() => communityGroups.id, { onDelete: 'cascade' }),
  sessionId: text('session_id'),
  hostUserId: text('host_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  recordingUrl: text('recording_url').notNull(),
  durationSeconds: integer('duration_seconds').notNull().default(0),
  reviewedByAdminId: text('reviewed_by_admin_id'),
  reviewStatus: text('review_status').notNull().default('pending'), // 'pending' | 'approved' | 'flagged'
  reviewNote: text('review_note').notNull().default(''),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

