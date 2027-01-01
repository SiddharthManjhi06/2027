import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Icon, type IconName } from '../icons';
import { usePlanner } from '../store';
import { useTodayKey } from '../hooks';
import type { Routine, RoutineStep } from '../types';
import {
  ROUTINE_COLORS,
  ROUTINE_TEMPLATES,
  completeRoutine,
  isRoutineOn,
  pauseRoutine,
  resetRoutineRun,
  routineEstimatedMinutes,
  routineFromTemplate,
  routineHistory,
  routineIsRunning,
  routineProgress,
  routineStats,
  routinesOn,
  runElapsedMs,
  runOf,
  skipRoutineStep,
  startRoutine,
  toggleRoutineStep,
  type RoutineTemplate,
} from '../routineLogic';
import { entryOf, habitIcon, meetsMinimum } from '../habitLogic';
import { parseDayKey, uid } from '../utils';

const ROUTINE_ICONS: IconName[] = ['sun', 'moon', 'book', 'activity', 'target', 'leaf', 'flame', 'clock', 'drop', 'bed', 'pen', 'routine'];
const DAY_INITIALS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function scheduleText(r: Routine): string {
  const on = r.days.map((v, i) => (v ? DAY_INITIALS[i] : '')).filter(Boolean);
  if (on.length === 0) return 'No days picked';
  if (on.length === 7) return 'Every day';
  if (on.length === 5 && r.days.slice(0, 5).every(Boolean) && !r.days[5] && !r.days[6]) return 'Weekdays';
  if (on.length === 2 && !r.days.slice(0, 5).some(Boolean) && r.days[5] && r.days[6]) return 'Weekends';
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].filter((_, i) => r.days[i]).join(', ');
}

function dayName(key: string): string {
  const d = parseDayKey(key);
  return d.toLocaleDateString('en-GB', { weekday: 'short' });
}

