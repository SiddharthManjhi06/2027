import type { Goal, HabitLog, PlannerState } from './types';
import { BACKUP_VERSION, isRecord, normaliseState } from './stateSchema';
import { entryOf, habitType, isComplete, isSkipped, meetsMinimum } from './habitLogic';
import { goalPercent, goalProgressMode } from './goalLogic';
import { dayKey } from './utils';

/* ------------------------------------------------------------------ */
/* Backup, import, export (all local; nothing leaves the device)       */
/* ------------------------------------------------------------------ */

export interface BackupFile {
  app: 'northlight';
  backupVersion: number;
  exportedAt: string;
  state: PlannerState;
}

export interface BackupSummary {
  exportedAt: string;
  version: number;
  habits: number;
  habitLogDays: number;
  goals: number;
  tasks: number;
  calendarEntries: number;
  routines: number;
  journal: number;
  experiments: number;
  focusDays: number;
  letters?: number;
  shutdowns?: number;
}

export function buildBackup(state: PlannerState, now: Date = new Date()): BackupFile {
  return {
    app: 'northlight',
    backupVersion: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    state,
  };
}

export function summariseState(state: PlannerState): BackupSummary {
  return {
    exportedAt: new Date().toISOString(),
    version: state.version,
    habits: state.habits.length,
    habitLogDays: Object.keys(state.habitLog).length,
    goals: state.goals.length,
    tasks: state.tasks.length,
    calendarEntries: state.entries.length,
    routines: state.routines.length,
    journal: state.journal.length,
    experiments: state.experiments.length,
    focusDays: Object.keys(state.focusLog).length,
    letters: state.letters?.length ?? 0,
    shutdowns: Object.keys(state.shutdowns ?? {}).length,
  };
}

export type ParseResult =
  | { ok: true; state: PlannerState; summary: BackupSummary; isBackupFile: boolean }
  | { ok: false; error: string };

/**
 * Reads a JSON backup. Accepts the wrapped backup file or a raw saved state.
 * It rejects files that do not look like Northlight data and never returns partial garbage.
 */
export function parseBackup(text: string, now: Date = new Date()): ParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not valid JSON. Choose a Northlight backup file.' };
  }
  if (!isRecord(parsed)) return { ok: false, error: 'This file does not contain a Northlight planner.' };
  let raw: unknown = parsed;
  let isBackupFile = false;
  if ('app' in parsed || 'state' in parsed) {
    if (parsed.app !== 'northlight') return { ok: false, error: 'This backup is not from Northlight.' };
    if (typeof parsed.backupVersion === 'number' && parsed.backupVersion > BACKUP_VERSION) {
      return { ok: false, error: 'This backup was made by a newer version of Northlight. Update the app first.' };
    }
    if (!isRecord(parsed.state)) return { ok: false, error: 'The backup file has no planner data inside.' };
    raw = parsed.state;
    isBackupFile = true;
  }
  if (!isRecord(raw)) return { ok: false, error: 'The planner data is unreadable.' };
  const looksLikePlanner =
    typeof raw.version === 'number' ||
    Array.isArray(raw.habits) ||
    Array.isArray(raw.goals) ||
    Array.isArray(raw.tasks) ||
    isRecord(raw.habitLog) ||
    Array.isArray(raw.journal);
  if (!looksLikePlanner) return { ok: false, error: 'This JSON file does not look like Northlight planner data.' };
  const state = normaliseState(raw, undefined, now);
  return { ok: true, state, summary: summariseState(state), isBackupFile };
}

/* ------------------------------------------------------------------ */
/* Merge                                                               */
/* ------------------------------------------------------------------ */

function mergeById<T extends { id: string }>(current: T[], incoming: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of current) map.set(item.id, item);
  for (const item of incoming) map.set(item.id, item);
  return [...map.values()];
}

/**
 * Merges an imported planner into the current one without deleting current records.
 * Lists merge by id (the imported record wins when ids match). Logs merge by date; imported days win.
 * Journal entries keep both sides when ids differ. Settings come from the import.
 */
