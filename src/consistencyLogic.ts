import type { Goal, Habit, HabitLog, PlannerState, Task } from './types';
import { addDaysKey, diffDays, entryOf, habitRangeStats, isComplete, isScheduledOn, meetsMinimum } from './habitLogic';
import { focusRangeTotals, focusFor } from './focusLogic';
import { goalDeadlineKey, goalHealth, goalPercent, goalStartKey } from './goalLogic';
import { dayKey, parseDayKey } from './utils';

/* ------------------------------------------------------------------ */
/* Consistency engine (version 4)                                      */
/* Pure functions. Every number comes from real records.               */
/* ------------------------------------------------------------------ */

export interface HabitConsistency {
  habits: number;
  scheduled: number; // eligible scheduled habit-days up to today
  full: number; // reached the full target
  minimumOnly: number; // reached the minimum version only
  partial: number; // some value, below the minimum
  done: number; // full + minimumOnly
  missed: number; // scheduled day before today with no entry
  excused: number; // planned rest or skip; never counted as a miss
  recovery: number; // done day that directly follows one or more missed days
  fullRate: number; // full / scheduled, 0..100
  completionRate: number; // done / scheduled, 0..100
}

/**
 * Habit consistency uses the scheduled opportunities that have elapsed.
 * Unscheduled days are never in the count. A rest day is excused, not a miss.
 * A recovery day is a day where the habit was done right after a missed scheduled day.
 */
export function habitConsistency(habits: Habit[], log: HabitLog, startKey: string, endKey: string, today: string): HabitConsistency {
  const last = endKey < today ? endKey : today;
  const total = diffDays(startKey, last);
  const out: HabitConsistency = {
    habits: habits.length,
    scheduled: 0,
    full: 0,
    minimumOnly: 0,
    partial: 0,
    done: 0,
    missed: 0,
    excused: 0,
    recovery: 0,
    fullRate: 0,
    completionRate: 0,
  };
  if (total < 0) return out;
  for (const h of habits) {
    let missedRun = 0;
    for (let i = 0; i <= total; i += 1) {
      const key = addDaysKey(startKey, i);
      if (!isScheduledOn(h, key)) continue;
      out.scheduled += 1;
      const e = entryOf(log, h.id, key);
      if (meetsMinimum(h, e)) {
        out.done += 1;
        if (isComplete(h, e)) out.full += 1;
        else out.minimumOnly += 1;
        if (missedRun > 0) out.recovery += 1;
        missedRun = 0;
      } else if (e?.skipped) {
        out.excused += 1;
        missedRun = 0;
      } else if (e && e.value > 0) {
        out.partial += 1;
        if (key < today) missedRun += 1;
      } else if (key < today) {
        out.missed += 1;
        missedRun += 1;
      }
    }
  }
  out.fullRate = out.scheduled > 0 ? Math.round((out.full / out.scheduled) * 100) : 0;
  out.completionRate = out.scheduled > 0 ? Math.round((out.done / out.scheduled) * 100) : 0;
  return out;
}

export interface ExecutionConsistency {
  planned: number; // tasks that are not cancelled
  completed: number;
  cancelled: number; // never counted as a failure
  overdue: number; // open task whose due date is before today
  rescheduled: number; // tasks moved to another day at least once
  open: number;
  completionRate: number; // completed / planned, 0..100
}

/** Execution consistency for tasks in a date range (by dueDate when set, else any). */
export function executionConsistency(tasks: Task[], today: string, startKey?: string, endKey?: string): ExecutionConsistency {
  const inRange = (t: Task): boolean => {
    if (!startKey && !endKey) return true;
    const key = t.dueDate ?? t.doneDate;
    if (!key) return false;
    if (startKey && key < startKey) return false;
    if (endKey && key > endKey) return false;
    return true;
  };
  const list = tasks.filter(inRange);
  const out: ExecutionConsistency = { planned: 0, completed: 0, cancelled: 0, overdue: 0, rescheduled: 0, open: 0, completionRate: 0 };
  for (const t of list) {
    if (t.cancelled) {
      out.cancelled += 1;
      continue;
    }
    out.planned += 1;
    if (t.done) out.completed += 1;
    else {
      out.open += 1;
      if (t.dueDate && t.dueDate < today) out.overdue += 1;
    }
    if ((t.movedCount ?? 0) > 0) out.rescheduled += 1;
  }
  out.completionRate = out.planned > 0 ? Math.round((out.completed / out.planned) * 100) : 0;
  return out;
}

