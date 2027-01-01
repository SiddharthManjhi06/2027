import type {
  Category,
  CustomCategory,
  Experiment,
  FocusDay,
  Goal,
  GoalPriority,
  GoalType,
  Habit,
  HabitLog,
  JournalEntry,
  Milestone,
  PlannerSettings,
  PlannerState,
  ReminderSettings,
  Routine,
  RoutineLog,
  Task,
  YearReflection,
} from './types';
import { CATEGORIES } from './types';
import { makeSeed } from './seed';
import { migrateLegacyHabits, sanitiseHabit, sanitiseLog, todayKey } from './habitLogic';
import { focusFor, focusLogFromLegacy } from './focusLogic';
import { sanitiseRoutine, sanitiseRoutineLog } from './routineLogic';
import { sanitiseJournal } from './journalLogic';
import { sanitiseExperiments } from './experimentLogic';
import { cleanLifeAreas, cleanLifeHistory, cleanLetters, cleanMonthPlans, cleanProfile, cleanQuarterPlans, cleanShutdowns, cleanVisions, cleanWeekPlans } from './planLogic';
import { clamp, dayKey, pad2 } from './utils';

export const STORAGE_KEY = 'northlight-2027-v1';
export const STATE_VERSION = 4;
export const BACKUP_VERSION = 1;

export function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

export function defaultSettings(): PlannerSettings {
  return {
    themeMode: 'light',
    weekStart: 1,
    timeFormat: '24h',
    dateFormat: 'dmy',
    calendarShow: { habits: false, routines: true, goals: true },
    reminders: {
      enabled: false,
      habits: true,
      routines: true,
      goals: true,
      dailyReview: true,
      weeklyReview: true,
      quietStart: '22:00',
      quietEnd: '07:00',
    },
    planYear: 2027,
    accent: 'teal',
    reducedMotion: false,
    dashboardLayout: 'balanced',
  };
}

function cleanReminderSettings(raw: unknown, d: ReminderSettings): ReminderSettings {
  if (!isRecord(raw)) return d;
  const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
  const time = (v: unknown, fallback: string) => {
    if (typeof v !== 'string' || !TIME_RE.test(v)) return fallback;
    const [h, m] = v.split(':').map(Number);
    return h >= 0 && h < 24 && m >= 0 && m < 60 ? v : fallback;
  };
  return {
    enabled: bool(raw.enabled, d.enabled),
    habits: bool(raw.habits, d.habits),
    routines: bool(raw.routines, d.routines),
    goals: bool(raw.goals, d.goals),
    dailyReview: bool(raw.dailyReview, d.dailyReview),
    weeklyReview: bool(raw.weeklyReview, d.weeklyReview),
    quietStart: time(raw.quietStart, d.quietStart),
    quietEnd: time(raw.quietEnd, d.quietEnd),
  };
}

export function cleanSettings(raw: unknown, savedTheme?: unknown): PlannerSettings {
  const d = defaultSettings();
  if (!isRecord(raw)) {
    return { ...d, themeMode: savedTheme === 'dark' ? 'dark' : 'light' };
  }
  const rawCal = isRecord(raw.calendarShow) ? raw.calendarShow : {};
  return {
    themeMode: raw.themeMode === 'dark' || raw.themeMode === 'light' || raw.themeMode === 'system' ? raw.themeMode : savedTheme === 'dark' ? 'dark' : 'light',
    weekStart: raw.weekStart === 0 ? 0 : 1,
    timeFormat: raw.timeFormat === '12h' ? '12h' : '24h',
    dateFormat: raw.dateFormat === 'mdy' || raw.dateFormat === 'ymd' ? raw.dateFormat : 'dmy',
    calendarShow: {
      habits: typeof rawCal.habits === 'boolean' ? rawCal.habits : d.calendarShow.habits,
      routines: typeof rawCal.routines === 'boolean' ? rawCal.routines : d.calendarShow.routines,
      goals: typeof rawCal.goals === 'boolean' ? rawCal.goals : d.calendarShow.goals,
    },
    reminders: cleanReminderSettings(raw.reminders, d.reminders),
    planYear: typeof raw.planYear === 'number' && Number.isInteger(raw.planYear) && raw.planYear >= 2020 && raw.planYear <= 2035 ? raw.planYear : d.planYear,
    accent: raw.accent === 'teal' || raw.accent === 'cyan' || raw.accent === 'violet' || raw.accent === 'mint' || raw.accent === 'amber' ? raw.accent : d.accent,
    reducedMotion: typeof raw.reducedMotion === 'boolean' ? raw.reducedMotion : d.reducedMotion,
    dashboardLayout: raw.dashboardLayout === 'execution' ? 'execution' : 'balanced',
  };
}

