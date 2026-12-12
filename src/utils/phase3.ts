import type { SkillLevel, SessionAccessType } from './phase2';
import type { PlanTierId } from '../services/paymentProvider';

// ---------------------------------------------------------------------------
// Paid Masterclasses
// ---------------------------------------------------------------------------
export interface MasterclassItem {
  id: string;
  title: string;
  description: string;
  coverImage: string;
  topic: string;
  skillLevel: SkillLevel;
  learningOutcomes: string[];
  date: string;
  time: string;
  durationMinutes: number;
  maxSeats: number;
  seatsReserved: number;
  priceUsd: number;
  resources: string[];
  cancellationPolicy: string;
  refundWindowHours: number;
  hostPeerId: string;
  hostName: string;
  hostPhotoUrl: string;
  hostRating: number;
}

export interface MasterclassBooking {
  id: string;
  masterclassId: string;
  title: string;
  hostName: string;
  date: string;
  time: string;
  priceUsd: number;
  transactionId: string;
  status: 'confirmed' | 'cancelled';
  refundedUsd?: number;
  bookedAt: string;
}

export interface MasterclassFormInput {
  title: string;
  description: string;
  coverImage: string;
  topic: string;
  skillLevel: SkillLevel;
  learningOutcomesText: string;
  date: string;
  time: string;
  durationMinutes: number;
  maxSeats: number;
  priceUsd: number;
  resourcesText: string;
  cancellationPolicy: string;
}

// ---------------------------------------------------------------------------
// Paid Private 1-on-1 Sessions
// ---------------------------------------------------------------------------
export interface PrivateSessionOffer {
  id: string;
  peerId: string;
  peerName: string;
  peerPhotoUrl: string;
  topic: string;
  bio: string;
  availability: string;
  durationMinutes: number;
  priceUsd: number;
  rating: number;
}

export interface PrivateBooking {
  id: string;
  offerId: string;
  hostPeerId: string;
  hostName: string;
  hostPhotoUrl: string;
  guestPeerId: string;
  guestName: string;
  topic: string;
  date: string;
  time: string;
  durationMinutes: number;
  priceUsd: number;
  status: 'pending' | 'confirmed' | 'cancelled';
  paymentRef: string;
  notes: string;
}

// ---------------------------------------------------------------------------
// Group Study Rooms
// ---------------------------------------------------------------------------
export interface StudyRoomMessage {
  id: string;
  authorName: string;
  body: string;
  timestamp: string;
}

export interface StudyRoom {
  id: string;
  title: string;
  topic: string;
  description: string;
  hostPeerId: string;
  hostName: string;
  maxParticipants: number;
  accessType: SessionAccessType;
  groupId?: string | null;
  participants: Array<{ id: string; name: string; photoUrl: string }>;
  pendingRequests: Array<{ id: string; name: string }>;
  chat: StudyRoomMessage[];
}

// ---------------------------------------------------------------------------
// Community Discussions
// ---------------------------------------------------------------------------
export const COMMUNITY_CATEGORIES = [
  'Programming',
  'Design',
  'Languages',
  'Career',
  'Study tips',
  'Business',
  'Creative skills',
] as const;

export type CommunityCategory = (typeof COMMUNITY_CATEGORIES)[number];