export interface FocusConsistency {
  minutes: number;
  sessions: number;
  activeDays: number;
  elapsedDays: number;
  plannedSessions: number; // from the profile's weekly focus target, scaled to the range
  sessionRate: number | null; // sessions / plannedSessions, 0..100; null when nothing was planned
  averageMinutes: number; // minutes per session
  bestDay: { key: string; minutes: number } | null;
}

export function focusConsistency(state: PlannerState, startKey: string, endKey: string, today: string): FocusConsistency {
  const last = endKey < today ? endKey : today;
  const elapsedDays = Math.max(0, diffDays(startKey, last) + 1);
  const totals = focusRangeTotals(state.focusLog, startKey, last);
  let bestDay: { key: string; minutes: number } | null = null;
  for (let i = 0; i < elapsedDays; i += 1) {
    const key = addDaysKey(startKey, i);
    const m = focusFor(state.focusLog, key).minutes;
    if (m > 0 && (!bestDay || m > bestDay.minutes)) bestDay = { key, minutes: m };
  }
  const weekly = state.profile?.weeklyFocusTarget ?? 0;
  const plannedSessions = weekly > 0 ? Math.round((weekly * elapsedDays) / 7) : 0;
  return {
    minutes: totals.minutes,
    sessions: totals.sessions,
    activeDays: totals.activeDays,
    elapsedDays,
    plannedSessions,
    sessionRate: plannedSessions > 0 ? Math.min(100, Math.round((totals.sessions / plannedSessions) * 100)) : null,
    averageMinutes: totals.sessions > 0 ? Math.round(totals.minutes / totals.sessions) : 0,
    bestDay,
  };
}

export interface GoalConsistency {
  goals: number;
  active: number;
  completed: number;
  milestonesDone: number;
  milestonesTotal: number;
  milestonesDoneInRange: number;
  milestonesOverdue: number;
  recoveryActions: number; // milestones finished after their target date
  onTrack: number;
  needsAttention: number;
  atRisk: number;
  overdue: number;
  velocity: number; // average progress points gained per week in the range, from goal updates
}

export function goalConsistency(state: PlannerState, startKey: string, endKey: string, today: string): GoalConsistency {
  const last = endKey < today ? endKey : today;
  const goals = state.goals.filter((g) => !g.archived);
  const out: GoalConsistency = {
    goals: state.goals.length,
    active: goals.length,
    completed: 0,
    milestonesDone: 0,
    milestonesTotal: 0,
    milestonesDoneInRange: 0,
    milestonesOverdue: 0,
    recoveryActions: 0,
    onTrack: 0,
    needsAttention: 0,
    atRisk: 0,
    overdue: 0,
    velocity: 0,
  };
  let gained = 0;
  let weeks = 0;
  for (const g of goals) {
    const health = goalHealth(g, state.habits, state.habitLog, today);
    if (health.state === 'completed') out.completed += 1;
    else if (health.state === 'on-track') out.onTrack += 1;
    else if (health.state === 'needs-attention') out.needsAttention += 1;
    else if (health.state === 'at-risk') out.atRisk += 1;
    else if (health.state === 'overdue') out.overdue += 1;
    for (const m of g.milestones) {
      out.milestonesTotal += 1;
      if (m.done) out.milestonesDone += 1;
      if (m.done && m.doneDate && m.doneDate >= startKey && m.doneDate <= last) out.milestonesDoneInRange += 1;
      if (m.done && m.dueDate && m.doneDate && m.doneDate > m.dueDate) out.recoveryActions += 1;
      if (!m.done && m.dueDate && m.dueDate < today) out.milestonesOverdue += 1;
    }
    if (g.progressMode === 'numeric' && g.updates && g.updates.length > 0) {
      const target = g.numericTarget ?? 0;
      if (target > 0) {
        const inStart = g.updates.find((u) => u.date >= startKey);
        const before = [...g.updates].filter((u) => u.date < startKey).pop();
        const inEnd = [...g.updates].filter((u) => u.date <= last).pop();
        if (inEnd && (inStart || before)) {
          const from = before?.value ?? 0;
          const deltaPct = ((inEnd.value - from) / target) * 100;
          gained += deltaPct;
          weeks += Math.max(1, (diffDays(startKey, last) + 1) / 7);
        }
      }
    }
  }
  out.velocity = weeks > 0 ? Math.round((gained / weeks) * 10) / 10 : 0;
  return out;
}

