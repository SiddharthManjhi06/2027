import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Hero } from '../components/Hero';
import { Timeline } from '../components/Timeline';
import { FocusTimer } from '../components/FocusTimer';
import { Ring } from '../components/Ring';
import { Icon } from '../icons';
import { usePlanner } from '../store';
import { CATEGORY_META, type Habit, type HabitLogEntry, type PageKey } from '../types';
import {
  average,
  clamp,
  dayKey,
  fmtMinutes,
  fmtNumber,
  fmtTime,
  goalProgress,
  lastSevenDays,
  parseTaskInput,
  uid,
} from '../utils';
import {
  dayState,
  entryOf,
  habitCategoryColor,
  habitIcon,
  habitMinTarget,
  habitStats,
  habitTarget,
  habitType,
  habitUnit,
  isComplete,
  meetsMinimum,
  scheduledToday,
  setLogValue,
} from '../habitLogic';
import { useTodayKey } from '../hooks';
import { focusFor } from '../focusLogic';
import { averageGoalPercent } from '../goalLogic';
import { completeRoutine, routineProgress, routineIsRunning, routinesOn, runOf, startRoutine, toggleRoutineStep } from '../routineLogic';
import { formatClock } from '../utils';
import { Bar3D } from '../components/charts';
import { recoverySummary } from '../consistencyLogic';
import { emptyShutdown } from '../planLogic';

interface TodayProps {
  onNavigate: (page: PageKey) => void;
}

