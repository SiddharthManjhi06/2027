import type {
  CustomCategory,
  Habit,
  HabitLog,
  HabitLogEntry,
  HabitSchedule,
  HabitType,
} from './types';
import { HABIT_CATEGORY_COLORS, HABIT_PALETTE } from './types';
import { dayKey, MONTHS, parseDayKey, weekdayIndex } from './utils';
import type { IconName } from './icons';

const MS_DAY = 86400000;

/* ------------------------------------------------------------------ */
/* Dates (all keys are local YYYY-MM-DD strings)                       */
/* ------------------------------------------------------------------ */

export function addDaysKey(key: string, days: number): string {
  const d = parseDayKey(key);
  d.setDate(d.getDate() + days);
  return dayKey(d);
}

/** Whole days from one key to another. Uses UTC noon to avoid DST drift. */
export function diffDays(fromKey: string, toKey: string): number {
  const a = parseDayKey(fromKey);
  const b = parseDayKey(toKey);
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ub - ua) / MS_DAY);
}

export function weekStartKey(key: string): string {
  return addDaysKey(key, -weekdayIndex(parseDayKey(key)));
}

export function todayKey(): string {
  return dayKey(new Date());
}

export function monthShort(key: string): string {
  return MONTHS[parseDayKey(key).getMonth()].slice(0, 3);
}

export function longDate(key: string): string {
  const d = parseDayKey(key);
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
  return `${weekday} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`;
}

/* ------------------------------------------------------------------ */
/* Habit field helpers (safe defaults for older saved habits)          */
/* ------------------------------------------------------------------ */

export function habitType(h: Habit): HabitType {
  return h.type === 'number' || h.type === 'duration' || h.type === 'rating' ? h.type : 'binary';
}

export function habitTarget(h: Habit): number {
  const t = habitType(h);
  if (t === 'rating') return 5;
  const raw = h.target;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  return t === 'duration' ? 20 : 1;
}

export function habitMinTarget(h: Habit): number {
  const t = habitType(h);
  const target = habitTarget(h);
  if (t === 'binary' || t === 'rating') return 1;
  const m = h.minTarget;
  return typeof m === 'number' && Number.isFinite(m) && m > 0 ? Math.min(m, target) : target;
}

export function habitUnit(h: Habit): string {
  if (h.unit && h.unit.trim()) return h.unit.trim();
  return habitType(h) === 'duration' ? 'min' : '';
}

export function habitSchedule(h: Habit): HabitSchedule {
  return h.schedule === 'daily' || h.schedule === 'interval' ? h.schedule : 'weekdays';
}

export function habitCategoryColor(cat: string, custom: CustomCategory[] = []): string {
  const builtin = HABIT_CATEGORY_COLORS[cat];
  if (builtin) return builtin;
  const own = custom.find((c) => c.name === cat)?.color;
  if (own) return own;
  let sum = 0;
  for (let i = 0; i < cat.length; i += 1) sum = (sum + cat.charCodeAt(i) * (i + 3)) % 9973;
  return HABIT_PALETTE[sum % HABIT_PALETTE.length];
}

export const HABIT_ICON_CHOICES: IconName[] = [
  'leaf',
  'book',
  'drop',
  'activity',
  'sun',
  'moon',
  'bed',
  'pen',
  'phone',
  'flame',
  'target',
  'clock',
  'spark',
  'star',
  'check',
  'goals',
  'habits',
];

export function habitIcon(h: Habit): IconName {
  return HABIT_ICON_CHOICES.includes(h.icon as IconName) ? (h.icon as IconName) : 'leaf';
}