/* ------------------------------------------------------------------ */
/* Consistency dashboard ranges                                        */
/* ------------------------------------------------------------------ */

export type ConsistencyRangeKey = '7' | '30' | '90' | 'quarter' | 'year';

export interface ConsistencyRange {
  key: ConsistencyRangeKey;
  label: string;
  startKey: string;
  endKey: string;
}

export function resolveConsistencyRange(key: ConsistencyRangeKey, today: string): ConsistencyRange {
  const d = parseDayKey(today);
  if (key === '7') return { key, label: 'Last 7 days', startKey: addDaysKey(today, -6), endKey: today };
  if (key === '30') return { key, label: 'Last 30 days', startKey: addDaysKey(today, -29), endKey: today };
  if (key === '90') return { key, label: 'Last 90 days', startKey: addDaysKey(today, -89), endKey: today };
  if (key === 'quarter') {
    const q = Math.floor(d.getMonth() / 3);
    const startMonth = q * 3;
    const startKey = dayKey(new Date(d.getFullYear(), startMonth, 1));
    const endKey = dayKey(new Date(d.getFullYear(), startMonth + 3, 0));
    return { key, label: `Q${q + 1} ${d.getFullYear()}`, startKey, endKey };
  }
  return { key, label: `${d.getFullYear()} so far`, startKey: `${d.getFullYear()}-01-01`, endKey: `${d.getFullYear()}-12-31` };
}

export interface ConsistencyReport {
  range: ConsistencyRange;
  habits: HabitConsistency;
  goals: GoalConsistency;
  execution: ExecutionConsistency;
  focus: FocusConsistency;
  // Previous period of the same length, for comparison (null when there is no earlier data window).
  prevHabitRate: number | null;
  prevFocusMinutes: number | null;
}

export function buildConsistencyReport(state: PlannerState, range: ConsistencyRange, today: string): ConsistencyReport {
  const activeHabits = state.habits.filter((h) => !h.archived);
  const habits = habitConsistency(activeHabits, state.habitLog, range.startKey, range.endKey, today);
  const goals = goalConsistency(state, range.startKey, range.endKey, today);
  const execution = executionConsistency(state.tasks, today, range.startKey, range.endKey);
  const focus = focusConsistency(state, range.startKey, range.endKey, today);
  const lenDays = Math.max(1, diffDays(range.startKey, range.endKey) + 1);
  const prevEnd = addDaysKey(range.startKey, -1);
  const prevStart = addDaysKey(prevEnd, -(lenDays - 1));
  const prevHabits = habitConsistency(activeHabits, state.habitLog, prevStart, prevEnd, today);
  const prevFocus = focusRangeTotals(state.focusLog, prevStart, prevEnd);
  return {
    range,
    habits,
    goals,
    execution,
    focus,
    prevHabitRate: prevHabits.scheduled > 0 ? prevHabits.completionRate : null,
    prevFocusMinutes: prevFocus.minutes > 0 ? prevFocus.minutes : null,
  };
}

/* ------------------------------------------------------------------ */
/* Recovery workflow                                                   */
/* ------------------------------------------------------------------ */

export interface RecoverySummary {
  lastActiveKey: string | null; // most recent day with a habit check-in, focus, task done or journal entry
  gapDays: number; // days since the last active day
  needsRecovery: boolean; // gap of 3 days or more
  overdueTasks: Task[];
  dueHabits: { habit: Habit; done: boolean; minimum: string }[];
  atRiskGoals: Goal[];
  message: string;
}

function minimumLabel(h: Habit): string {
  const t = h.type ?? 'binary';
  if (t === 'binary') return 'Just tick it once';
  if (t === 'rating') return 'One quick rating';
  const min = h.minTarget && h.minTarget > 0 ? Math.min(h.minTarget, h.target ?? h.minTarget) : (h.target ?? 1);
  let unit = h.unit || (t === 'duration' ? 'min' : '');
  if (min === 1 && unit.length > 2) {
    if (/[^s]es$/.test(unit)) unit = unit.slice(0, -2);
    else if (/s$/.test(unit) && !/ss$/.test(unit)) unit = unit.slice(0, -1);
  }
  return `${min} ${unit}`.trim();
}