export function cleanFocusLog(raw: unknown): Record<string, FocusDay> {
  const out: Record<string, FocusDay> = {};
  if (!isRecord(raw)) return out;
  for (const [key, day] of Object.entries(raw)) {
    if (!DATE_RE.test(key) || !isRecord(day)) continue;
    const minutes = typeof day.minutes === 'number' && Number.isFinite(day.minutes) && day.minutes > 0 ? day.minutes : 0;
    const sessions = typeof day.sessions === 'number' && Number.isFinite(day.sessions) && day.sessions > 0 ? day.sessions : 0;
    if (minutes > 0 || sessions > 0) out[key] = { minutes, sessions };
  }
  return out;
}

export function cleanCategories(raw: unknown): CustomCategory[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomCategory[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    const color = typeof item.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(item.color) ? item.color : '#7f9275';
    if (name && !out.some((c) => c.name.toLowerCase() === name.toLowerCase())) out.push({ name: name.slice(0, 40), color });
  }
  return out;
}

export function cleanReflections(raw: unknown): Record<string, YearReflection> {
  const out: Record<string, YearReflection> = {};
  if (!isRecord(raw)) return out;
  for (const [year, value] of Object.entries(raw)) {
    if (!/^\d{4}$/.test(year) || !isRecord(value)) continue;
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    out[year] = {
      achievements: str(value.achievements),
      lesson: str(value.lesson),
      highlight: str(value.highlight),
      nextYear: str(value.nextYear),
    };
  }
  return out;
}

function cleanAchievements(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!isRecord(raw)) return out;
  for (const [id, date] of Object.entries(raw)) {
    if (/^[a-z0-9-]+$/.test(id) && typeof date === 'string' && DATE_RE.test(date)) out[id] = date;
  }
  return out;
}

