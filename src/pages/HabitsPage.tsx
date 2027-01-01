import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Ring } from '../components/Ring';
import { Icon } from '../icons';
import { HabitDetailModal, HabitModal, TemplateModal } from '../components/HabitForm';
import { usePlanner } from '../store';
import { HABIT_CATEGORIES, type Habit } from '../types';
import { clamp } from '../utils';
import {
  addDaysKey,
  bestMonth,
  categoryBreakdown,
  entryOf,
  habitCategoryColor,
  habitHeatmap,
  habitIcon,
  habitInsights,
  habitStats,
  habitTarget,
  habitType,
  habitUnit,
  isComplete,
  isScheduledOn,
  meetsMinimum,
  monthlySeries,
  rangeSummary,
  recoveryCandidates,
  scheduleLabel,
  scheduledToday,
  setLogValue,
  todayKey,
  weekStartKey,
  weekdayStats,
  weeklySeries,
  type HabitHeatCell,
  type HabitInsight,
  type PeriodPoint,
  type RecoverySuggestion,
} from '../habitLogic';

const MILESTONES = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 300, 365];
const WEEK_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

type StatusFilter = 'active' | 'archived' | 'all';
type SortKey = 'order' | 'name' | 'streak' | 'rate' | 'recent';

interface ModalState {
  kind: 'new' | 'edit' | 'templates';
  habit?: Habit;
}

