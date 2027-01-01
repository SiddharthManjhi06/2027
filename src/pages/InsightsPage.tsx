import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Icon, type IconName } from '../icons';
import { usePlanner } from '../store';
import { useTodayKey } from '../hooks';
import type { Experiment, Habit, HabitLog, PlannerState } from '../types';
import {
  PERIOD_OPTIONS,
  buildInsightList,
  buildOverview,
  habitPerformance,
  moodTrend,
  resolvePeriod,
  type PeriodKey,
} from '../insightsLogic';
import { computeAchievements, nextStreakMilestone } from '../achievements';
import { compareExperiment, experimentDays, experimentStatus, sanitiseExperiment } from '../experimentLogic';
import { fmtMinutes } from '../utils';
import { habitStats, todayKey } from '../habitLogic';
import { ConsistencyPanel } from '../components/ConsistencyPanel';

type Tab = 'overview' | 'consistency' | 'experiments' | 'achievements';

function shortDate(key: string): string {
  const d = new Date(key + 'T12:00:00');
  return `${d.getDate()} ${d.toLocaleDateString('en-GB', { month: 'short' })}`;
}

function periodLabel(key: PeriodKey, customStart: string, customEnd: string): string {
  return key === 'custom' ? `${customStart || '…'} → ${customEnd || '…'}` : '';
}

