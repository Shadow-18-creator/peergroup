import type { ParticipationFocus } from './peergroup';

export type SkillLevel = 'Beginner' | 'Intermediate' | 'Advanced';
export type SessionModePreference = 'Online' | 'In-person' | 'Both';
export type SessionAccessType = 'Public' | 'Approval-based';
export type SessionPriceType = 'Free' | 'Paid';
export type DateFilterValue = 'all' | 'today' | 'week' | 'upcoming';

export interface PeerCertificate {
  id: string;
  title: string;
  issuer: string;
  issuedDate: string;
  credentialUrl?: string;
  fileUrl: string;
  fileName: string;
  mimeType: string;
}

export interface PeerUserProfile {
  id: string;
  email: string;
  name: string;
  photoUrl: string;
  bio: string;
  participationFocus: ParticipationFocus;
  skillsToLearn: string[];
  skillsToShare: string[];
  skillLevel: SkillLevel;
  experience: string;
  languages: string[];
  availability: string;
  modePreference: SessionModePreference;
  locationTimezone?: string;
  college?: string;
  linkedinUrl?: string;
  githubUrl?: string;
  learningPreferences?: string;
  interests?: string[];
  projectInterests?: string[];
  sessionsHosted: number;
  sessionsAttended: number;
  ratingPlaceholder: string;
  badges: string[];
  certificates?: PeerCertificate[];
  communityCredits?: Array<{
    groupId: string;
    groupName: string;
    totalPoints: number;
    leadership: number;
    technical: number;
    teaching: number;
  }>;
  onboardingCompleted: boolean;
}

export interface PeerSession {
  id: string;
  title: string;
  description: string;
  topic: string;
  hostPeerId: string;
  hostName: string;
  hostPhotoUrl: string;
  date: string; // YYYY-MM-DD
  dateLabel: string;
  dateBucket: Exclude<DateFilterValue, 'all'>;
  time: string;
  durationMinutes: number;
  skillLevel: SkillLevel;
  language: string;
  maxParticipants: number;
  participantsCount: number;
  mode: 'Online' | 'In-person';
  locationDetail: string;
  accessType: SessionAccessType;
  priceType: SessionPriceType;
  priceLabel: string;
  isLiveNow?: boolean;
  groupId?: string | null;
}

export interface PeerMessage {
  id: string;
  fromPeerId: string;
  fromName: string;
  fromPhotoUrl: string;
  preview: string;
  timestamp: string;
  unread: boolean;
}

export interface PeerNotification {
  id: string;
  text: string;
  timestamp: string;
  category: 'session' | 'peer' | 'profile';
}

export interface SessionFilters {
  query: string;
  priceType: 'all' | SessionPriceType;
  skillLevel: 'all' | SkillLevel;
  language: 'all' | string;
  dateBucket: DateFilterValue;
}

export interface AuthFormInput {
  email: string;
  password: string;
  confirmPassword?: string;
}

export interface AuthValidationResult {
  valid: boolean;
  errors: {
    email?: string;
    password?: string;
    confirmPassword?: string;
  };
}

export interface HostSessionFormInput {
  title: string;
  description: string;
  topic: string;
  date: string;
  time: string;
  durationMinutes: number;
  skillLevel: SkillLevel;
  language: string;
  maxParticipants: number;
  mode: 'Online' | 'In-person';
  accessType: SessionAccessType;
}

export interface HostSessionValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof HostSessionFormInput, string>>;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const SUGGESTED_SKILLS = [
  'JavaScript',
  'TypeScript',
  'React',
  'UI/UX Design',
  'Figma',
  'Python',
  'Data Visualization',
  'Spanish Conversation',
  'Acoustic Guitar',
  'System Design',
  'Public Speaking',
  'SQL & Databases',
] as const;

export const AVAILABLE_LANGUAGES = [
  'English',
  'Spanish',
  'Hindi',
  'Mandarin',
  'French',
  'German',
] as const;

