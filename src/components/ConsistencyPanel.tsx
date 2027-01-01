import { useMemo, useState, type CSSProperties } from 'react';
import { Icon } from '../icons';
import { usePlanner } from '../store';
import type { PlannerState } from '../types';
import {
  buildConsistencyReport,
  goalAttention,
  habitConsistency,
  recoverySummary,
  resolveConsistencyRange,
  type ConsistencyRangeKey,
} from '../consistencyLogic';
import { addDaysKey, diffDays, entryOf, habitMinTarget, habitType, isComplete, meetsMinimum, setLogValue } from '../habitLogic';
import { focusFor } from '../focusLogic';
import { AreaChart, type ChartPoint } from './charts';
import { fmtMinutes } from '../utils';

const RANGES: { key: ConsistencyRangeKey; label: string }[] = [
  { key: '7', label: '7 days' },
  { key: '30', label: '30 days' },
  { key: '90', label: '90 days' },
  { key: 'quarter', label: 'Quarter' },
  { key: 'year', label: 'Year' },
];

function habitSeries(state: PlannerState, startKey: string, endKey: string, today: string): ChartPoint[] {
  const last = endKey < today ? endKey : today;
  const total = diffDays(startKey, last) + 1;
  if (total <= 0) return [];
  const habits = state.habits.filter((h) => !h.archived);
  if (total <= 31) {
    const out: ChartPoint[] = [];
    for (let i = 0; i < total; i += 1) {
      const key = addDaysKey(startKey, i);
      const c = habitConsistency(habits, state.habitLog, key, key, today);
      out.push({ label: key.slice(8), value: c.completionRate, detail: `${key}: ${c.done} of ${c.scheduled} habit-days (${c.completionRate}%)` });
    }
    return out;
  }
  const out: ChartPoint[] = [];
  for (let start = 0; start < total; start += 7) {
    const s = addDaysKey(startKey, start);
    const e = addDaysKey(s, 6);
    const c = habitConsistency(habits, state.habitLog, s, e, today);
    out.push({ label: s.slice(5), value: c.completionRate, detail: `Week of ${s}: ${c.done} of ${c.scheduled} habit-days (${c.completionRate}%)` });
  }
  return out;
}

function focusSeries(state: PlannerState, startKey: string, endKey: string, today: string): ChartPoint[] {
  const last = endKey < today ? endKey : today;
  const total = diffDays(startKey, last) + 1;
  if (total <= 0) return [];
  const out: ChartPoint[] = [];
  if (total <= 31) {
    for (let i = 0; i < total; i += 1) {
      const key = addDaysKey(startKey, i);
      const f = focusFor(state.focusLog, key);
      out.push({ label: key.slice(8), value: f.minutes, detail: `${key}: ${fmtMinutes(f.minutes)} in ${f.sessions} ${f.sessions === 1 ? 'session' : 'sessions'}` });
    }
    return out;
  }
  for (let start = 0; start < total; start += 7) {
    const s = addDaysKey(startKey, start);
    let minutes = 0;
    let sessions = 0;
    for (let i = 0; i < 7; i += 1) {
      const f = focusFor(state.focusLog, addDaysKey(s, i));
      minutes += f.minutes;
      sessions += f.sessions;
    }
    out.push({ label: s.slice(5), value: minutes, detail: `Week of ${s}: ${fmtMinutes(minutes)} in ${sessions} ${sessions === 1 ? 'session' : 'sessions'}` });
  }
  return out;
}

