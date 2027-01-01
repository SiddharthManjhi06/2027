import { useMemo, useState } from 'react';
import { Ring } from '../components/Ring';
import { Icon } from '../icons';
import { usePlanner } from '../store';
import type { PageKey, YearReflection } from '../types';
import { fmtMinutes, MONTHS, pad2, parseDayKey } from '../utils';
import { goalPercent } from '../goalLogic';
import { lifeTimeline, timelineMeta } from '../planLogic';
import {
  aggregateHeatmap,
  habitInsights,
  habitRangeStats,
  longDate,
  monthlySeries,
  rangeSummary,
  todayKey,
} from '../habitLogic';

const EMPTY_REFLECTION: YearReflection = { achievements: '', lesson: '', highlight: '', nextYear: '' };

const REFLECTION_FIELDS: { key: keyof YearReflection; label: string; placeholder: string }[] = [
  { key: 'achievements', label: 'Biggest achievements', placeholder: 'What are you proud of this year?' },
  { key: 'highlight', label: 'A moment to remember', placeholder: 'A day, a person, a small win…' },
  { key: 'lesson', label: 'Lessons learned', placeholder: 'What did this year teach you?' },
  { key: 'nextYear', label: 'A note to next year', placeholder: 'One thing to carry forward…' },
];

interface YearPageProps {
  onNavigate?: (page: PageKey) => void;
}