export const SEED_PEERS: readonly PeerUserProfile[] = [
  {
    id: 'peer-arjun',
    email: 'arjun.mehta@peergroup.community',
    name: 'Arjun Mehta',
    photoUrl: '/src/assets/images/peer_arjun_mehta_1796937481174.jpg',
    bio: 'Frontend engineer who enjoys breaking down JavaScript fundamentals, async patterns, and clean architecture with fellow peers.',
    participationFocus: 'both',
    skillsToLearn: ['Rust', 'Audio Synthesis', 'Spanish Conversation'],
    skillsToShare: ['JavaScript', 'React', 'TypeScript'],
    skillLevel: 'Advanced',
    experience: '6 years building web products & mentoring open-source contributors',
    languages: ['English', 'Hindi'],
    availability: 'Weekday evenings & Saturday mornings (PST)',
    modePreference: 'Online',
    sessionsHosted: 24,
    sessionsAttended: 19,
    ratingPlaceholder: '4.9 / 5.0 · Peer feedback preview',
    badges: ['Founding Session Host', '20+ Live Circles', 'Clear Explainer'],
    onboardingCompleted: true,
  },
  {
    id: 'peer-maya',
    email: 'maya.lin@peergroup.community',
    name: 'Maya Lin',
    photoUrl: '/src/assets/images/peer_maya_lin_1796937481261.jpg',
    bio: 'Product designer exploring creative coding and sharing design systems, typography craft, and Figma prototyping workflows.',
    participationFocus: 'both',
    skillsToLearn: ['WebGL Shaders', 'TypeScript', 'Motion Design'],
    skillsToShare: ['UI/UX Design', 'Figma', 'Design Systems'],
    skillLevel: 'Intermediate',
    experience: '4 years designing consumer tools and running peer design critiques',
    languages: ['English', 'Mandarin'],
    availability: 'Tue/Thu evenings & Sunday afternoons',
    modePreference: 'Both',
    sessionsHosted: 15,
    sessionsAttended: 27,
    ratingPlaceholder: '5.0 / 5.0 · Peer feedback preview',
    badges: ['Design Critique Host', 'Active Co-Learner', 'Community Builder'],
    onboardingCompleted: true,
  },
  {
    id: 'peer-sofia',
    email: 'sofia.alvarez@peergroup.community',
    name: 'Sofia Alvarez',
    photoUrl: '/src/assets/images/peer_sofia_alvarez_1796937482614.jpg',
    bio: 'Bilingual conversation host and acoustic guitarist learning Python automation while hosting relaxed language and music circles.',
    participationFocus: 'both',
    skillsToLearn: ['Python', 'Data Visualization', 'Product Strategy'],
    skillsToShare: ['Spanish Conversation', 'Acoustic Guitar', 'Public Speaking'],
    skillLevel: 'Intermediate',
    experience: '5 years leading conversational language clubs & creative workshops',
    languages: ['Spanish', 'English'],
    availability: 'Flexible weekday afternoons & weekends',
    modePreference: 'Both',
    sessionsHosted: 31,
    sessionsAttended: 14,
    ratingPlaceholder: '4.9 / 5.0 · Peer feedback preview',
    badges: ['Language Circle Host', 'Warm Welcome', '30+ Sessions Shared'],
    onboardingCompleted: true,
  },
  {
    id: 'peer-daniel',
    email: 'daniel.okafor@peergroup.community',
    name: 'Daniel Okafor',
    photoUrl: '/src/assets/images/peer_daniel_okafor_1796937483974.jpg',
    bio: 'Data scientist and distributed systems enthusiast who hosts hands-on SQL and system design study rooms while learning UI craft.',
    participationFocus: 'both',
    skillsToLearn: ['UI/UX Design', 'Figma', 'French'],
    skillsToShare: ['Python', 'SQL & Databases', 'System Design'],
    skillLevel: 'Advanced',
    experience: '7 years in analytics engineering and technical study groups',
    languages: ['English', 'French'],
    availability: 'Mon/Wed evenings & Saturdays',
    modePreference: 'Online',
    sessionsHosted: 18,
    sessionsAttended: 22,
    ratingPlaceholder: '4.8 / 5.0 · Peer feedback preview',
    badges: ['Study Room Anchor', 'Deep-Dive Host', 'Peer Mentor'],
    onboardingCompleted: true,
  },
];

