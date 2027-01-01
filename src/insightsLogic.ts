import type { PlannerState } from './types';
import {
  addDaysKey,
  aggregateHeatmap,
  categoryBreakdown,
  diffDays,
  entryOf,
  habitCategoryColor,
  habitInsights,
  habitRangeStats,
  habitStats,
  isScheduledOn,
  isSkipped,
  meetsMinimum,
  monthShort,
  rangeSummary,
  scheduledToday,
  weekdayStats,
} from './habitLogic';
import { focusRangeTotals, focusDailySeries, focusWeeklySeries, focusFor, type FocusPoint } from './focusLogic';
import { goalPercent, goalDeadlineKey, closingGoals, averageGoalPercent } from './goalLogic';
import { journalDaySummaries, journalDaysInRange, journalDaysInRange as _journalDays, journalTemplate } from './journalLogic';
import { runOf, routineProgress, routinesOn, isRoutineOn } from './routineLogic';
import { parseDayKey } from './utils';

/* ------------------------------------------------------------------ */
/* Periods                                                             */
/* ------------------------------------------------------------------ */

export type PeriodKey = '7' | '30' | '90' | '180' | '365' | 'custom';

export const PERIOD_OPTIONS: { key: PeriodKey; label: string }[] = [
  { key: '7', label: '7 days' },
  { key: '30', label: '30 days' },
  { key: '90', label: '90 days' },
  { key: '180', label: '6 months' },
  { key: '365', label: '12 months' },
  { key: 'custom', label: 'Custom' },
];

export interface Period {
  key: PeriodKey;
  startKey: string;
  endKey: string;
  prevStartKey: string;
  prevEndKey: string;
  days: number;
  label: string;
}

function fmtRange(startKey: string, endKey: string): string {
  const a = parseDayKey(startKey);
  const b = parseDayKey(endKey);
  const am = monthShort(startKey);
  const bm = monthShort(endKey);
  if (a.getFullYear() === b.getFullYear()) {
    if (startKey === endKey) return `${a.getDate()} ${am} ${a.getFullYear()}`;
    return `${a.getDate()} ${am} – ${b.getDate()} ${bm} ${b.getFullYear()}`;
  }
  return `${a.getDate()} ${am} ${a.getFullYear()} – ${b.getDate()} ${bm} ${b.getFullYear()}`;
}

/**
 * Resolves a period ending today (presets) or a custom range (end is clamped to today).
 * The previous period has the same number of days and ends the day before the range starts.
 */
export function resolvePeriod(key: PeriodKey, today: string, customStart?: string, customEnd?: string): Period {
  let endKey = today;
  let days = 30;
  if (key === 'custom') {
    const valid = /^\d{4}-\d{2}-\d{2}$/;
    endKey = customEnd && valid.test(customEnd) && customEnd <= today ? customEnd : today;
    const start = customStart && valid.test(customStart) && customStart <= endKey ? customStart : addDaysKey(endKey, -29);
    days = Math.max(1, diffDays(start, endKey) + 1);
    const startKey = start;
    return {
      key,
      startKey,
      endKey,
      prevEndKey: addDaysKey(startKey, -1),
      prevStartKey: addDaysKey(startKey, -days),
      days,
      label: fmtRange(startKey, endKey),
    };
  }
  days = Number(key);
  const startKey = addDaysKey(endKey, -(days - 1));
  return {
    key,
    startKey,
    endKey,
    prevStartKey: addDaysKey(startKey, -days),
    prevEndKey: addDaysKey(startKey, -1),
    days,
    label: fmtRange(startKey, endKey),
  };
}

/* ------------------------------------------------------------------ */
/* Overview                                                            */
/* ------------------------------------------------------------------ */

