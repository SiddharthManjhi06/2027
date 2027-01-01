import type { PlannerSettings, PlannerState } from './types';
import { entryOf, isComplete, isSkipped, meetsMinimum, scheduledToday } from './habitLogic';
import { routinesOn, runOf, routineProgress } from './routineLogic';
import { closingGoals } from './goalLogic';
import { dayKey, pad2 } from './utils';

/* ------------------------------------------------------------------ */
/* Reminder preferences and due cues                                   */
/* ------------------------------------------------------------------ */

export type ReminderKind = 'habit' | 'routine' | 'goal' | 'daily-review' | 'weekly-review';

export interface Reminder {
  /** stable id for one day, used to prevent repeat notifications */
  id: string;
  kind: ReminderKind;
  title: string;
  body: string;
}

export const DAILY_REVIEW_TIME = '21:30';
export const WEEKLY_REVIEW_TIME = '18:00';
const WINDOW_MINUTES = 10;

export function hhmmToMinutes(value: string): number {
  const m = /^(\d{2}):(\d{2})$/.exec(value);
  if (!m) return 0;
  return Math.min(23, Number(m[1])) * 60 + Math.min(59, Number(m[2]));
}

/** Quiet hours may cross midnight (e.g. 22:00 to 07:00). */
export function inQuietHours(nowMinutes: number, quietStart: string, quietEnd: string): boolean {
  const s = hhmmToMinutes(quietStart);
  const e = hhmmToMinutes(quietEnd);
  if (s === e) return false;
  if (s < e) return nowMinutes >= s && nowMinutes < e;
  return nowMinutes >= s || nowMinutes < e;
}

function inWindow(nowMinutes: number, at: string): boolean {
  const start = hhmmToMinutes(at);
  return nowMinutes >= start && nowMinutes < start + WINDOW_MINUTES;
}

/**
 * Returns the reminders that are due at `now` (in the 10-minute window after their time).
 * It respects the quiet hours and the per-type switches. Permission is handled by the caller.
 */
export function dueReminders(state: PlannerState, now: Date = new Date()): Reminder[] {
  const settings: PlannerSettings = state.settings;
  const prefs = settings.reminders;
  if (!prefs.enabled) return [];
  const today = dayKey(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  if (inQuietHours(nowMin, prefs.quietStart, prefs.quietEnd)) return [];
  const out: Reminder[] = [];

  if (prefs.habits) {
    for (const h of scheduledToday(state.habits, today)) {
      if (!h.time || !inWindow(nowMin, h.time)) continue;
      const entry = entryOf(state.habitLog, h.id, today);
      if (meetsMinimum(h, entry) || isComplete(h, entry) || isSkipped(entry)) continue;
      out.push({
        id: `${today}:habit:${h.id}:${h.time}`,
        kind: 'habit',
        title: h.name,
        body: `Planned for ${h.time}. One small step is enough.`,
      });
    }
  }

  if (prefs.routines) {
    for (const r of routinesOn(state.routines, today)) {
      if (!r.time || !inWindow(nowMin, r.time)) continue;
      const run = runOf(state.routineLog, today, r.id);
      const p = routineProgress(r, run);
      if (p.complete) continue;
      out.push({
        id: `${today}:routine:${r.id}:${r.time}`,
        kind: 'routine',
        title: r.name,
        body: p.done > 0 ? `${p.done} of ${p.total} steps done. Continue when ready.` : `${r.steps.length} ${r.steps.length === 1 ? 'step' : 'steps'} planned for ${r.time}.`,
      });
    }
  }

  if (prefs.goals) {
    for (const c of closingGoals(state.goals, state.habits, state.habitLog, today, 3)) {
      const due = c.daysLeft === 0 ? 'today' : c.daysLeft === 1 ? 'tomorrow' : `in ${c.daysLeft} days`;
      out.push({
        id: `${today}:goal:${c.goal.id}`,
        kind: 'goal',
        title: `Goal deadline ${due}`,
        body: `“${c.goal.title}” is at ${c.pct}%.`,
      });
    }
  }

  if (prefs.dailyReview && inWindow(nowMin, DAILY_REVIEW_TIME)) {
    const due = scheduledToday(state.habits, today);
    const done = due.filter((h) => meetsMinimum(h, entryOf(state.habitLog, h.id, today)) || isSkipped(entryOf(state.habitLog, h.id, today))).length;
    out.push({
      id: `${today}:review:daily`,
      kind: 'daily-review',
      title: 'A quiet daily review',
      body: due.length > 0 ? `${done} of ${due.length} habits done today. Write a few lines in the journal if you like.` : 'Write a few lines in the journal if you like.',
    });
  }

  if (prefs.weeklyReview && now.getDay() === 0 && inWindow(nowMin, WEEKLY_REVIEW_TIME)) {
    out.push({
      id: `${today}:review:weekly`,
      kind: 'weekly-review',
      title: 'Weekly review',
      body: 'Look back at the week on the Insights page, or start a weekly review in the journal.',
    });
  }

  return out;
}

/** Source for the once-per-day marker kept in localStorage. */
export function reminderStorageKey(today: string): string {
  return `northlight-2027-reminders-${today}`;
}

export function formatReminderTime(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}