export const SEED_SESSIONS: readonly PeerSession[] = [
  {
    id: 'session-js-beginners',
    title: 'JavaScript for Beginners',
    description:
      'Interactive walkthrough of functions, async basics, and live Q&A with fellow peers. Bring a question or pair up on small exercises.',
    topic: 'JavaScript',
    hostPeerId: 'peer-arjun',
    hostName: 'Arjun Mehta',
    hostPhotoUrl: '/src/assets/images/peer_arjun_mehta_1796937481174.jpg',
    date: '2026-12-10',
    dateLabel: 'Today',
    dateBucket: 'today',
    time: '18:00',
    durationMinutes: 60,
    skillLevel: 'Beginner',
    language: 'English',
    maxParticipants: 25,
    participantsCount: 18,
    mode: 'Online',
    locationDetail: 'Live PeerGroup Room #14',
    accessType: 'Public',
    priceType: 'Free',
    priceLabel: 'Free',
    isLiveNow: true,
  },
  {
    id: 'session-figma-systems',
    title: 'Figma Component Architecture Lab',
    description:
      'Peer-led co-working studio where we refactor messy component libraries into clean variables, tokens, and responsive auto-layout.',
    topic: 'Figma',
    hostPeerId: 'peer-maya',
    hostName: 'Maya Lin',
    hostPhotoUrl: '/src/assets/images/peer_maya_lin_1796937481261.jpg',
    date: '2026-12-11',
    dateLabel: 'Tomorrow',
    dateBucket: 'week',
    time: '19:30',
    durationMinutes: 75,
    skillLevel: 'Intermediate',
    language: 'English',
    maxParticipants: 12,
    participantsCount: 9,
    mode: 'Online',
    locationDetail: 'Live PeerGroup Studio #06',
    accessType: 'Approval-based',
    priceType: 'Free',
    priceLabel: 'Free',
  },
  {
    id: 'session-spanish-circle',
    title: 'Conversational Spanish Coffee Circle',
    description:
      'Relaxed peer conversation room focused on everyday stories, travel phrases, and natural listening practice—no judgment, just momentum.',
    topic: 'Spanish Conversation',
    hostPeerId: 'peer-sofia',
    hostName: 'Sofia Alvarez',
    hostPhotoUrl: '/src/assets/images/peer_sofia_alvarez_1796937482614.jpg',
    date: '2026-12-12',
    dateLabel: 'This Week',
    dateBucket: 'week',
    time: '11:00',
    durationMinutes: 45,
    skillLevel: 'Beginner',
    language: 'Spanish',
    maxParticipants: 10,
    participantsCount: 7,
    mode: 'In-person',
    locationDetail: 'Mission Community Library · Table 3',
    accessType: 'Public',
    priceType: 'Free',
    priceLabel: 'Free',
  },
  {
    id: 'session-sql-study',
    title: 'PostgreSQL Query Tuning Study Room',
    description:
      'Bring slow queries and real schema puzzles. Together we read EXPLAIN plans, test indexes, and compare practical patterns.',
    topic: 'SQL & Databases',
    hostPeerId: 'peer-daniel',
    hostName: 'Daniel Okafor',
    hostPhotoUrl: '/src/assets/images/peer_daniel_okafor_1796937483974.jpg',
    date: '2026-12-14',
    dateLabel: 'This Week',
    dateBucket: 'week',
    time: '17:00',
    durationMinutes: 90,
    skillLevel: 'Advanced',
    language: 'English',
    maxParticipants: 16,
    participantsCount: 11,
    mode: 'Online',
    locationDetail: 'Live PeerGroup Room #09',
    accessType: 'Approval-based',
    priceType: 'Free',
    priceLabel: 'Free',
  },
  {
    id: 'session-react-patterns',
    title: 'Production React & TypeScript Masterclass',
    description:
      'Structured deep-dive led by a masterclass host covering composable state patterns, performance profiling, and accessible architecture.',
    topic: 'React',
    hostPeerId: 'peer-arjun',
    hostName: 'Arjun Mehta',
    hostPhotoUrl: '/src/assets/images/peer_arjun_mehta_1796937481174.jpg',
    date: '2026-12-19',
    dateLabel: 'Upcoming',
    dateBucket: 'upcoming',
    time: '10:00',
    durationMinutes: 120,
    skillLevel: 'Intermediate',
    language: 'English',
    maxParticipants: 30,
    participantsCount: 21,
    mode: 'Online',
    locationDetail: 'Masterclass Stage · Preview',
    accessType: 'Public',
    priceType: 'Paid',
    priceLabel: '$29 · Preview',
  },
  {
    id: 'session-guitar-chords',
    title: 'Acoustic Guitar Fingerpicking Exchange',
    description:
      'Learn two versatile fingerpicking patterns together and trade tips on rhythm, hand posture, and song transitions.',
    topic: 'Acoustic Guitar',
    hostPeerId: 'peer-sofia',
    hostName: 'Sofia Alvarez',
    hostPhotoUrl: '/src/assets/images/peer_sofia_alvarez_1796937482614.jpg',
    date: '2026-12-20',
    dateLabel: 'Upcoming',
    dateBucket: 'upcoming',
    time: '16:30',
    durationMinutes: 60,
    skillLevel: 'Beginner',
    language: 'English',
    maxParticipants: 14,
    participantsCount: 8,
    mode: 'Online',
    locationDetail: 'Live PeerGroup Music Room #02',
    accessType: 'Public',
    priceType: 'Free',
    priceLabel: 'Free',
  },
];

