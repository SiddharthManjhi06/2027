import type { Goal, GoalHealthState, GoalProgressMode, Habit, HabitLog, Milestone } from './types';
import { addDaysKey, diffDays, habitRangeStats } from './habitLogic';
import { clamp, parseDayKey, dayKey } from './utils';

/**
 * Goal progress rules. Every goal picks exactly ONE measure, so nothing is ever counted twice:
 * - milestones (default): done steps / all steps.
 * - manual: the user's own 0..100 value.
 * - numeric: currentValue / numericTarget.
 * - habits: average consistency of linked habits over the goal period (steps are ignored).
 */

export const DEFAULT_GOAL_YEAR = 2027;

export function goalProgressMode(goal: Goal): GoalProgressMode {
  const m = goal.progressMode;
  return m === 'manual' || m === 'numeric' || m === 'habits' ? m : 'milestones';
}

export function goalYear(goal: Goal): number {
  if (goal.deadline && /^\d{4}-\d{2}-\d{2}$/.test(goal.deadline)) return Number(goal.deadline.slice(0, 4));
  if (typeof goal.year === 'number' && Number.isInteger(goal.year) && goal.year >= 2000 && goal.year <= 2100) return goal.year;
  return DEFAULT_GOAL_YEAR;
}

/** Last local day on which the goal should be finished. */
export function goalDeadlineKey(goal: Goal): string {
  if (goal.deadline && /^\d{4}-\d{2}-\d{2}$/.test(goal.deadline)) return goal.deadline;
  const month = clamp(Math.round(goal.month ?? 11), 0, 11);
  return dayKey(new Date(goalYear(goal), month + 1, 0));
}

/** First local day the goal counts from. */
export function goalStartKey(goal: Goal, today: string): string {
  if (goal.startDate && /^\d{4}-\d{2}-\d{2}$/.test(goal.startDate)) return goal.startDate;
  const start = `${goalYear(goal)}-01-01`;
  return start > today ? today : start;
}

export function milestonePercent(goal: Goal): number {
  if (goal.milestones.length === 0) return 0;
  const done = goal.milestones.filter((m) => m.done).length;
  return Math.round((done / goal.milestones.length) * 100);
}

export function linkedHabitsForGoal(goal: Goal, habits: Habit[]): Habit[] {
  return habits.filter((h) => h.goalId === goal.id && !h.archived);
}

/** Average consistency of linked habits over the goal period. Returns null when there is no data. */
export function habitsGoalPercent(goal: Goal, habits: Habit[], log: HabitLog, today: string): number | null {
  const linked = linkedHabitsForGoal(goal, habits);
  if (linked.length === 0) return null;
  const start = goalStartKey(goal, today);
  const end = goalDeadlineKey(goal);
  let scheduled = 0;
  let done = 0;
  for (const h of linked) {
    const s = habitRangeStats(h, log, start, end, today);
    scheduled += s.scheduled;
    done += s.done;
  }
  if (scheduled === 0) return null;
  return Math.round((done / scheduled) * 100);
}

export function goalPercent(goal: Goal, habits: Habit[] = [], log: HabitLog = {}, today: string = dayKey(new Date())): number {
  const mode = goalProgressMode(goal);
  if (mode === 'manual') return clamp(Math.round(goal.manualProgress ?? 0), 0, 100);
  if (mode === 'numeric') {
    const target = goal.numericTarget ?? 0;
    if (!Number.isFinite(target) || target <= 0) return 0;
    return clamp(Math.round(((goal.currentValue ?? 0) / target) * 100), 0, 100);
  }
  if (mode === 'habits') return habitsGoalPercent(goal, habits, log, today) ?? 0;
  return milestonePercent(goal);
}

export function goalMeasureLabel(goal: Goal): string {
  return goalProgressMode(goal) === 'habits' ? 'Habit consistency' : 'Progress';
}

export function goalIsComplete(goal: Goal, habits: Habit[] = [], log: HabitLog = {}, today: string = dayKey(new Date())): boolean {
  return !goal.archived && goalPercent(goal, habits, log, today) >= 100;
}

/** Average progress across goals, ignoring archived goals. */
export function averageGoalPercent(goals: Goal[], habits: Habit[], log: HabitLog, today: string): number {
  const active = goals.filter((g) => !g.archived);
  if (active.length === 0) return 0;
  const total = active.reduce((n, g) => n + goalPercent(g, habits, log, today), 0);
  return Math.round(total / active.length);
}