export interface OverviewStats {
  habitScheduled: number;
  habitDone: number;
  habitFull: number;
  habitRate: number;
  prevHabitRate: number | null;
  perfectDays: number;
  focusMinutes: number;
  focusSessions: number;
  focusActiveDays: number;
  prevFocusMinutes: number;
  focusPoints: FocusPoint[];
  journalEntries: number;
  journalDays: number;
  prevJournalEntries: number;
  avgMood: number | null;
  avgEnergy: number | null;
  avgStress: number | null;
  prevAvgMood: number | null;
  moodDays: number;
  goalsAvg: number;
  goalsActive: number;
  goalsComplete: number;
  goalsClosing: { id: string; title: string; daysLeft: number; pct: number }[];
  tasksDone: number;
  routineCompletions: number;
  prevRoutineCompletions: number;
  bestWeekday: { label: string; rate: number; scheduled: number } | null;
  weakestWeekday: { label: string; rate: number; scheduled: number } | null;
  categories: ReturnType<typeof categoryBreakdown>;
  weekday: ReturnType<typeof weekdayStats>;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function routineCompletionsIn(state: PlannerState, startKey: string, endKey: string): number {
  let n = 0;
  for (const [key, day] of Object.entries(state.routineLog)) {
    if (key < startKey || key > endKey) continue;
    for (const run of Object.values(day)) if (run.completedAt) n += 1;
  }
  return n;
}

export function buildOverview(state: PlannerState, period: Period, today: string): OverviewStats {
  const activeHabits = state.habits.filter((h) => !h.archived);
  const cur = rangeSummary(activeHabits, state.habitLog, period.startKey, period.endKey, today);
  const prev = rangeSummary(activeHabits, state.habitLog, period.prevStartKey, period.prevEndKey, today);
  const focusCur = focusRangeTotals(state.focusLog, period.startKey, period.endKey);
  const focusPrev = focusRangeTotals(state.focusLog, period.prevStartKey, period.prevEndKey);
  const focusPoints = period.days <= 31 ? focusDailySeries(state.focusLog, period.endKey, period.days) : focusWeeklySeries(state.focusLog, period.endKey, Math.ceil(period.days / 7));

  const inPeriod = state.journal.filter((e) => e.date >= period.startKey && e.date <= period.endKey);
  const prevIn = state.journal.filter((e) => e.date >= period.prevStartKey && e.date <= period.prevEndKey);
  const summaries = journalDaySummaries(state.journal);
  if (state.mood > 0 && !(summaries[today]?.mood)) {
    summaries[today] = { ...(summaries[today] ?? { key: today }), mood: state.mood };
  }
  const moodVals: number[] = [];
  const energyVals: number[] = [];
  const stressVals: number[] = [];
  const prevMoodVals: number[] = [];
  for (const [key, s] of Object.entries(summaries)) {
    if (key >= period.startKey && key <= period.endKey) {
      if (s.mood) moodVals.push(s.mood);
      if (s.energy) energyVals.push(s.energy);
      if (s.stress) stressVals.push(s.stress);
    } else if (key >= period.prevStartKey && key <= period.prevEndKey && s.mood) {
      prevMoodVals.push(s.mood);
    }
  }

  const activeGoals = state.goals.filter((g) => !g.archived);
  const goalPcts = activeGoals.map((g) => goalPercent(g, state.habits, state.habitLog, today));
  const closing = closingGoals(state.goals, state.habits, state.habitLog, today, 14).map((c) => ({
    id: c.goal.id,
    title: c.goal.title,
    daysLeft: c.daysLeft,
    pct: c.pct,
  }));

  const weekday = weekdayStats(activeHabits, state.habitLog, period.endKey, Math.min(period.days, 365));
  const eligible = weekday.filter((w) => w.scheduled >= Math.min(4, Math.max(1, Math.floor(period.days / 14))));
  let bestWeekday: OverviewStats['bestWeekday'] = null;
  let weakestWeekday: OverviewStats['weakestWeekday'] = null;
  if (period.days >= 28 && eligible.length >= 2) {
    const sorted = [...eligible].sort((a, b) => b.rate - a.rate);
    bestWeekday = { label: sorted[0].label, rate: sorted[0].rate, scheduled: sorted[0].scheduled };
    weakestWeekday = { label: sorted[sorted.length - 1].label, rate: sorted[sorted.length - 1].rate, scheduled: sorted[sorted.length - 1].scheduled };
  }

  return {
    habitScheduled: cur.scheduled,
    habitDone: cur.done,
    habitFull: cur.full,
    habitRate: cur.consistency,
    prevHabitRate: prev.scheduled >= 7 ? prev.consistency : null,
    perfectDays: cur.perfectDays,
    focusMinutes: focusCur.minutes,
    focusSessions: focusCur.sessions,
    focusActiveDays: focusCur.activeDays,
    prevFocusMinutes: focusPrev.minutes,
    focusPoints,
    journalEntries: inPeriod.length,
    journalDays: journalDaysInRange(state.journal, period.startKey, period.endKey),
    prevJournalEntries: prevIn.length,
    avgMood: moodVals.length ? round1(moodVals.reduce((a, b) => a + b, 0) / moodVals.length) : null,
    avgEnergy: energyVals.length ? round1(energyVals.reduce((a, b) => a + b, 0) / energyVals.length) : null,
    avgStress: stressVals.length ? round1(stressVals.reduce((a, b) => a + b, 0) / stressVals.length) : null,
    prevAvgMood: prevMoodVals.length ? round1(prevMoodVals.reduce((a, b) => a + b, 0) / prevMoodVals.length) : null,
    moodDays: moodVals.length,
    goalsAvg: averageGoalPercent(state.goals, state.habits, state.habitLog, today),
    goalsActive: activeGoals.length,
    goalsComplete: goalPcts.filter((p) => p >= 100).length,
    goalsClosing: closing,
    tasksDone: state.tasks.filter((t) => t.done).length,
    routineCompletions: routineCompletionsIn(state, period.startKey, period.endKey),
    prevRoutineCompletions: routineCompletionsIn(state, period.prevStartKey, period.prevEndKey),
    bestWeekday,
    weakestWeekday,
    categories: categoryBreakdown(activeHabits, state.habitLog, today, state.categories, Math.min(period.days, 365)),
    weekday,
  };
}

/* ------------------------------------------------------------------ */
/* Habit performance table                                             */
/* ------------------------------------------------------------------ */

export interface HabitPerformanceRow {
  habitId: string;
  name: string;
  color: string;
  scheduled: number;
  done: number;
  full: number;
  rate: number;
  prevRate: number | null;
  delta: number | null;
  currentStreak: number;
  longest: number;
  consistent: number; // 0..100 over the period
}

export function habitPerformance(state: PlannerState, period: Period, today: string): HabitPerformanceRow[] {
  const active = state.habits.filter((h) => !h.archived);
  const base = habitInsights(active, state.habitLog, today);
  const statsMap = new Map(base.map((b) => [b.habit.id, b.stats]));
  return active
    .map((habit) => {
      const cur = habitRangeStats(habit, state.habitLog, period.startKey, period.endKey, today);
      const prev = habitRangeStats(habit, state.habitLog, period.prevStartKey, period.prevEndKey, today);
      const stats = statsMap.get(habit.id) ?? habitStats(habit, state.habitLog, today);
      return {
        habitId: habit.id,
        name: habit.name,
        color: habitCategoryColor(habit.cat, state.categories),
        scheduled: cur.scheduled,
        done: cur.done,
        full: cur.full,
        rate: cur.consistency,
        prevRate: prev.scheduled >= 7 ? prev.consistency : null,
        delta: cur.scheduled >= 7 && prev.scheduled >= 7 ? cur.consistency - prev.consistency : null,
        currentStreak: stats.current,
        longest: stats.longest,
        consistent: cur.consistency,
      };
    })
    .sort((a, b) => b.rate - a.rate || b.done - a.done);
}

/* ------------------------------------------------------------------ */
/* Data-driven insight engine                                          */
/* ------------------------------------------------------------------ */

export interface Insight {
  id: string;
  title: string;
  detail: string;
  evidence: string;
  confidence: 'low' | 'medium' | 'high';
  tone: 'positive' | 'neutral' | 'attention';
  action?: string;
}

function confidenceFor(days: number, sample: number): Insight['confidence'] {
  if (sample >= 21 && days >= 28) return 'high';
  if (sample >= 10) return 'medium';
  return 'low';
}

/**
 * Every insight comes from real records in the selected period. Each one names its period,
 * the numbers behind it, and a confidence based on the sample size. No motivational filler.
 */
export function buildInsightList(state: PlannerState, period: Period, today: string): Insight[] {
  const out: Insight[] = [];
  const active = state.habits.filter((h) => !h.archived);
  const periodName = period.days === 1 ? '1 day' : `${period.days} days`;
  const focusLabel = period.key === '30' ? '30 days' : periodName;

  if (active.length === 0) {
    return [
      {
        id: 'no-habits',
        title: 'Not enough data yet',
        detail: 'Add at least one habit. Insights will appear after a few days of real records.',
        evidence: 'No active habits in this planner.',
        confidence: 'low',
        tone: 'neutral',
        action: 'Create a habit on the Habits page.',
      },
    ];
  }

  // 1. Habit consistency: current period against the previous one.
  const cur = rangeSummary(active, state.habitLog, period.startKey, period.endKey, today);
  const prev = rangeSummary(active, state.habitLog, period.prevStartKey, period.prevEndKey, today);
  if (cur.scheduled >= 7 && prev.scheduled >= 7) {
    const delta = cur.consistency - prev.consistency;
    if (Math.abs(delta) >= 5) {
      const better = delta > 0;
      out.push({
        id: 'overall-trend',
        title: better
          ? `Habit consistency is up by ${delta} points`
          : `Habit consistency is down by ${Math.abs(delta)} points`,
        detail: better
          ? `You met ${cur.done} of ${cur.scheduled} due habit-days (${cur.consistency}%). The previous ${focusLabel} were at ${prev.consistency}%.`
          : `You met ${cur.done} of ${cur.scheduled} due habit-days (${cur.consistency}%). The previous ${focusLabel} were at ${prev.consistency}%.`,
        evidence: `Period ${period.label} vs ${period.prevStartKey} to ${period.prevEndKey}. ${cur.scheduled} vs ${prev.scheduled} due habit-days.`,
        confidence: confidenceFor(period.days, Math.min(cur.scheduled, prev.scheduled)),
        tone: better ? 'positive' : 'attention',
        action: better ? undefined : 'Open Habits and pick one habit to make smaller for a week.',
      });
    }
  }

  // 2. Individual habits that improved or declined.
  for (const b of habitInsights(active, state.habitLog, today)) {
    if (b.recentScheduled < 7 || b.prevScheduled < 7 || Math.abs(b.delta) < 8) continue;
    const up = b.delta > 0;
    out.push({
      id: `habit-trend-${b.habit.id}`,
      title: `${b.habit.name} is ${up ? 'improving' : 'slipping'}`,
      detail: `Last 28 days: ${b.recentRate}% of ${b.recentScheduled} due days. The 28 days before: ${b.prevRate}% of ${b.prevScheduled} due days.`,
      evidence: `Last 28 days compared with the 28 days before. ${b.recentScheduled + b.prevScheduled} due habit-days in total.`,
      confidence: confidenceFor(56, b.recentScheduled + b.prevScheduled),
      tone: up ? 'positive' : 'attention',
      action: up ? undefined : 'Consider a smaller minimum version or a short pause on the Habits page.',
    });
  }

  // 3. Most and least consistent habit in the period.
  const rows = habitPerformance(state, period, today).filter((r) => r.scheduled >= 7);
  if (rows.length >= 2) {
    const best = rows[0];
    const worst = rows[rows.length - 1];
    out.push({
      id: 'habit-best',
      title: `${best.name} is your most consistent habit`,
      detail: `${best.rate}% of ${best.scheduled} due days (${best.done} check-ins) in ${periodName}. Current streak: ${best.currentStreak}.`,
      evidence: `Habit comparison across ${rows.length} habits with at least 7 due days.`,
      confidence: confidenceFor(period.days, best.scheduled),
      tone: 'positive',
    });
    if (worst.rate <= best.rate - 15 && worst.scheduled >= 7) {
      out.push({
        id: 'habit-worst',
        title: `${worst.name} is your least consistent habit`,
        detail: `${worst.rate}% of ${worst.scheduled} due days (${worst.done} check-ins) in ${periodName}. Current streak: ${worst.currentStreak}.`,
        evidence: `Habit comparison across ${rows.length} habits with at least 7 due days.`,
        confidence: confidenceFor(period.days, worst.scheduled),
        tone: 'attention',
        action: 'Try a smaller minimum version, or rest it for a week if it no longer matters.',
      });
    }
  }

  // 4. Weekday pattern (needs at least 28 days so every weekday appears enough times).
  const weekday = weekdayStats(active, state.habitLog, period.endKey, Math.min(period.days, 180));
  const eligible = weekday.filter((w) => w.scheduled >= 4);
  if (period.days >= 28 && eligible.length >= 2) {
    const sorted = [...eligible].sort((a, b) => b.rate - a.rate);
    const best = sorted[0];
    const worst = sorted[sorted.length - 1];
    if (best.rate - worst.rate >= 10) {
      out.push({
        id: 'weekday-best',
        title: `${best.label} is your strongest day`,
        detail: `${best.rate}% of ${best.scheduled} due habit-days on ${best.label}s, against ${worst.rate}% on ${worst.label}s.`,
        evidence: `Last ${Math.min(period.days, 180)} days: ${best.scheduled} due habit-days on ${best.label}, ${worst.scheduled} on ${worst.label}.`,
        confidence: confidenceFor(period.days, Math.min(best.scheduled, worst.scheduled)),
        tone: 'neutral',
        action: `Plan the harder habits for ${best.label}, and keep ${worst.label} lighter.`,
      });
    }
  }

  // 5. Morning and evening habits.
  const morning = active.filter((h) => h.time && h.time < '12:00');
  const evening = active.filter((h) => h.time && h.time >= '17:00');
  if (morning.length > 0 && evening.length > 0) {
    const ms = rangeSummary(morning, state.habitLog, period.startKey, period.endKey, today);
    const es = rangeSummary(evening, state.habitLog, period.startKey, period.endKey, today);
    if (ms.scheduled >= 7 && es.scheduled >= 7 && Math.abs(ms.consistency - es.consistency) >= 10) {
      const mBetter = ms.consistency > es.consistency;
      out.push({
        id: 'time-of-day',
        title: mBetter ? 'Morning habits are stronger' : 'Evening habits are stronger',
        detail: `Habits planned before noon: ${ms.consistency}% of ${ms.scheduled} due days. Habits planned at 17:00 or later: ${es.consistency}% of ${es.scheduled} due days.`,
        evidence: `Based on the preferred time of ${morning.length} morning and ${evening.length} evening habits in ${periodName}.`,
        confidence: confidenceFor(period.days, Math.min(ms.scheduled, es.scheduled)),
        tone: 'neutral',
      });
    }
  }

  // 6. Focus trend.
  const focusCur = focusRangeTotals(state.focusLog, period.startKey, period.endKey);
  const focusPrev = focusRangeTotals(state.focusLog, period.prevStartKey, period.prevEndKey);
  if (focusCur.sessions >= 3 && focusPrev.sessions >= 3 && focusCur.activeDays > 0 && focusPrev.activeDays > 0) {
    const nowAvg = Math.round(focusCur.minutes / focusCur.activeDays);
    const beforeAvg = Math.round(focusPrev.minutes / focusPrev.activeDays);
    const pct = beforeAvg > 0 ? Math.round(((nowAvg - beforeAvg) / beforeAvg) * 100) : 0;
    if (Math.abs(pct) >= 10) {
      const up = pct > 0;
      out.push({
        id: 'focus-trend',
        title: up ? 'Focus sessions are getting longer' : 'Focus sessions are getting shorter',
        detail: `Average focus per active day: ${nowAvg} minutes in ${periodName} (${focusCur.sessions} sessions over ${focusCur.activeDays} days), against ${beforeAvg} minutes before.`,
        evidence: `Focus log: ${focusCur.sessions} sessions in this period, ${focusPrev.sessions} in the previous one.`,
        confidence: confidenceFor(period.days, Math.min(focusCur.sessions, focusPrev.sessions) * 5),
        tone: up ? 'positive' : 'attention',
      });
    }
  }

  // 7. Mood trend from journal entries (needs at least 4 days in each part).
  const summaries = journalDaySummaries(state.journal);
  if (state.mood > 0 && !summaries[today]?.mood) summaries[today] = { ...(summaries[today] ?? { key: today }), mood: state.mood };
  const moodCur: number[] = [];
  const moodPrev: number[] = [];
  for (const [key, s] of Object.entries(summaries)) {
    if (!s.mood) continue;
    if (key >= period.startKey && key <= period.endKey) moodCur.push(s.mood);
    else if (key >= period.prevStartKey && key <= period.prevEndKey) moodPrev.push(s.mood);
  }
  if (moodCur.length >= 4 && moodPrev.length >= 4) {
    const a = moodCur.reduce((x, y) => x + y, 0) / moodCur.length;
    const b = moodPrev.reduce((x, y) => x + y, 0) / moodPrev.length;
    if (Math.abs(a - b) >= 0.4) {
      const up = a > b;
      out.push({
        id: 'mood-trend',
        title: up ? 'Mood is a little higher than before' : 'Mood is a little lower than before',
        detail: `Average mood: ${round1(a)} of 5 over ${moodCur.length} recorded days, against ${round1(b)} of 5 over ${moodPrev.length} days before.`,
        evidence: `Journal mood ratings in ${period.label} and the period before it.`,
        confidence: confidenceFor(period.days, Math.min(moodCur.length, moodPrev.length) * 3),
        tone: up ? 'positive' : 'attention',
        action: up ? undefined : 'Look at the days you rated lower. What was different on those days?',
      });
    }
  }

  // 8. Mood on high-completion days vs low-completion days. Correlation only, never causation.
  const high: number[] = [];
  const low: number[] = [];
  for (const [key, s] of Object.entries(summaries)) {
    if (!s.mood || key < period.startKey || key > period.endKey) continue;
    let due = 0;
    let done = 0;
    for (const h of active) {
      if (!isScheduledOn(h, key)) continue;
      due += 1;
      const e = entryOf(state.habitLog, h.id, key);
      if (meetsMinimum(h, e) || isSkipped(e)) done += 1;
    }
    if (due === 0) continue;
    const rate = done / due;
    if (rate >= 0.8) high.push(s.mood);
    else if (rate < 0.5) low.push(s.mood);
  }
  if (high.length >= 5 && low.length >= 5) {
    const avgHigh = round1(high.reduce((a, b) => a + b, 0) / high.length);
    const avgLow = round1(low.reduce((a, b) => a + b, 0) / low.length);
    if (Math.abs(avgHigh - avgLow) >= 0.5) {
      out.push({
        id: 'mood-habits',
        title: avgHigh > avgLow ? 'Mood is higher on full habit days' : 'Mood is higher on lighter habit days',
        detail: `On days with 80% or more habits done, average mood was ${avgHigh} of 5 (${high.length} days). On days under 50%, it was ${avgLow} of 5 (${low.length} days). This is a pattern in your notes, not proof that one causes the other.`,
        evidence: `${high.length + low.length} days with both a mood rating and due habits in ${periodName}.`,
        confidence: 'low',
        tone: 'neutral',
      });
    }
  }

  // 9. Category performance.
  const cats = categoryBreakdown(active, state.habitLog, today, state.categories, Math.min(period.days, 180)).filter((c) => c.scheduled >= 7);
  if (cats.length >= 2) {
    const top = cats[0];
    const bottom = cats[cats.length - 1];
    if (top.rate - bottom.rate >= 15) {
      out.push({
        id: 'category-gap',
        title: `${top.cat} habits lead, ${bottom.cat} habits trail`,
        detail: `${top.cat}: ${top.rate}% of ${top.scheduled} due days. ${bottom.cat}: ${bottom.rate}% of ${bottom.scheduled} due days.`,
        evidence: `Only categories with at least 7 due habit-days are compared (${cats.length} categories).`,
        confidence: confidenceFor(period.days, Math.min(top.scheduled, bottom.scheduled)),
        tone: 'neutral',
      });
    }
  }

  // 10. Goals.
  const closing = closingGoals(state.goals, state.habits, state.habitLog, today, 14);
  for (const c of closing) {
    if (c.pct >= 80) continue;
    out.push({
      id: `goal-closing-${c.goal.id}`,
      title: `“${c.goal.title}” is due soon`,
      detail: `The deadline is ${c.daysLeft === 0 ? 'today' : c.daysLeft === 1 ? 'tomorrow' : `in ${c.daysLeft} days`} (${goalDeadlineKey(c.goal)}). Progress is ${c.pct}%.`,
      evidence: `Goal deadline and its current progress measure.`,
      confidence: 'high',
      tone: 'attention',
      action: c.pct < 50 ? 'Pick one small step that can be finished this week.' : 'Check whether a few steps can be closed this week.',
    });
  }
  const overdue = state.goals.filter((g) => !g.archived && goalDeadlineKey(g) < today && goalPercent(g, state.habits, state.habitLog, today) < 100);
  if (overdue.length > 0) {
    out.push({
      id: 'goals-overdue',
      title: `${overdue.length} ${overdue.length === 1 ? 'goal is' : 'goals are'} past the deadline`,
      detail: overdue.slice(0, 3).map((g) => `“${g.title}” (${goalPercent(g, state.habits, state.habitLog, today)}%)`).join(', ') + '.',
      evidence: `Deadline is before ${today}.`,
      confidence: 'high',
      tone: 'attention',
      action: 'Update the deadline, archive the goal, or break it into smaller steps.',
    });
  }

  // 11. Journaling.
  const jCur = state.journal.filter((e) => e.date >= period.startKey && e.date <= period.endKey).length;
  const jPrev = state.journal.filter((e) => e.date >= period.prevStartKey && e.date <= period.prevEndKey).length;
  if (jCur >= 2 || jPrev >= 2) {
    out.push({
      id: 'journaling',
      title: jCur > jPrev ? 'You wrote more often in the journal' : jCur < jPrev ? 'Journaling slowed down' : 'Journaling stayed steady',
      detail: `${jCur} ${jCur === 1 ? 'entry' : 'entries'} in ${periodName}. The previous period had ${jPrev}.`,
      evidence: `Journal entry dates. ${Math.min(jCur, jPrev)} entries in the smaller period.`,
      confidence: confidenceFor(period.days, Math.min(jCur, jPrev) * 4),
      tone: 'neutral',
    });
  }

  // 12. Routines.
  let rCur = 0;
  let rPrev = 0;
  for (const [key, day] of Object.entries(state.routineLog)) {
    const done = Object.values(day).filter((run) => run.completedAt).length;
    if (!done) continue;
    if (key >= period.startKey && key <= period.endKey) rCur += done;
    else if (key >= period.prevStartKey && key <= period.prevEndKey) rPrev += done;
  }
  if (rCur + rPrev >= 4) {
    out.push({
      id: 'routines',
      title: rCur >= rPrev ? 'Routines are part of your rhythm' : 'Fewer routines completed than before',
      detail: `${rCur} routine ${rCur === 1 ? 'completion' : 'completions'} in ${periodName}, against ${rPrev} in the previous period.`,
      evidence: `Completed routine runs in the routine log.`,
      confidence: confidenceFor(period.days, Math.min(rCur, rPrev) * 5),
      tone: rCur >= rPrev ? 'positive' : 'neutral',
    });
  }

  return out;
}

/* ------------------------------------------------------------------ */
/* Mood trend series for charts                                        */
/* ------------------------------------------------------------------ */

export interface MoodPoint {
  key: string;
  label: string;
  mood: number | null;
  energy: number | null;
  stress: number | null;
}

export function moodTrend(state: PlannerState, period: Period, today: string): MoodPoint[] {
  const summaries = journalDaySummaries(state.journal);
  if (state.mood > 0 && !summaries[today]?.mood) summaries[today] = { ...(summaries[today] ?? { key: today }), mood: state.mood };
  const bucketDays = period.days > 60 ? 7 : 1;
  const out: MoodPoint[] = [];
  const total = diffDays(period.startKey, period.endKey);
  for (let offset = 0; offset <= total; offset += bucketDays) {
    const keys: string[] = [];
    for (let i = 0; i < bucketDays; i += 1) {
      const k = addDaysKey(period.startKey, offset + i);
      if (k <= period.endKey) keys.push(k);
    }
    if (keys.length === 0) break;
    const avg = (field: 'mood' | 'energy' | 'stress'): number | null => {
      const vals = keys.map((k) => summaries[k]?.[field]).filter((v): v is number => typeof v === 'number');
      return vals.length ? round1(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
    };
    const d = parseDayKey(keys[0]);
    out.push({
      key: keys[0],
      label: bucketDays === 1 ? `${d.getDate()} ${monthShort(keys[0])}` : `${d.getDate()} ${monthShort(keys[0])}`,
      mood: avg('mood'),
      energy: avg('energy'),
      stress: avg('stress'),
    });
  }
  return out;
}

/* Heatmap helper for the insights page: consistency by day. */
export function insightHeatmap(state: PlannerState, period: Period, today: string) {
  return aggregateHeatmap(state.habits.filter((h) => !h.archived), state.habitLog, period.startKey, period.endKey, today);
}

export function journalCountForToday(state: PlannerState, today: string): number {
  return state.journal.filter((e) => e.date === today).length;
}

export function routineSummaryForToday(state: PlannerState, today: string) {
  return routinesOn(state.routines, today).map((r) => ({ routine: r, progress: routineProgress(r, runOf(state.routineLog, today, r.id)) }));
}

export function habitsDueToday(state: PlannerState, today: string) {
  const due = scheduledToday(state.habits, today);
  const done = due.filter((h) => meetsMinimum(h, entryOf(state.habitLog, h.id, today)) || isSkipped(entryOf(state.habitLog, h.id, today))).length;
  return { due, done };
}

export function focusTodayFor(state: PlannerState, today: string) {
  return focusFor(state.focusLog, today);
}

export function routineScheduledFor(routine: Parameters<typeof isRoutineOn>[0], key: string) {
  return isRoutineOn(routine, key);
}

export { journalTemplate, _journalDays };