export function sanitiseGoal(raw: unknown): Goal | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
  if (typeof raw.title !== 'string' || !raw.title.trim()) return null;
  const category: Category = CATEGORIES.includes(raw.category as Category) ? (raw.category as Category) : 'Life';
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  const milestones: Milestone[] = [];
  if (Array.isArray(raw.milestones)) {
    for (const m of raw.milestones) {
      if (!isRecord(m) || typeof m.id !== 'string' || typeof m.title !== 'string' || !m.title.trim()) continue;
      const item: Milestone = { id: m.id, title: m.title, done: Boolean(m.done) };
      if (typeof m.dueDate === 'string' && DATE_RE.test(m.dueDate)) item.dueDate = m.dueDate;
      if (typeof m.dependsOn === 'string' && m.dependsOn && m.dependsOn !== m.id) item.dependsOn = m.dependsOn;
      if (typeof m.doneDate === 'string' && DATE_RE.test(m.doneDate)) item.doneDate = m.doneDate;
      milestones.push(item);
    }
  }
  // Drop dependencies that point to a milestone that is not in this goal.
  const ids = new Set(milestones.map((m) => m.id));
  for (const m of milestones) if (m.dependsOn && !ids.has(m.dependsOn)) delete m.dependsOn;
  const mode = raw.progressMode;
  const kind = raw.kind;
  const priority = raw.priority;
  const goalType = raw.goalType;
  const yearNum = num(raw.year);
  const goal: Goal = {
    id: raw.id,
    title: raw.title.trim(),
    why: typeof raw.why === 'string' ? raw.why : '',
    category,
    month: clamp(Math.round(num(raw.month) ?? 11), 0, 11),
    milestones,
    focus: Boolean(raw.focus),
    progressMode: mode === 'manual' || mode === 'numeric' || mode === 'habits' || mode === 'milestones' ? mode : undefined,
    kind: kind === 'yearly' || kind === 'quarterly' || kind === 'monthly' || kind === 'weekly' || kind === 'long-term' || kind === 'short-term' ? kind : undefined,
    manualProgress: num(raw.manualProgress),
    numericTarget: num(raw.numericTarget),
    numericUnit: typeof raw.numericUnit === 'string' ? raw.numericUnit.slice(0, 20) : undefined,
    currentValue: num(raw.currentValue),
    deadline: typeof raw.deadline === 'string' && DATE_RE.test(raw.deadline) ? raw.deadline : undefined,
    notes: typeof raw.notes === 'string' ? raw.notes.slice(0, 4000) : undefined,
    archived: Boolean(raw.archived),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : undefined,
    year: yearNum && Number.isInteger(yearNum) && yearNum >= 2020 && yearNum <= 2035 ? yearNum : undefined,
    priority: priority === 'low' || priority === 'medium' || priority === 'high' ? (priority as GoalPriority) : undefined,
    difficulty: num(raw.difficulty) != null ? clamp(Math.round(num(raw.difficulty) as number), 1, 5) : undefined,
    effortHours: num(raw.effortHours) != null ? Math.max(0, Math.min(100000, num(raw.effortHours) as number)) : undefined,
    lifeAreaId: typeof raw.lifeAreaId === 'string' && raw.lifeAreaId ? raw.lifeAreaId.slice(0, 80) : undefined,
    startDate: typeof raw.startDate === 'string' && DATE_RE.test(raw.startDate) ? raw.startDate : undefined,
    paused: Boolean(raw.paused),
    parentId: typeof raw.parentId === 'string' && raw.parentId && raw.parentId !== raw.id ? raw.parentId.slice(0, 80) : undefined,
    goalType: goalType === 'numeric' || goalType === 'milestone' || goalType === 'habit' || goalType === 'project' || goalType === 'manual' || goalType === 'maintenance' ? (goalType as GoalType) : undefined,
    completedAt: typeof raw.completedAt === 'string' && DATE_RE.test(raw.completedAt) ? raw.completedAt : undefined,
    completionReflection: typeof raw.completionReflection === 'string' ? raw.completionReflection.slice(0, 2000) : undefined,
  };
  if (Array.isArray(raw.updates)) {
    goal.updates = raw.updates
      .filter((u): u is Record<string, unknown> => isRecord(u) && typeof u.date === 'string' && typeof u.value === 'number')
      .slice(-200)
      .map((u) => ({ date: u.date as string, value: u.value as number }));
  }
  return goal;
}

