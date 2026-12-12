import { useState, type ChangeEvent, type FormEvent } from 'react';
import { ArrowRight, Plus, Upload, X } from 'lucide-react';
import {
  PARTICIPATION_OPTIONS,
  type ParticipationFocus,
} from '../utils/peergroup';
import {
  AVAILABLE_LANGUAGES,
  SUGGESTED_SKILLS,
  calculateProfileCompletion,
  type PeerCertificate,
  type PeerUserProfile,
  type SessionModePreference,
  type SkillLevel,
} from '../utils/phase2';
import { CertificatesSection } from './CertificatesSection';
import { PeerGroupLogoMark } from './Navbar';
import { PeerAvatar } from './PeerAvatar';

interface PeerOnboardingProps {
  profile: PeerUserProfile;
  mode: 'onboarding' | 'edit';
  onSave: (updated: PeerUserProfile) => void;
  onCancel?: () => void;
}

const SKILL_LEVELS: readonly SkillLevel[] = ['Beginner', 'Intermediate', 'Advanced'];
const MODE_PREFERENCES: readonly SessionModePreference[] = ['Online', 'In-person', 'Both'];

export function PeerOnboarding({
  profile,
  mode,
  onSave,
  onCancel,
}: PeerOnboardingProps) {
  const [name, setName] = useState(profile.name);
  const [photoUrl, setPhotoUrl] = useState(profile.photoUrl);
  const [bio, setBio] = useState(profile.bio);
  const [participationFocus, setParticipationFocus] = useState<ParticipationFocus>(
    profile.participationFocus
  );
  const [skillsToLearn, setSkillsToLearn] = useState<string[]>(profile.skillsToLearn);
  const [skillsToShare, setSkillsToShare] = useState<string[]>(profile.skillsToShare);
  const [customLearnSkill, setCustomLearnSkill] = useState('');
  const [customShareSkill, setCustomShareSkill] = useState('');
  const [skillLevel, setSkillLevel] = useState<SkillLevel>(profile.skillLevel);
  const [experience, setExperience] = useState(profile.experience);
  const [languages, setLanguages] = useState<string[]>(
    profile.languages.length > 0 ? profile.languages : ['English']
  );
  const [availability, setAvailability] = useState(profile.availability);
  const [modePreference, setModePreference] = useState<SessionModePreference>(
    profile.modePreference
  );
  const [locationTimezone, setLocationTimezone] = useState(
    profile.locationTimezone || ''
  );
  const [college, setCollege] = useState(profile.college || '');
  const [linkedinUrl, setLinkedinUrl] = useState(profile.linkedinUrl || '');
  const [githubUrl, setGithubUrl] = useState(profile.githubUrl || '');
  const [certificates, setCertificates] = useState<PeerCertificate[]>(
    profile.certificates ?? []
  );
  const [error, setError] = useState<string | null>(null);

  const normalizeOptionalUrl = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    const hasScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed);
    const candidate = hasScheme ? trimmed : `https://${trimmed}`;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return null;
      }
      return parsed.toString();
    } catch {
      return null;
    }
  };

  const draftProfile: PeerUserProfile = {
    ...profile,
    name: name.trim(),
    photoUrl,
    bio: bio.trim(),
    participationFocus,
    skillsToLearn,
    skillsToShare,
    skillLevel,
    experience: experience.trim() || 'Active PeerGroup community member',
    languages,
    availability: availability.trim(),
    modePreference,
    locationTimezone: locationTimezone.trim() || 'Remote · Global',
    college: college.trim(),
    linkedinUrl: normalizeOptionalUrl(linkedinUrl) ?? linkedinUrl.trim(),
    githubUrl: normalizeOptionalUrl(githubUrl) ?? githubUrl.trim(),
    certificates,
    onboardingCompleted: true,
  };

  const completionPct = calculateProfileCompletion(draftProfile);

  const toggleSkill = (list: string[], setter: (next: string[]) => void, skill: string) => {
    if (list.includes(skill)) {
      setter(list.filter((item) => item !== skill));
    } else {
      setter([...list, skill]);
    }
  };

  const addCustomSkill = (
    value: string,
    clear: (next: string) => void,
    list: string[],
    setter: (next: string[]) => void
  ) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    if (!list.some((item) => item.toLowerCase() === trimmed.toLowerCase())) {
      setter([...list, trimmed]);
    }
    clear('');
  };

  const toggleLanguage = (lang: string) => {
    if (languages.includes(lang)) {
      if (languages.length === 1) return; // keep at least one language
      setLanguages(languages.filter((item) => item !== lang));
    } else {
      setLanguages([...languages, lang]);
    }
  };

  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const handlePhotoUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please upload a valid JPEG, PNG, WebP, or GIF image.');
      return;
    }
    setUploadingPhoto(true);
    setError(null);
    try {
      const { uploadMediaFile } = await import('../services/apiClient');
      const uploaded = await uploadMediaFile(file, 'avatar');
      setPhotoUrl(uploaded.url);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not upload profile photo. Please try a smaller image.'
      );
    } finally {
      setUploadingPhoto(false);
      event.target.value = '';
    }
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError('Please enter your display name (at least 2 characters).');
      return;
    }
    if (languages.length === 0) {
      setError('Select at least one language for sessions.');
      return;
    }
    const cleanLinkedin = normalizeOptionalUrl(linkedinUrl);
    if (cleanLinkedin === null) {
      setError('Please enter a valid LinkedIn URL (e.g. https://linkedin.com/in/your-name).');
      return;
    }
    const cleanGithub = normalizeOptionalUrl(githubUrl);
    if (cleanGithub === null) {
      setError('Please enter a valid GitHub URL (e.g. https://github.com/your-username).');
      return;
    }
    setError(null);
    onSave({
      ...draftProfile,
      linkedinUrl: cleanLinkedin,
      githubUrl: cleanGithub,
    });
  };

  const handleSkipOnboarding = () => {
    onSave({
      ...draftProfile,
      name: draftProfile.name || profile.name || 'Peer Member',
      onboardingCompleted: true,
    });
  };

  return (
    <div className="min-h-screen w-full bg-[#030712] text-[#F8FAFC] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-white/10">
          <div className="flex items-center gap-3">
            <PeerGroupLogoMark className="h-7 w-7" />
            <div>
              <p className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#7DD3FC]">
                {mode === 'onboarding' ? 'Peer onboarding' : 'Peer profile settings'}
              </p>
              <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {mode === 'onboarding'
                  ? 'Set up your Peer profile'
                  : 'Complete your Peer profile'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right">
              <span className="block text-[11px] uppercase tracking-wider text-[#94A3B8]">
                Profile completion
              </span>
              <span className="font-mono-num text-sm font-semibold text-[#00D9FF]">
                {completionPct}%
              </span>
            </div>
            <div className="h-2 w-28 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#0284C7] to-[#00D9FF] transition-all duration-300"
                style={{ width: `${completionPct}%` }}
              />
            </div>
          </div>
        </div>

        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[#94A3B8]">
          Every PeerGroup account is flexible. Share what you want to learn, what skills you can share with others, and how you prefer to join live sessions.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-6">
          {/* Identity & Photo */}
          <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
            <h2 className="font-display text-base font-semibold text-white">
              Identity & intro
            </h2>

            <div className="mt-5 flex flex-col gap-6 sm:flex-row sm:items-start">
              <div className="flex flex-col items-start gap-3">
                <PeerAvatar src={photoUrl} name={name || 'Peer'} size="xl" />
                <div className="flex items-center gap-2">
                  <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 text-xs font-medium text-[#E2E8F0] transition-colors hover:border-[#00D9FF]/50 hover:text-white">
                    <Upload className="h-3.5 w-3.5 text-[#00D9FF]" aria-hidden="true" />
                    <span>{uploadingPhoto ? 'Uploading…' : 'Upload photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingPhoto}
                      onChange={handlePhotoUpload}
                      className="sr-only"
                    />
                  </label>
                  {photoUrl && (
                    <button
                      type="button"
                      onClick={() => setPhotoUrl('')}
                      className="inline-flex min-h-[38px] items-center rounded-lg px-2.5 text-xs text-[#94A3B8] hover:text-white cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 space-y-4">
                <div>
                  <label
                    htmlFor="onboarding-name"
                    className="block text-xs font-medium text-[#CBD5E1]"
                  >
                    Full name
                  </label>
                  <input
                    id="onboarding-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Jordan Rivera"
                    className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none focus:ring-2 focus:ring-[#00D9FF]/30"
                  />
                </div>

                <div>
                  <label
                    htmlFor="onboarding-bio"
                    className="block text-xs font-medium text-[#CBD5E1]"
                  >
                    Short bio
                  </label>
                  <textarea
                    id="onboarding-bio"
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Tell peers what you're curious about and what you enjoy sharing."
                    className="mt-1.5 block w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none focus:ring-2 focus:ring-[#00D9FF]/30"
                  />
                </div>

                <div>
                  <label
                    htmlFor="onboarding-experience"
                    className="block text-xs font-medium text-[#CBD5E1]"
                  >
                    Background & experience
                  </label>
                  <input
                    id="onboarding-experience"
                    type="text"
                    value={experience}
                    onChange={(e) => setExperience(e.target.value)}
                    placeholder="e.g. 3 years building frontend apps & joining weekly design critiques"
                    className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none focus:ring-2 focus:ring-[#00D9FF]/30"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="onboarding-college"
                      className="block text-xs font-medium text-[#CBD5E1]"
                    >
                      College / University
                    </label>
                    <input
                      id="onboarding-college"
                      type="text"
                      value={college}
                      onChange={(e) => setCollege(e.target.value)}
                      placeholder="e.g. Delhi Technological University"
                      className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none focus:ring-2 focus:ring-[#00D9FF]/30"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="onboarding-location"
                      className="block text-xs font-medium text-[#CBD5E1]"
                    >
                      Location & timezone
                    </label>
                    <input
                      id="onboarding-location"
                      type="text"
                      value={locationTimezone}
                      onChange={(e) => setLocationTimezone(e.target.value)}
                      placeholder="e.g. New Delhi, India · IST"
                      className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none focus:ring-2 focus:ring-[#00D9FF]/30"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="onboarding-linkedin"
                      className="block text-xs font-medium text-[#CBD5E1]"
                    >
                      LinkedIn profile link
                    </label>
                    <input
                      id="onboarding-linkedin"
                      type="url"
                      value={linkedinUrl}
                      onChange={(e) => setLinkedinUrl(e.target.value)}
                      placeholder="https://linkedin.com/in/your-handle"
                      className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none focus:ring-2 focus:ring-[#00D9FF]/30"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="onboarding-github"
                      className="block text-xs font-medium text-[#CBD5E1]"
                    >
                      GitHub profile link
                    </label>
                    <input
                      id="onboarding-github"
                      type="url"
                      value={githubUrl}
                      onChange={(e) => setGithubUrl(e.target.value)}
                      placeholder="https://github.com/your-username"
                      className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none focus:ring-2 focus:ring-[#00D9FF]/30"
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* How do you want to participate? */}
          <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
            <h2 className="font-display text-base font-semibold text-white">
              How do you want to participate?
            </h2>
            <p className="mt-1 text-xs text-[#94A3B8]">
              You can learn, share knowledge, and host sessions anytime—this only personalizes your starting suggestions.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {PARTICIPATION_OPTIONS.map((opt) => {
                const selected = participationFocus === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setParticipationFocus(opt.value)}
                    aria-pressed={selected}
                    className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#00D9FF] bg-[#00D9FF]/14 text-white'
                        : 'border-white/10 bg-white/[0.03] text-[#CBD5E1] hover:border-white/25'
                    }`}
                  >
                    <span className="text-sm font-semibold">{opt.label}</span>
                    <span className="mt-1 text-xs text-[#94A3B8]">{opt.description}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Skills to learn & Skills to share */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Skills to learn */}
            <div className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-white">
                  Skills to learn
                </h2>
                <span className="font-mono-num text-xs text-[#7DD3FC]">
                  {skillsToLearn.length} selected
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {SUGGESTED_SKILLS.map((skill) => {
                  const active = skillsToLearn.includes(skill);
                  return (
                    <button
                      key={`learn-${skill}`}
                      type="button"
                      onClick={() => toggleSkill(skillsToLearn, setSkillsToLearn, skill)}
                      aria-pressed={active}
                      className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-[#00D9FF] bg-[#00D9FF]/18 text-white'
                          : 'border-white/12 bg-white/[0.03] text-[#CBD5E1] hover:border-white/25'
                      }`}
                    >
                      {skill}
                    </button>
                  );
                })}
              </div>

              {/* Custom learn skills */}
              {skillsToLearn.filter(
                (s) => !(SUGGESTED_SKILLS as readonly string[]).includes(s)
              ).length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {skillsToLearn
                    .filter((s) => !(SUGGESTED_SKILLS as readonly string[]).includes(s))
                    .map((custom) => (
                      <button
                        key={`custom-learn-${custom}`}
                        type="button"
                        onClick={() => toggleSkill(skillsToLearn, setSkillsToLearn, custom)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#00D9FF] bg-[#00D9FF]/18 px-2.5 py-1 text-xs font-medium text-white cursor-pointer"
                      >
                        <span>{custom}</span>
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    ))}
                </div>
              )}

              <div className="mt-4 flex gap-2">
                <input
                  type="text"
                  value={customLearnSkill}
                  onChange={(e) => setCustomLearnSkill(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomSkill(
                        customLearnSkill,
                        setCustomLearnSkill,
                        skillsToLearn,
                        setSkillsToLearn
                      );
                    }
                  }}
                  placeholder="Add another skill to learn…"
                  className="min-h-[40px] flex-1 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    addCustomSkill(
                      customLearnSkill,
                      setCustomLearnSkill,
                      skillsToLearn,
                      setSkillsToLearn
                    )
                  }
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-white/15 bg-white/[0.06] px-3 text-xs font-medium text-white hover:border-[#00D9FF]/60 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add
                </button>
              </div>
            </div>

            {/* Skills to share */}
            <div className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-white">
                  Skills to share
                </h2>
                <span className="font-mono-num text-xs text-[#7DD3FC]">
                  {skillsToShare.length} selected
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {SUGGESTED_SKILLS.map((skill) => {
                  const active = skillsToShare.includes(skill);
                  return (
                    <button
                      key={`share-${skill}`}
                      type="button"
                      onClick={() => toggleSkill(skillsToShare, setSkillsToShare, skill)}
                      aria-pressed={active}
                      className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-[#38BDF8] bg-[#38BDF8]/18 text-white'
                          : 'border-white/12 bg-white/[0.03] text-[#CBD5E1] hover:border-white/25'
                      }`}
                    >
                      {skill}
                    </button>
                  );
                })}
              </div>

              {skillsToShare.filter(
                (s) => !(SUGGESTED_SKILLS as readonly string[]).includes(s)
              ).length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {skillsToShare
                    .filter((s) => !(SUGGESTED_SKILLS as readonly string[]).includes(s))
                    .map((custom) => (
                      <button
                        key={`custom-share-${custom}`}
                        type="button"
                        onClick={() => toggleSkill(skillsToShare, setSkillsToShare, custom)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#38BDF8] bg-[#38BDF8]/18 px-2.5 py-1 text-xs font-medium text-white cursor-pointer"
                      >
                        <span>{custom}</span>
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    ))}
                </div>
              )}

              <div className="mt-4 flex gap-2">
                <input
                  type="text"
                  value={customShareSkill}
                  onChange={(e) => setCustomShareSkill(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomSkill(
                        customShareSkill,
                        setCustomShareSkill,
                        skillsToShare,
                        setSkillsToShare
                      );
                    }
                  }}
                  placeholder="Add another skill to share…"
                  className="min-h-[40px] flex-1 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    addCustomSkill(
                      customShareSkill,
                      setCustomShareSkill,
                      skillsToShare,
                      setSkillsToShare
                    )
                  }
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-white/15 bg-white/[0.06] px-3 text-xs font-medium text-white hover:border-[#00D9FF]/60 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add
                </button>
              </div>
            </div>
          </section>

          {/* Preferences: Level, Languages, Availability, Online/In-person */}
          <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6 space-y-5">
            <h2 className="font-display text-base font-semibold text-white">
              Session preferences
            </h2>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div>
                <span className="block text-xs font-medium text-[#CBD5E1]">
                  Current skill level
                </span>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {SKILL_LEVELS.map((level) => {
                    const selected = skillLevel === level;
                    return (
                      <button
                        key={level}
                        type="button"
                        onClick={() => setSkillLevel(level)}
                        aria-pressed={selected}
                        className={`min-h-[42px] rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#00D9FF] bg-[#00D9FF]/16 text-white'
                            : 'border-white/12 bg-white/[0.03] text-[#CBD5E1] hover:border-white/25'
                        }`}
                      >
                        {level}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-[#CBD5E1]">
                  Online or in-person preference
                </span>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {MODE_PREFERENCES.map((pref) => {
                    const selected = modePreference === pref;
                    return (
                      <button
                        key={pref}
                        type="button"
                        onClick={() => setModePreference(pref)}
                        aria-pressed={selected}
                        className={`min-h-[42px] rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#00D9FF] bg-[#00D9FF]/16 text-white'
                            : 'border-white/12 bg-white/[0.03] text-[#CBD5E1] hover:border-white/25'
                        }`}
                      >
                        {pref}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-[#CBD5E1]">
                Languages
              </span>
              <div className="mt-2 flex flex-wrap gap-2">
                {AVAILABLE_LANGUAGES.map((lang) => {
                  const selected = languages.includes(lang);
                  return (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => toggleLanguage(lang)}
                      aria-pressed={selected}
                      className={`min-h-[36px] rounded-lg border px-3.5 text-xs font-medium transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#00D9FF] bg-[#00D9FF]/18 text-white'
                          : 'border-white/12 bg-white/[0.03] text-[#CBD5E1] hover:border-white/25'
                      }`}
                    >
                      {lang}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="onboarding-availability"
                className="block text-xs font-medium text-[#CBD5E1]"
              >
                Typical availability
              </label>
              <input
                id="onboarding-availability"
                type="text"
                value={availability}
                onChange={(e) => setAvailability(e.target.value)}
                placeholder="e.g. Weekday evenings & Saturday mornings (PST)"
                className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none focus:ring-2 focus:ring-[#00D9FF]/30"
              />
            </div>
          </section>

          <CertificatesSection
            certificates={certificates}
            editable
            ownerName={name.trim() || 'you'}
            onUpdate={(next) => setCertificates(next)}
            embedded
          />

          {/* Footer actions */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 pb-10">
            {mode === 'onboarding' ? (
              <button
                type="button"
                onClick={handleSkipOnboarding}
                className="min-h-[44px] rounded-xl px-4 text-sm font-medium text-[#94A3B8] hover:text-white cursor-pointer"
              >
                Skip for now
              </button>
            ) : (
              <button
                type="button"
                onClick={onCancel}
                className="min-h-[44px] rounded-xl border border-white/15 px-5 text-sm font-medium text-[#CBD5E1] hover:border-white/30 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            )}

            <button
              type="submit"
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#00D9FF] px-7 text-sm font-semibold text-[#030712] shadow-[0_0_24px_rgba(0,217,255,0.28)] transition-colors hover:bg-[#3CE3FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer"
            >
              <span>
                {mode === 'onboarding'
                  ? 'Enter my learning circle'
                  : 'Save Peer profile'}
              </span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
