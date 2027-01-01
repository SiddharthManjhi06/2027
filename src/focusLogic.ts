import type { FocusDay } from './types';
import { addDaysKey, diffDays } from './habitLogic';
import { dayKey, parseDayKey } from './utils';

/**
 * Focus attribution rules (local calendar days):
 * - A session is stored as one or more time segments (pauses split a session into segments).
 * - Each segment is split at local midnight. Each day gets the minutes actually spent on that day.
 * - Minutes are whole numbers. They are shared by the largest-remainder rule so the total is exact.
 * - A session counts on the local day where the first segment starts.
 * - Nothing is stored for a day with no time.
 */

export interface FocusSegment {
  start: number; // ms timestamp
  end: number; // ms timestamp
}

export interface FocusTotals {
  minutes: number;
  sessions: number;
}

const MS_MIN = 60000;

/** Adds `amount` minutes over local day keys, using the largest-remainder rule. */
function distributeMinutes(msByDay: Map<string, number>, totalMinutes: number): Map<string, number> {
  const out = new Map<string, number>();
  const keys = [...msByDay.keys()].sort();
  const totalMs = keys.reduce((n, k) => n + (msByDay.get(k) ?? 0), 0);
  if (keys.length === 0 || totalMs <= 0 || totalMinutes <= 0) return out;
  const exact = keys.map((key) => ({ key, value: ((msByDay.get(key) ?? 0) / totalMs) * totalMinutes }));
  const floors = exact.map((e) => ({ key: e.key, value: Math.floor(e.value), frac: e.value - Math.floor(e.value) }));
  let left = totalMinutes - floors.reduce((n, f) => n + f.value, 0);
  const order = [...floors].sort((a, b) => b.frac - a.frac);
  for (const f of order) {
    if (left <= 0) break;
    f.value += 1;
    left -= 1;
  }
  for (const f of floors) if (f.value > 0) out.set(f.key, f.value);
  return out;
}

/** Splits segments at local midnight and returns ms per local day key. */
export function segmentMsByDay(segments: FocusSegment[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const seg of segments) {
    const start = Math.min(seg.start, seg.end);
    const end = Math.max(seg.start, seg.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    let cursor = start;
    let guard = 0;
    while (cursor < end && guard < 10000) {
      guard += 1;
      const d = new Date(cursor);
      const nextMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0).getTime();
      const stop = Math.min(end, nextMidnight);
      const key = dayKey(d);
      out.set(key, (out.get(key) ?? 0) + (stop - cursor));
      cursor = stop;
    }
  }
  return out;
}

/** Adds a completed focus session to a focus log. Returns a new log. */
export function addFocusSession(
  log: Record<string, FocusDay>,
  segments: FocusSegment[],
  minutes: number,
  countSession = true,
): Record<string, FocusDay> {
  const next: Record<string, FocusDay> = { ...log };
  const msByDay = segmentMsByDay(segments);
  const keys = [...msByDay.keys()].sort();
  if (keys.length === 0 || minutes <= 0) return next;
  const total = Math.max(1, Math.round(minutes));
  const perDay = distributeMinutes(msByDay, total);
  const sessionDay = keys[0];
  for (const [key, mins] of perDay) {
    const cur = next[key] ?? { minutes: 0, sessions: 0 };
    const add = countSession && key === sessionDay ? 1 : 0;
    next[key] = { minutes: cur.minutes + mins, sessions: cur.sessions + add };
  }
  return next;
}

export function focusFor(log: Record<string, FocusDay> | undefined, key: string): FocusTotals {
  const day = log?.[key];
  if (!day) return { minutes: 0, sessions: 0 };
  return {
    minutes: Number.isFinite(day.minutes) && day.minutes > 0 ? day.minutes : 0,
    sessions: Number.isFinite(day.sessions) && day.sessions > 0 ? day.sessions : 0,
  };
}

export interface FocusPoint {
  key: string;
  label: string;
  minutes: number;
  sessions: number;
}

/** One point per local day, oldest first. */
export function focusDailySeries(log: Record<string, FocusDay>, endKey: string, days: number): FocusPoint[] {
  const out: FocusPoint[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const key = addDaysKey(endKey, -i);
    const t = focusFor(log, key);
    const d = parseDayKey(key);
    out.push({ key, label: `${d.getDate()} ${d.toLocaleDateString('en-GB', { month: 'short' })}`, minutes: t.minutes, sessions: t.sessions });
  }
  return out;
}

/** Groups daily focus totals into weeks (7-day buckets ending on endKey) for long ranges. */
export function focusWeeklySeries(log: Record<string, FocusDay>, endKey: string, weeks: number): FocusPoint[] {
  const out: FocusPoint[] = [];
  for (let w = weeks - 1; w >= 0; w -= 1) {
    const weekEnd = addDaysKey(endKey, -7 * w);
    const weekStart = addDaysKey(weekEnd, -6);
    let minutes = 0;
    let sessions = 0;
    for (let i = 0; i <= 6; i += 1) {
      const t = focusFor(log, addDaysKey(weekStart, i));
      minutes += t.minutes;
      sessions += t.sessions;
    }
    const d = parseDayKey(weekStart);
    out.push({ key: weekStart, label: `${d.getDate()} ${d.toLocaleDateString('en-GB', { month: 'short' })}`, minutes, sessions });
  }
  return out;
}

export function focusRangeTotals(
  log: Record<string, FocusDay>,
  startKey: string,
  endKey: string,
): { minutes: number; sessions: number; activeDays: number } {
  const total = diffDays(startKey, endKey);
  if (total < 0) return { minutes: 0, sessions: 0, activeDays: 0 };
  let minutes = 0;
  let sessions = 0;
  let activeDays = 0;
  for (let i = 0; i <= total; i += 1) {
    const t = focusFor(log, addDaysKey(startKey, i));
    minutes += t.minutes;
    sessions += t.sessions;
    if (t.minutes > 0) activeDays += 1;
  }
  return { minutes, sessions, activeDays };
}

/**
 * Builds a focus log from the old shape (today's totals + six past days) when no focusLog exists.
 * This keeps old saved data without inventing any history.
 */
export function focusLogFromLegacy(today: string, todayMinutes: number, todaySessions: number, past: number[]): Record<string, FocusDay> {
  const out: Record<string, FocusDay> = {};
  const days = past.length > 6 ? past.slice(-6) : past;
  days.forEach((mins, i) => {
    if (mins > 0) out[addDaysKey(today, i - days.length)] = { minutes: Math.round(mins), sessions: 0 };
  });
  if (todayMinutes > 0 || todaySessions > 0) {
    out[today] = { minutes: Math.max(0, Math.round(todayMinutes)), sessions: Math.max(0, Math.round(todaySessions)) };
  }
  return out;
}
