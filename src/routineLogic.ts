import type { Routine, RoutineLog, RoutineRun, RoutineStep } from './types';
import { HABIT_PALETTE } from './types';
import { addDaysKey, diffDays } from './habitLogic';
import { dayKey, parseDayKey, uid, weekdayIndex } from './utils';

/* ------------------------------------------------------------------ */
/* Routines (pure logic)                                               */
/* ------------------------------------------------------------------ */

export const ROUTINE_COLORS = HABIT_PALETTE;

export interface RoutineTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;
  steps: { title: string; minutes: number }[];
}

export const ROUTINE_TEMPLATES: RoutineTemplate[] = [
  {
    id: 'morning',
    name: 'Morning routine',
    description: 'A calm start that sets the tone for the day.',
    icon: 'sun',
    steps: [
      { title: 'Drink a glass of water', minutes: 2 },
      { title: 'Stretch and breathe', minutes: 5 },
      { title: 'Ten minutes of daylight', minutes: 10 },
      { title: 'Plan the top three', minutes: 5 },
    ],
  },
  {
    id: 'evening',
    name: 'Evening wind-down',
    description: 'Tell your body the day is done.',
    icon: 'moon',
    steps: [
      { title: 'Tidy the desk', minutes: 5 },
      { title: 'Screens away', minutes: 5 },
      { title: 'Three lines in the journal', minutes: 10 },
      { title: 'Lights out', minutes: 5 },
    ],
  },
  {
    id: 'study',
    name: 'Study routine',
    description: 'Clear desk, clear head, one focused block.',
    icon: 'book',
    steps: [
      { title: 'Clear the desk', minutes: 3 },
      { title: 'Phone in another room', minutes: 2 },
      { title: 'Deep study block', minutes: 45 },
      { title: 'Review the notes', minutes: 5 },
    ],
  },
  {
    id: 'workout',
    name: 'Workout',
    description: 'Warm up, work, cool down.',
    icon: 'activity',
    steps: [
      { title: 'Warm up', minutes: 5 },
      { title: 'Strength or cardio', minutes: 25 },
      { title: 'Stretch', minutes: 5 },
    ],
  },
  {
    id: 'work',
    name: 'Work start',
    description: 'Begin the workday with one clear plan.',
    icon: 'target',
    steps: [
      { title: 'Scan messages for five minutes', minutes: 5 },
      { title: 'Pick the top three', minutes: 5 },
      { title: 'One deep work block', minutes: 50 },
    ],
  },
];

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

export function sanitiseRoutine(raw: unknown): Routine | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
  if (typeof raw.name !== 'string' || !raw.name.trim()) return null;
  const rawDays = Array.isArray(raw.days) ? raw.days : [];
  const days = Array.from({ length: 7 }, (_, i) => (rawDays.length === 0 ? true : Boolean(rawDays[i])));
  const steps: RoutineStep[] = [];
  if (Array.isArray(raw.steps)) {
    for (const s of raw.steps) {
      if (!isRecord(s)) continue;
      if (typeof s.id !== 'string' || typeof s.title !== 'string' || !s.title.trim()) continue;
      const step: RoutineStep = { id: s.id, title: s.title.trim() };
      if (typeof s.habitId === 'string' && s.habitId) step.habitId = s.habitId;
      if (typeof s.minutes === 'number' && Number.isFinite(s.minutes) && s.minutes > 0) step.minutes = Math.min(600, Math.round(s.minutes));
      steps.push(step);
    }
  }
  const color = typeof raw.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.color) ? raw.color : HABIT_PALETTE[0];
  const time = typeof raw.time === 'string' && /^\d{2}:\d{2}$/.test(raw.time) ? raw.time : undefined;
  return {
    id: raw.id,
    name: raw.name.trim().slice(0, 60),
    description: typeof raw.description === 'string' ? raw.description.slice(0, 160) : '',
    icon: typeof raw.icon === 'string' ? raw.icon : 'sun',
    color,
    days,
    time,
    duration: typeof raw.duration === 'number' && Number.isFinite(raw.duration) && raw.duration > 0 ? Math.round(raw.duration) : undefined,
    steps,
    notes: typeof raw.notes === 'string' ? raw.notes : undefined,
    archived: Boolean(raw.archived),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : undefined,
  };
}