/** Fills missing fields and validates a stored habit. Returns null if it has no usable id or name. */
export function sanitiseHabit(raw: unknown): Habit | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id.trim()) return null;
  if (typeof r.name !== 'string' || !r.name.trim()) return null;
  const weekArr = Array.isArray(r.week) ? r.week : [];
  const week = Array.from({ length: 7 }, (_, i) => Boolean(weekArr[i]));
  const rawType = r.type;
  const type: HabitType =
    rawType === 'number' || rawType === 'duration' || rawType === 'rating' ? rawType : 'binary';
  const num = (v: unknown): number | undefined =>
    typeof v === 'number' && Number.isFinite(v) ? v : undefined;
  return {
    id: r.id,
    name: r.name,
    detail: typeof r.detail === 'string' ? r.detail : '',
    cat: typeof r.cat === 'string' && r.cat.trim() ? r.cat : 'Personal Growth',
    week,
    streak: num(r.streak) ?? 0,
    type,
    target: num(r.target) ?? (type === 'duration' ? 20 : type === 'rating' ? 5 : 1),
    unit: typeof r.unit === 'string' ? r.unit : undefined,
    minTarget: num(r.minTarget),
    icon: typeof r.icon === 'string' ? r.icon : 'leaf',
    time: typeof r.time === 'string' && /^\d{2}:\d{2}$/.test(r.time) ? r.time : undefined,
    schedule:
      r.schedule === 'daily' || r.schedule === 'weekdays' || r.schedule === 'interval'
        ? r.schedule
        : 'weekdays',
    intervalDays: num(r.intervalDays) && (r.intervalDays as number) >= 2 ? Math.round(r.intervalDays as number) : 2,
    startDate: typeof r.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.startDate) ? r.startDate : undefined,
    endDate: typeof r.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.endDate) ? r.endDate : undefined,
    pausedUntil:
      typeof r.pausedUntil === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.pausedUntil) ? r.pausedUntil : undefined,
    goalId: typeof r.goalId === 'string' && r.goalId ? r.goalId : undefined,
    afterId: typeof r.afterId === 'string' && r.afterId ? r.afterId : undefined,
    notes: typeof r.notes === 'string' ? r.notes : undefined,
    archived: Boolean(r.archived),
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : undefined,
    graceDays: num(r.graceDays) != null ? Math.min(3, Math.max(0, Math.round(num(r.graceDays) as number))) : 1,
  };
}

/* ------------------------------------------------------------------ */
/* Log helpers                                                         */
/* ------------------------------------------------------------------ */

export function entryOf(log: HabitLog, habitId: string, key: string): HabitLogEntry | undefined {
  return log[key]?.[habitId];
}

export function isSkipped(entry?: HabitLogEntry): boolean {
  return Boolean(entry?.skipped);
}

/** Full target reached. This is what "complete" means in completion stats. */
export function isComplete(h: Habit, entry?: HabitLogEntry): boolean {
  if (!entry || entry.skipped) return false;
  const t = habitType(h);
  if (t === 'binary' || t === 'rating') return entry.value >= 1;
  return entry.value >= habitTarget(h);
}

/** Minimum version reached (or the target itself when no minimum is set). Keeps a streak alive. */
export function meetsMinimum(h: Habit, entry?: HabitLogEntry): boolean {
  if (!entry || entry.skipped) return false;
  const t = habitType(h);
  if (t === 'binary' || t === 'rating') return entry.value >= 1;
  return entry.value >= habitMinTarget(h);
}

/** Value reached the minimum but not the full target (numeric and duration habits only). */
export function isMinimumOnly(h: Habit, entry?: HabitLogEntry): boolean {
  return meetsMinimum(h, entry) && !isComplete(h, entry);
}

export type HabitDayState = 'done' | 'minimum' | 'part' | 'skipped' | 'missed' | 'open' | 'unscheduled' | 'future';

export function dayState(h: Habit, log: HabitLog, key: string, today: string): HabitDayState {
  if (!isScheduledOn(h, key)) return 'unscheduled';
  if (key > today) return 'future';
  const e = entryOf(log, h.id, key);
  if (meetsMinimum(h, e)) return isComplete(h, e) ? 'done' : 'minimum';
  if (isSkipped(e)) return 'skipped';
  if (e && e.value > 0) return 'part';
  return key === today ? 'open' : 'missed';
}

/** Sets a habit's value for one day. Returns a new log; value 0 or less removes the entry. */
export function setLogValue(
  log: HabitLog,
  habitId: string,
  key: string,
  value: number,
  skipped = false,
): HabitLog {
  const day = { ...(log[key] ?? {}) };
  if (!skipped && value <= 0) {
    delete day[habitId];
  } else {
    day[habitId] = skipped ? { value: 0, skipped: true } : { value: Math.round(value * 100) / 100 };
  }
  const next = { ...log };
  if (Object.keys(day).length === 0) delete next[key];
  else next[key] = day;
  return next;
}

/** Removes one habit's entries from the whole log. */
export function removeHabitLog(log: HabitLog, habitId: string): HabitLog {
  const next: HabitLog = {};
  for (const [key, day] of Object.entries(log)) {
    if (!(habitId in day)) {
      next[key] = day;
      continue;
    }
    const copy = { ...day };
    delete copy[habitId];
    if (Object.keys(copy).length > 0) next[key] = copy;
  }
  return next;
}

/** Validates a stored log and keeps only entries for habits that exist. */
export function sanitiseLog(raw: unknown, habits: Habit[]): HabitLog {
  const out: HabitLog = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const ids = new Set(habits.map((h) => h.id));
  for (const [key, day] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !day || typeof day !== 'object' || Array.isArray(day)) continue;
    const clean: Record<string, HabitLogEntry> = {};
    for (const [hid, entry] of Object.entries(day as Record<string, unknown>)) {
      if (!ids.has(hid) || !entry || typeof entry !== 'object') continue;
      const e = entry as Record<string, unknown>;
      const value = typeof e.value === 'number' && Number.isFinite(e.value) && e.value >= 0 ? e.value : 0;
      const skipped = Boolean(e.skipped);
      if (value > 0 || skipped) clean[hid] = skipped ? { value: 0, skipped: true } : { value };
    }
    if (Object.keys(clean).length > 0) out[key] = clean;
  }
  return out;
}