export interface DiscussionReply {
  id: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface DiscussionComment {
  id: string;
  authorName: string;
  body: string;
  createdAt: string;
  replies: DiscussionReply[];
}

export interface CommunityPost {
  id: string;
  authorPeerId: string;
  authorName: string;
  authorPhotoUrl: string;
  category: CommunityCategory;
  kind: 'Post' | 'Question' | 'Resource';
  title: string;
  body: string;
  resourceLabel?: string;
  createdAt: string;
  likesCount: number;
  likedByMe: boolean;
  comments: DiscussionComment[];
  removedByMod?: boolean;
}

// ---------------------------------------------------------------------------
// Notifications (all 11 Phase 3 categories)
// ---------------------------------------------------------------------------
export type RichNotificationCategory =
  | 'session-booking'
  | 'masterclass-booking'
  | 'payment-confirmation'
  | 'session-reminder'
  | 'new-message'
  | 'join-request'
  | 'host-approval'
  | 'new-follower'
  | 'new-match'
  | 'project-comment'
  | 'group-activity'
  | 'discussion-reply'
  | 'session-cancellation'
  | 'refund-update';

export interface RichNotification {
  id: string;
  category: RichNotificationCategory;
  title: string;
  text: string;
  timestamp: string;
  read: boolean;
}

// ---------------------------------------------------------------------------
// Reputation, Reviews & Badges
// ---------------------------------------------------------------------------
export interface PeerReview {
  id: string;
  targetPeerId: string;
  authorName: string;
  sessionTitle: string;
  rating: number; // 1..5
  comment: string;
  createdAt: string;
}

export const PHASE3_BADGE_CATALOG = [
  'First Session',
  'Helpful Peer',
  'Consistent Learner',
  'Community Builder',
  'Knowledge Sharer',
  'Masterclass Host',
] as const;

export type PeerBadgeName = (typeof PHASE3_BADGE_CATALOG)[number];

// ---------------------------------------------------------------------------
// Learning Progress
// ---------------------------------------------------------------------------
export interface LearningGoal {
  id: string;
  title: string;
  skill: string;
  targetSessions: number;
  completedSessions: number;
  notes: string;
}

export interface CompletedSessionRecord {
  id: string;
  title: string;
  topic: string;
  hostName: string;
  completedAt: string;
  personalNotes: string;
  ratingGiven?: number;
}

// ---------------------------------------------------------------------------
// Earnings
// ---------------------------------------------------------------------------
export interface EarningTransaction {
  id: string;
  title: string;
  type: 'Masterclass' | 'Private 1-on-1';
  peerName: string;
  grossUsd: number;
  commissionUsd: number;
  netUsd: number;
  status: 'completed' | 'pending' | 'refunded';
  monthLabel: string;
  date: string;
}

// ---------------------------------------------------------------------------
// Premium Plans
// ---------------------------------------------------------------------------
export interface PremiumPlanSpec {
  id: PlanTierId;
  name: string;
  priceLabel: string;
  priceMonthlyUsd: number;
  commissionLabel: string;
  maxRoomSize: number;
  tagline: string;
  benefits: string[];
  highlighted?: boolean;
}

// ---------------------------------------------------------------------------
// Safety, Moderation & Admin
// ---------------------------------------------------------------------------
export type ReportTargetType = 'user' | 'post' | 'project' | 'group' | 'session';

export interface ModerationReport {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  targetLabel: string;
  reason: string;
  details: string;
  reporterName: string;
  status: 'pending' | 'reviewed' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface AdminPeerRecord {
  id: string;
  name: string;
  email: string;
  photoUrl: string;
  verified: boolean;
  plan: PlanTierId;
  sessionsHosted: number;
  sessionsJoined: number;
  status: 'active' | 'flagged' | 'blocked';
}

// ---------------------------------------------------------------------------
// Seed Data
// ---------------------------------------------------------------------------
export const COVER_REACT_SYSTEMS =
  '/src/assets/images/masterclass_react_systems_1796938603186.jpg';
export const COVER_DESIGN_CRAFT =
  '/src/assets/images/masterclass_design_craft_1796938603336.jpg';

export const SEED_MASTERCLASSES: readonly MasterclassItem[] = [
  {
    id: 'mc-react-architecture',
    title: 'Production React & TypeScript Architecture',
    description:
      'Hands-on live masterclass exploring scalable state design, type-safe component composition, performance profiling, and real-world code reviews.',
    coverImage: COVER_REACT_SYSTEMS,
    topic: 'React',
    skillLevel: 'Intermediate',
    learningOutcomes: [
      'Architect composable hooks and strict TypeScript contracts',
      'Eliminate unnecessary renders with practical profiling workflows',
      'Leave with a reusable production starter blueprint',
    ],
    date: '2026-12-19',
    time: '10:00',
    durationMinutes: 120,
    maxSeats: 30,
    seatsReserved: 21,
    priceUsd: 29,
    resources: [
      'Starter Git repository & exercise pack',
      'TypeScript patterns quick-reference sheet (PDF)',
      'Annotated architecture checklist',
    ],
    cancellationPolicy:
      'Full 100% refund up to 24 hours before session start; 50% credit inside 24 hours.',
    refundWindowHours: 24,
    hostPeerId: 'peer-arjun',
    hostName: 'Arjun Mehta',
    hostPhotoUrl: '/src/assets/images/peer_arjun_mehta_1796937481174.jpg',
    hostRating: 4.9,
  },
  {
    id: 'mc-design-systems',
    title: 'Design Systems & Figma Variables Studio',
    description:
      'Build a multi-brand token system from scratch with responsive typography scales, accessible dark/light pairs, and developer handoff standards.',
    coverImage: COVER_DESIGN_CRAFT,
    topic: 'UI/UX Design',
    skillLevel: 'Intermediate',
    learningOutcomes: [
      'Structure semantic color, spacing, and elevation tokens in Figma',
      'Run live critique loops with engineering peers',
      'Publish a clean component specification sheet',
    ],
    date: '2026-12-21',
    time: '14:00',
    durationMinutes: 90,
    maxSeats: 24,
    seatsReserved: 16,
    priceUsd: 35,
    resources: [
      'Figma token starter kit (.fig)',
      'WCAG contrast audit worksheet',
      'Component handoff template',
    ],
    cancellationPolicy:
      'Full 100% refund up to 24 hours before start time; free reschedule once.',
    refundWindowHours: 24,
    hostPeerId: 'peer-maya',
    hostName: 'Maya Lin',
    hostPhotoUrl: '/src/assets/images/peer_maya_lin_1796937481261.jpg',
    hostRating: 5.0,
  },
  {
    id: 'mc-system-design',
    title: 'Distributed Systems & SQL Performance Deep-Dive',
    description:
      'Practical live engineering workshop covering indexing strategy, query plans, caching layers, and resilient API design.',
    coverImage: COVER_REACT_SYSTEMS,
    topic: 'System Design',
    skillLevel: 'Advanced',
    learningOutcomes: [
      'Diagnose real PostgreSQL EXPLAIN ANALYZE bottlenecks',
      'Design idempotent event queues and rate limiters',
      'Walk through two end-to-end architecture reviews',
    ],
    date: '2026-12-23',
    time: '17:30',
    durationMinutes: 120,
    maxSeats: 20,
    seatsReserved: 14,
    priceUsd: 42,
    resources: [
      'Benchmark SQL sandbox queries',
      'System design diagram templates',
      'Post-session Q&A summary notes',
    ],
    cancellationPolicy:
      'Full 100% refund up to 48 hours prior to start; 50% refund up to 12 hours prior.',
    refundWindowHours: 48,
    hostPeerId: 'peer-daniel',
    hostName: 'Daniel Okafor',
    hostPhotoUrl: '/src/assets/images/peer_daniel_okafor_1796937483974.jpg',
    hostRating: 4.8,
  },
];

export const SEED_PRIVATE_OFFERS: readonly PrivateSessionOffer[] = [
  {
    id: 'priv-arjun-js',
    peerId: 'peer-arjun',
    peerName: 'Arjun Mehta',
    peerPhotoUrl: '/src/assets/images/peer_arjun_mehta_1796937481174.jpg',
    topic: 'React & TypeScript Code Review',
    bio: 'Pair directly on your repository, debug async flows, or sharpen frontend interview architecture.',
    availability: 'Tue/Thu 18:00–21:00 · Sat 09:00–12:00 PST',
    durationMinutes: 45,
    priceUsd: 38,
    rating: 4.9,
  },
  {
    id: 'priv-maya-figma',
    peerId: 'peer-maya',
    peerName: 'Maya Lin',
    peerPhotoUrl: '/src/assets/images/peer_maya_lin_1796937481261.jpg',
    topic: 'Portfolio & UI Critique 1-on-1',
    bio: 'Focused feedback on visual hierarchy, typography rhythm, and interactive Figma prototypes.',
    availability: 'Mon/Wed 17:00–20:00 · Sun 13:00–16:00 PST',
    durationMinutes: 60,
    priceUsd: 45,
    rating: 5.0,
  },
  {
    id: 'priv-sofia-spanish',
    peerId: 'peer-sofia',
    peerName: 'Sofia Alvarez',
    peerPhotoUrl: '/src/assets/images/peer_sofia_alvarez_1796937482614.jpg',
    topic: 'Conversational Spanish & Speaking Fluency',
    bio: 'Tailored 1-on-1 conversation coaching for travel, work presentations, and natural listening.',
    availability: 'Weekdays 12:00–16:00 · Sat 10:00–14:00',
    durationMinutes: 45,
    priceUsd: 26,
    rating: 4.9,
  },
];

export const SEED_PRIVATE_BOOKINGS: readonly PrivateBooking[] = [
  {
    id: 'pbook-incoming-1',
    offerId: 'priv-self-default',
    hostPeerId: 'peer-self',
    hostName: 'You',
    hostPhotoUrl: '',
    guestPeerId: 'peer-maya',
    guestName: 'Maya Lin',
    topic: 'TypeScript Generics 1-on-1',
    date: '2026-12-15',
    time: '18:30',
    durationMinutes: 45,
    priceUsd: 35,
    status: 'pending',
    paymentRef: 'pg_pay_req01',
    notes: 'Would love help typing a reusable Figma plugin event bridge.',
  },
];

export const SEED_STUDY_ROOMS: readonly StudyRoom[] = [
  {
    id: 'room-ts-night',
    title: 'TypeScript & React Evening Co-Working',
    topic: 'TypeScript',
    description:
      'Quiet 45-minute focused build sprints followed by 15-minute screen-share demos and debugging help.',
    hostPeerId: 'peer-arjun',
    hostName: 'Arjun Mehta',
    maxParticipants: 10,
    accessType: 'Public',
    participants: [
      {
        id: 'peer-arjun',
        name: 'Arjun Mehta',
        photoUrl: '/src/assets/images/peer_arjun_mehta_1796937481174.jpg',
      },
      {
        id: 'peer-maya',
        name: 'Maya Lin',
        photoUrl: '/src/assets/images/peer_maya_lin_1796937481261.jpg',
      },
      {
        id: 'peer-daniel',
        name: 'Daniel Okafor',
        photoUrl: '/src/assets/images/peer_daniel_okafor_1796937483974.jpg',
      },
    ],
    pendingRequests: [],
    chat: [
      {
        id: 'rc-1',
        authorName: 'Arjun Mehta',
        body: 'Welcome in! Drop what you are building for this sprint.',
        timestamp: '18:02',
      },
      {
        id: 'rc-2',
        authorName: 'Maya Lin',
        body: 'Refactoring a design token exporter in TypeScript—happy to trade UI feedback.',
        timestamp: '18:05',
      },
    ],
  },
  {
    id: 'room-spanish-cafe',
    title: 'Daily Spanish Speaking Sprint',
    topic: 'Spanish Conversation',
    description:
      'Small approval-based circle for intermediate peers practicing storytelling, idioms, and pronunciation together.',
    hostPeerId: 'peer-sofia',
    hostName: 'Sofia Alvarez',
    maxParticipants: 6,
    accessType: 'Approval-based',
    participants: [
      {
        id: 'peer-sofia',
        name: 'Sofia Alvarez',
        photoUrl: '/src/assets/images/peer_sofia_alvarez_1796937482614.jpg',
      },
    ],
    pendingRequests: [],
    chat: [
      {
        id: 'rc-3',
        authorName: 'Sofia Alvarez',
        body: 'Today’s prompt: describe a favorite weekend trip in 3 minutes.',
        timestamp: '11:00',
      },
    ],
  },
  {
    id: 'room-system-prep',
    title: 'SQL & System Design Whiteboard Club',
    topic: 'System Design',
    description:
      'Collaborative architecture practice room where peers take turns walking through scaling trade-offs.',
    hostPeerId: 'peer-daniel',
    hostName: 'Daniel Okafor',
    maxParticipants: 8,
    accessType: 'Public',
    participants: [
      {
        id: 'peer-daniel',
        name: 'Daniel Okafor',
        photoUrl: '/src/assets/images/peer_daniel_okafor_1796937483974.jpg',
      },
      {
        id: 'peer-arjun',
        name: 'Arjun Mehta',
        photoUrl: '/src/assets/images/peer_arjun_mehta_1796937481174.jpg',
      },
    ],
    pendingRequests: [],
    chat: [
      {
        id: 'rc-4',
        authorName: 'Daniel Okafor',
        body: 'We are sketching a real-time collaborative notifications fanout today.',
        timestamp: '17:10',
      },
    ],
  },
];

export const SEED_COMMUNITY_POSTS: readonly CommunityPost[] = [
  {
    id: 'post-1',
    authorPeerId: 'peer-arjun',
    authorName: 'Arjun Mehta',
    authorPhotoUrl: '/src/assets/images/peer_arjun_mehta_1796937481174.jpg',
    category: 'Programming',
    kind: 'Resource',
    title: 'My 5-step checklist for debugging async race conditions in React',
    body: 'After hosting 20+ JavaScript peer rooms, the single highest-leverage habit is adding an AbortController or stale-flag cleanup inside every async effect before reaching for complex libraries.',
    resourceLabel: 'Async Cleanup Cheatsheet · Peer Notes',
    createdAt: '2h ago',
    likesCount: 24,
    likedByMe: false,
    comments: [
      {
        id: 'c-1',
        authorName: 'Maya Lin',
        body: 'This solved a nasty stale preview bug in my Figma plugin last night—thank you!',
        createdAt: '1h ago',
        replies: [
          {
            id: 'r-1',
            authorName: 'Arjun Mehta',
            body: 'Glad it helped! Bring the plugin to Thursday’s study room if you want a pair review.',
            createdAt: '42m ago',
          },
        ],
      },
    ],
  },
  {
    id: 'post-2',
    authorPeerId: 'peer-maya',
    authorName: 'Maya Lin',
    authorPhotoUrl: '/src/assets/images/peer_maya_lin_1796937481261.jpg',
    category: 'Design',
    kind: 'Question',
    title: 'How do you keep dark-mode dashboards readable without heavy borders?',
    body: 'Looking for peer examples of contrast hierarchy on midnight-navy canvases. Do you rely more on subtle elevation tints or generous typography scale?',
    createdAt: '5h ago',
    likesCount: 18,
    likedByMe: true,
    comments: [
      {
        id: 'c-2',
        authorName: 'Daniel Okafor',
        body: 'Pairing tabular numerals with crisp 1px low-alpha hairlines and reserving bright cyan strictly for active actions keeps dense analytics calm.',
        createdAt: '3h ago',
        replies: [],
      },
    ],
  },
  {
    id: 'post-3',
    authorPeerId: 'peer-sofia',
    authorName: 'Sofia Alvarez',
    authorPhotoUrl: '/src/assets/images/peer_sofia_alvarez_1796937482614.jpg',
    category: 'Study tips',
    kind: 'Post',
    title: 'Why teaching a 20-minute mini-circle cements a skill faster than passive videos',
    body: 'Whenever I learn a new Python library or guitar voicing, I schedule a free 4-peer circle within a week. Explaining concepts out loud immediately highlights gaps.',
    createdAt: '1d ago',
    likesCount: 31,
    likedByMe: false,
    comments: [],
  },
];

export const SEED_RICH_NOTIFICATIONS: readonly RichNotification[] = [
  {
    id: 'rn-1',
    category: 'session-reminder',
    title: 'Session starting soon',
    text: 'JavaScript for Beginners hosted by Arjun Mehta is live now in Room #14.',
    timestamp: 'Just now',
    read: false,
  },
  {
    id: 'rn-2',
    category: 'join-request',
    title: 'New 1-on-1 booking request',
    text: 'Maya Lin requested a 45-min TypeScript Generics 1-on-1 session ($35).',
    timestamp: '18m ago',
    read: false,
  },
  {
    id: 'rn-3',
    category: 'discussion-reply',
    title: 'Discussion reply',
    text: 'Arjun Mehta replied in "My 5-step checklist for debugging async race conditions".',
    timestamp: '42m ago',
    read: false,
  },
  {
    id: 'rn-4',
    category: 'new-follower',
    title: 'New follower',
    text: 'Sofia Alvarez started following your Peer profile.',
    timestamp: '3h ago',
    read: true,
  },
  {
    id: 'rn-5',
    category: 'payment-confirmation',
    title: 'Payout summary ready',
    text: 'Your recent masterclass earnings statement for December is ready in Earnings.',
    timestamp: '1d ago',
    read: true,
  },
];

export const SEED_REVIEWS: readonly PeerReview[] = [
  {
    id: 'rev-1',
    targetPeerId: 'peer-arjun',
    authorName: 'Maya Lin',
    sessionTitle: 'JavaScript for Beginners',
    rating: 5,
    comment: 'Super clear live examples and made everyone in the room feel comfortable asking questions.',
    createdAt: '2 days ago',
  },
  {
    id: 'rev-2',
    targetPeerId: 'peer-maya',
    authorName: 'Daniel Okafor',
    sessionTitle: 'Figma Component Architecture Lab',
    rating: 5,
    comment: 'Walked through real design token patterns step-by-step. Immediately applied to our UI.',
    createdAt: '4 days ago',
  },
  {
    id: 'rev-3',
    targetPeerId: 'peer-sofia',
    authorName: 'Arjun Mehta',
    sessionTitle: 'Conversational Spanish Coffee Circle',
    rating: 5,
    comment: 'Warm, structured conversation pace—best 45 minutes of speaking practice all week.',
    createdAt: '5 days ago',
  },
];

export const SEED_LEARNING_GOALS: readonly LearningGoal[] = [
  {
    id: 'goal-1',
    title: 'Master TypeScript generics & strict API typing',
    skill: 'TypeScript',
    targetSessions: 5,
    completedSessions: 3,
    notes: 'Focus on discriminated unions and inference helpers.',
  },
  {
    id: 'goal-2',
    title: 'Build a reusable dark-mode UI design system',
    skill: 'UI/UX Design',
    targetSessions: 4,
    completedSessions: 2,
    notes: 'Compare typography hierarchy and accessible contrast ratios.',
  },
  {
    id: 'goal-3',
    title: 'Hold a 20-minute Spanish conversation fluently',
    skill: 'Spanish Conversation',
    targetSessions: 6,
    completedSessions: 4,
    notes: 'Practice past tense stories with Sofia’s circle.',
  },
];

export const SEED_COMPLETED_SESSIONS: readonly CompletedSessionRecord[] = [
  {
    id: 'comp-1',
    title: 'Async JavaScript & Promises Lab',
    topic: 'TypeScript',
    hostName: 'Arjun Mehta',
    completedAt: 'Dec 08, 2026',
    personalNotes: 'Reviewed AbortController cleanup and Promise.allSettled error boundaries.',
    ratingGiven: 5,
  },
  {
    id: 'comp-2',
    title: 'Typography & Grid Systems Critique',
    topic: 'UI/UX Design',
    hostName: 'Maya Lin',
    completedAt: 'Dec 05, 2026',
    personalNotes: 'Adopted tabular-nums on dashboard metrics and dropped unnecessary badge pills.',
    ratingGiven: 5,
  },
];

export const SEED_TRANSACTIONS: readonly EarningTransaction[] = [
  {
    id: 'tx-101',
    title: 'JavaScript Architecture Masterclass',
    type: 'Masterclass',
    peerName: '8 peers enrolled',
    grossUsd: 232,
    commissionUsd: 27.84,
    netUsd: 204.16,
    status: 'completed',
    monthLabel: 'Dec',
    date: '2026-12-07',
  },
  {
    id: 'tx-102',
    title: 'TypeScript Code Review 1-on-1',
    type: 'Private 1-on-1',
    peerName: 'Daniel Okafor',
    grossUsd: 40,
    commissionUsd: 4.8,
    netUsd: 35.2,
    status: 'completed',
    monthLabel: 'Dec',
    date: '2026-12-04',
  },
  {
    id: 'tx-103',
    title: 'Frontend Debugging 1-on-1',
    type: 'Private 1-on-1',
    peerName: 'Maya Lin',
    grossUsd: 35,
    commissionUsd: 4.2,
    netUsd: 30.8,
    status: 'pending',
    monthLabel: 'Dec',
    date: '2026-12-15',
  },
  {
    id: 'tx-104',
    title: 'React Performance Deep-Dive',
    type: 'Masterclass',
    peerName: '6 peers enrolled',
    grossUsd: 174,
    commissionUsd: 20.88,
    netUsd: 153.12,
    status: 'completed',
    monthLabel: 'Nov',
    date: '2026-11-22',
  },
  {
    id: 'tx-105',
    title: 'UI Accessibility Pairing 1-on-1',
    type: 'Private 1-on-1',
    peerName: 'Sofia Alvarez',
    grossUsd: 35,
    commissionUsd: 4.2,
    netUsd: 30.8,
    status: 'completed',
    monthLabel: 'Oct',
    date: '2026-10-19',
  },
];

export const PREMIUM_PLANS: readonly PremiumPlanSpec[] = [
  {
    id: 'Free',
    name: 'Free',
    priceLabel: '$0 / mo',
    priceMonthlyUsd: 0,
    commissionLabel: '12% platform fee on paid bookings',
    maxRoomSize: 12,
    tagline: 'Everything you need to learn from peers, host free circles, and join community threads.',
    benefits: [
      'Unlimited free public sessions & community discussions',
      'Up to 3 active session listings at a time',
      'Group study rooms up to 12 peers',
      'Standard Peer profile & learning goal tracker',
      '12% platform commission on paid masterclasses & 1-on-1s',
    ],
  },
  {
    id: 'Plus',
    name: 'Plus',
    priceLabel: '$14 / mo',
    priceMonthlyUsd: 14,
    commissionLabel: '8% platform fee on paid bookings',
    maxRoomSize: 30,
    tagline: 'Built for active peers who learn weekly, host larger rooms, and run 1-on-1 sessions.',
    highlighted: true,
    benefits: [
      'Up to 15 active session & masterclass listings',
      'Larger group study rooms up to 30 peers',
      'Advanced learning analytics & skill progress breakdowns',
      'Priority placement in Explore & topic feeds',
      'Reduced 8% platform commission on paid sessions',
    ],
  },
  {
    id: 'Pro',
    name: 'Pro',
    priceLabel: '$32 / mo',
    priceMonthlyUsd: 32,
    commissionLabel: '4% platform fee on paid bookings',
    maxRoomSize: 100,
    tagline: 'For dedicated masterclass hosts and community anchors scaling recurring live learning.',
    benefits: [
      'Unlimited session & paid masterclass listings',
      'Large stage rooms up to 100 peers with waiting-room controls',
      'Full profile customization & verified Masterclass Host showcase',
      'Lowest 4% platform commission & priority payout window',
      'Dedicated community spotlight & topic pin privileges',
    ],
  },
];

export const SEED_MODERATION_REPORTS: readonly ModerationReport[] = [
  {
    id: 'rep-1',
    targetType: 'post',
    targetId: 'post-spam-sample',
    targetLabel: 'Unrelated crypto link in Programming',
    reason: 'Off-topic promotion',
    details: 'Automated promotional link posted in Programming discussion.',
    reporterName: 'Daniel Okafor',
    status: 'pending',
    createdAt: '3h ago',
  },
  {
    id: 'rep-2',
    targetType: 'session',
    targetId: 'session-sql-study',
    targetLabel: 'PostgreSQL Query Tuning Study Room',
    reason: 'Schedule clarification needed',
    details: 'Room description had an outdated timezone note (already reviewed).',
    reporterName: 'Sofia Alvarez',
    status: 'reviewed',
    createdAt: '1d ago',
  },
];

export const SEED_ADMIN_PEERS: readonly AdminPeerRecord[] = [
  {
    id: 'peer-arjun',
    name: 'Arjun Mehta',
    email: 'arjun.mehta@peergroup.community',
    photoUrl: '/src/assets/images/peer_arjun_mehta_1796937481174.jpg',
    verified: true,
    plan: 'Pro',
    sessionsHosted: 24,
    sessionsJoined: 19,
    status: 'active',
  },
  {
    id: 'peer-maya',
    name: 'Maya Lin',
    email: 'maya.lin@peergroup.community',
    photoUrl: '/src/assets/images/peer_maya_lin_1796937481261.jpg',
    verified: true,
    plan: 'Plus',
    sessionsHosted: 15,
    sessionsJoined: 27,
    status: 'active',
  },
  {
    id: 'peer-sofia',
    name: 'Sofia Alvarez',
    email: 'sofia.alvarez@peergroup.community',
    photoUrl: '/src/assets/images/peer_sofia_alvarez_1796937482614.jpg',
    verified: false,
    plan: 'Plus',
    sessionsHosted: 31,
    sessionsJoined: 14,
    status: 'active',
  },
  {
    id: 'peer-daniel',
    name: 'Daniel Okafor',
    email: 'daniel.okafor@peergroup.community',
    photoUrl: '/src/assets/images/peer_daniel_okafor_1796937483974.jpg',
    verified: false,
    plan: 'Free',
    sessionsHosted: 18,
    sessionsJoined: 22,
    status: 'active',
  },
];

// ---------------------------------------------------------------------------
// Pure Business Logic Functions (Unit-Tested in phase3.test.ts)
// ---------------------------------------------------------------------------

export function validateMasterclassForm(form: MasterclassFormInput): {
  valid: boolean;
  errors: Partial<Record<keyof MasterclassFormInput, string>>;
} {
  const errors: Partial<Record<keyof MasterclassFormInput, string>> = {};

  if (form.title.trim().length < 5) {
    errors.title = 'Enter a masterclass title (at least 5 characters).';
  }
  if (form.description.trim().length < 20) {
    errors.description = 'Add a clear description (at least 20 characters).';
  }
  if (form.topic.trim().length < 2) {
    errors.topic = 'Specify the topic or skill covered.';
  }
  const outcomes = form.learningOutcomesText
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  if (outcomes.length === 0) {
    errors.learningOutcomesText = 'Add at least one learning outcome.';
  }
  if (!form.date.trim()) {
    errors.date = 'Choose a session date.';
  }
  if (!form.time.trim()) {
    errors.time = 'Choose a start time.';
  }
  if (!Number.isFinite(form.durationMinutes) || form.durationMinutes < 30 || form.durationMinutes > 360) {
    errors.durationMinutes = 'Duration must be between 30 and 360 minutes.';
  }
  if (!Number.isFinite(form.maxSeats) || form.maxSeats < 2 || form.maxSeats > 200) {
    errors.maxSeats = 'Maximum seats must be between 2 and 200.';
  }
  if (!Number.isFinite(form.priceUsd) || form.priceUsd < 5 || form.priceUsd > 500) {
    errors.priceUsd = 'Price must be between $5 and $500.';
  }
  if (form.cancellationPolicy.trim().length < 10) {
    errors.cancellationPolicy = 'Include a clear cancellation and refund policy.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Calculates refund amount based on hours remaining before session start and policy window.
 */
export function calculateRefundAmount(
  priceUsd: number,
  hoursUntilStart: number,
  refundWindowHours: number
): { refundUsd: number; percentage: number; note: string } {
  const safePrice = Math.max(0, priceUsd);
  if (hoursUntilStart >= refundWindowHours) {
    return {
      refundUsd: safePrice,
      percentage: 100,
      note: `Full refund (${refundWindowHours}h+ before start).`,
    };
  }
  if (hoursUntilStart > 0) {
    const half = Math.round(safePrice * 0.5 * 100) / 100;
    return {
      refundUsd: half,
      percentage: 50,
      note: `Partial 50% refund (inside ${refundWindowHours}h cancellation window).`,
    };
  }
  return {
    refundUsd: 0,
    percentage: 0,
    note: 'Session has already started; no automatic refund available.',
  };
}

/**
 * Computes peer reputation score (0-100 scale) from reviews, hosted/joined counts, and followers.
 */
export function computeReputationScore(params: {
  averageRating: number;
  sessionsHosted: number;
  sessionsJoined: number;
  followersCount: number;
}): number {
  const ratingPoints = Math.min(50, Math.max(0, params.averageRating * 10));
  const hostedPoints = Math.min(25, Math.max(0, params.sessionsHosted * 1.5));
  const joinedPoints = Math.min(15, Math.max(0, params.sessionsJoined * 0.8));
  const followerPoints = Math.min(10, Math.max(0, params.followersCount * 0.5));
  return Math.round(Math.min(100, ratingPoints + hostedPoints + joinedPoints + followerPoints));
}

/**
 * Determines which Phase 3 badges a peer has earned based on real activity.
 */
export function computeEarnedBadges(params: {
  sessionsHosted: number;
  sessionsJoined: number;
  masterclassesHosted: number;
  communityPosts: number;
  streakDays: number;
  reviewsReceived: number;
}): PeerBadgeName[] {
  const earned: PeerBadgeName[] = [];
  if (params.sessionsHosted + params.sessionsJoined >= 1) {
    earned.push('First Session');
  }
  if (params.reviewsReceived >= 1 || params.sessionsHosted >= 2) {
    earned.push('Helpful Peer');
  }
  if (params.streakDays >= 5 || params.sessionsJoined >= 5) {
    earned.push('Consistent Learner');
  }
  if (params.communityPosts >= 1 || params.sessionsHosted >= 3) {
    earned.push('Community Builder');
  }
  if (params.sessionsHosted >= 1) {
    earned.push('Knowledge Sharer');
  }
  if (params.masterclassesHosted >= 1) {
    earned.push('Masterclass Host');
  }
  return earned;
}

/**
 * Aggregates learning progress percentages grouped by skill across goals.
 */
export function computeSkillProgress(
  goals: readonly LearningGoal[]
): Array<{ skill: string; completed: number; target: number; percentage: number }> {
  const map = new Map<string, { completed: number; target: number }>();
  for (const goal of goals) {
    const key = goal.skill.trim() || 'General';
    const current = map.get(key) ?? { completed: 0, target: 0 };
    current.completed += Math.max(0, goal.completedSessions);
    current.target += Math.max(1, goal.targetSessions);
    map.set(key, current);
  }
  return Array.from(map.entries()).map(([skill, stats]) => ({
    skill,
    completed: stats.completed,
    target: stats.target,
    percentage: Math.min(100, Math.round((stats.completed / stats.target) * 100)),
  }));
}

/**
 * Summarizes host earnings, pending amounts, commission, and monthly breakdown.
 */
export function summarizeEarnings(transactions: readonly EarningTransaction[]): {
  totalNetUsd: number;
  pendingNetUsd: number;
  totalCommissionUsd: number;
  completedCount: number;
  monthly: Array<{ month: string; netUsd: number }>;
} {
  let totalNetUsd = 0;
  let pendingNetUsd = 0;
  let totalCommissionUsd = 0;
  let completedCount = 0;
  const monthMap = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.status === 'completed') {
      totalNetUsd += tx.netUsd;
      totalCommissionUsd += tx.commissionUsd;
      completedCount += 1;
      monthMap.set(tx.monthLabel, (monthMap.get(tx.monthLabel) ?? 0) + tx.netUsd);
    } else if (tx.status === 'pending') {
      pendingNetUsd += tx.netUsd;
    }
  }

  const monthOrder = ['Sep', 'Oct', 'Nov', 'Dec'];
  const monthly = monthOrder
    .filter((m) => monthMap.has(m))
    .map((m) => ({
      month: m,
      netUsd: Math.round((monthMap.get(m) ?? 0) * 100) / 100,
    }));

  return {
    totalNetUsd: Math.round(totalNetUsd * 100) / 100,
    pendingNetUsd: Math.round(pendingNetUsd * 100) / 100,
    totalCommissionUsd: Math.round(totalCommissionUsd * 100) / 100,
    completedCount,
    monthly,
  };
}
