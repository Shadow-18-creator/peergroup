import { useState, type FormEvent } from 'react';
import { CheckCircle2, PlusCircle } from 'lucide-react';
import {
  AVAILABLE_LANGUAGES,
  SUGGESTED_SKILLS,
  validateHostSessionForm,
  type HostSessionFormInput,
  type PeerSession,
  type PeerUserProfile,
  type SessionAccessType,
  type SkillLevel,
} from '../utils/phase2';

interface HostSessionFormProps {
  user: PeerUserProfile;
  onPublishSession: (newSession: PeerSession) => void;
  onGoExplore: () => void;
  onGoDashboard: () => void;
}

const INITIAL_FORM: HostSessionFormInput = {
  title: '',
  description: '',
  topic: '',
  date: '2026-12-12',
  time: '18:30',
  durationMinutes: 60,
  skillLevel: 'Beginner',
  language: 'English',
  maxParticipants: 12,
  mode: 'Online',
  accessType: 'Public',
};

const SKILL_LEVELS: readonly SkillLevel[] = ['Beginner', 'Intermediate', 'Advanced'];
const DURATIONS = [30, 45, 60, 75, 90, 120] as const;

export function HostSessionForm({
  user,
  onPublishSession,
  onGoExplore,
  onGoDashboard,
}: HostSessionFormProps) {
  const [form, setForm] = useState<HostSessionFormInput>(INITIAL_FORM);
  const [locationNote, setLocationNote] = useState('');
  const [errors, setErrors] = useState<
    Partial<Record<keyof HostSessionFormInput, string>>
  >({});
  const [publishedSession, setPublishedSession] = useState<PeerSession | null>(null);

  const updateField = <K extends keyof HostSessionFormInput>(
    key: K,
    value: HostSessionFormInput[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const validation = validateHostSessionForm(form);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    const todayStr = '2026-12-10';
    const dateBucket: PeerSession['dateBucket'] =
      form.date === todayStr
        ? 'today'
        : form.date <= '2026-12-17'
        ? 'week'
        : 'upcoming';
    const dateLabel =
      dateBucket === 'today'
        ? 'Today'
        : dateBucket === 'week'
        ? 'This Week'
        : 'Upcoming';

    const newSession: PeerSession = {
      id: `session-custom-${Date.now()}`,
      title: form.title.trim(),
      description: form.description.trim(),
      topic: form.topic.trim(),
      hostPeerId: user.id,
      hostName: user.name || 'Peer Host',
      hostPhotoUrl: user.photoUrl,
      date: form.date,
      dateLabel,
      dateBucket,
      time: form.time,
      durationMinutes: Number(form.durationMinutes),
      skillLevel: form.skillLevel,
      language: form.language,
      maxParticipants: Number(form.maxParticipants),
      participantsCount: 1,
      mode: form.mode,
      locationDetail:
        locationNote.trim() ||
        (form.mode === 'Online'
          ? 'Live PeerGroup Room · Link opens 10m before start'
          : 'Local community meetup · Address shared with attendees'),
      accessType: form.accessType,
      priceType: 'Free',
      priceLabel: 'Free',
      isLiveNow: false,
    };

    onPublishSession(newSession);
    setPublishedSession(newSession);
    setErrors({});
  };

  const handleHostAnother = () => {
    setPublishedSession(null);
    setForm(INITIAL_FORM);
    setLocationNote('');
  };

  if (publishedSession) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-[#00D9FF]/35 bg-[#071022]/90 p-7 sm:p-8">
        <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[#00D9FF]/40 bg-[#00D9FF]/15 text-[#00D9FF]">
          <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-bold text-white">
          Your free session is live in Explore
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
          <strong className="text-white">{publishedSession.title}</strong> is now published as a{' '}
          {publishedSession.accessType.toLowerCase()} {publishedSession.mode.toLowerCase()} circle hosted by{' '}
          <strong className="text-white">{publishedSession.hostName}</strong>.
        </p>

        <div className="mt-5 rounded-xl border border-white/10 bg-[#030712]/70 p-4 text-xs text-[#CBD5E1] space-y-1.5">
          <p>
            <span className="text-[#64748B]">Topic:</span> {publishedSession.topic} ·{' '}
            {publishedSession.skillLevel}
          </p>
          <p className="font-mono-num">
            <span className="text-[#64748B] font-sans">Schedule:</span>{' '}
            {publishedSession.date} at {publishedSession.time} ({publishedSession.durationMinutes} min)
          </p>
          <p className="font-mono-num">
            <span className="text-[#64748B] font-sans">Capacity:</span> Up to{' '}
            {publishedSession.maxParticipants} peers · {publishedSession.language}
          </p>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onGoExplore}
            className="min-h-[44px] rounded-xl bg-[#00D9FF] px-5 text-xs font-semibold text-[#030712] hover:bg-[#3CE3FF] cursor-pointer"
          >
            View in Explore sessions
          </button>
          <button
            type="button"
            onClick={onGoDashboard}
            className="min-h-[44px] rounded-xl border border-white/15 px-5 text-xs font-semibold text-white hover:border-white/30 cursor-pointer"
          >
            Back to Dashboard
          </button>
          <button
            type="button"
            onClick={handleHostAnother}
            className="min-h-[44px] rounded-xl px-4 text-xs font-medium text-[#7DD3FC] hover:text-[#00D9FF] cursor-pointer"
          >
            Host another session
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <p className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#7DD3FC]">
          Share what you know
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Host a free session
        </h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Open a live peer learning circle on any skill or topic. You can run an open public room or review requests before peers join.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6 sm:p-7 space-y-5"
      >
        {/* Session Title */}
        <div>
          <label
            htmlFor="host-title"
            className="block text-xs font-medium text-[#CBD5E1]"
          >
            Session title
          </label>
          <input
            id="host-title"
            type="text"
            value={form.title}
            onChange={(e) => updateField('title', e.target.value)}
            placeholder="e.g. TypeScript Generics Hands-On Circle"
            className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none focus:ring-2 focus:ring-[#00D9FF]/30"
          />
          {errors.title && (
            <p role="alert" className="mt-1.5 text-xs font-medium text-[#FDA4AF]">
              {errors.title}
            </p>
          )}
        </div>

        {/* Topic or Skill */}
        <div>
          <label
            htmlFor="host-topic"
            className="block text-xs font-medium text-[#CBD5E1]"
          >
            Topic or skill
          </label>
          <input
            id="host-topic"
            type="text"
            value={form.topic}
            onChange={(e) => updateField('topic', e.target.value)}
            placeholder="e.g. TypeScript, UI/UX Design, Acoustic Guitar"
            className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none focus:ring-2 focus:ring-[#00D9FF]/30"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {SUGGESTED_SKILLS.slice(0, 6).map((skill) => (
              <button
                key={skill}
                type="button"
                onClick={() => updateField('topic', skill)}
                className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-[#94A3B8] hover:border-[#00D9FF]/50 hover:text-white cursor-pointer"
              >
                {skill}
              </button>
            ))}
          </div>
          {errors.topic && (
            <p role="alert" className="mt-1.5 text-xs font-medium text-[#FDA4AF]">
              {errors.topic}
            </p>
          )}
        </div>

        {/* Description */}
        <div>
          <label
            htmlFor="host-description"
            className="block text-xs font-medium text-[#CBD5E1]"
          >
            Description
          </label>
          <textarea
            id="host-description"
            rows={3}
            value={form.description}
            onChange={(e) => updateField('description', e.target.value)}
            placeholder="Describe what peers will explore together and anything helpful to bring."
            className="mt-1.5 block w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none focus:ring-2 focus:ring-[#00D9FF]/30"
          />
          {errors.description && (
            <p role="alert" className="mt-1.5 text-xs font-medium text-[#FDA4AF]">
              {errors.description}
            </p>
          )}
        </div>

        {/* Date, Time, Duration */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="host-date"
              className="block text-xs font-medium text-[#CBD5E1]"
            >
              Date
            </label>
            <input
              id="host-date"
              type="date"
              value={form.date}
              onChange={(e) => updateField('date', e.target.value)}
              className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-[#030712] px-3 py-2 text-sm text-white focus:border-[#00D9FF] focus:outline-none"
            />
            {errors.date && (
              <p role="alert" className="mt-1 text-xs font-medium text-[#FDA4AF]">
                {errors.date}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="host-time"
              className="block text-xs font-medium text-[#CBD5E1]"
            >
              Time
            </label>
            <input
              id="host-time"
              type="time"
              value={form.time}
              onChange={(e) => updateField('time', e.target.value)}
              className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-[#030712] px-3 py-2 text-sm text-white focus:border-[#00D9FF] focus:outline-none"
            />
            {errors.time && (
              <p role="alert" className="mt-1 text-xs font-medium text-[#FDA4AF]">
                {errors.time}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="host-duration"
              className="block text-xs font-medium text-[#CBD5E1]"
            >
              Duration (minutes)
            </label>
            <select
              id="host-duration"
              value={form.durationMinutes}
              onChange={(e) => updateField('durationMinutes', Number(e.target.value))}
              className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-[#030712] px-3 py-2 text-sm text-white focus:border-[#00D9FF] focus:outline-none"
            >
              {DURATIONS.map((mins) => (
                <option key={mins} value={mins}>
                  {mins} minutes
                </option>
              ))}
            </select>
            {errors.durationMinutes && (
              <p role="alert" className="mt-1 text-xs font-medium text-[#FDA4AF]">
                {errors.durationMinutes}
              </p>
            )}
          </div>
        </div>

        {/* Skill level, Language, Max participants */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="host-level"
              className="block text-xs font-medium text-[#CBD5E1]"
            >
              Skill level
            </label>
            <select
              id="host-level"
              value={form.skillLevel}
              onChange={(e) =>
                updateField('skillLevel', e.target.value as SkillLevel)
              }
              className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-[#030712] px-3 py-2 text-sm text-white focus:border-[#00D9FF] focus:outline-none"
            >
              {SKILL_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="host-language"
              className="block text-xs font-medium text-[#CBD5E1]"
            >
              Language
            </label>
            <select
              id="host-language"
              value={form.language}
              onChange={(e) => updateField('language', e.target.value)}
              className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-[#030712] px-3 py-2 text-sm text-white focus:border-[#00D9FF] focus:outline-none"
            >
              {AVAILABLE_LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="host-max"
              className="block text-xs font-medium text-[#CBD5E1]"
            >
              Maximum participants
            </label>
            <input
              id="host-max"
              type="number"
              min={2}
              max={100}
              value={form.maxParticipants}
              onChange={(e) => updateField('maxParticipants', Number(e.target.value))}
              className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 font-mono-num text-sm text-white focus:border-[#00D9FF] focus:outline-none"
            />
            {errors.maxParticipants && (
              <p role="alert" className="mt-1 text-xs font-medium text-[#FDA4AF]">
                {errors.maxParticipants}
              </p>
            )}
          </div>
        </div>

        {/* Online / In-person & Public / Approval-based */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <span className="block text-xs font-medium text-[#CBD5E1]">
              Format (Online or in-person)
            </span>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(['Online', 'In-person'] as const).map((mode) => {
                const selected = form.mode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => updateField('mode', mode)}
                    aria-pressed={selected}
                    className={`min-h-[42px] rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#00D9FF] bg-[#00D9FF]/16 text-white'
                        : 'border-white/12 bg-white/[0.03] text-[#CBD5E1] hover:border-white/25'
                    }`}
                  >
                    {mode}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-[#CBD5E1]">
              Access (Public or approval-based)
            </span>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(['Public', 'Approval-based'] as const).map((access: SessionAccessType) => {
                const selected = form.accessType === access;
                return (
                  <button
                    key={access}
                    type="button"
                    onClick={() => updateField('accessType', access)}
                    aria-pressed={selected}
                    className={`min-h-[42px] rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#00D9FF] bg-[#00D9FF]/16 text-white'
                        : 'border-white/12 bg-white/[0.03] text-[#CBD5E1] hover:border-white/25'
                    }`}
                  >
                    {access}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Optional location / room note */}
        <div>
          <label
            htmlFor="host-location-note"
            className="block text-xs font-medium text-[#CBD5E1]"
          >
            {form.mode === 'Online'
              ? 'Room note (optional)'
              : 'Neighborhood or venue (optional)'}
          </label>
          <input
            id="host-location-note"
            type="text"
            value={locationNote}
            onChange={(e) => setLocationNote(e.target.value)}
            placeholder={
              form.mode === 'Online'
                ? 'e.g. Live PeerGroup Room · Screen sharing enabled'
                : 'e.g. Downtown Public Library · Study Room B'
            }
            className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5">
          <p className="text-xs text-[#64748B]">
            Free community session · Paid masterclasses unlock in a later phase.
          </p>
          <button
            type="submit"
            className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#00D9FF] px-6 text-sm font-semibold text-[#030712] shadow-[0_0_24px_rgba(0,217,255,0.28)] transition-colors hover:bg-[#3CE3FF] cursor-pointer"
          >
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            <span>Publish free session</span>
          </button>
        </div>
      </form>
    </div>
  );
}
