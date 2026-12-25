import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  ExternalLink,
  Flag,
  FolderGit2,
  Heart,
  Link2,
  Loader2,
  MessageSquare,
  Play,
  Plus,
  Search,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type { PeerUserProfile } from '../utils/phase2';
import {
  ASSET_PROJECT_CANVAS,
  ASSET_PROJECT_DESIGN,
  ASSET_PROJECT_PLANNER,
  ASSET_PROJECT_SYSTEMS,
  filterProjects,
  PROJECT_STATUSES,
  validateProjectForm,
  type PeerProject,
  type ProjectFormInput,
  type ProjectStatus,
} from '../utils/matching';
import {
  uploadMediaFile,
  verifyProjectAsync,
  type VerifyJobSnapshot,
} from '../services/apiClient';
import type { ProjectVerificationReport } from '../server/adaptionVerify';
import { PeerAvatar } from './PeerAvatar';

interface ProjectsViewProps {
  currentUser: PeerUserProfile;
  projects: readonly PeerProject[];
  matchedPeerIds: readonly string[];
  followedPeerIds: readonly string[];
  initialTab?: 'featured' | 'trending' | 'matched' | 'mine' | 'create';
  onCreateProject: (payload: {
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
    aiVerificationReport?: ProjectVerificationReport | null;
  }) => Promise<string | void>;
  onToggleLikeProject: (projectId: string) => Promise<void>;
  onAddProjectComment: (
    projectId: string,
    body: string,
    kind: 'comment' | 'feedback'
  ) => Promise<void>;
  onToggleFollowCreator: (peerId: string) => void;
  onSelectPeer: (peerId: string) => void;
  onReportProject: (project: PeerProject) => void;
}

const COVER_PRESETS = [
  { label: 'Design System Showcase', src: ASSET_PROJECT_DESIGN },
  { label: 'Collaborative Canvas', src: ASSET_PROJECT_CANVAS },
  { label: 'Study Analytics Studio', src: ASSET_PROJECT_PLANNER },
  { label: 'Systems Constellation', src: ASSET_PROJECT_SYSTEMS },
];