export function mergeStates(current: PlannerState, incoming: PlannerState): PlannerState {
  const habitLog: HabitLog = { ...current.habitLog };
  for (const [key, day] of Object.entries(incoming.habitLog)) {
    habitLog[key] = { ...(habitLog[key] ?? {}), ...day };
  }
  return {
    ...current,
    habits: mergeById(current.habits, incoming.habits),
    habitLog,
    goals: mergeById(current.goals, incoming.goals),
    tasks: mergeById(current.tasks, incoming.tasks),
    entries: mergeById(current.entries, incoming.entries),
    routines: mergeById(current.routines, incoming.routines),
    journal: mergeById(current.journal, incoming.journal),
    experiments: mergeById(current.experiments, incoming.experiments),
    categories: incoming.categories.length > 0 ? incoming.categories : current.categories,
    focusLog: { ...current.focusLog, ...incoming.focusLog },
    routineLog: { ...current.routineLog, ...incoming.routineLog },
    reflections: { ...current.reflections, ...incoming.reflections },
    achievements: { ...incoming.achievements, ...current.achievements },
    settings: incoming.settings,
    // Version 4 records: incoming wins on the same key, current records are kept.
    visions: { ...current.visions, ...incoming.visions },
    lifeAreas: incoming.lifeAreas.length > 0 ? mergeById(current.lifeAreas, incoming.lifeAreas) : current.lifeAreas,
    lifeHistory: mergeLifeHistory(current.lifeHistory, incoming.lifeHistory),
    quarterPlans: { ...current.quarterPlans, ...incoming.quarterPlans },
    monthPlans: { ...current.monthPlans, ...incoming.monthPlans },
    weekPlans: { ...current.weekPlans, ...incoming.weekPlans },
    shutdowns: { ...current.shutdowns, ...incoming.shutdowns },
    letters: mergeById(current.letters, incoming.letters),
    profile: incoming.profile ?? current.profile,
  };
}

