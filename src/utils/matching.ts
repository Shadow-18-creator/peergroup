import type { PeerUserProfile, SkillLevel } from './phase2';

export const ASSET_RIYA_AVATAR =
  '/src/assets/images/peer_riya_kapoor_1796954431255.jpg';
export const ASSET_PROJECT_DESIGN =
  '/src/assets/images/project_design_system_1796954431270.jpg';
export const ASSET_PROJECT_CANVAS =
  '/src/assets/images/project_collab_canvas_1796954429468.jpg';
export const ASSET_PROJECT_PLANNER =
  '/src/assets/images/project_study_planner_1796954430723.jpg';
export const ASSET_PROJECT_SYSTEMS =
  '/src/assets/images/masterclass_react_systems_1796938603186.jpg';

// ---------------------------------------------------------------------------
// Peer Matching Engine
// ---------------------------------------------------------------------------
export interface PeerMatchResult {
  peerId: string;
  peer: PeerUserProfile;
  score: number; // 0..99
  youLearnTheyShare: string[];
  theyLearnYouShare: string[];
  sharedInterests: string[];
  sharedLanguages: string[];
  modeMatch: boolean;
  availabilityOverlap: boolean;
  timezoneAligned: boolean;
  reasons: string[];
}

export interface PeerMatchFilters {
  query?: string;
  minScore?: number;
  mode?: 'all' | 'Online' | 'In-person' | 'Both';
  language?: 'all' | string;
}

function normalizeList(items?: readonly string[]): string[] {
  if (!items) return [];
  return items
    .map((s) => s.trim())
    .filter(Boolean);
}

function findOverlaps(a: readonly string[], b: readonly string[]): string[] {
  const bLower = new Set(b.map((x) => x.toLowerCase()));
  const seen = new Set<string>();
  const matches: string[] = [];
  for (const item of a) {
    const low = item.toLowerCase();
    // Exact or strong substring overlap (e.g. "UI design" vs "UI/UX Design")
    let matched = bLower.has(low);
    if (!matched) {
      for (const candidate of bLower) {
        if (
          (low.length >= 3 && candidate.includes(low)) ||
          (candidate.length >= 3 && low.includes(candidate))
        ) {
          matched = true;
          break;
        }
      }
    }
    if (matched && !seen.has(low)) {
      seen.add(low);
      matches.push(item);
    }
  }
  return matches;
}

function checkAvailabilityOverlap(a: string, b: string): boolean {
  if (!a.trim() || !b.trim()) return false;
  const tokensA = a
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((t) => t.length >= 3);
  const tokensB = new Set(
    b
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((t) => t.length >= 3)
  );
  return tokensA.some((t) => tokensB.has(t));
}

function checkTimezoneOverlap(a?: string, b?: string): boolean {
  if (!a?.trim() || !b?.trim()) return false;
  const cleanA = a.toLowerCase();
  const cleanB = b.toLowerCase();
  if (cleanA === cleanB) return true;
  const keys = ['pst', 'est', 'gmt', 'utc', 'ist', 'cet', 'remote', 'global'];
  return keys.some((k) => cleanA.includes(k) && cleanB.includes(k));
}

const LEVEL_RANK: Record<SkillLevel, number> = {
  Beginner: 0,
  Intermediate: 1,
  Advanced: 2,
};