/**
 * Migration for data saved before habitLog existed: the old model only kept this week's ticks
 * (`week: boolean[]`, Monday first). Copy those ticks, up to today, into the log and start the
 * habit at this Monday. No older history is invented.
 */
export function migrateLegacyHabits(habits: Habit[], today: Date = new Date()): { habits: Habit[]; log: HabitLog } {
  const todayK = dayKey(today);
  const monday = weekStartKey(todayK);
  const todayIdx = weekdayIndex(today);
  const log: HabitLog = {};
  const migrated = habits.map((h) => {
    for (let i = 0; i <= todayIdx; i += 1) {
      if (!h.week[i]) continue;
      const key = addDaysKey(monday, i);
      if (!log[key]) log[key] = {};
      log[key][h.id] = { value: habitType(h) === 'rating' ? 1 : habitTarget(h) };
    }
    return { ...h, startDate: h.startDate ?? monday };
  });
  return { habits: migrated, log };
}

/* ------------------------------------------------------------------ */
/* Schedule                                                            */
/* ------------------------------------------------------------------ */

export function isScheduledOn(h: Habit, key: string): boolean {
  if (h.startDate && key < h.startDate) return false;
  if (h.endDate && key > h.endDate) return false;
  if (h.pausedUntil && key <= h.pausedUntil) return false;
  const sched = habitSchedule(h);
  if (sched === 'daily') return true;
  if (sched === 'interval') {
    const start = h.startDate || key;
    const every = Math.max(2, Math.round(h.intervalDays ?? 2));
    return diffDays(start, key) % every === 0;
  }
  return Boolean(h.week[weekdayIndex(parseDayKey(key))]);
}

const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function scheduleLabel(h: Habit): string {
  const sched = habitSchedule(h);
  let base: string;
  if (sched === 'daily') base = 'Every day';
  else if (sched === 'interval') base = `Every ${Math.max(2, Math.round(h.intervalDays ?? 2))} days`;
  else {
    const on = h.week.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
    if (on.length === 0) base = 'No days picked';
    else if (on.length === 7) base = 'Every day';
    else if (on.length === 5 && on.every((i) => i <= 4)) base = 'Weekdays';
    else if (on.length === 2 && on[0] === 5 && on[1] === 6) base = 'Weekends';
    else base = on.map((i) => WEEKDAY_SHORT[i]).join(', ');
  }
  if (h.pausedUntil && h.pausedUntil >= todayKey()) {
    base += ` · paused to ${parseDayKey(h.pausedUntil).getDate()} ${monthShort(h.pausedUntil)}`;
  }
  return base;
}

/** A list of habits that are due today, with habits that carry a time first. */
export function scheduledToday(habits: Habit[], key: string): Habit[] {
  return habits
    .filter((h) => !h.archived && isScheduledOn(h, key))
    .sort((a, b) => {
      if (a.time && b.time) return a.time.localeCompare(b.time);
      if (a.time) return -1;
      if (b.time) return 1;
      return a.name.localeCompare(b.name);
    });
}

/* ------------------------------------------------------------------ */
/* Streaks and stats                                                   */
/* ------------------------------------------------------------------ */

export interface HabitStats {
  current: number;
  longest: number;
  doneDays: number; // met the minimum (full target or minimum version)
  fullDays: number; // reached the full target
  scheduledDays: number; // elapsed scheduled days, including today
  missedDays: number;
  skippedDays: number;
  consistency: number; // 0..100, doneDays / scheduledDays
}

/**
 * Streak rule: count scheduled days that met the target (or the minimum version).
 * Today still open does not break a streak. A planned rest or skip does not break it.
 * Grace days are configurable per habit (`graceDays`, default 1). Up to that many missed scheduled
 * days in a row keep the chain; one more missed day restarts it. 0 grace days means any miss restarts it.
 */