export const SEED_MESSAGES: readonly PeerMessage[] = [
  {
    id: 'msg-1',
    fromPeerId: 'peer-arjun',
    fromName: 'Arjun Mehta',
    fromPhotoUrl: '/src/assets/images/peer_arjun_mehta_1796937481174.jpg',
    preview: 'Welcome to the circle! Bring any async/await question to tonight’s JavaScript room.',
    timestamp: '12m ago',
    unread: true,
  },
  {
    id: 'msg-2',
    fromPeerId: 'peer-maya',
    fromName: 'Maya Lin',
    fromPhotoUrl: '/src/assets/images/peer_maya_lin_1796937481261.jpg',
    preview: 'Saw your profile skills—would love to trade Figma tips for a quick TypeScript review.',
    timestamp: '2h ago',
    unread: true,
  },
  {
    id: 'msg-3',
    fromPeerId: 'peer-sofia',
    fromName: 'Sofia Alvarez',
    fromPhotoUrl: '/src/assets/images/peer_sofia_alvarez_1796937482614.jpg',
    preview: 'Our Saturday Spanish circle still has 3 open spots if you want to drop in.',
    timestamp: 'Yesterday',
    unread: false,
  },
];

export const SEED_NOTIFICATIONS: readonly PeerNotification[] = [
  {
    id: 'notif-1',
    text: 'JavaScript for Beginners hosted by Arjun Mehta is live right now.',
    timestamp: 'Just now',
    category: 'session',
  },
  {
    id: 'notif-2',
    text: 'Maya Lin suggested a skill swap around UI/UX Design and TypeScript.',
    timestamp: '2h ago',
    category: 'peer',
  },
  {
    id: 'notif-3',
    text: 'Tip: Add skills to share on your Peer profile to unlock host recommendations.',
    timestamp: '1d ago',
    category: 'profile',
  },
];

/**
 * Validates mock authentication forms (Login & Create Account).
 * Ready to wrap Supabase Auth or another provider later without changing UI contracts.
 */
