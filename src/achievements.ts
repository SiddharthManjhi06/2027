import type { PlannerState } from './types';
import type { IconName } from './icons';
import { addDaysKey, habitStats, isComplete, isScheduledOn, meetsMinimum, rangeSummary, weeklySeries } from './habitLogic';
import { goalPercent } from './goalLogic';
import { focusRangeTotals } from './focusLogic';
import { todayKey } from './habitLogic';

/* ------------------------------------------------------------------ */
/* Achievements (derived from real data, never from counters alone)    */
/* ------------------------------------------------------------------ */

export interface Achievement {
  id: string;
  title: string;
  description: string;
  icon: IconName;
  group: 'Habits' | 'Focus' | 'Goals' | 'Reflection' | 'Routines';
  unlocked: boolean;
  /** date key when the achievement was first recorded as unlocked, if known */
  date?: string;
  /** small hint of how far along the user is, shown while locked */
  hint: string;
  progress: number; // 0..100
}

interface Check {
  unlocked: boolean;
  hint: string;
  progress: number;
}

const pct = (n: number, target: number) => Math.max(0, Math.min(100, Math.round((n / target) * 100)));

function yearRate(state: PlannerState, today: string, year: number): { rate: number; scheduled: number } {
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  const s = rangeSummary(state.habits.filter((h) => !h.archived), state.habitLog, start, end, today);
  return { rate: s.consistency, scheduled: s.scheduled };
}

function bestYearRate(state: PlannerState, today: string): { rate: number; scheduled: number } {
  const years = new Set<number>();
  for (const key of Object.keys(state.habitLog)) years.add(Number(key.slice(0, 4)));
  years.add(Number(today.slice(0, 4)));
  let best = { rate: 0, scheduled: 0 };
  for (const y of years) {
    if (!Number.isFinite(y)) continue;
    const r = yearRate(state, today, y);
    if (r.scheduled >= 60 && r.rate > best.rate) best = r;
  }
  return best;
}

function bestMonthRate(state: PlannerState, today: string): { rate: number; scheduled: number } {
  const series = weeklySeries(state.habits.filter((h) => !h.archived), state.habitLog, today, 26);
  // Four full weeks of at least 20 scheduled habit-days is our "consistent month" window.
  let best = { rate: 0, scheduled: 0 };
  for (let i = 0; i + 3 < series.length; i += 1) {
    const chunk = series.slice(i, i + 4);
    const scheduled = chunk.reduce((n, p) => n + p.scheduled, 0);
    const done = chunk.reduce((n, p) => n + p.done, 0);
    if (scheduled >= 20 && done / scheduled > best.rate) best = { rate: Math.round((done / scheduled) * 100), scheduled };
  }
  return best;
}

