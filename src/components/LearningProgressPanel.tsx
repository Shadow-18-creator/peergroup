import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Flame,
  NotebookPen,
  Plus,
  Target,
  TrendingUp,
} from 'lucide-react';
import {
  computeSkillProgress,
  type CompletedSessionRecord,
  type LearningGoal,
} from '../utils/phase3';

interface LearningProgressPanelProps {
  streakDays: number;
  goals: readonly LearningGoal[];
  completedSessions: readonly CompletedSessionRecord[];
  onAddGoal: (goal: LearningGoal) => void;
  onIncrementGoal: (goalId: string) => void;
  onUpdateSessionNote: (recordId: string, notes: string) => void;
}

export function LearningProgressPanel({
  streakDays,
  goals,
  completedSessions,
  onAddGoal,
  onIncrementGoal,
  onUpdateSessionNote,
}: LearningProgressPanelProps) {
  const [showAddGoal, setShowAddGoal] = useState(false);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalSkill, setGoalSkill] = useState('');
  const [goalTarget, setGoalTarget] = useState(4);
  const [goalNotes, setGoalNotes] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const skillProgress = computeSkillProgress(goals);

  const handleAddGoal = (e: FormEvent) => {
    e.preventDefault();
    if (!goalTitle.trim() || !goalSkill.trim()) return;
    onAddGoal({
      id: `goal-${Date.now()}`,
      title: goalTitle.trim(),
      skill: goalSkill.trim(),
      targetSessions: Math.max(1, Math.min(20, Number(goalTarget) || 4)),
      completedSessions: 0,
      notes: goalNotes.trim(),
    });
    setGoalTitle('');
    setGoalSkill('');
    setGoalTarget(4);
    setGoalNotes('');
    setShowAddGoal(false);
  };

  return (
    <section className="rounded-2xl border border-white/10 bg-[#071022]/85 p-6 space-y-6">
      {/* Header & Streak */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <TrendingUp className="h-4 w-4 text-[#00D9FF]" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-white">
            Learning progress & goals
          </h2>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5 text-xs">
            <Flame className="h-4 w-4 text-amber-300" aria-hidden="true" />
            <span className="font-mono-num font-bold text-white">
              {streakDays} day streak
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowAddGoal((v) => !v)}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#00D9FF]/40 bg-[#00D9FF]/10 px-3 text-xs font-semibold text-[#7DD3FC] hover:text-white cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showAddGoal ? 'Cancel' : 'Add goal'}</span>
          </button>
        </div>
      </div>

      {/* Add Goal Inline Form */}
      {showAddGoal && (
        <form
          onSubmit={handleAddGoal}
          className="rounded-xl border border-[#00D9FF]/35 bg-[#030712]/80 p-4 space-y-3"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.target.value)}
              placeholder="Goal title (e.g. Ship a GraphQL API)"
              aria-label="Learning goal title"
              className="min-h-[40px] rounded-lg border border-white/15 bg-white/[0.04] px-3 text-xs text-white sm:col-span-2 focus:border-[#00D9FF] focus:outline-none"
            />
            <input
              type="text"
              required
              value={goalSkill}
              onChange={(e) => setGoalSkill(e.target.value)}
              placeholder="Skill (e.g. TypeScript)"
              aria-label="Learning goal skill"
              className="min-h-[40px] rounded-lg border border-white/15 bg-white/[0.04] px-3 text-xs text-white focus:border-[#00D9FF] focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-[#CBD5E1]">
              <span>Target sessions:</span>
              <input
                type="number"
                min={1}
                max={20}
                value={goalTarget}
                onChange={(e) => setGoalTarget(Number(e.target.value))}
                className="w-16 rounded-lg border border-white/15 bg-white/[0.04] px-2 py-1 font-mono-num text-xs text-white"
              />
            </label>
            <input
              type="text"
              value={goalNotes}
              onChange={(e) => setGoalNotes(e.target.value)}
              placeholder="Personal note (optional)"
              aria-label="Learning goal note"
              className="min-h-[36px] flex-1 rounded-lg border border-white/15 bg-white/[0.04] px-3 text-xs text-white"
            />
            <button
              type="submit"
              className="min-h-[36px] rounded-lg bg-[#00D9FF] px-4 text-xs font-semibold text-[#030712] cursor-pointer"
            >
              Save goal
            </button>
          </div>
        </form>
      )}

      {/* Goal Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {goals.map((goal) => {
          const pct = Math.min(
            100,
            Math.round((goal.completedSessions / Math.max(1, goal.targetSessions)) * 100)
          );
          const done = goal.completedSessions >= goal.targetSessions;
          return (
            <div
              key={goal.id}
              className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#030712]/70 p-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-[#7DD3FC]">{goal.skill}</span>
                  <span className="font-mono-num text-[#CBD5E1]">
                    {goal.completedSessions}/{goal.targetSessions} sessions
                  </span>
                </div>
                <h3 className="mt-1.5 font-display text-sm font-semibold text-white">
                  {goal.title}
                </h3>
                {goal.notes && (
                  <p className="mt-1 text-xs text-[#94A3B8]">{goal.notes}</p>
                )}
              </div>

              <div className="mt-4 space-y-2.5">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#0284C7] to-[#00D9FF]"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-mono-num text-[#7DD3FC]">{pct}%</span>
                  <button
                    type="button"
                    disabled={done}
                    onClick={() => onIncrementGoal(goal.id)}
                    className="font-semibold text-[#00D9FF] hover:text-white cursor-pointer disabled:text-emerald-300 disabled:cursor-default"
                  >
                    {done ? 'Goal reached' : '+ Log completed'}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Progress by Skill & Completed Sessions Log */}
      <div className="grid grid-cols-1 gap-6 border-t border-white/8 pt-5 lg:grid-cols-2">
        <div>
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-white">
            <Target className="h-3.5 w-3.5 text-[#00D9FF]" aria-hidden="true" />
            Progress by skill
          </h3>
          <div className="mt-3 space-y-3">
            {skillProgress.map((sp) => (
              <div key={sp.skill} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#E2E8F0]">{sp.skill}</span>
                  <span className="font-mono-num text-[#7DD3FC]">
                    {sp.percentage}% ({sp.completed}/{sp.target})
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-[#00D9FF]"
                    style={{ width: `${sp.percentage}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-white">
            <NotebookPen className="h-3.5 w-3.5 text-[#00D9FF]" aria-hidden="true" />
            Completed sessions & notes ({completedSessions.length})
          </h3>
          <div className="mt-3 space-y-2.5">
            {completedSessions.slice(0, 3).map((rec) => (
              <div
                key={rec.id}
                className="rounded-xl border border-white/8 bg-[#030712]/65 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300 shrink-0" />
                    {rec.title}
                  </span>
                  <span className="font-mono-num text-[11px] text-[#64748B]">
                    {rec.completedAt}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[#7DD3FC]">
                  {rec.topic} · hosted by {rec.hostName}
                </p>

                {editingNoteId === rec.id ? (
                  <div className="mt-2 flex gap-2">
                    <input
                      type="text"
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      className="min-h-[32px] flex-1 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateSessionNote(rec.id, noteDraft.trim());
                        setEditingNoteId(null);
                      }}
                      className="min-h-[32px] rounded-lg bg-[#00D9FF] px-3 text-xs font-semibold text-[#030712] cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <div className="mt-1.5 flex items-start justify-between gap-2">
                    <p className="text-[#94A3B8]">
                      {rec.personalNotes || 'No personal notes yet.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingNoteId(rec.id);
                        setNoteDraft(rec.personalNotes);
                      }}
                      className="shrink-0 text-[11px] font-medium text-[#7DD3FC] hover:text-white cursor-pointer"
                    >
                      Edit note
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