export function validateAuthForm(
  mode: 'login' | 'signup',
  input: AuthFormInput
): AuthValidationResult {
  const errors: AuthValidationResult['errors'] = {};
  const email = input.email.trim().toLowerCase();

  if (!email) {
    errors.email = 'Please enter your email address.';
  } else if (!EMAIL_REGEX.test(email)) {
    errors.email = 'Please enter a valid email address.';
  }

  if (!input.password) {
    errors.password = 'Please enter a password.';
  } else if (input.password.length < 8) {
    errors.password = 'Password must be at least 8 characters long.';
  }

  if (mode === 'signup') {
    if (!input.confirmPassword) {
      errors.confirmPassword = 'Please confirm your password.';
    } else if (input.confirmPassword !== input.password) {
      errors.confirmPassword = 'Passwords do not match.';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Computes profile completion percentage (0-100) across key Peer profile attributes.
 */
export function calculateProfileCompletion(profile: PeerUserProfile): number {
  const checks = [
    profile.name.trim().length >= 2,
    profile.photoUrl.trim().length > 0,
    profile.bio.trim().length >= 12,
    profile.skillsToLearn.length > 0,
    profile.skillsToShare.length > 0,
    Boolean(profile.skillLevel),
    profile.languages.length > 0,
    profile.availability.trim().length >= 3,
    Boolean(profile.modePreference),
  ];
  const completed = checks.filter(Boolean).length;
  return Math.round((completed / checks.length) * 100);
}

/**
 * Filters public and approval-based sessions by search query, price, skill level, language, and date bucket.
 */
export function filterSessions(
  sessions: readonly PeerSession[],
  filters: SessionFilters
): PeerSession[] {
  const q = filters.query.trim().toLowerCase();

  return sessions.filter((session) => {
    if (q) {
      const haystack = `${session.title} ${session.topic} ${session.hostName} ${session.description}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    if (filters.priceType !== 'all' && session.priceType !== filters.priceType) {
      return false;
    }

    if (filters.skillLevel !== 'all' && session.skillLevel !== filters.skillLevel) {
      return false;
    }

    if (filters.language !== 'all' && session.language !== filters.language) {
      return false;
    }

    if (filters.dateBucket !== 'all' && session.dateBucket !== filters.dateBucket) {
      return false;
    }

    return true;
  });
}

/**
 * Validates the Host a Free Session form before mock publishing.
 */
export function validateHostSessionForm(
  form: HostSessionFormInput
): HostSessionValidationResult {
  const errors: HostSessionValidationResult['errors'] = {};

  if (form.title.trim().length < 4) {
    errors.title = 'Enter a session title (at least 4 characters).';
  }
  if (form.description.trim().length < 15) {
    errors.description = 'Add a short description (at least 15 characters).';
  }
  if (form.topic.trim().length < 2) {
    errors.topic = 'Specify a topic or skill to share.';
  }
  if (!form.date.trim()) {
    errors.date = 'Choose a session date.';
  }
  if (!form.time.trim()) {
    errors.time = 'Choose a start time.';
  }
  if (!Number.isFinite(form.durationMinutes) || form.durationMinutes < 15 || form.durationMinutes > 240) {
    errors.durationMinutes = 'Duration must be between 15 and 240 minutes.';
  }
  if (!Number.isFinite(form.maxParticipants) || form.maxParticipants < 2 || form.maxParticipants > 100) {
    errors.maxParticipants = 'Maximum participants must be between 2 and 100.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function createInitialUserProfile(
  email: string,
  participationFocus: ParticipationFocus = 'both',
  isReturningDemo = false
): PeerUserProfile {
  const localPart = email.split('@')[0] || 'Peer';
  const prettyName = localPart
    .replace(/[._-]+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

  if (isReturningDemo) {
    return {
      id: 'peer-self',
      email,
      name: prettyName || 'Alex Rivera',
      photoUrl: '',
      bio: 'Curious builder exploring TypeScript, design systems, and live peer study rooms.',
      participationFocus,
      skillsToLearn: ['TypeScript', 'UI/UX Design', 'System Design'],
      skillsToShare: ['JavaScript', 'Public Speaking'],
      skillLevel: 'Intermediate',
      experience: '3 years building web projects and hosting small study groups',
      languages: ['English'],
      availability: 'Weekday evenings & Sunday mornings',
      modePreference: 'Online',
      sessionsHosted: 3,
      sessionsAttended: 7,
      ratingPlaceholder: '4.9 / 5.0 · Peer feedback preview',
      badges: ['Early Peer', 'First Session Hosted'],
      onboardingCompleted: true,
    };
  }

  return {
    id: 'peer-self',
    email,
    name: prettyName,
    photoUrl: '',
    bio: '',
    participationFocus,
    skillsToLearn: [],
    skillsToShare: [],
    skillLevel: 'Beginner',
    experience: 'New to PeerGroup community',
    languages: ['English'],
    availability: '',
    modePreference: 'Online',
    sessionsHosted: 0,
    sessionsAttended: 0,
    ratingPlaceholder: 'New Peer · Ratings unlock after your first hosted session',
    badges: ['Founding Peer'],
    onboardingCompleted: false,
  };
}

export function getInitials(name: string): string {
  const cleaned = name.replace(/\([^)]*\)/g, '').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