export function RoutinesPage() {
  const { state, update } = usePlanner();
  const todayK = useTodayKey();
  const [now, setNow] = useState(() => Date.now());
  const [editing, setEditing] = useState<Routine | null>(null);
  const [creating, setCreating] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [status, setStatus] = useState('');
  const statusTimer = useRef<number | null>(null);

  const active = state.routines.filter((r) => !r.archived);
  const archived = state.routines.filter((r) => r.archived);
  const due = routinesOn(state.routines, todayK);

  const anyRunning = due.some((r) => routineIsRunning(runOf(state.routineLog, todayK, r.id)));
  useEffect(() => {
    if (!anyRunning) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [anyRunning]);

  useEffect(
    () => () => {
      if (statusTimer.current) window.clearTimeout(statusTimer.current);
    },
    [],
  );

  const announce = (message: string) => {
    setStatus(message);
    if (statusTimer.current) window.clearTimeout(statusTimer.current);
    statusTimer.current = window.setTimeout(() => setStatus(''), 3200);
  };

  const saveRoutine = (routine: Routine, isNew: boolean) => {
    update((s) => ({
      ...s,
      routines: isNew ? [...s.routines, routine] : s.routines.map((r) => (r.id === routine.id ? routine : r)),
    }));
    setEditing(null);
    setCreating(false);
    announce(isNew ? `Added routine “${routine.name}”.` : `Saved “${routine.name}”.`);
  };

  const addFromTemplate = (tpl: RoutineTemplate) => {
    const routine = routineFromTemplate(tpl, todayK);
    saveRoutine(routine, true);
  };

  const setArchived = (r: Routine, archivedFlag: boolean) => {
    update((s) => ({ ...s, routines: s.routines.map((x) => (x.id === r.id ? { ...x, archived: archivedFlag } : x)) }));
    announce(archivedFlag ? `Archived “${r.name}”.` : `Restored “${r.name}”.`);
  };

  const removeRoutine = (r: Routine) => {
    if (!window.confirm(`Delete routine “${r.name}” and its step history?`)) return;
    update((s) => {
      const routineLog: typeof s.routineLog = {};
      for (const [key, day] of Object.entries(s.routineLog)) {
        const copy = { ...day };
        delete copy[r.id];
        if (Object.keys(copy).length > 0) routineLog[key] = copy;
      }
      return { ...s, routines: s.routines.filter((x) => x.id !== r.id), routineLog };
    });
    announce(`Deleted “${r.name}”.`);
  };

  const completedToday = due.filter((r) => routineProgress(r, runOf(state.routineLog, todayK, r.id)).complete).length;

  return (
    <div className="page routines-page">
      <header className="page-head">
        <div>
          <p className="page-eyebrow">
            <span className="eyebrow-rule" aria-hidden="true" /> Routines
          </p>
          <h1>
            Small sequences, <em>gently kept.</em>
          </h1>
          <p className="page-sub">
            Group a few steps into a routine. Start it, pause it, skip a step when life gets in the way.
            A routine never ticks a habit for you. Tick the habit itself on the Habits page or Today.
          </p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            <Icon name="plus" size={16} /> New routine
          </button>
        </div>
      </header>

      {status && (
        <p className="inline-hint" role="status">
          {status}
        </p>
      )}

      <section className="card rt-today-card">
        <header className="card-head">
          <div className="card-head-left">
            <span className="icon-badge sage">
              <Icon name="routine" size={17} />
            </span>
            <div>
              <p className="eyebrow">Today · {dayName(todayK)}</p>
              <h2 className="card-title">Your routines for today</h2>
              <p className="card-sub">
                {due.length === 0
                  ? 'No routines are planned for today'
                  : `${completedToday} of ${due.length} complete · ${due.reduce((n, r) => n + r.steps.length, 0)} steps in total`}
              </p>
            </div>
          </div>
        </header>

        {due.length === 0 ? (
          <div className="rt-empty">
            <p className="empty-note">No routines are due today. Start from a template or build your own.</p>
            <div className="rt-tpl-row">
              {ROUTINE_TEMPLATES.slice(0, 3).map((t) => (
                <button key={t.id} type="button" className="btn btn-ghost" onClick={() => addFromTemplate(t)}>
                  <Icon name={t.icon as IconName} size={14} /> {t.name}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="rt-today-list">
            {due.map((r) => (
              <RoutineRunner key={r.id} routine={r} todayK={todayK} now={now} onEdit={() => setEditing(r)} />
            ))}
          </div>
        )}
      </section>

      <div className="rt-bar">
        <div>
          <p className="eyebrow">All routines</p>
          <h2 className="section-title">{active.length} active</h2>
        </div>
        {archived.length > 0 && (
          <button type="button" className="btn btn-ghost" onClick={() => setShowArchived((v) => !v)} aria-pressed={showArchived}>
            <Icon name="archive" size={14} /> {showArchived ? 'Hide archived' : `Show archived (${archived.length})`}
          </button>
        )}
      </div>

      {active.length === 0 ? (
        <div className="card empty-card">
          <span className="icon-badge">
            <Icon name="routine" size={18} />
          </span>
          <h3>No routines yet</h3>
          <p>Pick a template to start. You can change every step, time and day later.</p>
          <div className="rt-tpl-grid">
            {ROUTINE_TEMPLATES.map((t) => (
              <button key={t.id} type="button" className="rt-tpl" onClick={() => addFromTemplate(t)}>
                <span className="rt-tpl-icon" aria-hidden="true">
                  <Icon name={t.icon as IconName} size={18} />
                </span>
                <span className="rt-tpl-text">
                  <b>{t.name}</b>
                  <em>{t.description}</em>
                  <small>
                    {t.steps.length} steps · about {t.steps.reduce((n, s) => n + s.minutes, 0)} min
                  </small>
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="rt-grid">
          {active.map((r) => (
            <RoutineCard
              key={r.id}
              routine={r}
              todayK={todayK}
              onEdit={() => setEditing(r)}
              onArchive={() => setArchived(r, true)}
              onDelete={() => removeRoutine(r)}
            />
          ))}
        </div>
      )}

      {showArchived && archived.length > 0 && (
        <div className="rt-grid rt-archived">
          {archived.map((r) => (
            <RoutineCard
              key={r.id}
              routine={r}
              todayK={todayK}
              onEdit={() => setEditing(r)}
              onArchive={() => setArchived(r, false)}
              onDelete={() => removeRoutine(r)}
            />
          ))}
        </div>
      )}

      {(creating || editing) && (
        <RoutineModal
          routine={editing}
          todayK={todayK}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSave={(r) => saveRoutine(r, editing === null)}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Today runner                                                        */
/* ------------------------------------------------------------------ */

function RoutineRunner({ routine, todayK, now, onEdit }: { routine: Routine; todayK: string; now: number; onEdit: () => void }) {
  const { state, update } = usePlanner();
  const run = runOf(state.routineLog, todayK, routine.id);
  const progress = routineProgress(routine, run);
  const running = routineIsRunning(run);
  const elapsed = runElapsedMs(run, now);
  const estimate = routineEstimatedMinutes(routine);

  const act = (fn: (log: typeof state.routineLog) => typeof state.routineLog) =>
    update((s) => ({ ...s, routineLog: fn(s.routineLog) }));

  return (
    <article className="rt-run" style={{ '--rt-color': routine.color } as CSSProperties}>
      <header className="rt-run-head">
        <span className="rt-icon" aria-hidden="true">
          <Icon name={routine.icon as IconName} size={18} />
        </span>
        <div className="rt-run-title">
          <h3>{routine.name}</h3>
          <p>
            {routine.time ? `${routine.time} · ` : ''}
            {estimate > 0 ? `about ${estimate} min · ` : ''}
            {progress.done} of {progress.total} steps done
            {progress.skipped > 0 ? ` · ${progress.skipped} skipped` : ''}
          </p>
        </div>
        <div className="rt-run-actions">
          {!progress.complete && !running && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => act((l) => startRoutine(l, todayK, routine.id, Date.now()))}>
              <Icon name="play" size={13} fill="currentColor" /> {progress.done > 0 || run.elapsedMs ? 'Resume' : 'Start'}
            </button>
          )}
          {running && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => act((l) => pauseRoutine(l, todayK, routine.id, Date.now()))}>
              <Icon name="pause" size={13} /> Pause
            </button>
          )}
          {progress.complete ? (
            <span className="rt-done-pill">
              <Icon name="check" size={12} /> Done
            </span>
          ) : (
            progress.done + progress.skipped > 0 && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => act((l) => completeRoutine(l, todayK, routine.id, Date.now()))}>
                Finish routine
              </button>
            )
          )}
        </div>
      </header>

      <div className="rt-progress" aria-hidden="true">
        <i style={{ width: `${progress.pct}%` }} />
      </div>

      {running && (
        <p className="rt-timer" role="timer">
          <Icon name="clock" size={13} /> Running for {Math.floor(elapsed / 60000)}m {Math.floor((elapsed % 60000) / 1000)}s
          {progress.nextStep ? ` · now: ${progress.nextStep.title}` : ''}
        </p>
      )}
      {!running && !progress.complete && elapsed > 0 && <p className="rt-timer">Paused after {Math.floor(elapsed / 60000)}m {Math.floor((elapsed % 60000) / 1000)}s.</p>}

      <ol className="rt-steps">
        {routine.steps.map((step) => {
          const done = run.done.includes(step.id);
          const skipped = run.skipped.includes(step.id);
          const linked = step.habitId ? state.habits.find((h) => h.id === step.habitId && !h.archived) : undefined;
          const linkedDone = linked ? meetsMinimum(linked, entryOf(state.habitLog, linked.id, todayK)) : false;
          return (
            <li key={step.id} className={`rt-step ${done ? 'done' : ''} ${skipped ? 'skipped' : ''}`}>
              <button
                type="button"
                role="checkbox"
                aria-checked={done}
                className="step-check"
                onClick={() => act((l) => toggleRoutineStep(l, todayK, routine, step.id, Date.now()))}
                aria-label={`${done ? 'Mark as not done' : 'Mark as done'}: ${step.title}`}
              >
                <Icon name="check" size={11} />
              </button>
              <span className="rt-step-text">
                <span className="rt-step-title">
                  {step.title}
                  {step.minutes ? <small> · {step.minutes} min</small> : null}
                </span>
                {linked && (
                  <span className={`rt-step-link ${linkedDone ? 'on' : ''}`}>
                    <Icon name={habitIcon(linked)} size={11} /> Habit: {linked.name} — {linkedDone ? 'done today' : 'tick it on Habits'}
                  </span>
                )}
              </span>
              <button
                type="button"
                className="rt-skip"
                onClick={() => act((l) => skipRoutineStep(l, todayK, routine, step.id, Date.now()))}
                aria-pressed={skipped}
                title={skipped ? 'Un-skip this step' : 'Skip this step'}
              >
                {skipped ? 'Skipped' : 'Skip'}
              </button>
            </li>
          );
        })}
        {routine.steps.length === 0 && <li className="rt-step-empty">This routine has no steps yet. Edit it to add some.</li>}
      </ol>

      <footer className="rt-run-foot">
        <span>{progress.remaining === 0 ? 'All steps handled.' : `${progress.remaining} ${progress.remaining === 1 ? 'step' : 'steps'} left`}</span>
        <span className="rt-run-links">
          {run.elapsedMs || run.done.length ? (
            <button type="button" className="link-btn" onClick={() => act((l) => resetRoutineRun(l, todayK, routine.id))}>
              Clear today’s run
            </button>
          ) : null}
          <button type="button" className="link-btn" onClick={onEdit}>
            Edit routine
          </button>
        </span>
      </footer>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Routine card                                                        */
/* ------------------------------------------------------------------ */

interface RoutineCardProps {
  routine: Routine;
  todayK: string;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
}

function RoutineCard({ routine, todayK, onEdit, onArchive, onDelete }: RoutineCardProps) {
  const { state } = usePlanner();
  const stats = routineStats(state.routineLog, routine, todayK);
  const history = routineHistory(state.routineLog, routine, todayK, 14);
  const estimate = routineEstimatedMinutes(routine);
  const scheduledToday = isRoutineOn(routine, todayK);

  return (
    <article className={`card rt-card ${routine.archived ? 'archived' : ''}`} style={{ '--rt-color': routine.color } as CSSProperties}>
      <header className="rt-card-head">
        <span className="rt-icon" aria-hidden="true">
          <Icon name={routine.icon as IconName} size={18} />
        </span>
        <div className="rt-card-title">
          <h3>{routine.name}</h3>
          <p>
            {scheduleText(routine)}
            {routine.time ? ` · ${routine.time}` : ''}
            {estimate > 0 ? ` · ${estimate} min` : ''}
            {scheduledToday ? ' · today' : ''}
          </p>
        </div>
        <div className="rt-card-actions">
          <button type="button" className="ghost-btn" onClick={onEdit} aria-label={`Edit ${routine.name}`} title="Edit routine">
            <Icon name="pencil" size={15} />
          </button>
          <button type="button" className="ghost-btn" onClick={onArchive} aria-label={routine.archived ? `Restore ${routine.name}` : `Archive ${routine.name}`} title={routine.archived ? 'Restore' : 'Archive'}>
            <Icon name={routine.archived ? 'reset' : 'archive'} size={15} />
          </button>
          <button type="button" className="ghost-btn" onClick={onDelete} aria-label={`Delete ${routine.name}`} title="Delete routine">
            <Icon name="trash" size={15} />
          </button>
        </div>
      </header>
      {routine.description && <p className="rt-card-desc">{routine.description}</p>}
      <ol className="rt-card-steps">
        {routine.steps.map((s) => (
          <li key={s.id}>
            <span>{s.title}</span>
            {s.minutes ? <small>{s.minutes}m</small> : null}
          </li>
        ))}
      </ol>
      <div className="rt-card-stats">
        <span>
          <b>{stats.consistency}%</b> consistency
        </span>
        <span>
          <b>{stats.completedDays}</b> of {stats.scheduledDays} due days
        </span>
        <span>
          <b>{stats.currentStreak}</b> day streak
        </span>
      </div>
      <div className="rt-history" aria-label="Last 14 days">
        {history.map((d) => (
          <i key={d.key} className={`${d.state} ${d.isToday ? 'today' : ''}`} title={`${d.key}: ${d.state}`} />
        ))}
      </div>
      {routine.notes && <p className="rt-notes">{routine.notes}</p>}
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Routine builder                                                     */
/* ------------------------------------------------------------------ */

interface RoutineModalProps {
  routine: Routine | null;
  todayK: string;
  onClose: () => void;
  onSave: (routine: Routine) => void;
}

function draftFrom(routine: Routine | null, todayK: string): Routine {
  if (routine) return { ...routine, days: [...routine.days], steps: routine.steps.map((s) => ({ ...s })) };
  return {
    id: uid('r'),
    name: '',
    description: '',
    icon: 'sun',
    color: ROUTINE_COLORS[0],
    days: [true, true, true, true, true, true, true],
    time: '',
    duration: undefined,
    steps: [{ id: uid('rs'), title: '', minutes: 5 }],
    notes: '',
    archived: false,
    createdAt: todayK,
  };
}

function RoutineModal({ routine, todayK, onClose, onSave }: RoutineModalProps) {
  const { state } = usePlanner();
  const [draft, setDraft] = useState<Routine>(() => draftFrom(routine, todayK));
  const [error, setError] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const set = <K extends keyof Routine>(key: K, value: Routine[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    if (error) setError('');
  };

  const setStep = (id: string, patch: Partial<RoutineStep>) =>
    setDraft((d) => ({ ...d, steps: d.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));

  const addStep = () => setDraft((d) => ({ ...d, steps: [...d.steps, { id: uid('rs'), title: '', minutes: 5 }] }));

  const removeStep = (id: string) => setDraft((d) => ({ ...d, steps: d.steps.filter((s) => s.id !== id) }));

  const moveStep = (index: number, dir: -1 | 1) =>
    setDraft((d) => {
      const next = [...d.steps];
      const target = index + dir;
      if (target < 0 || target >= next.length) return d;
      [next[index], next[target]] = [next[target], next[index]];
      return { ...d, steps: next };
    });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const name = draft.name.trim();
    if (!name) {
      setError('Give the routine a name.');
      nameRef.current?.focus();
      return;
    }
    if (!draft.days.some(Boolean)) {
      setError('Pick at least one day for this routine.');
      return;
    }
    const steps = draft.steps
      .map((s) => ({ ...s, title: s.title.trim() }))
      .filter((s) => s.title.length > 0)
      .map((s) => ({ ...s, minutes: s.minutes && s.minutes > 0 ? Math.min(600, Math.round(s.minutes)) : undefined }));
    if (steps.length === 0) {
      setError('Add at least one step with a name.');
      return;
    }
    const total = steps.reduce((n, s) => n + (s.minutes ?? 0), 0);
    onSave({
      ...draft,
      name,
      description: draft.description.trim(),
      steps,
      duration: total > 0 ? total : undefined,
      time: draft.time && /^\d{2}:\d{2}$/.test(draft.time) ? draft.time : undefined,
      notes: draft.notes?.trim() || undefined,
      archived: routine?.archived ?? false,
    });
  };

  const habits = state.habits.filter((h) => !h.archived);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal rt-modal" role="dialog" aria-modal="true" aria-labelledby="rt-modal-title">
        <header className="modal-head">
          <div>
            <p className="eyebrow">{routine ? 'Edit routine' : 'New routine'}</p>
            <h2 id="rt-modal-title" className="modal-title">
              Shape the <em>sequence.</em>
            </h2>
          </div>
          <button type="button" className="round-btn" onClick={onClose} aria-label="Close window">
            <Icon name="close" size={16} />
          </button>
        </header>

        <form onSubmit={submit} noValidate>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <div className="field">
            <label htmlFor="rt-name">Routine name</label>
            <input
              id="rt-name"
              ref={nameRef}
              className="input"
              value={draft.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder="e.g. Slow morning"
              maxLength={60}
            />
          </div>

          <div className="field">
            <label htmlFor="rt-desc">Description (optional)</label>
            <input
              id="rt-desc"
              className="input"
              value={draft.description}
              onChange={(e) => set('description', e.target.value)}
              placeholder="One line about what this routine is for"
              maxLength={160}
            />
          </div>

          <div className="field">
            <label>Icon and colour</label>
            <div className="rt-icon-row">
              <div className="hb-icon-grid" role="group" aria-label="Routine icon">
                {ROUTINE_ICONS.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    className={`hb-icon-opt ${draft.icon === ic ? 'on' : ''}`}
                    onClick={() => set('icon', ic)}
                    aria-pressed={draft.icon === ic}
                    aria-label={ic}
                    title={ic}
                  >
                    <Icon name={ic} size={16} />
                  </button>
                ))}
              </div>
              <div className="rt-colors" role="group" aria-label="Routine colour">
                {ROUTINE_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`rt-color ${draft.color === c ? 'on' : ''}`}
                    style={{ background: c }}
                    onClick={() => set('color', c)}
                    aria-pressed={draft.color === c}
                    aria-label={`Colour ${c}`}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="rt-time">Start time (optional)</label>
              <input id="rt-time" className="input" type="time" value={draft.time ?? ''} onChange={(e) => set('time', e.target.value)} />
            </div>
            <div className="field">
              <label>Days</label>
              <div className="rt-days" role="group" aria-label="Scheduled days">
                {draft.days.map((on, i) => (
                  <button
                    key={i}
                    type="button"
                    className={`rt-day ${on ? 'on' : ''}`}
                    aria-pressed={on}
                    aria-label={['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][i]}
                    onClick={() => set('days', draft.days.map((v, idx) => (idx === i ? !v : v)))}
                  >
                    {DAY_INITIALS[i]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="field">
            <div className="rt-steps-head">
              <label>Steps</label>
              <span className="mini-label">About {draft.steps.reduce((n, s) => n + (s.minutes ?? 0), 0)} min</span>
            </div>
            <div className="rt-step-editor">
              {draft.steps.map((s, i) => (
                <div key={s.id} className="rt-step-row">
                  <div className="rt-step-move">
                    <button type="button" className="ghost-btn" onClick={() => moveStep(i, -1)} disabled={i === 0} aria-label="Move step up" title="Move up">
                      ↑
                    </button>
                    <button type="button" className="ghost-btn" onClick={() => moveStep(i, 1)} disabled={i === draft.steps.length - 1} aria-label="Move step down" title="Move down">
                      ↓
                    </button>
                  </div>
                  <input
                    className="input"
                    value={s.title}
                    onChange={(e) => setStep(s.id, { title: e.target.value })}
                    placeholder={`Step ${i + 1}`}
                    maxLength={70}
                    aria-label={`Step ${i + 1} name`}
                  />
                  <input
                    className="input rt-step-min"
                    type="number"
                    min="0"
                    max="600"
                    value={s.minutes ?? ''}
                    onChange={(e) => setStep(s.id, { minutes: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)) })}
                    aria-label={`Step ${i + 1} minutes`}
                    placeholder="min"
                  />
                  <select
                    className="select rt-step-habit"
                    value={s.habitId ?? ''}
                    onChange={(e) => setStep(s.id, { habitId: e.target.value || undefined })}
                    aria-label={`Habit linked to step ${i + 1}`}
                  >
                    <option value="">No habit link</option>
                    {habits.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="ghost-btn rt-step-remove" onClick={() => removeStep(s.id)} aria-label={`Remove step ${i + 1}`} title="Remove step">
                    <Icon name="trash" size={14} />
                  </button>
                </div>
              ))}
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={addStep}>
              <Icon name="plus" size={14} /> Add a step
            </button>
            <p className="field-hint">A linked habit shows on the step as a reminder. You still tick the habit itself, so nothing is counted twice.</p>
          </div>

          <div className="field">
            <label htmlFor="rt-notes">Notes (optional)</label>
            <textarea id="rt-notes" className="input" rows={2} value={draft.notes ?? ''} onChange={(e) => set('notes', e.target.value)} maxLength={500} />
          </div>

          <footer className="modal-foot">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              <Icon name="check" size={15} /> {routine ? 'Save routine' : 'Create routine'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}