function cleanTasks(raw: unknown): Task[] | null {
  if (!Array.isArray(raw)) return null;
  const out: Task[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== 'string' || !item.id.trim() || typeof item.title !== 'string' || !item.title.trim()) continue;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const area: Category = CATEGORIES.includes(item.area as Category) ? (item.area as Category) : 'Life';
    const minutes = typeof item.minutes === 'number' && Number.isFinite(item.minutes) ? clamp(Math.round(item.minutes), 0, 1440) : 25;
    const task: Task = {
      id: item.id,
      title: item.title.trim().slice(0, 300),
      area,
      minutes,
      done: Boolean(item.done),
      pinned: Boolean(item.pinned),
      note: typeof item.note === 'string' ? item.note.slice(0, 2000) : undefined,
    };
    if (typeof item.goalId === 'string' && item.goalId) task.goalId = item.goalId.slice(0, 80);
    if (typeof item.dueDate === 'string' && DATE_RE.test(item.dueDate)) task.dueDate = item.dueDate;
    if (item.energy === 'low' || item.energy === 'medium' || item.energy === 'high') task.energy = item.energy;
    if (item.cancelled) task.cancelled = true;
    if (typeof item.doneDate === 'string' && DATE_RE.test(item.doneDate)) task.doneDate = item.doneDate;
    if (typeof item.movedCount === 'number' && Number.isFinite(item.movedCount) && item.movedCount > 0) task.movedCount = Math.round(item.movedCount);
    out.push(task);
  }
  return out;
}

function cleanGoals(raw: unknown): Goal[] | null {
  if (!Array.isArray(raw)) return null;
  const out: Goal[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const g = sanitiseGoal(item);
    if (g && !seen.has(g.id)) {
      seen.add(g.id);
      out.push(g);
    }
  }
  return out;
}

function cleanRoutines(raw: unknown): Routine[] {
  if (!Array.isArray(raw)) return [];
  const out: Routine[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const r = sanitiseRoutine(item);
    if (r && !seen.has(r.id)) {
      seen.add(r.id);
      out.push(r);
    }
  }
  return out;
}

function cleanJournal(raw: unknown): JournalEntry[] {
  return sanitiseJournal(raw);
}

function cleanExperiments(raw: unknown): Experiment[] {
  return sanitiseExperiments(raw);
}

/**
 * Turns any saved or imported object into a safe PlannerState.
 * - Missing or unreadable data falls back to the sample planner `base`.
 * - Old versions are upgraded in place (v1 habits without a log are migrated once; v1/v2 focus
 *   totals become a focus log). Existing records are never thrown away because of a new field.
 */