export function computePeerMatchScore(
  currentUser: PeerUserProfile,
  candidate: PeerUserProfile
): PeerMatchResult {
  const myLearn = normalizeList(currentUser.skillsToLearn);
  const myShare = normalizeList(currentUser.skillsToShare);
  const theirLearn = normalizeList(candidate.skillsToLearn);
  const theirShare = normalizeList(candidate.skillsToShare);

  const youLearnTheyShare = findOverlaps(myLearn, theirShare);
  const theyLearnYouShare = findOverlaps(theirLearn, myShare);

  const myInterests = [
    ...normalizeList(currentUser.interests),
    ...normalizeList(currentUser.projectInterests),
  ];
  const theirInterests = [
    ...normalizeList(candidate.interests),
    ...normalizeList(candidate.projectInterests),
  ];
  const sharedInterests = findOverlaps(myInterests, theirInterests);

  const sharedLanguages = findOverlaps(
    normalizeList(currentUser.languages),
    normalizeList(candidate.languages)
  );

  const modeMatch =
    currentUser.modePreference === 'Both' ||
    candidate.modePreference === 'Both' ||
    currentUser.modePreference === candidate.modePreference;

  const availabilityOverlap = checkAvailabilityOverlap(
    currentUser.availability,
    candidate.availability
  );

  const timezoneAligned = checkTimezoneOverlap(
    currentUser.locationTimezone,
    candidate.locationTimezone
  );

  let score = 46; // Baseline compatibility for active community peers
  const reasons: string[] = [];

  if (youLearnTheyShare.length > 0 && theyLearnYouShare.length > 0) {
    score += Math.min(34, 24 + (youLearnTheyShare.length + theyLearnYouShare.length) * 4);
    reasons.push(
      `Mutual skill swap: ${youLearnTheyShare[0]} ↔ ${theyLearnYouShare[0]}`
    );
  } else if (youLearnTheyShare.length > 0) {
    score += Math.min(22, 14 + youLearnTheyShare.length * 4);
    reasons.push(`Shares ${youLearnTheyShare.join(', ')} you want to learn`);
  } else if (theyLearnYouShare.length > 0) {
    score += Math.min(18, 12 + theyLearnYouShare.length * 3);
    reasons.push(`Wants to learn ${theyLearnYouShare.join(', ')} that you share`);
  }

  if (sharedInterests.length > 0) {
    score += Math.min(10, sharedInterests.length * 4);
    reasons.push(`Shared interests: ${sharedInterests.slice(0, 2).join(', ')}`);
  }

  if (sharedLanguages.length > 0) {
    score += 5;
    reasons.push(`Speaks ${sharedLanguages[0]}`);
  }

  if (modeMatch) {
    score += 4;
  }

  if (availabilityOverlap) {
    score += 4;
    reasons.push('Overlapping weekly availability');
  }

  if (timezoneAligned) {
    score += 3;
  }

  const levelDiff = Math.abs(
    (LEVEL_RANK[currentUser.skillLevel] ?? 1) - (LEVEL_RANK[candidate.skillLevel] ?? 1)
  );
  if (levelDiff <= 1) {
    score += 2;
  }

  // Keep blank/newly registered accounts ranked below peers with populated skills & sessions
  if (theirShare.length === 0 && theirLearn.length === 0) {
    score -= 10;
  } else if (theirShare.length === 0 || theirLearn.length === 0) {
    score -= 4;
  }

  if (candidate.sessionsHosted === 0) {
    score -= 3;
  }

  // Clamp cleanly into 42..98
  const clampedScore = Math.max(42, Math.min(98, Math.round(score)));

  if (reasons.length === 0) {
    reasons.push(
      `Active ${candidate.skillLevel.toLowerCase()} peer sharing ${theirShare[0] || 'peer sessions'}`
    );
  }

  return {
    peerId: candidate.id,
    peer: candidate,
    score: clampedScore,
    youLearnTheyShare,
    theyLearnYouShare,
    sharedInterests,
    sharedLanguages,
    modeMatch,
    availabilityOverlap,
    timezoneAligned,
    reasons,
  };
}

