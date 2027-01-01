import type { Experiment, ExperimentObservation, Habit, HabitLog } from './types';
import { addDaysKey, habitRangeStats } from './habitLogic';
import { diffDays } from './habitLogic';
import { todayKey } from './habitLogic';

/* ------------------------------------------------------------------ */
/* Habit experiments (pure logic)                                      */
/* ------------------------------------------------------------------ */

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function validDate(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
}

export function sanitiseExperiment(raw: unknown): Experiment | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
  if (typeof raw.name !== 'string' || !raw.name.trim()) return null;
  if (!validDate(raw.startDate)) return null;
  const endDate = validDate(raw.endDate) && raw.endDate >= raw.startDate ? raw.endDate : addDaysKey(raw.startDate, 13);
  const observations: ExperimentObservation[] = [];
  if (Array.isArray(raw.observations)) {
    for (const o of raw.observations) {
      if (!isRecord(o) || !validDate(o.date) || typeof o.note !== 'string') continue;
      const obs: ExperimentObservation = { date: o.date, note: o.note.slice(0, 1000) };
      if (typeof o.mood === 'number' && o.mood >= 1 && o.mood <= 5) obs.mood = Math.round(o.mood);
      observations.push(obs);
    }
  }
  const baseline = typeof raw.baselineDays === 'number' && Number.isFinite(raw.baselineDays) ? Math.round(raw.baselineDays) : 14;
  return {
    id: raw.id,
    name: raw.name.trim().slice(0, 80),
    hypothesis: typeof raw.hypothesis === 'string' ? raw.hypothesis.slice(0, 400) : '',
    startDate: raw.startDate,
    endDate,
    baselineDays: Math.min(90, Math.max(3, baseline)),
    habitIds: Array.isArray(raw.habitIds) ? [...new Set(raw.habitIds.filter((x): x is string => typeof x === 'string'))] : [],
    observations,
    conclusion: typeof raw.conclusion === 'string' ? raw.conclusion.slice(0, 2000) : undefined,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : undefined,
  };
}

export function sanitiseExperiments(raw: unknown): Experiment[] {
  if (!Array.isArray(raw)) return [];
  const out: Experiment[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const e = sanitiseExperiment(item);
    if (e && !seen.has(e.id)) {
      seen.add(e.id);
      out.push(e);
    }
  }
  return out;
}

export function experimentStatus(exp: Experiment, today: string = todayKey()): 'planned' | 'active' | 'ended' {
  if (today < exp.startDate) return 'planned';
  if (today > exp.endDate) return 'ended';
  return 'active';
}

export interface ExperimentComparison {
  linkedHabits: Habit[];
  baselineScheduled: number;
  duringScheduled: number;
  baselineRate: number | null;
  duringRate: number | null;
  delta: number | null;
  sufficient: boolean;
  reason: string;
  observedDays: number;
  averageMood: number | null;
}

/**
 * Compares habit consistency before the experiment (baseline period) with the days inside it.
 * It needs at least 7 scheduled habit-days in each part. This is a personal observation, not proof.
 */
export function compareExperiment(
  exp: Experiment,
  habits: Habit[],
  log: HabitLog,
  today: string = todayKey(),
): ExperimentComparison {
  const linked = habits.filter((h) => exp.habitIds.includes(h.id));
  const baseStart = addDaysKey(exp.startDate, -exp.baselineDays);
  const baseEnd = addDaysKey(exp.startDate, -1);
  const duringEnd = exp.endDate < today ? exp.endDate : today;
  let bSched = 0;
  let bDone = 0;
  let dSched = 0;
  let dDone = 0;
  for (const h of linked) {
    const b = habitRangeStats(h, log, baseStart, baseEnd, today);
    const d = habitRangeStats(h, log, exp.startDate, duringEnd, today);
    bSched += b.scheduled;
    bDone += b.done;
    dSched += d.scheduled;
    dDone += d.done;
  }
  const moods = exp.observations.filter((o) => typeof o.mood === 'number').map((o) => o.mood as number);
  const observedDays = new Set(exp.observations.map((o) => o.date)).size;
  const baseRate = bSched > 0 ? Math.round((bDone / bSched) * 100) : null;
  const duringRate = dSched > 0 ? Math.round((dDone / dSched) * 100) : null;
  let sufficient = false;
  let reason = '';
  if (linked.length === 0) reason = 'Link at least one habit to compare.';
  else if (bSched < 7 || dSched < 7) reason = `Needs at least 7 scheduled habit-days in each period. Baseline has ${bSched}, experiment has ${dSched}.`;
  else {
    sufficient = true;
    reason = `Based on ${bSched} baseline and ${dSched} experiment habit-days. Personal observation only, not scientific proof.`;
  }
  return {
    linkedHabits: linked,
    baselineScheduled: bSched,
    duringScheduled: dSched,
    baselineRate: baseRate,
    duringRate: duringRate,
    delta: baseRate != null && duringRate != null ? duringRate - baseRate : null,
    sufficient,
    reason,
    observedDays,
    averageMood: moods.length > 0 ? Math.round((moods.reduce((a, b) => a + b, 0) / moods.length) * 10) / 10 : null,
  };
}

export function experimentDays(exp: Experiment): number {
  return Math.max(1, diffDays(exp.startDate, exp.endDate) + 1);
}