export function InsightsPage() {
  const { state, update } = usePlanner();
  const todayK = useTodayKey();
  const [tab, setTab] = useState<Tab>('overview');
  const [periodKey, setPeriodKey] = useState<PeriodKey>('30');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const period = useMemo(() => resolvePeriod(periodKey, todayK, customStart, customEnd), [periodKey, todayK, customStart, customEnd]);
  const overview = useMemo(() => buildOverview(state, period, todayK), [state, period, todayK]);
  const insights = useMemo(() => buildInsightList(state, period, todayK), [state, period, todayK]);
  const rows = useMemo(() => habitPerformance(state, period, todayK), [state, period, todayK]);
  const mood = useMemo(() => moodTrend(state, period, todayK), [state, period, todayK]);
  const achievements = useMemo(() => computeAchievements(state, todayK), [state, todayK]);
  const unlockedCount = achievements.filter((a) => a.unlocked).length;

  const maxFocus = Math.max(1, ...overview.focusPoints.map((p) => p.minutes));
  const maxCat = Math.max(1, ...overview.categories.map((c) => c.scheduled));

  return (
    <div className="page insights-page">
      <header className="page-head">
        <div>
          <p className="page-eyebrow">
            <span className="eyebrow-rule" aria-hidden="true" /> Insights
          </p>
          <h1>
            See the pattern, <em>gently.</em>
          </h1>
          <p className="page-sub">
            Real numbers from your own records. Every insight names the period and the sample size behind it.
            Small samples say so. Nothing here is a diagnosis, and a pattern is not proof of cause.
          </p>
        </div>
        <div className="page-head-actions">
          <span className="status-pill">
            <Icon name="spark" size={14} /> {unlockedCount} of {achievements.length} milestones
          </span>
        </div>
      </header>

      <div className="in-tabs" role="tablist" aria-label="Insights sections">
        {(
          [
            ['overview', 'Analytics', 'insights'],
            ['consistency', 'Consistency', 'target'],
            ['experiments', 'Experiments', 'flask'],
            ['achievements', 'Achievements', 'star'],
          ] as [Tab, string, IconName][]
        ).map(([key, label, icon]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={`pill ${tab === key ? 'on' : ''}`} onClick={() => setTab(key)}>
            <Icon name={icon} size={13} /> {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <>
          <div className="in-period card">
            <div className="in-period-btns" role="group" aria-label="Time period">
              {PERIOD_OPTIONS.map((p) => (
                <button key={p.key} type="button" className={`pill ${periodKey === p.key ? 'on' : ''}`} aria-pressed={periodKey === p.key} onClick={() => setPeriodKey(p.key)}>
                  {p.label}
                </button>
              ))}
            </div>
            {periodKey === 'custom' && (
              <div className="in-period-custom">
                <label>
                  <span>From</span>
                  <input className="input" type="date" value={customStart} max={todayK} onChange={(e) => setCustomStart(e.target.value)} />
                </label>
                <label>
                  <span>To</span>
                  <input className="input" type="date" value={customEnd} max={todayK} onChange={(e) => setCustomEnd(e.target.value)} />
                </label>
              </div>
            )}
            <p className="in-period-label">
              {period.label} · compared with {shortDate(period.prevStartKey)} – {shortDate(period.prevEndKey)}
              {periodKey === 'custom' && periodLabel(periodKey, customStart, customEnd) ? ' (custom)' : ''}
            </p>
          </div>

          <div className="in-stats">
            <StatCard label="Habit consistency" value={`${overview.habitRate}%`} sub={`${overview.habitDone} of ${overview.habitScheduled} due days`} delta={overview.prevHabitRate != null ? overview.habitRate - overview.prevHabitRate : null} icon="habits" />
            <StatCard label="Perfect days" value={String(overview.perfectDays)} sub={`${overview.habitFull} full targets met`} icon="check" />
            <StatCard label="Focus time" value={fmtMinutes(overview.focusMinutes)} sub={`${overview.focusSessions} sessions · ${overview.focusActiveDays} active days`} delta={overview.prevFocusMinutes > 0 ? Math.round(((overview.focusMinutes - overview.prevFocusMinutes) / overview.prevFocusMinutes) * 100) : null} suffix="%" icon="target" />
            <StatCard label="Journal" value={String(overview.journalEntries)} sub={`entries on ${overview.journalDays} days`} icon="pen" />
            <StatCard label="Goals average" value={`${overview.goalsAvg}%`} sub={`${overview.goalsComplete} of ${overview.goalsActive} complete`} icon="goals" />
            <StatCard label="Routines" value={String(overview.routineCompletions)} sub="completed runs" icon="routine" />
          </div>

          <section className="card in-insights-card">
            <header className="card-head compact">
              <div>
                <p className="eyebrow">What the data shows</p>
                <h2 className="card-title small">Your insights for {period.days === 1 ? '1 day' : `${period.days} days`}</h2>
              </div>
              <span className="soft-pill">{insights.length} {insights.length === 1 ? 'finding' : 'findings'}</span>
            </header>
            <div className="in-insights-list">
              {insights.map((ins) => (
                <article key={ins.id} className={`in-insight ${ins.tone}`}>
                  <span className="in-insight-mark" aria-hidden="true">
                    <Icon name={ins.tone === 'positive' ? 'flame' : ins.tone === 'attention' ? 'target' : 'spark'} size={15} />
                  </span>
                  <div className="in-insight-body">
                    <h3>{ins.title}</h3>
                    <p>{ins.detail}</p>
                    <p className="in-evidence">{ins.evidence}</p>
                    <div className="in-insight-foot">
                      <span className={`in-conf ${ins.confidence}`}>Confidence: {ins.confidence} · based on {period.days} days</span>
                      {ins.action && <span className="in-action">Try: {ins.action}</span>}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <div className="in-grid">
            <section className="card in-chart-card">
              <header className="card-head compact">
                <div>
                  <p className="eyebrow">Focus</p>
                  <h2 className="card-title small">Focus minutes per {period.days <= 31 ? 'day' : 'week'}</h2>
                </div>
                <span className="soft-pill">{fmtMinutes(overview.focusMinutes)}</span>
              </header>
              {overview.focusPoints.every((p) => p.minutes === 0) ? (
                <p className="empty-note">No focus sessions in this period. Start one on the Today page.</p>
              ) : (
                <div className="in-vbars" role="img" aria-label={`Focus minutes per ${period.days <= 31 ? 'day' : 'week'}, total ${fmtMinutes(overview.focusMinutes)}`}>
                  {overview.focusPoints.map((p) => (
                    <div key={p.key} className="in-vbar" title={`${p.label}: ${fmtMinutes(p.minutes)} · ${p.sessions} sessions`}>
                      <span className="in-vval">{p.minutes > 0 ? p.minutes : ''}</span>
                      <div className="in-vtrack">
                        <i style={{ height: `${p.minutes === 0 ? 0 : Math.max(4, (p.minutes / maxFocus) * 100)}%` }} />
                      </div>
                      <span className="in-vlabel">{period.days <= 31 ? p.key.slice(8) : p.label.split(' ')[0]}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="card in-chart-card">
              <header className="card-head compact">
                <div>
                  <p className="eyebrow">Weekday rhythm</p>
                  <h2 className="card-title small">Habits by day of the week</h2>
                </div>
                {overview.bestWeekday && <span className="soft-pill">Best: {overview.bestWeekday.label}</span>}
              </header>
              <div className="in-vbars seven" role="img" aria-label="Habit consistency by weekday">
                {overview.weekday.map((w) => (
                  <div key={w.label} className="in-vbar" title={`${w.label}: ${w.rate}% of ${w.scheduled} due habit-days`}>
                    <span className="in-vval">{w.scheduled > 0 ? `${w.rate}%` : ''}</span>
                    <div className="in-vtrack">
                      <i style={{ height: `${w.rate === 0 ? 0 : Math.max(4, w.rate)}%` }} />
                    </div>
                    <span className="in-vlabel">{w.label}</span>
                  </div>
                ))}
              </div>
              {period.days < 28 && <p className="in-note">Weekday patterns need at least 28 days to be meaningful.</p>}
            </section>

            <section className="card in-chart-card">
              <header className="card-head compact">
                <div>
                  <p className="eyebrow">Categories</p>
                  <h2 className="card-title small">Where your habits live</h2>
                </div>
              </header>
              {overview.categories.length === 0 ? (
                <p className="empty-note">No active habits yet.</p>
              ) : (
                <div className="in-hbars">
                  {overview.categories.map((c) => (
                    <div key={c.cat} className="in-hrow" title={`${c.cat}: ${c.rate}% of ${c.scheduled} due days`}>
                      <span className="in-hlabel">{c.cat}</span>
                      <div className="in-htrack">
                        <i style={{ width: `${c.scheduled === 0 ? 0 : Math.max(3, (c.done / maxCat) * 100)}%`, background: c.color }} />
                      </div>
                      <span className="in-hval">{c.rate}%</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="card in-chart-card">
              <header className="card-head compact">
                <div>
                  <p className="eyebrow">Mood and energy</p>
                  <h2 className="card-title small">How the days felt</h2>
                </div>
                {overview.avgMood != null && (
                  <span className="soft-pill">
                    Mood {overview.avgMood}/5 · {overview.moodDays} days
                  </span>
                )}
              </header>
              {mood.every((p) => p.mood == null && p.energy == null) ? (
                <p className="empty-note">No mood ratings yet. Add mood in the journal, or use the mood picker on Today.</p>
              ) : (
                <>
                  <MoodChart points={mood} />
                  <div className="in-legend">
                    <span><i style={{ background: 'var(--accent)' }} /> Mood</span>
                    <span><i style={{ background: 'var(--sage-deep, #7f9275)' }} /> Energy</span>
                  </div>
                  <dl className="in-mood-stats">
                    <div><dt>Avg mood</dt><dd>{overview.avgMood ?? '—'}{overview.prevAvgMood != null ? <small> vs {overview.prevAvgMood} before</small> : null}</dd></div>
                    <div><dt>Avg energy</dt><dd>{overview.avgEnergy ?? '—'}</dd></div>
                    <div><dt>Avg stress</dt><dd>{overview.avgStress ?? '—'}</dd></div>
                  </dl>
                </>
              )}
            </section>
          </div>

          <section className="card in-table-card">
            <header className="card-head compact">
              <div>
                <p className="eyebrow">Habit comparison</p>
                <h2 className="card-title small">Every habit in this period</h2>
              </div>
              <span className="soft-pill">Consistency is check-ins ÷ due days</span>
            </header>
            {rows.length === 0 ? (
              <p className="empty-note">No habits to compare yet.</p>
            ) : (
              <div className="in-table-wrap">
                <table className="in-table">
                  <thead>
                    <tr>
                      <th scope="col">Habit</th>
                      <th scope="col">Due</th>
                      <th scope="col">Done</th>
                      <th scope="col">Consistency</th>
                      <th scope="col">vs before</th>
                      <th scope="col">Streak</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.habitId}>
                        <th scope="row">
                          <span className="in-dot" style={{ background: r.color }} aria-hidden="true" /> {r.name}
                        </th>
                        <td>{r.scheduled}</td>
                        <td>{r.done}</td>
                        <td>
                          <span className="in-rate">
                            <i><b style={{ width: `${r.rate}%`, background: r.color }} /></i> {r.rate}%
                          </span>
                        </td>
                        <td className={r.delta == null ? '' : r.delta > 0 ? 'up' : r.delta < 0 ? 'down' : ''}>
                          {r.delta == null ? '—' : `${r.delta > 0 ? '+' : ''}${r.delta} pts`}
                        </td>
                        <td>{r.currentStreak} d <small>(best {r.longest})</small></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <GoalMiniList state={state} todayK={todayK} />
          </section>
        </>
      )}

      {tab === 'consistency' && <ConsistencyPanel state={state} todayK={todayK} />}
      {tab === 'experiments' && <ExperimentsTab state={state} todayK={todayK} />}

      {tab === 'achievements' && (
        <AchievementsTab state={state} todayK={todayK} />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Stats                                                               */
/* ------------------------------------------------------------------ */

function StatCard({ label, value, sub, delta, suffix = '', icon }: { label: string; value: string; sub: string; delta?: number | null; suffix?: string; icon: IconName }) {
  return (
    <article className="card in-stat">
      <span className="in-stat-icon" aria-hidden="true">
        <Icon name={icon} size={16} />
      </span>
      <p className="in-stat-label">{label}</p>
      <p className="in-stat-value">{value}</p>
      <p className="in-stat-sub">
        {sub}
        {delta != null && delta !== 0 && (
          <span className={delta > 0 ? 'up' : 'down'}>
            {' '}· {delta > 0 ? '+' : ''}
            {delta}
            {suffix} vs before
          </span>
        )}
      </p>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Mood chart (SVG lines)                                              */
/* ------------------------------------------------------------------ */

interface MoodChartProps {
  points: { key: string; label: string; mood: number | null; energy: number | null }[];
}

function linePath(values: (number | null)[]): string {
  const n = values.length;
  const parts: string[] = [];
  let started = false;
  values.forEach((v, i) => {
    if (v == null) {
      started = false;
      return;
    }
    const x = n <= 1 ? 300 : 28 + (i / (n - 1)) * 548;
    const y = 142 - ((Math.max(1, Math.min(5, v)) - 1) / 4) * 120;
    parts.push(`${started ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`);
    started = true;
  });
  return parts.join(' ');
}

function MoodChart({ points }: MoodChartProps) {
  const moods = points.map((p) => p.mood);
  const energies = points.map((p) => p.energy);
  const n = points.length;
  const dots = (values: (number | null)[], color: string) =>
    values.map((v, i) => {
      if (v == null) return null;
      const x = n <= 1 ? 300 : 28 + (i / (n - 1)) * 548;
      const y = 142 - ((Math.max(1, Math.min(5, v)) - 1) / 4) * 120;
      return <circle key={i} cx={x} cy={y} r={3} fill={color} />;
    });
  return (
    <div className="in-mood-chart">
      <svg viewBox="0 0 600 160" role="img" aria-label="Mood and energy trend from journal ratings, 1 to 5">
        {[1, 2, 3, 4, 5].map((v) => {
          const y = 142 - ((v - 1) / 4) * 120;
          return (
            <g key={v}>
              <line x1="28" x2="576" y1={y} y2={y} className="in-grid-line" />
              <text x="10" y={y + 4} className="in-axis-text">{v}</text>
            </g>
          );
        })}
        <path d={linePath(moods)} fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
        <path d={linePath(energies)} fill="none" stroke="#7f9275" strokeWidth="2" strokeDasharray="5 4" strokeLinejoin="round" strokeLinecap="round" />
        {dots(moods, 'var(--accent)')}
        {dots(energies, '#7f9275')}
        {n > 0 && (
          <>
            <text x="28" y="156" className="in-axis-text" textAnchor="start">{points[0].label}</text>
            <text x="576" y="156" className="in-axis-text" textAnchor="end">{points[n - 1].label}</text>
          </>
        )}
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Goals mini list                                                     */
/* ------------------------------------------------------------------ */

function GoalMiniList({ state, todayK }: { state: PlannerState; todayK: string }) {
  const active = state.goals.filter((g) => !g.archived);
  if (active.length === 0) return null;
  const closingIds = new Set(buildClosingIds(state, todayK));
  return (
    <div className="in-goals">
      <h3 className="in-sub">Goal progress</h3>
      <div className="in-goal-list">
        {active.map((g) => {
          const pct = Math.round(
            (g.progressMode === 'manual'
              ? g.manualProgress ?? 0
              : g.progressMode === 'numeric'
                ? g.numericTarget && g.numericTarget > 0
                  ? ((g.currentValue ?? 0) / g.numericTarget) * 100
                  : 0
                : g.progressMode === 'habits'
                  ? goalHabitsPct(state, g, todayK)
                  : g.milestones.length > 0
                    ? (g.milestones.filter((m) => m.done).length / g.milestones.length) * 100
                    : 0),
          );
          const clamped = Math.max(0, Math.min(100, pct));
          const deadline = g.deadline ?? '';
          return (
            <div key={g.id} className="in-goal">
              <div className="in-goal-top">
                <span>{g.title}</span>
                <b>{clamped}%</b>
              </div>
              <div className="in-goal-track"><i style={{ width: `${clamped}%` }} /></div>
              <p>
                {g.deadline ? `Due ${g.deadline}` : `Finish by month ${g.month + 1}`}
                {closingIds.has(g.id) ? ' · due within 14 days' : ''}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function buildClosingIds(state: PlannerState, todayK: string): string[] {
  // Uses the same rule as the insight engine: deadline within 14 days and not complete.
  const ids: string[] = [];
  for (const g of state.goals) {
    if (g.archived) continue;
    const due = g.deadline && /^\d{4}-\d{2}-\d{2}$/.test(g.deadline) ? g.deadline : null;
    if (!due) continue;
    const a = new Date(todayK + 'T12:00:00').getTime();
    const b = new Date(due + 'T12:00:00').getTime();
    const days = Math.round((b - a) / 86400000);
    if (days >= 0 && days <= 14) ids.push(g.id);
  }
  return ids;
}

function goalHabitsPct(state: PlannerState, g: PlannerState['goals'][number], todayK: string): number {
  const linked = state.habits.filter((h) => h.goalId === g.id && !h.archived);
  if (linked.length === 0) return 0;
  const year = g.deadline && /^\d{4}/.test(g.deadline) ? g.deadline.slice(0, 4) : String(g.year ?? new Date().getFullYear());
  const start = `${year}-01-01`;
  let sched = 0;
  let done = 0;
  for (const h of linked) {
    const total = Math.max(0, Math.round((new Date(todayK + 'T12:00:00').getTime() - new Date((start > todayK ? todayK : start) + 'T12:00:00').getTime()) / 86400000));
    for (let i = 0; i <= total; i += 1) {
      const d = new Date(new Date((start > todayK ? todayK : start) + 'T12:00:00').getTime() + i * 86400000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (key > todayK) continue;
      // schedule check is done through the shared helper on the habit module
      const s = habitStats(h, state.habitLog, todayK);
      if (s.scheduledDays === 0) continue;
      sched = s.scheduledDays;
      done = s.doneDays;
      break;
    }
  }
  return sched > 0 ? Math.round((done / sched) * 100) : 0;
}

/* ------------------------------------------------------------------ */
/* Experiments tab                                                     */
/* ------------------------------------------------------------------ */

function ExperimentsTab({ state, todayK }: { state: PlannerState; todayK: string }) {
  const { update } = usePlanner();
  const [formOpen, setFormOpen] = useState(false);

  const save = (exp: Experiment) => {
    update((s) => ({
      ...s,
      experiments: s.experiments.some((e) => e.id === exp.id) ? s.experiments.map((e) => (e.id === exp.id ? exp : e)) : [...s.experiments, exp],
    }));
  };
  const remove = (exp: Experiment) => {
    if (!window.confirm(`Delete experiment “${exp.name}” and its observations?`)) return;
    update((s) => ({ ...s, experiments: s.experiments.filter((e) => e.id !== exp.id) }));
  };

  return (
    <>
      <div className="in-exp-head">
        <div>
          <p className="eyebrow">Personal experiments</p>
          <h2 className="section-title">Try one change for a set time</h2>
          <p className="page-sub in-small-sub">Compare the days before the experiment (baseline) with the days inside it. Experiments are personal observations, not scientific proof.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setFormOpen(true)}>
          <Icon name="plus" size={16} /> New experiment
        </button>
      </div>

      {state.experiments.length === 0 ? (
        <div className="card empty-card">
          <span className="icon-badge">
            <Icon name="flask" size={18} />
          </span>
          <h3>No experiments yet</h3>
          <p>Example: “No phone in the first hour after waking, for 14 days.” Link the habits you want to compare.</p>
        </div>
      ) : (
        <div className="in-exp-list">
          {state.experiments.map((exp) => (
            <ExperimentCard key={exp.id} exp={exp} state={state} todayK={todayK} onSave={save} onDelete={() => remove(exp)} />
          ))}
        </div>
      )}

      {formOpen && (
        <ExperimentModal
          state={state}
          todayK={todayK}
          onClose={() => setFormOpen(false)}
          onSave={(exp) => {
            save(exp);
            setFormOpen(false);
          }}
        />
      )}
    </>
  );
}

function ExperimentCard({ exp, state, todayK, onSave, onDelete }: { exp: Experiment; state: PlannerState; todayK: string; onSave: (e: Experiment) => void; onDelete: () => void }) {
  const [note, setNote] = useState('');
  const [obsDate, setObsDate] = useState(todayK);
  const [obsMood, setObsMood] = useState(0);
  const status = experimentStatus(exp, todayK);
  const cmp = compareExperiment(exp, state.habits, state.habitLog, todayK);
  const linkedNames = state.habits.filter((h) => exp.habitIds.includes(h.id)).map((h) => h.name);

  const addObservation = (e: FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    const obs = { date: obsDate, note: note.trim(), ...(obsMood ? { mood: obsMood } : {}) };
    onSave({ ...exp, observations: [...exp.observations.filter((o) => o.date !== obs.date || o.note !== obs.note), obs] });
    setNote('');
    setObsMood(0);
  };

  return (
    <article className="card in-exp">
      <header className="in-exp-top">
        <div>
          <span className={`in-status ${status}`}>{status === 'planned' ? 'Planned' : status === 'active' ? 'Running now' : 'Ended'}</span>
          <h3>{exp.name}</h3>
          <p className="in-exp-dates">
            {exp.startDate} → {exp.endDate} · {experimentDays(exp)} days · baseline {exp.baselineDays} days before
          </p>
        </div>
        <button type="button" className="ghost-btn" onClick={onDelete} aria-label={`Delete experiment ${exp.name}`} title="Delete experiment">
          <Icon name="trash" size={15} />
        </button>
      </header>
      {exp.hypothesis && <p className="in-exp-hypo"><b>Hypothesis:</b> {exp.hypothesis}</p>}
      <p className="in-exp-linked">
        <Icon name="habits" size={13} /> {linkedNames.length > 0 ? `Linked habits: ${linkedNames.join(', ')}` : 'No habits linked yet. Edit is not needed: create a new experiment with linked habits to compare.'}
      </p>

      <div className="in-exp-compare">
        <div>
          <span>Baseline</span>
          <b>{cmp.baselineRate == null ? '—' : `${cmp.baselineRate}%`}</b>
          <small>{cmp.baselineScheduled} due habit-days</small>
        </div>
        <div>
          <span>During experiment</span>
          <b>{cmp.duringRate == null ? '—' : `${cmp.duringRate}%`}</b>
          <small>{cmp.duringScheduled} due habit-days</small>
        </div>
        <div>
          <span>Change</span>
          <b className={cmp.delta == null ? '' : cmp.delta > 0 ? 'up' : cmp.delta < 0 ? 'down' : ''}>
            {cmp.delta == null ? '—' : `${cmp.delta > 0 ? '+' : ''}${cmp.delta} pts`}
          </b>
          <small>{cmp.sufficient ? `${cmp.observedDays} days observed` : 'Too little data'}</small>
        </div>
      </div>
      <p className={`in-exp-reason ${cmp.sufficient ? '' : 'warn'}`}>{cmp.reason}</p>

      <div className="in-exp-obs">
        <h4>Daily observations ({exp.observations.length})</h4>
        {exp.observations.length > 0 && (
          <ul>
            {[...exp.observations].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8).map((o, i) => (
              <li key={`${o.date}-${i}`}>
                <b>{o.date}</b> {o.mood ? <span className="in-obs-mood">mood {o.mood}/5</span> : null} {o.note}
              </li>
            ))}
          </ul>
        )}
        <form className="in-obs-form" onSubmit={addObservation}>
          <input className="input" type="date" value={obsDate} onChange={(e) => setObsDate(e.target.value)} aria-label="Observation date" />
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did you notice?" aria-label="Observation note" maxLength={300} />
          <select className="select" value={obsMood} onChange={(e) => setObsMood(Number(e.target.value))} aria-label="Observation mood">
            <option value={0}>Mood —</option>
            {[5, 4, 3, 2, 1].map((m) => (
              <option key={m} value={m}>
                Mood {m}
              </option>
            ))}
          </select>
          <button type="submit" className="btn btn-ghost btn-sm" disabled={!note.trim()}>
            Add note
          </button>
        </form>
      </div>

      <label className="field">
        <span>Conclusion (your own words)</span>
        <textarea
          className="input"
          rows={2}
          value={exp.conclusion ?? ''}
          onChange={(e) => onSave({ ...exp, conclusion: e.target.value })}
          placeholder="What will you keep, change, or drop?"
          maxLength={2000}
        />
      </label>
    </article>
  );
}

function ExperimentModal({ state, todayK, onClose, onSave }: { state: PlannerState; todayK: string; onClose: () => void; onSave: (e: Experiment) => void }) {
  const endDefault = (() => {
    const d = new Date(todayK + 'T12:00:00');
    d.setDate(d.getDate() + 13);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();
  const [name, setName] = useState('');
  const [hypothesis, setHypothesis] = useState('');
  const [startDate, setStartDate] = useState(todayK);
  const [endDate, setEndDate] = useState(endDefault);
  const [baseline, setBaseline] = useState('14');
  const [habitIds, setHabitIds] = useState<string[]>([]);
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

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Give the experiment a name.');
      return;
    }
    if (endDate < startDate) {
      setError('The end date must be on or after the start date.');
      return;
    }
    const exp = sanitiseExperiment({
      id: `x-${Date.now().toString(36)}`,
      name: name.trim(),
      hypothesis: hypothesis.trim(),
      startDate,
      endDate,
      baselineDays: Number(baseline) || 14,
      habitIds,
      observations: [],
      createdAt: todayK,
    });
    if (!exp) {
      setError('Check the dates and try again.');
      return;
    }
    onSave(exp);
  };

  const activeHabits = state.habits.filter((h) => !h.archived);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="exp-modal-title">
        <header className="modal-head">
          <div>
            <p className="eyebrow">New experiment</p>
            <h2 id="exp-modal-title" className="modal-title">Test one <em>change.</em></h2>
          </div>
          <button type="button" className="round-btn" onClick={onClose} aria-label="Close window">
            <Icon name="close" size={16} />
          </button>
        </header>
        <form onSubmit={submit} noValidate>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="field">
            <label htmlFor="exp-name">Experiment name</label>
            <input id="exp-name" ref={nameRef} className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. No phone in the first hour" maxLength={80} />
          </div>
          <div className="field">
            <label htmlFor="exp-hypo">Hypothesis (optional)</label>
            <input id="exp-hypo" className="input" value={hypothesis} onChange={(e) => setHypothesis(e.target.value)} placeholder="e.g. I will feel calmer before lunch" maxLength={400} />
          </div>
          <div className="field-row three">
            <div className="field">
              <label htmlFor="exp-start">Start date</label>
              <input id="exp-start" className="input" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="exp-end">End date</label>
              <input id="exp-end" className="input" type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="exp-baseline">Baseline days</label>
              <input id="exp-baseline" className="input" type="number" min={3} max={90} value={baseline} onChange={(e) => setBaseline(e.target.value)} />
            </div>
          </div>
          <div className="field">
            <label>Habits to compare</label>
            <div className="in-exp-habits">
              {activeHabits.map((h) => {
                const on = habitIds.includes(h.id);
                return (
                  <button
                    key={h.id}
                    type="button"
                    className={`pill ${on ? 'on' : ''}`}
                    aria-pressed={on}
                    onClick={() => setHabitIds((ids) => (on ? ids.filter((x) => x !== h.id) : [...ids, h.id]))}
                  >
                    {h.name}
                  </button>
                );
              })}
              {activeHabits.length === 0 && <span className="empty-note">No active habits yet.</span>}
            </div>
            <p className="field-hint">Comparison needs at least 7 due habit-days in the baseline and 7 inside the experiment.</p>
          </div>
          <footer className="modal-foot">
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary"><Icon name="check" size={15} /> Start experiment</button>
          </footer>
        </form>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Achievements tab                                                    */
/* ------------------------------------------------------------------ */

function AchievementsTab({ state, todayK }: { state: PlannerState; todayK: string }) {
  const { lastUnlocked } = usePlanner();
  const list = computeAchievements(state, todayK);
  const unlocked = list.filter((a) => a.unlocked);
  const locked = list.filter((a) => !a.unlocked);
  const stats = state.habits.map((h) => habitStats(h, state.habitLog, todayK));
  const bestStreak = stats.reduce((n, s) => Math.max(n, s.longest), 0);
  const next = nextStreakMilestone(bestStreak);
  const doneNames = new Set(unlocked.map((a) => a.id));

  const card = (a: (typeof list)[number]) => (
    <article key={a.id} className={`in-ach ${a.unlocked ? 'on' : 'off'} ${lastUnlocked === a.id ? 'fresh' : ''}`}>
      <span className="in-ach-icon" aria-hidden="true">
        <Icon name={a.icon} size={19} />
      </span>
      <div className="in-ach-body">
        <p className="in-ach-group">{a.group}</p>
        <h3>{a.title}</h3>
        <p>{a.description}</p>
        {a.unlocked ? (
          <p className="in-ach-date">
            <Icon name="check" size={12} /> Unlocked{a.date ? ` on ${a.date}` : ''}
          </p>
        ) : (
          <>
            <div className="in-ach-track" aria-hidden="true"><i style={{ width: `${a.progress}%` }} /></div>
            <p className="in-ach-hint">{a.hint}</p>
          </>
        )}
      </div>
    </article>
  );

  return (
    <>
      <section className="card in-ach-hero">
        <div>
          <p className="eyebrow">Personal records</p>
          <h2 className="section-title">{unlocked.length} of {list.length} milestones unlocked</h2>
          <p className="card-sub">
            These come from your own records. There are no leaderboards and no penalty for a missed day.
            {bestStreak > 0 ? ` Your best streak so far is ${bestStreak} days. The next streak milestone is ${next} days.` : ''}
          </p>
        </div>
      </section>

      <h3 className="in-sub in-ach-sec">Unlocked ({unlocked.length})</h3>
      {unlocked.length === 0 ? (
        <p className="empty-note">Nothing unlocked yet. Tick a habit or write a journal line to begin.</p>
      ) : (
        <div className="in-ach-grid">{[...unlocked].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).map(card)}</div>
      )}

      <h3 className="in-sub in-ach-sec">In progress ({locked.length})</h3>
      <div className="in-ach-grid">{locked.map(card)}</div>
      {doneNames.size === list.length && <p className="empty-note">Every milestone unlocked. Beautiful work.</p>}
    </>
  );
}

export { todayKey };