/** One snapshot per date; imported days win, other dates stay. */
function mergeLifeHistory(current: PlannerState['lifeHistory'], incoming: PlannerState['lifeHistory']): PlannerState['lifeHistory'] {
  const map = new Map<string, PlannerState['lifeHistory'][number]>();
  for (const s of current) map.set(s.date, s);
  for (const s of incoming) map.set(s.date, s);
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Recomputes today's focus counters after a merge or import. */
export function syncFocusToday(state: PlannerState, today: string = dayKey(new Date())): PlannerState {
  const t = state.focusLog[today];
  return { ...state, focusMinutes: t?.minutes ?? 0, focusSessions: t?.sessions ?? 0 };
}

/* ------------------------------------------------------------------ */
/* CSV                                                                 */
/* ------------------------------------------------------------------ */

/** Escapes one CSV cell. Text that starts with = + - @ is prefixed with ' to stop spreadsheet formulas. */
export function csvCell(value: string | number | boolean | null | undefined): string {
  if (value == null) return '';
  let s = String(value);
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(rows: (string | number | boolean | null | undefined)[][]): string {
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export type CsvKind = 'habits' | 'habit-log' | 'goals' | 'tasks' | 'calendar' | 'focus' | 'journal';

export function csvFor(kind: CsvKind, state: PlannerState, today: string = dayKey(new Date())): { filename: string; csv: string } {
  const stamp = today;
  if (kind === 'habits') {
    const rows: (string | number)[][] = [['id', 'name', 'category', 'type', 'target', 'unit', 'minimum', 'schedule', 'planned_days', 'preferred_time', 'start_date', 'end_date', 'paused_until', 'grace_days', 'archived', 'notes']];
    for (const h of state.habits) {
      rows.push([
        h.id, h.name, h.cat, habitType(h), h.target ?? 1, h.unit ?? '', h.minTarget ?? '', h.schedule ?? 'weekdays',
        h.week.map((v, i) => (v ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i] : '')).filter(Boolean).join(' '),
        h.time ?? '', h.startDate ?? '', h.endDate ?? '', h.pausedUntil ?? '', h.graceDays ?? 1, h.archived ? 'yes' : 'no', h.notes ?? '',
      ]);
    }
    return { filename: `northlight-habits-${stamp}.csv`, csv: toCsv(rows) };
  }
  if (kind === 'habit-log') {
    const rows: (string | number)[][] = [['date', 'habit_id', 'habit', 'value', 'target', 'state']];
    const names = new Map(state.habits.map((h) => [h.id, h]));
    for (const key of Object.keys(state.habitLog).sort()) {
      for (const [hid, entry] of Object.entries(state.habitLog[key])) {
        const h = names.get(hid);
        const label = h ? (entry.skipped ? 'rest' : isComplete(h, entry) ? 'done' : meetsMinimum(h, entry) ? 'minimum' : entry.value > 0 ? 'partial' : 'missed') : 'unknown';
        rows.push([key, hid, h?.name ?? '', entry.value, h?.target ?? '', entry.skipped ? 'rest' : label]);
      }
    }
    return { filename: `northlight-habit-log-${stamp}.csv`, csv: toCsv(rows) };
  }
  if (kind === 'goals') {
    const rows: (string | number)[][] = [['id', 'title', 'category', 'kind', 'measure', 'progress_percent', 'milestones_done', 'milestones_total', 'target_month', 'deadline', 'archived', 'priority', 'difficulty', 'effort_hours', 'paused', 'why']];
    for (const g of state.goals) {
      rows.push([
        g.id, g.title, g.category, g.kind ?? 'yearly', goalProgressMode(g), goalPercent(g, state.habits, state.habitLog, today),
        g.milestones.filter((m) => m.done).length, g.milestones.length, g.month + 1, g.deadline ?? '', g.archived ? 'yes' : 'no',
        g.priority ?? '', g.difficulty ?? '', g.effortHours ?? '', g.paused ? 'yes' : 'no', g.why,
      ]);
    }
    return { filename: `northlight-goals-${stamp}.csv`, csv: toCsv(rows) };
  }
  if (kind === 'tasks') {
    const rows: (string | number)[][] = [['id', 'title', 'area', 'minutes', 'done', 'top_three', 'due_date', 'goal', 'energy', 'cancelled', 'done_date', 'moved_count', 'note']];
    const goalNames = new Map(state.goals.map((g) => [g.id, g.title]));
    for (const t of state.tasks) {
      rows.push([
        t.id, t.title, t.area, t.minutes, t.done ? 'yes' : 'no', t.pinned ? 'yes' : 'no', t.dueDate ?? '', t.goalId ? goalNames.get(t.goalId) ?? t.goalId : '',
        t.energy ?? '', t.cancelled ? 'yes' : 'no', t.doneDate ?? '', t.movedCount ?? 0, t.note ?? '',
      ]);
    }
    return { filename: `northlight-tasks-${stamp}.csv`, csv: toCsv(rows) };
  }
  if (kind === 'calendar') {
    const rows: (string | number)[][] = [['id', 'date', 'kind', 'title', 'time', 'amount', 'paid']];
    for (const e of [...state.entries].sort((a, b) => a.date.localeCompare(b.date))) {
      rows.push([e.id, e.date, e.kind, e.title, e.time ?? '', e.amount ?? '', e.kind === 'bill' ? (e.paid ? 'yes' : 'no') : '']);
    }
    return { filename: `northlight-calendar-${stamp}.csv`, csv: toCsv(rows) };
  }
  if (kind === 'focus') {
    const rows: (string | number)[][] = [['date', 'focus_minutes', 'sessions']];
    for (const key of Object.keys(state.focusLog).sort()) {
      const d = state.focusLog[key];
      rows.push([key, d.minutes, d.sessions]);
    }
    return { filename: `northlight-focus-${stamp}.csv`, csv: toCsv(rows) };
  }
  const rows: (string | number)[][] = [['id', 'date', 'template', 'title', 'mood', 'energy', 'stress', 'tags', 'body', 'gratitude', 'wins', 'challenges', 'lessons', 'tomorrow']];
  for (const j of [...state.journal].sort((a, b) => a.date.localeCompare(b.date))) {
    rows.push([j.id, j.date, j.template, j.title, j.mood ?? '', j.energy ?? '', j.stress ?? '', (j.tags ?? []).join(' '), j.body, j.gratitude ?? '', j.wins ?? '', j.challenges ?? '', j.lessons ?? '', j.tomorrow ?? '']);
  }
  return { filename: `northlight-journal-${stamp}.csv`, csv: toCsv(rows) };
}

export { entryOf, isSkipped };
