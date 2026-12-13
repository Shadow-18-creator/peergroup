import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GROUP_CATEGORIES,
  SEED_COMMUNITY_GROUPS,
  computePeerMatchScore,
  filterGroups,
  rankMatchingPeers,
  validateGroupForm,
} from './matching';
import type { PeerUserProfile } from './phase2';
import { SEED_PEERS } from './phase2';
import {
  buildCommunityRankings,
  calculateProjectTechnicalCredits,
  calculateProjectTechnicalDelta,
  calculateSessionTeachingCredits,
  canViewInstituteLeaderboard,
  resolveGroupKindFromCategory,
} from '../server/credits.ts';

const CURRENT_USER: PeerUserProfile = {
  id: 'peer-current',
  email: 'current@peergroup.community',
  name: 'Alex Rivera',
  photoUrl: '',
  bio: 'Frontend engineer learning design systems.',
  participationFocus: 'both',
  skillsToLearn: ['UI/UX Design'],
  skillsToShare: ['JavaScript'],
  interests: ['Design Systems'],
  projectInterests: ['Component Libraries'],
  skillLevel: 'Intermediate',
  experience: '3 years of web development',
  languages: ['English'],
  availability: 'Weekdays 18:00 PST',
  modePreference: 'Online',
  locationTimezone: 'PST',
  sessionsHosted: 5,
  sessionsAttended: 4,
  ratingPlaceholder: '4.9 / 5.0',
  badges: ['Helpful Peer'],
  onboardingCompleted: true,
};

function buildPeer(overrides: Partial<PeerUserProfile>): PeerUserProfile {
  return {
    ...CURRENT_USER,
    id: 'peer-candidate',
    email: 'candidate@peergroup.community',
    name: 'Candidate Peer',
    ...overrides,
  };
}

test('community group seed data stays internally consistent', () => {
  assert.equal(GROUP_CATEGORIES.length, 8);
  assert.ok(GROUP_CATEGORIES.includes('College'));

  const ids = new Set<string>();
  for (const group of SEED_COMMUNITY_GROUPS) {
    assert.equal(ids.has(group.id), false, `duplicate group id ${group.id}`);
    ids.add(group.id);

    assert.ok(
      (GROUP_CATEGORIES as readonly string[]).includes(group.category),
      `unknown category ${group.category}`
    );
    assert.ok(['Public', 'Private'].includes(group.accessType));
    assert.ok(group.name.trim().length >= 4);
    assert.ok(group.description.trim().length >= 14);
    assert.equal(
      group.groupKind === undefined ||
        group.groupKind === 'normal' ||
        group.groupKind === 'institute',
      true
    );

    const host = group.members.find((m) => m.userId === group.creatorPeerId);
    assert.ok(host, `${group.id} has no creator in its member list`);
    assert.equal(host?.role, 'host');
    assert.equal(host?.status, 'member');

    for (const member of group.members) {
      assert.equal(member.status, 'member');
      assert.ok(['host', 'admin', 'moderator', 'member'].includes(member.role));
    }
    for (const request of group.pendingRequests) {
      assert.equal(request.status, 'pending');
      assert.equal(
        group.members.some((m) => m.userId === request.userId),
        false,
        `${group.id} has a pending request from an existing member`
      );
    }
    for (const resource of group.pinnedResources) {
      assert.ok(resource.id && resource.title && resource.url);
    }
  }
});