export function sanitiseRoutineLog(raw: unknown, routines: Routine[]): RoutineLog {
  const out: RoutineLog = {};
  if (!isRecord(raw)) return out;
  const valid = new Map(routines.map((r) => [r.id, new Set(r.steps.map((s) => s.id))]));
  for (const [key, day] of Object.entries(raw)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !isRecord(day)) continue;
    const cleanDay: Record<string, RoutineRun> = {};
    for (const [rid, run] of Object.entries(day)) {
      const stepIds = valid.get(rid);
      if (!stepIds || !isRecord(run)) continue;
      const pick = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && stepIds.has(x)) : []);
      const clean: RoutineRun = { done: [...new Set(pick(run.done))], skipped: [...new Set(pick(run.skipped))] };
      if (typeof run.startedAt === 'number' && Number.isFinite(run.startedAt)) clean.startedAt = run.startedAt;
      if (typeof run.elapsedMs === 'number' && Number.isFinite(run.elapsedMs) && run.elapsedMs > 0) clean.elapsedMs = run.elapsedMs;
      if (typeof run.completedAt === 'number' && Number.isFinite(run.completedAt)) clean.completedAt = run.completedAt;
      if (clean.done.length || clean.skipped.length || clean.startedAt || clean.elapsedMs) cleanDay[rid] = clean;
    }
    if (Object.keys(cleanDay).length) out[key] = cleanDay;
  }
  return out;
}

export function routineFromTemplate(tpl: RoutineTemplate, todayK: string): Routine {
  const minutes = tpl.steps.reduce((n, s) => n + s.minutes, 0);
  return {
    id: uid('r'),
    name: tpl.name,
    description: tpl.description,
    icon: tpl.icon,
    color: HABIT_PALETTE[0],
    days: Array.from({ length: 7 }, () => true),
    duration: minutes,
    steps: tpl.steps.map((s) => ({ id: uid('rs'), title: s.title, minutes: s.minutes })),
    createdAt: todayK,
  };
}

export function routineEstimatedMinutes(r: Routine): number {
  const total = r.steps.reduce((n, s) => n + (s.minutes ?? 0), 0);
  return total > 0 ? total : r.duration ?? 0;
}

export function isRoutineOn(r: Routine, key: string): boolean {
  if (r.archived) return false;
  const d = parseDayKey(key);
  return Boolean(r.days[weekdayIndex(d)]);
}

export function routinesOn(routines: Routine[], key: string): Routine[] {
  return routines
    .filter((r) => isRoutineOn(r, key))
    .sort((a, b) => {
      if (a.time && b.time) return a.time.localeCompare(b.time);
      if (a.time) return -1;
      if (b.time) return 1;
      return a.name.localeCompare(b.name);
    });
}

export function emptyRun(): RoutineRun {
  return { done: [], skipped: [] };
}

export function runOf(log: RoutineLog, key: string, routineId: string): RoutineRun {
  return log[key]?.[routineId] ?? emptyRun();
}

export interface RoutineProgress {
  done: number;
  skipped: number;
  total: number;
  pct: number;
  complete: boolean;
  remaining: number;
  nextStep?: RoutineStep;
}

export function routineProgress(r: Routine, run: RoutineRun): RoutineProgress {
  const total = r.steps.length;
  const doneIds = new Set(run.done);
  const skippedIds = new Set(run.skipped);
  const done = r.steps.filter((s) => doneIds.has(s.id)).length;
  const skipped = r.steps.filter((s) => !doneIds.has(s.id) && skippedIds.has(s.id)).length;
  const handled = done + skipped;
  const nextStep = r.steps.find((s) => !doneIds.has(s.id) && !skippedIds.has(s.id));
  return {
    done,
    skipped,
    total,
    pct: total === 0 ? 0 : Math.round((handled / total) * 100),
    complete: Boolean(run.completedAt) || (total > 0 && !nextStep),
    remaining: Math.max(0, total - handled),
    nextStep,
  };
}

function withRun(log: RoutineLog, key: string, routineId: string, run: RoutineRun | null): RoutineLog {
  const day = { ...(log[key] ?? {}) };
  if (run === null) delete day[routineId];
  else day[routineId] = run;
  const next = { ...log };
  if (Object.keys(day).length === 0) delete next[key];
  else next[key] = day;
  return next;
}

/** Total run time in ms, including the part that is still running. */
export function runElapsedMs(run: RoutineRun, nowMs: number): number {
  const banked = run.elapsedMs ?? 0;
  if (!run.completedAt && run.startedAt) return banked + Math.max(0, nowMs - run.startedAt);
  return banked;
}

export function routineIsRunning(run: RoutineRun): boolean {
  return Boolean(run.startedAt) && !run.completedAt;
}

export function startRoutine(log: RoutineLog, key: string, routineId: string, nowMs: number): RoutineLog {
  const cur = runOf(log, key, routineId);
  if (cur.completedAt || routineIsRunning(cur)) return log;
  return withRun(log, key, routineId, { ...cur, startedAt: nowMs });
}