export function ProjectsView({
  currentUser,
  projects,
  matchedPeerIds,
  followedPeerIds,
  initialTab = 'featured',
  onCreateProject,
  onToggleLikeProject,
  onAddProjectComment,
  onToggleFollowCreator,
  onSelectPeer,
  onReportProject,
}: ProjectsViewProps) {
  const [tab, setTab] = useState<'featured' | 'trending' | 'matched' | 'mine' | 'create'>(
    initialTab
  );
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Comment / feedback composer state
  const [commentBody, setCommentBody] = useState('');
  const [commentKind, setCommentKind] = useState<'comment' | 'feedback'>('feedback');
  const [submittingComment, setSubmittingComment] = useState(false);

  // Create project form state
  const [form, setForm] = useState<ProjectFormInput>({
    title: '',
    description: '',
    skillsUsedText: '',
    coverImage: ASSET_PROJECT_DESIGN,
    demoVideoUrl: '',
    githubUrl: '',
    liveDemoUrl: '',
    status: 'In progress',
    collaboratorsText: '',
    learningJourney: '',
    relatedSessionTitle: '',
  });
  const [formErrors, setFormErrors] = useState<
    Partial<Record<keyof ProjectFormInput, string>>
  >({});
  const [creating, setCreating] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [submitBanner, setSubmitBanner] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Adaption Labs AI Project Verification state
  const [verifyCode, setVerifyCode] = useState('');
  const [showCodeInput, setShowCodeInput] = useState(false);
  const [verifyingDraft, setVerifyingDraft] = useState(false);
  const [draftVerifyJob, setDraftVerifyJob] = useState<VerifyJobSnapshot<ProjectVerificationReport> | null>(null);
  const [draftReport, setDraftReport] = useState<ProjectVerificationReport | null>(null);
  const [draftVerifyError, setDraftVerifyError] = useState<string | null>(null);
  const [verifyingProjectId, setVerifyingProjectId] = useState<string | null>(null);
  const [projectVerifyJob, setProjectVerifyJob] = useState<VerifyJobSnapshot<ProjectVerificationReport> | null>(null);
  const [projectReports, setProjectReports] = useState<Record<string, ProjectVerificationReport>>({});
  const [projectVerifyError, setProjectVerifyError] = useState<string | null>(null);

  const visibleProjects = useMemo(() => {
    if (tab === 'create') return [];
    return filterProjects(projects, tab, currentUser.id, matchedPeerIds, query);
  }, [projects, tab, currentUser.id, matchedPeerIds, query]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedId) ?? null,
    [projects, selectedId]
  );

  const handleShareLink = (project: PeerProject) => {
    const url = `${window.location.origin}/?project=${encodeURIComponent(project.id)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedId(project.id);
    window.setTimeout(() => {
      setCopiedId((curr) => (curr === project.id ? null : curr));
    }, 2200);
  };

  const handleUploadCover = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    setSubmitError(null);
    try {
      const res = await uploadMediaFile(file, 'cover');
      setForm((prev) => ({ ...prev, coverImage: res.url }));
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Cover upload failed.');
    } finally {
      setUploadingCover(false);
      e.target.value = '';
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const validation = validateProjectForm(form);
    if (!validation.valid) {
      setFormErrors(validation.errors);
      return;
    }
    setFormErrors({});
    setCreating(true);
    try {
      const skillsUsed = form.skillsUsedText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const collaborators = form.collaboratorsText
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);

      const createdId = await onCreateProject({
        title: form.title.trim(),
        description: form.description.trim(),
        skillsUsed,
        coverImage: form.coverImage,
        screenshots: [form.coverImage],
        demoVideoUrl: form.demoVideoUrl.trim(),
        githubUrl: form.githubUrl.trim(),
        liveDemoUrl: form.liveDemoUrl.trim(),
        status: form.status,
        collaborators,
        learningJourney: form.learningJourney.trim(),
        relatedSessionTitle: form.relatedSessionTitle.trim(),
        aiVerificationReport: draftReport ?? undefined,
      });

      if (createdId && draftReport) {
        const savedReport = draftReport;
        setProjectReports((prev) => ({ ...prev, [createdId]: savedReport }));
      }

      setForm({
        title: '',
        description: '',
        skillsUsedText: '',
        coverImage: ASSET_PROJECT_DESIGN,
        demoVideoUrl: '',
        githubUrl: '',
        liveDemoUrl: '',
        status: 'In progress',
        collaboratorsText: '',
        learningJourney: '',
        relatedSessionTitle: '',
      });
      setDraftReport(null);
      setVerifyCode('');
      setDraftVerifyError(null);
      setSubmitBanner('Project published to the PeerGroup Showcase.');
      setTab('mine');
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to publish project right now.'
      );
    } finally {
      setCreating(false);
    }
  };

  const handlePostComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedProject || !commentBody.trim()) return;
    setSubmittingComment(true);
    try {
      await onAddProjectComment(selectedProject.id, commentBody.trim(), commentKind);
      setCommentBody('');
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleVerifyDraft = async () => {
    setDraftVerifyError(null);
    if (!form.githubUrl.trim() && !verifyCode.trim()) {
      setDraftVerifyError('Enter a GitHub repository URL or paste code to verify.');
      return;
    }
    setVerifyingDraft(true);
    setDraftVerifyJob(null);
    try {
      const res = await verifyProjectAsync<ProjectVerificationReport>(
        {
          githubUrl: form.githubUrl.trim() || undefined,
          code: verifyCode.trim() || undefined,
          title: form.title.trim() || undefined,
          description: form.description.trim() || undefined,
        },
        (job) => setDraftVerifyJob(job)
      );
      setDraftReport(res.report);
    } catch (err) {
      setDraftVerifyError(
        err instanceof Error ? err.message : 'Unable to verify repository right now.'
      );
    } finally {
      setVerifyingDraft(false);
    }
  };

  const handleVerifyExistingProject = async (project: PeerProject) => {
    setProjectVerifyError(null);
    setVerifyingProjectId(project.id);
    setProjectVerifyJob(null);
    try {
      const res = await verifyProjectAsync<ProjectVerificationReport>(
        {
          projectId: project.id,
          githubUrl: project.githubUrl,
          title: project.title,
          description: project.description,
        },
        (job) => setProjectVerifyJob(job)
      );
      setProjectReports((prev) => ({ ...prev, [project.id]: res.report }));
    } catch (err) {
      setProjectVerifyError(
        err instanceof Error ? err.message : 'Unable to verify repository right now.'
      );
    } finally {
      setVerifyingProjectId(null);
    }
  };

  const renderVerificationReport = (report: ProjectVerificationReport) => {
    const statusStyle =
      report.verificationStatus === 'verified'
        ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
        : report.verificationStatus === 'needs_review'
          ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
          : 'border-rose-400/35 bg-rose-500/15 text-rose-200';
    const statusLabel =
      report.verificationStatus === 'verified'
        ? 'Verified'
        : report.verificationStatus === 'needs_review'
          ? 'Needs Review'
          : 'Flagged';

    const scoreColor =
      report.overallScore >= 75
        ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
        : report.overallScore >= 50
          ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
          : 'border-rose-400/50 bg-rose-500/15 text-rose-200';

    return (
      <div
        className="space-y-4 rounded-2xl border border-[#00D9FF]/30 bg-gradient-to-br from-[#061228] via-[#030712] to-[#040B1A] p-5 shadow-[0_0_30px_rgba(0,217,255,0.08)]"
        data-testid="ai-verification-report"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3.5">
          <div className="flex items-center gap-3">
            {report.verificationStatus === 'verified' ? (
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-500/15">
                <ShieldCheck className="h-5 w-5 text-emerald-300" aria-hidden="true" />
              </div>
            ) : report.verificationStatus === 'needs_review' ? (
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/35 bg-amber-500/15">
                <AlertTriangle className="h-5 w-5 text-amber-300" aria-hidden="true" />
              </div>
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-400/35 bg-rose-500/15">
                <ShieldAlert className="h-5 w-5 text-rose-300" aria-hidden="true" />
              </div>
            )}
            <div>
              <h4 className="font-display text-sm font-bold text-white">
                Adaption AI Verification Report
              </h4>
              <p className="font-mono-num text-[11px] text-[#94A3B8]">
                Model: {report.model} · {report.filesAnalyzed.length} file(s) analyzed
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold ${statusStyle}`}
            >
              {statusLabel}
            </span>
            <div
              className={`flex items-baseline gap-0.5 rounded-xl border px-3 py-1.5 font-mono-num ${scoreColor}`}
            >
              <span className="text-base font-bold leading-none">{report.overallScore}</span>
              <span className="text-[11px] opacity-80">/100</span>
            </div>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-[#E2E8F0]">{report.summary}</p>

        {report.filesAnalyzed.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-[#94A3B8]">Files inspected:</span>
            {report.filesAnalyzed.slice(0, 8).map((f) => (
              <span
                key={f}
                className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono-num text-[10px] text-[#7DD3FC]"
              >
                {f}
              </span>
            ))}
            {report.filesAnalyzed.length > 8 && (
              <span className="font-mono-num text-[10px] text-[#64748B]">
                +{report.filesAnalyzed.length - 8} more
              </span>
            )}
          </div>
        )}

        {Object.keys(report.categoryScores).length > 0 && (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(report.categoryScores).map(([key, score]) => (
              <div
                key={key}
                className="rounded-lg border border-white/10 bg-white/[0.03] p-2.5"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="capitalize text-[#CBD5E1]">
                    {key.replace(/_/g, ' ')}
                  </span>
                  <span className="font-mono-num font-semibold text-white">
                    {score}%
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-[#00D9FF]"
                    style={{ width: `${Math.max(0, Math.min(100, score))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {report.criticalIssues.length > 0 && (
          <div className="space-y-2">
            <h5 className="text-xs font-semibold text-[#CBD5E1]">
              Findings &amp; Issues ({report.criticalIssues.length})
            </h5>
            <div className="grid gap-2 sm:grid-cols-2">
              {report.criticalIssues.map((issue, idx) => {
                const sevStyle =
                  issue.severity === 'critical' || issue.severity === 'high'
                    ? 'border-rose-400/30 bg-rose-500/10 text-rose-200'
                    : issue.severity === 'medium'
                      ? 'border-amber-400/30 bg-amber-500/10 text-amber-200'
                      : 'border-sky-400/30 bg-sky-500/10 text-sky-200';
                return (
                  <div
                    key={`${issue.title}-${idx}`}
                    className="rounded-lg border border-white/10 bg-white/[0.02] p-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-white">{issue.title}</p>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${sevStyle}`}
                      >
                        {issue.severity}
                      </span>
                    </div>
                    {issue.file && (
                      <p className="mt-1 font-mono-num text-[10px] text-[#7DD3FC]">
                        {issue.file}
                      </p>
                    )}
                    <p className="mt-1.5 leading-relaxed text-[#94A3B8]">
                      {issue.description}
                    </p>
                    {issue.recommendation && (
                      <p className="mt-1.5 text-[11px] text-emerald-200/90">
                        Fix: {issue.recommendation}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#7DD3FC]">
            Peer builds & portfolios
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Project showcase
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#94A3B8]">
            Explore real projects built through peer sessions, give constructive feedback, and share your own learning journey.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setSubmitBanner(null);
            setTab('create');
          }}
          className="inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-xl bg-[#00D9FF] px-4 text-xs font-semibold text-[#020617] transition-colors hover:bg-[#3CE3FF] cursor-pointer whitespace-nowrap"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Share a project</span>
        </button>
      </div>

      {submitBanner && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {submitBanner}
          </span>
          <button
            type="button"
            onClick={() => setSubmitBanner(null)}
            className="text-emerald-200 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Segmented Section Tabs + Search */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="tablist"
          aria-label="Project showcase views"
          className="flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-[#071022]/85 p-1"
        >
          {(
            [
              { id: 'featured', label: 'Featured' },
              { id: 'trending', label: 'Trending' },
              { id: 'matched', label: 'From matched peers' },
              { id: 'mine', label: 'My projects' },
              { id: 'create', label: 'Share a project' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`min-h-[36px] rounded-lg px-3.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                tab === item.id
                  ? 'bg-[#00D9FF] text-[#020617]'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab !== 'create' && (
          <div className="relative w-full lg:w-72">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#64748B]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search projects or skills…"
              aria-label="Search projects"
              className="min-h-[40px] w-full rounded-xl border border-white/12 bg-[#071022]/85 pl-10 pr-4 text-xs text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* PUBLISH PROJECT FORM */}
      {tab === 'create' ? (
        <form
          onSubmit={handleCreateSubmit}
          noValidate
          className="mx-auto max-w-3xl space-y-5 rounded-2xl border border-white/10 bg-[#071022]/85 p-6 sm:p-7"
        >
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              Publish a peer project
            </h2>
            <p className="mt-1 text-xs text-[#94A3B8]">
              Document what you built, credit peer collaborators, and invite feedback from the community.
            </p>
          </div>

          {submitError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200"
            >
              {submitError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="proj-title" className="block text-xs font-medium text-[#CBD5E1]">
                Project title
              </label>
              <input
                id="proj-title"
                type="text"
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="e.g. FocusWave — Collaborative Study Timer & Notes"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
              />
              {formErrors.title && (
                <p role="alert" className="mt-1 text-xs text-[#FDA4AF]">
                  {formErrors.title}
                </p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="proj-desc" className="block text-xs font-medium text-[#CBD5E1]">
                Description
              </label>
              <textarea
                id="proj-desc"
                rows={3}
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="Explain what this project solves, how it works, and what feedback you’d love."
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
              />
              {formErrors.description && (
                <p role="alert" className="mt-1 text-xs text-[#FDA4AF]">
                  {formErrors.description}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="proj-skills" className="block text-xs font-medium text-[#CBD5E1]">
                Skills used (comma-separated)
              </label>
              <input
                id="proj-skills"
                type="text"
                value={form.skillsUsedText}
                onChange={(e) =>
                  setForm((p) => ({ ...p, skillsUsedText: e.target.value }))
                }
                placeholder="React, TypeScript, UI/UX Design"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
              />
              {formErrors.skillsUsedText && (
                <p role="alert" className="mt-1 text-xs text-[#FDA4AF]">
                  {formErrors.skillsUsedText}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="proj-status" className="block text-xs font-medium text-[#CBD5E1]">
                Project status
              </label>
              <select
                id="proj-status"
                value={form.status}
                onChange={(e) =>
                  setForm((p) => ({ ...p, status: e.target.value as ProjectStatus }))
                }
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-white/15 bg-[#030712] px-3 text-sm text-white focus:border-[#00D9FF] focus:outline-none"
              >
                {PROJECT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            {/* Cover artwork selector + upload */}
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#CBD5E1]">Cover image</span>
                <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 text-xs font-medium text-[#7DD3FC] hover:border-[#00D9FF]/60 hover:text-white">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{uploadingCover ? 'Uploading…' : 'Upload cover'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingCover}
                    onChange={handleUploadCover}
                    className="sr-only"
                  />
                </label>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {COVER_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, coverImage: preset.src }))}
                    className={`overflow-hidden rounded-xl border text-left transition-colors cursor-pointer ${
                      form.coverImage === preset.src
                        ? 'border-[#00D9FF]'
                        : 'border-white/10 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={preset.src}
                      alt={preset.label}
                      referrerPolicy="no-referrer"
                      className="h-16 w-full object-cover"
                    />
                    <span className="block truncate px-2.5 py-1.5 text-[11px] font-medium text-white">
                      {preset.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="proj-github" className="block text-xs font-medium text-[#CBD5E1]">
                GitHub link (optional — supports AI repo verification)
              </label>
              <input
                id="proj-github"
                type="url"
                value={form.githubUrl}
                onChange={(e) => setForm((p) => ({ ...p, githubUrl: e.target.value }))}
                placeholder="https://github.com/owner/repo"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
              />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleVerifyDraft()}
                  disabled={verifyingDraft}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#00D9FF]/45 bg-[#00D9FF]/10 px-3 text-xs font-semibold text-[#7DD3FC] hover:bg-[#00D9FF]/20 cursor-pointer disabled:opacity-50"
                >
                  {verifyingDraft ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{verifyingDraft ? 'Analyzing repo…' : 'Verify with Adaption AI'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCodeInput((prev) => !prev)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/12 px-2.5 text-xs text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{showCodeInput ? 'Hide code snippet' : 'Or paste code'}</span>
                </button>
              </div>
              {showCodeInput && (
                <textarea
                  rows={4}
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value)}
                  placeholder="Paste code snippet to evaluate with Adaption AI..."
                  aria-label="Code snippet for AI verification"
                  className="mt-2 w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 font-mono-num text-xs text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
                />
              )}
              {verifyingDraft && draftVerifyJob && (
                <div className="mt-2 rounded-xl border border-[#00D9FF]/25 bg-[#00D9FF]/5 p-2.5 text-[11px] text-[#BAE6FD]">
                  <div className="flex items-center justify-between gap-2">
                    <span>{draftVerifyJob.stage}</span>
                    <span className="font-mono font-semibold">{draftVerifyJob.progress}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-[#00D9FF] transition-all duration-300"
                      style={{ width: `${Math.max(4, draftVerifyJob.progress)}%` }}
                    />
                  </div>
                </div>
              )}
              {draftVerifyError && (
                <p role="alert" className="mt-2 text-xs text-[#FDA4AF]">
                  {draftVerifyError}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="proj-live" className="block text-xs font-medium text-[#CBD5E1]">
                Live demo link (optional)
              </label>
              <input
                id="proj-live"
                type="url"
                value={form.liveDemoUrl}
                onChange={(e) => setForm((p) => ({ ...p, liveDemoUrl: e.target.value }))}
                placeholder="https://demo.example.com"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="proj-video" className="block text-xs font-medium text-[#CBD5E1]">
                Demo video link (optional)
              </label>
              <input
                id="proj-video"
                type="url"
                value={form.demoVideoUrl}
                onChange={(e) => setForm((p) => ({ ...p, demoVideoUrl: e.target.value }))}
                placeholder="https://..."
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="proj-collab" className="block text-xs font-medium text-[#CBD5E1]">
                Collaborators (comma-separated)
              </label>
              <input
                id="proj-collab"
                type="text"
                value={form.collaboratorsText}
                onChange={(e) =>
                  setForm((p) => ({ ...p, collaboratorsText: e.target.value }))
                }
                placeholder="Riya Kapoor, Arjun Mehta"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="proj-session" className="block text-xs font-medium text-[#CBD5E1]">
                Related peer session (optional)
              </label>
              <input
                id="proj-session"
                type="text"
                value={form.relatedSessionTitle}
                onChange={(e) =>
                  setForm((p) => ({ ...p, relatedSessionTitle: e.target.value }))
                }
                placeholder="e.g. UI Design Critique Circle"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="proj-journey" className="block text-xs font-medium text-[#CBD5E1]">
                Learning journey & takeaways
              </label>
              <textarea
                id="proj-journey"
                rows={3}
                value={form.learningJourney}
                onChange={(e) =>
                  setForm((p) => ({ ...p, learningJourney: e.target.value }))
                }
                placeholder="What clicked while building this? What did you learn from peers along the way?"
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
              />
              {formErrors.learningJourney && (
                <p role="alert" className="mt-1 text-xs text-[#FDA4AF]">
                  {formErrors.learningJourney}
                </p>
              )}
            </div>
          </div>

          {draftReport && renderVerificationReport(draftReport)}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setTab('featured')}
              className="min-h-[42px] rounded-xl border border-white/15 px-4 text-xs font-semibold text-[#CBD5E1] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#00D9FF] px-5 text-xs font-semibold text-[#020617] hover:bg-[#3CE3FF] cursor-pointer disabled:opacity-60"
            >
              {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{creating ? 'Publishing…' : 'Publish project'}</span>
            </button>
          </div>
        </form>
      ) : visibleProjects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#071022]/60 p-10 text-center">
          <p className="font-display text-base font-semibold text-white">
            {tab === 'mine'
              ? 'You haven’t published a project yet'
              : tab === 'matched'
              ? 'No projects from your top matched peers yet'
              : 'No projects match your search'}
          </p>
          <p className="mt-1.5 text-xs text-[#94A3B8]">
            Share an idea, work-in-progress prototype, or completed build to get peer feedback.
          </p>
          <button
            type="button"
            onClick={() => setTab('create')}
            className="mt-4 min-h-[40px] rounded-xl bg-[#00D9FF] px-4 text-xs font-semibold text-[#020617] cursor-pointer"
          >
            Share your first project
          </button>
        </div>
      ) : (
        /* PROJECT SHOWCASE CARDS */
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {visibleProjects.map((project) => (
            <article
              key={project.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#071022]/85 transition-colors hover:border-[#00D9FF]/35"
            >
              {/* Cover Image with Zero-Broken-Image Gradient Fallback */}
              <button
                type="button"
                onClick={() => setSelectedId(project.id)}
                className="relative block h-48 w-full overflow-hidden bg-gradient-to-br from-[#0B1C3A] via-[#071022] to-[#020617] text-left cursor-pointer"
              >
                {project.coverImage && (
                  <img
                    src={project.coverImage}
                    alt={project.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                  />
                )}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#020617]/80 via-transparent to-transparent" />
                <div className="absolute right-4 bottom-3 left-4 flex items-center justify-between text-[11px] font-medium text-[#E2E8F0]">
                  <span>
                    {project.status} · {project.createdAt}
                  </span>
                  {project.relatedSessionTitle && (
                    <span className="truncate max-w-[60%] text-[#7DD3FC]">
                      Session: {project.relatedSessionTitle}
                    </span>
                  )}
                </div>
              </button>

              <div className="flex flex-1 flex-col justify-between p-5">
                <div>
                  <button
                    type="button"
                    onClick={() => setSelectedId(project.id)}
                    className="text-left font-display text-lg font-bold text-white hover:text-[#00D9FF] cursor-pointer"
                  >
                    {project.title}
                  </button>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#94A3B8]">
                    {project.description}
                  </p>
                  <p className="mt-3 text-xs text-[#7DD3FC]">
                    {project.skillsUsed.join(' · ')}
                  </p>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-4">
                  <button
                    type="button"
                    onClick={() => onSelectPeer(project.creatorPeerId)}
                    className="flex min-w-0 items-center gap-2.5 text-left cursor-pointer"
                  >
                    <PeerAvatar
                      src={project.creatorPhotoUrl}
                      name={project.creatorName}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-white hover:text-[#00D9FF]">
                        {project.creatorName}
                      </p>
                      {project.collaborators.length > 0 && (
                        <p className="truncate text-[11px] text-[#64748B]">
                          with {project.collaborators.join(', ')}
                        </p>
                      )}
                    </div>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void onToggleLikeProject(project.id)}
                      aria-label={`Like ${project.title}`}
                      className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 font-mono-num text-xs font-semibold transition-colors cursor-pointer ${
                        project.likedByMe
                          ? 'border-[#00D9FF]/50 bg-[#00D9FF]/15 text-[#00D9FF]'
                          : 'border-white/12 text-[#CBD5E1] hover:border-white/30'
                      }`}
                    >
                      <Heart
                        className={`h-3.5 w-3.5 ${project.likedByMe ? 'fill-current' : ''}`}
                        aria-hidden="true"
                      />
                      <span>{project.likesCount}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedId(project.id)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/12 px-2.5 font-mono-num text-xs text-[#CBD5E1] hover:border-[#00D9FF]/40 hover:text-white cursor-pointer"
                    >
                      <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{project.comments.length}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedId(project.id)}
                      className="min-h-[36px] rounded-lg bg-white/[0.06] px-3 text-xs font-semibold text-white hover:bg-[#00D9FF] hover:text-[#020617] transition-colors cursor-pointer"
                    >
                      Inspect
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* PROJECT DETAIL MODAL */}
      {selectedProject && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="project-detail-title"
        >
          <div
            className="fixed inset-0 bg-[#02050D]/80 backdrop-blur-sm"
            onClick={() => setSelectedId(null)}
            aria-hidden="true"
          />

          <div className="relative z-10 max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-white/15 bg-[#071022] p-6 shadow-2xl space-y-5">
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              aria-label="Close project detail"
              className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#030712]/80 text-[#94A3B8] hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>

            <div className="overflow-hidden rounded-xl border border-white/10 bg-[#030712]">
              <img
                src={selectedProject.coverImage}
                alt={selectedProject.title}
                referrerPolicy="no-referrer"
                className="h-56 w-full object-cover"
              />
            </div>

            <div>
              <p className="font-mono-num text-xs text-[#7DD3FC]">
                {selectedProject.status} · {selectedProject.createdAt}
                {selectedProject.relatedSessionTitle
                  ? ` · Related session: ${selectedProject.relatedSessionTitle}`
                  : ''}
              </p>
              <h2
                id="project-detail-title"
                className="mt-1 font-display text-2xl font-bold text-white"
              >
                {selectedProject.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#CBD5E1]">
                {selectedProject.description}
              </p>
              <p className="mt-2.5 text-xs text-[#7DD3FC]">
                Skills used: {selectedProject.skillsUsed.join(' · ')}
              </p>
            </div>

            {/* Creator & Follow / Share / Report Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-y border-white/10 py-3.5">
              <div className="flex items-center gap-3">
                <PeerAvatar
                  src={selectedProject.creatorPhotoUrl}
                  name={selectedProject.creatorName}
                  size="md"
                />
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      const creatorId = selectedProject.creatorPeerId;
                      setSelectedId(null);
                      onSelectPeer(creatorId);
                    }}
                    className="font-display text-sm font-semibold text-white hover:text-[#00D9FF] cursor-pointer"
                  >
                    {selectedProject.creatorName}
                  </button>
                  {selectedProject.collaborators.length > 0 && (
                    <p className="flex items-center gap-1 text-xs text-[#94A3B8]">
                      <Users className="h-3 w-3 text-[#7DD3FC]" aria-hidden="true" />
                      Collaborators: {selectedProject.collaborators.join(', ')}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedProject.creatorPeerId !== currentUser.id && (
                  <button
                    type="button"
                    onClick={() => onToggleFollowCreator(selectedProject.creatorPeerId)}
                    className="min-h-[36px] rounded-lg border border-white/15 px-3 text-xs font-semibold text-white hover:border-[#00D9FF]/50 cursor-pointer"
                  >
                    {followedPeerIds.includes(selectedProject.creatorPeerId)
                      ? 'Following creator'
                      : 'Follow creator'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void onToggleLikeProject(selectedProject.id)}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 font-mono-num text-xs font-semibold cursor-pointer ${
                    selectedProject.likedByMe
                      ? 'border-[#00D9FF]/50 bg-[#00D9FF]/15 text-[#00D9FF]'
                      : 'border-white/15 text-[#CBD5E1]'
                  }`}
                >
                  <Heart
                    className={`h-3.5 w-3.5 ${selectedProject.likedByMe ? 'fill-current' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{selectedProject.likesCount}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleShareLink(selectedProject)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 px-3 text-xs text-[#CBD5E1] hover:text-white cursor-pointer"
                >
                  {copiedId === selectedProject.id ? (
                    <Link2 className="h-3.5 w-3.5 text-[#00D9FF]" aria-hidden="true" />
                  ) : (
                    <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{copiedId === selectedProject.id ? 'Link copied' : 'Share'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedProject;
                    setSelectedId(null);
                    onReportProject(target);
                  }}
                  aria-label="Report project"
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-white/12 px-2.5 text-xs text-[#94A3B8] hover:border-rose-400/40 hover:text-rose-200 cursor-pointer"
                >
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Report</span>
                </button>
              </div>
            </div>

            {/* Links Row */}
            {(selectedProject.githubUrl ||
              selectedProject.liveDemoUrl ||
              selectedProject.demoVideoUrl) && (
              <div className="flex flex-wrap items-center gap-3 text-xs">
                {selectedProject.githubUrl && (
                  <>
                    <a
                      href={selectedProject.githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.03] px-3 font-medium text-[#E2E8F0] hover:border-[#00D9FF]/50 hover:text-white"
                    >
                      <FolderGit2 className="h-3.5 w-3.5 text-[#00D9FF]" aria-hidden="true" />
                      <span>GitHub repository</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleVerifyExistingProject(selectedProject)}
                      disabled={verifyingProjectId === selectedProject.id}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#00D9FF]/45 bg-[#00D9FF]/10 px-3 font-semibold text-[#7DD3FC] hover:bg-[#00D9FF]/20 cursor-pointer disabled:opacity-50"
                    >
                      {verifyingProjectId === selectedProject.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {verifyingProjectId === selectedProject.id
                          ? 'Verifying repo…'
                          : projectReports[selectedProject.id]
                            ? 'Re-run AI verification'
                            : 'Verify Repo with AI'}
                      </span>
                    </button>
                  </>
                )}
                {selectedProject.liveDemoUrl && (
                  <a
                    href={selectedProject.liveDemoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.03] px-3 font-medium text-[#E2E8F0] hover:border-[#00D9FF]/50 hover:text-white"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-[#00D9FF]" aria-hidden="true" />
                    <span>Live demo</span>
                  </a>
                )}
                {selectedProject.demoVideoUrl && (
                  <a
                    href={selectedProject.demoVideoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.03] px-3 font-medium text-[#E2E8F0] hover:border-[#00D9FF]/50 hover:text-white"
                  >
                    <Play className="h-3.5 w-3.5 text-[#00D9FF]" aria-hidden="true" />
                    <span>Demo walkthrough</span>
                  </a>
                )}
              </div>
            )}

            {/* AI Repo Verification Report */}
            {verifyingProjectId === selectedProject.id && projectVerifyJob && (
              <div className="rounded-xl border border-[#00D9FF]/25 bg-[#00D9FF]/5 p-3 text-xs text-[#BAE6FD]">
                <div className="flex items-center justify-between gap-2">
                  <span>{projectVerifyJob.stage}</span>
                  <span className="font-mono font-semibold">{projectVerifyJob.progress}%</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-[#00D9FF] transition-all duration-300"
                    style={{ width: `${Math.max(4, projectVerifyJob.progress)}%` }}
                  />
                </div>
              </div>
            )}
            {projectVerifyError && (
              <p role="alert" className="text-xs text-[#FDA4AF]">
                {projectVerifyError}
              </p>
            )}
            {(projectReports[selectedProject.id] ?? selectedProject.aiVerificationReport) &&
              renderVerificationReport(
                (projectReports[selectedProject.id] ??
                  selectedProject.aiVerificationReport)!
              )}

            {/* Learning Journey */}
            <div className="rounded-xl border border-white/10 bg-[#030712]/70 p-4">
              <h3 className="text-xs font-semibold text-[#7DD3FC]">Learning journey</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#CBD5E1]">
                {selectedProject.learningJourney}
              </p>
            </div>

            {/* Comments & Constructive Feedback */}
            <div className="space-y-4">
              <h3 className="font-display text-sm font-semibold text-white">
                Peer feedback & comments ({selectedProject.comments.length})
              </h3>

              <form onSubmit={handlePostComment} className="space-y-2.5">
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setCommentKind('feedback')}
                    className={`min-h-[32px] rounded-lg px-3 font-semibold cursor-pointer ${
                      commentKind === 'feedback'
                        ? 'bg-[#00D9FF]/15 text-[#00D9FF] border border-[#00D9FF]/40'
                        : 'text-[#94A3B8] border border-white/10'
                    }`}
                  >
                    Constructive feedback
                  </button>
                  <button
                    type="button"
                    onClick={() => setCommentKind('comment')}
                    className={`min-h-[32px] rounded-lg px-3 font-semibold cursor-pointer ${
                      commentKind === 'comment'
                        ? 'bg-[#00D9FF]/15 text-[#00D9FF] border border-[#00D9FF]/40'
                        : 'text-[#94A3B8] border border-white/10'
                    }`}
                  >
                    General comment
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    placeholder={
                      commentKind === 'feedback'
                        ? 'Share actionable design, code, or UX feedback…'
                        : 'Write a comment for the creator…'
                    }
                    className="min-h-[42px] flex-1 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 text-xs text-white placeholder:text-[#64748B] focus:border-[#00D9FF] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={submittingComment || !commentBody.trim()}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#00D9FF] px-4 text-xs font-semibold text-[#020617] hover:bg-[#3CE3FF] cursor-pointer disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Post</span>
                  </button>
                </div>
              </form>

              {selectedProject.comments.length === 0 ? (
                <p className="text-xs text-[#64748B]">
                  No feedback yet—be the first peer to share a thought.
                </p>
              ) : (
                <div className="divide-y divide-white/8">
                  {selectedProject.comments.map((c) => (
                    <div key={c.id} className="flex gap-3 py-3 first:pt-0">
                      <PeerAvatar
                        src={c.authorPhotoUrl}
                        name={c.authorName}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1 text-xs">
                        <p className="font-semibold text-white">
                          {c.authorName}{' '}
                          <span className="font-normal text-[#7DD3FC]">
                            · {c.kind === 'feedback' ? 'Feedback' : 'Comment'}
                          </span>{' '}
                          <span className="font-mono-num font-normal text-[#64748B]">
                            · {c.createdAt}
                          </span>
                        </p>
                        <p className="mt-1 leading-relaxed text-[#CBD5E1]">{c.body}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