/** Goals whose deadline is inside [today, today + days] and that are not complete yet. */
export function closingGoals(goals: Goal[], habits: Habit[], log: HabitLog, today: string, days: number): { goal: Goal; daysLeft: number; pct: number }[] {
  const end = addDaysKey(today, days);
  const out: { goal: Goal; daysLeft: number; pct: number }[] = [];
  for (const goal of goals) {
    if (goal.archived) continue;
    const due = goalDeadlineKey(goal);
    if (due < today || due > end) continue;
    const pct = goalPercent(goal, habits, log, today);
    if (pct >= 100) continue;
    const a = parseDayKey(today).getTime();
    const b = parseDayKey(due).getTime();
    out.push({ goal, daysLeft: Math.round((b - a) / 86400000), pct });
  }
  return out.sort((x, y) => x.daysLeft - y.daysLeft);
}

/* ------------------------------------------------------------------ */
/* Milestone dependencies (version 4)                                  */
/* ------------------------------------------------------------------ */

/** Returns the unfinished milestone that blocks `m`, or null when `m` can be done now. */
export function milestoneBlocker(goal: Goal, m: Milestone): Milestone | null {
  if (!m.dependsOn) return null;
  const dep = goal.milestones.find((x) => x.id === m.dependsOn);
  if (!dep || dep.id === m.id) return null;
  return dep.done ? null : dep;
}

/** Milestones that cannot be started yet because another step must happen first. */
export function blockedMilestones(goal: Goal): { milestone: Milestone; needs: Milestone }[] {
  const out: { milestone: Milestone; needs: Milestone }[] = [];
  for (const m of goal.milestones) {
    const blocker = milestoneBlocker(goal, m);
    if (blocker) out.push({ milestone: m, needs: blocker });
  }
  return out;
}

/** Milestones whose target date has passed and that are still open. */
export function missedMilestones(goal: Goal, today: string): Milestone[] {
  return goal.milestones.filter((m) => !m.done && m.dueDate && m.dueDate < today);
}

/* ------------------------------------------------------------------ */
/* Goal health (version 4)                                             */
/* ------------------------------------------------------------------ */

export interface GoalHealth {
  state: GoalHealthState;
  label: string;
  pct: number;
  expected: number; // expected percent by today when progress is even over time
  daysLeft: number; // negative when the deadline has passed
  pacePerWeek: number | null; // remaining percent needed each week
  reason: string;
  startKey: string;
  deadlineKey: string;
}

/**
 * Health rules are simple and public, so the user can check them:
 * 1. 100% -> completed.
 * 2. Marked paused -> paused.
 * 3. Today is after the deadline and progress is below 100% -> overdue.
 * 4. Today is before the start date -> not started.
 * 5. Expected % = share of the goal period that has passed.
 *    pct >= expected - 10 -> on track.
 *    pct >= expected - 25 -> needs attention.
 *    lower -> at risk.
 */
export function goalHealth(
  goal: Goal,
  habits: Habit[] = [],
  log: HabitLog = {},
  today: string = dayKey(new Date()),
): GoalHealth {
  const pct = goalPercent(goal, habits, log, today);
  const startKey = goalStartKey(goal, today);
  const deadlineKey = goalDeadlineKey(goal);
  const daysLeft = diffDays(today, deadlineKey);
  const totalDays = Math.max(1, diffDays(startKey, deadlineKey));
  const elapsedDays = clamp(diffDays(startKey, today), 0, totalDays);
  const expected = Math.round((elapsedDays / totalDays) * 100);
  const weeksLeft = Math.max(1, daysLeft / 7);
  const pacePerWeek = pct >= 100 ? 0 : daysLeft >= 0 ? Math.round(((100 - pct) / weeksLeft) * 10) / 10 : null;

  if (pct >= 100) {
    return { state: 'completed', label: 'Completed', pct, expected, daysLeft, pacePerWeek, reason: 'Every part of this goal is done.', startKey, deadlineKey };
  }
  if (goal.paused) {
    return { state: 'paused', label: 'Paused', pct, expected, daysLeft, pacePerWeek, reason: 'You paused this goal. The deadline stays as it was until you change it.', startKey, deadlineKey };
  }
  if (today > deadlineKey) {
    return {
      state: 'overdue',
      label: 'Overdue',
      pct,
      expected,
      daysLeft,
      pacePerWeek: null,
      reason: `The deadline was ${deadlineKey}. Progress is ${pct}%. Reschedule it or change the scope — nothing changes by itself.`,
      startKey,
      deadlineKey,
    };
  }
  if (today < startKey) {
    return { state: 'not-started', label: 'Not started', pct, expected: 0, daysLeft, pacePerWeek, reason: `This goal starts on ${startKey}.`, startKey, deadlineKey };
  }
  const gap = pct - expected;
  if (gap >= -10) {
    return {
      state: 'on-track',
      label: 'On track',
      pct,
      expected,
      daysLeft,
      pacePerWeek,
      reason: `${pct}% done; ${expected}% expected by today. ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left, about ${pacePerWeek}% a week to finish.`,
      startKey,
      deadlineKey,
    };
  }
  if (gap >= -25) {
    return {
      state: 'needs-attention',
      label: 'Needs attention',
      pct,
      expected,
      daysLeft,
      pacePerWeek,
      reason: `${pct}% done; ${expected}% expected by today. A little behind. ${pacePerWeek}% a week would finish it.`,
      startKey,
      deadlineKey,
    };
  }
  return {
    state: 'at-risk',
    label: 'At risk',
    pct,
    expected,
    daysLeft,
    pacePerWeek,
    reason: `${pct}% done; ${expected}% expected by today. ${pacePerWeek}% a week is needed — that may be too much. Consider a smaller scope or a later date.`,
    startKey,
    deadlineKey,
  };
}