export function habitStats(h: Habit, log: HabitLog, today: string): HabitStats {
  const graceDays = typeof h.graceDays === 'number' && Number.isFinite(h.graceDays) ? Math.min(3, Math.max(0, Math.round(h.graceDays))) : 1;
  let startKey = h.startDate || '';
  if (!startKey) {
    // Fall back to the first day this habit appears in the log, or today.
    const keys = Object.keys(log)
      .filter((k) => log[k] && h.id in log[k])
      .sort();
    startKey = keys[0] ?? today;
  }
  const endKey = today;
  const total = diffDays(startKey, endKey);
  let run = 0;
  let best = 0;
  let missedRun = 0;
  let doneDays = 0;
  let fullDays = 0;
  let scheduledDays = 0;
  let missedDays = 0;
  let skippedDays = 0;

  if (total < 0) {
    return { current: 0, longest: 0, doneDays: 0, fullDays: 0, scheduledDays: 0, missedDays: 0, skippedDays: 0, consistency: 0 };
  }

  for (let i = 0; i <= total; i += 1) {
    const key = addDaysKey(startKey, i);
    if (!isScheduledOn(h, key)) continue;
    scheduledDays += 1;
    const e = entryOf(log, h.id, key);
    if (meetsMinimum(h, e)) {
      doneDays += 1;
      if (isComplete(h, e)) fullDays += 1;
      run += 1;
      missedRun = 0;
      if (run > best) best = run;
    } else if (isSkipped(e)) {
      skippedDays += 1;
      missedRun = 0;
    } else if (key < today) {
      missedDays += 1;
      missedRun += 1;
      if (missedRun > graceDays) run = 0;
    }
  }

  const consistency = scheduledDays > 0 ? Math.round((doneDays / scheduledDays) * 100) : 0;
  return { current: run, longest: best, doneDays, fullDays, scheduledDays, missedDays, skippedDays, consistency };
}

export interface RangeSummary {
  scheduled: number; // habit-days due (up to today)
  done: number; // habit-days that met the minimum
  full: number; // habit-days that reached the full target
  skipped: number;
  missed: number;
  consistency: number; // 0..100
  perfectDays: number; // days where every due habit was done or rested
  activeDays: number; // days with at least one done habit
}

export function rangeSummary(
  habits: Habit[],
  log: HabitLog,
  startKey: string,
  endKey: string,
  today: string,
): RangeSummary {
  const last = endKey < today ? endKey : today;
  const total = diffDays(startKey, last);
  let scheduled = 0;
  let done = 0;
  let full = 0;
  let skipped = 0;
  let missed = 0;
  let perfectDays = 0;
  let activeDays = 0;
  if (total < 0) {
    return { scheduled, done, full, skipped, missed, consistency: 0, perfectDays, activeDays };
  }
  for (let i = 0; i <= total; i += 1) {
    const key = addDaysKey(startKey, i);
    let due = 0;
    let ok = 0;
    let missedToday = 0;
    for (const h of habits) {
      if (!isScheduledOn(h, key)) continue;
      due += 1;
      scheduled += 1;
      const e = entryOf(log, h.id, key);
      if (meetsMinimum(h, e)) {
        done += 1;
        ok += 1;
        if (isComplete(h, e)) full += 1;
      } else if (isSkipped(e)) {
        skipped += 1;
        ok += 1;
      } else if (key < today) {
        missed += 1;
        missedToday += 1;
      }
    }
    if (due > 0 && ok > 0 && missedToday === 0) perfectDays += 1;
    if (due > 0 && ok > 0) activeDays += 1;
  }
  const consistency = scheduled > 0 ? Math.round((done / scheduled) * 100) : 0;
  return { scheduled, done, full, skipped, missed, consistency, perfectDays, activeDays };
}

export interface HabitRangeStats {
  scheduled: number;
  done: number;
  full: number;
  skipped: number;
  missed: number;
  consistency: number;
}

export function habitRangeStats(
  h: Habit,
  log: HabitLog,
  startKey: string,
  endKey: string,
  today: string,
): HabitRangeStats {
  const last = endKey < today ? endKey : today;
  const total = diffDays(startKey, last);
  let scheduled = 0;
  let done = 0;
  let full = 0;
  let skipped = 0;
  let missed = 0;
  for (let i = 0; i <= total; i += 1) {
    const key = addDaysKey(startKey, i);
    if (!isScheduledOn(h, key)) continue;
    scheduled += 1;
    const e = entryOf(log, h.id, key);
    if (meetsMinimum(h, e)) {
      done += 1;
      if (isComplete(h, e)) full += 1;
    } else if (isSkipped(e)) skipped += 1;
    else if (key < today) missed += 1;
  }
  return { scheduled, done, full, skipped, missed, consistency: scheduled > 0 ? Math.round((done / scheduled) * 100) : 0 };
}

/* ------------------------------------------------------------------ */
/* Series for charts                                                   */
/* ------------------------------------------------------------------ */

export interface PeriodPoint {
  startKey: string;
  endKey: string;
  label: string;
  fullLabel: string;
  rate: number; // 0..100
  done: number;
  scheduled: number;
  isCurrent: boolean;
  elapsed: boolean;
}

