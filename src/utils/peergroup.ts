export type ParticipationFocus = 'learn' | 'share' | 'both';

export type ModalTrigger =
  | 'login'
  | 'signup'
  | 'share'
  | 'live-session'
  | 'join'
  | 'free-public'
  | 'group-study'
  | 'private-sessions'
  | 'paid-masterclasses';

export interface StoryBeat {
  id: number;
  indexLabel: string;
  headline: string;
  body: string;
  gradientFrom: string;
  gradientTo: string;
  accentGlow: string;
  networkCaption: string;
}

export interface HowItWorksStep {
  number: string;
  title: string;
  description: string;
  detail: string;
}

export interface SessionTypeItem {
  id: Exclude<ModalTrigger, 'login' | 'signup' | 'share' | 'live-session' | 'join'>;
  title: string;
  tag: string;
  description: string;
  iconName: 'users' | 'layers' | 'user-check' | 'award';
}

export interface ParticipationOption {
  value: ParticipationFocus;
  label: string;
  description: string;
}

export interface ModalContextCopy {
  badge: string;
  title: string;
  subtitle: string;
  defaultFocus: ParticipationFocus;
  ctaLabel: string;
}

export interface StoryProgressResult {
  progress: number;
  activeBeat: 0 | 1 | 2;
  beatProgress: number;
}

export const PARTICIPATION_OPTIONS: readonly ParticipationOption[] = [
  {
    value: 'learn',
    label: 'Learn from peers',
    description: 'Join sessions and build new skills',
  },
  {
    value: 'share',
    label: 'Share what I know',
    description: 'Host sessions and help others grow',
  },
  {
    value: 'both',
    label: 'Both',
    description: 'Learn and share knowledge',
  },
];

export const STORY_BEATS: readonly StoryBeat[] = [
  {
    id: 0,
    indexLabel: '01 / 03',
    headline: 'Everyone knows something.',
    body: 'A language. A tool. A shortcut. A perspective. PeerGroup turns everyday knowledge into shared progress.',
    gradientFrom: '#030712',
    gradientTo: '#0A1628',
    accentGlow: 'rgba(0, 217, 255, 0.14)',
    networkCaption: 'One peer hand — everyday skills ready to share',
  },
  {
    id: 1,
    indexLabel: '02 / 03',
    headline: 'Everyone has something to learn.',
    body: 'Find peers who understand the path you are beginning. Learn through live conversations, practice, and community.',
    gradientFrom: '#040B1A',
    gradientTo: '#0F294A',
    accentGlow: 'rgba(37, 99, 235, 0.22)',
    networkCaption: 'Two hands shaking — peers connecting to learn in real time',
  },
  {
    id: 2,
    indexLabel: '03 / 03',
    headline: 'Learning becomes powerful when it is shared.',
    body: 'Share what you know, build your peer profile, and grow with people who are moving forward with you.',
    gradientFrom: '#040D1A',
    gradientTo: '#083344',
    accentGlow: 'rgba(0, 217, 255, 0.24)',
    networkCaption: 'Five hands in a circle — collective growth when knowledge is shared',
  },
];

export const HOW_IT_WORKS_STEPS: readonly HowItWorksStep[] = [
  {
    number: '01',
    title: 'Discover',
    description: 'Find live sessions and peers sharing the skills you want to learn.',
    detail: 'Live peer directory',
  },
  {
    number: '02',
    title: 'Connect',
    description: 'Join a session, follow peers, and learn together in real time.',
    detail: 'Collaborative rooms',
  },
  {
    number: '03',
    title: 'Grow',
    description: 'Build your peer profile, host free sessions, and create masterclasses later.',
    detail: 'Unified peer workspace',
  },
];

export const SESSION_TYPES: readonly SessionTypeItem[] = [
  {
    id: 'free-public',
    title: 'Free public sessions',
    tag: 'Free • Open to all',
    description:
      'Open community sessions hosted by peers where anyone can drop in, ask questions, and learn together.',
    iconName: 'users',
  },
  {
    id: 'group-study',
    title: 'Group study rooms',
    tag: 'Peer-led • Small groups',
    description:
      'Collaborative live rooms for peer accountability, co-working, and shared problem-solving.',
    iconName: 'layers',
  },
  {
    id: 'private-sessions',
    title: 'Private learning sessions',
    tag: '1-on-1 • Peer mentor',
    description:
      'Focused 1-on-1 sessions with a peer mentor tailored to your exact skills to learn and pace.',
    iconName: 'user-check',
  },
  {
    id: 'paid-masterclasses',
    title: 'Paid masterclasses',
    tag: 'Masterclass host • Structured',
    description:
      'Deep-dive workshops hosted by experienced peers sharing real-world skills.',
    iconName: 'award',
  },
];

/**
 * Computes normalized scroll progress [0, 1] and active story beat (0, 1, or 2)
 * for a tall sticky storytelling section.
 */