/**
 * Looks back for the last day with any activity. A gap of 3+ days turns on the recovery plan.
 * The summary is neutral: it only describes facts from the data and never blames the user.
 */
export function recoverySummary(state: PlannerState, today: string): RecoverySummary {
  const candidates: string[] = [];
  for (const [key, day] of Object.entries(state.habitLog)) {
    if (Object.values(day).some((e) => !e.skipped && e.value > 0)) candidates.push(key);
  }
  for (const [key, day] of Object.entries(state.focusLog)) {
    if (day.minutes > 0 || day.sessions > 0) candidates.push(key);
  }
  for (const [key, day] of Object.entries(state.routineLog)) {
    if (Object.values(day).some((r) => r.completedAt)) candidates.push(key);
  }
  for (const t of state.tasks) if (t.done && t.doneDate) candidates.push(t.doneDate);
  for (const j of state.journal) candidates.push(j.date);
  const past = candidates.filter((k) => k <= today).sort();
  const lastActiveKey = past.length > 0 ? past[past.length - 1] : null;
  const gapDays = lastActiveKey ? Math.max(0, diffDays(lastActiveKey, today)) : 0;
  const overdueTasks = state.tasks.filter((t) => !t.done && !t.cancelled && t.dueDate && t.dueDate < today);
  const due = state.habits.filter((h) => !h.archived && isScheduledOn(h, today));
  const dueHabits = due.map((habit) => {
    const e = entryOf(state.habitLog, habit.id, today);
    return { habit, done: meetsMinimum(habit, e), minimum: minimumLabel(habit) };
  });
  const atRiskGoals = state.goals.filter((g) => {
    if (g.archived) return false;
    const h = goalHealth(g, state.habits, state.habitLog, today);
    return h.state === 'at-risk' || h.state === 'overdue';
  });
  const needsRecovery = gapDays >= 3 || overdueTasks.length >= 5;
  let message: string;
  if (!needsRecovery) message = 'You are in a steady rhythm. Keep the next step small.';
  else if (gapDays >= 3) message = `It has been ${gapDays} days since your last check-in. That is normal. Start with one minimum step today — nothing is lost.`;
  else message = `You have ${overdueTasks.length} tasks from earlier days still open. Move or cancel them, then pick one thing for today.`;
  return { lastActiveKey, gapDays, needsRecovery, overdueTasks, dueHabits, atRiskGoals, message };
}

/** Smallest useful version of a habit, for the recovery plan. */
export function minimumVersionLabel(h: Habit): string {
  return minimumLabel(h);
}

/* ------------------------------------------------------------------ */
/* Goal attention: which goals get little action                        */
/* ------------------------------------------------------------------ */

export interface GoalAttention {
  goal: Goal;
  lastTouched: string | null; // most recent milestone completion, update, linked habit check-in or task done
  daysQuiet: number;
  quiet: boolean; // 14+ days without any action while the deadline is still ahead
}

export function goalAttention(state: PlannerState, today: string): GoalAttention[] {
  const out: GoalAttention[] = [];
  for (const goal of state.goals) {
    if (goal.archived) continue;
    const pct = goalPercent(goal, state.habits, state.habitLog, today);
    if (pct >= 100) continue;
    const dates: string[] = [];
    for (const m of goal.milestones) if (m.done && m.doneDate) dates.push(m.doneDate);
    for (const u of goal.updates ?? []) dates.push(u.date);
    for (const h of state.habits) {
      if (h.goalId !== goal.id) continue;
      for (const [key, day] of Object.entries(state.habitLog)) {
        if (day[h.id] && !day[h.id].skipped && day[h.id].value > 0) dates.push(key);
      }
    }
    for (const t of state.tasks) if (t.goalId === goal.id && t.done && t.doneDate) dates.push(t.doneDate);
    if (goal.createdAt) dates.push(goal.createdAt);
    const past = dates.filter((d) => d <= today).sort();
    const lastTouched = past.length > 0 ? past[past.length - 1] : null;
    const daysQuiet = lastTouched ? diffDays(lastTouched, today) : 0;
    const quiet = daysQuiet >= 14 && goalDeadlineKey(goal) >= today && goalStartKey(goal, today) <= today;
    out.push({ goal, lastTouched, daysQuiet, quiet });
  }
  return out.sort((a, b) => b.daysQuiet - a.daysQuiet);
}