export function weeklySeries(habits: Habit[], log: HabitLog, today: string, count: number): PeriodPoint[] {
  const currentStart = weekStartKey(today);
  const points: PeriodPoint[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const start = addDaysKey(currentStart, -7 * i);
    const end = addDaysKey(start, 6);
    const s = rangeSummary(habits, log, start, end, today);
    points.push({
      startKey: start,
      endKey: end,
      label: i === 0 ? 'Now' : `${parseDayKey(start).getDate()} ${monthShort(start)}`,
      fullLabel: `${parseDayKey(start).getDate()} ${monthShort(start)} – ${parseDayKey(end).getDate()} ${monthShort(end)}`,
      rate: s.consistency,
      done: s.done,
      scheduled: s.scheduled,
      isCurrent: i === 0,
      elapsed: start <= today,
    });
  }
  return points;
}

export function monthlySeries(habits: Habit[], log: HabitLog, today: string, count: number, year?: number): PeriodPoint[] {
  const now = parseDayKey(today);
  const points: PeriodPoint[] = [];
  if (year != null) {
    for (let m = 0; m < 12; m += 1) {
      const start = `${year}-${String(m + 1).padStart(2, '0')}-01`;
      const endDate = new Date(year, m + 1, 0);
      const end = dayKey(endDate);
      const s = rangeSummary(habits, log, start, end, today);
      points.push({
        startKey: start,
        endKey: end,
        label: MONTHS[m].slice(0, 3),
        fullLabel: `${MONTHS[m]} ${year}`,
        rate: s.consistency,
        done: s.done,
        scheduled: s.scheduled,
        isCurrent: today >= start && today <= end,
        elapsed: start <= today,
      });
    }
    return points;
  }
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const start = dayKey(d);
    const end = dayKey(new Date(d.getFullYear(), d.getMonth() + 1, 0));
    const s = rangeSummary(habits, log, start, end, today);
    points.push({
      startKey: start,
      endKey: end,
      label: `${MONTHS[d.getMonth()].slice(0, 3)}${d.getMonth() === 0 ? ` ’${String(d.getFullYear()).slice(2)}` : ''}`,
      fullLabel: `${MONTHS[d.getMonth()]} ${d.getFullYear()}`,
      rate: s.consistency,
      done: s.done,
      scheduled: s.scheduled,
      isCurrent: i === 0,
      elapsed: true,
    });
  }
  return points;
}

export interface WeekdayPoint {
  weekday: number;
  label: string;
  rate: number;
  done: number;
  scheduled: number;
}

export function weekdayStats(habits: Habit[], log: HabitLog, today: string, days = 56): WeekdayPoint[] {
  const start = addDaysKey(today, -(days - 1));
  const agg = Array.from({ length: 7 }, () => ({ done: 0, scheduled: 0 }));
  const total = diffDays(start, today);
  for (let i = 0; i <= total; i += 1) {
    const key = addDaysKey(start, i);
    const wd = weekdayIndex(parseDayKey(key));
    for (const h of habits) {
      if (!isScheduledOn(h, key)) continue;
      agg[wd].scheduled += 1;
      if (meetsMinimum(h, entryOf(log, h.id, key))) agg[wd].done += 1;
    }
  }
  return agg.map((a, wd) => ({
    weekday: wd,
    label: WEEKDAY_SHORT[wd],
    rate: a.scheduled > 0 ? Math.round((a.done / a.scheduled) * 100) : 0,
    done: a.done,
    scheduled: a.scheduled,
  }));
}

/* ------------------------------------------------------------------ */
/* Heatmaps                                                            */
/* ------------------------------------------------------------------ */

export interface HeatDay {
  key: string;
  inRange: boolean;
  future: boolean;
  level: 0 | 1 | 2 | 3 | 4;
  scheduled: number;
  done: number;
}

/** Level from the share of due habits that were done: 0 none, 1 up to 25%, 2 up to 50%, 3 up to 75%, 4 above 75%. */
function heatLevel(done: number, scheduled: number): 0 | 1 | 2 | 3 | 4 {
  if (scheduled <= 0 || done <= 0) return 0;
  const share = done / scheduled;
  if (share <= 0.25) return 1;
  if (share <= 0.5) return 2;
  if (share <= 0.75) return 3;
  return 4;
}

