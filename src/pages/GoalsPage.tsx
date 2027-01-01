import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Ring } from '../components/Ring';
import { Icon } from '../icons';
import { usePlanner } from '../store';
import { CATEGORIES, CATEGORY_META, GOAL_KINDS, GOAL_PROGRESS_MODES, GOAL_TYPES, type Category, type Goal, type GoalKind, type GoalPriority, type GoalProgressMode, type GoalType } from '../types';
import { average, dayKey, MONTHS, MONTH_LETTERS, uid, yearStatus } from '../utils';
import { entryOf, meetsMinimum } from '../habitLogic';
import { averageGoalPercent, goalDeadlineKey, goalHealth, goalPercent, goalProgressMode, milestoneBlocker, missedMilestones, planGoalRecovery } from '../goalLogic';
import { Bar3D } from '../components/charts';
import { useTodayKey } from '../hooks';

type Filter = 'All' | 'Focus' | Category;

const CATEGORY_OPTIONS = CATEGORIES.filter((c) => c !== 'Life');

export function GoalsPage() {
  const { state, update } = usePlanner();
  const todayK = useTodayKey();
  const goals = state.goals;
  const activeGoals = goals.filter((g) => !g.archived);

  const [filter, setFilter] = useState<Filter>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [hint, setHint] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [depDrafts, setDepDrafts] = useState<Record<string, string>>({});
  const [dateDrafts, setDateDrafts] = useState<Record<string, string>>({});
  const [goalTaskDrafts, setGoalTaskDrafts] = useState<Record<string, string>>({});
  const hintTimer = useRef<number | null>(null);
  const planYear = state.settings.planYear ?? 2027;

  useEffect(
    () => () => {
      if (hintTimer.current) window.clearTimeout(hintTimer.current);
    },
    [],
  );

  // Record the day a goal first reached 100%. Runs only when a goal needs it.
  useEffect(() => {
    const needs = state.goals.some((g) => goalPercent(g, state.habits, state.habitLog, todayK) >= 100 && !g.completedAt);
    if (!needs) return;
    update((s) => ({
      ...s,
      goals: s.goals.map((g) => {
        const p = goalPercent(g, s.habits, s.habitLog, todayK);
        return p >= 100 && !g.completedAt ? { ...g, completedAt: todayK } : g;
      }),
    }));
  }, [state.goals, state.habits, state.habitLog, todayK, update]);

  const showHint = (message: string) => {
    setHint(message);
    if (hintTimer.current) window.clearTimeout(hintTimer.current);
    hintTimer.current = window.setTimeout(() => setHint(''), 3200);
  };

  const avg = averageGoalPercent(goals, state.habits, state.habitLog, todayK);
  const totalSteps = activeGoals.reduce((n, g) => n + g.milestones.length, 0);
  const doneSteps = activeGoals.reduce((n, g) => n + g.milestones.filter((m) => m.done).length, 0);
  const focusGoals = activeGoals.filter((g) => g.focus);
  const focusCount = focusGoals.length;
  const catsPresent = CATEGORIES.filter((c) => goals.some((g) => g.category === c));
  const filters: Filter[] = ['All', 'Focus', ...catsPresent];

  const shown = goals
    .filter((g) => (filter === 'All' ? true : filter === 'Focus' ? g.focus : g.category === filter))
    .sort((a, b) => Number(Boolean(a.archived)) - Number(Boolean(b.archived)) || Number(b.focus) - Number(a.focus));

  const filterCount = (f: Filter): number => {
    if (f === 'All') return goals.length;
    if (f === 'Focus') return focusCount;
    return goals.filter((g) => g.category === f).length;
  };

  const yearView = useMemo(() => {
    const months = MONTHS.map((name, m) => {
      const inMonth = goals.filter((g) => g.month === m);
      const total = inMonth.reduce((n, g) => n + g.milestones.length, 0);
      const done = inMonth.reduce((n, g) => n + g.milestones.filter((x) => x.done).length, 0);
      return { name, letter: MONTH_LETTERS[m], total, done, goals: inMonth.length };
    });
    return { months, max: Math.max(1, ...months.map((m) => m.total)) };
  }, [goals]);

  let summary = 'The first step is the hardest. Start with one small one.';
  if (activeGoals.length === 0) summary = goals.length === 0 ? 'No goals yet. Add the first one when you are ready.' : 'All your goals are archived. Restore one when you are ready.';
  else if (avg >= 100) summary = 'Every step is done. What a year.';
  else if (avg > 0) summary = `${avg}% of your steps are already behind you.`;

  /* ----------------------------- actions ----------------------------- */

  const toggleFocus = (id: string) => {
    const target = goals.find((g) => g.id === id);
    if (!target) return;
    if (!target.focus && focusCount >= 3) {
      showHint('Three goals can be in focus at a time. Star one off first.');
      return;
    }
    update((s) => ({
      ...s,
      goals: s.goals.map((g) => (g.id === id ? { ...g, focus: !g.focus } : g)),
    }));
  };

  const deleteGoal = (goal: Goal) => {
    if (!window.confirm(`Delete “${goal.title}” and its steps?`)) return;
    update((s) => ({ ...s, goals: s.goals.filter((g) => g.id !== goal.id) }));
  };

  const toggleArchived = (goal: Goal) => {
    update((s) => ({
      ...s,
      goals: s.goals.map((g) => (g.id === goal.id ? { ...g, archived: !g.archived, focus: g.archived ? g.focus : false } : g)),
    }));
  };

  const patchGoal = (goalId: string, patch: Partial<Goal>) =>
    update((s) => ({
      ...s,
      goals: s.goals.map((g) => (g.id === goalId ? { ...g, ...patch } : g)),
    }));

  const toggleMilestone = (goalId: string, milestoneId: string) => {
    const goal = goals.find((g) => g.id === goalId);
    const milestone = goal?.milestones.find((m) => m.id === milestoneId);
    if (goal && milestone && !milestone.done) {
      const blocker = milestoneBlocker(goal, milestone);
      if (blocker) {
        showHint(`“${milestone.title}” depends on “${blocker.title}”. Finish that step first.`);
        return;
      }
    }
    update((s) => ({
      ...s,
      goals: s.goals.map((g) =>
        g.id === goalId
          ? {
              ...g,
              milestones: g.milestones.map((m) =>
                m.id === milestoneId ? { ...m, done: !m.done, doneDate: !m.done ? todayK : undefined } : m,
              ),
            }
          : g,
      ),
    }));
  };

  const addMilestone = (goalId: string) => {
    const text = (drafts[goalId] ?? '').trim();
    if (!text) return;
    const dueDate = (dateDrafts[goalId] ?? '').trim();
    const dependsOn = (depDrafts[goalId] ?? '').trim();
    update((s) => ({
      ...s,
      goals: s.goals.map((g) =>
        g.id === goalId
          ? {
              ...g,
              milestones: [
                ...g.milestones,
                { id: uid('m'), title: text, done: false, dueDate: dueDate || undefined, dependsOn: dependsOn || undefined },
              ],
            }
          : g,
      ),
    }));
    setDrafts((d) => ({ ...d, [goalId]: '' }));
    setDepDrafts((d) => ({ ...d, [goalId]: '' }));
    setDateDrafts((d) => ({ ...d, [goalId]: '' }));
  };

  const setMilestoneDate = (goalId: string, milestoneId: string, dueDate: string) =>
    update((s) => ({
      ...s,
      goals: s.goals.map((g) =>
        g.id === goalId
          ? { ...g, milestones: g.milestones.map((m) => (m.id === milestoneId ? { ...m, dueDate: dueDate || undefined } : m)) }
          : g,
      ),
    }));

  // Recovery actions are always explicit: the user clicks the exact change.
  const moveDeadline = (goal: Goal, date: string) => {
    showHint(`Deadline for “${goal.title}” moved to ${date}. Progress history is kept.`);
    patchGoal(goal.id, { deadline: date, paused: false });
  };
  const togglePaused = (goal: Goal) => patchGoal(goal.id, { paused: !goal.paused });
  const dropOpenMilestone = (goal: Goal, m: { id: string; title: string }) => {
    if (!window.confirm(`Remove the step “${m.title}” from “${goal.title}” to make the plan smaller? Completed steps and notes stay.`)) return;
    update((s) => ({ ...s, goals: s.goals.map((g) => (g.id === goal.id ? { ...g, milestones: g.milestones.filter((x) => x.id !== m.id) } : g)) }));
    showHint('Scope made smaller. The goal was not changed in any other way.');
  };

  const addGoalTask = (goal: Goal) => {
    const title = (goalTaskDrafts[goal.id] ?? '').trim();
    if (!title) return;
    update((s) => ({
      ...s,
      tasks: [
        ...s.tasks,
        { id: uid('t'), title: title.slice(0, 200), area: goal.category, minutes: 30, done: false, pinned: false, goalId: goal.id, dueDate: todayK },
      ],
    }));
    setGoalTaskDrafts((d) => ({ ...d, [goal.id]: '' }));
  };
  const toggleGoalTask = (id: string) =>
    update((s) => ({
      ...s,
      tasks: s.tasks.map((t) => (t.id === id ? { ...t, done: !t.done, doneDate: !t.done ? todayK : undefined } : t)),
    }));

  const removeMilestone = (goalId: string, milestoneId: string) =>
    update((s) => ({
      ...s,
      goals: s.goals.map((g) =>
        g.id === goalId ? { ...g, milestones: g.milestones.filter((m) => m.id !== milestoneId) } : g,
      ),
    }));

  const closeModal = useCallback(() => setModalOpen(false), []);

  const createGoal = (data: GoalDraft) => {
    const goal: Goal = {
      id: uid('g'),
      title: data.title,
      why: data.why,
      category: data.category,
      month: data.month,
      focus: false,
      milestones: data.step ? [{ id: uid('m'), title: data.step, done: false }] : [],
      kind: data.kind,
      progressMode: data.progressMode,
      deadline: data.deadline || undefined,
      notes: data.notes || undefined,
      numericTarget: data.progressMode === 'numeric' ? data.numericTarget : undefined,
      numericUnit: data.progressMode === 'numeric' ? data.numericUnit || undefined : undefined,
      currentValue: data.progressMode === 'numeric' ? 0 : undefined,
      manualProgress: data.progressMode === 'manual' ? 0 : undefined,
      createdAt: todayK,
      year: data.year,
      priority: data.priority,
      difficulty: data.difficulty,
      effortHours: data.effortHours,
      lifeAreaId: data.lifeAreaId || undefined,
      parentId: data.parentId || undefined,
      goalType: data.goalType,
    };
    update((s) => ({ ...s, goals: [...s.goals, goal] }));
    setFilter('All');
    setModalOpen(false);
  };

  return (
    <div className="page goals-page">
      <header className="page-head">
        <div>
          <p className="page-eyebrow">
            <span className="eyebrow-rule" aria-hidden="true" /> Plans · {planYear}
          </p>
          <h1>
            Your {planYear}, in <em>focus.</em>
          </h1>
          <p className="page-sub">
            A handful of goals, twelve months, and small steps that add up. Star up to three goals
            to keep them close.
          </p>
        </div>
        <div className="page-head-actions">
          <span className="status-pill">
            <Icon name="spark" size={14} />
            {yearStatus(new Date())}
          </span>
          <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
            <Icon name="plus" size={16} /> Add a goal
          </button>
        </div>
      </header>

      {hint && (
        <p className="inline-hint goals-hint" role="status">
          {hint}
        </p>
      )}

      <div className="goals-overview">
        <section className="card year-card">
          <p className="eyebrow">The year ahead</p>
          <div className="year-card-main">
            <Ring value={avg} size={142} stroke={6} color="var(--accent)" className="ring-lg">
              <span>
                {avg}
                <small>%</small>
              </span>
            </Ring>
            <div className="year-card-text">
              <h2 className="year-summary">{summary}</h2>
              <p className="card-sub">Average progress across all {planYear} goals</p>
            </div>
          </div>
          <dl className="year-stats">
            <div>
              <dt>Goals set</dt>
              <dd>{goals.length}</dd>
            </div>
            <div>
              <dt>Steps done</dt>
              <dd>
                {doneSteps} <span>of {totalSteps}</span>
              </dd>
            </div>
            <div>
              <dt>In focus</dt>
              <dd>
                {focusCount} <span>of 3</span>
              </dd>
            </div>
          </dl>
        </section>

        <section className="card months-card">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">Milestones by month</p>
              <h2 className="card-title small">Where your steps land</h2>
              <p className="card-sub">
                {doneSteps} of {totalSteps} steps done · bars show all steps due each month
              </p>
            </div>
            <span className="soft-pill">{planYear}</span>
          </header>

          <div className="month-chart" role="img" aria-label="Bar chart of milestones by month for 2027">
            {yearView.months.map((m) => {
              const totalH = m.total === 0 ? 4 : Math.max(8, (m.total / yearView.max) * 118);
              const doneH = m.done === 0 ? 0 : (m.done / yearView.max) * 118;
              return (
                <div
                  key={m.name}
                  className={`mcol ${m.total > 0 ? 'has' : ''}`}
                  title={`${m.name}: ${m.done} of ${m.total} steps done`}
                >
                  <span className="mcount">{m.total > 0 ? m.total : ''}</span>
                  <div className="mcol-area">
                    <div className="mbar" style={{ height: totalH }}>
                      <i style={{ height: doneH }} />
                    </div>
                  </div>
                  <span className="mlabel">{m.letter}</span>
                </div>
              );
            })}
          </div>

          <div className="chart-key">
            <span>
              <i className="key-done" /> done
            </span>
            <span>
              <i className="key-todo" /> still ahead
            </span>
          </div>
        </section>
      </div>

      <div className="goals-bar">
        <div>
          <p className="eyebrow">Your goals</p>
                      <h2 className="section-title">{filter === 'All' ? `All ${planYear} goals` : filter === 'Focus' ? 'Goals in focus' : `${filter} goals`}</h2>
        </div>
        <div className="filters" role="tablist" aria-label="Filter goals">
          {filters.map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={filter === f}
              className={`pill ${filter === f ? 'on' : ''}`}
              onClick={() => setFilter(f)}
            >
              {f === 'Focus' && <Icon name="star" size={12} fill="currentColor" />}
              {f}
              <span className="pill-count">{filterCount(f)}</span>
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="card empty-card">
          <span className="icon-badge">
            <Icon name="goals" size={18} />
          </span>
          <h3>Nothing here yet</h3>
          <p>
            {goals.length === 0
              ? 'Start with one goal you truly care about. You can add more later.'
              : 'No goals match this filter. Pick another one, or add a new goal.'}
          </p>
          <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
            <Icon name="plus" size={16} /> Add a goal
          </button>
        </div>
      ) : (
        <div className="goals-grid">
          {shown.map((g) => {
            const meta = CATEGORY_META[g.category];
            const pct = goalPercent(g, state.habits, state.habitLog, todayK);
            const doneHere = g.milestones.filter((m) => m.done).length;
            const mode = goalProgressMode(g);
            const linked = state.habits.filter((h) => h.goalId === g.id && !h.archived);
            const linkedDone = linked.filter((h) => meetsMinimum(h, entryOf(state.habitLog, h.id, todayK))).length;
            const health = goalHealth(g, state.habits, state.habitLog, todayK);
            const recovery = planGoalRecovery(g, state.habits, state.habitLog, todayK);
            const linkedTasks = state.tasks.filter((t) => t.goalId === g.id && !t.cancelled && !(t.done && g.archived));
            const missed = missedMilestones(g, todayK);
            const showRecovery = !g.archived && (health.state === 'needs-attention' || health.state === 'at-risk' || health.state === 'overdue' || health.state === 'paused');
            return (
              <article
                key={g.id}
                className={`card goal-card ${g.focus ? 'focus' : ''} ${g.archived ? 'archived' : ''}`}
                style={{ '--cat': meta.color } as CSSProperties}
              >
                <header className="goal-top">
                  <span className="cat-pill">
                    <i aria-hidden="true" /> {g.category}
                  </span>
                  <div className="goal-top-actions">
                    {!g.archived && <span className={`v4-health ${health.state}`}>{health.label}</span>}
                    {g.focus && <span className="focus-tag">In focus</span>}
                    <button
                      type="button"
                      className={`ghost-btn star ${g.focus ? 'on' : ''}`}
                      onClick={() => toggleFocus(g.id)}
                      aria-label={g.focus ? `Remove “${g.title}” from focus` : `Put “${g.title}” in focus`}
                      aria-pressed={g.focus}
                      title={g.focus ? 'Remove from focus' : 'Put in focus'}
                    >
                      <Icon name="star" size={15} fill={g.focus ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() => toggleArchived(g)}
                      aria-label={g.archived ? `Restore “${g.title}”` : `Archive “${g.title}”`}
                      title={g.archived ? 'Restore goal' : 'Archive goal'}
                    >
                      <Icon name={g.archived ? 'reset' : 'archive'} size={15} />
                    </button>
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() => deleteGoal(g)}
                      aria-label={`Delete “${g.title}”`}
                      title="Delete goal"
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                </header>

                <div className="goal-head">
                  <div className="goal-head-text">
                    <h3>{g.title}</h3>
                    {g.why && <p className="goal-why">{g.why}</p>}
                  </div>
                  <Ring value={pct} size={60} stroke={8} color={meta.color} className="ring-sm">
                    <span>{pct}%</span>
                  </Ring>
                </div>

                <div className="goal-meta">
                  <span>
                    <Icon name="calendar" size={13} /> {g.deadline ? `Due ${g.deadline}` : `By ${MONTHS[g.month]} ${g.year ?? planYear}`}
                  </span>
                  <span>
                    {mode === 'milestones'
                      ? `${doneHere} of ${g.milestones.length} steps`
                      : mode === 'manual'
                        ? 'Manual progress'
                        : mode === 'numeric'
                          ? `${g.currentValue ?? 0} of ${g.numericTarget ?? 0} ${g.numericUnit ?? ''}`.trim()
                          : 'Habit consistency'}
                  </span>
                  {g.kind && <span className="goal-kind">{GOAL_KINDS.find((k) => k.value === g.kind)?.label ?? g.kind}</span>}
                  {g.priority && <span className={`goal-kind v4-prio ${g.priority}`}>{g.priority} priority</span>}
                  {g.difficulty && <span className="goal-kind">Difficulty {g.difficulty}/5</span>}
                  {g.effortHours ? <span className="goal-kind">~{g.effortHours}h effort</span> : null}
                  {g.archived && <span className="goal-kind archived">Archived</span>}
                </div>

                <Bar3D value={pct} color={meta.color} label={`${g.title} progress`} />

                {!g.archived && g.milestones.some((m) => m.doneDate) && <span className="sr-only">{doneHere} steps done</span>}
                {!g.archived && (
                  <p className="v4-goal-health-line">
                    <span className={`v4-health-dot ${health.state}`} aria-hidden="true" />
                    {health.reason}
                  </p>
                )}
                {g.archived && <p className="v4-goal-health-line">Archived. Restore it to see health and recovery.</p>}

                {pct >= 100 && (
                  <div className="v4-goal-completion">
                    <p className="v4-goal-completion-title">
                      <Icon name="check" size={13} /> Goal complete{g.completedAt ? ` · ${g.completedAt}` : ''}
                    </p>
                    <p className="v4-goal-completion-line">
                      {g.milestones.length > 0
                        ? `${g.milestones.filter((m) => m.done).length} of ${g.milestones.length} steps done`
                        : 'Reached 100%.'}
                      {linked.length > 0 ? ` · ${linked.length} linked habit${linked.length === 1 ? '' : 's'}` : ''}
                      {linkedTasks.length > 0 ? ` · ${linkedTasks.filter((t) => t.done).length} of ${linkedTasks.length} tasks done` : ''}
                    </p>
                    <label className="v4-field v4-field-full">
                      <span>A short reflection (optional)</span>
                      <textarea
                        rows={2}
                        value={g.completionReflection ?? ''}
                        onChange={(e) =>
                          update((s) => ({
                            ...s,
                            goals: s.goals.map((x) => (x.id === g.id ? { ...x, completionReflection: e.target.value.slice(0, 2000) } : x)),
                          }))
                        }
                        placeholder="What worked, what you learned, what you would do again."
                      />
                    </label>
                  </div>
                )}

                {showRecovery && (
                  <div className={`v4-goal-recovery ${health.state}`}>
                    <p className="v4-goal-recovery-title">
                      <Icon name="target" size={13} /> Recovery plan
                    </p>
                    <p>{recovery.summary}</p>
                    {missed.length > 0 && (
                      <p className="v4-goal-recovery-line">Late milestones: {missed.map((m) => `“${m.title}” (${m.dueDate})`).join(', ')}</p>
                    )}
                    {recovery.nextStep && <p className="v4-goal-recovery-line">Next unblocked step: {recovery.nextStep.title}</p>}
                    <div className="v4-goal-recovery-actions">
                      {recovery.suggestedDeadline && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => moveDeadline(g, recovery.suggestedDeadline as string)}>
                          Move deadline to {recovery.suggestedDeadline}
                        </button>
                      )}
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => togglePaused(g)}>
                        {g.paused ? 'Resume goal' : 'Pause goal'}
                      </button>
                      {recovery.nextStep && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => dropOpenMilestone(g, recovery.nextStep as { id: string; title: string })}>
                          Remove next step (smaller scope)
                        </button>
                      )}
                    </div>
                    <p className="v4-formula">Nothing changes until you press a button. Progress history is always kept.</p>
                  </div>
                )}

                {mode === 'manual' && !g.archived && (
                  <label className="goal-control goal-slider">
                    <span>Move progress: {pct}%</span>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="5"
                      value={g.manualProgress ?? 0}
                      onChange={(e) => patchGoal(g.id, { manualProgress: Number(e.target.value) })}
                      aria-label={`Manual progress for ${g.title}`}
                    />
                  </label>
                )}
                {mode === 'numeric' && !g.archived && (
                  <form
                    className="goal-control goal-numeric"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const input = e.currentTarget.elements.namedItem('goal-value') as HTMLInputElement | null;
                      const v = Number(input?.value);
                      if (!input || input.value.trim() === '' || !Number.isFinite(v)) return;
                      const next = Math.max(0, Math.round(v * 100) / 100);
                      patchGoal(g.id, {
                        currentValue: next,
                        updates: [...(g.updates ?? []), { date: todayK, value: next }].slice(-200),
                      });
                      input.value = '';
                    }}
                  >
                    <label htmlFor={`goal-val-${g.id}`}>
                      Log progress{g.numericUnit ? ` (${g.numericUnit})` : ''}
                    </label>
                    <input id={`goal-val-${g.id}`} name="goal-value" className="input" type="number" min="0" step="any" inputMode="decimal" placeholder={String(g.currentValue ?? 0)} />
                    <button type="submit" className="btn btn-ghost btn-sm">
                      Update
                    </button>
                  </form>
                )}
                {mode === 'habits' && linked.length === 0 && <p className="goal-mode-note">Link a habit to this goal from the Habits page to make this measure work.</p>}
                {mode !== 'milestones' && g.milestones.length > 0 && (
                  <p className="goal-mode-note">
                    Steps below are a checklist. Progress uses only “{GOAL_PROGRESS_MODES.find((m) => m.value === mode)?.label}”, so nothing is counted twice.
                  </p>
                )}
                {g.notes && <p className="goal-notes">{g.notes}</p>}

                {linked.length > 0 && (
                  <div className="goal-habits" aria-label={`Habits that support this goal: ${linked.map((h) => h.name).join(', ')}`}>
                    <Icon name="habits" size={13} />
                    <span>
                      {linked.length} {linked.length === 1 ? 'habit supports' : 'habits support'} this goal · {linkedDone} done today
                    </span>
                  </div>
                )}

                {!g.archived && (
                  <div className="v4-goal-tasks">
                    <div className="list-label">
                      <span>Tasks that move this goal</span>
                      <em>{linkedTasks.length === 0 ? 'none yet' : `${linkedTasks.filter((t) => t.done).length} of ${linkedTasks.length} done`}</em>
                    </div>
                    {linkedTasks.length > 0 && (
                      <ul className="v4-goal-task-list">
                        {linkedTasks.map((t) => (
                          <li key={t.id} className={t.done ? 'done' : ''}>
                            <button type="button" role="checkbox" aria-checked={t.done} className="step-check" onClick={() => toggleGoalTask(t.id)} aria-label={`${t.done ? 'Mark as not done' : 'Mark as done'}: ${t.title}`}>
                              <Icon name="check" size={11} />
                            </button>
                            <span>{t.title}</span>
                            <em>{t.dueDate ?? 'no date'} · {t.minutes}m</em>
                          </li>
                        ))}
                      </ul>
                    )}
                    <form
                      className="step-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        addGoalTask(g);
                      }}
                    >
                      <span className="step-plus" aria-hidden="true">+</span>
                      <input
                        value={goalTaskDrafts[g.id] ?? ''}
                        onChange={(e) => setGoalTaskDrafts((d) => ({ ...d, [g.id]: e.target.value }))}
                        placeholder="Add a 30-minute task for this goal, due today…"
                        aria-label={`Add a task for ${g.title}`}
                        maxLength={200}
                      />
                      <button type="submit" className="step-add" disabled={!(goalTaskDrafts[g.id] ?? '').trim()}>
                        Add
                      </button>
                    </form>
                  </div>
                )}

                <ul className="steps">
                  {g.milestones.map((m) => {
                    const blocker = milestoneBlocker(g, m);
                    return (
                      <li key={m.id} className={`step ${m.done ? 'done' : ''} ${blocker ? 'blocked' : ''}`}>
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={m.done}
                          className="step-check"
                          onClick={() => toggleMilestone(g.id, m.id)}
                          aria-label={`${m.done ? 'Mark as not done' : 'Mark as done'}: ${m.title}`}
                        >
                          <Icon name="check" size={11} />
                        </button>
                        <span className="step-title">
                          {m.title}
                          {blocker && !m.done && <em className="v4-step-dep">after “{blocker.title}”</em>}
                          {m.dueDate && !m.done && m.dueDate < todayK && !g.archived && <em className="v4-step-late">late · due {m.dueDate}</em>}
                        </span>
                        {!m.done && !g.archived && (
                          <input
                            className="v4-step-date"
                            type="date"
                            value={m.dueDate ?? ''}
                            onChange={(e) => setMilestoneDate(g.id, m.id, e.target.value)}
                            aria-label={`Target date for ${m.title}`}
                          />
                        )}
                        <button
                          type="button"
                          className="step-remove"
                          onClick={() => removeMilestone(g.id, m.id)}
                          aria-label={`Remove step “${m.title}”`}
                          title="Remove step"
                        >
                          <Icon name="close" size={12} />
                        </button>
                      </li>
                    );
                  })}
                  {g.milestones.length === 0 && (
                    <li className="step-empty">No steps yet. Break this goal into small, kind steps.</li>
                  )}
                </ul>

                <form
                  className="step-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    addMilestone(g.id);
                  }}
                >
                  <span className="step-plus" aria-hidden="true">
                    +
                  </span>
                  <input
                    value={drafts[g.id] ?? ''}
                    onChange={(e) => setDrafts((d) => ({ ...d, [g.id]: e.target.value }))}
                    placeholder="Add a small step…"
                    aria-label={`Add a step to ${g.title}`}
                  />
                  <input
                    className="v4-step-date"
                    type="date"
                    value={dateDrafts[g.id] ?? ''}
                    onChange={(e) => setDateDrafts((d) => ({ ...d, [g.id]: e.target.value }))}
                    aria-label={`Target date for the new step of ${g.title}`}
                  />
                  <select
                    className="select v4-step-dep-select"
                    value={depDrafts[g.id] ?? ''}
                    onChange={(e) => setDepDrafts((d) => ({ ...d, [g.id]: e.target.value }))}
                    aria-label={`Must come after which step of ${g.title}`}
                  >
                    <option value="">No dependency</option>
                    {g.milestones.filter((m) => !m.done).map((m) => (
                      <option key={m.id} value={m.id}>
                        After: {m.title.slice(0, 28)}
                      </option>
                    ))}
                  </select>
                  <button type="submit" className="step-add" disabled={!(drafts[g.id] ?? '').trim()}>
                    Add
                  </button>
                </form>
              </article>
            );
          })}
        </div>
      )}

      <p className="goals-foot">
        <Icon name="spark" size={13} /> Everything is saved on this device. Use the reset button in
        the sidebar to return to the sample planner.
      </p>

      {modalOpen && <GoalModal onClose={closeModal} onCreate={createGoal} goals={goals} lifeAreas={state.lifeAreas} defaultYear={planYear} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Add goal window                                                     */
/* ------------------------------------------------------------------ */

interface GoalDraft {
  title: string;
  why: string;
  category: Category;
  month: number;
  step: string;
  kind: GoalKind;
  progressMode: GoalProgressMode;
  deadline: string;
  notes: string;
  numericTarget: number;
  numericUnit: string;
  year: number;
  priority: GoalPriority;
  difficulty: number;
  effortHours?: number;
  lifeAreaId: string;
  parentId: string;
  goalType: GoalType;
}

interface GoalModalProps {
  onClose: () => void;
  onCreate: (data: GoalDraft) => void;
  goals: Goal[];
  lifeAreas: { id: string; name: string }[];
  defaultYear: number;
}

function GoalModal({ onClose, onCreate, goals, lifeAreas, defaultYear }: GoalModalProps) {
  const [title, setTitle] = useState('');
  const [why, setWhy] = useState('');
  const [category, setCategory] = useState<Category>('Growth');
  const [month, setMonth] = useState(11);
  const [step, setStep] = useState('');
  const [kind, setKind] = useState<GoalKind>('yearly');
  const [progressMode, setProgressMode] = useState<GoalProgressMode>('milestones');
  const [deadline, setDeadline] = useState('');
  const [notes, setNotes] = useState('');
  const [numericTarget, setNumericTarget] = useState('');
  const [numericUnit, setNumericUnit] = useState('');
  const [year, setYear] = useState(defaultYear);
  const [priority, setPriority] = useState<GoalPriority>('medium');
  const [difficulty, setDifficulty] = useState(3);
  const [effortHours, setEffortHours] = useState('');
  const [lifeAreaId, setLifeAreaId] = useState('');
  const [parentId, setParentId] = useState('');
  const [goalType, setGoalType] = useState<GoalType>('milestone');
  const [error, setError] = useState('');
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Give the goal a name.');
      return;
    }
    let target = 0;
    if (progressMode === 'numeric') {
      target = Number(numericTarget);
      if (!Number.isFinite(target) || target <= 0) {
        setError('A numeric goal needs a target above 0.');
        return;
      }
    }
    const hours = Number(effortHours);
    onCreate({
      title: title.trim(),
      why: why.trim(),
      category,
      month,
      step: step.trim(),
      kind,
      progressMode,
      deadline,
      notes: notes.trim(),
      numericTarget: Math.round(target * 100) / 100,
      numericUnit: numericUnit.trim(),
      year,
      priority,
      difficulty,
      effortHours: effortHours.trim() !== '' && Number.isFinite(hours) && hours > 0 ? Math.round(hours * 10) / 10 : undefined,
      lifeAreaId,
      parentId,
      goalType,
    });
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="goal-modal-title">
        <header className="modal-head">
          <div>
            <p className="eyebrow">New goal · {year}</p>
            <h2 id="goal-modal-title" className="modal-title">
              What would make {year} feel <em>well spent?</em>
            </h2>
          </div>
          <button type="button" className="round-btn" onClick={onClose} aria-label="Close window">
            <Icon name="close" size={16} />
          </button>
        </header>

        <form onSubmit={submit} noValidate>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="field">
            <label htmlFor="goal-title">Goal</label>
            <input
              id="goal-title"
              ref={titleRef}
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Learn to swim properly"
              maxLength={70}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="goal-why">Why it matters (optional)</label>
            <input
              id="goal-why"
              className="input"
              value={why}
              onChange={(e) => setWhy(e.target.value)}
              placeholder="One line that will keep you going"
              maxLength={120}
            />
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="goal-category">Area of life</label>
              <select
                id="goal-category"
                className="select"
                value={category}
                onChange={(e) => setCategory(e.target.value as Category)}
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c} — {CATEGORY_META[c].blurb}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="goal-month">Finish by</label>
              <div className="v4-month-year">
                <select id="goal-month" className="select" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
                  {MONTHS.map((m, i) => (
                    <option key={m} value={i}>
                      {m}
                    </option>
                  ))}
                </select>
                <select className="select" value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Goal year">
                  {[2025, 2026, 2027, 2028, 2029, 2030].map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="goal-goaltype">Kind of goal</label>
              <select id="goal-goaltype" className="select" value={goalType} onChange={(e) => setGoalType(e.target.value as GoalType)}>
                {GOAL_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="goal-area">Life area (optional)</label>
              <select id="goal-area" className="select" value={lifeAreaId} onChange={(e) => setLifeAreaId(e.target.value)}>
                <option value="">Not linked</option>
                {lifeAreas.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </div>
          </div>
          <p className="field-hint">{GOAL_TYPES.find((t) => t.value === goalType)?.hint}</p>

          <div className="field-row three">
            <div className="field">
              <label htmlFor="goal-priority">Priority</label>
              <select id="goal-priority" className="select" value={priority} onChange={(e) => setPriority(e.target.value as GoalPriority)}>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="goal-difficulty">Difficulty</label>
              <select id="goal-difficulty" className="select" value={difficulty} onChange={(e) => setDifficulty(Number(e.target.value))}>
                {[1, 2, 3, 4, 5].map((d) => (
                  <option key={d} value={d}>{d} {d === 1 ? '(easy)' : d === 5 ? '(very hard)' : ''}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="goal-effort">Expected effort (h)</label>
              <input id="goal-effort" className="input" type="number" min="0" step="1" value={effortHours} onChange={(e) => setEffortHours(e.target.value)} placeholder="e.g. 40" />
            </div>
          </div>

          <div className="field">
            <label htmlFor="goal-parent">Part of a larger goal (optional)</label>
            <select id="goal-parent" className="select" value={parentId} onChange={(e) => setParentId(e.target.value)}>
              <option value="">It is a top-level goal</option>
              {goals.filter((g) => !g.archived).map((g) => (
                <option key={g.id} value={g.id}>{g.title}</option>
              ))}
            </select>
            <p className="field-hint">Example: a quarterly goal that serves an annual goal.</p>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="goal-kind">Goal type</label>
              <select id="goal-kind" className="select" value={kind} onChange={(e) => setKind(e.target.value as GoalKind)}>
                {GOAL_KINDS.map((k) => (
                  <option key={k.value} value={k.value}>
                    {k.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="goal-mode">Measure progress by</label>
              <select id="goal-mode" className="select" value={progressMode} onChange={(e) => setProgressMode(e.target.value as GoalProgressMode)}>
                {GOAL_PROGRESS_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="field-hint">{GOAL_PROGRESS_MODES.find((m) => m.value === progressMode)?.hint}</p>

          {progressMode === 'numeric' && (
            <div className="field-row">
              <div className="field">
                <label htmlFor="goal-target">Target amount</label>
                <input id="goal-target" className="input" type="number" min="1" step="any" inputMode="decimal" value={numericTarget} onChange={(e) => setNumericTarget(e.target.value)} placeholder="e.g. 12" />
              </div>
              <div className="field">
                <label htmlFor="goal-unit">Unit (optional)</label>
                <input id="goal-unit" className="input" value={numericUnit} onChange={(e) => setNumericUnit(e.target.value)} placeholder="e.g. books, km, ₹" maxLength={20} />
              </div>
            </div>
          )}

          <div className="field-row">
            <div className="field">
              <label htmlFor="goal-deadline">Exact deadline (optional)</label>
              <input id="goal-deadline" className="input" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="goal-notes">Notes (optional)</label>
              <input id="goal-notes" className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything worth remembering" maxLength={200} />
            </div>
          </div>

          <div className="field">
            <label htmlFor="goal-step">First small step (optional)</label>
            <input
              id="goal-step"
              className="input"
              value={step}
              onChange={(e) => setStep(e.target.value)}
              placeholder="e.g. Find a beginner class near home"
              maxLength={90}
            />
          </div>

          <footer className="modal-foot">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={!title.trim()}>
              <Icon name="check" size={15} /> Set this goal
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}