export function TodayPage({ onNavigate }: TodayProps) {
  const { state } = usePlanner();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const nowMin = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const tasksDone = state.tasks.filter((t) => t.done).length;
  const todayK = useTodayKey();

  return (
    <div className="page today-page">
      <Hero now={now} blocks={state.blocks} tasksDone={tasksDone} tasksTotal={state.tasks.length} />
      <RecoveryBanner todayK={todayK} onNavigate={onNavigate} />
      <Tiles onNavigate={onNavigate} />

      <div className="today-grid">
        <div className="main-col">
          <Timeline blocks={state.blocks} nowMin={nowMin} />
          <div className="pair">
            <TaskCard />
            <FocusTimer />
          </div>
          <div className="pair">
            <HabitsCard onNavigate={onNavigate} />
            <MoodCard onNavigate={onNavigate} />
          </div>
          <RoutinesTodayCard todayK={todayK} onNavigate={onNavigate} />
        </div>

        <aside className="side-col" aria-label="Notes and the day ahead">
          <TodayPlanCard todayK={todayK} onNavigate={onNavigate} />
          <NoteCard now={now} />
          <ShutdownCard todayK={todayK} />
          <UpNextCard nowMin={nowMin} />
          <WeekCard />
        </aside>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tiles                                                               */
/* ------------------------------------------------------------------ */

function Tiles({ onNavigate }: TodayProps) {
  const { state, update } = usePlanner();

  const waterGoal = 8;
  const waterPct = clamp((state.water / waterGoal) * 100, 0, 100);

  const stepGoal = 8000;
  const stepPct = clamp((state.steps / stepGoal) * 100, 0, 100);

  const todayK = useTodayKey();
  const focusToday = focusFor(state.focusLog, todayK);
  const focusGoal = 6;
  const focusPct = clamp((focusToday.sessions / focusGoal) * 100, 0, 100);

  const goalAvg = averageGoalPercent(state.goals, state.habits, state.habitLog, todayK);
  const activeGoals = state.goals.filter((g) => !g.archived);
  const stepsDone = activeGoals.reduce((n, g) => n + g.milestones.filter((m) => m.done).length, 0);
  const stepsAll = activeGoals.reduce((n, g) => n + g.milestones.length, 0);

  const addWater = () =>
    update((s) => ({ ...s, water: clamp(s.water + 1, 0, waterGoal) }));
  const addSteps = () =>
    update((s) => ({ ...s, steps: clamp(s.steps + 1000, 0, 40000) }));

  return (
    <div className="tiles">
      <article className="tile tile-water">
        <div className="tile-head">
          <span className="tile-icon">
            <Icon name="drop" size={18} />
          </span>
          <span className="tile-name">Water</span>
          <button
            type="button"
            className="tile-action"
            onClick={addWater}
            disabled={state.water >= waterGoal}
            aria-label="Drink a glass of water"
            title="Drink a glass"
          >
            <Icon name={state.water >= waterGoal ? 'check' : 'plus'} size={15} />
          </button>
        </div>
        <p className="tile-value">
          {state.water}
          <span className="tile-unit"> / {waterGoal} glasses</span>
        </p>
        <p className="tile-sub">
          {state.water >= waterGoal ? 'Goal met for today' : `${waterGoal - state.water} more to go`}
        </p>
        <div className="tile-bar" aria-hidden="true">
          <i style={{ width: `${waterPct}%` }} />
        </div>
      </article>

      <article className="tile tile-steps">
        <div className="tile-head">
          <span className="tile-icon">
            <Icon name="activity" size={18} />
          </span>
          <span className="tile-name">Steps</span>
          <button
            type="button"
            className="tile-action wide"
            onClick={addSteps}
            aria-label="Add one thousand steps"
            title="Log 1,000 steps"
          >
            +1k
          </button>
        </div>
        <p className="tile-value">
          {fmtNumber(state.steps)}
          <span className="tile-unit"> / {fmtNumber(stepGoal)}</span>
        </p>
        <p className="tile-sub">
          {state.steps >= stepGoal
            ? 'Goal reached — lovely.'
            : `${fmtNumber(stepGoal - state.steps)} to your ${fmtNumber(stepGoal)} goal`}
        </p>
        <div className="tile-bar" aria-hidden="true">
          <i style={{ width: `${stepPct}%` }} />
        </div>
      </article>

      <article className="tile tile-focus">
        <div className="tile-head">
          <span className="tile-icon">
            <Icon name="target" size={18} />
          </span>
          <span className="tile-name">Focus</span>
          <button
            type="button"
            className="tile-action wide"
            onClick={() => document.getElementById('focus-timer')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
            aria-label="Go to the focus timer"
          >
            Start
          </button>
        </div>
        <p className="tile-value">
          {fmtMinutes(focusToday.minutes)}
          <span className="tile-unit"> today</span>
        </p>
        <p className="tile-sub">
          {focusToday.sessions} of {focusGoal} sessions done
        </p>
        <div className="tile-bar" aria-hidden="true">
          <i style={{ width: `${focusPct}%` }} />
        </div>
      </article>

      <article className="tile tile-goals">
        <div className="tile-head">
          <span className="tile-icon">
            <Icon name="goals" size={18} />
          </span>
          <span className="tile-name">Goals</span>
          <button
            type="button"
            className="tile-action wide"
            onClick={() => onNavigate('goals')}
            aria-label="Open the 2027 goals page"
          >
            Open
          </button>
        </div>
        <p className="tile-value">
          {goalAvg}
          <span className="tile-unit">% mapped</span>
        </p>
        <p className="tile-sub">
          {stepsDone} of {stepsAll} steps done across {activeGoals.length} goals
        </p>
        <div className="tile-bar" aria-hidden="true">
          <i style={{ width: `${goalAvg}%` }} />
        </div>
      </article>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tasks                                                               */
/* ------------------------------------------------------------------ */

function TaskCard() {
  const { state, update } = usePlanner();
  const todayK = useTodayKey();
  const [title, setTitle] = useState('');
  const [hint, setHint] = useState('');
  const hintTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (hintTimer.current) window.clearTimeout(hintTimer.current);
    },
    [],
  );

  const showHint = (message: string) => {
    setHint(message);
    if (hintTimer.current) window.clearTimeout(hintTimer.current);
    hintTimer.current = window.setTimeout(() => setHint(''), 2800);
  };

  const tasks = state.tasks.filter((t) => !t.cancelled);
  const pinned = tasks.filter((t) => t.pinned);
  const later = tasks.filter((t) => !t.pinned);
  const doneCount = tasks.filter((t) => t.done).length;
  const pct = tasks.length === 0 ? 0 : Math.round((doneCount / tasks.length) * 100);

  const addTask = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const parsed = parseTaskInput(title);
    update((s) => ({
      ...s,
      tasks: [
        ...s.tasks,
        {
          id: uid('t'),
          title: parsed.title,
          area: parsed.area,
          minutes: parsed.minutes,
          done: false,
          pinned: false,
          dueDate: todayK,
        },
      ],
    }));
    setTitle('');
  };

  const toggleTask = (id: string) =>
    update((s) => ({
      ...s,
      tasks: s.tasks.map((t) => (t.id === id ? { ...t, done: !t.done, doneDate: !t.done ? todayK : undefined } : t)),
    }));

  const removeTask = (id: string) =>
    update((s) => ({ ...s, tasks: s.tasks.filter((t) => t.id !== id) }));

  const pinTask = (id: string) => {
    const target = tasks.find((t) => t.id === id);
    if (!target) return;
    if (!target.pinned && pinned.length >= 3) {
      showHint('Top three is full. Unpin one first.');
      return;
    }
    update((s) => ({
      ...s,
      tasks: s.tasks.map((t) => (t.id === id ? { ...t, pinned: !t.pinned } : t)),
    }));
  };

  const renderTask = (t: (typeof tasks)[number], index: number | null) => {
    const meta = CATEGORY_META[t.area];
    return (
      <div
        key={t.id}
        className={`task ${t.done ? 'done' : ''}`}
        style={{ '--task-cat': meta.color } as CSSProperties}
      >
        {index !== null ? (
          <span className="task-num">{index + 1}</span>
        ) : (
          <span className="task-bullet" aria-hidden="true" />
        )}

        <button
          type="button"
          className="check-btn"
          onClick={() => toggleTask(t.id)}
          aria-pressed={t.done}
          aria-label={t.done ? `Mark “${t.title}” as not done` : `Mark “${t.title}” as done`}
        >
          <Icon name="check" size={12} />
        </button>

        <div className="task-body">
          <p className="task-title">{t.title}</p>
          <p className="task-meta">
            <span>{t.area}</span>
            <span aria-hidden="true">·</span>
            <span>{fmtMinutes(t.minutes)}</span>
            {t.goalId && state.goals.some((g) => g.id === t.goalId) && (
              <>
                <span aria-hidden="true">·</span>
                <span className="task-goal-tag">◆ {state.goals.find((g) => g.id === t.goalId)?.title}</span>
              </>
            )}
            {t.note && (
              <>
                <span aria-hidden="true">·</span>
                <span className="task-note">note</span>
              </>
            )}
          </p>
          {t.note && <p className="task-note-text">{t.note}</p>}
        </div>

        <div className="task-actions">
          <button
            type="button"
            className={`ghost-btn star ${t.pinned ? 'on' : ''}`}
            onClick={() => pinTask(t.id)}
            aria-label={t.pinned ? `Remove “${t.title}” from top three` : `Put “${t.title}” in top three`}
            title={t.pinned ? 'Remove from top three' : 'Make a top three'}
          >
            <Icon name="star" size={15} fill={t.pinned ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            className="ghost-btn"
            onClick={() => removeTask(t.id)}
            aria-label={`Delete “${t.title}”`}
            title="Delete task"
          >
            <Icon name="trash" size={15} />
          </button>
        </div>
      </div>
    );
  };

  return (
    <section className="card tasks-card">
      <header className="card-head">
        <div className="card-head-left">
          <span className="icon-badge">
            <Icon name="check" size={17} />
          </span>
          <div>
            <p className="eyebrow">Today's list</p>
            <h2 className="card-title">What matters today</h2>
            <p className="card-sub">
              {doneCount} of {tasks.length} done · {tasks.length - doneCount} to go
            </p>
          </div>
        </div>
        <span className="pct-badge">{pct}%</span>
      </header>

      <div className="task-progress" aria-hidden="true">
        <i style={{ width: `${pct}%` }} />
      </div>

      {hint && (
        <p className="inline-hint" role="status">
          {hint}
        </p>
      )}

      <form className="add-form" onSubmit={addTask}>
        <input
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add a task — try “Draft notes 45m #work”"
          aria-label="New task"
        />
        <button type="submit" className="btn btn-primary" disabled={!title.trim()}>
          Add
        </button>
      </form>

      {tasks.length === 0 && (
        <p className="empty-note">Nothing on the list yet. Add one small thing to begin.</p>
      )}

      {pinned.length > 0 && (
        <>
          <div className="list-label">
            <span>Top three</span>
            <em>Tap the star to promote or demote</em>
          </div>
          <div className="task-list">{pinned.map((t, i) => renderTask(t, i))}</div>
        </>
      )}

      {later.length > 0 && (
        <>
          <div className="list-label">
            <span>Later today</span>
          </div>
          <div className="task-list">{later.map((t) => renderTask(t, null))}</div>
        </>
      )}

      {tasks.length > 0 && doneCount === tasks.length && (
        <p className="all-done">
          <Icon name="spark" size={15} /> Everything is done. Enjoy the rest of the day.
        </p>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Habits                                                              */
/* ------------------------------------------------------------------ */

function habitTodayDetail(h: Habit, entry?: HabitLogEntry): string {
  const type = habitType(h);
  if (type === 'binary') return h.detail || 'Done or not done';
  if (type === 'rating') return entry && entry.value > 0 ? `Rated ${entry.value} of 5 today` : 'Rate 1 to 5 — tap to tick';
  const target = habitTarget(h);
  const unit = habitUnit(h);
  if (entry && entry.value > 0) {
    const tail = meetsMinimum(h, entry)
      ? ''
      : ` · minimum ${habitMinTarget(h)} ${unit}`.trimEnd();
    return `${entry.value} of ${target} ${unit}${tail}`;
  }
  return `${target} ${unit}${h.minTarget ? ` · minimum ${h.minTarget}` : ''}`;
}

function HabitsCard({ onNavigate }: TodayProps) {
  const { state, update } = usePlanner();
  const todayK = useTodayKey();
  const days = useMemo(() => lastSevenDays(), []);
  const due = scheduledToday(state.habits, todayK);
  const doneToday = due.filter((h) => isComplete(h, entryOf(state.habitLog, h.id, todayK))).length;

  const setValue = (h: Habit, value: number) =>
    update((s) => ({ ...s, habitLog: setLogValue(s.habitLog, h.id, todayK, value) }));

  // One tap: tick it (full target) or undo it. Partial values are edited on the Habits page.
  const toggleHabit = (h: Habit) => {
    const entry = entryOf(state.habitLog, h.id, todayK);
    if (isComplete(h, entry)) setValue(h, 0);
    else setValue(h, habitType(h) === 'rating' ? 1 : habitTarget(h));
  };

  return (
    <section className="card habits-card">
      <header className="card-head">
        <div className="card-head-left">
          <span className="icon-badge sage">
            <Icon name="habits" size={17} />
          </span>
          <div>
            <p className="eyebrow">Habits</p>
            <h2 className="card-title">Small things, done often</h2>
            <p className="card-sub">
              {due.length === 0
                ? 'No habits are due today'
                : `${doneToday} of ${due.length} done today · tap a row to tick it`}
            </p>
          </div>
        </div>
        <button
          type="button"
          className="soft-pill today-habits-open"
          onClick={() => onNavigate('habits')}
          aria-label="Open all habits"
        >
          All habits <Icon name="arrow" size={12} />
        </button>
      </header>

      {due.length === 0 ? (
        <p className="empty-note">No habits are due today. Rest is part of the plan.</p>
      ) : (
        <div className="habit-list">
          {due.map((h) => {
            const color = habitCategoryColor(h.cat, state.categories);
            const entry = entryOf(state.habitLog, h.id, todayK);
            const done = isComplete(h, entry);
            const rest = Boolean(entry?.skipped);
            const streak = habitStats(h, state.habitLog, todayK).current;
            const stacked = h.afterId ? state.habits.find((x) => x.id === h.afterId) : undefined;
            return (
              <button
                key={h.id}
                type="button"
                className={`habit ${done ? 'done' : ''} ${rest ? 'rest' : ''}`}
                style={{ '--habit-cat': color } as CSSProperties}
                onClick={() => toggleHabit(h)}
                aria-pressed={done}
                aria-label={`${h.name}: ${done ? 'done today' : rest ? 'rest day today' : 'not done yet'}`}
              >
                <span className="habit-mark" aria-hidden="true">
                  <Icon name={rest ? 'moon' : 'check'} size={11} />
                </span>
                <span className="habit-text">
                  <span className="habit-name">
                    <Icon name={habitIcon(h)} size={13} /> {h.name}
                  </span>
                  <span className="habit-detail">
                    {stacked ? `After ${stacked.name} · ` : ''}
                    {habitTodayDetail(h, entry)}
                  </span>
                </span>
                <span className="habit-week" aria-hidden="true">
                  {days.map((d) => {
                    const st = dayState(h, state.habitLog, d.key, todayK);
                    return (
                      <i
                        key={d.key}
                        className={`${st === 'done' ? 'on' : st === 'minimum' ? 'min' : ''} ${st === 'skipped' ? 'rest' : ''} ${d.isToday ? 'today' : ''}`}
                        title={d.key}
                      />
                    );
                  })}
                </span>
                <span className="habit-streak">{streak}d</span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Mood                                                                */
/* ------------------------------------------------------------------ */

const MOODS: { value: number; label: string; color: string }[] = [
  { value: 1, label: 'Heavy', color: '#5f7a94' },
  { value: 2, label: 'Tender', color: '#927fa8' },
  { value: 3, label: 'Steady', color: '#7fa08c' },
  { value: 4, label: 'Bright', color: '#d2a24a' },
  { value: 5, label: 'Radiant', color: '#d9795d' },
];

function moodColor(value: number): string {
  return MOODS.find((m) => m.value === value)?.color ?? 'var(--line-strong)';
}

function moodLabel(value: number): string {
  return MOODS.find((m) => m.value === value)?.label ?? 'Not set';
}

function MoodCard({ onNavigate }: TodayProps) {
  const { state, update } = usePlanner();
  const todayK = useTodayKey();
  const todayEntry = state.journal.find((e) => e.date === todayK);
  const days = useMemo(() => lastSevenDays(), []);
  const past = [
    ...(Array(Math.max(0, 6 - state.moodPast.length)).fill(0) as number[]),
    ...state.moodPast.slice(-6),
  ];
  const values = [...past, state.mood];

  const setMood = (value: number) =>
    update((s) => ({ ...s, mood: s.mood === value ? 0 : value }));

  return (
    <section className="card mood-card">
      <header className="card-head">
        <div className="card-head-left">
          <span className="icon-badge rose">
            <Icon name="sun" size={17} />
          </span>
          <div>
            <p className="eyebrow">Mood</p>
            <h2 className="card-title">How are you arriving?</h2>
            <p className="card-sub">One tap. No wrong answer.</p>
          </div>
        </div>
      </header>

      <div className="moods" role="radiogroup" aria-label="How are you today?">
        {MOODS.map((m) => {
          const selected = state.mood === m.value;
          return (
            <button
              key={m.value}
              type="button"
              role="radio"
              aria-checked={selected}
              className={`mood ${selected ? 'on' : ''}`}
              onClick={() => setMood(m.value)}
            >
              <span className="mood-orb" style={{ background: m.color }} aria-hidden="true" />
              <span className="mood-label">{m.label}</span>
            </button>
          );
        })}
      </div>

      <div className="mood-week">
        <p className="mini-label">Last seven days</p>
        <div className="mood-dots">
          {days.map((d, i) => {
            const v = values[i] ?? 0;
            return (
              <div key={d.key} className={`mood-day ${d.isToday ? 'today' : ''}`} title={`${d.date.toLocaleDateString('en-GB', { weekday: 'short' })}: ${moodLabel(v)}`}>
                <span
                  className={`mood-dot ${v === 0 ? 'empty' : ''}`}
                  style={
                    v === 0
                      ? undefined
                      : { background: moodColor(v), width: 8 + v * 1.8, height: 8 + v * 1.8 }
                  }
                />
                <span className="mood-day-letter">{d.isToday ? 'Today' : d.letter}</span>
              </div>
            );
          })}
        </div>
        <p className="mood-summary">
          {state.mood > 0
            ? `Today feels ${moodLabel(state.mood).toLowerCase()}. Thank you for noticing.`
            : 'Pick the one that feels closest right now.'}
        </p>
        <button type="button" className="mood-journal-link" onClick={() => onNavigate('journal')}>
          <Icon name="pen" size={13} /> {todayEntry ? 'Today’s journal is written · open it' : 'Write today’s journal'}
          <Icon name="arrow" size={12} />
        </button>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Side column                                                         */
/* ------------------------------------------------------------------ */

function NoteCard({ now }: { now: Date }) {
  const { state, update } = usePlanner();
  const weekday = now.toLocaleDateString('en-GB', { weekday: 'long' });
  const monthShort = now.toLocaleDateString('en-GB', { month: 'short' });

  return (
    <section className="card note-card">
      <header className="note-head">
        <div>
          <p className="note-eyebrow">Today's note</p>
          <h2 className="note-title">{weekday}</h2>
        </div>
        <div className="date-badge" aria-label={`${now.getDate()} ${monthShort}`}>
          <b>{now.getDate()}</b>
          <span>{monthShort}</span>
        </div>
      </header>

      <label className="note-label" htmlFor="intention">
        Intention
      </label>
      <input
        id="intention"
        className="intention-input"
        value={state.intention}
        onChange={(e) => update((s) => ({ ...s, intention: e.target.value }))}
        placeholder="One gentle intention…"
      />

      <label className="note-label" htmlFor="daily-note">
        Notes
      </label>
      <textarea
        id="daily-note"
        className="note-input"
        rows={6}
        value={state.note}
        onChange={(e) => update((s) => ({ ...s, note: e.target.value }))}
        placeholder="What deserves your attention today?"
      />

      <p className="note-saved">
        <span aria-hidden="true" /> Saved on this device
      </p>
    </section>
  );
}

function UpNextCard({ nowMin }: { nowMin: number }) {
  const { state } = usePlanner();
  const timeFmt = state.settings.timeFormat;
  const upcoming = [...state.blocks]
    .sort((a, b) => a.start - b.start)
    .filter((b) => b.start + b.duration > nowMin)
    .slice(0, 4);

  return (
    <section className="card upnext-card">
      <header className="card-head compact">
        <div>
          <p className="eyebrow">Up next</p>
          <h2 className="card-title small">The rest of today</h2>
        </div>
      </header>

      {upcoming.length === 0 ? (
        <p className="empty-note">Nothing else is planned. The evening is yours.</p>
      ) : (
        <div className="upnext-list">
          {upcoming.map((b) => {
            const meta = CATEGORY_META[b.cat];
            const active = nowMin >= b.start && nowMin < b.start + b.duration;
            return (
              <div key={b.id} className={`upnext-row ${active ? 'active' : ''}`}>
                <span className="upnext-time">{active ? 'Now' : formatClock(b.start, timeFmt)}</span>
                <span className="upnext-bar" style={{ background: meta.color }} aria-hidden="true" />
                <div className="upnext-body">
                  <p className="upnext-title">{b.title}</p>
                  <p className="upnext-meta">
                    {formatClock(b.start, timeFmt)}–{formatClock(b.start + b.duration, timeFmt)} · {fmtMinutes(b.duration)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function WeekCard() {
  const { state } = usePlanner();
  const days = useMemo(() => lastSevenDays(), []);
  const values = days.map((d) => focusFor(state.focusLog, d.key).minutes);
  const total = values.reduce((a, b) => a + b, 0);
  const max = Math.max(60, ...values);

  return (
    <section className="card week-card">
      <header className="card-head compact">
        <div>
          <p className="eyebrow">This week</p>
          <h2 className="card-title small">Focus this week</h2>
        </div>
        <span className="week-total">{fmtMinutes(total)}</span>
      </header>
      <p className="card-sub">
        {fmtMinutes(total)} of focus · about {fmtMinutes(Math.round(total / 7))} a day
      </p>

      <div className="week-bars" aria-hidden="true">
        {days.map((d, i) => {
          const v = values[i] ?? 0;
          return (
            <div key={d.key} className={`week-col ${d.isToday ? 'today' : ''}`} title={`${d.date.toLocaleDateString('en-GB', { weekday: 'short' })}: ${fmtMinutes(v)}`}>
              <div className="week-track">
                <i style={{ height: `${Math.max(5, (v / max) * 100)}%` }} />
              </div>
              <span>{d.isToday ? 'Today' : d.letter}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Routines today                                                      */
/* ------------------------------------------------------------------ */

function RoutinesTodayCard({ todayK, onNavigate }: { todayK: string; onNavigate: (page: PageKey) => void }) {
  const { state, update } = usePlanner();
  const due = routinesOn(state.routines, todayK);
  const completed = due.filter((r) => routineProgress(r, runOf(state.routineLog, todayK, r.id)).complete).length;

  const act = (fn: (log: typeof state.routineLog) => typeof state.routineLog) =>
    update((s) => ({ ...s, routineLog: fn(s.routineLog) }));

  return (
    <section className="card today-routines">
      <header className="card-head">
        <div className="card-head-left">
          <span className="icon-badge">
            <Icon name="routine" size={17} />
          </span>
          <div>
            <p className="eyebrow">Routines</p>
            <h2 className="card-title">A gentle sequence</h2>
            <p className="card-sub">
              {due.length === 0
                ? 'No routines are planned for today'
                : `${completed} of ${due.length} complete · steps never tick habits for you`}
            </p>
          </div>
        </div>
        <button type="button" className="soft-pill today-habits-open" onClick={() => onNavigate('routines')} aria-label="Open all routines">
          All routines <Icon name="arrow" size={12} />
        </button>
      </header>

      {due.length === 0 ? (
        <p className="empty-note">No routines today. Create one on the Routines page if you like.</p>
      ) : (
        <div className="today-rt-list">
          {due.map((r) => {
            const run = runOf(state.routineLog, todayK, r.id);
            const p = routineProgress(r, run);
            const running = routineIsRunning(run);
            const next = p.nextStep;
            return (
              <div key={r.id} className={`today-rt ${p.complete ? 'done' : ''}`} style={{ '--rt-color': r.color } as CSSProperties}>
                <span className="today-rt-icon" aria-hidden="true">
                  <Icon name={r.icon as Parameters<typeof Icon>[0]['name']} size={16} />
                </span>
                <div className="today-rt-body">
                  <p className="today-rt-name">
                    {r.name}
                    {r.time ? <em> · {r.time}</em> : null}
                  </p>
                  <div className="today-rt-progress" aria-hidden="true">
                    <i style={{ width: `${p.pct}%` }} />
                  </div>
                  <p className="today-rt-sub">
                    {p.complete ? 'Done for today' : next ? `Next: ${next.title} · ${p.done} of ${p.total} done` : `${p.done} of ${p.total} done`}
                  </p>
                </div>
                {!p.complete && next && (
                  <div className="today-rt-actions">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => act((l) => toggleRoutineStep(l, todayK, r, next.id, Date.now()))}
                      aria-label={`Tick step “${next.title}” of ${r.name}`}
                    >
                      <Icon name="check" size={13} /> Tick next
                    </button>
                    {!running ? (
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => act((l) => startRoutine(l, todayK, r.id, Date.now()))}>
                        <Icon name="play" size={12} fill="currentColor" /> {run.elapsedMs || run.done.length ? 'Resume' : 'Start'}
                      </button>
                    ) : (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => act((l) => completeRoutine(l, todayK, r.id, Date.now()))}>
                        Finish
                      </button>
                    )}
                  </div>
                )}
                {p.complete && (
                  <span className="rt-done-pill">
                    <Icon name="check" size={12} /> Done
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Version 4: recovery banner, daily workload and daily shutdown       */
/* ------------------------------------------------------------------ */

function RecoveryBanner({ todayK, onNavigate }: { todayK: string; onNavigate: (page: PageKey) => void }) {
  const { state, update } = usePlanner();
  const recovery = recoverySummary(state, todayK);
  if (!recovery.needsRecovery) return null;

  const tickMinimum = (habitId: string) => {
    const h = state.habits.find((x) => x.id === habitId);
    if (!h) return;
    const e = entryOf(state.habitLog, h.id, todayK);
    if (meetsMinimum(h, e)) return;
    const value = habitType(h) === 'binary' || habitType(h) === 'rating' ? 1 : habitMinTarget(h);
    update((s) => ({ ...s, habitLog: setLogValue(s.habitLog, h.id, todayK, value) }));
  };

  return (
    <section className="v4-recovery-banner glass" aria-label="Recovery plan">
      <span className="v4-recovery-mark" aria-hidden="true"><Icon name="leaf" size={18} /></span>
      <div className="v4-recovery-banner-body">
        <p className="eyebrow">A gentle restart</p>
        <p className="v4-recovery-banner-text">{recovery.message}</p>
        {recovery.dueHabits.length > 0 && (
          <div className="v4-recovery-minis">
            {recovery.dueHabits.slice(0, 5).map(({ habit, done, minimum }) => (
              <button key={habit.id} type="button" className={`v4-mini-chip ${done ? 'done' : ''}`} disabled={done} onClick={() => tickMinimum(habit.id)} title={minimum}>
                <Icon name={done ? 'check' : 'plus'} size={11} /> {habit.name} <em>{done ? 'done' : minimum}</em>
              </button>
            ))}
          </div>
        )}
        <div className="v4-recovery-links">
          <button type="button" className="link-btn" onClick={() => onNavigate('insights')}>Open the full recovery plan</button>
          {recovery.overdueTasks.length > 0 && <span>· {recovery.overdueTasks.length} open {recovery.overdueTasks.length === 1 ? 'task' : 'tasks'} from earlier days</span>}
        </div>
      </div>
    </section>
  );
}

function TodayPlanCard({ todayK, onNavigate }: { todayK: string; onNavigate: (page: PageKey) => void }) {
  const { state } = usePlanner();
  const open = state.tasks.filter((t) => !t.done && !t.cancelled && (!t.dueDate || t.dueDate === todayK));
  const planned = open.reduce((n, t) => n + t.minutes, 0);
  const available = state.profile?.availableMinutes ?? 240;
  const pct = available > 0 ? Math.round((planned / available) * 100) : 0;
  const level = pct > 100 ? 'overloaded' : pct > 85 ? 'full' : pct >= 50 ? 'balanced' : 'light';
  const label = level === 'overloaded' ? 'Overloaded' : level === 'full' ? 'Full day' : level === 'balanced' ? 'Comfortable' : 'Light day';
  const goalTasks = open.filter((t) => t.goalId).length;
  const pinned = state.tasks.filter((t) => !t.cancelled && t.pinned && !t.done).length;

  return (
    <section className="card v4-today-plan glass-card">
      <header className="card-head compact">
        <div>
          <p className="eyebrow">Today's load</p>
          <h2 className="card-title small">{label}</h2>
        </div>
        <span className={`v4-load-pill ${level}`}>{pct}%</span>
      </header>
      <p className="card-sub">
        {fmtMinutes(planned)} of open task work · {fmtMinutes(available)} available. {pinned} of 3 top priorities still open.
      </p>
      <Bar3D value={Math.min(100, pct)} color={level === 'overloaded' ? 'var(--danger)' : level === 'full' ? 'var(--v4-amber, #e0a84a)' : 'var(--accent)'} label="Today's workload" />
      <div className="v4-today-links">
        <button type="button" className="link-btn" onClick={() => onNavigate('plan')}>Open the weekly plan</button>
        <span>· {goalTasks} open {goalTasks === 1 ? 'task moves' : 'tasks move'} a goal</span>
      </div>
    </section>
  );
}

function ShutdownCard({ todayK }: { todayK: string }) {
  const { state, update } = usePlanner();
  const saved = state.shutdowns[todayK];
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(() => saved ?? emptyShutdown());
  const [msg, setMsg] = useState('');

  const setField = (key: keyof ReturnType<typeof emptyShutdown>, value: string) => setForm((f) => ({ ...f, [key]: value }));
  const save = () => {
    if (!form.completed.trim() && !form.remains.trim() && !form.learned.trim() && !form.tomorrow.trim() && !form.firstPriority.trim()) {
      setMsg('Write one line in any box first.');
      return;
    }
    const entry = { ...form, savedAt: new Date().toISOString() };
    update((s) => ({ ...s, shutdowns: { ...s.shutdowns, [todayK]: entry } }));
    setMsg('Shutdown saved for today. Rest well.');
  };

  return (
    <section className="card v4-shutdown-card">
      <header className="card-head compact">
        <div>
          <p className="eyebrow">Daily shutdown · optional</p>
          <h2 className="card-title small">Close the day in one minute</h2>
          <p className="card-sub">{saved?.savedAt ? `Saved today${saved.firstPriority ? ` · tomorrow starts with: ${saved.firstPriority}` : ''}` : 'Five quick questions. Skip any of them.'}</p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? 'Close' : saved ? 'Edit' : 'Start'}
        </button>
      </header>
      {open && (
        <div className="v4-shutdown-form">
          <label className="field v4-field">
            <span>What did you complete?</span>
            <textarea className="textarea" rows={2} value={form.completed} onChange={(e) => setField('completed', e.target.value)} maxLength={1500} />
          </label>
          <label className="field v4-field">
            <span>What remains?</span>
            <textarea className="textarea" rows={2} value={form.remains} onChange={(e) => setField('remains', e.target.value)} maxLength={1500} />
          </label>
          <label className="field v4-field">
            <span>What did you learn?</span>
            <textarea className="textarea" rows={2} value={form.learned} onChange={(e) => setField('learned', e.target.value)} maxLength={1500} />
          </label>
          <label className="field v4-field">
            <span>What should move to tomorrow?</span>
            <textarea className="textarea" rows={2} value={form.tomorrow} onChange={(e) => setField('tomorrow', e.target.value)} maxLength={1500} />
          </label>
          <label className="field v4-field">
            <span>What is tomorrow's first priority?</span>
            <input className="input" value={form.firstPriority} onChange={(e) => setField('firstPriority', e.target.value)} maxLength={200} placeholder="One small thing to start with" />
          </label>
          {msg && <p className="field-hint" role="status">{msg}</p>}
          <button type="button" className="btn btn-primary btn-sm" onClick={save}><Icon name="check" size={13} /> Save shutdown</button>
        </div>
      )}
    </section>
  );
}