export function YearPage({ onNavigate }: YearPageProps) {
  const { state, update } = usePlanner();
  const todayK = todayKey();
  const thisYear = parseDayKey(todayK).getFullYear();

  const yearOptions = useMemo(() => {
    const set = new Set<number>([2025, thisYear - 1, thisYear, 2027, 2028]);
    for (const key of Object.keys(state.habitLog)) set.add(Number(key.slice(0, 4)));
    for (const key of Object.keys(state.focusLog)) set.add(Number(key.slice(0, 4)));
    return [...set].filter((y) => Number.isFinite(y) && y >= 2020 && y <= 2035).sort((a, b) => a - b);
  }, [state.habitLog, state.focusLog, thisYear]);

  const [year, setYear] = useState<number>(() => {
    const hasThisYear = Object.keys(state.habitLog).some((k) => k.startsWith(`${thisYear}-`));
    return hasThisYear || thisYear >= 2027 ? thisYear : 2027;
  });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const startKey = `${year}-01-01`;
  const endKey = `${year}-12-31`;
  const yearStarted = startKey <= todayK;
  const yearEnd = endKey < todayK ? endKey : todayK;
  const log = state.habitLog;

  const habitsInYear = useMemo(
    () =>
      state.habits.filter((h) => {
        const s = h.startDate ?? startKey;
        if (s > endKey) return false;
        if (h.endDate && h.endDate < startKey) return false;
        if (!h.archived) return true;
        return Object.keys(log).some((k) => k >= startKey && k <= endKey && log[k]?.[h.id]);
      }),
    [state.habits, log, startKey, endKey],
  );

  const summary = useMemo(
    () => rangeSummary(habitsInYear, log, startKey, yearEnd, todayK),
    [habitsInYear, log, startKey, yearEnd, todayK],
  );
  const months = useMemo(
    () => monthlySeries(habitsInYear, log, todayK, 12, year),
    [habitsInYear, log, todayK, year],
  );
  const columns = useMemo(
    () => aggregateHeatmap(habitsInYear, log, startKey, endKey, todayK),
    [habitsInYear, log, startKey, endKey, todayK],
  );
  const insights = useMemo(() => habitInsights(habitsInYear, log, todayK), [habitsInYear, log, todayK]);

  const activeCount = habitsInYear.filter((h) => !h.archived).length;
  // A year that has not started yet has no records, so it shows no streak.
  const hasYearData = yearStarted && summary.scheduled > 0;
  const personalBest = hasYearData ? Math.max(0, ...insights.map((i) => i.stats.longest)) : 0;
  const bestStreakHabit = insights.find((i) => i.stats.longest === personalBest && personalBest > 0)?.habit.name ?? '';

  const quarters = [0, 1, 2, 3].map((q) => {
    const qs = `${year}-${pad2(q * 3 + 1)}-01`;
    const qe = `${year}-${pad2(q * 3 + 3)}-${pad2(new Date(year, q * 3 + 3, 0).getDate())}`;
    const s = rangeSummary(habitsInYear, log, qs, qe, todayK);
    return { q, label: `Q${q + 1}`, rate: s.consistency, scheduled: s.scheduled, elapsed: qs <= todayK };
  });

  const focusMinutes = Object.entries(state.focusLog)
    .filter(([key]) => key.startsWith(`${year}-`))
    .reduce((n, [, day]) => n + day.minutes, 0);
  const focusSessions = Object.entries(state.focusLog)
    .filter(([key]) => key.startsWith(`${year}-`))
    .reduce((n, [, day]) => n + day.sessions, 0);

  const isPlanYear = year === 2027;
  const goals = state.goals.filter((g) => !g.archived);
  const goalsDone = goals.filter((g) => goalPercent(g, state.habits, state.habitLog, todayK) >= 100).length;
  const journalEntriesYear = state.journal.filter((e) => e.date.startsWith(`${year}-`)).length;
  const routineRunsYear = Object.entries(state.routineLog)
    .filter(([key]) => key.startsWith(`${year}-`))
    .reduce((n, [, day]) => n + Object.values(day).filter((run) => run.completedAt).length, 0);
  const milestonesDone = goals.reduce((n, g) => n + g.milestones.filter((m) => m.done).length, 0);
  const milestonesAll = goals.reduce((n, g) => n + g.milestones.length, 0);

  const yearHabitRates = habitsInYear
    .map((h) => ({ habit: h, stats: habitRangeStats(h, log, startKey, yearEnd, todayK) }))
    .filter((x) => x.stats.scheduled >= 5)
    .sort((a, b) => b.stats.consistency - a.stats.consistency);
  const mostConsistent = yearHabitRates[0] ?? null;
  const bestMonthPoint =
    [...months].filter((m) => m.scheduled >= 5).sort((a, b) => b.rate - a.rate || b.done - a.done)[0] ?? null;

  const monthMarks = columns.map((col, i) => {
    const firstIn = col.find((c) => c.inRange) ?? col[0];
    const m = Number(firstIn.key.slice(5, 7));
    const prev = i > 0 ? (columns[i - 1].find((c) => c.inRange) ?? columns[i - 1][0]) : null;
    const prevM = prev ? Number(prev.key.slice(5, 7)) : null;
    return prevM === m ? '' : MONTHS[m - 1].slice(0, 3);
  });

  const sel = selectedDay && selectedDay.startsWith(`${year}-`) ? selectedDay : null;
  const selCell = sel ? columns.flat().find((c) => c.key === sel) ?? null : null;

  const timelineEvents = useMemo(
    () => lifeTimeline(state, todayK).filter((e) => e.date.startsWith(`${year}-`)).slice(0, 80),
    [state, todayK, year],
  );

  const reflection = state.reflections[String(year)] ?? EMPTY_REFLECTION;
  const setReflection = (field: keyof YearReflection, value: string) =>
    update((s) => ({
      ...s,
      reflections: {
        ...s.reflections,
        [String(year)]: { ...(s.reflections[String(year)] ?? EMPTY_REFLECTION), [field]: value },
      },
    }));

  const options = yearOptions.includes(year) ? yearOptions : [year, ...yearOptions].sort((a, b) => a - b);

  let headline: string;
  if (!yearStarted) headline = 'This year has not started yet.';
  else if (summary.scheduled === 0) headline = 'No habit records for this year yet.';
  else if (summary.consistency >= 85) headline = 'A steady year. The small things held.';
  else if (summary.consistency >= 60) headline = 'A strong rhythm, with room to breathe.';
  else if (summary.done > 0) headline = 'Every check-in counts. Keep the next step small.';
  else headline = 'No check-ins yet this year. Today is a good day to begin.';

  return (
    <div className="page year-page">
      <header className="page-head">
        <div>
          <p className="page-eyebrow">
            <span className="eyebrow-rule" aria-hidden="true" /> Insights · Year in review
          </p>
          <h1>
            Your {year}, on <em>one page.</em>
          </h1>
          <p className="page-sub">
            Real numbers from your habits, goals and focus sessions. Look back often. It is proof of slow
            progress.
          </p>
        </div>
        <div className="page-head-actions yr-noprint">
          <div className="yr-switch" role="group" aria-label="Choose a year">
            <button type="button" className="round-btn" onClick={() => setYear(year - 1)} aria-label="Previous year">
              <Icon name="chevron" size={15} style={{ transform: 'rotate(180deg)' }} />
            </button>
            <select
              className="select yr-year-select"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              aria-label="Year"
            >
              {options.map((y) => (
                <option key={y} value={y}>
                  {y}
                  {y === 2027 ? ' · plan year' : ''}
                </option>
              ))}
            </select>
            <button type="button" className="round-btn" onClick={() => setYear(year + 1)} aria-label="Next year">
              <Icon name="chevron" size={15} />
            </button>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => window.print()}>
            <Icon name="print" size={15} /> Print report
          </button>
        </div>
      </header>

      {!yearStarted && (
        <p className="inline-hint yr-hint" role="status">
          {year} has not started yet. This page will fill in as you check in habits and finish goals.
        </p>
      )}

      <div className="yr-top">
        <section className="card yr-overview">
          <p className="eyebrow">Year overview · {year}</p>
          <div className="yr-overview-main">
            <Ring value={summary.consistency} size={132} stroke={6} color="var(--accent)" className="ring-lg">
              <span>
                {summary.consistency}
                <small>%</small>
              </span>
            </Ring>
            <div className="yr-overview-text">
              <h2 className="year-summary">{headline}</h2>
              <p className="card-sub">
                {summary.done} of {summary.scheduled} due habit-days done
                {yearStarted ? ` · ${summary.perfectDays} perfect ${summary.perfectDays === 1 ? 'day' : 'days'}` : ''}
              </p>
            </div>
          </div>
          <dl className="yr-stats">
            <div>
              <dt>Check-ins</dt>
              <dd>{summary.done}</dd>
            </div>
            <div>
              <dt>Full targets</dt>
              <dd>{summary.full}</dd>
            </div>
            <div>
              <dt>Active habits</dt>
              <dd>{activeCount}</dd>
            </div>
            <div>
              <dt>Best streak</dt>
              <dd>
                {personalBest}
                <span> days</span>
              </dd>
            </div>
            <div>
              <dt>Focus time</dt>
              <dd>{focusMinutes > 0 ? fmtMinutes(focusMinutes) : '–'}</dd>
            </div>
            <div>
              <dt>Goals done</dt>
              <dd>{isPlanYear ? `${goalsDone} of ${goals.length}` : '–'}</dd>
            </div>
          </dl>
        </section>

        <section className="card yr-heat-card">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">Activity</p>
              <h2 className="card-title small">{year} at a glance</h2>
              <p className="card-sub">Each square is one day. Darker means more of the day’s habits were done.</p>
            </div>
            <span className="soft-pill">{summary.done} check-ins</span>
          </header>

          <div className="yr-heat-wrap">
            <div className="yr-heat-days" aria-hidden="true">
              {['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].map((d, i) => (
                <span key={i}>{d}</span>
              ))}
            </div>
            <div className="yr-heat-scroll">
              <div className="yr-heat-months" aria-hidden="true">
                {monthMarks.map((m, i) => (
                  <span key={i}>{m}</span>
                ))}
              </div>
              <div
                className="yr-heat"
                role="img"
                aria-label={`Activity heatmap for ${year}: ${summary.done} done habit-days out of ${summary.scheduled} due`}
              >
                {columns.map((col) =>
                  col.map((cell) =>
                    cell.inRange ? (
                      <button
                        key={cell.key}
                        type="button"
                        className={`hb-cell yr-cell l${cell.level} ${cell.future ? 'future' : ''} ${sel === cell.key ? 'sel' : ''}`}
                        onClick={() => setSelectedDay(cell.key)}
                        title={`${longDate(cell.key)}: ${
                          cell.future
                            ? 'still ahead'
                            : cell.scheduled > 0
                              ? `${cell.done} of ${cell.scheduled} habits done`
                              : 'nothing due'
                        }`}
                        aria-label={`${longDate(cell.key)}: ${
                          cell.future
                            ? 'still ahead'
                            : cell.scheduled > 0
                              ? `${cell.done} of ${cell.scheduled} habits done`
                              : 'nothing due'
                        }`}
                      />
                    ) : (
                      <span key={cell.key} className="hb-cell yr-cell outside" aria-hidden="true" />
                    ),
                  ),
                )}
              </div>
            </div>
          </div>

          <div className="yr-heat-foot">
            <div className="yr-legend" aria-hidden="true">
              <span>Less</span>
              <i className="hb-cell yr-cell l0" />
              <i className="hb-cell yr-cell l1" />
              <i className="hb-cell yr-cell l2" />
              <i className="hb-cell yr-cell l3" />
              <i className="hb-cell yr-cell l4" />
              <span>More</span>
            </div>
            <p className="yr-heat-detail" role="status">
              {selCell ? (
                <>
                  <b>{longDate(selCell.key)}</b> ·{' '}
                  {selCell.future
                    ? 'Still ahead'
                    : selCell.scheduled > 0
                      ? `${selCell.done} of ${selCell.scheduled} habits done (${Math.round((selCell.done / selCell.scheduled) * 100)}%)`
                      : 'No habits were due'}
                </>
              ) : (
                'Tap a square to see that day.'
              )}
            </p>
          </div>
        </section>
      </div>

      <div className="yr-mid">
        <section className="card yr-months-card">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">Month by month</p>
              <h2 className="card-title small">Consistency through the year</h2>
              <p className="card-sub">Share of due habit-days done each month. Future months stay empty.</p>
            </div>
            <span className="soft-pill">{year}</span>
          </header>

          <div className="yr-months" role="img" aria-label={`Monthly consistency for ${year}: ${months.map((m) => `${m.label} ${m.scheduled > 0 ? `${m.rate}%` : 'no data'}`).join(', ')}`}>
            {months.map((m) => (
              <div
                key={m.startKey}
                className={`yr-mcol ${m.isCurrent ? 'current' : ''} ${m.scheduled === 0 ? 'empty' : ''}`}
                title={`${m.fullLabel}: ${m.scheduled > 0 ? `${m.rate}% (${m.done} of ${m.scheduled})` : 'no due days'}`}
              >
                <span className="yr-mval">{m.scheduled > 0 ? `${m.rate}%` : '–'}</span>
                <div className="yr-mtrack">
                  <i style={{ height: `${m.scheduled > 0 ? Math.max(4, m.rate) : 0}%` }} />
                </div>
                <span className="yr-mlabel">{m.label.slice(0, 1)}</span>
              </div>
            ))}
          </div>

          <div className="yr-quarters">
            {quarters.map((q) => (
              <div key={q.label} className="yr-quarter">
                <span className="hb-stat-label">{q.label}</span>
                <b>{q.elapsed && q.scheduled > 0 ? `${q.rate}%` : '–'}</b>
              </div>
            ))}
          </div>
        </section>

        <section className="card yr-goals-card">
          <header className="card-head compact">
            <div>
              <p className="eyebrow">Goals</p>
              <h2 className="card-title small">{isPlanYear ? '2027 goals at a glance' : 'Goals are set for 2027'}</h2>
              <p className="card-sub">
                {isPlanYear
                  ? `${goalsDone} of ${goals.length} goals complete · ${milestonesDone} of ${milestonesAll} steps done`
                  : `Your goals live in the 2027 plan. ${goalsDone} of ${goals.length} are complete so far.`}
              </p>
            </div>
            {!isPlanYear && onNavigate && (
              <button type="button" className="btn btn-ghost" onClick={() => onNavigate('goals')}>
                Open goals <Icon name="arrow" size={13} />
              </button>
            )}
          </header>

          {isPlanYear && goals.length > 0 ? (
            <ul className="yr-goal-list">
              {goals.map((g) => {
                const pct = goalPercent(g, state.habits, state.habitLog, todayK);
                const complete = pct >= 100;
                const started = pct > 0;
                return (
                  <li key={g.id}>
                    <div className="yr-goal-line">
                      <span className="yr-goal-name">{g.title}</span>
                      <span className={`yr-goal-status ${complete ? 'done' : started ? 'progress' : ''}`}>
                        {complete ? 'Complete' : started ? `${pct}%` : 'Not started'}
                      </span>
                    </div>
                    <div className="hb-progress" aria-hidden="true">
                      <i style={{ width: `${pct}%` }} />
                    </div>
                    <span className="yr-goal-meta">
                      {g.milestones.filter((m) => m.done).length} of {g.milestones.length} steps · {g.deadline ? `due ${g.deadline}` : `by ${MONTHS[g.month]} 2027`}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="empty-note">
              {isPlanYear
                ? 'No goals yet. Add one on the Goals page to see it here.'
                : 'Switch to 2027 to see goal progress for the plan year.'}
            </p>
          )}
        </section>
      </div>

      <section className="card yr-highlights yr-noprint">
        <header className="card-head compact">
          <div>
            <p className="eyebrow">Highlights</p>
            <h2 className="card-title small">What the year shows</h2>
          </div>
        </header>
        <div className="yr-highlight-grid">
          <div>
            <span className="hb-stat-label">Most consistent habit</span>
            <b>{mostConsistent ? mostConsistent.habit.name : '–'}</b>
            <p>{mostConsistent ? `${mostConsistent.stats.consistency}% · ${mostConsistent.stats.done} of ${mostConsistent.stats.scheduled} due days` : 'Needs at least five due days.'}</p>
          </div>
          <div>
            <span className="hb-stat-label">Best month</span>
            <b>{bestMonthPoint ? bestMonthPoint.fullLabel : '–'}</b>
            <p>{bestMonthPoint ? `${bestMonthPoint.rate}% · ${bestMonthPoint.done} of ${bestMonthPoint.scheduled} due days` : 'Needs at least five due days.'}</p>
          </div>
          <div>
            <span className="hb-stat-label">Personal best streak</span>
            <b>{personalBest > 0 ? `${personalBest} ${personalBest === 1 ? 'day' : 'days'}` : '–'}</b>
            <p>{bestStreakHabit ? `Set with ${bestStreakHabit}.` : 'Complete a habit to begin.'}</p>
          </div>
          <div>
            <span className="hb-stat-label">Focus</span>
            <b>{focusMinutes > 0 ? fmtMinutes(focusMinutes) : '–'}</b>
            <p>{focusSessions > 0 ? `${focusSessions} focus ${focusSessions === 1 ? 'session' : 'sessions'} recorded in ${year}.` : 'No focus sessions recorded this year.'}</p>
          </div>
        </div>
      </section>

      <section className="card v4-timeline-card yr-noprint" aria-label={`Life timeline for ${year}`}>
        <header className="card-head compact">
          <div>
            <p className="eyebrow">Life timeline · {year}</p>
            <h2 className="card-title small">How the year unfolded</h2>
            <p className="card-sub">Built only from dated records: goal milestones, journal entries, letters, experiments, habits and achievements. Nothing is invented.</p>
          </div>
          <span className="soft-pill">{timelineEvents.length} {timelineEvents.length === 1 ? 'event' : 'events'}</span>
        </header>
        {timelineEvents.length === 0 ? (
          <p className="empty-note">No dated events for {year} yet. Finish a goal step, write a journal entry or seal a letter to see the timeline grow.</p>
        ) : (
          <ol className="v4-timeline">
            {timelineEvents.map((e) => {
              const meta = timelineMeta(e.type);
              return (
                <li key={e.id} className={`v4-timeline-item ${e.type}`}>
                  <span className="v4-timeline-dot" style={{ background: meta.color }} aria-hidden="true" />
                  <time>{e.date}</time>
                  <span className="v4-timeline-kind" style={{ color: meta.color }}>{meta.label}</span>
                  <div>
                    <strong>{e.title}</strong>
                    {e.detail && <em>{e.detail}</em>}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section className="card yr-reflect-card yr-noprint">
        <header className="card-head compact">
          <div>
            <p className="eyebrow">Reflections · {year}</p>
            <h2 className="card-title small">In your own words</h2>
            <p className="card-sub">Written by you, saved in this browser. Nothing here is generated.</p>
          </div>
        </header>
        <div className="yr-reflect-grid">
          {REFLECTION_FIELDS.map((f) => (
            <div key={f.key} className="field">
              <label htmlFor={`yr-ref-${f.key}`}>{f.label}</label>
              <textarea
                id={`yr-ref-${f.key}`}
                className="textarea"
                rows={3}
                value={reflection[f.key]}
                onChange={(e) => setReflection(f.key, e.target.value)}
                placeholder={f.placeholder}
                maxLength={600}
              />
            </div>
          ))}
        </div>
        <p className="note-saved">
          <span aria-hidden="true" /> Saved on this device
        </p>
      </section>

      <section className="card yr-report" id="year-report" aria-label={`Annual report for ${year}`}>
        <header className="yr-report-head">
          <div>
            <p className="eyebrow">Northlight · Annual report</p>
            <h2 className="year-summary">{year} in review</h2>
            <p className="card-sub">Generated from this device’s planner data on {longDate(todayK)}.</p>
          </div>
          <button type="button" className="btn btn-primary yr-noprint" onClick={() => window.print()}>
            <Icon name="print" size={15} /> Print or save as PDF
          </button>
        </header>

        <div className="yr-report-grid">
          <div>
            <span className="hb-stat-label">Overall consistency</span>
            <b>{summary.consistency}%</b>
          </div>
          <div>
            <span className="hb-stat-label">Habit check-ins</span>
            <b>{summary.done}</b>
          </div>
          <div>
            <span className="hb-stat-label">Full targets</span>
            <b>{summary.full}</b>
          </div>
          <div>
            <span className="hb-stat-label">Perfect days</span>
            <b>{summary.perfectDays}</b>
          </div>
          <div>
            <span className="hb-stat-label">Active habits</span>
            <b>{activeCount}</b>
          </div>
          <div>
            <span className="hb-stat-label">Best streak</span>
            <b>{personalBest} days</b>
          </div>
          <div>
            <span className="hb-stat-label">Focus time</span>
            <b>{focusMinutes > 0 ? fmtMinutes(focusMinutes) : '–'}</b>
          </div>
          <div>
            <span className="hb-stat-label">Goals completed</span>
            <b>{isPlanYear ? `${goalsDone} of ${goals.length}` : '–'}</b>
          </div>
          <div>
            <span className="hb-stat-label">Journal entries</span>
            <b>{journalEntriesYear}</b>
          </div>
          <div>
            <span className="hb-stat-label">Routines completed</span>
            <b>{routineRunsYear}</b>
          </div>
        </div>

        <p className="yr-report-line">
          <b>Most consistent habit:</b>{' '}
          {mostConsistent ? `${mostConsistent.habit.name} (${mostConsistent.stats.consistency}%)` : 'not enough data yet'} ·{' '}
          <b>Best month:</b> {bestMonthPoint ? `${bestMonthPoint.fullLabel} (${bestMonthPoint.rate}%)` : 'not enough data yet'} ·{' '}
          <b>Milestones:</b> {isPlanYear ? `${milestonesDone} of ${milestonesAll} steps done` : `planned for ${state.settings.planYear ?? 2027}`}
        </p>

        {(reflection.achievements || reflection.lesson || reflection.highlight || reflection.nextYear) && (
          <div className="yr-report-reflections">
            {REFLECTION_FIELDS.filter((f) => reflection[f.key].trim()).map((f) => (
              <div key={f.key}>
                <span className="hb-stat-label">{f.label}</span>
                <p>{reflection[f.key]}</p>
              </div>
            ))}
          </div>
        )}

        <p className="yr-report-note">
          Northlight keeps your data in this browser only. Nothing is sent to a server. Statistics use
          recorded check-ins: a day counts as done when a habit reached its target or its minimum version.
        </p>
      </section>
    </div>
  );
}