export function rankMatchingPeers(
  currentUser: PeerUserProfile,
  peers: readonly PeerUserProfile[],
  filters?: PeerMatchFilters
): PeerMatchResult[] {
  const query = (filters?.query ?? '').trim().toLowerCase();
  const minScore = filters?.minScore ?? 0;
  const mode = filters?.mode ?? 'all';
  const language = filters?.language ?? 'all';

  return peers
    .filter((p) => p.id !== currentUser.id)
    .map((peer) => computePeerMatchScore(currentUser, peer))
    .filter((m) => {
      if (m.score < minScore) return false;
      if (
        mode !== 'all' &&
        m.peer.modePreference !== mode &&
        m.peer.modePreference !== 'Both'
      ) {
        return false;
      }
      if (
        language !== 'all' &&
        !m.peer.languages.some((l) => l.toLowerCase() === language.toLowerCase())
      ) {
        return false;
      }
      if (query) {
        const haystack = [
          m.peer.name,
          m.peer.bio,
          ...m.peer.skillsToLearn,
          ...m.peer.skillsToShare,
          ...(m.peer.interests ?? []),
          ...(m.peer.projectInterests ?? []),
          m.peer.locationTimezone ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    })
    .sort((a, b) => b.score - a.score);
}

// ---------------------------------------------------------------------------
// Project Showcase Types & Helpers
// ---------------------------------------------------------------------------
export const PROJECT_STATUSES = ['Idea', 'In progress', 'Completed'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export interface ProjectComment {
  id: string;
  projectId: string;
  authorPeerId: string;
  authorName: string;
  authorPhotoUrl: string;
  kind: 'comment' | 'feedback';
  body: string;
  createdAt: string;
}

export interface PeerProject {
  id: string;
  creatorPeerId: string;
  creatorName: string;
  creatorPhotoUrl: string;
  title: string;
  description: string;
  skillsUsed: string[];
  coverImage: string;
  screenshots: string[];
  demoVideoUrl: string;
  githubUrl: string;
  liveDemoUrl: string;
  status: ProjectStatus;
  collaborators: string[];
  learningJourney: string;
  relatedSessionTitle: string;
  featured: boolean;
  likesCount: number;
  likedByMe: boolean;
  groupId?: string | null;
  aiVerificationReport?: {
    model: string;
    verifiedAt: string;
    githubUrl?: string;
    filesAnalyzed: string[];
    overallScore: number;
    verificationStatus: 'verified' | 'needs_review' | 'flagged';
    summary: string;
    categoryScores: Record<string, number>;
    criticalIssues: Array<{
      title: string;
      severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
      file?: string;
      description: string;
      recommendation?: string;
    }>;
  } | null;
  comments: ProjectComment[];
  createdAt: string;
}

export interface ProjectFormInput {
  title: string;
  description: string;
  skillsUsedText: string;
  coverImage: string;
  demoVideoUrl: string;
  githubUrl: string;
  liveDemoUrl: string;
  status: ProjectStatus;
  collaboratorsText: string;
  learningJourney: string;
  relatedSessionTitle: string;
}

export function validateProjectForm(input: ProjectFormInput): {
  valid: boolean;
  errors: Partial<Record<keyof ProjectFormInput, string>>;
} {
  const errors: Partial<Record<keyof ProjectFormInput, string>> = {};
  if (input.title.trim().length < 4) {
    errors.title = 'Enter a project title (at least 4 characters).';
  }
  if (input.description.trim().length < 16) {
    errors.description = 'Describe what you built and why (at least 16 characters).';
  }
  const skills = input.skillsUsedText
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (skills.length === 0) {
    errors.skillsUsedText = 'Add at least one skill used (comma-separated).';
  }
  if (input.learningJourney.trim().length < 12) {
    errors.learningJourney = 'Share at least one short takeaway from your learning journey.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export function filterProjects(
  projects: readonly PeerProject[],
  tab: 'featured' | 'trending' | 'matched' | 'mine',
  currentUserId: string,
  matchedPeerIds: readonly string[],
  query = ''
): PeerProject[] {
  const q = query.trim().toLowerCase();
  const base = projects.filter((p) => {
    if (!q) return true;
    const hay = [
      p.title,
      p.description,
      p.creatorName,
      p.status,
      ...p.skillsUsed,
      p.learningJourney,
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });

  if (tab === 'mine') {
    return base.filter((p) => p.creatorPeerId === currentUserId);
  }
  if (tab === 'matched') {
    const matchedSet = new Set(matchedPeerIds);
    return base.filter((p) => matchedSet.has(p.creatorPeerId));
  }
  if (tab === 'trending') {
    return [...base].sort(
      (a, b) =>
        b.likesCount + b.comments.length * 2 - (a.likesCount + a.comments.length * 2)
    );
  }
  // featured
  return [...base].sort((a, b) => Number(b.featured) - Number(a.featured) || b.likesCount - a.likesCount);
}

// ---------------------------------------------------------------------------
// Community Groups Types & Helpers
// ---------------------------------------------------------------------------
export const GROUP_CATEGORIES = [
  'Skills',
  'Interests',
  'College',
  'Location',
  'Career goals',
  'Projects',
  'Exam preparation',
  'Study topics',
] as const;

export type GroupCategory = (typeof GROUP_CATEGORIES)[number];

export interface GroupPinnedResource {
  id: string;
  title: string;
  url: string;
  addedBy: string;
}

export interface GroupMember {
  userId: string;
  name: string;
  photoUrl: string;
  role: 'host' | 'admin' | 'moderator' | 'member';
  status: 'member' | 'pending';
}

export interface CommunityAdminRankingEntry {
  rank: number;
  userId: string;
  name: string;
  photoUrl: string;
  role: 'host' | 'admin' | 'moderator' | 'member';
  totalPoints: number;
  leadership: number;
  technical: number;
  teaching: number;
  projectsCount: number;
  sessionsHostedCount: number;
}

export interface CommunityRecordingItem {
  id: string;
  groupId: string;
  sessionId?: string | null;
  hostUserId: string;
  hostName: string;
  title: string;
  recordingUrl: string;
  durationSeconds: number;
  reviewStatus: 'pending' | 'approved' | 'flagged';
  reviewNote: string;
  createdAt: string;
}

export interface CommunityAdminInsights {
  rankings: CommunityAdminRankingEntry[];
  recordings: CommunityRecordingItem[];
  recentCreditEvents: Array<{
    id: string;
    userId: string;
    userName: string;
    category: 'leadership' | 'technical' | 'teaching';
    points: number;
    reason: string;
    createdAt: string;
  }>;
}

export interface GroupPostItem {
  id: string;
  authorPeerId: string;
  authorName: string;
  authorPhotoUrl: string;
  body: string;
  pinned: boolean;
  createdAt: string;
}

export interface GroupChatItem {
  id: string;
  senderPeerId: string;
  senderName: string;
  body: string;
  timestamp: string;
}

export interface CommunityGroup {
  id: string;
  creatorPeerId: string;
  creatorName: string;
  name: string;
  category: GroupCategory;
  groupKind?: 'normal' | 'institute';
  description: string;
  accessType: 'Public' | 'Private';
  locationOrCollege: string;
  pinnedResources: GroupPinnedResource[];
  members: GroupMember[];
  pendingRequests: GroupMember[];
  posts: GroupPostItem[];
  chat: GroupChatItem[];
  adminInsights?: CommunityAdminInsights | null;
  createdAt: string;
}

export interface GroupFormInput {
  name: string;
  category: GroupCategory;
  groupKind?: 'normal' | 'institute';
  description: string;
  accessType: 'Public' | 'Private';
  locationOrCollege: string;
}

export function validateGroupForm(input: GroupFormInput): {
  valid: boolean;
  errors: Partial<Record<keyof GroupFormInput, string>>;
} {
  const errors: Partial<Record<keyof GroupFormInput, string>> = {};
  if (input.name.trim().length < 4) {
    errors.name = 'Give your group a clear name (at least 4 characters).';
  }
  if (input.description.trim().length < 14) {
    errors.description = 'Describe who this group is for (at least 14 characters).';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export function filterGroups(
  groups: readonly CommunityGroup[],
  category: 'all' | GroupCategory,
  access: 'all' | 'Public' | 'Private',
  query = ''
): CommunityGroup[] {
  const q = query.trim().toLowerCase();
  return groups.filter((g) => {
    if (category !== 'all' && g.category !== category) return false;
    if (access !== 'all' && g.accessType !== access) return false;
    if (q) {
      const hay = `${g.name} ${g.description} ${g.category} ${g.locationOrCollege}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

// ---------------------------------------------------------------------------
// Deterministic Seed Data (Founding Peer Riya + Projects + Community Groups)
// ---------------------------------------------------------------------------
export const RIYA_SEED_PEER: PeerUserProfile = {
  id: 'peer-riya',
  email: 'riya@peergroup.community',
  name: 'Riya Kapoor',
  photoUrl: ASSET_RIYA_AVATAR,
  bio: 'Product designer obsessed with accessible dark-mode design systems, motion micro-interactions, and learning production JavaScript & React.',
  participationFocus: 'both',
  skillsToLearn: ['JavaScript', 'React', 'TypeScript'],
  skillsToShare: ['UI/UX Design', 'Figma Prototyping', 'Design Systems'],
  skillLevel: 'Intermediate',
  experience: '5+ years shipping SaaS design systems & peer critiques',
  languages: ['English', 'Hindi'],
  availability: 'Weekdays 18:00–21:00 · Sat 10:00–14:00 PST',
  modePreference: 'Both',
  locationTimezone: 'Bengaluru · PST/IST overlap',
  learningPreferences: 'Live Figma-to-code pairing and project critiques',
  interests: ['Design Systems', 'Frontend Craft', 'Accessibility'],
  projectInterests: ['Component Libraries', 'Interactive Prototypes'],
  sessionsHosted: 19,
  sessionsAttended: 14,
  ratingPlaceholder: '4.9 ★ (27 peer reviews)',
  badges: ['Helpful Peer', 'Knowledge Sharer', 'Community Builder'],
  onboardingCompleted: true,
};

export const SEED_PROJECTS: readonly PeerProject[] = [
  {
    id: 'proj-aether-ui',
    creatorPeerId: 'peer-riya',
    creatorName: 'Riya Kapoor',
    creatorPhotoUrl: ASSET_RIYA_AVATAR,
    title: 'Aether UI — Accessible Dark Design System',
    description:
      'A WCAG AA dark-mode Figma token kit and Tailwind v4 component library built with feedback from three weekly PeerGroup design critiques.',
    skillsUsed: ['UI/UX Design', 'Design Systems', 'Figma Prototyping', 'Accessibility'],
    coverImage: ASSET_PROJECT_DESIGN,
    screenshots: [ASSET_PROJECT_DESIGN],
    demoVideoUrl: 'https://peergroup.community/demos/aether-ui',
    githubUrl: 'https://github.com/peergroup-community/aether-ui',
    liveDemoUrl: 'https://aether-ui.peergroup.community',
    status: 'Completed',
    collaborators: ['Maya Lin', 'Arjun Mehta'],
    learningJourney:
      'Started with contrast issues on translucent dark surfaces; pairing with frontend peers taught me how to map Figma variables directly to CSS custom properties.',
    relatedSessionTitle: 'UI Design Critique Circle',
    featured: true,
    likesCount: 42,
    likedByMe: false,
    createdAt: '2d ago',
    comments: [
      {
        id: 'pc-1',
        projectId: 'proj-aether-ui',
        authorPeerId: 'peer-arjun',
        authorName: 'Arjun Mehta',
        authorPhotoUrl: '/src/assets/images/peer_arjun_mehta_1796937481174.jpg',
        kind: 'feedback',
        body: 'The keyboard focus-ring contrast across the modal surfaces is razor sharp. Shipping these tokens into my React starter tonight.',
        createdAt: '1d ago',
      },
    ],
  },
  {
    id: 'proj-peerflow-canvas',
    creatorPeerId: 'peer-arjun',
    creatorName: 'Arjun Mehta',
    creatorPhotoUrl: '/src/assets/images/peer_arjun_mehta_1796937481174.jpg',
    title: 'PeerFlow — Collaborative Architecture Canvas',
    description:
      'Real-time multiplayer architecture diagramming board built over WebSockets so peer study groups can sketch APIs and databases live.',
    skillsUsed: ['TypeScript', 'React', 'WebSockets', 'System Design'],
    coverImage: ASSET_PROJECT_CANVAS,
    screenshots: [ASSET_PROJECT_CANVAS],
    demoVideoUrl: 'https://peergroup.community/demos/peerflow',
    githubUrl: 'https://github.com/peergroup-community/peerflow-canvas',
    liveDemoUrl: 'https://peerflow.peergroup.community',
    status: 'In progress',
    collaborators: ['Daniel Okafor', 'Riya Kapoor'],
    learningJourney:
      'Learned conflict-free state syncing and pointer throttling while building alongside peers in the System Design sprint group.',
    relatedSessionTitle: 'JavaScript for Beginners',
    featured: true,
    likesCount: 36,
    likedByMe: false,
    createdAt: '4d ago',
    comments: [
      {
        id: 'pc-2',
        projectId: 'proj-peerflow-canvas',
        authorPeerId: 'peer-daniel',
        authorName: 'Daniel Okafor',
        authorPhotoUrl: '/src/assets/images/peer_daniel_okafor_1796937483974.jpg',
        kind: 'comment',
        body: 'Love the live cursor trails. Happy to pair on PostgreSQL snapshot persistence next weekend.',
        createdAt: '2d ago',
      },
    ],
  },
  {
    id: 'proj-synapse-study',
    creatorPeerId: 'peer-maya',
    creatorName: 'Maya Lin',
    creatorPhotoUrl: '/src/assets/images/peer_maya_lin_1796937481261.jpg',
    title: 'Synapse — Spaced Repetition Study Studio',
    description:
      'Visual learning retention planner that turns peer session notes into timed review schedules with weekly streak insights.',
    skillsUsed: ['UI/UX Design', 'React', 'Data Visualization'],
    coverImage: ASSET_PROJECT_PLANNER,
    screenshots: [ASSET_PROJECT_PLANNER],
    demoVideoUrl: 'https://peergroup.community/demos/synapse',
    githubUrl: 'https://github.com/peergroup-community/synapse-study',
    liveDemoUrl: 'https://synapse.peergroup.community',
    status: 'Completed',
    collaborators: ['Sofia Alvarez'],
    learningJourney:
      'Built this after noticing how quickly I forgot Spanish vocabulary between circles—now our whole conversation group reviews decks together.',
    relatedSessionTitle: 'Spanish Conversation Circle',
    featured: true,
    likesCount: 29,
    likedByMe: false,
    createdAt: '6d ago',
    comments: [],
  },
  {
    id: 'proj-sql-visualizer',
    creatorPeerId: 'peer-daniel',
    creatorName: 'Daniel Okafor',
    creatorPhotoUrl: '/src/assets/images/peer_daniel_okafor_1796937483974.jpg',
    title: 'QueryLens — PostgreSQL Plan Explorer',
    description:
      'Interactive EXPLAIN ANALYZE visual debugger designed for backend peers preparing for technical interviews and database scaling.',
    skillsUsed: ['PostgreSQL', 'Python', 'System Design'],
    coverImage: ASSET_PROJECT_SYSTEMS,
    screenshots: [ASSET_PROJECT_SYSTEMS],
    demoVideoUrl: '',
    githubUrl: 'https://github.com/peergroup-community/querylens',
    liveDemoUrl: '',
    status: 'Idea',
    collaborators: [],
    learningJourney:
      'Looking for 1–2 frontend peers to collaborate on rendering tree-node cost breakdowns cleanly on mobile.',
    relatedSessionTitle: 'Python Data Pipelines & Clean APIs',
    featured: false,
    likesCount: 18,
    likedByMe: false,
    createdAt: '1w ago',
    comments: [],
  },
];

export const SEED_COMMUNITY_GROUPS: readonly CommunityGroup[] = [
  {
    id: 'grp-design-code-swap',
    creatorPeerId: 'peer-riya',
    creatorName: 'Riya Kapoor',
    name: 'Design-to-Code Peer Builders',
    category: 'Projects',
    description:
      'Product designers learning React/TypeScript paired with engineers sharpening visual hierarchy, spacing, and accessible UI craft.',
    accessType: 'Public',
    locationOrCollege: 'Global · Online + Bengaluru/SF meetups',
    pinnedResources: [
      {
        id: 'res-1',
        title: 'WCAG AA Dark-Mode Contrast Checklist',
        url: 'https://www.w3.org/WAI/WCAG21/quickref/',
        addedBy: 'Riya Kapoor',
      },
      {
        id: 'res-2',
        title: 'Figma Tokens to Tailwind v4 Starter Repo',
        url: 'https://github.com/peergroup-community/aether-ui',
        addedBy: 'Arjun Mehta',
      },
    ],
    members: [
      {
        userId: 'peer-riya',
        name: 'Riya Kapoor',
        photoUrl: ASSET_RIYA_AVATAR,
        role: 'host',
        status: 'member',
      },
      {
        userId: 'peer-arjun',
        name: 'Arjun Mehta',
        photoUrl: '/src/assets/images/peer_arjun_mehta_1796937481174.jpg',
        role: 'moderator',
        status: 'member',
      },
      {
        userId: 'peer-maya',
        name: 'Maya Lin',
        photoUrl: '/src/assets/images/peer_maya_lin_1796937481261.jpg',
        role: 'member',
        status: 'member',
      },
    ],
    pendingRequests: [],
    posts: [
      {
        id: 'gp-1',
        authorPeerId: 'peer-riya',
        authorName: 'Riya Kapoor',
        authorPhotoUrl: ASSET_RIYA_AVATAR,
        body: 'Welcome to this week’s build sprint! Drop your Figma frame or PR link below if you want a 15-minute live peer critique on Thursday.',
        pinned: true,
        createdAt: '3h ago',
      },
    ],
    chat: [
      {
        id: 'gc-1',
        senderPeerId: 'peer-riya',
        senderName: 'Riya Kapoor',
        body: 'Anyone free tonight to trade 30 min of Figma auto-layout for TypeScript generics?',
        timestamp: '18:10',
      },
      {
        id: 'gc-2',
        senderPeerId: 'peer-arjun',
        senderName: 'Arjun Mehta',
        body: 'Count me in! Let’s spin up a quick study room right after the 19:00 session.',
        timestamp: '18:14',
      },
    ],
    createdAt: '2w ago',
  },
  {
    id: 'grp-fullstack-interview',
    creatorPeerId: 'peer-daniel',
    creatorName: 'Daniel Okafor',
    name: 'System Design & Backend Career Circle',
    category: 'Career goals',
    description:
      'Weekly mock architecture interviews, distributed database breakdowns, and peer resume reviews for backend & full-stack roles.',
    accessType: 'Private',
    locationOrCollege: 'Global · PST & GMT evenings',
    pinnedResources: [
      {
        id: 'res-3',
        title: 'PostgreSQL Indexing & Query Planning Field Guide',
        url: 'https://www.postgresql.org/docs/current/indexes.html',
        addedBy: 'Daniel Okafor',
      },
    ],
    members: [
      {
        userId: 'peer-daniel',
        name: 'Daniel Okafor',
        photoUrl: '/src/assets/images/peer_daniel_okafor_1796937483974.jpg',
        role: 'host',
        status: 'member',
      },
      {
        userId: 'peer-arjun',
        name: 'Arjun Mehta',
        photoUrl: '/src/assets/images/peer_arjun_mehta_1796937481174.jpg',
        role: 'member',
        status: 'member',
      },
    ],
    pendingRequests: [
      {
        userId: 'peer-sofia',
        name: 'Sofia Alvarez',
        photoUrl: '/src/assets/images/peer_sofia_alvarez_1796937482614.jpg',
        role: 'member',
        status: 'pending',
      },
    ],
    posts: [
      {
        id: 'gp-2',
        authorPeerId: 'peer-daniel',
        authorName: 'Daniel Okafor',
        authorPhotoUrl: '/src/assets/images/peer_daniel_okafor_1796937483974.jpg',
        body: 'Saturday’s mock prompt: Design a real-time rate-limited notification fanout pipeline for 500k concurrent peers.',
        pinned: true,
        createdAt: '1d ago',
      },
    ],
    chat: [
      {
        id: 'gc-3',
        senderPeerId: 'peer-daniel',
        senderName: 'Daniel Okafor',
        body: 'Uploaded the latency estimation worksheet to Pinned Resources.',
        timestamp: '14:22',
      },
    ],
    createdAt: '3w ago',
  },
  {
    id: 'grp-polyglot-speaking',
    creatorPeerId: 'peer-sofia',
    creatorName: 'Sofia Alvarez',
    name: 'Daily Spanish & Speaking Fluency Club',
    category: 'Skills',
    description:
      'Friendly zero-judgment 20-minute speaking circles, podcast shadow practice, and vocabulary decks shared across time zones.',
    accessType: 'Public',
    locationOrCollege: 'Madrid / Americas / Remote',
    pinnedResources: [
      {
        id: 'res-4',
        title: '100 High-Frequency Storytelling Connectors (ES/EN)',
        url: 'https://peergroup.community/resources/spanish-connectors',
        addedBy: 'Sofia Alvarez',
      },
    ],
    members: [
      {
        userId: 'peer-sofia',
        name: 'Sofia Alvarez',
        photoUrl: '/src/assets/images/peer_sofia_alvarez_1796937482614.jpg',
        role: 'host',
        status: 'member',
      },
      {
        userId: 'peer-maya',
        name: 'Maya Lin',
        photoUrl: '/src/assets/images/peer_maya_lin_1796937481261.jpg',
        role: 'member',
        status: 'member',
      },
    ],
    pendingRequests: [],
    posts: [
      {
        id: 'gp-3',
        authorPeerId: 'peer-sofia',
        authorName: 'Sofia Alvarez',
        authorPhotoUrl: '/src/assets/images/peer_sofia_alvarez_1796937482614.jpg',
        body: 'This week’s prompt: Describe a project you recently built in 5 Spanish sentences—peers will reply with natural phrasing tips!',
        pinned: false,
        createdAt: '6h ago',
      },
    ],
    chat: [
      {
        id: 'gc-4',
        senderPeerId: 'peer-sofia',
        senderName: 'Sofia Alvarez',
        body: '¡Bienvenidos! Tonight’s breakout rooms start at 18:00.',
        timestamp: '16:40',
      },
    ],
    createdAt: '1m ago',
  },
  {
    id: 'grp-campus-cs-sprint',
    creatorPeerId: 'peer-arjun',
    creatorName: 'Arjun Mehta',
    name: 'CS Algorithms & Exam Prep Guild',
    category: 'Exam preparation',
    description:
      'Structured Pomodoro problem-solving cohorts for university CS exams, graph theory, dynamic programming, and collaborative cheat sheets.',
    accessType: 'Public',
    locationOrCollege: 'Inter-University Cohort · Online',
    pinnedResources: [
      {
        id: 'res-5',
        title: 'Graph & DP Pattern Cheat Sheet',
        url: 'https://peergroup.community/resources/algo-patterns',
        addedBy: 'Arjun Mehta',
      },
    ],
    members: [
      {
        userId: 'peer-arjun',
        name: 'Arjun Mehta',
        photoUrl: '/src/assets/images/peer_arjun_mehta_1796937481174.jpg',
        role: 'host',
        status: 'member',
      },
      {
        userId: 'peer-daniel',
        name: 'Daniel Okafor',
        photoUrl: '/src/assets/images/peer_daniel_okafor_1796937483974.jpg',
        role: 'member',
        status: 'member',
      },
    ],
    pendingRequests: [],
    posts: [
      {
        id: 'gp-4',
        authorPeerId: 'peer-arjun',
        authorName: 'Arjun Mehta',
        authorPhotoUrl: '/src/assets/images/peer_arjun_mehta_1796937481174.jpg',
        body: 'Sunday 2-hour live mock exam walkthrough is open—drop the two hardest DP problems you want us to trace step by step.',
        pinned: false,
        createdAt: '2d ago',
      },
    ],
    chat: [],
    createdAt: '1m ago',
  },
];