/** Week columns (Monday first) from startKey to endKey, padded to full weeks. */
export function aggregateHeatmap(
  habits: Habit[],
  log: HabitLog,
  startKey: string,
  endKey: string,
  today: string,
): HeatDay[][] {
  const first = addDaysKey(startKey, -weekdayIndex(parseDayKey(startKey)));
  const last = addDaysKey(endKey, 6 - weekdayIndex(parseDayKey(endKey)));
  const columns: HeatDay[][] = [];
  const weeks = Math.floor(diffDays(first, last) / 7) + 1;
  for (let w = 0; w < weeks; w += 1) {
    const col: HeatDay[] = [];
    for (let d = 0; d < 7; d += 1) {
      const key = addDaysKey(first, w * 7 + d);
      const inRange = key >= startKey && key <= endKey;
      const future = key > today;
      let scheduled = 0;
      let done = 0;
      if (inRange && !future) {
        for (const h of habits) {
          if (!isScheduledOn(h, key)) continue;
          scheduled += 1;
          if (meetsMinimum(h, entryOf(log, h.id, key))) done += 1;
        }
      }
      col.push({ key, inRange, future, level: future ? 0 : heatLevel(done, scheduled), scheduled, done });
    }
    columns.push(col);
  }
  return columns;
}

export interface HabitHeatCell {
  key: string;
  state: 'none' | 'unscheduled' | 'future' | 'done' | 'minimum' | 'part' | 'skipped' | 'missed' | 'open';
}

/** Week columns for one habit, ending in the week that holds endKey. */
export function habitHeatmap(h: Habit, log: HabitLog, endKey: string, weeks: number, today: string): HabitHeatCell[][] {
  const lastMonday = weekStartKey(endKey);
  const columns: HabitHeatCell[][] = [];
  for (let w = weeks - 1; w >= 0; w -= 1) {
    const monday = addDaysKey(lastMonday, -7 * w);
    const col: HabitHeatCell[] = [];
    for (let d = 0; d < 7; d += 1) {
      const key = addDaysKey(monday, d);
      col.push({ key, state: dayState(h, log, key, today) });
    }
    columns.push(col);
  }
  return columns;
}

/* ------------------------------------------------------------------ */
/* Analytics helpers                                                   */
/* ------------------------------------------------------------------ */

export interface HabitInsight {
  habit: Habit;
  stats: HabitStats;
  recentRate: number; // last 28 days, 0..100
  prevRate: number; // the 28 days before that, 0..100
  delta: number; // recentRate - prevRate
  recentScheduled: number;
  prevScheduled: number;
}

export function habitInsights(habits: Habit[], log: HabitLog, today: string): HabitInsight[] {
  const recentStart = addDaysKey(today, -27);
  const prevEnd = addDaysKey(today, -28);
  const prevStart = addDaysKey(today, -55);
  return habits.map((habit) => {
    const stats = habitStats(habit, log, today);
    const recent = habitRangeStats(habit, log, recentStart, today, today);
    const prev = habitRangeStats(habit, log, prevStart, prevEnd, today);
    return {
      habit,
      stats,
      recentRate: recent.consistency,
      prevRate: prev.consistency,
      delta: recent.scheduled > 0 && prev.scheduled > 0 ? recent.consistency - prev.consistency : 0,
      recentScheduled: recent.scheduled,
      prevScheduled: prev.scheduled,
    };
  });
}

export interface CategoryShare {
  cat: string;
  color: string;
  habits: number;
  done: number;
  scheduled: number;
  rate: number;
}

export function categoryBreakdown(
  habits: Habit[],
  log: HabitLog,
  today: string,
  custom: CustomCategory[],
  days = 28,
): CategoryShare[] {
  const start = addDaysKey(today, -(days - 1));
  const map = new Map<string, CategoryShare>();
  for (const h of habits) {
    const s = habitRangeStats(h, log, start, today, today);
    const cur =
      map.get(h.cat) ??
      ({ cat: h.cat, color: habitCategoryColor(h.cat, custom), habits: 0, done: 0, scheduled: 0, rate: 0 } as CategoryShare);
    cur.habits += 1;
    cur.done += s.done;
    cur.scheduled += s.scheduled;
    map.set(h.cat, cur);
  }
  return [...map.values()]
    .map((c) => ({ ...c, rate: c.scheduled > 0 ? Math.round((c.done / c.scheduled) * 100) : 0 }))
    .sort((a, b) => b.done - a.done);
}

export function bestMonth(habits: Habit[], log: HabitLog, today: string): { label: string; rate: number } | null {
  const series = monthlySeries(habits, log, today, 12).filter((m) => m.scheduled >= 5);
  if (series.length === 0) return null;
  const best = [...series].sort((a, b) => b.rate - a.rate || b.done - a.done)[0];
  return { label: best.fullLabel, rate: best.rate };
}

/** Habits that missed several scheduled days in the last 14 days, with a gentle recovery option. */
export interface RecoverySuggestion {
  habit: Habit;
  missed: number;
  done: number;
  kind: 'smaller' | 'pause';
  smallerTarget?: number;
}