export function pauseRoutine(log: RoutineLog, key: string, routineId: string, nowMs: number): RoutineLog {
  const cur = runOf(log, key, routineId);
  if (!routineIsRunning(cur) || !cur.startedAt) return log;
  return withRun(log, key, routineId, {
    ...cur,
    elapsedMs: (cur.elapsedMs ?? 0) + Math.max(0, nowMs - cur.startedAt),
    startedAt: undefined,
  });
}

export function resumeRoutine(log: RoutineLog, key: string, routineId: string, nowMs: number): RoutineLog {
  return startRoutine(log, key, routineId, nowMs);
}

/** Ticks or unticks a step. When every step is done or skipped, the routine is marked complete. */
export function toggleRoutineStep(log: RoutineLog, key: string, routine: Routine, stepId: string, nowMs: number): RoutineLog {
  if (!routine.steps.some((s) => s.id === stepId)) return log;
  const cur = runOf(log, key, routine.id);
  const done = new Set(cur.done);
  const skipped = new Set(cur.skipped);
  if (done.has(stepId)) {
    done.delete(stepId);
    skipped.delete(stepId);
  } else {
    done.add(stepId);
    skipped.delete(stepId);
  }
  const next: RoutineRun = { ...cur, done: [...done], skipped: [...skipped] };
  if (next.completedAt) delete next.completedAt;
  const allHandled = routine.steps.every((s) => done.has(s.id) || skipped.has(s.id));
  if (allHandled && routine.steps.length > 0) next.completedAt = nowMs;
  return withRun(log, key, routine.id, next);
}

/** Skips a step. The routine itself stays open until every step is done or skipped, or you finish it. */
export function skipRoutineStep(log: RoutineLog, key: string, routine: Routine, stepId: string, nowMs: number): RoutineLog {
  if (!routine.steps.some((s) => s.id === stepId)) return log;
  const cur = runOf(log, key, routine.id);
  const done = new Set(cur.done);
  const skipped = new Set(cur.skipped);
  done.delete(stepId);
  if (skipped.has(stepId)) skipped.delete(stepId);
  else skipped.add(stepId);
  const next: RoutineRun = { ...cur, done: [...done], skipped: [...skipped] };
  if (next.completedAt) delete next.completedAt;
  const allHandled = routine.steps.every((s) => done.has(s.id) || skipped.has(s.id));
  if (allHandled && routine.steps.length > 0) next.completedAt = nowMs;
  return withRun(log, key, routine.id, next);
}

export function completeRoutine(log: RoutineLog, key: string, routineId: string, nowMs: number): RoutineLog {
  const cur = runOf(log, key, routineId);
  if (cur.completedAt) return log;
  const banked = runElapsedMs(cur, nowMs);
  const next: RoutineRun = { ...cur, completedAt: nowMs, elapsedMs: banked };
  delete next.startedAt;
  return withRun(log, key, routineId, next);
}

export function resetRoutineRun(log: RoutineLog, key: string, routineId: string): RoutineLog {
  return withRun(log, key, routineId, null);
}

export interface RoutineDayPoint {
  key: string;
  isToday: boolean;
  state: 'none' | 'partial' | 'done';
}

/** Last `days` days of history for one routine, oldest first. */
export function routineHistory(log: RoutineLog, routine: Routine, today: string, days = 14): RoutineDayPoint[] {
  const out: RoutineDayPoint[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const key = addDaysKey(today, -i);
    const run = runOf(log, key, routine.id);
    const p = routineProgress(routine, run);
    const state: RoutineDayPoint['state'] = run.completedAt ? 'done' : p.done > 0 ? 'partial' : 'none';
    out.push({ key, isToday: i === 0, state });
  }
  return out;
}

export function routineStats(log: RoutineLog, routine: Routine, today: string): { completedDays: number; scheduledDays: number; currentStreak: number; consistency: number } {
  const startKey = routine.createdAt && routine.createdAt <= today ? routine.createdAt : today;
  const total = diffDays(startKey, today);
  if (total < 0) return { completedDays: 0, scheduledDays: 0, currentStreak: 0, consistency: 0 };
  let completedDays = 0;
  let scheduledDays = 0;
  let run = 0;
  for (let i = 0; i <= total; i += 1) {
    const key = addDaysKey(startKey, i);
    if (!isRoutineOn(routine, key)) continue;
    scheduledDays += 1;
    const done = Boolean(runOf(log, key, routine.id).completedAt);
    if (done) {
      completedDays += 1;
      run += 1;
    } else if (key < today) {
      run = 0;
    }
  }
  return {
    completedDays,
    scheduledDays,
    currentStreak: run,
    consistency: scheduledDays > 0 ? Math.round((completedDays / scheduledDays) * 100) : 0,
  };
}

/** Today's routines are keyed by the local day, same as habits. */
export function routineDayKey(ms: number): string {
  return dayKey(new Date(ms));
}
