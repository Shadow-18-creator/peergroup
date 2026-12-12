import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePeerMatchScore,
  filterGroups,
  filterProjects,
  rankMatchingPeers,
  RIYA_SEED_PEER,
  SEED_COMMUNITY_GROUPS,
  SEED_PROJECTS,
  validateGroupForm,
  validateProjectForm,
} from './matching';
import { SEED_PEERS, type PeerUserProfile } from './phase2';

const SAMPLE_CURRENT_USER: PeerUserProfile = {
  id: 'peer-tester',
  email: 'tester@peergroup.community',
  name: 'Alex Rivera',
  photoUrl: '',
  bio: 'Frontend engineer learning UI design and building accessible web apps.',
  participationFocus: 'both',
  skillsToLearn: ['UI/UX Design', 'Figma Prototyping'],
  skillsToShare: ['JavaScript', 'React', 'TypeScript'],
  skillLevel: 'Intermediate',
  experience: '3 years building web apps',
  languages: ['English'],
  availability: 'Weekdays 18:00–21:00 · Sat 10:00–13:00 PST',
  modePreference: 'Online',
  locationTimezone: 'San Francisco · PST',
  learningPreferences: 'Live Figma-to-code pairing',
  interests: ['Design Systems', 'Frontend Craft'],
  projectInterests: ['Component Libraries'],
  sessionsHosted: 4,
  sessionsAttended: 6,
  ratingPlaceholder: '4.8 ★',
  badges: ['Helpful Peer'],
  onboardingCompleted: true,
};

test('computePeerMatchScore rewards two-way reciprocal skill swap highly', () => {
  const match = computePeerMatchScore(SAMPLE_CURRENT_USER, RIYA_SEED_PEER);
  assert.ok(match.score >= 88, `Expected >=88% reciprocal score, got ${match.score}`);
  assert.ok(match.youLearnTheyShare.includes('UI/UX Design'));
  assert.ok(match.theyLearnYouShare.includes('JavaScript'));
  assert.ok(match.sharedInterests.includes('Design Systems'));
  assert.equal(match.modeMatch, true);
  assert.equal(match.availabilityOverlap, true);
});

test('rankMatchingPeers orders strongest reciprocal match first and excludes self', () => {
  const ranked = rankMatchingPeers(SAMPLE_CURRENT_USER, [
    SAMPLE_CURRENT_USER,
    ...SEED_PEERS,
    RIYA_SEED_PEER,
  ]);
  assert.equal(
    ranked.some((r) => r.peerId === SAMPLE_CURRENT_USER.id),
    false
  );
  assert.equal(ranked[0].peerId, RIYA_SEED_PEER.id);
  for (let i = 1; i < ranked.length; i++) {
    assert.ok(ranked[i - 1].score >= ranked[i].score);
  }
});

test('rankMatchingPeers filters by minimum score and search query', () => {
  const filtered = rankMatchingPeers(
    SAMPLE_CURRENT_USER,
    [...SEED_PEERS, RIYA_SEED_PEER],
    { query: 'design', minScore: 80 }
  );
  assert.ok(filtered.length >= 1);
  assert.ok(filtered.every((m) => m.score >= 80));
});

test('validateProjectForm enforces required project fields', () => {
  const invalid = validateProjectForm({
    title: 'Hi',
    description: 'Too short',
    skillsUsedText: '',
    coverImage: '',
    demoVideoUrl: '',
    githubUrl: '',
    liveDemoUrl: '',
    status: 'In progress',
    collaboratorsText: '',
    learningJourney: 'Short',
    relatedSessionTitle: '',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.title);
  assert.ok(invalid.errors.description);
  assert.ok(invalid.errors.skillsUsedText);
  assert.ok(invalid.errors.learningJourney);

  const valid = validateProjectForm({
    title: 'PeerGroup Accessible UI Kit',
    description:
      'Reusable dark-navy component tokens and keyboard-accessible primitives built with peers.',
    skillsUsedText: 'TypeScript, React, UI/UX Design',
    coverImage: '/src/assets/images/project_design_system_1796954431270.jpg',
    demoVideoUrl: '',
    githubUrl: 'https://github.com/peergroup/ui-kit',
    liveDemoUrl: 'https://ui.peergroup.community',
    status: 'Completed',
    collaboratorsText: 'Riya Kapoor',
    learningJourney: 'Learned color contrast tokens and focus trapping in modals.',
    relatedSessionTitle: 'UI Design Critique Circle',
  });
  assert.equal(valid.valid, true);
});

test('filterProjects supports featured, trending, matched, and mine tabs', () => {
  const trending = filterProjects(SEED_PROJECTS, 'trending', 'peer-tester', ['peer-riya']);
  assert.equal(trending[0].id, 'proj-aether-ui');

  const matchedOnly = filterProjects(SEED_PROJECTS, 'matched', 'peer-tester', ['peer-riya']);
  assert.equal(matchedOnly.length, 1);
  assert.equal(matchedOnly[0].creatorPeerId, 'peer-riya');

  const mine = filterProjects(SEED_PROJECTS, 'mine', 'peer-daniel', []);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].id, 'proj-sql-visualizer');
});

test('validateGroupForm and filterGroups work cleanly', () => {
  const bad = validateGroupForm({
    name: 'No',
    category: 'Skills',
    description: 'Short',
    accessType: 'Public',
    locationOrCollege: '',
  });
  assert.equal(bad.valid, false);

  const privateGroups = filterGroups(SEED_COMMUNITY_GROUPS, 'all', 'Private', '');
  assert.equal(privateGroups.length, 1);
  assert.equal(privateGroups[0].id, 'grp-fullstack-interview');

  const skillGroups = filterGroups(SEED_COMMUNITY_GROUPS, 'Skills', 'all', 'spanish');
  assert.equal(skillGroups.length, 1);
  assert.equal(skillGroups[0].id, 'grp-polyglot-speaking');
});