export function recoveryCandidates(habits: Habit[], log: HabitLog, today: string): RecoverySuggestion[] {
  const start = addDaysKey(today, -14);
  const out: RecoverySuggestion[] = [];
  for (const h of habits) {
    if (h.archived) continue;
    let missed = 0;
    let done = 0;
    const total = diffDays(start, today);
    for (let i = 0; i < total; i += 1) {
      const key = addDaysKey(start, i);
      if (!isScheduledOn(h, key)) continue;
      const e = entryOf(log, h.id, key);
      if (meetsMinimum(h, e) || isSkipped(e)) done += 1;
      else missed += 1;
    }
    if (missed >= 3 && missed > done) {
      const t = habitType(h);
      if ((t === 'number' || t === 'duration') && habitTarget(h) > 2) {
        out.push({ habit: h, missed, done, kind: 'smaller', smallerTarget: Math.max(1, Math.ceil(habitTarget(h) / 2)) });
      } else {
        out.push({ habit: h, missed, done, kind: 'pause' });
      }
    }
  }
  return out.sort((a, b) => b.missed - a.missed);
}

/* ------------------------------------------------------------------ */
/* Templates                                                           */
/* ------------------------------------------------------------------ */

export interface TemplateHabit {
  name: string;
  detail: string;
  cat: string;
  type: HabitType;
  target?: number;
  unit?: string;
  minTarget?: number;
  icon: string;
  time?: string;
  week: boolean[];
}

export interface HabitTemplate {
  id: string;
  name: string;
  blurb: string;
  icon: string;
  habits: TemplateHabit[];
}

const ALL_DAYS = [true, true, true, true, true, true, true];
const WEEKDAYS = [true, true, true, true, true, false, false];