export function ConsistencyPanel({ state, todayK }: { state: PlannerState; todayK: string }) {
  const { update } = usePlanner();
  const [rangeKey, setRangeKey] = useState<ConsistencyRangeKey>('30');
  const range = useMemo(() => resolveConsistencyRange(rangeKey, todayK), [rangeKey, todayK]);
  const report = useMemo(() => buildConsistencyReport(state, range, todayK), [state, range, todayK]);
  const recovery = useMemo(() => recoverySummary(state, todayK), [state, todayK]);
  const attention = useMemo(() => goalAttention(state, todayK).filter((a) => a.quiet).slice(0, 4), [state, todayK]);
  const habitPoints = useMemo(() => habitSeries(state, range.startKey, range.endKey, todayK), [state, range, todayK]);
  const focusPoints = useMemo(() => focusSeries(state, range.startKey, range.endKey, todayK), [state, range, todayK]);

  const reschedule = (id: string) =>
    update((s) => ({
      ...s,
      tasks: s.tasks.map((t) => (t.id === id ? { ...t, dueDate: todayK, movedCount: (t.movedCount ?? 0) + 1 } : t)),
    }));
  const cancel = (id: string) => update((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, cancelled: true } : t)) }));
  const tickMinimum = (habitId: string) => {
    const h = state.habits.find((x) => x.id === habitId);
    if (!h) return;
    const e = entryOf(state.habitLog, h.id, todayK);
    if (meetsMinimum(h, e)) return;
    const type = habitType(h);
    const value = type === 'binary' || type === 'rating' ? 1 : habitMinTarget(h);
    update((s) => ({ ...s, habitLog: setLogValue(s.habitLog, h.id, todayK, value) }));
  };

  const { habits: h, goals: g, execution: e, focus: f } = report;
  const habitDelta = report.prevHabitRate != null ? h.completionRate - report.prevHabitRate : null;
  const focusDelta = report.prevFocusMinutes != null ? Math.round(((f.minutes - report.prevFocusMinutes) / report.prevFocusMinutes) * 100) : null;
  const hasHabitData = h.scheduled > 0;
  const hasFocusData = focusPoints.some((p) => p.value > 0);

  return (
    <div className="v4-consistency">
      <div className="in-period card v4-consistency-filter">
        <div className="in-period-btns" role="group" aria-label="Consistency range">
          {RANGES.map((r) => (
            <button key={r.key} type="button" className={`pill ${rangeKey === r.key ? 'on' : ''}`} aria-pressed={rangeKey === r.key} onClick={() => setRangeKey(r.key)}>
              {r.label}
            </button>
          ))}
        </div>
        <p className="in-period-label">
          {range.label} · {range.startKey} to {range.endKey}. Each dimension is counted on its own. Cancelled tasks and rest days are never counted as failures.
        </p>
      </div>

      <div className="v4-dim-grid">
        <article className="v4-dim-card glass">
          <header>
            <span className="icon-badge sage"><Icon name="habits" size={16} /></span>
            <div>
              <p className="eyebrow">Habit consistency</p>
              <h3>{hasHabitData ? `${h.completionRate}%` : '—'}</h3>
            </div>
            {habitDelta != null && <span className={`v4-delta ${habitDelta >= 0 ? 'up' : 'down'}`}>{habitDelta >= 0 ? '+' : ''}{habitDelta} pts</span>}
          </header>
          <p className="v4-dim-sub">
            {hasHabitData ? `${h.done} of ${h.scheduled} due habit-days met the minimum or the full target` : 'No scheduled habit-days in this range yet.'}
          </p>
          <dl className="v4-dim-facts">
            <div><dt>Full target</dt><dd>{h.full} <small>({h.fullRate}%)</small></dd></div>
            <div><dt>Minimum only</dt><dd>{h.minimumOnly}</dd></div>
            <div><dt>Missed</dt><dd>{h.missed}</dd></div>
            <div><dt>Rest / excused</dt><dd>{h.excused}</dd></div>
            <div><dt>Recovery days</dt><dd>{h.recovery}</dd></div>
            <div><dt>Partial</dt><dd>{h.partial}</dd></div>
          </dl>
          <p className="v4-formula">Done ÷ scheduled days. Minimum and full are counted apart, so a minimum day is never shown as a full one.</p>
        </article>

        <article className="v4-dim-card glass">
          <header>
            <span className="icon-badge"><Icon name="goals" size={16} /></span>
            <div>
              <p className="eyebrow">Goal consistency</p>
              <h3>{g.active} active</h3>
            </div>
          </header>
          <p className="v4-dim-sub">
            {g.completed} complete · {g.onTrack} on track · {g.needsAttention} need attention · {g.atRisk} at risk · {g.overdue} overdue
          </p>
          <dl className="v4-dim-facts">
            <div><dt>Milestones done</dt><dd>{g.milestonesDone} <small>of {g.milestonesTotal}</small></dd></div>
            <div><dt>Done in range</dt><dd>{g.milestonesDoneInRange}</dd></div>
            <div><dt>Overdue milestones</dt><dd>{g.milestonesOverdue}</dd></div>
            <div><dt>Recovery actions</dt><dd>{g.recoveryActions}</dd></div>
            <div><dt>Velocity</dt><dd>{g.velocity > 0 ? `+${g.velocity} pts/wk` : `${g.velocity} pts/wk`}</dd></div>
          </dl>
          <p className="v4-formula">Velocity uses numeric goal updates in this range. Recovery actions are milestones finished after their target date.</p>
        </article>

        <article className="v4-dim-card glass">
          <header>
            <span className="icon-badge rose"><Icon name="check" size={16} /></span>
            <div>
              <p className="eyebrow">Execution consistency</p>
              <h3>{e.planned > 0 ? `${e.completionRate}%` : '—'}</h3>
            </div>
          </header>
          <p className="v4-dim-sub">
            {e.planned > 0 ? `${e.completed} of ${e.planned} planned tasks finished` : 'No tasks with a due date in this range.'}
          </p>
          <dl className="v4-dim-facts">
            <div><dt>Completed</dt><dd>{e.completed}</dd></div>
            <div><dt>Open</dt><dd>{e.open}</dd></div>
            <div><dt>Overdue</dt><dd>{e.overdue}</dd></div>
            <div><dt>Rescheduled</dt><dd>{e.rescheduled}</dd></div>
            <div><dt>Cancelled</dt><dd>{e.cancelled}</dd></div>
          </dl>
          <p className="v4-formula">Completed ÷ planned. Cancelled tasks are left out of the count, not counted as misses.</p>
        </article>

        <article className="v4-dim-card glass">
          <header>
            <span className="icon-badge"><Icon name="target" size={16} /></span>
            <div>
              <p className="eyebrow">Focus consistency</p>
              <h3>{fmtMinutes(f.minutes)}</h3>
            </div>
            {focusDelta != null && <span className={`v4-delta ${focusDelta >= 0 ? 'up' : 'down'}`}>{focusDelta >= 0 ? '+' : ''}{focusDelta}%</span>}
          </header>
          <p className="v4-dim-sub">
            {f.sessions} {f.sessions === 1 ? 'session' : 'sessions'} on {f.activeDays} of {f.elapsedDays} days
          </p>
          <dl className="v4-dim-facts">
            <div><dt>Average session</dt><dd>{f.averageMinutes > 0 ? `${f.averageMinutes} min` : '—'}</dd></div>
            <div><dt>Planned sessions</dt><dd>{f.plannedSessions > 0 ? f.plannedSessions : '—'}</dd></div>
            <div><dt>Session rate</dt><dd>{f.sessionRate != null ? `${f.sessionRate}%` : '—'}</dd></div>
            <div><dt>Best day</dt><dd>{f.bestDay ? `${f.bestDay.key.slice(5)} · ${f.bestDay.minutes}m` : '—'}</dd></div>
          </dl>
          <p className="v4-formula">
            Planned sessions come from your profile target ({state.profile.weeklyFocusTarget} a week){f.sessionRate == null ? '. Set a target in Settings to compare.' : '.'}
          </p>
        </article>
      </div>

      <div className="in-grid">
        <section className="card in-chart-card v4-chart-card">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">Consistency trend</p>
              <h2 className="card-title small">Habit completion by {diffDays(range.startKey, range.endKey) < 31 ? 'day' : 'week'}</h2>
              <p className="card-sub">Share of scheduled habit-days that met the minimum or full target.</p>
            </div>
          </header>
          {hasHabitData ? (
            <>
              <AreaChart points={habitPoints} unit="%" color="var(--accent)" ariaLabel={`Habit completion for ${range.label}`} />
              {range.endKey >= todayK && <p className="field-hint">Today is still open. A habit that is not ticked yet lowers today’s point until you tick it.</p>}
            </>
          ) : (
            <p className="empty-note">No habit data in this range yet. Tick a habit today to start the line.</p>
          )}
        </section>

        <section className="card in-chart-card v4-chart-card">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">Focus trend</p>
              <h2 className="card-title small">Focus minutes by {diffDays(range.startKey, range.endKey) < 31 ? 'day' : 'week'}</h2>
              <p className="card-sub">Minutes are split at local midnight between days.</p>
            </div>
            <span className="soft-pill">{fmtMinutes(f.minutes)}</span>
          </header>
          {hasFocusData ? (
            <AreaChart points={focusPoints} unit="min" color="var(--v4-violet, #8b7cf6)" ariaLabel={`Focus minutes for ${range.label}`} />
          ) : (
            <p className="empty-note">No focus sessions in this range. Start one on the Today page.</p>
          )}
        </section>
      </div>

      <section className={`card v4-recovery-card ${recovery.needsRecovery ? 'active' : ''}`}>
        <header className="card-head compact">
          <div>
            <p className="eyebrow">Recovery plan</p>
            <h2 className="card-title small">{recovery.needsRecovery ? 'Start again, small' : 'Steady rhythm'}</h2>
            <p className="card-sub">{recovery.message}</p>
          </div>
          {recovery.lastActiveKey && <span className="soft-pill">Last active {recovery.lastActiveKey}</span>}
        </header>

        <div className="v4-recovery-grid">
          <div>
            <p className="mini-label">Today's minimum versions</p>
            {recovery.dueHabits.length === 0 ? (
              <p className="empty-note">No habits are scheduled today. Rest is part of the plan.</p>
            ) : (
              <ul className="v4-min-list">
                {recovery.dueHabits.map(({ habit, done, minimum }) => (
                  <li key={habit.id} className={done ? 'done' : ''}>
                    <span>
                      <strong>{habit.name}</strong>
                      <em>{minimum}</em>
                    </span>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={done} onClick={() => tickMinimum(habit.id)}>
                      <Icon name="check" size={12} /> {done ? 'Done' : 'Do the minimum'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <p className="mini-label">Open tasks from earlier days</p>
            {recovery.overdueTasks.length === 0 ? (
              <p className="empty-note">Nothing is overdue. Nicely kept.</p>
            ) : (
              <ul className="v4-overdue-list">
                {recovery.overdueTasks.slice(0, 8).map((t) => (
                  <li key={t.id}>
                    <span>
                      <strong>{t.title}</strong>
                      <em>{t.dueDate} · {t.minutes} min</em>
                    </span>
                    <span className="v4-overdue-actions">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => reschedule(t.id)}>Move to today</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => cancel(t.id)}>Cancel</button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {recovery.overdueTasks.length > 8 && <p className="field-hint">{recovery.overdueTasks.length - 8} more open tasks are on the Today list.</p>}
            {recovery.atRiskGoals.length > 0 && (
              <p className="field-hint">
                Goals that need a decision: {recovery.atRiskGoals.map((x) => `“${x.title}”`).join(', ')}. Open Goals to reschedule or change the scope.
              </p>
            )}
          </div>
        </div>
      </section>

      {attention.length > 0 && (
        <section className="card v4-attention-card">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">Quiet goals</p>
              <h2 className="card-title small">Goals that have had no action for 14 days or more</h2>
              <p className="card-sub">Shown as a fact from your records. A small next step or a pause is a good answer.</p>
            </div>
          </header>
          <ul className="v4-attention-list">
            {attention.map((a) => (
              <li key={a.goal.id} style={{ '--cat': 'var(--accent)' } as CSSProperties}>
                <strong>{a.goal.title}</strong>
                <span>{a.daysQuiet} days since the last action{a.lastTouched ? ` (${a.lastTouched})` : ''}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