test('validateGroupForm enforces the name and description minimum lengths', () => {
  const shortName = validateGroupForm({
    name: 'Abc',
    category: 'Skills',
    description: 'A group for peers learning together.',
    accessType: 'Public',
    locationOrCollege: 'Online',
  });
  assert.equal(shortName.valid, false);
  assert.ok(shortName.errors.name);
  assert.equal(shortName.errors.description, undefined);

  const shortDescription = validateGroupForm({
    name: 'Algo Guild',
    category: 'Exam preparation',
    description: 'x'.repeat(13),
    accessType: 'Private',
    locationOrCollege: 'Online',
  });
  assert.equal(shortDescription.valid, false);
  assert.ok(shortDescription.errors.description);

  const valid = validateGroupForm({
    name: 'Algo Guild',
    category: 'Exam preparation',
    groupKind: 'normal',
    description: 'x'.repeat(14),
    accessType: 'Private',
    locationOrCollege: 'Online',
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.errors, {});
});

test('filterGroups applies category, access, and query filters independently', () => {
  const projectGroups = filterGroups(SEED_COMMUNITY_GROUPS, 'Projects', 'all', '');
  assert.deepEqual(
    projectGroups.map((g) => g.id),
    ['grp-design-code-swap']
  );

  const publicGroups = filterGroups(SEED_COMMUNITY_GROUPS, 'all', 'Public', '');
  assert.equal(publicGroups.length, 3);
  assert.equal(
    publicGroups.every((g) => g.accessType === 'Public'),
    true
  );

  const caseInsensitive = filterGroups(SEED_COMMUNITY_GROUPS, 'all', 'all', '  SPANISH  ');
  assert.deepEqual(
    caseInsensitive.map((g) => g.id),
    ['grp-polyglot-speaking']
  );

  const locationMatch = filterGroups(SEED_COMMUNITY_GROUPS, 'Skills', 'Public', 'madrid');
  assert.deepEqual(
    locationMatch.map((g) => g.id),
    ['grp-polyglot-speaking']
  );

  assert.deepEqual(filterGroups(SEED_COMMUNITY_GROUPS, 'all', 'all', 'no-such-group'), []);
  assert.equal(filterGroups(SEED_COMMUNITY_GROUPS, 'all', 'all', '').length, 4);
});

test('resolveGroupKindFromCategory treats College communities as institutes', () => {
  assert.equal(resolveGroupKindFromCategory('College'), 'institute');
  assert.equal(resolveGroupKindFromCategory('Skills'), 'normal');
  assert.equal(resolveGroupKindFromCategory('Career goals'), 'normal');
  assert.equal(resolveGroupKindFromCategory(undefined), 'normal');
  assert.equal(resolveGroupKindFromCategory(null), 'normal');
  assert.equal(resolveGroupKindFromCategory(''), 'normal');
  // Case sensitivity is intentional: the stored category is canonical.
  assert.equal(resolveGroupKindFromCategory('college'), 'normal');
});

test('institute leaderboards are visible only to institute admins', () => {
  assert.equal(
    canViewInstituteLeaderboard({ groupKind: 'institute', isGroupAdmin: true }),
    true
  );
  assert.equal(
    canViewInstituteLeaderboard({ groupKind: 'institute', isGroupAdmin: false }),
    false
  );
  assert.equal(
    canViewInstituteLeaderboard({ groupKind: 'normal', isGroupAdmin: true }),
    false
  );
  assert.equal(
    canViewInstituteLeaderboard({ groupKind: 'normal', isGroupAdmin: false }),
    false
  );
});

test('buildCommunityRankings orders members by credits and assigns 1-based ranks', () => {
  const rankings = buildCommunityRankings([
    {
      userId: 'peer-a',
      name: 'A',
      photoUrl: 'a.png',
      role: 'host',
      credit: { totalPoints: 30, leadership: 12, technical: 10, teaching: 8 },
      projectsCount: 2,
      sessionsHostedCount: 3,
    },
    {
      userId: 'peer-b',
      name: 'B',
      photoUrl: 'b.png',
      role: 'moderator',
      credit: { totalPoints: 55, leadership: 25, technical: 20, teaching: 10 },
      projectsCount: 1,
      sessionsHostedCount: 5,
    },
    {
      userId: 'peer-c',
      name: 'C',
      photoUrl: '',
      role: 'member',
      projectsCount: 0,
      sessionsHostedCount: 0,
    },
    {
      userId: 'peer-d',
      name: 'D',
      photoUrl: 'd.png',
      role: 'member',
      credit: { totalPoints: 55, leadership: 0, technical: 50, teaching: 5 },
      projectsCount: 4,
      sessionsHostedCount: 0,
    },
  ]);

  assert.deepEqual(
    rankings.map((entry) => entry.userId),
    ['peer-b', 'peer-d', 'peer-a', 'peer-c']
  );
  assert.deepEqual(
    rankings.map((entry) => entry.rank),
    [1, 2, 3, 4]
  );

  const zeroCredit = rankings[3];
  assert.equal(zeroCredit.totalPoints, 0);
  assert.equal(zeroCredit.leadership, 0);
  assert.equal(zeroCredit.technical, 0);
  assert.equal(zeroCredit.teaching, 0);
  assert.equal(zeroCredit.role, 'member');

  const leader = rankings[0];
  assert.equal(leader.totalPoints, 55);
  assert.equal(leader.leadership, 25);
  assert.equal(leader.projectsCount, 1);
  assert.equal(leader.sessionsHostedCount, 5);

  assert.deepEqual(buildCommunityRankings([]), []);
});

test('project technical credit rules ignore low scores and award only positive deltas', () => {
  assert.equal(calculateProjectTechnicalCredits(Number.NaN), 0);
  assert.equal(calculateProjectTechnicalCredits(-20), 0);
  assert.equal(calculateProjectTechnicalCredits(39.9), 0);
  assert.equal(calculateProjectTechnicalCredits(40), 10);
  assert.equal(calculateProjectTechnicalCredits(59.9), 10);
  assert.equal(calculateProjectTechnicalCredits(60), 15);
  assert.equal(calculateProjectTechnicalCredits(74.9), 15);
  assert.equal(calculateProjectTechnicalCredits(75), 30);
  assert.equal(calculateProjectTechnicalCredits(89.9), 30);
  assert.equal(calculateProjectTechnicalCredits(90), 50);
  assert.equal(calculateProjectTechnicalCredits(150), 50);

  assert.equal(calculateProjectTechnicalDelta(95, 50), 0);
  assert.equal(calculateProjectTechnicalDelta(95, 75), 0);
  assert.equal(calculateProjectTechnicalDelta(95, Number.NaN), 50);
  assert.equal(calculateProjectTechnicalDelta(95, -10), 50);
  assert.equal(calculateProjectTechnicalDelta(39, 0), 0);
  assert.equal(calculateProjectTechnicalDelta(39, 30), 0);
  assert.equal(calculateProjectTechnicalDelta(80, 10), 20);
});

test('teaching credits require at least one review and scale with the rating', () => {
  assert.equal(calculateSessionTeachingCredits(0, 5), 0);
  assert.equal(calculateSessionTeachingCredits(Number.NaN, 5), 0);
  assert.equal(calculateSessionTeachingCredits(-1, 5), 0);
  assert.equal(calculateSessionTeachingCredits(1, 3.9), 5);
  assert.equal(calculateSessionTeachingCredits(1, 4), 10);
  assert.equal(calculateSessionTeachingCredits(1, 4.5), 15);
  assert.equal(calculateSessionTeachingCredits(1, 4.8), 20);
});

test('computePeerMatchScore clamps blank peers to 42 and perfect matches to 98', () => {
  const blank = computePeerMatchScore(
    CURRENT_USER,
    buildPeer({
      skillsToLearn: [],
      skillsToShare: [],
      interests: [],
      projectInterests: [],
      languages: [],
      availability: '',
      locationTimezone: undefined,
      modePreference: 'In-person',
      skillLevel: 'Beginner',
      sessionsHosted: 0,
    })
  );
  assert.equal(blank.score, 42);
  assert.equal(blank.youLearnTheyShare.length, 0);
  assert.equal(blank.theyLearnYouShare.length, 0);
  assert.equal(blank.reasons.length, 1);
  assert.match(blank.reasons[0], /Active beginner peer/);

  const perfect = computePeerMatchScore(
    CURRENT_USER,
    buildPeer({
      skillsToLearn: ['JavaScript'],
      skillsToShare: ['UI/UX Design'],
      interests: ['Design Systems'],
      languages: ['English'],
      availability: 'Weekdays 19:00 PST',
      locationTimezone: 'PST',
      modePreference: 'Both',
      skillLevel: 'Intermediate',
      sessionsHosted: 3,
    })
  );
  assert.equal(perfect.score, 98);
  assert.deepEqual(perfect.youLearnTheyShare, ['UI/UX Design']);
  assert.deepEqual(perfect.theyLearnYouShare, ['JavaScript']);
  assert.equal(perfect.modeMatch, true);
  assert.equal(perfect.availabilityOverlap, true);
  assert.equal(perfect.timezoneAligned, true);
  assert.match(perfect.reasons[0], /Mutual skill swap/);
});

test('computePeerMatchScore explains one-way matches in its reasons', () => {
  const sharesWhatIWant = computePeerMatchScore(
    CURRENT_USER,
    buildPeer({
      skillsToLearn: [],
      skillsToShare: ['UI/UX Design'],
      interests: [],
      languages: [],
      availability: '',
      locationTimezone: undefined,
      modePreference: 'Online',
      sessionsHosted: 2,
    })
  );
  assert.deepEqual(sharesWhatIWant.youLearnTheyShare, ['UI/UX Design']);
  assert.deepEqual(sharesWhatIWant.theyLearnYouShare, []);
  assert.match(sharesWhatIWant.reasons[0], /^Shares UI\/UX Design you want to learn/);

  const wantsWhatIShare = computePeerMatchScore(
    CURRENT_USER,
    buildPeer({
      skillsToLearn: ['JavaScript'],
      skillsToShare: ['Python'],
      interests: [],
      languages: [],
      availability: '',
      locationTimezone: undefined,
      modePreference: 'Online',
      sessionsHosted: 2,
    })
  );
  assert.deepEqual(wantsWhatIShare.youLearnTheyShare, []);
  assert.deepEqual(wantsWhatIShare.theyLearnYouShare, ['JavaScript']);
  assert.match(wantsWhatIShare.reasons[0], /^Wants to learn JavaScript that you share/);
});

test('computePeerMatchScore detects substring overlaps such as TypeScript vs TypeScript Generics', () => {
  const match = computePeerMatchScore(
    { ...CURRENT_USER, skillsToLearn: ['TypeScript'] },
    buildPeer({ skillsToShare: ['TypeScript Generics'], skillsToLearn: [], sessionsHosted: 2 })
  );
  assert.deepEqual(match.youLearnTheyShare, ['TypeScript']);
});

test('rankMatchingPeers filters by mode and language without dropping self-exclusion', () => {
  const all = rankMatchingPeers(CURRENT_USER, [...SEED_PEERS, CURRENT_USER]);
  assert.equal(all.length, SEED_PEERS.length);
  assert.equal(
    all.some((match) => match.peerId === CURRENT_USER.id),
    false
  );

  const inPerson = rankMatchingPeers(CURRENT_USER, SEED_PEERS, { mode: 'In-person' });
  assert.deepEqual(
    inPerson.map((m) => m.peerId).sort(),
    ['peer-maya', 'peer-sofia']
  );

  const online = rankMatchingPeers(CURRENT_USER, SEED_PEERS, { mode: 'Online' });
  assert.deepEqual(
    online.map((m) => m.peerId).sort(),
    ['peer-arjun', 'peer-daniel', 'peer-maya', 'peer-sofia']
  );

  const spanish = rankMatchingPeers(CURRENT_USER, SEED_PEERS, { language: 'spanish' });
  assert.deepEqual(
    spanish.map((m) => m.peerId),
    ['peer-sofia']
  );

  assert.deepEqual(rankMatchingPeers(CURRENT_USER, SEED_PEERS, { language: 'Klingon' }), []);
});

test('rankMatchingPeers searches skills, interests, and timezone and stays sorted', () => {
  const webgl = rankMatchingPeers(CURRENT_USER, SEED_PEERS, { query: 'webgl' });
  assert.deepEqual(
    webgl.map((m) => m.peerId),
    ['peer-maya']
  );

  const rust = rankMatchingPeers(CURRENT_USER, SEED_PEERS, { query: '  RUST ' });
  assert.deepEqual(
    rust.map((m) => m.peerId),
    ['peer-arjun']
  );

  assert.deepEqual(rankMatchingPeers(CURRENT_USER, SEED_PEERS, { query: 'zzz-none' }), []);

  const ranked = rankMatchingPeers(CURRENT_USER, SEED_PEERS);
  for (let i = 1; i < ranked.length; i++) {
    assert.ok(ranked[i - 1].score >= ranked[i].score);
  }
  for (const match of ranked) {
    assert.ok(match.score >= 42 && match.score <= 98);
  }
});