export function computeStoryProgress(
  scrollY: number,
  sectionTop: number,
  sectionHeight: number,
  viewportHeight: number
): StoryProgressResult {
  const scrollableDistance = Math.max(1, sectionHeight - viewportHeight);
  const rawProgress = (scrollY - sectionTop) / scrollableDistance;
  const progress = Math.min(1, Math.max(0, rawProgress));

  let activeBeat: 0 | 1 | 2;
  let beatProgress: number;

  if (progress < 1 / 3) {
    activeBeat = 0;
    beatProgress = progress * 3;
  } else if (progress < 2 / 3) {
    activeBeat = 1;
    beatProgress = (progress - 1 / 3) * 3;
  } else {
    activeBeat = 2;
    beatProgress = Math.min(1, (progress - 2 / 3) * 3);
  }

  return { progress, activeBeat, beatProgress };
}

/**
 * Computes the target document scrollY coordinate to jump cleanly to a story beat.
 */
export function computeBeatTargetScrollY(
  beatIndex: 0 | 1 | 2,
  sectionTop: number,
  sectionHeight: number,
  viewportHeight: number
): number {
  const scrollableDistance = Math.max(0, sectionHeight - viewportHeight);
  const ratios: Record<0 | 1 | 2, number> = {
    0: 0.06,
    1: 0.5,
    2: 0.94,
  };
  return Math.round(sectionTop + scrollableDistance * ratios[beatIndex]);
}

export interface EmailValidationResult {
  valid: boolean;
  normalizedEmail: string;
  error?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEarlyAccessEmail(rawEmail: string): EmailValidationResult {
  const normalizedEmail = rawEmail.trim().toLowerCase();
  if (!normalizedEmail) {
    return {
      valid: false,
      normalizedEmail,
      error: 'Please enter your email address to request Early Access.',
    };
  }
  if (!EMAIL_PATTERN.test(normalizedEmail)) {
    return {
      valid: false,
      normalizedEmail,
      error: 'Please enter a valid email address (for example, alex@domain.com).',
    };
  }
  return { valid: true, normalizedEmail };
}

export function getParticipationLabel(focus: ParticipationFocus): string {
  const found = PARTICIPATION_OPTIONS.find((opt) => opt.value === focus);
  return found ? found.label : 'Both';
}

export function getModalContextCopy(trigger: ModalTrigger): ModalContextCopy {
  switch (trigger) {
    case 'login':
      return {
        badge: 'Phase 1 Preview • Early Access',
        title: 'Log in to PeerGroup',
        subtitle:
          'Your unified Peer profile opens with our live beta cohort. Leave your email to receive your invite link first.',
        defaultFocus: 'both',
        ctaLabel: 'Request invite link',
      };
    case 'signup':
      return {
        badge: 'Phase 1 Preview • Early Access',
        title: 'Create your Peer profile',
        subtitle:
          'One flexible Peer account lets you join sessions, host rooms, follow peers, and share skills anytime.',
        defaultFocus: 'both',
        ctaLabel: 'Reserve Early Access',
      };
    case 'share':
      return {
        badge: 'Phase 1 Preview • Session Hosts',
        title: 'Share what you know',
        subtitle:
          'Host free sessions, lead study rooms, share skills with peers, and create paid masterclasses later.',
        defaultFocus: 'share',
        ctaLabel: 'Start sharing in Early Access',
      };
    case 'live-session':
      return {
        badge: 'Phase 1 Preview • Live Session',
        title: 'JavaScript for Beginners',
        subtitle:
          'Live sessions hosted by Arjun Mehta and community peers unlock in Phase 2. Reserve your spot for opening week.',
        defaultFocus: 'learn',
        ctaLabel: 'Save my spot',
      };
    case 'free-public':
      return {
        badge: 'Phase 1 Preview • Free Public Sessions',
        title: 'Join open peer sessions',
        subtitle:
          'Get notified when free drop-in sessions open across coding, design, languages, and everyday skills.',
        defaultFocus: 'learn',
        ctaLabel: 'Join the waitlist',
      };
    case 'group-study':
      return {
        badge: 'Phase 1 Preview • Group Study Rooms',
        title: 'Join peer-led study rooms',
        subtitle:
          'Co-work, stay accountable, and solve tough problems together in small collaborative groups.',
        defaultFocus: 'both',
        ctaLabel: 'Join the waitlist',
      };
    case 'private-sessions':
      return {
        badge: 'Phase 1 Preview • Private Learning Sessions',
        title: '1-on-1 peer mentor sessions',
        subtitle:
          'Connect with a peer mentor for focused 1-on-1 learning at your own pace—launching alongside Phase 2.',
        defaultFocus: 'learn',
        ctaLabel: 'Get early access',
      };
    case 'paid-masterclasses':
      return {
        badge: 'Phase 1 Preview • Paid Masterclasses',
        title: 'Masterclass host workshops',
        subtitle:
          'Reserve early access to structured peer masterclasses or host your own as a masterclass host later.',
        defaultFocus: 'both',
        ctaLabel: 'Get early access',
      };
    case 'join':
    default:
      return {
        badge: 'Phase 1 Preview • Early Access',
        title: 'Join PeerGroup Early Access',
        subtitle:
          'Learn from peers, share what you know, and grow together from one unified Peer profile.',
        defaultFocus: 'both',
        ctaLabel: 'Join PeerGroup',
      };
  }
}