export const HABIT_TEMPLATES: HabitTemplate[] = [
  {
    id: 'morning',
    name: 'Healthy morning',
    blurb: 'Start slow, wake the body, and set one clear intention.',
    icon: 'sun',
    habits: [
      { name: 'Glass of water on waking', detail: 'Before the first coffee', cat: 'Health', type: 'number', target: 1, unit: 'glass', icon: 'drop', time: '07:00', week: ALL_DAYS },
      { name: 'Ten minutes of daylight', detail: 'Step outside or open the curtains wide', cat: 'Health', type: 'duration', target: 10, unit: 'min', minTarget: 5, icon: 'sun', time: '07:15', week: WEEKDAYS },
      { name: 'Write one intention', detail: 'One line for the day', cat: 'Personal Growth', type: 'binary', icon: 'pen', time: '08:00', week: WEEKDAYS },
    ],
  },
  {
    id: 'sleep',
    name: 'Better sleep',
    blurb: 'A gentle wind-down that tells your body the day is done.',
    icon: 'bed',
    habits: [
      { name: 'Screens away 30 minutes before bed', detail: 'Phone charges in another room', cat: 'Sleep', type: 'binary', icon: 'phone', time: '22:30', week: ALL_DAYS },
      { name: 'Lights out on time', detail: 'Aim for eight hours in bed', cat: 'Sleep', type: 'binary', icon: 'bed', time: '23:00', week: ALL_DAYS },
      { name: 'Rate my sleep', detail: '1 = poor, 5 = deep rest', cat: 'Sleep', type: 'rating', icon: 'moon', time: '07:05', week: ALL_DAYS },
    ],
  },
  {
    id: 'fitness',
    name: 'Fitness beginner',
    blurb: 'Three short sessions a week. Easy enough to keep.',
    icon: 'activity',
    habits: [
      { name: 'Strength session', detail: '30 minutes, any pace', cat: 'Fitness', type: 'duration', target: 30, unit: 'min', minTarget: 10, icon: 'activity', time: '17:30', week: [true, false, true, false, true, false, false] },
      { name: 'Walk after lunch', detail: '15 minutes outside', cat: 'Fitness', type: 'duration', target: 15, unit: 'min', minTarget: 5, icon: 'sun', time: '13:00', week: ALL_DAYS },
      { name: 'Stretch before bed', detail: 'Five quiet minutes', cat: 'Fitness', type: 'duration', target: 5, unit: 'min', icon: 'leaf', time: '21:45', week: ALL_DAYS },
    ],
  },
  {
    id: 'study',
    name: 'Study discipline',
    blurb: 'Short, focused blocks on weekdays.',
    icon: 'book',
    habits: [
      { name: 'Deep study block', detail: 'One topic, no phone', cat: 'Education', type: 'duration', target: 45, unit: 'min', minTarget: 15, icon: 'book', time: '18:00', week: WEEKDAYS },
      { name: 'Review yesterday’s notes', detail: 'Ten minutes is enough', cat: 'Education', type: 'duration', target: 10, unit: 'min', minTarget: 5, icon: 'pen', time: '17:30', week: WEEKDAYS },
      { name: 'No phone during study', detail: 'Phone in another room', cat: 'Education', type: 'binary', icon: 'phone', week: WEEKDAYS },
    ],
  },
  {
    id: 'reading',
    name: 'Reading challenge',
    blurb: 'A few pages a day add up to a shelf of books.',
    icon: 'goals',
    habits: [
      { name: 'Read 20 pages', detail: 'Paper book, before any screen', cat: 'Personal Growth', type: 'number', target: 20, unit: 'pages', minTarget: 2, icon: 'book', time: '21:30', week: ALL_DAYS },
      { name: 'Note one idea from reading', detail: 'A sentence in your own words', cat: 'Personal Growth', type: 'binary', icon: 'pen', time: '22:00', week: ALL_DAYS },
    ],
  },
  {
    id: 'detox',
    name: 'Digital detox',
    blurb: 'Small boundaries that give your attention back.',
    icon: 'phone',
    habits: [
      { name: 'No phone in the first hour', detail: 'After waking, until breakfast ends', cat: 'Mindfulness', type: 'binary', icon: 'phone', time: '08:00', week: ALL_DAYS },
      { name: 'No screens at meals', detail: 'Phone stays in another room', cat: 'Mindfulness', type: 'binary', icon: 'check', week: ALL_DAYS },
      { name: 'Phone out of the bedroom', detail: 'Charge it in the kitchen', cat: 'Sleep', type: 'binary', icon: 'bed', time: '22:00', week: ALL_DAYS },
    ],
  },
  {
    id: 'mind',
    name: 'Mental wellness',
    blurb: 'Quiet the noise and notice how you feel.',
    icon: 'leaf',
    habits: [
      { name: 'Meditate', detail: 'Ten minutes, any style', cat: 'Mindfulness', type: 'duration', target: 10, unit: 'min', minTarget: 2, icon: 'leaf', time: '07:30', week: ALL_DAYS },
      { name: 'Three lines in a journal', detail: 'What happened, what you felt, what you need', cat: 'Mindfulness', type: 'binary', icon: 'pen', time: '22:15', week: ALL_DAYS },
      { name: 'Rate my mood', detail: '1 = heavy, 5 = radiant', cat: 'Mindfulness', type: 'rating', icon: 'sun', time: '20:30', week: ALL_DAYS },
    ],
  },
  {
    id: 'productivity',
    name: 'Productivity',
    blurb: 'One clear plan and one honest finish each workday.',
    icon: 'target',
    habits: [
      { name: 'Plan tomorrow before closing work', detail: 'Three tasks, in order', cat: 'Career', type: 'binary', icon: 'pen', time: '17:45', week: WEEKDAYS },
      { name: 'One deep work block', detail: '50 minutes without messages', cat: 'Career', type: 'duration', target: 50, unit: 'min', minTarget: 25, icon: 'target', time: '09:30', week: WEEKDAYS },
      { name: 'Inbox zero, gently', detail: 'Clear or schedule every message', cat: 'Career', type: 'binary', icon: 'check', time: '16:30', week: WEEKDAYS },
    ],
  },
  {
    id: 'money',
    name: 'Financial discipline',
    blurb: 'Small money habits that build a calm cushion.',
    icon: 'receipt',
    habits: [
      { name: 'Log today’s spending', detail: 'Every rupee, one minute', cat: 'Finance', type: 'binary', icon: 'receipt', time: '21:00', week: ALL_DAYS },
      { name: 'No unplanned purchase', detail: 'Wait a day before buying', cat: 'Finance', type: 'binary', icon: 'check', time: '20:30', week: ALL_DAYS },
      { name: 'Weekly money check-in', detail: 'Look at the numbers without judgement', cat: 'Finance', type: 'binary', icon: 'calendar', time: '10:00', week: [false, false, false, false, false, false, true] },
    ],
  },
  {
    id: 'growth',
    name: 'Self-development',
    blurb: 'A daily practice of learning and showing up.',
    icon: 'spark',
    habits: [
      { name: 'Learn one new thing', detail: 'A fact, a word, a skill', cat: 'Personal Growth', type: 'binary', icon: 'spark', time: '19:00', week: ALL_DAYS },
      { name: 'Practice a skill', detail: 'Fifteen minutes of deliberate practice', cat: 'Personal Growth', type: 'duration', target: 15, unit: 'min', minTarget: 5, icon: 'target', time: '18:00', week: ALL_DAYS },
      { name: 'Call or message one person', detail: 'A real conversation', cat: 'Relationships', type: 'binary', icon: 'phone', time: '19:30', week: [false, false, true, false, true, true, false] },
    ],
  },
];