export function computeAchievements(state: PlannerState, today: string = todayKey()): Achievement[] {
  const active = state.habits.filter((h) => !h.archived);
  const stats = state.habits.map((h) => habitStats(h, state.habitLog, today));
  const bestStreak = stats.reduce((n, s) => Math.max(n, s.longest), 0);

  let checkins = 0;
  let perfectDays = 0;
  const keys = Object.keys(state.habitLog).sort();
  if (keys.length > 0) {
    const summary = rangeSummary(state.habits, state.habitLog, keys[0], today, today);
    checkins = summary.done;
    perfectDays = summary.perfectDays;
  }

  const goalPcts = state.goals.map((g) => goalPercent(g, state.habits, state.habitLog, today));
  const goalsDone = goalPcts.filter((p) => p >= 100).length;
  const focusAll = focusRangeTotals(state.focusLog, '2000-01-01', today);
  const journalCount = state.journal.length;
  const routineDone = Object.values(state.routineLog).some((day) => Object.values(day).some((run) => Boolean(run.completedAt)));
  const reflection = Object.values(state.reflections).some((r) =>
    [r.achievements, r.lesson, r.highlight, r.nextYear].some((s) => s && s.trim().length > 0),
  );
  const year = bestYearRate(state, today);
  const month = bestMonthRate(state, today);

  // A focus timer is only shown unlocked when some day in the log has at least 1 session.
  const focusSessions = Object.values(state.focusLog).reduce((n, d) => n + (d.sessions ?? 0), 0);

  const checks: { def: Pick<Achievement, 'id' | 'title' | 'description' | 'icon' | 'group'>; check: Check }[] = [
    {
      def: { id: 'first-checkin', title: 'First step', description: 'Complete a habit for the first time.', icon: 'check', group: 'Habits' },
      check: { unlocked: checkins >= 1, hint: checkins >= 1 ? 'Done' : 'Tick one habit to begin', progress: pct(checkins, 1) },
    },
    {
      def: { id: 'first-week', title: 'Seven in a row', description: 'Reach a 7-day streak on any habit.', icon: 'flame', group: 'Habits' },
      check: { unlocked: bestStreak >= 7, hint: `Best streak: ${Math.min(bestStreak, 7)} of 7 days`, progress: pct(bestStreak, 7) },
    },
    {
      def: { id: 'thirty-day', title: 'Thirty days', description: 'Reach a 30-day streak on any habit.', icon: 'spark', group: 'Habits' },
      check: { unlocked: bestStreak >= 30, hint: `Best streak: ${Math.min(bestStreak, 30)} of 30 days`, progress: pct(bestStreak, 30) },
    },
    {
      def: { id: 'hundred-day', title: 'One hundred days', description: 'Reach a 100-day streak on any habit.', icon: 'target', group: 'Habits' },
      check: { unlocked: bestStreak >= 100, hint: `Best streak: ${Math.min(bestStreak, 100)} of 100 days`, progress: pct(bestStreak, 100) },
    },
    {
      def: { id: 'perfect-day', title: 'A perfect day', description: 'Complete or rest every habit that was due on one day.', icon: 'star', group: 'Habits' },
      check: { unlocked: perfectDays >= 1, hint: perfectDays >= 1 ? 'Done' : 'Finish every habit due on the same day', progress: pct(perfectDays, 1) },
    },
    {
      def: { id: 'consistent-month', title: 'A steady month', description: 'Reach 80% consistency over four full weeks.', icon: 'calendar', group: 'Habits' },
      check: { unlocked: month.rate >= 80, hint: `Best four-week window: ${month.rate}% (needs 80%)`, progress: pct(month.rate, 80) },
    },
    {
      def: { id: 'annual-consistency', title: 'A strong year', description: 'Reach 80% habit consistency in a calendar year.', icon: 'year', group: 'Habits' },
      check: { unlocked: year.rate >= 80, hint: `Best year: ${year.rate}% over ${year.scheduled} due days (needs 80%, at least 60 due days)`, progress: pct(year.rate, 80) },
    },
    {
      def: { id: 'first-goal', title: 'Goal reached', description: 'Complete your first goal.', icon: 'goals', group: 'Goals' },
      check: { unlocked: goalsDone >= 1, hint: goalsDone >= 1 ? 'Done' : 'Bring any goal to 100%', progress: pct(goalsDone, 1) },
    },
    {
      def: { id: 'three-goals', title: 'Three goals', description: 'Complete three goals.', icon: 'goals', group: 'Goals' },
      check: { unlocked: goalsDone >= 3, hint: `${Math.min(goalsDone, 3)} of 3 goals complete`, progress: pct(goalsDone, 3) },
    },
    {
      def: { id: 'first-focus', title: 'Into the flow', description: 'Finish your first focus session.', icon: 'clock', group: 'Focus' },
      check: { unlocked: focusSessions >= 1, hint: focusSessions >= 1 ? 'Done' : 'Finish a focus session on Today', progress: pct(focusSessions, 1) },
    },
    {
      def: { id: 'ten-hours', title: 'Ten hours of focus', description: 'Log ten hours of focus time in total.', icon: 'target', group: 'Focus' },
      check: { unlocked: focusAll.minutes >= 600, hint: `${Math.floor(focusAll.minutes / 60)}h ${focusAll.minutes % 60}m of 10h`, progress: pct(focusAll.minutes, 600) },
    },
    {
      def: { id: 'first-routine', title: 'Routine complete', description: 'Finish a routine from start to end.', icon: 'routine', group: 'Routines' },
      check: { unlocked: routineDone, hint: routineDone ? 'Done' : 'Complete every step of a routine', progress: routineDone ? 100 : 0 },
    },
    {
      def: { id: 'first-journal', title: 'First page', description: 'Write your first journal entry.', icon: 'pen', group: 'Reflection' },
      check: { unlocked: journalCount >= 1, hint: journalCount >= 1 ? 'Done' : 'Open the journal and write a few lines', progress: pct(journalCount, 1) },
    },
    {
      def: { id: 'journal-ten', title: 'Ten entries', description: 'Write ten journal entries.', icon: 'book', group: 'Reflection' },
      check: { unlocked: journalCount >= 10, hint: `${Math.min(journalCount, 10)} of 10 entries`, progress: pct(journalCount, 10) },
    },
    {
      def: { id: 'year-reflection', title: 'Looking back', description: 'Write a reflection on your year page.', icon: 'leaf', group: 'Reflection' },
      check: { unlocked: reflection, hint: reflection ? 'Done' : 'Write one thought on the Year page', progress: reflection ? 100 : 0 },
    },
  ];

  return checks.map(({ def, check }) => ({
    ...def,
    unlocked: check.unlocked,
    date: state.achievements[def.id],
    hint: check.hint,
    progress: check.progress,
  }));
}

/** Ids that are unlocked by the data but not yet recorded. */
export function newlyUnlocked(state: PlannerState, today: string = todayKey()): string[] {
  return computeAchievements(state, today)
    .filter((a) => a.unlocked && !state.achievements[a.id])
    .map((a) => a.id);
}

// Small helper used by the Habits page / insights to avoid unused import warnings in some builds.
export function anyHabitDoneToday(state: PlannerState, today: string): boolean {
  return state.habits.some((h) => isScheduledOn(h, today) && (meetsMinimum(h, state.habitLog[today]?.[h.id]) || isComplete(h, state.habitLog[today]?.[h.id])));
}

export function nextStreakMilestone(current: number): number {
  for (const m of [7, 14, 21, 30, 60, 100, 365]) if (current < m) return m;
  return Math.ceil((current + 1) / 365) * 365;
}

export { addDaysKey as _unusedAddDays };