export const GOAL_HEALTH_LABELS: Record<GoalHealthState, string> = {
  'on-track': 'On track',
  'needs-attention': 'Needs attention',
  'at-risk': 'At risk',
  overdue: 'Overdue',
  completed: 'Completed',
  paused: 'Paused',
  'not-started': 'Not started',
};

/* ------------------------------------------------------------------ */
/* Goal recovery (version 4)                                           */
/* ------------------------------------------------------------------ */

export interface GoalRecovery {
  health: GoalHealth;
  missed: Milestone[];
  nextStep: Milestone | null; // first open milestone that is not blocked
  remainingPct: number;
  daysLeft: number;
  requiredPerWeek: number | null;
  projectedFinish: string | null; // date at the current pace, when there is enough progress to estimate
  suggestedDeadline: string | null; // a later date, only when the goal is behind or overdue
  summary: string;
}

/**
 * Recovery help for a goal that is behind. It only looks at real data and never changes the goal.
 * Projected finish = today + days needed at the current pace (pct gained per day so far).
 */
export function planGoalRecovery(
  goal: Goal,
  habits: Habit[] = [],
  log: HabitLog = {},
  today: string = dayKey(new Date()),
): GoalRecovery {
  const health = goalHealth(goal, habits, log, today);
  const pct = health.pct;
  const missed = missedMilestones(goal, today);
  const doneIds = new Set(goal.milestones.filter((m) => m.done).map((m) => m.id));
  const nextStep = goal.milestones.find((m) => !m.done && (!m.dependsOn || doneIds.has(m.dependsOn))) ?? null;
  const remainingPct = Math.max(0, 100 - pct);
  const elapsedDays = Math.max(1, diffDays(health.startKey, today));
  let projectedFinish: string | null = null;
  if (pct > 0 && remainingPct > 0) {
    const daysNeeded = Math.ceil((elapsedDays * remainingPct) / pct);
    projectedFinish = addDaysKey(today, daysNeeded);
  }
  const behind = health.state === 'at-risk' || health.state === 'overdue' || health.state === 'needs-attention';
  let suggestedDeadline: string | null = null;
  if (behind) {
    if (projectedFinish && projectedFinish > health.deadlineKey) suggestedDeadline = projectedFinish;
    else suggestedDeadline = addDaysKey(health.deadlineKey > today ? health.deadlineKey : today, 14);
  }
  let summary: string;
  if (health.state === 'completed') summary = 'This goal is complete. Nothing to recover.';
  else if (pct === 0 && health.state === 'overdue') summary = 'No progress is recorded yet. Restart with one small step, or move the deadline to a realistic date.';
  else if (health.state === 'paused') summary = 'This goal is paused. Resume it when the time is right.';
  else if (!behind) summary = `You are on course. Next step: ${nextStep ? nextStep.title : 'choose one small action'}.`;
  else {
    const pace = health.pacePerWeek != null ? `That needs about ${health.pacePerWeek}% a week.` : 'The deadline has passed.';
    const proj = projectedFinish ? ` At your pace since the start, it would finish around ${projectedFinish}.` : '';
    summary = `${remainingPct}% remains with ${Math.max(0, health.daysLeft)} ${health.daysLeft === 1 ? 'day' : 'days'} left. ${pace}${proj} Nothing changes unless you choose it.`;
  }
  return {
    health,
    missed,
    nextStep,
    remainingPct,
    daysLeft: health.daysLeft,
    requiredPerWeek: health.pacePerWeek,
    projectedFinish,
    suggestedDeadline,
    summary,
  };
}

/** Goals that belong to a parent goal (one level down in the hierarchy). */
export function childGoals(goals: Goal[], parentId: string): Goal[] {
  return goals.filter((g) => g.parentId === parentId && !g.archived);
}