export function normaliseState(parsed: unknown, base: PlannerState = makeSeed(), now: Date = new Date()): PlannerState {
  if (!isRecord(parsed)) return base;
  const saved = parsed as Partial<PlannerState> & Record<string, unknown>;
  const todayK = dayKey(now);

  // Habits: an explicit empty list is valid (the user deleted every habit). Only fall back to
  // sample habits when the field is missing, or when every stored record is unreadable.
  const hasHabitsArray = Array.isArray(saved.habits);
  const rawHabits = hasHabitsArray ? (saved.habits as unknown[]) : base.habits;
  let habits: Habit[] = rawHabits.map((h) => sanitiseHabit(h)).filter((h): h is Habit => h !== null);
  if (!hasHabitsArray || (rawHabits.length > 0 && habits.length === 0)) habits = base.habits;

  // v1 -> v2: habits gained rich fields and a dated log. Old data only had this week's ticks.
  const hasLog = isRecord(saved.habitLog);
  let habitLog: HabitLog;
  if (hasLog) {
    habitLog = sanitiseLog(saved.habitLog, habits);
  } else {
    const migrated = migrateLegacyHabits(habits, now);
    habits = migrated.habits;
    habitLog = migrated.log;
  }

  const theme: 'light' | 'dark' = saved.theme === 'dark' ? 'dark' : 'light';
  const strOr = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);
  const numOr = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
  const arrOr = (v: unknown, fallback: number[]) =>
    Array.isArray(v) && v.every((n) => typeof n === 'number' && Number.isFinite(n)) ? (v as number[]) : fallback;

  const focusPast = arrOr(saved.focusPast, base.focusPast);
  const focusMinutesSaved = Math.max(0, numOr(saved.focusMinutes, base.focusMinutes));
  const focusSessionsSaved = Math.max(0, numOr(saved.focusSessions, base.focusSessions));
  const focusLog = isRecord(saved.focusLog)
    ? cleanFocusLog(saved.focusLog)
    : isRecord(parsed) && !('version' in saved)
      ? base.focusLog
      : focusLogFromLegacy(todayK, focusMinutesSaved, focusSessionsSaved, focusPast);

  // Today's focus totals always come from the dated log, so midnight rollover is automatic.
  const focusToday = focusFor(focusLog, todayK);
  // Data saved by an older version gets clean, empty v4 records. Sample content is not mixed into real data.
  const legacySaved = typeof saved.version === 'number' && saved.version < STATE_VERSION;

  const settings = cleanSettings(saved.settings, theme);
  const goals = cleanGoals(saved.goals) ?? base.goals;
  const routines = Array.isArray(saved.routines) ? cleanRoutines(saved.routines) : base.routines;
  const routineLog = isRecord(saved.routineLog) ? sanitiseRoutineLog(saved.routineLog, routines) : base.routineLog;
  const journal = Array.isArray(saved.journal) ? cleanJournal(saved.journal) : base.journal;
  const experiments = Array.isArray(saved.experiments) ? cleanExperiments(saved.experiments) : base.experiments;

  return {
    ...base,
    version: STATE_VERSION,
    theme,
    intention: strOr(saved.intention, base.intention),
    note: strOr(saved.note, base.note),
    water: numOr(saved.water, base.water),
    steps: numOr(saved.steps, base.steps),
    mood: numOr(saved.mood, base.mood),
    moodPast: arrOr(saved.moodPast, base.moodPast),
    focusMinutes: focusToday.minutes,
    focusSessions: focusToday.sessions,
    focusPast,
    focusLog,
    tasks: Array.isArray(saved.tasks) ? (cleanTasks(saved.tasks) ?? base.tasks) : base.tasks,
    blocks: Array.isArray(saved.blocks) ? (saved.blocks as PlannerState['blocks']) : base.blocks,
    goals,
    habits,
    habitLog,
    entries: Array.isArray(saved.entries) ? (saved.entries as PlannerState['entries']) : base.entries,
    categories: Array.isArray(saved.categories) ? cleanCategories(saved.categories) : base.categories,
    reflections: isRecord(saved.reflections) ? cleanReflections(saved.reflections) : base.reflections,
    routines,
    routineLog,
    journal,
    experiments,
    settings,
    achievements: isRecord(saved.achievements) ? cleanAchievements(saved.achievements) : base.achievements,
    // Version 4 fields. Old saved data gets safe defaults and keeps all existing records.
    visions: isRecord(saved.visions) ? cleanVisions(saved.visions) : legacySaved ? {} : base.visions,
    lifeAreas: cleanLifeAreas(saved.lifeAreas, base.lifeAreas),
    lifeHistory: Array.isArray(saved.lifeHistory) ? cleanLifeHistory(saved.lifeHistory) : legacySaved ? [] : base.lifeHistory,
    quarterPlans: isRecord(saved.quarterPlans) ? cleanQuarterPlans(saved.quarterPlans) : legacySaved ? {} : base.quarterPlans,
    monthPlans: isRecord(saved.monthPlans) ? cleanMonthPlans(saved.monthPlans) : legacySaved ? {} : base.monthPlans,
    weekPlans: isRecord(saved.weekPlans) ? cleanWeekPlans(saved.weekPlans) : legacySaved ? {} : base.weekPlans,
    shutdowns: isRecord(saved.shutdowns) ? cleanShutdowns(saved.shutdowns) : legacySaved ? {} : base.shutdowns,
    letters: Array.isArray(saved.letters) ? cleanLetters(saved.letters) : legacySaved ? [] : base.letters,
    profile: cleanProfile(saved.profile ?? base.profile),
  };
}

/** A helper for tests and time formatting: local time key from a Date (kept here for one import). */
export function localTimeKey(hours: number, minutes: number): string {
  return `${pad2(hours)}:${pad2(minutes)}`;
}

export { todayKey };