export function HabitsPage() {
  const { state, update } = usePlanner();
  const todayK = todayKey();
  const log = state.habitLog;

  const [modal, setModal] = useState<ModalState | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [hint, setHint] = useState('');
  const hintTimer = useRef<number | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [sort, setSort] = useState<SortKey>('order');
  const [dismissed, setDismissed] = useState<string[]>([]);

  useEffect(
    () => () => {
      if (hintTimer.current) window.clearTimeout(hintTimer.current);
    },
    [],
  );

  const announce = (message: string, ms = 3200) => {
    setHint(message);
    if (hintTimer.current) window.clearTimeout(hintTimer.current);
    hintTimer.current = window.setTimeout(() => setHint(''), ms);
  };

  const active = useMemo(() => state.habits.filter((h) => !h.archived), [state.habits]);
  const dueToday = scheduledToday(state.habits, todayK);
  // A habit is "checked in" when it reached its target or its minimum version. Full targets are shown separately.
  const doneToday = dueToday.filter((h) => meetsMinimum(h, entryOf(log, h.id, todayK))).length;
  const todayPct = dueToday.length > 0 ? Math.round((doneToday / dueToday.length) * 100) : 0;

  const summary30 = useMemo(
    () => rangeSummary(active, log, addDaysKey(todayK, -29), todayK, todayK),
    [active, log, todayK],
  );
  const insights = useMemo(() => habitInsights(active, log, todayK), [active, log, todayK]);
  const insightById = new Map(insights.map((i) => [i.habit.id, i]));
  const bestActive = Math.max(0, ...insights.map((i) => i.stats.current));
  const personalBest = Math.max(0, ...insights.map((i) => i.stats.longest));

  const weeks = useMemo(() => weeklySeries(active, log, todayK, 8), [active, log, todayK]);
  const thisWeek = weeks[weeks.length - 1];
  const lastWeek = weeks[weeks.length - 2];
  const months = useMemo(() => monthlySeries(active, log, todayK, 6), [active, log, todayK]);
  const weekdayPoints = useMemo(() => weekdayStats(active, log, todayK, 56), [active, log, todayK]);
  const categories = useMemo(
    () => categoryBreakdown(active, log, todayK, state.categories, 28),
    [active, log, todayK, state.categories],
  );
  const bestMonthInfo = useMemo(() => bestMonth(active, log, todayK), [active, log, todayK]);

  // Daily bars for the current week (Monday ... Sunday).
  const weekStart = weekStartKey(todayK);
  const weekDaily = WEEK_LETTERS.map((_, i) => {
    const key = addDaysKey(weekStart, i);
    const future = key > todayK;
    const s = future ? null : rangeSummary(active, log, key, key, todayK);
    return {
      key,
      label: WEEK_LETTERS[i],
      future,
      isToday: key === todayK,
      scheduled: s?.scheduled ?? 0,
      done: s?.done ?? 0,
      rate: s?.consistency ?? 0,
    };
  });

  const recovery =
    recoveryCandidates(active, log, todayK).find((r) => !dismissed.includes(r.habit.id)) ?? null;

  const weekDelta = thisWeek.scheduled > 0 && lastWeek.scheduled > 0 ? thisWeek.rate - lastWeek.rate : null;

  const catOptions = useMemo(() => {
    const names = [...HABIT_CATEGORIES, ...state.categories.map((c) => c.name)];
    for (const h of state.habits) if (!names.includes(h.cat)) names.push(h.cat);
    return ['All', ...new Set(names)];
  }, [state.habits, state.categories]);

  const query = search.trim().toLowerCase();
  const shown = state.habits
    .filter((h) =>
      statusFilter === 'all' ? true : statusFilter === 'archived' ? Boolean(h.archived) : !h.archived,
    )
    .filter((h) => categoryFilter === 'All' || h.cat === categoryFilter)
    .filter((h) => !query || h.name.toLowerCase().includes(query) || (h.detail ?? '').toLowerCase().includes(query))
    .sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'streak') {
        return (insightById.get(b.id)?.stats.current ?? 0) - (insightById.get(a.id)?.stats.current ?? 0);
      }
      if (sort === 'rate') {
        return (insightById.get(b.id)?.stats.consistency ?? 0) - (insightById.get(a.id)?.stats.consistency ?? 0);
      }
      if (sort === 'recent') return (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
      return 0;
    });

  const applyRecovery = (r: RecoverySuggestion) => {
    setDismissed((d) => [...d, r.habit.id]);
    if (r.kind === 'smaller' && r.smallerTarget) {
      const next = r.smallerTarget;
      update((s) => ({
        ...s,
        habits: s.habits.map((h) =>
          h.id === r.habit.id
            ? { ...h, target: next, minTarget: h.minTarget ? Math.min(h.minTarget, next) : undefined }
            : h,
        ),
      }));
      announce(`The target for “${r.habit.name}” is now ${next} ${habitUnit(r.habit)}. You can raise it again any time.`, 4200);
    } else {
      const until = addDaysKey(todayK, 7);
      update((s) => ({
        ...s,
        habits: s.habits.map((h) => (h.id === r.habit.id ? { ...h, pausedUntil: until } : h)),
      }));
      announce(`“${r.habit.name}” is paused for 7 days. Paused days count as rest.`, 4200);
    }
  };

  const goals = state.goals;
  const canShowListEmpty = shown.length === 0;

  const sortedByConsistency = [...insights].filter((i) => i.stats.scheduledDays >= 3);
  const mostConsistent = [...sortedByConsistency].sort((a, b) => b.stats.consistency - a.stats.consistency).slice(0, 3);
  const leastConsistent = [...sortedByConsistency].sort((a, b) => a.stats.consistency - b.stats.consistency).slice(0, 3);
  const withDelta = insights.filter((i) => i.recentScheduled > 0 && i.prevScheduled > 0 && i.delta !== 0);
  const improving = [...withDelta].filter((i) => i.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, 3);
  const slipping = [...withDelta].filter((i) => i.delta < 0).sort((a, b) => a.delta - b.delta).slice(0, 3);

  return (
    <div className="page habits-page">
      <header className="page-head">
        <div>
          <p className="page-eyebrow">
            <span className="eyebrow-rule" aria-hidden="true" /> Grow · Habits
          </p>
          <h1>
            Small things, <em>done often.</em>
          </h1>
          <p className="page-sub">
            A habit only counts on the days it is planned. Rest days are never misses, and one missed
            day never erases the work before it.
          </p>
        </div>
        <div className="page-head-actions">
          <span className="status-pill">
            <Icon name="flame" size={14} />
            {bestActive > 0 ? `Best active streak: ${bestActive} ${bestActive === 1 ? 'day' : 'days'}` : 'No active streak yet'}
          </span>
          <button type="button" className="btn btn-ghost" onClick={() => setModal({ kind: 'templates' })}>
            <Icon name="spark" size={15} /> Templates
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setModal({ kind: 'new' })}>
            <Icon name="plus" size={16} /> New habit
          </button>
        </div>
      </header>

      {hint && (
        <p className="inline-hint hb-hint" role="status">
          {hint}
        </p>
      )}

      {/* ------------------------------ dashboard ------------------------------ */}
      <div className="hb-dash">
        <section className="card hb-today-card">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">Today</p>
              <h2 className="card-title small">Today’s rhythm</h2>
              <p className="card-sub">
                {doneToday} of {dueToday.length} checked in · {Math.max(0, dueToday.length - doneToday)} to go
              </p>
            </div>
            <span className="soft-pill">
              <Icon name="calendar" size={13} /> {dueToday.length} due
            </span>
          </header>

          <div className="hb-today-top">
            <Ring value={todayPct} size={104} stroke={8} color="var(--accent)" className="ring-lg">
              <span>
                {todayPct}
                <small>%</small>
              </span>
            </Ring>
            <div className="hb-today-copy">
              <p className="hb-today-line">
                {dueToday.length === 0
                  ? 'Nothing is due today. A rest day is part of the plan.'
                  : doneToday === dueToday.length
                    ? 'Every habit for today is checked in. Enjoy the rest of the day.'
                    : todayPct >= 50
                      ? 'More than half done. Keep it gentle.'
                      : 'One small step is enough to begin.'}
              </p>
              <p className="hb-today-sub">
                {summary30.consistency}% consistency over 30 days · {summary30.done} of {summary30.scheduled} due days
              </p>
            </div>
          </div>

          {dueToday.length === 0 ? (
            <p className="empty-note">
              Add a habit, or pick a template to start with a gentle routine.
            </p>
          ) : (
            <ul className="hb-timeline">
              {dueToday.map((h) => {
                const entry = entryOf(log, h.id, todayK);
                const full = isComplete(h, entry);
                const kept = meetsMinimum(h, entry);
                const rest = Boolean(entry?.skipped);
                const color = habitCategoryColor(h.cat, state.categories);
                return (
                  <li key={h.id} className={`hb-tl-row ${kept ? 'done' : ''} ${rest ? 'rest' : ''}`}>
                    <span className="hb-tl-time">{h.time ?? 'Any time'}</span>
                    <span className="hb-tl-dot" style={{ background: color }} aria-hidden="true" />
                    <button
                      type="button"
                      className="hb-tl-body"
                      onClick={() => setDetailId(h.id)}
                      title="Open habit details"
                    >
                      <b>{h.name}</b>
                      <small>{rest ? 'Rest day' : habitTodayMeta(h, entryOf(log, h.id, todayK))}</small>
                    </button>
                    <button
                      type="button"
                      className={`hb-check ${full ? 'on' : kept ? 'min' : ''}`}
                      aria-pressed={full}
                      aria-label={`${h.name}: ${full ? 'done today' : kept ? 'minimum met' : 'not done yet'}. Tap to ${full ? 'undo' : 'mark done'}`}
                      onClick={() => {
                        if (full) {
                          update((s) => ({ ...s, habitLog: setLogValue(s.habitLog, h.id, todayK, 0) }));
                          announce(`Cleared today’s tick for ${h.name}.`);
                        } else {
                          const st = habitStats(h, log, todayK);
                          update((s) => ({
                            ...s,
                            habitLog: setLogValue(
                              s.habitLog,
                              h.id,
                              todayK,
                              habitType(h) === 'binary' || habitType(h) === 'rating' ? 1 : habitTarget(h),
                            ),
                          }));
                          announceDone(announce, h, st, kept);
                        }
                      }}
                    >
                      <Icon name={full ? 'check' : 'plus'} size={13} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="card hb-week-card">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">This week</p>
              <h2 className="card-title small">Momentum</h2>
              <p className="card-sub">
                {thisWeek.scheduled > 0
                  ? `${thisWeek.rate}% done · ${thisWeek.done} of ${thisWeek.scheduled} due days`
                  : 'Nothing has been due yet this week'}
              </p>
            </div>
            {weekDelta !== null && (
              <span className={`hb-delta ${weekDelta > 0 ? 'up' : weekDelta < 0 ? 'down' : ''}`}>
                {weekDelta > 0 ? '▲' : weekDelta < 0 ? '▼' : '■'} {Math.abs(weekDelta)}% vs last week
              </span>
            )}
          </header>

          <div className="hb-week-bars" role="img" aria-label="Daily completion for this week, Monday to Sunday">
            {weekDaily.map((d) => (
              <div
                key={d.key}
                className={`hb-week-col ${d.isToday ? 'today' : ''} ${d.future ? 'future' : ''}`}
                title={`${d.label}: ${d.future ? 'still ahead' : d.scheduled > 0 ? `${d.done} of ${d.scheduled} done (${d.rate}%)` : 'nothing due'}`}
              >
                <span className="hb-week-val">{d.future || d.scheduled === 0 ? '–' : `${d.rate}%`}</span>
                <div className="hb-week-track">
                  <i style={{ height: `${d.future || d.scheduled === 0 ? 0 : Math.max(6, d.rate)}%` }} />
                </div>
                <span className="hb-week-day">{d.label}</span>
              </div>
            ))}
          </div>

          <div className="hb-week-foot">
            <div>
              <span className="hb-stat-label">Last week</span>
              <b>{lastWeek.scheduled > 0 ? `${lastWeek.rate}%` : '–'}</b>
            </div>
            <div>
              <span className="hb-stat-label">Perfect days (30d)</span>
              <b>{summary30.perfectDays}</b>
            </div>
            <div>
              <span className="hb-stat-label">Full targets (30d)</span>
              <b>{summary30.full}</b>
            </div>
          </div>
        </section>

        <section className="card hb-stats-card">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">The longer view</p>
              <h2 className="card-title small">Your rhythm</h2>
              <p className="card-sub">Consistency matters more than a perfect record.</p>
            </div>
          </header>
          <div className="hb-stats">
            <div>
              <span className="hb-stat-label">Consistency · 30 days</span>
              <b>
                {summary30.consistency}
                <small>%</small>
              </b>
              <div className="hb-progress" aria-hidden="true">
                <i style={{ width: `${summary30.consistency}%` }} />
              </div>
            </div>
            <div>
              <span className="hb-stat-label">Best active streak</span>
              <b>
                {bestActive}
                <small> days</small>
              </b>
              <p className="hb-stat-foot">with one grace day built in</p>
            </div>
            <div>
              <span className="hb-stat-label">Personal best</span>
              <b>
                {personalBest}
                <small> days</small>
              </b>
              <p className="hb-stat-foot">
                {bestMonthInfo ? `Best month: ${bestMonthInfo.label} (${bestMonthInfo.rate}%)` : 'No full month yet'}
              </p>
            </div>
            <div>
              <span className="hb-stat-label">Habits in motion</span>
              <b>
                {active.length}
                <small> active</small>
              </b>
              <p className="hb-stat-foot">
                {state.habits.length - active.length} archived · {insights.reduce((n, i) => n + i.stats.fullDays, 0)} full targets all time
              </p>
            </div>
          </div>
          <p className="hb-stat-note">
            A streak counts planned days only. Today still open and rest days never break it. One missed day in a
            row keeps the chain; two in a row restart it.
          </p>
        </section>
      </div>

      {recovery && (
        <section className="card hb-recover" aria-label="Gentle recovery suggestion">
          <span className="hb-recover-icon">
            <Icon name="leaf" size={18} />
          </span>
          <div className="hb-recover-body">
            <p className="eyebrow">A gentler way</p>
            <h3>
              {recovery.habit.name} missed {recovery.missed} planned {recovery.missed === 1 ? 'day' : 'days'} in the last two weeks.
            </h3>
            <p>
              {recovery.kind === 'smaller' && recovery.smallerTarget
                ? `Missing days is normal. Would you like to lower the target from ${habitTarget(recovery.habit)} ${habitUnit(recovery.habit)} to ${recovery.smallerTarget} ${habitUnit(recovery.habit)} for now? You can raise it again at any time.`
                : 'Missing days is normal. Would you like to pause this habit for 7 days? Paused days count as rest, not misses.'}
            </p>
          </div>
          <div className="hb-recover-actions">
            <button type="button" className="btn btn-primary" onClick={() => applyRecovery(recovery)}>
              {recovery.kind === 'smaller' && recovery.smallerTarget
                ? `Lower target to ${recovery.smallerTarget}`
                : 'Pause for 7 days'}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setDismissed((d) => [...d, recovery.habit.id])}
            >
              Not now
            </button>
          </div>
        </section>
      )}

      {/* ------------------------------ habit list ------------------------------ */}
      <div className="hb-bar">
        <div>
          <p className="eyebrow">Your habits</p>
          <h2 className="section-title">
            {statusFilter === 'archived' ? 'Archived habits' : statusFilter === 'all' ? 'All habits' : 'Active habits'}
            <span className="hb-count">{shown.length}</span>
          </h2>
        </div>
        <div className="hb-tools">
          <label className="hb-search">
            <Icon name="search" size={15} />
            <span className="sr-only">Search habits</span>
            <input
              className="input"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search habits…"
              aria-label="Search habits by name"
            />
          </label>
          <select
            className="select hb-tool-select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
          >
            {catOptions.map((c) => (
              <option key={c} value={c}>
                {c === 'All' ? 'All categories' : c}
              </option>
            ))}
          </select>
          <select
            className="select hb-tool-select"
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            aria-label="Sort habits"
          >
            <option value="order">My order</option>
            <option value="name">Name A–Z</option>
            <option value="streak">Current streak</option>
            <option value="rate">Consistency</option>
            <option value="recent">Recently created</option>
          </select>
          <div className="hb-seg hb-status-seg" role="radiogroup" aria-label="Show habits">
            {(
              [
                ['active', 'Active'],
                ['archived', 'Archived'],
                ['all', 'All'],
              ] as [StatusFilter, string][]
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={statusFilter === value}
                className={statusFilter === value ? 'on' : ''}
                onClick={() => setStatusFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {canShowListEmpty ? (
        <div className="card empty-card">
          <span className="icon-badge sage">
            <Icon name="habits" size={18} />
          </span>
          <h3>{state.habits.length === 0 ? 'No habits yet' : 'Nothing matches'}</h3>
          <p>
            {state.habits.length === 0
              ? 'Start with one small habit you can do on a tired day. You can add more, or pick a template.'
              : 'Try another search, category or filter. Your habits are still here.'}
          </p>
          <div className="hb-empty-actions">
            <button type="button" className="btn btn-primary" onClick={() => setModal({ kind: 'new' })}>
              <Icon name="plus" size={16} /> New habit
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setModal({ kind: 'templates' })}>
              Browse templates
            </button>
          </div>
        </div>
      ) : (
        <div className="hb-grid">
          {shown.map((h) => {
            const ins = insightById.get(h.id) ?? habitInsights([h], log, todayK)[0];
            const color = habitCategoryColor(h.cat, state.categories);
            const goal = goals.find((g) => g.id === h.goalId);
            const stacked = h.afterId ? state.habits.find((x) => x.id === h.afterId) : undefined;
            const cells = habitHeatmap(h, log, todayK, 12, todayK);
            const doneTodayCard = isComplete(h, entryOf(log, h.id, todayK));
            return (
              <article
                key={h.id}
                className={`card hb-card ${h.archived ? 'archived' : ''} ${doneTodayCard ? 'done-today' : ''}`}
                style={{ '--hb-cat': color } as CSSProperties}
              >
                <header className="hb-card-top">
                  <span className="hb-card-icon">
                    <Icon name={habitIcon(h)} size={18} />
                  </span>
                  <div className="hb-card-title">
                    <h3>{h.name}</h3>
                    <p>{h.detail || scheduleLabel(h)}</p>
                  </div>
                  <span className="hb-cat-pill">{h.cat}</span>
                </header>

                <div className="hb-card-tags">
                  <span className="hb-tag">
                    <Icon name="calendar" size={12} /> {scheduleLabel(h)}
                  </span>
                  <span className="hb-tag">
                    <Icon name="clock" size={12} /> {habitTargetLabel(h)}
                  </span>
                  {goal && (
                    <span className="hb-tag goal">
                      <Icon name="goals" size={12} /> {goal.title}
                    </span>
                  )}
                  {stacked && <span className="hb-tag">After {stacked.name}</span>}
                </div>

                <QuickCheckin habit={h} todayK={todayK} announce={announce} />

                <div className="hb-mini">
                  <div className="hb-mini-head">
                    <span>Last 12 weeks</span>
                    <span>
                      {ins.stats.consistency}% · best {ins.stats.longest}d
                    </span>
                  </div>
                  <div
                    className="hb-heat hb-heat-sm"
                    role="img"
                    aria-label={`${h.name}: last 12 weeks, ${ins.stats.doneDays} done days out of ${ins.stats.scheduledDays} due`}
                  >
                    {cells.map((col) =>
                      col.map((cell) => (
                        <i
                          key={cell.key}
                          className={`hb-cell s-${cell.state}`}
                          title={`${cell.key} · ${heatStateText(cell.state)}`}
                        />
                      )),
                    )}
                  </div>
                </div>

                <footer className="hb-card-foot">
                  <span className="hb-streak">
                    <Icon name="flame" size={13} />
                    {ins.stats.current} {ins.stats.current === 1 ? 'day' : 'days'} now
                    <em>· {ins.stats.longest} best</em>
                  </span>
                  <button type="button" className="btn btn-ghost hb-open" onClick={() => setDetailId(h.id)}>
                    Details <Icon name="arrow" size={13} />
                  </button>
                </footer>
              </article>
            );
          })}
        </div>
      )}

      {/* ------------------------------ analytics ------------------------------ */}
      <div className="hb-bar hb-analytics-bar">
        <div>
          <p className="eyebrow">Analytics</p>
          <h2 className="section-title">What the data says</h2>
        </div>
        <p className="hb-bar-note">All charts use your real records. Hover any bar or point for exact numbers.</p>
      </div>

      <div className="hb-charts">
        <article className="card hb-chart-card">
          <header>
            <p className="eyebrow">Last 8 weeks</p>
            <h3>Weekly follow-through</h3>
          </header>
          <div className="hb-vbars" role="img" aria-label={barSummary('Weekly follow-through', weeks)}>
            {weeks.map((w) => (
              <div
                key={w.startKey}
                className={`hb-vcol ${w.isCurrent ? 'current' : ''}`}
                title={`${w.fullLabel}: ${w.scheduled > 0 ? `${w.rate}% (${w.done} of ${w.scheduled})` : 'nothing due'}`}
              >
                <span className="hb-vval">{w.scheduled > 0 ? `${w.rate}%` : '–'}</span>
                <div className="hb-vtrack">
                  <i style={{ height: `${w.scheduled > 0 ? Math.max(4, w.rate) : 0}%` }} />
                </div>
                <span className="hb-vlabel">{w.label}</span>
              </div>
            ))}
          </div>
          <p className="hb-chart-note">Share of scheduled habits done each week, Monday to Sunday.</p>
        </article>

        <article className="card hb-chart-card">
          <header>
            <p className="eyebrow">Last 6 months</p>
            <h3>Monthly trend</h3>
          </header>
          <TrendChart points={months} />
          <p className="hb-chart-note">
            {months.every((m) => m.scheduled === 0)
              ? 'No scheduled days in the last six months yet.'
              : 'Monthly consistency. Hover a dot to see the exact month.'}
          </p>
        </article>

        <article className="card hb-chart-card">
          <header>
            <p className="eyebrow">Last 8 weeks</p>
            <h3>Best day of the week</h3>
          </header>
          {weekdayPoints.every((p) => p.scheduled === 0) ? (
            <p className="empty-note">Not enough history yet. Check-ins will fill this in.</p>
          ) : (
            <div className="hb-hbars" role="img" aria-label={weekdayAria(weekdayPoints)}>
              {weekdayPoints.map((p) => (
                <div key={p.weekday} className="hb-hrow" title={`${p.label}: ${p.done} of ${p.scheduled} done (${p.rate}%)`}>
                  <span className="hb-hlabel">{p.label}</span>
                  <div className="hb-htrack">
                    <i style={{ width: `${p.scheduled > 0 ? Math.max(3, p.rate) : 0}%` }} />
                  </div>
                  <span className="hb-hval">{p.scheduled > 0 ? `${p.rate}%` : '–'}</span>
                </div>
              ))}
            </div>
          )}
          <p className="hb-chart-note">Work with your strongest days. Be kind on the weakest.</p>
        </article>

        <article className="card hb-chart-card">
          <header>
            <p className="eyebrow">Last 28 days</p>
            <h3>By category</h3>
          </header>
          {categories.length === 0 ? (
            <p className="empty-note">Add a habit to see how your areas of life compare.</p>
          ) : (
            <div className="hb-hbars hb-hbars-wide">
              {categories.map((c) => (
                <div key={c.cat} className="hb-hrow" title={`${c.cat}: ${c.done} of ${c.scheduled} done (${c.rate}%)`}>
                  <span className="hb-hlabel hb-hlabel-wide">
                    <i style={{ background: c.color }} aria-hidden="true" /> {c.cat}
                  </span>
                  <div className="hb-htrack">
                    <i style={{ width: `${c.scheduled > 0 ? Math.max(3, c.rate) : 0}%`, background: c.color }} />
                  </div>
                  <span className="hb-hval">{c.scheduled > 0 ? `${c.rate}%` : '–'}</span>
                </div>
              ))}
            </div>
          )}
          <p className="hb-chart-note">Share of due habit-days done, grouped by category.</p>
        </article>

        <article className="card hb-chart-card hb-chart-wide">
          <header>
            <p className="eyebrow">Comparisons</p>
            <h3>Habits side by side</h3>
          </header>
          {active.length === 0 ? (
            <p className="empty-note">No active habits to compare yet.</p>
          ) : (
            <div className="hb-compare">
              <ComparisonList title="Most consistent" items={mostConsistent} mode="rate" tone="good" onOpen={setDetailId} />
              <ComparisonList
                title="Needs a gentler look"
                items={leastConsistent}
                mode="rate"
                tone="soft"
                onOpen={setDetailId}
                empty="Not enough history yet."
              />
              <ComparisonList
                title="Improving · 28 days"
                items={improving}
                mode="delta"
                tone="good"
                onOpen={setDetailId}
                empty="No clear rises yet."
              />
              <ComparisonList
                title="Slipping · 28 days"
                items={slipping}
                mode="delta"
                tone="soft"
                onOpen={setDetailId}
                empty="No clear dips. Nice."
              />
            </div>
          )}
          <p className="hb-chart-note">
            Consistency is all-time done days divided by due days. Improving and slipping compare the last 28
            days with the 28 days before. A small sample is not a trend.
          </p>
        </article>
      </div>

      <p className="goals-foot">
        <Icon name="spark" size={13} /> Everything is saved in this browser on this device. Use the reset
        button in the sidebar to return to the sample planner.
      </p>

      {modal?.kind === 'new' && (
        <HabitModal
          habit={null}
          todayK={todayK}
          onClose={() => setModal(null)}
          onSaved={(message) => {
            setModal(null);
            setStatusFilter('active');
            announce(message);
          }}
        />
      )}
      {modal?.kind === 'edit' && modal.habit && (
        <HabitModal
          habit={modal.habit}
          todayK={todayK}
          onClose={() => setModal(null)}
          onSaved={(message) => {
            setModal(null);
            announce(message);
          }}
        />
      )}
      {modal?.kind === 'templates' && (
        <TemplateModal
          todayK={todayK}
          onClose={() => setModal(null)}
          onApplied={(message) => {
            setStatusFilter('active');
            announce(message, 4200);
          }}
        />
      )}

      {detailId && state.habits.some((h) => h.id === detailId) && (
        <HabitDetailModal
          habitId={detailId}
          todayK={todayK}
          onClose={() => setDetailId(null)}
          onEdit={(habit) => {
            setDetailId(null);
            setModal({ kind: 'edit', habit });
          }}
          onMessage={(message) => announce(message)}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

function announceDone(
  announce: (message: string, ms?: number) => void,
  habit: Habit,
  stats: { current: number; longest: number },
  wasDone: boolean,
) {
  const nextStreak = wasDone ? stats.current : stats.current + 1;
  const streakPart = wasDone ? '' : ` Streak ${nextStreak} ${nextStreak === 1 ? 'day' : 'days'}.`;
  const milestone = !wasDone && MILESTONES.includes(nextStreak) ? ` A ${nextStreak}-day milestone. Well done.` : '';
  const best = !wasDone && nextStreak > stats.longest && nextStreak >= 3 ? ' That is your personal best.' : '';
  announce(`Done: ${habit.name}.${streakPart}${milestone}${best}`, 4200);
}

function habitTodayMeta(h: Habit, entry?: { value: number; skipped?: boolean }): string {
  const type = habitType(h);
  const unit = habitUnit(h);
  const target = habitTarget(h);
  if (entry?.skipped) return 'Rest day';
  if (type === 'binary') return h.detail || 'Yes or no';
  if (type === 'rating') return entry && entry.value > 0 ? `Rated ${entry.value} of 5` : 'Rate 1 to 5';
  if (entry && entry.value > 0) {
    return meetsMinimum(h, entry)
      ? `${entry.value} of ${target} ${unit}`.trim()
      : `${entry.value} of ${target} ${unit} · minimum ${Math.min(h.minTarget ?? target, target)}`.trim();
  }
  return `${target} ${unit}${h.minTarget ? ` · min ${h.minTarget}` : ''}`.trim();
}

function habitTargetLabel(h: Habit): string {
  const type = habitType(h);
  if (type === 'binary') return 'Yes or no';
  if (type === 'rating') return 'Rate 1–5';
  const target = habitTarget(h);
  const unit = habitUnit(h);
  return `${target} ${unit}${h.minTarget ? ` · min ${h.minTarget}` : ''}`.trim();
}

function heatStateText(state: HabitHeatCell['state']): string {
  switch (state) {
    case 'done':
      return 'Done';
    case 'minimum':
      return 'Minimum met';
    case 'part':
      return 'In progress';
    case 'skipped':
      return 'Rest day';
    case 'missed':
      return 'Missed';
    case 'open':
      return 'Still open today';
    case 'future':
      return 'Upcoming';
    default:
      return 'Not planned';
  }
}

function barSummary(name: string, points: PeriodPoint[]): string {
  return `${name}: ${points.map((p) => `${p.label} ${p.scheduled > 0 ? `${p.rate}%` : 'no data'}`).join(', ')}`;
}

function weekdayAria(points: { label: string; rate: number; scheduled: number }[]): string {
  return `Completion by weekday: ${points.map((p) => `${p.label} ${p.scheduled > 0 ? `${p.rate}%` : 'no data'}`).join(', ')}`;
}

/* ------------------------------------------------------------------ */
/* Quick check-in controls on each habit card                          */
/* ------------------------------------------------------------------ */

function QuickCheckin({
  habit,
  todayK,
  announce,
}: {
  habit: Habit;
  todayK: string;
  announce: (message: string, ms?: number) => void;
}) {
  const { state, update } = usePlanner();
  const entry = entryOf(state.habitLog, habit.id, todayK);
  const kept = meetsMinimum(habit, entry);
  const done = isComplete(habit, entry);
  const rest = Boolean(entry?.skipped);
  const type = habitType(habit);
  const target = habitTarget(habit);
  const unit = habitUnit(habit);
  const value = entry && !rest ? entry.value : 0;
  const due = isScheduledOn(habit, todayK);
  const stats = habitStats(habit, state.habitLog, todayK);

  if (habit.archived) return <p className="hb-due-note">Archived. Restore it from Details to track it again.</p>;
  if (!due) {
    return (
      <p className="hb-due-note">
        {habit.pausedUntil && habit.pausedUntil >= todayK
          ? 'Paused right now. Rest days are not misses.'
          : 'Not due today. Rest days are not misses.'}
      </p>
    );
  }

  const apply = (next: number, skipped = false) =>
    update((s) => ({ ...s, habitLog: setLogValue(s.habitLog, habit.id, todayK, next, skipped) }));

  const markDone = () => {
    apply(type === 'binary' || type === 'rating' ? 1 : target);
    announceDone(announce, habit, stats, kept);
  };

  const announceMinimum = () => {
    const nextStreak = kept ? stats.current : stats.current + 1;
    const streakPart = kept ? '' : ` Streak ${nextStreak} ${nextStreak === 1 ? 'day' : 'days'}.`;
    announce(`Minimum met: ${habit.name}.${streakPart} Full target is ${target} ${unit}.`.trim(), 3800);
  };

  const clearToday = () => {
    apply(0);
    announce(`Cleared today’s tick for ${habit.name}.`);
  };

  const toggleRest = () => {
    if (rest) {
      apply(0);
      announce(`Rest day removed for ${habit.name}.`);
    } else {
      apply(0, true);
      announce(`Rest day set for ${habit.name}. It will not count as a miss.`);
    }
  };

  const restButton = (
    <button
      type="button"
      className={`hb-rest-btn ${rest ? 'on' : ''}`}
      aria-pressed={rest}
      onClick={toggleRest}
      title="Rest day: not counted as missed"
    >
      <Icon name="moon" size={13} /> {rest ? 'Rest day' : 'Rest'}
    </button>
  );

  if (type === 'binary') {
    return (
      <div className="hb-quick">
        <button
          type="button"
          className={`hb-done-btn ${done ? 'on' : ''}`}
          aria-pressed={done}
          onClick={() => (done ? clearToday() : markDone())}
        >
          <Icon name="check" size={14} /> {done ? 'Done today' : 'Mark done'}
        </button>
        {restButton}
      </div>
    );
  }

  if (type === 'rating') {
    return (
      <div className="hb-quick">
        <div className="hb-rate" role="group" aria-label={`Rate ${habit.name} from 1 to 5`}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              className={`hb-rate-dot ${value === n ? 'on' : ''}`}
              aria-pressed={value === n}
              aria-label={`${n} of 5`}
              onClick={() => {
                if (value === n) {
                  apply(0);
                  announce(`Cleared today’s rating for ${habit.name}.`);
                } else {
                  apply(n);
                  announceDone(announce, habit, stats, done || value > 0);
                }
              }}
            >
              {n}
            </button>
          ))}
        </div>
        {restButton}
      </div>
    );
  }

  const step = type === 'duration' ? (target >= 60 ? 10 : 5) : target >= 50 ? 5 : target >= 10 ? 2 : 1;
  const maxValue = Math.max(target * 3, target + step);
  const setAmount = (next: number) => {
    const v = clamp(next, 0, maxValue);
    const probe = { value: v };
    apply(v);
    if (v <= 0) announce(`Cleared today’s progress for ${habit.name}.`);
    else if (isComplete(habit, probe)) announceDone(announce, habit, stats, kept);
    else if (meetsMinimum(habit, probe)) announceMinimum();
    else announce(`${habit.name}: ${v} of ${target} ${unit}.`.trim(), 2200);
  };

  return (
    <div className="hb-quick hb-quick-num">
      <div className="hb-stepper">
        <button
          type="button"
          className="round-btn tiny"
          onClick={() => setAmount(value - step)}
          disabled={value <= 0}
          aria-label={`Reduce ${habit.name} by ${step} ${unit}`}
        >
          −
        </button>
        <span className="hb-stepper-val">
          <b>{value}</b> / {target} {unit}
        </span>
        <button
          type="button"
          className="round-btn tiny"
          onClick={() => setAmount(value + step)}
          aria-label={`Add ${step} ${unit} to ${habit.name}`}
        >
          +
        </button>
      </div>
      <button
        type="button"
        className={`hb-done-btn ${done ? 'on' : kept ? 'min' : ''}`}
        aria-pressed={done}
        onClick={() => (done ? clearToday() : markDone())}
      >
        <Icon name="check" size={14} /> {done ? 'Done today' : kept ? `Finish: ${target} ${unit}`.trim() : 'Mark done'}
      </button>
      {restButton}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Charts                                                              */
/* ------------------------------------------------------------------ */

function TrendChart({ points }: { points: PeriodPoint[] }) {
  const W = 320;
  const H = 150;
  const padL = 26;
  const padR = 14;
  const padT = 14;
  const padB = 28;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const px = (i: number) => padL + (points.length <= 1 ? innerW / 2 : (i * innerW) / (points.length - 1));
  const py = (rate: number) => padT + (1 - rate / 100) * innerH;
  // Months without any due days have no rate to show. Leave them out of the line.
  const active = points.map((p, i) => ({ p, i })).filter((x) => x.p.scheduled > 0);
  const path = active.map((x, k) => `${k === 0 ? 'M' : 'L'}${px(x.i).toFixed(1)},${py(x.p.rate).toFixed(1)}`).join(' ');
  const area =
    active.length > 0
      ? `${path} L${px(active[active.length - 1].i).toFixed(1)},${(padT + innerH).toFixed(1)} L${px(active[0].i).toFixed(1)},${(padT + innerH).toFixed(1)} Z`
      : '';

  return (
    <svg
      className="hb-trend"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={barSummary('Monthly consistency', points)}
    >
      {[0, 50, 100].map((g) => (
        <g key={g}>
          <line x1={padL} x2={W - padR} y1={py(g)} y2={py(g)} className="hb-trend-grid" />
          <text x={padL - 6} y={py(g) + 3} textAnchor="end" className="hb-trend-axis">
            {g}
          </text>
        </g>
      ))}
      {area && <path d={area} className="hb-trend-area" />}
      {path && <path d={path} className="hb-trend-line" />}
      {points.map((p, i) => (
        <text key={`l-${p.startKey}`} x={px(i)} y={H - 9} textAnchor="middle" className="hb-trend-label">
          {p.label}
        </text>
      ))}
      {active.map(({ p, i }) => (
        <g key={p.startKey}>
          <circle
            cx={px(i)}
            cy={py(p.rate)}
            r={p.isCurrent ? 4.2 : 3}
            className={`hb-trend-dot ${p.isCurrent ? 'current' : ''}`}
          />
          <title>{`${p.fullLabel}: ${p.rate}% (${p.done} of ${p.scheduled})`}</title>
        </g>
      ))}
    </svg>
  );
}

function ComparisonList({
  title,
  items,
  mode,
  tone,
  onOpen,
  empty = 'Not enough history yet.',
}: {
  title: string;
  items: HabitInsight[];
  mode: 'rate' | 'delta';
  tone: 'good' | 'soft';
  onOpen: (id: string) => void;
  empty?: string;
}) {
  return (
    <div className="hb-compare-col">
      <p className="mini-label">{title}</p>
      {items.length === 0 ? (
        <p className="empty-note">{empty}</p>
      ) : (
        <ul>
          {items.map((i) => (
            <li key={i.habit.id}>
              <button type="button" onClick={() => onOpen(i.habit.id)} title={`Open ${i.habit.name}`}>
                <span className="hb-compare-name">{i.habit.name}</span>
                <span className={`hb-compare-val ${tone}`}>
                  {mode === 'rate' ? `${i.stats.consistency}%` : `${i.delta > 0 ? '+' : ''}${i.delta} pts`}
                </span>
                <span className="hb-compare-track" aria-hidden="true">
                  <i
                    style={{
                      width: `${mode === 'rate' ? i.stats.consistency : Math.min(100, Math.abs(i.delta) * 2)}%`,
                    }}
                  />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

